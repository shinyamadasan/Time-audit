// TASK-076 — the Execution Review Log end to end against the REAL RTDB emulator and the REAL generated rules.
//
// Every write goes through the real Action API pipeline (signed command -> identity -> scope -> nonce -> receipt ->
// Plan Authority snapshots -> ONE atomic multi-path PATCH with an `execution_review` action token -> readback) and the
// real user-scoped transport; every read through the real query path. The rules (TASK-075) are the compare-and-set.
// Mapped to the owner's acceptance tests (audit §8): save + retrieve, statuses distinguishable, verbatim reasons, repeat
// write without duplicates, correction without double counting, reschedule keeps history, overnight attribution, a 7-day
// range with missing days, the same records across sessions, unauthorized access denied, existing features unaffected,
// and measured latency for save / get / range.
//
// PENDING TASK-075: the `uid_<uid>/executionReviews` rules node is TASK-075's. Until firebase.rules.json carries it, every
// test here is SKIPPED with that reason (explicit, never silent; not yet wired into `test:rules-emulator`). To integrate
// against an unmerged rules branch, point EXECUTION_REVIEW_RULES at that branch's generated rules file.
//
// Needs Java and the cached emulator jar (rtdb-emulator-support.js); it FAILS, never skips, when either is missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { startEmulator, token } from './rtdb-emulator-support.js';
import { COMMAND_PATH, CANONICAL_PATH, createActionApiHandler } from './functions/src/action-api.js';
import { actionActorRef } from './functions/src/envelope.js';
import { createInfraRtdb } from './functions/src/infra-rtdb.js';
import { createNonceStore } from './functions/src/nonce-store.js';
import { createReceiptStore } from './functions/src/receipts.js';
import { createUserScopedRtdb } from './functions/src/user-scoped-rtdb.js';
import { KEYS, NOW_MS, signedRequest } from './functions/test/support.js';
import { addCalendarDays, localPlanDate } from './functions/shared/plan-tomorrow-model.js';
import { taskKeyFor } from './functions/shared/execution-review-model.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RULES_PATH = process.env.EXECUTION_REVIEW_RULES || path.join(HERE, 'firebase.rules.json');
const RULES = readFileSync(RULES_PATH, 'utf8');
const RULES_READY = !!JSON.parse(RULES).rules?.$userNode?.executionReviews;
const PENDING = RULES_READY ? false : 'PENDING TASK-075: firebase.rules.json has no uid_<uid>/executionReviews node yet';

const ZONE = 'Asia/Manila';
const OWNER = 'ownerUid123';
const SECOND = 'secondUid456';
const PARTNER = 'partnerViewer9';
const SUBJECT = 'access-sub-owner-1';
const SECOND_SUBJECT = 'access-sub-second-2';
const TODAY = localPlanDate(NOW_MS, ZONE);
const D = addCalendarDays(TODAY, -1);
const day = n => addCalendarDays(D, n);
const ROOM = `rooms/uid_${OWNER}`;
const ACTIVATED_AT = NOW_MS - 30 * 86_400_000;

let emulator;
test.before(async () => { if (RULES_READY) emulator = await startEmulator(); });
test.after(() => emulator?.stop());

// Exactly the claims user-scoped-rtdb.js asks Firebase Auth to mint (an ordinary owner token when no action is named).
const scopedTokens = { getIdToken: async (uid, actionId, plan) => token(uid, !actionId ? {} : !plan ? { chronasenseActionId: actionId }
  : plan.kind === 'execution_review' ? { chronasenseActionId: actionId, chronasenseActionKind: 'execution_review', chronasenseActionTarget: plan.target }
    : { chronasenseActionId: actionId, chronasenseActionKind: 'plan_create', chronasenseActionTarget: plan.target }) };

function planFor(date, items) { return { createdAt: ACTIVATED_AT, timezone: ZONE, updatedAt: 1, items }; }
const ITEMS = [
  { id: 'p1', task: 'Draft proposal', done: true, kind: 'priority' },
  { id: 'p2', task: 'Answer emails', done: false, kind: 'task' },
  { id: 'p3', task: 'Call the bank', done: false, kind: 'task' },
  { id: 'p4', task: 'Gym', done: false, kind: 'task' },
  { id: 'p5', task: 'Read', done: false, kind: 'task' },
  { id: 'p6', task: 'Groceries', done: false, kind: 'task' },
  { id: 'p7', task: 'Unreviewed item', done: false, kind: 'task' },
];

