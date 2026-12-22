// functions/test/authority-boundary.test.js
//
// §3 STOP — AUTHORITY BOUNDARY VIOLATED, guarded two ways:
//   static : which module may hold which credential, proven from the source itself;
//   runtime: the privileged client refuses every non-infrastructure path before any token or network use, and a
//            failed user-scoped read can never be "rescued" by privileged access.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ApiError, AuthorityBoundaryViolation } from '../src/errors.js';
import { assertInfraPath, createInfraRtdb } from '../src/infra-rtdb.js';
import { APPROVED_SPECIFIERS, authorityViolations, specifiersOf } from './authority-scan.js';
import { OWNER, harness, signedRequest } from './support.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const source = file => readFileSync(path.join(SRC, file), 'utf8');
const SRC_FILES = readdirSync(SRC).filter(name => name.endsWith('.js'));
/** Every runtime module the deployment package ships (tests excluded). */
const PACKAGE_FILES = [
  'index.js',
  ...SRC_FILES.map(name => `src/${name}`),
  ...readdirSync(path.join(ROOT, 'shared')).filter(name => name.endsWith('.js')).map(name => `shared/${name}`),
].map(name => ({ name, text: readFileSync(path.join(ROOT, name), 'utf8') }));

test('static: the real package holds the boundary; only index.js loads Firebase, and only app/auth/functions', () => {
  assert.deepEqual(authorityViolations(PACKAGE_FILES), []);
  const entry = PACKAGE_FILES.find(file => file.name === 'index.js').text;
  assert.deepEqual(specifiersOf(entry).filter(s => s.startsWith('firebase')).sort(), [...APPROVED_SPECIFIERS]);
  assert.ok(PACKAGE_FILES.length >= SRC_FILES.length + 3, 'index.js, every src module and the packaged shared modules were scanned');
});

test('scan: the approved privileged infrastructure wiring stays allowed', () => {
  const approved = `import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
/** @param {ReturnType<import('./infra-rtdb.js').createInfraRtdb>} x */
`;
  assert.deepEqual(authorityViolations([{ name: 'index.js', text: approved }]), []);
  assert.deepEqual(authorityViolations([{ name: 'src/nonce-store.js', text: "/** @param {ReturnType<import('./infra-rtdb.js').createInfraRtdb>} x */\nimport { ApiError } from './errors.js';\n" }]), []);
});

test('scan: static Admin/domain misuse is rejected (Database/Firestore SDK, bare Admin namespace, client SDK, outside index.js)', () => {
  const cases = [
    ['index.js', "import { getDatabase } from 'firebase-admin/database';"],
    ['index.js', "import admin from 'firebase-admin';"],
    ['index.js', "import { getFirestore } from 'firebase-admin/firestore';"],
    ['index.js', "import { getDatabase } from 'firebase/database';"],
    ['index.js', "export { getDatabase } from '@firebase/database';"],
    ['src/brain-dump-query.js', "import { getAuth } from 'firebase-admin/auth';"],
    ['src/user-scoped-rtdb.js', "import { initializeApp } from 'firebase-admin/app';"],
    ['shared/brain-dump-model.js', "import 'firebase-admin/database';"],
    ['src/x.js', "import { Database } from '@google-cloud/firestore';"],
  ];
  for (const [name, text] of cases) assert.equal(authorityViolations([{ name, text }]).length, 1, `${name}: ${text}`);
});

test('scan: dynamic import() misuse is rejected, literal or computed', () => {
  const cases = [
    ['src/brain-dump-query.js', "const { getDatabase } = await import('firebase-admin/database');"],
    ['index.js', "const admin = await import( \"firebase-admin\" );"],
    ['src/x.js', "const m = await import(name);"],
    ['src/x.js', "const m = await import('firebase-' + 'admin/database');"],
    ['src/x.js', "const m = await import(`firebase-admin/database`);"],
  ];
  for (const [name, text] of cases) assert.ok(authorityViolations([{ name, text }]).length >= 1, `${name}: ${text}`);
});

test('scan: require() and createRequire misuse is rejected', () => {
  const cases = [
    ['src/x.js', "const admin = require('firebase-admin');"],
    ['index.js', "const { getDatabase } = require ('firebase-admin/database');"],
    ['src/x.js', "import { createRequire } from 'node:module';\nconst load = createRequire(import.meta.url);\nload('firebase-admin');"],
    ['shared/brain-dump-model.js', "const x = require('./plan-item-origin.js');"],
  ];
  for (const [name, text] of cases) assert.ok(authorityViolations([{ name, text }]).length >= 1, `${name}: ${text}`);
});

