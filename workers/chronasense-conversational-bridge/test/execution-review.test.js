// TASK-077 — the Execution Review Log through the Worker: five MCP tools, the chronasense:review.write scope, the raised
// body cap for ONE review write, the unknown-write retry shape, schema refusals, and no review text in logs or errors.
// The backend is the real Action API pipeline (functions/src) over the TASK-076 RTDB-shaped review domain double
// (functions/test/execution-review-support.js), whose PATCH is judged as the TASK-075 rules judge it.
// Acceptance: AT17 (a max-size one-batch review fits the Worker and the backend's 64 KiB), AT16 Worker side (no review
// text in logs or error texts), scope challenge behaviour, unknown-write retry shape, existing tools unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, webcrypto } from 'node:crypto';
import { createLocalJWKSet, exportJWK, SignJWT } from 'jose';
import { createMcpHandler } from '@modelcontextprotocol/server';

import { createReadServer, handleMcpRequest, ISSUER, KNOWN_SCOPES, LEARNING_READ_TOOLS, LEARNING_WRITE_TOOLS, MCP_MAX_REQUEST_BODY_BYTES, PLAN_WRITE_SCOPE, READ_SCOPE, READ_TOOLS, RESOURCE,
  REVIEW_MAX_REQUEST_BODY_BYTES, REVIEW_READ_TOOLS, REVIEW_WRITE_SCOPE, REVIEW_WRITE_TOOLS, WRITE_SCOPE, WRITE_TOOLS } from '../src/mcp.js';
import { MAX_REQUEST_BYTES, commandActionApi } from '../src/action-client.js';
import { OAUTH_PROVIDER_CONFIG, handleDefaultRequest } from '../src/index.js';
import { KEY, NOW_MS, OWNER } from '../../../functions/test/support.js';
import { CARRY_ID, D, PLAN, ZONE, dayPlan, occ, reviewDomain, reviewHarness, reviewInput } from '../../../functions/test/execution-review-support.js';
import { LIMITS, canonicalByteLength, canonicalReviewContent, validateReviewInput } from '../../../functions/shared/execution-review-model.js';

const subject = OWNER.ownerSubject;
const env = { CHRONASENSE_OWNER_SUBJECT: subject, CHRONASENSE_ACTION_API_URL: 'https://example.test/v1/query',
  CHRONASENSE_WORKER_HMAC_KEY_ID: 'test-key-1', CHRONASENSE_WORKER_HMAC_KEY_HEX: KEY.toString('hex') };
const nowSeconds = Math.floor(NOW_MS / 1000);
const CAPTURED = new Date(NOW_MS).toISOString();
const APPROVAL = { approvedByUser: true, approvedVia: 'conversation' };
const REVIEW_SCOPES = [READ_SCOPE, REVIEW_WRITE_SCOPE];
const SENTINEL = 'SENTINEL-verbatim-reason-☕-do-not-log';
let sequence = 0;
const newActionId = () => `act1_${(++sequence).toString(16).padStart(8, '0')}-3d4a-4b5c-8d6e-7f8091a2b3c4`;

