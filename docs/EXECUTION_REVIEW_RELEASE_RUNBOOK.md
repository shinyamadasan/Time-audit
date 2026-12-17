# Execution Review Log P0 — release runbook (TASK-074 → TASK-078)

Status: **prepared, not executed.** Nothing merged to main, pushed to main or deployed. Prepared 2026-12-13 by claude2
(TASK-078); rework 1 after review-078 (MF-1 rebase/re-pin, MF-2 Worker rollback after the reconnect, nits, owner
decisions in sec. 10). Copies: this file (repo) and `D:/ChronaSenseResearch/EXECUTION_REVIEW_RELEASE_RUNBOOK.md` (same text).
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
| P3 | **TASK-067's pending Functions deploy done first**, from the current `main` (it already carries 067's server half), so the P0 Functions deploy in step 5 changes only P0. Needs the owner-supplied Functions params (7 `defineString` + the `CHRONASENSE_WORKER_HMAC_KEYS` secret, not on this PC). | `firebase functions:list` update time after the 067 deploy; TASK-067 marked deployed. |
| P4 | Every task in the chain reviewed and approved (held `approved` gate). The pre-rebase approved heads were 074 `73d29f2`, 075 `a228091`, 076 `2432477`, 077 `97c92b2`, 078 (this branch's reviewed head); after the step 2.1 rebase **every SHA changes**, and the approval that counts is the re-review of the rebased range (`git range-diff`). No must-fix open. | `REVIEW.md` / review reports, including the rebased-range re-review. |
| P5 | Hosted CI green on exactly the (rebased) head that will be merged (all jobs, including the release pins and the rules suites with the conversational e2e). Attempt-1 wider-shard cascades (app not initialising) are a known infra pattern: rerun failed jobs once; a second failure is a blocker. | `gh run view`. |
| P6 | `node scripts/execution-review-acceptance.mjs --base origin/main --require-rebased --expect-pins <web>,<bundle>,<rules> --out <evidence>` on that head, with the pins recomputed in step 2.1: 17/17 ATs, recomputed pins = ci.yml = expected, the rules pin = the capability constant, and the only served change against `origin/main` is the `rulesSha256` constant in `accounting-capability.js` (root + `www/`), with the chain rebased onto that main. | `AT_MAP.md` (AT15 detail). |
| P7 | Provider usage covers the whole release plus verification; `save-progress` checkpoint taken; rollback SHAs recorded (current `origin/main`, current Worker version id, current Functions deploy commit). | Session note. |
| P8 | The Worker deploy vars: the owner's untracked `.deploy-vars.json` (5 bindings, + `CHRONASENSE_SECOND_SUBJECT` if used) present in `workers/chronasense-conversational-bridge/`, Cloudflare auth on the deploying machine. Never committed, never printed. | `npm run deploy` (no flags) validates and prints a redacted plan. |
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
4. Functions: record the commit the live `chronasenseActionApi` was deployed from (P3).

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
2. `firebase deploy --only database --project time-audit-3c3da`.
3. Read back the installed rules (console by default; the REST GET `/.settings/rules.json` only under the separate
   explicit owner credential authorization of step 1.1, never printed) and compare them canonically with `firebase.rules.json`. The diff from the saved previous rules
   (step 1.1) must be only the `$userNode/executionReviews` node (additive; asserted in `firebase-rules.test.js`). Do
   not run `verify-installed-rules.mjs verify` here: its proof uses a disposable probe account, which is a production
   write needing its own authorization.
4. The node is inert until step 5: nothing writes it.

## 5. Functions: deploy `chronasenseActionApi`

1. Only after P3 (TASK-067 Functions already live).
2. From the merged head: `firebase deploy --only functions:chronasenseActionApi --project time-audit-3c3da` (the
   predeploy regenerates `functions/shared`). Params are the owner-supplied values; never typed into a file in the repo.
3. Smoke (read-only): `functions:list` shows the new update time; an unauthenticated request returns the expected 4xx
   auth refusal, not 5xx. If auth or permission fails, do **not** retry with other credentials: stop before the
   Worker (the rules are inert; the release is "rules only").

## 6. Worker: deploy last (tools appear only now)

1. `cd workers/chronasense-conversational-bridge && npm ci && npm test && npm run check:bundle`.
2. `npm run deploy` (no flags): validates `.deploy-vars.json` and prints the redacted plan. Then
   `npm run deploy -- --confirm` (owner-authorized production action). Never a plain `wrangler deploy`.
3. Read back: the new version is active at 100 %, all bindings present (the five, plus the second subject if used);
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

1. `tools/list` through the connector shows the five review tools after the eleven existing ones, unchanged.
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
| Worker, review-only defect | A review tool misbehaving; existing tools fine | **Preferred: forward-fix** (sec. 9.1): deploy the prepared Worker that hides the review tools but still accepts `chronasense:review.write`. No reconnect, no outage of existing tools. | Stored reviews untouched. |
| Worker, full rollback | Tool errors, 5xx, wrong bindings, existing tools broken | `npx wrangler rollback <previous version id>` (or `wrangler versions deploy <id>@100%`); verify bindings and `/authorize`. **Before step 7:** the review tools disappear and the existing tools work as before. **After step 7:** the previous Worker refuses *every* call whose grant holds a scope it does not know (`requireContext`: any scope outside its `KNOWN_SCOPES` → `insufficient_scope`), and its `/authorize` refuses a request naming `review.write`. So `get_today`, `get_plan`, `brain_dump_add`, `plan_*` and every other tool fail until the owner reconnects without that scope (ChatGPT row). The refresh token keeps the old scope set, so waiting does not help. The stale grant and its tokens stay in `OAUTH_KV`; delete that subject's old `grant:<sub>:*` / `token:<sub>:*` records per the Worker README (list first, never the other subject's keys). Reproduced in review-078 (`worker-rollback-probe.log`). | Stored reviews untouched. |
| Functions | 5xx, unhealthy, wrong answers | `firebase deploy --only functions:chronasenseActionApi` from a worktree at the previous deploy commit (P7), same params. Review kinds disappear (`INVALID_INPUT` unknown kind). | Stored reviews untouched. |
| Rules | A rules defect affecting existing paths (should be impossible: additive) | Preferred: leave the review node (inert without the Worker/Function). Otherwise redeploy the saved rules (step 1.1). Note the served `accounting-capability.js` then names rules that are not installed: tooling (`verify-installed-rules`, packaged spec) will report the mismatch until the web is reverted too; the app is unaffected (never compared at runtime). | Data under `executionReviews` is retained either way. |
| Web | Served bytes differ, Pages/CI failure, startup regression | `git revert` of the merge (no force) + push; verify served bytes. Only the capability constant changes back. If the rules stay installed, revert the rules too or accept the tooling mismatch above. | No app data involved. |

