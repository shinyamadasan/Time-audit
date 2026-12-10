// C-1 (2026-12-11 review of TASK-068): the scheduled auto-log must never write a block over time the SERVER
// already holds as confirmed. At 7e86d4a the auto-log is captured on the first render, before this device has
// loaded its confirmed entries, and the send-time `scheduled-log` reducer only checks the block's own id, never
// coverage. Result: a 10 h scheduled block is written on top of 6 h of confirmed manual time of the same activity
// (60% coverage, above the 50% gate). Over-counting, not loss.
//
// Integrated production coordinator, real Firebase SDK and the loopback-only RTDB emulator; synthetic accounts.
// Investigation: D:/ChronaSenseResearch/C1_AUTOLOG_INVESTIGATION_20261211.md
//
// The C-1 cases are `test.fail()` while the defect is present. Set C1_EXPECT_FIXED=1 to run them as ordinary
// tests against a build that carries the fix (or TASK-065/066's send-time coverage check). Remove the flag when
// the fix lands on main.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';
import { computeClosure } from '../scripts/runtime-mirror.mjs';
import { holdEvaluates } from './accounting-retained-action.js';

holdEvaluates(test);
const C1_PRESENT = process.env.C1_EXPECT_FIXED !== '1';
const C1 = 'C-1: scheduled auto-log writes over server-confirmed time (fails at 7e86d4a)';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = readFileSync(path.join(root, 'firebase.rules.json'), 'utf8');
const allowed = new Set([...computeClosure({ rootDir: root }).files, 'sw.js']);
const MIN = 60000, HOUR = 60 * MIN;
const DAY = '2026-10-28';                                  // a Wednesday
const at = hhmm => Date.parse(`${DAY}T${hhmm}:00Z`);       // the account's timezone is UTC
const DUE = at('18:01');                                   // the 08:00-18:00 slot ended a minute ago
const BEFORE = at('17:00');                                // the slot has not ended yet
const AUTO_ID = `tpllog_shift_${DAY}`;
let emulator, server, url;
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
    if (!allowed.has(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] || 'application/octet-stream' });
    response.end(readFileSync(path.join(root, file)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(async () => { if (server) await new Promise(resolve => server.close(resolve)); emulator?.stop(); });
test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
});

// One enabled auto-log template: "Scribe shift" 08:00-18:00 on Wednesdays only (so yesterday's slot is never due).
const template = { id: 'shift', activity: 'Scribe shift', energy: 'deep', startTime: '08:00', endTime: '18:00',
  days: [3], enabled: true, autoLog: true };
// Confirmed manual time of the same activity: 09:00-15:00 = 6 h of the 10 h slot (60%, over the 50% gate).
const manual = { id: 'manual-1', activity: 'Scribe shift', energy: 'deep', date: DAY, tsStart: at('09:00'), ts: at('15:00'),
  updatedAt: at('15:00'), blockIntervalMin: 360, onPlan: true, retro: false };
const room = (uid, entries = [manual]) => ({
  entries: Object.fromEntries(entries.map(entry => [`e_${entry.id}`, entry])),
  timer: { ownerRoom: `uid_${uid}`, running: false, stopped: true, intervalSecs: 1800, updatedAt: at('07:00') },
  breakState: { active: false },
});

