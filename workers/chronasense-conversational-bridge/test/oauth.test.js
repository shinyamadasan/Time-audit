import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createLocalJWKSet, exportJWK, SignJWT } from 'jose';

import { createOAuthWorker, handleDefaultRequest, OAUTH_PROVIDER_CONFIG,
  rejectInvalidTokenResource, requireAccessSubject } from '../src/index.js';
import { ISSUER, OFFLINE_ACCESS_SCOPE, PLAN_WRITE_SCOPE, READ_SCOPE, WRITE_SCOPE, RESOURCE } from '../src/mcp.js';

const NOW = 1_800_000_000;
const ACCESS_ISSUER = 'https://fixture.cloudflareaccess.com';
const OWNER_SUB = 'fixture-access-sub';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicJwk = await exportJWK(publicKey);
publicJwk.kid = 'fixture-key';
publicJwk.alg = 'RS256';
const jwks = createLocalJWKSet({ keys: [publicJwk] });
const env = { ACCESS_TEAM_DOMAIN: ACCESS_ISSUER, ACCESS_POLICY_AUD: 'fixture-audience',
  CHRONASENSE_OWNER_SUBJECT: OWNER_SUB };

async function assertion(overrides = {}) {
  return new SignJWT({ type: 'app', sub: OWNER_SUB, email: 'irrelevant@example.test',
    iss: ACCESS_ISSUER, aud: ['fixture-audience'], nbf: NOW - 5, exp: NOW + 300, ...overrides })
    .setProtectedHeader({ alg: 'RS256', kid: 'fixture-key' }).sign(privateKey);
}
const deps = { jwks, currentDate: new Date(NOW * 1000) };

test('OAuth configuration is CIMD-enabled, DCR-disabled, read by default with distinct Brain Dump and plan write scopes', () => {
  let options;
  createOAuthWorker(class { constructor(value) { options = value; } });
  assert.equal(options.clientIdMetadataDocumentEnabled, true);
  assert.equal(options.clientRegistrationEndpoint, undefined);
  assert.equal(options.apiRoute, '/mcp');
  assert.equal(options.authorizeEndpoint, '/authorize');
  assert.equal(options.tokenEndpoint, '/oauth/token');
  assert.deepEqual(options.scopesSupported, [READ_SCOPE, WRITE_SCOPE, PLAN_WRITE_SCOPE, 'chronasense:review.write', 'chronasense:learning.write', OFFLINE_ACCESS_SCOPE]); // TASK-077, TASK-089
  assert.equal(options.accessTokenTTL, 15 * 60);
  assert.equal(options.refreshTokenTTL, 14 * 24 * 60 * 60);
  // TASK-040: the connect-time challenge names read + plan write so Claude requests both up front. TASK-152: learning write too.
  assert.deepEqual(options.requiredScopes, [READ_SCOPE, PLAN_WRITE_SCOPE, 'chronasense:learning.write']);
  assert.equal(options.resourceMetadata.resource, RESOURCE);
  assert.equal(options.allowTokenExchangeGrant, false);
  assert.equal(ISSUER, 'https://chronasense-conversational-bridge.shinyamadasan.workers.dev');
  assert.equal(OAUTH_PROVIDER_CONFIG.clientRegistrationEndpoint, undefined);
});

test('Access JWT sub is the sole owner identity; email never chooses the account', async () => {
  const request = new Request(`${ISSUER}/authorize`, { headers: { 'Cf-Access-Jwt-Assertion': await assertion({ email: 'changed@example.test' }) } });
  assert.equal(await requireAccessSubject(request, env, deps), OWNER_SUB);
  await assert.rejects(requireAccessSubject(new Request(`${ISSUER}/authorize`, { headers: {
    'Cf-Access-Jwt-Assertion': await assertion({ sub: 'other', email: OWNER_SUB }) } }), env, deps));
  await assert.rejects(requireAccessSubject(new Request(`${ISSUER}/authorize`, { headers: {
    'Cf-Access-Jwt-Assertion': await assertion({ aud: ['wrong'] }) } }), env, deps));
  await assert.rejects(requireAccessSubject(request, { ...env, CHRONASENSE_OWNER_SUBJECT: '' }, deps));
});

