// TASK-127: without a network a 30-minute check-in or the "Timer was running" question never keeps Start and Stop from being taken. Real
// clicks, made-up data, the real database SDK and rules in the emulator. The page's clock is simulated; the connection is cut in two ways:
// `offline` (nothing is reached) and `silent` (the live connection stays, so the app thinks it is online, but no request is ever answered).
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { MIN, T0, WAY_BACK, advance, checkNow, fillTo, serverSince, settle, shortEntries, startHarness, waiting } from './full-storage-support.js';

const LIVE = '6ae42cb27828310fd5518beb29e2c21bcdcd2e4a'; // the released build this one replaces
let lab;
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());
test.afterEach(() => { lab.build = null; });

async function prepare(context, world, who) {
  await lab.prepare(context, world, who);
  const base = new URL(lab.emulator.base).port, held = [];
  // Asked before the harness' own route. `silent`: accepted, never answered. `lost`: the server does it, but its answer never arrives.
  await context.route(url => url.port === base, async route => {
    if (who.silent) { held.push(route); return; }
    if (who.slow && route.request().method() === 'PATCH') { const answer = await route.fetch(); await new Promise(resolve => setTimeout(resolve, who.slow)); await route.fulfill({ response: answer }).catch(() => {}); return; }
    if (who.lost && route.request().method() === 'PATCH') { who.silent = true; await route.fetch(); held.push(route); return; }
    await route.fallback();
  });
  who.free = async () => { who.silent = false; for (const route of held.splice(0)) await route.abort().catch(() => {}); };
  await context.routeWebSocket('**/*', socket => { if (who.offline) socket.close(); else socket.connectToServer(); });
  await context.addInitScript(() => addEventListener('DOMContentLoaded', () => { // counts the check-in sound
    window.__sounds = 0; const real = window.playAlert; window.playAlert = (...args) => { window.__sounds++; return real?.(...args); };
  }));
}
async function device(context, uid, { build = null } = {}) {
  const who = { uid }, world = await lab.world(uid, shortEntries(12)), page = await context.newPage(), errors = [];
  page.on('dialog', dialog => dialog.accept().catch(() => {})); page.on('pageerror', error => errors.push(error.message));
  await prepare(context, world, who);
  lab.build = build;
  await lab.open(page, who); await settle(page);
  return { who, world, page, uid, how: 'online', errors };
}
const reload = async d => { await lab.open(d.page, d.who, { ready: d.how === 'online' }); await settle(d.page); };
async function cut(d, how = 'offline') {
  d.how = how;
  if (how === 'silent') { d.who.silent = true; return; }
  d.who.offline = true;
  await d.page.evaluate(() => firebase.database().goOffline());
  await expect.poll(() => d.page.evaluate(() => _timeAckOnline.online)).toBe(false);
}
async function online(d) { d.how = 'online'; d.who.offline = d.who.lost = false; await d.who.free(); }
/** The connection is back; everything that waited is sent, and nothing stays blocked or asks for a decision. */
async function back(d, notices = []) {
  await online(d); await reload(d); await checkNow(d.page); await settle(d.page);
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  expect(await d.page.evaluate(() => accountingReviewItems().map(item => item.reason || item.kind))).toEqual(notices);
  expect(d.errors).toEqual([]);
}
/** The page is closed for `minutes`, then opened again. */
async function closedFor(d, minutes) { await d.page.goto('about:blank'); await d.page.goto(lab.url + 'style.css'); await advance(d.page, minutes); await reload(d); }
const question = page => page.locator('#recovery-overlay');
const answer = (page, yes) => question(page).locator(`[onclick="handleRecovery(${yes})"]`);
const running = page => page.evaluate(() => shownTimer().running);
const sounds = page => page.evaluate(() => window.__sounds);
const button = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first();
const start = async (page, task) => {
  await button(page, /^Start timer$/).click();
  await page.locator('#hero-task-input').fill(task); await page.locator('#hero-task-input').press('Enter');
  await expect.poll(() => running(page), { timeout: 3_000 }).toBe(true); await settle(page);
};
/** Presses Stop on the screen. It must count at once; only a check-in sent less than 4 seconds ago over a live connection is waited for. */
const stop = async (page, limit = 3_000) => {
  await button(page, /^Stop$/).click();
  await expect.poll(() => running(page), { timeout: limit }).toBe(false); await settle(page);
};
const ticks = page => page.waitForTimeout(2_500); // the page's own one-second ticker runs a few times

