// TASK-103: a forgotten ordinary timer asks before it saves.
//
// The owner's "Work" timer stood at 116 h 25 min after a tab was left open for almost five days, and Stop saved it as one
// entry. Past LONG_TIMER_LIMIT_MS (4 h) of unlogged time the app asks for the real end before anything is saved, on every
// path; checks in once per limit; and never writes a block over the limit with nobody present.
//
// Integrated production coordinator, real Firebase SDK and the loopback-only RTDB emulator; synthetic accounts; fixed
// midday clock. T103_RUNTIME_REF=<sha> serves that commit's runtime instead (see TEST_REPORT.md for 1f325a1).
// T103_SHOTS=<folder> also writes the screenshots.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';
import { computeClosure } from '../scripts/runtime-mirror.mjs';
import { holdEvaluates } from './accounting-retained-action.js';

holdEvaluates(test);
test.setTimeout(process.env.T103_RUNTIME_REF ? 25000 : 120000); // a build without the prompt fails while waiting for it
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = readFileSync(path.join(root, 'firebase.rules.json'), 'utf8');
const allowed = new Set([...computeClosure({ rootDir: root }).files, 'sw.js']);
const MIN = 60000, HOUR = 60;
const DAY = '2026-10-28';                                    // a Wednesday; the account's timezone is UTC
const clock = (hhmm, day = DAY) => Date.parse(`${day}T${hhmm}:00Z`);
const T0 = clock('12:00');                                  // every session starts at midday
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const ROLES = [
  { name: 'phone', device: 't103-phone', use: { viewport: { width: 390, height: 844 }, userAgent: PHONE_UA } },
  { name: 'PC', device: 't103-pc', use: { viewport: { width: 1366, height: 900 } } },
];
let emulator, server, url;
const RUNTIME_REF = process.env.T103_RUNTIME_REF || null;
const gitBytes = new Map();
function runtimeFile(ref, file) {
  if (!gitBytes.has(`${ref}:${file}`)) {
    try { gitBytes.set(`${ref}:${file}`, execFileSync('git', ['show', `${ref}:${file}`], { cwd: root, maxBuffer: 256 * 1024 * 1024 })); }
    catch { gitBytes.set(`${ref}:${file}`, null); }
  }
  return gitBytes.get(`${ref}:${file}`);
}
const proofEndpoint = value => {
  const parsed = new URL(value);
  return ['127.0.0.1', 'localhost'].includes(parsed.hostname) && [String(emulator?.port), url && new URL(url).port].includes(parsed.port);
};

test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => {
  emulator = await startEmulator();
  server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
    const ref = RUNTIME_REF;
    const body = ref ? runtimeFile(ref, file) : allowed.has(file) ? readFileSync(path.join(root, file)) : null;
    if (!body) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'cache-control': 'no-store',
      'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] || 'application/octet-stream' });
    response.end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(async () => { if (server) await new Promise(resolve => server.close(resolve)); emulator?.stop(); });
test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
});

