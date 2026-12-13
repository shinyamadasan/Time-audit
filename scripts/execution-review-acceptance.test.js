// TASK-078 — the AT1–AT17 acceptance map itself: TAP parsing, and a renamed, skipped or failed mapped test fails it.
import test from 'node:test';
import assert from 'node:assert/strict';

import { AT_MAP, SUITES, judge, parseTap } from './execution-review-acceptance.mjs';

const allPassing = () => Object.fromEntries(Object.keys(SUITES).map(suite => [suite,
  Object.values(AT_MAP).flatMap(spec => spec.tests.filter(([id]) => id === suite).flatMap(([, prefix, min = 1]) =>
    Array.from({ length: min }, (_, index) => ({ name: `${prefix} #${index}`, ok: true, skip: false }))))]));

test('every AT1–AT17 has mapped tests, each in a known suite', () => {
  assert.deepEqual(Object.keys(AT_MAP), Array.from({ length: 17 }, (_, index) => `AT${index + 1}`));
  for (const [at, spec] of Object.entries(AT_MAP)) {
    assert.ok(spec.tests.length > 0, at);
    for (const [suite] of spec.tests) assert.ok(SUITES[suite], `${at}: ${suite}`);
  }
  assert.equal(AT_MAP.AT15.pins, true, 'AT15 also needs the release pins');
});

test('parseTap reads ok / not ok / SKIP lines and unescapes titles', () => {
  const tap = ['TAP version 13', '# Subtest: a', 'ok 1 - a \# b', 'not ok 2 - broken', 'ok 3 - skipped # SKIP no java', '  ok 1 - nested'].join('\n');
  assert.deepEqual(parseTap(tap), [{ name: 'a # b', ok: true, skip: false }, { name: 'broken', ok: false, skip: false },
    { name: 'skipped', ok: false, skip: true }, { name: 'nested', ok: true, skip: false }]);
});

test('judge: all mapped tests passing proves 17/17; a rename, a skip, a failure or too few mutants fails that AT', () => {
  assert.equal(judge(allPassing()).filter(row => row.ok).length, 17);
  const renamed = allPassing();
  renamed.functions = renamed.functions.map(entry => ({ ...entry, name: `renamed ${entry.name}` }));
  assert.ok(judge(renamed).some(row => !row.ok), 'a missing title fails');
  const skipped = allPassing();
  skipped.conversation = skipped.conversation.map(entry => ({ ...entry, ok: false, skip: true }));
  assert.equal(judge(skipped).find(row => row.at === 'AT1').ok, false, 'a skip is not a pass');
  const failed = allPassing();
  failed.worker[0].ok = false;
  assert.ok(judge(failed).some(row => !row.ok));
  const fewMutants = allPassing();
  fewMutants.rulesMutation = fewMutants.rulesMutation.filter(entry => !entry.name.startsWith('mutant: without "review')).concat([{ name: 'mutant: without "reviewX"', ok: true }]);
  assert.equal(judge(fewMutants).find(row => row.at === 'AT11').ok, false, 'fewer than 18 review mutants fails AT11');
});

test('AT15 pins: recomputed must equal ci.yml (and --expect-pins), and the rules pin the capability constant', async () => {
  const { judgePins, parseExpectPins, ciPinsFrom } = await import('./execution-review-acceptance.mjs');
  const [w, b, r, x] = ['a', 'b', 'c', 'd'].map(ch => ch.repeat(64));
  const actual = { web: w, bundle: b, rules: r };
  assert.deepEqual(ciPinsFrom(`  RELEASE_WEB_TREE: ${w}\n  RELEASE_BUNDLE_TREE: ${b}\n  RELEASE_RULES_SHA256: ${r}\n`), actual);
  assert.equal(judgePins({ actual, ci: actual, capabilityRules: r }).ok, true);
  assert.equal(judgePins({ actual, ci: { ...actual, web: x }, capabilityRules: r }).ok, false, 'ci.yml not re-pinned');
  assert.equal(judgePins({ actual, ci: actual, expected: { ...actual, bundle: x }, capabilityRules: r }).ok, false, 'expected differs');
  assert.equal(judgePins({ actual, ci: actual, capabilityRules: x }).ok, false, 'capability constant not regenerated');
  assert.deepEqual(parseExpectPins(`${w},${b},${r}`), actual);
  assert.equal(parseExpectPins(null), null);
  for (const bad of [`${w},${b}`, `${w},${b},${r},${x}`, `${w},${b},nothex`]) assert.throws(() => parseExpectPins(bad));
});

test('AT15 served delta: only the rulesSha256 constant in accounting-capability.js (root + www/) may change', async () => {
  const { judgeServedDelta, CAPABILITY_FILES } = await import('./execution-review-acceptance.mjs');
  const cap = hash => `const C = Object.freeze({ version: 1,\n    rulesSha256: '${hash}' });\n`;
  const files = { base: Object.fromEntries(CAPABILITY_FILES.map(f => [f, cap('1'.repeat(64))])),
    head: Object.fromEntries(CAPABILITY_FILES.map(f => [f, cap('2'.repeat(64))])) };
  const fileAt = (commit, file) => files[commit][file] ?? null;
  assert.equal(judgeServedDelta({ changed: CAPABILITY_FILES, from: 'base', to: 'head', fileAt }).ok, true);
  assert.equal(judgeServedDelta({ changed: [], from: 'base', to: 'head', fileAt }).ok, true, 'nothing served moved');
  assert.equal(judgeServedDelta({ changed: [...CAPABILITY_FILES, 'index.html'], from: 'base', to: 'head', fileAt }).ok, false, 'another served file');
  assert.equal(judgeServedDelta({ changed: [CAPABILITY_FILES[0]], from: 'base', to: 'head', fileAt }).ok, false, 'root without www/');
  files.head[CAPABILITY_FILES[1]] = cap('2'.repeat(64)).replace('version: 1', 'version: 2');
  assert.equal(judgeServedDelta({ changed: CAPABILITY_FILES, from: 'base', to: 'head', fileAt }).ok, false, 'a change beyond the constant');
});
