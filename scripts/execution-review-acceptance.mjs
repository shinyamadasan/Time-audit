// scripts/execution-review-acceptance.mjs — TASK-078
//
// Maps the Execution Review Log owner acceptance tests AT1–AT17 (audit D:/ChronaSenseResearch/
// EXECUTION_REVIEW_LOG_AUDIT_20261213.md sec. 8) to NAMED tests and proves each one passes, by running the suites that hold
// them (sequentially; the emulator suites need Java + the cached emulator jar, the Worker suite its own node_modules) and
// reading their TAP output. AT15 also recomputes the release pins of a commit and compares them with the pins pinned
// in ci.yml and with TASK-075's (the last change to any served byte in the chain).
//
//   node scripts/execution-review-acceptance.mjs [--out <dir>] [--commit <sha>] [--skip-pins]
//
// Writes <out>/AT_MAP.md, <out>/at-map.json and one TAP log per suite. Exit 0 only when every AT has at least one
// mapped test, every mapped test ran and passed (a skip is not a pass), and the pins match. A renamed or missing
// mapped test FAILS the script; it never passes silently.
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = name => { const index = process.argv.indexOf(name); return index > 0 ? process.argv[index + 1] : null; };
const OUT = path.resolve(arg('--out') || path.join(ROOT, '.acceptance', 'execution-review'));
const WORKER = 'workers/chronasense-conversational-bridge';

// The pins TASK-075 set when it re-paired accounting-capability.js with the review rules (rework 5b5d275).
export const TASK_075_PINS = {
  web: '4286eb7ebe83ced226fe8b67b9b490bd23d52db99d309fd78350a39a91f2513b',
  bundle: 'f0d9998e7ab7d4db6669b692772240c7b488020f2931a66bed9b5c64c67772c7',
  rules: 'c06c20ce0197f8d859d8c46d72b3ef23a69456cd7676aa0907073b5c8b9cc478',
};

/** Each suite: where it runs, which files, optional name filters (keeps the emulator suites to the review cases). */
export const SUITES = {
  model: { cwd: '.', files: ['execution-review-model.test.js'] },
  functions: { cwd: 'functions', files: ['test/execution-review-action.test.js', 'test/execution-review-query.test.js',
    'test/two-user-identity.test.js', 'test/response-limit.test.js', 'test/authority-boundary.test.js'] },
  rulesStatic: { cwd: '.', files: ['firebase-rules.test.js'], patterns: ['TASK-075'] },
  rulesEmulator: { cwd: '.', files: ['firebase-rules-emulator.test.js'], patterns: ['TASK-075'], java: true },
  rulesMutation: { cwd: '.', files: ['firebase-rules-mutation.test.js'], patterns: ['without "review', 'every named predicate has an attack'], java: true },
  e2e: { cwd: '.', files: ['execution-review-emulator.test.js'], java: true },
  conversation: { cwd: '.', files: ['execution-review-conversation-emulator.test.js'], java: true },
  worker: { cwd: WORKER, files: ['test/execution-review.test.js'] },
};

