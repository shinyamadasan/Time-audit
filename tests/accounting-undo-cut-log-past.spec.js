// TASK-072: should-fix items from the TASK-071 review (20261212-review-071).
//
//  SF-1  Undo of a save or of a window cut out of the running session removed its entries even when the session's
//        cursor could not be rewound: a ping since the action (it moves only the block start) or a Stop in the same
//        minute (no Stop entry, so the Undo still pointed at the action) made the Undo delete the auto-logged block
//        too (P1: [0,20] lost; P13: [0,30] lost; P1b: Quick Save on production 7e86d4a loses [0,20] the same way). Now
//        a ping keeps the rewind (the block start stays where the ping put it), and once the session has moved on
//        (Stop, Switch, Away, takeover) the Undo is refused: nothing changes, the entries stay.
//  SF-2  Log past block with no timer read "now–now" (the form opens on the last end → now, so `l` + Save right after
//        a Stop) as 24 h ending tomorrow. It now reads its window like the quick-retro bar: an empty window logs
//        nothing; a typed crossing is read into the past; a crossing over 16 h is refused (N3).
//  SF-3  A running timer with no owning device: windows inside it were refused with "another device. Take over the
//        timer first" while the takeover answers "This device already owns the timer". The refusal now says what to do.
//
// Integrated production coordinator, real Firebase SDK and the loopback-only RTDB emulator; synthetic accounts.
// T072_RUNTIME_REF=<sha> serves that commit's runtime as "this build" (proves which cases fail before the fix; see
// TEST_REPORT.md TASK-072 for the results on 056e4db and 7e86d4a).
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
  { name: 'phone', device: 't072-phone', use: { viewport: { width: 390, height: 844 }, userAgent: PHONE_UA } },
  { name: 'PC', device: 't072-pc', use: { viewport: { width: 1366, height: 900 } } },
];
let emulator, server, url, runtime = null;
const RUNTIME_REF = process.env.T072_RUNTIME_REF || null;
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
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-task-072' };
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

const UNDO_MOVED = /^Undo did not run: your timer has moved on since this was logged/;
// An Undo that must be refused: nothing is staged, the toast says why.
async function undoRefused(page) {
  await quiet(page);
  const result = await act(page, 'undoLastAction()');
  await settle(page);
  expect((await toasts(page)).at(-1), JSON.stringify(await toasts(page))).toMatch(UNDO_MOVED);
  expect(result).toBe(false);
}
// Server rows with their plan flag (the carved block's flag, N1).
const rowsWithPlan = async (world, uid) => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {})
  .filter(row => row && !row.deleted).map(row => ({ a: row.activity, s: (row.tsStart - T0) / MIN, e: (row.ts - T0) / MIN, onPlan: row.onPlan, energy: row.energy }))
  .sort((x, y) => x.s - y.s || x.e - y.e);
// The Log past block form: open it (PC key `l` when idle, or the button's openRetroLog), keep its prefilled window.
async function openLogPastBlock(page, role) {
  await quiet(page);
  if (role === 'PC') { await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {}); await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('l'); }
  else await act(page, 'openRetroLog()');
  await expect.poll(() => page.evaluate(() => document.getElementById('retro-overlay').classList.contains('open'))).toBe(true);
  return page.evaluate(() => [document.getElementById('retro-start').value, document.getElementById('retro-end').value]);
}
async function savePrefilledLogPastBlock(page, activity) {
  const result = await act(page, `(() => { document.getElementById('retro-activity').value = ${JSON.stringify(activity)};
    setRetroEnergy('shallow'); return saveRetroEntry(); })()`);
  await settle(page);
  return result;
}

