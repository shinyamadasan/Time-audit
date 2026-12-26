// TASK-128, review 128-1 (DECISIONS #85): one press, or one automatic step, that ends one thing and begins another in one go, on a phone that
// cannot send, while another device ended that first thing before it. The second half is never lost: resumed work goes on with its true start
// when nobody else has any of its time; else, and for everything else that was begun, exactly what no other session covers is offered.
// Two devices, made-up data, the real database SDK and rules in the emulator.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { checkNow, serverSince, settle, T0, waiting } from './full-storage-support.js';
import { act, back, closedUntil, cut, device, keepOn, lab, none, offered, openLab, peer, phone, reload, review, running, sent, start, stop, stopHere, takesNew, timer, to } from './overtaken-support.js';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test);
test.beforeAll(openLab);
test.afterAll(() => lab?.stop());
test.afterEach(() => { lab.build = null; });

const work = () => { startOrSwitchTask('Work'); }, next = () => { startOrSwitchTask('Next'); }, endBreakHere = () => { endBreak(); }, over = () => { takeOverSyncedFocusTimer(); };
const pause = minutes => page => act(page, m => { startBreak(m); }, minutes);
const focus = () => { enterFocusMode({ task: 'Deep', workMinutes: 25, autoStart: true }); };
/** An automatic step: nobody presses, the app's own clock does it. `kept`: the change that must then be waiting here. */
const itself = kept => async page => {
  await expect.poll(() => page.evaluate(name => [...accountingCoordinator().snapshot().queue, ...accountingCoordinator().captures(roomCode).map(item => item.captured)].some(item => item.input.name === name), kept), { timeout: 15_000 }).toBe(true);
  await settle(page);
};
const run = (page, step) => (step.length ? step(page) : act(page, step)); // (page) => ... or a press inside the page
/** The phone does `on`, loses its connection (or room), does `off`; the other device did `pc` before that; the phone is back at `at` (55). */
async function story(context, browser, uid, how, { on, off, pc, cutAt = 10, at = 55, auto = false }, reloads) {
  const d = await device(context, uid), { page } = d;
  if (auto) { await page.evaluate(() => localStorage.setItem('ta3-pomo-auto', '1')); await reload(d); }
  for (const [minute, step] of on) { await to(page, minute); await run(page, step); await sent(page); }
  await to(page, cutAt); await cut(d, how); if (reloads) await reload(d);
  for (const [minute, step] of off) { await to(page, minute); await run(page, step); if (reloads) { await reload(d); await keepOn(page); } }
  d.waits = (await waiting(page)).stored; d.toast = await page.evaluate(() => document.getElementById('toast')?.innerText || '');
  await peer(browser, d, pc); await to(page, at); await back(d, { reloads: reloads || how === 'offline' }); await sent(page);
  return d;
}
/** Everything that is offered is logged: then nothing is offered, and no two sessions have the same time. */
async function logAll(d) {
  const { page } = d; await keepOn(page);
  for (let i = 0; i < 6 && (await offered(page)).length; i++) {
    await review(page).getByRole('button', { name: 'Log this time' }).first().click(); await review(page).getByRole('button', { name: 'Confirm log' }).click(); await settle(page); await checkNow(page);
  }
  expect(await offered(page)).toEqual([]); const all = (await serverSince(d.world, d.uid)).sort((a, b) => a[1] - b[1]);
  for (let i = 1; i < all.length; i++) expect(all[i][1], JSON.stringify(all)).toBeGreaterThanOrEqual(all[i - 1][2]);
  return all;
}
const WAYS = [['offline', false], ['offline', true], ['full', false], ['silent', false]];
const named = (how, reloads) => `${how}${reloads ? ', the app closed in between' : ''}`;

