// The way back from version 20261225-storage (TASK-120, review 120-14; DECISIONS #79, limit 15). That version takes a Start or Stop behind an
// end of Away, a break or Focus, or a log by hand, that still waits on the device. This build must read such data written by the real code of
// that version, take every press on top of it, send everything with exact times, free a phone that locked itself, and be readable again
// when the newer version is back. Real presses, the real database SDK and rules, the browser's real storage limit.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { MIN, T0, advance, checkNow, fillTo, serverSince, settle, shortEntries, startHarness, waiting } from './full-storage-support.js';

const NEWER = '979de776', LOCKS = 'f4779a46', LIVE = '6ae42cb'; // the newer version; its build that could lock itself; the version live before this release
let lab;
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());
test.afterEach(() => { lab.build = null; });

const act = async (page, action, arg) => { const result = await page.evaluate(action, arg); await settle(page); return result; };
async function device(context, uid, build) {
  const who = { uid }, world = await lab.world(uid, shortEntries(20)), page = await context.newPage(), errors = [];
  page.on('dialog', dialog => dialog.accept().catch(() => {})); page.on('pageerror', error => errors.push(error.message));
  await lab.prepare(context, world, who); lab.build = build; await lab.open(page, who); await settle(page);
  return { who, world, page, uid, how: 'online', errors };
}
/** Opens the app with that build (null: this one), in the state the device is in. */
const open = async (d, build = lab.build) => { lab.build = build; await lab.open(d.page, d.who, { ready: d.how !== 'offline' }); await settle(d.page); };
async function cut(d, how) {
  d.how = how;
  // Full as the newer version means it: it stops sending with 200,000 characters left and keeps those for presses. This build does not.
  if (how === 'full') { await d.page.evaluate(() => localStorage.setItem('ta3-accounting-room-v1', '200000'));
    // Far over the line, and with nothing left that the app could free by itself; after a Focus that alone was enough room to send.
    await fillTo(d.page, 100_000); await d.page.evaluate(() => accountingCoordinator().makeRoom(1_000_000)); return fillTo(d.page, 100_000);
  }
  d.who.offline = true; await d.page.evaluate(() => firebase.database().goOffline());
  await expect.poll(() => d.page.evaluate(() => _timeAckOnline.online)).toBe(false);
}
const back = async (d, build = lab.build) => { d.how = 'online'; d.who.offline = false; await d.page.evaluate(() => localStorage.removeItem('zz-filler')); await open(d, build); await checkNow(d.page); };
const pending = page => page.evaluate(() => accountingHasPending());
const free = async page => expect(await page.evaluate(() => { let thrown = null; try { ordinaryProvisionalState(); } catch (error) { thrown = error.message; } return window._accountingLegacyLoadError || thrown; })).toBeNull();
const runs = page => page.evaluate(() => { const view = ordinaryProvisionalState(); return view ? view.frame.running && !view.conflict ? view.frame.currentTask : null : running ? currentTask : null; });
const kept = async page => (await waiting(page)).stored.length;
/** One press that must be taken: with something waiting it is kept on the device, else it is sent. */
async function pressed(d, action, arg, now) {
  const { page } = d, before = await kept(page); await act(page, action, arg); await free(page);
  expect(await runs(page)).toBe(now); expect((await waiting(page)).page).toEqual([]);
  // Offline it is kept. A full device may also send it: this build, like the released one, sends as long as the record can still be written.
  if (d.how === 'offline') expect(await kept(page)).toBe(before + 1);
}
const begin = (d, task) => pressed(d, task => { _startTimer(task); }, task, task), end = d => pressed(d, () => { stopAndLog(); }, null, null);

const STATES = {
  Away: { begin: () => { startAway('Lunch'); }, end: () => { toggleAway(); }, logged: [['Work', 0, 10], ['Lunch', 10, 20]] },
  break: { begin: () => { startBreak(60); }, end: () => { endBreak(); }, logged: [['Work', 0, 10], ['Break', 10, 20], ['Work', 20, 22]] },
  Focus: { begin: () => { enterFocusMode({ task: 'Deep reading', workMinutes: 60, autoStart: true }); }, end: () => { confirmExitFocus(); }, logged: [['Work', 0, 10], ['Deep reading', 10, 20]] },
  'a log by hand': { begin: null, end: () => { const ts = Date.now() - 80 * 60_000, input = { id: ts, ts, tsStart: ts - 5 * 60_000, blockIntervalMin: 5, date: toDateKey(new Date(ts)), activity: 'By hand', energy: 'shallow', onPlan: true, retro: true };
    stageAccountingChange('retro-log', draft => { draft.entries.unshift(input); }); }, logged: [['Work', 0, 22]] },
};

