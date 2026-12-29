// TASK-140: the app is open in two or three tabs of one device, and each keeps a press in the same instant: neither knows of the other.
// The first one counts, in every tab, after a reload and on the server; the other is kept for review. Emulator and made-up data only.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { T0, MIN, checkNow, serverSince, settle } from './full-storage-support.js';
import { act, back, cut, device, keepOn, lab, log, none, offered, openLab, peer, reload, review, running, sent, start, takesNew, to } from './overtaken-support.js';
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test); test.setTimeout(180_000);
test.beforeAll(openLab); test.afterAll(() => lab?.stop()); test.afterEach(() => { lab.build = null; });

const LIVE = '6ae42cb27828310fd5518beb29e2c21bcdcd2e4a', WAY_BACK_128 = '08abd2d7fa40cee25be5922132dc961c92084b9b', BEFORE = '55006e1b5921ef1f0bd6f4c1f9ba995fd28dbd10'; // the release before this one, and its way back
const P = { stop: () => { stopAndLog(); }, A: () => { startOrSwitchTask('A'); }, B: () => { startOrSwitchTask('B'); }, next: () => { startOrSwitchTask('Next'); }, other: () => { switchToTask('Other'); },
  ping: () => { doPing(); }, focus: () => { enterFocusMode({ task: 'Deep', workMinutes: 25, autoStart: true }); }, focusEnd: () => { confirmExitFocus(); }, reset: () => { resetTimer(); },
  nothing: () => { captureOrdinaryTimer('stop', null, null, null, { end: null, start: taskStartTime, whole: false }); } }; // "Save nothing", answered
const snap = page => page.evaluate(() => { window.__old = Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i), localStorage.getItem(localStorage.key(i))])); });
/** `press` in a tab that still sees the storage as snap() found it, `gap` ms later: the race, every time. What it writes is written. */
const blind = (page, press, gap = 0) => page.evaluate(([press, gap]) => {
  const S = Storage.prototype, real = { getItem: S.getItem, setItem: S.setItem, removeItem: S.removeItem, key: S.key }, size = Object.getOwnPropertyDescriptor(S, 'length'), old = new Map(Object.entries(window.__old));
  old.set('__now', String(Number(old.get('__now')) + gap));
  Object.assign(S, { getItem: k => old.has(k) ? old.get(k) : null, key: i => [...old.keys()][i] ?? null,
    setItem(k, v) { old.set(k, String(v)); real.setItem.call(localStorage, k, v); }, removeItem(k) { old.delete(k); real.removeItem.call(localStorage, k); } });
  Object.defineProperty(S, 'length', { configurable: true, get: () => old.size });
  try { (0, eval)(`(${press})`)(); } finally { Object.assign(S, real); Object.defineProperty(S, 'length', size); }
}, [String(press), gap]);
/** The other tabs stand still from before the first press until their own, so that they cannot hear of it, online either. */
async function together(presses, gap = 0) {
  const now = page => page.evaluate(() => performance.timeOrigin + performance.now());
  for (const [tab] of presses.slice(1)) await snap(tab);
  const until = await now(presses[0][0]) + 900, others = presses.slice(1).map(([tab, press], i) => tab.evaluate(until => { window.__until = until; }, until)
    .then(() => blind(tab, `() => { while (performance.timeOrigin + performance.now() < window.__until); (${press})(); }`, gap * (i + 1))));
  await presses[0][0].waitForTimeout(300); await presses[0][0].evaluate(presses[0][1]); const done = await now(presses[0][0]);
  await Promise.all(others); expect(done, 'the first press came while the others stood still').toBeLessThan(until);
  await presses[0][0].waitForTimeout(700); for (const [tab] of presses) await settle(tab);
}
/** A device with `count` tabs and Work (or what `prep` begins) since 0; the clock is at 10. */
async function tabs(context, uid, { how = 'offline', prep = 'work', count = 2, build = null, at = 10, second = build } = {}) {
  const d = await device(context, uid, build), all = [d.page];
  if (prep === 'work') { await start(d.page, 'Work'); await sent(d.page); } else if (prep) { await act(d.page, P[prep]); await sent(d.page); }
  await to(d.page, 8); lab.build = second;
  while (all.length < count) { const page = await context.newPage(); page.on('dialog', x => x.accept().catch(() => {})); page.on('pageerror', e => d.errors.push(e.message)); await lab.open(page, d.who); await settle(page); all.push(page); }
  lab.build = build;
  if (how === 'offline') { await cut(d, 'offline'); for (const page of all.slice(1)) await page.evaluate(() => firebase.database().goOffline()); }
  await to(d.page, at); await d.page.waitForTimeout(200);
  return { ...d, d, all };
}
const locked = page => page.evaluate(() => window._accountingLegacyLoadError || null);
const kept = page => page.evaluate(() => [...accountingCoordinator().snapshot().queue, ...accountingCoordinator().captures(roomCode).map(i => i.captured)]
  .filter(op => op.input.name !== 'hydrate-accounting' && !accountingHeld(op)).map(op => `${op.input.name}:${op.phase}`));
