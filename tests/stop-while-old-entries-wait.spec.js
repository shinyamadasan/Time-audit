// TASK-135: old entries of an earlier version wait for the person's decision. A Start, a Stop or an end pressed meanwhile is kept with its
// own moment and counts after the decision, as one pressed offline. Emulator and made-up data only.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { WAY_BACK, checkNow, fillTo, serverSince, settle } from './full-storage-support.js';
import { act, back, cut, device, lab, log, none, offered, openLab, peer, reload, running, sent, start, stop, takesNew, to } from './overtaken-support.js';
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
