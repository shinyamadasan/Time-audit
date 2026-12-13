// TASK-078 — the Execution Review Log along the WHOLE conversational path, against the REAL RTDB emulator and the REAL
// generated rules:
//
//   ChatGPT tool call -> Worker MCP handler (workers/chronasense-conversational-bridge/src/mcp.js: zod schemas, scope,
//   body cap) -> the Worker's HMAC-signed Action API request (src/action-client.js) -> the Functions Action API pipeline
//   (functions/src/action-api.js: signature, identity, scope, nonce, receipt, Plan Authority snapshots, ONE atomic PATCH
//   with an `execution_review` action token, readback) -> the RTDB emulator under firebase.rules.json -> readback.
//
// Only the HTTP hop between the Worker and Cloud Functions is in-process (the Worker's fetch is routed to the real
// handler with the exact bytes and headers it signed). Covered here, as the owner would hold the conversation: save,
// lost-answer retry with the SAME action id, correct (whole day, with a note), get by date / range / task history,
// overnight attribution (Asia/Manila), an unplanned accomplishment that leaves the plan untouched, and an unchecked
// plan item that stays unreviewed (never missed). Audit sec. 8: AT1, AT2, AT3, AT4, AT5, AT8, AT9, AT10, AT12, AT13, AT16, AT17; plus the TASK-076 re-review N1 worst case
// (20 max-size revisions read whole by a same-action retry, under the 1 MiB transport cap).
//
// Needs Java + the cached emulator jar (rtdb-emulator-support.js; FAILS, never skips, when missing) and the Worker's own
// dependencies (npm ci --prefix workers/chronasense-conversational-bridge).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { startEmulator, token } from './rtdb-emulator-support.js';
import { createActionApiHandler } from './functions/src/action-api.js';
import { createInfraRtdb } from './functions/src/infra-rtdb.js';
import { createNonceStore } from './functions/src/nonce-store.js';
import { createReceiptStore } from './functions/src/receipts.js';
import { createUserScopedRtdb } from './functions/src/user-scoped-rtdb.js';
import { KEY, KEYS, KEY_ID, NOW_MS } from './functions/test/support.js';
import { addCalendarDays, localPlanDate } from './functions/shared/plan-tomorrow-model.js';
import { LIMITS, canonicalByteLength, canonicalReviewContent, taskKeyFor, validateReviewInput } from './functions/shared/execution-review-model.js';
import { MAX_SOURCE_BODY_BYTES } from './functions/src/user-scoped-rtdb.js';
import { ISSUER, READ_SCOPE, RESOURCE, REVIEW_WRITE_SCOPE, handleMcpRequest } from './workers/chronasense-conversational-bridge/src/mcp.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(path.join(HERE, 'firebase.rules.json'), 'utf8');

const ZONE = 'Asia/Manila';
const OWNER = 'ownerUid123';
const SECOND = 'secondUid456';
const SUBJECT = 'access-sub-owner-1';
const SECOND_SUBJECT = 'access-sub-second-2';
const TODAY = localPlanDate(NOW_MS, ZONE);
const D = addCalendarDays(TODAY, -1);
const day = n => addCalendarDays(D, n);
const ROOM = `rooms/uid_${OWNER}`;
const ACTIVATED_AT = NOW_MS - 30 * 86_400_000;
const APPROVAL = { approvedByUser: true, approvedVia: 'conversation' };
const SENTINEL = 'Verbatim — “café” ☕ 日本語 reason, never logged';

let emulator;
test.before(async () => { emulator = await startEmulator(); });
test.after(() => emulator?.stop());

const scopedTokens = { getIdToken: async (uid, actionId, plan) => token(uid, !actionId ? {} : !plan ? { chronasenseActionId: actionId }
  : plan.kind === 'execution_review' ? { chronasenseActionId: actionId, chronasenseActionKind: 'execution_review', chronasenseActionTarget: plan.target }
    : { chronasenseActionId: actionId, chronasenseActionKind: 'plan_create', chronasenseActionTarget: plan.target }) };

