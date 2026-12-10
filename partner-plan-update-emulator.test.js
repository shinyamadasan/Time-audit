// TASK-067 — integration against the REAL RTDB emulator and the REAL, unchanged firebase.rules.json.
//
// An MCP-style plan write goes through the real Action API pipeline (signed command → receipt → Plan Authority →
// claim-bearing conditional create) with the real user-scoped transport; the partner refresh then writes
// `uid_<uid>/shared/planUpdate` with the ordinary owner token. The viewer reads `/shared` with ITS OWN token through
// the reciprocal-partner rules and renders the household card model exactly as storage.js + household-my-day.js do.
//
// Needs Java and the cached emulator jar (rtdb-emulator-support.js); it FAILS, never skips, when either is missing.
// Run: npm run test:rules-emulator (CI: Required / Firebase rules).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import './meal-ready-food.js';
import './household-my-day-model.js';
import { startEmulator, token } from './rtdb-emulator-support.js';
import { COMMAND_PATH, createActionApiHandler } from './functions/src/action-api.js';
import { actionActorRef } from './functions/src/envelope.js';
import { createInfraRtdb } from './functions/src/infra-rtdb.js';
import { createNonceStore } from './functions/src/nonce-store.js';
import { createReceiptStore } from './functions/src/receipts.js';
import { createUserScopedRtdb } from './functions/src/user-scoped-rtdb.js';
import { refreshPartnerPlanUpdate } from './functions/src/partner-plan-update.js';
import { KEYS, NOW_MS, signedRequest } from './functions/test/support.js';
import { addCalendarDays, localPlanDate } from './functions/shared/plan-tomorrow-model.js';
import { buildSharedPayload, validateSharedPayload } from './shared-accountability-model.js';
import { buildPartnerViewProjection, validatePartnerViewProjection } from './partner-view-model.js';
import { validatePartnerPlanUpdate } from './partner-plan-update-model.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(path.join(HERE, 'firebase.rules.json'), 'utf8');
const ZONE = 'Asia/Manila';
const TODAY = localPlanDate(NOW_MS, ZONE);
const PUB = 'ownerUid123'; // the publisher: the Action API's configured owner
const VIEWER = 'partnerViewer9';
const PUB_ID = { firebaseUid: PUB, roomId: `uid_${PUB}` };
const ROOM = `rooms/uid_${PUB}`;
const APP_AT = NOW_MS - 4 * 86_400_000;
const ACTION_A = 'act1_550e8400-e29b-41d4-a716-446655440000';
const ACTION_B = 'act1_6a1f9b00-1c2d-4e3f-9a4b-5c6d7e8f9012';
const itemIdFor = actionId => `api1_${actionId.slice(5)}`;
const M = globalThis.HouseholdMyDayModel;

let emulator;
test.before(async () => { emulator = await startEmulator(); });
test.after(() => emulator?.stop());

const asClient = (db, method, at, auth, value) => fetch(`${emulator.base}/${at}.json?ns=${db.name}${auth ? `&auth=${auth}` : ''}`,
  { method, body: value === undefined ? undefined : JSON.stringify(value) });
// Exactly the claims user-scoped-rtdb.js asks Firebase Auth to mint (an ordinary owner token when no action is named).
const scopedTokens = { getIdToken: async (uid, actionId, plan) => token(uid, !actionId ? {} : !plan ? { chronasenseActionId: actionId }
  : { chronasenseActionId: actionId, chronasenseActionKind: 'plan_create', chronasenseActionTarget: plan.target }) };

/** The open app's publishSharedAccountability(): one `.set()` of summary + partnerView, as the publisher. */
function appPayload({ dateKey, updatedAt, dailyTasks }) {
  return { ...buildSharedPayload({ displayName: 'Alyssa', timezone: ZONE, dateKey, updatedAt, todayItems: [] }),
    partnerView: buildPartnerViewProjection({ dateKey, priorities: [], soFar: { deepMin: 30, wasteMin: 0 },
      timelineItems: [{ kind: 'actual', tsStart: updatedAt - 1800_000, tsEnd: updatedAt, activity: 'Work', energy: 'deep', evidenceLabel: 'TIMER' }], dailyTasks }) };
}
async function appPublish(db, payload) {
  const response = await asClient(db, 'PUT', `uid_${PUB}/shared`, token(PUB), payload);
  assert.equal(response.status, 200, 'the app publishes through the unchanged owner rules');
}