/** AT -> [suite, title prefix, minimum matches (default 1)]. Prefixes are exact test-title starts. */
export const AT_MAP = {
  AT1: { title: 'Save an approved daily review with task outcomes in ONE batch', tests: [
    ['functions', 'AT1 save: ONE atomic PATCH writes head, summary, immutable r1, task index and series index'],
    ['e2e', 'E2E save + retrieve: one call writes head, summary, r1 and the task index in ONE update'],
    ['conversation', 'conversation: save one approved batch'],
    ['model', 'the patch is ONE multi-path write under executionReviews only'],
  ] },
  AT2: { title: 'Safe retry, no duplicates', tests: [
    ['functions', 'AT2: the same action replays from its receipt'],
    ['functions', 'AT2: the same action ID with different content is IDEMPOTENCY_CONFLICT'],
    ['functions', 'AT2 unknown outcome: a lost response after commit is applied from the readback'],
    ['functions', 'AT2 unknown outcome: retry by the same action after a failed write commits exactly once'],
    ['functions', 'AT2 unknown outcome: a readback that cannot be read is PENDING_UNKNOWN'],
    ['functions', 'M1 save: applied, answer lost, superseded by another session'],
    ['functions', 'N5 takeover: a retry against an existing head'],
    ['functions', 'N5 readback: a refused write overtaken by two later revisions'],
    ['e2e', 'E2E repeat write: same action replays'],
    ['e2e', 'E2E M1 (TASK-076 review)'],
    ['worker', 'unknown-write: a lost answer after commit names the SAME action'],
    ['conversation', 'conversation: save one approved batch'],
  ] },
  AT3: { title: 'Get by exact date', tests: [
    ['functions', 'AT3 get_execution_review: missing is explicit'],
    ['e2e', 'E2E save + retrieve'],
    ['conversation', 'conversation: save one approved batch'],
  ] },
  AT4: { title: 'Date range, missing days, bounded', tests: [
    ['functions', 'AT4 get_execution_reviews: 7 days with gaps'],
    ['functions', 'AT4 ranges: 31 days is the maximum (32 is DOMAIN_LIMIT'],
    ['functions', 'TASK-076: review responses follow the same inclusive 64 KiB rule'],
    ['functions', '64 KiB: a head at its 48 KiB cap with the most unknown fields still reads whole'],
    ['model', 'a 31-day range of maximal summaries stays far under the 64 KiB response limit'],
    ['e2e', 'E2E 7-day range with missing days'],
    ['conversation', 'conversation: save one approved batch'],
  ] },
  AT5: { title: 'Correct without duplicates; revision history', tests: [
    ['model', 'a correction is a fenced whole-day replacement'],
    ['functions', 'AT5 correct: whole-day replacement as r2'],
    ['functions', 'AT5 concurrency: a revision committed between the read and the write'],
    ['functions', 'AT5 concurrency (correct): two corrections from the same revision'],
    ['rulesEmulator', 'TASK-075 AT5: revisions are exactly previous+1'],
    ['rulesEmulator', 'TASK-075 AT5: two concurrent writers that both computed n+1'],
    ['e2e', 'E2E correction: r2 replaces the day'],
    ['e2e', 'E2E rules CAS: two concurrent corrections'],
    ['conversation', 'conversation: save one approved batch'],
    ['conversation', 'conversation, worst case (AT17 + re-review N1)'],
  ] },
  AT6: { title: 'Task history survives move/edit/delete/carry-over', tests: [
    ['model', 'task key: moves keep the id, carry-overs resolve to their source'],
    ['model', 'the snapshot keeps the original title even after the plan item is edited, moved or deleted (AT6)'],
    ['functions', 'AT6/AT7 get_task_review_history: one task across a reschedule, a carry-over and a deletion'],
    ['functions', 'AT6/AT7 snapshots: deleted and moved-away items stay reviewable'],
    ['e2e', 'E2E reschedule keeps history'],
  ] },
  AT7: { title: 'Recurring/rescheduled tasks reviewable independently', tests: [
    ['model', 'the same task reviewed on two dates gives two independent index entries'],
    ['model', 'series index groups distinct items of one habit'],
    ['functions', 'series history: a recurring habit planned as a fresh item each day groups under its series key'],
  ] },
  AT8: { title: 'Never infer unchecked = missed; missing vs incomplete vs complete', tests: [
    ['model', 'an unreviewed plan item is only listed as unreviewed'],
    ['model', 'review state table: missing / incomplete / complete is computed'],
    ['functions', 'AT8: an unreviewed plan item is listed as unreviewed (never missed)'],
    ['e2e', 'E2E statuses are distinguishable and reasons verbatim; unreviewed is never missed'],
    ['worker', 'tool descriptions carry the approval, overnight, never-infer-missed'],
    ['conversation', 'conversation: save one approved batch'],
  ] },
  AT9: { title: 'Unplanned accomplishments without modifying the plan', tests: [
    ['model', 'unplanned accomplishments need a client id and a title and touch no plan'],
    ['functions', 'AT9: saving and correcting a review never writes, and never changes, any plan data'],
    ['e2e', 'E2E existing features unaffected'],
    ['conversation', 'conversation: save one approved batch'],
  ] },
  AT10: { title: 'User facts separate from AI interpretation', tests: [
    ['model', 'AI-only fields inside facts are refused, and fact fields inside ai are refused (AT10)'],
    ['model', 'the user\'s reasons and reflection are preserved exactly, including Unicode and whitespace (AT10)'],
    ['functions', 'validation happens before any receipt: an invalid review never consumes its action ID; facts vs AI'],
    ['worker', 'schema refusals happen before the backend'],
    ['conversation', 'conversation: save one approved batch'],
  ] },
  AT11: { title: 'User-scoped auth', tests: [
    ['rulesStatic', 'TASK-075 executionReviews: owner-only read, no collection-level write'],
    ['rulesStatic', 'TASK-075 executionReviews: the owner reads; partner, other users and the unauthenticated do not'],
    ['rulesEmulator', 'TASK-075 AT11: owner reads (either token)'],
    ['rulesEmulator', 'TASK-075 AT11: only the execution_review token of the owner, for exactly that date, writes'],
    ['rulesMutation', 'mutant: without "review', 18],
    ['rulesMutation', 'every named predicate has an attack in this suite'],
    ['functions', 'TASK-076: B\'s execution review lands only in B\'s own review node'],
    ['functions', 'authorization: write scope required'],
    ['e2e', 'E2E unauthorized'],
    ['worker', 'review writes need read + review.write'],
  ] },
  AT12: { title: 'Correct Manila dates + overnight attribution', tests: [
    ['model', 'a review saved at 00:30 on D+1 for D is valid; a 01:20 bedtime on D+1 is attributed to D (AT12)'],
    ['model', 'waking-day windows: wake on D'],
    ['model', 'waking-day windows hold for a DST zone too'],
    ['model', 'the date is explicit: required, real, never in the future'],
    ['functions', 'AT12 dates: explicit date required'],
    ['e2e', 'E2E overnight attribution (Asia/Manila)'],
    ['conversation', 'conversation: save one approved batch'],
    ['conversation', 'conversation: a future date is refused before anything is written'],
  ] },
  AT13: { title: 'Explicit unknown/missing', tests: [
    ['model', 'the RTDB wire form round-trips exactly'],
    ['model', 'absent optional fields are materialized as explicit null'],
    ['functions', 'AT13 explicit unknown'],
    ['conversation', 'conversation: save one approved batch'],
  ] },
  AT14: { title: 'No unauthorized modification of historical plans', tests: [
    ['functions', 'TASK-076 AT14: review code imports no plan writer'],
    ['rulesEmulator', 'TASK-075: the review token writes nothing outside executionReviews'],
    ['model', 'the patch is ONE multi-path write under executionReviews only'],
  ] },
  AT15: { title: 'No startup / performance impact', tests: [
    ['model', 'no served file references the new store or module (AT15 premise: zero startup cost)'],
  ], pins: true },
  AT16: { title: 'Sensitive text not logged', tests: [
    ['functions', 'AT16: no review text reaches logs, receipts or error messages'],
    ['worker', 'AT16: no review text in Worker logs or error texts'],
    ['conversation', 'conversation: save one approved batch'],
  ] },
  AT17: { title: 'MCP batch fits', tests: [
    ['model', 'a realistic 30-task review with verbatim reasons fits one batch and one head (AT17)'],
    ['functions', 'size: a 30-task review at every text cap fits the 64 KiB request'],
    ['worker', 'AT17: a 30-task max-size review'],
    ['worker', 'body cap: a review write fits up to exactly the review cap'],
    ['conversation', 'conversation, worst case (AT17 + re-review N1)'],
  ] },
};

