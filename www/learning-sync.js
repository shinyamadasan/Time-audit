// learning-sync.js — TASK-084 (DECISIONS #62). Keeps one account's Learning Plans and SOPs the same on every device.
//
// Remote: uid_<uid>/learning/{plans,sops,sessions}, each ONE versioned string (learning-sync-model.js),
//         outside rooms/uid_<uid> (#56). Only the signed-in owner's ordinary token may read or write it.
// Local:  the repositories stay the app's source of truth, unchanged in format. A checkpoint per account and collection
//         (`ta3-learning-sync-v1:<room>:<kind>`) holds the sync state this device last showed. Comparing the two tells a
//         local edit or delete from data another device added. It is also the one-time import marker.
//
// Order of writes, so an interruption at any point loses nothing:
//   - before an upload, local changes are recorded in the checkpoint (each with its own edit count);
//   - when a merged state arrives, the repository is written first and the checkpoint second. A crash in between makes
//     the next run record values the account already has, which is harmless. The other order could read as a delete.
// Local data is never removed except by a delete the user made on some device.
//
// This module never completes a step, never calls the Focus outcome code and never writes the Life Ledger: a step
// completed elsewhere arrives as data only.
import { LEARNING_SYNC_MAX_CHARS, LearningSyncStateError, decodeState, encodeState, isEmptyState, materialize, mergeStates, stampLocal, validateLocal } from './learning-sync-model.js';
import { createLearningSessionRepository } from './learning-session-repository.js';
import { normalizeLearningSession } from './learning-session-model.js';
import { sameOutcome } from './learning-outcome.js';
import { createLearningPlanRepository } from './learning-plan-repository.js';
import { createSopRepository } from './sop-repository.js';
import { appRoomOwner } from './personal-day-boundary-repository.js';

export const LEARNING_SYNC_KEY = 'ta3-learning-sync-v1';
export const LEARNING_SYNC_KINDS = Object.freeze(['plans', 'sops', 'sessions']);
export const learningSyncKeyForRoom = (roomId, kind) => `${LEARNING_SYNC_KEY}:${roomId}:${kind}`;

