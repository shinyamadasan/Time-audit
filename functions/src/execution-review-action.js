// functions/src/execution-review-action.js
//
// TASK-076 — the two Execution Review Log commands (functions/README.md "Execution Review Log"; DECISIONS #58):
//
//   execution_review_save     the FIRST approved review of one waking day (expectedRevision null)
//   execution_review_correct  a whole-day replacement with a required correction note, fenced by expectedRevision (the
//                             head's revision token); it becomes revision n+1 and r<n> stays immutable
//
// One review revision is ONE atomic multi-path PATCH of `uid_<uid>/executionReviews` (head, summary, immutable revision
// copy, task / series index entries, nulls for what a correction dropped) built by the shared TASK-074 model, written with
// a token whose claims name this action, the `execution_review` kind and this date. The rules are the compare-and-set
// REST PATCH lacks: the head must advance by exactly one revision, so two writers that both computed n+1 cannot both
// commit, and no attempt of this action can ever commit over a head it did not read.
//
// Order is load-bearing:
//   1. before any receipt: the account zone (Plan Authority's settings read) and the model's full validation of the
//      review (explicit waking-day date — never "today" —, facts vs ai, vocabularies, verbatim text, caps), so an
//      invalid review never consumes an action ID
//   2. claim/replay the receipt (an applied or rejected action answers from it, never re-executes)
//   3. read the current head: this action's own revision already there proves an earlier attempt applied it; on a
//      takeover whose head is another revision, this action's immutable r<n> copy proves an earlier attempt applied it
//      and a later revision superseded it (applied, with `supersededBy`), and an unreadable revision list is unknown,
//      never a refusal (spec §4.4: only "head == expected" proves "not applied")
//   4. decide (model): save = create, or unchanged for identical content, or CONFLICT review-exists; correct = n+1, or
//      unchanged for identical content (a retry of an applied correction), or STALE_REVISION / NOT_FOUND
//   5. plan snapshots from Plan Authority's read of that day's plan (present, deleted/moved-away and relocated items are
//      all snapshotted; an occurrence outside the day's plan is NOT_FOUND); coverage from its active items
//   6. one PATCH, then the readback decides: the response always comes from what is stored, never from the request
//
// Plans are never written: this module imports no plan writer (authority-boundary.test.js) and the user-scoped
// transport can address only the review node for this date. Logs carry codes only (action-api.js): no review text,
// reason or note is ever logged, and the receipt keeps ids, counts and tokens only.

import { ApiError, ERROR_CODES } from './errors.js';
import { createPlanRead } from './plan-read.js';
import { canonicalRequestHash, classifyExistingReceipt } from './receipts.js';
import { readHeadRecord, reviewApiError } from './execution-review-query.js';
import { buildReviewHead, buildReviewPatch, canonicalReviewHash, decideCorrection, decideSave, deriveReviewState, headMatches,
  isExecutionReviewError, occurrenceKey, validateCorrectionNote, validateReviewInput } from '../shared/execution-review-model.js';

const LEASE_MS = 30_000;
/** Refusals that are facts about the account's authoritative state (not transport uncertainty). */
const DEFINITIVE_REFUSALS = new Set(['NOT_FOUND', 'CONFLICT', 'STALE_REVISION', 'PAST_TARGET_IMMUTABLE', 'FORBIDDEN', 'DOMAIN_LIMIT', 'INVALID_INPUT']);

const pending = () => new ApiError('PENDING_UNKNOWN', 'The execution review outcome is being reconciled. Retry with the same action ID and parameters and a new request ID.',
  { reason: 'review-outcome-unknown' });
const conflict = reason => new ApiError('CONFLICT', 'The action ID is occupied by an incompatible execution review action.', { reason });

/** N-a (TASK-074 re-review): the zone is the ACCOUNT's (`rooms/uid_<uid>/settings/timezone`, read by plan-read), never
 *  a request value, and is spelled canonically before the model stores and hashes it, so `asia/manila` and
 *  `Asia/Manila` are the same review (a retry is `unchanged`, never CONFLICT). plan-read has already validated it. */
