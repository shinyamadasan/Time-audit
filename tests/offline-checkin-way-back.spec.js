// The way back from TASK-127 (DECISIONS #84). That version takes a Start or Stop behind a check-in, or behind an answer to "Timer was running",
// that still waits on the device. This build must read such data written by the real code of that version, take every press on top of it,
// send everything once with exact times, and be readable again when the newer version is back. Real presses, the real database SDK and rules.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { MIN, T0, advance, checkNow, serverSince, settle, shortEntries, startHarness, waiting } from './full-storage-support.js';

const NEWER = '1672872f8584e47f0a4b819cffeda2ab8ce620c6'; // the app files of TASK-127 with TASK-120
let lab;
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());
test.afterEach(() => { lab.build = null; });

const act = async (page, action, arg) => { const result = await page.evaluate(action, arg); await settle(page); return result; };
async function prepare(context, world, who) {
  await lab.prepare(context, world, who); const base = new URL(lab.emulator.base).port, held = [];
  await context.route(url => url.port === base, route => { if (who.silent) { held.push(route); return; } return route.fallback(); }); // accepted, never answered
  who.free = async () => { who.silent = false; for (const route of held.splice(0)) await route.abort().catch(() => {}); };
  await context.routeWebSocket('**/*', socket => { if (who.offline) socket.close(); else socket.connectToServer(); });
}
async function device(context, uid, build = NEWER) {
  const who = { uid }, world = await lab.world(uid, shortEntries(12)), page = await context.newPage(), errors = [];
  page.on('dialog', dialog => dialog.accept().catch(() => {})); page.on('pageerror', error => errors.push(error.message));
  await prepare(context, world, who); lab.build = build; await lab.open(page, who); await settle(page);
  return { who, world, page, uid, how: 'online', errors };
}
const open = async (d, build = lab.build) => { lab.build = build; await lab.open(d.page, d.who, { ready: d.how === 'online' }); await settle(d.page); };
/** `silent`: the live connection stays, no request is answered. `offline`: nothing is reached. */
async function cut(d, how) {
  d.how = how; if (how === 'silent') { d.who.silent = true; return; }
  await d.who.free(); d.who.offline = true; await d.page.evaluate(() => firebase.database().goOffline()); await expect.poll(() => d.page.evaluate(() => _timeAckOnline.online)).toBe(false);
}
const back = async (d, build = lab.build) => { d.how = 'online'; d.who.offline = false; await d.who.free(); await open(d, build); await checkNow(d.page); };
const pending = page => page.evaluate(() => accountingHasPending());
const kept = async page => (await waiting(page)).stored;
const question = page => page.locator('#recovery-overlay'), answer = (page, yes) => question(page).locator(`[onclick="handleRecovery(${yes})"]`);
const free = async page => expect(await page.evaluate(() => { let thrown = null; try { ordinaryProvisionalState(); } catch (error) { thrown = error.message; } return window._accountingLegacyLoadError || thrown; })).toBeNull();
const runs = page => page.evaluate(() => { const view = ordinaryProvisionalState() || accountingWaitingBefore(); return view ? view.frame.running && !view.conflict ? view.frame.currentTask : null : running ? currentTask : null; });
/** One press that must be taken, at once unless a check-in was sent a moment ago. */
async function pressed(d, action, arg, now) { await d.page.evaluate(action, arg); await expect.poll(() => runs(d.page), { timeout: 7_000 }).toBe(now); await settle(d.page); await free(d.page); expect((await waiting(d.page)).page).toEqual([]); }
const begin = (d, task) => pressed(d, task => { _startTimer(task); }, task, task), end = d => pressed(d, () => { stopAndLog(); }, null, null);
const ticks = page => page.waitForTimeout(2_500);
const closed = async (d, minutes, build = lab.build) => { await d.page.goto('about:blank'); await d.page.goto(lab.url + 'style.css'); await advance(d.page, minutes); await open(d, build); };
const minute = page => page.evaluate(T0 => (Date.now() - T0) / 60_000, T0);
const online = async d => { await expect.poll(() => pending(d.page), { timeout: 20_000 }).toBe(false); };

