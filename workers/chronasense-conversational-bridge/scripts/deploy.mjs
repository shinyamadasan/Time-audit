// workers/chronasense-conversational-bridge/scripts/deploy.mjs
//
// The ONE reviewed way to deploy this Worker (TASK-012 deployment safety; CHANGELOG TASK-011 rollout incident).
// A plain `wrangler deploy` deletes every plaintext var not declared in wrangler.jsonc, and `--keep-vars` alone did
// not preserve the externally managed ones during the TASK-011 rollout: /authorize broke. This wrapper makes the
// six environment-specific plaintext bindings an explicit, validated input of EVERY deploy:
//
//   - they come from an untracked local JSON file (default `.deploy-vars.json`, gitignored; never committed, never
//     printed) holding exactly REQUIRED_PLAINTEXT_BINDINGS plus CHRONASENSE_SECOND_SUBJECT, each shape-checked like the
//     Worker itself checks it. TASK-099: a file without the second subject is refused, because that deploy would
//     succeed and silently remove the second user's access;
//   - the secret (CHRONASENSE_WORKER_HMAC_KEY_HEX) must NOT be in that file: it stays a Cloudflare secret, and
//     `wrangler deploy` keeps secrets;
//   - each value is passed as `--var NAME:value`, so the new version always carries all six (no reliance on
//     `--keep-vars`, no production value in source);
//   - without `--confirm` it is a dry run that prints the plan with every value redacted and runs nothing.
//
// Usage (from this directory), where <variant> is exactly one of:
//   --learning-only   16 tools: learning on, Execution Review off (src/learning-only.js). The current release choice.
//   --forward-fix     11 tools: learning and Execution Review both off (src/forward-fix.js). The rollback after a reconnect.
//   --full            21 tools: Execution Review ON (src/index.js, wrangler.jsonc `main`). Off by owner decision, DECISIONS #70.
//   node scripts/deploy.mjs [--vars <file>]                        # only check the vars file (names, no values)
//   node scripts/deploy.mjs [--vars <file>] <variant>              # validate + print the redacted plan
//   node scripts/deploy.mjs [--vars <file>] <variant> --dry-run    # also `wrangler deploy --dry-run` (compile only)
//   node scripts/deploy.mjs [--vars <file>] <variant> --confirm    # deploy (owner-authorized production action)
// There is no default variant (TASK-099): --confirm or --dry-run without one, both of them, two variants together and any other
// argument are refused (exit 2) before anything is read or run. Through npm, put `--` first:
// `npm run deploy -- --learning-only`; without it npm swallows the flags, and the script refuses that too.
// Every variant takes the same vars and the same gate, and chronasense:review.write stays accepted in all of them.
// After a real deploy, verify the bindings in the new version (dashboard or `wrangler versions view`) and /authorize.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REQUIRED_PLAINTEXT_BINDINGS = Object.freeze([
  'ACCESS_TEAM_DOMAIN', 'ACCESS_POLICY_AUD', 'CHRONASENSE_OWNER_SUBJECT', 'CHRONASENSE_ACTION_API_URL', 'CHRONASENSE_WORKER_HMAC_KEY_ID',
]);
/** TASK-029: plaintext bindings the Worker itself can run without. Passed when present in the vars file; when absent a
 *  deploy would remove them, which for CHRONASENSE_SECOND_SUBJECT means owner-only access (fail closed). TASK-099: so
 *  deployPlan refuses a vars file without it (secondSubjectProblem). */
export const OPTIONAL_PLAINTEXT_BINDINGS = Object.freeze(['CHRONASENSE_SECOND_SUBJECT']);
/** Kept as Cloudflare secrets; refused in the vars file so a secret can never become a plaintext var. */
export const SECRET_BINDINGS = Object.freeze(['CHRONASENSE_WORKER_HMAC_KEY_HEX']);

