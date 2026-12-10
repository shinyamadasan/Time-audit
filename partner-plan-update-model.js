// partner-plan-update-model.js
//
// TASK-067 — the allowlist boundary for `uid_<uid>/shared/planUpdate`: a PLAN-ONLY refresh of what a linked
// partner sees, written by the Action API (functions/src/partner-plan-update.js) after a plan change made outside
// the app (Claude/MCP). The open app's publishSharedAccountability() stays the only writer of the rest of `/shared`
// and its `.set()` replaces the whole node, so the app's next publish always supersedes (removes) a planUpdate.
//
// What it may carry is exactly what the publisher already chose to share in Settings › Partner:
//   - the full current-day list (id, title, when, done) when `settings.partnerShareDailyTasks === true`;
//   - otherwise the day's TOP PRIORITIES only, through the same 3-item privacy belt as the summary card.
// It never carries time, progress, timeline, so-far or tomorrow data: the server cannot know them truthfully.
//
// Pure: no DOM, no Firebase, no clock. Shared byte-identically with functions/shared/ (scripts/functions-shared.mjs).
// Old viewers never read `planUpdate` (validateSharedPayload / validatePartnerViewProjection allowlist other keys).

export const PLAN_UPDATE_SCHEMA_VERSION = 1;
export const MAX_PLAN_UPDATE_PRIORITIES = 3; // mirrors MAX_SHARED_PRIORITIES / PLAN_MAX: the same privacy belt
export const MAX_PLAN_UPDATE_TASKS = 100; // mirrors partner-view-model MAX_DAILY_TASKS
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function validTimezone(value) {
  if (typeof value !== 'string' || !value) return false;
  try { new Intl.DateTimeFormat('en-CA', { timeZone: value }); return true; } catch { return false; }
}

/** The calendar date of `nowMs` in an explicit IANA zone (same formatter as the app's getDateInTZ). */
export function planUpdateDateKey(nowMs, timezone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(nowMs));
}

function cleanTask(input) {
  if (!object(input)) return null;
  const id = cleanText(input.id, 200);
  const title = cleanText(input.title, 200);
  if (!id || !title) return null;
  const out = { id, title, done: input.done === true };
  const when = cleanText(input.when, 5);
  if (TIME_RE.test(when)) out.when = when;
  return out;
}

function cleanTasks(items, limit) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(items) ? items : []) {
    if (out.length >= limit) break;
    const task = cleanTask(raw);
    if (!task || seen.has(task.id)) continue;
    seen.add(task.id);
    out.push(task);
  }
  return out;
}

/** The app's own priority/secondary split (index.html planItemKindOf): only `kind: 'task'` is secondary. */
const isPriority = item => !(item && item.kind === 'task');

/**
 * Builds the exact `planUpdate` payload, field by field. `items` are the CURRENT authoritative day's active plan
 * items in record order ({ id|itemId, task|title, kind, done, when }). `basedOn` is the `publisher.updatedAt` of the
 * app publish this update was computed AFTER (0 when the app has never published). Returns null when the minimum
 * shape is missing, so a broken build can never write a half-formed node.
 */
export function buildPartnerPlanUpdate({ timezone, dateKey, updatedAt, basedOn, dailyTasksShared, items } = {}) {
  if (!validTimezone(timezone) || typeof dateKey !== 'string' || !DATE_RE.test(dateKey)) return null;
  if (!Number.isFinite(updatedAt) || !Number.isFinite(basedOn) || basedOn < 0) return null;
  const shared = dailyTasksShared === true;
  const source = (Array.isArray(items) ? items : []).filter(item => object(item) && item.deleted !== true)
    .filter(item => shared || isPriority(item))
    .map(item => ({ id: item.id ?? item.itemId, title: item.title ?? item.task, done: item.done, when: item.when }));
  const out = {
    schemaVersion: PLAN_UPDATE_SCHEMA_VERSION,
    timezone,
    dateKey,
    updatedAt: Math.trunc(updatedAt),
    basedOn: Math.trunc(basedOn),
    dailyTasksShared: shared,
  };
  const tasks = cleanTasks(source, shared ? MAX_PLAN_UPDATE_TASKS : MAX_PLAN_UPDATE_PRIORITIES);
  if (tasks.length) out.tasks = tasks; // RTDB drops an empty array; the validator reads absence as "nothing planned"
  return out;
}

