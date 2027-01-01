// Runbook sec. 9.1 (owner decision R1, 2026-12-17): the forward-fix Worker. It is the full Worker with the five
// Execution Review Log tools left out of tools/list and tools/call, while chronasense:review.write stays a known,
// advertised scope that /authorize still accepts, so a grant holding it keeps working for every other tool.
// TASK-099: the learning-only Worker (review tools left out, learning tools kept) is tested at the end the same way.
// Everything here runs the shipped entry points (the default exports of src/index.js and both variants) through the real
// @cloudflare/workers-oauth-provider: /authorize consent, code exchange, refresh, bearer-checked /mcp, and the signed
// Action API request. Only Access keys, CIMD documents and the Action API answer come from fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, generateKeyPairSync } from 'node:crypto';
import { registerHooks } from 'node:module';
import { exportJWK, SignJWT } from 'jose';

import fullWorker, { createOAuthWorker, OAUTH_PROVIDER_CONFIG } from '../src/index.js';
import forwardFixWorker from '../src/forward-fix.js';
import learningOnlyWorker from '../src/learning-only.js';
import { FULL_WORKER, handleMcpRequest, ISSUER, KNOWN_SCOPES, LEARNING_ONLY, LEARNING_READ_TOOLS, LEARNING_WRITE_SCOPE, LEARNING_WRITE_TOOLS, MCP_MAX_REQUEST_BODY_BYTES, READ_TOOLS, RESOURCE, REVIEW_MAX_REQUEST_BODY_BYTES,
  REVIEW_READ_TOOLS, REVIEW_TOOLS_HIDDEN, REVIEW_WRITE_SCOPE, REVIEW_WRITE_TOOLS, WRITE_TOOLS, requestBodyLimit } from '../src/mcp.js';
import { FORWARD_FIX_ENTRY, FORWARD_FIX_MESSAGE, redacted, wranglerArgs } from '../scripts/deploy.mjs';

registerHooks({ resolve: (specifier, context, next) => specifier === 'cloudflare:workers'
  ? { url: 'data:text/javascript,export class WorkerEntrypoint {}', shortCircuit: true } : next(specifier, context) });
const previousCloudflare = globalThis.Cloudflare;
globalThis.Cloudflare = { compatibilityFlags: { global_fetch_strictly_public: true } };
test.after(() => {
  if (previousCloudflare === undefined) delete globalThis.Cloudflare;
  else globalThis.Cloudflare = previousCloudflare;
});
const { default: OAuthProvider } = await import('@cloudflare/workers-oauth-provider');

const READ = 'chronasense:read';
const PLAN_WRITE = 'chronasense:plan.write';
const BRAIN_DUMP_WRITE = 'chronasense:brain-dump.write';
const REVIEW_WRITE = 'chronasense:review.write';
/** The grant a reconnect after release step 7 holds (runbook sec. 9.1 required test). */
const STEP7_SCOPES = [READ, PLAN_WRITE, REVIEW_WRITE];
const OWNER = 'access-sub-owner-a';
const ACCESS_ISSUER = 'https://access.fixture.test';
const BACKEND_ORIGIN = 'https://action-api.fixture.test';
const SIGNING_KEY = 'cd'.repeat(32);
const CHATGPT = client('chatgpt');
const DATE = '2026-12-17';
const TARGET = { store: 'calendar', id: `cal1:${DATE}` };
const CAPTURED = '2026-12-17T01:00:00.000Z';
const REVISION = `rev1:${'a'.repeat(43)}`;
let sequence = 0;
const actionId = () => `act1_${(++sequence).toString(16).padStart(8, '0')}-3d4a-4b5c-8d6e-7f8091a2b3c4`;

