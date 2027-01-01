import { McpServer, createMcpHandler, hostHeaderValidationResponse, localhostAllowedHostnames,
  localhostAllowedOrigins, originValidationResponse } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { commandActionApi, queryActionApi } from './action-client.js';
import { PROBE_LIMITS, checkMaterials } from './reachability.js';

export const ISSUER = 'https://chronasense-conversational-bridge.shinyamadasan.workers.dev';
export const RESOURCE = `${ISSUER}/mcp`;
export const READ_SCOPE = 'chronasense:read';
export const WRITE_SCOPE = 'chronasense:brain-dump.write';
export const PLAN_WRITE_SCOPE = 'chronasense:plan.write';
/** TASK-077 (DECISIONS #58, audit D1): saving or correcting an approved Execution Review needs its own narrow scope. */
export const REVIEW_WRITE_SCOPE = 'chronasense:review.write';
/** TASK-089 (DECISIONS #67): Learning Plans and learning sessions. Attaching a session to a plan item needs plan.write too. */
export const LEARNING_WRITE_SCOPE = 'chronasense:learning.write';
export const OFFLINE_ACCESS_SCOPE = 'offline_access';
/** Every scope this resource knows. A write tool requires read plus exactly its own write scope. */
export const KNOWN_SCOPES = Object.freeze([READ_SCOPE, WRITE_SCOPE, PLAN_WRITE_SCOPE, REVIEW_WRITE_SCOPE, LEARNING_WRITE_SCOPE, OFFLINE_ACCESS_SCOPE]);
const RESOURCE_METADATA = `${ISSUER}/.well-known/oauth-protected-resource/mcp`;
const SCHEMES = [{ type: 'oauth2', scopes: [READ_SCOPE] }];
const writeSchemes = scope => [{ type: 'oauth2', scopes: [READ_SCOPE, scope] }];
const ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const HOST = new URL(ISSUER).hostname;

const row = z.looseObject({ id: z.string(), title: z.string(), kind: z.enum(['fact', 'derived', 'unknown', 'pattern']),
  status: z.string(), detail: z.string(), refs: z.array(z.looseObject({ source: z.string(), id: z.string() })) });
const target = z.strictObject({ store: z.enum(['calendar', 'legacy', 'operational']), id: z.string().min(1),
  date: z.string(), timezone: z.string(), startMs: z.number(), endMs: z.number(), boundaryTime: z.string() });
const targetInput = z.strictObject({ store: z.enum(['calendar', 'legacy', 'operational']), id: z.string().min(1).max(500) });
const item = z.looseObject({ itemId: z.string(), task: z.string(), kind: z.string(), done: z.boolean(),
  when: z.string().nullable(), whenDayOffset: z.number().int(), whenTz: z.string().nullable(),
  durationMinutes: z.number().nullable(), startMs: z.number().nullable(), endMs: z.number().nullable(),
  sourceCaptureId: z.string().nullable(), revision: z.string() });
const plan = z.strictObject({ target, items: z.array(item), state: z.enum(['absent', 'present']), revision: z.string() });
const capture = z.looseObject({ captureId: z.string(), text: z.string(), status: z.string(),
  promotionPending: z.boolean(), revision: z.string() });
const view = z.looseObject({ state: z.literal('ready'), today: z.string(), timezone: z.string(),
  attention: z.array(row), planActual: z.array(row), actuals: z.array(row), openLoops: z.array(row),
  patterns: z.array(row), notes: z.array(z.string()) });
const output = (kind, result) => z.strictObject({ contractVersion: z.literal(1), requestId: z.string(),
  kind: z.literal(kind), result, authority: z.looseObject({ authority: z.string(), access: z.literal('user_scoped'), readAt: z.string() }) });

export const READ_TOOLS = Object.freeze({
  get_brain_dump: { title: 'Get Brain Dump', description: 'Read recent captures and their current dispositions.',
    inputSchema: z.strictObject({}), outputSchema: output('get_brain_dump', z.strictObject({ captures: z.array(capture) })) },
  get_today: { title: 'Get Today', description: 'Read the authoritative current plan target and derived attention. Unknown actuals stay unknown.',
    inputSchema: z.strictObject({}), outputSchema: output('get_today', z.strictObject({ date: z.string(), timezone: z.string(),
      plan, attention: z.array(row), notes: z.array(z.string()) })) },
  get_plan: { title: 'Get Plan', description: 'Read the current authoritative plan, or an exact target ID returned by a prior read.',
    inputSchema: z.strictObject({ target: targetInput.optional() }), outputSchema: output('get_plan', z.strictObject({ plan })) },
  get_item: { title: 'Get Item', description: 'Read a capture or plan item by stable ID. Plan items require the exact target ID.',
    inputSchema: z.discriminatedUnion('source', [
      z.strictObject({ source: z.literal('brain_dump'), id: z.string().min(1).max(500) }),
      z.strictObject({ source: z.literal('plan'), id: z.string().min(1).max(500), target: targetInput }),
    ]), outputSchema: output('get_item', z.union([
      z.strictObject({ source: z.literal('brain_dump'), item: capture }),
      z.strictObject({ source: z.literal('plan'), target, item }),
      z.strictObject({ source: z.literal('plan'), target, state: z.enum(['tombstoned', 'relocated', 'inactive']),
        itemId: z.string(), destinationTargetId: z.string().optional() }),
    ])) },
  get_intelligence: { title: 'Get Intelligence', description: 'Read deterministic Intelligence V1 interpretation, with evidence and unknowns identified.',
    inputSchema: z.strictObject({}), outputSchema: output('get_intelligence', z.strictObject({ view })) },
});

const ACTION_ID = /^act1_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CAPTURED_AT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
// Backend answers that are definite facts (nothing was or will be written by this action); everything else is unknown.
const DEFINITIVE_WRITE_CODES = new Set(['INVALID_INPUT', 'AUTH_REQUIRED', 'FORBIDDEN', 'CONFLICT',
  'IDEMPOTENCY_CONFLICT', 'DOMAIN_LIMIT', 'NOT_FOUND', 'NONEXISTENT_TIME', 'PAST_TARGET_IMMUTABLE', 'STALE_REVISION']);
const unknownWrite = (parameters, revised = false) => z.strictObject({ outcome: z.literal('unknown'), code: z.enum(['PENDING_UNKNOWN', 'RETRYABLE_TRANSPORT']),
  mayHaveCommitted: z.literal(true), retry: z.strictObject({ actionId: z.string(), capturedAt: z.string(),
    ...(revised ? { expectedRevision: z.string() } : {}), parameters, newActionIdAllowed: z.literal(false) }) });
const planCreateParameters = z.strictObject({ target: targetInput, title: z.string().trim().min(1).max(200),
  when: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), whenDayOffset: z.union([z.literal(0), z.literal(1)]).optional(),
  whenTz: z.string().min(1).max(64).optional(), durationMinutes: z.number().int().min(1).max(720).optional() });
const schedule = z.strictObject({ when: z.string(), whenDayOffset: z.number().int(), whenTz: z.string(),
  durationMinutes: z.number().nullable(), startAt: z.string(), endAt: z.string().nullable() });