const httpsOrigin = value => { try { const url = new URL(value); return url.protocol === 'https:' && url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password && value === url.origin; } catch { return false; } };
const SHAPES = Object.freeze({
  ACCESS_TEAM_DOMAIN: httpsOrigin,
  ACCESS_POLICY_AUD: value => /^[A-Za-z0-9_-]{8,128}$/.test(value),
  CHRONASENSE_OWNER_SUBJECT: value => /^[\x21-\x2b\x2d-\x7e]{1,256}$/.test(value),
  CHRONASENSE_SECOND_SUBJECT: value => /^[\x21-\x2b\x2d-\x7e]{1,256}$/.test(value),
  CHRONASENSE_ACTION_API_URL: value => { try { const url = new URL(value); return url.protocol === 'https:' && url.pathname === '/v1/query' && !url.search && !url.hash && !url.username && !url.password; } catch { return false; } },
  CHRONASENSE_WORKER_HMAC_KEY_ID: value => /^[A-Za-z0-9_-]{1,64}$/.test(value),
});

/** @returns {string[]} every problem with the vars object (names only, never values); empty means deployable. */
export function bindingProblems(vars) {
  if (!vars || typeof vars !== 'object' || Array.isArray(vars)) return ['the vars file must be a JSON object'];
  const problems = [];
  for (const name of Object.keys(vars)) {
    if (SECRET_BINDINGS.includes(name)) problems.push(`${name} is a secret: keep it in Cloudflare secrets, not in the vars file`);
    else if (!REQUIRED_PLAINTEXT_BINDINGS.includes(name) && !OPTIONAL_PLAINTEXT_BINDINGS.includes(name)) problems.push(`unexpected binding ${name}`);
  }
  for (const name of REQUIRED_PLAINTEXT_BINDINGS) {
    if (!Object.hasOwn(vars, name)) problems.push(`missing required binding ${name}`);
    else if (typeof vars[name] !== 'string' || vars[name] !== vars[name].trim() || !SHAPES[name](vars[name])) problems.push(`invalid value for ${name}`);
  }
  for (const name of OPTIONAL_PLAINTEXT_BINDINGS) {
    if (Object.hasOwn(vars, name) && (typeof vars[name] !== 'string' || vars[name] !== vars[name].trim() || !SHAPES[name](vars[name]))) problems.push(`invalid value for ${name}`);
  }
  if (Object.hasOwn(vars, 'CHRONASENSE_SECOND_SUBJECT') && vars.CHRONASENSE_SECOND_SUBJECT === vars.CHRONASENSE_OWNER_SUBJECT) {
    problems.push('CHRONASENSE_SECOND_SUBJECT must differ from CHRONASENSE_OWNER_SUBJECT');
  }
  return problems;
}

/** Runbook sec. 9.1: the forward-fix entry point and the version message that names it in `wrangler versions list`. */
export const FORWARD_FIX_ENTRY = 'src/forward-fix.js';
export const FORWARD_FIX_MESSAGE = 'forward-fix: execution review tools hidden (runbook 9.1)';

/** TASK-099: the learning-only entry point and its version message. */
export const LEARNING_ONLY_ENTRY = 'src/learning-only.js';
export const LEARNING_ONLY_MESSAGE = 'learning-only: execution review tools hidden (DECISIONS 70)';

/** The exact wrangler argv: every required (and each present optional) binding passed explicitly; never --keep-vars.
 *  forwardFix / learningOnly only add that entry point (overriding wrangler.jsonc `main`) and its version message. */