/** Online again, the other tabs closed: everything that can be sent is sent, and nothing keeps the device waiting. */
async function finish({ d, all }, minute, { reloads = true } = {}) {
  await to(d.page, minute); for (const page of all.slice(1)) await page.close();
  if (d.how === 'offline') await back(d, { reloads }); else { if (reloads) await reload(d); await checkNow(d.page); }
  await keepOn(d.page); await checkNow(d.page); await sent(d.page); expect(await locked(d.page)).toBeNull();
}
const server = d => serverSince(d.world, d.uid);
/** [activity, start, end] with milliseconds: which of the two presses counted. */
const exact = async d => Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`) || {}).filter(e => e.ts > T0 && !e.deleted).map(e => [e.activity, e.tsStart - T0, e.ts - T0]);

for (const how of ['online', 'offline']) for (const gap of [0, 2, 5]) test(`Stop in both tabs, ${gap} ms apart, ${how}: one Stop with the first one's time`, async ({ context }) => {
  const t = await tabs(context, `tt_${how}_${gap}`, { how }), { d, all: [one, two] } = t;
  await together([[one, P.stop], [two, P.stop]], gap);
  for (const page of [one, two]) { expect(await locked(page)).toBeNull(); expect(await running(page)).toBe(false); }
  if (how === 'offline') { await reload(d); expect(await locked(one)).toBeNull(); expect(await running(one)).toBe(false); expect(await server(d)).toEqual([]); }
  if (how === 'online') expect(await two.locator('#toast').innerText()).not.toContain('another device');
  await finish(t, 15); expect(await exact(d)).toEqual([['Work', 0, 10 * MIN]]); expect(await offered(one)).toEqual([]);
  await takesNew(d, 30); expect(await exact(d)).toHaveLength(2); none(d);
});
test('offline, a new task after it works without waiting for the connection', async ({ context }) => {
  const t = await tabs(context, 'tt_then'), { d, all: [one, two] } = t;
  await together([[one, P.stop], [two, P.stop]]); await to(one, 12); await start(one, 'Next'); await to(one, 20); await act(one, P.stop); expect(await running(one)).toBe(false);
  await finish(t, 25); expect(await server(d)).toEqual([['Work', 0, 10], ['Next', 12, 20]]); expect(await offered(one)).toEqual([]); none(d);
});
test('Start in both tabs: the first task runs in both, and its Stop logs it once', async ({ context }) => {
  const t = await tabs(context, 'tt_starts', { prep: null }), { d, all: [one, two] } = t;
  await together([[one, P.A], [two, P.B]], 2);
  for (const page of [one, two]) { expect(await locked(page)).toBeNull(); expect(await page.evaluate(() => shownTimer().task)).toBe('A'); }
  await to(two, 20); await act(two, P.stop); for (const page of [one, two]) expect(await running(page)).toBe(false);
  await finish(t, 25); expect(await server(d)).toEqual([['A', 10, 20]]); expect(await offered(one)).toEqual([]); await takesNew(d, 40); none(d);
});
for (const how of ['online', 'offline']) test(`the second tab goes on from its own Stop with a Start, ${how}: that time counts too`, async ({ context }) => {
  const t = await tabs(context, `tt_branch_${how}`, { how }), { d, all: [one, two] } = t;
  // Tab two presses Stop and Next while it still knows nothing of the Stop in tab one.
  await together([[one, P.stop], [two, () => { stopAndLog(); setTimeout(() => {}, 0); }]], 2);
  await to(two, 12); await act(two, P.next); for (const page of [one, two]) { expect(await locked(page)).toBeNull(); expect(await page.evaluate(() => shownTimer().task)).toBe('Next'); }
  await to(one, 20); await act(one, P.stop); await finish(t, 25);
  expect(await server(d)).toEqual([['Work', 0, 10], ['Next', 12, 20]]); expect(await offered(one)).toEqual([]); none(d);
});
/** The stored Starts and Stops, changed by hand: (operation, index, all) => void. They wait in the record or still in their own slot. */
const change = (page, edit) => page.evaluate(edit => {
  const f = (0, eval)(`(${edit})`), found = [], files = [];
  for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); let value; try { value = JSON.parse(localStorage.getItem(key)); } catch { continue; }
    const presses = (Array.isArray(value?.queue) ? value.queue : [value]).filter(op => op?.input?.ordinary && op.phase === 'captured'); if (presses.length) { files.push([key, value]); found.push(...presses); } }
  found.sort((a, b) => a.at - b.at).forEach((op, i, all) => f(op, i, all)); for (const [key, value] of files) localStorage.setItem(key, JSON.stringify(value)); return found.length;
}, String(edit));
/** Tab two pressed Stop and then Next before it saw the Stop of tab one: Next follows the Stop that does not count. */
const branch = async (one, two) => {
  await together([[one, P.stop], [two, P.stop]], 2); await to(one, 12); await act(two, P.next);
  expect(await change(one, (op, i, all) => { if (i === 2) op.dependsOn = all[1].id; })).toBe(3);
};
for (const both of [false, true]) test(`Next follows the Stop that does not count${both ? ', and Later follows the other one' : ''}: every minute is logged once or offered`, async ({ context }) => {
  const t = await tabs(context, `tt_line_${both}`), { d, all: [one, two] } = t;
  await branch(one, two); await reload(d); expect(await locked(one)).toBeNull(); expect(await one.evaluate(() => shownTimer().task)).toBe('Next');
  if (both) { await snap(two); await to(one, 20); await act(one, P.stop); await to(one, 22); await act(one, () => { startOrSwitchTask('Later'); }); await to(one, 30); await act(one, P.stop); } else { await to(one, 20); await act(one, P.stop); }
  expect(await running(one)).toBe(false); await reload(d); await finish(t, 35);
  expect(await server(d)).toEqual([['Work', 0, 10], ['Next', 12, 20], ...(both ? [['Later', 22, 30]] : [])]); expect(await offered(one)).toEqual([]); none(d);
});
test('two starts, and the second tab stopped its own: that time is under the first task, once', async ({ context }) => {
  const t = await tabs(context, 'tt_startstop', { prep: null }), { d, all: [one, two] } = t;
  await together([[one, P.A], [two, () => { startOrSwitchTask('B'); }]], 2); await snap(two);
  await to(one, 20); await act(one, P.stop); await finish(t, 25); expect(await server(d)).toEqual([['A', 10, 20]]); expect(await offered(one)).toEqual([]); none(d);
});
for (const how of ['online', 'offline']) test(`Stop in three tabs, ${how}`, async ({ context }) => {
  const t = await tabs(context, `tt_three_${how}`, { how, count: 3 }), { d, all } = t;
  await together(all.map(page => [page, P.stop]), 2); for (const page of all) { expect(await locked(page)).toBeNull(); expect(await running(page)).toBe(false); }
  await finish(t, 15); expect(await exact(d)).toEqual([['Work', 0, 10 * MIN]]); await takesNew(d, 30); none(d);
});
/** Take the waiting press number `i` out of the record, or put one back at the end: then it is sent alone, or later. */
const takeOut = (page, i) => page.evaluate(i => {
  const files = []; for (let n = 0; n < localStorage.length; n++) { const key = localStorage.key(n); let value; try { value = JSON.parse(localStorage.getItem(key)); } catch { continue; }
    for (const op of Array.isArray(value?.queue) ? value.queue : [value]) if (op?.input?.timer && op.phase === 'captured') files.push([op, key, value]); }
  const [op, key, value] = files.sort((a, b) => a[0].at - b[0].at)[i];
  if (value.queue) { value.queue = value.queue.filter(item => item.id !== op.id); localStorage.setItem(key, JSON.stringify(value)); } else localStorage.removeItem(key);
  return op;
}, i);
const putBack = (page, ops) => page.evaluate(ops => {
  for (let n = 0; n < localStorage.length; n++) { const key = localStorage.key(n); let value; try { value = JSON.parse(localStorage.getItem(key)); } catch { continue; }
    if (!Array.isArray(value?.queue) || !Array.isArray(value.history)) continue; value.queue.push(...ops); localStorage.setItem(key, JSON.stringify(value)); return true; }
  return false;
}, ops);
/** Noted with the server timer of now, while the screen still showed what the press was made on. */
const overNew = (page, op) => page.evaluate(op => { const now = accountingCoordinator().snapshot().committed.value;
  op.input.timerBefore = now.serverTimer; op.input.auxBefore = { awayState: now.serverAway, breakState: now.serverBreak }; return op; }, op);
