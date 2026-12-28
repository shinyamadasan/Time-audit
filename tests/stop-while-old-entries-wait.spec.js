// TASK-135: old entries of an earlier version wait for the person's decision. A Start, a Stop or an end pressed meanwhile is kept with its
// own moment and counts after the decision, as one pressed offline. Emulator and made-up data only.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { MIN, T0, WAY_BACK, checkNow, fillTo, serverSince, settle } from './full-storage-support.js';
import { act, back, cut, device, keepOn, lab, log, none, offered, openLab, peer, reload, running, sent, start, stop, takesNew, timer, to } from './overtaken-support.js';
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test); test.setTimeout(120_000);
test.beforeAll(openLab); test.afterAll(() => lab?.stop()); test.afterEach(() => { lab.build = null; });

const OLD = JSON.stringify([{ id: 987, activity: 'OLD', energy: 'deep', date: '2026-01-01', tsStart: 1, ts: 2 }]);
const TIMER = JSON.stringify({ timerStartedAt: 5, totalSecs: 1800, running: true, currentTask: 'OLD TIMER', taskStartTime: 5, blockStartTime: 5, ownerDeviceId: 'old-phone' });
const keep = async (page, source = { 'ta3-entries': OLD }) => { await page.evaluate(async source => {
  const c = accountingCoordinator(); c.capture({ name: 'legacy-accounting-caches', attribution: 'unproven', source }); await c.drain(); }, source); await settle(page); };
const oldOnes = page => page.evaluate(() => accountingCoordinator().snapshot().queue.filter(op => op.input.name === 'legacy-accounting-caches').map(op => [op.phase, op.input.source]));
const decide = async page => {
  const card = page.locator('#time-ack-status'); await card.getByRole('button', { name: 'Keep server version' }).click();
  await card.getByRole('button', { name: 'Confirm keep server' }).click(); await sent(page); await settle(page);
};
/** The same, but the app may go on waiting afterwards: an earlier version hangs there. */
const decideThere = async page => { await page.evaluate(() => timeAckUserAction('keep-server', accountingCoordinator().snapshot().queue[0].id)); await page.waitForTimeout(4_000); await settle(page); };
/** Work since 0; old entries wait since 8. */
async function phone(context, uid, source) {
  const d = await device(context, uid); await start(d.page, 'Work'); await sent(d.page); await to(d.page, 8); await keep(d.page, source); return d;
}
const server = d => serverSince(d.world, d.uid);
const once = async (d, want, minute = 60) => { expect(await server(d)).toEqual(want); expect(await offered(d.page)).toEqual([]); await takesNew(d, minute); none(d); };

