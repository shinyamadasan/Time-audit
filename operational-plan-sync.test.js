import test from 'node:test';
import assert from 'node:assert/strict';
import { createOperationalPlanSyncBridge, OPERATIONAL_PLANS_REMOTE_PATH, toFirebaseSafeKey, fromFirebaseSafeKey } from './operational-plan-sync.js';
import { createOperationalPlanRepository } from './operational-plan-repository.js';
import {
  legacyBoundaryRevision, proposeBoundaryRevision, operationalDayContaining, operationalDayId,
} from './personal-day-boundary-model.js';

const MANILA = 'Asia/Manila';
// The plan cache is stored per account; the bridge only moves data between a room and ITS cache.
const TEST_ROOM = 'uid_test-room';
const memory = () => { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) }; };

function mondayOperationalDay() {
  const legacy = legacyBoundaryRevision(MANILA);
  const nowMs = Date.parse('2026-09-14T00:30:00Z');
  const revisions = proposeBoundaryRevision([legacy], { id: 'r-1800', boundaryTime: '18:00', timezone: MANILA }, nowMs).revisions;
  const ref = operationalDayContaining(Date.parse('2026-09-14T12:00:00Z'), revisions);
  return { ref, revisions, id: operationalDayId(ref) };
}

// ── same minimal fake room ref shape as personal-day-boundary-sync.test.js ──
function fakeRoomRef(initial = {}) {
  const root = { value: initial };
  const listeners = new Map();
  function get(path) {
    return path.split('/').filter(Boolean).reduce((acc, seg) => (acc && typeof acc === 'object' ? acc[seg] : undefined), root.value);
  }
  function set(path, value) {
    const segs = path.split('/').filter(Boolean);
    let node = root.value;
    for (let i = 0; i < segs.length - 1; i++) {
      if (typeof node[segs[i]] !== 'object' || node[segs[i]] === null) node[segs[i]] = {};
      node = node[segs[i]];
    }
    node[segs[segs.length - 1]] = value;
    fire(path);
  }
  function fire(path) {
    (listeners.get(path) || []).forEach(fn => fn({ val: () => get(path) ?? null }));
  }
  function makeRef(path) {
    return {
      child(seg) { return makeRef(path ? `${path}/${seg}` : seg); },
      on(_event, fn) {
        if (!listeners.has(path)) listeners.set(path, new Set());
        listeners.get(path).add(fn);
        fn({ val: () => get(path) ?? null });
      },
      off() { listeners.delete(path); },
      val: () => get(path) ?? null,
      transaction(updateFn) {
        const current = get(path) ?? null;
        const next = updateFn(current);
        if (next === undefined) return Promise.resolve({ committed: false, snapshot: { val: () => current } });
        set(path, next);
        return Promise.resolve({ committed: true, snapshot: { val: () => next } });
      }
    };
  }
  return makeRef('');
}

// ── syncDay push (§5, §21 — same transaction-merge safety as legacy plans) ──

test('syncDay is a no-op when there is nothing locally to push', async () => {
  const roomRef = fakeRoomRef();
  const repository = createOperationalPlanRepository({ storage: memory(), getOwner: () => TEST_ROOM });
  const bridge = createOperationalPlanSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  const { id } = mondayOperationalDay();
  assert.equal(await bridge.syncDay(id), false);
});

test('syncDay pushes a local record to the remote transaction path', async () => {
  const roomRef = fakeRoomRef();
  const repository = createOperationalPlanRepository({ storage: memory(), getOwner: () => TEST_ROOM });
  const { ref, revisions, id } = mondayOperationalDay();
  repository.write(id, [{ id: 'p1', task: 'x', updatedAt: 1, updatedBy: 'a', activity: 'sop', sopId: 'guide' }], { updatedBy: 'a', ref, revisions });
  const bridge = createOperationalPlanSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  assert.equal(await bridge.syncDay(id), true);
  const remote = roomRef.child(OPERATIONAL_PLANS_REMOTE_PATH).child(toFirebaseSafeKey(id)).val();
  assert.equal(remote.items[0].id, 'p1');
  assert.deepEqual([remote.items[0].activity, remote.items[0].sopId], ['sop', 'guide']);
});

