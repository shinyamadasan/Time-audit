// TASK-084 (DECISIONS #62): Learning Plans and SOPs through the REAL Firebase SDK, the REAL firebase.rules.json and the
// Realtime Database emulator. Each device is its own SDK connection with its own local storage.
//
// Needs Java + the cached emulator jar (see rtdb-emulator-support.js). Part of npm run test:rules-emulator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startEmulator, token } from './rtdb-emulator-support.js';
import { connectSdk } from './rtdb-sdk-support.js';
import { addLesson, addPhase, addStep, completeStep, createLearningPlan, renameStep, reorderSteps } from './learning-plan-model.js';
import { createLearningSessionRepository } from './learning-session-repository.js';
import { createLearningPlanRepository } from './learning-plan-repository.js';
import { createSopRepository } from './sop-repository.js';
import { createSop, linkSop, setStepChecked, sopRunView, upsertSop } from './sop-model.js';
import { createLearningSyncBridge } from './learning-sync.js';

const RULES = readFileSync(new URL('./firebase.rules.json', import.meta.url), 'utf8');
let emulator;
test.before(async () => { emulator = await startEmulator(); });
test.after(() => emulator?.stop());

const at = (minute, id) => ({ clock: () => `2026-12-01T10:0${minute}:00.000Z`, idGenerator: () => id });
function plan(id, steps = ['s1', 's2', 's3']) {
  let p = addLesson(addPhase(createLearningPlan({ title: `Plan ${id}` }, at(0, id)), { title: 'Phase' }, at(0, `${id}-ph`)), `${id}-ph`, { title: 'Lesson' }, at(0, `${id}-le`));
  for (const s of steps) p = addStep(p, `${id}-le`, { title: s }, at(0, `${id}-${s}`));
  return p;
}
function device(t, db, name, uid = 'alice') {
  const connection = connectSdk(emulator, db, { uid }), map = new Map(), room = `uid_${uid}`;
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); } }, getOwner = () => room;
  const plans = createLearningPlanRepository({ storage, getOwner, onWrite: () => bridge.notifyLocalChange('plans') });
  const sessions = createLearningSessionRepository({ storage, getOwner, onWrite: () => bridge.notifyLocalChange('sessions') });
  const sops = createSopRepository(storage, { getOwner, onWrite: () => bridge.notifyLocalChange('sops') });
  const warnings = [];
  const bridge = createLearningSyncBridge({ storage, writerId: () => name, getRoomId: getOwner, getRoomRef: () => connection.roomRef(), plans, sops, sessions, warn: (...args) => warnings.push(args.join(' ')) });
  t.after(() => { bridge.detach(); return connection.close(); });
  return { ...connection, bridge, plans, sops, sessions, warnings, steps: id => plans.getPlan(id)?.phases[0].lessons[0].steps || [], edit: (id, fn) => plans.savePlan(fn(plans.getPlan(id))) };
}
async function until(check, label) {
  const deadline = Date.now() + 10000;
  for (;;) {
    try { if (check()) return; } catch (error) { if (Date.now() > deadline) throw error; }
    if (Date.now() > deadline) assert.fail(`timed out: ${label}`);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}
const view = d => JSON.stringify([d.plans.listPlans(), d.sops.read(), d.sessions.listSessions()]);
const converge = async (a, b, check, label) => { await until(() => check(a) && check(b) && view(a) === view(b), label); };

test('account B can neither read nor write account A, by REST or by the app\'s own bridge', async t => {
  const db = await emulator.fresh(RULES), a = device(t, db, 'a');
  a.plans.savePlan(plan('p1')); a.bridge.attach();
  let stored; for (let i = 0; i < 200 && !stored; i++) { stored = await db.read('uid_alice/learning/plans'); await new Promise(r => setTimeout(r, 25)); }
  assert.ok(stored.includes('p1-s1'));
  const as = (method, path, body) => fetch(`${emulator.base}/${path}.json?ns=${db.name}&auth=${token('bob')}`, { method, body });
  for (const path of ['uid_alice/learning', 'uid_alice/learning/plans', 'uid_alice/learning/sops', 'uid_alice/learning/sessions']) assert.equal((await as('GET', path)).status, 401, path);
  for (const kind of ['plans', 'sops', 'sessions']) {
    const doc = JSON.stringify(`{"v":1,"c":"${kind}","s":{}}`);
    assert.equal((await as('PUT', `uid_alice/learning/${kind}`, doc)).status, 401);
    assert.equal((await as('DELETE', `uid_alice/learning/${kind}`)).status, 401);
    assert.equal((await as('PUT', `uid_bob/learning/${kind}`, doc)).status, 200, 'B writes its own');
  }
  const b = device(t, db, 'b', 'bob'); b.bridge.attach(); b.plans.savePlan(plan('bobs'));
  await new Promise(r => setTimeout(r, 300));
  assert.deepEqual(b.plans.listPlans().map(p => p.id), ['bobs']);
  assert.equal(await db.read('uid_alice/learning/plans'), stored);
});

test('two devices import at the same moment: every plan, SOP and id once, on both', async t => {
  const db = await emulator.fresh(RULES), a = device(t, db, 'a'), b = device(t, db, 'b');
  for (const d of [a, b]) { d.plans.savePlan(plan('shared')); d.sops.update(s => upsertSop(s, createSop('Reset', ['x', 'y'], { now: 5, randomId: (n => () => `sop${n++}`)(0) }))); }
  a.plans.savePlan(plan('only-a')); b.plans.savePlan(plan('only-b'));
  a.bridge.attach(); b.bridge.attach();
  await converge(a, b, d => d.plans.listPlans().length === 3 && d.sops.read().sops.length === 1, 'import');
  assert.deepEqual(a.plans.listPlans().map(p => p.id).sort(), ['only-a', 'only-b', 'shared']);
  assert.deepEqual(a.steps('shared').map(s => s.id), ['shared-s1', 'shared-s2', 'shared-s3']);
  await Promise.all([a.bridge.pushAllLocal(), b.bridge.pushAllLocal()]);
  assert.equal(a.plans.listPlans().length, 3); assert.deepEqual([a.warnings, b.warnings], [[], []]);
});

test('edit, complete, reorder, delete and SOP ticks travel both ways', async t => {
  const db = await emulator.fresh(RULES), a = device(t, db, 'a'), b = device(t, db, 'b'); a.bridge.attach(); b.bridge.attach();
  a.plans.savePlan(plan('p1')); a.plans.savePlan(plan('p2'));
  await converge(a, b, d => d.plans.listPlans().length === 2, 'create');
  b.edit('p1', p => completeStep(p, 'p1-s2', at(1)));
  await converge(a, b, d => d.steps('p1')[1].completed, 'complete');
  a.edit('p1', p => reorderSteps(p, 'p1-le', ['p1-s3', 'p1-s1', 'p1-s2'], at(2)));
  await converge(a, b, d => d.steps('p1')[0].id === 'p1-s3', 'reorder');
  b.plans.removePlan('p2');
  await converge(a, b, d => d.plans.listPlans().length === 1, 'delete');
  a.sops.update(s => linkSop(upsertSop(s, createSop('Reset', ['x', 'y'], { now: 5, randomId: (n => () => `sop${n++}`)(0) })), 'pTask', 'sop0', 6));
  await converge(a, b, d => sopRunView(d.sops.read(), 'pTask'), 'link');
  b.sops.update(s => setStepChecked(s, 'pTask', 'sop1', true, 7));
  await converge(a, b, d => sopRunView(d.sops.read(), 'pTask').done === 1, 'tick');
  assert.deepEqual([a.warnings, b.warnings], [[], []]);
});

test('both devices edit offline, then reconnect: different steps all survive; the same field follows the documented rule', async t => {
  const db = await emulator.fresh(RULES), a = device(t, db, 'a'), b = device(t, db, 'b'); a.bridge.attach(); b.bridge.attach();
  a.plans.savePlan(plan('p1')); await converge(a, b, d => d.plans.listPlans().length === 1, 'create');
  a.offline(); b.offline();
  a.edit('p1', p => renameStep(completeStep(p, 'p1-s1', at(1)), 'p1-s3', 'from a', at(5)));
  b.edit('p1', p => renameStep(completeStep(p, 'p1-s2', at(1)), 'p1-s3', 'from b', at(2)));
  b.edit('p1', p => addStep(p, 'p1-le', { title: 'new' }, at(3, 'p1-new')));
  await new Promise(r => setTimeout(r, 200));
  assert.equal(b.steps('p1')[0].completed, false, 'nothing travelled while offline');
  for (const d of [a, b]) { d.online(); d.bridge.pushAllLocal(); }
  await converge(a, b, d => d.steps('p1').length === 4 && d.steps('p1')[0].completed && d.steps('p1')[1].completed, 'offline edits');
  assert.equal(a.steps('p1')[2].title, 'from b', 'equal edit counts: the greater device id wins, whatever the clocks say');
});

test('before the new rules are live (released rules), local use is untouched and nothing is lost', async t => {
  const { buildRules, serializeRules } = await import('./scripts/firebase-rules-builder.mjs');
  const old = buildRules(); delete old.rules.$userNode.learning;
  const db = await emulator.fresh(serializeRules(old)), a = device(t, db, 'a'); a.bridge.attach();
  a.plans.savePlan(plan('p1')); a.edit('p1', p => completeStep(p, 'p1-s1', at(1)));
  await until(() => a.warnings.length, 'the refusal is noticed');
  assert.equal(a.steps('p1')[0].completed, true); assert.equal(await db.read('uid_alice/learning'), null);
});

test('session from A reaches B; concurrent offline edits converge and an explicit session delete propagates', async t => {
  const db = await emulator.fresh(RULES), a = device(t, db, 'a'), b = device(t, db, 'b');
  a.bridge.attach(); b.bridge.attach();
  const get = d => d.sessions.getSession('s');
  a.sessions.saveSession({ id: 's', planItemRef: 'item', objectives: ['read'] });
  await converge(a, b, d => get(d)?.objectives[0] === 'read', 'create session');
  a.offline(); b.offline();
  a.sessions.saveSession({ ...get(a), exercises: ['build'] });
  b.sessions.saveSession({ ...get(b), progress: { phase: 'do', resumeAt: 3 } });
  for (const d of [a, b]) { d.online(); d.bridge.pushAllLocal(); }
  await converge(a, b, d => get(d)?.exercises[0] === 'build' && get(d).progress.resumeAt === 3, 'session edits');
  b.sessions.removeSession('s');
  await converge(a, b, d => !get(d), 'session tombstone');
  assert.deepEqual([a.warnings, b.warnings], [[], []]);
});
