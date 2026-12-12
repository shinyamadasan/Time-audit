// TASK-070: two time-accounting defects found by the TASK-066 re-reviews (pre-existing, also on production 7e86d4a).
//
//  P1  Away after a ping. A ping logs nothing; it only moves `blockStartTime` to the ping. `startAway` started its
//      automatic block at `blockStartTime`, so [task start, ping] was never logged (correct clock). Stop, Switch, Break
//      and Quick Save log from `taskStartTime`, which every logging path advances. Away now does the same.
//  P2  "Same as last" after an entry that ends in the future. The quick-retro bar clamps the last entry's end to now, so
//      start = end; `quickLogSameAsLast` read end <= start as a midnight crossing and logged 24 h. An empty window now
//      logs nothing and starts nothing; a genuine midnight crossing is read so the window does not end in the future.
//
// Integrated production coordinator, real Firebase SDK and the loopback-only RTDB emulator; synthetic accounts.
// T070_RUNTIME_REF=<sha> serves that commit's runtime as "this build" (proves which cases fail before the fix; see
// TEST_REPORT.md TASK-070 for the results on 9633129 and 7e86d4a).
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
test.setTimeout(120000);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = readFileSync(path.join(root, 'firebase.rules.json'), 'utf8');
const allowed = new Set([...computeClosure({ rootDir: root }).files, 'sw.js']);
const MIN = 60000, DAY_MS = 24 * 60 * MIN;
const DAY = '2026-10-28', NEXT = '2026-10-29';            // the account's timezone is UTC
const clock = (hhmm, day = DAY) => Date.parse(`${day}T${hhmm}:00Z`);
const T0 = clock('09:00');                                  // P1: the session starts here
const BASE_BUILD = '7e86d4a';                               // production
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const ROLES = [
  { name: 'phone', device: 't070-phone', use: { viewport: { width: 390, height: 844 }, userAgent: PHONE_UA } },
  { name: 'PC', device: 't070-pc', use: { viewport: { width: 1366, height: 900 } } },
];
let emulator, server, url, runtime = null;
const RUNTIME_REF = process.env.T070_RUNTIME_REF || null;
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
    const ref = runtime || RUNTIME_REF;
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
  runtime = null;
  await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
});