const REVIEW_TOOL_NAMES = [...Object.keys(REVIEW_READ_TOOLS), ...Object.keys(REVIEW_WRITE_TOOLS)];
/** TASK-089: on the full Worker only; the forward-fix stays the 11 tools it was reviewed with. */
const LEARNING_TOOL_NAMES = [...Object.keys(LEARNING_READ_TOOLS), ...Object.keys(LEARNING_WRITE_TOOLS)];
const EXISTING_TOOL_NAMES = [...Object.keys(READ_TOOLS), ...Object.keys(WRITE_TOOLS)];
// SHA-256 of JSON.stringify(tools/list result.tools). EXISTING: the 11 pre-review tools, pinned on the TASK-076 base
// (execution-review.test.js). FULL: all 16 tools of the release head d1a8788, captured from d1a8788's own src before
// this change (BUILD_EVIDENCE.md), so the default Worker's tool surface is proven unchanged byte for byte.
const EXISTING_TOOLS_SHA256 = 'a815781e42384ea11017d61f8dfa9a5bd94ebc47ae97a93afcdd411f24a8ebab';
const FULL_TOOLS_SHA256 = 'b06c562cfa737b6a268e7c45dafe3c003c21c8c39d7b7d3df8ebb6b521d3e4bc';
const sha256 = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicJwk = { ...(await exportJWK(publicKey)), kid: 'fixture-key', alg: 'RS256' };
const accessJwt = subject => new SignJWT({ type: 'app' })
  .setProtectedHeader({ alg: 'RS256', kid: publicJwk.kid })
  .setIssuer(ACCESS_ISSUER).setAudience('fixture-audience').setSubject(subject)
  .setNotBefore('5 seconds ago').setExpirationTime('5 minutes').sign(privateKey);

function client(name) {
  const origin = `https://${name}.fixture.test`;
  return { client_id: `${origin}/client.json`, client_name: name, redirect_uris: [`${origin}/callback`],
    token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] };
}

class MemoryKV {
  entries = new Map();
  async get(key, options) {
    const entry = this.entries.get(key);
    if (!entry || entry.expiration <= Date.now() / 1000) return null;
    return (typeof options === 'string' ? options : options?.type) === 'json' ? JSON.parse(entry.value) : entry.value;
  }
  async put(key, value, options = {}) {
    const expiration = options.expiration ?? (options.expirationTtl ? Date.now() / 1000 + options.expirationTtl : undefined);
    this.entries.set(key, { value: String(value), expiration, metadata: options.metadata });
  }
  async delete(key) { this.entries.delete(key); }
  async list({ prefix = '' } = {}) {
    const keys = [...this.entries.keys()].filter(key => key.startsWith(prefix)).sort();
    const liveKeys = [];
    for (const name of keys) if (await this.get(name) !== null) {
      const { expiration, metadata } = this.entries.get(name);
      liveKeys.push({ name, expiration, metadata });
    }
    return { keys: liveKeys, list_complete: true, cursor: '' };
  }
}

/** Valid arguments for every existing tool. brain_dump_add needs its own scope, which STEP7_SCOPES does not hold. */
const EXISTING_CALLS = () => {
  const mutation = { actionId: actionId(), capturedAt: CAPTURED, expectedRevision: REVISION, target: TARGET, itemId: 'fixture-item' };
  return {
    get_brain_dump: {}, get_today: {}, get_plan: { target: TARGET }, get_item: { source: 'brain_dump', id: 'cap-1' }, get_intelligence: {},
    brain_dump_add: { actionId: actionId(), capturedAt: CAPTURED, text: 'fixture capture' },
    plan_create: { actionId: actionId(), capturedAt: CAPTURED, target: TARGET, title: 'Fixture task' },
    plan_set_completion: { ...mutation, completed: true },
    plan_edit: { ...mutation, actionId: actionId(), title: 'Renamed' },
    plan_move: { ...mutation, actionId: actionId(), destination: { store: 'calendar', id: 'cal1:2026-12-18' } },
    plan_delete: { ...mutation, actionId: actionId() },
  };
};

