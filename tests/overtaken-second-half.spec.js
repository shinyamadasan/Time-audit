// TASK-128, review 128-1 (DECISIONS #85): one press, or one automatic step, that ends one thing and begins another in one go, on a phone that
// cannot send, while another device ended that first thing before it. The second half is never lost: resumed work goes on with its true start
// when nobody else has any of its time; else, and for everything else that was begun, exactly what no other session covers is offered.
// Two devices, made-up data, the real database SDK and rules in the emulator.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { checkNow, MIN, serverSince, settle, T0, waiting } from './full-storage-support.js';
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
for (const [how, reloads] of WAYS) test(`${named(how, reloads)}: a break ended by hand after the PC ended it and stopped: the work goes on with its true start`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, `sb_${how}_${reloads}`, how, { ...BREAK, pc: [[15, endBreakHere], [17, stopHere]] }, reloads), { page } = d;
  expect(await timer(d)).toEqual(['Work', 20, 'proof-device']); expect(await running(page)).toBe(true); expect(await offered(page)).toEqual([]);
  await reload(d); expect(await running(page)).toBe(true);
  await to(page, 60); await stop(page); await sent(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 5], ['Break', 5, 15], ['Work', 15, 17], ['Work', 20, 60]]);
  await takesNew(d, 70); none(d);
});
// What began by itself never goes on by itself (review R2-1): the person may have stopped elsewhere and gone. It is kept, offered, and logged only by a press.
const STOPPED = [[12, endBreakHere], [13, stopHere]], THERE = [['Work', 0, 5], ['Break', 5, 12], ['Work', 12, 13]];
/** Nothing runs, on the server or on this screen, also after opening the app again; `gaps` are offered and nothing was logged without a press. */
async function untouched(d, server, gaps) {
  const { page } = d;
  for (const again of [false, true]) {
    if (again) await reload(d);
    expect(await timer(d)).toBeNull(); expect(await running(page)).toBe(false); await expect(page.getByRole('button', { name: /^Stop$/ }).filter({ visible: true })).toHaveCount(0);
    expect(await offered(page)).toEqual(gaps); expect(await serverSince(d.world, d.uid)).toEqual(server);
  }
  if (gaps.length) await expect(review(page)).toContainText('began by itself on this device, not by a press, and is not running now'); await expect(review(page)).not.toContainText('time not known');
}
for (const [how, reloads] of WAYS) test(`${named(how, reloads)}: a break over by itself after the PC ended it and stopped: nothing goes on, and the time is only offered`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, `si_${how}_${reloads}`, how, { ...ITSELF, pc: STOPPED }, reloads);
  await untouched(d, THERE, [['Work', 16, 55]]); await expect(review(d.page)).toContainText('It is not logged yet'); await expect(review(d.page)).toContainText('before you log it');
  await takesNew(d, 70); none(d);
});
for (const what of ['closed at 8 and opened at 55 with internet', 'closed at 8 and opened at 40 without', 'asleep, awake at 55, and back 10 seconds later']) test(`nobody touches the laptop, ${what}: its break does not start the work again`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, `su_${what.length}`), { page } = d; await act(page, work); await sent(page); await to(page, 5); await pause(10)(page); await sent(page); await to(page, 8); let gaps = [];
  if (what.startsWith('asleep')) { await cut(d, 'offline'); await peer(browser, d, STOPPED); await to(page, 55); await page.waitForTimeout(2_500); await page.evaluate(at => localStorage.setItem('__now', String(at)), T0 + 55 * 60_000 + 10_000); await back(d, { reloads: false }); }
  else if (what.endsWith('internet')) { await page.goto(lab.url + 'style.css'); d.how = 'offline'; await peer(browser, d, STOPPED); d.how = 'online'; await to(page, 55); await reload(d); }
  else { d.how = 'offline'; d.who.offline = true; await closedUntil(page, 40); await reload(d); await itself('break-end')(page); await peer(browser, d, STOPPED); await to(page, 55); await back(d, { reloads: false }); gaps = [['Work', 40, 55]]; }
  await sent(page); await untouched(d, THERE, gaps); await takesNew(d, 70); none(d);
});
for (const how of ['offline', 'full']) test(`${how}: the app is opened again after a Stop and begins "Work" by itself, as it does on a phone: that does not go on either`, async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix', userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36' });
  try {
    const d = await device(context, `sm_${how}`), { page } = d;
    await to(page, 15); await cut(d, how); await to(page, 20); await start(page, 'Reading'); await to(page, 22); await stop(page);
    await to(page, 30); await context.addInitScript(() => { sessionStorage.removeItem('ta3-session-started'); }); await reload(d); // the harness says otherwise that it did so already
    await expect.poll(() => running(page), { timeout: 15_000 }).toBe(true); await settle(page);
    await peer(browser, d, [[17, () => { startOrSwitchTask('PC work'); }], [24, stopHere]]); await to(page, 55); await back(d, { reloads: false }); await sent(page);
    await untouched(d, [['PC work', 17, 24]], [['Work', 30, 55]]); await takesNew(d, 70); none(d);
  } finally { await context.close(); }
});
for (const how of ['offline', 'silent']) test(`${how}: opened again and "Timer was running" not answered, after the PC stopped it: nothing goes on`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, `sq_${how}`), { page } = d; await start(page, 'Work'); await sent(page); await closedUntil(page, 30); if (how === 'offline') { d.how = how; d.who.offline = true; } await reload(d); if (how === 'silent') await cut(d, how);
  await peer(browser, d, [[17, stopHere]]); await to(page, 55); await back(d, { reloads: false }); await sent(page);
  await untouched(d, [['Work', 0, 17]], []); await takesNew(d, 70); none(d);
});
test('silent: a check-in that came due by itself is offered under the name of the work, and nothing goes on', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, 'su_checkin', 'silent', { on: [[0, () => { startOrSwitchTask('Reading'); }]], off: [[31, itself('ping')]], pc: [[18, stopHere]] }, false), { page } = d;
  expect(await timer(d)).toBeNull(); expect(await running(page)).toBe(false); expect(await serverSince(d.world, d.uid)).toEqual([['Reading', 0, 18]]);
  expect(await offered(page)).toEqual([['Reading', 18, 31]]); await expect(review(page)).toContainText('Reading'); expect(await logAll(d)).toEqual([['Reading', 0, 18], ['Reading', 18, 31]]); none(d);
});
// The other way round: a press here after such a step counts.
for (const how of ['offline', 'full', 'silent']) for (const [press, off, gaps, on] of [
  ['Stop', [[30, stopHere]], [['Work', 16, 30]], null],
  ['Stop and Start', [[30, stopHere], [35, next]], [['Work', 16, 30]], ['Next', 35, 'proof-device']]]) test(`${how}: a break over by itself, then ${press} pressed here: the work until then is offered${on ? ', and what was started goes on' : ''}`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, `sv_${how}_${off.length}`, how, { ...ITSELF, off: [...ITSELF.off, ...off], pc: STOPPED }, false), { page } = d;
  expect(await offered(page)).toEqual(gaps); expect(await timer(d)).toEqual(on); expect(await running(page)).toBe(!!on); expect(await serverSince(d.world, d.uid)).toEqual(THERE);
  if (on) { await to(page, 60); await stop(page); await sent(page); }
  expect(await logAll(d)).toEqual([...THERE, ...gaps, ...(on ? [['Next', 35, 60]] : [])]); await takesNew(d, 70); none(d);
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