/** Re-validates an incoming (untrusted) `planUpdate` node. Returns null when missing or malformed. */
export function validatePartnerPlanUpdate(value) {
  if (!object(value) || value.schemaVersion !== PLAN_UPDATE_SCHEMA_VERSION) return null;
  if (!validTimezone(value.timezone) || typeof value.dateKey !== 'string' || !DATE_RE.test(value.dateKey)) return null;
  if (!Number.isFinite(value.updatedAt) || !Number.isFinite(value.basedOn) || value.basedOn < 0) return null;
  if (typeof value.dailyTasksShared !== 'boolean') return null;
  if (value.tasks !== undefined && !Array.isArray(value.tasks)) return null;
  const shared = value.dailyTasksShared === true;
  return {
    schemaVersion: PLAN_UPDATE_SCHEMA_VERSION,
    timezone: value.timezone,
    dateKey: value.dateKey,
    updatedAt: Math.trunc(value.updatedAt),
    basedOn: Math.trunc(value.basedOn),
    dailyTasksShared: shared,
    tasks: cleanTasks(value.tasks, shared ? MAX_PLAN_UPDATE_TASKS : MAX_PLAN_UPDATE_PRIORITIES),
  };
}

/**
 * The viewer's gate. A validated planUpdate is used only when BOTH hold:
 *   - it describes the publisher's current day, as the VIEWER computes it now in the publisher's timezone;
 *   - it was computed after the app publish it sits next to: `basedOn` equals that publish's `publisher.updatedAt`
 *     (or 0 when there is no valid app publish). The server reads `/shared` before the plan and writes conditionally
 *     on that read, so the equality proves the plan data is at least as new as the app's projection — without
 *     comparing a server clock with a device clock.
 * `summaryUpdatedAt` is the validated summary's `publisher.updatedAt`, or null when the summary is absent/invalid.
 */
export function isPlanUpdateCurrent(update, { summaryUpdatedAt = null, nowMs } = {}) {
  if (!object(update) || !Number.isFinite(nowMs)) return false;
  const expectedBase = Number.isFinite(summaryUpdatedAt) ? Math.trunc(summaryUpdatedAt) : 0;
  if (update.basedOn !== expectedBase) return false;
  try { return planUpdateDateKey(nowMs, update.timezone) === update.dateKey; } catch { return false; }
}

/**
 * Server dedupe: does the app-published `partnerView` (raw, untrusted) already show exactly what this update would?
 * Then nothing is written, so a live app's richer labels ("In progress", "Logged") are never shadowed.
 */
export function partnerViewAlreadyShows(update, rawPartnerView) {
  if (!object(update) || !object(rawPartnerView) || !object(rawPartnerView.today)) return false;
  const today = rawPartnerView.today;
  if (today.dateKey !== update.dateKey) return false;
  const tasks = update.tasks || [];
  if (update.dailyTasksShared) {
    if (today.dailyTasksShared !== true) return false;
    const published = cleanTasks(today.dailyTasks == null ? [] : today.dailyTasks, MAX_PLAN_UPDATE_TASKS);
    return JSON.stringify(published) === JSON.stringify(tasks);
  }
  if (today.dailyTasksShared === true) return false;
  const priorities = (Array.isArray(today.priorities) ? today.priorities : []).slice(0, MAX_PLAN_UPDATE_PRIORITIES);
  const key = list => JSON.stringify(list.map(p => [cleanText(p.title, 200), p.done === true, TIME_RE.test(cleanText(p.when ?? p.plannedTime, 5)) ? cleanText(p.when ?? p.plannedTime, 5) : '']));
  return key(priorities) === key(tasks);
}

/** Server dedupe: the same content as an existing planUpdate bound to the same app publish (updatedAt ignored). */
export function samePlanUpdateContent(a, b) {
  if (!object(a) || !object(b)) return false;
  const content = value => JSON.stringify([value.timezone, value.dateKey, value.basedOn, value.dailyTasksShared, value.tasks || []]);
  return content(a) === content(b);
}

const api = {
  PLAN_UPDATE_SCHEMA_VERSION, MAX_PLAN_UPDATE_PRIORITIES, MAX_PLAN_UPDATE_TASKS, planUpdateDateKey,
  buildPartnerPlanUpdate, validatePartnerPlanUpdate, isPlanUpdateCurrent, partnerViewAlreadyShows, samePlanUpdateContent,
};
globalThis.PartnerPlanUpdateModel = api;
