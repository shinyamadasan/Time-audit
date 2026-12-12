// TASK-071: two pre-existing time-accounting defects found by the TASK-070 review (also on production 7e86d4a).
//
//  1  Partial logs while a timer runs did not move the session's cursor. The full log form (`saveEntry`, PC key `l`)
//     logged from `blockStartTime` and left `taskStartTime` alone; a common log, "Same as last" while running and the
//     retro logs left it alone too. A later Stop, Away, Switch, Break or Focus logged the same span again (and a ping
//     before the form save dropped [task start, ping]). Now the form is a Quick Save with the form's details, and an
//     explicit window that reaches past the cursor is cut out of the running session: the session's task is logged
//     up to the window and the cursor moves to its end (or the window is refused: it ends after now, or another device
//     runs the timer).
//  2  The quick-retro Log button read an empty window ("09:30–09:30" right after any Stop) as a midnight crossing and
//     logged 24 h ending tomorrow. It now reads its window like Same as last: an empty window logs nothing.
//
// Integrated production coordinator, real Firebase SDK and the loopback-only RTDB emulator; synthetic accounts.
// T071_RUNTIME_REF=<sha> serves that commit's runtime as "this build" (proves which cases fail before the fix; see
// TEST_REPORT.md TASK-071 for the results on 01f9a02 and 7e86d4a).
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
const MIN = 60000;
const DAY = '2026-10-28', NEXT = '2026-10-29';            // the account's timezone is UTC
const clock = (hhmm, day = DAY) => Date.parse(`${day}T${hhmm}:00Z`);
const T0 = clock('09:00');                                  // the session starts here
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const ROLES = [
  { name: 'phone', device: 't071-phone', use: { viewport: { width: 390, height: 844 }, userAgent: PHONE_UA } },
  { name: 'PC', device: 't071-pc', use: { viewport: { width: 1366, height: 900 } } },
];
let emulator, server, url, runtime = null;
const RUNTIME_REF = process.env.T071_RUNTIME_REF || null;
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
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-task-071' };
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

// ── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────
const hhmm = minute => new Date(T0 + minute * MIN).toISOString().slice(11, 16);
// Move the clock, and fire a ping that is due at the new time first: the page's own one-second ticker would fire it
// anyway, and a press in that same instant is refused while the ping is in flight ("waits for your retained accounting
// operation"), which is not what these tests are about. The event key makes the ticker's and this one the same ping.
const at = async (page, minute) => {
  await setNow(page, T0 + minute * MIN);
  await act(page, '(running && !breakActive && timerOwnerDeviceId === syncedDeviceId && Date.now() >= timerStartedAt + totalSecs * 1000) ? doPing() : false');
  await settle(page);
  await quiet(page);
};
async function startAt0(page, world, uid, device, before = null) {
  await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
  await open(page, world, uid, { now: T0, device });
  if (before) await before(page);
  expect(await act(page, "_startTimer('Writing')")).toBe(true);
  await settle(page);
}
// The due ping (the page's own ticker may fire it too; the event key makes it one ping). A ping logs nothing.
async function ping(page, world, uid, minute) {
  await setNow(page, T0 + minute * MIN);
  await act(page, 'doPing()');
  await settle(page);
  await expect.poll(async () => (await timerOf(world, uid))?.blockStartTime).toBe(T0 + minute * MIN);
}
// The full log form (PC key `l`): openLog(), an activity and an energy, Save.
async function logForm(page, minute, activity = 'Notes') {
  await at(page, minute);
  const result = await act(page, `(() => { openLog(); document.getElementById('f-activity').value = ${JSON.stringify(activity)};
    setEnergy('deep'); return saveEntry(); })()`);
  await settle(page);
  return result;
}
async function quickRetro(page, task, start, end) {
  await quiet(page);
  // Fill the bar and press Log in one step, so no render in between can reset the inputs.
  const result = await act(page, `(() => { document.getElementById('retro-task').value = ${JSON.stringify(task)};
    document.getElementById('retro-qstart').value = ${JSON.stringify(start)};
    document.getElementById('retro-qend').value = ${JSON.stringify(end)}; return quickRetroLog(); })()`);
  await settle(page);
  return result;
}
async function retroModal(page, activity, start, end) {
  await quiet(page);
  const result = await act(page, `(() => { openRetroLog(); document.getElementById('retro-activity').value = ${JSON.stringify(activity)};
    document.getElementById('retro-start').value = ${JSON.stringify(start)}; document.getElementById('retro-end').value = ${JSON.stringify(end)};
    setRetroEnergy('shallow'); return saveRetroEntry(); })()`);
  await settle(page);
  return result;
}
const sameAsLastTyped = async (page, start, end) => {
  await quiet(page);
  const result = await act(page, `(() => { document.getElementById('retro-qstart').value = ${JSON.stringify(start)};
    document.getElementById('retro-qend').value = ${JSON.stringify(end)}; return quickLogSameAsLast(); })()`);
  await settle(page);
  return result;
};
const common = async (page, minute, activity, minutes) => {
  await at(page, minute);
  const result = await act(page, `logCommonActivity(${JSON.stringify(activity)}, 'recovery', ${minutes})`);
  await settle(page);
  return result;
};
async function stopAt(page, minute) { await at(page, minute); expect(await act(page, 'stopAndLog()')).toBe(true); await settle(page); }
async function switchAt(page, minute) { await at(page, minute); expect(await act(page, "switchToTask('Review')")).toBe(true); await settle(page); }
async function awayAt(page, minute) {
  await at(page, minute);
  expect(await act(page, "startAway('Lunch')"), JSON.stringify(await toasts(page))).toBe(true);
  await settle(page);
}
async function undo(page) { await quiet(page); expect(await act(page, 'undoLastAction()')).toBe(true); await settle(page); }
async function reloadAt(page, uid, minute) {
  await setNow(page, T0 + minute * MIN);
  await page.evaluate(() => localStorage.setItem('__proof-now-lock', '1'));
  await page.reload();
  await page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner && _timeAckOnline?.online, `uid_${uid}`);
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
  await quiet(page);
  // No false crash-recovery modal (Hard Rule 4) and the timer is restored before the first render (Hard Rule 8).
  expect(await page.evaluate(() => running && !document.querySelector('#recovery-overlay[style*="flex"]'))).toBe(true);
}
// The server timer's cursor, in minutes from T0.
const cursorOf = async (world, uid) => { const timer = await timerOf(world, uid);
  return { running: timer?.running === true, task: (timer?.taskStartTime - T0) / MIN, block: (timer?.blockStartTime - T0) / MIN }; };