// 1. Work that goes on after a break.
const BREAK = { on: [[0, work], [5, pause(90)]], off: [[20, endBreakHere]] }, ITSELF = { cutAt: 8, on: [[0, work], [5, pause(10)]], off: [[16, itself('break-end')]] };
for (const [how, reloads] of WAYS) for (const [by, its, from, pc] of [
  ['ended by hand', BREAK, 20, [[15, endBreakHere], [17, stopHere]]], ['over by itself', ITSELF, 16, [[12, endBreakHere], [13, stopHere]]]]) test(`${named(how, reloads)}: a break ${by} after the PC ended it and stopped: the work goes on with its true start`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, `sb_${how}_${reloads}_${from}`, how, { ...its, pc }, reloads), { page } = d, [[ended], [stopped]] = pc;
  expect(await timer(d)).toEqual(['Work', from, 'proof-device']); expect(await running(page)).toBe(true); expect(await offered(page)).toEqual([]);
  await reload(d); expect(await running(page)).toBe(true);
  await to(page, 60); await stop(page); await sent(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 5], ['Break', 5, ended], ['Work', ended, stopped], ['Work', from, 60]]);
  await takesNew(d, 70); none(d);
});
for (const [how, reloads] of WAYS) test(`${named(how, reloads)}: the resumed work was stopped and the next session begun, before the phone could send: each once, exact`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, `sc_${how}_${reloads}`, how, { ...BREAK, off: [[20, endBreakHere], [35, stopHere], [40, next]], pc: [[15, endBreakHere], [17, stopHere]] }, reloads);
  expect(await timer(d)).toEqual(['Next', 40, 'proof-device']); expect(await offered(d.page)).toEqual([]);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 5], ['Break', 5, 15], ['Work', 15, 17], ['Work', 20, 35]]);
  await to(d.page, 60); await stop(d.page); await sent(d.page); expect((await serverSince(d.world, d.uid)).at(-1)).toEqual(['Next', 40, 60]);
  await takesNew(d, 70); none(d);
});
// The PC went on with something else out of the break: the phone's work is offered where the PC has no time.
for (const how of ['offline', 'full', 'silent']) for (const [what, pc, gaps, going] of [
  ['switched to another task and stopped', [[15, () => { switchToTask('PC work'); }], [30, stopHere]], [['Work', 30, 55]], null],
  ['began an Away and ended it', [[15, () => { startAway('Lunch'); }], [30, () => { toggleAway(); }]], [['Work', 30, 55]], null],
  ['switched to another task that still runs', [[15, () => { switchToTask('PC work'); }]], [], ['PC work', 15, 'second-device']],
  ['ended it and its work still runs', [[15, endBreakHere]], [], ['Work', 15, 'second-device']]]) test(`${how}: a break ended by hand after the PC ${what}: only what nobody else has is offered, and nothing is blocked`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, `sp_${how}_${pc.length}_${what.length}`, how, { ...BREAK, pc }, false);
  expect(await offered(d.page)).toEqual(gaps); expect(await timer(d)).toEqual(going);
  const all = await logAll(d); if (gaps.length) expect(all.at(-1)).toEqual(gaps[0]);
  if (!going) await takesNew(d, 70); none(d);
});

