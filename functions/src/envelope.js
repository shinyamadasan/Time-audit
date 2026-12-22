// functions/src/envelope.js
//
// The §5 query envelope, strictly: exactly { contractVersion: 1, requestId, kind, parameters }, nothing else at
// either level. Account, UID, room, path or subject are never parameters, so there is no field through which a
// caller could name them. Commands use the separate strict create envelope and route below.

import { JsonInputError, strictParseJson } from './canonical-json.js';
import { ApiError } from './errors.js';
import { createHash } from 'node:crypto';
import { ACTION_ID } from './command-identity.js';
import { calendarItemInstants, parseCalendarPlanId, validateCalendarPlanItem } from '../shared/calendar-plan-model.js';
import { canonicalizeOperationalDayTimezone, validOperationalDayTimezone } from '../shared/personal-day-boundary-model.js';
import { validPlanDate, validPlanItemDuration, validPlanItemTime } from '../shared/plan-tomorrow-model.js';

/** command kind -> the write scope it requires. Exactly one user-intended mutation per command. */
export const COMMAND_KINDS = Object.freeze({
  brain_dump_add: Object.freeze({ scope: 'chronasense:brain-dump.write' }),
  plan_create: Object.freeze({ scope: 'chronasense:plan.write' }),
  // TASK-012: semantic mutations of ONE existing plan item (docs/CHRONASENSE_ACTION_API_V1.md §10, DECISIONS #38).
  plan_set_completion: Object.freeze({ scope: 'chronasense:plan.write', mutation: true }),
  plan_edit: Object.freeze({ scope: 'chronasense:plan.write', mutation: true }),
  plan_move: Object.freeze({ scope: 'chronasense:plan.write', mutation: true }),
  plan_delete: Object.freeze({ scope: 'chronasense:plan.write', mutation: true }),
  // TASK-076: the Execution Review Log (DECISIONS #58). A save creates a waking day's first review (no prior state:
  // expectedRevision null); a correction replaces it whole, fenced by the head's revision token.
  execution_review_save: Object.freeze({ scope: 'chronasense:review.write', review: true }),
  execution_review_correct: Object.freeze({ scope: 'chronasense:review.write', review: true, correction: true }),
  // TASK-088: Learning Plans and learning sessions (DECISIONS #66). Creating has no prior state (expectedRevision null);
  // changing an existing plan or session names the `lrn1:` revision its caller read.
  learning_plan_upsert: Object.freeze({ scope: 'chronasense:learning.write', learning: true }),
  learning_session_prepare: Object.freeze({ scope: 'chronasense:learning.write', learning: true }),
  learning_session_record_outcome: Object.freeze({ scope: 'chronasense:learning.write', learning: true }),
});
/** A learning plan or session revision exactly as the learning reads return it (learning-query.js learningRevision). */
const LEARNING_REVISION = /^lrn1:[A-Za-z0-9_-]{43}$/;
/** An execution review revision token exactly as the review reads return it (execution-review-model.js REVISION_TOKEN_RE). */
const REVIEW_REVISION = /^err1:[1-9]\d{0,2}:[A-Za-z0-9_-]{43}$/;
/** An item revision exactly as get_plan/get_item return it (`rev1:` + base64url SHA-256). */
const ITEM_REVISION = /^rev1:[A-Za-z0-9_-]{43}$/;
/** A stable plan item id as a single RTDB key segment: never a path, never a Firebase-reserved character. */
const PLAN_ITEM_ID = /^[^./#$[\]\x00-\x1f\x7f]{1,200}$/;
/** The plan task editor's own title bound (planning-continuity-ui.js maxlength). */
export const PLAN_TITLE_MAX = 200;

/** kind -> { scope, parameter keys } */
export const QUERY_KINDS = Object.freeze({
  get_brain_dump: Object.freeze({ scope: 'chronasense:read', parameters: Object.freeze([]) }),
  get_today: Object.freeze({ scope: 'chronasense:read', parameters: Object.freeze([]) }),
  get_plan: Object.freeze({ scope: 'chronasense:read', parameters: Object.freeze(['target']) }),
  get_item: Object.freeze({ scope: 'chronasense:read', parameters: Object.freeze(['source', 'id', 'target']) }),
  get_intelligence: Object.freeze({ scope: 'chronasense:read', parameters: Object.freeze([]) }),
  // TASK-076: Execution Review Log reads (D2: the existing read scope). Every one names its date(s) explicitly.
  get_execution_review: Object.freeze({ scope: 'chronasense:read', parameters: Object.freeze(['date', 'includeRevisions']) }),
  get_execution_reviews: Object.freeze({ scope: 'chronasense:read', parameters: Object.freeze(['fromDate', 'toDate']) }),
  get_task_review_history: Object.freeze({ scope: 'chronasense:read',
    parameters: Object.freeze(['beforeDate', 'itemId', 'limit', 'seriesKey', 'target', 'taskKey']) }),
  // TASK-088: Learning Plans and learning sessions (the existing read scope).
  get_learning: Object.freeze({ scope: 'chronasense:read', parameters: Object.freeze(['phaseId', 'planId']) }),
  get_learning_session: Object.freeze({ scope: 'chronasense:read', parameters: Object.freeze(['sessionId']) }),
});
const ENVELOPE_KEYS = ['contractVersion', 'kind', 'parameters', 'requestId'];

const invalid = (message, reason) => new ApiError('INVALID_INPUT', message, { reason });

/** @returns {{kind:string, parameters:object, scope:string}} */
export function parseQueryEnvelope(rawBody, { requestId }) {
  let body;
  try { body = strictParseJson(rawBody); } catch (error) {
    if (error instanceof JsonInputError) throw invalid(`Malformed request body: ${error.message}.`, 'malformed-json');
    throw error;
  }
  const keys = Object.keys(body).sort();
  if (keys.length !== ENVELOPE_KEYS.length || keys.some((key, i) => key !== ENVELOPE_KEYS[i])) throw invalid('The envelope must contain exactly contractVersion, requestId, kind and parameters.', 'envelope-fields');
  if (body.contractVersion !== 1) throw invalid('contractVersion must be 1.', 'contract-version');
  // The body's requestId is the one the HMAC covered in the header; they must be the same attempt.
  if (body.requestId !== requestId) throw invalid('requestId does not match the authenticated request.', 'request-id-mismatch');
  if (typeof body.kind !== 'string' || !Object.hasOwn(QUERY_KINDS, body.kind)) throw invalid('Unsupported kind.', 'unsupported-kind');
  const spec = QUERY_KINDS[body.kind];
  const { parameters } = body;
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) throw invalid('parameters must be an object.', 'parameters-type');
  const unknown = Object.keys(parameters).filter(key => !spec.parameters.includes(key));
  if (unknown.length) throw invalid('Unknown parameters.', 'unknown-parameters');
  if (body.kind === 'get_plan' && Object.hasOwn(parameters, 'target') && !validTarget(parameters.target)) throw invalid('Invalid plan target.', 'plan-target');
  if (body.kind === 'get_item') {
    if (!['brain_dump', 'plan'].includes(parameters.source) || typeof parameters.id !== 'string' || !parameters.id || parameters.id.length > 500) throw invalid('A supported source and stable item ID are required.', 'item-identity');
    if (parameters.source === 'plan' ? !validTarget(parameters.target) : Object.hasOwn(parameters, 'target')) throw invalid('Plan items require an exact target; captures do not take one.', 'item-target');
  }
  if (body.kind === 'get_execution_review') {
    if (!validReviewDate(parameters.date)) throw invalid('An explicit waking-day date (YYYY-MM-DD) is required.', 'review-date');
    if (Object.hasOwn(parameters, 'includeRevisions') && !['none', 'list'].includes(parameters.includeRevisions)) throw invalid('includeRevisions must be none or list.', 'review-include-revisions');
  }
  if (body.kind === 'get_execution_reviews' && (!validReviewDate(parameters.fromDate) || !validReviewDate(parameters.toDate))) {
    throw invalid('Explicit fromDate and toDate (YYYY-MM-DD) are required.', 'review-date');
  }
  if (body.kind === 'get_task_review_history') taskHistoryParameters(parameters);
  if (body.kind === 'get_learning') {
    for (const key of ['planId', 'phaseId']) if (Object.hasOwn(parameters, key)) learningId(parameters[key], key);
    if (Object.hasOwn(parameters, 'phaseId') && !Object.hasOwn(parameters, 'planId')) throw invalid('A phaseId is only valid with a planId.', 'learning-phase-id');
  }
  if (body.kind === 'get_learning_session') learningId(parameters.sessionId, 'sessionId');
  return { kind: body.kind, parameters, scope: spec.scope };
}

