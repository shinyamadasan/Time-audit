// planning-continuity-ui.js
//
// Planning Continuity V1 — the three read/act surfaces that make future planning and
// stale-task recovery reachable:
//
//   1. Upcoming                      scheduled commitments ahead of now
//   2. Plan another day              browse + prepare arbitrary future personal days
//   3. Unfinished from previous days  discover and recover stale planned tasks
//
// Plus the commitment form (title / date / optional time / timezone / optional
// duration / optional note).
//
// ── what this file deliberately is NOT ──────────────────────────────────────
// Not a calendar clone. No month grid, no recurrence engine, no reminders, no
// external calendar sync. A commitment is entered by real date and time; a whole day
// is prepared by selecting a personal-day interval from a labelled list.
//
// ── no temporal derivation here ─────────────────────────────────────────────
// Every "which day owns this?", "is this time valid?" and "what is stale?" question
// is answered by a pure model (commitments-model.js, stale-plan-recovery-model.js)
// through Plan Authority. This file formats and dispatches; it never computes a
// boundary, a projection or an instant of its own. That is what keeps the contract
// reviewable in one place instead of spread through render code.

import './plan-authority.js';
import './task-completion-sync.js';
import {
  activeCommitments, upcomingCommitments, commitmentsForTarget,
  formatCommitmentTime, normalizeCommitment,
} from './commitments-model.js';
import { addCalendarDays, durationBetween, planItemEndTime } from './plan-tomorrow-model.js';
import { fencedMoveRefusal, isFencedItem } from './plan-item-origin.js';
import { sameOnWire } from './plan-fence-sync.js';

const SECTION_ID = 'planning-continuity-section';
/** How many rows each list renders before "Show all". A DISPLAY bound only — the
 *  projections behind these lists are deliberately unbounded, so nothing becomes
 *  undiscoverable just because it is old or far ahead. */
const PREVIEW_ROWS = 5;
/** How many future personal days the browser offers at once. */
const BROWSE_DAYS = 14;

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

const state = {
  expanded: { upcoming: false, stale: false, completed: false },
  staleOffset: 0,
  completedLimit: PREVIEW_ROWS,  // O1: how many resolved tasks the durable Undo list shows
  staleOwner: null,
  staleUndo: null,     // session-only receipt for ONE exact dismissal, never a task store
  staleStatus: '',
  detail: null,
  itemForm: null,      // task: { type, dayId?, anchorDayId, itemId?, dateTouched (a date typed by hand), dayPressed (Today or Tomorrow), savedDate, activity (as saved when the form opened) }
  browseOpen: false,
  browseFrom: 0,
  formOpen: false,
  formError: '',
  formPending: null,   // a DST-ambiguous submission awaiting an explicit choice
  selectedDayId: null,
  notice: null,        // { text, tone } — the recovery actions' one status line
  fromCard: false,     // TASK-116: the last unfinished action came from the My Day card, so its result is shown there
};

function authority() {
  return typeof window !== 'undefined' ? window.PlanAuthority : null;
}

function repository() {
  return typeof window !== 'undefined' ? window.CommitmentsRepository : null;
}

/** The real device id, for commitment provenance. Same source every other sync layer
 *  uses; falls back only when the app context has not loaded yet. */
function deviceId() {
  return appContext()?.deviceId || 'unknown-device';
}

function sync() {
  return typeof window !== 'undefined' ? window.CommitmentsSync : null;
}

function section() {
  return typeof document !== 'undefined' ? document.getElementById(SECTION_ID) : null;
}

function staleSection() {
  return typeof document !== 'undefined' ? document.getElementById('unfinished-recovery-section') : null;
}

// ── TASK-116: parts of these surfaces that stand near the top of My Day (household-my-day.js makes the empty hosts) ──
const cardSection = () => document.getElementById('household-yesterday');
const addHost = () => document.getElementById('household-add-form');
/** TASK-150: the edit form opened from a task's own row. household-my-day.js keeps this element inside that row. */
const rowHost = () => document.getElementById('household-edit-form');
const openHost = () => (state.itemForm?.host === 'today' ? addHost() : state.itemForm?.host === 'row' ? rowHost() : null);
/** The completion message stands with the other lasting messages (#status-dock), so none covers another; the short one goes to the top meanwhile (planning-continuity.css). */
function noticeHost() {
  let host = document.getElementById('pc-completion-notice');
  const dock = document.getElementById('status-dock');
  if (!host && dock) { host = document.createElement('div'); host.id = 'pc-completion-notice'; dock.append(host); }
  return host;
}
const wired = new WeakSet();
function wire(host) {
  if (!host || wired.has(host)) return host;
  wired.add(host);
  host.addEventListener('click', onClick); host.addEventListener('input', onInput); host.addEventListener('submit', onSubmit);
  // A folded field that is not valid cannot be pointed at by the browser: open its fold first.
  host.addEventListener('invalid', event => { const fold = event.target.closest('details'); if (fold) fold.open = true; }, true);
  return host;
}
/** What a field showed before anything was typed or chosen in it. */
const shownFirst = field => (field.type === 'hidden' ? '' : field.tagName === 'SELECT'
  ? ([...field.options].find(option => option.defaultSelected) || field.options[0])?.value : field.defaultValue ?? field.value);
/** These lists say nothing about the saved task: their first entry is only an offer. */
const OFFERED = ['learningSession', 'activitySop'];
/** The open form edits something that is still there, so what the owner did not touch follows the saved version. */
function editsStored() {
  if (!state.itemForm) return false;
  return state.itemForm.type === 'task' ? !!(state.itemForm.itemId && taskFormValue().item)
    : state.formOpen !== true && !!normalizeCommitment(repository()?.read(state.formOpen));
}
const painted = new WeakMap(); // host -> { html, form }: an unchanged surface is not rebuilt
/** Redraws a surface that can hold the open form, without losing what was typed or the keyboard's place (DESIGN.md rule 5). */
function paint(host, html) {
  const last = painted.get(host);
  if (last?.html === html && last.form === state.itemForm && (host.childElementCount || !html)) return;
  const form = host.querySelector('form'), active = document.activeElement;
  const kept = form && state.itemForm && last?.form === state.itemForm
    ? { values: [...form.elements].filter(field => field.name).map(field => [field.name, field.value, shownFirst(field)]), open: !!form.querySelector('details')?.open } : null;
  const focused = host.contains(active) ? { name: active.name, action: active.dataset.pcAction, at: active.type === 'text' || active.type === 'textarea' ? [active.selectionStart, active.selectionEnd] : null } : null;
  host.innerHTML = html; painted.set(host, { html, form: state.itemForm });
  const next = host.querySelector('form');
  if (kept && next) {
    const stored = editsStored();
    for (const [name, value, first] of kept.values) {
      const field = next.elements[name];
      // A task's date: one typed by hand is put back, every other one follows the day of the plan. freshForm asks when it was also changed elsewhere.
      if (name === 'date' && state.itemForm.type === 'task') { if (field && state.itemForm.dateTouched) field.value = value; continue; }
      // Changed on another device meanwhile: an untouched field shows that, and a field changed in both places is asked about at Save.
      if (stored && !OFFERED.includes(name)) {
        if (value === first) continue;
        if (field ? shownFirst(field) !== first && shownFirst(field) !== value : value !== 'task') state.itemForm.changedElsewhere = true;
      }
      if (!field) continue;
      field.value = value;
    }
    if (state.itemForm.type === 'task' && !state.itemForm.dateTouched && next.elements.time?.value !== next.elements.time?.defaultValue) followTime(next);
    next.elements.activity?.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
    const fold = next.querySelector('details'); if (fold && kept.open) fold.open = true;
  }
  if (focused) {
    const target = (focused.name && next?.elements[focused.name]) || [...host.querySelectorAll('[data-pc-action]')].find(el => focused.action && el.dataset.pcAction === focused.action);
    target?.focus({ preventScroll: true });
    if (focused.at && target?.setSelectionRange) target.setSelectionRange(...focused.at);
  }
}
/** The same for a list of rows: the keyboard stays on the same control, else in the same row. */
function paintRows(host, html, owner) {
  const last = painted.get(host);
  if (last?.html === html && host.dataset.pcOwner === owner && (host.childElementCount || !html)) return;
  const active = host.contains(document.activeElement) && host.dataset.pcOwner === owner ? { ...document.activeElement.dataset } : null;
  // A ticked row keeps the height of the open one, so the next tick is still under the finger.
  const heights = new Map([...host.querySelectorAll('.pc-row')].map(row => [row.dataset.pcStale || row.dataset.pcCompleted, row.getBoundingClientRect().height]));
  host.innerHTML = html; host.dataset.pcOwner = owner; painted.set(host, { html });
  if (heights.size) for (const row of host.querySelectorAll('.pc-completed-row, .pc-row[aria-busy], .pc-checking-row')) row.style.minHeight = `${heights.get(row.dataset.pcStale || row.dataset.pcCompleted) || 0}px`;
  if (!active) return;
  const controls = [...host.querySelectorAll('[data-pc-action]')].filter(el => !el.disabled);
  const row = controls.filter(el => el.dataset.id === active.id && el.dataset.day === active.day);
  (row.find(el => el.dataset.pcAction === active.pcAction) || row[0] || controls[0])?.focus({ preventScroll: true });
}

/** index.html's own app context — the SAME accessor plan-authority.js composes. Used
 *  rather than reaching for globals because index.html declares its state with
 *  top-level let bindings (settings, syncedDeviceId), which are deliberately NOT on
 *  window; reading globalThis.settings would silently fall back to the machine zone. */
function appContext() {
  return typeof globalThis.getOperationalPlanAppContext === 'function'
    ? globalThis.getOperationalPlanAppContext()
    : null;
}

function accountTimezone() {
  return appContext()?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function allCommitments() {
  const repo = repository();
  if (!repo) return [];
  try { return Object.values(repo.listAllRaw()); } catch { return []; }
}

// ── labels ──────────────────────────────────────────────────────────────────

/** A personal day's real interval, in its own zone — the SAME shape
 *  operational-plan-ui.js uses, so the two never name a day differently. */
function dayWindowLabel(target) {
  if (!target) return '';
  if (target.store !== 'operational') return formatCalendarDate(target.dateKey);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: target.timezone, weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
  const label = ms => fmt.format(new Date(ms)).replace(/^([A-Za-z]{3}), /, '$1 ');
  return `${label(target.startMs)} → ${label(target.endMs)}`;
}

function formatCalendarDate(dateKey) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  if (!year || !month || !day) return String(dateKey);
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day, 12)));
}

/** A commitment's date + time for display. A date-only commitment shows its DATE
 *  ONLY: formatCommitmentTime returns null for it, because the noon ownership anchor
 *  is machinery and must never surface as an appointment time. */
function commitmentLabel(record) {
  const time = formatCommitmentTime(record);
  const date = formatCalendarDate(record.date);
  return time ? `${date} · ${time}` : `${date} · no time set`;
}

// ── Upcoming ────────────────────────────────────────────────────────────────

function upcomingHtml(nowMs) {
  const all = upcomingCommitments(allCommitments(), nowMs);
  const shown = state.expanded.upcoming ? all : all.slice(0, PREVIEW_ROWS);
  const rows = shown.map(record => {
    const zoneNote = record.timezone !== accountTimezone() ? `<span class="pc-zone">${escape(record.timezone)}</span>` : '';
    const note = record.note ? `<div class="pc-note">${escape(record.note)}</div>` : '';
    return `<div class="pc-row" data-pc-commitment="${escape(record.id)}">
      <div class="pc-row-main">
        <div class="pc-row-title">${escape(record.title)}</div>
        <div class="pc-row-meta">${escape(commitmentLabel(record))}${zoneNote}</div>
        ${note}
      </div>
      <button type="button" class="pc-icon" data-pc-action="edit-commitment" data-id="${escape(record.id)}" aria-label="Edit ${escape(record.title)}">Edit</button>
      <button type="button" class="pc-icon danger" data-pc-action="delete-commitment" data-id="${escape(record.id)}" aria-label="Delete ${escape(record.title)}">✕</button>
    </div>`;
  }).join('');
  const more = all.length > shown.length
    ? `<button type="button" class="pc-more" data-pc-action="expand-upcoming">Show all ${all.length}</button>`
    : (state.expanded.upcoming && all.length > PREVIEW_ROWS
      ? '<button type="button" class="pc-more" data-pc-action="collapse-upcoming">Show fewer</button>' : '');
  return `<section class="pc-block">
    <div class="pc-head">
      <h3>Upcoming</h3>
      <button type="button" class="btn sm" data-pc-action="open-form">Add commitment</button>
    </div>
    ${rows || '<p class="pc-muted">No scheduled commitments ahead.</p>'}
    ${more}
  </section>`;
}

// ── commitment form ─────────────────────────────────────────────────────────