for (const reloads of [false, true]) for (const [what, source] of [['entries', undefined], ['entries and a timer', { 'ta3-entries': OLD, 'ta3-timer': TIMER }]]) {
  test(`Stop at 10 while old ${what} wait${reloads ? ', the app opened again' : ''}: Work ends at 10, whenever the person decides`, async ({ context }) => {
    const d = await phone(context, `so_${reloads}_${what.length}`, source), { page } = d, before = await oldOnes(page);
    expect(before).toHaveLength(1);
    await to(page, 10); await stop(page);
    if (reloads) { await to(page, 30); await reload(d); }
    expect(await running(page)).toBe(false); expect(await server(d)).toEqual([]);
    await expect(page.locator('#ordinary-provisional')).toContainText('Saved on this device — waiting for your choice about older time.');
    expect(await oldOnes(page), 'the old entries are untouched').toEqual(before);
    await to(page, 40); await decide(page); await once(d, [['Work', 0, 10]]);
  });
}
test('Stop, the next task, and its Stop: each with its own time', async ({ context }) => {
  const d = await phone(context, 'so_chain'), { page } = d;
  await to(page, 10); await stop(page); await to(page, 12); await start(page, 'Next'); await reload(d); await to(page, 20); await stop(page);
  await to(page, 40); await decide(page); await once(d, [['Work', 0, 10], ['Next', 12, 20]]);
});
test('Start with nothing running; the decision comes while it runs', async ({ context }) => {
  const d = await device(context, 'so_idle'), { page } = d; await keep(page);
  await to(page, 10); await start(page, 'New'); await to(page, 15); await decide(page); expect(await running(page)).toBe(true);
  await to(page, 20); await stop(page); await sent(page); await once(d, [['New', 10, 20]]);
});
test('a check-in came first, then Stop', async ({ context }) => {
  const d = await phone(context, 'so_ping'), { page } = d;
  await to(page, 31); await act(page, () => { doPing(); }); await to(page, 34); await stop(page); await reload(d);
  await to(page, 40); await decide(page); await once(d, [['Work', 0, 34]]);
});
test('days pass without a decision: check-ins, three sessions, two reloads', async ({ context }) => {
  const d = await phone(context, 'so_days'), { page } = d; const want = [['Work', 0, 34]];
  await to(page, 31); await act(page, () => { doPing(); }); await to(page, 34); await stop(page); await reload(d);
  for (const [i, at] of [[1, 1000], [2, 2500], [3, 4000]]) { await to(page, at); await start(page, `T${i}`); await to(page, at + 31); await act(page, () => { doPing(); }); await to(page, at + 40); await stop(page); await reload(d); want.push([`T${i}`, at, at + 40]); }
  expect(await server(d)).toEqual([]); await to(page, 4100); await decide(page); await once(d, want, 4200);
});
test('Focus left while old entries wait', async ({ context }) => {
  const d = await device(context, 'so_focus'), { page } = d;
  await act(page, () => { enterFocusMode({ task: 'Deep', workMinutes: 25, autoStart: true }); }); await sent(page); await to(page, 8); await keep(page);
  await to(page, 12); await act(page, () => { confirmExitFocus(); }); await expect.poll(() => page.evaluate(() => shownTimer().focus), { timeout: 25_000 }).toBeFalsy();
  await to(page, 40); await reload(d); await decide(page); expect(await server(d)).toEqual([['Deep', 0, 12]]); await takesNew(d, 60); none(d);
});
test('offline as well, then back', async ({ context }) => {
  const d = await phone(context, 'so_off'), { page } = d; await cut(d, 'offline');
  await to(page, 10); await stop(page); await to(page, 30); await back(d); expect(await running(page)).toBe(false);
  await decide(page); await once(d, [['Work', 0, 10]]);
});
test('a full device', async ({ context }) => {
  const d = await phone(context, 'so_full'), { page } = d; await fillTo(page, 30_000);
  await to(page, 10); await stop(page); expect(await running(page)).toBe(false);
  await page.evaluate(() => localStorage.removeItem('zz-filler')); await reload(d); await decide(page); await once(d, [['Work', 0, 10]]);
});
for (const how of ['offline', 'online']) test(`another device ended it first (${how}): the minutes nobody has are offered, once`, async ({ context, browser }) => {
  const d = await phone(context, `so_other_${how}`), { page } = d; if (how === 'offline') await cut(d, how);
  await to(page, 29); await stop(page);
  await peer(browser, d, [[24, () => { stopAndLog(); }], [26, () => { startOrSwitchTask('PC work'); }], [32, () => { stopAndLog(); }]]);
  await to(page, 44); if (how === 'offline') await back(d); await decide(page); await checkNow(page); await settle(page);
  expect(await server(d)).toEqual([['Work', 0, 24], ['PC work', 26, 32]]); expect(await offered(page)).toEqual([['Work', 24, 26]]);
  await log(page); await sent(page); await once(d, [['Work', 0, 24], ['Work', 24, 26], ['PC work', 26, 32]]);
});
for (const [name, later, want, offer] of [
  ['it still runs there', null, [['PC work', 0, 10]], []],
  ['it was ended there at 15, after the press', [[15, () => { stopAndLog(); }]], [['PC work', 0, 15]], []],
]) test(`Stop at 10 of a session that another device began: ${name}`, async ({ context, browser }) => {
  const d = await device(context, `so_remote_${want[0][2]}`), { page } = d;
  await peer(browser, d, [[0, () => { startOrSwitchTask('PC work'); }]]); await expect.poll(() => running(page)).toBe(true); await to(page, 8); await keep(page);
  await to(page, 10); await stop(page); await reload(d); expect(await running(page)).toBe(false);
  if (later) await peer(browser, d, later);
  await to(page, 40); await decide(page); await checkNow(page); await settle(page);
  expect(await server(d)).toEqual(want); expect(await offered(page)).toEqual(offer); await takesNew(d, 60); none(d);
});
for (const [what, begin, end, want] of [
  ['Away', () => { startAway('Lunch'); }, () => { toggleAway(); }, [['Work', 0, 5], ['Lunch', 5, 15]]],
  ['a break', () => { startBreak(60); }, () => { endBreak(); }, [['Work', 0, 5], ['Break', 5, 15]]],
]) test(`the end of ${what} while old entries wait`, async ({ context }) => {
  const d = await device(context, `so_${what.length}`), { page } = d; await start(page, 'Work'); await sent(page);
  await to(page, 5); await act(page, begin); await sent(page); await to(page, 8); await keep(page);
  await to(page, 15); await act(page, end); await to(page, 30); await reload(d); await decide(page);
  expect((await server(d)).slice(0, 2)).toEqual(want); none(d);
});
for (const [what, build] of [['the way-back build', WAY_BACK], ['the live version', '6ae42cb27828310fd5518beb29e2c21bcdcd2e4a']]) test(`a kept Stop in ${what}: the same time after the decision there`, async ({ context }) => {
  const d = await phone(context, `so_back_${build.slice(0, 4)}`), { page } = d; await to(page, 10); await stop(page);
  lab.build = build; await to(page, 30); await reload(d); expect(await server(d)).toEqual([]);
  await decide(page); expect(await server(d)).toEqual([['Work', 0, 10]]); await takesNew(d, 50);
  lab.build = null; await reload(d); expect(await server(d)).toHaveLength(2); await takesNew(d, 70, 'Forward'); none(d);
});
// The app reads by itself too, often before a click could land: the action of the button is used, and either may settle them.
test('the server has the old entries after all: they settle without a decision, and the Stop counts', async ({ context }) => {
  const d = await phone(context, 'so_check'), { page } = d; await to(page, 10); await stop(page);
  await d.world.seed(`rooms/uid_${d.uid}/entries/e_987`, JSON.parse(OLD)[0]); await to(page, 20);
  await checkNow(page); await sent(page); expect(await oldOnes(page)).toEqual([]); await once(d, [['Work', 0, 10]]);
});
test('what the screen shows was never confirmed: a Stop is refused as before, with a message, and nothing is kept', async ({ context }) => {
  const d = await phone(context, 'so_unproven'), { page } = d;
  await to(page, 10); const kept = await page.evaluate(async () => { taskStartTime -= 3_600_000; const done = await stopAndLog();
    return [done, accountingCoordinator().captures(roomCode).length + accountingCoordinator().snapshot().queue.filter(op => op.input.ordinary).length, document.getElementById('toast').innerText]; });
  expect(kept).toEqual([false, 0, 'Changing time waits for your retained accounting operation']);
});

