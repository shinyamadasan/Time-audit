// functions/src/learning-action.js
//
// TASK-088 (DECISIONS #66): the three learning commands.
//
//   learning_plan_upsert             a new Learning Plan, or phases / lessons / steps appended to an existing one
//   learning_session_prepare         a new prepared session for one plan step, or changes to one; optionally attached to a
//                                    plan item (`activity: 'learn'` + `learningSessionId`)
//   learning_session_record_outcome  what happened in one session, including the gaps it left open
//
// HOW A SERVER WRITE MERGES WITH THE APP. A learning collection is ONE string: the app's sync document, a tree of
// [value, edits, writer] registers (learning-sync-model.js). The app writes it in an SDK transaction (read, merge, write
// only if unchanged). This module does the same over REST: GET with the ETag, decode, change the shown value, let the
// app's own `stampLocal` record exactly the difference as registers with this actionId as the writer, PUT if-match. Whoever
// commits second is refused, re-reads and merges, so no concurrent edit is lost; a device that was offline merges its own
// registers later exactly as it does with another device's. Tombstones are never revived (`stampLocal` skips them).
//
// Order is load-bearing:
//   1. an attach also needs the plan scope: decided before any receipt
//   2. claim/replay the receipt (an applied or rejected action answers from it, never re-executes)
//   3. rounds of observe -> decide -> one conditional write. The receipt records the intent (and the revision it writes)
//      BEFORE the write and `landed` right AFTER it. Proof that the write landed is that mark, or the document: a created
//      plan/session has an id derived from the actionId (its tombstone counts too), a change leaves registers written by
//      the actionId. The rules let one action token write a collection only while its actionId is not in it.
//   4. once landed, the answer is `applied`, whatever happened to the record since (`deleted`, `superseded`), and nothing is
//      written again. REJECTED only when no write of this action can have landed. A lost reply whose proof is gone claims
//      neither: a final CONFLICT, `details.outcome: 'unproven'`. A REFUSED READ (FORBIDDEN: a 401/403, or any 4xx while minting
//      its token) says nothing about the data: once a write may have landed it is as unknown as a timeout (`withDoubtfulReads`)
//   5. prepare + attach are two writes, session first: an item never names a session that does not exist. The item is
//      checked before the session is written; if it changes in between, the session stays and the result says
//      `attachment.state: 'not_attached'` with the reason.
//   6. every result is read back from what is stored.
//
// A recorded outcome never completes the plan step (the owner does) and nothing here writes a Life Ledger event. The
// receipt keeps ids, counts and tokens, never learning content; logs carry codes only (action-api.js).

import { isDeleted, findStep, learningRevision, openLearning, pickLinkedItem, readLearning, readinessOf, stepOf } from './learning-query.js';
import { ApiError, ERROR_CODES } from './errors.js';
import { requireScope } from './identity.js';
import { ensurePlanOrigin, hasOrigin } from './plan-create-action.js';
import { readPhysical, wireForm, withoutLock, writePhysical } from './plan-mutation-action.js';
import { createPlanRead, itemRevision } from './plan-read.js';
import { canonicalRequestHash, classifyExistingReceipt } from './receipts.js';
import { normalizeLearningSession } from '../shared/learning-session-model.js';
import { LEARNING_SYNC_MAX_CHARS, encodeState, stampLocal } from '../shared/learning-sync-model.js';
import { planItemActivityFields } from '../shared/plan-tomorrow-model.js';

const LEASE_MS = 30_000;
const ROUNDS = 6;
const MOVE_LOCK_MS = 60_000;
const CLOCK_SKEW_MS = 5 * 60_000;
/** A stored session must always fit get_learning_session's 64 KiB response, next to its outcome and its context. */
export const SESSION_MAX_BYTES = 40 * 1024;
export const OUTCOME_MAX_BYTES = 14 * 1024;
/** Refusals that are facts about the account's authoritative state (not transport uncertainty). */
const DEFINITIVE_REFUSALS = new Set(['NOT_FOUND', 'CONFLICT', 'STALE_REVISION', 'PAST_TARGET_IMMUTABLE', 'FORBIDDEN', 'DOMAIN_LIMIT']);
const definitive = error => error instanceof ApiError && DEFINITIVE_REFUSALS.has(error.code);

