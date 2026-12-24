// TASK-067: after an APPLIED plan command the Action API refreshes the caller's own partner-visible plan
// (`uid_<uid>/shared/planUpdate`). Plan facts only, within the publisher's sharing consent; bound to the app publish it
// was computed after; never over a concurrent app publish; never another account's node; never decides the command.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMMAND_PATH } from '../src/action-api.js';
import { actionActorRef } from '../src/envelope.js';
import { ApiError } from '../src/errors.js';
import { appPublishedAt, MAX_ATTEMPTS, refreshPartnerPlanUpdate, refreshPartnerPlanUpdateWithin } from '../src/partner-plan-update.js';
import { createUserScopedRtdb, withRequestTokenScope } from '../src/user-scoped-rtdb.js';
import { isPlanUpdateCurrent, validatePartnerPlanUpdate } from '../shared/partner-plan-update-model.js';
import { addCalendarDays, localPlanDate } from '../shared/plan-tomorrow-model.js';
import { legacyBoundaryRevision, operationalDayContaining, operationalDayId } from '../shared/personal-day-boundary-model.js';
import { encodeRevisionForWire } from '../shared/personal-day-boundary-wire.js';
import { physicalTargetKey } from '../shared/plan-item-origin.js';
import { createActionApiHandler } from '../src/action-api.js';
import { createNonceStore } from '../src/nonce-store.js';
import { createReceiptStore } from '../src/receipts.js';
import { KEYS, NOW_MS, OWNER, fakeInfra, harness, signedRequest } from './support.js';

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
  const state = { room: { settings: { timezone: ZONE, partnerShareDailyTasks: sharing }, plans: { [TODAY]: { items: structuredClone(legacyItems) } }, ...room },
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
    /** The transport's removal: the node as read minus planUpdate, conditional on the same ETag. */
    async removeOwnPlanUpdateIfMatch(identity, read, tag) {
      own(identity);
      assert.ok(Object.hasOwn(read, 'planUpdate'), 'only a node holding a planUpdate is ever cleared');
      if (tag !== etag()) return 'changed';
      const { planUpdate: _gone, ...rest } = structuredClone(read);
      state.shared = Object.keys(rest).length ? rest : null; state.version++; state.writes++; state.clears = (state.clears || 0) + 1;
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

test('sharing off → NO planUpdate (rework decision): no write, no plan read, and an earlier planUpdate is removed', async () => {
  const domain = partnerDomain({ sharing: false });
  const reads = [];
  const read = domain.readRoomCollection;
  domain.readRoomCollection = async (identity, name) => { reads.push(name); return read(identity, name); };
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'not-shared');
  assert.equal(domain.writes, 0);
  assert.deepEqual(reads, ['settings'], 'a priorities-only publisher costs no plan read');
  assert.ok(!JSON.stringify(domain.shared).includes('Read a chapter') && !JSON.stringify(domain.shared).includes('p1'));
  // A missing consent setting is "off", exactly like the client (settings.partnerShareDailyTasks === true).
  const unset = partnerDomain({ room: { settings: { timezone: ZONE } } });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: unset, now: () => NOW_MS }), 'not-shared');
  assert.equal(unset.shared.planUpdate, undefined);
  // Sharing turned off after a planUpdate was written: the next refresh removes it, keeping every app key.
  const turnedOff = partnerDomain();
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: turnedOff, now: () => NOW_MS }), 'written');
  turnedOff.room.settings.partnerShareDailyTasks = false;
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: turnedOff, now: () => NOW_MS + 1000 }), 'cleared');
  assert.deepEqual(turnedOff.shared, appPublish(), 'the node is exactly the app publish again');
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
  // MF-2: the open app publishes the same plan in ITS order (fenced items folded in by id): still already shown.
  const reordered = partnerDomain({ shared: appPublish({ updatedAt: NOW_MS - 60_000, dateKey: TODAY, dailyTasks: [...dailyTasks].reverse() }) });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: reordered, now: () => NOW_MS }), 'unchanged');
  assert.equal(reordered.writes, 0);
  // An identical planUpdate already bound to the same publish is not rewritten either.
  const twice = partnerDomain();
  await refreshPartnerPlanUpdate(ME, { domain: twice, now: () => NOW_MS });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: twice, now: () => NOW_MS + 5000 }), 'unchanged');
  assert.equal(twice.writes, 1);
});