async function setup({ nowMs = NOW_MS } = {}) {
  const db = await emulator.fresh(RULES);
  for (const uid of [OWNER, SECOND]) {
    const room = `rooms/uid_${uid}`;
    await db.seed(`${room}/settings`, { timezone: ZONE });
    await db.seed(`${room}/calendarPlanAuthority/fact-1`, { schemaVersion: 1, id: 'fact-1', activatedAtMs: ACTIVATED_AT, timezone: ZONE,
      activationDate: localPlanDate(ACTIVATED_AT, ZONE), deviceId: 'phone' });
    for (let n = -8; n <= 0; n++) await db.seed(`${room}/calendarPlans/cal1:${day(n)}`, planFor(day(n), ITEMS));
  }
  await db.seed(`${ROOM}/reviews/${D}`, { win: 'Shipped', waste: 'Scrolling', tomorrow: 'Start at 8', _savedAt: NOW_MS - 1000 });
  await db.seed(`uid_${OWNER}/partnerUid`, PARTNER);
  await db.seed(`uid_${PARTNER}/partnerUid`, OWNER);
  return { db, session: () => session(db, nowMs) };
}

/** One independent backend instance (its own handler, transport and clock) over the same database. */
function session(db, nowMs) {
  const infra = createInfraRtdb({ databaseUrl: emulator.base, namespace: db.name, getAccessToken: async () => 'owner' });
  const domain = createUserScopedRtdb({ databaseUrl: emulator.base, namespace: db.name, idTokens: scopedTokens });
  const logs = [];
  const handle = createActionApiHandler({ keys: KEYS, owner: { ownerSubject: SUBJECT, ownerFirebaseUid: OWNER, secondSubject: SECOND_SUBJECT, secondFirebaseUid: SECOND },
    nonces: createNonceStore({ infra }), receipts: createReceiptStore({ infra }), domain, now: () => nowMs, log: entry => logs.push(entry) });
  return { handle, logs, nowMs };
}

const occ = (itemId, date = D) => ({ store: 'calendar', targetId: `cal1:${date}`, itemId, planDate: date });
const APPROVAL = { approvedByUser: true, approvedVia: 'conversation' };
const REASON = 'Kept answering messages — never opened the doc. “Café” ☕ 日本語';
function fullReview(overrides = {}) {
  return { facts: {
    sleep: { actualWakeAt: `${D}T07:05:00+08:00`, actualBedtimeAt: `${TODAY}T01:20:00+08:00` },
    completeness: 'complete',
    tasks: [
      { occurrence: occ('p1'), status: 'completed', actualMinutes: 80 },
      { occurrence: occ('p2'), status: 'missed', userReason: REASON, rootCauses: ['distraction'] },
      { occurrence: occ('p3'), status: 'partial', userReason: 'Half done' },
      { occurrence: occ('p4'), status: 'intentionally_deferred', disposition: { kind: 'rescheduled', note: 'Tomorrow' } },
      { occurrence: occ('p5'), status: 'canceled' },
      { occurrence: occ('p6'), status: 'unknown' },
    ],
    unplanned: [{ id: 'u1_7d0d2c4e-1b2a-4c3d-8e9f-0a1b2c3d4e5f', title: 'Fixed the sink', actualMinutes: 30 }],
    ...overrides.facts,
  }, ai: { summary: 'Distraction cost the morning.', ...overrides.ai } };
}
/** A review of only these tasks (no sleep facts, so it fits any waking day). */
const tasksOnly = (tasks, facts = {}) => fullReview({ facts: { tasks, sleep: null, unplanned: [], ...facts } });