### 9.1 Forward-fix Worker (the no-outage rollback option, prepared before step 6)

Not part of TASK-078; built afterwards on its own branch (see "Built" below). It is a small Worker change, reviewed
and tested **before** the production deploy: the release head with the two review write tools and the three review read
tools left out of `tools/list` / `tools/call` (unknown tool), while `chronasense:review.write` stays in `KNOWN_SCOPES` and
`scopesSupported` and `/authorize` still accepts it. Required tests: every existing tool succeeds with a grant holding
`[read, plan.write, review.write]`; no review tool is listed or callable; `/authorize` with `review.write` still renders
consent. **The forward-fix deploy command is `npm run deploy -- --forward-fix --confirm`** (the same deploy script plus
`--forward-fix`, after the `--`). `npm run deploy -- --confirm` without `--forward-fix` deploys the **full** Worker and
is only the return path (step 4). Always run the plan step first (`npm run deploy -- --forward-fix`), check it prints
`Variant: FORWARD-FIX Worker`, then copy the confirm command exactly from step 2. The script refuses any other argument,
and refuses flags npm swallowed when the `--` is left out, before it reads the vars file or runs wrangler. Existing
grants keep working, so no reconnect is needed, and the review tools return later by redeploying the full Worker.

**Built (owner decision R1, 2026-12-17), branch `er-worker-forward-fix` from `d1a8788`.** The variant is a second
Worker entry point, `workers/chronasense-conversational-bridge/src/forward-fix.js`, selected at deploy time only by the
`--forward-fix` flag of the same deploy script. It needs no new var, secret or dashboard change; the default
`npm run deploy` and `wrangler.jsonc` remain the full Worker. Tests: `test/forward-fix.test.js` (real OAuth provider):
the required three, plus the full Worker's `tools/list` pinned byte for byte to the release head, identical answers of
every existing tool on both variants, and the 8 KiB body cap for every request on the forward-fix. `brain_dump_add`
needs its own scope on either variant: with `[read, plan.write, review.write]` it gets the usual step-up challenge, and
with `brain-dump.write` added it succeeds. CI bundles both variants (`check:bundle`, `check:bundle:forward-fix`).

Commands, from `workers/chronasense-conversational-bridge` at the forward-fix branch (or a main that contains it), with
the same `.deploy-vars.json` as every Worker deploy:

1. Plan (redacted, runs nothing) — always first: `npm run deploy -- --forward-fix`. The plan line must start
   `wrangler deploy src/forward-fix.js` and print `Variant: FORWARD-FIX Worker`. If it prints `Variant: full Worker`
   or `Refusing to deploy`, stop and fix the command; do not go on to step 2.
2. **Deploy (owner-authorized production action):** `npm run deploy -- --forward-fix --confirm`, copied exactly (the
   `--` and both flags). The new version carries
   the message `forward-fix: execution review tools hidden (runbook 9.1)`.
3. Verify (read-only): the plaintext bindings on the new version, `/authorize` renders, `tools/list` holds the 11
   existing tools and no review tool, and one existing read (for example `get_today`) succeeds without a reconnect.
4. **Return to the full Worker** once the review defect is fixed: `npm run deploy -- --confirm` (no flag) from the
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
- **A4 TASK-067 first:** its pending Functions deploy precedes P0's (P3). Both need the 7 `defineString` params and the
  `CHRONASENSE_WORKER_HMAC_KEYS` secret, which the owner supplies or runs.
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
