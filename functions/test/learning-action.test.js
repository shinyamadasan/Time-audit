// functions/test/learning-action.test.js — TASK-088 (DECISIONS #66): the three learning commands through the real pipeline
// (signature, envelope, scope, nonce, receipt), over a store that applies the new rules. The same flows run against the
// real rules, REST transport and Firebase SDK in learning-action-emulator.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';

import { completeStep, renameStep } from '../shared/learning-plan-model.js';
import { stampLocal, encodeState } from '../shared/learning-sync-model.js';
import { ApiError } from '../src/errors.js';
import { OUTCOME_MAX_BYTES, SESSION_MAX_BYTES } from '../src/learning-action.js';
import { READY, TOMORROW, YESTERDAY, api, item, lost, ok, once, plan, record, refused, revisionOf } from './learning-support.js';
import { NOW_MS } from './support.js';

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

// ── a landed write always answers applied; a lost one whose proof is gone claims neither (TASK-088 review, M2) ─────────

const CHANGED_SINCE = {
  // Every register the update wrote is replaced: no trace of this action is left in the document.
  session: sessions => sessions.map(value => ({ ...value, verification: ['Mine'], prep: { ...value.prep, reason: 'mine', preparedAt: 7 } })),
  outcome: sessions => sessions.map(value => ({ ...value, outcome: { gaps: ['Mine'], recordedAt: 7, recordedBy: 'phone' } })),
  plan: plans => plans.map(value => ({ ...value, title: 'Mine', updatedAt: '2026-09-04T00:00:00.000Z' })),
};
/** One of the commands that change an existing record, ready to run, and what an app device does to that record afterwards. */
async function changing(name) {
  const hooks = {}, a = api({ plans: [plan()] }, hooks), collection = name === 'append' ? 'plans' : 'sessions';
  const call = name === 'append' ? { kind: UPSERT, id: 'p1', parameters: { planId: 'p1', phases: [{ title: 'Added' }] }, expectedRevision: await planRevision(a) } : await (async () => {
    const { sessionId, revision } = ok((await a.command(PREPARE, { ...base, ...READY })).response);
    return { id: sessionId, expectedRevision: revision, ...(name === 'update' ? { kind: PREPARE, parameters: { sessionId, verification: ['Explain it to a friend'] } }
      : { kind: OUTCOME, parameters: { sessionId, outcome: { gaps: ['Scope'] } } }) };
  })();
  a.domain.learningWrites.length = 0;
  const change = since => {
    const phone = a.domain.device('device_a'); phone.pull(collection);
    phone.edit(collection, since === 'deleted' ? values => values.filter(value => value.id !== call.id) : CHANGED_SINCE[name === 'append' ? 'plan' : name === 'update' ? 'session' : 'outcome']);
    phone.push(collection);
  };
  const run = options => a.command(call.kind, call.parameters, { expectedRevision: call.expectedRevision, ...options });
  const current = async () => (name === 'append' ? planRevision(a) : sessionRevision(a, call.id));
  return { a, hooks, collection, change, run, current };
}
const CASES = ['append', 'update', 'outcome'].flatMap(name => ['deleted', 'superseded'].map(since => [name, since]));

/** Applied, marked, stable on every retry, and the owner's later state is exactly as the owner left it. */
async function assertApplied({ a, collection, run, current }, since, actionId, response, label) {
  const result = ok(response), stored = a.domain.docs[collection];
  assert.deepEqual([result.changed, result.deleted, result.superseded, result.revision], [true, since === 'deleted', since === 'superseded', since === 'deleted' ? null : await current()], label);
  for (const later of [60_000, 120_000]) {
    const { idempotentReplay, ...again } = ok((await run({ actionId, later })).response), { idempotentReplay: _first, ...first } = result;
    assert.deepEqual([again, idempotentReplay], [first, true], label);
  }
  assert.deepEqual([a.domain.docs[collection], a.domain.learningWrites], [stored, [collection]], `${label}: never written again, never revived`);
}

test('an acknowledged write answers applied, although the record was deleted or replaced before it was read back', async () => {
  for (const [name, since] of CASES) {
    const s = await changing(name);
    s.hooks.afterLearningPut = once(() => s.change(since));
    const { actionId, response } = await s.run();
    await assertApplied(s, since, actionId, response, `${name} ${since}`);
  }
});

