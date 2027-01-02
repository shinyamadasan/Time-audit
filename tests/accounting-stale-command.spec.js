// TASK-065 (M2): self-recovering timer commands. Real page, real RTDB emulator with the real firebase.rules.json.
//
//  - The phone's stuck state (a never-sent Start in conflict, ordinary-timer-source-changed, replannable, with ~17.474 s
//    of provisional observation, plus two scheduled-log dependents) is produced by the real code with M2 switched off,
//    then loaded once with M2 on: the first load settles it with no button.
//  - An uncovered offline Start is archived and its time is offered once through "Log this time" (Q2).
//  - A held Stop (T2) is durable, visible and non-blocking; "Log this time" / "Archive" settle it.
//  - Mixed builds: the same origin serves 7e86d4a's runtime bytes (the deployed base) or this build's, so a rollback
//    (a revert of the merge) reads what this build wrote, on the same device storage.
import { test, expect, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';
import { computeClosure } from '../scripts/runtime-mirror.mjs';
import { holdEvaluates } from './accounting-retained-action.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = readFileSync(path.join(root, 'firebase.rules.json'), 'utf8');
const BASE_BUILD = '7e86d4a';
// M2_RUNTIME_REF=<sha> serves that commit's runtime as the "new" build (used to prove a regression test fails before its fix).
const RUNTIME_REF = process.env.M2_RUNTIME_REF || null;
const allowed = new Set([...computeClosure({ rootDir: root }).files, 'sw.js']);
const T_TAP = Date.parse('2026-12-06T11:05:35.422Z');      // 04:05:35.422 America/Phoenix
const OBSERVED = T_TAP + 17474;                               // the phone's provisional observation
const PC_START = Date.parse('2026-12-06T11:01:48Z');         // 04:01:48: the PC session that covers the attempt
const MIN = 60000;
let emulator, server, url, build = 'new';
const oldBytes = new Map();
function baseFile(file, ref = BASE_BUILD) {
  if (!oldBytes.has(`${ref}:${file}`)) {
    try { oldBytes.set(`${ref}:${file}`, execFileSync('git', ['show', `${ref}:${file}`], { cwd: root, maxBuffer: 256 * 1024 * 1024 })); }
    catch { oldBytes.set(`${ref}:${file}`, null); }
  }
  return oldBytes.get(`${ref}:${file}`);
}
const proofEndpoint = value => {
  const parsed = new URL(value);
  return ['127.0.0.1', 'localhost'].includes(parsed.hostname) && [String(emulator?.port), url && new URL(url).port].includes(parsed.port);
};

// Re-review should-fix 2: every page.evaluate keeps its app promise in the page and is polled (a lost CDP reply used to
// surface as "Execution context was destroyed" with no navigation).
holdEvaluates(test);
test.use({ serviceWorkers: 'block' });
test.setTimeout(120000);
test.beforeAll(async () => {
  emulator = await startEmulator();
  server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
    const body = build === 'old' ? baseFile(file) : !allowed.has(file) ? null : RUNTIME_REF ? baseFile(file, RUNTIME_REF) : readFileSync(path.join(root, file));
    if (!body) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'cache-control': 'no-store',
      'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] || 'application/octet-stream' });
    response.end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(async () => { if (server) await new Promise(resolve => server.close(resolve)); emulator?.stop(); });
test.beforeEach(async ({ context, page }) => {
  build = 'new';
  page.on('pageerror', error => console.error('[runtime-pageerror]', error.message));
  await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
});

async function open(page, world, uid, { device = 'phone-device', autoSettle = true, at = T_TAP - 10 * MIN } = {}) {
  for (const name of ['app', 'database']) await page.route(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${name}-compat.js`, route => route.fulfill({
    contentType: 'text/javascript', body: readFileSync(path.join(root, `node_modules/firebase/firebase-${name}-compat.js`), 'utf8') }));
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-storage-durability' };
  await page.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js', route => route.fulfill({ contentType: 'text/javascript', body: `(()=>{
    const app=firebase.initializeApp(${JSON.stringify(config)});firebase.initializeApp=()=>app;
    app.database().useEmulator('127.0.0.1',${emulator.port},{mockUserToken:${JSON.stringify(token(uid))}});
    app.database().INTERNAL.forceWebSockets();
    const user={uid:${JSON.stringify(uid)},displayName:'Local proof',email:'proof@example.invalid',getIdToken:()=>Promise.resolve(${JSON.stringify(token(uid))})};
    firebase.auth=()=>({currentUser:user,onAuthStateChanged:fn=>{setTimeout(()=>fn(user),0);return()=>{};},signOut:async()=>{}});
    firebase.auth.GoogleAuthProvider=class{};firebase.auth.GoogleAuthProvider.credential=()=>({});
  })();` }));
  await page.addInitScript(({ at, uid, device, autoSettle }) => {
    if (location.protocol !== 'http:') return;
    const RealDate = Date;
    const now = () => Number(localStorage.getItem('__proof-now')) || at;
    window.__setNow = ts => localStorage.setItem('__proof-now', String(ts));
    window.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [now()])); } static now() { return now(); } };
    sessionStorage.setItem('ta3-session-started', '1');
    if (!localStorage.getItem('__proof-seeded')) {
      localStorage.setItem('__proof-seeded', '1'); localStorage.setItem('__proof-now', String(at));
      localStorage.setItem('ta3-onboarded', '1'); localStorage.setItem('ta3-device-id', device);
      if (!autoSettle) localStorage.setItem('ta3-accounting-flag-no-auto-settle', '1');
      localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, presets: [], templates: [] }));
      localStorage.setItem(`ta3-tz:uid_${uid}`, 'America/Phoenix');
    }
  }, { at, uid, device, autoSettle });
  await page.goto(url);
  await page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner && _timeAckOnline?.online, `uid_${uid}`);
}
async function pinned(page) {
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
  await page.evaluate(() => accountingCoordinator().drain());
}
const restPattern = uid => `http://127.0.0.1:${emulator.port}/rooms/uid_${uid}.json*`;
const live = page => page.evaluate(() => [...accountingCoordinator().snapshot().queue, ...accountingCoordinator().captures(roomCode).map(item => item.captured)]);
const envelope = page => page.evaluate(() => JSON.parse(localStorage.getItem(AccountingCommand.BASE + ':' + roomCode)));

// 13 confirmed entries the PC logged earlier that day; the last is the "Morning admin" block that covers scheduled slot B.
function confirmedEntries() {
  const rows = {};
  for (let i = 0; i < 12; i++) {
    const tsStart = Date.parse('2026-12-06T07:00:00Z') + i * 13 * MIN, ts = tsStart + 10 * MIN;
    rows[`e_${ts}`] = { id: ts, tsStart, ts, updatedAt: ts, blockIntervalMin: 10, date: '2026-12-06', activity: 'Early work', energy: 'deep',
      onPlan: true, retro: false, _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: `op_pc_entry_${String(i).padStart(2, '0')}` } };
  }
  const tsStart = Date.parse('2026-12-06T10:00:00Z'), ts = tsStart + 50 * MIN;
  rows[`e_${ts}`] = { id: ts, tsStart, ts, updatedAt: ts, blockIntervalMin: 50, date: '2026-12-06', activity: 'Morning admin', energy: 'admin',
    onPlan: true, retro: false, _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: 'op_pc_entry_admin' } };
  return rows;
}
// Two scheduled blocks the phone's template sweep captured right after the tap: A is not covered, B is covered by the
// PC's "Morning admin" entry (50 of 60 min).
const SCHEDULED = [
  { tpl: 'reading', activity: 'Reading', energy: 'learning', from: '2026-12-06T09:00:00Z', to: '2026-12-06T09:30:00Z' },
  { tpl: 'admin', activity: 'Morning admin', energy: 'admin', from: '2026-12-06T10:00:00Z', to: '2026-12-06T11:00:00Z' },
];

/**
 * The phone's exact shape, produced by the real code with M2 switched off (as the deployed build behaves):
 * a never-sent Start "Work" at 04:05:35.422 whose basis went stale, observed for 17.474 s, and two scheduled-log
 * dependents captured after it. The PC's session (`pcStart`) is published while the phone is offline.
 */
async function phoneShape(page, world, uid, { pcStart = PC_START } = {}) {
  const confirmed = confirmedEntries();
  await world.seed(`rooms/uid_${uid}/entries`, confirmed);
  await open(page, world, uid, { autoSettle: false }); await pinned(page);
  expect(await page.evaluate(() => entries.length)).toBe(13);
  await page.route(restPattern(uid), route => route.abort('failed'));
  await page.evaluate(at => window.__setNow(at), T_TAP);
  expect(await page.evaluate(() => _startTimer('Work'))).toBe(true);
  const start = await page.evaluate(async at => {
    const c = accountingCoordinator(); await c.drain();
    const op = c.snapshot().queue.find(op => op.input.ordinary?.kind === 'start');
    await c.observeProvisional(op.id, at); return op;
  }, OBSERVED);
  await page.evaluate(at => window.__setNow(at), OBSERVED);
  await page.evaluate(blocks => {
    const created = blocks.map(block => {
      const tsStart = Date.parse(block.from), ts = Date.parse(block.to);
      const entry = { id: `tpllog_${block.tpl}_2026-12-06`, ts, tsStart, updatedAt: Date.now(), blockIntervalMin: Math.round((ts - tsStart) / 60000),
        date: '2026-12-06', activity: block.activity, energy: block.energy, onPlan: true, retro: false, autoLogged: true, scheduledAutoLog: true, templateId: block.tpl };
      entry.category = getBucket(entry); entry.originalLabel = entry.energy; return entry;
    });
    window.__scheduled = applyAutoTemplateEntries(created, { notify: false });
  }, SCHEDULED);
  await expect.poll(async () => (await live(page)).filter(op => op.input.name === 'scheduled-log').length).toBe(2);
  // The PC's session, published while the phone is offline (the phone's basis is now stale).
  const pc = await page.evaluate(({ op, pcStart }) => TimeAckCore.stamp(op.input.timerBefore, {
    ...op.input.timer, ownerDeviceId: 'pc-device', lastTask: 'Deep work', startedAt: pcStart, taskStartTime: pcStart,
    blockStartTime: pcStart, trackingStartedAt: pcStart }, 'op_pc_session_065'), { op: start, pcStart });
  await world.seed(`rooms/uid_${uid}/timer`, pc);
  await page.unroute(restPattern(uid));
  await page.evaluate(() => accountingCoordinator().drain());
  await page.waitForFunction(id => accountingCoordinator().snapshot().queue[0]?.id === id
    && accountingCoordinator().snapshot().queue[0].phase === 'conflict', start.id);
  const state = await envelope(page);
  const head = state.queue[0];
  // Exactly the captured phone shape.
  expect(head).toMatchObject({ id: start.id, phase: 'conflict', reason: 'ordinary-timer-source-changed', replannable: true, at: T_TAP });
  expect(head.proposal).toBeUndefined(); expect(head.input.after.currentTask).toBe('Work');
  expect(state.provisionalObserved[start.id] - T_TAP).toBe(17474);
  const dependents = (await live(page)).filter(op => op.input.name === 'scheduled-log');
  expect(dependents).toHaveLength(2);
  for (const op of dependents) expect([start.id, ...dependents.map(item => item.id)]).toContain(op.dependsOn);
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${start.id}`)).toBeNull();
  return { confirmed, pc, head, dependents, fixture: JSON.stringify(state) };
}

test('the phone\'s exact stuck state self-resolves on first load: Start archived (17.474 s kept), blocks created once or archived as covered, queue empty', async ({ page }) => {
  const uid = 'm2_phone_shape', world = await emulator.fresh(rules);
  const { confirmed, pc, head, dependents } = await phoneShape(page, world, uid);
  const requests = [];
  page.on('request', request => { if (request.method() === 'PATCH') requests.push(request.postData() || ''); });
  // First load of the M2 build: no button, no explicit drain.
  await page.evaluate(() => localStorage.removeItem('ta3-accounting-flag-no-auto-settle'));
  await page.reload();
  await page.waitForFunction(() => accountingIdentity() && accountingCoordinator().snapshot().queue.length === 0
    && accountingCoordinator().captures(roomCode).length === 0, null, { timeout: 30000 });
  const state = await envelope(page);
  const settled = state.history.find(op => op.id === head.id);
  expect(settled).toMatchObject({ phase: 'fenced-reconciled', resolution: 'archive-unconfirmed-start', settledWrites: {},
    evidence: { provisionalObservedAt: OBSERVED, automatic: true, classification: { outcome: 'superseded', reason: 'start-overtaken', proof: 'N1', uncovered: null } } });
  // The original, byte-equal to the queued record, and its exact IndexedDB copy.
  expect(JSON.stringify(settled.evidence.originalOperation)).toBe(JSON.stringify(head));
  const archived = await page.evaluate(id => AccountingHistoryArchive.readOne(roomCode, id), head.id);
  expect(archived).toEqual({ ...head, evidence: settled.evidence, resolution: 'archive-unconfirmed-start' });
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${head.id}`)).toBe(true);
  // Dependents: A created exactly once, B archived as covered (Q4), with its original kept.
  const [a, b] = ['tpllog_reading_2026-12-06', 'tpllog_admin_2026-12-06'].map(id => dependents.find(op => op.input.observation.facts.entry.id === id));
  expect(state.history.find(op => op.id === a.id)).toMatchObject({ phase: 'local-applied' });
  expect(state.history.find(op => op.id === b.id)).toMatchObject({ phase: 'fenced-reconciled', resolution: 'superseded-command',
    evidence: { classification: { reason: 'scheduled-slot-covered' } } });
  expect(await page.evaluate(id => AccountingHistoryArchive.readOne(roomCode, id), b.id)).toMatchObject({ id: b.id, input: b.input });
  const stored = await world.read(`rooms/uid_${uid}/entries`);
  for (const [key, row] of Object.entries(confirmed)) expect(stored[key]).toEqual(row); // byte-identical
  expect(Object.keys(stored).sort()).toEqual([...Object.keys(confirmed), 'e_tpllog_reading_2026-12-06'].sort());
  expect(Object.values(stored).filter(row => row.activity === 'Reading')).toHaveLength(1);
  // The Start never writes the timer; the phone mirrors the PC's session.
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(pc);
  expect(requests.some(body => body.includes(head.id) && body.includes('"timer'))).toBe(false);
  expect(await page.evaluate(() => ({ running, currentTask }))).toEqual({ running: true, currentTask: 'Deep work' });
  // Visible: no unconfirmed/paused banner; one notice naming the attempt (Work, 4:05, 17 s), no "Log this time" (covered).
  const status = page.locator('#time-ack-status');
  await expect(status).toBeHidden();
  await expect(page.getByText('Tracking paused')).toHaveCount(0);
  const review = page.locator('#accounting-review');
  await expect(review).toContainText('Start · Work · 4:05 AM kept as unconfirmed (17 s); another device was tracking “Deep work”.');
  await expect(review).toContainText('Morning admin');
  await expect(review.getByRole('button', { name: 'Log this time' })).toHaveCount(0);
  await expect(review.getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
  // Settled for good: a reload changes nothing and the notice can be dismissed.
  await page.reload(); await pinned(page);
  // Nothing but the load's own read-only hydrate may be queued; that one drains on its own (hosted CI 47969900123 read
  // the envelope while it was still captured).
  expect((await envelope(page)).queue.filter(operation => operation.input.name !== 'hydrate-accounting')).toEqual([]);
  await expect.poll(async () => (await envelope(page)).queue).toEqual([]);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(stored);
  await review.getByRole('button', { name: 'Dismiss' }).first().click();
  await expect(review).not.toContainText('Start · Work');
  // Logging continues: a new Start and Stop on the phone after the PC stops.
  await world.seed(`rooms/uid_${uid}/timer`, await page.evaluate(pc => TimeAckCore.stamp(pc, { ...pc, running: false }, 'op_pc_stop_065'), pc));
  await page.waitForFunction(() => !running);
  await page.evaluate(at => window.__setNow(at), OBSERVED + 30 * MIN);
  expect(await page.evaluate(() => _startTimer('Phone work'))).toBe(true);
  await page.evaluate(at => window.__setNow(at), OBSERVED + 40 * MIN);
  expect(await page.evaluate(() => captureOrdinaryTimer('stop'))).toBe(true);
  const after = Object.values(await world.read(`rooms/uid_${uid}/entries`));
  expect(after.filter(row => row.activity === 'Phone work')).toEqual([expect.objectContaining({ tsStart: OBSERVED + 30 * MIN, ts: OBSERVED + 40 * MIN })]);
  expect(after).toHaveLength(15);
});

test('an uncovered offline Start is archived and its time is offered once: "Log this time" writes exactly one entry (double tap, two tabs)', async ({ page, context }) => {
  const uid = 'm2_uncovered', world = await emulator.fresh(rules);
  // The PC starts a minute AFTER the phone's tap, so 04:05:35-04:05:53 is covered by no confirmed session.
  const { head } = await phoneShape(page, world, uid, { pcStart: T_TAP + MIN });
  await page.evaluate(() => localStorage.removeItem('ta3-accounting-flag-no-auto-settle'));
  await page.reload();
  await page.waitForFunction(() => accountingIdentity() && !accountingCoordinator().snapshot().queue.length && !accountingCoordinator().captures(roomCode).length,
    null, { timeout: 30000 });
  const settled = (await envelope(page)).history.find(op => op.id === head.id);
  expect(settled.evidence.classification.uncovered).toEqual([T_TAP, OBSERVED]);
  const review = page.locator('#accounting-review');
  await expect(review).toContainText('Start · Work · 4:05 AM kept as unconfirmed (17 s)');
  await expect(review).toContainText('Not covered by any session: 4:05 AM → 4:05 AM (17 s).');
  // Never logged automatically.
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`)).filter(row => row.activity === 'Work')).toEqual([]);
  // A second tab of the same device, both pressing at once, plus a double press: one entry.
  const tab = await context.newPage();
  await open(tab, world, uid); // same device storage (already seeded), its own routes to the emulator
  await tab.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
  const press = p => p.evaluate(() => { const item = accountingReviewItems().find(item => item.loggable); return item ? logAccountingKept(item) : 'none'; });
  const outcomes = await Promise.all([press(page), press(page), press(tab)]);
  expect(outcomes.filter(value => value === true).length).toBeGreaterThanOrEqual(1);
  const logged = Object.values(await world.read(`rooms/uid_${uid}/entries`)).filter(row => row.activity === 'Work');
  expect(logged).toEqual([expect.objectContaining({ id: OBSERVED, tsStart: T_TAP, ts: OBSERVED, retro: true })]);
  await page.evaluate(() => renderTimeAckStatus());
  await expect(review.getByRole('button', { name: 'Log this time' })).toHaveCount(0);
  await page.reload(); await pinned(page);
  await expect(page.locator('#accounting-review').getByRole('button', { name: 'Log this time' })).toHaveCount(0);
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`)).filter(row => row.activity === 'Work')).toHaveLength(1);
  // A second device (another origin's storage) never sees this device's notice, so it cannot log it again.
  // Exactly one kept:<id> command executed. A press from the other tab that was captured before it saw the first one is
  // recorded only as a `coalesced` alias of it (never executed); one that came later met the settled one and staged nothing.
  const kept = await page.evaluate(() => { const state = accountingCoordinator().snapshot();
    return { queue: state.queue.filter(op => op.eventKey?.startsWith('kept:')).length,
      history: state.history.filter(op => op.eventKey?.startsWith('kept:')).map(op => ({ id: op.id, phase: op.phase, aliasOf: op.aliasOf ?? null })) }; });
  expect(kept.queue).toBe(0);
  const executed = kept.history.filter(op => op.phase !== 'coalesced');
  expect(executed).toEqual([expect.objectContaining({ phase: 'local-applied' })]);
  for (const alias of kept.history.filter(op => op.phase === 'coalesced')) expect(alias.aliasOf).toBe(executed[0].id);
});

