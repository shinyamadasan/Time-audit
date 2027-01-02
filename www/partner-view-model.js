// partner-view-model.js
//
// The allowlist boundary for the `/shared/partnerView` sub-tree: what a linked partner sees of a day that is shared.
// That is the list of today's tasks, before noon yesterday's list while today is empty, and the planning numbers.
// Every function here is pure (no DOM, no Firebase, no globals read), so the boundary is testable directly: build a
// projection from arbitrary/hostile input and assert only this allowlist survives.
//
// TASK-160: the timeline, the deep and waste totals, the top 3 and tomorrow are gone, because no screen shows them since
// TASK-159. An older app can still send them; they stop at validatePartnerViewProjection().
//
// Written by publishSharedAccountability() (storage.js) together with the frame (shared-accountability-model.js), from
// what index.html gathers, and read there from the partner's record.

// Household My Day V1: the FULL daily task list, published only when the owner
// explicitly opted in (settings.partnerShareDailyTasks). Bounded: a pathological day must not distort the payload.
const MAX_DAILY_TASKS = 100;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUS_LABELS = new Set(['Done', 'In progress', 'Logged', 'Not started']);
/**
 * TASK-160: for an app from before TASK-159 whose page "View day" still looks for the top 3 and the totals. Without this line it
 * would say "No priorities planned today" and "No time recorded yet", which can be untrue. Always the same words, nothing of
 * the person. No newer app reads it. It can go once nobody has such an app any more.
 */
export const OLD_PAGE_NOTE_TEXT = 'This page gets no data any more. Close ChronaSense and open it again to update it.';
const OLD_PAGE_NOTE = [{ title: OLD_PAGE_NOTE_TEXT, done: false, statusLabel: 'Not started' }];

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

/** One full-list daily task, display-ready and allowlisted: id, title, done, when, statusLabel. */
export function buildPartnerViewDailyTask(input) {
  if (!input || typeof input !== 'object') return null;
  const id = cleanText(input.id, 200);
  const title = cleanText(input.title, 200);
  if (!id || !title) return null;
  const out = { id, title, done: input.done === true };
  const when = cleanText(input.when, 5);
  if (TIME_RE.test(when)) out.when = when;
  out.statusLabel = out.done ? 'Done' : (STATUS_LABELS.has(input.statusLabel) && input.statusLabel !== 'Done' ? input.statusLabel : 'Not started');
  return out;
}

/** Bounded, de-duplicated (by id) daily list. Returns null for a non-array, so
 *  "not shared" is never confused with "shared and empty". */
function buildDailyTasks(items) {
  if (!Array.isArray(items)) return null;
  const seen = new Set();
  const out = [];
  for (const raw of items) {
    if (out.length >= MAX_DAILY_TASKS) break;
    const task = buildPartnerViewDailyTask(raw);
    if (!task || seen.has(task.id)) continue;
    seen.add(task.id);
    out.push(task);
  }
  return out;
}

/**
 * TASK-105: the immediately previous day's list ({ dateKey, tasks }), or null. Each task has the four plan fields only (id,
 * title, done, when): what was in progress yesterday is not progress now. `tasks` is never empty: no list, no field.
 */
function buildPreviousDay(dateKey, items, todayKey) {
  if (typeof dateKey !== 'string' || !DATE_RE.test(dateKey) || !DATE_RE.test(todayKey)
    || Date.parse(todayKey) - Date.parse(dateKey) !== 86_400_000) return null;
  const tasks = (buildDailyTasks(items) || []).map(({ statusLabel: _progress, ...task }) => task);
  return tasks.length ? { dateKey, tasks } : null;
}

const WINDOW_KEYS = ['planned', 'done', 'late', 'added', 'addedDone', 'days', 'unknownDays'];
const count = value => Number.isInteger(value) && value >= 0 && value <= 100_000;
const realDate = value => typeof value === 'string' && DATE_RE.test(value) && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 10) === value;

function buildPlanningWindow(value, length) {
  if (!value || typeof value !== 'object' || !WINDOW_KEYS.every(key => count(value[key]))) return null;
  const { planned, done, late, added, addedDone, days, unknownDays } = value;
  if (done + late > planned || addedDone > added || days + unknownDays > length || planned < days || (days === 0) !== (planned === 0)) return null;
  return { planned, done, late, added, addedDone, days, unknownDays };
}

/**
 * TASK-107: the publisher's planning streak and done counts. Numbers and dates only, field by field, so no task text can get in.
 * The same check runs when it is sent and when it is read: a malformed or impossible set is refused whole, never repaired.
 * `updatedAt` is when the numbers were last known to be right. The publisher's own time can be later: see sharedRecordKeepingPlanning.
 */
