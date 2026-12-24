// npm-test-wiring.test.js
//
// A safety net for the package.json wiring itself. `npm test` is a hand-maintained chain and
// `npm run lint` a hand-maintained file list, so a new test file or runtime module can be
// forgotten and everything stays green: a test that never runs, or production code nobody
// lints, passes silently. (Calendar Day + Extended My Day V1 noted this exact gap and left it
// unguarded; it is closed here.)
//
//  - EVERY *.test.js at the repo root and in scripts/ must be part of the `npm test` chain,
//    unless it is one of the named exemptions below, each of which is run by its own script.
//  - EVERY local module the browser loads (an entry <script> tag or an import-map pin) must be
//    in the `npm run lint` file list, unless it is a named, pre-existing exemption.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(path.join(HERE, 'package.json'), 'utf8'));
const html = readFileSync(path.join(HERE, 'index.html'), 'utf8');

/** Run by their own dedicated scripts (test:workout-source-gate / test:meal-source-gate), which
 *  need the sibling source repositories, so they are deliberately not in the default chain. */
const OWN_SCRIPT = new Map([
  ['workout-source-contract-gate.test.js', 'test:workout-source-gate'],
  ['meal-source-contract-gate.test.js', 'test:meal-source-gate'],
  // Boots the real Firebase RTDB emulator (needs Java + the cached emulator jar).
  ['firebase-rules-emulator.test.js', 'test:rules-emulator'],
  ['entry-tombstone-rules-emulator.test.js', 'test:rules-emulator'],
  ['task-completion-emulator.test.js', 'test:rules-emulator'],
  ['nudge-rules-emulator.test.js', 'test:rules-emulator'],
  // TASK-067 partner planUpdate: real Action API write + refresh + viewer read under the real rules.
  ['partner-plan-update-emulator.test.js', 'test:rules-emulator'],
  // TASK-076 Execution Review Log end to end (skips "PENDING TASK-075" until the rules node exists).
  ['execution-review-emulator.test.js', 'test:rules-emulator'],
  // TASK-078: the whole conversational path (Worker MCP -> signed Action API -> Functions -> emulator under the rules).
  ['execution-review-conversation-emulator.test.js', 'test:rules-emulator'],
  // TASK-084: Learning Plans / SOP sync through the real SDK and rules.
  ['learning-sync-emulator.test.js', 'test:rules-emulator'],
  // TASK-088: the learning commands and queries, with the app's own sync bridge as the second writer.
  ['learning-action-emulator.test.js', 'test:rules-emulator'],
  // TASK-039 acknowledged Undo lifecycle against the same emulator (canonical + gated variant rules).
  ['time-ack.test.js', 'test:rules-emulator'],
  // TASK-039 cutover verifier: installed-rules read-back and the staged client/rules matrix.
  ['scripts/verify-installed-rules.test.js', 'test:rules-emulator'],
  // The same emulator, driven by real Firebase JS SDK connections (ordering/race proof, the real cf43080 client).
  ['brain-dump-fence-sdk.test.js', 'test:fence-sdk'],
  ['entry-reliability-sdk.test.js', 'test:fence-sdk'],
  ['online-planner-sdk.test.js', 'test:fence-sdk'],
  // Rebuilds the rules with one named predicate disabled and attacks the real emulator.
  ['firebase-rules-mutation.test.js', 'test:rules-mutation'],
]);

/** A pre-existing runtime module that is not in the lint list. Listed by name so it stays visible
 *  and so any NEW omission fails; not changed by this phase. */
const LINT_EXEMPT = new Set(['personal-day-boundary-recovery.js']);

