// planning-numbers.js
//
// TASK-107 (DECISIONS #76). Pure. The planning streak, and how much of what was planned got done, worked out from the plan
// records that already exist. No storage, no DOM, no clock of its own: the caller passes the records, the current day and `nowMs`.
// Nothing is ever written back.
//
// One question per plan day D, all measured against one cutoff C(D): the owner's own Plan-by deadline for that date, or noon in
// the plan's own timezone where no deadline governed it.
//   - was a plan made before C(D)?                          → the streak
//   - which tasks were planned before C(D)?                 → "planned"; later ones are "added"
//   - was each finished before C of the NEXT date?          → "done"; later is "done late"
// The next date's cutoff ends the day because both people are awake past midnight.
//
// A task that was removed before C(D) was never part of the plan (removedBeforeCutoff).
//
// NEVER decide by a live item's `updatedAt`. A tick overwrites it, so the finished tasks would drop out and the percentage would
// fall towards 0%. A task that keeps no time of its own (AI, Brain Dump, older carried tasks) is decided by its DAY, the same
// way for done and not done.

import { addCalendarDays, normalizePreparation } from './plan-tomorrow-model.js';
import { normalizeOperationalPreparation } from './operational-plan-model.js';
import { canonicalPlanItemRelocations, normalizePlanItemRelocation } from './plan-item-relocation.js';
import { deadlineInstantForCalendarDate, offDayDeclaredAtForDeadline } from './plan-by-deadline-model.js';
import { resolveCivilBoundary } from './personal-day-boundary-model.js';

export const DEFAULT_PLAN_BY_TIME = '12:00';
const DAY_MS = 86_400_000;
const EARLIEST_ID_MS = Date.parse('2020-01-01T00:00:00Z');
const HAND_MADE_ID = /^p([0-9a-z]{8})[0-9a-z]{0,4}$/;

const time = value => (Number.isFinite(value) && value > 0 ? value : null);
const itemsOf = record => (Array.isArray(record?.items) ? record.items.filter(item => item && typeof item === 'object' && item.id) : []);

/** The creation time inside a hand-made id ('p' + base36 ms + random), or null. It survives every later edit. */
export function handMadeItemTime(id, nowMs) {
  const match = typeof id === 'string' ? HAND_MADE_ID.exec(id) : null;
  const ms = match ? parseInt(match[1], 36) : NaN;
  return ms >= EARLIEST_ID_MS && ms <= nowMs + DAY_MS ? ms : null;
}

/** The planning cutoff of one calendar date: the deadline revision that governed it, else noon in `timezone`.
 *  Noon is the rule in force until the first saved deadline starts, so a noon that came before that start stays the cutoff.
 *  An existing deadline is protected in the same way when a new one replaces it (deadlineInstantForCalendarDate). */
export function planCutoffMs(dateKey, revisions, timezone) {
  const noon = resolveCivilBoundary(dateKey, DEFAULT_PLAN_BY_TIME, timezone);
  if (!revisions.length || noon < Math.min(...revisions.map(revision => revision.effectiveFromInstant))) return noon;
  return deadlineInstantForCalendarDate(dateKey, revisions) ?? noon;
}

/** Whole percent, or null when nothing was planned. 100 only when everything was done, 0 only when nothing was. */
export function donePercent(done, planned) {
  if (!(planned > 0)) return null;
  const rounded = Math.round((done / planned) * 100);
  if (rounded === 100 && done < planned) return 99;
  return rounded === 0 && done > 0 ? 1 : rounded;
}

/** The date whose cutoff and off-day record a plan day is judged by: its own, except for a personal day whose cutoff would
 *  fall before it even starts. That one uses the next date's. */
export function planningDateOf(day, revisions) {
  if (day.store !== 'operational' || !Number.isFinite(day.startMs)) return day.dateKey;
  return planCutoffMs(day.dateKey, revisions, day.timezone) >= day.startMs ? day.dateKey : addCalendarDays(day.dateKey, 1);
}

function preparationOf(day) {
  const value = day.record?.preparation;
  return day.store === 'operational' ? normalizeOperationalPreparation(value, day.id) : normalizePreparation(value, day.dateKey);
}

/** THE RULE FOR REMOVED TASKS (owner, 2026-12-24: "deleted tasks don't count"). Was this task taken off the plan before the
 *  day's cutoff? Then it was never part of that plan. Removed at the cutoff or later, it still counts as planned.
 *  null: removed, but the record does not say when. A move leaves a deleted copy behind too; that is not a removal.
 *  The only use of `updatedAt`: nothing edits a removed task any more, so there it is the time of the removal. */
