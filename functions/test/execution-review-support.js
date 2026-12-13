// functions/test/execution-review-support.js
//
// TASK-076 test-only support: an RTDB-shaped owner account for the Execution Review Log suites.
//   - the room Plan Authority reads (settings, activation, calendar plans + fences, the app's Day Review);
//   - the top-level `uid_<uid>/executionReviews` node, written ONLY by one atomic multi-path PATCH that is judged as the
//     TASK-075 rules judge it: the action token's kind/target/actionId, the head advancing by exactly one revision, the
//     revision copy create-only, linked and within the head's shape, one revision per action ID (TASK-075 rework),
//     summary and index entries at the head's new revision, no deletes of days/summaries/revisions. All paths commit or none. Nulls are pruned exactly as RTDB prunes them;
//   - bounded key-range reads (startAt / endAt / limitToLast on `$key`) that record every call, so a suite can prove no
//     read scans a whole collection.
// Hooks inject concurrent writers, lost responses and transport failures at exact points.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMMAND_PATH, CANONICAL_PATH, createActionApiHandler } from '../src/action-api.js';
import { actionActorRef } from '../src/envelope.js';
import { ApiError } from '../src/errors.js';
import { createNonceStore } from '../src/nonce-store.js';
import { createReceiptStore } from '../src/receipts.js';
import { addCalendarDays, localPlanDate } from '../shared/plan-tomorrow-model.js';
import { KEYS, NOW_MS, OWNER, fakeInfra, signedRequest } from './support.js';

export const ZONE = 'Asia/Manila';
export const TODAY = localPlanDate(NOW_MS, ZONE);
export const D = addCalendarDays(TODAY, -1); // the waking day under review
export const D_PREV = addCalendarDays(D, -1);
export const D_NEXT = TODAY;
export const PLAN = `cal1:${D}`;
export const ACTIVATED_AT = NOW_MS - 30 * 86_400_000;
export const FACT = { schemaVersion: 1, id: 'fact-1', activatedAtMs: ACTIVATED_AT, timezone: ZONE, activationDate: localPlanDate(ACTIVATED_AT, ZONE), deviceId: 'phone' };
export const CARRY_ID = `ocarry1|cal1:${D_PREV}|p0`;
export const SECOND = Object.freeze({ secondSubject: 'access-sub-second-2', secondFirebaseUid: 'secondUid456' });