/** A real calendar date `YYYY-MM-DD`. validPlanDate THROWS (RangeError) for an impossible month; that is a refusal here. */
function validReviewDate(value) {
  try { return typeof value === 'string' && validPlanDate(value); } catch { return false; }
}

/** TASK-076: exactly ONE selector — a task key, a plan item (its carry wrappers are unwrapped to the task's root id;
 *  an optional exact target reads the item's own carriedFromId), or a series key — plus an optional page. */
function taskHistoryParameters(parameters) {
  const selectors = ['taskKey', 'itemId', 'seriesKey'].filter(key => Object.hasOwn(parameters, key));
  if (selectors.length !== 1) throw invalid('Name exactly one of taskKey, itemId or seriesKey.', 'review-history-selector');
  if (Object.hasOwn(parameters, 'taskKey') && (typeof parameters.taskKey !== 'string' || !/^tk1_[A-Za-z0-9_-]{43}$/.test(parameters.taskKey))) {
    throw invalid('Invalid task key.', 'review-task-key');
  }
  if (Object.hasOwn(parameters, 'itemId') && (typeof parameters.itemId !== 'string' || !parameters.itemId || parameters.itemId.length > 1024)) {
    throw invalid('A plan item ID is required.', 'review-item-id');
  }
  if (Object.hasOwn(parameters, 'target') && (!Object.hasOwn(parameters, 'itemId') || !validTarget(parameters.target))) {
    throw invalid('A target is only valid with an itemId, as an exact plan target.', 'review-history-target');
  }
  if (Object.hasOwn(parameters, 'seriesKey') && (typeof parameters.seriesKey !== 'string' || !parameters.seriesKey || parameters.seriesKey.length > 200)) {
    throw invalid('A series key is required.', 'review-series-key');
  }
  if (Object.hasOwn(parameters, 'limit') && !Number.isSafeInteger(parameters.limit)) throw invalid('limit must be a whole number.', 'review-history-limit');
  if (Object.hasOwn(parameters, 'beforeDate') && !validReviewDate(parameters.beforeDate)) throw invalid('beforeDate must be YYYY-MM-DD.', 'review-date');
}

