// TASK-018 client boundary: all writes go through the authenticated completion endpoint.
import { completionIdentity, completionDigest, completionWireValue, canonicalCompletion, validateCompletionRecord } from './task-completion-model.js';
import { createTaskCompletionRepository } from './task-completion-repository.js';
import { localPlanDate } from './plan-tomorrow-model.js';

// A check that failed is repeated by itself, slower each time: the planning numbers for the partner wait for it (TASK-107).
const RETRY_MIN_MS = 30_000, RETRY_MAX_MS = 600_000;

export function createTaskCompletionSync({ context, storage, fetchImpl = fetch, changed = () => {} }) {
  let owner = null, generation = 0, epoch = 0, candidates = [], signature = '', views = new Map(), inflight = null;
  // Account timezone from the latest fresh authoritative inspection (rooms/<uid>/settings/timezone), never the
  // device-locked zone. Valid only for the epoch it was observed in; any room/settings change invalidates it.
  let zone = null;
  let listeners = [], timer = null, watchFailed = false, retryMs = RETRY_MIN_MS;
  const busy = new Map();
  // TASK-158: pressed here and on its way, without a refusal or a doubt so far. For the screen only; nothing counts it as completed.
  const ticking = new Map();
  const receipted = new Set(); // of those: the server's receipt is here, only the lists are still read again
  // TASK-158: quick ticks are sent one after another. The server saves a tick against the whole room and gives up after three
  // collisions, so ticks sent together could be lost. Each request is kept on this device before it waits here.
  let sending = Promise.resolve();
  const inTurn = send => { const turn = sending.then(send); sending = turn.catch(() => {}); return turn; };
  // The last confirmed completion per task (TASK-107). Unlike `views` it does not go stale while a recheck is running, so a
  // count built on it does not flicker. `version` moves only when a fact changed.
  let settledFacts = new Map(), version = 0;
  const repository = createTaskCompletionRepository({ storage, getOwner: () => context()?.uid || null });
  const identityKey = identity => canonicalCompletion(identity);
  const entryKey = entry => identityKey(completionIdentity(entry.target, entry.item));
  function reset() {
    generation++; epoch++; owner = null; signature = ''; candidates = []; views = new Map(); inflight = null; zone = null; busy.clear(); ticking.clear(); receipted.clear(); sending = Promise.resolve();
    if (settledFacts.size) { settledFacts = new Map(); version++; }
    listeners.forEach(([ref, fn]) => ref.off('value', fn)); listeners = [];
    clearTimeout(timer); timer = null; watchFailed = false; retryMs = RETRY_MIN_MS;
  }
  function bind() {
    const ctx = context();
    if ((ctx?.uid || null) !== owner) { reset(); owner = ctx?.uid || null; }
    return ctx;
  }
  const current = (uid, token) => context()?.uid === uid && generation === token;
  async function call(ctx, body, token) {
    if (!ctx?.uid || !ctx.roomRef || !ctx.endpoint || typeof ctx.getIdToken !== 'function') throw new Error('Sign in and reconnect to complete this task.');
    const idToken = await ctx.getIdToken();
    if (!current(ctx.uid, token)) throw new Error('Account changed.');
    const response = await fetchImpl(ctx.endpoint, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
      body: JSON.stringify(body), signal: globalThis.AbortSignal.timeout(20000), cache: 'no-store' });
    const value = await response.json();
    if (!current(ctx.uid, token)) throw new Error('Account changed.');
    if (!['CONFIRMED', 'REJECTED', 'UNKNOWN'].includes(value?.outcome)) throw new Error('Completion acknowledgement unavailable.');
    return value;
  }
  function watch(ctx) {
    listeners.forEach(([ref, fn]) => ref.off('value', fn)); listeners = [];
    watchFailed = false;
    if (!ctx?.roomRef || !candidates.length) return;
    const token = generation;
    // Six fixed source namespaces catch aliases/duplicates introduced in ANY historical destination.
    // Listening only to the selected source would miss a released client's recovery copy elsewhere.
    const paths = new Set(['taskCompletionResolutions', 'calendarPlanAuthority', 'dayBoundaryRevisions', 'settings',
      'calendarPlans', 'calendarPlanFences', 'plans', 'planFences', 'operationalPlans', 'operationalPlanFences']);
    for (const path of paths) {
      const ref = ctx.roomRef.child(path);
      const fn = () => {
        if (!current(ctx.uid, token)) return;
        epoch++; // includes the first event: it may be newer than an in-flight inspection
        for (const view of views.values()) view.fresh = false;
        clearTimeout(timer); timer = setTimeout(() => { refresh(); }, 150);
        changed();
      };
      ref.on('value', fn, () => { if (current(ctx.uid, token)) { epoch++; watchFailed = true; for (const view of views.values()) view.fresh = false; changed(); } });
      listeners.push([ref, fn]);
    }
  }
  function settle(key, receipt) {
    const known = settledFacts.get(key);
    if ((known?.recordedAt ?? null) === (receipt?.recordedAt ?? null) && known?.date === receipt?.date) return;
    if (receipt) settledFacts.set(key, { date: receipt.date, recordedAt: receipt.recordedAt }); else settledFacts.delete(key);
    version++;
  }
  async function refresh() {
    const ctx = bind(), token = generation;
    if (!ctx?.uid || !candidates.length || watchFailed) return;
    clearTimeout(timer); timer = null; // this inspection consumes the scheduled invalidation
    if (inflight) return inflight;
    const selected = candidates.slice(), observedEpoch = epoch;
    const work = (async () => {
      const zones = new Set();
      try {
        // One root observation per batch, never one room download per task.
        for (let offset = 0; offset < selected.length; offset += 100) {
          const batch = selected.slice(offset, offset + 100);
          const response = await call(ctx, { kind: 'inspect', identities: batch.map(entry => completionIdentity(entry.target, entry.item)) }, token);
          if (epoch !== observedEpoch) return 'superseded';
          if (response.outcome !== 'CONFIRMED' || response.uid !== ctx.uid || !Array.isArray(response.views)) throw new Error('Completion verification unavailable.');
          zones.add(typeof response.timezone === 'string' && response.timezone ? response.timezone : null);
          if (response.views.length !== batch.length || new Set(response.views.map(view => identityKey(view.identity))).size !== batch.length) throw new Error('Completion verification incomplete.');
          for (const view of response.views) {
            const entry = batch.find(item => entryKey(item) === identityKey(view.identity));
            if (!entry) throw new Error('Completion source mismatch.');
            if (view.record) validateCompletionRecord(view.record, ctx.uid);
            if (view.record && identityKey(view.record.identity) !== identityKey(view.identity)) throw new Error('Completion record identity mismatch.');
            const wire = completionWireValue(entry.item);
            const matches = view.itemHash && await completionDigest(wire) === view.itemHash;
            if (!current(ctx.uid, token) || epoch !== observedEpoch) return 'superseded';
            const completed = view.record?.state === 'completed'
              && view.record.operations[view.record.completionOpId]?.sourceRevision === view.sourceRevision;
            const state = matches && view.sourceRevision && (view.state !== 'completed' || completed) ? view.state : 'needs-review';
            views.set(identityKey(view.identity), { ...view, state,
              local: canonicalCompletion(wire), fresh: true });
            settle(identityKey(view.identity), state === 'completed' ? view.record.operations[view.record.completionOpId] : null);
          }
        }
        // All batches must agree (each is its own snapshot); disagreement or absence leaves no usable zone.
        retryMs = RETRY_MIN_MS;
        if (current(ctx.uid, token) && epoch === observedEpoch) zone = zones.size === 1 && [...zones][0] ? { value: [...zones][0], epoch: observedEpoch } : null;
      } catch {
        if (current(ctx?.uid, token)) {
          for (const view of views.values()) view.fresh = false; zone = null;
          clearTimeout(timer); timer = setTimeout(() => { refresh(); }, retryMs); timer.unref?.();
          retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
        }
      } finally { if (current(ctx?.uid, token)) { inflight = null; changed(); if (epoch !== observedEpoch) globalThis.queueMicrotask(() => { void refresh(); }); } }
    })();
    inflight = work;
    return work;
  }
  function ensure(entries) {
    const ctx = bind();
    const next = canonicalCompletion(entries.map(entry => [completionIdentity(entry.target, entry.item), completionWireValue(entry.item)]));
    candidates = entries;
    if (signature !== next) { signature = next; epoch++; for (const found of views.values()) found.fresh = false; watch(ctx); void refresh(); }
  }
  function view(entry) {
    bind();
    const found = views.get(entryKey(entry));
    if (!found) return null;
    if (!found.fresh || found.local !== canonicalCompletion(completionWireValue(entry.item))) return { ...found, state: found.record ? 'needs-review' : 'unavailable' };
    return found;
  }
  /** Read only: when a task of an ended day was completed afterwards, { date, recordedAt }, or null. */
  function settled(target, item) {
    bind();
    try { return settledFacts.get(identityKey(completionIdentity(target, item))) || null; } catch { return null; }
  }
  /** Is it known for every one of these unfinished tasks whether it was completed afterwards? False until the server has
   *  answered for the present state of the plans, and again while a change is being checked. */
  function checked(entries) {
    ensure(entries);
    return !entries.length || (!watchFailed && entries.every(entry => views.get(entryKey(entry))?.fresh === true));
  }
  function pending(entry) {
    const ctx = bind();
    if (!ctx?.uid) return null;
    return repository.list(ctx.uid).find(request => identityKey(request.identity) === entryKey(entry)) || null;
  }
  /** `confirmed` is told as soon as the server's receipt is proven; the lists are read again after that. */
  async function dispatch(ctx, request, uncertain, token, confirmed = null) {
    try { repository.stage(ctx.uid, request); }
    catch { return { outcome: uncertain ? 'UNKNOWN' : 'REJECTED', reason: 'RECEIPT_STORAGE_UNAVAILABLE' }; }
    changed();
    let result;
    try {
      // Resume looks for the existing receipt before trying a previously uncertain mutation again.
      result = uncertain ? await call(ctx, { kind: 'status', request }, token) : null;
      if (result?.outcome !== 'CONFIRMED') result = await inTurn(() => call(ctx, { kind: 'mutate', request, uncertain }, token));
      if (!current(ctx.uid, token)) return { outcome: 'UNKNOWN', reason: 'ACCOUNT_CHANGED' };
      if (result.outcome === 'CONFIRMED') {
        validateCompletionRecord(result.record, ctx.uid);
        const receipt = result.record.operations[request.operationId];
        if (canonicalCompletion(result.record.identity) !== canonicalCompletion(request.identity)
            || !receipt || receipt.intentHash !== await completionDigest(request)
            || canonicalCompletion(result.receipt) !== canonicalCompletion(receipt)) throw new Error('Completion acknowledgement mismatch.');
      }
      if (!current(ctx.uid, token)) return { outcome: 'UNKNOWN', reason: 'ACCOUNT_CHANGED', request };
      if (result.outcome === 'CONFIRMED' || (result.outcome === 'REJECTED' && !uncertain)) repository.finish(ctx.uid, request);
      else result = { ...result, outcome: 'UNKNOWN' };
      if (result.outcome === 'CONFIRMED') receipted.add(identityKey(request.identity));
      if (result.outcome === 'CONFIRMED') try { confirmed?.({ ...result, request }); } catch { /* a message that fails changes nothing here */ }
      await refresh();
      if (!current(ctx.uid, token)) return { outcome: 'UNKNOWN', reason: 'ACCOUNT_CHANGED', request };
      return { ...result, request };
    } catch { return { outcome: 'UNKNOWN', reason: 'ACK_UNAVAILABLE', request }; }
    finally { if (current(ctx.uid, token)) changed(); }
  }
  /** `shown` false: the press could not be noted on this device, so the screen does not show it before it is saved. */
  async function complete(entry, date, timezone, confirmed = null, shown = true) {
    const ctx = bind(), token = generation, key = entryKey(entry);
    if (busy.has(key)) return busy.get(key);
    const work = Promise.resolve().then(async () => {
      try {
        const resumed = pending(entry);
        if (globalThis.navigator?.onLine === false) return { outcome: resumed ? 'UNKNOWN' : 'REJECTED', reason: 'SOURCE_UNAVAILABLE', ...(resumed ? { request: resumed } : {}) };
        if (resumed) { ticking.delete(key); changed(); return await dispatch(ctx, resumed, true, token); }
        // Reuse a listener-valid, item-matching inspection. The mutation still validates the exact
        // source/revision/zone on the backend; stale or missing evidence must be inspected first.
        // TASK-158: with several quick ticks, the receipt of one makes the reading of the next old; it is then read again, not refused.
        for (let reads = 0; reads < 8 && current(ctx?.uid, token) && (!view(entry)?.fresh || !accountTimezone()); reads++) if (await refresh() !== 'superseded') break;
        if (!current(ctx?.uid, token)) return { outcome: 'REJECTED', reason: 'ACCOUNT_CHANGED' };
        const observed = view(entry);
        if (!observed?.fresh || !observed.sourceRevision || !['unfinished', 'completed'].includes(observed.state)) return { outcome: 'REJECTED', reason: 'SOURCE_UNAVAILABLE' };
        // The zone comes from the fresh authoritative inspection, never the device's.
        // A caller-supplied zone must match it; `date` omitted means "today" in that zone.
        const accountZone = accountTimezone();
        if (!accountZone) return { outcome: 'REJECTED', reason: 'ACCOUNT_ZONE_UNAVAILABLE' };
        if (timezone != null && timezone !== accountZone) return { outcome: 'REJECTED', reason: 'ACCOUNT_ZONE_CHANGED' };
        const day = date ?? localPlanDate(Date.now(), accountZone);
        const request = { identity: completionIdentity(entry.target, entry.item), operationId: globalThis.crypto.randomUUID(), expectedRevision: observed.record?.revision || 0,
          expectedSourceRevision: observed.sourceRevision, kind: 'complete', date: day, timezone: accountZone };
        return await dispatch(ctx, request, false, token, confirmed);
      } catch (error) { return { outcome: 'REJECTED', reason: error.message }; }
      finally { if (current(ctx?.uid, token)) { busy.delete(key); ticking.delete(key); changed(); } }
    });
    receipted.delete(key); busy.set(key, work); ticking.set(key, shown && (date ?? localPlanDate(Date.now(), accountTimezone() || entry.target.timezone || 'UTC'))); changed(); return work;
  }
  async function undo(receipt, confirmed = null) {
    const ctx = bind(), token = generation;
    if (!ctx?.uid || receipt.uid !== ctx.uid) return { outcome: 'REJECTED', reason: 'ACCOUNT_CHANGED' };
    const record = receipt.record, key = identityKey(record.identity);
    if (ticking.has(key)) { await busy.get(key); if (!current(ctx.uid, token)) return { outcome: 'REJECTED', reason: 'ACCOUNT_CHANGED' }; } // confirmed, and only the lists are still read
    if (busy.has(key)) return busy.get(key);
    return track(key, ctx, token, async () => {
      let pending;
      try { pending = repository.list(ctx.uid).find(request => identityKey(request.identity) === key); }
      catch { return { outcome: 'REJECTED', reason: 'RECEIPT_STORAGE_UNAVAILABLE' }; }
      if (globalThis.navigator?.onLine === false) return { outcome: pending ? 'UNKNOWN' : 'REJECTED', reason: 'SOURCE_UNAVAILABLE', ...(pending ? { request: pending } : {}) };
      if (pending) return dispatch(ctx, pending, true, token);
      const complete = record.operations[record.completionOpId];
      const request = { identity: record.identity, operationId: globalThis.crypto.randomUUID(), expectedRevision: record.revision,
        expectedSourceRevision: complete.sourceRevision, kind: 'undo', undoOf: record.completionOpId };
      return dispatch(ctx, request, false, token, confirmed);
    });
  }
  function track(key, ctx, token, action) {
    const work = Promise.resolve().then(action).finally(() => { if (current(ctx.uid, token)) { busy.delete(key); changed(); } });
    receipted.delete(key); busy.set(key, work); changed(); return work;
  }
  async function resume(request) {
    const ctx = bind(), token = generation;
    if (!ctx?.uid || !repository.list(ctx.uid).some(item => canonicalCompletion(item) === canonicalCompletion(request))) return { outcome: 'REJECTED', reason: 'RECEIPT_NOT_FOUND' };
    const key = identityKey(request.identity);
    if (busy.has(key)) return busy.get(key);
    return track(key, ctx, token, () => dispatch(ctx, request, true, token));
  }
  function accountTimezone() {
    bind();
    return zone && zone.epoch === epoch ? zone.value : null;
  }
  return { ensure, refresh, view, checked, settled, settledVersion: () => { bind(); return version; }, pending, complete, undo, resume, reset, accountTimezone,
    saving: () => { bind(); return [...busy.keys()].some(key => !receipted.has(key)); }, active: request => busy.has(identityKey(request.identity)),
    pendingAll: () => { const ctx = bind(); return ctx?.uid ? repository.list(ctx.uid) : []; }, busy: entry => busy.has(entryKey(entry)),
    /** The date of a tick that was pressed here, may be shown, and is on its way; else null. */
    ticking: entry => { bind(); return ticking.get(entryKey(entry)) || null; } };
}

if (typeof window !== 'undefined') {
  globalThis.TaskCompletions = createTaskCompletionSync({ context: () => globalThis.getTaskCompletionAppContext?.(), storage: localStorage,
    changed: () => {
      globalThis.refreshCommitmentSurfaces?.();
      globalThis.planningSourcesChanged?.(); // the shared done counts wait for this check (TASK-107)
    } });
  globalThis.resetTaskCompletionsForAccount = () => globalThis.TaskCompletions.reset();
}