test('offline: the open app notes by itself, every 15 seconds, that the work after a break still runs here (review R2-4)', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'note_self'), { page } = d; await act(page, work); await sent(page); await to(page, 5); await pause(90)(page); await sent(page); await to(page, 10); await cut(d, 'offline');
  await to(page, 20); await act(page, endBreakHere); await to(page, 26);
  await expect.poll(() => page.evaluate(T0 => Object.values(JSON.parse(localStorage.getItem(`ta3-ran-until:${roomCode}`) || '{}')).map(([seen]) => (seen - T0) / 60_000), T0), { timeout: 20_000 }).toEqual([26]); none(d);
});
test('offline: the end of a Focus pause that another device overtook says that no time is missing (review R2-5)', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, 'pause_only', 'offline', { on: [[0, focus]], off: [[25, itself('focus-end-work')], [30, itself('focus-end-break')]], pc: [[14, over], [16, () => { confirmExitFocus(); }]], at: 45 }, false), { page } = d;
  expect(await timer(d)).toBeNull(); expect(await offered(page)).toEqual([['Deep', 16, 25]]);
  await expect(review(page)).toContainText('The end of a Focus pause was not needed'); await expect(review(page)).toContainText('No work time is missing'); await expect(review(page)).not.toContainText('time not known'); none(d);
});
test('offline: two devices end one Focus in the same millisecond: "Timer was running" does not cover the way out (review R2-3)', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await story(context, browser, 'same_ms', 'offline', { on: [[0, focus]], off: [[20, () => { confirmExitFocus(); }], [25, next]], pc: [[14, over], [20, () => { confirmExitFocus(); }]] }, false).catch(error => { if (!/toBe/.test(error.message)) throw error; }), page = context.pages()[0]; expect(d).toBeUndefined(); // it stays unconfirmed (#85, limit 7)
  await page.waitForTimeout(2_000); await expect(page.locator('#recovery-overlay')).toBeHidden();
  await page.getByRole('button', { name: 'Keep server version' }).filter({ visible: true }).first().click(); await page.getByRole('button', { name: /^Confirm keep/ }).filter({ visible: true }).first().click(); await settle(page);
  await expect.poll(() => page.evaluate(() => accountingHasPending()), { timeout: 20_000 }).toBe(false); expect(await page.evaluate(() => [shownTimer().running, shownTimer().task])).toEqual([true, 'Next']);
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
    // The next Focus round that began by itself is over after its own minutes, however late this is judged.
    const round = { ...op('round', 30, null, { name: 'focus-end-break', observation: { frame: { currentTask: 'Deep' }, facts: { next: { task: 'Deep', workMin: 25 } } } }) };
    const tail = (first, ...later) => { const { span, ended } = accountingBeganTail(first, [first, ...later], min(90), min(90)); return [...span.map(at => (at - T0) / 60_000), ended]; };
    return [tail(begin), tail(focus), tail(begin, stopped), tail(begin, saved), tail(saved), tail(begin, switched), tail(round)];
  }, T0);
  expect(tails).toEqual([[25, 90, false], [25, 50, false], [25, 40, true], [25, 35, true], [35, 90, false], [25, 30, true], [30, 55, false]]);
});