test('the connection is cut after the first Stop was confirmed and before the second: the device goes on', async ({ context }) => {
  const t = await tabs(context, 'tt_between'), { d, all: [one, two] } = t;
  await together([[one, P.stop], [two, P.stop]], 2); await two.close(); t.all.pop();
  const second = await takeOut(one, 1); expect(second.at % 1000).toBe(2);
  await to(one, 12); await back(d); await sent(one); expect(await exact(d)).toEqual([['Work', 0, 10 * MIN]]);
  await cut(d, 'offline'); expect(await putBack(one, [second])).toBe(true); await reload(d); expect(await kept(one)).toHaveLength(1);
  expect(await locked(one)).toBeNull(); expect(await running(one)).toBe(false); await to(one, 14); await start(one, 'Next'); await to(one, 20); await act(one, P.stop);
  await finish(t, 25); expect(await server(d)).toEqual([['Work', 0, 10], ['Next', 14, 20]]); expect(await offered(one)).toEqual([]); none(d);
});
// The second tab already has the new server timer, and its screen still shows the old state.
const stamp = (edit = '') => `(op, i, all) => { if (i) { const first = all[0]; op.input.timerBefore = { ...first.input.timerBefore, ...first.input.timer, _csWrite: { ...first.input.timerBefore._csWrite, revision: first.input.timerBefore._csWrite.revision + 1, operationId: first.id } }; ${edit} } }`;
test('the second Stop already had the timer that the first one left: the first one counts', async ({ context }) => {
  const t = await tabs(context, 'tt_stamp'), { d, all: [one, two] } = t;
  await together([[one, P.stop], [two, P.stop]], 2); await two.close(); t.all.pop(); expect(await change(one, stamp())).toBe(2); await reload(d);
  expect(await locked(one)).toBeNull(); expect(await running(one)).toBe(false); await finish(t, 15); expect(await exact(d)).toEqual([['Work', 0, 10 * MIN]]); expect(await offered(one)).toEqual([]); await takesNew(d, 30); none(d);
});
for (const [what, edit] of Object.entries({ 'that something else left': "op.input.timerBefore._csWrite.operationId = 'op_something_else_01';", 'on another device': "op.device = 'other-device'; op.input.before.timerOwnerDeviceId = 'other-device';",
  'in another account': "op.input.before._timerStateOwner = 'uid_somebody';", 'after a damaged press': 'first.input.records[0].after.blockIntervalMin = 999;' })) {
  test(`the second Stop had a timer ${what}: nothing is guessed`, async ({ context }) => {
    const t = await tabs(context, `tt_stampno_${what.length}`), { d, all: [one, two] } = t;
    await together([[one, P.stop], [two, P.stop]], 2); await two.close(); expect(await change(one, stamp(edit))).toBe(2); await reload(d);
    expect(await locked(one)).toBe('ordinary-source-unreadable'); expect(await server(d)).toEqual([]);
  });
}
/** A runs since 10, begun in tab one; tab two's Start is noted with A's timer, over the screen from before. */
async function overA(context, uid) {
  const t = await tabs(context, uid, { prep: null }), { d, all: [one, two] } = t;
  await together([[one, P.A], [two, P.B]], 2); await two.close(); t.all.pop();
  const second = await takeOut(one, 1); await to(one, 12); await back(d); await sent(one); expect(await one.evaluate(() => currentTask)).toBe('A');
  return { t, d, one, second: await overNew(one, second) };
}
test('a Start noted with the new timer over the old screen is kept for review and holds up nothing', async ({ context }) => {
  const { t, d, one, second } = await overA(context, 'tt_over'); expect(await putBack(one, [second])).toBe(true);
  await to(one, 15); await reload(d); await checkNow(one); await sent(one); expect(await running(one)).toBe(true);
  await to(one, 20); await act(one, P.stop); await finish(t, 25); expect(await server(d)).toEqual([['A', 10, 20]]); expect(await offered(one)).toEqual([]); await takesNew(d, 40); none(d);
});
test('a Switch behind such a Start was pressed on the running task: it is sent, each minute under its own name', async ({ context }) => {
  const { t, d, one, second } = await overA(context, 'tt_overswitch');
  await cut(d, 'offline'); await to(one, 20); await act(one, P.other); const later = await takeOut(one, 0); later.dependsOn = second.id;
  expect(await putBack(one, [second, later])).toBe(true); await to(one, 22); await back(d); await sent(one); expect(await one.evaluate(() => shownTimer().task)).toBe('Other');
  await to(one, 30); await act(one, P.stop); await finish(t, 35); expect(await server(d)).toEqual([['A', 10, 20], ['Other', 20, 30]]); expect(await offered(one)).toEqual([]); none(d);
});
test('the same Switch, but the PC had stopped the task: the minutes that nobody has are offered with their name', async ({ context, browser }) => {
  const { t, d, one, second } = await overA(context, 'tt_overpc');
  await cut(d, 'offline'); await to(one, 20); await act(one, P.other); const later = await takeOut(one, 0); later.dependsOn = second.id;
  await peer(browser, d, [[25, P.stop]]); await to(one, 30); expect(await putBack(one, [second, later])).toBe(true); await finish(t, 30);
  expect(await server(d)).toEqual([['A', 10, 25]]); expect(await offered(one)).toEqual([['Other', 25, 30]]); await takesNew(d, 40); none(d);
});
test('a Start of the time before the PC began, noted with the timer of the PC: its own minutes are offered', async ({ context, browser }) => {
  const t = await tabs(context, 'tt_overstart', { prep: null, count: 1 }), { d, all: [one] } = t;
  await act(one, P.B); const mine = await takeOut(one, 0); await peer(browser, d, [[14, () => { startOrSwitchTask('PC work'); }]]);
  await to(one, 15); await back(d); await sent(one); expect(await putBack(one, [await overNew(one, mine)])).toBe(true);
  await finish(t, 20); expect(await offered(one)).toEqual([['B', 10, 14]]); expect(await one.evaluate(() => currentTask)).toBe('PC work'); none(d);
});
// "Take over", or a Stop, in the moment in which the PC's own change is still being read here.
for (const [what, press, want] of [['Stop', () => { stopAndLog(); }, [['PC work', 0, 14]]], ['switch', () => { switchToTask('PC two'); }, [['PC work', 0, 14]]], ['quick save', () => { quickLogBusy = false; _doQuickSave('PC quick', 'deep'); }, [['PC quick', 0, 14]]]]) {
  test(`Take over while the PC's ${what} is still being read: the phone goes on taking presses`, async ({ context, browser }) => {
    const d = await device(context, `tt_take_${what.length}`), one = d.page; await peer(browser, d, [[0, () => { startOrSwitchTask('PC work'); }]]);
    await to(one, 10); await cut(d, 'offline'); const mine = await one.evaluate(async () => { const c = accountingCoordinator(), capture = c.submit; let id; c.submit = (input, o) => capture.call(c, input, { ...o, onCaptured(op) { id = op.id; o?.onCaptured?.(op); } }); takeOverActiveTimer(); await new Promise(r => setTimeout(r, 300)); return id; });
    expect(mine).toBeTruthy(); const press1 = await takeOut(one, 0); await peer(browser, d, [[14, press]]); await to(one, 15); await back(d); await sent(one);
    expect(await putBack(one, [await overNew(one, press1)])).toBe(true); await to(one, 16); await reload(d); await checkNow(one); await sent(one);
    await expect(review(one)).toContainText('the other device had already changed the timer'); await expect(review(one)).not.toContainText('not proven');
    expect(await server(d)).toEqual(want); expect(await locked(one)).toBeNull();
    await to(one, 20); if (!await running(one)) await takesNew(d, 20); else { await act(one, () => { takeOverActiveTimer(); }); await sent(one); expect(await one.evaluate(() => timerOwnerDeviceId === syncedDeviceId)).toBe(true); }
    none(d);
  });
}