// Round 2 (review M1): the PC checks in by itself every 30 minutes, so its session changes on this phone while a press waits.
const WAYS = [['the way-back build', WAY_BACK], ['the live version', '6ae42cb27828310fd5518beb29e2c21bcdcd2e4a']];
const checksIn = (browser, d, ...at) => peer(browser, d, at.map(minute => [minute, () => { doPing(); }]));
/** The PC's session since 0 on the phone, where old entries wait since 8. */
async function pcSession(context, browser, uid) {
  const d = await device(context, uid); await peer(browser, d, [[0, () => { startOrSwitchTask('PC work'); }]]);
  await expect.poll(() => running(d.page)).toBe(true); await to(d.page, 8); await keep(d.page); await to(d.page, 10); return d;
}
/** Nothing waits, the phone shows what the server has, and it takes new time. */
async function right(d, want, minute = 80, now = null) {
  await sent(d.page); expect(await server(d)).toEqual(want); expect(await offered(d.page)).toEqual([]); expect(await timer(d)).toEqual(now);
  expect(await running(d.page)).toBe(!!now); await reload(d); expect(await running(d.page)).toBe(!!now);
  if (!now) await takesNew(d, minute); none(d);
}
for (const [name, at, reloads, answer] of [['once', [31], false, 'decide'], ['twice', [31, 61], false, 'decide'], ['once, and the app is opened again', [31], true, 'decide'], ['once; "Check now" first', [31], false, 'check']])
  test(`Stop at 10 of the PC's session, the PC checks in ${name}: it ends at 10 and the phone goes on`, async ({ context, browser }) => {
    const d = await pcSession(context, browser, `so_in_${at.length}${reloads}${answer}`), { page } = d;
    await stop(page); await checksIn(browser, d, ...at); expect(await running(page)).toBe(false); if (reloads) await reload(d);
    await to(page, 70); if (answer === 'check') { await checkNow(page); expect(await server(d)).toEqual([]); } await decide(page); await right(d, [['PC work', 0, 10]]);
  });