test('an acknowledged write whose read-back failed is kept on the receipt: the retry answers applied', async () => {
  for (const [name, since] of CASES) {
    const s = await changing(name);
    let dead = false;
    s.hooks.afterLearningPut = () => { dead = true; }; s.hooks.beforeLearningRead = () => { if (dead) lost(); };
    const { actionId, response } = await s.run();
    refused(response, 'PENDING_UNKNOWN', 'observe-unavailable');
    assert.ok(s.a.receipt(actionId).landed, 'the acknowledgement is stored');
    s.hooks.afterLearningPut = s.hooks.beforeLearningRead = null;
    s.change(since);
    await assertApplied(s, since, actionId, (await s.run({ actionId, later: 60_000 })).response, `${name} ${since}`);
  }
});

test('a lost reply: applied while anything of the action is left, else a final answer that claims neither', async () => {
  for (const [name, since] of CASES) for (const crash of [false, true]) {
    const s = await changing(name), label = `${name} ${since} ${crash ? 'crash' : 'lost reply'}`;
    s.hooks.afterLearningPut = once(() => { s.change(since); if (crash) throw new Error('process died'); lost(); });
    let { actionId, response } = await s.run();
    if (crash) { assert.equal(response.status, 500); ({ response } = await s.run({ actionId, later: 60_000 })); }
    if (name === 'append' && since === 'superseded') { await assertApplied(s, since, actionId, response, label); continue; } // the added phase proves it
    const stored = s.a.domain.docs[s.collection];
    const details = since === 'deleted' ? { outcome: 'unproven', record: 'deleted' } : { outcome: 'unproven', record: 'present', currentRevision: await s.current() };
    for (const later of [null, 120_000, 180_000]) {
      if (later) ({ response } = await s.run({ actionId, later }));
      const error = refused(response, 'CONFLICT', 'learning-outcome-unproven');
      assert.deepEqual([error.details, error.retryability], [details, 'not_retryable'], label);
    }
    assert.deepEqual([s.a.domain.docs[s.collection], s.a.domain.learningWrites], [stored, [s.collection]], `${label}: never written again, never revived`);
    assert.equal(s.a.receipt(actionId).state, 'conflict');
  }
});

test('an action whose every write was refused is never in doubt: the retry gets the exact refusal', async () => {
  for (const [name, since] of CASES) {
    const s = await changing(name);
    let dead = false;
    s.hooks.beforeLearningPut = once(() => { s.change(since); dead = true; }); s.hooks.beforeLearningRead = () => { if (dead) lost(); };
    const { actionId, response } = await s.run();
    refused(response, 'PENDING_UNKNOWN', 'observe-unavailable');
    s.hooks.beforeLearningRead = null;
    refused((await s.run({ actionId, later: 60_000 })).response, since === 'deleted' ? 'NOT_FOUND' : name === 'outcome' ? 'CONFLICT' : 'STALE_REVISION', undefined);
    assert.deepEqual([s.a.receipt(actionId).state, s.a.domain.learningWrites], ['rejected', []], `${name} ${since}`);
  }
});

test('a lost write that may still arrive stays unknown for that attempt; the next one settles it', async () => {
  const hooks = {}, a = api({ plans: [plan()] }, hooks);
  hooks.beforeLearningPut = once(() => { const phone = a.domain.device('device_a'); phone.pull('plans'); phone.edit('plans', () => []); phone.push('plans'); lost(); });
  const parameters = { ...base, ...READY };
  const { actionId, response } = await a.command(PREPARE, parameters);
  refused(response, 'PENDING_UNKNOWN', 'refused-after-lost-reply');
  assert.deepEqual(refused((await a.command(PREPARE, parameters, { actionId, later: 60_000 })).response, 'CONFLICT', 'learning-outcome-unproven').details, { outcome: 'unproven', record: 'absent' });
  assert.deepEqual(a.domain.learningWrites, []);
  // Nothing in the way: the retry simply finishes the write.
  const b = api({ plans: [plan()] }, { beforeLearningPut: lost });
  const first = await b.command(UPSERT, { title: 'x' });
  refused(first.response, 'PENDING_UNKNOWN', 'rounds-exhausted');
  b.domain.hooks.beforeLearningPut = null;
  assert.equal(ok((await b.command(UPSERT, { title: 'x' }, { actionId: first.actionId, later: 60_000 })).response).superseded, false);
});

