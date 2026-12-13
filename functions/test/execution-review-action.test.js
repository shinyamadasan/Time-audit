// TASK-076 — execution_review_save / execution_review_correct through the real Action API pipeline (signed command ->
// identity -> scope -> nonce -> receipt -> Plan Authority snapshots -> ONE atomic PATCH -> readback). The domain double
// judges every PATCH as the TASK-075 rules do (execution-review-support.js). Mapped to the owner's acceptance tests:
// AT1 one batch, AT2 safe retry, AT5 correction without double counting, AT6/AT7 identity across move/delete/carry,
// AT8 never "missed" by omission, AT9 plans untouched, AT12 Manila overnight dates, AT13 explicit unknowns, AT16 no
// review text in logs or receipts.
import test from 'node:test';
import assert from 'node:assert/strict';

import { addCalendarDays } from '../shared/plan-tomorrow-model.js';
import { canonicalReviewHash, taskKeyFor, validateReviewInput } from '../shared/execution-review-model.js';
import { ApiError } from '../src/errors.js';
import { isRevisionList } from '../src/execution-review-action.js';
import { NOW_MS, OWNER } from './support.js';
import { APPROVAL, CARRY_ID, D, D_NEXT, PLAN, SECOND, ZONE, dayPlan, occ, receiptOf, reviewCommand, reviewDomain,
  reviewHarness, reviewInput, reviewQuery } from './execution-review-support.js';

const OWNER_UID = OWNER.ownerFirebaseUid;
const patches = domain => domain.calls.filter(call => call[0] === 'patch');
const save = async (h, options = {}) => { const command = reviewCommand(options); return { ...command, response: await h.handle(command.request) }; };
const correct = (h, options) => save(h, { kind: 'execution_review_correct', correctionNote: 'Wake time was 07:05, not 06:05', ...options });
const ok = response => { assert.equal(response.status, 200, JSON.stringify(response.body)); return response.body.result; };
const refused = (response, code) => { assert.equal(response.body.error?.code, code, JSON.stringify(response.body)); return response.body.error; };
const head = (domain, date = D, uid = OWNER_UID) => domain.node(uid)?.days?.[date] ?? null;
const withTasks = (tasks, facts = {}) => reviewInput({ facts: { tasks, mainPriority: null, ...facts } });

test('AT1 save: ONE atomic PATCH writes head, summary, immutable r1, task index and series index; the answer is the readback', async () => {
  const h = reviewHarness();
  const { actionId, response } = await save(h);
  const result = ok(response);
  assert.equal(patches(h.domain).length, 1, 'exactly one write');
  const paths = patches(h.domain)[0][2];
  const carryKey = await taskKeyFor({ itemId: CARRY_ID, carriedFromId: 'p0' });
  assert.deepEqual(paths, [`days/${D}`, `revisions/${D}/r1`, `seriesIndex/bike-repair/${D}/${carryKey}`, `summaries/${D}`,
    `taskIndex/${await taskKeyFor({ itemId: 'p1' })}/${D}`, `taskIndex/${await taskKeyFor({ itemId: 'p2' })}/${D}`, `taskIndex/${carryKey}/${D}`].sort());
  const stored = head(h.domain);
  assert.equal(result.revision, 1);
  assert.equal(result.revisionToken, stored.revisionToken);
  assert.equal(result.revisionToken, `err1:1:${stored.contentHash}`);
  assert.equal(result.changed, true);
  assert.equal(result.idempotentReplay, false);
  assert.equal(result.previousRevision, null);
  assert.equal(result.actionId, actionId);
  assert.equal(stored.provenance.actionId, actionId);
  assert.equal(stored.provenance.sourceKind, 'chatgpt_plugin');
  assert.deepEqual(h.domain.node().revisions[D].r1, stored, 'r1 is the head exactly as written');
  assert.equal(h.domain.node().summaries[D].revisionToken, stored.revisionToken);
  assert.deepEqual(result.taskKeys.find(entry => entry.itemId === CARRY_ID), { itemId: CARRY_ID, taskKey: carryKey });
  assert.equal(carryKey, await taskKeyFor({ itemId: 'p0' }), 'a carry-over shares its source task key');
  assert.equal(receiptOf(h.infra, actionId).state, 'applied');
});

test('AT8: an unreviewed plan item is listed as unreviewed (never missed); state is computed, never asserted', async () => {
  const h = reviewHarness();
  const result = ok((await save(h)).response);
  assert.deepEqual(result.coverage.unreviewedItemIds, ['p3']);
  assert.equal(result.coverage.planItemCount, 4, 'p4 (deleted) and p5 (moved away) are not active plan items of the day');
  assert.equal(result.reviewState, 'incomplete', 'user said complete, but p3 is unreviewed');
  assert.equal(h.domain.node().summaries[D].counts.missed, 1, 'only the explicitly missed task counts as missed');
  assert.equal(h.domain.node().summaries[D].counts.unreviewed, 1);
  // The same day with p3 marked unknown in bulk is complete; unknown is not missed.
  const h2 = reviewHarness();
  const complete = ok((await save(h2, { review: withTasks(reviewInput().facts.tasks, { unknownItemIds: ['p3'] }) })).response);
  assert.equal(complete.reviewState, 'complete');
  assert.deepEqual(complete.coverage.unreviewedItemIds, []);
  assert.equal(h2.domain.node().summaries[D].counts.unknown, 1);
  assert.equal(h2.domain.node().summaries[D].counts.missed, 1);
  // A review that says nothing about completeness stays incomplete even with full coverage.
  const h3 = reviewHarness();
  const silent = ok((await save(h3, { review: withTasks(reviewInput().facts.tasks, { unknownItemIds: ['p3'], completeness: null }) })).response);
  assert.equal(silent.reviewState, 'incomplete');
});

