// TASK-063 C1 — the critical cross-device contract, as acceptance tests.
//
// Two browser contexts are two devices signed in to the SAME synthetic account: "phone" has a mobile identity (390x844,
// isMobile, hasTouch, an Android Chrome user agent, so the app labels it "📱 Mobile" / deviceName 'phone') and "pc" is
// desktop Chrome at 1280x900. Each runs the real app page against the real RTDB emulator loaded with the real
// firebase.rules.json. Synthetic data only; every non-loopback request is aborted. Actions call the same handlers the
// app's buttons call (_startTimer / stopAndLog / takeOverActiveTimer / saveRetroEntry / deleteEntry / addPlanItem /
// togglePlanDone / PlanAuthority.updateItem) on the live page, and results are read from the page, its rendered DOM
// and the emulator. The Stop after Take over is a real click on the visible Stop button. No app promise is ever
// awaited inside page.evaluate: a press is started by a short evaluate and its settled value is polled (see press()).
//
// Scenarios whose behaviour is not met today are listed in scripts/cross-device-acceptance-gaps.json and reported as
// "ACCEPTANCE GAP (not met)" by `scripts/ci-test-report.mjs acceptance`; they are never reported as passing. Every
// other scenario is a mandatory gate. Test titles are the gap keys: do not rename them casually.
// Each gap is pinned to the first line of its expected failing assertion (the expect message, recorded as `failing` in
// the gap list). A gap scenario that fails anywhere else blocks CI. So inside a gap scenario the safety invariants that
// still hold today (nothing lost, nothing duplicated) are asserted BEFORE the gap assertion, with different messages:
// a broken invariant is a different, blocking failure. Do not reword a gap assertion's message without updating the list.
//
// CROSS_DEVICE_REF=<commit> serves that commit's runtime bytes (git show) instead of the working tree, so the same
// scenarios can be measured against a base build. Time windows: <= 3 s for mirroring a Start, an entry or a task
// change from the press (C1 1/3/4); 10 s to settle a Stop or simultaneous presses; 15 s after reconnecting.
import { test, expect, devices as playwrightDevices } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REF = process.env.CROSS_DEVICE_REF || 'working';
const evidenceDir = path.join(root, 'test-results', 'cross-device-acceptance', REF);
const MIN = 60000, T0 = Date.parse('2026-10-28T16:00:00Z'); // 09:00 in America/Phoenix
const UID = 'xdevice';
const MIRROR_MS = 3000, SETTLE_MS = 10000, RECONNECT_MS = 15000;
const files = new Map();
function runtime(file) {
  if (REF === 'working') return readFileSync(path.join(root, file));
  if (!files.has(file)) files.set(file, execFileSync('git', ['show', `${REF}:${file}`], { cwd: root, maxBuffer: 16 * 1024 * 1024 }));
  return files.get(file);
}
let emulator, server, origin;

