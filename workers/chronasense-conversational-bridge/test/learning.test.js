// TASK-089 (DECISIONS #67): the five learning tools. The backend is the real Action API pipeline (functions/src) over the
// TASK-088 store double (functions/test/learning-support.js); material links are answered by a stubbed fetch. What an
// uncertain result may not say is checked on the text a model reads as well as on the structured answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, webcrypto } from 'node:crypto';
import { createLocalJWKSet, exportJWK, SignJWT } from 'jose';

import { FULL_WORKER, handleMcpRequest, ISSUER, KNOWN_SCOPES, LEARNING_ONLY, LEARNING_READ_TOOLS, LEARNING_RETRY_DELAYS_MS, LEARNING_RETRY_WINDOW_MS, LEARNING_WRITE_SCOPE, LEARNING_WRITE_TOOLS, MAX_TOOL_INPUT_ELEMENTS,
  MCP_MAX_REQUEST_BODY_BYTES, PLAN_WRITE_SCOPE, READ_SCOPE, requestBodyLimit, RESOURCE, REVIEW_MAX_REQUEST_BODY_BYTES, REVIEW_TOOLS_HIDDEN, REVIEW_WRITE_SCOPE, WRITE_SCOPE } from '../src/mcp.js';
import { MAX_REQUEST_BYTES } from '../src/action-client.js';
import { PROBE_LIMITS } from '../src/reachability.js';
import { OAUTH_PROVIDER_CONFIG, handleDefaultRequest } from '../src/index.js';
import { LEARNING_LIMITS } from '../../../functions/src/envelope.js';
import { validateReviewInput } from '../../../execution-review-model.js';
import { ApiError } from '../../../functions/src/errors.js';
import { KEY, NOW_MS, OWNER } from '../../../functions/test/support.js';
import { TOMORROW, api, item, lost, once, plan, record, revisionOf } from '../../../functions/test/learning-support.js';

const UPSERT = 'learning_plan_upsert', PREPARE = 'learning_session_prepare', OUTCOME = 'learning_session_record_outcome';
const subject = OWNER.ownerSubject;
const env = { CHRONASENSE_OWNER_SUBJECT: subject, CHRONASENSE_ACTION_API_URL: 'https://example.test/v1/query',
  CHRONASENSE_WORKER_HMAC_KEY_ID: 'test-key-1', CHRONASENSE_WORKER_HMAC_KEY_HEX: KEY.toString('hex') };
const nowSeconds = Math.floor(NOW_MS / 1000);
const CAPTURED = new Date(NOW_MS).toISOString();
const LEARNING = [READ_SCOPE, LEARNING_WRITE_SCOPE], ATTACHING = [...LEARNING, PLAN_WRITE_SCOPE];
const LINK = 'https://example.org/closures';
const CONTENT = { objectives: ['Explain closures'], materials: [{ title: 'Guide', url: LINK, kind: 'article' }], timebox: { learn: 20, do: 20, verify: 10 },
  exercises: ['Write a counter'], verification: ['Explain it without notes'], expectedOutcome: 'Can write a closure' };
const SENTINEL = 'SENTINEL-learning-text-do-not-repeat';
let sequence = 0;
const act = () => ({ actionId: `act1_${(++sequence).toString(16).padStart(8, '0')}-3d4a-4b5c-8d6e-7f8091a2b3c4`, capturedAt: CAPTURED });
const prepareArgs = (overrides = {}) => ({ ...act(), planId: 'p1', stepId: 's2', ...CONTENT, ...overrides });
const attachTo = value => ({ target: { store: 'calendar', id: TOMORROW }, itemId: value.id, itemRevision: revisionOf(value) });

const ctx = scope => ({ auth: { token: 'fixture-token', audience: RESOURCE, expiresAt: nowSeconds + 300, scope, userId: subject },
  props: { ownerSubject: subject, resource: RESOURCE, issuer: ISSUER, notBefore: nowSeconds - 1 } });
const rpc = (method, params) => JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
const post = body => new Request('https://localhost/mcp', { method: 'POST',
  headers: { Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' }, body });
async function message(response) {
  const body = await response.text();
  const line = body.split(/\r?\n/).find(value => value.startsWith('data: '));
  return JSON.parse(line ? line.slice(6) : body);
}
const tool = async (name, args, deps, scope = ATTACHING) => (await message(await handleMcpRequest(post(rpc('tools/call', { name, arguments: args })), env, deps, ctx(scope)))).result;
const text = result => result.content[0].text;
/** The answer of a call that succeeded. The text a client shows starts with the same message. */
const saved = result => {
  assert.equal(result.isError, undefined, JSON.stringify(result).slice(0, 800));
  if (result.structuredContent.message) assert.ok(text(result).startsWith(`${result.structuredContent.message}\n`));
  return result.structuredContent;
};
const DEFAULT_SEED = () => ({ plans: [plan()] });

/** The real backend behind the Worker's fetch. `via(call, forward)` may lose an answer; `web` answers the link checks. */
function backend(seed = DEFAULT_SEED(), hooks = {}, { via = (_call, forward) => forward(), web = async () => new Response(null, { status: 200 }) } = {}) {
  const a = api(seed, hooks);
  const sent = [], probed = [], slept = [];
  const forward = async (url, init) => {
    const result = await a.handle({ method: init.method, path: new URL(url).pathname, rawHeaders: Object.entries(init.headers).flat(), rawBody: new TextEncoder().encode(init.body) });
    return new Response(result.payload, { status: result.status });
  };
  const deps = { nowSeconds, cryptoImpl: webcrypto, now: () => NOW_MS, sleep: async ms => { slept.push(ms); },
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      sent.push({ body, bytes: new TextEncoder().encode(init.body).length, scopes: init.headers['x-chronasense-scopes'] });
      return body.actionId ? via(sent.length, () => forward(url, init)) : forward(url, init);
    },
    probeFetch: async (url, init) => { probed.push({ url, ...init }); return web(url, init); } };
  const run = (name, args, scope) => tool(name, args, deps, scope);
  const planRevision = async planId => saved(await run('get_learning', { planId })).result.plan.revision;
  const session = async sessionId => saved(await run('get_learning_session', { sessionId })).result;
  return { a, deps, sent, probed, slept, run, planRevision, session };
}
/** Nothing may be called. */
const untouched = () => {
  const calls = [];
  const note = name => async () => { calls.push(name); throw new Error('must not be called'); };
  return { calls, deps: { nowSeconds, cryptoImpl: webcrypto, now: () => NOW_MS, commandActionApi: note('command'), queryActionApi: note('query'), probeFetch: note('probe'), fetchImpl: note('fetch') } };
};
/** The Worker over one fixed backend answer or error. */
const fixed = answer => ({ nowSeconds, cryptoImpl: webcrypto, now: () => NOW_MS, sleep: async () => {}, probeFetch: async () => new Response(null, { status: 200 }),
  commandActionApi: async (_env, { command }) => { if (answer instanceof Error) throw answer;
    return { contractVersion: 1, requestId: 'r', kind: command.kind, authority: { authority: 'learning', access: 'user_scoped', readAt: CAPTURED },
      result: { actionId: command.actionId, changed: true, deleted: false, superseded: false, revision: REVISION, previousRevision: command.expectedRevision, idempotentReplay: false, ...answer } }; } });
const failure = (code, details, words = 'Refused.') => Object.assign(new Error(words), { code, details });
const REVISION = `lrn1:${'r'.repeat(43)}`;
const session = (overrides = {}) => ({ sessionId: 'ls1_x', created: true, readiness: { status: 'ready', reasons: [] }, attachment: null, ...overrides });

/** What every uncertain answer has to be, whatever its kind: an error, never a success, and no way to a blind redo. */
function uncertain(result, outcome) {
  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.outcome, outcome);
  assert.equal(result.structuredContent.mayHaveCommitted, true);
  assert.ok(text(result).startsWith(`${result.structuredContent.message}\n`));
  const { retry: _retry, ...rest } = result.structuredContent; // the retry repeats the caller's own expectedRevision
  assert.doesNotMatch(JSON.stringify(rest), /lrn1:/, 'no revision that could be taken for a read one');
  return result.structuredContent;
}

// ── the tool surface ────────────────────────────────────────────────────────

test('tools/list: two reads and three writes, their schemes, and no parameter for reachability or readiness at any depth', async () => {
  const tools = (await message(await handleMcpRequest(post(rpc('tools/list', {})), env, { nowSeconds }, ctx([READ_SCOPE])))).result.tools;
  const learning = Object.fromEntries(tools.slice(16).map(entry => [entry.name, entry]));
  assert.deepEqual(Object.keys(learning), ['get_learning', 'get_learning_session', UPSERT, PREPARE, OUTCOME]);
  const keys = node => (node && typeof node === 'object' ? [...(node.properties ? Object.keys(node.properties) : []), ...Object.values(node).flatMap(keys)] : []);
  for (const [name, entry] of Object.entries(learning)) {
    const write = Object.hasOwn(LEARNING_WRITE_TOOLS, name);
    assert.deepEqual(entry.securitySchemes, [{ type: 'oauth2', scopes: write ? LEARNING : [READ_SCOPE] }], name);
    assert.deepEqual(entry._meta.securitySchemes, entry.securitySchemes, name);
    // Only the preparation reaches out to addresses a caller names.
    assert.deepEqual(entry.annotations, { readOnlyHint: !write, destructiveHint: false, openWorldHint: name === PREPARE }, name);
    assert.equal(entry.inputSchema.type, 'object', name);
    assert.equal(entry.inputSchema.additionalProperties, false, name);
    assert.deepEqual(keys(entry.inputSchema).filter(key => /reach|checked|read(y|iness)|prep|status/i.test(key)), [], name);
  }
  assert.ok(!tools.some(entry => /learning/.test(entry.name) && /delete|remove|complete|detach/.test(entry.name)));
  assert.deepEqual(learning[OUTCOME].inputSchema.required.sort(), ['actionId', 'capturedAt', 'expectedRevision', 'outcome', 'sessionId']);
});

test('tool texts carry the binding rules (review notes 1 to 9)', () => {
  for (const [name, { description }] of Object.entries(LEARNING_WRITE_TOOLS)) {
    for (const [what, pattern] of Object.entries({
      'superseded (1)': /superseded: true means saved, but changed since: read it again \(get_learning[^)]*\) before building on it; its revision is withheld, because you have not read that version/,
      'deleted (1)': /deleted: true means saved, but deleted since: never recreate it on your own/,
      'unproven (2)': /outcome "unproven" \(a CONFLICT\) also means neither saved nor not saved, and its actionId is finished: read get_learning.* and look for the change BEFORE any new actionId, and never redo it on your own/,
      'unknown (3, 7)': /means neither saved nor failed: retry with the SAME actionId, capturedAt, expectedRevision and identical parameters, at most twice and at least a minute apart, then tell the user it is not known yet and to try later; never use a new actionId for it/,
      stale: /STALE_REVISION means it changed since you read it: read it again and confirm with the user/ })) assert.match(description, pattern, `${name}: ${what}`);
  }
  const prepare = LEARNING_WRITE_TOOLS[PREPARE].description;
  assert.match(prepare, /Saved is not attached: attached only if attachment\.state is "attached"/); // 4
  assert.match(prepare, /You cannot state that a link works or that a session is ready/); // 5
  assert.match(prepare, new RegExp(`first ${PROBE_LIMITS.links} https links`));
  assert.match(prepare, /readiness null means unknown, not "not ready"/); // 6
  assert.match(prepare, /read the plan item before offering another attach, also when the session was deleted \(the item may still name it\)/); // 8, N5
  assert.match(prepare, /read get_learning_session, with the link in planItem and look for the change/); // 9, N4
  assert.match(prepare, /outcome "earlier_attempt".*nothing was written now: read the session first/);
  assert.match(LEARNING_WRITE_TOOLS[OUTCOME].description, /It does not complete the plan step/);
  assert.match(LEARNING_READ_TOOLS.get_learning_session.description, /not a check made now/);
});