test('scan: comments cannot hide a load (import / require / createRequire through comments and newlines)', () => {
  const cases = [
    ['src/x.js', "await import /* comment */ ('firebase-admin/database');"],
    ['src/x.js', "await import /* c1 */ ( /* c2 */ 'firebase-admin/database' /* c3 */ );"],
    ['src/x.js', "await import // trailing comment\n  ('firebase-admin/database');"],
    ['src/x.js', "await import\n/* multi\n   line */\n('firebase-admin');"],
    ['index.js', "const m = await import /* x */ ('firebase-admin');"],
    ['src/x.js', "const a = require /* comment */ ('firebase-admin');"],
    ['src/x.js', "const a = require // c\n('firebase-admin');"],
    ['src/x.js', "const a = require\n/* c */\n(name);"],
    ['src/x.js', "import { createRequire /* x */ } from 'node:module';"],
    ['src/x.js', "const load = /* x */ createRequire(import.meta.url);"],
    ['src/x.js', "import /* c */ { getDatabase } /* c */ from /* c */ 'firebase-admin/database';"],
    ['src/x.js', "import { getDatabase }\n// c\nfrom 'firebase-admin/database';"],
    // A regex literal holding quotes or slashes must not swallow the code after it.
    ['src/x.js', "const re = /['\"`]/g; const m = await import('firebase-admin/database');"],
    ['src/x.js', "const s = x.replace(/\\//g, '_'); const a = require('firebase-admin');"],
    ['src/x.js', "const t = `${'x'}`; const a = require('firebase-admin');"],
  ];
  for (const [name, text] of cases) assert.ok(authorityViolations([{ name, text }]).length >= 1, `${name}: ${JSON.stringify(text)}`);
});

test('scan: comment-only and string-only mentions are not loads (no false positives)', () => {
  const harmless = [
    "// require('firebase-admin')\nexport const x = 1;",
    "// await import('firebase-admin/database')\nexport const x = 1;",
    "/* require('firebase-admin'); import('firebase-admin/database'); createRequire(import.meta.url) */\nexport const x = 1;",
    "/**\n * @param {ReturnType<import('firebase-admin/database').Database>} db  (JSDoc type only)\n */\nexport function f(db) {}",
    "export const note = \"call require('firebase-admin') or import('firebase-admin/database') -- never\";",
    "export const t = `require('firebase-admin') ${1 + 1} import(x)`;",
    "export const url = 'https://example.invalid/require(/'; const re = /require\\(x\\)/; const half = 4 / 2 / 1;",
    "export const emoji = '😀'; // require('firebase-admin')\nexport const y = 2;",
  ];
  for (const text of harmless) assert.deepEqual(authorityViolations([{ name: 'src/x.js', text }]), [], JSON.stringify(text));
  // Content after a harmless comment, string, template or emoji is still scanned.
  assert.equal(authorityViolations([{ name: 'src/x.js', text: "export const emoji = '😀'; /* ok */ const a = require('firebase-admin');" }]).length, 1);
});

test('scan: a regex literal right after a control-flow header is data, not a load; a real load there is still caught', () => {
  const harmless = [
    "if (x) /import('firebase-admin\\/database')/.test(y);",
    "while (x) /import('firebase-admin\\/database')/.test(y);",
    "for (;;) /import('firebase-admin\\/database')/.test(y);",
    "for (const k of ks) /require('firebase-admin')/.test(k);",
    "if (f(a, (b))) /createRequire(import.meta.url)/.exec(y);",
    "if (x) /require\\('firebase-admin'\\)/.test(y); else /import\\(\"firebase-admin\"\\)/.test(z);",
    "if (x)\n  /createRequire\\(x\\)/g.test(y);",
    "with (o) /require(x)/.test(y);",
  ];
  for (const text of harmless) assert.deepEqual(authorityViolations([{ name: 'src/x.js', text }]), [], JSON.stringify(text));
  const real = [
    ["if (x) import('firebase-admin/database');", 'src/x.js: loads firebase-admin/database'],
    ["while (x) import('firebase-admin');", 'src/x.js: loads firebase-admin'],
    ["for (;;) require('firebase-admin');", 'src/x.js: require()'],
    ["if (x) createRequire(import.meta.url);", 'src/x.js: createRequire'],
    ["if (x) /re/.test(y); await import('firebase-admin/database');", 'src/x.js: loads firebase-admin/database'],
    ["if (x) /import('a')/.test(y); const a = require('firebase-admin');", 'src/x.js: require()'],
  ];
  for (const [text, expected] of real) assert.deepEqual(authorityViolations([{ name: 'src/x.js', text }]), [expected], JSON.stringify(text));
  // A `)` that is NOT a control-flow header still means division, so the code after it stays code.
  assert.deepEqual(authorityViolations([{ name: 'src/x.js', text: "const r = (a) / b; const q = f(x) / 2; const m = require('firebase-admin');" }]), ['src/x.js: require()']);
});