/** A schema-valid Action API answer for each existing kind. */
function backendResponse(path, { requestId, kind, actionId: id }) {
  const authority = { authority: 'plan_authority', access: 'user_scoped', readAt: CAPTURED };
  const day = { ...TARGET, date: DATE, timezone: 'Asia/Manila', startMs: 1, endMs: 2, boundaryTime: '04:00' };
  const plan = { target: day, items: [], state: 'absent', revision: 'plan-rev' };
  const capture = { captureId: 'cap-1', text: 'fixture capture', status: 'untriaged', promotionPending: false, revision: 'cap-rev' };
  const planRef = { ...TARGET, date: DATE };
  const mutation = { actionId: id, itemId: 'fixture-item', operation: kind, target: planRef,
    item: { completed: kind === 'plan_set_completion', deleted: kind === 'plan_delete', schedule: null },
    revision: REVISION, previousRevision: REVISION, changed: true, idempotentReplay: false };
  const results = {
    get_brain_dump: { captures: [capture] },
    get_today: { date: DATE, timezone: 'Asia/Manila', plan, attention: [], notes: [] },
    get_plan: { plan },
    get_item: { source: 'brain_dump', item: capture },
    get_intelligence: { view: { state: 'ready', today: DATE, timezone: 'Asia/Manila', attention: [], planActual: [], actuals: [], openLoops: [], patterns: [], notes: [] } },
    brain_dump_add: { actionId: id, captureId: 'cap-2', text: 'fixture capture', status: 'untriaged', createdAt: CAPTURED, revision: 'cap-rev', idempotentReplay: false },
    plan_create: { actionId: id, itemId: 'api1_fixture', target: planRef, schedule: null, createdAt: CAPTURED, revision: REVISION, idempotentReplay: false },
    plan_set_completion: mutation, plan_edit: mutation, plan_delete: mutation,
    plan_move: { ...mutation, destination: { store: 'calendar', id: 'cal1:2026-12-18', date: '2026-12-18' } },
  };
  assert.ok(Object.hasOwn(results, kind), `the backend was asked for ${kind}`);
  assert.equal(path, Object.hasOwn(READ_TOOLS, kind) ? '/v1/query' : '/v1/command');
  return Response.json({ contractVersion: 1, requestId, kind, authority, result: results[kind] });
}

function bridge(t, worker) {
  const env = { OAUTH_KV: new MemoryKV(), ACCESS_TEAM_DOMAIN: ACCESS_ISSUER, ACCESS_POLICY_AUD: 'fixture-audience',
    CHRONASENSE_OWNER_SUBJECT: OWNER, CHRONASENSE_ACTION_API_URL: `${BACKEND_ORIGIN}/v1/query`,
    CHRONASENSE_WORKER_HMAC_KEY_ID: 'fixture-key-1', CHRONASENSE_WORKER_HMAC_KEY_HEX: SIGNING_KEY };
  const ctx = { waitUntil() {}, passThroughOnException() {} };
  const backend = [];
  const unexpected = [];
  t.after(() => assert.deepEqual(unexpected, []));
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    if (url.href === `${ACCESS_ISSUER}/cdn-cgi/access/certs`) return Response.json({ keys: [publicJwk] });
    if (url.href === CHATGPT.client_id) return Response.json(CHATGPT);
    if (url.origin === BACKEND_ORIGIN) {
      const headers = new Headers(init.headers);
      backend.push({ path: url.pathname, scope: headers.get('x-chronasense-scopes'), subject: headers.get('x-chronasense-subject') });
      return backendResponse(url.pathname, JSON.parse(init.body));
    }
    unexpected.push(url.href);
    throw new Error(`Unexpected outbound fetch: ${url.href}`);
  });
  const send = request => worker.fetch(request, env, ctx);

  async function authorize(scopes) {
    const verifier = randomBytes(32).toString('base64url');
    const [redirect] = CHATGPT.redirect_uris;
    const url = new URL('/authorize', ISSUER);
    url.search = new URLSearchParams({ response_type: 'code', client_id: CHATGPT.client_id, redirect_uri: redirect,
      scope: scopes.join(' '), resource: RESOURCE, state: 'fixture-state', code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url') });
    const access = { 'Cf-Access-Jwt-Assertion': await accessJwt(OWNER) };
    const page = await send(new Request(url, { headers: access }));
    return { page, html: await page.text(), url, access, verifier, redirect };
  }

  async function connect(scopes) {
    const { page, html, url, access, verifier, redirect } = await authorize(scopes);
    assert.equal(page.status, 200, html);
    const handle = /name="handle" value="([^"]+)"/.exec(html)?.[1];
    const cookie = page.headers.get('Set-Cookie')?.split(';')[0];
    assert.ok(handle && cookie, 'consent rendered with a handle and its state cookie');
    const approved = await send(form(url, { decision: 'approve',
      handle: handle.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))) }, { ...access, Cookie: cookie }));
    assert.equal(approved.status, 302);
    const code = new URL(approved.headers.get('Location')).searchParams.get('code');
    assert.ok(code, 'approval returned an authorization code');
    const tokens = await token(send, { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: CHATGPT.client_id, redirect_uri: redirect });
    assert.deepEqual(tokens.scope.split(' ').sort(), [...scopes].sort(), 'the grant holds exactly the requested scopes');
    return { html, tokens };
  }

  const refresh = tokens => token(send, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: CHATGPT.client_id });
  const mcp = (accessToken, method, params) => send(new Request(RESOURCE, { method: 'POST',
    headers: { Host: new URL(RESOURCE).host, Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }));
  const call = async (accessToken, name, args) => rpc(await mcp(accessToken, 'tools/call', { name, arguments: args }));
  const list = async accessToken => (await rpc(await mcp(accessToken, 'tools/list', {}))).result.tools;
  return { backend, send, authorize, connect, refresh, call, list };
}

