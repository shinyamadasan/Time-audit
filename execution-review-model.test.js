// execution-review-model.test.js — TASK-074: the pure Execution Review Log model.
// Maps to the audit's acceptance tables AT5 (head-only counting), AT6/AT7 (task identity), AT8 (never infer missed;
// missing/incomplete/complete), AT10 (facts vs ai, verbatim reasons), AT12 (Manila dates, overnight attribution),
// AT13 (explicit unknown + pruned wire form), AT17 (batch size), plus purity and adversarial input.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as model from './execution-review-model.js';
import { canonicalize } from './functions/src/canonical-json.js';

const {
  validateReviewInput, buildReviewHead, canonicalReviewHash, canonicalJson, revisionToken, parseRevisionToken,
  taskKeyFor, rootItemIdOf, occurrenceKey, normalizeSeriesKey, deriveReviewState, computeCoverage, projectSummary,
  projectTaskIndex, projectSeriesIndex, headToWire, normalizeWire, buildReviewPatch, decideSave, decideCorrection,
  summarizeRange, validateDateRange, validateReviewDate, taskHistoryPage, parseOffsetInstant, localDateTimeOf,
  normalizeTaskSnapshot, isExecutionReviewError, ExecutionReviewError, headMatches, LIMITS, TASK_STATUSES, ROOT_CAUSES,
  validateCorrectionNote, normalizeHistoryLimit, canonicalByteLength, unknownFactFields,
} = model;

const TZ = 'Asia/Manila';
const DATE = '2026-12-12';
const NOW = Date.parse('2026-12-13T09:00:00+08:00'); // the morning after waking day D: the review of D is still allowed
const ACTION = 'act1_11111111-2222-4333-8444-555555555555';
const PROVENANCE = Object.freeze({ sourceKind: 'chatgpt_plugin', actorRef: 'actor1:abcDEF123_-', actionId: ACTION, capturedAt: '2026-12-12T16:40:12.000Z' });
const APPROVAL = Object.freeze({ approvedByUser: true, approvedVia: 'conversation' });
const U1 = 'u1_aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const U2 = 'u1_aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff';
const occ = (itemId, date = DATE) => ({ store: 'calendar', targetId: `cal1:${date}`, itemId, planDate: date });
const clone = value => JSON.parse(JSON.stringify(value));

function baseReview() {
  return {
    facts: {
      sleep: { plannedBedtime: { localTime: '23:00', dayOffset: 0 }, actualBedtimeAt: '2026-12-13T01:20:00+08:00', actualWakeAt: '2026-12-12T07:05:00+08:00' },
      wakeToPriority: { minutes: 95, basis: 'user_reported' },
      mainPriority: { ref: { store: 'calendar', targetId: `cal1:${DATE}`, itemId: 'api1_main' }, title: 'Ship review audit', status: 'partial', note: 'Got 70% done' },
      reflection: 'Slept late — the morning slipped. 我很累. 🙂',
      obstacles: ['Late start after poor sleep'],
      correctiveActions: ['Lights out 23:00; phone outside bedroom'],
      completeness: 'complete',
      tasks: [
        { occurrence: occ('p_draft'), status: 'missed', scheduledOutcome: 'First draft sent', actualMinutes: 0, userReason: 'I kept answering messages and never opened the doc.', rootCauses: ['unclear_next_action', 'distraction'], correctiveAction: 'Write the first heading before opening chat', disposition: { kind: 'rescheduled', note: 'Moved to Monday via plan_move' } },
        { occurrence: occ('api1_main'), status: 'partial', actualMinutes: 120, plannedMinutes: 180 },
        { occurrence: occ('p_gym'), status: 'completed', seriesKey: 'Morning Workout' },
      ],
      unplanned: [{ id: U1, title: "Fixed partner's laptop", actualMinutes: 40 }],
    },
    ai: {
      summary: 'Sleep debt delayed the priority by ~1.5 h.',
      taskInterpretations: [{ itemId: 'p_draft', suggestedRootCauses: ['procrastination_avoidance'], interpretation: 'Avoidance of an unclear first step.' }],
      recommendations: ['Protect a 30-min no-chat block after wake'],
    },
  };
}

const input = (review = baseReview(), extra = {}) => ({ date: DATE, timezone: TZ, nowMs: NOW, review, approval: APPROVAL, ...extra });
const valid = (review, extra) => validateReviewInput(input(review, extra));

function refused(fn, code, reason, field) {
  try { fn(); } catch (error) {
    assert.ok(isExecutionReviewError(error), `expected an ExecutionReviewError, got ${error}`);
    assert.equal(error.code, code);
    assert.equal(error.reason, reason);
    if (field !== undefined) assert.equal(error.details.field, field);
    return error;
  }
  assert.fail(`expected ${code}/${reason}`);
}

async function refusedAsync(promise, code, reason) {
  await assert.rejects(promise, error => isExecutionReviewError(error) && error.code === code && error.reason === reason);
}

function snapshotsFor(review, overrides = {}) {
  const map = new Map();
  for (const task of review.facts.tasks) {
    map.set(occurrenceKey(task.occurrence), { task: `Title of ${task.occurrence.itemId}`, kind: 'task', when: '09:00', whenDayOffset: 0, whenTz: TZ, durationMinutes: 90, done: false, planState: 'present', ...(overrides[task.occurrence.itemId] || {}) });
  }
  return map;
}
const planItemsFor = (review, extra = []) => [...review.facts.tasks.map(t => ({ itemId: t.occurrence.itemId, done: false })), ...extra];

async function head(review = valid(), options = {}) {
  return buildReviewHead({ review, snapshots: snapshotsFor(review, options.snapshotOverrides), planItems: options.planItems ?? planItemsFor(review), revision: 1, provenance: PROVENANCE, nowMs: NOW, ...options.build });
}

// ── purity + module boundary ─────────────────────────────────────────────────