const ctx = scope => ({
  auth: { token: 'fixture-token', audience: RESOURCE, expiresAt: nowSeconds + 300, scope, userId: subject },
  props: { ownerSubject: subject, resource: RESOURCE, issuer: ISSUER, notBefore: nowSeconds - 1 },
});
const rpc = (method, params) => JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
const post = (body, headers = {}) => new Request('https://localhost/mcp', { method: 'POST',
  headers: { Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json', ...headers }, body });
const call = (name, args) => post(rpc('tools/call', { name, arguments: args }));
async function message(response) {
  const body = await response.text();
  const line = body.split(/\r?\n/).find(value => value.startsWith('data: '));
  return JSON.parse(line ? line.slice(6) : body);
}
const tool = async (name, args, deps, scope = REVIEW_SCOPES) => (await message(await handleMcpRequest(call(name, args), env, deps, ctx(scope)))).result;
const saveArgs = (overrides = {}) => ({ actionId: newActionId(), capturedAt: CAPTURED, date: D, review: reviewInput(), approval: APPROVAL, ...overrides });

/** The real backend behind the Worker's fetch, plus the size of every body the Worker sent it. */
function backend(options = {}) {
  const h = reviewHarness({ domain: reviewDomain(options) });
  const sent = [];
  const fetchVia = async (url, init) => {
    sent.push({ path: new URL(url).pathname, bytes: new TextEncoder().encode(init.body).length, body: init.body });
    const result = await h.handle({ method: init.method, path: new URL(url).pathname,
      rawHeaders: Object.entries(init.headers).flat(), rawBody: new TextEncoder().encode(init.body) });
    return new Response(result.payload, { status: result.status });
  };
  return { h, sent, fetchVia, deps: { nowSeconds, cryptoImpl: webcrypto, now: () => NOW_MS, fetchImpl: fetchVia } };
}

/** Every console channel captured while `fn` runs. */
async function captureConsole(fn) {
  const lines = [];
  const saved = {};
  for (const channel of ['log', 'info', 'warn', 'error', 'debug', 'trace']) {
    saved[channel] = console[channel];
    console[channel] = (...args) => lines.push(args.map(arg => (typeof arg === 'string' ? arg : JSON.stringify(arg) ?? String(arg))).join(' '));
  }
  try { return { value: await fn(), lines }; } finally { Object.assign(console, saved); }
}

// ── tool surface ────────────────────────────────────────────────────────────

test('tools/list: the 11 existing tools are byte-for-byte unchanged and first; five review tools follow with their schemes, then the learning tools', async () => {
  const answer = await message(await handleMcpRequest(post(rpc('tools/list', {})), env, { nowSeconds }, ctx([READ_SCOPE])));
  const tools = answer.result.tools;
  const existing = [...Object.keys(READ_TOOLS), ...Object.keys(WRITE_TOOLS)];
  assert.deepEqual(tools.slice(0, existing.length).map(entry => entry.name), existing);
  // SHA-256 of JSON.stringify(tools/list result.tools) captured on the TASK-076 base (2432477) before any TASK-077 change.
  const snapshot = createHash('sha256').update(JSON.stringify(tools.slice(0, existing.length))).digest('hex');
  assert.equal(snapshot, 'a815781e42384ea11017d61f8dfa9a5bd94ebc47ae97a93afcdd411f24a8ebab', 'existing tool definitions changed');
  const review = Object.fromEntries(tools.slice(existing.length, existing.length + 5).map(entry => [entry.name, entry]));
  // TASK-089: the learning tools come after them (learning.test.js).
  assert.deepEqual(tools.slice(existing.length + 5).map(entry => entry.name), [...Object.keys(LEARNING_READ_TOOLS), ...Object.keys(LEARNING_WRITE_TOOLS)]);
  assert.deepEqual(Object.keys(review), ['get_execution_review', 'get_execution_reviews', 'get_task_review_history', 'execution_review_save', 'execution_review_correct']);
  for (const name of Object.keys(REVIEW_READ_TOOLS)) {
    assert.deepEqual(review[name].securitySchemes, [{ type: 'oauth2', scopes: [READ_SCOPE] }], name);
    assert.deepEqual(review[name]._meta.securitySchemes, review[name].securitySchemes, name);
    assert.deepEqual(review[name].annotations, { readOnlyHint: true, destructiveHint: false, openWorldHint: false }, name);
  }
  for (const name of Object.keys(REVIEW_WRITE_TOOLS)) {
    assert.deepEqual(review[name].securitySchemes, [{ type: 'oauth2', scopes: [READ_SCOPE, REVIEW_WRITE_SCOPE] }], name);
    assert.deepEqual(review[name]._meta.securitySchemes, review[name].securitySchemes, name);
    assert.deepEqual(review[name].annotations, { readOnlyHint: false, destructiveHint: false, openWorldHint: false }, name);
    assert.ok(review[name].inputSchema.required.includes('actionId') && review[name].inputSchema.required.includes('date'), name);
  }
  assert.ok(review.execution_review_correct.inputSchema.required.includes('expectedRevision'));
  assert.ok(review.execution_review_correct.inputSchema.required.includes('correctionNote'));
  // D4: no delete / erase / remove tool for reviews.
  assert.ok(!tools.some(entry => /review/.test(entry.name) && /delete|remove|erase|purge|clear/.test(entry.name)));
});

test('tool descriptions carry the approval, overnight, never-infer-missed, facts-vs-AI, retry and whole-day rules', () => {
  for (const [name, spec] of Object.entries(REVIEW_WRITE_TOOLS)) {
    const text = spec.description;
    assert.match(text, /explicit(ly)? approv/i, `${name}: approval`);
    assert.match(text, /Asia\/Manila/, `${name}: explicit Manila waking day`);
    assert.match(text, /never assumed to be "today"/, `${name}: explicit date`);
    assert.match(text, /D owns its wake and the bedtime that ends it/, `${name}: overnight attribution`);
    assert.match(text, /01:20 bedtime on D\+1 belongs to D/, `${name}: overnight example`);
    if (name.startsWith('execution_review')) assert.match(text, /in the account timezone \(the owner's is Asia\/Manila\)/, `${name}: the account zone, the owner's named (review-077 nit 4)`);
    assert.match(text, /Never infer that an unchecked or unmentioned task was missed: when the user did not say, use status unknown/, `${name}: unknown, not missed`);
    assert.match(text, /userReason is the user's own words verbatim/, `${name}: verbatim reason`);
    assert.match(text, /interpretation, suggested causes and recommendations go in ai, never in facts/, `${name}: facts vs AI`);
    assert.match(text, /retry with the SAME actionId/, `${name}: same action id`);
    assert.match(text, /never resubmit it as a new actionId/, `${name}: never new id`);
    assert.match(text, /verify by reading get_execution_review/, `${name}: readback`);
    assert.match(text, /There is no delete\./, `${name}: no delete`);
  }
  assert.match(REVIEW_WRITE_TOOLS.execution_review_save.description, /ONE batch/);
  assert.match(REVIEW_WRITE_TOOLS.execution_review_save.description, /use execution_review_correct/);
  assert.match(REVIEW_WRITE_TOOLS.execution_review_correct.description, /replaces the WHOLE day review/);
  assert.match(REVIEW_WRITE_TOOLS.execution_review_correct.description, /correctionNote/);
  assert.match(REVIEW_WRITE_TOOLS.execution_review_correct.description, /SAME actionId, capturedAt, expectedRevision and identical parameters/);
  assert.match(REVIEW_READ_TOOLS.get_execution_review.description, /never as missed/);
  assert.match(REVIEW_READ_TOOLS.get_execution_reviews.description, /never a failed or missed day/);
});

test('scopes: review.write is known, advertised in scopesSupported, not added to the connect scopes', () => {
  assert.ok(KNOWN_SCOPES.includes(REVIEW_WRITE_SCOPE));
  assert.ok(OAUTH_PROVIDER_CONFIG.scopesSupported.includes(REVIEW_WRITE_SCOPE));
  assert.deepEqual(OAUTH_PROVIDER_CONFIG.requiredScopes, [READ_SCOPE, PLAN_WRITE_SCOPE], 'connect scopes unchanged (step-up, like Brain Dump)');
});

// ── scope challenge ─────────────────────────────────────────────────────────

test('review writes need read + review.write: every other grant gets the same challenge shape as existing write tools, before the backend', async () => {
  let calls = 0;
  const deps = { nowSeconds, cryptoImpl: webcrypto, commandActionApi: async () => { calls++; throw new Error('must not be called'); },
    queryActionApi: async () => { calls++; throw new Error('must not be called'); } };
  const correctArgs = { ...saveArgs(), correctionNote: 'Wake time was 07:05', expectedRevision: `err1:1:${'A'.repeat(43)}` };
  for (const [name, args] of [['execution_review_save', saveArgs()], ['execution_review_correct', correctArgs]]) {
    for (const scope of [[READ_SCOPE], [READ_SCOPE, PLAN_WRITE_SCOPE], [READ_SCOPE, WRITE_SCOPE, PLAN_WRITE_SCOPE], [REVIEW_WRITE_SCOPE],
      [READ_SCOPE, REVIEW_WRITE_SCOPE, 'chronasense:admin'], [READ_SCOPE, REVIEW_WRITE_SCOPE, REVIEW_WRITE_SCOPE]]) {
      const result = await tool(name, args, deps, scope);
      assert.equal(result.isError, true, `${name} ${scope}`);
      assert.deepEqual(result.content, [{ type: 'text', text: `The ${REVIEW_WRITE_SCOPE} scope is required.` }]);
      assert.deepEqual(result._meta['mcp/www_authenticate'], [`Bearer resource_metadata="${ISSUER}/.well-known/oauth-protected-resource/mcp", error="insufficient_scope", scope="${READ_SCOPE} ${REVIEW_WRITE_SCOPE}"`]);
    }
    // An invalid token is invalid_token, exactly as for every existing tool.
    const expired = (await message(await handleMcpRequest(call(name, args), env, deps, { ...ctx(REVIEW_SCOPES), auth: { ...ctx(REVIEW_SCOPES).auth, expiresAt: nowSeconds } }))).result;
    assert.match(expired._meta['mcp/www_authenticate'][0], /error="invalid_token"/);
  }
  // The same challenge an existing write tool gives, with only the scope name different.
  const plan = await tool('plan_create', { actionId: newActionId(), capturedAt: CAPTURED, target: { store: 'calendar', id: PLAN }, title: 'Gym' }, deps, [READ_SCOPE]);
  const review = await tool('execution_review_save', saveArgs(), deps, [READ_SCOPE]);
  assert.equal(JSON.stringify(review).replaceAll(REVIEW_WRITE_SCOPE, 'X'), JSON.stringify(plan).replaceAll(PLAN_WRITE_SCOPE, 'X'));
  // A review grant never unlocks plan or Brain Dump writes; reads still need the read scope.
  const crossed = await tool('plan_create', { actionId: newActionId(), capturedAt: CAPTURED, target: { store: 'calendar', id: PLAN }, title: 'Gym' }, deps, REVIEW_SCOPES);
  assert.match(crossed._meta['mcp/www_authenticate'][0], /scope="chronasense:read chronasense:plan.write"/);
  const unread = await tool('get_execution_review', { date: D }, deps, [REVIEW_WRITE_SCOPE]);
  assert.match(unread._meta['mcp/www_authenticate'][0], /error="insufficient_scope", scope="chronasense:read"$/);
  assert.equal(calls, 0);
});

test('a review write forwards only review.write and one signed command with verified actor provenance; reads forward only read', async () => {
  const commands = [];
  const queries = [];
  const deps = { nowSeconds, cryptoImpl: webcrypto,
    commandActionApi: async (_env, input) => { commands.push(input); const error = new Error('changed'); error.code = 'STALE_REVISION'; throw error; },
    queryActionApi: async (_env, input) => { queries.push(input); const error = new Error('no'); error.code = 'INVALID_INPUT'; throw error; } };
  const args = { ...saveArgs(), correctionNote: 'Bedtime was 01:20', expectedRevision: `err1:2:${'B'.repeat(43)}` };
  await tool('execution_review_correct', args, deps, [READ_SCOPE, WRITE_SCOPE, PLAN_WRITE_SCOPE, REVIEW_WRITE_SCOPE]);
  assert.equal(commands.length, 1);
  assert.deepEqual(commands[0].scopes, [REVIEW_WRITE_SCOPE], 'never forwards the broader grant');
  assert.deepEqual(commands[0].command, { contractVersion: 1, actionId: args.actionId, kind: 'execution_review_correct',
    parameters: { date: D, review: args.review, approval: APPROVAL, correctionNote: 'Bedtime was 01:20' }, expectedRevision: args.expectedRevision,
    actionProvenance: { version: 1, sourceKind: 'chatgpt_plugin', actionId: args.actionId, actorRef: commands[0].command.actionProvenance.actorRef, capturedAt: CAPTURED } });
  assert.match(commands[0].command.actionProvenance.actorRef, /^actor1:[A-Za-z0-9_-]{43}$/);
  const save = saveArgs();
  await tool('execution_review_save', save, deps);
  assert.equal(commands[1].command.expectedRevision, null, 'a save has no prior state');
  assert.deepEqual(Object.keys(commands[1].command.parameters).sort(), ['approval', 'date', 'review'], 'exactly the backend contract keys');
  await tool('get_execution_review', { date: D, includeRevisions: 'list' }, deps);
  await tool('get_execution_reviews', { fromDate: D, toDate: D }, deps);
  await tool('get_task_review_history', { itemId: 'p1', target: { store: 'calendar', id: PLAN }, limit: 5 }, deps);
  assert.deepEqual(queries.map(query => [query.kind, query.scopes, query.parameters]), [
    ['get_execution_review', [READ_SCOPE], { date: D, includeRevisions: 'list' }],
    ['get_execution_reviews', [READ_SCOPE], { fromDate: D, toDate: D }],
    ['get_task_review_history', [READ_SCOPE], { itemId: 'p1', target: { store: 'calendar', id: PLAN }, limit: 5 }]]);
});

// ── end to end against the real backend ─────────────────────────────────────

test('save -> read -> correct -> history through the real backend; CONFLICT and STALE_REVISION stay definite', async () => {
  const { h, deps } = backend();
  const save = saveArgs();
  const saved = await tool('execution_review_save', save, deps);
  assert.equal(saved.isError, undefined, JSON.stringify(saved));
  const result = saved.structuredContent.result;
  assert.equal(result.revision, 1);
  assert.equal(result.changed, true);
  assert.equal(result.idempotentReplay, false);
  assert.equal(result.reviewState, 'incomplete');
  assert.deepEqual(result.coverage.unreviewedItemIds, ['p3'], 'an unmentioned plan item is unreviewed, never missed');

  const read = (await tool('get_execution_review', { date: D, includeRevisions: 'list' }, deps)).structuredContent.result;
  assert.equal(read.state, 'incomplete');
  assert.equal(read.review.revisionToken, result.revisionToken);
  assert.equal(read.revisions.length, 1);
  assert.equal(read.review.facts.tasks.find(task => task.occurrence.itemId === 'p2').userReason, 'I kept answering messages and never opened the doc.', 'verbatim');

  // A second save with different content is CONFLICT (use correct), definite: no unknown, no retry hint.
  const conflict = await tool('execution_review_save', saveArgs({ review: reviewInput({ facts: { reflection: 'Different.' } }) }), deps);
  assert.equal(conflict.isError, true);
  assert.equal(conflict.structuredContent, undefined);
  assert.match(conflict.content[0].text, /^CONFLICT: .*review-exists/);

  const correction = { ...saveArgs({ review: reviewInput({ facts: { reflection: 'Corrected reflection.' } }) }), correctionNote: 'Fixed the reflection', expectedRevision: result.revisionToken };
  const corrected = (await tool('execution_review_correct', correction, deps)).structuredContent.result;
  assert.equal(corrected.revision, 2);
  assert.equal(corrected.previousRevision, 1);
  const stale = await tool('execution_review_correct', { ...correction, actionId: newActionId(), review: reviewInput({ facts: { reflection: 'Third.' } }) }, deps);
  assert.match(stale.content[0].text, /^STALE_REVISION: /);
  assert.equal(stale.structuredContent, undefined);

  const range = (await tool('get_execution_reviews', { fromDate: D, toDate: D }, deps)).structuredContent.result;
  assert.deepEqual(range.incompleteDates, [D]);
  const taskKey = corrected.taskKeys.find(entry => entry.itemId === 'p2').taskKey;
  const history = (await tool('get_task_review_history', { taskKey }, deps)).structuredContent.result;
  assert.deepEqual(history.entries.map(entry => [entry.date, entry.revision, entry.status]), [[D, 2, 'missed']]);
  const series = (await tool('get_task_review_history', { seriesKey: 'Bike Repair' }, deps)).structuredContent.result;
  assert.equal(series.entries.length, 1);
  const tooLong = await tool('get_execution_reviews', { fromDate: '2026-01-01', toDate: '2026-02-01' }, deps);
  assert.match(tooLong.content[0].text, /^DOMAIN_LIMIT: /);
  assert.equal(h.domain.calls.filter(entry => entry[0] === 'patch').length, 2, 'save + correct; refusals wrote nothing');
});

// ── unknown write ───────────────────────────────────────────────────────────

test('unknown-write: a lost answer after commit names the SAME action, no new id, a readback, and never echoes the review; that retry replays', async () => {
  const { h, deps } = backend();
  let attempts = 0;
  const lossy = { ...deps, fetchImpl: async (url, init) => {
    const response = await deps.fetchImpl(url, init);
    if (new URL(url).pathname === '/v1/command' && ++attempts === 1) throw new DOMException('timed out after commit', 'TimeoutError');
    return response;
  } };
  const args = saveArgs({ review: reviewInput({ facts: { reflection: SENTINEL } }) });
  const first = await tool('execution_review_save', args, lossy);
  assert.equal(first.isError, true);
  assert.deepEqual(first.structuredContent, { outcome: 'unknown', code: 'PENDING_UNKNOWN', mayHaveCommitted: true,
    retry: { actionId: args.actionId, capturedAt: CAPTURED, date: D, sameParameters: true, newActionIdAllowed: false },
    verify: { tool: 'get_execution_review', date: D } });
  assert.match(first.content[0].text, /^PENDING_UNKNOWN: The execution review for \d{4}-\d{2}-\d{2} may already be saved\. Retry with the same actionId, capturedAt and the identical date, review, approval; never a new actionId\. Then verify with get_execution_review/);
  assert.doesNotMatch(JSON.stringify(first), new RegExp(SENTINEL), 'the review is never echoed in an error');
  assert.doesNotMatch(JSON.stringify(first), /(?:use|try|mint|create) a new actionId/i);
  const retry = await tool('execution_review_save', args, lossy);
  assert.equal(retry.isError, undefined, JSON.stringify(retry));
  assert.equal(retry.structuredContent.result.idempotentReplay, true);
  assert.equal(h.domain.calls.filter(entry => entry[0] === 'patch').length, 1, 'one write');
  const read = (await tool('get_execution_review', { date: D }, deps)).structuredContent.result;
  assert.equal(read.review.revisionToken, retry.structuredContent.result.revisionToken, 'readback verifies');

  // A correction's unknown answer also names its expectedRevision; RETRYABLE_TRANSPORT keeps its code.
  const transport = { nowSeconds, cryptoImpl: webcrypto, commandActionApi: async () => { const error = new Error('t'); error.code = 'RETRYABLE_TRANSPORT'; throw error; } };
  const correct = { ...saveArgs(), correctionNote: SENTINEL, expectedRevision: read.review.revisionToken };
  const unknown = await tool('execution_review_correct', correct, transport);
  assert.deepEqual(unknown.structuredContent.retry, { actionId: correct.actionId, capturedAt: CAPTURED, expectedRevision: correct.expectedRevision,
    date: D, sameParameters: true, newActionIdAllowed: false });
  assert.equal(unknown.structuredContent.code, 'RETRYABLE_TRANSPORT');
  assert.match(unknown.content[0].text, /same actionId, capturedAt, expectedRevision and the identical date, review, approval and correctionNote/);
  assert.doesNotMatch(JSON.stringify(unknown), new RegExp(SENTINEL));
  // A malformed success is unknown too (never a guessed success).
  const malformed = await tool('execution_review_save', saveArgs(), { nowSeconds, cryptoImpl: webcrypto,
    commandActionApi: async () => ({ contractVersion: 1, requestId: 'r', kind: 'execution_review_save', result: { revision: 1 }, authority: { authority: 'x', access: 'user_scoped', readAt: 'now' } }) });
  assert.equal(malformed.structuredContent.code, 'PENDING_UNKNOWN');
});

test('a result superseded by a later revision passes the output contract', async () => {
  const response = { contractVersion: 1, requestId: 'r', kind: 'execution_review_save', authority: { authority: 'execution_review_log', access: 'user_scoped', date: D, recordIds: [`days/${D}`], readAt: CAPTURED },
    result: { actionId: 'a', date: D, revision: 1, revisionToken: 't1', reviewState: 'complete', changed: true, previousRevision: null,
      supersededBy: { revision: 2, revisionToken: 't2' }, coverage: { planItemCount: 1, reviewedCount: 1, unreviewedItemIds: [], planDisagreements: [] },
      taskKeys: [], idempotentReplay: true } };
  const result = await tool('execution_review_save', saveArgs(), { nowSeconds, cryptoImpl: webcrypto, commandActionApi: async () => response });
  assert.equal(result.isError, undefined, JSON.stringify(result));
  assert.deepEqual(result.structuredContent.result.supersededBy, { revision: 2, revisionToken: 't2' });
});

// ── AT17: the one-batch review fits ─────────────────────────────────────────

/** A 30-task review of day D whose canonical content is the largest the model accepts (<= LIMITS.inputBytes). */
function maxReview() {
  const items = Array.from({ length: LIMITS.tasks }, (_, index) => ({ id: `t${String(index).padStart(2, '0')}`, task: `Task ${index}`, done: index % 2 === 0, kind: 'task' }));
  const plan = { [PLAN]: { ...dayPlan()[PLAN], items } };
  const reason = 'Verbatim — café ☕ reason. ';
  const build = (reasonLength, reflectionLength) => ({
    facts: {
      sleep: { actualWakeAt: `${D}T07:05:00+08:00`, plannedBedtime: { localTime: '23:00', dayOffset: 0 } },
      completeness: 'complete',
      reflection: 'r'.repeat(reflectionLength) || null,
      tasks: items.map((item, index) => ({ occurrence: occ(item.id), status: index % 3 === 0 ? 'missed' : index % 3 === 1 ? 'completed' : 'unknown',
        userReason: reason.repeat(30).slice(0, reasonLength), rootCauses: index % 3 === 0 ? ['distraction'] : null, actualMinutes: 30 })),
      unplanned: [],
    },
  });
  const size = review => {
    try { return canonicalByteLength(canonicalReviewContent(validateReviewInput({ date: D, timezone: ZONE, nowMs: NOW_MS, review, approval: APPROVAL }))); }
    catch (error) { if (error.reason === 'review-too-large') return error.details.bytes; throw error; }
  };
  let reasonLength = LIMITS.userReason;
  while (size(build(reasonLength, 0)) > LIMITS.inputBytes) reasonLength -= 10;
  let low = 0;
  let high = LIMITS.reflection;
  while (low < high) { const mid = Math.ceil((low + high) / 2); if (size(build(reasonLength, mid)) <= LIMITS.inputBytes) low = mid; else high = mid - 1; }
  const review = build(reasonLength, low);
  return { review, plan, bytes: size(review), over: build(reasonLength, Math.min(low + 200, LIMITS.reflection)) };
}

test('AT17: a 30-task max-size review (canonical <= 30 KiB) passes the raised Worker cap and the backend accepts it under 64 KiB', async t => {
  const { review, plan, bytes, over } = maxReview();
  assert.ok(bytes <= LIMITS.inputBytes && bytes > LIMITS.inputBytes - 64, `canonical ${bytes} B is at the model limit`);
  const { h, sent, deps } = backend({ rooms: { [OWNER.ownerFirebaseUid]: { calendarPlans: plan } } });
  const args = saveArgs({ review });
  const inbound = new TextEncoder().encode(rpc('tools/call', { name: 'execution_review_save', arguments: args })).length;
  assert.ok(inbound > MCP_MAX_REQUEST_BODY_BYTES, `the batch (${inbound} B) needs the raised cap`);
  assert.ok(inbound <= REVIEW_MAX_REQUEST_BODY_BYTES);
  const saved = await tool('execution_review_save', args, deps);
  assert.equal(saved.isError, undefined, JSON.stringify(saved).slice(0, 500));
  assert.equal(saved.structuredContent.result.revision, 1);
  assert.equal(saved.structuredContent.result.coverage.reviewedCount, LIMITS.tasks);
  assert.equal(sent.length, 1);
  assert.ok(sent[0].bytes < MAX_REQUEST_BYTES, `the signed command (${sent[0].bytes} B) is under the backend's 64 KiB`);
  assert.equal(h.domain.calls.filter(entry => entry[0] === 'patch').length, 1, 'ONE batch, one write');
  t.diagnostic(`AT17 canonical ${bytes} B, MCP request ${inbound} B (cap ${REVIEW_MAX_REQUEST_BODY_BYTES}), signed command ${sent[0].bytes} B (backend cap ${MAX_REQUEST_BYTES})`);
  // Just over the model's byte limit: the Worker still forwards it (its schemas mirror field caps, not the canonical
  // size), and the backend refuses it definitely — no unknown, nothing written.
  const tooBig = await tool('execution_review_save', saveArgs({ date: D, review: over }), backend({ rooms: { [OWNER.ownerFirebaseUid]: { calendarPlans: plan } } }).deps);
  assert.match(tooBig.content[0].text, /^DOMAIN_LIMIT: .*review-too-large/);
});

test('body cap: a review write fits up to exactly the review cap and is refused one byte over; existing tools keep 8 KiB and the same 413', async () => {
  const success = { contractVersion: 1, requestId: 'r', kind: 'execution_review_save', authority: { authority: 'execution_review_log', access: 'user_scoped', readAt: CAPTURED },
    result: { actionId: 'a', date: D, revision: 1, revisionToken: 't', reviewState: 'complete', changed: true, previousRevision: null,
      coverage: { planItemCount: 0, reviewedCount: 0, unreviewedItemIds: [], planDisagreements: [] }, taskKeys: [], idempotentReplay: false } };
  let calls = 0;
  const deps = { nowSeconds, cryptoImpl: webcrypto, commandActionApi: async () => { calls++; return success; } };
  const padded = (body, size) => { const bytes = new TextEncoder().encode(body).length; assert.ok(bytes <= size); return body + ' '.repeat(size - bytes); };
  const reviewBody = rpc('tools/call', { name: 'execution_review_save', arguments: saveArgs() });
  const at = await handleMcpRequest(post(padded(reviewBody, REVIEW_MAX_REQUEST_BODY_BYTES)), env, deps, ctx(REVIEW_SCOPES));
  assert.equal(at.status, 200);
  assert.equal((await message(at)).result.isError, undefined);
  const overReview = await handleMcpRequest(post(padded(reviewBody, REVIEW_MAX_REQUEST_BODY_BYTES + 1)), env, deps, ctx(REVIEW_SCOPES));
  assert.equal(overReview.status, 413);
  assert.match(await overReview.text(), new RegExp(`must not exceed ${REVIEW_MAX_REQUEST_BODY_BYTES} bytes`));
  // A correction gets the same cap.
  const correctBody = rpc('tools/call', { name: 'execution_review_correct', arguments: { ...saveArgs(), correctionNote: 'n', expectedRevision: `err1:1:${'A'.repeat(43)}` } });
  assert.equal((await handleMcpRequest(post(padded(correctBody, 40_000)), env, { ...deps, commandActionApi: async () => ({ ...success, kind: 'execution_review_correct' }) }, ctx(REVIEW_SCOPES))).status, 200);
  assert.equal(calls, 1);

  // Every existing tool and method: 8192 bytes fits, 8193 is the SDK's own 413, byte-identical to an 8 KiB-only handler.
  const reference = async body => {
    const handler = createMcpHandler(() => createReadServer(env, deps, ctx(REVIEW_SCOPES)), { legacy: 'stateless', maxRequestBodySize: 8192 });
    const response = await handler.fetch(post(body));
    return [response.status, await response.text()];
  };
  const planBody = rpc('tools/call', { name: 'brain_dump_add', arguments: { actionId: newActionId(), capturedAt: CAPTURED, text: 'x' } });
  for (const [body, size] of [[planBody, MCP_MAX_REQUEST_BODY_BYTES + 1], [planBody, 20_000], [rpc('tools/list', {}), 9_000],
    [rpc('tools/call', { name: 'get_execution_review', arguments: { date: D } }), 9_000], [`[${reviewBody}]`, 9_000],
    [rpc('tools/call', { name: 'execution_review_save' }).slice(0, -1) + ' ', 9_000]]) {
    const input = padded(body, size);
    const response = await handleMcpRequest(post(input), env, deps, ctx(REVIEW_SCOPES));
    const actual = [response.status, await response.text()];
    assert.deepEqual(actual, await reference(input), `size ${size}`);
    assert.equal(actual[0], 413);
    assert.match(actual[1], /must not exceed 8192 bytes/);
  }
  const fits = await handleMcpRequest(post(padded(planBody, MCP_MAX_REQUEST_BODY_BYTES)), env, { nowSeconds }, ctx([READ_SCOPE]));
  assert.equal(fits.status, 200);
  assert.match((await message(fits)).result._meta['mcp/www_authenticate'][0], /insufficient_scope/, 'an 8192-byte existing call still reaches its tool');
  // A declared small Content-Length is not re-read (fast path) and changes nothing.
  const small = await handleMcpRequest(post(rpc('tools/list', {}), { 'Content-Length': String(rpc('tools/list', {}).length) }), env, { nowSeconds }, ctx([READ_SCOPE]));
  assert.equal(small.status, 200);
});

test('outbound guard: a command over the backend 64 KiB is refused definitely before any fetch', async () => {
  let fetched = 0;
  const command = { contractVersion: 1, actionId: newActionId(), kind: 'execution_review_save', expectedRevision: null,
    parameters: { date: D, review: { facts: { reflection: 'x'.repeat(MAX_REQUEST_BYTES) } }, approval: APPROVAL },
    actionProvenance: { version: 1, sourceKind: 'chatgpt_plugin', actionId: 'a', actorRef: 'actor1:x', capturedAt: CAPTURED } };
  await assert.rejects(commandActionApi(env, { subject, scopes: [REVIEW_WRITE_SCOPE], command }, { cryptoImpl: webcrypto, fetchImpl: async () => { fetched++; } }),
    error => error.code === 'DOMAIN_LIMIT' && !/x{20}/.test(error.message));
  assert.equal(fetched, 0);
  // The largest inbound review the Worker accepts re-serializes under the backend cap (the Worker adds < 1 KiB).
  const big = saveArgs({ review: { facts: { tasks: [], unplanned: [], reflection: 'r'.repeat(2000), obstacles: Array(10).fill('o'.repeat(300)),
    correctiveActions: Array(10).fill('c'.repeat(300)) }, ai: { summary: 's'.repeat(2000), recommendations: Array(10).fill('a'.repeat(300)) } } });
  const body = rpc('tools/call', { name: 'execution_review_save', arguments: big });
  const pad = REVIEW_MAX_REQUEST_BODY_BYTES - new TextEncoder().encode(body).length;
  const sent = [];
  const deps = { nowSeconds, cryptoImpl: webcrypto, now: () => NOW_MS, fetchImpl: async (_url, init) => { sent.push(new TextEncoder().encode(init.body).length); throw new TypeError('offline'); } };
  await handleMcpRequest(post(body + ' '.repeat(pad)), env, deps, ctx(REVIEW_SCOPES));
  assert.equal(sent.length, 1);
  assert.ok(sent[0] < MAX_REQUEST_BYTES && sent[0] <= REVIEW_MAX_REQUEST_BODY_BYTES + 1024, `outbound ${sent[0]} B`);
});

// ── schema refusals ─────────────────────────────────────────────────────────

test('schema refusals happen before the backend: bad dates, oversize fields, unknown fields, AI-in-facts, no approval, bad selectors', async () => {
  let calls = 0;
  const deps = { nowSeconds, cryptoImpl: webcrypto, commandActionApi: async () => { calls++; throw new Error('must not be called'); },
    queryActionApi: async () => { calls++; throw new Error('must not be called'); } };
  const base = reviewInput({ facts: { reflection: SENTINEL } });
  const task = base.facts.tasks[1];
  const cases = [
    ['execution_review_save', saveArgs({ review: base, date: '2026-02-30' })],
    ['execution_review_save', saveArgs({ review: base, date: '2026-13-01' })],
    ['execution_review_save', saveArgs({ review: base, date: '12/12/2026' })],
    ['execution_review_save', (({ date: _date, ...rest }) => rest)(saveArgs({ review: base }))],
    ['execution_review_save', saveArgs({ review: { ...base, facts: { ...base.facts, tasks: [{ ...task, userReason: 'x'.repeat(601) }] } } })],
    ['execution_review_save', saveArgs({ review: { ...base, facts: { ...base.facts, reflection: `${SENTINEL}${'x'.repeat(2001)}` } } })],
    ['execution_review_save', saveArgs({ review: { ...base, facts: { ...base.facts, tasks: Array(31).fill(task) } } })],
    ['execution_review_save', saveArgs({ review: { ...base, facts: { ...base.facts, summary: 'AI text in facts' } } })],
    ['execution_review_save', saveArgs({ review: { ...base, ai: { ...base.ai, status: 'missed' } } })],
    ['execution_review_save', saveArgs({ review: { ...base, facts: { ...base.facts, tasks: [{ ...task, status: 'unchecked' }] } } })],
    ['execution_review_save', saveArgs({ review: { ...base, facts: { ...base.facts, tasks: [{ ...task, rootCauses: ['laziness'] }] } } })],
    ['execution_review_save', saveArgs({ review: { ...base, facts: { ...base.facts, reflection: '   ' } } })],
    ['execution_review_save', saveArgs({ review: { ...base, facts: { ...base.facts, sleep: { actualWakeAt: `${D}T07:05:00` } } } })],
    ['execution_review_save', saveArgs({ review: base, extra: true })],
    ['execution_review_save', saveArgs({ review: base, approval: { approvedByUser: false, approvedVia: 'conversation' } })],
    ['execution_review_save', (({ approval: _approval, ...rest }) => rest)(saveArgs({ review: base }))],
    ['execution_review_save', saveArgs({ review: base, actionId: 'act1_not-a-uuid' })],
    ['execution_review_correct', { ...saveArgs({ review: base }), correctionNote: 'n', expectedRevision: 'rev1:abc' }],
    ['execution_review_correct', { ...saveArgs({ review: base }), expectedRevision: `err1:1:${'A'.repeat(43)}` }],
    ['execution_review_correct', { ...saveArgs({ review: base }), correctionNote: 'x'.repeat(601), expectedRevision: `err1:1:${'A'.repeat(43)}` }],
    ['get_execution_review', { date: '2026-02-29' }],
    ['get_execution_review', {}],
    ['get_execution_review', { date: D, includeRevisions: 'all' }],
    ['get_execution_reviews', { fromDate: D }],
    ['get_task_review_history', { taskKey: `tk1_${'A'.repeat(43)}`, itemId: 'p1' }],
    ['get_task_review_history', { taskKey: 'tk1_short' }],
    ['get_task_review_history', { seriesKey: 'bike', limit: 31 }],
    ['get_task_review_history', { target: { store: 'calendar', id: PLAN } }],
  ];
  const { lines } = await captureConsole(async () => {
    for (const [name, args] of cases) {
      const result = await tool(name, args, deps);
      assert.equal(result.isError, true, `${name} ${JSON.stringify(args).slice(0, 120)}`);
      assert.doesNotMatch(JSON.stringify(result), new RegExp(SENTINEL), 'a refusal never echoes review text');
    }
  });
  assert.equal(calls, 0);
  assert.doesNotMatch(lines.join('\n'), new RegExp(SENTINEL));
  // The happy path still validates (sanity for the cases above).
  const ok = await tool('execution_review_save', saveArgs({ review: { facts: { tasks: [{ occurrence: occ(CARRY_ID), status: 'unknown' }], unplanned: [] } } }),
    { nowSeconds, cryptoImpl: webcrypto, commandActionApi: async () => { const error = new Error('x'); error.code = 'NOT_FOUND'; throw error; } });
  assert.match(ok.content[0].text, /^NOT_FOUND: /);
});

// ── AT16 (Worker side) ──────────────────────────────────────────────────────

test('AT16: no review text in Worker logs or error texts across success, refusal, unknown and over-size paths', async () => {
  const marked = reviewInput({ facts: { reflection: SENTINEL, tasks: [{ occurrence: occ('p2'), status: 'missed', userReason: SENTINEL }] }, ai: { summary: SENTINEL } });
  const { lines } = await captureConsole(async () => {
    const { deps } = backend();
    const results = [];
    const args = saveArgs({ review: marked });
    results.push(await tool('execution_review_save', args, deps)); // success (the text is the user's own data in the read, not a log)
    results.push(await tool('execution_review_save', saveArgs({ review: reviewInput({ facts: { reflection: SENTINEL, obstacles: ['x'] } }) }), deps)); // CONFLICT
    results.push(await tool('execution_review_correct', { ...saveArgs({ review: marked }), correctionNote: SENTINEL, expectedRevision: `err1:1:${'A'.repeat(43)}` }, deps)); // unchanged
    results.push(await tool('execution_review_save', saveArgs({ review: marked }), { ...deps, fetchImpl: async () => { throw new TypeError('network'); } })); // unknown
    results.push(await tool('execution_review_save', saveArgs({ review: { ...marked, facts: { ...marked.facts, bogus: SENTINEL } } }), deps)); // schema
    const over = await handleMcpRequest(post(rpc('tools/call', { name: 'execution_review_save', arguments: saveArgs({ review: marked }) }) + ' '.repeat(REVIEW_MAX_REQUEST_BODY_BYTES)), env, deps, ctx(REVIEW_SCOPES));
    const overText = await over.text();
    assert.equal(over.status, 413);
    assert.doesNotMatch(overText, new RegExp(SENTINEL));
    for (const result of results.slice(1)) assert.doesNotMatch(JSON.stringify(result), new RegExp(SENTINEL), JSON.stringify(result).slice(0, 200));
    assert.equal(results[0].isError, undefined);
    assert.doesNotMatch(JSON.stringify(results[0]), new RegExp(SENTINEL), 'the save result carries ids, counts and tokens only');
  });
  assert.doesNotMatch(lines.join('\n'), new RegExp(SENTINEL), 'nothing the Worker logged carries review text');
});

// ── consent ─────────────────────────────────────────────────────────────────

test('OAuth consent names the review scope, what it can and cannot do, and grants exactly what was requested', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k', alg: 'RS256' };
  const NOW = 1_800_000_000;
  const accessEnv = { ACCESS_TEAM_DOMAIN: 'https://fixture.cloudflareaccess.com', ACCESS_POLICY_AUD: 'aud', CHRONASENSE_OWNER_SUBJECT: 'owner-sub' };
  const assertion = await new SignJWT({ type: 'app', sub: 'owner-sub', iss: accessEnv.ACCESS_TEAM_DOMAIN, aud: ['aud'], nbf: NOW - 5, exp: NOW + 300 })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' }).sign(privateKey);
  const deps = { jwks: createLocalJWKSet({ keys: [jwk] }), currentDate: new Date(NOW * 1000) };
  for (const [scopes, heading] of [[[READ_SCOPE, REVIEW_WRITE_SCOPE], /Allow saving your approved daily execution reviews\?/],
    [[READ_SCOPE, PLAN_WRITE_SCOPE, REVIEW_WRITE_SCOPE], /Allow plan task changes and saving your daily execution reviews\?/],
    [[READ_SCOPE, WRITE_SCOPE, PLAN_WRITE_SCOPE, REVIEW_WRITE_SCOPE, 'offline_access'], /Allow Brain Dump capture, plan task changes and saving your daily execution reviews\?/],
    [[READ_SCOPE, PLAN_WRITE_SCOPE], /Allow adding and changing tasks in your ChronaSense plan\?/]]) {
    let completed;
    const oauth = {
      parseAuthRequest: async () => ({ scope: scopes, resource: RESOURCE }),
      describeConsent: async () => ({ clientName: 'Fixture', redirectHost: 'chatgpt.com' }),
      beginConsent: async () => ({ handle: 'opaque', headers: new Headers() }),
      approveConsent: async () => ({ request: { scope: scopes, shown: { subject: 'owner-sub', resource: RESOURCE } }, headers: new Headers() }),
      listUserGrants: async () => ({ items: [] }),
      completeAuthorization: async value => { completed = value; return { redirectTo: 'https://client.test/cb' }; },
    };
    const headers = { 'Cf-Access-Jwt-Assertion': assertion };
    const html = await (await handleDefaultRequest(new Request(`${ISSUER}/authorize?resource=${encodeURIComponent(RESOURCE)}`, { headers }), { ...accessEnv, OAUTH_PROVIDER: oauth }, deps)).text();
    assert.match(html, heading);
    assert.match(html, /captures, execution reviews and derived intelligence/);
    if (scopes.includes(REVIEW_WRITE_SCOPE)) {
      assert.match(html, /<code>chronasense:review\.write<\/code>: per action, save the execution review of one waking day that you approved in the conversation, or replace it whole with a correction note \(earlier versions are kept\)\. It cannot change your plan, tasks, Brain Dump, settings, timers or time entries, and cannot delete reviews\./);
      assert.doesNotMatch(html, /It cannot change your data/);
    } else assert.doesNotMatch(html, /review\.write/);
    const approved = await handleDefaultRequest(new Request(`${ISSUER}/authorize`, { method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'handle=opaque&decision=approve' }), { ...accessEnv, OAUTH_PROVIDER: oauth }, deps);
    assert.equal(approved.status, 302);
    assert.deepEqual(completed.scope, [...scopes].sort());
  }
});
