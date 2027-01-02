// TASK-120, review round 2: what the screens say and allow while a Stop waits on this device (full or offline). Real clicks.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { MIN, T0, advance, checkNow, fillTo, serverSince, settle, shortEntries, startHarness, waiting } from './full-storage-support.js';

let lab;
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' }); // the zone of the made-up account
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());

async function device(context, uid, { count = 20, items = [] } = {}) {
  const who = { uid }, world = await lab.world(uid, shortEntries(count)), page = await context.newPage();
  page.on('dialog', dialog => dialog.accept().catch(() => {}));
  await lab.prepare(context, world, who);
  // `who.offline` cuts requests only: the live connection still brings the plan, but nothing is sent. `who.alone`: no connection at all.
  await context.routeWebSocket('**/*', socket => { if (who.offline && who.alone) socket.close(); else socket.connectToServer(); });
  await lab.open(page, who); await settle(page);
  if (items.length) await page.evaluate(async items => {
    for (let i = 0; i < 100 && !globalThis.PlanAuthority?.current(); i++) await new Promise(done => setTimeout(done, 100));
    for (const task of items) PlanAuthority.addItem({ destination: PlanAuthority.current(), item: createPlanItem(task, '', 'priority') });
    refreshAuthoritativePlanSurfaces();
  }, items);
  return { who, world, page, uid, how: 'online' };
}
const reload = async d => { await lab.open(d.page, d.who, { ready: d.how !== 'offline' }); await settle(d.page); };
const act = async (page, action, arg) => { const result = await page.evaluate(action, arg); await settle(page); return result; };
/** From now on nothing can be sent: no room on the device, or no connection. */
async function cut(d, how) {
  d.how = how;
  if (how === 'full') return fillTo(d.page, 30_000);
  d.who.offline = true;
  await d.page.evaluate(() => firebase.database().goOffline());
  await expect.poll(() => d.page.evaluate(() => _timeAckOnline.online)).toBe(false);
}
/** Room and connection are back; everything that waited is sent. */
async function back(d) {
  d.how = 'online'; d.who.offline = d.who.alone = false;
  await d.page.evaluate(() => localStorage.removeItem('zz-filler'));
  await reload(d); await checkNow(d.page);
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
}
const press = async (page, name) => { await page.getByRole('button', { name }).filter({ visible: true }).first().click(); await settle(page); };
/** Two lines kept free on a device with much time: `over` characters above the line where it stops sending. */
const nearLine = async (page, over) => {
  await page.evaluate(() => { localStorage.removeItem('ta3-entries:' + roomCode); localStorage.setItem('ta3-accounting-room-v1', '200000'); });
  await fillTo(page, 200_000 + over);
  expect(await page.evaluate(() => accountingCoordinator().recordRoom())).toBe(over);
};

for (const how of ['full', 'offline']) for (const reloads of [false, true]) test(`${how}: after Stop no screen says the session still runs, and the next task starts, stops and is marked done${reloads ? ', with reloads in between' : ''}`, async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, `after_${how}_${reloads}`, { items: ['Write the report', 'Call the bank'] }), { page } = d;
  const card = page.locator('#household-timer');
  const again = async () => { if (reloads) await reload(d); };
  const stopped = async () => {
    await expect(card).toBeHidden();
    await expect(page.locator('body')).not.toContainText(/Tracking now|Working now/, { useInnerText: true });
    await expect(page.getByRole('button', { name: /^(■ ?)?Stop\b/ }).filter({ visible: true })).toHaveCount(0);
    expect(await page.evaluate(() => { const { running, waits } = shownTimer(); return { running, waits }; })).toEqual({ running: false, waits: true });
  };
  await press(page, /^Start: Write the report/); await expect(card).toContainText('Write the report');
  await advance(page, 20); await cut(d, how);
  await press(page, /^Stop$/); await stopped(); await again(); await stopped();
  await expect(page.locator('#household-mine, #household-next').filter({ hasText: 'Saved, not sent yet' }).first()).toBeVisible({ timeout: 15_000 }); // a page that just opened says it after 10 real seconds
  await advance(page, 5);

  await press(page, /^Start: Call the bank/);
  const running = async () => { await expect(card).toBeVisible(); await expect(card).toContainText('Call the bank');
    await expect(card).toContainText(how === 'full' ? 'Running · saved here, waiting for room' : 'Tracking now · not synced yet', { timeout: 15_000 }); }; // it says so after 10 real seconds
  await running(); await again(); await running();
  // Ticking the finished first task must not stop the second one, which is what runs.
  await advance(page, 10); await press(page, /^Mark done: Write the report/); await running();
  await advance(page, 20); await press(page, /^Stop$/); await stopped(); await again(); await stopped();
  expect((await waiting(page)).page).toEqual([]);

  await advance(page, 60); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Write the report', 0, 20], ['Call the bank', 25, 55]]);
  await expect(card).toBeHidden(); await expect(page.locator('#household-next')).toContainText(/Call the bank.*Logged/s);
});

