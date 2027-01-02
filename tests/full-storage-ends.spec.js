// TASK-120, review round 3 (120-11, 120-12): what begins can be ended, on a full device and offline. After the end of an Away, a
// break or Focus was pressed the screens show that it is over, say that it is saved and waits, a second press changes nothing, and the
// next task starts, stops and reaches the server with the right times. Real clicks where the screen has a button.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { LIMIT, MIN, PREVIOUS, T0, WAY_BACK, advance, checkNow, fillPastLine, fillTo, serverSince, settle, shortEntries, startHarness, waiting } from './full-storage-support.js';

let lab;
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());
test.afterEach(() => { lab.build = null; });

async function device(context, uid, { count = 20, items = ['Call the bank'], build = null } = {}) {
  const who = { uid }, world = await lab.world(uid, shortEntries(count)), page = await context.newPage(), errors = [];
  page.on('dialog', dialog => dialog.accept().catch(() => {})); page.on('pageerror', error => errors.push(error.message));
  await lab.prepare(context, world, who);
  await context.routeWebSocket('**/*', socket => { if (who.offline && who.alone) socket.close(); else socket.connectToServer(); });
  lab.build = build;
  await lab.open(page, who); await settle(page);
  if (items.length) await page.evaluate(async items => {
    for (let i = 0; i < 100 && !globalThis.PlanAuthority?.current(); i++) await new Promise(done => setTimeout(done, 100));
    for (const task of items) PlanAuthority.addItem({ destination: PlanAuthority.current(), item: createPlanItem(task, '', 'priority') });
    refreshAuthoritativePlanSurfaces();
  }, items);
  return { who, world, page, uid, how: 'online', errors };
}
const reload = async d => { await lab.open(d.page, d.who, { ready: d.how !== 'offline' }); await settle(d.page); };
const act = async (page, action, arg) => { const result = await page.evaluate(action, arg); await settle(page); return result; };
/** The same on a device that is online: goes on only when the change has arrived, not while it is still being sent. */
const actSent = async (page, action, arg) => {
  await page.evaluate(action, arg);
  await expect.poll(async () => [await waiting(page), await page.evaluate(() => accountingHasPending())], { timeout: 40_000 }).toEqual([{ stored: [], page: [] }, false]);
  await settle(page);
};
async function cut(d, how) {
  d.how = how;
  if (how === 'full') return fillTo(d.page, 30_000);
  d.who.offline = true;
  await d.page.evaluate(() => firebase.database().goOffline());
  await expect.poll(() => d.page.evaluate(() => _timeAckOnline.online)).toBe(false);
}
async function back(d) {
  d.how = 'online'; d.who.offline = d.who.alone = false;
  await d.page.evaluate(() => localStorage.removeItem('zz-filler'));
  await reload(d); await checkNow(d.page); await settle(d.page);
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  expect(await d.page.evaluate(() => accountingReviewItems().length)).toBe(0);
  expect(d.errors).toEqual([]);
}
const press = async (page, name) => { await page.getByRole('button', { name }).filter({ visible: true }).first().click(); await settle(page); };
const nearLine = async (page, over) => {
  await page.evaluate(() => { localStorage.removeItem('ta3-entries:' + roomCode); localStorage.setItem('ta3-accounting-room-v1', '200000'); });
  // Again if the page wrote a small key of its own in between.
  await expect(async () => { await fillTo(page, 200_000 + over); expect(await page.evaluate(() => accountingCoordinator().recordRoom())).toBe(over); }).toPass({ timeout: 10_000 });
};
const toast = page => page.locator('#toast');
/** The person's view of what is on: Away, a break, Focus or a session. */
const shown = page => page.evaluate(() => { const now = shownTimer(); return ['away', 'pause', 'focus', 'running'].filter(name => now[name]).join() || 'nothing'; });

