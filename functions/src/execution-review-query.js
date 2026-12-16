// functions/src/execution-review-query.js
//
// TASK-076 — the three Execution Review Log reads (functions/README.md "Execution Review Log"; DECISIONS #58):
//
//   get_execution_review     one waking day's current review (or `missing`), its computed state, optionally the list of
//                            its revisions, and the app's own Day Review for that date echoed read-only (D5)
//   get_execution_reviews    one inclusive range of at most 31 days: every date named, a day without a review is
//                            `missing` — never a failed day
//   get_task_review_history  one task's reviewed occurrences (by task key, by plan item with carry wrappers unwrapped,
//                            or by series key), newest first, at most 30 per page with a cursor
//
// Every read is ONE bounded request against `uid_<uid>/executionReviews` with the ordinary owner token (the rules stay
// enforced): an exact child, or a REST key-range query (`orderBy="$key"` + startAt/endAt/limitToLast). Nothing scans a
// whole collection, nothing is read at app startup, and nothing here writes. Every date is explicit: no read defaults
// to "today". Every decision about the data (wire form, computed state, range and page shaping) is the shared TASK-074
// model's (functions/shared/execution-review-model.js).

import { ApiError } from './errors.js';
import { createPlanRead } from './plan-read.js';
import { MAX_BODY_BYTES } from './service-auth.js';
import { addCalendarDays } from '../shared/plan-tomorrow-model.js';
import { LIMITS, canonicalReviewHash, deriveReviewState, isExecutionReviewError, normalizeHistoryLimit, normalizeSeriesKey, normalizeWire,
  summarizeRange, taskHistoryPage, taskKeyFor, validateDateRange } from '../shared/execution-review-model.js';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const readAt = nowMs => new Date(nowMs).toISOString();
const authorityOf = (nowMs, extra) => ({ authority: 'execution_review_log', access: 'user_scoped', ...extra, readAt: readAt(nowMs) });
export const malformedReview = what => new ApiError('CONFLICT', 'The execution review log contains incompatible data.', { reason: `malformed-review-${what}` });

/** The model's typed refusal as the Action API's own error (same code; safe message; reason + details.field kept).
 *  Anything else propagates unchanged (an untyped error is a server fault and fails closed in action-api.js). */
export function reviewApiError(error) {
  if (!isExecutionReviewError(error)) return error;
  const details = error.details && Object.keys(error.details).length ? { ...error.details, reason: error.reason } : { reason: error.reason };
  return new ApiError(error.code, error.message, { reason: `review-${error.reason}`, details });
}
async function modelCall(fn) {
  try { return await fn(); } catch (error) { throw reviewApiError(error); }
}

/** A head (or revision copy) read back from RTDB as the model's normalized record (explicit nulls + unknownFields), or
 *  null when absent. Its content must hash to its own contentHash (the wire form round-trips exactly), so a record that
 *  was altered outside the model is refused (CONFLICT), never served or built upon. */
export async function readHeadRecord(raw) {
  if (raw === null) return null;
  const read = normalizeWire(raw);
  if (!read.ok) throw malformedReview('head');
  let hash;
  try { hash = await canonicalReviewHash(read.record); } catch { throw malformedReview('head'); }
  if (hash !== read.record.contentHash) throw malformedReview('head');
  return read;
}

// ── get_execution_review ────────────────────────────────────────────────────

/** Every API body is at most 64 KiB (service-auth.js MAX_BODY_BYTES, action-api.js); 1 KiB is kept for the envelope
 *  around `result` + `authority` (contractVersion, requestId, kind). */
export const REVIEW_RESPONSE_BUDGET = MAX_BODY_BYTES - 1024;
/** One app Day Review text field is echoed whole up to this length; a longer one omits the whole echo (never cut). */
export const APP_REVIEW_TEXT_MAX = 4000;
const APP_REVIEW_TEXT_FIELDS = ['win', 'waste', 'avoid', 'tomorrow'];

/** D5: the app's own Day Review (`rooms/uid_<uid>/reviews/<date>`) as a read-only echo of its known fields. It is the
 *  app's record, not an execution review: never merged into the review, never counted, never written here. */