function validTarget(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).sort().join(',') === 'id,store'
    && ['calendar', 'legacy', 'operational'].includes(value.store)
    && typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 500;
}

export function actionActorRef(subject) {
  return `actor1:${createHash('sha256').update(`chronasense-action-actor-v1\n${subject}`, 'utf8').digest('base64url')}`;
}

/** A single structured create command. Transport requestId changes on retry; every other field remains semantic. */
export function parseCreateEnvelope(rawBody, { requestId, subject }) {
  let body;
  try { body = strictParseJson(rawBody); }
  catch (error) { if (error instanceof JsonInputError) throw invalid('Malformed command body.', 'malformed-json'); throw error; }
  const fields = ['actionId', 'actionProvenance', 'contractVersion', 'expectedRevision', 'kind', 'parameters', 'requestId'];
  if (Object.keys(body).sort().join(',') !== fields.join(',') || body.contractVersion !== 1 || body.requestId !== requestId
    || typeof body.kind !== 'string' || !Object.hasOwn(COMMAND_KINDS, body.kind) || typeof body.actionId !== 'string' || !ACTION_ID.test(body.actionId)
    // A create has no prior state; a mutation names exactly the item revision its caller read.
    || (COMMAND_KINDS[body.kind].mutation ? typeof body.expectedRevision !== 'string' || !ITEM_REVISION.test(body.expectedRevision)
      // TASK-076: a review correction names the head revision token its caller read; a save has no prior state.
      : COMMAND_KINDS[body.kind].correction ? typeof body.expectedRevision !== 'string' || !REVIEW_REVISION.test(body.expectedRevision)
        // TASK-088: whether a learning command creates or changes is in its parameters; learningParameters decides.
        : COMMAND_KINDS[body.kind].learning ? body.expectedRevision !== null && (typeof body.expectedRevision !== 'string' || !LEARNING_REVISION.test(body.expectedRevision))
          : body.expectedRevision !== null)) {
    throw invalid('Unsupported or malformed command.', 'command-envelope');
  }
  const parameters = COMMAND_KINDS[body.kind].mutation ? planMutationParameters(body.kind, body.parameters)
    : COMMAND_KINDS[body.kind].review ? reviewParameters(body.kind, body.parameters)
      : COMMAND_KINDS[body.kind].learning ? learningParameters(body.kind, body.parameters, body.expectedRevision)
      : body.kind === 'plan_create' ? planCreateParameters(body.parameters) : brainDumpParameters(body.parameters);
  return { contractVersion: 1, actionId: body.actionId, kind: body.kind,
    parameters, expectedRevision: body.expectedRevision, actionProvenance: actionProvenance(body, subject) };
}

const MUTATION_KEYS = Object.freeze({
  plan_set_completion: ['completed', 'itemId', 'target'],
  plan_edit: ['clearSchedule', 'durationMinutes', 'itemId', 'target', 'time', 'title'],
  plan_move: ['destination', 'durationMinutes', 'itemId', 'target', 'time'],
  plan_delete: ['itemId', 'target'],
});

/** An exact calendar plan target. Other stores are a typed domain limit, exactly as for plan_create. */
function calendarTarget(target, what = 'plan target') {
  if (!target || typeof target !== 'object' || Array.isArray(target) || Object.keys(target).sort().join(',') !== 'id,store'
    || typeof target.store !== 'string' || typeof target.id !== 'string') throw invalid(`An exact ${what} is required.`, 'plan-target');
  if (target.store !== 'calendar') {
    throw new ApiError('DOMAIN_LIMIT', 'Conversational plan actions support calendar-day plans only.',
      { reason: 'plan-store-unsupported', details: { supportedStores: ['calendar'] } });
  }
  const date = parseCalendarPlanId(target.id);
  if (!date || target.id !== `cal1:${date}`) throw invalid('Invalid calendar plan identity.', 'plan-target');
  return { store: 'calendar', id: target.id };
}

/** TASK-036 (DECISIONS #41): plan_set_completion's target — an exact calendar plan, or the exact legacy plan
 *  (`YYYY-MM-DD`) get_today returns for an account that never cut over. Every other mutation stays calendar-only. */