test.use({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' });
test.describe.configure({ timeout: 120000 });
test.beforeAll(async () => {
  emulator = await startEmulator();
  server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (file.includes('..') || !/\.(html|js|css|json|svg|png|ico|webp|mp3|woff2?)$/.test(file)) { response.writeHead(404).end(); return; }
    try {
      const data = runtime(file);
      response.writeHead(200, { 'content-type': { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css',
        '.json': 'application/json', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream' });
      response.end(data);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}/`;
  mkdirSync(evidenceDir, { recursive: true });
});
test.afterAll(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  emulator?.stop();
});

// ── devices ────────────────────────────────────────────────────────────────────────────────────────────────────────
async function openDevice(browser, world, name) {
  // The phone is an Android Chrome phone (mobile UA, touch, mobile viewport), so mobile code paths run and the app
  // labels it a phone. The desktop context keeps Playwright's Desktop Chrome identity.
  const identity = name === 'phone'
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: playwrightDevices['Pixel 7'].userAgent }
    : { viewport: { width: 1280, height: 900 } };
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Phoenix', ...identity });
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(u.hostname) && [String(emulator.port), new URL(origin).port].includes(u.port)
      ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const sdk of ['app', 'database']) await page.route(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${sdk}-compat.js`,
    route => route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(root, `node_modules/firebase/firebase-${sdk}-compat.js`), 'utf8') }));
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-cross-device-acceptance' };
  await page.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js', route => route.fulfill({ contentType: 'text/javascript', body: `(()=>{
    const app=firebase.initializeApp(${JSON.stringify(config)});firebase.initializeApp=()=>app;
    app.database().useEmulator('127.0.0.1',${emulator.port},{mockUserToken:${JSON.stringify(token(UID))}});
    app.database().INTERNAL.forceWebSockets();
    const user={uid:${JSON.stringify(UID)},displayName:'Synthetic ${name}',email:'synthetic@example.invalid',getIdToken:()=>Promise.resolve(${JSON.stringify(token(UID))})};
    firebase.auth=()=>({currentUser:user,onAuthStateChanged:fn=>{setTimeout(()=>fn(user),0);return()=>{};},signOut:async()=>{}});
    firebase.auth.GoogleAuthProvider=class{};firebase.auth.GoogleAuthProvider.credential=()=>({});
  })();` }));
  // A synthetic wall clock that keeps flowing in real time: Date = real time + a shared offset (both devices agree).
  await page.addInitScript(({ offset, uid, device }) => {
    if (location.protocol !== 'http:') return;
    const RealDate = Date, now = () => RealDate.now() + (Number(localStorage.getItem('__xd-offset')) || 0);
    window.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [now()])); } static now() { return now(); } };
    sessionStorage.setItem('ta3-session-started', '1');
    if (localStorage.getItem('__xd-seeded')) return;
    localStorage.setItem('__xd-seeded', '1');
    localStorage.setItem('__xd-offset', String(offset));
    localStorage.setItem('ta3-onboarded', '1');
    localStorage.setItem('ta3-device-id', `synthetic-${device}`);
    localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, presets: [], templates: [] }));
    localStorage.setItem(`ta3-tz:uid_${uid}`, 'America/Phoenix');
  }, { offset: world.clockOffset, uid: UID, device: name });
  await page.goto(origin);
  const device = { name, page, context, errors };
  await ready(device);
  return device;
}

async function ready(device) {
  await device.page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner && _timeAckOnline?.online, `uid_${UID}`, { timeout: 30000 });
  await device.page.waitForFunction(() => window._accountingSourcesSeen?.size === 4, null, { timeout: 30000 });
  const drained = await settle(device, 'drain', null, 30000);
  if (drained !== true) throw new Error(`${device.name}: accounting drain did not settle (${JSON.stringify(drained)})`);
}

async function reloadBoth(...devices) {
  for (const device of devices) { await device.page.reload(); await ready(device); }
}

async function offline(device) {
  await device.context.setOffline(true);
  await device.page.evaluate(() => firebase.database().goOffline());
}
async function online(device) {
  await device.context.setOffline(false);
  await device.page.evaluate(() => firebase.database().goOnline());
}

/** Moves the shared synthetic wall clock forward by `ms` on every device (pages read it on each Date call). */
async function advance(world, devices, ms) {
  world.clockOffset += ms;
  for (const device of devices) await device.page.evaluate(offset => localStorage.setItem('__xd-offset', String(offset)), world.clockOffset);
}

/**
 * Presses an app action and returns its settled result, or 'pending' if it has not settled within `ms`.
 *
 * The press is started by one short evaluate and its outcome is then read by short synchronous polls; the harness
 * never awaits the app's promise inside page.evaluate. Why (TASK-063 round 3 diagnosis): Chromium can answer a
 * Runtime.callFunctionOn(awaitPromise) with CDP -32000 "Promise was collected" even though the page settles the
 * awaited promise, and Playwright 1.61 rewrites every such protocol error as "Execution context was destroyed, most
 * likely because of a navigation." No navigation, reload or context swap happens (same document, no
 * executionContextDestroyed/Cleared, no frameNavigated); the press itself completed. The settled value is exactly
 * the handler's return value, as before, and nothing is pressed twice.
 */
async function press(device, action, arg = null, ms = SETTLE_MS) {
  return settle(device, action, arg, ms);
}
async function settle(device, action, arg, ms) {
  const id = await device.page.evaluate(({ action, arg }) => {
    const actions = {
      drain: async () => { await accountingCoordinator().drain(); return true; },
      // Read-only: is the original intent still in the queue, the history or the IndexedDB archive?
      retainsIntent: async intent => {
        const state = accountingCoordinator().snapshot();
        const archived = typeof AccountingHistoryArchive !== 'undefined' ? await AccountingHistoryArchive.read(roomCode) : [];
        return [...state.queue, ...state.history, ...archived].some(op => op.input?.ordinary?.kind === 'start' && op.input?.timer?.lastTask === intent
          || JSON.stringify(op.input || {}).includes(intent));
      },
      start: task => _startTimer(task),
      stop: () => stopAndLog(),
      takeOver: () => takeOverActiveTimer(), // the non-owning device's primary action ("Take over here")
      addTask: task => { document.getElementById('plan-task').value = task; addPlanItem(); return true; },
      doneTask: id => { togglePlanDone(id); return true; },
      updateTask: ({ id, task, when }) => { globalThis.PlanAuthority.updateItem({ sourceTarget: currentPlanTarget(), itemId: id,
        changes: { task, when }, stamp: stampPlanItemMutation }); return true; },
      deleteEntry: id => deleteEntry(id),
      recordEntry: async ({ activity, start, end }) => {
        openRetroLog();
        document.getElementById('retro-activity').value = activity;
        document.getElementById('retro-start').value = start;
        document.getElementById('retro-end').value = end;
        setRetroEnergy('deep');
        await saveRetroEntry();
        return true;
      },
      editEntry: async ({ id, activity }) => {
        openEditEntry(id);
        document.getElementById('retro-activity').value = activity;
        await saveRetroEntry();
        return true;
      },
    };
    const record = { id: (window.__xdPressSeq = (window.__xdPressSeq || 0) + 1), done: false, value: undefined };
    (window.__xdPresses ||= {})[record.id] = record;
    const run = Promise.resolve().then(() => actions[action](arg)).then(value => value, error => `threw: ${error?.message || error}`);
    window.__xdLast = run;
    run.then(value => { record.done = true; record.value = value; });
    return record.id; // returned synchronously: no page promise is awaited over the protocol
  }, { action, arg });
  const deadline = Date.now() + ms;
  for (;;) {
    const state = await device.page.evaluate(id => {
      const record = window.__xdPresses[id];
      return record.done ? { done: true, value: record.value } : { done: false };
    }, id);
    if (state.done) return state.value;
    if (Date.now() >= deadline) return 'pending';
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}

/** Starts an action without waiting for it (an offline press may wait for the network by design). */
async function pressNoWait(device, action, arg) {
  await device.page.evaluate(({ action, arg }) => {
    window.__xdLast = (action === 'start' ? _startTimer(arg) : stopAndLog()).catch(error => `threw: ${error?.message || error}`);
  }, { action, arg });
}

async function view(device) {
  return device.page.evaluate(() => {
    const state = accountingCoordinator().snapshot();
    // An unconfirmed (offline) press is displayed from its provisional frame; confirmed state from the globals.
    let provisional = null;
    try { provisional = typeof ordinaryProvisionalState === 'function' ? ordinaryProvisionalState() : null; } catch { provisional = null; }
    const frame = provisional ? provisional.frame : { running, currentTask, taskStartTime, timerOwnerDeviceId };
    return {
      running: !!frame.running, task: frame.running ? frame.currentTask : null, start: frame.running ? frame.taskStartTime : null,
      owner: frame.running ? frame.timerOwnerDeviceId : null, provisional: !!provisional,
      entries: entries.filter(entry => !entry.deleted && !entry.missed).map(entry => ({ id: entry.id, activity: entry.activity, tsStart: entry.tsStart, ts: entry.ts })),
      queue: state.queue.map(op => ({ name: op.input.name, phase: op.phase, reason: op.reason || null })),
    };
  });
}
const pageText = device => device.page.evaluate(() => document.body.innerText);
const serverEntries = async world => Object.values((await world.read(`rooms/uid_${UID}/entries`)) || {}).filter(entry => entry && !entry.deleted);
const serverTimer = world => world.read(`rooms/uid_${UID}/timer`);

/** Polls `probe` until `accept(value)` or the window closes; returns the last value either way. */
async function within(ms, probe, accept) {
  const deadline = Date.now() + ms;
  let value = await probe();
  while (!accept(value) && Date.now() < deadline) { await new Promise(resolve => setTimeout(resolve, 100)); value = await probe(); }
  return value;
}

const evidence = [];
function note(label, data) { evidence.push({ at: new Date().toISOString(), label, data }); }
test.afterEach(async ({}, testInfo) => {
  const file = path.join(evidenceDir, `${testInfo.title.slice(0, 60).replace(/[^a-z0-9]+/gi, '-')}.json`);
  writeFileSync(file, JSON.stringify({ ref: REF, title: testInfo.title, status: testInfo.status, evidence }, null, 2));
  evidence.length = 0;
});

async function pair(browser) {
  const world = await emulator.fresh(runtime('firebase.rules.json').toString());
  world.clockOffset = T0 - Date.now(); // every scenario starts at 09:00 Phoenix on the same synthetic day
  const phone = await openDevice(browser, world, 'phone');
  const pc = await openDevice(browser, world, 'pc');
  return { world, phone, pc, close: async () => { await phone.context.close(); await pc.context.close(); } };
}
const directions = [['phone', 'pc'], ['pc', 'phone']];

/** Starts `task` on `from`, asserts `to` mirrors it (task + start instant) within 3 s of the press. */
async function startAndMirror(from, to, task) {
  const pressedAt = Date.now();
  const started = await press(from, 'start', task);
  expect(started, `${from.name}: Start was accepted`).toBe(true);
  const source = await view(from);
  expect(source, `${from.name}: shows its own running timer`).toMatchObject({ running: true, task });
  const mirrored = await within(Math.max(0, MIRROR_MS - (Date.now() - pressedAt)), () => view(to), v => v.running && v.task === task && v.start === source.start);
  note(`${to.name} after ${from.name} Start`, { ms: Date.now() - pressedAt, mirrored });
  expect({ running: mirrored.running, task: mirrored.task, start: mirrored.start },
    `${to.name} mirrors ${from.name}'s Start (same task and start instant) within 3 s`).toEqual({ running: true, task, start: source.start });
  return source;
}

