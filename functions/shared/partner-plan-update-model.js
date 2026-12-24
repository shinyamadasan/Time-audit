// partner-plan-update-model.js
//
// TASK-067 — the allowlist boundary for `uid_<uid>/shared/planUpdate`: a PLAN-ONLY refresh of what a linked
// partner sees, written by the Action API (functions/src/partner-plan-update.js) after a plan change made outside
// the app (Claude/MCP). The open app's publishSharedAccountability() stays the only writer of the rest of `/shared`
// and its `.set()` replaces the whole node, so the app's next publish always supersedes (removes) a planUpdate.
//
// It exists ONLY while the publisher shares the full daily list (Settings › Partner, `partnerShareDailyTasks === true`)
// and then carries exactly that list (id, title, when, done). A priorities-only publisher gets no planUpdate at all:
// the card keeps the app's own "not sharing" state, so it never flips between rows and that message (TASK-067 rework,
// orchestrator decision 2026-12-10), and no item id leaves the account. It never carries time, progress, timeline,
// so-far or tomorrow data: the server cannot know them truthfully.
//
// TASK-105: while the current day is still empty, and only before noon in the publisher's timezone, it also carries the
// immediately previous day's list as `previousDay` ({dateKey, tasks}, the same four task fields), so an empty new day
// does not erase last night's plan. The app publishes the same field as `partnerView.previousDay`.
//
// Pure: no DOM, no Firebase, no clock. Shared byte-identically with functions/shared/ (scripts/functions-shared.mjs).
// Old viewers never read `planUpdate` (validateSharedPayload / validatePartnerViewProjection allowlist other keys).

export const PLAN_UPDATE_SCHEMA_VERSION = 1;
export const MAX_PLAN_UPDATE_TASKS = 100; // mirrors partner-view-model MAX_DAILY_TASKS
/** The viewer's clock guard, the same 5 minutes the card applies to the app's `publisher.updatedAt`. */
export const MAX_PLAN_UPDATE_FUTURE_MS = 5 * 60_000;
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

/**
 * TASK-105 — the one rule for sending a previous day's plan: before noon on the wall clock of `timezone` it is the calendar
 * date before today there; from noon on (or for an unusable timezone) null. The viewer applies the same rule again on
 * every read, so a list that is still in the node after noon is never shown.
 */
export function keptPreviousDateKey(nowMs, timezone) {
  if (!Number.isFinite(nowMs) || !validTimezone(timezone)) return null;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(nowMs));
  if (hour >= 12) return null;
  return new Date(Date.parse(planUpdateDateKey(nowMs, timezone)) - 86_400_000).toISOString().slice(0, 10); // calendar arithmetic: no DST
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

/** The active plan items ({ id|itemId, task|title, done, when }) as clean rows. */
const planTasks = items => cleanTasks((Array.isArray(items) ? items : []).filter(item => object(item) && item.deleted !== true)
  .map(item => ({ id: item.id ?? item.itemId, title: item.title ?? item.task, done: item.done, when: item.when })), MAX_PLAN_UPDATE_TASKS);

/** A received `previousDay`, or null. An absent list is a day with nothing left in it (RTDB drops empty arrays). */
function cleanPreviousDay(value) {
  if (!object(value) || typeof value.dateKey !== 'string' || !DATE_RE.test(value.dateKey)) return null;
  if (value.tasks !== undefined && !Array.isArray(value.tasks)) return null;
  return { dateKey: value.dateKey, tasks: cleanTasks(value.tasks, MAX_PLAN_UPDATE_TASKS) };
}

/**
 * Builds the exact `planUpdate` payload, field by field. `items` are the CURRENT authoritative day's active plan
 * items ({ id|itemId, task|title, done, when }). `basedOn` is the `publisher.updatedAt` of the app publish this update
 * was computed AFTER (0 when the app has never published). Returns null when the publisher does not share the full
 * daily list, or when the minimum shape is missing, so a broken build can never write a half-formed node.
 * `previousDay` ({ dateKey, items }) is included only beside an empty current day, for yesterday, before noon.
 */
export function buildPartnerPlanUpdate({ timezone, dateKey, updatedAt, basedOn, dailyTasksShared, items, previousDay } = {}) {
  if (dailyTasksShared !== true) return null;
  if (!validTimezone(timezone) || typeof dateKey !== 'string' || !DATE_RE.test(dateKey)) return null;
  if (!Number.isFinite(updatedAt) || updatedAt <= 0 || !Number.isFinite(basedOn) || basedOn < 0) return null;
  const out = {
    schemaVersion: PLAN_UPDATE_SCHEMA_VERSION,
    timezone,
    dateKey,
    updatedAt: Math.trunc(updatedAt),
    basedOn: Math.trunc(basedOn),
    dailyTasksShared: true,
  };
  const tasks = planTasks(items);
  if (tasks.length) out.tasks = tasks; // RTDB drops an empty array; the validator reads absence as "nothing planned"
  else if (object(previousDay) && typeof previousDay.dateKey === 'string' && previousDay.dateKey === keptPreviousDateKey(updatedAt, timezone)) {
    const kept = planTasks(previousDay.items);
    out.previousDay = { dateKey: previousDay.dateKey, ...(kept.length ? { tasks: kept } : {}) };
  }
  return out;
}

/** Re-validates an incoming (untrusted) `planUpdate` node. Returns null when missing, malformed, or not a full
 *  daily list (a priorities-only planUpdate from an earlier build is ignored, never shown). */
