// TASK-088 (DECISIONS #66): the learning commands and queries end to end. Signed requests through the real Action API
// pipeline and REST transport, the REAL firebase.rules.json on the Realtime Database emulator, and the app's own sync
// bridge on the REAL Firebase SDK as the other writer.
//
// Needs Java + the cached emulator jar (see rtdb-emulator-support.js). Part of npm run test:rules-emulator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

import { CAPTURE, ITEM_ID, STORES, fencedItem, promotedCapture } from './fence-rules-fixtures.js';
import { startEmulator, token } from './rtdb-emulator-support.js';
import { connectSdk } from './rtdb-sdk-support.js';
import { COMMAND_PATH, createActionApiHandler } from './functions/src/action-api.js';
import { actionActorRef } from './functions/src/envelope.js';
import { ApiError } from './functions/src/errors.js';
import { createInfraRtdb } from './functions/src/infra-rtdb.js';
import { createNonceStore } from './functions/src/nonce-store.js';
import { itemRevision } from './functions/src/plan-read.js';
import { createReceiptStore } from './functions/src/receipts.js';
import { createUserScopedRtdb } from './functions/src/user-scoped-rtdb.js';
import { KEYS, NOW_MS, signedRequest } from './functions/test/support.js';
import { completeStep, createLearningPlan, renamePlan, renameStep } from './learning-plan-model.js';
import { createLearningPlanRepository } from './learning-plan-repository.js';
import { createLearningSessionRepository } from './learning-session-repository.js';
import { createLearningSyncBridge } from './learning-sync.js';
import { emptySopState } from './sop-model.js';
import { addCalendarDays, localPlanDate } from './plan-tomorrow-model.js';

const RULES = readFileSync(new URL('./firebase.rules.json', import.meta.url), 'utf8');
const ZONE = 'Asia/Manila', OWNER = 'ownerUid123', SECOND = 'secondUid456';
const SUBJECT = 'access-sub-owner-1', SECOND_SUBJECT = 'access-sub-second-2';
const TOMORROW = addCalendarDays(localPlanDate(NOW_MS, ZONE), 1), PLAN_ID = `cal1:${TOMORROW}`;
const ACTIVATED_AT = NOW_MS - 30 * 86_400_000;
const LEARNING = `uid_${OWNER}/learning`;
let emulator;
test.before(async () => { emulator = await startEmulator(); });
test.after(() => emulator?.stop());

// Exactly the claims user-scoped-rtdb.js asks Firebase Auth to mint.
const scopedTokens = { getIdToken: async (uid, actionId, plan) => token(uid, !actionId ? {} : { chronasenseActionId: actionId, chronasenseActionKind: plan.kind ?? 'plan_create', chronasenseActionTarget: plan.target }) };
const item = (id, extra = {}) => ({ id, task: `Task ${id}`, kind: 'task', done: false, updatedAt: 5, updatedBy: 'phone', ...extra });
const READY = { objectives: ['Explain closures'], materials: [{ title: 'Guide', url: 'https://example.org/closures', reachable: true, checkedAt: '2026-09-20T10:00:00Z' }],
  timebox: { learn: 20, do: 20, verify: 10 }, exercises: ['Write a counter'], verification: ['Explain it without notes'] };

