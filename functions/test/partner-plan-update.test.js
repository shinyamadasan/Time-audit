// TASK-067: after an APPLIED plan command the Action API refreshes the caller's own partner-visible plan
// (`uid_<uid>/shared/planUpdate`). Plan facts only, within the publisher's sharing consent; bound to the app publish it
// was computed after; never over a concurrent app publish; never another account's node; never decides the command.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMMAND_PATH } from '../src/action-api.js';
import { actionActorRef } from '../src/envelope.js';
import { ApiError } from '../src/errors.js';
import { appPublishedAt, MAX_ATTEMPTS, refreshPartnerPlanUpdate } from '../src/partner-plan-update.js';
import { createUserScopedRtdb } from '../src/user-scoped-rtdb.js';
import { isPlanUpdateCurrent, validatePartnerPlanUpdate } from '../shared/partner-plan-update-model.js';
import { addCalendarDays, localPlanDate } from '../shared/plan-tomorrow-model.js';
import { NOW_MS, OWNER, harness, signedRequest } from './support.js';

const ZONE = 'Asia/Manila';
const TODAY = localPlanDate(NOW_MS, ZONE);
const TOMORROW = addCalendarDays(TODAY, 1);
const ME = { firebaseUid: OWNER.ownerFirebaseUid, roomId: `uid_${OWNER.ownerFirebaseUid}` };
const APP_AT = NOW_MS - 4 * 86_400_000; // the owner report: the app last published four days ago
const FACT = { schemaVersion: 1, id: 'fact-1', activatedAtMs: NOW_MS - 10 * 86_400_000, timezone: ZONE,
  activationDate: localPlanDate(NOW_MS - 10 * 86_400_000, ZONE), deviceId: 'phone' };

/** Exactly the shape publishSharedAccountability() `.set()`s (summary + partnerView), as RTDB stores it. */
function appPublish({ updatedAt = APP_AT, dateKey = addCalendarDays(TODAY, -4), dailyTasks, priorities = [] } = {}) {
  const today = { dateKey, priorities, soFar: { deepMin: 25, wasteMin: 0 }, timeline: [{ kind: 'actual', tsEnd: updatedAt, activity: 'Work' }] };
  if (dailyTasks) { today.dailyTasksShared = true; if (dailyTasks.length) today.dailyTasks = dailyTasks; }
  return { schemaVersion: 1, publisher: { timezone: ZONE, dateKey, updatedAt, displayName: 'Alyssa' },
    today: { dateKey, priorities: priorities.map(p => ({ title: p.title, status: 'planned' })) }, tomorrow: { dateKey: addCalendarDays(dateKey, 1), prepStatus: 'not-prepared' },
    partnerView: { today, tomorrow: { dateKey: addCalendarDays(dateKey, 1) } } };
}

const legacyItems = [
  { id: 'p1', task: 'Pick up groceries', when: '17:00', done: false },
  { id: 'p2', task: 'Finish the presentation', done: true },
  { id: 'p3', task: 'Book the vet', done: false },
  { id: 'p4', task: 'Pay rent', done: false },
  { id: 't1', task: 'Read a chapter', kind: 'task', done: false },
  { id: 'gone', task: 'Deleted one', done: false, deleted: true },
];

/** The caller's room + own `/shared` + own partner link, with RTDB ETag semantics on `/shared`. */
function partnerDomain({ room = {}, shared = appPublish(), partner = 'partnerUid9', hooks = {}, sharing = true } = {}) {
  const state = { room: { settings: { timezone: ZONE, partnerShareDailyTasks: sharing }, plans: { [TODAY]: { items: legacyItems } }, ...room },
    shared: structuredClone(shared), version: 1, writes: 0, sharedReads: 0 };
  const own = identity => assert.deepEqual([identity.firebaseUid, identity.roomId], [ME.firebaseUid, ME.roomId], 'every call is the bound caller, never a request parameter');
  const etag = () => (state.shared === null ? 'null_etag' : `s${state.version}`);
  return Object.assign(state, {
    async readRoomCollection(identity, collection) { own(identity); return structuredClone(state.room[collection] ?? null); },
    async readOwnPartnerLink(identity) { own(identity); return partner; },
    async readOwnSharedWithEtag(identity) {
      own(identity); state.sharedReads++;
      const read = { value: structuredClone(state.shared), etag: etag() };
      if (hooks.afterSharedRead) await hooks.afterSharedRead(state.sharedReads);
      return read;
    },
    async putOwnSharedIfMatch(identity, next, tag) {
      own(identity);
      if (tag !== etag()) return 'changed';
      state.shared = JSON.parse(JSON.stringify(next)); state.version++; state.writes++;
      return 'written';
    },
    /** The open app's `.set()`: replaces the whole node (and so removes any planUpdate). */
    appSet(payload) { state.shared = structuredClone(payload); state.version++; },
  });
}