// TASK-012: one existing plan item, named by its stable itemId + exact plan target + the item revision a read returned.
const ITEM_REVISION = /^rev1:[A-Za-z0-9_-]{43}$/;
const calendarTarget = z.strictObject({ store: z.literal('calendar'), id: z.string().regex(/^cal1:\d{4}-\d{2}-\d{2}$/) });
// TASK-036: completion alone also takes the exact legacy plan get_today returns for an account that never cut over.
const legacyTarget = z.strictObject({ store: z.literal('legacy'), id: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
const itemRef = { target: calendarTarget, itemId: z.string().min(1).max(200) };
const wallTime = z.strictObject({ when: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), whenTz: z.string().min(1).max(64),
  whenDayOffset: z.union([z.literal(0), z.literal(1)]).optional() });
const mutationParameters = Object.freeze({
  plan_set_completion: z.strictObject({ ...itemRef, target: z.union([calendarTarget, legacyTarget]), completed: z.boolean() }),
  plan_edit: z.strictObject({ ...itemRef, title: z.string().trim().min(1).max(200).optional(), time: wallTime.optional(),
    durationMinutes: z.number().int().min(1).max(720).optional(), clearSchedule: z.literal(true).optional() }),
  // TASK-038: calendar -> calendar (optionally retimed), or legacy -> legacy keeping the task's own time. The backend
  // refuses a mixed pair or a legacy retime (DOMAIN_LIMIT) before any receipt exists.
  plan_move: z.strictObject({ ...itemRef, target: z.union([calendarTarget, legacyTarget]), destination: z.union([calendarTarget, legacyTarget]),
    time: wallTime.optional(), durationMinutes: z.number().int().min(1).max(720).optional() }),
  plan_delete: z.strictObject(itemRef),
});
const planRef = z.strictObject({ store: z.literal('calendar'), id: z.string(), date: z.string() });
const legacyOrCalendarPlanRef = z.strictObject({ store: z.enum(['calendar', 'legacy']), id: z.string(), date: z.string() });
const mutationResult = kind => output(kind, z.strictObject({ actionId: z.string(), itemId: z.string(), operation: z.literal(kind),
  target: kind === 'plan_set_completion' || kind === 'plan_move' ? legacyOrCalendarPlanRef : planRef,
  ...(kind === 'plan_move' ? { destination: legacyOrCalendarPlanRef } : {}),
  item: z.strictObject({ completed: z.boolean(), deleted: z.boolean(), schedule: schedule.nullable() }),
  revision: z.string(), previousRevision: z.string(), changed: z.boolean(), idempotentReplay: z.boolean() }));
const REVISION_RULES = ' Name the item by itemId and its plan target exactly as get_plan/get_item returned them, and pass that read\'s item revision as expectedRevision. STALE_REVISION means the item changed since that read: read it again and confirm with the user; a new attempt then uses a NEW actionId. An unknown outcome may already be committed: retry with the same actionId, capturedAt, expectedRevision and parameters, never a new actionId.';
const mutationTool = (kind, { title, description, destructive = false }) => ({ scope: PLAN_WRITE_SCOPE, noun: 'plan change', title,
  description: description + REVISION_RULES, destructive, revised: true,
  inputSchema: mutationParameters[kind].extend({ actionId: z.string().regex(ACTION_ID), capturedAt: z.string().regex(CAPTURED_AT),
    expectedRevision: z.string().regex(ITEM_REVISION) }),
  parameters: ({ actionId: _actionId, capturedAt: _capturedAt, expectedRevision: _expectedRevision, ...rest }) => rest,
  outputSchema: z.union([mutationResult(kind), unknownWrite(mutationParameters[kind], true)]) });

export const WRITE_TOOLS = Object.freeze({
  brain_dump_add: { scope: WRITE_SCOPE, noun: 'capture', title: 'Add Brain Dump capture', description: 'Create one untriaged Brain Dump capture. An unknown outcome may already be committed; retry with the same actionId, capturedAt and text.',
    inputSchema: z.strictObject({ actionId: z.string().regex(ACTION_ID), capturedAt: z.string().regex(CAPTURED_AT),
      text: z.string().trim().min(1).max(1000) }),
    parameters: ({ text }) => ({ text }),
    outputSchema: z.union([output('brain_dump_add', z.strictObject({ actionId: z.string(), captureId: z.string(),
      text: z.string(), status: z.string(), createdAt: z.string(), revision: z.string(), idempotentReplay: z.boolean() })),
    unknownWrite(z.strictObject({ text: z.string() }))]) },
  plan_create: { scope: PLAN_WRITE_SCOPE, noun: 'plan task', title: 'Add task to a plan day',
    description: 'Create ONE new task on an exact calendar-day plan (target from get_today/get_plan, e.g. cal1:YYYY-MM-DD). Resolve natural language first: pass an explicit HH:MM start with its IANA timezone (whenDayOffset 1 = after midnight of the plan date) and optional duration, or omit all time fields for an anytime task. It never edits, moves, completes or deletes an existing task (plan_edit, plan_move, plan_set_completion and plan_delete do). An unknown outcome may already be committed; retry with the same actionId, capturedAt and parameters.',
    inputSchema: planCreateParameters.extend({ actionId: z.string().regex(ACTION_ID), capturedAt: z.string().regex(CAPTURED_AT) }),
    parameters: ({ actionId: _actionId, capturedAt: _capturedAt, ...rest }) => rest,
    outputSchema: z.union([output('plan_create', z.strictObject({ actionId: z.string(), itemId: z.string(),
      target: z.strictObject({ store: z.literal('calendar'), id: z.string(), date: z.string() }), schedule: schedule.nullable(),
      createdAt: z.string(), revision: z.string(), idempotentReplay: z.boolean() })), unknownWrite(planCreateParameters)]) },
  plan_set_completion: mutationTool('plan_set_completion', { title: 'Mark a plan task done or not done',
    description: 'Mark ONE existing plan task done (completed: true) or not done again (completed: false). The target is the plan exactly as get_today/get_plan returned it: a calendar plan (cal1:YYYY-MM-DD) or, for an account still on the older plan format, a legacy plan (store legacy, id YYYY-MM-DD). Already in that state is a no-op success. A task on an ended day can only be completed if it is scheduled to happen today (calendar plans only).' }),
  plan_edit: mutationTool('plan_edit', { title: 'Edit a plan task',
    description: 'Change ONE existing task within the SAME plan day: a new title, a new explicit HH:MM start with its IANA timezone (whenDayOffset 1 = after midnight of the plan date), a new durationMinutes, or clearSchedule: true to make it an anytime task. Omitted fields stay exactly as they are. It never moves the task to another day (use plan_move), completes or deletes it.' }),
  plan_move: mutationTool('plan_move', { title: 'Move a plan task to another day',
    description: 'Move ONE existing task to another plan day, keeping the same task identity. A calendar plan (cal1:YYYY-MM-DD) moves to another calendar plan, optionally with a new explicit time and/or durationMinutes judged on the destination date. For an account still on the older plan format, a legacy plan (store legacy, id YYYY-MM-DD, exactly as get_today/get_plan returned it) moves to another legacy plan day (e.g. tomorrow\'s date), keeping its own time; no time or duration may be given. Tasks added from ChatGPT move like any other (same task, same itemId at the destination). Brain Dump tasks bound to their day, tasks recovered from an earlier day, and a ChatGPT task returning to a day it already left cannot be moved yet (DOMAIN_LIMIT): say so instead of deleting and re-adding. To move several tasks (e.g. "move my unfinished tasks to tomorrow"): read the plan, list the exact unfinished tasks and the destination date, get the user\'s approval of that exact selection, then call this tool once per approved task with its own new actionId and that task\'s revision; afterwards read both plan days to verify, and report each task as moved, refused (with the reason) or unknown. Undo is a move back to the original day.' }),
  plan_delete: mutationTool('plan_delete', { title: 'Remove a plan task', destructive: true,
    description: 'Remove ONE existing task from its plan. Confirm with the user which task first. The task is tombstoned (it stops appearing), never physically erased, and cannot be restored by this tool.' }),
});

function unknownWriteResult(spec, parameters, code) {
  const result = { outcome: 'unknown', code, mayHaveCommitted: true,
    retry: { actionId: parameters.actionId, capturedAt: parameters.capturedAt,
      ...(spec.revised ? { expectedRevision: parameters.expectedRevision } : {}),
      parameters: spec.parameters(parameters), newActionIdAllowed: false } };
  const fields = spec.scope === WRITE_SCOPE ? 'text' : spec.revised ? 'expectedRevision and parameters' : 'parameters';
  return { structuredContent: result, content: [{ type: 'text',
    text: `${code}: The ${spec.noun} may already ${spec.revised ? 'be applied' : 'exist'}. Retry with the same actionId, capturedAt and ${fields}. Keep the actionId unchanged.` }], isError: true };
}

// ── TASK-077: Execution Review Log tools (backend contract: functions/README.md "Execution Review Log", DECISIONS #58) ──
// The schemas mirror the TASK-074 model's shapes and caps (functions/shared/execution-review-model.js LIMITS) so a
// malformed review is refused before it is signed; the backend model stays the authority and re-validates everything.
// No transform anywhere: user text reaches the backend VERBATIM (never trimmed or rewritten).
const REVIEW_LIMITS = Object.freeze({ tasks: 30, unplanned: 20, listItems: 10, reflection: 2000, aiSummary: 2000, userReason: 600,
  interpretation: 600, correctionNote: 600, shortText: 300, title: 200, otherLabel: 60, chainedItemId: 1024, unknownItems: 120,
  minutes: 1440, historyEntries: 30, rootCauses: 10 });
const REVIEW_STATUSES = ['completed', 'partial', 'missed', 'intentionally_deferred', 'canceled', 'unknown'];
const ROOT_CAUSES = ['sleep_recovery', 'distraction', 'competing_priorities', 'interruption', 'unrealistic_planning',
  'unclear_next_action', 'missing_dependency', 'procrastination_avoidance', 'illness', 'other_unknown'];
const REVIEW_REVISION = /^err1:[1-9]\d{0,2}:[A-Za-z0-9_-]{43}$/;
const TASK_KEY = /^tk1_[A-Za-z0-9_-]{43}$/;
const UNPLANNED_ID = /^u1_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OFFSET_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
// Not reported = null or omitted; whitespace-only text, control characters (other than tab/newline/CR) and lone
// surrogates are refused, exactly as the model refuses them.
const BAD_TEXT = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const reviewText = max => z.string().min(1).max(max).refine(value => /\S/.test(value) && !BAD_TEXT.test(value), 'Text must not be blank or contain control characters.');
const optionalText = max => reviewText(max).nullable().optional();
const isCalendarDate = value => {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};
const reviewDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isCalendarDate, 'Must be a real calendar date (YYYY-MM-DD).');
const minutesField = z.number().int().min(0).max(REVIEW_LIMITS.minutes).nullable().optional();
const planItemId = z.string().min(1).max(REVIEW_LIMITS.chainedItemId).refine(value => !/[\u0000-\u001F\u007F]/.test(value) && !BAD_TEXT.test(value), 'Invalid plan item id.');
const planStore = z.enum(['calendar', 'legacy', 'operational']);
const rootCauses = z.array(z.enum(ROOT_CAUSES)).max(REVIEW_LIMITS.rootCauses).nullable().optional();
const occurrence = z.strictObject({ store: planStore, targetId: z.string().min(1).max(500), itemId: planItemId, planDate: reviewDate });
const reviewTask = z.strictObject({ occurrence, seriesKey: z.string().min(1).max(200).nullable().optional(), status: z.enum(REVIEW_STATUSES),
  scheduledOutcome: optionalText(REVIEW_LIMITS.shortText), plannedMinutes: minutesField, actualMinutes: minutesField,
  userReason: optionalText(REVIEW_LIMITS.userReason), rootCauses, otherLabel: optionalText(REVIEW_LIMITS.otherLabel),
  correctiveAction: optionalText(REVIEW_LIMITS.shortText),
  disposition: z.strictObject({ kind: z.enum(['rescheduled', 'carried_over', 'kept_open', 'dropped', 'delegated', 'none']),
    note: optionalText(REVIEW_LIMITS.shortText) }).nullable().optional() });
