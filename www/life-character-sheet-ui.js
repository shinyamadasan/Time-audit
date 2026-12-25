// Life Character Sheet — UI (Phase 7 V1).
//
// Renders the read-only "where am I right now?" snapshot into #life-character-sheet-root.
// It reads three local stores (Life Ledger runtime, Learning Plan repository, Capability
// profile) ONCE per render, hands them to the pure buildLifeCharacterSheet() projection, and
// paints the result. It never writes to any of them, never queries Meal or Workout, and
// never revises/tombstones a ledger event.
//
// No coaching, no scores, no red/yellow/green judgment — facts and honest coverage only.

import { createLocalLifeLedgerStore } from './life-ledger-runtime.js';
import { createLearningPlanRepository } from './learning-plan-repository.js';
import { createCapabilityCareerRepository } from './capability-career-repository.js';
import { buildLifeCharacterSheet } from './life-character-sheet-model.js';

let initialized = false;

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mount() {
  return document.getElementById('life-character-sheet-root');
}

// Resolve the same reference zone the Life Feed uses, so both surfaces bucket "today" the
// same way for the same events. Honours an explicit 'UTC' choice (mapped to 'Etc/UTC', which
// buildLifeFeed accepts) instead of silently falling back to the browser zone.
function referenceTimeZone() {
  let hint = '';
  try {
    hint = (window.settings && window.settings.timezone) || globalThis.localStorage?.getItem('ta3-tz') || '';
  } catch {
    hint = '';
  }
  const normalized = hint === 'UTC' ? 'Etc/UTC' : hint;
  try {
    if (normalized) {
      new Intl.DateTimeFormat('en-US', { timeZone: normalized });
      return normalized;
    }
  } catch {
    // not a usable IANA zone — fall through
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Etc/UTC';
  } catch {
    return 'Etc/UTC';
  }
}

// Read every source defensively — a single unreadable store must not blank the whole sheet.
function loadInputs() {
  const notes = [];
  let ledgerEvents = [];
  try {
    ledgerEvents = createLocalLifeLedgerStore().listEvents();
  } catch (err) {
    notes.push(`Life Ledger could not be read (${err && err.message ? err.message : 'unknown error'}).`);
  }
  let learningPlans = [];
  try {
    learningPlans = createLearningPlanRepository().listPlans();
  } catch (err) {
    notes.push(`Learning plans could not be read (${err && err.message ? err.message : 'unknown error'}).`);
  }
  let capabilityProfile = null;
  try {
    capabilityProfile = createCapabilityCareerRepository().loadProfile();
  } catch (err) {
    notes.push(`Career profile could not be read (${err && err.message ? err.message : 'unknown error'}).`);
  }
  return { ledgerEvents, learningPlans, capabilityProfile, notes };
}

// ── small render helpers ─────────────────────────────────────────────────────────────────
function minutesLabel(mins) {
  const n = Math.round(mins || 0);
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function countLabel(n, one, many) {
  return `${n} ${n === 1 ? one : (many || `${one}s`)}`;
}

function dayKeyLabel(dayKey, todayKey) {
  if (!dayKey) return '';
  if (dayKey === todayKey) return 'today';
  const [y, mo, d] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  const sameYear = todayKey.slice(0, 4) === dayKey.slice(0, 4);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Etc/UTC', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' })
  }).format(date);
}

function asOfLabel(todayKey) {
  const [y, mo, d] = todayKey.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'Etc/UTC', month: 'short', day: 'numeric', year: 'numeric' })
    .format(new Date(Date.UTC(y, mo - 1, d)));
}

function statLine(label, value) {
  return `<div class="lcs-stat tb-row"><span class="lcs-stat-label tb-name">${escapeHtml(label)}</span>`
    + `<span class="lcs-stat-value tb-val">${escapeHtml(value)}</span></div>`;
}

function noteLine(text) {
  return `<p class="lcs-note tb-row">${escapeHtml(text)}</p>`;
}

// Nothing recorded yet: one line, and the way to the screen that fills it.
function emptyLine(text, view = '', label = '') {
  return `<div class="lcs-blank"><p>${escapeHtml(text)}</p>`
    + (view ? `<button type="button" class="tb-btn" data-life-open="${view}">${escapeHtml(label)}</button>` : '')
    + `</div>`;
}

const COVERAGE_TEXT = {
  active: 'Updates on its own',
  'no-events-yet': 'Connected, nothing recorded yet',
  'loaded-not-live': 'Loaded from an import, not updating automatically',
  'not-connected': 'Not connected to ChronaSense yet',
  unreadable: 'Stored data could not be read'
};

