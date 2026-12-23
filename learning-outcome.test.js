// TASK-102 (DECISIONS #71): the app and the Action API share one outcome: same shape, same limits, same final-once rule.
// The Action API side is the real one (functions/src), over the in-memory account of functions/test/learning-support.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from './functions/test/learning-support.js';
import { OUTCOME_MAX_BYTES } from './functions/src/learning-action.js';
import { LEARNING_LIMITS } from './functions/src/envelope.js';
import { learningRevision } from './functions/src/learning-query.js';
import { normalizeLearningSession } from './learning-session-model.js';
import { FIELD_LIMITS, NOT_SHOWN, OUTCOME_LIMITS, buildOutcome, outcomeProblem, previousGaps, sameOutcome } from './learning-outcome.js';

const row = (objective, proof = '') => ({ objective, proof });
const typed = { rows: [row('Explain closures', 'https://example.org/note my own words'), row('Write a counter', '   ')], hard: 'Scope\n\n Lifetimes ', unclear: 'Garbage collection' };
const session = extra => normalizeLearningSession({ id: 'se1', learningPlanId: 'p1', stepId: 's2', objectives: ['Explain closures'], ...extra });
const record = (a, outcome) => a.command('learning_session_record_outcome', { sessionId: 'se1', outcome }, { expectedRevision: learningRevision('sessions', a.domain.state('sessions'), 'se1') });

test('an objective counts as achieved only with proof; without it, it is a gap', () => {
  assert.deepEqual(buildOutcome(typed), { gaps: ['Garbage collection', `${NOT_SHOWN}Write a counter`], difficulties: ['Scope', 'Lifetimes'], evidence: ['Explain closures: https://example.org/note my own words'] });
  assert.deepEqual(buildOutcome({ rows: [row('A', 'done')] }), { gaps: [], evidence: ['A: done'] }, 'nothing left open is stated, empty optional lists are left out');
  assert.deepEqual(buildOutcome({ rows: [row('A')] }), { gaps: [`${NOT_SHOWN}A`] });
});

test('the limits are the Action API\'s own', () => {
  assert.deepEqual([OUTCOME_LIMITS.entries, OUTCOME_LIMITS.text, OUTCOME_LIMITS.bytes], [LEARNING_LIMITS.outcomeList, LEARNING_LIMITS.text, OUTCOME_MAX_BYTES]);
});

test('the largest boxes fit one entry, also with a very long objective', () => {
  const outcome = buildOutcome({ rows: [row('o'.repeat(2048), 'p'.repeat(FIELD_LIMITS.proof))], unclear: 'u'.repeat(FIELD_LIMITS.text) });
  assert.equal(outcomeProblem(outcome), null);
  assert.ok(outcome.evidence[0].endsWith('p'.repeat(FIELD_LIMITS.proof)));
});

test('64 objectives and many lines are joined into 20 entries at most, without losing a line', () => {
  const rows = Array.from({ length: 64 }, (_, i) => row(`Objective ${i}`, i % 2 ? `proof ${i}` : ''));
  const outcome = buildOutcome({ rows, unclear: Array.from({ length: 30 }, (_, i) => `unclear ${i}`).join('\n') });
  assert.equal(outcomeProblem(outcome), null);
  assert.equal(outcome.gaps.join('\n').split('\n').length, 62);
  assert.equal(outcome.evidence.join('\n').split('\n').length, 32);
});

for (const [name, text, fits] of [['ASCII at the limit', 'a', true], ['three-byte text over the byte limit', '漢', false]]) test(`size: ${name}`, async () => {
  const outcome = buildOutcome({ rows: Array.from({ length: 5 }, (_, i) => row(`O${i}`, text.repeat(FIELD_LIMITS.proof))), hard: text.repeat(2000), unclear: text.repeat(2000) });
  assert.equal(outcomeProblem(outcome) === null, fits);
  const { response } = await record(api({ sessions: [session()] }), outcome);
  assert.equal(response.status === 200, fits, 'the Action API gives the same verdict');
});

test('the Action API stores the app\'s outcome unchanged, and accepts the same one again as a no-op', async () => {
  const a = api({ sessions: [session()] }), outcome = buildOutcome(typed);
  assert.equal((await record(a, outcome)).response.status, 200);
  const { recordedAt, recordedBy, ...stored } = a.domain.shown('sessions')[0].outcome;
  assert.deepEqual(stored, outcome);
  assert.deepEqual([typeof recordedAt, typeof recordedBy], ['number', 'string']);
  assert.ok(sameOutcome(a.domain.shown('sessions')[0].outcome, { ...outcome, recordedAt: 1, recordedBy: 'app' }));
});

test('an outcome the app recorded is final for the Action API: the same one is a no-op, a different one is refused', async () => {
  const outcome = buildOutcome(typed), stored = { ...outcome, recordedAt: 7, recordedBy: 'app' };
  const a = api({ sessions: [session({ outcome: stored })] });
  assert.deepEqual(a.domain.shown('sessions')[0].outcome, stored, 'the session model keeps all of it');
  assert.equal((await record(a, outcome)).response.status, 200);
  const other = await record(a, { ...outcome, gaps: [] });
  assert.equal(other.response.status, 409);
  assert.deepEqual(a.domain.shown('sessions')[0].outcome, stored);
  assert.equal(sameOutcome(stored, { ...outcome, gaps: [] }), false);
});

test('the previous gaps are those of the plan\'s latest recorded session, and only for a session still open', () => {
  const of = (id, recordedAt, gaps, learningPlanId = 'p1') => ({ id, learningPlanId, ...(gaps ? { outcome: { gaps, recordedAt } } : {}) });
  const all = [of('a', 5, ['old']), of('b', 9, ['new']), of('c', 99, ['other plan'], 'p2'), of('d', 0, null)];
  assert.deepEqual(previousGaps(all[3], all), ['new']);
  assert.deepEqual(previousGaps(all[1], all), [], 'a finished session shows its own outcome');
  assert.deepEqual(previousGaps({ id: 'x' }, all), [], 'no plan');
  assert.deepEqual(previousGaps(all[3], [all[3], of('a', 5, ['old']), { ...of('b', 9, []), outcome: { recordedAt: 9, gaps: [] } }]), [], 'the last session closed them');
});

test('64 long objectives in a non-Latin script fit without anything typed, and with typed text; the typed text is never shortened', async () => {
  const objectives = Array.from({ length: 64 }, (_, i) => `${i} ${'漢'.repeat(190)}`), typedText = 'my own words '.repeat(100).trim();
  const empty = buildOutcome({ rows: objectives.map(objective => row(objective)) });
  assert.equal(outcomeProblem(empty), null);
  assert.equal(empty.gaps.join('\n').split('\n').length, 64);
  const some = buildOutcome({ rows: objectives.map((objective, i) => row(objective, i ? '' : typedText)) });
  assert.equal(outcomeProblem(some), null);
  assert.ok(some.evidence[0].endsWith(`: ${typedText}`));
  assert.equal((await record(api({ sessions: [session()] }), some)).response.status, 200);
  assert.deepEqual(buildOutcome({ rows: [row('o'.repeat(190))] }).gaps, [`${NOT_SHOWN}${'o'.repeat(190)}`], 'an ordinary label is not shortened');
});