// The order behind a rare second command in the test above (hosted run 51901547427), forced: the other tab has heard of the new entry from the
// server, but has not drawn its list from it yet, and is pressed then. It used to send the same time under another id. The server check refused
// that, so no entry was doubled, but the person was told that another device had logged it.
test('TASK-128: "Log this time" in a tab that has just heard of the entry logs nothing, keeps nothing and says that the time is covered', async ({ page, context }) => {
  const uid = 'm2_uncovered_late', world = await emulator.fresh(rules);
  await phoneShape(page, world, uid, { pcStart: T_TAP + MIN });
  await page.evaluate(() => localStorage.removeItem('ta3-accounting-flag-no-auto-settle')); await page.reload();
  await page.waitForFunction(() => accountingIdentity() && !accountingCoordinator().snapshot().queue.length && !accountingCoordinator().captures(roomCode).length, null, { timeout: 30000 });
  const tab = await context.newPage(); await open(tab, world, uid);
  for (const p of [page, tab]) await p.waitForFunction(() => window._accountingSourcesSeen?.size === 4 && accountingReviewItems().some(item => item.loggable));
  // The press comes in the same moment in which the tab hears of the entry, before it draws anything from it.
  await tab.evaluate(id => {
    window.__said = []; const say = showToast, refresh = requestAccountingRefresh; showToast = (text, ...rest) => { window.__said.push(text); return say(text, ...rest); };
    window.__pressed = new Promise(resolve => { requestAccountingRefresh = (...args) => {
      const item = Object.values(_accountingRawEntries).some(entry => entry.id === id) && accountingReviewItems().find(item => item.loggable);
      if (item) { requestAccountingRefresh = refresh; logAccountingKept(item).then(resolve); }
      return refresh(...args);
    }; });
  }, OBSERVED);
  expect(await page.evaluate(() => logAccountingKept(accountingReviewItems().find(item => item.loggable)))).toBe(true);
  expect(await tab.evaluate(() => window.__pressed)).toBe(false);
  expect(await tab.evaluate(() => window.__said)).toEqual(['That time is already covered by tracked work; nothing was logged.']);
  // The same a little later: nothing waits any more, and this tab's list is still the old one. This gave the second command of the hosted run.
  await tab.waitForFunction(() => !accountingHasPending() && !accountingReviewItems().some(item => item.loggable));
  expect(await tab.evaluate(id => { entries = entries.filter(entry => entry.id !== id); window.__said = []; return logAccountingKept(accountingReviewItems().find(item => item.loggable)); }, OBSERVED)).toBe(false);
  expect(await tab.evaluate(() => window.__said)).toEqual(['That time is already covered by tracked work; nothing was logged.']);
  expect((await envelope(page)).history.filter(op => op.eventKey?.startsWith('kept:')).map(op => op.phase)).toEqual(['local-applied']);
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`)).filter(row => row.activity === 'Work')).toEqual([expect.objectContaining({ id: OBSERVED, tsStart: T_TAP, ts: OBSERVED })]);
});

// A Stop the phone pressed offline at 04:35 after the PC had already stopped the same session at 04:20 and logged it.
// `pingFirst`: the check-in ping due at minute 30 is captured as soon as the Stop is held, before the PC's Stop is shown.
async function heldStop(page, world, uid, { pcEnd = 20, pingFirst = false } = {}) {
  const t0 = T_TAP - 30 * MIN;
  await open(page, world, uid, { at: t0 - MIN }); await pinned(page);
  // A 60-minute check-in: at 30 minutes a ping is already due at the Stop (t0 + 35), and the ticker may capture it around
  // the Stop. It is then held too, at the head of the queue, so the Stop under test is not the held head (`pingFirst`).
  // Set and started in one step: the settings of the account, when they arrive a moment later, put their own interval back.
  expect(await page.evaluate(({ at, intervalMin }) => { window.__setNow(at); settings.intervalMin = intervalMin; document.getElementById('interval-input').value = String(intervalMin); return _startTimer('Work'); },
    { at: t0, intervalMin: pingFirst ? 30 : 60 })).toBe(true);
  await page.waitForFunction(() => !accountingCoordinator().snapshot().queue.length);
  const session = await world.read(`rooms/uid_${uid}/timer`);
  expect(session.intervalSecs).toBe(pingFirst ? 1800 : 3600);
  // The app's own ping waits for the Stop to be held, then runs once, in the task right after that hold is stored.
  if (pingFirst) await page.evaluate(() => {
    const ping = doPing, setItem = Storage.prototype.setItem, key = AccountingCommand.BASE + ':' + roomCode;
    doPing = async () => false;
    Storage.prototype.setItem = function (name, value) {
      setItem.call(this, name, value);
      if (name !== key || !JSON.parse(value).queue.some(op => op.input.ordinary?.kind === 'stop' && op.hold)) return;
      Storage.prototype.setItem = setItem;
      setTimeout(() => { doPing = ping; window.__pinged = { shown: running, owner: timerOwnerDeviceId }; ping(); hydrateAccounting = window.__refresh; hydrateAccounting(); }, 0);
    };
  });
  await page.route(restPattern(uid), route => route.abort('failed'));
  await page.evaluate(at => window.__setNow(at), t0 + 35 * MIN);
  expect(await page.evaluate(() => captureOrdinaryTimer('stop'))).toBe(true);
  const stop = (await live(page)).find(op => op.input.ordinary?.kind === 'stop');
  const pcEntry = { id: t0 + pcEnd * MIN, tsStart: t0, ts: t0 + pcEnd * MIN, updatedAt: t0 + pcEnd * MIN, blockIntervalMin: pcEnd, date: '2026-12-06', activity: 'Work',
    energy: 'deep', onPlan: true, retro: false, _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: 'op_pc_stop_entry_065' } };
  // Shown before the ping, the PC's Stop leaves no session to check in. So the page draws nothing new from the server until it has pinged.
  if (pingFirst) await page.evaluate(() => { window.__refresh = hydrateAccounting; hydrateAccounting = () => Promise.resolve(false); });
  await world.seed(`rooms/uid_${uid}/entries/e_${pcEntry.id}`, pcEntry);
  // The PC's Stop, as the PC writes it: its own device in `updatedBy` (the proof that another device ended the session).
  const stopped = await page.evaluate(session => TimeAckCore.stamp(session, { ...session, running: false, ownerDeviceId: 'pc-device', lastTask: null,
    updatedBy: 'pc-device' }, 'op_pc_stop_065'), session);
  await world.seed(`rooms/uid_${uid}/timer`, stopped);
  await page.unroute(restPattern(uid));
  await page.evaluate(() => accountingCoordinator().drain());
  await page.waitForFunction(id => accountingCoordinator().snapshot().queue.find(op => op.id === id)?.hold, stop.id, { timeout: 20000 });
  return { t0, stop, pcEntry, stopped };
}
// The exact original of a stale command in its own IndexedDB slot (readable by any build: raw IndexedDB, no app code).
function rawOriginal(page, id) {
  return page.evaluate(id => new Promise((resolve, reject) => {
    const open = indexedDB.open('chronasense-accounting-archive');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('history')) { resolve(null); return; }
      const request = db.transaction('history', 'readonly').objectStore('history').get(`${roomCode}\u0000original\u0000${id}`);
      request.onsuccess = () => resolve(request.result?.record ?? null); request.onerror = () => reject(request.error);
    };
  }), id);
}

test('a held Stop is durable, visible and blocks nothing; "Log this time" logs only its uncovered part once, then it settles', async ({ page }) => {
  const uid = 'm2_held_stop', world = await emulator.fresh(rules);
  const { t0, stop, pcEntry, stopped } = await heldStop(page, world, uid);
  const held = (await envelope(page)).queue.find(op => op.id === stop.id);
  expect(held).toMatchObject({ phase: 'conflict', replannable: false, hold: { reason: 'session-ended-elsewhere', span: [t0, t0 + 35 * MIN],
    uncovered: [t0 + 20 * MIN, t0 + 35 * MIN] } });
  // Archived (exact original, byte for byte) before it was changed; never sent; the server keeps the PC's Stop and entry only.
  const archived = await rawOriginal(page, stop.id);
  expect(archived).toMatchObject({ id: stop.id, input: stop.input });
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`))).toEqual([pcEntry]);
  // Visible, non-blocking: no unconfirmed banner, no Keep server; a new Start/Stop works while it is held.
  await page.evaluate(() => renderTimeAckStatus());
  const review = page.locator('#accounting-review');
  await expect(review).toContainText('Stop · Work · 3:35 AM → 4:10 AM (35m) — not applied: another device ended this session first. Kept for review.');
  await expect(review).toContainText('Not covered by any session: 3:55 AM → 4:10 AM (15m).');
  await expect(page.locator('#time-ack-status')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
  await page.reload(); await pinned(page);
  expect((await envelope(page)).queue.find(op => op.id === stop.id)?.hold?.reason).toBe('session-ended-elsewhere');
  expect(await page.evaluate(() => !!window._accountingLegacyLoadError)).toBe(false);
  await page.evaluate(at => window.__setNow(at), t0 + 40 * MIN);
  expect(await page.evaluate(() => _startTimer('Next thing'))).toBe(true);
  await page.evaluate(at => window.__setNow(at), t0 + 50 * MIN);
  expect(await page.evaluate(() => captureOrdinaryTimer('stop'))).toBe(true);
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`)).filter(row => row.activity === 'Next thing')).toHaveLength(1);
  expect(await page.evaluate(() => !!window._accountingLegacyLoadError)).toBe(false);
  // Log this time (arm, confirm): one entry for 04:20-04:35, then the held Stop settles out of the queue.
  const log = page.locator('#accounting-review').getByRole('button', { name: 'Log this time' });
  await log.click(); await page.locator('#accounting-review').getByRole('button', { name: 'Confirm log' }).click();
  await page.waitForFunction(id => !accountingCoordinator().snapshot().queue.some(op => op.id === id), stop.id, { timeout: 20000 });
  const work = Object.values(await world.read(`rooms/uid_${uid}/entries`)).filter(row => row.activity === 'Work').sort((x, y) => x.ts - y.ts);
  expect(work).toEqual([pcEntry, expect.objectContaining({ tsStart: t0 + 20 * MIN, ts: t0 + 35 * MIN, retro: true })]);
  const settled = (await envelope(page)).history.find(op => op.id === stop.id);
  expect(settled).toMatchObject({ phase: 'fenced-reconciled', resolution: 'superseded-command', evidence: { disposition: 'logged-by-user', automatic: false } });
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${stop.id}`)).toBe(true);
  await expect(page.locator('#accounting-review')).toBeHidden();
});

test('a held Stop resolved with "Archive" settles as superseded through the fence and writes no time', async ({ page }) => {
  const uid = 'm2_held_archive', world = await emulator.fresh(rules);
  const { stop, pcEntry, stopped } = await heldStop(page, world, uid);
  await page.evaluate(() => renderTimeAckStatus());
  const review = page.locator('#accounting-review');
  await expect(review).toContainText('Kept for review.');
  await review.getByRole('button', { name: 'Archive' }).click();
  await review.getByRole('button', { name: 'Confirm archive' }).click();
  await page.waitForFunction(id => !accountingCoordinator().snapshot().queue.some(op => op.id === id), stop.id, { timeout: 20000 });
  const settled = (await envelope(page)).history.find(op => op.id === stop.id);
  expect(settled).toMatchObject({ phase: 'fenced-reconciled', resolution: 'superseded-command', evidence: { disposition: 'archived-by-user', automatic: false } });
  const archived = await page.evaluate(id => AccountingHistoryArchive.readOne(roomCode, id), stop.id);
  expect(archived).toMatchObject({ id: stop.id, input: stop.input, resolution: 'superseded-command' });
  expect((await rawOriginal(page, stop.id))).toMatchObject({ id: stop.id, input: stop.input });
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${stop.id}`)).toBe(true);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`))).toEqual([pcEntry]);
  await expect(review).toBeHidden();
  await expect(page.locator('#time-ack-status')).toBeHidden();
});

test('an own press in flight shows no notice and no recovery actions for 10 seconds, then "Check now", and clears when it lands', async ({ page }) => {
  const uid = 'm2_saving', world = await emulator.fresh(rules);
  await open(page, world, uid); await pinned(page);
  let release; const gate = new Promise(resolve => { release = resolve; });
  await page.route(restPattern(uid), async route => { if (route.request().method() === 'PATCH') await gate; await route.continue(); });
  await page.evaluate(at => window.__setNow(at), T_TAP);
  await page.evaluate(() => { window.__press = _startTimer('Saved work'); });
  await expect.poll(async () => (await live(page)).length).toBeGreaterThan(0);
  await page.evaluate(() => renderTimeAckStatus());
  const status = page.locator('#time-ack-status');
  await expect(status).toBeHidden(); await expect(status).toHaveText('');
  await expect(status).toHaveAttribute('data-phase', 'saving');
  await expect(page.getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
  await expect(status.getByRole('button', { name: 'Check now' })).toHaveCount(0);
  await page.evaluate(at => { window.__setNow(at); const ran = performance.now.bind(performance); performance.now = () => ran() + 11_000; renderTimeAckStatus(); }, T_TAP + 11_000);
  await expect(status.getByRole('button', { name: 'Check now' })).toBeVisible();
  release();
  await page.waitForFunction(() => !accountingCoordinator().snapshot().queue.length && !accountingCoordinator().captures(roomCode).length, null, { timeout: 20000 });
  await page.evaluate(() => renderTimeAckStatus());
  await expect(status).toBeHidden();
  expect(await world.read(`rooms/uid_${uid}/timer`)).toMatchObject({ running: true, lastTask: 'Saved work', taskStartTime: T_TAP });
});

test('mixed builds and rollback: 7e86d4a reads what M2 wrote (archived and held), never re-sends a held command, and M2 resumes after', async ({ page }) => {
  const uid = 'm2_mixed', world = await emulator.fresh(rules);
  // M2 state: an archived Start in history (automatic settlement) and a held Stop in the queue.
  const { t0, stop, pcEntry, stopped } = await heldStop(page, world, uid);
  const m2 = await envelope(page);
  expect(await rawOriginal(page, stop.id)).toMatchObject({ id: stop.id, input: stop.input });
  const serverBefore = { entries: await world.read(`rooms/uid_${uid}/entries`), timer: await world.read(`rooms/uid_${uid}/timer`) };
  // Rollback: the same origin now serves the deployed base build.
  build = 'old';
  const sent = [];
  page.on('request', request => { if (['PATCH', 'PUT'].includes(request.method()) && request.url().includes(`uid_${uid}`)) sent.push({ url: request.url(), body: request.postData() || '' }); });
  await page.reload();
  await page.waitForFunction(() => accountingIdentity() && window._accountingSourcesSeen?.size === 4, null, { timeout: 30000 });
  expect(await page.evaluate(() => typeof TimerCommand)).toBe('undefined'); // really the base build
  await page.evaluate(() => accountingCoordinator().drain());
  const old = await page.evaluate(() => ({ legacyError: !!window._accountingLegacyLoadError, state: accountingCoordinator().snapshot() }));
  expect(old.legacyError).toBe(false);
  // Readable without loss: the same queue (the held Stop, still a never-sent conflict) and the same history.
  expect(old.state.queue.find(op => op.id === stop.id)).toEqual(m2.queue.find(op => op.id === stop.id));
  expect(old.state.history.map(op => op.id)).toEqual(expect.arrayContaining(m2.history.map(op => op.id)));
  expect(sent.filter(request => request.body.includes(stop.id))).toEqual([]);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(serverBefore.entries);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(serverBefore.timer);
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${stop.id}`)).toBeNull();
  // The base build keeps its own recovery for it (status shown); the original is also in IndexedDB.
  await expect(page.locator('#time-ack-status')).toBeVisible();
  expect(await rawOriginal(page, stop.id)).toMatchObject({ id: stop.id, input: stop.input });
  // Roll forward again: M2 reads the same storage, the Stop is still held and nothing was lost or duplicated.
  build = 'new';
  await page.reload(); await pinned(page);
  const back = await envelope(page);
  expect(back.queue.find(op => op.id === stop.id)?.hold?.reason).toBe('session-ended-elsewhere');
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`))).toEqual([pcEntry]);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  await page.evaluate(() => renderTimeAckStatus());
  await expect(page.locator('#accounting-review')).toContainText('Stop · Work');
  // Rolled back for good: the base build's own Keep server version fences the command but, as 7e86d4a does for any
  // Stop that carries captured time, keeps it for resolution instead of discarding it. Nothing is lost or written.
  build = 'old';
  await page.reload();
  await page.waitForFunction(() => accountingIdentity() && window._accountingSourcesSeen?.size === 4, null, { timeout: 30000 });
  const status = page.locator('#time-ack-status');
  await status.getByRole('button', { name: 'Keep server version' }).click();
  await status.getByRole('button', { name: 'Confirm keep server' }).click();
  await page.waitForFunction(id => accountingCoordinator().snapshot().queue.find(op => op.id === id)?.reason === 'captured-time-needs-resolution',
    stop.id, { timeout: 20000 });
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${stop.id}`)).toBe(true);
  expect(await rawOriginal(page, stop.id)).toMatchObject({ id: stop.id, input: stop.input });
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`))).toEqual([pcEntry]);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  // Rolling forward once more, M2 still offers the held Stop's uncovered time and settles it: one entry, empty queue.
  build = 'new';
  await page.reload(); await pinned(page);
  await page.evaluate(() => renderTimeAckStatus());
  const review = page.locator('#accounting-review');
  await review.getByRole('button', { name: 'Log this time' }).click(); await review.getByRole('button', { name: 'Confirm log' }).click();
  await page.waitForFunction(() => accountingCoordinator().snapshot().queue.length === 0, null, { timeout: 20000 });
  const work = Object.values(await world.read(`rooms/uid_${uid}/entries`)).filter(row => row.activity === 'Work').sort((x, y) => x.ts - y.ts);
  expect(work).toEqual([pcEntry, expect.objectContaining({ tsStart: t0 + 20 * MIN, ts: t0 + 35 * MIN, retro: true })]);
  await page.evaluate(at => window.__setNow(at), t0 + 60 * MIN);
  expect(await page.evaluate(() => _startTimer('After rollback'))).toBe(true);
  await page.evaluate(at => window.__setNow(at), t0 + 70 * MIN);
  expect(await page.evaluate(() => captureOrdinaryTimer('stop'))).toBe(true);
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`)).filter(row => row.activity === 'After rollback')).toHaveLength(1);
});

test('baseline: on 7e86d4a alone the same overtaken Stop stays stuck, and Keep server version ends in the same retained state', async ({ page }) => {
  const uid = 'm2_baseline_stop', world = await emulator.fresh(rules);
  build = 'old';
  const t0 = T_TAP - 30 * MIN;
  await open(page, world, uid, { at: t0 - MIN }); await pinned(page);
  expect(await page.evaluate(() => typeof TimerCommand)).toBe('undefined');
  await page.evaluate(at => window.__setNow(at), t0);
  expect(await page.evaluate(() => _startTimer('Work'))).toBe(true);
  await page.waitForFunction(() => !accountingCoordinator().snapshot().queue.length);
  const session = await world.read(`rooms/uid_${uid}/timer`);
  await page.route(restPattern(uid), route => route.abort('failed'));
  await page.evaluate(at => window.__setNow(at), t0 + 35 * MIN);
  expect(await page.evaluate(() => captureOrdinaryTimer('stop'))).toBe(true);
  const stop = (await live(page)).find(op => op.input.ordinary?.kind === 'stop');
  await world.seed(`rooms/uid_${uid}/entries/e_${t0 + 20 * MIN}`, { id: t0 + 20 * MIN, tsStart: t0, ts: t0 + 20 * MIN, updatedAt: t0 + 20 * MIN,
    blockIntervalMin: 20, date: '2026-12-06', activity: 'Work', energy: 'deep', onPlan: true, retro: false,
    _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: 'op_pc_stop_entry_065' } });
  await world.seed(`rooms/uid_${uid}/timer`, await page.evaluate(session => TimeAckCore.stamp(session, { ...session, running: false, ownerDeviceId: 'pc-device', lastTask: null }, 'op_pc_stop_065'), session));
  await page.unroute(restPattern(uid));
  await page.evaluate(() => accountingCoordinator().drain());
  await page.waitForFunction(id => accountingCoordinator().snapshot().queue[0]?.id === id && accountingCoordinator().snapshot().queue[0].phase === 'conflict', stop.id);
  await page.evaluate(() => accountingCoordinator().drain());
  expect(await page.evaluate(() => accountingCoordinator().snapshot().queue[0].phase)).toBe('conflict'); // the trap
  await page.evaluate(() => renderTimeAckStatus());
  const status = page.locator('#time-ack-status');
  await status.getByRole('button', { name: 'Keep server version' }).click();
  await status.getByRole('button', { name: 'Confirm keep server' }).click();
  await page.waitForFunction(id => accountingCoordinator().snapshot().queue.find(op => op.id === id)?.reason === 'captured-time-needs-resolution',
    stop.id, { timeout: 20000 });
});

test('mixed builds: a phone shape settled by M2 loads in 7e86d4a with no recovery prompt and its archived Start intact', async ({ page }) => {
  const uid = 'm2_mixed_settled', world = await emulator.fresh(rules);
  const { head } = await phoneShape(page, world, uid);
  await page.evaluate(() => localStorage.removeItem('ta3-accounting-flag-no-auto-settle'));
  await page.reload();
  await page.waitForFunction(() => accountingIdentity() && !accountingCoordinator().snapshot().queue.length && !accountingCoordinator().captures(roomCode).length,
    null, { timeout: 30000 });
  const m2 = await envelope(page), entriesBefore = await world.read(`rooms/uid_${uid}/entries`);
  build = 'old';
  await page.reload();
  await page.waitForFunction(() => accountingIdentity() && window._accountingSourcesSeen?.size === 4, null, { timeout: 30000 });
  // Rework 2 (TASK-069 re-review): a confirmed read a source listener captures on load can sit in the queue for a moment
  // (it is a read, never a re-send); let the queue settle before the snapshot. A re-sent, held or conflicting command
  // never leaves the queue this way, and the history and entries checks below are unchanged.
  await expect.poll(() => page.evaluate(async () => { await accountingCoordinator().drain(); return accountingCoordinator().snapshot().queue; }),
    { timeout: 20000 }).toEqual([]);
  // Another refresh can begin right after that, so the state is read in the same moment as the queue is empty.
  const old = await (await page.waitForFunction(() => { const state = accountingCoordinator().snapshot();
    return !state.queue.length && { legacyError: !!window._accountingLegacyLoadError, state, running, currentTask }; }, null, { timeout: 20000 })).jsonValue();
  expect(old.legacyError).toBe(false);
  expect(old.state.queue).toEqual([]);
  expect(old.state.history.find(op => op.id === head.id)).toEqual(m2.history.find(op => op.id === head.id));
  expect({ running: old.running, currentTask: old.currentTask }).toEqual({ running: true, currentTask: 'Deep work' });
  await expect(page.locator('#time-ack-status')).toBeHidden();
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(entriesBefore);
});

test('rebase: a never-sent Start whose basis changed only by a time-neutral Away/Break re-stamp lands with its own op id and tap time', async ({ page }) => {
  const uid = 'm2_rebase', world = await emulator.fresh(rules);
  await open(page, world, uid); await pinned(page);
  await page.route(restPattern(uid), route => route.abort('failed'));
  await page.evaluate(at => window.__setNow(at), T_TAP);
  expect(await page.evaluate(() => _startTimer('Rebased work'))).toBe(true);
  const start = await page.evaluate(async () => { const c = accountingCoordinator(); await c.drain(); return c.snapshot().queue.find(op => op.input.ordinary?.kind === 'start'); });
  // Another device re-stamped the inactive Away/Break (newer revisions, otherwise unchanged): the 87be0b4 shape.
  const aux = await page.evaluate(op => Object.fromEntries(['awayState', 'breakState'].map(path => {
    const before = op.input.auxBefore[path], shape = before || (path === 'breakState' ? { active: false } : { active: false, ownerRoom: op.owner });
    return [path, TimeAckCore.stamp(before, { ...shape, active: false }, `op_peer_aux_065_${path}`)];
  })), start);
  for (const [path, value] of Object.entries(aux)) await world.seed(`rooms/uid_${uid}/${path}`, JSON.parse(JSON.stringify(value)));
  const patches = [];
  page.on('request', request => { if (request.method() === 'PATCH' && request.url().includes(`uid_${uid}`)) patches.push(request.postData() || ''); });
  await page.waitForFunction(stamp => TimeAckCore.same(accountingCoordinator().snapshot().committed?.value?.serverAway ?? null, stamp)
    || TimeAckCore.same(_accountingRawAway ?? null, stamp), JSON.parse(JSON.stringify(aux.awayState)));
  await page.unroute(restPattern(uid));
  await page.evaluate(at => window.__setNow(at), T_TAP + MIN);
  await page.evaluate(() => accountingCoordinator().drain());
  await page.waitForFunction(id => accountingCoordinator().snapshot().history.some(op => op.id === id && op.phase === 'local-applied'), start.id, { timeout: 20000 });
  const timer = await world.read(`rooms/uid_${uid}/timer`);
  expect(timer).toMatchObject({ running: true, lastTask: 'Rebased work', taskStartTime: T_TAP, _csWrite: { operationId: start.id } });
  expect(patches.filter(body => body.includes(start.id))).toHaveLength(1);
  // Rebased onto R: the Start's CAS on the inactive Away/Break rows is built on the peer's newer revisions.
  for (const [path, value] of Object.entries(aux)) {
    expect((await world.read(`rooms/uid_${uid}/${path}`))._csWrite).toMatchObject({ operationId: start.id, baseRevision: value._csWrite.revision });
  }
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${start.id}`)).toBeNull();
});