test('a reset, then Stop in two other tabs: the same minutes are offered by both, and logging them once leaves nothing to log twice', async ({ context }) => {
  const t = await tabs(context, 'tt_offer_once', { count: 3 }), { d, all: [one, two, three] } = t;
  await together([[one, P.reset], [two, P.stop], [three, P.stop]], 2); await finish(t, 20);
  expect(await server(d)).toEqual([]); expect((await offered(one)).length).toBeGreaterThan(0);
  const logged = async () => (await server(d)).map(([name, ...at]) => [name, ...at.map(Math.round)]); // the presses are 2 ms apart
  await log(one); await sent(one); expect(await logged()).toEqual([['Work', 0, 10]]); expect(await offered(one)).toEqual([]);
  await reload(d); await checkNow(one); expect(await offered(one)).toEqual([]); expect(await logged()).toEqual([['Work', 0, 10]]); none(d);
});
for (const first of ['reset', 'other']) for (const reloads of [false, true]) test(`${first} in one tab, Stop in two others, and then a new task${reloads ? ', the app opened again' : ''}: the device goes on`, async ({ context }) => {
  const t = await tabs(context, `tt_front_${first}_${reloads}`, { count: 3 }), { d, all } = t, one = all[0];
  await together([[one, P[first]], [all[1], P.stop], [all[2], P.stop]], 2); await to(one, 16); if (first === 'other') { await act(one, P.stop); await to(one, 18); }
  await act(one, P.next); expect(await locked(one)).toBeNull(); if (reloads) await reload(d); expect(await one.evaluate(() => shownTimer().task)).toBe('Next');
  await to(one, 25); await act(one, P.stop); await finish(t, 30);
  expect(await server(d)).toEqual(first === 'other' ? [['Work', 0, 10], ['Other', 10, 16], ['Next', 18, 25]] : [['Next', 16, 25]]);
  expect([...new Set((await offered(one)).map(String))]).toEqual(first === 'other' ? [] : ['Work,0,10']); none(d);
});

