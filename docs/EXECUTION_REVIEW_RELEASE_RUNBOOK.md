# Execution Review Log P0 — release runbook (TASK-074 → TASK-078)

Status: **prepared, not executed.** Nothing merged to main, pushed to main or deployed. Prepared 2026-12-13 by claude2
(TASK-078). Copies: this file (repo) and `D:/ChronaSenseResearch/EXECUTION_REVIEW_RELEASE_RUNBOOK.md` (same text).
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
| P2 | **Owner acceptance of SF-1**: merging changes the served `accounting-capability.js` (`CAPABILITY.rulesSha256`, root + `www/`; never compared at runtime), which moves the web and bundle pins (web `4286eb7e…`, bundle `f0d9998e…`, rules `c06c20ce…`). The audit named any served-file change a stop-and-escalate condition, so it needs explicit acceptance. | Owner message (TASK-075 rework "OWNER ACCEPTANCE ITEM"). |
| P3 | **TASK-067's pending Functions deploy done first**, from the current `main` (it already carries 067's server half), so the P0 Functions deploy in step 5 changes only P0. Needs the owner-supplied Functions params (7 `defineString` + the `CHRONASENSE_WORKER_HMAC_KEYS` secret, not on this PC). | `firebase functions:list` update time after the 067 deploy; TASK-067 marked deployed. |
| P4 | Every task in the chain reviewed and approved (held `approved` gate): 074 `73d29f2`, 075 `a228091`, 076 `2432477`, 077 `97c92b2`, 078 (this branch's reviewed head). No must-fix open. | `REVIEW.md` / review reports. |
| P5 | Hosted CI green on exactly the head that will be merged (all jobs, including the release pins and the rules suites with the conversational e2e). Attempt-1 wider-shard cascades (app not initialising) are a known infra pattern: rerun failed jobs once; a second failure is a blocker. | `gh run view`. |
| P6 | `node scripts/execution-review-acceptance.mjs --out <evidence>` on that head: 17/17 ATs, pins unchanged vs TASK-075. | `AT_MAP.md`. |
| P7 | Provider usage covers the whole release plus verification; `save-progress` checkpoint taken; rollback SHAs recorded (current `origin/main`, current Worker version id, current Functions deploy commit). | Session note. |
| P8 | The Worker deploy vars: the owner's untracked `.deploy-vars.json` (5 bindings, + `CHRONASENSE_SECOND_SUBJECT` if used) present in `workers/chronasense-conversational-bridge/`, Cloudflare auth on the deploying machine. Never committed, never printed. | `npm run deploy` (no flags) validates and prints a redacted plan. |

## 1. Backup / snapshot (data can change from step 4 on)

1. RTDB rules: save the currently installed rules (Firebase console → Realtime Database → Rules, copy to
   `D:/ChronaSenseReleaseBackups/<date>-rules-before.json`, or a REST GET of `/.settings/rules.json` with an admin
   credential taken from the environment and never printed). Expected: canonically equal to the current `main`'s
   `firebase.rules.json` (`c06c20ce…` is the NEW hash; the live one is main's). This is the rules rollback target.
2. RTDB data: the review node does not exist yet in production, so there is nothing of it to back up. Take the usual
   database export (console → Realtime Database → Export JSON, or the scheduled backup) as the general pre-release
   snapshot; store it outside the repo and never in the vault.
3. Worker: record the active version id (`npx wrangler deployments list` in the Worker folder).
4. Functions: record the commit the live `chronasenseActionApi` was deployed from (P3).

## 2. Merge the chain to main (no force)

The chain is stacked: 074 → 075 → 076 → 077 → 078; the 078 head contains all of them.
1. `git fetch origin`; confirm `origin/main` is the base the chain was last rebased/verified on. If `main` moved
   (another release), rebase the chain, regenerate `firebase.rules.json` and the capability pin
   (`npm run check:firebase-rules`, `accounting-capability.test.js`), re-run CI and the acceptance script, and re-review
   the delta before continuing.
2. Merge the 078 head into `main` (fast-forward or a merge commit), then `git push origin main`. **Never force-push.**
   If the push is refused, fix the cause.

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
3. Read back the installed rules (console or REST GET `/.settings/rules.json`, admin credential from the environment,
   never printed) and compare them canonically with `firebase.rules.json`. The diff from the saved previous rules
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
| ChatGPT | — | Nothing to roll back; a reconnect only adds a scope. Optionally reconnect without it. | — |
| Worker | Tool errors, 5xx, wrong bindings, any review tool misbehaving | `npx wrangler rollback <previous version id>` (or `wrangler versions deploy <id>@100%`); verify bindings and `/authorize`. The review tools disappear; every existing tool returns to the previous version. | Stored reviews untouched. |
| Functions | 5xx, unhealthy, wrong answers | `firebase deploy --only functions:chronasenseActionApi` from a worktree at the previous deploy commit (P7), same params. Review kinds disappear (`INVALID_INPUT` unknown kind). | Stored reviews untouched. |
| Rules | A rules defect affecting existing paths (should be impossible: additive) | Preferred: leave the review node (inert without the Worker/Function). Otherwise redeploy the saved rules (step 1.1). Note the served `accounting-capability.js` then names rules that are not installed: tooling (`verify-installed-rules`, packaged spec) will report the mismatch until the web is reverted too; the app is unaffected (never compared at runtime). | Data under `executionReviews` is retained either way. |
| Web | Served bytes differ, Pages/CI failure, startup regression | `git revert` of the merge (no force) + push; verify served bytes. Only the capability constant changes back. If the rules stay installed, revert the rules too or accept the tooling mismatch above. | No app data involved. |

Automatic stop triggers at any step: a served file differs from the merged head; a 5xx from the Function smoke; a
Worker binding missing after deploy; any report of lost, duplicated or wrongly sized time (would be unexpected: no
timer, entry or sync code changes in this release).
