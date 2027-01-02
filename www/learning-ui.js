// learning-ui.js — TASK-095 (L3, DECISIONS #69). My Day and Focus run a prepared Learning Session.
//
//   My Day task form   what kind of activity this is (task / learn / SOP), offered only while none is set
//   My Day plan row    a readiness chip, what is missing, what to use instead, and Unlink
//   Focus              the session panel: Learn, Do, Verify, Teach with their time, materials and checks
//   Finish session     from the row, or when the run reaches its end: the sheet in learning-finish-ui.js (TASK-102)
//
// The Focus panel is DERIVED. Focus already persists the plan item it runs (activeFocusPlanItemId); the panel follows
// item -> learningSessionId -> session. So hiding, reloading and resuming bring it back without any Focus state of its
// own, and this module never writes a timer, an entry, a heartbeat or an accounting operation.
// It writes two things: the activity fields of a plan item (through Plan Authority, stamped like every other edit) and
// Learning Sessions (through their repository). Readiness is always computed here, never read from `prep.status`.
import './plan-authority.js';
import { computeLearningSessionReadiness, createLearningSession } from './learning-session-model.js';
import { createLearningSessionRepository } from './learning-session-repository.js';
import { createLearningPlanRepository } from './learning-plan-repository.js';
import { findNextLearningPlanStep } from './learning-plan-next-action.js';
import { planItemActivity } from './plan-tomorrow-model.js';
import { createLearningFinish } from './learning-finish-ui.js';
import { previousGaps } from './learning-outcome.js';

/** A reachability check older than this no longer counts (TASK-089 review; the owner may change it). */
export const MATERIAL_CHECK_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** A session without a planned length gets the length of one ordinary Focus session. */
export const DEFAULT_SESSION_MINUTES = 25;
/** enterFocusMode() accepts 1 to 240 minutes. */
const MAX_FOCUS_MINUTES = 240;
const PHASES = [['learn', 'Learn'], ['do', 'Do'], ['verify', 'Verify'], ['teach', 'Teach']];

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// ── pure rules (exported for node tests) ─────────────────────────────────────

/** Whether this material's last check still counts. No check time means no proof. A device clock that runs behind the
 *  checker's makes a fresh check look slightly ahead, so the same limit applies in both directions. */
export function checkIsFresh(material, now = Date.now()) {
  const at = typeof material?.checkedAt === 'string' ? Date.parse(material.checkedAt) : material?.checkedAt;
  return Number.isFinite(at) && Math.abs(now - at) <= MATERIAL_CHECK_MAX_AGE_MS;
}

/** The shared readiness function, given only the reachability results that are still fresh. */
export function sessionReadiness(session, { durationMinutes, now = Date.now() } = {}) {
  if (!session) return { status: 'not_prepared', reasons: [], stale: false };
  const materials = session.materials || [];
  const readiness = computeLearningSessionReadiness({ ...session,
    materials: materials.map(item => ({ ...item, reachable: item.reachable === true && checkIsFresh(item, now) })) },
  { durationMinutes: durationMinutes ?? undefined });
  return { ...readiness, stale: materials.some(item => item.access === 'open' && item.reachable && !checkIsFresh(item, now)) };
}

const REASONS = {
  missing_objective: ['no objective', 'It has no objective.'],
  missing_exercise: ['no exercise', 'It has no exercise.'],
  missing_verification: ['no check', 'It has no check to verify what you learned.'],
  missing_timebox: ['no time split', 'It has no time split.'],
  timebox_exceeds_duration: ['longer than planned', 'It takes longer than the time planned for this task.'],
  missing_reachable_material: ['no reachable material', 'No open material could be reached.'],
};
const STALE = ['material check too old', 'The materials were last checked more than 7 days ago.'];

/** Blocked reasons as [short, sentence], the material first: it is the one with a fallback. */
export function readinessReasons({ reasons = [], stale = false } = {}) {
  const material = 'missing_reachable_material';
  return [...reasons].sort((a, b) => (b === material) - (a === material))
    .map(code => (code === material && stale ? STALE : REASONS[code] || ['not ready', 'It is not ready.']));
}

/** The visible chip: { status, icon, text }. The text alone carries the meaning; colour only repeats it. */
export function chipOf(readiness) {
  if (readiness.status === 'ready') return { status: 'ready', icon: '✓', text: 'Ready' };
  if (readiness.status !== 'blocked') return { status: 'not_prepared', icon: '○', text: 'Not prepared' };
  const reasons = readinessReasons(readiness);
  return { status: 'blocked', icon: '!', text: `Blocked: ${reasons[0][0]}${reasons.length > 1 ? ` +${reasons.length - 1}` : ''}` };
}

/** Learn 40%, Do 40%, Verify 10%, Teach 10%, each at least a minute, adding up to exactly `total`. */
export function defaultTimebox(total) {
  const minutes = Math.min(MAX_FOCUS_MINUTES, Math.max(PHASES.length, Math.round(Number(total)) || DEFAULT_SESSION_MINUTES));
  const verify = Math.max(1, Math.floor(minutes / 10)), work = minutes - 2 * verify;
  return { learn: Math.ceil(work / 2), do: Math.floor(work / 2), verify, teach: verify };
}

