# TASK-040 Release Package — Claude connector offered plan write on connect

Prepared 2026-12-03 (owner-direct, interactive). **Red-zone (auth).** Deployment requires the owner's explicit approval
and is run by the owner. Nothing in this package deploys, migrates, revokes or writes production data.
Revision 9 addresses the eight independent reviews (REVIEW.md, "TASK-040 release review").

## 1. Exact difference: deployed Worker vs proposed release

| | Live (production) | Proposed release |
|---|---|---|
| Cloudflare version | `f7f96ac1-c237-4bda-ba1f-b31ea42636ea`, 100%, deployed 2026-10-30T10:02Z | new version |
| Worker source | `7e019e7` (inferred; byte check is **mandatory gate G0b**) | `main` (worker dir identical to `705064b`) |
| Bundle `index.js` sha256 | expected `66a8c6897624990fbad30b85569626da1fe386d9102b3a0b5f60c2d57a2c7eca` | `180f046bf46aeb0613f1caee39004cb663115903bae71c264c0a70afd22c1d2d` |
| `requiredScopes` | `[chronasense:read]` | `[chronasense:read, chronasense:plan.write]` |
| 401 challenge / protected-resource `scopes_supported` | `chronasense:read` | `chronasense:read chronasense:plan.write` |
| Authorization-server `scopes_supported` | all four | all four (unchanged) |
| Bindings | 8 incl. `CHRONASENSE_SECOND_SUBJECT` | same 8, same values (fingerprint `b2eda994b4d8f524`) |

- Source: `git diff 7e019e7 origin/main -- workers/chronasense-conversational-bridge/src` = one line
  (`src/index.js:18`); the worker lockfile is unchanged, so the same Wrangler/esbuild produce the bundles above, whose
  `diff` is exactly that line. No backend (`functions/src`, `shared`) change: the backend is not part of this release.
- Live = `7e019e7` is inferred (only deployment after `7e019e7` and before `705064b`; live challenge is pre-TASK-040;
  `offline_access` advertised ⇒ ≥ `a9e22af`). The module bytes need the owner's Cloudflare API token, so **G0b is a
  mandatory stop gate**: live module must equal the `7e019e7` bundle hash. On mismatch, STOP and send Claude the saved
  module for a diff review before anything else.
- The review also covers `acedf4e`, `7e019e7` and `705064b` in case G0b shows an older live source (section 2).

## 2. Review of bundled changes

- **`705064b` — required scopes.** In `@cloudflare/workers-oauth-provider` 1.2.1, `requiredScopes` feeds only the
  protected-resource metadata and the 401 challenge. API authentication loads the grant's stored scopes; code
  redemption and refresh can only downscope; token exchange is disabled. Existing grants are therefore unchanged:
  a read-only grant keeps reading and refreshing, and its writes still fail in the Worker's `requireContext`
  (`src/mcp.js:154`) with `insufficient_scope` before the backend. `/authorize` grants exactly the valid scopes a
  client requests (`src/index.js:231`): plan write is **offered**, never forced, and Brain Dump write is not in the
  default offer (a client could still request it explicitly, as today).
- **`acedf4e` / `7e019e7` — grant handling.** `revokeExistingGrants: false`. After a new grant is created, the Worker
  keeps the newest four exchanged grants in the same subject + client + redirect + resource bucket and revokes the rest
  (stable listing: 5 existing → 1 revoked, ≤ 4 → none); best-effort, never blocks approval. A Claude connect can never
  touch a ChatGPT grant (different client) or another subject's grants. Same-bucket eviction needs 5 or more existing
  exchanged grants in that bucket (reconnect is an owner exception, section 5).
- **Second-user authorization** (unchanged, TASK-029): the verified Access `sub` becomes the grant's `userId` and
  `props.ownerSubject`; every call re-checks both and the allowlist and signs only that subject and only the one scope.
