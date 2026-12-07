// TASK-065 (M2): self-recovering timer commands. Real page, real RTDB emulator with the real firebase.rules.json.
//
//  - The phone's stuck state (a never-sent Start in conflict, ordinary-timer-source-changed, replannable, with ~17.474 s
//    of provisional observation, plus two scheduled-log dependents) is produced by the real code with M2 switched off,
//    then loaded once with M2 on: the first load settles it with no button.
//  - An uncovered offline Start is archived and its time is offered once through "Log this time" (Q2).
//  - A held Stop (T2) is durable, visible and non-blocking; "Log this time" / "Archive" settle it.
//  - Mixed builds: the same origin serves 7e86d4a's runtime bytes (the deployed base) or this build's, so a rollback
//    (a revert of the merge) reads what this build wrote, on the same device storage.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';
import { computeClosure } from '../scripts/runtime-mirror.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = readFileSync(path.join(root, 'firebase.rules.json'), 'utf8');
const BASE_BUILD = '7e86d4a';
const allowed = new Set([...computeClosure({ rootDir: root }).files, 'sw.js']);
const T_TAP = Date.parse('2026-12-06T11:05:35.422Z');      // 04:05:35.422 America/Phoenix
const OBSERVED = T_TAP + 17474;                               // the phone's provisional observation
const PC_START = Date.parse('2026-12-06T11:01:48Z');         // 04:01:48: the PC session that covers the attempt
const MIN = 60000;
let emulator, server, url, build = 'new';
const oldBytes = new Map();
function baseFile(file) {
  if (!oldBytes.has(file)) {
    try { oldBytes.set(file, execFileSync('git', ['show', `${BASE_BUILD}:${file}`], { cwd: root, maxBuffer: 256 * 1024 * 1024 })); }
    catch { oldBytes.set(file, null); }
  }
  return oldBytes.get(file);
}
const proofEndpoint = value => {
  const parsed = new URL(value);
  return ['127.0.0.1', 'localhost'].includes(parsed.hostname) && [String(emulator?.port), url && new URL(url).port].includes(parsed.port);
};

test.use({ serviceWorkers: 'block' });
test.setTimeout(120000);
test.beforeAll(async () => {
  emulator = await startEmulator();
  server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
    const body = build === 'old' ? baseFile(file) : allowed.has(file) ? readFileSync(path.join(root, file)) : null;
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
  expect((await envelope(page)).queue).toEqual([]);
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
  await expect(review).toContainText('4:05 AM → 4:05 AM (17 s) is not covered by any session.');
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

// A Stop the phone pressed offline at 04:35 after the PC had already stopped the same session at 04:20 and logged it.
async function heldStop(page, world, uid) {
  const t0 = T_TAP - 30 * MIN;
  await open(page, world, uid, { at: t0 - MIN }); await pinned(page);
  await page.evaluate(at => window.__setNow(at), t0);
  expect(await page.evaluate(() => _startTimer('Work'))).toBe(true);
  await page.waitForFunction(() => !accountingCoordinator().snapshot().queue.length);
  const session = await world.read(`rooms/uid_${uid}/timer`);
  await page.route(restPattern(uid), route => route.abort('failed'));
  await page.evaluate(at => window.__setNow(at), t0 + 35 * MIN);
  expect(await page.evaluate(() => captureOrdinaryTimer('stop'))).toBe(true);
  const stop = (await live(page)).find(op => op.input.ordinary?.kind === 'stop');
  const pcEntry = { id: t0 + 20 * MIN, tsStart: t0, ts: t0 + 20 * MIN, updatedAt: t0 + 20 * MIN, blockIntervalMin: 20, date: '2026-12-06', activity: 'Work',
    energy: 'deep', onPlan: true, retro: false, _csWrite: { v: 1, baseExists: false, baseRevision: 0, revision: 1, operationId: 'op_pc_stop_entry_065' } };
  await world.seed(`rooms/uid_${uid}/entries/e_${pcEntry.id}`, pcEntry);
  const stopped = await page.evaluate(session => TimeAckCore.stamp(session, { ...session, running: false, ownerDeviceId: 'pc-device', lastTask: null }, 'op_pc_stop_065'), session);
  await world.seed(`rooms/uid_${uid}/timer`, stopped);
  await page.unroute(restPattern(uid));
  await page.evaluate(() => accountingCoordinator().drain());
  await page.waitForFunction(id => accountingCoordinator().snapshot().queue.find(op => op.id === id)?.hold, stop.id, { timeout: 20000 });
  return { t0, stop, pcEntry, stopped };
}

test('a held Stop is durable, visible and blocks nothing; "Log this time" logs only its uncovered part once, then it settles', async ({ page }) => {
  const uid = 'm2_held_stop', world = await emulator.fresh(rules);
  const { t0, stop, pcEntry, stopped } = await heldStop(page, world, uid);
  const held = (await envelope(page)).queue.find(op => op.id === stop.id);
  expect(held).toMatchObject({ phase: 'conflict', replannable: false, hold: { reason: 'session-ended-elsewhere', span: [t0, t0 + 35 * MIN],
    uncovered: [t0 + 20 * MIN, t0 + 35 * MIN] } });
  // Archived (exact original) before it was changed; never sent; the server keeps the PC's Stop and entry only.
  const archived = await page.evaluate(id => AccountingHistoryArchive.readOne(roomCode, id), stop.id);
  expect({ ...archived, phase: stop.phase }).toMatchObject({ id: stop.id, input: stop.input });
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`))).toEqual([pcEntry]);
  // Visible, non-blocking: no unconfirmed banner, no Keep server; a new Start/Stop works while it is held.
  await page.evaluate(() => renderTimeAckStatus());
  const review = page.locator('#accounting-review');
  await expect(review).toContainText('Stop · Work · 3:35 AM → 4:10 AM (35m) — not applied: another device ended this session first. Kept for review.');
  await expect(review).toContainText('3:55 AM → 4:10 AM (15m) is not covered by any session.');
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
  expect({ ...archived, phase: stop.phase }).toMatchObject({ id: stop.id, input: stop.input });
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${stop.id}`)).toBe(true);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  expect(Object.values(await world.read(`rooms/uid_${uid}/entries`))).toEqual([pcEntry]);
  await expect(review).toBeHidden();
  await expect(page.locator('#time-ack-status')).toBeHidden();
});