// 5. A check-in that came due by itself and waits here too, at every place in the order. It logs nothing, so it is no line and no offer of its own while
// its minutes belong to another change that is kept, that waits, or that runs; what only a check-in knows is offered under the name of the work.
/** The app's own check-in, now: as when it came due the moment before the connection went, or the moment it was back. Each has its own key, so several can wait. */
const checkIn = async page => { await page.evaluate(async () => { const fits = accountingPingFits, stage = stageAccountingObservation;
  window.accountingPingFits = () => true; window.stageAccountingObservation = (name, facts, options) => stage(name, facts, { ...options, eventKey: `${options.eventKey}:${Date.now()}` });
  try { doPing(); } finally { window.accountingPingFits = fits; window.stageAccountingObservation = stage; } }); await settle(page); };
const pings = page => page.evaluate(() => { const c = accountingCoordinator(); return [...c.snapshot().queue, ...c.captures(roomCode).map(item => item.captured)].filter(item => item.input.name === 'ping').length; });
/** No minute twice, neither on the server and offered nor in two offers, and no line about a check-in. */
async function once(d) {
  const all = [...await serverSince(d.world, d.uid), ...await offered(d.page)].sort((a, b) => a[1] - b[1] || a[2] - b[2]);
  for (let i = 1; i < all.length; i++) expect(all[i][1], JSON.stringify(all)).toBeGreaterThanOrEqual(all[i - 1][2]);
  expect(all.every(entry => entry[0]), JSON.stringify(all)).toBe(true);
  if (await review(d.page).isVisible()) { const text = await review(d.page).innerText(); expect(text).not.toContain('Ping'); expect(text).not.toContain('time not known'); }
}
/** The check-in comes due right after a change was put aside here and before the screen shows the other device's version: then it waits behind nothing. */
const checkInAfterTheHold = page => page.evaluate(() => {
  const refresh = hydrateAccounting, setItem = Storage.prototype.setItem, key = AccountingCommand.BASE + ':' + roomCode; hydrateAccounting = () => Promise.resolve(false);
  Storage.prototype.setItem = function (name, value) {
    setItem.call(this, name, value); if (name !== key || !JSON.parse(value).queue.some(item => item.hold)) return; Storage.prototype.setItem = setItem;
    setTimeout(() => { const fits = accountingPingFits; window.accountingPingFits = () => true; window.__pinged = [running, awayActive || breakActive]; try { doPing(); } finally { window.accountingPingFits = fits; hydrateAccounting = refresh; } hydrateAccounting(); }, 0);
  };
});
/** The app's own clock makes no check-in in these cases, only the test does. Else one that is due may or may not come in the moment of the reconnection. */
const noOwnCheckIn = page => page.evaluate(() => { window.__fits = accountingPingFits; window.accountingPingFits = () => false; });
/** The other way round: the check-in that is due is made by the app's own clock, once, when the connection is back and nothing that waits here was
 *  answered yet. (The order after that is "made right after the change was put aside".) `comes`: whether the app makes one at all. */