- **Pre-existing, not introduced here (follow-up, not blocking):** the consent page shows the subject verified at GET
  and the approval POST grants the subject verified at POST without comparing them. A token still only acts as its
  own subject. Recorded in REVIEW.md as a proposal; not changed in this release (no scope expansion).

## 3. Deployment procedure (owner runs every step; stage → verify → promote)

Helper: `D:/ChronaSenseQualificationEvidence/20261203-task040/release-040.mjs`, revision 9,
sha256 `1a2201ed8102c45c78b130b759163f49a0140f7783d71b7a4fc7c22ae2ad2d71`. It never writes a vars file and never
prints Wrangler output (stdout is parsed for JSON or the version-id line; failures print a fixed message).
Every Wrangler call runs the installed, reviewed Wrangler 4.149.0 (refused otherwise) with an **allow-list
environment**: only the OS variables needed to find the user profile, Wrangler's stored login (`%APPDATA%\xdg.config`
plus Windows Credential Manager) and temp space, plus the pinned account `cfe71b38…`, forced log sanitization and a
temporary debug-log directory that is always deleted. No API origin, compliance region, OAuth endpoint, token,
account, CI or output override can reach Wrangler. Each call also passes the verified `wrangler.jsonc` (pinned by sha256
`c2fd08ff…` = the reviewed file, unchanged since `7e019e7`; also refused if it contains `account_id` or `env`), `--name chronasense-conversational-bridge` and an empty `--env-file`; the helper
refuses to run while `.env`, `.env.local` or `.dev.vars` exists in the worker directory (Wrangler would otherwise
auto-load them).
Staged versions get no production traffic. Two live, non-versioned facts make the upload itself safe, and G2 reads
both through the Cloudflare API (the same endpoints Wrangler 4.149.0 uses) immediately before uploading, refusing on
`true`, missing or unreadable: **Version URLs are disabled** (`subdomain.previews_enabled === false`; otherwise the
unverified upload would be reachable at once at its version URL with production bindings, whatever `preview_urls`
says locally), and **no `cf:service=` / `cf:environment=` script tag exists** (otherwise the upload would rewrite the
live tags, which a rollback does not restore). If either check fails, nothing is uploaded: stop and ask Claude; turning
Version URLs off is an owner decision made in the dashboard. G0b reports the same two facts in advance. Traffic moves (promote, rollback) are **traffic-only**: `versions deploy` runs with a derived copy of the reviewed
config without its `observability` block (pinned sha256 `590249e6…`). With no logpush, tail-consumer or observability
setting defined, Wrangler 4.149.0 skips its post-deploy PATCH of non-versioned settings, so the live Worker's
observability/logpush/tail settings are never changed by this procedure. G0a proves the derived config loads with a
`versions deploy f7f96ac1@100% --dry-run` (exits before any change).

Use the release worktree for G0 and G2–G4 (its worker directory is byte-identical to `main` after the G1 merge; the
helper verifies the uploaded bundle hash regardless). In PowerShell:

```powershell
Set-Location D:\ChronaSenseQualificationEvidence\20261203-task040\wt\workers\chronasense-conversational-bridge
(Get-FileHash D:\ChronaSenseQualificationEvidence\20261203-task040\release-040.mjs).Hash   # must equal the sha256 above
function Invoke-Release040 { node D:\ChronaSenseQualificationEvidence\20261203-task040\release-040.mjs . @args }
```

