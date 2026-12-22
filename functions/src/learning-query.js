// functions/src/learning-query.js
//
// TASK-088 (DECISIONS #66): the two learning reads, and the one way the backend reads a learning document.
//
//   get_learning          active plans with their next unfinished step (the app's own findNextLearningPlanStep), the newest
//                         session outcomes and the gaps they carry over; with `planId`, that plan's outline with its ids
//   get_learning_session  one session, the readiness the SERVER computes for it now, its plan step and its linked plan item
//
// A learning document is the app's own sync string (learning-sync-model.js). It is decoded, shown and validated by the
// app's own functions, so the backend can never see a plan or session differently from a device. Output is bounded: what
// does not fit is counted (`...Omitted`), never silently dropped. `readiness` is always computed here; the status stored
// with a session is a record of what was true when it was prepared, and is never returned as readiness.
import { createHash } from 'node:crypto';

import { ApiError } from './errors.js';
import { createPlanRead } from './plan-read.js';
import { findNextLearningPlanStep } from '../shared/learning-plan-next-action.js';
import { getLearningPlanProgress } from '../shared/learning-plan-model.js';
import { computeLearningSessionReadiness } from '../shared/learning-session-model.js';
import { LearningSyncStateError, decodeState, encodeState, materialize, validateLocal } from '../shared/learning-sync-model.js';

/** Well under the 64 KiB response limit (action-api.js), which also has to hold the envelope around a result. */
const OUTPUT_BUDGET_BYTES = 48 * 1024;
const RECENT_OUTCOMES = 10;
const PLAN_SESSIONS = 20;
/** One plan's carried gaps may not crowd out the other plans; the full list is in get_learning_session. */
const CARRIED_GAPS_BYTES = 6 * 1024;

const sizeOf = value => Buffer.byteLength(JSON.stringify(value), 'utf8');

export function learningStoreError(error, kind) {
  if (error instanceof ApiError) return error;
  if (error instanceof LearningSyncStateError && error.code === 'unsupported-version') {
    return new ApiError('CONFLICT', 'The learning data was written by a newer version of ChronaSense and cannot be read here.', { reason: 'learning-version-unsupported' });
  }
  return new ApiError('CONFLICT', `The learning ${kind} contain incompatible data.`, { reason: `malformed-learning-${kind}` });
}

/** One learning collection as every device shows it. `state` null = nothing was ever stored.
 *  @returns {Promise<{state:object|null, items:object[], etag:string}>} */
export async function readLearning(identity, domain, kind) {
  const { value, etag } = await domain.readLearningWithEtag(identity, kind);
  return { ...openLearning(kind, value), etag };
}

export function openLearning(kind, document) {
  try {
    const state = decodeState(kind, document);
    return { state, items: state ? validateLocal(kind, materialize(kind, state)) : [] };
  } catch (error) { throw learningStoreError(error, kind); }
}

/** The revision of one plan or session: a hash of its stored registers, edit counts included. Every recorded change makes a
 *  new one, also a change back to an earlier value, so a token can never match a later state by coincidence. */
export function learningRevision(kind, state, id) {
  const node = state?.k?.[id];
  return node && !node.d ? `lrn1:${createHash('sha256').update(encodeState(kind, node), 'utf8').digest('base64url')}` : null;
}

export const isDeleted = (state, id) => state?.k?.[id]?.d === 1;

/** The step (and where it sits) inside one plan, or null. */
export function findStep(plan, stepId) {
  for (const phase of plan?.phases || []) for (const lesson of phase.lessons) {
    const step = lesson.steps.find(candidate => candidate.id === stepId);
    if (step) return { phase, lesson, step };
  }
  return null;
}

export function stepOf(plan) {
  const next = findNextLearningPlanStep(plan);
  return next && { stepId: next.stepId, stepTitle: next.stepTitle, lessonId: next.lessonId, lessonTitle: next.lessonTitle,
    phaseId: next.phaseId, phaseTitle: next.phaseTitle };
}

