import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanByDeadlineSyncBridge, PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH, INTENTIONAL_OFF_DAYS_REMOTE_PATH } from './plan-by-deadline-sync.js';
import { createPlanByDeadlineRepository } from './plan-by-deadline-repository.js';

const MANILA = 'Asia/Manila';
const TEST_ROOM = 'uid_test-room';
const OTHER_ROOM = 'uid_other-room';
const memory = () => { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) }; };
let seq = 0;
const seqIds = () => `id-${++seq}`;

// ── minimal fake room ref supporting update()/on()/off(), same style as the
// other sync test suites (operational-plan-sync.test.js / personal-day-
// boundary-sync.test.js), extended with update() since this bridge merges
// fields rather than replacing a whole path.
function fakeRoomRef(initial = {}) {
  const root = { value: initial };
  const listeners = new Map();
  function get(path) {
    return path.split('/').filter(Boolean).reduce((acc, seg) => (acc && typeof acc === 'object' ? acc[seg] : undefined), root.value);
  }
  function setAt(path, value) {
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
      update(patch) {
        const current = get(path) || {};
        setAt(path, { ...current, ...patch });
        return Promise.resolve();
      },
    };
  }
  return makeRef('');
}

function repoFor(room) {
  return createPlanByDeadlineRepository({ storage: memory(), idGenerator: seqIds, getOwner: () => room });
}

// ── deadline push ──────────────────────────────────────────────────────────

test('pushAllDeadlines is a no-op when there is nothing locally to push', async () => {
  const roomRef = fakeRoomRef();
  const repository = repoFor(TEST_ROOM);
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  const result = await bridge.pushAllDeadlines();
  assert.equal(result.outcome, 'skipped');
});

test('pushAllDeadlines writes each local revision as its own child key', async () => {
  const roomRef = fakeRoomRef();
  const repository = repoFor(TEST_ROOM);
  repository.proposeDeadline({ deadlineTime: '08:00', timezone: MANILA }, Date.parse('2026-01-01T00:00:00Z'));
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  const result = await bridge.pushAllDeadlines();
  assert.equal(result.outcome, 'committed');
  const remote = roomRef.child(PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH).val();
  const [localRevision] = repository.readDeadlines();
  assert.deepEqual(remote[localRevision.id], localRevision);
});

test('pushAllDeadlines refuses with owner-mismatch when the joined room is not the cache owner', async () => {
  const roomRef = fakeRoomRef();
  const repository = repoFor(TEST_ROOM);
  repository.proposeDeadline({ deadlineTime: '08:00', timezone: MANILA }, Date.parse('2026-01-01T00:00:00Z'));
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => OTHER_ROOM });
  const result = await bridge.pushAllDeadlines();
  assert.equal(result.outcome, 'owner-mismatch');
  assert.equal(roomRef.child(PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH).val(), null);
});

// ── deadline pull / attach ──────────────────────────────────────────────────

test('attachDeadlines merges an inbound remote snapshot into the room-owning cache', () => {
  const remoteRevision = { id: 'remote-1', deadlineTime: '08:00', timezone: MANILA, effectiveFromInstant: 1000 };
  const roomRef = fakeRoomRef({ [PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH]: { 'remote-1': remoteRevision } });
  const repository = repoFor(TEST_ROOM);
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  bridge.attachDeadlines();
  assert.deepEqual(repository.readDeadlines(), [remoteRevision]);
});

test('a snapshot from a room that is no longer joined/owning is never merged', () => {
  const remoteRevision = { id: 'remote-1', deadlineTime: '08:00', timezone: MANILA, effectiveFromInstant: 1000 };
  const roomRef = fakeRoomRef({ [PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH]: { 'remote-1': remoteRevision } });
  const repository = repoFor(TEST_ROOM);
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => OTHER_ROOM }); // never owns TEST_ROOM's cache
  bridge.attachDeadlines();
  assert.deepEqual(repository.readDeadlines(), []);
});