const pending = (reason = 'learning-outcome-unknown') => new ApiError('PENDING_UNKNOWN',
  'The learning action outcome is being reconciled. Retry with the same action ID and parameters and a new request ID.', { reason });
const conflict = (message, reason, details) => new ApiError('CONFLICT', message, { reason, details });
const UNPROVEN = 'It cannot be proven whether this change was saved. Read the learning data again before deciding what to do; this action ID is finished.';
const notFound = (message, reason) => new ApiError('NOT_FOUND', message, { reason });
const stale = (what, reason, currentRevision) => new ApiError('STALE_REVISION', `That ${what} changed since it was read. Read it again before changing it.`,
  { reason, ...(currentRevision ? { details: { currentRevision } } : {}) });
/** Equal values, whatever order their keys were stored in (encodeState writes keys sorted). */
const same = (a, b) => encodeState('', a) === encodeState('', b);
const sizeOf = value => Buffer.byteLength(JSON.stringify(value), 'utf8');

/** `domain` whose refused reads count as transport trouble while `inDoubt()`: only a retry that can read may settle the action.
 *  Every read goes through here, so no later step can take a refusal for a fact. A refused WRITE stays FORBIDDEN. */
function withDoubtfulReads(domain, inDoubt) {
  const read = name => async (...args) => {
    try { return await domain[name](...args); } catch (error) {
      if (!(error instanceof ApiError && error.code === 'FORBIDDEN' && inDoubt())) throw error;
      throw new ApiError('RETRYABLE_TRANSPORT', 'ChronaSense data is temporarily unavailable.', { reason: error.reason });
    }
  };
  return { ...domain, ...Object.fromEntries(Object.keys(domain).filter(name => name.startsWith('read')).map(name => [name, read(name)])) };
}

/** Ids derived from the action, so a retry names the same records and a landed creation is provable. */
export const learningPlanIdFor = actionId => `lp1_${actionId.slice('act1_'.length)}`;
export const learningSessionIdFor = actionId => `ls1_${actionId.slice('act1_'.length)}`;

/** True when any register of this entity was written by `writer`. */
function writtenBy(node, writer) {
  if (!node || node.d) return false;
  return Object.values(node.f || {}).some(register => register[2] === writer) || node.o?.[2] === writer
    || Object.values(node.k || {}).some(child => writtenBy(child, writer));
}

/** True when this action's additions are in the plan, also as tombstones (added, then removed by the owner). */
const holdsNodeOf = (node, prefix) => Object.entries(node?.k || {}).some(([id, child]) => id.startsWith(prefix) || holdsNodeOf(child, prefix));

// ── what each command changes ────────────────────────────────────────────────────────────────────────────────────
// change(): { local } the collection to record, or { noop: true }. Throws a definitive ApiError for a refusal.

function planChange({ parameters, actionId, at, plans, expectedRevision }) {
  let n = 0;
  const nextId = () => `${learningPlanIdFor(actionId)}_${++n}`;
  const step = ({ title }) => ({ id: nextId(), title, completed: false, completedAt: null });
  const lesson = ({ title, steps }) => ({ id: nextId(), title, steps: steps.map(step) });
  const phase = ({ title, lessons }) => ({ id: nextId(), title, lessons: lessons.map(lesson) });
  const iso = new Date(at).toISOString();
  if (!parameters.planId) {
    return { local: [...plans.items, { id: learningPlanIdFor(actionId), title: parameters.title,
      ...(parameters.description ? { description: parameters.description } : {}), phases: parameters.phases.map(phase), createdAt: iso, updatedAt: iso }] };
  }
  const plan = plans.items.find(candidate => candidate.id === parameters.planId);
  if (!plan) throw notFound('That learning plan does not exist.', isDeleted(plans.state, parameters.planId) ? 'learning-plan-deleted' : 'learning-plan-absent');
  const revision = learningRevision('plans', plans.state, plan.id);
  if (revision !== expectedRevision) throw stale('learning plan', 'learning-plan-stale', revision);
  // Existing entries keep their ids, titles, order and completion; new ones go after them.
  const phases = plan.phases.map(value => ({ ...value, lessons: value.lessons.map(child => ({ ...child, steps: [...child.steps] })) }));
  for (const wanted of parameters.phases) {
    if (!wanted.phaseId) { phases.push(phase(wanted)); continue; }
    const target = phases.find(value => value.id === wanted.phaseId);
    if (!target) throw notFound('That phase is not in this learning plan.', 'learning-phase-absent');
    for (const child of wanted.lessons) {
      if (!child.lessonId) { target.lessons.push(lesson(child)); continue; }
      const existing = target.lessons.find(value => value.id === child.lessonId);
      if (!existing) throw notFound('That lesson is not in this phase.', 'learning-lesson-absent');
      existing.steps.push(...child.steps.map(step));
    }
  }
  return { local: plans.items.map(value => (value === plan ? { ...plan, phases, updatedAt: iso } : value)) };
}