// ── (1) Start mirrors ──────────────────────────────────────────────────────────────────────────────────────────────
for (const [a, b] of directions) test(`C1-1 start ${a}->${b}: Start on ${a} is mirrored on ${b} (task, start instant) within 3 s`, async ({ browser }) => {
  const devices = await pair(browser);
  try {
    const from = devices[a], to = devices[b];
    await startAndMirror(from, to, `Synthetic ${a} work`);
    await expect.poll(() => pageText(to), { timeout: MIRROR_MS, message: `${to.name} displays the running task` }).toContain(`Synthetic ${a} work`);
  } finally { await devices.close(); }
});

// ── (2) Stop: exactly one confirmed entry, on the starting device and on the other device ─────────────────────────
for (const [a, b] of directions) for (const stopOn of ['same', 'other']) {
  test(`C1-2 stop ${a}->${stopOn === 'same' ? a : b}: Start on ${a}, Stop on ${stopOn === 'same' ? a : b} -> both stopped, exactly one confirmed entry with the original start, also after reload`, async ({ browser }) => {
    const devices = await pair(browser);
    try {
      const from = devices[a], to = devices[b], stopper = stopOn === 'same' ? from : to;
      const task = `Synthetic ${a} session`;
      const source = await startAndMirror(from, to, task);
      await advance(devices.world, [from, to], 25 * MIN);
      const stopped = await press(stopper, 'stop');
      note(`${stopper.name} Stop result`, stopped);
      const settled = async () => ({ [from.name]: await view(from), [to.name]: await view(to), server: await serverEntries(devices.world), timer: await serverTimer(devices.world) });
      const one = s => s.server.filter(entry => entry.activity === task).length === 1
        && [from.name, to.name].every(name => !s[name].running && s[name].entries.filter(entry => entry.activity === task).length === 1);
      const state = await within(SETTLE_MS, settled, one);
      note('after Stop', state);
      if (stopped === false) {
        // Safety invariant of a refused Stop (today: a direct Stop on the non-owning device), asserted BEFORE the gap
        // assertion: nothing is written and nothing is lost; the server timer keeps running with the original start.
        expect(state.server.filter(entry => entry.activity === task), `refused Stop on ${stopper.name}: no entry is written on the server`).toEqual([]);
        for (const name of [from.name, to.name]) expect(state[name].entries.filter(entry => entry.activity === task),
          `refused Stop on ${stopper.name}: no entry is written on ${name}`).toEqual([]);
        expect({ running: !!state.timer?.running, task: state.timer?.lastTask, start: state.timer?.taskStartTime },
          `refused Stop on ${stopper.name}: the server timer keeps running with the original start`).toEqual({ running: true, task, start: source.start });
      }
      // Gap assertion for C1-2 Stop on the other device (its first line is the recorded `failing` identifier).
      expect({ [from.name]: state[from.name].running, [to.name]: state[to.name].running, serverRunning: !!state.timer?.running },
        `Stop pressed on ${stopper.name} stops the timer on both devices (Stop returned ${JSON.stringify(stopped)})`)
        .toEqual({ [from.name]: false, [to.name]: false, serverRunning: false });
      await expectExactlyOneEntry(devices.world, [from, to], task, source.start);
    } finally { await devices.close(); }
  });
}