test('a receipt store that fails only while the acknowledgement is recorded changes nothing about the answer', async () => {
  const s = await changing('update');
  const put = s.a.infra.putIfMatch;
  s.a.infra.putIfMatch = async (path, value, etag) => (value.landed && value.state === 'started' ? lost() : put(path, value, etag));
  s.hooks.afterLearningPut = once(() => s.change('superseded'));
  const { actionId, response } = await s.run();
  s.a.infra.putIfMatch = put;
  await assertApplied(s, 'superseded', actionId, response, 'acknowledgement not stored');
  assert.ok(s.a.receipt(actionId).landed);
});

test('a landed session stays applied when the attachment fails first and the session is then deleted or replaced', async () => {
  for (const since of ['deleted', 'superseded']) {
    const one = item('one'), a = api({ plans: [plan()], room: { calendarPlans: { [TOMORROW]: record([one]) } } });
    const first = ok((await a.command(PREPARE, { ...base, ...READY })).response);
    const parameters = { sessionId: first.sessionId, verification: ['Other'], attach: attachTo(one) }, options = { expectedRevision: first.revision };
    const put = a.domain.putCalendarPlanIfMatch;
    a.domain.putCalendarPlanIfMatch = async () => lost();
    const { actionId, response } = await a.command(PREPARE, parameters, options);
    refused(response, 'PENDING_UNKNOWN', 'learning-attach-unknown');
    a.domain.putCalendarPlanIfMatch = put;
    const phone = a.domain.device('device_a'); phone.pull('sessions');
    phone.edit('sessions', since === 'deleted' ? () => [] : values => CHANGED_SINCE.session(values).map(value => ({ ...value, planItemRef: null }))); phone.push('sessions');
    const result = ok((await a.command(PREPARE, parameters, { ...options, actionId, later: 60_000 })).response);
    assert.deepEqual([result.changed, result.deleted, result.superseded, result.readiness === null], [true, since === 'deleted', since === 'superseded', since === 'deleted']);
    assert.deepEqual([result.attachment.state, result.attachment.reason], since === 'deleted' ? ['not_attached', 'learning-session-deleted'] : ['attached', null]);
    assert.equal(a.domain.learningWrites.length, 2, 'the first session and one change');
  }
});

test('after a landed write, data that cannot be read no longer keeps the action open', async () => {
  // The collection itself, replaced by a newer version of the app.
  const s = await changing('update');
  s.hooks.afterLearningPut = once(() => { s.a.domain.docs.sessions = '{"v":2,"c":"sessions","s":{}}'; });
  const { response } = await s.run();
  const result = ok(response);
  assert.deepEqual([result.changed, result.deleted, result.superseded, result.revision, result.readiness], [true, false, true, null, null]);
  // The plans the readiness is bounded by.
  const p = await changing('update');
  p.hooks.afterLearningPut = once(() => { p.a.domain.room.settings = { timezone: 'Not/AZone' }; });
  const other = ok((await p.run()).response);
  assert.deepEqual([other.changed, other.superseded, other.readiness], [true, false, null]);
  // A retry of a created session looks for it before it looks at the plans it was created from.
  const hooks = { afterLearningPut: once(() => { throw new Error('process died'); }) }, c = api({ plans: [plan()] }, hooks);
  const first = await c.command(PREPARE, { ...base, ...READY });
  c.domain.docs.plans = '{"v":2,"c":"plans","s":{}}';
  assert.equal(ok((await c.command(PREPARE, { ...base, ...READY }, { actionId: first.actionId, later: 60_000 })).response).created, true);
});

// ── a refused read is not a fact about the data (TASK-088 recheck, M3) ───────────────────────────────────────────────

