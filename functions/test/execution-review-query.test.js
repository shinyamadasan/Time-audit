// TASK-076 — get_execution_review / get_execution_reviews / get_task_review_history through the real Action API pipeline.
// Mapped to the owner's acceptance tests: AT3 exact date (+ explicit unknowns), AT4 ranges with missing days (bounded),
// AT6/AT7 history across reschedule / delete / carry-over, AT13 unknown vs absent, and the 64 KiB response rule
// (the review is never cut; the read-only app Day Review echo is omitted with a marker when it does not fit).
import test from 'node:test';
import assert from 'node:assert/strict';

import { addCalendarDays } from '../shared/plan-tomorrow-model.js';
import { canonicalByteLength, taskKeyFor } from '../shared/execution-review-model.js';
import { APP_REVIEW_TEXT_MAX, REVIEW_RESPONSE_BUDGET, appDayReviewEcho, seriesHistoryPage } from '../src/execution-review-query.js';
import { NOW_MS, OWNER } from './support.js';
import { CARRY_ID, D, D_NEXT, D_PREV, PLAN, ZONE, dayPlan, newActionId, occ, reviewCommand, reviewDomain, reviewHarness, reviewInput,
  reviewQuery } from './execution-review-support.js';

const OWNER_UID = OWNER.ownerFirebaseUid;
const ok = response => { assert.equal(response.status, 200, JSON.stringify(response.body).slice(0, 600)); return response.body.result; };
const refused = (response, code) => { assert.equal(response.body.error?.code, code, JSON.stringify(response.body).slice(0, 600)); return response.body.error; };
const withTasks = (tasks, facts = {}) => reviewInput({ facts: { tasks, mainPriority: null, sleep: null, ...facts } });
const save = async (h, options) => ok(await h.handle(reviewCommand(options).request));
const query = (h, kind, parameters, options) => h.handle(reviewQuery(kind, parameters, options));

/** Plans for several consecutive days (each day: p1 + the carry of p0 + a task moved to the next day). */
function weekDomain(dates) {
  const plans = {};
  for (const date of dates) {
    plans[`cal1:${date}`] = { createdAt: 1, timezone: ZONE, items: [
      { id: 'p1', task: `Plan ${date}`, done: false, kind: 'task' },
      { id: 'mv', task: 'Write chapter', done: false, kind: 'task' },
    ] };
  }
  return reviewDomain({ rooms: { [OWNER_UID]: { calendarPlans: { ...dayPlan(), ...plans } } } });
}

test('AT3 get_execution_review: missing is explicit; a present review comes back exactly, with explicit nulls and unknownFields', async () => {
  const h = reviewHarness();
  const missing = ok(await query(h, 'get_execution_review', { date: D }));
  assert.deepEqual({ state: missing.state, review: missing.review, unknownFields: missing.unknownFields }, { state: 'missing', review: null, unknownFields: [] });
  assert.equal(missing.appDayReview.state, 'absent');
  await save(h);
  const read = ok(await query(h, 'get_execution_review', { date: D }));
  assert.equal(read.state, 'incomplete');
  assert.equal(read.review.date, D);
  assert.equal(read.review.facts.reflection, reviewInput().facts.reflection, 'verbatim Unicode text round-trips');
  const p2Index = read.review.facts.tasks.findIndex(task => task.occurrence.itemId === 'p2');
  const p2 = read.review.facts.tasks[p2Index];
  assert.equal(p2.userReason, 'I kept answering messages and never opened the doc.');
  assert.deepEqual(p2.rootCauses, ['distraction', 'unclear_next_action']);
  assert.equal(p2.actualMinutes, null, 'not reported is an explicit null');
  assert.ok(read.unknownFields.includes(`facts.tasks.${p2Index}.actualMinutes`));
  assert.ok(read.unknownFields.includes('facts.wakeToPriority'));
  assert.ok(!read.unknownFields.some(path => path.startsWith(`facts.tasks.${p2Index}.rootCauses`)), 'a reported list is not unknown');
  // AT13: an explicit "unknown" status is a statement, distinct from an absent (unreviewed) item.
  assert.equal(read.review.facts.tasks.find(task => task.status === 'unknown'), undefined);
  assert.deepEqual(read.review.coverage.unreviewedItemIds, ['p3']);
  assert.equal(read.review.ai.summary, 'Distraction cost the morning.', 'AI interpretation is kept apart from facts');
  assert.equal(read.review.facts.summary, undefined);
  assert.equal(read.revisions, undefined, 'no revision list unless asked');
  refused(await query(h, 'get_execution_review', {}), 'INVALID_INPUT');
  refused(await query(h, 'get_execution_review', { date: '2026-02-30' }), 'INVALID_INPUT');
  refused(await query(h, 'get_execution_review', { date: D, includeRevisions: 'all' }), 'INVALID_INPUT');
  refused(await query(h, 'get_execution_review', { date: D, uid: 'x' }), 'INVALID_INPUT');
});