/** @param deps { storage, writerId, getRoomId, getRoomRef, plans, sops, sessions, onRemoteChange(kind), onConnected(), warn } */
export function createLearningSyncBridge(deps) {
  const { storage, writerId, getRoomId, getRoomRef } = deps;
  const repositories = { plans: deps.plans, sops: deps.sops, sessions: deps.sessions };
  const onRemoteChange = deps.onRemoteChange || (() => {});
  const warned = new Set();
  let session = null; // the joined account's binding: { room, refs: {kind: {ref, cb}}, busy: {}, again: {} }

  function warn(kind, error) {
    const line = `${kind}: ${error?.code || error?.name || 'error'} ${error?.message || error}`;
    if (warned.has(line)) return;
    warned.add(line);
    (deps.warn || console.warn)('[learning-sync]', line);
  }

  /** The account room, or null when signed out or in a legacy room that no account owns. */
  const accountRoom = () => { const room = getRoomId(); return typeof room === 'string' && /^uid_./.test(room) ? room : null; };
  const isCurrent = bound => bound === session && !!bound && bound.room === accountRoom();

  function readCheckpoint(room, kind) {
    try { return decodeState(kind, storage.getItem(learningSyncKeyForRoom(room, kind))); } catch (error) {
      // Written by a newer version: leave it alone. Unreadable: import again, which keeps every id and overrides nothing.
      if (error instanceof LearningSyncStateError && error.code === 'malformed') return null;
      throw error;
    }
  }
  function writeCheckpoint(room, kind, state) {
    const key = learningSyncKeyForRoom(room, kind), raw = encodeState(kind, state);
    if (storage.getItem(key) !== raw) storage.setItem(key, raw);
  }

  /** The checkpoint plus every local change since. A missing local slot says nothing: it is restored, not a delete. */
  function currentState(room, kind) {
    const base = readCheckpoint(room, kind), local = repositories[kind].readStored();
    return local === null ? base : stampLocal(kind, base, local, String(writerId()));
  }
  function recordLocal(room, kind) {
    const state = currentState(room, kind);
    if (!isEmptyState(state)) writeCheckpoint(room, kind, state);
    return state;
  }

  /** Merges a remote state into this device. Returns the merged state. */
  function applyRemote(room, kind, remote) {
    const merged = mergeStates(currentState(room, kind), remote);
    if (isEmptyState(merged)) return merged;
    const shown = validateLocal(kind, materialize(kind, merged));
    const changed = JSON.stringify(repositories[kind].readStored()) !== JSON.stringify(shown);
    if (changed) repositories[kind].replaceStored(shown);
    try { writeCheckpoint(room, kind, merged); } finally {
      if (changed) { try { onRemoteChange(kind); } catch (error) { warn(kind, error); } }
    }
    return merged;
  }

  const remoteRef = (room, kind) => {
    const roomRef = getRoomRef();
    if (!roomRef || (roomRef.key && roomRef.key !== room)) return null;
    const ref = roomRef.root?.child?.(`${room}/learning/${kind}`);
    return typeof ref?.transaction === 'function' ? ref : null;
  };

  /** Uploads what the account does not have yet. One transaction at a time per collection; edits made meanwhile are
   *  picked up inside the transaction or by one more run after it. Failures leave everything local for the next try. */
  async function push(kind) {
    const bound = session;
    if (!isCurrent(bound)) return false;
    if (bound.busy[kind]) { bound.again[kind] = true; return false; }
    const ref = remoteRef(bound.room, kind);
    if (!ref) return false;
    bound.busy[kind] = true;
    let failure = null;
    try {
      // The SDK may run this again on fresher data, or much later when a connection returns. It reads this device's
      // current state each time, and does nothing once the account has changed.
      const result = await ref.transaction(raw => {
        failure = null;
        if (!isCurrent(bound)) return undefined;
        try {
          const mine = recordLocal(bound.room, kind);
          if (isEmptyState(mine)) return undefined;
          const merged = mergeStates(mine, decodeState(kind, raw));
          validateLocal(kind, materialize(kind, merged)); // never build on content the app itself would refuse
          const next = encodeState(kind, merged);
          if (next.length > LEARNING_SYNC_MAX_CHARS) throw new LearningSyncStateError('too-large', 'Learning data is too large to sync');
          return next === raw ? undefined : next;
        } catch (error) { failure = error; return undefined; }
      }, undefined, false);
      if (failure) throw failure;
      if (result?.committed && isCurrent(bound)) applyRemote(bound.room, kind, decodeState(kind, result.snapshot.val()));
      return true;
    } catch (error) {
      warn(kind, error);
      return false;
    } finally {
      bound.busy[kind] = false;
      if (bound.again[kind]) { bound.again[kind] = false; push(kind); }
    }
  }

  /** Records a session's outcome once for the whole account (TASK-102): the outcome is written only if the account has none,
   *  checked by the same compare-and-set as every upload, so a second device or the Action API is never overwritten. It is
   *  not saved locally before that, because a plain local change could win the merge against the first outcome.
   *  While there is no connection the promise stays open; the caller must not start a second one for the same session.
   *  @returns {{status: 'recorded'|'exists'|'missing'|'unavailable'}}; throws when the database refused or failed. */
  async function recordOutcome(sessionId, outcome) {
    const bound = session, ref = isCurrent(bound) ? remoteRef(bound.room, 'sessions') : null;
    if (!ref) return { status: 'unavailable' };
    let status = 'recorded', failure = null;
    const result = await ref.transaction(raw => {
      status = 'recorded'; failure = null;
      if (!isCurrent(bound)) { status = 'unavailable'; return undefined; }
      try {
        const merged = mergeStates(recordLocal(bound.room, 'sessions'), decodeState('sessions', raw));
        const shown = isEmptyState(merged) ? [] : validateLocal('sessions', materialize('sessions', merged));
        const before = shown.find(item => item.id === sessionId);
        if (!before) { status = 'missing'; return undefined; }
        if (before.outcome) { status = sameOutcome(before.outcome, outcome) ? 'recorded' : 'exists'; return undefined; }
        const next = encodeState('sessions', stampLocal('sessions', merged,
          shown.map(item => (item === before ? normalizeLearningSession({ ...before, outcome }) : item)), String(writerId())));
        if (next.length > LEARNING_SYNC_MAX_CHARS) throw new LearningSyncStateError('too-large', 'Learning data is too large to sync');
        return next;
      } catch (error) { failure = error; return undefined; }
    }, undefined, false);
    if (failure) throw failure;
    if (!isCurrent(bound)) return { status: 'unavailable' };
    // Recorded for the account either way; if this device cannot store it now, the listener brings it again.
    if (result?.committed) { try { applyRemote(bound.room, 'sessions', decodeState('sessions', result.snapshot.val())); } catch (error) { warn('sessions', error); } }
    return { status };
  }

  function receive(bound, kind, raw) {
    if (!isCurrent(bound)) return;
    try {
      const merged = applyRemote(bound.room, kind, decodeState(kind, raw));
      if (!isEmptyState(merged) && encodeState(kind, merged) !== raw) push(kind);
    } catch (error) { warn(kind, error); }
  }

  function listen(bound, kind) {
    if (bound.refs[kind]) return;
    const ref = remoteRef(bound.room, kind);
    if (!ref) return;
    const cb = snapshot => receive(bound, kind, snapshot.val());
    bound.refs[kind] = { ref, cb };
    ref.on('value', cb, error => { delete bound.refs[kind]; warn(kind, error); }); // refused: retried on the next connection
  }

  /** Binds to the joined account. Safe to call again; a different account drops the previous binding first. */
  function attach() {
    const room = accountRoom();
    if (session && session.room !== room) detach();
    if (!room) return;
    session ||= { room, refs: {}, busy: {}, again: {} };
    LEARNING_SYNC_KINDS.forEach(kind => listen(session, kind));
  }

  function detach() {
    const bound = session;
    session = null; // every callback of the old binding is now stale
    for (const { ref, cb } of Object.values(bound?.refs || {})) { try { ref.off('value', cb); } catch { /* already gone */ } }
  }

  /** Reconnect hook: listens again where the server refused, and uploads anything still missing there. */
  function pushAllLocal() {
    attach();
    deps.onConnected?.();
    return Promise.all(LEARNING_SYNC_KINDS.map(push));
  }

  /** Called by a repository after the user saved something. Never throws into the save. */
  function notifyLocalChange(kind) {
    const room = accountRoom();
    if (!room) return;
    try { recordLocal(room, kind); } catch (error) { warn(kind, error); }
    push(kind);
  }

  return { attach, detach, pushAllLocal, notifyLocalChange, recordOutcome };
}