async function open(page, world, uid, { now = DUE, cached = null } = {}) {
  page.on('pageerror', error => console.error('[runtime-pageerror]', error.message));
  for (const name of ['app', 'database']) await page.route(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${name}-compat.js`, route => route.fulfill({
    contentType: 'text/javascript', body: readFileSync(path.join(root, `node_modules/firebase/firebase-${name}-compat.js`), 'utf8') }));
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-unknown-recovery' };
  await page.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js', route => route.fulfill({ contentType: 'text/javascript', body: `(()=>{
    const app=firebase.initializeApp(${JSON.stringify(config)});firebase.initializeApp=()=>app;
    app.database().useEmulator('127.0.0.1',${emulator.port},{mockUserToken:${JSON.stringify(token(uid))}});
    app.database().INTERNAL.forceWebSockets();
    const user={uid:${JSON.stringify(uid)},displayName:'Local proof',email:'proof@example.invalid',getIdToken:()=>Promise.resolve(${JSON.stringify(token(uid))})};
    firebase.auth=()=>({currentUser:user,onAuthStateChanged:fn=>{setTimeout(()=>fn(user),0);return()=>{};},signOut:async()=>{}});
    firebase.auth.GoogleAuthProvider=class{};firebase.auth.GoogleAuthProvider.credential=()=>({});
  })();` }));
  await page.addInitScript(({ uid, template, cached, now }) => {
    if (location.protocol !== 'http:') return;
    // Each page load of this test sets its own wall clock; the device's storage persists across loads.
    localStorage.setItem('__proof-now', String(now));
    const RealDate = Date, clock = () => Number(localStorage.getItem('__proof-now'));
    window.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock()])); } static now() { return clock(); } };
    sessionStorage.setItem('ta3-session-started', '1');
    if (!localStorage.getItem('__proof-seeded')) {
      localStorage.setItem('__proof-seeded', '1');
      localStorage.setItem('ta3-onboarded', '1'); localStorage.setItem('ta3-device-id', 'c1-device');
      localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'UTC', intervalMin: 30, sleepSetupDone: true, presets: [], templates: [template] }));
      localStorage.setItem(`ta3-tz:uid_${uid}`, 'UTC');
      // An upgraded device keeps the previous version's entry cache; a new device has none.
      if (cached) localStorage.setItem(`ta3-entries:uid_${uid}`, JSON.stringify(cached));
    }
  }, { uid, template, cached, now });
  await page.goto(url);
  await page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner && _timeAckOnline?.online, `uid_${uid}`);
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
}

// Drain until nothing is left to send. A held or conflicting item (e.g. a block archived as covered) is settled
// for this purpose; it is reported in `order`, not waited on.
async function settle(page) {
  await expect.poll(async () => page.evaluate(async () => {
    await accountingCoordinator().drain();
    return accountingCoordinator().snapshot().queue.filter(op => !op.hold && op.phase !== 'conflict').length;
  }), { timeout: 25_000 }).toBe(0);
  return page.evaluate(() => {
    const state = accountingCoordinator().snapshot();
    return {
      history: state.history.map(op => [op.input?.name, op.phase, op.appliedGeneration ?? null]),
      queue: state.queue.map(op => [op.input?.name, op.phase, op.reason, op.resolution ?? null]),
    };
  });
}
const liveEntries = async (world, uid) => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {}).filter(entry => entry && !entry.deleted);
const loggedMinutes = entries => entries.reduce((sum, entry) => sum + (entry.ts - entry.tsStart) / MIN, 0);

async function expectNoOverCount(page, world, uid, order) {
  const server = await liveEntries(world, uid);
  const detail = JSON.stringify({ order, server: server.map(entry => [entry.id, entry.tsStart, entry.ts]) });
  expect(server.some(entry => String(entry.id) === AUTO_ID), `server holds the scheduled block over confirmed time: ${detail}`).toBe(false);
  expect(loggedMinutes(server), detail).toBe(360);
  expect(await page.evaluate(id => entries.some(entry => !entry.deleted && String(entry.id) === id), AUTO_ID)).toBe(false);
}

test.describe('C-1 scheduled auto-log over server-confirmed time', () => {
  test('device-empty (second device / fresh sign-in): manual entry only on the server', async ({ page }) => {
    test.fail(C1_PRESENT, C1);
    const uid = 'alice', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid));
    await open(page, world, uid);
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
  });

  test('upgraded device: the previous version cached the manual entry (also on the server)', async ({ page }) => {
    test.fail(C1_PRESENT, C1);
    const uid = 'bob', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid));
    await open(page, world, uid, { cached: [manual] });
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
  });

  test('warm restart, stale cache: another device logged the manual entry while this one was closed', async ({ context }) => {
    test.fail(C1_PRESENT, C1);
    const uid = 'alice', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid, []));
    const first = await context.newPage();
    await open(first, world, uid, { now: BEFORE });
    await settle(first);
    expect(await first.evaluate(() => !!accountingCoordinator().snapshot().committed)).toBe(true);
    await first.close();
    // The other device's confirmed write, while this device is closed.
    await world.seed(`rooms/uid_${uid}/entries/e_${manual.id}`, manual);
    const page = await context.newPage();
    await open(page, world, uid, { now: DUE });
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
  });

  // Control (expected to pass at 7e86d4a): the device already holds the confirmed entry in its committed
  // projection, so the first render's local coverage gate sees it.
  test('warm restart, current cache: the device already holds the manual entry (not affected)', async ({ context }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid));
    const first = await context.newPage();
    await open(first, world, uid, { now: BEFORE });
    await settle(first);
    expect(await first.evaluate(id => entries.some(entry => entry.id === id), manual.id)).toBe(true);
    await first.close();
    const page = await context.newPage();
    await open(page, world, uid, { now: DUE });
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
  });

  // Invariant for any fix (expected to pass at 7e86d4a and after): a genuinely uncovered slot is still logged,
  // exactly once, on a device that started empty.
  test('a genuinely uncovered slot is still logged exactly once', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid, []));
    await open(page, world, uid);
    await expect.poll(async () => {
      await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
      return (await liveEntries(world, uid)).filter(entry => String(entry.id) === AUTO_ID).length;
    }, { timeout: 25_000 }).toBe(1);
    await settle(page);
    const server = await liveEntries(world, uid);
    expect(server.map(entry => [entry.id, entry.tsStart, entry.ts])).toEqual([[AUTO_ID, at('08:00'), at('18:00')]]);
    expect(loggedMinutes(server)).toBe(10 * HOUR / MIN);
  });
});