for (const how of ['offline', 'silent']) for (const reloads of [false, true]) test(`${how}: a check-in came due, and Stop and the next session are taken with their exact times${reloads ? ', with reloads in between' : ''}`, async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, `due_${how}_${reloads}`), { page } = d, again = async () => { if (reloads) await reload(d); };
  await start(page, 'Session A'); await advance(page, 5); await cut(d, how); await advance(page, 26); await ticks(page);
  await again();
  await stop(page, how === 'silent' ? 7_000 : 3_000); await again(); expect(await running(page)).toBe(false);
  await advance(page, 5); await start(page, 'Session B'); await again(); expect(await running(page)).toBe(true);
  await advance(page, 40); await ticks(page); await stop(page, how === 'silent' ? 7_000 : 3_000); await again(); expect(await running(page)).toBe(false);
  expect((await waiting(page)).page).toEqual([]);
  await advance(page, 20); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 31], ['Session B', 36, 76]]);
});

for (const lost of [false, true]) test(`the connection drops after the check-in was sent${lost ? ' and written, but its answer is lost' : ''}: Stop is taken at its moment and arrives once`, async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, `dropped_${lost}`), { page } = d;
  await start(page, 'Session A');
  await expect.poll(() => waiting(page), { timeout: 30_000 }).toEqual({ stored: [], page: [] }); // the Start is on the server; settle() alone goes on while a slow one is still being sent
  d.who[lost ? 'lost' : 'silent'] = true; await advance(page, 31); await ticks(page);
  expect((await waiting(page)).stored).toEqual(['ping']);
  await cut(d); await advance(page, 4); await stop(page); await reload(d); expect(await running(page)).toBe(false);
  await advance(page, 5); await start(page, 'Session B'); await advance(page, 10); await stop(page);
  await advance(page, 20); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 35], ['Session B', 40, 50]]);
});

test('the check-in sounds once when it is due and once per interval after that, also when the connection returns', async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'sound'), { page } = d;
  await start(page, 'Session A'); await cut(d); await advance(page, 29); await ticks(page); expect(await sounds(page)).toBe(0);
  await advance(page, 2); await page.waitForTimeout(3_500); expect(await sounds(page)).toBe(1);
  await advance(page, 10); await ticks(page); expect(await sounds(page)).toBe(1);
  await advance(page, 20); await ticks(page); expect(await sounds(page)).toBe(2);
  expect(await waiting(page)).toEqual({ stored: [], page: [] });
  await online(d); await page.evaluate(() => firebase.database().goOnline());
  await expect.poll(() => page.evaluate(() => (Date.now() - timerStartedAt) / 60_000), { timeout: 15_000 }).toBe(0); // the check-in is made now
  await settle(page); await ticks(page); expect(await sounds(page)).toBe(2);
  await advance(page, 31); await ticks(page); await settle(page); expect(await sounds(page)).toBe(3); // online as always
  await stop(page); await settle(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 92]]);
});

test('silent: a check-in that is not answered sounds once per interval too', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'sound_silent'), { page } = d;
  await start(page, 'Session A'); await cut(d, 'silent'); await advance(page, 31); await page.waitForTimeout(4_500); expect(await sounds(page)).toBe(1);
  await cut(d); await page.waitForTimeout(3_500); expect(await sounds(page)).toBe(1);
  await advance(page, 30); await ticks(page); expect(await sounds(page)).toBe(2);
  await advance(page, 1); await stop(page); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 62]]);
});

for (const how of ['offline', 'silent']) for (const first of [true, false]) test(`${how}: "Timer was running", ${first ? '"Yes"' : '"No"'} pressed twice and then the other button: it closes, and Start and Stop go on`, async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, `asked_${how}_${first}`), { page } = d;
  await start(page, 'Session A'); await advance(page, 25);
  await page.goto('about:blank'); await page.goto(lab.url + 'style.css'); await advance(page, 20);
  d.how = how; d.who[how] = true; await reload(d); await expect(question(page)).toBeVisible();
  await page.evaluate(first => { const press = yes => document.querySelector(`#recovery-overlay [onclick="handleRecovery(${yes})"]`).click(); press(first); press(first); press(!first); }, first);
  await expect(question(page)).toBeHidden({ timeout: 2_000 }); await settle(page);
  expect(await running(page)).toBe(!first);
  await reload(d); await expect(question(page)).toBeHidden();
  await advance(page, 5);
  if (!first) { await ticks(page); await stop(page, how === 'silent' ? 7_000 : 3_000); }
  await advance(page, 5); await start(page, 'Session B'); await advance(page, 10); await stop(page);
  await advance(page, 20); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, first ? 25 : 50], ['Session B', 55, 65]]);
});

