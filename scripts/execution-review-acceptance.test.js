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