const STATES = {
  Away: { begin: () => { startAway('Lunch'); }, end: () => { toggleAway(); }, button: /^Back to work$/, logged: 'Lunch', left: 'nothing', confirmed: () => awayActive,
    still: /Away is still on|Back to work/, over: 'Away has ended', again: 'Away has already ended' },
  break: { begin: () => { startBreak(60); }, end: () => { endBreak(); }, button: /^End break$/, logged: 'Break', left: 'running', confirmed: () => breakActive,
    still: /break is still running|End break/i, over: 'Your break has ended', again: 'Your break has already ended' },
  Focus: { begin: () => { enterFocusMode({ task: 'Deep reading', workMinutes: 60, autoStart: true }); }, end: () => { confirmExitFocus(); }, button: null, logged: 'Deep reading', left: 'nothing',
    confirmed: () => pomodoroPhase !== 'idle', still: /Focus is still running|Focus can't end|Open focus/, over: 'Focus has ended', again: null }
};
/** Presses the end on the screen; Focus asks first, in a dialog. */
const pressEnd = async (page, state) => {
  if (state.button) return press(page, state.button);
  await page.evaluate(() => { document.getElementById('focus-overlay').classList.contains('open') || enterFocusMode(); });
  await page.locator('#focus-overlay').getByRole('button', { name: /exit/i }).first().click(); await settle(page);
};

for (const how of ['full', 'offline']) for (const name of Object.keys(STATES)) for (const reloads of [false, true]) test(`${how}: ${name} that was on is ended, shown as over, and the next task starts${reloads ? ', with reloads in between' : ''}`, async ({ context }) => {
  test.setTimeout(150_000);
  const state = STATES[name], d = await device(context, `ends_${how}_${name}_${reloads}`), { page } = d, card = page.locator('#household-timer');
  const again = async () => { if (reloads) await reload(d); };
  await actSent(page, () => { _startTimer('Work'); }); await advance(page, 10);
  await actSent(page, state.begin); expect(await page.evaluate(state.confirmed)).toBe(true);
  await advance(page, 5); await cut(d, how); await again(); await advance(page, 5);
  await pressEnd(page, state);
  if (how === 'offline') await expect(toast(page)).toContainText(`${state.over}. That is saved on this device and is sent when you are online again.`);
  const over = async () => {
    expect(await shown(page)).toBe(state.left);
    await expect(page.locator('body')).not.toContainText(state.still, { useInnerText: true });
    await expect(page.locator('#focus-overlay')).toBeHidden(); await expect(page.locator('#break-active-row')).toBeHidden();
    if (how === 'full') await expect(page.locator('#time-ack-status')).toContainText(/changes? (is|are) saved here but not sent yet/);
    if (state.left === 'nothing') await expect(card).toBeHidden();
    else await expect(card).toContainText(how === 'full' ? 'Running · saved here, waiting for room' : 'Tracking now · not synced yet', { timeout: 15_000 });
  };
  await over(); await again(); await over();
  // The end once more: nothing is added, and nothing false is said.
  const kept = await waiting(page); await act(page, state.end); expect(await waiting(page)).toEqual(kept); await over();
  if (state.again) await expect(toast(page)).toContainText(state.again);
  expect(kept.page).toEqual([]);

  await advance(page, 5);
  if (state.left === 'running') { await press(page, /^Stop$/); expect(await shown(page)).toBe('nothing'); await again(); await advance(page, 5); }
  await press(page, /^Start: Call the bank/); expect(await shown(page)).toBe('running'); await again();
  await expect(card).toContainText('Call the bank'); await advance(page, 30); await press(page, /^Stop$/);
  expect(await shown(page)).toBe('nothing'); await again(); expect(await shown(page)).toBe('nothing');

  await advance(page, 60); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual(state.left === 'running'
    ? [['Work', 0, 10], [state.logged, 10, 20], ['Work', 20, 25], ['Call the bank', 30, 60]]
    : [['Work', 0, 10], [state.logged, 10, 20], ['Call the bank', 25, 55]]);
  expect(await shown(page)).toBe('nothing');
});

// The reviewer's case: near the line the beginning fitted and its end did not. Now it begins only with room for the end too; where it is
// refused the session runs on. Either way 30 minutes of time reach the server and the next task starts, with the same free space.
for (const [name, from] of [['Away', 'a session'], ['break', 'a session'], ['Focus', 'nothing'], ['Focus', 'a session'], ['Away', 'a break']]) test(`near the line: ${name} from ${from} begins only when its end fits too, and no minute is lost`, async ({ context }) => {
  test.setTimeout(240_000);
  const state = STATES[name], begun = [];
  for (const over of [16_500, 19_000, 31_000, 33_000, 47_000, 52_000]) {
    const d = await device(context, `line_${name}_${from.length}_${over}`), { page } = d;
    if (from !== 'nothing') await actSent(page, () => { _startTimer('Work'); });
    await advance(page, 5);
    if (from === 'a break') { await actSent(page, () => { startBreak(90); }); await advance(page, 5); }
    const was = await shown(page); await nearLine(page, over);
    await actSent(page, state.begin);
    const began = await page.evaluate(state.confirmed); begun.push(began);
    if (!began) {
      expect(await shown(page), `${over}`).toBe(was); expect(await waiting(page)).toEqual({ stored: [], page: [] });
      await expect(toast(page)).toContainText(name === 'Focus' ? "so a Focus session can't be saved." : name === 'Away' ? "so Away can't be saved." : "so a break can't be saved.");
    }
    await advance(page, 30);
    if (began) await act(page, state.end); else if (from === 'a break') await act(page, () => { endBreak(); });
    if ((await shown(page)) === 'running') await act(page, () => { stopAndLog(); });
    expect(await shown(page), `${over}`).toBe('nothing');
    await advance(page, 5); await act(page, () => { _startTimer('Next'); }); expect(await shown(page), `${over}`).toBe('running');
    await advance(page, 10); await act(page, () => { stopAndLog(); });
    await page.evaluate(() => localStorage.removeItem('ta3-accounting-room-v1')); await advance(page, 5); await back(d);
    const first = from === 'nothing' ? [] : from === 'a break' ? [['Work', 0, 5], ['Break', 5, began ? 10 : 40]] : began ? [['Work', 0, 5]] : [['Work', 0, 35]];
    const lead = from === 'a break' ? 10 : 5;
    expect(await serverSince(d.world, d.uid), `${over}`).toEqual([...first, ...(began ? [[state.logged, lead, lead + 30]] : []), ['Next', lead + 35, lead + 45]]);
    await page.evaluate(() => localStorage.clear()); await page.close();
  }
  // Focus from a session takes three changes: that session's end, Focus, and its own end.
  expect(begun).toEqual(name === 'Focus' && from === 'a session' ? [false, false, false, false, false, true] : [false, false, false, true, true, true]);
});

for (const name of Object.keys(STATES)) for (const ended of [false, true]) test(`${name} begun with the released version${ended ? ', its end pressed there too' : ''}: with this version it can be ended and work goes on`, async ({ context }) => {
  test.setTimeout(150_000);
  const state = STATES[name], d = await device(context, `live_${name}_${ended}`, { build: PREVIOUS }), { page } = d;
  await actSent(page, () => { _startTimer('Work'); }); await advance(page, 5);
  await actSent(page, state.begin); expect(await page.evaluate(state.confirmed)).toBe(true); await advance(page, 30);
  if (ended) { await cut(d, 'offline'); await act(page, state.end); d.who.offline = false; } // there the end only waits when offline
  lab.build = null; await fillTo(page, 30_000); d.how = 'full'; await reload(d);
  if (!ended) { expect(await page.evaluate(state.confirmed)).toBe(true); await act(page, state.end); }
  expect(await shown(page)).toBe(state.left); expect((await waiting(page)).stored).toHaveLength(1);
  if (state.left === 'running') { await advance(page, 5); await press(page, /^Stop$/); }
  await advance(page, 5); await press(page, /^Start: Call the bank/); expect(await shown(page)).toBe('running');
  await advance(page, 10); await press(page, /^Stop$/); expect(await shown(page)).toBe('nothing');
  await page.evaluate(() => localStorage.removeItem('ta3-accounting-room-v1')); await advance(page, 5); await back(d);
  const next = state.left === 'running' ? 45 : 40;
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 5], [state.logged, 5, 35], ...(state.left === 'running' ? [['Work', 35, 40]] : []), ['Call the bank', next, next + 10]]);
});