function coverageLine(cov, todayKey) {
  const text = COVERAGE_TEXT[cov.state] || 'Status unknown';
  const stamp = cov.lastEventDayKey ? ` · last entry ${escapeHtml(dayKeyLabel(cov.lastEventDayKey, todayKey))}` : '';
  return `<p class="lcs-coverage" data-state="${escapeHtml(cov.state)}">${escapeHtml(text)}${stamp}</p>`;
}

function section(title, innerHtml, coverage, todayKey) {
  return `<section class="lcs-section tb-section">`
    + `<div class="tb-heading"><h3 class="lcs-section-title tb-h">${escapeHtml(title)}</h3></div>`
    + `<div class="tb-card"><div class="tb-rows">${innerHtml}</div>`
    + (coverage ? coverageLine(coverage, todayKey) : '')
    + `</div></section>`;
}

// ── per-domain blocks ────────────────────────────────────────────────────────────────────
function focusBlock(sheet) {
  const f = sheet.focus;
  if (f.status !== 'data') {
    return section('Time & Focus', emptyLine('No focus sessions logged yet.', 'today', 'Open My Day'), sheet.coverage.focus, sheet.todayKey);
  }
  const parts = [
    statLine('Focus today', `${countLabel(f.today.sessions, 'session')} · ${minutesLabel(f.today.minutes)}`),
    statLine('Last 7 days', `${countLabel(f.last7Days.sessions, 'session')} · ${minutesLabel(f.last7Days.minutes)}`)
  ];
  if (f.latest) {
    const when = dayKeyLabel(f.latest.dayKey, sheet.todayKey);
    const mins = f.latest.minutes != null ? ` · ${minutesLabel(f.latest.minutes)}` : '';
    parts.push(statLine('Most recent', `${f.latest.title}${mins} (${when})`));
  }
  return section('Time & Focus', parts.join(''), sheet.coverage.focus, sheet.todayKey);
}

function timeBlock(sheet) {
  const t = sheet.time;
  if (t.status !== 'data') return ''; // activity_logged is not live — folded into coverage footer only
  const parts = [
    statLine('Logged today', `${countLabel(t.today.sessions, 'entry', 'entries')} · ${minutesLabel(t.today.minutes)}`),
    statLine('Last 7 days', `${countLabel(t.last7Days.sessions, 'entry', 'entries')} · ${minutesLabel(t.last7Days.minutes)}`)
  ];
  return section('Logged activity', parts.join(''), sheet.coverage.time, sheet.todayKey);
}

function learningBlock(sheet) {
  const l = sheet.learning;
  const parts = [];
  if (l.status === 'no-plans') {
    parts.push(emptyLine('No learning plan yet.', 'learning', 'Open learning plans'));
  } else if (l.activePlan) {
    const p = l.activePlan;
    parts.push(statLine('Most recent plan', p.title));
    if (p.hasSteps) {
      parts.push(
        `<div class="lcs-progress-row tb-row">`
        + `<progress class="lcs-progress" aria-label="Steps complete" value="${p.completedSteps}" max="${p.totalSteps}"></progress>`
        + `<span class="lcs-progress-label">${p.completedSteps} / ${p.totalSteps} steps</span>`
        + `</div>`
      );
      if (p.isComplete) {
        parts.push(noteLine('All steps in this plan are complete.'));
      } else if (p.nextStep) {
        const context = [p.nextStep.lessonTitle, p.nextStep.phaseTitle].filter(Boolean).join(' · ');
        parts.push(statLine('Next unfinished step', p.nextStep.stepTitle + (context ? ` (${context})` : '')));
      }
    } else {
      parts.push(noteLine('This plan has no steps yet.'));
    }
    if (l.planCount > 1) parts.push(noteLine(`${l.planCount - 1} other ${l.planCount - 1 === 1 ? 'plan' : 'plans'} not shown.`));
  }
  if (l.latestCompletedStep && l.latestCompletedStep.stepLabel) {
    const when = dayKeyLabel(l.latestCompletedStep.dayKey, sheet.todayKey);
    const plan = l.latestCompletedStep.planTitle ? ` · ${l.latestCompletedStep.planTitle}` : '';
    parts.push(statLine('Last step completed', `${l.latestCompletedStep.stepLabel}${plan} (${when})`));
  }
  parts.push(statLine('Steps completed in last 7 days', String(l.recentCompletions7d)));
  return section('Learning', parts.join(''), sheet.coverage.learning, sheet.todayKey);
}