async function backWithOwnCheckIn(d, comes) {
  const { page } = d;
  d.who.offline = false; d.who.silent = true; // the connection stands, and no request is answered until the check-in was made
  await page.evaluate(() => {
    const stage = stageAccountingObservation; window.__own = []; window.__refresh = hydrateAccounting; hydrateAccounting = () => Promise.resolve(false); // the screen does not follow yet
    window.stageAccountingObservation = (name, ...rest) => { if (name === 'ping') { window.__own.push([Date.now(), accountingOnline(), currentTask]); window.accountingPingFits = () => false; } return stage(name, ...rest); };
    window.accountingPingFits = window.__fits; firebase.database().goOnline();
  });
  await expect.poll(() => page.evaluate(() => accountingOnline()), { timeout: 10_000 }).toBe(true);
  if (comes) await expect.poll(() => page.evaluate(() => window.__own), { timeout: 10_000 }).toEqual([[T0 + 55 * MIN, true, 'Work']]);
  else { await page.waitForTimeout(2_500); expect(await page.evaluate(() => window.__own)).toEqual([]); } // its clock ticks every second
  await page.evaluate(() => { window.accountingPingFits = () => false; hydrateAccounting = window.__refresh; });
  await back(d, { reloads: false });
}
// With a check-in waiting the app takes no such press and says so; the session just runs on here (as before TASK-128).
const REFUSED = /waits for your retained accounting operation/;
const PING = { // what the phone did, what the PC did, what is offered; [what is running then]
  'a check-in answered "Work"': [[[20, () => { _doQuickSave('Work', 'deep'); }]], [[17, stopHere]], [['Work', 17, 20], ['Work', 20, 55]]],
  'a switch in the middle of a block': [[[20, () => { switchTaskMidBlock('Next'); }]], [[17, stopHere]], [['Work', 17, 20], ['Work', 20, 55]]],
  'an Away begun from work': [[[20, () => { startAway('Lunch'); }]], [[17, stopHere]], [['Work', 17, 20], ['Lunch', 20, 55]]],
  'a break begun from work (10 minutes)': [[[20, () => { startBreak(10); }]], [[17, stopHere]], [['Work', 17, 20], ['Break', 20, 30]]],
  'a Stop': [[[20, stopHere]], [[17, stopHere]], [['Work', 17, 20]]],
  'a Stop and the next session': [[[20, stopHere], [25, next]], [[17, stopHere]], [['Work', 17, 20]], ['Next', 25, 'proof-device']],
  'a Stop and the next session, while the PC worked on': [[[20, stopHere], [25, next]], [[17, () => { switchToTask('PC work'); }], [30, stopHere]], [['Next', 30, 55]]],
  'nothing but the check-in': [[], [[17, stopHere]], []],
};
const ORDERS = { 'before the press': [19], 'after it': [21], 'when the phone is back': [55], 'before, after and when the phone is back': [19, 21, 55], 'made right after the change was put aside': [],
  'before the press, and the next one made by the app itself when it is back': [19], 'after it, and the next one made by the app itself when it is back': [21] };