function removedBeforeCutoff(item, cutoffMs) {
  if (item.deleted !== true || item.movedToDayId) return false;
  return time(item.updatedAt) === null ? null : item.updatedAt < cutoffMs;
}

/** Copies made by carrying a task to another day: source item id → [{ dayId, fromDayId }]. A copy that was taken back before the
 *  cutoff of its day takes nothing away from the source. A day after the current one has no cutoff in `cutoffs` yet. */
function carriedCopies(records, cutoffs) {
  const bySource = new Map();
  for (const [dayId, record] of Object.entries(records)) {
    for (const item of itemsOf(record)) {
      if (typeof item.carriedFromId !== 'string' || !item.carriedFromId) continue;
      if (removedBeforeCutoff(item, cutoffs.get(dayId) ?? Infinity)) continue;
      if (!bySource.has(item.carriedFromId)) bySource.set(item.carriedFromId, []);
      bySource.get(item.carriedFromId).push({ dayId, fromDayId: typeof item.carriedFromDayId === 'string' ? item.carriedFromDayId : null });
    }
  }
  return bySource;
}

/** Was this task moved to another day? */
function movedAway(item, dayId, canonical) {
  const moved = normalizePlanItemRelocation(canonical.get(item.id));
  if (moved && moved.toDayId !== dayId) return true;
  return item.deleted === true && typeof item.movedToDayId === 'string' && !!item.movedToDayId && item.movedToDayId !== dayId;
}

/** Does this task now belong to another day? Then it counts only there. A source that was finished here stays here. */
function countsElsewhere(item, dayId, canonical, copies) {
  if (movedAway(item, dayId, canonical)) return true;
  return item.done !== true && (copies.get(item.id) || []).some(copy => copy.dayId !== dayId && (copy.fromDayId === null || copy.fromDayId === dayId));
}

/** The days that hold any record of a task that was moved: item id → [day ids]. */
function daysOfMovedItems(records, canonical) {
  const byItem = new Map([...canonical.keys()].map(id => [id, []]));
  if (byItem.size) for (const [dayId, record] of Object.entries(records)) for (const item of itemsOf(record)) byItem.get(item.id)?.push(dayId);
  return byItem;
}

/** Did a task that was moved to this day start here? Proven only when it has been in no more than two days, this one and the
 *  day it came back from, and the number of moves is even: away and back. An odd number means that it started on the other day.
 *  A task that was carried here again from Unfinished has an even number too, but no record on the day it comes from (TASK-111). */
function cameBack(relocation, itemId, dayId, movedDays) {
  const days = movedDays.get(itemId);
  return relocation.sequence % 2 === 0 && !!days && days.includes(relocation.fromDayId) && days.every(id => id === dayId || id === relocation.fromDayId);
}

/** When the item came to THIS day, from facts no later edit changes; null when it keeps none. */
function ownPlannedTime(item, dayId, nowMs, movedDays) {
  const relocation = normalizePlanItemRelocation(item);
  if (relocation?.toDayId === dayId) return cameBack(relocation, item.id, dayId, movedDays) ? handMadeItemTime(item.id, nowMs) : time(relocation.updatedAt);
  // A task that left again: its id's time belongs to this day only if this is the day it was created on.
  if (relocation && !(relocation.sequence === 1 && relocation.fromDayId === dayId)) return null;
  return handMadeItemTime(item.id, nowMs);
}

/** The same, for one stored copy: what a correction of its move must leave as it is (plan-authority.js, TASK-129). */
export function plannedTimeInDay(item, dayId, records, nowMs) {
  return ownPlannedTime(item, dayId, nowMs, daysOfMovedItems(records, canonicalPlanItemRelocations(records)));
}

/**
 * Judges one plan day. `made`: true / false / null (cannot be known). `planned`, `done`, `late`, `added` are counts;
 * `unknown` means some task's planning time cannot be known, so the day is left out of the percentage.
 */