// The page's own entries agree with the server's.
async function sameOnPage(page, world, uid) {
  const server = await rows(world, uid);
  await expect.poll(() => page.evaluate(t0 => entries.filter(e => !e.deleted).map(e => ({ a: e.activity, s: (e.tsStart - t0) / 60000, e: (e.ts - t0) / 60000 }))
    .sort((x, y) => x.s - y.s || x.e - y.e), T0)).toEqual(server);
}
const W = (s, e, a = 'Writing') => ({ a, s, e });

// ── 1a. The full log form (PC key `l`): reproduced R1-R4, and every later session log ───────────────────────────
test.describe('TASK-071 1a log form while running (PC)', () => {
  test.use(ROLES[1].use);
  const device = ROLES[1].device;

  test('R1 save 20, ping 30, Away 50 -> Notes [0,20] + Writing [20,50] (was [0,50]: 20 min twice)', async ({ page }) => {
    const uid = 'a1', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await logForm(page, 20)).toBe(true);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 20, block: 20 });
    await ping(page, world, uid, 30);
    await awayAt(page, 50);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 20, 'Notes'), W(20, 50)]);
    expect(covered(list)).toBe(50);
    await sameOnPage(page, world, uid);
  });
  test('R2 save 20, Stop 50 -> [0,20] + [20,50] (was [0,20] + [0,50] on every build)', async ({ page }) => {
    const uid = 'a2', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await logForm(page, 20)).toBe(true);
    await stopAt(page, 50);
    expect(await rows(world, uid)).toEqual([W(0, 20, 'Notes'), W(20, 50)]);
  });
  test('R3 ping 30, save 40, Away 50 -> Notes [0,40] + Writing [40,50] (the form logs from the task start, not the ping)', async ({ page }) => {
    const uid = 'a3', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    expect(await logForm(page, 40)).toBe(true);
    await awayAt(page, 50);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 40, 'Notes'), W(40, 50)]);
    expect(covered(list)).toBe(50);
  });
  test('R4 save 20, Away 50 (no ping) -> [0,20] + [20,50]', async ({ page }) => {
    const uid = 'a4', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await logForm(page, 20)).toBe(true);
    await awayAt(page, 50);
    expect(await rows(world, uid)).toEqual([W(0, 20, 'Notes'), W(20, 50)]);
  });
  test('save 20, ping 30, Switch 50 -> [0,20] + [20,50], the new task runs from 50', async ({ page }) => {
    const uid = 'a5', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await logForm(page, 20)).toBe(true);
    await ping(page, world, uid, 30);
    await switchAt(page, 50);
    expect(await rows(world, uid)).toEqual([W(0, 20, 'Notes'), W(20, 50)]);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 50, block: 50 });
  });
  test('save 20, Break 40-45, Stop 60 -> Notes [0,20], Writing [20,40], Break [40,45], Writing [45,60]', async ({ page }) => {
    const uid = 'a6', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await logForm(page, 20)).toBe(true);
    // Breaks are ended by hand before they would end on their own (their own ticker ends them at the scheduled end).
    await at(page, 40); expect(await act(page, 'startBreak(15)')).toBe(true); await settle(page);
    await at(page, 45); expect(await act(page, 'endBreak()')).toBe(true); await settle(page);
    await stopAt(page, 60);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 20, 'Notes'), W(20, 40), W(40, 45, 'Break'), W(45, 60)]);
    expect(covered(list)).toBe(60);
  });
  test('save 20, Focus at 40 -> Notes [0,20] + Writing [20,40]', async ({ page }) => {
    const uid = 'a7', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await logForm(page, 20)).toBe(true);
    await at(page, 40);
    expect(await act(page, "enterFocusMode({ task: 'Deep work', workMinutes: 25, autoStart: true })")).toBe(true);
    await settle(page);
    expect(await rows(world, uid)).toEqual([W(0, 20, 'Notes'), W(20, 40)]);
  });
  test('save 20, reload at 30 (timer restore, no recovery modal), Stop 50 -> [0,20] + [20,50]', async ({ page }) => {
    const uid = 'a8', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await logForm(page, 20)).toBe(true);
    await reloadAt(page, uid, 30);
    expect(await page.evaluate(t0 => (taskStartTime - t0) / 60000, T0)).toBe(20);
    await stopAt(page, 50);
    expect(await rows(world, uid)).toEqual([W(0, 20, 'Notes'), W(20, 50)]);
  });
  test('ping 30, save 40, Undo, Stop 50 -> the save is undone and its time returns to the session: [0,50]', async ({ page }) => {
    const uid = 'a9', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    expect(await logForm(page, 40)).toBe(true);
    await at(page, 45);
    await undo(page);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 30 });
    await stopAt(page, 50);
    expect(await rows(world, uid)).toEqual([W(0, 50)]);
  });
  test('during a Break the form logs nothing (it used to log over the Break); the Break is logged once', async ({ page }) => {
    const uid = 'a10', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await at(page, 20); expect(await act(page, 'startBreak(15)')).toBe(true); await settle(page);
    expect(await logForm(page, 25)).toBe(false);
    expect((await toasts(page)).at(-1)).toMatch(/^Nothing logged: you are on a break\./);
    await at(page, 30); expect(await act(page, 'endBreak()')).toBe(true); await settle(page);
    expect(await rows(world, uid)).toEqual([W(0, 20), W(20, 30, 'Break')]);
  });
  test('Quick Save 10, form 20, form 30, Stop 40 -> four adjacent blocks (a Quick Save never blocks the form)', async ({ page }) => {
    const uid = 'a12', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await at(page, 10);
    expect(await act(page, "_doQuickSave('Draft', 'deep')")).toBe(true); await settle(page);
    expect(await logForm(page, 20)).toBe(true);
    expect(await logForm(page, 30, 'Edit')).toBe(true);
    await stopAt(page, 40);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 10, 'Draft'), W(10, 20, 'Notes'), W(20, 30, 'Edit'), W(30, 40)]);
    expect(covered(list)).toBe(40);
  });
  test('TASK-066 guard: the form with the clock behind the ping is refused and nothing moves', async ({ page }) => {
    const uid = 'a11', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    expect(await logForm(page, 25)).toBe(false);
    expect((await toasts(page)).at(-1)).toMatch(/clock is behind/);
    expect(await rows(world, uid)).toEqual([]);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 30 });
  });
});