test("Stop at 10, Start at 12, the PC checks in at 31, decision at 40, Stop at 50: each with its own time", async ({ context, browser }) => {
  const d = await pcSession(context, browser, 'so_in_next'), { page } = d; await stop(page); await to(page, 12); await start(page, 'Phone next');
  await checksIn(browser, d, 31); expect(await page.evaluate(() => shownTimer().task), 'the kept Start is shown, not the session that was stopped').toBe('Phone next');
  await to(page, 40); await decide(page); expect(await running(page)).toBe(true); await sent(page); expect(await timer(d)).toEqual(['Phone next', 12, 'proof-device']);
  await to(page, 50); await stop(page); await right(d, [['PC work', 0, 10], ['Phone next', 12, 50]]);
});
test('the old entries settle from what another device saved, after the PC checked in', async ({ context, browser }) => {
  const d = await pcSession(context, browser, 'so_in_saved'), { page } = d; await stop(page); await checksIn(browser, d, 31);
  await d.world.seed(`rooms/uid_${d.uid}/entries/e_987`, JSON.parse(OLD)[0]); await to(page, 40); await checkNow(page); await sent(page); expect(await oldOnes(page)).toEqual([]); await right(d, [['PC work', 0, 10]]);
});
// The other direction: what the PC really did after the press is neither ended nor hidden by the old Stop.
test('the PC ended the session at 15 and began a new one at 20, with a check-in: the new one goes on', async ({ context, browser }) => {
  const d = await pcSession(context, browser, 'so_in_new'), { page } = d; await stop(page);
  await peer(browser, d, [[15, () => { stopAndLog(); }], [20, () => { startOrSwitchTask('PC new'); }], [51, () => { doPing(); }]]);
  await to(page, 60); await decide(page); await checkNow(page); await right(d, [['PC work', 0, 15]], 0, ['PC new', 20, 'second-device']);
});
test('the PC checks in and starts a new session in the moment the Stop is accepted: the phone shows the new one', async ({ context, browser }) => {
  const d = await pcSession(context, browser, 'so_in_race'), { page } = d; await stop(page); await checksIn(browser, d, 31); await to(page, 40);
  // After the PATCH of the Stop is answered, before the phone reads back.
  const at = T0 + 39 * MIN, path = `rooms/uid_${d.uid}/timer`;
  await page.exposeFunction('pcStarts', async () => { const t = await d.world.read(path);
    await d.world.seed(path, { ...t, running: true, stopped: false, lastTask: 'PC new', startedAt: at, taskStartTime: at, trackingStartedAt: at, blockStartTime: at, ownerDeviceId: 'second-device', updatedBy: 'second-device', updatedAt: at,
      _csWrite: { ...t._csWrite, baseRevision: t._csWrite.revision, revision: t._csWrite.revision + 1, operationId: 'op_' + 'c'.repeat(32) } }); return t.running === false; });
  await page.evaluate(() => { const real = window.fetch; let done = false; window.fetch = async (...args) => { const answer = await real(...args);
    if (!done && args[1]?.method === 'PATCH' && answer.ok) { done = true; window.__raced = await window.pcStarts(); } return answer; }; });
  await decide(page); expect(await page.evaluate(() => window.__raced)).toBe(true); await right(d, [['PC work', 0, 10]], 0, ['PC new', 39, 'second-device']);
});
test("the phone's own Stop waits, the PC took the session over and checked in: it goes on there", async ({ context, browser }) => {
  const d = await phone(context, 'so_in_taken'), { page } = d; await to(page, 10); await stop(page);
  await peer(browser, d, [[20, () => { takeOverActiveTimer(); }], [31, () => { doPing(); }]]); await to(page, 40); await decide(page); await checkNow(page); await sent(page);
  expect(await timer(d)).toEqual(['Work', 0, 'second-device']); expect(await running(page)).toBe(true); expect(await server(d)).toEqual([]); none(d);
});
for (const [what, build] of WAYS) test(`the PC checked in, and the decision is made in ${what}: this build frees the phone again`, async ({ context, browser }) => {
  const d = await pcSession(context, browser, `so_in_${build.slice(0, 4)}`), { page } = d; await stop(page); await checksIn(browser, d, 31);
  lab.build = build; await to(page, 40); await reload(d); await decideThere(page); expect(await server(d)).toEqual([['PC work', 0, 10]]);
  lab.build = null; await reload(d); await checkNow(page); await right(d, [['PC work', 0, 10]]);
});
// Without old entries (also in the live version): the news of the check-in is here and still being read when the person presses.
async function whileRead(context, browser, uid, press, build = null) {
  const d = await device(context, uid, build), { page } = d; await peer(browser, d, [[0, () => { startOrSwitchTask('PC work'); }]]); await page.waitForFunction(() => running); await sent(page);
  const port = new URL(lab.emulator.base).port, held = []; let slow = true; await page.route(url => url.port === port, route => (slow ? void held.push(route) : route.fallback()));
  await to(page, 32); d.how = 'slow'; await checksIn(browser, d, 31); d.how = 'online';
  await expect.poll(() => page.evaluate(() => accountingHasPending())).toBe(true); expect(await page.evaluate(() => blockStartTime)).toBe(T0);
  await page.evaluate(press); await page.waitForTimeout(500); slow = false; for (const route of held.splice(0)) await route.fallback(); await checkNow(page); return d;
}
test('no old entries, a slow line: Stop while the check-in is being read', async ({ context, browser }) => {
  const d = await whileRead(context, browser, 'so_slow_stop', () => { stopAndLog(); }); await right(d, [['PC work', 0, 32]]);
});
test('no old entries, a slow line: Take over while the check-in is being read', async ({ context, browser }) => {
  const d = await whileRead(context, browser, 'so_slow_take', () => { takeOverActiveTimer(); }), { page } = d; await right(d, [], 0, ['PC work', 0, 'proof-device']);
  expect(await page.evaluate(() => blockStartTime), 'the last check-in as the server has it').toBe((await d.world.read(`rooms/uid_${d.uid}/timer`)).blockStartTime);
  await to(page, 50); await keepOn(page); await stop(page); await right(d, [['PC work', 0, 50]]);
});
test('no old entries, a slow line: Reset while the check-in is being read ends nothing on the PC, and "Keep server version" frees the phone', async ({ context, browser }) => {
  const d = await whileRead(context, browser, 'so_slow_reset', () => { resetTimer(); }), { page } = d;
  await page.evaluate(async () => { const head = accountingCoordinator().snapshot().queue[0]; if (head) await timeAckUserAction('keep-server', head.id); });
  await sent(page); expect(await server(d)).toEqual([]); expect(await timer(d)).toEqual(['PC work', 0, 'second-device']); expect(await running(page)).toBe(true); none(d);
});
for (const [what, press] of [['a switch', () => { startOrSwitchTask('Other'); }], ['Away', () => { startAway('Lunch'); }], ['a break', () => { startBreak(10); }],
  ['Focus', () => { enterFocusMode({ task: 'Deep', workMinutes: 25, autoStart: true }); }], ['quick save', () => { quickLogBusy = false; return _doQuickSave('PC work', 'deep'); }]])
  test(`no old entries, a slow line: ${what} on the PC's session is never kept, so it cannot hang`, async ({ context, browser }) => {
    const d = await whileRead(context, browser, `so_slow_${what.length}`, press); await right(d, [], 0, ['PC work', 0, 'second-device']);
  });
