// scripts/ci-test-report.test.js
//
// TASK-063 C2 self-test of the cross-device acceptance judge (`ci-test-report.mjs acceptance`). It builds synthetic
// Playwright JSON reports from the COMMITTED gap list (scripts/cross-device-acceptance-gaps.json) and runs the real
// judge on them. The judge must waive a listed gap only while it fails at its recorded assertion, and must fail CI for
// everything else: a gap failing at a different assertion, a timeout inside a gap, a flaky gap, a gap that passes, an
// unlisted failure, a flaky mandatory scenario, a wrong count, a dropped gap and a skipped gap.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JUDGE = path.join(HERE, 'ci-test-report.mjs');
const committed = JSON.parse(readFileSync(path.join(HERE, 'cross-device-acceptance-gaps.json'), 'utf8'));
// TASK-065 closed every committed gap. The judge's waiver rules are still proven, against a synthetic gap list passed
// through CI_ACCEPTANCE_GAPS_FILE, for as long as the committed list is empty.
const SYNTHETIC = committed.gaps.length ? null : { spec: committed.spec, gaps: [
  { test: 'G1 synthetic gap scenario one', scenario: 'synthetic', failing: 'the synthetic gap assertion holds', observed: 'synthetic', milestone: 'none' },
  { test: 'G2 synthetic gap scenario two', scenario: 'synthetic', failing: 'the second synthetic gap assertion holds', observed: 'synthetic', milestone: 'none' },
] };
const record = SYNTHETIC || committed;
const SPEC = path.basename(record.spec);
const MANDATORY = ['M1 synthetic mandatory scenario one', 'M2 synthetic mandatory scenario two', 'M3 synthetic mandatory scenario three'];

/** An attempt's error the way Playwright writes it: ANSI colours, an "Error: " prefix, then the matcher diff. */
const playwrightError = firstLine => ({
  message: `Error: ${firstLine}\n\n\u001b[2mexpect(\u001b[22m\u001b[31mreceived\u001b[39m\u001b[2m).\u001b[22mtoEqual\u001b[2m(\u001b[22m\u001b[32mexpected\u001b[39m\u001b[2m)\u001b[22m\n\n- Expected\n+ Received`,
});
const failedAttempt = firstLine => ({ status: 'failed', errors: [playwrightError(firstLine)], error: playwrightError(firstLine) });
const passedAttempt = () => ({ status: 'passed', errors: [] });
const passing = () => ({ status: 'expected', results: [passedAttempt()] });
const gapAsRecorded = gap => ({ status: 'unexpected', results: [failedAttempt(gap.failing)] });

/** The report the suite produces today: every mandatory scenario passes, every gap fails at its recorded assertion. */
function baseline() {
  return new Map([...MANDATORY.map(title => [title, passing()]), ...record.gaps.map(gap => [gap.test, gapAsRecorded(gap)])]);
}

