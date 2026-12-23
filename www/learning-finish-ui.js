// learning-finish-ui.js — TASK-102 (L4a, DECISIONS #71). Finishing a Learning Session: what was achieved with proof, what was hard,
// what is still unclear, then Done or Continue for the plan step. Created and called by learning-ui.js; the rules are in learning-outcome.js.
//
// Display and learning data only. It never writes an entry, a timer, a plan item or an accounting operation, and it opens only after
// Focus has logged the run. It writes the session's outcome (LearningSync.recordOutcome: once for the account, never over another
// one), the plan step when the owner pressed Done (completeStep), and what is typed until then, in this account's slot on this device.
//
// A kept reflection: { state, waiting, title, rows: [{ objective, proof }], hard, unclear, decision?, step?, outcome?, at }
//   open     being written, or skipped            sending  the owner pressed Done or Continue; retried until the account answers
//   refused  the account already had another outcome, or the session is gone; kept until the owner discards it
import { completeStep } from './learning-plan-model.js';
import { FIELD_LIMITS, buildOutcome, outcomeProblem, sameOutcome } from './learning-outcome.js';
import { recordLearningPlanStepCompleted } from './life-ledger-runtime.js';
import { lifeLedgerSyncBridge } from './life-ledger-sync-bridge.js';
import { appRoomOwner } from './personal-day-boundary-repository.js';

/** The four product defaults of TASK-102. Proposals: the owner may change each one here. */
export const LEARNING_FINISH_DEFAULTS = Object.freeze({
  opensAfterRun: true,       // 1. the sheet opens when the session's Focus run reaches its end (never on Exit)
  canSkip: true,             // 2. "Not now" and Esc close it; the row then says "Reflection waiting"
  recordsStepHistory: false, // 3. Done writes no `plan_step_completed` event, so nothing reaches the Life Ledger or Obsidian (L4b)
  voice: true,               // 4. a microphone button at each box, using the app's voice input
});
export const FINISH_KEY = 'ta3-learning-finish';
export const MAX_KEPT = 20;
const SLOW_MS = 6000;

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
export const hasText = record => !!(record?.hard?.trim() || record?.unclear?.trim() || record?.rows?.some(row => row.proof?.trim()));

/** The reflections kept on this device, per account. Every call names the room, so nothing is read or written for another account. */
export function createFinishStore(storage = globalThis.localStorage) {
  const slot = room => `${FINISH_KEY}:${room}`;
  const readable = record => record && typeof record === 'object' && Array.isArray(record.rows) && record.rows.every(row => typeof row?.objective === 'string' && typeof row.proof === 'string');
  function all(room) {
    if (!room) return {};
    try {
      const stored = JSON.parse(storage.getItem(slot(room)));
      return stored?.v === 1 && stored.records ? Object.fromEntries(Object.entries(stored.records).filter(([, record]) => readable(record))) : {};
    } catch { return {}; }
  }
  /** False when this device cannot keep it: no space, or already MAX_KEPT others with text. Text is never dropped for new text. */
  function put(room, id, record) {
    if (!room) return false;
    const records = all(room);
    delete records[id];
    const others = Object.keys(records);
    if (others.length >= MAX_KEPT) {
      const empty = others.filter(other => records[other].state === 'open' && !hasText(records[other])).sort((a, b) => (records[a].at || 0) - (records[b].at || 0))[0];
      if (!empty) return false;
      delete records[empty];
    }
    try { storage.setItem(slot(room), JSON.stringify({ v: 1, records: { ...records, [id]: record } })); return true; } catch { return false; }
  }
  function remove(room, id) {
    const records = all(room);
    if (!(id in records)) return;
    delete records[id];
    try {
      if (Object.keys(records).length) storage.setItem(slot(room), JSON.stringify({ v: 1, records })); else storage.removeItem(slot(room));
    } catch { /* it stays, and is settled again on the next connection */ }
  }
  return { all, get: (room, id) => all(room)[id] ?? null, put, remove };
}