async function open(page, world, uid, { now, device }) {
  page.on('pageerror', error => console.error('[runtime-pageerror]', error.message));
  for (const name of ['app', 'database']) await page.route(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${name}-compat.js`, route => route.fulfill({
    contentType: 'text/javascript', body: readFileSync(path.join(root, `node_modules/firebase/firebase-${name}-compat.js`), 'utf8') }));
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-task-103' };
  await page.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js', route => route.fulfill({ contentType: 'text/javascript', body: `(()=>{
    const app=firebase.initializeApp(${JSON.stringify(config)});firebase.initializeApp=()=>app;
    app.database().useEmulator('127.0.0.1',${emulator.port},{mockUserToken:${JSON.stringify(token(uid))}});
    app.database().INTERNAL.forceWebSockets();
    const user={uid:${JSON.stringify(uid)},displayName:'Local proof',email:'proof@example.invalid',getIdToken:()=>Promise.resolve(${JSON.stringify(token(uid))})};
    firebase.auth=()=>({currentUser:user,onAuthStateChanged:fn=>{setTimeout(()=>fn(user),0);return()=>{};},signOut:async()=>{}});
    firebase.auth.GoogleAuthProvider=class{};firebase.auth.GoogleAuthProvider.credential=()=>({});
  })();` }));
  await page.addInitScript(({ uid, now, device }) => {
    if (location.protocol !== 'http:') return;
    // Each load sets its own wall clock; the clock then stands still until the test moves it (no real-time drift).
    localStorage.setItem('__proof-now', String(now));
    const RealDate = Date, wall = () => Number(localStorage.getItem('__proof-now'));
    window.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [wall()])); } static now() { return wall(); } };
    sessionStorage.setItem('ta3-session-started', '1');
    // The PC Time ticker runs once a minute of real time; the clock here is moved by hand, so let it tick fast.
    const realInterval = window.setInterval;
    window.setInterval = (fn, ms, ...rest) => realInterval(fn, ms === 60000 ? 250 : ms, ...rest);
    window.__toasts = [];
    new MutationObserver(() => {
      const text = document.getElementById('toast')?.textContent?.trim();
      if (text && window.__toasts.at(-1) !== text) window.__toasts.push(text);
    }).observe(document, { childList: true, subtree: true, characterData: true });
    if (!localStorage.getItem('__proof-seeded')) {
      localStorage.setItem('__proof-seeded', '1');
      localStorage.setItem('ta3-onboarded', '1'); localStorage.setItem('ta3-device-id', device);
      localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'UTC', intervalMin: 30, sleepSetupDone: true, presets: [], templates: [] }));
      localStorage.setItem(`ta3-tz:uid_${uid}`, 'UTC');
    }
  }, { uid, now, device });
  await page.goto(url);
  await page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner && _timeAckOnline?.online, `uid_${uid}`);
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
  await quiet(page);
}
// Until the startup hydrate (and anything else this page queued) has been sent: a press while it is in flight is
// refused by design ("Checking your confirmed time"), which is not what these tests are about.
async function quiet(page) {
  await expect.poll(() => page.evaluate(async () => {
    await accountingCoordinator().drain();
    return accountingCoordinator().snapshot().queue.filter(op => !op.hold && op.phase !== 'conflict').length
      + accountingCoordinator().captures(roomCode).length;
  }), { timeout: 30000 }).toBe(0);
}
// Retained, polled app action (a real app error still surfaces).
async function act(page, expression) {
  await page.evaluate(expr => { window.__r = 'pending'; Promise.resolve().then(() => (0, eval)(expr)).then(v => { window.__r = { v: v ?? null }; }, e => { window.__r = { err: String(e?.message || e) }; }); }, expression);
  await expect.poll(() => page.evaluate(() => window.__r), { timeout: 30000 }).not.toBe('pending');
  const result = await page.evaluate(() => window.__r);
  if (result.err) throw new Error(`app action failed: ${expression}: ${result.err}`);
  return result.v;
}
const setNow = (page, now) => page.evaluate(value => localStorage.setItem('__proof-now', String(value)), now);
const settle = async page => { await act(page, 'accountingCoordinator().drain()'); await page.waitForTimeout(300); await act(page, 'accountingCoordinator().drain()'); };
const toasts = page => page.evaluate(() => window.__toasts.slice());
// Server rows (not deleted), in minutes from `base`.
const rows = async (world, uid, base = T0) => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {})
  .filter(row => row && !row.deleted).map(row => ({ a: row.activity, s: (row.tsStart - base) / MIN, e: (row.ts - base) / MIN }))
  .sort((x, y) => x.s - y.s || x.e - y.e);
const timerOf = (world, uid) => world.read(`rooms/uid_${uid}/timer`);
const awayOf = async (world, uid) => !!(await world.read(`rooms/uid_${uid}/awayState`))?.active;

const LONG = 116 * HOUR + 25;                               // the owner's case, in minutes
const at = (day, hhmm) => (clock(hhmm, `2026-10-${28 + day}`) - T0) / MIN;
const dialog = page => page.locator('#long-timer-dialog');
const btn = (page, name) => dialog(page).getByRole('button', { name });
const heading = page => dialog(page).getByRole('heading');

async function start(page, world, uid, device, task = 'Work') {
  await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
  await open(page, world, uid, { now: T0, device });
  expect(await act(page, `_startTimer(${JSON.stringify(task)})`)).toBe(true);
  await settle(page);
}
// Moves the clock and lets the due ping (a real one may fire too; the event key makes it one) settle.
async function go(page, minute, { ping = true } = {}) {
  await setNow(page, T0 + minute * MIN);
  if (ping) await act(page, 'doPing()');
  await settle(page);
}
// Presses without waiting for the answer; `answered` waits for the action to finish.
const press = (page, expression) => page.evaluate(expr => { window.__press = 'pending';
  Promise.resolve().then(() => (0, eval)(expr)).then(v => { window.__press = { v: v ?? null }; }, e => { window.__press = { err: String(e?.message || e) }; }); }, expression);
async function answered(page) {
  await expect.poll(() => page.evaluate(() => window.__press), { timeout: 30000 }).not.toBe('pending');
  const result = await page.evaluate(() => window.__press);
  if (result.err) throw new Error(result.err);
  await settle(page);
  return result.v;
}
async function asks(page) { await expect(heading(page)).toHaveText(/^When did .* end\?$/); }
// TASK-106: the page's own ping, held until a test lets it go.
const holdPing = page => page.evaluate(() => { window.__ping = doPing; window.doPing = async () => false; });
const offline = async page => { await page.evaluate(() => firebase.database().goOffline()); await page.context().setOffline(true); };
const online = async page => { await page.context().setOffline(false); await page.evaluate(() => firebase.database().goOnline()); };
const queued = (page, names) => expect.poll(() => page.evaluate(() => accountingCoordinator().snapshot().queue.map(op => op.input.name)), { timeout: 15000 }).toEqual(names);
// A change that waits offline and that no Start or Stop can follow: a sprint. (Until TASK-127 the page's own ping was one.)
async function sprintWaits(page) {
  await page.evaluate(() => { window.doPing = window.__ping; startSprint(); });
  await expect.poll(() => page.evaluate(() => accountingCoordinator().snapshot().queue.map(op => op.input.name).filter(name => name !== 'ping')), { timeout: 15000 }).toEqual(['start-sprint']); // this build also keeps the check-in that comes due offline
}
// TASK-127: a ping waits only when it was sent just before the connection went; the page still thought it was online.
async function pingWaits(page) {
  await page.evaluate(() => { const known = _timeAckOnline; _timeAckOnline = { ...known, online: true }; window.doPing = window.__ping; doPing(); _timeAckOnline = known; });
  await queued(page, ['ping']);
}
async function endAt(page, day, hhmm) {
  const days = dialog(page).getByLabel('Day');
  await days.selectOption({ index: await days.locator('option').first().getAttribute('value') === '' ? day + 1 : day });
  await dialog(page).getByLabel('Time').fill(hhmm);
}
async function saveEndAt(page, day, hhmm) { await endAt(page, day, hhmm); await btn(page, 'Save until this time').click(); }
async function untouched(page, world, uid) {
  expect(await rows(world, uid)).toEqual([]);
  const timer = await timerOf(world, uid);
  expect([timer.running, timer.taskStartTime]).toEqual([true, T0]);
}
const shot = async (page, name) => { if (!process.env.T103_SHOTS) return; await page.waitForTimeout(250); await page.screenshot({ path: path.join(process.env.T103_SHOTS, `${name}.png`) }); };

for (const role of ROLES) test.describe(`TASK-103 Stop (${role.name})`, () => {
  test.use(role.use);

  test('116 h 25 min: Stop asks, saves nothing until answered, and logs the chosen end once', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await start(page, world, uid, role.device);
    await go(page, LONG);
    await press(page, 'stopAndLog()');
    await asks(page);
    await untouched(page, world, uid);
    await saveEndAt(page, 0, '17:30');
    expect(await answered(page)).toBe(true);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: 330 }]);
    expect((await timerOf(world, uid)).running).toBe(false);
    const [entry] = Object.values(await world.read(`rooms/uid_${uid}/entries`));
    expect([entry.date, entry.blockIntervalMin, !!entry.autoLogged]).toEqual([DAY, 330, false]);
    expect((await toasts(page)).some(text => text.startsWith('Logged · Work · 5h 30m'))).toBe(true);
    // The later time stays untracked, so a new timer starts from now.
    expect(await act(page, "_startTimer('Next')")).toBe(true);
    await settle(page);
    expect((await timerOf(world, uid)).taskStartTime).toBe(T0 + LONG * MIN);
  });
});

test.describe('TASK-103', () => {
  test.use(ROLES[1].use);
  const device = ROLES[1].device;

  for (const minute of [239, 240]) test(`limit: Stop at ${minute} min logs at once, as before`, async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, minute);
    expect(await act(page, 'longTimerCheckin()').catch(() => false)).toBe(false);
    expect(await act(page, 'stopAndLog()')).toBe(true);
    await settle(page);
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: minute }]);
  });

  test('limit: one second past 4 h asks; "It is right as it is" is one press', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 240 + 1 / 60);
    await press(page, 'stopAndLog()');
    await asks(page);
    await btn(page, 'It is right as it is').click();
    expect(await answered(page)).toBe(true);
    await expect.poll(async () => (await rows(world, uid)).map(row => [row.s, Math.round(row.e * 60)])).toEqual([[0, 14401]]);
  });

  test('"It is right as it is" saves the time of the press, also when answered later and past a ping', async ({ page }) => {
    const uid = 'carol', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 600);
    await press(page, 'stopAndLog()');
    await asks(page);
    await go(page, 700);
    await asks(page);
    await btn(page, 'It is right as it is').click();
    expect(await answered(page)).toBe(true);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: 600 }]);
  });

  test('"Save nothing" is confirmed, then stops the timer with no entry', async ({ page }) => {
    const uid = 'dave', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, LONG);
    await press(page, 'stopAndLog()');
    await btn(page, 'Save nothing').click();
    await expect(heading(page)).toHaveText('Save nothing?');
    await untouched(page, world, uid);
    await btn(page, 'Go back').click();
    await asks(page);
    await btn(page, 'Save nothing').click();
    await btn(page, 'Yes, save nothing').click();
    expect(await answered(page)).toBe(true);
    await expect.poll(async () => (await timerOf(world, uid)).running).toBe(false);
    expect(await rows(world, uid)).toEqual([]);
    expect(await toasts(page)).toContain('Timer stopped. Nothing was saved.');
  });

  test('an end before the start, in the future, or missing is refused; Esc and Cancel keep the timer', async ({ page }) => {
    const uid = 'erin', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, at(2, '15:00'));
    await press(page, 'stopAndLog()');
    await btn(page, 'Save until this time').click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Choose the day and the time it ended.');
    for (const [day, time, text] of [[0, '11:59', 'That is not after Wed, Oct 28, 12:00 PM'], [0, '12:00', 'That is not after'], [2, '15:01', 'That is in the future']]) {
      await saveEndAt(page, day, time);
      await expect(dialog(page).getByRole('alert')).toContainText(text);
      await untouched(page, world, uid);
    }
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0); // at once: past the limit the check-in, which looks every 5 s, may come next
    expect(await answered(page)).toBe(false);
    await untouched(page, world, uid);
    await press(page, 'stopAndLog()');
    await btn(page, 'Cancel').click();
    expect(await answered(page)).toBe(false);
    await untouched(page, world, uid);
  });

  // ── every path that logs the running block ──
  const RETRO = "(() => { document.getElementById('retro-task').value = 'Call'; document.getElementById('retro-qstart').value = '21:30'; document.getElementById('retro-qend').value = '21:50'; return quickRetroLog(); })()";
  const FORM = "(() => { openRetroLog(); document.getElementById('retro-activity').value = 'Call'; document.getElementById('retro-start').value = '21:30'; document.getElementById('retro-end').value = '21:50'; setRetroEnergy('shallow'); return saveRetroEntry(); })()";
  const PATHS = [
    { name: 'Switch', run: "switchToTask('Next')", first: 'Work', timer: { running: true, lastTask: 'Next' }, from: 600 },
    { name: 'switch mid-block', run: 'switchTaskMidBlock()', first: 'Work', timer: { running: true }, from: 600 },
    { name: 'start link', run: "handleDeepLink('chronasense://start?task=Next')", first: 'Work', timer: { running: true, lastTask: 'Next' }, from: 600 },
    { name: 'Break', run: 'startBreak(5)', first: 'Work', timer: { running: false }, check: async (world, uid) => expect((await world.read(`rooms/uid_${uid}/breakState`)).startedAt).toBe(T0 + 600 * MIN) },
    { name: 'Away', run: "startAway('Lunch')", first: 'Work', timer: { running: false }, check: async (world, uid) => expect(await awayOf(world, uid)).toBe(true) },
    { name: 'Start Focus', run: 'enterFocusMode()', first: 'Work', timer: { running: false }, check: async (world, uid, page) => expect(await page.evaluate(() => focusModeOn)).toBe(true) },
    { name: 'quick log', run: "_doQuickSave('Review', 'shallow')", first: 'Review', timer: { running: true, lastTask: 'Work' }, from: 600 },
    { name: 'log form', run: "(() => { openLog(); document.getElementById('f-activity').value = 'Review'; setEnergy('shallow'); return saveEntry(); })()", first: 'Review', timer: { running: true, lastTask: 'Work' }, from: 600 },
    { name: 'past block cut out of the session', run: RETRO, first: 'Work', timer: { running: true, lastTask: 'Work' }, from: 590, rest: [{ a: 'Call', s: 570, e: 590 }] },
    { name: 'past-block form cut out of the session', run: FORM, first: 'Work', timer: { running: true, lastTask: 'Work' }, from: 590, rest: [{ a: 'Call', s: 570, e: 590 }] },
    { name: 'common log', run: "logCommonActivity('Call', 'shallow', 10)", first: 'Work', timer: { running: true, lastTask: 'Work' }, from: 600, rest: [{ a: 'Call', s: 590, e: 600 }] },
  ];
  for (const item of PATHS) test(`${item.name} past the limit: cancel changes nothing, a chosen end is logged once`, async ({ page }) => {
    const uid = 'frank', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 600);
    await press(page, item.run);
    await asks(page);
    await untouched(page, world, uid);
    await btn(page, 'Cancel').click();
    expect(await answered(page)).toBeFalsy();
    await untouched(page, world, uid);

    await press(page, item.run);
    await asks(page);
    await saveEndAt(page, 0, '15:00');
    await answered(page);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: item.first, s: 0, e: 180 }, ...(item.rest || [])]);
    const timer = await timerOf(world, uid);
    expect(timer).toMatchObject(item.timer);
    if (item.from) expect(timer.taskStartTime).toBe(T0 + item.from * MIN);
    await item.check?.(world, uid, page);
  });
  for (const item of PATHS) test(`${item.name} past the limit, "save nothing": none of it is logged and the action goes on`, async ({ page }) => {
    const uid = 'grace', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 600);
    await press(page, item.run);
    await asks(page);
    await btn(page, 'Save nothing').click();
    await btn(page, 'Yes, save nothing').click();
    await answered(page);
    await expect.poll(async () => { const timer = await timerOf(world, uid); return timer.running === false || timer.taskStartTime === T0 + item.from * MIN; }).toBe(true);
    expect(await rows(world, uid)).toEqual(item.rest || []);
    expect(await timerOf(world, uid)).toMatchObject(item.timer);
    await item.check?.(world, uid, page);
  });

  test('Same as last cut out of the session past the limit asks, and logs the chosen end once', async ({ page }) => {
    const uid = 'gus', world = await emulator.fresh(rules);
    const call = { id: T0 - 30 * MIN, ts: T0 - 30 * MIN, tsStart: T0 - 60 * MIN, blockIntervalMin: 30, date: DAY, activity: 'Call', energy: 'shallow', category: 'shallow', onPlan: true, retro: true, updatedAt: T0 - 30 * MIN };
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false }, entries: { [`e_${call.id}`]: call } });
    await open(page, world, uid, { now: T0, device });
    expect(await act(page, "_startTimer('Work')")).toBe(true);
    await settle(page);
    await go(page, 600);
    const run = "(() => { document.getElementById('retro-qstart').value = '21:30'; document.getElementById('retro-qend').value = '21:50'; return quickLogSameAsLast(); })()";
    const before = [{ a: 'Call', s: -60, e: -30 }];
    await press(page, run);
    await asks(page);
    await btn(page, 'Cancel').click();
    expect(await answered(page)).toBe(false);
    expect(await rows(world, uid)).toEqual(before);
    await press(page, run);
    await saveEndAt(page, 0, '15:00');
    expect(await answered(page)).toBe(true);
    await expect.poll(() => rows(world, uid)).toEqual([...before, { a: 'Work', s: 0, e: 180 }, { a: 'Call', s: 570, e: 590 }]);
    expect((await timerOf(world, uid)).taskStartTime).toBe(T0 + 590 * MIN);
  });

  test('quick log answered "save nothing" can be undone: the time goes back to the timer', async ({ page }) => {
    const uid = 'heidi', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 600);
    await press(page, "_doQuickSave('Review', 'shallow')");
    await btn(page, 'Save nothing').click();
    await btn(page, 'Yes, save nothing').click();
    expect(await answered(page)).toBe(true);
    await expect.poll(async () => (await timerOf(world, uid)).taskStartTime).toBe(T0 + 600 * MIN);
    await act(page, 'undoLastAction()');
    await settle(page);
    await expect.poll(async () => (await timerOf(world, uid)).taskStartTime).toBe(T0);
    expect(await rows(world, uid)).toEqual([]);
  });

  test('Mark done: cancel leaves the task open and the timer running; a chosen end stops it and marks it done', async ({ page }) => {
    const uid = 'ivan', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
    await open(page, world, uid, { now: T0, device });
    await page.waitForFunction(() => !!globalThis.PlanAuthority?.current());
    const id = await page.evaluate(() => { const item = createPlanItem('Work', '', 'task'); PlanAuthority.addItem({ destination: PlanAuthority.current(), item }); return item.id; });
    expect(await act(page, `_startTimer('Work', ${JSON.stringify(id)})`)).toBe(true);
    await settle(page);
    await go(page, 600);
    const done = `stopTimerForCompletedPlanItem(${JSON.stringify(id)})`;
    await press(page, done);
    await asks(page);
    await btn(page, 'Cancel').click();
    expect(await answered(page)).toBe(false);
    expect(await toasts(page)).toContain('The timer is still running, so the task was not marked done.');
    await untouched(page, world, uid);
    await press(page, done);
    await saveEndAt(page, 0, '15:00');
    expect(await answered(page)).toBe(true);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: 180 }]);
  });

  // ── the check-in ──
  test('check-in: once past 4 h; "Yes" is not asked again for another 4 h, also after a reload; saving still asks', async ({ page }) => {
    const uid = 'judy', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 240);
    expect(await act(page, 'longTimerCheckin()')).toBe(false);
    await go(page, 241);
    await expect(heading(page)).toHaveText('Are you still working on this?', { timeout: 15000 }); // by itself
    await expect(dialog(page)).toContainText('4h 1m');
    // A stray Space or Enter answers nothing.
    await page.keyboard.press('Space'); await page.keyboard.press('Enter');
    await expect(heading(page)).toHaveText('Are you still working on this?');
    await btn(page, 'Yes, still working').click();
    await expect(dialog(page)).toHaveCount(0);
    await untouched(page, world, uid);
    await go(page, 481);
    expect(await act(page, 'longTimerCheckin()')).toBe(false);
    await open(page, world, uid, { now: T0 + 481 * MIN, device });
    expect(await act(page, 'longTimerCheckin()')).toBe(false);
    await press(page, 'stopAndLog()');
    await asks(page);
    await btn(page, 'Cancel').click();
    await answered(page);
    await go(page, 482);
    expect(await act(page, 'longTimerCheckin()')).toBe(true);
    await untouched(page, world, uid);
  });

  test('check-in: "Ask me later" waits 30 min; "No" then the chosen end stops the timer', async ({ page }) => {
    const uid = 'kim', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, LONG);
    await act(page, 'longTimerCheckin()');
    await btn(page, 'Ask me later').click();
    await go(page, LONG + 29);
    expect(await act(page, 'longTimerCheckin()')).toBe(false);
    await untouched(page, world, uid);
    await go(page, LONG + 30);
    expect(await act(page, 'longTimerCheckin()')).toBe(true);
    await btn(page, 'No, it ended earlier').click();
    await asks(page);
    await saveEndAt(page, 1, '02:00');
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: 840 }]);
    expect((await timerOf(world, uid)).running).toBe(false);
    expect(await act(page, 'longTimerCheckin()')).toBe(false);
  });

  test('a prompt already open when the page reloads: nothing is saved and it asks again', async ({ page }) => {
    const uid = 'leo', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 600);
    await press(page, 'stopAndLog()');
    await asks(page);
    await open(page, world, uid, { now: T0 + 601 * MIN, device });
    await untouched(page, world, uid);
    await expect(heading(page)).toHaveText('Are you still working on this?', { timeout: 15000 });
  });

  // ── evidence ──
  test('app closed at 2 h, reopened at 30 h: one prompt, the closing time is offered by its real name and only fills the field', async ({ page }) => {
    const uid = 'mia', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 120);
    await page.evaluate(() => writeAccountingHeartbeat(accountLocalKey('ta3-heartbeat-ts', roomCode)));
    await open(page, world, uid, { now: T0 + 30 * HOUR * MIN, device });
    await expect(heading(page)).toHaveText('Are you still working on this?', { timeout: 15000 });
    await expect(page.locator('#recovery-overlay')).toBeHidden();
    await btn(page, 'No, it ended earlier').click();
    await btn(page, /^Use Wed, Oct 28, 2:00 PM/).click();
    await expect(btn(page, /^Use /)).toContainText('ChronaSense stopped running here then: closed, asleep or paused in the background.');
    await expect(dialog(page).getByLabel('Time')).toHaveValue('14:00');
    await untouched(page, world, uid);
    await btn(page, 'Save until this time').click();
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: 120 }]);
    expect((await timerOf(world, uid)).running).toBe(false);
  });

  test('app reopened, "Yes, still working": the timer resumes from its original start', async ({ page }) => {
    const uid = 'nina', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 120);
    await page.evaluate(() => writeAccountingHeartbeat(accountLocalKey('ta3-heartbeat-ts', roomCode)));
    await open(page, world, uid, { now: T0 + 600 * MIN, device });
    await btn(page, 'Yes, still working').click();
    await settle(page);
    await expect.poll(() => page.evaluate(() => window._timerRecoveryState ?? null)).toBe(null);
    await expect(page.locator('#recovery-overlay')).toBeHidden();
    await untouched(page, world, uid);
  });

  test('the PC slept with the tab open: the gap is remembered after the heartbeat resumes; with no gap nothing is offered', async ({ page }) => {
    const uid = 'olga', world = await emulator.fresh(rules);
    const beat = minute => page.evaluate(now => { localStorage.setItem('__proof-now', String(now)); writeAccountingHeartbeat(accountLocalKey('ta3-heartbeat-ts', roomCode)); }, T0 + minute * MIN);
    await start(page, world, uid, device);
    for (let minute = 10; minute <= 200; minute += 10) await beat(minute);
    await go(page, 200);
    for (let minute = 210; minute <= 250; minute += 10) await beat(minute);
    await press(page, 'stopAndLog()');
    await asks(page);
    await expect(btn(page, /^Use /)).toHaveCount(0);
    await btn(page, 'Cancel').click();
    await answered(page);
    await beat(900); await beat(910);
    await press(page, 'stopAndLog()');
    await asks(page);
    await expect(btn(page, /^Use /)).toHaveCount(1);
    await expect(btn(page, /^Use /)).toContainText('4:10 PM');
  });

  test('control: closed for 10 min under the limit still shows the ordinary recovery prompt', async ({ page }) => {
    const uid = 'pete', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 60);
    await page.evaluate(() => writeAccountingHeartbeat(accountLocalKey('ta3-heartbeat-ts', roomCode)));
    await open(page, world, uid, { now: T0 + 70 * MIN, device });
    await expect(page.locator('#recovery-overlay')).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await act(page, 'handleRecovery(true)');
    await settle(page);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: 60 }]);
  });

  test('recovery "closed intentionally" past the limit asks too', async ({ page }) => {
    const uid = 'quin', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 600);
    await page.evaluate(() => writeAccountingHeartbeat(accountLocalKey('ta3-heartbeat-ts', roomCode)));
    await open(page, world, uid, { now: T0 + 610 * MIN, device });
    await page.waitForFunction(() => !!window._timerRecoveryState);
    await press(page, 'handleRecovery(true)');
    await asks(page);
    await untouched(page, world, uid);
    await expect(btn(page, 'It is right as it is')).toContainText('Save until 10:00 PM · 10h');
    await btn(page, 'It is right as it is').click();
    expect(await answered(page)).toBe(true);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: 600 }]);
  });

  // ── offline ──
  test('offline: the chosen end is kept on the device and written once after reconnecting', async ({ page }) => {
    const uid = 'rosa', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 30);
    // The page's own ping is due too and races with the press. Here it is not first; the cases below have it first.
    await holdPing(page);
    await offline(page);
    await setNow(page, T0 + 600 * MIN);
    await press(page, 'stopAndLog()');
    await asks(page);
    await saveEndAt(page, 0, '15:00');
    await expect.poll(() => page.evaluate(t0 => accountingCoordinator().snapshot().queue.filter(op => op.input.name === 'stop-and-log')
      .map(op => op.input.records.map(record => [(record.after.tsStart - t0) / 60000, (record.after.ts - t0) / 60000])), T0)).toEqual([[[0, 180]]]);
    expect(await rows(world, uid)).toEqual([]);
    await page.context().setOffline(false);
    await page.evaluate(() => firebase.database().goOnline());
    await expect.poll(async () => { await act(page, 'accountingCoordinator().drain()'); return rows(world, uid); }, { timeout: 30000 }).toEqual([{ a: 'Work', s: 0, e: 180 }]);
    expect((await timerOf(world, uid)).running).toBe(false);
  });

  // TASK-106 (103-7): a change kept offline while the prompt is open refuses the Stop. The choice stays, the reason is said.
  const ANSWERS = [
    { name: 'the chosen end', choose: page => saveEndAt(page, 0, '15:00'), again: page => btn(page, 'Save until this time').click(), rows: [{ a: 'Work', s: 0, e: 180 }],
      kept: page => expect(dialog(page).getByLabel('Time')).toHaveValue('15:00') },
    { name: '"It is right as it is"', choose: page => btn(page, 'It is right as it is').click(), again: page => btn(page, 'It is right as it is').click(), rows: [{ a: 'Work', s: 0, e: 600 }] },
    { name: '"Save nothing"', choose: async page => { await btn(page, 'Save nothing').click(); await btn(page, 'Yes, save nothing').click(); },
      again: page => btn(page, 'Yes, save nothing').click(), rows: [] },
  ];
  for (const answer of ANSWERS) test(`offline with a sprint waiting: ${answer.name} is kept in the prompt and works after reconnecting`, async ({ page }) => {
    const uid = 'rita', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 30);
    await holdPing(page);
    await offline(page);
    await setNow(page, T0 + 600 * MIN);
    await press(page, 'stopAndLog()');
    await asks(page);
    await sprintWaits(page);
    await answer.choose(page);
    const refused = dialog(page).getByRole('alert').filter({ hasText: 'Not saved yet: an earlier change on this device is still waiting to be confirmed. Check your connection, then press the same button again.' });
    await expect(refused).toBeInViewport({ timeout: 15000 });
    await shot(page, `offline-ping-${answer.rows.length ? answer.rows[0].e : 0}`);
    await answer.kept?.(page);
    expect(await page.evaluate(() => [running, taskStartTime, accountingCoordinator().snapshot().queue.map(op => op.input.name).filter(name => name !== 'ping')])).toEqual([true, T0, ['start-sprint']]); // no Stop; this build also keeps the check-in that comes due offline
    expect(await rows(world, uid)).toEqual([]);
    await online(page);
    await quiet(page);
    await answer.kept?.(page);
    await answer.again(page);
    await answered(page);
    await expect.poll(async () => (await timerOf(world, uid)).running).toBe(false);
    expect(await rows(world, uid)).toEqual(answer.rows);
  });

  test('offline with a sprint waiting: the check-in does not open while a Stop would be refused, and opens after reconnecting', async ({ page }) => {
    const uid = 'rhea', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 30);
    await holdPing(page);
    await offline(page);
    await page.evaluate(() => { window.__later = _longTimerLater = { session: trackingStartedAt || taskStartTime, from: Date.now(), until: Infinity }; }); // not before the sprint
    await setNow(page, T0 + 600 * MIN);
    await sprintWaits(page);
    await page.evaluate(() => { _longTimerLater = null; });
    await page.waitForTimeout(6500); // the check-in looks every 5 s
    await expect(dialog(page)).toHaveCount(0);
    // A press then says what to do, in words.
    await press(page, 'stopAndLog()');
    await expect.poll(() => toasts(page), { timeout: 15000 }).toContain('Not stopped yet: an earlier change on this device is still waiting to be confirmed. Check your connection, then press Stop again. The timer keeps running.');
    await expect(dialog(page)).toHaveCount(0);
    await online(page);
    await expect(heading(page)).toHaveText('Are you still working on this?', { timeout: 30000 });
    await untouched(page, world, uid);
  });

  // TASK-127: a ping that waits refuses nothing any more: the same answers are taken at once, and the check-in opens.
  for (const answer of ANSWERS) test(`offline with a ping waiting: ${answer.name} is taken at once and written once after reconnecting`, async ({ page }) => {
    const uid = 'rita', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 30);
    await holdPing(page);
    await offline(page);
    await setNow(page, T0 + 600 * MIN);
    await press(page, 'stopAndLog()');
    await asks(page);
    await pingWaits(page);
    await answer.choose(page);
    await expect(dialog(page)).toHaveCount(0);
    await queued(page, ['ping', 'stop-and-log']);
    expect(await page.evaluate(() => (ordinaryProvisionalState()?.frame ?? { running }).running)).toBe(false); // this build has no shownTimer()
    expect(await rows(world, uid)).toEqual([]);
    await online(page);
    await quiet(page);
    await expect.poll(async () => (await timerOf(world, uid)).running).toBe(false);
    expect(await rows(world, uid)).toEqual(answer.rows);
  });

  test('offline with a ping waiting: the check-in opens, and "Yes" keeps the session as it is', async ({ page }) => {
    const uid = 'rhea', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 30);
    await holdPing(page);
    await offline(page);
    await page.evaluate(() => { _longTimerLater = { session: trackingStartedAt || taskStartTime, from: Date.now(), until: Infinity }; }); // not before the ping
    await setNow(page, T0 + 600 * MIN);
    await pingWaits(page);
    await page.evaluate(() => { _longTimerLater = null; });
    await expect(heading(page)).toHaveText('Are you still working on this?', { timeout: 15000 });
    await btn(page, /^Yes/).click();
    await expect(dialog(page)).toHaveCount(0);
    await online(page);
    await quiet(page);
    await untouched(page, world, uid);
  });

  // ── one prompt at a time (TASK-106, 103-3) ──
  for (const item of [{ id: 'recovery-overlay', open: "document.getElementById('recovery-overlay').style.display = 'flex'", close: 'invalidateTimerRecovery()' },
    { id: 'sleep-reminder-overlay', open: 'openSleepReminder()', close: 'snoozeSleepReminder()' },
    { id: 'sleep-setup-overlay', open: 'checkSleepSetup()', close: 'skipSleepSetup()' }]) test(`check-in: waits while ${item.id} is open and opens when it closes`, async ({ page }) => {
    const uid = 'sue', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await page.evaluate(expr => { (0, eval)(expr); }, item.open);
    await expect(page.locator(`#${item.id}`)).toBeVisible();
    await go(page, 600);
    await page.waitForTimeout(6000);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator(`#${item.id}`)).toBeVisible();
    await page.evaluate(expr => { (0, eval)(expr); }, item.close);
    await expect(heading(page)).toHaveText('Are you still working on this?', { timeout: 15000 });
    await expect(page.locator(`#${item.id}`)).toBeHidden();
    await untouched(page, world, uid);
  });

  // ── the total on the main timer (TASK-106) ──
  for (const item of [{ name: 'quick log', run: "_doQuickSave('Review', 'shallow')", total: '0m', from: 600 }, { name: 'past block', run: RETRO, total: '10m', from: 590 },
    { name: 'past-block form', run: FORM, total: '10m', from: 590 }, { name: 'common log', run: "logCommonActivity('Call', 'shallow', 10)", total: '0m', from: 600 },
    { name: 'switch mid-block', run: 'switchTaskMidBlock()', total: '0m', from: 600 }]) test(`${item.name} with an earlier end: the total starts where the timer goes on, also after a reload; Undo shows the whole session again`, async ({ page }) => {
    const uid = 'tina', world = await emulator.fresh(rules), total = page.locator('#hero-elapsed');
    await start(page, world, uid, device);
    await go(page, 600);
    await expect(total).toHaveText('10h');
    await press(page, item.run);
    await asks(page);
    await saveEndAt(page, 0, '15:00');
    await answered(page);
    await expect(total).toHaveText(item.total);
    // Display only: the session is still the one that started at midday.
    expect(await timerOf(world, uid)).toMatchObject({ running: true, taskStartTime: T0 + item.from * MIN, trackingStartedAt: T0 });
    await open(page, world, uid, { now: T0 + 600 * MIN, device });
    await expect(total).toHaveText(item.total);
    if (item.name === 'switch mid-block') return; // its Undo does not give the time back to the timer
    await act(page, 'undoLastAction()');
    await settle(page);
    await expect.poll(async () => (await timerOf(world, uid)).taskStartTime).toBe(T0);
    await expect(total).toHaveText('10h');
  });

  test('quick log "It is right as it is": the total keeps the whole session', async ({ page }) => {
    const uid = 'uta', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 600);
    await press(page, "_doQuickSave('Review', 'shallow')");
    await btn(page, 'It is right as it is').click();
    await answered(page);
    await expect(page.locator('#hero-elapsed')).toHaveText('10h');
  });

  test('clocks go back: "Use 1:30 AM" for the second 1:30 saves that moment, not the first', async ({ page }) => {
    const uid = 'vic', world = await emulator.fresh(rules);
    const second = (Date.parse('2026-11-01T06:30:00Z') - T0) / MIN; // New York: 1:30 AM EST; 1:30 AM EDT was an hour before
    await start(page, world, uid, device);
    await page.evaluate(() => { settings.timezone = 'America/New_York'; });
    for (const minute of [second - 10, second, second + 600]) {
      await setNow(page, T0 + minute * MIN);
      await page.evaluate(() => writeAccountingHeartbeat(accountLocalKey('ta3-heartbeat-ts', roomCode)));
    }
    await press(page, 'stopAndLog()');
    await asks(page);
    const use = btn(page, /^Use Sun, Nov 1, 1:30/);
    await use.click();
    await expect(dialog(page).getByLabel('Time')).toHaveValue('01:30');
    await btn(page, 'Save until this time').click();
    expect(await answered(page)).toBe(true);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: second }]);
  });

  test('a timer started offline: the check-in and Stop ask, and one entry lands after reconnecting', async ({ page }) => {
    const uid = 'sam', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
    await open(page, world, uid, { now: T0, device });
    await page.evaluate(() => firebase.database().goOffline());
    await page.context().setOffline(true);
    await press(page, "_startTimer('Work')");
    await expect.poll(() => page.evaluate(() => !!ordinaryProvisionalState()?.frame.running)).toBe(true);
    await setNow(page, T0 + 600 * MIN);
    await expect(heading(page)).toHaveText('Are you still working on this?', { timeout: 15000 });
    await btn(page, 'No, it ended earlier').click();
    await saveEndAt(page, 0, '15:00');
    await expect.poll(() => page.evaluate(() => ordinaryProvisionalState()?.frame.running)).toBe(false);
    await page.context().setOffline(false);
    await page.evaluate(() => firebase.database().goOnline());
    await expect.poll(async () => { await act(page, 'accountingCoordinator().drain()'); return rows(world, uid); }, { timeout: 30000 }).toEqual([{ a: 'Work', s: 0, e: 180 }]);
  });

  // ── nobody present ──
  test('PC Time: waking after 10 h logs nothing and keeps the start; the check-in asks', async ({ page }) => {
    const uid = 'tess', world = await emulator.fresh(rules);
    await start(page, world, uid, device, 'PC Time');
    await setNow(page, T0 + 600 * MIN);
    await page.waitForTimeout(1500);
    await settle(page);
    await untouched(page, world, uid);
    await expect(heading(page)).toHaveText('Are you still working on this?', { timeout: 15000 });
  });

  test('PC Time in an open tab stops extending its entry at 4 h, asks, and goes on after "Yes"', async ({ page }) => {
    const uid = 'uma', world = await emulator.fresh(rules);
    await start(page, world, uid, device, 'PC Time');
    const ends = async minute => { await setNow(page, T0 + minute * MIN); await page.waitForTimeout(700); await settle(page); return (await rows(world, uid)).map(row => [row.s, row.e]); };
    for (const minute of [60, 120, 180, 239]) await expect.poll(() => ends(minute)).toEqual([[0, minute]]);
    await expect.poll(() => ends(240)).toEqual([[0, 240]]);
    expect(await ends(241)).toEqual([[0, 240]]);
    await expect(heading(page)).toHaveText('Are you still working on this?', { timeout: 15000 });
    await expect(dialog(page)).toContainText('“PC Time” has been logging by itself since 12:00 PM.');
    // TASK-106 (103-6): the saved part is not changed here, and the next step says where it is.
    await btn(page, 'No, it ended earlier').click();
    await expect(dialog(page)).toContainText('Time until 4:00 PM is already saved. If it ended before then, edit that entry to correct it.');
    await shot(page, 'pc-time-end');
    await btn(page, 'Cancel and ask me later').click();
    await page.evaluate(() => { _longTimerLater = null; });
    expect(await act(page, 'longTimerCheckin()')).toBe(true);
    expect(await ends(400)).toEqual([[0, 240]]);
    expect((await timerOf(world, uid)).taskStartTime).toBe(T0 + 240 * MIN);
    await btn(page, 'Yes, still working').click();
    await expect.poll(() => ends(401)).toEqual([[0, 401]]);
  });

  // ── the right days, and time already logged ──
  test('a span over several days is one entry counted on each of its days', async ({ page }) => {
    const uid = 'vera', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, LONG);
    await press(page, 'stopAndLog()');
    await saveEndAt(page, 2, '06:00');
    await answered(page);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: 42 * HOUR }]);
    const totals = await page.evaluate(() => ['2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31']
      .map(day => sumEntryMinutes(getEntriesForDateWindow(day), entry => entry.activity === 'Work', day)));
    expect(totals).toEqual([720, 1440, 360, 0]);
  });

  test('time already logged inside the span is shown, and an overlap is named before it is saved', async ({ page }) => {
    const uid = 'walt', world = await emulator.fresh(rules);
    const sleep = { id: T0 + 900 * MIN, ts: T0 + 900 * MIN, tsStart: T0 + 480 * MIN, blockIntervalMin: 420, date: DAY, activity: 'Sleep', energy: 'recovery', category: 'recovery', onPlan: true, retro: true, updatedAt: T0 };
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false }, entries: { [`e_${sleep.id}`]: sleep } });
    await open(page, world, uid, { now: T0, device });
    expect(await act(page, "_startTimer('Work')")).toBe(true);
    await settle(page);
    await go(page, 1200);
    await press(page, 'stopAndLog()');
    await asks(page);
    await expect(dialog(page).getByRole('listitem')).toHaveText(['Sleep: Wed, Oct 28, 8:00 PM – Thu, Oct 29, 3:00 AM']);
    await expect(btn(page, 'It is right as it is')).toContainText('overlaps 7h already logged');
    await endAt(page, 0, '21:00');
    await expect(dialog(page)).toContainText('Overlaps 1h already logged.');
    await saveEndAt(page, 0, '19:00');
    await answered(page);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: 420 }, { a: 'Sleep', s: 480, e: 900 }]);
  });

  test('the account goes away while the prompt is open: it closes and saves nothing', async ({ page }) => {
    const uid = 'xena', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 600);
    await press(page, 'stopAndLog()');
    await asks(page);
    const before = (await toasts(page)).length;
    await page.evaluate(() => { currentUser = null; });
    await expect(dialog(page)).toHaveCount(0);
    expect((await toasts(page)).slice(before).join()).not.toContain('The timer changed');
    await untouched(page, world, uid);
  });

  test('an entry synced from another device while the prompt is open is shown before anything is saved', async ({ page }) => {
    const uid = 'zoe', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 600);
    await press(page, 'stopAndLog()');
    await asks(page);
    await endAt(page, 0, '18:00');
    await expect(dialog(page)).not.toContainText('Overlaps');
    const call = { id: T0 + 300 * MIN, ts: T0 + 300 * MIN, tsStart: T0 + 240 * MIN, blockIntervalMin: 60, date: DAY, activity: 'Call', energy: 'shallow', category: 'shallow', onPlan: true, retro: true, updatedAt: T0 };
    await world.seed(`rooms/uid_${uid}/entries/e_${call.id}`, call);
    await expect(dialog(page).getByRole('listitem')).toHaveText(['Call: 4:00 PM – 5:00 PM']);
    await expect(dialog(page)).toContainText('Overlaps 1h already logged.');
    await expect(dialog(page).getByLabel('Time')).toHaveValue('18:00');
    await saveEndAt(page, 0, '16:00');
    expect(await answered(page)).toBe(true);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Work', s: 0, e: 240 }, { a: 'Call', s: 240, e: 300 }]);
  });

  test('"Yes" in another tab of this device closes the check-in here', async ({ page }) => {
    const uid = 'amos', world = await emulator.fresh(rules);
    await start(page, world, uid, device);
    await go(page, 600);
    expect(await act(page, 'longTimerCheckin()')).toBe(true);
    await page.evaluate(({ room, session, at }) => localStorage.setItem(`ta3-long-timer:${room}`, JSON.stringify({ owner: room, session, yesAt: at, pauses: [] })),
      { room: `uid_${uid}`, session: T0, at: T0 + 600 * MIN });
    await expect(dialog(page)).toHaveCount(0);
    expect(await act(page, 'longTimerCheckin()')).toBe(false);
    await untouched(page, world, uid);
  });

  // ── the prompt itself ──
  for (const size of [{ name: 'pc', width: 1366, height: 900 }, { name: '360', width: 360, height: 740 }]) for (const text of [100, 200]) {
    test(`prompt at ${size.name}, ${text}% text: fits, 44 px targets, keyboard only`, async ({ page }) => {
      const uid = 'yara', world = await emulator.fresh(rules);
      await page.setViewportSize(size);
      const sleep = { id: T0 + 900 * MIN, ts: T0 + 900 * MIN, tsStart: T0 + 480 * MIN, blockIntervalMin: 420, date: DAY, activity: 'Sleep', energy: 'recovery', category: 'recovery', onPlan: true, retro: true, updatedAt: T0 };
      await world.seed(`rooms/uid_${uid}`, { breakState: { active: false }, entries: { [`e_${sleep.id}`]: sleep } });
      await open(page, world, uid, { now: T0, device });
      await act(page, "_startTimer('Work')");
      await go(page, 90);
      if (text === 200) await page.addStyleTag({ content: 'html{font-size:200%}' });
      const fits = async name => {
        await shot(page, `${size.name}-${text}-${name}`);
        const box = await dialog(page).evaluate(el => ({ over: el.scrollWidth - el.clientWidth, left: el.getBoundingClientRect().left, right: innerWidth - el.getBoundingClientRect().right,
          top: el.getBoundingClientRect().top, bottom: innerHeight - el.getBoundingClientRect().bottom,
          small: [...el.querySelectorAll('button,input,select')].filter(item => item.getBoundingClientRect().height < 44).map(item => item.textContent) }));
        expect(box.over, name).toBeLessThanOrEqual(0);
        expect(Math.min(box.left, box.right, box.top, box.bottom), name).toBeGreaterThanOrEqual(0);
        expect(Math.abs(box.left - box.right), `${name}: centred`).toBeLessThanOrEqual(2);
        expect(box.small, name).toEqual([]);
      };
      await setNow(page, T0 + LONG * MIN);
      await act(page, 'longTimerCheckin()');
      await fits('1-check-in');
      await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
      await expect(btn(page, 'No, it ended earlier')).toBeFocused();
      await page.keyboard.press('Enter');
      await asks(page);
      await fits('2-when-did-it-end');
      const save = btn(page, 'Save until this time');
      await save.focus(); await page.keyboard.press('Enter');
      await expect(dialog(page).getByRole('alert')).toHaveText('Choose the day and the time it ended.');
      await expect(dialog(page).getByLabel('Day')).toBeFocused();
      await dialog(page).getByRole('alert').scrollIntoViewIfNeeded();
      await fits('3-error');
      await endAt(page, 0, '17:30');
      await save.scrollIntoViewIfNeeded();
      await fits('4-chosen');
      await btn(page, 'Save nothing').focus(); await page.keyboard.press('Enter');
      await fits('5-save-nothing');
      await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
      await asks(page);
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);
      expect((await timerOf(world, uid)).taskStartTime).toBe(T0);
    });
  }
});