const deny = () => { throw new ApiError('FORBIDDEN', 'ChronaSense account access was refused.', { reason: 'domain-learning-read-403' }); };
/** Every command shape, ready to run once; `link` = it also links the plan item. */
const COMMANDS = {
  'create plan': async () => [UPSERT, { title: 'New', phases: [{ title: 'Added' }] }, null],
  append: async a => [UPSERT, { planId: 'p1', phases: [{ title: 'Added' }] }, await planRevision(a)],
  'create session': async () => [PREPARE, { ...base, ...READY }, null],
  outcome: async a => { const s = ok((await a.command(PREPARE, { ...base, ...READY })).response); return [OUTCOME, { sessionId: s.sessionId, outcome: { gaps: ['Scope'] } }, s.revision]; },
  update: async a => { const s = ok((await a.command(PREPARE, { ...base, ...READY })).response); return [PREPARE, { sessionId: s.sessionId, verification: ['Other'] }, s.revision]; },
  'create and attach': async (a, one) => [PREPARE, { ...base, ...READY, attach: attachTo(one) }, null],
  // The session already names the item (an earlier attach failed), so only the item is written.
  'attach only': async (a, one) => {
    const put = a.domain.putCalendarPlanIfMatch; a.domain.putCalendarPlanIfMatch = async () => deny();
    const s = ok((await a.command(PREPARE, { ...base, ...READY, attach: attachTo(one) })).response); a.domain.putCalendarPlanIfMatch = put;
    assert.equal(s.attachment.state, 'not_attached');
    return [PREPARE, { sessionId: s.sessionId, attach: attachTo(one) }, s.revision];
  },
};
async function prepared(name, hooks = {}) {
  const one = item('one'), a = api({ plans: [plan()], room: { calendarPlans: { [TOMORROW]: record([one]) } } }, hooks);
  const [kind, parameters, expectedRevision] = await COMMANDS[name](a, one);
  a.domain.learningWrites.length = a.domain.writes.length = 0;
  return { a, hooks, run: options => a.command(kind, parameters, { expectedRevision, ...options }), attaching: !!parameters.attach,
    linked: () => a.domain.room.calendarPlans[TOMORROW].items[0].learningSessionId !== undefined };
}

for (const name of ['create plan', 'append', 'create session', 'outcome']) for (const at of ['same attempt', 'retry']) {
  test(`a landed write whose reply was lost is not given up because one read is refused: ${name}, ${at}`, async () => {
    const s = await prepared(name);
    let arm = false;
    s.hooks.beforeLearningRead = () => { if (arm) { arm = false; deny(); } };
    s.hooks.afterLearningPut = once(() => { if (at === 'retry') throw new Error('process died'); arm = true; lost(); });
    let { actionId, response } = await s.run();
    if (at === 'retry') { assert.equal(response.status, 500); arm = true; ({ response } = await s.run({ actionId, later: 60_000 })); }
    refused(response, 'PENDING_UNKNOWN', 'observe-unavailable');
    for (const later of [120_000, 180_000]) {
      const result = ok((await s.run({ actionId, later })).response);
      assert.deepEqual([result.changed, result.deleted, result.superseded, typeof result.revision], [true, false, false, 'string']);
    }
    assert.equal(s.a.domain.learningWrites.length, 1);
  });
}

test('an acknowledged prepare + attach whose read-back is refused: the retry attaches, and nothing is called superseded', async () => {
  const s = await prepared('create and attach');
  s.hooks.afterLearningPut = once(() => { s.hooks.beforeLearningRead = once(deny); });
  const { actionId, response } = await s.run();
  refused(response, 'PENDING_UNKNOWN', 'observe-unavailable');
  const result = ok((await s.run({ actionId, later: 60_000 })).response);
  assert.deepEqual([result.superseded, result.revision, result.attachment.state, result.readiness.status, s.linked()], [false, await sessionRevision(s.a, result.sessionId), 'attached', 'ready', true]);
});

test('an item link that landed is never answered not_attached because one plan read is refused', async () => {
  for (const name of ['create and attach', 'attach only']) {
    const s = await prepared(name), { domain } = s.a, put = domain.putCalendarPlanIfMatch, read = domain.readRoomCollection;
    let arm = false;
    domain.putCalendarPlanIfMatch = async (...args) => { await put(...args); domain.putCalendarPlanIfMatch = put; arm = true; lost(); };
    domain.readRoomCollection = async (...args) => { if (arm) { arm = false; deny(); } return read(...args); };
    const { actionId, response } = await s.run();
    refused(response, 'PENDING_UNKNOWN', 'learning-attach-unknown');
    arm = true; // and once more on the retry: still no refusal, although the attach-only action wrote no learning data
    refused((await s.run({ actionId, later: 60_000 })).response, 'PENDING_UNKNOWN');
    const result = ok((await s.run({ actionId, later: 120_000 })).response);
    assert.deepEqual([result.attachment.state, result.superseded, domain.writes.length], ['attached', false, 1], name);
  }
});