test('attachDeadlines for a different room drops the previous room\'s listener first (account switch)', () => {
  let currentRoom = TEST_ROOM;
  const roomRefA = fakeRoomRef();
  const roomRefB = fakeRoomRef({ [PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH]: { 'remote-1': { id: 'remote-1', deadlineTime: '09:00', timezone: MANILA, effectiveFromInstant: 2000 } } });
  const repository = createPlanByDeadlineRepository({ storage: memory(), idGenerator: seqIds, getOwner: () => currentRoom });
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => (currentRoom === TEST_ROOM ? roomRefA : roomRefB), getRoomId: () => currentRoom });
  bridge.attachDeadlines();
  currentRoom = OTHER_ROOM;
  bridge.attachDeadlines();
  assert.deepEqual(repository.readDeadlines(), [{ id: 'remote-1', deadlineTime: '09:00', timezone: MANILA, effectiveFromInstant: 2000 }]);
});

// ── the server's time, for a deadline that is saved (TASK-114) ──────────────

test('serverTimeNow: known only after this connection said it, and right when this device\'s clock is put back afterwards', () => {
  const clock = { wall: 5_000_000, steady: 100 };
  const callbacks = new Set();
  const info = { on: (_event, fn) => callbacks.add(fn), off: (_event, fn) => { if (!fn) throw new Error('would also stop storage.js'); callbacks.delete(fn); } };
  const roomRef = Object.assign(fakeRoomRef(), { root: { child: path => { assert.equal(path, '.info/serverTimeOffset'); return info; } } });
  const bridge = createPlanByDeadlineSyncBridge({ repository: repoFor(TEST_ROOM), getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM, now: () => clock.wall, steadyNow: () => clock.steady });
  const say = value => callbacks.forEach(fn => fn({ val: () => value }));
  assert.equal(bridge.serverTimeNow(), null);
  bridge.attachAll(); bridge.attachAll();
  assert.equal(callbacks.size, 1);
  say(null);
  assert.equal(bridge.serverTimeNow(), null, 'connected, but nothing heard yet');
  say(1000);
  clock.wall += 60_000; clock.steady += 60_000;
  assert.equal(bridge.serverTimeNow(), 5_061_000);
  clock.wall -= 10 * 86_400_000; // put back by hand
  assert.equal(bridge.serverTimeNow(), 5_061_000);
  bridge.detachAll(); assert.equal(callbacks.size, 0);
  bridge.attachAll(); say(1000); // the same answer again, not a new one
  assert.equal(bridge.serverTimeNow(), 5_061_000);
  say(1000 + 10 * 86_400_000); // a new connection
  assert.equal(bridge.serverTimeNow(), 5_061_000);
  clock.wall += 8 * 3_600_000; // the device slept: its steady clock stood still
  assert.equal(bridge.serverTimeNow(), 5_061_000 + 8 * 3_600_000);
});

// ── off-day push/pull ────────────────────────────────────────────────────

test('pushAllOffDays writes each local off-day record keyed by dateKey', async () => {
  const roomRef = fakeRoomRef();
  const repository = repoFor(TEST_ROOM);
  repository.declareOffDay('2026-09-27', 1000);
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  const result = await bridge.pushAllOffDays();
  assert.equal(result.outcome, 'committed');
  const remote = roomRef.child(INTENTIONAL_OFF_DAYS_REMOTE_PATH).val();
  assert.deepEqual(remote['2026-09-27'], repository.readOffDay('2026-09-27'));
});

test('attachOffDays merges an inbound remote off-day snapshot (earliest declaredAtMs wins, revoke sticks)', () => {
  const roomRef = fakeRoomRef({ [INTENTIONAL_OFF_DAYS_REMOTE_PATH]: { '2026-09-27': { dateKey: '2026-09-27', declaredAtMs: 500, revokedAtMs: null } } });
  const repository = repoFor(TEST_ROOM);
  repository.declareOffDay('2026-09-27', 1000); // local declared later
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  bridge.attachOffDays();
  assert.equal(repository.readOffDay('2026-09-27').declaredAtMs, 500); // remote's earlier timestamp wins
});

test('pushAllOffDays refuses with owner-mismatch when the joined room is not the cache owner', async () => {
  const roomRef = fakeRoomRef();
  const repository = repoFor(TEST_ROOM);
  repository.declareOffDay('2026-09-27', 1000);
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => OTHER_ROOM });
  const result = await bridge.pushAllOffDays();
  assert.equal(result.outcome, 'owner-mismatch');
});

// ── detach ──────────────────────────────────────────────────────────────