export function wranglerArgs(vars, { dryRun = false, forwardFix = false, learningOnly = false } = {}) {
  if (forwardFix && learningOnly) throw new Error('Refusing to deploy: choose one Worker variant.');
  const problems = bindingProblems(vars);
  if (problems.length) throw new Error(`Refusing to deploy: ${problems.join('; ')}`);
  const names = [...REQUIRED_PLAINTEXT_BINDINGS, ...OPTIONAL_PLAINTEXT_BINDINGS.filter(name => Object.hasOwn(vars, name))];
  const [entry, message, outdir] = forwardFix ? [FORWARD_FIX_ENTRY, FORWARD_FIX_MESSAGE, '.wrangler-dist-forward-fix']
    : learningOnly ? [LEARNING_ONLY_ENTRY, LEARNING_ONLY_MESSAGE, '.wrangler-dist/learning-only'] : [null, null, '.wrangler-dist'];
  return ['deploy', ...(entry ? [entry] : []), ...names.flatMap(name => ['--var', `${name}:${vars[name]}`]),
    ...(message ? ['--message', message] : []),
    ...(dryRun ? ['--dry-run', '--outdir', outdir] : [])];
}

/** The plan as printed: names kept, every value redacted. */
export const redacted = args => args.map(arg => (/^[A-Z_]+:/.test(arg) ? `${arg.slice(0, arg.indexOf(':'))}:<redacted>` : arg));

/** Review N1: the only flags this script accepts. Anything else is refused BEFORE the vars file is read or wrangler
 *  runs, so a typo (`--forwardfix --confirm`, `--forward-fix=1 --confirm`) can never deploy the full Worker. */
export const ACCEPTED_FLAGS = Object.freeze(['--vars <file>', '--dry-run', '--confirm', '--learning-only', '--forward-fix', '--full']);
const BOOLEAN_FLAGS = Object.freeze(ACCEPTED_FLAGS.filter(flag => flag !== '--vars <file>'));
/** TASK-099: a deploy or compile names exactly one of these. There is no default. */
export const VARIANT_FLAGS = Object.freeze(['--learning-only', '--forward-fix', '--full']);
export const VARIANT_CHOICES = '--learning-only (16 tools, Execution Review off), --forward-fix (11 tools, learning and Execution Review off) or --full (21 tools, Execution Review ON)';
const VARIANT_LINES = Object.freeze({
  '--learning-only': 'Variant: LEARNING-ONLY Worker (16 tools: learning on, Execution Review off).',
  '--forward-fix': 'Variant: FORWARD-FIX Worker (review tools hidden; runbook 9.1).',
  '--full': 'Variant: full Worker (21 tools: Execution Review ON).',
});
const VERIFY_LINES = Object.freeze({
  '--learning-only': ' Also verify tools/list has the five learning tools and no execution_review_* or get_*review* tool.',
  '--forward-fix': ' Also verify tools/list has no execution_review_* or get_*review* tool.',
  '--full': '',
});
/** npm turns `npm run deploy --forward-fix --confirm` (no `--`) into npm_config_* env vars and drops the flags. */
export const NPM_SWALLOWED_ENV = Object.freeze(['npm_config_vars', 'npm_config_dry_run', 'npm_config_learning_only', 'npm_config_forward_fix', 'npm_config_full', 'npm_config_confirm']);

/** @returns {string|null} why the command line is refused, or null when every argument is accepted. */
export function argvProblem(argv, env = {}) {
  const swallowed = NPM_SWALLOWED_ENV.filter(name => env[name] !== undefined && env[name] !== '' && env[name] !== 'false');
  if (swallowed.length) {
    const flags = swallowed.map(name => `--${name.slice('npm_config_'.length).replaceAll('_', '-')}`).join(' ');
    return `Refusing to deploy: npm consumed ${flags} (no \`--\` before the flags). Use \`npm run deploy -- ${flags}\`.`;
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (BOOLEAN_FLAGS.includes(arg)) continue;
    if (arg === '--vars') {
      const file = argv[index + 1];
      if (file === undefined || file.startsWith('-')) return 'Refusing to deploy: --vars needs a file path.';
      index += 1;
      continue;
    }
    return `Refusing to deploy: unknown argument ${JSON.stringify(arg)}. Accepted: ${ACCEPTED_FLAGS.join(', ')}.`;
  }
  const variants = VARIANT_FLAGS.filter(flag => argv.includes(flag));
  if (variants.length > 1) return `Refusing to deploy: ${variants.join(' and ')} are different Workers. Choose one: ${VARIANT_CHOICES}.`;
  if (argv.includes('--confirm') && argv.includes('--dry-run')) return 'Refusing to deploy: --dry-run and --confirm contradict each other. Use one of them.';
  const action = ['--confirm', '--dry-run'].find(flag => argv.includes(flag));
  if (action && !variants.length) return `Refusing to deploy: ${action} needs a Worker variant. Choose one: ${VARIANT_CHOICES}.`;
  return null;
}