test('AT2: the same action replays from its receipt; identical content under a new action is unchanged with the same token', async () => {
  const h = reviewHarness();
  const first = await save(h);
  const token = ok(first.response).revisionToken;
  const replay = await h.handle(reviewCommand({ actionId: first.actionId }).request);
  assert.equal(ok(replay).idempotentReplay, true);
  assert.equal(ok(replay).revisionToken, token);
  const again = ok((await save(h)).response);
  assert.equal(again.changed, false);
  assert.equal(again.revisionToken, token);
  assert.equal(again.revision, 1);
  assert.equal(patches(h.domain).length, 1, 'no second write, no second revision');
  assert.deepEqual(Object.keys(h.domain.node().revisions[D]), ['r1']);
  // Reordered tasks and root causes are the same content (canonical order).
  const reordered = reviewInput();
  reordered.facts.tasks.reverse();
  reordered.facts.tasks.find(task => task.rootCauses).rootCauses.reverse();
  assert.equal(ok((await save(h, { review: reordered })).response).changed, false);
});

test('AT2: the same action ID with different content is IDEMPOTENCY_CONFLICT; different content under a new action is CONFLICT review-exists', async () => {
  const h = reviewHarness();
  const first = await save(h);
  const token = ok(first.response).revisionToken;
  const other = withTasks([{ occurrence: occ('p1'), status: 'partial' }]);
  refused(await h.handle(reviewCommand({ actionId: first.actionId, review: other }).request), 'IDEMPOTENCY_CONFLICT');
  const conflict = await save(h, { review: other });
  const error = refused(conflict.response, 'CONFLICT');
  assert.equal(error.details.revisionToken, token, 'the current token, so the caller can correct');
  assert.equal(error.details.reason, 'review-exists');
  assert.equal(receiptOf(h.infra, conflict.actionId).state, 'rejected');
  // The same refused action answers the same way again (terminal), without another write.
  refused(await h.handle(reviewCommand({ actionId: conflict.actionId, review: other }).request), 'CONFLICT');
  assert.equal(patches(h.domain).length, 1);
});

test('AT2 unknown outcome: a lost response after commit is applied from the readback; a failed write is retried once by the same action', async () => {
  // Lost response: the PATCH committed, the reply never arrived.
  const lost = reviewDomain({ hooks: { afterPatch: () => { throw new (class extends Error { code = 'RETRYABLE_TRANSPORT'; })(); } } });
  const h = reviewHarness({ domain: lost });
  const { actionId, response } = await save(h);
  assert.equal(ok(response).changed, true);
  assert.equal(receiptOf(h.infra, actionId).state, 'applied');

  // Failed write: the outcome is unknown until the same action retries; it then commits exactly once.
  const flaky = reviewDomain({ hooks: { failPatch: true } });
  const h2 = reviewHarness({ domain: flaky });
  const attempt = await save(h2);
  const pending = refused(attempt.response, 'PENDING_UNKNOWN');
  assert.equal(pending.retryability, 'retry_with_new_request_id');
  assert.equal(receiptOf(h2.infra, attempt.actionId).state, 'pending_unknown');
  assert.equal(head(flaky), null);
  // A NEW action with the same content is not blocked by the unknown one: it decides from the stored head.
  const fresh = reviewHarness({ domain: reviewDomain() });
  ok((await save(fresh)).response);
});

test('AT2 unknown outcome: retry by the same action after a failed write commits exactly once (shared receipts)', async () => {
  let fail = true;
  const domain = reviewDomain({ hooks: { beforePatch: () => { if (fail) { fail = false; throw Object.assign(new Error('timeout'), { code: 'RETRYABLE_TRANSPORT' }); } } } });
  const h = reviewHarness({ domain });
  const first = await save(h);
  refused(first.response, 'PENDING_UNKNOWN');
  assert.equal(head(domain), null);
  const retry = await h.handle(reviewCommand({ actionId: first.actionId }).request);
  const result = ok(retry);
  assert.equal(result.changed, true);
  assert.equal(result.idempotentReplay, true, 'a takeover of the same action');
  assert.equal(patches(domain).length, 2);
  assert.deepEqual(Object.keys(domain.node().revisions[D]), ['r1']);
  // And once more: now a receipt replay, no write.
  ok(await h.handle(reviewCommand({ actionId: first.actionId }).request));
  assert.equal(patches(domain).length, 2);
});

test('AT2 unknown outcome: a readback that cannot be read is PENDING_UNKNOWN, never success or failure', async () => {
  const domain = reviewDomain({ hooks: { failHeadRead: 2 } }); // 1 = before the write, 2 = the readback
  const h = reviewHarness({ domain });
  const { actionId, response } = await save(h);
  refused(response, 'PENDING_UNKNOWN');
  assert.equal(receiptOf(h.infra, actionId).state, 'pending_unknown');
  assert.ok(head(domain), 'the write did land');
  const retry = ok(await h.handle(reviewCommand({ actionId }).request));
  assert.equal(retry.changed, true, 'the retry proves this action applied it');
  assert.equal(patches(domain).length, 1, 'and never writes it twice');
});

test('AT5 concurrency: a revision committed between the read and the write maps the rules denial to CONFLICT / STALE_REVISION', async () => {
  const domain = reviewDomain();
  const h = reviewHarness({ domain });
  // Another session saves first while this save is between its head read and its PATCH.
  let other = null;
  domain.patchExecutionReview = (original => async (identity, args) => {
    if (!other) {
      other = true;
      const rival = reviewHarness({ domain: { ...domain, patchExecutionReview: original } });
      ok((await save(rival, { review: withTasks([{ occurrence: occ('p1'), status: 'partial' }]) })).response);
    }
    return original(identity, args);
  })(domain.patchExecutionReview);
  const lost = await save(h);
  const error = refused(lost.response, 'CONFLICT');
  assert.equal(error.details.revisionToken, head(domain).revisionToken);
  assert.equal(head(domain).revision, 1, 'exactly one of the two concurrent saves committed');
});