// ── two devices: the phone runs the timer, the PC stops it ──
async function pair(browser, uid, run, entriesSeed = null) {
  const world = await emulator.fresh(rules);
  const contexts = await Promise.all(ROLES.map(role => browser.newContext({ ...role.use, serviceWorkers: 'block' })));
  try {
    for (const context of contexts) await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
    const [phone, pc] = await Promise.all(contexts.map(context => context.newPage()));
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false }, ...(entriesSeed ? { entries: entriesSeed } : {}) });
    await open(phone, world, uid, { now: T0, device: ROLES[0].device });
    expect(await act(phone, "_startTimer('Work')")).toBe(true);
    await settle(phone);
    await go(phone, 600);
    await open(pc, world, uid, { now: T0 + 600 * MIN, device: ROLES[1].device });
    await expect.poll(() => pc.evaluate(() => running && timerOwnerDeviceId !== syncedDeviceId)).toBe(true);
    await run({ world, phone, pc });
  } finally { await Promise.all(contexts.map(context => context.close())); }
}
const local = page => page.evaluate(t0 => entries.filter(e => !e.deleted).map(e => [e.activity, (e.tsStart - t0) / 60000, (e.ts - t0) / 60000]), T0);

test('TASK-103 two devices: Stop from the PC asks there; the chosen end is one entry on both', async ({ browser }) => {
  await pair(browser, 'alice', async ({ world, phone, pc }) => {
    // Only the owning device checks in.
    expect(await act(pc, 'longTimerCheckin()')).toBe(false);
    await press(pc, 'stopAndLog()');
    await asks(pc);
    await untouched(pc, world, 'alice');
    await saveEndAt(pc, 0, '15:00');
    expect(await answered(pc)).toBe(true);
    await expect.poll(() => rows(world, 'alice')).toEqual([{ a: 'Work', s: 0, e: 180 }]);
    expect((await timerOf(world, 'alice')).running).toBe(false);
    for (const page of [phone, pc]) await expect.poll(() => local(page)).toEqual([['Work', 0, 180]]);
    await expect.poll(() => phone.evaluate(() => running)).toBe(false);
  });
});