test('AT13 explicit unknown: status unknown and bulk unknownItemIds are statements; nothing unreviewed becomes missed', async () => {
  const h = reviewHarness();
  await save(h, { review: withTasks([{ occurrence: occ('p1'), status: 'unknown' }], { unknownItemIds: ['p2'] }) });
  const read = ok(await query(h, 'get_execution_review', { date: D }));
  assert.equal(read.review.facts.tasks[0].status, 'unknown');
  assert.deepEqual(read.review.facts.unknownItemIds, ['p2']);
  assert.deepEqual(read.review.coverage.unreviewedItemIds.sort(), [CARRY_ID, 'p3'].sort());
  const range = ok(await query(h, 'get_execution_reviews', { fromDate: D, toDate: D }));
  assert.equal(range.days[0].counts.unknown, 2);
  assert.equal(range.days[0].counts.missed, 0);
  assert.equal(range.days[0].counts.unreviewed, 2);
});

test('get_execution_review: the revision list after a correction (numbers, tokens, notes — never old content)', async () => {
  const h = reviewHarness();
  const first = await save(h);
  const second = ok(await h.handle(reviewCommand({ kind: 'execution_review_correct', review: withTasks([{ occurrence: occ('p1'), status: 'partial' }]),
    correctionNote: 'Only partly done', expectedRevision: first.revisionToken }).request));
  const read = ok(await query(h, 'get_execution_review', { date: D, includeRevisions: 'list' }));
  assert.deepEqual(read.revisions.map(entry => [entry.revision, entry.revisionToken, entry.correctionNote]),
    [[1, first.revisionToken, null], [2, second.revisionToken, 'Only partly done']]);
  assert.equal(read.review.revision, 2);
  assert.equal(read.review.correction.previousRevision, 1);
  const none = ok(await query(h, 'get_execution_review', { date: D_PREV, includeRevisions: 'list' }));
  assert.deepEqual(none.revisions, []);
});

test('D5 app Day Review: echoed read-only for the same date, never merged; unavailable or oversize is marked, never fatal', async () => {
  const appReview = { win: 'Shipped it', waste: 'Doomscrolling', avoid: null, tomorrow: 'Start at 8', unloggedOk: true, focusRating: 4,
    reconciliation: 'reviewed_ok', _savedAt: NOW_MS - 1000 };
  const domain = reviewDomain({ rooms: { [OWNER_UID]: { reviews: { [D]: appReview } } } });
  const h = reviewHarness({ domain });
  const echo = ok(await query(h, 'get_execution_review', { date: D })).appDayReview;
  assert.deepEqual(echo, { state: 'present', readOnly: true, win: 'Shipped it', waste: 'Doomscrolling', avoid: null, tomorrow: 'Start at 8',
    unloggedOk: true, focusRating: 4, hasReconciliation: true, savedAt: NOW_MS - 1000 });
  assert.deepEqual(domain.rooms[OWNER_UID].reviews[D], appReview, 'the app record is never written');
  assert.deepEqual(appDayReviewEcho({ win: 'x'.repeat(APP_REVIEW_TEXT_MAX + 1) }), { state: 'omitted', readOnly: true, reason: 'field-too-large' });
  assert.deepEqual(appDayReviewEcho('nonsense'), { state: 'unreadable', readOnly: true });
  const failing = reviewHarness({ domain: reviewDomain({ hooks: { failAppReview: true } }) });
  const read = ok(await query(failing, 'get_execution_review', { date: D }));
  assert.equal(read.state, 'missing');
  assert.deepEqual(read.appDayReview, { state: 'unavailable', readOnly: true });
});

