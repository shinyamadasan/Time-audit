# TASK-040 Release Package — Claude connector offered plan write on connect

Prepared 2026-12-03 (owner-direct, interactive). **Red-zone (auth).** Deployment requires the owner's explicit approval
and is run by the owner. Nothing in this package deploys, migrates, revokes or writes production data.
Revision 2 addresses the independent review (REVIEW.md, "TASK-040 release review").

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
  live grants — checked by gate R0 before Alyssa reconnects.
- **Second-user authorization** (unchanged, TASK-029): the verified Access `sub` becomes the grant's `userId` and
  `props.ownerSubject`; every call re-checks both and the allowlist and signs only that subject and only the one scope.
- **Pre-existing, not introduced here (follow-up, not blocking):** the consent page shows the subject verified at GET
  and the approval POST grants the subject verified at POST without comparing them. A token still only acts as its
  own subject. Recorded in REVIEW.md as a proposal; not changed in this release (no scope expansion).

## 3. Deployment procedure (owner runs every step)

Helper: `D:/ChronaSenseQualificationEvidence/20261203-task040/release-040.mjs`,
sha256 `52b8f4d340e0be333d4eea8517e456bdfffa58a9debf26bdc702b44c993f3312` (verify before use). It never writes a
vars file; it reads the six values from the live version in memory, prints only names/booleans/hashes and one
combined fingerprint, redacts all child output, disables Wrangler session output and deletes Wrangler's debug log.
`W` = `workers/chronasense-conversational-bridge` of a checkout at the merged release commit, after `npm ci`.
`H` = `node D:/ChronaSenseQualificationEvidence/20261203-task040/release-040.mjs $W`.

- **G0a preflight:** `$H preflight` → PASS, fingerprint `b2eda994b4d8f524`. `$H live old` → PASS.
- **G0b live module (mandatory):** in a shell with a read-only `CLOUDFLARE_API_TOKEN`:
  `$H module 66a8c6897624990fbad30b85569626da1fe386d9102b3a0b5f60c2d57a2c7eca` → PASS. FAIL → STOP.
- **G1 merge:** owner merges the approved `task-040-release` branch (tests + docs; Worker source already on `main`).
- **G2 gate dry run:** `$H deploy b2eda994b4d8f524 180f046bf46aeb0613f1caee39004cb663115903bae71c264c0a70afd22c1d2d`
  → refuses unless live is f7f96ac1, all six plaintext bindings are present and unchanged, the wrangler arguments carry
  exactly those six `--var`s, and the bundle built with those exact arguments hashes to the reviewed bundle.
- **G3 deploy:** the same command with `--confirm`. It prints `DEPLOYED version <id>` and saves it to
  `deployed-version.txt`. Nothing else is uploaded; secrets and KV are untouched.
- **G4 post-check:** `$H postcheck b2eda994b4d8f524 <id>` → exact version at 100%, exact binding set, all six values
  identical, HMAC secret and KV present. `$H live new` → challenge and protected-resource scopes = read + plan.write.
  `$H module 180f046bf46aeb0613f1caee39004cb663115903bae71c264c0a70afd22c1d2d` → PASS. Any FAIL → rollback now.

**Rollback** (restores f7f96ac1's code and its own versioned bindings at 100%; KV untouched):
`npx wrangler rollback f7f96ac1-c237-4bda-ba1f-b31ea42636ea --name chronasense-conversational-bridge --message "rollback TASK-040"`
from `$W`, then `$H postcheck b2eda994b4d8f524 f7f96ac1-c237-4bda-ba1f-b31ea42636ea` and `$H live old` → PASS.
If Wrangler prompts about changed secrets, answer no and STOP (secrets are not changed by this release).
Grants created with plan write while the release was live keep plan write after rollback (stored scope; the old
code honours it, as for ChatGPT today). Rollback cannot undo a calendar activation or any plan write (not part of
the Worker).

## 4. Compatibility (owner's ChatGPT)

No reconnection: token validation, refresh, grant storage, tool schemas and tool behaviour are unchanged; ChatGPT's
grant already holds read + plan.write (+ brain-dump.write, offline_access). Proven by
`test/task-040-release.test.js` (grants issued under the old config keep reading, writing and refreshing under the
new one). If ChatGPT shows a stale tool list, refresh the connector, do not reconnect.

## 5. Alyssa: reconnect and calendar activation (code-verified)

**Reconnect (owner decision required, gate R0).** Claude may revoke its own previous ChronaSense grant when she
disconnects; that is the read-only Claude grant being replaced and nothing else. Before she reconnects, run
`$H grants` (counts only): her ChatGPT grants must be in a different client bucket, and her Claude bucket must hold
fewer than 4 live grants, so pruning evicts nothing. The owner confirms that revoking her old Claude grant is
acceptable (it is "her existing grant", which the stop condition otherwise protects).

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
- **Household sharing:** the partner sees only her published `/shared` projection, rebuilt from her authoritative
  current plan on each successful publish (`storage.js:1935`): the priorities card and, if she opted in, her task
  list. It follows the calendar plan automatically and is empty until she moves or adds tasks. Pairing and
  permissions are unchanged.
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
- [ ] R0 passed and the owner approved the reconnect. She reconnects; the consent page shows **her** account and names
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

Production (read-only): G4 PASS; `$H grants` shows no grants under any other subject and no bucket above 5 live.