// ── SF-1. Undo of a save or a cut never loses session time, in any order ─────────────────────────────────────────
for (const role of ROLES) test.describe(`TASK-072 SF-1 Undo after the session moved (${role.name})`, () => {
  test.use(role.use);
  const device = role.device, id = role.name === 'PC' ? 'p' : 'm';

  test('P1 cut 20-35 at 40, ping 60, Undo: the cursor rewinds past the ping (block start stays); Stop 70 -> [0,70]', async ({ page }) => {
    const uid = `u1${id}`, world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await quickRetro(page, 'Meeting', hhmm(20), hhmm(35))).toBe(true);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 35, block: 35 });
    await ping(page, world, uid, 60);
    await at(page, 61);
    await undo(page);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 60 });
    expect(await rows(world, uid)).toEqual([]);
    await stopAt(page, 70);
    expect(await rows(world, uid)).toEqual([W(0, 70)]);
    await sameOnPage(page, world, uid);
  });
  test('P1b Quick Save 20, ping 50, Undo: the save returns to the session (production lost [0,20]); Stop 60 -> [0,60]', async ({ page }) => {
    const uid = `u2${id}`, world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await at(page, 20);
    expect(await act(page, "_doQuickSave('Draft', 'deep')")).toBe(true);
    await settle(page);
    await ping(page, world, uid, 50);
    await at(page, 51);
    await undo(page);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 50 });
    await stopAt(page, 60);
    expect(await rows(world, uid)).toEqual([W(0, 60)]);
    await sameOnPage(page, world, uid);
  });
  test('P13 common log at 40, Stop in the same minute (no Stop entry), Undo is refused: [0,30] + Lunch [30,40] stay', async ({ page }) => {
    const uid = `u3${id}`, world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await common(page, 40, 'Lunch', 10)).not.toBeNull();
    await stopAt(page, 40);
    const before = await rows(world, uid);
    expect(before).toEqual([W(0, 30), W(30, 40, 'Lunch')]);
    await undoRefused(page);
    expect(await rows(world, uid)).toEqual(before);
    expect(covered(await rows(world, uid))).toBe(40);
    expect((await timerOf(world, uid))?.running).not.toBe(true);
    await sameOnPage(page, world, uid);
  });
});

test.describe('TASK-072 SF-1 Undo in every order (PC)', () => {
  test.use(ROLES[1].use);
  const device = ROLES[1].device;

  test('Undo before the ping: cut at 40, Undo at 41 (cursor and block start rewound), ping 60, Stop 70 -> [0,70]', async ({ page }) => {
    const uid = 'u4', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await quickRetro(page, 'Meeting', hhmm(20), hhmm(35))).toBe(true);
    await at(page, 41);
    await undo(page);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 30 });
    await ping(page, world, uid, 60);
    await stopAt(page, 70);
    expect(await rows(world, uid)).toEqual([W(0, 70)]);
  });
  test('Quick Save 20, Stop in the same minute, Undo is refused: Draft [0,20] stays (production deleted it)', async ({ page }) => {
    const uid = 'u5', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await at(page, 20);
    expect(await act(page, "_doQuickSave('Draft', 'deep')")).toBe(true);
    await settle(page);
    await stopAt(page, 20);
    await undoRefused(page);
    expect(await rows(world, uid)).toEqual([W(0, 20, 'Draft')]);
  });
  test('common log at 40, Switch in the same minute, Undo is refused; Stop 50 -> [0,30] Lunch [30,40] Review [40,50]', async ({ page }) => {
    const uid = 'u6', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await common(page, 40, 'Lunch', 10)).not.toBeNull();
    await switchAt(page, 40);
    await undoRefused(page);
    expect(await rows(world, uid)).toEqual([W(0, 30), W(30, 40, 'Lunch')]);
    await stopAt(page, 50);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 30), W(30, 40, 'Lunch'), W(40, 50, 'Review')]);
    expect(covered(list)).toBe(50);
  });
  test('common log at 40, Away in the same minute, Undo is refused: [0,30] + Lunch [30,40] stay', async ({ page }) => {
    const uid = 'u7', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await common(page, 40, 'Lunch', 10)).not.toBeNull();
    await awayAt(page, 40);
    await undoRefused(page);
    expect(await rows(world, uid)).toEqual([W(0, 30), W(30, 40, 'Lunch')]);
    expect(await awayOf(world, uid)).toBe(true);
  });
  test('cut at 40, reload at 45: the Undo slot survives the reload and rewinds the restored cursor; Stop 55 -> [0,55]', async ({ page }) => {
    const uid = 'u8', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await quickRetro(page, 'Meeting', hhmm(20), hhmm(35))).toBe(true);
    await reloadAt(page, uid, 45);
    await undo(page);
    expect(await rows(world, uid)).toEqual([]);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 30 });
    await stopAt(page, 55);
    expect(await rows(world, uid)).toEqual([W(0, 55)]);
  });
  test('cut at 40, Stop in the same minute, reload at 45: the Undo is still refused and nothing is lost', async ({ page }) => {
    const uid = 'u8b', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    expect(await common(page, 40, 'Lunch', 10)).not.toBeNull();
    await stopAt(page, 40);
    await setNow(page, T0 + 45 * MIN);
    await page.reload();
    await page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner && _timeAckOnline?.online, `uid_${uid}`);
    await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
    await quiet(page);
    await undoRefused(page);
    expect(await rows(world, uid)).toEqual([W(0, 30), W(30, 40, 'Lunch')]);
  });
  test('Quick Save extension: Draft 20, Draft 40 (extends), ping 60, Undo restores [0,20] and rewinds to 20; Stop 70', async ({ page }) => {
    const uid = 'u9', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await at(page, 20);
    expect(await act(page, "_doQuickSave('Draft', 'deep')")).toBe(true); await settle(page);
    await at(page, 40);
    await page.evaluate(() => { quickLogBusy = false; }); // the ping overlay reopening resets it (openQuickLog)
    expect(await act(page, "_doQuickSave('Draft', 'deep')")).toBe(true); await settle(page);
    expect(await rows(world, uid)).toEqual([W(0, 40, 'Draft')]);
    await ping(page, world, uid, 60);
    await at(page, 61);
    await undo(page);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 20, block: 60 });
    await stopAt(page, 70);
    expect(await rows(world, uid)).toEqual([W(0, 20, 'Draft'), W(20, 70)]);
  });
});