test('64 KiB: a head at its 48 KiB cap with the most unknown fields still reads whole; the echo is omitted (marked) when it no longer fits; a revision list that cannot fit is refused whole', async () => {
  // Worst case for the response: 30 tasks whose every optional fact is unknown (explicit nulls + unknownFields), 300-char
  // snapshot titles and long legacy carry chains, 20 unplanned items — a head just under LIMITS.headBytes.
  const items = Array.from({ length: 30 }, (_, n) => ({ id: `t${String(n).padStart(2, '0')}`, task: 'T'.repeat(300), done: false, kind: 'task',
    carriedFromId: `${`carry:${D_PREV}:`.repeat(29)}root${n}` }));
  const bigEcho = { win: 'w'.repeat(APP_REVIEW_TEXT_MAX), waste: 'w'.repeat(APP_REVIEW_TEXT_MAX), avoid: 'a'.repeat(APP_REVIEW_TEXT_MAX), tomorrow: 't'.repeat(APP_REVIEW_TEXT_MAX) };
  const domain = reviewDomain({ rooms: { [OWNER_UID]: { calendarPlans: { [PLAN]: { createdAt: 1, timezone: ZONE, items } }, reviews: { [D]: bigEcho } } } });
  const h = reviewHarness({ domain });
  const unplanned = Array.from({ length: 20 }, (_, n) => ({ id: `u1_00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`, title: 'U'.repeat(200) }));
  const review = n => ({ facts: { tasks: items.map(item => ({ occurrence: occ(item.id), status: 'unknown' })), unplanned, ...(n ? { completeness: 'partial' } : {}) } });
  let token = (await save(h, { review: review(0) })).revisionToken;
  const read = await query(h, 'get_execution_review', { date: D });
  const result = ok(read);
  assert.ok(read.payload.length <= REVIEW_RESPONSE_BUDGET, `the review alone fits with room for the envelope: ${read.payload.length}`);
  assert.ok(result.unknownFields.length > 300);
  assert.ok(canonicalByteLength(result.review) > 46 * 1024, `the head is near its 48 KiB cap: ${canonicalByteLength(result.review)}`);
  assert.equal(result.review.facts.tasks.length, 30, 'never cut');
  assert.deepEqual(result.appDayReview, { state: 'omitted', readOnly: true, reason: 'response-size' });
  // A small review keeps the same maximal echo whole.
  const small = reviewHarness({ domain: reviewDomain({ rooms: { [OWNER_UID]: { reviews: { [D]: bigEcho } } } }) });
  await save(small);
  const echoed = await query(small, 'get_execution_review', { date: D });
  assert.equal(ok(echoed).appDayReview.win.length, APP_REVIEW_TEXT_MAX);
  // 20 revisions with maximal correction notes: the list cannot fit beside this review, so the read is refused whole.
  for (let n = 2; n <= 20; n++) {
    token = ok(await h.handle(reviewCommand({ kind: 'execution_review_correct', review: { facts: { ...review(1).facts, reflection: `rev ${n}` } },
      correctionNote: `${n}`.padEnd(600, 'n'), expectedRevision: token }).request)).revisionToken;
  }
  const listed = await query(h, 'get_execution_review', { date: D, includeRevisions: 'list' });
  const error = refused(listed, 'DOMAIN_LIMIT');
  assert.equal(error.details.limitBytes, 64 * 1024);
  assert.ok(!listed.payload.includes('nnnnnnnn'), 'nothing partial is returned');
  ok(await query(h, 'get_execution_review', { date: D }));
});

test('AT4 get_execution_reviews: 7 days with gaps names every missing day (never failed); one bounded key-range read', async () => {
  const dates = Array.from({ length: 7 }, (_, n) => addCalendarDays(D, n - 6));
  const domain = weekDomain(dates);
  const h = reviewHarness({ domain });
  await save(h, { date: dates[0], review: withTasks([{ occurrence: occ('p1', dates[0]), status: 'completed' }], { unknownItemIds: ['mv'], completeness: 'complete' }) });
  await save(h, { date: dates[3], review: withTasks([{ occurrence: occ('p1', dates[3]), status: 'missed' }]) });
  await save(h, { date: D, review: withTasks([{ occurrence: occ('p1'), status: 'completed' }]) });
  domain.calls.length = 0;
  const range = ok(await query(h, 'get_execution_reviews', { fromDate: dates[0], toDate: D }));
  assert.deepEqual(domain.calls, [['summaries', dates[0], D]], 'ONE bounded read, no scan');
  assert.deepEqual(range.missingDates, [dates[1], dates[2], dates[4], dates[5]]);
  assert.deepEqual(range.completeDates, [dates[0]]);
  assert.deepEqual(range.incompleteDates, [dates[3], D]);
  assert.deepEqual(range.days.map(day => day.date), dates);
  assert.deepEqual(range.days[1], { date: dates[1], state: 'missing' });
  assert.ok(!JSON.stringify(range).includes('failed'));
  assert.equal(range.days[3].counts.missed, 1);
  assert.ok(!JSON.stringify(range).includes('never opened'), 'range summaries carry counts, not user text');
});