/** node:test TAP lines -> [{ name, ok, skip }]; subtest indentation ignored (review tests are top level). */
export function parseTap(text) {
  const results = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(not ok|ok) \d+ - (.*)$/.exec(line);
    if (!match) continue;
    let name = match[2];
    const skip = / # (SKIP|TODO)\b/i.test(name);
    name = name.replace(/ # (SKIP|TODO)\b.*$/i, '').replace(/\\#/g, '#').replace(/\\\\/g, '\\');
    results.push({ name, ok: match[1] === 'ok' && !skip, skip });
  }
  return results;
}

export function judge(results) {
  const rows = [];
  for (const [at, spec] of Object.entries(AT_MAP)) {
    const tests = spec.tests.map(([suite, prefix, min = 1]) => {
      const hits = (results[suite] ?? []).filter(entry => entry.name.startsWith(prefix));
      const passed = hits.filter(entry => entry.ok).length;
      return { suite, prefix, min, matched: hits.length, passed, ok: hits.length >= min && passed === hits.length };
    });
    rows.push({ at, title: spec.title, tests, ok: tests.length > 0 && tests.every(test => test.ok) });
  }
  return rows;
}

function runSuite(id, suite) {
  const args = ['--test', '--test-reporter=tap', ...(suite.patterns ?? []).flatMap(pattern => ['--test-name-pattern', pattern]), ...suite.files];
  const started = Date.now();
  const run = spawnSync(process.execPath, args, { cwd: path.join(ROOT, suite.cwd), encoding: 'utf8', maxBuffer: 256 << 20, env: process.env });
  const log = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
  writeFileSync(path.join(OUT, `${id}.tap.log`), log);
  return { id, exit: run.status, seconds: Math.round((Date.now() - started) / 1000), results: parseTap(run.stdout ?? '') };
}