export function appDayReviewEcho(raw) {
  if (raw === null) return { state: 'absent', readOnly: true };
  if (!object(raw)) return { state: 'unreadable', readOnly: true };
  const echo = { state: 'present', readOnly: true };
  for (const field of APP_REVIEW_TEXT_FIELDS) {
    const value = raw[field];
    if (typeof value === 'string' && value.length > APP_REVIEW_TEXT_MAX) return { state: 'omitted', readOnly: true, reason: 'field-too-large' };
    echo[field] = typeof value === 'string' ? value : null;
  }
  echo.unloggedOk = typeof raw.unloggedOk === 'boolean' ? raw.unloggedOk : null;
  echo.focusRating = Number.isFinite(raw.focusRating) ? raw.focusRating : null;
  echo.hasReconciliation = raw.reconciliation === 'reviewed_ok' || raw.reconciliation === 'left_unknown';
  echo.savedAt = Number.isFinite(raw._savedAt) ? raw._savedAt : null;
  return echo;
}

/** The revision list of one day from its immutable copies: number, token, time and correction note — never their content. */
export function revisionList(raw, headRevision) {
  if (raw === null) return [];
  if (!object(raw)) throw malformedReview('revisions');
  const list = [];
  for (const [key, copy] of Object.entries(raw)) {
    const n = /^r([1-9]\d?)$/.exec(key) ? Number(key.slice(1)) : NaN;
    if (!Number.isSafeInteger(n) || n > headRevision || !object(copy) || copy.revision !== n || typeof copy.revisionToken !== 'string') throw malformedReview('revisions');
    list.push({ revision: n, revisionToken: copy.revisionToken, updatedAt: Number.isFinite(copy.updatedAt) ? copy.updatedAt : null,
      correctionNote: typeof copy.correction?.note === 'string' ? copy.correction.note : null });
  }
  return list.sort((a, b) => a.revision - b.revision);
}

const bytesOf = value => Buffer.byteLength(JSON.stringify(value), 'utf8');

export async function getExecutionReview(identity, { domain, nowMs, parameters }) {
  const { date } = parameters;
  const includeRevisions = parameters.includeRevisions ?? 'none';
  const [rawHead, rawAppReview] = await Promise.all([
    domain.readExecutionReviewHead(identity, date),
    // The echo is auxiliary: an unknown read is reported as unavailable, it never fails the review read.
    domain.readAppDayReview(identity, date).then(value => ({ value }), () => ({ unavailable: true })),
  ]);
  const head = await readHeadRecord(rawHead);
  const result = { date, state: head ? deriveReviewState(head.record) : 'missing', review: head ? head.record : null,
    unknownFields: head ? head.unknownFields : [] };
  if (includeRevisions === 'list') result.revisions = head ? revisionList(await domain.readExecutionReviewRevisions(identity, date), head.record.revision) : [];
  const authority = authorityOf(nowMs, { date, recordIds: head ? [`days/${date}`] : [] });
  // The response rule (64 KiB, refused whole, never truncated): the review and its revision list are never cut. The
  // read-only echo is auxiliary, so when the whole body would not fit it is OMITTED with an explicit marker; when the
  // review plus its requested revision list alone would not fit, the read is refused whole (DOMAIN_LIMIT) and the caller
  // asks again without the list. The head itself is capped (LIMITS.headBytes) so a review alone always fits.
  if (bytesOf({ result, authority }) > REVIEW_RESPONSE_BUDGET) {
    throw new ApiError('DOMAIN_LIMIT', 'The review and its revision list exceed the 64 KiB response limit; request it with includeRevisions "none".',
      { reason: 'review-response-too-large', details: { limitBytes: MAX_BODY_BYTES } });
  }
  result.appDayReview = rawAppReview.unavailable ? { state: 'unavailable', readOnly: true } : appDayReviewEcho(rawAppReview.value);
  if (bytesOf({ result, authority }) > REVIEW_RESPONSE_BUDGET) result.appDayReview = { state: 'omitted', readOnly: true, reason: 'response-size' };
  return { result, authority };
}

// ── get_execution_reviews ───────────────────────────────────────────────────

export async function getExecutionReviews(identity, { domain, nowMs, parameters }) {
  const { fromDate, toDate } = parameters;
  await modelCall(() => validateDateRange(fromDate, toDate)); // <= 31 days, in order: refused before any read
  const raw = await domain.readExecutionReviewSummaries(identity, fromDate, toDate);
  if (raw !== null && !object(raw)) throw malformedReview('summaries');
  const range = await modelCall(() => summarizeRange({ fromDate, toDate, summaries: raw }));
  return { result: range, authority: authorityOf(nowMs, { fromDate, toDate }) };
}