/** An http(s) address that is safe to put in a link, or null. */
export function materialUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : null; } catch { return null; }
}
function materialNote(material, now) {
  if (material.access === 'login') return 'needs a login';
  if (material.access === 'offline') return 'offline';
  if (material.reachable) return checkIsFresh(material, now) ? '' : 'not checked in the last 7 days';
  return material.checkedAt ? 'could not be reached' : 'not checked';
}

/** The learning plan step a session is about: { planTitle, stepTitle } or null when the plan is not on this device. */
export function stepOfSession(session, plans) {
  const plan = plans.find(candidate => candidate.id === session?.learningPlanId);
  const step = plan?.phases.flatMap(phase => phase.lessons).flatMap(lesson => lesson.steps).find(candidate => candidate.id === session.stepId);
  return step ? { planTitle: plan.title, stepTitle: step.title } : null;
}
export const sessionTitle = (session, plans, fallback = 'Learning session') =>
  stepOfSession(session, plans)?.stepTitle || session?.objectives?.[0] || fallback;

/** Everything the row and the Focus panel show. An empty (or missing) session becomes the basic one: the plan step with a
 *  default split. A prepared session keeps its own content, also while it is blocked. */
export function sessionView({ session, item = {}, plans = [], now = Date.now(), progress = session?.progress, entries = [] } = {}) {
  const readiness = sessionReadiness(session, { durationMinutes: item.durationMinutes, now });
  const basic = readiness.status === 'not_prepared';
  const title = sessionTitle(session, plans, item.task || 'Learning session');
  const has = name => session?.[name] || [];
  const stored = session?.timebox || {};
  const timebox = PHASES.some(([id]) => stored[id] > 0) ? stored : defaultTimebox(item.durationMinutes || DEFAULT_SESSION_MINUTES);
  const materials = has('materials').map(material => ({ title: material.title, url: materialUrl(material.url), access: material.access, note: materialNote(material, now) }))
    .sort((a, b) => !!a.note - !!b.note);
  const content = basic ? {
    learn: [['Goal', [title]]],
    do: [['Exercise', ['Try it yourself: do the step without looking at the material.']]],
    verify: [['Check', ['Compare your result with the material. Note what did not work.']]],
    teach: [['Explain', ['Explain it in your own words, out loud or in a few sentences.']]],
  } : {
    learn: [['Goals', has('objectives')], ['Before you start', has('prerequisites')], ['Tools', has('tools')]],
    do: [['Exercises', has('exercises')]],
    verify: [['Check that', has('verification')]],
    teach: [['Recall', has('recall')], ['Expected result', session?.expectedOutcome ? [session.expectedOutcome] : []]],
  };
  const phases = PHASES.map(([id, label]) => ({ id, label, minutes: timebox[id] > 0 ? timebox[id] : 0,
    lists: content[id].filter(([, entries]) => entries.length), materials: id === 'learn' ? materials : [] }))
    .filter(phase => phase.minutes || phase.lists.length || phase.materials.length);
  const at = Math.max(0, phases.findIndex(phase => phase.id === progress?.phase));
  // A part that is used up leaves the parts after it. When nothing is left at all, the current part is offered again.
  const spentMs = progress?.phase ? loggedInPart(entries, item, progress.resumeAt) : 0;
  const after = phases.slice(at + 1).reduce((sum, phase) => sum + phase.minutes, 0), current = phases[at]?.minutes || 0;
  const left = Math.ceil(Math.max(0, current - spentMs / 60000) + after) || current;
  const planned = phases.reduce((sum, phase) => sum + phase.minutes, 0), loggedMs = loggedInPart(entries, item, 0);
  return { title, planTitle: stepOfSession(session, plans)?.planTitle || '', readiness, chip: chipOf(readiness), basic, phases, at,
    resumed: !!progress?.phase, spentMs, loggedMs,
    // The time of the current part and of every part after it is used up.
    timeUp: !!progress?.phase && current + after > 0 && spentMs >= (current + after) * 60000,
    // A session longer than one Focus run (240 minutes) has parts left when a run ends.
    moreRuns: planned > MAX_FOCUS_MINUTES && loggedMs < planned * 60000 - 1000,
    reasons: readiness.status === 'blocked' ? readinessReasons(readiness).map(([, sentence]) => sentence) : [],
    // Only a missing material has something to use instead: what needs no fresh check, a login or offline copy.
    fallback: readiness.reasons.includes('missing_reachable_material') ? materials.filter(material => material.access !== 'open') : null,
    // What is left from the current part on: the length of the Focus run that Start opens.
    minutesLeft: Math.min(MAX_FOCUS_MINUTES, left) };
}

/** Milliseconds already logged on this task since its current part began: what an earlier run spent in the part. Read from
 *  the entries themselves, so it is right after a reload, on another device, and after a time correction. A task carried
 *  over from another day keeps its time: the carried id contains the original one. */
export function loggedInPart(entries, item, partStartedAt) {
  if (!Number.isFinite(partStartedAt) || !item?.id) return 0;
  const root = id => String(id ?? '').replace(/^ocarry1\|.*\|/, '').replace(/^(?:carry:\d{4}-\d{2}-\d{2}:)+/, ''), task = root(item.id);
  return entries.reduce((sum, entry) => (entry?.deleted || entry?.missed || entry?.break || entry?.away || !entry?.planItemId || root(entry.planItemId) !== task
    || !Number.isFinite(entry.tsStart) || !Number.isFinite(entry.ts) ? sum : sum + Math.max(0, entry.ts - Math.max(entry.tsStart, partStartedAt))), 0);
}