const CAPABILITY_FOOTNOTE = '<p class="lcs-coverage" data-state="active">What you entered in Career. Nothing here is guessed from your activity.</p>';

const CAREER_TITLE = 'Career & Skills';

function capabilityBlock(sheet) {
  const c = sheet.capability;
  if (c.status === 'no-data') {
    return section(CAREER_TITLE, emptyLine('No career target or skills entered yet.', 'career', 'Open Career'));
  }
  if (c.status === 'unreadable') {
    return section(CAREER_TITLE, noteLine('Your career profile could not be read.'));
  }
  const parts = [];
  parts.push(statLine('Career target', c.careerTarget ? c.careerTarget.title
    : (c.activeCareerTargetCount ? `${c.activeCareerTargetCount} active` : 'None set')));
  parts.push(statLine('Skills', String(c.trackedSkillCount)));
  const d = c.dimensionEvidence;
  parts.push(statLine('Proof', String(c.totalEvidence)));
  parts.push(
    `<div class="lcs-dims">`
    + [['knowledge', 'Knowledge'], ['practice', 'Practice'], ['execution', 'Real work'], ['shipping', 'Delivered'], ['portfolio', 'Portfolio']].map(([dim, label]) =>
      `<span class="lcs-dim"><span class="lcs-dim-label">${label}</span>`
      + `<span class="lcs-dim-count">${d[dim] || 0}</span></span>`).join('')
    + `</div>`
  );
  parts.push(statLine('Active projects', String(c.trackedProjectCount)));
  parts.push(statLine('Portfolio pieces', String(c.portfolioArtifactCount)));
  return section(CAREER_TITLE, `${parts.join('')}</div><div>${CAPABILITY_FOOTNOTE}`);
}

function workoutBlock(sheet) {
  const w = sheet.workout;
  if (w.status !== 'data') {
    return section('Workouts', emptyLine('No workouts recorded here yet.'), sheet.coverage.workout, sheet.todayKey);
  }
  const parts = [
    statLine('Last 7 days', countLabel(w.last7Days.count, 'workout')),
    statLine('Total recorded', countLabel(w.allTime.count, 'workout'))
  ];
  if (w.latest) {
    parts.push(statLine('Most recent', `${w.latest.workoutName} (${dayKeyLabel(w.latest.dayKey, sheet.todayKey)})`));
  }
  if (w.duration.workoutsWithKnownDuration > 0) {
    const scope = w.duration.workoutsWithKnownDuration === w.duration.workoutsTotal
      ? ''
      : ` (${w.duration.workoutsWithKnownDuration} of ${w.duration.workoutsTotal} with known duration)`;
    parts.push(statLine('Known duration total', `${minutesLabel(w.duration.knownDurationMinutes)}${scope}`));
  }
  return section('Workouts', parts.join(''), sheet.coverage.workout, sheet.todayKey);
}

function mealBlock(sheet) {
  const m = sheet.meal;
  if (m.status !== 'data') {
    return section('Meals', emptyLine('No meals recorded here yet.'), sheet.coverage.meal, sheet.todayKey);
  }
  const parts = [
    statLine('Prepared (last 7 days)', countLabel(m.last7Days.prepared, 'meal')),
    statLine('Portions eaten (last 7 days)', `${m.last7Days.consumed} logged · ${m.last7Days.portionsConsumed} ${m.last7Days.portionsConsumed === 1 ? 'portion' : 'portions'}`)
  ];
  if (m.latestPrepared) {
    parts.push(statLine('Last prepared', `${m.latestPrepared.mealName} (${dayKeyLabel(m.latestPrepared.preparedDate, sheet.todayKey)})`));
  }
  if (m.latestConsumed) {
    parts.push(statLine('Last eaten', `${m.latestConsumed.mealName} (${dayKeyLabel(m.latestConsumed.dayKey, sheet.todayKey)})`));
  }
  return section('Meals', parts.join(''), sheet.coverage.meal, sheet.todayKey);
}

// Two connections that are both still missing say so once, not in two cards.
function healthBlocks(sheet) {
  const { workout, meal } = sheet.coverage;
  if (sheet.workout.status !== 'data' && sheet.meal.status !== 'data' && workout && meal && workout.state === meal.state) {
    return [section('Workouts & Meals', emptyLine('No workouts recorded here yet.') + emptyLine('No meals recorded here yet.'), workout, sheet.todayKey)];
  }
  return [workoutBlock(sheet), mealBlock(sheet)];
}

