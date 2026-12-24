// learning-finish-ui.js — TASK-102 (L4a, DECISIONS #71). Finishing a Learning Session: what was achieved with proof, what was hard,
// what is still unclear, then Done or Continue for the plan step. Created and called by learning-ui.js; the rules are in learning-outcome.js.
//
// It never writes an entry, a timer, a plan item or an accounting operation, and it opens only after
// Focus has logged the run. It writes the session's outcome (LearningSync.recordOutcome: once for the account, never over another
// one), the plan step and its history event when the owner pressed Done, and what is typed until then, in this account's slot on this device.
//
// A kept reflection: { state, waiting, title, rows: [{ objective, proof }], hard, unclear, decision?, step?, outcome?, at }
//   open     being written, or skipped            sending  the owner pressed Done or Continue; retried until the account answers
//   refused  the account already had another outcome, or the session is gone; kept until the owner discards it
//   history  recorded and the step is done, but its Life history event is not written yet; holds no text, retried on every connection and start
import { completeStep } from './learning-plan-model.js';
import { FIELD_LIMITS, buildOutcome, outcomeProblem, sameOutcome } from './learning-outcome.js';
import { recordLearningPlanStepCompleted } from './life-ledger-runtime.js';
import { lifeLedgerSyncBridge } from './life-ledger-sync-bridge.js';
import { appRoomOwner } from './personal-day-boundary-repository.js';