export const readinessOf = (session, item) => computeLearningSessionReadiness(session, { durationMinutes: item?.durationMinutes ?? undefined });

/** Of the active items linked to a session, the one the session names, else the one on the latest day (a carried copy). */
export function pickLinkedItem(linked, session) {
  const ref = session?.planItemRef;
  return linked.find(({ target, item }) => ref && target.store === ref.store && target.id === ref.targetId && item.id === ref.itemId) ?? linked[0] ?? null;
}

const recordedAtMs = session => {
  const at = session.outcome?.recordedAt;
  const ms = typeof at === 'string' ? Date.parse(at) : at;
  return Number.isFinite(ms) ? ms : 0;
};
const gapsOf = session => (Array.isArray(session?.outcome?.gaps) ? session.outcome.gaps : []);
/** Newest first; one order on every read (equal times fall back to the id). */
const byNewestOutcome = (a, b) => recordedAtMs(b) - recordedAtMs(a) || (a.id < b.id ? 1 : -1);

/** Adds entries while they fit the budget; the rest is counted, never silently dropped. */
function bounded(entries, budget) {
  const kept = [];
  for (const entry of entries) {
    const size = sizeOf(entry) + 1;
    if (size > budget.left) continue;
    budget.left -= size;
    kept.push(entry);
  }
  return { kept, omitted: entries.length - kept.length };
}

/** What a plan's latest recorded session left open: the input for preparing the next one. */
function carried(outcomes, planId) {
  const latest = outcomes.find(session => session.learningPlanId === planId);
  const gaps = bounded(gapsOf(latest), { left: CARRIED_GAPS_BYTES });
  return { carriedGaps: gaps.kept, carriedGapsOmitted: gaps.omitted, carriedGapsSessionId: latest?.id ?? null };
}

const outcomesOf = sessions => sessions.items.filter(session => session.outcome).sort(byNewestOutcome);
const authority = (nowMs, recordIds) => ({ authority: 'learning', access: 'user_scoped', ...(recordIds ? { recordIds } : {}), readAt: new Date(nowMs).toISOString() });
const notFound = (what, reason) => new ApiError('NOT_FOUND', `That ${what} does not exist.`, { reason });

export async function getLearning(identity, { domain, nowMs, parameters }) {
  const [plans, sessions] = await Promise.all([readLearning(identity, domain, 'plans'), readLearning(identity, domain, 'sessions')]);
  if (Object.hasOwn(parameters, 'planId')) return planOutline(plans, sessions, parameters, nowMs);
  const outcomes = outcomesOf(sessions);
  const open = sessions.items.filter(session => !session.outcome);
  const active = [], finished = [];
  for (const plan of plans.items) {
    const progress = getLearningPlanProgress(plan);
    // A plan without steps is still being written, not finished.
    if (progress.totalSteps && progress.completedSteps === progress.totalSteps) { finished.push({ planId: plan.id, title: plan.title }); continue; }
    const nextStep = stepOf(plan);
    active.push({ planId: plan.id, title: plan.title, revision: learningRevision('plans', plans.state, plan.id),
      totalSteps: progress.totalSteps, completedSteps: progress.completedSteps, nextStep,
      nextStepSessionId: open.findLast(session => session.learningPlanId === plan.id && session.stepId === nextStep?.stepId)?.id ?? null,
      ...carried(outcomes, plan.id) });
  }
  const budget = { left: OUTPUT_BUDGET_BYTES };
  const plansOut = bounded(active, budget);
  const recent = bounded(outcomes.slice(0, RECENT_OUTCOMES).map(session => ({ sessionId: session.id, planId: session.learningPlanId,
    stepId: session.stepId, outcome: session.outcome })), budget);
  const finishedOut = bounded(finished, budget);
  return { result: { plans: plansOut.kept, plansOmitted: plansOut.omitted, recentOutcomes: recent.kept, outcomesOmitted: outcomes.length - recent.kept.length,
    finishedPlans: finishedOut.kept, finishedPlansOmitted: finishedOut.omitted }, authority: authority(nowMs) };
}