test('TASK-092 N1 and N4: a preparation asks for agreement before anything else, keeps personal data out of links, and fits a client that cuts at 2,048', () => {
  const prepare = LEARNING_WRITE_TOOLS[PREPARE].description;
  assert.match(prepare, /Show the user the session, its links and the plan item first and get their agreement\. Never put personal data in a link\./);
  assert.ok(prepare.indexOf('get their agreement') < prepare.indexOf('attach links it'), 'before the details, so it is never what gets cut');
  for (const [name, { description }] of Object.entries({ ...LEARNING_READ_TOOLS, ...LEARNING_WRITE_TOOLS })) assert.ok(description.length < 2048, `${name}: ${description.length}`);
});

test('scopes: learning.write is known and advertised (offered at connect by the variants with learning tools: forward-fix.test.js); it unlocks no other write, and no other grant unlocks it', async () => {
  assert.ok(KNOWN_SCOPES.includes(LEARNING_WRITE_SCOPE) && OAUTH_PROVIDER_CONFIG.scopesSupported.includes(LEARNING_WRITE_SCOPE));
  assert.deepEqual(OAUTH_PROVIDER_CONFIG.requiredScopes, [READ_SCOPE, PLAN_WRITE_SCOPE]);
  const { calls, deps } = untouched();
  const args = { [UPSERT]: { ...act(), title: 'Rust' }, [PREPARE]: prepareArgs(), [OUTCOME]: { ...act(), sessionId: 's', expectedRevision: REVISION, outcome: { gaps: [] } } };
  const header = scope => [`Bearer resource_metadata="${ISSUER}/.well-known/oauth-protected-resource/mcp", error="insufficient_scope", scope="${scope}"`];
  for (const name of Object.keys(LEARNING_WRITE_TOOLS)) {
    for (const scope of [[READ_SCOPE], [LEARNING_WRITE_SCOPE], [READ_SCOPE, WRITE_SCOPE, PLAN_WRITE_SCOPE, REVIEW_WRITE_SCOPE], [...LEARNING, 'chronasense:admin'], [...LEARNING, LEARNING_WRITE_SCOPE]]) {
      const result = await tool(name, args[name], deps, scope);
      assert.deepEqual([result.isError, result.content], [true, [{ type: 'text', text: `The ${LEARNING_WRITE_SCOPE} scope is required.` }]], `${name} ${scope}`);
      assert.deepEqual(result._meta['mcp/www_authenticate'], header(`${READ_SCOPE} ${LEARNING_WRITE_SCOPE}`));
    }
  }
  // Attaching also writes a plan item.
  const attach = await tool(PREPARE, prepareArgs({ attach: attachTo(item('i1')) }), deps, LEARNING);
  assert.match(text(attach), /also needs the chronasense:plan\.write scope\. Nothing was sent/);
  assert.deepEqual(attach._meta['mcp/www_authenticate'], header(`${READ_SCOPE} ${LEARNING_WRITE_SCOPE} ${PLAN_WRITE_SCOPE}`));
  for (const [name, body] of [['get_learning', {}], ['get_learning_session', { sessionId: 's' }]]) {
    assert.deepEqual((await tool(name, body, deps, [LEARNING_WRITE_SCOPE]))._meta['mcp/www_authenticate'], header(READ_SCOPE));
  }
  const crossed = await tool('plan_create', { ...act(), target: { store: 'calendar', id: TOMORROW }, title: 'Gym' }, deps, LEARNING);
  assert.deepEqual(crossed._meta['mcp/www_authenticate'], header(`${READ_SCOPE} ${PLAN_WRITE_SCOPE}`));
  assert.deepEqual(calls, []);
});

// ── the conversation the tools exist for ────────────────────────────────────

