// workers/chronasense-conversational-bridge/test/deploy-argv.test.js
//
// Review N1 (er-worker-forward-fix): the deploy script refuses every argument it does not know, and flags npm
// swallowed (`npm run deploy --forward-fix ...` without `--`), before it reads the vars file or runs wrangler.
// No test here ever passes --confirm (or --dry-run) to the script itself: every spawned run is plan-only or refused.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ACCEPTED_FLAGS, FORWARD_FIX_ENTRY, FORWARD_FIX_MESSAGE, NPM_SWALLOWED_ENV, argvProblem, redacted, wranglerArgs } from '../scripts/deploy.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'scripts', 'deploy.mjs');
const exampleVars = path.join(root, 'deploy-vars.example.json');
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^npm_config_/i.test(name)));

/** Runs the real script; refuses to be called with --confirm or --dry-run so no test can deploy or compile. */
function run(argv, extraEnv = {}) {
  assert.ok(!argv.includes('--confirm') && !argv.includes('--dry-run'), 'tests never pass --confirm or --dry-run');
  const result = spawnSync(process.execPath, [script, ...argv], { cwd: root, env: { ...cleanEnv, ...extraEnv }, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test('argvProblem: only --vars <file>, --dry-run, --confirm and --forward-fix are accepted', () => {
  assert.deepEqual(ACCEPTED_FLAGS, ['--vars <file>', '--dry-run', '--confirm', '--forward-fix']);
  for (const argv of [[], ['--forward-fix'], ['--dry-run'], ['--confirm'], ['--forward-fix', '--dry-run'], ['--forward-fix', '--confirm'],
    ['--vars', 'v.json'], ['--vars', 'v.json', '--forward-fix', '--confirm'], ['--forward-fix', '--vars', 'v.json', '--dry-run']]) {
    assert.equal(argvProblem(argv, {}), null, JSON.stringify(argv));
  }
  for (const argv of [['--forwardfix', '--confirm'], ['--forward-fix=1', '--confirm'], ['--forward_fix'], ['--Forward-Fix'], ['-f'],
    ['forward-fix'], ['--confirm', '--yes'], ['--vars=v.json'], ['--keep-vars'], ['--forward-fix', 'extra']]) {
    const problem = argvProblem(argv, {});
    assert.match(problem, /^Refusing to deploy: unknown argument /, JSON.stringify(argv));
    assert.ok(problem.includes('Accepted: --vars <file>, --dry-run, --confirm, --forward-fix.'));
  }
  assert.equal(argvProblem(['--vars'], {}), 'Refusing to deploy: --vars needs a file path.');
  assert.equal(argvProblem(['--vars', '--confirm'], {}), 'Refusing to deploy: --vars needs a file path.');
});

test('argvProblem: flags npm swallowed (no `--`) are refused with the `npm run deploy -- <flags>` hint', () => {
  assert.deepEqual(NPM_SWALLOWED_ENV, ['npm_config_vars', 'npm_config_dry_run', 'npm_config_forward_fix', 'npm_config_confirm']);
  // What npm 11 actually sets for `npm run deploy --forward-fix --confirm` (checked by hand: argv arrives empty).
  assert.equal(argvProblem([], { npm_config_forward_fix: 'true', npm_config_confirm: 'true' }),
    'Refusing to deploy: npm consumed --forward-fix --confirm (no `--` before the flags). Use `npm run deploy -- --forward-fix --confirm`.');
  assert.match(argvProblem([], { npm_config_confirm: 'true' }), /npm consumed --confirm /);
  assert.match(argvProblem(['foo.json'], { npm_config_vars: 'true' }), /npm consumed --vars /);
  // Swallowed flags win even when the remaining argv would be accepted.
  assert.match(argvProblem(['--forward-fix'], { npm_config_confirm: 'true' }), /npm consumed --confirm /);
  // Unset, empty or explicitly false values are not a swallowed flag.
  assert.equal(argvProblem([], { npm_config_dry_run: 'false', npm_config_confirm: '' }), null);
});

test('script: an unknown flag exits 2 before the vars file is read and prints no plan', () => {
  const missing = path.join(root, 'does-not-exist.json');
  for (const argv of [['--forwardfix'], ['--forward-fix=1'], ['--vars', missing, '--forwardfix']]) {
    const result = run(argv);
    assert.equal(result.status, 2, JSON.stringify(argv));
    assert.equal(result.stdout, '', 'no plan printed');
    assert.match(result.stderr, /unknown argument .*Accepted: --vars <file>, --dry-run, --confirm, --forward-fix\./);
    assert.ok(!result.stderr.includes('cannot read the vars file'), 'refused before the vars file');
  }
});

test('script: npm-swallowed flags exit 2 with the hint and print no plan', () => {
  const result = run(['--vars', exampleVars], { npm_config_forward_fix: 'true', npm_config_confirm: 'true' });
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Use `npm run deploy -- --forward-fix --confirm`/);
});

test('script: accepted plan-only runs print exactly the reviewed plans', () => {
  const vars = JSON.parse(readFileSync(exampleVars, 'utf8'));
  const full = run(['--vars', exampleVars]);
  assert.equal(full.status, 0, full.stderr);
  assert.equal(full.stdout.replace(/\r\n/g, '\n'), [`wrangler ${redacted(wranglerArgs(vars)).join(' ')}`, 'Variant: full Worker.',
    'Plan only. Add --dry-run to compile, or --confirm to deploy.', ''].join('\n'));
  assert.ok(full.stdout.startsWith('wrangler deploy --var ACCESS_TEAM_DOMAIN:<redacted> '));
  const forwardFix = run(['--vars', exampleVars, '--forward-fix']);
  assert.equal(forwardFix.status, 0, forwardFix.stderr);
  assert.equal(forwardFix.stdout.replace(/\r\n/g, '\n'), [`wrangler ${redacted(wranglerArgs(vars, { forwardFix: true })).join(' ')}`,
    'Variant: FORWARD-FIX Worker (review tools hidden; runbook 9.1).', 'Plan only. Add --dry-run to compile, or --confirm to deploy.', ''].join('\n'));
  assert.ok(forwardFix.stdout.startsWith(`wrangler deploy ${FORWARD_FIX_ENTRY} --var `));
  assert.ok(forwardFix.stdout.includes(`--message ${FORWARD_FIX_MESSAGE}`));
  // An explicit npm_config_dry_run=false (e.g. from an .npmrc) does not block an accepted command.
  assert.equal(run(['--vars', exampleVars, '--forward-fix'], { npm_config_dry_run: 'false' }).stdout, forwardFix.stdout);
});
