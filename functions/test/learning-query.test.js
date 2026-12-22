// functions/test/learning-query.test.js — TASK-088 (DECISIONS #66): the two learning reads.
import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeLearningSession } from '../shared/learning-session-model.js';
import { READY, TOMORROW, YESTERDAY, api, item, ok, plan, record, refused, revisionOf, step } from './learning-support.js';

const session = (id, extra = {}) => normalizeLearningSession({ id, learningPlanId: 'p1', stepId: 's2', ...READY, ...extra });

test('get_learning: active plans with their next unfinished step, open session and carried gaps; finished plans apart', async () => {
  const a = api({ plans: [plan(), plan('done', [step('d1', true)]), plan('empty', [])],
    sessions: [session('old', { outcome: { gaps: ['Lifetimes'], recordedAt: 100 } }), session('new', { stepId: 's1', outcome: { gaps: ['Borrowing', 'Traits'], summary: 'ok', recordedAt: 200 } }),
      session('undated', { outcome: { gaps: ['x'] } }), session('open')] });
  const { plans, ...rest } = ok(await a.query('get_learning'));
  assert.deepEqual(plans.map(({ revision, ...value }) => { assert.match(revision, /^lrn1:/); return value; }), [
    { planId: 'p1', title: 'Plan p1', totalSteps: 3, completedSteps: 1, nextStep: { stepId: 's2', stepTitle: 'Step s2', lessonId: 'p1-le', lessonTitle: 'Lesson', phaseId: 'p1-ph', phaseTitle: 'Phase' },
      nextStepSessionId: 'open', carriedGaps: ['Borrowing', 'Traits'], carriedGapsOmitted: 0, carriedGapsSessionId: 'new' },
    { planId: 'empty', title: 'Plan empty', totalSteps: 0, completedSteps: 0, nextStep: null, nextStepSessionId: null, carriedGaps: [], carriedGapsOmitted: 0, carriedGapsSessionId: null }]);
  assert.deepEqual(rest.recentOutcomes.map(value => [value.sessionId, value.planId, value.stepId, value.outcome.gaps]),
    [['new', 'p1', 's1', ['Borrowing', 'Traits']], ['old', 'p1', 's2', ['Lifetimes']], ['undated', 'p1', 's2', ['x']]]);
  assert.deepEqual([rest.finishedPlans, rest.plansOmitted, rest.outcomesOmitted, rest.finishedPlansOmitted], [[{ planId: 'done', title: 'Plan done' }], 0, 0, 0]);
});

test('get_learning: an account without learning data, and output that stays bounded and says what it left out', async () => {
  assert.deepEqual(ok(await api().query('get_learning')), { plans: [], plansOmitted: 0, recentOutcomes: [], outcomesOmitted: 0, finishedPlans: [], finishedPlansOmitted: 0 });
  const big = 'x'.repeat(2000);
  const a = api({ plans: Array.from({ length: 400 }, (_, i) => plan(`p${i}`, [step(`p${i}-s`)])),
    sessions: Array.from({ length: 30 }, (_, i) => session(`s${i}`, { learningPlanId: 'p0', outcome: { gaps: Array(20).fill(big), recordedAt: i } })) });
  const response = await a.query('get_learning');
  const result = ok(response);
  assert.ok(Buffer.byteLength(response.payload) < 64 * 1024);
  assert.ok(result.plansOmitted > 0); assert.equal(result.plans.length + result.plansOmitted, 400);
  assert.equal(result.recentOutcomes.length + result.outcomesOmitted, 30);
  assert.equal(result.plans[0].carriedGaps.length + result.plans[0].carriedGapsOmitted, 20);
});

