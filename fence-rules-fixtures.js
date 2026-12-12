// fence-rules-fixtures.js
//
// Test-only (never loaded by index.html). The wire-shaped fixtures every rules suite
// shares: a capture, its (fenced) claim/promotion, and a fenced plan item, per physical
// store, built from the REAL contract (plan-item-origin.js's physicalTargetKey), never
// from guessed strings.

import { ROOM, token } from './rtdb-emulator-support.js';
import { FENCE_REMOTE_PATHS, physicalTargetKey } from './plan-item-origin.js';

export const T = 1790816400000;
export const CAPTURE = 'bfence1';
export const ITEM_ID = `bdp1|${CAPTURE}`;

const OP_DAY = 'odv1:rev-a1:Asia/Manila:2026-10-03';
const OP_OTHER = 'odv1:rev-a1:Asia/Manila:2026-10-04';

/** Per store: the plan target id, its physical key, a sibling target (a different day), and the
 *  paths of the ordinary plan record and of the fence collection. */
export const STORES = {
  calendar: { store: 'calendar', targetId: 'cal1:2026-10-03', otherId: 'cal1:2026-10-04', plans: 'calendarPlans' },
  legacy: { store: 'legacy', targetId: '2026-10-03', otherId: '2026-10-04', plans: 'plans' },
  operational: { store: 'operational', targetId: OP_DAY, otherId: OP_OTHER, plans: 'operationalPlans' },
};
for (const def of Object.values(STORES)) {
  def.key = physicalTargetKey(def.store, def.targetId);
  def.otherKey = physicalTargetKey(def.store, def.otherId);
  def.fence = FENCE_REMOTE_PATHS[def.store];
  def.planAt = `${ROOM}/${def.plans}/${def.key}`;
  def.fenceAt = key => `${ROOM}/${def.fence}/${key}/${ITEM_ID}`;
  def.itemAt = def.fenceAt(def.key);
}

export const captureAt = (id = CAPTURE) => `${ROOM}/brainDump/${id}`;

/** A claim carrying the physical location (a fenced, post-fence claim). */
export const claim = (def, extra = {}) => ({
  type: 'do-today', store: def.store, targetId: def.targetId, targetKey: def.key, planItemId: ITEM_ID, when: '', claimedAt: T + 1, claimedBy: 'd', ...extra,
});
/** A pre-fence claim (no targetKey), exactly what a cf43080 client writes. */
export const legacyClaim = (def, extra = {}) => ({
  type: 'do-today', store: def.store, targetId: def.targetId, planItemId: ITEM_ID, when: '', claimedAt: T + 1, claimedBy: 'old', ...extra,
});
export const promotion = (def, extra = {}) => ({
  type: 'do-today', store: def.store, targetId: def.targetId, targetKey: def.key, planItemId: ITEM_ID, intentRecorded: true, when: '', promotedAt: T + 3, ...extra,
});
export const capture = (extra = {}) => ({
  schemaVersion: 2, id: CAPTURE, text: 'x', createdAt: T, updatedAt: T, updatedBy: 'd', status: 'triaged', important: true, urgent: false, triagedAt: T, reopenCount: 0, ...extra,
});
export const promotedCapture = (def, extra = {}) => capture({ status: 'promoted', disposedAt: T + 3, promotion: promotion(def), ...extra });
export const expired = (def, extra = {}) => ({ ...claim(def), expiredAt: T + 6, expiredBy: 'b', ...extra });

export const origin = (def, extra = {}) => ({ v: 2, claimEpoch: 0, type: 'do-today', store: def.store, targetKey: def.key, ...extra });
export const fencedItem = (def, extra = {}) => {
  const { origin: originExtra, ...fields } = extra;
  return { id: ITEM_ID, task: 'x', when: '', done: false, updatedAt: T, updatedBy: 'd', kind: 'task', brainDumpOrigin: origin(def, originExtra), ...fields };
};
export const ordinary = { id: 'pnormal1', task: 'ordinary', when: '', done: false, updatedAt: T, updatedBy: 'd' };
export const planRecord = items => ({ items, updatedAt: T, updatedBy: 'd' });