test('MCP plan → planUpdate with the full current-day list (sharing on), bound to the app publish it follows', async () => {
  const domain = partnerDomain();
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'written');
  const update = validatePartnerPlanUpdate(domain.shared.planUpdate);
  assert.deepEqual(update, { schemaVersion: 1, timezone: ZONE, dateKey: TODAY, updatedAt: NOW_MS, basedOn: APP_AT, dailyTasksShared: true,
    tasks: [{ id: 'p1', title: 'Pick up groceries', done: false, when: '17:00' }, { id: 'p2', title: 'Finish the presentation', done: true },
      { id: 'p3', title: 'Book the vet', done: false }, { id: 'p4', title: 'Pay rent', done: false }, { id: 't1', title: 'Read a chapter', done: false }] },
  'record order, tombstones excluded, plan facts only');
  assert.deepEqual(Object.keys(domain.shared.planUpdate).sort(), ['basedOn', 'dailyTasksShared', 'dateKey', 'schemaVersion', 'tasks', 'timezone', 'updatedAt']);
  const { planUpdate, ...rest } = domain.shared;
  assert.deepEqual(rest, appPublish(), 'every app-published key is written back exactly as read');
  assert.ok(isPlanUpdateCurrent(update, { summaryUpdatedAt: APP_AT, nowMs: NOW_MS }));
  assert.ok(!JSON.stringify(planUpdate).match(/soFar|timeline|deepMin|statusLabel|In progress|Logged|tomorrow/), 'never time, progress or tomorrow');
});

test('sharing off → top priorities only, through the 3-item belt; secondary tasks never leave the account', async () => {
  const domain = partnerDomain({ sharing: false });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'written');
  assert.equal(domain.shared.planUpdate.dailyTasksShared, false);
  assert.deepEqual(domain.shared.planUpdate.tasks.map(t => t.title), ['Pick up groceries', 'Finish the presentation', 'Book the vet']);
  assert.ok(!JSON.stringify(domain.shared).includes('Read a chapter') && !JSON.stringify(domain.shared).includes('Pay rent'));
  // A missing consent setting is "off", exactly like the client (settings.partnerShareDailyTasks === true).
  const unset = partnerDomain({ room: { settings: { timezone: ZONE } } });
  await refreshPartnerPlanUpdate(ME, { domain: unset, now: () => NOW_MS });
  assert.equal(unset.shared.planUpdate.dailyTasksShared, false);
});

test('no linked partner → nothing is written (data minimization, as on the client)', async () => {
  for (const partner of [null, '', 42]) {
    const domain = partnerDomain({ partner });
    assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'not-linked');
    assert.equal(domain.writes, 0);
    assert.equal(domain.sharedReads, 0);
  }
});

test('a live app already showing this plan → nothing written, so its richer labels are never shadowed', async () => {
  const dailyTasks = legacyItems.filter(i => !i.deleted).map(i => ({ id: i.id, title: i.task, done: i.done === true,
    ...(i.when ? { when: i.when } : {}), statusLabel: i.done ? 'Done' : 'In progress' }));
  const domain = partnerDomain({ shared: appPublish({ updatedAt: NOW_MS - 60_000, dateKey: TODAY, dailyTasks }) });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'unchanged');
  assert.equal(domain.writes, 0);
  // Priorities-only publisher: the same rule over the summary priorities.
  const priorities = legacyItems.slice(0, 3).map(i => ({ title: i.task, done: i.done === true, plannedTime: i.when, statusLabel: 'Logged' }));
  const quiet = partnerDomain({ sharing: false, shared: appPublish({ updatedAt: NOW_MS - 60_000, dateKey: TODAY, priorities }) });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: quiet, now: () => NOW_MS }), 'unchanged');
  // An identical planUpdate already bound to the same publish is not rewritten either.
  const twice = partnerDomain();
  await refreshPartnerPlanUpdate(ME, { domain: twice, now: () => NOW_MS });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: twice, now: () => NOW_MS + 5000 }), 'unchanged');
  assert.equal(twice.writes, 1);
});

test('concurrent app publish: never overwritten; the retry binds to the newer publish and reads the plan after it', async () => {
  const newer = appPublish({ updatedAt: NOW_MS - 1000, dateKey: TODAY, dailyTasks: [{ id: 'p1', title: 'Pick up groceries', done: false, statusLabel: 'In progress' }] });
  const domain = partnerDomain({ hooks: { afterSharedRead: n => { if (n === 1) domain.appSet(newer); } } });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'written');
  assert.equal(domain.sharedReads, 2, 'a 412 restarts from the /shared read');
  const { planUpdate, ...rest } = domain.shared;
  assert.deepEqual(rest, newer, 'the newer app publish survives byte for byte');
  assert.equal(planUpdate.basedOn, newer.publisher.updatedAt);
  // A publish landing on every attempt: the refresh gives up instead of writing over it.
  const busy = partnerDomain({ hooks: { afterSharedRead: n => busy.appSet(appPublish({ updatedAt: APP_AT + n })) } });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: busy, now: () => NOW_MS }), 'contended');
  assert.equal(busy.writes, 0);
  assert.equal(busy.sharedReads, MAX_ATTEMPTS);
  assert.equal(busy.shared.planUpdate, undefined);
});