test('toFirebaseSafeKey/fromFirebaseSafeKey round-trip an operationalDayId losslessly despite its embedded "/"', () => {
  const { id } = mondayOperationalDay();
  assert.ok(id.includes('/')); // the whole reason this encoding exists
  const key = toFirebaseSafeKey(id);
  assert.equal(/[.#$[\]/]/.test(key), false); // no Firebase-illegal characters
  assert.equal(fromFirebaseSafeKey(key), id);
});

test('two devices syncDay-ing the SAME operational day concurrently converge by per-item merge, not overwrite', async () => {
  const roomRef = fakeRoomRef();
  const { ref, revisions, id } = mondayOperationalDay();

  const repoA = createOperationalPlanRepository({ storage: memory(), getOwner: () => TEST_ROOM });
  repoA.write(id, [{ id: 'p1', task: 'from A', updatedAt: 100, updatedBy: 'device-a' }], { updatedBy: 'device-a', ref, revisions });
  const bridgeA = createOperationalPlanSyncBridge({ repository: repoA, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });

  const repoB = createOperationalPlanRepository({ storage: memory(), getOwner: () => TEST_ROOM });
  repoB.write(id, [{ id: 'p2', task: 'from B', updatedAt: 100, updatedBy: 'device-b' }], { updatedBy: 'device-b', ref, revisions });
  const bridgeB = createOperationalPlanSyncBridge({ repository: repoB, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });

  await bridgeA.syncDay(id); // remote now has {p1}
  await bridgeB.syncDay(id); // transaction merges {p1} (remote) + {p2} (B's local) -> {p1, p2}

  const remote = roomRef.child(OPERATIONAL_PLANS_REMOTE_PATH).child(toFirebaseSafeKey(id)).val();
  assert.equal(remote.items.length, 2); // BOTH items survive — never an overwrite
  assert.deepEqual(remote.items.map(i => i.id).sort(), ['p1', 'p2']);

  // B's local repository absorbs the merged (committed) result back down.
  assert.equal(repoB.read(id).items.length, 2);
});

test('sync convergence rejects a stale source resurrection regardless of push order', async () => {
  for (const order of ['stale-first', 'move-first']) {
    const roomRef = fakeRoomRef();
    const { ref, revisions, id } = mondayOperationalDay();
    const destination = id.replace('2026-09-14', '2026-09-15');
    const relocationRevision = { schemaVersion: 1, sequence: 1, fromDayId: id, toDayId: destination, updatedBy: 'device-a', updatedAt: 100 };
    const movedRepo = createOperationalPlanRepository({ storage: memory(), getOwner: () => TEST_ROOM });
    movedRepo.write(id, [{ id: 'p1', task: 'moved', deleted: true, movedToDayId: destination, relocationRevision, updatedAt: 100, updatedBy: 'device-a' }], { updatedBy: 'device-a', ref, revisions });
    const staleRepo = createOperationalPlanRepository({ storage: memory(), getOwner: () => TEST_ROOM });
    staleRepo.write(id, [{ id: 'p1', task: 'offline stale edit', updatedAt: 999, updatedBy: 'device-z' }], { updatedBy: 'device-z', ref, revisions });
    const movedBridge = createOperationalPlanSyncBridge({ repository: movedRepo, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
    const staleBridge = createOperationalPlanSyncBridge({ repository: staleRepo, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
    for (const bridge of order === 'stale-first' ? [staleBridge, movedBridge] : [movedBridge, staleBridge]) await bridge.syncDay(id);
    const remote = roomRef.child(OPERATIONAL_PLANS_REMOTE_PATH).child(toFirebaseSafeKey(id)).val();
    assert.equal(remote.items[0].deleted, true, order);
    assert.deepEqual(remote.items[0].relocationRevision, relocationRevision, order);
  }
});

// ── attachDay / detachDay (per-day listeners) ─────────────────────────────

test('attachDay merges an existing remote record into local storage on first snapshot', () => {
  const { id } = mondayOperationalDay();
  const remoteRecord = { items: [{ id: 'p1', task: 'remote', updatedAt: 1, updatedBy: 'a' }], updatedAt: 1, updatedBy: 'a' };
  const roomRef = fakeRoomRef({ [OPERATIONAL_PLANS_REMOTE_PATH]: { [toFirebaseSafeKey(id)]: remoteRecord } });
  const repository = createOperationalPlanRepository({ storage: memory(), getOwner: () => TEST_ROOM });
  const changes = [];
  const bridge = createOperationalPlanSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM, onRemoteChange: (dayId, record) => changes.push({ dayId, record }) });
  bridge.attachDay(id);
  assert.equal(changes.length, 1);
  assert.equal(repository.read(id).items[0].task, 'remote');
});

test('attachDay is per-day: a snapshot for a DIFFERENT operational day never reaches an unattached listener', () => {
  const { id } = mondayOperationalDay();
  const otherRevisions = proposeBoundaryRevision([legacyBoundaryRevision(MANILA)], { id: 'r2', boundaryTime: '16:00', timezone: MANILA }, Date.parse('2026-09-20T00:30:00Z')).revisions;
  const otherRef = operationalDayContaining(Date.parse('2026-09-20T09:00:00Z'), otherRevisions);
  const otherId = operationalDayId(otherRef);
  const roomRef = fakeRoomRef({ [OPERATIONAL_PLANS_REMOTE_PATH]: { [toFirebaseSafeKey(otherId)]: { items: [], updatedAt: 1 } } });
  const repository = createOperationalPlanRepository({ storage: memory(), getOwner: () => TEST_ROOM });
  const bridge = createOperationalPlanSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  bridge.attachDay(id); // attach only the Monday day, not otherId
  assert.equal(repository.read(otherId), null); // untouched — no listener was ever attached for it
});

test('detachDay stops the listener; a later remote update is not absorbed', () => {
  const { id } = mondayOperationalDay();
  const roomRef = fakeRoomRef({ [OPERATIONAL_PLANS_REMOTE_PATH]: { [toFirebaseSafeKey(id)]: { items: [], updatedAt: 1 } } });
  const repository = createOperationalPlanRepository({ storage: memory(), getOwner: () => TEST_ROOM });
  const bridge = createOperationalPlanSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  bridge.attachDay(id);
  bridge.detachDay(id);
  roomRef.child(OPERATIONAL_PLANS_REMOTE_PATH).child(toFirebaseSafeKey(id)).transaction(() => ({ items: [{ id: 'ghost', task: 'x', updatedAt: 2, updatedBy: 'a' }], updatedAt: 2 }));
  assert.equal(repository.read(id).items.length, 0); // never absorbed — listener was detached
});

test('detachAll stops every attached listener', () => {
  const { id, ref, revisions } = mondayOperationalDay();
  const otherRevisions = proposeBoundaryRevision([legacyBoundaryRevision(MANILA)], { id: 'r2', boundaryTime: '16:00', timezone: MANILA }, Date.parse('2026-09-20T00:30:00Z')).revisions;
  const otherRef = operationalDayContaining(Date.parse('2026-09-20T09:00:00Z'), otherRevisions);
  const otherId = operationalDayId(otherRef);
  const roomRef = fakeRoomRef();
  const repository = createOperationalPlanRepository({ storage: memory(), getOwner: () => TEST_ROOM });
  const bridge = createOperationalPlanSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  bridge.attachDay(id);
  bridge.attachDay(otherId);
  bridge.detachAll();
  roomRef.child(OPERATIONAL_PLANS_REMOTE_PATH).child(toFirebaseSafeKey(id)).transaction(() => ({ items: [{ id: 'ghost', task: 'x', updatedAt: 2, updatedBy: 'a' }], updatedAt: 2 }));
  assert.equal(repository.read(id), null);
});

test('TASK-107: the plan history counts as read only when every record of THIS room is merged, also when there is none', async () => {
  let room = 'uid_A', loaded = [];
  const answers = [], ref = path => ({ child: seg => ref(`${path}/${seg}`), off: () => {}, on: () => {},
    once: () => new Promise((resolve, reject) => answers.push({ path, resolve: value => resolve({ val: () => value }), reject })) });
  const repository = createOperationalPlanRepository({ storage: memory(), getOwner: () => room });
  const bridge = createOperationalPlanSyncBridge({ repository, getRoomRef: () => ref(room), getRoomId: () => room, onHistoryLoaded: () => loaded.push(Object.keys(repository.listAllRaw()).length) });
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const first = bridge.hydrateAll();
  answers[0].resolve(Object.fromEntries(['2026-09-26', '2026-09-27'].map(boundaryStartDate => [toFirebaseSafeKey(operationalDayId({ boundaryStartDate, boundaryRevisionId: 'rev-1', timezone: 'Asia/Manila' })), { items: [{ id: boundaryStartDate, task: 'x', updatedAt: 1 }], updatedAt: 1 }]))); await settle();
  assert.equal(bridge.historyLoaded(), false, 'the second read is still running');
  answers[1].resolve(null); assert.equal(await first, true);
  assert.equal(bridge.historyLoaded(), true);
  assert.deepEqual(loaded, [2], 'told once, with every record in place');
  // Account switch while the next room is loading: the old room's answer proves nothing.
  bridge.detachAll(); room = 'uid_B';
  assert.equal(bridge.historyLoaded(), false);
  const second = bridge.hydrateAll();
  bridge.detachAll(); room = 'uid_C';
  const third = bridge.hydrateAll();
  answers[2].resolve(Object.fromEntries(['2026-09-26', '2026-09-27'].map(boundaryStartDate => [toFirebaseSafeKey(operationalDayId({ boundaryStartDate, boundaryRevisionId: 'rev-1', timezone: 'Asia/Manila' })), { items: [{ id: boundaryStartDate, task: 'x', updatedAt: 1 }], updatedAt: 1 }]))); answers[3].resolve(null); await second;
  assert.equal(bridge.historyLoaded(), false);
  assert.deepEqual(repository.listAllRaw(), {});
  answers[4].resolve(null); answers[5].resolve(null); await third;
  assert.equal(bridge.historyLoaded(), true, 'an account without plans gets there too');
  // A failed read is not an answer.
  bridge.detachAll();
  const failed = bridge.hydrateAll();
  answers[6].reject(new Error('denied')); answers[7].resolve(null);
  assert.equal(await failed, false);
  assert.equal(bridge.historyLoaded(), false);
});

const fullable = storage => { const disk = { full: false }; return Object.assign(disk, { storage: { ...storage, setItem: (key, value) => { if (disk.full) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); storage.setItem(key, value); } } }); };
test('TASK-107: a plan record that cannot be kept (storage full) means the history is not complete', async () => {
  const disk = fullable(memory()), reads = [];
  let remote = { [toFirebaseSafeKey(mondayOperationalDay().id)]: { items: [{ id: 'a', task: 'x', updatedAt: 1 }], updatedAt: 1 } };
  const ref = path => ({ child: seg => ref(`${path}/${seg}`), off: () => {}, on: () => {}, once: () => { reads.push(path); return Promise.resolve({ val: () => (/Plans$/.test(path) ? remote : null) }); } });
  const repository = createOperationalPlanRepository({ storage: disk.storage, getOwner: () => 'uid_A' });
  const bridge = createOperationalPlanSyncBridge({ repository, getRoomRef: () => ref('uid_A'), getRoomId: () => 'uid_A' });
  disk.full = true;
  await bridge.hydrateAll();
  assert.equal(bridge.historyLoaded(), false, 'the record is not here');
  const asked = reads.length;
  await bridge.hydrateAll();
  assert.equal(reads.length, asked, 'the whole history is not downloaded again every minute');
  disk.full = false; bridge.detachAll();
  await bridge.hydrateAll();
  assert.equal(bridge.historyLoaded(), true, 'the next binding, with space, has it');
  disk.full = true;
  bridge.handleRemoteDaySnapshot(mondayOperationalDay().id, { items: remote[toFirebaseSafeKey(mondayOperationalDay().id)].items, updatedAt: 1 }, 'uid_A');
  assert.equal(bridge.historyLoaded(), true, 'nothing new, so nothing had to be saved');
  assert.throws(() => bridge.handleRemoteDaySnapshot(mondayOperationalDay().id, { items: [{ id: 'b', task: 'y', updatedAt: 2 }], updatedAt: 2 }, 'uid_A'), /full/);
  assert.equal(bridge.historyLoaded(), false, 'a later change that cannot be kept');
});