test('opened again with no connection at all after a Stop: nothing runs, and a typed task starts and stops with the right times', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'alone', { items: ['Write the report'] }), { page } = d, card = page.locator('#household-timer');
  await press(page, /^Start: Write the report/); await advance(page, 20); await cut(d, 'offline'); d.who.alone = true;
  await press(page, /^Stop$/); await reload(d); await expect(card).toBeHidden();
  await advance(page, 5); await press(page, /^Start timer$/); // the task list itself needs the connection
  await page.locator('#hero-task-input').fill('Call the bank'); await page.locator('#hero-task-input').press('Enter'); await settle(page);
  await expect(card).toContainText('Call the bank'); await reload(d); await expect(card).toContainText('Tracking now · not synced yet', { timeout: 15_000 });
  await advance(page, 30); await press(page, /^Stop$/); await expect(card).toBeHidden(); await reload(d); await expect(card).toBeHidden();
  await advance(page, 60); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Write the report', 0, 20], ['Call the bank', 25, 55]]);
});

for (const how of ['full', 'offline']) test(`${how}: marking the running task done stops it once, a common activity then starts, and a second one is refused plainly`, async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, `chips_${how}`, { items: ['Write the report', 'Call the bank'] }), { page } = d, card = page.locator('#household-timer');
  await press(page, /^Start: Write the report/); await advance(page, 20); await cut(d, how);
  await press(page, /^Mark done: Write the report/); await expect(card).toBeHidden();
  await advance(page, 5);
  const chip = name => act(page, name => { [...document.querySelectorAll('#recent-chips .chip')].find(button => button.title === name).click(); }, name);
  await chip('Reading');
  await expect(card).toContainText('Reading');
  await advance(page, 10); await chip('Gym');
  await expect(card).toContainText('Reading'); // a switch is one more change: it can only wait for room or the connection, so it is not taken
  expect((await waiting(page)).stored).toEqual(['stop-and-log', 'start-timer']);
  await press(page, /^Stop$/); await expect(card).toBeHidden();
  await advance(page, 30); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Write the report', 0, 20], ['Reading', 25, 35]]);
});

for (const how of ['full', 'offline']) for (const [answer, minutes] of [['accidental', 10], ['accidental', 45], ['closed on purpose', 10]]) test(`${how}: "Timer was running", ${answer} after ${minutes} minutes: one answer closes it, and Start and Stop work after it`, async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, `asked_${how}_${answer.length}_${minutes}`), { page } = d, question = page.locator('#recovery-overlay'), accidental = answer === 'accidental';
  await act(page, () => { _startTimer('Session 1'); }); await advance(page, 20);
  if (how === 'full') await fillTo(page, 30_000);
  await page.goto('about:blank'); await page.goto(lab.url + 'style.css'); await advance(page, minutes); // the page was closed for a while
  d.how = how; d.who.offline = d.who.alone = how === 'offline'; await reload(d);
  await expect(question).toBeVisible();
  // Both buttons in one go: only the first counts.
  await page.evaluate(first => { const buttons = [...document.querySelectorAll('#recovery-overlay button')], one = buttons.find(b => b.getAttribute('onclick').includes(`(${first})`)), other = buttons.find(b => b.getAttribute('onclick').includes(`(${!first})`)); one.click(); one.click(); other.click(); }, !accidental);
  await expect(question).toBeHidden({ timeout: 2_000 }); await settle(page);
  expect(await waiting(page)).toEqual({ stored: accidental ? [] : ['stop-and-log'], page: [] });
  expect(await page.evaluate(() => shownTimer().running)).toBe(accidental);
  await reload(d); await expect(question).toBeHidden();
  await advance(page, 5);
  const now = 20 + minutes + 5;
  if (accidental) await act(page, () => { stopAndLog(); });
  await advance(page, 5); await act(page, () => { _startTimer('Session 2'); });
  await advance(page, 10); await act(page, () => { stopAndLog(); });
  expect((await waiting(page)).stored).toEqual(['stop-and-log', 'start-timer', 'stop-and-log']);
  await advance(page, 60); await back(d);
  const [first, ...others] = await serverSince(d.world, d.uid);
  expect(others).toEqual([['Session 2', now + 5, now + 15]]);
  expect(first.slice(0, 2)).toEqual(['Session 1', 0]);
  if (accidental) expect(first[2]).toBe(now); else { expect(first[2]).toBeGreaterThan(0); expect(first[2]).toBeLessThanOrEqual(20); }
});

