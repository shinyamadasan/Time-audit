// functions/test/learning-action.test.js — TASK-088 (DECISIONS #66): the three learning commands through the real pipeline
// (signature, envelope, scope, nonce, receipt), over a store that applies the new rules. The same flows run against the
// real rules, REST transport and Firebase SDK in learning-action-emulator.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';

import { completeStep, renameStep } from '../shared/learning-plan-model.js';
import { stampLocal, encodeState } from '../shared/learning-sync-model.js';
import { OUTCOME_MAX_BYTES, SESSION_MAX_BYTES } from '../src/learning-action.js';
import { READY, TOMORROW, YESTERDAY, api, item, lost, ok, once, plan, record, refused, revisionOf } from './learning-support.js';

const UPSERT = 'learning_plan_upsert', PREPARE = 'learning_session_prepare', OUTCOME = 'learning_session_record_outcome';
const planRevision = async (a, planId = 'p1') => ok(await a.query('get_learning', { planId })).plan.revision;
const sessionRevision = async (a, sessionId) => ok(await a.query('get_learning_session', { sessionId })).revision;
const base = { planId: 'p1', stepId: 's2' };
const attachTo = (value, target = TOMORROW) => ({ target: { store: 'calendar', id: target }, itemId: value.id, itemRevision: revisionOf(value, target) });

test('upsert creates a plan with ids of its own; the same action again answers from the receipt and writes nothing', async () => {
  const a = api();
  const parameters = { title: ' Rust ', description: 'Systems', phases: [{ title: 'Basics', lessons: [{ title: 'Ownership', steps: [{ title: 'Read' }, { title: 'Do' }] }] }] };
  const { actionId, response } = await a.command(UPSERT, parameters);
  const result = ok(response);
  assert.deepEqual([result.created, result.changed, result.deleted, result.previousRevision, result.added, result.idempotentReplay],
    [true, true, false, null, { phases: 1, lessons: 1, steps: 2 }, false]);
  const [stored] = a.domain.shown('plans');
  assert.equal(stored.id, `lp1_${actionId.slice(5)}`); assert.equal(stored.title, 'Rust');
  assert.equal(result.nextStepId, stored.phases[0].lessons[0].steps[0].id);
  assert.equal(result.revision, await planRevision(a, stored.id), 'the revision a read returns');
  const before = a.domain.docs.plans;
  const again = ok((await a.command(UPSERT, parameters, { actionId })).response);
  assert.deepEqual(again, { ...result, idempotentReplay: true });
  assert.equal(a.domain.docs.plans, before); assert.deepEqual(a.domain.learningWrites, ['plans']);
  refused((await a.command(UPSERT, { ...parameters, title: 'Other' }, { actionId })).response, 'IDEMPOTENCY_CONFLICT');
  assert.ok(!JSON.stringify(a.receipt(actionId)).includes('Ownership'), 'a receipt holds no learning content');
});

test('upsert appends at every level; existing ids, titles, order and completion are untouched', async () => {
  const a = api({ plans: [plan(), plan('p2')] });
  const before = a.domain.shown('plans');
  const revision = await planRevision(a);
  const { response } = await a.command(UPSERT, { planId: 'p1', phases: [
    { phaseId: 'p1-ph', lessons: [{ lessonId: 'p1-le', steps: [{ title: 'S4' }] }, { title: 'New lesson', steps: [{ title: 'L2S1' }] }] }, { title: 'Phase 2' }] }, { expectedRevision: revision });
  const result = ok(response);
  assert.deepEqual([result.created, result.added, result.nextStepId, result.previousRevision], [false, { phases: 1, lessons: 1, steps: 2 }, 's2', revision]);
  assert.notEqual(result.revision, revision);
  const [after, other] = a.domain.shown('plans');
  assert.deepEqual(other, before[1]);
  assert.deepEqual(after.phases.map(phase => phase.title), ['Phase', 'Phase 2']);
  assert.deepEqual(after.phases[0].lessons.map(lesson => lesson.title), ['Lesson', 'New lesson']);
  assert.deepEqual(after.phases[0].lessons[0].steps.slice(0, 3), before[0].phases[0].lessons[0].steps);
  assert.equal(after.phases[0].lessons[0].steps[3].title, 'S4');
});