test('the module is pure: no clock, no Firebase, no DOM, no network, no app import', () => {
  const source = readFileSync(new URL('./execution-review-model.js', import.meta.url), 'utf8');
  for (const forbidden of [/Date\.now\(/, /new Date\(\)/, /firebase/i, /\bfetch\(/, /\bdocument\./, /\bwindow\./, /localStorage/, /performance\.now/]) {
    assert.doesNotMatch(source.replace(/^\s*\/\/.*$/gm, ''), forbidden);
  }
  const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map(m => m[1]).sort();
  assert.deepEqual(imports, ['./personal-day-boundary-model.js', './plan-item-origin.js', './plan-tomorrow-model.js']);
});

test('no served file references the new store or module (AT15 premise: zero startup cost)', () => {
  for (const file of ['index.html', 'storage.js', 'sw.js']) {
    const text = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /executionReviews|execution-review-model/, file);
  }
});

// ── canonical hashing + tokens ───────────────────────────────────────────────

test('canonicalJson matches the backend RFC 8785 canonicalizer exactly', () => {
  const samples = [baseReview(), { b: [1, 2.5, -0, 1e21, 'é '], a: { 'ä': null, z: true, Z: false } }, ['😀', 0.1 + 0.2]];
  for (const sample of samples) assert.equal(canonicalJson(sample), canonicalize(sample));
  assert.throws(() => canonicalJson({ a: undefined }), TypeError);
  assert.throws(() => canonicalJson(Number.NaN), TypeError);
  assert.throws(() => canonicalJson('\ud800'), TypeError);
  assert.throws(() => canonicalJson(new Date(0)), TypeError);
});

test('content hash is stable under reordering of tasks, unplanned items, interpretations and root causes', async () => {
  const a = baseReview();
  const b = baseReview();
  b.facts.tasks.reverse();
  b.facts.tasks[2].rootCauses.reverse();
  b.facts.unplanned = [{ id: U2, title: 'Second' }, ...a.facts.unplanned];
  a.facts.unplanned = [...a.facts.unplanned, { id: U2, title: 'Second' }];
  assert.equal(await canonicalReviewHash(valid(a)), await canonicalReviewHash(valid(b)));
});

test('content hash changes with any approved fact, ai text or approval, and ignores server-derived fields', async () => {
  const base = await canonicalReviewHash(valid());
  const r1 = baseReview(); r1.facts.tasks[0].userReason += '!';
  const r2 = baseReview(); r2.ai.summary = 'Different.';
  const r3 = baseReview(); r3.facts.tasks[1].status = 'completed'; r3.facts.mainPriority.status = 'completed';
  for (const review of [r1, r2, r3]) assert.notEqual(await canonicalReviewHash(valid(review)), base);
  const built = await head();
  assert.equal(await canonicalReviewHash(built), base, 'the head (with taskKey + snapshot) hashes like its input');
  assert.match(base, /^[A-Za-z0-9_-]{43}$/);
});

test('revision tokens round-trip and reject anything malformed', () => {
  const hash = 'A'.repeat(43);
  assert.equal(revisionToken(2, hash), `err1:2:${hash}`);
  assert.deepEqual(parseRevisionToken(`err1:2:${hash}`), { revision: 2, contentHash: hash });
  for (const bad of [null, '', `err1:0:${hash}`, `err1:21:${hash}`, `err1:02:${hash}`, `rev1:2:${hash}`, `err1:2:${hash}x`, `err1:2:${'A'.repeat(42)}+`, 7]) {
    assert.equal(parseRevisionToken(bad), null, String(bad));
  }
  refused(() => revisionToken(0, hash), 'INVALID_INPUT', 'revision-token');
  refused(() => revisionToken(1, 'short'), 'INVALID_INPUT', 'revision-token');
});

// ── task identity (AT6 / AT7) ────────────────────────────────────────────────

test('task key: moves keep the id, carry-overs resolve to their source, legacy carry ids nest', async () => {
  const root = await taskKeyFor({ itemId: 'p123' });
  assert.match(root, model.TASK_KEY_RE);
  assert.equal(await taskKeyFor({ itemId: 'p123', planState: 'relocated', movedToDayId: 'cal1:2026-12-14' }), root, 'a move keeps the item id');
  assert.equal(await taskKeyFor({ itemId: 'ocarry1|cal1:2026-12-11|p123', carriedFromId: 'p123' }), root, 'carriedFromId wins');
  assert.equal(await taskKeyFor({ itemId: 'ocarry1|cal1:2026-12-11|p123' }), root, 'an ocarry1 id without carriedFromId resolves itself');
  assert.equal(await taskKeyFor({ itemId: 'ocarry1|odv1:rev:Asia/Manila:2026-12-11|p123' }), root, 'operational source day ids contain / and :');
  assert.equal(await taskKeyFor({ itemId: 'carry:2026-12-12:carry:2026-12-11:p123' }), root, 'legacy carry ids may nest');
  assert.notEqual(await taskKeyFor({ itemId: 'p124' }), root);
  assert.equal(rootItemIdOf({ itemId: 'bdp1|cap_1' }), 'bdp1|cap_1');
  refused(() => rootItemIdOf({}), 'INVALID_INPUT', 'item-id');
});

test('occurrence keys are unambiguous whatever the ids contain', () => {
  const a = occurrenceKey({ store: 'calendar', targetId: 'cal1:2026-12-12', itemId: 'a","b', planDate: DATE });
  const b = occurrenceKey({ store: 'calendar', targetId: 'cal1:2026-12-12","a', itemId: 'b', planDate: DATE });
  assert.notEqual(a, b);
  assert.deepEqual(JSON.parse(a), ['calendar', 'cal1:2026-12-12', 'a","b', DATE]);
});

test('series keys normalize case/space/separators and refuse anything else', () => {
  assert.equal(normalizeSeriesKey('Morning Workout'), 'morning-workout');
  assert.equal(normalizeSeriesKey('  deep__work  block '), 'deep-work-block');
  assert.equal(normalizeSeriesKey('ｍｏｒｎｉｎｇ'), 'morning', 'NFKC folds full-width letters');
  assert.equal(normalizeSeriesKey(null), null);
  for (const bad of ['a', 'café', 'x/y', 'a.b', '#tag', '-', 'x'.repeat(49), 12, {}]) refused(() => normalizeSeriesKey(bad), 'INVALID_INPUT', 'series-key');
});

test('the same task reviewed on two dates gives two independent index entries under one task key (AT6/AT7)', async () => {
  const d1 = baseReview();
  const h1 = await head(valid(d1));
  const d3 = baseReview();
  const later = '2026-12-14';
  d3.facts.sleep = null;
  d3.facts.mainPriority = null;
  d3.facts.tasks = [{ occurrence: occ('p_draft', later), status: 'completed' }];
  const r3 = validateReviewInput(input(d3, { date: later, nowMs: Date.parse('2026-12-14T22:00:00+08:00') }));
  const h3 = await buildReviewHead({ review: r3, snapshots: snapshotsFor(r3), planItems: planItemsFor(r3), revision: 1, provenance: PROVENANCE, nowMs: Date.parse('2026-12-14T22:00:00+08:00') });
  const k = (await taskKeyFor({ itemId: 'p_draft' }));
  assert.equal(projectTaskIndex(h1)[k].status, 'missed');
  assert.equal(projectTaskIndex(h3)[k].status, 'completed');
  assert.ok(buildReviewPatch(null, h1)[`taskIndex/${k}/${DATE}`]);
  assert.ok(buildReviewPatch(null, h3)[`taskIndex/${k}/${later}`]);
});

test('the snapshot keeps the original title even after the plan item is edited, moved or deleted (AT6)', async () => {
  const review = valid();
  const built = await head(review, { snapshotOverrides: { p_draft: { task: 'Draft proposal', planState: 'relocated', movedToDayId: 'cal1:2026-12-14' } } });
  const draft = built.facts.tasks.find(t => t.occurrence.itemId === 'p_draft');
  assert.equal(draft.snapshot.title, 'Draft proposal');
  assert.equal(draft.snapshot.planState, 'relocated');
  assert.equal(draft.snapshot.movedToDayId, 'cal1:2026-12-14');
  const tomb = await head(review, { snapshotOverrides: { p_draft: { task: 'Draft proposal', deleted: true, planState: 'tombstoned' } } });
  assert.equal(tomb.facts.tasks.find(t => t.occurrence.itemId === 'p_draft').snapshot.planState, 'tombstoned');
  const carried = await head(review, { snapshotOverrides: { p_draft: { carriedFromId: 'p_root', carriedFromDayId: 'cal1:2026-12-11' } } });
  assert.equal(carried.facts.tasks.find(t => t.occurrence.itemId === 'p_draft').taskKey, await taskKeyFor({ itemId: 'p_root' }));
});

test('series index groups distinct items of one habit; series history is separate from task identity', async () => {
  const built = await head();
  const series = projectSeriesIndex(built);
  assert.deepEqual(Object.keys(series), ['morning-workout']);
  const [taskKey] = Object.keys(series['morning-workout']);
  assert.equal(taskKey, await taskKeyFor({ itemId: 'p_gym' }));
  assert.deepEqual(series['morning-workout'][taskKey], { revision: 1, itemId: 'p_gym', status: 'completed' });
});

// ── never infer missed; review state (AT8) ───────────────────────────────────

test('an unreviewed plan item is only listed as unreviewed — never counted as missed (AT8)', async () => {
  const review = valid();
  const built = await head(review, { planItems: [...planItemsFor(review), { itemId: 'p_unchecked', done: false }, { itemId: 'p_done', done: true }] });
  assert.deepEqual(built.coverage.unreviewedItemIds, ['p_done', 'p_unchecked']);
  assert.equal(built.coverage.planItemCount, 5);
  assert.equal(built.coverage.reviewedCount, 3);
  const summary = projectSummary(built);
  assert.equal(summary.counts.missed, 1, 'only the explicitly reviewed missed task');
  assert.equal(summary.counts.unreviewed, 2);
  assert.equal(built.reviewState, 'incomplete', 'unreviewed items keep the review incomplete');
  assert.ok(!built.facts.tasks.some(t => t.occurrence.itemId === 'p_unchecked'));
});

test('review state table: missing / incomplete / complete is computed, never asserted', () => {
  const h = (completeness, unreviewed) => ({ facts: { completeness }, coverage: { unreviewedItemIds: unreviewed } });
  assert.equal(deriveReviewState(null), 'missing');
  assert.equal(deriveReviewState(undefined), 'missing');
  assert.equal(deriveReviewState(h('complete', [])), 'complete');
  assert.equal(deriveReviewState(h('complete', ['p1'])), 'incomplete');
  assert.equal(deriveReviewState(h('partial', [])), 'incomplete');
  assert.equal(deriveReviewState(h(null, [])), 'incomplete', 'unknown completeness is not complete');
  assert.equal(deriveReviewState({ facts: { completeness: 'complete' }, coverage: {} }), 'incomplete', 'unknown coverage is not complete');
  refused(() => valid({ ...baseReview(), reviewState: 'complete' }), 'INVALID_INPUT', 'server-field-in-input', 'review.reviewState');
});

test('coverage reports plan/review disagreements without changing either', () => {
  const tasks = [{ occurrence: { itemId: 'a' }, status: 'missed' }, { occurrence: { itemId: 'b' }, status: 'completed' }, { occurrence: { itemId: 'c' }, status: 'partial' }, { occurrence: { itemId: 'gone' }, status: 'canceled' }];
  const coverage = computeCoverage({ planItems: [{ itemId: 'a', done: true }, { itemId: 'b', done: false }, { itemId: 'c', done: true }, { itemId: 'd' }], tasks });
  assert.deepEqual(coverage, {
    planItemCount: 4, reviewedCount: 3, unreviewedItemIds: ['d'],
    planDisagreements: [{ itemId: 'a', plan: 'done', review: 'missed' }, { itemId: 'b', plan: 'open', review: 'completed' }],
  });
  assert.throws(() => computeCoverage({ planItems: null, tasks }), TypeError);
});

test('all six statuses stay distinguishable through head, summary, index and wire (acceptance: outcomes distinguishable)', async () => {
  const review = baseReview();
  review.facts.mainPriority = null;
  review.ai = null;
  review.facts.tasks = TASK_STATUSES.map((status, i) => ({ occurrence: occ(`p_${i}`), status }));
  const built = await head(valid(review));
  const summary = projectSummary(built);
  for (const status of TASK_STATUSES) assert.equal(summary.counts[status], 1, status);
  const back = normalizeWire(headToWire(built));
  assert.deepEqual(back.record.facts.tasks.map(t => t.status).sort(), [...TASK_STATUSES].sort());
});

// ── facts vs ai; verbatim text (AT10) ────────────────────────────────────────

test('AI-only fields inside facts are refused, and fact fields inside ai are refused (AT10)', () => {
  const cases = [
    [r => { r.facts.summary = 'x'; }, 'ai-field-in-facts', 'review.facts.summary'],
    [r => { r.facts.tasks[0].suggestedRootCauses = ['distraction']; }, 'ai-field-in-facts', 'review.facts.tasks.0.suggestedRootCauses'],
    [r => { r.facts.tasks[0].interpretation = 'x'; }, 'ai-field-in-facts', 'review.facts.tasks.0.interpretation'],
    [r => { r.facts.recommendations = ['x']; }, 'ai-field-in-facts', 'review.facts.recommendations'],
    [r => { r.ai.userReason = 'x'; }, 'fact-field-in-ai', 'review.ai.userReason'],
    [r => { r.ai.taskInterpretations[0].rootCauses = ['distraction']; }, 'fact-field-in-ai', 'review.ai.taskInterpretations.0.rootCauses'],
    [r => { r.ai.taskInterpretations[0].status = 'missed'; }, 'fact-field-in-ai', 'review.ai.taskInterpretations.0.status'],
    [r => { r.ai.reflection = 'x'; }, 'fact-field-in-ai', 'review.ai.reflection'],
    [r => { r.facts.tasks[0].taskKey = 'tk1_x'; }, 'server-field-in-input', 'review.facts.tasks.0.taskKey'],
    [r => { r.facts.tasks[0].snapshot = {}; }, 'server-field-in-input', 'review.facts.tasks.0.snapshot'],
    [r => { r.facts.coverage = {}; }, 'server-field-in-input', 'review.facts.coverage'],
    [r => { r.facts.mood = 'ok'; }, 'unknown-field', 'review.facts.mood'],
  ];
  for (const [mutate, reason, field] of cases) {
    const review = baseReview();
    mutate(review);
    refused(() => valid(review), 'INVALID_INPUT', reason, field);
  }
});

test('the user\'s reasons and reflection are preserved exactly, including Unicode and whitespace (AT10)', async () => {
  const reason = '  Kept answering\tmessages —\r\nnever opened the doc. 🙂 ñ 漢字 ‍  ';
  const review = baseReview();
  review.facts.tasks[0].userReason = reason;
  const built = await head(valid(review));
  const back = normalizeWire(JSON.parse(JSON.stringify(headToWire(built)))).record;
  assert.equal(back.facts.tasks.find(t => t.occurrence.itemId === 'p_draft').userReason, reason);
  assert.equal(back.facts.reflection, baseReview().facts.reflection);
  assert.equal(projectTaskIndex(built)[await taskKeyFor({ itemId: 'p_draft' })].userReason, reason);
});

test('user text is refused, never rewritten: control characters, lone surrogates, blank text, over-long text', () => {
  const at = 'review.facts.tasks.0.userReason';
  const set = value => { const r = baseReview(); r.facts.tasks[0].userReason = value; return r; };
  refused(() => valid(set('a\u0000b')), 'INVALID_INPUT', 'control-character', at);
  refused(() => valid(set('a\u001bb')), 'INVALID_INPUT', 'control-character', at);
  refused(() => valid(set('a\ud800b')), 'INVALID_INPUT', 'invalid-unicode', at);
  refused(() => valid(set('   \n ')), 'INVALID_INPUT', 'empty-text', at);
  refused(() => valid(set(42)), 'INVALID_INPUT', 'type', at);
  const long = refused(() => valid(set('x'.repeat(LIMITS.userReason + 1))), 'DOMAIN_LIMIT', 'text-too-long', at);
  assert.equal(long.details.limit, LIMITS.userReason);
  assert.equal(valid(set('x'.repeat(LIMITS.userReason))).facts.tasks.find(t => t.occurrence.itemId === 'p_draft').userReason.length, LIMITS.userReason);
  assert.doesNotMatch(long.message, /x{5}/, 'messages never echo user text');
});

test('approval must be explicit: approvedByUser === true via a known channel', () => {
  for (const approval of [undefined, null, {}, { approvedByUser: 'true', approvedVia: 'conversation' }, { approvedByUser: false, approvedVia: 'conversation' }, []]) {
    refused(() => validateReviewInput({ ...input(), approval }), 'INVALID_INPUT', 'approval-required');
  }
  refused(() => validateReviewInput({ ...input(), approval: { approvedByUser: true } }), 'INVALID_INPUT', 'required', 'approval.approvedVia');
  refused(() => validateReviewInput({ ...input(), approval: { approvedByUser: true, approvedVia: 'ai' } }), 'INVALID_INPUT', 'enum', 'approval.approvedVia');
  refused(() => validateReviewInput({ ...input(), approval: { ...APPROVAL, by: 'me' } }), 'INVALID_INPUT', 'unknown-field', 'approval.by');
});

// ── vocabularies ─────────────────────────────────────────────────────────────

test('statuses: exactly the six; anything else is refused', () => {
  assert.deepEqual([...TASK_STATUSES], ['completed', 'partial', 'missed', 'intentionally_deferred', 'canceled', 'unknown']);
  for (const status of ['done', 'deferred', 'Missed', '', null, undefined, 1]) {
    const review = baseReview();
    review.facts.tasks[0].status = status;
    refused(() => valid(review), 'INVALID_INPUT', status === null || status === undefined ? 'required' : 'status', 'review.facts.tasks.0.status');
  }
});

test('root causes: optional, multi-valued, the owner\'s list, unique, other_unknown may carry a label', () => {
  assert.deepEqual([...ROOT_CAUSES], ['sleep_recovery', 'distraction', 'competing_priorities', 'interruption', 'unrealistic_planning', 'unclear_next_action', 'missing_dependency', 'procrastination_avoidance', 'illness', 'other_unknown']);
  const with_ = (causes, label) => { const r = baseReview(); r.facts.tasks[0].rootCauses = causes; if (label !== undefined) r.facts.tasks[0].otherLabel = label; return r; };
  const task = r => valid(r).facts.tasks.find(t => t.occurrence.itemId === 'p_draft');
  assert.deepEqual(task(with_(['other_unknown', 'sleep_recovery'], 'family emergency')).rootCauses, ['sleep_recovery', 'other_unknown']);
  assert.equal(task(with_(['other_unknown'], 'family emergency')).otherLabel, 'family emergency');
  assert.equal(task(with_(null)).rootCauses, null, 'a cause is never required');
  assert.deepEqual(task(with_([])).rootCauses, [], 'explicitly none');
  assert.deepEqual(task(with_([...ROOT_CAUSES])).rootCauses, [...ROOT_CAUSES]);
  refused(() => valid(with_(['laziness'])), 'INVALID_INPUT', 'unknown-root-cause', 'review.facts.tasks.0.rootCauses.0');
  refused(() => valid(with_(['distraction', 'distraction'])), 'INVALID_INPUT', 'duplicate-root-cause');
  refused(() => valid(with_(['distraction'], 'x')), 'INVALID_INPUT', 'other-label-without-other');
  refused(() => valid(with_(['other_unknown'], 'x'.repeat(61))), 'DOMAIN_LIMIT', 'text-too-long');
  refused(() => valid(with_('distraction')), 'INVALID_INPUT', 'type');
});

test('disposition, minutes, wake-to-priority and main priority are validated', () => {
  const r = mutate => { const review = baseReview(); mutate(review); return () => valid(review); };
  refused(r(x => { x.facts.tasks[0].disposition = { kind: 'moved' }; }), 'INVALID_INPUT', 'enum');
  refused(r(x => { x.facts.tasks[0].disposition = { note: 'x' }; }), 'INVALID_INPUT', 'required');
  refused(r(x => { x.facts.tasks[0].actualMinutes = -1; }), 'INVALID_INPUT', 'minutes');
  refused(r(x => { x.facts.tasks[0].actualMinutes = 1.5; }), 'INVALID_INPUT', 'minutes');
  refused(r(x => { x.facts.tasks[0].actualMinutes = '30'; }), 'INVALID_INPUT', 'minutes');
  refused(r(x => { x.facts.tasks[0].actualMinutes = 1441; }), 'DOMAIN_LIMIT', 'minutes-too-large');
  refused(r(x => { x.facts.wakeToPriority = { basis: 'user_reported' }; }), 'INVALID_INPUT', 'required');
  refused(r(x => { x.facts.wakeToPriority = { minutes: 5, basis: 'guess' }; }), 'INVALID_INPUT', 'enum');
  refused(r(x => { x.facts.mainPriority = { status: 'completed' }; }), 'INVALID_INPUT', 'main-priority-unidentified');
  refused(r(x => { x.facts.mainPriority.status = 'completed'; }), 'INVALID_INPUT', 'main-priority-status-mismatch', 'review.facts.mainPriority.status');
  refused(r(x => { x.facts.mainPriority.ref.targetId = 'cal1:2026-12-11'; }), 'INVALID_INPUT', 'main-priority-plan-date', 'review.facts.mainPriority.ref.targetId');
  assert.equal(valid((() => { const x = baseReview(); x.facts.mainPriority = { title: 'Free-text priority', status: 'unknown' }; return x; })()).facts.mainPriority.ref, null);
  refused(r(x => { x.facts.completeness = 'done'; }), 'INVALID_INPUT', 'enum');
});

// ── occurrences ──────────────────────────────────────────────────────────────

test('occurrences name an exact plan item on the review date, in any plan store', () => {
  const op = 'odv1:rev_1:Asia/Manila:2026-12-12';
  const ok = store => { const r = baseReview(); r.facts.mainPriority = null; r.facts.tasks = [{ occurrence: store, status: 'completed' }]; r.ai = null; return valid(r).facts.tasks[0].occurrence; };
  assert.equal(ok({ store: 'legacy', targetId: DATE, itemId: 'p1', planDate: DATE }).store, 'legacy');
  assert.equal(ok({ store: 'operational', targetId: op, itemId: 'p1', planDate: DATE }).targetId, op);
  const bad = (occurrence, reason, field) => { const r = baseReview(); r.facts.tasks[0].occurrence = occurrence; refused(() => valid(r), 'INVALID_INPUT', reason, field); };
  bad({ ...occ('p_draft'), planDate: '2026-12-11', targetId: 'cal1:2026-12-11' }, 'occurrence-plan-date', 'review.facts.tasks.0.occurrence.planDate');
  bad({ ...occ('p_draft'), targetId: 'cal1:2026-12-11' }, 'target-plan-date-mismatch');
  bad({ ...occ('p_draft'), store: 'brainDump' }, 'store');
  bad({ ...occ('p_draft'), targetId: '2026-12-12' }, 'target-id');
  bad({ ...occ('p_draft'), itemId: '' }, 'item-id');
  bad({ ...occ('p_draft'), itemId: 'a\nb' }, 'item-id');
  bad({ ...occ('p_draft'), itemId: 'x'.repeat(201) }, 'item-id');
  bad({ ...occ('p_draft'), extra: 1 }, 'unknown-field');
  bad(undefined, 'type');
});

test('one review never lists the same occurrence, item or task twice', async () => {
  const dup = baseReview();
  dup.facts.tasks.push({ occurrence: occ('p_draft'), status: 'completed' });
  refused(() => valid(dup), 'INVALID_INPUT', 'duplicate-occurrence');
  const sameItem = baseReview();
  sameItem.facts.tasks.push({ occurrence: { store: 'legacy', targetId: DATE, itemId: 'p_draft', planDate: DATE }, status: 'completed' });
  refused(() => valid(sameItem), 'INVALID_INPUT', 'duplicate-item-id');
  const twoCarries = baseReview();
  twoCarries.facts.tasks = [{ occurrence: occ('carry:2026-12-11:p_root'), status: 'missed' }, { occurrence: occ('ocarry1|cal1:2026-12-11|p_root'), status: 'completed' }];
  twoCarries.facts.mainPriority = null;
  twoCarries.ai = null;
  await refusedAsync(head(valid(twoCarries)), 'INVALID_INPUT', 'duplicate-task-key');
  const unplanned = baseReview();
  unplanned.facts.unplanned.push({ id: U1, title: 'again' });
  refused(() => valid(unplanned), 'INVALID_INPUT', 'duplicate-unplanned-id');
});

test('a reviewed occurrence without an authoritative plan snapshot is NOT_FOUND', async () => {
  const review = valid();
  const snapshots = snapshotsFor(review);
  snapshots.delete(occurrenceKey(review.facts.tasks[0].occurrence));
  await refusedAsync(buildReviewHead({ review, snapshots, planItems: [], revision: 1, provenance: PROVENANCE, nowMs: NOW }), 'NOT_FOUND', 'occurrence-not-found');
  refused(() => normalizeTaskSnapshot({ task: 'x', planState: 'inactive' }), 'INVALID_INPUT', 'plan-state');
  refused(() => normalizeTaskSnapshot({ task: 'x'.repeat(301), planState: 'present' }), 'DOMAIN_LIMIT', 'snapshot-title-too-long');
  refused(() => normalizeTaskSnapshot(null), 'NOT_FOUND', 'occurrence-not-found');
});

test('unplanned accomplishments need a client id and a title and touch no plan', () => {
  const r = baseReview();
  r.facts.unplanned = [{ id: 'u1_not-a-uuid', title: 'x' }];
  refused(() => valid(r), 'INVALID_INPUT', 'unplanned-id');
  r.facts.unplanned = [{ id: U1 }];
  refused(() => valid(r), 'INVALID_INPUT', 'required', 'review.facts.unplanned.0.title');
  r.facts.unplanned = Array.from({ length: LIMITS.unplanned + 1 }, (_, i) => ({ id: `u1_aaaaaaaa-bbbb-4ccc-8ddd-${String(i).padStart(12, '0')}`, title: 'x' }));
  refused(() => valid(r), 'DOMAIN_LIMIT', 'too-many-items');
  const empty = baseReview();
  empty.facts.unplanned = [];
  assert.deepEqual(valid(empty).facts.unplanned, []);
  const missing = baseReview();
  delete missing.facts.unplanned;
  refused(() => valid(missing), 'INVALID_INPUT', 'required', 'review.facts.unplanned');
});

// ── dates + overnight attribution (AT12) ─────────────────────────────────────

test('the date is explicit: required, real, never in the future, at most 400 days old (Manila)', () => {
  refused(() => validateReviewInput({ ...input(), date: undefined }), 'INVALID_INPUT', 'date-required', 'date');
  refused(() => validateReviewInput({ ...input(), date: '' }), 'INVALID_INPUT', 'date-required', 'date');
  for (const bad of ['2026-02-30', '2026-13-01', '2026-00-10', '2026-12-1', '12/12/2026', '2026-12-12T00:00:00Z', 20261212]) refused(() => validateReviewDate(bad, { timezone: TZ, nowMs: NOW }), 'INVALID_INPUT', 'date');
  // 09:00 Manila on Dec 13 is Dec 13 01:00 UTC: Dec 13 is "today" in Manila, Dec 14 is the future.
  assert.equal(validateReviewDate('2026-12-13', { timezone: TZ, nowMs: NOW }), '2026-12-13');
  refused(() => validateReviewDate('2026-12-14', { timezone: TZ, nowMs: NOW }), 'INVALID_INPUT', 'future-date');
  // The same instant in Los Angeles is still Dec 12 (17:00), so Dec 13 is the future there.
  refused(() => validateReviewDate('2026-12-13', { timezone: 'America/Los_Angeles', nowMs: NOW }), 'INVALID_INPUT', 'future-date');
  assert.equal(validateReviewDate('2025-11-08', { timezone: TZ, nowMs: NOW }), '2025-11-08');
  refused(() => validateReviewDate('2025-11-07', { timezone: TZ, nowMs: NOW }), 'DOMAIN_LIMIT', 'date-too-old');
  refused(() => validateReviewDate(DATE, { timezone: 'Mars/Base', nowMs: NOW }), 'INVALID_INPUT', 'timezone');
  assert.throws(() => validateReviewDate(DATE, { timezone: TZ }), TypeError, 'nowMs is a parameter, never Date.now()');
});

test('a review saved at 00:30 on D+1 for D is valid; a 01:20 bedtime on D+1 is attributed to D (AT12)', () => {
  const at0030 = Date.parse('2026-12-13T00:30:00+08:00');
  const review = baseReview();
  review.facts.sleep = { actualWakeAt: '2026-12-12T07:05:00+08:00', actualBedtimeAt: '2026-12-13T00:25:00+08:00' };
  const normalized = validateReviewInput(input(review, { nowMs: at0030 }));
  assert.equal(normalized.date, DATE);
  assert.deepEqual(normalized.derived, { actualWakeLocal: '2026-12-12T07:05', actualBedtimeLocal: '2026-12-13T00:25' });
  const late = valid();
  assert.equal(late.facts.sleep.actualBedtimeAt, '2026-12-13T01:20:00+08:00');
  assert.equal(late.derived.actualBedtimeLocal, '2026-12-13T01:20');
});

test('waking-day windows: wake on D; bedtime in [D 12:00, D+2 00:00); bedtime after wake; not in the future', () => {
  const sleep = (s, nowMs = Date.parse('2026-12-14T12:00:00+08:00')) => { const r = baseReview(); r.facts.sleep = s; return () => valid(r, { nowMs }); };
  refused(sleep({ actualWakeAt: '2026-12-11T23:30:00+08:00' }), 'INVALID_INPUT', 'wake-outside-waking-day');
  refused(sleep({ actualWakeAt: '2026-12-13T00:10:00+08:00' }), 'INVALID_INPUT', 'wake-outside-waking-day');
  assert.ok(sleep({ actualWakeAt: '2026-12-12T00:00:00+08:00' })());
  assert.ok(sleep({ actualWakeAt: '2026-12-11T16:00:00Z' })(), 'any offset: 16:00Z is 00:00 Manila on D');
  refused(sleep({ actualBedtimeAt: '2026-12-12T11:59:00+08:00' }), 'INVALID_INPUT', 'bedtime-outside-waking-day');
  assert.ok(sleep({ actualBedtimeAt: '2026-12-12T12:00:00+08:00' })());
  assert.ok(sleep({ actualBedtimeAt: '2026-12-13T23:59:00+08:00' })());
  refused(sleep({ actualBedtimeAt: '2026-12-14T00:00:00+08:00' }), 'INVALID_INPUT', 'bedtime-outside-waking-day');
  refused(sleep({ actualWakeAt: '2026-12-12T22:00:00+08:00', actualBedtimeAt: '2026-12-12T21:00:00+08:00' }), 'INVALID_INPUT', 'bedtime-before-wake');
  refused(sleep({ actualBedtimeAt: '2026-12-13T01:20:00+08:00' }, Date.parse('2026-12-13T00:40:00+08:00')), 'INVALID_INPUT', 'future-instant');
  refused(sleep({ plannedBedtime: { localTime: '09:00', dayOffset: 0 } }), 'INVALID_INPUT', 'planned-bedtime-outside-waking-day');
  assert.ok(sleep({ plannedBedtime: { localTime: '00:30', dayOffset: 1 } })());
  refused(sleep({ plannedBedtime: { localTime: '24:00', dayOffset: 1 } }), 'INVALID_INPUT', 'local-time');
  refused(sleep({ plannedBedtime: { localTime: '23:00', dayOffset: 2 } }), 'INVALID_INPUT', 'day-offset');
  assert.equal(valid((() => { const r = baseReview(); r.facts.sleep = {}; return r; })()).facts.sleep, null, 'an all-unknown sleep block is no sleep block');
});

test('instants must be ISO-8601 with an offset; they are canonicalized without changing the instant', () => {
  assert.deepEqual(parseOffsetInstant('2026-12-13T01:20+08:00', 'x'), { iso: '2026-12-13T01:20:00+08:00', ms: Date.parse('2026-12-13T01:20:00+08:00') });
  assert.equal(parseOffsetInstant('2026-12-12T17:20:00.5Z', 'x').iso, '2026-12-12T17:20:00.500+00:00');
  assert.equal(parseOffsetInstant('2026-12-12T17:20:00.000Z', 'x').iso, '2026-12-12T17:20:00+00:00');
  assert.equal(parseOffsetInstant('2026-12-13T01:20:00+08:00', 'x').ms, parseOffsetInstant('2026-12-12T17:20:00Z', 'x').ms);
  for (const bad of ['2026-12-13T01:20:00', '2026-12-13 01:20:00+08:00', '2026-12-13T25:00:00+08:00', '2026-02-30T01:00:00Z', '2026-12-13T01:20:00+15:00', '2026-12-13T01:20:00+08:60', '2026-12-13T01:20:00.1234Z', 'yesterday', 1797138000000]) {
    refused(() => parseOffsetInstant(bad, 'x'), 'INVALID_INPUT', 'instant');
  }
});

test('waking-day windows hold for a DST zone too (America/New_York, 2026-03-08 spring-forward)', () => {
  const tz = 'America/New_York';
  const date = '2026-03-08';
  const nowMs = Date.parse('2026-03-09T12:00:00-04:00');
  const review = baseReview();
  review.facts.tasks = review.facts.tasks.map(t => ({ ...t, occurrence: occ(t.occurrence.itemId, date) }));
  review.facts.mainPriority.ref.targetId = `cal1:${date}`;
  review.facts.sleep = { actualWakeAt: '2026-03-08T03:30:00-04:00', actualBedtimeAt: '2026-03-09T01:00:00-04:00' };
  const normalized = validateReviewInput({ date, timezone: tz, nowMs, review, approval: APPROVAL });
  assert.deepEqual(normalized.derived, { actualWakeLocal: '2026-03-08T03:30', actualBedtimeLocal: '2026-03-09T01:00' });
  review.facts.sleep = { actualWakeAt: '2026-03-08T00:30:00-04:00' }; // = 2026-03-07 23:30 EST, the day before
  refused(() => validateReviewInput({ date, timezone: tz, nowMs, review, approval: APPROVAL }), 'INVALID_INPUT', 'wake-outside-waking-day');
  assert.deepEqual(localDateTimeOf(Date.parse('2026-03-08T07:00:00Z'), tz), { date: '2026-03-08', time: '03:00' });
  assert.deepEqual(localDateTimeOf(Date.parse('2026-12-12T16:00:00Z'), TZ), { date: '2026-12-13', time: '00:00' });
});

// ── explicit unknown + wire form (AT13) ──────────────────────────────────────

test('absent optional fields are materialized as explicit null; [] stays an explicit "none"', () => {
  const r = baseReview();
  r.facts = { tasks: [{ occurrence: occ('p1'), status: 'unknown' }], unplanned: [], obstacles: [] };
  delete r.ai;
  const n = valid(r);
  assert.deepEqual(n.facts, {
    sleep: null, wakeToPriority: null, mainPriority: null, reflection: null, obstacles: [], correctiveActions: null, completeness: null,
    tasks: [{ occurrence: occ('p1'), seriesKey: null, status: 'unknown', scheduledOutcome: null, plannedMinutes: null, actualMinutes: null, userReason: null, rootCauses: null, otherLabel: null, correctiveAction: null, disposition: null }],
    unplanned: [], unknownItemIds: null,
  });
  assert.deepEqual(n.ai, { summary: null, taskInterpretations: null, recommendations: null });
});

test('the RTDB wire form round-trips exactly: pruned nulls come back null, explicit [] comes back [] (AT13)', async () => {
  const r = baseReview();
  r.facts.obstacles = [];
  r.facts.tasks[1].rootCauses = [];
  r.facts.reflection = null;
  r.ai.recommendations = [];
  const built = await head(valid(r));
  const wire = JSON.parse(JSON.stringify(headToWire(built)));
  assert.ok(!('reflection' in wire.facts), 'nulls are pruned on the wire');
  assert.ok(!('obstacles' in wire.facts), 'RTDB cannot store [] either');
  assert.deepEqual(wire.emptyLists.sort(), ['ai.recommendations', 'facts.obstacles', 'facts.tasks.0.rootCauses'].sort());
  const back = normalizeWire(wire);
  assert.equal(back.ok, true);
  assert.deepEqual(back.record, built);
  assert.equal(await canonicalReviewHash(back.record), built.contentHash, 'readback verifies the stored content');
  assert.ok(back.unknownFields.includes('facts.reflection'));
  assert.ok(back.unknownFields.includes('facts.tasks.2.userReason'));
  assert.ok(!back.unknownFields.includes('facts.obstacles'), '[] is an answer, not an unknown');
  assert.deepEqual(unknownFactFields(built.facts), back.unknownFields);
});

test('normalizeWire accepts RTDB object-form arrays, tolerates future vocabulary, refuses malformed records', async () => {
  const built = await head();
  const wire = clone(headToWire(built));
  wire.facts.tasks = Object.fromEntries(wire.facts.tasks.map((task, i) => [String(i), task]));
  wire.facts.tasks['0'].status = 'abandoned_v2';
  wire.facts.tasks['0'].rootCauses = ['burnout_v2'];
  const back = normalizeWire(wire);
  assert.equal(back.ok, true);
  assert.equal(back.record.facts.tasks[0].status, 'abandoned_v2');
  assert.deepEqual(back.record.facts.tasks[0].rootCauses, ['burnout_v2']);
  for (const [mutate, reason] of [
    [w => { w.schemaVersion = 2; }, 'unsupported-schema-version'],
    [w => { w.facts.tasks = 'nope'; }, 'malformed-record'],
    [w => { w.facts.tasks = { 0: w.facts.tasks[0], 2: w.facts.tasks[1] }; }, 'malformed-record'],
    [w => { w.revisionToken = 'err1:3:' + w.contentHash; }, 'malformed-record'],
    [w => { w.contentHash = 'B'.repeat(43); }, 'malformed-record'],
    [w => { delete w.facts.tasks[0].status; }, 'malformed-record'],
    [w => { w.facts.reflection = 42; }, 'malformed-record'],
    [w => { w.date = '2026-13-01'; }, 'malformed-record'],
  ]) {
    const w = clone(headToWire(built));
    mutate(w);
    assert.deepEqual(normalizeWire(w), { ok: false, reason });
  }
  assert.deepEqual(normalizeWire(null), { ok: false, reason: 'malformed-record' });
});

// ── head, revisions, corrections (AT5) ───────────────────────────────────────

test('the head carries revision 1, its token, provenance, approval, coverage and computed state', async () => {
  const built = await head();
  assert.equal(built.schemaVersion, 1);
  assert.equal(built.revision, 1);
  assert.equal(built.revisionToken, `err1:1:${built.contentHash}`);
  assert.equal(built.createdAt, NOW);
  assert.equal(built.updatedAt, NOW);
  assert.equal(built.timezone, TZ);
  assert.deepEqual(built.provenance, PROVENANCE);
  assert.deepEqual(built.approval, APPROVAL);
  assert.equal(built.correction, null);
  assert.equal(built.reviewState, 'complete');
  assert.ok(headMatches(built, built));
  assert.ok(!headMatches({ ...built, revision: 2 }, built));
});

test('provenance and revision chaining are enforced', async () => {
  const review = valid();
  const build = extra => buildReviewHead({ review, snapshots: snapshotsFor(review), planItems: [], revision: 1, provenance: PROVENANCE, nowMs: NOW, ...extra });
  await refusedAsync(build({ provenance: { ...PROVENANCE, actionId: 'act1_nope' } }), 'INVALID_INPUT', 'provenance');
  await refusedAsync(build({ provenance: { ...PROVENANCE, extra: 1 } }), 'INVALID_INPUT', 'provenance');
  await refusedAsync(build({ correctionNote: 'why' }), 'INVALID_INPUT', 'first-revision-is-not-a-correction');
  await refusedAsync(build({ revision: 2 }), 'INVALID_INPUT', 'revision-not-next');
  await refusedAsync(build({ revision: 21 }), 'DOMAIN_LIMIT', 'revision-limit');
  const first = await build();
  await refusedAsync(build({ revision: 2, previousHead: first }), 'INVALID_INPUT', 'required');
  await refusedAsync(build({ revision: 3, previousHead: first, correctionNote: 'x' }), 'INVALID_INPUT', 'revision-not-next');
  assert.equal(validateCorrectionNote('Wake time was 07:05, not 06:05'), 'Wake time was 07:05, not 06:05');
  refused(() => validateCorrectionNote(''), 'INVALID_INPUT', 'empty-text');
});

test('save decisions: create, unchanged on identical content, CONFLICT review-exists otherwise', async () => {
  const built = await head();
  assert.deepEqual(decideSave({ existingHead: null, contentHash: built.contentHash }), { kind: 'create', revision: 1 });
  assert.equal(decideSave({ existingHead: built, contentHash: built.contentHash }).kind, 'unchanged');
  const error = refused(() => decideSave({ existingHead: built, contentHash: 'C'.repeat(43) }), 'CONFLICT', 'review-exists');
  assert.equal(error.details.revisionToken, built.revisionToken);
});

test('a correction is a fenced whole-day replacement: rev 2, r1 kept, index rewritten, nothing double counted (AT5)', async () => {
  const first = await head();
  const corrected = baseReview();
  corrected.facts.tasks = corrected.facts.tasks.filter(t => t.occurrence.itemId !== 'p_gym'); // the gym item was not on the plan after all
  corrected.facts.tasks[0].status = 'intentionally_deferred';
  corrected.facts.sleep.actualWakeAt = '2026-12-12T06:05:00+08:00';
  const review = valid(corrected);
  const hash = await canonicalReviewHash(review);
  const decision = decideCorrection({ existingHead: first, expectedRevision: first.revisionToken, contentHash: hash });
  assert.equal(decision.kind, 'correct');
  assert.equal(decision.revision, 2);
  const later = NOW + 60_000;
  const second = await buildReviewHead({ review, snapshots: snapshotsFor(review), planItems: planItemsFor(review), revision: 2, previousHead: first, correctionNote: 'Wake time was 06:05', provenance: { ...PROVENANCE, actionId: 'act1_11111111-2222-4333-8444-666666666666' }, nowMs: later });
  assert.equal(second.revision, 2);
  assert.equal(second.createdAt, first.createdAt);
  assert.equal(second.updatedAt, later);
  assert.deepEqual(second.correction, { note: 'Wake time was 06:05', previousRevision: 1, previousRevisionToken: first.revisionToken });
  const patch = buildReviewPatch(first, second);
  const gymKey = await taskKeyFor({ itemId: 'p_gym' });
  const draftKey = await taskKeyFor({ itemId: 'p_draft' });
  assert.equal(patch[`taskIndex/${gymKey}/${DATE}`], null, 'a dropped task is removed from the index');
  assert.equal(patch[`seriesIndex/morning-workout/${DATE}/${gymKey}`], null, 'and from its series');
  assert.equal(patch[`taskIndex/${draftKey}/${DATE}`].status, 'intentionally_deferred');
  assert.equal(patch[`taskIndex/${draftKey}/${DATE}`].revision, 2);
  assert.ok(patch[`revisions/${DATE}/r2`]);
  assert.ok(!(`revisions/${DATE}/r1` in patch), 'revision 1 is never rewritten');
  const summary = projectSummary(second);
  assert.equal(summary.counts.missed + summary.counts.intentionally_deferred + summary.counts.partial + summary.counts.completed, 2, 'only the head counts');
});

test('correction decisions: STALE_REVISION, NOT_FOUND, malformed token, unchanged (also on a stale retry), revision cap', async () => {
  const first = await head();
  const other = 'D'.repeat(43);
  refused(() => decideCorrection({ existingHead: first, expectedRevision: `err1:1:${other}`, contentHash: other }), 'STALE_REVISION', 'stale-revision');
  refused(() => decideCorrection({ existingHead: null, expectedRevision: first.revisionToken, contentHash: other }), 'NOT_FOUND', 'review-missing');
  refused(() => decideCorrection({ existingHead: first, expectedRevision: 'rev1:x', contentHash: other }), 'INVALID_INPUT', 'expected-revision');
  assert.equal(decideCorrection({ existingHead: first, expectedRevision: first.revisionToken, contentHash: first.contentHash }).kind, 'unchanged');
  assert.equal(decideCorrection({ existingHead: first, expectedRevision: `err1:1:${other}`, contentHash: first.contentHash }).kind, 'unchanged', 'an already-applied correction retried with its old token writes nothing');
  refused(() => decideCorrection({ existingHead: { ...first, revision: 20, revisionToken: `err1:20:${first.contentHash}` }, expectedRevision: `err1:20:${first.contentHash}`, contentHash: other }), 'DOMAIN_LIMIT', 'revision-limit');
});

test('the patch is ONE multi-path write under executionReviews only — no plan store, no room path (AT9/AT14)', async () => {
  const built = await head();
  const patch = buildReviewPatch(null, built);
  const keys = Object.keys(patch);
  assert.ok(keys.every(key => /^(days|summaries|revisions|taskIndex|seriesIndex)\//.test(key)), keys.join(','));
  assert.ok(keys.every(key => !/[.#$[\]]/.test(key)), 'every segment is a legal RTDB key');
  assert.deepEqual(keys.filter(k => k.startsWith('taskIndex/')).length, 3);
  assert.deepEqual(patch[`days/${DATE}`], patch[`revisions/${DATE}/r1`]);
  assert.deepEqual(normalizeWire(patch[`days/${DATE}`]).record, built);
  const source = readFileSync(new URL('./execution-review-model.js', import.meta.url), 'utf8').replace(/^\s*(\/\/|\/\*\*|\*).*$/gm, '');
  assert.doesNotMatch(source, /rooms\/|calendarPlanFences|planFences|operationalPlanFences|\/shared/);
});

// ── summaries, range reads, history (AT4) ────────────────────────────────────

test('summary projection is compact and complete', async () => {
  const built = await head();
  const summary = projectSummary(built);
  assert.deepEqual(summary, {
    date: DATE, revision: 1, revisionToken: built.revisionToken, reviewState: 'complete',
    counts: { completed: 1, partial: 1, missed: 1, intentionally_deferred: 0, canceled: 0, unknown: 0, unplanned: 1, unreviewed: 0 },
    mainPriorityStatus: 'partial', actualWakeAt: '2026-12-12T07:05:00+08:00', actualBedtimeAt: '2026-12-13T01:20:00+08:00', updatedAt: NOW,
  });
  assert.ok(canonicalByteLength(summary) < 1024);
});

test('a seven-day range read lists every day and names the missing ones — missing is never failure', async () => {
  const built = await head();
  const incomplete = { ...projectSummary(built), date: '2026-12-09', reviewState: 'incomplete' };
  const result = summarizeRange({ fromDate: '2026-12-06', toDate: '2026-12-12', summaries: { [DATE]: pruneWire(projectSummary(built)), '2026-12-09': incomplete, '2026-12-10': { junk: true }, '2026-12-20': incomplete } });
  assert.deepEqual(result.days.map(d => d.date), ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
  assert.deepEqual(result.missingDates, ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-11']);
  assert.deepEqual(result.incompleteDates, ['2026-12-09']);
  assert.deepEqual(result.completeDates, [DATE]);
  assert.deepEqual(result.unreadableDates, ['2026-12-10']);
  assert.equal(result.days[0].state, 'missing');
  assert.ok(!('counts' in result.days[0]), 'a missing day has no zero counts that could read as failure');
  assert.equal(result.days[6].counts.unreviewed, 0, 'pruned zero counts come back as 0');
});

function pruneWire(value) { return model.pruneForWire(value); }

test('ranges are bounded: at most 31 days, ordered, valid dates', () => {
  assert.equal(validateDateRange('2026-12-01', '2026-12-31').length, 31);
  assert.equal(validateDateRange('2026-02-27', '2026-03-02').length, 4);
  refused(() => validateDateRange('2026-12-01', '2027-01-01'), 'DOMAIN_LIMIT', 'range-too-large');
  refused(() => validateDateRange('2026-12-02', '2026-12-01'), 'INVALID_INPUT', 'range-order');
  refused(() => validateDateRange(undefined, '2026-12-01'), 'INVALID_INPUT', 'date-required', 'fromDate');
  refused(() => validateDateRange('2026-12-01', 'tomorrow'), 'INVALID_INPUT', 'date', 'toDate');
});

test('a 31-day range of maximal summaries stays far under the 64 KiB response limit', async () => {
  const built = await head();
  const summaries = {};
  for (const date of validateDateRange('2026-11-12', DATE)) summaries[date] = { ...projectSummary(built), date, counts: Object.fromEntries(Object.keys(projectSummary(built).counts).map(k => [k, 30])) };
  assert.ok(canonicalByteLength(summarizeRange({ fromDate: '2026-11-12', toDate: DATE, summaries })) < 32 * 1024);
});

test('task history pages newest-first with a cursor and a hard cap', async () => {
  const taskKey = await taskKeyFor({ itemId: 'p_draft' });
  const index = {};
  for (const date of validateDateRange('2026-12-01', '2026-12-12')) index[date] = { revision: 1, status: 'missed', targetId: `cal1:${date}`, itemId: 'p_draft', title: 'Draft', rootCauses: { 0: 'distraction' } };
  index['not-a-date'] = { revision: 1, status: 'missed' };
  index['2026-11-30'] = { junk: true };
  const page = taskHistoryPage({ taskKey, index, limit: 5 });
  assert.deepEqual(page.entries.map(e => e.date), ['2026-12-12', '2026-12-11', '2026-12-10', '2026-12-09', '2026-12-08']);
  assert.equal(page.nextBeforeDate, '2026-12-08');
  assert.deepEqual(page.entries[0].rootCauses, ['distraction']);
  assert.equal(page.entries[0].userReason, null, 'unknown stays explicit');
  const next = taskHistoryPage({ taskKey, index, limit: 30, beforeDate: page.nextBeforeDate });
  assert.equal(next.entries[0].date, '2026-12-07');
  assert.equal(next.nextBeforeDate, null);
  assert.equal(normalizeHistoryLimit(undefined), 30);
  refused(() => normalizeHistoryLimit(31), 'DOMAIN_LIMIT', 'history-limit');
  refused(() => normalizeHistoryLimit(0), 'INVALID_INPUT', 'limit');
  refused(() => taskHistoryPage({ taskKey: 'p_draft', index }), 'INVALID_INPUT', 'task-key');
  refused(() => taskHistoryPage({ taskKey, index, beforeDate: 'x' }), 'INVALID_INPUT', 'date');
});

// ── size bounds (AT17) ───────────────────────────────────────────────────────

function realisticMaxReview() {
  const review = baseReview();
  review.facts.mainPriority = null;
  review.facts.reflection = 'R'.repeat(1000);
  review.facts.obstacles = Array.from({ length: 5 }, (_, i) => `Obstacle ${i} `.padEnd(120, 'o'));
  review.facts.correctiveActions = Array.from({ length: 5 }, (_, i) => `Action ${i} `.padEnd(120, 'a'));
  review.facts.tasks = Array.from({ length: LIMITS.tasks }, (_, i) => ({
    occurrence: occ(`api1_${String(i).padStart(36, '0')}`), status: TASK_STATUSES[i % 6], scheduledOutcome: 'Outcome '.padEnd(80, 'x'),
    plannedMinutes: 60, actualMinutes: 30, userReason: 'Because '.padEnd(250, 'r'), rootCauses: ['distraction', 'interruption'],
    correctiveAction: 'Next time '.padEnd(100, 'c'), disposition: { kind: 'rescheduled', note: 'Moved '.padEnd(60, 'm') },
  }));
  review.facts.unplanned = Array.from({ length: 5 }, (_, i) => ({ id: `u1_aaaaaaaa-bbbb-4ccc-8ddd-${String(i).padStart(12, '0')}`, title: 'Unplanned '.padEnd(80, 'u'), actualMinutes: 15 }));
  review.ai = { summary: 'S'.repeat(500), taskInterpretations: null, recommendations: ['Rec '.padEnd(150, 'e')] };
  return review;
}

test('a realistic 30-task review with verbatim reasons fits one batch and one head (AT17)', async () => {
  const review = valid(realisticMaxReview());
  const inputBytes = canonicalByteLength(model.canonicalReviewContent(review));
  assert.ok(inputBytes <= LIMITS.inputBytes, `input ${inputBytes} bytes`);
  // The MCP batch is the submitted review plus a small envelope; it must stay under the backend's 64 KiB body cap.
  const envelope = { contractVersion: 1, kind: 'execution_review_save', actionId: ACTION, capturedAt: PROVENANCE.capturedAt, parameters: { date: DATE, review: realisticMaxReview(), approval: APPROVAL } };
  assert.ok(new TextEncoder().encode(JSON.stringify(envelope)).length < 64 * 1024);
  const built = await head(review, { snapshotOverrides: Object.fromEntries(review.facts.tasks.map(t => [t.occurrence.itemId, { task: 'T'.repeat(200) }])) });
  assert.ok(canonicalByteLength(built) <= LIMITS.headBytes, `head ${canonicalByteLength(built)} bytes`);
  assert.ok(canonicalByteLength(built) + canonicalByteLength(unknownFactFields(built.facts)) < 60 * 1024, 'room in a 64 KiB read response');
});

test('an oversized review is refused whole with DOMAIN_LIMIT — never truncated', async () => {
  const review = realisticMaxReview();
  for (const task of review.facts.tasks) task.userReason = '理'.repeat(600); // 3 UTF-8 bytes per character
  const error = refused(() => valid(review), 'DOMAIN_LIMIT', 'review-too-large', 'review');
  assert.equal(error.details.limitBytes, LIMITS.inputBytes);
  const tooMany = baseReview();
  tooMany.facts.tasks = Array.from({ length: LIMITS.tasks + 1 }, (_, i) => ({ occurrence: occ(`p${i}`), status: 'unknown' }));
  tooMany.facts.mainPriority = null;
  tooMany.ai = null;
  refused(() => valid(tooMany), 'DOMAIN_LIMIT', 'too-many-items', 'review.facts.tasks');
  const lists = baseReview();
  lists.facts.obstacles = Array.from({ length: 11 }, () => 'x');
  refused(() => valid(lists), 'DOMAIN_LIMIT', 'too-many-items');
});

// ── adversarial input ────────────────────────────────────────────────────────

test('adversarial shapes are refused, not coerced', () => {
  const cases = [
    [() => validateReviewInput(), 'INVALID_INPUT'],
    [() => validateReviewInput({ ...input(), review: null }), 'INVALID_INPUT'],
    [() => validateReviewInput({ ...input(), review: [] }), 'INVALID_INPUT'],
    [() => validateReviewInput({ ...input(), review: { facts: null } }), 'INVALID_INPUT'],
    [() => validateReviewInput({ ...input(), review: { facts: baseReview().facts, extra: 1 } }), 'INVALID_INPUT'],
    [() => validateReviewInput({ ...input(), review: { facts: { ...baseReview().facts, tasks: {} } } }), 'INVALID_INPUT'],
    [() => validateReviewInput({ ...input(), review: JSON.parse('{"facts":{"tasks":[],"unplanned":[],"__proto__":{"x":1}}}') }), 'INVALID_INPUT'],
    [() => validateReviewInput({ ...input(), review: { facts: Object.assign(Object.create({ inherited: 1 }), { tasks: [], unplanned: [] }) } }), 'INVALID_INPUT'],
    [() => validateReviewInput({ ...input(), review: { facts: { tasks: [null], unplanned: [] } } }), 'INVALID_INPUT'],
    [() => validateReviewInput({ ...input(), review: { facts: { tasks: [], unplanned: [], reflection: { toString: () => 'x' } } } }), 'INVALID_INPUT'],
    [() => validateReviewInput({ ...input(), review: { facts: { tasks: [], unplanned: [], obstacles: [null] } } }), 'INVALID_INPUT'],
  ];
  for (const [fn, code] of cases) {
    try { fn(); assert.fail('accepted'); } catch (error) { assert.ok(isExecutionReviewError(error), String(error)); assert.equal(error.code, code); }
  }
  const proto = refused(() => validateReviewInput({ ...input(), review: JSON.parse('{"facts":{"tasks":[],"unplanned":[],"__proto__":{"x":1}}}') }), 'INVALID_INPUT', 'unknown-field');
  assert.equal(proto.details.field, 'review.facts.__proto__');
  assert.equal(Object.prototype.x, undefined, 'no prototype pollution');
});

test('ai interpretations must reference a reviewed task and are canonical', () => {
  const r = baseReview();
  r.ai.taskInterpretations = [{ itemId: 'p_unknown', interpretation: 'x' }];
  refused(() => valid(r), 'INVALID_INPUT', 'interpretation-unknown-item');
  r.ai.taskInterpretations = [{ itemId: 'p_draft' }, { itemId: 'p_draft' }];
  refused(() => valid(r), 'INVALID_INPUT', 'duplicate-interpretation');
  r.ai.taskInterpretations = [{ itemId: 'p_gym', suggestedRootCauses: ['nope'] }];
  refused(() => valid(r), 'INVALID_INPUT', 'unknown-root-cause');
  r.ai = { summary: 'x'.repeat(2001) };
  refused(() => valid(r), 'DOMAIN_LIMIT', 'text-too-long');
});

test('errors are typed, carry Action API codes and safe messages', () => {
  const error = new ExecutionReviewError('CONFLICT', 'review-exists', { field: 'date', details: { revisionToken: 't' } });
  assert.equal(error.name, 'ExecutionReviewError');
  assert.equal(error.message, 'An execution review already exists for this date.');
  assert.deepEqual(error.details, { field: 'date', revisionToken: 't' });
  assert.ok(isExecutionReviewError(error));
  assert.ok(isExecutionReviewError(Object.assign(new Error('x'), { name: 'ExecutionReviewError', code: 'NOT_FOUND' })), 'works across module copies');
  assert.ok(!isExecutionReviewError(new Error('x')));
  assert.throws(() => new ExecutionReviewError('TEAPOT', 'x'), /unknown execution review error code/);
  const backendCodes = readFileSync(new URL('./functions/src/errors.js', import.meta.url), 'utf8');
  for (const code of model.EXECUTION_REVIEW_ERROR_CODES) assert.match(backendCodes, new RegExp(`\\b${code}:`), `${code} is an Action API code`);
});

test('functions/shared carries a byte-identical copy (modulo CRLF)', () => {
  const lf = text => text.replace(/\r\n/g, '\n');
  assert.equal(lf(readFileSync(new URL('./functions/shared/execution-review-model.js', import.meta.url), 'utf8')), lf(readFileSync(new URL('./execution-review-model.js', import.meta.url), 'utf8')));
});

// ── Rework 1 (claude1 review of b7b969b: M1, S1–S4, N1, N2, N5) ─────────────────

test('M1: an operational target id with an impossible month or day is a typed target-id refusal, never a RangeError', () => {
  for (const day of ['2026-13-01', '2026-00-10', '2026-12-32']) {
    const targetId = `odv1:rev:Asia/Manila:${day}`;
    const task = baseReview();
    task.facts.mainPriority = null;
    task.facts.tasks = [{ occurrence: { store: 'operational', targetId, itemId: 'p', planDate: DATE }, status: 'missed' }];
    task.ai = null;
    refused(() => valid(task), 'INVALID_INPUT', 'target-id', 'review.facts.tasks.0.occurrence.targetId');
    const priority = baseReview();
    priority.facts.mainPriority = { ref: { store: 'operational', targetId, itemId: 'p' }, status: 'missed' };
    refused(() => valid(priority), 'INVALID_INPUT', 'target-id', 'review.facts.mainPriority.ref.targetId');
  }
  // a real operational day still resolves to its plan date
  const ok = baseReview();
  ok.facts.mainPriority = null;
  ok.facts.tasks = [{ occurrence: { store: 'operational', targetId: `odv1:rev:Asia/Manila:${DATE}`, itemId: 'p', planDate: DATE }, status: 'missed' }];
  ok.ai = null;
  assert.equal(valid(ok).facts.tasks[0].occurrence.planDate, DATE);
});

test('S1: a 15-hop legacy carry chain (carriedFromId = the IMMEDIATE source) keeps ONE task key and stays reviewable', async () => {
  const root = await taskKeyFor({ itemId: 'p_1733900000000_k3x9' });
  let previous = 'p_1733900000000_k3x9';
  for (let hop = 1; hop <= 15; hop += 1) {
    const itemId = `carry:2026-11-${String(10 + hop).padStart(2, '0')}:${previous}`;
    assert.equal(await taskKeyFor({ itemId, carriedFromId: previous }), root, `hop ${hop} with carriedFromId`);
    assert.equal(await taskKeyFor({ itemId }), root, `hop ${hop} from the id alone`);
    previous = itemId;
  }
  // the 15th hop is reviewable end to end: validate, snapshot (carriedFromId as long as the 14th id), head, wire
  const r = baseReview();
  r.facts.mainPriority = null;
  r.facts.tasks = [{ occurrence: occ(previous), status: 'missed' }];
  r.ai = null;
  const n = valid(r);
  assert.ok(previous.length > 200 && previous.length <= LIMITS.chainedItemId, `id length ${previous.length}`);
  const h = await head(n, { snapshotOverrides: { [previous]: { carriedFromId: previous.slice(previous.indexOf(':', 6) + 1) } } });
  assert.equal(h.facts.tasks[0].taskKey, root);
  const back = normalizeWire(clone(headToWire(h)));
  assert.equal(back.ok, true);
  assert.deepEqual(back.record, h);
});

test('S1: carry unwrapping runs to a fixed point, terminates on hostile nesting, and bounds the root and the raw id', () => {
  assert.equal(rootItemIdOf({ itemId: `${'carry:2026-01-01:'.repeat(40)}p1` }), 'p1');
  assert.equal(rootItemIdOf({ itemId: `carry:2026-01-02:ocarry1|odv1:rev:Asia/Manila:2026-01-01|carry:2026-01-01:p1` }), 'p1');
  assert.equal(rootItemIdOf({ itemId: `ocarry1|odv1:rev:Asia/Manila:2026-01-01|${'carry:2026-01-01:'.repeat(30)}p1` }), 'p1');
  assert.equal(rootItemIdOf({ itemId: 'carry:2026-01-01:carry:2026-01-02:' }), 'carry:2026-01-02:', 'a bare trailing prefix is not unwrapped to empty');
  assert.equal(rootItemIdOf({ itemId: 'ocarry1||' }), 'ocarry1||');
  const started = process.hrtime.bigint();
  assert.equal(rootItemIdOf({ itemId: `${'carry:2026-01-01:'.repeat(50000)}x` }), 'x');
  assert.ok(process.hrtime.bigint() - started < 2_000_000_000n, 'linear, not quadratic');
  const withId = itemId => { const r = baseReview(); r.facts.mainPriority = null; r.ai = null; r.facts.tasks = [{ occurrence: occ(itemId), status: 'missed' }]; return r; };
  refused(() => valid(withId(`carry:2026-12-11:${'x'.repeat(201)}`)), 'INVALID_INPUT', 'item-id', 'review.facts.tasks.0.occurrence.itemId');
  refused(() => valid(withId(`${'carry:2026-12-11:'.repeat(61)}p1`)), 'INVALID_INPUT', 'item-id');
  refused(() => valid(withId('x'.repeat(201))), 'INVALID_INPUT', 'item-id');
  assert.equal(valid(withId('x'.repeat(200))).facts.tasks[0].occurrence.itemId.length, 200);
});

test('S2: with the wake known, the bedtime is at most 24 h after it — the next waking day\'s bedtime is refused', () => {
  const later = Date.parse('2026-12-14T09:00:00+08:00');
  const sleep = (wake, bed) => { const r = baseReview(); r.facts.sleep = { actualWakeAt: wake, actualBedtimeAt: bed }; return r; };
  refused(() => valid(sleep('2026-12-12T07:00:00+08:00', '2026-12-13T23:30:00+08:00'), { nowMs: later }), 'INVALID_INPUT', 'bedtime-too-long-after-wake', 'review.facts.sleep.actualBedtimeAt');
  assert.equal(valid(sleep('2026-12-12T07:00:00+08:00', '2026-12-13T01:30:00+08:00'), { nowMs: later }).derived.actualBedtimeLocal, '2026-12-13T01:30');
  assert.ok(valid(sleep('2026-12-12T07:00:00+08:00', '2026-12-13T07:00:00+08:00'), { nowMs: later }), 'exactly 24 h is allowed');
  refused(() => valid(sleep('2026-12-12T07:00:00+08:00', '2026-12-13T07:00:01+08:00'), { nowMs: later }), 'INVALID_INPUT', 'bedtime-too-long-after-wake');
  refused(() => valid(sleep('2026-12-12T07:00:00+08:00', '2026-12-12T06:59:00+08:00'), { nowMs: later }), 'INVALID_INPUT', 'bedtime-outside-waking-day');
  refused(() => valid(sleep('2026-12-12T13:00:00+08:00', '2026-12-12T12:30:00+08:00'), { nowMs: later }), 'INVALID_INPUT', 'bedtime-before-wake');
});

test('S3: facts.unknownItemIds marks the remaining active items unknown, so a 31+ item day can be complete — never missed', async () => {
  const r = baseReview();
  r.facts.mainPriority = null;
  r.ai = null;
  r.facts.completeness = 'complete';
  r.facts.tasks = Array.from({ length: 30 }, (_, i) => ({ occurrence: occ(`p${String(i).padStart(2, '0')}`), status: 'completed' }));
  const rest = Array.from({ length: 90 }, (_, i) => `r${String(i).padStart(3, '0')}`);
  r.facts.unknownItemIds = [...rest].reverse();
  const n = valid(r);
  assert.deepEqual(n.facts.unknownItemIds, rest, 'canonical order');
  const planItems = [...n.facts.tasks.map(t => ({ itemId: t.occurrence.itemId, done: true })), ...rest.map(itemId => ({ itemId, done: true }))];
  const h = await head(n, { planItems });
  assert.equal(h.coverage.planItemCount, 120);
  assert.equal(h.coverage.reviewedCount, 120);
  assert.deepEqual(h.coverage.unreviewedItemIds, []);
  assert.deepEqual(h.coverage.planDisagreements, [], 'unknown never disagrees with a done checkbox');
  assert.equal(h.reviewState, 'complete');
  const summary = projectSummary(h);
  assert.equal(summary.counts.unknown, 90);
  assert.equal(summary.counts.missed, 0, 'never inferred missed');
  assert.equal(Object.keys(projectTaskIndex(h)).length, 30, 'bulk-unknown items have no snapshot and no history entry');
  // the unknown list is user content: it is hashed, and it round-trips the wire, including []
  const without = clone(r); delete without.facts.unknownItemIds;
  assert.notEqual(await canonicalReviewHash(n), await canonicalReviewHash(valid(without)));
  assert.deepEqual(normalizeWire(clone(headToWire(h))).record, h);
  const none = clone(r); none.facts.unknownItemIds = [];
  const hNone = await head(valid(none), { planItems: planItemsFor(valid(none)) });
  assert.ok(headToWire(hNone).emptyLists.includes('facts.unknownItemIds'));
  assert.deepEqual(normalizeWire(clone(headToWire(hNone))).record.facts.unknownItemIds, []);
  assert.ok(!normalizeWire(clone(headToWire(hNone))).unknownFields.includes('facts.unknownItemIds'));
  // still a partial review when an active item is neither detailed nor marked unknown
  const partial = await head(n, { planItems: [...planItems, { itemId: 'late_add' }] });
  assert.deepEqual(partial.coverage.unreviewedItemIds, ['late_add']);
  assert.equal(partial.reviewState, 'incomplete');
});

test('S3: unknownItemIds is bounded, unique, disjoint from detailed tasks, active in the plan, and a fact', async () => {
  const withIds = ids => { const r = baseReview(); r.facts.unknownItemIds = ids; return r; };
  refused(() => valid(withIds(Array.from({ length: LIMITS.unknownItems + 1 }, (_, i) => `q${i}`))), 'DOMAIN_LIMIT', 'too-many-items', 'review.facts.unknownItemIds');
  refused(() => valid(withIds(['q1', 'q1'])), 'INVALID_INPUT', 'duplicate-unknown-item-id');
  refused(() => valid(withIds(['q1', 'p_gym'])), 'INVALID_INPUT', 'unknown-item-also-detailed', 'review.facts.unknownItemIds.1');
  refused(() => valid(withIds(['ok', ''])), 'INVALID_INPUT', 'item-id', 'review.facts.unknownItemIds.1');
  refused(() => valid(withIds('q1')), 'INVALID_INPUT', 'type');
  const ai = baseReview(); ai.ai.unknownItemIds = ['q1'];
  refused(() => valid(ai), 'INVALID_INPUT', 'fact-field-in-ai', 'review.ai.unknownItemIds');
  const n = valid(withIds(['q1', 'q_gone']));
  await refusedAsync(head(n, { planItems: [...planItemsFor(n), { itemId: 'q1' }] }), 'NOT_FOUND', 'unknown-item-not-active');
  // the main priority, when marked unknown in bulk, must say unknown
  const prio = withIds(['q_main']);
  prio.facts.mainPriority = { ref: { store: 'calendar', targetId: `cal1:${DATE}`, itemId: 'q_main' }, status: 'partial' };
  refused(() => valid(prio), 'INVALID_INPUT', 'main-priority-status-mismatch');
  prio.facts.mainPriority.status = 'unknown';
  assert.equal(valid(prio).facts.mainPriority.status, 'unknown');
  // size bounds still hold: 120 long chained ids blow the 30 KiB input cap and are refused whole
  const big = withIds(Array.from({ length: LIMITS.unknownItems }, (_, i) => `${'carry:2026-12-11:'.repeat(30)}q${i}`));
  refused(() => valid(big), 'DOMAIN_LIMIT', 'review-too-large');
});

test('S4: an unknown key is echoed into details.field truncated to 64 characters plus its length — never unbounded', () => {
  const key = 'my private reflection '.repeat(2000);
  const r = baseReview(); r.facts[key] = 1;
  const error = refused(() => valid(r), 'INVALID_INPUT', 'unknown-field');
  assert.equal(error.details.field, `review.facts.${key.slice(0, 64)}…(${key.length} chars)`);
  assert.ok(error.details.field.length < 120);
  assert.ok(!error.message.includes('private'));
  const emoji = `${'a'.repeat(63)}😀tail`;
  const r2 = baseReview(); r2.facts[emoji] = 1;
  const field = refused(() => valid(r2), 'INVALID_INPUT', 'unknown-field').details.field;
  assert.equal(field, `review.facts.${'a'.repeat(63)}…(${emoji.length} chars)`, 'a surrogate pair is never split');
  const short = baseReview(); short.facts.bogus = 1;
  refused(() => valid(short), 'INVALID_INPUT', 'unknown-field', 'review.facts.bogus');
});

test('N1/N2: the content hash binds the date and the zone — no shared token across days, no silent "unchanged" across zones', async () => {
  const empty = { facts: { tasks: [], unplanned: [], completeness: 'complete' } };
  const onDay = date => validateReviewInput({ date, timezone: TZ, nowMs: NOW, review: clone(empty), approval: APPROVAL });
  const build = review => buildReviewHead({ review, snapshots: new Map(), planItems: [], revision: 1, provenance: PROVENANCE, nowMs: NOW });
  const a = await build(onDay('2026-12-10'));
  const b = await build(onDay('2026-12-11'));
  assert.notEqual(a.revisionToken, b.revisionToken);
  const other = validateReviewInput({ date: '2026-12-11', timezone: TZ, nowMs: NOW, review: { facts: { tasks: [], unplanned: [], completeness: 'partial' } }, approval: APPROVAL });
  refused(() => decideCorrection({ existingHead: b, expectedRevision: a.revisionToken, contentHash: '' }), 'STALE_REVISION', 'stale-revision');
  assert.equal(decideCorrection({ existingHead: b, expectedRevision: b.revisionToken, contentHash: await canonicalReviewHash(other) }).kind, 'correct');
  const r = { facts: { tasks: [], unplanned: [], sleep: { actualWakeAt: '2026-12-12T07:00:00+08:00' } } };
  const manila = validateReviewInput({ date: DATE, timezone: TZ, nowMs: NOW, review: clone(r), approval: APPROVAL });
  const tokyo = validateReviewInput({ date: DATE, timezone: 'Asia/Tokyo', nowMs: NOW, review: clone(r), approval: APPROVAL });
  const manilaHead = await build(manila);
  assert.notEqual(await canonicalReviewHash(manila), await canonicalReviewHash(tokyo));
  assert.equal(decideSave({ existingHead: manilaHead, contentHash: await canonicalReviewHash(manila) }).kind, 'unchanged');
  const tokyoHash = await canonicalReviewHash(tokyo);
  refused(() => decideSave({ existingHead: manilaHead, contentHash: tokyoHash }), 'CONFLICT', 'review-exists', 'date');
});

test('N5: every head records the root-cause vocabulary version it was validated against, and it survives the wire', async () => {
  const h = await head();
  assert.equal(h.rootCauseVocabularyVersion, model.ROOT_CAUSE_VOCABULARY_VERSION);
  assert.equal(normalizeWire(clone(headToWire(h))).record.rootCauseVocabularyVersion, 1);
  const forged = baseReview(); forged.rootCauseVocabularyVersion = 2;
  refused(() => valid(forged), 'INVALID_INPUT', 'server-field-in-input', 'review.rootCauseVocabularyVersion');
});