test('the app\'s next full publish supersedes planUpdate (its .set() replaces /shared)', async () => {
  const domain = partnerDomain();
  await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS });
  assert.ok(domain.shared.planUpdate);
  domain.appSet(appPublish({ updatedAt: NOW_MS + 60_000, dateKey: TODAY, dailyTasks: [] }));
  assert.equal(domain.shared.planUpdate, undefined);
});

test('never published → a node holding only planUpdate (basedOn 0), which any app publish replaces', async () => {
  const domain = partnerDomain({ shared: null });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'written');
  assert.deepEqual(Object.keys(domain.shared), ['planUpdate']);
  assert.equal(domain.shared.planUpdate.basedOn, 0);
  assert.equal(appPublishedAt(null), 0);
  assert.equal(appPublishedAt({ schemaVersion: 1, publisher: { timezone: ZONE, dateKey: TODAY, updatedAt: 5 } }), 0, 'no today block: the viewer rejects that summary too');
});

test('the dateKey is the app\'s own: the calendar date in the account timezone (operational/legacy/calendar alike)', async () => {
  // Late evening in Manila is already the next UTC day boundary-wise; the key follows settings.timezone.
  const late = Date.parse(`${TODAY}T15:30:00Z`); // 23:30 in Manila
  const domain = partnerDomain();
  await refreshPartnerPlanUpdate(ME, { domain, now: () => late });
  assert.equal(domain.shared.planUpdate.dateKey, localPlanDate(late, ZONE));
  assert.equal(domain.shared.planUpdate.timezone, ZONE);
});

test('a malformed or unsupported account is never guessed: no timezone or no domain support writes nothing', async () => {
  const noZone = partnerDomain({ room: { settings: {} } });
  await assert.rejects(refreshPartnerPlanUpdate(ME, { domain: noZone, now: () => NOW_MS }), error => error instanceof ApiError);
  assert.equal(noZone.writes, 0);
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: { readRoomCollection: async () => null }, now: () => NOW_MS }), 'unsupported');
});

// ── user-scoped transport: the caller's own top-level nodes only ──
function recordingFetch(responses = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: new URL(url), method: init.method || 'GET', headers: init.headers || {}, body: init.body });
    const status = responses[init.method || 'GET'] ?? 200;
    return new Response(status === 200 ? 'null' : '', { status, headers: { ETag: 'e1' } });
  };
  return { calls, fetch };
}

test('transport: /shared and /partnerUid are pinned to uid_<bound uid>, owner token, conditional PUT only', async () => {
  const { calls, fetch } = recordingFetch();
  const tokens = [];
  const rtdb = createUserScopedRtdb({ databaseUrl: 'https://db.example', fetch, idTokens: { async getIdToken(...args) { tokens.push(args); return 'owner-token'; } } });
  await rtdb.readOwnPartnerLink(ME);
  await rtdb.readOwnSharedWithEtag(ME);
  assert.equal(await rtdb.putOwnSharedIfMatch(ME, { planUpdate: { schemaVersion: 1 } }, 'e1'), 'written');
  assert.deepEqual(calls.map(c => `${c.method} ${c.url.pathname}`), [
    `GET /uid_${ME.firebaseUid}/partnerUid.json`, `GET /uid_${ME.firebaseUid}/shared.json`, `PUT /uid_${ME.firebaseUid}/shared.json`]);
  assert.ok(calls.every(c => c.url.searchParams.get('auth') === 'owner-token'));
  assert.equal(calls[2].headers['if-match'], 'e1');
  assert.deepEqual(tokens, [[ME.firebaseUid], [ME.firebaseUid], [ME.firebaseUid]], 'the ordinary owner token: no action claim (the rules refuse one here)');
  for (const bad of [{ firebaseUid: 'victim', roomId: `uid_${ME.firebaseUid}` }, { firebaseUid: ME.firebaseUid, roomId: 'uid_victim' }, { firebaseUid: '../x', roomId: 'uid_../x' }]) {
    await assert.rejects(rtdb.readOwnSharedWithEtag(bad), { name: 'AuthorityBoundaryViolation' });
    await assert.rejects(rtdb.putOwnSharedIfMatch(bad, { planUpdate: {} }, 'e1'), { name: 'AuthorityBoundaryViolation' });
  }
  for (const [node, tag] of [[{ planUpdate: {} }, ''], [{ planUpdate: {} }, undefined], [{}, 'e1'], [null, 'e1'], [[], 'e1']]) {
    await assert.rejects(rtdb.putOwnSharedIfMatch(ME, node, tag), { name: 'AuthorityBoundaryViolation' }, 'never a blind or planUpdate-less write');
  }
  const conflict = recordingFetch({ PUT: 412 });
  const raced = createUserScopedRtdb({ databaseUrl: 'https://db.example', fetch: conflict.fetch, idTokens: { getIdToken: async () => 't' } });
  assert.equal(await raced.putOwnSharedIfMatch(ME, { planUpdate: {} }, 'e1'), 'changed');
  const refused = createUserScopedRtdb({ databaseUrl: 'https://db.example', fetch: recordingFetch({ PUT: 401 }).fetch, idTokens: { getIdToken: async () => 't' } });
  await assert.rejects(refused.putOwnSharedIfMatch(ME, { planUpdate: {} }, 'e1'), error => error.code === 'FORBIDDEN');
});