export function validatePartnerPlanUpdate(value) {
  if (!object(value) || value.schemaVersion !== PLAN_UPDATE_SCHEMA_VERSION) return null;
  if (!validTimezone(value.timezone) || typeof value.dateKey !== 'string' || !DATE_RE.test(value.dateKey)) return null;
  if (!Number.isFinite(value.updatedAt) || value.updatedAt <= 0 || !Number.isFinite(value.basedOn) || value.basedOn < 0) return null;
  if (value.dailyTasksShared !== true) return null;
  if (value.tasks !== undefined && !Array.isArray(value.tasks)) return null;
  const previousDay = cleanPreviousDay(value.previousDay);
  return {
    schemaVersion: PLAN_UPDATE_SCHEMA_VERSION,
    timezone: value.timezone,
    dateKey: value.dateKey,
    updatedAt: Math.trunc(value.updatedAt),
    basedOn: Math.trunc(value.basedOn),
    dailyTasksShared: true,
    tasks: cleanTasks(value.tasks, MAX_PLAN_UPDATE_TASKS),
    ...(previousDay ? { previousDay } : {}),
  };
}

/**
 * The viewer's gate. A validated planUpdate is used only when ALL hold:
 *   - it describes the publisher's current day, as the VIEWER computes it now in the publisher's timezone;
 *   - it was computed after the app publish it sits next to: `basedOn` equals that publish's `publisher.updatedAt`
 *     (or 0 when there is no valid app publish). The server reads `/shared` before the plan and writes conditionally
 *     on that read, so the equality proves the plan data is at least as new as the app's projection — without
 *     comparing a server clock with a device clock;
 *   - its own stamp is a sane time: finite and not more than 5 minutes ahead of the viewer (the card's guard for the
 *     app's `publisher.updatedAt`). A skewed stamp is rejected, never shown as "Plan updated: in 3 days".
 * `summaryUpdatedAt` is the validated summary's `publisher.updatedAt`, or null when the summary is absent/invalid.
 */
export function isPlanUpdateCurrent(update, { summaryUpdatedAt = null, nowMs } = {}) {
  if (!object(update) || !Number.isFinite(nowMs)) return false;
  if (!Number.isFinite(update.updatedAt) || update.updatedAt <= 0 || update.updatedAt > nowMs + MAX_PLAN_UPDATE_FUTURE_MS) return false;
  const expectedBase = Number.isFinite(summaryUpdatedAt) ? Math.trunc(summaryUpdatedAt) : 0;
  if (update.basedOn !== expectedBase) return false;
  try { return planUpdateDateKey(nowMs, update.timezone) === update.dateKey; } catch { return false; }
}

/** One task's comparable content (title, done, when) — the fields a planUpdate row shows. */
const taskContent = task => JSON.stringify([task.title, task.done, task.when || '']);

/** The same set of tasks, keyed by id, regardless of order: the app folds fenced (Claude/MCP) items in by id, so its
 *  published order can differ from the server's record order for the very same plan (TASK-067 review MF-2). */
function sameTaskSet(a, b) {
  if (a.length !== b.length) return false;
  const byId = new Map(a.map(task => [task.id, taskContent(task)]));
  return b.every(task => byId.get(task.id) === taskContent(task));
}

/**
 * Server dedupe: does the app-published `partnerView` (raw, untrusted) already show exactly what this update would?
 * Then a planUpdate would only shadow a live app's richer labels ("In progress", "Logged"), so the server writes none
 * and REMOVES any it wrote before (TASK-067 review MF-1). Compared as a set keyed by id, never by order (MF-2).
 * TASK-105: beside an empty day the previous day's list counts too. An update without `previousDay` (from noon on) has
 * nothing to say about it: the app's leftover is not shown any more and is not worth a write.
 */
export function partnerViewAlreadyShows(update, rawPartnerView) {
  if (!object(update) || update.dailyTasksShared !== true) return false;
  if (!object(rawPartnerView) || !object(rawPartnerView.today)) return false;
  const today = rawPartnerView.today;
  if (today.dateKey !== update.dateKey || today.dailyTasksShared !== true) return false;
  const published = cleanTasks(today.dailyTasks == null ? [] : today.dailyTasks, MAX_PLAN_UPDATE_TASKS);
  if (!sameTaskSet(published, update.tasks || [])) return false;
  if (!update.previousDay) return true;
  const shown = cleanPreviousDay(rawPartnerView.previousDay);
  return sameTaskSet(shown && shown.dateKey === update.previousDay.dateKey ? shown.tasks : [], update.previousDay.tasks || []);
}

/** Server dedupe: the same content as an existing planUpdate bound to the same app publish (updatedAt ignored). */
export function samePlanUpdateContent(a, b) {
  if (!object(a) || !object(b)) return false;
  const content = value => JSON.stringify([value.timezone, value.dateKey, value.basedOn, value.dailyTasksShared, value.tasks || [],
    value.previousDay ? [value.previousDay.dateKey, value.previousDay.tasks || []] : null]);
  return content(a) === content(b);
}

const api = {
  PLAN_UPDATE_SCHEMA_VERSION, MAX_PLAN_UPDATE_TASKS, MAX_PLAN_UPDATE_FUTURE_MS, planUpdateDateKey, keptPreviousDateKey,
  buildPartnerPlanUpdate, validatePartnerPlanUpdate, isPlanUpdateCurrent, partnerViewAlreadyShows, samePlanUpdateContent,
};
globalThis.PartnerPlanUpdateModel = api;