// Everything that is not such a pair stays refused, as before: nothing is guessed about time that cannot be proven.
for (const [what, edit] of Object.entries({
  'of another device': (op, i) => { if (i) { op.device = 'other-device'; op.input.before.timerOwnerDeviceId = 'other-device'; } },
  'noted by another device on the same session': (op, i) => { if (i) op.device = 'other-device'; },
  'of another account': (op, i) => { if (i) op.input.before._timerStateOwner = 'uid_somebody'; },
  'pressed on another state of the timer': (op, i) => { if (i) op.input.timerBefore = { ...op.input.timerBefore, updatedAt: 1 }; },
  'pressed on another session': (op, i) => { if (i) op.input.before.taskStartTime += 60_000; },
  'after a command that nobody knows': op => { op.dependsOn = 'unknown-command-0001'; },
  'after different commands': (op, i) => { if (i) op.dependsOn = 'unknown-command-0001'; },
  'that is damaged': (op, i) => { if (i) op.input.records[0].after.blockIntervalMin = 999; },
})) test(`a second Stop ${what} is not treated so: the time is kept and nothing is guessed`, async ({ context }) => {
  const t = await tabs(context, `tt_no_${what.length}`), { d, all: [one, two] } = t;
  await together([[one, P.stop], [two, P.stop]], 2); await two.close(); expect(await change(one, edit)).toBe(2); await reload(d);
  expect(await locked(one)).toBe('ordinary-source-unreadable'); expect((await kept(one)).filter(name => name.startsWith('stop-and-log'))).toHaveLength(2); expect(await server(d)).toEqual([]);
});