export function canonicalAccountZone(timezone) {
  try { return new Intl.DateTimeFormat('en-US', { timeZone: timezone }).resolvedOptions().timeZone; } catch { return timezone; }
}

/** N-c (TASK-074 re-review): a bulk-unknown id must be an ACTIVE item of the day's plan. An item deleted or moved after
 *  the first review (a correction that keeps it) is refused with a message that says what happened and what to do,
 *  at the caller's own index (not the model's sorted one). Ids and states only, never review text. */
export function inactiveUnknownItem(unknownItemIds, planItems, states) {
  const active = new Set(planItems.map(item => item.itemId));
  const index = (Array.isArray(unknownItemIds) ? unknownItemIds : []).findIndex(itemId => !active.has(itemId));
  if (index < 0) return null;
  const itemId = unknownItemIds[index];
  const { planState, moved } = states.get(itemId) ?? { planState: 'absent', moved: false };
  const what = moved ? 'was moved to another day' : planState === 'tombstoned' ? "was deleted from that day's plan"
    : "is not in that day's plan";
  return new ApiError('NOT_FOUND', `An item in unknownItemIds ${what}, so it can no longer be marked unknown for this day. `
    + 'Remove it from unknownItemIds, or review it as a detailed task (a detailed task keeps its plan snapshot).',
  { reason: 'review-unknown-item-not-active', details: { field: `review.facts.unknownItemIds.${index}`, itemId, planState, reason: 'unknown-item-not-active' } });
}

async function modelCall(fn) {
  try { return await fn(); } catch (error) { throw reviewApiError(error); }
}

/** The result of an applied (or unchanged) review, from the record READ BACK. Ids, counts and tokens only: the receipt
 *  that keeps it never copies review text. */
/** N5: a stored revision list is trusted only when it is a plain object that holds the r<n> copy the rules require for
 *  the stored head's revision `n`. Anything else (null, empty, a string, an array, a list without that copy) means the
 *  read cannot prove what was written. */
export function isRevisionList(copies, revision) {
  return Boolean(copies) && typeof copies === 'object' && !Array.isArray(copies)
    && Object.prototype.hasOwnProperty.call(copies, `r${revision}`) && copies[`r${revision}`] != null;
}

function resultFor(record, { actionId, changed, previousRevision, supersededBy }) {
  return {
    actionId, date: record.date, revision: record.revision, revisionToken: record.revisionToken,
    reviewState: deriveReviewState(record), changed, previousRevision,
    // Only when this action's revision was applied and a later revision has since replaced it: the head the caller
    // must read (and fence a correction with) is that later one, never this action's.
    ...(supersededBy ? { supersededBy: { revision: supersededBy.revision, revisionToken: supersededBy.revisionToken } } : {}),
    coverage: { planItemCount: record.coverage.planItemCount, reviewedCount: record.coverage.reviewedCount,
      unreviewedItemIds: record.coverage.unreviewedItemIds, planDisagreements: record.coverage.planDisagreements },
    taskKeys: record.facts.tasks.map(task => ({ itemId: task.occurrence.itemId, taskKey: task.taskKey })),
  };
}

/** A stored result as RTDB returns it (nulls and empty lists pruned), re-materialized to the exact result shape. */
export function replayResult(stored) {
  const coverage = stored?.coverage || {};
  const list = value => (Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : []);
  return { ...stored, previousRevision: stored?.previousRevision ?? null, changed: stored?.changed === true,
    coverage: { planItemCount: coverage.planItemCount ?? 0, reviewedCount: coverage.reviewedCount ?? 0,
      unreviewedItemIds: list(coverage.unreviewedItemIds), planDisagreements: list(coverage.planDisagreements) },
    taskKeys: list(stored?.taskKeys) };
}

async function settle(receipts, identity, actionId, snapshot, update) {
  const receipt = { ...snapshot.value, ...update, updatedAt: update.updatedAt };
  if ((await receipts.compareAndSet(identity.firebaseUid, actionId, receipt, snapshot.etag)) === 'written') return receipt;
  throw pending();
}