async function command(s, { kind = 'execution_review_save', actionId = `act1_${randomUUID()}`, date = D, review = fullReview(), expectedRevision = null,
  correctionNote, subject = SUBJECT } = {}) {
  const requestId = randomUUID();
  const parameters = { date, review, approval: APPROVAL, ...(correctionNote !== undefined ? { correctionNote } : {}) };
  const response = await s.handle(signedRequest({ path: COMMAND_PATH, requestId,
    signed: { path: COMMAND_PATH, scopes: ['chronasense:review.write'], subject, timestamp: Math.floor(s.nowMs / 1000) },
    envelope: { contractVersion: 1, requestId, actionId, kind, parameters, expectedRevision,
      actionProvenance: { version: 1, sourceKind: 'chatgpt_plugin', actionId, actorRef: actionActorRef(subject), capturedAt: new Date(s.nowMs).toISOString() } } }));
  return { actionId, response };
}
async function query(s, kind, parameters, { subject = SUBJECT } = {}) {
  const requestId = randomUUID();
  return s.handle(signedRequest({ path: CANONICAL_PATH, requestId, signed: { scopes: ['chronasense:read'], subject, timestamp: Math.floor(s.nowMs / 1000) },
    envelope: { contractVersion: 1, requestId, kind, parameters } }));
}
const ok = response => { assert.equal(response.status, 200, JSON.stringify(response.body).slice(0, 800)); return response.body.result; };
const asClient = (db, method, at, auth, value) => fetch(`${emulator.base}/${at}.json?ns=${db.name}${auth ? `&auth=${auth}` : ''}`,
  { method, body: value === undefined ? undefined : JSON.stringify(value) });

test('E2E save + retrieve: one call writes head, summary, r1 and the task index in ONE update; get returns it exactly', { skip: PENDING }, async () => {
  const { db, session: open } = await setup();
  const s = open();
  const { actionId, response } = await command(s);
  const saved = ok(response);
  assert.equal(saved.revision, 1);
  const node = await db.read(`uid_${OWNER}/executionReviews`);
  assert.equal(node.days[D].revisionToken, saved.revisionToken);
  assert.equal(node.revisions[D].r1.revisionToken, saved.revisionToken);
  assert.equal(node.summaries[D].revisionToken, saved.revisionToken);
  assert.equal(Object.keys(node.taskIndex).length, 6);
  assert.equal(node.days[D].provenance.actionId, actionId);
  const read = ok(await query(s, 'get_execution_review', { date: D }));
  assert.equal(read.review.revisionToken, saved.revisionToken);
  assert.equal(read.state, 'incomplete', 'p7 is unreviewed, so the declared-complete day is incomplete');
  assert.deepEqual(read.review.coverage.unreviewedItemIds, ['p7']);
  assert.deepEqual(read.appDayReview, { state: 'present', readOnly: true, win: 'Shipped', waste: 'Scrolling', avoid: null, tomorrow: 'Start at 8',
    unloggedOk: null, focusRating: null, hasReconciliation: false, savedAt: NOW_MS - 1000 });
});

test('E2E statuses are distinguishable and reasons verbatim; unreviewed is never missed', { skip: PENDING }, async () => {
  const { session: open } = await setup();
  const s = open();
  ok((await command(s)).response);
  const read = ok(await query(s, 'get_execution_review', { date: D }));
  const status = Object.fromEntries(read.review.facts.tasks.map(task => [task.occurrence.itemId, task.status]));
  assert.deepEqual(status, { p1: 'completed', p2: 'missed', p3: 'partial', p4: 'intentionally_deferred', p5: 'canceled', p6: 'unknown' });
  assert.equal(read.review.facts.tasks.find(task => task.occurrence.itemId === 'p2').userReason, REASON, 'Unicode reason byte-for-byte');
  const range = ok(await query(s, 'get_execution_reviews', { fromDate: D, toDate: D }));
  assert.deepEqual(range.days[0].counts, { completed: 1, partial: 1, missed: 1, intentionally_deferred: 1, canceled: 1, unknown: 1, unplanned: 1, unreviewed: 1 });
});

test('E2E repeat write: same action replays, same content is unchanged, different content is CONFLICT; one revision only', { skip: PENDING }, async () => {
  const { db, session: open } = await setup();
  const s = open();
  const first = await command(s);
  const token = ok(first.response).revisionToken;
  assert.equal(ok((await command(s, { actionId: first.actionId })).response).idempotentReplay, true);
  const same = ok((await command(s)).response);
  assert.deepEqual([same.changed, same.revisionToken], [false, token]);
  const other = await command(s, { review: fullReview({ facts: { reflection: 'different' } }) });
  assert.equal(other.response.body.error.code, 'CONFLICT');
  assert.deepEqual(Object.keys(await db.read(`uid_${OWNER}/executionReviews/revisions/${D}`)), ['r1']);
});