for (const how of ['offline', 'silent']) for (const [what, [off, pc, gaps, on = null]] of Object.entries(PING)) for (const [order, ats] of Object.entries(ORDERS)) {
  if (how === 'silent' && !order.startsWith('before,') || !off.length && !ats.length) continue;
  test(`${how}: ${what}, with the app's own check-in waiting ${order}: no minute is offered twice`, async ({ context, browser }) => {
    test.setTimeout(120_000);
    const d = await device(context, `pi_${how}_${Object.keys(PING).indexOf(what)}_${Object.keys(ORDERS).indexOf(order)}`), { page } = d;
    await act(page, work); await sent(page); await to(page, 10); await noOwnCheckIn(page); await cut(d, how); let refused = false, last = 0; const own = order.includes('by the app itself');
    for (const [minute, press] of [...off, ...ats.map(at => [at, null])].sort((a, b) => a[0] - b[0])) {
      await to(page, minute); if (press) { await act(page, press); if (press === stopHere) await expect.poll(() => running(page), { timeout: 10_000 }).toBe(false); /* it waits 3 s for the answer to a check-in */ refused ||= REFUSED.test(await page.evaluate(() => document.getElementById('toast')?.innerText || '')); } else { const had = await pings(page); await checkIn(page); if (await pings(page) > had) last = minute; }
    }
    // Behind a Stop, an Away or a break nothing runs that could come due: then the app makes no check-in.
    const waited = await pings(page); if (ats.includes(19) || !off.length || /check-in|switch/.test(what) && ats.length) expect(waited).toBeGreaterThan(0); if (refused) expect(waited).toBe(ats.length);
    await peer(browser, d, pc); await to(page, 55); if (!ats.length) await checkInAfterTheHold(page);
    // The screen shows Work running until it hears of the other Stop, unless the person ended it here; so the time until then is known, and offered.
    if (own) { const comes = refused || !off.length || /check-in|switch/.test(what); await backWithOwnCheckIn(d, comes); if (comes) last = 55; } else await back(d, { reloads: false });
    await sent(page);
    if (!ats.length && /check-in|switch/.test(what)) expect(await page.evaluate(() => window.__pinged)).toEqual([true, false]);
    const want = refused || !off.length ? [['Work', 17, last]] : gaps;
    await once(d); expect((await offered(page)).sort((a, b) => a[1] - b[1])).toEqual(want); expect(await timer(d)).toEqual(on);
    await reload(d); await once(d); if (on) { await to(page, 60); await stop(page); await sent(page); }
    const all = await logAll(d); for (const gap of want) expect(all.filter(entry => String(entry) === String(gap))).toEqual([gap]);
    await once(d); await expect(review(page)).not.toContainText('at its check-in'); await takesNew(d, 70); none(d);
  });
}
for (const what of ['a check-in answered "Work"', 'nothing but the check-in']) test(`offline: ${what}, and the person puts it away: the app's own check-in does not offer that time again`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, `pa_${what.length}`), { page } = d; await act(page, work); await sent(page); await to(page, 10); await noOwnCheckIn(page); await cut(d, 'offline');
  for (const [minute, press] of PING[what][0]) { await to(page, minute); await act(page, press); } await to(page, 40); await checkIn(page); expect(await pings(page)).toBe(1);
  await peer(browser, d, [[17, stopHere]]); await to(page, 55); await back(d, { reloads: false }); await sent(page); expect((await offered(page)).length).toBeGreaterThan(0);
  for (let i = 0; i < 4 && await review(page).isVisible(); i++) { await review(page).getByRole('button', { name: 'Archive' }).first().click(); await review(page).getByRole('button', { name: 'Confirm archive' }).click(); await settle(page); }
  for (const again of [false, true]) { if (again) await reload(d); expect(await offered(page)).toEqual([]); await expect(review(page)).toBeHidden(); expect(await page.evaluate(() => accountingCoordinator().snapshot().queue.length)).toBe(0); }
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 17]]); await takesNew(d, 70); none(d);
});
test('what a kept check-in can tell: from the last press here before it; nothing behind an end, unless that end never counted', async ({ context }) => {
  const { page } = await device(context, 'pingtime');
  const told = await page.evaluate(T0 => {
    const min = n => T0 + n * 60_000, device = syncedDeviceId, idle = { running: false, focus: null }, on = from => ({ running: true, focus: null, currentTask: 'Next', taskStartTime: min(from), timerOwnerDeviceId: device });
    const op = (id, at, input, more = {}) => ({ id, at: min(at), device, owner: roomCode, uid: 'x', phase: 'captured', input: { timer: {}, records: [], ...input }, ...more });
    const ping = (from, at, session = from) => op('ping', at, { name: 'ping', timer: undefined, observation: { frame: { currentTask: 'Work', taskStartTime: min(from) }, facts: { session: min(session) } } });
    const stop = more => op('stop', 40, { name: 'stop-and-log', ordinary: { v: 1, kind: 'stop', endpoint: min(40) }, before: on(0), after: idle }, more), begin = op('begin', 45, { name: 'start-timer', ordinary: { v: 1, kind: 'start' }, before: idle, after: on(45) });
    const away = op('away', 40, { name: 'start-away', before: on(0), after: { ...idle, awayActive: true, awayLabel: 'Lunch', awayStartTime: min(40) } });
    const log = op('log', 50, { name: 'retro-log', timer: null, before: on(0), after: on(0) });
    const tell = (check, ...records) => { const { activity, span } = accountingPingTime(check, [...records, check]); return span && [activity, ...span.map(at => (at - T0) / 60_000)]; };
    return { alone: tell(ping(0, 60)), afterASave: tell(ping(20, 60, 0)), behindALog: tell(ping(0, 60), log), behindAStop: tell(ping(0, 60), stop()), heldStop: tell(ping(0, 60), stop({ hold: { reason: 'session-ended-elsewhere' } })), behindAnAway: tell(ping(0, 60), away),
      behindTheNext: tell(ping(0, 60), stop(), begin), stopLater: tell(ping(0, 30), stop()), otherDevice: tell(ping(0, 60), stop({ device: 'other' })), clock: tell(ping(0, 60), stop({ hold: { reason: 'clock-behind' } })),
      keptServer: tell(ping(0, 60), stop({ phase: 'fenced-reconciled', resolution: 'keep-server' })), newSession: tell(ping(50, 60), stop()) };
  }, T0);
  expect(told).toEqual({ alone: ['Work', 0, 60], afterASave: ['Work', 20, 60], behindALog: ['Work', 0, 60], behindAStop: null, heldStop: null, behindAnAway: null, behindTheNext: ['Next', 45, 60], stopLater: ['Work', 0, 30],
    otherDevice: ['Work', 0, 60], clock: ['Work', 0, 60], keptServer: ['Work', 0, 60], newSession: ['Work', 50, 60] });
});