test('T3: the device that does not own the session stops it in one press; one entry from the original start; the owner stops its heartbeat', async ({ page, browser }) => {
  const uid = 'm2_remote_stop', world = await emulator.fresh(rules);
  const pcContext = await browser.newContext({ serviceWorkers: 'block' });
  await pcContext.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
  try {
    const pc = await pcContext.newPage();
    await open(pc, world, uid, { device: 'pc-device', at: T_TAP }); await pinned(pc);
    expect(await pc.evaluate(() => _startTimer('Work'))).toBe(true);
    await pc.waitForFunction(() => !!localStorage.getItem(accountLocalKey('ta3-heartbeat-ts')));
    // The phone, at 360 px, on its default My Day screen (review must-fix 7): Stop sits on the timer card next to Take over.
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page, world, uid, { device: 'phone-device', at: T_TAP + 25 * MIN }); await pinned(page);
    await page.waitForFunction(() => running && currentTask === 'Work');
    await page.evaluate(() => renderToday());
    const card = page.locator('#household-timer');
    await expect(card).toBeVisible();
    await expect(card.getByRole('button', { name: 'Take over' })).toBeVisible();
    const stop = card.getByRole('button', { name: 'Stop' });
    await expect(stop).toBeVisible();
    expect((await stop.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('my-day-remote-stop-360.png') });
    // The Today action strip offers the same Stop (secondary section).
    await expect(page.locator('#today-action-stop')).toHaveCount(1);
    await stop.click();
    await page.waitForFunction(() => !running, null, { timeout: 20000 });
    const server = { timer: await world.read(`rooms/uid_${uid}/timer`), entries: Object.values(await world.read(`rooms/uid_${uid}/entries`) || {}) };
    expect(server.timer.running).toBe(false);
    expect(server.entries).toEqual([expect.objectContaining({ activity: 'Work', tsStart: T_TAP, ts: T_TAP + 25 * MIN })]);
    await pc.waitForFunction(() => !running, null, { timeout: 20000 });
    await expect.poll(() => pc.evaluate(() => localStorage.getItem(accountLocalKey('ta3-heartbeat-ts')))).toBeNull();
    for (const tab of [page, pc]) { await tab.reload(); await pinned(tab); }
    expect(await page.evaluate(() => ({ running, queue: accountingCoordinator().snapshot().queue.length }))).toEqual({ running: false, queue: 0 });
    expect(await pc.evaluate(() => ({ running, queue: accountingCoordinator().snapshot().queue.length }))).toEqual({ running: false, queue: 0 });
    expect(Object.values(await world.read(`rooms/uid_${uid}/entries`))).toHaveLength(1);
  } finally { await pcContext.close(); }
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// TASK-065 rework: regression tests per independent-review must-fix (MF1..MF7) and should-fix (SF). Each MF test fails
// when this spec serves c7c78ce's runtime (M2_RUNTIME_REF=c7c78ce) and passes on the reworked runtime.
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

// IndexedDB fault injection (the reviewer's method): a row read back for command `id` loses its explicit
// `dependsOn: null` ('drop-null': structural, invisible to an RTDB-normalising comparison) or has `at` shifted ('shift-at').
async function idbFaults(page) {
  await page.addInitScript(() => {
    const desc = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'result');
    Object.defineProperty(IDBRequest.prototype, 'result', { configurable: true, get() {
      const value = desc.get.call(this);
      let fault = null;
      try { fault = JSON.parse(localStorage.getItem('__idb-fault') || 'null'); } catch { fault = null; }
      if (!fault || !value || typeof value !== 'object' || value.record?.id !== fault.id) return value;
      const copy = structuredClone(value);
      if (fault.mode === 'drop-null') delete copy.record.dependsOn; else copy.record.at += 1;
      return copy;
    } });
  });
}
const setFault = (page, fault) => page.evaluate(f => f ? localStorage.setItem('__idb-fault', JSON.stringify(f)) : localStorage.removeItem('__idb-fault'), fault);
const fenceOf = (world, uid, id) => world.read(`rooms/uid_${uid}/timeAckCancellations/${id}`);
const serverEntries = async (world, uid) => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {});
const settledAs = (page, id, phase, timeout = 20000) => page.waitForFunction(({ id, phase }) =>
  accountingCoordinator().snapshot().history.some(op => op.id === id && op.phase === phase), { id, phase }, { timeout });
const heldIn = (page, id, timeout = 20000) => page.waitForFunction(id => accountingCoordinator().snapshot().queue.find(op => op.id === id)?.hold, id, { timeout });
// A running session another device published over `before`, shaped as buildTimerPayload shapes it.
function peerTimer(page, before, { start, task = 'Work', device = 'pc-device', id = 'op_pc_session_rw', anchor = start } = {}) {
  return page.evaluate(({ before, start, task, device, id, anchor }) => JSON.parse(JSON.stringify(TimeAckCore.stamp(before, { lastTask: task, running: true,
    stopped: false, intervalSecs: 1800, startedAt: anchor, taskStartTime: anchor, trackingStartedAt: start, blockStartTime: anchor, pausedRemaining: null,
    ownerDeviceId: device, mode: null, focusPhase: null, takeover: false, updatedAt: anchor, updatedBy: device, deviceName: device,
    ownerRoom: roomCode }, id))), { before, start, task, device, id, anchor });
}
// An offline Start on this device, captured and sealed but never sent.
async function offlineStart(page, uid, task = 'Work') {
  await page.route(restPattern(uid), route => route.abort('failed'));
  await page.evaluate(at => window.__setNow(at), T_TAP);
  expect(await page.evaluate(task => _startTimer(task), task)).toBe(true);
  return page.evaluate(async () => { const c = accountingCoordinator(); await c.drain(); return c.snapshot().queue.find(op => op.input.ordinary?.kind === 'start'); });
}

