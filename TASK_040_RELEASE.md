# TASK-040 Release Package — Claude connector offered plan write on connect

Prepared 2026-12-03 (owner-direct, interactive). **Red-zone (auth).** Deployment requires the owner's explicit approval
and is run by the owner. Nothing in this package deploys, migrates, revokes or writes production data.

## 1. Exact difference: deployed Worker vs proposed release

| | Live (production) | Proposed release |
|---|---|---|
| Cloudflare version | `f7f96ac1-c237-4bda-ba1f-b31ea42636ea`, 100%, deployed 2026-10-30T10:02Z | new version built from `main` |
| Worker source | `7e019e7` (inferred, see below) | `origin/main` `2491b0a` (worker dir identical to `705064b`) |
| `requiredScopes` | `[chronasense:read]` | `[chronasense:read, chronasense:plan.write]` |
| 401 challenge / protected-resource `scopes_supported` | `chronasense:read` | `chronasense:read chronasense:plan.write` |
| Authorization-server `scopes_supported` | all four | all four (unchanged) |
| Bindings | 8 (6 plain_text incl. `CHRONASENSE_SECOND_SUBJECT`, HMAC secret, `OAUTH_KV`) | identical values (gate-enforced) |

Evidence:
- `git diff 7e019e7 origin/main -- workers/chronasense-conversational-bridge/src` = one line (`src/index.js:18`). No
  backend (`functions/src`, `shared`) change exists between them, so the backend is **not** part of this release.
- Local dry-run bundles (`wrangler deploy --dry-run`, same lockfile): `7e019e7` index.js sha256 `66a8c689…`, `main`
  `180f046b…`; `diff` of the two bundles = exactly that one line.
- Live = `7e019e7` is **inferred, not byte-proven**: f7f96ac1 is the only deployment after `7e019e7` (2026-10-29T23:09Z)
  and before `705064b` (2026-11-13); the live challenge is read-only (pre-TASK-040) and `offline_access` is advertised
  (≥ `a9e22af`). The deployed module cannot be fetched without the owner's Cloudflare API token. Gate G0 closes this.
- Because live could in principle be anywhere in `a9e22af..7e019e7`, the review covers all of `acedf4e`, `7e019e7`,
  `705064b` (section 2).

## 2. Review of bundled changes

- **`705064b` (TASK-040) — required scopes.** In `@cloudflare/workers-oauth-provider` 1.2.1, `requiredScopes` feeds
  only `withRequiredScopes` (protected-resource metadata) and `buildWwwAuthenticateHeader` (the challenge).
  `handleApiRequest` never compares a token's scope against it. Therefore existing grants are **not** invalidated:
  a read-only grant keeps reading and refreshing; its writes still fail in the Worker's own `requireContext`
  (`src/mcp.js:163`) with `insufficient_scope` before the backend. `/authorize` still requires only `chronasense:read`
  and grants exactly the requested scopes (`authorizedScopes`, `src/index.js:231`); Brain Dump write is not added.
- **`acedf4e` / `7e019e7` — grant handling.** `revokeExistingGrants: false`; a cap of 5 live grants per subject +
  client + redirect + resource, oldest revoked first, pruned only after `completeAuthorization` succeeds, pruning
  failure non-blocking. Because the key includes the client, a Claude (re)connect can never evict a ChatGPT grant
  and vice versa. A reconnect of the same client keeps older same-client grants until the cap (they expire with
  their 14-day refresh TTL); none are revoked by this release.
- **Second-user authorization** (unchanged code, TASK-029): `allowedSubjects` = owner + `CHRONASENSE_SECOND_SUBJECT`;
  every call re-checks `auth.userId === props.ownerSubject` and allowlisting, signs only that subject and only the
  one required scope. Owner and second user follow identical scope rules; no per-user scope difference exists.
- **Not in scope / unchanged:** Claude is not offered `chronasense:brain-dump.write` (TASK-040 constraint), so
  `brain_dump_add` stays ChatGPT-only. All five plan tools (`plan_create`, `plan_edit`, `plan_move`, `plan_delete`,
  `plan_set_completion`) need `read + plan.write` and become available to a reconnected Claude.

## 3. Safety gates (owner runs; helper prints names/booleans and one combined fingerprint, never values)

Helper: `D:/ChronaSenseQualificationEvidence/20261203-task040/release-040.mjs` (untracked). `W` = the worker dir of
an up-to-date `main` checkout after `npm ci`.

- **G0 preflight (read-only).** `node release-040.mjs $W preflight` → all true, record `combinedFingerprint`
  (2026-12-03 value: `b2eda994b4d8f524`). `node release-040.mjs $W live old` → PASS. Optional (closes the inference
  in §1): with `CLOUDFLARE_API_TOKEN`, compare the live module to the `7e019e7` dry-run bundle. Any drift → STOP.
- **G1 merge.** Owner merges the approved release branch (tests + docs only; Worker source already on `main`).
- **G2 vars file.** `node release-040.mjs $W write-vars` (refuses if live drifted or any binding is missing; writes
  all six plaintext values, including `CHRONASENSE_SECOND_SUBJECT`, from live f7f96ac1). Then
  `npm run deploy` → plan must list **6** `--var` entries (`…CHRONASENSE_SECOND_SUBJECT:<redacted>`). Then
  `npm run deploy -- --dry-run` → clean.
- **G3 deploy (owner).** `npm run deploy -- --confirm`. Do not paste wrangler output to any agent. Then delete
  `.deploy-vars.json` immediately.
