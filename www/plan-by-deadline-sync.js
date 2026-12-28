// plan-by-deadline-sync.js
//
// Durable cross-device copy of the Plan-by-deadline revision history and the
// Intentional Off-Day records, on top of the local-only
// plan-by-deadline-repository.js. Mirrors operational-plan-sync.js's shape
// (per-child `update()` writes + a collection-level `on('value')` listener,
// merged locally via the repository's own deterministic merge functions) —
// not personal-day-boundary-sync.js's whole-collection Firebase `.transaction()`,
// because that machinery exists specifically to close a race between two
// devices independently proposing a revision with the SAME effective instant
// under DIFFERENT ids, observed as a real historical bug for that subsystem.
// A deadline/off-day change is a rare, single-user action; each device writes
// its own randomly-generated id/dateKey as its own child key, so two devices
// can never contend for the same Firebase write, and the repository's merge
// functions (already deterministic and order-independent — see
// plan-by-deadline-model.test.js / plan-by-deadline-repository.test.js) give
// the same converged outcome without needing a stricter transaction boundary.
//
// Remote paths (both room-scoped children, already covered by the existing
// wide-open `rooms/$roomId` rule in firebase.rules.json — no rules change):
//   rooms/<roomCode>/planByDeadlineRevisions/<revisionId>
//   rooms/<roomCode>/intentionalOffDays/<dateKey>
// (dateKey is already Firebase-key-safe: YYYY-MM-DD contains no illegal chars.)
//
// ── account scope ────────────────────────────────────────────────────────
// Same discipline as operational-plan-sync.js / personal-day-boundary-sync.js:
//   - PUSH refuses ('owner-mismatch', zero writes) unless the joined room
//     equals the repository's active cache owner.
//   - PULL/listener snapshots are merged only while that room is still joined
//     and its cache is still active; a late callback from a superseded room
//     is dropped.
//   - Attaching while listeners from a different room exist (a direct account
//     switch) drops them all first.

import { createPlanByDeadlineRepository } from './plan-by-deadline-repository.js';
import { appRoomOwner } from './personal-day-boundary-repository.js';

export const PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH = 'planByDeadlineRevisions';
export const INTENTIONAL_OFF_DAYS_REMOTE_PATH = 'intentionalOffDays';

