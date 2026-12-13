#!/usr/bin/env node
// scripts/ci-test-report.mjs
//
// Reads Playwright JSON reports written by the CI shards.
//   required <count> <report...>  fails unless exactly <count> tests ran and every one passed (no skip, no flake)
//   legacy <count|any> <report...> requires exactly <count> tests to have run, then compares failures with
//                                 scripts/ci-known-failures.json; fails on any failure or skip outside that
//                                 recorded baseline. Known failures are listed, never hidden. Those in the
//                                 critical cross-device specs are also listed as unmet acceptance (TASK-063 C3).
//   acceptance <count> <report...> TASK-063 C2: exactly <count> cross-device acceptance scenarios must run. A failure
//                                 listed in scripts/cross-device-acceptance-gaps.json is printed as
//                                 "ACCEPTANCE GAP (not met)", never as passed, but only while it fails at its recorded
//                                 assertion: every attempt must have failed, and the first line of EVERY error of that
//                                 attempt must equal the gap's `failing` text (a second error, such as a failing hook,
//                                 is never waived with the gap). A
//                                 listed gap that fails anywhere else (another assertion, a timeout, a crash) or is
//                                 flaky, a listed gap that now passes, a listed gap that did not run, a gap with no
//                                 `failing` text, any unlisted failure and any skip fail the job.
//                                 Self-test: scripts/ci-test-report.test.js.
//   In legacy mode, CI_BLOCKING_EVIDENCE_DIR=<dir> copies the trace and error context of every failure outside the
//   baseline into <dir>/<n>-<test>/, so CI can upload the evidence for exactly the failures that block the job.
// A Markdown summary goes to stdout and, in GitHub Actions, to the job summary.

import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const [mode, ...rest] = process.argv.slice(2);
const countArg = rest.shift();
const expectedCount = mode === 'legacy' && countArg === 'any' ? null : Number(countArg);
if (!['required', 'legacy', 'acceptance'].includes(mode) || !rest.length || (expectedCount !== null && !Number.isInteger(expectedCount))) {
  console.error('usage: ci-test-report.mjs required <count> <report.json...> | legacy <count|any> <report.json...> | acceptance <count> <report.json...>');
  process.exit(2);
}