function completionTarget(target) {
  if (target?.store !== 'legacy') {
    if (typeof target?.store === 'string' && target.store !== 'calendar') {
      throw new ApiError('DOMAIN_LIMIT', 'Conversational task completion supports calendar-day and legacy plans only.',
        { reason: 'plan-store-unsupported', details: { supportedStores: ['calendar', 'legacy'] } });
    }
    return calendarTarget(target);
  }
  if (Object.keys(target).sort().join(',') !== 'id,store' || !validPlanDate(target.id)) throw invalid('Invalid legacy plan identity.', 'plan-target');
  return { store: 'legacy', id: target.id };
}

/** TASK-038 (DECISIONS #42): plan_move's two ends — both calendar plans, or both legacy plans of an account that never
 *  cut over. A legacy move keeps the item's own time and length (no retime), exactly as the app's legacy move does. */
function moveTargets(parameters) {
  if (parameters.target?.store !== 'legacy') return { target: calendarTarget(parameters.target), destination: calendarTarget(parameters.destination, 'destination plan') };
  const target = completionTarget(parameters.target);
  if (parameters.destination?.store !== 'legacy') {
    throw new ApiError('DOMAIN_LIMIT', 'A task on a legacy plan moves only to another legacy plan day.', { reason: 'plan-move-cross-store' });
  }
  const destination = completionTarget(parameters.destination);
  if (Object.hasOwn(parameters, 'time') || Object.hasOwn(parameters, 'durationMinutes')) {
    throw new ApiError('DOMAIN_LIMIT', 'Moving a legacy plan task keeps its time; change the time in the app.', { reason: 'legacy-move-retime-unsupported' });
  }
  return { target, destination };
}

/** An explicit wall time: { when: HH:MM, whenTz: canonical IANA, whenDayOffset?: 0|1 } -> normalized (offset explicit). */
function wallTime(time) {
  if (!time || typeof time !== 'object' || Array.isArray(time) || Object.keys(time).some(key => !['when', 'whenDayOffset', 'whenTz'].includes(key))) {
    throw invalid('time must be { when, whenTz, whenDayOffset? }.', 'plan-time');
  }
  if (!validPlanItemTime(time.when)) throw invalid('Start time must be HH:MM (24-hour).', 'plan-when');
  if (typeof time.whenTz !== 'string' || !validOperationalDayTimezone(time.whenTz)
    || canonicalizeOperationalDayTimezone(time.whenTz) !== time.whenTz) throw invalid('A canonical IANA timezone is required with a start time.', 'plan-timezone');
  const whenDayOffset = Object.hasOwn(time, 'whenDayOffset') ? time.whenDayOffset : 0;
  if (whenDayOffset !== 0 && whenDayOffset !== 1) throw invalid('whenDayOffset must be 0 or 1.', 'plan-day-offset');
  return { when: time.when, whenTz: time.whenTz, whenDayOffset };
}

/** TASK-012 structured intent of ONE mutation of ONE existing item. Absence always means "unchanged": nothing is
 *  cleared by omission, and the only way to remove a schedule is the explicit `clearSchedule: true`. Everything
 *  decidable from the payload alone is decided here, before a receipt exists; anything that depends on the item's
 *  current state (its existing duration, the Top 3, the plan having ended) is decided after the claim. */
function planMutationParameters(kind, parameters) {
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)
    || Object.keys(parameters).some(key => !MUTATION_KEYS[kind].includes(key))) throw invalid('Unsupported plan action parameters.', 'plan-parameters');
  const ends = kind === 'plan_move' ? moveTargets(parameters) : null;
  const target = ends ? ends.target : kind === 'plan_set_completion' ? completionTarget(parameters.target) : calendarTarget(parameters.target);
  if (typeof parameters.itemId !== 'string' || !PLAN_ITEM_ID.test(parameters.itemId)) throw invalid('A stable plan item ID is required.', 'plan-item-id');
  const normalized = { target, itemId: parameters.itemId };
  if (kind === 'plan_set_completion') {
    if (typeof parameters.completed !== 'boolean') throw invalid('completed must be true or false.', 'plan-completed');
    return { ...normalized, completed: parameters.completed };
  }
  if (kind === 'plan_delete') return normalized;
  let date = parseCalendarPlanId(target.id);
  if (kind === 'plan_move') {
    normalized.destination = ends.destination;
    if (normalized.destination.id === target.id) throw invalid('A move needs a different destination plan; use plan_edit to change the time on the same day.', 'plan-move-same-target');
    date = parseCalendarPlanId(normalized.destination.id);
  }
  if (kind === 'plan_edit' && Object.hasOwn(parameters, 'title')) {
    if (typeof parameters.title !== 'string' || !parameters.title.trim()) throw invalid('A task title cannot be empty.', 'plan-title');
    const title = parameters.title.trim();
    if (title.length > PLAN_TITLE_MAX) {
      throw new ApiError('DOMAIN_LIMIT', `Task titles are limited to ${PLAN_TITLE_MAX} characters.`, { reason: 'plan-title-limit', details: { limit: PLAN_TITLE_MAX } });
    }
    normalized.title = title;
  }
  if (Object.hasOwn(parameters, 'clearSchedule')) {
    if (parameters.clearSchedule !== true) throw invalid('clearSchedule may only be true.', 'plan-clear-schedule');
    if (Object.hasOwn(parameters, 'time') || Object.hasOwn(parameters, 'durationMinutes')) throw invalid('clearSchedule cannot be combined with a time or duration.', 'plan-clear-schedule');
    normalized.clearSchedule = true;
  }
  if (Object.hasOwn(parameters, 'time')) {
    normalized.time = wallTime(parameters.time);
    // A wall time in a DST gap does not exist whatever else the item carries: refused before any receipt exists.
    if (calendarItemInstants(date, { when: normalized.time.when, whenTz: normalized.time.whenTz,
      ...(normalized.time.whenDayOffset ? { whenDayOffset: 1 } : {}) }).reason === 'nonexistent-time') {
      throw new ApiError('NONEXISTENT_TIME', 'That wall time does not exist on that date in that timezone (DST gap).', { reason: 'plan-nonexistent-time' });
    }
  }
  if (Object.hasOwn(parameters, 'durationMinutes')) {
    if (!validPlanItemDuration(parameters.durationMinutes)) {
      throw new ApiError('DOMAIN_LIMIT', 'Duration must be a whole number of minutes from 1 to 720.', { reason: 'plan-duration', details: { min: 1, max: 720 } });
    }
    normalized.durationMinutes = parameters.durationMinutes;
  }
  if (kind === 'plan_edit' && !['title', 'time', 'durationMinutes', 'clearSchedule'].some(key => Object.hasOwn(normalized, key))) {
    throw invalid('Name at least one change: title, time, durationMinutes or clearSchedule.', 'plan-edit-empty');
  }
  return normalized;
}