function findSession(sessions, sessionId) {
  const session = sessions.items.find(candidate => candidate.id === sessionId);
  if (!session) throw notFound('That learning session does not exist.', isDeleted(sessions.state, sessionId) ? 'learning-session-deleted' : 'learning-session-absent');
  return session;
}

function sessionChange({ parameters, actionId, at, sourceKind, plans, sessions, expectedRevision, item }) {
  const { sessionId, planId, stepId, attach, ...content } = parameters;
  let before = null;
  if (sessionId) {
    before = findSession(sessions, sessionId);
    const revision = learningRevision('sessions', sessions.state, sessionId);
    if (revision !== expectedRevision) throw stale('learning session', 'learning-session-stale', revision);
    if (before.outcome) throw conflict('That learning session already has a recorded outcome. Prepare a new session instead.', 'learning-session-finished');
  } else {
    const plan = plans.items.find(candidate => candidate.id === planId);
    if (!plan) throw notFound('That learning plan does not exist.', isDeleted(plans.state, planId) ? 'learning-plan-deleted' : 'learning-plan-absent');
    if (!findStep(plan, stepId)) throw notFound('That step is not in this learning plan.', 'learning-step-absent');
  }
  const draft = { ...(before ?? { id: learningSessionIdFor(actionId), learningPlanId: planId, stepId }), ...content,
    ...(attach ? { planItemRef: { store: attach.target.store, targetId: attach.target.id, itemId: attach.itemId } } : {}) };
  // The status is the server's own verdict on the stored content; a caller has no field to claim it with.
  const readiness = readinessOf(draft, item);
  const prep = { status: readiness.status, reason: readiness.reasons.join(', ') };
  const next = normalizeLearningSession({ ...draft, prep: { ...prep, preparedBy: sourceKind, preparedAt: at } });
  if (before && same({ ...next, prep: null }, { ...normalizeLearningSession(before), prep: null }) && same(prep, { status: before.prep.status, reason: before.prep.reason })) return { noop: true };
  if (sizeOf(next) > SESSION_MAX_BYTES) {
    throw new ApiError('DOMAIN_LIMIT', `One learning session is limited to ${SESSION_MAX_BYTES / 1024} KiB.`, { reason: 'learning-session-size', details: { limitBytes: SESSION_MAX_BYTES } });
  }
  return { local: before ? sessions.items.map(value => (value === before ? next : value)) : [...sessions.items, next] };
}

function outcomeChange({ parameters, at, sourceKind, sessions, expectedRevision }) {
  const before = findSession(sessions, parameters.sessionId);
  const facts = value => { const { recordedAt: _at, recordedBy: _by, ...rest } = value; return rest; };
  if (before.outcome) {
    // The same outcome again is the same fact, whoever recorded it; a different one never replaces it.
    if (typeof before.outcome === 'object' && same(facts(before.outcome), parameters.outcome)) return { noop: true };
    throw conflict('That learning session already has a recorded outcome.', 'learning-outcome-exists');
  }
  const revision = learningRevision('sessions', sessions.state, before.id);
  if (revision !== expectedRevision) throw stale('learning session', 'learning-session-stale', revision);
  if (sizeOf(parameters.outcome) > OUTCOME_MAX_BYTES) {
    throw new ApiError('DOMAIN_LIMIT', `One session outcome is limited to ${OUTCOME_MAX_BYTES / 1024} KiB.`, { reason: 'learning-outcome-size', details: { limitBytes: OUTCOME_MAX_BYTES } });
  }
  const next = normalizeLearningSession({ ...before, outcome: { ...parameters.outcome, recordedAt: at, recordedBy: sourceKind } });
  return { local: sessions.items.map(value => (value === before ? next : value)) };
}