/* global document, setTimeout, clearTimeout, navigator, voiceRecognition, startVoiceLog */
export function createLearningFinish({
  sessions, plans, titleOf, safeUrl, refresh, isTiming = () => false, minutesLogged = () => 0,
  store = createFinishStore(), owner = appRoomOwner, sync = () => globalThis.LearningSync, now = () => Date.now(),
  toast = text => globalThis.showToast?.(text), defaults = LEARNING_FINISH_DEFAULTS, slowMs = SLOW_MS,
} = {}) {
  let dialog = null;
  let shown = null;          // the reflection on screen: { room, id, record, mode, unkept }
  let opener = 0;            // which of the session's buttons opened the sheet
  const sending = new Map(); // `${room}/${id}` -> promise: the SDK keeps an offline write, so a second one must not be started

  const readSession = id => { try { return sessions.getSession(id); } catch { return null; } };
  const isShown = (room, id) => !!dialog?.open && shown?.room === room && shown.id === id;

  // ── the plan step ──
  function stepNow({ planId, stepId } = {}) {
    try {
      const plan = planId && plans.getPlan(planId);
      const step = plan && plan.phases.flatMap(phase => phase.lessons).flatMap(lesson => lesson.steps).find(item => item.id === stepId);
      return step ? { plan, step } : null;
    } catch { return null; }
  }
  /** Ticks the step once: one that is already done, here or on another device, is left as it is. Throws when it cannot be saved. */
  function finishStep(where) {
    const found = stepNow(where);
    if (!found) return 'gone';
    if (found.step.completed) return 'done';
    const saved = plans.savePlan(completeStep(found.plan, where.stepId));
    globalThis.refreshLearningPlansFromSync?.();
    if (defaults.recordsStepHistory) {
      recordLearningPlanStepCompleted(saved, where.stepId);
      lifeLedgerSyncBridge.writeOutboxSnapshotIfEnabled().catch(() => {});
    }
    return 'done';
  }

  // ── saving ──
  /** Sends one reflection. Keeps it on this device until the account has answered, whatever happens in between. */
  function send(room, id, record) {
    const key = `${room}/${id}`;
    if (sending.has(key)) return sending.get(key);
    const run = (async () => {
      let status = 'unavailable', error = null;
      try { ({ status } = await sync().recordOutcome(id, record.outcome)); } catch (reason) { status = 'failed'; error = reason; }
      settle(room, id, record, status, error);
      return status;
    })().finally(() => sending.delete(key));
    sending.set(key, run);
    return run;
  }
  function settle(room, id, record, status, error) {
    if (owner() !== room) return; // another account is here now: it stays in its own slot, and is sent when that account is back
    const visible = isShown(room, id);
    if (status === 'recorded') {
      let step = null;
      try { step = record.decision === 'done' ? finishStep(record.step) : null; } catch (reason) {
        console.warn('[learning-finish] the plan step was not saved', reason);
        if (visible) renderSending('Your reflection is recorded, but the plan step could not be marked done on this device. Try again.', true);
        return; // still "sending": the next try finds the same outcome and only has the step left
      }
      store.remove(room, id);
      if (visible) close();
      toast(step === 'done' ? 'Session finished. The plan step is done.' : step === 'gone' ? 'Session finished. Its plan step no longer exists.' : 'Session finished. The plan step stays open.');
    } else if (status === 'exists' || status === 'missing') {
      const next = { ...record, state: 'refused' };
      store.put(room, id, next);
      if (visible) { shown.record = next; renderResult(); } else toast('Your reflection was not recorded: this session was finished or deleted on another device. Your text is kept with the task.');
    } else if (status === 'failed' && /permission|too.large/i.test(`${error?.code} ${error?.message}`)) {
      // A refusal: nothing was written, so the text can be changed again.
      const next = { ...record, state: 'open', waiting: true };
      const kept = store.put(room, id, next);
      if (visible) { shown.record = next; renderForm(); say(`Not saved: the account refused it. Your text is ${kept ? 'kept on this device' : 'still here'}. Try again later.`, true); }
    } else if (visible) renderSending('Not recorded yet. It is kept on this device and sent when the connection is back.', true);
    refresh();
  }
  /** Reflections saved while there was no connection. Called on every connection and once at start. */
  function sendWaiting() {
    const room = owner();
    return Promise.all(Object.entries(store.all(room)).filter(([, record]) => record.state === 'sending' && record.outcome).map(([id, record]) => send(room, id, record)));
  }

  // ── what the owner typed ──
  /** The status line is beside the buttons, so a message that answers one of them is brought into view. A message while typing is not. */
  const say = (text, alarm = false, typing = false) => {
    const line = dialog.querySelector('[data-finish-status]');
    line.textContent = text; line.classList.toggle('is-alarm', alarm);
    if (alarm && !typing) line.closest('.finish-end, dialog').scrollIntoView?.({ block: 'end' });
  };
  /** The rows of the form: the session's objectives (a basic session has its title), with what was typed for each. Text for an objective
   *  that is no longer in the session stays as its own row. */
  function rowsFor(session, record) {
    const objectives = session.objectives.length ? session.objectives : [titleOf(session)], typed = [...(record?.rows || [])];
    const rows = objectives.map(objective => {
      const at = typed.findIndex(row => row.objective === objective);
      return { objective, proof: at < 0 ? '' : typed.splice(at, 1)[0].proof };
    });
    return [...rows, ...typed.filter(row => row.proof.trim())];
  }
  function collect() {
    const value = name => dialog.querySelector(`[data-finish-field="${name}"]`).value;
    return { ...shown.record, at: now(), hard: value('hard'), unclear: value('unclear'),
      rows: shown.record.rows.map((row, i) => ({ objective: row.objective, proof: dialog.querySelector(`[data-finish-proof="${i}"]`).value })) };
  }
  function keep(changes = {}) {
    if (owner() !== shown.room) { reset(); return false; }
    shown.record = { ...collect(), ...changes };
    shown.unkept = !store.put(shown.room, shown.id, shown.record);
    return !shown.unkept;
  }
  const UNKEPT = 'This device has no room to keep this text. Save it before you close.';
  function onInput() {
    if (shown?.mode !== 'form') return;
    const kept = keep();
    if (!shown) return;
    showStates();
    say(kept ? '' : UNKEPT, !kept, true);
  }

  // ── the sheet ──
  const mic = (field, label) => (!defaults.voice || !(globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition) || typeof startVoiceLog !== 'function' ? ''
    : `<button type="button" class="voice-btn" data-finish-voice="${field}" aria-label="Speak: ${escape(label)}">🎤</button>`);
  const box = (id, label, hint, value, attribute, limit, rows, name) => `<div class="finish-field"><label for="${id}">${label}</label>`
    + `<p class="learning-note-line" id="${id}-hint">${hint}</p><div class="finish-box"><textarea id="${id}" ${attribute} rows="${rows}" maxlength="${limit}" aria-describedby="${id}-hint">${escape(value)}</textarea>${mic(id, name)}</div></div>`;
  const linked = text => text.split(/(\s+)/).map(word => {
    const url = /^https?:\/\//i.test(word) ? safeUrl(word) : null;
    return url ? `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(word)}<span class="sr-only"> (opens in a new tab)</span></a>` : escape(word);
  }).join('');
  /** A recorded or typed outcome, to read. All of it is untrusted text. */
  function outcomeHtml(outcome) {
    if (!outcome) return '';
    if (typeof outcome !== 'object') return `<p>${linked(String(outcome))}</p>`;
    const list = (title, entries) => (Array.isArray(entries) && entries.length ? `<h4>${title}</h4><ul>${entries.map(entry => `<li>${linked(String(entry))}</li>`).join('')}</ul>` : '');
    return (outcome.summary ? `<p>${linked(String(outcome.summary))}</p>` : '') + list('Achieved, with proof', outcome.evidence) + list('Hard', outcome.difficulties)
      + (list('Still open', outcome.gaps) || '<p>Nothing was left open.</p>');
  }
  function frame(heading, body, { skip = false } = {}) {
    const planTitle = stepNow(shown.record.step)?.plan.title || '';
    dialog.innerHTML = `<header class="finish-head"><h2 id="learning-finish-title" tabindex="-1">${heading}</h2>`
      + `<button type="button" class="btn" data-finish="close">${skip ? 'Not now' : 'Close'}</button></header>`
      + `<p class="learning-line"><strong>${escape(shown.record.title)}</strong>${planTitle ? ` · ${escape(planTitle)}` : ''}</p>${body}`;
    dialog.querySelector('h2').focus({ preventScroll: true });
    dialog.scrollTop = 0;
  }
  function showStates() {
    shown.record.rows.forEach((row, i) => {
      const state = dialog.querySelector(`[data-finish-state="${i}"]`), achieved = !!row.proof.trim();
      state.dataset.achieved = achieved;
      state.innerHTML = `<span aria-hidden="true">${achieved ? '✓' : '○'}</span> ${achieved ? 'Achieved' : 'Not shown yet'}`;
    });
  }
  function renderForm() {
    shown.mode = 'form';
    const { record, id } = shown, found = stepNow(record.step), minutes = minutesLogged(id);
    const rows = record.rows.map((row, i) => `<li><p class="finish-objective" id="finish-objective-${i}">${escape(row.objective)}</p>`
      + `<p class="finish-state" data-finish-state="${i}"></p><div class="finish-box"><textarea id="finish-proof-${i}" data-finish-proof="${i}" rows="2" maxlength="${FIELD_LIMITS.proof}"`
      + ` aria-label="Proof for: ${escape(row.objective)}" placeholder="What shows it? Text or a link"></textarea>${mic(`finish-proof-${i}`, `proof for ${row.objective}`)}</div></li>`).join('');
    const ask = found && !found.step.completed;
    frame('Finish session', `${minutes ? `<p class="learning-line">${minutes} min logged. Your time is safe whatever you do here.</p>` : ''}`
      + `<form novalidate><h3>What did you achieve?</h3><p class="learning-note-line">It counts as achieved when you add proof.</p><ul class="finish-objectives">${rows}</ul>`
      + box('finish-hard', 'What was hard?', 'Optional', record.hard, 'data-finish-field="hard"', FIELD_LIMITS.text, 2, 'what was hard')
      + box('finish-unclear', 'What is still unclear?', 'Optional. One per line. Your next session starts from these.', record.unclear, 'data-finish-field="unclear"', FIELD_LIMITS.text, 2, 'what is still unclear')
      + `<div class="finish-end">${ask ? `<h3>Is this plan step finished?</h3><p class="learning-line">${escape(found.step.title)}</p>`
        : found ? '<p class="learning-line">The plan step is already done.</p>' : '<p class="learning-line">Its plan step is not on this device, so it is not changed.</p>'}`
      + '<p class="finish-status" data-finish-status role="status"></p>'
      + `<div class="finish-actions">${ask ? '<button type="button" class="btn primary" data-finish="done">Done: mark the step done</button><button type="button" class="btn" data-finish="continue">Continue: keep the step open</button>'
        : '<button type="button" class="btn primary" data-finish="continue">Save</button>'}</div></div></form>`, { skip: true });
    // As a value, not as markup: a leading line break would be lost in a textarea's HTML.
    record.rows.forEach((row, i) => { dialog.querySelector(`[data-finish-proof="${i}"]`).value = row.proof; });
    for (const name of ['hard', 'unclear']) dialog.querySelector(`[data-finish-field="${name}"]`).value = record[name];
    showStates();
  }
  function renderSending(text, again = false) {
    shown.mode = 'sending';
    frame('Saving your reflection', `<p class="finish-status" data-finish-status role="status">${escape(text)}</p><div class="finish-recorded">${outcomeHtml(shown.record.outcome)}</div>`
      + (again ? '<div class="finish-actions"><button type="button" class="btn primary" data-finish="again">Try again</button></div>' : ''));
  }
  /** The recorded outcome to read and, when this device's own text was refused, that text beside it. */
  function renderResult() {
    shown.mode = 'result';
    const outcome = readSession(shown.id)?.outcome, mine = shown.record.state === 'refused' && hasText(shown.record);
    const recorded = outcome ? `<section class="finish-recorded">${mine ? '<h3>Recorded for this session</h3>' : ''}${outcomeHtml(outcome)}</section>` : '';
    frame(mine ? 'Your text was not recorded' : 'Session finished', (mine ? `<p class="learning-line">${outcome ? 'This session was already finished on another device, and a recorded outcome does not change.' : 'This session no longer exists. It was deleted on another device.'}`
      + ' Your text is kept here until you discard it.</p>' : '') + recorded
      + (mine ? `<section class="finish-recorded"><h3>Your text</h3>${outcomeHtml(buildOutcome(shown.record))}</section><p class="finish-status" data-finish-status role="status"></p>`
        + '<div class="finish-actions"><button type="button" class="btn primary" data-finish="copy">Copy my text</button><button type="button" class="btn danger" data-finish="discard">Discard my text</button></div>' : ''));
  }

  function build() {
    if (dialog?.isConnected) return;
    dialog = document.createElement('dialog');
    dialog.id = 'learning-finish'; dialog.className = 'daily-routine-dialog learning-finish'; dialog.setAttribute('aria-labelledby', 'learning-finish-title');
    dialog.addEventListener('input', onInput);
    dialog.addEventListener('click', onClick);
    dialog.addEventListener('submit', event => event.preventDefault());
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    document.body.append(dialog);
  }
  function show(room, id, record) {
    build();
    shown = { room, id, record, mode: '', unkept: false };
    if (!dialog.open) dialog.showModal();
  }
  /** Opens the sheet for one session, in the state it is in. */
  /** The buttons that open this session's sheet: one on the home card, one on the row in My Day. */
  const openers = id => [...document.querySelectorAll('[data-learning-finish]')].filter(button => button.dataset.learningFinish === id);
  function open(id) {
    if (typeof document !== 'undefined') opener = Math.max(0, openers(id).indexOf(document.activeElement));
    const room = owner(), session = readSession(id), record = store.get(room, id);
    if (!room || (!session && !record)) { toast('This session is not on this device yet. Try again when it has arrived.'); return; }
    if (record?.state === 'refused' || session?.outcome || !session) {
      show(room, id, record?.state === 'refused' || !session ? { ...record, state: 'refused' } : { title: titleOf(session), rows: [], step: { planId: session.learningPlanId, stepId: session.stepId } });
      renderResult();
    } else if (record?.state === 'sending') {
      show(room, id, record); sendShown();
    } else if (isTiming(id)) toast('Time is still running on this task. End it first, so that it is logged.');
    else {
      show(room, id, { state: 'open', waiting: !!record?.waiting, title: titleOf(session), rows: rowsFor(session, record), hard: record?.hard || '', unclear: record?.unclear || '',
        step: { planId: session.learningPlanId, stepId: session.stepId }, at: now() });
      renderForm();
    }
  }
  function sendShown() {
    const { room, id, record } = shown;
    renderSending('Saving…');
    const slow = setTimeout(() => { if (isShown(room, id) && shown.mode === 'sending') renderSending('No connection. Your reflection is kept on this device and recorded when you are back online. The plan step changes then too.'); }, slowMs);
    return send(room, id, record).finally(() => clearTimeout(slow));
  }
  function save(decision) {
    if (owner() !== shown.room) { reset(); return; }
    const typed = collect(), outcome = buildOutcome(typed), problem = outcomeProblem(outcome);
    if (problem) { keep(); say(problem, true); return; }
    keep({ state: 'sending', waiting: true, decision, outcome: { ...outcome, recordedAt: now(), recordedBy: 'app' } });
    sendShown();
  }
  function stopVoice() { try { voiceRecognition?.abort(); } catch { /* it was not listening */ } }
  /** Closing never loses text. A form that is closed unsaved is a skipped one: the row says that its reflection is waiting. */
  function close() {
    if (shown?.mode === 'form') {
      if (!defaults.canSkip) { say('Choose Done or Continue to finish this session.', true); return; }
      stopVoice();
      const kept = keep({ waiting: true });
      if (!shown) return;
      if (!kept && hasText(shown.record) && !globalThis.confirm('This text cannot be kept on this device. Close and lose it?')) { say(UNKEPT, true); return; }
    }
    const id = shown?.id;
    shown = null; dialog.close(); dialog.replaceChildren();
    refresh();
    giveKeyboardBack(id, 10);
  }
  /** The browser gives the keyboard back to the button that opened the sheet, but My Day draws that row again, now or a moment later. */
  function giveKeyboardBack(id, tries) {
    if (typeof document === 'undefined' || dialog?.open || document.getElementById('focus-overlay')?.classList.contains('open')) return;
    if (document.activeElement === document.body) openers(id)[opener]?.focus({ preventScroll: true });
    if (tries) setTimeout(() => giveKeyboardBack(id, tries - 1), 60);
  }
  function copy() {
    const { rows, hard, unclear } = shown.record;
    const text = [...rows.filter(row => row.proof.trim()).map(row => `${row.objective}: ${row.proof}`), hard && `Hard: ${hard}`, unclear && `Unclear: ${unclear}`].filter(Boolean).join('\n');
    Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => say('Copied.'), () => say('Copying was refused. Select the text above instead.', true));
  }
  function listen(button) {
    const target = dialog.querySelector(`#${button.dataset.finishVoice}`);
    startVoiceLog({ button, say, text(heard) {
      if (!target.isConnected) return;
      target.value = `${target.value}${target.value.trim() ? ' ' : ''}${heard}`.slice(0, target.maxLength);
      onInput(); target.focus();
      if (shown && !shown.unkept) say('Added. You can edit it before you save.');
    } });
  }
  function onClick(event) {
    const button = event.target.closest?.('button');
    if (!button || !shown) return;
    if (button.dataset.finishVoice) { listen(button); return; }
    const action = button.dataset.finish;
    if (action === 'close') close();
    else if (action === 'done' || action === 'continue') { stopVoice(); save(action); }
    else if (action === 'again') sendShown();
    else if (action === 'copy') copy();
    else if (action === 'discard' && globalThis.confirm('Discard your text for this session? This cannot be undone.')) { store.remove(shown.room, shown.id); close(); }
  }

  /** Focus has logged a run that reached its end. The row says so from now on, whether or not the sheet can open. */
  function runEnded(id) {
    const room = owner(), session = readSession(id), record = store.get(room, id);
    if (!room || !session || session.outcome || (record && record.state !== 'open')) return;
    store.put(room, id, { state: 'open', title: titleOf(session), rows: rowsFor(session, record), hard: '', unclear: '', ...record, waiting: true, at: now() });
    refresh();
    if (!defaults.opensAfterRun) return;
    // Never take the keyboard from something the owner is writing elsewhere, or cover another dialog.
    const at = document.activeElement, writing = at?.matches?.('input, textarea, select, [contenteditable="true"]') && !at.closest('#focus-overlay');
    if (writing || document.querySelector('dialog[open]')) toast('Focus session finished. Choose Finish session on its task to say what you achieved.');
    else open(id);
  }
  /** A session changed on another device or in another tab. A reflection whose session is finished now can no longer be saved. */
  function refreshFromSync() {
    const room = owner();
    for (const [id, record] of Object.entries(store.all(room))) {
      const outcome = record.state === 'open' && readSession(id)?.outcome;
      if (!outcome) continue;
      if (!hasText(record)) store.remove(room, id);
      else {
        store.put(room, id, { ...record, state: 'refused' });
        if (!isShown(room, id)) toast('This session was finished on another device. Your text is kept with the task.');
      }
    }
    if (!dialog?.open || shown?.mode !== 'form' || shown.room !== room || !readSession(shown.id)?.outcome) return;
    const typed = collect(), same = sameOutcome(readSession(shown.id).outcome, buildOutcome(typed));
    shown.record = { ...typed, state: same ? 'open' : 'refused' };
    if (same) store.remove(room, shown.id);
    renderResult();
  }
  /** The signed-in account changed (storage.js). What was typed is already in its own account's slot. */
  function reset() {
    stopVoice();
    shown = null;
    if (dialog?.open) dialog.close();
    dialog?.replaceChildren();
  }

  if (typeof document !== 'undefined') {
    // While the sheet is open, keys belong to it: the page's own shortcuts (Esc leaves Focus, L opens the log) must not run behind it.
    globalThis.addEventListener('keydown', event => { if (dialog?.open) event.stopPropagation(); }, true);
  }
  return { open, runEnded, refreshFromSync, sendWaiting, reset,
    /** 'open' | 'sending' | 'refused' | null, for the row. */
    stateOf(id) { const record = store.get(owner(), id); return record && (record.state !== 'open' || record.waiting || hasText(record)) ? record.state : null; } };
}