test('upsert refuses a stale revision, an absent or deleted plan, and an unknown phase or lesson; nothing is written', async () => {
  const a = api({ plans: [plan(), plan('gone')] });
  const revision = await planRevision(a), goneRevision = await planRevision(a, 'gone');
  const phone = a.domain.device('phone'); phone.pull('plans');
  phone.edit('plans', plans => plans.filter(value => value.id !== 'gone')); phone.push('plans');
  const add = phases => ({ planId: 'p1', phases });
  refused((await a.command(UPSERT, { planId: 'gone', phases: [{ title: 'x' }] }, { expectedRevision: goneRevision })).response, 'NOT_FOUND', 'learning-plan-deleted');
  refused((await a.command(UPSERT, { planId: 'never', phases: [{ title: 'x' }] }, { expectedRevision: revision })).response, 'NOT_FOUND', 'learning-plan-absent');
  refused((await a.command(UPSERT, add([{ phaseId: 'nope', lessons: [{ title: 'x' }] }]), { expectedRevision: revision })).response, 'NOT_FOUND', 'learning-phase-absent');
  refused((await a.command(UPSERT, add([{ phaseId: 'p1-ph', lessons: [{ lessonId: 'nope', steps: [{ title: 'x' }] }] }]), { expectedRevision: revision })).response, 'NOT_FOUND', 'learning-lesson-absent');
  phone.edit('plans', ([p]) => [completeStep(p, 's2', { clock: () => '2026-09-02T00:00:00.000Z' })]); phone.push('plans');
  const stale = await a.command(UPSERT, add([{ title: 'x' }]), { expectedRevision: revision });
  assert.equal(refused(stale.response, 'STALE_REVISION').details.currentRevision, await planRevision(a));
  assert.deepEqual(a.domain.learningWrites, []);
  // The refusal is terminal for that action ID, even once the revision would fit again.
  refused((await a.command(UPSERT, add([{ title: 'x' }]), { expectedRevision: revision, actionId: stale.actionId })).response, 'STALE_REVISION', 'terminal-rejection');
});

test('two writers: an app edit that commits between the server read and its write is merged, not lost, in either order', async () => {
  const hooks = {};
  const a = api({ plans: [plan()] }, hooks);
  const phone = a.domain.device('device_a'); phone.pull('plans');
  hooks.beforeLearningPut = once(() => { phone.edit('plans', plans => [...plans, plan('from-app')]); phone.push('plans'); });
  const created = ok((await a.command(UPSERT, { title: 'From server', phases: [{ title: 'P' }] })).response);
  assert.deepEqual(a.domain.learningWrites, ['plans'], 'the first attempt met a changed document and wrote nothing');
  assert.deepEqual(a.domain.shown('plans').map(p => p.title), ['Plan p1', 'Plan from-app', 'From server']);
  // The device still holds its older state; its next merge keeps both sides, and both devices show the same.
  phone.edit('plans', plans => plans.map(p => (p.id === 'p1' ? renameStep(p, 's3', 'renamed on the phone', { clock: () => '2026-09-03T00:00:00.000Z' }) : p)));
  phone.push('plans');
  const laptop = a.domain.device('device_b'); laptop.pull('plans');
  assert.deepEqual(laptop.shown('plans'), phone.shown('plans'));
  assert.ok(laptop.shown('plans').some(p => p.id === created.planId));
  assert.equal(laptop.shown('plans')[0].phases[0].lessons[0].steps[2].title, 'renamed on the phone');
});