// What the newer version left on the device. `logged`: what of it the server must have in the end, `now`: what runs.
const KINDS = {
  'a check-in and a Stop': { async write(d) { await cut(d, 'silent'); await advance(d.page, 31); await ticks(d.page); await end(d); }, waits: ['ping', 'stop-and-log'], now: null, logged: [['Session A', 0, 31]] },
  'a check-in, a Stop and the next session': { async write(d) { await KINDS['a check-in and a Stop'].write(d); await advance(d.page, 4); await begin(d, 'Session B'); await advance(d.page, 10); await end(d); },
    waits: ['ping', 'stop-and-log', 'start-timer', 'stop-and-log'], now: null, logged: [['Session A', 0, 31], ['Session B', 35, 45]] },
  'a check-in, a Stop and a running session': { async write(d) { await KINDS['a check-in and a Stop'].write(d); await advance(d.page, 4); await begin(d, 'Session B'); await advance(d.page, 10); await ticks(d.page); }, // the page notes once a second that it is open
    waits: ['ping', 'stop-and-log', 'start-timer'], now: 'Session B', logged: [['Session A', 0, 31]] },
  '"Yes" and the next session': { async write(d) { await asked(d, true); await advance(d.page, 4); await begin(d, 'Session B'); await advance(d.page, 10); await end(d); }, waits: ['recovery', 'start-timer', 'stop-and-log'], now: null, logged: [['Session A', 0, 25], ['Session B', 35, 45]] },
  '"No", a Stop and the next session': { async write(d) { await asked(d, false); await end(d); await advance(d.page, 4); await begin(d, 'Session B'); await advance(d.page, 10); await end(d); }, waits: ['recovery', 'stop-and-log', 'start-timer', 'stop-and-log'], now: null, logged: [['Session A', 0, 31], ['Session B', 35, 45]] },
};
/** Closed at minute 25, opened at 31 on a silent network, and "Timer was running" is answered. */
async function asked(d, yes) { await advance(d.page, 25); d.how = 'silent'; await d.page.goto('about:blank'); d.who.silent = true; await d.page.goto(lab.url + 'style.css'); await advance(d.page, 6); await open(d); await answer(d.page, yes).click(); await expect(question(d.page)).toBeHidden(); await ticks(d.page); }

for (const [name, kind] of Object.entries(KINDS)) for (const how of ['offline', 'silent', 'online']) test(`${name} wait from TASK-127, and this build is opened ${how}: it takes every press, all times are exact, also after going forward again`, async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, `kind_${Object.keys(KINDS).indexOf(name)}_${how}`), { page } = d; await begin(d, 'Session A'); await online(d); await kind.write(d);
  const noCheck = list => list.filter(item => item !== 'ping' || !name.includes('"No"')).sort(); // after "No" the check-in is due at once, and may wait too
  expect(noCheck(await kept(page))).toEqual(noCheck(kind.waits));
  if (how === 'online') await back(d, null); else { if (how === 'offline') await cut(d, how); await open(d, null); }
  await free(page); await expect(question(page)).toBeHidden(); expect(await runs(page)).toBe(kind.now); const more = [];
  if (kind.now) { await end(d); more.push([kind.now, 35, 45]); }
  await advance(page, 3); more.push(['Session C', await minute(page), await minute(page) + 7]); await begin(d, 'Session C'); await open(d); expect(await runs(page)).toBe('Session C'); await advance(page, 7); await end(d);
  // Half of the kinds go forward with what still waits, the others only when everything was sent from here.
  if (Object.keys(KINDS).indexOf(name) % 2) { await back(d, null); await online(d); expect(await serverSince(d.world, d.uid)).toEqual([...kind.logged, ...more]); await advance(page, 3); more.push(['Session D', await minute(page), await minute(page) + 5]); await begin(d, 'Session D'); await advance(page, 5); await end(d); }
  await open(d, NEWER); await free(page); await advance(page, 3); more.push(['Session E', await minute(page), await minute(page) + 6]); await begin(d, 'Session E'); await advance(page, 6); await end(d);
  await back(d); await free(page); await online(d); expect(await page.evaluate(() => accountingReviewItems().length)).toBe(0);
  expect(await serverSince(d.world, d.uid)).toEqual([...kind.logged, ...more]); expect(d.errors).toEqual([]);
});