test('silent: after "No" the work goes on being noted, so a second close does not ask about the first one', async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'asked_again'), { page } = d;
  await start(page, 'Session A'); await advance(page, 10);
  await page.goto('about:blank'); await page.goto(lab.url + 'style.css'); await advance(page, 10);
  d.how = 'silent'; d.who.silent = true; await reload(d); await answer(page, false).click(); await expect(question(page)).toBeHidden();
  await advance(page, 5); await closedFor(d, 15); await expect(question(page)).toBeVisible(); // worked until 25, closed until 40
  await answer(page, true).click(); await expect(question(page)).toBeHidden(); await settle(page); expect(await running(page)).toBe(false);
  await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 25]]);
});

test('a device the released version left stuck by a check-in is free at once, still offline', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'stuck_ping', { build: LIVE }), { page } = d;
  await page.evaluate(() => { _startTimer('Session A'); }); await settle(page); await cut(d); await advance(page, 31); await ticks(page); await settle(page);
  expect((await waiting(page)).stored).toEqual(['ping']);
  await page.evaluate(() => { stopAndLog(); }); await page.waitForTimeout(6_000); expect((await waiting(page)).stored).toEqual(['ping']); // refused, as reported
  lab.build = null; await reload(d); await advance(page, 4); await stop(page);
  await advance(page, 5); await start(page, 'Session B'); await advance(page, 10); await stop(page); await reload(d);
  await advance(page, 20); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 35], ['Session B', 40, 50]]);
});

for (const answers of [[true], [false], [true, false], [false, true]]) for (const when of ['offline', 'online']) test(`answers the released version kept offline (${answers.map(yes => yes ? 'Yes' : 'No').join(', then ')}) block nothing ${when === 'online' ? 'when it was online again before the update' : 'in the new version'}`, async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, `stuck_${answers.join('_')}_${when}`, { build: LIVE }), { page } = d;
  await page.evaluate(() => { _startTimer('Session A'); }); await settle(page); await advance(page, 25);
  await page.goto('about:blank'); await page.goto(lab.url + 'style.css'); await advance(page, 20);
  d.how = 'offline'; d.who.offline = true; await reload(d);
  for (const yes of answers) { await answer(page, yes).click(); await settle(page); }
  await expect(question(page)).toBeVisible(); // the reported fault
  if (when === 'online') { await online(d); await reload(d); await page.waitForTimeout(1_500); await settle(page); }
  lab.build = null; await reload(d);
  const stopped = answers.includes(true);
  if (when === 'offline') { await expect(question(page)).toBeHidden(); expect(await running(page)).toBe(!stopped); }
  await advance(page, 5);
  if (await running(page)) await stop(page);
  await advance(page, 5); await start(page, 'Session B'); await advance(page, 10); await stop(page); await reload(d);
  const twice = answers.join() === 'true,false';
  await advance(page, 20); await back(d, twice ? ['answered-before'] : []);
  if (twice) await expect(page.locator('#accounting-review')).toContainText('Your first answer counts: the session ended when the app was closed.');
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, stopped ? 25 : 50], ['Session B', 55, 65]]);
});