- **G4 post-check.** `node release-040.mjs $W postcheck b2eda994b4d8f524 f7f96ac1-c237-4bda-ba1f-b31ea42636ea` →
  new version at 100%, binding set exact, second subject present, all values identical, vars file deleted.
  `node release-040.mjs $W live new` → challenge and protected-resource scopes = read + plan.write.
  Any FAIL → rollback.

**Rollback (one command, restores code and bindings of the previous version):**
`npx wrangler rollback f7f96ac1-c237-4bda-ba1f-b31ea42636ea --message "rollback TASK-040"`, then
`node release-040.mjs $W live old` and `postcheck b2eda994b4d8f524 <new-bad-version-id>` (fingerprint equal).
Rollback does not touch `OAUTH_KV`: grants issued with plan.write while the release was live remain valid and keep
plan write (their scope is stored in the grant) — acceptable, since plan.write is already granted to ChatGPT grants
under the same code. No data migration exists, so there is nothing else to roll back.

## 4. Compatibility (owner's ChatGPT)

No reconnection is needed: the release changes no token validation, refresh, grant storage, tool schema or tool
behaviour. ChatGPT already holds read + plan.write (+ brain-dump.write, offline_access). The metadata change only
affects what a **new** connection is offered. If ChatGPT shows a stale tool list, refresh the connector (TASK-038 G4
precedent); do not reconnect.

## 5. Alyssa's calendar activation — what actually happens (code-verified)

Activation is the explicit Settings → "Plan day" → "Use calendar-day plans" → "Switch to calendar-day plans" press
(`calendar-plan-ui.js`). It writes one immutable activation fact; it is one-way and applies to all her devices.
Nothing is activated by reading, by the Worker, by ChatGPT/Claude, or by this release.

- **Unfinished legacy tasks** (including today's and any already prepared for future dates): stay in their original
  legacy plan, read-only and unchanged. They appear on Today under "Older plans" and in "Unfinished from previous
  days", from which she moves each one into a calendar plan (no lookback limit; a moved task is never offered twice;
  the original records are not rewritten). Nothing is copied automatically — **today's new calendar plan starts
  empty** (`plan-authority-calendar.test.js:382, 544`).
- **After activation, Claude/ChatGPT cannot complete or move legacy tasks** (legacy days end at cutover:
  `PAST_TARGET_IMMUTABLE`); she moves them in the app first, then the assistant can act on them.
- **Completed tasks / historical plans:** kept exactly as they were, still readable; the planning streak carries
  across (`plan-authority-calendar.test.js:722`). Time entries are not touched.
- **Household sharing:** her partner sees only her published `/shared` card, which is computed from her
  authoritative current plan (`storage.js:1935`), so it follows the calendar plan automatically. Until she moves or
  adds priorities, it shows today's (empty) calendar plan priorities. Pairing and permissions are unchanged; the
  partner never reads her plan stores directly.
- **Devices:** every device must run the current app first; an outdated client gets permission errors on plan
  writes after the cutover (DECISIONS #29).

### Alyssa's guide (plain language)

> **Switching ChronaSense to calendar-day plans**
> 1. Before you switch, open ChronaSense on **every** phone/computer you use and reload it (or update the app), so all
>    of them are on the latest version.
> 2. Best time: before you start planning your day.
> 3. Go to **Settings → Plan day → Use calendar-day plans**, read the note, then tap **Switch to calendar-day plans**.
>    This can't be undone.
> 4. Your old plans are safe. Nothing is deleted. Finished tasks and your streak stay as they were.
> 5. Your unfinished tasks don't move by themselves. On **Today**, open **Unfinished from previous days** and move each
>    task you still want into today (or another day). Tasks you no longer need can stay where they are.
> 6. After switching, Claude and ChatGPT can add tasks to your plans. Ask them to work on tasks after you've moved them
>    into your new plan.

## 6. Post-deployment acceptance checklist

Owner account (ChatGPT, existing connection — no reconnect):
- [ ] `get_today` returns the owner's calendar plan; `get_brain_dump` returns owner captures only.
- [ ] One owner-approved `plan_create` of a disposable task, re-read shows it once; then `plan_delete` it (owner-approved).
- [ ] After ≥ 15 minutes, another read succeeds without sign-in (refresh).

Alyssa (Claude, reconnected):
- [ ] Disconnect and reconnect ChronaSense in Claude; the consent page names `chronasense:read` **and**
      `chronasense:plan.write` (not Brain Dump write); her Access sign-in, not the owner's.
- [ ] Reads (`get_today`, `get_plan`, `get_brain_dump`) return **her** data only; no owner data appears.
- [ ] Before activation: `plan_create` is refused as not authoritative (expected; no write occurs).
- [ ] With her consent, she activates (section 5); then `get_today` returns a `cal1:<today>` target.
- [ ] One `plan_create` she approves → appears once in her app; a same-action retry does not duplicate.
- [ ] `plan_set_completion` / `plan_move` on that task succeed; `plan_delete` removes it if she wants.
- [ ] After ≥ 15 minutes a read still succeeds (refresh, if Claude obtained a refresh token).
- [ ] Owner's ChatGPT still works and shows no Alyssa data; her ChatGPT (if any) still works without reconnecting.

Production (read-only):
- [ ] G4 post-check PASS; OAuth grant count per subject is ≤ cap and none under any other subject.