test('AT4 ranges: 31 days is the maximum (32 is DOMAIN_LIMIT before any read); order and dates are explicit', async () => {
  const h = reviewHarness();
  const from = addCalendarDays(D, -30);
  const range = ok(await query(h, 'get_execution_reviews', { fromDate: from, toDate: D }));
  assert.equal(range.days.length, 31);
  assert.equal(range.missingDates.length, 31);
  assert.ok(range && JSON.stringify(range).length < 4096);
  h.domain.calls.length = 0;
  assert.equal(refused(await query(h, 'get_execution_reviews', { fromDate: addCalendarDays(D, -31), toDate: D }), 'DOMAIN_LIMIT').details.reason, 'range-too-large');
  refused(await query(h, 'get_execution_reviews', { fromDate: D, toDate: from }), 'INVALID_INPUT');
  refused(await query(h, 'get_execution_reviews', { fromDate: D }), 'INVALID_INPUT');
  assert.deepEqual(h.domain.calls, [], 'refused before any read');
  // A future range is simply missing (a date is never defaulted or refused for being "today").
  assert.deepEqual(ok(await query(h, 'get_execution_reviews', { fromDate: D_NEXT, toDate: addCalendarDays(D_NEXT, 2) })).missingDates.length, 3);
});

test('AT6/AT7 get_task_review_history: one task across a reschedule, a carry-over and a deletion; newest first; paged', async () => {
  const dates = Array.from({ length: 5 }, (_, n) => addCalendarDays(D, n - 4));
  const domain = weekDomain(dates);
  const h = reviewHarness({ domain });
  // "mv" deferred on day 0, then rescheduled (same id moves) and reviewed again on day 2 and day 4.
  await save(h, { date: dates[0], review: withTasks([{ occurrence: occ('mv', dates[0]), status: 'intentionally_deferred', disposition: { kind: 'rescheduled' } }]) });
  await save(h, { date: dates[2], review: withTasks([{ occurrence: occ('mv', dates[2]), status: 'missed', userReason: 'Too tired', rootCauses: ['sleep_recovery'] }]) });
  await save(h, { date: dates[4], review: withTasks([{ occurrence: occ('mv', dates[4]), status: 'completed' }]) });
  // The plan item is then deleted (and its title edited): history keeps the reviewed snapshots.
  domain.rooms[OWNER_UID].calendarPlans[`cal1:${dates[4]}`].items[1] = { id: 'mv', task: 'Renamed', done: false, kind: 'task', deleted: true };
  const taskKey = await taskKeyFor({ itemId: 'mv' });
  domain.calls.length = 0;
  const page = ok(await query(h, 'get_task_review_history', { taskKey }));
  assert.deepEqual(page.entries.map(entry => [entry.date, entry.status]), [[dates[4], 'completed'], [dates[2], 'missed'], [dates[0], 'intentionally_deferred']]);
  assert.equal(page.entries[1].userReason, 'Too tired');
  assert.equal(page.entries[0].title, 'Write chapter', 'the snapshot title, not the later edit');
  assert.equal(page.nextBeforeDate, null);
  assert.deepEqual(domain.calls.map(call => call[0]), ['taskIndex'], 'one bounded read');
  assert.equal(domain.calls[0][2].limitToLast, 31);
  // Paging: 2 per page, then the rest.
  const first = ok(await query(h, 'get_task_review_history', { taskKey, limit: 2 }));
  assert.deepEqual(first.entries.map(entry => entry.date), [dates[4], dates[2]]);
  assert.equal(first.nextBeforeDate, dates[2]);
  const rest = ok(await query(h, 'get_task_review_history', { taskKey, limit: 2, beforeDate: first.nextBeforeDate }));
  assert.deepEqual(rest.entries.map(entry => entry.date), [dates[0]]);
  assert.equal(rest.nextBeforeDate, null);
  // By plan item id (no target needed for an id that is its own root), and the limit cap.
  assert.equal(ok(await query(h, 'get_task_review_history', { itemId: 'mv' })).entries.length, 3);
  assert.equal(refused(await query(h, 'get_task_review_history', { taskKey, limit: 31 }), 'DOMAIN_LIMIT').details.reason, 'history-limit');
  refused(await query(h, 'get_task_review_history', { taskKey, limit: 0 }), 'INVALID_INPUT');
});