const shortList = z.array(reviewText(REVIEW_LIMITS.shortText)).max(REVIEW_LIMITS.listItems).nullable().optional();
const reviewFacts = z.strictObject({
  sleep: z.strictObject({
    plannedBedtime: z.strictObject({ localTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), dayOffset: z.union([z.literal(0), z.literal(1)]) }).nullable().optional(),
    actualBedtimeAt: z.string().max(40).regex(OFFSET_INSTANT).nullable().optional(),
    actualWakeAt: z.string().max(40).regex(OFFSET_INSTANT).nullable().optional() }).nullable().optional(),
  wakeToPriority: z.strictObject({ minutes: z.number().int().min(0).max(REVIEW_LIMITS.minutes), basis: z.enum(['user_reported', 'tracked']) }).nullable().optional(),
  mainPriority: z.strictObject({ ref: z.strictObject({ store: planStore, targetId: z.string().min(1).max(500), itemId: planItemId }).nullable().optional(),
    title: optionalText(REVIEW_LIMITS.title), status: z.enum(REVIEW_STATUSES), note: optionalText(REVIEW_LIMITS.shortText) }).nullable().optional(),
  reflection: optionalText(REVIEW_LIMITS.reflection),
  obstacles: shortList,
  correctiveActions: shortList,
  completeness: z.enum(['complete', 'partial']).nullable().optional(),
  tasks: z.array(reviewTask).max(REVIEW_LIMITS.tasks),
  unplanned: z.array(z.strictObject({ id: z.string().regex(UNPLANNED_ID), title: reviewText(REVIEW_LIMITS.title), actualMinutes: minutesField,
    note: optionalText(REVIEW_LIMITS.shortText) })).max(REVIEW_LIMITS.unplanned),
  unknownItemIds: z.array(planItemId).max(REVIEW_LIMITS.unknownItems).nullable().optional(),
});
const reviewAi = z.strictObject({ summary: optionalText(REVIEW_LIMITS.aiSummary),
  taskInterpretations: z.array(z.strictObject({ itemId: planItemId, suggestedRootCauses: rootCauses,
    interpretation: optionalText(REVIEW_LIMITS.interpretation) })).max(REVIEW_LIMITS.tasks).nullable().optional(),
  recommendations: shortList });
const reviewBody = z.strictObject({ facts: reviewFacts, ai: reviewAi.nullable().optional() });
const approvalInput = z.strictObject({ approvedByUser: z.literal(true), approvedVia: z.literal('conversation') });
const reviewSaveParameters = z.strictObject({ date: reviewDate, review: reviewBody, approval: approvalInput });
const reviewCorrectParameters = reviewSaveParameters.extend({ correctionNote: reviewText(REVIEW_LIMITS.correctionNote) });

const reviewCommandResult = kind => output(kind, z.strictObject({ actionId: z.string(), date: z.string(), revision: z.number().int(),
  revisionToken: z.string(), reviewState: z.enum(['incomplete', 'complete']), changed: z.boolean(), previousRevision: z.number().int().nullable(),
  supersededBy: z.strictObject({ revision: z.number().int(), revisionToken: z.string() }).optional(),
  coverage: z.strictObject({ planItemCount: z.number().int(), reviewedCount: z.number().int(), unreviewedItemIds: z.array(z.string()),
    planDisagreements: z.array(z.strictObject({ itemId: z.string(), plan: z.string(), review: z.string() })) }),
  taskKeys: z.array(z.strictObject({ itemId: z.string(), taskKey: z.string() })), idempotentReplay: z.boolean() }));
/** The unknown-outcome answer for a review write. It never echoes the review back (no review text in an error; the
 *  caller still holds the exact parameters it sent) — it names the fields to keep unchanged and the readback to verify. */
const reviewUnknownWrite = revised => z.strictObject({ outcome: z.literal('unknown'), code: z.enum(['PENDING_UNKNOWN', 'RETRYABLE_TRANSPORT']),
  mayHaveCommitted: z.literal(true), retry: z.strictObject({ actionId: z.string(), capturedAt: z.string(),
    ...(revised ? { expectedRevision: z.string() } : {}), date: z.string(), sameParameters: z.literal(true), newActionIdAllowed: z.literal(false) }),
  verify: z.strictObject({ tool: z.literal('get_execution_review'), date: z.string() }) });

const REVIEW_DATE_RULES = ' The date is the explicit waking day (YYYY-MM-DD) in the account timezone (the owner\'s is Asia/Manila), never assumed to be "today": waking day D runs from the wake-up that starts D to the bedtime that ends it, even after midnight — D owns its wake and the bedtime that ends it, so a 01:20 bedtime on D+1 belongs to D, and if the user has not slept yet the waking day is still the previous calendar date. actualWakeAt and actualBedtimeAt are ISO-8601 instants with an explicit offset (e.g. 2026-12-12T07:05:00+08:00).';
const REVIEW_FACT_RULES = ' Each reviewed task names its occurrence { store, targetId, itemId, planDate = date } exactly as get_plan returned that day\'s plan. Never infer that an unchecked or unmentioned task was missed: when the user did not say, use status unknown (or list it in facts.unknownItemIds); tasks not mentioned at all stay unreviewed. facts hold only what the user stated or confirmed: userReason is the user\'s own words verbatim (never paraphrased), rootCauses only causes the user confirmed. Your interpretation, suggested causes and recommendations go in ai, never in facts.';
const REVIEW_RETRY_RULES = ' An unknown outcome (PENDING_UNKNOWN or RETRYABLE_TRANSPORT) may already be committed: retry with the SAME actionId, capturedAt%REV% and identical parameters — never resubmit it as a new actionId — then verify by reading get_execution_review for that date. There is no delete.';

export const REVIEW_READ_TOOLS = Object.freeze({
  get_execution_review: { title: 'Get Execution Review', description: 'Read the approved execution review of ONE explicit waking day (YYYY-MM-DD, account timezone; never assumed to be today). state is missing (no review saved), incomplete or complete (computed: a day declared complete with an unreviewed plan item is still incomplete). A field the user did not report is null and listed in unknownFields: treat it as unknown, never as missed. includeRevisions "list" adds the correction history (revision, token, time, note). appDayReview is the app\'s own Day Review for that date, read-only and never part of the execution review. Use the returned revisionToken as expectedRevision for execution_review_correct.',
    inputSchema: z.strictObject({ date: reviewDate, includeRevisions: z.enum(['none', 'list']).optional() }),
    outputSchema: output('get_execution_review', z.strictObject({ date: z.string(), state: z.enum(['missing', 'incomplete', 'complete']),
      review: z.looseObject({ revision: z.number().int(), revisionToken: z.string() }).nullable(), unknownFields: z.array(z.string()),
      revisions: z.array(z.looseObject({ revision: z.number().int(), revisionToken: z.string() })).optional(),
      appDayReview: z.looseObject({ state: z.string() }) })) },
  get_execution_reviews: { title: 'Get Execution Reviews', description: 'Read the review summaries of an explicit inclusive date range of at most 31 waking days (fromDate and toDate, YYYY-MM-DD). Every date is named: a day with no saved review is missing (not reviewed — never a failed or missed day), and missingDates, incompleteDates, completeDates and unreadableDates list them.',
    inputSchema: z.strictObject({ fromDate: reviewDate, toDate: reviewDate }),
    outputSchema: output('get_execution_reviews', z.looseObject({ fromDate: z.string(), toDate: z.string(),
      days: z.array(z.looseObject({ date: z.string() })), missingDates: z.array(z.string()), incompleteDates: z.array(z.string()),
      completeDates: z.array(z.string()), unreadableDates: z.array(z.string()) })) },
  get_task_review_history: { title: 'Get Task Review History', description: 'Read how ONE task went across reviewed days, newest first; occurrences survive later edits, moves and deletions. Name exactly one of: taskKey (from a save result or a review), itemId (a plan item id, optionally with its exact plan target), or seriesKey (a user-approved recurring slug). limit is 1-30 (default 30); for older entries pass the returned nextBeforeDate as beforeDate.',
    inputSchema: z.union([
      z.strictObject({ taskKey: z.string().regex(TASK_KEY), limit: z.number().int().min(1).max(REVIEW_LIMITS.historyEntries).optional(), beforeDate: reviewDate.optional() }),
      z.strictObject({ itemId: planItemId, target: targetInput.optional(), limit: z.number().int().min(1).max(REVIEW_LIMITS.historyEntries).optional(), beforeDate: reviewDate.optional() }),
      z.strictObject({ seriesKey: z.string().min(1).max(200), limit: z.number().int().min(1).max(REVIEW_LIMITS.historyEntries).optional(), beforeDate: reviewDate.optional() }),
    ]),
    outputSchema: output('get_task_review_history', z.looseObject({ taskKey: z.string().optional(), seriesKey: z.string().optional(),
      entries: z.array(z.looseObject({ date: z.string(), revision: z.number().int(), status: z.string() })), nextBeforeDate: z.string().nullable() })) },
});