/** The four product defaults of TASK-102. Proposals: the owner may change each one here. */
export const LEARNING_FINISH_DEFAULTS = Object.freeze({
  opensAfterRun: true,       // 1. the sheet opens when the session's Focus run reaches its end (never on Exit)
  canSkip: true,             // 2. "Not now" and Esc close it; the row then says "Reflection waiting"
  recordsStepHistory: true,  // 3. Done writes the `plan_step_completed` event of a tick in Learning Plans (same key, no reflection text)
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
    const text = JSON.stringify({ v: 1, records: { ...records, [id]: record } });
    try { storage.setItem(slot(room), text); return storage.getItem(slot(room)) === text; } catch { return false; } // kept only when it can be read back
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

/* global document, getComputedStyle, setTimeout, clearTimeout, navigator, voiceRecognition, startVoiceLog */
export function createLearningFinish({
  sessions, plans, titleOf, safeUrl, refresh, isTiming = () => false, minutesLogged = () => 0,
  store = createFinishStore(), owner = appRoomOwner, sync = () => globalThis.LearningSync, now = () => Date.now(),
  toast = text => globalThis.showToast?.(text), defaults = LEARNING_FINISH_DEFAULTS, slowMs = SLOW_MS,
} = {}) {
  let dialog = null;
  let shown = null;          // the reflection on screen: { room, id, record, mode, unkept }
  let opener = 0;            // which of the session's buttons opened the sheet
  let place = null;          // where the keyboard and the scroll were at the last Escape that must not close the sheet
  let queued = null;         // { room, id }: a run that ended while something else was on screen; its sheet opens when that is closed
  const sending = new Map(); // `${room}/${id}` -> promise: the SDK keeps an offline write, so a second one must not be started
  const unkeptHistory = new Map(); // the same key -> a `history` record this device had no room for

  const readSession = id => { try { return sessions.getSession(id); } catch { return null; } };
  const isShown = (room, id) => shown?.room === room && shown.id === id; // also in the moment between a close by the browser and comeBack
  /** Whether this device holds exactly this record, so that it is sent later without the sheet. Tries once more to keep it. */
  const holds = (room, id, record) => JSON.stringify(store.get(room, id)) === JSON.stringify(record) || store.put(room, id, record);
  const typedIn = record => JSON.stringify([record?.rows, record?.hard, record?.unclear]);
  /** Whether at least the typed text is on this device, in whatever state. */
  const holdsText = (room, id, record) => typedIn(store.get(room, id)) === typedIn(record) || store.put(room, id, record);

  // ── the plan step ──
  function stepNow({ planId, stepId } = {}) {
    try {
      const plan = planId && plans.getPlan(planId);
      const step = plan && plan.phases.flatMap(phase => phase.lessons).flatMap(lesson => lesson.steps).find(item => item.id === stepId);
      return step ? { plan, step } : null;
    } catch { return null; }
  }
  /** Ticks the step once: one that is already done, here or on another device, is left as it is. Throws when it cannot be saved.
   *  The time of the tick is kept first, so that after a crash the event is written for this tick and never for someone else's. */
  function finishStep(room, id, record) {
    const where = record.step, found = stepNow(where);
    if (!found) return 'gone';
    let tickedAt = record.tickedAt;
    if (!found.step.completed) {
      tickedAt = new Date(now()).toISOString();
      store.put(room, id, { ...record, tickedAt });
      plans.savePlan(completeStep(found.plan, where.stepId, { clock: () => tickedAt }));
      globalThis.refreshLearningPlansFromSync?.();
    }
    if (!defaults.recordsStepHistory || writeHistory(where, tickedAt)) return 'done';
    const left = { state: 'history', title: record.title, rows: [], step: where, tickedAt, at: now() };
    store.remove(room, id); // the text is recorded; without it there is more room
    if (!store.put(room, id, left)) unkeptHistory.set(`${room}/${id}`, left);
    return 'history';
  }
  /** The event a tick in Learning Plans writes: same type, key and fields, so it exists once whoever writes it. False when it has to be tried again. */
  function writeHistory(where, tickedAt) {
    const found = stepNow(where);
    if (!found?.step.completed || Date.parse(found.step.completedAt) !== Date.parse(tickedAt)) return true; // reopened, or ticked elsewhere since
    try { recordLearningPlanStepCompleted(found.plan, where.stepId); } catch (error) { console.warn('[learning-finish] the Life history event was not saved', error); return false; }
    lifeLedgerSyncBridge.writeOutboxSnapshotIfEnabled().catch(() => {});
    globalThis.renderDailyRoutines?.(); // a daily learning routine is done by this event
    return true;
  }
  const historyLeft = (room, id) => { const record = store.get(room, id); return record?.state === 'history' ? record : unkeptHistory.get(`${room}/${id}`) ?? null; };
  /** True when nothing is left to write for this session. */
  function retryHistory(room, id) {
    const left = historyLeft(room, id);
    if (left && defaults.recordsStepHistory && !writeHistory(left.step, left.tickedAt)) return false;
    if (left) { unkeptHistory.delete(`${room}/${id}`); if (store.get(room, id)?.state === 'history') store.remove(room, id); }
    return true;
  }

  // ── saving ──
  /** Sends one reflection. Keeps it on this device until the account has answered, whatever happens in between. */
  function send(room, id, record) {
    const key = `${room}/${id}`;
    if (sending.has(key)) return sending.get(key);
    const run = (async () => {
      let status = 'unavailable', error = null;
      // Twice: an answer to a try from before an account change is "unavailable", although this account is back and can be asked now.
      for (let tries = 2; tries && status === 'unavailable' && owner() === room; tries--) {
        try { ({ status } = await sync().recordOutcome(id, record.outcome)); } catch (reason) { status = 'failed'; error = reason; }
      }
      settle(room, id, record, status, error);
      return status;
    })().finally(() => sending.delete(key));
    sending.set(key, run);
    return run;
  }
  const isRefusal = error => /permission|too.large/i.test(`${error?.code} ${error?.message}`);
  function settle(room, id, record, status, error) {
    if (owner() !== room) return; // another account is here now: it stays in its own slot, and is sent when that account is back
    const visible = isShown(room, id);
    if (status === 'recorded') {
      let step = null;
      try { step = record.decision === 'done' ? finishStep(room, id, record) : null; } catch (reason) {
        console.warn('[learning-finish] the plan step was not saved', reason);
        if (visible) { shown.recorded = true; renderSending('Your reflection is recorded, but the plan step could not be marked done on this device. Try again, or tick it in Learning Plans.', true); }
        return; // still "sending": the next try finds the same outcome and only has the step left
      }
      if (step !== 'history') store.remove(room, id);
      if (visible) closeNow();
      toast(step === 'history' ? `Session finished. The plan step is done, but it is not in your Life history yet. ${unkeptHistory.has(`${room}/${id}`) ? 'This device has no room to remember that, so leave the app open.' : 'The app tries again by itself.'}` : step === 'done' ? 'Session finished. The plan step is done.' : step === 'gone' ? 'Session finished. Its plan step no longer exists.' : 'Session finished. The plan step stays open.');
    } else if (status === 'exists' || status === 'missing') {
      const next = { ...record, state: 'refused' };
      const kept = store.put(room, id, next) || holdsText(room, id, next);
      if (visible) { shown.record = next; renderResult(); }
      else toast(`Your reflection was not recorded: this session was finished or deleted on another device. ${kept ? 'Your text is kept with the task.' : 'This device had no room to keep your text.'}`);
    } else if (status === 'failed' && isRefusal(error)) {
      // A refusal: nothing was written, so the text can be changed again.
      const next = { ...record, state: 'open', waiting: true };
      const kept = store.put(room, id, next);
      if (visible) { shown.record = next; renderForm(); say(`Not saved: the account refused it. ${kept ? 'Your text is kept on this device. Try again later.' : 'This device has no room to keep your text, so leave this open or copy it.'}`, true); }
    } else if (visible) renderSending(holds(room, id, record) ? 'Not recorded yet. It is kept on this device and sent when the connection is back.' : `Not recorded yet. ${STAY_OPEN}`, true);
    refresh();
  }
  /** Reflections saved while there was no connection. Called on every connection and once at start. */
  function sendWaiting() {
    const room = owner(), records = store.all(room);
    for (const id of [...Object.keys(records), ...[...unkeptHistory.keys()].filter(key => key.startsWith(`${room}/`)).map(key => key.slice(room.length + 1))]) retryHistory(room, id);
    const waiting = Object.entries(records).filter(([, record]) => record.state === 'sending' && record.outcome);
    // One that this device could not keep is only on screen.
    if (shown?.mode === 'sending' && shown.room === room && !waiting.some(([id]) => id === shown.id)) waiting.push([shown.id, shown.record]);
    return Promise.all(waiting.map(([id, record]) => send(room, id, record)));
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
  const STAY_OPEN = 'This device has no room to keep your reflection, so leave this open. It is recorded when the connection is back.';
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
    const kept = !mine || holdsText(shown.room, shown.id, shown.record), late = !mine && historyLeft(shown.room, shown.id);
    const recorded = outcome ? `<section class="finish-recorded">${mine ? '<h3>Recorded for this session</h3>' : ''}${outcomeHtml(outcome)}</section>` : '';
    frame(mine ? 'Your text was not recorded' : 'Session finished', (mine ? `<p class="learning-line">${outcome ? 'This session was already finished on another device, and a recorded outcome does not change.' : 'This session no longer exists. It was deleted on another device.'}`
      + `${kept ? ' Your text is kept here until you discard it.' : ' This device has no room to keep your text. Copy it before you close.'}</p>` : '') + recorded
      + (mine ? `<section class="finish-recorded"><h3>Your text</h3>${outcomeHtml(buildOutcome(shown.record))}</section><p class="finish-status" data-finish-status role="status"></p>`
        + '<div class="finish-actions"><button type="button" class="btn primary" data-finish="copy">Copy my text</button><button type="button" class="btn danger" data-finish="discard">Discard my text</button></div>' : '')
      + (late ? '<p class="finish-status" data-finish-status role="status">The plan step is done, but it is not in your Life history yet.</p><div class="finish-actions"><button type="button" class="btn primary" data-finish="history">Try again</button></div>' : ''));
  }

  function build() {
    if (dialog?.isConnected) return;
    dialog = document.createElement('dialog');
    dialog.id = 'learning-finish'; dialog.className = 'daily-routine-dialog learning-finish'; dialog.setAttribute('aria-labelledby', 'learning-finish-title');
    dialog.addEventListener('input', onInput);
    dialog.addEventListener('click', onClick);
    dialog.addEventListener('submit', event => event.preventDefault());
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); place = shown && { at: document.activeElement, top: dialog.scrollTop }; });
    dialog.addEventListener('close', comeBack);
    document.body.append(dialog);
  }
  /** A browser lets a page stop Escape (on a phone perhaps Back too) only once in a row; the next one closes the sheet whatever the owner
   *  answered. Every close of our own clears `shown` first, so a sheet that still has something to show was not meant to close. */
  function comeBack() {
    if (!shown || dialog.open || !dialog.isConnected) return;
    dialog.showModal();
    (dialog.contains(place?.at) ? place.at : dialog.querySelector('h2')).focus({ preventScroll: true });
    dialog.scrollTop = place?.top ?? 0;
  }
  function show(room, id, record) {
    build();
    shown = { room, id, record, mode: '', unkept: false };
    if (!dialog.open) dialog.showModal();
  }
  /** The buttons that open this session's sheet: one on the home card, one on the row in My Day. */
  const openers = id => [...document.querySelectorAll('[data-learning-finish]')].filter(button => button.dataset.learningFinish === id);
  /** Opens the sheet for one session, in the state it is in. */
  function open(id) {
    if (queued?.id === id) queued = null;
    if (typeof document !== 'undefined') opener = Math.max(0, openers(id).indexOf(document.activeElement));
    const room = owner(), session = readSession(id), record = store.get(room, id);
    if (!room || (!session && !record)) { toast('This session is not on this device yet. Try again when it has arrived.'); return; }
    // A draft that could not be marked refused, because this device was full, is still the owner's text.
    const mine = record && record.state !== 'history' && (record.state === 'refused' || !session || (session.outcome && hasText(record) && !sameOutcome(session.outcome, record.outcome ?? buildOutcome(record))));
    if (mine || session?.outcome || !session) {
      show(room, id, mine ? { ...record, state: 'refused' } : !session ? { ...record, rows: [] } : { title: titleOf(session), rows: [], step: { planId: session.learningPlanId, stepId: session.stepId } });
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
    const slow = setTimeout(() => { if (isShown(room, id) && shown.mode === 'sending') renderSending(holds(room, id, record) ? 'No connection. Your reflection is kept on this device and recorded when you are back online. The plan step changes then too.' : `No connection. ${STAY_OPEN}`); }, slowMs);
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
  /** Closing never loses text without asking. A form that is closed unsaved is a skipped one: the row says that its reflection is waiting. */
  function close() {
    if (shown?.mode === 'form') {
      if (!defaults.canSkip) { say('Choose Done or Continue to finish this session.', true); return; }
      stopVoice();
      const kept = keep({ waiting: true });
      if (!shown) return;
      if (!kept && hasText(shown.record) && !globalThis.confirm('This text cannot be kept on this device. Close and lose it?')) { say(UNKEPT, true); return; }
    } else if (shown?.mode === 'sending' && !shown.recorded && !holds(shown.room, shown.id, shown.record)) {
      if (!globalThis.confirm('This reflection is not recorded yet, and this device has no room to keep it. Close and lose it?')) return;
    } else if (shown?.mode === 'result' && shown.record.state === 'refused' && hasText(shown.record) && !holdsText(shown.room, shown.id, shown.record)) {
      if (!globalThis.confirm('This device has no room to keep your text. Close and lose it?')) return;
    }
    closeNow();
  }
  function closeNow() {
    const id = shown?.id;
    shown = null; dialog.close(); dialog.replaceChildren();
    refresh();
    giveKeyboardBack(id, 10);
  }
  /** The browser gives the keyboard back to the button that opened the sheet, but My Day draws that row again, now or a moment later. */
  function giveKeyboardBack(id, tries) {
    if (typeof document === 'undefined' || dialog?.open || document.getElementById('focus-overlay')?.classList.contains('open')) return;
    if (document.activeElement === document.body) {
      const button = openers(id)[opener];
      button?.focus({ preventScroll: true });
      // TASK-106: after a run that ended elsewhere the page can be anywhere. Never after a tap or a click.
      if (button?.matches(':focus-visible')) button.scrollIntoView({ block: 'nearest' });
    }
    if (tries) setTimeout(() => giveKeyboardBack(id, tries - 1), 60);
  }
  function copy() {
    const { rows, hard, unclear } = shown.record;
    const text = [...rows.filter(row => row.proof.trim()).map(row => `${row.objective}: ${row.proof}`), hard && `Hard: ${hard}`, unclear && `Unclear: ${unclear}`].filter(Boolean).join('\n');
    Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => say('Copied.'), () => say('Copying was refused. Select the text above instead.', true));
  }
  function listen(button) {
    const target = dialog.querySelector(`#${button.dataset.finishVoice}`);
    // The browser answers late: what it says must not replace "Saving…".
    const speak = text => { if (target.isConnected && shown?.mode === 'form') say(text); };
    startVoiceLog({ button, say: speak, text(heard) {
      if (!target.isConnected) return;
      target.value = `${target.value}${target.value.trim() ? ' ' : ''}${heard}`.slice(0, target.maxLength);
      onInput(); target.focus();
      if (shown && !shown.unkept) speak('Added. You can edit it before you save.');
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
    else if (action === 'history') { if (retryHistory(shown.room, shown.id)) { renderResult(); toast('Added to your Life history.'); } else say('Still not in your Life history. This device may have no room.', true); }
    else if (action === 'discard' && globalThis.confirm('Discard your text for this session? This cannot be undone.')) { store.remove(shown.room, shown.id); closeNow(); }
  }

  /** Focus has logged a run that reached its end. The row says so from now on, whether or not the sheet can open. */
  function runEnded(id) {
    const room = owner(), session = readSession(id), record = store.get(room, id);
    if (!room || !session || session.outcome || (record && record.state !== 'open')) return;
    store.put(room, id, { state: 'open', title: titleOf(session), rows: rowsFor(session, record), hard: '', unclear: '', ...record, waiting: true, at: now() });
    refresh();
    if (!defaults.opensAfterRun) return;
    if (covered()) { toast('Focus session finished. Finish session opens when you close this.'); queued = { room, id }; openQueued(queued); }
    else openUnlessWriting(id);
  }
  /** Another dialog, form or prompt of the app is on screen. The closed ones are either not displayed or let clicks through. Focus is not one. */
  function covered() {
    return [...document.querySelectorAll('dialog[open], [id$="-overlay"]:not(#focus-overlay), .partner-view-screen')].some(onScreen);
  }
  function onScreen(el) {
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.pointerEvents !== 'none' && el.getClientRects().length > 0;
  }
  /** Never takes the keyboard from something the owner is writing on the page (a form that was closed can still hold it, unseen); the row says that the reflection is waiting. */
  function openUnlessWriting(id) {
    const at = document.activeElement;
    if (at?.matches?.('input, textarea, select, [contenteditable="true"]') && !at.closest('#focus-overlay') && onScreen(at)) toast('Focus session finished. Choose Finish session on its task to say what you achieved.');
    else open(id);
  }
  function openQueued(wait) {
    if (queued !== wait) return;
    const record = store.get(wait.room, wait.id);
    if (owner() !== wait.room || readSession(wait.id)?.outcome || (record && record.state !== 'open') || isTiming(wait.id)) { queued = null; return; }
    if (covered()) { setTimeout(() => openQueued(wait), 300); return; }
    queued = null;
    openUnlessWriting(wait.id);
  }
  /** A session changed on another device or in another tab. A reflection whose session is finished now can no longer be saved. */
  function refreshFromSync() {
    const room = owner();
    for (const [id, record] of Object.entries(store.all(room))) {
      const outcome = record.state === 'open' && readSession(id)?.outcome;
      if (!outcome) continue;
      if (!hasText(record)) store.remove(room, id);
      else {
        store.put(room, id, { ...record, state: 'refused' }); // when it cannot, the text stays as the draft it was
        if (!isShown(room, id)) toast('This session was finished on another device. Your text is kept with the task.');
      }
    }
    if (shown?.mode !== 'form' || shown.room !== room || !readSession(shown.id)?.outcome) return;
    const typed = collect(), same = sameOutcome(readSession(shown.id).outcome, buildOutcome(typed));
    shown.record = { ...typed, state: same ? 'open' : 'refused' };
    if (same) store.remove(room, shown.id);
    renderResult();
  }
  /** The signed-in account changed (storage.js). What was typed is already in its own account's slot. */
  function reset() {
    stopVoice();
    shown = null; queued = null;
    if (dialog?.open) dialog.close();
    dialog?.replaceChildren();
  }

  if (typeof document !== 'undefined') {
    // While the sheet is open, keys belong to it: the page's own shortcuts (Esc leaves Focus, L opens the log) must not run behind it.
    globalThis.addEventListener('keydown', event => { if (dialog?.open || shown) event.stopPropagation(); }, true); // `shown`: also in the moment before a sheet the browser closed is back
  }
  return { open, runEnded, refreshFromSync, sendWaiting, reset,
    /** 'open' | 'sending' | 'refused' | null, for the row. */
    stateOf(id) { const record = store.get(owner(), id); return record && record.state !== 'history' && (record.state !== 'open' || record.waiting || hasText(record)) ? record.state : null; } };
}