test('E2E correction: r2 replaces the day, r1 stays, counts and the task index are never double counted; stale token refused', { skip: PENDING }, async () => {
  const { db, session: open } = await setup();
  const s = open();
  const first = ok((await command(s)).response);
  const r1 = await db.read(`uid_${OWNER}/executionReviews/revisions/${D}/r1`);
  const corrected = tasksOnly([{ occurrence: occ('p1'), status: 'completed' }, { occurrence: occ('p2'), status: 'completed' }]);
  const second = ok((await command(s, { kind: 'execution_review_correct', review: corrected, correctionNote: 'p2 was done after all', expectedRevision: first.revisionToken })).response);
  assert.deepEqual([second.revision, second.previousRevision], [2, 1]);
  assert.deepEqual(await db.read(`uid_${OWNER}/executionReviews/revisions/${D}/r1`), r1, 'r1 immutable');
  const node = await db.read(`uid_${OWNER}/executionReviews`);
  assert.equal(node.summaries[D].counts.completed, 2);
  assert.equal(node.summaries[D].counts.missed ?? 0, 0);
  assert.equal(Object.keys(node.taskIndex).length, 2, 'dropped tasks left the index');
  for (const entries of Object.values(node.taskIndex)) assert.deepEqual(Object.keys(entries), [D]);
  const stale = await command(s, { kind: 'execution_review_correct', review: fullReview(), correctionNote: 'again', expectedRevision: first.revisionToken });
  assert.equal(stale.response.body.error.code, 'STALE_REVISION');
  // A retry of the applied correction under a new action: unchanged, current token.
  const retry = ok((await command(s, { kind: 'execution_review_correct', review: corrected, correctionNote: 'p2 was done after all', expectedRevision: first.revisionToken })).response);
  assert.deepEqual([retry.changed, retry.revisionToken], [false, second.revisionToken]);
  const listed = ok(await query(s, 'get_execution_review', { date: D, includeRevisions: 'list' }));
  assert.deepEqual(listed.revisions.map(entry => entry.correctionNote), [null, 'p2 was done after all']);
});

test('E2E reschedule keeps history: a task deferred on D-2, moved to D-1 and reviewed again shows both occurrences', { skip: PENDING }, async () => {
  const { db, session: open } = await setup();
  const s = open();
  const from = day(-2);
  const to = day(-1);
  await db.seed(`${ROOM}/calendarPlans/cal1:${from}`, planFor(from, [{ id: 'mv', task: 'Write chapter', done: false, kind: 'task' }]));
  ok((await command(s, { date: from, review: tasksOnly([{ occurrence: occ('mv', from), status: 'intentionally_deferred' }]) })).response);
  // The app moves it (same id): a tombstone on the source, the item with its relocation on the destination.
  await db.seed(`${ROOM}/calendarPlans/cal1:${from}`, planFor(from, [{ id: 'mv', task: 'Write chapter', done: false, kind: 'task', deleted: true, movedToDayId: `cal1:${to}` }]));
  await db.seed(`${ROOM}/calendarPlans/cal1:${to}`, planFor(to, [...ITEMS, { id: 'mv', task: 'Write chapter (v2)', done: true, kind: 'task' }]));
  ok((await command(s, { date: to, review: tasksOnly([{ occurrence: occ('mv', to), status: 'completed' }]) })).response);
  const history = ok(await query(s, 'get_task_review_history', { itemId: 'mv' }));
  assert.equal(history.taskKey, await taskKeyFor({ itemId: 'mv' }));
  assert.deepEqual(history.entries.map(entry => [entry.date, entry.status, entry.title]), [[to, 'completed', 'Write chapter (v2)'], [from, 'intentionally_deferred', 'Write chapter']]);
  // The source day's review still reads exactly as saved.
  assert.equal(ok(await query(s, 'get_execution_review', { date: from })).review.facts.tasks[0].snapshot.planState, 'present');
});

test('E2E overnight attribution (Asia/Manila): at 02:00 on D+1 the review of D records the 01:20 bedtime as D\'s', { skip: PENDING }, async () => {
  const { session: open } = await setup({ nowMs: Date.parse(`${TODAY}T02:00:00+08:00`) });
  const s = open();
  ok((await command(s)).response);
  const read = ok(await query(s, 'get_execution_review', { date: D }));
  assert.equal(read.review.date, D);
  assert.equal(read.review.facts.sleep.actualBedtimeAt, `${TODAY}T01:20:00+08:00`);
  assert.equal(read.review.derived.actualBedtimeLocal, `${TODAY}T01:20`);
  const future = await command(s, { date: addCalendarDays(TODAY, 1), review: tasksOnly([]) });
  assert.equal(future.response.body.error.code, 'INVALID_INPUT');
});