async function open(page, world, uid, { now, device }) {
  page.on('pageerror', error => console.error('[runtime-pageerror]', error.message));
  for (const name of ['app', 'database']) await page.route(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${name}-compat.js`, route => route.fulfill({
    contentType: 'text/javascript', body: readFileSync(path.join(root, `node_modules/firebase/firebase-${name}-compat.js`), 'utf8') }));
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-task-070' };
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
// Nothing logged twice and nothing at or before its start.
function covered(list) {
  for (const row of list) expect(row.e, JSON.stringify(list)).toBeGreaterThan(row.s);
  for (let i = 1; i < list.length; i++) expect(list[i].s, `overlap ${JSON.stringify(list)}`).toBeGreaterThanOrEqual(list[i - 1].e);
  return list.reduce((sum, row) => sum + row.e - row.s, 0);
}

// ── P1: Away after a ping ────────────────────────────────────────────────────────────────────────────────────────
async function startAndPing(page, world, uid, device, pingAt = 30) {
  await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
  await open(page, world, uid, { now: T0, device });
  expect(await act(page, "_startTimer('Writing')")).toBe(true);
  await settle(page);
  await ping(page, world, uid, pingAt);
}
// The due ping (the page's own ticker may fire it too; the event key makes it one ping).
async function ping(page, world, uid, minute) {
  await setNow(page, T0 + minute * MIN);
  await act(page, 'doPing()');
  await settle(page);
  await expect.poll(async () => (await timerOf(world, uid))?.blockStartTime).toBe(T0 + minute * MIN);
  // A ping logs nothing: this is what made [start, ping] fragile.
  expect(await rows(world, uid)).toEqual([]);
  expect((await timerOf(world, uid)).taskStartTime).toBe(T0);
}
async function awayAt(page, minute, expected = true) {
  await setNow(page, T0 + minute * MIN);
  await quiet(page);
  expect(await act(page, "startAway('Lunch')"), JSON.stringify(await toasts(page))).toBe(expected);
  await settle(page);
}

for (const role of ROLES) test.describe(`TASK-070 P1 Away after a ping (${role.name})`, () => {
  test.use(role.use);
  const device = role.device;

  test('Start 0, ping 30, Away 50: the whole block [0,50] is logged once', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await startAndPing(page, world, uid, device);
    await awayAt(page, 50);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 50 }]);
    expect(await awayOf(world, uid)).toBe(true);
    const timer = await timerOf(world, uid);
    expect(timer.running).toBe(false);
    expect(timer.taskStartTime ?? null).toBe(null);
    // The local view agrees with the server.
    expect(await page.evaluate(t0 => entries.filter(e => !e.deleted && !e.away).map(e => [(e.tsStart - t0) / 60000, (e.ts - t0) / 60000]), T0))
      .toEqual([[0, 50]]);
  });

  test('Away exactly at the ping instant logs [0,30] (was: nothing at all)', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await startAndPing(page, world, uid, device);
    await awayAt(page, 30);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 30 }]);
    expect(await awayOf(world, uid)).toBe(true);
  });

  // Control (passes before the fix too): no ping, Away logs from the start.
  test('control: Start 0, no ping, Away 20 logs [0,20]', async ({ page }) => {
    const uid = 'carol', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
    await open(page, world, uid, { now: T0, device });
    expect(await act(page, "_startTimer('Writing')")).toBe(true);
    await settle(page);
    await awayAt(page, 20);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 20 }]);
  });

  test('no double count: Quick Save at 20, ping 30, Away 50 -> [0,20] + [20,50], 50 min in total', async ({ page }) => {
    const uid = 'dave', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
    await open(page, world, uid, { now: T0, device });
    expect(await act(page, "_startTimer('Writing')")).toBe(true);
    await settle(page);
    await setNow(page, T0 + 20 * MIN);
    expect(await act(page, "_doQuickSave('Code review', 'shallow')")).toBe(true);
    await settle(page);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Code review', s: 0, e: 20 }]);
    expect((await timerOf(world, uid)).taskStartTime).toBe(T0 + 20 * MIN);
    await setNow(page, T0 + 30 * MIN);
    await act(page, 'doPing()');
    await settle(page);
    await expect.poll(async () => (await timerOf(world, uid))?.blockStartTime).toBe(T0 + 30 * MIN);
    await awayAt(page, 50);
    await expect.poll(async () => (await rows(world, uid)).length).toBe(2);
    const list = await rows(world, uid);
    expect(list.map(row => [row.s, row.e])).toEqual([[0, 20], [20, 50]]);
    expect(covered(list)).toBe(50);
  });

  test('TASK-066 guard, clock behind the ping: Away is refused and nothing moves; at 50 it logs [0,50]', async ({ page }) => {
    const uid = 'erin', world = await emulator.fresh(rules);
    await startAndPing(page, world, uid, device);
    await awayAt(page, 25, false);
    expect(await rows(world, uid)).toEqual([]);
    expect(await awayOf(world, uid)).toBe(false);
    const timer = await timerOf(world, uid);
    expect([timer.running, timer.taskStartTime, timer.blockStartTime]).toEqual([true, T0, T0 + 30 * MIN]);
    expect((await toasts(page)).some(text => text.includes("clock is behind"))).toBe(true);
    await awayAt(page, 50);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 50 }]);
  });

  test('forward clock jump: the ping fires at the jumped time, an Away in the same instant still logs the whole block', async ({ page }) => {
    const uid = 'frank', world = await emulator.fresh(rules);
    await startAndPing(page, world, uid, device, 100);
    await awayAt(page, 100);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 100 }]);
  });

  test('offline: ping online, Away captured offline, then online -> [0,50] once', async ({ page }) => {
    const uid = 'gina', world = await emulator.fresh(rules);
    await startAndPing(page, world, uid, device);
    await page.evaluate(() => firebase.database().goOffline());
    await page.context().setOffline(true);
    await setNow(page, T0 + 50 * MIN);
    // Offline, the staged command is captured durably (not applied until the server confirms it); its entry already
    // starts at the task start.
    await act(page, "startAway('Lunch')");
    expect(await rows(world, uid)).toEqual([]);
    const captured = await page.evaluate(t0 => accountingCoordinator().snapshot().queue.filter(op => op.input.name === 'start-away')
      .map(op => op.input.records.filter(record => record.store === 'entries' && record.after)
        .map(record => [(record.after.tsStart - t0) / 60000, (record.after.ts - t0) / 60000])), T0);
    expect(captured).toEqual([[[0, 50]]]);
    await page.context().setOffline(false);
    await page.evaluate(() => firebase.database().goOnline());
    await expect.poll(async () => { await act(page, 'accountingCoordinator().drain()'); return rows(world, uid); }, { timeout: 30000 })
      .toEqual([{ a: 'Writing', s: 0, e: 50 }]);
    expect(await awayOf(world, uid)).toBe(true);
  });

  // Mixed builds: the session was started and pinged by the production build (7e86d4a) on this device, which then
  // loads this build (same storage) and starts Away. The timer state both builds write carries taskStartTime.
  test('mixed builds: started and pinged on 7e86d4a, Away on this build -> [0,50]', async ({ context }) => {
    test.skip(!!RUNTIME_REF, 'serves one runtime only');
    const uid = 'hank', world = await emulator.fresh(rules);
    runtime = BASE_BUILD;
    const old = await context.newPage();
    await startAndPing(old, world, uid, device);
    await old.close();
    runtime = null;
    const page = await context.newPage();
    await open(page, world, uid, { now: T0 + 50 * MIN, device });
    await settle(page);
    expect(await page.evaluate(() => running && timerOwnerDeviceId === syncedDeviceId)).toBe(true);
    expect(await act(page, "startAway('Lunch')")).toBe(true);
    await settle(page);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 50 }]);
  });
});

// Two devices: the phone starts and pings; the PC takes over (takeover moves no anchor) and starts Away.
test('P1 two devices: phone Start 0 + ping 30, PC takes over at 40 and starts Away at 50 -> [0,50] once on both', async ({ browser }) => {
  const uid = 'ivy', world = await emulator.fresh(rules);
  const contexts = await Promise.all(ROLES.map(role => browser.newContext({ ...role.use, serviceWorkers: 'block' })));
  try {
    for (const context of contexts) await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
    const [phone, pc] = await Promise.all(contexts.map(context => context.newPage()));
    await startAndPing(phone, world, uid, ROLES[0].device);
    await open(pc, world, uid, { now: T0 + 40 * MIN, device: ROLES[1].device });
    await expect.poll(() => pc.evaluate(t0 => running && taskStartTime === t0 && timerOwnerDeviceId !== syncedDeviceId, T0)).toBe(true);
    expect(await act(pc, 'takeOverActiveTimer()')).toBe(true);
    await settle(pc);
    await expect.poll(async () => (await timerOf(world, uid))?.ownerDeviceId).toBe(ROLES[1].device);
    expect((await timerOf(world, uid)).taskStartTime).toBe(T0);
    await awayAt(pc, 50);
    await expect.poll(() => rows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 50 }]);
    for (const page of [phone, pc]) {
      await expect.poll(() => page.evaluate(t0 => entries.filter(e => !e.deleted && !e.away).map(e => [(e.tsStart - t0) / 60000, (e.ts - t0) / 60000]), T0))
        .toEqual([[0, 50]]);
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

// ── P2: "Same as last" ──────────────────────────────────────────────────────────────────────────────────────────
async function retro(page, task, start, end) {
  await quiet(page);
  // Fill the bar and press Log in one step, so no render in between can reset the inputs.
  const expression = `(() => { document.getElementById('retro-task').value = ${JSON.stringify(task)};
    document.getElementById('retro-qstart').value = ${JSON.stringify(start)};
    document.getElementById('retro-qend').value = ${JSON.stringify(end)}; return quickRetroLog(); })()`;
  expect(await act(page, expression), JSON.stringify(await toasts(page))).toBe(true);
  await settle(page);
}
const bar = page => page.evaluate(() => [document.getElementById('retro-qstart').value, document.getElementById('retro-qend').value]);
const sameAsLast = async page => { await quiet(page); return act(page, 'quickLogSameAsLast()'); };
// Typed times, then the press, in one step (a render in between would reset the bar).
const sameAsLastTyped = async (page, start, end) => {
  await quiet(page);
  return act(page, `(() => { document.getElementById('retro-qstart').value = ${JSON.stringify(start)};
    document.getElementById('retro-qend').value = ${JSON.stringify(end)}; return quickLogSameAsLast(); })()`);
};
async function openIdle(page, world, uid, device, now) {
  await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
  await open(page, world, uid, { now, device });
}
const longest = list => Math.max(0, ...list.map(row => row.e - row.s));

for (const role of ROLES) test.describe(`TASK-070 P2 Same as last (${role.name})`, () => {
  test.use(role.use);
  const device = role.device;
  const base = clock('00:00');

  test('after an entry that ends in the future: refused with a toast, no 24 h entry, no timer', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await openIdle(page, world, uid, device, clock('04:51'));
    await retro(page, 'Meeting', '04:55', '05:35');
    // The bar as the retro log left it (the last end clamped to now): an empty window.
    expect(await bar(page)).toEqual(['04:51', '04:51']);
    await setNow(page, clock('04:54'));
    expect(await sameAsLast(page)).toBe(false);
    // After a render the bar is still empty (04:54-04:54).
    await act(page, 'renderToday()');
    expect(await bar(page)).toEqual(['04:54', '04:54']);
    expect(await sameAsLast(page)).toBe(false);
    await settle(page);
    const list = await rows(world, uid, base);
    expect(list).toEqual([{ a: 'Meeting', s: 4 * 60 + 55, e: 5 * 60 + 35 }]);
    expect((await timerOf(world, uid))?.running ?? false).toBe(false);
    expect(await page.evaluate(() => running)).toBe(false);
    const shown = await toasts(page);
    expect(shown.some(text => text.startsWith('Nothing logged and no timer started: your last entry ends at 5:35')), JSON.stringify(shown)).toBe(true);
    expect(shown.some(text => text.includes('24h'))).toBe(false);
  });

  test('right after a Stop (start = end = now): refused; 20 min later it logs [10:30,10:50] and starts the timer', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await openIdle(page, world, uid, device, clock('10:00'));
    expect(await act(page, "_startTimer('Writing')")).toBe(true);
    await settle(page);
    await setNow(page, clock('10:30'));
    expect(await act(page, 'stopAndLog()')).toBe(true);
    await settle(page);
    await act(page, 'renderToday()');
    expect(await bar(page)).toEqual(['10:30', '10:30']);
    expect(await sameAsLast(page)).toBe(false);
    await settle(page);
    expect(await rows(world, uid, base)).toEqual([{ a: 'Writing', s: 600, e: 630 }]);
    const shown = await toasts(page);
    expect(shown.some(text => text.includes('10:30–10:30 is an empty time window')), JSON.stringify(shown)).toBe(true);
    // The ordinary case is unchanged.
    await setNow(page, clock('10:50'));
    await act(page, 'renderToday()');
    expect(await bar(page)).toEqual(['10:30', '10:50']);
    expect(await sameAsLast(page)).toBe(true);
    await settle(page);
    const list = await rows(world, uid, base);
    expect(list).toEqual([{ a: 'Writing', s: 600, e: 630 }, { a: 'Writing', s: 630, e: 650 }]);
    expect(covered(list)).toBe(50);
    const timer = await timerOf(world, uid);
    expect([timer.running, timer.taskStartTime]).toEqual([true, clock('10:50')]);
  });

  test('genuine midnight crossing: last entry ended 23:30, pressed at 00:15 -> [23:30, 00:15] (45 min), never 24 h or in the future', async ({ page }) => {
    const uid = 'carol', world = await emulator.fresh(rules);
    await openIdle(page, world, uid, device, clock('23:35'));
    await retro(page, 'Reading', '23:00', '23:30');
    await setNow(page, clock('00:15', NEXT));
    await act(page, 'renderToday()');
    expect(await bar(page)).toEqual(['23:30', '00:15']);
    expect(await sameAsLast(page)).toBe(true);
    await settle(page);
    const list = await rows(world, uid, base);
    expect(list).toEqual([{ a: 'Reading', s: 23 * 60, e: 23 * 60 + 30 }, { a: 'Reading', s: 23 * 60 + 30, e: 24 * 60 + 15 }]);
    expect(longest(list)).toBeLessThan(24 * 60);
    expect(covered(list)).toBe(75);
    const timer = await timerOf(world, uid);
    expect([timer.running, timer.taskStartTime]).toEqual([true, clock('00:15', NEXT)]);
  });

  test('typed midnight crossing on today: 22:00-01:00 pressed at 01:30 -> last night, 3 h', async ({ page }) => {
    const uid = 'dave', world = await emulator.fresh(rules);
    await openIdle(page, world, uid, device, clock('21:00'));
    await retro(page, 'Reading', '20:00', '21:00');
    await setNow(page, clock('01:30', NEXT));
    await act(page, 'renderToday()');
    expect(await sameAsLastTyped(page, '22:00', '01:00')).toBe(true);
    await settle(page);
    const list = await rows(world, uid, base);
    expect(list).toEqual([{ a: 'Reading', s: 20 * 60, e: 21 * 60 }, { a: 'Reading', s: 22 * 60, e: 25 * 60 }]);
    expect(covered(list)).toBe(240);
  });

  test('TASK-066 guard: clock behind the last Stop is refused (nothing written); a forward jump logs up to the new now', async ({ page }) => {
    const uid = 'erin', world = await emulator.fresh(rules);
    await openIdle(page, world, uid, device, clock('10:00'));
    expect(await act(page, "_startTimer('Writing')")).toBe(true);
    await settle(page);
    await setNow(page, clock('10:30'));
    expect(await act(page, 'stopAndLog()')).toBe(true);
    await settle(page);
    // Behind: the bar's start is clamped to now, so the window is empty; the refusal names the clock (TASK-066 wording).
    await setNow(page, clock('10:20'));
    await act(page, 'renderToday()');
    expect(await sameAsLast(page)).toBe(false);
    // Behind with a typed, non-empty window: the TASK-066 idle-start floor refuses it.
    expect(await sameAsLastTyped(page, '10:00', '10:15')).toBe(false);
    await settle(page);
    expect(await rows(world, uid, base)).toEqual([{ a: 'Writing', s: 600, e: 630 }]);
    expect((await timerOf(world, uid))?.running ?? false).toBe(false);
    const shown = await toasts(page);
    expect(shown.some(text => text.startsWith("This device's clock is behind your last entry, so nothing was started")), JSON.stringify(shown)).toBe(true);
    expect(shown.some(text => text.startsWith('Nothing logged')), JSON.stringify(shown)).toBe(false);
    // Forward jump: logs from the last end to the new now, like Stop does.
    await setNow(page, clock('14:00'));
    await act(page, 'renderToday()');
    expect(await sameAsLast(page)).toBe(true);
    await settle(page);
    const list = await rows(world, uid, base);
    expect(list).toEqual([{ a: 'Writing', s: 600, e: 630 }, { a: 'Writing', s: 630, e: 840 }]);
    expect(covered(list)).toBe(240);
  });
});

test('P2 two devices: the PC logs a future meeting; Same as last on the phone is refused (no 24 h on either)', async ({ browser }) => {
  const uid = 'frank', world = await emulator.fresh(rules);
  await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
  const contexts = await Promise.all(ROLES.map(role => browser.newContext({ ...role.use, serviceWorkers: 'block' })));
  try {
    for (const context of contexts) await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
    const [phone, pc] = await Promise.all(contexts.map(context => context.newPage()));
    await open(phone, world, uid, { now: clock('04:50'), device: ROLES[0].device });
    await open(pc, world, uid, { now: clock('04:51'), device: ROLES[1].device });
    await retro(pc, 'Meeting', '04:55', '05:35');
    await expect.poll(() => phone.evaluate(() => entries.filter(e => !e.deleted).length)).toBe(1);
    await setNow(phone, clock('04:54'));
    await act(phone, 'renderToday()');
    expect(await bar(phone)).toEqual(['04:54', '04:54']);
    expect(await sameAsLast(phone)).toBe(false);
    await settle(phone); await settle(pc);
    const list = await rows(world, uid, clock('00:00'));
    expect(list).toEqual([{ a: 'Meeting', s: 4 * 60 + 55, e: 5 * 60 + 35 }]);
    expect((await timerOf(world, uid))?.running ?? false).toBe(false);
    for (const page of [phone, pc]) expect(await page.evaluate(() => entries.filter(e => !e.deleted).length)).toBe(1);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