test('Focus from a running session: near the line either both steps are done, or nothing is changed', async ({ context }) => {
  test.setTimeout(170_000);
  const d = await device(context, 'two_steps', { count: 300 }), { page } = d, seen = [];
  for (const over of [17_000, 34_000, 46_000, 52_000]) { // three changes: the session's end, Focus, and the end of Focus
    await act(page, () => { _startTimer('Session'); }); await advance(page, 10); await nearLine(page, over);
    const sent = (await serverSince(d.world, d.uid)).length;
    const started = await act(page, () => enterFocusMode({ task: 'Focus session', workMinutes: 25, autoStart: true }));
    const state = await page.evaluate(() => ({ running, focus: pomodoroPhase, toast: document.getElementById('toast').innerText }));
    const logged = (await serverSince(d.world, d.uid)).length - sent;
    seen.push([over, !!started]);
    if (started) expect({ over, focus: state.focus, logged }).toEqual({ over, focus: 'work', logged: 1 });
    else { expect({ over, running: state.running, logged }).toEqual({ over, running: true, logged: 0 }); expect(state.toast).toContain('Your session is still running.'); expect(state.toast).not.toContain('Nothing was changed'); }
    await page.evaluate(() => localStorage.removeItem('zz-filler'));
    await reload(d); await checkNow(page);
    if (started) await act(page, () => confirmExitFocus()); else await act(page, () => { stopAndLog(); });
    await advance(page, 5); await reload(d);
    expect(await waiting(page)).toEqual({ stored: [], page: [] });
  }
  expect(seen).toEqual([[17_000, false], [34_000, false], [46_000, false], [52_000, true]]);
});

test('Focus from a break near the line: without room for its end too nothing is changed', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'two_break_no'), { page } = d;
  await act(page, async () => { await _startTimer('Work'); await startBreak(30); }); await advance(page, 7);
  for (const over of [17_000, 34_000, 46_000]) {
    await nearLine(page, over);
    expect(await act(page, () => enterFocusMode({ task: 'Focus session', workMinutes: 25, autoStart: true }))).toBe(false);
    expect(await page.evaluate(() => [breakActive, pomodoroPhase])).toEqual([true, 'idle']);
    await expect(page.locator('#toast')).toContainText('Your break is still running.');
  }
  await back(d);
  expect((await serverSince(d.world, d.uid)).filter(entry => entry[2] === 7)).toHaveLength(0);
});

test('Focus from a break, when another tab takes the room in the middle: the break ends and is kept, and the message says so', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'two_break'), { page } = d;
  await act(page, async () => { await _startTimer('Work'); await startBreak(30); }); await advance(page, 7); await nearLine(page, 52_000);
  await page.evaluate(() => { const real = stageAccountingChange; stageAccountingChange = async (name, ...rest) => { const done = await real(name, ...rest);
    if (name === 'enter-focus') localStorage.setItem('zz-filler', localStorage.getItem('zz-filler') + 'x'.repeat(40_000)); return done; }; });
  const started = await act(page, () => enterFocusMode({ task: 'Focus session', workMinutes: 25, autoStart: true }));
  expect(started).toBe(false);
  expect(await page.evaluate(() => breakActive)).toBe(false);
  await expect(page.locator('#toast')).toContainText('Your break has ended.'); await expect(page.locator('#toast')).not.toContainText('Nothing was changed');
  await back(d);
  expect((await serverSince(d.world, d.uid)).filter(entry => entry[2] === 7)).toHaveLength(1);
});

