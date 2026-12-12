// execution-review-model.js
//
// TASK-074 — the pure, shared model of the Durable Execution Review Log (P0).
// Spec: D:/ChronaSenseResearch/EXECUTION_REVIEW_LOG_AUDIT_20261213.md §3–§4; DECISIONS.md "Execution Review Log data model".
//
// One approved review per WAKING DAY, stored outside the room at `uid_<uid>/executionReviews/`:
//   days/<date>                      head: the current approved review (full content)
//   summaries/<date>                 compact projection of the head, for bounded range reads
//   revisions/<date>/r<n>            immutable full copy of every revision n (1..LIMITS.revisions)
//   taskIndex/<taskKey>/<date>       one compact entry per (stable task, waking day), for task history
//   seriesIndex/<seriesKey>/<date>/<taskKey>  optional grouping of a recurring habit planned fresh each day
//
// What this module decides, and nothing else:
//   - validation + normalization of a submitted review (facts vs ai separation, verbatim user text, the status and
//     root-cause vocabularies, explicit unknowns, waking-day date and overnight windows for any IANA zone, caps);
//   - canonical (RFC 8785) hashing, revision tokens, stable task keys and occurrence keys;
//   - the head record, its summary / task-index / series-index projections and the multi-path patch that writes them;
//   - the computed review state (missing / incomplete / complete) and coverage — an unreviewed plan item is listed in
//     coverage.unreviewedItemIds and is NEVER turned into "missed";
//   - the save / correction decisions (create, unchanged, CONFLICT, STALE_REVISION) and range / history read shaping;
//   - the RTDB wire form (pruned nulls and empty lists) and its exact inverse.
//
// Pure: no Firebase, no DOM, no network, no clock (every "now" is a parameter). Hashing uses the platform WebCrypto
// digest (globalThis.crypto.subtle — Node 20+ and every browser), as task-completion-model.js already does, so the
// hash and key helpers are async. Shared byte-identically with functions/shared/ (scripts/functions-shared.mjs).
// The app does not import it: no served file references it and nothing runs at app startup.
//
// Errors: every refusal is an ExecutionReviewError whose `code` is an Action API error code (functions/src/errors.js
// ERROR_CODES: INVALID_INPUT, DOMAIN_LIMIT, NOT_FOUND, CONFLICT, STALE_REVISION) and whose `reason` is a stable
// kebab-case diagnostic; `details.field` names the offending input path. Its message never contains user text, and a
// field path never echoes more than LIMITS.echoedKey characters of a caller-supplied key.

import { validPlanDate as planDateCheck, validPlanTimezone, localPlanDate, addCalendarDays } from './plan-tomorrow-model.js';
import { physicalTargetKey, FENCE_STORES } from './plan-item-origin.js';
import { parseOperationalDayId } from './personal-day-boundary-model.js';

export const EXECUTION_REVIEW_SCHEMA_VERSION = 1;
/** The top-level per-user node (NOT inside rooms/uid_<uid>): `uid_<uid>/${EXECUTION_REVIEW_ROOT}`. */
export const EXECUTION_REVIEW_ROOT = 'executionReviews';
/** The owner's zone. Callers still pass the account's validated timezone explicitly; nothing defaults to it silently. */
export const DEFAULT_REVIEW_TIMEZONE = 'Asia/Manila';

export const TASK_STATUSES = Object.freeze(['completed', 'partial', 'missed', 'intentionally_deferred', 'canceled', 'unknown']);
/** Root-cause vocabulary v1 (the owner's list). Additive: readers tolerate unknown future values, writers validate
 *  against the version they know. `other_unknown` may carry a short `otherLabel`. */
export const ROOT_CAUSE_VOCABULARY_VERSION = 1;
export const ROOT_CAUSES = Object.freeze([
  'sleep_recovery', 'distraction', 'competing_priorities', 'interruption', 'unrealistic_planning',
  'unclear_next_action', 'missing_dependency', 'procrastination_avoidance', 'illness', 'other_unknown',
]);
export const DISPOSITION_KINDS = Object.freeze(['rescheduled', 'carried_over', 'kept_open', 'dropped', 'delegated', 'none']);
/** What the USER declared about the review itself. `complete` is necessary, not sufficient, for reviewState complete. */
export const COMPLETENESS_VALUES = Object.freeze(['complete', 'partial']);
export const WAKE_TO_PRIORITY_BASES = Object.freeze(['user_reported', 'tracked']);
export const APPROVAL_CHANNELS = Object.freeze(['conversation']);
export const PLAN_STATES = Object.freeze(['present', 'tombstoned', 'relocated']);
export const REVIEW_STATES = Object.freeze(['missing', 'incomplete', 'complete']);

export const LIMITS = Object.freeze({
  tasks: 30,
  unplanned: 20,
  listItems: 10,           // obstacles, correctiveActions, recommendations
  reflection: 2000,
  aiSummary: 2000,
  userReason: 600,
  interpretation: 600,
  correctionNote: 600,
  shortText: 300,          // obstacle, corrective action, scheduled outcome, notes
  title: 200,              // = functions/src/envelope.js PLAN_TITLE_MAX
  snapshotTitle: 300,      // app-created plan titles are not capped by the Action API
  otherLabel: 60,
  itemId: 200,             // a plan item's ROOT id (after carry unwrapping), and any id that is not a carry id
  // A legacy carry id nests one `carry:<date>:` (17 chars) per hop, because every carry path sets carriedFromId to the
  // IMMEDIATE source id. 1024 keeps a task reviewable for (1024 - 200) / 17 = 48 hops even with a 200-char root id
  // (~58 hops for the app's ~20-char ids); past that the occurrence is refused typed (INVALID_INPUT item-id), never
  // split into a second identity. The byte caps below still bound the whole record.
  chainedItemId: 1024,
  unknownItems: 120,       // facts.unknownItemIds: remaining active plan items the user marks unknown in one list
  echoedKey: 64,           // a caller-supplied key is echoed into details.field truncated to this many characters
  minutes: 1440,
  revisions: 20,
  rangeDays: 31,
  historyEntries: 30,
  maxAgeDays: 400,
  futureSkewMs: 5 * 60 * 1000,
  // Byte bounds (UTF-8 of the canonical JSON). The submitted review stays well under the backend's 64 KiB request body
  // (functions/src/service-auth.js MAX_BODY_BYTES) with the envelope around it; the head (review + plan snapshots +
  // metadata) leaves room in a 64 KiB get_execution_review response for unknownFields and the revision list.
  inputBytes: 30 * 1024,
  headBytes: 48 * 1024,
});

export const SERIES_KEY_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const TASK_KEY_RE = /^tk1_[A-Za-z0-9_-]{43}$/;
export const REVISION_TOKEN_RE = /^err1:([1-9]\d{0,2}):([A-Za-z0-9_-]{43})$/;
export const UNPLANNED_ID_RE = /^u1_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ACTION_ID_RE = /^act1_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HASH_RE = /^[A-Za-z0-9_-]{43}$/;
const LOCAL_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const DISALLOWED_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const INSTANT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|([+-])(\d{2}):(\d{2}))$/;

// ── typed errors ─────────────────────────────────────────────────────────────

export const EXECUTION_REVIEW_ERROR_CODES = Object.freeze(['INVALID_INPUT', 'DOMAIN_LIMIT', 'NOT_FOUND', 'CONFLICT', 'STALE_REVISION']);

const SAFE_MESSAGES = Object.freeze({
  INVALID_INPUT: 'The execution review is not valid.',
  DOMAIN_LIMIT: 'The execution review exceeds a limit.',
  NOT_FOUND: 'The execution review or a reviewed task was not found.',
  CONFLICT: 'An execution review already exists for this date.',
  STALE_REVISION: 'The execution review has changed since it was read.',
});

export class ExecutionReviewError extends Error {
  /** @param {string} code one of EXECUTION_REVIEW_ERROR_CODES @param {string} reason kebab-case diagnostic
   *  @param {{field?: string, details?: object}} [options] */
  constructor(code, reason, { field, details } = {}) {
    if (!EXECUTION_REVIEW_ERROR_CODES.includes(code)) throw new Error(`unknown execution review error code ${code}`);
    super(SAFE_MESSAGES[code]);
    this.name = 'ExecutionReviewError';
    this.code = code;
    this.reason = reason;
    this.details = { ...(field ? { field } : {}), ...(details || {}) };
  }
}

/** Cross-copy safe check (the root module and functions/shared/ are distinct module instances). */
export function isExecutionReviewError(error) {
  return !!error && error.name === 'ExecutionReviewError' && EXECUTION_REVIEW_ERROR_CODES.includes(error.code);
}

/** plan-tomorrow-model's validPlanDate THROWS (RangeError) for an impossible month such as 2026-13-01 instead of
 *  answering false; every date check here goes through this guard so hostile input is a typed refusal. */
function validPlanDate(value) {
  try { return planDateCheck(value); } catch { return false; }
}

