import test from 'node:test';
import assert from 'node:assert/strict';
import { createCalendarPlanSyncBridge, CALENDAR_AUTHORITY_REMOTE_PATH, CALENDAR_PLANS_REMOTE_PATH } from './calendar-plan-sync.js';
import { createCalendarPlanRepository } from './calendar-plan-repository.js';
import { buildActivationFact, calendarPlanId } from './calendar-plan-model.js';
import { fakeDatabase, memoryStorage } from './calendar-plan-test-support.js';
import { STORES, fencedItem } from './fence-rules-fixtures.js';

const MANILA = 'Asia/Manila';
const SUNDAY = '2026-09-27';
const PLAN_ID = calendarPlanId(SUNDAY);
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+08:00`);

/** One device: its own storage, its own repository, the shared database. */
function device(db, { room = 'uid_A', tz = MANILA, deviceId = 'dev', onRemoteChange = () => {} } = {}) {
  const state = { room };
  const storage = memoryStorage();
  let n = 0;
  const repository = createCalendarPlanRepository({ storage, getOwner: () => state.room, getTimezone: () => tz, idGenerator: () => `${deviceId}-fact-${++n}` });
  const bridge = createCalendarPlanSyncBridge({
    repository,
    getRoomRef: () => (state.room ? db.ref(`rooms/${state.room}`) : null),
    getRoomId: () => state.room,
    onRemoteChange,
  });
  return { state, storage, repository, bridge };
}

function trackedRoomRef(db, roomId, writes) {
  const base = db.ref(`rooms/${roomId}`);
  return {
    child(name) {
      const collection = base.child(name);
      if (name !== CALENDAR_AUTHORITY_REMOTE_PATH) return collection;
      return {
        ...collection,
        update(value) { writes.push({ kind: 'bulk-update', value }); return collection.update(value); },
        child(id) {
          const child = collection.child(id);
          return {
            ...child,
            transaction(updateFn, ...rest) {
              writes.push({ kind: 'child-transaction', id });
              return child.transaction(updateFn, ...rest);
            },
          };
        },
      };
    },
  };
}

const item = (id, extra = {}) => ({ id, task: id, when: '', done: false, updatedAt: 1, updatedBy: 'dev', ...extra });

test('pushPlan commits through a transaction and two devices\' concurrent edits converge by per-item merge', async () => {
  const db = fakeDatabase();
  const a = device(db, { deviceId: 'a' });
  const b = device(db, { deviceId: 'b' });
  a.repository.write(SUNDAY, [item('one', { updatedAt: 10, activity: 'learn', learningSessionId: 's' })], { updatedBy: 'a', now: 10 });
  b.repository.write(SUNDAY, [item('two', { updatedAt: 11 })], { updatedBy: 'b', now: 11 });
  assert.equal((await a.bridge.pushPlan(PLAN_ID)).outcome, 'committed');
  assert.equal((await b.bridge.pushPlan(PLAN_ID)).outcome, 'committed');
  const remote = db.getAt(`rooms/uid_A/${CALENDAR_PLANS_REMOTE_PATH}/${PLAN_ID}`);
  assert.deepEqual(remote.items.map(i => i.id), ['one', 'two'], 'neither device overwrote the other');
  assert.deepEqual(b.repository.read(SUNDAY).items.map(i => i.id), ['one', 'two'], 'the committed value was merged back locally');
  assert.equal(b.repository.read(SUNDAY).items[0].activity, 'learn');
  assert.equal(b.repository.read(SUNDAY).items[0].learningSessionId, 's');
});

test('a push is refused with ZERO writes when the joined room is not the cache owner', async () => {
  const db = fakeDatabase();
  const a = device(db);
  a.repository.write(SUNDAY, [item('one')], { updatedBy: 'a', now: 1 });
  // The repository still serves uid_A's cache, but the app has already joined B.
  const bridge = createCalendarPlanSyncBridge({ repository: a.repository, getRoomRef: () => db.ref('rooms/uid_B'), getRoomId: () => 'uid_B' });
  a.state.room = 'uid_A';
  const result = await bridge.pushPlan(PLAN_ID);
  assert.equal(result.outcome, 'owner-mismatch');
  assert.deepEqual(db.tree, {}, 'nothing was written anywhere');
});

test('an account switch DURING a transaction retry aborts with zero writes and merges nothing back', async () => {
  const db = fakeDatabase();
  const a = device(db);
  a.repository.write(SUNDAY, [item('one')], { updatedBy: 'a', now: 1 });
  const realRef = db.ref(`rooms/uid_A`);
  const bridge = createCalendarPlanSyncBridge({
    repository: a.repository,
    getRoomId: () => a.state.room,
    getRoomRef: () => ({
      child: name => ({
        child: id => ({
          transaction: (fn, ...rest) => {
            a.state.room = 'uid_B'; // the switch lands before Firebase (re)runs the update function
            return realRef.child(name).child(id).transaction(fn, ...rest);
          },
        }),
      }),
    }),
  });
  const result = await bridge.pushPlan(PLAN_ID);
  assert.equal(result.outcome, 'owner-mismatch');
  assert.deepEqual(db.tree, {});
});

test('a late callback from a superseded or old-room listener is inert', () => {
  const db = fakeDatabase();
  const seen = [];
  const a = device(db, { onRemoteChange: (...args) => seen.push(args) });
  a.bridge.attachPlan(PLAN_ID);
  // A remote write from another device reaches A's listener: merged and announced.
  db.setAt(`rooms/uid_A/${CALENDAR_PLANS_REMOTE_PATH}/${PLAN_ID}`, { items: [item('remote', { updatedAt: 5 })], updatedAt: 5 });
  db.fire();
  assert.equal(a.repository.read(SUNDAY).items[0].id, 'remote');
  assert.equal(seen.length, 1);

  // The account switches to B without a sign-out in between; A's old listener then fires late.
  a.state.room = 'uid_B';
  db.setAt(`rooms/uid_A/${CALENDAR_PLANS_REMOTE_PATH}/${PLAN_ID}`, { items: [item('leak', { updatedAt: 9 })], updatedAt: 9 });
  db.fire();
  assert.equal(seen.length, 1, 'nothing announced for the old room');
  assert.equal(a.repository.read(SUNDAY), null, 'and nothing merged into B\'s cache');
  assert.equal(a.bridge.handleRemotePlanSnapshot(PLAN_ID, { items: [item('direct')], updatedAt: 1 }, 'uid_A'), false);
});

test('attaching for another room drops every listener bound to the previous one (direct A -> B switch)', () => {
  const db = fakeDatabase();
  const a = device(db);
  a.bridge.attachPlan(PLAN_ID);
  a.bridge.attachPlan(calendarPlanId('2026-09-28'));
  a.bridge.attachAuthority();
  // Each attached plan has TWO listeners: its record and its stable fence child (Brain Dump promotion fence).
  assert.equal(db.listenerCount(), 5);
  a.state.room = 'uid_B';
  a.bridge.attachPlan(PLAN_ID);
  assert.equal(db.listenerCount(), 2, 'only the B-bound plan record + fence listeners remain; the old plan + fence + authority listeners are gone');
  a.bridge.attachAuthority();
  assert.equal(db.listenerCount(), 3);
});

test('sign-out: detachAll removes every listener, and a stale hydrate/push does nothing', async () => {
  const db = fakeDatabase();
  const a = device(db);
  a.repository.write(SUNDAY, [item('one')], { updatedBy: 'a', now: 1 });
  a.bridge.attachPlan(PLAN_ID);
  a.bridge.attachAuthority();
  a.bridge.detachAll();
  assert.equal(db.listenerCount(), 0);
  a.state.room = null; // signed out
  assert.equal((await a.bridge.pushPlan(PLAN_ID)).outcome, 'skipped');
  assert.equal(await a.bridge.hydrateAll(), false);
  assert.equal(a.bridge.handleRemotePlanSnapshot(PLAN_ID, { items: [item('late')] }, 'uid_A'), false);
  assert.deepEqual(db.tree, {});
});

test('hydrateAll fills the joined room\'s own cache once per binding and never another room\'s', async () => {
  const db = fakeDatabase();
  db.setAt(`rooms/uid_A/${CALENDAR_PLANS_REMOTE_PATH}/${PLAN_ID}`, { items: [item('from-cloud', { updatedAt: 3 })], updatedAt: 3 });
  db.setAt(`rooms/uid_A/${CALENDAR_PLANS_REMOTE_PATH}/not-a-plan-id`, { items: [item('junk')] });
  const a = device(db);
  assert.equal(await a.bridge.hydrateAll(), true);
  assert.deepEqual(a.repository.read(SUNDAY).items.map(i => i.id), ['from-cloud']);
  assert.equal(await a.bridge.hydrateAll(), false, 'a second call for the same binding is a no-op');
  a.state.room = 'uid_B';
  assert.equal(await a.bridge.hydrateAll(), true);
  assert.equal(a.repository.read(SUNDAY), null, 'B\'s cache did not receive A\'s cloud plan');
});

test('a hydrate that resolves AFTER the account switched merges nothing', async () => {
  const db = fakeDatabase();
  db.setAt(`rooms/uid_A/${CALENDAR_PLANS_REMOTE_PATH}/${PLAN_ID}`, { items: [item('from-cloud')], updatedAt: 3 });
  const a = device(db);
  const pending = a.bridge.hydrateAll();
  a.state.room = 'uid_B';
  await pending;
  assert.equal(a.repository.read(SUNDAY), null);
});

// ── authority ───────────────────────────────────────────────────────────────

test('activation facts are pushed one immutable child per missing fact after hydration', async () => {
  const db = fakeDatabase();
  const writes = [];
  const phone = device(db, { deviceId: 'phone' });
  phone.bridge = createCalendarPlanSyncBridge({
    repository: phone.repository,
    getRoomRef: () => trackedRoomRef(db, phone.state.room, writes),
    getRoomId: () => phone.state.room,
  });
  const mac = device(db, { deviceId: 'mac' });
  mac.bridge.attachAuthority();
  const { fact } = phone.repository.activate({ nowMs: at('2026-09-27', '11:00'), deviceId: 'phone' });
  assert.equal((await phone.bridge.pushActivations()).outcome, 'hydrating', 'unverified remote absence never authorizes a push');
  phone.bridge.attachAuthority();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal((await phone.bridge.pushActivations()).outcome, 'skipped', 'the hydrated listener already created the one missing fact');
  assert.deepEqual(Object.keys(db.getAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}`)), [fact.id]);
  assert.equal(writes.some(write => write.kind === 'bulk-update'), false, 'parent/bulk update is forbidden');
  assert.deepEqual(writes.filter(write => write.kind === 'child-transaction').map(write => write.id), [fact.id]);
  assert.equal(mac.repository.activation().id, fact.id, 'the Mac learned the cutover from the account');
});

