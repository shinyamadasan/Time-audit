// TASK-102 (DECISIONS #71): what is kept of a reflection until it is saved, and what happens to it and to the plan step then.
// The sheet itself is tested in the browser: tests/learning-finish.spec.js and tests/learning-sync.spec.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addLesson, addPhase, addStep, createLearningPlan } from './learning-plan-model.js';
import { createLearningPlanRepository } from './learning-plan-repository.js';
import { FINISH_KEY, LEARNING_FINISH_DEFAULTS, MAX_KEPT, createFinishStore, createLearningFinish } from './learning-finish-ui.js';

const memory = () => { const map = new Map(); return { map, full: false, getItem: key => map.get(key) ?? null, setItem(key, value) { if (this.full) throw new Error('QuotaExceededError'); map.set(key, value); }, removeItem: key => map.delete(key) }; };
const kept = (text, extra = {}) => ({ state: 'open', waiting: true, title: 'T', rows: [{ objective: 'O', proof: text }], hard: '', unclear: '', at: 1, ...extra });
const withId = id => ({ idGenerator: () => id, clock: () => '2026-10-01T10:00:00.000Z' });
const planOf = () => addStep(addStep(addLesson(addPhase(createLearningPlan({ title: 'Plan' }, withId('p')), { title: 'Ph' }, withId('ph')), 'ph', { title: 'L' }, withId('l')), 'l', { title: 'One' }, withId('s1')), 'l', { title: 'Two' }, withId('s2'));

/** One device whose account answers with `answers`, in order. */
function device(answers, { room = 'uid_a', sessions = {}, defaults } = {}) {
  const storage = memory(), plans = createLearningPlanRepository({ storage }), d = { room, storage, said: [], sent: [] };
  plans.savePlan(planOf());
  Object.assign(d, { plans, store: createFinishStore(storage), steps: () => plans.getPlan('p').phases[0].lessons[0].steps.map(step => step.completed) });
  d.finish = createLearningFinish({ plans, sessions: { getSession: id => sessions[id] ?? null }, store: d.store, owner: () => d.room, titleOf: () => 'T', safeUrl: () => null, refresh() {},
    toast: text => d.said.push(text), ...(defaults ? { defaults: { ...LEARNING_FINISH_DEFAULTS, ...defaults } } : {}),
    sync: () => ({ recordOutcome: async (id, outcome) => { d.sent.push([id, outcome]); const answer = answers.shift(); if (answer instanceof Error) throw answer; return { status: await answer }; } }) });
  return d;
}
const waiting = (decision, stepId = 's1') => kept('proof', { state: 'sending', decision, step: { planId: 'p', stepId }, outcome: { gaps: [], recordedAt: 1, recordedBy: 'app' } });

test('the four defaults of the task', () => {
  assert.deepEqual(LEARNING_FINISH_DEFAULTS, { opensAfterRun: true, canSkip: true, recordsStepHistory: false, voice: true });
});

test('a kept reflection belongs to one account, and nothing is stored without one', () => {
  const storage = memory(), store = createFinishStore(storage);
  assert.equal(store.put('uid_a', 's', kept('mine')), true);
  assert.equal(store.get('uid_b', 's'), null);
  assert.equal(store.put(null, 's', kept('nobody')), false);
  assert.deepEqual([...storage.map.keys()], [`${FINISH_KEY}:uid_a`]);
  store.remove('uid_a', 's');
  assert.equal(storage.map.size, 0, 'the slot goes with its last reflection');
});

test('at most 20 are kept: one without text gives way, one with text never does', () => {
  const store = createFinishStore(memory());
  for (let i = 0; i < MAX_KEPT; i++) store.put('r', `s${i}`, kept(i === 7 || i === 3 ? '' : `text ${i}`, { at: i }));
  assert.equal(store.put('r', 'new', kept('new')), true);
  assert.deepEqual([store.get('r', 's3'), !!store.get('r', 's7'), Object.keys(store.all('r')).length], [null, true, MAX_KEPT]);
  assert.equal(store.put('r', 'new2', kept('new2')), true);
  assert.equal(store.put('r', 'new3', kept('new3')), false, 'only text is left');
  assert.equal(store.put('r', 'new', kept('changed')), true, 'one that is already kept can still change');
  assert.equal(Object.keys(store.all('r')).length, MAX_KEPT);
});

