import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, generateKeyPairSync, randomBytes } from 'node:crypto';
import { registerHooks } from 'node:module';
import { exportJWK, SignJWT } from 'jose';

import worker, { createOAuthWorker } from '../src/index.js';
import { ISSUER, RESOURCE } from '../src/mcp.js';

// The real provider imports WorkerEntrypoint. Supply the same Node shim as grant-coexistence.test.js.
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
const CONNECT_SCOPES = [READ, PLAN_WRITE, BRAIN_DUMP_WRITE];
// TASK-077 adds the review write scope to the authorization server catalogue, TASK-089 the learning write scope (connect
// scopes are unchanged). A grant from before TASK-089 holds these five.
const CHATGPT_SCOPES = [READ, BRAIN_DUMP_WRITE, PLAN_WRITE, 'chronasense:review.write', 'offline_access'];
const OWNER = 'access-sub-owner-a';
const SECOND = 'access-sub-second-b';
const UNKNOWN = 'access-sub-unknown';
const ACCESS_ISSUER = 'https://access.fixture.test';
const BACKEND_ORIGIN = 'https://action-api.fixture.test';
const SIGNING_KEY = 'ab'.repeat(32);
const OWNER_CLIENT = client('chatgpt');
const CLAUDE_CLIENT = client('claude');
const DATE = '2026-12-04';
const TARGET = { store: 'calendar', id: `cal1:${DATE}` };
const PARAMETERS = { target: TARGET, title: 'Fixture appointment' };
const CREATE = { ...PARAMETERS, actionId: 'act1_0b8f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4',
  capturedAt: '2026-12-03T18:00:00.000Z' };
const EDIT = { ...CREATE, itemId: 'fixture-item', expectedRevision: `rev1:${'a'.repeat(43)}` };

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

// KV calls used by the real provider for CIMD, consent, grants and tokens.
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
    for (const name of keys) {
      if (await this.get(name) !== null) {
        const { expiration, metadata } = this.entries.get(name);
        liveKeys.push({ name, expiration, metadata });
      }
    }
    return { keys: liveKeys, list_complete: true, cursor: '' };
  }
}

function backendResponse(path, { requestId, kind, actionId }) {
  const authority = { authority: 'plan_authority', access: 'user_scoped', readAt: CREATE.capturedAt };
  const target = { ...TARGET, date: DATE };
  const revision = 'rev1:fixture';
  if (path === '/v1/query' && kind === 'get_today') {
    const day = { ...target, timezone: 'UTC', startMs: Date.parse(DATE), endMs: Date.parse('2026-12-05'),
      boundaryTime: '00:00' };
    return Response.json({ contractVersion: 1, requestId, kind, authority,
      result: { date: DATE, timezone: day.timezone, plan: { target: day, items: [], state: 'absent', revision },
        attention: [], notes: [] } });
  }
  assert.equal(path, '/v1/command');
  assert.equal(kind, 'plan_create');
  return Response.json({ contractVersion: 1, requestId, kind, authority,
    result: { actionId, itemId: `api1_${actionId.slice(5)}`, target, schedule: null,
      createdAt: CREATE.capturedAt, revision, idempotentReplay: false } });
}