test('MF1: an archive read-back missing an explicit null or with a changed value settles nothing and writes no fence; offline the command stays byte-identical', async ({ page }) => {
  const uid = 'rw_mf1_bytes', world = await emulator.fresh(rules);
  await idbFaults(page);
  const { head, fixture } = await phoneShape(page, world, uid);
  const original = JSON.parse(fixture).queue[0];
  expect(original.id).toBe(head.id);
  expect(Object.hasOwn(original, 'dependsOn') && original.dependsOn === null).toBe(true); // the explicit null the fault drops
  // Offline first load with M2 on: the stale head stays byte-identical.
  await page.route(restPattern(uid), route => route.abort('failed'));
  await page.evaluate(() => localStorage.removeItem('ta3-accounting-flag-no-auto-settle'));
  await page.reload();
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
  for (let i = 0; i < 2; i++) await page.evaluate(() => accountingCoordinator().drain());
  expect(JSON.stringify((await envelope(page)).queue.find(op => op.id === head.id))).toBe(JSON.stringify(original));
  // MF6 fallback (owner 2026-12-09): never offered for the 4:05 Start, which M2 classifies (here it waits for a read).
  expect(await page.evaluate(id => accountingKeepServerOffered(id), head.id)).toBe(false);
  await expect(page.getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
  // Online, but the read-back drops `dependsOn: null`: no settlement, no fence, the command byte-identical.
  await setFault(page, { id: head.id, mode: 'drop-null' });
  await page.unroute(restPattern(uid));
  await page.reload(); await pinned(page);
  for (let i = 0; i < 2; i++) await page.evaluate(() => accountingCoordinator().drain());
  expect(await fenceOf(world, uid, head.id)).toBeNull();
  expect(JSON.stringify((await envelope(page)).queue.find(op => op.id === head.id))).toBe(JSON.stringify(original));
  // Classified as overtaken (its archive is what fails): still never the fallback, and a direct call is refused unchanged.
  expect(await page.evaluate(id => accountingCoordinator().verdictOf(id), head.id)).toBe('superseded');
  expect(await page.evaluate(id => accountingKeepServerOffered(id), head.id)).toBe(false);
  expect(await page.evaluate(id => accountingCoordinator().cancel(id), head.id)).toMatchObject({ status: 'resolution-unavailable', reason: 'keep-server-not-offered' });
  expect(JSON.stringify((await envelope(page)).queue.find(op => op.id === head.id))).toBe(JSON.stringify(original));
  // A changed value is refused the same way.
  await setFault(page, { id: head.id, mode: 'shift-at' });
  for (let i = 0; i < 2; i++) await page.evaluate(() => accountingCoordinator().drain());
  expect(await fenceOf(world, uid, head.id)).toBeNull();
  expect(JSON.stringify((await envelope(page)).queue.find(op => op.id === head.id))).toBe(JSON.stringify(original));
  // An exact copy: settles once, with the exact original as its evidence.
  await setFault(page, null);
  await page.evaluate(() => accountingCoordinator().drain());
  await settledAs(page, head.id, 'fenced-reconciled');
  expect(await fenceOf(world, uid, head.id)).toBe(true);
  expect(JSON.stringify((await envelope(page)).history.find(op => op.id === head.id).evidence.originalOperation)).toBe(JSON.stringify(original));
  expect(JSON.stringify(await rawOriginal(page, head.id))).toBe(JSON.stringify(original));
});

test('MF1: the rebase path archives the exact original first: with a mismatched read-back the Start is never sent', async ({ page }) => {
  const uid = 'rw_mf1_rebase', world = await emulator.fresh(rules);
  await idbFaults(page);
  await open(page, world, uid); await pinned(page);
  const start = await offlineStart(page, uid, 'Rebased work');
  const aux = await page.evaluate(op => Object.fromEntries(['awayState', 'breakState'].map(path => {
    const before = op.input.auxBefore[path], shape = before || (path === 'breakState' ? { active: false } : { active: false, ownerRoom: op.owner });
    return [path, TimeAckCore.stamp(before, { ...shape, active: false }, `op_peer_aux_rw_${path}`)];
  })), start);
  for (const [path, value] of Object.entries(aux)) await world.seed(`rooms/uid_${uid}/${path}`, JSON.parse(JSON.stringify(value)));
  await setFault(page, { id: start.id, mode: 'drop-null' });
  const patches = [];
  page.on('request', request => { if (request.method() === 'PATCH' && request.url().includes(`uid_${uid}`)) patches.push(request.postData() || ''); });
  await page.unroute(restPattern(uid));
  await page.evaluate(at => window.__setNow(at), T_TAP + MIN);
  for (let i = 0; i < 3; i++) await page.evaluate(() => accountingCoordinator().drain());
  expect(patches.filter(body => body.includes(start.id))).toEqual([]);
  expect((await world.read(`rooms/uid_${uid}/timer`))?._csWrite?.operationId ?? null).not.toBe(start.id);
  await setFault(page, null);
  await page.evaluate(() => accountingCoordinator().drain());
  await settledAs(page, start.id, 'local-applied');
  expect(await world.read(`rooms/uid_${uid}/timer`)).toMatchObject({ running: true, taskStartTime: T_TAP, _csWrite: { operationId: start.id } });
  expect(patches.filter(body => body.includes(start.id))).toHaveLength(1);
  expect(await rawOriginal(page, start.id)).toEqual({ ...start, phase: 'conflict', reason: 'ordinary-auxiliary-source-changed', replannable: true });
});

test('MF2: a never-sent Start overtaken only by THIS device\'s own change is held (visible, non-blocking), never archived or fenced', async ({ page }) => {
  const uid = 'rw_mf2_self', world = await emulator.fresh(rules);
  await open(page, world, uid); await pinned(page);
  const start = await offlineStart(page, uid);
  // Another tab of the SAME device started a session meanwhile: owner and writer are this device.
  await world.seed(`rooms/uid_${uid}/timer`, await peerTimer(page, start.input.timerBefore, { start: T_TAP - MIN, task: 'Other tab', device: 'phone-device', id: 'op_phone_tab2_rw' }));
  await page.unroute(restPattern(uid));
  await page.evaluate(() => accountingCoordinator().drain());
  await heldIn(page, start.id);
  const held = (await envelope(page)).queue.find(op => op.id === start.id);
  expect(held.hold.reason).toBe('not-overtaken-by-peer');
  expect(held.resolution).toBeUndefined();
  expect(await fenceOf(world, uid, start.id)).toBeNull();
  await page.evaluate(() => renderTimeAckStatus());
  await expect(page.locator('#accounting-review')).toContainText('Kept for review.');
  await expect(page.locator('#accounting-review').getByRole('button', { name: 'Archive' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
});

test('MF2: a SENT Start whose reply was lost while the timer moved on two revisions (proof U) is held, never archived', async ({ page }) => {
  const uid = 'rw_mf2_lostack', world = await emulator.fresh(rules);
  await open(page, world, uid); await pinned(page);
  // The PATCH leaves the device but fails without a reply: the device cannot know whether it landed. Every request
  // after it fails until the peer has moved the timer on two revisions (so neither L nor N3 can be proved: U).
  let state = 'armed';
  await page.route(restPattern(uid), async route => {
    if (state === 'armed' && route.request().method() === 'PATCH') state = 'lost';
    if (state === 'lost') { await route.abort('failed'); return; }
    await route.continue();
  });
  await page.evaluate(at => window.__setNow(at), T_TAP);
  await page.evaluate(() => { window.__press = _startTimer('Work'); });
  await expect.poll(async () => (await live(page)).find(op => op.input.ordinary?.kind === 'start')?.phase ?? null).toBe('unknown');
  const start = (await live(page)).find(op => op.input.ordinary?.kind === 'start');
  expect(start.attempts).toBeGreaterThan(0);
  const a = await peerTimer(page, await world.read(`rooms/uid_${uid}/timer`), { start: T_TAP + 1000, id: 'op_pc_rw_a' });
  await world.seed(`rooms/uid_${uid}/timer`, await peerTimer(page, a, { start: T_TAP + 2000, id: 'op_pc_rw_b' }));
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.context().route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
  await page.evaluate(() => accountingCoordinator().drain());
  await heldIn(page, start.id);
  const held = (await envelope(page)).queue.find(op => op.id === start.id);
  expect(held.hold.reason).toBe('outcome-unknown');
  expect(held.resolution).toBeUndefined();
  expect(await fenceOf(world, uid, start.id)).toBeNull();
});

test('MF2: a Stop whose peer entry ends one minute earlier (inside the old two-minute seam) is held with that minute loggable', async ({ page }) => {
  const uid = 'rw_mf2_seam', world = await emulator.fresh(rules);
  const { t0, stop } = await heldStop(page, world, uid, { pcEnd: 34 });
  const held = (await envelope(page)).queue.find(op => op.id === stop.id);
  expect(held.hold).toMatchObject({ reason: 'session-ended-elsewhere', gaps: [[t0 + 34 * MIN, t0 + 35 * MIN]] });
  await page.evaluate(() => renderTimeAckStatus());
  await expect(page.locator('#accounting-review')).toContainText('Not covered by any session: 4:09 AM → 4:10 AM (1m).');
  // A due automatic ping can retain the same gap; assert the captured Stop's own action.
  const stopLog = page.locator('#accounting-review').getByRole('button', { name: 'Log this time' })
    .and(page.locator(`[data-review-key="log:${stop.id}"]`));
  await expect(stopLog).toBeVisible();
  expect(await fenceOf(world, uid, stop.id)).toBeNull();
});

test('MF2: uncovered time first seen eight days later stays loggable across reloads and a device-id change, and is logged once', async ({ page }) => {
  const uid = 'rw_mf2_late', world = await emulator.fresh(rules);
  const { head } = await phoneShape(page, world, uid, { pcStart: T_TAP + MIN });
  await page.evaluate(at => window.__setNow(at), T_TAP + 8 * 86400000);
  await page.evaluate(() => localStorage.removeItem('ta3-accounting-flag-no-auto-settle'));
  await page.reload();
  await settledAs(page, head.id, 'fenced-reconciled', 30000);
  const review = page.locator('#accounting-review');
  await page.evaluate(() => renderTimeAckStatus());
  await expect(review.getByRole('button', { name: 'Log this time' })).toBeVisible();
  await page.reload(); await pinned(page); await page.evaluate(() => renderTimeAckStatus());
  await expect(review.getByRole('button', { name: 'Log this time' })).toBeVisible();
  // Same browser storage and account, new device id: still visible and resolvable.
  await page.evaluate(() => localStorage.setItem('ta3-device-id', 'phone-device-renamed'));
  await page.reload(); await pinned(page); await page.evaluate(() => renderTimeAckStatus());
  await review.getByRole('button', { name: 'Log this time' }).click();
  await review.getByRole('button', { name: 'Confirm log' }).click();
  await expect.poll(async () => (await serverEntries(world, uid)).filter(row => row.activity === 'Work').length).toBe(1);
  expect((await serverEntries(world, uid)).find(row => row.activity === 'Work')).toMatchObject({ tsStart: T_TAP, ts: OBSERVED, retro: true });
  await page.evaluate(() => renderTimeAckStatus());
  await expect(review.getByRole('button', { name: 'Log this time' })).toHaveCount(0);
});

test('MF6: "Keep server version" is re-checked when the user acts: a held head is never cancelled or fenced', async ({ page }) => {
  const uid = 'rw_mf6_act', world = await emulator.fresh(rules);
  const { stop } = await heldStop(page, world, uid);
  const before = JSON.stringify((await envelope(page)).queue.find(op => op.id === stop.id));
  await page.evaluate(id => timeAckUserAction('keep-server', id), stop.id);
  await page.evaluate(() => timeAckUserAction('keep-server'));
  expect(await page.evaluate(id => accountingCoordinator().cancel(id), stop.id)).toMatchObject({ status: 'resolution-unavailable' });
  expect(await fenceOf(world, uid, stop.id)).toBeNull();
  expect(JSON.stringify((await envelope(page)).queue.find(op => op.id === stop.id))).toBe(before);
});

test('MF6: "Keep server version" with a ping held ahead of the Stop is refused: nothing is cancelled and no time is logged twice', async ({ page }) => {
  const uid = 'rw_mf6_ping_first', world = await emulator.fresh(rules);
  const { t0, stop, pcEntry, stopped } = await heldStop(page, world, uid, { pingFirst: true });
  await page.waitForFunction(id => { const queue = accountingCoordinator().snapshot().queue; return queue.length === 2 && queue.every(op => op.hold) && queue[1].id === id; }, stop.id);
  const before = (await envelope(page)).queue, ping = before[0];
  expect(await page.evaluate(() => window.__pinged)).toEqual({ shown: true, owner: 'phone-device' });
  expect(ping).toMatchObject({ input: { name: 'ping' }, at: t0 + 35 * MIN });
  // The Stop is not the head, so it is refused; the head is the held ping, so it is refused as well.
  await page.evaluate(id => timeAckUserAction('keep-server', id), stop.id);
  await page.evaluate(() => timeAckUserAction('keep-server'));
  expect(await page.evaluate(id => accountingCoordinator().cancel(id), stop.id)).toMatchObject({ status: 'resolution-head-required', retained: true });
  expect(await page.evaluate(id => accountingCoordinator().cancel(id), ping.id)).toMatchObject({ status: 'resolution-unavailable', reason: 'held-command', retained: true });
  for (const { id } of [stop, ping]) expect(await fenceOf(world, uid, id)).toBeNull();
  expect(JSON.stringify((await envelope(page)).queue)).toBe(JSON.stringify(before));
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  expect(await serverEntries(world, uid)).toEqual([pcEntry]);
  // The Stop offers the uncovered 15 minutes; the ping has none of its own, so it offers nothing (TASK-128; before, both offered them and the first one logged won).
  const items = await page.evaluate(() => accountingReviewItems().filter(item => item.loggable));
  const gaps = [[t0 + 20 * MIN, t0 + 35 * MIN]];
  expect(items.map(({ id, gaps }) => ({ id, gaps }))).toEqual([{ id: stop.id, gaps }]);
  expect(await page.evaluate(item => logAccountingKept(item), items[0])).toBe(true);
  expect(await page.evaluate(({ item, id }) => logAccountingKept({ ...item, id }), { item: items[0], id: ping.id })).toBe(false);
  await page.evaluate(() => accountingCoordinator().drain());
  expect((await serverEntries(world, uid)).sort((a, b) => a.ts - b.ts))
    .toEqual([pcEntry, expect.objectContaining({ activity: 'Work', tsStart: t0 + 20 * MIN, ts: t0 + 35 * MIN, retro: true })]);
  expect(await page.evaluate(() => accountingReviewItems().filter(item => item.loggable))).toEqual([]);
});

test('MF3: "Log this time" re-checks coverage at send time: a peer device that logs the same time first is never duplicated', async ({ page, browser }) => {
  const uid = 'rw_mf3_race', world = await emulator.fresh(rules);
  const { head } = await phoneShape(page, world, uid, { pcStart: T_TAP + MIN });
  await page.evaluate(() => localStorage.removeItem('ta3-accounting-flag-no-auto-settle'));
  await page.reload();
  await settledAs(page, head.id, 'fenced-reconciled', 30000);
  // A real second device (its own storage) logs a covering entry while the phone's notice is on screen.
  const pcContext = await browser.newContext({ serviceWorkers: 'block' });
  await pcContext.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
  try {
    const pc = await pcContext.newPage();
    await open(pc, world, uid, { device: 'pc-device', at: OBSERVED + 2 * MIN }); await pinned(pc);
    let armed = false;
    await page.route(restPattern(uid), async route => {
      if (armed && route.request().method() === 'GET') {
        armed = false; // the peer's write lands between the phone's local decision and its authoritative read
        expect(await pc.evaluate(({ from, to }) => stageAccountingChange('retro-log', draft => {
          const entry = { id: to, ts: to, tsStart: from, blockIntervalMin: 1, date: '2026-12-06', activity: 'Peer work', energy: 'deep', onPlan: true, retro: true, updatedAt: to };
          entry.category = getBucket(entry); entry.originalLabel = entry.energy; draft.entries.push(entry);
        }), { from: T_TAP - 5000, to: OBSERVED + 10000 })).toBe(true);
      }
      await route.continue();
    });
    await page.evaluate(() => renderTimeAckStatus());
    const review = page.locator('#accounting-review');
    await review.getByRole('button', { name: 'Log this time' }).click();
    armed = true;
    await review.getByRole('button', { name: 'Confirm log' }).click();
    await page.waitForFunction(() => accountingCoordinator().snapshot().history.some(op => op.eventKey?.startsWith('kept:') && op.phase === 'fenced-reconciled'), null, { timeout: 20000 });
    expect(armed).toBe(false);
    const rows = await serverEntries(world, uid);
    expect(rows.filter(row => ['Work', 'Peer work'].includes(row.activity)).map(row => row.activity)).toEqual(['Peer work']);
    const kept = (await envelope(page)).history.find(op => op.eventKey?.startsWith('kept:'));
    expect(kept).toMatchObject({ resolution: 'superseded-command', evidence: { classification: { reason: 'kept-span-covered' } } });
    await page.waitForFunction(() => entries.some(entry => entry.activity === 'Peer work'));
    await page.evaluate(() => renderTimeAckStatus());
    await expect(review.getByRole('button', { name: 'Log this time' })).toHaveCount(0);
  } finally { await pcContext.close(); }
});

test('MF3: an offline Start + Stop offer their time once (TASK-128), and a stale copy of the other line logs nothing: exactly one entry', async ({ page }) => {
  const uid = 'rw_mf3_chain', world = await emulator.fresh(rules);
  await open(page, world, uid); await pinned(page);
  const start = await offlineStart(page, uid);
  await page.evaluate(async ({ id, at }) => { window.__setNow(at); await accountingCoordinator().observeProvisional(id, at); }, { id: start.id, at: T_TAP + 10 * MIN });
  expect(await page.evaluate(() => captureOrdinaryTimer('stop'))).toBe(true);
  await world.seed(`rooms/uid_${uid}/timer`, await peerTimer(page, start.input.timerBefore, { start: T_TAP + 20 * MIN }));
  await page.evaluate(at => window.__setNow(at), T_TAP + 21 * MIN);
  await page.unroute(restPattern(uid));
  for (let i = 0; i < 3; i++) await page.evaluate(() => accountingCoordinator().drain());
  await page.waitForFunction(() => accountingReviewItems().length === 2, null, { timeout: 20000 });
  const items = await page.evaluate(() => accountingReviewItems()), first = items.find(item => item.loggable), other = items.find(item => !item.loggable);
  // The Stop offers the time; the Start stays listed as a notice, without the same minutes a second time.
  expect(items.map(item => [item.kind, item.gaps]).sort()).toEqual([['held', [[T_TAP, T_TAP + 10 * MIN]]], ['notice', []]]);
  expect([other.id, other.span]).toEqual([start.id, [T_TAP, T_TAP + 10 * MIN]]);
  // As a page of the build before still has it on its screen.
  const second = { ...other, gaps: first.gaps, loggable: true };
  expect(await page.evaluate(item => logAccountingKept(item), first)).toBe(true);
  // A stale copy of the other item, pressed afterwards, logs nothing.
  expect(await page.evaluate(item => logAccountingKept(item), second)).toBe(false);
  await page.evaluate(() => accountingCoordinator().drain());
  const work = (await serverEntries(world, uid)).filter(row => row.activity === 'Work');
  expect(work).toEqual([expect.objectContaining({ tsStart: T_TAP, ts: T_TAP + 10 * MIN, retro: true })]);
  await page.evaluate(() => renderTimeAckStatus());
  await expect(page.locator('#accounting-review').getByRole('button', { name: 'Log this time' })).toHaveCount(0);
  await page.waitForFunction(() => !accountingCoordinator().snapshot().queue.some(op => op.hold), null, { timeout: 20000 });
});

test('MF3: a reload between the confirmed log and the fence resumes the held command to "logged" (no stuck item)', async ({ page }) => {
  const uid = 'rw_mf3_resume', world = await emulator.fresh(rules);
  const { t0, stop, pcEntry } = await heldStop(page, world, uid);
  await page.evaluate(() => { window.resolveAccountingHeld = async () => false; }); // the tab dies before it resolves
  await page.evaluate(() => renderTimeAckStatus());
  const review = page.locator('#accounting-review');
  await review.getByRole('button', { name: 'Log this time' }).click();
  await review.getByRole('button', { name: 'Confirm log' }).click();
  await expect.poll(async () => (await serverEntries(world, uid)).filter(row => row.retro).length).toBe(1);
  expect((await envelope(page)).queue.find(op => op.id === stop.id)?.hold).toBeTruthy();
  await page.reload(); await pinned(page);
  await settledAs(page, stop.id, 'fenced-reconciled');
  expect((await envelope(page)).history.find(op => op.id === stop.id).evidence.disposition).toBe('logged-by-user');
  const work = (await serverEntries(world, uid)).filter(row => row.activity === 'Work').sort((x, y) => x.ts - y.ts);
  expect(work).toEqual([pcEntry, expect.objectContaining({ tsStart: t0 + 20 * MIN, ts: t0 + 35 * MIN, retro: true })]);
  await page.evaluate(() => renderTimeAckStatus());
  await expect(page.locator('#accounting-review')).toBeHidden();
});

// The non-owning phone (clock at `phoneAt`) sees a session the PC started at `start`, on its default My Day card.
async function remoteSession(page, world, uid, { start = T_TAP, phoneAt }) {
  await open(page, world, uid, { device: 'phone-device', at: phoneAt }); await pinned(page);
  await world.seed(`rooms/uid_${uid}/timer`, await peerTimer(page, null, { start }));
  await page.waitForFunction(start => running && taskStartTime === start && timerOwnerDeviceId === 'pc-device', start, { timeout: 20000 });
  await page.evaluate(() => renderToday());
}
const cardStop = page => page.locator('#household-timer').getByRole('button', { name: 'Stop' });
// The one-press Stop through stopAndLog, the handler both the card (MF7) and the Today strip call, so the MF4/MF6 send-time
// tests also run against a build that has no card button (c7c78ce). Not awaited: an offline press stays in flight.
const pressStop = page => page.evaluate(() => { window.__stop = stopAndLog(); });

test('MF4: a one-press Stop from a device whose clock is behind the session start stops nothing and writes nothing', async ({ page }) => {
  const uid = 'rw_mf4_skew', world = await emulator.fresh(rules);
  await remoteSession(page, world, uid, { start: T_TAP, phoneAt: T_TAP - 5 * MIN });
  await pressStop(page);
  expect(await page.evaluate(() => window.__stop)).toBe(false);
  await page.evaluate(() => accountingCoordinator().drain());
  expect(await world.read(`rooms/uid_${uid}/timer`)).toMatchObject({ running: true, taskStartTime: T_TAP });
  expect(await serverEntries(world, uid)).toEqual([]);
  expect(await page.evaluate(() => running)).toBe(true);
  expect((await live(page)).filter(op => op.input.name === 'stop-and-log')).toEqual([]);
});

test('MF4: a sub-minute one-press Stop writes exactly one entry (exact start and end, 1-minute legacy field) in the same PATCH as the timer stop', async ({ page }) => {
  const uid = 'rw_mf4_short', world = await emulator.fresh(rules);
  // 20 s: the duration ROUNDS below one minute (30 s would round up to 1).
  await remoteSession(page, world, uid, { start: T_TAP, phoneAt: T_TAP + 20000 });
  await pressStop(page);
  await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`)).running).toBe(false);
  const timer = await world.read(`rooms/uid_${uid}/timer`), rows = await serverEntries(world, uid);
  expect(rows).toEqual([expect.objectContaining({ id: T_TAP + 20000, tsStart: T_TAP, ts: T_TAP + 20000, blockIntervalMin: 1 })]);
  expect(rows[0]._csWrite.operationId).toBe(timer._csWrite.operationId);
});

// The phone presses Stop at T+40 while offline; meanwhile the owner's auto-log logs [T, T+autoTo] and moves the anchor.
async function stopAfterAutoLog(page, world, uid, autoTo) {
  await remoteSession(page, world, uid, { start: T_TAP, phoneAt: T_TAP + 40 * MIN });
  await page.route(restPattern(uid), route => route.abort('failed'));
  await pressStop(page);
  await expect.poll(async () => (await live(page)).some(op => op.input.remoteStop)).toBe(true);
  const auto = { id: T_TAP + autoTo * MIN, tsStart: T_TAP, ts: T_TAP + autoTo * MIN, updatedAt: T_TAP + autoTo * MIN, blockIntervalMin: autoTo, date: '2026-12-06',
    activity: 'Work', energy: 'deep', onPlan: true, retro: false, autoLogged: true,
    _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: 'op_pc_autolog_rw' } };
  await world.seed(`rooms/uid_${uid}/entries/e_${auto.id}`, auto);
  await world.seed(`rooms/uid_${uid}/timer`, await peerTimer(page, await world.read(`rooms/uid_${uid}/timer`),
    { start: T_TAP, anchor: T_TAP + autoTo * MIN, id: 'op_pc_autolog_rw' }));
  await page.unroute(restPattern(uid));
  await page.evaluate(() => accountingCoordinator().drain());
  return auto;
}

test('MF4: an auto-log that advanced the anchor before the one-press Stop was sent: its entry starts at the new anchor', async ({ page }) => {
  const uid = 'rw_mf4_anchor', world = await emulator.fresh(rules);
  await stopAfterAutoLog(page, world, uid, 30);
  await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`)).running).toBe(false);
  const rows = (await serverEntries(world, uid)).sort((x, y) => x.ts - y.ts);
  expect(rows.map(row => [row.tsStart, row.ts])).toEqual([[T_TAP, T_TAP + 30 * MIN], [T_TAP + 30 * MIN, T_TAP + 40 * MIN]]);
});

test('MF4: an anchor that moved past the pressed endpoint holds the one-press Stop: the timer keeps running, nothing is lost or doubled', async ({ page }) => {
  const uid = 'rw_mf4_past', world = await emulator.fresh(rules);
  const auto = await stopAfterAutoLog(page, world, uid, 50);
  await page.waitForFunction(() => accountingCoordinator().snapshot().queue.some(op => op.input.remoteStop && op.hold), null, { timeout: 20000 });
  expect((await envelope(page)).queue.find(op => op.input.remoteStop).hold.reason).toBe('stop-endpoint-before-session');
  expect(await world.read(`rooms/uid_${uid}/timer`)).toMatchObject({ running: true, taskStartTime: T_TAP + 50 * MIN });
  expect((await serverEntries(world, uid)).map(row => row.id)).toEqual([auto.id]);
  await page.evaluate(() => renderTimeAckStatus());
  await expect(page.getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
});

test('MF6: a one-press Stop whose endpoint id another entry already uses is held; "Keep server version" is never offered for it', async ({ page }) => {
  const uid = 'rw_mf6_taken', world = await emulator.fresh(rules);
  await remoteSession(page, world, uid, { start: T_TAP, phoneAt: T_TAP + 25 * MIN });
  await page.route(restPattern(uid), route => route.abort('failed'));
  await pressStop(page);
  await expect.poll(async () => (await live(page)).some(op => op.input.remoteStop)).toBe(true);
  const end = T_TAP + 25 * MIN;
  await world.seed(`rooms/uid_${uid}/entries/e_${end}`, { id: end, tsStart: end - 30000, ts: end, updatedAt: end, blockIntervalMin: 1, date: '2026-12-06',
    activity: 'Other', energy: 'deep', onPlan: true, retro: true, _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: 'op_other_rw' } });
  await page.unroute(restPattern(uid));
  for (let i = 0; i < 2; i++) await page.evaluate(() => accountingCoordinator().drain());
  await page.waitForFunction(() => accountingCoordinator().snapshot().queue.some(op => op.input.remoteStop && op.hold), null, { timeout: 20000 });
  await page.evaluate(() => renderTimeAckStatus());
  await expect(page.getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
  await expect(page.locator('#accounting-review').getByRole('button', { name: 'Archive' })).toBeVisible();
  expect(await world.read(`rooms/uid_${uid}/timer`)).toMatchObject({ running: true, taskStartTime: T_TAP });
  expect((await serverEntries(world, uid)).map(row => row.activity)).toEqual(['Other']);
});

// A Reading scheduled block (09:00-09:30) captured offline; the server then has `seed` entries; then online.
async function scheduledShape(page, world, uid, seed, onRoute = null) {
  await open(page, world, uid); await pinned(page);
  await page.route(restPattern(uid), route => route.abort('failed'));
  await page.evaluate(at => window.__setNow(at), Date.parse('2026-12-06T10:00:00Z'));
  await page.evaluate(() => {
    const tsStart = Date.parse('2026-12-06T09:00:00Z'), ts = Date.parse('2026-12-06T09:30:00Z');
    const entry = { id: 'tpllog_reading_2026-12-06', ts, tsStart, updatedAt: Date.now(), blockIntervalMin: 30, date: '2026-12-06', activity: 'Reading',
      energy: 'learning', onPlan: true, retro: false, autoLogged: true, scheduledAutoLog: true, templateId: 'reading' };
    entry.category = getBucket(entry); entry.originalLabel = entry.energy;
    window.__scheduled = applyAutoTemplateEntries([entry], { notify: false });
  });
  await expect.poll(async () => (await live(page)).filter(op => op.input.name === 'scheduled-log').length).toBe(1);
  const op = (await live(page)).find(item => item.input.name === 'scheduled-log');
  for (const row of seed) {
    const tsStart = Date.parse(row.from), ts = Date.parse(row.to);
    await world.seed(`rooms/uid_${uid}/entries/e_${row.id}`, { id: row.id, tsStart, ts, updatedAt: ts, blockIntervalMin: Math.round((ts - tsStart) / MIN),
      date: '2026-12-06', activity: row.activity, energy: 'deep', onPlan: true, retro: true,
      _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: `op_seed_${row.id}_rw` } });
  }
  await page.unroute(restPattern(uid));
  if (onRoute) await page.route(restPattern(uid), onRoute);
  await page.evaluate(() => accountingCoordinator().drain());
  return op;
}

test('MF5: a delayed scheduled block over a slot fully covered by tracked work of ANOTHER activity is archived, not written', async ({ page }) => {
  const uid = 'rw_mf5_full', world = await emulator.fresh(rules);
  const op = await scheduledShape(page, world, uid, [{ id: 'deep', activity: 'Deep work', from: '2026-12-06T08:55:00Z', to: '2026-12-06T09:40:00Z' }]);
  await settledAs(page, op.id, 'fenced-reconciled');
  expect((await serverEntries(world, uid)).map(row => row.activity)).toEqual(['Deep work']);
});

test('MF5: partial coverage follows the design rule measured as a UNION: overlapping matching entries count once', async ({ page }) => {
  const uid = 'rw_mf5_union', world = await emulator.fresh(rules);
  // Two Reading entries of 10 min overlapping by 8: their sum (20 of 30 min) passes 50 %, their union (12 min) does not.
  const op = await scheduledShape(page, world, uid, [{ id: 'r1', activity: 'Reading', from: '2026-12-06T09:00:00Z', to: '2026-12-06T09:10:00Z' },
    { id: 'r2', activity: 'Reading', from: '2026-12-06T09:02:00Z', to: '2026-12-06T09:12:00Z' }]);
  await settledAs(page, op.id, 'local-applied');
  expect((await serverEntries(world, uid)).some(row => String(row.id) === 'tpllog_reading_2026-12-06')).toBe(true);
});

test('MF5: coverage another client adds between the check and the write is detected after the ACK and shown (never silent)', async ({ page }) => {
  const uid = 'rw_mf5_race', world = await emulator.fresh(rules);
  let injected = false;
  const op = await scheduledShape(page, world, uid, [], async route => {
    if (!injected && route.request().method() === 'PATCH' && (route.request().postData() || '').includes('tpllog_reading')) {
      injected = true;
      await world.seed(`rooms/uid_${uid}/entries/e_deep`, { id: 'deep', tsStart: Date.parse('2026-12-06T08:55:00Z'), ts: Date.parse('2026-12-06T09:40:00Z'),
        updatedAt: 1, blockIntervalMin: 45, date: '2026-12-06', activity: 'Deep work', energy: 'deep', onPlan: true, retro: true,
        _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: 'op_pc_race_rw' } });
    }
    await route.continue();
  });
  await page.waitForFunction(id => accountingCoordinator().snapshot().history.some(item => item.id === id && item.audit), op.id, { timeout: 20000 });
  const audited = (await envelope(page)).history.find(item => item.id === op.id);
  expect(audited.audit).toMatchObject({ kind: 'concurrent-coverage', overlaps: [expect.objectContaining({ id: 'tpllog_reading_2026-12-06', others: [expect.objectContaining({ id: 'deep' })] })] });
  await page.evaluate(() => renderTimeAckStatus());
  await expect(page.locator('#accounting-review')).toContainText('another device logged overlapping time at the same moment');
});