test('two writers on one plan: a concurrent edit makes the append stale instead of guessing; no tombstone is ever revived', async () => {
  const hooks = {};
  const a = api({ plans: [plan()] }, hooks);
  const revision = await planRevision(a);
  const phone = a.domain.device('device_a'); phone.pull('plans');
  hooks.beforeLearningPut = once(() => { phone.edit('plans', () => []); phone.push('plans'); });
  refused((await a.command(UPSERT, { planId: 'p1', phases: [{ title: 'x' }] }, { expectedRevision: revision })).response, 'NOT_FOUND', 'learning-plan-deleted');
  assert.deepEqual(a.domain.shown('plans'), []); assert.deepEqual(a.domain.learningWrites, []);
});

test('a lost response: the write landed, so the same action answers applied and never writes twice', async () => {
  const hooks = { afterLearningPut: once(lost) };
  const a = api({ plans: [plan()] }, hooks);
  const { response } = await a.command(UPSERT, { title: 'Once' });
  assert.equal(ok(response).changed, true, 'the next look finds it');
  assert.equal(a.domain.shown('plans').length, 2); assert.deepEqual(a.domain.learningWrites, ['plans']);
});

test('a crash after the write: PENDING_UNKNOWN, and a later retry proves it, also when it was edited or deleted since', async () => {
  for (const since of ['nothing', 'edited', 'deleted']) {
    const hooks = {};
    const a = api({ plans: [plan()] }, hooks);
    let dead = false;
    hooks.afterLearningPut = () => { dead = true; };
    hooks.beforeLearningRead = () => { if (dead) lost(); };
    const { actionId, response } = await a.command(UPSERT, { title: 'Crash' });
    refused(response, 'PENDING_UNKNOWN');
    hooks.beforeLearningRead = hooks.afterLearningPut = null;
    const phone = a.domain.device('device_a'); phone.pull('plans');
    if (since === 'edited') phone.edit('plans', plans => plans.map(p => (p.id === 'p1' ? p : { ...p, title: 'Mine now' })));
    if (since === 'deleted') phone.edit('plans', plans => plans.filter(p => p.id === 'p1'));
    phone.push('plans');
    const before = a.domain.docs.plans;
    const again = ok((await a.command(UPSERT, { title: 'Crash' }, { actionId, later: 60_000 })).response);
    assert.deepEqual([again.idempotentReplay, again.changed, again.deleted, again.revision === null], [true, true, since === 'deleted', since === 'deleted'], since);
    assert.equal(a.domain.docs.plans, before, 'nothing written again');
  }
});

test('an append or update that landed and was then edited over is still proven by its own registers', async () => {
  const hooks = {};
  const a = api({ plans: [plan()] }, hooks);
  const revision = await planRevision(a);
  let dead = false;
  hooks.afterLearningPut = () => { dead = true; }; hooks.beforeLearningRead = () => { if (dead) lost(); };
  const parameters = { planId: 'p1', phases: [{ title: 'Added' }] };
  const { actionId, response } = await a.command(UPSERT, parameters, { expectedRevision: revision });
  refused(response, 'PENDING_UNKNOWN');
  hooks.beforeLearningRead = hooks.afterLearningPut = null;
  const phone = a.domain.device('device_a'); phone.pull('plans');
  phone.edit('plans', ([p]) => [{ ...p, phases: p.phases.slice(0, 1), updatedAt: '2026-09-04T00:00:00.000Z' }]); phone.push('plans');
  const again = ok((await a.command(UPSERT, parameters, { actionId, expectedRevision: revision, later: 60_000 })).response);
  assert.equal(again.changed, true);
  assert.equal(a.domain.shown('plans')[0].phases.length, 1, 'the owner removed the addition and it stays removed');
});

