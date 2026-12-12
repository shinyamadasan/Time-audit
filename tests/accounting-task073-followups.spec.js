// TASK-073: follow-ups from the independent reviews of TASK-072 and TASK-069 (next train after release-rc1).
//
//  Item 1  Editing an existing entry to equal start and end times was read as 24 h (end <= start crosses midnight from
//          the entry's own day). Equal times are now refused in the edit (single and merged block); a genuine edited
//          overnight block still crosses midnight from its own day (DECISIONS #54).
//  Item 2  Takeover by another device, take back here, then Undo of a cut window: the local cursor was back, so the
//          Undo was sent and the coordinator held it ("Not applied: another device changed this first. Kept for
//          review"). It is now the clean UNDO_SESSION_MOVED refusal before anything is queued: nothing written, no
//          queue item. An Undo of an action taken after the take back still works.
//  (Item 3, the abandoned scheduled block's review row, is in c1-scheduled-autolog-coverage.spec.js, which has the
//  earlier-build harness that produces that state.)
//
// Integrated production coordinator, real Firebase SDK and the loopback-only RTDB emulator; synthetic accounts.
// T073_RUNTIME_REF=<sha> serves that commit's runtime as "this build" (proves which cases fail before the fix; see
// TEST_REPORT.md TASK-073 for the result on cdac4f7).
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
  { name: 'phone', device: 't073-phone', use: { viewport: { width: 390, height: 844 }, userAgent: PHONE_UA } },
  { name: 'PC', device: 't073-pc', use: { viewport: { width: 1366, height: 900 } } },
];
let emulator, server, url, runtime = null;
const RUNTIME_REF = process.env.T073_RUNTIME_REF || null;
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
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-task-073' };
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

const idle = async (page, world, uid, now, device) => {
  await world.seed(`rooms/uid_${uid}`, { breakState: { active: false } });
  await open(page, world, uid, { now, device });
};
const EDIT_EMPTY = (start, end) => `Not saved: ${start}–${end} is an empty time window. Set a start and an end time, or delete the entry instead.`;
// Open the edit form of the entry (single: its id; merged: every id of the displayed block), type a window, Save.
async function editTo(page, ids, start, end) {
  await quiet(page);
  const result = await act(page, `(() => { const ids = ${JSON.stringify(ids.map(String))};
    const list = ids.map(id => entries.find(e => !e.deleted && String(e.id) === id));
    if (list.length > 1) openEditMergedEntry(ids.join(','), list[0].tsStart, list.at(-1).ts); else openEditEntry(list[0].id);
    document.getElementById('retro-start').value = ${JSON.stringify(start)};
    document.getElementById('retro-end').value = ${JSON.stringify(end)}; return saveRetroEntry(); })()`);
  await settle(page);
  return result;
}
const entryIds = async (world, uid) => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {})
  .filter(row => row && !row.deleted).sort((x, y) => x.tsStart - y.tsStart).map(row => row.id);
const formOpen = page => page.evaluate(() => document.getElementById('retro-overlay').classList.contains('open'));

// ── Item 1. An edit never reads equal times as 24 h ─────────────────────────────────────────────────────────────
for (const role of ROLES) test.describe(`TASK-073 item 1 edit to equal times (${role.name})`, () => {
  test.use(role.use);
  const device = role.device, id = role.name === 'PC' ? 'p' : 'm';

  test('single entry: an edit to 09:30–09:30 is refused and changes nothing (was: 24 h ending tomorrow); a real edit then saves', async ({ page }) => {
    const uid = `e1${id}`, world = await emulator.fresh(rules);
    await idle(page, world, uid, T0 + 60 * MIN, device);
    expect(await retroModal(page, 'Meeting', '09:00', '09:30')).not.toBe(false);
    expect(await rows(world, uid)).toEqual([W(0, 30, 'Meeting')]);
    const before = await world.read(`rooms/uid_${uid}/entries`);
    expect(await editTo(page, await entryIds(world, uid), '09:30', '09:30')).toBe(false);
    expect((await toasts(page)).at(-1)).toBe(EDIT_EMPTY('09:30', '09:30'));
    expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(before);
    expect(await formOpen(page)).toBe(true);
    await sameOnPage(page, world, uid);
    await act(page, 'cancelRetroEdit()');
    expect(await editTo(page, await entryIds(world, uid), '09:00', '09:45')).not.toBe(false);
    expect(await rows(world, uid)).toEqual([W(0, 45, 'Meeting')]);
    await sameOnPage(page, world, uid);
  });
  test('merged block: an edit of the ×2 block to 09:10–09:10 is refused; both entries stay', async ({ page }) => {
    const uid = `e2${id}`, world = await emulator.fresh(rules);
    await idle(page, world, uid, T0 + 60 * MIN, device);
    expect(await retroModal(page, 'Meeting', '09:00', '09:20')).not.toBe(false);
    expect(await retroModal(page, 'Meeting', '09:20', '09:40')).not.toBe(false);
    expect(await rows(world, uid)).toEqual([W(0, 20, 'Meeting'), W(20, 40, 'Meeting')]);
    const before = await world.read(`rooms/uid_${uid}/entries`);
    expect(await editTo(page, await entryIds(world, uid), '09:10', '09:10')).toBe(false);
    expect((await toasts(page)).at(-1)).toBe(EDIT_EMPTY('09:10', '09:10'));
    expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(before);
    await sameOnPage(page, world, uid);
  });
});