/** Exactly one confirmed entry for `task` with `start`: on the server and on both devices, and again after reloading both. */
async function expectExactlyOneEntry(world, pairOfDevices, task, start) {
  const confirmed = (await serverEntries(world)).filter(entry => entry.activity === task);
  expect(confirmed.map(entry => entry.tsStart), 'exactly one confirmed entry with the original start').toEqual([start]);
  for (const device of pairOfDevices) expect((await view(device)).entries.filter(entry => entry.activity === task).map(entry => entry.tsStart),
    `${device.name} shows exactly that one entry`).toEqual([start]);
  await reloadBoth(...pairOfDevices);
  for (const device of pairOfDevices) expect((await view(device)).entries.filter(entry => entry.activity === task).map(entry => entry.tsStart),
    `${device.name} still shows exactly one entry after reload`).toEqual([start]);
  expect((await serverEntries(world)).filter(entry => entry.activity === task).map(entry => entry.tsStart), 'the server still holds exactly one entry after reload')
    .toEqual([start]);
}

// The path the app offers today on the non-owning device: its primary action is "Take over", then Stop. Mandatory.
for (const [a, b] of directions) test(`C1-2 takeover ${a}->${b}: Start on ${a}, Take over then Stop on ${b} -> both stopped, exactly one confirmed entry with the original start, also after reload`, async ({ browser }) => {
  const devices = await pair(browser);
  try {
    const from = devices[a], to = devices[b];
    const task = `Synthetic ${a} session`;
    const source = await startAndMirror(from, to, task);
    await advance(devices.world, [from, to], 25 * MIN);
    const tookOver = await press(to, 'takeOver');
    note(`${to.name} Take over result`, tookOver);
    expect(tookOver, `${to.name}: Take over was accepted`).toBe(true);
    const owned = await within(SETTLE_MS, async () => ({ to: await view(to), timer: await serverTimer(devices.world) }),
      s => s.to.running && s.to.owner === `synthetic-${to.name}` && s.timer?.ownerDeviceId === `synthetic-${to.name}`);
    note('after Take over', owned);
    expect({ running: owned.to.running, task: owned.to.task, start: owned.to.start, serverOwner: owned.timer?.ownerDeviceId, serverTask: owned.timer?.lastTask },
      `${to.name} owns the same session after Take over (same task and original start)`)
      .toEqual({ running: true, task, start: source.start, serverOwner: `synthetic-${to.name}`, serverTask: task });
    // Stop is pressed the way a user presses it: one trusted click on the visible Stop button, right after Take over
    // (no wait for the accounting queue to empty). Its acceptance is then read from observable state, never from an
    // awaited page promise (see press()). Exactly one Stop press is made; it is never retried.
    const stopOps = () => to.page.evaluate(() => accountingCoordinator().snapshot().history
      .filter(op => op.input.name === 'stop-and-log').map(op => ({ id: op.id, phase: op.phase })));
    const stopsBefore = (await stopOps()).map(op => op.id);
    // My Day's "Active tracking" bar: its Stop dispatches to stopAndLog(), the app's only Stop path.
    await to.page.getByRole('region', { name: 'Active tracking' }).getByRole('button', { name: 'Stop', exact: true }).click({ timeout: SETTLE_MS });
    const state = await within(SETTLE_MS, async () => ({ from: await view(from), to: await view(to), timer: await serverTimer(devices.world),
      server: await serverEntries(devices.world), stops: (await stopOps()).filter(op => !stopsBefore.includes(op.id)) }),
    s => !s.from.running && !s.to.running && !s.timer?.running && s.server.filter(entry => entry.activity === task).length === 1
      && !s.to.queue.length && !s.from.queue.length && s.stops.length > 0); // the other device may still be reading the new state
    note('after Take over + Stop', state);
    // "Stop accepted", observed: this click created exactly one Stop operation on `to`, it was applied, and that very
    // operation is what stopped the server timer and wrote the one server entry.
    const written = state.server.filter(entry => entry.activity === task);
    expect({ stops: state.stops.map(op => op.phase), timerWrittenBy: state.timer?._csWrite?.operationId, timerUpdatedBy: state.timer?.updatedBy,
      entryWrittenBy: written.map(entry => entry._csWrite?.operationId) }, `${to.name}: Stop after Take over was accepted`)
      .toEqual({ stops: ['local-applied'], timerWrittenBy: state.stops[0]?.id, timerUpdatedBy: `synthetic-${to.name}`, entryWrittenBy: [state.stops[0]?.id] });
    expect({ [from.name]: state.from.running, [to.name]: state.to.running, serverRunning: !!state.timer?.running }, 'Take over then Stop stops the timer on both devices')
      .toEqual({ [from.name]: false, [to.name]: false, serverRunning: false });
    expect({ [from.name]: state.from.queue, [to.name]: state.to.queue }, 'no device is left with a blocked or pending press').toEqual({ [from.name]: [], [to.name]: [] });
    await expectExactlyOneEntry(devices.world, [from, to], task, source.start);
  } finally { await devices.close(); }
});