for (const how of ['full', 'offline']) test(`${how}: a break that runs out goes back to the work by itself, once, and that can be stopped`, async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, `runs_out_${how}`), { page } = d;
  await actSent(page, () => { _startTimer('Work'); }); await advance(page, 10); await actSent(page, () => { startBreak(5); }); await cut(d, how);
  await advance(page, 5); await expect.poll(() => shown(page)).toBe('running'); await settle(page);
  await page.waitForTimeout(2_500); expect((await waiting(page)).stored).toEqual(['break-end']);
  await reload(d); expect(await shown(page)).toBe('running'); await expect(page.locator('#recovery-overlay')).toBeHidden();
  await advance(page, 20); await press(page, /^Stop$/); expect(await shown(page)).toBe('nothing');
  await page.waitForTimeout(1_500); expect((await waiting(page)).stored).toEqual(['break-end', 'stop-and-log']);
  await advance(page, 30); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 10], ['Break', 10, 15], ['Work', 15, 35]]);
});

for (const how of ['full', 'offline']) for (const phase of ['break', 'next round']) test(`${how}: Focus is left in its ${phase} while its own phases wait`, async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, `phases_${how}_${phase.length}`), { page } = d;
  await page.evaluate(auto => { _pomodoroAutoStart = auto; }, phase === 'next round');
  await act(page, () => { enterFocusMode({ task: 'Deep reading', workMinutes: 25, autoStart: true }); }); await advance(page, 5); await cut(d, how);
  await advance(page, 20); await expect.poll(async () => (await waiting(page)).stored).toEqual(['focus-end-work']);
  if (phase === 'next round') { await advance(page, 5); await expect.poll(async () => (await waiting(page)).stored).toEqual(['focus-end-work', 'focus-end-break']); await reload(d); await advance(page, 10); }
  else await advance(page, 2);
  expect(await shown(page)).toBe('focus');
  await act(page, () => { confirmExitFocus(); }); expect(await shown(page)).toBe('nothing'); await expect(page.locator('#focus-overlay')).toBeHidden();
  const kept = await waiting(page); expect(kept.stored.toSorted()).toEqual(phase === 'break' ? ['focus-end-break', 'focus-end-work'] : ['focus-end-break', 'focus-end-break', 'focus-end-work', 'focus-end-work']);
  await act(page, () => { confirmExitFocus(); }); await reload(d); expect(await waiting(page)).toEqual(kept); expect(await shown(page)).toBe('nothing');
  await expect(page.locator('#focus-overlay')).toBeHidden();
  await advance(page, 5); await press(page, /^Start: Call the bank/); await advance(page, 10); await press(page, /^Stop$/);
  await advance(page, 5); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual(phase === 'break' ? [['Deep reading', 0, 25], ['Call the bank', 32, 42]]
    : [['Deep reading', 0, 25], ['Deep reading', 30, 40], ['Call the bank', 45, 55]]);
  await expect(page.locator('#focus-overlay')).toBeHidden(); expect(await shown(page)).toBe('nothing');
});