test('prepare stores the content; the status is the server\'s own verdict', async () => {
  const a = api({ plans: [plan()] });
  const ready = ok((await a.command(PREPARE, { ...base, ...READY })).response);
  assert.deepEqual([ready.readiness, ready.created, ready.attachment], [{ status: 'ready', reasons: [] }, true, null]);
  const blocked = ok((await a.command(PREPARE, { ...base, ...READY, exercises: [], materials: [{ title: 'Course', access: 'login', url: 'https://example.org', reachable: true, checkedAt: '2026-09-20T10:00:00Z' }] })).response);
  assert.deepEqual(blocked.readiness, { status: 'blocked', reasons: ['missing_exercise', 'missing_reachable_material'] });
  const empty = ok((await a.command(PREPARE, base)).response);
  assert.deepEqual(empty.readiness, { status: 'not_prepared', reasons: [] });
  const stored = a.domain.shown('sessions');
  assert.deepEqual(stored.map(session => session.prep.status), ['ready', 'blocked', 'not_prepared']);
  assert.equal(stored[1].prep.reason, 'missing_exercise, missing_reachable_material');
  assert.deepEqual([stored[0].learningPlanId, stored[0].stepId, stored[0].timebox, stored[0].prep.preparedBy], ['p1', 's2', { learn: 20, do: 20, verify: 10, teach: 0 }, 'chatgpt_plugin']);
  refused((await a.command(PREPARE, { ...base, ...READY, prep: { status: 'ready' } })).response, 'INVALID_INPUT', 'learning-parameters');
  refused((await a.command(PREPARE, { planId: 'p1', stepId: 'nope' })).response, 'NOT_FOUND', 'learning-step-absent');
  refused((await a.command(PREPARE, { planId: 'nope', stepId: 's2' })).response, 'NOT_FOUND', 'learning-plan-absent');
});

test('prepare updates only what it names; unchanged content is no write; a stale revision is refused', async () => {
  const a = api({ plans: [plan()] });
  const { sessionId, revision } = ok((await a.command(PREPARE, { ...base, ...READY })).response);
  const updated = ok((await a.command(PREPARE, { sessionId, verification: [] }, { expectedRevision: revision })).response);
  assert.deepEqual([updated.created, updated.changed, updated.readiness.reasons], [false, true, ['missing_verification']]);
  const [stored] = a.domain.shown('sessions');
  assert.deepEqual([stored.objectives, stored.verification, stored.materials.length], [READY.objectives, [], 1]);
  const same = ok((await a.command(PREPARE, { sessionId, verification: [] }, { expectedRevision: updated.revision })).response);
  assert.deepEqual([same.changed, same.revision], [false, updated.revision]);
  assert.deepEqual(a.domain.learningWrites, ['sessions', 'sessions']);
  assert.equal(refused((await a.command(PREPARE, { sessionId, recall: ['x'] }, { expectedRevision: revision })).response, 'STALE_REVISION').details.currentRevision, updated.revision);
});

test('attach links the item and changes nothing else on it; the item bounds the readiness', async () => {
  const gym = item('gym', { when: '18:00', whenTz: 'Asia/Manila', durationMinutes: 30, kind: 'priority', description: 'Bring notes', custom: { kept: true } });
  const a = api({ plans: [plan()], room: { calendarPlans: { [TOMORROW]: record([gym, item('other')]) } } });
  const result = ok((await a.command(PREPARE, { ...base, ...READY, attach: attachTo(gym) })).response);
  assert.deepEqual(result.readiness, { status: 'blocked', reasons: ['timebox_exceeds_duration'] }, '50 minutes do not fit a 30-minute item');
  const [stored, other] = a.domain.room.calendarPlans[TOMORROW].items;
  const { activity, learningSessionId, updatedAt, updatedBy, ...rest } = stored;
  const { updatedAt: _at, updatedBy: _by, ...original } = gym;
  assert.deepEqual(rest, original); assert.deepEqual(other, item('other'));
  assert.deepEqual([activity, learningSessionId], ['learn', result.sessionId]);
  assert.deepEqual(result.attachment, { state: 'attached', target: { store: 'calendar', id: TOMORROW }, itemId: 'gym', itemRevision: revisionOf(stored), code: null, reason: null });
  assert.deepEqual(a.domain.shown('sessions')[0].planItemRef, { itemId: 'gym', store: 'calendar', targetId: TOMORROW });
});

