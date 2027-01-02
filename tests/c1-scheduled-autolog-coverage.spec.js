// C-1 (2026-12-11 review of TASK-068), fixed by TASK-069: the scheduled auto-log must never write a block over time
// the SERVER already holds as confirmed. At 7e86d4a the auto-log was captured on the first render, before this device
// had loaded its confirmed entries, and the send-time `scheduled-log` reducer only checked the block's own id, never
// coverage: a 10 h scheduled block was written on top of 6 h of confirmed manual time of the same activity (60%
// coverage, above the 50% gate). TASK-065/066 added a send-time coverage check behind the auto-settle kill switch.
// TASK-069: the producer waits for confirmed time loaded in THIS session (scheduledAutoLogReady), the send-time check
// runs regardless of the kill switch (and holds the block if it cannot run), and "Auto-logged" is shown only for a
// block that is actually in entries.
//
// Integrated production coordinator, real Firebase SDK and the loopback-only RTDB emulator; synthetic accounts.
// Investigation: D:/ChronaSenseResearch/C1_AUTOLOG_INVESTIGATION_20261211.md
// Expected results on older builds (TEST_REPORT.md, TASK-069): at 7e86d4a the three C-1 cases, ordering, toast,
// kill-switch, send-time race and guard-unavailable cases fail; at 5aae802 (TASK-066) ordering, toast, kill-switch
// (both), and guard-unavailable fail.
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
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = readFileSync(path.join(root, 'firebase.rules.json'), 'utf8');
const allowed = new Set([...computeClosure({ rootDir: root }).files, 'sw.js']);
const MIN = 60000, HOUR = 60 * MIN;
const DAY = '2026-10-28';                                  // a Wednesday
const at = hhmm => Date.parse(`${DAY}T${hhmm}:00Z`);       // the account's timezone is UTC
const DUE = at('18:01');                                   // the 08:00-18:00 slot ended a minute ago
const BEFORE = at('17:00');                                // the slot has not ended yet
const AUTO_ID = `tpllog_shift_${DAY}`;
const KILL_SWITCH = 'ta3-accounting-flag-no-auto-settle';
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const ROLES = [
  { name: 'phone', device: 'c1-phone', use: { viewport: { width: 390, height: 844 }, userAgent: PHONE_UA } },
  { name: 'PC', device: 'c1-pc', use: { viewport: { width: 1366, height: 900 } } },
];
let emulator, server, url;
// TASK-069 rework 2: `runtime` = a commit whose runtime bytes the same origin serves (an earlier build on this device's
// storage), or null for this build. Read from git, as accounting-stale-command.spec.js does (CI checks out full history).
// C1_RUNTIME_REF=<sha> serves that commit's runtime as "this build" (used to prove a regression test fails before its fix).
let runtime = null;
const RUNTIME_REF = process.env.C1_RUNTIME_REF || null;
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
    const body = runtime || RUNTIME_REF ? runtimeFile(runtime || RUNTIME_REF, file) : allowed.has(file) ? readFileSync(path.join(root, file)) : null;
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

async function open(page, world, uid, { now = DUE, cached = null, device = 'c1-device', killSwitch = false, templates = [template] } = {}) {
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
  await page.addInitScript(({ uid, templates, cached, now, device, killSwitch, flag }) => {
    if (location.protocol !== 'http:') return;
    // Each page load of this test sets its own wall clock; the device's storage persists across loads.
    localStorage.setItem('__proof-now', String(now));
    const RealDate = Date, clock = () => Number(localStorage.getItem('__proof-now'));
    window.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock()])); } static now() { return clock(); } };
    sessionStorage.setItem('ta3-session-started', '1');
    // Every toast text this page shows, from the first render on.
    window.__toasts = [];
    new MutationObserver(() => {
      const text = document.getElementById('toast')?.textContent?.trim();
      if (text && window.__toasts.at(-1) !== text) window.__toasts.push(text);
    }).observe(document, { childList: true, subtree: true, characterData: true });
    if (!localStorage.getItem('__proof-seeded')) {
      localStorage.setItem('__proof-seeded', '1');
      localStorage.setItem('ta3-onboarded', '1'); localStorage.setItem('ta3-device-id', device);
      localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'UTC', intervalMin: 30, sleepSetupDone: true, presets: [], templates }));
      localStorage.setItem(`ta3-tz:uid_${uid}`, 'UTC');
      // An upgraded device keeps the previous version's entry cache; a new device has none.
      if (cached) localStorage.setItem(`ta3-entries:uid_${uid}`, JSON.stringify(cached));
      if (killSwitch) localStorage.setItem(flag, '1');
    }
  }, { uid, templates, cached, now, device, killSwitch, flag: KILL_SWITCH });
  await page.goto(url);
  await page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner && _timeAckOnline?.online, `uid_${uid}`);
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
}
const setNow = (page, now) => page.evaluate(value => localStorage.setItem('__proof-now', String(value)), now);

// Drain until nothing is left to send. A held or conflicting item (e.g. a block archived as covered) is settled
// for this purpose; it is reported in `order`, not waited on.
async function settle(page) {
  await expect.poll(async () => page.evaluate(async () => {
    await accountingCoordinator().drain();
    return accountingCoordinator().snapshot().queue.filter(op => !op.hold && op.phase !== 'conflict').length;
  }), { timeout: 25_000, message: 'unsettled: ' + JSON.stringify(await commands(page).catch(() => null)) }).toBe(0);
  return commands(page);
}
const commands = page => page.evaluate(() => {
  const coordinator = accountingCoordinator(), state = coordinator.snapshot();
  return {
    history: state.history.map(op => [op.input?.name, op.phase, op.appliedGeneration ?? null, op.resolution ?? null]),
    queue: state.queue.map(op => [op.input?.name, op.phase, op.reason, op.resolution ?? null]),
    captured: coordinator.captures(roomCode).map(item => item.captured.input?.name),
  };
});
const scheduledCommands = order => [...order.history, ...order.queue].filter(([name]) => name === 'scheduled-log')
  .concat(order.captured.filter(name => name === 'scheduled-log').map(name => [name, 'captured']));
const liveEntries = async (world, uid) => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {}).filter(entry => entry && !entry.deleted);
const loggedMinutes = entries => entries.reduce((sum, entry) => sum + (entry.ts - entry.tsStart) / MIN, 0);
// The toast's text, without its action button ("Undo").
const autoToasts = page => page.evaluate(() => window.__toasts.filter(text => text.startsWith('Auto-logged')).map(text => text.replace(/Undo$/, '')));
const localAuto = (page, id = AUTO_ID) => page.evaluate(value => entries.filter(entry => !entry.deleted && String(entry.id) === value).length, id);

async function expectNoOverCount(page, world, uid, order) {
  const server = await liveEntries(world, uid);
  const detail = JSON.stringify({ order, server: server.map(entry => [entry.id, entry.tsStart, entry.ts]) });
  expect(server.some(entry => String(entry.id) === AUTO_ID), `server holds the scheduled block over confirmed time: ${detail}`).toBe(false);
  expect(loggedMinutes(server), detail).toBe(360);
  expect(await localAuto(page)).toBe(0);
}
// Tick the real heartbeat until the uncovered slot's block is on the server.
async function loggedOnce(page, world, uid) {
  await expect.poll(async () => {
    await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
    return (await liveEntries(world, uid)).filter(entry => String(entry.id) === AUTO_ID).length;
  }, { timeout: 25_000 }).toBe(1);
  const order = await settle(page);
  const server = await liveEntries(world, uid);
  expect(server.map(entry => [entry.id, entry.tsStart, entry.ts])).toEqual([[AUTO_ID, at('08:00'), at('18:00')]]);
  expect(loggedMinutes(server)).toBe(10 * HOUR / MIN);
  expect(await localAuto(page)).toBe(1);
  return order;
}
// The block the producer builds for this occurrence, built by the page's own helpers. Staged directly, it stands for a
// block the producer decided on before the server changed (the send-time race the write boundary must catch).
const stageBlockDirectly = page => page.evaluate(async day => {
  const tpl = settings.templates[0], range = templateSlotRange(tpl, day);
  const entry = { id: autoTemplateEntryId(tpl, day), ts: range.tsEnd, tsStart: range.tsStart, updatedAt: Date.now(),
    blockIntervalMin: Math.round((range.tsEnd - range.tsStart) / 60000), date: toDateKey(new Date(range.tsStart)),
    activity: canonicalizeActivityInput(tpl.activity), energy: tpl.energy, onPlan: true, retro: false,
    autoLogged: true, scheduledAutoLog: true, templateId: tpl.id };
  entry.category = getBucket(entry); entry.originalLabel = entry.energy || null; validateEntry(entry);
  return applyAutoTemplateEntries([entry], { notify: true });
}, DAY);
// Hydrated before the slot ends with an empty server; then another device logs the manual entry and the slot ends.
async function hydratedThenCovered(page, world, uid, options) {
  await world.seed(`rooms/uid_${uid}`, room(uid, []));
  await open(page, world, uid, { now: BEFORE, ...options });
  await settle(page);
  await world.seed(`rooms/uid_${uid}/entries/e_${manual.id}`, manual);
  await setNow(page, DUE);
}