export function createPlanByDeadlineSyncBridge(deps = {}) {
  const repository = deps.repository || createPlanByDeadlineRepository();
  const getRoomRef = typeof deps.getRoomRef === 'function' ? deps.getRoomRef : () => null;
  const getRoomId = typeof deps.getRoomId === 'function' ? deps.getRoomId : () => null;
  const onRemoteChange = typeof deps.onRemoteChange === 'function' ? deps.onRemoteChange : () => {};
  const onHistoryLoaded = typeof deps.onHistoryLoaded === 'function' ? deps.onHistoryLoaded : () => {};

  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const steadyNow = typeof deps.steadyNow === 'function' ? deps.steadyNow : () => performance.now(); // nobody can put this one back

  let deadlineListener = null; // { ref, roomId, token }
  let offDayListener = null;
  let listenerToken = 0;
  // Which collections have answered for the bound room (TASK-107). An empty answer is an answer.
  const answered = { deadlines: null, offDays: null };

  function activeRoomId() {
    const roomId = getRoomId();
    return typeof roomId === 'string' && roomId ? roomId : null;
  }

  function cacheOwner() {
    return typeof repository.ownerRoomId === 'function' ? repository.ownerRoomId() : null;
  }

  function roomOwnsCache(roomId) {
    return !!roomId && roomId === activeRoomId() && cacheOwner() === roomId;
  }

  function collectionRefFor(roomRef, path) {
    try {
      const ref = roomRef.child(path);
      return typeof ref.update === 'function' ? ref : null;
    } catch {
      return null;
    }
  }

  function noteAnswer(collection, roomId) {
    if (answered[collection] === roomId) return;
    answered[collection] = roomId;
    if (historyLoaded()) onHistoryLoaded();
  }

  /** An answer that could not be saved here (storage full) does not count as one. The next answer holds everything again. */
  function keep(collection, merge) {
    try { return merge(); } catch (error) { answered[collection] = null; throw error; }
  }

  /** True once the joined room's deadlines AND off-days have both arrived. */
  function historyLoaded() {
    const roomId = activeRoomId();
    return roomOwnsCache(roomId) && answered.deadlines === roomId && answered.offDays === roomId;
  }

  // ── deadline revisions ──────────────────────────────────────────────────

  /** Pushes every locally known deadline revision, each as its own child key
   *  (an id never collides across devices — crypto.randomUUID), so concurrent
   *  pushes from different devices never contend for the same Firebase write.
   *  @returns {Promise<{committed:boolean, outcome:string}>} */
  function pushAllDeadlines() {
    const roomRef = getRoomRef();
    const roomId = activeRoomId();
    if (!roomRef) return Promise.resolve({ committed: false, outcome: 'skipped' });
    if (!roomOwnsCache(roomId)) return Promise.resolve({ committed: false, outcome: 'owner-mismatch' });
    const local = repository.listAllDeadlinesRaw();
    if (!local.length) return Promise.resolve({ committed: false, outcome: 'skipped' });
    const ref = collectionRefFor(roomRef, PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH);
    if (!ref) return Promise.resolve({ committed: false, outcome: 'transport-failure' });
    const updates = {};
    local.forEach(rev => { updates[rev.id] = rev; });
    return Promise.resolve(ref.update(updates))
      .then(() => ({ committed: true, outcome: 'committed' }))
      .catch(() => ({ committed: false, outcome: 'transport-failure' }));
  }

  /** Merges one inbound whole-collection snapshot for deadline revisions. Applied
   *  only while `roomId` is still the joined, cache-owning room. */
  function handleRemoteDeadlineSnapshot(val, roomId = activeRoomId()) {
    if (!roomOwnsCache(roomId)) return false;
    if (!val || typeof val !== 'object') return true;
    const result = keep('deadlines', () => repository.mergeRemoteDeadlines(val));
    if (result.changed) onRemoteChange('deadlines', result);
    return true;
  }

  function attachDeadlines() {
    const roomRef = getRoomRef();
    const roomId = activeRoomId();
    if (!roomRef || !roomId) return;
    if (deadlineListener && deadlineListener.roomId !== roomId) detachDeadlines();
    if (deadlineListener) return;
    const ref = collectionRefFor(roomRef, PLAN_BY_DEADLINE_REVISIONS_REMOTE_PATH);
    if (!ref || typeof ref.on !== 'function') return;
    const token = ++listenerToken;
    deadlineListener = { ref, roomId, token };
    ref.on('value', snap => {
      if (deadlineListener?.token !== token) return; // detached or superseded
      if (handleRemoteDeadlineSnapshot(typeof snap.val === 'function' ? snap.val() : null, roomId)) noteAnswer('deadlines', roomId);
    });
  }

  function detachDeadlines() {
    if (deadlineListener) deadlineListener.ref.off();
    deadlineListener = null;
    answered.deadlines = null;
  }

  // ── intentional off-days ─────────────────────────────────────────────────

  /** @returns {Promise<{committed:boolean, outcome:string}>} */
  function pushAllOffDays() {
    const roomRef = getRoomRef();
    const roomId = activeRoomId();
    if (!roomRef) return Promise.resolve({ committed: false, outcome: 'skipped' });
    if (!roomOwnsCache(roomId)) return Promise.resolve({ committed: false, outcome: 'owner-mismatch' });
    const local = repository.listAllOffDaysRaw();
    if (!local.length) return Promise.resolve({ committed: false, outcome: 'skipped' });
    const ref = collectionRefFor(roomRef, INTENTIONAL_OFF_DAYS_REMOTE_PATH);
    if (!ref) return Promise.resolve({ committed: false, outcome: 'transport-failure' });
    const updates = {};
    local.forEach(rec => { updates[rec.dateKey] = rec; });
    return Promise.resolve(ref.update(updates))
      .then(() => ({ committed: true, outcome: 'committed' }))
      .catch(() => ({ committed: false, outcome: 'transport-failure' }));
  }

  function handleRemoteOffDaySnapshot(val, roomId = activeRoomId()) {
    if (!roomOwnsCache(roomId)) return false;
    if (!val || typeof val !== 'object') return true;
    const result = keep('offDays', () => repository.mergeRemoteOffDays(val));
    if (result.changed) onRemoteChange('offDays', result);
    return true;
  }

  function attachOffDays() {
    const roomRef = getRoomRef();
    const roomId = activeRoomId();
    if (!roomRef || !roomId) return;
    if (offDayListener && offDayListener.roomId !== roomId) detachOffDays();
    if (offDayListener) return;
    const ref = collectionRefFor(roomRef, INTENTIONAL_OFF_DAYS_REMOTE_PATH);
    if (!ref || typeof ref.on !== 'function') return;
    const token = ++listenerToken;
    offDayListener = { ref, roomId, token };
    ref.on('value', snap => {
      if (offDayListener?.token !== token) return;
      if (handleRemoteOffDaySnapshot(typeof snap.val === 'function' ? snap.val() : null, roomId)) noteAnswer('offDays', roomId);
    });
  }

  function detachOffDays() {
    if (offDayListener) offDayListener.ref.off();
    offDayListener = null;
    answered.offDays = null;
  }

  // ── the server's time ───────────────────────────────────────────────────
  // storage.js keeps the last known difference across restarts. That is good enough for most things, but it is wrong once the
  // clock was changed since. A deadline may start in the past of the others only when the time is certain (TASK-114).

  let timeListener = null; // { ref, hear }
  let heardTime = null;    // { offset, server, wall, steady }

  function attachServerTime() {
    if (timeListener) return;
    let ref;
    try { ref = getRoomRef()?.root?.child('.info/serverTimeOffset'); } catch { return; }
    if (typeof ref?.on !== 'function') return;
    const hear = snap => {
      const offset = snap.val();
      if (!Number.isFinite(offset) || offset === heardTime?.offset) return; // the same answer again says nothing about the clock since
      heardTime = { offset, server: now() + offset, wall: now(), steady: steadyNow() };
    };
    timeListener = { ref, hear };
    ref.on('value', hear);
  }

  function detachServerTime() {
    timeListener?.ref.off('value', timeListener.hear); // storage.js listens there too
    timeListener = null;
  }

  /** The server's time as heard since this page was opened, or null. Never behind the real time when the clock is put back;
   *  the steady clock may stand still while the device sleeps, therefore the larger of the two. */
  function serverTimeNow() {
    return heardTime && heardTime.server + Math.max(now() - heardTime.wall, steadyNow() - heardTime.steady);
  }

  function attachAll() { attachDeadlines(); attachOffDays(); attachServerTime(); }
  function detachAll() { detachDeadlines(); detachOffDays(); detachServerTime(); }

  return {
    pushAllDeadlines, handleRemoteDeadlineSnapshot, attachDeadlines, detachDeadlines,
    pushAllOffDays, handleRemoteOffDaySnapshot, attachOffDays, detachOffDays,
    attachAll, detachAll, historyLoaded, serverTimeNow, repository,
  };
}