/** TASK-099: a deploy without the second subject, or with a `replace-with-…` placeholder in its place, succeeds and
 *  silently removes the second user's access. A mistyped subject cannot be seen here: only that user's own read shows it
 *  (docs/LEARNING_RELEASE_RUNBOOK.md sec. 5). */
export function secondSubjectProblem(vars) {
  const why = !Object.hasOwn(vars, 'CHRONASENSE_SECOND_SUBJECT') ? 'is missing from the vars file. Deploying without it'
    : /^replace-with-/i.test(vars.CHRONASENSE_SECOND_SUBJECT) ? 'is still a placeholder. Deploying it' : null;
  return why && `Refusing to deploy: CHRONASENSE_SECOND_SUBJECT ${why} would remove the second user's access. Put in the real value, then run the plan again.`;
}

/** Everything main() decides before it runs anything, for an argv argvProblem accepted: the wrangler argv and the lines
 *  to print, or why it is refused. The same checks for a plan, a --dry-run and a --confirm. */
export function deployPlan(argv, vars) {
  const variant = VARIANT_FLAGS.find(flag => argv.includes(flag)) ?? null;
  let args;
  try {
    args = wranglerArgs(vars, { dryRun: !argv.includes('--confirm') && argv.includes('--dry-run'),
      forwardFix: variant === '--forward-fix', learningOnly: variant === '--learning-only' });
  } catch (error) { return { refused: error.message }; }
  const refused = secondSubjectProblem(vars);
  if (refused) return { refused };
  // Without a variant there is no argv to show: the bare one would be the full Worker's.
  if (!variant) return { variant, args: null, lines: [`Vars file OK: ${redacted(args).slice(1).join(' ')}`, `No Worker variant chosen. Add ${VARIANT_CHOICES}.`] };
  return { variant, args, lines: [`wrangler ${redacted(args).join(' ')}`, VARIANT_LINES[variant]] };
}

export function main(argv, env = process.env) {
  const refused = argvProblem(argv, env);
  if (refused) { console.error(refused); return 2; }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const flag = name => argv.includes(name);
  const varsAt = argv.includes('--vars') ? argv[argv.indexOf('--vars') + 1] : path.join(here, '..', '.deploy-vars.json');
  let vars;
  try { vars = JSON.parse(readFileSync(varsAt, 'utf8')); }
  catch { console.error(`Refusing to deploy: cannot read the vars file (${path.basename(varsAt)}). See README "Deployment".`); return 2; }
  const { refused: planRefused, variant, args, lines } = deployPlan(argv, vars);
  if (planRefused) { console.error(planRefused); return 2; }
  for (const line of lines) console.log(line);
  if (!args) return 0;
  if (!flag('--confirm') && !flag('--dry-run')) { console.log('Plan only. Add --dry-run to compile, or --confirm to deploy.'); return 0; }
  // Wrangler's own entry point under this Node, never through a shell: a value is one argv element, never re-parsed.
  const wrangler = path.join(here, '..', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const result = spawnSync(process.execPath, [wrangler, ...args], { cwd: path.join(here, '..'), stdio: 'inherit' });
  if (result.status === 0 && flag('--confirm')) console.log(`Deployed. Now verify all ${args.filter(arg => arg === '--var').length} plaintext bindings on the new version and that /authorize renders.`
    + VERIFY_LINES[variant]);
  return result.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
