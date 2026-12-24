// brain-dump-ui.js
//
// Browser capture/triage/promotion UI for Brain Dump + Eisenhower V1. Mounted into
// the "Brain Dump" nav view (index.html's `#bd-root`, wired by showView('braindump')).
//
// Capture first, triage later: the add form collects text ONLY (no time, date,
// duration, category, priority or Eisenhower answers) — see brain-dump-model.js's
// file banner for why. Sorting is one tap on one of four groups (TASK-108); each
// group is one pair of the model's two answers (important, urgent). Promotion always
// goes through Plan Authority (brain-dump-promotion.js), never around it.
//
// The view is built once and then patched row by row (DECISIONS #75): a sync event
// redraws at any moment, so it must never replace a field someone is typing in.
//
// Side-effect import: guarantees window.PlanAuthority exists before this module's
// own top-level code runs, independent of <script> tag order — the same reasoning
// planning-continuity-ui.js already documents for its own import of this file.
import './plan-authority.js';
import { createBrainDumpRepository } from './brain-dump-repository.js';
import { untriagedCaptures, triagedCaptures, disposedCaptures, quadrantOf, normalizeCapture } from './brain-dump-model.js';
import { promoteCaptureToPlan, settleOutstandingClaim, promotionDestination } from './brain-dump-promotion.js';
import { localPlanDate } from './plan-tomorrow-model.js';

function repository() {
  return window.BrainDumpRepository || (window.BrainDumpRepository = createBrainDumpRepository());
}

function deviceId() {
  return globalThis.syncedDeviceId || 'unknown-device';
}

function notify(msg) {
  // The app's toast is visual only; this line says the same to a screen reader.
  const live = document.getElementById('bd-live');
  if (live) live.textContent = msg;
  if (typeof window.showToast === 'function') window.showToast(msg);
}