// ── get_task_review_history ─────────────────────────────────────────────────

/** The task key a history read is about. A plan item id is unwrapped to its task's root id (carry wrappers removed);
 *  with an exact target, the stored item's own carriedFromId is used too, whatever state the item is in now. */
async function historyTaskKey(identity, { domain, nowMs, parameters }) {
  if (parameters.taskKey) return parameters.taskKey;
  let carriedFromId;
  if (parameters.target) {
    const reader = await createPlanRead(identity, { domain, nowMs });
    const stored = (await reader.itemsWithState(parameters.target)).find(({ item }) => item.id === parameters.itemId);
    if (!stored) throw new ApiError('NOT_FOUND', 'That plan item does not exist.', { reason: 'plan-item-absent' });
    carriedFromId = typeof stored.item.carriedFromId === 'string' ? stored.item.carriedFromId : undefined;
  }
  return modelCall(() => taskKeyFor({ itemId: parameters.itemId, carriedFromId }));
}

/** Newest-first page of one series: every task reviewed under it on each date. Whole dates only (a date's entries are
 *  never split across pages): a date that would take the page past `limit` starts the next page instead, so a page holds
 *  at most `limit` entries. The one exception is the page's first non-empty date, which is always included whole so the
 *  cursor always advances: when that date alone holds more than `limit` entries the page is that date only, and it is
 *  still at most LIMITS.tasks (30) entries, because a date holds at most one entry per reviewed task. */
export function seriesHistoryPage({ seriesKey, index, limit, beforeDate }) {
  const source = object(index) ? index : {};
  const dates = Object.keys(source).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date) && (!beforeDate || date < beforeDate)).sort().reverse();
  const entries = [];
  let used = 0;
  for (const date of dates) {
    if (entries.length >= limit) break;
    const members = source[date];
    const dated = [];
    if (object(members)) {
      for (const taskKey of Object.keys(members).sort()) {
        const raw = members[taskKey];
        if (!object(raw) || !Number.isSafeInteger(raw.revision) || typeof raw.status !== 'string') continue;
        dated.push({ date, taskKey, revision: raw.revision, status: raw.status, itemId: typeof raw.itemId === 'string' ? raw.itemId : null });
      }
    }
    if (entries.length > 0 && entries.length + dated.length > limit) break; // S1: never past `limit` but for the first date
    used++;
    entries.push(...dated);
  }
  // The read asked for limit + 1 dates: more dates than were used, or a full read, means older dates may remain.
  return { seriesKey, entries, nextBeforeDate: used && (used < dates.length || dates.length > limit) ? dates[used - 1] : null };
}

export async function getTaskReviewHistory(identity, deps) {
  const { domain, nowMs, parameters } = deps;
  const limit = await modelCall(() => normalizeHistoryLimit(parameters.limit));
  // beforeDate is exclusive; the REST range is inclusive, so the newest date asked for is the day before it.
  const range = { ...(parameters.beforeDate ? { endAt: addCalendarDays(parameters.beforeDate, -1) } : {}), limitToLast: limit + 1 };
  if (parameters.seriesKey !== undefined) {
    const seriesKey = await modelCall(() => normalizeSeriesKey(parameters.seriesKey));
    const raw = await domain.readSeriesReviewIndex(identity, seriesKey, range);
    if (raw !== null && !object(raw)) throw malformedReview('series-index');
    return { result: seriesHistoryPage({ seriesKey, index: raw, limit, beforeDate: parameters.beforeDate }),
      authority: authorityOf(nowMs, { seriesKey }) };
  }
  const taskKey = await historyTaskKey(identity, deps);
  const raw = await domain.readTaskReviewIndex(identity, taskKey, range);
  if (raw !== null && !object(raw)) throw malformedReview('task-index');
  const page = await modelCall(() => taskHistoryPage({ taskKey, index: raw, limit, beforeDate: parameters.beforeDate }));
  return { result: page, authority: authorityOf(nowMs, { taskKey }) };
}

export const REVIEW_HISTORY_MAX = LIMITS.historyEntries;