test('TASK-103 two devices: "save nothing" from the PC stops the timer with no entry and nothing held', async ({ browser }) => {
  await pair(browser, 'bob', async ({ world, phone, pc }) => {
    await press(pc, 'stopAndLog()');
    await btn(pc, 'Save nothing').click();
    await btn(pc, 'Yes, save nothing').click();
    expect(await answered(pc)).toBe(true);
    await expect.poll(async () => (await timerOf(world, 'bob')).running).toBe(false);
    expect(await rows(world, 'bob')).toEqual([]);
    await expect.poll(() => phone.evaluate(() => running)).toBe(false);
    expect(await pc.evaluate(() => accountingCoordinator().snapshot().queue.length)).toBe(0);
  });
});

test('TASK-103 two devices: both prompts open, the phone answers first; the PC prompt closes and logs nothing', async ({ browser }) => {
  await pair(browser, 'carol', async ({ world, phone, pc }) => {
    await press(pc, 'stopAndLog()');
    await asks(pc);
    await press(phone, 'stopAndLog()');
    await saveEndAt(phone, 0, '15:00');
    expect(await answered(phone)).toBe(true);
    expect(await answered(pc)).toBe(false);
    await expect(dialog(pc)).toHaveCount(0);
    expect(await toasts(pc)).toContain('The timer changed, so nothing was saved here. Check it and try again.');
    expect(await rows(world, 'carol')).toEqual([{ a: 'Work', s: 0, e: 180 }]);
  });
});

test('TASK-103 two devices: the PC cannot save over time already logged; an earlier end works', async ({ browser }) => {
  const sleep = { id: T0 + 500 * MIN, ts: T0 + 500 * MIN, tsStart: T0 + 300 * MIN, blockIntervalMin: 200, date: DAY, activity: 'Sleep', energy: 'recovery', category: 'recovery', onPlan: true, retro: true, updatedAt: T0 };
  await pair(browser, 'dave', async ({ world, pc }) => {
    await press(pc, 'stopAndLog()');
    await asks(pc);
    await expect(btn(pc, 'It is right as it is')).toBeDisabled();
    await saveEndAt(pc, 0, '18:00');
    await expect(dialog(pc).getByRole('alert')).toContainText('That overlaps time already logged');
    await saveEndAt(pc, 0, '16:00');
    expect(await answered(pc)).toBe(true);
    await expect.poll(() => rows(world, 'dave')).toEqual([{ a: 'Work', s: 0, e: 240 }, { a: 'Sleep', s: 300, e: 500 }]);
  }, { [`e_${sleep.id}`]: sleep });
});