test('AT5 correct: whole-day replacement as r2; r1 immutable; dropped tasks leave the index (no double count); stale token refused', async () => {
  const h = reviewHarness();
  const first = ok((await save(h)).response);
  const r1 = structuredClone(head(h.domain));
  const p2Key = await taskKeyFor({ itemId: 'p2' });
  const replaced = withTasks([{ occurrence: occ('p1'), status: 'completed', actualMinutes: 80 }, { occurrence: occ('p3'), status: 'completed' }],
    { sleep: { actualWakeAt: `${D}T07:05:00+08:00` } });
  const corrected = await correct(h, { review: replaced, expectedRevision: first.revisionToken });
  const result = ok(corrected.response);
  assert.equal(result.revision, 2);
  assert.equal(result.previousRevision, 1);
  assert.equal(result.changed, true);
  assert.deepEqual(h.domain.node().revisions[D].r1, r1, 'r1 is never rewritten');
  assert.equal(h.domain.node().revisions[D].r2.revisionToken, result.revisionToken);
  assert.equal(head(h.domain).correction.note, 'Wake time was 07:05, not 06:05');
  assert.equal(head(h.domain).correction.previousRevisionToken, first.revisionToken);
  assert.equal(head(h.domain).createdAt, r1.createdAt);
  assert.equal(h.domain.node().taskIndex[p2Key], undefined, 'the dropped task no longer counts for that day');
  const summary = h.domain.node().summaries[D];
  assert.equal(summary.revision, 2);
  assert.equal(summary.counts.completed, 2);
  assert.equal(summary.counts.missed ?? 0, 0, 'counts come from the head only, never added to the old ones');
  // Each task has exactly one index entry for the day, at the head revision.
  const p1 = h.domain.node().taskIndex[await taskKeyFor({ itemId: 'p1' })];
  assert.deepEqual(Object.keys(p1), [D]);
  assert.equal(p1[D].revision, 2);
  // A stale token is refused with the current one.
  const stale = await correct(h, { review: withTasks([{ occurrence: occ('p1'), status: 'missed' }]), expectedRevision: first.revisionToken });
  assert.equal(refused(stale.response, 'STALE_REVISION').details.revisionToken, result.revisionToken);
  // Retry of the applied correction under a NEW action: unchanged, current token (no r3).
  const again = ok((await correct(h, { review: replaced, expectedRevision: first.revisionToken })).response);
  assert.equal(again.changed, false);
  assert.equal(again.revisionToken, result.revisionToken);
  // ... and under the SAME action: its receipt replays.
  const replay = ok(await h.handle(reviewCommand({ kind: 'execution_review_correct', actionId: corrected.actionId, review: replaced,
    correctionNote: 'Wake time was 07:05, not 06:05', expectedRevision: first.revisionToken }).request));
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.revisionToken, result.revisionToken);
  assert.deepEqual(Object.keys(h.domain.node().revisions[D]).sort(), ['r1', 'r2']);
});

test('correct: no head is NOT_FOUND; a missing correction note or a malformed token is refused before any receipt', async () => {
  const h = reviewHarness();
  const token = `err1:1:${'A'.repeat(43)}`;
  const missing = await correct(h, { expectedRevision: token });
  assert.equal(refused(missing.response, 'NOT_FOUND').details.reason, 'review-missing');
  const noNote = await correct(h, { expectedRevision: token, correctionNote: null });
  assert.equal(refused(noNote.response, 'INVALID_INPUT').details.field, 'correctionNote');
  assert.equal(receiptOf(h.infra, noNote.actionId), null, 'no action ID consumed');
  refused((await correct(h, { expectedRevision: null })).response, 'INVALID_INPUT');
  refused((await correct(h, { expectedRevision: `rev1:${'A'.repeat(43)}` })).response, 'INVALID_INPUT');
  refused((await save(h, { expectedRevision: token })).response, 'INVALID_INPUT');
  assert.equal(patches(h.domain).length, 0);
});

test('correct: the revision cap (20) is a typed DOMAIN_LIMIT', async () => {
  const h = reviewHarness();
  let token = ok((await save(h, { review: withTasks([{ occurrence: occ('p1'), status: 'completed', actualMinutes: 1 }]) })).response).revisionToken;
  for (let n = 2; n <= 20; n++) {
    token = ok((await correct(h, { review: withTasks([{ occurrence: occ('p1'), status: 'completed', actualMinutes: n }]), expectedRevision: token })).response).revisionToken;
  }
  const capped = await correct(h, { review: withTasks([{ occurrence: occ('p1'), status: 'completed', actualMinutes: 21 }]), expectedRevision: token });
  refused(capped.response, 'DOMAIN_LIMIT');
  assert.equal(head(h.domain).revision, 20);
});

test('validation happens before any receipt: an invalid review never consumes its action ID; facts vs AI are kept apart', async () => {
  const h = reviewHarness();
  const cases = [
    [withTasks([{ occurrence: occ('p1'), status: 'done' }]), 'review-status'],
    [withTasks([{ occurrence: occ('p1'), status: 'completed', interpretation: 'AI text' }]), 'review-ai-field-in-facts'],
    [reviewInput({ ai: { userReason: 'fact in ai' } }), 'review-fact-field-in-ai'],
    [withTasks([{ occurrence: occ('p1'), status: 'missed', rootCauses: ['laziness'] }]), 'review-unknown-root-cause'],
    [withTasks([{ occurrence: occ('p1'), status: 'missed', userReason: '   ' }]), 'review-empty-text'],
  ];
  for (const [review, reason] of cases) {
    const { actionId, response } = await save(h, { review });
    const error = refused(response, 'INVALID_INPUT');
    assert.equal(`review-${error.details.reason}`, reason);
    assert.equal(receiptOf(h.infra, actionId), null);
    // The same action ID then succeeds with a valid review.
  }
  const reused = cases[0];
  const { actionId } = await save(h, { review: reused[0] });
  ok(await h.handle(reviewCommand({ actionId }).request));
  refused((await save(h, { approval: { approvedByUser: false, approvedVia: 'conversation' } })).response, 'INVALID_INPUT');
  refused((await save(h, { parameters: { date: D, review: reviewInput() } })).response, 'INVALID_INPUT');
});