async function setup({ sharing = true } = {}) {
  const db = await emulator.fresh(RULES);
  const activatedAtMs = NOW_MS - 10 * 86_400_000;
  await db.seed(`${ROOM}/settings`, { timezone: ZONE, partnerShareDailyTasks: sharing });
  await db.seed(`${ROOM}/calendarPlanAuthority/fact-1`, { schemaVersion: 1, id: 'fact-1', activatedAtMs, timezone: ZONE,
    activationDate: localPlanDate(activatedAtMs, ZONE), deviceId: 'phone' });
  // Today's plan, made in the app earlier: two priorities and one secondary task.
  await db.seed(`${ROOM}/calendarPlans/cal1:${TODAY}`, { createdAt: activatedAtMs, timezone: ZONE, updatedAt: 1, items: [
    { id: 'p1', task: 'Pick up groceries', done: false, kind: 'priority' },
    { id: 'p2', task: 'Finish the presentation', done: true, kind: 'priority' },
    { id: 't1', task: 'Read a chapter', done: false, kind: 'task' }] });
  await db.seed(`uid_${PUB}/partnerUid`, VIEWER);
  await db.seed(`uid_${VIEWER}/partnerUid`, PUB);
  const infra = createInfraRtdb({ databaseUrl: emulator.base, namespace: db.name, getAccessToken: async () => 'owner' });
  const domain = createUserScopedRtdb({ databaseUrl: emulator.base, namespace: db.name, idTokens: scopedTokens });
  const logs = [];
  const handle = createActionApiHandler({ keys: KEYS, owner: { ownerSubject: 'access-sub-owner-1', ownerFirebaseUid: PUB },
    nonces: createNonceStore({ infra }), receipts: createReceiptStore({ infra }), domain, now: () => NOW_MS, log: entry => logs.push(entry) });
  return { db, domain, handle, logs };
}
function mcpCreate(actionId, title, date = TODAY) {
  const requestId = randomUUID();
  return signedRequest({ path: COMMAND_PATH, requestId, signed: { path: COMMAND_PATH, scopes: ['chronasense:plan.write'] },
    envelope: { contractVersion: 1, requestId, actionId, kind: 'plan_create', expectedRevision: null,
      parameters: { target: { store: 'calendar', id: `cal1:${date}` }, title },
      actionProvenance: { version: 1, sourceKind: 'chatgpt_plugin', actionId, actorRef: actionActorRef('access-sub-owner-1'), capturedAt: new Date(NOW_MS).toISOString() } } });
}
/** The viewer: reads the partner's `/shared` with ITS OWN token, validates as storage.js does, renders the card model. */
async function viewerCard(db, nowMs = NOW_MS + 60_000) {
  const response = await asClient(db, 'GET', `uid_${PUB}/shared`, token(VIEWER));
  assert.equal(response.status, 200, 'the reciprocal partner may read');
  const raw = await response.json();
  return M.partner({ linked: true, readState: 'received', nowMs, summary: validateSharedPayload(raw),
    view: validatePartnerViewProjection(raw && raw.partnerView), update: validatePartnerPlanUpdate(raw && raw.planUpdate) });
}
const rows = card => card.items.map(item => `${item.title}|${item.status}`);

test('MCP plan write → the viewer card shows Planned rows (sharing on), where it said "stale" before', async () => {
  const { db, handle, logs } = await setup();
  await appPublish(db, appPayload({ dateKey: addCalendarDays(TODAY, -4), updatedAt: APP_AT, dailyTasks: [{ id: 'old', title: 'Old task', done: false }] }));
  const published = await db.read(`uid_${PUB}/shared`);
  assert.equal((await viewerCard(db)).state, 'stale', 'before: the owner report');

  const response = await handle(mcpCreate(ACTION_A, 'Groceries run'));
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.deepEqual(logs.filter(l => l.event.startsWith('partner-plan-update')).map(l => l.outcome), ['written']);
  const card = await viewerCard(db);
  assert.equal(card.state, 'ready');
  assert.equal(card.source, 'plan-update');
  assert.equal(card.name, 'Alyssa');
  assert.deepEqual(rows(card).sort(), ['Finish the presentation|Done', 'Groceries run|Planned', 'Pick up groceries|Planned', 'Read a chapter|Planned']);
  // The app-published summary and partnerView are untouched, byte for byte.
  const node = await db.read(`uid_${PUB}/shared`);
  const { planUpdate, ...rest } = node;
  assert.deepEqual(rest, published);
  assert.equal(planUpdate.basedOn, APP_AT);
  assert.equal(planUpdate.dateKey, TODAY);
  assert.equal(planUpdate.timezone, ZONE);
  // The viewer on a different day (the publisher's next day): stale again, never yesterday's list as today's.
  assert.equal((await viewerCard(db, NOW_MS + 86_400_000)).state, 'stale');
});

test('sharing off → the refresh carries the top priorities only; MCP-created secondary tasks never leave the account', async () => {
  const { db, handle } = await setup({ sharing: false });
  await appPublish(db, appPayload({ dateKey: addCalendarDays(TODAY, -4), updatedAt: APP_AT }));
  assert.equal((await handle(mcpCreate(ACTION_A, 'Groceries run'))).status, 200);
  const card = await viewerCard(db);
  assert.equal(card.scope, 'priorities');
  assert.deepEqual(rows(card), ['Pick up groceries|Planned', 'Finish the presentation|Done']);
  const node = JSON.stringify(await db.read(`uid_${PUB}/shared`));
  assert.ok(!node.includes('Groceries run') && !node.includes('Read a chapter'));
});