/** MF-1 sequences over a CURRENT app publish of today's list: change via MCP (planUpdate written), then change back to
 *  exactly what the app published. The stale planUpdate must go, or the partner sees "Done"/a deleted task. */
for (const order of ['record', 'app-id-order']) {
  test(`MF-1: done → undone removes the stale planUpdate (app list in ${order})`, async () => {
    const base = legacyItems.filter(i => !i.deleted).map(i => ({ id: i.id, title: i.task, done: i.done === true, ...(i.when ? { when: i.when } : {}) }));
    const published = order === 'record' ? base : [...base].sort((a, b) => (a.id < b.id ? -1 : 1));
    const domain = partnerDomain({ shared: appPublish({ updatedAt: NOW_MS - 3600_000, dateKey: TODAY, dailyTasks: published }) });
    const vet = domain.room.plans[TODAY].items.find(i => i.id === 'p3');
    vet.done = true;
    assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'written');
    assert.equal(domain.shared.planUpdate.tasks.find(t => t.id === 'p3').done, true);
    vet.done = false;
    assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS + 1000 }), 'cleared');
    assert.equal(domain.shared.planUpdate, undefined, 'no false "Done" stays on the partner card');
    assert.deepEqual(domain.shared, appPublish({ updatedAt: NOW_MS - 3600_000, dateKey: TODAY, dailyTasks: published }));
    assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS + 2000 }), 'unchanged', 'then quiet');
  });

  test(`MF-1: add → delete removes the stale planUpdate (app list in ${order})`, async () => {
    const base = legacyItems.filter(i => !i.deleted).map(i => ({ id: i.id, title: i.task, done: i.done === true, ...(i.when ? { when: i.when } : {}) }));
    const published = order === 'record' ? base : [...base].sort((a, b) => (a.id < b.id ? -1 : 1));
    const domain = partnerDomain({ shared: appPublish({ updatedAt: NOW_MS - 3600_000, dateKey: TODAY, dailyTasks: published }) });
    domain.room.plans[TODAY].items.push({ id: 'x1', task: 'Surprise party plan', kind: 'task', done: false });
    assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'written');
    assert.ok(JSON.stringify(domain.shared.planUpdate).includes('Surprise party plan'));
    domain.room.plans[TODAY].items.at(-1).deleted = true;
    assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS + 1000 }), 'cleared');
    assert.ok(!JSON.stringify(domain.shared).includes('Surprise party plan'), 'a deleted task never stays visible to the partner');
  });
}

test('MF-1, priorities-only publisher: an earlier planUpdate is removed whatever the plan does', async () => {
  // E.g. written while sharing was on, or by the first build's priorities mode (a validated reader ignores that one).
  const legacyPriorities = { schemaVersion: 1, timezone: ZONE, dateKey: TODAY, updatedAt: NOW_MS - 1000, basedOn: APP_AT, dailyTasksShared: false,
    tasks: [{ id: 'p1', title: 'Pick up groceries', done: true }] };
  const domain = partnerDomain({ sharing: false, shared: { ...appPublish(), planUpdate: legacyPriorities } });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'cleared');
  assert.deepEqual(domain.shared, appPublish());
  // A node that held ONLY a planUpdate (never published by the app) becomes absent.
  const lone = partnerDomain({ sharing: false, shared: { planUpdate: legacyPriorities } });
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: lone, now: () => NOW_MS }), 'cleared');
  assert.equal(lone.shared, null);
});

test('a removal racing an app publish is never written over it: 412 → re-read → the new publish already lacks planUpdate', async () => {
  const published = legacyItems.filter(i => !i.deleted).map(i => ({ id: i.id, title: i.task, done: i.done === true, ...(i.when ? { when: i.when } : {}) }));
  const domain = partnerDomain({ shared: { ...appPublish({ updatedAt: NOW_MS - 3600_000, dateKey: TODAY, dailyTasks: published }),
    planUpdate: { schemaVersion: 1, timezone: ZONE, dateKey: TODAY, updatedAt: NOW_MS - 10, basedOn: NOW_MS - 3600_000, dailyTasksShared: true, tasks: [] } } });
  const newer = appPublish({ updatedAt: NOW_MS - 5, dateKey: TODAY, dailyTasks: published });
  domain.removeOwnPlanUpdateIfMatch = (orig => async (...args) => { if (!domain.raced) { domain.raced = true; domain.appSet(newer); } return orig(...args); })(domain.removeOwnPlanUpdateIfMatch);
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain, now: () => NOW_MS }), 'unchanged');
  assert.deepEqual(domain.shared, newer, 'the newer app publish survives byte for byte');
  assert.equal(domain.writes, 0);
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
  const noZone = partnerDomain({ room: { settings: { partnerShareDailyTasks: true } } });
  await assert.rejects(refreshPartnerPlanUpdate(ME, { domain: noZone, now: () => NOW_MS }), error => error instanceof ApiError);
  assert.equal(noZone.writes, 0);
  assert.equal(await refreshPartnerPlanUpdate(ME, { domain: { readRoomCollection: async () => null }, now: () => NOW_MS }), 'unsupported');
});