test('an edit that also updates the other entries: when only the edit fits, it is saved and the message says so', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edit_others', { count: 60 }), { page } = d;
  await act(page, () => { _startTimer('Work'); }); await advance(page, 3); await nearLine(page, 19_000);
  await page.evaluate(() => openEditEntry(entries.find(entry => entry.activity === 'Reading').id));
  await act(page, () => { setRetroEnergy('waste'); return saveRetroEntry(); });
  const wasted = async () => Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`)).filter(entry => entry.energy === 'waste').length;
  expect(await wasted()).toBe(1);
  await expect(page.locator('#toast')).toContainText("the other entries can't be updated"); await expect(page.locator('#toast')).toContainText('Your change to this entry is saved.');
  expect(await waiting(page)).toEqual({ stored: [], page: [] });
});

test('Log past time in the quick bar on a full device: kept, still there after a reload, sent once', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'quick_bar'), { page } = d;
  await cut(d, 'full');
  await page.evaluate(() => { document.getElementById('household-secondary').open = true; });
  const at = minutes => new Date(T0 - 7 * 3_600_000 + minutes * MIN).toISOString().slice(11, 16);
  await act(page, ([start, end]) => { document.getElementById('retro-task').value = 'Phone call'; document.getElementById('retro-qstart').value = start; document.getElementById('retro-qend').value = end;
    document.querySelector('.quick-retro-bar button[onclick="quickRetroLog()"]').click(); }, [at(-30), at(-10)]);
  expect(await waiting(page)).toEqual({ stored: ['quick-retro-log'], page: [] });
  await reload(d); expect(await waiting(page)).toEqual({ stored: ['quick-retro-log'], page: [] });
  await back(d); await reload(d);
  const saved = Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`)).filter(entry => entry.activity === 'Phone call');
  expect(saved.map(entry => [(entry.tsStart - T0) / MIN, (entry.ts - T0) / MIN])).toEqual([[-30, -10]]);
});

test('"almost full, still saved and sent" is shown only while there is room to send; at the line the words change', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'notice'), { page } = d, line = page.locator('#time-ack-status');
  const redraw = () => page.evaluate(() => { _roomLow = { at: 0, low: false }; renderTimeAckStatus(); });
  await nearLine(page, 60_000); await redraw();
  await expect(line).toContainText('almost full. Your time is still saved and sent.');
  await line.getByRole('button', { name: 'OK' }).click(); await expect(line).toBeHidden();
  await nearLine(page, 15_000); await redraw(); // under the room of one change: nothing more is sent
  await expect(line).not.toContainText('still saved and sent'); await expect(line).toContainText('not sent until there is room');
  await line.getByRole('button', { name: 'OK' }).click(); await expect(line).toBeHidden();
  await reload(d); await redraw(); await expect(line).toBeHidden();
  await nearLine(page, 60_000); await redraw(); await expect(line).toBeHidden(); // put away for a week, each by itself
});

test('with no room for one more Start and Stop the refusal does not promise them', async ({ context }) => {
  test.setTimeout(60_000);
  const d = await device(context, 'no_press'), { page } = d, toast = page.locator('#toast');
  await act(page, () => { _startTimer('Work'); }); await advance(page, 5);
  await nearLine(page, -1_000); await act(page, () => { startAway('Lunch'); });
  await expect(toast).toContainText('Start and Stop still work.');
  await fillTo(page, 6_000); await act(page, () => { startAway('Lunch'); });
  await expect(toast).toContainText('There is no room for a new Start and Stop either'); await expect(toast).not.toContainText('still work');
});

test('a Stop that only the open page can hold: the card says it is not saved yet, never "Tracking now", and it is sent once when there is room', async ({ context }) => {
  test.setTimeout(60_000);
  const d = await device(context, 'page_stop', { items: ['Write the report'] }), { page } = d, card = page.locator('#household-timer');
  await press(page, /^Start: Write the report/); await advance(page, 20); await fillTo(page, 1_000);
  await press(page, /^Stop$/);
  expect(await waiting(page)).toEqual({ stored: [], page: ['stop-and-log'] });
  await expect(card).toContainText('Stop not saved yet · keep this page open'); await expect(page.locator('#time-ack-status')).toContainText('held in this page only. Keep this page open.');
  await expect(page.locator('body')).not.toContainText(/Tracking now|Working now/, { useInnerText: true });
  await page.evaluate(() => localStorage.removeItem('zz-filler')); await checkNow(page);
  expect(await waiting(page)).toEqual({ stored: [], page: [] });
  expect(await serverSince(d.world, d.uid)).toEqual([['Write the report', 0, 20]]); await expect(card).toBeHidden();
});