/** The plan snapshots of one waking day, keyed by occurrence, plus its active items (coverage). Every stored item of the
 *  day's ONE authoritative plan is snapshotted whatever its state, so an item edited, deleted or moved away after the
 *  day is still reviewable on the day it was planned; an occurrence naming any other plan has no snapshot (NOT_FOUND). */
async function daySnapshots(reader, date) {
  const target = reader.dayTarget(date);
  if (!target) return { snapshots: new Map(), states: new Map(), planItems: [] };
  const plan = await reader.read(target);
  const snapshots = new Map();
  const states = new Map();
  for (const { item, state } of await reader.itemsWithState(target)) {
    snapshots.set(occurrenceKey({ store: target.store, targetId: target.id, itemId: item.id, planDate: date }), { ...item, planState: state });
    states.set(item.id, { planState: state, moved: state === 'relocated' || typeof item.movedToDayId === 'string' });
  }
  return { snapshots, states, planItems: plan.items.map(item => ({ itemId: item.itemId, done: item.done })) };
}

export async function executionReviewAction(identity, { command, domain, receipts, attemptId, nowMs }) {
  const { actionId, actionProvenance, parameters, kind } = command;
  const correcting = kind === 'execution_review_correct';
  const { date } = parameters;

  // 1. Before any receipt: everything the payload and the account's zone decide.
  const reader = await createPlanRead(identity, { domain, nowMs });
  const review = await modelCall(() => validateReviewInput({ date, timezone: canonicalAccountZone(reader.timezone), nowMs, review: parameters.review, approval: parameters.approval }));
  const correctionNote = correcting ? await modelCall(() => validateCorrectionNote(parameters.correctionNote)) : null;
  const contentHash = await canonicalReviewHash(review);

  // 2. The receipt.
  const requestHash = canonicalRequestHash(command);
  const claim = await receipts.claim({ firebaseUid: identity.firebaseUid, actionId, requestHash, kind, attemptId, nowMs, leaseMs: LEASE_MS,
    plannedRecordId: `days/${date}`, plannedTarget: { store: 'executionReviews', id: date },
    authorizationContext: { actorRef: actionProvenance.actorRef, requiredScope: 'chronasense:review.write',
      grantedScopes: identity.scopes, serviceIdentity: 'chronasense-plugin-worker-v1' },
    actionProvenanceRefs: { sourceKind: actionProvenance.sourceKind, capturedAt: actionProvenance.capturedAt } });
  let snapshot = await receipts.readWithEtag(identity.firebaseUid, actionId);
  if (!snapshot.value) throw pending();
  const existing = snapshot.value;
  if (existing.requestHash !== requestHash || existing.kind !== kind) {
    throw new ApiError('IDEMPOTENCY_CONFLICT', 'This action ID was used for a different command.', { reason: 'action-id-reuse' });
  }
  if (existing.plannedTarget?.store !== 'executionReviews' || existing.plannedTarget?.id !== date) throw conflict('receipt-record-id-mismatch');
  if (existing.state === 'applied') return { result: { ...replayResult(existing.result), idempotentReplay: true }, authority: existing.authority };
  if (existing.state === 'rejected') {
    // The same definite answer as the first time: nothing was written by this action, so a NEW action ID may be used.
    if (!Object.hasOwn(ERROR_CODES, existing.resultCode) || !DEFINITIVE_REFUSALS.has(existing.resultCode) || typeof existing.resultMessage !== 'string') {
      throw conflict('terminal-receipt');
    }
    throw new ApiError(existing.resultCode, existing.resultMessage, { reason: 'terminal-rejection',
      ...(existing.resultDetails && typeof existing.resultDetails === 'object' ? { details: existing.resultDetails } : {}) });
  }
  if (['conflict', 'needs_user_decision'].includes(existing.state)) throw conflict('terminal-receipt');
  if (!['started', 'pending_unknown'].includes(existing.state)) throw conflict('malformed-receipt-state');
  if (!claim.claimed) {
    if (classifyExistingReceipt(existing, { requestHash, nowMs }) === 'lease_active') throw pending();
    const takeover = { ...existing, attemptId, leaseAcquiredAt: nowMs, leaseExpiresAt: nowMs + LEASE_MS, updatedAt: nowMs };
    if ((await receipts.compareAndSet(identity.firebaseUid, actionId, takeover, snapshot.etag)) !== 'written') throw pending();
    snapshot = await receipts.readWithEtag(identity.firebaseUid, actionId);
  }
  if (snapshot.value?.attemptId !== attemptId || snapshot.value.requestHash !== requestHash) throw pending();

  const unknown = async () => {
    await settle(receipts, identity, actionId, snapshot, { state: 'pending_unknown', leaseExpiresAt: nowMs, updatedAt: nowMs });
    throw pending();
  };
  /** `definitive`: the refusal is decided by the stored head, which the rules make the only base any attempt of this
   *  action could ever have written over (a write is accepted only as exactly head+1), so no earlier attempt can still
   *  commit. A refusal decided by the plan is terminal only on this action's FIRST attempt: after a takeover an earlier
   *  attempt that saw another plan state may still commit, so the outcome stays unknown (same-action retry only). */
  const refuse = async (error, { definitive }) => {
    if (!claim.claimed && !definitive) return unknown();
    await settle(receipts, identity, actionId, snapshot, { state: 'rejected', resultCode: error.code, resultMessage: error.message,
      ...(error.details ? { resultDetails: error.details } : {}), retryability: 'not_retryable', updatedAt: nowMs });
    throw error;
  };
  const markConflict = async error => {
    await settle(receipts, identity, actionId, snapshot, { state: 'conflict', resultCode: 'CONFLICT', retryability: 'not_retryable', updatedAt: nowMs });
    throw error;
  };
  const readHead = async () => {
    try { return (await readHeadRecord(await domain.readExecutionReviewHead(identity, date)))?.record ?? null; }
    catch (error) {
      if (error?.code === 'CONFLICT') return markConflict(error); // a malformed stored head: never overwritten
      return unknown();
    }
  };
  const applied = async (record, { changed, previousRevision, supersededBy }) => {
    const result = resultFor(record, { actionId, changed, previousRevision, supersededBy });
    const authority = { authority: 'execution_review_log', access: 'user_scoped', date, recordIds: [`days/${date}`], readAt: new Date(nowMs).toISOString() };
    const receipt = await settle(receipts, identity, actionId, snapshot, { state: 'applied', recordIds: [`days/${date}`],
      effectiveTarget: { store: 'executionReviews', id: date }, authority, result, resultingRevision: record.revisionToken,
      appliedAt: nowMs, updatedAt: nowMs, resultCode: 'APPLIED', retryability: 'not_retryable' });
    return { result: { ...replayResult(receipt.result), idempotentReplay: !claim.claimed }, authority: receipt.authority };
  };

  // 3. The current head. This action's own content already there: an earlier attempt applied it (a lost response).
  const current = await readHead();
  if (current && current.provenance.actionId === actionId && current.contentHash === contentHash) {
    return applied(current, { changed: true, previousRevision: current.correction?.previousRevision ?? null });
  }
  if (!claim.claimed && current) {
    // M1 (TASK-076 review): an earlier attempt may have committed its revision, lost the answer (PENDING_UNKNOWN), and
    // been superseded by another session's later revision before this retry. Its immutable r<n> copy proves it: the
    // answer is applied (and superseded), never a CONFLICT / STALE_REVISION refusal that a receipt would replay forever.
    // The revision list is bounded (LIMITS.revisions copies of one day). A first attempt (claim.claimed) has no earlier
    // attempt, so it never pays this read.
    let own = null;
    try {
      const copies = await domain.readExecutionReviewRevisions(identity, date);
      // N5 (TASK-076 re-review): a head exists, so the rules guarantee its own immutable r<n> copy exists too. A list that
      // is missing, not an object, or lacks that copy is not a trustworthy record of what was written: unknown, never a
      // definite refusal.
      if (!isRevisionList(copies, current.revision)) return unknown();
      for (const raw of Object.values(copies)) {
        const record = (await readHeadRecord(raw))?.record ?? null;
        if (record && record.provenance.actionId === actionId && record.contentHash === contentHash) { own = record; break; }
      }
    } catch { return unknown(); } // unreadable or malformed: whether this action applied is not known, so never a refusal
    if (own) return applied(own, { changed: true, previousRevision: own.correction?.previousRevision ?? null, supersededBy: current });
  }

  // 4. Decide against the head.
  let decision;
  try {
    decision = correcting ? decideCorrection({ existingHead: current, expectedRevision: command.expectedRevision, contentHash })
      : decideSave({ existingHead: current, contentHash });
  } catch (error) {
    if (isExecutionReviewError(error)) return refuse(reviewApiError(error), { definitive: true });
    throw error;
  }
  if (decision.kind === 'unchanged') return applied(current, { changed: false, previousRevision: null });
  const previousHead = decision.previousHead ?? null;

  // 5. Plan snapshots and the new head.
  let head;
  try {
    const { snapshots, states, planItems } = await daySnapshots(reader, date);
    // The CALLER's list (validation sorts it), so a refusal names the caller's own index; null exactly when the
    // validated list is null.
    const inactive = inactiveUnknownItem(parameters.review.facts.unknownItemIds ?? null, planItems, states);
    if (inactive) throw inactive;
    head = await buildReviewHead({ review, snapshots, planItems, revision: decision.revision, previousHead, correctionNote,
      provenance: { sourceKind: actionProvenance.sourceKind, actorRef: actionProvenance.actorRef, actionId, capturedAt: actionProvenance.capturedAt }, nowMs });
  } catch (error) {
    const typed = reviewApiError(error);
    if (typed instanceof ApiError && DEFINITIVE_REFUSALS.has(typed.code)) return refuse(typed, { definitive: false });
    return unknown();
  }

  // 6. One atomic PATCH; whatever it answered, the readback decides.
  let refused = null;
  try { await domain.patchExecutionReview(identity, { actionId, date, patch: buildReviewPatch(previousHead, head) }); }
  catch (error) {
    // N3: any other error (an authority-boundary fault, a token-mint failure with another code) propagates with the
    // receipt still `started`. That fails closed: the lease expires (LEASE_MS) and a same-action retry takes it over,
    // and step 3 then decides from what is stored.
    if (error?.code === 'FORBIDDEN') refused = error;
    else if (error?.code !== 'RETRYABLE_TRANSPORT') throw error;
  }
  const stored = await readHead();
  const previousRevision = previousHead?.revision ?? null;
  let mine = stored && headMatches(stored, head) ? stored : null;
  if (!mine && stored && stored.revision > head.revision) {
    // A later revision already replaced ours: the immutable copy of our revision proves what was written.
    try {
      const copies = await domain.readExecutionReviewRevisions(identity, date);
      // N5: a later head exists, so the r<n> copy of our revision number must exist; without it nothing is proven.
      if (!isRevisionList(copies, head.revision)) return unknown();
      const copy = (await readHeadRecord(copies[`r${head.revision}`]))?.record ?? null;
      if (copy && headMatches(copy, head)) mine = copy;
    } catch { return unknown(); }
  }
  if (mine) return applied(mine, { changed: mine.provenance.actionId === actionId, previousRevision });
  if (refused) {
    if (stored && stored.revisionToken !== current?.revisionToken) {
      // Another revision committed first (the rules' compare-and-set): identical content is the same review; anything
      // else is the same answer a fresh read would have given.
      if (stored.contentHash === contentHash) return applied(stored, { changed: false, previousRevision: null });
      return refuse(correcting
        ? new ApiError('STALE_REVISION', 'The execution review has changed since it was read.', { reason: 'review-stale-revision', details: { field: 'expectedRevision', revisionToken: stored.revisionToken, reason: 'stale-revision' } })
        : new ApiError('CONFLICT', 'An execution review already exists for this date.', { reason: 'review-review-exists', details: { field: 'date', revisionToken: stored.revisionToken, reason: 'review-exists' } }),
      { definitive: true });
    }
    // The rules refused this write with no concurrent revision: nothing was written.
    return refuse(refused, { definitive: false });
  }
  // A lost or failed response with our revision not stored: it may still land, so only the same action may retry.
  return unknown();
}