/** TASK-076: the shape of one execution review command. Only what the payload alone decides is decided here (exact keys,
 *  an explicit waking-day date — never defaulted to "today" — and object-typed review/approval). The review itself is
 *  validated by the shared model in the account's own timezone (execution-review-action.js), still before any receipt
 *  exists, so an invalid review never consumes an action ID. */
function reviewParameters(kind, parameters) {
  const keys = kind === 'execution_review_correct' ? 'approval,correctionNote,date,review' : 'approval,date,review';
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) throw invalid('Unsupported execution review parameters.', 'review-parameters');
  if (!Object.hasOwn(parameters, 'date') || parameters.date === null || parameters.date === '') throw invalid('An explicit waking-day date is required.', 'review-date-required');
  if (Object.keys(parameters).sort().join(',') !== keys) throw invalid('Unsupported execution review parameters.', 'review-parameters');
  if (!validReviewDate(parameters.date)) throw invalid('The waking-day date must be YYYY-MM-DD.', 'review-date');
  for (const key of ['review', 'approval']) {
    if (!parameters[key] || typeof parameters[key] !== 'object' || Array.isArray(parameters[key])) throw invalid(`${key} must be an object.`, `review-${key}`);
  }
  return parameters;
}

// ── TASK-088: the learning commands ──────────────────────────────────────────────────────────────────────────────
// Bounds sit at or inside the models' own (learning-session-model.js: 64 entries, 2048 characters, ids of 256), because the
// model silently shortens what exceeds them: a caller's text is stored whole or refused, never cut.
export const LEARNING_LIMITS = Object.freeze({ title: 300, text: 2048, id: 256, list: 64, outcomeList: 20, newNodes: 300, minutes: 720 });
const LEARNING_LISTS = ['objectives', 'prerequisites', 'tools', 'exercises', 'verification', 'recall'];
const LEARNING_PHASES = ['learn', 'do', 'verify', 'teach'];
const SESSION_CONTENT = [...LEARNING_LISTS, 'materials', 'timebox', 'expectedOutcome'];
const plainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const learningLimit = (message, reason, limit) => new ApiError('DOMAIN_LIMIT', message, { reason, details: { limit } });

/** An object with only these keys. */
function exactObject(value, keys, what) {
  if (!plainObject(value) || Object.keys(value).some(key => !keys.includes(key))) throw invalid(`${what} has unsupported or missing fields.`, 'learning-parameters');
  return value;
}
/** Learning ids are the app's own: any non-empty string (imported plans keep theirs), never a path. */
function learningId(value, what) {
  if (typeof value !== 'string' || !value.trim() || value.length > LEARNING_LIMITS.id) throw invalid(`A valid ${what} is required.`, 'learning-id');
  return value;
}
function learningText(value, what, limit = LEARNING_LIMITS.text) {
  if (typeof value !== 'string' || !value.trim()) throw invalid(`${what} must be non-empty text.`, 'learning-text');
  const text = value.trim();
  if (text.length > limit) throw learningLimit(`${what} is limited to ${limit} characters.`, 'learning-text-limit', limit);
  return text;
}
function learningList(value, what, entry, limit = LEARNING_LIMITS.list) {
  if (!Array.isArray(value)) throw invalid(`${what} must be a list.`, 'learning-list');
  if (value.length > limit) throw learningLimit(`${what} is limited to ${limit} entries.`, 'learning-list-limit', limit);
  return value.map((item, index) => entry(item, `${what}[${index}]`));
}