// ── (3) Entries: record, edit, delete ──────────────────────────────────────────────────────────────────────────────
for (const [a, b] of directions) test(`C1-3 entries ${a}->${b}: record, edit and delete an entry on ${a} -> ${b} reflects each within 3 s and after reload, no resurrection`, async ({ browser }) => {
  const devices = await pair(browser);
  try {
    const from = devices[a], to = devices[b];
    const recorded = `Synthetic ${a} logged block`, edited = `Synthetic ${a} edited block`;
    let pressedAt = Date.now();
    expect(await press(from, 'recordEntry', { activity: recorded, start: '07:30', end: '08:15' }), `${from.name}: manual log saved`).toBe(true);
    const own = (await view(from)).entries.find(entry => entry.activity === recorded);
    expect(own, `${from.name} shows its recorded entry`).toBeTruthy();
    let seen = await within(Math.max(0, MIRROR_MS - (Date.now() - pressedAt)), () => view(to), v => v.entries.some(entry => entry.id === own.id && entry.activity === recorded));
    note('record mirrored', { ms: Date.now() - pressedAt, entries: seen.entries });
    expect(seen.entries.filter(entry => entry.activity === recorded).map(entry => entry.id), `${to.name} shows the recorded entry within 3 s`).toEqual([own.id]);

    pressedAt = Date.now();
    expect(await press(from, 'editEntry', { id: own.id, activity: edited }), `${from.name}: edit saved`).toBe(true);
    seen = await within(Math.max(0, MIRROR_MS - (Date.now() - pressedAt)), () => view(to), v => v.entries.some(entry => entry.activity === edited) && !v.entries.some(entry => entry.activity === recorded));
    note('edit mirrored', { ms: Date.now() - pressedAt, entries: seen.entries });
    expect(seen.entries.map(entry => entry.activity).filter(activity => [recorded, edited].includes(activity)), `${to.name} shows the edit within 3 s`).toEqual([edited]);

    await reloadBoth(from, to);
    for (const device of [from, to]) expect((await view(device)).entries.filter(entry => [recorded, edited].includes(entry.activity)).map(entry => entry.activity),
      `${device.name} keeps the edited entry after reload`).toEqual([edited]);

    const target = (await view(from)).entries.find(entry => entry.activity === edited);
    pressedAt = Date.now();
    expect(await press(from, 'deleteEntry', target.id), `${from.name}: delete accepted`).toBe(true);
    seen = await within(Math.max(0, MIRROR_MS - (Date.now() - pressedAt)), () => view(to), v => !v.entries.some(entry => entry.activity === edited));
    note('delete mirrored', { ms: Date.now() - pressedAt, entries: seen.entries });
    expect(seen.entries.filter(entry => entry.activity === edited), `${to.name} removes the deleted entry within 3 s`).toEqual([]);
    await reloadBoth(to, from);
    for (const device of [from, to]) expect((await view(device)).entries.filter(entry => [recorded, edited].includes(entry.activity)),
      `${device.name}: the deleted entry does not come back after reload`).toEqual([]);
    expect((await serverEntries(devices.world)).filter(entry => [recorded, edited].includes(entry.activity)), 'server keeps it deleted').toEqual([]);
  } finally { await devices.close(); }
});