test('E2E 7-day range with missing days: every date named, missing never failed, one bounded read', { skip: PENDING }, async () => {
  const { session: open } = await setup();
  const s = open();
  for (const n of [-6, -3, 0]) ok((await command(s, { date: day(n), review: tasksOnly([{ occurrence: occ('p1', day(n)), status: 'completed' }]) })).response);
  const range = ok(await query(s, 'get_execution_reviews', { fromDate: day(-6), toDate: D }));
  assert.deepEqual(range.days.map(entry => entry.date), [-6, -5, -4, -3, -2, -1, 0].map(day));
  assert.deepEqual(range.missingDates, [-5, -4, -2, -1].map(day));
  assert.deepEqual(range.incompleteDates, [-6, -3, 0].map(day));
  assert.ok(!JSON.stringify(range).includes('failed'));
});

test('E2E cross-session: a second, independent backend session reads the same records and recognizes the same content', { skip: PENDING }, async () => {
  const { session: open } = await setup();
  const a = open();
  const b = open();
  const saved = ok((await command(a)).response);
  assert.equal(ok(await query(b, 'get_execution_review', { date: D })).review.revisionToken, saved.revisionToken);
  assert.deepEqual(ok((await command(b)).response).revisionToken, saved.revisionToken);
});

test('E2E unauthorized: partner, other user and ordinary-token writes are denied by the rules; an unmapped subject is refused; B is isolated', { skip: PENDING }, async () => {
  const { db, session: open } = await setup();
  const s = open();
  const saved = ok((await command(s)).response);
  const base = `uid_${OWNER}/executionReviews`;
  assert.equal((await asClient(db, 'GET', base, token(OWNER))).status, 200, 'the owner reads (any owner token)');
  assert.notEqual((await asClient(db, 'GET', base, token(PARTNER))).status, 200, 'the linked partner never reads');
  assert.notEqual((await asClient(db, 'GET', `${base}/days/${D}`, token('mallory'))).status, 200, 'another user never reads');
  const head = await db.read(`${base}/days/${D}`);
  assert.notEqual((await asClient(db, 'PATCH', base, token(OWNER), { [`summaries/${D}`]: { ...head, reviewState: 'complete' } })).status, 200, 'the app\'s ordinary token never writes');
  const wrongDate = token(OWNER, { chronasenseActionId: head.provenance.actionId, chronasenseActionKind: 'execution_review', chronasenseActionTarget: day(-3) });
  assert.notEqual((await asClient(db, 'PATCH', base, wrongDate, { [`days/${D}/reviewState`]: 'complete' })).status, 200, 'a token for another date never writes');
  assert.notEqual((await asClient(db, 'DELETE', `${base}/days/${D}`, token(OWNER, { chronasenseActionId: head.provenance.actionId, chronasenseActionKind: 'execution_review', chronasenseActionTarget: D }))).status, 200, 'no delete');
  assert.equal((await db.read(`${base}/days/${D}`)).revisionToken, saved.revisionToken);
  const intruder = await query(s, 'get_execution_review', { date: D }, { subject: 'access-sub-intruder' });
  assert.equal(intruder.body.error.code, 'FORBIDDEN');
  ok((await command(s, { subject: SECOND_SUBJECT })).response);
  assert.ok(await db.read(`uid_${SECOND}/executionReviews/days/${D}`));
  assert.notEqual((await asClient(db, 'GET', base, token(SECOND))).status, 200, 'B never reads A');
});

test('E2E rules CAS: two concurrent corrections from the same revision — exactly one commits', { skip: PENDING }, async () => {
  const { db, session: open } = await setup();
  const first = ok((await command(open())).response);
  const variant = status => tasksOnly([{ occurrence: occ('p1'), status }]);
  const results = await Promise.all([
    command(open(), { kind: 'execution_review_correct', review: variant('partial'), correctionNote: 'a', expectedRevision: first.revisionToken }),
    command(open(), { kind: 'execution_review_correct', review: variant('missed'), correctionNote: 'b', expectedRevision: first.revisionToken }),
  ]);
  const codes = results.map(({ response }) => response.body.error?.code ?? 'OK').sort();
  assert.deepEqual(codes, ['OK', 'STALE_REVISION']);
  assert.deepEqual(Object.keys(await db.read(`uid_${OWNER}/executionReviews/revisions/${D}`)).sort(), ['r1', 'r2']);
});