for (const role of ROLES) test.describe(`C-1 scheduled auto-log over server-confirmed time (${role.name})`, () => {
  test.use(role.use);
  const device = role.device;

  test('device-empty (second device / fresh sign-in): manual entry only on the server', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid));
    await open(page, world, uid, { device });
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
  });

  test('upgraded device: the previous version cached the manual entry (also on the server)', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid));
    await open(page, world, uid, { cached: [manual], device });
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
  });

  test('warm restart, stale cache: another device logged the manual entry while this one was closed', async ({ context }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid, []));
    const first = await context.newPage();
    await open(first, world, uid, { now: BEFORE, device });
    await settle(first);
    expect(await first.evaluate(() => !!accountingCoordinator().snapshot().committed)).toBe(true);
    await first.close();
    // The other device's confirmed write, while this device is closed.
    await world.seed(`rooms/uid_${uid}/entries/e_${manual.id}`, manual);
    const page = await context.newPage();
    await open(page, world, uid, { now: DUE, device });
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
    // The previous session's committed projection did not open the gate: nothing was even captured.
    expect(scheduledCommands(order), JSON.stringify(order)).toEqual([]);
  });

  // Control (passes at 7e86d4a too): the device already holds the confirmed entry in its committed projection.
  test('warm restart, current cache: the device already holds the manual entry (not affected)', async ({ context }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid));
    const first = await context.newPage();
    await open(first, world, uid, { now: BEFORE, device });
    await settle(first);
    expect(await first.evaluate(id => entries.some(entry => entry.id === id), manual.id)).toBe(true);
    await first.close();
    const page = await context.newPage();
    await open(page, world, uid, { now: DUE, device });
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
  });

  // Invariant (passes at 7e86d4a and after): a genuinely uncovered slot is still logged, exactly once, after this
  // session's confirmed read, with a truthful "Auto-logged" toast.
  test('a genuinely uncovered slot is still logged exactly once, after the confirmed read, with its toast', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid, []));
    await open(page, world, uid, { device });
    const order = await loggedOnce(page, world, uid);
    const names = order.history.map(([name]) => name);
    expect(names.indexOf('hydrate-accounting'), JSON.stringify(order)).toBeGreaterThanOrEqual(0);
    expect(names.indexOf('scheduled-log'), JSON.stringify(order)).toBeGreaterThan(names.indexOf('hydrate-accounting'));
    expect(order.history.filter(([name]) => name === 'scheduled-log').map(([, phase]) => phase)).toEqual(['local-applied']);
    await expect.poll(() => autoToasts(page)).toEqual(['Auto-logged · Scribe shift · 10h']);
    // Idempotent: more heartbeats and reloads add nothing.
    await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
    await page.reload();
    await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
    await settle(page);
    await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
    expect((await liveEntries(world, uid)).filter(entry => String(entry.id) === AUTO_ID).length).toBe(1);
  });

  test('fresh device: the first applied command is the confirmed read; a covered block is never captured', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid));
    await open(page, world, uid, { device });
    const order = await settle(page);
    await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
    const after = await commands(page);
    expect(after.history[0]?.[0], JSON.stringify(after)).toBe('hydrate-accounting');
    expect(scheduledCommands(after), JSON.stringify(after)).toEqual([]);
    await expectNoOverCount(page, world, uid, order);
  });

  test('toast truth: no "Auto-logged" toast for a block that was not logged', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid));
    await open(page, world, uid, { device });
    const order = await settle(page);
    await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); await new Promise(r => setTimeout(r, 300)); });
    expect(await autoToasts(page), JSON.stringify(order)).toEqual([]);
    await expectNoOverCount(page, world, uid, order);
  });

  test('kill switch on, fresh device: confirmed time still wins, nothing is written', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid));
    await open(page, world, uid, { device, killSwitch: true });
    // (7e86d4a predates the switch; there auto-settle does not exist at all.)
    expect(await page.evaluate(() => typeof accountingAutoSettle === 'function' && accountingAutoSettle())).toBe(false);
    const order = await settle(page);
    await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
    await expectNoOverCount(page, world, uid, order);
    expect(await autoToasts(page)).toEqual([]);
  });

  test('send-time race: a block staged before the server gained the manual entry is archived, not written', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await hydratedThenCovered(page, world, uid, { device });
    expect(await stageBlockDirectly(page)).toBe(false);
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
    expect(scheduledCommands(order).map(([, phase, , resolution]) => [phase, resolution]), JSON.stringify(order))
      .toEqual([['fenced-reconciled', 'superseded-command']]);
    expect(await autoToasts(page)).toEqual([]);
  });

  test('send-time race with the kill switch on: retained as a conflict, never written', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await hydratedThenCovered(page, world, uid, { device, killSwitch: true });
    expect(await stageBlockDirectly(page)).toBe(false);
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
    expect(order.queue.filter(([name]) => name === 'scheduled-log').map(([, phase, reason]) => [phase, reason]), JSON.stringify(order))
      .toEqual([['conflict', 'scheduled-slot-covered']]);
    expect(await autoToasts(page)).toEqual([]);
  });

  test('send-time coverage cannot be checked: the block waits, never written blindly', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await hydratedThenCovered(page, world, uid, { device });
    await page.evaluate(() => { window.__timerCommand = globalThis.TimerCommand; globalThis.TimerCommand = undefined; });
    expect(await stageBlockDirectly(page)).toBe(false);
    const waiting = await commands(page);
    expect(waiting.queue.filter(([name]) => name === 'scheduled-log').map(([, , reason]) => reason), JSON.stringify(waiting))
      .toEqual(['scheduled-coverage-unavailable']);
    expect((await liveEntries(world, uid)).some(entry => String(entry.id) === AUTO_ID)).toBe(false);
    await page.evaluate(() => { globalThis.TimerCommand = window.__timerCommand; });
    const order = await settle(page);
    await expectNoOverCount(page, world, uid, order);
  });

  test('offline then online: a block captured offline is checked against the server when sent (covered -> not written)', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid, []));
    await open(page, world, uid, { now: BEFORE, device });
    await settle(page);
    await page.evaluate(() => firebase.database().goOffline());
    await page.context().setOffline(true);
    await setNow(page, DUE);
    // Another device logs the manual entry while this one is offline; this device's view does not have it.
    await world.seed(`rooms/uid_${uid}/entries/e_${manual.id}`, manual);
    await page.evaluate(async () => { autoLogHeartbeatTick(); await new Promise(r => setTimeout(r, 500)); });
    expect((await liveEntries(world, uid)).some(entry => String(entry.id) === AUTO_ID)).toBe(false);
    await page.context().setOffline(false);
    await page.evaluate(() => firebase.database().goOnline());
    const order = await settle(page);
    await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
    await expectNoOverCount(page, world, uid, order);
    expect(await autoToasts(page)).toEqual([]);
  });

  test('offline then online: a genuinely uncovered slot that ended offline is logged exactly once', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid, []));
    await open(page, world, uid, { now: BEFORE, device });
    await settle(page);
    await page.evaluate(() => firebase.database().goOffline());
    await page.context().setOffline(true);
    await setNow(page, DUE);
    await page.evaluate(async () => { autoLogHeartbeatTick(); await new Promise(r => setTimeout(r, 500)); });
    expect((await liveEntries(world, uid)).some(entry => String(entry.id) === AUTO_ID)).toBe(false);
    await page.context().setOffline(false);
    await page.evaluate(() => firebase.database().goOnline());
    await loggedOnce(page, world, uid);
  });
});

// Two devices (phone and PC), both due at the same time.
for (const covered of [false, true]) {
  test(`two devices both due: ${covered ? 'covered slot -> no block on either' : 'exactly one block'}`, async ({ browser }) => {
    const uid = covered ? 'bob' : 'alice', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid, covered ? [manual] : []));
    const contexts = await Promise.all(ROLES.map(role => browser.newContext({ ...role.use, serviceWorkers: 'block' })));
    try {
      for (const context of contexts) await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
      const pages = await Promise.all(contexts.map(context => context.newPage()));
      await Promise.all(pages.map((page, index) => open(page, world, uid, { device: ROLES[index].device })));
      for (let round = 0; round < 3; round++) {
        await Promise.all(pages.map(page => page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); })));
      }
      const orders = [];
      for (const page of pages) orders.push(await settle(page));
      // Nothing is left retained: a device whose block lost the race settles it (archived), it never blocks.
      for (const order of orders) expect(order.queue, JSON.stringify(orders)).toEqual([]);
      const scheduled = orders.flatMap(order => scheduledCommands(order).map(([, phase, , resolution]) => [phase, resolution]));
      if (covered) expect(scheduled, JSON.stringify(orders)).toEqual([]);
      else expect(scheduled.filter(([phase]) => phase === 'local-applied').length, JSON.stringify(orders)).toBeGreaterThanOrEqual(1);
      test.info().annotations.push({ type: 'scheduled-commands', description: JSON.stringify(scheduled) });
      const server = await liveEntries(world, uid);
      expect(server.filter(entry => String(entry.id) === AUTO_ID).length).toBe(covered ? 0 : 1);
      expect(loggedMinutes(server)).toBe(covered ? 360 : 600);
      for (const page of pages) {
        await expect.poll(async () => { await settle(page); return localAuto(page); }, { timeout: 25_000 }).toBe(covered ? 0 : 1);
      }
    } finally {
      await Promise.all(contexts.map(context => context.close()));
    }
  });
}