// A ready-to-use singleton for the real app (index.html) only — constructing it
// touches localStorage (via the default repository), which does not exist under
// plain `node --test`. Same guard as operational-plan-sync.js.
if (typeof window !== 'undefined') {
  window.PlanByDeadlineSync = createPlanByDeadlineSyncBridge({
    getRoomRef: () => (typeof globalThis.getChronaSenseRoomRef === 'function' ? globalThis.getChronaSenseRoomRef() : null),
    getRoomId: appRoomOwner,
    onHistoryLoaded: () => globalThis.planningSourcesChanged?.(),
    onRemoteChange: () => {
      if (window.PlanAuthority) window.PlanAuthority.invalidate();
      if (typeof globalThis.refreshAuthoritativePlanSurfaces === 'function') globalThis.refreshAuthoritativePlanSurfaces();
    },
  });

  // storage.js joins the account room from onAuthStateChanged and attaches this bridge then — but only
  // `if (globalThis.PlanByDeadlineSync)`. This module graph is deferred, so on a device where auth
  // resolves first that call finds nothing and is never repeated: the device would never subscribe to
  // the account's deadline history. If the room is ALREADY joined, attach and drain now; both calls are
  // idempotent, so the other ordering (module first, room second) is unaffected.
  if (typeof globalThis.getChronaSenseRoomRef === 'function' && globalThis.getChronaSenseRoomRef()) {
    window.PlanByDeadlineSync.attachAll();
    window.PlanByDeadlineSync.pushAllDeadlines();
    window.PlanByDeadlineSync.pushAllOffDays();
  }
}
