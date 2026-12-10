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

async function open(page, world, uid, { now = DUE, cached = null, device = 'c1-device', killSwitch = false } = {}) {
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
  await page.addInitScript(({ uid, template, cached, now, device, killSwitch, flag }) => {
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
      localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'UTC', intervalMin: 30, sleepSetupDone: true, presets: [], templates: [template] }));
      localStorage.setItem(`ta3-tz:uid_${uid}`, 'UTC');
      // An upgraded device keeps the previous version's entry cache; a new device has none.
      if (cached) localStorage.setItem(`ta3-entries:uid_${uid}`, JSON.stringify(cached));
      if (killSwitch) localStorage.setItem(flag, '1');
    }
  }, { uid, template, cached, now, device, killSwitch, flag: KILL_SWITCH });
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