test('scan fidelity: the lexer loses no real import of the package (every static import line is still seen)', () => {
  for (const file of PACKAGE_FILES) {
    const lines = [...file.text.matchAll(/^import\b[^'"]*?\bfrom\s*['"]([^'"]+)['"];?\s*$/gm)].map(m => m[1]);
    const seen = specifiersOf(file.text);
    for (const specifier of lines) assert.ok(seen.includes(specifier), `${file.name}: ${specifier}`);
  }
});

test('static: only infrastructure and the owner-approved completion adapter send privileged headers', () => {
  for (const file of PACKAGE_FILES.filter(file => !['src/infra-rtdb.js', 'src/completion-domain.js', 'index.js'].includes(file.name))) {
    // The dedicated endpoint RECEIVES the app token. Exempt only its exact incoming parser expression.
    const text = file.name === 'src/completion-api.js' ? file.text.replace('!/^Bearer [^\\s]+$/.test(authorization)', 'incomingTokenIsInvalid') : file.text;
    assert.ok(!/\bAuthorization\s*:|Bearer\s/.test(text), `${file.name} must not send a privileged Authorization header`);
  }
  // Runtime coupling only: JSDoc type references (`@param {ReturnType<import('./nonce-store.js')...>}`) are not loads.
  const code = text => text.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const file of ['user-scoped-rtdb.js', 'brain-dump-query.js', 'action-api.js', 'envelope.js', 'identity.js']) {
    assert.ok(!specifiersOf(code(source(file))).some(s => /infra-rtdb|nonce-store|receipts|completion-/.test(s)), `${file} must not import privileged infrastructure or the completion exception`);
  }
  // The domain query's only data dependency is the packaged copy of the shared, pure domain model.
  assert.deepEqual(specifiersOf(source('brain-dump-query.js')).filter(s => !s.startsWith('./') && !s.startsWith('node:')), ['../shared/brain-dump-model.js']);
});

test('static: index.js wires the domain reader with the ID-token provider only, never the Admin credential', () => {
  const entry = readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  const domainWiring = /domain:\s*createUserScopedRtdb\(\{([^}]*)\}\)/.exec(entry);
  assert.ok(domainWiring, 'domain reader wiring found');
  assert.equal(domainWiring[1].trim(), 'databaseUrl, idTokens');
  assert.match(entry, /createIdTokenProvider\(\{ authAdmin: getAuth\(\)/);
});

test('static: a read never creates a receipt (the request pipeline does not import the receipt store)', () => {
  assert.ok(!specifiersOf(source('action-api.js')).some(s => s.includes('receipts')));
});

test('runtime: the privileged client refuses every domain / non-infrastructure path before touching a token or the network', async () => {
  let tokenRequests = 0;
  let fetches = 0;
  const infra = createInfraRtdb({ databaseUrl: 'https://x.firebaseio.com', fetch: async () => { fetches++; return new Response('null'); }, getAccessToken: async () => { tokenRequests++; return 'admin'; } });
  const forbidden = [
    'rooms/uid_ownerUid123/brainDump', 'rooms/uid_victim', 'uid_ownerUid123/public', 'pairs/x', '', 'serverRequestNonces',
    'serverRequestNonces/../rooms', 'serverRequestNonces/a/b/c', 'serverActionReceiptsX/a', 'serverActionReceipts/a b', 'serverActionReceipts/a/b.json',
    'serverRequestNonces/a?x=1', '/serverRequestNonces/a',
  ];
  for (const bad of forbidden) {
    assert.throws(() => assertInfraPath(bad), AuthorityBoundaryViolation, bad);
    await assert.rejects(infra.get(bad), AuthorityBoundaryViolation, bad);
    await assert.rejects(infra.createIfAbsent(bad, {}), AuthorityBoundaryViolation, bad);
  }
  assert.equal(tokenRequests, 0);
  assert.equal(fetches, 0);
  assert.throws(() => assertInfraPath(undefined), AuthorityBoundaryViolation);
  assert.equal(assertInfraPath('serverActionReceipts/ownerUid123/act1_0b8f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4'), 'serverActionReceipts/ownerUid123/act1_0b8f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4');
});

test('runtime: when the user-scoped read is refused, the API fails closed; nothing privileged reads the domain instead', async () => {
  const domain = { reads: [], async readRoomCollection(identity, collection) { this.reads.push(collection); throw new ApiError('FORBIDDEN', 'refused', { reason: 'token-exchange-401' }); } };
  const h = harness({ domain });
  const response = await h.handle(signedRequest());
  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN');
  assert.ok(!('result' in response.body));
  await new Promise(resolve => setImmediate(resolve));
  for (const [, at] of h.infra.calls) assert.match(at, /^serverRequestNonces\//, 'privileged access stayed on its own nonce');
});

test('runtime: an authority-boundary violation anywhere is a closed failure with no detail leaked', async () => {
  const domain = { async readRoomCollection() { throw new AuthorityBoundaryViolation('x'); } };
  const response = await harness({ domain }).handle(signedRequest());
  assert.equal(response.status, 500);
  assert.equal(response.reason, 'authority-boundary');
  assert.ok(!JSON.stringify(response.body).includes('AUTHORITY'));
  assert.ok(!JSON.stringify(response.body).includes(OWNER.ownerFirebaseUid));
});

test('TASK-076 AT14: review code imports no plan writer and calls only review reads/write and read-only plan reads', () => {
  const PLAN_WRITERS = ['plan-create-action.js', 'plan-mutation-action.js', 'partner-plan-update.js', 'brain-dump-action.js', 'completion-domain.js', 'infra-rtdb.js'];
  const ALLOWED_DOMAIN_CALLS = new Set(['readRoomCollection', 'readExecutionReviewHead', 'readExecutionReviewRevisions', 'readExecutionReviewSummaries',
    'readTaskReviewIndex', 'readSeriesReviewIndex', 'readAppDayReview', 'patchExecutionReview']);
  const reviewModules = ['execution-review-action.js', 'execution-review-query.js'];
  const seen = new Set();
  const reachable = file => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const spec of specifiersOf(source(file))) if (spec.startsWith('./')) reachable(spec.slice(2));
  };
  for (const file of reviewModules) reachable(file);
  for (const writer of PLAN_WRITERS) assert.ok(!seen.has(writer), `${writer} is reachable from review code`);
  for (const file of reviewModules) {
    const calls = [...source(file).matchAll(/\bdomain\.([A-Za-z]+)\(/g)].map(match => match[1]);
    assert.ok(calls.length > 0);
    for (const name of calls) assert.ok(ALLOWED_DOMAIN_CALLS.has(name), `${file} calls domain.${name}`);
  }
  // plan-read.js (reached through createPlanRead) only ever READS.
  assert.ok(seen.has('plan-read.js'));
  assert.deepEqual([...source('plan-read.js').matchAll(/\bdomain\.([A-Za-z]+)\(/g)].map(match => match[1]), ['readRoomCollection']);
  // The only review write names the review node; no rooms/ path is ever built for writing.
  const transport = source('user-scoped-rtdb.js');
  const patchBody = transport.slice(transport.indexOf('async patchExecutionReview('), transport.indexOf('async readAppDayReview('));
  assert.match(patchBody, /executionReviewUrl\(identity, \[\], idToken\)/);
  assert.doesNotMatch(patchBody, /rooms\//);
});

test('TASK-088: learning code reads and writes only the learning documents and the one plan item it attaches; no Life Ledger, no timer', () => {
  const calls = file => [...new Set([...source(file).matchAll(/\bdomain\.([A-Za-z]+)\(/g)].map(match => match[1]))].sort();
  assert.deepEqual(calls('learning-query.js'), ['readLearningWithEtag'], 'a read never writes');
  assert.deepEqual(calls('learning-action.js'), ['putLearningIfMatch', 'readCalendarPlanWithEtag']);
  // The item write goes through the same conditional writer as every other plan command.
  assert.deepEqual([...source('learning-action.js').matchAll(/import \{([^}]*)\} from '\.\/plan-mutation-action\.js'/g)].map(match => match[1].trim()), ['readPhysical, wireForm, withoutLock, writePhysical']);
  for (const file of ['learning-query.js', 'learning-action.js']) assert.doesNotMatch(source(file).replace(/\/\/.*$/gm, ''), /life-?ledger|completeStep|timer|accounting/i, file);
});