function commitmentFormHtml() {
  const editing = state.formOpen !== true ? normalizeCommitment(repository()?.read(state.formOpen)) : null;
  const zone = editing?.timezone || accountTimezone();
  const pending = state.formPending;
  // An AMBIGUOUS local time (the repeated hour when clocks go back) is never
  // resolved for the owner — they choose which of the two real instants they meant.
  const dstChoice = pending
    ? `<div class="pc-dst" role="alert">
        <p>That clock time happens twice on ${escape(formatCalendarDate(pending.date))} in ${escape(pending.timezone)}. Which one?</p>
        <button type="button" class="btn sm" data-pc-action="dst-earlier">First (earlier)</button>
        <button type="button" class="btn sm" data-pc-action="dst-later">Second (later)</button>
      </div>`
    : '';
  return `<form class="pc-form" id="pc-commitment-form">
    <input name="title" maxlength="200" placeholder="what is it?" value="${escape(editing?.title || '')}" required>
    <div class="pc-form-row">
      <input name="date" type="date" value="${escape(editing?.date || localDateKey())}" required aria-label="date">
      <input name="time" type="time" value="${escape(editing?.time || '')}" aria-label="time (optional)">
    </div>
    <div class="pc-form-row">
      <input name="timezone" maxlength="64" value="${escape(zone)}" aria-label="timezone">
      <input name="durationMinutes" type="number" min="5" max="720" step="5" placeholder="mins (optional)" value="${escape(editing?.durationMinutes ?? '')}" aria-label="duration in minutes (optional)">
    </div>
    <input name="note" maxlength="240" placeholder="note (optional)" value="${escape(editing?.note || '')}">
    <p class="pc-muted pc-hint">Leave the time blank for a date-only commitment.</p>
    ${dstChoice}
    ${state.formError ? `<p class="pc-error" role="alert">${escape(state.formError)}</p>` : ''}
    <div class="pc-form-actions">
      <button type="submit" class="btn sm">${editing ? 'Save' : 'Add'}</button>
      <button type="button" class="btn sm ghost" data-pc-action="close-form">Cancel</button>
    </div>
  </form>`;
}

function localDateKey(instantMs = Date.now(), timezone = accountTimezone()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(instantMs)).reduce((out, part) => (out[part.type] = part.value, out), {});
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function taskDateHint(target, when = '') {
  const layer = authority();
  if (!target) return localDateKey();
  const scheduled = layer?.scheduledDateForTarget(target, when);
  // A truncated My Day may have no date-only/noon inverse. Its start date is a
  // presentation hint only; the untouched form remains anchored to the target.
  return scheduled || (Number.isFinite(target.startMs)
    ? localDateKey(target.startMs, target.timezone || accountTimezone())
    : target.dateKey || localDateKey());
}

function quickTaskTargets() {
  const layer = authority();
  const today = layer?.current();
  const tomorrow = today ? layer.next(today) : null;
  return {
    today: { target: today, date: taskDateHint(today) },
    tomorrow: { target: tomorrow, date: taskDateHint(tomorrow) },
  };
}

/** The calendar date of the saved task. */
const savedDate = (target, item) => (target?.store === 'calendar' && item.whenDayOffset === 1 ? addCalendarDays(target.dateKey, 1) : taskDateHint(target, item.when || ''));

function taskFormValue() {
  const layer = authority();
  const quick = quickTaskTargets();
  const sourceTarget = state.itemForm?.itemId && layer ? layer.targetById(state.itemForm.dayId) : null;
  const item = sourceTarget ? layer.items(sourceTarget).find(candidate => candidate.id === state.itemForm.itemId) : null;
  const anchorTarget = (state.itemForm?.anchorDayId && layer?.targetById(state.itemForm.anchorDayId))
    || sourceTarget || quick.today.target;
  // Until Today or Tomorrow is pressed the task keeps its own day, with its "next day"; after that the pressed day counts.
  const ownDay = !!item && anchorTarget?.id === sourceTarget?.id && !state.itemForm.dayPressed;
  const date = ownDay ? savedDate(sourceTarget, item) : taskDateHint(anchorTarget, item?.when || '');
  const endTime = item ? planItemEndTime(item.when, item.durationMinutes, sourceTarget?.store === 'calendar') || '' : '';
  return { sourceTarget, anchorTarget, item, ownDay, date, endTime, quick };
}

/** Is the day's Top 3 already full? The default type is then "Other task": the plan would refuse a fourth priority. */
function topPrioritiesFull(target) {
  try { return !!target && authority().items(target).filter(item => item.kind !== 'task').length >= (appContext()?.maxItems || 3); } catch { return false; }
}

/** The activity the saved task has, to notice one that came from somewhere else while the form was open. */
const activityOf = item => [item?.activity, item?.sopId, item?.learningSessionId].map(value => value || '').join('|');

function taskFormHtml() {
  const { item, sourceTarget, date, endTime, quick } = taskFormValue();
  state.itemForm.activity ??= activityOf(item);
  if (item) state.itemForm.savedDate ??= savedDate(sourceTarget, item);
  const editing = !!state.itemForm?.itemId; // also when the task is gone meanwhile: Save then says so, and nothing is added
  const short = state.itemForm?.host === 'today' && !editing; // the fields most adds do not need are folded, so the whole form fits a phone
  const kind = (item ? item.kind === 'task' : short && topPrioritiesFull(quick.today.target)) ? 'task' : 'priority';
  // A Brain Dump or ChatGPT-added task stays on the day it was created in (plan-item-origin.js): its date is shown, not offered.
  const pinned = isFencedItem(item);
  const rest = `<label>Description (optional)<textarea name="description" maxlength="1000">${escape(typeof item?.description === 'string' ? item.description : '')}</textarea></label>
    <fieldset class="pc-when"><legend>When?</legend>${pinned ? '' : `<div class="pc-quick-dates">
      <button type="button" class="btn sm ghost" data-pc-action="set-date" data-day="${escape(quick.today.target?.id || '')}" data-date="${escape(quick.today.date)}">Today</button>
      <button type="button" class="btn sm ghost" data-pc-action="set-date" data-day="${escape(quick.tomorrow.target?.id || '')}" data-date="${escape(quick.tomorrow.date)}">Tomorrow</button>
    </div>`}<input name="date" type="date" value="${escape(date)}" required aria-label="Task date"${pinned ? ' readonly' : ''}>${pinned ? `<p class="pc-muted pc-hint">${escape(fencedMoveRefusal(item))}</p>` : ''}</fieldset>
    <div class="pc-form-row"><label>Start <input name="time" type="time" value="${escape(item?.when || '')}" aria-label="Task start time, optional"></label><label>End <input name="endTime" type="time" value="${escape(endTime)}" aria-label="Task end time, optional"></label></div>
    <p class="pc-muted pc-hint">Leave Start blank for Anytime. End is optional; an earlier End continues after midnight.</p>`;
  const type = `<label>Type <select name="kind"><option value="priority"${kind === 'priority' ? ' selected' : ''}>Top Priority</option><option value="task"${kind === 'task' ? ' selected' : ''}>Other task</option></select></label>`;
  const activity = globalThis.LearningUI?.formHtml(item) || '';
  return `<form class="pc-form pc-item-form" id="pc-task-form">
    <div class="pc-head"><h3>${editing ? 'Edit planned task' : short ? 'Add a task for today' : 'Add to My Day'}</h3><button type="button" class="pc-icon" data-pc-action="close-item-form" aria-label="Close ${editing ? 'edit' : 'add'} task">✕</button></div>
    ${editing ? '' : `<div class="pc-entry-types" role="group" aria-label="What to add"><button type="button" class="btn sm primary" aria-pressed="true">Task</button><button type="button" class="btn sm ghost" data-pc-action="add-commitment" aria-pressed="false">Commitment</button></div>`}
    <label>What do you want to do?<input name="title" maxlength="200" value="${escape(item?.task || '')}" required autofocus></label>
    ${activity}
    ${short || state.itemForm?.host === 'row' ? `${type}<details class="pc-more-fields"><summary>Day, time and details</summary>${rest}</details>` : `${rest}${type}`}
    ${state.formError ? `<p class="pc-error" role="alert">${escape(state.formError)}</p>` : ''}
    <div class="pc-form-actions"><button type="submit" class="btn sm primary">${editing ? 'Save' : 'Add'}</button><button type="button" class="btn sm ghost" data-pc-action="close-item-form">Cancel</button></div>
  </form>`;
}

/** An add form left open until the next day follows today, and says so before anything is saved. True when the day has just changed. */
function followToday() {
  const form = state.itemForm, today = authority()?.current();
  if (!form?.followsToday || !today || form.anchorDayId === today.id) return false;
  const wasOpen = !!form.anchorDayId;
  form.anchorDayId = today.id;
  if (!wasOpen || form.dateTouched) return false; // a date the owner chose stays
  state.formError = `A new day has started. This task will be added to today, ${formatCalendarDate(taskDateHint(today))}.`;
  return true;
}
/** Task-form failures re-render from canonical item/anchor state, so the
 *  scheduling mode must reset with the visible date hint. Keeping
 *  dateTouched=true here would make the hint act like an explicit reschedule. */
function refuseTaskForm(message) {
  // Everything typed or chosen stays (paint), only the date goes back. Say so, or the next Add would land on another day unseen.
  const task = state.itemForm?.type === 'task';
  state.formError = task && state.itemForm.dateTouched ? `${message} The date is back to the first one: choose it again if you want another day.` : message;
  if (task) state.itemForm.dateTouched = false;
}

/** The word for the day a task was added to, as the owner would say it. */
function addedDayWord(target) {
  const quick = quickTaskTargets();
  return target.id === quick.today.target?.id ? 'today' : target.id === quick.tomorrow.target?.id ? 'tomorrow' : dayWindowLabel(target);
}

/** Brings an edit form up to date with the saved version before it is saved. Null when the owner has to look first. */
function freshForm(form) {
  if (!editsStored()) return form;
  const id = form.id; render();
  if (!state.itemForm) return null;
  form = document.getElementById(id);
  const { item, sourceTarget, ownDay } = state.itemForm.type === 'task' ? taskFormValue() : {};
  const date = item && savedDate(sourceTarget, item);
  if (date !== state.itemForm.savedDate) {
    state.itemForm.savedDate = date;
    // A Start changed or emptied here is a change of the same schedule.
    if (form?.elements.time.value !== (item?.when || '') || ((state.itemForm.dateTouched || !ownDay) && form?.elements.date.value !== date)) state.itemForm.changedElsewhere = true;
  }
  const activity = state.itemForm.type === 'task' ? activityOf(item) : undefined;
  if (activity !== state.itemForm.activity) {
    state.itemForm.activity = activity;
    const chosen = form?.elements.activity;
    // Never two on one task: the saved one stays (its SOP or session may still be on its way to this device).
    if (['learn', 'sop'].includes(chosen?.value)) {
      chosen.value = '';
      state.formError = 'This task was given an activity somewhere else, and that one is kept. Check the form, then press Save again.';
      return null;
    }
  }
  if (state.itemForm.changedElsewhere) {
    state.itemForm.changedElsewhere = false;
    state.formError = 'This was also changed somewhere else. Check it, then press Save again to keep what is in the form.';
    return null;
  }
  return form;
}

function submitTaskForm(form) {
  const layer = authority();
  const context = appContext();
  if (!layer || !context) { refuseTaskForm('Your plan is still loading.'); return; }
  if (followToday()) return; // the screen did not say it yet: the next press adds
  form = freshForm(form); if (!form) return;
  const data = new FormData(form);
  const title = String(data.get('title') || '').trim();
  const date = String(data.get('date') || '');
  const time = String(data.get('time') || '');
  const endTime = String(data.get('endTime') || '');
  const kind = data.get('kind') === 'task' ? 'task' : 'priority';
  if (!title) { refuseTaskForm('Name the task first.'); return; }
  const editing = taskFormValue();
  // Untouched dates preserve the selected authoritative My Day. A typed time is
  // interpreted inside that target; only a user-edited civil date uses the
  // date/noon scheduling contract and may relocate the item.
  const resolved = state.itemForm?.dateTouched
    ? layer.dayForScheduledDate(date, time)
    : time ? layer.civilDateForTimeInTarget(editing.anchorTarget, time)
      : { ok: true, anchor: 'target', target: editing.anchorTarget };
  if (!resolved.ok) {
    refuseTaskForm(resolved.reason === 'ambiguous' ? 'That time happens twice on this date. Choose a different time.'
      : resolved.reason === 'nonexistent' ? 'That time does not exist on this date. Choose a different time.'
        : resolved.reason === 'outside-target' ? 'That time is outside this My Day. Pick a date to schedule it on another day.'
          : 'Choose a valid date.');
    return;
  }
  // A location-bound task never changes plan. Refused before anything is written, so no source or destination copy can exist.
  if (editing.item && isFencedItem(editing.item) && editing.sourceTarget
    && (resolved.target.store !== editing.sourceTarget.store || resolved.target.id !== editing.sourceTarget.id)) { refuseTaskForm(fencedMoveRefusal(editing.item)); return; }
  if (endTime && !time) { refuseTaskForm('Choose a Start before setting an End.'); return; }
  const durationMinutes = endTime ? durationBetween(time, endTime, resolved.target.store === 'calendar') : null;
  if (endTime && !durationMinutes) { refuseTaskForm('End must be later than Start or continue into the next calendar date.'); return; }
  if (durationMinutes > 720) { refuseTaskForm('End must be within 12 hours of Start.'); return; }
  const description = String(data.get('description') || '').trim();
  if (description.length > 1000) { refuseTaskForm('Keep the description within 1000 characters.'); return; }
  const changes = { task: title, when: time, durationMinutes, kind, description };
  if (time && resolved.target.store === 'calendar') {
    const nextDate = addCalendarDays(resolved.target.dateKey, 1);
    if (date === resolved.target.dateKey) changes.whenDayOffset = 0;
    else if (date === nextDate) changes.whenDayOffset = 1;
    else { refuseTaskForm('That time is outside this calendar plan. Choose Today or Tomorrow again.'); return; }
  }
  let activity = null; // TASK-095: the chosen activity; undone when the item itself is refused below
  try {
    if (state.itemForm?.itemId) {
      activity = globalThis.LearningUI?.takeActivity(data, { itemId: state.itemForm.itemId, item: editing.item, target: resolved.target }) || null;
      layer.updateItem({ sourceTarget: editing.sourceTarget, itemId: state.itemForm.itemId, destination: resolved.target, changes: { ...changes, ...activity?.fields }, stamp: resolved.target.id === editing.sourceTarget.id ? stampStaleMutation : stamp }); // a move wins by its own number, and its time stays the real one
    } else {
      const item = { ...context.createItem(title, time, kind), ...(durationMinutes ? { durationMinutes } : {}), ...(description ? { description } : {}) };
      activity = globalThis.LearningUI?.takeActivity(data, { itemId: item.id, target: resolved.target }) || null;
      layer.addItem({ destination: resolved.target, item: { ...item, ...activity?.fields } });
    }
    activity?.done();
    const added = !state.itemForm?.itemId, closed = state.itemForm;
    state.itemForm = null;
    state.formError = '';
    globalThis.refreshAuthoritativePlanSurfaces?.();
    if (added && typeof globalThis.showToast === 'function') globalThis.showToast(`Added to ${addedDayWord(resolved.target)} · ${title}`);
    leaveForm(closed);
  } catch (err) {
    try { activity?.undo(); } catch { /* the unused session stays; it is never shown on an item */ }
    // Just after a time zone change today itself can be over: then no promise that the next press adds.
    if (editing.item || !/^Past My Days/.test(err.message) || resolved.target.id === layer.current()?.id) { refuseTaskForm(err.message); return; }
    Object.assign(state.itemForm, { anchorDayId: layer.current()?.id, dateTouched: false, followsToday: true });
    state.formError = 'Past My Days are history. The date is now today: press Add again, or choose another day.';
  }
}

