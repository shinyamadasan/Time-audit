// TASK-059: exact pinned runtime, synthetic accounts and loopback-only RTDB.
// Never resolves/cancels a legacy operation or accesses a real account.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const refs = process.env.LEGACY_SYNC_REF ? [process.env.LEGACY_SYNC_REF] : ['working'];
const evidence = process.env.LEGACY_SYNC_EVIDENCE || path.join(root, 'test-results', 'legacy-second-device-sync');
const MIN = 60000, T0 = Date.parse('2026-10-28T16:00:00Z');
const oldEntry = { id: 101, activity: 'KNOWN OLD WORK', energy: 'deep', date: '2026-10-28',
  tsStart: T0 - 150 * MIN, ts: T0 - 120 * MIN, updatedAt: T0 - 120 * MIN };
const pcEntry = { id: 202, activity: 'CONFIRMED PC WORK', energy: 'deep', date: '2026-10-28',
  tsStart: T0 - 100 * MIN, ts: T0 - 70 * MIN, updatedAt: T0 - 70 * MIN };
const phoneEntry = { id: 303, activity: 'UNCERTAIN PHONE ONLY', energy: 'light', date: '2026-10-28',
  tsStart: T0 - 250 * MIN, ts: T0 - 230 * MIN, updatedAt: T0 - 230 * MIN };
const files = new Map();
function runtime(ref, file) {
  if (ref === 'working') return readFileSync(path.join(root, file));
  const key = `${ref}:${file}`;
  if (!files.has(key)) files.set(key, execFileSync('git', ['show', key], { cwd: root, maxBuffer: 10 * 1024 * 1024 }));
  return files.get(key);
}
let emulator, server, origin;
test.use({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' });
test.setTimeout(120000);
test.beforeAll(async () => {
  emulator = await startEmulator();
  server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const [, ref, ...parts] = pathname.split('/');
    const file = parts.join('/') || 'index.html';
    if (!refs.includes(ref) || file.includes('..') || !/\.(html|js|css|json|svg|png|ico|webp|woff2?)$/.test(file)) {
      response.writeHead(404).end(); return;
    }
    try {
      const data = runtime(ref, file);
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

async function openPhone(page, context, world, uid, ref, raw, device = 'synthetic-phone', seedSlots = null) {
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(u.hostname)
      && [String(emulator.port), new URL(origin).port].includes(u.port) ? route.continue() : route.abort();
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
  await page.addInitScript(({ T0, uid, raw, device, seedSlots }) => {
    if (location.protocol !== 'http:') return;
    const RealDate = Date, now = () => Number(localStorage.getItem('__legacy-now')) || T0;
    window.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [now()])); } static now() { return now(); } };
    sessionStorage.setItem('ta3-session-started', '1');
    if (localStorage.getItem('__legacy-proof-seeded')) return;
    localStorage.setItem('__legacy-proof-seeded', '1');
    localStorage.setItem('ta3-onboarded', '1');
    localStorage.setItem('ta3-device-id', device);
    localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'America/Phoenix', intervalMin: 30,
      sleepSetupDone: true, presets: [], templates: [] }));
    localStorage.setItem(`ta3-tz:uid_${uid}`, 'America/Phoenix');
    localStorage.setItem(`ta3-entries:uid_${uid}`, raw);
    for (const [key, value] of Object.entries(seedSlots || {})) localStorage.setItem(key, value);
  }, { T0, uid, raw, device, seedSlots });
  await page.goto(`${origin}/${ref}/`);
  await page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner && _timeAckOnline?.online, `uid_${uid}`);
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
}

// The small-cache matrix above cannot catch the initial-import storage wall: the immutable
// read intake itself contains an older physical image plus the exact retained cache bytes.
// These entirely synthetic records match the observed dimensions, not any personal content.
function largeLegacyRecords(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: 10000 + i, tsStart: T0 - (i + 3) * 30 * MIN, ts: T0 - (i + 2) * 30 * MIN,
    updatedAt: T0 - (i + 2) * 30 * MIN, date: '2026-10-27', activity: `OLD DATA ${i}`,
    energy: 'deep', onPlan: true, blockIntervalMin: 30, retro: false,
    autoLogged: true, scheduledAutoLog: true, templateId: 'synthetic', originalLabel: 'synthetic'
  }));
}