// ── TASK-105: an AI plan command on a still-empty new day keeps the previous day's list, from the same plan reads ──
const EARLY = Date.parse(`${TODAY}T02:00:00+08:00`), NOON = Date.parse(`${TODAY}T12:00:00+08:00`);
const YESTERDAY = addCalendarDays(TODAY, -1);
const lastNight = [{ id: 'y1', task: 'Buy groceries', when: '17:00', done: false }, { id: 'y2', task: 'Book the vet', done: true },
  { id: 'y3', task: 'Deleted one', done: false, deleted: true }];
const LAST_NIGHT_ROWS = [{ id: 'y1', title: 'Buy groceries', done: false, when: '17:00' }, { id: 'y2', title: 'Book the vet', done: true }];
/** Her app published yesterday evening; after midnight the new day is empty. */
const emptyNight = ({ room = {}, ...rest } = {}) => partnerDomain({ room: { plans: { [YESTERDAY]: { items: structuredClone(lastNight) } }, ...room },
  shared: appPublish({ updatedAt: EARLY - 6 * 3600_000, dateKey: YESTERDAY, dailyTasks: LAST_NIGHT_ROWS }), ...rest });
const refreshAt = (domain, now) => refreshPartnerPlanUpdate(ME, { domain, now: () => now });

test('TASK-105: before noon an empty new day carries the previous list (fields as today, tombstones out); ticking one off by AI shows it Done', async () => {
  const domain = emptyNight();
  assert.equal(await refreshAt(domain, EARLY), 'written');
  assert.deepEqual(domain.shared.planUpdate, { schemaVersion: 1, timezone: ZONE, dateKey: TODAY, updatedAt: EARLY, basedOn: EARLY - 6 * 3600_000,
    dailyTasksShared: true, previousDay: { dateKey: YESTERDAY, tasks: LAST_NIGHT_ROWS } });
  assert.equal(await refreshAt(domain, EARLY + 1000), 'unchanged', 'no second write for the same plan');
  domain.room.plans[YESTERDAY].items[0].done = true;
  assert.equal(await refreshAt(domain, EARLY + 2000), 'written');
  assert.deepEqual(domain.shared.planUpdate.previousDay.tasks.map(t => t.done), [true, true]);
  assert.equal(domain.writes, 2);
});

test('TASK-105: the first new-day task drops the previous list; empty again before noon brings it back; from noon it is not sent', async () => {
  const domain = emptyNight();
  domain.room.plans[TODAY] = { items: [{ id: 'n1', task: 'New task', done: false }] };
  assert.equal(await refreshAt(domain, EARLY), 'written');
  assert.deepEqual([domain.shared.planUpdate.tasks.map(t => t.id), domain.shared.planUpdate.previousDay], [['n1'], undefined]);
  domain.room.plans[TODAY].items[0].deleted = true;
  assert.equal(await refreshAt(domain, NOON - 1000), 'written');
  assert.deepEqual([domain.shared.planUpdate.tasks, domain.shared.planUpdate.previousDay.tasks], [undefined, LAST_NIGHT_ROWS]);
  assert.equal(await refreshAt(domain, NOON), 'written');
  assert.ok(!('previousDay' in domain.shared.planUpdate), 'the next command from noon on removes it');
});