function readForm(form) {
  const data = new FormData(form);
  const raw = key => String(data.get(key) || '').trim();
  const duration = raw('durationMinutes');
  const time = raw('time');
  return {
    title: raw('title'),
    date: raw('date'),
    time: time || null,
    precision: time ? 'timed' : 'date',
    timezone: raw('timezone') || accountTimezone(),
    updatedBy: deviceId(),
    // null means CLEAR, which is distinct from undefined (leave unchanged) in
    // updateCommitment. The form always shows every field, so a blank field is an
    // explicit clear; sending undefined here silently kept the old duration/note.
    durationMinutes: duration ? Number(duration) : null,
    note: raw('note') || null,
  };
}

/** Turns a model refusal into something a person can act on. The DST cases are not
 *  errors to be papered over — `nonexistent` means the owner named a clock time that
 *  does not exist, and only they can say what they actually meant. */
function describeRefusal(result) {
  if (result.reason === 'nonexistent') {
    return `That clock time does not exist on that date in that timezone — the clocks jump forward ${result.gapMinutes} minutes. Choose another time.`;
  }
  if (result.reason === 'ambiguous') return 'That clock time happens twice that day. Choose which one you meant.';
  if (result.reason === 'invalid-input') {
    const field = result.field === 'now' || result.field === 'updatedBy' ? 'app state' : result.field;
    return `Check the ${field}.`;
  }
  if (result.reason === 'not-found') return 'That commitment no longer exists.';
  return 'That commitment could not be saved.';
}

/** `choice`: which of the two real instants of a repeated clock time, 'earlier' or 'later'. */
function submitCommitmentForm(form, choice = null) {
  const repo = repository();
  if (!repo) { state.formError = 'Commitments are still loading.'; return; }
  form = freshForm(form); if (!form) return;
  const input = readForm(form);
  if (!input.title) { state.formError = 'Name the commitment first.'; return; }
  if (!input.date) { state.formError = 'Choose a date.'; return; }
  const editingId = state.formOpen !== true ? state.formOpen : null, asked = state.formPending;
  // The answer counts only for the clock time that was asked about, not for one typed since.
  if (choice && asked && ['date', 'time', 'timezone'].every(key => asked[key] === input[key])) input.disambiguate = choice;
  state.formPending = null;
  const result = editingId ? repo.update(editingId, input) : repo.create(input);
  if (!result.ok) {
    if (result.reason === 'ambiguous') state.formPending = input;
    state.formError = describeRefusal(result);
    return;
  }
  afterCommitmentWrite(result.record.id);
}

/** Re-submits a previously ambiguous commitment with the owner's explicit choice. */
function resolveAmbiguous(choice) {
  const form = document.getElementById('pc-commitment-form');
  if (!state.formPending || !form) return;
  submitCommitmentForm(form, choice); // what the form says now, also what was typed since the question
  render();
}

function afterCommitmentWrite(id, closes = true) {
  if (closes) { state.formOpen = false; state.itemForm = null; state.formError = ''; state.formPending = null; }
  try { sync()?.syncCommitment(id); } catch { /* offline — pushAllLocal retries on reconnect */ }
  globalThis.refreshAuthoritativePlanSurfaces?.();
  render();
}

function deleteCommitment(id) {
  const repo = repository();
  if (!repo) return;
  const result = repo.remove(id);
  if (!result.ok) { state.formError = describeRefusal(result); render(); return; }
  afterCommitmentWrite(id, state.itemForm?.type === 'commitment' && state.formOpen === id); // a form about something else stays
}

// ── future personal-day browser ─────────────────────────────────────────────

function browseHtml(nowMs) {
  const layer = authority();
  if (!layer) return '';
  let days;
  try {
    days = layer.upcomingDays(state.browseFrom + BROWSE_DAYS, nowMs).slice(state.browseFrom);
  } catch (err) {
    return `<section class="pc-block"><h3>Browse future My Days</h3><p class="pc-muted" role="alert">${escape(err.message)}</p></section>`;
  }
  const commitments = allCommitments();
  const rows = days.map((target, index) => {
    const offset = state.browseFrom + index;
    const prepared = layer.preparedState(target);
    const items = layer.items(target);
    const dayCommitments = commitmentsForTarget(commitments, target);
    const statusBits = [];
    if (prepared.prepared) statusBits.push(prepared.intentionalBlank ? 'Open day' : 'Prepared');
    if (items.length) statusBits.push(`${items.length} planned`);
    if (dayCommitments.length) statusBits.push(`${dayCommitments.length} commitment${dayCommitments.length === 1 ? '' : 's'}`);
    const status = statusBits.length ? statusBits.join(' · ') : 'Nothing planned';
    const selected = state.selectedDayId === target.id;
    return `<div class="pc-day${selected ? ' selected' : ''}" data-pc-day="${escape(target.id)}">
      <div class="pc-row-main">
        <div class="pc-row-title">${escape(offset === 0 ? 'Today' : offset === 1 ? 'Next' : dayWindowLabel(target))}</div>
        <div class="pc-row-meta">${offset <= 1 ? `${escape(dayWindowLabel(target))} · ` : ''}${escape(status)}</div>
        ${dayCommitments.length ? `<div class="pc-day-commitments">${dayCommitments.map(c => `<span class="pc-chip">${escape(c.title)}${formatCommitmentTime(c) ? ` · ${escape(formatCommitmentTime(c))}` : ''}</span>`).join('')}</div>` : ''}
      </div>
      <button type="button" class="btn sm ghost" data-pc-action="prepare-day" data-id="${escape(target.id)}">Prepare</button>
    </div>`;
  }).join('');
  const pager = `<div class="pc-pager">
    ${state.browseFrom > 0 ? '<button type="button" class="pc-more" data-pc-action="browse-back">Earlier</button>' : ''}
    <button type="button" class="pc-more" data-pc-action="browse-forward">Later</button>
  </div>`;
  return `<section class="pc-block">
    <div class="pc-head">
      <h3>Browse future My Days</h3>
      <button type="button" class="btn sm ghost" data-pc-action="close-browse">Hide</button>
    </div>
    <p class="pc-muted">Each row is one personal day, labelled by the hours it actually covers.</p>
    ${rows}
    ${pager}
  </section>`;
}

/** Opens the existing Prepare-Tomorrow workflow against an arbitrary future day.
 *  Reuses the ONE preparation surface rather than adding a second editor — the
 *  defect Single Plan Authority V1 exists to prevent. */
function prepareDay(dayId) {
  const layer = authority();
  if (!layer) return;
  const target = layer.targetById(dayId);
  if (!target) { state.formError = 'That day cannot be resolved right now.'; render(); return; }
  state.selectedDayId = dayId;
  if (typeof globalThis.openPlanTomorrow === 'function') {
    globalThis.openPlanTomorrow({ target });
    return;
  }
  render();
}

// ── Unfinished from previous days ───────────────────────────────────────────