// The app's one instance. storage.js attaches it with the room, drains it on reconnect and detaches it on an account
// change. This module is deferred, so if the room was joined first it attaches itself now.
if (typeof window !== 'undefined') {
  const refresh = {
    plans: () => { globalThis.refreshLearningPlansFromSync?.(); globalThis.renderDailyRoutines?.(); globalThis.LearningUI?.refreshFromSync(); },
    sops: () => globalThis.SopUI?.refreshFromSync?.(),
    sessions: () => { globalThis.LearningUI?.refreshFromSync(); globalThis.LearningFinish?.refreshFromSync(); },
  };
  const announce = kind => {
    refresh[kind]();
    if (document.getElementById('view-life')?.classList.contains('active')) globalThis.renderLifeView?.();
  };
  const bridge = createLearningSyncBridge({
    storage: globalThis.localStorage,
    writerId: () => globalThis.localStorage.getItem('ta3-device-id') || 'device',
    getRoomId: appRoomOwner,
    getRoomRef: () => globalThis.getChronaSenseRoomRef?.() ?? null,
    sessions: createLearningSessionRepository(),
    plans: createLearningPlanRepository(),
    sops: createSopRepository(),
    onRemoteChange: announce,
    onConnected: () => globalThis.LearningFinish?.sendWaiting(), // TASK-102: a reflection saved while offline
  });
  window.LearningSync = bridge;
  // Another tab of this browser saved: show it here too, so this tab never edits (and then uploads) an old copy.
  window.addEventListener('storage', event => {
    const room = appRoomOwner();
    if (!room || !event.key) return;
    if (event.key === `ta3-learning-plans-v1:${room}`) announce('plans');
    if (event.key === `ta3-sops-v1:${room}`) announce('sops');
    if (event.key === `ta3-learning-sessions-v1:${room}`) announce('sessions');
  });
  if (globalThis.getChronaSenseRoomRef?.()) bridge.pushAllLocal();
}