// ── (4) Tasks: create, update, complete ────────────────────────────────────────────────────────────────────────────
const planView = device => device.page.evaluate(() => {
  const target = currentPlanTarget();
  return target ? planItemsFor(target).map(item => ({ id: item.id, task: item.task, when: item.when || '', done: !!item.done })) : null;
});
for (const [a, b] of directions) test(`C1-4 tasks ${a}->${b}: create, update (title/time) and complete a task on ${a} -> ${b} reflects each within 3 s and after reload`, async ({ browser }) => {
  const devices = await pair(browser);
  try {
    const from = devices[a], to = devices[b];
    for (const device of [from, to]) await device.page.waitForFunction(() => !!currentPlanTarget(), null, { timeout: 15000 });
    const created = `Synthetic ${a} task`, renamed = `Synthetic ${a} task renamed`;
    let pressedAt = Date.now();
    expect(await press(from, 'addTask', created)).toBe(true);
    const item = (await planView(from)).find(candidate => candidate.task === created);
    expect(item, `${from.name} shows the created task`).toBeTruthy();
    let seen = await within(Math.max(0, MIRROR_MS - (Date.now() - pressedAt)), () => planView(to), v => !!v?.some(candidate => candidate.id === item.id));
    note('task create mirrored', { ms: Date.now() - pressedAt, seen });
    expect((seen || []).filter(candidate => candidate.id === item.id).map(candidate => candidate.task), `${to.name} shows the new task within 3 s`).toEqual([created]);

    pressedAt = Date.now();
    expect(await press(from, 'updateTask', { id: item.id, task: renamed, when: '10:30' })).toBe(true);
    seen = await within(Math.max(0, MIRROR_MS - (Date.now() - pressedAt)), () => planView(to), v => !!v?.some(candidate => candidate.id === item.id && candidate.task === renamed && candidate.when === '10:30'));
    note('task update mirrored', { ms: Date.now() - pressedAt, seen });
    expect((seen || []).filter(candidate => candidate.id === item.id).map(({ task, when }) => ({ task, when })), `${to.name} shows the title/time update within 3 s`)
      .toEqual([{ task: renamed, when: '10:30' }]);

    pressedAt = Date.now();
    expect(await press(from, 'doneTask', item.id)).toBe(true);
    seen = await within(Math.max(0, MIRROR_MS - (Date.now() - pressedAt)), () => planView(to), v => !!v?.some(candidate => candidate.id === item.id && candidate.done));
    note('task done mirrored', { ms: Date.now() - pressedAt, seen });
    expect((seen || []).filter(candidate => candidate.id === item.id).map(candidate => candidate.done), `${to.name} shows the task Done within 3 s`).toEqual([true]);
    await expect.poll(async () => { await to.page.evaluate(() => { const done = document.getElementById('household-rest'); if (done) done.open = true; }); return pageText(to); }, // completed tasks are folded (TASK-156)
      { timeout: MIRROR_MS, message: `${to.name} renders the renamed task` }).toContain(renamed);

    await reloadBoth(from, to);
    for (const device of [from, to]) {
      await device.page.waitForFunction(() => !!currentPlanTarget(), null, { timeout: 15000 });
      expect((await planView(device)).filter(candidate => candidate.id === item.id).map(({ task, when, done }) => ({ task, when, done })),
        `${device.name} keeps the task after reload`).toEqual([{ task: renamed, when: '10:30', done: true }]);
    }
  } finally { await devices.close(); }
});

