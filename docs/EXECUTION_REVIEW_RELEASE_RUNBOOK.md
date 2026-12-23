# Execution Review Log P0 — release runbook (TASK-074 → TASK-078)

> **ON HOLD (owner decision 2026-12-23, DECISIONS #70): Execution Review stays off.** Do not run steps 5 to 8 without a new,
> explicit owner approval. The web part and the rules (steps 2 to 4) are already live. The Function code goes live unused
> with the learning release (`docs/LEARNING_RELEASE_RUNBOOK.md`), whose Worker hides the review tools.
> **This repository file is the only current copy** (TASK-099). An older copy elsewhere, such as the one in
> `D:/ChronaSenseResearch/`, still names a Function deploy method that can wipe live settings. Do not follow it.

Status when written: **prepared, not executed.** Nothing merged to main, pushed to main or deployed. Prepared 2026-12-13 by claude2
(TASK-078); rework 1 after review-078 (MF-1 rebase/re-pin, MF-2 Worker rollback after the reconnect, nits, owner
decisions in sec. 10); TASK-099 (2026-12-23) corrected the Function and Worker commands.
Rationale: DECISIONS #56–#58, #60. Audit: `D:/ChronaSenseResearch/EXECUTION_REVIEW_LOG_AUDIT_20261213.md` sec. 6.

Production: web = GitHub Pages from `main` (https://shinyamadasan.github.io/Time-audit/), Firebase project
`time-audit-3c3da` (RTDB rules + Function `chronasenseActionApi`, v2, asia-southeast1), Cloudflare Worker
`chronasense-conversational-bridge` (MCP), ChatGPT connector.

**This is a separate owner action.** No batch or RC release approval covers it (TASK-078 constraint). Every
production step below is run by the owner, or by an agent only under the owner's explicit approval for this release,
recorded in the session note before step 1.

## 0. Preconditions (all required; any missing = stop)

| # | Precondition | How it is checked |
|---|---|---|
| P1 | **Owner explicit approval** of the Execution Review Log production release (rules, Functions, Worker, reconnect). | Owner message, quoted in the session note. |
| P2 | **Owner acceptance of SF-1**: merging changes the served `accounting-capability.js` (`CAPABILITY.rulesSha256`, root + `www/`; never compared at runtime), which moves the web and bundle pins. The audit named any served-file change a stop-and-escalate condition, so it needs explicit acceptance. Quote the **rebased** pins from step 2.1 (the values recomputed on the rebased 078 head and committed to ci.yml), never the pre-rebase TASK-075 values: `main` already moved past the chain's base, so the merged web and bundle pins are necessarily new. The rules pin stays `c06c20ce…` unless main's rules moved. | Owner message (TASK-075 rework "OWNER ACCEPTANCE ITEM"), citing the rebased pins. |
| P3 | **TASK-067's pending Functions deploy done first**, from the current `main` (it already carries 067's server half), so the P0 Functions deploy in step 5 changes only P0. The learning release does this. Method: the gcloud source-only update of step 5, which keeps the live settings, so nobody types them in. | The live revision was built from a commit that contains TASK-067; TASK-067 marked deployed. |
| P4 | Every task in the chain reviewed and approved (held `approved` gate). The pre-rebase approved heads were 074 `73d29f2`, 075 `a228091`, 076 `2432477`, 077 `97c92b2`, 078 (this branch's reviewed head); after the step 2.1 rebase **every SHA changes**, and the approval that counts is the re-review of the rebased range (`git range-diff`). No must-fix open. | `REVIEW.md` / review reports, including the rebased-range re-review. |
| P5 | Hosted CI green on exactly the (rebased) head that will be merged (all jobs, including the release pins and the rules suites with the conversational e2e). Attempt-1 wider-shard cascades (app not initialising) are a known infra pattern: rerun failed jobs once; a second failure is a blocker. | `gh run view`. |
| P6 | `node scripts/execution-review-acceptance.mjs --base origin/main --require-rebased --expect-pins <web>,<bundle>,<rules> --out <evidence>` on that head, with the pins recomputed in step 2.1: 17/17 ATs, recomputed pins = ci.yml = expected, the rules pin = the capability constant, and the only served change against `origin/main` is the `rulesSha256` constant in `accounting-capability.js` (root + `www/`), with the chain rebased onto that main. | `AT_MAP.md` (AT15 detail). |
| P7 | Provider usage covers the whole release plus verification; `save-progress` checkpoint taken; rollback values recorded (current `origin/main`, current Worker version id and variant, current Function revision name and deploy commit). | Session note. |
| P8 | The Worker deploy vars: the owner's untracked `.deploy-vars.json` present in `workers/chronasense-conversational-bridge/`, Cloudflare auth on the deploying machine. It holds six settings: `ACCESS_TEAM_DOMAIN`, `ACCESS_POLICY_AUD`, `CHRONASENSE_OWNER_SUBJECT`, `CHRONASENSE_SECOND_SUBJECT`, `CHRONASENSE_ACTION_API_URL`, `CHRONASENSE_WORKER_HMAC_KEY_ID`. Never committed, never printed. | `npm run deploy` (no flags) checks the file and lists the six names. It refuses a file without the second subject. |
| P9 | **Worker rollback option chosen** (owner decision R1, sec. 10): either a reviewed, tested forward-fix Worker is prepared before step 6 (review tools hidden, `chronasense:review.write` still accepted; sec. 9.1), or the owner accepts that a Worker rollback **after step 7** takes every connector tool down until the owner reconnects once more without the scope. | Owner message; forward-fix branch + review, if prepared. |

## 1. Backup / snapshot (data can change from step 4 on)

1. RTDB rules: save the currently installed rules. **Default: the console** (Firebase console → Realtime Database →
   Rules, copy to `D:/ChronaSenseReleaseBackups/<date>-rules-before.json`). A REST GET of `/.settings/rules.json` needs
   an admin credential: that is credential access, which needs its **own explicit owner authorization** for this task
   (separate from the release approval and from any private-data authorization); only then, take it from the
   environment and never print, store or commit it. Expected: canonically equal to the current `main`'s
   `firebase.rules.json` (`c06c20ce…` is the NEW hash; the live one is main's). This is the rules rollback target.
2. RTDB data: the review node does not exist yet in production, so there is nothing of it to back up. Take the usual
   database export (console → Realtime Database → Export JSON, or the scheduled backup) as the general pre-release
   snapshot; store it outside the repo and never in the vault.
3. Worker: record the active version id (`npx wrangler deployments list` in the Worker folder).
4. Functions: record the commit the live `chronasenseActionApi` was deployed from (P3), the revision that serves 100%, and
   the settings snapshot `~/before.txt` (`docs/LEARNING_RELEASE_RUNBOOK.md` sec. 2).

## 2. Merge the chain to main (no force)

The chain is stacked: 074 → 075 → 076 → 077 → 078; the 078 head contains all of them. Its base is `3428f52`;
`origin/main` has already moved past it (RC2 `3d14ece`, and RC3 / TASK-079 may land first), so **the rebase is
required, not conditional**. Steps 2.1–2.7 happen before any production action; the production steps (3 onward) start
only after all of them pass.

1. **Rebase.** `git fetch origin`. Rebase the stack, in order, onto the current `origin/main` (one step for the whole
   chain: 074, 075, 076, 077, 078). Resolve the docs conflicts (CHANGELOG, DECISIONS, TASKS, TEST_REPORT: keep both
   sides) and the ci.yml `RELEASE_*` block (take main's, then re-pin in 2.3). If main's `firebase.rules.json` or the
   rules builder changed, regenerate `firebase.rules.json` and the `accounting-capability.js` `rulesSha256` constant
   (root + `www/`) from the rebased builder.
2. **Local gates on the rebased head.** `npm run check:firebase-rules`, `node --test accounting-capability.test.js`,
   `npm run check:www-parity`, the Functions suite (`cd functions && npm test`: the review model wraps
   `functions/shared/plan-tomorrow-model.js`, which RC3 changes), both execution-review e2e suites, the Worker
   `npm test` + `npm run check:bundle`, root `npm test`, lint.
3. **Re-pin.** Recompute the release pins of the rebased 078 head (`scripts/build-release-artifacts.mjs --commit <head>
   --skip-android` for web and rules; the bundle tree is `www/` + the two empty Capacitor files, as the acceptance
   script computes it) and commit them to ci.yml `RELEASE_WEB_TREE` / `RELEASE_BUNDLE_TREE` / `RELEASE_RULES_SHA256`
   (the RC2 pattern: `ci(release-…): release pins for …`). Expected: web and bundle are **new** values (main's served
   files + the capability constant); rules stay `c06c20ce…` unless main's rules moved.
4. **Hosted CI green** on the re-pinned 078 head (all jobs; one rerun of failed jobs for the known attempt-1
   wider-shard cascade, a second failure is a blocker).
5. **Acceptance with the new pins.** `node scripts/execution-review-acceptance.mjs --base origin/main --require-rebased
   --expect-pins <web>,<bundle>,<rules> --out <evidence>`: 17/17, AT15 reports the chain rebased onto `origin/main` and
   the served delta = `accounting-capability.js`, `www/accounting-capability.js` (constant only).
6. **Re-review of the rebased range** by a reviewer who did not do the rebase: `git range-diff <old base>..<old 078>
   origin/main..<new 078>`, plus the re-pin commit. Approval recorded in `REVIEW.md`; P2 and P4 then cite the
   rebased pins and SHAs.
7. **Only then production.** If `main` moves again before the merge, repeat 2.1–2.6. Then merge the rebased 078 head
   into `main` (fast-forward or a merge commit). Before the push, `npm run check:www-parity` (or `sync.bat --check`,
   the CLAUDE.md deploy path) must pass: `www/accounting-capability.js` mirrors the root. Then `git push origin main`.
   **Never force-push.** If the push is refused, fix the cause.

## 3. Web: verify the served bytes on Pages

1. Pages run success, build commit = the merged head; CI on `main` green.
2. Every served root web file byte-equal to the merged head (same method as RC1/TASK-064). The only served change of
   the whole chain is `accounting-capability.js` (root + `www/`): the `rulesSha256` constant.
3. Headless load of the live URL: no uncaught errors, sign-in renders, the service worker registers, no 404.
4. No app behaviour change is expected (the app never reads `executionReviews`).

## 4. Rules: deploy from the same commit

1. From a clean checkout of the **merged head** (the commit whose served `accounting-capability.js` carries the
   matching pin): `node scripts/verify-installed-rules.mjs precheck --rules firebase.rules.json` (hash = capability).
2. As one line, in that checkout, so that a wrong commit, a changed file or a failed precheck stops it:
   `[ "$(git rev-parse HEAD)" = "<merged head, 40 characters>" ] && [ -z "$(git status --porcelain)" ] && node scripts/verify-installed-rules.mjs precheck --rules firebase.rules.json && firebase deploy --only database --project time-audit-3c3da`.
   Rules only: never drop or widen `--only database`, because
   that would also deploy the Functions and can wipe their live settings.
3. Read back the installed rules (console by default; the REST GET `/.settings/rules.json` only under the separate
   explicit owner credential authorization of step 1.1, never printed) and compare them canonically with `firebase.rules.json`. The diff from the saved previous rules
   (step 1.1) must be only the `$userNode/executionReviews` node (additive; asserted in `firebase-rules.test.js`). Do
   not run `verify-installed-rules.mjs verify` here: its proof uses a disposable probe account, which is a production
   write needing its own authorization.
4. The node is inert until step 5: nothing writes it.

## 5. Functions: deploy `chronasenseActionApi`

1. Only after P3 (TASK-067 Functions already live).
2. **Skip this step if the live revision was already built from a commit with the same `functions/` folder** (check with
   `git diff --stat <live commit> <merged head> -- functions`: no output). The learning release normally did it.
3. Otherwise use the **gcloud source-only update**, never the Firebase CLI. The CLI asks for every setting by hand and can
   replace live values with empty ones. Follow `docs/LEARNING_RELEASE_RUNBOOK.md` sections 2 to 4 with the merged head as
   `<release commit>`:
   - paste its helpers, then `record` (the live settings as names and hashes, and the rollback revision). This is a new release: if
     it says that a revision is already recorded, set the old notes aside as its message says and run it again;
   - `prepare "<release commit>"`: must end with `PREPARED` and the approved commit;
   - on its own, with no other flag: `ready && gcloud functions deploy chronasenseActionApi --gen2 $P --source "$SRC"`;
   - after: `live` must end with `LIVE:` and the approved commit, and `snap ~/after.txt && same` with `SAME SETTINGS`.
   `NOT READ` and a gcloud `ERROR`: as in sections 2 to 4 there.
   Without those helpers the line stops before gcloud runs. Never type the deploy command without `ready`.
4. Smoke (read-only): the new revision serves 100%; an unauthenticated request returns 401 without `config-invalid` in the
   text, not 5xx. If auth or permission fails, do **not** retry with other credentials: stop before the
   Worker (the rules are inert; the release is "rules only").

## 6. Worker: deploy last (tools appear only now)

Use the helpers and the steps of `docs/LEARNING_RELEASE_RUNBOOK.md` section 5, with `--full` as the variant. Paste one line
at a time; after a `STOP`, do not go on. Never run `npx wrangler deploy` yourself: it drops all six settings and cuts off both users.

1. `worker_prepare "<merged head>" --full "<settings file>"`: a new copy of the commit, its tests and a compile check. It must end
   with `PREPARED` and the approved commit. Then note the live version: `worker_here && npx wrangler deployments list`.
2. Read the plan: `worker_ready --full && npm run deploy -- --full --vars "$VARS"`. It must say
   `Variant: full Worker (21 tools: Execution Review ON)` and list six `--var` names.
3. Only then, on its own (owner-authorized production action):
   `worker_ready --full && npm run deploy -- --full --vars "$VARS" --confirm`.
4. Before the reconnect, **both** users ask for today's plan from their own account and get their own. If either fails, roll
   back at once: only this check finds a mistyped second subject.
5. Read back: the new version is active at 100 %, all 8 bindings present (the six settings, the secret, `OAUTH_KV`);
   `/authorize` renders; `HMAC_KEY_HEX` still a secret.

## 7. ChatGPT: one explicit reconnect for `chronasense:review.write`

The existing connector grant lacks the new scope. Reads keep working; the first review write returns the standard
`insufficient_scope` challenge.
1. Owner reconnects the ChronaSense connector in ChatGPT once (Settings → Connectors → ChronaSense → reconnect /
   re-authorize). The consent page names `chronasense:review.write` ("save the execution review of one waking day that
   you approved in the conversation").
2. Do not reconnect before step 6 is verified, and do not do it from an agent: it is the owner's account.
3. **The reconnect is what makes a Worker rollback disruptive.** Before it, a Worker rollback only removes the review
   tools. After it, the grant holds `chronasense:review.write`, which the previous Worker does not know, so a rollback
   to it refuses every tool (sec. 9). Finish the step 6 read-back completely, and have the P9 rollback option in hand,
   before reconnecting.

## 8. Read-only production checks

1. `tools/list` through the connector shows 21 tools: the eleven existing ones unchanged, the five review tools, the five
   learning tools.
2. `get_execution_reviews { fromDate, toDate }` on a past range with no reviews: every date named,
   `missingDates` = all of them, `completeDates` empty. No write.
3. `get_execution_review { date }` for a past date: `state: missing`, `appDayReview` echoed read-only if one exists.
4. Rules read-back (step 4.3) still equal.
5. **No production write is part of this check.** The first real review is the owner's own conversation, following
   `docs/EXECUTION_REVIEW_CONVERSATION_PROTOCOL.md`. A scoped production write test would need its own explicit
   authorization and its own cleanup plan; note that the rules forbid deletes under `days`/`summaries`/`revisions`
   (D4), so such a test could not clean up after itself through the API: do not run one.
6. Report; record the release in the session note, `ENGINEERING_CHECKPOINT.md` and `BENCHMARK.md` (if present).

## 9. Rollback (per layer, newest first)

| Layer | Trigger | Action | Data |
|---|---|---|---|
| ChatGPT | Only together with a Worker rollback to the previous version after step 7 | **Required then, not optional:** the owner reconnects the connector once more. The rolled-back metadata no longer advertises `chronasense:review.write`, so the fresh authorization requests only known scopes. Before step 7 nothing is needed here. | — |
| Worker, review-only defect | A review tool misbehaving; existing tools fine | **Preferred: a Worker that hides the review tools** but still accepts `chronasense:review.write`. No reconnect, no outage of existing tools. To keep learning: the three steps of sec. 9.1 with `--learning-only`. To hide learning too: the same with `--forward-fix`. | Stored reviews untouched. |
| Worker, full rollback | Tool errors, 5xx, wrong bindings, existing tools broken | **After step 7: the forward-fix Worker** (sec. 9.1), the safe choice for any grant. **Before step 7:** `npx wrangler rollback <previous version id> --name chronasense-conversational-bridge` (block A of the learning runbook, sec. 7); verify bindings, `/authorize` and that both users get their own plan. That removes the review tools and the existing tools work as before. **Why not after step 7:** a previous Worker from before the review and learning tools (`b5152b9d` or older) refuses *every* call whose grant holds a scope it does not know (`requireContext`: any scope outside its `KNOWN_SCOPES` → `insufficient_scope`), and its `/authorize` refuses a request naming `review.write`. So `get_today`, `get_plan`, `brain_dump_add`, `plan_*` and every other tool fail until the owner reconnects without that scope (ChatGPT row). The refresh token keeps the old scope set, so waiting does not help. The stale grant and its tokens stay in `OAUTH_KV`; delete that subject's old `grant:<sub>:*` / `token:<sub>:*` records per the Worker README (list first, never the other subject's keys). Reproduced in review-078 (`worker-rollback-probe.log`). | Stored reviews untouched. |
| Functions | 5xx, unhealthy, wrong answers, settings changed | Move traffic back to the recorded revision: `docs/LEARNING_RELEASE_RUNBOOK.md` sec. 7, block C, with its checks. If that revision is gone: step 5 again with the previous deploy commit (`record`, `prepare`, `ready`, `live`). A corrected version: "Deploying a corrected Function afterwards" in the same section. Never the Firebase CLI. If the previous revision predates them, review kinds disappear (`INVALID_INPUT` unknown kind). | Stored reviews untouched. |
| Rules | A rules defect affecting existing paths (should be impossible: additive) | Preferred: leave the review node (inert without the Worker/Function). Otherwise redeploy the saved rules (step 1.1). Note the served `accounting-capability.js` then names rules that are not installed: tooling (`verify-installed-rules`, packaged spec) will report the mismatch until the web is reverted too; the app is unaffected (never compared at runtime). | Data under `executionReviews` is retained either way. |
| Web | Served bytes differ, Pages/CI failure, startup regression | `git revert` of the merge (no force) + push; verify served bytes. Only the capability constant changes back. If the rules stay installed, revert the rules too or accept the tooling mismatch above. | No app data involved. |

### 9.1 Forward-fix Worker (the no-outage rollback option, prepared before step 6)

Not part of TASK-078; built afterwards on its own branch (see "Built" below). It is a small Worker change, reviewed
and tested **before** the production deploy: the release head with the two review write tools and the three review read
tools left out of `tools/list` / `tools/call` (unknown tool), while `chronasense:review.write` stays in `KNOWN_SCOPES` and
`scopesSupported` and `/authorize` still accepts it. Required tests: every existing tool succeeds with a grant holding
`[read, plan.write, review.write]`; no review tool is listed or callable; `/authorize` with `review.write` still renders
consent. **The forward-fix deploy command is `npm run deploy -- --forward-fix --confirm`** (the same deploy script plus
`--forward-fix`, after the `--`). `npm run deploy -- --full --confirm` deploys the **full** Worker and
is only the return path (step 4); `--confirm` without a variant is refused. In a release or rollback, always go through the steps
below: they prove the commit, run the tests and show the plan before the confirm command. The script refuses any other argument,
and refuses flags npm swallowed when the `--` is left out, before it reads the vars file or runs wrangler. Existing
grants keep working, so no reconnect is needed, and the review tools return later by redeploying the full Worker.

**Built (owner decision R1, 2026-12-17), branch `er-worker-forward-fix` from `d1a8788`.** The variant is a second
Worker entry point, `workers/chronasense-conversational-bridge/src/forward-fix.js`, selected at deploy time only by the
`--forward-fix` flag of the same deploy script. It needs no new var, secret or dashboard change; `wrangler.jsonc`
remains the full Worker, which the script deploys only with `--full` (TASK-099). Tests: `test/forward-fix.test.js` (real OAuth provider):
the required three, plus the full Worker's `tools/list` pinned byte for byte to the release head, identical answers of
every existing tool on both variants, and the 8 KiB body cap for every request on the forward-fix. `brain_dump_add`
needs its own scope on either variant: with `[read, plan.write, review.write]` it gets the usual step-up challenge, and
with `brain-dump.write` added it succeeds. CI bundles both variants (`check:bundle`, `check:bundle:forward-fix`).

Commands, from a `main` commit that contains the forward-fix, with
the same `.deploy-vars.json` as every Worker deploy. Use the helpers of `docs/LEARNING_RELEASE_RUNBOOK.md` sec. 5.1, one line at a time.
To keep the learning tools, use `--learning-only` in place of `--forward-fix` in each line:

0. `worker_prepare "<merged head>" --forward-fix "<settings file>"`: must end with `PREPARED` and the approved commit.
1. Plan (redacted, runs nothing) — always before step 2:
   `worker_ready --forward-fix && npm run deploy -- --forward-fix --vars "$VARS"`. The plan line must start
   `wrangler deploy src/forward-fix.js` and print `Variant: FORWARD-FIX Worker`. If it prints another variant
   or `Refusing to deploy`, stop and fix the command; do not go on to step 2.
2. **Deploy (owner-authorized production action):**
   `worker_ready --forward-fix && npm run deploy -- --forward-fix --vars "$VARS" --confirm`, copied exactly. The new version carries
   the message `forward-fix: execution review tools hidden (runbook 9.1)`.
3. Verify (read-only): the plaintext bindings on the new version, `/authorize` renders, `tools/list` holds the 11
   existing tools and no review or learning tool, and one existing read (for example `get_today`) succeeds without a reconnect.
4. **Return to the full Worker** once the review defect is fixed: section 6 from the
   fixed head; verify the five review tools are listed again. No reconnect either way.

Automatic stop triggers at any step: a served file differs from the merged head; a 5xx from the Function smoke; a
Worker binding missing after deploy; any report of lost, duplicated or wrongly sized time (would be unexpected: no
timer, entry or sync code changes in this release).

## 10. Owner decisions (cite this section in the approval request)

From review-078 sec. 6. Defaults were adopted by the orchestrator in TASK-074; the owner may override any of them.
Changing D1–D7 is cheap before any production data exists and costly after the first real review.

**Release decisions (required before step 1):**
- **A1 Production approval** for rules + Functions + Worker + one ChatGPT reconnect, as a separate owner action (P1).
  Not covered by any RC or batch release approval.
- **A2 SF-1:** accept that merging changes the served `accounting-capability.js` `rulesSha256` constant (root + `www/`;
  never compared at runtime). The web and bundle pins move; the approval quotes the **rebased** values (P2, step 2.3).
- **A3 Rebase approach:** rebase the held chain onto current main in one step (RC2 is already there; RC3 may land
  first). The approved SHAs change and a re-review of the rebased range follows (step 2.6).
- **A4 TASK-067 first:** its pending Functions deploy precedes P0's (P3). Both use the
  gcloud source-only update, which keeps the live settings and the secret; the owner runs it.
- **R1 Worker rollback option** (P9): prepare the forward-fix Worker of sec. 9.1 (recommended), or accept that a
  rollback after step 7 needs another owner reconnect, with every connector tool down until then.
- **R2 Rules rollback preference:** leave the inert node installed (recommended), or revert it and accept the tooling
  pin mismatch until the web is reverted too (sec. 9).
- **Credential access** for the optional REST rules read-back (steps 1.1, 4.3): separate explicit owner authorization;
  the console path needs none.

**Design defaults (TASK-074; owner may override):**
- **D1** A new write scope `chronasense:review.write`. Costs one ChatGPT reconnect, and a Worker rollback after it forces
  another (R1, sec. 9). The alternative is reusing `chronasense:plan.write`, with no reconnect.
- **D2** Reads reuse `chronasense:read`.
- **D3** A correction is a whole-day replacement with a required note and `expectedRevision`; at most 20 revisions per
  day.
- **D4** No delete via MCP; history is immutable. Consequence: no production write test can clean up after itself, so
  none is run (sec. 8.5), and the first real review is the owner's own.
- **D5** The app's Day Review is untouched and echoed read-only as `appDayReview`.
- **D6** Day D owns its wake and the bedtime that ends it, even after midnight; the bedtime is at most 24 h after a
  known wake (S2).
- **D7** An optional, user-approved `seriesKey` groups a recurring habit.
- **S3** `facts.unknownItemIds` (at most 120), so a day with more than 30 items can still be `complete`.

**Other points to acknowledge:**
- **Claude clients:** `chronasense:review.write` is not in the connect-time `requiredScopes`. Claude-side clients that
  never step up cannot save reviews until that becomes a separate owner decision (review-077).
- **Data retention:** reviews hold sensitive verbatim text with no erasure path in P0. A future owner-only erasure tool
  is a later decision.