export const REVIEW_WRITE_TOOLS = Object.freeze({
  execution_review_save: { scope: REVIEW_WRITE_SCOPE, noun: 'execution review', title: 'Save an approved daily execution review',
    description: 'Save the FIRST execution review of one waking day as ONE batch (sleep, main priority, every reviewed task, unplanned work, reflection — all in this one call). Save only after the user has explicitly approved this exact prepared review in the conversation: show it to them first; approval.approvedByUser true records that approval and must never be sent without it.'
      + REVIEW_DATE_RULES + REVIEW_FACT_RULES
      + ' If a review already exists for the date (CONFLICT), do not save again: read it with get_execution_review and use execution_review_correct.'
      + REVIEW_RETRY_RULES.replace('%REV%', ''),
    inputSchema: reviewSaveParameters.extend({ actionId: z.string().regex(ACTION_ID), capturedAt: z.string().regex(CAPTURED_AT) }),
    parameters: ({ actionId: _actionId, capturedAt: _capturedAt, ...rest }) => rest,
    outputSchema: z.union([reviewCommandResult('execution_review_save'), reviewUnknownWrite(false)]) },
  execution_review_correct: { scope: REVIEW_WRITE_SCOPE, noun: 'execution review correction', title: 'Correct a saved execution review', revised: true,
    description: 'Correct the saved execution review of one waking day. A correction replaces the WHOLE day review: send the complete corrected review (not only the changed part) plus a correctionNote saying what changed and why; it becomes the next revision and earlier revisions stay in the history. Show the user the change and get their explicit approval first. expectedRevision is the revisionToken from the latest get_execution_review (or from a save/correct result; if that result has supersededBy, read the day again first). STALE_REVISION means the review changed since that read: read it again, re-confirm with the user, then correct with a NEW actionId.'
      + REVIEW_DATE_RULES + REVIEW_FACT_RULES + REVIEW_RETRY_RULES.replace('%REV%', ', expectedRevision'),
    inputSchema: reviewCorrectParameters.extend({ actionId: z.string().regex(ACTION_ID), capturedAt: z.string().regex(CAPTURED_AT),
      expectedRevision: z.string().regex(REVIEW_REVISION) }),
    parameters: ({ actionId: _actionId, capturedAt: _capturedAt, expectedRevision: _expectedRevision, ...rest }) => rest,
    outputSchema: z.union([reviewCommandResult('execution_review_correct'), reviewUnknownWrite(true)]) },
});

function reviewUnknownResult(spec, parameters, code) {
  const result = { outcome: 'unknown', code, mayHaveCommitted: true,
    retry: { actionId: parameters.actionId, capturedAt: parameters.capturedAt,
      ...(spec.revised ? { expectedRevision: parameters.expectedRevision } : {}),
      date: parameters.date, sameParameters: true, newActionIdAllowed: false },
    verify: { tool: 'get_execution_review', date: parameters.date } };
  return { structuredContent: result, content: [{ type: 'text',
    text: `${code}: The ${spec.noun} for ${parameters.date} may already be saved. Retry with the same actionId, capturedAt${spec.revised ? ', expectedRevision' : ''} and the identical date, review, approval${spec.revised ? ' and correctionNote' : ''}; never a new actionId. Then verify with get_execution_review for ${parameters.date}.` }], isError: true };
}

// ── TASK-089: Learning Plan and learning session tools (backend contract: functions/README.md "Learning Plans and
// sessions", DECISIONS #66; tool layer: DECISIONS #67) ──
// The input schemas mirror functions/src/envelope.js `learningParameters`. There is no parameter for `reachable`,
// `checkedAt` or readiness anywhere: the Worker checks the links itself (reachability.js) and the backend computes readiness.
const LEARNING_LIMITS = Object.freeze({ title: 300, text: 2048, id: 256, list: 64, outcomeList: 20, newNodes: 300, minutes: 720 });
const LEARNING_REVISION = /^lrn1:[A-Za-z0-9_-]{43}$/;
const LEARNING_LISTS = ['objectives', 'prerequisites', 'tools', 'exercises', 'verification', 'recall'];
const notBlank = value => /\S/.test(value);
const learningId = z.string().min(1).max(LEARNING_LIMITS.id).refine(notBlank, 'Must not be blank.');
const learningString = (max = LEARNING_LIMITS.text) => z.string().min(1).max(max).refine(notBlank, 'Must not be blank.');
const learningList = (max = LEARNING_LIMITS.list) => z.array(learningString()).max(max);
const learningRevisionInput = z.string().regex(LEARNING_REVISION);
const learningActionFields = { actionId: z.string().regex(ACTION_ID), capturedAt: z.string().regex(CAPTURED_AT) };
/** Exactly one of the two keys. */
const oneOf = (value, a, b) => (value[a] === undefined) !== (value[b] === undefined);
const refuse = (context, message, path = []) => context.addIssue({ code: 'custom', message, path });

const learningStep = z.strictObject({ title: learningString(LEARNING_LIMITS.title) });
const learningLesson = z.strictObject({ lessonId: learningId.describe('An existing lesson to add steps to. Never together with title.').optional(),
  title: learningString(LEARNING_LIMITS.title).describe('The title of a NEW lesson.').optional(), steps: z.array(learningStep).max(LEARNING_LIMITS.newNodes).optional() })
  .refine(value => oneOf(value, 'lessonId', 'title'), 'A lesson has either a lessonId (existing) or a title (new).')
  .refine(value => value.lessonId === undefined || value.steps?.length, 'An existing lesson needs steps to add.');
const learningPhase = z.strictObject({ phaseId: learningId.describe('An existing phase to add lessons to. Never together with title.').optional(),
  title: learningString(LEARNING_LIMITS.title).describe('The title of a NEW phase.').optional(), lessons: z.array(learningLesson).max(LEARNING_LIMITS.newNodes).optional() })
  .refine(value => oneOf(value, 'phaseId', 'title'), 'A phase has either a phaseId (existing) or a title (new).')
  .refine(value => value.phaseId === undefined || value.lessons?.length, 'An existing phase needs lessons to add.')
  .refine(value => value.phaseId !== undefined || !value.lessons?.some(lesson => lesson.lessonId !== undefined), 'A new phase cannot hold an existing lesson.');
const planUpsertInput = z.strictObject({ ...learningActionFields,
  planId: learningId.describe('An existing plan to add to. Omit it to create a plan.').optional(),
  expectedRevision: learningRevisionInput.describe('Required with planId: the plan revision get_learning returned. Omit it for a new plan.').optional(),
  title: learningString(LEARNING_LIMITS.title).describe('Required for a new plan; not allowed with planId.').optional(),
  description: learningString().optional(), phases: z.array(learningPhase).max(LEARNING_LIMITS.newNodes).optional() })
  .superRefine((value, context) => {
    if (!oneOf(value, 'planId', 'title')) refuse(context, 'Give either a planId (add to that plan) or a title (create a plan).');
    if ((value.planId === undefined) !== (value.expectedRevision === undefined)) refuse(context, 'expectedRevision goes with planId, and only with it.', ['expectedRevision']);
    if (value.planId !== undefined && value.description !== undefined) refuse(context, 'The description of an existing plan cannot be changed.', ['description']);
    if (value.planId !== undefined && !value.phases?.length) refuse(context, 'Name at least one phase, lesson or step to add.', ['phases']);
    if (value.planId === undefined && value.phases?.some(phase => phase.phaseId !== undefined)) refuse(context, 'A new plan cannot hold an existing phase.', ['phases']);
  });

const isWebUrl = value => { try { return ['https:', 'http:'].includes(new URL(value).protocol); } catch { return false; } };
const learningMaterial = z.strictObject({ title: learningString(), url: learningString().refine(isWebUrl, 'Must be an http(s) address.').optional(),
  kind: learningString().optional(), access: z.enum(['open', 'login', 'offline']).optional() });