// ── (5) Simultaneous presses ───────────────────────────────────────────────────────────────────────────────────────
test('C1-5 simultaneous start: Start pressed on phone and pc at the same moment -> one timer, both devices agree, no entry', async ({ browser }) => {
  const devices = await pair(browser);
  try {
    const { phone, pc, world } = devices;
    const results = await Promise.all([press(phone, 'start', 'Synthetic phone race'), press(pc, 'start', 'Synthetic pc race')]);
    note('start results', results);
    const agree = async () => ({ phone: await view(phone), pc: await view(pc), timer: await serverTimer(world), server: await serverEntries(world) });
    const state = await within(SETTLE_MS, agree, s => s.phone.running && s.pc.running && s.phone.task === s.pc.task && s.phone.start === s.pc.start
      && s.timer?.running && s.phone.queue.length === 0 && s.pc.queue.length === 0);
    note('after simultaneous start', state);
    // Safety invariants, asserted BEFORE the gap assertion: two Starts create no entry anywhere and the server holds
    // exactly one running timer, which is one of the two pressed tasks.
    expect(state.server, 'no entry is created by two Starts').toEqual([]);
    expect({ phone: state.phone.entries, pc: state.pc.entries }, 'no device shows an entry created by two Starts').toEqual({ phone: [], pc: [] });
    expect({ running: !!state.timer?.running, oneOfThePressedTasks: ['Synthetic phone race', 'Synthetic pc race'].includes(state.timer?.lastTask) },
      'the server holds exactly one running timer, for one of the two pressed tasks').toEqual({ running: true, oneOfThePressedTasks: true });
    // Gap assertion for C1-5 simultaneous start (its first line is the recorded `failing` identifier).
    expect({ phone: [state.phone.running, state.phone.task], pc: [state.pc.running, state.pc.task] }, 'both devices show the same single running timer')
      .toEqual({ phone: [true, state.timer?.lastTask], pc: [true, state.timer?.lastTask] });
    expect(state.phone.start, 'same start instant on both devices').toBe(state.pc.start);
    expect({ phone: state.phone.queue, pc: state.pc.queue }, 'no device is left with a blocked or pending press').toEqual({ phone: [], pc: [] });
  } finally { await devices.close(); }
});

test('C1-5 simultaneous stop: Stop pressed on phone and pc at the same moment -> both stopped, exactly one entry, also after reload', async ({ browser }) => {
  const devices = await pair(browser);
  try {
    const { phone, pc, world } = devices;
    const task = 'Synthetic shared session';
    const source = await startAndMirror(phone, pc, task);
    await advance(world, [phone, pc], 25 * MIN);
    const results = await Promise.all([press(phone, 'stop'), press(pc, 'stop')]);
    note('stop results', results);
    const settled = async () => ({ phone: await view(phone), pc: await view(pc), timer: await serverTimer(world), server: await serverEntries(world) });
    const state = await within(SETTLE_MS, settled, s => !s.phone.running && !s.pc.running && !s.timer?.running
      && s.server.filter(entry => entry.activity === task).length === 1);
    note('after simultaneous stop', state);
    expect({ phone: state.phone.running, pc: state.pc.running, server: !!state.timer?.running }, 'both stopped').toEqual({ phone: false, pc: false, server: false });
    expect(state.server.filter(entry => entry.activity === task).map(entry => entry.tsStart), 'exactly one confirmed entry with the original start').toEqual([source.start]);
    await reloadBoth(phone, pc);
    for (const device of [phone, pc]) expect((await view(device)).entries.filter(entry => entry.activity === task).map(entry => entry.tsStart),
      `${device.name} shows exactly one entry after reload`).toEqual([source.start]);
  } finally { await devices.close(); }
});