test('attach is refused before anything is written when the item cannot take it', async () => {
  const items = { free: item('free'), sop: item('sop', { activity: 'sop', sopId: 'x' }), learn: item('learn', { activity: 'learn', learningSessionId: 'x' }), gone: item('gone', { deleted: true }) };
  const past = item('past');
  const a = api({ plans: [plan()], room: { calendarPlans: { [TOMORROW]: record(Object.values(items)), [YESTERDAY]: record([past]) } } });
  const attempt = async (attach, options) => (await a.command(PREPARE, { ...base, ...READY, attach }, options)).response;
  refused(await attempt(attachTo(items.sop)), 'CONFLICT', 'plan-item-linked');
  refused(await attempt(attachTo(items.learn)), 'CONFLICT', 'plan-item-linked');
  refused(await attempt(attachTo(items.gone)), 'CONFLICT', 'plan-item-inactive');
  refused(await attempt(attachTo(past, YESTERDAY)), 'PAST_TARGET_IMMUTABLE');
  refused(await attempt(attachTo(item('absent'))), 'NOT_FOUND', 'plan-item-absent');
  refused(await attempt({ ...attachTo(items.free), itemRevision: revisionOf(items.sop) }), 'STALE_REVISION', 'plan-item-stale');
  assert.equal(refused(await attempt(attachTo(items.free), { scopes: ['chronasense:learning.write'] }), 'FORBIDDEN').details.requiredScope, 'chronasense:plan.write');
  assert.deepEqual([a.domain.learningWrites, a.domain.writes], [[], []]);
});

test('a session is attached to one item at a time, and attaching it again to the same item is no change', async () => {
  const one = item('one'), two = item('two');
  const a = api({ plans: [plan()], room: { calendarPlans: { [TOMORROW]: record([one, two]) } } });
  const { sessionId, revision, attachment } = ok((await a.command(PREPARE, { ...base, ...READY, attach: attachTo(one) })).response);
  refused((await a.command(PREPARE, { sessionId, attach: attachTo(two) }, { expectedRevision: revision })).response, 'CONFLICT', 'learning-session-attached');
  const again = ok((await a.command(PREPARE, { sessionId, attach: attachTo(one) }, { expectedRevision: revision })).response);
  assert.deepEqual([again.changed, again.attachment], [false, attachment]);
  assert.equal(a.domain.writes.length, 1);
});

test('the item changes after the session was written: the session stays, the result says why it is not attached', async () => {
  const hooks = {};
  const one = item('one');
  const a = api({ plans: [plan()], room: { calendarPlans: { [TOMORROW]: record([one]) } } }, hooks);
  hooks.afterLearningPut = () => a.domain.ownerRecord(TOMORROW, record([{ ...one, task: 'Renamed meanwhile', updatedAt: 9 }]));
  const parameters = { ...base, ...READY, attach: attachTo(one) };
  const { actionId, response } = await a.command(PREPARE, parameters);
  const result = ok(response);
  assert.deepEqual([result.attachment.state, result.attachment.code, result.attachment.reason], ['not_attached', 'STALE_REVISION', 'plan-item-stale']);
  assert.equal(result.readiness.status, 'ready');
  assert.equal(a.domain.room.calendarPlans[TOMORROW].items[0].activity, undefined);
  assert.deepEqual(ok((await a.command(PREPARE, parameters, { actionId })).response), { ...result, idempotentReplay: true });
});

test('a crash between the two writes: the same action finishes the attachment without a second session', async () => {
  const hooks = {};
  const one = item('one');
  const a = api({ plans: [plan()], room: { calendarPlans: { [TOMORROW]: record([one]) } } }, hooks);
  const put = a.domain.putCalendarPlanIfMatch;
  a.domain.putCalendarPlanIfMatch = async () => lost();
  const parameters = { ...base, ...READY, attach: attachTo(one) };
  const { actionId, response } = await a.command(PREPARE, parameters);
  refused(response, 'PENDING_UNKNOWN');
  a.domain.putCalendarPlanIfMatch = put;
  const result = ok((await a.command(PREPARE, parameters, { actionId, later: 60_000 })).response);
  assert.equal(result.attachment.state, 'attached');
  assert.deepEqual([a.domain.shown('sessions').length, a.domain.learningWrites], [1, ['sessions']]);
});