/** With the newer version: `name` begins at minute 10, its end is pressed at 20 without a way to send it, then 'First' from 25 to `stopped`. */
async function written(context, name, how, stopped, uid, item = null) {
  const state = STATES[name], d = await device(context, uid, NEWER), { page } = d;
  if (item) await page.evaluate(async item => {
    for (let i = 0; i < 100 && !globalThis.PlanAuthority?.current(); i++) await new Promise(done => setTimeout(done, 100));
    PlanAuthority.addItem({ destination: PlanAuthority.current(), item: createPlanItem(item, '', 'priority') }); refreshAuthoritativePlanSurfaces();
  }, item);
  await act(page, () => { _startTimer('Work'); }); await advance(page, 10); if (state.begin) await act(page, state.begin); await expect.poll(() => pending(page)).toBe(false);
  await advance(page, 5); await cut(d, how); await advance(page, 5); await act(page, state.end); await advance(page, 2);
  if (name === 'break' || !state.begin) await act(page, () => { stopAndLog(); });
  await advance(page, 3); await act(page, () => { _startTimer('First'); }); expect(await runs(page)).toBe('First');
  if (stopped) { await advance(page, 10); await act(page, () => { stopAndLog(); }); }
  expect((await waiting(page)).page).toEqual([]); expect((await waiting(page)).stored.length).toBeGreaterThan(1);
  return d;
}