// Another device's action: the phone cuts a window, the PC takes the timer over, the phone's Undo is refused.
test('two devices: phone cut at 40, PC takeover 41, phone Undo refused; PC Stop 50 -> [0,20] Meeting [20,35] [35,50]', async ({ browser }) => {
  const uid = 'u10', world = await emulator.fresh(rules);
  const contexts = await Promise.all(ROLES.map(role => browser.newContext({ ...role.use, serviceWorkers: 'block' })));
  try {
    for (const context of contexts) await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
    const [phone, pc] = await Promise.all(contexts.map(context => context.newPage()));
    await startAt0(phone, world, uid, ROLES[0].device);
    await ping(phone, world, uid, 30);
    await at(phone, 40);
    expect(await quickRetro(phone, 'Meeting', hhmm(20), hhmm(35))).toBe(true);
    await open(pc, world, uid, { now: T0 + 41 * MIN, device: ROLES[1].device });
    await expect.poll(() => pc.evaluate(t0 => running && taskStartTime === t0 + 35 * 60000 && timerOwnerDeviceId !== syncedDeviceId, T0)).toBe(true);
    expect(await act(pc, 'takeOverActiveTimer()')).toBe(true);
    await settle(pc);
    await expect.poll(async () => (await timerOf(world, uid))?.ownerDeviceId).toBe(ROLES[1].device);
    await setNow(phone, T0 + 41 * MIN);
    await expect.poll(() => phone.evaluate(device => timerOwnerDeviceId === device, ROLES[1].device)).toBe(true);
    await undoRefused(phone);
    expect(await rows(world, uid)).toEqual([W(0, 20), W(20, 35, 'Meeting')]);
    await stopAt(pc, 50);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 20), W(20, 35, 'Meeting'), W(35, 50)]);
    expect(covered(list)).toBe(50);
    for (const page of [phone, pc]) await sameOnPage(page, world, uid);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

// ── SF-2. Log past block reads its window like the quick-retro bar ───────────────────────────────────────────────
for (const role of ROLES) test.describe(`TASK-072 SF-2 Log past block right after a Stop (${role.name})`, () => {
  test.use(role.use);
  const device = role.device, id = role.name === 'PC' ? 'p' : 'm';

  test('the form opens on 09:30–09:30 after Stop 30: Save is refused (was: 24 h ending tomorrow); later 09:30–09:50 logs', async ({ page }) => {
    const uid = `l1${id}`, world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await stopAt(page, 30);
    expect(await openLogPastBlock(page, role.name)).toEqual(['09:30', '09:30']);
    expect(await savePrefilledLogPastBlock(page, 'Lunch')).toBe(false);
    expect((await toasts(page)).at(-1)).toBe('Nothing logged: 09:30–09:30 is an empty time window. Set a start and an end time.');
    expect(await rows(world, uid)).toEqual([W(0, 30)]);
    await at(page, 50);
    expect(await retroModal(page, 'Lunch', '09:30', '09:50')).not.toBe(false);
    expect(await rows(world, uid)).toEqual([W(0, 30), W(30, 50, 'Lunch')]);
  });
});