- **G0a preflight (read-only):** `Invoke-Release040 preflight` → PASS, fingerprint `b2eda994b4d8f524`. `Invoke-Release040 live old` → PASS.
- **G0b live module (mandatory evidence, read-only):** use a read-only token (Workers Scripts Read) for the pinned
  account only. The token is typed at a masked prompt, never on the command line, and cleared afterwards:

  ```powershell
  try {
    $env:CLOUDFLARE_API_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'Read-only Cloudflare token' -AsSecureString)).Password
    Invoke-Release040 module 66a8c6897624990fbad30b85569626da1fe386d9102b3a0b5f60c2d57a2c7eca
  } finally { Remove-Item Env:CLOUDFLARE_API_TOKEN -ErrorAction SilentlyContinue }
  ```

  → PASS. The helper fetches **by version id** (`GET …/workers/workers/chronasense-conversational-bridge/versions/f7f96ac1-…?include=modules`)
  and requires: the response's own `id` is f7f96ac1; exactly one module, `index.js`; its bytes hash to `66a8c689…`
  (the `7e019e7` bundle); and f7f96ac1 at 100% before and after. That proves both the live code and the rollback
  target's code. It also reports `versionUrlsDisabled` and `noServiceOrEnvironmentTags` (both must be true; G2
  re-checks them). The module proof is evidence for section 1, not a safety dependency: what gets deployed is proven
  in G2 independently. FAIL → STOP and send Claude the saved `live-module-*.js` for a diff review.
- **G1 merge:** owner merges the approved `task-040-release` branch (tests + docs; Worker source already on `main`).
- **G2 stage:** with the same masked-token pattern as G0b (the token is used only for the two read-only API reads;
  it is never passed to Wrangler):

  ```powershell
  try {
    $env:CLOUDFLARE_API_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'Read-only Cloudflare token' -AsSecureString)).Password
    Invoke-Release040 stage b2eda994b4d8f524 180f046bf46aeb0613f1caee39004cb663115903bae71c264c0a70afd22c1d2d
  } finally { Remove-Item Env:CLOUDFLARE_API_TOKEN -ErrorAction SilentlyContinue }
  ```

  First voids any earlier approval record. Refuses unless the newest *deployable* version in `wrangler versions list` is f7f96ac1 (so Wrangler's
  secret inheritance copies the live HMAC secret) and live is f7f96ac1 at 100% with its six plaintext values present
  and unchanged, and the two upload-safety reads above pass. Uploads a new version with exactly those six `--var`s (`wrangler versions upload`, no traffic), then
  requires: the bytes Wrangler built into `--outdir` and uploaded hash to the reviewed bundle; the staged version is
  exactly the next version number after f7f96ac1; the exact 8-binding set with identical values and the HMAC secret;
  runtime compatibility date `2026-10-09` and flags exactly `["global_fetch_strictly_public"]` (required for Claude's
  CIMD client registration; the same check runs on the live baseline in G0a and on every version the helper
  promotes, rolls back to or post-checks); live still f7f96ac1. Only if all pass does it atomically write `staged-approval.json` (version id, bundle hash,
  fingerprint). On FAIL nothing is approved and the staged version serves no traffic. **Do not re-run stage** after any
  FAIL or STOP once the upload began (the helper prints this on every such failure): live stays f7f96ac1 (nothing to roll back), but a new upload would no longer
  inherit the HMAC secret from f7f96ac1, so the helper refuses it. Stop and send Claude the report; a retry needs a
  re-reviewed procedure. The unapproved version stays idle in the version list.
- **G3 promote:** `Invoke-Release040 promote <stagedId> b2eda994b4d8f524` → requires the matching approval record, live still f7f96ac1
  and the staged bindings, then `wrangler versions deploy <stagedId>@100%` and confirms it is active. Any other outcome (Wrangler failure, failed readback, unexpected or split traffic)
  STOPs with **TRAFFIC STATE UNKNOWN** or the actual state, and prints the exact reconciliation commands with full
  arguments: postcheck the TASK-040 id (PASS → complete all of G4); else postcheck f7f96ac1 (PASS → live unchanged);
  else roll back and postcheck f7f96ac1; if the helper cannot complete, use the dashboard rollback below.
- **G4 post-check:** `Invoke-Release040 postcheck b2eda994b4d8f524 <stagedId>` and `Invoke-Release040 live new` → PASS. Then, within minutes, through
  the **existing** connections (no reconnect): the owner's ChatGPT `get_today` and Alyssa's current Claude `get_today`
  each return their own data. This is the authenticated end-to-end proof that the inherited HMAC secret matches the
  backend and that the second user's access is intact. Any FAIL → rollback now.