// `how`: the device is still full or offline with this build, or on line again as soon as this build opens ('ordinary').
for (const how of ['full', 'offline', 'ordinary']) for (const name of Object.keys(STATES)) test(`${how}: ${name} ended with the newer version while nothing could be sent, and a session running behind it: this build takes every press and all times are exact, also after going forward again`, async ({ context }) => {
  test.setTimeout(120_000);
  const d = await written(context, name, how === 'full' ? 'full' : 'offline', false, `back_${how}_${Object.keys(STATES).indexOf(name)}`), { page } = d;
  if (how === 'ordinary') await back(d, null); else await open(d, null);
  await free(page); expect(await runs(page)).toBe('First');
  await advance(page, 10); await end(d); await advance(page, 5); await begin(d, 'Second'); await open(d); expect(await runs(page)).toBe('Second'); await advance(page, 10); await end(d);
  // Half of them forward with what still waits, the others only when everything was sent from here.
  const forwardFirst = ['Away', 'Focus'].includes(name);
  if (!forwardFirst) { await back(d, null); expect(await pending(page)).toBe(false); }
  await open(d, NEWER); await free(page); await advance(page, 5); await begin(d, 'Third'); await advance(page, 10); await end(d);
  await back(d); await free(page); expect(await pending(page)).toBe(false); expect(await page.evaluate(() => accountingReviewItems().length)).toBe(0);
  expect(await serverSince(d.world, d.uid)).toEqual([...STATES[name].logged, ['First', 25, 35], ['Second', 40, 50], ['Third', 55, 65]]);
  if (!STATES[name].begin) expect(Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`)).filter(entry => entry.activity === 'By hand')).toHaveLength(1);
  expect(d.errors).toEqual([]);
});

/** Another device of the same account does `actions` ([minutes to wait first, press]) with this build, from `minute`, then closes. */
async function peer(browser, d, actions, minute) {
  const other = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' });
  await lab.prepare(other, d.world, { uid: d.uid });
  await other.addInitScript(at => { if (location.protocol === 'http:' && localStorage.getItem('ta3-device-id') === 'proof-device') { localStorage.setItem('ta3-device-id', 'second-device'); localStorage.setItem('__now', String(at)); } }, T0 + minute * MIN);
  const page = await other.newPage(), build = lab.build; page.on('dialog', dialog => dialog.accept().catch(() => {}));
  lab.build = null; await lab.open(page, { uid: d.uid }); await settle(page); lab.build = build;
  for (const [minutes, press] of actions) { await advance(page, minutes); await act(page, press); await expect.poll(() => pending(page), { timeout: 20_000 }).toBe(false); }
  await other.close(); await settle(d.page);
}
const offered = page => page.evaluate(T0 => accountingReviewItems().filter(item => item.loggable).flatMap(item => item.gaps.map(gap => [item.activity, ...gap.map(at => (at - T0) / 60_000)])), T0);

for (const name of Object.keys(STATES)) test(`a device the version live before this release has already stopped (${name}): this build sends the rest, all with its own times, and goes on`, async ({ context }) => {
  test.setTimeout(120_000);
  const d = await written(context, name, 'offline', true, `stopped_${Object.keys(STATES).indexOf(name)}`), { page } = d;
  // There the end is sent, and then nothing more is sent or taken (the fault this build is for).
  await back(d, LIVE); expect(await pending(page)).toBe(true); expect(await serverSince(d.world, d.uid)).not.toContainEqual(['First', 25, 35]);
  await advance(page, 5); await act(page, () => { _startTimer('Refused'); }); expect(await runs(page)).not.toBe('Refused');
  await back(d, null); await free(page); expect(await pending(page)).toBe(false);
  await begin(d, 'Second'); await advance(page, 10); await end(d);
  expect(await serverSince(d.world, d.uid)).toEqual([...STATES[name].logged, ['First', 25, 35], ['Second', 40, 50]]);
  expect(await page.evaluate(() => accountingReviewItems().length)).toBe(0); expect(d.errors).toEqual([]);
});

// Another device ended the same Away first. `locked`: the newer version's phone had locked itself over it (120-13).
for (const locked of [true, false]) test(`another device ended the same Away${locked ? ', and the phone has locked itself with the newer version' : ''}: this build is not blocked, offers the next session, and goes on`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await written(context, 'Away', 'full', true, `over_${locked}`), { page } = d;
  await peer(browser, d, [[0, () => { toggleAway(); }], [2, () => { _startTimer('PC work'); }], [5, () => { stopAndLog(); }]], 22); await advance(page, 5);
  if (locked) {
    // The screen draws itself once a second; here it surely does in the middle of a send.
    await page.context().addInitScript(() => { const real = Storage.prototype.setItem; let asked = false;
      Storage.prototype.setItem = function (key, value) { real.call(this, key, value); if (/accounting/.test(key) && !asked) { asked = true; queueMicrotask(() => { asked = false; try { renderOrdinaryProvisional(); } catch { /* not loaded yet */ } }); } }; });
    await back(d, LOCKS); expect(await page.evaluate(() => window._accountingLegacyLoadError)).toBe('ordinary-source-unreadable');
  }
  await back(d, null); await free(page); await expect.poll(() => pending(page)).toBe(false);
  await expect.poll(() => offered(page), { timeout: 20_000 }).toEqual([['First', 29, 35]]);
  await begin(d, 'Second'); await advance(page, 10); await end(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 10], ['Lunch', 10, 22], ['PC work', 24, 29], ['Second', 40, 50]]);
  await back(d, NEWER); await free(page); expect(await offered(page)).toEqual([['First', 29, 35]]); expect(d.errors).toEqual([]);
});

// With the buttons a person sees, offline: the end shows nowhere as still on, the session behind it has its Stop, the next one can start.
for (const name of ['Away', 'break', 'Focus']) test(`offline, on the screen: after the end of ${name} from the newer version the running session can be stopped and the next one started`, async ({ context }) => {
  test.setTimeout(90_000);
  const d = await written(context, name, 'offline', false, `screen_${name}`, 'Second'), { page } = d; await open(d, null); await advance(page, 10);
  const card = page.locator('#household-timer'); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + name + '.png' });
  await expect(card).toContainText('First'); await expect(page.locator('body')).not.toContainText(/Back to work|End break|Open focus/, { useInnerText: true }); await expect(page.locator('#focus-overlay')).toBeHidden();
  await card.getByRole('button', { name: 'Stop' }).click(); await settle(page); expect(await runs(page)).toBe(null); await expect(card).toBeHidden();
  await advance(page, 5); await page.getByRole('button', { name: /^Start: Second/ }).filter({ visible: true }).first().click(); await settle(page); expect(await runs(page)).toBe('Second'); await expect(card).toContainText('Second'); await advance(page, 10); await card.getByRole('button', { name: 'Stop' }).click(); await settle(page);
  await back(d, null); expect(await serverSince(d.world, d.uid)).toEqual([...STATES[name].logged, ['First', 25, 35], ['Second', 40, 50]]);
});

// Focus ran through its own phases while nothing could be sent, and was left there: several ends of Focus wait in front of the next session.
for (const phase of ['break', 'next round']) test(`offline: Focus left in its ${phase} with the newer version, while its own phases waited: this build closes it, takes every press and sends all of it`, async ({ context }) => {
  test.setTimeout(120_000);
  const next = phase === 'next round', d = await device(context, `phases_${phase.length}`, NEWER), { page } = d; await page.evaluate(auto => { _pomodoroAutoStart = auto; }, next);
  await act(page, () => { enterFocusMode({ task: 'Deep reading', workMinutes: 25, autoStart: true }); }); await expect.poll(() => pending(page)).toBe(false); await advance(page, 5); await cut(d, 'offline');
  await advance(page, 20); await expect.poll(() => kept(page)).toBe(1); if (next) { await advance(page, 5); await expect.poll(() => kept(page)).toBe(2); await advance(page, 10); } else await advance(page, 2);
  await act(page, () => { confirmExitFocus(); }); await advance(page, 5); await act(page, () => { _startTimer('First'); }); expect(await runs(page)).toBe('First');
  await open(d, null); await free(page); expect(await runs(page)).toBe('First'); await expect(page.locator('#focus-overlay')).toBeHidden();
  await advance(page, 10); await end(d); await advance(page, 5); await begin(d, 'Second'); await advance(page, 10); await end(d);
  await back(d, null); await free(page); expect(await pending(page)).toBe(false); const at = next ? 45 : 32;
  expect(await serverSince(d.world, d.uid)).toEqual([['Deep reading', 0, 25], ...(next ? [['Deep reading', 30, 40]] : []), ['First', at, at + 10], ['Second', at + 15, at + 25]]);
  await open(d, NEWER); await free(page); expect(await page.evaluate(() => accountingReviewItems().length)).toBe(0); expect(d.errors).toEqual([]);
});