// ── Action API plan items (TASK-011, DECISIONS #37) ─────────────────────────
export const ACTION_A = 'act1_0b8f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4';
export const ACTION_B = 'act1_1c9a2d3e-4f5a-4b6c-9d7e-8f9012a3b4c5';
export const ACTION_PLAN = STORES.calendar.targetId;
export const ACTION_OTHER_PLAN = STORES.calendar.otherId;
export const actionItemId = actionId => `api1_${actionId.slice(5)}`;
export const actionItemAt = (actionId = ACTION_A, planId = ACTION_PLAN) => `${ROOM}/${FENCE_REMOTE_PATHS.calendar}/${planId}/${actionItemId(actionId)}`;
/** The backend's action-scoped owner token: exactly the claims the Function mints for one plan_create. */
export const planActionToken = (actionId = ACTION_A, { target = ACTION_PLAN, kind = 'plan_create', uid = 'alice' } = {}) => token(uid,
  { chronasenseActionId: actionId, ...(kind === null ? {} : { chronasenseActionKind: kind }), ...(target === null ? {} : { chronasenseActionTarget: target }) });
export const actionItem = (extra = {}) => ({
  id: actionItemId(ACTION_A), task: 'Gym', when: '18:00', whenTz: 'Asia/Manila', durationMinutes: 60, done: false,
  updatedAt: T, updatedBy: 'actor1:test', kind: 'task', creationActionId: ACTION_A, ...extra,
});
export const authorityFact = { schemaVersion: 1, id: 'fact1', activatedAtMs: T, timezone: 'Asia/Manila', activationDate: '2026-10-01', deviceId: 'd' };
export const seedCalendarAuthority = db => db.seed(`${ROOM}/calendarPlanAuthority/fact1`, authorityFact);

// ── TASK-012 api1_ cross-day move (DECISIONS #38): the exact claims the Function mints for one plan_move, and the one
// atomic multi-path update (source tombstone + destination copy) it sends to rooms/<room>/calendarPlanFences.
export const MOVE_ACTION = 'act1_2d0b3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
export const FENCES_AT = `${ROOM}/${FENCE_REMOTE_PATHS.calendar}`;
export const moveToken = ({ actionId = MOVE_ACTION, source = ACTION_PLAN, target = ACTION_OTHER_PLAN, item = actionItemId(ACTION_A),
  kind = 'plan_move', uid = 'alice' } = {}) => token(uid, { chronasenseActionId: actionId,
  chronasenseActionKind: kind, chronasenseActionTarget: target, chronasenseActionSource: source, chronasenseActionItem: item });
/** R1 move lock on the source child. `at` is the lock write's server timestamp; seeds use the emulator's wall clock. */
export const moveLock = ({ actionId = MOVE_ACTION, destination = ACTION_OTHER_PLAN, at = Date.now() } = {}) => ({ actionId, destination, at });
export const SERVER_TIME = { '.sv': 'timestamp' };
/** The source as the Function leaves it after its conditional lock write: the exact item plus this action's lock. */
export const lockedItem = (extra = {}, lock = {}) => actionItem({ moveLock: moveLock(lock), ...extra });
export const relocation = (extra = {}) => ({ schemaVersion: 1, sequence: 1, fromDayId: ACTION_PLAN, toDayId: ACTION_OTHER_PLAN,
  updatedBy: MOVE_ACTION, updatedAt: T + 50, ...extra });
/** The move's multi-path body. Overrides edit one end (or `omitSource`/`omitDestination` drop it). */
export const movePatch = ({ source = {}, destination = {}, reloc = {}, from = ACTION_PLAN, to = ACTION_OTHER_PLAN, omitSource = false, omitDestination = false } = {}) => {
  const moved = relocation({ fromDayId: from, toDayId: to, ...reloc });
  const id = actionItemId(ACTION_A);
  return {
    ...(omitSource ? {} : { [`${from}/${id}`]: actionItem({ deleted: true, movedToDayId: to, relocationRevision: moved, updatedAt: T + 50, updatedBy: MOVE_ACTION, ...source }) }),
    ...(omitDestination ? {} : { [`${to}/${id}`]: actionItem({ relocationRevision: moved, updatedAt: T + 50, updatedBy: MOVE_ACTION, ...destination }) }),
  };
};