test('SF: the kill switch on an envelope that already holds M2 state: held items stay non-blocking, visible and resolvable, never Keep server', async ({ page }) => {
  const uid = 'rw_sf_kill', world = await emulator.fresh(rules);
  const { t0, stop, pcEntry } = await heldStop(page, world, uid);
  await page.evaluate(() => localStorage.setItem('ta3-accounting-flag-no-auto-settle', '1'));
  await page.reload(); await pinned(page);
  await page.evaluate(() => renderTimeAckStatus());
  const review = page.locator('#accounting-review');
  await expect(review).toContainText('Kept for review.');
  await expect(page.getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
  await page.evaluate(at => window.__setNow(at), t0 + 40 * MIN);
  expect(await page.evaluate(() => _startTimer('Next thing'))).toBe(true);
  await page.evaluate(at => window.__setNow(at), t0 + 50 * MIN);
  expect(await page.evaluate(() => captureOrdinaryTimer('stop'))).toBe(true);
  expect((await serverEntries(world, uid)).filter(row => row.activity === 'Next thing')).toHaveLength(1);
  await page.evaluate(() => renderTimeAckStatus());
  await review.getByRole('button', { name: 'Archive' }).click(); await review.getByRole('button', { name: 'Confirm archive' }).click();
  await page.waitForFunction(id => !accountingCoordinator().snapshot().queue.some(op => op.id === id), stop.id, { timeout: 20000 });
  expect(await fenceOf(world, uid, stop.id)).toBe(true);
  expect((await serverEntries(world, uid)).filter(row => row.activity === 'Work')).toEqual([pcEntry]);
});

test('SF: beside a held Stop, an entry edit, a scheduled block and an owner ping all land from the same device', async ({ page }) => {
  const uid = 'rw_sf_beside', world = await emulator.fresh(rules);
  const { t0, stop, pcEntry } = await heldStop(page, world, uid);
  expect(await page.evaluate(id => stageAccountingChange('edit-entry', draft => {
    const entry = draft.entries.find(item => String(item.id) === String(id)); entry.activity = 'Work (edited)'; entry.updatedAt = Date.now();
  }), pcEntry.id)).toBe(true);
  await page.evaluate(() => {
    const tsStart = Date.parse('2026-12-06T07:00:00Z'), ts = Date.parse('2026-12-06T07:20:00Z');
    const entry = { id: 'tpllog_stretch_2026-12-06', ts, tsStart, updatedAt: Date.now(), blockIntervalMin: 20, date: '2026-12-06', activity: 'Stretch',
      energy: 'admin', onPlan: true, retro: false, autoLogged: true, scheduledAutoLog: true, templateId: 'stretch' };
    entry.category = getBucket(entry); entry.originalLabel = entry.energy;
    return applyAutoTemplateEntries([entry], { notify: false });
  });
  await page.evaluate(at => window.__setNow(at), t0 + 40 * MIN);
  expect(await page.evaluate(() => _startTimer('Pinged work'))).toBe(true);
  await page.evaluate(at => window.__setNow(at), t0 + 71 * MIN);
  await page.evaluate(() => doPing());
  for (let i = 0; i < 2; i++) await page.evaluate(() => accountingCoordinator().drain());
  await page.waitForFunction(() => !accountingCoordinator().snapshot().queue.some(op => !op.hold), null, { timeout: 20000 });
  const rows = await serverEntries(world, uid);
  expect(rows.find(row => String(row.id) === String(pcEntry.id)).activity).toBe('Work (edited)');
  expect(rows.some(row => String(row.id) === 'tpllog_stretch_2026-12-06')).toBe(true);
  expect((await envelope(page)).history.some(op => op.input.name === 'ping' && op.phase === 'local-applied')).toBe(true);
  expect((await envelope(page)).queue.find(op => op.id === stop.id)?.hold?.reason).toBe('session-ended-elsewhere');
});

test('SF: faults between archive, fence and final read (fence refused, then final read lost) keep the marker; a reload settles exactly once', async ({ page }) => {
  const uid = 'rw_sf_fence', world = await emulator.fresh(rules);
  const { head } = await phoneShape(page, world, uid);
  const fencePattern = target => target.pathname === `/rooms/uid_${uid}/timeAckCancellations/${head.id}.json`;
  await page.route(fencePattern, route => route.abort('failed'));
  await page.evaluate(() => localStorage.removeItem('ta3-accounting-flag-no-auto-settle'));
  await page.reload(); await pinned(page);
  await page.waitForFunction(id => accountingCoordinator().snapshot().queue.find(op => op.id === id)?.resolution === 'archive-unconfirmed-start', head.id, { timeout: 20000 });
  expect(await fenceOf(world, uid, head.id)).toBeNull();
  expect(JSON.stringify(await rawOriginal(page, head.id))).toBe(JSON.stringify(head));
  // The fence lands, but the final read is lost.
  await page.unroute(fencePattern);
  let dropRead = false;
  await page.route(fencePattern, async route => { await route.continue(); dropRead = true; });
  await page.route(restPattern(uid), async route => { if (dropRead && route.request().method() === 'GET') { dropRead = false; await route.abort('failed'); return; } await route.continue(); });
  await page.evaluate(() => accountingCoordinator().drain());
  expect(await fenceOf(world, uid, head.id)).toBe(true);
  expect((await envelope(page)).queue.find(op => op.id === head.id)?.resolution).toBe('archive-unconfirmed-start');
  await page.unroute(fencePattern); await page.unroute(restPattern(uid));
  await page.reload(); await pinned(page);
  await settledAs(page, head.id, 'fenced-reconciled');
  const state = await envelope(page);
  expect(state.queue.filter(op => op.id === head.id)).toEqual([]);
  expect(state.history.filter(op => op.id === head.id)).toHaveLength(1);
  expect(JSON.stringify(state.history.find(op => op.id === head.id).evidence.originalOperation)).toBe(JSON.stringify(head));
});

test('SF: an owner ping in flight while the other device stops the session in one press: one entry, the ping is fenced, the owner stops its heartbeat', async ({ page, browser }) => {
  const uid = 'rw_sf_ping', world = await emulator.fresh(rules);
  const pcContext = await browser.newContext({ serviceWorkers: 'block' });
  await pcContext.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
  try {
    const pc = await pcContext.newPage();
    await open(pc, world, uid, { device: 'pc-device', at: T_TAP }); await pinned(pc);
    expect(await pc.evaluate(() => _startTimer('Work'))).toBe(true);
    await pc.waitForFunction(() => !!localStorage.getItem(accountLocalKey('ta3-heartbeat-ts')));
    // The PC's ping is captured and its PATCH held in flight.
    let release; const gate = new Promise(resolve => { release = resolve; });
    await pc.route(restPattern(uid), async route => { if (route.request().method() === 'PATCH') await gate; await route.continue(); });
    await pc.evaluate(at => window.__setNow(at), T_TAP + 24 * MIN);
    await pc.evaluate(() => { window.__ping = doPing(); });
    await expect.poll(async () => (await live(pc)).some(op => op.input.name === 'ping')).toBe(true);
    const ping = (await live(pc)).find(op => op.input.name === 'ping');
    await open(page, world, uid, { device: 'phone-device', at: T_TAP + 25 * MIN }); await pinned(page);
    await page.waitForFunction(() => running && timerOwnerDeviceId === 'pc-device');
    await page.evaluate(() => renderToday());
    await cardStop(page).click();
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`)).running).toBe(false);
    release();
    await pc.waitForFunction(id => accountingCoordinator().snapshot().history.some(op => op.id === id), ping.id, { timeout: 30000 });
    const settled = (await envelope(pc)).history.find(op => op.id === ping.id);
    expect(settled.phase).toBe('fenced-reconciled');
    expect(await fenceOf(world, uid, ping.id)).toBe(true);
    await pc.waitForFunction(() => !running, null, { timeout: 20000 });
    await expect.poll(() => pc.evaluate(() => localStorage.getItem(accountLocalKey('ta3-heartbeat-ts')))).toBeNull();
    expect((await serverEntries(world, uid)).map(row => [row.tsStart, row.ts])).toEqual([[T_TAP, T_TAP + 25 * MIN]]);
    await pc.unroute(restPattern(uid));
    await pc.evaluate(at => window.__setNow(at), T_TAP + 30 * MIN);
    expect(await pc.evaluate(() => _startTimer('Later work'))).toBe(true);
    expect(await world.read(`rooms/uid_${uid}/timer`)).toMatchObject({ running: true, lastTask: 'Later work' });
    // The remote Stop also triggers a read-only refresh (`hydrate-accounting`); it drains on its own. Wait for the queue to
    // be empty instead of sampling it once (hosted CI 48299401269 sampled that read still captured).
    await expect.poll(async () => (await envelope(pc)).queue, { timeout: 20000 }).toEqual([]);
  } finally { await pcContext.close(); }
});

// ── MF6 owner decision (2026-12-09): the backed-up "Keep server version" for a conflict M2 cannot classify ───────────
// The shape hosted CI 47935440502 exposed: an automatic log captured with the device clock running backwards behind an
// accepted 45-minute parent ends in `observation-end-precedes-source`, which no M2 rule classifies.
// TASK-066 recovers this exact shape automatically (its time is already in the confirmed parent). `undecided: true`
// makes TASK-066's recovery return no decision (TimerCommand.recover -> null), the case the fallback remains for.
async function reversedAutomaticLog(page, world, uid, { undecided = false } = {}) {
  const t0 = T_TAP;
  if (undecided) await page.addInitScript(() => {
    let value;
    Object.defineProperty(globalThis, 'TimerCommand', { configurable: true, get: () => value,
      set: next => { value = next && { ...next, recover: () => null }; } });
  });
  await open(page, world, uid, { at: t0 }); await pinned(page);
  expect(await page.evaluate(() => _startTimer('PC Time'))).toBe(true);
  await page.evaluate(ts => window.__setNow(ts), t0 + 45 * MIN);
  let release, submitted = false; const held = new Promise(resolve => { release = resolve; });
  await page.route(restPattern(uid), async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const response = await route.fetch(); submitted = true; await held; await route.fulfill({ response });
  });
  const parent = page.evaluate(({ start, end }) => autoLogBlock('PC Time', 'shallow', start, end), { start: t0, end: t0 + 45 * MIN });
  await expect.poll(() => submitted).toBe(true);
  await page.evaluate(ts => window.__setNow(ts), t0 + 42 * MIN);
  const child = page.evaluate(({ start, end }) => autoLogBlock('PC Time', 'shallow', start, end), { start: t0, end: t0 + 42 * MIN });
  await expect.poll(async () => (await live(page)).filter(op => op.input.name === 'automatic-log').length).toBe(2);
  const original = (await live(page)).find(op => op.input.name === 'automatic-log' && op.input.observation.facts.entry.ts === t0 + 42 * MIN);
  release(); await Promise.allSettled([parent, child]); await page.unroute(restPattern(uid));
  if (!undecided) return { t0, original };
  await page.reload(); await pinned(page);
  await page.waitForFunction(id => accountingCoordinator().snapshot().queue[0]?.id === id && accountingCoordinator().snapshot().queue[0].phase === 'conflict', original.id);
  const head = (await envelope(page)).queue[0];
  expect(head).toMatchObject({ id: original.id, reason: 'observation-end-precedes-source' });
  return { t0, head };
}

test('MF6 fallback: an unclassified automatic log is backed up byte-exact, replaced by the saved version, and read by 7e86d4a after a rollback', async ({ page }) => {
  const uid = 'mf6_fallback_mixed', world = await emulator.fresh(rules);
  const { t0, head } = await reversedAutomaticLog(page, world, uid, { undecided: true });
  expect(await page.evaluate(() => TimerCommand.recover(null))).toBeNull();
  const entriesBefore = await world.read(`rooms/uid_${uid}/entries`);
  expect(Object.values(entriesBefore).map(row => [row.tsStart, row.ts])).toEqual([[t0, t0 + 45 * MIN]]);
  // Offered only because M2 could not classify it; the status line says so in plain words.
  expect(await page.evaluate(id => accountingCoordinator().verdictOf(id), head.id)).toBeNull();
  expect(await page.evaluate(id => accountingKeepServerOffered(id), head.id)).toBe('backed-up');
  await page.evaluate(() => renderTimeAckStatus());
  const status = page.locator('#time-ack-status');
  await expect(status).toContainText("couldn't be matched with your other devices");
  // Offline at the moment of action: nothing changes (the original stays durable and in the queue).
  await page.route(restPattern(uid), route => route.abort('failed'));
  expect(await page.evaluate(id => accountingCoordinator().cancel(id), head.id)).toMatchObject({ status: 'resolution-unavailable', reason: 'inspection-unconfirmed' });
  expect(JSON.stringify((await envelope(page)).queue[0])).toBe(JSON.stringify(head));
  await page.unroute(restPattern(uid));
  await status.getByRole('button', { name: 'Keep server version', exact: true }).click();
  await page.getByRole('dialog', { name: 'Use the saved version?' }).getByRole('button', { name: 'Back up and use saved version' }).click();
  await expect.poll(async () => (await envelope(page)).history.find(op => op.id === head.id)?.phase).toBe('fenced-reconciled');
  const m2 = await envelope(page), kept = m2.history.find(op => op.id === head.id);
  expect(JSON.stringify(kept.evidence.originalOperation)).toBe(JSON.stringify(head));
  expect(JSON.stringify(await rawOriginal(page, head.id))).toBe(JSON.stringify(head));
  expect(kept.evidence).toMatchObject({ disposition: 'kept-server-by-user', automatic: false, classification: { reason: 'kept-server-by-user', span: [t0, t0 + 42 * MIN] } });
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(entriesBefore);
  expect(await page.evaluate(() => entries.filter(entry => !entry.deleted).length)).toBe(1);
  // Rollback: 7e86d4a on the same storage reads it as settled history, shows no recovery prompt and sends nothing.
  build = 'old';
  const sent = [];
  page.on('request', request => { if (['PATCH', 'PUT'].includes(request.method()) && request.url().includes(`uid_${uid}`)) sent.push(request.postData() || ''); });
  await page.reload();
  await page.waitForFunction(() => accountingIdentity() && window._accountingSourcesSeen?.size === 4, null, { timeout: 30000 });
  expect(await page.evaluate(() => typeof TimerCommand)).toBe('undefined');
  await page.evaluate(() => accountingCoordinator().drain());
  const old = await page.evaluate(() => ({ legacyError: !!window._accountingLegacyLoadError, state: accountingCoordinator().snapshot(), entries: entries.length }));
  expect(old.legacyError).toBe(false);
  expect(old.state.queue.filter(op => op.input.name !== 'hydrate-accounting')).toEqual([]);
  expect(old.state.history.find(op => op.id === head.id)).toEqual(kept);
  expect(old.entries).toBe(1);
  expect(sent.filter(body => body.includes(head.id))).toEqual([]);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(entriesBefore);
  // Roll forward: M2 reads the same storage; nothing is re-sent, duplicated or lost.
  build = 'new';
  await page.reload(); await pinned(page);
  expect((await envelope(page)).history.find(op => op.id === head.id)).toEqual(kept);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(entriesBefore);
});

// ── TASK-066 (owner 2026-12-09) ────────────────────────────────────────────────────────────────────────────────────
// (a) Quick Save with a backwards clock. Production 7e86d4a alone shortened a saved 45-minute entry to 42 here
// (D:/ChronaSenseQualificationEvidence/20261209-task066/prod-7e86d4a-quicksave-probe.*); hosted CI 47935440502 hit it.
test('TASK-066: a Save with the clock behind the last Save is refused; the saved entry and timer stay byte-identical', async ({ page }) => {
  const uid = 't066_save_clock', world = await emulator.fresh(rules);
  await open(page, world, uid, { at: T_TAP }); await pinned(page);
  expect(await page.evaluate(() => _startTimer('Writing'))).toBe(true);
  await page.evaluate(ts => window.__setNow(ts), T_TAP + 45 * MIN);
  expect(await page.evaluate(() => { quickLogBusy = false; return _doQuickSave('Writing', 'deep'); })).toBe(true);
  const saved = await world.read(`rooms/uid_${uid}`);
  expect(Object.values(saved.entries).map(entry => [entry.tsStart - T_TAP, entry.ts - T_TAP])).toEqual([[0, 45 * MIN]]);
  const commands = async () => (await live(page)).filter(op => op.input.name === 'quick-save').length
    + await page.evaluate(() => accountingCoordinator().snapshot().history.filter(op => op.input.name === 'quick-save').length);
  const before = await commands();
  // The device clock moves back 3 minutes: behind the block's start (the timer anchor at T+45).
  await page.evaluate(ts => window.__setNow(ts), T_TAP + 42 * MIN);
  expect(await page.evaluate(() => { quickLogBusy = false; return _doQuickSave('Writing', 'deep'); })).not.toBe(true);
  await expect(page.locator('#toast')).toContainText("This device's clock is behind this session's last recorded time, so nothing was logged");
  expect(await commands()).toBe(before);                                       // nothing captured
  const after = await world.read(`rooms/uid_${uid}`);
  expect(after.entries).toEqual(saved.entries);
  expect(after.timer.taskStartTime).toBe(saved.timer.taskStartTime);
  expect(after.timer.blockStartTime).toBe(saved.timer.blockStartTime);
  expect(await page.evaluate(() => entries.filter(entry => !entry.deleted).map(entry => [entry.tsStart, entry.ts])))
    .toEqual([[T_TAP, T_TAP + 45 * MIN]]);
  // Extending never pulls a saved end earlier, even when the clock is past the block start: an entry this device sees
  // ending at T+48 (in memory only) with the clock at T+46 is refused before anything is captured.
  await page.evaluate(ts => window.__setNow(ts), T_TAP + 46 * MIN);
  expect(await page.evaluate(end => {
    quickLogBusy = false; const entry = entries.find(item => !item.deleted), was = entry.ts; entry.ts = end;
    return _doQuickSave('Writing', 'deep').finally(() => { entry.ts = was; });
  }, T_TAP + 48 * MIN)).not.toBe(true);
  expect(await commands()).toBe(before);
  expect((await world.read(`rooms/uid_${uid}`)).entries).toEqual(saved.entries);
  // The shared automatic-log draft never shortens an entry either.
  expect(await page.evaluate(({ t, min }) => {
    const draft = { entries: [{ id: t + 45 * min, ts: t + 45 * min, tsStart: t, activity: 'Writing', energy: 'deep', blockIntervalMin: 45 }] };
    const result = draftAutoLogBlock(draft, 'Writing', 'deep', t + 40 * min, t + 42 * min);
    return { result, ts: draft.entries[0].ts, count: draft.entries.length };
  }, { t: T_TAP, min: MIN })).toEqual({ result: null, ts: T_TAP + 45 * MIN, count: 1 });
  // With the clock right again the next Save extends the same entry to exactly T+50.
  await page.evaluate(ts => window.__setNow(ts), T_TAP + 50 * MIN);
  // TASK-071: the 30-minute ping has been due since T+30 and the page's own ticker fires it whenever the clock jumps;
  // a Save pressed while it is in flight waits. Fire it here and let it settle first (a ping never moves the session
  // start, so the Save still extends from T+45).
  await page.evaluate(() => (running && Date.now() >= timerStartedAt + totalSecs * 1000) ? doPing() : false);
  await expect.poll(() => page.evaluate(() => accountingHasPending())).toBe(false);
  expect(await page.evaluate(() => { quickLogBusy = false; return _doQuickSave('Writing', 'deep'); })).toBe(true);
  expect(Object.values((await world.read(`rooms/uid_${uid}`)).entries).filter(entry => !entry.deleted)
    .map(entry => [entry.tsStart - T_TAP, entry.ts - T_TAP])).toEqual([[0, 50 * MIN]]);
});

// (b) Automatic recovery of conflicts M2's classifier leaves unclassified.
test('TASK-066: an unclassified automatic log already inside the confirmed parent is archived automatically (0 taps) and read by 7e86d4a after a rollback', async ({ page }) => {
  const uid = 't066_auto_covered', world = await emulator.fresh(rules);
  const { t0, original } = await reversedAutomaticLog(page, world, uid);
  await expect.poll(async () => (await envelope(page)).history.find(op => op.id === original.id)?.phase).toBe('fenced-reconciled');
  await expect.poll(async () => (await envelope(page)).queue.filter(op => op.input.name !== 'hydrate-accounting').length).toBe(0);
  const m2 = await envelope(page), settled = m2.history.find(op => op.id === original.id);
  expect(settled).toMatchObject({ resolution: 'superseded-command', settledWrites: {},
    evidence: { automatic: true, disposition: 'archived-unconfirmed-attempt', classification: { reason: 'unclassified-covered', proof: 'N1', gaps: [] } } });
  expect(settled.evidence.originalOperation.id).toBe(original.id);
  expect(settled.evidence.originalOperation.input).toEqual(original.input);
  expect(JSON.stringify(await rawOriginal(page, original.id))).toBe(JSON.stringify(settled.evidence.originalOperation));
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${original.id}`)).toBe(true);
  const entriesBefore = await world.read(`rooms/uid_${uid}/entries`);
  expect(Object.values(entriesBefore).map(row => [row.tsStart, row.ts])).toEqual([[t0, t0 + 45 * MIN]]);
  // A short plain notice; nothing to log, no "Keep server version", nothing waiting.
  await page.evaluate(() => renderTimeAckStatus());
  await expect(page.locator('#accounting-review')).toContainText('was already logged, so this copy was backed up on this device and not logged again');
  await expect(page.locator('#accounting-review').getByRole('button', { name: 'Log this time' })).toHaveCount(0);
  expect(await page.evaluate(() => accountingKeepServerOffered())).toBe(false);
  // Rollback: 7e86d4a reads it as settled history and sends nothing for it.
  build = 'old';
  const sent = [];
  page.on('request', request => { if (['PATCH', 'PUT'].includes(request.method()) && request.url().includes(`uid_${uid}`)) sent.push(request.postData() || ''); });
  await page.reload();
  await page.waitForFunction(() => accountingIdentity() && window._accountingSourcesSeen?.size === 4, null, { timeout: 30000 });
  await page.evaluate(() => accountingCoordinator().drain());
  const old = await page.evaluate(() => ({ legacyError: !!window._accountingLegacyLoadError, state: accountingCoordinator().snapshot() }));
  expect(old.legacyError).toBe(false);
  expect(old.state.queue.filter(op => op.input.name !== 'hydrate-accounting')).toEqual([]);
  expect(old.state.history.find(op => op.id === original.id)).toEqual(settled);
  expect(sent.filter(body => body.includes(original.id))).toEqual([]);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(entriesBefore);
  // Roll forward: nothing re-sent, duplicated or lost.
  build = 'new';
  await page.reload(); await pinned(page);
  expect((await envelope(page)).history.find(op => op.id === original.id)).toEqual(settled);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(entriesBefore);
});

test('TASK-066: a Stop pressed with the clock behind its session start is held, blocks nothing, survives a 7e86d4a rollback unsent, and Archive settles it', async ({ page }) => {
  const uid = 't066_clock_stop', world = await emulator.fresh(rules);
  await open(page, world, uid, { at: T_TAP }); await pinned(page);
  expect(await page.evaluate(() => _startTimer('Writing'))).toBe(true);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toMatchObject({ running: true, taskStartTime: T_TAP });
  await page.route(restPattern(uid), route => route.abort('failed'));
  await page.evaluate(ts => window.__setNow(ts), T_TAP - 5 * MIN);              // the device clock jumps back
  await page.evaluate(() => stopAndLog());
  const stop = (await live(page)).find(op => op.input.ordinary?.kind === 'stop');
  expect(stop.input.ordinary.endpoint).toBe(T_TAP - 5 * MIN);
  await page.unroute(restPattern(uid));
  await page.evaluate(ts => window.__setNow(ts), T_TAP + 20 * MIN);
  await page.evaluate(() => accountingCoordinator().drain());
  const held = (await envelope(page)).queue.find(op => op.id === stop.id);
  expect(held).toMatchObject({ phase: 'conflict', replannable: false, hold: { reason: 'clock-behind' } });
  expect(held.input).toEqual(stop.input);
  const copy = await rawOriginal(page, stop.id);
  expect(copy.id).toBe(stop.id); expect(copy.input).toEqual(stop.input); expect(copy.hold).toBeUndefined();
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${stop.id}`)).toBeNull();
  expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();               // nothing invented
  await page.evaluate(() => renderTimeAckStatus());
  await expect(page.locator('#accounting-review')).toContainText("this device's clock was behind when it was pressed");
  expect(await page.evaluate(() => accountingKeepServerOffered())).toBe(false);
  // Blocks nothing: the session is still running on the server; a Stop pressed now logs it once.
  await page.waitForFunction(() => running);
  await page.evaluate(ts => window.__setNow(ts), T_TAP + 30 * MIN);
  await page.evaluate(() => stopAndLog());
  await expect.poll(async () => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {}).map(row => [row.tsStart, row.ts]))
    .toEqual([[T_TAP, T_TAP + 30 * MIN]]);
  const entriesBefore = await world.read(`rooms/uid_${uid}/entries`);
  // Rollback: 7e86d4a never sends the held Stop; roll forward keeps it held.
  build = 'old';
  const sent = [];
  page.on('request', request => { if (['PATCH', 'PUT'].includes(request.method()) && request.url().includes(`uid_${uid}`)) sent.push(request.postData() || ''); });
  await page.reload();
  await page.waitForFunction(() => accountingIdentity() && window._accountingSourcesSeen?.size === 4, null, { timeout: 30000 });
  await page.evaluate(() => accountingCoordinator().drain());
  expect(sent.filter(body => body.includes(stop.id))).toEqual([]);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(entriesBefore);
  build = 'new';
  await page.reload(); await pinned(page);
  // Roll forward (TASK-066 rework, re-review should-fix 3): its session has ended and it logged nothing, so the held
  // Stop is archived automatically through the fence with its original bytes; no time written, no taps. The manual
  // "Archive" path is covered by 'a held Stop resolved with "Archive" settles as superseded through the fence'.
  await expect.poll(async () => { await page.evaluate(() => accountingCoordinator().drain());
    return (await envelope(page)).history.find(op => op.id === stop.id)?.evidence?.classification?.reason || null; }).toBe('held-session-ended');
  expect((await envelope(page)).history.find(op => op.id === stop.id).phase).toBe('fenced-reconciled');
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${stop.id}`)).toBe(true);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(entriesBefore);
});

// ── TASK-066 rework (independent re-review 2026-12-09, MF-1): one clock guard for every path that ends, starts or moves
// a block, Away, Break or the ping clock. Scenario of the review: Start "Writing" at T, Save at T+45 (confirmed [0,45],
// anchor 45), then the device clock moves back to T+42. Every path must refuse (or hold durably) and never shorten,
// move, overlap or duplicate the confirmed [0,45]; no entry may end at or before its start. Each case runs for the
// phone role and the PC role. These fail on 1a2a05c and on 7e86d4a (M2_RUNTIME_REF), except the Undo case, which
// pins that the user's own Undo keeps working.
//
// `act`: an app action through the retained, polled page.evaluate (holdEvaluates above).
const act = (page, fn, arg = null) => page.evaluate(fn, arg);
const clockRows = async (world, uid) => Object.values(await world.read(`rooms/uid_${uid}/entries`) || {})
  .filter(row => !row.deleted).map(row => ({ a: row.activity, s: (row.tsStart - T_TAP) / MIN, e: (row.ts - T_TAP) / MIN }))
  .sort((x, y) => x.s - y.s || x.e - y.e);