/** The same account on a PC that is online. */
async function pc(browser, d) {
  const context = await browser.newContext({ timezoneId: 'America/Phoenix', serviceWorkers: 'block' }), page = await context.newPage(), who = { uid: d.uid };
  await prepare(context, d.world, who);
  await context.addInitScript(() => { if (location.protocol === 'http:' && !localStorage.getItem('__pc')) { localStorage.setItem('__pc', '1'); localStorage.setItem('ta3-device-id', 'proof-pc'); } });
  await lab.open(page, who); await settle(page);
  return { context, page, who };
}
for (const [kept, build, pcStop] of [['nothing', null, 60], ['a check-in', null, 60], ['a check-in', null, 20], ['the answer Yes of the released version', LIVE, 60], ['the answer Yes of the released version', LIVE, 10], ['the answer No of the released version', LIVE, 60]]) test(`offline with ${kept} kept, while another device takes the session over and stops it at ${pcStop}: no time twice, none lost unseen, nothing blocked`, async ({ context, browser }) => {
  test.setTimeout(150_000);
  const d = await device(context, `taken_${kept.replace(/\W/g, '')}_${pcStop}`, { build }), { page } = d;
  await page.evaluate(() => { _startTimer('Session A'); }); await settle(page);
  if (kept === 'a check-in') { d.who.silent = true; await advance(page, 31); await ticks(page); expect((await waiting(page)).stored).toEqual(['ping']); }
  await cut(d); if (kept === 'nothing') { await advance(page, 31); await ticks(page); }
  if (build) {
    await advance(page, 25); await closedFor(d, 20); await expect(question(page)).toBeVisible();
    await answer(page, kept.includes('Yes')).click(); await settle(page); expect((await waiting(page)).stored).toEqual(['recovery']);
    lab.build = null; await reload(d); if (!kept.includes('Yes')) { await advance(page, 5); await stop(page); }
  } else { await advance(page, 4); await stop(page); }
  const other = await pc(browser, d);
  await advance(other.page, pcStop - 5); await expect.poll(() => running(other.page), { timeout: 15_000 }).toBe(true); // the PC has loaded the session
  await other.page.evaluate(() => { takeOverActiveTimer(); }); await settle(other.page);
  await expect.poll(async () => (await d.world.read(`rooms/uid_${d.uid}/timer`)).ownerDeviceId, { timeout: 15_000 }).toBe('proof-pc');
  await advance(other.page, 5); await other.page.evaluate(() => { stopAndLog(); }); await settle(other.page);
  await advance(page, 30); await online(d); await reload(d); await checkNow(page); await settle(page);
  const items = await page.evaluate(() => accountingReviewItems().map(item => [item.label, item.kind, item.reason || item.why, item.gaps.map(gap => gap.map(at => at))]));
  console.log('TAKEN', kept, pcStop, JSON.stringify(items.map(([a, b, c, gaps]) => [a, b, c, gaps.map(gap => gap.map(at => (at - T0) / MIN))])));
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, pcStop]]);
  const mine = kept.includes('Yes') ? 25 : kept.includes('No') ? 50 : 35;
  expect(items.some(item => item[3].some(([from, to]) => (from - T0) / MIN === pcStop && (to - T0) / MIN === mine))).toBe(mine > pcStop); // offered as "Log this time"
  const from = await page.evaluate(() => Date.now()); await start(page, 'Session B'); await advance(page, 10); await stop(page); await settle(page);
  expect((await serverSince(d.world, d.uid)).at(-1)).toEqual(['Session B', (from - T0) / MIN, (from - T0) / MIN + 10]);
  await other.context.close();
});

test('a device that only follows makes no check-in offline', async ({ context, browser }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'follows'), { page } = d; await start(page, 'Session A');
  const other = await pc(browser, d); expect(await other.page.evaluate(() => running && timerOwnerDeviceId !== syncedDeviceId)).toBe(true);
  await cut(other); await advance(other.page, 31); await ticks(other.page);
  expect(await waiting(other.page)).toEqual({ stored: [], page: [] }); expect(await sounds(other.page)).toBe(0); await other.context.close();
});

test('another account signs in while a check-in and a Stop wait: it sees and sends nothing of them', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'mine'), { page } = d;
  await d.world.seed('rooms/uid_theirs', { settings: { timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, updatedAt: T0 - 86_400_000 },
    timer: { ownerRoom: 'uid_theirs', running: false, stopped: true, intervalSecs: 1800, updatedAt: T0 - 60 * MIN } });
  await start(page, 'Session A'); d.who.silent = true; await advance(page, 31); await ticks(page); await cut(d); await stop(page);
  const theirs = { uid: 'theirs' }, second = await context.newPage(); second.on('dialog', dialog => dialog.accept().catch(() => {}));
  await page.goto('about:blank'); await d.who.free(); d.who.offline = false;
  await context.unrouteAll({ behavior: 'ignoreErrors' }); await prepare(context, d.world, theirs);
  await lab.open(second, theirs); await settle(second);
  expect(await waiting(second)).toEqual({ stored: [], page: [] }); expect(await running(second)).toBe(false);
  expect(await serverSince(d.world, 'theirs')).toEqual([]); await second.close();
  await context.unrouteAll({ behavior: 'ignoreErrors' }); await prepare(context, d.world, d.who); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 31]]); expect(await serverSince(d.world, 'theirs')).toEqual([]);
});