test('get_task_review_history by plan item: carry wrappers unwrap to the source task; an exact target reads carriedFromId', async () => {
  const h = reviewHarness();
  await save(h); // D: the carry of p0 is reviewed as "partial"
  const byCarryId = ok(await query(h, 'get_task_review_history', { itemId: CARRY_ID }));
  const byRoot = ok(await query(h, 'get_task_review_history', { itemId: 'p0' }));
  assert.equal(byCarryId.taskKey, byRoot.taskKey);
  assert.deepEqual(byRoot.entries.map(entry => [entry.date, entry.status, entry.itemId]), [[D, 'partial', CARRY_ID]]);
  const exact = ok(await query(h, 'get_task_review_history', { itemId: CARRY_ID, target: { store: 'calendar', id: PLAN } }));
  assert.equal(exact.taskKey, byRoot.taskKey);
  refused(await query(h, 'get_task_review_history', { itemId: 'ghost', target: { store: 'calendar', id: PLAN } }), 'NOT_FOUND');
  refused(await query(h, 'get_task_review_history', { taskKey: byRoot.taskKey, itemId: 'p0' }), 'INVALID_INPUT');
  refused(await query(h, 'get_task_review_history', {}), 'INVALID_INPUT');
  refused(await query(h, 'get_task_review_history', { taskKey: 'tk1_short' }), 'INVALID_INPUT');
  refused(await query(h, 'get_task_review_history', { taskKey: byRoot.taskKey, target: { store: 'calendar', id: PLAN } }), 'INVALID_INPUT');
  // An unknown task simply has no entries.
  assert.deepEqual(ok(await query(h, 'get_task_review_history', { itemId: 'never-reviewed' })).entries, []);
});

test('series history: a recurring habit planned as a fresh item each day groups under its series key', async () => {
  const dates = Array.from({ length: 3 }, (_, n) => addCalendarDays(D, n - 2));
  const domain = weekDomain(dates);
  const h = reviewHarness({ domain });
  for (const [n, date] of dates.entries()) {
    await save(h, { date, review: withTasks([{ occurrence: occ('p1', date), status: n === 1 ? 'missed' : 'completed', seriesKey: 'Morning Workout' }]) });
  }
  const series = ok(await query(h, 'get_task_review_history', { seriesKey: 'morning workout' }));
  assert.equal(series.seriesKey, 'morning-workout');
  assert.deepEqual(series.entries.map(entry => [entry.date, entry.status]), [[dates[2], 'completed'], [dates[1], 'missed'], [dates[0], 'completed']]);
  const paged = ok(await query(h, 'get_task_review_history', { seriesKey: 'morning-workout', limit: 1 }));
  assert.deepEqual([paged.entries.length, paged.nextBeforeDate], [1, dates[2]]);
  refused(await query(h, 'get_task_review_history', { seriesKey: '!!' }), 'INVALID_INPUT');
  // Whole dates only, and the cursor when more dates remain.
  const index = { '2026-01-03': { a: { revision: 1, status: 'completed' }, b: { revision: 1, status: 'missed' } }, '2026-01-02': { a: { revision: 1, status: 'missed' } }, '2026-01-01': { a: { revision: 1, status: 'missed' } } };
  assert.deepEqual(seriesHistoryPage({ seriesKey: 's', index, limit: 1 }).entries.length, 2);
  assert.equal(seriesHistoryPage({ seriesKey: 's', index, limit: 1 }).nextBeforeDate, '2026-01-03');
});

