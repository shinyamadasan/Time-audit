// TASK-133: the order of events that leaves a phone on its old view, forced instead of waited for.
//   1. The PC saves; the open phone keeps a refresh ("hydrate-accounting", confirmedOnly false: nothing is waiting).
//   2. The page is reloaded before that refresh is taken into the record, so it stays in its own slot.
//   3. The new page finds entries it cannot prove and keeps them ("legacy-accounting-caches").
//   4. Both slots are taken in by time, then by id. When the old entries come first they block the queue, and the
//      refresh behind them may not pass (only confirmedOnly reads do) while it also stops every newer refresh.
// The slot is held by holding the account's own Web Lock, exactly what a reload before the lock is granted does.
// Loopback emulator and made-up data only. LEGACY_SYNC_REF runs the same cases on another commit.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ref = process.env.LEGACY_SYNC_REF || 'working';
const evidence = process.env.LEGACY_SYNC_EVIDENCE || path.join(root, 'test-results', 'legacy-phone-stuck-read');
const MIN = 60000, T0 = Date.parse('2026-10-28T16:00:00Z');
const uid = 'legacyphone', owner = `uid_${uid}`;
const entry = (id, activity, from, to) => ({ id, activity, energy: 'deep', date: '2026-10-28',
  tsStart: T0 - from * MIN, ts: T0 - to * MIN, updatedAt: T0 - to * MIN });