const learningMinutes = z.number().int().min(0).max(LEARNING_LIMITS.minutes).optional();
const learningContent = { ...Object.fromEntries(LEARNING_LISTS.map(name => [name, learningList().optional()])),
  materials: z.array(learningMaterial).max(LEARNING_LIMITS.list).optional(),
  timebox: z.strictObject({ learn: learningMinutes, do: learningMinutes, verify: learningMinutes, teach: learningMinutes })
    .refine(value => Object.values(value).reduce((sum, minutes) => sum + (minutes ?? 0), 0) <= LEARNING_LIMITS.minutes, `A session is limited to ${LEARNING_LIMITS.minutes} minutes.`).optional(),
  expectedOutcome: learningString().optional(),
  attach: z.strictObject({ target: z.union([calendarTarget, legacyTarget]), itemId: z.string().min(1).max(200), itemRevision: z.string().regex(ITEM_REVISION) })
    .describe('The plan item to link this session to: its plan target, itemId and revision exactly as get_plan/get_item returned them.').optional() };
const sessionPrepareInput = z.strictObject({ ...learningActionFields,
  sessionId: learningId.describe('An existing session to change. Omit it to prepare a new one.').optional(),
  expectedRevision: learningRevisionInput.describe('Required with sessionId: the revision get_learning_session returned. Omit it for a new session.').optional(),
  planId: learningId.describe('Required for a new session, with stepId; not allowed with sessionId.').optional(), stepId: learningId.optional(), ...learningContent })
  .superRefine((value, context) => {
    const creating = value.sessionId === undefined;
    if (creating !== (value.planId !== undefined) || creating !== (value.stepId !== undefined)) refuse(context, 'Give either a sessionId (change that session) or a planId with a stepId (prepare a new one).');
    if (creating !== (value.expectedRevision === undefined)) refuse(context, 'expectedRevision goes with sessionId, and only with it.', ['expectedRevision']);
    if (!creating && !Object.keys(learningContent).some(key => value[key] !== undefined)) refuse(context, 'Name at least one change.');
  });
const sessionOutcomeInput = z.strictObject({ ...learningActionFields, sessionId: learningId,
  expectedRevision: learningRevisionInput.describe('The session revision get_learning_session returned.'),
  outcome: z.strictObject({ gaps: learningList(LEARNING_LIMITS.outcomeList).describe('What is still open. Required: an empty list states that nothing is.'),
    summary: learningString().optional(), difficulties: learningList(LEARNING_LIMITS.outcomeList).optional(), evidence: learningList(LEARNING_LIMITS.outcomeList).optional() }) });

// What the backend answers (strict, as for every write: DECISIONS #60 on output coupling) and what the tool answers.
const learningReadiness = z.strictObject({ status: z.enum(['not_prepared', 'blocked', 'ready']), reasons: z.array(z.string()) });
const learningAttachment = z.strictObject({ state: z.enum(['attached', 'not_attached']), target: targetInput, itemId: z.string(),
  itemRevision: z.string().nullable(), code: z.string().nullable(), reason: z.string().nullable() });
const learningResultFields = { actionId: z.string(), changed: z.boolean(), deleted: z.boolean(), superseded: z.boolean(),
  revision: z.string().nullable(), previousRevision: z.string().nullable(), idempotentReplay: z.boolean() };
const LEARNING_RESULTS = Object.freeze({
  learning_plan_upsert: z.strictObject({ ...learningResultFields, planId: z.string(), created: z.boolean(),
    added: z.strictObject({ phases: z.number().int(), lessons: z.number().int(), steps: z.number().int() }), nextStepId: z.string().nullable() }),
  learning_session_prepare: z.strictObject({ ...learningResultFields, sessionId: z.string(), created: z.boolean(),
    readiness: learningReadiness.nullable(), attachment: learningAttachment.nullable() }),
  learning_session_record_outcome: z.strictObject({ ...learningResultFields, sessionId: z.string(), gapCount: z.number().int() }),
});
const learningResponse = kind => output(kind, LEARNING_RESULTS[kind]);
const learningReport = z.array(z.strictObject({ index: z.number().int(), checked: z.boolean(), reachable: z.boolean(), reason: z.string().nullable(), checkedAt: z.string().nullable() }));
const learningVerify = z.strictObject({ tool: z.enum(['get_learning', 'get_learning_session']), planId: z.string().optional(), sessionId: z.string().optional() });
const learningOutput = kind => z.union([
  learningResponse(kind).extend({ message: z.string(), ...(kind === 'learning_session_prepare' ? { linkChecks: learningReport.nullable() } : {}) }),
  z.strictObject({ outcome: z.literal('unknown'), code: z.enum(['PENDING_UNKNOWN', 'RETRYABLE_TRANSPORT']), mayHaveCommitted: z.literal(true),
    retry: z.strictObject({ actionId: z.string(), capturedAt: z.string(), expectedRevision: z.string().optional(), sameParameters: z.literal(true), newActionIdAllowed: z.literal(false) }),
    verify: learningVerify, message: z.string() }),
  z.strictObject({ outcome: z.enum(['unproven', 'earlier_attempt']), code: z.enum(['CONFLICT', 'IDEMPOTENCY_CONFLICT']), mayHaveCommitted: z.literal(true),
    actionIdFinished: z.literal(true), readBeforeNewActionId: z.literal(true), verify: learningVerify, message: z.string() }),
]);

const learningRules = (read, revised, look = read) => ` Read the message in every result before you report it. superseded: true means saved, but changed since: read it again (${read}) before building on it; its revision is withheld, because you have not read that version. deleted: true means saved, but deleted since: never recreate it on your own. An unknown outcome (PENDING_UNKNOWN or RETRYABLE_TRANSPORT) means neither saved nor failed: retry with the SAME actionId, capturedAt${revised} and identical parameters, at most twice and at least a minute apart, then tell the user it is not known yet and to try later; never use a new actionId for it. outcome "unproven" (a CONFLICT) also means neither saved nor not saved, and its actionId is finished: read ${look} and look for the change BEFORE any new actionId, and never redo it on your own. STALE_REVISION means it changed since you read it: read it again and confirm with the user; a new attempt then uses a NEW actionId.`;

export const LEARNING_READ_TOOLS = Object.freeze({
  get_learning: { title: 'Get learning plans',
    description: 'Read Learning Plans. Without parameters: every unfinished plan with its revision, progress, next unfinished step, a session already prepared for that step (nextStepSessionId) and the gaps carried over from its latest session, plus the newest recorded outcomes. With planId: that plan\'s phases, lessons and steps with their ids, its revision and its sessions; add phaseId for a phase that did not fit (lessonsOmitted). A count ending in Omitted means entries were left out, not that there are none. Pass the returned plan revision as expectedRevision to learning_plan_upsert.',
    inputSchema: z.strictObject({ planId: learningId.optional(), phaseId: learningId.optional() }).refine(value => value.phaseId === undefined || value.planId !== undefined, 'A phaseId needs its planId.'),
    outputSchema: output('get_learning', z.union([
      z.looseObject({ plans: z.array(z.looseObject({ planId: z.string(), title: z.string(), revision: z.string(), totalSteps: z.number().int(), completedSteps: z.number().int(),
        nextStep: z.looseObject({ stepId: z.string(), stepTitle: z.string() }).nullable(), nextStepSessionId: z.string().nullable(), carriedGaps: z.array(z.string()) })), plansOmitted: z.number().int(),
      recentOutcomes: z.array(z.looseObject({ sessionId: z.string() })), outcomesOmitted: z.number().int(), finishedPlans: z.array(z.looseObject({ planId: z.string(), title: z.string() })), finishedPlansOmitted: z.number().int() }),
      z.looseObject({ plan: z.looseObject({ planId: z.string(), title: z.string(), revision: z.string(), phases: z.array(z.looseObject({ phaseId: z.string(), title: z.string() })) }),
        sessions: z.array(z.looseObject({ sessionId: z.string(), stepId: z.string().nullable(), revision: z.string(), hasOutcome: z.boolean() })), sessionsOmitted: z.number().int() }),
    ])) },
  get_learning_session: { title: 'Get a learning session',
    description: 'Read ONE learning session: its content, revision, recorded outcome, plan step, the plan item it is linked to (planItem; null = linked to none) and its readiness, computed now. readiness "ready" is the only ready; "blocked" lists what is missing. A material\'s reachable and checkedAt are the result of the link check at that time, not a check made now. Use it to look for a change whose outcome was unknown or unproven. Pass the returned revision as expectedRevision to learning_session_prepare or learning_session_record_outcome.',
    inputSchema: z.strictObject({ sessionId: learningId }),
    outputSchema: output('get_learning_session', z.looseObject({ session: z.looseObject({ sessionId: z.string() }), revision: z.string(), readiness: learningReadiness,
      step: z.looseObject({ planId: z.string(), stepId: z.string(), completed: z.boolean() }).nullable(),
      planItem: z.looseObject({ target: z.looseObject({ store: z.string(), id: z.string() }), itemId: z.string(), revision: z.string() }).nullable() })) },
});