test('Access gates /authorize and read consent; resource and scope are exact', async () => {
  const unauthenticated = await handleDefaultRequest(new Request(`${ISSUER}/authorize`), env, deps);
  assert.equal(unauthenticated.status, 401);
  const consent = {
    parseAuthRequest: async () => ({ scope: [READ_SCOPE], resource: RESOURCE }),
    describeConsent: async () => ({ clientName: 'Fixture client', redirectHost: 'chatgpt.com' }),
    beginConsent: async () => ({ handle: 'opaque', headers: new Headers() }),
  };
  const valid = new Request(`${ISSUER}/authorize?resource=${encodeURIComponent(RESOURCE)}`, {
    headers: { 'Cf-Access-Jwt-Assertion': await assertion() } });
  const result = await handleDefaultRequest(valid, { ...env, OAUTH_PROVIDER: consent }, deps);
  assert.equal(result.status, 200);
  assert.match(await result.text(), /read-only access/);
  const wrongResource = await handleDefaultRequest(new Request(`${ISSUER}/authorize?resource=https%3A%2F%2Fother.test%2Fmcp`, {
    headers: { 'Cf-Access-Jwt-Assertion': await assertion() } }), { ...env, OAUTH_PROVIDER: consent }, deps);
  assert.equal(wrongResource.status, 400);
  const wrongScope = await handleDefaultRequest(valid, { ...env, OAUTH_PROVIDER: {
    ...consent, parseAuthRequest: async () => ({ scope: ['chronasense:plan.write'], resource: RESOURCE }) } }, deps);
  assert.equal(wrongScope.status, 400);
});

test('offline access is consented for refresh while unknown scopes remain rejected', async () => {
  const scopes = [READ_SCOPE, OFFLINE_ACCESS_SCOPE];
  let completed;
  const oauth = {
    parseAuthRequest: async () => ({ scope: scopes, resource: RESOURCE }),
    describeConsent: async () => ({ clientName: 'Fixture client', redirectHost: 'chatgpt.com' }),
    beginConsent: async () => ({ handle: 'opaque', headers: new Headers() }),
    approveConsent: async () => ({ request: { scope: scopes, shown: { subject: OWNER_SUB, resource: RESOURCE } }, headers: new Headers() }),
    listUserGrants: async () => ({ items: [] }),
    completeAuthorization: async value => { completed = value; return { redirectTo: 'https://client.test/callback' }; },
  };
  const headers = { 'Cf-Access-Jwt-Assertion': await assertion() };
  const request = new Request(`${ISSUER}/authorize?resource=${encodeURIComponent(RESOURCE)}`, { headers });
  const consent = await handleDefaultRequest(request, { ...env, OAUTH_PROVIDER: oauth }, deps);
  assert.equal(consent.status, 200);
  const html = await consent.text();
  assert.match(html, /offline_access/);
  assert.match(html, /refresh token/);
  const approved = await handleDefaultRequest(new Request(`${ISSUER}/authorize`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'handle=opaque&decision=approve' }), { ...env, OAUTH_PROVIDER: oauth }, deps);
  assert.equal(approved.status, 302);
  assert.deepEqual(completed.scope, [READ_SCOPE, OFFLINE_ACCESS_SCOPE]);
  assert.equal(completed.revokeExistingGrants, false, 'a new grant never revokes the other ChatGPT holders');
  assert.equal(completed.userId, OWNER_SUB);
  const unknown = await handleDefaultRequest(request, { ...env, OAUTH_PROVIDER: {
    ...oauth, parseAuthRequest: async () => ({ scope: [READ_SCOPE, 'unknown:scope'], resource: RESOURCE }) } }, deps);
  assert.equal(unknown.status, 400);
});