test('the app\'s next full publish supersedes planUpdate; the viewer then shows the app\'s own projection', async () => {
  const { db, handle } = await setup();
  await appPublish(db, appPayload({ dateKey: addCalendarDays(TODAY, -4), updatedAt: APP_AT }));
  assert.equal((await handle(mcpCreate(ACTION_A, 'Groceries run'))).status, 200);
  assert.ok((await db.read(`uid_${PUB}/shared`)).planUpdate);
  await appPublish(db, appPayload({ dateKey: TODAY, updatedAt: NOW_MS + 30_000,
    dailyTasks: [{ id: 'p1', title: 'Pick up groceries', done: false, statusLabel: 'In progress' }] }));
  assert.equal((await db.read(`uid_${PUB}/shared`)).planUpdate, undefined, 'the .set() removed it');
  const card = await viewerCard(db, NOW_MS + 60_000);
  assert.equal(card.source, undefined);
  assert.deepEqual(rows(card), ['Pick up groceries|In progress']);
  // When the live app already shows exactly the current plan, a later refresh writes nothing beside it, so the app's
  // richer labels ("In progress") are never shadowed.
  const domain = createUserScopedRtdb({ databaseUrl: emulator.base, namespace: db.name, idTokens: scopedTokens });
  await db.seed(`${ROOM}/calendarPlans/cal1:${TODAY}/items`, [{ id: 'p1', task: 'Pick up groceries', done: false, kind: 'priority' }]);
  await db.seed(`${ROOM}/calendarPlanFences`, null);
  assert.equal(await refreshPartnerPlanUpdate(PUB_ID, { domain, now: () => NOW_MS + 40_000 }), 'unchanged');
  assert.equal((await db.read(`uid_${PUB}/shared`)).planUpdate, undefined);
});

test('a concurrent app publish is never overwritten: the real 412 restarts and binds to the newer publish', async () => {
  const { db, domain } = await setup();
  await appPublish(db, appPayload({ dateKey: addCalendarDays(TODAY, -1), updatedAt: APP_AT }));
  const newer = appPayload({ dateKey: TODAY, updatedAt: NOW_MS - 5000, dailyTasks: [{ id: 'p1', title: 'Pick up groceries', done: false, statusLabel: 'Logged' }] });
  let reads = 0;
  let stored;
  const racing = { ...domain, async readOwnSharedWithEtag(identity) {
    const read = await domain.readOwnSharedWithEtag(identity);
    // Lands between the refresh's read and its conditional write.
    if (++reads === 1) { await appPublish(db, newer); stored = await db.read(`uid_${PUB}/shared`); }
    return read;
  } };
  assert.equal(await refreshPartnerPlanUpdate(PUB_ID, { domain: racing, now: () => NOW_MS }), 'written');
  assert.equal(reads, 2);
  const { planUpdate, ...rest } = await db.read(`uid_${PUB}/shared`);
  assert.deepEqual(rest, stored, 'the newer app publish survives');
  assert.equal(planUpdate.basedOn, newer.publisher.updatedAt);
  assert.ok(planUpdate.tasks.length === 3, 'and the update holds the plan read AFTER that publish');
});

test('account isolation under the real rules: own node only, ordinary token only; no partner, no write', async () => {
  const { db } = await setup();
  await appPublish(db, appPayload({ dateKey: addCalendarDays(TODAY, -4), updatedAt: APP_AT }));
  const before = await db.read(`uid_${PUB}/shared`);
  const as = getIdToken => createUserScopedRtdb({ databaseUrl: emulator.base, namespace: db.name, idTokens: { getIdToken } });
  // Another account's token presented for the publisher's identity: the rules refuse the write.
  await assert.rejects(refreshPartnerPlanUpdate(PUB_ID, { domain: as(async () => token('mallory')), now: () => NOW_MS }), error => error.code === 'FORBIDDEN');
  // The partner (who may READ it) may not write it.
  assert.equal((await asClient(db, 'PUT', `uid_${PUB}/shared/planUpdate`, token(VIEWER), { schemaVersion: 1 })).status, 401);
  // An action-claim token (what plan writes use) is refused at /shared: the refresh must use the ordinary owner token.
  assert.equal((await asClient(db, 'PUT', `uid_${PUB}/shared`, token(PUB, { chronasenseActionId: ACTION_A }), before)).status, 401);
  assert.deepEqual(await db.read(`uid_${PUB}/shared`), before);
  // Unlinked: nothing is written.
  await db.seed(`uid_${PUB}/partnerUid`, null);
  assert.equal(await refreshPartnerPlanUpdate(PUB_ID, { domain: as(async uid => token(uid)), now: () => NOW_MS }), 'not-linked');
  assert.deepEqual(await db.read(`uid_${PUB}/shared`), before);
  // The viewer's own node is never touched by the publisher's refresh.
  assert.equal(await db.read(`uid_${VIEWER}/shared`), null);
});