async function setup({ items = [], fences, legacy, capture } = {}) {
  const db = await emulator.fresh(RULES);
  for (const uid of [OWNER, SECOND]) {
    await db.seed(`rooms/uid_${uid}/settings`, { timezone: ZONE });
    if (legacy) await db.seed(`rooms/uid_${uid}/plans/${TOMORROW}`, { updatedAt: 5, updatedBy: 'phone', items: legacy });
    else {
      await db.seed(`rooms/uid_${uid}/calendarPlanAuthority/fact-1`, { schemaVersion: 1, id: 'fact-1', activatedAtMs: ACTIVATED_AT, timezone: ZONE, activationDate: localPlanDate(ACTIVATED_AT, ZONE), deviceId: 'phone' });
      if (items.length) await db.seed(`rooms/uid_${uid}/calendarPlans/${PLAN_ID}`, { createdAt: ACTIVATED_AT, timezone: ZONE, updatedAt: 5, updatedBy: 'phone', items });
      if (capture) await db.seed(`rooms/uid_${uid}/brainDump/${capture.id}`, capture);
      if (fences) await db.seed(`rooms/uid_${uid}/calendarPlanFences/${PLAN_ID}`, fences);
    }
  }
  const infra = createInfraRtdb({ databaseUrl: emulator.base, namespace: db.name, getAccessToken: async () => 'owner' });
  const hooks = {};
  const domain = createUserScopedRtdb({ databaseUrl: emulator.base, namespace: db.name, idTokens: { getIdToken: async (...args) => { hooks.beforeMint?.(...args); return scopedTokens.getIdToken(...args); } } });
  const hooked = { ...domain, async readLearningWithEtag(...args) { await hooks.beforeRead?.(); return domain.readLearningWithEtag(...args); },
    async putLearningIfMatch(...args) { await hooks.beforePut?.(); const outcome = await domain.putLearningIfMatch(...args); await hooks.afterPut?.(outcome); return outcome; } };
  const handle = createActionApiHandler({ keys: KEYS, owner: { ownerSubject: SUBJECT, ownerFirebaseUid: OWNER, secondSubject: SECOND_SUBJECT, secondFirebaseUid: SECOND },
    nonces: createNonceStore({ infra }), receipts: createReceiptStore({ infra }), domain: hooked, now: () => NOW_MS });
  async function command(kind, parameters, { actionId = `act1_${randomUUID()}`, expectedRevision = null, subject = SUBJECT } = {}) {
    const requestId = randomUUID();
    return handle(signedRequest({ path: COMMAND_PATH, requestId, signed: { path: COMMAND_PATH, scopes: ['chronasense:learning.write', 'chronasense:plan.write'], subject },
      envelope: { contractVersion: 1, requestId, actionId, kind, parameters, expectedRevision,
        actionProvenance: { version: 1, sourceKind: 'chatgpt_plugin', actionId, actorRef: actionActorRef(subject), capturedAt: new Date(NOW_MS).toISOString() } } }));
  }
  async function query(kind, parameters = {}, { subject = SUBJECT } = {}) {
    const requestId = randomUUID();
    return handle(signedRequest({ requestId, signed: { subject }, envelope: { contractVersion: 1, requestId, kind, parameters } }));
  }
  return { db, domain, hooks, command, query };
}
const ok = response => { assert.equal(response.status, 200, `${response.reason} ${JSON.stringify(response.body).slice(0, 600)}`); return response.body.result; };
const refused = (response, code) => assert.equal(response.body.error?.code, code, `${response.reason} ${JSON.stringify(response.body).slice(0, 600)}`);