// 2. Every other press or step that ends one thing and begins another.
const FULL_REFUSES = ['a switch in the middle of a block', 'an Away begun from work', 'an Away begun from a break', 'a break begun from work (10 minutes)'];
const LATER = { // [what the phone and the PC did, what is offered]
  'a check-in answered "Work"': [{ on: [[0, work]], off: [[20, () => { _doQuickSave('Work', 'deep'); }]], pc: [[17, stopHere]] }, [['Work', 17, 20], ['Work', 20, 55]]],
  'a switch in the middle of a block': [{ on: [[0, work]], off: [[20, () => { switchTaskMidBlock('Next'); }]], pc: [[17, stopHere]] }, [['Work', 17, 20], ['Work', 20, 55]]],
  'a switch out of a break': [{ on: [[0, work], [5, pause(90)]], off: [[20, next]], pc: [[15, endBreakHere], [17, stopHere]] }, [['Break', 17, 20], ['Next', 20, 55]]],
  'a switch out of an Away': [{ on: [[0, work], [5, () => { startAway('Lunch'); }]], off: [[20, next]], pc: [[15, () => { toggleAway(); }]] }, [['Lunch', 15, 20], ['Next', 20, 55]]],
  'an Away begun from work': [{ on: [[0, work]], off: [[20, () => { startAway('Lunch'); }]], pc: [[17, stopHere]] }, [['Work', 17, 20], ['Lunch', 20, 55]]],
  'an Away begun from a break': [{ on: [[0, work], [5, pause(90)]], off: [[20, () => { startAway('Lunch'); }]], pc: [[15, endBreakHere], [17, stopHere]] }, [['Break', 17, 20], ['Lunch', 20, 55]]],
  'a break begun from work (10 minutes)': [{ on: [[0, work]], off: [[20, () => { startBreak(10); }]], pc: [[17, stopHere]] }, [['Work', 17, 20], ['Break', 20, 30]]],
  'Focus rounds that follow each other by themselves': [{ auto: true, on: [[0, focus]], off: [[25, itself('focus-end-work')], [30, itself('focus-end-break')]], pc: [[14, over], [16, () => { confirmExitFocus(); }]], at: 45 }, [['Deep', 16, 25], ['Deep', 30, 45]]],
  'Focus rounds, and the second is over too': [{ auto: true, on: [[0, focus]], off: [[25, itself('focus-end-work')], [30, itself('focus-end-break')]], pc: [[14, over], [16, () => { confirmExitFocus(); }]], at: 57 }, [['Deep', 16, 25], ['Deep', 30, 55]]],
};
for (const [how, reloads] of WAYS) for (const [what, [its, gaps]] of Object.entries(LATER)) test(`${named(how, reloads)}: ${what}, after the PC ended what was before it: ${how === 'full' && FULL_REFUSES.includes(what) ? 'it is refused there and then' : 'both halves are offered, once'}`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, `sl_${how}_${reloads}_${Object.keys(LATER).indexOf(what)}`, how, its, reloads);
  if (how === 'full' && FULL_REFUSES.includes(what)) { // said at the press, and nothing was begun: the PC's end of the one session stands
    expect(d.waits).toEqual([]); expect(d.toast).toMatch(/^Storage is full, so .* can't be saved\. Your (session|break) is still running\./);
    expect(await offered(d.page)).toEqual([]); await takesNew(d, 70); return none(d);
  }
  expect(await timer(d)).toBeNull(); expect(await offered(d.page)).toEqual(gaps);
  const text = await review(d.page).innerText(); expect(text).not.toContain('time not known'); expect(text).not.toContain('Scheduled block');
  const all = await logAll(d); expect(all.slice(-gaps.length)).toEqual(gaps);
  await takesNew(d, 70); none(d);
});

// 3. The app was closed while Work ran on: "No, it was accidental" says it still runs. Only the answer that was kept can say so later.
test('silent: opened again, "it was accidental" after the PC stopped it: the work until now is offered with its name', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'sr_no'), { page } = d;
  await start(page, 'Work'); await sent(page); await closedUntil(page, 30); await reload(d); await cut(d, 'silent'); await keepOn(page);
  await peer(browser, d, [[17, stopHere]]); await to(page, 55); await back(d, { reloads: false }); await sent(page);
  expect(await offered(page)).toEqual([['Work', 17, 55]]);
  expect(await logAll(d)).toEqual([['Work', 0, 17], ['Work', 17, 55]]); await takesNew(d, 70); none(d);
});
test('silent: a check-in or an answer kept for review holds nobody up: a Stop pressed right after the next check-in is taken at once', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'sr_held'), { page } = d;
  await start(page, 'Work'); await sent(page); await closedUntil(page, 30); await reload(d); await cut(d, 'silent'); await keepOn(page);
  await peer(browser, d, [[17, stopHere]]); await to(page, 55); await back(d, { reloads: false }); await sent(page);
  expect(await page.evaluate(() => accountingCoordinator().snapshot().queue.map(item => [item.input.name, !!item.hold]))).toContainEqual(['recovery', true]);
  await to(page, 70); await start(page, 'Later'); await sent(page); await to(page, 80);
  await page.evaluate(() => { _checkSentAt = performance.now(); return stopAndLog(); }); await sent(page); // as if one had been sent this moment
  expect((await serverSince(d.world, d.uid)).at(-1)).toEqual(['Later', 70, 80]); expect(await running(page)).toBe(false); none(d);
});