// ── Execution Review Log (TASK-075, DECISIONS #57) ──────────────────────────
// Every review write here is produced by the REAL TASK-074 model (validateReviewInput -> buildReviewHead ->
// buildReviewPatch), so the rules are proven against exactly the multi-path update the backend sends.
export const REVIEW_DATE = '2026-12-12';
export const REVIEW_OTHER_DATE = '2026-12-11';
export const REVIEW_NOW = Date.parse('2026-12-13T09:00:00+08:00');
export const REVIEW_ACTION = 'act1_3e1c4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f60';
export const REVIEW_ACTION_B = 'act1_4f2d5a6b-7c8d-4e9f-8a0b-2c3d4e5f6071';
export const reviewsAt = (uid = 'alice') => `uid_${uid}/executionReviews`;
/** The backend's execution_review action token: exactly the claims the Function mints for one review write of one date. */
export const reviewToken = ({ actionId = REVIEW_ACTION, date = REVIEW_DATE, kind = 'execution_review', uid = 'alice' } = {}) => token(uid,
  { chronasenseActionId: actionId, ...(kind === null ? {} : { chronasenseActionKind: kind }), ...(date === null ? {} : { chronasenseActionTarget: date }) });
const reviewOcc = (itemId, date) => ({ store: 'calendar', targetId: `cal1:${date}`, itemId, planDate: date });
/** A complete user-approved review of one waking day (facts + ai); `note` makes two reviews' content differ. */
export const sampleReview = ({ date = REVIEW_DATE, note = 'Slept late; the morning slipped.' } = {}) => ({
  facts: {
    sleep: { plannedBedtime: { localTime: '23:00', dayOffset: 0 }, actualWakeAt: `${date}T07:05:00+08:00` },
    wakeToPriority: { minutes: 95, basis: 'user_reported' },
    reflection: note,
    obstacles: ['Late start after poor sleep'],
    correctiveActions: [],
    completeness: 'complete',
    tasks: [
      { occurrence: reviewOcc('p_draft', date), status: 'missed', actualMinutes: 0, userReason: 'I kept answering messages.', rootCauses: ['distraction', 'unclear_next_action'],
        disposition: { kind: 'rescheduled', note: 'Moved to Monday' } },
      { occurrence: reviewOcc('p_gym', date), status: 'completed', seriesKey: 'morning-workout' },
    ],
    unplanned: [{ id: 'u1_aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', title: "Fixed partner's laptop", actualMinutes: 40 }],
  },
  ai: { summary: 'Sleep debt delayed the priority.', recommendations: ['Protect a no-chat block after wake'] },
});
/**
 * One revision exactly as the backend writes it: the head and the ONE multi-path update relative to
 * uid_<uid>/executionReviews (head + summary + revision copy + task/series index changes, nulls included).
 * @returns {Promise<{head:object, patch:Record<string, object|null>}>}
 */
export async function reviewWrite({ previous = null, review, date = REVIEW_DATE, actionId = REVIEW_ACTION, correctionNote = 'Wake time corrected', nowMs = REVIEW_NOW } = {}) {
  const model = await import('./execution-review-model.js');
  const normalized = model.validateReviewInput({ date, timezone: 'Asia/Manila', nowMs, review: review ?? sampleReview({ date }), approval: { approvedByUser: true, approvedVia: 'conversation' } });
  const snapshots = new Map(normalized.facts.tasks.map(task => [model.occurrenceKey(task.occurrence),
    { task: `Title of ${task.occurrence.itemId.slice(-60)}`, kind: 'task', when: '09:00', whenDayOffset: 0, whenTz: 'Asia/Manila', durationMinutes: 90, done: false, planState: 'present' }]));
  const head = await model.buildReviewHead({
    review: normalized, snapshots,
    planItems: [...normalized.facts.tasks.map(task => task.occurrence.itemId), ...(normalized.facts.unknownItemIds || []), 'p_unreviewed'].map(itemId => ({ itemId, done: false })),
    revision: previous ? previous.revision + 1 : 1, previousHead: previous, correctionNote: previous ? correctionNote : null,
    provenance: { sourceKind: 'chatgpt_plugin', actorRef: 'actor1:test', actionId, capturedAt: '2026-12-12T16:40:12.000Z' }, nowMs,
  });
  return { head, patch: model.buildReviewPatch(previous, head) };
}