/** One device: the app's repositories and sync bridge on its own SDK connection. */
function device(t, db, name, uid = OWNER) {
  const connection = connectSdk(emulator, db, { uid }), map = new Map(), getOwner = () => `uid_${uid}`;
  const storage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, String(value)); } };
  const plans = createLearningPlanRepository({ storage, getOwner, onWrite: () => bridge.notifyLocalChange('plans') });
  const sessions = createLearningSessionRepository({ storage, getOwner, onWrite: () => bridge.notifyLocalChange('sessions') });
  const sops = { readStored: () => null, replaceStored() {}, read: emptySopState };
  const warnings = [];
  const bridge = createLearningSyncBridge({ storage, writerId: () => name, getRoomId: getOwner, getRoomRef: () => connection.roomRef(), plans, sops, sessions, warn: (...args) => warnings.push(args.join(' ')) });
  t.after(() => { bridge.detach(); return connection.close(); });
  bridge.attach();
  return { ...connection, bridge, plans, sessions, warnings };
}
async function until(check, label) {
  const deadline = Date.now() + 10_000;
  for (;;) {
    try { if (await check()) return; } catch (error) { if (Date.now() > deadline) throw error; }
    if (Date.now() > deadline) assert.fail(`timed out: ${label}`);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}
const at = minute => ({ clock: () => `2026-12-01T10:0${minute}:00.000Z` });
const newPlan = { title: 'JavaScript', phases: [{ title: 'Core', lessons: [{ title: 'Functions', steps: [{ title: 'Closures' }, { title: 'Scope' }] }] }] };

test('plan -> prepare -> ready or blocked with reasons -> outcome -> the next get_learning has the gaps and the next step; the app shows it all', async t => {
  const s = await setup();
  const phone = device(t, s.db, 'device_a');
  const created = ok(await s.command('learning_plan_upsert', newPlan));
  let overview = ok(await s.query('get_learning')).plans[0];
  assert.equal(overview.nextStep.stepTitle, 'Closures'); assert.equal(overview.nextStep.stepId, created.nextStepId);
  const { stepId } = overview.nextStep;
  const blocked = ok(await s.command('learning_session_prepare', { planId: created.planId, stepId, ...READY, materials: [{ title: 'Book', access: 'offline' }], exercises: [] }));
  let seen = ok(await s.query('get_learning_session', { sessionId: blocked.sessionId }));
  assert.deepEqual(seen.readiness, { status: 'blocked', reasons: ['missing_exercise', 'missing_reachable_material'] });
  const ready = ok(await s.command('learning_session_prepare', { sessionId: blocked.sessionId, materials: READY.materials, exercises: READY.exercises }, { expectedRevision: seen.revision }));
  seen = ok(await s.query('get_learning_session', { sessionId: blocked.sessionId }));
  assert.deepEqual([ready.readiness, seen.readiness, seen.revision], [{ status: 'ready', reasons: [] }, { status: 'ready', reasons: [] }, ready.revision]);
  ok(await s.command('learning_session_record_outcome', { sessionId: blocked.sessionId, outcome: { gaps: ['Loops and closures'], summary: 'Good' } }, { expectedRevision: ready.revision }));
  overview = ok(await s.query('get_learning')).plans[0];
  assert.deepEqual([overview.carriedGaps, overview.nextStep.stepId, overview.completedSteps], [['Loops and closures'], stepId, 0], 'an outcome does not complete the step');
  await until(() => phone.sessions.listSessions()[0]?.outcome, 'the phone has the outcome');
  assert.deepEqual(phone.sessions.listSessions()[0].outcome.gaps, ['Loops and closures']);
  phone.plans.savePlan(completeStep(phone.plans.getPlan(created.planId), stepId, at(1)));
  await until(async () => ok(await s.query('get_learning')).plans[0].nextStep.stepTitle === 'Scope', 'the owner completed the step');
  assert.deepEqual(ok(await s.query('get_learning')).plans[0].carriedGaps, ['Loops and closures']);
  assert.deepEqual(phone.warnings, []);
  assert.equal(await s.db.read(`rooms/uid_${OWNER}/entries`), null, 'no time entry'); assert.deepEqual(Object.keys(await s.db.read(`uid_${OWNER}`)), ['learning'], 'nothing else beside the learning node');
});

test('two writers: the app\'s transaction and the command commit in turn; both converge with nothing lost', async t => {
  const s = await setup();
  const phone = device(t, s.db, 'device_a'), laptop = device(t, s.db, 'device_b');
  const { planId } = ok(await s.command('learning_plan_upsert', newPlan));
  await until(() => phone.plans.getPlan(planId) && laptop.plans.getPlan(planId), 'both devices have the plan');
  const steps = () => phone.plans.getPlan(planId).phases[0].lessons[0].steps;
  const mine = { ...createLearningPlan({ title: 'From the phone' }, { ...at(1), idGenerator: () => 'phone-plan' }) };
  // The app commits after the server read the document and before it writes.
  let puts = [], raced = false;
  s.hooks.afterPut = outcome => { puts.push(outcome); };
  s.hooks.beforePut = async () => {
    if (raced) return; raced = true;
    phone.plans.savePlan(mine);
    await until(async () => (await s.db.read(`${LEARNING}/plans`)).includes('phone-plan'), 'the app committed first');
  };
  const second = ok(await s.command('learning_plan_upsert', { title: 'From the server' }));
  assert.deepEqual(puts, ['changed', 'written']);
  // Offline edits on a device that has not seen the server's write merge later; the server's plan and the edits survive.
  laptop.offline();
  laptop.plans.savePlan(renameStep(laptop.plans.getPlan(planId), steps()[1].id, 'Scope, renamed offline', at(2)));
  const revision = ok(await s.query('get_learning', { planId })).plan.revision;
  ok(await s.command('learning_plan_upsert', { planId, phases: [{ title: 'Added while the laptop was offline' }] }, { expectedRevision: revision }));
  laptop.online(); laptop.bridge.pushAllLocal();
  const view = d => JSON.stringify(d.plans.listPlans());
  await until(() => view(phone) === view(laptop) && phone.plans.listPlans().length === 3 && steps()[1].title === 'Scope, renamed offline' && phone.plans.getPlan(planId).phases.length === 2, 'converged');
  assert.ok(phone.plans.getPlan(second.planId) && phone.plans.getPlan('phone-plan'));
  // Many writers at once: commands and app edits interleave freely.
  s.hooks.beforePut = null;
  const results = await Promise.all([0, 1, 2].map(async n => {
    phone.plans.savePlan(renamePlan(phone.plans.getPlan('phone-plan'), `Renamed ${n}`, at(n)));
    return s.command('learning_plan_upsert', { title: `Burst ${n}` });
  }));
  results.forEach(ok);
  await until(() => view(phone) === view(laptop) && phone.plans.listPlans().length === 6, 'the burst converged');
  assert.equal(phone.plans.getPlan('phone-plan').title, 'Renamed 2');
  assert.deepEqual([phone.warnings, laptop.warnings], [[], []]);
});

test('a deleted plan stays deleted, on the server and on a device that was offline', async t => {
  const s = await setup();
  const phone = device(t, s.db, 'device_a');
  const { planId, revision } = ok(await s.command('learning_plan_upsert', newPlan));
  await until(() => phone.plans.getPlan(planId), 'arrived');
  phone.plans.removePlan(planId);
  await until(async () => !ok(await s.query('get_learning')).plans.length, 'deleted');
  refused(await s.command('learning_plan_upsert', { planId, phases: [{ title: 'x' }] }, { expectedRevision: revision }), 'NOT_FOUND');
  ok(await s.command('learning_plan_upsert', { title: 'Another' }));
  await until(() => phone.plans.listPlans().length === 1, 'only the new one');
  assert.equal(phone.plans.getPlan(planId), null);
});

test('a landed write answers applied after the app deleted or replaced its record; a lost reply without proof is final and claims neither', async t => {
  for (const mode of ['acknowledged', 'read-back failed', 'lost reply']) for (const since of ['deleted', 'replaced']) {
    const label = `${mode}, ${since}`, s = await setup();
    const phone = device(t, s.db, 'device_a');
    const { planId, nextStepId } = ok(await s.command('learning_plan_upsert', newPlan));
    const { sessionId, revision } = ok(await s.command('learning_session_prepare', { planId, stepId: nextStepId, ...READY }));
    await until(() => phone.sessions.getSession(sessionId), 'arrived');
    const stored = () => s.db.read(`${LEARNING}/sessions`);
    const change = async () => {
      const before = await stored();
      await until(() => phone.sessions.getSession(sessionId)?.verification[0] === 'To a friend', 'the phone has the update');
      if (since === 'deleted') phone.sessions.removeSession(sessionId);
      else phone.sessions.saveSession({ ...phone.sessions.getSession(sessionId), verification: ['Mine'], prep: { status: 'ready', reason: 'mine', preparedBy: 'owner', preparedAt: 7 } });
      await until(async () => await stored() !== before, 'the app committed');
    };
    let puts = 0, dead = false;
    s.hooks.afterPut = async () => {
      puts++;
      if (mode === 'read-back failed') dead = true; else await change();
      if (mode === 'lost reply') throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable');
    };
    s.hooks.beforeRead = () => { if (dead) throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable'); };
    const actionId = `act1_${randomUUID()}`, run = () => s.command('learning_session_prepare', { sessionId, verification: ['To a friend'] }, { actionId, expectedRevision: revision });
    let response = await run();
    if (mode === 'read-back failed') { refused(response, 'PENDING_UNKNOWN'); dead = false; await change(); response = await run(); }
    const settled = await stored();
    for (let retry = 0; retry < 2; retry++, response = await run()) {
      if (mode === 'lost reply') {
        refused(response, 'CONFLICT');
        assert.deepEqual([response.body.error.details.outcome, response.body.error.details.record], ['unproven', since === 'deleted' ? 'deleted' : 'present'], label);
      } else {
        const result = ok(response);
        assert.deepEqual([result.changed, result.deleted, result.superseded, result.revision === null], [true, since === 'deleted', since === 'replaced', since === 'deleted'], label);
      }
    }
    assert.deepEqual([puts, await stored()], [1, settled], `${label}: never written again, never revived`);
    phone.bridge.detach();
  }
});

test('a refused token after a landed write leaves the action open; the next retry finds the session and attaches it', async () => {
  const value = item('gym', { when: '18:00', whenTz: ZONE, durationMinutes: 60 }), target = { store: 'calendar', id: PLAN_ID };
  const s = await setup({ items: [value] });
  const { planId, nextStepId } = ok(await s.command('learning_plan_upsert', newPlan));
  const actionId = `act1_${randomUUID()}`, parameters = { planId, stepId: nextStepId, ...READY, attach: { target, itemId: value.id, itemRevision: itemRevision('calendar', PLAN_ID, value) } };
  const run = () => s.command('learning_session_prepare', parameters, { actionId });
  const refuse = () => { throw new ApiError('FORBIDDEN', 'ChronaSense account access was refused.', { reason: 'token-exchange-429' }); };
  let dead = false;
  s.hooks.afterPut = () => { dead = true; throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable'); };
  s.hooks.beforeRead = () => { if (dead) throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable'); };
  refused(await run(), 'PENDING_UNKNOWN');
  s.hooks.afterPut = null; dead = false; s.hooks.beforeMint = refuse;
  refused(await run(), 'PENDING_UNKNOWN');
  s.hooks.beforeMint = null;
  const result = ok(await run());
  assert.deepEqual([result.changed, result.superseded, result.attachment.state, result.readiness.status], [true, false, 'attached', 'ready']);
  assert.equal(ok(await s.query('get_learning_session', { sessionId: result.sessionId })).planItem.itemId, 'gym');
});

test('attach: a calendar item, an Action API item, a fenced Brain Dump item and a legacy item each keep every other field', async () => {
  const actionId = `act1_${randomUUID()}`, apiId = `api1_${actionId.slice(5)}`;
  const planned = { ...STORES.calendar, targetId: PLAN_ID, key: PLAN_ID }; // the capture is promoted to this plan
  const timed = { when: '18:00', whenTz: ZONE, durationMinutes: 60 };
  const cases = [
    { name: 'calendar', target: { store: 'calendar', id: PLAN_ID }, value: item('gym', { ...timed, kind: 'priority', description: 'Bring notes' }), at: `calendarPlans/${PLAN_ID}/items/0`, seed: value => ({ items: [value, item('other')] }) },
    { name: 'action item', target: { store: 'calendar', id: PLAN_ID }, value: item(apiId, { ...timed, creationActionId: actionId }), at: `calendarPlanFences/${PLAN_ID}/${apiId}`, seed: value => ({ fences: { [apiId]: value } }) },
    { name: 'brain dump item', target: { store: 'calendar', id: PLAN_ID }, value: fencedItem(planned, { ...timed, updatedAt: 5 }), at: `calendarPlanFences/${PLAN_ID}/${encodeURIComponent(ITEM_ID)}`, seed: value => ({ fences: { [ITEM_ID]: value }, capture: { ...promotedCapture(planned), id: CAPTURE } }) },
    { name: 'legacy', target: { store: 'legacy', id: TOMORROW }, value: item('old', { when: '18:00', durationMinutes: 60 }), at: `plans/${TOMORROW}/items/0`, seed: value => ({ legacy: [value] }) },
  ];
  for (const { name, target, value, at: where, seed } of cases) {
    const s = await setup(seed(value));
    const { planId, nextStepId } = ok(await s.command('learning_plan_upsert', newPlan));
    const attach = { target, itemId: value.id, itemRevision: itemRevision(target.store, target.id, value) };
    const result = ok(await s.command('learning_session_prepare', { planId, stepId: nextStepId, ...READY, attach }));
    assert.equal(result.attachment.state, 'attached', `${name}: ${JSON.stringify(result.attachment)}`);
    const { activity, learningSessionId, updatedAt, updatedBy, ...rest } = await s.db.read(`rooms/uid_${OWNER}/${where}`);
    const { updatedAt: _at, updatedBy: _by, ...original } = value;
    assert.deepEqual(rest, original, name); assert.deepEqual([activity, learningSessionId], ['learn', result.sessionId], name);
    assert.ok(updatedAt > 5 && updatedBy.startsWith('act1_'));
    const seen = ok(await s.query('get_learning_session', { sessionId: result.sessionId }));
    assert.deepEqual([seen.planItem.itemId, seen.planItem.revision, seen.planItem.durationMinutes, seen.readiness.status], [value.id, result.attachment.itemRevision, 60, 'ready'], name);
  }
});

test('one action token: its own collection, once, attributed; never another account, SOPs, a delete or another read', async () => {
  const s = await setup();
  const actionId = `act1_${randomUUID()}`;
  const doc = (kind, writer = actionId) => `{"v":1,"c":"${kind}","s":{"k":{"p":{"f":{"title":["x",0,"${writer}"]}}}}}`;
  const as = (target, uid = OWNER, kind = 'learning') => token(uid, { chronasenseActionId: actionId, chronasenseActionKind: kind, chronasenseActionTarget: target });
  await s.db.seed(`uid_${OWNER}/partnerUid`, SECOND); await s.db.seed(`uid_${SECOND}/partnerUid`, OWNER);
  await s.db.seed(`${LEARNING}/plans`, doc('plans', 'phone'));
  const get = (path, auth) => fetch(`${emulator.base}/${path}.json?ns=${s.db.name}&auth=${auth}`).then(response => response.status);
  for (const [path, value, auth, why] of [[`${LEARNING}/plans`, doc('plans'), as('plans', SECOND), 'the reciprocal partner'], [`${LEARNING}/plans`, doc('plans'), as('sessions'), 'another collection'],
    [`${LEARNING}/plans`, doc('plans'), as('plans', OWNER, 'plan_create'), 'another kind'], [`${LEARNING}/plans`, doc('plans', 'phone'), as('plans'), 'unattributed'], [`${LEARNING}/plans`, null, as('plans'), 'a delete'],
    [`${LEARNING}/sops`, doc('sops'), as('sops'), 'SOPs'], [LEARNING, { plans: doc('plans') }, as('plans'), 'the parent'], [`rooms/uid_${OWNER}/entries/e_1`, { id: 1 }, as('plans'), 'the room']]) {
    assert.equal(await s.db.write(path, value, auth), false, why);
  }
  // The one read a conditional write needs, and no other.
  assert.equal(await get(`${LEARNING}/plans`, as('plans')), 200);
  for (const [path, auth] of [[LEARNING, as('plans')], [`${LEARNING}/sessions`, as('plans')], [`${LEARNING}/sops`, as('sops')], [`${LEARNING}/plans`, as('plans', SECOND)], [`${LEARNING}/plans`, as('plans', OWNER, 'plan_create')]]) {
    assert.equal(await get(path, auth), 401, path);
  }
  assert.equal(await s.db.write(`${LEARNING}/plans`, doc('plans'), as('plans')), true);
  assert.equal(await s.db.write(`${LEARNING}/plans`, doc('plans'), as('plans')), false, 'a second write');
  assert.equal(await s.db.write(`${LEARNING}/plans`, doc('plans', 'phone'), token(OWNER)), true, 'the app is unchanged');
});

test('two accounts through the same API never see or change each other\'s learning data', async () => {
  const s = await setup();
  const mine = ok(await s.command('learning_plan_upsert', newPlan));
  const theirs = ok(await s.command('learning_plan_upsert', { title: 'Theirs' }, { subject: SECOND_SUBJECT }));
  assert.deepEqual(ok(await s.query('get_learning')).plans.map(plan => plan.planId), [mine.planId]);
  assert.deepEqual(ok(await s.query('get_learning', {}, { subject: SECOND_SUBJECT })).plans.map(plan => plan.planId), [theirs.planId]);
  const before = await s.db.read(`${LEARNING}/plans`);
  refused(await s.query('get_learning', { planId: mine.planId }, { subject: SECOND_SUBJECT }), 'NOT_FOUND');
  refused(await s.command('learning_plan_upsert', { planId: mine.planId, phases: [{ title: 'x' }] }, { subject: SECOND_SUBJECT, expectedRevision: mine.revision }), 'NOT_FOUND');
  refused(await s.command('learning_session_prepare', { planId: mine.planId, stepId: mine.nextStepId }, { subject: SECOND_SUBJECT }), 'NOT_FOUND');
  assert.equal(await s.db.read(`${LEARNING}/plans`), before);
});

test('replay: the same action answers from its receipt; before the new rules are live a command is refused and writes nothing', async () => {
  const s = await setup();
  const actionId = `act1_${randomUUID()}`;
  const first = ok(await s.command('learning_plan_upsert', newPlan, { actionId }));
  const stored = await s.db.read(`${LEARNING}/plans`);
  assert.deepEqual(ok(await s.command('learning_plan_upsert', newPlan, { actionId })), { ...first, idempotentReplay: true });
  refused(await s.command('learning_plan_upsert', { title: 'Other' }, { actionId }), 'IDEMPOTENCY_CONFLICT');
  assert.equal(await s.db.read(`${LEARNING}/plans`), stored);
  const { buildRules, serializeRules } = await import('./scripts/firebase-rules-builder.mjs');
  const old = buildRules();
  for (const kind of ['plans', 'sessions']) old.rules.$userNode.learning[kind]['.write'] = old.rules.$userNode.learning.sops['.write'];
  const loaded = await fetch(`${emulator.base}/.settings/rules.json?ns=${s.db.name}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: serializeRules(old) });
  assert.equal(loaded.status, 200);
  refused(await s.command('learning_plan_upsert', newPlan), 'FORBIDDEN');
  assert.equal(await s.db.read(`${LEARNING}/plans`), stored);
});