// ── the Action API hook ──
const ACTION = 'act1_550e8400-e29b-41d4-a716-446655440000';
function createRequest(target) {
  const id = randomUUID();
  return signedRequest({ path: COMMAND_PATH, requestId: id, signed: { path: COMMAND_PATH, scopes: ['chronasense:plan.write'] },
    envelope: { contractVersion: 1, requestId: id, actionId: ACTION, kind: 'plan_create', expectedRevision: null,
      parameters: { target: { store: 'calendar', id: `cal1:${target}` }, title: 'Groceries' },
      actionProvenance: { version: 1, sourceKind: 'chatgpt_plugin', actionId: ACTION, actorRef: actionActorRef(OWNER.ownerSubject),
        capturedAt: new Date(NOW_MS).toISOString() } } });
}
/** A calendar-activated room serving plan_create and the partner nodes from one state. */
function calendarDomain(overrides = {}) {
  const domain = partnerDomain({ room: { calendarPlanAuthority: { [FACT.id]: FACT }, plans: {}, calendarPlans: {}, calendarPlanFences: {} }, ...overrides });
  const room = domain.room;
  return Object.assign(domain, {
    async readPlanItem(_identity, planId, itemId) { return structuredClone(room.calendarPlanFences[planId]?.[itemId] ?? null); },
    async readCalendarPlanWithEtag(_identity, planId) { return { value: structuredClone(room.calendarPlans[planId] ?? null), etag: room.calendarPlans[planId] ? 'v2' : 'null_etag' }; },
    async putCalendarPlanIfMatch(_identity, planId, record) { room.calendarPlans[planId] = structuredClone(record); return 'written'; },
    async createPlanItemIfAbsent(_identity, planId, itemId, _actionId, record) {
      (room.calendarPlanFences[planId] ??= {})[itemId] = structuredClone(record); return 'created';
    },
  });
}

test('Action API: an APPLIED plan_create for today refreshes planUpdate; the response is the unchanged command result', async () => {
  const domain = calendarDomain();
  const h = harness({ domain });
  const response = await h.handle(createRequest(TODAY));
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.kind, 'plan_create');
  assert.ok(!JSON.stringify(response.body).includes('planUpdate'));
  assert.deepEqual(domain.shared.planUpdate.tasks, [{ id: `api1_${ACTION.slice(5)}`, title: 'Groceries', done: false }]);
  assert.deepEqual(h.logs.filter(l => l.event.startsWith('partner-plan-update')).map(l => [l.event, l.outcome]), [['partner-plan-update', 'written']]);
  assert.ok(!JSON.stringify(h.logs).includes('Groceries'), 'logs carry codes only');
});

test('Action API: a refresh failure never changes the command\'s outcome (APPLIED stays 200)', async () => {
  const domain = calendarDomain();
  domain.readOwnSharedWithEtag = async () => { throw new ApiError('RETRYABLE_TRANSPORT', 'down', { reason: 'domain-shared-read-503' }); };
  const h = harness({ domain });
  const response = await h.handle(createRequest(TOMORROW));
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.result.idempotentReplay, false);
  assert.deepEqual(h.logs.filter(l => l.event.startsWith('partner-plan-update')).map(l => [l.event, l.reason]), [['partner-plan-update-failed', 'domain-shared-read-503']]);
  // A refused (not APPLIED) command never refreshes.
  const quiet = calendarDomain();
  const refusedRun = harness({ domain: quiet });
  const past = await refusedRun.handle(createRequest(addCalendarDays(TODAY, -3)));
  assert.notEqual(past.status, 200);
  assert.equal(quiet.sharedReads, 0);
  // Reads never refresh.
  assert.ok(!refusedRun.logs.some(l => l.event === 'partner-plan-update'));
});