const oldEntry = entry(101, 'KNOWN OLD WORK', 150, 120), pcEntry = entry(202, 'CONFIRMED PC WORK', 100, 70);
const phoneEntry = entry(303, 'UNCERTAIN PHONE ONLY', 250, 230), laterEntry = entry(204, 'LATER PC WORK', 60, 40);
const files = new Map();
function runtime(file) {
  if (ref === 'working') return readFileSync(path.join(root, file));
  if (!files.has(file)) files.set(file, execFileSync('git', ['show', `${ref}:${file}`], { cwd: root, maxBuffer: 10 * 1024 * 1024 }));
  return files.get(file);
}
let emulator, server, origin;
test.use({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' });
test.setTimeout(150000);
test.beforeAll(async () => {
  emulator = await startEmulator();
  server = http.createServer((request, response) => {
    const file = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).slice(1) || 'index.html';
    if (file.includes('..') || !/\.(html|js|css|json|svg|png|ico|webp|woff2?)$/.test(file)) { response.writeHead(404).end(); return; }
    try {
      const data = runtime(file);
      response.writeHead(200, { 'content-type': { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css',
        '.json': 'application/json', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream' });
      response.end(data);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  mkdirSync(evidence, { recursive: true });
});
test.afterAll(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  emulator?.stop();
});

const ready = page => page.waitForFunction(() => _timeAckOnline?.online && window._accountingSourcesSeen?.size === 4);
async function openPhone(page, context, world) {
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    return u.hostname === '127.0.0.1' && [String(emulator.port), new URL(origin).port].includes(u.port) ? route.continue() : route.abort();
  });
  for (const name of ['app', 'database']) await page.route(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${name}-compat.js`,
    route => route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(root, `node_modules/firebase/firebase-${name}-compat.js`), 'utf8') }));
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-legacy-second-device' };
  await page.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js', route => route.fulfill({ contentType: 'text/javascript', body: `(()=>{
    const app=firebase.initializeApp(${JSON.stringify(config)});firebase.initializeApp=()=>app;
    app.database().useEmulator('127.0.0.1',${emulator.port},{mockUserToken:${JSON.stringify(token(uid))}});
    app.database().INTERNAL.forceWebSockets();
    const user={uid:${JSON.stringify(uid)},displayName:'Synthetic phone',email:'synthetic@example.invalid',getIdToken:()=>Promise.resolve(${JSON.stringify(token(uid))})};
    firebase.auth=()=>({currentUser:user,onAuthStateChanged:fn=>{setTimeout(()=>fn(user),0);return()=>{};},signOut:async()=>{}});
    firebase.auth.GoogleAuthProvider=class{};firebase.auth.GoogleAuthProvider.credential=()=>({});
  })();` }));
  await page.addInitScript(({ T0, uid, raw }) => {
    if (location.protocol !== 'http:') return;
    const RealDate = Date, now = () => Number(localStorage.getItem('__legacy-now')) || T0;
    window.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [now()])); } static now() { return now(); } };
    sessionStorage.setItem('ta3-session-started', '1');
    if (localStorage.getItem('__legacy-proof-seeded')) return;
    localStorage.setItem('__legacy-proof-seeded', '1');
    localStorage.setItem('ta3-onboarded', '1');
    localStorage.setItem('ta3-device-id', 'synthetic-phone');
    localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, presets: [], templates: [] }));
    localStorage.setItem(`ta3-tz:uid_${uid}`, 'America/Phoenix');
    localStorage.setItem(`ta3-entries:uid_${uid}`, raw);
  }, { T0, uid, raw: JSON.stringify([oldEntry]) });
  await page.goto(`${origin}/index.html`);
  await page.waitForFunction(room => globalThis.getChronaSenseRoomCode?.() === room, owner);
  await ready(page);
}
const look = page => page.evaluate(() => {
  const coordinator = accountingCoordinator(), state = coordinator.snapshot();
  const brief = op => ({ id: op.id, name: op.input.name, confirmedOnly: op.input.confirmedOnly, at: op.at, phase: op.phase, reason: op.reason });
  return { shown: entries.map(item => item.id).sort(), queue: state.queue.map(brief),
    slots: coordinator.captures(roomCode).map(item => brief(item.captured)), generation: state.generation,
    status: document.getElementById('time-ack-status')?.textContent, autoLogReady: scheduledAutoLogReady() };
});

/** The phone before the reload: a refresh kept in its slot, the lock not granted, and entries the record does not know. */
async function reloadBeforeRefreshIsTaken(page, world, { idByte, clock }, steps) {
  const raw = JSON.stringify([oldEntry, phoneEntry]);
  await page.evaluate(async () => { await accountingCoordinator().drain(); await forceSyncNow(); });
  await page.evaluate(async ({ owner, raw, idByte }) => {
    await new Promise(granted => navigator.locks.request(`${TimeAckCore.STORAGE_BASE}:${owner}`, () => { granted(); return new Promise(() => {}); }));
    localStorage.setItem(`ta3-entries:${owner}`, raw);
    const random = crypto.getRandomValues.bind(crypto);
    let first = true;
    crypto.getRandomValues = bytes => { if (!first || bytes.length !== 16) return random(bytes); first = false; return bytes.fill(idByte); };
  }, { owner, raw, idByte });
  await world.seed(`rooms/${owner}/entries`, { e_101: oldEntry, e_202: pcEntry });
  await page.waitForFunction(room => accountingCoordinator().captures(room).some(item => item.captured.input.name === 'hydrate-accounting'), owner);
  steps.push({ label: 'before the reload', ...await look(page) });
  await page.evaluate(ts => localStorage.setItem('__legacy-now', String(ts)), T0 + clock);
  await page.reload();
  await ready(page);
  return raw;
}
const shows = (page, id, message) => expect.soft.poll(() => page.evaluate(() => entries.map(item => item.id)), { timeout: 8000, message }).toContain(id);

async function world133() {
  const world = await emulator.fresh(runtime('firebase.rules.json').toString());
  await world.seed(`rooms/${owner}`, { entries: { e_101: oldEntry },
    timer: { ownerRoom: owner, running: false, stopped: true, intervalSecs: 1800, updatedAt: T0 - 60 * MIN }, breakState: { active: false } });
  return world;
}
const save = (name, steps) => writeFileSync(path.join(evidence, `${ref.slice(0, 8)}-${name}.json`), JSON.stringify({ ref, name, steps }, null, 2));

// idByte: the refresh's id sorts after (255) or before (0) the id of the kept old entries. clock: the phone's clock at the reload.
for (const order of [
  { name: 'same-time-refresh-second', idByte: 255, clock: 0 },
  { name: 'same-time-refresh-first', idByte: 0, clock: 0 },
  { name: 'clock-went-on', idByte: 255, clock: 1000 },
  { name: 'clock-set-back', idByte: 0, clock: -1000 },
]) test(`TASK-133 ${order.name}: the phone shows what the PC saved, live, after a reload and after a reconnect`, async ({ page, context }) => {
  const world = await world133(), steps = [];
  try {
    await openPhone(page, context, world);
    const raw = await reloadBeforeRefreshIsTaken(page, world, order, steps);
    await shows(page, 202, 'after the reload'); steps.push({ label: 'after the reload', ...await look(page) });
    await world.seed(`rooms/${owner}/entries/e_204`, laterEntry);
    await shows(page, 204, 'live'); steps.push({ label: 'live', ...await look(page) });
    await page.reload(); await ready(page);
    await shows(page, 204, 'second reload'); steps.push({ label: 'second reload', ...await look(page) });
    await context.setOffline(true); await page.evaluate(() => firebase.database().goOffline());
    await context.setOffline(false); await page.evaluate(() => firebase.database().goOnline());
    await page.waitForFunction(() => _timeAckOnline?.online);
    await shows(page, 204, 'reconnect'); steps.push({ label: 'reconnect', ...await look(page) });
    await page.evaluate(() => timeAckUserAction('check'));
    const end = await look(page); steps.push({ label: 'Check now', ...end });
    expect.soft(end.shown, 'every confirmed entry once, the uncertain one not').toEqual([101, 202, 204]);
    expect.soft(end.queue[0], 'the uncertain entries still wait for a decision').toMatchObject({ name: 'legacy-accounting-caches', phase: 'conflict' });
    expect.soft(end.queue.filter(op => op.name === 'hydrate-accounting').length, 'refreshes do not pile up').toBeLessThanOrEqual(1);
    expect.soft(await page.evaluate(raw => accountingCoordinator().snapshot().queue.some(op => op.input.source?.['ta3-entries'] === raw), raw), 'their exact bytes are kept').toBe(true);
    expect.soft(await world.read(`rooms/${owner}/entries`), 'the server is unchanged').toEqual({ e_101: oldEntry, e_202: pcEntry, e_204: laterEntry });
  } finally { save(order.name, steps); }
});

test('TASK-133 in that state nothing pressed on the phone changes the server, and "Keep server version" ends it', async ({ page, context }) => {
  const world = await world133(), steps = [];
  try {
    await openPhone(page, context, world);
    const raw = await reloadBeforeRefreshIsTaken(page, world, { idByte: 255, clock: 0 }, steps);
    await page.waitForFunction(() => accountingCoordinator().snapshot().queue[0]?.phase === 'conflict');
    steps.push({ label: 'after the reload', ...await look(page) });
    const before = await world.read(`rooms/${owner}`);
    const pressed = await page.evaluate(async () => {
      const tried = {};
      tried.start = await _startTimer('PRESSED ON THE PHONE');
      quickLogBusy = false; tried.log = await _doQuickSave('PRESSED ON THE PHONE', 'deep');
      return tried;
    });
    steps.push({ label: 'pressed', pressed, ...await look(page) });
    const after = await world.read(`rooms/${owner}`);
    expect(after.entries, 'no entry was added, doubled or overwritten').toEqual(before.entries);
    expect(after.timer, 'the timer is unchanged').toEqual(before.timer);
    const kept = await page.evaluate(async () => { const id = accountingCoordinator().snapshot().queue[0].id; await timeAckUserAction('keep-server', id); return id; });
    await shows(page, 202, 'after "Keep server version"');
    const end = await look(page); steps.push({ label: 'Keep server version', ...end });
    expect(end.shown).toEqual([101, 202]);
    expect(end.queue, 'nothing waits any more').toEqual([]);
    expect(await page.evaluate(({ id, raw }) => accountingCoordinator().snapshot().history.some(op => op.id === id && op.input.source?.['ta3-entries'] === raw), { id: kept, raw }),
      'the uncertain entries stay in the history of this device').toBe(true);
    expect((await world.read(`rooms/${owner}`)).entries).toEqual(before.entries);
  } finally { save('presses-and-keep-server', steps); }
});

// The schedule is logged by itself only after a confirmed read, and only for today and yesterday. While the refresh is stuck no
// scheduled block is even kept, so a block older than that is never recorded by this phone.
test('TASK-133 a scheduled block that ended in that state is still recorded when it ends two days later', async ({ page, context }) => {
  const world = await world133(), steps = [];
  const blocks = async () => Object.values(await world.read(`rooms/${owner}/entries`)).filter(item => item.templateId === 'tpl-133').map(item => item.date).sort();
  const tick = () => page.evaluate(() => {
    settings.templates = [{ id: 'tpl-133', activity: 'Scheduled block', energy: 'deep', startTime: '08:20', endTime: '08:50',
      days: [0, 1, 2, 3, 4, 5, 6], enabled: true, autoLog: true }];
    autoLogHeartbeatTick();
    const coordinator = accountingCoordinator();
    return [...coordinator.snapshot().queue, ...coordinator.captures(roomCode).map(item => item.captured)]
      .filter(op => op.input.name === 'scheduled-log').map(op => op.input.observation.facts.entry.date);
  });
  try {
    await openPhone(page, context, world);
    await reloadBeforeRefreshIsTaken(page, world, { idByte: 255, clock: 0 }, steps);
    await page.waitForFunction(() => accountingCoordinator().snapshot().queue[0]?.phase === 'conflict');
    await expect.soft.poll(tick, { timeout: 8000, message: 'the block is kept on this device' }).toContain('2026-10-28');
    steps.push({ label: 'the block ended', kept: await tick(), ...await look(page) });
    await page.evaluate(ts => localStorage.setItem('__legacy-now', String(ts)), T0 + 2 * 24 * 60 * MIN);
    await page.evaluate(async () => { await timeAckUserAction('keep-server', accountingCoordinator().snapshot().queue[0].id); });
    await expect.poll(async () => { await tick(); return blocks(); }, { timeout: 15000, message: 'it logs again afterwards' }).toContain('2026-10-30');
    // Today and yesterday are sent one after the other: wait for the list, not for its first block.
    await expect.soft.poll(async () => { await tick(); return blocks(); }, { timeout: 15000, message: 'every day is recorded once (yesterday counts on the first day)' }).toEqual(['2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30']);
    steps.push({ label: 'two days later, after "Keep server version"', recorded: await blocks(), ...await look(page) });
  } finally { save('scheduled-block', steps); }
});