/** Milliseconds spent in the current part during this Focus run. loggedInPart() has the earlier runs. */
export const phaseElapsedMs = ({ startedAt, resumeAt, now }) =>
  Math.max(0, now - Math.max(startedAt, Number.isFinite(resumeAt) ? Math.min(resumeAt, now) : 0));
export function phaseClock(minutes, elapsedMs) {
  if (!minutes) return '';
  const left = minutes * 60 - Math.floor(elapsedMs / 1000), seconds = Math.abs(left);
  const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return left >= 0 ? `${text} left` : `${text} over`;
}

/** The item without any activity link. Nothing else changes. */
export function withoutActivity(item) {
  const next = { ...item };
  for (const key of ['activity', 'learningSessionId', 'sopId']) delete next[key];
  return next;
}

/** What Learn can be linked to: open sessions (the ones for a plan's next step first), then a new basic one per plan. A
 *  session that another open task has comes last and names that task, because both would share one place in it. */
export function learnChoices({ sessions, plans, now = Date.now(), usedBy = () => null }) {
  const next = plans.map(plan => ({ plan, step: findNextLearningPlanStep(plan) })).filter(entry => entry.step);
  const isNext = session => next.some(({ plan, step }) => plan.id === session.learningPlanId && step.stepId === session.stepId);
  const open = sessions.filter(session => !session.outcome).sort((a, b) => isNext(b) - isNext(a));
  const choice = session => ({ value: `session:${session.id}`, label: `${sessionTitle(session, plans)} (${chipOf(sessionReadiness(session, { now })).text}${usedBy(session) ? `, already on “${usedBy(session)}”` : ''})` });
  return [
    ...open.filter(session => !usedBy(session)).map(choice),
    ...next.map(({ plan, step }) => ({ value: `new:${plan.id}`, label: `New basic session: ${step.stepTitle} (${plan.title})` })),
    ...open.filter(session => usedBy(session)).map(choice),
  ];
}

// ── the app ──────────────────────────────────────────────────────────────────

/* global pomodoroPhase, pomodoroPhaseStartedAt, activeFocusPlanItemId, activeFocusLearningPlan, entries, setAccountLocal, accountLocalKey, Element, localStorage, queueMicrotask, MutationObserver, setTimeout */
/** Focus's own state, read only. These are top-level bindings of the classic focus-mode.js script. */
function focusRun() {
  if (typeof pomodoroPhase === 'undefined' || pomodoroPhase !== 'work' || !activeFocusPlanItemId) return null;
  return { itemId: activeFocusPlanItemId, startedAt: pomodoroPhaseStartedAt };
}
/** Focus went from work to its break, so the run reached its planned end. An Exit goes to 'idle'. */
const focusOnBreak = () => typeof pomodoroPhase !== 'undefined' && pomodoroPhase === 'break';
/** A run that Learning Plans or a routine started asks its own Done or Continue there (learning-plan-ui.js). */
const focusAsksItself = () => typeof activeFocusLearningPlan !== 'undefined' && !!activeFocusLearningPlan;
/** The plan item whose time is running now, in Focus or in the ordinary timer. */
const itemBeingTimed = () => { const now = globalThis.shownTimer?.(); return focusRun()?.itemId ?? (now?.running ? now.planItemId : null); };
const loggedEntries = () => (typeof entries === 'undefined' ? [] : entries);
/** The place in a session that is not on this device (yet): one per account, on this device only. */
const ACTIVITY_NAMES = { task: 'Regular', learn: 'Learn', sop: 'SOP' };
const POSITION_KEY = 'ta3-learning-position';
const devicePosition = {
  get() { try { return JSON.parse(localStorage.getItem(accountLocalKey(POSITION_KEY))); } catch { return null; } },
  set(value) { setAccountLocal(POSITION_KEY, JSON.stringify(value)); },
};
const newId = () => `ls_${(globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, '')}`;

