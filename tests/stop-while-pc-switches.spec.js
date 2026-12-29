// TASK-140, second part: Stop on the phone while the PC's switch is still being read there. The Stop is meant for what the screen showed: the new
// task goes on, nothing is logged under the old name, and the phone says so until the person closes the line. Emulator and made-up data only.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { MIN, T0, checkNow, fillPastLine, serverSince } from './full-storage-support.js';
import { act, back, cut, device, lab, none, offered, openLab, peer, reload, review, running, sent, timer, to } from './overtaken-support.js';
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test); test.setTimeout(180_000);
test.beforeAll(openLab); test.afterAll(() => lab?.stop()); test.afterEach(() => { lab.build = null; });
const WAY_BACK_128 = '08abd2d7fa40cee25be5922132dc961c92084b9b';
const LINE = /Not stopped: .+ went on with “PC two”, and it is still running/;
const server = d => serverSince(d.world, d.uid);
/** PC work since 0. The phone hears of `there` (at 31), but its reading gets no answer: the new server timer is here, the screen is still the old one. */
async function reading(context, browser, uid, there, name) {
  const d = await device(context, uid), { page } = d; await peer(browser, d, [[0, () => { startOrSwitchTask('PC work'); }]]); await to(page, 20);
  await cut(d, 'silent'); await there(d); await expect.poll(() => page.evaluate(() => _accountingRawTimer?.lastTask)).toBe(name); expect(await page.evaluate(() => currentTask)).toBe('PC work'); return d;
}
const switched = browser => goes(browser, 31, () => { switchToTask('PC two'); });
/** Stop pressed at `minute` in that moment; then the answers come. */
async function pressed(context, browser, uid, minute) {
  const d = await reading(context, browser, uid, switched(browser), 'PC two'), { page } = d; await to(page, minute); await act(page, () => { stopAndLog(); });
  await back(d, { reloads: false }); await sent(page); return d;
}
for (const reloads of [false, true]) test(`the new task goes on, nothing is under the old name, and the phone says so${reloads ? ', also when it is opened again' : ''}`, async ({ context, browser }) => {
  const d = await pressed(context, browser, `ps_${reloads}`, 45), { page } = d; if (reloads) { await reload(d); await checkNow(page); }
  expect(await server(d)).toEqual([['PC work', 0, 31]]); expect((await timer(d)).slice(0, 2)).toEqual(['PC two', 31]); expect(await running(page)).toBe(true);
  await expect(review(page)).toContainText(LINE); expect(await offered(page)).toEqual([]);
  await to(page, 50); await act(page, () => { stopAndLog(); }); await sent(page); expect(await server(d)).toEqual([['PC work', 0, 31], ['PC two', 31, 50]]);
  await expect(review(page), 'it no longer runs, so the line does not say so').not.toContainText('still running'); none(d);
});
// The line is for the session that the Stop left running, and for no other: "Press Stop again to end it" must never point at a task that is fine.
const email = () => { switchToTask('Email'); }, stopThere = () => { stopAndLog(); };
for (const [what, there, at, still] of [
  ['the PC goes on with a third task', [[55, email]], 60, false],
  ['the PC stops, and begins a third task much later', [[55, stopThere], [600, () => { startOrSwitchTask('Email'); }]], 605, false],
  ['the PC stops, and begins the same task again much later', [[55, stopThere], [600, () => { startOrSwitchTask('PC two'); }]], 605, false],
  ['a quick save on the PC: the same session goes on', [[55, () => { quickLogBusy = false; _doQuickSave('PC quick', 'deep'); }]], 60, true],
  ['a check-in on the PC: the same session goes on', [[55, () => { doPing(); }]], 60, true],
  ['a quick save on the PC and then a third task', [[50, () => { quickLogBusy = false; _doQuickSave('PC quick', 'deep'); }], [55, email]], 60, false],
]) test(`${what}: the line ${still ? 'stays' : 'is gone'}, also when the phone is opened again`, async ({ context, browser }) => {
  const d = await pressed(context, browser, `ps_line_${what.length}_${still}`, 45), { page } = d; await expect(review(page)).toContainText(LINE);
  await peer(browser, d, there); await to(page, at); await checkNow(page); const now = await timer(d); expect(now[0]).toBe(still || /same task/.test(what) ? 'PC two' : 'Email');
  const right = async () => { await expect.poll(() => page.evaluate(() => [currentTask, _accountingRawTimer?.taskStartTime])).toEqual([now[0], T0 + now[1] * MIN]);
    if (still) await expect(review(page)).toContainText(LINE); else { await expect(review(page)).toContainText('Kept for review'); await expect(review(page)).not.toContainText('Not stopped'); } };
  await right(); await reload(d); await checkNow(page); await right(); none(d);
});
test('the line stays until the person closes it', async ({ context, browser }) => {
  const d = await pressed(context, browser, 'ps_close', 45), { page } = d; await to(page, 60); await checkNow(page); await reload(d); await expect(review(page)).toContainText(LINE);
  await review(page).getByRole('button', { name: /Archive/ }).first().click(); await page.waitForTimeout(500);
  const sure = review(page).getByRole('button', { name: /Confirm/ }); if (await sure.count()) await sure.first().click(); await checkNow(page); await reload(d);
  await expect(review(page)).not.toContainText('Not stopped'); expect((await timer(d)).slice(0, 2)).toEqual(['PC two', 31]); none(d);
});
for (const [what, press, want] of [['check-in', () => { doPing(); }, [['PC work', 0, 45]]], ['quick save', () => { quickLogBusy = false; _doQuickSave('PC quick', 'deep'); }, [['PC quick', 0, 31], ['PC work', 31, 45]]]]) {
  test(`a ${what} on the PC, still being read here, is no switch: Stop ends the task with its own name`, async ({ context, browser }) => {
    const d = await device(context, `ps_same_${what.length}`), { page } = d; await peer(browser, d, [[0, () => { startOrSwitchTask('PC work'); }]]); await to(page, 20); await cut(d, 'silent');
    const before = await page.evaluate(() => _accountingRawTimer._csWrite.revision); await peer(browser, d, [[31, press]]); await expect.poll(() => page.evaluate(() => _accountingRawTimer._csWrite.revision)).toBeGreaterThan(before);
    await to(page, 45); await act(page, () => { stopAndLog(); }); await back(d, { reloads: false }); await sent(page);
    expect(await server(d)).toEqual(want); expect(await timer(d)).toBeNull(); expect(await offered(page)).toEqual([]); none(d);
  });
}
/** The phone presses Stop at `minute` while it cannot send; `there` happens on the PC meanwhile. Work since 0 on the PC. */
async function pressedOffline(context, browser, uid, there, { minute = 45, build = null } = {}) {
  const d = await device(context, uid, build), { page } = d; await peer(browser, d, [[0, () => { startOrSwitchTask('PC work'); }]]); await to(page, 20);
  await cut(d, 'offline'); await there(d); await to(page, minute); await act(page, () => { stopAndLog(); }); expect(await running(page)).toBe(false); return d;
}
const goes = (browser, at, press) => d => peer(browser, d, [[at, press]]);
/** The running session of the PC gets another name and keeps its start: no press does this today, so it is written as a stamped change. */
const rename = (name, more = {}) => async d => { const at = `rooms/uid_${d.uid}/timer`, now = await d.world.read(at), revision = now._csWrite.revision;
  await d.world.seed(at, { ...now, ...more, lastTask: name, updatedAt: now.updatedAt + 1, _csWrite: { ...now._csWrite, baseExists: true, baseRevision: revision, revision: revision + 1, operationId: 'op_pc_rename' } }); };