/** The document that records `local`, checked the way every device will read it, and the revision it gives `recordId`. */
function documentFor(kind, state, local, actionId, recordId) {
  const document = encodeState(kind, stampLocal(kind, state, local, actionId));
  if (document.length > LEARNING_SYNC_MAX_CHARS) {
    throw new ApiError('DOMAIN_LIMIT', 'The learning data has reached its size limit.', { reason: 'learning-store-full', details: { limit: LEARNING_SYNC_MAX_CHARS } });
  }
  return { document, revision: learningRevision(kind, openLearning(kind, document).state, recordId) };
}

// ── the plan item a session is attached to ───────────────────────────────────────────────────────────────────────

/** The item as it is now: already linked to this session, or free to be linked. Throws a definitive refusal otherwise. */
async function observeItem(identity, { domain, nowMs, attach, sessionId }) {
  const { target, itemId } = attach;
  const reader = await createPlanRead(identity, { domain, nowMs });
  const plan = await reader.read(target);
  const legacyDay = target.store === 'legacy' ? reader.legacyDay(target.id) : null;
  if (target.store === 'legacy' && !legacyDay) throw notFound('That plan target is not authoritative.', 'plan-target');
  const physical = await readPhysical(identity, domain, target.id, itemId);
  const { item } = physical;
  if (!item) throw notFound('That plan item does not exist in that plan.', 'plan-item-absent');
  const revision = itemRevision(target.store, target.id, item);
  const active = item.deleted !== true && plan.items.some(candidate => candidate.itemId === itemId);
  const link = planItemActivityFields(item);
  const seen = { reader, plan, physical, item, revision };
  if (active && link.learningSessionId === sessionId) return { ...seen, linked: true };
  if (!active) throw conflict('That plan item is no longer active in that plan.', 'plan-item-inactive');
  if (revision !== attach.itemRevision) throw stale('plan item', 'plan-item-stale', revision);
  // A legacy day also ends when the account moves to calendar plans (DECISIONS #29), as for every other plan command.
  if ((legacyDay ?? plan.target).endMs <= nowMs || (target.store === 'legacy' && reader.calendarActivated)) {
    throw new ApiError('PAST_TARGET_IMMUTABLE', 'That plan day has ended. Past plans are history and cannot be changed.', { reason: 'plan-target-past' });
  }
  if (link.learningSessionId || link.sopId) throw conflict('That plan item is already linked to another learning session or SOP.', 'plan-item-linked');
  if ((await reader.itemsLinkedToSession(sessionId)).length) throw conflict('That learning session is already attached to another plan item.', 'learning-session-attached');
  if (Number.isSafeInteger(item.moveLock?.at) && item.moveLock.at > nowMs - MOVE_LOCK_MS) throw conflict('That plan item is being moved right now. Read it again in a minute.', 'item-move-in-progress');
  return { ...seen, linked: false };
}

/** Links the item: only `activity`, `learningSessionId` and the edit stamp change, through the same conditional writes (and
 *  the same frozen plan origin) as every other plan command. `beforeWrite` runs before each write of the link.
 *  @returns {Promise<object>} the attachment, proven by a re-read */
