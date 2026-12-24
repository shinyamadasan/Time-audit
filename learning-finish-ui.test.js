// TASK-102 (DECISIONS #71): what is kept of a reflection until it is saved, and what happens to it and to the plan step then.
// The sheet itself is tested in the browser: tests/learning-finish.spec.js and tests/learning-sync.spec.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addLesson, addPhase, addStep, createLearningPlan } from './learning-plan-model.js';
import { createLearningPlanRepository } from './learning-plan-repository.js';
import { completeStep, reopenStep } from './learning-plan-model.js';
import { LIFE_LEDGER_RUNTIME_KEY, createLocalLifeLedgerStore, recordLearningPlanStepCompleted } from './life-ledger-runtime.js';
import { FINISH_KEY, LEARNING_FINISH_DEFAULTS, MAX_KEPT, createFinishStore, createLearningFinish } from './learning-finish-ui.js';

const memory = () => { const map = new Map(); return { map, full: false, getItem: key => map.get(key) ?? null, setItem(key, value) { if (this.full === true || (this.full && key.startsWith(this.full))) throw new Error('QuotaExceededError'); map.set(key, value); }, removeItem: key => map.delete(key) }; };
const kept = (text, extra = {}) => ({ state: 'open', waiting: true, title: 'T', rows: [{ objective: 'O', proof: text }], hard: '', unclear: '', at: 1, ...extra });
const withId = id => ({ idGenerator: () => id, clock: () => '2026-10-01T10:00:00.000Z' });
const planOf = () => addStep(addStep(addLesson(addPhase(createLearningPlan({ title: 'Plan' }, withId('p')), { title: 'Ph' }, withId('ph')), 'ph', { title: 'L' }, withId('l')), 'l', { title: 'One' }, withId('s1')), 'l', { title: 'Two' }, withId('s2'));

/** One device whose account answers with `answers`, in order. */
function device(answers, { room = 'uid_a', sessions = {}, defaults } = {}) {
  const storage = memory(), plans = createLearningPlanRepository({ storage }), d = { room, storage, said: [], sent: [] };
  globalThis.localStorage = storage; // the Life Ledger of this device
  plans.savePlan(planOf());
  Object.assign(d, { plans, store: createFinishStore(storage), steps: () => plans.getPlan('p').phases[0].lessons[0].steps.map(step => step.completed) });
  d.events = () => createLocalLifeLedgerStore({ storage }).listEvents().map(event => [event.type, event.payload.source.stepId, event.revision]);
  /** The app starts (again) on this device. */
  d.boot = (changes = defaults) => { d.finish = createLearningFinish({ plans, sessions: { getSession: id => sessions[id] ?? null }, store: d.store, owner: () => d.room, titleOf: () => 'T', safeUrl: () => null, refresh() {},
    toast: text => d.said.push(text), ...(changes ? { defaults: { ...LEARNING_FINISH_DEFAULTS, ...changes } } : {}),
    sync: () => ({ recordOutcome: async (id, outcome) => { d.sent.push([id, outcome]); const answer = answers.shift(); if (answer instanceof Error) throw answer; return { status: await answer }; } }) }); return d; };
  return d.boot();
}
const waiting = (decision, stepId = 's1') => kept('proof', { state: 'sending', decision, step: { planId: 'p', stepId }, outcome: { gaps: [], recordedAt: 1, recordedBy: 'app' } });