export const LEARNING_WRITE_TOOLS = Object.freeze({
  learning_plan_upsert: { scope: LEARNING_WRITE_SCOPE, noun: 'learning plan change', title: 'Create or extend a learning plan',
    description: 'Create ONE Learning Plan (title, optional description and phases), or ADD phases, lessons and steps to an existing one (planId + expectedRevision from get_learning). Name an existing phase or lesson by its id alone and give only what is new inside it; new entries go after the existing ones. It never renames, reorders, completes or removes anything. Show the user what will be added and get their agreement first.' + learningRules('get_learning', ', expectedRevision'),
    inputSchema: planUpsertInput },
  learning_session_prepare: { scope: LEARNING_WRITE_SCOPE, noun: 'learning session', title: 'Prepare a learning session',
    description: `Prepare ONE learning session for one plan step (planId + stepId from get_learning), or change a prepared one (sessionId + expectedRevision; omitted fields stay, a sent list replaces the old one). Show the user the session, its links and the plan item first and get their agreement. Never put personal data in a link. attach links it to a plan item and needs ${PLAN_WRITE_SCOPE} too. You cannot state that a link works or that a session is ready: this tool requests the first ${PROBE_LIMITS.links} https links to public hosts; the rest count as not reachable, so list key open materials first. Ready needs an objective, exercise, verification, minutes within the item's length and a reachable open material. Saved is not attached: attached only if attachment.state is "attached"; else say why, and read the plan item before offering another attach, also when the session was deleted (the item may still name it). readiness null means unknown, not "not ready".`
      + learningRules('get_learning_session', ', expectedRevision', 'get_learning_session, with the link in planItem')
      + ' outcome "earlier_attempt": this actionId had other parameters, and nothing was written now: read the session first.',
    inputSchema: sessionPrepareInput },
  learning_session_record_outcome: { scope: LEARNING_WRITE_SCOPE, noun: 'session outcome', title: 'Record how a learning session went',
    description: 'Record what happened in ONE learning session, once: gaps (what is still open; an empty list states that nothing is), and optionally summary, difficulties and evidence, only as the user stated or confirmed them. A recorded outcome is final. It does not complete the plan step: the user does that in the app.' + learningRules('get_learning_session', ', expectedRevision'),
    inputSchema: sessionOutcomeInput },
});
for (const [kind, spec] of Object.entries(LEARNING_WRITE_TOOLS)) { spec.outputSchema = learningOutput(kind); Object.freeze(spec); }

/** Where the change can be seen. A created record's id follows from the actionId (DECISIONS #66), so it is known even when no answer came. */
function learningRecord(kind, input) {
  const uuid = input.actionId.slice('act1_'.length);
  return kind === 'learning_plan_upsert' ? { tool: 'get_learning', planId: input.planId ?? `lp1_${uuid}` }
    : { tool: 'get_learning_session', sessionId: input.sessionId ?? `ls1_${uuid}` };
}
const readCall = ({ tool, planId, sessionId }) => `${tool} (${planId ? `planId ${planId}` : `sessionId ${sessionId}`})`;
const learningText = ({ message, ...answer }) => ({ type: 'text', text: `${message}\n${JSON.stringify(answer)}` });

function attachmentMessage(attachment, deleted) {
  if (!attachment) return 'This call did not ask to attach the session to a plan item.';
  const item = `plan item ${attachment.itemId} (${attachment.target.id})`;
  if (attachment.state === 'attached') return `Attached to ${item}.`;
  return `NOT attached to ${item}: ${attachment.code} (${attachment.reason}). Read that item with get_item before offering another attach${deleted
    ? '. The deleted session does not make the item free: it may still name that session, which get_item does not show; then a new attach is refused as already linked, and there is no tool to unlink it' : ', and use a new actionId for it'}.`;
}
function readinessMessage(readiness) {
  if (!readiness) return 'Readiness is unknown: it could not be computed. That is not the same as not ready.';
  if (readiness.status === 'ready') return 'The session is ready.';
  return readiness.status === 'blocked' ? `Not ready yet: ${readiness.reasons.join(', ')}.` : 'Not ready: the session has no content yet.';
}
function linkMessage(report, replay, read) {
  if (!report) return 'No materials were sent, so no link was checked; earlier check results stay as they were.';
  if (replay) return `Links: the results of this call's own check are left out, because the stored session can hold those of an earlier attempt; ${read} shows the stored ones.`;
  const failed = report.filter(entry => !entry.reachable);
  return `Links: ${report.length - failed.length} of ${report.length} materials reachable.${failed.length ? ` Not reachable: ${failed.map(entry => `materials[${entry.index}] ${entry.reason}`).join(', ')}.` : ''}`;
}

/** The tool's answer to a saved change. The revision of a superseded record is withheld: the caller has not read that version. */
function learningAnswer(kind, input, response, report) {
  const { result } = response;
  const read = readCall(learningRecord(kind, input));
  const parts = [result.deleted ? `Saved, but deleted since. Read again with ${read}, and do not recreate it unless the user asks for that.`
    : result.superseded ? `Saved, but changed since: read it again with ${read} before building on it. Its revision is withheld, because you have not read that version.`
      : result.changed ? 'Saved.' : 'Already stored exactly as sent, so nothing new was written to it.'];
  if (result.idempotentReplay) parts.push('This is the stored answer of an earlier attempt with this actionId; the record may have changed after it.');
  if (kind === 'learning_session_prepare') {
    parts.push(attachmentMessage(result.attachment, result.deleted), readinessMessage(result.readiness), linkMessage(report, result.idempotentReplay, read));
  } else if (kind === 'learning_session_record_outcome') parts.push('The plan step was not completed by this; the user completes it in the app.');
  return { ...response, result: { ...result, revision: result.superseded ? null : result.revision }, message: parts.join(' '),
    // A stored answer may rest on an earlier attempt's link check, so this call's results are never shown beside it (TASK-092).
    ...(kind === 'learning_session_prepare' ? { linkChecks: result.idempotentReplay ? null : report } : {}) };
}

/** Decided before the action's receipt is looked at, so they say nothing about an earlier attempt with the same actionId. */
const BEFORE_RECEIPT = new Set(['AUTH_REQUIRED', 'FORBIDDEN', 'INVALID_INPUT']);
const UNKNOWN_CODES = new Set(['PENDING_UNKNOWN', 'RETRYABLE_TRANSPORT']);
/** The Worker's own retries of an unknown answer: the identical command (same check results), each with a new requestId.
 *  None starts later than LEARNING_RETRY_WINDOW_MS after the first was sent. */