/** Another device of the same account stops Session A at `minute` with this build. */
async function peer(browser, d, minute) {
  const other = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' }), who = { uid: d.uid }; await prepare(other, d.world, who);
  await other.addInitScript(at => { if (location.protocol === 'http:' && localStorage.getItem('ta3-device-id') === 'proof-device') { localStorage.setItem('ta3-device-id', 'second-device'); localStorage.setItem('__now', String(at)); } }, T0 + (minute - 2) * MIN);
  const page = await other.newPage(), build = lab.build; page.on('dialog', dialog => dialog.accept().catch(() => {})); lab.build = null; await lab.open(page, who); await settle(page); lab.build = build;
  await expect.poll(() => runs(page)).toBe('Session A'); await act(page, () => { takeOverActiveTimer(); }); await advance(page, 2); await act(page, () => { stopAndLog(); }); await other.close();
}
for (const name of ['a check-in, a Stop and the next session', '"Yes" and the next session', '"No", a Stop and the next session']) test(`${name} wait from TASK-127, and another device had stopped the same session at 20: nothing locks, no minute twice, the rest is offered, and work goes on`, async ({ context, browser }) => {
  test.setTimeout(150_000);
  const d = await device(context, `over_${name.length}`), { page } = d; await begin(d, 'Session A'); await online(d); await KINDS[name].write(d); await peer(browser, d, 20);
  await context.addInitScript(() => { const real = Storage.prototype.setItem; let asked = false; // the screen is drawn in the middle of every write
    Storage.prototype.setItem = function (key, value) { real.call(this, key, value); if (/accounting/.test(key) && !asked) { asked = true; queueMicrotask(() => { asked = false; try { renderOrdinaryProvisional(); } catch { /* not loaded yet */ } }); } }; });
  await advance(page, 10); await back(d, null); await free(page); await online(d);
  const list = () => page.evaluate(T0 => accountingReviewItems().filter(item => item.loggable).flatMap(item => item.gaps.map(gap => [item.activity, ...gap.map(at => (at - T0) / 60_000)])), T0);
  const from = await minute(page); await begin(d, 'Session C'); await open(d); expect(await runs(page)).toBe('Session C'); await advance(page, 5); await end(d); await online(d);
  const server = await serverSince(d.world, d.uid), offered = await list(), last = name.includes('Yes') ? 25 : 31; console.log('OVER', name, JSON.stringify([server, offered]));
  const there = [...server, ...offered];
  expect(server[0]).toEqual(['Session A', 0, 20]); expect(server.at(-1)).toEqual(['Session C', from, from + 5]); expect(server.filter(entry => entry[0] === 'Session A')).toHaveLength(1);
  expect(offered.some(item => item[1] === 20 && item[2] === last)).toBe(true); expect(there.filter(item => item[0] === 'Session B')).toEqual([['Session B', 35, 45]]);
  await back(d, NEWER); await free(page); await online(d); expect(await serverSince(d.world, d.uid)).toEqual(server); expect(d.errors).toEqual([]);
});

test('an end of Away, a session, a check-in in it and its Stop wait from the newer version: this build goes on with all of it', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'mixed'), { page } = d; await begin(d, 'Session A'); await advance(page, 10); await act(page, () => { startAway('Lunch'); }); await online(d); await cut(d, 'silent');
  await advance(page, 10); await act(page, () => { toggleAway(); }); await advance(page, 5); await begin(d, 'Session B'); await advance(page, 31); await ticks(page); await end(d); console.log('MIXED', JSON.stringify(await kept(page)));
  await cut(d, 'offline'); await open(d, null); await free(page); await advance(page, 4); await begin(d, 'Session C'); await advance(page, 6); await end(d); await back(d); await online(d);
  const all = [['Session A', 0, 10], ['Lunch', 10, 20], ['Session B', 25, 56], ['Session C', 60, 66]]; expect(await serverSince(d.world, d.uid)).toEqual(all);
  await back(d, NEWER); expect(await serverSince(d.world, d.uid)).toEqual(all); expect(await page.evaluate(() => accountingReviewItems().length)).toBe(0); expect(d.errors).toEqual([]);
});

// The check-ins and answers this build makes itself: a press behind them counts too, also when the page is closed right after it.
for (const how of ['offline', 'silent']) test(`${how}: a check-in this build makes itself, then Stop, the next session, and forward to the newer version`, async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, `own_${how}`, null), { page } = d; await begin(d, 'Session A'); await online(d); await cut(d, how); await advance(page, 31); await ticks(page);
  await page.evaluate(() => { stopAndLog(); }); await page.waitForTimeout(500); await closed(d, 1); expect(await runs(page)).toBe(null); await expect(question(page)).toBeHidden();
  await advance(page, 4); await begin(d, 'Session B'); await advance(page, 10); await end(d);
  await open(d, NEWER); await free(page); await back(d); await online(d); expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 31], ['Session B', 36, 46]]); expect(d.errors).toEqual([]);
});
for (const yes of [true, false]) test(`offline: "Timer was running" is answered ${yes ? '"Yes"' : '"No"'} on this build: it closes, and work goes on`, async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, `ask_${yes}`, null), { page } = d; await begin(d, 'Session A'); await online(d); await advance(page, 20); d.how = 'offline'; d.who.offline = true; await closed(d, 5);
  await answer(page, yes).click(); await expect(question(page)).toBeHidden(); await settle(page); await advance(page, 5); if (!yes) await end(d);
  await begin(d, 'Session B'); await advance(page, 10); await end(d); await back(d); await online(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, yes ? 20 : 30], ['Session B', 30, 40]]); expect(d.errors).toEqual([]);
});