// ── (6) Offline reconnection ───────────────────────────────────────────────────────────────────────────────────────
for (const [a, b] of directions) test(`C1-6 offline ${a}: offline Start then reconnect, offline Stop then reconnect on ${a} -> ${b} agrees, exactly one entry, nothing lost`, async ({ browser }) => {
  const devices = await pair(browser);
  try {
    const from = devices[a], to = devices[b], world = devices.world;
    const task = `Synthetic offline ${a} session`;
    await offline(from);
    await pressNoWait(from, 'start', task);
    const local = await within(SETTLE_MS, () => view(from), v => v.running && v.task === task);
    note('offline start (local)', local);
    expect({ running: local.running, task: local.task }, `${from.name} shows its offline Start`).toEqual({ running: true, task });
    await online(from);
    const afterStart = await within(RECONNECT_MS, async () => ({ from: await view(from), to: await view(to), timer: await serverTimer(world) }),
      s => s.timer?.running && s.timer?.lastTask === task && s.to.running && s.to.task === task && s.from.queue.length === 0);
    note('after reconnect (start)', afterStart);
    expect({ server: [!!afterStart.timer?.running, afterStart.timer?.lastTask], [to.name]: [afterStart.to.running, afterStart.to.task], queue: afterStart.from.queue },
      `the offline Start reaches the server and ${to.name} after reconnecting, with nothing left pending`)
      .toEqual({ server: [true, task], [to.name]: [true, task], queue: [] });
    expect(afterStart.to.start, 'the original start instant is kept').toBe(local.start);

    await advance(devices.world, [from, to], 25 * MIN);
    await offline(from);
    await pressNoWait(from, 'stop');
    const stoppedLocal = await within(SETTLE_MS, () => view(from), v => !v.running);
    note('offline stop (local)', stoppedLocal);
    expect(stoppedLocal.running, `${from.name} shows its offline Stop`).toBe(false);
    await online(from);
    const afterStop = await within(RECONNECT_MS, async () => ({ from: await view(from), to: await view(to), timer: await serverTimer(world), server: await serverEntries(world) }),
      s => !s.timer?.running && !s.to.running && s.server.filter(entry => entry.activity === task).length === 1 && s.from.queue.length === 0);
    note('after reconnect (stop)', afterStop);
    expect({ server: !!afterStop.timer?.running, [to.name]: afterStop.to.running, queue: afterStop.from.queue }, 'the offline Stop reaches the server and the other device')
      .toEqual({ server: false, [to.name]: false, queue: [] });
    expect(afterStop.server.filter(entry => entry.activity === task).map(entry => entry.tsStart), 'exactly one entry, with the original start').toEqual([local.start]);
    await reloadBoth(from, to);
    for (const device of [from, to]) expect((await view(device)).entries.filter(entry => entry.activity === task).map(entry => entry.tsStart),
      `${device.name} shows exactly that one entry after reload`).toEqual([local.start]);
  } finally { await devices.close(); }
});

// ── (7) Stale operation ────────────────────────────────────────────────────────────────────────────────────────────
for (const [stale, peer] of directions) test(`C1-7 stale ${stale}: ${stale} offline Start, ${peer} starts another task, ${stale} reconnects -> recovers with no button press, no duplicate, original intent retained and visible`, async ({ browser }) => {
  const devices = await pair(browser);
  try {
    const late = devices[stale], other = devices[peer], world = devices.world;
    const intent = `Synthetic ${stale} offline intent`, winner = `Synthetic ${peer} running task`;
    await offline(late);
    await pressNoWait(late, 'start', intent);
    const local = await within(SETTLE_MS, () => view(late), v => v.running && v.task === intent);
    note('stale device offline start', local);
    expect(local.task, `${late.name} shows its offline Start`).toBe(intent);
    await advance(world, [late, other], 2 * MIN);
    expect(await press(other, 'start', winner), `${other.name}: Start accepted`).toBe(true);
    const confirmed = await view(other);
    await online(late);
    const recovered = await within(RECONNECT_MS, async () => ({ late: await view(late), timer: await serverTimer(world), server: await serverEntries(world) }),
      s => s.late.running && s.late.task === winner && s.late.queue.length === 0);
    note('after reconnect', { ...recovered, provisionalPanel: await late.page.evaluate(() => {
      const panel = document.getElementById('ordinary-provisional');
      return panel && !panel.hidden ? panel.textContent : null;
    }) });
    // Safety invariants, asserted BEFORE the gap assertion: the server keeps the winner's timer, no entry is invented
    // or duplicated, and the stale device keeps its original intent and shows it to the user.
    expect({ running: !!recovered.timer?.running, task: recovered.timer?.lastTask, start: recovered.timer?.taskStartTime, entries: recovered.server.length },
      'no duplicate: the server keeps the winning running timer and no entry is invented').toEqual({ running: true, task: winner, start: confirmed.start, entries: 0 });
    expect(recovered.late.entries, `no duplicate: ${late.name} shows no invented entry`).toEqual([]);
    const retained = await settle(late, 'retainsIntent', intent, SETTLE_MS);
    expect(retained, `${late.name} retains its original Start intent`).toBe(true);
    expect(await pageText(late), `${late.name} shows its original intent to the user`).toContain(intent);
    // Gap assertion for C1-7 (its first line is the recorded `failing` identifier).
    expect({ task: recovered.late.task, start: recovered.late.start }, `${late.name} shows the running task confirmed by ${other.name}`)
      .toEqual({ task: winner, start: confirmed.start });
    expect(recovered.late.queue, `${late.name} recovered with no button press (no blocked or pending operation)`).toEqual([]);
  } finally { await devices.close(); }
});