// ── 1b. Explicit windows while running: cut out of the session, or refused ───────────────────────────────────────
for (const role of ROLES) test.describe(`TASK-071 1b explicit windows while running (${role.name})`, () => {
  test.use(role.use);
  const device = role.device, id = role.name === 'PC' ? 'p' : 'm';

  test('common log: ping 30, Lunch 10 min at 50, Stop 60 -> Writing [0,40], Lunch [40,50], Writing [50,60]', async ({ page }) => {
    const uid = `b1${id}`, world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    expect(await common(page, 50, 'Lunch', 10)).not.toBeNull();
    expect((await toasts(page)).at(-1)).toContain('Writing logged until');
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 50, block: 50 });
    await stopAt(page, 60);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 40), W(40, 50, 'Lunch'), W(50, 60)]);
    expect(covered(list)).toBe(60);
    await sameOnPage(page, world, uid);
  });
  test('quick retro inside the session: ping 30, Meeting 20-35 at 40, Away 60 -> [0,20], Meeting [20,35], [35,60]', async ({ page }) => {
    const uid = `b2${id}`, world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await quickRetro(page, 'Meeting', hhmm(20), hhmm(35))).toBe(true);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 35, block: 35 });
    await awayAt(page, 60);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 20), W(20, 35, 'Meeting'), W(35, 60)]);
    expect(covered(list)).toBe(60);
  });
  test('Same as last while running: [last end, 40] then Away 50 -> no overlap, and the toast does not say "timer started"', async ({ page }) => {
    const uid = `b3${id}`, world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device, async p => { expect(await quickRetro(p, 'Reading', '08:00', '08:30')).toBe(true); });
    await at(page, 40);
    expect(await sameAsLastTyped(page, '08:30', hhmm(40))).toBe(true);
    const shown = (await toasts(page)).at(-1);
    expect(shown).toContain('Logged · Reading · 1h 10m');
    expect(shown).not.toContain('timer started');
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 40, block: 40 });
    await awayAt(page, 50);
    const list = await rows(world, uid);
    expect(list).toEqual([W(-60, -30, 'Reading'), W(-30, 40, 'Reading'), W(40, 50)]);
    expect(covered(list)).toBe(110);
  });
  test('Same as last while running, empty window: refused and the message no longer says "no timer started"', async ({ page }) => {
    const uid = `b4${id}`, world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device, async p => { expect(await quickRetro(p, 'Reading', '08:00', '08:30')).toBe(true); });
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await sameAsLastTyped(page, hhmm(40), hhmm(40))).toBe(false);
    expect((await toasts(page)).at(-1)).toMatch(/^Nothing logged: 09:40–09:40 is an empty time window\./);
    expect(await rows(world, uid)).toEqual([W(-60, -30, 'Reading')]);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 30 });
  });
});