test('read progress, extend a plan, prepare and attach a session, read its readiness, record the outcome', async () => {
  const slot = item('i1');
  const b = backend({ ...DEFAULT_SEED(), room: { calendarPlans: { [TOMORROW]: record([slot]) } } });
  const overview = saved(await b.run('get_learning', {}, [READ_SCOPE])).result;
  assert.deepEqual([overview.plans[0].planId, overview.plans[0].nextStep.stepId, overview.plansOmitted], ['p1', 's2', 0]);
  const outline = saved(await b.run('get_learning', { planId: 'p1' })).result.plan;

  const created = saved(await b.run(UPSERT, { ...act(), title: 'Rust', description: 'Systems', phases: [{ title: 'Basics', lessons: [{ title: 'Ownership', steps: [{ title: 'Read' }] }] }] }));
  assert.deepEqual([created.result.created, created.result.added, created.message], [true, { phases: 1, lessons: 1, steps: 1 }, 'Saved.']);
  const appended = saved(await b.run(UPSERT, { ...act(), planId: 'p1', expectedRevision: outline.revision,
    phases: [{ phaseId: 'p1-ph', lessons: [{ lessonId: 'p1-le', steps: [{ title: 'Teach it' }] }] }] })).result;
  assert.deepEqual([appended.created, appended.added.steps, appended.previousRevision], [false, 1, outline.revision]);
  assert.equal(appended.revision, await b.planRevision('p1'), 'a result that is not superseded gives the current revision');

  const prepared = saved(await b.run(PREPARE, prepareArgs({ attach: attachTo(slot) })));
  assert.equal(prepared.message, `Saved. Attached to plan item i1 (${TOMORROW}). The session is ready. Links: 1 of 1 materials reachable.`);
  assert.deepEqual(prepared.linkChecks, [{ index: 0, checked: true, reachable: true, reason: null, checkedAt: CAPTURED }]);
  assert.deepEqual([b.probed.length, b.probed[0].url, b.sent.at(-1).scopes], [1, LINK, `${LEARNING_WRITE_SCOPE},${PLAN_WRITE_SCOPE}`]);
  const { sessionId, revision } = prepared.result;
  const read = await b.session(sessionId);
  assert.deepEqual([read.readiness.status, read.planItem.itemId, read.step.stepId, read.revision], ['ready', 'i1', 's2', revision]);
  assert.deepEqual(read.session.materials[0], { title: 'Guide', url: LINK, kind: 'article', access: 'open', checkedAt: CAPTURED, reachable: true });

  const outcome = saved(await b.run(OUTCOME, { ...act(), sessionId, expectedRevision: revision, outcome: { gaps: ['Loops'], summary: 'Went well' } }, LEARNING));
  assert.equal(outcome.message, 'Saved. The plan step was not completed by this; the user completes it in the app.');
  assert.equal(outcome.result.gapCount, 1);
  const after = saved(await b.run('get_learning', {})).result;
  assert.deepEqual([after.plans[0].carriedGaps, after.recentOutcomes[0].sessionId, after.plans[0].nextStep.stepId], [['Loops'], sessionId, 's2']);
  // One signed command each, with only the scope it needs and a verified actor.
  const commands = b.sent.filter(entry => entry.body.actionId);
  assert.deepEqual(commands.map(entry => [entry.body.kind, entry.scopes]), [[UPSERT, LEARNING_WRITE_SCOPE], [UPSERT, LEARNING_WRITE_SCOPE],
    [PREPARE, `${LEARNING_WRITE_SCOPE},${PLAN_WRITE_SCOPE}`], [OUTCOME, LEARNING_WRITE_SCOPE]]);
  assert.deepEqual(Object.keys(commands[0].body).sort(), ['actionId', 'actionProvenance', 'contractVersion', 'expectedRevision', 'kind', 'parameters', 'requestId']);
  assert.ok(b.sent.filter(entry => !entry.body.actionId).every(entry => entry.scopes === READ_SCOPE));
});

test('each preparation checks its links again; the server decides on readiness, and a call without materials checks nothing', async () => {
  let status = 200;
  const b = backend(undefined, {}, { web: async () => new Response(null, { status }) });
  const first = saved(await b.run(PREPARE, prepareArgs(), LEARNING));
  assert.equal(first.result.readiness.status, 'ready');
  assert.match(first.message, /^Saved\. This call did not ask to attach the session to a plan item\. The session is ready\./);
  const { sessionId } = first.result;
  status = 404;
  const second = saved(await b.run(PREPARE, { ...act(), sessionId, expectedRevision: first.result.revision, materials: CONTENT.materials }, LEARNING));
  assert.equal(b.probed.length, 2, 'no cache');
  assert.deepEqual(second.result.readiness, { status: 'blocked', reasons: ['missing_reachable_material'] });
  assert.match(second.message, /Not ready yet: missing_reachable_material\. Links: 0 of 1 materials reachable\. Not reachable: materials\[0\] http_404\.$/);
  const third = saved(await b.run(PREPARE, { ...act(), sessionId, expectedRevision: second.result.revision, recall: ['Scope'] }, LEARNING));
  assert.deepEqual([b.probed.length, third.linkChecks], [2, null]);
  assert.match(third.message, /No materials were sent, so no link was checked; earlier check results stay as they were\.$/);
  // login and offline materials are checked the same way; that they cannot stand alone is the server's rule (DECISIONS #64).
  status = 200;
  const login = saved(await b.run(PREPARE, prepareArgs({ materials: [{ title: 'Course', url: LINK, access: 'login' }, { title: 'Book', access: 'offline' }, { title: 'Plain', url: 'http://example.org/' }] }), LEARNING));
  assert.deepEqual(login.linkChecks.map(entry => [entry.reachable, entry.reason]), [[true, null], [false, 'no_url'], [false, 'not_https']]);
  assert.deepEqual(login.result.readiness.reasons, ['missing_reachable_material']);
  const stored = (await b.session(login.result.sessionId)).session.materials;
  assert.deepEqual(stored.map(entry => [entry.reachable, entry.checkedAt]), [[true, CAPTURED], [false, null], [false, null]]);
  // The Worker and the Action API are never called as a "material".
  const own = saved(await b.run(PREPARE, prepareArgs({ materials: [{ title: 'A', url: `${ISSUER}/authorize` }, { title: 'B', url: 'https://example.test/v1/command' }] }), LEARNING));
  assert.deepEqual(own.linkChecks.map(entry => entry.reason), ['private_host', 'private_host']);
});

// ── refused before anything is sent ─────────────────────────────────────────

test('reachable, checkedAt and readiness are refused wherever they are put, before any link check or API call', async () => {
  const { calls, deps } = untouched();
  const material = CONTENT.materials[0];
  const cases = [
    ...[{ reachable: true }, { reachable: false }, { checkedAt: CAPTURED }, { reachable: true, checkedAt: CAPTURED }].map(extra => prepareArgs({ materials: [{ ...material, ...extra }] })),
    ...[{ reachable: true }, { checkedAt: CAPTURED }, { readiness: 'ready' }, { readiness: { status: 'ready', reasons: [] } }, { prep: { status: 'ready' } }, { status: 'ready' }, { linkChecks: [] }].map(prepareArgs),
    prepareArgs({ timebox: { learn: 20, ready: true } }), prepareArgs({ attach: { ...attachTo(item('i1')), reachable: true } })];
  for (const args of cases) {
    const result = await tool(PREPARE, args, deps);
    assert.equal(result.isError, true, JSON.stringify(args).slice(0, 200));
    assert.equal(result.structuredContent, undefined);
  }
  for (const [name, args] of [[UPSERT, { ...act(), title: 'X', readiness: 'ready' }], [OUTCOME, { ...act(), sessionId: 's', expectedRevision: REVISION, outcome: { gaps: [], reachable: true } }]]) {
    assert.equal((await tool(name, args, deps)).isError, true, name);
  }
  assert.deepEqual(calls, []);
});