// Moves the page clock, then lets a ping the real-time ticker finds due land before the next step (pings are owner
// observations; a press racing one is refused by timeAckBlocks, which would make a step nondeterministic).
const at = async (page, minutes) => {
  await act(page, ts => window.__setNow(ts), T_TAP + minutes * MIN);
  await page.waitForTimeout(1200);
  await act(page, () => accountingCoordinator().drain());
};
const clockCommands = page => page.evaluate(() => {
  const c = accountingCoordinator();
  return [...c.snapshot().queue, ...c.snapshot().history, ...c.captures(roomCode).map(item => item.captured)]
    .filter(op => op.input.name !== 'hydrate-accounting').length;
});
// The confirmed [0,45] is never shortened or moved, nothing overlaps it, and no entry ends at or before its start.
function intact(rows) {
  for (const row of rows) expect(row.e, JSON.stringify(row)).toBeGreaterThan(row.s);
  const parent = rows.find(row => row.a === 'Writing' && row.s === 0);
  expect(parent?.e).toBeGreaterThanOrEqual(45);
  expect(rows.filter(row => row !== parent && row.s < parent.e && row.e > 0)).toEqual([]);
}
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
test.describe('TASK-086 End early', () => {
  test.use({ viewport: { width: 360, height: 800 }, userAgent: PHONE_UA });
  const base = T_TAP + 300 * MIN;
  const jump = (page, minutes) => act(page, ts => window.__setNow(ts), base + minutes * MIN);
  async function pair(phone, browser, uid, old = false) {
    const world = await emulator.fresh(rules);
    build = old ? 'old' : 'new';
    await open(phone, world, uid, { at: base, device: 'phone' }); await pinned(phone);
    build = 'new';
    expect(await act(phone, () => _startTimer('Writing'))).toBe(true);
    await jump(phone, 10);
    expect(await act(phone, () => startBreak(5))).toBe(true);
    const pc = await browser.newPage({ ...devices['Desktop Chrome'], serviceWorkers: 'block' });
    await pc.context().route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
    await open(pc, world, uid, { at: base + 11 * MIN, device: 'pc' }); await pinned(pc);
    await pc.waitForFunction(() => breakActive);
    return { world, pc };
  }
  const pending = async page => (await live(page)).filter(op => op.input.name !== 'hydrate-accounting')
    .map(op => [op.input.name, op.phase, op.reason]);
  async function settled(page, owner) {
    await expect.poll(() => act(page, () => [breakActive, running, timerOwnerDeviceId, timeAckBlocks('probe')]))
      .toEqual([false, true, owner, false]);
    await expect.poll(() => pending(page)).toEqual([]);
  }
  for (const mode of ['pc', 'phone', 'asleep', 'refresh', 'mixed']) test(`End early: ${mode}`, async ({ page, browser }) => {
    const uid = 't086' + mode, { world, pc } = await pair(page, browser, uid, mode === 'mixed');
    const owner = mode === 'phone' ? 'phone' : 'pc', ender = owner === 'phone' ? page : pc;
    try {
      await jump(page, 12); await jump(pc, 12);
      if (mode === 'asleep') await page.goto('about:blank');
      if (mode === 'refresh') {
        // Reload with the End durably captured, before its acknowledgement can be used.
        await pc.route(restPattern(uid), route => route.abort('failed'));
        await act(pc, () => endBreak());
        expect((await pending(pc)).map(([name]) => name)).toContain('break-end');
        await pc.unroute(restPattern(uid));
        await pc.reload(); await pinned(pc);
      } else expect(await act(ender, () => endBreak())).toBe(true);
      if (mode === 'asleep') { await page.goto(url); await pinned(page); }
      await settled(page, owner); await settled(pc, owner);
      if (mode !== 'mixed') await expect(page.locator('#break-active-row')).not.toHaveClass(/\bshow\b/);
      await expect(pc.locator('#break-active-row')).not.toHaveClass(/\bshow\b/);
      expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 300, e: 310 }, { a: 'Break', s: 310, e: 312 }]);
      expect(await world.read(`rooms/uid_${uid}/timer`)).toMatchObject({ lastTask: 'Writing', taskStartTime: base + 12 * MIN, ownerDeviceId: owner });
      if (mode !== 'pc' && mode !== 'phone') return;
      // Each device can log independently. Exercise Break and Focus once per resumed owner.
      for (const [device, client, start, end] of [['phone', page, '08:20', '08:30'], ['pc', pc, '08:40', '08:50']]) {
        await pinned(client);
        await act(client, ({ device, start, end }) => {
          openRetroLog();
          document.getElementById('retro-activity').value = 'Manual ' + device;
          document.getElementById('retro-start').value = start;
          document.getElementById('retro-end').value = end;
          setRetroEnergy('deep'); return saveRetroEntry();
        }, { device, start, end });
        await expect.poll(async () => (await clockRows(world, uid)).map(row => row.a)).toContain('Manual ' + device);
      }
      await jump(ender, 14); await pinned(ender);
      expect(await act(ender, () => startBreak(5))).toBe(true);
      await jump(ender, 16);
      expect(await act(ender, () => endBreak())).toBe(true);
      await jump(ender, 18);
      expect(await act(ender, () => enterFocusMode({ autoStart: true, task: 'Deep work' }))).toBe(true);
      expect(await world.read(`rooms/uid_${uid}/timer`)).toMatchObject({ running: true, mode: 'focus', ownerDeviceId: owner });
    } finally { await pc.close(); }
  });
  // Review M1: keep both the room REST transport and the SDK offline until the losing
  // End is durable and the winner has made another timer write.
  for (const offline of ['phone', 'pc']) for (const next of offline === 'phone'
    ? ['ping', 'switch', 'stop', 'new-break', 'focus'] : ['ping', 'switch']) {
    test(`M1 offline ${offline} returns after End then ${next}`, async ({ page, browser }) => {
      const uid = 't086' + offline + next, { world, pc } = await pair(page, browser, uid);
      const [loser, winner] = offline === 'phone' ? [page, pc] : [pc, page];
      const room = `rooms/uid_${uid}`, end = offline === 'phone' ? 12 : 15;
      try {
        await loser.route(restPattern(uid), route => route.abort('failed'));
        await act(loser, () => fbDb.goOffline());
        if (offline === 'pc') {
          await jump(pc, 12);
          await act(pc, () => { window.__end = endBreak(); });
          await expect.poll(async () => (await pending(pc)).map(op => op[0])).toContain('break-end');
        }
        await jump(winner, end);
        if (offline === 'phone') expect(await act(pc, () => endBreak())).toBe(true);
        await winner.waitForFunction(() => running && !breakActive);
        await pinned(winner);
        const ended = await world.read(room + '/breakState');
        await jump(winner, next === 'ping' ? end + 31 : 20);
        if (next === 'ping') await expect.poll(async () => (await world.read(room + '/timer')).blockStartTime)
          .toBe(base + (end + 31) * MIN);
        if (next === 'switch') expect(await act(winner, () => switchToTask('Reading'))).toBe(true);
        if (next === 'stop') expect(await act(winner, () => stopAndLog())).toBe(true);
        if (next === 'new-break') expect(await act(winner, () => startBreak(5))).toBe(true);
        if (next === 'focus') expect(await act(winner, () => enterFocusMode({ autoStart: true, task: 'Deep work' }))).toBe(true);
        await pinned(winner);
        const before = await world.read(room);
        expect(before.breakState._csWrite.revision).toBeGreaterThan(ended._csWrite.revision);
        expect(before.entries[`e_${base + end * MIN}`]._csWrite.operationId).toBe(ended._csWrite.operationId);
        await jump(loser, 60);
        await expect.poll(async () => (await pending(loser)).map(op => op[0])).toContain('break-end');
        await loser.unroute(restPattern(uid)); await act(loser, () => fbDb.goOnline());
        await pinned(loser);
        await expect.poll(() => pending(loser)).toEqual([]);
        await expect.poll(() => act(loser, () => timeAckBlocks('probe'))).toBe(false);
        if (next === 'focus') await expect(loser.locator('#break-active-row')).not.toHaveClass(/\bshow\b/);
        await expect(loser.locator('#accounting-review')).toContainText('This Break already ended');
        const after = await world.read(room);
        expect(after.entries).toEqual(before.entries);
        expect(after.timer).toEqual(before.timer);
        expect(after.breakState).toEqual(before.breakState);
        expect((await clockRows(world, uid)).filter(row => row.a === 'Break')).toEqual([{ a: 'Break', s: 310, e: 300 + end }]);
        await loser.reload(); await pinned(loser);
        await expect.poll(() => pending(loser)).toEqual([]);
        await expect.poll(() => act(loser, () => timeAckBlocks('probe'))).toBe(false);
        await act(loser, () => {
          openRetroLog(); document.getElementById('retro-activity').value = 'Manual';
          document.getElementById('retro-start').value = '08:20'; document.getElementById('retro-end').value = '08:30';
          setRetroEnergy('deep'); return saveRetroEntry();
        });
        await expect.poll(async () => (await clockRows(world, uid)).map(row => row.a)).toContain('Manual');
      } finally { await pc.close(); }
    });
  }
  // The SDK can deliver the winning End before the room read updates the displayed Break.
  for (const mode of ['wake', 'wake-ping', 'phone-press', 'pc-press', 'timer-only']) {
    test(`End during refresh: ${mode}`, async ({ page, browser }) => {
      const uid = 't086window' + mode, { world, pc } = await pair(page, browser, uid);
      const [loser, winner] = mode === 'pc-press' ? [pc, page] : [page, pc];
      const room = `rooms/uid_${uid}`, owner = winner === pc ? 'pc' : 'phone';
      const wake = mode.startsWith('wake');
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      try {
        await loser.route(restPattern(uid), async route => { await gate; await route.continue(); });
        if (wake) await act(loser, () => fbDb.goOffline());
        if (mode === 'timer-only') await act(loser, room => {
          for (const key of ['breakState', 'entries', 'awayState']) fbDb.ref(room + '/' + key).off('value');
        }, room);
        await jump(winner, 12);
        expect(await act(winner, () => endBreak())).toBe(true);
        if (mode === 'wake-ping') {
          await jump(winner, 43);
          await expect.poll(async () => (await world.read(room + '/timer')).blockStartTime).toBe(base + 43 * MIN);
        }
        const before = await world.read(room);
        if (wake) await act(loser, () => fbDb.goOnline());
        await loser.waitForFunction(id => _accountingRawTimer?._csWrite?.operationId === id, before.timer._csWrite.operationId);
        await expect.poll(() => act(loser, () => [breakActive, _accountingRawTimer.running, _accountingRawBreak.active]))
          .toEqual([true, true, mode === 'timer-only']);
        await jump(loser, wake ? 60 : 12 + 250 / MIN);
        if (wake) await expect(loser.locator('#break-countdown-text')).toHaveText('00:00');
        else await act(loser, () => { window.__end = endBreak(); });
        release();
        await pinned(loser);
        await expect.poll(() => pending(loser)).toEqual([]);
        await settled(loser, owner);
        await loser.reload(); await pinned(loser);
        await settled(loser, owner);
        const after = await world.read(room);
        for (const key of ['timer', 'entries', 'breakState']) expect(after[key]).toEqual(before[key]);
        expect((await clockRows(world, uid)).filter(row => row.a === 'Break')).toEqual([{ a: 'Break', s: 310, e: 312 }]);
      } finally { release(); await pc.close(); }
    });
  }
  // The timer can arrive before the Break listener even when the peer has already
  // stopped the resumed timer. Hold REST and leave just that listener attached.
  for (const how of ['press', 'expiry']) for (const next of ['stop', 'new-break', 'away', 'reset']) {
    test(`Non-running timer arrives first: ${how} after ${next}`, async ({ page, browser }) => {
      const uid = 't086first' + how + next, { world, pc } = await pair(page, browser, uid);
      const room = `rooms/uid_${uid}`;
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      try {
        await page.route(restPattern(uid), async route => { await gate; await route.continue(); });
        await act(page, room => {
          for (const key of ['breakState', 'entries', 'awayState']) fbDb.ref(room + '/' + key).off('value');
        }, room);
        await jump(pc, 12);
        expect(await act(pc, () => endBreak())).toBe(true);
        await jump(pc, 20);
        if (next === 'stop') await act(pc, () => stopAndLog());
        if (next === 'new-break') await act(pc, () => startBreak(50));
        if (next === 'away') await act(pc, () => startAway('Lunch'));
        if (next === 'reset') await act(pc, () => resetTimer());
        await pinned(pc);
        const before = await world.read(room);
        expect(before.timer.running).toBe(false);
        await page.waitForFunction(id => _accountingRawTimer?._csWrite?.operationId === id, before.timer._csWrite.operationId);
        expect(await act(page, () => [breakActive, _accountingRawBreak.active, _accountingRawBreak.startedAt,
          _accountingRawBreak._csWrite.operationId !== _accountingRawTimer._csWrite.operationId]))
          .toEqual([true, true, base + 10 * MIN, true]);
        await jump(page, how === 'expiry' ? 60 : 12.1);
        if (how === 'expiry') await expect(page.locator('#break-countdown-text')).toHaveText('00:00');
        else await act(page, () => { window.__end = endBreak(); });
        release();
        await pinned(page);
        await expect.poll(() => pending(page)).toEqual([]);
        await page.reload(); await pinned(page);
        expect(await pending(page)).toEqual([]);
        expect(await act(page, () => timeAckBlocks('probe'))).toBe(false);
        const after = await world.read(room);
        for (const key of ['timer', 'entries', 'breakState', 'awayState']) expect(after[key]).toEqual(before[key]);
        expect((await clockRows(world, uid)).filter(row => row.a === 'Break')).toEqual([{ a: 'Break', s: 310, e: 312 }]);
      } finally { release(); await pc.close(); }
    });
  }
  // Hold the PC's read (not yet sealed), or its PATCH (both planned on the same revision).
  for (const mode of ['read', 'patch', 'switch']) test(`concurrent End: ${mode}`, async ({ page, browser }) => {
    const uid = 't086' + mode, { world, pc } = await pair(page, browser, uid);
    let release, waiting = false;
    const gate = new Promise(resolve => { release = resolve; });
    try {
      await jump(page, 12);
      await jump(pc, 12 + 250 / MIN);
      await pc.route(restPattern(uid), async route => {
        if (route.request().method() === (mode === 'patch' ? 'PATCH' : 'GET')) {
          waiting = true; await gate;
        }
        await route.continue();
      });
      await act(pc, () => { window.__end = endBreak(); });
      await expect.poll(() => waiting).toBe(true);
      if (mode === 'switch') expect(await act(page, () => switchToTask('Reading'))).toBe(true);
      else expect(await act(page, () => endBreak())).toBe(true);
      release();
      expect(await act(pc, () => window.__end)).toBe(false);
      await pinned(pc);
      if (mode === 'switch') {
        await expect.poll(() => pending(pc)).toEqual([]); // TASK-128: the PC lost, had no work of its own after the break, and is not left waiting
        await expect(pc.locator('#accounting-review')).toContainText('This Break already ended on another device. No time was added twice.');
        expect(await world.read(`rooms/uid_${uid}/timer`)).toMatchObject({ lastTask: 'Reading', running: true });
      } else {
        await settled(page, 'phone'); await settled(pc, 'phone');
      }
      expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 300, e: 310 }, { a: 'Break', s: 310, e: 312 }]);
    } finally { release(); await pc.close(); }
  });
  test('A13 peer ends after the deadline', async ({ page, browser }) => {
    const uid = 't086late', { world, pc } = await pair(page, browser, uid);
    try {
      await jump(pc, 400);
      const accepted = await act(pc, () => endBreak());
      await jump(page, 490);
      await page.waitForFunction(() => !breakActive);
      await jump(pc, 491);
      await pinned(pc);
      await expect.poll(() => pending(pc)).toEqual([]);
      expect(accepted).toBe(true);
      await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 300, e: 310 }, { a: 'Break', s: 310, e: 315 }]);
    } finally { await pc.close(); }
  });
});
for (const role of [
  { name: 'phone', device: 'phone-device', use: { viewport: { width: 390, height: 844 }, userAgent: PHONE_UA } },
  { name: 'PC', device: 'pc-device', use: { viewport: { width: 1366, height: 900 } } },
]) test.describe(`TASK-066 clock guard (${role.name})`, () => {
  test.use(role.use);
  const id = suffix => `t066cg_${role.name.toLowerCase()}_${suffix}`;
  async function savedAt45(page, world, uid) {
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    expect(await act(page, () => _startTimer('Writing'))).toBe(true);
    await at(page, 45);
    expect(await act(page, () => { quickLogBusy = false; return _doQuickSave('Writing', 'deep'); })).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }]);
    const timer = await world.read(`rooms/uid_${uid}/timer`);
    expect([timer.running, (timer.taskStartTime - T_TAP) / MIN, (timer.blockStartTime - T_TAP) / MIN]).toEqual([true, 45, 45]);
    await at(page, 42);
    return { timer, commands: await clockCommands(page) };
  }
  // Refused at the press: nothing captured, server entries and timer byte-identical, a plain message.
  async function refused(page, world, uid, saved, result) {
    expect(result).not.toBe(true);
    await expect(page.locator('#toast')).toContainText("This device's clock is behind");
    expect(await clockCommands(page)).toBe(saved.commands);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }]);
    const timer = await world.read(`rooms/uid_${uid}/timer`);
    expect(timer).toEqual(saved.timer);
    expect((await world.read(`rooms/uid_${uid}/awayState`))?.active || false).toBe(false);
    expect((await world.read(`rooms/uid_${uid}/breakState`))?.active || false).toBe(false);
  }

  test('switch task with the clock behind the last Save is refused; with the clock right it logs the rest once', async ({ page }) => {
    const uid = id('switch'), world = await emulator.fresh(rules);
    const saved = await savedAt45(page, world, uid);
    await refused(page, world, uid, saved, await act(page, () => switchToTask('Reading')));
    await at(page, 60);
    expect(await act(page, () => switchToTask('Reading'))).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Writing', s: 45, e: 60 }]);
    await at(page, 70);
    await test.step('TASK-093: an eight-hour jump during a pending ping cannot inflate Reading', async () => {
      const result = await act(page, async () => {
        const pressed = Date.now(), ping = doPing();
        const pending = accountingCoordinator().captures(roomCode).map(item => item.captured.input.name);
        const stop = stopAndLog();
        window.__setNow(pressed + 8 * 3600000);
        const stopped = await stop;
        window.__setNow(pressed);
        await ping;
        await accountingCoordinator().drain();
        return { pending, stopped, running };
      });
      expect(result.pending).toContain('ping');
      const logged = (await serverEntries(world, uid)).filter(row => row.activity === 'Reading');
      expect(logged.map(row => row.blockIntervalMin)).toEqual([]);
      expect(result.stopped).not.toBe(true);
      expect(result.running).toBe(true);
    });
    await act(page, () => stopAndLog());
    await expect.poll(() => clockRows(world, uid)).toHaveLength(3);
    expect((await serverEntries(world, uid)).filter(row => row.activity === 'Reading')
      .map(row => row.blockIntervalMin)).toEqual([10]);
    intact(await clockRows(world, uid));
  });

  test('switch mid-block with the clock behind is refused: the anchor never moves back, a later Save cannot overlap', async ({ page }) => {
    const uid = id('midswitch'), world = await emulator.fresh(rules);
    const saved = await savedAt45(page, world, uid);
    await refused(page, world, uid, saved, await act(page, () => switchTaskMidBlock()));
    // The bypass the review found: a Save of another task at T+44 after the anchor moved back.
    await at(page, 44);
    expect(await act(page, () => { quickLogBusy = false; currentTask = 'Reading'; return _doQuickSave('Reading', 'learning'); })).not.toBe(true);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }]);
    await act(page, () => { currentTask = 'Writing'; });
    await at(page, 60);
    await act(page, () => switchTaskMidBlock());
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Writing', s: 45, e: 60 }]);
    intact(await clockRows(world, uid));
  });

  test('a Break started with the clock behind is refused: no Break or anchor before the last Save', async ({ page }) => {
    const uid = id('break'), world = await emulator.fresh(rules);
    const saved = await savedAt45(page, world, uid);
    await refused(page, world, uid, saved, await act(page, () => startBreak(10)));
    await at(page, 50);
    expect(await act(page, () => startBreak(10))).toBe(true);
    expect(((await world.read(`rooms/uid_${uid}/breakState`)).startedAt - T_TAP) / MIN).toBe(50);
    await at(page, 55);
    expect(await act(page, () => endBreak())).toBe(true);
    await expect.poll(async () => (await clockRows(world, uid)).find(row => row.a === 'Break')).toEqual({ a: 'Break', s: 50, e: 55 });
    intact(await clockRows(world, uid));
  });

  test('Away started with the clock behind is refused: no inverted or overlapping entry', async ({ page }) => {
    const uid = id('away'), world = await emulator.fresh(rules);
    const saved = await savedAt45(page, world, uid);
    await refused(page, world, uid, saved, await act(page, () => startAway('Lunch')));
    await at(page, 46);
    expect(await act(page, () => startAway('Lunch'))).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Writing', s: 45, e: 46 }]);
    intact(await clockRows(world, uid));
  });

  test('Away started exactly at the last Save writes no zero-length entry', async ({ page }) => {
    const uid = id('away_zero'), world = await emulator.fresh(rules);
    await savedAt45(page, world, uid);
    await at(page, 45);
    expect(await act(page, () => startAway('Lunch'))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/awayState`))?.active).toBe(true);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }]);
  });

  test('ending Away with the clock behind its start is refused; Away stays active; later it logs once', async ({ page }) => {
    const uid = id('away_end'), world = await emulator.fresh(rules);
    await savedAt45(page, world, uid);
    await at(page, 46);
    expect(await act(page, () => startAway('Lunch'))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/awayState`))?.active).toBe(true);
    const away = await world.read(`rooms/uid_${uid}/awayState`), rowsBefore = await clockRows(world, uid);
    const commands = await clockCommands(page);
    await at(page, 44);
    expect(await act(page, () => toggleAway())).not.toBe(true);
    await expect(page.locator('#toast')).toContainText("This device's clock is behind");
    expect(await clockCommands(page)).toBe(commands);
    expect(await world.read(`rooms/uid_${uid}/awayState`)).toEqual(away);
    expect(await clockRows(world, uid)).toEqual(rowsBefore);
    await at(page, 50);
    expect(await act(page, () => toggleAway())).toBe(true);
    await expect.poll(async () => (await clockRows(world, uid)).find(row => row.a === 'Lunch')).toEqual({ a: 'Lunch', s: 46, e: 50 });
    intact(await clockRows(world, uid));
  });

  test('a due ping fired with the clock behind never moves the server start back; a following Away cannot duplicate time', async ({ page }) => {
    const uid = id('ping'), world = await emulator.fresh(rules);
    const saved = await savedAt45(page, world, uid);
    // The ping is due (its capture happens synchronously inside doPing); the page's own clock field is put back at once.
    await act(page, () => { const was = timerStartedAt; timerStartedAt = Date.now() - totalSecs * 1000 - 1000;
      const pinged = doPing(); timerStartedAt = was; return pinged; });
    await act(page, () => accountingCoordinator().drain());
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(saved.timer);
    await at(page, 44);
    expect(await act(page, () => startAway('Lunch'))).not.toBe(true);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }]);
    await at(page, 47);
    expect(await act(page, () => startAway('Lunch'))).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Writing', s: 45, e: 47 }]);
    intact(await clockRows(world, uid));
  });

  test('a ping captured offline behind a queued Save is held at send time, never moves the start back, and blocks nothing', async ({ page }) => {
    const uid = id('ping_send'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    expect(await act(page, () => _startTimer('Writing'))).toBe(true);
    await page.route(restPattern(uid), route => route.abort('failed'));
    // Clock to T+45 and Save in one task, so the Save is captured before any ticker ping (it stays queued offline).
    await act(page, ts => { window.__setNow(ts); quickLogBusy = false; return _doQuickSave('Writing', 'deep'); }, T_TAP + 45 * MIN);
    await act(page, ts => window.__setNow(ts), T_TAP + 42 * MIN);
    const pings = () => page.evaluate(() => { const c = accountingCoordinator();
      return [...c.snapshot().queue, ...c.snapshot().history, ...c.captures(roomCode).map(item => item.captured)].filter(op => op.input.name === 'ping').map(op => op.id); });
    const known = await pings();
    // A due ping at T+42: captured against the page's view (the Save is not confirmed yet), so only the send-time check
    // can see that the clock is behind. The page's own clock field is put back at once so the queued Save still projects.
    await act(page, () => { const was = timerStartedAt; timerStartedAt = Date.now() - totalSecs * 1000 - 1000;
      const pinged = doPing(); timerStartedAt = was; return pinged; });
    const pingId = (await pings()).find(item => !known.includes(item));
    expect(pingId).toBeTruthy();
    await page.unroute(restPattern(uid));
    // Held as clock-behind (never sent), then archived automatically: a ping carries no time (should-fix 3 rule).
    await expect.poll(async () => { await act(page, () => accountingCoordinator().drain());
      return (await envelope(page)).history.find(op => op.id === pingId)?.evidence?.classification?.reason || null; }, { timeout: 30000 }).toBe('held-clock-ping');
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }]);
    const timer = await world.read(`rooms/uid_${uid}/timer`);
    expect([(timer.taskStartTime - T_TAP) / MIN, (timer.blockStartTime - T_TAP) / MIN]).toEqual([45, 45]);
    expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${pingId}`)).toBe(true);
    const settled = (await envelope(page)).history.find(op => op.id === pingId);
    expect(settled.phase).toBe('fenced-reconciled');
    expect(JSON.stringify(await rawOriginal(page, pingId))).toBe(JSON.stringify(settled.evidence.originalOperation));
    // Non-blocking: a Save with the clock right lands.
    await at(page, 50);
    expect(await act(page, () => { quickLogBusy = false; return _doQuickSave('Writing', 'deep'); })).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 50 }]);
  });

  test('a Stop held because the clock was behind is archived automatically once a later Stop ended its session (no taps, nothing lost)', async ({ page }) => {
    const uid = id('held_stop'), world = await emulator.fresh(rules);
    await savedAt45(page, world, uid);
    await act(page, () => stopAndLog());
    let stop;
    await expect.poll(async () => { await act(page, () => accountingCoordinator().drain());
      stop = (await envelope(page)).queue.find(op => op.hold); return stop?.hold?.reason || null; }).toBe('clock-behind');
    // While its session still runs it stays held (visible, non-blocking).
    await act(page, () => accountingCoordinator().drain());
    expect((await envelope(page)).queue.find(op => op.id === stop.id)?.hold?.reason).toBe('clock-behind');
    expect((await world.read(`rooms/uid_${uid}/timer`)).running).toBe(true);
    await at(page, 60);
    await page.waitForFunction(() => running);
    await act(page, () => stopAndLog());
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Writing', s: 45, e: 60 }]);
    // Next load: the session is over and the held Stop logged nothing, so it is archived (original read back first).
    await page.reload(); await pinned(page);
    await expect.poll(async () => { await act(page, () => accountingCoordinator().drain());
      return (await envelope(page)).history.find(op => op.id === stop.id)?.evidence?.classification?.reason || null; }, { timeout: 30000 }).toBe('held-session-ended');
    const settled = (await envelope(page)).history.find(op => op.id === stop.id);
    expect(settled).toMatchObject({ phase: 'fenced-reconciled', settledWrites: {}, evidence: { automatic: true } });
    expect(JSON.stringify(await rawOriginal(page, stop.id))).toBe(JSON.stringify(settled.evidence.originalOperation));
    expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${stop.id}`)).toBe(true);
    expect((await envelope(page)).queue.filter(op => op.input.name !== 'hydrate-accounting')).toEqual([]);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Writing', s: 45, e: 60 }]);
    await act(page, () => renderTimeAckStatus());
    await expect(page.locator('#accounting-review')).toContainText("was pressed while this device's clock was behind");
    await expect(page.locator('#accounting-review').getByRole('button', { name: 'Log this time' })).toHaveCount(0);
    // Rollback: 7e86d4a reads the archived record as settled history and sends nothing for it.
    build = 'old';
    const sent = [];
    page.on('request', request => { if (['PATCH', 'PUT'].includes(request.method()) && request.url().includes(`uid_${uid}`)) sent.push(request.postData() || ''); });
    await page.reload();
    await page.waitForFunction(() => accountingIdentity() && window._accountingSourcesSeen?.size === 4, null, { timeout: 30000 });
    await page.evaluate(() => accountingCoordinator().drain());
    expect(await page.evaluate(() => typeof TimerCommand)).toBe('undefined');
    expect(await page.evaluate(() => !!window._accountingLegacyLoadError)).toBe(false);
    expect((await envelope(page)).history.find(op => op.id === stop.id)).toEqual(settled);
    expect(sent.filter(body => body.includes(stop.id))).toEqual([]);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Writing', s: 45, e: 60 }]);
  });

  test('Undo of the Save with the clock behind still works (user intent): the log is removed and the anchor restored', async ({ page }) => {
    const uid = id('undo'), world = await emulator.fresh(rules);
    await savedAt45(page, world, uid);
    expect(await act(page, () => undoLastAction())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([]);
    const timer = await world.read(`rooms/uid_${uid}/timer`);
    expect([timer.running, (timer.taskStartTime - T_TAP) / MIN]).toEqual([true, 0]);
  });

  // ── Rework 2 (re-review 2026-12-10, D:/ChronaSenseQualificationEvidence/20261210-rereview-066b) ──────────────────
  // F1/F2 (MF-A), Q1/Q2 (owner decision: refuse an idle Start behind the newest timer-written entry), SF-1…SF-4.
  // F1, F2 and Q1–Q3 fail on 6cd22e7 and on 7e86d4a (M2_RUNTIME_REF); the SF cases fail on 6cd22e7.
  const toastSays = (page, text) => expect(page.locator('#toast')).toContainText(text);
  async function stoppedAt45(page, world, uid) {
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    expect(await act(page, () => _startTimer('Writing'))).toBe(true);
    await at(page, 45);
    expect(await act(page, () => stopAndLog())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }]);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(false);
    await page.waitForFunction(() => !running);
    await at(page, 42);
    return { timer: await world.read(`rooms/uid_${uid}/timer`), commands: await clockCommands(page) };
  }
  // Refused with nothing running: nothing captured, server unchanged, a plain message naming both times.
  async function refusedIdle(page, world, uid, saved, result) {
    expect(result).not.toBe(true);
    await toastSays(page, "This device's clock is behind your last entry, so nothing was started");
    await toastSays(page, 'but your last entry ends at');
    expect(await clockCommands(page)).toBe(saved.commands);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }]);
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(saved.timer);
    expect((await world.read(`rooms/uid_${uid}/awayState`))?.active || false).toBe(false);
  }

  test('F1: entering Focus with the clock behind the last Save is refused; later Focus logs only after the confirmed time', async ({ page }) => {
    const uid = id('f1'), world = await emulator.fresh(rules);
    const saved = await savedAt45(page, world, uid);
    await refused(page, world, uid, saved, await act(page, () => enterFocusMode({ autoStart: true, task: 'Deep work' })));
    expect(await act(page, () => document.getElementById('focus-overlay').classList.contains('open'))).toBe(false);
    await at(page, 60);
    expect(await act(page, () => enterFocusMode({ autoStart: true, task: 'Deep work' }))).toBe(true);
    await expect.poll(async () => { const t = await world.read(`rooms/uid_${uid}/timer`); return [t.mode, (t.taskStartTime - T_TAP) / MIN]; }).toEqual(['focus', 60]);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Writing', s: 45, e: 60 }]);
    await at(page, 70);
    expect(await act(page, () => confirmExitFocus())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Writing', s: 45, e: 60 }, { a: 'Deep work', s: 60, e: 70 }]);
    intact(await clockRows(world, uid));
  });

  test('F2: leaving Focus with the clock behind its start is refused with a plain message, never discarded; later it logs once', async ({ page }) => {
    const uid = id('f2'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    await at(page, 50);
    expect(await act(page, () => enterFocusMode({ autoStart: true, task: 'Deep work' }))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.mode).toBe('focus');
    const timer = await world.read(`rooms/uid_${uid}/timer`), commands = await clockCommands(page);
    await at(page, 48);
    expect(await act(page, () => confirmExitFocus())).toBe(false);
    await toastSays(page, "This device's clock is behind this session's last recorded time");
    expect(await clockCommands(page)).toBe(commands);
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(timer);
    expect(await clockRows(world, uid)).toEqual([]);
    // The Exit button path keeps the clock message (not "Focus can't end until your time is confirmed").
    await act(page, () => { window.confirm = () => true; return exitFocusConfirm(); });
    await toastSays(page, "This device's clock is behind");
    expect(await act(page, () => document.getElementById('focus-overlay').classList.contains('open'))).toBe(true);
    await at(page, 60);
    expect(await act(page, () => confirmExitFocus())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Deep work', s: 50, e: 60 }]);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(false);
  });

  test('F3: in a Focus Break behind its start, Skip and the automatic next round are refused; leaving writes no time; a new Focus waits for the clock', async ({ page }) => {
    const uid = id('f3'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    expect(await act(page, () => enterFocusMode({ autoStart: true, task: 'Deep work', workMinutes: 25 }))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.mode).toBe('focus');
    await at(page, 25);
    await act(page, () => endWorkSession());
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.focusPhase).toBe('break');
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Deep work', s: 0, e: 25 }]);
    const timer = await world.read(`rooms/uid_${uid}/timer`), commands = await clockCommands(page);
    await at(page, 22);
    expect(await act(page, () => skipBreak())).not.toBe(true);
    await toastSays(page, "This device's clock is behind");
    expect(await clockCommands(page)).toBe(commands);
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(timer);
    // The Break runs out while the clock is still behind: it ends, but no round is started behind it.
    await act(page, () => { _pomodoroAutoStart = true; return endPomodoroBreak(); });
    await toastSays(page, 'so the next round was not started');
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(false);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Deep work', s: 0, e: 25 }]);
    // A new Focus (an idle start) is refused until the clock passes the Focus entry, then starts after it.
    await act(page, () => { _pomodoroAutoStart = false; });
    await page.waitForFunction(() => pomodoroPhase === 'idle');
    expect(await act(page, () => startPomodoro({ task: 'Deep work' }))).not.toBe(true);
    await toastSays(page, "This device's clock is behind your last entry");
    await at(page, 30);
    expect(await act(page, () => startPomodoro({ task: 'Deep work' }))).toBe(true);
    await expect.poll(async () => { const t = await world.read(`rooms/uid_${uid}/timer`); return [t.mode, t.focusPhase, (t.taskStartTime - T_TAP) / MIN]; }).toEqual(['focus', 'work', 30]);
    await at(page, 40);
    expect(await act(page, () => confirmExitFocus())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Deep work', s: 0, e: 25 }, { a: 'Deep work', s: 30, e: 40 }]);
  });

  test('F3b: leaving Focus during its Break with the clock behind writes no time and is allowed (no trap)', async ({ page }) => {
    const uid = id('f3b'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    expect(await act(page, () => enterFocusMode({ autoStart: true, task: 'Deep work', workMinutes: 25 }))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.mode).toBe('focus');
    await at(page, 25);
    await act(page, () => endWorkSession());
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.focusPhase).toBe('break');
    await at(page, 22);
    expect(await act(page, () => confirmExitFocus())).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(false);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Deep work', s: 0, e: 25 }]);
  });

  test('Q1: an idle Start (and "Same as last") with the clock behind the last Stop is refused; later it starts after the confirmed time', async ({ page }) => {
    const uid = id('q1'), world = await emulator.fresh(rules);
    const saved = await stoppedAt45(page, world, uid);
    await refusedIdle(page, world, uid, saved, await act(page, () => _startTimer('Reading')));
    await refusedIdle(page, world, uid, saved, await act(page, () => quickLogSameAsLast()));
    await at(page, 60);
    expect(await act(page, () => _startTimer('Reading'))).toBe(true);
    await at(page, 70);
    expect(await act(page, () => stopAndLog())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Reading', s: 60, e: 70 }]);
    intact(await clockRows(world, uid));
  });

  test('Q2: an idle Away with the clock behind the last Stop is refused; later it logs after the confirmed time', async ({ page }) => {
    const uid = id('q2'), world = await emulator.fresh(rules);
    const saved = await stoppedAt45(page, world, uid);
    await refusedIdle(page, world, uid, saved, await act(page, () => startAway('Lunch')));
    await at(page, 50);
    expect(await act(page, () => startAway('Lunch'))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/awayState`))?.active).toBe(true);
    await at(page, 55);
    expect(await act(page, () => toggleAway())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Lunch', s: 50, e: 55 }]);
    intact(await clockRows(world, uid));
  });

  test('Q3: offline, an idle Start behind this device\'s own unconfirmed Stop is refused; nothing overlaps after reconnect', async ({ page }) => {
    const uid = id('q3'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    expect(await act(page, () => _startTimer('Writing'))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(true);
    await page.route(restPattern(uid), route => route.abort('failed'));
    await act(page, ts => { window.__setNow(ts); return stopAndLog(); }, T_TAP + 45 * MIN);
    await act(page, ts => window.__setNow(ts), T_TAP + 42 * MIN);
    const commands = await clockCommands(page);
    expect(await act(page, () => _startTimer('Reading'))).not.toBe(true);
    await toastSays(page, "This device's clock is behind your last entry");
    expect(await clockCommands(page)).toBe(commands);
    await page.unroute(restPattern(uid));
    await act(page, () => accountingCoordinator().drain());
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }]);
    await at(page, 50);
    await page.waitForFunction(() => !running);
    expect(await act(page, () => _startTimer('Reading'))).toBe(true);
    await at(page, 55);
    expect(await act(page, () => stopAndLog())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Reading', s: 50, e: 55 }]);
  });

  test('SF-1: a press made offline with a correct clock, overtaken by another device, is reported as changed there (not "clock behind")', async ({ page }) => {
    const uid = id('sf1'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    expect(await act(page, () => _startTimer('Writing'))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(true);
    const before = await world.read(`rooms/uid_${uid}/timer`);
    await page.route(restPattern(uid), route => route.abort('failed'));
    await act(page, ts => { window.__setNow(ts); return switchToTask('Reading'); }, T_TAP + 20 * MIN);
    const sw = (await live(page)).find(op => op.input.name === 'switch-task');
    expect(sw).toBeTruthy();
    // Meanwhile the other device took over and saved at T+25 (all clocks correct).
    const peer = role.device === 'pc-device' ? 'phone-device' : 'pc-device';
    const end = T_TAP + 25 * MIN;
    await world.seed(`rooms/uid_${uid}/entries/e_${end}`, { id: end, tsStart: T_TAP, ts: end, updatedAt: end, blockIntervalMin: 25,
      date: '2026-12-06', activity: 'Writing', energy: 'deep', onPlan: true, retro: false,
      _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: 'op_peer_save_sf1' } });
    await world.seed(`rooms/uid_${uid}/timer`, await peerTimer(page, before, { start: T_TAP, anchor: end, task: 'Writing', device: peer, id: 'op_peer_save_sf1' }));
    await act(page, ts => window.__setNow(ts), T_TAP + 26 * MIN);
    await page.unroute(restPattern(uid));
    await expect.poll(async () => { await act(page, () => accountingCoordinator().drain());
      return (await envelope(page)).queue.find(op => op.id === sw.id)?.hold?.reason || null; }, { timeout: 30000 }).toBe('timer-command-stale');
    await act(page, () => renderTimeAckStatus());
    await expect(page.locator('#accounting-review')).toContainText('the timer changed on another device');
    await expect(page.locator('#accounting-review')).not.toContainText("clock was behind");
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 25 }]);
  });

  test('SF-2: an entry typed for later today never makes a correct clock look behind: Save, Switch and Stop work', async ({ page }) => {
    const uid = id('sf2'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    expect(await act(page, () => _startTimer('Writing'))).toBe(true);
    await at(page, 20);
    expect(await act(page, () => { quickLogBusy = false; return _doQuickSave('Writing', 'deep'); })).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 20 }]);
    await at(page, 30);
    // Typed at T+30 for T+10 … T+85 (a retro entry), and a non-retro record whose end is past its own write time.
    for (const [key, row] of [['meeting', { activity: 'Meeting', retro: true }], ['sleep', { activity: 'Nap', retro: false, away: true }]]) {
      const ts = T_TAP + 85 * MIN + (key === 'sleep' ? 1000 : 0);
      await world.seed(`rooms/uid_${uid}/entries/e_${ts}`, { id: ts, tsStart: T_TAP + 10 * MIN, ts, updatedAt: T_TAP + 30 * MIN, blockIntervalMin: 75,
        date: '2026-12-06', energy: 'admin', onPlan: true, ...row, _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: `op_typed_${key}` } });
    }
    await page.waitForFunction(() => entries.some(entry => entry.activity === 'Nap'));
    await at(page, 40);
    expect(await act(page, () => { quickLogBusy = false; return _doQuickSave('Writing', 'deep'); })).toBe(true);
    await at(page, 45);
    expect(await act(page, () => switchToTask('Reading'))).toBe(true);
    await at(page, 50);
    expect(await act(page, () => stopAndLog())).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(false);
    await act(page, () => accountingCoordinator().drain());
    expect((await envelope(page)).queue.filter(op => op.hold)).toEqual([]);
    const rows = (await clockRows(world, uid)).filter(row => !['Meeting', 'Nap'].includes(row.a));
    expect(rows).toEqual([{ a: 'Writing', s: 0, e: 20 }, { a: 'Writing', s: 20, e: 40 }, { a: 'Writing', s: 40, e: 45 }, { a: 'Reading', s: 45, e: 50 }]);
  });

  test('SF-3: this device\'s own Stop held because its clock was behind says so (not "another device")', async ({ page }) => {
    const uid = id('sf3'), world = await emulator.fresh(rules);
    await savedAt45(page, world, uid);
    await act(page, () => stopAndLog());
    await toastSays(page, "Not applied: this device's clock was behind when it was pressed");
    await expect(page.locator('#toast')).not.toContainText('another device');
  });

  test('SF-4: a Break end refused because the clock is behind offers "Stop without logging", which writes no time', async ({ page }) => {
    const uid = id('sf4'), world = await emulator.fresh(rules);
    await savedAt45(page, world, uid);
    await at(page, 46);
    expect(await act(page, () => startBreak(10))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/breakState`))?.active).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 46 }]);
    await at(page, 44);
    expect(await act(page, () => endBreak())).toBe(false);
    await toastSays(page, "This device's clock is behind");
    await page.locator('#toast').getByRole('button', { name: 'Stop without logging' }).click();
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/breakState`))?.active || false).toBe(false);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(false);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 46 }]);
  });

  // ── Rework 3 (re-review 2026-12-10, D:/ChronaSenseQualificationEvidence/20261211-rereview-066c) ──────────────────
  // X4 (MF-B): a Focus command pressed offline with a correct clock, while another device's late-synced timer entry
  // [40,55] raises the server floor past the press (52). On 03499f3 the send-time clock check turned it into a
  // permanent blocking conflict (Focus is never held). Now it is sent as pressed: nothing blocks, nothing is lost or
  // doubled; at worst it overlaps the peer's entry, which itself overlapped this device's confirmed session.
  const peerEntryAt55 = (world, uid) => world.seed(`rooms/uid_${uid}/entries/e_${T_TAP + 55 * MIN}`, { id: T_TAP + 55 * MIN,
    tsStart: T_TAP + 40 * MIN, ts: T_TAP + 55 * MIN, updatedAt: T_TAP + 55 * MIN, blockIntervalMin: 15, date: '2026-12-06',
    activity: 'Peer work', energy: 'deep', onPlan: true, retro: false,
    _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: 'op_peer_x4' } });
  // Presses offline at T+52 (result kept on the page: the press may wait for the network), seeds the peer entry,
  // reconnects at T+53 (or `reconnectAt`) and drains until nothing but held items is left.
  async function offlineWithPeerEntry(page, world, uid, press, { reconnectAt = 53 } = {}) {
    await page.route(restPattern(uid), route => route.abort('failed'));
    await act(page, ts => window.__setNow(ts), T_TAP + 52 * MIN);
    await act(page, source => { window.__x4 = 'pending'; Promise.resolve((0, eval)(source)).then(v => { window.__x4 = v; }, e => { window.__x4 = 'ERR ' + e.message; }); }, press);
    await peerEntryAt55(world, uid);
    await act(page, ts => window.__setNow(ts), T_TAP + reconnectAt * MIN);
    await page.unroute(restPattern(uid));
    await expect.poll(async () => { await act(page, () => accountingCoordinator().drain());
      return (await live(page)).filter(op => op.input.name !== 'hydrate-accounting' && !op.hold).length; }, { timeout: 30000 }).toBe(0);
  }
  async function nothingBlocks(page, world, uid) {
    expect((await envelope(page)).queue.filter(op => op.input.name !== 'hydrate-accounting' && ['conflict', 'cancelling'].includes(op.phase) && !op.hold)).toEqual([]);
    expect(await act(page, () => timeAckBlocks('Logging'))).toBe(false);
  }
  const noDupes = rows => expect(new Set(rows.map(row => JSON.stringify(row))).size).toBe(rows.length);

  test('X4 exit: Focus Exit pressed offline at 52 while a peer entry [40,55] lands is sent as pressed; nothing blocks (MF-B)', async ({ page }) => {
    const uid = id('x4exit'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    await at(page, 50);
    expect(await act(page, () => enterFocusMode({ autoStart: true, task: 'Deep work', workMinutes: 25 }))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.mode).toBe('focus');
    await offlineWithPeerEntry(page, world, uid, 'confirmExitFocus()');
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(false);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Peer work', s: 40, e: 55 }, { a: 'Deep work', s: 50, e: 52 }]);
    await nothingBlocks(page, world, uid);
    await at(page, 70);
    expect(await act(page, () => _startTimer('Reading'))).toBe(true);
    await at(page, 75);
    expect(await act(page, () => stopAndLog())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Peer work', s: 40, e: 55 }, { a: 'Deep work', s: 50, e: 52 }, { a: 'Reading', s: 70, e: 75 }]);
    noDupes(await clockRows(world, uid));
  });

  test('X4 skip: Skip Break pressed offline at 52 while a peer entry [40,55] lands is sent as pressed; nothing blocks (MF-B)', async ({ page }) => {
    const uid = id('x4skip'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    await at(page, 50);
    expect(await act(page, () => enterFocusMode({ autoStart: true, task: 'Deep work', workMinutes: 1 }))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.mode).toBe('focus');
    await at(page, 51);
    await act(page, () => endWorkSession());
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.focusPhase).toBe('break');
    // Rework 2 (TASK-069 re-review, X4): the resumed 1-minute work session is planned to end at 53. Reconnecting at
    // exactly 53 let the ticker end it there before the checks below on some machines, and whether Focus re-synced to
    // the clock before a later Exit was processed decided whether Exit at 70 logged [52,53] or [52,70]. Now the clock
    // stays before 53 (52.5, still behind the peer's 55) until the checks, and the session is then ended at its planned
    // end explicitly, as the first one is at 51 (a no-op if the ticker already ended it), so the outcome is fixed. (Exit
    // before 53 is refused by the clock guard, peer floor 55.) What X4 protects is unchanged: the offline Skip is sent
    // as pressed (work from 52), nothing blocks, Exit works, no duplicates.
    await offlineWithPeerEntry(page, world, uid, 'skipBreak()', { reconnectAt: 52.5 });
    await expect.poll(async () => { const t = await world.read(`rooms/uid_${uid}/timer`); return [t?.focusPhase, (t?.startedAt - T_TAP) / MIN]; }).toEqual(['work', 52]);
    await nothingBlocks(page, world, uid);
    // TASK-083: inspect the 53–58 break while it still exists, after the peer clock floor of 55.
    await at(page, 56);
    await act(page, () => endWorkSession());
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.focusPhase).toBe('break');
    expect(await exitOnWake(page, 70)).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(false);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Peer work', s: 40, e: 55 }, { a: 'Deep work', s: 50, e: 51 }, { a: 'Deep work', s: 52, e: 53 }]);
    await nothingBlocks(page, world, uid);
    noDupes(await clockRows(world, uid));
  });

  test('X4 start: a Focus start pressed offline at 52 (idle) while a peer entry [40,55] lands is sent as pressed; nothing blocks (MF-B)', async ({ page }) => {
    const uid = id('x4start'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP + 50 * MIN, device: role.device }); await pinned(page);
    await offlineWithPeerEntry(page, world, uid, "startPomodoro({ task: 'Deep work' })");
    await expect.poll(async () => { const t = await world.read(`rooms/uid_${uid}/timer`); return [t?.mode, t?.focusPhase, (t?.startedAt - T_TAP) / MIN]; }).toEqual(['focus', 'work', 52]);
    await nothingBlocks(page, world, uid);
    await at(page, 60);
    expect(await act(page, () => confirmExitFocus())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Peer work', s: 40, e: 55 }, { a: 'Deep work', s: 52, e: 60 }]);
  });

  // enter-focus publishes the ordinary timer (TimerCommand.isFocus is false), so on 03499f3 it was already held, not
  // blocking; it stays held, non-blocking, now saying the time changed on another device. The running block continues.
  test('X4 enter: entering Focus offline at 52 from a block saved at 45 while a peer entry [40,55] lands is held, never blocks', async ({ page }) => {
    const uid = id('x4enter'), world = await emulator.fresh(rules);
    const saved = await savedAt45(page, world, uid);
    await offlineWithPeerEntry(page, world, uid, "enterFocusMode({ autoStart: true, task: 'Deep work', workMinutes: 25 })");
    await expect.poll(async () => (await envelope(page)).queue.find(op => op.input.name === 'enter-focus')?.hold?.reason || null).toBe('recorded-elsewhere');
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(saved.timer);
    expect(await clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Peer work', s: 40, e: 55 }]);
    await nothingBlocks(page, world, uid);
    await at(page, 60);
    expect(await act(page, () => stopAndLog())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Writing', s: 0, e: 45 }, { a: 'Peer work', s: 40, e: 55 }, { a: 'Writing', s: 45, e: 60 }]);
  });

  test.describe('TASK-083 absolute time', () => {
    const base = T_TAP + 300 * MIN; // mid-morning, inside the work day
    const work = [{ a: 'Deep work', s: 300, e: 325 }];
    const writing = { a: 'Writing', s: 300, e: 310 };
    const pause = end => [writing, { a: 'Break', s: 310, e: 300 + end }];
    const jump = (page, minutes) => act(page, ts => window.__setNow(ts), base + minutes * MIN);
    const tick = (page, minutes) => act(page, ts => {
      window.__setNow(ts); tickPomodoro(); document.dispatchEvent(new Event('visibilitychange')); tickPomodoro();
    }, base + minutes * MIN);
    async function setup(page, focus, auto = false) {
      const uid = id('absolute'), world = await emulator.fresh(rules);
      await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
        window.__alerts = [];
        window.playAlertSound = window.playAlert = () => window.__alerts.push(Date.now());
      }));
      await open(page, world, uid, { at: base, device: role.device }); await pinned(page);
      if (focus) {
        if (auto) await act(page, () => togglePomodoroAutoStart());
        expect(await act(page, () => enterFocusMode({ task: 'Deep work', workMinutes: 25, autoStart: true }))).toBe(true);
      } else {
        expect(await act(page, () => _startTimer('Writing'))).toBe(true);
        await jump(page, 10);
        expect(await act(page, () => startBreak(5))).toBe(true);
      }
      return { world, uid, timer: () => world.read(`rooms/uid_${uid}/timer`) };
    }
    async function check(page, { world, uid }, expected) {
      await expect.poll(() => clockRows(world, uid)).toEqual(expected);
      await expect.poll(() => act(page, origin => entries.filter(e => !e.deleted)
        .map(e => ({ a: e.activity, s: (e.tsStart - origin) / 60000, e: (e.ts - origin) / 60000 }))
        .sort((a, b) => a.s - b.s), T_TAP)).toEqual(expected);
      noDupes(await clockRows(world, uid));
    }
    test('sleep inside work, reload and wake during the scheduled break', async ({ page }) => {
      const session = await setup(page, true);
      await tick(page, 20);
      await expect(page.locator('#focus-countdown')).toHaveText('05:00');
      await page.reload(); await pinned(page);
      await expect(page.locator('#focus-countdown')).toHaveText('05:00');
      await tick(page, 27);
      await expect(page.locator('#focus-countdown')).toHaveText('03:00');
      expect(await session.timer()).toMatchObject({ focusPhase: 'break', startedAt: base + 25 * MIN });
      await check(page, session, work);
      await tick(page, 30);
      await expect.poll(() => act(page, () => pomodoroPhase)).toBe('idle');
      expect(await act(page, () => window.__alerts)).toEqual([base + 27 * MIN, base + 30 * MIN]);
      await check(page, session, work);
    });
    test('hidden minute callbacks, backward correction and on-time automatic next round', async ({ page }) => {
      const session = await setup(page, true, true);
      await tick(page, -60);
      await expect(page.locator('#focus-countdown')).toHaveText('25:00');
      await act(page, () => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      for (let m = 1; m <= 25; m++) await act(page, ts => { window.__setNow(ts); tickPomodoro(); }, base + m * MIN);
      await expect.poll(() => act(page, () => pomodoroPhase)).toBe('break');
      await tick(page, 30);
      await expect.poll(() => session.timer()).toMatchObject({ focusPhase: 'work', startedAt: base + 30 * MIN });
      await expect(page.locator('#focus-countdown')).toHaveText('25:00');
      await check(page, session, work);
    });
    for (const [minutes, reopen] of [[32, false], [32.001, false], [490, false], [490, true]]) {
      test(`auto-start at +${minutes} minutes, reopen=${reopen}`, async ({ page }) => {
        const session = await setup(page, true, true);
        if (reopen) {
          await act(page, ts => { window.__setNow(ts); clearInterval(_focusProducerTicker); }, base + minutes * MIN);
          await page.goto('about:blank'); await page.goto(url); await pinned(page);
        } else await tick(page, minutes);
        await check(page, session, work);
        if (minutes === 32) {
          await expect.poll(session.timer).toMatchObject({ focusPhase: 'work', startedAt: base + 32 * MIN });
          await expect(page.locator('#focus-countdown')).toHaveText('25:00');
        } else {
          await expect.poll(session.timer).toMatchObject({ running: false });
          await expect.poll(() => act(page, () => pomodoroPhase)).toBe('idle');
          await expect(page.locator('#focus-start-btn')).toBeVisible();
          expect(await act(page, () => window.__alerts)).toHaveLength(1);
        }
        await tick(page, minutes + 1);
        await check(page, session, work);
      });
    }
    for (const method of ['ticker', 'reopen', 'early', 'late', 'switch', 'away']) {
      test(`ordinary Break ends once via ${method}`, async ({ page }) => {
        const session = await setup(page, false);
        const returned = method === 'early' ? 12 : 490;
        await act(page, ({ ts, method }) => {
          if (method !== 'ticker') clearInterval(breakTicker);
          window.__setNow(ts);
          if (method === 'early' || method === 'late') return Promise.all([endBreak(), endBreak()]);
          if (method === 'switch') return switchToTask('Reading');
          if (method === 'away') return startAway('Lunch');
        }, { ts: base + returned * MIN, method });
        if (method === 'reopen') { await page.goto('about:blank'); await page.goto(url); await pinned(page); }
        await expect.poll(() => act(page, () => breakActive)).toBe(false);
        const expected = pause(Math.min(returned, 15));
        await check(page, session, expected);
        if (method !== 'away') {
          expect(await session.timer()).toMatchObject({ running: true, taskStartTime: base + returned * MIN });
          expect(await act(page, () => taskStartTime)).toBe(base + returned * MIN);
        }
        if (['early', 'late', 'ticker'].includes(method)) {
          await expect.poll(() => act(page, () => window.__alerts.length)).toBe(1);
        }
        if (method === 'ticker') {
          await jump(page, 500);
          expect(await act(page, () => stopAndLog())).toBe(true);
          await check(page, session, [...expected, { a: 'Writing', s: 790, e: 800 }]);
          expect(await act(page, () => computeGaps(entries))).toContainEqual(expect.objectContaining({
            tsStart: base + 15 * MIN, ts: base + 490 * MIN, gapMin: 475 }));
        }
      });
    }
    test('only the owner completes the Break after both devices sleep', async ({ page, browser }) => {
      const session = await setup(page, false);
      const peer = await browser.newPage({ serviceWorkers: 'block' });
      try {
        await peer.context().route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
        await open(peer, session.world, session.uid, { at: base + 11 * MIN, device: 'peer' }); await pinned(peer);
        await expect.poll(() => act(peer, () => breakActive)).toBe(true);
        await jump(peer, 490);
        await peer.waitForTimeout(1200);
        await check(peer, session, [writing]);
        await jump(page, 490);
        await check(page, session, pause(15));
        await check(peer, session, pause(15));
        expect(await session.timer()).toMatchObject({ ownerDeviceId: role.device, taskStartTime: base + 490 * MIN });
        expect(await act(peer, () => accountingCoordinator().snapshot().history.filter(o => o.input.name === 'break-end'))).toEqual([]);
      } finally { await peer.close(); }
    });
  });

  // Advance time and press Exit in the same turn. The normal at() helper waits for ticker delivery,
  // which would finish both phases before the test could exercise the TASK-081 race.
  const exitOnWake = (page, minute) => act(page, ts => { window.__setNow(ts); return confirmExitFocus(); }, T_TAP + minute * MIN);

  // TASK-081: Exit pressed before the first callback after suspension used to credit all elapsed time, so
  // the sleep was credited as Focus work: [50,90] for a 25-minute session, a 10-hour entry after a night asleep. Every
  // other path ends a work session at its planned end (the ticker, endWorkSession, the reload restore), so Exit now does
  // too. The page clock here jumps while real time does not, exactly what a wake looks like to the producer.
  test('F-066x: Exit pressed right after the device wakes past the planned work end logs the planned session, not the sleep', async ({ page }) => {
    const uid = id('f066x'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    await at(page, 50);
    expect(await act(page, () => enterFocusMode({ autoStart: true, task: 'Deep work', workMinutes: 25 }))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.mode).toBe('focus');
    expect(await exitOnWake(page, 90)).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(false);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Deep work', s: 50, e: 75 }]);
    await nothingBlocks(page, world, uid);
    // Overnight: a session started at 100 and Exit pressed on waking 10 hours later.
    await at(page, 100);
    expect(await act(page, () => startPomodoro({ task: 'Deep work' }))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.focusPhase).toBe('work');
    expect(await exitOnWake(page, 700)).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(false);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Deep work', s: 50, e: 75 }, { a: 'Deep work', s: 100, e: 125 }]);
    await nothingBlocks(page, world, uid);
    // Exit before the planned end still logs up to the press, and a later ordinary block logs normally.
    await at(page, 710);
    expect(await act(page, () => startPomodoro({ task: 'Deep work' }))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.focusPhase).toBe('work');
    await at(page, 720);
    expect(await act(page, () => confirmExitFocus())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Deep work', s: 50, e: 75 }, { a: 'Deep work', s: 100, e: 125 },
      { a: 'Deep work', s: 710, e: 720 }]);
    expect(await act(page, () => localStorage.getItem(accountLocalKey('ta3-heartbeat-ts', roomCode)))).toBe(null);
    noDupes(await clockRows(world, uid));
  });

  test('TASK-081: additional actual work after a capped late Focus Exit is logged separately exactly once through reload', async ({ page }) => {
    const uid = id('f081extra'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP, device: role.device }); await pinned(page);
    await at(page, 50 - (T_TAP % MIN) / MIN);
    expect(await act(page, () => enterFocusMode({ autoStart: true, task: 'Deep work', workMinutes: 25 }))).toBe(true);
    expect(await exitOnWake(page, 90)).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Deep work', s: 50 - (T_TAP % MIN) / MIN, e: 75 - (T_TAP % MIN) / MIN }]);
    // The person explicitly records the additional work using the existing manual form.
    await act(page, ({ start, end }) => {
      openRetroLog();
      document.getElementById('retro-activity').value = 'Additional actual work';
      document.getElementById('retro-start').value = tzHHMM(start);
      document.getElementById('retro-end').value = tzHHMM(end);
      setRetroEnergy('deep'); return saveRetroEntry();
    }, { start: T_TAP + 75 * MIN, end: T_TAP + 90 * MIN });
    // Form precision is minutes; the synthetic origin includes 35.422 seconds.
    const offset = (T_TAP % MIN) / MIN;
    const expected = [{ a: 'Deep work', s: 50 - (T_TAP % MIN) / MIN, e: 75 - (T_TAP % MIN) / MIN },
      { a: 'Additional actual work', s: 75 - offset, e: 90 - offset }];
    await expect.poll(() => clockRows(world, uid)).toEqual(expected);
    const deviceRows = () => act(page, origin => entries.filter(row => !row.deleted)
      .map(row => ({ a: row.activity, s: (row.tsStart - origin) / 60000, e: (row.ts - origin) / 60000 }))
      .sort((a, b) => a.s - b.s || a.e - b.e), T_TAP);
    await expect.poll(deviceRows).toEqual(expected);
    await nothingBlocks(page, world, uid);
    await page.reload(); await pinned(page);
    await expect.poll(() => clockRows(world, uid)).toEqual(expected);
    await expect.poll(deviceRows).toEqual(expected);
    const rows = await clockRows(world, uid);
    noDupes(rows);
    expect(rows.reduce((sum, row) => sum + row.e - row.s, 0)).toBe(40);
    expect(rows[0].e).toBe(rows[1].s);
  });

  // SF-B: the same shape for an ordinary staged idle start (Switch from idle) stays held and non-blocking, and says the
  // time changed on another device, not that this device's clock was behind.
  test('SF-B: an idle Switch pressed offline, refused at send time only because a peer entry landed, is held as changed on another device', async ({ page }) => {
    const uid = id('sfb'), world = await emulator.fresh(rules);
    await open(page, world, uid, { at: T_TAP + 50 * MIN, device: role.device }); await pinned(page);
    await offlineWithPeerEntry(page, world, uid, "switchToTask('Reading')");
    await expect.poll(async () => (await envelope(page)).queue.find(op => op.input.name === 'switch-task')?.hold?.reason || null).toBe('recorded-elsewhere');
    await act(page, () => renderTimeAckStatus());
    await expect(page.locator('#accounting-review')).toContainText('changed on another device');
    await expect(page.locator('#accounting-review')).not.toContainText('clock was behind');
    expect(await clockRows(world, uid)).toEqual([{ a: 'Peer work', s: 40, e: 55 }]);
    expect(await act(page, () => timeAckBlocks('Logging'))).toBe(false);
    await at(page, 60);
    expect(await act(page, () => _startTimer('Reading'))).toBe(true);
    await at(page, 65);
    expect(await act(page, () => stopAndLog())).toBe(true);
    await expect.poll(() => clockRows(world, uid)).toEqual([{ a: 'Peer work', s: 40, e: 55 }, { a: 'Reading', s: 60, e: 65 }]);
  });

  // SF-A: "Stop without logging" is bound to the Break it was offered for; a stale toast does nothing once that Break
  // ended. Nit: its tap target is at least 44 px.
  test('SF-A: a stale "Stop without logging" after the Break ended does nothing; its tap target is 44 px', async ({ page }) => {
    const uid = id('sfa'), world = await emulator.fresh(rules);
    await savedAt45(page, world, uid);
    await at(page, 46);
    expect(await act(page, () => startBreak(10))).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/breakState`))?.active).toBe(true);
    await at(page, 44);
    expect(await act(page, () => endBreak())).toBe(false);
    const button = page.locator('#toast').getByRole('button', { name: 'Stop without logging' });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    await act(page, () => { window.__staleStop = document.querySelector('#toast button').onclick; });
    await at(page, 50);
    expect(await act(page, () => endBreak())).toBe(true);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/breakState`))?.active || false).toBe(false);
    await expect.poll(async () => (await world.read(`rooms/uid_${uid}/timer`))?.running).toBe(true);
    const timer = await world.read(`rooms/uid_${uid}/timer`), rows = await clockRows(world, uid);
    await act(page, () => window.__staleStop());
    await act(page, () => accountingCoordinator().drain());
    expect(await act(page, () => running)).toBe(true);
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(timer);
    expect(await clockRows(world, uid)).toEqual(rows);
    expect(box.height).toBeGreaterThanOrEqual(44); expect(box.width).toBeGreaterThanOrEqual(44);
  });
});

// Re-review should-fix 4: when this browser cannot keep the on-device backup (IndexedDB unavailable or not read back),
// a change that waits for it says why in plain language; nothing changes, and it settles once storage works again.
test('TASK-066: a change that waits because the on-device backup is unavailable explains why, changes nothing, and settles once storage works', async ({ page }) => {
  const uid = 't066_backup_unavailable', world = await emulator.fresh(rules);
  await open(page, world, uid, { at: T_TAP }); await pinned(page);
  expect(await act(page, () => _startTimer('Writing'))).toBe(true);
  await page.route(restPattern(uid), route => route.abort('failed'));
  await act(page, ts => window.__setNow(ts), T_TAP - 5 * MIN);                    // the device clock jumps back
  await act(page, () => stopAndLog());
  const stop = (await live(page)).find(op => op.input.ordinary?.kind === 'stop');
  await page.unroute(restPattern(uid));
  await act(page, ts => window.__setNow(ts), T_TAP + 20 * MIN);
  await act(page, () => { window.__realPut = AccountingHistoryArchive.putOriginal;
    AccountingHistoryArchive.putOriginal = async () => { throw Error('indexeddb-unavailable'); }; });
  await act(page, () => accountingCoordinator().drain());
  const before = await envelope(page);
  const head = before.queue.find(op => op.id === stop.id);
  expect(head.hold).toBeUndefined();                                             // not held: the backup failed first
  expect(head.phase).toBe('conflict');
  await act(page, () => renderTimeAckStatus());
  await expect(page.locator('#time-ack-status')).toContainText("This browser couldn't keep the on-device backup");
  await expect(page.locator('#time-ack-status')).toContainText('allow storage for this site, then use Check now');
  await expect(page.locator('#time-ack-status').getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${stop.id}`)).toBeNull();
  expect((await world.read(`rooms/uid_${uid}/timer`)).running).toBe(true);
  // Storage works again: Check now holds it (non-blocking) and the message goes away.
  await act(page, () => { AccountingHistoryArchive.putOriginal = window.__realPut; });
  await page.locator('#time-ack-status').getByRole('button', { name: 'Check now' }).click();
  await expect.poll(async () => (await envelope(page)).queue.find(op => op.id === stop.id)?.hold?.reason || null).toBe('clock-behind');
  await act(page, () => renderTimeAckStatus());
  await expect(page.locator('#time-ack-status')).not.toContainText("couldn't keep the on-device backup");
});