test('TASK-105: over the app\'s own empty new day: the same previous list writes nothing, a changed one does, an older app gets one', async () => {
  const app = previousDay => { const node = appPublish({ updatedAt: EARLY - 1000, dateKey: TODAY, dailyTasks: [] }); if (previousDay) node.partnerView.previousDay = previousDay; return node; };
  const same = emptyNight({ shared: app({ dateKey: YESTERDAY, tasks: LAST_NIGHT_ROWS }) });
  assert.equal(await refreshAt(same, EARLY), 'unchanged');
  assert.equal(await refreshAt(same, NOON + 1000), 'unchanged', 'a leftover from the morning is harmless and costs no write');
  same.room.plans[YESTERDAY].items[0].done = true;
  assert.equal(await refreshAt(same, EARLY + 1000), 'written', 'yesterday\'s task ticked off by AI');
  same.room.plans[YESTERDAY].items[0].done = false;
  assert.equal(await refreshAt(same, EARLY + 2000), 'cleared', 'back to what the app shows');
  assert.equal(same.writes, 2);
  const older = emptyNight({ shared: app() });
  assert.equal(await refreshAt(older, EARLY), 'written');
  assert.deepEqual(older.shared.planUpdate.previousDay.tasks, LAST_NIGHT_ROWS);
  const { planUpdate: _update, ...kept } = older.shared;
  assert.deepEqual(kept, app(), 'the app\'s keys are written back as read');
});

test('TASK-105: sharing off sends no previous list, and turning it off removes one already sent', async () => {
  const off = emptyNight({ sharing: false });
  assert.equal(await refreshAt(off, EARLY), 'not-shared');
  assert.equal(off.writes, 0);
  const turnedOff = emptyNight();
  await refreshAt(turnedOff, EARLY);
  turnedOff.room.settings.partnerShareDailyTasks = false;
  assert.equal(await refreshAt(turnedOff, EARLY + 1000), 'cleared');
  assert.equal(turnedOff.shared.planUpdate, undefined);
});

test('TASK-105: the previous list costs no extra read, and one that cannot be read never holds back today', async () => {
  const domain = emptyNight();
  const reads = [];
  const read = domain.readRoomCollection;
  domain.readRoomCollection = async (identity, name) => { reads.push(name); return read(identity, name); };
  await refreshAt(domain, EARLY);
  assert.equal(reads.length, new Set(reads).size, 'each collection is still read once');
  assert.equal(reads.length, 9);
  // Yesterday's calendar record names an unusable timezone: only that day's read fails.
  const broken = emptyNight({ room: { plans: {}, calendarPlanAuthority: { [FACT.id]: FACT },
    calendarPlans: { [`cal1:${YESTERDAY}`]: { createdAt: 1, updatedAt: 1, timezone: 'Mars/Base', items: [{ id: 'y1', task: 'X', done: false }] } } } });
  assert.equal(await refreshAt(broken, EARLY), 'written');
  assert.deepEqual([broken.shared.planUpdate.dateKey, broken.shared.planUpdate.tasks, broken.shared.planUpdate.previousDay], [TODAY, undefined, undefined]);
});

test('TASK-105: a moved item is listed only where it is now, on a calendar-plan account', async () => {
  const item = (id, extra = {}) => ({ id, task: `Task ${id}`, done: false, kind: 'task', ...extra });
  const days = { from: `cal1:${YESTERDAY}`, to: `cal1:${TOMORROW}` };
  const relocationRevision = { schemaVersion: 1, sequence: 1, fromDayId: days.from, toDayId: days.to, updatedBy: 'phone' };
  const domain = emptyNight({ room: { plans: {}, calendarPlanAuthority: { [FACT.id]: FACT }, calendarPlans: {
    [days.from]: { createdAt: 1, updatedAt: 1, timezone: ZONE, items: [item('stay'), item('moved', { deleted: true, movedToDayId: days.to, relocationRevision })] },
    [days.to]: { createdAt: 1, updatedAt: 1, timezone: ZONE, items: [item('moved', { carriedFromDayId: days.from, relocationRevision })] } } } });
  assert.equal(await refreshAt(domain, EARLY), 'written');
  assert.deepEqual(domain.shared.planUpdate.previousDay.tasks.map(t => t.id), ['stay']);
});