test('record_outcome stores the gaps, completes no step and writes nothing else; the same outcome again is no change', async () => {
  const a = api({ plans: [plan()] });
  const { sessionId, revision } = ok((await a.command(PREPARE, { ...base, ...READY })).response);
  const outcome = { gaps: ['Garbage collection'], summary: 'Went well', evidence: ['counter.js'] };
  const result = ok((await a.command(OUTCOME, { sessionId, outcome }, { expectedRevision: revision })).response);
  assert.deepEqual([result.changed, result.gapCount, result.previousRevision], [true, 1, revision]);
  const { recordedAt, recordedBy, ...stored } = a.domain.shown('sessions')[0].outcome;
  assert.deepEqual([stored, typeof recordedAt, recordedBy], [outcome, 'number', 'chatgpt_plugin']);
  assert.equal(a.domain.shown('plans')[0].phases[0].lessons[0].steps[1].completed, false, 'the step is still open');
  assert.deepEqual([a.domain.learningWrites, a.domain.writes], [['sessions', 'sessions'], []]);
  assert.equal(ok((await a.command(OUTCOME, { sessionId, outcome }, { expectedRevision: result.revision })).response).changed, false);
  refused((await a.command(OUTCOME, { sessionId, outcome: { gaps: [] } }, { expectedRevision: result.revision })).response, 'CONFLICT', 'learning-outcome-exists');
  refused((await a.command(PREPARE, { sessionId, recall: ['x'] }, { expectedRevision: result.revision })).response, 'CONFLICT', 'learning-session-finished');
});

test('record_outcome refuses a stale or absent session; no gaps is stored as an empty list', async () => {
  const a = api({ plans: [plan()] });
  const first = ok((await a.command(PREPARE, { ...base, ...READY })).response);
  const second = ok((await a.command(PREPARE, { sessionId: first.sessionId, recall: ['x'] }, { expectedRevision: first.revision })).response);
  refused((await a.command(OUTCOME, { sessionId: first.sessionId, outcome: { gaps: [] } }, { expectedRevision: first.revision })).response, 'STALE_REVISION');
  refused((await a.command(OUTCOME, { sessionId: 'nope', outcome: { gaps: [] } }, { expectedRevision: first.revision })).response, 'NOT_FOUND', 'learning-session-absent');
  ok((await a.command(OUTCOME, { sessionId: first.sessionId, outcome: { gaps: [] } }, { expectedRevision: second.revision })).response);
  assert.deepEqual(a.domain.shown('sessions')[0].outcome.gaps, []);
});

test('size bounds: an oversized session or outcome is refused whole; the largest accepted ones stay readable', async () => {
  const a = api({ plans: [plan()] });
  const long = 'é'.repeat(1000);
  refused((await a.command(PREPARE, { ...base, ...READY, objectives: Array(24).fill(long) })).response, 'DOMAIN_LIMIT', 'learning-session-size');
  const { sessionId, revision } = ok((await a.command(PREPARE, { ...base, ...READY, objectives: Array(19).fill(long) })).response);
  refused((await a.command(OUTCOME, { sessionId, outcome: { gaps: Array(8).fill(long) } }, { expectedRevision: revision })).response, 'DOMAIN_LIMIT', 'learning-outcome-size');
  ok((await a.command(OUTCOME, { sessionId, outcome: { gaps: Array(6).fill(long) } }, { expectedRevision: revision })).response);
  assert.equal(ok(await a.query('get_learning_session', { sessionId })).session.objectives.length, 19);
  assert.ok(SESSION_MAX_BYTES + OUTCOME_MAX_BYTES < 60 * 1024);
});