test('a full device that is offline too: a check-in came due, and Stop is taken', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'full'), { page } = d;
  await start(page, 'Session A'); await cut(d); await fillTo(page, 30_000); await advance(page, 31); await page.waitForTimeout(3_500);
  expect(await sounds(page)).toBe(1); await stop(page); await reload(d); expect(await running(page)).toBe(false);
  await page.evaluate(() => localStorage.removeItem('zz-filler')); await advance(page, 20); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 31]]);
});

test('live PC time does not keep the Stop from being taken offline either', async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'pctime'), { page } = d;
  await start(page, 'PC time'); await cut(d); await advance(page, 10);
  await page.evaluate(() => autoLogBlock('PC Time', 'shallow', taskStartTime, Date.now())); // what its one-minute ticker does
  expect(await waiting(page)).toEqual({ stored: [], page: [] });
  await advance(page, 5); await stop(page); await back(d);
  expect((await serverSince(d.world, d.uid)).map(entry => entry.slice(1))).toEqual([[0, 15]]);
});

for (const how of ['offline', 'online']) test(`going back to the way-back build, opened ${how}, while a check-in, a Stop and the next session wait: it goes on there, and forward again`, async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, `wayback_${how}`), { page } = d;
  await start(page, 'Session A'); d.who.silent = true; await advance(page, 31); await ticks(page); await cut(d); await stop(page);
  await advance(page, 5); await start(page, 'Session B'); await advance(page, 10); await stop(page); expect((await waiting(page)).stored).toEqual(['ping', 'stop-and-log', 'start-timer', 'stop-and-log']);
  const there = () => page.evaluate(() => { const view = ordinaryProvisionalState() || accountingWaitingBefore(); return view ? view.frame.running && !view.conflict : running; });
  lab.build = WAY_BACK; if (how === 'online') { await online(d); await reload(d); await checkNow(page); } else await reload(d);
  await advance(page, 4); await page.evaluate(() => { _startTimer('Session C'); }); await expect.poll(there, { timeout: 7_000 }).toBe(true); await settle(page);
  await advance(page, 6); await page.evaluate(() => { stopAndLog(); }); await expect.poll(there, { timeout: 7_000 }).toBe(false); await settle(page);
  if (how === 'online') expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 31], ['Session B', 36, 46], ['Session C', 50, 56]]);
  lab.build = null; await advance(page, 4); await reload(d); await start(page, 'Session D'); await advance(page, 5); await stop(page); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 31], ['Session B', 36, 46], ['Session C', 50, 56], ['Session D', 60, 65]]);
});

test('going back to the released version while a check-in, a Stop and the next session wait loses nothing', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'rollback'), { page } = d;
  await start(page, 'Session A'); d.who.silent = true; await advance(page, 31); await ticks(page); await cut(d); await stop(page);
  await advance(page, 5); await start(page, 'Session B'); await advance(page, 10); await stop(page);
  const kept = (await waiting(page)).stored; expect(kept).toEqual(['ping', 'stop-and-log', 'start-timer', 'stop-and-log']);
  lab.build = LIVE; await reload(d); expect((await waiting(page)).stored).toEqual(kept);
  await online(d); await lab.open(page, d.who, { ready: false }); await page.waitForTimeout(3_000); await settle(page);
  expect((await waiting(page)).stored).toEqual(kept.slice(1)); // it sends the check-in, then stops at the press behind it, as documented
  lab.build = null; await advance(page, 30); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 31], ['Session B', 36, 46]]);
});

