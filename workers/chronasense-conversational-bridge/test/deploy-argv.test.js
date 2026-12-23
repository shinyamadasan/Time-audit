// workers/chronasense-conversational-bridge/test/deploy-argv.test.js
//
// Review N1 (er-worker-forward-fix): the deploy script refuses every argument it does not know, and flags npm
// swallowed (`npm run deploy --forward-fix ...` without `--`), before it reads the vars file or runs wrangler.
// TASK-099: a deploy or compile names exactly one Worker variant, and no variant deploys without the second subject.
// No test here ever passes --confirm (or --dry-run) to the script itself: every spawned run is plan-only or refused.
// What --confirm would do is checked on argvProblem and deployPlan, which run nothing.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ACCEPTED_FLAGS, FORWARD_FIX_ENTRY, FORWARD_FIX_MESSAGE, LEARNING_ONLY_ENTRY, LEARNING_ONLY_MESSAGE, NPM_SWALLOWED_ENV, REQUIRED_PLAINTEXT_BINDINGS,
  VARIANT_CHOICES, VARIANT_FLAGS, argvProblem, deployPlan, redacted, wranglerArgs } from '../scripts/deploy.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'scripts', 'deploy.mjs');
const exampleVars = path.join(root, 'deploy-vars.example.json');
/** The placeholder example plus a fake second subject: the example leaves it out on purpose (README), a deploy may not. */
const sixVars = { ...JSON.parse(readFileSync(exampleVars, 'utf8')), CHRONASENSE_SECOND_SUBJECT: 'fake-second-sub' };
const tempDir = mkdtempSync(path.join(tmpdir(), 'deploy-argv-'));
const sixVarsFile = path.join(tempDir, 'six.json');
writeFileSync(sixVarsFile, JSON.stringify(sixVars));
test.after(() => rmSync(tempDir, { recursive: true, force: true }));
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^npm_config_/i.test(name)));

