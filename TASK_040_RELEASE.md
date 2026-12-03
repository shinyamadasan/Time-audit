# TASK-040 Release Package — Claude connector offered plan write on connect

Prepared 2026-12-03 (owner-direct, interactive). **Red-zone (auth).** Deployment requires the owner's explicit approval
and is run by the owner. Nothing in this package deploys, migrates, revokes or writes production data.
Revision 3 addresses both independent reviews (REVIEW.md, "TASK-040 release review").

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
  revokes the oldest *live* grants in the same subject + client + redirect + resource bucket beyond 4 (so ≤ 5 live
  once the new code is redeemed); best-effort, never blocks approval. A Claude connect can never touch a ChatGPT grant
  (different client) or another subject's grants. Same-bucket eviction happens only if that bucket already holds ≥ 4
  live grants (an owner decision before Alyssa reconnects, section 5).
- **Second-user authorization** (unchanged, TASK-029): the verified Access `sub` becomes the grant's `userId` and
  `props.ownerSubject`; every call re-checks both and the allowlist and signs only that subject and only the one scope.
- **Pre-existing, not introduced here (follow-up, not blocking):** the consent page shows the subject verified at GET
  and the approval POST grants the subject verified at POST without comparing them. A token still only acts as its
  own subject. Recorded in REVIEW.md as a proposal; not changed in this release (no scope expansion).

## 3. Deployment procedure (owner runs every step; stage → verify → promote)

Helper: `D:/ChronaSenseQualificationEvidence/20261203-task040/release-040.mjs`, revision 3,
sha256 `5c357fd892578f030026b93dc07f7979a7e4e56a0a5f034800be3dda4df71e2a` (verify before use). It never writes a vars file and never prints child output: wrangler
stdout is parsed for JSON or the one version-id line, failures print a fixed message and exit status. Wrangler
session output is disabled; its debug log goes to a temporary directory that is always deleted.
Run from the worker directory of a checkout at the merged release commit, after `npm ci`:
`cd <repo>/workers/chronasense-conversational-bridge` and `H="node D:/ChronaSenseQualificationEvidence/20261203-task040/release-040.mjs ."`.

- **G0a preflight:** `$H preflight` → PASS, fingerprint `b2eda994b4d8f524`. `$H live old` → PASS.
- **G0b live module (mandatory):** with a read-only `CLOUDFLARE_API_TOKEN` in that shell:
  `$H module 66a8c6897624990fbad30b85569626da1fe386d9102b3a0b5f60c2d57a2c7eca` → PASS (same active version before and
  after the fetch, exactly one `index.js` part, hash equal to the `7e019e7` bundle). FAIL → STOP; send Claude the saved
  `live-module-*.js` for a diff review.
- **G1 merge:** owner merges the approved `task-040-release` branch (tests + docs; Worker source already on `main`).
- **G2 stage (no traffic):** `$H stage b2eda994b4d8f524 180f046bf46aeb0613f1caee39004cb663115903bae71c264c0a70afd22c1d2d`.
  Refuses unless live is f7f96ac1 at 100% and its six plaintext values are present and unchanged; uploads a **new
  version at 0% traffic** with exactly those six `--var`s (`wrangler versions upload`), then verifies before anything
  moves: the uploaded bundle (written by Wrangler to `--outdir`) is the reviewed bundle, the staged version has the
  exact 8-binding set, identical values and the HMAC secret, and live is still f7f96ac1. Version id saved to
  `staged-version.txt`. On any FAIL: do not promote; the staged version serves no traffic.
- **G3 promote:** `$H promote <stagedId> b2eda994b4d8f524` → re-checks live is still f7f96ac1 and the staged bindings,
  then `wrangler versions deploy <stagedId>@100%`, and confirms it is active. The version id is known before
  activation, so G4 never depends on Wrangler printing it.
- **G4 post-check:** `$H postcheck b2eda994b4d8f524 <stagedId>` and `$H live new` → PASS. With the token:
  `$H module 180f046bf46aeb0613f1caee39004cb663115903bae71c264c0a70afd22c1d2d` → PASS. Any FAIL → rollback now.

**Rollback** (moves 100% back to f7f96ac1, whose code and bindings are its own versioned copy; KV untouched):
`$H rollback b2eda994b4d8f524` (refuses unless f7f96ac1 still has the six identical values), then
`$H postcheck b2eda994b4d8f524 f7f96ac1-c237-4bda-ba1f-b31ea42636ea` and `$H live old` → PASS. Fallback if the helper
is unavailable: `npx wrangler versions deploy f7f96ac1-c237-4bda-ba1f-b31ea42636ea@100% --yes`.
Grants created with plan write while the release was live keep plan write after rollback (stored scope; the old
code honours it, as for ChatGPT today). Rollback cannot undo a calendar activation or any plan write.
Concurrency: only the owner deploys this Worker; every mutating step re-checks the active version immediately before
acting and STOPs on any change.

## 4. Compatibility (owner's ChatGPT)

No reconnection: token validation, refresh, grant storage, tool schemas and tool behaviour are unchanged; ChatGPT's
grant already holds read + plan.write (+ brain-dump.write, offline_access). Proven by
`test/task-040-release.test.js` (grants issued under the old config keep reading, writing and refreshing under the
new one). If ChatGPT shows a stale tool list, refresh the connector, do not reconnect.

## 5. Alyssa: reconnect and calendar activation (code-verified)

**Reconnect (explicit owner decision required before this step).** Proven safe for everyone else: a Claude
connect can never revoke or evict the owner's grants or Alyssa's ChatGPT grants (different subject or client;
`test/task-040-release.test.js`, `test/grant-coexistence.test.js`). Two effects on **her own Claude grants** remain:
(a) Claude may revoke its previous ChronaSense grant when she disconnects (client-side behaviour, not verifiable here);
(b) after her new grant is created, the Worker revokes her oldest *live* Claude grants for the same client, redirect
and resource beyond the newest 4: with a stable listing, 5 existing exchanged grants cause one eviction, 4 cause none
(best-effort; concurrent or pending approvals can briefly exceed it). Both touch only the read-only Claude connection
being replaced. No production grant records are read to check this. The owner decides whether that is acceptable
under "do not revoke existing grants"; if not, do not reconnect, and Claude stays read-only.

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
- [ ] The owner approved the reconnect (section 5). She reconnects; the consent page shows **her** account and names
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