for (const ref of refs) for (const concurrent of [false, true]) test(`${ref}: large durable first-hydrate intake${concurrent ? ' with occupied origin and concurrent PC update' : ''} shows confirmed PC records without resolving legacy`, async ({ browser }, testInfo) => {
  const uid = 'largelegacyphone', raw = JSON.stringify(largeLegacyRecords(2882));
  const physical = Object.fromEntries(largeLegacyRecords(3217).map(entry => [`e_${entry.id}`, entry]));
  const world = await emulator.fresh(runtime(ref, 'firebase.rules.json').toString());
  const remote = { e_101: oldEntry, e_202: pcEntry };
  if (concurrent) for (const entry of largeLegacyRecords(30)) remote[`e_${entry.id}`] = entry;
  await world.seed(`rooms/uid_${uid}`, { entries: remote,
    timer: { ownerRoom: `uid_${uid}`, running: false, stopped: true, intervalSecs: 1800, updatedAt: T0 - 60 * MIN },
    breakState: { active: false } });

  // Build operation identities and inputs through the real production capture API. The
  // fixture is an earlier generation-zero browser's durable envelope + unimported intake.
  const builderContext = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' });
  const builder = await builderContext.newPage();
  let fixture;
  try {
    await openPhone(builder, builderContext, world, uid, ref, '[]');
    await builder.evaluate(async () => { await accountingCoordinator().drain(); await forceSyncNow(); });
    fixture = await builder.evaluate(async ({ raw, physical }) => {
      const coordinator = accountingCoordinator(), owner = roomCode;
      const source = Object.fromEntries(['ta3-entries', 'ta3-focus-redemptions', 'ta3-timer', 'ta3-away-state',
        'ta3-break-state', 'ta3-focus-timer', 'ta3-heartbeat-ts'].map(key => [key, key === 'ta3-entries' ? raw : key === 'ta3-focus-redemptions' ? '[]' : null]));
      const captured = coordinator.capture({ name: 'legacy-accounting-caches', attribution: 'unproven', source });
      await coordinator.drain();
      const legacy = coordinator.snapshot().queue.find(operation => operation.id === captured.id);
      if (legacy?.reason !== 'legacy-source-needs-resolution') throw Error('Legacy fixture must reach the actual conflict');
      const frame = captureAccountingFrame();
      frame.entries = []; frame.physicalEntries = physical; frame._lastLoggedEntryId = null; frame.lastUndoAction = null;
      const intake = coordinator.capture({ name: 'hydrate-accounting', confirmedOnly: true, frame, sourceCaches: source });
      const envelope = { v: AccountingCommand.VERSION, owner, generation: 0, committed: null, queue: [legacy], history: [] };
      const slots = {
        [AccountingCommand.BASE + ':' + owner]: JSON.stringify(envelope),
        [AccountingCommand.INTAKE + ':' + owner + ':' + intake.id]: localStorage.getItem(AccountingCommand.INTAKE + ':' + owner + ':' + intake.id)
      };
      slots['ta3-focus-redemptions:' + owner] = '[]';
      return { slots, legacyId: legacy.id, intakeId: intake.id,
        sizes: { legacyCache: raw.length, envelope: JSON.stringify(envelope).length,
          intake: Object.values(slots)[1].length, physicalRecords: Object.keys(physical).length } };
    }, { raw, physical });
  } finally { await builderContext.close(); }

  const phoneContext = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' });
  const phone = await phoneContext.newPage();
  let concurrentUpdate = false;
  if (concurrent) {
    await phone.exposeFunction('__advanceLegacyServer', async () => {
      concurrentUpdate = true;
      remote.e_203 = { ...pcEntry, id: 203, activity: 'Concurrent PC work', tsStart: T0 - 60 * MIN, ts: T0 - 50 * MIN };
      await world.seed(`rooms/uid_${uid}/entries/e_203`, remote.e_203);
    });
    await phone.addInitScript(() => {
      let module;
      Object.defineProperty(window, 'AccountingCommand', { configurable: true, get: () => module, set(value) {
        const create = value.createCoordinator;
        value.createCoordinator = options => {
          const coordinator = create(options), submit = coordinator.submit;
          coordinator.submit = (input, opts) => {
            if (!window.__legacyConcurrentUpdate && input.name === 'hydrate-accounting' && input.confirmedOnly
              && [input.frame, input.sourceCaches].some(record => record && Object.values(record).some(field => field?.$hydrateRef))) {
              window.__legacyConcurrentUpdate = true;
              const inspect = options.transport.inspect;
              options.transport.inspect = async owner => {
                options.transport.inspect = inspect;
                const raw = await inspect(owner);
                await window.__advanceLegacyServer();
                const deadline = performance.now() + 5000;
                while (!_accountingRawEntries?.e_203) {
                  if (performance.now() > deadline) throw Error('Synthetic concurrent SDK delivery timed out');
                  await new Promise(resolve => setTimeout(resolve, 10));
                }
                return raw;
              };
            }
            return submit(input, opts);
          };
          return coordinator;
        };
        module = value;
      } });
    });
  }
  await phone.addInitScript(() => {
    const write = Storage.prototype.setItem;
    window.__largeNativeQuotaFailures = [];
    Storage.prototype.setItem = function (key, value) {
      try { return write.call(this, key, value); }
      catch (error) {
        if (this === localStorage && window.__largeNativeQuotaFailures.length < 10) {
          const currentChars = Object.keys(this).reduce((sum, slot) => sum + slot.length + this.getItem(slot).length, 0);
          const previousChars = this.getItem(key)?.length || 0;
          window.__largeNativeQuotaFailures.push({ name: error.name, keyFamily: String(key).split(':')[0],
            currentChars, previousChars, newValueChars: String(value).length,
            attemptedTotalChars: currentChars - previousChars + String(value).length });
        }
        throw error;
      }
    };
  });
  const observations = [];
  try {
    const slots = concurrent ? { ...fixture.slots, '__synthetic-origin-occupancy': 'x'.repeat(1216000) } : fixture.slots;
    await openPhone(phone, phoneContext, world, uid, ref, raw, 'synthetic-phone', slots);
    const verify = async label => {
      await expect.soft.poll(() => phone.evaluate(() => entries.map(entry => entry.id)), { timeout: 8000,
        message: `${ref}/${label}: large first-hydrate must display the confirmed PC entry` }).toContain(202);
      await expect.soft.poll(() => phone.evaluate(() => entries.map(entry => String(entry.id)).sort()), { timeout: 8000,
        message: `${ref}/${label}: all current confirmed records appear exactly once` })
        .toEqual(Object.values(remote).map(entry => String(entry.id)).sort());
      const state = await phone.evaluate(() => {
        const coordinator = accountingCoordinator(), s = coordinator.snapshot();
        return { generation: s.generation, ids: entries.map(entry => entry.id),
          queue: s.queue.map(op => ({ id: op.id, name: op.input.name, phase: op.phase, reason: op.reason })),
          intakes: coordinator.captures(roomCode).map(item => ({ id: item.captured.id, name: item.captured.input.name })),
          stuck: coordinator.stuckCaptures?.(), failed: coordinator.failedCaptures(roomCode).length,
          chars: Object.keys(localStorage).reduce((sum, key) => sum + key.length + localStorage.getItem(key).length, 0),
          nativeQuotaFailures: window.__largeNativeQuotaFailures };
      });
      observations.push({ label, ...state });
      expect.soft(state.failed, `${label}: no redundant quarantine copy becomes page-held`).toBe(0);
      expect.soft(state.ids.filter(id => id === 202), `${label}: confirmed PC record visible exactly once`).toHaveLength(1);
      const stored = await capture(phone, uid, raw);
      expect.soft(stored.rawPreserved, `${label}: uncertain original source bytes retained`).toBe(true);
      const originalIntakeSlot = Object.keys(fixture.slots).find(key => key.startsWith('ta3-accounting-capture-v1:'));
      const originalIntake = JSON.parse(fixture.slots[originalIntakeSlot]);
      const retainedInput = await phone.evaluate(original => {
        const coordinator = accountingCoordinator(), state = coordinator.snapshot();
        const operation = [...state.queue, ...state.history, ...coordinator.captures(roomCode).map(item => item.captured)]
          .find(item => item.id === original.id);
        return operation && operation.at === original.at && operation.owner === original.owner
          && JSON.stringify(operation.input) === JSON.stringify(original.input);
      }, originalIntake);
      expect.soft(retainedInput, `${label}: all original read-intake source/physical evidence preserved unchanged`).toBe(true);
      expect.soft(await world.read(`rooms/uid_${uid}/entries`), `${label}: no uncertain source publication`).toEqual(remote);
      expect.soft(await phone.evaluate(() => forceSyncNow()), `${label}: pending legacy cannot report synced`).toBe(false);
      await expect.soft(phone.locator('#sync-pill2')).toContainText('accounting pending');
    };
    await verify('initial');
    if (concurrent) expect(concurrentUpdate, 'actual concurrent server update must have occurred').toBe(true);
    remote.e_204 = { ...pcEntry, id: 204, activity: 'Later PC work', tsStart: T0 - 40 * MIN, ts: T0 - 30 * MIN };
    await world.seed(`rooms/uid_${uid}/entries/e_204`, remote.e_204);
    await verify('subsequent-PC-update');
    await phone.reload();
    await phone.waitForFunction(() => _timeAckOnline?.online && window._accountingSourcesSeen?.size === 4);
    await verify('reload');
    await phoneContext.setOffline(true);
    await phone.evaluate(() => firebase.database().goOffline());
    await phoneContext.setOffline(false);
    await phone.evaluate(() => firebase.database().goOnline());
    await phone.waitForFunction(() => _timeAckOnline?.online);
    await verify('reconnect');
  } finally {
    const dir = path.join(evidence, 'large-bootstrap'); mkdirSync(dir, { recursive: true });
    const filename = path.join(dir, `${ref}-large-bootstrap${concurrent ? '-concurrent' : ''}.json`);
    writeFileSync(filename, JSON.stringify({ ref, fixture: { ...fixture, slots: undefined }, observations }, null, 2));
    await testInfo.attach('large-bootstrap.json', { path: filename, contentType: 'application/json' });
    await phoneContext.close();
  }
});

