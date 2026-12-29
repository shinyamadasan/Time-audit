// Shared loopback harness of the full-storage specs (TASK-120): the real app files (or another build's, read from git), the real
// Firebase database SDK and rules in the emulator, the browser's real storage limit. Made-up data only.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';
import { computeClosure } from '../scripts/runtime-mirror.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const rules = readFileSync(path.join(root, 'firebase.rules.json'), 'utf8');
export const LIMIT = 5 * 1024 * 1024; // characters one site may store in Chromium
export const PREVIOUS = 'e83c71595db78058d5e63be65498aa5a8c3fc87b'; // the released build this one replaces (20261225c)
export const WAY_BACK = '6345490090e79323e3d7bcf3dec2f25a09b8a983'; // the app files of branch way-back-task-127: the only build to go back to (DECISIONS #79, limit 15, and #84)
export const T0 = Date.parse('2026-10-28T16:00:00Z'), MIN = 60_000;

export async function startHarness() {
  const emulator = await startEmulator(), allowed = new Set([...computeClosure({ rootDir: root }).files, 'sw.js']), old = new Map();
  const harness = { emulator, build: null, stop() { server.close(); server.closeAllConnections?.(); emulator.stop(); } };
  const bytes = file => {
    if (!harness.build) return readFileSync(path.join(root, file));
    const key = `${harness.build}:${file}`;
    if (!old.has(key)) old.set(key, execFileSync('git', ['show', key], { cwd: root, maxBuffer: 256 * 1024 * 1024 }));
    return old.get(key);
  };
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname, file = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
    if (!allowed.has(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'cache-control': 'no-store', 'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] || 'application/octet-stream' });
    response.end(bytes(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  harness.url = `http://127.0.0.1:${server.address().port}/`;
  const local = value => { const at = new URL(value); return at.hostname === '127.0.0.1' && [String(emulator.port), new URL(harness.url).port].includes(at.port); };
  /** Every page of the context: only this computer is reachable, one signed-in account (`who.uid` may change between loads). */
  harness.prepare = async (context, world, who) => {
    // `who.offline`: the app itself still loads, but nothing it sends reaches the database.
    await context.route('**/*', route => { const target = route.request().url();
      return local(target) && !(who.offline && new URL(target).port === String(emulator.port)) ? route.continue() : route.abort(); });
    for (const name of ['app', 'database']) await context.route(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${name}-compat.js`, route => route.fulfill({
      contentType: 'text/javascript', body: readFileSync(path.join(root, `node_modules/firebase/firebase-${name}-compat.js`), 'utf8') }));
    const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-full-storage' };
    await context.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js', route => route.fulfill({ contentType: 'text/javascript', body: `(()=>{
      const app=firebase.initializeApp(${JSON.stringify(config)});firebase.initializeApp=()=>app;
      app.database().useEmulator('127.0.0.1',${emulator.port},{mockUserToken:${JSON.stringify(token(who.uid))}});
      app.database().INTERNAL.forceWebSockets();
      const user={uid:${JSON.stringify(who.uid)},displayName:'Local proof',email:'proof@example.invalid',getIdToken:()=>Promise.resolve(${JSON.stringify(token(who.uid))})};
      firebase.auth=()=>({currentUser:user,onAuthStateChanged:fn=>{globalThis.__authChanged=fn;globalThis.__authUser=user;setTimeout(()=>fn(user),0);return()=>{};},signOut:async()=>{}});
      firebase.auth.GoogleAuthProvider=class{};firebase.auth.GoogleAuthProvider.credential=()=>({});
    })();` }));
    await context.addInitScript(T0 => {
      if (location.protocol !== 'http:') return;
      const RealDate = Date, now = () => Number(localStorage.getItem('__now')) || T0;
      window.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [now()])); } static now() { return now(); } };
      sessionStorage.setItem('ta3-session-started', '1');
      if (!localStorage.getItem('__now')) { localStorage.setItem('__now', String(T0)); localStorage.setItem('ta3-onboarded', '1'); localStorage.setItem('ta3-device-id', 'proof-device'); }
    }, T0);
  };
  harness.open = async (page, who, { ready = true } = {}) => {
    await page.goto(harness.url);
    await page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner, `uid_${who.uid}`);
    if (ready) await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4, null, { timeout: 60_000 });
  };
  harness.world = async (uid, entries = {}) => {
    const world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, { settings: { timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, updatedAt: T0 - 86_400_000 },
      timer: { ownerRoom: `uid_${uid}`, running: false, stopped: true, intervalSecs: 1800, updatedAt: T0 - 60 * MIN }, ...(Object.keys(entries).length ? { entries } : {}) });
    return world;
  };
  return harness;
}

const NAMES = ['Deep work on the report', 'Email and messages', 'Team meeting', 'Reading', 'Gym', 'Cooking dinner', 'Admin and bills', 'Spanish lesson'];
/** `count` made-up entries in the app's own stored shape (about 402 characters each), all before T0. */
export function shortEntries(count) {
  return Object.fromEntries(Array.from({ length: count }, (_, i) => {
    const ts = T0 - 2 * 3_600_000 - i * 40 * MIN, hex = (i + 1).toString(16).padStart(12, '0');
    return [`e_${ts}`, { id: ts, activity: NAMES[i % 8], energy: i % 3 ? 'deep' : 'shallow', date: new Date(ts - 7 * 3_600_000).toISOString().slice(0, 10),
      tsStart: ts - 30 * MIN, ts, updatedAt: ts, blockIntervalMin: 30, onPlan: i % 2 === 0, retro: false, category: i % 3 ? 'focused' : 'shallow',
      originalLabel: i % 3 ? 'deep' : 'shallow',
      _csWrite: { v: 1, protocol: 'staged-command-v1', revision: 1, baseRevision: 0, baseExists: false, operationId: `00000000-0000-4000-8000-${hex}` } }];
  }));
}
export const advance = (page, minutes) => page.evaluate(ms => localStorage.setItem('__now', String(Date.now() + ms)), minutes * MIN);
/** Leaves exactly `keep` characters of this browser's real limit free. */
export const fillTo = (page, keep) => page.evaluate(([keep, LIMIT]) => {
  localStorage.removeItem('zz-filler');
  const used = Object.keys(localStorage).reduce((sum, key) => sum + key.length + localStorage.getItem(key).length, 0);
  localStorage.setItem('zz-filler', 'f'.repeat(LIMIT - used - 9 - keep));
}, [keep, LIMIT]);
/** A full device with its line at 200,000: far past it, with nothing left that the app could free by itself, and with room for presses.
 *  The line is set last. While much is free the app drops it, and then it decides a lower one and goes on sending. */
export async function fillPastLine(page) {
  await fillTo(page, 100_000); await page.evaluate(() => accountingCoordinator().makeRoom(1_000_000)); await fillTo(page, 100_000);
  const room = await page.evaluate(() => { localStorage.setItem('ta3-accounting-room-v1', '200000'); return accountingCoordinator().recordRoom(); });
  if (!(room < 0)) throw Error(`the device is not full: ${room}`);
}
/** What this device holds: waiting changes by kind (intake and queue), and those that exist only in the open page. */
export const waiting = page => page.evaluate(() => {
  const coordinator = accountingCoordinator(), kinds = list => list.map(op => op.input.name).filter(name => name !== 'hydrate-accounting');
  return { stored: kinds([...coordinator.snapshot().queue, ...coordinator.captures(roomCode).map(item => item.captured).filter(op => op.phase !== 'provisional-observation')]),
    page: kinds(coordinator.failedCaptures(roomCode)) };
});
/** Presses this device has in storage after whatever happened: still waiting, or settled in the record. */
export const presses = page => page.evaluate(() => {
  const coordinator = accountingCoordinator(), state = coordinator.snapshot();
  return [...state.history, ...state.queue, ...coordinator.captures(roomCode).map(item => item.captured)]
    .filter(op => op.input.ordinary).sort((a, b) => a.at - b.at).map(op => [op.input.ordinary.kind, op.at]);
});
/** Waits until nothing is being sent or stored any more (nothing waits, or what waits stays as it is). */
export async function settle(page, quiet = 700) {
  let last = '', since = Date.now();
  for (const end = Date.now() + 40_000; Date.now() < end;) {
    const now = await page.evaluate(() => { try { const c = accountingCoordinator(), s = c.snapshot();
      return JSON.stringify([s.generation, s.queue.map(o => [o.id, o.phase]), c.captures(roomCode).length, c.failedCaptureCount(roomCode)]); } catch (e) { return String(e.message); } });
    if (now !== last) { last = now; since = Date.now(); } else if (Date.now() - since > quiet) return;
    await page.waitForTimeout(100);
  }
}
export const checkNow = async page => { await page.evaluate(() => timeAckUserAction('check')); await settle(page); };
export const serverSessions = async (world, uid) => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {}).filter(entry => /^Session/.test(entry.activity) && !entry.deleted)
  .map(entry => [entry.activity, entry.tsStart, entry.ts]).sort((a, b) => a[1] - b[1]);
/** Entries the server has from T0 on: [activity, start minute, end minute]. */
export const serverSince = async (world, uid) => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {}).filter(entry => entry.ts > T0 && !entry.deleted)
  .map(entry => [entry.activity, (entry.tsStart - T0) / MIN, (entry.ts - T0) / MIN]).sort((a, b) => a[1] - b[1]);

/**
 * Presses on a device that is online, once nothing of its own is under way. While a check-in that came due is being sent, the app refuses a
 * press and says so; that is right, but not what these cases are about. The wait and the press are one step, so nothing comes between.
 */
export async function whenFree(page, press) {
  await page.evaluate(async code => { while (accountingHasPending()) await new Promise(done => setTimeout(done, 20)); (0, eval)(`(${code})()`); }, String(press));
  await settle(page);
}