test('AT12 dates: explicit date required (never "today"); future refused; Manila overnight attribution; old dates limited', async () => {
  const h = reviewHarness();
  const missing = await save(h, { parameters: { review: reviewInput(), approval: APPROVAL } });
  assert.equal(refused(missing.response, 'INVALID_INPUT').message.includes('date'), true);
  refused((await save(h, { parameters: { date: null, review: reviewInput(), approval: APPROVAL } })).response, 'INVALID_INPUT');
  refused((await save(h, { date: '2026-13-01' })).response, 'INVALID_INPUT');
  const future = await save(h, { date: addCalendarDays(D_NEXT, 1), review: withTasks([]) });
  assert.equal(refused(future.response, 'INVALID_INPUT').details.reason, 'future-date');
  const old = await save(h, { date: addCalendarDays(D, -400), review: withTasks([]) });
  assert.equal(refused(old.response, 'DOMAIN_LIMIT').details.reason, 'date-too-old');

  // 00:30 Manila on D+1: the review of D is still valid, and a 01:20 bedtime on D+1 is D's bedtime.
  const halfPastMidnight = Date.parse(`${D_NEXT}T00:30:00+08:00`);
  const late = reviewHarness({ nowMs: halfPastMidnight });
  const lateReview = reviewInput({ facts: { sleep: { actualWakeAt: `${D}T07:05:00+08:00`, actualBedtimeAt: `${D_NEXT}T00:20:00+08:00` } } });
  ok((await save(late, { review: lateReview, nowMs: halfPastMidnight })).response);
  assert.equal(head(late.domain).date, D);
  assert.equal(head(late.domain).derived.actualBedtimeLocal, `${D_NEXT}T00:20`);
  // Wake on the wrong day, bedtime before wake, or a bedtime instant in the future are refused.
  const badWake = reviewInput({ facts: { sleep: { actualWakeAt: `${D_NEXT}T00:10:00+08:00` } } });
  assert.equal(refused((await save(late, { review: badWake, nowMs: halfPastMidnight })).response, 'INVALID_INPUT').details.reason, 'wake-outside-waking-day');
  const futureBed = reviewInput({ facts: { sleep: { actualWakeAt: `${D}T07:05:00+08:00`, actualBedtimeAt: `${D_NEXT}T01:20:00+08:00` } } });
  assert.equal(refused((await save(late, { review: futureBed, nowMs: halfPastMidnight })).response, 'INVALID_INPUT').details.reason, 'future-instant');
  // The account zone decides: the same instant in UTC is recorded with the Manila local time.
  assert.equal(head(late.domain).timezone, ZONE);
});

test('AT6/AT7 snapshots: deleted and moved-away items stay reviewable on their own day; items outside the day plan are NOT_FOUND', async () => {
  const h = reviewHarness();
  const result = ok((await save(h, { review: withTasks([
    { occurrence: occ('p4'), status: 'canceled', userReason: 'Not needed after all' },
    { occurrence: occ('p5'), status: 'intentionally_deferred', disposition: { kind: 'rescheduled', note: 'Moved to tomorrow' } },
  ], { mainPriority: null }) })).response);
  const tasks = head(h.domain).facts.tasks;
  const p5 = tasks.find(task => task.occurrence.itemId === 'p5');
  assert.equal(p5.snapshot.planState, 'tombstoned');
  assert.equal(p5.snapshot.movedToDayId, `cal1:${D_NEXT}`);
  assert.equal(p5.snapshot.title, 'Moved away');
  assert.equal(tasks.find(task => task.occurrence.itemId === 'p4').snapshot.planState, 'tombstoned');
  assert.deepEqual(result.coverage.unreviewedItemIds.sort(), ['ocarry1|cal1:' + addCalendarDays(D, -1) + '|p0', 'p1', 'p2', 'p3'].sort());

  const ghost = await save(reviewHarness(), { review: withTasks([{ occurrence: occ('nope'), status: 'completed' }], { mainPriority: null }) });
  assert.equal(refused(ghost.response, 'NOT_FOUND').details.reason, 'occurrence-not-found');
  // A legacy target for a calendar day is not that day's plan.
  const legacy = await save(reviewHarness(), { review: withTasks([{ occurrence: { store: 'legacy', targetId: D, itemId: 'p1', planDate: D }, status: 'completed' }], { mainPriority: null }) });
  refused(legacy.response, 'NOT_FOUND');
});