test('TASK-105: a personal-day boundary: last night\'s plan is the day that contains yesterday\'s noon, unless it is still running', async () => {
  const boundary = time => {
    const effectiveFromInstant = Date.parse(`${addCalendarDays(TODAY, -9)}T${time}:00+08:00`);
    return { history: [legacyBoundaryRevision(ZONE), { id: 'rev-1', boundaryTime: time, timezone: ZONE, effectiveFromInstant }] };
  };
  for (const [time, startDate, hour, kept] of [
    ['05:00', YESTERDAY, '06:00', true], // her day began at 05:00: the one before it is last night's
    ['05:00', YESTERDAY, '02:00', false], // at 02:00 that day is still running and empty: nothing older is shown in its place
    ['18:00', addCalendarDays(YESTERDAY, -1), '02:00', true], // the day until 18:00 yesterday was yesterday's plan
  ]) {
    const { history } = boundary(time);
    const id = operationalDayId(operationalDayContaining(Date.parse(`${YESTERDAY}T12:00:00+08:00`), history));
    assert.ok(id.includes(startDate), `${id} starts on ${startDate}`);
    const operationalPlans = kept ? { [physicalTargetKey('operational', id)]: { id, updatedAt: 1, items: [{ id: 'op1', task: 'Night plan', done: false }] } } : {};
    const domain = emptyNight({ room: { plans: {}, dayBoundaryRevisions: Object.fromEntries(history.map(r => [r.id, encodeRevisionForWire(r)])), operationalPlans } });
    assert.equal(await refreshAt(domain, Date.parse(`${TODAY}T${hour}:00+08:00`)), 'written', `${time} at ${hour}`);
    assert.deepEqual(domain.shared.planUpdate.previousDay, kept ? { dateKey: YESTERDAY, tasks: [{ id: 'op1', title: 'Night plan', done: false }] }
      : { dateKey: YESTERDAY }, `${time} at ${hour}`);
  }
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

// ── TASK-067 rework: removal transport, one owner token per request, one deadline ──
test('transport: removing planUpdate is one conditional PUT of the node as read minus planUpdate (null when nothing else)', async () => {
  const { calls, fetch } = recordingFetch();
  const rtdb = createUserScopedRtdb({ databaseUrl: 'https://db.example', fetch, idTokens: { getIdToken: async () => 'owner-token' } });
  const read = { schemaVersion: 1, publisher: { updatedAt: 5 }, planUpdate: { schemaVersion: 1 } };
  assert.equal(await rtdb.removeOwnPlanUpdateIfMatch(ME, read, 'e1'), 'written');
  assert.equal(await rtdb.removeOwnPlanUpdateIfMatch(ME, { planUpdate: { schemaVersion: 1 } }, 'e2'), 'written');
  assert.deepEqual(calls.map(c => [c.method, c.url.pathname, c.headers['if-match'], c.body]), [
    ['PUT', `/uid_${ME.firebaseUid}/shared.json`, 'e1', JSON.stringify({ schemaVersion: 1, publisher: { updatedAt: 5 } })],
    ['PUT', `/uid_${ME.firebaseUid}/shared.json`, 'e2', 'null']]);
  assert.ok(read.planUpdate, 'the caller\'s node object is not mutated');
  for (const [node, tag] of [[read, ''], [read, undefined], [{ publisher: {} }, 'e1'], [null, 'e1'], [[], 'e1']]) {
    await assert.rejects(rtdb.removeOwnPlanUpdateIfMatch(ME, node, tag), { name: 'AuthorityBoundaryViolation' }, 'never a blind or no-op write');
  }
  await assert.rejects(rtdb.removeOwnPlanUpdateIfMatch({ firebaseUid: 'victim', roomId: `uid_${ME.firebaseUid}` }, read, 'e1'), { name: 'AuthorityBoundaryViolation' });
  const raced = createUserScopedRtdb({ databaseUrl: 'https://db.example', fetch: recordingFetch({ PUT: 412 }).fetch, idTokens: { getIdToken: async () => 't' } });
  assert.equal(await raced.removeOwnPlanUpdateIfMatch(ME, read, 'e1'), 'changed');
});

test('transport: inside ONE request scope the ordinary owner token is minted once; claim tokens never cached; overrides kept', async () => {
  const { calls, fetch } = recordingFetch();
  const minted = [];
  let failNext = false;
  const idTokens = { async getIdToken(...args) {
    minted.push(args);
    if (failNext) { failNext = false; throw new ApiError('RETRYABLE_TRANSPORT', 'x', { reason: 'custom-token' }); }
    return `token-${minted.length}`;
  } };
  const rtdb = createUserScopedRtdb({ databaseUrl: 'https://db.example', fetch, idTokens });
  // A caller's decorated copy (as tests and wrappers spread the domain) keeps its override AND the request's token.
  let overridden = 0;
  const decorated = { ...rtdb, async readOwnSharedWithEtag(identity) { overridden++; return rtdb.readOwnSharedWithEtag(identity); } };
  await withRequestTokenScope(async () => {
    await Promise.all([decorated.readOwnPartnerLink(ME), decorated.readOwnSharedWithEtag(ME), decorated.readRoomCollection(ME, 'settings')]);
    await decorated.readRoomCollection(ME, 'plans');
    assert.deepEqual(minted, [[ME.firebaseUid]], 'one mint for four ordinary-owner reads, even concurrent ones');
    assert.ok(calls.every(c => c.url.searchParams.get('auth') === 'token-1'));
    // An action-claim mint goes straight to the provider every time.
    const actionId = 'act1_550e8400-e29b-41d4-a716-446655440000';
    const record = { id: `api1_${actionId.slice(5)}`, creationActionId: actionId };
    await rtdb.createPlanItemIfAbsent(ME, `cal1:${TODAY}`, record.id, actionId, record).catch(() => {});
    await rtdb.createPlanItemIfAbsent(ME, `cal1:${TODAY}`, record.id, actionId, record).catch(() => {});
    assert.deepEqual(minted.slice(1).map(args => args.length), [3, 3], 'each claim-bearing write mints its own token');
  });
  assert.equal(overridden, 1, 'the override ran');
  // Outside a scope nothing is cached (one mint per call, exactly as before), and a new scope starts empty.
  await rtdb.readOwnPartnerLink(ME); await rtdb.readOwnPartnerLink(ME);
  assert.deepEqual(minted.slice(3), [[ME.firebaseUid], [ME.firebaseUid]]);
  await withRequestTokenScope(async () => {
    failNext = true;
    await assert.rejects(rtdb.readOwnPartnerLink(ME), error => error.reason === 'custom-token');
    await rtdb.readOwnPartnerLink(ME);
    await rtdb.readOwnPartnerLink(ME);
  });
  assert.equal(minted.length, 7, 'a failed mint is not cached: retried once, then reused');
});

test('deadline: a refresh slower than its budget resolves "timeout" and never writes afterwards', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const domain = partnerDomain();
  const read = domain.readRoomCollection;
  domain.readRoomCollection = async (identity, name) => { await gate; return read(identity, name); };
  const started = Date.now();
  assert.equal(await refreshPartnerPlanUpdateWithin(ME, { domain, now: () => NOW_MS, budgetMs: 50 }), 'timeout');
  assert.ok(Date.now() - started < 1000);
  release();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(domain.writes, 0, 'past the deadline nothing is written');
  assert.equal(domain.shared.planUpdate, undefined);
  // A refresh within budget is unaffected.
  assert.equal(await refreshPartnerPlanUpdateWithin(ME, { domain: partnerDomain(), now: () => NOW_MS, budgetMs: 2000 }), 'written');
});

test('Action API: a hung refresh never holds the command — it answers at the deadline, logs "timeout", result unchanged', async () => {
  const domain = calendarDomain();
  domain.readOwnSharedWithEtag = () => new Promise(() => {}); // never answers
  const logs = [];
  const handle = createActionApiHandler({ keys: KEYS, owner: OWNER, nonces: createNonceStore({ infra: fakeInfra() }),
    receipts: createReceiptStore({ infra: fakeInfra() }), domain, now: () => NOW_MS, log: entry => logs.push(entry), refreshBudgetMs: 60 });
  const started = Date.now();
  const response = await handle(createRequest(TODAY));
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.result.idempotentReplay, false);
  assert.ok(Date.now() - started < 1500);
  assert.deepEqual(logs.filter(l => l.event.startsWith('partner-plan-update')).map(l => [l.event, l.outcome]), [['partner-plan-update', 'timeout']]);
});

test('Action API: a plan command and its refresh run inside ONE token scope; a read query does not', async () => {
  const domain = calendarDomain();
  const scopes = [];
  const scoped = createActionApiHandler({ keys: KEYS, owner: OWNER, nonces: createNonceStore({ infra: fakeInfra() }),
    receipts: createReceiptStore({ infra: fakeInfra() }), domain, now: () => NOW_MS,
    tokenScope: fn => { scopes.push('plan'); return withRequestTokenScope(fn); } });
  const response = await scoped(createRequest(TODAY));
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.deepEqual(scopes, ['plan'], 'one scope covers the command and its refresh');
  assert.equal(domain.shared.planUpdate.tasks.length, 1);
  const readId = randomUUID();
  const read = await scoped(signedRequest({ requestId: readId, envelope: { contractVersion: 1, requestId: readId, kind: 'get_plan',
    parameters: { target: { store: 'calendar', id: `cal1:${TODAY}` } } } }));
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.deepEqual(scopes, ['plan'], 'a read query runs unscoped, exactly as before');
});