function resolveAccountingTimezone() {
  const hint = (window.settings && window.settings.timezone) ||
    (globalThis.localStorage && globalThis.localStorage.getItem('ta3-tz')) || '';
  if (hint) {
    try { new Intl.DateTimeFormat('en-US', { timeZone: hint }); return hint; } catch { /* fall through */ }
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Etc/UTC';
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// The four groups, in the order they are shown. `key` is the model's quadrantOf()
// value; `important`/`urgent` are the answers one tap stores. The My Day tray uses
// the same names.
const GROUPS = [
  { key: 'do-first', name: 'Do first', hint: 'Important and urgent', important: true, urgent: true, main: 'today' },
  { key: 'schedule', name: 'Plan it', hint: 'Important, can wait', important: true, urgent: false, main: 'schedule' },
  { key: 'delegate-candidate', name: 'Hand off', hint: 'Urgent, not important', important: false, urgent: true, main: 'handoff' },
  { key: 'archive-candidate', name: 'Maybe later', hint: 'Neither', important: false, urgent: false, main: 'archive' },
];
const groupOf = key => GROUPS.find(group => group.key === key) || null;

// View state, in memory only (per browser tab).
// The new item whose four choices are showing. Kept on the same item while it is
// still new, so a sync update never swaps the item under someone's finger.
let openNewId = null;
// The one open panel: { id, kind }, kind = 'more' | 'schedule' | 'handoff'.
let openPanel = null;
let handledOpen = false;
// Sections the owner expanded past the first LIST_ROWS rows.
const expandedSections = new Set();
const LIST_ROWS = 10;
const HANDLED_ROWS = 20;
const panelOpen = (id, kind) => openPanel?.id === id && openPanel.kind === kind;

// FIX FIRST round 3. A capture id lands here while a promotion attempt's
// outcome is genuinely UNKNOWN (claimPromotionRemote returned 'pending') —
// never while it merely failed. While present: the triaged row shows a neutral
// "Still confirming…" state instead of Do Today/Schedule/Archive/Delegate, so
// the owner cannot launch a second, INCOMPATIBLE promotion attempt from the
// same local UI state before the first's authority is known (see
// brain-dump-sync.js's file banner). Cleared the instant fresh authoritative
// info arrives for that id (success, a different terminal state, or a
// definitive failure) — never by a timer, never by guessing.
const pendingPromotionIds = new Set();
// A foreground request can still be awaiting its result when a synchronous
// listener clears UNKNOWN state. Keep that shorter lifetime separately.
const inFlightPromotionIds = new Set();
const promotionPending = id => pendingPromotionIds.has(id) || inFlightPromotionIds.has(id);

// In-flight guard so a burst of remote-change notifications for the same
// capture (the claim's own late settlement AND the whole-subtree listener
// AND a reconnect replay can all fire close together) never runs
// reconcilePromotionClaim more than once concurrently for one id. Persisted
// truth stays the claim itself — this is purely a local dedupe, never
// authoritative.
const reconciling = new Set();

// ── The view's parts ────────────────────────────────────────────────────────
// Every text that came from a capture goes through escapeHtml, in accessible names
// and attributes too. Ids are [A-Za-z0-9_-] (validBrainDumpId), safe in onclick.

/** An accessible name says which item a button is for, but not all 1,000 characters. */
function shortText(text) {
  const chars = [...String(text)];
  return escapeHtml(chars.length > 60 ? `${chars.slice(0, 60).join('')}…` : chars.join(''));
}

const CHEVRON = '<svg class="bd-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';

function shellHtml() {
  const section = (key, name) => `
    <section class="bd-section" data-bd-section="${key}" aria-labelledby="bd-h-${key}" hidden>
      <h3 class="bd-heading" id="bd-h-${key}" tabindex="-1"><span class="bd-dot" aria-hidden="true"></span>${name} <span class="bd-count"></span></h3>
      <ul class="bd-card" role="list"></ul>
      <button type="button" class="bd-btn bd-quiet bd-show-all" hidden onclick="window.BrainDumpUI.showAll('${key}')"></button>
    </section>`;
  return `
    <header class="bd-head">
      <h2 class="bd-title" id="bd-title" tabindex="-1">Brain Dump</h2>
      <p class="bd-sub">Write it down now. Sort it later.</p>
    </header>
    <form id="bd-capture-form" class="bd-capture">
      <label class="bd-sr" for="bd-capture-text">Write down a thought</label>
      <input type="text" id="bd-capture-text" placeholder="What's on your mind?" maxlength="1000" autocomplete="off" enterkeyhint="done" />
      <button type="submit" class="bd-btn bd-primary">Add</button>
    </form>
    <p class="bd-offline" data-bd-offline hidden>You're offline. New thoughts are saved on this device. Adding to your plan needs a connection.</p>
    <p class="bd-sr" id="bd-live" role="status"></p>
    <div class="bd-empty" data-bd-empty hidden></div>
    ${section('new', 'New')}
    ${GROUPS.map(group => section(group.key, group.name)).join('')}
    <section class="bd-section bd-handled" data-bd-section="handled" aria-labelledby="bd-h-handled" hidden>
      <h3 class="bd-handled-head" tabindex="-1"><button type="button" id="bd-h-handled" aria-expanded="false" aria-controls="bd-handled-list" onclick="window.BrainDumpUI.toggleHandled()"><span>Handled <span class="bd-count"></span></span>${CHEVRON}</button></h3>
      <ul class="bd-card" id="bd-handled-list" role="list" hidden></ul>
      <p class="bd-list-note" hidden></p>
    </section>`;
}

/** `act` names the button within its row, so focus can return to it after a redraw. */
function buttonHtml({ act, call, label, name = '', cls = '', attrs = '' }) {
  return `<button type="button" class="bd-btn ${cls}" data-bd-act="${act}" ${name ? `aria-label="${name}"` : ''} ${attrs} onclick="window.BrainDumpUI.${call}">${label}</button>`;
}

// Past this many characters an open row gives the text the full width, with its
// buttons under it instead of beside it.
const LONG_TEXT = 140;
const rowClass = (item, open) => `bd-row${open ? ' bd-row-open' : ''}${item.text.length > LONG_TEXT ? ' bd-row-long' : ''}`;

const textHtml = item => `<p class="bd-text" id="bd-text-${item.id}">${escapeHtml(item.text)}</p>`;

/** The actions a sorted item offers, by kind. `withPlan` is false while a promotion's
 *  outcome is unknown: never launch a SECOND, possibly-incompatible promotion before
 *  the first's authority is known. Archive/Give to someone stay available on purpose: the
 *  authoritative remote ordering (never which local toast appeared first) is what
 *  decides that race, and a user is allowed to try (see brain-dump-sync.js's file
 *  banner, "Archive wins before the late transaction runs").
 *  The hand-off ACTION is called "Give to someone": "Hand off" is the group's name, and
 *  under More the two stand next to each other. */
function actionHtml(kind, item, cls = '') {
  const name = label => `${label}: ${shortText(item.text)}`;
  if (kind === 'today') return buttonHtml({ act: 'today', call: `doToday('${item.id}')`, label: 'Do today', name: name('Do today'), cls });
  if (kind === 'schedule') return buttonHtml({ act: 'schedule', call: `toggleSchedule('${item.id}')`, label: 'Pick a day', name: name('Pick a day'), cls, attrs: `aria-expanded="${panelOpen(item.id, 'schedule')}"` });
  if (kind === 'handoff') return buttonHtml({ act: 'handoff', call: `toggleHandoff('${item.id}')`, label: 'Give to someone', name: name('Give to someone'), cls, attrs: `aria-expanded="${panelOpen(item.id, 'handoff')}"` });
  return buttonHtml({ act: 'archive', call: `archive('${item.id}')`, label: 'Archive', name: name('Archive'), cls });
}
const PLAN_ACTIONS = new Set(['today', 'schedule']);

function choicesHtml(item) {
  return `<div class="bd-choices" role="group" aria-labelledby="bd-text-${item.id}">${GROUPS.map(group => `
    <button type="button" class="bd-choice" data-bd-group="${group.key}" data-bd-act="sort-${group.key}" onclick="window.BrainDumpUI.sortInto('${item.id}','${group.key}')"><span class="bd-choice-name">${group.name}</span> <span class="bd-choice-hint">${group.hint}</span></button>`).join('')}</div>`;
}

function newRow(item) {
  const open = item.id === openNewId;
  return {
    id: item.id, cls: rowClass(item, open),
    main: `<div class="bd-body">${textHtml(item)}${expiredClaimNote(item)}</div>${open ? '' : `
      <div class="bd-actions">${buttonHtml({ act: 'sort', call: `openNew('${item.id}')`, label: 'Sort', name: `Sort: ${shortText(item.text)}`, attrs: 'aria-expanded="false"' })}</div>`}`,
    panel: open ? { key: 'choices', html: choicesHtml(item) } : null,
  };
}

function sortedRow(item, group) {
  const pending = promotionPending(item.id);
  // A claim that is still settling owns this item: moving it would only make the
  // server refuse that claim as "changed".
  const movable = !pending && !item.promotionClaim;
  const kinds = ['today', 'schedule', 'handoff', 'archive'].filter(kind => !(pending && PLAN_ACTIONS.has(kind)));
  const main = kinds.includes(group.main) ? group.main : null;
  const more = panelOpen(item.id, 'more');
  let panel = null;
  if (more) {
    panel = { key: 'more', live: true, html: `
      <div class="bd-more" role="group" aria-label="More for: ${shortText(item.text)}">
        <div class="bd-more-row">${kinds.filter(kind => kind !== main).map(kind => actionHtml(kind, item)).join('')}</div>
        ${movable ? `<p class="bd-more-label" id="bd-move-${item.id}">Move to</p>
        <div class="bd-more-row" role="group" aria-labelledby="bd-move-${item.id}">${GROUPS.filter(other => other.key !== group.key).map(other =>
          buttonHtml({ act: `move-${other.key}`, call: `sortInto('${item.id}','${other.key}')`, label: `<span class="bd-dot" aria-hidden="true"></span>${other.name}`, name: `Move to ${other.name}: ${shortText(item.text)}`, attrs: `data-bd-group="${other.key}"` })).join('')}</div>` : ''}
      </div>` };
  } else if (panelOpen(item.id, 'schedule')) {
    // Held back while pending, like the button that opens it; the filled-in form
    // itself is kept and comes back if the promotion did not go through.
    panel = { key: 'schedule', held: pending, html: scheduleFormHtml(item) };
  } else if (panelOpen(item.id, 'handoff')) {
    panel = { key: 'handoff', html: handoffFormHtml(item) };
  }
  return {
    id: item.id, cls: rowClass(item, !!panel),
    main: `<div class="bd-body">${textHtml(item)}${expiredClaimNote(item)}${pending ? '<p class="bd-meta">Still confirming a previous action…</p>' : ''}</div>
      <div class="bd-actions">${main ? actionHtml(main, item) : ''}${buttonHtml({ act: 'more', call: `toggleMore('${item.id}')`, cls: 'bd-icon', name: `More for: ${shortText(item.text)}`, attrs: `aria-expanded="${more}"`,
        label: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="4" cy="10" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="16" cy="10" r="1.6"/></svg>' })}</div>`,
    panel,
  };
}

function scheduleFormHtml(item) {
  const id = item.id;
  const today = localPlanDate(Date.now(), resolveAccountingTimezone());
  return `
    <form class="bd-form" aria-label="Pick a day for: ${shortText(item.text)}" novalidate onsubmit="event.preventDefault();window.BrainDumpUI.confirmSchedule('${id}')">
      <label class="bd-field bd-field-date"><span>Day</span><input type="date" id="bd-sched-date-${id}" data-bd-act="field-date" value="${today}" min="${today}" /></label>
      <label class="bd-field"><span>Time (optional)</span><input type="time" id="bd-sched-time-${id}" data-bd-act="field-time" /></label>
      <label class="bd-field"><span>Minutes (optional)</span><input type="number" id="bd-sched-duration-${id}" data-bd-act="field-duration" min="1" max="720" inputmode="numeric" /></label>
      <div class="bd-form-actions">
        <button type="submit" class="bd-btn bd-primary" data-bd-act="confirm">Add to plan</button>
        <button type="button" class="bd-btn bd-quiet" data-bd-act="cancel" onclick="window.BrainDumpUI.toggleSchedule('${id}')">Cancel</button>
      </div>
    </form>`;
}

function handoffFormHtml(item) {
  const id = item.id;
  return `
    <form class="bd-form" aria-label="Give to someone: ${shortText(item.text)}" novalidate onsubmit="event.preventDefault();window.BrainDumpUI.delegate('${id}')">
      <label class="bd-field bd-field-wide"><span>Who takes this? (optional)</span><input type="text" id="bd-handoff-to-${id}" data-bd-act="field-to" maxlength="200" autocomplete="off" /></label>
      <div class="bd-form-actions">
        <button type="submit" class="bd-btn bd-primary" data-bd-act="confirm">Give to someone</button>
        <button type="button" class="bd-btn bd-quiet" data-bd-act="cancel" onclick="window.BrainDumpUI.toggleHandoff('${id}')">Cancel</button>
      </div>
    </form>`;
}

function formatDateKey(dateKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) return '';
  return new Date(`${dateKey}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** A Personal Day has no calendar date of its own: describe it by when it
 *  starts, in its own zone, never by a guessed date. */
function formatPersonalDayStart(startMs, timezone) {
  if (!Number.isFinite(startMs)) return '';
  try {
    return new Date(startMs).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: timezone || undefined });
  } catch {
    return '';
  }
}

function destinationOf(item) {
  return promotionDestination(window.PlanAuthority, item);
}

function dispositionLabel(item) {
  if (item.status === 'promoted') {
    const destination = destinationOf(item);
    let label = item.promotion?.type === 'do-today' ? 'Added to plan' : 'Scheduled';
    if (destination.kind === 'date') {
      const day = formatDateKey(destination.dateKey);
      if (day) label += ` · ${day}`;
    } else if (destination.kind === 'personal-day') {
      const start = formatPersonalDayStart(destination.startMs, destination.timezone);
      label += start ? ` · Personal day from ${start}` : ' · Personal day';
    }
    if (destination.when) label += ` at ${escapeHtml(destination.when)}`;
    // No "Open in plan" when navigation cannot prove it lands on this day.
    if (destination.kind === 'personal-day') label += ' (open it from My Day)';
    return label;
  }
  if (item.status === 'archived') return 'Archived';
  if (item.status === 'delegated') return item.delegatedTo ? `Given to ${escapeHtml(item.delegatedTo)}` : 'Given to someone';
  return '';
}

// Which handled (archived/delegated) item currently has its inline edit form
// open. At most one at a time, same simplification as openPanel.
let editingHandledId = null;

function handledEditFormHtml(item) {
  const id = item.id;
  const delegated = item.status === 'delegated';
  const conflict = field => `<div class="bd-conflict" id="bd-conflict-${field}-${id}" data-bd-conflict="${field}" hidden></div>`;
  return `
    <form class="bd-form" aria-label="Edit: ${shortText(item.text)}" novalidate onsubmit="event.preventDefault();window.BrainDumpUI.saveHandledEdit('${id}')">
      <label class="bd-field bd-field-wide"><span>Text</span><input type="text" id="bd-edit-text-${id}" data-bd-act="field-text" value="${escapeHtml(item.text)}" maxlength="1000" autocomplete="off" aria-describedby="bd-conflict-text-${id}" /></label>${conflict('text')}
      ${delegated ? `<label class="bd-field bd-field-wide"><span>Given to (optional)</span><input type="text" id="bd-edit-delegated-${id}" data-bd-act="field-to" value="${escapeHtml(item.delegatedTo || '')}" maxlength="200" autocomplete="off" aria-describedby="bd-conflict-to-${id}" /></label>${conflict('to')}` : ''}
      <div class="bd-form-actions">
        <button type="submit" class="bd-btn bd-primary" data-bd-act="confirm">Save</button>
        <button type="button" class="bd-btn bd-quiet" data-bd-act="cancel" onclick="window.BrainDumpUI.toggleHandledEdit('${id}')">Cancel</button>
      </div>
    </form>`;
}

function handledActionsHtml(item) {
  const button = (act, call, label) => buttonHtml({ act, call: `${call}('${item.id}')`, label, name: `${label}: ${shortText(item.text)}`, cls: 'bd-quiet' });
  if (item.status === 'promoted') {
    // No Reopen/Edit here: the plan item is live and is the thing to edit.
    const { openDateKey } = destinationOf(item);
    if (!openDateKey || typeof globalThis.jumpTimelineToDate !== 'function') return '';
    return button('open', 'openInPlan', 'Open in plan');
  }
  if (editingHandledId === item.id) return '';
  return button('edit', 'toggleHandledEdit', 'Edit') + button('reopen', 'reopen', 'Reopen');
}

const isEditable = item => item.status === 'archived' || item.status === 'delegated';

function handledRow(item) {
  const editing = editingHandledId === item.id;
  // Kept only for typed text that can no longer be saved here (see handledItems).
  const stranded = editing && !isEditable(item);
  const actions = handledActionsHtml(item);
  return {
    id: item.id, handled: true, cls: rowClass(item, editing),
    main: `<div class="bd-body"><p class="bd-text">${escapeHtml(item.text)}</p><p class="bd-meta">${stranded ? 'This item changed on another device. Copy your text if you still need it, then press Cancel.' : dispositionLabel(item)}</p></div>
      ${actions && !stranded ? `<div class="bd-actions">${actions}</div>` : ''}`,
    // Same key while it is open: neither a changed text nor a changed status from
    // another device replaces what is being typed.
    panel: editing ? { key: 'edit', html: handledEditFormHtml(item) } : null,
  };
}

/** Handled items, most recently captured first, at most HANDLED_ROWS, plus the one being
 *  edited and the one with the focus. An item whose edit form holds unsaved text stays in
 *  the list even when another device reopened it or put it in the plan, so the text is
 *  never thrown away. */
function handledItems(disposed, all, focusedId) {
  const items = disposed.filter((item, n) => n < HANDLED_ROWS || item.id === editingHandledId || item.id === focusedId);
  if (!editingHandledId || items.some(item => item.id === editingHandledId && isEditable(item))) return items;
  const item = normalizeCapture(all[editingHandledId]);
  if (!item || !editHasUnsavedText(editingHandledId)) { editingHandledId = null; return items; }
  return items.some(other => other.id === item.id) ? items : [item, ...items];
}

// ── The open edit form while another device changes the same item ────────────
// Each field's defaultValue is the stored value the user last saw in it. Save sends only
// the fields that differ from it, so a change another device made to the other field is
// kept (the form stays open through a sync, so its other values can be old).

const oneLine = value => String(value ?? '').replace(/[\r\n]/g, ''); // what a one-line field can hold
const isTouched = input => input.value !== oneLine(input.defaultValue);
const EDIT_FIELDS = [
  { key: 'text', input: id => `bd-edit-text-${id}`, stored: item => item.text },
  // null: only an item that was given to someone can hold a name.
  { key: 'to', input: id => `bd-edit-delegated-${id}`, stored: item => (item.status === 'delegated' ? item.delegatedTo || '' : null) },
];
const editInput = (id, field) => document.getElementById(field.input(id));
const conflictNote = (id, field) => document.getElementById(`bd-conflict-${field.key}-${id}`);
const inConflict = id => EDIT_FIELDS.some(field => conflictNote(id, field)?.hidden === false);

function editHasUnsavedText(id) {
  return inConflict(id) || EDIT_FIELDS.some(field => { const input = editInput(id, field); return !!input && isTouched(input); });
}

/** Brings the open edit form up to date with the stored item: a field nobody touched takes
 *  the new value; a field changed on both sides keeps what was typed and says so. */
function followEdit(item) {
  if (!item || !isEditable(item)) return;
  let news = false;
  for (const field of EDIT_FIELDS) {
    const input = editInput(item.id, field);
    const note = conflictNote(item.id, field);
    if (!input || !note) continue;
    const stored = field.stored(item);
    const same = stored !== null && input.value === oneLine(stored);
    const both = !same && (!note.hidden || (isTouched(input) && oneLine(stored) !== oneLine(input.defaultValue)) || (stored === null && isTouched(input)));
    if (both) {
      if (note.hidden || note._stored !== stored) {
        note._stored = stored;
        note.innerHTML = conflictHtml(item.id, field.key, stored);
        note.hidden = false;
        news = true;
      }
      continue;
    }
    if (!note.hidden) { note.hidden = true; note.replaceChildren(); }
    if (stored === null || stored === input.defaultValue) continue;
    const caret = document.activeElement === input && !same ? input.selectionStart : null;
    const typed = input.value;
    const follows = !isTouched(input);
    input.defaultValue = stored;
    input.value = follows ? stored : typed;
    if (caret !== null) input.setSelectionRange(caret, caret);
  }
  if (news) notify('Another device also changed what you are editing. Yours is still here: choose which one to keep.');
}

function conflictHtml(id, key, stored) {
  const button = (call, label) => `<button type="button" class="bd-btn" data-bd-act="${call}-${key}" onclick="window.BrainDumpUI.settleConflict('${id}','${key}',${call === 'keep'})">${label}</button>`;
  if (stored === null) return `<p>Another device archived this item, so it can't hold a name.</p><div class="bd-form-actions">${button('other', 'Remove the name')}</div>`;
  return `<p>${stored ? 'Another device also changed this. It now says:' : 'Another device removed the name.'}</p>
    ${stored ? `<p class="bd-conflict-text">${escapeHtml(stored)}</p>` : ''}
    <div class="bd-form-actions">${button('keep', 'Keep mine')}${button('other', 'Use the other one')}</div>`;
}

/** The user has seen the other device's value and chose. Nothing is stored before Save. */
function settleConflict(id, key, keepMine) {
  const field = EDIT_FIELDS.find(each => each.key === key);
  const input = field && editInput(id, field);
  const note = field && conflictNote(id, field);
  if (!input || !note || note.hidden) return;
  const typed = input.value;
  input.defaultValue = note._stored ?? '';
  input.value = keepMine ? typed : input.defaultValue;
  note.hidden = true;
  note.replaceChildren();
  followEdit(normalizeCapture(repository().read(id)));
  input.focus({ preventScroll: true });
}

/** Midnight passed under an open day picker: yesterday can no longer be picked. A later day
 *  that was chosen stays. Returns true when the day in the field changed. */
function followDay(id) {
  const input = rowNodes.get(id)?._bdPanel?.node.querySelector('[data-bd-act="field-date"]');
  const today = localPlanDate(Date.now(), resolveAccountingTimezone());
  if (!input || input.min === today) return false;
  const was = input.value;
  const follows = was === input.defaultValue || (was && was < today);
  input.min = input.defaultValue = today;
  input.value = follows ? today : was;
  return input.value !== was;
}

// ── Drawing: build the shell once, then patch rows ──────────────────────────

let rowNodes = new Map(); // `${id}` or `handled:${id}` -> its <li>
let lastOwner = null;

function currentOwner() {
  try { return repository().ownerRoomId?.() || null; } catch { return null; }
}

/** Another account's cache became active: nothing typed or opened under the previous
 *  account may stay on screen, or be saved into this one. A moment with no account
 *  (the app is starting, or signed out behind the sign-in screen) decides nothing. */
function resetForAccount(root) {
  const owner = currentOwner();
  if (!owner || owner === lastOwner) return;
  if (lastOwner) {
    root.replaceChildren();
    rowNodes = new Map();
    openNewId = openPanel = editingHandledId = null;
    handledOpen = false;
    expandedSections.clear();
  }
  lastOwner = owner;
}

function mountShell(root) {
  if (root.querySelector('#bd-capture-form')) return;
  root.innerHTML = shellHtml();
  root.querySelector('#bd-capture-form').addEventListener('submit', e => { e.preventDefault(); submitCapture(); });
  if (root.dataset.bdGuarded) return;
  root.dataset.bdGuarded = '1';
  root.addEventListener('click', guardDoubleTap, true);
  root.addEventListener('keydown', e => {
    // A held Enter key repeats its click; focus moves on after each action, so the
    // repeats would run through the whole list.
    if (e.repeat && (e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button')) e.preventDefault();
    // The field or button someone was using is gone (see park). What they go on typing is
    // meant for it: not for the page, and not for the app's one-letter shortcuts.
    if (parked && e.target === parked.at && (e.key.length === 1 || e.key === 'Enter') && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  root.addEventListener('focusin', e => { if (e.target !== parked?.at) parked = null; });
}

// Rows move up when one is sorted or handled, so the second half of a double tap, or an
// impatient second tap on a slow phone, lands on a different item's button. Ignore a tap in
// the same spot, on a different control, until TAP_QUIET_MS after the last change was
// PAINTED: before that nobody can have read what is under the finger. (event.timeStamp is
// when the finger was there, on performance.now()'s clock, however late the event runs.)
const TAP_QUIET_MS = 350;
let lastTap = null;
let drew = false; // did this redraw change anything on screen?

function quietAfterPaint() {
  const tap = lastTap;
  if (!tap) return;
  tap.quietUntil = Infinity;
  const turn = tap.turn = (tap.turn || 0) + 1;
  requestAnimationFrame(() => setTimeout(() => { if (tap.turn === turn) tap.quietUntil = globalThis.performance.now() + TAP_QUIET_MS; }, 0));
}

function guardDoubleTap(event) {
  const button = event.target.closest?.('button');
  if (!button || event.detail === 0) return; // detail 0: keyboard, assistive technology or a script
  const control = button.getAttribute('onclick') || button.form?.getAttribute('onsubmit') || button.className;
  if (lastTap && control !== lastTap.control && event.timeStamp < lastTap.quietUntil && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 24) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  lastTap = { x: event.clientX, y: event.clientY, control };
  quietAfterPaint();
}

/** Applies one row to its <li>, touching only the parts that changed. */
function patchRow(li, row) {
  if (li.className !== row.cls) { li.className = row.cls; drew = true; }
  if (li._bdMain !== row.main) { drew = true; li.firstElementChild.innerHTML = row.main; li._bdMain = row.main; }
  const old = li._bdPanel;
  let panel = old;
  if (!row.panel) panel = null;
  else if (!old || old.key !== row.panel.key || (row.panel.live && old.html !== row.panel.html)) {
    const node = document.createElement('div');
    node.className = 'bd-panel';
    node.innerHTML = row.panel.html;
    panel = { key: row.panel.key, html: row.panel.html, node };
  }
  if (old !== panel) drew = true;
  if (old && old !== panel) old.node.remove();
  if (panel) {
    if (row.panel.held) panel.node.remove();
    else if (!panel.node.isConnected || panel.node.parentNode !== li) li.append(panel.node);
  }
  li._bdPanel = panel;
}

function rowNode(key, row) {
  let li = rowNodes.get(key);
  if (!li) {
    li = document.createElement('li');
    li.dataset.bdRow = row.id;
    if (row.handled) li.dataset.bdHandled = row.id;
    li.append(document.createElement('div'));
    li.firstElementChild.className = 'bd-main';
    rowNodes.set(key, li);
  }
  patchRow(li, row);
  return li;
}

/** Puts `nodes` in `list`, in order, without moving a node that is already in place:
 *  a moved node loses its focus, its caret and an open native date picker. */
function patchList(list, nodes) {
  const wanted = new Set(nodes);
  for (const child of [...list.children]) if (!wanted.has(child)) { child.remove(); drew = true; }
  nodes.forEach((node, n) => { if (list.children[n] !== node) { list.insertBefore(node, list.children[n] || null); drew = true; } });
}

function setText(node, text) { if (node.textContent !== text) node.textContent = text; }

const EMPTY_FIRST_USE = '<p class="bd-empty-title">Nothing here yet</p><p>Type whatever is on your mind and press Add. You can sort it into Do first, Plan it, Hand off or Maybe later whenever you like.</p>';
const EMPTY_ALL_HANDLED = '<p class="bd-empty-title">All clear</p><p>Everything you wrote down is handled.</p>';
const EMPTY_NOTHING_NEW = '<p>Nothing new to sort.</p>';

/** `anchored`: a sync update, keep the reading position. `next`: the user just finished
 *  with a row themselves, so focus goes on to the next one; in every other redraw a row
 *  that goes away leaves the focus on something that does nothing (see rememberFocus). */
export function render({ anchored = false, next = false } = {}) {
  // Every Brain Dump state change already ends in render(); refreshing the My Day
  // tray here keeps both surfaces showing the same pending/promoted truth.
  renderTray();
  const root = document.getElementById('bd-root');
  if (!root) return;
  resetForAccount(root);
  mountShell(root);
  const all = repository().listAllRaw();
  const untriaged = untriagedCaptures(all);
  const triaged = triagedCaptures(all);
  // Newest first for the Handled list only — createdAt order is the canonical order
  // everywhere else; this one list reverses it for display, over an already-
  // deterministic list.
  const disposed = disposedCaptures(all).slice().reverse();

  if (!untriaged.some(item => item.id === openNewId)) openNewId = untriaged[0]?.id || null;
  const lost = openPanel && !triaged.some(item => item.id === openPanel.id) ? { id: openPanel.id, words: unsavedWords(openPanel) } : null;
  if (lost) openPanel = null;

  const focusedId = root.contains(document.activeElement) ? document.activeElement.closest('[data-bd-row]')?.dataset.bdRow : null;
  const keepFocus = rememberFocus(root, next);
  const keepPlace = anchored ? rememberPlace(root) : null;

  const lists = [{ key: 'new', rows: untriaged.map(newRow), count: untriaged.length }];
  for (const group of GROUPS) {
    const items = triaged.filter(item => quadrantOf(item) === group.key);
    lists.push({ key: group.key, rows: items.map(item => sortedRow(item, group)), count: items.length });
  }
  const handled = handledItems(disposed, all, focusedId);
  if (!disposed.length && !handled.length) handledOpen = false;
  lists.push({ key: 'handled', rows: handledOpen || editingHandledId ? handled.map(handledRow) : [], count: disposed.length });

  const used = new Set();
  const placed = lists.map(({ key, rows, count }) => {
    // The open row and the one with the focus are always drawn, so a long list never
    // hides what is being worked on.
    const open = key === 'new' ? openNewId : openPanel?.id;
    const capped = key !== 'handled' && !expandedSections.has(key) && rows.length > LIST_ROWS + 2;
    const shown = capped ? rows.filter((row, n) => n < LIST_ROWS || row.id === open || row.id === focusedId) : rows;
    const nodes = shown.map(row => {
      const nodeKey = key === 'handled' ? `handled:${row.id}` : row.id;
      used.add(nodeKey);
      return rowNode(nodeKey, row);
    });
    return { key, nodes, count, capped };
  });
  for (const nodeKey of [...rowNodes.keys()]) if (!used.has(nodeKey)) rowNodes.delete(nodeKey);
  for (const { key, nodes, count, capped } of placed) {
    const section = root.querySelector(`[data-bd-section="${key}"]`);
    patchList(section.querySelector('ul'), nodes);
    setText(section.querySelector('.bd-count'), String(count));
    section.hidden = key === 'handled' ? !handled.length : !nodes.length;
    const showAll = section.querySelector('.bd-show-all');
    if (showAll) { showAll.hidden = !capped; setText(showAll, `Show all ${count}`); }
  }
  const handledSection = root.querySelector('[data-bd-section="handled"]');
  handledSection.querySelector('button').setAttribute('aria-expanded', String(handledOpen));
  handledSection.querySelector('ul').hidden = !handledOpen;
  const note = handledSection.querySelector('.bd-list-note');
  note.hidden = !handledOpen || disposed.length <= HANDLED_ROWS;
  setText(note, `Showing the latest ${HANDLED_ROWS} of ${disposed.length}.`);

  root.querySelector('[data-bd-offline]').hidden = globalThis.navigator?.onLine !== false;
  const empty = root.querySelector('[data-bd-empty]');
  const message = untriaged.length ? '' : triaged.length ? EMPTY_NOTHING_NEW : disposed.length ? EMPTY_ALL_HANDLED : EMPTY_FIRST_USE;
  if (empty._bdHtml !== message) { empty.innerHTML = message; empty._bdHtml = message; }
  empty.hidden = !message;
  empty.classList.toggle('bd-empty-big', message === EMPTY_FIRST_USE || message === EMPTY_ALL_HANDLED);

  if (openPanel?.kind === 'schedule') followDay(openPanel.id);
  const displaced = keepFocus();
  keepPlace?.();
  if (drew) { drew = false; quietAfterPaint(); }

  const before = shownAs;
  shownAs = new Map([...untriaged, ...triaged, ...disposed].map(item => [item.id, shownAsOf(item)]));
  const changedId = lost?.id || (displaced ? focusedId : null);
  // Not for the user's own action: that one reports its own outcome.
  if (changedId && !next && !inFlightPromotionIds.has(changedId) && shownAs.has(changedId) && before.get(changedId) !== shownAs.get(changedId)) {
    notify([describeChange(normalizeCapture(all[changedId])), lost?.words].filter(Boolean).join(' '));
  }
  if (editingHandledId) followEdit(normalizeCapture(all[editingHandledId]));
}

// id -> its status and group at the last redraw, to tell someone what became of the item
// they were working on.
let shownAs = new Map();
const shownAsOf = item => `${item.status}:${item.status === 'triaged' ? quadrantOf(item) : ''}`;

function describeChange(item) {
  const chars = [...item.text];
  const name = `"${chars.length > 40 ? `${chars.slice(0, 40).join('')}…` : item.text}"`;
  if (item.status === 'promoted') return `${name} was added to your plan.`;
  if (item.status === 'archived') return `${name} was archived on another device.`;
  if (item.status === 'delegated') return `${name} was given to someone on another device.`;
  return `${name} was moved to ${groupOf(quadrantOf(item))?.name || 'New'} on another device.`;
}

/** What is about to be lost with a panel whose item is gone; '' when nothing was filled in. */
function unsavedWords({ id, kind }) {
  const inputs = [...(rowNodes.get(id)?._bdPanel?.node.querySelectorAll('input') || [])].filter(input => input.value !== input.defaultValue);
  if (!inputs.length) return '';
  return kind === 'handoff' ? `The name "${inputs[0].value}" was not saved.` : 'What you filled in was not saved.';
}

/** Focus and caret, before a redraw. The returned function puts them back on the same
 *  field or button. If that is gone:
 *  - after the user's own action (`next`): the same row, else the row that took its place;
 *  - in any other redraw the user may be in the middle of typing or pressing, so never a
 *    control that would act: the same button if the row still has it, else that row's More,
 *    else the heading of the group (see park).
 *  Returns true when the focus had to leave its control in such a redraw. */
function rememberFocus(root, next) {
  const el = document.activeElement;
  if (!el || el === document.body || !root.contains(el)) return () => false;
  let caret = null;
  try { if (el.selectionStart !== null && el.selectionStart !== undefined) caret = [el.selectionStart, el.selectionEnd, el.selectionDirection]; } catch { /* no caret in this input type */ }
  const visible = node => node?.isConnected && !node.closest('[hidden]');
  const back = (node, at) => {
    node.focus({ preventScroll: true });
    if (at) try { node.setSelectionRange(...at); } catch { /* the field changed type */ }
    return false;
  };
  if (parked && el === parked.at) {
    const { from, caret: at } = parked;
    return () => {
      if (visible(from)) return back(from, at); // a form held back while its action was unconfirmed is on screen again
      if (!visible(el)) park(root.querySelector('#bd-title'), from, at); // the group is empty now
      return false;
    };
  }
  const row = el.closest('[data-bd-row]');
  const rows = row ? [...root.querySelectorAll('[data-bd-row]')] : [];
  const at = rows.indexOf(row);
  const inForm = !!el.closest('.bd-form');
  const heading = el.closest('[data-bd-section]')?.querySelector('h3');
  return () => {
    if (document.activeElement === el) return false;
    if (visible(el)) return back(el, caret);
    const act = node => el.dataset.bdAct && node.querySelector(`[data-bd-act="${el.dataset.bdAct}"]`);
    if (next) {
      const near = visible(row) ? row : [...rows.slice(at + 1), ...rows.slice(0, Math.max(at, 0)).reverse()].find(visible);
      (near && ((near === row && act(near)) || near.querySelector('button')) || root.querySelector('#bd-title')).focus({ preventScroll: true });
      return false;
    }
    const safe = visible(row) && !inForm && (act(row) || row.querySelector('[data-bd-act="more"]'));
    if (safe) safe.focus({ preventScroll: true });
    else park(visible(heading) ? heading : root.querySelector('#bd-title'), el, caret);
    return !!row;
  };
}

// Where the focus waits after its field or button went away: a heading, which does nothing.
// While it is there, keys still meant for the old place are swallowed (see mountShell).
let parked = null;
function park(at, from, caret) {
  parked = { at, from, caret };
  at.focus({ preventScroll: true });
}

/** A sync update may add or remove rows above what someone is reading. Keeps the
 *  first visible thing that survives the redraw where it was on screen. (Safari has
 *  no scroll anchoring; brain-dump.css turns the browser's own off to avoid both.) */
function rememberPlace(root) {
  if (!root.getClientRects().length) return null;
  const seen = [];
  for (const node of root.querySelectorAll('.bd-head, .bd-capture, .bd-heading, .bd-handled-head, [data-bd-row]')) {
    const box = node.getBoundingClientRect();
    if (box.height && box.bottom > 0 && box.top < window.innerHeight) seen.push([node, box.top]);
  }
  return () => {
    const kept = seen.find(([node]) => node.isConnected && node.getClientRects().length);
    if (!kept) return;
    const moved = kept[0].getBoundingClientRect().top - kept[1];
    if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: 'instant' });
  };
}

/** Moves focus into a row the owner just opened, and brings it into view. */
function focusIn(id, selector) {
  const row = document.querySelector(`#bd-root [data-bd-row="${id}"]`);
  const target = row?.querySelector(selector);
  if (!target) return;
  target.focus({ preventScroll: true });
  row.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

// The one capture path, shared by the Brain Dump view and My Day's inline capture
// (My Day Command Center V1): same repository create, same sync, same re-render.
export function capture(text) {
  const result = repository().create({ text, now: Date.now(), updatedBy: deviceId() });
  if (!result.ok) return { ok: false, reason: result.reason || 'invalid-input' };
  if (window.BrainDumpSync) window.BrainDumpSync.syncCapture(result.record.id);
  render();
  return { ok: true };
}

function submitCapture() {
  const input = document.getElementById('bd-capture-text');
  if (!input) return;
  // Another account became active in this very moment: the draft was not written for it.
  const owner = currentOwner();
  if (owner && lastOwner && owner !== lastOwner) { render(); return; }
  const text = input.value;
  input.focus();
  if (!text.trim()) return;
  let result;
  try { result = capture(text); } catch { result = { ok: false }; }
  // The text leaves the field only once it is stored.
  if (!result.ok) { notify('Couldn\'t add that. Your text is still here, so try again.'); return; }
  input.value = '';
  const newest = untriagedCaptures(repository().listAllRaw());
  const last = newest[newest.length - 1];
  if (last && !rowNodes.has(last.id)) notify(`Added. ${newest.length} new to sort.`);
}

function openNew(id) {
  openNewId = id;
  render();
  focusIn(id, '.bd-choice');
}

/** One tap on a group: stores that group's two answers through the same triage write
 *  the old "Save classification" used. Also moves an already sorted item. */
function sortInto(id, key) {
  const group = groupOf(key);
  if (!group) return;
  const before = repository().read(id);
  const wasNew = before?.status === 'untriaged';
  if (before && !wasNew && before.status !== 'triaged') { notify(alreadyHandledMessage(before)); render(); return; }
  // An outstanding promotion owns a sorted item until it settles (see sortedRow).
  if (!wasNew && (promotionPending(id) || before?.promotionClaim)) { notify('This item is being added to your plan, so it can\'t be moved.'); render(); return; }
  const waiting = untriagedCaptures(repository().listAllRaw()).map(item => item.id);
  const result = repository().triage(id, { important: group.important, urgent: group.urgent, now: Date.now(), updatedBy: deviceId() });
  if (!result.ok) { notify('Could not sort that item. Try again.'); return; }
  if (openPanel?.id === id) openPanel = null;
  // The next new item opens: the one that followed, else the first one left.
  if (wasNew && openNewId === id) openNewId = waiting[waiting.indexOf(id) + 1] || null;
  if (window.BrainDumpSync) window.BrainDumpSync.syncCapture(id);
  notify(`Moved to ${group.name}.`);
  render({ next: true });
  if (!wasNew) focusIn(id, 'button');
  else if (openNewId) focusIn(openNewId, '.bd-choice');
  else document.getElementById('bd-title')?.focus({ preventScroll: true });
}

function togglePanel(id, kind, firstField) {
  const opening = !panelOpen(id, kind);
  openPanel = opening ? { id, kind } : null;
  render();
  if (opening) focusIn(id, firstField);
  else focusIn(id, `[data-bd-act="${kind}"], [data-bd-act="more"]`);
}

function toggleMore(id) { togglePanel(id, 'more', '.bd-more button'); }
function toggleHandoff(id) { togglePanel(id, 'handoff', '.bd-form input'); }

function showAll(key) {
  const list = document.querySelector(`#bd-root [data-bd-section="${key}"] ul`);
  const shown = list ? list.children.length : 0;
  expandedSections.add(key);
  render();
  list?.children[shown]?.querySelector('button')?.focus({ preventScroll: true });
}

function toggleHandled() {
  handledOpen = !handledOpen;
  // An edit with unsaved text stays (hidden) and is there again on re-opening.
  if (!handledOpen && editingHandledId && !editHasUnsavedText(editingHandledId)) editingHandledId = null;
  render();
}

/** Thin wrapper so brain-dump-promotion.js never needs to know about `window` —
 *  it only ever sees a function. If the sync bridge has not loaded yet (or
 *  never will — module load order edge case), report 'offline' rather than
 *  throwing: no fake success, fully retryable once it has. */
function claimPromotionRemote(id, promotion) {
  if (!window.BrainDumpSync) return Promise.resolve({ ok: false, reason: 'offline' });
  return window.BrainDumpSync.claimPromotionRemote(id, promotion);
}

function alreadyHandledMessage(record) {
  if (record?.status === 'promoted') return 'Already added to your plan.';
  if (record?.status === 'archived') return 'This item was already archived.';
  if (record?.status === 'delegated') return 'This item was already given to someone.';
  return 'Already handled.';
}

function reportPromotionOutcome(result, successLabel, id) {
  if (result.reason === 'pending') {
    // Outcome genuinely UNKNOWN — never shown as success or failure. Nothing
    // local changed (brain-dump-sync.js wrote nothing for a pending attempt),
    // so there is nothing to push here; the eventual late settlement pushes
    // and merges itself, and that merge's own onRemoteChange is what clears
    // this and resolves the UI — see maybeReconcile.
    pendingPromotionIds.add(id);
    notify('Still confirming…');
    render();
    return;
  }
  pendingPromotionIds.delete(id);
  // Phase 3 (finalize) is local-first — push it so other devices see the
  // completed promotion as soon as possible. The claim itself (phase 1) is
  // already authoritative-remote by the time this runs; this is a no-op merge
  // when nothing local has changed since.
  if (result.record && window.BrainDumpSync) window.BrainDumpSync.syncCapture(result.record.id);
  if (result.ok) {
    notify(result.alreadyDisposed ? alreadyHandledMessage(result.record) : successLabel);
    render();
    return;
  }
  if (result.reason === 'already-disposed') {
    // A promotion that already happened with DIFFERENT details (Do Today vs a
    // time, or another time) did not honor this request: never say it did.
    notify(result.record?.status === 'promoted'
      ? 'This item was already added to your plan with different details. Open it in your plan to change it.'
      : alreadyHandledMessage(result.record));
    render();
    return;
  }
  const messages = {
    'no-authoritative-day': 'Plans are still syncing — try again in a moment.',
    ambiguous: 'That local time happens twice (clock change) — pick a different time.',
    nonexistent: 'That local time does not exist (clock change) — pick a different time.',
    'invalid-date': 'Pick a valid date.',
    // Only reached for a genuinely different claim (another device or tab chose
    // a different destination first). Our own claim, even if the reconciler
    // finished it, is reported as success instead.
    'already-claimed': 'This item is already being added to your plan.',
    'source-changed': 'This capture changed or still has edits syncing. Review it, then try again.',
    offline: 'Could not confirm with the server — check your connection and try again.',
  };
  notify(messages[result.reason] || result.reason || 'Could not promote that item.');
  render();
}

async function promoteFromUi(id, options) {
  inFlightPromotionIds.add(id);
  try {
    render();
    return await promoteCaptureToPlan({ repository: repository(), planAuthority: window.PlanAuthority,
      claimPromotionRemote, id, now: Date.now(), deviceId: deviceId(), ...options });
  } finally {
    inFlightPromotionIds.delete(id);
    render();
  }
}

async function doToday(id) {
  if (promotionPending(id)) return;
  const result = await promoteFromUi(id, { type: 'do-today' });
  reportPromotionOutcome(result, 'Added to today\'s plan.', id);
}

function toggleSchedule(id) {
  if (promotionPending(id)) return;
  togglePanel(id, 'schedule', '.bd-form input');
}

async function confirmSchedule(id) {
  if (promotionPending(id)) return;
  const dateInput = document.getElementById(`bd-sched-date-${id}`);
  const timeInput = document.getElementById(`bd-sched-time-${id}`);
  const durationInput = document.getElementById(`bd-sched-duration-${id}`);
  // Midnight passed with nothing redrawing the page: show the new day before using it.
  if (followDay(id)) { notify('The day just changed. Check the day, then press Add to plan again.'); return; }
  const dateKey = dateInput ? dateInput.value : '';
  if (!dateKey) { notify('Pick a date first.'); return; }
  const when = timeInput && timeInput.value ? timeInput.value : '';
  const durationMinutes = durationInput && durationInput.value ? Number(durationInput.value) : undefined;
  const result = await scheduleTo(id, { dateKey, when, durationMinutes });
  if (result.ok && panelOpen(id, 'schedule')) openPanel = null;
  reportPromotionOutcome(result, 'Added to your plan.', id);
}

/** The Schedule promotion without any DOM: shared by the Brain Dump view's
 *  Schedule form and the My Day tray's Tomorrow button, so both surfaces go
 *  through one claim/create/finalize path. The caller reports the outcome. */
function scheduleTo(id, { dateKey, when = '', durationMinutes } = {}) {
  return promoteFromUi(id, {
    type: 'schedule',
    dateKey,
    when,
    durationMinutes,
  });
}

/** FIX FIRST round 3 — the abandoned-claim fix's UI-side trigger. Called from
 *  globalThis.refreshBrainDumpSurfaces (itself the sync bridge's onRemoteChange
 *  hook — see brain-dump-sync.js), so this runs whenever ANY merge changes this
 *  capture's local record: the claim's own late settlement, the ordinary
 *  whole-subtree listener, a reconnect replay, or a fresh hydration on load —
 *  all four of round 3's required triggers, through the one existing hook.
 *  Idempotent and safe to call redundantly — reconcilePromotionClaim's own
 *  guards (status/claim checks, the deterministic plan-item id) make a
 *  redundant call a no-op; `reconciling` only prevents two concurrent calls
 *  for the same id from racing each other pointlessly. */
function maybeReconcile(id, record, { fromSweep = false } = {}) {
  if (!id || !record) return;
  if (!fromSweep) pendingPromotionIds.delete(id); // fresh authoritative info has arrived either way
  if ((record.status !== 'untriaged' && record.status !== 'triaged') || !record.promotionClaim) return;
  if (reconciling.has(id)) return;
  reconciling.add(id);
  // settleOutstandingClaim runs its synchronous part FIRST, so a claim whose day
  // is still open finishes inside this very listener callback. Only an ended
  // claim (revoke, then an authoritative destination read) waits on the remote.
  const sync = window.BrainDumpSync;
  settleOutstandingClaim({
    repository: repository(), planAuthority: window.PlanAuthority, id, now: Date.now(), deviceId: deviceId(),
    revokeClaim: sync ? sync.revokeClaimRemote : undefined,
    resolveExpiredClaim: sync ? sync.resolveExpiredClaimRemote : undefined,
  })
    .then(outcome => {
      if (outcome?.record && sync) sync.syncCapture(outcome.record.id);
      if (outcome?.recovered) announceRecovery(id, outcome.expiredClaim);
    })
    .catch(() => { /* left exactly as it was; a later change or load retries */ })
    .finally(() => { reconciling.delete(id); });
  // The caller (refreshBrainDumpSurfaces) re-renders the Brain Dump view itself
  // if it is the active one; reconciliation still runs here regardless of
  // which view is on screen.
}

/** A claim that expired since this device last looked would never produce a
 *  merge "change" on its own, so a (re)bind also sweeps every local capture that
 *  still holds a claim. Same idempotent path as a listener update. */
function settleAllOutstandingClaims() {
  let all;
  try { all = repository().listAllRaw(); } catch { return; }
  for (const [id, raw] of Object.entries(all)) {
    const record = normalizeCapture(raw);
    if (record?.promotionClaim) maybeReconcile(id, record, { fromSweep: true });
  }
}

/** The day an expired claim had aimed at, in plain words ('' when unknown). */
function expiredClaimDay(expiredClaim) {
  const destination = promotionDestination(window.PlanAuthority, { promotion: expiredClaim });
  if (destination.kind === 'date') return formatDateKey(destination.dateKey);
  if (destination.kind === 'personal-day') return formatPersonalDayStart(destination.startMs, destination.timezone);
  return '';
}

// Recoveries already announced in this tab: one toast per capture, never per render.
const announcedRecoveries = new Set();

function announceRecovery(id, expiredClaim) {
  if (announcedRecoveries.has(id)) return;
  announcedRecoveries.add(id);
  const day = expiredClaim ? expiredClaimDay(expiredClaim) : '';
  notify(day
    ? `Couldn't add this to ${day} because that day had already ended. It's back in Brain Dump.`
    : 'Couldn\'t add this to your plan because that day had already ended. It\'s back in Brain Dump.');
}

/** The quiet in-row note for a capture that came back from an expired claim,
 *  shown until the owner does anything with it (any change moves updatedAt). */
function expiredClaimNote(item) {
  const e = item.expiredClaim;
  if (!e || item.updatedAt !== e.expiredAt) return '';
  const day = expiredClaimDay(e);
  return `<p class="bd-meta">${day ? `Couldn't be added to ${escapeHtml(day)}: that day had ended.` : 'Couldn\'t be added: that day had ended.'}</p>`;
}

function archive(id) {
  const result = repository().archive(id, { now: Date.now(), updatedBy: deviceId() });
  if (!result.ok && result.reason === 'promotion-claimed') { notify('This item is being added to your plan, so it can\'t be archived.'); render(); return; }
  if (!result.ok && result.reason !== 'already-disposed') { notify('Could not archive that item.'); return; }
  if (window.BrainDumpSync) window.BrainDumpSync.syncCapture(id);
  notify(result.ok ? 'Archived. You can reopen it under Handled.' : alreadyHandledMessage(result.record));
  render({ next: true });
}

/** Gives the item to whoever is named in the row's form ('' = nobody named). */
function delegate(id) {
  const input = document.getElementById(`bd-handoff-to-${id}`);
  const delegatedTo = input ? input.value : null;
  const result = repository().delegate(id, { delegatedTo, now: Date.now(), updatedBy: deviceId() });
  if (!result.ok && result.reason === 'promotion-claimed') { notify('This item is being added to your plan, so it can\'t be given to someone.'); render(); return; }
  if (!result.ok && result.reason !== 'already-disposed') { notify('Could not save that. Try again.'); return; }
  if (window.BrainDumpSync) window.BrainDumpSync.syncCapture(id);
  if (result.ok) notify(result.record.delegatedTo ? `Given to ${result.record.delegatedTo}. You can reopen it under Handled.` : 'Given to someone. You can reopen it under Handled.');
  else notify(alreadyHandledMessage(result.record));
  render({ next: true });
}

function toggleHandledEdit(id) {
  const opening = editingHandledId !== id;
  editingHandledId = opening ? id : null;
  render();
  const row = document.querySelector(`#bd-root [data-bd-handled="${id}"]`);
  row?.querySelector(opening ? 'input' : 'button')?.focus({ preventScroll: true });
  if (opening) row?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

function saveHandledEdit(id) {
  // Against what is stored now, not what the form opened with.
  followEdit(normalizeCapture(repository().read(id)));
  if (inConflict(id)) { notify('Another device also changed this. Choose which one to keep, then press Save.'); return; }
  const changed = field => { const input = editInput(id, field); return input && isTouched(input) ? input.value : undefined; };
  const [text, delegatedTo] = EDIT_FIELDS.map(changed);
  const result = repository().editHandled(id, { text, delegatedTo, now: Date.now(), updatedBy: deviceId() });
  if (!result.ok) {
    notify(result.field === 'text' ? 'The text can\'t be empty.' : result.reason === 'promoted' ? 'Edit this item in your plan instead.' : 'Could not save that change.');
    render();
    return;
  }
  editingHandledId = null;
  if (!result.unchanged && window.BrainDumpSync) window.BrainDumpSync.syncCapture(id);
  if (!result.unchanged) notify('Saved.');
  render({ next: true });
}

async function reopen(id) {
  const result = repository().reopen(id, { now: Date.now(), updatedBy: deviceId() });
  if (!result.ok) {
    notify(result.reason === 'promoted' ? 'Already added to your plan.' : 'Could not reopen that item.');
    render();
    return;
  }
  if (editingHandledId === id) editingHandledId = null;
  render({ next: true });
  // Optimistic like every other non-promotion write. If the remote record
  // already holds a promotion claim (or is promoted), that truth wins the merge
  // and the push brings it back here. Say so instead of claiming the reopen
  // stuck.
  if (window.BrainDumpSync) await window.BrainDumpSync.syncCapture(id);
  const after = repository().read(id);
  if (after?.status === 'promoted') notify('This item was already added to your plan.');
  else if (after?.promotionClaim) notify('This item is already being added to your plan.');
  else notify(after ? `Moved back to ${groupOf(quadrantOf(after))?.name || 'New'}.` : 'Moved back to your list.');
  render();
}

function openInPlan(id) {
  const item = repository().read(id);
  const { openDateKey } = item ? destinationOf(item) : { openDateKey: '' };
  if (!openDateKey || typeof globalThis.jumpTimelineToDate !== 'function' || typeof globalThis.showView !== 'function') return;
  globalThis.showView('today');
  globalThis.jumpTimelineToDate(openDateKey);
}

// ── My Day planning tray (TASK-015) ─────────────────────────────────────────
// Places triaged captures on Today or Tomorrow without leaving My Day. It lives
// in this module (not its own) so it shares pendingPromotionIds, the reconciler
// and the one promotion path with the Brain Dump view. Deliberately narrow: no
// triage, archive, delegate, timed scheduling or capture here.

const TRAY_ORDER = GROUPS.map(group => group.key);
const TRAY_ROWS = 5;
const TRAY_PREVIEW = 3;
const TRAY_OPEN_KEY = 'ta3-bd-tray-open'; // per device, not per account: it is a view preference

let trayExpanded = null; // read lazily; an unavailable localStorage just means "collapsed"
let trayShowAll = false;

function isTrayExpanded() {
  if (trayExpanded === null) {
    try { trayExpanded = localStorage.getItem(TRAY_OPEN_KEY) === '1'; } catch { trayExpanded = false; }
  }
  return trayExpanded;
}

function toggleTray() {
  trayExpanded = !isTrayExpanded();
  if (!trayExpanded) trayShowAll = false;
  try { localStorage.setItem(TRAY_OPEN_KEY, trayExpanded ? '1' : '0'); } catch { /* remembered for this page only */ }
  renderTray();
}

function showAllTray() {
  trayShowAll = true;
  renderTray();
}

/** The calendar date a target is labelled with — the same derivation as
 *  planning-continuity-ui.js's taskDateHint (its scheduled date, else its start
 *  date in its own zone, else its dateKey). */
function trayDateHint(target) {
  let scheduled = null;
  try { scheduled = window.PlanAuthority.scheduledDateForTarget(target, ''); } catch { scheduled = null; }
  if (scheduled) return scheduled;
  return Number.isFinite(target.startMs)
    ? localPlanDate(target.startMs, target.timezone || resolveAccountingTimezone())
    : target.dateKey || '';
}

/** Today and Tomorrow as the tray offers them. Tomorrow is offered ONLY when
 *  scheduling its labelled date provably lands on next(current()) — otherwise the
 *  label could promise a day the Schedule path would not write to. */
function trayDays() {
  const authority = window.PlanAuthority;
  let today = null;
  try { today = authority ? authority.current() : null; } catch { today = null; }
  if (!today?.id) return { today: null, tomorrow: null };
  let tomorrow = null;
  try {
    const next = authority.next(today);
    const date = trayDateHint(next);
    const resolved = date ? authority.dayForScheduledDate(date, '') : null;
    if (next?.id && resolved?.ok && resolved.target?.id === next.id) tomorrow = { target: next, date };
  } catch { tomorrow = null; }
  return { today: { target: today, date: trayDateHint(today) }, tomorrow };
}

function trayButtonHtml(kind, item, days, day) {
  const label = kind === 'today' ? 'Today' : 'Tomorrow';
  const date = formatDateKey(day.date);
  return `<button type="button" class="btn sm bdt-btn" data-bdt-id="${escapeHtml(item.id)}" data-bdt-today="${escapeHtml(days.today.target.id)}" data-bdt-target="${escapeHtml(day.target.id)}" data-bdt-date="${escapeHtml(day.date)}" onclick="window.BrainDumpUI.trayPlace(this,'${kind}')">${label}${date ? ` · ${escapeHtml(date)}` : ''}</button>`;
}

function trayRowHtml(item, days) {
  const quadrant = quadrantOf(item);
  // Same rule as the Brain Dump view: never offer a second promotion while the
  // first one's outcome is unknown.
  const actions = promotionPending(item.id)
    ? '<span class="bdt-pending">Still confirming…</span>'
    : `${days.today ? trayButtonHtml('today', item, days, days.today) : ''}${days.tomorrow ? trayButtonHtml('tomorrow', item, days, days.tomorrow) : ''}`;
  return `
    <li class="bdt-row" data-bdt-row="${escapeHtml(item.id)}">
      <div class="bdt-text">${escapeHtml(item.text)}</div>
      <div class="bdt-meta"><span class="bdt-chip">${escapeHtml(groupOf(quadrant)?.name || '')}</span>${actions}</div>
    </li>`;
}

function trayOrder(triaged) {
  // Array#sort is stable, so the model's canonical createdAt order holds within a quadrant.
  const rank = item => { const i = TRAY_ORDER.indexOf(quadrantOf(item)); return i < 0 ? TRAY_ORDER.length : i; };
  return triaged.slice().sort((a, b) => rank(a) - rank(b));
}

export function renderTray() {
  const section = typeof document !== 'undefined' ? document.getElementById('bd-plan-tray') : null;
  if (!section) return;
  let all = {};
  try { all = repository().listAllRaw(); } catch { all = {}; }
  const untriaged = untriagedCaptures(all);
  const triaged = triagedCaptures(all);
  if (!untriaged.length && !triaged.length) {
    section.hidden = true;
    section.innerHTML = '';
    return;
  }
  const expanded = isTrayExpanded();
  const toTriage = untriaged.length ? ` · ${untriaged.length} new to sort` : '';
  let body = '';
  if (expanded) {
    const days = trayDays();
    const ordered = trayOrder(triaged);
    const shown = trayShowAll ? ordered : ordered.slice(0, TRAY_ROWS);
    const more = ordered.length > shown.length
      ? `<button type="button" class="btn sm ghost bdt-more" onclick="window.BrainDumpUI.showAllTray()">Show all (${ordered.length})</button>` : '';
    const preview = untriaged.length ? `
      <div class="bdt-untriaged">
        <ul class="bdt-preview">${untriaged.slice(0, TRAY_PREVIEW).map(item => `<li>${escapeHtml(item.text)}</li>`).join('')}</ul>
        <button type="button" class="btn sm ghost bdt-more" onclick="showView('braindump')">${untriaged.length} new to sort</button>
      </div>` : '';
    body = `
      <div class="bdt-body">
        ${shown.length ? `<ul class="bdt-list">${shown.map(item => trayRowHtml(item, days)).join('')}</ul>` : ''}
        ${more}${preview}
      </div>`;
  }
  section.hidden = false;
  section.innerHTML = `
    <button type="button" class="bdt-head" aria-expanded="${expanded}" onclick="window.BrainDumpUI.toggleTray()">
      <span>Brain Dump · ${triaged.length} to plan${toTriage}</span><span class="bdt-caret" aria-hidden="true">${expanded ? '▾' : '▸'}</span>
    </button>${body}`;
}

/** Today / Tomorrow from the tray. Midnight guard: the button carries the day it
 *  was rendered for; if that is no longer the day the tap would write to, nothing
 *  is written and the tray is redrawn with the real days. */
async function trayPlace(button, kind) {
  const { bdtId: id, bdtToday: renderedToday, bdtTarget: renderedTarget, bdtDate: renderedDate } = button?.dataset || {};
  if (!id || promotionPending(id)) return;
  const days = trayDays();
  const day = kind === 'today' ? days.today : days.tomorrow;
  if (days.today?.target.id !== renderedToday || day?.target.id !== renderedTarget || day?.date !== renderedDate) {
    notify('The day just changed — check where this goes.');
    renderTray();
    return;
  }
  // No await between the guard and these calls: the promotion resolves its
  // target synchronously, in the same tick the guard checked.
  if (kind === 'today') { await doToday(id); return; }
  const result = await scheduleTo(id, { dateKey: renderedDate });
  reportPromotionOutcome(result, 'Added to tomorrow\'s plan.', id);
}

if (typeof window !== 'undefined') {
  window.BrainDumpUI = { render, capture, openNew, sortInto, showAll, toggleMore, toggleHandoff, toggleHandled, doToday, toggleSchedule, confirmSchedule, archive, delegate, toggleHandledEdit, saveHandledEdit, settleConflict, reopen, openInPlan, renderTray, toggleTray, showAllTray, trayPlace };
  // My Day's plan surfaces refresh on every authoritative plan change; the tray's
  // day labels and Tomorrow availability depend on that same state.
  globalThis.refreshBrainDumpTray = renderTray;
  // A different account's cache becoming active (sign-in/out, a direct switch) must
  // re-render so nothing drawn from the previous account's captures lingers — the
  // same reasoning commitments-sync.js documents for refreshCommitmentSurfaces.
  // `id`/`record`, when present, are brain-dump-sync.js's onRemoteChange payload
  // (a merge actually changed something for that capture) — the trigger for
  // reconcilePromotionClaim (FIX FIRST round 3). Absent on a plain re-render
  // call (e.g. onRebind, which has no single capture in mind).
  globalThis.refreshBrainDumpSurfaces = (id, record) => {
    if (id) maybeReconcile(id, record);
    else settleAllOutstandingClaims(); // a (re)bind: the account's cache just became active
    if (document.getElementById('view-braindump')?.classList.contains('active')) render({ anchored: true });
    else renderTray(); // the tray is on My Day: a remote change or account switch must reach it too
  };
  window.addEventListener('online', () => globalThis.refreshBrainDumpSurfaces());
  window.addEventListener('offline', () => { if (document.getElementById('view-braindump')?.classList.contains('active')) render({ anchored: true }); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') globalThis.refreshBrainDumpSurfaces();
  });
  // A bind/hydration may already have happened before this module evaluated.
  globalThis.refreshBrainDumpSurfaces();
}