test.describe('TASK-071 1b explicit windows while running (PC, more paths)', () => {
  test.use(ROLES[1].use);
  const device = ROLES[1].device;

  test('Log past block (retro modal) 10-25 at 40 after ping 30, Switch 50 -> [0,10], Meeting [10,25], [25,50]', async ({ page }) => {
    const uid = 'b5', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await retroModal(page, 'Meeting', hhmm(10), hhmm(25))).not.toBe(false);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 25, block: 30 });
    await switchAt(page, 50);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 10), W(10, 25, 'Meeting'), W(25, 50)]);
    expect(covered(list)).toBe(50);
  });
  test('window starting at the cursor: Quick Save 10, ping 30, retro 10-30 at 40, Stop 50 -> the session resumes after it', async ({ page }) => {
    const uid = 'b6', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await at(page, 10);
    expect(await act(page, "_doQuickSave('Draft', 'deep')")).toBe(true); await settle(page);
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await quickRetro(page, 'Meeting', hhmm(10), hhmm(30))).toBe(true);
    // The window starts exactly at the cursor (10): nothing of the session before it to log, the cursor moves to 30.
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 30, block: 30 });
    await stopAt(page, 50);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 10, 'Draft'), W(10, 30, 'Meeting'), W(30, 50)]);
    expect(covered(list)).toBe(50);
  });
  test('control: a retro window before the session is independent; the cursor does not move', async ({ page }) => {
    const uid = 'b7', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await at(page, 20);
    expect(await quickRetro(page, 'Email', '08:00', '08:30')).toBe(true);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 0 });
    await stopAt(page, 30);
    expect(await rows(world, uid)).toEqual([W(-60, -30, 'Email'), W(0, 30)]);
  });
  test('a window that ends after now is refused while the timer runs (the session would log it again)', async ({ page }) => {
    const uid = 'b8', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await at(page, 40);
    expect(await quickRetro(page, 'Meeting', hhmm(30), hhmm(45))).toBe(false);
    expect((await toasts(page)).at(-1)).toMatch(/^Nothing logged: .* ends after now while your timer is running\./);
    expect(await quickRetro(page, 'Meeting', hhmm(60), hhmm(90))).toBe(false);
    expect(await common(page, 40, 'Lunch', 10)).not.toBeNull(); // a common log always ends now: allowed
    expect(await rows(world, uid)).toEqual([W(0, 30), W(30, 40, 'Lunch')]);
  });
  test('quick retro cut, reload at 45, Stop 55 -> the restored cursor is the window end', async ({ page }) => {
    const uid = 'b9', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await quickRetro(page, 'Meeting', hhmm(20), hhmm(35))).toBe(true);
    await reloadAt(page, uid, 45);
    expect(await page.evaluate(t0 => [(taskStartTime - t0) / 60000, (blockStartTime - t0) / 60000], T0)).toEqual([35, 35]);
    await stopAt(page, 55);
    expect(await rows(world, uid)).toEqual([W(0, 20), W(20, 35, 'Meeting'), W(35, 55)]);
  });
  test('Undo of a cut removes both entries and rewinds the cursor: Stop 50 -> [0,50]', async ({ page }) => {
    const uid = 'b10', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await quickRetro(page, 'Meeting', hhmm(20), hhmm(35))).toBe(true);
    await undo(page);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 30 });
    await stopAt(page, 50);
    expect(await rows(world, uid)).toEqual([W(0, 50)]);
  });
  test('a ping after the window stays: retro 10-20 at 40 after ping 30 -> cursor 20, block 30; Away 50 -> [20,50]', async ({ page }) => {
    const uid = 'b11', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await quickRetro(page, 'Call', hhmm(10), hhmm(20))).toBe(true);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 20, block: 30 });
    await awayAt(page, 50);
    expect(await rows(world, uid)).toEqual([W(0, 10), W(10, 20, 'Call'), W(20, 50)]);
  });
  test('TASK-066 guard: a cut with the clock behind the ping is refused and nothing moves', async ({ page }) => {
    const uid = 'b12', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    await at(page, 25);
    expect(await quickRetro(page, 'Call', hhmm(10), hhmm(20))).toBe(false);
    expect((await toasts(page)).at(-1)).toMatch(/clock is behind/);
    expect(await rows(world, uid)).toEqual([]);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 30 });
  });
});