for (const how of ['online', 'offline']) for (const [a, b, want, offers] of [
  ['stop', 'other', [['Work', 0, 10]], how === 'offline' ? [['Other', 10, 15]] : []], ['other', 'stop', [['Work', 0, 10]], []],
  ['stop', 'reset', [['Work', 0, 10]], []], ['reset', 'stop', [], [['Work', 0, 10]]], ['stop', 'nothing', [['Work', 0, 10]], []], ['nothing', 'stop', [], [['Work', 0, 10]]],
]) test(`${a} and ${b} in the same instant, ${how}: what the first one kept stays`, async ({ context }) => {
  const t = await tabs(context, `tt_${a}_${b}_${how}`, { how }), { d, all: [one, two] } = t;
  await together([[one, P[a]], [two, P[b]]], 2); expect(await locked(one)).toBeNull(); const shown = await running(one);
  await finish(t, 15); expect(await server(d)).toEqual(want); expect(await offered(one)).toEqual(offers);
  expect(await running(one), 'the screen showed what the server ends with').toBe(shown); none(d);
});
for (const how of ['online', 'offline']) for (const [a, b] of [['focusEnd', 'focusEnd'], ['focusEnd', 'stop'], ['stop', 'focusEnd']]) for (const gap of [0, 2]) test(`Focus: ${a} and ${b}, ${gap} ms apart, ${how}: its time is logged once and the device goes on`, async ({ context }) => {
  const t = await tabs(context, `tt_f_${a}_${b}_${gap}_${how}`, { how, prep: 'focus' }), { d, all: [one, two] } = t;
  await together([[one, P[a]], [two, P[b]]], gap); await finish(t, 15);
  expect(await exact(d)).toEqual([['Deep', 0, 10 * MIN]]); expect(await offered(one)).toEqual([]); await takesNew(d, 30); none(d);
});
for (const how of ['online', 'offline']) for (const [a, b] of [['ping', 'stop'], ['stop', 'ping']]) test(`${a} and ${b} in the same instant, ${how}: the Stop is taken over here too`, async ({ context }) => {
  const t = await tabs(context, `tt_${a}_${b}_${how}`, { how, at: 31 }), { d, all: [one, two] } = t;
  await together([[one, P[a]], [two, P[b]]]); await finish(t, 40); expect(await server(d)).toEqual([['Work', 0, 31]]); expect(await running(one)).toBe(false); await takesNew(d, 50); none(d);
});
const QUICK = () => { quickLogBusy = false; _doQuickSave('Quick', 'deep'); };
for (const how of ['online', 'offline']) for (const gap of [0, 2, 5]) test(`a quick save in one tab and a check-in in the other, ${gap} ms apart, ${how}: the check-in is settled and the device goes on`, async ({ context }) => {
  const t = await tabs(context, `tt_qp_${how}_${gap}`, { how }), { d, all: [one, two] } = t;
  await together([[one, QUICK], [two, P.ping]], gap); for (const page of [one, two]) expect(await locked(page)).toBeNull();
  await to(one, 15); if (how === 'online') { await sent(one); expect(await kept(one)).toEqual([]); for (const page of [one, two]) expect((await page.locator('#toast').innerText()).toLowerCase()).not.toContain('another device'); }
  await act(one, P.stop); expect(await running(one)).toBe(false); await finish(t, 20);
  expect(await server(d)).toEqual([['Quick', 0, 10], ['Work', 10, 15]]); expect(await offered(one)).toEqual([]); await expect(review(one)).not.toContainText('another device'); await takesNew(d, 30); none(d);
});
test('the same, on a device that the version before had locked: this version frees it', async ({ context }) => {
  const t = await tabs(context, 'tt_qp_old', { how: 'online', build: BEFORE }), { d, all: [one, two] } = t;
  await together([[one, QUICK], [two, P.ping]]); await expect.poll(() => kept(one), { message: 'the version before is locked' }).toEqual(['ping:conflict']);
  lab.build = null; await finish(t, 15); await act(one, P.stop); await sent(one);
  expect(await server(d)).toEqual([['Quick', 0, 10], ['Work', 10, 15]]); expect(await offered(one)).toEqual([]); await takesNew(d, 30); none(d);
});
test('a Stop that already had the timer from after the other tab\'s check-in, and the screen from before it: it is taken over here', async ({ context }) => {
  const t = await tabs(context, 'tt_over_ping', { at: 31, count: 1 }), { d, all: [one] } = t;
  await act(one, P.stop); const mine = await takeOut(one, 0); await back(d); await act(one, P.ping); await sent(one); const over = await overNew(one, mine);
  expect(over.input.timerBefore.blockStartTime).toBeGreaterThan(over.input.before.blockStartTime); expect(await putBack(one, [over])).toBe(true);
  await finish(t, 40); expect(await server(d)).toEqual([['Work', 0, 31]]); expect(await running(one)).toBe(false); await takesNew(d, 50); none(d);
});