export const LEARNING_RETRY_DELAYS_MS = Object.freeze([1000, 3000]);
export const LEARNING_RETRY_WINDOW_MS = 15_000;
async function retryUnknown(send, { now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const startedAt = now();
  let unknown = null;
  for (let attempt = 0; ; attempt++) {
    try { return await send(); } catch (error) {
      // An earlier attempt may have written; a refusal that never looked at the receipt does not change that.
      if (unknown && BEFORE_RECEIPT.has(error?.code)) throw unknown;
      if (!UNKNOWN_CODES.has(error?.code)) throw error;
      unknown = error;
      if (attempt >= LEARNING_RETRY_DELAYS_MS.length || now() + LEARNING_RETRY_DELAYS_MS[attempt] - startedAt > LEARNING_RETRY_WINDOW_MS) throw error;
    }
    await sleep(LEARNING_RETRY_DELAYS_MS[attempt]);
  }
}

function learningFailure(kind, input, error, attempts) {
  const { noun } = LEARNING_WRITE_TOOLS[kind];
  const verify = learningRecord(kind, input), read = readCall(verify);
  const answer = (message, value) => { const result = { ...value, verify, message }; return { structuredContent: result, content: [learningText(result)], isError: true }; };
  const finished = `If it is there, it was saved: say so and do not send it again.${kind === 'learning_session_prepare' && input.attach
    ? ` Look at the plan item link too (planItem names ${input.attach.itemId} when it is attached): the link alone can be what was written, and it can be there without other changes. If the session itself is gone, the plan item may still name it, which get_item does not show.` : ''} If it is missing, tell the user, and use a new actionId only if they still want it, with the revision you have just read.`;
  if (error?.code === 'CONFLICT' && error.details?.outcome === 'unproven') {
    return answer(`CONFLICT, unproven: it cannot be proven whether this ${noun} was saved. Say neither that it was saved nor that it was not. This actionId is finished: do not retry it, and do not redo the change on your own. First read ${read} and look for the change. ${finished}`,
      { outcome: 'unproven', code: 'CONFLICT', mayHaveCommitted: true, actionIdFinished: true, readBeforeNewActionId: true });
  }
  if (error?.code === 'IDEMPOTENCY_CONFLICT' && kind === 'learning_session_prepare') {
    return answer(`IDEMPOTENCY_CONFLICT: this actionId was already received with an earlier attempt, and nothing was written now. This command differs from that attempt; new link check results alone are not a difference. Whether that attempt was saved is not known from this answer. This actionId is finished: do not retry it, and do not redo the change on your own. Wait until two minutes after the earlier attempt, then read ${read} and look for the change. ${finished}`,
      { outcome: 'earlier_attempt', code: 'IDEMPOTENCY_CONFLICT', mayHaveCommitted: true, actionIdFinished: true, readBeforeNewActionId: true });
  }
  if (!DEFINITIVE_WRITE_CODES.has(error?.code)) {
    const code = error?.code === 'RETRYABLE_TRANSPORT' ? error.code : 'PENDING_UNKNOWN';
    const revision = input.expectedRevision === undefined ? '' : ', expectedRevision';
    return answer(`${code}: not known yet whether this ${noun} was saved (attempts in this call: ${attempts}). Say neither that it was saved nor that it failed. Do not use a new actionId. Retry with the same actionId, capturedAt${revision} and identical parameters, at most twice and at least a minute apart. If it is still unknown then, stop, tell the user it is not known yet and to try later, and keep the actionId. Reading ${read} can show the change; not seeing it yet proves nothing.`,
      { outcome: 'unknown', code, mayHaveCommitted: true, retry: { actionId: input.actionId, capturedAt: input.capturedAt,
        ...(input.expectedRevision === undefined ? {} : { expectedRevision: input.expectedRevision }), sameParameters: true, newActionIdAllowed: false } });
  }
  // The backend names the current revision; it is left out, because it is no substitute for reading what changed.
  const { currentRevision: _currentRevision, ...details } = error.details ?? {};
  return { content: [{ type: 'text', text: `${error.code}: ${error.message}${Object.keys(details).length ? ` ${JSON.stringify(details)}` : ''}${BEFORE_RECEIPT.has(error.code)
    ? ' This is about this call only: if an earlier attempt with this actionId was unknown, it still is.' : ''}` }], isError: true };
}

/** Hosts a material can never sensibly name, and a check must not call: this Worker and the Action API. */
const ownHosts = env => [HOST, URL.canParse(env.CHRONASENSE_ACTION_API_URL) ? new URL(env.CHRONASENSE_ACTION_API_URL).hostname : ''];

const ALL_READ_TOOLS = Object.freeze({ ...READ_TOOLS, ...REVIEW_READ_TOOLS, ...LEARNING_READ_TOOLS });
const ALL_WRITE_TOOLS = Object.freeze({ ...WRITE_TOOLS, ...REVIEW_WRITE_TOOLS, ...LEARNING_WRITE_TOOLS });

const SUBJECT = /^[\x21-\x2b\x2d-\x7e]{1,256}$/;

/** TASK-029: the explicit allowlist — the owner, plus CHRONASENSE_SECOND_SUBJECT when it is set. A malformed owner,
 *  or a set second subject that is malformed or equal to the owner, is a configuration fault: everything is refused. */
export function allowedSubjects(env) {
  const owner = env.CHRONASENSE_OWNER_SUBJECT;
  const second = env.CHRONASENSE_SECOND_SUBJECT ?? '';
  if (typeof owner !== 'string' || !SUBJECT.test(owner)) throw new Error('owner-not-configured');
  if (second === '') return [owner];
  if (typeof second !== 'string' || !SUBJECT.test(second) || second === owner) throw new Error('owner-not-configured');
  return [owner, second];
}

function requireContext(env, ctx, requiredScope, nowSeconds = Math.floor(Date.now() / 1000)) {
  const allowed = allowedSubjects(env);
  const auth = ctx?.auth;
  const props = ctx?.props;
  // The grant's userId and its props.ownerSubject (the subject that owns this grant) were both set from the one
  // Access-verified subject at /authorize; they must still agree and still be allowlisted on every call.
  const subject = auth?.userId;
  if (!auth || !props || typeof auth.token !== 'string' || !auth.token || auth.audience !== RESOURCE
      || props.resource !== RESOURCE || props.issuer !== ISSUER || typeof subject !== 'string' || !allowed.includes(subject)
      || props.ownerSubject !== subject || !Number.isFinite(props.notBefore) || props.notBefore > nowSeconds
      || !Number.isFinite(auth.expiresAt) || auth.expiresAt <= nowSeconds) throw new Error('invalid-token');
  if (!Array.isArray(auth.scope) || !auth.scope.includes(requiredScope) || (requiredScope !== READ_SCOPE && !auth.scope.includes(READ_SCOPE))
    || auth.scope.some(scope => !KNOWN_SCOPES.includes(scope))
    || new Set(auth.scope).size !== auth.scope.length) throw new Error('insufficient-scope');
  // Forward only the one scope this call needs: the backend re-checks it, and never sees broader grants.
  return { subject, scopes: [requiredScope] };
}

export const requireReadContext = (env, ctx, nowSeconds) => requireContext(env, ctx, READ_SCOPE, nowSeconds);
export const requireWriteContext = (env, ctx, nowSeconds, scope = WRITE_SCOPE) => requireContext(env, ctx, scope, nowSeconds);

function challenge(error, requiredScope = READ_SCOPE, message = `The ${requiredScope} scope is required.`) {
  const scope = error?.message === 'insufficient-scope';
  if (!scope) message = 'Authentication is required.';
  return { content: [{ type: 'text', text: message }], isError: true,
    _meta: { 'mcp/www_authenticate': [`Bearer resource_metadata="${RESOURCE_METADATA}", error="${scope ? 'insufficient_scope' : 'invalid_token'}", scope="${requiredScope === READ_SCOPE ? READ_SCOPE : `${READ_SCOPE} ${requiredScope}`}"`] } };
}

async function actorRef(subject, cryptoImpl = globalThis.crypto) {
  const bytes = new TextEncoder().encode(`chronasense-action-actor-v1\n${subject}`);
  const digest = new Uint8Array(await cryptoImpl.subtle.digest('SHA-256', bytes));
  return `actor1:${btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

const commandFor = async (identity, deps, kind, { actionId, capturedAt }, parameters, expectedRevision) => ({ contractVersion: 1, actionId, kind,
  parameters, expectedRevision, actionProvenance: { version: 1, sourceKind: 'chatgpt_plugin', actionId,
    actorRef: await actorRef(identity.subject, deps.cryptoImpl), capturedAt } });

/** Worker variants (docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md sec. 9.1). The default is the full Worker. The forward-fix
 *  entry (src/forward-fix.js) passes `{ reviewTools: false }`: the five Execution Review Log tools are then never
 *  registered, so tools/list omits them and tools/call answers them exactly as any other unknown tool, and no request
 *  gets the review body cap. Scopes are NOT part of the variant: chronasense:review.write stays in KNOWN_SCOPES, so a
 *  grant that holds it keeps working for every other tool. TASK-089: the forward-fix stays exactly the 11 tools it was
 *  reviewed with, so it leaves the learning tools out as well (their scope stays known for the same reason). TASK-099:
 *  the learning-only entry (src/learning-only.js) hides the review tools and keeps the learning tools (16 tools). */
export const FULL_WORKER = Object.freeze({ reviewTools: true, learningTools: true });
export const REVIEW_TOOLS_HIDDEN = Object.freeze({ reviewTools: false, learningTools: false });
export const LEARNING_ONLY = Object.freeze({ reviewTools: false, learningTools: true });

export function createReadServer(env = {}, deps = {}, ctx = {}, variant = FULL_WORKER) {
  const server = new McpServer({ name: 'chronasense-private-reads', version: '1.0.0' }, { maxToolInputElements: MAX_TOOL_INPUT_ELEMENTS });
  const registerRead = (kind, spec) => {
    server.registerTool(kind, { ...spec, _meta: { securitySchemes: SCHEMES }, annotations: ANNOTATIONS }, async parameters => {
      let identity;
      try { identity = requireReadContext(env, ctx, deps.nowSeconds); }
      catch (error) { return challenge(error); }
      try {
        const response = await (deps.queryActionApi || queryActionApi)(env, { ...identity, kind, parameters }, deps);
        spec.outputSchema.parse(response);
        return { structuredContent: response, content: [{ type: 'text', text: JSON.stringify(response) }] };
      } catch (error) {
        return { content: [{ type: 'text', text: error?.code ? `${error.code}: ${error.message}` : 'ChronaSense data could not be read.' }], isError: true };
      }
    });
  };
  const registerWrite = (kind, spec) => {
    const { scope, noun: _noun, parameters: toParameters, destructive = false, revised = false, ...definition } = spec;
    server.registerTool(kind, { ...definition, _meta: { securitySchemes: writeSchemes(scope) },
      annotations: { readOnlyHint: false, destructiveHint: destructive, openWorldHint: false } }, async parameters => {
      let identity;
      try { identity = requireWriteContext(env, ctx, deps.nowSeconds, scope); }
      catch (error) { return challenge(error, scope); }
      try {
        const command = await commandFor(identity, deps, kind, parameters, toParameters(parameters), revised ? parameters.expectedRevision : null);
        const response = await (deps.commandActionApi || commandActionApi)(env, { ...identity, command }, deps);
        spec.outputSchema.parse(response);
        return { structuredContent: response, content: [{ type: 'text', text: JSON.stringify(response) }] };
      } catch (error) {
        if (!DEFINITIVE_WRITE_CODES.has(error?.code)) {
          return (scope === REVIEW_WRITE_SCOPE ? reviewUnknownResult : unknownWriteResult)(spec, parameters, error?.code === 'RETRYABLE_TRANSPORT' ? error.code : 'PENDING_UNKNOWN');
        }
        const details = error?.details ? ` ${JSON.stringify(error.details)}` : '';
        return { content: [{ type: 'text', text: error?.code ? `${error.code}: ${error.message}${details}` : `ChronaSense ${spec.noun} could not be ${revised ? 'applied' : 'created'}.` }], isError: true };
      }
    });
  };
  const registerLearningWrite = (kind, spec) => {
    server.registerTool(kind, { title: spec.title, description: spec.description, inputSchema: spec.inputSchema, outputSchema: spec.outputSchema,
      _meta: { securitySchemes: writeSchemes(spec.scope) },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: kind === 'learning_session_prepare' } }, async input => {
      let identity;
      try { identity = requireWriteContext(env, ctx, deps.nowSeconds, LEARNING_WRITE_SCOPE); }
      catch (error) { return challenge(error, LEARNING_WRITE_SCOPE); }
      if (input.attach) {
        // The link is a plan item write, and the backend asks for the scope of one: this command alone is signed with both.
        try { identity = { ...identity, scopes: [...identity.scopes, ...requireWriteContext(env, ctx, deps.nowSeconds, PLAN_WRITE_SCOPE).scopes].sort() }; }
        catch (error) { return challenge(error, `${LEARNING_WRITE_SCOPE} ${PLAN_WRITE_SCOPE}`, `Attaching a session to a plan item also needs the ${PLAN_WRITE_SCOPE} scope. Nothing was sent.`); }
      }
      const { actionId: _actionId, capturedAt: _capturedAt, expectedRevision = null, ...parameters } = input;
      let report = null, attempts = 0;
      try {
        if (parameters.materials) {
          const checked = await checkMaterials(parameters.materials, { fetchImpl: deps.probeFetch, now: deps.now, blockedHosts: ownHosts(env), ...deps.probeTimeouts });
          parameters.materials = checked.materials;
          report = checked.report;
        }
        const command = await commandFor(identity, deps, kind, input, parameters, expectedRevision);
        const response = await retryUnknown(() => { attempts++; return (deps.commandActionApi || commandActionApi)(env, { ...identity, command }, deps); }, deps);
        const answer = learningAnswer(kind, input, learningResponse(kind).parse(response), report);
        spec.outputSchema.parse(answer);
        return { structuredContent: answer, content: [learningText(answer)] };
      } catch (error) { return learningFailure(kind, input, error, attempts); }
    });
  };
  // The existing tools first, in their existing order (tools/list is unchanged for them); the review tools follow, then
  // the learning tools.
  for (const [kind, spec] of Object.entries(READ_TOOLS)) registerRead(kind, spec);
  for (const [kind, spec] of Object.entries(WRITE_TOOLS)) registerWrite(kind, spec);
  if (variant.reviewTools !== false) {
    for (const [kind, spec] of Object.entries(REVIEW_READ_TOOLS)) registerRead(kind, spec);
    for (const [kind, spec] of Object.entries(REVIEW_WRITE_TOOLS)) registerWrite(kind, spec);
  }
  if (variant.learningTools !== false) {
    for (const [kind, spec] of Object.entries(LEARNING_READ_TOOLS)) registerRead(kind, spec);
    for (const [kind, spec] of Object.entries(LEARNING_WRITE_TOOLS)) registerLearningWrite(kind, spec);
  }
  return server;
}

export function validateMcpRequestOrigin(request) {
  return hostHeaderValidationResponse(request, localhostAllowedHostnames().concat(HOST))
    || originValidationResponse(request, localhostAllowedOrigins().concat(HOST));
}

/** Every MCP request keeps the original 8 KiB body cap — byte-for-byte the same behaviour (and the same 413) for every
 *  existing tool and method. Only ONE JSON-RPC tools/call of a review write tool gets the larger cap, so a one-batch
 *  review (TASK-074 LIMITS.inputBytes = 30 KiB canonical, plus room for a client that escapes non-ASCII text) fits. The
 *  Worker's re-serialized command adds at most ~1 KiB, so the backend's 64 KiB request body is never exceeded
 *  (action-client.js also refuses an over-size command before sending it). TASK-089: the learning writes get the same cap
 *  (one session is up to 40 KiB); the check results add at most ~1.5 KiB to such a command. */
export const MCP_MAX_REQUEST_BODY_BYTES = 8192;
export const REVIEW_MAX_REQUEST_BODY_BYTES = 60 * 1024;

/** The most array entries and object keys that the arguments of one tool call may hold, counted before the tool's schema is checked
 *  (GHSA-46jr-4wx8-v453; the library's own default is no limit). The largest call the contract allows adds 300 steps, each in
 *  another existing lesson of another existing phase: 300 x 8 + 5 = 2,405. The largest session and review hold fewer. */
export const MAX_TOOL_INPUT_ELEMENTS = 4096;

async function readBodyPrefix(request, limit) {
  const reader = request.body?.getReader();
  if (!reader) return { bytes: new Uint8Array(), overflow: false };
  const bytes = new Uint8Array(limit);
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return { bytes: bytes.subarray(0, length), overflow: false };
    if (length + value.length > limit) {
      bytes.set(value.subarray(0, limit - length), length);
      void reader.cancel().catch(() => {});
      return { bytes, overflow: true };
    }
    bytes.set(value, length);
    length += value.length;
  }
}

const LARGE_CALL_PREFIX = /"method"\s*:\s*"tools\/call"/;

/** The body cap for this request: the review cap only for a single tools/call naming a review or learning write tool. */
export async function requestBodyLimit(request, variant = FULL_WORKER) {
  const large = [...(variant.reviewTools === false ? [] : Object.keys(REVIEW_WRITE_TOOLS)), ...(variant.learningTools === false ? [] : Object.keys(LEARNING_WRITE_TOOLS))];
  if (!large.length || request.method.toUpperCase() !== 'POST') return MCP_MAX_REQUEST_BODY_BYTES;
  const declared = Number(request.headers.get('Content-Length'));
  if (request.headers.has('Content-Length') && Number.isFinite(declared) && declared <= MCP_MAX_REQUEST_BODY_BYTES) return MCP_MAX_REQUEST_BODY_BYTES;
  let read;
  try { read = await readBodyPrefix(request.clone(), REVIEW_MAX_REQUEST_BODY_BYTES); }
  catch { return MCP_MAX_REQUEST_BODY_BYTES; }
  if (!read.overflow && read.bytes.length <= MCP_MAX_REQUEST_BODY_BYTES) return MCP_MAX_REQUEST_BODY_BYTES;
  const text = new TextDecoder().decode(read.bytes);
  if (read.overflow) {
    // Too large for any tool. Only the wording of the 413 depends on this: name the review cap to such a call.
    return LARGE_CALL_PREFIX.test(text) && new RegExp(`"name"\\s*:\\s*"(?:${large.join('|')})"`).test(text) ? REVIEW_MAX_REQUEST_BODY_BYTES : MCP_MAX_REQUEST_BODY_BYTES;
  }
  let message;
  try { message = JSON.parse(text); } catch { return MCP_MAX_REQUEST_BODY_BYTES; }
  return message && typeof message === 'object' && !Array.isArray(message) && message.method === 'tools/call'
    && large.includes(message.params?.name)
    ? REVIEW_MAX_REQUEST_BODY_BYTES : MCP_MAX_REQUEST_BODY_BYTES;
}

export async function handleMcpRequest(request, env = {}, deps = {}, ctx = {}, variant = FULL_WORKER) {
  const rejected = validateMcpRequestOrigin(request);
  if (rejected) return rejected;
  const maxRequestBodySize = await requestBodyLimit(request, variant);
  const handler = createMcpHandler(() => createReadServer(env, deps, ctx, variant), { legacy: 'stateless', maxRequestBodySize });
  return exposeToolScopes(await handler.fetch(request));
}

async function exposeToolScopes(response) {
  const contentType = response.headers.get('Content-Type') || '';
  if (!/application\/json|text\/event-stream/i.test(contentType)) return response;
  const original = await response.clone().text();
  let changed = false;
  const decorate = message => {
    for (const tool of message?.result?.tools || []) if (Object.hasOwn(ALL_READ_TOOLS, tool.name) || Object.hasOwn(ALL_WRITE_TOOLS, tool.name)) {
      tool.securitySchemes = Object.hasOwn(ALL_READ_TOOLS, tool.name) ? SCHEMES : writeSchemes(ALL_WRITE_TOOLS[tool.name].scope);
      changed = true;
    }
    return message;
  };
  let body;
  try {
    body = /text\/event-stream/i.test(contentType)
      ? original.split(/(\r?\n)/).map(line => line.startsWith('data: ') ? `data: ${JSON.stringify(decorate(JSON.parse(line.slice(6))))}` : line).join('')
      : JSON.stringify(decorate(JSON.parse(original)));
  } catch { return response; }
  if (!changed) return response;
  const headers = new Headers(response.headers);
  headers.delete('Content-Length');
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}