const results = new Map();
// Per test, per attempt: the first line of every error of that attempt (ANSI colours and the "Error: " prefix
// removed); an empty list for an attempt without an error.
const failures = new Map();
// Per test: the on-disk attachments (trace, error context) of every attempt.
const attachments = new Map();
const firstErrorLine = error => String(error?.message ?? error?.value ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n')[0]
  .replace(/^Error: /, '').trim();
const collect = suite => {
  for (const spec of suite.specs || []) for (const test of spec.tests || []) {
    let key = `${spec.file} :: ${spec.title}`;
    const status = test.status === 'expected' ? 'passed' : test.status;
    if (results.has(key)) key = `${key} [${results.size}]`;
    results.set(key, status);
    failures.set(key, (test.results || []).map(result =>
      (result.errors?.length ? result.errors : result.error ? [result.error] : []).map(firstErrorLine)));
    attachments.set(key, (test.results || []).flatMap(result => (result.attachments || []).filter(item => item.path)));
  }
  for (const child of suite.suites || []) collect(child);
};
for (const file of rest) for (const suite of JSON.parse(readFileSync(file, 'utf8')).suites || []) collect(suite);

const by = status => [...results].filter(([, value]) => value === status).map(([key]) => key).sort();
const passed = by('passed'), failed = [...by('unexpected'), ...by('flaky')].sort(), skipped = by('skipped');
const title = { required: 'Required', legacy: 'Wider browser suite against known failures', acceptance: 'Cross-device acceptance' }[mode];
const lines = [`## ${title} Playwright result`, '',
  `ran ${results.size}, passed ${passed.length}, failed ${failed.length}, skipped ${skipped.length}`, ''];
let ok;
// TASK-063 C3: the specs whose known failures are critical cross-device behaviour, reported as unmet acceptance.
const CRITICAL_CROSS_DEVICE = ['daily-use-reliability.spec.js', 'timer-away-account-isolation.spec.js', 'time-ack-unknown-hazards.spec.js',
  'focus-reload-recovery.spec.js', 'remaining-remote-account-isolation.spec.js'];

if (mode === 'required') {
  ok = results.size === expectedCount && passed.length === expectedCount;
  lines.push(`expected exactly ${expectedCount} passing tests: ${ok ? 'PASS' : 'FAIL'}`, '');
  for (const key of [...failed, ...skipped]) lines.push(`- ${results.get(key)}: ${key}`);
} else if (mode === 'legacy') {
  const record = JSON.parse(readFileSync(new URL('./ci-known-failures.json', import.meta.url), 'utf8'));
  const historyOnly = new Set(record.historyOnly.tests), baseline = new Set([...record.playwright, ...historyOnly]);
  const outside = failed.filter(key => !baseline.has(key));
  const known = failed.filter(key => baseline.has(key) && !historyOnly.has(key));
  const unrunnable = failed.filter(key => historyOnly.has(key));
  const nowPassing = passed.filter(key => baseline.has(key));
  const countOk = expectedCount === null || results.size === expectedCount;
  ok = countOk && outside.length === 0 && skipped.length === 0;
  lines.push(expectedCount === null ? 'test count: checked by the aggregate job' : `expected ${expectedCount} tests to run: ${countOk ? 'yes' : 'NO'}`,
    `failures outside the recorded baseline (blocking): ${outside.length}`, `known baseline failures still failing: ${known.length}`,
    `history-only fixtures failing: ${unrunnable.length} (${record.historyOnly.reason})`, `baseline tests now passing: ${nowPassing.length}`, '');
  const section = (title, keys) => { if (keys.length) lines.push(`### ${title}`, '', ...keys.map(key => `- ${key}`), ''); };
  section('Failures outside the recorded baseline', outside);
  section('Skipped', skipped);
  section('Baseline tests now passing', nowPassing);
  section('History-only fixtures', unrunnable);
  section('Known baseline failures still failing', known);
  const evidenceDir = process.env.CI_BLOCKING_EVIDENCE_DIR;
  if (evidenceDir && outside.length) {
    let copied = 0;
    outside.forEach((key, index) => {
      const folder = path.join(evidenceDir, `${index + 1}-${key.replace(/[^A-Za-z0-9.]+/g, '-').slice(0, 100)}`);
      const items = [...new Set(attachments.get(key).map(item => item.path))].filter(file => existsSync(file));
      if (!items.length) return;
      mkdirSync(folder, { recursive: true }); copied++;
      items.forEach((file, n) => {
        const name = path.basename(file);
        copyFileSync(file, path.join(folder, existsSync(path.join(folder, name)) ? `${n}-${name}` : name));
      });
    });
    lines.push(`blocking failure evidence copied: ${copied} (${evidenceDir})`, '');
  }
  const critical = known.filter(key => CRITICAL_CROSS_DEVICE.includes(key.split(' :: ')[0]));
  lines.push('### Critical cross-device known failures (unmet acceptance, not passing)', '',
    critical.length ? `${critical.length} recorded known failure(s) in ${CRITICAL_CROSS_DEVICE.join(', ')} still fail. Each is an unmet acceptance criterion:`
      : 'None of the recorded known failures in these specs failed in this report.', '',
    ...critical.map(key => `- UNMET ACCEPTANCE: ${key}`), '');
} else {
  // CI_ACCEPTANCE_GAPS_FILE is for the judge's own self-test only (a synthetic gap list once every real gap closed).
  const record = JSON.parse(readFileSync(process.env.CI_ACCEPTANCE_GAPS_FILE || new URL('./cross-device-acceptance-gaps.json', import.meta.url), 'utf8'));
  const gaps = new Map(record.gaps.map(gap => [gap.test, gap]));
  // A gap without its recorded failing assertion would waive any failure, so the list itself is invalid.
  const unpinned = record.gaps.filter(gap => typeof gap.failing !== 'string' || !gap.failing.trim()).map(gap => gap.test);
  const testTitle = key => key.split(' :: ').slice(1).join(' :: ').replace(/ \[\d+\]$/, '');
  const ran = new Set([...results.keys()].map(testTitle));
  // A listed gap is waived only when it failed on every attempt (not flaky) and every error of every attempt is
  // exactly its recorded assertion.
  const atRecordedAssertion = key => results.get(key) === 'unexpected' && failures.get(key).length > 0
    && failures.get(key).every(lines => lines.length > 0 && lines.every(line => line === gaps.get(testTitle(key)).failing));
  const gapFailures = failed.filter(key => gaps.has(testTitle(key)));
  const stillGaps = gapFailures.filter(atRecordedAssertion);
  const elsewhere = gapFailures.filter(key => !atRecordedAssertion(key));
  const outside = failed.filter(key => !gaps.has(testTitle(key)));
  const nowPassing = passed.filter(key => gaps.has(testTitle(key)));
  const missing = [...gaps.keys()].filter(name => !ran.has(name));
  const countOk = results.size === expectedCount;
  ok = countOk && unpinned.length === 0 && outside.length === 0 && elsewhere.length === 0 && nowPassing.length === 0
    && missing.length === 0 && skipped.length === 0;
  lines.splice(0, 1, `## Cross-device acceptance: ${stillGaps.length ? `NOT MET (${stillGaps.length} acceptance gap${stillGaps.length === 1 ? '' : 's'})` : 'met'}`);
  lines.push(`expected ${expectedCount} scenarios to run: ${countOk ? 'yes' : 'NO'}`,
    `mandatory scenarios passed: ${passed.length - nowPassing.length}`,
    `acceptance gaps still failing (reported, NOT passed): ${stillGaps.length}`,
    `failures outside the gap list (blocking): ${outside.length}`,
    `listed gaps failing somewhere other than their recorded assertion (blocking): ${elsewhere.length}`,
    `listed gaps without a recorded failing assertion (blocking): ${unpinned.length}`,
    `listed gaps that now pass (blocking until removed from the list): ${nowPassing.length}`,
    `listed gaps that did not run (blocking): ${missing.length}`, '',
    'A milestone that changes the behaviour of a listed gap may not be released while that gap still fails.', '');
  const section = (heading, items) => { if (items.length) lines.push(`### ${heading}`, '', ...items, ''); };
  section('ACCEPTANCE GAP (not met)', stillGaps.map(key => {
    const gap = gaps.get(testTitle(key));
    return [`- ACCEPTANCE GAP (not met): ${testTitle(key)}`, `  - failing assertion (as recorded): ${gap.failing}`,
      `  - observed: ${gap.observed}`, `  - owning milestone: ${gap.milestone}`].join('\n');
  }));
  section('Failures outside the gap list', outside.map(key => `- ${key}`));
  section('Listed gaps that failed somewhere other than their recorded assertion (a new failure, not the gap)', elsewhere.map(key =>
    [`- ${key} (${results.get(key)})`, `  - recorded: ${gaps.get(testTitle(key)).failing}`,
      ...failures.get(key).map((lines, attempt) => `  - attempt ${attempt + 1}: ${lines.length ? lines.join(' | ') : '(passed)'}`)].join('\n')));
  section('Listed gaps without a recorded failing assertion: add `failing` to scripts/cross-device-acceptance-gaps.json', unpinned.map(name => `- ${name}`));
  section('Listed gaps that now pass: remove them from scripts/cross-device-acceptance-gaps.json so they become mandatory', nowPassing.map(key => `- ${key}`));
  section('Listed gaps that did not run', missing.map(name => `- ${name}`));
  section('Skipped', skipped.map(key => `- ${key}`));
  section('Mandatory scenarios passed', passed.filter(key => !gaps.has(testTitle(key))).map(key => `- PASS: ${testTitle(key)}`));
}

const text = `${lines.join('\n')}\n`;
process.stdout.write(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
process.exit(ok ? 0 : 1);