**Rollback** (moves 100% back to f7f96ac1, whose code and bindings are its own versioned copy; KV untouched):
`Invoke-Release040 rollback b2eda994b4d8f524` (refuses unless f7f96ac1 still has the six identical values), then
`Invoke-Release040 postcheck b2eda994b4d8f524 f7f96ac1-c237-4bda-ba1f-b31ea42636ea` and `Invoke-Release040 live old` → PASS. Fallback if the helper cannot
complete (no local environment involved): Cloudflare dashboard → Workers & Pages → `chronasense-conversational-bridge`
→ Deployments → roll back to version `f7f96ac1-c237-4bda-ba1f-b31ea42636ea`; then, once the helper works again,
`Invoke-Release040 postcheck b2eda994b4d8f524 f7f96ac1-c237-4bda-ba1f-b31ea42636ea` (or confirm in the dashboard that
f7f96ac1 serves 100%).
Grants created with plan write while the release was live keep plan write after rollback (stored scope; the old
code honours it, as for ChatGPT today). Rollback cannot undo a calendar activation or any plan write.
Concurrency: only the owner deploys this Worker, and the steps are run one at a time (never two helper commands or a
dashboard action in parallel). `stage` re-checks the live and latest-uploaded version before uploading and again
before approving; `promote` re-checks that f7f96ac1 is still active and the target's bindings immediately before
deploying, then reads back. A remaining read-then-act window exists between that check and Wrangler's deploy call;
it is closed by the serial-run rule, not by the helper. `rollback` deliberately proceeds from any state (its job is
to recover from uncertain ones), after verifying f7f96ac1's values.