test('stored data this version cannot read is never overwritten', async () => {
  const a = api({ plans: [plan()] });
  for (const [document, reason] of [['{"v":2,"c":"plans","s":{}}', 'learning-version-unsupported'], ['{"v":1,"c":"plans","s":[]}', 'malformed-learning-plans'], [{ v: 1 }, 'malformed-learning-plans'],
    [encodeState('plans', stampLocal('plans', null, [{ ...plan(), title: ' ' }], 'x')), 'malformed-learning-plans']]) {
    a.domain.docs.plans = document;
    refused((await a.command(UPSERT, { title: 'x' })).response, 'CONFLICT', reason);
    refused(await a.query('get_learning'), 'CONFLICT', reason);
    assert.deepEqual(a.domain.docs.plans, document);
  }
});

test('a refusal by the rules is a refusal; a store that stays unreachable is unknown, never applied', async () => {
  const hooks = {};
  const a = api({ plans: [plan()] }, hooks);
  hooks.beforeLearningPut = lost;
  refused((await a.command(UPSERT, { title: 'x' })).response, 'PENDING_UNKNOWN');
  hooks.beforeLearningPut = null;
  a.domain.putLearningIfMatch = async () => { const { ApiError } = await import('../src/errors.js'); throw new ApiError('FORBIDDEN', 'ChronaSense account access was refused.'); };
  const { actionId, response } = await a.command(UPSERT, { title: 'x' });
  refused(response, 'FORBIDDEN'); assert.equal(a.receipt(actionId).state, 'rejected');
  assert.equal(a.domain.shown('plans').length, 1);
});