// Two devices: the phone runs the timer. The PC (not the owner) cannot cut into it, but logs time before it; after
// a save on the phone and a takeover, the PC's Away logs only the unsaved rest (Hard Rule 7: the ping guard is unchanged).
test('two devices: PC refused inside the phone session; phone save 20, PC takeover 40 + Away 50 -> [0,20] + [20,50]', async ({ browser }) => {
  const uid = 'c1', world = await emulator.fresh(rules);
  const contexts = await Promise.all(ROLES.map(role => browser.newContext({ ...role.use, serviceWorkers: 'block' })));
  try {
    for (const context of contexts) await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
    const [phone, pc] = await Promise.all(contexts.map(context => context.newPage()));
    await startAt0(phone, world, uid, ROLES[0].device);
    await open(pc, world, uid, { now: T0 + 10 * MIN, device: ROLES[1].device });
    await expect.poll(() => pc.evaluate(t0 => running && taskStartTime === t0 && timerOwnerDeviceId !== syncedDeviceId, T0)).toBe(true);
    expect(await logForm(pc, 10)).not.toBe(true);
    expect((await toasts(pc)).at(-1)).toBe('Take over this timer before logging on this device');
    expect(await quickRetro(pc, 'Call', hhmm(0), hhmm(5))).toBe(false);
    expect((await toasts(pc)).at(-1)).toMatch(/is inside the timer running on another device/);
    expect(await quickRetro(pc, 'Email', '08:00', '08:30')).toBe(true);
    expect(await logForm(phone, 20)).toBe(true);
    await expect.poll(() => pc.evaluate(t0 => (taskStartTime - t0) / 60000, T0)).toBe(20);
    await at(pc, 40);
    expect(await act(pc, 'takeOverActiveTimer()')).toBe(true);
    await settle(pc);
    await expect.poll(async () => (await timerOf(world, uid))?.ownerDeviceId).toBe(ROLES[1].device);
    // The takeover moves no anchor (the PC's own ticker may fire the due ping, which moves only the block start).
    expect((await cursorOf(world, uid)).task).toBe(20);
    await awayAt(pc, 50);
    const list = await rows(world, uid);
    expect(list).toEqual([W(-60, -30, 'Email'), W(0, 20, 'Notes'), W(20, 50)]);
    expect(covered(list)).toBe(80);
    for (const page of [phone, pc]) await sameOnPage(page, world, uid);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

// ── 2. The quick-retro Log button ────────────────────────────────────────────────────────────────────────────────
for (const role of ROLES) test.describe(`TASK-071 2 quick-retro Log (${role.name})`, () => {
  test.use(role.use);
  const device = role.device, id = role.name === 'PC' ? 'p' : 'm';
  const bar = page => page.evaluate(() => [document.getElementById('retro-qstart').value, document.getElementById('retro-qend').value]);

  test('R5 right after a Stop the bar reads 09:30–09:30: Log is refused (was: 24 h ending tomorrow)', async ({ page }) => {
    const uid = `d1${id}`, world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await stopAt(page, 30);
    await act(page, 'renderToday()');
    expect(await bar(page)).toEqual(['09:30', '09:30']);
    await quiet(page);
    expect(await act(page, `(() => { document.getElementById('retro-task').value = 'Lunch'; return quickRetroLog(); })()`)).toBe(false);
    await settle(page);
    expect((await toasts(page)).at(-1)).toMatch(/^Nothing logged: 09:30–09:30 is an empty time window\./);
    expect(await rows(world, uid)).toEqual([W(0, 30)]);
    // Twenty minutes later the same bar logs [09:30, 09:50].
    await at(page, 50);
    expect(await quickRetro(page, 'Lunch', '09:30', '09:50')).toBe(true);
    expect(await rows(world, uid)).toEqual([W(0, 30), W(30, 50, 'Lunch')]);
  });
  test('R6 after an entry that ends in the future: the bar reads 04:54–04:54, Log is refused (was: 24 h over the meeting)', async ({ page }) => {
    const uid = `d2${id}`, world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
    await open(page, world, uid, { now: clock('04:51'), device });
    expect(await quickRetro(page, 'Meeting', '04:55', '05:35')).toBe(true);
    await setNow(page, clock('04:54')); await act(page, 'renderToday()');
    expect(await bar(page)).toEqual(['04:54', '04:54']);
    await quiet(page);
    expect(await act(page, `(() => { document.getElementById('retro-task').value = 'Email'; return quickRetroLog(); })()`)).toBe(false);
    await settle(page);
    const shown = await toasts(page);
    expect(shown.some(text => text.startsWith('Nothing logged: your last entry ends at 5:35')), JSON.stringify(shown)).toBe(true);
    expect(await rows(world, uid, clock('00:00'))).toEqual([{ a: 'Meeting', s: 295, e: 335 }]);
  });
  test('a genuine typed crossing: 23:30–00:15 pressed at 00:15 -> 30 min + 15 min last night, nothing in the future', async ({ page }) => {
    const uid = `d3${id}`, world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
    const now = clock('00:15', NEXT);
    await open(page, world, uid, { now, device });
    expect(await quickRetro(page, 'Late work', '23:30', '00:15')).toBe(true);
    expect((await toasts(page)).at(-1)).toContain('Split at midnight · 30m + 15m');
    const list = await rows(world, uid, clock('00:00', NEXT));
    expect(list).toEqual([{ a: 'Late work', s: -30, e: 0 }, { a: 'Late work', s: 0, e: 15 }]);
  });
  test('a typed crossing pressed during the day (23:00–01:00 at 10:00) is read into the past, not into tomorrow', async ({ page }) => {
    const uid = `d4${id}`, world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
    await open(page, world, uid, { now: clock('10:00'), device });
    expect(await quickRetro(page, 'Late work', '23:00', '01:00')).toBe(true);
    expect(await rows(world, uid, clock('00:00'))).toEqual([{ a: 'Late work', s: -60, e: 0 }, { a: 'Late work', s: 0, e: 60 }]);
  });
});