const invalid = (reason, field, details) => new ExecutionReviewError('INVALID_INPUT', reason, { field, details });
const limit = (reason, field, details) => new ExecutionReviewError('DOMAIN_LIMIT', reason, { field, details });

// ── canonical JSON + hashing ─────────────────────────────────────────────────

/** RFC 8785 (JCS) canonical JSON, the same semantics as functions/src/canonical-json.js `canonicalize`: keys ordered
 *  by UTF-16 code units, ECMAScript number/string serialization; throws on anything JSON cannot represent exactly. */
export function canonicalJson(value) {
  if (value === null || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('non-finite number is not canonical JSON');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') {
    if (LONE_SURROGATE.test(value)) throw new TypeError('lone surrogate is not canonical JSON');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object' && isPlainObject(value)) {
    return `{${Object.keys(value).sort().map(key => {
      if (LONE_SURROGATE.test(key)) throw new TypeError('lone surrogate is not canonical JSON');
      if (value[key] === undefined) throw new TypeError('undefined is not canonical JSON');
      return `${JSON.stringify(key)}:${canonicalJson(value[key])}`;
    }).join(',')}}`;
  }
  throw new TypeError(`${typeof value} is not canonical JSON`);
}

/** UTF-8 byte length of the canonical JSON text. */
export function canonicalByteLength(value) {
  return new globalThis.TextEncoder().encode(canonicalJson(value)).length;
}

async function sha256Base64Url(text) {
  const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new globalThis.TextEncoder().encode(text)));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** The user-approved content that identity, idempotency and revision tokens are computed over: the waking-day date and
 *  the account zone it was validated in, facts (without the server-derived taskKey/snapshot), ai and approval. The date
 *  binds a revision token to its day (identical content on two days never shares a token); the zone fixes what the
 *  date and the derived local wake/bedtimes mean, so a resend under another zone is a different review (CONFLICT or a
 *  correction), not a silent "unchanged". Accepts a normalized input or a head. */
export function canonicalReviewContent(reviewOrHead) {
  const facts = reviewOrHead.facts;
  return {
    date: reviewOrHead.date,
    timezone: reviewOrHead.timezone,
    facts: { ...facts, tasks: facts.tasks.map(({ taskKey, snapshot, ...task }) => task) },
    ai: reviewOrHead.ai,
    approval: reviewOrHead.approval,
  };
}

/** @returns {Promise<string>} 43-char base64url SHA-256 of the canonical approved content. */
export async function canonicalReviewHash(reviewOrHead) {
  return sha256Base64Url(canonicalJson(canonicalReviewContent(reviewOrHead)));
}

export function revisionToken(revision, contentHash) {
  if (!Number.isSafeInteger(revision) || revision < 1 || revision > LIMITS.revisions || typeof contentHash !== 'string' || !HASH_RE.test(contentHash)) {
    throw invalid('revision-token', 'revision');
  }
  return `err1:${revision}:${contentHash}`;
}

/** @returns {{revision:number, contentHash:string}|null} */
export function parseRevisionToken(token) {
  if (typeof token !== 'string') return null;
  const match = REVISION_TOKEN_RE.exec(token);
  if (!match) return null;
  const revision = Number(match[1]);
  return revision >= 1 && revision <= LIMITS.revisions ? { revision, contentHash: match[2] } : null;
}

// ── task identity ────────────────────────────────────────────────────────────

const OCARRY_PREFIX = 'ocarry1|';
const LEGACY_CARRY_PREFIX_RE = /carry:\d{4}-\d{2}-\d{2}:/y;

/** The id that stays stable for a task across move / edit / delete / carry-over: `carriedFromId || itemId`, with every
 *  carry wrapper removed. Every app carry path sets carriedFromId to the IMMEDIATE source id, so a legacy chain nests
 *  (`carry:<d2>:carry:<d1>:p123`, carriedFromId `carry:<d1>:p123`); an `ocarry1|<sourceDayId>|<sourceItemId>` id may wrap
 *  a legacy one. Unwrapping runs to a FIXED POINT — no depth cap, so a long chain never splits into a second identity.
 *  It terminates because every step strictly shortens the string, and it is linear: consecutive legacy prefixes are
 *  skipped with a sticky match and sliced once, and an ocarry step leaves no '|', so at most one follows. */
export function rootItemIdOf({ itemId, carriedFromId } = {}) {
  let root = typeof carriedFromId === 'string' && carriedFromId ? carriedFromId : itemId;
  if (typeof root !== 'string' || !root) throw invalid('item-id', 'itemId');
  for (;;) {
    if (root.startsWith(OCARRY_PREFIX)) {
      const cut = root.lastIndexOf('|');
      if (cut < OCARRY_PREFIX.length || cut === root.length - 1) return root;
      root = root.slice(cut + 1);
      continue;
    }
    let offset = 0;
    for (;;) {
      LEGACY_CARRY_PREFIX_RE.lastIndex = offset;
      if (!LEGACY_CARRY_PREFIX_RE.test(root) || LEGACY_CARRY_PREFIX_RE.lastIndex >= root.length) break;
      offset = LEGACY_CARRY_PREFIX_RE.lastIndex;
    }
    if (offset === 0) return root;
    root = root.slice(offset);
  }
}

/** Stable task key `tk1_<base64url sha256(rootItemId)>` — safe as an RTDB key. Moves keep the itemId and a carry-over
 *  points back with carriedFromId, so every occurrence of one task shares it. */
export async function taskKeyFor(snapshotOrOccurrence) {
  return `tk1_${await sha256Base64Url(rootItemIdOf(snapshotOrOccurrence || {}))}`;
}

/** One reviewed occurrence: a plan item on its plan day, reviewed for that waking-day date. JSON array text, so the
 *  key is unambiguous whatever characters the ids contain (operational ids embed '/', carry ids '|' and ':'). */
export function occurrenceKey({ store, targetId, itemId, planDate }) {
  return JSON.stringify([store, targetId, itemId, planDate]);
}

/** A user-approved slug grouping a recurring habit (e.g. "Morning Workout" -> "morning-workout"). Normalization only
 *  folds case, whitespace and separators; any other character is refused rather than silently dropped.
 *  @returns {string|null} null for null/undefined (not reported) */
export function normalizeSeriesKey(value, field = 'seriesKey') {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw invalid('series-key', field);
  const slug = value.normalize('NFKC').trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
  if (slug.length < 2 || slug.length > 48 || !SERIES_KEY_RE.test(slug)) throw invalid('series-key', field);
  return slug;
}

// ── dates, instants, waking-day windows ──────────────────────────────────────

const ZONE_CACHE_LIMIT = 64;
const localFormatters = new Map();

function localFormatter(timezone) {
  let formatter = localFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    if (localFormatters.size >= ZONE_CACHE_LIMIT) localFormatters.clear();
    localFormatters.set(timezone, formatter);
  }
  return formatter;
}