test('whichever single read is refused, on the first attempt or the retry, the final answer is what is stored', async () => {
  let runs = 0;
  for (const name of Object.keys(COMMANDS)) for (const fault of ['none', 'lost learning reply', 'crash after learning', 'lost item reply', 'crash after item']) {
    for (let refuseAt = 0, fired = true; fired; refuseAt++) {
      const s = await prepared(name), { domain } = s.a, label = `${name}, ${fault}, read ${refuseAt}`;
      const fail = once(() => { if (fault.startsWith('crash')) throw new Error('process died'); lost(); });
      if (fault.endsWith('learning reply') || fault.endsWith('after learning')) s.hooks.afterLearningPut = fail;
      const put = domain.putCalendarPlanIfMatch;
      if (fault.includes('item')) domain.putCalendarPlanIfMatch = async (...args) => { const outcome = await put(...args); fail(); return outcome; };
      let reads = 0;
      fired = false;
      for (const key of Object.keys(domain).filter(value => value.startsWith('read'))) {
        const real = domain[key];
        domain[key] = async (...args) => { if (reads++ === refuseAt) { fired = true; deny(); } return real(...args); };
      }
      const answers = [], first = await s.run();
      answers.push(first.response);
      for (const later of [60_000, 120_000, 180_000]) answers.push((await s.run({ actionId: first.actionId, later })).response);
      const last = answers.at(-1), wrote = domain.learningWrites.length + domain.writes.length;
      assert.ok(domain.learningWrites.length <= 1 && domain.writes.length <= 1, label);
      if (last.status !== 200) { // refused before anything was written, and only then
        refused(last, 'FORBIDDEN'); assert.equal(wrote, 0, label);
      } else {
        const { result } = last.body;
        assert.deepEqual([result.changed, result.deleted, result.superseded, typeof result.revision], [name !== 'attach only', false, false, 'string'], label);
        if (s.attaching) assert.deepEqual([result.attachment.state, s.linked()], ['attached', true], label);
        if ('readiness' in result) assert.equal(result.readiness?.status, 'ready', label);
      }
      // A definite answer is the same on every later retry.
      const definite = answers.filter(({ status, body }) => status === 200 || !['PENDING_UNKNOWN', 'RETRYABLE_TRANSPORT'].includes(body.error.code));
      assert.equal(new Set(definite.map(({ status, body }) => (status === 200 ? 'applied' : body.error.code))).size, 1, label);
      runs++;
    }
  }
  assert.ok(runs > 150, `${runs} runs`);
});

test('a refused first read, with nothing written, is still a refusal', async () => {
  const s = await prepared('append', {});
  s.hooks.beforeLearningRead = once(deny);
  const { actionId, response } = await s.run();
  refused(response, 'FORBIDDEN');
  assert.deepEqual([s.a.receipt(actionId).state, s.a.receipt(actionId).intent, s.a.domain.learningWrites], ['rejected', undefined, []]);
});

test('the stored acknowledgement alone is enough: the process dies right after it, the record is replaced, the retry is applied', async () => {
  for (const [name, since] of CASES) {
    const s = await changing(name), put = s.a.infra.putIfMatch;
    s.a.infra.putIfMatch = async (path, value, etag) => { const outcome = await put(path, value, etag); if (value.landed) throw new Error('process died'); return outcome; };
    const { actionId, response } = await s.run();
    assert.equal(response.status, 500); assert.equal(s.a.receipt(actionId).state, 'started');
    s.a.infra.putIfMatch = put;
    s.change(since);
    await assertApplied(s, since, actionId, (await s.run({ actionId, later: 60_000 })).response, `${name} ${since}`);
  }
});