/** Runs the real script; refuses to be called with --confirm or --dry-run so no test can deploy or compile. */
function run(argv, extraEnv = {}) {
  assert.ok(!argv.includes('--confirm') && !argv.includes('--dry-run'), 'tests never pass --confirm or --dry-run');
  const result = spawnSync(process.execPath, [script, ...argv], { cwd: root, env: { ...cleanEnv, ...extraEnv }, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test('argvProblem: only --vars <file>, --dry-run, --confirm and the three variant flags are accepted', () => {
  assert.deepEqual(ACCEPTED_FLAGS, ['--vars <file>', '--dry-run', '--confirm', '--learning-only', '--forward-fix', '--full']);
  for (const argv of [[], ['--forward-fix'], ['--full', '--dry-run'], ['--full', '--confirm'], ['--forward-fix', '--dry-run'], ['--forward-fix', '--confirm'],
    ['--vars', 'v.json'], ['--vars', 'v.json', '--forward-fix', '--confirm'], ['--forward-fix', '--vars', 'v.json', '--dry-run'],
    ['--learning-only'], ['--learning-only', '--dry-run'], ['--vars', 'v.json', '--learning-only', '--confirm'], ['--full']]) {
    assert.equal(argvProblem(argv, {}), null, JSON.stringify(argv));
  }
  for (const argv of [['--forwardfix', '--confirm'], ['--forward-fix=1', '--confirm'], ['--forward_fix'], ['--Forward-Fix'], ['-f'],
    ['forward-fix'], ['--confirm', '--yes'], ['--vars=v.json'], ['--keep-vars'], ['--forward-fix', 'extra'],
    ['--learningonly', '--confirm'], ['--learning-only=1', '--confirm'], ['--learning_only'], ['--Learning-Only'], ['learning-only'], ['--learning', '--confirm'], ['--ful', '--confirm'],
    ['--full=1'], ['full'], ['--full', '--confrim']]) {
    const problem = argvProblem(argv, {});
    assert.match(problem, /^Refusing to deploy: unknown argument /, JSON.stringify(argv));
    assert.ok(problem.includes('Accepted: --vars <file>, --dry-run, --confirm, --learning-only, --forward-fix, --full.'));
  }
  assert.equal(argvProblem(['--vars'], {}), 'Refusing to deploy: --vars needs a file path.');
  assert.equal(argvProblem(['--vars', '--confirm'], {}), 'Refusing to deploy: --vars needs a file path.');
});

test('TASK-099: --confirm and --dry-run need a variant, and the message names the three choices', () => {
  assert.deepEqual(VARIANT_FLAGS, ['--learning-only', '--forward-fix', '--full']);
  for (const flag of VARIANT_FLAGS) assert.ok(VARIANT_CHOICES.includes(flag), flag);
  for (const [argv, action] of [[['--confirm'], '--confirm'], [['--dry-run'], '--dry-run'], [['--vars', 'v.json', '--confirm'], '--confirm']]) {
    assert.equal(argvProblem(argv, {}), `Refusing to deploy: ${action} needs a Worker variant. Choose one: ${VARIANT_CHOICES}.`, JSON.stringify(argv));
  }
});

test('TASK-099: --dry-run together with --confirm is refused, in any order, with or without a variant', () => {
  for (const variant of [[], ...VARIANT_FLAGS.map(flag => [flag])]) for (const actions of [['--dry-run', '--confirm'], ['--confirm', '--dry-run']]) {
    for (const argv of [[...variant, ...actions], [...actions, ...variant], [actions[0], ...variant, '--vars', 'v.json', actions[1]]]) {
      assert.equal(argvProblem(argv, {}), 'Refusing to deploy: --dry-run and --confirm contradict each other. Use one of them.', JSON.stringify(argv));
    }
  }
});

test('TASK-099: a replace-with- placeholder as the second subject is refused for every variant and action, and not shown', () => {
  for (const value of ['replace-with-second-sub', 'replace-with-', 'REPLACE-WITH-verified-access-sub']) {
    for (const flag of VARIANT_FLAGS) for (const action of [[], ['--dry-run'], ['--confirm']]) {
      const plan = deployPlan([flag, ...action], { ...sixVars, CHRONASENSE_SECOND_SUBJECT: value });
      assert.deepEqual(Object.keys(plan), ['refused'], `${flag} ${action} ${value}`);
      assert.match(plan.refused, /^Refusing to deploy: CHRONASENSE_SECOND_SUBJECT is still a placeholder\. .*second user's access/);
      assert.ok(!plan.refused.includes(value));
    }
  }
  assert.ok(deployPlan(['--learning-only'], { ...sixVars, CHRONASENSE_SECOND_SUBJECT: 'sub-replace-with-x' }).args, 'only a leading placeholder');
});

test('TASK-099: two variants together are refused, in any order and with any action', () => {
  for (const [first, second] of [['--learning-only', '--forward-fix'], ['--learning-only', '--full'], ['--forward-fix', '--full']]) {
    for (const argv of [[first, second], [second, first], [first, second, '--confirm'], ['--dry-run', second, '--vars', 'v.json', first]]) {
      assert.equal(argvProblem(argv, {}), `Refusing to deploy: ${first} and ${second} are different Workers. Choose one: ${VARIANT_CHOICES}.`, JSON.stringify(argv));
    }
  }
  assert.match(argvProblem([...VARIANT_FLAGS, '--confirm'], {}), /are different Workers/);
  assert.throws(() => wranglerArgs(sixVars, { forwardFix: true, learningOnly: true }), /Refusing to deploy: choose one Worker variant/);
});

test('TASK-099: each variant flag selects its own entry point, for a plan, a compile and a deploy', () => {
  const varArgs = [...REQUIRED_PLAINTEXT_BINDINGS, 'CHRONASENSE_SECOND_SUBJECT'].flatMap(name => ['--var', `${name}:${sixVars[name]}`]);
  assert.equal(varArgs.length, 12);
  const variants = [['--learning-only', [LEARNING_ONLY_ENTRY], ['--message', LEARNING_ONLY_MESSAGE], '.wrangler-dist/learning-only'],
    ['--forward-fix', [FORWARD_FIX_ENTRY], ['--message', FORWARD_FIX_MESSAGE], '.wrangler-dist-forward-fix'], ['--full', [], [], '.wrangler-dist']];
  assert.equal(LEARNING_ONLY_ENTRY, 'src/learning-only.js');
  for (const [flag, entry, message, outdir] of variants) {
    const deploy = ['deploy', ...entry, ...varArgs, ...message];
    assert.deepEqual(deployPlan([flag], sixVars).args, deploy, flag);
    assert.deepEqual(deployPlan([flag, '--confirm'], sixVars).args, deploy, flag);
    assert.deepEqual(deployPlan(['--dry-run', flag], sixVars).args, [...deploy, '--dry-run', '--outdir', outdir], flag);
  }
  assert.equal(deployPlan([], sixVars).args, null, 'no variant, nothing to run');
});

test('TASK-099: every variant is refused without CHRONASENSE_SECOND_SUBJECT, whatever the action, and no value is shown', () => {
  const { CHRONASENSE_SECOND_SUBJECT: _second, ...fiveVars } = sixVars;
  for (const flag of VARIANT_FLAGS) for (const action of [[], ['--dry-run'], ['--confirm']]) {
    const plan = deployPlan([flag, ...action], fiveVars);
    assert.deepEqual(Object.keys(plan), ['refused'], `${flag} ${action}`);
    assert.match(plan.refused, /^Refusing to deploy: CHRONASENSE_SECOND_SUBJECT is missing from the vars file\. .*second user's access/);
    for (const value of Object.values(fiveVars)) assert.ok(!plan.refused.includes(value));
    assert.match(deployPlan([flag, ...action], { ...sixVars, CHRONASENSE_SECOND_SUBJECT: '' }).refused, /invalid value for CHRONASENSE_SECOND_SUBJECT/);
  }
  // The real script, on the tracked example (five placeholders).
  for (const argv of [[], ...VARIANT_FLAGS.map(flag => [flag])]) {
    const result = run(['--vars', exampleVars, ...argv]);
    assert.equal(result.status, 2, JSON.stringify(argv));
    assert.equal(result.stdout, '', 'no plan printed');
    assert.match(result.stderr, /CHRONASENSE_SECOND_SUBJECT is missing/);
    for (const value of Object.values(fiveVars)) assert.ok(!result.stderr.includes(value));
  }
});

test('argvProblem: flags npm swallowed (no `--`) are refused with the `npm run deploy -- <flags>` hint', () => {
  assert.deepEqual(NPM_SWALLOWED_ENV, ['npm_config_vars', 'npm_config_dry_run', 'npm_config_learning_only', 'npm_config_forward_fix', 'npm_config_full', 'npm_config_confirm']);
  // What npm 11 actually sets for `npm run deploy --forward-fix --confirm` (checked by hand: argv arrives empty).
  assert.equal(argvProblem([], { npm_config_forward_fix: 'true', npm_config_confirm: 'true' }),
    'Refusing to deploy: npm consumed --forward-fix --confirm (no `--` before the flags). Use `npm run deploy -- --forward-fix --confirm`.');
  assert.equal(argvProblem([], { npm_config_learning_only: 'true', npm_config_confirm: 'true' }),
    'Refusing to deploy: npm consumed --learning-only --confirm (no `--` before the flags). Use `npm run deploy -- --learning-only --confirm`.');
  assert.match(argvProblem(['--confirm'], { npm_config_full: 'true' }), /npm consumed --full /);
  assert.match(argvProblem([], { npm_config_confirm: 'true' }), /npm consumed --confirm /);
  assert.match(argvProblem(['foo.json'], { npm_config_vars: 'true' }), /npm consumed --vars /);
  // Swallowed flags win even when the remaining argv would be accepted.
  assert.match(argvProblem(['--forward-fix'], { npm_config_confirm: 'true' }), /npm consumed --confirm /);
  // Unset, empty or explicitly false values are not a swallowed flag.
  assert.equal(argvProblem([], { npm_config_dry_run: 'false', npm_config_confirm: '' }), null);
});

test('script: an unknown flag exits 2 before the vars file is read and prints no plan', () => {
  const missing = path.join(root, 'does-not-exist.json');
  for (const argv of [['--forwardfix'], ['--forward-fix=1'], ['--vars', missing, '--forwardfix'], ['--learningonly'], ['--vars', missing, '--ful']]) {
    const result = run(argv);
    assert.equal(result.status, 2, JSON.stringify(argv));
    assert.equal(result.stdout, '', 'no plan printed');
    assert.match(result.stderr, /unknown argument .*Accepted: --vars <file>, --dry-run, --confirm, --learning-only, --forward-fix, --full\./);
    assert.ok(!result.stderr.includes('cannot read the vars file'), 'refused before the vars file');
  }
  const both = run(['--vars', missing, '--learning-only', '--forward-fix']);
  assert.deepEqual([both.status, both.stdout], [2, '']);
  assert.match(both.stderr, /--learning-only and --forward-fix are different Workers/);
});

test('script: npm-swallowed flags exit 2 with the hint and print no plan', () => {
  const result = run(['--vars', exampleVars], { npm_config_forward_fix: 'true', npm_config_confirm: 'true' });
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Use `npm run deploy -- --forward-fix --confirm`/);
});

test('script: accepted plan-only runs print exactly the reviewed plans', () => {
  const vars = sixVars;
  const full = run(['--vars', sixVarsFile, '--full']);
  assert.equal(full.status, 0, full.stderr);
  assert.equal(full.stdout.replace(/\r\n/g, '\n'), [`wrangler ${redacted(wranglerArgs(vars)).join(' ')}`, 'Variant: full Worker (21 tools: Execution Review ON).',
    'Plan only. Add --dry-run to compile, or --confirm to deploy.', ''].join('\n'));
  assert.ok(full.stdout.startsWith('wrangler deploy --var ACCESS_TEAM_DOMAIN:<redacted> '));
  const forwardFix = run(['--vars', sixVarsFile, '--forward-fix']);
  assert.equal(forwardFix.status, 0, forwardFix.stderr);
  assert.equal(forwardFix.stdout.replace(/\r\n/g, '\n'), [`wrangler ${redacted(wranglerArgs(vars, { forwardFix: true })).join(' ')}`,
    'Variant: FORWARD-FIX Worker (review tools hidden; runbook 9.1).', 'Plan only. Add --dry-run to compile, or --confirm to deploy.', ''].join('\n'));
  assert.ok(forwardFix.stdout.startsWith(`wrangler deploy ${FORWARD_FIX_ENTRY} --var `));
  assert.ok(forwardFix.stdout.includes(`--message ${FORWARD_FIX_MESSAGE}`));
  // An explicit npm_config_dry_run=false (e.g. from an .npmrc) does not block an accepted command.
  assert.equal(run(['--vars', sixVarsFile, '--forward-fix'], { npm_config_dry_run: 'false' }).stdout, forwardFix.stdout);
  const learningOnly = run(['--vars', sixVarsFile, '--learning-only']);
  assert.equal(learningOnly.status, 0, learningOnly.stderr);
  assert.equal(learningOnly.stdout.replace(/\r\n/g, '\n'), [`wrangler ${redacted(wranglerArgs(vars, { learningOnly: true })).join(' ')}`,
    'Variant: LEARNING-ONLY Worker (16 tools: learning on, Execution Review off).', 'Plan only. Add --dry-run to compile, or --confirm to deploy.', ''].join('\n'));
  assert.ok(learningOnly.stdout.startsWith(`wrangler deploy ${LEARNING_ONLY_ENTRY} --var `));
  // No variant: the vars are checked and the six names listed, but no Worker is presented as the default.
  const none = run(['--vars', sixVarsFile]);
  assert.equal(none.status, 0, none.stderr);
  assert.equal(none.stdout.match(/--var [A-Z_]+:<redacted>/g).length, 6);
  assert.ok(none.stdout.includes(`No Worker variant chosen. Add ${VARIANT_CHOICES}.`));
  assert.doesNotMatch(none.stdout, /wrangler deploy|Variant:/);
  for (const { stdout } of [full, forwardFix, learningOnly, none]) for (const value of Object.values(vars)) assert.ok(!stdout.includes(value), 'value redacted');
});