test('every root and scripts/ test file is in the npm test chain, or is run by its own named script', () => {
  const chain = pkg.scripts.test;
  const files = [
    ...readdirSync(HERE).filter(name => name.endsWith('.test.js') || name === 'test.js'),
    ...readdirSync(path.join(HERE, 'scripts')).filter(name => name.endsWith('.test.js')).map(name => `scripts/${name}`),
  ];
  const unwired = files.filter(name => !new RegExp(`(^|\\s)${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(chain) && !OWN_SCRIPT.has(name));
  assert.deepEqual(unwired, [], 'these test files would never run under `npm test`');
  for (const [file, script] of OWN_SCRIPT) {
    assert.ok(pkg.scripts[script]?.includes(file), `${file} must be run by ${script}`);
  }
});

test('every local module the browser loads is in the lint list', () => {
  const importMap = Object.keys(JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]).imports).map(key => key.replace('./', ''));
  const tags = [...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map(match => match[1]).filter(src => !src.startsWith('http'));
  const runtime = [...new Set([...importMap, ...tags])].filter(file => file.endsWith('.js'));
  const linted = new Set(pkg.scripts.lint.split(/\s+/));
  const missing = runtime.filter(file => !linted.has(file) && !LINT_EXEMPT.has(file));
  assert.deepEqual(missing, [], 'these runtime modules are never linted');
  assert.ok(runtime.length > 40, 'the runtime crawl found the app\'s modules');
});

test('the calendar-native modules specifically are wired everywhere: runtime, lint, tests', () => {
  const newModules = ['calendar-plan-model.js', 'calendar-plan-repository.js', 'calendar-plan-sync.js', 'calendar-plan-live.js', 'calendar-plan-ui.js'];
  const linted = new Set(pkg.scripts.lint.split(/\s+/));
  for (const file of newModules) assert.ok(linted.has(file), `${file} is linted`);
  for (const file of ['calendar-plan-model.test.js', 'calendar-plan-repository.test.js', 'calendar-plan-sync.test.js', 'calendar-plan-live.test.js', 'plan-authority-calendar.test.js']) {
    assert.ok(pkg.scripts.test.includes(`node --test ${file}`), `${file} runs under npm test`);
  }
});

test('CI runs the Firebase fence suites as a required, non-skippable gate', () => {
  const workflow = readFileSync(path.join(HERE, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(workflow, /uses: actions\/setup-java@v\d+/, 'the emulator is a JVM jar: Java must be provisioned');
  assert.match(workflow, /^\s+run: npm run provision:rtdb-emulator\s*$/m, 'CI provisions the pinned emulator');
  assert.match(workflow, /^\s+run: npm run check:firebase-rules\s*$/m, 'the rules must be proven to be the builder output');
  assert.doesNotMatch(workflow, /continue-on-error|\|\|\s*true/, 'no soft-failing step anywhere in CI');
  // The fence script provisions the pinned, checksum-verified emulator itself and runs every emulator suite.
  const fence = pkg.scripts['test:fence'];
  assert.match(fence, /^npm run provision:rtdb-emulator && /);
  for (const script of ['test:rules-emulator', 'test:fence-sdk', 'test:rules-mutation']) assert.ok(fence.includes(`npm run ${script}`), `${script} is part of test:fence`);
  // CI runs every fence suite file whole. Only the superseded tests recorded in ci-known-failures.json may fail,
  // and only through ci-node-superseded.mjs, which still requires every other test in that file.
  const superseded = JSON.parse(readFileSync(path.join(HERE, 'scripts', 'ci-known-failures.json'), 'utf8')).superseded;
  assert.equal(Object.values(superseded).reduce((sum, entry) => sum + entry.tests.length, 0), 9, 'the superseded list stays the 9 recorded tests');
  const runLines = workflow.split('\n').filter(line => /^\s+run: /.test(line));
  for (const script of ['test:rules-emulator', 'test:fence-sdk', 'test:rules-mutation']) {
    for (const file of pkg.scripts[script].match(/[\w./-]+\.test\.js/g)) {
      const runner = superseded[file] ? `node scripts/ci-node-superseded.mjs ${file}` : 'node --test ';
      assert.ok(runLines.some(line => line.includes(runner) && line.split(/\s+/).includes(file)), `ci.yml runs ${file} as a required step`);
    }
  }
  const provision = readFileSync(path.join(HERE, 'scripts', 'provision-rtdb-emulator.mjs'), 'utf8');
  assert.match(provision, /EMULATOR_VERSION = '4\.11\.2'/);
  assert.match(provision, /EMULATOR_SHA256 = '[0-9a-f]{64}'/);
});

test('TASK-074: the execution review model is wired everywhere: shared package, lint, tests — and never served', async () => {
  const { SHARED_FILES } = await import('./scripts/functions-shared.mjs');
  assert.ok(SHARED_FILES.includes('execution-review-model.js'), 'packaged into functions/shared/');
  assert.ok(new Set(pkg.scripts.lint.split(/\s+/)).has('execution-review-model.js'), 'linted');
  assert.ok(pkg.scripts.test.includes('node --test execution-review-model.test.js'), 'runs under npm test');
  assert.doesNotMatch(html, /execution-review-model/, 'the app never loads it (no startup cost)');
});

test('CI keeps the Gradle log when the Android build fails (TASK-106)', () => {
  const workflow = readFileSync(path.join(HERE, '.github', 'workflows', 'ci.yml'), 'utf8').replace(/\r/g, '');
  const steps = workflow.split(/\n {6}- /), build = steps.findIndex(step => step.includes('build-release-artifacts.mjs --gradle-online'));
  const out = steps[build].match(/--out (\S+)/)[1], upload = steps[build + 1];
  assert.match(upload, /if: failure\(\)/);
  assert.match(upload, /uses: actions\/upload-artifact@v4/);
  assert.ok(upload.includes(`path: ${out}/gradle.log.txt`), 'the file build-release-artifacts.mjs writes');
  assert.match(upload, /include-hidden-files: true/); // without it nothing under a dot folder is uploaded
  assert.ok(readFileSync(path.join(HERE, 'scripts', 'build-release-artifacts.mjs'), 'utf8').includes("'gradle.log.txt'"));
});