function bridge(t) {
  const env = { OAUTH_KV: new MemoryKV(), ACCESS_TEAM_DOMAIN: ACCESS_ISSUER, ACCESS_POLICY_AUD: 'fixture-audience',
    CHRONASENSE_OWNER_SUBJECT: OWNER, CHRONASENSE_SECOND_SUBJECT: SECOND,
    CHRONASENSE_ACTION_API_URL: `${BACKEND_ORIGIN}/v1/query`,
    CHRONASENSE_WORKER_HMAC_KEY_ID: 'fixture-key-1', CHRONASENSE_WORKER_HMAC_KEY_HEX: SIGNING_KEY };
  const ctx = { waitUntil() {}, passThroughOnException() {} };
  const backend = [];
  const cimd = new Set();
  const unexpectedFetches = [];
  t.after(() => assert.deepEqual(unexpectedFetches, []));
  // Serve fixture Access keys and CIMDs over the fetch seam. JWT verification, CIMD validation
  // and the signed Action API request all run in the shipped code.
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    if (url.href === `${ACCESS_ISSUER}/cdn-cgi/access/certs`) return Response.json({ keys: [publicJwk] });
    for (const metadata of [OWNER_CLIENT, CLAUDE_CLIENT]) {
      if (url.href === metadata.client_id) {
        cimd.add(metadata.client_id);
        return Response.json(metadata);
      }
    }
    if (url.origin === BACKEND_ORIGIN) {
      const { method, body } = init;
      const headers = new Headers(init.headers);
      backend.push({ path: url.pathname, method, headers, body });
      return backendResponse(url.pathname, JSON.parse(body));
    }
    unexpectedFetches.push(url.href);
    throw new Error(`Unexpected outbound fetch: ${url.href}`);
  });

  const send = (request, bindings = env) => worker.fetch(request, bindings, ctx);
  // Issue compatibility fixtures with the pre-release challenge config, using the same KV and
  // production OAuth handlers. Calls and refresh after the upgrade use the exported Worker.
  const legacy = createOAuthWorker(class extends OAuthProvider {
    constructor(config) { super({ ...config, requiredScopes: [READ] }); }
  });
  const sendLegacy = request => legacy.fetch(request, env, ctx);

  async function consent(subject, metadata, scopes, transport = send) {
    const verifier = randomBytes(32).toString('base64url');
    const [redirect] = metadata.redirect_uris;
    const url = new URL('/authorize', ISSUER);
    url.search = new URLSearchParams({ response_type: 'code', client_id: metadata.client_id, redirect_uri: redirect,
      scope: scopes.join(' '), resource: RESOURCE, state: 'fixture-state', code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url') });
    const access = { 'Cf-Access-Jwt-Assertion': await accessJwt(subject) };
    const page = await transport(new Request(url, { headers: access }));
    return { page, url, access, verifier, redirect, clientId: metadata.client_id, transport };
  }

  async function connect(subject, metadata, scopes, transport) {
    const { page, url, access, verifier, redirect, clientId, transport: exchange } =
      await consent(subject, metadata, scopes, transport);
    const html = await page.text();
    assert.equal(page.status, 200, html);
    const handle = /name="handle" value="([^"]+)"/.exec(html)?.[1];
    assert.ok(handle, 'consent page has an approval handle');
    const cookie = page.headers.get('Set-Cookie')?.split(';')[0];
    assert.ok(cookie, 'consent page sets a state cookie');
    const approved = await exchange(form(url, { decision: 'approve',
      handle: handle.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))) }, { ...access, Cookie: cookie }));
    assert.equal(approved.status, 302);
    const callback = new URL(approved.headers.get('Location'));
    assert.equal(callback.origin + callback.pathname, redirect);
    assert.equal(callback.searchParams.get('state'), 'fixture-state');
    const code = callback.searchParams.get('code');
    assert.ok(code, 'approval returned an authorization code');
    const tokens = await tokenResponse(exchange, { grant_type: 'authorization_code', code, code_verifier: verifier,
      client_id: clientId, redirect_uri: redirect });
    return { html, tokens };
  }

  const refresh = (metadata, tokens) => tokenResponse(send, { grant_type: 'refresh_token',
    refresh_token: tokens.refresh_token, client_id: metadata.client_id });
  const call = (token, name, args, bindings) => send(mcpRequest(token, name, args), bindings);
  return { backend, cimd, env, send, sendLegacy, consent, connect, refresh, call };
}

function form(url, fields, headers = {}) {
  return new Request(url, { method: 'POST', headers, body: new URLSearchParams(fields) });
}

async function tokenResponse(send, fields) {
  const response = await send(form(`${ISSUER}/oauth/token`, { ...fields, resource: RESOURCE }));
  const tokens = await response.json();
  assert.equal(response.status, 200, tokens.error);
  assert.ok(tokens.access_token && tokens.refresh_token, 'provider issued both tokens');
  return tokens;
}

function assertScopes(tokens, expected) {
  assert.deepEqual(tokens.scope.split(' ').sort(), [...expected].sort());
}