test.describe('TASK-073 item 1 control (PC)', () => {
  test.use(ROLES[1].use);
  test('a genuine overnight edit still crosses midnight from the entry\'s own day (22:00–23:00 edited to 23:00–01:00)', async ({ page }) => {
    const uid = 'e3', world = await emulator.fresh(rules);
    await idle(page, world, uid, clock('23:59'), ROLES[1].device);
    expect(await retroModal(page, 'Late work', '22:00', '23:00')).not.toBe(false);
    await setNow(page, clock('10:00', NEXT));
    expect(await editTo(page, await entryIds(world, uid), '23:00', '01:00')).not.toBe(false);
    expect(await rows(world, uid, clock('00:00', NEXT))).toEqual([{ a: 'Late work', s: -60, e: 0 }, { a: 'Late work', s: 0, e: 60 }]);
    await sameOnPage(page, world, uid);
  });
});

// ── Item 2. Takeover, take back, Undo: the clean refusal, before anything is queued ─────────────────────────────
const undoCommands = page => page.evaluate(() => { const state = accountingCoordinator().snapshot();
  return [...state.history, ...state.queue].filter(op => op.input?.name === 'undo').map(op => [op.phase, op.hold?.reason || op.reason || null]); });
test('item 2: phone cut at 40, PC takeover 41, phone takes back 42, phone Undo is refused with nothing queued; a later cut still undoes', async ({ browser }) => {
  const uid = 'u20', world = await emulator.fresh(rules);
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
    await setNow(phone, T0 + 42 * MIN);
    await expect.poll(() => phone.evaluate(device => timerOwnerDeviceId === device, ROLES[1].device)).toBe(true);
    expect(await act(phone, 'takeOverActiveTimer()')).toBe(true);
    await settle(phone);
    await expect.poll(async () => (await timerOf(world, uid))?.ownerDeviceId).toBe(ROLES[0].device);
    await quiet(phone);
    // The local cursor is back (owner, task, session, cursor), so only the server timer tells the session moved on.
    expect(await phone.evaluate(() => !!undoCursorTarget(lastUndoAction?.timerCursor))).toBe(true);
    const before = { entries: await world.read(`rooms/uid_${uid}/entries`), timer: await timerOf(world, uid) };
    await undoRefused(phone);
    expect({ entries: await world.read(`rooms/uid_${uid}/entries`), timer: await timerOf(world, uid) }).toEqual(before);
    expect(await undoCommands(phone)).toEqual([]);
    expect(await phone.evaluate(() => [accountingCoordinator().snapshot().queue.length, accountingReviewItems().length,
      !!document.getElementById('accounting-review')?.hidden || !document.getElementById('accounting-review')])).toEqual([0, 0, true]);
    expect(await rows(world, uid)).toEqual([W(0, 20), W(20, 35, 'Meeting')]);
    // An action taken after the take back has its own receipt: its Undo is exact.
    await at(phone, 44);
    expect(await quickRetro(phone, 'Call', hhmm(40), hhmm(43))).toBe(true);
    expect(await rows(world, uid)).toEqual([W(0, 20), W(20, 35, 'Meeting'), W(35, 40), W(40, 43, 'Call')]);
    await at(phone, 45);
    await undo(phone);
    expect(await cursorOf(world, uid)).toEqual({ running: true, task: 35, block: 35 });
    expect(await undoCommands(phone)).toEqual([['local-applied', null]]);
    await stopAt(phone, 50);
    const list = await rows(world, uid);
    expect(list).toEqual([W(0, 20), W(20, 35, 'Meeting'), W(35, 50)]);
    expect(covered(list)).toBe(50);
    for (const page of [phone, pc]) await sameOnPage(page, world, uid);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