function form(url, fields, headers = {}) {
  return new Request(url, { method: 'POST', headers, body: new URLSearchParams(fields) });
}

async function token(send, fields) {
  const response = await send(form(`${ISSUER}/oauth/token`, { ...fields, resource: RESOURCE }));
  const tokens = await response.json();
  assert.equal(response.status, 200, tokens.error);
  assert.ok(tokens.access_token && tokens.refresh_token);
  return tokens;
}

async function rpc(response) {
  const body = await response.text();
  assert.equal(response.status, 200, body);
  const line = body.split(/\r?\n/).find(value => value.startsWith('data: '));
  return JSON.parse(line ? line.slice(6) : body);
}

const assertSuccess = (answer, kind) => {
  assert.equal(answer.result?.structuredContent?.kind, kind, JSON.stringify(answer));
  assert.equal(answer.result.isError, undefined, kind);
};

// ── scopes and OAuth are identical in both variants ─────────────────────────

test('the forward-fix keeps chronasense:review.write known and advertised: OAuth config is the full Worker\'s, only the MCP tool set differs', () => {
  assert.ok(KNOWN_SCOPES.includes(REVIEW_WRITE_SCOPE));
  assert.ok(OAUTH_PROVIDER_CONFIG.scopesSupported.includes(REVIEW_WRITE_SCOPE));
  const captured = {};
  for (const [name, variant] of [['full', FULL_WORKER], ['forward-fix', REVIEW_TOOLS_HIDDEN]]) {
    createOAuthWorker(class { constructor(options) { captured[name] = options; } }, variant);
  }
  const { apiHandler: fullApi, defaultHandler: fullDefault, ...fullConfig } = captured.full;
  const { apiHandler: fixApi, defaultHandler: fixDefault, ...fixConfig } = captured['forward-fix'];
  assert.deepEqual(fixConfig, { ...fullConfig, requiredScopes: [READ, PLAN_WRITE] }); // TASK-152: learning write is offered only with the learning tools
  assert.deepEqual(fixConfig, { ...OAUTH_PROVIDER_CONFIG });
  assert.equal(fixDefault.fetch, fullDefault.fetch, 'the same /authorize handler');
  assert.notEqual(fixApi, fullApi);
});

test('/authorize on the forward-fix Worker accepts review.write and renders its consent; the grant holds it and refreshes', async t => {
  const b = bridge(t, forwardFixWorker);
  const { html, tokens } = await b.connect(STEP7_SCOPES);
  assert.match(html, /Allow plan task changes and saving your daily execution reviews\?/);
  assert.match(html, /<code>chronasense:review\.write<\/code>: per action, save the execution review/);
  const refreshed = await b.refresh(tokens);
  assert.deepEqual(refreshed.scope.split(' ').sort(), [...STEP7_SCOPES].sort());
  assertSuccess(await b.call(refreshed.access_token, 'get_today', {}), 'get_today');
  // The full ChatGPT catalogue (offline_access and Brain Dump too) is accepted as well.
  const all = await b.authorize([READ, BRAIN_DUMP_WRITE, PLAN_WRITE, REVIEW_WRITE, 'offline_access']);
  assert.equal(all.page.status, 200, all.html);
  assert.match(all.html, /Allow Brain Dump capture, plan task changes and saving your daily execution reviews\?/);
});

// ── the tool surface ────────────────────────────────────────────────────────

test('forward-fix tools/list is exactly the 11 existing tools, byte for byte, with no review tool', async t => {
  const b = bridge(t, forwardFixWorker);
  const { tokens } = await b.connect(STEP7_SCOPES);
  const tools = await b.list(tokens.access_token);
  assert.deepEqual(tools.map(tool => tool.name), EXISTING_TOOL_NAMES);
  assert.equal(sha256(tools), EXISTING_TOOLS_SHA256, 'existing tool definitions changed');
  assert.ok(!tools.some(tool => /review/.test(tool.name)));
});