/** One plan with every id a command needs. A phase that does not fit is listed by title and size; ask for it by `phaseId`. */
function planOutline(plans, sessions, { planId, phaseId }, nowMs) {
  const plan = plans.items.find(candidate => candidate.id === planId);
  if (!plan) throw notFound('learning plan', isDeleted(plans.state, planId) ? 'learning-plan-deleted' : 'learning-plan-absent');
  const phases = phaseId === undefined ? plan.phases : plan.phases.filter(phase => phase.id === phaseId);
  if (!phases.length && phaseId !== undefined) throw notFound('phase in that learning plan', 'learning-phase-absent');
  const budget = { left: OUTPUT_BUDGET_BYTES };
  const own = sessions.items.filter(session => session.learningPlanId === planId).reverse();
  const listed = bounded(own.slice(0, PLAN_SESSIONS).map(session => ({ sessionId: session.id, stepId: session.stepId,
    revision: learningRevision('sessions', sessions.state, session.id), hasOutcome: !!session.outcome })), { left: OUTPUT_BUDGET_BYTES / 4 });
  budget.left -= sizeOf(listed.kept);
  const outline = phases.map(phase => {
    const full = { phaseId: phase.id, title: phase.title, lessons: phase.lessons.map(lesson => ({ lessonId: lesson.id, title: lesson.title,
      steps: lesson.steps.map(step => ({ stepId: step.id, title: step.title, completed: step.completed })) })) };
    const size = sizeOf(full) + 1;
    if (size > budget.left && phaseId === undefined) {
      const { lessons: _lessons, ...head } = full;
      return { ...head, lessonsOmitted: phase.lessons.length };
    }
    budget.left -= size;
    return full;
  });
  const progress = getLearningPlanProgress(plan);
  return { result: { plan: { planId, title: plan.title, description: plan.description ?? null, revision: learningRevision('plans', plans.state, planId),
    totalSteps: progress.totalSteps, completedSteps: progress.completedSteps, nextStep: stepOf(plan), ...carried(outcomesOf(sessions), planId), phases: outline },
  sessions: listed.kept, sessionsOmitted: own.length - listed.kept.length }, authority: authority(nowMs, [planId]) };
}

export async function getLearningSession(identity, { domain, nowMs, parameters }) {
  const { sessionId } = parameters;
  const [plans, sessions] = await Promise.all([readLearning(identity, domain, 'plans'), readLearning(identity, domain, 'sessions')]);
  const session = sessions.items.find(candidate => candidate.id === sessionId);
  if (!session) throw notFound('learning session', isDeleted(sessions.state, sessionId) ? 'learning-session-deleted' : 'learning-session-absent');
  const reader = await createPlanRead(identity, { domain, nowMs });
  const linked = pickLinkedItem(await reader.itemsLinkedToSession(sessionId), session);
  const plan = plans.items.find(candidate => candidate.id === session.learningPlanId);
  const found = findStep(plan, session.stepId);
  const { id, planItemRef: _ref, prep, outcome, ...content } = session;
  return { result: {
    session: { sessionId: id, ...content, preparedBy: prep.preparedBy, preparedAt: prep.preparedAt, outcome: outcome ?? null },
    revision: learningRevision('sessions', sessions.state, id),
    readiness: readinessOf(session, linked?.item),
    step: found && { planId: plan.id, planTitle: plan.title, phaseTitle: found.phase.title, lessonTitle: found.lesson.title,
      stepId: found.step.id, stepTitle: found.step.title, completed: found.step.completed },
    planItem: linked && { target: linked.target, itemId: linked.item.id, title: linked.item.task, completed: linked.item.done === true,
      durationMinutes: linked.item.durationMinutes ?? null, revision: linked.revision },
  }, authority: authority(nowMs, [id]) };
}