test('what is stored tells a switch from a rename: a switch has a new session start', async ({ context, browser }) => {
  const d = await device(context, 'ps_facts'); await peer(browser, d, [[0, () => { startOrSwitchTask('PC work'); }]]);
  const key = async () => { const t = await d.world.read(`rooms/uid_${d.uid}/timer`); return [t.lastTask, ((t.trackingStartedAt || t.taskStartTime) - T0) / MIN]; };
  expect(await key()).toEqual(['PC work', 0]); await rename('PC report')(d); expect(await key()).toEqual(['PC report', 0]);
  await peer(browser, d, [[31, () => { switchToTask('PC two'); }]]); expect(await key()).toEqual(['PC two', 31]); none(d);
});
for (const read of ['before the press', 'only when the Stop is sent']) test(`renamed on the PC, read ${read}: Stop ends it once, at the pressed moment, under the new name`, async ({ context, browser }) => {
  let d; if (read === 'before the press') {
    d = await device(context, 'ps_ren_a'); await peer(browser, d, [[0, () => { startOrSwitchTask('PC work'); }]]); await to(d.page, 20); await rename('PC report')(d);
    await expect.poll(() => d.page.evaluate(() => currentTask)).toBe('PC report'); await to(d.page, 45); await act(d.page, () => { stopAndLog(); });
  } else { d = await pressedOffline(context, browser, 'ps_ren_b', rename('PC report')); await to(d.page, 60); await back(d); }
  await sent(d.page); expect(await server(d)).toEqual([['PC report', 0, 45]]); expect(await timer(d)).toBeNull(); expect(await offered(d.page)).toEqual([]);
  await reload(d); await checkNow(d.page); expect(await server(d)).toEqual([['PC report', 0, 45]]); await expect(review(d.page)).not.toContainText('Not stopped'); none(d);
});
test('renamed on the PC while the phone still showed the old name: the same Stop, under the new name', async ({ context, browser }) => {
  const d = await reading(context, browser, 'ps_ren_c', rename('PC report'), 'PC report'), { page } = d; await to(page, 45); await act(page, () => { stopAndLog(); });
  await back(d, { reloads: false }); await sent(page);
  expect(await server(d)).toEqual([['PC report', 0, 45]]); expect(await timer(d)).toBeNull(); none(d);
});
test('renamed and its unlogged time moved as well: not proven, so the Stop is kept and nothing is logged', async ({ context, browser }) => {
  const d = await pressedOffline(context, browser, 'ps_ren_moved', rename('PC report', { trackingStartedAt: T0, taskStartTime: T0 + 31 * MIN, blockStartTime: T0 + 31 * MIN }));
  await to(d.page, 60); await back(d); await sent(d.page); expect(await server(d)).toEqual([]); expect((await timer(d)).slice(0, 2)).toEqual(['PC report', 31]);
  await expect(review(d.page)).toContainText('Not stopped'); none(d);
});
test('a check-in and then a switch on the PC, both read here: Stop ends the new task', async ({ context, browser }) => {
  const d = await device(context, 'ps_read'), { page } = d; await peer(browser, d, [[0, () => { startOrSwitchTask('PC work'); }]]);
  await peer(browser, d, [[31, () => { doPing(); }], [35, () => { switchToTask('PC two'); }]]); await to(page, 45); await expect.poll(() => page.evaluate(() => currentTask)).toBe('PC two');
  await act(page, () => { stopAndLog(); }); await sent(page); expect(await server(d)).toEqual([['PC work', 0, 35], ['PC two', 35, 45]]); expect(await timer(d)).toBeNull(); none(d);
});
test('Stop pressed while the phone is offline, the PC switched before that: kept, and the line is there once the phone can read', async ({ context, browser }) => {
  const d = await pressedOffline(context, browser, 'ps_off', switched(browser)), { page } = d;
  await to(page, 60); await back(d); await sent(page); expect(await server(d)).toEqual([['PC work', 0, 31]]); expect((await timer(d)).slice(0, 2)).toEqual(['PC two', 31]);
  expect(await running(page)).toBe(true); await expect(review(page)).toContainText(LINE); expect(await offered(page)).toEqual([]); none(d);
});
test('the PC stopped and began the same task again: the Stop is not for the new session, and the line says so', async ({ context, browser }) => {
  const d = await pressedOffline(context, browser, 'ps_again', d => peer(browser, d, [[31, () => { stopAndLog(); }], [35, () => { startOrSwitchTask('PC work'); }]])), { page } = d;
  await to(page, 60); await back(d); await sent(page); expect(await server(d)).toEqual([['PC work', 0, 31]]); expect((await timer(d)).slice(0, 2)).toEqual(['PC work', 35]);
  await expect(review(page)).toContainText(/Not stopped: .+ began “PC work” again, and it is still running/); none(d);
});
test('the same, while the news of it is still being read here: the new session goes on and its time is not logged', async ({ context, browser }) => {
  const d = await reading(context, browser, 'ps_again_read', d => peer(browser, d, [[31, () => { stopAndLog(); }], [35, () => { startOrSwitchTask('PC work'); }]]), 'PC work'), { page } = d;
  await expect.poll(() => page.evaluate(T0 => (_accountingRawTimer.taskStartTime - T0) / 60_000, T0)).toBe(35); expect(await page.evaluate(T0 => (taskStartTime - T0) / 60_000, T0)).toBe(0);
  await to(page, 45); await act(page, () => { stopAndLog(); }); await back(d, { reloads: false }); await sent(page);
  expect(await server(d)).toEqual([['PC work', 0, 31]]); expect((await timer(d)).slice(0, 2)).toEqual(['PC work', 35]); await expect(review(page)).toContainText(/Not stopped: .+ began “PC work” again/); none(d);
});
test('on a full device the Stop and the line are still there after a restart, and nothing is logged wrongly', async ({ context, browser }) => {
  const d = await reading(context, browser, 'ps_full', switched(browser), 'PC two'), { page } = d; await fillPastLine(page); await to(page, 45); await act(page, () => { stopAndLog(); });
  d.how = 'online'; await d.who.free(); // the answers come, the device stays full
  const stored = () => page.evaluate(() => { const c = accountingCoordinator(); return [...c.snapshot().queue, ...c.captures(roomCode).map(i => i.captured)].filter(op => op.input.remoteStop).length; });
  expect(await stored(), 'the press is stored').toBe(1); await reload(d); await checkNow(page); expect(await stored()).toBe(1);
  expect(await server(d)).toEqual([['PC work', 0, 31]]); expect((await timer(d)).slice(0, 2)).toEqual(['PC two', 31]);
  await back(d); await sent(page); expect(await server(d)).toEqual([['PC work', 0, 31]]); await expect(review(page)).toContainText(LINE); none(d);
});
test('the way-back version opens beside the kept Stop: nothing is logged or stopped, and this version shows the line again', async ({ context, browser }) => {
  const d = await pressed(context, browser, 'ps_old', 45), { page } = d; await expect(review(page)).toContainText(LINE);
  lab.build = WAY_BACK_128; await reload(d); await checkNow(page); expect(await page.evaluate(() => window._accountingLegacyLoadError || null)).toBeNull();
  expect(await server(d)).toEqual([['PC work', 0, 31]]); expect((await timer(d)).slice(0, 2)).toEqual(['PC two', 31]);
  await expect(review(page)).toContainText('Kept for review'); await expect(review(page)).not.toContainText('Not stopped');
  lab.build = null; await reload(d); await checkNow(page); await expect(review(page)).toContainText(LINE); expect(await server(d)).toEqual([['PC work', 0, 31]]); none(d);
});
test('a Stop that the way-back version kept offline is judged by this version: the new task goes on', async ({ context, browser }) => {
  const d = await pressedOffline(context, browser, 'ps_from_old', switched(browser), { build: WAY_BACK_128 }), { page } = d;
  lab.build = null; await to(page, 60); await back(d); await sent(page); expect(await server(d)).toEqual([['PC work', 0, 31]]); expect((await timer(d)).slice(0, 2)).toEqual(['PC two', 31]);
  await expect(review(page)).toContainText(LINE); none(d);
});