test('get_learning with planId: every id a command needs, one phase on request, large phases listed without their lessons', async () => {
  const a = api({ plans: [plan(), { ...plan('big'), phases: Array.from({ length: 6 }, (_, p) => ({ id: `ph${p}`, title: `Phase ${p}`,
    lessons: [{ id: `le${p}`, title: 'L', steps: Array.from({ length: 200 }, (_, s) => step(`st${p}-${s}`)) }] })) }], sessions: [session('one', { outcome: { gaps: ['g'] } })] });
  const small = ok(await a.query('get_learning', { planId: 'p1' }));
  assert.deepEqual(small.plan.phases, [{ phaseId: 'p1-ph', title: 'Phase', lessons: [{ lessonId: 'p1-le', title: 'Lesson',
    steps: [['s1', true], ['s2', false], ['s3', false]].map(([stepId, completed]) => ({ stepId, title: `Step ${stepId}`, completed })) }] }]);
  assert.deepEqual([small.sessions.map(({ revision: _revision, ...value }) => value), small.plan.carriedGaps], [[{ sessionId: 'one', stepId: 's2', hasOutcome: true }], ['g']]);
  const big = ok(await a.query('get_learning', { planId: 'big' })).plan.phases;
  assert.equal(big.length, 6);
  const omitted = big.find(phase => phase.lessonsOmitted);
  assert.deepEqual(omitted, { phaseId: omitted.phaseId, title: omitted.title, lessonsOmitted: 1 });
  assert.equal(ok(await a.query('get_learning', { planId: 'big', phaseId: omitted.phaseId })).plan.phases[0].lessons[0].steps.length, 200);
  refused(await a.query('get_learning', { planId: 'big', phaseId: 'nope' }), 'NOT_FOUND', 'learning-phase-absent');
  refused(await a.query('get_learning', { planId: 'nope' }), 'NOT_FOUND', 'learning-plan-absent');
});

test('get_learning_session: content, step, linked item, and readiness computed now, never the stored status', async () => {
  const linked = item('gym', { activity: 'learn', learningSessionId: 'one', durationMinutes: 30, when: '18:00', whenTz: 'Asia/Manila' });
  const lying = { prep: { status: 'ready', reason: '', preparedBy: 'x', preparedAt: 5 } };
  const a = api({ plans: [plan()], sessions: [session('one', lying), session('bare', { ...lying, materials: [], learningPlanId: 'gone' })],
    room: { calendarPlans: { [TOMORROW]: record([linked]) } } });
  const one = ok(await a.query('get_learning_session', { sessionId: 'one' }));
  assert.deepEqual(one.readiness, { status: 'blocked', reasons: ['timebox_exceeds_duration'] });
  assert.deepEqual(one.planItem, { target: { store: 'calendar', id: TOMORROW, date: TOMORROW.slice(5) }, itemId: 'gym', title: 'Task gym', completed: false, durationMinutes: 30, revision: revisionOf(linked) });
  assert.deepEqual(one.step, { planId: 'p1', planTitle: 'Plan p1', phaseTitle: 'Phase', lessonTitle: 'Lesson', stepId: 's2', stepTitle: 'Step s2', completed: false });
  assert.deepEqual([one.session.sessionId, one.session.objectives, one.session.outcome, one.session.preparedAt, 'prep' in one.session], ['one', READY.objectives, null, 5, false]);
  const bare = ok(await a.query('get_learning_session', { sessionId: 'bare' }));
  assert.deepEqual([bare.step, bare.planItem, bare.readiness.reasons], [null, null, ['missing_reachable_material']]);
  refused(await a.query('get_learning_session', { sessionId: 'nope' }), 'NOT_FOUND', 'learning-session-absent');
});

test('get_learning_session follows the link to where the item is now, and ignores a deleted copy', async () => {
  const link = { activity: 'learn', learningSessionId: 'one' };
  const relocationRevision = { schemaVersion: 1, sequence: 1, fromDayId: YESTERDAY, toDayId: TOMORROW, updatedAt: 9, updatedBy: 'phone' };
  const a = api({ sessions: [session('one', { planItemRef: { store: 'calendar', targetId: YESTERDAY, itemId: 'gym' } })],
    room: { calendarPlans: { [YESTERDAY]: record([item('gym', { ...link, deleted: true, movedToDayId: TOMORROW, relocationRevision, updatedAt: 9 })]),
      [TOMORROW]: record([item('gym', { ...link, relocationRevision, updatedAt: 9 })]) } } });
  assert.equal(ok(await a.query('get_learning_session', { sessionId: 'one' })).planItem.target.id, TOMORROW);
});

test('parameters and scope: exact, and no way to name another account', async () => {
  const a = api({ plans: [plan()] });
  for (const [kind, parameters, reason] of [['get_learning', { uid: 'x' }, 'unknown-parameters'], ['get_learning', { planId: '' }, 'learning-id'], ['get_learning', { phaseId: 'x' }, 'learning-phase-id'],
    ['get_learning_session', {}, 'learning-id'], ['get_learning_session', { sessionId: 'x'.repeat(257) }, 'learning-id']]) refused(await a.query(kind, parameters), 'INVALID_INPUT', reason);
  refused(await a.query('get_learning', {}, { scopes: ['chronasense:learning.write'] }), 'FORBIDDEN');
  refused(await a.query('get_learning', { planId: '__proto__' }), 'NOT_FOUND');
});
