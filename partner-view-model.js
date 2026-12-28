// partner-view-model.js
//
// Partner View V1 — the allowlist boundary for the deeper, reciprocal "see my
// whole Today" partner projection. Sibling to shared-accountability-model.js,
// which stays untouched and keeps owning the quick-glance summary card: this
// module owns only the `/shared/partnerView` sub-tree. Every function here is
// pure (no DOM, no Firebase, no globals read) so the boundary is testable
// directly: build a projection from arbitrary/hostile input and assert only
// this allowlist survives.
//
// Written by the SAME publishSharedAccountability() call (storage.js) that
// writes the summary card, as a sibling key on the same object, in the same
// single `.set()` — so a summary-only or partnerView-only change can never
// wipe the other half of `/shared`.
//
// Consumed by index.html/storage.js on the publish side (classification of
// canonical Today Timeline items into display-ready {kind, activity, energy,
// evidenceLabel, tsStart, tsEnd} objects happens THERE, against the SAME
// assembleTodayTimeline()/computeTodayHealth() the owner's own Today screen
// renders — this module never recomputes Timeline/So-Far truth itself, only
// allowlists it) and on the read side (validatePartnerViewProjection — never
// trust a remote node's shape, even one written by the same client code,
// without re-checking it here).

const MAX_PRIORITIES = 3; // mirrors the app's own PLAN_MAX
const MAX_TIMELINE_ITEMS = 150; // bounded — a pathological day must not distort payload size or an ordinary day
// Household My Day V1: the FULL daily task list, published only when the owner
// explicitly opted in (settings.partnerShareDailyTasks). Bounded like the timeline.
const MAX_DAILY_TASKS = 100;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUS_LABELS = new Set(['Done', 'In progress', 'Logged', 'Not started']);
const KIND_VALUES = new Set(['actual', 'observed', 'template', 'gap']);
const EVIDENCE_LABELS = new Set(['TIMER', 'OBSERVED']);
const ENERGY_VALUES = new Set([
  'deep', 'shallow', 'nine5', 'errands', 'learning', 'exercise', 'social',
  'recovery', 'waste', 'admin', 'distraction', 'break', 'away'
]);

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function cleanNum(value) {
  return Number.isFinite(value) ? Math.trunc(value) : null;
}

function cleanEnergy(value) {
  return ENERGY_VALUES.has(value) ? value : null;
}

/** One Today/Tomorrow priority row, display-ready and allowlisted. */
export function buildPartnerViewPriority(input) {
  if (!input || typeof input !== 'object') return null;
  const title = cleanText(input.title, 200);
  if (!title) return null;
  const out = { title, done: input.done === true };
  const plannedTime = cleanText(input.plannedTime, 20);
  if (plannedTime) out.plannedTime = plannedTime;
  out.statusLabel = STATUS_LABELS.has(input.statusLabel) ? input.statusLabel : (out.done ? 'Done' : 'Not started');
  return out;
}