test('an own press in flight reads "Saving…" with no recovery actions, then clears when it lands', async ({ page }) => {
  const uid = 'm2_saving', world = await emulator.fresh(rules);
  await open(page, world, uid); await pinned(page);
  let release; const gate = new Promise(resolve => { release = resolve; });
  await page.route(restPattern(uid), async route => { if (route.request().method() === 'PATCH') await gate; await route.continue(); });
  await page.evaluate(at => window.__setNow(at), T_TAP);
  await page.evaluate(() => { window.__press = _startTimer('Saved work'); });
  await expect.poll(async () => (await live(page)).length).toBeGreaterThan(0);
  await page.evaluate(() => renderTimeAckStatus());
  const status = page.locator('#time-ack-status');
  await expect(status).toBeVisible();
  await expect(status).toHaveText('Saving…');
  await expect(status).toHaveAttribute('data-phase', 'saving');
  await expect(page.getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
  await expect(status.getByRole('button', { name: 'Check now' })).toHaveCount(0);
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
  const archivedIds = await page.evaluate(async () => (await AccountingHistoryArchive.read(roomCode)).map(op => op.id));
  expect(archivedIds).toContain(stop.id);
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
  expect(await page.evaluate(async id => (await AccountingHistoryArchive.read(roomCode)).some(op => op.id === id), stop.id)).toBe(true);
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
  expect(await page.evaluate(async id => (await AccountingHistoryArchive.read(roomCode)).some(op => op.id === id), stop.id)).toBe(true);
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
  await page.evaluate(() => accountingCoordinator().drain());
  const old = await page.evaluate(() => ({ legacyError: !!window._accountingLegacyLoadError, state: accountingCoordinator().snapshot(), running, currentTask }));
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
    await open(page, world, uid, { device: 'phone-device', at: T_TAP + 25 * MIN }); await pinned(page);
    await page.waitForFunction(() => running && currentTask === 'Work');
    await page.evaluate(() => renderToday());
    // The Today controls (Take over, and now Stop) sit in the household layout's secondary section: open it as a user would.
    await page.evaluate(() => { const section = document.getElementById('household-secondary'); if (section) section.open = true; });
    await expect(page.locator('#up-next[data-state=remote]')).toBeVisible();
    const stop = page.locator('#today-action-stop');
    await expect(stop).toBeVisible();
    await expect(page.locator('#today-action-primary')).toHaveText('Take over');
    await expect(page.locator('#today-action-sub')).toHaveText('Running on another device. Stop it here, or take over to keep tracking.');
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