for (const [name, build] of [['the live version', LIVE], ['the version before', 'f76735f4f10c5f5e6d64e41e55a7315d925843af']]) test(`a device that ${name} locked comes free with the right times`, async ({ context }) => {
  const t = await tabs(context, `tt_old_${name.length}`, { build }), { d, all: [one, two] } = t;
  await together([[one, P.stop], [two, P.stop]], 2); await reload(d); expect(await locked(one)).toBe('ordinary-source-unreadable'); await two.close(); t.all.pop();
  lab.build = null; await reload(d); expect(await locked(one)).toBeNull(); expect(await running(one)).toBe(false);
  await finish(t, 60); expect(await exact(d)).toEqual([['Work', 0, 10 * MIN]]); expect(await offered(one)).toEqual([]); await takesNew(d, 70); none(d);
});
test('a tab of the live version beside one of this version: this one goes on, sends both, and nothing is doubled', async ({ context }) => {
  const t = await tabs(context, 'tt_mixed', { second: LIVE }), { d, all: [one, two] } = t;
  await together([[one, P.stop], [two, P.stop]], 2); expect(await locked(one)).toBeNull(); expect(await locked(two), 'the old tab still refuses').toBe('ordinary-source-unreadable');
  await finish(t, 15); expect(await exact(d)).toEqual([['Work', 0, 10 * MIN]]); await takesNew(d, 30); none(d);
});
for (const [name, build] of [['way-back version', WAY_BACK_128], ['integrated release', BEFORE]]) test(`back to the ${name} while such a pair waits: it refuses, loses nothing, and this version frees it`, async ({ context }) => {
  const t = await tabs(context, `tt_wayback_${name.length}`), { d, all: [one, two] } = t;
  await together([[one, P.stop], [two, P.stop]], 2); await two.close(); t.all.pop();
  lab.build = build; await reload(d); expect(await locked(one)).toBe('ordinary-source-unreadable'); expect(await kept(one)).toHaveLength(2);
  lab.build = null; await reload(d); await finish(t, 15); expect(await exact(d)).toEqual([['Work', 0, 10 * MIN]]); await takesNew(d, 30); none(d);
});
for (const how of ['online', 'offline']) test(`the sign that the app is open stops in both tabs, ${how}: no question about a crash`, async ({ context }) => {
  const t = await tabs(context, `tt_beat_${how}`, { how }), { d, all: [one, two] } = t;
  await together([[one, P.stop], [two, P.stop]], 2);
  if (how === 'online') { for (const page of [one, two]) expect(await page.evaluate(() => _heartbeatTicker)).toBeNull(); expect(await one.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('ta3-heartbeat-ts')))).toEqual([]); }
  await finish(t, 200); await expect(one.locator('#recovery-overlay')).toBeHidden(); expect(await exact(d)).toEqual([['Work', 0, 10 * MIN]]); expect(await one.evaluate(() => _heartbeatTicker)).toBeNull(); none(d);
});