// ── Pressed in the moment after a check-in was sent, and then the page goes away (review of round 1, M2) ──
const live = async (page, task) => { await start(page, task); await expect.poll(async () => (await waiting(page)).stored, { timeout: 15_000 }).toEqual([]); };
/** Presses without waiting for what the press does. */
const press = (page, action, arg) => page.evaluate(([source, arg]) => { (0, eval)(`(${source})`)(arg); }, [String(action), arg]);
/** The phone is locked, or another app comes to the front: the page hears that it is hidden, and its clock goes on without it. */
const lock = page => page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  document.dispatchEvent(new Event('visibilitychange')); });
const unlock = page => page.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
/** Session A runs since minute 0 and its check-in is sent now, at minute 31; nobody answers yet. */
async function justSent(d, sent = { silent: true }) {
  await live(d.page, 'Session A'); Object.assign(d.who, sent); await advance(d.page, 31);
  await expect.poll(async () => (await waiting(d.page)).stored, { timeout: 5_000 }).toEqual(['ping']);
}
/** `minutes` pass while the page is closed, or while the phone is locked. */
async function away(d, how, minutes) {
  if (how === 'closed') { await d.page.waitForTimeout(500); await closedFor(d, minutes); return; }
  await d.page.waitForTimeout(500); await lock(d.page); await advance(d.page, minutes); await d.page.waitForTimeout(5_500); await unlock(d.page); await settle(d.page);
}
for (const how of ['closed', 'locked']) {
  test(`silent: Stop is pressed right after the check-in was sent and the page is ${how} at once: it counts, with its own time`, async ({ context }) => {
    test.setTimeout(120_000);
    const d = await device(context, `gone_${how}`), { page } = d; await justSent(d);
    await button(page, /^Stop$/).click(); await away(d, how, 1);
    expect(await running(page)).toBe(false); await expect(question(page)).toBeHidden(); expect((await waiting(page)).stored).toEqual(['ping', 'stop-and-log']);
    await advance(page, 5); await start(page, 'Session B'); await advance(page, 10); await stop(page); await advance(page, 5); await back(d);
    expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 31], ['Session B', 37, 47]]);
  });
  test(`silent: a new Start right after "Yes", and the page is ${how} at once: it counts, with its own time`, async ({ context }) => {
    test.setTimeout(120_000);
    const d = await device(context, `yes_${how}`), { page } = d; await live(page, 'Session A'); await advance(page, 10); await closedFor(d, 10);
    d.who.silent = true; d.how = 'silent'; await answer(page, true).click(); await expect(question(page)).toBeHidden();
    await press(page, () => { _startTimer('Session B'); }); await away(d, how, 1);
    expect(await page.evaluate(() => [shownTimer().running, shownTimer().task])).toEqual([true, 'Session B']); expect((await waiting(page)).stored).toEqual(['recovery', 'start-timer']);
    await advance(page, 9); await stop(page); await advance(page, 5); await back(d);
    expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 10], ['Session B', 20, 30]]);
  });
  test(`the answer to the check-in comes after all, after the page was ${how}: Stop is there once`, async ({ context }) => {
    test.setTimeout(120_000);
    const d = await device(context, `late_${how}`), { page } = d; await justSent(d, { slow: 2_500 });
    await button(page, /^Stop$/).click(); await away(d, how, 1);
    expect(await running(page)).toBe(false); d.who.slow = 0; await advance(page, 5); await back(d);
    expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 31]]);
  });
}
test('silent: Stop is pressed twice right after the check-in was sent and the page is closed: it counts once', async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'gone_twice'), { page } = d; await justSent(d);
  await press(page, () => { stopAndLog(); }); await press(page, () => { stopAndLog(); }); await away(d, 'closed', 1);
  expect(await running(page)).toBe(false); expect((await waiting(page)).stored).toEqual(['ping', 'stop-and-log']); await advance(page, 5); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 31]]);
});
test('silent: the end chosen for a session of more than 4 hours, right after a check-in was sent, is kept when the page is closed at once', async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'gone_long'), { page } = d; await live(page, 'Session A'); await advance(page, 250); await settle(page);
  await expect.poll(async () => (await waiting(page)).stored, { timeout: 10_000 }).toEqual([]);
  await press(page, () => { stopAndLog(); }); const dialog = page.locator('.long-timer-dialog'); await expect(dialog).toBeVisible();
  d.who.silent = true; await advance(page, 31); await expect.poll(async () => (await waiting(page)).stored, { timeout: 5_000 }).toEqual(['ping']);
  await page.evaluate(() => { [...document.querySelectorAll('.long-timer-dialog button')].find(item => /It is right as it is/.test(item.textContent)).click(); });
  await away(d, 'closed', 1); expect(await running(page)).toBe(false); await advance(page, 5); await back(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 250]]);
});

