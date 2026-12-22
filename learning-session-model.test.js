import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLearningSessionReadiness as readiness, createLearningSession, normalizeLearningSession } from './learning-session-model.js';

const guide = { title: 'Guide', url: 'https://example.org/', access: 'open', reachable: true };
const course = { title: 'Course', access: 'login', reachable: true };
const lesson = { objectives: ['Explain'], exercises: ['Build'], verification: ['Check'],
  materials: [guide], timebox: { learn: 5, do: 10, verify: 4, teach: 1 } };

for (const [label, changes, durationMinutes, reasons] of [
  ['exact fit', {}, 20, []],
  ['no duration', {}, undefined, []],
  ['short', {}, 19, ['timebox_exceeds_duration']],
  ['zero duration', {}, 0, ['timebox_exceeds_duration']],
  ['no split', { timebox: {} }, 20, ['missing_timebox']],
  ['empty objective', { objectives: [null, ' '] }, 20, ['missing_objective']],
  ['no exercise', { exercises: [] }, 20, ['missing_exercise']],
  ['no check', { verification: [] }, 20, ['missing_verification']],
  ['unreachable', { materials: [{ ...guide, reachable: 'true' }] }, 20, ['missing_reachable_material']],
  ['login alone', { materials: [course] }, 20, ['missing_reachable_material']],
  ['offline alone', { materials: [{ ...course, access: 'offline' }] }, 20, ['missing_reachable_material']],
  ['login with fallback', { materials: [course, guide] }, 20, []],
  ['offline with fallback', { materials: [{ ...course, access: 'offline' }, guide] }, 20, []],
]) {
  test('readiness: ' + label, () => {
    const prep = { status: reasons.length ? 'ready' : 'blocked' };
    assert.deepEqual(readiness({ ...lesson, ...changes, prep }, { durationMinutes }), { status: reasons.length ? 'blocked' : 'ready', reasons });
  });
}

test('empty is unprepared even with a claimed status; partial reports all failures', () => {
  const empty = createLearningSession({ planItemRef: 'p', prep: { status: 'ready' } }, { idGenerator: () => 'id' });
  assert.deepEqual(readiness(empty), { status: 'not_prepared', reasons: [] });
  assert.deepEqual(readiness({ tools: ['Editor'] }), { status: 'blocked',
    reasons: ['missing_objective', 'missing_exercise', 'missing_verification', 'missing_timebox', 'missing_reachable_material'] });
});

test('normalization preserves valid parts, bounds lists/text and never changes identity', () => {
  const input = { ...lesson, id: 'one', materials: [false, {}, guide], exercises: [42, ' Build '],
    tools: Array(500).fill('x'.repeat(5000)), outcome: { gaps: ['retry', null] }, progress: { phase: 'do', resumeAt: 2 } };
  const session = normalizeLearningSession(input);
  assert.equal(session.id, 'one');
  assert.throws(() => { session.id = 'two'; });
  assert.equal(session.materials.length, 1);
  assert.deepEqual(session.exercises, ['Build']);
  assert.deepEqual(session.outcome.gaps, ['retry']);
  assert.deepEqual(session.progress, input.progress);
  assert.ok(session.tools.length < 500 && session.tools[0].length < 5000);
  assert.deepEqual(normalizeLearningSession(session), session);
  assert.equal(normalizeLearningSession({ id: ' '.repeat(500) }), null);
});

test('manual session reference and outcome retain stable ids, partial progress and preparation facts', () => {
  const input = { id: 'session', planItemRef: ' item ', learningPlanId: 'p', stepId: 's',
    prep: { status: 'preparing', reason: 'checking', preparedBy: 'device', preparedAt: 42 },
    progress: { phase: 'verify', resumeAt: 'checkpoint' }, outcome: { gaps: ['later'] } };
  const normalized = normalizeLearningSession(input);
  for (const key of Object.keys(input)) assert.deepEqual(normalized[key], input[key]);
  assert.equal(normalizeLearningSession({ ...input, planItemRef: 'a'.repeat(3000) }).planItemRef, null);
});