test('E2E existing features unaffected: plans, the app Day Review and get_plan are unchanged by review writes', { skip: PENDING }, async () => {
  const { db, session: open } = await setup();
  const s = open();
  const before = { room: await db.read(ROOM), shared: await db.read(`uid_${OWNER}/shared`) };
  const planBefore = ok(await query(s, 'get_plan', { target: { store: 'calendar', id: `cal1:${D}` } }));
  const first = ok((await command(s)).response);
  ok((await command(s, { kind: 'execution_review_correct', review: fullReview({ facts: { reflection: 'x' } }), correctionNote: 'n', expectedRevision: first.revisionToken })).response);
  assert.deepEqual(await db.read(ROOM), before.room, 'the whole room is byte-identical');
  assert.deepEqual(await db.read(`uid_${OWNER}/shared`), before.shared);
  assert.deepEqual(ok(await query(s, 'get_plan', { target: { store: 'calendar', id: `cal1:${D}` } })), planBefore);
});

test('E2E TASK-074 re-review N-a / N-c under the real rules: canonical account zone; a kept deleted bulk-unknown id is refused clearly', { skip: PENDING }, async () => {
  const { db, session: open } = await setup();
  await db.seed(`${ROOM}/settings`, { timezone: 'asia/manila' });
  const s = open();
  const withUnknown = (ids, facts = {}) => fullReview({ facts: { tasks: [{ occurrence: occ('p1'), status: 'completed' }], unknownItemIds: ids, ...facts } });
  const first = ok((await command(s, { review: withUnknown(['p2', 'p3']) })).response);
  assert.equal((await db.read(`uid_${OWNER}/executionReviews/days/${D}`)).timezone, 'Asia/Manila');
  await db.seed(`${ROOM}/settings`, { timezone: 'Asia/Manila' });
  assert.equal(ok((await command(s, { review: withUnknown(['p2', 'p3']) })).response).changed, false, 'respelled zone: same review');
  const items = (await db.read(`${ROOM}/calendarPlans/cal1:${D}`)).items;
  await db.seed(`${ROOM}/calendarPlans/cal1:${D}/items`, items.map(item => (item.id === 'p3' ? { ...item, deleted: true } : item)));
  const kept = await command(s, { kind: 'execution_review_correct', review: withUnknown(['p2', 'p3'], { reflection: 'later' }), correctionNote: 'n', expectedRevision: first.revisionToken });
  assert.equal(kept.response.body.error.code, 'NOT_FOUND');
  assert.match(kept.response.body.error.message, /was deleted from that day's plan/);
  assert.equal(kept.response.body.error.details.field, 'review.facts.unknownItemIds.1');
  const fixed = ok((await command(s, { kind: 'execution_review_correct', review: withUnknown(['p2'], { reflection: 'later' }), correctionNote: 'n', expectedRevision: first.revisionToken })).response);
  assert.equal(fixed.revision, 2);
});

test('E2E M1 (TASK-076 review): an applied save whose answer was lost, superseded by another session, is applied on retry — never CONFLICT', { skip: PENDING }, async () => {
  const { db, session: open } = await setup();
  // Session A's transport loses its readback once (after its PATCH committed r1).
  const a = open();
  const domain = createUserScopedRtdb({ databaseUrl: emulator.base, namespace: db.name, idTokens: scopedTokens });
  const control = { failNext: 0, revisionsDown: false };
  const flaky = { ...domain,
    readExecutionReviewHead: async (...args) => {
      if (control.failNext > 0 && --control.failNext === 0) throw Object.assign(new Error('lost'), { code: 'RETRYABLE_TRANSPORT' });
      return domain.readExecutionReviewHead(...args);
    },
    readExecutionReviewRevisions: async (...args) => {
      if (control.revisionsDown) throw Object.assign(new Error('down'), { code: 'RETRYABLE_TRANSPORT' });
      return domain.readExecutionReviewRevisions(...args);
    } };
  const infra = createInfraRtdb({ databaseUrl: emulator.base, namespace: db.name, getAccessToken: async () => 'owner' });
  const w = { nowMs: a.nowMs, handle: createActionApiHandler({ keys: KEYS, owner: { ownerSubject: SUBJECT, ownerFirebaseUid: OWNER, secondSubject: SECOND_SUBJECT, secondFirebaseUid: SECOND },
    nonces: createNonceStore({ infra }), receipts: createReceiptStore({ infra }), domain: flaky, now: () => a.nowMs, log: () => {} }) };
  control.failNext = 2; // 1 = the head read before the write, 2 = the readback
  const first = await command(w);
  assert.equal(first.response.body.error?.code, 'PENDING_UNKNOWN');
  const r1 = await db.read(`uid_${OWNER}/executionReviews/days/${D}`);
  assert.equal(r1.provenance.actionId, first.actionId, 'A committed r1 under the real rules');
  // Session B corrects r1 -> r2.
  const b = ok((await command(open(), { kind: 'execution_review_correct', review: tasksOnly([{ occurrence: occ('p1'), status: 'partial' }]), correctionNote: 'b', expectedRevision: r1.revisionToken })).response);
  assert.equal(b.revision, 2);
  const receipt = () => db.read(`serverActionReceipts/${OWNER}/${first.actionId}/state`);
  // The revision list unreadable: unknown, never a refusal.
  control.revisionsDown = true;
  assert.equal((await command(w, { actionId: first.actionId })).response.body.error?.code, 'PENDING_UNKNOWN');
  assert.equal(await receipt(), 'pending_unknown');
  control.revisionsDown = false;
  // Readable: r1 is A's -> applied, superseded by r2; nothing more written (one action ID, one revision).
  const retry = ok((await command(w, { actionId: first.actionId })).response);
  assert.deepEqual([retry.revision, retry.revisionToken, retry.changed, retry.idempotentReplay], [1, r1.revisionToken, true, true]);
  assert.deepEqual(retry.supersededBy, { revision: 2, revisionToken: b.revisionToken });
  assert.equal(await receipt(), 'applied');
  assert.deepEqual(Object.keys(await db.read(`uid_${OWNER}/executionReviews/revisions/${D}`)), ['r1', 'r2']);
  assert.equal((await db.read(`uid_${OWNER}/executionReviews/days/${D}`)).revisionToken, b.revisionToken, 'r2 stays the head');
});

test('E2E latency (emulator): save, get, range and history, measured end to end through the pipeline', { skip: PENDING }, async () => {
  const { session: open } = await setup();
  const s = open();
  const timings = { save: [], correct: [], get: [], range: [], history: [] };
  const time = async (name, fn) => { const start = performance.now(); const result = await fn(); timings[name].push(performance.now() - start); return result; };
  for (let n = -8; n <= 0; n++) {
    const saved = ok((await time('save', () => command(s, { date: day(n), review: tasksOnly([{ occurrence: occ('p1', day(n)), status: 'completed' }, { occurrence: occ('p2', day(n)), status: 'missed', userReason: REASON }]) }))).response);
    ok((await time('correct', () => command(s, { date: day(n), kind: 'execution_review_correct', review: tasksOnly([{ occurrence: occ('p1', day(n)), status: 'partial' }]), correctionNote: 'n', expectedRevision: saved.revisionToken }))).response);
    ok(await time('get', () => query(s, 'get_execution_review', { date: day(n) })));
    ok(await time('range', () => query(s, 'get_execution_reviews', { fromDate: day(-8), toDate: D })));
    ok(await time('history', () => query(s, 'get_task_review_history', { itemId: 'p1' })));
  }
  const stats = values => { const sorted = [...values].sort((a, b) => a - b); return { n: sorted.length, medianMs: Math.round(sorted[Math.floor(sorted.length / 2)]), maxMs: Math.round(sorted.at(-1)) }; };
  const report = Object.fromEntries(Object.entries(timings).map(([name, values]) => [name, stats(values)]));
  console.log(`EXECUTION_REVIEW_LATENCY ${JSON.stringify(report)}`);
  for (const [name, { medianMs }] of Object.entries(report)) assert.ok(medianMs < 5000, `${name} median ${medianMs} ms`);
});