function mcpRequest(token, name = 'get_today', args = {}) {
  const headers = { Host: new URL(RESOURCE).host,
    Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(RESOURCE, { method: 'POST', headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
}

async function rpc(response) {
  const body = await response.text();
  assert.equal(response.status, 200, body);
  const line = body.split(/\r?\n/).find(value => value.startsWith('data: '));
  return JSON.parse(line ? line.slice(6) : body);
}

async function assertToolSuccess(response, kind) {
  const answer = await rpc(response);
  assert.equal(answer.result?.structuredContent?.kind, kind, JSON.stringify(answer));
  assert.equal(answer.result.isError, undefined);
}

function assertSignedCall({ path, method, headers, body }, subject, scope) {
  const digest = createHash('sha256').update(body).digest('hex');
  const header = name => headers.get(`x-chronasense-${name}`);
  assert.equal(header('subject'), subject);
  assert.equal(header('scopes'), scope);
  const message = ['chronasense-worker-auth-v1', header('key-id'), header('service'), method, path,
    header('timestamp'), header('request-id'), subject, scope, digest].join('\n');
  const signature = createHmac('sha256', Buffer.from(SIGNING_KEY, 'hex')).update(message).digest('hex');
  assert.equal(header('signature'), signature);
  const { requestId, ...payload } = JSON.parse(body);
  assert.equal(requestId, header('request-id'));
  return payload;
}

test('advertises read, plan write and Brain Dump write in the challenge and protected-resource metadata', async t => {
  const { send } = bridge(t);
  const denied = await send(mcpRequest());
  const resource = await send(new Request(`${ISSUER}/.well-known/oauth-protected-resource/mcp`));
  const server = await send(new Request(`${ISSUER}/.well-known/oauth-authorization-server`));
  assert.equal(denied.status, 401);
  assert.equal(resource.status, 200);
  assert.equal(server.status, 200);
  // Compare both advertising surfaces together so the scope mutation shows both differences.
  assert.deepEqual({
    challengeScope: /\bscope="([^"]*)"/.exec(denied.headers.get('WWW-Authenticate') ?? '')?.[1],
    resourceScopes: (await resource.json()).scopes_supported,
    serverScopes: (await server.json()).scopes_supported?.sort()
  }, { challengeScope: CONNECT_SCOPES.join(' '), resourceScopes: CONNECT_SCOPES, serverScopes: [...CHATGPT_SCOPES, 'chronasense:learning.write'].sort() });
});

test('the release keeps pre-release read-only grants readable and refreshable without gaining write access', async t => {
  const b = bridge(t);
  const { tokens } = await b.connect(OWNER, OWNER_CLIENT, [READ], b.sendLegacy);
  assertScopes(tokens, [READ]);
  await assertToolSuccess(await b.call(tokens.access_token), 'get_today');
  const renewed = await b.refresh(OWNER_CLIENT, tokens);
  assertScopes(renewed, [READ]);
  await assertToolSuccess(await b.call(renewed.access_token), 'get_today');
  assert.equal(b.backend.length, 2);
  b.backend.forEach(call => assertSignedCall(call, OWNER, READ));
  b.backend.length = 0;

  for (const token of [tokens.access_token, renewed.access_token]) {
    for (const [name, args] of [['plan_create', CREATE], ['plan_edit', EDIT]]) {
      const { result } = await rpc(await b.call(token, name, args));
      assert.equal(result.isError, true);
      const [challenge] = result._meta['mcp/www_authenticate'];
      assert.match(challenge, /error="insufficient_scope"/);
      assert.match(challenge, /scope="chronasense:read chronasense:plan\.write"/);
    }
  }
  assert.equal(b.backend.length, 0, 'neither refused write reached the Action API');
});

test('a pre-release ChatGPT grant keeps all four scopes, reads and writes across refresh', async t => {
  const b = bridge(t);
  const { tokens } = await b.connect(OWNER, OWNER_CLIENT, CHATGPT_SCOPES, b.sendLegacy);
  for (const afterRefresh of [false, true]) {
    const grant = afterRefresh ? await b.refresh(OWNER_CLIENT, tokens) : tokens;
    assertScopes(grant, CHATGPT_SCOPES);
    await assertToolSuccess(await b.call(grant.access_token), 'get_today');
    await assertToolSuccess(await b.call(grant.access_token, 'plan_create', CREATE), 'plan_create');
  }
  assert.equal(b.backend.length, 4);
  const [read, write, refreshedRead, refreshedWrite] = b.backend;
  for (const call of [read, refreshedRead]) assertSignedCall(call, OWNER, READ);
  for (const call of [write, refreshedWrite]) assertSignedCall(call, OWNER, PLAN_WRITE);
});

test('two CIMD clients for one subject keep independent grants and usable tokens', async t => {
  const b = bridge(t);
  const { tokens: chatgpt } = await b.connect(OWNER, OWNER_CLIENT, CHATGPT_SCOPES, b.sendLegacy);
  const { tokens: claude } = await b.connect(OWNER, CLAUDE_CLIENT, CONNECT_SCOPES);
  assert.deepEqual(b.cimd, new Set([OWNER_CLIENT.client_id, CLAUDE_CLIENT.client_id]));
  assertScopes(claude, CONNECT_SCOPES);
  await assertToolSuccess(await b.call(chatgpt.access_token), 'get_today');
  const renewed = await b.refresh(OWNER_CLIENT, chatgpt);
  assertScopes(renewed, CHATGPT_SCOPES);
  await assertToolSuccess(await b.call(renewed.access_token), 'get_today');
  await assertToolSuccess(await b.call(claude.access_token, 'plan_create', CREATE), 'plan_create');
  assert.equal(b.backend.length, 3);
  assertSignedCall(b.backend[2], OWNER, PLAN_WRITE);
});

test('the second subject signs as itself, and forged or no-longer-allowlisted identities are refused', async t => {
  const b = bridge(t);
  const { tokens } = await b.connect(SECOND, CLAUDE_CLIENT, CONNECT_SCOPES);
  await assertToolSuccess(await b.call(tokens.access_token, 'plan_create', CREATE), 'plan_create');
  assert.equal(b.backend.length, 1);
  const command = assertSignedCall(b.backend[0], SECOND, PLAN_WRITE);
  const actorRef = createHash('sha256').update(`chronasense-action-actor-v1\n${SECOND}`).digest('base64url');
  assert.equal(command.actionProvenance.actorRef, `actor1:${actorRef}`);
  b.backend.length = 0;

  // The owner prefix cannot rebind the second subject's provider-issued access token.
  const [subject, grantId, secret] = tokens.access_token.split(':');
  assert.equal(subject, SECOND);
  const forged = await b.call(`${OWNER}:${grantId}:${secret}`, 'plan_create', CREATE);
  assert.equal(forged.status, 401);
  const override = await rpc(await b.call(tokens.access_token, 'plan_create', { ...CREATE, subject: OWNER }));
  assert.ok(override.error?.code === -32602 || override.result?.isError, JSON.stringify(override));
  const denied = await rpc(await b.call(tokens.access_token, 'plan_create', CREATE,
    { ...b.env, CHRONASENSE_SECOND_SUBJECT: undefined }));
  assert.equal(denied.result.isError, true);
  assert.match(denied.result._meta['mcp/www_authenticate'][0], /error="invalid_token"/);
  const { page } = await b.consent(UNKNOWN, CLAUDE_CLIENT, CONNECT_SCOPES);
  assert.equal(page.status, 401);
  assert.equal(b.backend.length, 0);
});

test('retrying plan_create preserves the signed command, action ID and capture time', async t => {
  const b = bridge(t);
  const { tokens } = await b.connect(OWNER, CLAUDE_CLIENT, CONNECT_SCOPES);
  await assertToolSuccess(await b.call(tokens.access_token, 'plan_create', CREATE), 'plan_create');
  await assertToolSuccess(await b.call(tokens.access_token, 'plan_create', CREATE), 'plan_create');
  assert.equal(b.backend.length, 2);
  // Each HTTP attempt has its own transport request ID. Compare the whole command after removing it.
  const [first, retry] = b.backend.map(call => assertSignedCall(call, OWNER, PLAN_WRITE));
  assert.deepEqual(retry, first);
  assert.equal(first.actionId, CREATE.actionId);
  assert.equal(first.actionProvenance.actionId, CREATE.actionId);
  assert.equal(first.actionProvenance.capturedAt, CREATE.capturedAt);
  assert.deepEqual(first.parameters, PARAMETERS);
});

test('connect consent names both writes, grants the three requested scopes and allows brain_dump_add', async t => {
  const b = bridge(t);
  const { html, tokens } = await b.connect(OWNER, CLAUDE_CLIENT, CONNECT_SCOPES);
  assert.match(html, /Allow Brain Dump capture and plan task changes\?/);
  assert.match(html, /It also grants <code>chronasense:plan\.write<\/code>/);
  assert.match(html, /It also grants <code>chronasense:brain-dump\.write<\/code>/);
  assertScopes(tokens, CONNECT_SCOPES);
  // The fixture backend has no Brain Dump answer: what matters is that no scope challenge stops the call.
  const { result } = await rpc(await b.call(tokens.access_token, 'brain_dump_add',
    { actionId: CREATE.actionId, capturedAt: CREATE.capturedAt, text: 'Fixture thought' }));
  assert.equal(result._meta?.['mcp/www_authenticate'], undefined);
  assert.equal(b.backend.length, 1);
  assertSignedCall(b.backend[0], OWNER, BRAIN_DUMP_WRITE);
});