let completionPopover = null, completionAnchor = null, completionDialog = null, completionNoticeTimer = null;
let completionQuery = '', completionLimit = 50, completionOwnerGeneration = 0;
const completions = () => globalThis.TaskCompletions;
const taskCount = count => `${count} ${count === 1 ? 'task' : 'tasks'}`;
// Done earlier's date picker uses the ACCOUNT's authoritative zone when known (device zone only as a display fallback);
// the zone actually sent is chosen by TaskCompletions.complete() after its own refresh, never pre-captured here.
function completionZone() { return completions()?.accountTimezone?.() || null; }
function completionToday() { return localDateKey(Date.now(), completionZone() || accountTimezone()); }
function completionEntry(id, day) { return authority()?.rawStaleUnfinished().items.find(entry => entry.item.id === id && entry.sourceDayId === day); }
function completionPlannedDate(entry) {
  return entry.target.dateKey || localDateKey(entry.target.startMs, entry.target.timezone || accountTimezone());
}
/** `extra` (TASK-116, the My Day card): one more fact beside the date, and one more button before the menu. */
function completionRowHtml(entry, { fact = null, button = '', start = false, undoing = false } = {}) {
  const { item, sourceDayId } = entry, view = completions()?.view(entry);
  // TASK-158: the tick shows at the press. Undo comes with the server's receipt; a refusal brings the open row back.
  const ticked = !undoing && completions()?.ticking?.(entry);
  if (ticked) return completedRowHtml({ entry, receipt: { date: ticked }, inCard: fact !== null, ticked: true });
  let pending = null;
  try { pending = completions()?.pending(entry); } catch { /* receipt storage failure is surfaced on action */ }
  const busy = completions()?.busy(entry), conflict = !undoing && view?.state === 'needs-review';
  const data = `data-id="${escape(item.id)}" data-day="${escape(sourceDayId)}"`;
  const planned = completionPlannedDate(entry);
  const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${planned}T12:00:00Z`));
  // In the card the line under the name says it, in words that fit one line, and is the button: a line more would move the rows below.
  const checking = fact !== null && pending && !busy && !undoing;
  return `<div class="pc-row pc-stale-row pc-completion-row${checking ? ' pc-checking-row' : ''}${start && !button ? ' pc-row-plain' : ''}" data-pc-stale="${escape(item.id)}" data-pc-day="${escape(sourceDayId)}"${busy ? ' aria-busy="true"' : ''}>
    <label class="pc-complete-target"><input type="checkbox" data-pc-action="complete-today" ${data} aria-label="Complete today: ${escape(item.task)}"${busy || undoing || pending || conflict ? ' disabled' : ''}></label>
    <div class="pc-complete-copy"><button type="button" class="pc-complete-title" data-pc-action="${checking ? 'retry-completion' : 'reveal-stale-title'}" ${data}${checking ? '' : ' aria-expanded="false"'}><span class="pc-complete-task">${escape(item.task)}</span>
    <span class="pc-complete-date">${checking ? 'Check again' : fact === null ? `Planned ${escape(date)}${busy ? ' · Saving…' : ''}` : busy && !undoing ? 'Saving…' : fact}</span></button>
    ${pending && !busy && !checking && !undoing ? `<button type="button" class="pc-completion-retry" data-pc-action="retry-completion" ${data}>Still checking · Retry</button>` : ''}
    ${conflict ? '<span class="pc-completion-warning">Changed or ambiguous · refresh before resolving</span>' : ''}</div>${button || start ? `<span class="pc-row-end">${button}` : ''}
    ${start ? `<button type="button" class="household-icon household-play" data-pc-action="start-today" ${data} title="Start today" aria-label="Start today: ${escape(item.task)}"${busy || undoing || pending || conflict ? ' disabled' : ''}><span class="household-glyph" aria-hidden="true">▶</span></button>` : ''}<button type="button" class="pc-complete-more" data-pc-action="completion-menu" ${data} aria-haspopup="menu" aria-expanded="false" aria-label="More actions: ${escape(item.task)}">···</button>${button || start ? '</span>' : ''}
  </div>`;
}
function closeCompletionPopover(restore = false) {
  completionPopover?.remove(); completionPopover = null;
  const anchor = completionAnchor; completionAnchor = null;
  anchor?.setAttribute('aria-expanded', 'false');
  if (restore && anchor?.isConnected) anchor.focus();
}
function positionCompletionPopover() {
  if (!completionPopover) return;
  if (!completionAnchor?.isConnected) {
    const selector = completionDialog?.open ? completionDialog : state.fromCard ? cardSection() : staleSection();
    completionAnchor = [...(selector?.querySelectorAll('.pc-complete-more') || [])].find(button => button.dataset.id === completionPopover.dataset.id && button.dataset.day === completionPopover.dataset.day);
  }
  if (!completionAnchor) { closeCompletionPopover(); return; }
  completionAnchor.setAttribute('aria-expanded', 'true');
  const rect = completionAnchor.getBoundingClientRect(), box = completionPopover.getBoundingClientRect();
  completionPopover.style.left = `${Math.max(12, Math.min(globalThis.innerWidth - box.width - 12, rect.right - box.width))}px`;
  completionPopover.style.top = `${Math.max(12, Math.min(globalThis.innerHeight - box.height - 12, rect.bottom + 4 + box.height > globalThis.innerHeight ? rect.top - box.height - 4 : rect.bottom + 4))}px`;
}
function openCompletionPopover(control, dateForm = false) {
  const entry = completionEntry(control.dataset.id, control.dataset.day);
  if (!entry) return;
  closeCompletionPopover(); completionAnchor = control;
  if (!completionDialog?.open) state.fromCard = !!control.closest('#household-yesterday');
  control.setAttribute('aria-expanded', 'true');
  const pop = document.createElement(dateForm ? 'form' : 'div');
  pop.className = 'pc-completion-popover'; pop.dataset.id = entry.item.id; pop.dataset.day = entry.sourceDayId;
  pop.dataset.owner = state.staleOwner || '';
  pop.setAttribute('role', dateForm ? 'dialog' : 'menu'); pop.setAttribute('aria-label', dateForm ? 'Done earlier' : 'Task actions');
  const data = `data-id="${escape(entry.item.id)}" data-day="${escape(entry.sourceDayId)}"`;
  const today = completionToday();
  let unresolved = null;
  try { unresolved = completions()?.pending(entry); } catch { unresolved = true; }
  if (unresolved || completions()?.busy(entry)) {
    pop.innerHTML = `<p>A completion change is still being checked. Resolve it before changing this task.</p><button type="button" data-pc-action="recover-completion" ${data}>Check status</button>`;
  } else if (dateForm) {
    pop.innerHTML = `<h3>Done earlier</h3><p class="pc-muted">Originally planned ${escape(completionPlannedDate(entry))}</p><label>Actual completion date<input name="completion-date" aria-label="Actual completion date" type="date" max="${today}" value="${today}" required></label>
      <div class="pc-completion-date-actions"><button type="button" data-pc-action="completion-yesterday">Yesterday</button><button type="button" data-pc-action="close-completion-popover">Cancel</button><button type="submit">Save completion</button></div>`;
    pop.addEventListener('submit', event => { event.preventDefault(); if (pop.dataset.owner === state.staleOwner) void completeHistorical(entry, pop.querySelector('input').value); });
  } else {
    pop.innerHTML = `<button role="menuitem" data-pc-action="completion-date" ${data}>Done earlier…</button><hr>
      <button role="menuitem" data-pc-action="move-today" ${data}>Move to today</button><button role="menuitem" data-pc-action="move-edit" ${data}>Move &amp; edit</button>
      <button role="menuitem" data-pc-action="reschedule" ${data}>Reschedule…</button><button role="menuitem" data-pc-action="dismiss" ${data}>Not doing this</button>
      <p class="pc-muted">Not doing removes it from the backlog and keeps its history.</p>`;
  }
  pop.addEventListener('click', event => { event.stopPropagation(); if (pop.dataset.owner === state.staleOwner) onClick(event); });
  completionPopover = pop;
  (completionDialog?.open ? completionDialog : document.body).append(pop);
  positionCompletionPopover(); pop.querySelector(dateForm ? 'input' : 'button')?.focus();
}
function closeCompletionBacklog() {
  if (completionDialog?.contains(completionPopover)) closeCompletionPopover();
  const toast = completionDialog?.querySelector('.pc-completion-toast');
  if (toast) noticeHost()?.append(toast);
  completionDialog?.close(); completionDialog?.remove(); completionDialog = null; completionQuery = '';
}
function renderCompletionBacklog() {
  if (!completionDialog?.open) return;
  const items = authority().staleUnfinished().items;
  const focused = completionDialog.querySelector('.pc-backlog-rows')?.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
  const filtered = items.filter(entry => entry.item.task.toLocaleLowerCase().includes(completionQuery.toLocaleLowerCase()));
  completionDialog.querySelector('.pc-backlog-count').textContent = taskCount(items.length);
  completionDialog.querySelector('.pc-backlog-rows').innerHTML = filtered.slice(0, completionLimit).map(completionRowHtml).join('') || '<p class="pc-muted">No matching tasks</p>';
  completionDialog.querySelector('.pc-backlog-footer').innerHTML = `${Math.min(filtered.length, completionLimit)} of ${filtered.length} matching tasks${filtered.length > completionLimit ? '<button type="button" data-pc-action="more-backlog">Show 50 more</button>' : ''}`;
  const toast = noticeHost()?.querySelector('.pc-completion-toast');
  if (toast) { completionDialog.querySelector('.pc-completion-toast')?.remove(); completionDialog.append(toast); }
  if (focused) {
    const controls = [...completionDialog.querySelectorAll('[data-pc-action]')];
    (controls.find(button => button.dataset.id === focused.id && button.dataset.day === focused.day && button.dataset.pcAction === focused.pcAction && !button.disabled)
      || completionDialog.querySelector('.pc-complete-more'))?.focus({ preventScroll: true });
  }
}
function openCompletionBacklog() {
  closeCompletionPopover(); closeCompletionBacklog(); completionLimit = 50;
  const dialog = document.createElement('dialog'); dialog.className = 'pc-completion-backlog'; dialog.dataset.owner = state.staleOwner || '';
  dialog.setAttribute('aria-label', 'All unfinished tasks');
  dialog.innerHTML = '<div class="pc-backlog-header"><h3>Unfinished</h3><span class="pc-backlog-count pc-muted"></span><button type="button" data-pc-action="close-completion-backlog" aria-label="Close backlog">✕</button></div><input class="pc-backlog-search" type="search" aria-label="Search unfinished tasks" placeholder="Search all tasks…"><div class="pc-backlog-rows"></div><div class="pc-backlog-footer pc-muted"></div>';
  dialog.addEventListener('click', event => { if (dialog.dataset.owner === state.staleOwner) onClick(event); });
  dialog.addEventListener('input', event => { if (event.target.matches('.pc-backlog-search')) { completionQuery = event.target.value; completionLimit = 50; renderCompletionBacklog(); } });
  dialog.addEventListener('cancel', event => { event.preventDefault(); if (completionPopover) closeCompletionPopover(true); else closeCompletionBacklog(); });
  document.body.append(dialog); completionDialog = dialog; dialog.showModal(); renderCompletionBacklog(); dialog.querySelector('input').focus();
}
// TASK-158: the row shows the tick at the press, so "Saving…" comes only when the server takes longer than 10 seconds.
const SAVING_QUIET_MS = 10_000;
let savingSince = null, savingLook = null;
function savingIsLong(saving) {
  if (!saving) { savingSince = null; clearTimeout(savingLook); savingLook = null; return false; }
  savingSince ??= performance.now();
  if (performance.now() - savingSince >= SAVING_QUIET_MS) return true;
  savingLook ||= setTimeout(() => { savingLook = null; render(); }, SAVING_QUIET_MS - (performance.now() - savingSince) + 20);
  return false;
}
/** What an earlier press said does not stand beside a new one; a refusal goes only with a new press of its own task. */
function dropCompletionNotice(pressed = null) {
  clearTimeout(completionNoticeTimer); state.completionNotice = ''; state.completionReceipt = null; state.completionReason = '';
  if (pressed) refusals = refusals.filter(refusal => refusal.key !== pressed);
}
// TASK-158: refused ticks and Undos, one per task. They stand beside a newer message, so that "saved" for one task never hides that another was refused.
const REFUSAL_S = 8, tickKey = (dayId, itemId) => `${dayId}\u0000${itemId}`;
let refusals = [], refusalClock = null;
function showRefusal(dayId, itemId, title, text, reason = '') {
  const key = tickKey(dayId, itemId);
  refusals = [...refusals.filter(refusal => refusal.key !== key), { key, title, text, reason, left: REFUSAL_S }];
  refusalClock ||= setInterval(() => { // only seconds in which the person can see it count
    if (document.hidden || document.querySelector('.pc-completion-toast:hover,.pc-completion-toast:focus-within')) return;
    const before = refusals.length; refusals = refusals.filter(refusal => --refusal.left > 0);
    if (!refusals.length) { clearInterval(refusalClock); refusalClock = null; }
    if (refusals.length !== before) render();
  }, 1000);
  render();
}
/** For a tick of today (index.html) that could not be saved although its timer stopped. */
globalThis.tellTickRefused = ({ dayId, itemId, title, text }) => showRefusal(dayId, itemId, title, text, 'NOT_KEPT');
function completionNoticeHtml() {
  let pending = [];
  try { pending = completions()?.pendingAll() || []; } catch { /* action reports storage refusal */ }
  const saving = !!completions()?.saving(), long = savingIsLong(saving);
  pending = pending.filter(request => !completions()?.active(request));
  if (long && !pending.length && !state.completionNotice) return '<div class="pc-completion-toast" role="status"><span>Saving…</span></div>';
  if (!state.completionNotice && !pending.length && !refusals.length) return '';
  const lost = ['CLOSED', 'UNSURE'].includes(state.completionReason), reason = state.completionReason || (refusals.length === 1 ? refusals[0].reason : '');
  const named = refusals.length + (state.completionNotice || pending.length ? 1 : 0) > 1; // alone it is clear which task it is about
  const refused = [...new Set(refusals.map(({ text }) => text))].map(text => // one line per reason
    `<span>${escape(named || refusals[0].reason === 'NOT_KEPT' ? `${refusals.filter(refusal => refusal.text === text).map(({ title }) => title).join(', ')}: ${text}` : text)}</span>`).join('');
  if (refused && !state.completionNotice && !pending.length) return `<div class="pc-completion-toast" role="status"${reason ? ` data-reason="${escape(reason)}"` : ''}>${refused}</div>`;
  return `<div class="pc-completion-toast" role="status"${reason ? ` data-reason="${escape(reason)}"` : ''}>${refused}<span>${escape(saving ? 'Saving… · A previous change is still being checked.' : state.completionNotice ? state.completionNotice + (lost && pending.length ? ' Other changes are still being checked.' : '') : 'A completion change is still being checked.')}</span>
    ${state.completionReceipt ? '<button type="button" data-pc-action="undo-completion">Undo</button>' : pending.length ? '<button type="button" data-pc-action="recover-completion">Check status</button>' : ''}${lost ? '<button type="button" data-pc-action="close-lost">OK</button>' : ''}</div>`;
}
/** Why a tick or an Undo was refused, in plain words. The code goes into data-reason on the message, for support. */
function refusalText(reason, undo = false) {
  const start = undo ? 'Not undone.' : 'Not saved.', again = undo ? 'Press Undo again' : 'Tick it again';
  if (reason === 'SOURCE_UNAVAILABLE' && globalThis.navigator?.onLine === false) return `${start} You are offline. ${again} when you are connected.`;
  if (/^(STALE_|MOVED_|IDENTITY|ORIGIN_|DUPLICATE_|SOURCE_MISSING$|NOT_UNFINISHED$|ALREADY_RESOLVED$|UNDO_CONFLICT$)/.test(reason)) return undo ? 'Undo refused · task changed' : 'Not saved. This task has changed, maybe on another device. Look at it, then try again.';
  if (/ZONE/.test(reason)) return `${start} The date or your time zone was not accepted. Check both, then try again.`;
  if (/^(RECEIPT_|A pending completion|Completion receipt)/.test(reason)) return `${start} This device could not use its storage. Open the app again, then try again.`;
  if (/^(ACCOUNT_CHANGED|UNAUTHENTICATED)$/.test(reason)) return `${start} Sign in again, then try again.`;
  return `${start} The app could not check this task. ${again} in a moment.`;
}
function showCompletionNotice(text, receipt = null, persistent = false, reason = '') {
  clearTimeout(completionNoticeTimer); state.completionNotice = text; state.completionReceipt = receipt; state.completionReason = reason;
  function expire() {
    if (document.querySelector('.pc-completion-toast:hover,.pc-completion-toast:focus-within')) { completionNoticeTimer = setTimeout(expire, 1000); return; }
    state.completionNotice = ''; state.completionReceipt = null; state.completionReason = ''; render();
  }
  if (!persistent) completionNoticeTimer = setTimeout(expire, 8000);
  render();
}
// TASK-158: a press is shown before it is kept as a request (the server is asked first, or a timer must stop first). Until then this small note
// keeps it on the device, one key per press, per account. It is removed when the press is kept, refused with a message, or taken back. A note whose
// page is gone was never sent: the person is told once, in plain words. Nothing is ever ticked, sent or counted from a note.
const TICK_NOTE = 'ta3-tick-', LOST_SEEN_S = 3, LOST_WAIT_MS = 20_000;
let lostLook = 0;
function tickNotes() {
  const end = globalThis.accountLocalKey?.(''), notes = [];
  if (!end) return notes;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(TICK_NOTE) || !key.endsWith(end)) continue;
      try { notes.push({ key, ...JSON.parse(localStorage.getItem(key)) }); } catch { localStorage.removeItem(key); }
    }
  } catch { /* no storage: nothing was noted */ }
  return notes.sort((a, b) => a.at - b.at);
}
const dropNotes = notes => { for (const { key } of notes) try { localStorage.removeItem(key); } catch { /* looked at again next time */ } };
/** Notes a press: { itemId, dayId, title, undo }. null: it could not be noted (storage full, no account), so the press must not be shown before it is kept.
 *  Else what to call at its outcome: nothing = kept or done; 'refused' = its message is shown now (a closing page refuses too, because its connection ends, and
 *  nobody sees that: so the note goes only after a second in which the page could be seen); 'open' = not known, as when the account changed. */
function noteTick(note) {
  const key = globalThis.accountLocalKey?.(TICK_NOTE + globalThis.crypto.randomUUID());
  if (!key) return null;
  dropNotes(tickNotes().filter(old => old.itemId === note.itemId && old.dayId === note.dayId)); // pressed again: said
  try { localStorage.setItem(key, JSON.stringify({ ...note, at: Date.now() })); } catch { return null; }
  let free; const over = new Promise(resolve => { free = resolve; });
  void globalThis.navigator?.locks?.request(key, () => over).catch(() => {}); // held while this page lives and the press is on its way
  const seen = () => { if (document.hidden) { setTimeout(seen, 1000); return; } free(); dropNotes([{ key }]); };
  return outcome => {
    if (outcome === 'refused') { setTimeout(seen, 1000); return; }
    free(); if (!outcome) dropNotes([{ key }]);
  };
}
globalThis.noteTick = noteTick; // also for a tick of today whose timer must stop first (index.html)
async function notesOfClosedPages() {
  let held = null;
  try { const all = await navigator.locks.query(); held = new Set([...all.held, ...all.pending].map(lock => lock.name)); } catch { /* no locks here: by age */ }
  return tickNotes().filter(note => held ? !held.has(note.key) : Math.abs(Date.now() - note.at) > 60_000);
}
/** Is there nothing to tell? The request was kept (then "Check status" has it), or the task already is as the person wanted. */
function noteIsSettled(note, known) {
  try {
    const layer = authority(), target = layer.targetById(note.dayId), entry = completionEntry(note.itemId, note.dayId);
    if (entry && completions().pending(entry)) return true;
    const state = entry && completions().view(entry)?.state;
    if (note.undo) return entry ? state === 'unfinished' : known;
    return state === 'completed' || !!(target && layer.items(target).find(item => item.id === note.itemId)?.done);
  } catch { return false; }
}
function lostText(notes) {
  const say = (list, start, one, more) => list.length ? `${start}: ${list.map(({ title }) => title).join(', ')}. ${list.length === 1 ? one : more}` : '';
  return [say(notes.filter(note => !note.undo), 'Not saved before the app closed', 'Tick it again.', 'Tick them again.'),
    say(notes.filter(note => note.undo), 'Undo not saved before the app closed', 'Press Undo again.', 'Press Undo again for each.')].filter(Boolean).join(' ');
}
const unsureText = notes => `Not known yet if ${notes.length === 1 ? 'this change was' : 'these changes were'} saved: ${notes.map(({ title }) => title).join(', ')}. The app looks again when it is connected.`;
/** In one window at a time: two windows never tell the same. */
const inOneWindow = (name, work) => globalThis.navigator?.locks ? navigator.locks.request(name, { ifAvailable: true }, lock => lock ? work() : null) : work();
/** Once per start and account; goes on only while there are notes. "Not saved" is said only when the plan and the server's answer are here. */
async function tellLostTicks(owner) {
  const turn = ++lostLook, from = performance.now(), second = () => new Promise(resolve => setTimeout(resolve, 1000));
  const mine = () => turn === lostLook && state.staleOwner === owner;
  const isKnown = () => { try { return !!globalThis.planStoresLoaded?.() && completions().checked(authority().rawStaleUnfinished().items); } catch { return false; /* still loading */ } };
  const unsettled = (notes, known) => { const open = notes.filter(note => !noteIsSettled(note, known)); dropNotes(notes.filter(note => !open.includes(note))); return open; };
  let unsureTold = false;
  const tell = async () => {
    const notes = await notesOfClosedPages(), known = isKnown();
    if (!mine() || !notes.length || !known && (unsureTold || performance.now() - from < LOST_WAIT_MS)) return;
    const open = unsettled(notes, known);
    if (!open.length || state.completionNotice || refusals.length || completions().saving()) return; // another message stands there: after it
    const text = known ? lostText(open) : unsureText(open), stands = () => mine() && state.completionNotice === text;
    unsureTold ||= !known; state.lostNotes = known ? open : [];
    showCompletionNotice(text, null, true, known ? 'CLOSED' : 'UNSURE');
    for (let seen = 0; stands();) {
      await second();
      if (!stands()) return;
      // Out of sight, or not true any more: taken back. What is still open is told by the next look, here or in another window.
      if (document.hidden || !unsettled(open, isKnown()).length || !known && isKnown()) { dropCompletionNotice(); render(); return; }
      if (known && ++seen >= LOST_SEEN_S) { dropNotes(open); return; }
    }
  };
  for (; mine() && tickNotes().length; await second()) if (!document.hidden) await inOneWindow(`ta3-lost-ticks:${owner}`, tell);
}
async function completeHistorical(entry, date) {
  const owner = state.staleOwner, generation = completionOwnerGeneration;
  closeCompletionPopover(); dropCompletionNotice(tickKey(entry.sourceDayId, entry.item.id));
  const mine = () => state.staleOwner === owner && completionOwnerGeneration === generation;
  let told = false;
  const kept = noteTick({ itemId: entry.item.id, dayId: entry.sourceDayId, title: entry.item.task });
  // zone and today come from a fresh authoritative inspection
  const result = await completions().complete(entry, date, undefined, done => {
    kept?.();
    if (!mine() || done.record.state !== 'completed' || done.record.completionOpId !== done.request.operationId) return;
    told = true; showCompletionNotice('Completion saved', { uid: globalThis.getTaskCompletionAppContext?.()?.uid, record: done.record });
  }, !!kept); // not noted: shown only when it is saved
  kept?.(result.reason === 'ACCOUNT_CHANGED' ? 'open' : result.outcome === 'REJECTED' ? 'refused' : '');
  if (!mine()) return;
  if (result.outcome === 'CONFIRMED') {
    const current = completions().view(entry);
    const active = current?.state === 'completed' && current.record?.revision === result.record.revision
      && current.record?.completionOpId === result.request.operationId && result.record.completionOpId === result.request.operationId;
    if (!told || !active && state.completionReceipt?.record === result.record) showCompletionNotice(active ? 'Completion saved' : 'Saved · status refreshed', active ? { uid: globalThis.getTaskCompletionAppContext?.()?.uid, record: result.record } : null);
  } else if (result.outcome === 'UNKNOWN') showCompletionNotice('Still checking completion', null, true);
  else showRefusal(entry.sourceDayId, entry.item.id, entry.item.task, refusalText(result.reason || ''), result.reason);
}
/** One undo path for both the temporary notice and the durable Completed list, so the two
 *  cannot drift: same receipt shape, same backend call, same handling of UNKNOWN. */
function runCompletionUndo(receipt) {
  const owner = state.staleOwner, generation = completionOwnerGeneration;
  const { targetId, itemId } = receipt.record.identity, key = tickKey(targetId, itemId);
  if (undoInFlight.has(key)) return;
  const api = completions(), entry = completionEntry(receipt.record.identity.itemId, receipt.record.identity.targetId);
  let pending = null;
  try { pending = entry && api.pending(entry); }
  catch { showCompletionNotice('Undo unavailable · receipt storage needs recovery', null, true); return; }
  undoInFlight.add(key); dropCompletionNotice(key);
  let told = false;
  const kept = noteTick({ itemId: receipt.record.identity.itemId, dayId: receipt.record.identity.targetId, title: entry?.item.task || 'a task', undo: true });
  if (kept) undoShown.add(key);
  void (pending ? api.resume(pending) : api.undo(receipt, done => {
    kept?.();
    if (state.staleOwner !== owner || completionOwnerGeneration !== generation || done.record.state !== 'open') return;
    told = true; showCompletionNotice('Completion undone');
  })).finally(() => { undoInFlight.delete(key); undoShown.delete(key); }).then(result => {
    kept?.(result.reason === 'ACCOUNT_CHANGED' ? 'open' : result.outcome === 'REJECTED' ? 'refused' : '');
    if (state.staleOwner !== owner || completionOwnerGeneration !== generation) return;
    const entry = completionEntry(receipt.record.identity.itemId, receipt.record.identity.targetId), current = entry && completions().view(entry);
    const open = result.record?.state === 'open' && current?.state === 'unfinished' && current.record?.revision === result.record.revision;
    if (told && open) { render(); return; } // said already; the row can be used again
    if (result.outcome === 'REJECTED') showRefusal(targetId, itemId, entry?.item.task || 'A task', refusalText(result.reason || '', true), result.reason);
    else showCompletionNotice(result.outcome === 'UNKNOWN' ? 'Undo still checking' : open ? 'Completion undone' : 'Undo recorded · status refreshed', null, result.outcome === 'UNKNOWN');
  });
}
function handleCompletionAction(action, control) {
  const id = control.dataset.id, day = control.dataset.day;
  switch (action) {
    case 'complete-today': case 'retry-completion': { const entry = completionEntry(id, day); if (entry) void completeHistorical(entry, null); return true; }
    case 'reveal-stale-title': control.setAttribute('aria-expanded', String(control.getAttribute('aria-expanded') !== 'true')); return true;
    case 'completion-menu': openCompletionPopover(control); return true;
    case 'completion-date': openCompletionPopover(completionAnchor, true); return true;
    case 'completion-yesterday': completionPopover.querySelector('input').value = addCalendarDays(completionToday(), -1); return true;
    case 'close-completion-popover': closeCompletionPopover(true); return true;
    case 'view-all-stale': state.fromCard = !!control.closest('#household-yesterday'); openCompletionBacklog(); return true;
    case 'close-completion-backlog': closeCompletionBacklog(); (state.fromCard ? cardSection() : staleSection())?.querySelector('[data-pc-action="view-all-stale"]')?.focus(); return true;
    case 'carry-today': globalThis.DailyCommandCenter?.addUnfinishedToToday(control.dataset.carry); return true;
    case 'start-today': void startEarlierToday(id, day); return true;
    case 'more-backlog': completionLimit += 50; renderCompletionBacklog(); return true;
    case 'undo-completion': {
      const receipt = state.completionReceipt;
      if (!receipt) return true;
      state.completionReceipt = null;
      runCompletionUndo(receipt);
      render(); return true;
    }
    // O1: the same undo, reached from the durable Completed list instead of the expiring notice.
    case 'undo-completed': {
      const entry = completionEntry(id, day);
      const view = entry && completions()?.view(entry);
      const uid = globalThis.getTaskCompletionAppContext?.()?.uid;
      if (!entry || view?.state !== 'completed' || !view.record || !uid) {
        showCompletionNotice('Undo unavailable · refresh and retry'); return true;
      }
      runCompletionUndo({ uid, record: view.record });
      render(); return true;
    }
    case 'expand-completed': state.expanded.completed = true; state.completedLimit = PREVIEW_ROWS; render(); return true;
    case 'collapse-completed': state.expanded.completed = false; render(); return true;
    case 'more-completed': state.completedLimit += PREVIEW_ROWS; render(); return true;
    case 'close-lost': dropNotes(state.lostNotes || []); dropCompletionNotice(); // only what this message named
      render(); return true;
    case 'recover-completion': {
      const entry = id && completionEntry(id, day);
      const pending = entry ? completions().pending(entry) : completions().pendingAll().find(request => !completions().active(request)), owner = state.staleOwner, generation = completionOwnerGeneration;
      if (pending) void completions().resume(pending).then(result => { if (state.staleOwner === owner && completionOwnerGeneration === generation) showCompletionNotice(result.outcome === 'CONFIRMED' ? 'Completion status recovered' : 'Still checking · retry when connected', null, result.outcome !== 'CONFIRMED'); });
      return true;
    }
    case 'move-today': case 'move-edit': case 'reschedule': case 'dismiss': closeCompletionPopover(); return false;
    default: return false;
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', event => { if (completionPopover && !completionPopover.contains(event.target) && !event.target.closest('.pc-complete-more')) closeCompletionPopover(); });
  document.addEventListener('keydown', event => {
    if (!completionPopover) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeCompletionPopover(true); }
    if (['ArrowDown', 'ArrowUp'].includes(event.key) && completionPopover.getAttribute('role') === 'menu') {
      event.preventDefault(); const buttons = [...completionPopover.querySelectorAll('button')];
      const index = buttons.indexOf(document.activeElement), step = event.key === 'ArrowDown' ? 1 : -1;
      buttons[(index + step + buttons.length) % buttons.length].focus();
    }
  });
  document.addEventListener('scroll', positionCompletionPopover, true);
  // O2: retry a failed inspection after reconnect when the watch is still intact and the
  // candidate signature is unchanged. Cancelled permission listeners stay fail-closed until rebind.
  // Independent try blocks: a render fault must never swallow the re-inspection.
  globalThis.addEventListener?.('online', () => {
    try { void completions()?.refresh(); } catch { /* reported on the next action */ }
    try { render(); } catch { /* surface stays as it is */ }
  });
}

// ---- O1: durable Undo -------------------------------------------------------
// A completion is reversible only while its temporary notice is on screen unless the
// resolved task stays reachable. These read the SAME resolution records the notice uses
// (TaskCompletions.view) - no second source of truth, and no extra backend call.
const completionReceiptOf = record => record?.operations?.[record.completionOpId] || null;
// Keep the UI guard while dispatch begins; the sync layer also coalesces Undo and recovery.
const undoInFlight = new Set(), undoShown = new Set(); // shown: also noted, so the screen may say it before the server
function completedEntries(raw) {
  const api = completions(), items = raw?.items || [];
  if (!api) return [];
  const out = [];
  for (const entry of items) {
    let view = null;
    try { view = api.view(entry); } catch { view = null; }
    const receipt = view?.state === 'completed' ? completionReceiptOf(view.record) : null;
    if (receipt) out.push({ entry, record: view.record, receipt });
  }
  // Newest resolution first, by the server's own assertion instant.
  return out.sort((a, b) => (b.receipt.recordedAt || 0) - (a.receipt.recordedAt || 0));
}
function completedRowHtml({ entry, receipt, inCard = false, ticked = false }) {
  const { item, sourceDayId } = entry;
  const data = `data-id="${escape(item.id)}" data-day="${escape(sourceDayId)}"`;
  const busy = completions()?.busy(entry) || undoInFlight.has(tickKey(sourceDayId, item.id)), undone = undoShown.has(tickKey(sourceDayId, item.id));
  const checking = !busy && completions()?.view(entry)?.state !== 'completed'; // saved, and being checked again after a change
  let pending = null;
  try { pending = completions()?.pending(entry); } catch { /* receipt storage failure is surfaced on action */ }
  const when = receipt.date
    ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${receipt.date}T12:00:00Z`))
    : '';
  return `<div class="pc-row pc-completed-row${inCard && entry.kind === 'task' ? ' pc-row-plain' : ''}" data-pc-completed="${escape(item.id)}" data-pc-day="${escape(sourceDayId)}"${busy ? ' aria-busy="true"' : ''}>
    <span class="pc-completed-mark" aria-hidden="true">${undone ? '' : '✓'}</span>
    <div class="pc-complete-copy"><button type="button" class="pc-complete-title" data-pc-action="reveal-stale-title" ${data} aria-expanded="false"><span class="pc-complete-task">${escape(item.task)}</span>
    <span class="pc-complete-date">${undone ? 'Undone' : busy && !ticked ? 'Saving…' : !ticked && (checking && !pending || inCard && pending) ? 'Checking…' : `${inCard ? 'Done' : 'Completed'} ${escape(when)}${pending && !ticked ? ' · Still checking…' : ''}`}</span></button></div>
    <button type="button" class="pc-completed-undo" data-pc-action="undo-completed" ${data}${busy || (checking && !pending) ? ' disabled' : ''} aria-label="${pending && !busy ? 'Check status' : 'Undo completion'}: ${escape(item.task)}">${pending && !busy ? inCard ? 'Check' : 'Check status' : 'Undo'}</button>
  </div>`;
}
function completedHtml(raw) {
  const all = completedEntries(raw);
  if (!all.length) return '';
  if (!state.expanded.completed) {
    return `<section class="pc-block pc-completed-compact"><button type="button" class="pc-stale-trigger" data-pc-action="expand-completed" aria-expanded="false"><span>Completed · ${all.length}</span><span aria-hidden="true">›</span></button></section>`;
  }
  const shown = all.slice(0, state.completedLimit);
  const more = all.length > shown.length
    ? `<div class="pc-preview-footer"><span>Showing ${shown.length} of ${all.length}</span><button type="button" data-pc-action="more-completed">Show more</button></div>` : '';
  return `<section class="pc-block">
    <div class="pc-head"><h3>Completed</h3><span class="pc-muted">${taskCount(all.length)}</span><button type="button" class="btn sm ghost" data-pc-action="collapse-completed" aria-label="Collapse Completed">⌄</button></div>
    <p class="pc-muted">Resolved from earlier days. Undo restores the task; the original completion receipt is kept.</p>
    ${shown.map(completedRowHtml).join('')}
    ${more}
  </section>`;
}