/** @returns the normalized parameters; a change of an existing plan or session must carry a revision, a creation none. */
function learningParameters(kind, parameters, expectedRevision) {
  if (!plainObject(parameters)) throw invalid('Unsupported learning parameters.', 'learning-parameters');
  const normalized = kind === 'learning_plan_upsert' ? planUpsertParameters(parameters)
    : kind === 'learning_session_prepare' ? sessionPrepareParameters(parameters) : sessionOutcomeParameters(parameters);
  const existing = kind === 'learning_plan_upsert' ? Object.hasOwn(normalized, 'planId') : Object.hasOwn(normalized, 'sessionId');
  if (existing !== (expectedRevision !== null)) {
    throw invalid(existing ? 'Changing an existing plan or session requires the revision it was read at.' : 'A new plan or session has no expectedRevision.', 'learning-expected-revision');
  }
  return normalized;
}

/** A new plan ({ title, description?, phases? }), or additions to an existing one ({ planId, phases }). An existing phase or
 *  lesson is named by its id alone and only receives children, so nothing existing can be renamed, reordered or removed. */
function planUpsertParameters(parameters) {
  const appending = Object.hasOwn(parameters, 'planId');
  exactObject(parameters, appending ? ['phases', 'planId'] : ['description', 'phases', 'title'], 'The learning plan');
  const seen = new Set();
  let created = 0;
  const node = (value, what, idKey, childKey, child, parentExists) => {
    const existing = !!idKey && plainObject(value) && Object.hasOwn(value, idKey);
    exactObject(value, [existing ? idKey : 'title', ...(childKey ? [childKey] : [])], what);
    if (existing && !parentExists) throw invalid(`${what} is inside a new entry, so it cannot name an existing ${idKey}.`, 'learning-node-id');
    const out = existing ? { [idKey]: learningId(value[idKey], idKey) } : { title: learningText(value.title, `${what} title`, LEARNING_LIMITS.title) };
    if (existing) {
      const key = `${idKey}:${out[idKey]}`;
      if (seen.has(key)) throw invalid(`${what} names the same ${idKey} twice.`, 'learning-node-id');
      seen.add(key);
    } else if (++created > LEARNING_LIMITS.newNodes) {
      throw learningLimit(`One command adds at most ${LEARNING_LIMITS.newNodes} phases, lessons and steps.`, 'learning-node-limit', LEARNING_LIMITS.newNodes);
    }
    if (childKey) {
      if (existing && !(Array.isArray(value[childKey]) && value[childKey].length)) throw invalid(`${what} exists already, so it needs ${childKey} to add.`, 'learning-nothing-to-add');
      out[childKey] = learningList(value[childKey] ?? [], `${what} ${childKey}`, (item, at) => child(item, at, existing), LEARNING_LIMITS.newNodes);
    }
    return out;
  };
  const step = (value, what) => node(value, what);
  const lesson = (value, what, parentExists) => node(value, what, 'lessonId', 'steps', step, parentExists);
  const phase = (value, what) => node(value, what, 'phaseId', 'lessons', lesson, appending);
  const phases = learningList(parameters.phases ?? [], 'phases', phase, LEARNING_LIMITS.newNodes);
  if (appending) {
    if (!phases.length) throw invalid('Name at least one phase, lesson or step to add.', 'learning-nothing-to-add');
    return { planId: learningId(parameters.planId, 'planId'), phases };
  }
  return { title: learningText(parameters.title, 'title', LEARNING_LIMITS.title),
    ...(Object.hasOwn(parameters, 'description') ? { description: learningText(parameters.description, 'description') } : {}), phases };
}

function sessionMaterial(value, what) {
  exactObject(value, ['access', 'checkedAt', 'kind', 'reachable', 'title', 'url'], what);
  const out = { title: learningText(value.title, `${what} title`), access: value.access ?? 'open' };
  if (!['open', 'login', 'offline'].includes(out.access)) throw invalid(`${what} access must be open, login or offline.`, 'learning-material-access');
  if (Object.hasOwn(value, 'kind')) out.kind = learningText(value.kind, `${what} kind`);
  if (Object.hasOwn(value, 'url')) {
    out.url = learningText(value.url, `${what} url`);
    let protocol = null;
    try { ({ protocol } = new URL(out.url)); } catch { /* not a URL */ }
    if (protocol !== 'https:' && protocol !== 'http:') throw invalid(`${what} url must be an http(s) address.`, 'learning-material-url');
  }
  if (Object.hasOwn(value, 'checkedAt')) {
    const ms = typeof value.checkedAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value.checkedAt) ? Date.parse(value.checkedAt) : NaN;
    if (Number.isNaN(ms)) throw invalid(`${what} checkedAt must be a UTC instant.`, 'learning-material-checked-at');
    out.checkedAt = new Date(ms).toISOString();
  }
  if (Object.hasOwn(value, 'reachable')) {
    if (typeof value.reachable !== 'boolean') throw invalid(`${what} reachable must be true or false.`, 'learning-material-reachable');
    // "Reachable" is a claim about one address at one time; without both it is not evidence of anything.
    if (value.reachable && (!out.url || !out.checkedAt)) throw invalid(`${what} can only be reachable with its url and the time it was checked.`, 'learning-material-reachable');
    out.reachable = value.reachable;
  }
  return out;
}