test('offline: "it was accidental" about a session whose Start is kept for review as well: its time is offered once', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await phone(context, 'sr_twice', 'offline'), { page } = d; await closedUntil(page, 35); await reload(d);
  await expect(page.getByRole('button', { name: /No, it was accidental/ })).toBeVisible(); await keepOn(page);
  await peer(browser, d, [[30, stopHere]]); await to(page, 55); await back(d); await sent(page);
  expect(await page.evaluate(() => accountingCoordinator().snapshot().queue.map(item => [item.input.name, !!item.hold]))).toEqual([['start-timer', true], ['recovery', true]]);
  expect(await offered(page)).toEqual([['Next', 30, 55]]); expect(await logAll(d)).toEqual([['Work', 0, 30], ['Next', 30, 55]]); await takesNew(d, 70); none(d);
});

test('offline: an Away that is logged from the list keeps its own kind (Exercise), not that of the work before it', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, 'sr_kind', 'offline', { on: [[0, work]], off: [[20, () => { startAway('Exercise'); }]], pc: [[17, stopHere]] }, false);
  expect((await logAll(d)).slice(-2)).toEqual([['Work', 17, 20], ['Exercise', 20, 55]]);
  const logged = Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`)).find(entry => entry.activity === 'Exercise' && !entry.deleted);
  expect(logged.energy).toBe('exercise'); none(d);
});

// 4. Several of them in a row: each minute is offered once. (A check-in is not taken while something waits here; the session then just runs on.)
const CHAINS = {
  'a check-in, one that is not taken, and a Stop': [{ on: [[0, work]], off: [[20, () => { _doQuickSave('Work', 'deep'); }], [30, () => { _doQuickSave('Reading', 'deep'); }], [40, stopHere]], pc: [[17, stopHere]] }, [['Work', 17, 20], ['Work', 20, 40]]],
  'a Stop, the next session, a check-in that is not taken, and it still runs': [{ on: [[0, work]], off: [[20, stopHere], [25, next], [35, () => { _doQuickSave('Next', 'deep'); }]], pc: [[30, stopHere]] }, [['Next', 30, 55]]],
  'the end of a break, a check-in that is not taken, and the work still runs': [{ ...BREAK, off: [[20, endBreakHere], [35, () => { _doQuickSave('Work', 'deep'); }]], pc: [[15, () => { switchToTask('PC work'); }], [30, stopHere]] }, [['Work', 30, 55]]],
  'the end of a break, a Stop and the next session, while the PC worked on': [{ ...BREAK, off: [[20, endBreakHere], [35, stopHere], [40, next]], pc: [[15, () => { switchToTask('PC work'); }], [45, stopHere]] }, [['Next', 45, 55]]],
};
for (const [how, reloads] of WAYS) for (const [what, [its, gaps]] of Object.entries(CHAINS)) test(`${named(how, reloads)}: ${what}: each minute is offered once`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, `sq_${how}_${reloads}_${Object.keys(CHAINS).indexOf(what)}`, how, its, reloads);
  const by = (a, b) => a[1] - b[1]; expect((await offered(d.page)).sort(by)).toEqual(gaps);
  const all = await logAll(d); expect(all.filter(entry => gaps.some(gap => String(gap) === String(entry)))).toEqual(gaps); await takesNew(d, 70); none(d);
});

// 5. The app was closed for a while (review 128-2): the offer says so, and nothing is logged without a press.
for (const [what, off, name] of [['a session begun by Start', [[20, stopHere], [25, next]], 'Next'], ['work after a break', [[20, endBreakHere]], 'Work'], ['a session begun by a switch', [[25, next]], 'Next']]) test(`offline: ${what}, the app closed at 40 and opened again at 205: the offer names the time it was closed`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, `closed_${off.length}_${name}`), { page } = d; await start(page, 'Work'); await sent(page);
  if (name === 'Work') { await to(page, 5); await pause(90)(page); await sent(page); }
  await to(page, 15); await cut(d, 'offline'); for (const [minute, step] of off) { await to(page, minute); await act(page, step); }
  await to(page, 40); await page.evaluate(() => { noteAccountingRan(); return observeOrdinaryProvisional(); }); await settle(page);
  await closedUntil(page, 205); await peer(browser, d, name === 'Work' ? [[15, () => { switchToTask('PC work'); }], [35, stopHere]] : [[35, stopHere]]); await back(d); await sent(page);
  expect(await offered(page)).toEqual([[name, 35, 205]]); await expect(review(page)).toContainText('The app was not open here from 9:40 AM to 12:25 PM, so check before you log it.');
  expect((await serverSince(d.world, d.uid)).filter(entry => entry[2] > 35)).toEqual([]); await reload(d); await expect(review(page)).toContainText('from 9:40 AM to 12:25 PM'); none(d);
});
test('offline: the app stayed open: the offer says nothing about a closed app', async ({ context, browser }) => {
  const d = await story(context, browser, 'stayed_open', 'offline', { on: [[0, work]], off: [[20, next], [55, () => { noteAccountingRan(); }]], pc: [[17, stopHere]] }, false);
  expect(await offered(d.page)).toEqual([['Work', 17, 20], ['Next', 20, 55]]); none(d);
});

// 6. "Log this time" on a line that was archived a moment before (review 128-3): it logs nothing and does not say that the time is covered.
test('offline: a line archived a moment ago, pressed on an old copy: nothing is logged, and it does not say "covered"', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, 'archived', 'offline', { on: [[0, work]], off: [[20, stopHere], [25, next]], pc: [[35, stopHere]] }, false), { page } = d;
  expect(await offered(page)).toEqual([['Next', 35, 55]]);
  await page.evaluate(() => { window.oldLine = accountingReviewItems().find(item => item.loggable); return resolveAccountingHeld(window.oldLine.id, 'archived-by-user'); }); await settle(page);
  expect(await page.evaluate(() => logAccountingKept(window.oldLine))).toBe(false); await expect(page.locator('#toast')).toContainText('no longer in the list, so nothing was logged');
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 35]]); expect(await offered(page)).toEqual([]); none(d);
});

// 7. The rule that says which minutes are offered (review 128-5), on made-up changes.
test('how long something ran here: a Focus until its round is over, a session until its Stop, its check-in or the next beginning, else until now', async ({ context }) => {
  const { page } = await device(context, 'tail');
  const tails = await page.evaluate(T0 => {
    const min = n => T0 + n * 60_000, device = syncedDeviceId, idle = { running: false, focus: null }, on = (from, more = {}) => ({ running: true, focus: null, currentTask: 'Next', taskStartTime: min(from), timerOwnerDeviceId: device, ...more });
    const op = (id, at, dependsOn, input) => ({ id, at: min(at), dependsOn, device, owner: roomCode, uid: 'x', phase: 'captured', input: { timer: {}, records: [], ...input } });
    const begin = op('begin', 25, null, { name: 'start-timer', ordinary: { v: 1, kind: 'start' }, before: idle, after: on(25) });
    const focus = op('focus', 25, null, { name: 'focus-start', before: idle, after: { ...on(25), running: false, focus: { pomodoroWorkMin: 25 } } });
    const stopped = op('stop', 45, 'begin', { name: 'stop-and-log', ordinary: { v: 1, kind: 'stop', endpoint: min(40) }, before: on(25), after: idle });
    const saved = op('saved', 35, 'begin', { name: 'quick-save', before: on(25), after: on(35) }), switched = op('switched', 30, 'begin', { name: 'switch-task', before: on(25), after: on(30) });
    const tail = (first, ...later) => { const { span, ended } = accountingBeganTail(first, [first, ...later], min(90), min(90)); return [...span.map(at => (at - T0) / 60_000), ended]; };
    return [tail(begin), tail(focus), tail(begin, stopped), tail(begin, saved), tail(saved), tail(begin, switched)];
  }, T0);
  expect(tails).toEqual([[25, 90, false], [25, 50, false], [25, 40, true], [25, 35, true], [35, 90, false], [25, 30, true]]);
});