/** The local civil date and time of an instant in an IANA zone. @returns {{date:string, time:string}} */
export function localDateTimeOf(instantMs, timezone) {
  if (!validPlanTimezone(timezone)) throw invalid('timezone', 'timezone');
  const parts = Object.fromEntries(localFormatter(timezone).formatToParts(new Date(instantMs)).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}` };
}

/** Strict ISO-8601 instant WITH an offset (`Z` or ±HH:MM). Seconds and up to 3 fraction digits are optional.
 *  @returns {{iso:string, ms:number}} iso is canonical: seconds always, fraction only when non-zero, Z as +00:00 */
export function parseOffsetInstant(value, field) {
  if (typeof value !== 'string') throw invalid('instant', field);
  const match = INSTANT_RE.exec(value);
  if (!match) throw invalid('instant', field);
  const [, y, mo, d, h, mi, s = '00', frac = '', zone, sign, oh, om] = match;
  const date = `${y}-${mo}-${d}`;
  if (!validPlanDate(date) || Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) throw invalid('instant', field);
  const offsetMinutes = zone === 'Z' ? 0 : (sign === '-' ? -1 : 1) * (Number(oh) * 60 + Number(om));
  if (zone !== 'Z' && (Number(om) > 59 || Math.abs(offsetMinutes) > 14 * 60)) throw invalid('instant', field);
  const millis = frac ? Number(frac.padEnd(3, '0')) : 0;
  const ms = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s), millis) - offsetMinutes * 60000;
  const fraction = millis ? `.${String(millis).padStart(3, '0')}` : '';
  const offset = zone === 'Z' ? '+00:00' : `${sign}${oh}:${om}`;
  return { iso: `${date}T${h}:${mi}:${s}${fraction}${offset}`, ms };
}

/** An explicit waking-day date: required (never defaulted to "today"), a real calendar date, not after the account's
 *  local today (a review saved at 00:30 on D+1 for D is valid), and not more than LIMITS.maxAgeDays old. */
export function validateReviewDate(date, { timezone, nowMs } = {}) {
  if (date === undefined || date === null || date === '') throw invalid('date-required', 'date');
  if (!validPlanDate(date)) throw invalid('date', 'date');
  if (!validPlanTimezone(timezone)) throw invalid('timezone', 'timezone');
  if (!Number.isFinite(nowMs)) throw new TypeError('validateReviewDate needs nowMs');
  const today = localPlanDate(nowMs, timezone);
  if (date > today) throw invalid('future-date', 'date', { localToday: today });
  if (date < addCalendarDays(today, -LIMITS.maxAgeDays)) throw limit('date-too-old', 'date', { maxAgeDays: LIMITS.maxAgeDays });
  return date;
}

/** Inclusive range of at most LIMITS.rangeDays dates. @returns {string[]} */
export function validateDateRange(fromDate, toDate) {
  if (!validPlanDate(fromDate)) throw invalid(fromDate === undefined || fromDate === null ? 'date-required' : 'date', 'fromDate');
  if (!validPlanDate(toDate)) throw invalid(toDate === undefined || toDate === null ? 'date-required' : 'date', 'toDate');
  if (fromDate > toDate) throw invalid('range-order', 'toDate');
  const dates = [fromDate];
  while (dates.at(-1) < toDate) {
    if (dates.length >= LIMITS.rangeDays) throw limit('range-too-large', 'toDate', { maxDays: LIMITS.rangeDays });
    dates.push(addCalendarDays(dates.at(-1), 1));
  }
  return dates;
}

// ── generic input helpers ────────────────────────────────────────────────────

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Keys that only ever belong to the AI's interpretation, to the user's facts, or to the server. A key from the wrong
 *  side gets its own reason so a caller learns exactly which separation it broke. */
const AI_ONLY_KEYS = new Set(['summary', 'interpretation', 'interpretations', 'taskInterpretations', 'suggestedRootCauses', 'recommendations', 'recommendation', 'confidence', 'analysis', 'aiNote']);
const FACT_ONLY_KEYS = new Set(['status', 'userReason', 'rootCauses', 'otherLabel', 'reflection', 'obstacles', 'correctiveActions', 'correctiveAction', 'sleep', 'tasks', 'unplanned', 'unknownItemIds', 'mainPriority', 'completeness', 'wakeToPriority', 'actualMinutes', 'plannedMinutes', 'disposition', 'scheduledOutcome', 'occurrence', 'seriesKey']);
const SERVER_KEYS = new Set(['taskKey', 'snapshot', 'revision', 'revisionToken', 'contentHash', 'createdAt', 'updatedAt', 'provenance', 'coverage', 'reviewState', 'derived', 'correction', 'schemaVersion', 'rootCauseVocabularyVersion', 'emptyLists', 'unknownFields', 'timezone', 'date']);

/** A caller-supplied key as it may appear in details.field: at most LIMITS.echoedKey characters (never a split
 *  surrogate pair) plus the full length, so an error never carries unbounded user text. */
function echoKey(key) {
  if (key.length <= LIMITS.echoedKey) return key;
  let head = key.slice(0, LIMITS.echoedKey);
  if (/[\uD800-\uDBFF]$/.test(head)) head = head.slice(0, -1);
  return `${head}…(${key.length} chars)`;
}

function object(value, field, allowed, side) {
  if (!isPlainObject(value)) throw invalid('type', field);
  for (const key of Object.keys(value)) {
    if (allowed.includes(key)) continue;
    const at = `${field}.${echoKey(key)}`;
    if (side === 'facts' && AI_ONLY_KEYS.has(key)) throw invalid('ai-field-in-facts', at);
    if (side === 'ai' && FACT_ONLY_KEYS.has(key)) throw invalid('fact-field-in-ai', at);
    if (SERVER_KEYS.has(key)) throw invalid('server-field-in-input', at);
    throw invalid('unknown-field', at);
  }
  return value;
}

/** User text, kept VERBATIM (never trimmed or rewritten). null/undefined = not reported. Refused: non-strings, lone
 *  surrogates, control characters other than tab/newline/CR, whitespace-only text (send null instead) and text over
 *  its cap (DOMAIN_LIMIT — refused whole, never truncated). */
function text(value, field, max, { required = false } = {}) {
  if (value === null || value === undefined) {
    if (required) throw invalid('required', field);
    return null;
  }
  if (typeof value !== 'string') throw invalid('type', field);
  if (LONE_SURROGATE.test(value)) throw invalid('invalid-unicode', field);
  if (DISALLOWED_CONTROL.test(value)) throw invalid('control-character', field);
  if (!value.trim()) throw invalid('empty-text', field);
  if (value.length > max) throw limit('text-too-long', field, { limit: max });
  return value;
}

function oneOf(value, field, allowed, { required = false, reason = 'enum' } = {}) {
  if (value === null || value === undefined) {
    if (required) throw invalid('required', field);
    return null;
  }
  if (typeof value !== 'string' || !allowed.includes(value)) throw invalid(reason, field);
  return value;
}

function minutes(value, field) {
  if (value === null || value === undefined) return null;
  if (!Number.isSafeInteger(value) || value < 0) throw invalid('minutes', field);
  if (value > LIMITS.minutes) throw limit('minutes-too-large', field, { limit: LIMITS.minutes });
  return value;
}

/** null/undefined = not reported; [] = explicitly none. */
function list(value, field, max, each) {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) throw invalid('type', field);
  if (value.length > max) throw limit('too-many-items', field, { limit: max });
  return value.map((item, index) => each(item, `${field}.${index}`));
}

function rootCauseSet(value, field) {
  const causes = list(value, field, ROOT_CAUSES.length, (cause, at) => oneOf(cause, at, ROOT_CAUSES, { required: true, reason: 'unknown-root-cause' }));
  if (causes === null) return null;
  if (new Set(causes).size !== causes.length) throw invalid('duplicate-root-cause', field);
  return causes.sort((a, b) => ROOT_CAUSES.indexOf(a) - ROOT_CAUSES.indexOf(b));
}

function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

// ── occurrence refs ──────────────────────────────────────────────────────────

/** A plan item id: a carry id may be up to LIMITS.chainedItemId long, but its ROOT (rootItemIdOf) — and any id that is
 *  not a carry id — stays within LIMITS.itemId. */
function planItemId(value, field) {
  if (typeof value !== 'string' || !value || value.length > LIMITS.chainedItemId || LONE_SURROGATE.test(value) || DISALLOWED_CONTROL.test(value) || /[\t\n\r]/.test(value)
      || rootItemIdOf({ itemId: value }).length > LIMITS.itemId) {
    throw invalid('item-id', field);
  }
  return value;
}

/** The plan day a target id denotes, for the three plan stores. @returns {string|null} */
function planDateOfTarget(store, targetId) {
  if (!physicalTargetKey(store, targetId)) return null;
  if (store === 'calendar') return targetId.slice('cal1:'.length);
  if (store === 'legacy') return targetId;
  // personal-day-boundary-model's date check calls toISOString() on an Invalid Date and THROWS (RangeError) for an
  // impossible month or day (2026-13-01, -00-10, -12-32) instead of answering null; that is a typed refusal here.
  try { return parseOperationalDayId(targetId)?.boundaryStartDate ?? null; } catch { return null; }
}

function targetRef(value, field, keys) {
  object(value, field, keys, 'facts');
  const store = oneOf(value.store, `${field}.store`, FENCE_STORES, { required: true, reason: 'store' });
  if (typeof value.targetId !== 'string' || !planDateOfTarget(store, value.targetId)) throw invalid('target-id', `${field}.targetId`);
  return { store, targetId: value.targetId, itemId: planItemId(value.itemId, `${field}.itemId`) };
}

/** An occurrence names the exact plan item (store + target + itemId) on its plan day. P0 reviews a waking day's own
 *  plan, so planDate must be the review date and must agree with the target id. */
function occurrence(value, field, date) {
  const ref = targetRef(value, field, ['store', 'targetId', 'itemId', 'planDate']);
  if (!validPlanDate(value.planDate)) throw invalid('date', `${field}.planDate`);
  if (planDateOfTarget(ref.store, ref.targetId) !== value.planDate) throw invalid('target-plan-date-mismatch', `${field}.planDate`);
  if (value.planDate !== date) throw invalid('occurrence-plan-date', `${field}.planDate`);
  return { ...ref, planDate: value.planDate };
}

// ── facts ────────────────────────────────────────────────────────────────────

const MAX_WAKE_TO_BED_MS = 24 * 60 * 60 * 1000;

function sleepFacts(value, field, { date, timezone, nowMs }) {
  if (value === null || value === undefined) return null;
  object(value, field, ['plannedBedtime', 'actualBedtimeAt', 'actualWakeAt'], 'facts');
  let plannedBedtime = null;
  if (value.plannedBedtime !== null && value.plannedBedtime !== undefined) {
    const at = `${field}.plannedBedtime`;
    object(value.plannedBedtime, at, ['localTime', 'dayOffset'], 'facts');
    const { localTime, dayOffset } = value.plannedBedtime;
    if (typeof localTime !== 'string' || !LOCAL_TIME_RE.test(localTime)) throw invalid('local-time', `${at}.localTime`);
    if (dayOffset !== 0 && dayOffset !== 1) throw invalid('day-offset', `${at}.dayOffset`);
    // The waking day's bedtime window is [D 12:00, D+2 00:00): a same-day bedtime is in the afternoon or evening.
    if (dayOffset === 0 && localTime < '12:00') throw invalid('planned-bedtime-outside-waking-day', at);
    plannedBedtime = { localTime, dayOffset };
  }
  const instant = (raw, at) => {
    if (raw === null || raw === undefined) return null;
    const parsed = parseOffsetInstant(raw, at);
    if (parsed.ms > nowMs + LIMITS.futureSkewMs) throw invalid('future-instant', at);
    return { ...parsed, local: localDateTimeOf(parsed.ms, timezone) };
  };
  const wake = instant(value.actualWakeAt, `${field}.actualWakeAt`);
  const bed = instant(value.actualBedtimeAt, `${field}.actualBedtimeAt`);
  // Waking day D runs from the wake that starts it to the sleep that ends it, even when that sleep is after midnight.
  if (wake && wake.local.date !== date) throw invalid('wake-outside-waking-day', `${field}.actualWakeAt`);
  if (bed && !((bed.local.date === date && bed.local.time >= '12:00') || bed.local.date === addCalendarDays(date, 1))) {
    throw invalid('bedtime-outside-waking-day', `${field}.actualBedtimeAt`);
  }
  if (wake && bed && bed.ms <= wake.ms) throw invalid('bedtime-before-wake', `${field}.actualBedtimeAt`);
  // With the wake known, the sleep that ends the day comes at most 24 h after it: a bedtime on the evening of D+1 is
  // the NEXT waking day's bedtime, filed under the wrong day. (Without a wake only the window above applies.)
  if (wake && bed && bed.ms - wake.ms > MAX_WAKE_TO_BED_MS) throw invalid('bedtime-too-long-after-wake', `${field}.actualBedtimeAt`, { maxHours: 24 });
  // An all-unknown sleep block is the same statement as no sleep block (and is what the pruned wire form reads back).
  if (!plannedBedtime && !wake && !bed) return null;
  return {
    facts: { plannedBedtime, actualBedtimeAt: bed?.iso ?? null, actualWakeAt: wake?.iso ?? null },
    derived: { actualWakeLocal: wake ? `${wake.local.date}T${wake.local.time}` : null, actualBedtimeLocal: bed ? `${bed.local.date}T${bed.local.time}` : null },
  };
}

function wakeToPriority(value, field) {
  if (value === null || value === undefined) return null;
  object(value, field, ['minutes', 'basis'], 'facts');
  const delay = minutes(value.minutes, `${field}.minutes`);
  if (delay === null) throw invalid('required', `${field}.minutes`);
  return { minutes: delay, basis: oneOf(value.basis, `${field}.basis`, WAKE_TO_PRIORITY_BASES, { required: true }) };
}

function disposition(value, field) {
  if (value === null || value === undefined) return null;
  object(value, field, ['kind', 'note'], 'facts');
  return { kind: oneOf(value.kind, `${field}.kind`, DISPOSITION_KINDS, { required: true }), note: text(value.note, `${field}.note`, LIMITS.shortText) };
}

function taskFacts(value, field, date) {
  object(value, field, ['occurrence', 'seriesKey', 'status', 'scheduledOutcome', 'plannedMinutes', 'actualMinutes', 'userReason', 'rootCauses', 'otherLabel', 'correctiveAction', 'disposition'], 'facts');
  const rootCauses = rootCauseSet(value.rootCauses, `${field}.rootCauses`);
  const otherLabel = text(value.otherLabel, `${field}.otherLabel`, LIMITS.otherLabel);
  if (otherLabel !== null && !(rootCauses || []).includes('other_unknown')) throw invalid('other-label-without-other', `${field}.otherLabel`);
  return {
    occurrence: occurrence(value.occurrence, `${field}.occurrence`, date),
    seriesKey: normalizeSeriesKey(value.seriesKey, `${field}.seriesKey`),
    status: oneOf(value.status, `${field}.status`, TASK_STATUSES, { required: true, reason: 'status' }),
    scheduledOutcome: text(value.scheduledOutcome, `${field}.scheduledOutcome`, LIMITS.shortText),
    plannedMinutes: minutes(value.plannedMinutes, `${field}.plannedMinutes`),
    actualMinutes: minutes(value.actualMinutes, `${field}.actualMinutes`),
    userReason: text(value.userReason, `${field}.userReason`, LIMITS.userReason),
    rootCauses,
    otherLabel,
    correctiveAction: text(value.correctiveAction, `${field}.correctiveAction`, LIMITS.shortText),
    disposition: disposition(value.disposition, `${field}.disposition`),
  };
}

function unplannedFacts(value, field) {
  object(value, field, ['id', 'title', 'actualMinutes', 'note'], 'facts');
  if (typeof value.id !== 'string' || !UNPLANNED_ID_RE.test(value.id)) throw invalid('unplanned-id', `${field}.id`);
  return {
    id: value.id,
    title: text(value.title, `${field}.title`, LIMITS.title, { required: true }),
    actualMinutes: minutes(value.actualMinutes, `${field}.actualMinutes`),
    note: text(value.note, `${field}.note`, LIMITS.shortText),
  };
}

function mainPriority(value, field, tasks, unknownItemIds, date) {
  if (value === null || value === undefined) return null;
  object(value, field, ['ref', 'title', 'status', 'note'], 'facts');
  const ref = value.ref === null || value.ref === undefined ? null : targetRef(value.ref, `${field}.ref`, ['store', 'targetId', 'itemId']);
  const title = text(value.title, `${field}.title`, LIMITS.title);
  if (!ref && title === null) throw invalid('main-priority-unidentified', field);
  const status = oneOf(value.status, `${field}.status`, TASK_STATUSES, { required: true, reason: 'status' });
  if (ref && planDateOfTarget(ref.store, ref.targetId) !== date) throw invalid('main-priority-plan-date', `${field}.ref.targetId`);
  if (ref) {
    const task = tasks.find(t => t.occurrence.store === ref.store && t.occurrence.targetId === ref.targetId && t.occurrence.itemId === ref.itemId);
    if (task && task.status !== status) throw invalid('main-priority-status-mismatch', `${field}.status`);
    if (!task && unknownItemIds?.includes(ref.itemId) && status !== 'unknown') throw invalid('main-priority-status-mismatch', `${field}.status`);
  }
  return { ref, title, status, note: text(value.note, `${field}.note`, LIMITS.shortText) };
}

const FACT_KEYS = ['sleep', 'wakeToPriority', 'mainPriority', 'reflection', 'obstacles', 'correctiveActions', 'completeness', 'tasks', 'unplanned', 'unknownItemIds'];

/** facts.unknownItemIds: the remaining ACTIVE plan items of the day the user marks "unknown" in one compact list, so a
 *  day with more items than LIMITS.tasks detailed tasks can still be reviewed in full. Each id counts as reviewed with
 *  status unknown for coverage — never as missed. null = not given; [] = explicitly none. Whether each id is an active
 *  item of the plan day is checked against the plan in buildReviewHead. */
function unknownItemIdList(value, tasks) {
  const field = 'review.facts.unknownItemIds';
  const ids = list(value, field, LIMITS.unknownItems, planItemId);
  if (ids === null) return null;
  if (new Set(ids).size !== ids.length) throw invalid('duplicate-unknown-item-id', field);
  const detailed = new Set(tasks.map(task => task.occurrence.itemId));
  const overlap = ids.findIndex(id => detailed.has(id));
  if (overlap !== -1) throw invalid('unknown-item-also-detailed', `${field}.${overlap}`);
  return ids.sort(compareStrings);
}

function facts(value, ctx) {
  object(value, 'review.facts', FACT_KEYS, 'facts');
  if (!Array.isArray(value.tasks)) throw invalid(value.tasks === undefined ? 'required' : 'type', 'review.facts.tasks');
  if (!Array.isArray(value.unplanned)) throw invalid(value.unplanned === undefined ? 'required' : 'type', 'review.facts.unplanned');
  const tasks = list(value.tasks, 'review.facts.tasks', LIMITS.tasks, (task, at) => taskFacts(task, at, ctx.date));
  const seenOccurrences = new Set();
  const seenItems = new Set();
  for (const [index, task] of tasks.entries()) {
    const key = occurrenceKey(task.occurrence);
    if (seenOccurrences.has(key)) throw invalid('duplicate-occurrence', `review.facts.tasks.${index}.occurrence`);
    if (seenItems.has(task.occurrence.itemId)) throw invalid('duplicate-item-id', `review.facts.tasks.${index}.occurrence.itemId`);
    seenOccurrences.add(key);
    seenItems.add(task.occurrence.itemId);
  }
  tasks.sort((a, b) => compareStrings(occurrenceKey(a.occurrence), occurrenceKey(b.occurrence)));
  const unplanned = list(value.unplanned, 'review.facts.unplanned', LIMITS.unplanned, unplannedFacts);
  if (new Set(unplanned.map(u => u.id)).size !== unplanned.length) throw invalid('duplicate-unplanned-id', 'review.facts.unplanned');
  unplanned.sort((a, b) => compareStrings(a.id, b.id));
  const unknownItemIds = unknownItemIdList(value.unknownItemIds, tasks);
  const sleep = sleepFacts(value.sleep, 'review.facts.sleep', ctx);
  const shortList = key => list(value[key], `review.facts.${key}`, LIMITS.listItems, (item, at) => text(item, at, LIMITS.shortText, { required: true }));
  return {
    facts: {
      sleep: sleep?.facts ?? null,
      wakeToPriority: wakeToPriority(value.wakeToPriority, 'review.facts.wakeToPriority'),
      mainPriority: mainPriority(value.mainPriority, 'review.facts.mainPriority', tasks, unknownItemIds, ctx.date),
      reflection: text(value.reflection, 'review.facts.reflection', LIMITS.reflection),
      obstacles: shortList('obstacles'),
      correctiveActions: shortList('correctiveActions'),
      completeness: oneOf(value.completeness, 'review.facts.completeness', COMPLETENESS_VALUES),
      tasks,
      unplanned,
      unknownItemIds,
    },
    derived: sleep?.derived ?? { actualWakeLocal: null, actualBedtimeLocal: null },
  };
}

function aiPart(value, tasks) {
  const empty = { summary: null, taskInterpretations: null, recommendations: null };
  if (value === null || value === undefined) return empty;
  object(value, 'review.ai', ['summary', 'taskInterpretations', 'recommendations'], 'ai');
  const itemIds = new Set(tasks.map(t => t.occurrence.itemId));
  const interpretations = list(value.taskInterpretations, 'review.ai.taskInterpretations', LIMITS.tasks, (entry, at) => {
    object(entry, at, ['itemId', 'suggestedRootCauses', 'interpretation'], 'ai');
    const itemId = planItemId(entry.itemId, `${at}.itemId`);
    if (!itemIds.has(itemId)) throw invalid('interpretation-unknown-item', `${at}.itemId`);
    return { itemId, suggestedRootCauses: rootCauseSet(entry.suggestedRootCauses, `${at}.suggestedRootCauses`), interpretation: text(entry.interpretation, `${at}.interpretation`, LIMITS.interpretation) };
  });
  if (interpretations) {
    if (new Set(interpretations.map(i => i.itemId)).size !== interpretations.length) throw invalid('duplicate-interpretation', 'review.ai.taskInterpretations');
    interpretations.sort((a, b) => compareStrings(a.itemId, b.itemId));
  }
  return {
    summary: text(value.summary, 'review.ai.summary', LIMITS.aiSummary),
    taskInterpretations: interpretations,
    recommendations: list(value.recommendations, 'review.ai.recommendations', LIMITS.listItems, (item, at) => text(item, at, LIMITS.shortText, { required: true })),
  };
}

function approval(value) {
  if (!isPlainObject(value) || value.approvedByUser !== true) throw invalid('approval-required', 'approval');
  object(value, 'approval', ['approvedByUser', 'approvedVia'], null);
  return { approvedByUser: true, approvedVia: oneOf(value.approvedVia, 'approval.approvedVia', APPROVAL_CHANNELS, { required: true }) };
}

/**
 * Validates and normalizes one submitted daily review. Throws ExecutionReviewError on the first problem.
 * @param {{date:string, timezone:string, nowMs:number, review:{facts:object, ai?:object}, approval:object}} input
 * @returns {{date:string, timezone:string, facts:object, ai:object, approval:object, derived:object}}
 *   Every optional field is materialized (null = not reported; [] = explicitly none); tasks, unplanned items,
 *   interpretations and root-cause sets are in canonical order so a reordered resend hashes identically.
 */
export function validateReviewInput({ date, timezone, nowMs, review, approval: approvalInput } = {}) {
  const ctx = { date: validateReviewDate(date, { timezone, nowMs }), timezone, nowMs };
  if (!isPlainObject(review)) throw invalid('type', 'review');
  object(review, 'review', ['facts', 'ai'], null);
  if (review.facts === undefined || review.facts === null) throw invalid('required', 'review.facts');
  const { facts: normalizedFacts, derived } = facts(review.facts, ctx);
  const normalized = { date: ctx.date, timezone, facts: normalizedFacts, ai: aiPart(review.ai, normalizedFacts.tasks), approval: approval(approvalInput), derived };
  const bytes = canonicalByteLength(canonicalReviewContent(normalized));
  if (bytes > LIMITS.inputBytes) throw limit('review-too-large', 'review', { limitBytes: LIMITS.inputBytes, bytes });
  return normalized;
}

/** A required correction note (why the approved review is being replaced). */
export function validateCorrectionNote(value) {
  return text(value, 'correctionNote', LIMITS.correctionNote, { required: true });
}

// ── plan snapshots + coverage ────────────────────────────────────────────────

/**
 * The authoritative plan item copied into the review at save time, so later edits / moves / deletes of the plan item
 * never change the review. `raw` comes from the plan read model: { task|title, kind, when, whenDayOffset, whenTz,
 * durationMinutes, done, deleted, movedToDayId, carriedFromId, carriedFromDayId, planState }.
 */
export function normalizeTaskSnapshot(raw, field = 'snapshot') {
  if (!isPlainObject(raw)) throw new ExecutionReviewError('NOT_FOUND', 'occurrence-not-found', { field });
  const planState = oneOf(raw.planState, `${field}.planState`, PLAN_STATES, { required: true, reason: 'plan-state' });
  const title = raw.title ?? raw.task;
  if (typeof title !== 'string' || LONE_SURROGATE.test(title)) throw invalid('snapshot-title', `${field}.title`);
  if (title.length > LIMITS.snapshotTitle) throw limit('snapshot-title-too-long', `${field}.title`, { limit: LIMITS.snapshotTitle });
  const optionalString = (value, at, max = LIMITS.itemId) => {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value !== 'string' || value.length > max || LONE_SURROGATE.test(value)) throw invalid('snapshot-field', at);
    return value;
  };
  const durationMinutes = raw.durationMinutes ?? raw.plannedMinutes ?? null;
  return {
    title,
    kind: optionalString(raw.kind, `${field}.kind`),
    when: optionalString(raw.when, `${field}.when`),
    whenDayOffset: Number.isSafeInteger(raw.whenDayOffset) ? raw.whenDayOffset : 0,
    whenTz: optionalString(raw.whenTz, `${field}.whenTz`),
    plannedMinutes: Number.isSafeInteger(durationMinutes) && durationMinutes >= 0 ? durationMinutes : null,
    planState,
    planDone: raw.done === true,
    movedToDayId: optionalString(raw.movedToDayId, `${field}.movedToDayId`),
    carriedFromId: optionalString(raw.carriedFromId, `${field}.carriedFromId`, LIMITS.chainedItemId),
    carriedFromDayId: optionalString(raw.carriedFromDayId, `${field}.carriedFromDayId`),
  };
}

const DISAGREES_WITH_DONE = new Set(['missed', 'canceled', 'intentionally_deferred']);

/**
 * Coverage of the day's ACTIVE plan items by the review. An item the review does not mention is listed in
 * unreviewedItemIds — it is never assumed missed (nor done). planDisagreements is informational: the plan's checkbox
 * says done but the review says it did not happen, or the plan is unchecked but the review says completed.
 * Ids in unknownItemIds (facts.unknownItemIds) count as reviewed with status unknown, and never disagree with the plan.
 * @param {{planItems: Array<{itemId:string, done?:boolean}>, tasks: object[], unknownItemIds?: string[]|null}} input
 */
export function computeCoverage({ planItems, tasks, unknownItemIds = null } = {}) {
  if (!Array.isArray(planItems) || !Array.isArray(tasks)) throw new TypeError('computeCoverage needs planItems and tasks arrays');
  const plan = new Map();
  for (const item of planItems) {
    if (!item || typeof item.itemId !== 'string' || !item.itemId) throw new TypeError('plan item without itemId');
    plan.set(item.itemId, item.done === true);
  }
  const reviewed = new Map(tasks.map(task => [task.occurrence.itemId, task.status]));
  for (const itemId of unknownItemIds || []) if (!reviewed.has(itemId)) reviewed.set(itemId, 'unknown');
  const unreviewedItemIds = [...plan.keys()].filter(id => !reviewed.has(id)).sort(compareStrings);
  const planDisagreements = [];
  for (const [itemId, done] of plan) {
    const status = reviewed.get(itemId);
    if (status === undefined) continue;
    if ((done && DISAGREES_WITH_DONE.has(status)) || (!done && status === 'completed')) planDisagreements.push({ itemId, plan: done ? 'done' : 'open', review: status });
  }
  planDisagreements.sort((a, b) => compareStrings(a.itemId, b.itemId));
  return { planItemCount: plan.size, reviewedCount: plan.size - unreviewedItemIds.length, unreviewedItemIds, planDisagreements };
}

/** Computed, never asserted: complete = the user declared the review complete AND no active plan item is unreviewed.
 *  No record = missing. @param {object|null} head */
export function deriveReviewState(head) {
  if (!head) return 'missing';
  const unreviewed = head.coverage?.unreviewedItemIds;
  return head.facts?.completeness === 'complete' && Array.isArray(unreviewed) && unreviewed.length === 0 ? 'complete' : 'incomplete';
}

// ── head record ──────────────────────────────────────────────────────────────

function provenance(value) {
  if (!isPlainObject(value)) throw invalid('provenance', 'provenance');
  const keys = Object.keys(value).sort().join(',');
  if (keys !== 'actionId,actorRef,capturedAt,sourceKind'
      || typeof value.actionId !== 'string' || !ACTION_ID_RE.test(value.actionId)
      || typeof value.sourceKind !== 'string' || !/^[a-z_]{1,40}$/.test(value.sourceKind)
      || typeof value.actorRef !== 'string' || !/^actor1:[A-Za-z0-9_-]{1,100}$/.test(value.actorRef)
      || typeof value.capturedAt !== 'string' || value.capturedAt.length > 40 || !Number.isFinite(Date.parse(value.capturedAt))) {
    throw invalid('provenance', 'provenance');
  }
  return { sourceKind: value.sourceKind, actorRef: value.actorRef, actionId: value.actionId, capturedAt: value.capturedAt };
}

/**
 * Builds the head record for revision `revision` from a normalized review (validateReviewInput). Throws
 * NOT_FOUND when a reviewed occurrence has no plan snapshot, INVALID_INPUT for two occurrences of one task on one day,
 * DOMAIN_LIMIT past the revision or size cap.
 * @param {{review:object, snapshots: Map<string, object>|Record<string, object>, planItems: object[],
 *          revision:number, previousHead?:object|null, correctionNote?:string|null, provenance:object, nowMs:number}} input
 *   snapshots are keyed by occurrenceKey(occurrence); planItems are the day's active plan items for coverage.
 */
export async function buildReviewHead({ review, snapshots, planItems, revision, previousHead = null, correctionNote = null, provenance: provenanceInput, nowMs } = {}) {
  if (!Number.isFinite(nowMs)) throw new TypeError('buildReviewHead needs nowMs');
  if (!Number.isSafeInteger(revision) || revision < 1) throw invalid('revision', 'revision');
  if (revision > LIMITS.revisions) throw limit('revision-limit', 'revision', { limit: LIMITS.revisions });
  if (revision === 1 && (previousHead || correctionNote !== null)) throw invalid('first-revision-is-not-a-correction', 'revision');
  let correction = null;
  if (revision > 1) {
    if (!previousHead || previousHead.revision !== revision - 1 || previousHead.date !== review.date) throw invalid('revision-not-next', 'revision');
    correction = { note: validateCorrectionNote(correctionNote), previousRevision: previousHead.revision, previousRevisionToken: previousHead.revisionToken };
  }
  const lookup = key => (snapshots instanceof Map ? snapshots.get(key) : snapshots?.[key]);
  const seenTaskKeys = new Set();
  const tasks = [];
  for (const [index, task] of review.facts.tasks.entries()) {
    const raw = lookup(occurrenceKey(task.occurrence));
    if (!raw) throw new ExecutionReviewError('NOT_FOUND', 'occurrence-not-found', { field: `review.facts.tasks.${index}.occurrence` });
    const snapshot = normalizeTaskSnapshot(raw, `review.facts.tasks.${index}.snapshot`);
    const taskKey = await taskKeyFor({ itemId: task.occurrence.itemId, carriedFromId: snapshot.carriedFromId });
    if (seenTaskKeys.has(taskKey)) throw invalid('duplicate-task-key', `review.facts.tasks.${index}.occurrence`);
    seenTaskKeys.add(taskKey);
    tasks.push({ ...task, taskKey, snapshot });
  }
  const contentHash = await canonicalReviewHash(review);
  const coverage = computeCoverage({ planItems, tasks: review.facts.tasks, unknownItemIds: review.facts.unknownItemIds });
  const active = new Set(planItems.map(item => item.itemId));
  for (const [index, itemId] of (review.facts.unknownItemIds || []).entries()) {
    if (!active.has(itemId)) throw new ExecutionReviewError('NOT_FOUND', 'unknown-item-not-active', { field: `review.facts.unknownItemIds.${index}` });
  }
  const head = {
    schemaVersion: EXECUTION_REVIEW_SCHEMA_VERSION,
    rootCauseVocabularyVersion: ROOT_CAUSE_VOCABULARY_VERSION,
    date: review.date,
    timezone: review.timezone,
    revision,
    revisionToken: revisionToken(revision, contentHash),
    contentHash,
    createdAt: previousHead?.createdAt ?? nowMs,
    updatedAt: nowMs,
    provenance: provenance(provenanceInput),
    approval: review.approval,
    facts: { ...review.facts, tasks },
    ai: review.ai,
    coverage,
    reviewState: 'incomplete',
    derived: review.derived,
    correction,
  };
  head.reviewState = deriveReviewState(head);
  const bytes = canonicalByteLength(head);
  if (bytes > LIMITS.headBytes) throw limit('review-too-large', 'review', { limitBytes: LIMITS.headBytes, bytes });
  return head;
}

// ── projections ──────────────────────────────────────────────────────────────

/** Compact projection of a head for bounded range reads (~1 KiB). */
export function projectSummary(head) {
  const counts = Object.fromEntries(TASK_STATUSES.map(status => [status, 0]));
  for (const task of head.facts.tasks) if (Object.hasOwn(counts, task.status)) counts[task.status] += 1;
  counts.unknown += head.facts.unknownItemIds?.length ?? 0; // bulk-marked unknown items are reviewed-unknown
  counts.unplanned = head.facts.unplanned.length;
  counts.unreviewed = head.coverage.unreviewedItemIds.length;
  return {
    date: head.date,
    revision: head.revision,
    revisionToken: head.revisionToken,
    reviewState: deriveReviewState(head),
    counts,
    mainPriorityStatus: head.facts.mainPriority?.status ?? null,
    actualWakeAt: head.facts.sleep?.actualWakeAt ?? null,
    actualBedtimeAt: head.facts.sleep?.actualBedtimeAt ?? null,
    updatedAt: head.updatedAt,
  };
}

/** One entry per stable task for this day: { [taskKey]: entry }. Only the head counts, so a correction overwrites. */
export function projectTaskIndex(head) {
  const index = {};
  for (const task of head.facts.tasks) {
    index[task.taskKey] = {
      revision: head.revision,
      targetId: task.occurrence.targetId,
      itemId: task.occurrence.itemId,
      title: task.snapshot.title,
      status: task.status,
      rootCauses: task.rootCauses,
      userReason: task.userReason,
      seriesKey: task.seriesKey,
    };
  }
  return index;
}

/** { [seriesKey]: { [taskKey]: { revision, itemId, status } } } for tasks the user grouped into a series. */
export function projectSeriesIndex(head) {
  const index = {};
  for (const task of head.facts.tasks) {
    if (!task.seriesKey) continue;
    (index[task.seriesKey] ||= {})[task.taskKey] = { revision: head.revision, itemId: task.occurrence.itemId, status: task.status };
  }
  return index;
}

// ── RTDB wire form ───────────────────────────────────────────────────────────

/** RTDB prunes null and empty values; this does it explicitly and deterministically. */
export function pruneForWire(value) {
  if (value === null || value === undefined) return undefined;
  if (Array.isArray(value)) {
    const items = value.map(pruneForWire);
    if (items.some(item => item === undefined)) throw new TypeError('arrays written to RTDB must not hold empty values');
    return items.length ? items : undefined;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value).map(([key, item]) => [key, pruneForWire(item)]).filter(([, item]) => item !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value;
}

/** Optional lists whose [] (explicitly none) must survive pruning; everything else absent on the wire reads as null. */
function optionalListPaths(head) {
  const paths = [['facts.obstacles', head.facts.obstacles], ['facts.correctiveActions', head.facts.correctiveActions], ['facts.unknownItemIds', head.facts.unknownItemIds], ['ai.taskInterpretations', head.ai.taskInterpretations], ['ai.recommendations', head.ai.recommendations]];
  head.facts.tasks.forEach((task, index) => paths.push([`facts.tasks.${index}.rootCauses`, task.rootCauses]));
  (head.ai.taskInterpretations || []).forEach((entry, index) => paths.push([`ai.taskInterpretations.${index}.suggestedRootCauses`, entry.suggestedRootCauses]));
  return paths;
}

/** The head exactly as written to RTDB: nulls and empty lists pruned, `emptyLists` naming the explicit-none lists. */
export function headToWire(head) {
  const emptyLists = optionalListPaths(head).filter(([, value]) => Array.isArray(value) && value.length === 0).map(([path]) => path);
  return pruneForWire({ ...head, emptyLists: emptyLists.length ? emptyLists : null });
}

/** RTDB returns a dense array either as an array or as an object keyed "0".."n-1". @returns {Array|undefined|null} */
function wireArray(value) {
  if (value === undefined || value === null) return undefined;
  if (Array.isArray(value)) return value;
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.every((key, index) => key === String(index))) return keys.map(key => value[key]);
  }
  return null;
}

class WireError extends Error {}
const wireFail = reason => { throw new WireError(reason); };
const wireObject = value => (value === undefined ? {} : isPlainObject(value) ? value : wireFail('malformed-record'));
const wireString = value => (value === undefined ? null : typeof value === 'string' ? value : wireFail('malformed-record'));
const wireNumber = value => (value === undefined ? null : Number.isFinite(value) ? value : wireFail('malformed-record'));

function wireList(value, path, emptyLists, each = item => item) {
  const items = wireArray(value);
  if (items === null) wireFail('malformed-record');
  if (items === undefined) return emptyLists.has(path) ? [] : null;
  return items.map((item, index) => each(item, `${path}.${index}`));
}

function wireRequiredList(value, each) {
  const items = wireArray(value);
  if (items === null) wireFail('malformed-record');
  return (items || []).map(each);
}

/**
 * Inverse of headToWire for a record read back from RTDB. Readers are tolerant of FUTURE vocabulary values (an
 * unrecognized status or root cause is kept as-is) but refuse a structurally malformed record.
 * @returns {{ok:true, record:object, unknownFields:string[]} | {ok:false, reason:string}}
 *   unknownFields lists every facts path that is explicitly null (not reported).
 */
export function normalizeWire(wire) {
  try {
    if (!isPlainObject(wire)) wireFail('malformed-record');
    if (wire.schemaVersion !== EXECUTION_REVIEW_SCHEMA_VERSION) wireFail('unsupported-schema-version');
    const emptyLists = new Set(wireRequiredList(wire.emptyLists, path => (typeof path === 'string' ? path : wireFail('malformed-record'))));
    const f = wireObject(wire.facts);
    const sleepWire = f.sleep === undefined ? null : wireObject(f.sleep);
    const plannedWire = sleepWire?.plannedBedtime === undefined ? null : wireObject(sleepWire?.plannedBedtime);
    const wtp = f.wakeToPriority === undefined ? null : wireObject(f.wakeToPriority);
    const mp = f.mainPriority === undefined ? null : wireObject(f.mainPriority);
    const ref = value => (value === undefined ? null : (({ store, targetId, itemId }) => ({ store: wireString(store), targetId: wireString(targetId), itemId: wireString(itemId) }))(wireObject(value)));
    const tasks = wireRequiredList(f.tasks, (rawTask, index) => {
      const task = wireObject(rawTask);
      const occ = wireObject(task.occurrence);
      const snap = wireObject(task.snapshot);
      const disp = task.disposition === undefined ? null : wireObject(task.disposition);
      return {
        occurrence: { store: wireString(occ.store), targetId: wireString(occ.targetId), itemId: wireString(occ.itemId), planDate: wireString(occ.planDate) },
        seriesKey: wireString(task.seriesKey),
        status: wireString(task.status),
        scheduledOutcome: wireString(task.scheduledOutcome),
        plannedMinutes: wireNumber(task.plannedMinutes),
        actualMinutes: wireNumber(task.actualMinutes),
        userReason: wireString(task.userReason),
        rootCauses: wireList(task.rootCauses, `facts.tasks.${index}.rootCauses`, emptyLists, wireString),
        otherLabel: wireString(task.otherLabel),
        correctiveAction: wireString(task.correctiveAction),
        disposition: disp ? { kind: wireString(disp.kind), note: wireString(disp.note) } : null,
        taskKey: wireString(task.taskKey),
        snapshot: {
          title: wireString(snap.title), kind: wireString(snap.kind), when: wireString(snap.when), whenDayOffset: wireNumber(snap.whenDayOffset) ?? 0,
          whenTz: wireString(snap.whenTz), plannedMinutes: wireNumber(snap.plannedMinutes), planState: wireString(snap.planState), planDone: snap.planDone === true,
          movedToDayId: wireString(snap.movedToDayId), carriedFromId: wireString(snap.carriedFromId), carriedFromDayId: wireString(snap.carriedFromDayId),
        },
      };
    });
    const unplanned = wireRequiredList(f.unplanned, raw => {
      const item = wireObject(raw);
      return { id: wireString(item.id), title: wireString(item.title), actualMinutes: wireNumber(item.actualMinutes), note: wireString(item.note) };
    });
    const ai = wireObject(wire.ai);
    const coverage = wireObject(wire.coverage);
    const approvalWire = wireObject(wire.approval);
    const prov = wireObject(wire.provenance);
    const derived = wireObject(wire.derived);
    const correction = wire.correction === undefined ? null : wireObject(wire.correction);
    const record = {
      schemaVersion: wire.schemaVersion,
      rootCauseVocabularyVersion: wireNumber(wire.rootCauseVocabularyVersion),
      date: wireString(wire.date),
      timezone: wireString(wire.timezone),
      revision: wireNumber(wire.revision),
      revisionToken: wireString(wire.revisionToken),
      contentHash: wireString(wire.contentHash),
      createdAt: wireNumber(wire.createdAt),
      updatedAt: wireNumber(wire.updatedAt),
      provenance: { sourceKind: wireString(prov.sourceKind), actorRef: wireString(prov.actorRef), actionId: wireString(prov.actionId), capturedAt: wireString(prov.capturedAt) },
      approval: { approvedByUser: approvalWire.approvedByUser === true, approvedVia: wireString(approvalWire.approvedVia) },
      facts: {
        sleep: sleepWire ? {
          plannedBedtime: plannedWire ? { localTime: wireString(plannedWire.localTime), dayOffset: wireNumber(plannedWire.dayOffset) ?? 0 } : null,
          actualBedtimeAt: wireString(sleepWire.actualBedtimeAt),
          actualWakeAt: wireString(sleepWire.actualWakeAt),
        } : null,
        wakeToPriority: wtp ? { minutes: wireNumber(wtp.minutes), basis: wireString(wtp.basis) } : null,
        mainPriority: mp ? { ref: ref(mp.ref), title: wireString(mp.title), status: wireString(mp.status), note: wireString(mp.note) } : null,
        reflection: wireString(f.reflection),
        obstacles: wireList(f.obstacles, 'facts.obstacles', emptyLists, wireString),
        correctiveActions: wireList(f.correctiveActions, 'facts.correctiveActions', emptyLists, wireString),
        completeness: wireString(f.completeness),
        tasks,
        unplanned,
        unknownItemIds: wireList(f.unknownItemIds, 'facts.unknownItemIds', emptyLists, wireString),
      },
      ai: {
        summary: wireString(ai.summary),
        taskInterpretations: wireList(ai.taskInterpretations, 'ai.taskInterpretations', emptyLists, (raw, path) => {
          const entry = wireObject(raw);
          return { itemId: wireString(entry.itemId), suggestedRootCauses: wireList(entry.suggestedRootCauses, `${path}.suggestedRootCauses`, emptyLists, wireString), interpretation: wireString(entry.interpretation) };
        }),
        recommendations: wireList(ai.recommendations, 'ai.recommendations', emptyLists, wireString),
      },
      coverage: {
        planItemCount: wireNumber(coverage.planItemCount) ?? 0,
        reviewedCount: wireNumber(coverage.reviewedCount) ?? 0,
        unreviewedItemIds: wireRequiredList(coverage.unreviewedItemIds, wireString),
        planDisagreements: wireRequiredList(coverage.planDisagreements, raw => { const d = wireObject(raw); return { itemId: wireString(d.itemId), plan: wireString(d.plan), review: wireString(d.review) }; }),
      },
      reviewState: wireString(wire.reviewState),
      derived: { actualWakeLocal: wireString(derived.actualWakeLocal), actualBedtimeLocal: wireString(derived.actualBedtimeLocal) },
      correction: correction ? { note: wireString(correction.note), previousRevision: wireNumber(correction.previousRevision), previousRevisionToken: wireString(correction.previousRevisionToken) } : null,
    };
    if (!validPlanDate(record.date) || !Number.isSafeInteger(record.revision) || record.revision < 1 || !parseRevisionToken(record.revisionToken)
        || parseRevisionToken(record.revisionToken).revision !== record.revision || parseRevisionToken(record.revisionToken).contentHash !== record.contentHash
        || tasks.some(task => !task.status || !task.occurrence.itemId || !task.taskKey || task.snapshot.title === null)) {
      wireFail('malformed-record');
    }
    return { ok: true, record, unknownFields: unknownFactFields(record.facts) };
  } catch (error) {
    if (error instanceof WireError) return { ok: false, reason: error.message };
    throw error;
  }
}

/** Every facts path that is null (not reported). Arrays that are [] are explicit answers and are not listed.
 *  facts.unknownItemIds is a bulk answer about plan items, not a fact field, so its absence is not listed. */
export function unknownFactFields(facts) {
  const unknown = [];
  const walk = (value, path) => {
    if (path === 'facts.unknownItemIds') return;
    if (value === null) { unknown.push(path); return; }
    if (Array.isArray(value)) { value.forEach((item, index) => walk(item, `${path}.${index}`)); return; }
    if (typeof value === 'object') for (const [key, item] of Object.entries(value)) if (key !== 'snapshot' && key !== 'taskKey') walk(item, `${path}.${key}`);
  };
  walk(facts, 'facts');
  return unknown;
}

/** A summary read back from RTDB. @returns {object|null} null when malformed */
export function normalizeSummaryWire(date, wire) {
  if (!isPlainObject(wire) || wire.date !== date || !Number.isSafeInteger(wire.revision) || typeof wire.revisionToken !== 'string'
      || !REVIEW_STATES.includes(wire.reviewState) || wire.reviewState === 'missing') return null;
  const rawCounts = isPlainObject(wire.counts) ? wire.counts : {};
  const counts = Object.fromEntries([...TASK_STATUSES, 'unplanned', 'unreviewed'].map(key => [key, Number.isSafeInteger(rawCounts[key]) ? rawCounts[key] : 0]));
  return {
    date, state: wire.reviewState, revision: wire.revision, revisionToken: wire.revisionToken, reviewState: wire.reviewState, counts,
    mainPriorityStatus: typeof wire.mainPriorityStatus === 'string' ? wire.mainPriorityStatus : null,
    actualWakeAt: typeof wire.actualWakeAt === 'string' ? wire.actualWakeAt : null,
    actualBedtimeAt: typeof wire.actualBedtimeAt === 'string' ? wire.actualBedtimeAt : null,
    updatedAt: Number.isFinite(wire.updatedAt) ? wire.updatedAt : null,
  };
}

// ── the atomic write ─────────────────────────────────────────────────────────

/**
 * The ONE multi-path PATCH (relative to `uid_<uid>/executionReviews`) that writes a revision: head, summary, the
 * immutable revision copy, and every task-index / series-index change — including null for a task or series a
 * correction dropped, so history never double counts. Never touches a plan store.
 * @returns {Record<string, object|null>}
 */
export function buildReviewPatch(previousHead, head) {
  const date = head.date;
  if (!validPlanDate(date) || (previousHead && previousHead.date !== date)) throw invalid('date', 'date');
  const patch = {
    [`days/${date}`]: headToWire(head),
    [`summaries/${date}`]: pruneForWire(projectSummary(head)),
    [`revisions/${date}/r${head.revision}`]: headToWire(head),
  };
  const nextTasks = projectTaskIndex(head);
  const prevTasks = previousHead ? projectTaskIndex(previousHead) : {};
  for (const taskKey of Object.keys(prevTasks)) if (!Object.hasOwn(nextTasks, taskKey)) patch[`taskIndex/${taskKey}/${date}`] = null;
  for (const [taskKey, entry] of Object.entries(nextTasks)) {
    if (!TASK_KEY_RE.test(taskKey)) throw invalid('task-key', 'taskKey');
    patch[`taskIndex/${taskKey}/${date}`] = pruneForWire(entry);
  }
  const nextSeries = projectSeriesIndex(head);
  const prevSeries = previousHead ? projectSeriesIndex(previousHead) : {};
  for (const [seriesKey, members] of Object.entries(prevSeries)) {
    for (const taskKey of Object.keys(members)) if (!nextSeries[seriesKey]?.[taskKey]) patch[`seriesIndex/${seriesKey}/${date}/${taskKey}`] = null;
  }
  for (const [seriesKey, members] of Object.entries(nextSeries)) {
    if (!SERIES_KEY_RE.test(seriesKey)) throw invalid('series-key', 'seriesKey');
    for (const [taskKey, entry] of Object.entries(members)) patch[`seriesIndex/${seriesKey}/${date}/${taskKey}`] = pruneForWire(entry);
  }
  return patch;
}

/** Readback check after the PATCH: the stored head is exactly the intended revision. */
export function headMatches(record, intended) {
  return !!record && !!intended && record.revision === intended.revision && record.contentHash === intended.contentHash && record.revisionToken === intended.revisionToken;
}

// ── decisions ────────────────────────────────────────────────────────────────

/**
 * execution_review_save: a day has at most one review. Same content as the existing head = success, unchanged
 * (a safe retry); different content = CONFLICT review-exists (use a correction).
 * @returns {{kind:'create', revision:1} | {kind:'unchanged', head:object}}
 */
export function decideSave({ existingHead, contentHash }) {
  if (!existingHead) return { kind: 'create', revision: 1 };
  if (existingHead.contentHash === contentHash) return { kind: 'unchanged', head: existingHead };
  throw new ExecutionReviewError('CONFLICT', 'review-exists', { field: 'date', details: { revisionToken: existingHead.revisionToken } });
}

/**
 * execution_review_correct: whole-day replacement fenced by expectedRevision (the head's revision token).
 * Identical content to the current head is success, unchanged — also when the token is stale, because then the
 * correction has already been applied (a retry) and nothing would be written.
 * @returns {{kind:'correct', revision:number, previousHead:object} | {kind:'unchanged', head:object}}
 */
export function decideCorrection({ existingHead, expectedRevision, contentHash }) {
  if (!parseRevisionToken(expectedRevision)) throw invalid('expected-revision', 'expectedRevision');
  if (!existingHead) throw new ExecutionReviewError('NOT_FOUND', 'review-missing', { field: 'date' });
  if (existingHead.contentHash === contentHash) return { kind: 'unchanged', head: existingHead };
  if (existingHead.revisionToken !== expectedRevision) {
    throw new ExecutionReviewError('STALE_REVISION', 'stale-revision', { field: 'expectedRevision', details: { revisionToken: existingHead.revisionToken } });
  }
  if (existingHead.revision + 1 > LIMITS.revisions) throw limit('revision-limit', 'date', { limit: LIMITS.revisions });
  return { kind: 'correct', revision: existingHead.revision + 1, previousHead: existingHead };
}

// ── reads ────────────────────────────────────────────────────────────────────

/**
 * Shapes a bounded range read. A day with no summary is MISSING — never failed execution. A summary that cannot be
 * read is reported separately rather than guessed.
 * @param {{fromDate:string, toDate:string, summaries: Record<string, object>|null}} input summaries keyed by date
 */
export function summarizeRange({ fromDate, toDate, summaries }) {
  const dates = validateDateRange(fromDate, toDate);
  const source = isPlainObject(summaries) ? summaries : {};
  const result = { fromDate, toDate, days: [], missingDates: [], incompleteDates: [], completeDates: [], unreadableDates: [] };
  for (const date of dates) {
    if (source[date] === undefined || source[date] === null) {
      result.days.push({ date, state: 'missing' });
      result.missingDates.push(date);
      continue;
    }
    const summary = normalizeSummaryWire(date, source[date]);
    if (!summary) {
      result.days.push({ date, state: 'unreadable' });
      result.unreadableDates.push(date);
      continue;
    }
    result.days.push(summary);
    (summary.reviewState === 'complete' ? result.completeDates : result.incompleteDates).push(date);
  }
  return result;
}

export function normalizeHistoryLimit(value) {
  if (value === undefined || value === null) return LIMITS.historyEntries;
  if (!Number.isSafeInteger(value) || value < 1) throw invalid('limit', 'limit');
  if (value > LIMITS.historyEntries) throw limit('history-limit', 'limit', { limit: LIMITS.historyEntries });
  return value;
}

/**
 * Newest-first page of one task's occurrence reviews from `taskIndex/<taskKey>` (already bounded by the query).
 * @param {{taskKey:string, index: Record<string, object>|null, limit?:number, beforeDate?:string}} input
 */
export function taskHistoryPage({ taskKey, index, limit: pageLimit, beforeDate } = {}) {
  if (typeof taskKey !== 'string' || !TASK_KEY_RE.test(taskKey)) throw invalid('task-key', 'taskKey');
  if (beforeDate !== undefined && beforeDate !== null && !validPlanDate(beforeDate)) throw invalid('date', 'beforeDate');
  const size = normalizeHistoryLimit(pageLimit);
  const source = isPlainObject(index) ? index : {};
  const dates = Object.keys(source).filter(date => validPlanDate(date) && (!beforeDate || date < beforeDate)).sort().reverse();
  const entries = [];
  for (const date of dates.slice(0, size)) {
    const raw = source[date];
    if (!isPlainObject(raw) || !Number.isSafeInteger(raw.revision) || typeof raw.status !== 'string') continue;
    entries.push({
      date, revision: raw.revision, status: raw.status,
      rootCauses: (wireArray(raw.rootCauses) || null)?.filter(cause => typeof cause === 'string') ?? null,
      userReason: typeof raw.userReason === 'string' ? raw.userReason : null,
      targetId: typeof raw.targetId === 'string' ? raw.targetId : null,
      itemId: typeof raw.itemId === 'string' ? raw.itemId : null,
      title: typeof raw.title === 'string' ? raw.title : null,
      seriesKey: typeof raw.seriesKey === 'string' ? raw.seriesKey : null,
    });
  }
  return { taskKey, entries, nextBeforeDate: dates.length > size ? dates[size - 1] : null };
}