async function capture(page, uid, raw) {
  return page.evaluate(({ uid, raw }) => {
    const state = accountingCoordinator().snapshot();
    const stored = Object.fromEntries(Object.keys(localStorage).filter(key => key.includes(`uid_${uid}`)).map(key => [key, localStorage.getItem(key)]));
    const containsRaw = value => {
      if (value === raw) return true;
      if (!value || typeof value !== 'object') return false;
      return Object.values(value).some(containsRaw);
    };
    return {
      ids: entries.map(entry => entry.id), timeline: document.getElementById('timeline-blocks')?.textContent,
      queue: state.queue.map(op => ({ name: op.input.name, phase: op.phase, reason: op.reason, input: op.input })),
      status: document.getElementById('time-ack-status')?.textContent,
      stored, rawPreserved: Object.values(stored).some(value => value === raw || (() => { try { return containsRaw(JSON.parse(value)); } catch { return false; } })()),
    };
  }, { uid, raw });
}

for (const ref of refs) for (const existing of [false, true]) for (const uncertain of [false, true]) {
  test(`${ref}: ${existing ? 'existing envelope' : 'first bootstrap'} ${uncertain ? 'uncertain phone-only cache' : 'stale server-subset cache'} shows confirmed PC records without resolving legacy data`, async ({ page, context, browser }, testInfo) => {
    const world = await emulator.fresh(runtime(ref, 'firebase.rules.json').toString());
    const uid = 'legacyphone', cached = uncertain ? [oldEntry, phoneEntry] : [oldEntry], raw = JSON.stringify(cached);
    let serverEntries = { e_101: oldEntry, e_202: pcEntry }, livePcId = null;
    await world.seed(`rooms/uid_${uid}`, { entries: existing ? { e_101: oldEntry } : serverEntries,
      timer: { ownerRoom: `uid_${uid}`, running: false, stopped: true, intervalSecs: 1800, updatedAt: T0 - 60 * MIN },
      breakState: { active: false } });
    await openPhone(page, context, world, uid, ref, existing ? JSON.stringify([oldEntry]) : raw);
    if (existing) {
      await page.evaluate(async () => { await accountingCoordinator().drain(); await forceSyncNow(); });
      // The clock stands still here, so waiting work is ordered by its id. The reload cuts off a refresh of this page that sorts last:
      // the order in which the phone stood still (TASK-133), never left to chance. The other orders: legacy-phone-stuck-read.
      await page.evaluate(async ({ owner, raw }) => {
        await new Promise(granted => navigator.locks.request(`${TimeAckCore.STORAGE_BASE}:${owner}`, () => { granted(); return new Promise(() => {}); }));
        localStorage.setItem(`ta3-entries:${owner}`, raw); // under the lock: this page takes nothing in any more
        const random = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = bytes => { random(bytes); if (bytes.length === 16) bytes[0] = 255; return bytes; };
      }, { owner: `uid_${uid}`, raw });
      await world.seed(`rooms/uid_${uid}/entries`, serverEntries);
      await page.waitForFunction(room => accountingCoordinator().captures(room).some(item => item.captured.input.name === 'hydrate-accounting'), `uid_${uid}`);
      await page.reload();
      await page.waitForFunction(() => _timeAckOnline?.online && window._accountingSourcesSeen?.size === 4);
    }
    const observations = [];
    const verify = async label => {
      // Assert automatic listener delivery before any manual drain/Sync now can mask it.
      await expect.soft.poll(() => page.evaluate(() => entries.map(entry => entry.id)), { timeout: 5000,
        message: `${ref}/${label}: confirmed PC entry must be visible without cancelling legacy data` }).toContain(202);
      if (livePcId !== null) await expect.soft.poll(() => page.evaluate(() => entries.map(entry => entry.id)), {
        timeout: 5000, message: `${ref}/${label}: live PC save must arrive automatically` }).toContain(livePcId);
      // The page draws a moment after it has the entries (0 to 170 ms, measured on every version).
      await expect.soft.poll(() => page.evaluate(() => document.getElementById('timeline-blocks')?.textContent.toLowerCase()), { timeout: 5000,
        message: `${ref}/${label}: the timeline draws them without a press` }).toContain(livePcId === null ? pcEntry.activity.toLowerCase() : 'live pc session');
      const observed = await capture(page, uid, raw);
      observations.push({ label, ...observed });
      expect.soft([...observed.ids].sort(), `${label}: complete confirmed record set without omissions or duplicates`)
        .toEqual(Object.values(serverEntries).map(entry => entry.id).sort());
      expect.soft(observed.ids.filter(id => id === 202), `${label}: no PC duplicate`).toHaveLength(1);
      expect.soft(observed.timeline.toLowerCase(), `${label}: timeline displays server-confirmed entry`).toContain(pcEntry.activity.toLowerCase());
      if (livePcId !== null) {
        expect.soft(observed.ids.filter(id => id === livePcId), `${label}: subsequent live PC save appears exactly once`).toHaveLength(1);
        expect.soft(observed.timeline.toLowerCase(), `${label}: subsequent live PC save renders`).toContain('live pc session');
      }
      expect.soft(await world.read(`rooms/uid_${uid}/entries`), `${label}: source server records unchanged`).toEqual(serverEntries);
      if (uncertain) {
        expect.soft(observed.rawPreserved, `${label}: original uncertain phone cache preserved byte-for-byte`).toBe(true);
        expect.soft(observed.queue.some(op => op.name === 'legacy-accounting-caches'), `${label}: legacy safeguard retained`).toBe(true);
        const synced = await page.evaluate(() => forceSyncNow());
        expect.soft(synced, `${label}: unresolved records cannot report synced`).toBe(false);
        await expect.soft(page.locator('#sync-pill2'), `${label}: visible sync status stays pending`).toContainText('accounting pending');
      } else expect.soft(await page.evaluate(() => forceSyncNow()), `${label}: fully confirmed cache can report synced`).toBe(true);
    };
    try {
      await verify('initial');
      const pcContext = await browser.newContext({ timezoneId: 'America/Phoenix', serviceWorkers: 'block' });
      try {
        const pc = await pcContext.newPage();
        await openPhone(pc, pcContext, world, uid, ref, '[]', 'synthetic-pc');
        await pc.evaluate(async () => { await accountingCoordinator().drain(); await forceSyncNow(); });
        expect(await pc.evaluate(() => _startTimer('LIVE PC SESSION'))).toBe(true);
        await pc.evaluate(ts => localStorage.setItem('__legacy-now', String(ts)), T0 + 10 * MIN);
        expect(await pc.evaluate(async () => { quickLogBusy = false; return _doQuickSave('LIVE PC SESSION', 'deep'); })).toBe(true);
        expect(await pc.evaluate(() => forceSyncNow()), 'PC reports synced after the real app save').toBe(true);
        serverEntries = await world.read(`rooms/uid_${uid}/entries`);
        expect(serverEntries.e_101).toEqual(oldEntry);
        expect(serverEntries.e_202).toEqual(pcEntry);
        const live = Object.values(serverEntries).filter(entry => entry.activity.toLowerCase() === 'live pc session');
        expect(live, `PC saved records: ${JSON.stringify(serverEntries)}`).toHaveLength(1);
        livePcId = live[0].id;
      } finally { await pcContext.close(); }
      await page.evaluate(ts => localStorage.setItem('__legacy-now', String(ts)), T0 + 11 * MIN);
      await verify('live-PC-save');
      await page.reload();
      await page.waitForFunction(() => _timeAckOnline?.online && window._accountingSourcesSeen?.size === 4);
      await verify('reload');
      await context.setOffline(true);
      await page.evaluate(() => firebase.database().goOffline());
      await context.setOffline(false);
      await page.evaluate(() => firebase.database().goOnline());
      await page.waitForFunction(() => _timeAckOnline?.online);
      await verify('reconnect');
    } finally {
      const filename = `${ref}-${existing ? 'existing' : 'bootstrap'}-${uncertain ? 'uncertain' : 'subset'}.json`;
      writeFileSync(path.join(evidence, filename), JSON.stringify({ ref, existing, uncertain, observations }, null, 2));
      await testInfo.attach(filename, { path: path.join(evidence, filename), contentType: 'application/json' });
    }
  });
}