test.describe('TASK-072 SF-2 Log past block windows (PC)', () => {
  test.use(ROLES[1].use);
  const device = ROLES[1].device;
  const idle = async (page, world, uid, now) => {
    await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
    await open(page, world, uid, { now, device });
  };

  test('P9 idle with no entries: 09:30–09:30 logs nothing', async ({ page }) => {
    const uid = 'l2', world = await emulator.fresh(rules);
    await idle(page, world, uid, T0 + 30 * MIN);
    expect(await retroModal(page, 'Meeting', '09:30', '09:30')).toBe(false);
    expect((await toasts(page)).at(-1)).toMatch(/^Nothing logged: 09:30–09:30 is an empty time window\./);
    expect(await rows(world, uid)).toEqual([]);
  });
  test('after an entry that ends in the future the form opens on now–now and Save is refused with the reason', async ({ page }) => {
    const uid = 'l3', world = await emulator.fresh(rules);
    await idle(page, world, uid, clock('04:51'));
    expect(await quickRetro(page, 'Meeting', '04:55', '05:35')).toBe(true);
    await setNow(page, clock('04:54'));
    expect(await openLogPastBlock(page, 'PC')).toEqual(['04:54', '04:54']);
    expect(await savePrefilledLogPastBlock(page, 'Email')).toBe(false);
    const shown = await toasts(page);
    expect(shown.some(text => text.startsWith('Nothing logged: your last entry ends at 5:35')), JSON.stringify(shown)).toBe(true);
    expect(await rows(world, uid, clock('00:00'))).toEqual([{ a: 'Meeting', s: 295, e: 335 }]);
  });
  test('with the timer running, a window that ends after now is refused (the session would log it again)', async ({ page }) => {
    const uid = 'l4', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await at(page, 30);
    expect(await retroModal(page, 'Meeting', '09:40', '09:50')).toBe(false);
    expect((await toasts(page)).at(-1)).toMatch(/ends after now while your timer is running/);
    expect(await rows(world, uid)).toEqual([]);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 30 });
  });
  test('a genuine typed crossing: 23:30–00:15 at 00:15 -> 30 min + 15 min last night', async ({ page }) => {
    const uid = 'l5', world = await emulator.fresh(rules);
    await idle(page, world, uid, clock('00:15', NEXT));
    expect(await retroModal(page, 'Late work', '23:30', '00:15')).not.toBe(false);
    expect((await toasts(page)).at(-1)).toContain('Split at midnight · 30m + 15m');
    expect(await rows(world, uid, clock('00:00', NEXT))).toEqual([{ a: 'Late work', s: -30, e: 0 }, { a: 'Late work', s: 0, e: 15 }]);
  });
  test('a crossing typed during the day (23:00–01:00 at 10:00) is last night, not tonight into tomorrow', async ({ page }) => {
    const uid = 'l6', world = await emulator.fresh(rules);
    await idle(page, world, uid, clock('10:00'));
    expect(await retroModal(page, 'Late work', '23:00', '01:00')).not.toBe(false);
    expect(await rows(world, uid, clock('00:00'))).toEqual([{ a: 'Late work', s: -60, e: 0 }, { a: 'Late work', s: 0, e: 60 }]);
  });
  test('N3 a reversed window over 16 h (11:00–09:00 at 10:00) is refused in the form, the bar and Same as last', async ({ page }) => {
    const uid = 'l7', world = await emulator.fresh(rules);
    await idle(page, world, uid, clock('10:00'));
    expect(await quickRetro(page, 'Email', '08:00', '08:30')).toBe(true);
    expect(await retroModal(page, 'Meeting', '11:00', '09:00')).toBe(false);
    expect((await toasts(page)).at(-1)).toBe('Nothing logged: 11:00–09:00 ends before it starts, which would be 22h across midnight. Check the times, or log a stretch over 16h in two parts.');
    await act(page, "closeModal('retro-overlay')");
    expect(await quickRetro(page, 'Meeting', '11:00', '09:00')).toBe(false);
    expect((await toasts(page)).at(-1)).toMatch(/^Nothing logged: 11:00–09:00 ends before it starts/);
    expect(await sameAsLastTyped(page, '11:00', '09:00')).toBe(false);
    expect((await toasts(page)).at(-1)).toMatch(/^Nothing logged and no timer started: 11:00–09:00 ends before it starts/);
    expect(await rows(world, uid)).toEqual([W(-60, -30, 'Email')]);
    expect((await timerOf(world, uid))?.running).not.toBe(true);
  });
  test('control: a block prefilled from an overnight template slot stays anchored to its start day (23:00 → 07:00)', async ({ page }) => {
    const uid = 'l8', world = await emulator.fresh(rules);
    await idle(page, world, uid, clock('22:00'));
    await quiet(page);
    expect(await act(page, `(() => { openRetroLogPrefilled(${clock('23:00')}, ${clock('07:00', NEXT)}, 'Sleep', 'recovery');
      return saveRetroEntry(); })()`)).not.toBe(false);
    await settle(page);
    expect(await rows(world, uid, clock('00:00', NEXT))).toEqual([{ a: 'Sleep', s: -60, e: 0 }, { a: 'Sleep', s: 0, e: 420 }]);
  });
});