/** A session's prepared content. A field that is absent is unchanged on an update and empty on a new session; whether the
 *  result is ready is never a parameter: the server computes it (computeLearningSessionReadiness). */
function sessionPrepareParameters(parameters) {
  const updating = Object.hasOwn(parameters, 'sessionId');
  exactObject(parameters, [...SESSION_CONTENT, 'attach', ...(updating ? ['sessionId'] : ['planId', 'stepId'])], 'The learning session');
  const out = updating ? { sessionId: learningId(parameters.sessionId, 'sessionId') }
    : { planId: learningId(parameters.planId, 'planId'), stepId: learningId(parameters.stepId, 'stepId') };
  for (const key of LEARNING_LISTS) if (Object.hasOwn(parameters, key)) out[key] = learningList(parameters[key], key, (item, what) => learningText(item, what));
  if (Object.hasOwn(parameters, 'materials')) out.materials = learningList(parameters.materials, 'materials', sessionMaterial);
  if (Object.hasOwn(parameters, 'timebox')) {
    exactObject(parameters.timebox, LEARNING_PHASES, 'timebox');
    out.timebox = Object.fromEntries(LEARNING_PHASES.map(phase => [phase, parameters.timebox[phase] ?? 0]));
    if (Object.values(out.timebox).some(minutes => !Number.isSafeInteger(minutes) || minutes < 0)) throw invalid('timebox minutes must be whole numbers.', 'learning-timebox');
    if (Object.values(out.timebox).reduce((sum, minutes) => sum + minutes, 0) > LEARNING_LIMITS.minutes) {
      throw learningLimit(`A session is limited to ${LEARNING_LIMITS.minutes} minutes.`, 'learning-timebox-limit', LEARNING_LIMITS.minutes);
    }
  }
  if (Object.hasOwn(parameters, 'expectedOutcome')) out.expectedOutcome = learningText(parameters.expectedOutcome, 'expectedOutcome');
  if (Object.hasOwn(parameters, 'attach')) {
    const { target, itemId, itemRevision } = exactObject(parameters.attach, ['itemId', 'itemRevision', 'target'], 'attach');
    if (typeof itemId !== 'string' || !PLAN_ITEM_ID.test(itemId)) throw invalid('A stable plan item ID is required.', 'plan-item-id');
    if (typeof itemRevision !== 'string' || !ITEM_REVISION.test(itemRevision)) throw invalid('The plan item revision it was read at is required.', 'plan-item-revision');
    if (target?.store === 'legacy' && !validReviewDate(target.id)) throw invalid('Invalid legacy plan identity.', 'plan-target');
    out.attach = { target: completionTarget(target), itemId, itemRevision };
  }
  if (updating && Object.keys(out).length === 1) throw invalid('Name at least one change.', 'learning-nothing-to-change');
  return out;
}

/** What happened in one session. `gaps` is required, also when there are none: "nothing left open" is a statement. */
function sessionOutcomeParameters(parameters) {
  exactObject(parameters, ['outcome', 'sessionId'], 'The session outcome');
  const outcome = exactObject(parameters.outcome, ['difficulties', 'evidence', 'gaps', 'summary'], 'outcome');
  const out = {};
  for (const key of ['gaps', 'difficulties', 'evidence']) {
    if (key === 'gaps' || Object.hasOwn(outcome, key)) out[key] = learningList(outcome[key], `outcome.${key}`, (item, what) => learningText(item, what), LEARNING_LIMITS.outcomeList);
  }
  if (Object.hasOwn(outcome, 'summary')) out.summary = learningText(outcome.summary, 'outcome.summary');
  return { sessionId: learningId(parameters.sessionId, 'sessionId'), outcome: out };
}

function brainDumpParameters(parameters) {
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters) || Object.keys(parameters).join(',') !== 'text'
    || typeof parameters.text !== 'string' || !parameters.text.trim()) {
    throw invalid('Brain Dump text is required.', 'capture-text');
  }
  if (parameters.text.trim().length > 1000) throw new ApiError('DOMAIN_LIMIT', 'Brain Dump text exceeds 1000 characters.',
    { reason: 'capture-text-limit', details: { limit: 1000 } });
  return { text: parameters.text.trim() };
}

function actionProvenance(body, subject) {
  const provenance = body.actionProvenance;
  if (!provenance || typeof provenance !== 'object' || Array.isArray(provenance)
    || Object.keys(provenance).sort().join(',') !== 'actionId,actorRef,capturedAt,sourceKind,version'
    || provenance.version !== 1 || provenance.sourceKind !== 'chatgpt_plugin'
    || provenance.actionId !== body.actionId || provenance.actorRef !== actionActorRef(subject)
    || typeof provenance.capturedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(provenance.capturedAt)
    || Number.isNaN(Date.parse(provenance.capturedAt)) || new Date(provenance.capturedAt).toISOString() !== provenance.capturedAt) {
    throw invalid('Action provenance is invalid.', 'action-provenance');
  }
  return provenance;
}