/** The default plan for day D: done / open / carried-over / deleted / moved-away items. */
export function dayPlan(date = D) {
  return {
    [`cal1:${date}`]: { createdAt: ACTIVATED_AT, timezone: ZONE, updatedAt: 1, items: [
      { id: 'p1', task: 'Draft proposal', done: true, kind: 'priority', when: '09:00', whenTz: ZONE, durationMinutes: 90 },
      { id: 'p2', task: 'Answer emails', done: false, kind: 'task' },
      { id: 'p3', task: 'Call the bank', done: false, kind: 'task' },
      { id: CARRY_ID, task: 'Fix the bike', done: false, kind: 'task', carriedFromId: 'p0', carriedFromDayId: `cal1:${D_PREV}` },
      { id: 'p4', task: 'Deleted later', done: false, kind: 'task', deleted: true },
      { id: 'p5', task: 'Moved away', done: false, kind: 'task', deleted: true, movedToDayId: `cal1:${D_NEXT}` },
    ] },
  };
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const prune = value => {
  if (Array.isArray(value)) { const items = value.map(prune).filter(item => item !== undefined); return items.length ? items : undefined; }
  if (!object(value)) return value === null ? undefined : value;
  const entries = Object.entries(value).map(([key, child]) => [key, prune(child)]).filter(([, child]) => child !== undefined);
  return entries.length ? Object.fromEntries(entries) : undefined;
};
const getAt = (root, parts) => parts.reduce((node, part) => (object(node) ? node[part] : undefined), root);
function setAt(root, parts, value) {
  let node = root;
  for (const part of parts.slice(0, -1)) node = (node[part] = object(node[part]) ? node[part] : {});
  if (value === undefined) delete node[parts.at(-1)]; else node[parts.at(-1)] = value;
}
const clone = value => (value === undefined || value === null ? null : structuredClone(value));
const denied = () => new ApiError('FORBIDDEN', 'ChronaSense account access was refused.', { reason: 'domain-review-write-403' });

/** A key-range query on `$key` exactly as the RTDB REST API answers it (inclusive, newest `limitToLast`). */
function keyRange(collection, { startAt, endAt, limitToLast } = {}) {
  if (!object(collection)) return null;
  let keys = Object.keys(collection).sort().filter(key => (startAt === undefined || key >= startAt) && (endAt === undefined || key <= endAt));
  if (limitToLast !== undefined) keys = keys.slice(-limitToLast);
  return keys.length ? Object.fromEntries(keys.map(key => [key, structuredClone(collection[key])])) : null;
}

/** True when every key of `value`, at every depth, also exists in `shape` (test-only stand-in for the closed head()). */
function withinShape(value, shape) {
  if (value === null || typeof value !== 'object') return true;
  if (shape === null || typeof shape !== 'object') return false;
  return Object.keys(value).every(key => Object.hasOwn(shape, key) && withinShape(value[key], shape[key]));
}

/** Judge one multi-path update as the TASK-075 rules do, against the merged new state. */
function judge(before, after, patch, { actionId, date }) {
  const head = getAt(after, ['days', date]);
  const old = getAt(before, ['days', date]);
  for (const [path, value] of Object.entries(patch)) {
    const parts = path.split('/');
    if (parts.at(-1) !== date && parts[2] !== date && parts[1] !== date) return false;
    if (['days', 'summaries', 'revisions'].includes(parts[0]) && value === null) return false; // reviewNoDelete
  }
  if (!head || head.date !== date || head.provenance?.actionId !== actionId) return false;
  if (head.revision !== (old ? old.revision + 1 : 1)) return false; // reviewRevisionNext
  // TASK-075 rework MF-2: one action ID writes at most ONE revision; a head it already wrote is never advanced by it.
  if (old && old.provenance?.actionId === actionId) return false;
  if (old && (head.createdAt !== old.createdAt || head.correction?.previousRevision !== old.revision
    || head.correction?.previousRevisionToken !== old.revisionToken)) return false;
  if (!old && head.correction) return false;
  if (head.revisionToken !== `err1:${head.revision}:${head.contentHash}`) return false;
  const copy = getAt(after, ['revisions', date, `r${head.revision}`]);
  if (getAt(before, ['revisions', date, `r${head.revision}`]) !== undefined) return false; // create-only
  if (!copy || copy.revisionToken !== head.revisionToken || copy.contentHash !== head.contentHash) return false;
  // TASK-075 rework MF-1: the copy is validated with the head's closed shape; here, no key the head lacks, at any depth.
  if (!withinShape(copy, head)) return false;
  const summary = getAt(after, ['summaries', date]);
  if (!summary || summary.revisionToken !== head.revisionToken) return false;
  for (const [path, value] of Object.entries(patch)) {
    const parts = path.split('/');
    if (['taskIndex', 'seriesIndex'].includes(parts[0]) && value !== null && value.revision !== head.revision) return false;
  }
  return true;
}

/**
 * @param {{rooms?:object, reviews?:object, hooks?:object}} [options] rooms: { [uid]: room overrides }; reviews: { [uid]: node }
 * hooks: beforePatch(api, uid), afterPatch(api, uid) — throw to lose the response — failPatch (no write, transport),
 *        failHeadRead(n) — the n-th head read (1-based) throws a transport error; failRevisionsRead — every
 *        revision-list read throws a transport error.
 */
export function reviewDomain({ rooms = {}, reviews = {}, hooks = {} } = {}) {
  const roomOf = uid => (rooms[uid] ??= {});
  const baseRoom = () => ({ settings: { timezone: ZONE }, calendarPlanAuthority: { [FACT.id]: FACT }, calendarPlans: dayPlan(), calendarPlanFences: {} });
  for (const uid of [OWNER.ownerFirebaseUid, SECOND.secondFirebaseUid]) rooms[uid] = { ...baseRoom(), ...structuredClone(rooms[uid] || {}) };
  const nodes = Object.fromEntries(Object.entries(reviews).map(([uid, node]) => [uid, structuredClone(node)]));
  const calls = [];
  let headReads = 0;
  const uidOf = identity => {
    assert.equal(identity.roomId, `uid_${identity.firebaseUid}`, 'every call is a bound identity');
    return identity.firebaseUid;
  };
  const api = {
    rooms, nodes, calls,
    node(uid = OWNER.ownerFirebaseUid) { return nodes[uid] ?? null; },
    /** Another writer's revision, as if it had committed through the rules (test-only). */
    forceWrite(uid, patch) {
      const node = (nodes[uid] ??= {});
      for (const [path, value] of Object.entries(patch)) setAt(node, path.split('/'), prune(clone(value)));
    },
    async readRoomCollection(identity, collection) { calls.push(['room', collection]); return clone(roomOf(uidOf(identity))[collection]); },
    async readAppDayReview(identity, date) {
      calls.push(['app-review', date]);
      if (hooks.failAppReview) throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable', { reason: 'domain-app-day-review-read-network' });
      return clone(roomOf(uidOf(identity)).reviews?.[date]);
    },
    async readExecutionReviewHead(identity, date) {
      calls.push(['head', date]);
      headReads++;
      if (hooks.failHeadRead === headReads) throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable', { reason: 'domain-review-head-read-network' });
      return clone(getAt(nodes[uidOf(identity)], ['days', date]));
    },
    async readExecutionReviewRevisions(identity, date) {
      calls.push(['revisions', date]);
      if (hooks.failRevisionsRead) throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable', { reason: 'domain-review-revisions-read-network' });
      return clone(getAt(nodes[uidOf(identity)], ['revisions', date]));
    },
    async readExecutionReviewSummaries(identity, fromDate, toDate) {
      calls.push(['summaries', fromDate, toDate]);
      return keyRange(getAt(nodes[uidOf(identity)], ['summaries']), { startAt: fromDate, endAt: toDate, limitToLast: 32 });
    },
    async readTaskReviewIndex(identity, taskKey, range) {
      calls.push(['taskIndex', taskKey, range]);
      assert.ok(range.limitToLast >= 1 && range.limitToLast <= 32, 'history reads are bounded');
      return keyRange(getAt(nodes[uidOf(identity)], ['taskIndex', taskKey]), range);
    },
    async readSeriesReviewIndex(identity, seriesKey, range) {
      calls.push(['seriesIndex', seriesKey, range]);
      assert.ok(range.limitToLast >= 1 && range.limitToLast <= 32, 'history reads are bounded');
      return keyRange(getAt(nodes[uidOf(identity)], ['seriesIndex', seriesKey]), range);
    },
    async patchExecutionReview(identity, { actionId, date, patch }) {
      const uid = uidOf(identity);
      calls.push(['patch', date, Object.keys(patch).sort()]);
      if (hooks.beforePatch) await hooks.beforePatch(api, uid);
      if (hooks.failPatch) throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable', { reason: 'domain-review-write-network' });
      const before = structuredClone(nodes[uid] ?? {});
      const after = structuredClone(before);
      for (const [path, value] of Object.entries(patch)) setAt(after, path.split('/'), prune(clone(value)));
      if (!judge(before, after, patch, { actionId, date })) throw denied();
      nodes[uid] = prune(after) ?? {};
      if (hooks.afterPatch) await hooks.afterPatch(api, uid);
      return 'written';
    },
  };
  return api;
}

export const provenanceFor = (actionId, subject = OWNER.ownerSubject, nowMs = NOW_MS) => ({ version: 1, sourceKind: 'chatgpt_plugin', actionId,
  actorRef: actionActorRef(subject), capturedAt: new Date(nowMs).toISOString() });
export const newActionId = () => `act1_${randomUUID()}`;
export const occ = (itemId, date = D) => ({ store: 'calendar', targetId: `cal1:${date}`, itemId, planDate: date });

/** A typical approved review of day D (verbatim user text; AI kept apart). */
export function reviewInput(overrides = {}) {
  return {
    facts: {
      sleep: { actualWakeAt: `${D}T07:05:00+08:00`, actualBedtimeAt: `${D_NEXT}T01:20:00+08:00`, plannedBedtime: { localTime: '23:00', dayOffset: 0 } },
      mainPriority: { ref: { store: 'calendar', targetId: PLAN, itemId: 'p1' }, title: 'Draft proposal', status: 'completed' },
      reflection: 'Slow start, strong finish — “café” ☕ notes kept verbatim.',
      completeness: 'complete',
      tasks: [
        { occurrence: occ('p1'), status: 'completed', actualMinutes: 80 },
        { occurrence: occ('p2'), status: 'missed', userReason: 'I kept answering messages and never opened the doc.', rootCauses: ['distraction', 'unclear_next_action'] },
        { occurrence: occ(CARRY_ID), status: 'partial', seriesKey: 'Bike Repair', userReason: 'Got halfway.' },
      ],
      unplanned: [{ id: 'u1_7d0d2c4e-1b2a-4c3d-8e9f-0a1b2c3d4e5f', title: 'Fixed partner laptop', actualMinutes: 40 }],
      ...overrides.facts,
    },
    ai: { summary: 'Distraction cost the morning.', recommendations: ['Protect a no-chat block after wake'], ...overrides.ai },
  };
}
export const APPROVAL = Object.freeze({ approvedByUser: true, approvedVia: 'conversation' });

export function reviewHarness({ domain = reviewDomain(), nowMs = NOW_MS, owner = { ...OWNER, ...SECOND } } = {}) {
  const infra = fakeInfra();
  const logs = [];
  const handle = createActionApiHandler({ keys: KEYS, owner, nonces: createNonceStore({ infra }), receipts: createReceiptStore({ infra }),
    domain, now: () => nowMs, log: entry => logs.push(entry) });
  return { handle, infra, domain, logs };
}

/** One signed review command. */
export function reviewCommand({ kind = 'execution_review_save', actionId = newActionId(), date = D, review = reviewInput(), approval = APPROVAL,
  correctionNote, expectedRevision = null, parameters, scopes = ['chronasense:review.write'], subject = OWNER.ownerSubject, nowMs = NOW_MS } = {}) {
  const requestId = randomUUID();
  const params = parameters ?? { date, review, approval, ...(correctionNote !== undefined ? { correctionNote } : {}) };
  return { actionId, request: signedRequest({ path: COMMAND_PATH, requestId, signed: { path: COMMAND_PATH, scopes, subject, timestamp: Math.floor(nowMs / 1000) },
    envelope: { contractVersion: 1, requestId, actionId, kind, parameters: params, expectedRevision, actionProvenance: provenanceFor(actionId, subject, nowMs) } }) };
}

/** One signed review query. */
export function reviewQuery(kind, parameters, { scopes = ['chronasense:read'], subject = OWNER.ownerSubject, nowMs = NOW_MS } = {}) {
  const requestId = randomUUID();
  return signedRequest({ path: CANONICAL_PATH, requestId, signed: { scopes, subject, timestamp: Math.floor(nowMs / 1000) }, envelope: { contractVersion: 1, requestId, kind, parameters } });
}

export const receiptOf = (infra, actionId, uid = OWNER.ownerFirebaseUid) => infra.data.get(`serverActionReceipts/${uid}/${actionId}`) ?? null;