test('detachAll stops both listeners from applying further remote changes', () => {
  const roomRef = fakeRoomRef();
  const repository = repoFor(TEST_ROOM);
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => roomRef, getRoomId: () => TEST_ROOM });
  bridge.attachAll();
  bridge.detachAll();
  roomRef.child(PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH).update({ 'remote-1': { id: 'remote-1', deadlineTime: '08:00', effectiveFromInstant: 1000 } });
  assert.deepEqual(repository.readDeadlines(), []); // detached — never merged
});

test('TASK-107: the deadline history counts as read only when both collections answered for THIS room, also when they are empty', () => {
  let room = TEST_ROOM, loaded = 0;
  const held = new Map(), ref = path => ({ child: seg => ref(`${path}/${seg}`), update: () => Promise.resolve(), on: (_event, fn) => held.set(path, fn), off: () => {} });
  const repository = createPlanByDeadlineRepository({ storage: memory(), idGenerator: seqIds, getOwner: () => room });
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => ref(room), getRoomId: () => room, onHistoryLoaded: () => loaded++ });
  const answer = (of, path) => held.get(`${of}/${path}`)({ val: () => null });
  bridge.attachAll();
  assert.equal(bridge.historyLoaded(), false);
  answer(TEST_ROOM, PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH);
  assert.equal(bridge.historyLoaded(), false, 'the off-days are still missing');
  answer(TEST_ROOM, INTENTIONAL_OFF_DAYS_REMOTE_PATH);
  assert.equal(bridge.historyLoaded(), true);
  answer(TEST_ROOM, INTENTIONAL_OFF_DAYS_REMOTE_PATH);
  assert.equal(loaded, 1, 'told once');
  room = OTHER_ROOM;
  assert.equal(bridge.historyLoaded(), false, 'another account starts again');
  bridge.attachAll();
  answer(TEST_ROOM, PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH); answer(TEST_ROOM, INTENTIONAL_OFF_DAYS_REMOTE_PATH);
  assert.equal(bridge.historyLoaded(), false, 'late answers for the first account say nothing about this one');
  answer(OTHER_ROOM, PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH); answer(OTHER_ROOM, INTENTIONAL_OFF_DAYS_REMOTE_PATH);
  assert.equal(bridge.historyLoaded(), true);
  bridge.detachAll();
  assert.equal(bridge.historyLoaded(), false);
});

const fullable = storage => { const disk = { full: false }; return Object.assign(disk, { storage: { ...storage, setItem: (key, value) => { if (disk.full) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); storage.setItem(key, value); } } }); };
test('TASK-107: a deadline or off-day that cannot be kept (storage full) is not an answer, until it can be kept', () => {
  const disk = fullable(memory()), held = new Map(), ref = path => ({ child: seg => ref(`${path}/${seg}`), update: () => Promise.resolve(), on: (_event, fn) => held.set(path, fn), off: () => {} });
  const repository = createPlanByDeadlineRepository({ storage: disk.storage, idGenerator: seqIds, getOwner: () => TEST_ROOM });
  const bridge = createPlanByDeadlineSyncBridge({ repository, getRoomRef: () => ref(TEST_ROOM), getRoomId: () => TEST_ROOM });
  const answer = (path, value) => held.get(`${TEST_ROOM}/${path}`)({ val: () => value });
  const deadline = id => ({ [id]: { id, deadlineTime: '20:00', timezone: MANILA, effectiveFromInstant: 1000 + id.length, createdAtMs: 1000 } });
  const offDay = { '2026-09-20': { dateKey: '2026-09-20', declaredAtMs: 1000, revokedAtMs: null } };
  bridge.attachAll();
  answer(PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH, null); answer(INTENTIONAL_OFF_DAYS_REMOTE_PATH, null);
  assert.equal(bridge.historyLoaded(), true);
  for (const [path, value] of [[PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH, deadline('one')], [INTENTIONAL_OFF_DAYS_REMOTE_PATH, offDay]]) {
    disk.full = true;
    assert.throws(() => answer(path, value), /full/);
    assert.equal(bridge.historyLoaded(), false, path);
    disk.full = false;
    answer(path, value);
    assert.equal(bridge.historyLoaded(), true, path);
  }
});