test('immutable authority reconnect uses hydrated set difference and never rewrites an existing fact', async () => {
  const db = fakeDatabase();
  const r1 = buildActivationFact({ id: 'r1', nowMs: at('2026-09-27', '09:00'), timezone: MANILA, deviceId: 'one' });
  const r2 = buildActivationFact({ id: 'r2', nowMs: at('2026-09-27', '10:00'), timezone: MANILA, deviceId: 'two' });
  db.setAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}/r1`, r1);
  const writes = [];
  const local = device(db, { deviceId: 'local' });
  local.repository.mergeRemoteActivations({ r1, r2 });
  local.bridge = createCalendarPlanSyncBridge({
    repository: local.repository,
    getRoomRef: () => trackedRoomRef(db, local.state.room, writes),
    getRoomId: () => local.state.room,
  });
  local.bridge.attachAuthority();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(writes.filter(write => write.kind === 'child-transaction').map(write => write.id), ['r2'], 'R1 is never rewritten; only absent R2 is created');
  assert.deepEqual(db.getAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}`), { r1, r2 });

  writes.length = 0;
  local.bridge.detachAuthority();
  local.bridge.attachAuthority();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(writes, [], 'repeated disconnect/reconnect is idempotent with no permission-error loop');
});

test('an empty hydrated authority creates multiple missing facts independently', async () => {
  const db = fakeDatabase();
  const writes = [];
  const local = device(db);
  const r1 = buildActivationFact({ id: 'r1', nowMs: at('2026-09-27', '09:00'), timezone: MANILA, deviceId: 'one' });
  const r2 = buildActivationFact({ id: 'r2', nowMs: at('2026-09-27', '10:00'), timezone: MANILA, deviceId: 'two' });
  local.repository.mergeRemoteActivations({ r1, r2 });
  local.bridge = createCalendarPlanSyncBridge({
    repository: local.repository,
    getRoomRef: () => trackedRoomRef(db, local.state.room, writes),
    getRoomId: () => local.state.room,
  });
  local.bridge.attachAuthority();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(writes.filter(write => write.kind === 'child-transaction').map(write => write.id).sort(), ['r1', 'r2']);
  assert.deepEqual(Object.keys(db.getAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}`)).sort(), ['r1', 'r2']);
});

test('same-id contradictory immutable facts surface conflict and never overwrite either side', async () => {
  const db = fakeDatabase();
  const remote = buildActivationFact({ id: 'same', nowMs: at('2026-09-27', '09:00'), timezone: MANILA, deviceId: 'remote' });
  const localFact = buildActivationFact({ id: 'same', nowMs: at('2026-09-27', '10:00'), timezone: MANILA, deviceId: 'local' });
  db.setAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}/same`, remote);
  const writes = [];
  const local = device(db);
  local.repository.mergeRemoteActivations({ same: localFact });
  local.bridge = createCalendarPlanSyncBridge({
    repository: local.repository,
    getRoomRef: () => trackedRoomRef(db, local.state.room, writes),
    getRoomId: () => local.state.room,
  });
  local.bridge.attachAuthority();
  await new Promise(resolve => setTimeout(resolve, 0));
  const result = await local.bridge.pushActivations();
  assert.equal(result.outcome, 'conflict');
  assert.deepEqual(result.conflictIds, ['same']);
  assert.deepEqual(writes, [], 'contradiction performs zero writes');
  assert.deepEqual(db.getAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}/same`), remote, 'remote immutable fact is untouched');
  assert.deepEqual(local.repository.listAllActivationsRaw(), [localFact], 'local immutable fact is also retained for diagnosis');
});

test('authority hydration is explicit: empty snapshot proves legacy, detach/account switch returns to unknown', () => {
  const db = fakeDatabase();
  const a = device(db);
  assert.equal(a.bridge.authorityHydrationState(), 'unknown');
  a.bridge.attachAuthority();
  assert.equal(a.bridge.authorityHydrationState(), 'hydrated', 'the initial empty value snapshot is a trustworthy negative');
  a.bridge.handleRemoteActivationSnapshot({ broken: { id: 'broken' } });
  assert.equal(a.bridge.authorityHydrationState(), 'unknown', 'an invalid-only snapshot revokes the hydration proof and fails closed');
  a.bridge.handleRemoteActivationSnapshot(null);
  assert.equal(a.bridge.authorityHydrationState(), 'hydrated');
  a.state.room = 'uid_B';
  assert.equal(a.bridge.authorityHydrationState(), 'unknown', 'A readiness never leaks into B');
  a.bridge.attachAuthority();
  assert.equal(a.bridge.authorityHydrationState(), 'hydrated');
  a.bridge.detachAll();
  assert.equal(a.bridge.authorityHydrationState(), 'unknown');
});

test('two devices that activated independently converge on the EARLIEST fact, whatever the delivery order', async () => {
  const early = buildActivationFact({ id: 'ca1-early', nowMs: at('2026-09-27', '11:00'), timezone: MANILA, deviceId: 'phone' });
  const late = buildActivationFact({ id: 'ca1-late', nowMs: at('2026-09-28', '08:00'), timezone: MANILA, deviceId: 'mac' });
  for (const order of [[early, late], [late, early]]) {
    const db = fakeDatabase();
    const observer = device(db, { deviceId: 'observer' });
    observer.bridge.attachAuthority();
    for (const fact of order) db.setAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}/${fact.id}`, fact);
    db.fire();
    assert.equal(observer.repository.activation().id, 'ca1-early');
    assert.equal(observer.repository.listAllActivationsRaw().length, 2);
  }
});