for (const how of ['full', 'offline']) for (const reloads of [false, true]) test(`${how}: Focus that runs out by itself, its break too, asks for what comes next${reloads ? ', also when the app was closed meanwhile' : ''}`, async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, `runs_out_${how}_${reloads}`), { page } = d, overlay = page.locator('#focus-overlay');
  await act(page, () => { enterFocusMode({ task: 'Deep reading', workMinutes: 25, autoStart: true }); }); await advance(page, 5); await cut(d, how);
  if (reloads) { await page.evaluate(() => clearInterval(_focusProducerTicker)); await advance(page, 35); await reload(d); } else await advance(page, 35);
  await expect.poll(async () => (await waiting(page)).stored.toSorted()).toEqual(['focus-end-break', 'focus-end-work']);
  await expect(overlay).toContainText('BREAK DONE'); await expect(overlay.getByRole('button', { name: 'Start next session', exact: true })).toBeVisible(); expect(await shown(page)).toBe('nothing');
  await overlay.getByRole('button', { name: /exit/i }).first().click(); await expect(overlay).toBeHidden(); await expect(toast(page)).not.toContainText("can't end");
  await advance(page, 5); await reload(d); await expect(overlay).toBeHidden(); await press(page, /^Start: Call the bank/); await advance(page, 10); await press(page, /^Stop$/);
  await advance(page, 5); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Deep reading', 0, 25], ['Call the bank', 45, 55]]);
});