let dir;
test.before(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'ci-judge-')); });
test.after(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

let counter = 0;
function judge(tests, count = tests.size) {
  const file = path.join(dir, `report-${++counter}.json`);
  const specs = [...tests].map(([title, result]) => ({ title, file: SPEC, tests: [result] }));
  writeFileSync(file, JSON.stringify({ suites: [{ title: SPEC, file: SPEC, specs, suites: [] }] }));
  const env = { ...process.env };
  delete env.GITHUB_STEP_SUMMARY; delete env.CI_ACCEPTANCE_GAPS_FILE;
  if (SYNTHETIC) { env.CI_ACCEPTANCE_GAPS_FILE = path.join(dir, 'synthetic-gaps.json'); writeFileSync(env.CI_ACCEPTANCE_GAPS_FILE, JSON.stringify(SYNTHETIC)); }
  const run = spawnSync(process.execPath, [JUDGE, 'acceptance', String(count), file], { encoding: 'utf8', env });
  return { status: run.status, out: `${run.stdout}${run.stderr}` };
}
const firstGap = record.gaps[0];

test('the committed gap list pins every gap to a non-empty failing assertion, once per test title', () => {
  assert.ok(record.gaps.length > 0);
  for (const gap of record.gaps) {
    assert.equal(typeof gap.failing, 'string', `${gap.test}: failing must be recorded`);
    assert.ok(gap.failing.trim().length > 0, `${gap.test}: failing must not be empty`);
    assert.ok(gap.observed && gap.milestone, `${gap.test}: observed and milestone must be recorded`);
  }
  assert.equal(new Set(record.gaps.map(gap => gap.test)).size, record.gaps.length);
});

test('every gap failing at its recorded assertion is reported as an acceptance gap, never as passed (exit 0)', () => {
  const { status, out } = judge(baseline());
  assert.equal(status, 0, out);
  assert.match(out, new RegExp(`NOT MET \\(${record.gaps.length} acceptance gap`));
  assert.equal(out.split('\n').filter(line => line.startsWith('- ACCEPTANCE GAP (not met): ')).length, record.gaps.length);
  assert.doesNotMatch(out, /PASS: C1-/);
});

test('a gap that fails on two attempts, both at its recorded assertion, is still the gap (exit 0)', () => {
  const tests = baseline();
  tests.set(firstGap.test, { status: 'unexpected', results: [failedAttempt(firstGap.failing), failedAttempt(firstGap.failing)] });
  assert.equal(judge(tests).status, 0);
});

test('NEGATIVE: a gap failing at a different assertion fails CI and is shown as a new failure, not as the gap', () => {
  const tests = baseline();
  tests.set(firstGap.test, { status: 'unexpected', results: [failedAttempt('refused Stop on pc: no entry is written on the server')] });
  const { status, out } = judge(tests);
  assert.equal(status, 1, out);
  assert.match(out, /listed gaps failing somewhere other than their recorded assertion \(blocking\): 1/);
  assert.match(out, /attempt 1: refused Stop on pc: no entry is written on the server/);
  assert.equal(out.split('\n').filter(line => line.startsWith('- ACCEPTANCE GAP (not met): ')).length, record.gaps.length - 1);
});

test('NEGATIVE: a gap whose failing line only starts with the recorded text fails CI (exact match)', () => {
  const tests = baseline();
  tests.set(firstGap.test, { status: 'unexpected', results: [failedAttempt(`${firstGap.failing} (and something else)`)] });
  assert.equal(judge(tests).status, 1);
});

test('NEGATIVE: a gap attempt failing at its recorded assertion AND with a second error (e.g. a hook) fails CI', () => {
  const tests = baseline();
  const attempt = failedAttempt(firstGap.failing);
  attempt.errors.push(playwrightError('ENOENT: afterEach could not write the evidence file'));
  tests.set(firstGap.test, { status: 'unexpected', results: [attempt] });
  const { status, out } = judge(tests);
  assert.equal(status, 1, out);
  assert.match(out, /listed gaps failing somewhere other than their recorded assertion \(blocking\): 1/);
  assert.match(out, /afterEach could not write the evidence file/);
});

test('NEGATIVE: a failed gap attempt with no recorded error fails CI', () => {
  const tests = baseline();
  tests.set(firstGap.test, { status: 'unexpected', results: [{ status: 'failed', errors: [] }] });
  assert.equal(judge(tests).status, 1);
});

test('NEGATIVE: a timeout inside a gap scenario fails CI', () => {
  const tests = baseline();
  tests.set(firstGap.test, { status: 'unexpected', results: [{ status: 'timedOut', errors: [{ message: 'Test timeout of 120000ms exceeded.' }] }] });
  assert.equal(judge(tests).status, 1);
});

test('NEGATIVE: a gap that fails at its assertion once and at another assertion on a retry fails CI', () => {
  const tests = baseline();
  tests.set(firstGap.test, { status: 'unexpected', results: [failedAttempt(firstGap.failing), failedAttempt('something else broke')] });
  assert.equal(judge(tests).status, 1);
});

test('NEGATIVE: a flaky gap (fails, then passes on retry) fails CI', () => {
  const tests = baseline();
  tests.set(firstGap.test, { status: 'flaky', results: [failedAttempt(firstGap.failing), passedAttempt()] });
  assert.equal(judge(tests).status, 1);
});

test('NEGATIVE: a listed gap that now passes fails CI until it is removed from the list', () => {
  const tests = baseline();
  tests.set(firstGap.test, passing());
  const { status, out } = judge(tests);
  assert.equal(status, 1);
  assert.match(out, /listed gaps that now pass \(blocking until removed from the list\): 1/);
});

test('NEGATIVE: an unlisted (mandatory) failure fails CI', () => {
  const tests = baseline();
  tests.set(MANDATORY[0], { status: 'unexpected', results: [failedAttempt('both stopped')] });
  const { status, out } = judge(tests);
  assert.equal(status, 1);
  assert.match(out, /failures outside the gap list \(blocking\): 1/);
});

test('NEGATIVE: a flaky mandatory scenario fails CI', () => {
  const tests = baseline();
  tests.set(MANDATORY[1], { status: 'flaky', results: [failedAttempt('both stopped'), passedAttempt()] });
  assert.equal(judge(tests).status, 1);
});

test('NEGATIVE: a wrong scenario count fails CI (one fewer and one more)', () => {
  const tests = baseline();
  assert.equal(judge(tests, tests.size - 1).status, 1);
  assert.equal(judge(tests, tests.size + 1).status, 1);
});

test('NEGATIVE: a listed gap that did not run fails CI', () => {
  const tests = baseline();
  tests.delete(firstGap.test);
  const { status, out } = judge(tests);
  assert.equal(status, 1);
  assert.match(out, /listed gaps that did not run \(blocking\): 1/);
});

test('NEGATIVE: a skipped gap fails CI', () => {
  const tests = baseline();
  tests.set(firstGap.test, { status: 'skipped', results: [{ status: 'skipped', errors: [] }] });
  assert.equal(judge(tests).status, 1);
});

test('the COMMITTED gap list: every entry is pinned; with no gaps, an all-passing report passes and any failure blocks', () => {
  for (const gap of committed.gaps) assert.ok(typeof gap.failing === 'string' && gap.failing.trim(), gap.test);
  const file = path.join(dir, 'committed-report.json'), run = tests => {
    const specs = [...tests].map(([title, result]) => ({ title, file: SPEC, tests: [result] }));
    writeFileSync(file, JSON.stringify({ suites: [{ title: SPEC, file: SPEC, specs, suites: [] }] }));
    const env = { ...process.env }; delete env.GITHUB_STEP_SUMMARY; delete env.CI_ACCEPTANCE_GAPS_FILE;
    return spawnSync(process.execPath, [JUDGE, 'acceptance', String(tests.size), file], { encoding: 'utf8', env }).status;
  };
  const all = new Map(MANDATORY.map(title => [title, passing()]));
  assert.equal(run(all), 0);
  if (!committed.gaps.length) {
    all.set(MANDATORY[0], { status: 'unexpected', results: [failedAttempt('anything')] });
    assert.notEqual(run(all), 0);
  }
});

// CI cascade diagnosis (2026-12-13): the wider-suite job uploaded only its JSON report, so a blocking failure could not be
// diagnosed from CI. With CI_BLOCKING_EVIDENCE_DIR set, legacy mode copies the trace and error context of each failure
// OUTSIDE the recorded baseline into that directory (one folder per test). Baseline failures are not copied.
test('legacy: CI_BLOCKING_EVIDENCE_DIR receives the trace and error context of blocking failures only', () => {
  const known = JSON.parse(readFileSync(path.join(HERE, 'ci-known-failures.json'), 'utf8')).playwright[0];
  const [knownFile, knownTitle] = known.split(' :: ');
  const attach = name => {
    const folder = path.join(dir, `results-${name}`); mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, 'trace.zip'), `trace of ${name}`); writeFileSync(path.join(folder, 'error-context.md'), `context of ${name}`);
    return [{ name: 'trace', contentType: 'application/zip', path: path.join(folder, 'trace.zip') },
      { name: 'error-context', contentType: 'text/markdown', path: path.join(folder, 'error-context.md') },
      { name: 'error-context', contentType: 'text/markdown', path: path.join(folder, 'error-context.md') },
      { name: 'inline', contentType: 'application/json', body: Buffer.from('{}').toString('base64') }];
  };
  const failedWith = name => ({ status: 'unexpected', results: [{ ...failedAttempt('boom'), attachments: attach(name) }] });
  const report = path.join(dir, 'legacy-evidence.json'), out = path.join(dir, 'blocking-evidence');
  writeFileSync(report, JSON.stringify({ suites: [
    { title: knownFile, file: knownFile, suites: [], specs: [{ title: knownTitle, file: knownFile, tests: [failedWith('known')] }] },
    { title: 'new.spec.js', file: 'new.spec.js', suites: [], specs: [
      { title: 'a new flaky failure', file: 'new.spec.js', tests: [failedWith('blocking')] },
      { title: 'a passing test', file: 'new.spec.js', tests: [passing()] }] }] }));
  const env = { ...process.env, CI_BLOCKING_EVIDENCE_DIR: out }; delete env.GITHUB_STEP_SUMMARY;
  const run = spawnSync(process.execPath, [JUDGE, 'legacy', 'any', report], { encoding: 'utf8', env });
  assert.equal(run.status, 1, run.stdout + run.stderr);
  const folders = readdirSync(out);
  assert.equal(folders.length, 1, folders.join(', '));
  assert.match(folders[0], /new\.spec\.js.*a-new-flaky-failure/);
  assert.deepEqual(readdirSync(path.join(out, folders[0])).sort(), ['error-context.md', 'trace.zip']);
  assert.equal(readFileSync(path.join(out, folders[0], 'trace.zip'), 'utf8'), 'trace of blocking');
  assert.match(run.stdout, /blocking failure evidence copied: 1/);
});

test('legacy: without blocking failures, CI_BLOCKING_EVIDENCE_DIR stays absent', () => {
  const report = path.join(dir, 'legacy-clean.json'), out = path.join(dir, 'no-evidence');
  writeFileSync(report, JSON.stringify({ suites: [{ title: 'new.spec.js', file: 'new.spec.js', suites: [], specs: [
    { title: 'a passing test', file: 'new.spec.js', tests: [passing()] }] }] }));
  const env = { ...process.env, CI_BLOCKING_EVIDENCE_DIR: out }; delete env.GITHUB_STEP_SUMMARY;
  const run = spawnSync(process.execPath, [JUDGE, 'legacy', 'any', report], { encoding: 'utf8', env });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.equal(existsSync(out), false);
});