function judgeDay(day, { revisions, offDays, canonical, copies, movedDays, completionOf, nowMs, cutoffs }) {
  const dateKey = planningDateOf(day, revisions);
  const all = itemsOf(day.record);
  const offDay = offDays[dateKey];
  const empty = { dateKey, made: false, unknown: false, planned: 0, done: 0, late: 0, added: 0, addedDone: 0 };
  if (!all.length && !day.record?.preparation && !offDay) return empty;

  const cutoffMs = cutoffs.get(day.id);
  const endMs = Math.max(cutoffMs, planCutoffMs(addCalendarDays(dateKey, 1), revisions, day.timezone));
  const prep = preparationOf(day);
  const listed = new Set(prep?.oneOffItemIds || []);
  const own = new Map(all.map(item => [item, ownPlannedTime(item, day.id, nowMs, movedDays)]));
  const createdAt = day.store === 'calendar' ? time(day.record?.createdAt) : null;
  const gone = new Map(all.map(item => [item, movedAway(item, day.id, canonical) ? false : removedBeforeCutoff(item, cutoffMs)]));
  const items = all.filter(item => gone.get(item) === false);
  // Removed at an unknown time, and possibly planned in time before that: the day cannot be known from it.
  const unclear = all.some(item => gone.get(item) === null && (own.get(item) ?? createdAt ?? 0) < cutoffMs);

  // A confirmation is a plan when it held something that was still there at the cutoff. The list is that of the LAST confirmation,
  // so when tasks were removed in time, one that was made after the cutoff does not stand for the first confirmation.
  const byId = new Map(all.map(item => [item.id, item])), someGone = all.some(item => gone.get(item) !== false);
  const stood = id => { const item = byId.get(id); return !someGone || !item || (gone.get(item) === false && !(own.get(item) >= cutoffMs)); };
  const prepared = !!prep && (prep.intentionalBlank || prep.routineInstanceIds.length > 0 || prep.oneOffItemIds.some(stood));

  // When was this day's plan made? The earliest fact that no later edit changes.
  const untimed = items.some(item => own.get(item) === null);
  const proofs = items.map(item => own.get(item)).filter(value => value !== null);
  if (prepared) proofs.push(prep.firstPreparedAt);
  // A calendar record's creation time covers its tasks, but a record without a task proves no plan: AI makes it first.
  if (untimed && createdAt !== null) proofs.push(createdAt);
  const madeBeforeCutoff = proofs.some(value => value < cutoffMs);
  // A confirmation after the cutoff proves nothing about a task without a time: AI may have planned it before the cutoff.
  const unprovable = untimed && createdAt === null && !madeBeforeCutoff;

  const offDayAt = offDayDeclaredAtForDeadline(offDay, cutoffMs);
  const declaredOff = Number.isFinite(offDayAt) && offDayAt < cutoffMs;
  const result = { ...empty, made: madeBeforeCutoff || declaredOff ? true : unprovable || unclear ? null : false, unknown: unclear };

  let timedPlan = false;
  for (const item of items) {
    if (countsElsewhere(item, day.id, canonical, copies)) continue;
    const at = own.get(item);
    const planned = at !== null ? at < cutoffMs
      : listed.has(item.id) && prep.firstPreparedAt < cutoffMs ? true
        : unprovable ? null : madeBeforeCutoff;
    if (planned === null) { result.unknown = true; continue; }
    if (planned && at !== null) timedPlan = true;
    const doneAt = item.done === true ? time(item.doneAt) : null;
    const later = item.done === true ? null : completionOf(day, item);
    const inTime = item.done === true ? doneAt === null || doneAt < endMs
      : !!later && (later.date <= dateKey || later.recordedAt < endMs);
    const late = !inTime && (item.done === true || !!later);
    if (planned) {
      result.planned++;
      if (inTime) result.done++;
      if (late) result.late++;
    } else if (item.deleted !== true) {
      result.added++;
      if (inTime || late) result.addedDone++;
    }
  }
  // An Open Day keeps the streak and stays out of the percentage. A plan made later the same morning replaces it.
  const blankDay = prep?.intentionalBlank === true && prep.lastPreparedAt < cutoffMs && !timedPlan;
  if (declaredOff || blankDay) Object.assign(result, { unknown: false, planned: 0, done: 0, late: 0 });
  return result;
}

function summarize(judged, through, length) {
  const from = addCalendarDays(through, 1 - length);
  const out = { planned: 0, done: 0, late: 0, added: 0, addedDone: 0, days: 0, unknownDays: 0 };
  const inWindow = judged.filter(day => day.dateKey >= from && day.dateKey <= through);
  // By date, not by record: a changed day boundary can leave two short days under one date.
  const unknown = new Set(inWindow.filter(day => day.unknown).map(day => day.dateKey));
  const known = inWindow.filter(day => !unknown.has(day.dateKey));
  for (const day of known) for (const key of ['planned', 'done', 'late', 'added', 'addedDone']) out[key] += day[key];
  out.days = new Set(known.filter(day => day.planned).map(day => day.dateKey)).size;
  out.unknownDays = unknown.size;
  return out;
}