test('the input schemas agree with the command contract: what they accept the backend parses, what they refuse it refuses', async () => {
  const revision = REVISION, text300 = 'x'.repeat(LEARNING_LIMITS.title), long = 'x'.repeat(LEARNING_LIMITS.text);
  const good = {
    [UPSERT]: [{ title: text300 }, { title: 'A', phases: [] }, { title: 'A', phases: [{ title: 'P' }, { title: 'P', lessons: [{ title: 'L' }] }] }, { planId: 'p1', expectedRevision: revision, phases: [{ title: 'P' }] }],
    [PREPARE]: [{ planId: 'p1', stepId: 's2' }, { planId: 'p1', stepId: 's2', objectives: Array(LEARNING_LIMITS.list).fill('o'), expectedOutcome: long, timebox: { learn: 720 } }, { sessionId: 's', expectedRevision: revision, tools: [] }],
    [OUTCOME]: [{ sessionId: 's', expectedRevision: revision, outcome: { gaps: Array(LEARNING_LIMITS.outcomeList).fill('g'), difficulties: [], evidence: ['e'], summary: long } }] };
  const bad = {
    [UPSERT]: [{}, { title: ' ' }, { title: `${text300}x` }, { title: 'A', planId: 'p1' }, { title: 'A', expectedRevision: revision }, { planId: 'p1', phases: [{ title: 'P' }] }, { planId: 'p1', expectedRevision: revision },
      { planId: 'p1', expectedRevision: revision, phases: [] }, { planId: 'p1', expectedRevision: revision, phases: [{ phaseId: 'x' }] }, { planId: 'p1', expectedRevision: revision, phases: [{ phaseId: 'x', lessons: [{ lessonId: 'y' }] }] },
      { planId: 'p1', expectedRevision: revision, phases: [{ phaseId: 'x', title: 'P', lessons: [{ title: 'L' }] }] }, { planId: 'p1', expectedRevision: revision, phases: [{ title: 'P', lessons: [{ lessonId: 'y', steps: [{ title: 'S' }] }] }] },
      { title: 'A', phases: [{ phaseId: 'x', lessons: [{ title: 'L' }] }] }, { title: 'A', phases: [{ title: 'P', lessons: [{ title: 'L', steps: [{ title: 'S', completed: true }] }] }] },
      { planId: 'p1', expectedRevision: revision, description: 'D', phases: [{ title: 'P' }] }, { planId: 'p1', expectedRevision: `rev1:${'a'.repeat(43)}`, phases: [{ title: 'P' }] }],
    [PREPARE]: [{}, { planId: 'p1' }, { stepId: 's2' }, { sessionId: 's', planId: 'p1', stepId: 's2', expectedRevision: revision, tools: [] }, { sessionId: 's', tools: [] }, { sessionId: 's', expectedRevision: revision },
      { planId: 'p1', stepId: 's2', expectedRevision: revision }, { planId: 'p1', stepId: 's2', timebox: { learn: 700, do: 21 } }, { planId: 'p1', stepId: 's2', timebox: { learn: 1.5 } }, { planId: 'p1', stepId: 's2', timebox: { rest: 5 } },
      { planId: 'p1', stepId: 's2', objectives: Array(LEARNING_LIMITS.list + 1).fill('o') }, { planId: 'p1', stepId: 's2', objectives: [`${long}x`] }, { planId: 'p1', stepId: 's2', objectives: ['  '] },
      ...[{ url: LINK }, { title: 'M', url: 'ftp://example.org/' }, { title: 'M', url: 'nonsense' }, { title: 'M', access: 'paid' }].map(material => ({ planId: 'p1', stepId: 's2', materials: [material] })),
      ...[{ ...attachTo(item('i1')), itemRevision: revision }, { ...attachTo(item('i1')), target: { store: 'operational', id: 'x' } }, { target: attachTo(item('i1')).target, itemId: 'i1' }].map(attach => ({ planId: 'p1', stepId: 's2', attach }))],
    [OUTCOME]: [{ sessionId: 's', outcome: { gaps: [] } }, { sessionId: 's', expectedRevision: revision, outcome: {} }, { sessionId: 's', expectedRevision: revision, outcome: { gaps: Array(LEARNING_LIMITS.outcomeList + 1).fill('g') } },
      { sessionId: 's', expectedRevision: revision, outcome: { gaps: [], score: 5 } }, { sessionId: ' ', expectedRevision: revision, outcome: { gaps: [] } }] };
  const { a } = backend();
  const server = async (kind, { expectedRevision = null, ...parameters }) => (await a.command(kind, parameters, { expectedRevision })).response.body.error?.code;
  const reached = [];
  const deps = { ...fixed(failure('NOT_FOUND')), commandActionApi: async () => { reached.push(1); throw failure('NOT_FOUND'); } };
  for (const kind of Object.keys(good)) {
    for (const args of good[kind]) {
      reached.length = 0;
      assert.match(text(await tool(kind, { ...act(), ...args }, deps)), /^NOT_FOUND: /, JSON.stringify(args).slice(0, 200));
      assert.equal(reached.length, 1);
      assert.ok(![ 'INVALID_INPUT', 'DOMAIN_LIMIT' ].includes(await server(kind, args)), JSON.stringify(args).slice(0, 200));
    }
    for (const args of bad[kind]) {
      reached.length = 0;
      assert.equal((await tool(kind, { ...act(), ...args }, deps)).isError, true);
      assert.equal(reached.length, 0, `the Worker sent ${JSON.stringify(args).slice(0, 200)}`);
      assert.ok(['INVALID_INPUT', 'DOMAIN_LIMIT'].includes(await server(kind, args)), `the backend accepts ${JSON.stringify(args).slice(0, 200)}`);
    }
  }
  const { calls, deps: none } = untouched();
  for (const [name, args] of [['get_learning', { phaseId: 'x' }], ['get_learning', { planId: '' }], ['get_learning', { plan: 'p1' }], ['get_learning_session', {}], ['get_learning_session', { sessionId: ' ' }]]) {
    assert.equal((await tool(name, args, none)).isError, true, `${name} ${JSON.stringify(args)}`);
  }
  assert.deepEqual(calls, []);
});

// ── saved, but ... (notes 1, 4, 6, 8) ───────────────────────────────────────