test('nothing changed since: a retry after an acknowledged write is not called superseded', async () => {
  for (const name of ['append', 'update', 'outcome']) {
    const s = await changing(name);
    s.hooks.afterLearningPut = once(() => { s.hooks.beforeLearningRead = once(lost); });
    const { actionId, response } = await s.run();
    refused(response, 'PENDING_UNKNOWN', 'observe-unavailable');
    const result = ok((await s.run({ actionId, later: 60_000 })).response);
    assert.deepEqual([result.changed, result.superseded, result.revision], [true, false, await s.current()], name);
  }
});

test('a reachability check dated in the future is refused before a receipt exists; clock skew is allowed', async () => {
  const a = api({ plans: [plan()] });
  const checked = ms => ({ ...base, ...READY, materials: [{ ...READY.materials[0], checkedAt: new Date(NOW_MS + ms).toISOString() }] });
  const { actionId, response } = await a.command(PREPARE, checked(10 * 60_000));
  refused(response, 'INVALID_INPUT', 'learning-material-checked-at'); assert.equal(a.receipt(actionId), undefined);
  assert.equal(ok((await a.command(PREPARE, checked(60_000))).response).readiness.status, 'ready');
});

// ── TASK-092 (DECISIONS #66): the Worker checks the links again on a retry; that is the same command ──

/** READY as a later check of the same links reports it. */
const probedAgain = (materials = READY.materials) => materials.map(({ reachable: _reachable, checkedAt: _checkedAt, ...material }) => ({ ...material, reachable: false, checkedAt: '2026-09-20T10:05:00Z' }));
const storedChecks = a => a.domain.shown('sessions').map(session => session.materials.map(({ reachable, checkedAt }) => [reachable, checkedAt]));

test('a retry whose links were checked again is the same command: the original result, and nothing is written', async () => {
  const a = api({ plans: [plan()] });
  const first = await a.command(PREPARE, { ...base, ...READY });
  const created = ok(first.response);
  const checks = storedChecks(a);
  assert.equal(checks[0][0][0], true);
  const update = { sessionId: created.sessionId, materials: [...READY.materials, { title: 'Second', url: 'https://example.org/2', reachable: true, checkedAt: '2026-09-20T10:01:00Z' }] };
  const replays = async (actionId, original, parameters, expectedRevision) => {
    const document = a.domain.docs.sessions, receipt = structuredClone(a.receipt(actionId));
    // Checked again: not reachable now, not checked this time (link limit), or without any result.
    for (const materials of [probedAgain(parameters.materials), parameters.materials.map(material => ({ ...material, reachable: false, checkedAt: undefined })),
      parameters.materials.map(material => ({ ...material, reachable: undefined, checkedAt: undefined }))]) {
      const again = ok((await a.command(PREPARE, { ...parameters, materials }, { actionId, expectedRevision })).response);
      assert.deepEqual(again, { ...original, idempotentReplay: true });
    }
    assert.equal(a.domain.docs.sessions, document);
    assert.deepEqual(a.receipt(actionId), receipt);
  };
  await replays(first.actionId, created, { ...base, ...READY });
  assert.deepEqual(storedChecks(a), checks, 'the stored session keeps the first check');
  const changed = await a.command(PREPARE, update, { expectedRevision: created.revision });
  await replays(changed.actionId, ok(changed.response), update, created.revision);
  assert.deepEqual(a.domain.learningWrites, ['sessions', 'sessions']);
});

test('a retry with new check results settles an unknown attempt: what landed stays, what did not is written once', async () => {
  // It landed, and only the answer was lost.
  const a = api({ plans: [plan()] }, { afterLearningPut: once(() => { a.domain.hooks.beforeLearningRead = lost; lost(); }) });
  const first = await a.command(PREPARE, { ...base, ...READY });
  refused(first.response, 'PENDING_UNKNOWN');
  a.domain.hooks.beforeLearningRead = null;
  const checks = storedChecks(a);
  const settled = ok((await a.command(PREPARE, { ...base, ...READY, materials: probedAgain() }, { actionId: first.actionId, later: 60_000 })).response);
  assert.deepEqual([settled.changed, settled.superseded, settled.idempotentReplay, settled.readiness.status], [true, false, true, 'ready'], 'the verdict on what is stored');
  assert.deepEqual(storedChecks(a), checks);
  assert.deepEqual(a.domain.learningWrites, ['sessions']);
  // It never landed: the retry writes, with the results it brought.
  const b = api({ plans: [plan()] }, { beforeLearningPut: lost });
  const failed = await b.command(PREPARE, { ...base, ...READY });
  refused(failed.response, 'PENDING_UNKNOWN', 'rounds-exhausted');
  b.domain.hooks.beforeLearningPut = null;
  const written = ok((await b.command(PREPARE, { ...base, ...READY, materials: probedAgain() }, { actionId: failed.actionId, later: 60_000 })).response);
  assert.deepEqual([written.changed, written.superseded, written.readiness.reasons], [true, false, ['missing_reachable_material']]);
  assert.deepEqual(storedChecks(b)[0][0][0], false);
  assert.deepEqual(b.domain.learningWrites, ['sessions']);
});