async function attachItem(identity, { domain, nowMs, attach, sessionId, actionId, createdAt, beforeWrite }) {
  const refused = error => ({ state: 'not_attached', target: attach.target, itemId: attach.itemId, itemRevision: null, code: error.code, reason: error.reason });
  let writeUnknown = false, refusal = null;
  for (let round = 0; round < ROUNDS; round++) {
    let seen;
    try { seen = await observeItem(identity, { domain, nowMs, attach, sessionId }); }
    catch (error) {
      if (definitive(error)) return refused(error); // the item was read and is not linkable: no write of ours can still match it
      if (error instanceof ApiError) throw pending('learning-attach-unknown');
      throw error;
    }
    if (seen.linked) return { state: 'attached', target: attach.target, itemId: attach.itemId, itemRevision: seen.revision, code: null, reason: null };
    if (refusal) { if (writeUnknown) throw pending('learning-attach-unknown'); return refused(refusal); }
    await beforeWrite();
    const { plan, physical, item } = seen;
    const stampMs = Math.max(createdAt, (Number.isSafeInteger(item.updatedAt) ? item.updatedAt : 0) + 1);
    try {
      if (physical.where === 'fence' && attach.target.store === 'calendar'
        && !hasOrigin((await domain.readCalendarPlanWithEtag(identity, attach.target.id)).value)) {
        await ensurePlanOrigin(identity, { domain, planId: attach.target.id, homeZone: plan.target.timezone, createdAt: stampMs });
        continue;
      }
      const next = wireForm({ ...withoutLock(item), activity: 'learn', learningSessionId: sessionId, updatedAt: stampMs, updatedBy: actionId });
      await writePhysical(identity, domain, attach.target.id, physical, next, { stampMs, writer: actionId, homeZone: plan.target.timezone });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'RETRYABLE_TRANSPORT') { writeUnknown = true; continue; }
      if (definitive(error)) { refusal = error; continue; } // look once more: a refused write may only mean the item changed
      throw error;
    }
  }
  throw pending('learning-attach-unknown');
}

// ── results ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** A stored result as RTDB returns it (nulls and empty lists pruned), re-materialized to the exact result shape. */
export function replayLearningResult(kind, stored) {
  const base = { ...stored, changed: stored?.changed === true, deleted: stored?.deleted === true, superseded: stored?.superseded === true, revision: stored?.revision ?? null, previousRevision: stored?.previousRevision ?? null };
  if (kind === 'learning_plan_upsert') return { ...base, nextStepId: stored?.nextStepId ?? null };
  if (kind === 'learning_session_record_outcome') return base;
  const attachment = stored?.attachment;
  return { ...base, readiness: stored?.readiness ? { status: stored.readiness.status, reasons: Object.values(stored.readiness.reasons ?? {}) } : null,
    attachment: attachment ? { ...attachment, itemRevision: attachment.itemRevision ?? null, code: attachment.code ?? null, reason: attachment.reason ?? null } : null };
}

function planAdded(parameters) {
  const count = { phases: 0, lessons: 0, steps: 0 };
  for (const phase of parameters.phases) {
    if (!phase.phaseId) count.phases++;
    for (const lesson of phase.lessons) { if (!lesson.lessonId) count.lessons++; count.steps += lesson.steps.length; }
  }
  return count;
}