test('the full (default) Worker is unchanged: tools/list starts with the release head\'s 16 tools, byte for byte, review tools included; the learning tools follow', async t => {
  const b = bridge(t, fullWorker);
  const { tokens } = await b.connect(STEP7_SCOPES);
  const tools = await b.list(tokens.access_token);
  assert.deepEqual(tools.map(tool => tool.name), [...EXISTING_TOOL_NAMES, ...REVIEW_TOOL_NAMES, ...LEARNING_TOOL_NAMES]);
  assert.equal(sha256(tools.slice(0, EXISTING_TOOL_NAMES.length)), EXISTING_TOOLS_SHA256);
  assert.equal(sha256(tools.slice(0, 16)), FULL_TOOLS_SHA256, 'the full Worker tool surface changed');
  // The direct handler defaults to the full Worker too (what every other test in this suite exercises).
  assert.equal(FULL_WORKER.reviewTools, true);
});

test('every existing tool succeeds on the forward-fix Worker with a [read, plan.write, review.write] grant, signing only its own scope', async t => {
  const b = bridge(t, forwardFixWorker);
  const { tokens } = await b.connect(STEP7_SCOPES);
  const calls = EXISTING_CALLS();
  const covered = EXISTING_TOOL_NAMES.filter(name => name !== 'brain_dump_add');
  for (const name of covered) assertSuccess(await b.call(tokens.access_token, name, calls[name]), name);
  assert.deepEqual(b.backend.map(entry => entry.scope), covered.map(name => (Object.hasOwn(READ_TOOLS, name) ? READ : PLAN_WRITE)));
  assert.ok(b.backend.every(entry => entry.subject === OWNER));
  // brain_dump_add needs its own scope, which this grant does not hold: the same step-up challenge as the full Worker.
  const before = b.backend.length;
  const challenged = await b.call(tokens.access_token, 'brain_dump_add', calls.brain_dump_add);
  assert.equal(challenged.result.isError, true);
  assert.match(challenged.result._meta['mcp/www_authenticate'][0], /error="insufficient_scope", scope="chronasense:read chronasense:brain-dump\.write"/);
  assert.equal(b.backend.length, before, 'challenged before the backend');
});

test('with Brain Dump write added to that grant, all 11 existing tools succeed on the forward-fix Worker', async t => {
  const b = bridge(t, forwardFixWorker);
  const { tokens } = await b.connect([READ, BRAIN_DUMP_WRITE, PLAN_WRITE, REVIEW_WRITE, 'offline_access']);
  const calls = EXISTING_CALLS();
  for (const name of EXISTING_TOOL_NAMES) assertSuccess(await b.call(tokens.access_token, name, calls[name]), name);
  assert.equal(b.backend.length, EXISTING_TOOL_NAMES.length);
});

test('existing tools answer identically on both variants (the forward-fix changes nothing for them)', async t => {
  const answers = {};
  for (const [name, worker] of [['full', fullWorker], ['forward-fix', forwardFixWorker]]) {
    const b = bridge(t, worker);
    const { tokens } = await b.connect(STEP7_SCOPES);
    sequence = 0;
    const calls = EXISTING_CALLS();
    answers[name] = [];
    for (const tool of EXISTING_TOOL_NAMES) {
      const answer = await b.call(tokens.access_token, tool, calls[tool]);
      // requestId is random per call; everything else must match.
      const { structuredContent, content } = answer.result;
      if (structuredContent) delete structuredContent.requestId;
      for (const part of content) {
        try { const text = JSON.parse(part.text); delete text.requestId; part.text = text; } catch { /* plain text */ }
      }
      answers[name].push(answer);
    }
    t.mock.restoreAll();
  }
  assert.deepEqual(answers['forward-fix'], answers.full);
});