/** The release pins of a commit, exactly as D:/t/pins.mjs computes them (web via the builder, bundle = www/ + cordova). */
function pinsOf(commit) {
  const work = path.join(process.env.TMP || tmpdir(), `er-acceptance-${commit.slice(0, 12)}`);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const out = path.join(work, 'rel');
  const built = JSON.parse(execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-release-artifacts.mjs'), '--commit', commit, '--skip-android', '--out', out],
    { cwd: ROOT, encoding: 'utf8' }).replace(/^[^{]*/, ''));
  const tar = execFileSync('git', ['-c', 'core.autocrlf=false', 'archive', '--format=tar', commit, 'www'], { cwd: ROOT, maxBuffer: 1 << 30 });
  writeFileSync(path.join(work, 'www.tar'), tar);
  const posix = value => value.split(path.sep).join('/'); // Windows tar reads backslashes as escapes
  execFileSync('tar', ['--force-local', '-xf', posix(path.join(work, 'www.tar')), '-C', posix(work)]);
  for (const file of ['cordova.js', 'cordova_plugins.js']) writeFileSync(path.join(work, 'www', file), '');
  return import(pathToFileURL(path.join(ROOT, 'scripts/build-release-artifacts.mjs')).href).then(({ treeManifest }) => ({
    web: built.webTree, bundle: treeManifest(path.join(work, 'www')).tree,
    rules: JSON.parse(readFileSync(path.join(out, 'release-manifest.json'), 'utf8')).rulesSha256,
  }));
}

function ciPins() {
  const ci = readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  const pin = name => new RegExp(`${name}: ([0-9a-f]{64})`).exec(ci)?.[1] ?? null;
  return { web: pin('RELEASE_WEB_TREE'), bundle: pin('RELEASE_BUNDLE_TREE'), rules: pin('RELEASE_RULES_SHA256') };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const commit = execFileSync('git', ['rev-parse', arg('--commit') || 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  execFileSync(process.execPath, ['scripts/functions-shared.mjs'], { cwd: ROOT, stdio: 'ignore' });
  const runs = {};
  for (const [id, suite] of Object.entries(SUITES)) {
    process.stdout.write(`suite ${id} ... `);
    runs[id] = runSuite(id, suite);
    process.stdout.write(`exit ${runs[id].exit}, ${runs[id].results.filter(entry => entry.ok).length}/${runs[id].results.length} ok, ${runs[id].seconds}s\n`);
  }
  const results = Object.fromEntries(Object.entries(runs).map(([id, run]) => [id, run.results]));
  const rows = judge(results);
  let pins = null;
  if (!process.argv.includes('--skip-pins')) {
    const actual = await pinsOf(commit);
    const ci = ciPins();
    pins = { commit, actual, ci, task075: TASK_075_PINS,
      ok: ['web', 'bundle', 'rules'].every(key => actual[key] === ci[key] && actual[key] === TASK_075_PINS[key]) };
    const at15 = rows.find(row => row.at === 'AT15');
    at15.pins = pins;
    at15.ok = at15.ok && pins.ok;
  }
  const passed = rows.filter(row => row.ok).length;
  const suitesOk = Object.values(runs).every(run => run.exit === 0);
  const md = [`# Execution Review Log — acceptance map (AT1–AT17)`, '',
    `Commit \`${commit}\` · generated ${new Date().toISOString()} by scripts/execution-review-acceptance.mjs`, '',
    `**${passed}/17 ATs proven** · suites: ${Object.values(runs).map(run => `${run.id} exit ${run.exit} (${run.results.filter(entry => entry.ok).length}/${run.results.length})`).join(', ')}`, '',
    '| AT | Requirement | Evidence (suite: test title prefix — passed/matched) | Result |', '|---|---|---|---|',
    ...rows.map(row => `| ${row.at} | ${row.title} | ${row.tests.map(test => `${test.suite}: ${test.prefix.replace(/\|/g, '\\|')} — ${test.passed}/${test.matched}${test.min > 1 ? ` (min ${test.min})` : ''}`).join('<br>')}${row.pins ? `<br>pins: web ${row.pins.actual.web.slice(0, 8)}… bundle ${row.pins.actual.bundle.slice(0, 8)}… rules ${row.pins.actual.rules.slice(0, 8)}… = ci.yml = TASK-075: ${row.pins.ok}` : ''} | ${row.ok ? 'PASS' : 'FAIL'} |`),
    '', 'Logs: one `<suite>.tap.log` per suite next to this file.', ''].join('\n');
  writeFileSync(path.join(OUT, 'AT_MAP.md'), md);
  writeFileSync(path.join(OUT, 'at-map.json'), JSON.stringify({ commit, passed, suites: Object.fromEntries(Object.entries(runs).map(([id, run]) => [id, { exit: run.exit, seconds: run.seconds, ok: run.results.filter(entry => entry.ok).length, total: run.results.length }])), rows, pins }, null, 2));
  console.log(`AT coverage ${passed}/17${pins ? `; pins ${pins.ok ? 'unchanged' : 'CHANGED'}` : ''}; report ${path.join(OUT, 'AT_MAP.md')}`);
  for (const row of rows.filter(entry => !entry.ok)) console.log(`FAIL ${row.at}: ${row.tests.filter(test => !test.ok).map(test => `${test.suite}: ${test.prefix} (${test.passed}/${test.matched})`).join('; ')}`);
  process.exitCode = passed === 17 && suitesOk ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