export async function learningAction(identity, { command, domain: store, receipts, attemptId, nowMs }) {
  const { actionId, actionProvenance, parameters, kind, expectedRevision } = command;
  const upserting = kind === 'learning_plan_upsert', preparing = kind === 'learning_session_prepare';
  const collection = upserting ? 'plans' : 'sessions';
  const creating = upserting ? !parameters.planId : !parameters.sessionId;
  const recordId = upserting ? parameters.planId ?? learningPlanIdFor(actionId) : parameters.sessionId ?? learningSessionIdFor(actionId);
  const attach = preparing ? parameters.attach ?? null : null;
  // 1. Attaching writes a plan item, so it needs the scope every other plan item write needs.
  if (attach) requireScope(identity, 'chronasense:plan.write');

  // "Reachable" was checked at some time in the past; a time still to come is no evidence (allowing for clock skew).
  if (preparing && parameters.materials?.some(({ checkedAt }) => checkedAt && Date.parse(checkedAt) > nowMs + CLOCK_SKEW_MS)) {
    throw new ApiError('INVALID_INPUT', 'A material checkedAt cannot be in the future.', { reason: 'learning-material-checked-at' });
  }

  // 2. The receipt.
  // The Worker checks the links again on every call, so what a check found is no part of what was asked for: the same action
  // with other results is the same command (TASK-092). Everything else in a material is.
  const requestHash = canonicalRequestHash(preparing && parameters.materials ? { ...command, parameters: { ...parameters,
    materials: parameters.materials.map(({ reachable: _reachable, checkedAt: _checkedAt, ...material }) => material) } } : command);
  const claim = await receipts.claim({ firebaseUid: identity.firebaseUid, actionId, requestHash, kind, attemptId, nowMs, leaseMs: LEASE_MS,
    plannedRecordId: recordId, plannedTarget: { store: 'learning', id: collection },
    authorizationContext: { actorRef: actionProvenance.actorRef, requiredScope: 'chronasense:learning.write',
      grantedScopes: identity.scopes, serviceIdentity: 'chronasense-plugin-worker-v1' },
    actionProvenanceRefs: { sourceKind: actionProvenance.sourceKind, capturedAt: actionProvenance.capturedAt } });
  let snapshot = await receipts.readWithEtag(identity.firebaseUid, actionId);
  if (!snapshot.value) throw pending();
  const existing = snapshot.value;
  if (existing.requestHash !== requestHash || existing.kind !== kind) {
    throw new ApiError('IDEMPOTENCY_CONFLICT', 'This action ID was used for a different command.', { reason: 'action-id-reuse' });
  }
  if (existing.plannedRecordId !== recordId || existing.plannedTarget?.store !== 'learning' || existing.plannedTarget?.id !== collection) {
    throw conflict('The action receipt names a different record.', 'receipt-record-id-mismatch');
  }
  if (existing.state === 'applied') return { result: { ...replayLearningResult(kind, existing.result), idempotentReplay: true }, authority: existing.authority };
  if (existing.state === 'rejected') {
    // The same definite answer as the first time: nothing was written by this action, so a NEW action ID may be used.
    if (!Object.hasOwn(ERROR_CODES, existing.resultCode) || !DEFINITIVE_REFUSALS.has(existing.resultCode) || typeof existing.resultMessage !== 'string') {
      throw conflict('The action receipt is terminal.', 'terminal-receipt');
    }
    throw new ApiError(existing.resultCode, existing.resultMessage, { reason: 'terminal-rejection', details: existing.resultDetails });
  }
  if (existing.state === 'conflict' && existing.resultDetails?.outcome === 'unproven') throw conflict(UNPROVEN, 'learning-outcome-unproven', existing.resultDetails);
  if (['conflict', 'needs_user_decision'].includes(existing.state)) throw conflict('The action receipt is terminal.', 'terminal-receipt');
  if (!['started', 'pending_unknown'].includes(existing.state)) throw conflict('The action receipt is malformed.', 'malformed-receipt-state');
  if (!claim.claimed) {
    if (classifyExistingReceipt(existing, { requestHash, nowMs }) === 'lease_active') throw pending('lease-active');
    const takeover = { ...existing, attemptId, leaseAcquiredAt: nowMs, leaseExpiresAt: nowMs + LEASE_MS, updatedAt: nowMs };
    if ((await receipts.compareAndSet(identity.firebaseUid, actionId, takeover, snapshot.etag)) !== 'written') throw pending('lease-contended');
    snapshot = await receipts.readWithEtag(identity.firebaseUid, actionId);
  }
  if (snapshot.value?.attemptId !== attemptId || snapshot.value.requestHash !== requestHash) throw pending('lease-contended');

  // Every attempt stamps the same instant, so a retry builds the same record.
  const at = snapshot.value.createdAt;
  // Recorded by an EARLIER attempt: that attempt may have written. None: nothing earlier ever did.
  const earlierIntent = snapshot.value.intent !== undefined;
  // `landed`: the database acknowledged this action's write, or the document proved it. Never taken back.
  // `lostReply`: a write of THIS attempt had no answer. `seen`: the collection as this round read it, null = unreadable.
  // `answering`: the learning write is decided; what is left is the attachment and the answer. `linking`: it wrote the item.
  let landed = snapshot.value.landed !== undefined, lostReply = false, forbidden = null, seen = null, answering = false, linking = false;
  const domain = withDoubtfulReads(store, () => earlierIntent || lostReply || landed || answering);

  const settle = async update => {
    const receipt = { ...snapshot.value, ...(landed ? { landed: snapshot.value.landed ?? { at: nowMs } } : {}), ...update, updatedAt: nowMs };
    if ((await receipts.compareAndSet(identity.firebaseUid, actionId, receipt, snapshot.etag)) !== 'written') throw pending('receipt-contended');
    return receipt;
  };
  const unknown = async reason => {
    if (!earlierIntent && !lostReply && !landed && !linking) {
      // Every write of this action was definitely refused, so a retry starts as if none had been tried.
      const { intent: _intent, ...value } = snapshot.value;
      snapshot = { ...snapshot, value };
    }
    await settle({ state: 'pending_unknown', leaseExpiresAt: nowMs });
    throw pending(reason);
  };
  const refuse = async error => {
    if (earlierIntent || lostReply) {
      const node = seen?.state?.k?.[recordId], currentRevision = learningRevision(collection, seen?.state, recordId);
      // A write that was just sent can still arrive while the record is as this action expected it: the next attempt looks again.
      if (lostReply && seen && (creating ? !node : currentRevision === expectedRevision)) return unknown('refused-after-lost-reply');
      // Otherwise none can: it was conditioned on a document that cannot come back (edit counts only grow). Neither claim is true.
      const details = { outcome: 'unproven', record: !seen ? 'unreadable' : currentRevision ? 'present' : node ? 'deleted' : 'absent', ...(currentRevision ? { currentRevision } : {}) };
      await settle({ state: 'conflict', resultCode: 'CONFLICT', resultMessage: UNPROVEN, resultDetails: details, retryability: 'not_retryable' });
      throw conflict(UNPROVEN, 'learning-outcome-unproven', details);
    }
    await settle({ state: 'rejected', resultCode: error.code, resultMessage: error.message,
      ...(error.details ? { resultDetails: error.details } : {}), retryability: 'not_retryable' });
    throw error;
  };
  /** A read (or the decision on what it returned) that failed: a definite refusal, or an unknown that only a retry settles. */
  const failed = async (error, reason) => {
    if (definitive(error)) return refuse(error);
    if (error instanceof ApiError) return unknown(reason);
    throw error;
  };
  const recordIntent = async revision => {
    if ((await receipts.compareAndSet(identity.firebaseUid, actionId, { ...snapshot.value, intent: { at: nowMs, revision }, updatedAt: nowMs }, snapshot.etag)) !== 'written') throw pending('lease-contended');
    snapshot = await receipts.readWithEtag(identity.firebaseUid, actionId);
    if (snapshot.value?.attemptId !== attemptId || snapshot.value.intent?.revision !== revision) throw pending('lease-contended');
  };
  /** Puts `landed` on the receipt before anything else can fail. If only this fails, the attempt still knows, and settles with it. */
  const recordLanded = async () => {
    landed = true;
    try {
      await receipts.compareAndSet(identity.firebaseUid, actionId, { ...snapshot.value, landed: { at: nowMs }, updatedAt: nowMs }, snapshot.etag);
    } catch (error) { if (!(error instanceof ApiError)) throw error; }
    snapshot = await receipts.readWithEtag(identity.firebaseUid, actionId);
    if (snapshot.value?.attemptId !== attemptId) throw pending('lease-contended');
  };
  /** The plan item whose length bounds the session: the one being attached, else the one already linked. */
  const boundingItem = async session => {
    if (attach) return (await observeItem(identity, { domain, nowMs, attach, sessionId: recordId })).item;
    if (!session) return null;
    return pickLinkedItem(await (await createPlanRead(identity, { domain, nowMs })).itemsLinkedToSession(recordId), session)?.item ?? null;
  };

  // 3. The learning write.
  let stored = null, changed = false;
  for (let round = 0; round < ROUNDS && !stored; round++) {
    let current;
    seen = null;
    try { current = await readLearning(identity, domain, collection); }
    catch (error) {
      // Landed, and since then replaced by data this version cannot read: still applied, with nothing to show for it.
      if (landed && definitive(error)) { stored = { state: null, items: [], unreadable: true }; changed = true; break; }
      return failed(error, 'observe-unavailable');
    }
    seen = current;
    const node = current.state?.k?.[recordId];
    // Proof first: once landed, nothing is decided or written again, whatever else changed since.
    if (landed || (node && (creating || writtenBy(node, actionId) || (upserting && holdsNodeOf(node, learningPlanIdFor(actionId)))))) {
      if (!landed) await recordLanded();
      stored = current; changed = true; break;
    }
    let document, revision;
    try {
      const plans = upserting ? current : preparing && creating ? await readLearning(identity, domain, 'plans') : null;
      const sessions = upserting ? null : current;
      const facts = { parameters, actionId, at, sourceKind: actionProvenance.sourceKind, plans, sessions, expectedRevision };
      const change = upserting ? planChange(facts)
        : preparing ? sessionChange({ ...facts, item: await boundingItem(sessions.items.find(session => session.id === recordId)) }) : outcomeChange(facts);
      if (change.noop) { stored = current; break; }
      ({ document, revision } = documentFor(collection, current.state, change.local, actionId, recordId));
    } catch (error) { return failed(error, 'observe-unavailable'); }
    if (forbidden) return refuse(forbidden); // refused, and a second look found nothing of ours
    if (snapshot.value.intent?.revision !== revision) await recordIntent(revision);
    try {
      // 'changed' wrote nothing. Either way the next round answers from what is stored.
      if (await domain.putLearningIfMatch(identity, collection, { actionId, document, etag: current.etag }) === 'written') await recordLanded();
    } catch (error) {
      if (landed) throw error; // the receipt store, not the write
      if (error instanceof ApiError && error.code === 'RETRYABLE_TRANSPORT') { lostReply = true; continue; }
      if (error instanceof ApiError && error.code === 'FORBIDDEN') { forbidden = error; continue; }
      throw error;
    }
  }
  if (!stored) return unknown('rounds-exhausted');

  // 4. The attachment, then the answer from what is stored.
  answering = true;
  const revision = learningRevision(collection, stored.state, recordId);
  const deleted = !stored.unreadable && revision === null;
  // Changed again since this action wrote it: `revision` is then a state the caller has not read.
  const superseded = changed && !deleted && revision !== snapshot.value.intent?.revision;
  let result = { actionId, changed, deleted, superseded, revision, previousRevision: expectedRevision };
  if (upserting) {
    result = { ...result, planId: recordId, created: creating, added: planAdded(parameters), nextStepId: stepOf(stored.items.find(plan => plan.id === recordId))?.stepId ?? null };
  } else if (!preparing) {
    result = { ...result, sessionId: recordId, gapCount: parameters.outcome.gaps.length };
  } else {
    const session = stored.items.find(candidate => candidate.id === recordId) ?? null;
    let attachment = null, readiness = null;
    try {
      if (attach) {
        attachment = !session ? { state: 'not_attached', target: attach.target, itemId: attach.itemId, itemRevision: null,
          ...(deleted ? { code: 'NOT_FOUND', reason: 'learning-session-deleted' } : { code: 'CONFLICT', reason: 'malformed-learning-sessions' }) }
          : await attachItem(identity, { domain, nowMs, attach, sessionId: recordId, actionId, createdAt: at,
            // An unchanged session wrote nothing so far: the link is this action's first write, so it needs the intent as well.
            beforeWrite: async () => { linking = true; if (snapshot.value.intent === undefined) await recordIntent(revision); } });
      }
      if (session) {
        // A session created without an attachment is linked to nothing yet.
        const linked = creating && !attach ? [] : await (await createPlanRead(identity, { domain, nowMs })).itemsLinkedToSession(recordId);
        readiness = readinessOf(session, pickLinkedItem(linked, session)?.item);
      }
    } catch (error) {
      // A plan that cannot be read, now or ever, leaves the readiness out; the session write itself is not in question.
      if (!definitive(error)) { if (error instanceof ApiError) return unknown(error.reason); throw error; }
    }
    result = { ...result, sessionId: recordId, created: creating, readiness, attachment };
  }
  const authority = { authority: 'learning', access: 'user_scoped', recordIds: [recordId], readAt: new Date(nowMs).toISOString() };
  const receipt = await settle({ state: 'applied', recordIds: [recordId], effectiveTarget: { store: 'learning', id: collection }, authority, result,
    ...(result.revision ? { resultingRevision: result.revision } : {}), appliedAt: nowMs, resultCode: 'APPLIED', retryability: 'not_retryable' });
  return { result: { ...replayLearningResult(kind, receipt.result), idempotentReplay: !claim.claimed }, authority: receipt.authority };
}