function render() {
  const root = mount();
  if (!root) return;

  const { ledgerEvents, learningPlans, capabilityProfile, notes } = loadInputs();
  let sheet;
  try {
    sheet = buildLifeCharacterSheet({
      ledgerEvents,
      learningPlans,
      capabilityProfile,
      now: new Date(),
      referenceTimeZone: referenceTimeZone()
    });
  } catch (err) {
    root.innerHTML = `<p class="lcs-error" role="alert">Your overview could not be shown: ${escapeHtml(err && err.message ? err.message : 'unknown error')}</p>`;
    return;
  }

  const parts = [
    `<p class="lcs-generated tb-note">As of ${escapeHtml(asOfLabel(sheet.todayKey))} · ${escapeHtml(sheet.referenceTimeZone)}</p>`,
    notes.length ? `<div class="tb-card tb-rows lcs-notes" role="status">${notes.map(noteLine).join('')}</div>` : '',
    focusBlock(sheet),
    timeBlock(sheet),
    learningBlock(sheet),
    capabilityBlock(sheet),
    ...healthBlocks(sheet)
  ];
  if (sheet.skippedLedgerEvents) {
    parts.push(`<p class="lcs-note tb-note">${sheet.skippedLedgerEvents} saved `
      + `${sheet.skippedLedgerEvents === 1 ? 'event' : 'events'} could not be read.</p>`);
  }
  root.innerHTML = parts.filter(Boolean).join('');
}

// ── Life view sub-navigation (Overview · Timeline · Next step) ────────────────────────────
const LIFE_SUBVIEWS = ['sheet', 'timeline', 'next'];
const LIFE_SUBVIEW_SUBTITLES = {
  sheet: 'Where things stand today. Facts only, no scores or advice.',
  timeline: 'Learning steps and focus sessions appear now. Time, workouts and meals join as their integrations are connected.',
  next: 'At most one suggested next step, built only from your own plans, targets and career notes.'
};

function showLifeSubview(view) {
  const active = LIFE_SUBVIEWS.includes(view) ? view : 'sheet';
  const roots = {
    sheet: document.getElementById('life-character-sheet-root'),
    timeline: document.getElementById('life-feed-root'),
    next: document.getElementById('cross-domain-intelligence-root')
  };
  const btns = {
    sheet: document.getElementById('life-subnav-sheet'),
    timeline: document.getElementById('life-subnav-timeline'),
    next: document.getElementById('life-subnav-next')
  };
  for (const key of LIFE_SUBVIEWS) {
    if (roots[key]) roots[key].hidden = key !== active;
    if (btns[key]) {
      btns[key].classList.toggle('active', key === active);
      btns[key].setAttribute('aria-pressed', String(key === active));
    }
  }
  const subtitle = document.getElementById('life-view-subtitle');
  if (subtitle) subtitle.textContent = LIFE_SUBVIEW_SUBTITLES[active];
  try {
    globalThis.localStorage?.setItem('ta3-life-subview', active);
  } catch {
    // preference persistence is best-effort only
  }
  if (active === 'sheet') {
    render();
  } else if (active === 'timeline' && typeof window.renderLifeFeed === 'function') {
    window.renderLifeFeed();
  } else if (active === 'next' && typeof window.renderCrossDomainIntelligence === 'function') {
    window.renderCrossDomainIntelligence();
  }
}

function initialSubview() {
  try {
    const stored = globalThis.localStorage?.getItem('ta3-life-subview');
    return LIFE_SUBVIEWS.includes(stored) ? stored : 'sheet';
  } catch {
    return 'sheet';
  }
}

function onSubnavClick(event) {
  const open = event.target.closest('[data-life-open]');
  if (open && typeof window.showView === 'function') { window.showView(open.getAttribute('data-life-open')); return; }
  const btn = event.target.closest('[data-life-view]');
  if (!btn) return;
  showLifeSubview(btn.getAttribute('data-life-view'));
}

function init() {
  if (initialized) return;
  initialized = true;
  const view = document.getElementById('view-life');
  if (view) view.addEventListener('click', onSubnavClick);
}

// Entry point called by showView('life').
export function renderLifeView() {
  init();
  showLifeSubview(initialSubview());
}

if (typeof window !== 'undefined') {
  window.renderLifeView = renderLifeView;
  window.renderLifeCharacterSheet = render;
  init();
}