test('AT9: saving and correcting a review never writes, and never changes, any plan data', async () => {
  const domain = reviewDomain();
  const before = structuredClone(domain.rooms);
  const h = reviewHarness({ domain });
  const token = ok((await save(h)).response).revisionToken;
  ok((await correct(h, { review: withTasks([{ occurrence: occ('p1'), status: 'partial' }]), expectedRevision: token })).response);
  assert.deepEqual(domain.rooms, before, 'every room collection is byte-identical');
  assert.ok(domain.calls.every(call => call[0] !== 'patch' || call[2].every(path => /^(days|summaries|revisions|taskIndex|seriesIndex)\//.test(path))));
  assert.ok(domain.calls.every(call => ['room', 'head', 'patch', 'revisions'].includes(call[0])), 'only reads and the one review PATCH');
});

test('authorization: write scope required; reads cannot write; an unmapped subject touches nothing; the second user writes only its own node', async () => {
  const h = reviewHarness();
  const readOnly = await save(h, { scopes: ['chronasense:read'] });
  assert.equal(refused(readOnly.response, 'FORBIDDEN').details.requiredScope, 'chronasense:review.write');
  refused((await save(h, { scopes: ['chronasense:plan.write'] })).response, 'FORBIDDEN');
  const stranger = await save(h, { subject: 'access-sub-stranger-9' });
  refused(stranger.response, 'FORBIDDEN');
  assert.equal(h.domain.calls.length, 0, 'nothing was read or written for refused identities');

  ok((await save(h, { subject: SECOND.secondSubject })).response);
  assert.ok(head(h.domain, D, SECOND.secondFirebaseUid), 'B writes B');
  assert.equal(head(h.domain), null, 'A is untouched');
  const ownerRead = await h.handle(reviewQuery('get_execution_review', { date: D }));
  assert.equal(ok(ownerRead).state, 'missing', 'A never sees B');
});

test('AT16: no review text reaches logs, receipts or error messages', async () => {
  const h = reviewHarness();
  const secret = 'SECRET-REASON-☕-do-not-log';
  const review = withTasks([{ occurrence: occ('p1'), status: 'missed', userReason: secret, correctiveAction: secret }], { reflection: secret });
  const { actionId, response } = await save(h, { review });
  ok(response);
  const conflict = await save(h, { review: withTasks([{ occurrence: occ('p1'), status: 'partial', userReason: secret }]) });
  refused(conflict.response, 'CONFLICT');
  const tooLong = await save(h, { review: withTasks([{ occurrence: occ('p1'), status: 'missed', userReason: secret.repeat(100) }]) });
  refused(tooLong.response, 'DOMAIN_LIMIT');
  for (const text of [JSON.stringify(h.logs), JSON.stringify(receiptOf(h.infra, actionId)), JSON.stringify(receiptOf(h.infra, conflict.actionId)),
    JSON.stringify(conflict.response.body), JSON.stringify(tooLong.response.body)]) {
    assert.ok(!text.includes('SECRET-REASON'), text.slice(0, 200));
  }
  assert.ok(h.logs.every(entry => Object.keys(entry).every(key => ['event', 'kind', 'code', 'reason', 'requestId', 'outcome'].includes(key))));
});

test('size: a 30-task review at every text cap fits the 64 KiB request; over the input cap is DOMAIN_LIMIT before any receipt', async () => {
  const items = Array.from({ length: 30 }, (_, n) => ({ id: `t${String(n).padStart(2, '0')}`, task: `Task ${n}`, done: false, kind: 'task' }));
  const domain = reviewDomain({ rooms: { [OWNER_UID]: { calendarPlans: { [PLAN]: { createdAt: 1, timezone: ZONE, items } } } } });
  const h = reviewHarness({ domain });
  const tasks = items.map(item => ({ occurrence: occ(item.id), status: 'missed', userReason: 'r'.repeat(600), rootCauses: ['distraction'],
    correctiveAction: 'c'.repeat(300), scheduledOutcome: 's'.repeat(300) }));
  const tooBig = await save(h, { review: withTasks(tasks) });
  assert.ok(tooBig.request.rawBody.length <= 64 * 1024, `the request itself fits: ${tooBig.request.rawBody.length}`);
  assert.equal(refused(tooBig.response, 'DOMAIN_LIMIT').details.reason, 'review-too-large');
  assert.equal(receiptOf(h.infra, tooBig.actionId), null);
  const fits = tasks.map(({ correctiveAction: _c, scheduledOutcome: _s, ...task }) => task); // every reason at its 600-char cap
  const { request, response } = await save(h, { review: withTasks(fits) });
  assert.ok(request.rawBody.length < 64 * 1024);
  assert.equal(ok(response).coverage.reviewedCount, 30);
  assert.ok(response.payload.length < 8 * 1024, 'the save answer stays small (ids and tokens only)');
});

test('the review content hash ignores provenance and server fields: the same approved content is one review', async () => {
  const normalized = validateReviewInput({ date: D, timezone: ZONE, nowMs: NOW_MS, review: reviewInput(), approval: APPROVAL });
  const h = reviewHarness();
  ok((await save(h)).response);
  assert.equal(head(h.domain).contentHash, await canonicalReviewHash(normalized));
  assert.deepEqual(dayPlan()[PLAN].items.length, 6);
});

test('AT5 concurrency (correct): two corrections from the same revision — exactly one commits, the other is STALE_REVISION', async () => {
  const domain = reviewDomain();
  const h = reviewHarness({ domain });
  const token = ok((await save(h)).response).revisionToken;
  const original = domain.patchExecutionReview;
  let raced = false;
  domain.patchExecutionReview = async (identity, args) => {
    if (!raced) {
      raced = true;
      const rival = reviewHarness({ domain: { ...domain, patchExecutionReview: original } });
      ok((await correct(rival, { review: withTasks([{ occurrence: occ('p1'), status: 'partial' }]), expectedRevision: token })).response);
    }
    return original(identity, args);
  };
  const loser = await correct(h, { review: withTasks([{ occurrence: occ('p1'), status: 'missed' }]), expectedRevision: token });
  const error = refused(loser.response, 'STALE_REVISION');
  assert.equal(error.details.revisionToken, head(domain).revisionToken);
  assert.equal(head(domain).revision, 2);
  assert.deepEqual(Object.keys(domain.node().revisions[D]).sort(), ['r1', 'r2']);
  assert.equal(receiptOf(h.infra, loser.actionId).state, 'rejected');
});

test('readback: a later revision that replaced ours before the readback is proven by our immutable copy', async () => {
  let rivalToken = null;
  const domain = reviewDomain({ hooks: { afterPatch: async (api, uid) => {
    if (rivalToken) return;
    // Another correction lands right after ours, before our readback (test-only direct write of a valid r2).
    const ours = api.node(uid).days[D];
    rivalToken = 'set';
    const r2 = { ...structuredClone(ours), revision: 2, revisionToken: `err1:2:${ours.contentHash}`,
      correction: { note: 'x', previousRevision: 1, previousRevisionToken: ours.revisionToken } };
    api.forceWrite(uid, { [`days/${D}`]: r2, [`revisions/${D}/r2`]: r2, [`summaries/${D}`]: { ...api.node(uid).summaries[D], revision: 2, revisionToken: r2.revisionToken } });
  } } });
  const h = reviewHarness({ domain });
  const result = ok((await save(h)).response);
  assert.equal(result.revision, 1);
  assert.equal(result.changed, true);
  assert.equal(result.revisionToken, domain.node().revisions[D].r1.revisionToken);
});

test('a stored head altered outside the model is CONFLICT, never overwritten; a rules refusal with no rival revision is FORBIDDEN', async () => {
  const domain = reviewDomain();
  const h = reviewHarness({ domain });
  ok((await save(h)).response);
  domain.forceWrite(OWNER_UID, { [`days/${D}/facts/reflection`]: 'tampered' });
  const tampered = await save(h, { review: withTasks([{ occurrence: occ('p1'), status: 'partial' }]) });
  assert.equal(refused(tampered.response, 'CONFLICT').details?.reason ?? 'malformed', 'malformed');
  assert.equal(receiptOf(h.infra, tampered.actionId).state, 'conflict');
  refused(await h.handle(reviewQuery('get_execution_review', { date: D })), 'CONFLICT');

  const typedRefusal = reviewDomain();
  typedRefusal.patchExecutionReview = async () => { throw new ApiError('FORBIDDEN', 'ChronaSense account access was refused.', { reason: 'domain-review-write-403' }); };
  const h3 = reviewHarness({ domain: typedRefusal });
  const forbidden = await save(h3);
  refused(forbidden.response, 'FORBIDDEN');
  assert.equal(receiptOf(h3.infra, forbidden.actionId).state, 'rejected', 'nothing was written: a terminal answer');
});

test('N-a (TASK-074 re-review): the zone is the account record\'s, spelled canonically; a respelled stored zone is the same review', async () => {
  const domain = reviewDomain({ rooms: { [OWNER_UID]: { settings: { timezone: 'asia/manila' } } } });
  const h = reviewHarness({ domain });
  const first = ok((await save(h)).response);
  assert.equal(head(domain).timezone, 'Asia/Manila', 'stored and hashed canonically, never as the raw spelling');
  domain.rooms[OWNER_UID].settings.timezone = 'Asia/Manila';
  const again = ok((await save(h)).response);
  assert.deepEqual([again.changed, again.revisionToken], [false, first.revisionToken], 'a retry is unchanged, never CONFLICT');
  assert.equal(patches(domain).length, 1);
  // No request field can name a zone: the parameter keys are exact.
  const smuggled = await save(h, { parameters: { date: D, review: reviewInput(), approval: APPROVAL, timezone: 'America/New_York' } });
  refused(smuggled.response, 'INVALID_INPUT');
});

test('N-c (TASK-074 re-review): a correction keeping a since-deleted or moved bulk-unknown id gets a clear NOT_FOUND at the caller\'s index', async () => {
  const facts = unknownItemIds => withTasks(reviewInput().facts.tasks, { unknownItemIds });
  for (const [change, planState, words] of [
    [item => { item.deleted = true; }, 'tombstoned', /was deleted from that day's plan/],
    [item => { item.deleted = true; item.movedToDayId = `cal1:${D_NEXT}`; }, 'tombstoned', /was moved to another day/],
  ]) {
    const h = reviewHarness();
    const first = ok((await save(h, { review: facts(['p3']) })).response);
    assert.equal(first.reviewState, 'complete');
    change(h.domain.rooms[OWNER_UID].calendarPlans[PLAN].items.find(item => item.id === 'p3'));
    const kept = await correct(h, { review: withTasks(reviewInput().facts.tasks, { unknownItemIds: ['p3'], reflection: 'Edited later.' }), correctionNote: 'later edit', expectedRevision: first.revisionToken });
    const error = refused(kept.response, 'NOT_FOUND');
    assert.match(error.message, words);
    assert.match(error.message, /Remove it from unknownItemIds, or review it as a detailed task/);
    assert.deepEqual([error.details.field, error.details.itemId, error.details.planState], ['review.facts.unknownItemIds.0', 'p3', planState]);
    assert.equal(head(h.domain).revision, 1, 'nothing written');
    // Dropping the id is the fix: the correction applies.
    const fixed = ok((await correct(h, { review: facts([]), correctionNote: 'later edit', expectedRevision: first.revisionToken })).response);
    assert.equal(fixed.revision, 2);
  }
  // The index is the caller's own (the model sorts the list): 'zz' is first as sent, second once sorted.
  const h = reviewHarness();
  const error = refused((await save(h, { review: facts(['zz', 'p3']) })).response, 'NOT_FOUND');
  assert.deepEqual([error.details.field, error.details.itemId, error.details.planState], ['review.facts.unknownItemIds.0', 'zz', 'absent']);
  assert.match(error.message, /is not in that day's plan/);
});

// ── M1 (TASK-076 review): an applied-but-unknown action, superseded before its retry ────────────────────────────────

const revisionReads = domain => domain.calls.filter(call => call[0] === 'revisions').length;
/** A domain whose n-th head read (counted from `failAt()` being set) fails with a transport error. */
function flakyHeads(domain) {
  const read = domain.readExecutionReviewHead;
  const control = { failNext: 0 };
  domain.readExecutionReviewHead = async (...args) => {
    if (control.failNext > 0 && --control.failNext === 0) throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable', { reason: 'domain-review-head-read-network' });
    return read(...args);
  };
  return control;
}
const MISSED = withTasks([{ occurrence: occ('p1'), status: 'missed' }]);
const PARTIAL = withTasks([{ occurrence: occ('p1'), status: 'partial' }]);

test('M1 save: applied, answer lost, superseded by another session, then retried -> applied with supersededBy, never a refusal', async () => {
  const hooks = { failHeadRead: 2 }; // the first save's readback fails after its PATCH committed r1
  const domain = reviewDomain({ hooks });
  const h = reviewHarness({ domain });
  const a = await save(h);
  refused(a.response, 'PENDING_UNKNOWN');
  const r1 = head(domain);
  assert.equal(r1.provenance.actionId, a.actionId, 'A did commit r1');
  const b = ok((await correct(h, { review: PARTIAL, expectedRevision: r1.revisionToken })).response);
  assert.equal(b.revision, 2);
  const writes = patches(domain).length;

  // Read failure first: whether A applied cannot be proven, so the answer is unknown, never CONFLICT.
  hooks.failRevisionsRead = true;
  refused(await h.handle(reviewCommand({ actionId: a.actionId }).request), 'PENDING_UNKNOWN');
  assert.equal(receiptOf(h.infra, a.actionId).state, 'pending_unknown', 'never rejected');
  hooks.failRevisionsRead = false;

  // Found: r1 carries A's action ID and content hash -> applied, superseded by r2. MF-2: no second write by A.
  const retry = ok(await h.handle(reviewCommand({ actionId: a.actionId }).request));
  assert.deepEqual([retry.revision, retry.revisionToken, retry.changed, retry.idempotentReplay, retry.previousRevision],
    [1, r1.revisionToken, true, true, null]);
  assert.deepEqual(retry.supersededBy, { revision: 2, revisionToken: b.revisionToken });
  assert.equal(receiptOf(h.infra, a.actionId).state, 'applied');
  assert.equal(patches(domain).length, writes, 'the retry never writes');
  assert.equal(head(domain).revision, 2, 'the later revision stays the head');
  // The receipt replays the same answer, superseded marker included.
  const replay = ok(await h.handle(reviewCommand({ actionId: a.actionId }).request));
  assert.deepEqual(replay.supersededBy, retry.supersededBy);
  assert.equal(patches(domain).length, writes);
});

test('M1 save: a retried action that never wrote, with another session\'s review now there, is still CONFLICT review-exists', async () => {
  let fail = true;
  const domain = reviewDomain({ hooks: { beforePatch: () => { if (fail) { fail = false; throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable', { reason: 'x' }); } } } });
  const h = reviewHarness({ domain });
  const a = await save(h);
  refused(a.response, 'PENDING_UNKNOWN');
  assert.equal(head(domain), null, 'A wrote nothing');
  const b = ok((await save(h, { review: PARTIAL })).response);
  const error = refused(await h.handle(reviewCommand({ actionId: a.actionId }).request), 'CONFLICT');
  assert.equal(error.details.revisionToken, b.revisionToken);
  assert.equal(receiptOf(h.infra, a.actionId).state, 'rejected', 'no copy of A exists: a definitive answer');
  assert.equal(revisionReads(domain), 1, 'only the takeover reads the revision list');
  assert.equal(head(domain).provenance.actionId, b.actionId);
});

test('M1 correct: applied, answer lost, superseded, then retried -> applied with supersededBy; not written -> STALE_REVISION; unreadable -> unknown', async () => {
  // Found.
  const domain = reviewDomain();
  const control = flakyHeads(domain);
  const h = reviewHarness({ domain });
  const t1 = ok((await save(h)).response).revisionToken;
  assert.equal(revisionReads(domain), 0, 'a first attempt never reads the revision list');
  control.failNext = 2; // A's readback (1 = A's head read before the write)
  const a = await correct(h, { review: MISSED, expectedRevision: t1 });
  refused(a.response, 'PENDING_UNKNOWN');
  const r2 = head(domain);
  assert.equal(r2.provenance.actionId, a.actionId, 'A did commit r2');
  const b = ok((await correct(h, { review: PARTIAL, expectedRevision: r2.revisionToken, correctionNote: 'other session' })).response);
  const writes = patches(domain).length;
  const retryOf = () => h.handle(reviewCommand({ kind: 'execution_review_correct', correctionNote: 'Wake time was 07:05, not 06:05',
    actionId: a.actionId, review: MISSED, expectedRevision: t1 }).request);
  const retry = ok(await retryOf());
  assert.deepEqual([retry.revision, retry.revisionToken, retry.changed, retry.previousRevision], [2, r2.revisionToken, true, 1]);
  assert.deepEqual(retry.supersededBy, { revision: 3, revisionToken: b.revisionToken });
  assert.equal(receiptOf(h.infra, a.actionId).state, 'applied');
  assert.equal(patches(domain).length, writes, 'MF-2: A never writes a second revision');

  // Not found: A's correction never landed, another session corrected meanwhile -> the definitive STALE_REVISION.
  let fail = false;
  const d2 = reviewDomain({ hooks: { beforePatch: () => { if (fail) { fail = false; throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable', { reason: 'x' }); } } } });
  const h2 = reviewHarness({ domain: d2 });
  const s1 = ok((await save(h2)).response).revisionToken;
  fail = true;
  const lost = await correct(h2, { review: MISSED, expectedRevision: s1 });
  refused(lost.response, 'PENDING_UNKNOWN');
  ok((await correct(h2, { review: PARTIAL, expectedRevision: s1, correctionNote: 'other session' })).response);
  const stale = refused(await h2.handle(reviewCommand({ kind: 'execution_review_correct', correctionNote: 'Wake time was 07:05, not 06:05',
    actionId: lost.actionId, review: MISSED, expectedRevision: s1 }).request), 'STALE_REVISION');
  assert.equal(stale.details.revisionToken, head(d2).revisionToken);
  assert.equal(receiptOf(h2.infra, lost.actionId).state, 'rejected');

  // Read failure: the applied-then-superseded case with an unreadable revision list is unknown, never STALE_REVISION.
  const d3 = reviewDomain();
  const c3 = flakyHeads(d3);
  const h3 = reviewHarness({ domain: d3 });
  const u1 = ok((await save(h3)).response).revisionToken;
  c3.failNext = 2;
  const a3 = await correct(h3, { review: MISSED, expectedRevision: u1 });
  refused(a3.response, 'PENDING_UNKNOWN');
  ok((await correct(h3, { review: PARTIAL, expectedRevision: head(d3).revisionToken, correctionNote: 'other session' })).response);
  d3.readExecutionReviewRevisions = async () => { throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable', { reason: 'x' }); };
  refused(await h3.handle(reviewCommand({ kind: 'execution_review_correct', correctionNote: 'Wake time was 07:05, not 06:05',
    actionId: a3.actionId, review: MISSED, expectedRevision: u1 }).request), 'PENDING_UNKNOWN');
  assert.equal(receiptOf(h3.infra, a3.actionId).state, 'pending_unknown');
});

test('MF-2 (TASK-075 rework): an action ID never advances a head it already wrote, even with its receipt lost', async () => {
  const domain = reviewDomain();
  const r1 = ok((await save(reviewHarness({ domain }), { actionId: 'act1_00000000-0000-4000-8000-00000000a001' })).response);
  // A second backend with no receipt for that action ID (receipts lost) sends a correction under the SAME action ID.
  const other = reviewHarness({ domain });
  const reuse = await correct(other, { actionId: 'act1_00000000-0000-4000-8000-00000000a001', review: MISSED, expectedRevision: r1.revisionToken });
  assert.equal(patches(domain).length, 2, 'the write was attempted');
  refused(reuse.response, 'FORBIDDEN');
  assert.equal(head(domain).revisionToken, r1.revisionToken, 'the rules (double) kept r1');
  assert.deepEqual(Object.keys(domain.node().revisions[D]), ['r1']);
});

// ── N5 (TASK-076 re-review): a head exists but its revision list cannot prove what was written -> unknown ───────────

test('N5: isRevisionList trusts only a plain object holding the r<n> copy the rules require', () => {
  const copy = { revision: 1 };
  assert.equal(isRevisionList({ r1: copy }, 1), true);
  assert.equal(isRevisionList({ r1: copy, r2: copy }, 2), true);
  for (const [value, n] of [[null, 1], [undefined, 1], ['r1', 1], [[copy, copy], 1], [{}, 1], [{ r2: copy }, 1], [{ r1: null }, 1], [42, 1]]) {
    assert.equal(isRevisionList(value, n), false, JSON.stringify(value));
  }
});

test('N5 takeover: a retry against an existing head with a null/empty/malformed/incomplete revision list is PENDING_UNKNOWN, never a refusal', async () => {
  for (const [label, list] of [['null', () => null], ['string', () => 'x'], ['empty', () => ({})], ['array', copies => Object.values(copies)],
    ['without the head copy', copies => { const { r2, ...rest } = copies; void r2; return rest; }]]) {
    // A applied r1, lost the answer, B corrected to r2; A's retry reads a revision list that cannot prove anything.
    const hooks = { failHeadRead: 2 };
    const domain = reviewDomain({ hooks });
    const h = reviewHarness({ domain });
    const a = await save(h);
    refused(a.response, 'PENDING_UNKNOWN');
    ok((await correct(h, { review: PARTIAL, expectedRevision: head(domain).revisionToken })).response);
    const real = domain.readExecutionReviewRevisions.bind(domain);
    domain.readExecutionReviewRevisions = async (...args) => list(await real(...args));
    const writes = patches(domain).length;
    refused(await h.handle(reviewCommand({ actionId: a.actionId }).request), 'PENDING_UNKNOWN');
    assert.equal(receiptOf(h.infra, a.actionId).state, 'pending_unknown', `${label}: never rejected`);
    assert.equal(patches(domain).length, writes, `${label}: nothing written`);
  }
  // The never-wrote case keeps its definite CONFLICT only when the list is trustworthy; a null list is unknown.
  let fail = true;
  const domain = reviewDomain({ hooks: { beforePatch: () => { if (fail) { fail = false; throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable', { reason: 'x' }); } } } });
  const h = reviewHarness({ domain });
  const a = await save(h);
  refused(a.response, 'PENDING_UNKNOWN');
  ok((await save(h, { review: PARTIAL })).response);
  domain.readExecutionReviewRevisions = async () => null;
  refused(await h.handle(reviewCommand({ actionId: a.actionId }).request), 'PENDING_UNKNOWN');
  assert.equal(receiptOf(h.infra, a.actionId).state, 'pending_unknown');
});

test('N5 readback: a refused write overtaken by two later revisions decides from its r<n> copy; a list without it is unknown', async () => {
  for (const hideCopy of [false, true]) {
    const domain = reviewDomain();
    const other = reviewHarness({ domain });
    let busy = false;
    const patch = domain.patchExecutionReview.bind(domain);
    domain.patchExecutionReview = async (...args) => {
      if (!busy) {
        busy = true; // another session commits r1 and r2 just before this action's r1 PATCH arrives
        const t1 = ok((await save(other, { review: PARTIAL })).response).revisionToken;
        ok((await correct(other, { review: MISSED, expectedRevision: t1, correctionNote: 'other session' })).response);
      }
      return patch(...args);
    };
    if (hideCopy) {
      const real = domain.readExecutionReviewRevisions.bind(domain);
      domain.readExecutionReviewRevisions = async (...args) => { const { r1, ...rest } = (await real(...args)) ?? {}; void r1; return rest; };
    }
    const h = reviewHarness({ domain });
    const a = await save(h);
    if (hideCopy) {
      refused(a.response, 'PENDING_UNKNOWN');
      assert.equal(receiptOf(h.infra, a.actionId).state, 'pending_unknown');
    } else {
      const error = refused(a.response, 'CONFLICT');
      assert.equal(error.details.revisionToken, head(domain).revisionToken, 'r1 is provably another session\'s copy: definite');
    }
    assert.equal(head(domain).revision, 2);
  }
});