test('no review tool is callable on the forward-fix Worker: each answers exactly like an unknown tool, before the backend', async t => {
  const b = bridge(t, forwardFixWorker);
  const { tokens } = await b.connect(STEP7_SCOPES);
  const normalize = (answer, name) => JSON.parse(JSON.stringify(answer).replaceAll(name, '<tool>'));
  const unknown = normalize(await b.call(tokens.access_token, 'no_such_tool', {}), 'no_such_tool');
  const args = { date: DATE, actionId: actionId(), capturedAt: CAPTURED };
  for (const name of [...REVIEW_TOOL_NAMES, ...LEARNING_TOOL_NAMES]) {
    const answer = await b.call(tokens.access_token, name, args);
    assert.deepEqual(normalize(answer, name), unknown, name);
  }
  assert.equal(b.backend.length, 0);
  // On the full Worker the same review read is a known tool (it reaches the backend schema path, not "unknown").
  const full = bridge(t, fullWorker);
  const { tokens: fullTokens } = await full.connect(STEP7_SCOPES);
  assert.notDeepEqual(normalize(await full.call(fullTokens.access_token, 'get_execution_review', { date: DATE }), 'get_execution_review'), unknown);
});

test('the forward-fix never grants the 60 KiB review body cap: every request keeps the 8 KiB cap', async () => {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'execution_review_save', arguments: { pad: 'x'.repeat(20_000) } } });
  const request = () => new Request('https://localhost/mcp', { method: 'POST', headers: { Host: 'localhost', 'Content-Type': 'application/json' }, body });
  assert.equal(await requestBodyLimit(request()), REVIEW_MAX_REQUEST_BODY_BYTES, 'full Worker (default)');
  assert.equal(await requestBodyLimit(request(), FULL_WORKER), REVIEW_MAX_REQUEST_BODY_BYTES);
  assert.equal(await requestBodyLimit(request(), REVIEW_TOOLS_HIDDEN), MCP_MAX_REQUEST_BODY_BYTES);
  const response = await handleMcpRequest(new Request('https://localhost/mcp', { method: 'POST',
    headers: { Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' }, body }), {}, {}, {}, REVIEW_TOOLS_HIDDEN);
  assert.equal(response.status, 413);
});

// ── deploy path ─────────────────────────────────────────────────────────────

test('deploy: --forward-fix only adds the forward-fix entry point and its version message; the default argv is unchanged', () => {
  const vars = { ACCESS_TEAM_DOMAIN: 'https://team.cloudflareaccess.com', ACCESS_POLICY_AUD: 'aud0123456789abcdef',
    CHRONASENSE_OWNER_SUBJECT: 'owner-sub', CHRONASENSE_ACTION_API_URL: 'https://fn.example.test/v1/query', CHRONASENSE_WORKER_HMAC_KEY_ID: 'key-1' };
  const varArgs = Object.entries(vars).flatMap(([name, value]) => ['--var', `${name}:${value}`]);
  assert.deepEqual(wranglerArgs(vars), ['deploy', ...varArgs]);
  assert.deepEqual(wranglerArgs(vars, { forwardFix: false }), wranglerArgs(vars));
  assert.deepEqual(wranglerArgs(vars, { dryRun: true }), ['deploy', ...varArgs, '--dry-run', '--outdir', '.wrangler-dist']);
  assert.equal(FORWARD_FIX_ENTRY, 'src/forward-fix.js');
  assert.deepEqual(wranglerArgs(vars, { forwardFix: true }), ['deploy', FORWARD_FIX_ENTRY, ...varArgs, '--message', FORWARD_FIX_MESSAGE]);
  assert.deepEqual(wranglerArgs(vars, { forwardFix: true, dryRun: true }).slice(-3), ['--dry-run', '--outdir', '.wrangler-dist-forward-fix']);
  // The message is not a binding: it is printed as is, while every value stays redacted.
  const printed = redacted(wranglerArgs(vars, { forwardFix: true })).join(' ');
  assert.ok(printed.includes(FORWARD_FIX_MESSAGE));
  for (const value of Object.values(vars)) assert.ok(!printed.includes(value), 'value redacted');
  // The forward-fix needs no binding of its own: the same five vars, the same gate.
  assert.equal(wranglerArgs(vars, { forwardFix: true }).filter(arg => arg === '--var').length, 5);
});

// ── the learning-only Worker (TASK-099) ─────────────────────────────────────

const LEARNING_ONLY_TOOL_NAMES = [
  'get_brain_dump', 'get_today', 'get_plan', 'get_item', 'get_intelligence',
  'brain_dump_add', 'plan_create', 'plan_set_completion', 'plan_edit', 'plan_move', 'plan_delete',
  'get_learning', 'get_learning_session', 'learning_plan_upsert', 'learning_session_prepare', 'learning_session_record_outcome',
];
const HIDDEN_REVIEW_TOOLS = ['execution_review_save', 'execution_review_correct', 'get_execution_review', 'get_execution_reviews', 'get_task_review_history'];
/** A grant from the full Worker or after the release reconnect: both step-up scopes. */
const RECONNECTED_SCOPES = [...STEP7_SCOPES, LEARNING_WRITE_SCOPE];

test('learning-only tools/list is exactly these 16 tools, each defined byte for byte as on the full Worker', async t => {
  const b = bridge(t, learningOnlyWorker);
  const { tokens } = await b.connect(RECONNECTED_SCOPES);
  const tools = await b.list(tokens.access_token);
  assert.deepEqual(tools.map(tool => tool.name), LEARNING_ONLY_TOOL_NAMES);
  assert.equal(sha256(tools.slice(0, 11)), EXISTING_TOOLS_SHA256, 'existing tool definitions changed');
  t.mock.restoreAll();
  const full = bridge(t, fullWorker);
  const fullTools = await full.list((await full.connect(RECONNECTED_SCOPES)).tokens.access_token);
  assert.equal(fullTools.length, 21);
  assert.deepEqual(tools, fullTools.filter(tool => !HIDDEN_REVIEW_TOOLS.includes(tool.name)));
});

test('no review tool is callable on the learning-only Worker: each answers exactly like an unknown tool, before the backend', async t => {
  assert.deepEqual([...HIDDEN_REVIEW_TOOLS].sort(), [...REVIEW_TOOL_NAMES].sort());
  const b = bridge(t, learningOnlyWorker);
  const { tokens } = await b.connect(RECONNECTED_SCOPES);
  const normalize = (answer, name) => JSON.parse(JSON.stringify(answer).replaceAll(name, '<tool>'));
  const unknown = normalize(await b.call(tokens.access_token, 'no_such_tool', {}), 'no_such_tool');
  const args = { date: DATE, actionId: actionId(), capturedAt: CAPTURED };
  for (const name of HIDDEN_REVIEW_TOOLS) assert.deepEqual(normalize(await b.call(tokens.access_token, name, args), name), unknown, name);
  // The learning tools are known: the same arguments fail their schema instead.
  for (const name of LEARNING_TOOL_NAMES) assert.notDeepEqual(normalize(await b.call(tokens.access_token, name, { ...args, extra: 1 }), name), unknown, name);
  assert.equal(b.backend.length, 0);
});

test('learning-only keeps the scopes: OAuth config is the full Worker\'s, and grants holding review.write keep working and refresh', async t => {
  const captured = {};
  for (const [name, variant] of [['full', FULL_WORKER], ['learning-only', LEARNING_ONLY]]) {
    createOAuthWorker(class { constructor(options) { captured[name] = options; } }, variant);
  }
  const { apiHandler: _fullApi, defaultHandler: fullDefault, ...fullConfig } = captured.full;
  const { apiHandler: _api, defaultHandler, ...config } = captured['learning-only'];
  assert.deepEqual(config, fullConfig);
  assert.equal(defaultHandler.fetch, fullDefault.fetch, 'the same /authorize handler');
  for (const scopes of [STEP7_SCOPES, RECONNECTED_SCOPES, [READ], [READ, BRAIN_DUMP_WRITE, PLAN_WRITE, REVIEW_WRITE, LEARNING_WRITE_SCOPE, 'offline_access']]) {
    const b = bridge(t, learningOnlyWorker);
    const { tokens } = await b.connect(scopes);
    const refreshed = await b.refresh(tokens);
    assert.deepEqual(refreshed.scope.split(' ').sort(), [...scopes].sort());
    assertSuccess(await b.call(refreshed.access_token, 'get_today', {}), 'get_today');
    t.mock.restoreAll();
  }
});

/** What a client reads before its first consent: the 401 challenge and the metadata it points to. */
async function offered(b) {
  const refused = await b.send(new Request(`${ISSUER}/mcp`, { method: 'POST', headers: { Host: new URL(RESOURCE).host, Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' }, body: '{}' }));
  assert.equal(refused.status, 401);
  const challenge = refused.headers.get('WWW-Authenticate'), metadata = /resource_metadata="([^"]+)"/.exec(challenge)[1];
  return { challenge: /scope="([^"]*)"/.exec(challenge)[1].split(' ').sort(), metadata: (await (await b.send(new Request(metadata))).json()).scopes_supported.sort() };
}
test('TASK-152: learning.write is offered at connect with the learning tools, not by the forward-fix; review.write by none', async t => {
  for (const [worker, scopes] of [[learningOnlyWorker, [READ, PLAN_WRITE, LEARNING_WRITE_SCOPE]], [fullWorker, [READ, PLAN_WRITE, LEARNING_WRITE_SCOPE]], [forwardFixWorker, [READ, PLAN_WRITE]]]) {
    assert.deepEqual(await offered(bridge(t, worker)), { challenge: [...scopes].sort(), metadata: [...scopes].sort() });
    t.mock.restoreAll();
  }
});
test('TASK-152: a connection of before, with read and plan write only, keeps every tool it had and its refresh; a learning write is refused, naming the scope', async t => {
  const b = bridge(t, learningOnlyWorker);
  const { tokens } = await b.connect([READ, PLAN_WRITE]);
  const refreshed = await b.refresh(tokens);
  assert.deepEqual(refreshed.scope.split(' ').sort(), [PLAN_WRITE, READ].sort());
  const calls = EXISTING_CALLS();
  for (const tool of EXISTING_TOOL_NAMES.filter(name => name !== 'brain_dump_add')) assertSuccess(await b.call(refreshed.access_token, tool, calls[tool]), tool);
  const sent = b.backend.length, refused = await b.call(refreshed.access_token, 'learning_plan_upsert', { actionId: actionId(), capturedAt: CAPTURED, title: 'Rust' });
  assert.match(JSON.stringify(refused), /The chronasense:learning\.write scope is required\./);
  assert.equal(b.backend.length, sent, 'nothing was sent');
});
test('TASK-152: a client that asks exactly for what is offered gets a grant that may write a Learning Plan', async t => {
  const b = bridge(t, learningOnlyWorker), { challenge } = await offered(b), { html, tokens } = await b.connect(challenge);
  assert.match(html, /learning plan/i, 'the permission page names it');
  await b.call(tokens.access_token, 'learning_plan_upsert', { actionId: actionId(), capturedAt: CAPTURED, title: 'Rust' });
  assert.ok(b.backend.length > 0, 'the write passed the permission check'); // the fixture backend does not know it, so the Worker asks again
});

test('all 11 existing tools succeed on the learning-only Worker, signing the same scopes as on the full Worker', async t => {
  const signed = {};
  for (const [name, worker] of [['full', fullWorker], ['learning-only', learningOnlyWorker]]) {
    const b = bridge(t, worker);
    const { tokens } = await b.connect([READ, BRAIN_DUMP_WRITE, PLAN_WRITE, REVIEW_WRITE, LEARNING_WRITE_SCOPE]);
    const calls = EXISTING_CALLS();
    for (const tool of EXISTING_TOOL_NAMES) assertSuccess(await b.call(tokens.access_token, tool, calls[tool]), tool);
    signed[name] = b.backend;
    t.mock.restoreAll();
  }
  assert.equal(signed['learning-only'].length, 11);
  assert.deepEqual(signed['learning-only'], signed.full);
});

test('learning-only: no review tool call gets the 60 KiB body cap; only the three learning writes keep theirs', async () => {
  assert.deepEqual(LEARNING_ONLY, { reviewTools: false, learningTools: true });
  const request = name => new Request('https://localhost/mcp', { method: 'POST',
    headers: { Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { pad: 'x'.repeat(20_000) } } }) });
  for (const name of [...HIDDEN_REVIEW_TOOLS, ...EXISTING_TOOL_NAMES, ...Object.keys(LEARNING_READ_TOOLS), 'no_such_tool']) {
    assert.equal(await requestBodyLimit(request(name), LEARNING_ONLY), MCP_MAX_REQUEST_BODY_BYTES, name);
  }
  for (const name of HIDDEN_REVIEW_TOOLS) assert.equal((await handleMcpRequest(request(name), {}, {}, {}, LEARNING_ONLY)).status, 413, name);
  // TASK-089: one learning session may be 40 KiB, so these writes need the larger cap on every Worker that offers them.
  for (const name of Object.keys(LEARNING_WRITE_TOOLS)) assert.equal(await requestBodyLimit(request(name), LEARNING_ONLY), REVIEW_MAX_REQUEST_BODY_BYTES, name);
});