test('envelope: exact fields, bounds and revisions, decided before a receipt exists', async () => {
  const a = api({ plans: [plan()] });
  const REV = `lrn1:${'a'.repeat(43)}`;
  const material = extra => ({ ...base, materials: [{ title: 'm', ...extra }] });
  const cases = [
    [UPSERT, {}, null, 'INVALID_INPUT', 'learning-text'], [UPSERT, { title: 'x', steps: [] }, null, 'INVALID_INPUT', 'learning-parameters'],
    [UPSERT, { title: 'x' }, REV, 'INVALID_INPUT', 'learning-expected-revision'], [UPSERT, { planId: 'p1', phases: [{ title: 'x' }] }, null, 'INVALID_INPUT', 'learning-expected-revision'],
    [UPSERT, { title: 'x' }, 'rev1:x', 'INVALID_INPUT', 'command-envelope'], [UPSERT, { planId: 'p1', title: 'rename', phases: [{ title: 'x' }] }, REV, 'INVALID_INPUT', 'learning-parameters'],
    [UPSERT, { planId: 'p1', phases: [] }, REV, 'INVALID_INPUT', 'learning-nothing-to-add'], [UPSERT, { planId: 'p1', phases: [{ phaseId: 'a', lessons: [] }] }, REV, 'INVALID_INPUT', 'learning-nothing-to-add'],
    [UPSERT, { planId: 'p1', phases: [{ phaseId: 'a', title: 'rename', lessons: [{ title: 'x' }] }] }, REV, 'INVALID_INPUT', 'learning-parameters'],
    [UPSERT, { title: 'x', phases: [{ phaseId: 'a', lessons: [{ title: 'x' }] }] }, null, 'INVALID_INPUT', 'learning-node-id'],
    [UPSERT, { planId: 'p1', phases: [{ title: 'new', lessons: [{ lessonId: 'a', steps: [{ title: 'x' }] }] }] }, REV, 'INVALID_INPUT', 'learning-node-id'],
    [UPSERT, { planId: 'p1', phases: [1, 2].map(() => ({ phaseId: 'a', lessons: [{ title: 'x' }] })) }, REV, 'INVALID_INPUT', 'learning-node-id'],
    [UPSERT, { title: 'x'.repeat(301) }, null, 'DOMAIN_LIMIT', 'learning-text-limit'],
    [UPSERT, { title: 'x', phases: [{ title: 'p', lessons: [{ title: 'l', steps: Array(299).fill({ title: 's' }) }] }] }, null, 'DOMAIN_LIMIT', 'learning-node-limit'],
    [PREPARE, { planId: 'p1' }, null, 'INVALID_INPUT', 'learning-id'], [PREPARE, { ...base, sessionId: 'a' }, REV, 'INVALID_INPUT', 'learning-parameters'],
    [PREPARE, { sessionId: 'a' }, REV, 'INVALID_INPUT', 'learning-nothing-to-change'], [PREPARE, { sessionId: 'a', recall: [] }, null, 'INVALID_INPUT', 'learning-expected-revision'],
    [PREPARE, { ...base, readiness: 'ready' }, null, 'INVALID_INPUT', 'learning-parameters'], [PREPARE, { ...base, objectives: 'x' }, null, 'INVALID_INPUT', 'learning-list'],
    [PREPARE, { ...base, objectives: [' '] }, null, 'INVALID_INPUT', 'learning-text'], [PREPARE, { ...base, objectives: Array(65).fill('x') }, null, 'DOMAIN_LIMIT', 'learning-list-limit'],
    [PREPARE, { ...base, timebox: { learn: 1.5 } }, null, 'INVALID_INPUT', 'learning-timebox'], [PREPARE, { ...base, timebox: { learn: 721 } }, null, 'DOMAIN_LIMIT', 'learning-timebox-limit'],
    [PREPARE, material({ url: 'javascript:alert(1)' }), null, 'INVALID_INPUT', 'learning-material-url'], [PREPARE, material({ access: 'free' }), null, 'INVALID_INPUT', 'learning-material-access'],
    [PREPARE, material({ reachable: true }), null, 'INVALID_INPUT', 'learning-material-reachable'], [PREPARE, material({ checkedAt: 'yesterday' }), null, 'INVALID_INPUT', 'learning-material-checked-at'],
    [PREPARE, { ...base, attach: { target: { store: 'operational', id: 'x' }, itemId: 'a', itemRevision: `rev1:${'a'.repeat(43)}` } }, null, 'DOMAIN_LIMIT', 'plan-store-unsupported'],
    [PREPARE, { ...base, attach: { target: { store: 'legacy', id: '2026-13-01' }, itemId: 'a', itemRevision: `rev1:${'a'.repeat(43)}` } }, null, 'INVALID_INPUT', 'plan-target'],
    [PREPARE, { ...base, attach: { target: { store: 'calendar', id: TOMORROW }, itemId: 'a' } }, null, 'INVALID_INPUT', 'plan-item-revision'],
    [OUTCOME, { sessionId: 'a', outcome: { summary: 'x' } }, REV, 'INVALID_INPUT', 'learning-list'], [OUTCOME, { sessionId: 'a', outcome: { gaps: [], completed: true } }, REV, 'INVALID_INPUT', 'learning-parameters'],
    [OUTCOME, { sessionId: 'a', outcome: { gaps: [] } }, null, 'INVALID_INPUT', 'learning-expected-revision'], [OUTCOME, { sessionId: 'a', outcome: { gaps: Array(21).fill('x') } }, REV, 'DOMAIN_LIMIT', 'learning-list-limit'],
  ];
  for (const [kind, parameters, expectedRevision, code, reason] of cases) {
    const { actionId, response } = await a.command(kind, parameters, { expectedRevision });
    refused(response, code, reason);
    assert.equal(a.receipt(actionId), undefined);
  }
  for (const kind of [UPSERT, PREPARE, OUTCOME]) {
    const parameters = kind === UPSERT ? { title: 'x' } : kind === PREPARE ? base : { sessionId: 'a', outcome: { gaps: [] } };
    const error = refused((await a.command(kind, parameters, { expectedRevision: kind === OUTCOME ? REV : null, scopes: ['chronasense:plan.write', 'chronasense:read'] })).response, 'FORBIDDEN');
    assert.equal(error.details.requiredScope, 'chronasense:learning.write');
  }
  assert.deepEqual(a.domain.learningWrites, []);
});