// ── SF-3 and N1 ──────────────────────────────────────────────────────────────────────────────────────────────────
test.describe('TASK-072 SF-3 and N1 (PC)', () => {
  test.use(ROLES[1].use);
  const device = ROLES[1].device;

  test('SF-3 a running timer with no owning device: the window is refused with a truthful message, not "take over"', async ({ page }) => {
    const uid = 'o1', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device);
    await at(page, 30);
    await page.evaluate(() => { timerOwnerDeviceId = null; });
    expect(await quickRetro(page, 'Call', hhmm(10), hhmm(20))).toBe(false);
    const text = (await toasts(page)).at(-1);
    expect(text).toMatch(/^Nothing logged: \S+( AM)?–\S+( AM)? is inside a running timer with no device recorded as its owner\. Save or stop the timer first, then log this time\.$/);
    expect(text).not.toMatch(/take over/i);
    // The takeover agrees that there is nothing to take over; Quick Save (the suggested Save) accepts this timer.
    expect(await page.evaluate(() => getActiveTimerOwnerSnapshot())).toBeNull();
    expect(await page.evaluate(() => timerStateOwnedByCurrentAccount() && !(timerOwnerDeviceId && timerOwnerDeviceId !== syncedDeviceId))).toBe(true);
    expect(await rows(world, uid)).toEqual([]);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 0, block: 30 });
    await page.evaluate(() => { timerOwnerDeviceId = syncedDeviceId; });
    expect(await quickRetro(page, 'Call', hhmm(10), hhmm(20))).toBe(true);
    expect(await rows(world, uid)).toEqual([W(0, 10), W(10, 20, 'Call')]);
  });
  test('N1 the auto-logged block before a cut window carries the same plan flag as a Stop (on plan), whatever its energy', async ({ page }) => {
    const uid = 'o2', world = await emulator.fresh(rules);
    await startAt0(page, world, uid, device, async p => {
      expect(await act(p, "logCommonActivity('Scrolling', 'distraction', 30)")).not.toBeNull();
      await settle(p);
    });
    await ping(page, world, uid, 30);
    await at(page, 40);
    expect(await quickRetro(page, 'Meeting', hhmm(20), hhmm(35))).toBe(true);
    const carved = (await rowsWithPlan(world, uid)).find(row => row.a === 'Writing');
    expect(carved).toMatchObject({ s: 0, e: 20, energy: 'distraction', onPlan: true });
    await stopAt(page, 50);
    const stopped = (await rowsWithPlan(world, uid)).find(row => row.a === 'Writing' && row.s === 35);
    expect(stopped).toMatchObject({ e: 50, onPlan: true });
  });
});