/** TASK-116: "Not ticked on <weekday>", near the top of My Day. A shorter view of the SAME projection as Unfinished, with its
 *  rows, menu, completion and Undo: no second rule for what is unfinished, and none for which day was yesterday.
 *  A row that was open while the card stood here stays in its place once ticked, with Undo, so nothing moves under the finger. */
const yesterday = { day: null, seen: new Set(), checked: false };
function yesterdayHtml(stale, raw, feedback) {
  const layer = authority();
  let prior = null;
  try { const today = layer.current(); prior = today && layer.previous(today); } catch { /* the day is not known yet: no card */ }
  if (!prior) return '';
  if (yesterday.day !== prior.id) Object.assign(yesterday, { day: prior.id, seen: new Set(), checked: false });
  const all = raw.items.filter(entry => entry.sourceDayId === prior.id);
  const kept = entry => yesterday.seen.has(entry.item.id) && !!completions()?.settled?.(entry.target, entry.item);
  const open = new Set(stale.items.filter(entry => entry.sourceDayId === prior.id && !kept(entry)));
  const openIds = new Set([...open].map(entry => entry.item.id));
  // Before the first answer it is not known which of them were ticked earlier. If that was all of them, there is no card.
  if (!yesterday.checked && all.length && all.every(entry => completions()?.view(entry))) {
    yesterday.checked = true;
    if (!open.size) yesterday.seen.clear();
  }
  const carry = new Map((globalThis.DailyCommandCenter?.unfinishedFromYesterday() || { rows: [] }).rows?.map(row => [row.item.id, row.id]));
  const rows = all.map(entry => {
    const { item } = entry;
    // TASK-158: an Undo shows at the press too; if it is refused the ticked row comes back.
    const undoing = undoShown.has(tickKey(entry.sourceDayId, item.id));
    if (!openIds.has(item.id) && !undoing) return kept(entry) ? completedRowHtml({ entry, receipt: completions().settled(entry.target, item), inCard: true }) : '';
    yesterday.seen.add(item.id);
    const id = carry.get(item.id);
    return completionRowHtml(entry, { fact: entry.kind === 'task' ? '' : 'Top priority', start: true, undoing, // the heading already names the day
      button: id ? `<button type="button" class="btn sm ghost" data-pc-action="carry-today" data-id="${escape(item.id)}" data-day="${escape(entry.sourceDayId)}" data-carry="${escape(id)}" aria-label="Add to today: ${escape(item.task)}">Add to today</button>` : '' });
  }).join('');
  if (!rows && !feedback) return '';
  let day = 'the day before';
  try { day = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${prior.dateKey || prior.ref?.boundaryStartDate}T12:00:00Z`)); } catch { /* keep the plain words */ }
  const older = stale.items.filter(entry => entry.sourceDayId !== prior.id).length;
  return `<div class="pc-yesterday-head"><h2 id="household-yesterday-title">Not ticked on ${escape(day)}</h2><span class="pc-yesterday-count">${openIds.size ? `${openIds.size}<span class="sr-only"> ${openIds.size === 1 ? 'task' : 'tasks'} left</span>` : 'All ticked'}</span></div>
    ${openIds.size ? '<p class="household-note">Tick what you finished.</p>' : ''}${feedback}${rows}
    ${older ? `<button type="button" class="btn sm ghost pc-yesterday-older" data-pc-action="view-all-stale">${older} older unfinished ${older === 1 ? 'task' : 'tasks'} <span aria-hidden="true">›</span></button>` : ''}`;
}

/** TASK-116: on a day that is over the plan itself no longer changes, so the timeline shows no dead "Mark done" button.
 *  daily-command-center.js leaves a slot instead; it gets the Unfinished tick, or the reason why there is none. */
let lastRaw = null;
function fillLateTicks() {
  const slots = document.querySelectorAll('#timeline-details .command-late');
  if (!slots.length) return;
  wire(document.getElementById('timeline-details'));
  try { lastRaw ||= authority()?.rawStaleUnfinished(); } catch { /* the reason below is shown */ }
  for (const slot of slots) {
    const { id, day } = slot.dataset, entry = lastRaw?.items.find(found => found.item.id === id && found.sourceDayId === day);
    const task = entry && escape(entry.item.task), data = `data-id="${escape(id)}" data-day="${escape(day)}"`;
    const settled = entry && completions()?.settled?.(entry.target, entry.item), busy = entry && completions()?.busy(entry);
    let pending = null; try { pending = entry && completions()?.pending(entry); } catch { /* surfaced on action */ }
    const late = settled && !busy;
    paintRows(slot, slot.dataset.done ? '<span>This day is over, so a finished task stays finished.</span>'
      : busy ? `<span role="status">${completions()?.ticking?.(entry) ? 'Done.' : undoShown.has(tickKey(day, id)) ? 'Undone.' : 'Saving…'}</span>`
        : pending ? `<span>Still checking.</span><button type="button" class="btn sm" data-pc-action="retry-completion" ${data} aria-label="Check status: ${task}">Check status</button>`
          : late ? `<span>Ticked later, on ${escape(formatCalendarDate(settled.date))}.</span><button type="button" class="btn sm" data-pc-action="undo-completed" ${data} aria-label="Undo completion: ${task}">Undo</button>`
            : entry ? `<button type="button" class="btn sm" data-pc-action="complete-today" ${data} aria-label="Mark done: ${task}">Mark done</button><span>This day is over: the tick is saved with today’s date.</span>`
              : '<span>This day is over. This task was moved or closed, so there is nothing to tick.</span>', repository()?.ownerRoomId?.() || '');
    const label = slot.closest('.command-card')?.querySelector('.command-source');
    if (label) { label.dataset.text ||= label.textContent; const text = label.dataset.text + (late ? ' · Done later' : ''); if (label.textContent !== text) label.textContent = text; }
  }
}

function staleHtml(projection) {
  const layer = authority();
  const { items, unresolvable } = projection;
  const conflicts = layer.recoveryConflicts?.() || [];
  if (!items.length && !unresolvable.length && !conflicts.length) return '';
  const shown = items.slice(0, PREVIEW_ROWS);
  const rows = shown.map(completionRowHtml).join('');
  const more = items.length > PREVIEW_ROWS
    ? `<div class="pc-preview-footer"><span>Showing ${shown.length} of ${items.length}</span><button type="button" data-pc-action="view-all-stale">View all <span aria-hidden="true">›</span></button></div>` : '';
  // A day whose interval cannot be resolved is still SHOWN. "No planned information
  // becomes unreachable because it is old" has to hold even when a revision is gone.
  const stranded = unresolvable.length
    ? `<p class="pc-muted">${unresolvable.reduce((n, day) => n + day.items.length, 0)} task(s) belong to a personal day whose interval can’t be resolved right now. They are kept exactly as they are.</p>`
    : '';
  const conflictRows = conflicts.map(conflict => {
    const candidates = conflict.candidates.map(candidate => {
      const target = layer.targetById(candidate.dayId);
      const where = target ? dayWindowLabel(target) : candidate.dayId;
      const when = candidate.item.when ? ` · ${candidate.item.when}` : '';
      const actor = candidate.relocation?.updatedBy ? ` · ${candidate.relocation.updatedBy}` : '';
      return `<div class="pc-row" data-pc-recovery-candidate="${escape(candidate.dayId)}">
        <div class="pc-row-main"><div class="pc-row-title">${escape(candidate.item.task)}</div><div class="pc-row-meta">${escape(where + when + actor)}</div></div>
        <button type="button" class="btn sm" data-pc-action="resolve-recovery" data-id="${escape(conflict.sourceItemId)}" data-day="${escape(conflict.sourceDayId)}" data-candidate-day="${escape(candidate.dayId)}">Keep this version</button>
      </div>`;
    }).join('');
    return `<div class="pc-block" data-pc-recovery-conflict="${escape(conflict.sourceItemId)}"><div class="pc-head"><h3>Recovery conflict</h3></div><p class="pc-muted">Two devices edited this recovered task differently. Choose the version to keep; both candidates remain preserved in history.</p>${candidates}</div>`;
  }).join('');
  return `<section class="pc-block">
    <div class="pc-head"><h3>Unfinished</h3><span class="pc-muted">${taskCount(items.length)}</span><button type="button" class="btn sm ghost" data-pc-action="collapse-stale" aria-label="Collapse Unfinished">⌄</button></div>
    ${conflictRows}
    ${rows}
    ${more}
    ${stranded}
  </section>`;
}

function staleCompactHtml(projection) {
  const layer = authority();
  const count = projection.items.length + projection.unresolvable.reduce((sum, day) => sum + day.items.length, 0) + (layer.recoveryConflicts?.().length || 0);
  if (!count) return '';
  if (state.expanded.stale) return staleHtml(projection);
  return `<section class="pc-block pc-stale-compact"><button type="button" class="pc-stale-trigger" data-pc-action="expand-stale" aria-expanded="false"><span>Unfinished · ${count}</span><span aria-hidden="true">›</span></button></section>`;
}

/** The app's own item stamping (updatedAt + updatedBy), through the app context, so a
 *  recovered task is stamped exactly like every other plan mutation. */
function stamp(value) {
  const ctx = appContext();
  return ctx && typeof ctx.stampItem === 'function' ? ctx.stampItem(value) : { ...value, updatedAt: Date.now() };
}

/** The copy shown when a recovered PRIORITY had to land as an Other planned task. */
export const MOVED_AS_TASK_NOTICE = 'Moved to Other planned tasks because your Top 3 is already full.';

/** One section-level status line for the recovery actions. (Previously their errors
 *  went to state.formError, which only renders inside the commitment form, so they
 *  were invisible whenever the form was closed.) */
function setNotice(text, tone = 'info') {
  state.notice = text ? { text, tone } : null;
}

function noticeFor(result) {
  return result && result.demoted ? MOVED_AS_TASK_NOTICE : '';
}

/** Must beat the source revision: same-tick repeated actions, and an edit of what a device with a clock ahead has just sent. */
function stampStaleMutation(value) {
  const next = stamp(value);
  return { ...next, updatedAt: Math.max(next.updatedAt, (Number(value.updatedAt) || 0) + 1) };
}

function staleAction(action, itemId, dayId) {
  const layer = authority();
  if (!layer) return;
  const inCard = state.fromCard;
  if (inCard && completionDialog?.open && action !== 'dismiss') closeCompletionBacklog(); // what follows is on the page behind it
  if (action === 'move-edit' && keepUnsaved()) return; // before the task is moved
  const sourceTarget = layer.targetById(dayId);
  if (!sourceTarget) { setNotice('That day cannot be resolved right now.', 'error'); render(); return; }
  try {
    if (!layer.staleUnfinished().items.some(entry => entry.item.id === itemId && entry.sourceDayId === dayId)) {
      throw new Error('This task has changed or is no longer unfinished. Check the refreshed list.');
    }
    if (action === 'dismiss') {
      layer.dismissStaleItem({ sourceTarget, itemId, stamp: stampStaleMutation });
      const dismissed = layer.rawItems(sourceTarget).find(item => item.id === itemId);
      state.staleUndo = state.staleOwner && dismissed?.dismissedAt
        ? { owner: state.staleOwner, dayId, itemId, task: dismissed.task, snapshot: JSON.parse(JSON.stringify(dismissed)) } : null;
      state.staleStatus = 'Removed from the active backlog. Original plan and history kept.';
      setNotice('');
    } else if (action === 'reschedule') {
      // Reschedule means "choose a day": open the browser and let the owner pick,
      // rather than guessing a destination for them.
      state.browseOpen = true;
      state.detail = 'browse';
      state.pendingMove = { itemId, dayId };
      setNotice(inCard ? 'Choose a day for this task: press Prepare beside it.' : '');
      render();
      if (inCard) globalThis.HouseholdMyDay?.openTools(SECTION_ID);
      return;
    } else {
      const destination = layer.current();
      const result = layer.moveStaleItem({ sourceTarget, itemId, destination, stamp });
      setNotice(noticeFor(result));
      if (action === 'move-edit') state.itemForm = { type: 'task', dayId: destination.id, anchorDayId: destination.id, itemId: result.item.id, dateTouched: false, ...(inCard ? { host: 'today' } : {}) };
    }
  } catch (err) {
    setNotice(moveRefusalText(err), 'error');
  }
  // The section's own status line is inside the closed tools: say it where the owner is.
  if (inCard && state.notice) { globalThis.showToast?.(state.notice.text); setNotice(''); }
  globalThis.refreshAuthoritativePlanSurfaces?.();
  render();
  if (inCard && action === 'move-edit' && state.itemForm?.host === 'today') showAddForm();
}

/** TASK-156: ▶ on a task of the day before. It moves the task to today (the same move as in the menu) and starts it like ▶ on a row of today.
 *  Today's plan has a task of that name already: that one starts, and nothing is moved. Names are the same when only capitals and spaces differ. */
/** A task that was moved once, or came from Brain Dump, has an id that the move does not take a second time (plan-authority.js). Older than TASK-156. */
const moveRefusalText = error => (error.message === 'A valid source item id is required.' ? 'The app cannot move this task yet. Add it as a new task for today, then start that one.' : error.message);
const sameName = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
let startingEarlier = false;
async function startEarlierToday(itemId, dayId) {
  if (startingEarlier) return;
  startingEarlier = true;
  holdSecondTap(); // the row goes, and the next one comes under the finger
  const layer = authority(), starter = globalThis.DailyCommandCenter, account = globalThis.accountLocalKey('command-center');
  const mine = () => globalThis.accountLocalKey('command-center') === account, say = (text, undo) => { if (mine()) globalThis.showToast?.(text, undo); }; // never one account's task in the other's screen
  try {
    const today = layer?.current(), entry = today && layer.previous(today)?.id === dayId // a page left open over midnight still shows the day before that
      && layer.staleUnfinished().items.find(found => found.item.id === itemId && found.sourceDayId === dayId);
    if (!entry || !starter) throw new Error('This task has changed or is no longer unfinished. Check the refreshed list.');
    // Asked before the move: what cannot start is not moved either.
    const refusal = starter.startRefusal(); if (refusal) throw new Error(refusal);
    const copies = layer.items(today).filter(item => sameName(item.task) === sameName(entry.item.task)), copy = copies.find(item => !item.done) || copies[0];
    if (copy?.done) throw new Error(`“${copy.task}” is already done today. Nothing was moved or started.`);
    let item = copy, undo = null, unlinked = false;
    if (!copy) {
      let result;
      try { result = layer.moveStaleItem({ sourceTarget: layer.targetById(dayId), itemId, destination: today, stamp }); }
      catch (error) { throw new Error(`Not moved and not started. ${error instanceof DOMException ? 'This device could not save it. Please try again.' : moveRefusalText(error)}`); }
      if (!result.moved) throw new Error('This task was moved already. Look for it in today’s tasks.');
      item = result.item;
      const moved = layer.rawItems(today).find(found => found.id === item.id) || item; // what Undo compares with: as it was moved, before anyone could edit it
      undo = () => undoEarlierMove(today.id, moved, account);
      // The checklist of an SOP goes by the id of the plan item, and the moved one has its own (DECISIONS #64).
      const sop = globalThis.SopUI?.linkedSop?.(itemId) || item.activity === 'sop' && item.sopId;
      if (sop) try { unlinked = globalThis.SopUI.link(item.id, sop) === false; } catch { unlinked = true; }
      globalThis.refreshAuthoritativePlanSurfaces?.(); render();
    }
    // Another device can be first: kept and sent is not yet started.
    const learning = !!globalThis.LearningUI?.startLabel(item), started = await starter.startTask(today.id, item.id, account, learning) && mine()
      && !globalThis.getActiveTimerOwnerSnapshot?.() && (learning || globalThis.shownTimer().planItemId === item.id);
    if (undo) say(`${started ? 'Moved to today and started' : 'Moved to today, but not started'}: ${item.task}${unlinked ? '. Its checklist could not be linked: open “SOPs” to link it again.' : ''}`, undo);
    else if (started) say(`Started today’s “${item.task}”.`);
  } catch (error) { say(error.message); if (mine()) { globalThis.refreshAuthoritativePlanSurfaces?.(); render(); } }
  finally { startingEarlier = false; }
}
/** Takes today's copy out again; the task is back on its own day, where it never left. A timer that runs keeps running, and time already logged stays. */
function undoEarlierMove(dayId, moved, account) {
  const layer = authority();
  try {
    const target = layer?.targetById(dayId), stored = target && layer.rawItems(target).find(item => item.id === moved.id);
    if (account !== globalThis.accountLocalKey('command-center')) return; // its message went with the account
    if (!stored || stored.deleted || stored.done || !sameOnWire(stored, moved)) throw new Error('The task has changed since. Nothing was undone.');
    const runs = globalThis.LearningUI?.focusRuns(moved.id) || globalThis.shownTimer().running && globalThis.shownTimer().planItemId === moved.id;
    // A lesson finds its page by this task: without it the lesson would go on without its page.
    if (runs && globalThis.LearningUI?.startLabel(stored)) { globalThis.showToast?.('This lesson is running. Stop it first, then undo the move.', () => undoEarlierMove(dayId, moved, account)); return; }
    try { layer.saveItems(target, layer.rawItems(target).map(item => (item.id === moved.id ? stampStaleMutation({ ...item, deleted: true }) : item))); }
    catch (error) {
      if (!(error instanceof DOMException)) throw error;
      globalThis.showToast?.('Not undone. This device could not save it. Please try again.', () => undoEarlierMove(dayId, moved, account)); return;
    }
    globalThis.showToast?.(`Move undone.${runs ? ' The timer keeps running: press Stop to end it.' : ''}`);
  } catch (error) { globalThis.showToast?.(error.message); }
  globalThis.refreshAuthoritativePlanSurfaces?.(); render();
}

/** A form that opens moves the page, so the second tap of a double tap would press whatever came under the finger. */
let lastPress = null, opener = null; // opener: the press that opened the form, and when
function ignoreSecondTap(event) {
  const same = event.detail && opener && Math.hypot(event.clientX - opener.x, event.clientY - opener.y) < 24;
  if (same && event.timeStamp - opener.at < 350) { event.preventDefault(); event.stopImmediatePropagation(); return; }
  if (event.type !== 'click') return;
  opener = null; // something else was pressed in between
  lastPress = event.detail ? { x: event.clientX, y: event.clientY } : null;
}
function holdSecondTap() { opener = lastPress && globalThis.event?.type === 'click' ? { ...lastPress, at: performance.now() } : null; }
/** Brings the form in the My priorities card into view, whole, with the keyboard in its first field. */
const showAddForm = () => showForm(addHost());
function showForm(host) {
  opener = lastPress && globalThis.event?.type === 'click' ? { ...lastPress, at: performance.now() } : null;
  const form = host?.querySelector('form');
  form?.querySelector('input')?.focus({ preventScroll: true });
  form?.scrollIntoView({ block: host === rowHost() ? 'nearest' : 'start', behavior: 'instant' });
}
/** A form with something typed or chosen in it is not replaced by another one: it comes into view and says so. */
function unsaved() {
  const form = state.itemForm && (document.getElementById('pc-task-form') || document.getElementById('pc-commitment-form'));
  const { type, itemId, dayId, anchorDayId, followsToday, dayPressed } = state.itemForm || {}, stored = form && dayPressed && type === 'task' ? taskFormValue() : {};
  const otherDay = type === 'task' && (itemId ? anchorDayId !== dayId || (stored.item && form.elements.date.value !== savedDate(stored.sourceTarget, stored.item)) : followsToday === false); // Today or Tomorrow was pressed
  return form && (otherDay || [...form.elements].some(field => (field.type === 'hidden' ? field.value && field.value !== 'task'
    : field.name && !OFFERED.includes(field.name) && field.value !== shownFirst(field)))) ? form : null;
}
function keepUnsaved() {
  const form = unsaved();
  if (!form) return false;
  if (!openHost()) globalThis.HouseholdMyDay?.openTools(SECTION_ID);
  for (let fold = form.closest('details'); fold; fold = fold.parentElement.closest('details')) fold.open = true;
  form.elements.title.focus({ preventScroll: true }); form.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  globalThis.showToast?.('Save or cancel this one first.');
  return true;
}
function closeForm() {
  const closed = state.itemForm;
  state.itemForm = null; state.formOpen = false; state.formError = ''; state.formPending = null; render(); leaveForm(closed);
}
/** The keyboard goes back to where the form was opened. */
function leaveForm(form) {
  if (form?.host === 'today' || (form?.host === 'row' && !globalThis.HouseholdMyDay?.focusTask(form.itemId))) focusAddButton();
}
/** Escape closes a form while nothing is typed or chosen in it; typed text is not thrown away by one key. */
function closeUnchanged(event) {
  if (event.key !== 'Escape' || event.isComposing || !state.itemForm || unsaved()) return;
  event.preventDefault(); event.stopPropagation(); closeForm();
}
function focusAddButton() {
  const button = document.getElementById('household-add-button');
  button?.focus({ preventScroll: true });
  button?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

function undoStaleDismissal() {
  const receipt = state.staleUndo;
  state.staleUndo = null; // one-shot, including duplicate clicks and refused attempts
  if (!receipt || receipt.owner !== repository()?.ownerRoomId?.()) return;
  const layer = authority();
  try {
    const sourceTarget = layer.targetById(receipt.dayId);
    const current = sourceTarget && layer.rawItems(sourceTarget).find(item => item.id === receipt.itemId);
    if (!current || !sameOnWire(current, receipt.snapshot) || current.done || current.deleted
      || layer.staleMoveDestination(receipt.itemId, receipt.dayId)) {
      throw new Error('This task changed since dismissal. Undo was not applied.');
    }
    layer.undismissStaleItem({ sourceTarget, itemId: receipt.itemId, stamp: stampStaleMutation });
    state.staleStatus = 'Task restored to Unfinished.';
  } catch (err) {
    state.staleStatus = err.message;
  }
  globalThis.refreshAuthoritativePlanSurfaces?.();
  render();
}

function resolveRecoveryConflict(control) {
  const layer = authority();
  if (!layer) return;
  try {
    const result = layer.resolveRecoveryConflict({
      sourceItemId: control.dataset.id,
      sourceDayId: control.dataset.day,
      candidateDayId: control.dataset.candidateDay,
      stamp,
    });
    setNotice(result.resolved ? 'Recovery conflict resolved.' : 'That version is already the retained one.');
  } catch (err) {
    setNotice(err.message, 'error');
  }
  globalThis.refreshAuthoritativePlanSurfaces?.();
  render();
}

/** Completes a pending "Reschedule…" once the owner picks a day in the browser. */
function completePendingMove(dayId) {
  const layer = authority();
  const pending = state.pendingMove;
  if (!layer || !pending) return false;
  const sourceTarget = layer.targetById(pending.dayId);
  const destination = layer.targetById(dayId);
  if (!sourceTarget || !destination) { setNotice('That day cannot be resolved right now.', 'error'); render(); return true; }
  try {
    const result = layer.rescheduleStaleItem({ sourceTarget, itemId: pending.itemId, destination, stamp });
    setNotice(noticeFor(result));
    state.pendingMove = null;
  } catch (err) {
    setNotice(err.message, 'error');
  }
  globalThis.refreshAuthoritativePlanSurfaces?.();
  render();
  return true;
}

// ── render / events ─────────────────────────────────────────────────────────

export function render() {
  const root = section();
  if (!root) return;
  const recovery = staleSection();
  const layer = authority();
  if (!layer) { root.hidden = true; root.innerHTML = ''; return; }
  const owner = repository()?.ownerRoomId?.() || null;
  if (owner !== state.staleOwner) {
    completionOwnerGeneration++;
    // What one account typed is never kept for another. (No owner yet = the same person's page is still signing in.)
    if (state.staleOwner) { state.itemForm = null; state.formOpen = false; state.formError = ''; state.formPending = null; }
    yesterday.day = null; state.fromCard = false; globalThis.dropUndoToast?.();
    state.staleOwner = owner;
    state.staleUndo = null;
    state.staleStatus = '';
    state.staleOffset = 0;
    closeCompletionPopover(); closeCompletionBacklog(); clearTimeout(completionNoticeTimer);
    state.completionNotice = null; state.completionReceipt = null; state.completionReason = ''; state.lostNotes = []; refusals = [];
    state.expanded.stale = false;
    state.expanded.completed = false;
    state.completedLimit = PREVIEW_ROWS;
    state.pendingMove = null;
    if (owner) void tellLostTicks(owner);
  }
  const nowMs = Date.now();
  // Read once and shared by every part below (TASK-115: no repeated full reads in one redraw).
  const raw = lastRaw = layer.rawStaleUnfinished?.(nowMs) || layer.staleUnfinished(nowMs);
  globalThis.TaskCompletions?.ensure(raw.items);
  const stale = layer.staleUnfinished(nowMs);
  const host = openHost();
  followToday();
  let html = '', editor = '';
  try {
    const notice = state.notice
      ? `<p class="pc-notice${state.notice.tone === 'error' ? ' pc-error' : ''}" role="status">${escape(state.notice.text)}</p>`
      : '';
    editor = state.itemForm
      ? (state.itemForm.type === 'commitment' ? commitmentFormHtml() : taskFormHtml())
      : '';
    const detail = state.detail === 'browse' ? browseHtml(nowMs)
      : state.detail === 'commitments' ? upcomingHtml(nowMs) : '';
    html = notice
      + '<div class="pc-command-row"><button type="button" class="btn primary" data-pc-action="open-item-form">＋ Add</button></div>'
      + (host ? '' : editor) + detail;
  } catch (err) {
    html = `<section class="pc-block"><p class="pc-muted" role="alert">Planning surfaces are unavailable right now. (${escape(err.message)})</p></section>`;
  }
  root.hidden = false;
  paint(root, html);
  if (addHost()) {
    paint(wire(addHost()), host === addHost() ? editor : '');
    addHost().onkeydown = closeUnchanged;
    const button = document.getElementById('household-add-button');
    if (button) button.hidden = host === addHost();
  }
  if (rowHost()) { paint(wire(rowHost()), host === rowHost() ? editor : ''); rowHost().onkeydown = closeUnchanged; }
  const feedback = state.staleStatus ? `<div class="pc-notice pc-stale-feedback" role="status"><span>${escape(state.staleStatus)}</span>
      ${state.staleUndo ? `<span class="pc-stale-full-title">${escape(state.staleUndo.task)}</span><button type="button" class="btn sm ghost" data-pc-action="undo-dismiss">Undo</button>` : ''}
      <button type="button" class="pc-icon" data-pc-action="close-stale-status" aria-label="Dismiss unfinished notice">Close</button></div>` : '';
  if (recovery) {
    const recoveryHtml = (state.fromCard ? '' : feedback) + staleCompactHtml(stale) + completedHtml(raw);
    recovery.hidden = !recoveryHtml;
    paintRows(recovery, recoveryHtml, owner || '');
  }
  const card = wire(cardSection());
  if (card) {
    const cardHtml = yesterdayHtml(stale, raw, state.fromCard ? feedback : '');
    card.hidden = !cardHtml;
    paintRows(card, cardHtml, owner || '');
  }
  const message = wire(noticeHost());
  // While the full list is open its message stands inside it: a dialog covers the page.
  if (message) {
    const messageHtml = completionNoticeHtml();
    if (completionDialog?.open) { completionDialog.querySelector('.pc-completion-toast')?.remove(); painted.delete(message); }
    paintRows(message, messageHtml, owner || '');
  }
  renderCompletionBacklog();
  positionCompletionPopover();
  fillLateTicks();
}

function onClick(event) {
  const control = event.target.closest('[data-pc-action]');
  if (!control) return;
  const action = control.dataset.pcAction;
  const id = control.dataset.id;
  event.preventDefault();
  const owned = control.closest('[data-pc-owner]');
  if (owned && owned.dataset.pcOwner !== (repository()?.ownerRoomId?.() || '')) {
    render();
    return;
  }
  if (handleCompletionAction(action, control)) return;
  switch (action) {
    case 'open-item-form': {
      if (keepUnsaved()) break;
      const current = authority()?.current();
      state.itemForm = { type: 'task', anchorDayId: current?.id, followsToday: true, dateTouched: false };
      state.formOpen = false; state.formError = ''; render(); break;
    }
    case 'add-commitment': if (keepUnsaved()) break; state.itemForm = { type: 'commitment', ...(state.itemForm?.host ? { host: state.itemForm.host } : {}) }; state.formOpen = true; state.formError = ''; state.formPending = null; render(); break;
    case 'close-item-form': case 'close-form': closeForm(); break;
    case 'open-form': if (keepUnsaved()) break; state.itemForm = { type: 'commitment' }; state.formOpen = true; state.formError = ''; state.formPending = null; render(); break;
    case 'edit-commitment': if (keepUnsaved()) break; state.itemForm = { type: 'commitment' }; state.formOpen = id; state.formError = ''; state.formPending = null; render(); break;
    case 'delete-commitment': deleteCommitment(id); break;
    case 'dst-earlier': resolveAmbiguous('earlier'); break;
    case 'dst-later': resolveAmbiguous('later'); break;
    case 'expand-upcoming': state.expanded.upcoming = true; render(); break;
    case 'collapse-upcoming': state.expanded.upcoming = false; render(); break;
    case 'expand-stale': state.expanded.stale = true; state.staleOffset = 0; render(); break;
    case 'collapse-stale': state.expanded.stale = false; render(); break;
    case 'stale-next': state.staleOffset += PREVIEW_ROWS; render(); break;
    case 'stale-previous': state.staleOffset = Math.max(0, state.staleOffset - PREVIEW_ROWS); render(); break;
    case 'undo-dismiss': undoStaleDismissal(); break;
    case 'close-stale-status': state.staleUndo = null; state.staleStatus = ''; render(); break;
    case 'set-date': {
      const input = document.querySelector('#pc-task-form [name="date"]');
      if (input) input.value = control.dataset.date;
      if (state.itemForm?.type === 'task') {
        state.itemForm.anchorDayId = control.dataset.day;
        state.itemForm.followsToday = control.dataset.day === authority()?.current()?.id;
        state.itemForm.dateTouched = false; state.itemForm.dayPressed = true;
        if (input?.form.elements.time.value) followTime(input.form); // in a My Day that does not start at midnight the time decides the date
      }
      break;
    }
    case 'open-browse': state.detail = 'browse'; render(); break;
    case 'close-browse': state.detail = null; state.browseOpen = false; state.pendingMove = null; render(); break;
    case 'browse-forward': state.browseFrom += BROWSE_DAYS; render(); break;
    case 'browse-back': state.browseFrom = Math.max(0, state.browseFrom - BROWSE_DAYS); render(); break;
    case 'prepare-day':
      // A pending "Reschedule…" claims the click first: the owner is choosing a
      // destination, not opening a preparation workflow.
      if (!completePendingMove(id)) prepareDay(id);
      break;
    case 'move-today': case 'move-edit': case 'reschedule': case 'dismiss':
      staleAction(action, id, control.dataset.day);
      break;
    case 'resolve-recovery': resolveRecoveryConflict(control); break;
    default: break;
  }
}

function onSubmit(event) {
  const taskForm = event.target.closest('#pc-task-form');
  if (taskForm) {
    event.preventDefault();
    submitTaskForm(taskForm);
    render();
    const open = document.getElementById('pc-task-form'); // still open = refused: the typed text is kept, and the reason is shown
    if (open && !state.itemForm?.dateTouched) followTime(open);
    open?.querySelector('.pc-error')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    return;
  }
  const form = event.target.closest('#pc-commitment-form');
  if (!form) return;
  event.preventDefault();
  submitCommitmentForm(form);
  render();
}

function onInput(event) {
  const input = event.target;
  if (!state.itemForm || state.itemForm.type !== 'task' || !input.closest?.('#pc-task-form')) return;
  if (input.name === 'date') {
    state.itemForm.dateTouched = true;
    return;
  }
  if (input.name !== 'time' || state.itemForm.dateTouched) return;
  followTime(input.form, true);
}

/** An untouched date shows the calendar date that the typed Start falls on inside the chosen My Day. `typed`: Start was emptied just now, so End goes too. */
function followTime(form, typed = false) {
  const input = form.elements.time, dateInput = form.elements.date;
  if (!input || !dateInput) return;
  const editing = taskFormValue();
  if (!input.value) {
    const endInput = form.elements.endTime;
    if (endInput && typed) endInput.value = '';
    dateInput.value = taskDateHint(editing.anchorTarget);
    return;
  }
  if (editing.ownDay && editing.anchorTarget.store === 'calendar' && editing.item.whenDayOffset === 1) {
    dateInput.value = addCalendarDays(editing.anchorTarget.dateKey, 1);
    return;
  }
  const resolved = authority()?.civilDateForTimeInTarget(editing.anchorTarget, input.value);
  if (resolved?.ok) dateInput.value = resolved.dateKey;
}

/** Called after any inbound remote commitment merge, and by index.html's own
 *  plan-surface refresh, so these lists never drift from stored truth. */
export function refreshPlanningContinuityIfMounted() {
  if (!section()) return;
  render();
}

if (typeof window !== 'undefined') {
  window.PlanningContinuityUI = {
    render,
    refresh: refreshPlanningContinuityIfMounted,
    commitmentsForTarget: target => commitmentsForTarget(allCommitments(), target),
    editTask(dayId, itemId) {
      if (keepUnsaved()) return;
      state.itemForm = { type: 'task', dayId, anchorDayId: dayId, itemId, dateTouched: false };
      state.formOpen = false;
      state.formError = '';
      render();
      section()?.scrollIntoView({ block: 'start', behavior: 'instant' });
    },
    editCommitment(id) {
      if (keepUnsaved()) return;
      state.itemForm = { type: 'commitment' };
      state.formOpen = id;
      state.formError = '';
      render();
      section()?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
    /** TASK-116: the same form, opened in the My priorities card instead of inside the closed tools. */
    addForToday() {
      if (keepUnsaved()) return;
      state.itemForm = { type: 'task', host: 'today', anchorDayId: authority()?.current()?.id, followsToday: true, dateTouched: false };
      state.formOpen = false; state.formError = ''; state.formPending = null;
      render(); showAddForm();
    },
    /** TASK-150: the edit form at the task's own row in My Day. A second press closes it while nothing is changed. */
    editInRow(dayId, itemId) {
      if (keepUnsaved()) return;
      if (state.itemForm?.host === 'row' && state.itemForm.itemId === itemId) { closeForm(); return; }
      state.itemForm = { type: 'task', host: 'row', dayId, anchorDayId: dayId, itemId, dateTouched: false };
      state.formOpen = false; state.formError = ''; state.formPending = null;
      render(); globalThis.HouseholdMyDay?.refresh(); showForm(rowHost());
    },
    /** My Day is on the screen again: an open form offers what was added meanwhile (a Learning Plan), and is in view. */
    refreshForm() {
      if (!state.itemForm) return;
      render(); if (openHost()) openHost().querySelector('form')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    },
    /** The task whose row holds the form now, or null. */
    editedInRow: () => (state.itemForm?.host === 'row' ? state.itemForm.itemId : null),
    /** The open form itself, to tell it later from another one; null when none is open. */
    openForm: () => state.itemForm || null,
    fillLateTicks,
    openDetails(detail) { state.detail = detail; render(); section()?.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
  };
  window.refreshCommitmentSurfaces = refreshPlanningContinuityIfMounted;
  window.openPlanningDetails = detail => window.PlanningContinuityUI.openDetails(detail);
  const root = section();
  wire(root);
  wire(staleSection());
  for (const type of ['mousedown', 'click']) document.addEventListener(type, ignoreSecondTap, true);
  // Back, reload or closing the tab: the browser asks first while something typed is not saved.
  window.addEventListener('beforeunload', event => { if (unsaved()) { event.preventDefault(); event.returnValue = true; } });
  render();
  globalThis.refreshMyDayTimeline?.();
}

// Exported for tests that exercise the pure label/selection helpers without a DOM.
export const __internals = { dayWindowLabel, commitmentLabel, describeRefusal, activeCommitments };