export function createLearningUi({
  sessions = createLearningSessionRepository(), plans = createLearningPlanRepository(),
  authority = () => globalThis.PlanAuthority, sops = () => globalThis.SopUI, getRun = focusRun, getEntries = loggedEntries, position = devicePosition,
  onBreak = focusOnBreak, asksItself = focusAsksItself, timedItem = itemBeingTimed, createFinish = createLearningFinish,
  stamp = (item, at) => globalThis.stampPlanItemMutation(item, at), now = () => Date.now(),
  refreshPlans = () => globalThis.refreshAuthoritativePlanSurfaces?.(), refreshMyDay = () => globalThis.refreshMyDayTimeline?.(),
  toast = text => globalThis.showToast?.(text), panel = () => document.getElementById('focus-learning-panel'),
} = {}) {
  let shown = false;      // My Day currently has a learning row
  let panelHtml = '';
  let ticker = null;
  let lastRun = null;     // the work run last seen on this device, to notice when it reaches its end
  let lent = null;        // { field, own, given }: the Work length while a session borrows it

  // A store that cannot be read must not take My Day or Focus down with it: the item then shows as not prepared.
  const readPlans = () => { try { return plans.listPlans(); } catch { return []; } };
  const readSession = id => { try { return sessions.getSession(id); } catch { return null; } };

  /** { target, item } for a plan item on this, the previous or the next My Day (a session can run past midnight). */
  function find(itemId, dayId = null) {
    const layer = authority();
    if (!layer || !itemId) return null;
    const near = [];
    try {
      if (dayId) near.push(layer.targetById(dayId));
      else { const current = layer.current(); if (current) near.push(current, layer.previous(current), layer.next(current)); }
    } catch { /* the plan is still loading */ }
    for (const target of near.filter(Boolean)) {
      const item = layer.items(target).find(candidate => candidate.id === itemId);
      if (item) return { target, item };
    }
    return null;
  }
  const isLearn = item => planItemActivity(item) === 'learn';
  function viewOf(item) {
    const session = readSession(item.learningSessionId);
    const here = session?.progress?.phase ? null : position.get();
    const progress = here?.itemId === item.id ? here : session?.progress;
    return { session, progress, view: sessionView({ session, item, plans: readPlans(), now: now(), progress, entries: getEntries() }) };
  }

  // ── finishing (TASK-102) ──
  const itemsOf = sessionId => {
    const layer = authority();
    try { const current = layer?.current(); return current ? [current, layer.previous(current), layer.next(current)].filter(Boolean).flatMap(day => layer.items(day)).filter(item => isLearn(item) && item.learningSessionId === sessionId) : []; } catch { return []; }
  };
  const finish = createFinish({ sessions, plans, safeUrl: materialUrl, toast, now, titleOf: session => sessionTitle(session, readPlans()),
    refresh: () => { try { refreshMyDay(); globalThis.HouseholdMyDay?.refresh?.(); } catch (error) { console.warn('[learning-ui] My Day was not redrawn', error); } },
    isTiming: id => itemsOf(id).some(item => item.id === timedItem()),
    minutesLogged: id => Math.round(Math.max(0, ...itemsOf(id).map(item => loggedInPart(getEntries(), item, 0))) / 60000) });
  /** The run that was on screen has ended by itself: open the sheet, but only once Focus has logged its time. */
  function noticeRunEnd() {
    const run = getRun();
    if (run) { lastRun = asksItself() ? null : run; return; }
    const ended = lastRun;
    lastRun = null;
    if (ended && onBreak()) afterLogged(ended, 20);
  }
  function afterLogged(run, tries) {
    try {
      const item = find(run.itemId)?.item;
      if (!isLearn(item)) return;
      if (getEntries().some(entry => !entry.deleted && entry.planItemId === run.itemId && entry.ts > run.startedAt)) {
        if (!viewOf(item).view.moreRuns) finish.runEnded(item.learningSessionId);
      } else if (tries) setTimeout(() => afterLogged(run, tries - 1), 500);
    } catch (error) { console.warn('[learning-ui] the finish sheet could not be shown', error); }
  }
  /** Where this session stands for its row: 'finished', 'waiting' (for its reflection), 'begun', or null before any time. */
  function stageOf(session, view) {
    if (!session) return null;
    if (session.outcome) return 'finished';
    return finish.stateOf(session.id) || view.timeUp ? 'waiting' : view.resumed || view.loggedMs ? 'begun' : null;
  }
  const STAGE_CHIPS = { finished: { status: 'ready', icon: '✓', text: 'Session finished' }, waiting: { status: 'waiting', icon: '…', text: 'Reflection waiting' } };
  const FINISH_NOTES = { sending: 'Your reflection is kept on this device until it can be recorded.', refused: 'Your text on this device was not recorded.' };
  function finishHtml(item, session, view) {
    const stage = stageOf(session, view), kept = finish.stateOf(item.learningSessionId);
    if (!stage && kept !== 'refused') return '';
    const label = kept === 'refused' ? 'See your text' : kept === 'sending' ? 'See reflection' : stage === 'finished' ? 'See what you recorded' : 'Finish session';
    return `${FINISH_NOTES[kept] ? `<p class="learning-line">${FINISH_NOTES[kept]}</p>` : ''}<button type="button" class="btn sm" data-learning-finish="${escape(item.learningSessionId)}">${label}</button>`;
  }
  /** What the plan's last session left open. `most` keeps a My Day row short; Focus shows everything. */
  function gapsHtml(session, most = Infinity) {
    let gaps = [];
    try { gaps = previousGaps(session, sessions.listSessions()); } catch { /* unreadable store: nothing to carry over */ }
    if (!gaps.length) return '';
    const more = gaps.length - most, short = gap => (most < Infinity && gap.length > 140 ? `${gap.slice(0, 139)}…` : gap);
    return `<div class="learning-gaps"><p>Still open from your last session:</p><ul>${gaps.slice(0, most).map(gap => `<li>${escape(short(gap))}</li>`).join('')}</ul>${more > 0 ? `<p>and ${more} more, shown in Focus</p>` : ''}</div>`;
  }

  // ── plan item writes ──
  function rewrite({ target, item }, change) {
    const layer = authority();
    layer.assertDirectSchedulingTarget(target);
    const next = stamp(change(item), Math.max(now(), (Number(item.updatedAt) || 0) + 1));
    layer.saveItems(target, layer.rawItems(target).map(candidate => (candidate.id === item.id ? next : candidate)));
  }
  function unlink(dayId, itemId) {
    try {
      const found = find(itemId, dayId);
      if (!found) throw new Error('That planned task no longer exists.');
      rewrite(found, withoutActivity);
      refreshPlans(); renderFocusPanel();
      toast('Session unlinked. It is kept: edit the task to link it again.');
    } catch (error) { toast(error.message); }
  }
  /** The SOP panel unlinked this item. The plan item stops naming that SOP too. */
  function clearSop(itemId, dayId) {
    const found = find(itemId, dayId);
    if (!found || planItemActivity(found.item) !== 'sop') return;
    try { rewrite(found, withoutActivity); refreshPlans(); } catch (error) { toast(error.message); }
  }

  // ── My Day task form ──
  /** The activity already set on this item, as text, or null. An SOP whose link is gone counts as not set. */
  function activitySet(item) {
    if (isLearn(item)) return `Learning session: ${viewOf(item).view.title}`;
    const sop = item && sops()?.linkedTitle?.(item.id);
    return sop ? `SOP: ${sop}` : null;
  }
  /** The open task that already has this session: on the day the session points at, or on this, the previous or the next day. */
  function usedBy(session) {
    const layer = authority(), days = [];
    try { if (session.planItemRef?.targetId) days.push(layer.targetById(session.planItemRef.targetId)); } catch { /* that day is not here */ }
    try { const current = layer.current(); if (current) days.push(current, layer.previous(current), layer.next(current)); } catch { /* still loading */ }
    for (const day of days.filter(Boolean)) {
      const item = layer.items(day).find(candidate => !candidate.done && isLearn(candidate) && candidate.learningSessionId === session.id);
      if (item) return item.task;
    }
    return null;
  }
  const options = list => list.map(({ value, label }) => `<option value="${escape(value)}">${escape(label)}</option>`).join('');
  function formHtml(item) {
    const set = activitySet(item);
    if (set) return `<p class="pc-muted learning-form-set">${escape(set)}</p>`;
    let learn = [];
    try { learn = learnChoices({ sessions: sessions.listSessions(), plans: readPlans(), now: now(), usedBy }); } catch { /* unreadable store: no sessions to offer */ }
    const sop = (sops()?.list?.() || []).map(({ id, title }) => ({ value: id, label: title }));
    let plans = [];
    try { plans = readPlans(); } catch { /* as above */ }
    const pick = (value, pressed = false) => `<button type="button" class="btn sm ghost" name="pick-${value}" data-activity-pick="${value}" aria-pressed="${pressed}">${ACTIVITY_NAMES[value]}</button>`;
    const none = (kind, text, button) => `<div class="activity-none" data-activity-for="${kind}" hidden><p class="pc-muted">${text}</p><button type="button" class="btn sm ghost" name="add-${kind}" data-activity-add="${kind}">${button}</button></div>`;
    // The value is '' until something is pressed: then the row closes to one label (showActivity), and only its one picker follows.
    return `<fieldset class="activity-choice"><legend class="sr-only">Activity</legend><input type="hidden" name="activity" value="">`
      + `<div class="activity-row">${pick('task', true)}${pick('learn')}${pick('sop')}</div>`
      + '<div class="activity-picked" hidden><span class="activity-name"></span><button type="button" class="btn sm ghost" name="activity-change" data-activity-change>Change</button></div>'
      + (learn.length ? `<label data-activity-for="learn" hidden>Session <select name="learningSession">${options(learn)}</select></label>`
        : none('learn', plans.length ? 'No Learning Plan has a step left.' : 'No Learning Plan yet.', plans.length ? 'Open Learning Plans' : 'Add a Learning Plan'))
      + (sop.length ? `<label data-activity-for="sop" hidden>SOP <select name="activitySop">${options(sop)}</select></label>` : none('sop', 'No SOP yet.', 'Add an SOP'))
      + '</fieldset>';
  }
  /** Draws the choice from the form's own value: the open row, or one label with the one picker it needs. */
  function showActivity(form, open = !form.elements.activity.value) {
    const value = form.elements.activity.value || 'task', choice = form.querySelector('.activity-choice');
    choice.querySelector('.activity-row').hidden = !open;
    choice.querySelector('.activity-picked').hidden = open;
    choice.querySelector('.activity-name').textContent = ACTIVITY_NAMES[value];
    choice.querySelector('[data-activity-change]').setAttribute('aria-label', `Change activity, now ${ACTIVITY_NAMES[value]}`);
    for (const button of choice.querySelectorAll('[data-activity-pick]')) button.setAttribute('aria-pressed', String(button.dataset.activityPick === value));
    for (const part of choice.querySelectorAll('[data-activity-for]')) part.hidden = open || part.dataset.activityFor !== value;
  }
  let awaitsSop = null; // the open form in which "Add an SOP" was pressed: the new one is chosen there, and in no other form, as soon as it is saved
  function onActivity(target) {
    const pick = target.closest('[data-activity-pick]'), change = target.closest('[data-activity-change]'), add = target.closest('[data-activity-add]');
    const form = (pick || change || add)?.form;
    if (!form) return false;
    /** The choice changes the height of the form: Save and Cancel stay above the bar at the bottom, and so does the control in use. */
    const use = control => { control?.focus({ preventScroll: true }); for (const el of [form.querySelector('.pc-form-actions'), control]) el?.scrollIntoView({ block: 'nearest', behavior: 'instant' }); };
    if (pick) {
      form.elements.activity.value = pick.dataset.activityPick; showActivity(form);
      use(form.querySelector('[data-activity-for]:not([hidden]) :is(select,button)') || form.querySelector('[data-activity-change]'));
    } else if (change) {
      showActivity(form, true); use(form.querySelector('[aria-pressed="true"][data-activity-pick]'));
    } else if (add.dataset.activityAdd === 'learn') globalThis.showView('learning');
    else { awaitsSop = globalThis.PlanningContinuityUI?.openForm() || null; globalThis.HouseholdMyDay?.openTools('sop-execution'); sops()?.startNew?.(); }
    return true;
  }
  /** An SOP was saved (sop-ui.js). An open task form offers it at once; when the form asked for it, it is chosen there. */
  function sopAdded(id) {
    globalThis.PlanningContinuityUI?.refresh();
    const form = document.getElementById('pc-task-form'), select = form?.elements.activitySop;
    if (awaitsSop && awaitsSop === globalThis.PlanningContinuityUI?.openForm() && select && form.elements.activity.value === 'sop') {
      select.value = id; select.focus({ preventScroll: true }); form.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    awaitsSop = null;
  }
  /** Reads the chooser. `fields` go on the plan item. A session is saved first, because an item must never name one that
   *  does not exist; undo() takes that back when the item itself is refused, done() finishes the link after it is saved. */
  function takeActivity(data, { itemId, item = null, target }) {
    const link = { fields: {}, done() {}, undo() {} };
    const activity = data.get('activity');
    if ((activity !== 'learn' && activity !== 'sop') || (item && activitySet(item))) return link;
    if (activity === 'sop') {
      const sopId = String(data.get('activitySop') || '');
      if (!sopId) throw new Error('Add an SOP first, or change the activity to Regular.');
      if (!sops()?.list().some(sop => sop.id === sopId)) throw new Error('That SOP no longer exists. Choose another one.');
      return { fields: { activity, sopId }, undo() {}, done() { if (!sops().link(itemId, sopId)) toast('The task was saved, but its SOP could not be linked. Edit the task to try again.'); } };
    }
    const [kind, ...rest] = String(data.get('learningSession') || '').split(':'), id = rest.join(':');
    if (!kind) throw new Error('Add a Learning Plan first, or change the activity to Regular.');
    const planItemRef = { store: target.store, targetId: target.id, itemId };
    if (kind === 'session') {
      const before = sessions.getSession(id);
      if (!before) throw new Error('That session no longer exists. Choose another one.');
      sessions.saveSession({ ...before, planItemRef });
      return { fields: { activity, learningSessionId: id }, done() {}, undo() { sessions.saveSession(before); } };
    }
    const plan = readPlans().find(candidate => candidate.id === id), step = findNextLearningPlanStep(plan);
    if (kind !== 'new' || !step) throw new Error('That Learning Plan has no unfinished step any more. Choose another session.');
    // Stored empty on purpose: "not prepared" stays true, and whoever prepares it later fills this same session.
    const session = sessions.saveSession(createLearningSession({ learningPlanId: plan.id, stepId: step.stepId, planItemRef }, { idGenerator: newId }));
    return { fields: { activity, learningSessionId: session.id }, done() {}, undo() { sessions.removeSession(session.id); } };
  }

  // ── My Day row ──
  const materialHtml = material => `<li>${material.url
    ? `<a href="${escape(material.url)}" target="_blank" rel="noopener noreferrer">${escape(material.title)}<span class="sr-only"> (opens in a new tab)</span></a>`
    : escape(material.title)}${material.note ? ` <span class="learning-note">${escape(material.note)}</span>` : ''}</li>`;
  function blockedHtml(view) {
    if (!view.reasons.length) return '';
    const instead = !view.fallback ? '' : view.fallback.length
      ? `<p>Use instead:</p><ul>${view.fallback.map(materialHtml).join('')}</ul>`
      : `<p>No fallback is saved. Work from the step: ${escape(view.title)}.</p>`;
    return `<div class="learning-blocked"><p>${view.reasons.map(escape).join(' ')} You can still start.</p>${instead}</div>`;
  }
  /** Whether the session is ready, or where it stands once it has run; '' for a done task without a reflection to give, and for
   *  every other item. */
  function chipHtml(item) {
    if (!isLearn(item)) return '';
    const { session, view } = viewOf(item), stage = STAGE_CHIPS[stageOf(session, view)];
    if (item.done && !stage) return '';
    const chip = stage || view.chip;
    return `<span class="learning-chip" data-status="${chip.status}"><span aria-hidden="true">${chip.icon}</span> <span class="sr-only">Learning session </span>${escape(chip.text)}</span>`;
  }
  /** One plan row's session block, or '' for every other activity (those rows stay exactly as they were). */
  function badgeHtml(row, editable) {
    const item = find(row.itemId, row.dayId)?.item;
    if (!isLearn(item)) return '';
    shown = true;
    const { session, view } = viewOf(item), finished = !!session?.outcome;
    return `<div class="learning-badge">${chipHtml(item)}`
      + `<p class="learning-line">Learning session: ${escape(view.title)}${view.planTitle ? ` · ${escape(view.planTitle)}` : ''}</p>`
      + (item.done || finished ? '' : view.basic ? '<p class="learning-line">This session is not prepared yet. Start opens a basic one.</p>' : blockedHtml(view))
      + (item.done || finished ? '' : gapsHtml(session, 3)) + finishHtml(item, session, view)
      + (editable ? `<button type="button" class="btn sm ghost" data-learning-unlink="${escape(item.id)}" data-learning-day="${escape(row.dayId)}">Unlink session</button>` : '')
      + '</div>';
  }
  /** Does the item name a prepared session that is not on this device (yet)? */
  const sessionMissing = item => isLearn(item) && !!item.learningSessionId && !readSession(item.learningSessionId);
  /** The one place kept on this device (savePosition) belongs to another open task, and a start of `item` would take it: that task's name, or
   *  '' when the task is not in the days near today and so cannot be named. */
  function placeLost(item) {
    const kept = isLearn(item) && !readSession(item.learningSessionId) ? position.get() : null;
    if (!kept?.itemId || kept.itemId === item.id) return null;
    const other = find(kept.itemId)?.item;
    return other?.done ? null : other?.task || '';
  }
  /** The Start button's name on a learning row, or null. */
  function startLabel(item) {
    if (!isLearn(item)) return null;
    const { session, view } = viewOf(item);
    return session?.outcome ? 'Start again' : view.resumed ? 'Resume session' : 'Start session';
  }
  /** enterFocusMode() leaves the length it was given in the Work field. The owner's own value goes back as soon as the run
   *  has started or the Focus screen is closed, so also after a refused or failed start. While a refused start is still on
   *  screen the field keeps the session's length, because that screen's own Start reads it. A value the owner typed stays. */
  function returnWorkLength() {
    if (!lent) return;
    const running = typeof pomodoroPhase !== 'undefined' && pomodoroPhase !== 'idle';
    if (!running && document.getElementById('focus-overlay')?.classList.contains('open')) return;
    if (lent.field.value === String(lent.given)) lent.field.value = lent.own;
    lent = null;
  }
  /** Starts the ordinary Focus for a learning item, as long as the rest of its session. Returns null for any other item. */
  function startFocus(itemOrId, options = {}) {
    const item = typeof itemOrId === 'string' ? find(itemOrId)?.item : itemOrId;
    if (!isLearn(item)) return null;
    globalThis.settleRestoredWork?.(); // the owner's own value, if a reload took it out of the field
    const { view } = viewOf(item), field = document.getElementById('pomo-work-min');
    if (field) lent = { field, own: lent?.own ?? field.value, given: view.minutesLeft };
    return Promise.resolve(globalThis.enterFocusMode({ ...options, task: item.task, planItemId: item.id, autoStart: true, workMinutes: view.minutesLeft || undefined }))
      .finally(returnWorkLength);
  }

  // ── Focus panel ──
  function savePosition(item, progress) {
    const session = readSession(item.learningSessionId);
    if (session) sessions.saveSession({ ...session, progress });
    else position.set({ itemId: item.id, ...progress });
  }
  function goTo(phase) {
    const run = getRun(), item = run && find(run.itemId)?.item;
    if (!isLearn(item)) return;
    try { savePosition(item, { phase, resumeAt: now() }); } catch (error) { toast(error.message); }
    renderFocusPanel();
    panel()?.querySelector('.learning-phase[aria-current] > summary')?.focus();
    refreshMyDay();
  }
  /** A run that has begun has a place to come back to, also when it is left during its first part. Saved after the Focus
   *  delivery that showed the panel is done, never inside it. */
  function savePlaceOfNewRun(run, item, view) {
    queueMicrotask(() => { try {
      if (getRun()?.itemId !== run.itemId || viewOf(item).progress?.phase || !view.phases[view.at]) return;
      savePosition(item, { phase: view.phases[view.at].id, resumeAt: run.startedAt });
    } catch (error) { console.warn('[learning-ui] the place in the session was not saved', error); } });
  }
  function phaseHtml(phase, index, view) {
    const current = index === view.at, next = view.phases[index + 1];
    const lists = phase.lists.map(([label, entries]) => `<h3>${escape(label)}</h3><ul>${entries.map(entry => `<li>${escape(entry)}</li>`).join('')}</ul>`).join('');
    const materials = phase.materials.length ? `<h3>Materials</h3><ul>${phase.materials.map(materialHtml).join('')}</ul>` : '';
    const move = !current ? `<button type="button" class="btn sm" data-learning-phase="${phase.id}">Go to ${phase.label}</button>`
      : next ? `<button type="button" class="btn sm" data-learning-phase="${next.id}">Next: ${next.label}</button>` : '';
    return `<details class="learning-phase"${current ? ' open aria-current="step"' : ''}><summary><span>${phase.label}</span>`
      + `<span class="learning-time"${current ? ` data-learning-clock="${phase.minutes}"` : ''}>${phase.minutes ? `${phase.minutes} min` : 'no time set'}</span></summary>`
      + `<div class="learning-phase-body">${lists}${materials}${move}</div></details>`;
  }
  function tick() {
    const clock = panel()?.querySelector('[data-learning-clock]'), run = getRun();
    if (!clock || !run) return;
    const text = phaseClock(Number(clock.dataset.learningClock), phaseElapsedMs({ startedAt: run.startedAt, resumeAt: Number(panel().dataset.resumeAt) || null, now: now() }) + Number(panel().dataset.spentMs));
    if (text && clock.textContent !== text) clock.textContent = text;
  }
  /** Called by focus-mode.js whenever it shows, changes or ends a Focus phase, and by every change here. Display only: an
   *  error takes away the panel, never the Focus run or the time it logs. */
  function renderFocusPanel() {
    try { noticeRunEnd(); } catch (error) { console.warn('[learning-ui] the end of the run was not noticed', error); }
    try { drawFocusPanel(); } catch (error) {
      console.warn('[learning-ui] the session panel could not be shown', error);
      clearInterval(ticker); ticker = null; panelHtml = '';
      try { panel().hidden = true; document.getElementById('focus-overlay').classList.remove('has-learning'); } catch { /* nothing to hide */ }
    }
  }
  function drawFocusPanel() {
    returnWorkLength();
    const el = panel();
    if (!el) return;
    const run = getRun(), item = run && find(run.itemId)?.item;
    const active = isLearn(item);
    el.hidden = !active;
    el.closest('.focus-overlay')?.classList.toggle('has-learning', active);
    if (!active) { clearInterval(ticker); ticker = null; el.innerHTML = panelHtml = ''; return; }
    const { session, view, progress } = viewOf(item);
    if (!progress?.phase) savePlaceOfNewRun(run, item, view);
    el.dataset.resumeAt = progress?.resumeAt || ''; el.dataset.spentMs = view.spentMs;
    const heading = view.basic ? '<p class="learning-line"><strong>Not prepared: basic session</strong></p>' : '';
    const html = `<h2>${escape(view.title)}</h2>${view.planTitle ? `<p class="learning-line">${escape(view.planTitle)}</p>` : ''}${heading}${blockedHtml(view)}${gapsHtml(session)}`
      + view.phases.map((phase, index) => phaseHtml(phase, index, view)).join('');
    // Focus re-renders often. Unchanged content is left alone, so an open part and the keyboard position survive.
    if (html !== panelHtml) el.innerHTML = panelHtml = html;
    tick();
    if (!ticker) ticker = setInterval(tick, 1000);
  }

  function onClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (target && onActivity(target)) return;
    const unlinkButton = target?.closest('[data-learning-unlink]');
    if (unlinkButton) { event.preventDefault(); unlink(unlinkButton.dataset.learningDay, unlinkButton.dataset.learningUnlink); return; }
    const finishButton = target?.closest('[data-learning-finish]');
    if (finishButton) { event.preventDefault(); try { finish.open(finishButton.dataset.learningFinish); } catch (error) { console.warn('[learning-ui] the finish sheet could not be opened', error); toast('The sheet could not be opened. Your logged time is safe.'); } return; }
    const phaseButton = target?.closest('[data-learning-phase]');
    if (phaseButton) goTo(phaseButton.dataset.learningPhase);
  }
  function onChange(event) {
    if (event.target.name === 'activitySop') awaitsSop = null; // picked by hand: a draft that is saved later does not replace it
    const field = event.target; // sent by planning-continuity-ui.js after a redraw put the typed values back
    if (field instanceof Element && field.matches('#pc-task-form [name="activity"]')) showActivity(field.form);
  }

  return {
    finish, formHtml, takeActivity, sopAdded, chipHtml, badgeHtml, startLabel, sessionMissing, placeLost, startFocus, /** Is Focus running for this task? */ focusRuns: itemId => getRun()?.itemId === itemId, renderFocusPanel, clearSop,
    /** What a run of this task that began here at `startedAt` was: 'learning', 'ordinary', or null when that cannot be known. From what this
     *  device has stored, so also before the plan of the day is known. A task that was changed, moved or deleted since then may have been
     *  a learning one, and so may one that a session still names. */
    kindOfRun(itemId, startedAt) {
      const copies = authority()?.storedCopies?.(itemId) || [];
      if (copies.some(isLearn)) return 'learning';
      if (!copies.length || copies.some(item => item.deleted || !(item.updatedAt <= startedAt)) || position.get()?.itemId === itemId
        || sessions.listSessions().some(session => session.planItemRef?.itemId === itemId)) return null;
      return 'ordinary';
    },
    /** Another device or tab changed a session or a plan. The task form is left alone, so nothing being typed is lost. */
    refreshFromSync() { if (shown) refreshMyDay(); renderFocusPanel(); },
    attach(doc = document) {
      doc.addEventListener('click', onClick); doc.addEventListener('change', onChange);
      const screen = doc.getElementById('focus-overlay'); // every way out of Focus takes "open" off it
      if (screen) new MutationObserver(returnWorkLength).observe(screen, { attributeFilter: ['class'] });
    },
  };
}

if (typeof document !== 'undefined' && !globalThis.LearningUI) {
  const ui = createLearningUi();
  ui.attach();
  globalThis.LearningUI = ui;
  globalThis.LearningFinish = ui.finish;
  // My Day and a restored Focus session were drawn before this deferred module ran. Only an account that uses learning
  // items pays for a second My Day render.
  try {
    const layer = globalThis.PlanAuthority, target = layer?.current();
    if (target && layer.items(target).some(item => planItemActivity(item) === 'learn')) globalThis.refreshMyDayTimeline?.();
  } catch { /* the plan is still loading; its own render draws the rows */ }
  ui.renderFocusPanel();
  ui.finish.sendWaiting();
}