test('Focus, a break and Away make no check-in and no check-in sound, and nothing waits after them', async ({ context }) => {
  test.setTimeout(180_000);
  const d = await device(context, 'quiet'), { page } = d; await live(page, 'Session A');
  for (const [begin, end] of [[() => { startAway('Lunch'); }, () => { toggleAway(); }], [() => { startBreak(90); }, () => { endBreak(); }],
    [() => { enterFocusMode({ task: 'Deep reading', workMinutes: 90, autoStart: true }); }, () => { confirmExitFocus(); }]]) {
    if (!await running(page)) await live(page, 'Session B');
    await press(page, begin); await settle(page); await expect.poll(async () => (await waiting(page)).stored, { timeout: 15_000 }).toEqual([]);
    const before = await sounds(page); await cut(d); await advance(page, 65); await ticks(page); expect(await sounds(page)).toBe(before);
    expect(await waiting(page)).toEqual({ stored: [], page: [] });
    await online(d); await page.evaluate(() => firebase.database().goOnline()); await expect.poll(() => page.evaluate(() => accountingOnline()), { timeout: 30_000 }).toBe(true); await settle(page);
    await press(page, end); await settle(page); await expect.poll(async () => (await waiting(page)).stored, { timeout: 15_000 }).toEqual([]);
  }
});

// The record can be read at any moment, also when the screen is drawn between two steps of a send (review of round 1, M1; TASK-120's 120-13).
for (const next of [false, true]) test(`silent: a check-in and Stop${next ? ' and the next session' : ''} are kept, and another device had stopped the same session at 20: the phone never locks`, async ({ context, browser }) => {
  test.setTimeout(150_000);
  const d = await device(context, `lock_${next}`), { page } = d; await live(page, 'Session A'); await cut(d, 'silent');
  await advance(page, 34); await ticks(page); expect((await waiting(page)).stored).toEqual(['ping']); await page.waitForTimeout(2_000); await advance(page, 1); await stop(page);
  if (next) { await advance(page, 4); await start(page, 'Session B'); await advance(page, 10); await stop(page); }
  const other = await pc(browser, d); await advance(other.page, 18); await expect.poll(() => running(other.page), { timeout: 15_000 }).toBe(true);
  await other.page.evaluate(() => { takeOverActiveTimer(); }); await settle(other.page); await advance(other.page, 2); await other.page.evaluate(() => { stopAndLog(); }); await settle(other.page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session A', 0, 20]]); await other.context.close();
  await context.addInitScript(() => { // after every change of the record: can it be read, and is it drawn?
    window.__unread = []; let asked = false; const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) { real.call(this, key, value); if (!/accounting/.test(key) || asked) return; asked = true;
      queueMicrotask(() => { asked = false; try { renderOrdinaryProvisional(); ordinaryProvisionalState(); } catch (error) { if (!/before initialization|not defined/.test(error.message)) window.__unread.push(error.message); } }); };
  });
  const free = async () => expect(await page.evaluate(() => window._accountingLegacyLoadError || window.__unread[0] || null)).toBeNull();
  await advance(page, 20); await online(d); await reload(d); await free(); await checkNow(page); await free();
  const offered = await page.evaluate(T0 => accountingReviewItems().filter(item => item.loggable).map(item => [item.label, item.activity, ...item.gaps.map(gap => gap.map(at => (at - T0) / 60_000))]), T0);
  console.log('LOCK', next, JSON.stringify(offered));
  const from = await page.evaluate(T0 => (Date.now() - T0) / 60_000, T0);
  await start(page, 'Session C'); await reload(d); await free(); await checkNow(page); await free(); expect(await running(page)).toBe(true);
  await advance(page, 5); await stop(page); await settle(page); await free(); await reload(d); await free();
  expect((await serverSince(d.world, d.uid)).filter(entry => entry[0] !== 'Session B')).toEqual([['Session A', 0, 20], ['Session C', from, from + 5]]);
  expect(offered.filter(item => item[1] === 'Session A' || item[1] === null)).toEqual([['Stop', 'Session A', [20, 35]]]); expect(d.errors).toEqual([]);
});