test('a first write that arrives during the retry is kept, and the retry writes no second session', async () => {
  const a = api({ plans: [plan()] });
  const put = a.domain.putLearningIfMatch;
  let late = null;
  a.domain.putLearningIfMatch = async (...args) => { late ??= args; return lost(); };
  const first = await a.command(PREPARE, { ...base, ...READY });
  refused(first.response, 'PENDING_UNKNOWN');
  a.domain.putLearningIfMatch = async (...args) => { if (late) { const arriving = late; late = null; assert.equal(await put(...arriving), 'written'); } return put(...args); };
  const settled = ok((await a.command(PREPARE, { ...base, ...READY, materials: probedAgain() }, { actionId: first.actionId, later: 60_000 })).response);
  // The stored check results are not the ones this retry was about to write, so it says "read it again": cautious, never a false "as sent".
  assert.deepEqual([settled.changed, settled.superseded, settled.deleted, settled.readiness.status], [true, true, false, 'ready']);
  assert.equal(storedChecks(a)[0][0][0], true, 'the result describes what is stored');
  assert.deepEqual(a.domain.learningWrites, ['sessions']);
});

test('every other difference is still a different command, whatever the link checks say', async () => {
  const slot = item('i1');
  const a = api({ plans: [plan()], room: { calendarPlans: { [TOMORROW]: record([slot]) } } });
  const parameters = { ...base, ...READY, materials: [...READY.materials, { title: 'Book', access: 'offline' }] };
  const { actionId, response } = await a.command(PREPARE, parameters);
  const { sessionId, revision } = ok(response);
  const document = a.domain.docs.sessions;
  const [guide, book] = parameters.materials;
  const material = change => ({ materials: [{ ...guide, ...change }, book] });
  for (const [name, change] of Object.entries({
    title: material({ title: 'Other' }), url: material({ url: 'https://example.org/other' }), kind: material({ kind: 'video' }), access: material({ access: 'login' }),
    order: { materials: [book, guide] }, fewer: { materials: [guide] }, more: { materials: [guide, book, book] }, none: { materials: [] }, step: { stepId: 's3' },
    objectives: { objectives: ['Other'] }, timebox: { timebox: { learn: 21, do: 20, verify: 10 } }, expectedOutcome: { expectedOutcome: 'Other' }, attach: { attach: attachTo(slot) } })) {
    for (const again of [value => value, value => ({ ...value, materials: probedAgain(value.materials) })]) {
      refused((await a.command(PREPARE, again({ ...parameters, ...change }), { actionId })).response, 'IDEMPOTENCY_CONFLICT', 'action-id-reuse');
    }
    assert.equal(a.domain.docs.sessions, document, name);
  }
  // Also an omitted list, another revision, and another command.
  const { materials: _materials, ...without } = parameters;
  refused((await a.command(PREPARE, without, { actionId })).response, 'IDEMPOTENCY_CONFLICT');
  const update = await a.command(PREPARE, { sessionId, materials: [guide] }, { expectedRevision: revision });
  ok(update.response);
  refused((await a.command(PREPARE, { sessionId, materials: [guide] }, { actionId: update.actionId, expectedRevision: `lrn1:${'x'.repeat(43)}` })).response, 'IDEMPOTENCY_CONFLICT');
  refused((await a.command(UPSERT, { title: 'x' }, { actionId })).response, 'IDEMPOTENCY_CONFLICT');
  assert.deepEqual(a.domain.learningWrites, ['sessions', 'sessions']);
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