const planFor = items => ({ createdAt: ACTIVATED_AT, timezone: ZONE, updatedAt: 1, items });
const ITEMS = [
  { id: 'p1', task: 'Draft proposal', done: true, kind: 'priority' },
  { id: 'p2', task: 'Answer emails', done: true, kind: 'task' }, // checked in the app; the user says it was missed
  { id: 'p3', task: 'Call the bank', done: false, kind: 'task' }, // never mentioned: unreviewed, never missed
];

async function setup() {
  const db = await emulator.fresh(RULES);
  await db.seed(`${ROOM}/settings`, { timezone: ZONE });
  await db.seed(`${ROOM}/calendarPlanAuthority/fact-1`, { schemaVersion: 1, id: 'fact-1', activatedAtMs: ACTIVATED_AT, timezone: ZONE,
    activationDate: localPlanDate(ACTIVATED_AT, ZONE), deviceId: 'phone' });
  for (let n = -3; n <= 1; n++) await db.seed(`${ROOM}/calendarPlans/cal1:${day(n)}`, planFor(ITEMS));
  return db;
}

/**
 * The conversation's whole stack at one wall-clock instant: a real Action API handler over the emulator, and the Worker
 * MCP handler whose signed fetch reaches it. `loseNextCommandAnswer()` drops the next command's response AFTER the
 * backend committed it (a timeout on the way back to ChatGPT).
 */