export function buildPartnerPlanning(value, todayKey) {
  if (!value || typeof value !== 'object' || !value.streak || typeof value.streak !== 'object') return null;
  const { current, best, unknownBefore, bestAtLeast } = value.streak;
  if (!count(current) || !count(best) || current > best) return null;
  if (bestAtLeast !== undefined && bestAtLeast !== true) return null;
  if (!Number.isSafeInteger(value.updatedAt) || value.updatedAt <= 0) return null;
  if (!realDate(todayKey) || !realDate(value.through) || value.through > todayKey) return null;
  if (unknownBefore !== undefined && (!realDate(unknownBefore) || unknownBefore > todayKey)) return null;
  const days7 = buildPlanningWindow(value.days7, 7), days30 = buildPlanningWindow(value.days30, 30);
  if (!days7 || !days30 || WINDOW_KEYS.some(key => days7[key] > days30[key])) return null;
  return { streak: { current, best, ...(unknownBefore ? { unknownBefore } : {}), ...(bestAtLeast ? { bestAtLeast } : {}) },
    days7, days30, through: value.through, updatedAt: value.updatedAt };
}

/** Content only, for write dedupe: the time alone never causes a write. */
export function partnerPlanningSignature(planning) {
  if (!planning) return '';
  const { updatedAt: _time, ...numbers } = planning;
  return JSON.stringify(numbers);
}

/**
 * TASK-107: the record to send while the publisher's device does not know its planning numbers yet: the last good numbers stay,
 * with their own time. Nothing else of the stored record does, so what is not sent any more goes with the same write (TASK-160).
 */
export function sharedRecordKeepingPlanning(record, stored) {
  const planning = stored?.partnerView?.planning;
  return planning ? { ...record, partnerView: { ...record.partnerView, planning } } : record;
}

/**
 * Builds the exact `/shared/partnerView` payload of a shared day — allowlist-constructed field by field, never by spreading an
 * existing internal object. Returns null without a day or a list, so a broken build can never publish a half-formed projection.
 * `previousDay` ({ dateKey, items }, TASK-105) is sent only beside a list that is still empty; the caller passes it only before
 * noon. `planning` (TASK-107) is left out when it is not valid.
 */
export function buildPartnerViewProjection({ dateKey, dailyTasks, previousDay, planning } = {}) {
  const daily = buildDailyTasks(dailyTasks);
  if (typeof dateKey !== 'string' || !dateKey || !daily) return null;
  // RTDB drops empty arrays, so `dailyTasksShared: true` is what distinguishes "shared, nothing planned" from "not shared".
  const out = { today: { dateKey, dailyTasksShared: true, ...(daily.length ? { dailyTasks: daily } : {}), priorities: OLD_PAGE_NOTE } };
  const previous = !daily.length && previousDay ? buildPreviousDay(previousDay.dateKey, previousDay.items, dateKey) : null;
  if (previous) out.previousDay = previous;
  const numbers = buildPartnerPlanning(planning, dateKey);
  if (numbers) out.planning = numbers;
  return out;
}

/** Content-only signature for write dedupe. There is no `updatedAt` in this
 *  sub-tree (freshness is read from the sibling `publisher` block written by
 *  the same call) except in `planning`, which is left out here and has its own
 *  signature (partnerPlanningSignature) — so the serialized rest IS the
 *  signature, and an unchanged projection never forces a repeated write. */
export function partnerViewSignature(partnerView) {
  if (!partnerView) return '';
  const { planning: _separate, ...view } = partnerView;
  return JSON.stringify(view);
}

/**
 * Re-validates an incoming (untrusted) `/shared/partnerView` node before it is ever rendered. Strips anything outside the
 * allowlist, also what an older app still sends. Returns null when it is missing, malformed, or without the marker
 * `dailyTasksShared`: then the day is not shared (TASK-124), and nothing on this device can show it.
 */
export function validatePartnerViewProjection(value) {
  const today = value && typeof value === 'object' ? value.today : null;
  if (!today || typeof today !== 'object' || today.dailyTasksShared !== true || typeof today.dateKey !== 'string' || !today.dateKey) return null;
  const out = { today: { dateKey: today.dateKey, dailyTasksShared: true, dailyTasks: buildDailyTasks(today.dailyTasks) || [] } };
  const previous = value.previousDay && typeof value.previousDay === 'object'
    ? buildPreviousDay(value.previousDay.dateKey, value.previousDay.tasks, today.dateKey) : null;
  if (previous) out.previousDay = previous; // read only by the household partner card (HouseholdMyDayModel.partner)
  const numbers = buildPartnerPlanning(value.planning, today.dateKey);
  if (numbers) out.planning = numbers; // read only by HouseholdMyDayModel.partnerNumbers
  return out;
}

const api = {
  OLD_PAGE_NOTE_TEXT, buildPartnerViewProjection, buildPartnerViewDailyTask, buildPartnerPlanning,
  partnerViewSignature, partnerPlanningSignature, sharedRecordKeepingPlanning, validatePartnerViewProjection
};
globalThis.PartnerViewModel = api;