test('note 1: superseded and deleted say saved, and send the reader back to read; the unread revision is withheld', async () => {
  // Through the real backend: the write lands, the answer is lost, and the owner changes the plan before the Worker's own retry.
  for (const change of ['edit', 'delete']) {
    let b;
    const phone = once(() => { const device = b.a.domain.device('phone'); device.pull('plans');
      device.edit('plans', plans => (change === 'delete' ? plans.filter(value => value.id !== 'p1') : plans.map(value => ({ ...value, title: 'Renamed' })))); device.push('plans'); });
    b = backend(undefined, { afterLearningPut: once(lost) }, { via: async (call, forward) => { const response = await forward(); phone(); return response; } });
    const revision = await b.planRevision('p1');
    const args = { ...act(), planId: 'p1', expectedRevision: revision, phases: [{ title: 'More' }] };
    // The lost reply is proven inside the first attempt, so change the plan before that proof instead.
    b.a.domain.hooks.afterLearningPut = once(() => { phone(); lost(); });
    const result = await b.run(UPSERT, args);
    if (change === 'edit') {
      const answer = saved(result);
      assert.deepEqual([answer.result.superseded, answer.result.deleted, answer.result.revision], [true, false, null]);
      assert.match(answer.message, /^Saved, but changed since: read it again with get_learning \(planId p1\) before building on it\. Its revision is withheld/);
      assert.ok(!text(result).includes(await b.planRevision('p1')), 'the current revision appears nowhere in the answer');
    } else uncertain(result, 'unproven'); // an append leaves no proof once its plan is gone (DECISIONS #66)
  }
  const deleted = saved(await tool(UPSERT, { ...act(), title: 'Rust' }, fixed({ planId: 'lp1_x', created: true, added: { phases: 0, lessons: 0, steps: 0 }, nextStepId: null, deleted: true, revision: null })));
  assert.match(deleted.message, /^Saved, but deleted since\. Read again with get_learning \(planId lp1_[0-9a-f-]+\), and do not recreate it unless the user asks for that\.$/);
  for (const [name, args, extra] of [[PREPARE, prepareArgs(), session()], [OUTCOME, { ...act(), sessionId: 'ls1_x', expectedRevision: REVISION, outcome: { gaps: [] } }, { sessionId: 'ls1_x', gapCount: 0 }]]) {
    const result = await tool(name, args, fixed({ ...extra, superseded: true }));
    assert.match(saved(result).message, /^Saved, but changed since: read it again with get_learning_session \(sessionId ls1_/);
    assert.equal(result.structuredContent.result.revision, null);
    if (name === PREPARE) assert.ok(!text(result).includes(REVISION));
  }
});

test('a stored answer and an unchanged record are named as such', async () => {
  const b = backend();
  const args = { ...act(), title: 'Rust' };
  saved(await b.run(UPSERT, args));
  const again = saved(await b.run(UPSERT, args));
  assert.equal(again.result.idempotentReplay, true);
  assert.match(again.message, /^Saved\. This is the stored answer of an earlier attempt with this actionId; the record may have changed after it\.$/);
  const { result: { sessionId, revision } } = saved(await b.run(PREPARE, prepareArgs({ materials: undefined }), LEARNING));
  const outcome = { sessionId, expectedRevision: revision, outcome: { gaps: ['Loops'] } };
  saved(await b.run(OUTCOME, { ...act(), ...outcome }));
  assert.match(saved(await b.run(OUTCOME, { ...act(), ...outcome })).message, /^Already stored exactly as sent, so nothing new was written to it\./);
  assert.match(text(await b.run(OUTCOME, { ...act(), ...outcome, outcome: { gaps: [] } })), /^CONFLICT: That learning session already has a recorded outcome\./);
});

test('notes 4 and 8: saved is not attached; code and reason are shown, and a deleted session does not free the item', async () => {
  const slot = item('i1');
  const b = backend({ ...DEFAULT_SEED(), room: { calendarPlans: { [TOMORROW]: record([slot]) } } });
  // The item changes after the session is stored: the session stays, the link does not happen.
  b.a.domain.hooks.afterLearningPut = once(() => { b.a.domain.room.calendarPlans[TOMORROW].items[0] = { ...slot, task: 'Changed', updatedAt: 9 }; });
  const result = saved(await b.run(PREPARE, prepareArgs({ attach: attachTo(slot) })));
  assert.deepEqual([result.result.changed, result.result.attachment.state, result.result.attachment.code], [true, 'not_attached', 'STALE_REVISION']);
  assert.match(result.message, new RegExp(`^Saved\\. NOT attached to plan item i1 \\(${TOMORROW}\\): STALE_REVISION \\(plan-item-stale\\)\\. Read that item with get_item before offering another attach, and use a new actionId for it\\.`));
  assert.equal((await b.session(result.result.sessionId)).planItem, null);

  const attachment = { state: 'not_attached', target: { store: 'calendar', id: TOMORROW }, itemId: 'i1', itemRevision: null, code: 'NOT_FOUND', reason: 'learning-session-deleted' };
  const gone = saved(await tool(PREPARE, prepareArgs({ attach: attachTo(slot) }), fixed(session({ deleted: true, revision: null, readiness: null, attachment }))));
  assert.match(gone.message, /^Saved, but deleted since\..*NOT attached to plan item i1 .*: NOT_FOUND \(learning-session-deleted\)\. Read that item with get_item before offering another attach\. The deleted session does not make the item free: it may still name that session/);
  assert.doesNotMatch(gone.message, /\bis free\b|now free/);
});

test('note 6: readiness null is unknown, not "not ready"', async () => {
  const unknown = saved(await tool(PREPARE, prepareArgs(), fixed(session({ readiness: null }))));
  assert.match(unknown.message, /Readiness is unknown: it could not be computed\. That is not the same as not ready\./);
  assert.doesNotMatch(unknown.message, /Not ready/);
  assert.match(saved(await tool(PREPARE, prepareArgs(), fixed(session({ readiness: { status: 'not_prepared', reasons: [] } })))).message, /Not ready: the session has no content yet\./);
});

// ── not known (notes 2, 3, 7, 9 and N4) ─────────────────────────────────────

test('note 3: the Worker retries an unknown answer with the identical command and a new requestId, and the retry settles it', async () => {
  // The first answer never arrives although the session was written; the link is checked once for all attempts.
  const b = backend(undefined, {}, { via: async (call, forward) => { const response = await forward(); if (call === 1) throw new TypeError('connection lost'); return response; } });
  const args = prepareArgs();
  const result = saved(await b.run(PREPARE, args, LEARNING));
  assert.equal(result.result.idempotentReplay, true);
  assert.equal(b.sent.length, 2);
  const [first, second] = b.sent.map(({ body: { requestId, ...command } }) => ({ requestId, command }));
  assert.deepEqual(second.command, first.command);
  assert.notEqual(second.requestId, first.requestId);
  assert.equal(b.probed.length, 1);
  assert.equal(result.linkChecks, null, 'a stored answer can be older than this call'); // TASK-092
  assert.deepEqual(b.a.domain.learningWrites, ['sessions'], 'written once');
  assert.deepEqual(b.slept, [LEARNING_RETRY_DELAYS_MS[0]]);
});

test('notes 3 and 7: retries are bounded; then it is "not known yet, try later" with the same actionId, for every write', async () => {
  const cases = [[UPSERT, { ...act(), title: SENTINEL }, 'get_learning', { planId: 'lp1_' }], [PREPARE, prepareArgs({ objectives: [SENTINEL] }), 'get_learning_session', { sessionId: 'ls1_' }],
    [OUTCOME, { ...act(), sessionId: 'ls1_x', expectedRevision: REVISION, outcome: { gaps: [SENTINEL] } }, 'get_learning_session', { sessionId: 'ls1_x' }]];
  for (const code of ['PENDING_UNKNOWN', 'RETRYABLE_TRANSPORT']) for (const [name, args, readTool, id] of cases) {
    let calls = 0;
    const deps = { ...fixed(), commandActionApi: async () => { calls++; throw failure(code); } };
    const result = await tool(name, args, deps);
    const answer = uncertain(result, 'unknown');
    assert.equal(calls, 1 + LEARNING_RETRY_DELAYS_MS.length);
    const [[key, value]] = Object.entries(id);
    assert.deepEqual(answer, { outcome: 'unknown', code, mayHaveCommitted: true, message: answer.message, verify: { tool: readTool, [key]: value.endsWith('_') ? `${value}${args.actionId.slice(5)}` : value },
      retry: { actionId: args.actionId, capturedAt: CAPTURED, ...(args.expectedRevision ? { expectedRevision: REVISION } : {}), sameParameters: true, newActionIdAllowed: false } });
    assert.match(answer.message, new RegExp(`^${code}: not known yet whether this .* was saved \\(attempts in this call: 3\\)\\. Say neither that it was saved nor that it failed\\. Do not use a new actionId\\. Retry with the same actionId, capturedAt${args.expectedRevision ? ', expectedRevision' : ''} and identical parameters, at most twice and at least a minute apart\\. If it is still unknown then, stop, tell the user it is not known yet and to try later, and keep the actionId\\.`));
    assert.doesNotMatch(JSON.stringify(result), new RegExp(SENTINEL), 'no learning text in an error');
  }
  // A backend that keeps refusing reads after the write: unknown while it lasts, settled by the same action afterwards.
  let refuseReads = false;
  const b = backend(undefined, { afterLearningPut: once(() => { refuseReads = true; lost(); }), beforeLearningRead: () => { if (refuseReads) throw new ApiError('FORBIDDEN', 'refused', { reason: 'refused' }); } });
  const args = { ...act(), planId: 'p1', expectedRevision: await b.planRevision('p1'), phases: [{ title: 'More' }] };
  uncertain(await b.run(UPSERT, args), 'unknown');
  refuseReads = false;
  assert.equal(saved(await b.run(UPSERT, args)).result.changed, true);
  assert.deepEqual(b.a.domain.learningWrites, ['plans'], 'written once');
});

test('no retry starts after the window, nothing definite is retried, and a refusal that never saw the receipt does not settle an unknown', async () => {
  const run = async (codes, clock = () => NOW_MS) => {
    let calls = 0;
    const result = await tool(UPSERT, { ...act(), title: 'Rust' }, { ...fixed(), now: clock, commandActionApi: async () => { throw failure(codes[Math.min(calls++, codes.length - 1)]); } });
    return { calls, result };
  };
  let ms = NOW_MS;
  const slow = await run(['PENDING_UNKNOWN'], () => { const at = ms; ms += LEARNING_RETRY_WINDOW_MS; return at; });
  assert.equal(slow.calls, 1);
  assert.match(uncertain(slow.result, 'unknown').message, /attempts in this call: 1/);
  for (const code of ['STALE_REVISION', 'NOT_FOUND', 'CONFLICT', 'DOMAIN_LIMIT', 'PAST_TARGET_IMMUTABLE', 'IDEMPOTENCY_CONFLICT', 'FORBIDDEN', 'INVALID_INPUT', 'AUTH_REQUIRED']) {
    const { calls, result } = await run([code]);
    assert.deepEqual([calls, result.isError, result.structuredContent], [1, true, undefined], code);
    assert.equal(/an earlier attempt with this actionId was unknown, it still is/.test(text(result)), ['FORBIDDEN', 'INVALID_INPUT', 'AUTH_REQUIRED'].includes(code), code);
  }
  for (const code of ['FORBIDDEN', 'INVALID_INPUT', 'AUTH_REQUIRED']) uncertain((await run(['PENDING_UNKNOWN', code])).result, 'unknown');
  // The backend's own verdict on the action does settle it.
  assert.match(text((await run(['PENDING_UNKNOWN', 'STALE_REVISION'])).result), /^STALE_REVISION: /);
  // An answer that does not match the contract is unknown, never a guessed success.
  uncertain(await tool(UPSERT, { ...act(), title: 'Rust' }, fixed({ planId: 'x' })), 'unknown');
});

test('note 2: an unproven conflict is not an ordinary one: neither saved nor not saved, read first, never redo', async () => {
  // Real: the outcome lands, its reply is lost, and the owner deletes the session before anyone can look.
  const b = backend();
  const { sessionId, revision } = saved(await b.run(PREPARE, prepareArgs(), LEARNING)).result;
  b.a.domain.hooks.afterLearningPut = once(() => { const phone = b.a.domain.device('phone'); phone.pull('sessions'); phone.edit('sessions', () => []); phone.push('sessions'); lost(); });
  const args = { ...act(), sessionId, expectedRevision: revision, outcome: { gaps: [SENTINEL] } };
  const result = await b.run(OUTCOME, args);
  const answer = uncertain(result, 'unproven');
  assert.deepEqual([answer.code, answer.actionIdFinished, answer.readBeforeNewActionId, answer.verify, answer.retry], ['CONFLICT', true, true, { tool: 'get_learning_session', sessionId }, undefined]);
  assert.match(answer.message, /^CONFLICT, unproven: it cannot be proven whether this session outcome was saved\. Say neither that it was saved nor that it was not\. This actionId is finished: do not retry it, and do not redo the change on your own\. First read get_learning_session \(sessionId ls1_[0-9a-f-]+\) and look for the change\. If it is there, it was saved/);
  assert.match(answer.message, /use a new actionId only if they still want it, with the revision you have just read\.$/);
  assert.doesNotMatch(JSON.stringify(result), new RegExp(SENTINEL));
  // Asked again, the same answer; the current revision the backend names is not passed on.
  uncertain(await b.run(OUTCOME, args), 'unproven');
  const named = await tool(UPSERT, { ...act(), planId: 'p1', expectedRevision: REVISION, phases: [{ title: 'P' }] }, fixed(failure('CONFLICT', { outcome: 'unproven', record: 'present', currentRevision: `lrn1:${'c'.repeat(43)}` })));
  uncertain(named, 'unproven');
  assert.doesNotMatch(text(named), /c{43}/);
  // An ordinary conflict keeps its own words.
  const ordinary = await tool(UPSERT, { ...act(), title: 'Rust' }, fixed(failure('CONFLICT', undefined, 'The learning plans contain incompatible data.')));
  assert.equal(text(ordinary), 'CONFLICT: The learning plans contain incompatible data.');
});

test('note 9 and N4: an unproven action that only links an item points at the link', async () => {
  const slot = item('i1');
  const args = { ...act(), sessionId: 'ls1_x', expectedRevision: REVISION, attach: attachTo(slot) };
  const answer = uncertain(await tool(PREPARE, args, fixed(failure('CONFLICT', { outcome: 'unproven', record: 'present' }))), 'unproven');
  assert.match(answer.message, /First read get_learning_session \(sessionId ls1_x\)/);
  assert.match(answer.message, /Look at the plan item link too \(planItem names i1 when it is attached\): the link alone can be what was written, and it can be there without other changes\. If the session itself is gone, the plan item may still name it/);
  assert.doesNotMatch(uncertain(await tool(PREPARE, prepareArgs(), fixed(failure('CONFLICT', { outcome: 'unproven', record: 'absent' }))), 'unproven').message, /plan item link/);
});

test('TASK-092: a later retry checks the links again and is still the same command; the new results are never shown beside the stored answer', async () => {
  let clock = NOW_MS, dead = true, status = 200;
  const b = backend(undefined, {}, { via: async (_call, forward) => { const response = await forward(); if (dead) throw new TypeError('connection lost'); return response; }, web: async () => new Response(null, { status }) });
  b.deps.now = () => clock;
  const args = prepareArgs();
  uncertain(await b.run(PREPARE, args, LEARNING), 'unknown');
  dead = false; status = 404; clock += 1000;
  const result = saved(await b.run(PREPARE, args, LEARNING));
  assert.equal(b.probed.length, 2, 'checked again');
  assert.deepEqual([result.result.idempotentReplay, result.result.changed, result.result.superseded, result.result.readiness.status, result.linkChecks], [true, true, false, 'ready', null]);
  assert.match(result.message, /^Saved\. This is the stored answer of an earlier attempt with this actionId/);
  assert.match(result.message, new RegExp(`The session is ready\\. Links: the results of this call's own check are left out, because the stored session can hold those of an earlier attempt; get_learning_session \\(sessionId ${result.result.sessionId}\\) shows the stored ones\\.$`));
  assert.doesNotMatch(JSON.stringify(result), /http_404|of 1 materials reachable|No materials were sent/);
  assert.deepEqual((await b.session(result.result.sessionId)).session.materials.map(entry => [entry.reachable, entry.checkedAt]), [[true, CAPTURED]]);
  assert.deepEqual(b.a.domain.learningWrites, ['sessions'], 'written once');
  // The same the other way round: a stored "not reachable" is not covered up by a link that works now.
  const blocked = prepareArgs();
  assert.deepEqual(saved(await b.run(PREPARE, blocked, LEARNING)).linkChecks.map(entry => entry.reason), ['http_404']);
  status = 200; clock += 1000;
  const replayed = saved(await b.run(PREPARE, blocked, LEARNING));
  assert.deepEqual([replayed.result.idempotentReplay, replayed.result.readiness.status, replayed.linkChecks], [true, 'blocked', null]);
  // Without materials there was no check to leave out.
  const bare = prepareArgs({ materials: undefined });
  saved(await b.run(PREPARE, bare, LEARNING));
  assert.match(saved(await b.run(PREPARE, bare, LEARNING)).message, /No materials were sent, so no link was checked/);
});

test('a later retry with other parameters is refused as a different command: that is not an answer about the first attempt', async () => {
  let clock = NOW_MS, dead = true;
  const b = backend(undefined, {}, { via: async (_call, forward) => { const response = await forward(); if (dead) throw new TypeError('connection lost'); return response; } });
  b.deps.now = () => clock;
  const args = prepareArgs({ objectives: [SENTINEL] });
  uncertain(await b.run(PREPARE, args, LEARNING), 'unknown');
  dead = false; clock += 1000;
  const result = await b.run(PREPARE, { ...args, exercises: ['Another one'] }, LEARNING);
  const answer = uncertain(result, 'earlier_attempt');
  assert.match(answer.message, /^IDEMPOTENCY_CONFLICT: this actionId was already received with an earlier attempt, and nothing was written now\..*Whether that attempt was saved is not known from this answer\. This actionId is finished: do not retry it, and do not redo the change on your own\. Wait until two minutes after the earlier attempt, then read get_learning_session/);
  assert.match(answer.message, /differs from that attempt.*new link check results alone are not a difference/);
  assert.doesNotMatch(answer.message, /even a retry with your identical parameters/);
  assert.doesNotMatch(JSON.stringify(result), new RegExp(SENTINEL));
  // What the answer tells the reader to look at is the session that attempt saved.
  assert.deepEqual((await b.session(answer.verify.sessionId)).session.objectives, [SENTINEL]);
  assert.deepEqual(b.a.domain.learningWrites, ['sessions']);
  // Without checked links the retry settles as well.
  dead = true;
  const plain = prepareArgs({ materials: [{ title: 'Book', access: 'offline' }] });
  uncertain(await b.run(PREPARE, plain, LEARNING), 'unknown');
  dead = false; clock += 1000;
  assert.equal(saved(await b.run(PREPARE, plain, LEARNING)).result.idempotentReplay, true);
});

test('STALE_REVISION says to read again and does not hand over the unread revision', async () => {
  const b = backend();
  const stale = await b.run(UPSERT, { ...act(), planId: 'p1', expectedRevision: REVISION, phases: [{ title: 'P' }] });
  assert.equal(text(stale), 'STALE_REVISION: That learning plan changed since it was read. Read it again before changing it.');
  assert.ok(!text(stale).includes(await b.planRevision('p1')));
  assert.deepEqual(b.a.domain.learningWrites, []);
  assert.match(text(await b.run('get_learning_session', { sessionId: 'nope' })), /^NOT_FOUND: /);
});

test('TASK-099: on the learning-only Worker a session is prepared and read back, with its link check, as on the full Worker', async () => {
  const b = backend();
  const run = async (name, args) => (await message(await handleMcpRequest(post(rpc('tools/call', { name, arguments: args })), env, b.deps, ctx(LEARNING), LEARNING_ONLY))).result;
  const prepared = saved(await run(PREPARE, prepareArgs({ objectives: Array(8).fill('o'.repeat(2048)) })));
  assert.equal(prepared.result.created, true);
  assert.deepEqual(b.probed.map(probe => probe.url), [LINK]);
  assert.equal(saved(await run('get_learning_session', { sessionId: prepared.result.sessionId })).result.session.objectives.length, 8);
  assert.ok(saved(await run('get_learning', { planId: 'p1' })).result.plan);
});

// ── size, variants, consent, privacy ────────────────────────────────────────

test('a full-size session fits: learning writes get the 60 KiB body cap, everything else keeps 8 KiB', async () => {
  const b = backend();
  const args = prepareArgs({ objectives: Array(18).fill('o'.repeat(2048)), materials: Array.from({ length: 5 }, (_, index) => ({ title: `M${index}`, url: `${LINK}/${index}` })) });
  assert.ok(rpc('tools/call', { name: PREPARE, arguments: args }).length > 36 * 1024);
  saved(await b.run(PREPARE, args, LEARNING));
  assert.ok(b.sent[0].bytes < MAX_REQUEST_BYTES);
  const request = (name, size, extra = {}) => { const body = rpc('tools/call', { name, arguments: extra }); return post(body + ' '.repeat(size - body.length)); };
  for (const name of Object.keys(LEARNING_WRITE_TOOLS)) {
    assert.equal(await requestBodyLimit(request(name, 20_000)), REVIEW_MAX_REQUEST_BODY_BYTES, name);
    assert.equal(await requestBodyLimit(request(name, 20_000), REVIEW_TOOLS_HIDDEN), MCP_MAX_REQUEST_BODY_BYTES, name);
    const over = await handleMcpRequest(request(name, REVIEW_MAX_REQUEST_BODY_BYTES + 1), env, untouched().deps, ctx(LEARNING));
    assert.equal(over.status, 413);
    assert.match(await over.text(), new RegExp(`must not exceed ${REVIEW_MAX_REQUEST_BODY_BYTES} bytes`));
  }
  for (const name of [...Object.keys(LEARNING_READ_TOOLS), 'plan_create', 'learning', undefined]) assert.equal(await requestBodyLimit(request(name, 20_000)), MCP_MAX_REQUEST_BODY_BYTES, String(name));
  assert.deepEqual([FULL_WORKER.learningTools, REVIEW_TOOLS_HIDDEN.learningTools], [true, false]);
  // The largest request that gets in, with every check result added, still fits the backend's own cap.
  const sent = [];
  const widest = { ...args, objectives: [], materials: Array.from({ length: LEARNING_LIMITS.list }, (_, index) => ({ title: 'M', url: `${LINK}/${index}` })) };
  const size = () => rpc('tools/call', { name: PREPARE, arguments: widest }).length;
  for (const field of ['objectives', 'exercises', 'verification', 'tools']) {
    widest[field] = [];
    while (widest[field].length < LEARNING_LIMITS.list && size() + 2051 <= REVIEW_MAX_REQUEST_BODY_BYTES) widest[field].push('x'.repeat(2048));
  }
  assert.ok(size() <= REVIEW_MAX_REQUEST_BODY_BYTES && size() > REVIEW_MAX_REQUEST_BODY_BYTES - 2100, `${size()}`);
  await tool(PREPARE, widest, { ...b.deps, fetchImpl: async (_url, init) => { sent.push(init.body.length); throw new TypeError('offline'); } }, LEARNING);
  assert.ok(sent.length === 3 && sent[0] < MAX_REQUEST_BYTES, `${sent[0]} B`);
});

/** Array entries and object keys, as the library counts them. */
const elements = value => (value === null || typeof value !== 'object' ? 0 : Object.values(value).reduce((sum, child) => sum + 1 + elements(child), 0));
const bytes = (name, args) => new TextEncoder().encode(rpc('tools/call', { name, arguments: args })).length;

test('the element limit: the largest plan change the contract allows is saved', async () => {
  const b = backend({ plans: [] });
  const third = from => Array.from({ length: 100 }, (_, index) => ({ title: `Phase ${from + index}`, lessons: [{ title: `Lesson ${from + index}`, steps: [{ title: 'First' }] }] }));
  const made = saved(await b.run(UPSERT, { ...act(), title: 'Everything', phases: third(0) })).result, planId = made.planId;
  for (const from of [100, 200]) saved(await b.run(UPSERT, { ...act(), planId, expectedRevision: await b.planRevision(planId), phases: third(from) }));
  const { phases, revision } = saved(await b.run('get_learning', { planId })).result.plan;
  // Such a plan does not fit one answer: the phases at its end come without their lessons, and are read one by one.
  for (const phase of phases) phase.lessons ??= saved(await b.run('get_learning', { planId, phaseId: phase.phaseId })).result.plan.phases[0].lessons;
  assert.equal(phases.length, LEARNING_LIMITS.newNodes);
  const args = { ...act(), planId, expectedRevision: revision,
    phases: phases.map((phase, index) => ({ phaseId: phase.phaseId, lessons: [{ lessonId: phase.lessons[0].lessonId, steps: [{ title: `Step ${index}` }] }] })) };
  assert.equal(elements(args), 2405);
  assert.ok(elements(args) * 1.5 < MAX_TOOL_INPUT_ELEMENTS && bytes(UPSERT, args) <= REVIEW_MAX_REQUEST_BODY_BYTES, `${bytes(UPSERT, args)} B`);
  assert.deepEqual(saved(await b.run(UPSERT, args)).result.added, { phases: 0, lessons: 0, steps: 300 });
  // All 300 new entries in one new plan: fewer elements, and it gets through as well.
  const fresh = { ...act(), title: 'New', description: 'All at once', phases: Array.from({ length: 100 }, (_, index) => ({ title: `P${index}`, lessons: [{ title: 'L', steps: [{ title: 'S' }] }] })) };
  assert.ok(elements(fresh) < elements(args));
  assert.deepEqual(saved(await b.run(UPSERT, fresh)).result.added, { phases: 100, lessons: 100, steps: 100 });
});

test('the element limit: the widest session, outcome and review pass the tool schema and are sent', async () => {
  const calls = [];
  const deps = { ...untouched().deps, sleep: async () => {}, probeFetch: async () => new Response(null, { status: 200 }), commandActionApi: async (_env, { command }) => { calls.push(command.kind); throw failure('DOMAIN_LIMIT'); } };
  const many = (count, make = () => 'x') => Array.from({ length: count }, (_, index) => make(index)), { list, outcomeList } = LEARNING_LIMITS;
  const id = index => `item-${index}`, uuid = index => `u1_${index.toString(16).padStart(8, '0')}-3d4a-4b5c-8d6e-7f8091a2b3c4`;
  const causes = ['sleep_recovery', 'distraction', 'competing_priorities', 'interruption', 'unrealistic_planning', 'unclear_next_action', 'missing_dependency', 'procrastination_avoidance', 'illness', 'other_unknown'];
  const DAY = 'cal1:2026-01-02';
  const occurrence = index => ({ store: 'calendar', targetId: DAY, itemId: id(index), planDate: '2026-01-02' });
  const review = { facts: {
    sleep: { plannedBedtime: { localTime: '23:00', dayOffset: 0 }, actualBedtimeAt: '2026-01-02T23:00:00Z', actualWakeAt: '2026-01-02T07:00:00Z' }, wakeToPriority: { minutes: 1, basis: 'tracked' },
    mainPriority: { ref: { store: 'calendar', targetId: DAY, itemId: id(0) }, title: 'x', status: 'missed', note: 'x' }, reflection: 'x', obstacles: many(10), correctiveActions: many(10), completeness: 'complete',
    tasks: many(30, index => ({ occurrence: occurrence(index), seriesKey: 'xx', status: 'missed', scheduledOutcome: 'x', plannedMinutes: 1, actualMinutes: 1, userReason: 'x', rootCauses: causes, otherLabel: 'x', correctiveAction: 'x', disposition: { kind: 'none', note: 'x' } })),
    unplanned: many(20, index => ({ id: uuid(index), title: 'x', actualMinutes: 1, note: 'x' })), unknownItemIds: many(120, index => id(index + 100)) },
  ai: { summary: 'x', taskInterpretations: many(30, index => ({ itemId: id(index), suggestedRootCauses: causes, interpretation: 'x' })), recommendations: many(10) } };
  // The backend's own check of a review accepts it.
  validateReviewInput({ date: '2026-01-02', timezone: 'UTC', nowMs: Date.parse('2026-01-03T12:00:00Z'), review, approval: { approvedByUser: true, approvedVia: 'conversation' } });
  const widest = {
    [PREPARE]: prepareArgs({ ...Object.fromEntries(['objectives', 'prerequisites', 'tools', 'exercises', 'verification', 'recall'].map(name => [name, many(list)])),
      materials: many(list, index => ({ title: 'x', url: `${LINK}/${index}`, kind: 'x', access: 'open' })), timebox: { learn: 1, do: 1, verify: 1, teach: 1 }, attach: attachTo(item('i1')) }),
    [OUTCOME]: { ...act(), sessionId: 'ls1_x', expectedRevision: REVISION, outcome: { gaps: many(outcomeList), summary: 'x', difficulties: many(outcomeList), evidence: many(outcomeList) } },
    execution_review_correct: { ...act(), expectedRevision: `err1:1:${'r'.repeat(43)}`, date: '2026-01-02', review, approval: { approvedByUser: true, approvedVia: 'conversation' }, correctionNote: 'x' } };
  for (const [name, args] of Object.entries(widest)) {
    assert.ok(elements(args) * 1.5 < MAX_TOOL_INPUT_ELEMENTS && bytes(name, args) <= REVIEW_MAX_REQUEST_BODY_BYTES, `${name}: ${elements(args)} elements, ${bytes(name, args)} B`);
    const result = await tool(name, args, deps, [...ATTACHING, REVIEW_WRITE_SCOPE]);
    assert.equal(calls.at(-1), name, JSON.stringify(result).slice(0, 600));
  }
});

test('the element limit: one more is refused by count before the tool schema is checked, in both variants with learning, and nothing is sent', async () => {
  // `phases` is one key, each `0` in it one more; the schema would refuse it too.
  const args = count => ({ phases: Array(count - 1).fill(0) });
  for (const variant of [FULL_WORKER, LEARNING_ONLY]) for (const [count, limited] of [[MAX_TOOL_INPUT_ELEMENTS, false], [MAX_TOOL_INPUT_ELEMENTS + 1, true], [25_000, true]]) {
    const { calls, deps } = untouched(), { result } = await message(await handleMcpRequest(post(rpc('tools/call', { name: UPSERT, arguments: args(count) })), env, deps, ctx(ATTACHING), variant));
    assert.equal(result.isError, true); assert.deepEqual(calls, []);
    assert.equal(text(result).includes(`more than the maximum of ${MAX_TOOL_INPUT_ELEMENTS} elements`), limited, text(result).slice(0, 200));
    if (limited) assert.ok(text(result).length < 300);
  }
});

test('no learning text, link or site answer reaches a log or an error', async () => {
  const lines = [], original = {};
  for (const channel of ['log', 'info', 'warn', 'error', 'debug']) { original[channel] = console[channel]; console[channel] = (...args) => lines.push(args.map(String).join(' ')); }
  try {
    const site = async () => new Response(SENTINEL, { status: 500, statusText: SENTINEL, headers: { 'X-Site': SENTINEL } });
    const b = backend(undefined, {}, { web: site });
    const args = overrides => prepareArgs({ objectives: [SENTINEL], materials: [{ title: SENTINEL, url: `https://example.org/${SENTINEL}` }], ...overrides });
    const results = [await b.run(PREPARE, args(), LEARNING), await b.run(PREPARE, args({ planId: 'nope' }), LEARNING), await b.run(PREPARE, args({ extra: SENTINEL }), LEARNING),
      await tool(PREPARE, args(), fixed(failure('PENDING_UNKNOWN')), LEARNING), await tool(PREPARE, args(), fixed(failure('IDEMPOTENCY_CONFLICT')), LEARNING)];
    assert.equal(results[0].structuredContent.linkChecks[0].reason, 'http_500');
    for (const result of results) assert.doesNotMatch(JSON.stringify(result), new RegExp(SENTINEL));
  } finally { Object.assign(console, original); }
  assert.doesNotMatch(lines.join('\n'), new RegExp(SENTINEL));
});

test('OAuth consent names the learning scope, the link check and what stays impossible; a grant without it reads as before', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k', alg: 'RS256' };
  const NOW = 1_800_000_000;
  const accessEnv = { ACCESS_TEAM_DOMAIN: 'https://fixture.cloudflareaccess.com', ACCESS_POLICY_AUD: 'aud', CHRONASENSE_OWNER_SUBJECT: 'owner-sub' };
  const assertion = await new SignJWT({ type: 'app', sub: 'owner-sub', iss: accessEnv.ACCESS_TEAM_DOMAIN, aud: ['aud'], nbf: NOW - 5, exp: NOW + 300 }).setProtectedHeader({ alg: 'RS256', kid: 'k' }).sign(privateKey);
  const deps = { jwks: createLocalJWKSet({ keys: [jwk] }), currentDate: new Date(NOW * 1000) };
  for (const [scopes, heading] of [[LEARNING, 'Allow adding to your learning plans and preparing learning sessions?'], [ATTACHING, 'Allow plan task changes and learning plan and session changes?'],
    [[READ_SCOPE, WRITE_SCOPE, PLAN_WRITE_SCOPE, REVIEW_WRITE_SCOPE, LEARNING_WRITE_SCOPE, 'offline_access'], 'Allow Brain Dump capture, plan task changes, learning plan and session changes and saving your daily execution reviews?'],
    [[READ_SCOPE, PLAN_WRITE_SCOPE], 'Allow adding and changing tasks in your ChronaSense plan?'], [[READ_SCOPE], 'Allow read access to ChronaSense?']]) {
    let completed;
    const oauth = { parseAuthRequest: async () => ({ scope: scopes, resource: RESOURCE }), describeConsent: async () => ({ clientName: 'Fixture', redirectHost: 'chatgpt.com' }),
      beginConsent: async () => ({ handle: 'opaque', headers: new Headers() }), approveConsent: async () => ({ request: { scope: scopes, shown: { subject: 'owner-sub', resource: RESOURCE } }, headers: new Headers() }),
      listUserGrants: async () => ({ items: [] }), completeAuthorization: async value => { completed = value; return { redirectTo: 'https://client.test/cb' }; } };
    const headers = { 'Cf-Access-Jwt-Assertion': assertion };
    const html = await (await handleDefaultRequest(new Request(`${ISSUER}/authorize?resource=${encodeURIComponent(RESOURCE)}`, { headers }), { ...accessEnv, OAUTH_PROVIDER: oauth }, deps)).text();
    assert.ok(html.includes(`<h1>${heading}</h1>`), html);
    assert.match(html, /your ChronaSense plan, learning plans and sessions, captures/);
    if (scopes.includes(LEARNING_WRITE_SCOPE)) {
      assert.match(html, /<code>chronasense:learning\.write<\/code>: per action, create one learning plan or add to one, prepare one learning session, or record how one session went\. The links of a session's materials are requested, without any of your data/);
      assert.match(html, /cannot rename, complete or delete anything in a learning plan/);
      assert.doesNotMatch(html, /It cannot change your data/);
    } else assert.doesNotMatch(html, /learning\.write/);
    const approved = await handleDefaultRequest(new Request(`${ISSUER}/authorize`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'handle=opaque&decision=approve' }), { ...accessEnv, OAUTH_PROVIDER: oauth }, deps);
    assert.equal(approved.status, 302);
    assert.deepEqual(completed.scope, [...scopes].sort());
  }
});