/**
 * @param {object} input
 *   nowMs      the current time
 *   days       oldest first, ending with the current day: { id, store, dateKey, timezone, startMs?, record }
 *   records    every known day record by day id, so a task that moved is found wherever it went
 *   revisions  the Plan-by deadline history (may be empty)
 *   offDays    intentional off-day records by date
 *   completionOf(day, item)  the confirmed later completion of a task of an ended day: { date, recordedAt } or null
 * An unknown day never adds to the streak, and never ends it without saying so: `unknownBefore` is the unknown day at which
 * the count stopped, and `bestAtLeast` says that the best streak may be longer because of an unknown day.
 * @returns {{ status:'ready', today:{status:'maintained'|'pending'|'missed'|'unknown', deadlineInstantMs:number},
 *   streak:{current:number, best:number, unknownBefore?:string, bestAtLeast?:true}, days7:object, days30:object, through:string }}
 */
export function computePlanningNumbers({ nowMs, days, records, revisions = [], offDays = {}, completionOf = () => null }) {
  const canonical = canonicalPlanItemRelocations(records);
  const cutoffs = new Map(days.map(day => [day.id, planCutoffMs(planningDateOf(day, revisions), revisions, day.timezone)]));
  const context = { nowMs, revisions, offDays, completionOf, cutoffs, canonical, copies: carriedCopies(records, cutoffs), movedDays: daysOfMovedItems(records, canonical) };
  const judged = days.map(day => judgeDay(day, context));
  const currentDay = days[days.length - 1], today = judged[judged.length - 1];
  const deadlineInstantMs = planCutoffMs(today.dateKey, revisions, currentDay.timezone);

  // `possible` is the streak if every unknown day had a plan in time.
  let current = 0, best = 0, possible = 0, bestPossible = 0, unknownBefore;
  const add = made => {
    current = made === true ? current + 1 : 0; best = Math.max(best, current);
    possible = made === false ? 0 : possible + 1; bestPossible = Math.max(bestPossible, possible);
  };
  for (const day of judged.slice(0, -1)) add(day.made);
  const stop = judged[judged.length - 2 - current];
  if (stop && stop.made === null) unknownBefore = stop.dateKey;
  const status = today.made === true ? 'maintained' : nowMs < deadlineInstantMs ? 'pending' : today.made === null ? 'unknown' : 'missed';
  if (status !== 'pending') add(today.made);
  if (status === 'missed') unknownBefore = undefined;
  if (status === 'unknown') unknownBefore = today.dateKey;

  // The latest date whose day is over: its own next cutoff has passed.
  let through = today.dateKey;
  for (let guard = 0; guard < 4 && planCutoffMs(addCalendarDays(through, 1), revisions, currentDay.timezone) > nowMs; guard++) through = addCalendarDays(through, -1);
  return {
    status: 'ready',
    today: { status, deadlineInstantMs },
    streak: { current, best, ...(unknownBefore ? { unknownBefore } : {}), ...(bestPossible > best ? { bestAtLeast: true } : {}) },
    days7: summarize(judged, through, 7),
    days30: summarize(judged, through, 30),
    through,
  };
}

// ── words ───────────────────────────────────────────────────────────────────

const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** The one sentence every screen uses for the streak. `numbers` is PlanAuthority.planningNumbers() or a partner's `planning`. */
export function planningStreakText(numbers) {
  if (!numbers || numbers.status === 'loading') return '';
  if (numbers.status === 'paused') return 'Planning streak paused';
  const { current, unknownBefore } = numbers.streak;
  if (!current && unknownBefore) return 'Planning streak unknown';
  return `${unknownBefore ? 'At least ' : ''}${current}-day planning streak`;
}

/** The best streak, when it says more than the current one; else ''. */
export function planningBestText({ streak }) {
  return streak.best > streak.current ? `Best ${streak.bestAtLeast ? 'at least ' : ''}${streak.best}` : '';
}

/** Why the streak count stopped at an unknown day; '' when it did not. `dayName` turns a date into words. */
export function planningUnknownText({ streak }, dayName = dateKey => dateKey) {
  if (!streak.unknownBefore) return '';
  return `${dayName(streak.unknownBefore)}: not known if the plan was made in time. ${streak.current ? 'The streak counts from the day after.' : 'The streak starts again with the next plan made in time.'}`;
}

/** The lines for one window, or for "nothing to count": { main, percent, notes[] }. */
export function planningWindowText(window) {
  const percent = donePercent(window.done, window.planned);
  const notes = [];
  if (window.late) notes.push(`${window.late} done late`);
  if (window.added) notes.push(`${window.added} added during the day, ${window.addedDone} done`);
  if (window.unknownDays) notes.push(`${plural(window.unknownDays, 'day')} unknown, not counted`);
  return {
    percent,
    main: percent !== null ? `${window.done} of ${plural(window.planned, 'planned task')} done`
      : window.unknownDays ? 'Unknown' : 'No planned tasks yet',
    notes,
  };
}

globalThis.PlanningNumbers = Object.freeze({ planningStreakText, planningBestText, planningUnknownText, planningWindowText, donePercent });