// ── TASK-069 rework 1 (review MF-1, SF-1, SF-3): the two-devices-due race, forced deterministically ─────────────────
// When THIS device's scheduled-log PATCH leaves, the other device's block for the same occurrence is put on the server
// first (seeded as admin), in the shape the scenario needs; then the PATCH continues (refused by the CAS rule) or is
// lost on the network. No timing dependence: the interception decides the order.
// Expected on older builds (TEST_REPORT.md, TASK-069 rework 1): at 5aae802 every case fails; at 247186f the
// unchanged-winner case passes and the edited / deleted / lost-PATCH / kill-switch / backup cases fail (the losing
// device stays jammed: "Keep server version" ends in `cancelling / captured-fact-needs-resolution`).
const evening = { id: 'evening', activity: 'Evening review', energy: 'light', startTime: '18:30', endTime: '19:30',
  days: [3], enabled: true, autoLog: true };
const EVENING_ID = `tpllog_evening_${DAY}`;
const DUE2 = at('19:31');                                  // the 18:30-19:30 slot ended a minute ago
const WINNER = 'winnerDevice0001';

// winner: 'same' = the other device's block as it landed (revision 1); 'edit' = the user then trimmed it on that device
// (revision 2, 08:00-17:00); 'delete' = the user then deleted it there (revision 2, tombstone). lost: the PATCH never
// reaches the server (a flaky phone): no inline re-read, the next drain finds the winner.
async function raceOnPatch(page, world, uid, { winner = 'same', lost = false } = {}) {
  const seen = [];
  await page.route(target => target.pathname.startsWith(`/rooms/uid_${uid}`), async route => {
    const request = route.request();
    if (request.method() !== 'PATCH') return route.continue();
    const body = JSON.parse(request.postData() || '{}');
    const key = Object.keys(body).find(item => item.startsWith('entries/') && String(body[item]?.id || '') === AUTO_ID);
    if (!key || seen.length) return route.continue();
    const record = JSON.parse(JSON.stringify(body[key]));
    record._csWrite = { ...record._csWrite, operationId: WINNER };
    if (winner !== 'same') {
      record._csWrite = { ...record._csWrite, baseExists: true, baseRevision: 1, revision: 2 };
      record.updatedAt = at('18:30');
      if (winner === 'edit') { record.ts = at('17:00'); record.blockIntervalMin = 540; }
      if (winner === 'delete') record.deleted = true;
    }
    seen.push({ key, mine: body[key]._csWrite, winner: record._csWrite });
    await world.seed(`rooms/uid_${uid}/${key}`, record);
    return lost ? route.abort('failed') : route.continue();
  });
  return seen;
}
const serverShift = async (world, uid) => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {})
  .filter(entry => entry && String(entry.id) === AUTO_ID);
// The commands for THIS occurrence (the shift block), not the later evening block.
const shiftHistory = page => page.evaluate(id => [...accountingCoordinator().snapshot().history, ...accountingCoordinator().snapshot().queue]
  .filter(op => op.input?.name === 'scheduled-log' && op.input.observation?.facts?.entry?.id === id).map(op => [op.phase, op.resolution ?? null]), AUTO_ID);
// Tick the producer and drain until the later, genuinely uncovered evening block is on the server (or give up).
async function eveningLogged(page, world, uid, rounds = 12) {
  let logged = 0;
  for (let i = 0; i < rounds && !logged; i++) {
    await page.evaluate(async () => { try { await requestAccountingRefresh(); } catch {} autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
    logged = (await liveEntries(world, uid)).filter(entry => String(entry.id) === EVENING_ID).length;
    if (!logged) await page.waitForTimeout(250);
  }
  return logged;
}
// Hydrated before the slot ends; the race is armed; the slot ends and this device's block is sent.
async function loseTheRace(page, world, uid, { killSwitch = false, ...race } = {}) {
  await world.seed(`rooms/uid_${uid}`, room(uid, []));
  await open(page, world, uid, { now: BEFORE, killSwitch, templates: [template, evening] });
  await settle(page);
  const seen = await raceOnPatch(page, world, uid, race);
  await setNow(page, DUE);
  await page.evaluate(async () => { autoLogHeartbeatTick(); await new Promise(resolve => setTimeout(resolve, 200)); await accountingCoordinator().drain(); });
  await page.evaluate(async () => { await accountingCoordinator().drain(); });
  expect(seen.length, JSON.stringify(seen)).toBe(1);
  return seen;
}
// The jam the review found: the losing block holds the queue head; a later uncovered block is not sent.
async function expectJammed(page, world, uid) {
  const jam = await commands(page);
  expect(jam.queue[0]?.[0], JSON.stringify(jam)).toBe('scheduled-log');
  expect(['unknown', 'conflict'], JSON.stringify(jam)).toContain(jam.queue[0][1]);
  await setNow(page, DUE2);
  expect(await eveningLogged(page, world, uid, 3), JSON.stringify(await commands(page))).toBe(0);
  expect(await page.evaluate(() => accountingKeepServerOffered())).toBe(true);
}
async function keepServer(page) {
  return page.evaluate(async () => {
    const head = accountingCoordinator().snapshot().queue[0];
    await timeAckUserAction('keep-server', head.id);
    return { id: head.id, entry: head.input.observation.facts.entry.id };
  });
}
// After the loser settled: the server holds the winner's record unchanged (never the loser's, never two), nothing is
// retained, the later evening block logs exactly once, and a reload changes nothing.
async function expectSettledToWinner(page, world, uid, seen, { resolution, edited }) {
  const order = await settle(page);
  expect(retained(order), JSON.stringify(order)).toEqual([]);
  expect(await shiftHistory(page), JSON.stringify(order)).toEqual([['fenced-reconciled', resolution]]);
  const shift = await serverShift(world, uid);
  expect(shift.length).toBe(1);
  expect(shift[0]._csWrite, JSON.stringify(shift)).toEqual(seen[0].winner);
  if (edited === 'edit') expect([shift[0].tsStart, shift[0].ts]).toEqual([at('08:00'), at('17:00')]);
  expect(!!shift[0].deleted).toBe(edited === 'delete');
  // This device shows the server's version of the occurrence.
  const local = await page.evaluate(id => entries.filter(entry => String(entry.id) === id).map(entry => [entry.ts, !!entry.deleted]), AUTO_ID);
  if (edited === 'delete') expect(local.filter(([, deleted]) => !deleted)).toEqual([]);
  else expect(local).toEqual([[edited === 'edit' ? at('17:00') : at('18:00'), false]]);
  await setNow(page, DUE2);
  expect(await eveningLogged(page, world, uid), JSON.stringify(await commands(page))).toBe(1);
  const toasts = await autoToasts(page);
  await page.reload();
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
  await settle(page);
  await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
  const after = await commands(page);
  expect(retained(after), JSON.stringify(after)).toEqual([]);
  expect((await serverShift(world, uid)).map(entry => entry._csWrite)).toEqual([seen[0].winner]);
  expect((await liveEntries(world, uid)).filter(entry => String(entry.id) === EVENING_ID).length).toBe(1);
  return { order, toasts };
}
// What is still retained: a confirmed read a source listener captured a moment ago is not retained work.
const retained = order => order.queue.filter(([name, phase]) => !(name === 'hydrate-accounting' && phase === 'captured'));
const backupOf = (page, id) => page.evaluate(id => AccountingHistoryArchive.readOriginal(roomCode, id), id);

test.describe('two devices due at once, race forced deterministically', () => {
  test.setTimeout(120_000);

  test('the loser of the race settles automatically when the winner\'s block is unchanged (no toast, nothing retained)', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    const seen = await loseTheRace(page, world, uid);
    const { toasts } = await expectSettledToWinner(page, world, uid, seen, { resolution: 'superseded-command', edited: 'same' });
    // No "Auto-logged" for the block this device lost; the later evening block's toast is truthful.
    expect(toasts).toEqual(['Auto-logged · Evening review · 1h']);
  });

  for (const winner of ['edit', 'delete']) {
    test(`the winner ${winner === 'edit' ? 'edited' : 'deleted'} its block before the loser re-read: Keep server version settles it`, async ({ page }) => {
      const uid = winner === 'edit' ? 'bob' : 'alice', world = await emulator.fresh(rules);
      const seen = await loseTheRace(page, world, uid, { winner });
      await expectJammed(page, world, uid);
      const kept = await keepServer(page);
      expect(kept.entry).toBe(AUTO_ID);
      // The losing block's exact original is on this device, read back, before the server copy became the record.
      expect((await backupOf(page, kept.id))?.input?.observation?.facts?.entry?.id).toBe(AUTO_ID);
      await expectSettledToWinner(page, world, uid, seen, { resolution: 'keep-server', edited: winner });
      // TASK-073 control: the occurrence is on the server (edited or deleted there), so no "Log this time" row.
      expect(await scheduledReview(page)).toEqual([]);
    });
  }

  test('the PATCH was lost on the network and the winner edited its block before the retry: Keep server version settles it', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    const seen = await loseTheRace(page, world, uid, { winner: 'edit', lost: true });
    await page.evaluate(async () => { await accountingCoordinator().drain(); });
    await expectJammed(page, world, uid);
    await keepServer(page);
    await expectSettledToWinner(page, world, uid, seen, { resolution: 'keep-server', edited: 'edit' });
  });

  test('kill switch on: the losing block is never written and Keep server version settles it', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    const seen = await loseTheRace(page, world, uid, { killSwitch: true });
    await expectJammed(page, world, uid);
    await keepServer(page);
    await expectSettledToWinner(page, world, uid, seen, { resolution: 'keep-server', edited: 'same' });
  });

  test('Keep server version whose backup cannot be verified discards nothing and resumes after a reload', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    const seen = await loseTheRace(page, world, uid, { winner: 'edit' });
    await expectJammed(page, world, uid);
    // This browser cannot keep the on-device backup (the copy is not read back).
    await page.evaluate(() => { AccountingHistoryArchive.putOriginal = async () => null; });
    const kept = await keepServer(page);
    const waiting = await commands(page);
    expect(waiting.queue[0], JSON.stringify(waiting)).toEqual(['scheduled-log', 'cancelling', 'archive-unconfirmed', 'keep-server']);
    expect(await page.evaluate(() => accountingBackupFailed())).toBe(true);
    expect((await serverShift(world, uid)).map(entry => entry._csWrite)).toEqual([seen[0].winner]);
    // A reload (storage works again) resumes the retained `cancelling` command on the next drain.
    await page.reload();
    await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
    await expectSettledToWinner(page, world, uid, seen, { resolution: 'keep-server', edited: 'edit' });
    expect((await backupOf(page, kept.id))?.id).toBe(kept.id);
  });

  // The rule behind "Keep server version" for a sent scheduled block, on synthetic commands: not offered while it may
  // still be sent (so a block that may still land is never fenced). Once its permanent fence is confirmed (reconcile runs
  // only then) the server copy is the record whenever the occurrence's key resolves, present or absent (rework 2,
  // re-review SF-A: key absent + slot uncovered no longer jams the device); the exact original is archived and read back
  // first. Only an unresolved key (alias conflict) still refuses.
  test('Keep server version is not offered while a block may still be sent; once fenced, the original is archived first', async ({ page }) => {
    const uid = 'bob', world = await emulator.fresh(rules);
    await world.seed(`rooms/uid_${uid}`, room(uid, []));
    await open(page, world, uid, { now: BEFORE });
    await settle(page);
    const result = await page.evaluate(async ({ id, day, manual }) => {
      const tpl = settings.templates[0], range = templateSlotRange(tpl, day);
      const block = { id, tsStart: range.tsStart, ts: range.tsEnd, activity: tpl.activity, energy: tpl.energy, templateId: tpl.id,
        scheduledAutoLog: true, date: day, updatedAt: range.tsEnd, blockIntervalMin: 600 };
      const sent = (phase, reason = null) => ({ id: 'syntheticUncovered01', owner: roomCode, phase, reason, input: { name: 'scheduled-log', observation: { facts: { entry: block } } },
        proposal: { patch: { [`entries/${id}`]: block }, before: { [`entries/${id}`]: null } } });
      const winner = { ...block, ts: range.tsEnd - 3600000, _csWrite: { v: 1, revision: 2, baseRevision: 1, baseExists: true, operationId: 'winnerDevice0001' } };
      const stale = sent('unknown', 'original-source-changed');
      const alias = { [`e_${id}`]: winner, [id]: { ...winner, ts: range.tsEnd - 1 } };
      let reconciled, unresolved;
      try { reconciled = await reconcileAccountingServer({ entries: {} }, sent('cancelling')) ? 'settled' : 'none'; } catch (error) { reconciled = error.message; }
      const archived = await AccountingHistoryArchive.readOriginal(roomCode, 'syntheticUncovered01');
      try { unresolved = await reconcileAccountingServer({ entries: alias }, { ...sent('cancelling'), id: 'syntheticAlias0001' }) ? 'settled' : 'none'; } catch (error) { unresolved = error.message; }
      return {
        offered: { sealed: accountingKeepServerEligible(sent('sealed')), pending: accountingKeepServerEligible(sent('pending')),
          unconfirmed: accountingKeepServerEligible(sent('unknown', 'write-unconfirmed')), stale: accountingKeepServerEligible(stale) },
        overtaken: { uncovered: scheduledLogOvertaken({ entries: {} }, stale), covered: scheduledLogOvertaken({ entries: { [`e_${manual.id}`]: manual } }, stale),
          occurrence: scheduledLogOvertaken({ entries: { [id]: winner } }, stale), deleted: scheduledLogOvertaken({ entries: { [id]: { ...winner, deleted: true } } }, stale),
          ownLanded: scheduledLogOvertaken({ entries: { [id]: block } }, stale), alias: scheduledLogOvertaken({ entries: alias }, stale) },
        reconciled, archived: JSON.stringify(archived) === JSON.stringify(sent('cancelling')), unresolved,
        aliasArchived: await AccountingHistoryArchive.readOriginal(roomCode, 'syntheticAlias0001') ?? null,
      };
    }, { id: AUTO_ID, day: DAY, manual });
    expect(result).toEqual({
      offered: { sealed: false, pending: false, unconfirmed: false, stale: true },
      overtaken: { uncovered: true, covered: true, occurrence: true, deleted: true, ownLanded: false, alias: false },
      reconciled: 'settled', archived: true, unresolved: 'captured-fact-needs-resolution', aliasArchived: null,
    });
  });

  // SF-1 (documented in DECISIONS #51): under the kill switch a block found covered at send time is a retained
  // conflict at the queue head; later writes wait until "Keep server version", which settles it; then the later
  // uncovered block logs once. It is never written.
  test('kill switch on, covered at send time: later writes wait until Keep server version, then log once', async ({ page }) => {
    const uid = 'alice', world = await emulator.fresh(rules);
    await hydratedThenCovered(page, world, uid, { killSwitch: true, templates: [template, evening] });
    expect(await stageBlockDirectly(page)).toBe(false);
    await settle(page);
    await expectJammed(page, world, uid);
    await keepServer(page);
    const order = await settle(page);
    expect(retained(order), JSON.stringify(order)).toEqual([]);
    expect(await shiftHistory(page), JSON.stringify(order)).toEqual([['fenced-reconciled', 'keep-server']]);
    expect(await eveningLogged(page, world, uid)).toBe(1);
    expect((await serverShift(world, uid)).length).toBe(0);
    // TASK-073 control: the slot is covered (C-1 rule), so the settled block is not offered as "Log this time".
    expect(await scheduledReview(page)).toEqual([]);
  });
});