test('a phone that hangs since the live version is free once this version opens', async ({ context, browser }) => {
  const d = await whileRead(context, browser, 'so_stuck_live', () => { stopAndLog(); }, WAYS[1][1]), { page } = d; await page.waitForTimeout(1500);
  expect(await page.evaluate(() => accountingCoordinator().snapshot().queue.map(op => op.reason))).toEqual(['local-projection-unconfirmed']);
  lab.build = null; await to(page, 60); await reload(d); await right(d, [['PC work', 0, 32]]);
});
test('a phone that hangs since the time release, with a later session behind it: that counts too', async ({ context, browser }) => {
  const d = await whileRead(context, browser, 'so_stuck_time', () => { stopAndLog(); }, '75593875176d0826aba466f28efea5c787df58c0'), { page } = d; await page.waitForTimeout(1500);
  await to(page, 40); await start(page, 'Phone next'); await to(page, 55); await stop(page); expect(await server(d)).toEqual([['PC work', 0, 32]]);
  lab.build = null; await to(page, 60); await reload(d); await right(d, [['PC work', 0, 32], ['Phone next', 40, 55]]);
});
test('the first line of My Day says what a kept Start waits for', async ({ context }) => {
  const d = await device(context, 'so_line'), { page } = d; await keep(page); await to(page, 10); await start(page, 'New');
  await expect(page.locator('#today-action-sub')).toHaveText('Running · saved here, waiting for your choice'); await page.screenshot({ path: 'test-results/s1.png' }); await decide(page);
});