test('S1 series history: a page never exceeds limit, except a first date that alone holds more (still <= 30)', () => {
  const dayOf = n => `2026-01-${String(n).padStart(2, '0')}`;
  const tasks = count => Object.fromEntries(Array.from({ length: count }, (_, k) => [`tk1_${String(k).padStart(43, '0')}`, { revision: 1, status: 'completed' }]));
  // The reviewer's probe: 5 dates x 3 tasks, limit 4 -> one whole date (3), never 6; the cursor walks every date once.
  const five = Object.fromEntries([1, 2, 3, 4, 5].map(n => [dayOf(n), tasks(3)]));
  const seen = [];
  let beforeDate;
  for (let page = 0; page < 10; page++) {
    const result = seriesHistoryPage({ seriesKey: 's', index: Object.fromEntries(Object.entries(five).filter(([d]) => !beforeDate || d < beforeDate)), limit: 4, beforeDate });
    assert.ok(result.entries.length <= 4, `page ${page} has ${result.entries.length}`);
    seen.push(...result.entries.map(entry => `${entry.date}/${entry.taskKey}`));
    if (!result.nextBeforeDate) break;
    beforeDate = result.nextBeforeDate;
  }
  assert.equal(seen.length, 15);
  assert.equal(new Set(seen).size, 15);
  // Dates that fit are packed whole: 2 + 2 = 4 fills the page exactly; the next date starts the next page.
  const packed = { [dayOf(3)]: tasks(2), [dayOf(2)]: tasks(2), [dayOf(1)]: tasks(1) };
  assert.deepEqual([seriesHistoryPage({ seriesKey: 's', index: packed, limit: 4 }).entries.length, seriesHistoryPage({ seriesKey: 's', index: packed, limit: 4 }).nextBeforeDate], [4, dayOf(2)]);
  // Worst case was 29 + 30 = 59 at limit 30: now 29, and the 30-entry date is the next page on its own.
  const worst = { [dayOf(2)]: tasks(29), [dayOf(1)]: tasks(30) };
  const first = seriesHistoryPage({ seriesKey: 's', index: worst, limit: 30 });
  assert.deepEqual([first.entries.length, first.nextBeforeDate], [29, dayOf(2)]);
  const second = seriesHistoryPage({ seriesKey: 's', index: { [dayOf(1)]: tasks(30) }, limit: 30, beforeDate: dayOf(2) });
  assert.deepEqual([second.entries.length, second.nextBeforeDate], [30, null]);
  // The documented exception: a first date holding more than `limit` is returned whole (the cursor must advance), and
  // an empty or unreadable newer date does not count as the first date.
  const exception = seriesHistoryPage({ seriesKey: 's', index: { [dayOf(3)]: {}, [dayOf(2)]: tasks(30), [dayOf(1)]: tasks(1) }, limit: 4 });
  assert.deepEqual([exception.entries.length, exception.entries[0].date, exception.nextBeforeDate], [30, dayOf(2), dayOf(2)]);
});

test('authorization: every read needs chronasense:read; an unmapped subject reads nothing; reads never write', async () => {
  const h = reviewHarness();
  await save(h);
  const callsBefore = h.domain.calls.length;
  assert.equal(refused(await query(h, 'get_execution_review', { date: D }, { scopes: ['chronasense:review.write'] }), 'FORBIDDEN').details.requiredScope, 'chronasense:read');
  refused(await query(h, 'get_execution_reviews', { fromDate: D, toDate: D }, { subject: 'access-sub-intruder' }), 'FORBIDDEN');
  assert.equal(h.domain.calls.length, callsBefore);
  for (const [kind, parameters] of [['get_execution_review', { date: D, includeRevisions: 'list' }], ['get_execution_reviews', { fromDate: D_PREV, toDate: D }],
    ['get_task_review_history', { itemId: 'p2' }]]) ok(await query(h, kind, parameters));
  assert.ok(h.domain.calls.slice(callsBefore).every(call => call[0] !== 'patch'), 'no read writes');
  assert.equal(h.infra.calls.filter(([op, path]) => op === 'createIfAbsent' && path.startsWith('serverActionReceipts')).length, 1, 'reads create no receipt');
});

test('cross-session: two independent handlers (two sessions) read the same records and tokens', async () => {
  const domain = reviewDomain();
  const sessionA = reviewHarness({ domain });
  const sessionB = reviewHarness({ domain });
  const saved = await save(sessionA);
  const readB = ok(await query(sessionB, 'get_execution_review', { date: D }));
  assert.equal(readB.review.revisionToken, saved.revisionToken);
  const again = await save(sessionB);
  assert.equal(again.changed, false);
  assert.equal(again.revisionToken, saved.revisionToken);
  void newActionId;
});

for (const [label, reconciliation, expected] of [
  ['reviewed_ok', 'reviewed_ok', true], ['left_unknown', 'left_unknown', true],
  ['null', null, false], ['absent', undefined, false], ['unsupported object', { decided: true }, false]
]) {
  test(`D5 app-shaped reconciliation acknowledgment: ${label}`, async () => {
    const appReview = { win: 'Recorded', _savedAt: NOW_MS, ...(reconciliation === undefined ? {} : { reconciliation }) };
    const domain = reviewDomain({ rooms: { [OWNER_UID]: { reviews: { [D]: appReview } } } });
    const h = reviewHarness({ domain });
    const echo = ok(await query(h, 'get_execution_review', { date: D })).appDayReview;
    assert.equal(echo.readOnly, true);
    assert.equal(echo.hasReconciliation, expected);
  });
}