for (const how of ['full', 'offline']) for (const name of ['Away', 'break', 'Focus', 'session']) test(`${how}: ${name === 'session' ? 'a session' : name} is ended although a log by hand waits`, async ({ context }) => {
  test.setTimeout(120_000);
  const state = STATES[name], d = await device(context, `hand_${how}_${name}`), { page } = d;
  await actSent(page, () => { _startTimer('Work'); }); await advance(page, 10); if (state) await actSent(page, state.begin);
  await advance(page, 5); await cut(d, how);
  await act(page, at => { const input = { id: at - 60_000, ts: at - 60_000, tsStart: at - 6 * 60_000, blockIntervalMin: 5, date: toDateKey(new Date(at)), activity: 'By hand', energy: 'shallow', onPlan: true, retro: true };
    stageAccountingChange('retro-log', draft => { draft.entries.unshift(input); }); }, T0 - 30 * MIN);
  expect((await waiting(page)).stored).toEqual(['retro-log']);
  if (how === 'full') await expect(page.locator('#time-ack-status')).toContainText(state ? 'New changes are not possible until there is room.' : 'saved here but not sent yet');
  await advance(page, 5); await act(page, state?.end || (() => { stopAndLog(); }));
  expect(await shown(page)).toBe(state?.left || 'nothing');
  if (state?.left === 'running') { await advance(page, 5); await act(page, () => { stopAndLog(); }); }
  await reload(d); await advance(page, 5); await act(page, () => { _startTimer('Next'); }); expect(await shown(page)).toBe('running');
  await advance(page, 10); await act(page, () => { stopAndLog(); }); await advance(page, 5); await back(d);
  const next = state?.left === 'running' ? 30 : 25;
  expect(await serverSince(d.world, d.uid)).toEqual([...(state ? [['Work', 0, 10], [state.logged, 10, 20]] : [['Work', 0, 20]]), ...(state?.left === 'running' ? [['Work', 20, 25]] : []), ['Next', next, next + 10]]);
  expect(Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`)).filter(entry => entry.activity === 'By hand')).toHaveLength(1);
});

for (const from of ['Away', 'break']) test(`full: a new task out of ${from} ends it, runs, and can be stopped`, async ({ context }) => {
  test.setTimeout(90_000);
  const state = STATES[from], d = await device(context, `switch_${from}`), { page } = d, card = page.locator('#household-timer');
  await actSent(page, () => { _startTimer('Work'); }); await advance(page, 10); await actSent(page, state.begin); await advance(page, 5); await cut(d, 'full'); await advance(page, 5);
  await act(page, () => { startOrSwitchTask('Reading'); });
  expect(await shown(page)).toBe('running'); await expect(card).toContainText('Reading'); await expect(card).toContainText('Running · saved here, waiting for room');
  await reload(d); await expect(card).toContainText('Reading'); await advance(page, 10); await press(page, /^Stop$/); expect(await shown(page)).toBe('nothing');
  await advance(page, 5); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 10], [state.logged, 10, 20], ['Reading', 20, 30]]);
});

test('an end that not even fits on the device says so: the state stays on, nothing false is said, and it is kept once there is room', async ({ context }) => {
  test.setTimeout(120_000);
  for (const name of Object.keys(STATES)) {
    const state = STATES[name], d = await device(context, `page_${name}`), { page } = d;
    await actSent(page, state.begin === STATES.break.begin ? () => { _startTimer('Work'); } : () => {});
    await actSent(page, state.begin); expect(await page.evaluate(state.confirmed)).toBe(true); await advance(page, 10);
    await fillTo(page, 300); await act(page, () => accountingCoordinator().makeRoom(1_000_000)); await fillTo(page, 300); // nothing is left that the app could free
    await act(page, state.end); expect((await waiting(page)).page).toHaveLength(1);
    expect(await page.evaluate(state.confirmed)).toBe(true);
    await expect(page.locator('#household-timer')).toContainText('is not saved yet · keep this page open');
    await act(page, state.end); await expect(toast(page)).toContainText('is not saved yet. Keep this page open.');
    expect((await waiting(page)).page).toHaveLength(1);
    await page.evaluate(() => localStorage.removeItem('zz-filler')); await checkNow(page); await settle(page);
    expect(await waiting(page)).toEqual({ stored: [], page: [] }); expect(await page.evaluate(state.confirmed)).toBe(false);
    expect(await serverSince(d.world, d.uid)).toEqual([[state.logged, 0, 10]]);
    await page.evaluate(() => localStorage.clear()); await page.close();
  }
});

test('an automatic refresh that found no room itself does not stand in the way: the end of Away, a break, Focus or a session is taken all the same', async ({ context }) => {
  test.setTimeout(240_000);
  const states = { ...STATES, session: { begin: () => { _startTimer('Work'); }, end: () => { stopAndLog(); }, logged: 'Work' } };
  for (const [name, state] of Object.entries(states)) {
    const d = await device(context, `refresh_${name}`), { page } = d, heldNames = () => page.evaluate(() => accountingCoordinator().failedCaptures(roomCode).map(operation => operation.input.name));
    if (name === 'break') await actSent(page, () => { _startTimer('Work'); });
    await actSent(page, state.begin); await advance(page, 10);
    await expect(async () => {
      // An earlier refresh that did fit would be used again: everything is sent first, and the last room goes in the same moment as the new one.
      await page.evaluate(() => localStorage.removeItem('zz-filler')); await checkNow(page); await settle(page);
      await fillTo(page, 100); await page.evaluate(() => accountingCoordinator().makeRoom(1_000_000));
      await page.evaluate(LIMIT => {
        localStorage.removeItem('zz-filler');
        localStorage.setItem('zz-filler', 'f'.repeat(LIMIT - 109 - Object.keys(localStorage).reduce((sum, key) => sum + key.length + localStorage.getItem(key).length, 0)));
        return hydrateAccounting().catch(() => {}); // it finds no room: that is what this is for
      }, LIMIT);
      expect(await heldNames()).toEqual(['hydrate-accounting']);
    }).toPass({ timeout: 40_000 });
    await page.evaluate(() => renderTimeAckStatus()); // as the next redraw does
    await expect(page.locator('#time-ack-status')).toContainText('Storage on this device is full'); // it is, though nothing of the person waits
    await act(page, state.end); expect((await waiting(page)).page).toHaveLength(1);
    await expect(page.locator('#time-ack-status')).toContainText('1 change is held in this page only. Keep this page open.');
    await page.evaluate(() => localStorage.removeItem('zz-filler')); await checkNow(page); await settle(page);
    expect(await waiting(page)).toEqual({ stored: [], page: [] }); expect(await heldNames()).toEqual([]);
    expect(await serverSince(d.world, d.uid)).toEqual([[state.logged, 0, 10]]); expect(d.errors).toEqual([]);
    await page.evaluate(() => localStorage.clear()); await page.close();
  }
});

test('the end of a break that fits only after the app has freed room is kept at once, and the message says so', async ({ context }) => {
  const d = await device(context, 'freed'), { page } = d;
  await actSent(page, () => { _startTimer('Work'); }); await actSent(page, STATES.break.begin); await advance(page, 10); await fillTo(page, 300);
  await act(page, STATES.break.end); expect(await waiting(page)).toEqual({ stored: ['break-end'], page: [] });
  await expect(toast(page)).toContainText('Your break has ended. That is saved on this device'); expect(await shown(page)).toBe('running');
  d.how = 'full'; await back(d); expect(await serverSince(d.world, d.uid)).toEqual([['Break', 0, 10]]);
});

const second = async (browser, d) => {
  const other = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' }), at = await d.page.evaluate(() => Date.now());
  await lab.prepare(other, d.world, { uid: d.uid });
  await other.addInitScript(at => { if (location.protocol === 'http:' && localStorage.getItem('ta3-device-id') === 'proof-device') { localStorage.setItem('ta3-device-id', 'second-device'); localStorage.setItem('__now', String(at)); } }, at);
  const page = await other.newPage(); page.on('dialog', dialog => dialog.accept().catch(() => {}));
  await lab.open(page, { uid: d.uid }); await settle(page);
  return { page, close: () => other.close() };
};

test('another device ended the same Away while this one was offline: its time is there once, the rest of it is offered, the next session arrives by itself, and nothing blocks', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'peer_end'), { page } = d;
  await act(page, () => { startAway('Lunch'); }); await advance(page, 10); await cut(d, 'offline');
  const pc = await second(browser, d); await advance(pc.page, 5); await act(pc.page, () => { toggleAway(); }); await pc.close();
  await advance(page, 10); await act(page, () => { toggleAway(); }); expect(await shown(page)).toBe('nothing');
  await advance(page, 5); await act(page, () => { _startTimer('Next'); }); await advance(page, 10); await act(page, () => { stopAndLog(); });
  d.how = 'online'; d.who.offline = false; await reload(d); await checkNow(page); await settle(page);
  // Since TASK-128 the next session goes on by itself: nobody else has any of its time. Before, it was only offered.
  await expect.poll(() => serverSince(d.world, d.uid), { timeout: 20_000 }).toEqual([['Lunch', 0, 15], ['Next', 25, 35]]);
  // Each listed with exactly the time that no session on the server covers. The page may hear of the other device's entry a moment after
  // its own changes have settled; until then the list still names the whole time.
  await expect.poll(() => page.evaluate(T0 => accountingReviewItems().filter(item => item.loggable).map(item => [item.activity, item.gaps.map(gap => gap.map(at => (at - T0) / 60_000))]), T0), { timeout: 20_000 })
    .toEqual([['Lunch', [[15, 20]]]]);
  expect(await page.evaluate(() => accountingHasPending())).toBe(false);
  await act(page, () => { _startTimer('After'); }); await advance(page, 5); await act(page, () => { stopAndLog(); }); expect(await serverSince(d.world, d.uid)).toContainEqual(['After', 35, 40]);
});

test('full: a session of another device is stopped here, shown as stopped, and the next task starts', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'remote_stop'), { page } = d, card = page.locator('#household-timer');
  const pc = await second(browser, d); await act(pc.page, () => { _startTimer('On the PC'); });
  await expect(card).toContainText('Running on another device'); await advance(page, 20); await cut(d, 'full');
  await act(page, () => { stopAndLog(); });
  const over = async () => { expect(await shown(page)).toBe('nothing'); await expect(card).toBeHidden(); await expect(page.locator('body')).not.toContainText('Running on another device', { useInnerText: true }); };
  await over(); await act(page, () => { stopAndLog(); }); expect((await waiting(page)).stored).toEqual(['stop-and-log']); await reload(d); await over();
  await advance(page, 5); await press(page, /^Start: Call the bank/); expect(await shown(page)).toBe('running'); await advance(page, 10); await press(page, /^Stop$/); await over();
  await advance(page, 5); await back(d); await pc.close();
  expect(await serverSince(d.world, d.uid)).toEqual([['On the PC', 0, 20], ['Call the bank', 25, 35]]);
});

for (const kept of [true, false]) test(`"Everything you logged here is sent" is not said while ${kept ? 'time is kept here for review' : 'a copy of time the server already has is listed'} (120-12)`, async ({ context, browser }) => {
  test.setTimeout(150_000);
  const d = await device(context, `kept_${kept}`), { page } = d, line = page.locator('#time-ack-status');
  const notice = async over => { await nearLine(page, over); await page.evaluate(() => { _roomLow = { at: 0, low: false }; renderTimeAckStatus(); }); await expect(line).toContainText(/^Storage on this device is/); };
  await notice(10_000); await expect(line).toContainText('Everything you logged here is sent.'); await notice(60_000); await expect(line).toContainText('Your time is still saved and sent.');
  await page.evaluate(() => { localStorage.removeItem('zz-filler'); localStorage.removeItem('ta3-accounting-room-v1'); });
  // Both devices stop the same session, this one offline. Stopped earlier on the other one, the rest of this one's time is on no server.
  await act(page, () => { _startTimer('On the phone'); }); await advance(page, 20); await cut(d, 'offline');
  const stop = () => act(page, () => { stopAndLog(); });
  if (!kept) { await advance(page, 40); await stop(); }
  const pc = await second(browser, d); await act(pc.page, () => { stopAndLog(); }); await advance(pc.page, 5); await act(pc.page, () => { _startTimer('On the PC'); }); await advance(pc.page, 5); await act(pc.page, () => { stopAndLog(); }); await pc.close();
  if (kept) { await advance(page, 40); await stop(); }
  await advance(page, 30); d.how = 'online'; d.who.offline = false; await reload(d); await checkNow(page);
  expect(await waiting(page)).toMatchObject({ page: [] }); expect(await page.evaluate(() => accountingReviewItems().map(item => item.loggable))).toEqual([kept]);
  await notice(10_000); await expect(line).toContainText(kept ? 'full. Some of your time was not saved to your account and is kept here for you to review. New time is saved here, but not sent until there is room.'
    : 'full. New time is saved here, but not sent until there is room.'); await expect(line).not.toContainText('Everything');
  await notice(60_000); await expect(line).toContainText('almost full. New time is still saved and sent.'); await expect(line).not.toContainText('Your time');
  expect(await page.evaluate(() => accountingFullText({ stored: 0, page: 0, blocked: false }))).not.toContain('Everything');
});

for (const how of ['full', 'offline']) test(`${how}: a second tab shows the end too, and pressing it there again changes nothing`, async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, `tabs_${how}`), { page } = d; await act(page, () => { startAway('Lunch'); }); await advance(page, 5);
  const other = await context.newPage(); other.on('dialog', dialog => dialog.accept().catch(() => {})); await lab.open(other, d.who); await settle(other);
  await expect(other.locator('#household-timer')).toContainText('Lunch');
  await cut(d, how); if (how === 'offline') await other.evaluate(() => firebase.database().goOffline());
  await advance(page, 5); await act(page, () => { toggleAway(); });
  await expect(other.locator('#household-timer')).toBeHidden(); expect(await shown(other)).toBe('nothing');
  await act(other, () => { toggleAway(); }); await expect(toast(other)).toContainText('Away has already ended'); expect((await waiting(page)).stored).toEqual(['end-away']);
  await advance(page, 5); await act(other, () => { _startTimer('Next'); }); await expect(page.locator('#household-timer')).toContainText('Next');
  if (how === 'full') for (const each of [page, other]) await expect(each.locator('#time-ack-status')).toContainText('2 changes are saved here');
  await advance(page, 10); await act(page, () => { stopAndLog(); }); await expect(other.locator('#household-timer')).toBeHidden();
  await other.close(); await advance(page, 5); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Lunch', 0, 10], ['Next', 15, 25]]);
});

for (const name of Object.keys(STATES)) test(`the plain released version stops at the task behind the waiting end of ${name} (so never go back to it), and with this version everything still arrives`, async ({ context }) => {
  test.setTimeout(120_000);
  const state = STATES[name], d = await device(context, `rollback_${name}`), { page } = d;
  await actSent(page, () => { _startTimer('Work'); }); await advance(page, 10); await actSent(page, state.begin); await advance(page, 5); await cut(d, 'offline'); await advance(page, 5);
  await act(page, state.end); await advance(page, 5); if (state.left === 'running') { await act(page, () => { stopAndLog(); }); await advance(page, 5); }
  await act(page, () => { _startTimer('Next'); }); await advance(page, 10); await act(page, () => { stopAndLog(); });
  const kept = (await waiting(page)).stored.length;
  lab.build = PREVIOUS; await lab.open(page, d.who, { ready: false }); await settle(page); // still offline: it only reads what waits
  expect((await waiting(page)).stored).toHaveLength(kept);
  // Online it sends the end, but cannot tell what the next press follows: it keeps that and what comes after it.
  d.who.offline = d.who.alone = false; await lab.open(page, d.who, { ready: false }); await settle(page);
  await expect.poll(async () => (await waiting(page)).stored.length, { timeout: 15_000 }).toBe(kept - 1);
  expect((await serverSince(d.world, d.uid)).at(-1)).toEqual([state.logged, 10, 20]);
  lab.build = null; await advance(page, 30); await back(d);
  const next = state.left === 'running' ? 30 : 25;
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 10], [state.logged, 10, 20], ...(state.left === 'running' ? [['Work', 20, 25]] : []), ['Next', next, next + 10]]);
});

// The way back is a build of its own (review 120-14, DECISIONS #79 limit 15). Pressed there: the running session is stopped, the next one started and
// stopped; then forward again to this version, on a device that is still full or offline, or on line again as soon as that build opens.
for (const how of ['full', 'offline', 'ordinary']) for (const name of Object.keys(STATES)) test(`${how}: going back to the way-back build while the end of ${name} waits with a session running behind it: every press is taken there, and all arrives with its own times`, async ({ context }) => {
  test.setTimeout(120_000);
  const state = STATES[name], d = await device(context, `wayback_${how}_${name}`), { page } = d, online = how === 'ordinary';
  await actSent(page, () => { _startTimer('Work'); }); await advance(page, 10); await actSent(page, state.begin); await advance(page, 5);
  await cut(d, how === 'full' ? 'full' : 'offline');
  if (how === 'full') await fillPastLine(page);
  await advance(page, 5); await act(page, state.end); if (state.left === 'running') { await advance(page, 2); await act(page, () => { stopAndLog(); }); await advance(page, 3); } else await advance(page, 5);
  await act(page, () => { _startTimer('Next'); }); expect((await waiting(page)).stored.length).toBeGreaterThan(1);
  if (online) { d.how = 'online'; d.who.offline = false; }
  lab.build = WAY_BACK; await reload(d); const runs = () => page.evaluate(() => { const view = ordinaryProvisionalState(); return view ? view.frame.running && !view.conflict && view.frame.currentTask : running && currentTask; });
  expect(await runs()).toBe('Next'); await advance(page, 10); await act(page, () => { stopAndLog(); }); expect(await runs()).toBe(false);
  await advance(page, 5); await act(page, () => { _startTimer('There'); }); expect(await runs()).toBe('There'); await reload(d); await advance(page, 10); await act(page, () => { stopAndLog(); }); expect(await runs()).toBe(false);
  expect((await waiting(page)).page).toEqual([]); expect(await page.evaluate(() => window._accountingLegacyLoadError || null)).toBeNull();
  lab.build = null; await advance(page, 5); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 10], [state.logged, 10, 20], ...(state.left === 'running' ? [['Work', 20, 22]] : []), ['Next', 25, 35], ['There', 40, 50]]);
  expect(await shown(page)).toBe('nothing');
});