test('the four defaults of the task', () => {
  assert.deepEqual(LEARNING_FINISH_DEFAULTS, { opensAfterRun: true, canSkip: true, recordsStepHistory: true, voice: true });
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
  assert.deepEqual(d.events(), [['plan_step_completed', 's1', 1]]);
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
  const d = device([new Error('disconnect'), 'unavailable', 'unavailable', new Error('permission_denied')]);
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

// ── default 3: the step's Life history event ──
const historyFull = LIFE_LEDGER_RUNTIME_KEY;

test('default 3 on: Done writes the same event as a tick in Learning Plans, once, without the reflection; off: none', async () => {
  const d = device(['recorded']); d.store.put('uid_a', 'x', { ...waiting('done'), hard: 'secret struggle' }); await d.finish.sendWaiting();
  const [event] = createLocalLifeLedgerStore({ storage: d.storage }).listEvents();
  assert.doesNotMatch(JSON.stringify(event), /proof|secret/);
  assert.equal(recordLearningPlanStepCompleted(d.plans.getPlan('p'), 's1', { clock: () => event.provenance.observedAt }).action, 'unchanged', 'Learning Plans would write exactly this one');
  assert.equal(d.events().length, 1);
  const off = device(['recorded'], { defaults: { recordsStepHistory: false } }); off.store.put('uid_a', 'x', waiting('done')); await off.finish.sendWaiting();
  assert.deepEqual([off.steps()[0], off.events(), off.store.get('uid_a', 'x')], [true, [], null]);
});

test('Continue, a refused outcome, and a step that was already ticked elsewhere write no event', async () => {
  for (const [answer, decision, before] of [['recorded', 'continue'], ['exists', 'done'], ['recorded', 'done', true]]) {
    const d = device([answer]);
    if (before) d.plans.savePlan(completeStep(d.plans.getPlan('p'), 's1'));
    d.store.put('uid_a', 'x', waiting(decision)); await d.finish.sendWaiting();
    assert.deepEqual(d.events(), [], `${answer} ${decision}`);
  }
});

test('an event that cannot be saved is tried again after a reload, without the text, and exists once', async () => {
  const d = device(['recorded']); d.store.put('uid_a', 'x', waiting('done')); d.storage.full = historyFull;
  await d.finish.sendWaiting();
  const left = d.store.get('uid_a', 'x');
  assert.deepEqual([d.steps()[0], d.events(), left.state, left.rows, d.finish.stateOf('x')], [true, [], 'history', [], null]);
  assert.doesNotMatch(JSON.stringify([...d.storage.map]), /"proof":"proof"/);
  assert.match(d.said[0], /not in your Life history yet\. The app tries again by itself\.$/);
  await d.boot().finish.sendWaiting();
  assert.equal(d.store.get('uid_a', 'x').state, 'history', 'still no room');
  d.storage.full = false;
  await d.boot().finish.sendWaiting(); await d.finish.sendWaiting();
  assert.deepEqual([d.events(), d.store.get('uid_a', 'x'), d.sent.length], [[['plan_step_completed', 's1', 1]], null, 1]);
});

test('no room at all for the event: it is tried again while the app stays open', async () => {
  const d = device(['recorded']); d.store.put('uid_a', 'x', waiting('done'));
  const set = d.storage.setItem.bind(d.storage); d.storage.setItem = (key, value) => { if (d.closed && !key.startsWith('ta3-learning-plans')) throw new Error('QuotaExceededError'); set(key, value); };
  d.closed = true; await d.finish.sendWaiting(); assert.deepEqual([d.steps()[0], d.events()], [true, []]);
  assert.match(d.said[0], /not in your Life history yet\. This device has no room to remember that, so leave the app open\.$/, 'a restart would lose it, so no promise');
  d.closed = false; await d.finish.sendWaiting(); assert.deepEqual(d.events(), [['plan_step_completed', 's1', 1]]);
});

test('a crash between the tick and its event: the next start writes it; for a tick made elsewhere since, or a reopened step, it does not', async () => {
  const AT = '2026-12-23T12:00:00.000Z';
  for (const [name, stepAt, tickedAt, events] of [['own tick', AT, AT, 1], ['another tick', '2026-12-23T13:00:00.000Z', AT, 0]]) {
    const d = device(['recorded']); d.plans.savePlan(completeStep(d.plans.getPlan('p'), 's1', { clock: () => stepAt }));
    d.store.put('uid_a', 'x', { ...waiting('done'), tickedAt }); await d.finish.sendWaiting();
    assert.deepEqual([d.events().length, d.store.get('uid_a', 'x')], [events, null], name);
  }
  const d = device(['recorded']); d.store.put('uid_a', 'x', waiting('done')); d.storage.full = historyFull; await d.finish.sendWaiting();
  d.plans.savePlan(reopenStep(d.plans.getPlan('p'), 's1')); d.storage.full = false; await d.finish.sendWaiting();
  assert.deepEqual([d.events(), d.store.get('uid_a', 'x')], [[], null]);
});

test('the app stops right after the tick is saved: the time of the tick was kept before it, so the next start writes the event once', async () => {
  const d = device(['recorded', 'recorded']), { savePlan } = d.plans; d.store.put('uid_a', 'x', waiting('done'));
  let keptFirst = null;
  d.plans.savePlan = plan => { keptFirst = d.store.get('uid_a', 'x').tickedAt; savePlan.call(d.plans, plan); throw new Error('stopped here'); };
  await d.finish.sendWaiting();
  assert.deepEqual([d.steps()[0], d.events()], [true, []]);
  assert.equal(keptFirst, d.plans.getPlan('p').phases[0].lessons[0].steps[0].completedAt);
  d.plans.savePlan = savePlan;
  await d.boot().finish.sendWaiting(); await d.finish.sendWaiting();
  assert.deepEqual([d.events(), d.store.get('uid_a', 'x')], [[['plan_step_completed', 's1', 1]], null]);
});

test('an event left over while the switch is on is dropped when it is switched off', async () => {
  const d = device(['recorded']); d.store.put('uid_a', 'x', waiting('done')); d.storage.full = historyFull; await d.finish.sendWaiting();
  d.storage.full = false; await d.boot({ recordsStepHistory: false }).finish.sendWaiting();
  assert.deepEqual([d.events(), d.store.get('uid_a', 'x')], [[], null]);
});

// ── round 2: kept means kept; a queued one after an account change ──
test('kept is said only of what can be read back', () => {
  const storage = memory(), store = createFinishStore(storage); storage.setItem = () => {};
  assert.equal(store.put('r', 's', kept('silently dropped')), false);
});

test('a refusal on a device without room never says that the text is kept', async () => {
  const d = device(['exists']); d.store.put('uid_a', 'x', waiting('done'));
  const get = d.storage.getItem; d.finish.sendWaiting(); d.storage.full = true; d.storage.map.clear(); d.storage.getItem = get;
  await new Promise(resolve => setImmediate(resolve));
  assert.match(d.said[0], /had no room to keep your text/);
});

test('offline, the account changes and comes back: the older try ends without an answer, and it is sent again at once', async () => {
  let old; const d = device([new Promise(resolve => { old = resolve; }), 'recorded']); d.store.put('uid_a', 'x', waiting('done'));
  const first = d.finish.sendWaiting();
  d.room = 'uid_b'; await d.finish.sendWaiting(); d.room = 'uid_a';
  old('unavailable'); await first;
  assert.deepEqual([d.sent.length, d.steps()[0], d.store.get('uid_a', 'x')], [2, true, null]);
});