test('a full or unreadable device is reported, never thrown', () => {
  const storage = memory(), store = createFinishStore(storage);
  store.put('r', 's', kept('before')); storage.full = true;
  assert.equal(store.put('r', 's', kept('after')), false);
  assert.equal(store.get('r', 's').rows[0].proof, 'before');
  for (const raw of ['{', '[]', 'null', '{"v":2,"records":{"s":{}}}', '{"v":1,"records":{"s":{"rows":"x"}}}']) { storage.map.set(`${FINISH_KEY}:r`, raw); assert.deepEqual(store.all('r'), {}, raw); }
});

test('Done ticks the step only after the outcome is recorded; then nothing is kept', async () => {
  let answer; const d = device([new Promise(resolve => { answer = resolve; })]);
  d.store.put('uid_a', 'x', waiting('done'));
  const sent = d.finish.sendWaiting(); d.finish.sendWaiting();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([d.steps(), d.sent.length], [[false, false], 1], 'a second connection does not send it twice');
  answer('recorded'); await sent;
  assert.deepEqual([d.steps(), d.store.get('uid_a', 'x')], [[true, false], null]);
  assert.match(d.said[0], /plan step is done/);
  assert.equal(d.storage.map.has('ta3-life-ledger-v1'), false, 'default 3: no history event');
});

test('Continue leaves the step open', async () => {
  const d = device(['recorded']); d.store.put('uid_a', 'x', waiting('continue')); await d.finish.sendWaiting();
  assert.deepEqual([d.steps(), d.store.get('uid_a', 'x')], [[false, false], null]);
});

test('a step that is already done keeps its first completion', async () => {
  const d = device(['recorded', 'recorded']);
  for (const id of ['x', 'y']) { d.store.put('uid_a', id, waiting('done')); await d.finish.sendWaiting(); }
  const step = d.plans.getPlan('p').phases[0].lessons[0].steps[0], updated = d.plans.getPlan('p').updatedAt;
  d.store.put('uid_a', 'z', waiting('done')); await d.finish.sendWaiting();
  assert.deepEqual(d.plans.getPlan('p').phases[0].lessons[0].steps[0], step); assert.equal(d.plans.getPlan('p').updatedAt, updated);
});

for (const status of ['exists', 'missing']) test(`refused (${status}): the text stays, the step is not ticked, and it is not sent again`, async () => {
  const d = device([status]); d.store.put('uid_a', 'x', waiting('done')); await d.finish.sendWaiting(); await d.finish.sendWaiting();
  const record = d.store.get('uid_a', 'x');
  assert.deepEqual([record.state, record.rows[0].proof, d.steps()[0], d.sent.length], ['refused', 'proof', false, 1]);
  assert.match(d.said[0], /Your text is kept/);
});

test('a lost connection keeps it for the next one; a refusal by the account gives the text back to edit', async () => {
  const d = device([new Error('disconnect'), 'unavailable', new Error('permission_denied')]);
  d.store.put('uid_a', 'x', waiting('done'));
  for (const state of ['sending', 'sending', 'open']) { await d.finish.sendWaiting(); assert.equal(d.store.get('uid_a', 'x').state, state); }
  assert.deepEqual([d.store.get('uid_a', 'x').rows[0].proof, d.steps()[0]], ['proof', false]);
});

test('a step that cannot be saved is tried again, with the same outcome', async () => {
  const d = device(['recorded', 'recorded']); d.store.put('uid_a', 'x', waiting('done'));
  d.storage.full = true; await d.finish.sendWaiting();
  assert.equal(d.store.get('uid_a', 'x').state, 'sending');
  d.storage.full = false; await d.finish.sendWaiting();
  assert.deepEqual([d.steps()[0], d.store.get('uid_a', 'x')], [true, null]);
  assert.deepEqual(d.sent[0], d.sent[1]);
});

test('an answer that arrives for another account changes nothing there', async () => {
  let answer; const d = device([new Promise(resolve => { answer = resolve; })]); d.store.put('uid_a', 'x', waiting('done'));
  const sent = d.finish.sendWaiting(); d.room = 'uid_b'; answer('recorded'); await sent;
  assert.deepEqual([d.steps()[0], d.store.get('uid_a', 'x').state, d.store.all('uid_b'), d.said], [false, 'sending', {}, []]);
});