test('Brain Dump write authorization requires explicit step-up consent and grants only requested scopes', async () => {
  const scopes = [READ_SCOPE, WRITE_SCOPE];
  let completed;
  const oauth = {
    parseAuthRequest: async () => ({ scope: scopes, resource: RESOURCE }),
    describeConsent: async () => ({ clientName: 'Fixture client', redirectHost: 'chatgpt.com' }),
    beginConsent: async () => ({ handle: 'opaque', headers: new Headers() }),
    approveConsent: async () => ({ request: { scope: scopes, shown: { subject: OWNER_SUB, resource: RESOURCE } }, headers: new Headers() }),
    listUserGrants: async () => ({ items: [] }),
    completeAuthorization: async value => { completed = value; return { redirectTo: 'https://client.test/callback' }; },
  };
  const headers = { 'Cf-Access-Jwt-Assertion': await assertion() };
  const page = await handleDefaultRequest(new Request(`${ISSUER}/authorize?resource=${encodeURIComponent(RESOURCE)}`, { headers }),
    { ...env, OAUTH_PROVIDER: oauth }, deps);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Allow Brain Dump capture creation/);
  const approved = await handleDefaultRequest(new Request(`${ISSUER}/authorize`, { method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'handle=opaque&decision=approve' }),
  { ...env, OAUTH_PROVIDER: oauth }, deps);
  assert.equal(approved.status, 302);
  assert.deepEqual(completed.scope, [WRITE_SCOPE, READ_SCOPE]);
  assert.equal(completed.userId, OWNER_SUB);
});

test('token grant requires the canonical resource but no Access assertion', async () => {
  const form = resource => new Request(`${ISSUER}/oauth/token`, { method: 'POST',
    body: new URLSearchParams({ grant_type: 'authorization_code', resource }) });
  assert.equal((await rejectInvalidTokenResource(form('https://other.test/mcp'))).status, 400);
  assert.equal(await rejectInvalidTokenResource(form(RESOURCE)), null);
  const oversized = new Request(`${ISSUER}/oauth/token`, { method: 'POST',
    body: new URLSearchParams({ grant_type: 'authorization_code', resource: RESOURCE, padding: 'x'.repeat(9000) }) });
  assert.equal((await rejectInvalidTokenResource(oversized)).status, 413);
});

test('Access-gated consent POST accepts 8192 bytes, rejects 8193 and malformed form safely', async () => {
  const calls = [];
  const oauth = {
    async approveConsent(_request, handle) { calls.push(['approve', handle]); return { request: { scope: [READ_SCOPE], shown: { subject: OWNER_SUB, resource: RESOURCE } }, headers: new Headers() }; },
    async listUserGrants() { return { items: [] }; },
    async denyConsent(_request, handle) { calls.push(['deny', handle]); return { headers: new Headers() }; },
    async completeAuthorization() { calls.push(['complete']); return { redirectTo: 'https://client.test/callback' }; },
  };
  const send = async (body, headers = {}) => handleDefaultRequest(new Request(`${ISSUER}/authorize`, {
    method: 'POST', body, headers }), { ...env, OAUTH_PROVIDER: oauth }, deps);
  const exact = `handle=${'x'.repeat(8192 - 'handle='.length)}`;
  assert.equal((await send(exact)).status, 401);
  assert.deepEqual(calls, []);
  const auth = { 'Cf-Access-Jwt-Assertion': await assertion(), 'Content-Type': 'application/x-www-form-urlencoded' };
  assert.equal((await send(exact, auth)).status, 302);
  assert.deepEqual(calls, [['deny', 'x'.repeat(8192 - 'handle='.length)]]);
  calls.length = 0;
  assert.equal((await send(exact + 'x', auth)).status, 413);
  assert.deepEqual(calls, []);
  assert.equal((await send('handle=x&decision=approve', { ...auth, 'Content-Type': 'text/plain' })).status, 400);
  assert.equal((await send('incomplete multipart', { ...auth, 'Content-Type': 'multipart/form-data; boundary=x' })).status, 400);
  assert.deepEqual(calls, []);
  assert.equal((await send('handle=x&decision=approve', auth)).status, 302);
  assert.deepEqual(calls, [['approve', 'x'], ['complete']]);
});