const PLAN_CREATE_KEYS = ['durationMinutes', 'target', 'title', 'when', 'whenDayOffset', 'whenTz'];

/** plan_create's structured intent (docs/CHRONASENSE_ACTION_API_V1.md §9). Natural language was resolved by the
 *  controller; nothing here guesses a date, time, zone or duration. Everything decidable from the payload alone
 *  (shape, title, wall time, DST gap, the plan's two-date extent) is decided HERE, before any receipt exists, so a
 *  definite rejection never consumes an action ID. Store routing, activation and past-day immutability need the
 *  account's authoritative state and are decided after the claim (plan-create-action.js). */
function planCreateParameters(parameters) {
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)
    || Object.keys(parameters).some(key => !PLAN_CREATE_KEYS.includes(key))) throw invalid('Unsupported plan create parameters.', 'plan-parameters');
  const { target } = parameters;
  if (!target || typeof target !== 'object' || Array.isArray(target) || Object.keys(target).sort().join(',') !== 'id,store'
    || typeof target.store !== 'string' || typeof target.id !== 'string') throw invalid('An exact plan target is required.', 'plan-target');
  if (target.store !== 'calendar') {
    throw new ApiError('DOMAIN_LIMIT', 'Conversational plan create supports calendar-day plans only.',
      { reason: 'plan-store-unsupported', details: { supportedStores: ['calendar'] } });
  }
  const date = parseCalendarPlanId(target.id);
  if (!date || target.id !== `cal1:${date}`) throw invalid('Invalid calendar plan identity.', 'plan-target');
  if (typeof parameters.title !== 'string' || !parameters.title.trim()) throw invalid('A task title is required.', 'plan-title');
  const title = parameters.title.trim();
  if (title.length > PLAN_TITLE_MAX) {
    throw new ApiError('DOMAIN_LIMIT', `Task titles are limited to ${PLAN_TITLE_MAX} characters.`, { reason: 'plan-title-limit', details: { limit: PLAN_TITLE_MAX } });
  }
  const normalized = { target: { store: 'calendar', id: target.id }, title };
  if (!Object.hasOwn(parameters, 'when')) {
    // A date-only task stays date-only: no zone, offset or length without a wall time to anchor them.
    if (['whenDayOffset', 'whenTz', 'durationMinutes'].some(key => Object.hasOwn(parameters, key))) throw invalid('Time fields require an explicit start time.', 'plan-untimed-fields');
    return normalized;
  }
  if (!validPlanItemTime(parameters.when)) throw invalid('Start time must be HH:MM (24-hour).', 'plan-when');
  if (typeof parameters.whenTz !== 'string' || !validOperationalDayTimezone(parameters.whenTz)
    || canonicalizeOperationalDayTimezone(parameters.whenTz) !== parameters.whenTz) throw invalid('A canonical IANA timezone is required with a start time.', 'plan-timezone');
  const whenDayOffset = Object.hasOwn(parameters, 'whenDayOffset') ? parameters.whenDayOffset : 0;
  if (whenDayOffset !== 0 && whenDayOffset !== 1) throw invalid('whenDayOffset must be 0 or 1.', 'plan-day-offset');
  if (Object.hasOwn(parameters, 'durationMinutes') && !validPlanItemDuration(parameters.durationMinutes)) {
    throw new ApiError('DOMAIN_LIMIT', 'Duration must be a whole number of minutes from 1 to 720.', { reason: 'plan-duration', details: { min: 1, max: 720 } });
  }
  Object.assign(normalized, { when: parameters.when, whenDayOffset, whenTz: parameters.whenTz,
    ...(Object.hasOwn(parameters, 'durationMinutes') ? { durationMinutes: parameters.durationMinutes } : {}) });
  const check = validateCalendarPlanItem(date, planItemTime(normalized));
  if (check.ok) return normalized;
  if (check.reason === 'nonexistent-time') {
    throw new ApiError('NONEXISTENT_TIME', 'That wall time does not exist on that date in that timezone (DST gap).', { reason: 'plan-nonexistent-time' });
  }
  if (check.reason === 'outside-plan-extent') {
    throw new ApiError('DOMAIN_LIMIT', 'A plan item must end before the start of the second day after its plan date.', { reason: 'plan-extent' });
  }
  throw invalid('The plan time is invalid.', `plan-${check.reason}`);
}

/** The calendar model's time fields for normalized plan_create parameters (absent offset === 0). */
export function planItemTime(parameters) {
  if (!Object.hasOwn(parameters, 'when')) return { when: '' };
  return { when: parameters.when, whenTz: parameters.whenTz,
    ...(parameters.whenDayOffset ? { whenDayOffset: parameters.whenDayOffset } : {}),
    ...(Object.hasOwn(parameters, 'durationMinutes') ? { durationMinutes: parameters.durationMinutes } : {}) };
}