**Accepted residuals (owner's own PC):** the six plaintext values are passed to the local Wrangler child as `--var`
arguments, as in the repository's approved `scripts/deploy.mjs` used for every earlier rollout, so they are visible
to process inspection on that PC while it runs. They are configuration identifiers (subjects, AUD, URL, key id), not
secrets; the HMAC secret never leaves Cloudflare. The staged version's module bytes are proven by the G2 outdir hash and the exact staged
version id (G0b's per-version fetch is used for the baseline only).

## 4. Compatibility (owner's ChatGPT)

No reconnection: token validation, refresh, grant storage, tool schemas and tool behaviour are unchanged; ChatGPT's
grant already holds read + plan.write (+ brain-dump.write, offline_access). Proven by
`test/task-040-release.test.js` (grants issued under the old config keep reading, writing and refreshing under the
new one). If ChatGPT shows a stale tool list, refresh the connector, do not reconnect.

## 5. Alyssa: reconnect and calendar activation (code-verified)

**Reconnect — BLOCKED until the owner grants a separate, explicit exception to "do not revoke existing grants".**
What a reconnect can revoke, completely:
(a) Claude may revoke its current ChronaSense grant for Alyssa when she disconnects (client-side; not verifiable here).
(b) After her new grant is created, the Worker keeps the newest four *exchanged* grants in her bucket (same subject,
    same Claude client id, same redirect URI, same resource) and revokes the rest. It does not look at scopes and does
    not know which connection is being replaced. With a stable listing, 5 existing exchanged grants in that bucket mean
    one revocation (the oldest), 4 or fewer mean none; concurrent approvals or a stale KV listing can shift this by
    the number in flight (`src/index.js:200`).
Out of reach: the owner's grants (different subject) and Alyssa's ChatGPT grants (different client id), proven by
`test/task-040-release.test.js` and `test/grant-coexistence.test.js`. No production grant records are read for this.
If the owner does not grant the exception, do not reconnect: Claude stays read-only for Alyssa.

**Activation** is her explicit press of Settings → "Plan day" → "Use calendar-day plans" → "Switch to calendar-day
plans". One immutable activation fact; one-way; all her devices. Nothing activates by reading, by the Worker, or by
an assistant.

- **Unfinished legacy tasks** (today's and any prepared for later dates) stay in their original plans, unchanged and
  read-only. Today's new calendar plan starts **empty**. On My Day they are under the collapsed **"Timeline,
  tracking, planning and other tools"** section ("Older plans" and "Unfinished"). Each task's menu offers **Move to
  today**, **Move & edit**, **Reschedule…**, **Done earlier…** or **Not doing this**. No lookback limit; a task is
  never moved twice; originals are not rewritten (`plan-authority-calendar.test.js:382, 544`).
- **Assistants after activation:** they cannot complete or move tasks still in old plans (refused as ended or not
  found). Once she moves a task into a calendar plan, Claude/ChatGPT can complete or edit it, but a recovered task can
  only be **rescheduled in the app** from Unfinished (assistant `plan_move` is refused, `plan-mutation-action.js:250`).
  Tasks the assistants create themselves can be moved normally.
- **History:** completed tasks and old plans remain as they were and readable; the planning streak carries across
  (`plan-authority-calendar.test.js:722`). Time entries are untouched.
- **Household sharing:** the partner sees only her published `/shared` projection (priorities card, opted-in task
  list, timeline/summary and tomorrow fields), rebuilt from her authoritative current plan on each successful
  publish (`storage.js:1935`). After activation and her next successful publish it shows the calendar plan, whose
  task list is empty until she moves or adds tasks. Pairing and permissions are unchanged.
- **Devices:** every device must run the current app first; an outdated one gets permission errors on plan writes.

### Alyssa's guide (plain language)

> **Switching ChronaSense to calendar-day plans**
> 1. First, open ChronaSense on **every** phone or computer you use and reload it (or update the app).
> 2. Switch before you plan your day: your new plan for today starts empty.
> 3. Go to **Settings → Plan day → Use calendar-day plans**, read the note, then tap **Switch to calendar-day plans**.
>    This can't be undone.
> 4. Nothing is deleted. Your finished tasks, old plans and streak stay as they were.
> 5. Your unfinished tasks don't move by themselves. On **My Day**, open **Timeline, tracking, planning and other
>    tools**, find **Unfinished**, and for each task you still want choose **Move to today** (or **Reschedule…** for
>    another day). Choose **Not doing this** for tasks you've dropped.
> 6. After that, Claude and ChatGPT can add tasks to your plan and mark them done. If you want a recovered task on a
>    different day, reschedule it in the app; the assistants can't move those ones.

## 6. Post-deployment acceptance checklist

Owner (ChatGPT, existing connection, no reconnect):
- [ ] `get_today` returns the owner's calendar plan; `get_brain_dump` owner captures only.
- [ ] One owner-approved `plan_create` of a disposable task; re-read shows it once. Optionally `plan_delete` it
      (leaves a tombstone, i.e. a hidden deleted record, by design).
- [ ] After ≥ 15 minutes another read succeeds without sign-in (refresh).

Alyssa (Claude):
- [ ] The owner granted the reconnect exception (section 5). She reconnects; the consent page shows **her** account and names
      `chronasense:read` and `chronasense:plan.write` (not Brain Dump write).
- [ ] Reads return **her** data only; no owner data.
- [ ] Do **not** run a live `plan_create` before activation: even a refused create stores an action receipt. The
      pre-activation refusal is covered by fixtures (`plan-read.js:146`, `plan-create-action.js`).
- [ ] With her consent, she activates (section 5). `get_today` now returns a `cal1:<today>` target.
- [ ] One `plan_create` she approves → appears once in her app; retrying the same action does not duplicate.
- [ ] Re-read the task, then `plan_set_completion` with its **current** target and revision; re-read again before any
      `plan_edit`/`plan_move`. `plan_delete` only if she wants it gone (tombstone).
- [ ] After ≥ 15 minutes a read still succeeds (refresh).
- [ ] Owner's ChatGPT still works and shows no Alyssa data; her ChatGPT (if any) works without reconnecting.

Production (read-only): G4 PASS.