function stack(db, nowMs) {
  const infra = createInfraRtdb({ databaseUrl: emulator.base, namespace: db.name, getAccessToken: async () => 'owner' });
  const real = createUserScopedRtdb({ databaseUrl: emulator.base, namespace: db.name, idTokens: scopedTokens });
  // `failHeadRead(n)`: the n-th head read from now fails in transit (n = 2 is a save's readback, after its PATCH committed).
  const control = { failNext: 0 };
  const domain = { ...real, readExecutionReviewHead: async (...args) => {
    if (control.failNext > 0 && --control.failNext === 0) throw Object.assign(new Error('lost'), { code: 'RETRYABLE_TRANSPORT' });
    return real.readExecutionReviewHead(...args);
  } };
  const logs = [];
  const handle = createActionApiHandler({ keys: KEYS, owner: { ownerSubject: SUBJECT, ownerFirebaseUid: OWNER, secondSubject: SECOND_SUBJECT, secondFirebaseUid: SECOND },
    nonces: createNonceStore({ infra }), receipts: createReceiptStore({ infra }), domain, now: () => nowMs, log: entry => logs.push(entry) });
  const sent = [];
  let loseNext = false;
  const fetchImpl = async (url, init) => {
    const pathname = new URL(url).pathname;
    sent.push({ path: pathname, body: init.body });
    const result = await handle({ method: init.method, path: pathname, rawHeaders: Object.entries(init.headers).flat(), rawBody: new TextEncoder().encode(init.body) });
    if (loseNext && pathname === '/v1/command') { loseNext = false; throw new DOMException('timed out after commit', 'TimeoutError'); }
    return new Response(result.payload, { status: result.status });
  };
  const nowSeconds = Math.floor(nowMs / 1000);
  const env = { CHRONASENSE_OWNER_SUBJECT: SUBJECT, CHRONASENSE_ACTION_API_URL: 'https://functions.test/v1/query',
    CHRONASENSE_WORKER_HMAC_KEY_ID: KEY_ID, CHRONASENSE_WORKER_HMAC_KEY_HEX: KEY.toString('hex') };
  const deps = { nowSeconds, cryptoImpl: webcrypto, now: () => nowMs, fetchImpl };
  const ctx = { auth: { token: 'connector-token', audience: RESOURCE, expiresAt: nowSeconds + 300, scope: [READ_SCOPE, REVIEW_WRITE_SCOPE], userId: SUBJECT },
    props: { ownerSubject: SUBJECT, resource: RESOURCE, issuer: ISSUER, notBefore: nowSeconds - 1 } };
  const consoleLines = [];
  async function tool(name, args) {
    const request = new Request('https://localhost/mcp', { method: 'POST',
      headers: { Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    const saved = {};
    for (const channel of ['log', 'info', 'warn', 'error', 'debug']) {
      saved[channel] = console[channel];
      console[channel] = (...parts) => consoleLines.push(parts.map(part => (typeof part === 'string' ? part : JSON.stringify(part))).join(' '));
    }
    let text;
    try { text = await (await handleMcpRequest(request, env, deps, ctx)).text(); } finally { Object.assign(console, saved); }
    const line = text.split(/\r?\n/).find(value => value.startsWith('data: '));
    return JSON.parse(line ? line.slice(6) : text).result;
  }
  const value = result => { assert.equal(result.isError, undefined, JSON.stringify(result).slice(0, 800)); return result.structuredContent.result; };
  return { tool, value, logs, sent, consoleLines, capturedAt: new Date(nowMs).toISOString(), loseNextCommandAnswer: () => { loseNext = true; },
    failHeadRead: n => { control.failNext = n; } };
}

const occ = (itemId, date = D) => ({ store: 'calendar', targetId: `cal1:${date}`, itemId, planDate: date });
let sequence = 0;
const newActionId = () => `act1_${(++sequence).toString(16).padStart(8, '0')}-7a8b-4c9d-8e0f-1a2b3c4d5e6f`;

/** The day as the user approved it in the conversation (facts) plus the assistant's interpretation (ai). */
function approvedDay(overrides = {}) {
  return {
    facts: {
      sleep: { actualWakeAt: `${D}T07:05:00+08:00`, actualBedtimeAt: `${TODAY}T01:20:00+08:00`, plannedBedtime: { localTime: '23:00', dayOffset: 0 } },
      completeness: 'complete',
      tasks: [
        { occurrence: occ('p1'), status: 'partial', userReason: 'Got 70% done', actualMinutes: 60 },
        { occurrence: occ('p2'), status: 'missed', userReason: SENTINEL, rootCauses: ['distraction'] },
      ],
      unplanned: [{ id: 'u1_0f1e2d3c-4b5a-4968-8776-655443322110', title: 'Fixed the sink', actualMinutes: 40 }],
      reflection: 'Late start after poor sleep.',
      ...overrides.facts,
    },
    ai: { summary: 'Sleep debt delayed the priority.', recommendations: ['Lights out 23:00'], ...overrides.ai },
  };
}

test('conversation: save one approved batch -> lost answer -> same-id retry -> verify by readback -> whole-day correction -> range and history', async () => {
  const db = await setup();
  const roomBefore = await db.read(ROOM);
  // 02:00 on D+1 in Manila, after a 01:20 bedtime: the waking day being reviewed is still D (overnight attribution).
  const s = stack(db, Date.parse(`${TODAY}T02:00:00+08:00`));

  // 1. Save, the answer lost after the commit: the Worker says unknown, names the SAME action, never a new one.
  const saveArgs = { actionId: newActionId(), capturedAt: s.capturedAt, date: D, review: approvedDay(), approval: APPROVAL };
  s.loseNextCommandAnswer();
  const lost = await s.tool('execution_review_save', saveArgs);
  assert.equal(lost.isError, true);
  assert.deepEqual([lost.structuredContent.outcome, lost.structuredContent.mayHaveCommitted, lost.structuredContent.retry.actionId,
    lost.structuredContent.retry.newActionIdAllowed], ['unknown', true, saveArgs.actionId, false]);
  assert.ok(await db.read(`uid_${OWNER}/executionReviews/days/${D}`), 'the backend did commit under the real rules');

  // 2. Retry with the same action id and identical parameters: replayed from the receipt, nothing written twice.
  const saved = s.value(await s.tool('execution_review_save', saveArgs));
  assert.deepEqual([saved.revision, saved.idempotentReplay, saved.changed], [1, true, true]);
  assert.deepEqual(Object.keys(await db.read(`uid_${OWNER}/executionReviews/revisions/${D}`)), ['r1'], 'one revision');

  // 3. Verify by readback (get by exact date): the stored day is exactly what the user approved.
  const read = s.value(await s.tool('get_execution_review', { date: D }));
  assert.equal(read.review.revisionToken, saved.revisionToken);
  assert.equal(read.review.date, D, 'overnight: a 01:20 bedtime on D+1 is D\'s');
  assert.equal(read.review.facts.sleep.actualBedtimeAt, `${TODAY}T01:20:00+08:00`);
  assert.equal(read.review.facts.tasks.find(task => task.occurrence.itemId === 'p2').userReason, SENTINEL, 'verbatim, Unicode intact');
  assert.equal(read.review.facts.tasks.find(task => task.occurrence.itemId === 'p2').status, 'missed', 'the user\'s word, not the checkbox');
  assert.deepEqual(read.review.coverage.unreviewedItemIds, ['p3'], 'unchecked and unmentioned: unreviewed, never missed');
  assert.equal(read.state, 'incomplete', 'declared complete, but p3 was never reviewed');
  assert.ok(!read.review.facts.tasks.some(task => task.occurrence.itemId === 'p3'));
  assert.deepEqual(read.review.facts.unplanned.map(entry => entry.title), ['Fixed the sink']);
  assert.ok(read.unknownFields.some(field => field.includes('mainPriority')), 'not reported is explicit, never guessed');
  assert.deepEqual(await db.read(ROOM), roomBefore, 'the unplanned accomplishment and every status left the plan byte-identical');

  // 4. Correct the whole day with a note (p3 explicitly unknown, wake time fixed): r2, r1 kept immutable.
  const r1 = await db.read(`uid_${OWNER}/executionReviews/revisions/${D}/r1`);
  const correction = { actionId: newActionId(), capturedAt: s.capturedAt, date: D, approval: APPROVAL, expectedRevision: read.review.revisionToken,
    correctionNote: 'Woke at 06:05, not 07:05; the bank call is unknown',
    review: approvedDay({ facts: { sleep: { actualWakeAt: `${D}T06:05:00+08:00`, actualBedtimeAt: `${TODAY}T01:20:00+08:00` }, unknownItemIds: ['p3'] } }) };
  const corrected = s.value(await s.tool('execution_review_correct', correction));
  assert.deepEqual([corrected.revision, corrected.previousRevision, corrected.reviewState], [2, 1, 'complete']);
  assert.deepEqual(await db.read(`uid_${OWNER}/executionReviews/revisions/${D}/r1`), r1, 'r1 immutable');
  const after = s.value(await s.tool('get_execution_review', { date: D, includeRevisions: 'list' }));
  assert.equal(after.review.revisionToken, corrected.revisionToken);
  assert.deepEqual(after.revisions.map(entry => entry.correctionNote), [null, correction.correctionNote]);
  assert.equal(after.review.facts.tasks.length, 2, 'p3 is unknown in bulk, never written as missed');
  // A stale correction (the r1 token) is a definite STALE_REVISION; nothing written.
  assert.deepEqual(corrected.coverage.planDisagreements, [{ itemId: 'p2', plan: 'done', review: 'missed' }], 'the checkbox is shown, never trusted over the user');
  // The same content again under a new action and the old token is the same review (changed:false); different content
  // under the old token is a definite STALE_REVISION, nothing written.
  const same = s.value(await s.tool('execution_review_correct', { ...correction, actionId: newActionId() }));
  assert.deepEqual([same.changed, same.revisionToken], [false, corrected.revisionToken]);
  const stale = await s.tool('execution_review_correct', { ...correction, actionId: newActionId(), correctionNote: 'again',
    review: approvedDay({ facts: { reflection: 'A third version.' } }) });
  assert.match(stale.content[0].text, /^STALE_REVISION: /);

  // 5. Range: D reviewed, the other days named as missing (never "failed"), one bounded read.
  const range = s.value(await s.tool('get_execution_reviews', { fromDate: day(-3), toDate: D }));
  assert.deepEqual(range.days.map(entry => entry.date), [-3, -2, -1, 0].map(day));
  assert.deepEqual(range.missingDates, [-3, -2, -1].map(day));
  assert.deepEqual(range.completeDates, [D]);
  assert.equal(range.days.at(-1).counts.missed, 1, 'the head only: counted once across two revisions');
  assert.equal(range.days.at(-1).counts.unknown, 1);

  // 6. Task history by item: the missed p2 on D, with its reason.
  const history = s.value(await s.tool('get_task_review_history', { itemId: 'p2' }));
  assert.equal(history.taskKey, await taskKeyFor({ itemId: 'p2' }));
  assert.deepEqual(history.entries.map(entry => [entry.date, entry.revision, entry.status, entry.userReason]), [[D, 2, 'missed', SENTINEL]]);

  // AT16: the review's words never reach a log line or the Worker's console.
  assert.ok(!JSON.stringify(s.logs).includes('café'), 'Functions logs carry codes only');
  assert.ok(!s.consoleLines.join('\n').includes('café'), 'Worker console carries no tool argument');
  assert.deepEqual(await db.read(ROOM), roomBefore, 'the plan is still untouched after the correction');
});

test('conversation: a future date is refused before anything is written', async () => {
  const db = await setup();
  const s = stack(db, Date.parse(`${TODAY}T00:40:00+08:00`));
  // Dates up to the account's local today are accepted (a review at 00:40 for yesterday is the normal case); tomorrow is not.
  const future = await s.tool('execution_review_save', { actionId: newActionId(), capturedAt: s.capturedAt, date: addCalendarDays(TODAY, 1),
    review: { facts: { tasks: [], unplanned: [] } }, approval: APPROVAL });
  assert.equal(future.isError, true);
  assert.match(future.content[0].text, /^INVALID_INPUT: /);
  assert.equal(await db.read(`uid_${OWNER}/executionReviews`), null, 'nothing written');
});

/** A 30-task review of day D whose canonical content is the largest the model accepts; `variant` changes content only. */
function maxReview(nowMs, variant) {
  const items = Array.from({ length: LIMITS.tasks }, (_, index) => ({ id: `t${String(index).padStart(2, '0')}`, task: `Task ${index}`, done: false, kind: 'task' }));
  const reason = 'Verbatim — café ☕ reason. ';
  const build = (reasonLength, reflectionLength) => ({
    facts: {
      sleep: { actualWakeAt: `${D}T07:05:00+08:00`, plannedBedtime: { localTime: '23:00', dayOffset: 0 } },
      completeness: 'complete',
      reflection: reflectionLength ? (String.fromCharCode(97 + variant) + 'r'.repeat(reflectionLength - 1)) : null,
      tasks: items.map((item, index) => ({ occurrence: occ(item.id), status: index % 3 === 0 ? 'missed' : index % 3 === 1 ? 'completed' : 'unknown',
        userReason: reason.repeat(30).slice(0, reasonLength), rootCauses: index % 3 === 0 ? ['distraction'] : null, actualMinutes: 30 })),
      unplanned: [],
    },
  });
  const size = review => {
    try { return canonicalByteLength(canonicalReviewContent(validateReviewInput({ date: D, timezone: ZONE, nowMs, review, approval: APPROVAL }))); }
    catch (error) { if (error.reason === 'review-too-large') return error.details.bytes; throw error; }
  };
  let reasonLength = LIMITS.userReason;
  while (size(build(reasonLength, 0)) > LIMITS.inputBytes) reasonLength -= 10;
  let low = 1;
  let high = LIMITS.reflection;
  while (low < high) { const mid = Math.ceil((low + high) / 2); if (size(build(reasonLength, mid)) <= LIMITS.inputBytes) low = mid; else high = mid - 1; }
  const review = build(reasonLength, low);
  return { review, items, bytes: size(review) };
}

test('conversation, worst case (AT17 + re-review N1): 20 max-size revisions; a lost first answer retried after them reads the whole list under 1 MiB', async t => {
  const db = await setup();
  const nowMs = Date.parse(`${TODAY}T02:00:00+08:00`);
  const { items, bytes } = maxReview(nowMs, 0);
  assert.ok(bytes <= LIMITS.inputBytes && bytes > LIMITS.inputBytes - 64, `canonical ${bytes} B is at the model limit`);
  await db.seed(`${ROOM}/calendarPlans/cal1:${D}`, planFor(items));
  const s = stack(db, nowMs);
  const first = { actionId: newActionId(), capturedAt: s.capturedAt, date: D, review: maxReview(nowMs, 0).review, approval: APPROVAL };
  s.failHeadRead(2); // the backend's own readback is lost after its PATCH committed r1: its receipt stays pending_unknown
  assert.equal((await s.tool('execution_review_save', first)).structuredContent.code, 'PENDING_UNKNOWN');
  assert.equal(await db.read(`serverActionReceipts/${OWNER}/${first.actionId}/state`), 'pending_unknown');
  let token = (await db.read(`uid_${OWNER}/executionReviews/days/${D}`)).revisionToken;
  const r1Token = token;
  // Another conversation corrects the day 19 times (every revision a max-size snapshot): r20 is the cap.
  for (let n = 2; n <= LIMITS.revisions; n++) {
    const corrected = s.value(await s.tool('execution_review_correct', { actionId: newActionId(), capturedAt: s.capturedAt, date: D, approval: APPROVAL,
      expectedRevision: token, correctionNote: `pass ${n}`, review: maxReview(nowMs, n).review }));
    assert.equal(corrected.revision, n);
    token = corrected.revisionToken;
  }
  const over = await s.tool('execution_review_correct', { actionId: newActionId(), capturedAt: s.capturedAt, date: D, approval: APPROVAL,
    expectedRevision: token, correctionNote: 'one too many', review: maxReview(nowMs, 21).review });
  assert.match(over.content[0].text, /^DOMAIN_LIMIT: /, 'the 21st revision is refused definitely');
  const list = await db.read(`uid_${OWNER}/executionReviews/revisions/${D}`);
  const listBytes = new TextEncoder().encode(JSON.stringify(list)).length;
  assert.equal(Object.keys(list).length, LIMITS.revisions);
  assert.ok(listBytes < MAX_SOURCE_BODY_BYTES, `20 max-size copies (${listBytes} B) fit the ${MAX_SOURCE_BODY_BYTES} B transport cap`);
  // The first conversation retries its lost save with the SAME action id: no receipt answer exists, so the backend reads
  // the whole revision list, and its r1 copy proves it applied (superseded by r20) — never a CONFLICT.
  const retry = s.value(await s.tool('execution_review_save', first));
  assert.deepEqual([retry.revision, retry.revisionToken, retry.idempotentReplay], [1, r1Token, true]);
  assert.deepEqual(retry.supersededBy, { revision: LIMITS.revisions, revisionToken: token });
  t.diagnostic(`N1 worst case: canonical review ${bytes} B, head r20 ${new TextEncoder().encode(JSON.stringify(list[`r${LIMITS.revisions}`])).length} B, revision list ${listBytes} B of ${MAX_SOURCE_BODY_BYTES} B`);
});