// ── TASK-069 rework 2 (re-review SF-A): a block fenced on an earlier build whose write never reached the server ───────
// The persisted stuck state is produced by the earlier build itself, served from git on the same origin and device
// storage: the block's PATCH is lost on the network (key absent on the server, slot uncovered), the user presses
// "Keep server version" there (offered for any such head on 247186f, 5aae802 and production 7e86d4a), and the fenced
// command stays `cancelling / captured-fact-needs-resolution` at the queue head. On b81a1e8 it stayed there forever:
// saving and logging waited, the next scheduled block was never sent, and the button did nothing.
// Now, on the first drain after the upgrade, the exact original is archived on this device and read back, then the
// server version (which never had the block) is the record. The block is not confirmed time: it is not on the server,
// not in this device's entries, and not re-logged later. The later uncovered block logs exactly once; a reload changes
// nothing, and neither does a rollback to b81a1e8 afterwards. Expected on b81a1e8 (C1_RUNTIME_REF=b81a1e8): all three
// fail (the head stays `cancelling`, the evening block is never sent).
const headOf = async page => (await commands(page)).queue[0] || null;
async function fencedOnEarlierBuild(page, world, uid, build) {
  runtime = build;
  await world.seed(`rooms/uid_${uid}`, room(uid, []));
  await open(page, world, uid, { now: BEFORE, templates: [template, evening] });
  expect(await page.evaluate(() => typeof scheduledLogOvertaken)).toBe('undefined'); // really the earlier build
  await settle(page);
  const rest = target => target.pathname.startsWith(`/rooms/uid_${uid}`);
  await page.route(rest, route => {
    const request = route.request();
    if (request.method() !== 'PATCH') return route.continue();
    const body = JSON.parse(request.postData() || '{}');
    return Object.values(body).some(value => String(value?.id || '') === AUTO_ID) ? route.abort('failed') : route.continue();
  });
  await setNow(page, DUE);
  await page.evaluate(async () => { autoLogHeartbeatTick(); await new Promise(resolve => setTimeout(resolve, 200)); await accountingCoordinator().drain(); });
  const sent = await headOf(page);
  expect(sent?.[0], JSON.stringify(sent)).toBe('scheduled-log');
  await page.evaluate(async () => { await timeAckUserAction('keep-server', accountingCoordinator().snapshot().queue[0].id); });
  await page.unroute(rest);
  for (let i = 0; i < 3; i++) await page.evaluate(async () => { await accountingCoordinator().drain(); });
  const stuck = await page.evaluate(() => accountingCoordinator().snapshot().queue[0]);
  expect([stuck?.input?.name, stuck?.phase, stuck?.reason, stuck?.resolution], JSON.stringify(await commands(page)))
    .toEqual(['scheduled-log', 'cancelling', 'captured-fact-needs-resolution', 'keep-server']);
  expect(stuck.input.observation.facts.entry.id).toBe(AUTO_ID);
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${stuck.id}`)).toBe(true);
  expect((await serverShift(world, uid)).length).toBe(0);
  return stuck;
}
// Not confirmed time: the abandoned block is nowhere in confirmed or displayed time.
async function notLogged(page, world, uid) {
  expect((await serverShift(world, uid)).length).toBe(0);
  expect(await localAuto(page)).toBe(0);
  expect(await page.evaluate(id => entries.some(entry => String(entry.id) === id), AUTO_ID)).toBe(false);
}

test.describe('TASK-069 rework 2 (SF-A): a block fenced on an earlier build whose write never arrived', () => {
  test.setTimeout(150_000);

  for (const build of ['5aae802', '247186f', '7e86d4a']) {
    test(`fenced on ${build}, key absent and slot uncovered: settles on the first drain after the upgrade, archived and verified first`, async ({ page }) => {
      const uid = 'carol', world = await emulator.fresh(rules);
      const stuck = await fencedOnEarlierBuild(page, world, uid, build);
      runtime = null;
      await page.reload();
      await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
      expect(await page.evaluate(() => typeof scheduledLogOvertaken)).toBe('function'); // really this build now
      // The first drain settles it (the page's own load-time drain may already have).
      await page.evaluate(async () => { await accountingCoordinator().drain(); });
      const first = await commands(page);
      expect(await shiftHistory(page), JSON.stringify(first)).toEqual([['fenced-reconciled', 'keep-server']]);
      expect(await page.evaluate(id => accountingCoordinator().snapshot().queue.some(op => op.id === id), stuck.id), JSON.stringify(first)).toBe(false);
      // The exact original, as the earlier build persisted it, is archived on this device and reads back byte for byte.
      const archived = await backupOf(page, stuck.id);
      expect(JSON.stringify(archived)).toBe(JSON.stringify(stuck));
      await notLogged(page, world, uid);
      expect(await page.evaluate(() => [timeAckBlocks('Saving'), timeAckBlocks('Logging')])).toEqual([false, false]);
      // Unrelated work is no longer blocked: the later, genuinely uncovered block logs exactly once.
      await setNow(page, DUE2);
      expect(await eveningLogged(page, world, uid), JSON.stringify(await commands(page))).toBe(1);
      const settledOrder = await settle(page);
      expect(retained(settledOrder), JSON.stringify(settledOrder)).toEqual([]);
      await notLogged(page, world, uid);
      // A reload changes nothing: settled once, never re-captured or re-sent, the evening block still once.
      await page.reload();
      await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
      await settle(page);
      for (let i = 0; i < 2; i++) await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
      const after = await commands(page);
      expect(retained(after), JSON.stringify(after)).toEqual([]);
      expect(await shiftHistory(page), JSON.stringify(after)).toEqual([['fenced-reconciled', 'keep-server']]);
      await notLogged(page, world, uid);
      const evening = (await liveEntries(world, uid)).filter(entry => String(entry.id) === EVENING_ID);
      expect(evening.map(entry => [entry.tsStart, entry.ts])).toEqual([[at('18:30'), at('19:30')]]);
      expect(JSON.stringify(await backupOf(page, stuck.id))).toBe(JSON.stringify(stuck));
      // Rollback to b81a1e8 (rework 1) on the same storage: the settled command is history there too; nothing is
      // re-sent, nothing blocks, the block stays unlogged and the evening block stays once.
      runtime = 'b81a1e8';
      await page.reload();
      await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
      await settle(page);
      for (let i = 0; i < 2; i++) await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
      const rolledBack = await commands(page);
      expect(retained(rolledBack), JSON.stringify(rolledBack)).toEqual([]);
      expect(await shiftHistory(page), JSON.stringify(rolledBack)).toEqual([['fenced-reconciled', 'keep-server']]);
      await notLogged(page, world, uid);
      expect((await liveEntries(world, uid)).filter(entry => String(entry.id) === EVENING_ID).length).toBe(1);
    });
  }
});
// ── TASK-073 (F-069a; re-review 069c SF-1/SF-2; owner decision M2 Q2) ─────────────────────────────────────────────
// The block settled above (fenced on an earlier build, its write never arrived, its slot uncovered) used to disappear
// without a word, although the earlier build had last told the user its captured time was retained. Its slot is now
// listed once in the review list ("Scheduled block · … was not logged") with "Log this time" / "Don't log", while
// some of it is covered by no session. It is never logged automatically. Expected on cdac4f7 (C1_RUNTIME_REF=cdac4f7):
// both fail (no row). The controls above (occurrence on the server, slot covered) list nothing.
const scheduledReview = page => page.evaluate(() => accountingReviewItems().filter(item => item.reason === 'scheduled-not-logged')
  .map(item => ({ kind: item.kind, span: item.span, gaps: item.gaps, activity: item.activity, loggable: item.loggable })));
const scheduledRow = page => page.locator('#accounting-review .accounting-review-item[data-review-kind="kept-server"]');
test.describe('TASK-073 (F-069a): the abandoned block\'s uncovered slot is offered once, never logged automatically', () => {
  test.setTimeout(150_000);

  for (const choice of ['log', 'skip']) {
    test(`fenced on 7e86d4a, settled after the upgrade: listed with Log this time / Don't log; ${choice === 'log'
      ? 'Log this time logs the slot exactly once' : "Don't log keeps it unlogged"}`, async ({ page }) => {
      const uid = choice === 'log' ? 'dave' : 'erin', world = await emulator.fresh(rules);
      await fencedOnEarlierBuild(page, world, uid, '7e86d4a');
      runtime = null;
      await page.reload();
      await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
      await page.evaluate(async () => { await accountingCoordinator().drain(); });
      expect(await shiftHistory(page), JSON.stringify(await commands(page))).toEqual([['fenced-reconciled', 'keep-server']]);
      await notLogged(page, world, uid);
      const slot = [at('08:00'), at('18:00')];
      expect(await scheduledReview(page)).toEqual([{ kind: 'kept-server', span: slot, gaps: [slot], activity: 'Scribe shift', loggable: true }]);
      await page.evaluate(() => renderTimeAckStatus());
      await expect(scheduledRow(page)).toHaveCount(1);
      await expect(scheduledRow(page)).toContainText('Scheduled block · Scribe shift');
      await expect(scheduledRow(page)).toContainText('was not logged: you kept the saved version');
      await expect(scheduledRow(page)).toContainText('Not covered by any session');
      // Never logged automatically: more producer ticks, drains and a reload change nothing.
      for (let i = 0; i < 3; i++) await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
      await page.reload();
      await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
      await settle(page);
      await notLogged(page, world, uid);
      expect((await liveEntries(world, uid)).filter(entry => entry.activity === 'Scribe shift')).toEqual([]);
      expect((await scheduledReview(page)).length).toBe(1);
      await page.evaluate(() => renderTimeAckStatus());
      const button = name => scheduledRow(page).getByRole('button', { name, exact: true });
      if (choice === 'log') {
        await button('Log this time').click();
        await button('Confirm log').click();
        await expect.poll(async () => (await liveEntries(world, uid)).filter(entry => entry.activity === 'Scribe shift')
          .map(entry => [entry.tsStart, entry.ts]), { timeout: 25_000 }).toEqual([slot]);
        await settle(page);
      } else {
        await button("Don't log").click();
        await button("Confirm don't log").click();
      }
      await expect(scheduledRow(page)).toHaveCount(0);
      expect(await scheduledReview(page)).toEqual([]);
      // Once: after a reload it is not listed again, and the slot is logged exactly once (or not at all).
      await page.reload();
      await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
      await settle(page);
      for (let i = 0; i < 2; i++) await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
      expect(await scheduledReview(page)).toEqual([]);
      const shift = (await liveEntries(world, uid)).filter(entry => entry.activity === 'Scribe shift').map(entry => [entry.tsStart, entry.ts]);
      expect(shift).toEqual(choice === 'log' ? [slot] : []);
      // The scheduled occurrence itself is still never written (the logged time is a plain entry of that slot).
      expect((await serverShift(world, uid)).length).toBe(0);
      expect(retained(await commands(page))).toEqual([]);
    });
  }
});
// ── release-rc2 (TASK-073 review SF-1, SF-2) ─────────────────────────────────────────────────────────────────────
// SF-1: two devices list the same abandoned slot and both press "Log this time". Both build the same entry id (the
// gap's end). The slot must be logged exactly once and the second device must settle cleanly ("Another device already
// logged that time"): nothing retained, no "Keep server version", saving never waits. Forced deterministically:
//  - ordered (each device as the winner): the loser's authoritative read is held until the winner's entry landed, so
//    its send-time check sees the winner's entry under its own id (prepareKeptLog);
//  - simultaneous: both PATCHes are held until both commands are sealed against a server without the entry, then the
//    winner's is released, then the loser's (its record CAS is refused; recoverKeptLog).
// SF-2: with no earlier entry of the activity, the slot is logged with the block's own (template) energy, not `deep`;
// an earlier entry of the activity still wins. Expected on b55e870 (073 rebased on 3428f52, C1_RUNTIME_REF=b55e870):
// the three two-device cases fail (the loser stays `unknown / original-source-changed`, saving waits) and the SF-2
// case fails (energy `deep`).
const templateOwn = { ...template, energy: 'learning' };
async function fencedThenUpgraded(page, world, uid, device, { seed = true } = {}) {
  runtime = '7e86d4a';
  if (seed) await world.seed(`rooms/uid_${uid}`, room(uid, []));
  await open(page, world, uid, { now: BEFORE, templates: [templateOwn], device });
  expect(await page.evaluate(() => typeof scheduledLogOvertaken)).toBe('undefined'); // really the earlier build
  await settle(page);
  const rest = target => target.pathname.startsWith(`/rooms/uid_${uid}`);
  await page.route(rest, route => {
    const request = route.request();
    if (request.method() !== 'PATCH') return route.continue();
    const body = JSON.parse(request.postData() || '{}');
    return Object.values(body).some(value => String(value?.id || '') === AUTO_ID) ? route.abort('failed') : route.continue();
  });
  await setNow(page, DUE);
  await page.evaluate(async () => { autoLogHeartbeatTick(); await new Promise(resolve => setTimeout(resolve, 200)); await accountingCoordinator().drain(); });
  expect((await headOf(page))?.[0]).toBe('scheduled-log');
  await page.evaluate(async () => { await timeAckUserAction('keep-server', accountingCoordinator().snapshot().queue[0].id); });
  await page.unroute(rest);
  for (let i = 0; i < 3; i++) await page.evaluate(async () => { await accountingCoordinator().drain(); });
}
async function upgradedToThisBuild(page) {
  runtime = null;
  await page.reload();
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
  expect(await page.evaluate(() => typeof scheduledLogOvertaken)).toBe('function'); // really this build now
  await page.evaluate(async () => { await accountingCoordinator().drain(); });
  expect(await shiftHistory(page), JSON.stringify(await commands(page))).toEqual([['fenced-reconciled', 'keep-server']]);
}
// Holds every request on this account's REST path that `match` selects until `release()`; others pass unchanged.
async function holdRequests(page, uid, match) {
  const held = [];
  let caught;
  const first = new Promise(resolve => { caught = resolve; });
  const where = target => target.pathname.startsWith(`/rooms/uid_${uid}`);
  const handler = route => {
    if (!match(route.request())) return route.fallback();
    held.push(route); caught();
  };
  await page.route(where, handler);
  return { first, async release() { await page.unroute(where, handler); for (const route of held.splice(0)) await route.continue(); } };
}
const pressLog = page => page.evaluate(async () => logAccountingKept(accountingReviewItems().find(item => item.reason === 'scheduled-not-logged')));
const shiftOnServer = async (world, uid) => (await liveEntries(world, uid)).filter(entry => entry.activity === 'Scribe shift')
  .map(entry => [entry.tsStart, entry.ts, entry.energy]);
const shiftSpans = async (world, uid) => (await shiftOnServer(world, uid)).map(([from, to]) => [from, to]);
const keptCommands = page => page.evaluate(() => [...accountingCoordinator().snapshot().history, ...accountingCoordinator().snapshot().queue]
  .filter(op => op.input?.keptLog).map(op => [op.phase, op.evidence?.classification?.reason ?? null]));

test.describe('release-rc2 (073 review SF-1): two devices press Log this time for the same abandoned slot', () => {
  test.setTimeout(240_000);

  for (const mode of ['ordered: the first device wins', 'ordered: the second device wins', 'simultaneous']) {
    test(`${mode}: logged exactly once; the other device settles with "Another device already logged that time", nothing waits`, async ({ browser }) => {
      const uid = { 'ordered: the first device wins': 'sfa', 'ordered: the second device wins': 'sfb', simultaneous: 'sfc' }[mode];
      const world = await emulator.fresh(rules);
      const contexts = await Promise.all([0, 1].map(() => browser.newContext({ serviceWorkers: 'block' })));
      try {
        for (const context of contexts) await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
        const [a, b] = await Promise.all(contexts.map(context => context.newPage()));
        await fencedThenUpgraded(a, world, uid, 'sf1-a');
        await fencedThenUpgraded(b, world, uid, 'sf1-b', { seed: false });
        await upgradedToThisBuild(a);
        await upgradedToThisBuild(b);
        const slot = [at('08:00'), at('18:00')];
        for (const page of [a, b]) expect((await scheduledReview(page)).map(item => item.gaps)).toEqual([[slot]]);
        const [winner, loser] = mode === 'ordered: the second device wins' ? [b, a] : [a, b];
        if (mode === 'simultaneous') {
          const isLog = request => request.method() === 'PATCH'
            && Object.values(JSON.parse(request.postData() || '{}')).some(value => value?.activity === 'Scribe shift');
          const [gateW, gateL] = [await holdRequests(winner, uid, isLog), await holdRequests(loser, uid, isLog)];
          const pressedW = pressLog(winner), pressedL = pressLog(loser);
          // Both commands are sealed against a server that has no entry for the slot.
          await Promise.all([gateW.first, gateL.first]);
          for (const page of [winner, loser]) {
            expect(await page.evaluate(() => accountingCoordinator().snapshot().queue.filter(op => op.input?.keptLog)
              .map(op => [op.phase, Object.values(op.proposal?.before || {})]))).toEqual([['pending', [null]]]);
          }
          await gateW.release();
          expect(await pressedW).toBe(true);
          await expect.poll(() => shiftSpans(world, uid)).toEqual([slot]);
          await gateL.release();
          await pressedL;
        } else {
          // The coordinator's authoritative read of the whole account (accounting-capability.js inspect).
          const isRead = request => request.method() === 'GET' && new URL(request.url()).pathname.endsWith(`/rooms/uid_${uid}.json`);
          const gateL = await holdRequests(loser, uid, isRead);
          const pressedL = pressLog(loser);
          await gateL.first;                 // the loser pressed with the gap shown; its send-time read waits
          expect(await pressLog(winner)).toBe(true);
          await expect.poll(() => shiftSpans(world, uid)).toEqual([slot]);
          await gateL.release();             // the loser's read now holds the winner's entry under the same id
          await pressedL;
        }
        for (const page of [winner, loser]) await settle(page);
        // Exactly once on the server and once in each device's entries.
        expect(await shiftSpans(world, uid)).toEqual([slot]);
        expect((await serverShift(world, uid)).length).toBe(0);
        for (const page of [winner, loser]) {
          expect(await page.evaluate(() => entries.filter(entry => !entry.deleted && entry.activity === 'Scribe shift')
            .map(entry => [entry.tsStart, entry.ts]))).toEqual([slot]);
        }
        expect(await winner.evaluate(() => window.__toasts.some(text => text.startsWith('Logged ')))).toBe(true);
        expect(await loser.evaluate(() => window.__toasts.includes('Another device already logged that time; nothing was logged twice.')),
          JSON.stringify(await loser.evaluate(() => window.__toasts))).toBe(true);
        expect(await keptCommands(winner)).toEqual([['local-applied', null]]);
        expect(await keptCommands(loser), JSON.stringify(await commands(loser))).toEqual([['fenced-reconciled', 'kept-span-covered']]);
        // Nothing retained and nothing waits on either device, now and after a reload; no Keep server version.
        for (const page of [winner, loser]) {
          for (let round = 0; round < 2; round++) {
            const order = await commands(page);
            expect(retained(order), JSON.stringify(order)).toEqual([]);
            expect(await page.evaluate(() => [timeAckBlocks('Saving'), timeAckBlocks('Logging'), accountingKeepServerOffered()])).toEqual([false, false, false]);
            expect(await scheduledReview(page)).toEqual([]);
            if (round) break;
            await page.reload();
            await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
            await settle(page);
            for (let i = 0; i < 2; i++) await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
          }
        }
        expect(await shiftSpans(world, uid)).toEqual([slot]);
        // SF-2: logged with the block's own (template) energy; no earlier entry of the activity exists.
        expect(await shiftOnServer(world, uid)).toEqual([[...slot, 'learning']]);
      } finally { await Promise.all(contexts.map(context => context.close())); }
    });
  }
});

test.describe('release-rc2 (073 review SF-2): Log this time keeps the scheduled block\'s own energy', () => {
  test.setTimeout(150_000);

  for (const earlier of [false, true]) {
    test(earlier ? 'an earlier entry of the activity exists: its energy is used'
      : 'no earlier entry of the activity: the block\'s own energy is used, not deep', async ({ page }) => {
      const uid = earlier ? 'sf2b' : 'sf2a', world = await emulator.fresh(rules);
      await fencedThenUpgraded(page, world, uid, 'sf2-device');
      // The owner's latest labelling of the activity (the day before, outside the slot).
      const previous = { id: at('07:00') - 86400000, activity: 'Scribe shift', energy: 'shallow', date: '2026-10-27',
        tsStart: at('06:00') - 86400000, ts: at('07:00') - 86400000, updatedAt: at('07:00') - 86400000, blockIntervalMin: 60, onPlan: true, retro: true };
      if (earlier) await world.seed(`rooms/uid_${uid}/entries/e_${previous.id}`, previous);
      await upgradedToThisBuild(page);
      if (earlier) {
        await page.evaluate(async () => { try { await requestAccountingRefresh(); } catch {} await accountingCoordinator().drain(); });
        await expect.poll(() => page.evaluate(id => entries.some(entry => entry.id === id), previous.id)).toBe(true);
      }
      const slot = [at('08:00'), at('18:00')];
      expect((await scheduledReview(page)).map(item => item.gaps)).toEqual([[slot]]);
      await page.evaluate(() => renderTimeAckStatus());
      await scheduledRow(page).getByRole('button', { name: 'Log this time', exact: true }).click();
      await scheduledRow(page).getByRole('button', { name: 'Confirm log', exact: true }).click();
      const expected = [...slot, earlier ? 'shallow' : 'learning'];
      await expect.poll(async () => (await shiftOnServer(world, uid)).filter(row => row[0] === slot[0]), { timeout: 25_000 }).toEqual([expected]);
      await settle(page);
      expect(await page.evaluate(start => entries.filter(entry => !entry.deleted && entry.tsStart === start).map(entry => entry.energy), slot[0]))
        .toEqual([expected[2]]);
    });
  }
});

// ── TASK-079 (release-rc2 review SF-A, N-1) ──────────────────────────────────────────────────────────────────────
// SF-A: both devices press "Log this time" for the same slot at once. The loser's record CAS is refused, and its
// immediate re-read fails (or it was stuck on the pre-rc2 build b55e870). Before it re-reads, the winner edits its
// entry (revision 2). The loser's landing proof is then `U`, not N3, so rc2's recoverKeptLog declined and the command
// stayed `unknown` with saving waiting ("Keep server version" threw captured-time-needs-resolution). Now it settles
// automatically (archive-first, superseded) when the server covers its whole span; a partly covered span (the winner
// trimmed its entry) or a deleted entry (tombstone) stays on today's path. Expected on 3d14ece (C1_RUNTIME_REF=3d14ece):
// the two "settles" cases fail (retained, saving waits); the controls pass on both builds.
// N-1: after "Log this time" logged the slot (entry id = the gap's end), trimming that entry below half re-lists the
// row; "Log this time" built the same id, the reducer refused it, and nothing happened. Now the gap is logged once
// under a free id next to the gap's end. Expected on 3d14ece: both N-1 cases fail (nothing logged).
const savingBlocked = page => page.evaluate(() => [timeAckBlocks('Saving'), timeAckBlocks('Logging'), accountingKeepServerOffered()]);
async function reloadOn(page, build) {
  runtime = build;
  await page.reload();
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
  runtime = null;
}
async function twoListing(browser, world, uid) {
  const contexts = await Promise.all([0, 1].map(() => browser.newContext({ serviceWorkers: 'block' })));
  for (const context of contexts) await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
  const [a, b] = await Promise.all(contexts.map(context => context.newPage()));
  await fencedThenUpgraded(a, world, uid, 't079-a');
  await fencedThenUpgraded(b, world, uid, 't079-b', { seed: false });
  await upgradedToThisBuild(a);
  await upgradedToThisBuild(b);
  return { contexts, winner: a, loser: b };
}
// Both commands sealed against a server without the entry; the winner's PATCH lands first. `afterRefusal` runs while
// the loser's re-read after its refused PATCH is failing (this build), so the loser stays `unknown`.
async function simultaneousPress(world, uid, winner, loser, { failReread = false } = {}) {
  const slot = [at('08:00'), at('18:00')];
  const isLog = request => request.method() === 'PATCH'
    && Object.values(JSON.parse(request.postData() || '{}')).some(value => value?.activity === 'Scribe shift');
  const [gateW, gateL] = [await holdRequests(winner, uid, isLog), await holdRequests(loser, uid, isLog)];
  const pressedW = pressLog(winner), pressedL = pressLog(loser);
  await Promise.all([gateW.first, gateL.first]);
  await gateW.release();
  expect(await pressedW).toBe(true);
  await expect.poll(() => shiftSpans(world, uid)).toEqual([slot]);
  const where = target => target.pathname.startsWith(`/rooms/uid_${uid}`);
  const isRead = request => request.method() === 'GET' && new URL(request.url()).pathname.endsWith(`/rooms/uid_${uid}.json`);
  const failing = route => isRead(route.request()) ? route.abort('failed') : route.fallback();
  if (failReread) await loser.route(where, failing);
  await gateL.release();
  await pressedL;
  return { slot, restore: () => failReread ? loser.unroute(where, failing) : null };
}
// The winner's device changes its entry (a later edit there: revision 2, another operation id).
async function peerChanges(world, uid, change) {
  const all = await world.read(`rooms/uid_${uid}/entries`);
  const [key, entry] = Object.entries(all).find(([, e]) => e?.activity === 'Scribe shift');
  const next = change === 'energy' ? { ...entry, energy: 'shallow' }
    : change === 'trim' ? { ...entry, ts: at('12:00'), blockIntervalMin: 240 }
    : { ...entry, deleted: true };
  await world.seed(`rooms/uid_${uid}/entries/${key}`, { ...next, updatedAt: entry.updatedAt + 1000,
    _csWrite: { ...entry._csWrite, operationId: 'peerEditOp0079', baseExists: true, baseRevision: 1, revision: 2 } });
  return next;
}
const drainTimes = async (page, n = 3) => { for (let i = 0; i < n; i++) await page.evaluate(async () => { await accountingCoordinator().drain(); }); };

test.describe('TASK-079 (rc2 review SF-A): the winner edited its entry before the loser re-read', () => {
  test.setTimeout(300_000);

  const KEEP = 'this build: Keep server version pressed before the next drain';
  for (const origin of ['this build: the re-read after the refused PATCH failed', `stuck on b55e870, then upgraded`, KEEP]) {
    test(`${origin}: the loser settles, logged once with the edit, nothing waits`, async ({ browser }) => {
      const uid = { [KEEP]: 't79k' }[origin] || (origin.startsWith('this') ? 't79a' : 't79b'), world = await emulator.fresh(rules);
      const { contexts, winner, loser } = await twoListing(browser, world, uid);
      try {
        let pressed;
        if (origin.startsWith('this')) {
          pressed = await simultaneousPress(world, uid, winner, loser, { failReread: true });
          // The loser could not re-read: its command is unknown and saving waits (the state SF-A starts from).
          expect(await keptCommands(loser)).toEqual([['unknown', null]]);
        } else {
          await reloadOn(loser, 'b55e870');
          expect(await loser.evaluate(() => typeof recoverKeptLog)).toBe('undefined');
          pressed = await simultaneousPress(world, uid, winner, loser);
          await drainTimes(loser);
          expect(retained(await commands(loser)).length).toBe(1);
        }
        const { slot } = pressed;
        await peerChanges(world, uid, 'energy');
        if (origin === KEEP) {
          // The owner presses Keep server version for the stuck command while its reads still fail (so no drain can
          // settle it first); the fence's read-back then waits for the next drain.
          const head = await loser.evaluate(() => accountingCoordinator().snapshot().queue.find(op => op.input?.keptLog)?.id);
          expect(head).toBeTruthy();
          await loser.evaluate(async id => { await timeAckUserAction('keep-server', id); }, head);
          expect(await keptCommands(loser)).toEqual([['cancelling', null]]);
        }
        await pressed.restore();
        if (!origin.startsWith('this')) await reloadOn(loser, null);
        expect(await loser.evaluate(() => typeof recoverKeptLog)).toBe('function');
        await drainTimes(loser);
        await settle(loser);
        const order = await commands(loser);
        expect(retained(order), JSON.stringify(order)).toEqual([]);
        expect(await savingBlocked(loser)).toEqual([false, false, false]);
        if (origin === KEEP) {
          expect(await keptCommands(loser), JSON.stringify(order)).toEqual([['fenced-reconciled', null]]);
          expect(await loser.evaluate(() => accountingCoordinator().snapshot().history.find(op => op.input?.keptLog)?.resolution)).toBe('keep-server');
        } else {
          expect(await keptCommands(loser), JSON.stringify(order)).toEqual([['fenced-reconciled', 'kept-span-covered']]);
          // The archive holds the command's exact original (archive-first).
          const id = await loser.evaluate(() => accountingCoordinator().snapshot().history.find(op => op.input?.keptLog)?.id);
          expect(await backupOf(loser, id)).not.toBeNull();
        }
        // Exactly once, with the winner's edit, on the server and on both devices; still so after a reload.
        expect(await shiftOnServer(world, uid)).toEqual([[...slot, 'shallow']]);
        expect((await serverShift(world, uid)).length).toBe(0);
        for (const page of [loser, winner]) {
          await page.reload();
          await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
          await settle(page);
          await drainTimes(page, 2);
          expect(retained(await commands(page))).toEqual([]);
          expect(await savingBlocked(page)).toEqual([false, false, false]);
          await expect.poll(() => page.evaluate(() => entries.filter(e => !e.deleted && e.activity === 'Scribe shift')
            .map(e => [e.tsStart, e.ts, e.energy]))).toEqual([[...slot, 'shallow']]);
        }
        expect(await shiftOnServer(world, uid)).toEqual([[...slot, 'shallow']]);
      } finally { await Promise.all(contexts.map(context => context.close())); }
    });
  }

  for (const change of ['trim', 'delete']) {
    test(`control: the winner ${change === 'trim' ? 'trimmed its entry (span partly covered)' : 'deleted its entry (tombstone)'}: not settled automatically, nothing written by the loser`, async ({ browser }) => {
      const uid = change === 'trim' ? 't79c' : 't79d', world = await emulator.fresh(rules);
      const { contexts, winner, loser } = await twoListing(browser, world, uid);
      try {
        const pressed = await simultaneousPress(world, uid, winner, loser, { failReread: true });
        const changed = await peerChanges(world, uid, change);
        await pressed.restore();
        await drainTimes(loser);
        // Keep server version does not release it either (today's path, unchanged): nothing is discarded.
        const head = await loser.evaluate(() => accountingCoordinator().snapshot().queue.find(op => op.input?.keptLog)?.id);
        await loser.evaluate(async id => { try { await timeAckUserAction('keep-server', id); } catch {} }, head);
        await drainTimes(loser);
        const order = await commands(loser);
        expect(retained(order).length, JSON.stringify(order)).toBe(1);
        expect((await keptCommands(loser)).some(([, reason]) => reason === 'kept-span-covered')).toBe(false);
        // The server holds only the winner's (changed) entry: the loser wrote nothing.
        const shift = (await liveEntries(world, uid)).filter(entry => entry.activity === 'Scribe shift');
        expect(shift.map(entry => [entry.tsStart, entry.ts])).toEqual(change === 'trim' ? [[changed.tsStart, changed.ts]] : []);
        const all = Object.values(await world.read(`rooms/uid_${uid}/entries`)).filter(entry => entry?.activity === 'Scribe shift');
        expect(all.length).toBe(1);
        expect(all[0]._csWrite.operationId).toBe('peerEditOp0079');
      } finally { await Promise.all(contexts.map(context => context.close())); }
    });
  }
});

test.describe('TASK-079 (rc2 review N-1): a re-listed slot is logged by "Log this time"', () => {
  test.setTimeout(200_000);

  for (const change of ['trim', 'delete']) {
    test(`log the slot, ${change === 'trim' ? 'trim the entry below half' : 'delete the entry'}: Log this time logs the re-opened gap exactly once`, async ({ page }) => {
      const uid = change === 'trim' ? 't79n' : 't79m', world = await emulator.fresh(rules);
      await fencedThenUpgraded(page, world, uid, 't079-n');
      await upgradedToThisBuild(page);
      const slot = [at('08:00'), at('18:00')];
      expect(await pressLog(page)).toBe(true);
      await settle(page);
      expect(await shiftSpans(world, uid)).toEqual([slot]);
      const first = await page.evaluate(() => entries.find(e => !e.deleted && e.activity === 'Scribe shift'));
      expect(first.id).toBe(slot[1]);
      if (change === 'trim') {
        expect(await page.evaluate(async id => { openEditEntry(id); document.getElementById('retro-start').value = '08:00';
          document.getElementById('retro-end').value = '10:00'; return saveRetroEntry(); }, first.id)).not.toBe(false);
      } else {
        await page.evaluate(async id => { await deleteEntry(id); }, first.id);
      }
      await settle(page);
      const gap = change === 'trim' ? [at('10:00'), at('18:00')] : slot;
      await expect.poll(() => shiftSpans(world, uid)).toEqual(change === 'trim' ? [[at('08:00'), at('10:00')]] : []);
      const keptBefore = Object.entries(await world.read(`rooms/uid_${uid}/entries`)).find(([, e]) => e?.id === first.id);
      expect((await scheduledReview(page)).map(item => item.gaps)).toEqual([[gap]]);
      // The press logs the gap: once, never over the kept (or deleted) entry, which is not rewritten.
      expect(await pressLog(page), JSON.stringify(await page.evaluate(() => window.__toasts.slice(-3)))).toBe(true);
      await settle(page);
      await drainTimes(page, 2);
      const expected = change === 'trim' ? [[at('08:00'), at('10:00')], gap] : [gap];
      const sorted = rows => rows.sort((x, y) => x[0] - y[0]);
      expect(sorted(await shiftSpans(world, uid))).toEqual(expected);
      expect(Object.entries(await world.read(`rooms/uid_${uid}/entries`)).find(([key]) => key === keptBefore[0])[1]).toEqual(keptBefore[1]);
      expect(sorted(await page.evaluate(() => entries.filter(e => !e.deleted && e.activity === 'Scribe shift').map(e => [e.tsStart, e.ts])))).toEqual(expected);
      expect(await page.evaluate(() => window.__toasts.some(text => text.startsWith('Logged ')))).toBe(true);
      expect(await page.evaluate(() => window.__toasts.includes('Another device already logged that time; nothing was logged twice.'))).toBe(false);
      expect(await scheduledReview(page)).toEqual([]);
      expect(retained(await commands(page))).toEqual([]);
      // Not listed again after a reload; nothing changes.
      await page.reload();
      await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
      await settle(page);
      for (let i = 0; i < 2; i++) await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
      expect(await scheduledReview(page)).toEqual([]);
      expect(sorted(await shiftSpans(world, uid))).toEqual(expected);
      expect((await serverShift(world, uid)).length).toBe(0);
    });
  }
});

// TASK-157 (DECISIONS #102): a block is not logged when something else was planned, with a time, inside it.
const planTask = (page, task, when, durationMinutes, day = 0) => page.evaluate(([task, when, durationMinutes, day]) => {
  const today = PlanAuthority.current(), target = day < 0 ? PlanAuthority.previous(today) : today, item = { ...createPlanItem(task, when, 'task'), ...(durationMinutes ? { durationMinutes } : {}) };
  PlanAuthority.saveItems(target, [...PlanAuthority.rawItems(target), item]); return { target: target.id, id: item.id };
}, [task, when, durationMinutes, day]);
const changeTask = (page, { target, id }, changes) => page.evaluate(([target, id, changes]) => { const day = PlanAuthority.targetById(target); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.id === id ? stampPlanItemMutation({ ...item, ...changes }) : item)); }, [target, id, changes]);
/** The producer really was free to log (time and plan are both loaded), and it did not: no command, no entry, no toast. */
async function keptOut(page, world, uid) {
  await page.waitForFunction(() => scheduledAutoLogReady() && planStoresLoaded());
  for (let i = 0; i < 3; i++) await page.evaluate(async () => { autoLogHeartbeatTick(); renderToday(); await accountingCoordinator().drain(); });
  const order = await settle(page);
  expect(scheduledCommands(order)).toEqual([]); expect(await liveEntries(world, uid)).toEqual([]); expect(await autoToasts(page)).toEqual([]);
}
for (const role of ROLES) test(`TASK-157 ${role.name}: a planned task inside the block keeps it out, also a short or finished one, also on a second device; deleted, it no longer does`, async ({ browser }) => {
  const uid = 'alice', world = await emulator.fresh(rules); await world.seed(`rooms/uid_${uid}`, room(uid, []));
  const context = await browser.newContext({ ...role.use, serviceWorkers: 'block' }); await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
  const page = await context.newPage(); await open(page, world, uid, { now: BEFORE, device: role.device });
  await page.waitForFunction(() => planStoresLoaded()); const call = await planTask(page, 'Call the bank', '12:00', 15);
  await setNow(page, DUE); await keptOut(page, world, uid);
  await setNow(page, DUE + MIN); await changeTask(page, call, { done: true, doneAt: DUE + MIN }); await keptOut(page, world, uid);
  await expect.poll(async () => JSON.stringify(await world.read(`rooms/uid_${uid}`)).includes('Call the bank')).toBe(true);
  const other = await browser.newContext({ serviceWorkers: 'block' }); await other.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
  const second = await other.newPage(); await open(second, world, uid, { device: 'c1-second' }); await keptOut(second, world, uid);
  await other.close();
  await setNow(page, DUE + 2 * MIN); await changeTask(page, call, { deleted: true }); await loggedOnce(page, world, uid);
  await context.close();
});
test('TASK-157: the shift itself, a task without a time and one beside the block do not keep it out', async ({ page }) => {
  const uid = 'alice', world = await emulator.fresh(rules); await world.seed(`rooms/uid_${uid}`, room(uid, [])); await open(page, world, uid, { now: BEFORE }); await page.waitForFunction(() => planStoresLoaded());
  await planTask(page, 'scribe SHIFT', '08:00', 600); await planTask(page, 'NO WORK', ''); await planTask(page, 'Breakfast', '07:30', 30); await planTask(page, 'Dinner', '18:00', 45);
  await setNow(page, DUE); await loggedOnce(page, world, uid);
});
test('TASK-157: a task that began before the block and reaches into it keeps it out', async ({ page }) => {
  const uid = 'alice', world = await emulator.fresh(rules); await world.seed(`rooms/uid_${uid}`, room(uid, [])); await open(page, world, uid, { now: BEFORE }); await page.waitForFunction(() => planStoresLoaded());
  await planTask(page, 'Trip', '07:30', 31); await setNow(page, DUE); await keptOut(page, world, uid);
});
for (const [name, when, minutes, day] of [['of the first day', '23:00', 30, -1], ['of the second day', '01:00', 0, 0], ['that crosses midnight itself', '21:30', 200, -1]]) test(`TASK-157: a shift across midnight also looks at a task ${name}`, async ({ page }) => {
  const uid = 'alice', world = await emulator.fresh(rules); await world.seed(`rooms/uid_${uid}`, room(uid, [])); const night = { ...template, startTime: '22:00', endTime: '06:00' };
  await open(page, world, uid, { now: at('23:30') + 5 * HOUR, templates: [night] }); await page.waitForFunction(() => planStoresLoaded());
  const task = await planTask(page, 'Flight home', when, minutes, day); await setNow(page, at('18:01') + 12 * HOUR); await keptOut(page, world, uid);
  await changeTask(page, task, { deleted: true });
  await expect.poll(async () => { await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); }); return (await liveEntries(world, uid)).length; }, { timeout: 25_000 }).toBe(1);
});
test('TASK-157: while the plan is not loaded for sure the block waits; then it is logged', async ({ page }) => {
  const uid = 'alice', world = await emulator.fresh(rules); await world.seed(`rooms/uid_${uid}`, room(uid, [])); await open(page, world, uid, { now: BEFORE });
  await page.waitForFunction(() => planStoresLoaded() && scheduledAutoLogReady());
  await page.evaluate(() => { window.__real = planStoresLoaded; planStoresLoaded = () => false; }); await setNow(page, DUE);
  for (let i = 0; i < 3; i++) await page.evaluate(async () => { autoLogHeartbeatTick(); await accountingCoordinator().drain(); });
  expect(scheduledCommands(await settle(page))).toEqual([]); expect(await liveEntries(world, uid)).toEqual([]); expect(await autoToasts(page)).toEqual([]);
  await page.evaluate(() => { planStoresLoaded = window.__real; }); await loggedOnce(page, world, uid);
});