function buildPriorities(items) {
  return (Array.isArray(items) ? items : [])
    .slice(0, MAX_PRIORITIES)
    .map(buildPartnerViewPriority)
    .filter(Boolean);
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
 * `updatedAt` is when the numbers were last known to be right. The publisher's own time can be later: see sharedUpdateKeepingPlanning.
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
 * TASK-107: the same `/shared` content as a multi-path update that does not touch `partnerView/planning`, for the time in which
 * the publisher's device does not know its numbers yet. Everything else ends up exactly as after a full write, so a
 * `planUpdate` (TASK-067) and a `previousDay` that no longer apply are removed here too.
 */
export function sharedUpdateKeepingPlanning({ partnerView, ...fields }) {
  return { ...fields, planUpdate: null,
    'partnerView/today': partnerView.today, 'partnerView/tomorrow': partnerView.tomorrow, 'partnerView/previousDay': partnerView.previousDay || null };
}

/**
 * One Timeline row, display-ready and allowlisted. Mirrors canonical Timeline
 * item kinds exactly — actual / observed / template / gap — and never invents
 * a second Timeline algorithm: the caller is expected to have already
 * classified the item from the SAME assembleTodayTimeline() output the
 * owner's own Today screen renders. This function only allowlists fields.
 * A gap never carries activity/energy/evidence (gap ≠ waste — no energy at
 * all, so it can never be misread as a confirmed classification).
 */
export function buildPartnerViewTimelineItem(item) {
  if (!item || typeof item !== 'object') return null;
  const kind = KIND_VALUES.has(item.kind) ? item.kind : null;
  if (!kind) return null;
  const tsEnd = cleanNum(item.tsEnd);
  if (tsEnd === null) return null;
  const out = { kind, tsEnd };
  const tsStart = cleanNum(item.tsStart);
  if (tsStart !== null) out.tsStart = tsStart;
  if (kind === 'gap') return out;

  const activity = cleanText(item.activity, 200);
  if (activity) out.activity = activity;
  const energy = cleanEnergy(item.energy);
  if (energy) out.energy = energy;
  // TEMPLATE HINT != ACTUAL: a template hint is a schedule assumption, never
  // stamped with an evidence label (that would imply it was observed/timed).
  if (kind !== 'template' && EVIDENCE_LABELS.has(item.evidenceLabel)) out.evidenceLabel = item.evidenceLabel;
  if (kind === 'template') out.autoLog = item.autoLog === true;
  return out;
}

function buildTimeline(items) {
  return (Array.isArray(items) ? items : [])
    .slice(0, MAX_TIMELINE_ITEMS)
    .map(buildPartnerViewTimelineItem)
    .filter(Boolean);
}

/**
 * Builds the exact `/shared/partnerView` payload — allowlist-constructed
 * field by field, never by spreading an existing internal object. Anything
 * not explicitly read here cannot leak. Returns null when the minimum
 * required shape (a publisher today dateKey) is missing, so a broken build
 * can never publish a half-formed projection. `previousDay` ({ dateKey, items },
 * TASK-105) is sent only beside a shared list that is still empty; the caller
 * passes it only before noon. `planning` (TASK-107) is sent only beside a shared list.
 */
export function buildPartnerViewProjection({ dateKey, priorities, soFar, timelineItems, tomorrowDateKey, tomorrowPriorities, dailyTasks, previousDay, planning } = {}) {
  if (typeof dateKey !== 'string' || !dateKey) return null;
  const deepMin = Number.isFinite(soFar && soFar.deepMin) ? Math.max(0, Math.trunc(soFar.deepMin)) : 0;
  const wasteMin = Number.isFinite(soFar && soFar.wasteMin) ? Math.max(0, Math.trunc(soFar.wasteMin)) : 0;

  const out = {
    today: {
      dateKey,
      priorities: buildPriorities(priorities),
      soFar: { deepMin, wasteMin },
      timeline: buildTimeline(timelineItems)
    },
    tomorrow: {
      dateKey: typeof tomorrowDateKey === 'string' && tomorrowDateKey ? tomorrowDateKey : dateKey,
      priorities: buildPriorities(tomorrowPriorities)
    }
  };
  // Consent marker + list. RTDB drops empty arrays, so `dailyTasksShared: true`
  // is what distinguishes "shared, nothing planned" from "not shared".
  const daily = buildDailyTasks(dailyTasks);
  if (daily) { out.today.dailyTasksShared = true; if (daily.length) out.today.dailyTasks = daily; }
  const previous = daily && !daily.length && previousDay ? buildPreviousDay(previousDay.dateKey, previousDay.items, dateKey) : null;
  if (previous) out.previousDay = previous;
  const numbers = daily ? buildPartnerPlanning(planning, dateKey) : null;
  if (numbers) out.planning = numbers;
  return out;
}

/** Deep and waste minutes, or null when they are not both there: a missing number is not a zero. */
function buildTotals(value) {
  if (!value || !Number.isFinite(value.deepMin) || !Number.isFinite(value.wasteMin)) return null;
  return { deepMin: Math.max(0, Math.trunc(value.deepMin)), wasteMin: Math.max(0, Math.trunc(value.wasteMin)) };
}

/**
 * TASK-124: what is sent while the person does not share their day: the totals, and no `today`. An app from before this version
 * needs `today` to draw the partner's page; without it, it says "No current update". With an empty `today` it would say
 * "No time recorded yet", which is not true.
 */
export function partnerViewWithoutDay(partnerView) {
  const soFar = buildTotals(partnerView?.today?.soFar);
  return soFar && { soFar };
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
 * Re-validates an incoming (untrusted) `/shared/partnerView` node before it
 * is ever rendered. Strips anything outside the allowlist. Returns null when
 * missing or malformed — the caller then shows a calm "no current update"
 * state rather than a stale or half-formed view.
 * TASK-124: without the marker `dailyTasksShared` the day is not shared, and only `{ soFar }` comes back. An older app of the
 * partner can still send names, times and priorities then; they stop here, so nothing on this device can show them.
 */
export function validatePartnerViewProjection(value) {
  if (!value || typeof value !== 'object') return null;
  const today = value.today;
  if (today?.dailyTasksShared !== true) {
    const totals = buildTotals(value.soFar || today?.soFar);
    return totals && { soFar: totals };
  }
  if (!today || typeof today !== 'object' || typeof today.dateKey !== 'string' || !today.dateKey) return null;

  const soFarIn = today.soFar && typeof today.soFar === 'object' ? today.soFar : {};
  const soFar = {
    deepMin: Number.isFinite(soFarIn.deepMin) ? Math.max(0, Math.trunc(soFarIn.deepMin)) : 0,
    wasteMin: Number.isFinite(soFarIn.wasteMin) ? Math.max(0, Math.trunc(soFarIn.wasteMin)) : 0
  };

  const tomorrow = value.tomorrow && typeof value.tomorrow === 'object' ? value.tomorrow : {};
  const tomorrowDateKey = typeof tomorrow.dateKey === 'string' && tomorrow.dateKey ? tomorrow.dateKey : today.dateKey;

  const out = {
    today: {
      dateKey: today.dateKey,
      priorities: buildPriorities(today.priorities),
      soFar,
      timeline: buildTimeline(today.timeline)
    },
    tomorrow: {
      dateKey: tomorrowDateKey,
      priorities: buildPriorities(tomorrow.priorities)
    }
  };
  out.today.dailyTasksShared = true;
  out.today.dailyTasks = buildDailyTasks(today.dailyTasks == null ? [] : today.dailyTasks) || [];
  const previous = value.previousDay && typeof value.previousDay === 'object'
    ? buildPreviousDay(value.previousDay.dateKey, value.previousDay.tasks, today.dateKey) : null;
  if (previous) out.previousDay = previous; // read only by the household partner card (HouseholdMyDayModel.partner)
  const numbers = buildPartnerPlanning(value.planning, today.dateKey);
  if (numbers) out.planning = numbers; // read only by HouseholdMyDayModel.partnerNumbers
  return out;
}

const api = {
  buildPartnerViewPriority, buildPartnerViewTimelineItem, buildPartnerViewProjection, buildPartnerViewDailyTask, buildPartnerPlanning,
  partnerViewSignature, partnerPlanningSignature, sharedUpdateKeepingPlanning, partnerViewWithoutDay, validatePartnerViewProjection
};
globalThis.PartnerViewModel = api;