test('an activation snapshot for a room that is no longer joined is dropped; pushes are refused', async () => {
  const db = fakeDatabase();
  const seen = [];
  const a = device(db, { onRemoteChange: (...args) => seen.push(args) });
  const fact = buildActivationFact({ id: 'ca1-x', nowMs: at('2026-09-27', '11:00'), timezone: MANILA, deviceId: 'x' });
  a.bridge.attachAuthority();
  const beforeLate = seen.length;
  a.state.room = 'uid_B';
  db.setAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}/${fact.id}`, fact);
  db.fire();
  assert.equal(a.repository.activation(), null);
  assert.equal(seen.length, beforeLate, 'the old-room callback announced nothing');
  a.repository.activate({ nowMs: at('2026-09-27', '11:00'), deviceId: 'b-dev' });
  a.state.room = 'uid_A'; // the cache owner (B's slot) no longer matches the joined room
  a.state.room = 'uid_B';
  const bridgeForWrongRoom = createCalendarPlanSyncBridge({ repository: a.repository, getRoomRef: () => db.ref('rooms/uid_A'), getRoomId: () => 'uid_A' });
  assert.equal((await bridgeForWrongRoom.pushActivations()).outcome, 'owner-mismatch');
  assert.equal(db.getAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}/${fact.id}`).id, fact.id, 'only the fixture write exists');
  assert.equal(Object.keys(db.getAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}`)).length, 1);
});

test('offline (no room ref) is not an error: nothing pushed, nothing lost locally', async () => {
  const storage = memoryStorage();
  const repository = createCalendarPlanRepository({ storage, getOwner: () => 'uid_A', getTimezone: () => MANILA, idGenerator: () => 'f1' });
  const bridge = createCalendarPlanSyncBridge({ repository, getRoomRef: () => null, getRoomId: () => 'uid_A' });
  repository.write(SUNDAY, [item('local')], { updatedBy: 'a', now: 1 });
  repository.activate({ nowMs: at('2026-09-27', '11:00'), deviceId: 'a' });
  assert.equal((await bridge.pushPlan(PLAN_ID)).outcome, 'skipped');
  assert.equal((await bridge.pushActivations()).outcome, 'skipped');
  assert.equal(repository.read(SUNDAY).items[0].id, 'local');
  assert.ok(repository.activation());
});

test('a preparation with NO routines (an empty array the database drops) survives the cloud round trip: the second device reads the plan as prepared', async () => {
  const db = fakeDatabase();
  const a = device(db, { deviceId: 'a' });
  const b = device(db, { deviceId: 'b' });
  const preparation = { schemaVersion: 1, targetDate: SUNDAY, timezone: MANILA, firstPreparedAt: at('2026-09-26', '20:00'), firstPreparedMode: 'normal', lastPreparedAt: at('2026-09-26', '20:00'), lastPreparedMode: 'normal', updatedBy: 'a', intentionalBlank: false, routineInstanceIds: [], oneOffItemIds: ['p1'] };
  a.repository.writeWithPreparation(SUNDAY, [item('p1')], preparation, { updatedBy: 'a', now: at('2026-09-26', '20:00') });
  assert.equal((await a.bridge.pushPlan(PLAN_ID)).outcome, 'committed');
  const stored = db.getAt(`rooms/uid_A/${CALENDAR_PLANS_REMOTE_PATH}/${PLAN_ID}`);
  assert.equal('routineInstanceIds' in stored.preparation, false, 'the fake really pruned it, like the real database');
  assert.equal(await b.bridge.hydrateAll(), true);
  const record = b.repository.read(SUNDAY);
  assert.deepEqual(record.preparation.routineInstanceIds, []);
  assert.deepEqual(record.items.map(i => i.id), ['p1']);
});

test('TASK-107: the plan history counts as read only when every record of THIS room is merged, also when there is none', async () => {
  let room = 'uid_A', loaded = [];
  const answers = [], ref = path => ({ child: seg => ref(`${path}/${seg}`), off: () => {}, on: () => {},
    once: () => new Promise((resolve, reject) => answers.push({ path, resolve: value => resolve({ val: () => value }), reject })) });
  const repository = createCalendarPlanRepository({ storage: memoryStorage(), getOwner: () => room });
  const bridge = createCalendarPlanSyncBridge({ repository, getRoomRef: () => ref(room), getRoomId: () => room, onHistoryLoaded: () => loaded.push(Object.keys(repository.listAllRaw()).length) });
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const first = bridge.hydrateAll();
  answers[0].resolve({ 'cal1:2026-09-26': { items: [item('a')], updatedAt: 1 }, [PLAN_ID]: { items: [item('b')], updatedAt: 1 } }); await settle();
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
  answers[2].resolve({ 'cal1:2026-09-26': { items: [item('a')], updatedAt: 1 }, [PLAN_ID]: { items: [item('b')], updatedAt: 1 } }); answers[3].resolve(null); await second;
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
  const disk = fullable(memoryStorage()), reads = [];
  let remote = { [PLAN_ID]: { items: [{ id: 'a', task: 'x', updatedAt: 1 }], updatedAt: 1 } };
  const ref = path => ({ child: seg => ref(`${path}/${seg}`), off: () => {}, on: () => {}, once: () => { reads.push(path); return Promise.resolve({ val: () => (/Plans$/.test(path) ? remote : null) }); } });
  const repository = createCalendarPlanRepository({ storage: disk.storage, getOwner: () => 'uid_A' });
  const bridge = createCalendarPlanSyncBridge({ repository, getRoomRef: () => ref('uid_A'), getRoomId: () => 'uid_A' });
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
  bridge.handleRemotePlanSnapshot(PLAN_ID, { items: remote[PLAN_ID].items, updatedAt: 1 }, 'uid_A');
  assert.equal(bridge.historyLoaded(), true, 'nothing new, so nothing had to be saved');
  assert.throws(() => bridge.handleRemotePlanSnapshot(PLAN_ID, { items: [{ id: 'b', task: 'y', updatedAt: 2 }], updatedAt: 2 }, 'uid_A'), /full/);
  assert.equal(bridge.historyLoaded(), false, 'a later change that cannot be kept');
});

test('TASK-107: activation facts that cannot be kept are reported, until they can be', () => {
  const disk = fullable(memoryStorage());
  const repository = createCalendarPlanRepository({ storage: disk.storage, getOwner: () => 'uid_A' });
  const bridge = createCalendarPlanSyncBridge({ repository, getRoomRef: () => null, getRoomId: () => 'uid_A' });
  const fact = { schemaVersion: 1, id: 'ca1-x', activatedAtMs: at('2026-09-20', '09:00'), timezone: MANILA, activationDate: '2026-09-20', deviceId: 'phone' };
  assert.equal(bridge.historyKept(), true);
  disk.full = true;
  assert.throws(() => bridge.handleRemoteActivationSnapshot({ [fact.id]: fact }), /full/);
  assert.equal(bridge.historyKept(), false);
  disk.full = false;
  bridge.handleRemoteActivationSnapshot({ [fact.id]: fact });
  assert.equal(bridge.historyKept(), true);
});

// ── TASK-115 C: one download is merged whole, then the app redraws once ─────────────────────────

const DAYS = Array.from({ length: 12 }, (_, i) => `2026-09-${String(i + 1).padStart(2, '0')}`);
const planIds = DAYS.map(day => calendarPlanId(day));
/** Twelve downloaded days, some with the odd shapes the database returns, plus a key that is not a plan. */
function twelveDays(db) {
  planIds.forEach((id, i) => db.setAt(`rooms/uid_A/${CALENDAR_PLANS_REMOTE_PATH}/${id}`, { items: [item(`t${i}`, { updatedAt: 10 + i }), item('shared', { updatedAt: 5 + i, done: i % 2 === 0 })], updatedAt: 10 + i, updatedBy: 'phone' }));
  db.setAt(`rooms/uid_A/${CALENDAR_PLANS_REMOTE_PATH}/not-a-plan`, { items: [item('junk')], updatedAt: 1 });
}
const bytes = d => [...d.storage.data.entries()].sort();

test('TASK-115: one download with many days redraws the app once, in the same turn, after every day is stored and every subscriber was told', async () => {
  const db = fakeDatabase(); twelveDays(db);
  const heard = [], redraws = []; let laterTurn = false, d;
  d = device(db, { onRemoteChange: (...args) => redraws.push({ kind: args[0], stored: Object.keys(d.repository.listAllRaw()).length, heard: heard.length, laterTurn }) });
  d.bridge.onRemote((kind, id, record) => { if (!heard.length) Promise.resolve().then(() => { laterTurn = true; }); heard.push([kind, id, record.items.length]); });
  assert.equal(await d.bridge.hydrateAll(), true);
  assert.deepEqual(redraws, [{ kind: 'plan', stored: 12, heard: 12, laterTurn: false }]);
  assert.deepEqual(heard, planIds.map(id => ['plan', id, 2]), 'internal subscribers hear every day, in the order of the download');
  assert.equal(d.bridge.historyLoaded(), true);
  // The same records one by one (the way of before) leave the same bytes in storage.
  const one = device(db);
  planIds.forEach(id => one.bridge.handleRemotePlanSnapshot(id, db.getAt(`rooms/uid_A/${CALENDAR_PLANS_REMOTE_PATH}/${id}`)));
  assert.deepEqual(bytes(d), bytes(one));
  // A download that changes nothing redraws nothing; one day that changes later redraws at once.
  d.bridge.detachAll(); await d.bridge.hydrateAll();
  assert.equal(redraws.length, 1);
  d.bridge.handleRemotePlanSnapshot(planIds[3], { items: [item('later', { updatedAt: 99 })], updatedAt: 99 });
  assert.equal(redraws.length, 2, 'before the call returns');
});

test('TASK-115: an unreadable day, a subscriber that throws and a redraw that throws never block the rest', async () => {
  const db = fakeDatabase(); twelveDays(db);
  let redraws = 0; const d = device(db, { onRemoteChange: () => { redraws++; throw new Error('redraw failed'); } });
  const merge = d.repository.mergeRemote; d.repository.mergeRemote = (id, value) => { if (id === planIds[4]) throw new Error('unreadable'); return merge(id, value); };
  d.bridge.onRemote(() => { throw new Error('subscriber failed'); });
  assert.equal(await d.bridge.hydrateAll(), true);
  assert.deepEqual(Object.keys(d.repository.listAllRaw()).sort(), planIds.filter((_, i) => i !== 4));
  assert.equal(redraws, 1);
  assert.equal(d.bridge.historyLoaded(), true, 'as before: one bad record does not hold the history back');
  assert.throws(() => d.bridge.handleRemotePlanSnapshot(planIds[0], { items: [item('later', { updatedAt: 99 })], updatedAt: 99 }), /redraw failed/);
  assert.equal(redraws, 2, 'a later change still redraws at once');
});

test('TASK-115: an account switch while the days are merged writes nothing to the other account', async () => {
  const db = fakeDatabase(); twelveDays(db);
  let redraws = 0; const d = device(db, { onRemoteChange: () => { redraws++; } });
  d.bridge.onRemote((kind, id) => { if (id === planIds[2]) d.state.room = 'uid_B'; });
  await d.bridge.hydrateAll();
  assert.deepEqual(d.repository.listAllRaw(), {}, 'nothing in the cache of B');
  assert.equal(d.bridge.historyLoaded(), false);
  assert.equal(redraws, 1);
  d.state.room = 'uid_A';
  assert.deepEqual(Object.keys(d.repository.listAllRaw()).sort(), planIds.slice(0, 3), 'A keeps the days merged before the switch');
});

test('TASK-115: a cutover heard while the days are merged is redrawn on its own, never swallowed', async () => {
  const db = fakeDatabase(); twelveDays(db);
  db.setAt(`rooms/uid_A/${CALENDAR_AUTHORITY_REMOTE_PATH}`, { 'ca1-x': { schemaVersion: 1, id: 'ca1-x', activatedAtMs: at('2026-09-01', '09:00'), timezone: MANILA, activationDate: '2026-09-01', deviceId: 'phone' } });
  const kinds = [], d = device(db, { onRemoteChange: kind => kinds.push(kind) });
  d.bridge.onRemote((kind, id) => { if (id === planIds[1]) d.bridge.attachAuthority(); });
  await d.bridge.hydrateAll();
  assert.deepEqual(kinds, ['activation', 'plan']);
});

test('TASK-115: the download of the Brain Dump items is one redraw too', async () => {
  const db = fakeDatabase(), kept = fencedItem(STORES.calendar);
  planIds.forEach(id => db.setAt(`rooms/uid_A/calendarPlanFences/${id}`, { [kept.id]: kept }));
  let redraws = 0; const d = device(db, { onRemoteChange: () => { redraws++; } });
  await d.bridge.hydrateAll();
  assert.equal(Object.values(d.repository.listAllRaw()).filter(plan => plan.items.length === 1).length, 12);
  assert.equal(redraws, 1);
});
