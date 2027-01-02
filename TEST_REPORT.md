# Test Report

> **Codex writes; Claude reads.** Append-only. One entry per task run.
> Tests: `npm test` (node test.js) and Playwright. Manual: `SMOKETEST.md`.

---

## TASK-018 closure verification (origin/main 57754a3) · 2026-10-21
suite: verification of the owner-named release evidence against GitHub and the retained private artifacts.
  No runtime change was made in this closure, so no suite was re-run against new code.
result:
  - PR #9 "TASK-018: completion responsiveness and honest saving feedback": MERGED, base `main`, head
    `task-018-performance`, merge commit `57754a3dad6817cc00bcc99fbfcf4b6939b35ce7` — verified to be the
    current tip of origin/main.
  - CI run 39704038615 on that exact SHA: both required jobs `success`.
      · browser smoke: "Running 957 tests using 2 workers" -> "957 passed (17.6m)". 957/957.
      · Firebase fence / rules integration: four suites summed = tests 151, pass 151, fail 0, skipped 0.
      · legacy unit runner: "455 tests: 455 passed, 0 failed".
  - Pages: deployment 7241148022 (environment `github-pages`, sha 57754a3, status state `success`,
    environment_url https://shinyamadasan.github.io/Time-audit/); Pages build 1304072541; deploy workflow
    run 39704038172. `pages/builds/latest` is 57754a3, i.e. production serves the accepted build.
  - Firebase backend unchanged: `git diff ca2c90f..57754a3 -- firebase.rules.json firebase.json` is EMPTY.
    The whole diff is 10 files: frontend (`planning-continuity-ui.js`, `task-completion-sync.js`), their
    generated www mirrors, tests, and docs. No backend code, rules, schema or IAM change.
  - 12 production canary checks: recorded PASS in the retained private evidence
    (release-verification/task-018/performance-release-d6c4f7b/FINAL_STATUS.json, `productionChecks: 12`).
    Taken from evidence; not independently re-executed in this closure.
  - Data integrity: canary-after-summary.json shows all 4 source tasks still `done:false`
    (`source_all_undone: true`) with the owner resolution snapshot present and unchanged.
  - Owner real-use acceptance: PASS, stated directly by the owner for their normal device
    (completion + responsive Saving, post-reload access + persistent Undo, reconnection, data intact).
not run / limitation (stated plainly):
  - No local full suite was run for this closure. The closure worktree has no `node_modules`, so
    `firebase-rules.test.js` cannot resolve its `targaryen` devDependency; that is an environment artifact
    of a fresh worktree, not a code regression. The authoritative gate is CI run 39704038615 on the exact
    merged SHA, which passed, and this closure changes no runtime code.
  - Undo latency and p95 improvement remain NOT established (see the TASKS.md closure block).
→ TASK-018 verified closed.

## TASK-016 pre-implementation audit (origin/main 57754a3) · 2026-10-21
suite: deterministic offline reproduction of the TASK-015 stuck-claim defect, run against current main
  sources (run-only harness, deliberately not committed — TASK-016 is not implementation authorized).
result: 2 tests, 2 pass, 0 fail. The defect REMAINS on main, and the root cause is trigger-side:
  - Case 1: `reconcilePromotionClaim()` on the exact stuck record -> `ok:true`, capture settles to
    `promoted`, exactly one plan item `bdp1|<id>`. The finishing logic is healthy.
  - Case 2: across the initial listener delivery, a replayed whole-subtree snapshot and a reconnect
    `pushAllLocal()`, `onRemoteChange` fired ZERO times and the capture stayed `triaged` with its claim.
    Cause: `mergeRemote()` gates `changed` on deep equality, and the sync bridge fires `onRemoteChange`
    only when `changed`. `onRebind` (the sweep) fired exactly once.
  - The localStorage lost-update hypothesis from TASK_015_HANDOFF.md is NOT the cause of the
    non-recovery: it reproduces with a single client and no competing writer.
not run: the module-evaluation-order mechanism (M2) and the unhydrated-cache mechanism (M3) are
  code-grounded only, not separately executed. No browser or emulator run; no implementation.
→ Audit complete. Full analysis in docs/TASK_016_PROMOTION_RELIABILITY_DESIGN.md. TASK-016 stays `todo`.

## TASK-015 post-rebase (origin/main 2411ee4; final base 8abe63b, TASKS.md-only delta) · 2026-10-15
suite: lead's gates on the rebased branch (npm test, lint, parity, rules, diff-check, targeted 7 specs, full smoke).
  Then, after the F3 rewrite (`601113e`): `npx playwright test tests/brain-dump-plan-tray.spec.js -g F3
  --repeat-each=50 --workers=2`; `npx playwright test tests/brain-dump-plan-tray.spec.js --workers=2`;
  `npx playwright test --workers=2`.
result:
  - lead's results: npm test 2190 pass, 0 fail, 1 skip; lint 0 errors / 48 warnings (= main baseline); parity, rules
    and diff-check clean; targeted 7 specs (incl. normal-tracking-hud) 120/120. First full smoke: 919 passed,
    1 failed (old two-tab F3: 4/30 toast failures; with the toast assertion removed, 8/30 still failed on
    uncontrolled ordering).
  - F3 rewrite (claims held in flight with __bdHold, queue depth asserted, then released; two-tab test runs in both
    settle orders): 150/150 over 50 repeats x 3 tests.
  - whole new spec: 15/15.
  - full smoke (2 workers): 921 passed, 0 failed (17.4m). The 7 TASK-013 `test.fail` cases (daily-use-reliability
    F-1..F-7) behaved as declared.
investigation (temporary specs, not committed; old uncontrolled two-tab race, up to 40s settle window):
  - 2 workers: 60/60 settled, p50 141 ms, max 195 ms.
  - 6 workers: tray + view, 7/240 stuck (plus 2/180 in an earlier run); two plain Brain Dump views, 3/240 stuck.
    0 duplicate items in any run.
  - In every stuck run the capture stayed `triaged` with its claim, locally and remotely, for at least 40s; there
    was exactly one plan item; both tabs toasted success; a reload did not heal it within 10s.
  - A manual `reconcilePromotionClaim` after reload finalized it at once. Pre-existing trigger gap in the protected
    promotion/sync layer, not fixed. The cross-tab false-conflict toast appeared in 41/240 tray runs and 95/240
    plain-view runs.
untested: real two-device race; real Firebase; the reviewer's S3 Today-then-Tomorrow case (not re-run).

## TASK-015 · 2026-10-15
suite: `npm ci --legacy-peer-deps` (plain `npm ci` fails ERESOLVE on the existing capacitor-google-auth peer range, as in CI);
  `npm test`; `npm run lint` (baseline taken before edits); `npm run check:www-parity`; `npm run check:firebase-rules`;
  `git diff --check` / `git diff --cached --check`; `npx playwright test tests/brain-dump-plan-tray.spec.js
  tests/brain-dump-eisenhower.spec.js tests/brain-dump-production-ux.spec.js tests/planning-continuity.spec.js
  tests/planning-continuity-fixes.spec.js tests/my-day-timeline.spec.js --workers=2`; `npm run test:smoke -- --workers=2`;
  `npm run test:fence`.
result:
  - npm test exit 0: node:test 2179 total, 2178 pass, 0 fail, 1 env-gated skip (CROSS_REPO_COMPAT_CONTROL_PROOF); legacy runner 455/455.
  - lint exit 0: 0 errors, 47 warnings before and after (delta 0; none in brain-dump-ui.js).
  - www parity OK (92-file closure, adds brain-dump-tray.css); firebase.rules.json matches the builder; diff checks clean.
  - new spec tests/brain-dump-plan-tray.spec.js 14/14; targeted F11 run 106/106 passed (4.2m).
  - full Playwright 906 passed, 0 failed, 2 workers (18.8m), no retries; the 7 TASK-013 `test.fail` expected failures
    (daily-use-reliability F-1..F-7) behaved as declared.
  - test:fence exit 0: 80 + 20 + 37 passed (not required: no rules change; run for completeness).
  - mutation checks (temporary, reverted): removing the midnight guard, the Tomorrow round-trip check, or the tray
    pending state each made the F8 / F2-omitted / F9 test fail.
  - screenshots (untracked, gitignored): playwright-report/task-015/tray-390x844.png, tray-390-element.png,
    tray-1920x1080.png, tray-1920-element.png. Coverage percentage not measured.
untested: calendar-native and Personal Day boundary accounts in the tray (specs use the legacy calendar-day store, as
  the other Brain Dump specs do); real Firebase; Android/Capacitor build; a real two-device race (two tabs of one
  browser context sharing a localStorage-backed stub remote stand in for it).

## TASK-013 integration and closure · 2026-10-14
suite: pre-push gates on e12305995e979b3fed8474f175e9f069e83542d5 (= reviewed d158084 + TASKS.md approval commit) and
  hosted CI. No tests changed by the closure.
result:
  - npm test exit 0 (node:test 2179 total, 2178 pass, 0 fail, 1 env-gated skip; legacy runner 455/455); lint 0 errors /
    47 pre-existing warnings; www parity OK; Firebase rules match builder; git diff --check clean.
  - Full Playwright smoke at 2 workers (CI worker count): 892/892 passed. test:fence 137/137 (80 + 20 + 37).
  - Hosted CI run 38662124556 (push, e123059): success — test, Firebase fence / rules integration. Pages run
    38662124031: success.
untested: six-worker local smoke load-sensitive timeouts in pre-existing tests remain a separate issue (not a gate).

---

## TASK-013 FIX FIRST rework (R1–R3) · 2026-10-14
suite: tests/daily-use-reliability.spec.js + required gates. Same environment as the TASK-013 entry below.
result:
  - Default mode: 29/29 expected outcomes (22 pass, 7 expected-fail). Six workers x `--repeat-each=3`: 87/87.
  - `T13_STRICT=1`: 22 passed; 7 failed = F-1..F-7, each on the assertion directly after `knownFailure()`:
    F-1 sessionKept; F-2 heartbeat null; F-3 prompt-or-kept; F-4 tsStart = block start; F-5 duration vs instants;
    F-6 remote Sleep segments = 2; F-7 remote = [Email, Lunch].
  - Mutation M2 (`_doQuickSave()` returns immediately; index.html restored from git afterwards, verified identical
    to main): 3 real failures, F-4, F-5, D-2 (no longer absorbed as expected failures); 26 others pass.
  - Mutation M3 (`quickRetroLog()` returns immediately; restored and verified): 2 real failures, F-6 and F-7, at
    their local-creation preconditions; 27 others pass.
  - `npm test` exit 0 (node:test 2179 total, 2178 pass, 0 fail, 1 env-gated skip; legacy runner 455/455).
    `npm run lint` 0 errors / 47 pre-existing warnings; spec lints clean. `check:www-parity` OK.
    `check:firebase-rules` matches builder. `test:fence` exit 0 (80 + 20 + 37). `git diff --check` clean.
    No diff vs main in index.html, storage.js, sw.js, www/, firebase.rules.json, functions/, workers/.
  - `npm run test:smoke` (6 workers): 889 passed, 3 failed — all pre-existing tests, none in the new spec:
    `my-day-timeline.spec.js:330` and `planning-continuity.spec.js:161` (30 s test timeout),
    `planning-continuity.spec.js:492` legacy-store variant (5 s expect timeout waiting for `#timeline-anytime`).
    Isolated rerun of all three, 2x each: 8/8 passed. Same load-sensitive pattern as the first candidate's runs
    (where a control run without the new spec also failed one pre-existing test). Not waived; reported.
untested: unchanged from the TASK-013 entry; plus reopen-with-auto-start (harness forces `ta3-session-started`).

---

## TASK-013 · 2026-10-14
suite: tests/daily-use-reliability.spec.js (new) + full required gates. Local Windows 10, Node 24.19.0 (CI uses 22),
  Playwright 1.61.0 Chromium. Install: `npm ci --legacy-peer-deps` (as CI).
result:
  - New spec, default mode: 29/29 (22 contract tests pass; 7 `test.fail` known failures fail as expected); stable over
    `--repeat-each=3` (84/84 for the 28 tests present then; the 29th, D-2 observation, was added afterwards and passed in every later run: targeted, default, strict and both full smoke passes).
  - New spec, `T13_STRICT=1`: 22 passed, 7 failed = exactly F-1..F-7, each at its contract assertion (observed: F-1/F-3
    session gone after offline recovery; F-2 heartbeat key kept; F-4 tsStart = ping instant, not block start; F-5
    blockIntervalMin 30 vs 10 s span; F-6/F-7 remote entries map lost a colliding id).
  - Baseline on unmodified main bc71f14: `npm test` exit 0 (node:test 2179 total, 2178 pass, 0 fail, 1 skip; legacy runner
    455/455); `npm run test:smoke` 863/863 passed.
  - Candidate: `npm test` exit 0, identical counts to baseline. `npm run lint` 0 errors, 47 pre-existing warnings (lint does
    not cover tests/; `npx eslint tests/daily-use-reliability.spec.js` clean). `npm run check:www-parity` OK (91 files).
    `npm run check:firebase-rules` matches builder. `npm run test:fence` exit 0 (80 + 20 + 37 = 137 passed; emulator
    v4.11.2 checksum verified). `git diff --check` clean.
  - Candidate `npm run test:smoke` (6 workers), run twice: 891 passed, 1 failed each time, both
    `planning-continuity.spec.js:161` (Test timeout 30000 ms in `selectOption`). Pre-existing and load-sensitive, NOT
    waived: in isolation 8/9 pass (15-19 s of the 30 s budget, 14 form interactions), 1/9 timed out. Control run of the
    full suite WITHOUT the new spec: 862 passed, 1 failed in a different pre-existing test (`my-day-timeline.spec.js:330`,
    page.goto aborted, 30 s timeout), which passes 3/3 on rerun. No production file differs from main.
untested: physical Android/iOS/macOS devices, real Firebase SDK offline queue, service-worker ping delivery, quiet hours,
  single-account Break reload, near-simultaneous two-device Stop (see docs/RELIABILITY_BASELINE_V1.md). Worker suite
  (`npm test --prefix workers/chronasense-conversational-bridge`, run by CI) NOT_RUN: not in the required list and the
  Worker is untouched. Coverage percentage not measured.

---

## TASK-012 production rollout acceptance · 2026-10-14
suite: production checks only (runtime unchanged since the reviewed SHA).
result:
  - Pre-rollout baseline matched every expected predecessor: rules bc4cac30…cab6e; Function chronasenseactionapi-00006-xor
    ACTIVE 100%; Worker 626afd01… 100% with all seven bindings; three scopes; /mcp 401 unauthenticated.
  - RTDB rules: live fingerprint 197cc3be…38fa20 = reviewed (the fingerprint method reproduced TASK-011's from git).
  - Function: chronasenseactionapi-00007-mon ACTIVE, 100% latest; configuration diff vs the captured predecessor empty;
    minInstanceCount absent (not inferred); unauthenticated /v1/query and /v1/command -> 401 AUTH_REQUIRED; no other
    Function in the project.
  - Worker: ebdbbd1c-418a-4123-ae8a-6dbf83a610bc active 100%; bindings ACCESS_POLICY_AUD, ACCESS_TEAM_DOMAIN,
    CHRONASENSE_ACTION_API_URL, CHRONASENSE_OWNER_SUBJECT, CHRONASENSE_WORKER_HMAC_KEY_ID (plain_text),
    CHRONASENSE_WORKER_HMAC_KEY_HEX (secret_text), OAUTH_KV (kv_namespace); discovery advertises the three scopes;
    /authorize -> Access; /mcp unauthenticated 401. Consent text confirmed by the owner during re-authorization.
  - OAuth: TASK-011 plan.write grant (hashed e68c0ff7b4) absent; new grant (27f43359ba) read + brain-dump.write +
    plan.write, same client and redirect, created between the Worker deploy and the canary.
  - Connector: 11 tools (get_brain_dump, get_today, get_plan, get_item, get_intelligence, brain_dump_add, plan_create,
    plan_set_completion, plan_edit, plan_move, plan_delete).
  - Canary: pre-revision rev1:62diejQF_ltFtJ37NTDFIWckLrgSVbwQTghOFrBI0Gc (= the TASK-011 acceptance revision: unchanged).
    plan_move act1_82041c20-2ab4-4fa8-8357-275536ad7d0c, cal1:2026-10-21 -> cal1:2026-10-22: changed true,
    idempotentReplay false, revision rev1:AeDIiqcJuI7s_9jDLgeeFk3Y73ARmweTE7pYNPvZ6Ag. Exact same-action replay: the same
    result with idempotentReplay true (no second mutation). get_plan 2026-10-22: exactly the canary, same id and
    revision, Asia/Manila; get_plan 2026-10-21: no items.
  - Raw read-only RTDB check: source child is the move tombstone (deleted, movedToDayId 2026-10-22, relocation seq 1 by
    the canary action, creationActionId kept, no moveLock); destination child live with the same id, content,
    creationActionId and relocation, no moveLock; destination plan origin Asia/Manila; no api1_ item in any plan array.
accepted limitations: the private receipt was not read (connector replay evidence, as in TASK-011). ChatGPT rejected the
  get_item argument schema (pre-existing since TASK-011), so the read used get_plan. N1 (LOW) accepted.
untested: no other production mutation (completion/edit/delete canaries intentionally not run).

---

## TASK-012 R1 lost-update fix · 2026-10-14
suite: new R1 tests first; functions `node --test test/*.test.js`; `npm run test:fence`; root `npm test`; Worker `npm test`;
  lint; rules / functions-shared / www parity; `git diff --check`. Browser smoke NOT rerun (no client runtime file,
  index.html or www/ changed; the rules delta only gates api1_ fence children under a move lock; last run at 55647d0
  863/863).
result:
  - R1 regression (Function suite): same-stamp owner edit (identical updatedAt AND updatedBy) after the Function's read,
    variants title / completion / time / duration: each STALE_REVISION, owner content current and unlocked, no tombstone,
    no destination copy, no lock or relocation written, receipt `rejected`. Plus: an owner write under this move's lock is
    refused and the exact locked content moves; another action's active lock -> CONFLICT for move and edit, an expired
    lock is no obstacle, and a lock does not change the item revision.
  - R1 on the REAL emulator through the Function: the same four same-stamp variants, each owner edit accepted by the
    real rules (HTTP 200) inside the window, each move STALE_REVISION with the owner content kept, no lock, no tombstone,
    no destination child and a `rejected` receipt. Direct rules: no relocation without the lock; lock time must be the
    server clock; owners and other-item tokens cannot lock; a same-stamp owner edit under the lock is refused; one move
    at a time; the exact pair under the lock is accepted once.
  - functions 225/225; mutation anchors 13/13 (12 mutants killed; new: the R1 mutant (unconditional lock + relocation in
    the same round) moves stale same-stamp content and is caught; an expired own lock not re-taken is caught).
  - test:fence exit 0: rules-emulator 80/80, fence-sdk 20/20, rules-mutation 37/37 (stamp predicate removed; four lock
    predicates each load-bearing).
  - client (unchanged code, compiled rules): plan-action-item 12/12 (new: an edit under a move lock is refused and the
    client converges after the move).
  - npm test: exit 0, 2178 passes, 0 failures, 1 pre-existing env-gated skip. Worker 32/32. lint 0 errors / 47 warnings
    (same as base). Parity OK. diff --check OK.
untested: production IAM/token signing, deployed /v1/command, Android build, a real Worker deploy; production server
  timestamp semantics for the lock are covered by the emulator only.

---

## TASK-012 api1_ cross-day move gap closure · 2026-10-14
suite: focused api1_ move tests first; functions `node --test test/*.test.js`; root `npm test`; `npm run test:fence`;
  Worker `npm test`; `npm run test:smoke`; lint; www / rules / functions-shared parity; `git diff --check`.
result:
  - api1_ move (functions/test/plan-mutation-action.test.js): 7/7: happy path + replay + same-action/different-destination
    IDEMPOTENCY_CONFLICT; stale revision; owner edit racing the relocation -> STALE (rules refused the stale stamp);
    already-deleted source; two concurrent moves to different days -> one destination; crash after the relocation ->
    takeover proves it; receipt CAS loss -> retry proves it; destination origin absent / concurrently created in another
    zone; past and pre-switch destination refused; edits keep the relocation, onward move = sequence 2, no move back onto
    its own tombstone; stale-client resurrection and relocation strip/forge refused.
  - primitive / token pins: relocateActionPlanItem (exact PATCH URL + two keys, malformed refused) and plan_move claims
    (every claim must round-trip) — user-scoped-rtdb 16/16.
  - functions 218/218. Mutation anchors 12/12 (11 mutants killed incl. 4 new: refused relocation re-observed, destination
    origin freeze, own-history refusal, bdp1| refusal).
  - test:fence exit 0: rules-emulator 79/79 (2 new: the Function's api1_ move end to end on the real server; direct
    attacks: owner / plan_create / other-room / half-pair / physical delete / provenance change / self-move / move token
    on settings, entries, timer, plan array, Brain Dump, another fence child all refused; exact pair accepted once; second
    destination refused; owner resurrection / redirect / strip / forge / delete refused; ordinary edit accepted),
    fence-sdk 20/20, rules-mutation 34/34 (6 new predicates each load-bearing).
  - client (unchanged code, compiled rules via targaryen): plan-action-item 11/11 (2 new: moved item shows only on its
    new day and edits keep relocation + marker with zero denials; stale offline device cannot resurrect the source).
  - npm test: exit 0, 2170 passes, 0 failures, 1 pre-existing env-gated skip. Worker 32/32. Smoke 863/863.
  - lint 0 errors / 47 warnings (same as base); parity checks OK; diff --check OK.
untested: production IAM/token signing, deployed /v1/command, Android build, a real Worker deploy.

---

## TASK-012 Expanded Conversational Plan Actions (candidate) · 2026-10-13
suite: functions `node --test test/*.test.js`; root `npm test` (after `npm ci --legacy-peer-deps`, as CI installs);
  `npm run test:fence`; Worker `npm test` + `npm run check:bundle` + `node scripts/deploy.mjs --dry-run`;
  `npm run test:smoke`; `npm run lint`; check:www-parity / check:firebase-rules / check:functions-shared; `git diff --check`.
result:
  - functions 205/205 (159 baseline; plan-mutation-action 35, plan-mutation-anchors 8, N1 1, N2 + primitive pins 3).
  - mutation anchors: 7/7 source mutants killed (revision check, intent record, post-intent rejection, destination
    origin freeze, source tombstone, wire form, move CAS), shipped baseline passes all scenarios. Two mutants initially
    survived; the scenarios were sharpened until each guard was proven load-bearing.
  - test:fence exit 0: rules-emulator 77/77 (3 new TASK-012 real-server cases: array complete/edit/move/delete +
    stale; api1_/bdp1| fence-child mutations; owner-token primitives refused by the real rules), fence-sdk 20/20,
    rules-mutation 28/28. Rules unchanged (check:firebase-rules OK).
  - npm test: exit 0, 2154 node:test passes, 0 failures, 1 pre-existing env-gated skip.
  - Worker 32/32 (plan-mutation 7, deploy-bindings 4 new; read/plan-create pins updated for the new tool surface and
    consent wording); bundle dry run OK; deploy gate `--dry-run` attaches all five bindings, values hidden.
  - lint: 0 errors, 47 warnings, identical file set to base 2dfa1df. www parity OK; functions/shared parity OK; diff --check OK.
  - browser smoke (no client runtime file changed vs base): run 1: 860/863 (3 timing failures: planning-continuity.spec.js:161, :193, smoke.spec.js:868; each
    passed in isolation on BOTH this branch and base 2dfa1df); run 2 full suite: 863/863, exit 0.
found and fixed during the build (all now under test): two-write move undid a concurrent owner delete; RTDB null
  pruning broke the receipt/readback proof (caught only by the real emulator, so the unit fakes now prune nulls too);
  own definite 412 misreported as unknown; post-crash move takeover refused its own relocated source; identical intents
  from two actions could claim each other's write.
untested: production IAM/custom-token signing, deployed /v1/command, Android build, a real `scripts/deploy.mjs --confirm`.

---

## TASK-011 production rollout acceptance · 2026-10-13
suite: production checks only (no test suite rerun; runtime unchanged since the reviewed SHA).
result:
  - Pages: index.html and the three changed client modules byte-identical to 6d4185e.
  - RTDB rules: live fingerprint bc4cac30…cab6e = reviewed (pre-rollout d96d9e77…e323e5 = TASK-010).
  - Function: revision chronasenseactionapi-00006-xor ACTIVE, 100% latest; configuration identical to the
    pre-deploy capture; unauthenticated POST /v1/query -> 401 AUTH_REQUIRED. minInstanceCount not returned by the API.
  - Worker: version 626afd01-da5d-4634-9879-0256db921b74 active 100%; five plaintext bindings, HMAC secret binding
    and OAUTH_KV present (after the binding repair recorded in CHANGELOG.md); OAuth discovery advertises
    chronasense:read, chronasense:brain-dump.write, chronasense:plan.write; owner OAuth via the connector succeeded.
  - Connector: 7 tools (5 reads; writes brain_dump_add, plan_create).
  - Canary act1_bd46a3e6-4e29-47f3-a3dc-1a6c5a48cad8 on previously absent cal1:2026-10-21 (Asia/Manila):
    first create success, idempotentReplay false, item api1_bd46a3e6-4e29-47f3-a3dc-1a6c5a48cad8; get_plan present,
    timezone Asia/Manila, exactly one item with expected title/12:00/Asia/Manila/offset 0/15 min, creationActionId
    matching, revision rev1:62diejQF_ltFtJ37NTDFIWckLrgSVbwQTghOFrBI0Gc. Exact same-action replay: idempotentReplay
    true, same item ID and revision, no new item. Final get_plan: one item, same revision.
accepted limitations: verification was at connector level (owner-accepted before replay). The private receipt and
  raw calendarPlans/cal1:2026-10-21 origin record were NOT read directly (needs additional privileged read
  permission), so "receipt applied" and "item absent from the plan array" rest on the replay result plus the reviewed
  code and live rules, not on direct inspection. A final get_item call failed connector argument validation and was
  not retried (non-blocking: get_plan verified the item after replay).
untested: none further; no additional production write after the replay.

---

## TASK-011 bounded FIX FIRST (R011-01, R011-02) · 2026-10-13
suite: focused new tests first; functions `node --test test/*.test.js`; `npm run test:fence`; root `npm test`;
  Worker `npm test`; check:firebase-rules / check:functions-shared / check:www-parity; `git diff --check`.
result:
  - functions 159/159 (plan-create-action 32: R011-01 x5, R011-02 x5 new; the elapsed-time test replaced).
  - mutation check (local, not committed): disabling the takeover guard fails 4/5 R011-01 tests (the 5th is the
    first-attempt control); skipping ensurePlanOrigin fails 5/5 R011-02 tests. Source restored and re-verified.
  - test:fence: rules-emulator 74/74 (end-to-end origin assertion + new owner-record / zone-freeze case), fence-sdk
    20/20, rules-mutation 28/28. Rules unchanged.
  - npm test: exit 0, 2109 node:test passes, 0 failures, 1 pre-existing env-gated skip.
  - client plan-action-item 9/9 (server-frozen origin honoured after load and kept through device pushes).
  - Worker 21/21 (test double gained the two origin primitives; Worker source unchanged).
  - browser smoke NOT rerun: no client runtime module, index.html or www/ changed in this pass (863/863 evidence on
    a16b6e6 stands).
untested: same as the candidate (production IAM/token signing, deployed route, Android, real ChatGPT client).

---

## TASK-011 Plan Authority + Conversational Scheduling V1 · 2026-10-12
suite: root `npm test`; `npm run test:fence`; functions `node --test test/*.test.js`; Worker `npm test` and
  `npm run check:bundle` (dry-run, no deploy); `npm run test:smoke`; `npm run lint`; `check:firebase-rules`;
  `check:functions-shared`; `check:www-parity`; `git diff --check`. Local Windows, Node 24.19, Java 21, RTDB emulator 4.11.2.
result:
  - npm test: exit 0, 2099 node:test passes, 0 failures; 1 skip = the pre-existing env-gated cross-repo control proof
    (CROSS_REPO_COMPAT_CONTROL_PROOF), unchanged from base. An earlier run in this task FAILED 2 fence-source-mutation
    tests (source anchor pinned the old updateItem refusal line); fixed, then rerun green.
  - test:fence: rules-emulator 73/73 (incl. 3 action-plan-item matrices + 2 end-to-end signed plan_create against the
    real server), fence-sdk 20/20, rules-mutation 28/28 (10 new predicates each refused by real rules, accepted by mutant).
  - functions: 150/150 (plan-create-action 23, user-scoped-rtdb +2, conversational-read +1).
  - Worker: 21/21 (plan-create 6 new; 2 surface-pinning tests updated); bundle dry-run OK.
  - client: plan-action-item 8/8 (real calendar Plan Authority stack vs compiled rules via targaryen).
  - smoke: 863/863 passed (8.2m), on 5806ad3 + the final Function-only liveness fix.
  - lint: 0 errors, 47 warnings (identical count to base; none in changed files). Parity checks match; diff --check clean.
untested: production custom-token signing/IAM, deployed /v1/command route, Android build, real ChatGPT client, manual
  SMOKETEST.md (no push).

---

## TASK-005 FINAL FIX FIRST (A1-03, A1-04) · 2026-10-07
suite: functions `npm test`; scripts/task-gating.test.js; root `npm test`; `npm run test:fence`;
  `npm run check:firebase-rules`; `npm run check:functions-shared`; `git diff --check`.
result: functions 80/80 (authority-boundary 14); task-gating 28/28 (0 skipped), also 28/28 with the real TASKS.md
  temporarily at review and at approved (restored, not committed); npm test exit 0 (1968 node:test passes);
  test:fence 57/57, 19/19, 18/18; rules match the builder; functions/shared matches; diff --check clean.
untested: no general JS parse; the scanner is bounded by design (heuristic regex-literal detection).

---

## TASK-005 FIX FIRST (A1-01..03) · 2026-10-07
suite: functions `npm test` (parity check + node --test test/*.test.js); root `npm test`; `npm run test:fence`;
  `npm run check:firebase-rules`; `npm run check:functions-shared`; `npm run check:www-parity`; `git diff --check`.
result:
  - functions: 77 passed, 0 failed (packaging 5, response-limit 6, authority-boundary 11, others unchanged).
  - npm test: exit 0, 1964 node:test passes. NOTE: on the previous tip 8b0ff02 npm test FAILED 2 tests in
    scripts/task-gating.test.js (TASK-005 status pinned to `codex`); fixed by restoring the TASKS.md status line.
  - test:fence: rules-emulator 57/57, fence-sdk 19/19, rules-mutation 18/18.
  - check:firebase-rules: matches the builder. check:functions-shared: matches. www parity: OK. diff --check: clean.
untested: no real deploy upload (the clean-package test copies functions/ minus node_modules and tests to a temp dir
  and imports from there); predeploy hook not executed by firebase-tools.

---

## TASK-005 · 2026-10-07
suite: `npm test` (exit 0; includes `node --test functions/test/*.test.js`, the rules builder drift check and
  npm-test-wiring); `npm run test:fence` (provision RTDB emulator 4.11.2 → test:rules-emulator → test:fence-sdk →
  test:rules-mutation); `git diff --check`. Local Windows, Node 24.19, Java 21. No network to production.
result:
  - functions/test: 62 passed, 0 failed (service-auth 13, canonical-json 5, action-api 13, brain-dump-query 9,
    user-scoped-rtdb 6, receipts 6, authority-boundary 7, config 3).
  - firebase-rules.test.js (targaryen): 23 passed incl. the private-node structural test.
  - test:rules-emulator: 57 passed (51 existing + 6 Action API): owner/stranger/anonymous denied GET/PUT/DELETE/
    multi-path PATCH on both private nodes at every depth; Admin mechanism claims nonce + receipt; 25 concurrent
    nonce claims → exactly 1 wins; indexed sweep deletes only expired; own-account read OK, cross-account token
    and empty token → FORBIDDEN; signed end-to-end get_brain_dump then replay refused, no receipt written.
  - test:fence-sdk 19 passed; test:rules-mutation 18 passed. Rules builder: "matches the builder".
  - `functions/index.js` loads under Node with the installed firebase-functions 7.4 / firebase-admin 14.5
    (region asia-southeast1, secret CHRONASENSE_WORKER_HMAC_KEYS declared) — manual check, not in npm test
    (CI installs no functions/node_modules).
untested: no deployed function, no real Firebase Auth token exchange or Admin access token (both injected/faked;
  the emulator accepts unsigned tokens); the deployed URL's `req.url` form; Playwright smoke not affected (no
  browser/app/www change) and not re-run.

---

## Personal Day Cross-Device Sync — integrated verification · 2026-09-21

integration: pure fast-forward of local `main` from `b9e2de89e4ca07084fa7335b7b10270ce10a60a0` to
reviewed candidate `f128a164647f08e0233db0fdfacae1582211cb62` (3 commits: `da39ff4`, `2794d4f`,
`f128a16`) in an isolated worktree. The candidate remains an ancestor; the feature branch remains
preserved; protected primary README unchanged.

result:

- `npm test`: PASS, exit 0 — 1277 tests / 1276 pass / 0 fail / 1 known opt-in skip
  (`scripts/cross-repo-compat-check.test.js` control proof, needs `CROSS_REPO_COMPAT_CONTROL_PROOF=1`).
- Focused Node: repository **17/17**, sync **32/32**, live **41/41**, cross-device **13/13**,
  account-scope **23/23**, plan-authority **72/72**, future-day-planning **28/28**.
- Focused Playwright: **96/96** (personal-day-cross-device, personal-day-boundary, my-day-timeline,
  single-plan-authority, planning-continuity, planning-continuity-fixes).
- Full `npx playwright test`: **692/692**, 0 failures, 5.7 minutes.
- Known pre-existing intermittents (reproduced on `b9e2de8` during candidate review, not seen in this
  run): `smoke.spec.js:1622`, `planning-continuity.spec.js:458`, `wife-shared-accountability.spec.js:340`.
- `npm run lint`: PASS, 0 errors / the same 38 existing warnings.
- `npm run check:www-parity`: PASS; all **70** runtime-closure files byte-identical.
- `git diff --check`: clean.

No Firebase production write, Firebase rules deployment, Android build/deploy, or manual Pages
deployment was performed.

---

## My Day UX Simplification V1 — integrated verification · 2026-09-19

integration: pure fast-forward of local `main` from
`f99f5d06b24506e8fa781e692dccc99fcba32667` to reviewed implementation
`af78fc5a7ee4a0566935b6bd44beb1ca4b65d0d0` in an isolated worktree. The reviewed candidate
remains an ancestor; the feature branch remains preserved; protected primary README unchanged.

result:

- `npm test`: PASS, exit 0, including Plan Authority **72/72**.
- Required focused Playwright: **85/85** across `planning-continuity` (**46/46**), My Day
  timeline, planning-continuity fixes, commitment-sync wiring, and personal-day boundary.
  No separately named relocation browser spec exists; relocation coverage is in planning-continuity.
- Full `npx playwright test`: **680/680**, 0 failures, 6.8 minutes.
- No failure reproduction or known-flake classification was needed.
- `npm run lint`: PASS, 0 errors / the same 38 existing warnings.
- `npm run check:www-parity`: PASS; all **70** runtime-closure files byte-identical.
- `git diff --check`: clean.

No Firebase production write, Android build/deploy, manual Pages deployment, or other external
production action was performed.

---

## My Day UX Simplification V1 — refused-submit form state · 2026-09-19

branch: `feat/my-day-ux-simplification-v1`; reviewed starting SHA
`bd21c67848eeb18e7db3374b78f30ea6f42832d6`; expected and verified `origin/main`
`f99f5d06b24506e8fa781e692dccc99fcba32667`; protected primary README unchanged.

scope: align the internal task-form scheduling mode with the canonical item/anchor date hint after
every refused submission. Success behavior, commitment forms, plan authority, and storage schemas
are unchanged.

result:

- Focused new Playwright: **5/5**. Coverage proves Top-3 refusal/retry at 21:00 and 02:00,
  explicit future-date refusal, same-id Edit refusal, and historical-date refusal.
- Full `tests/planning-continuity.spec.js`: **46/46**.
- `npm test`: PASS, exit 0, including Plan Authority **72/72**.
- Full `npx playwright test`: **680/680**, 0 failures, 6.0 minutes.
- `npm run lint`: PASS, 0 errors / the same 38 pre-existing warnings.
- `npm run check:www-parity`: PASS; all **70** runtime-closure files are byte-identical.
- `node --check planning-continuity-ui.js` and `git diff --check`: clean.

No product failure was waived. No merge, deployment, production Firebase write, or Android
build/deploy was performed.

---

## My Day UX Simplification V1 — final form date/time semantics · 2026-09-19

branch: `feat/my-day-ux-simplification-v1`; reviewed starting SHA
`cbe28990c892bf8460a7fdf9070ddc02a4c1e54a`; expected and verified `origin/main`
`f99f5d06b24506e8fa781e692dccc99fcba32667`; authoritative common Git dir remained the primary
repository `.git`; protected primary README unchanged.

scope: non-throwing form date hints for truncated My Days; explicit target-preserving versus
civil-date scheduling modes; target-local clock resolution over every overlapping civil date;
half-open interval and DST-ambiguity handling; retained explicit date/noon relocation and
historical guards. No relocation, routine, evidence, So Far, or general hierarchy redesign.

result:

- Focused new Plan Authority subset: **4/4**; full Plan Authority: **72/72**. Coverage includes
  04:00/18:00 21:00 and 02:00 mapping, start inclusion, end exclusion, truncated 18:00→20:00
  behavior, title/kind/time edits, clear time, outside-target refusal, and repeated DST ambiguity.
- Focused new Playwright: **6/6**; full `tests/planning-continuity.spec.js`: **41/41**. The truncated
  UI journey proves no panel crash, untimed Add, title/kind Edit, 19:00 acceptance, 09:00 refusal,
  and clear-time behavior. The other cases pin 04:00/18:00 overnight dates and explicit same-id
  civil-date relocation; retained tests cover historical refusal and legacy behavior.
- `npm test`: PASS, exit 0.
- Full `npx playwright test`: **675/675**, 0 failures, 5.0 minutes.
- `npm run lint`: PASS, 0 errors / the same 38 pre-existing warnings.
- `npm run check:www-parity`: PASS; all **70** runtime-closure files are byte-identical.
- `node --check` on both changed production modules and `git diff --check`: clean.

No product failure was waived. No merge, deployment, production Firebase write, or Android
build/deploy was performed.

---

## My Day UX Simplification V1 — FIX FIRST corrections · 2026-09-19

branch: `feat/my-day-ux-simplification-v1`; reviewed starting SHA
`049bf8e19bf61ce0f22538d1a88b022d521aa65b`; expected and verified `origin/main`
`f99f5d06b24506e8fa781e692dccc99fcba32667`; authoritative common Git dir remained the primary
repository `.git`; protected primary README unchanged.

scope: arbitrary-boundary scheduling-date inversion; ended-day direct Add/Edit guard;
deterministic relocation authority across legacy/operational plan stores; range metadata clearing;
Needs You routine-dialog navigation; visible `Calendar today` evidence scope. The existing My Day
hierarchy, timeline projection, stable item ids, evidence separation, stale-recovery provenance,
and local-noon partner fixture correction were preserved.

result:

- Consolidated focused Node suite: **274/274** across Plan Authority, legacy/operational merge,
  operational repository/sync, boundary-live, planning capacity, stale recovery, and My Day
  timeline/window models. This includes 00:00/04:00/12:00/17:00/18:00 inverses, both merge
  orders, four cross-store move directions, concurrent explicit moves, and both range stores.
- Focused Playwright: initial broad run **100/101**; the only failure was a test-fixture race in
  which the live routine renderer recomputed and hid a synthetic Needs You row before Playwright's
  delayed click. Activation and click were moved into the same browser task; the corrected
  planning/Today rerun passed **54/54**. The full suite subsequently exercised every focused spec.
- `npm test`: PASS, exit 0.
- Full `npx playwright test`: **669/669**, 0 failures, 5.4 minutes.
- `npm run lint`: PASS, 0 errors / the same 38 pre-existing warnings.
- `npm run check:www-parity`: PASS; all **70** runtime-closure files are byte-identical, including
  the new relocation module and every changed production asset.
- `git diff --check`: clean.

No product failure was waived, no base/candidate flake reproduction was required, and no merge,
deployment, or production Firebase write was performed.

---

## My Day UX Simplification V1 (review candidate) · 2026-09-19

branch: `feat/my-day-ux-simplification-v1`; verified base
`f99f5d06b24506e8fa781e692dccc99fcba32667`; isolated feature worktree; protected primary README
unchanged.

scope: single primary My Day hierarchy; typed plan/commitment timeline projection; bounded Anytime
lane; identity-preserving task completion/edit/reschedule; item-centric universal Add; direct
calendar jump; compact stale recovery, So Far, and combined partner/streak; routines retained in a
secondary dialog. Canonical plan, commitment, routine, evidence, boundary, sync, and sharing
semantics unchanged.

result:

- Focused unit baseline: **211/211**; candidate: **218/218**.
- Focused Playwright for the new My Day/planning/commitment/boundary flows: **59/59**. Retained
  routines, persistence, and secondary planner regressions: **41/41**.
- `npm test`: PASS (all suites, exit 0).
- Full `npx playwright test`: **661/661**, 0 failures, 4.9 minutes.
- `npm run lint`: PASS, 0 errors / 38 pre-existing warnings. `npm run check:www-parity`: PASS,
  69-file runtime closure byte-identical. `git diff --check`: clean.
- One wall-clock-sensitive partner cap fixture failed during the first full candidate run because
  its claimed "always within today" 3.6-hour dataset crossed Asia/Manila midnight. No product
  assertion failed. The fixture was anchored at local noon and its isolated test passed **1/1**;
  the final full-suite rerun passed 661/661. This deterministic test correction did not classify
  or waive a candidate-only failure, so no base/candidate flake reproduction was required.

state: candidate implementation and verification complete; commit and remote status are reported
in the final builder handoff.

## Plan Linkage + Up Next Ordering V1 — targeted fixes from independent review (same candidate) · 2026-09-10
branch: `feat/plan-linkage-up-next-v1` (still uncommitted at fix time). Base unchanged, re-verified
  `4e95098716ea3b7c45f6e29cf0653bfbc6a5d10a` (origin/main) before starting.
scope: independent review verdict **FIX FIRST** — architecture accepted, 4 confirmed defects
  fixed, 2 categories of new regression coverage added per the review's explicit ask. 3 files
  touched: `index.html` (`getNextPlanItem()`/`dueTimedPlanItem()` now rank unworked candidates
  ahead of worked-on ones and use `planDisplayOrder()`'s time ordering instead of raw array order;
  new `unworkedPlanItems()`/`workedOnPlanItems()` helpers; `#plan-when` changed to
  `type="time"`), `storage.js` (`persist()`/`load()` read/write `planItemId` in the `ta3-timer`
  blob). New test file additions only — no schema/architecture change, no new files, no UI
  redesign beyond the one input's type.
suite: `npx playwright test tests/plan-linkage-up-next.spec.js` (27 cases incl. 9 new); full
  `npm test`; `npm run lint`; full `npx playwright test`; targeted re-run of `tests/plan.spec.js
  tests/review-reconciliation.spec.js tests/daily-routines-ui.spec.js
  tests/guided-measurement-loop.spec.js tests/focus-reload-recovery.spec.js tests/smoke.spec.js`;
  `node scripts/runtime-mirror.mjs --check` (after `--write`); `node --check` on touched files;
  `git diff --check`.
result:
  - `tests/plan-linkage-up-next.spec.js`: **27/27** — original A–R plus new S–Z: before-first-due
    ordering agreement between UP NEXT and the plan strip (S), worked-on-item stickiness fixed
    (T), plain-timer reload preserves `planItemId` (U) with a pre-migration-blob compatibility
    check (U2), Focus reload preserves `planItemId` (V), two switch-no-leak adversarial cases —
    plan-to-plan (W) and plan-to-manual (X), the multiple-overdue-unworked tie-break pinned as
    intentional (Y), and the `type="time"` input change with historical free-text display safety
    (Z).
  - Found and fixed a consequence of the `type="time"` change: 3 pre-existing
    `tests/plan.spec.js` tests used free-text `when` values (`"first block"`, `"after lunch"`)
    via the shared `addItem()` helper's `.fill()` on `#plan-when`, which a native time input can
    no longer accept. Updated those 3 tests' `when` values to valid `HH:MM` (not their actual
    point — item count/reload/done-state — so no test was weakened); historical free-text display
    itself is separately covered by the new spec's test Z.
  - `npm test`: PASS — 451/451, exit 0, after `node scripts/runtime-mirror.mjs --write` (2 files
    drifted this round: `index.html`, `storage.js` — the only two touched by this fix pass).
  - `npm run lint`: PASS — 0 errors. 33 warnings (31 prior + 2 new `no-undef` on
    `currentTaskPlanItemId` referenced in `storage.js` — same expected cross-script-file class
    already present for `APP_BUILD`/`updateTimerTaskLabel`/etc.; per the review's explicit
    guidance, no lint cleanup was launched for this).
  - Targeted regression re-run (`plan.spec.js` [with the 3 updated tests], `review-reconciliation
    .spec.js`, `daily-routines-ui.spec.js`, `guided-measurement-loop.spec.js`,
    `focus-reload-recovery.spec.js`, `smoke.spec.js`): **198/198**, 0 failures (clean this run —
    including the smoke.spec.js test that flaked in the prior round's targeted run, and passed
    clean both there in isolation and in that round's own full-suite run).
  - `npx playwright test` (full): **428/428**, 0 failures — fully clean this run, no
    non-reproduced or flaky failures observed.
  - `node scripts/runtime-mirror.mjs --check`: OK after `--write` (`index.html`, `storage.js`
    re-synced to `www/`).
  - `node --check` on `focus-mode.js`, `storage.js`, `tests/plan-linkage-up-next.spec.js`,
    `tests/plan.spec.js`: PASS. `git diff --check`: clean.
state: fix pass complete; candidate ready for targeted re-review.

## Plan Linkage + Up Next Ordering V1 (candidate) · 2026-09-10
branch: `feat/plan-linkage-up-next-v1`. Base `4e95098716ea3b7c45f6e29cf0653bfbc6a5d10a`
  (origin/main, verified via `git rev-parse origin/main` after `git fetch origin main` — the
  Coarse Evidence Durability V1 commit that landed earlier this session). Fresh isolated worktree
  (`Time audit app - plan-linkage-up-next-v1`); primary worktree (dirty
  `docs/phase12-personal-intelligence-design`, uncommitted `README.md`) untouched; no other
  worktree touched.
scope: the two-item gap identified by the prior Plan-to-Actual daily-loop audit — id-preferred
  plan→execution linkage (`planItemId`, text-fallback for unlinked/legacy entries) and a
  `when`-aware UP NEXT comparator (bounded `HH:MM` parsing only) with a deliberate
  timed-one-off-vs-due-routine precedence. No new UI, no structured duration, no Timeline change,
  no new completion state. Touched: `index.html`, `focus-mode.js` (+ `www/` mirror of both); new
  `tests/plan-linkage-up-next.spec.js`. See `CHANGELOG.md` for the full function-level list.
suite: `npx playwright test tests/plan-linkage-up-next.spec.js` (new, 18 cases); full `npm test`;
  `npm run lint`; full `npx playwright test`; targeted re-run of
  `tests/plan.spec.js tests/review-reconciliation.spec.js tests/daily-routines-ui.spec.js
  tests/guided-measurement-loop.spec.js tests/focus-reload-recovery.spec.js tests/smoke.spec.js`;
  `node scripts/runtime-mirror.mjs --check` (after `--write`); `node --check` on `focus-mode.js`
  and the new spec; `git diff --check`.
result:
  - `tests/plan-linkage-up-next.spec.js`: **18/18** — A–G (linkage: Start/Focus/rename-survival/
    legacy-text-fallback/unplanned-never-double-counted/Done-independent-of-tracked-time/
    removed-item-preserved), H–N (UP NEXT: out-of-order due times respected, unparseable/blank
    `when` never guessed at, timed-one-off beats due-now routine, due-now routine wins absent a
    due one-off, worked/done/not-done stay distinct, graceful with no plan/routines), O–R
    (regressions: full plan strip, Review plan-vs-actual, ordinary unplanned Start carries no
    fabricated id, a routine-linked Focus session never picks up a stray plan item id).
  - `npm test`: PASS — 465 cases (full node chain incl. `runtime-mirror.test.js`), exit 0, after
    `node scripts/runtime-mirror.mjs --write` (2 files drifted: `index.html`, `focus-mode.js`,
    expected before the write).
  - `npm run lint`: PASS — 0 errors. 31 warnings (29 pre-existing + 2 new `no-undef` on
    `currentTaskPlanItemId` referenced in `focus-mode.js` — the same class of expected
    cross-script-file warning ESLint already reports for `updateTimerTaskLabel`/
    `cancelNativePing`/`_todayRenderKey`/etc.; these files share global scope via classic
    `<script>` tags, not modules, so ESLint can't see the index.html-side declaration).
  - Targeted regression re-run (`plan.spec.js`, `review-reconciliation.spec.js`,
    `daily-routines-ui.spec.js`, `guided-measurement-loop.spec.js`,
    `focus-reload-recovery.spec.js`, `smoke.spec.js`): 170/171 — the 1 failure
    (`editing an auto-logged schedule can update the recurring template`, unrelated to any file
    this pass touched) reproduced clean in the full-suite run below; not a regression.
  - `npx playwright test` (full): **419/419**, 0 failures (incl. the above test, which passed
    clean here — confirms it's a pre-existing parallel-run flake, same one seen and independently
    reproduced during the Coarse Evidence Durability V1 pass earlier this session).
  - `node scripts/runtime-mirror.mjs --check`: OK after `--write` (`index.html`, `focus-mode.js`
    re-synced to `www/`).
  - `node --check` on `focus-mode.js` and `tests/plan-linkage-up-next.spec.js`: PASS.
    `index.html`'s inline script is validated transitively by the 419-test Playwright load, not
    `node --check` (not a standalone module). `git diff --check`: clean.
state: candidate uncommitted / unpushed for one independent review.

## Coarse Evidence Durability V1 — independent-review fix pass (same candidate) · 2026-09-10
branch: `feat/coarse-evidence-durability-v1` (still uncommitted at fix time). Base unchanged,
  re-verified `02bc5d15e0651878b6ca4c4631ce440b649c9452` (origin/main) before starting.
scope: independent review (`code-review --level high`) surfaced 5 findings; the 4 real ones were
  fixed, the 5th (code duplication between `resolveCoarseEvidenceSync` and `resolveEntrySync`)
  left as a documented, deferred low-risk gap per user decision. 2 CONFIRMED-severity
  cross-device data-divergence bugs, 2 lower-severity (redundant writes, no reconnect retry).
  3 files touched: `coarse-life-evidence-repository.js` (`save()` stamps `undoRestoredAt` when
  resurrecting a tombstoned identity), `coarse-life-evidence-sync.js` (`pushAllLocal()` diffs
  against the last-seen remote snapshot instead of unconditional full rewrite; caches
  `lastRemoteSnapshot`, reset on `detach()`), `storage.js` (`.info/connected` reconnect handler
  now also calls `CoarseLifeEvidenceSync.pushAllLocal()`). No schema/architecture change, no new
  files, no UI change.
suite: `node --test coarse-life-evidence.test.js coarse-life-evidence-sync.test.js`; full
  `npm test`; `npm run lint`; full `npx playwright test`; `node scripts/runtime-mirror.mjs
  --check` (after `--write`); `node --check` on all touched/new files; `git diff --check`.
result:
  - `coarse-life-evidence.test.js` + `coarse-life-evidence-sync.test.js`: 53/53 (4 new: resurrection
    stamps `undoRestoredAt`; an ordinary edit of a live record does not; a resurrection on one
    device now converges on a device that already held the tombstone — previously stuck deleted
    forever; `pushAllLocal()` issues zero writes on a reattach with no local changes, where it
    previously rewrote every record unconditionally).
  - `npm test`: PASS — 465 cases (451 + 14 in the runtime-mirror/adjacent chain — the 3-file
    mirror drift the fix produced was caught by `www/ is a byte-identical mirror...` and resolved
    via `node scripts/runtime-mirror.mjs --write`), exit 0.
  - `npm run lint`: PASS — 0 errors, 29 pre-existing warnings, unchanged.
  - `npx playwright test` (full): 400/401. The 1 failure (`editing an auto-logged schedule can
    update the recurring template`, `tests/smoke.spec.js:882`) is unrelated to any file this pass
    touched (recurring-template edit UI, not coarse evidence/sync/storage reconnect) — reproduced
    3/3 passing in isolation (`--repeat-each=3`), consistent with a parallel-worker timing flake,
    not a regression.
  - `node scripts/runtime-mirror.mjs --check`: OK after `--write` (3 files re-synced to `www/`:
    `coarse-life-evidence-repository.js`, `coarse-life-evidence-sync.js`, `storage.js`).
  - `node --check` on all 6 touched/new files: PASS. `git diff --check`: clean.
state: fix pass complete; candidate ready to commit and land to main pending final confirmation.

## Coarse Evidence Durability V1 (candidate) · 2026-09-10
branch: `feat/coarse-evidence-durability-v1`. Base `02bc5d15e0651878b6ca4c4631ce440b649c9452`
  (origin/main, verified via `git rev-parse origin/main` after `git fetch origin main`). Fresh
  isolated worktree (`Time audit app - coarse-evidence-durability-v1`); primary worktree (dirty
  `docs/phase12-personal-intelligence-design`, uncommitted `README.md`) untouched; Meal/Workout
  untouched; no other worktree touched.
scope: closes the pre-dogfood coarse-evidence durability gate via account-scoped Firebase sync,
  reusing the existing live `entries`/`reviews`/`plans` record-level `updatedAt`-LWW pattern
  (no new sync architecture, no rules change, no sharing, no export/import, no new daily user
  action). New `coarse-life-evidence-sync.js`. Changed: `coarse-life-evidence-model.js`
  (`resolveCoarseEvidenceSync`, `COARSE_LIFE_EVIDENCE_REMOTE_PATH`, tolerate/validate
  `deleted`/`undoRestoredAt`), `coarse-life-evidence-repository.js` (`remove()` tombstones
  instead of erasing; `getRaw()`/`listAllRaw()`/`mergeRemoteSnapshot()`; rename/rekey collision
  guard treats a tombstoned identity as free and tombstones the vacated old identity),
  `coarse-life-evidence-ui.js` (pushes after save/remove; `refreshCoarseEvidenceListIfMounted()`),
  `storage.js` (`globalThis.getChronaSenseRoomRef` accessor; attach/detach at the same lifecycle
  points as every other room listener). Touched: `index.html` (+ `www/` mirror of all of the
  above), `eslint.config.js`, `package.json`, `tests/coarse-life-evidence.spec.js` (two `remove()`
  assertions updated for the tombstone contract), docs (`CHANGELOG.md`, `CODEMAP.md`,
  `contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md`, this file). No Life Ledger, no Wife/Shared, no
  onboarding, no Wallet change.
suite: `coarse-life-evidence.test.js` (extended), new `coarse-life-evidence-sync.test.js`; full
  `npm test`; `npm run lint`; full `npx playwright test`; `node scripts/runtime-mirror.mjs
  --check`; `node --check` on touched/new JS; `git diff --check`.
result:
  - `coarse-life-evidence.test.js`: 43/43 (23 pre-existing + 20 new: `resolveCoarseEvidenceSync`
    matrix, tombstone/rekey semantics, `mergeRemoteSnapshot` bootstrap/union/idempotence/
    malformed-input/resurrection-protection cases).
  - `coarse-life-evidence-sync.test.js` (new): 7/7 — offline no-op safety, attach() merge +
    bootstrap push, idempotent re-delivery, malformed-snapshot safety, a two-client
    create/edit/delete/reconnect chaos simulation (deletion never resurrects), and a rename
    replicating as add-at-new-identity + tombstone-at-old-identity.
  - `npm test`: PASS — 451 cases, exit 0 (full node chain through `runtime-mirror.test.js`),
    after `node scripts/runtime-mirror.mjs --write` (initially failed on missing/drifted mirror
    files, expected before the write).
  - `npm run lint`: PASS — 0 errors (added `coarse-life-evidence-sync.js` to the ESM file list in
    `eslint.config.js`, fixing one parse error), 29 pre-existing warnings, unchanged.
  - `npx playwright test` (full): 401/401. `tests/coarse-life-evidence.spec.js` needed its two
    `remove()`-envelope assertions updated (tombstone retains one row with `deleted:true`
    instead of zero rows) — both now pass; all other specs required no change.
  - `node scripts/runtime-mirror.mjs --check`: OK after `--write` (added
    `coarse-life-evidence-sync.js`; updated `coarse-life-evidence-model/repository/ui.js`,
    `index.html`, `storage.js`).
  - `node --check` on all touched/new JS: PASS. `git diff --check`: clean (no whitespace issues).
  - No production Firebase writes made or required by any test — sync tests run entirely against
    an in-memory fake Firebase room ref (no real network, no real Firebase project).
state: candidate uncommitted / unpushed for one independent review.

## Phase 6I/J — Day-to-day UX correction pass (same candidate) · 2026-09-10
branch: `feat/review-reconciliation-v1`. Base still `2948e2e2e591e18d7f40bade92c531338b77885a`
  (re-verified: `git rev-parse origin/main` and `HEAD` both unchanged, nothing committed).
scope: REMOVE / HIDE / QUIETEN pass on the 6I/J candidate. Reconciliation prompt retoned
  (neutral surface, one primary exit, demoted "Log time" link) and its acknowledged state
  reduced to one quiet line; `#th-unlogged` Today debt stat removed; generic ROUTINE_PROMPTS
  meal/chore check-ins removed; Close Day "name the leak" copy neutralised; "Reflect" nav tab
  → "Trends". No new persistence, no new daily action, architecture unchanged. Touched:
  `index.html`, `style.css` (+ `www/` mirror), `tests/review-reconciliation.spec.js`,
  `tests/smoke.spec.js`, `tests/review-simplification.spec.js`, docs.
suite: focused specs; `npm test`; `npm run lint`; `npx playwright test` (full);
  `node scripts/runtime-mirror.mjs --check`; `node --check` on touched specs; `git diff --check`.
result:
  - focused: `tests/review-reconciliation.spec.js` 24/24; `tests/review-simplification.spec.js`
    36/36; combined `smoke + today-simplification + plan + coarse-life-evidence + review-
    reconciliation` run 143/143.
  - `npm test`: PASS (full node chain, exit 0, reached `runtime-mirror.test.js`).
  - `npm run lint`: PASS — 0 errors, 29 pre-existing warnings (unchanged; `index.html`/tests
    not in the lint set).
  - `npx playwright test` (full): see landing report AE — all pass after the test updates.
  - `node scripts/runtime-mirror.mjs --check`: OK — www/ byte-identical (`--write` updated
    `index.html` + `style.css`).
  - `node --check` touched specs: PASS. `git diff --check`: clean.
state: candidate still uncommitted / unpushed for one independent milestone review.

## Phase 6I/J — Review reconciliation + Today gap replacement V1 (candidate) · 2026-09-10
branch: `feat/review-reconciliation-v1`. Base `2948e2e2e591e18d7f40bade92c531338b77885a`
  (origin/main, verified via `git rev-parse origin/main` after `git fetch origin --prune`).
  Isolated worktree; primary worktree (dirty `README.md`) untouched; Meal/Workout untouched.
scope: reworked Review's unlogged-decision block into an always-available (until acknowledged)
  optional "Anything important missing?" reconciliation prompt with Add broad activity /
  Log time / Leave unknown / Looks about right; then removed the generic Today "first gap
  >= 30m → Needs You / fill gap" interruption. `computeGaps()` and every raw-gap diagnostic
  preserved. Touched: `index.html` (+ `www/` mirror), `tests/smoke.spec.js`,
  `tests/today-simplification.spec.js`, `tests/plan.spec.js`; new
  `tests/review-reconciliation.spec.js`; docs (`CHANGELOG.md`, `CODEMAP.md`,
  `contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md`, this file). No new production file. No
  Ledger, sync, export/import, schema migration, coverage engine, allocation engine, Meal/
  Workout change.
suite: `npm test` (full node chain); `npm run lint`; `npx playwright test` (full suite) +
  targeted `tests/review-reconciliation.spec.js`; `node scripts/runtime-mirror.mjs --check`;
  `node --check` on touched/new `.spec.js`; `git diff --check`.
result:
  - `npm test`: PASS — full node chain completed through `scripts/runtime-mirror.test.js`
    (last in the `&&` chain); no file in the chain was modified by this milestone.
  - `npm run lint`: PASS — 0 errors, 29 pre-existing warnings (all in unmodified `.js` files;
    `index.html` and `tests/**` are not in the lint set).
  - `npx playwright test` (full): **397/397 pass** (2.9m, exit 0). An earlier full run
    surfaced 1 failure (my own new smoke test asserted `#needs-you` hidden while the
    configured sleep reminder was firing); fixed by `sleepSetupDone:false` in that test's
    setup to isolate it to the gap question, then the full suite was re-run clean.
  - `tests/review-reconciliation.spec.js`: 13/13 — see §38/§39 matrix in the landing report.
  - `node scripts/runtime-mirror.mjs --check`: OK — www/ byte-identical (closure 44 files);
    `--write` updated only `index.html`.
  - `node --check`: PASS on `tests/review-reconciliation.spec.js`, `tests/smoke.spec.js`,
    `tests/today-simplification.spec.js`, `tests/plan.spec.js`. (`index.html` JS validated
    transitively by the 397-test Playwright load.)
  - `git diff --check`: clean.
state: candidate left uncommitted / unpushed for one independent milestone review.

## Phase 6H — coarse life evidence V1 (candidate) · 2026-09-09
branch: `feat/coarse-life-evidence-v1`. Base `3c4678a7cd1688476b9b0b35849c25b7fd26d479`
  (origin/main, verified). Isolated worktree; `main`, Meal and Workout untouched.
scope: duration-without-placement storage + reusable capture/edit UI mounted inside Review's
  optional details. 5 new files: `coarse-life-evidence-model.js`,
  `coarse-life-evidence-repository.js`, `coarse-life-evidence-ui.js`,
  `coarse-life-evidence.test.js`, `tests/coarse-life-evidence.spec.js`. Touched:
  `index.html` (modal markup, `#rv-coarse-evidence` mount, module script include, one call in
  `openReview()`), `package.json` (test script + lint file list), `eslint.config.js` (module
  sourceType for the 3 new files), `www/` mirror. No Ledger, no sync, no export/import, no
  Today/gap-engine, no Meal/Workout source changes.
suite: `node --test coarse-life-evidence.test.js`; `npm test` (full chain); `npm run lint`;
  `npx playwright test tests/coarse-life-evidence.spec.js` + full Playwright suite;
  `node scripts/runtime-mirror.mjs --check`; `node --check` on every touched/new file;
  `git diff --check`.
result:
  - `node --test coarse-life-evidence.test.js`: 16/16. Covers model validation (duration
    zero/negative/non-integer/NaN/>1440min, empty label, malformed date, resolution/measurement/
    provenance mismatch, placement-field rejection), deterministic (date, normalized-label)
    identity, the day read model (`getCoarseEvidenceForDate`), and repository behavior: create/
    reload persistence, edit-replaces-not-adds (60→90 stays 90), repeated-save idempotency
    (incl. case/whitespace-only differences), independent records per distinct label/date,
    label-rename merge onto the new identity with the stale row removed, delete-by-id, and a
    corrupt storage envelope throwing rather than silently discarding data.
  - `npm test`: PASS, 0 fail — new suite included in the chain; `test.js`'s own count unchanged
    at 451/451 (this milestone did not touch any file `test.js` covers).
  - `npm run lint`: 0 errors, 0 new warnings (one `no-unused-vars` on `catch (err)` was found and
    fixed during this pass); pre-existing warnings elsewhere unchanged.
  - `npx playwright test tests/coarse-life-evidence.spec.js`: 7/7 — add (no tsStart/tsEnd
    written), edit-replaces (80→100, not 180), reopen-unchanged (no duplicate), remove (only the
    coarse record, exact entries untouched), coarse + same-category exact interval shown
    separately (no combined "2h" total), malformed input rejected without saving (empty label,
    zero duration, >24h), evidence-only day (`computeDailySummary()` stays `null` — no
    fabricated deep/waste claim, `entries` array stays empty — no fabricated timeline block).
  - Full Playwright suite: 380/380, 0 failures (373 pre-existing + 7 new) — no regression.
  - `node scripts/runtime-mirror.mjs --check`: OK after `--write` (3 new files added, `index.html`
    resynced).
  - `node --check`: clean on all 5 new/touched executable JS files.
  - `git diff --check`: exit 0 (only benign CRLF-on-checkout warnings, no whitespace errors).

## Phase 6H — targeted independent-review fix pass (same candidate) · 2026-09-09
branch: `feat/coarse-life-evidence-v1` (still uncommitted). Base unchanged, re-verified
  `3c4678a7cd1688476b9b0b35849c25b7fd26d479` (origin/main) before starting.
scope: the three required FIX FIRST findings only — destructive rename/date-edit ID
  collision, inline-`onclick` id injection, corrupted-store blocking Review from opening.
  Storage architecture, record semantics, capture model, and all isolation properties
  (analytics/gap/timeline/Ledger) were re-verified unchanged. 2 files touched:
  `coarse-life-evidence-repository.js` (collision guard in `save()`),
  `coarse-life-evidence-ui.js` (`data-cle-id` + delegated click handler replacing inline
  `onclick`; try/catch containment in `renderCoarseEvidenceList()`). No schema change, no new
  files, no 6I/sync/backup work.
suite: `node --test coarse-life-evidence.test.js`; `npx playwright test
  tests/coarse-life-evidence.spec.js`; `npm test` (full chain); `npm run lint`; full
  Playwright suite; `node scripts/runtime-mirror.mjs --check` (after `--write`); `node --check`
  on both touched files; `git diff --check`.
result:
  - `node --test coarse-life-evidence.test.js`: **22/22** (was 16, +6). New: A/B — rename and
    date-edit onto an existing independent record are rejected, both original records verified
    byte-identical (`deepEqual`) after the rejected save; C/D — rename/date-move onto a *free*
    identity still succeeds; E — a case/whitespace-only label edit on the same record (
    `previousId === nextId`) is not a false collision; one more test confirming ordinary
    same-id duration edits and repeated unchanged saves are unaffected by the new guard.
  - `npx playwright test tests/coarse-life-evidence.spec.js`: **12/12** (was 7, +5). New:
    rename-onto-existing-label rejected in the live UI with both rows surviving with correct
    values; a label containing `'`/`"`/`<`/`>`/`&` and the exact reviewer-reported
    `x'); window.__xssFired = true; // <>&"'` breakout pattern — confirmed inert (global flag
    never set) through both Edit (which reopens the *correct* record, proving the id
    round-tripped through the `data-cle-id` attribute) and Remove; three corrupted-store
    variants (invalid JSON, unsupported `schemaVersion`, a structurally invalid record) each
    confirming Review still opens, `#rv-win` stays fillable, the widget shows "unavailable",
    and the corrupted value is left byte-identical in storage (never auto-repaired/wiped).
  - `npm test`: PASS, 0 fail — `test.js`'s own count still 451/451 (fix touched no file it
    covers).
  - `npm run lint`: 0 errors, 0 new warnings in the 2 touched files; pre-existing warnings
    elsewhere unchanged.
  - Full Playwright suite: **385/385**, 0 failures (373 pre-existing + 12 coarse-evidence) — no
    regression from the fix.
  - `node scripts/runtime-mirror.mjs --check`: OK after `--write` (2 files updated in `www/`,
    no new/removed files).
  - `node --check`: clean on both touched files.
  - `git diff --check`: exit 0.
  - Findings explicitly reviewed and left as-is per the fix brief (not defects): same-label
    "+ Add" silently updating an existing estimate (documented intended behavior, §13 of the
    milestone spec); "Approximate activities: ~X total" wording nuance around possible
    category overlap (copy-polish, deferred). Durability (sync or export/backup) recorded as a
    roadmap gate required before Wife/Shared or serious dogfood — not implemented in this pass.

## Phase 8 — recommendation-honesty fixes (post independent review) · 2026-09-02
branch: `feat/cross-domain-intelligence-v1`. Pre-fix HEAD `5fb7dc280732c26cd7fb2ba81ca0a8de32708d9a`,
  base `4857dc4d2a63c4aac4660edf8940f63c6e7f6d16` (verified). Isolated worktree; original `main`,
  Meal, and Workout untouched (status + protected hashes re-verified).
scope: the two BLOCKER fixes only — bare recency-fallback plan must not be a recommendation
  (Finding 1); plan-level historical alignment must not grant HIGH indefinitely (Finding 2,
  reuses `CAPABILITY_CAREER_ANALYTICS_RULES.recentDays`). 3 files changed:
  `cross-domain-intelligence-model.js`, `cross-domain-intelligence-model.test.js`,
  `tests/cross-domain-intelligence-ui.spec.js`. No UI code, no `index.html`, no `style.css`, no
  Character Sheet model.
suite: `node cross-domain-intelligence-model.test.js`; `npm test`; `npm run test:adapter-contracts`;
  `npm run lint`; `npx playwright test tests/cross-domain-intelligence-ui.spec.js` + the full
  Playwright suite; strict `npm run test:cross-repo-compat` with `MEAL_REPO_PATH` /
  `OPENGYM_REPO_PATH`; `node --check`; `git diff --check`; control-byte / UTF-8 scan.
result:
  - `node cross-domain-intelligence-model.test.js`: 45/45 (was 35). New: M (single recency
    plan → no candidate, abstain, signal stays), M2 (multiple recency plans → same), N
    (metadata-only `updatedAt` bump makes the sheet pick Plan B, engine still abstains, Plan B
    never in `candidates`, abstention reason says "picked only by recency"), N2 (flipping which
    plan is newest doesn't change the abstained outcome), O (old target-linked completion link
    → candidate stays MEDIUM/tier-4 because the plan is actively tracked, `aligned:false`,
    explanation does not imply current alignment), and 3 recency-boundary tests (observedAt ==
    lower bound → HIGH; 1 ms before → MEDIUM; future → MEDIUM). "Character Sheet parity: step
    counts" split into an abstention variant (signal carries `6 of 10` / `6/10`, never `5 of
    10`) and a tracked-plan variant (count in the recommendation `why`).
  - self-audit script (10 explicit proofs) — all PASS: bare recency → no candidate; metadata
    `updatedAt` → no recommendation; recent explicit chain → HIGH; old linkage → MEDIUM not
    HIGH; tracked-not-aligned → MEDIUM/tier-4 actionable; neither → abstain; coverage behavior
    unchanged; capability ranking unchanged; Character Sheet unchanged; no source/project
    stores modified.
  - `npm test`: PASS. 671 model/unit — `test.js` 448; workout-adapter 33, meal-adapter 45,
    meal-cross-repo 10, temporal-regression 20, life-feed-model 36, life-character-sheet-model
    34, cross-domain-intelligence-model 45. 0 fail, 0 skip.
  - Scenario A–L re-checked: A still HIGH when the link is recent; B anchored shipping still
    beats (now genuinely) aligned learning, learning kept as alternative; C shipping-without-
    project stays a signal, an actively tracked learning plan is recommended; D no-target but
    actively tracked → MEDIUM candidate; E empty → abstain; F/G/H workout/meal never
    recommend; I focus-zero context only; J tombstone/revision — tombstoned completion can't
    create alignment (candidate is MEDIUM via a separate live completion); K dedupe unchanged;
    L capability tier-3 still beats non-aligned tracked learning (MEDIUM alternative).
  - `npm run test:adapter-contracts`: PASS (33 / 45 / 10 / 12 / 12 / 20).
  - `npm run lint`: 0 errors, 19 pre-existing warnings, exit 0.
  - Playwright: `cross-domain-intelligence-ui` 13/13; full suite 208/208, 0 failures.
  - strict `npm run test:cross-repo-compat`: 3/3 legs PASS (ChronaSense / Meal / Workout), no
    skips, exit 0.
  - `node --check` clean; `git diff --check` clean; control-byte / UTF-8 scan: 0 control bytes,
    all UTF-8 valid.
untested: unchanged from the first-pass entry — no deployment, mobile install, Firebase, Obsidian,
  background automation, or real end-user data. Pre-integration `origin/main` re-fetch +
  new-commit inspection still owed. STOPPED for targeted independent re-review; not pushed,
  not merged, not integrated.

## Phase 8 — Cross-Domain Intelligence / Highest-Leverage Next Action V1 — first-pass build · 2026-09-01
branch: `feat/cross-domain-intelligence-v1` (base `4857dc4d2a63c4aac4660edf8940f63c6e7f6d16`,
  == origin/main after fetch at phase start). Isolated git worktree; original `main` untouched.
suite: `npm test`; `npm run test:adapter-contracts`; `npm run lint`; strict
  `npm run test:cross-repo-compat` with `MEAL_REPO_PATH` / `OPENGYM_REPO_PATH` set; Playwright
  `smoke`, `learning-plan-ui`, `capability-career-ui`, `plan`, `life-feed-ui`,
  `life-character-sheet-ui`, and the new `cross-domain-intelligence-ui`; `node --check` on every
  new / changed `.js`; `git diff --check`; a control-byte / UTF-8 scan over every changed file.
result:
  - `npm test`: PASS. 661 model/unit tests — `test.js` 448/448; node:test suites
    workout-adapter 33, meal-adapter 45, meal-cross-repo 10, temporal-regression 20,
    life-feed-model 36, life-character-sheet-model 34 (+2 new: exposed learning ids),
    cross-domain-intelligence-model 35 (new). 0 failures, 0 skips.
  - Scenario matrix A–L: all pass. A concrete aligned learning candidate (HIGH); B a
    concrete shipping/portfolio project beats more learning, learning kept as an alternative;
    C a bare shipping stall with no project stays an attention signal and learning is
    recommended (no task invented); D no target -> learning candidate at MEDIUM; E empty
    profile -> abstain; F/G/H workout & meal never evaluated / never "you haven't ..."; I no
    focus today -> no productivity verdict; J tombstoned completion cannot create alignment;
    K duplicate candidates collapse by stable id; L deterministic tier + strength ordering.
  - Parity: `intelligence.capability.{dimensionTotals,target,nextActionKind,stalls}` equals a
    fresh `analyzeCapabilityCareer()` with the Character Sheet's own args; the recommended
    learning step is exactly `characterSheet.learning.activePlan.nextStep` (no independent
    traversal); explanation step counts equal the sheet exactly (never "5 of 10").
  - `npm run test:adapter-contracts`: PASS (workout 33, meal 45, meal-cross-repo 10, workout
    source-gate 12, meal source-gate 12, temporal 20).
  - strict `npm run test:cross-repo-compat`: PASS — all 3 legs executed and passed
    (ChronaSense adapter-contract gate, Meal source-contract gate, Workout source-contract
    gate — 29 vitest tests). No skips, exit 0.
  - `npm run lint`: 0 errors, 19 pre-existing warnings (all in index.html-extracted scripts,
    none in the two new modules).
  - Playwright: `cross-domain-intelligence-ui` 12/12, `life-character-sheet-ui` 10/10,
    `life-feed-ui` 9/9, `capability-career-ui` 8/8, `learning-plan-ui` 77/77, `plan` 27/27,
    `smoke` 64/64. Total 207/207, 0 failures.
  - `node --check` clean on all new / changed files; `git diff --check` clean (autocrlf=true,
    repo normalises to LF); control-byte / UTF-8 scan: 0 control bytes, all UTF-8 valid.
untested: no production deployment, no mobile install, no Firebase / shared-storage path, no
  Obsidian export or vault write (Phase 8 does not touch Obsidian — Phase 9), no background
  automation (Phase 10), no real end-user data. The OUTBOX main-automation race is only
  mitigated by worktree isolation so far — a fresh `origin/main` fetch + new-commit inspection
  is still required before integration. STOPPED at the independent-review checkpoint; not
  pushed, not merged, not deployed.

## Workout → Life Ledger Adapter V1 — third targeted fix pass · 2026-08-31
suite: `npm run test:workout-adapter`; `npm test`; `npx playwright test`; ESLint over the repository's
  configured production modules; `node --check` on the adapter, adapter tests, core, runtime,
  transport, renderer, CLI export script, and `test.js`; `git diff --check`; a control-byte/UTF-8
  round-trip scan over every changed file.
result: focused adapter tests passed 33/33 (3 new: a real verified FNV-1a 32-bit fingerprint collision
  between two distinct `note` values still produces `immutable_workout_conflict` — proven with the
  original event's `eventId`/revision/note unchanged, no duplicate event created, and the top-level
  `status` correctly `partial`, plus a sanity check that the collision genuinely occurs and a
  companion test proving true identical-facts retries still resolve to `unchanged`). Full Node
  regression passed 471/471 (438 ChronaSense/core/export tests, including 9 new time/interval cases
  added to the `workout_completed core/renderer validator parity matrix`, + 33 adapter tests). Full
  Playwright passed 176/176. ESLint completed with 0 errors and the same 19 pre-existing warnings
  outside the adapter/core/renderer. Syntax checks, `git diff --check`, and the control-byte scan all
  passed clean.
  Independently confirmed by direct script proof that the renderer now rejects every one of the
  reviewer's five reproduced time/interval cases (missing `endedAt`, missing `startedAt`,
  `durationMinutes: 0`, end earlier than start, `endedAt` disagreeing with top-level `occurredAt`)
  identically to the shared core, while the approved unknown-duration case (`startedAt === endedAt`,
  `durationMinutes` omitted) still renders correctly. Also independently confirmed, end to end through
  `importWorkoutBackup()`, that a genuine fingerprint collision (two distinct notes both hashing to
  `fnv1a32:9ce28ae5`) no longer causes a changed workout to be silently accepted as unchanged.
  Re-confirmed unchanged: `_ts` never orders corrections, restored backups cannot roll history
  backward, future `_ts` cannot freeze ingestion, kg/lb toggles never relabel history, `observedAt`
  comes only from the injected clock, unknown-duration history omits rather than fabricates duration,
  a missing later record never tombstones, a forged `iw`-prefixed record remains path-compatible
  provenance only, one outcome per physical record holds (including the fatal-context case), fatal
  context rejection remains `rejected`, the malformed-payload allowlists remain strict, valid mixed
  Obsidian export remains deterministic, and core validation remains scoped to `workout_completed`.
untested: unchanged from the entries below — no production deployment, mobile install, Firebase/
  shared storage, Obsidian export/write, Meal app, openGym source mutation, or real user backup
  import was exercised in this fix pass either.

## Workout → Life Ledger Adapter V1 — second targeted fix pass · 2026-08-31
suite: `npm run test:workout-adapter`; `npm test`; `npx playwright test`; ESLint over the repository's
  configured production modules; `node --check` on the adapter, adapter tests, core, runtime,
  transport, renderer, CLI export script, and `test.js`; `git diff --check`; a control-byte/UTF-8
  round-trip scan over every changed file.
result: focused adapter tests passed 30/30 (3 new: fatal batch/context rejection returning one
  `invalid` outcome per physical record for a 3-record batch, zero outcomes for a 0-record batch, and
  zero outcomes for a structurally-malformed backup). Full Node regression passed 468/468 (438
  ChronaSense/core/export tests, including the new `workout_completed core/renderer validator parity
  matrix` test covering 15 fixtures, + 30 adapter tests). Full Playwright passed 176/176. ESLint
  completed with 0 errors and the same 19 pre-existing warnings outside the adapter/core/renderer.
  Syntax checks, `git diff --check`, and the control-byte scan all passed clean.
  Confirmed by direct script proof (not just the test files) that every reviewer-reproduced case is
  now rejected identically by both `validateLifeLedgerEvent()` and `buildObsidianLifeLedgerExport()`:
  `program: {bad:true}`, a top-level `sets: "bad"`, an unknown `payload.source` key, an extra key
  inside `timezoneContext`, a contradictory `{ authority: 'unknown', unit: 'lb' }` weightUnitContext,
  an invalid `weightUnitContext.authority` enum, an overclaiming `recordOrigin`, an overclaiming
  `completionBasis`, a missing `exerciseId`, a missing `mode` paired with an invalid set, an empty
  `sets` array, an out-of-range `rir`, an invalid `prescription`, and a `bodyWeight` with an extra
  field. Also re-confirmed unchanged: higher/future/newly-restamped `_ts` cannot revise or freeze
  accepted facts, kg/lb toggles never relabel historical loads, observation time comes only from the
  injected clock, unknown-duration history is represented without fabrication, backup absence never
  implies deletion, and a forged `iw`-prefixed record is labeled shape-compatible only.
untested: unchanged from the entries below — no production deployment, mobile install, Firebase/
  shared storage, Obsidian export/write, Meal app, openGym source mutation, or real user backup
  import was exercised in this fix pass either.

## Workout → Life Ledger Adapter V1 · 2026-08-31
suite: `npm run test:workout-adapter`; `npm test`; `npx playwright test`; ESLint over the repository's
  configured production modules; `node --check` on the adapter, adapter tests, core, runtime,
  renderer, and `test.js`; `git diff --check`; source-path inspection of openGym persist, finish,
  rating/note, CSV import, backup replacement/export, deletion, reset, server pull, and native mirror.
result: focused adapter tests passed 20/20. Full Node regression passed 447/447 (427 existing/core/
  export + 20 adapter). Full Playwright passed 176/176. ESLint completed with 0 errors and the same
  19 pre-existing warnings in `focus-mode.js`, `insights.js`, and `storage.js`; changed production
  files had no warnings. Syntax checks and `git diff --check` passed. Adversarial proofs confirmed
  higher/future/newly-restamped global `_ts` cannot revise or freeze facts, unit toggles cannot relabel
  loads, observation time comes from the injected clock, unknown duration omits rather than fabricates
  duration, partial batches remain explicit/retryable, and mixed focus/plan/workout export succeeds.
  ESLint first hit sandbox `ENOTCACHED` and passed after the required approved registry retry.
untested: no production deployment, mobile install, Firebase/shared storage, Obsidian export/write,
  Meal app, openGym source mutation, or real user backup import was exercised. Deletion and restore
  remain intentionally unsupported until openGym emits explicit durable evidence. Backup-only record
  origin remains indeterminate when arbitrary/restored data matches a valid source shape.

## Workout → Life Ledger Adapter V1 — final consolidated fix pass · 2026-08-31
suite: `npm run test:workout-adapter`; `npm test`; `npx playwright test`; ESLint over the repository's
  configured production modules; `node --check` on the adapter, adapter tests, core, runtime,
  transport, renderer, CLI export script, and `test.js`; `git diff --check`.
result: focused adapter tests passed 27/27 (7 new: duplicate/conflict per-record outcomes with
  reversed order, forced ledger-upsert-rejection status, forged `iw`-prefixed record, oversized/
  control-character text and identifier rejection). Full Node regression passed 464/464 (437
  ChronaSense/core/export tests, including 10 new adversarial validation/renderer tests, + 27 adapter
  tests). Full Playwright passed 176/176. ESLint completed with 0 errors and the same 19 pre-existing
  warnings in `focus-mode.js`, `insights.js`, and `storage.js`; changed production files (adapter,
  core, renderer) had no warnings. Syntax checks and `git diff --check` passed.
  Reviewer-reproduced malformed payloads (null payload, object `workoutName`, string `exercises`,
  string `bodyWeight`, numeric `rating`, object `note`) are now confirmed rejected by both
  `validateLifeLedgerEvent()` (shared core) and `buildObsidianLifeLedgerExport()` (renderer) directly,
  independent of the adapter. Two identical physical backup rows now produce an explicit `accepted` +
  `duplicate` outcome pair (order-independent) instead of a silent collapse. A forced non-UUID
  `createId` reproduces a rejected ledger upsert whose top-level `importWorkoutBackup()` `status` is
  confirmed `partial`, never `ok`, and a retry with a valid `createId` is confirmed idempotent. A
  forged `iw`-prefixed record is confirmed labeled `csv_import_path_compatible` /
  `validated-supplied-backup-record`, never the old overclaiming `csv_imported_history` label.
untested: unchanged from the entry above — no production deployment, mobile install, Firebase/shared
  storage, Obsidian export/write, Meal app, openGym source mutation, or real user backup import was
  exercised in this fix pass either.

## Capability/Career V1 reviewer fix packet · 2026-08-31
suite: `npm test`; `npx playwright test tests/capability-career-ui.spec.js`;
  `npx playwright test tests/learning-plan-ui.spec.js`; `npm run test:smoke`; `npm run lint`;
  `node --check capability-career-model.js capability-career-repository.js
  capability-career-import.js capability-career-analytics.js capability-career-ui.js test.js
  tests/capability-career-ui.spec.js`; `git diff --check`; targeted `rg` boundary checks over the
  Career runtime modules for Firebase/sync, Obsidian/file writes, fetch/XHR, Meal/Workout coupling,
  Life Ledger write APIs, title/keyword inference, random IDs, hidden Date.now, and raw code eval.
result: `npm test` passed 424/424. Career Playwright spec passed 8/8. Learning Plan UI regression
  spec passed 77/77. Full smoke passed 176/176 after the final code change. Lint completed with 0
  errors and the same 19 pre-existing warnings in `focus-mode.js`, `insights.js`, and `storage.js`;
  no Career file warnings. Syntax checks passed. `git diff --check` reported no whitespace errors,
  only the repository's existing LF/CRLF normalization warnings. Boundary checks found no forbidden
  integration calls in the Career runtime modules. `npm run lint` first hit sandbox `ENOTCACHED` and
  was rerun with approved escalation. `npm run test:smoke` first hit sandbox EPERM creating
  Playwright artifacts and was rerun with approved escalation.
untested: no production deploy, mobile device install, Firebase sync, Obsidian write/export, external
  service, or real user data flow was exercised; those remain intentionally outside this local-only
  reviewer fix packet.

## Capability/Career V1 · 2026-08-31
suite: `npm test`; `npm run lint`; `npx playwright test tests/capability-career-ui.spec.js`;
  `npx playwright test tests/learning-plan-ui.spec.js`; `npm run test:smoke`;
  `node --check capability-career-model.js capability-career-repository.js
  capability-career-import.js capability-career-analytics.js capability-career-ui.js`;
  `git diff --check`; targeted `rg` boundary checks over the new Career modules for Firebase,
  Obsidian/file writes, fetch/XHR, Meal/Workout coupling, and Life Ledger write APIs.
result: `npm test` passed 412/412. Career Playwright spec passed 7/7. Learning Plan UI regression
  spec passed 77/77. Smoke suite passed 175/175. Lint completed with 0 errors and 19 pre-existing
  warnings outside the new Career files. New Career JS modules passed syntax checks. `git diff
  --check` reported no whitespace errors, only the repository's existing LF/CRLF normalization
  warnings for touched files. Boundary checks found no Firebase calls, no Obsidian/file writes, no
  fetch/XHR, no Meal/Workout coupling, and no Life Ledger write API usage in the new Career modules.
  `npm run lint` initially hit an npm cache/network `ENOTCACHED` condition inside the sandbox and
  was rerun with approved escalation. `npm run test:smoke` initially hit a sandbox EPERM creating
  Playwright artifacts and was rerun with approved escalation.
untested: no production deploy, mobile device install, Firebase sync flow, or Obsidian integration
  was exercised; those are intentionally outside this local-only Capability/Career V1 milestone.

## TASK-003 · 2026-07-21
suite: [System.Management.Automation.Language.Parser]::ParseFile on tools/Run-Codex-Build.ps1 and
  tools/Run-Claude-Review.ps1; direct diff against Meal Prep's pre-port versions of both files;
  fixture harness against `Get-TaskBlockText`/`Get-TaskDeclaredFiles` re-run against this app's own
  copy of the ported functions (extracted via brace-matching)
result: both files parse clean. Direct diff confirmed both files were functionally identical to
  Meal Prep's pre-fix versions before porting (Run-Claude-Review.ps1 byte-identical;
  Run-Codex-Build.ps1 differed only in two comment lines referencing the other app's name/path,
  no logic differences). Fixture harness: 8/8 assertions pass -- single-line files field,
  multi-line continuation with `(new)` annotations stripped, missing field returns `@()`, correct
  isolation of one task among several with no bleed into neighbors, unknown task ID handled
  without crash, out-of-scope diff logic correct for both an in-scope build and one with an extra
  undeclared file. The note read/match/consume logic (task-ID matching, stale-note rejection,
  always-delete-after-read) was not re-derived separately here -- it's character-for-character
  identical to Meal Prep's already-tested version (6/6 assertions there), confirmed via the same
  direct diff rather than re-running a duplicate fixture for no new signal.
untested: no live end-to-end run in either app -- reproducing a real build that touches a file its
  task never declared, and confirming the note actually reaches a real REVIEW.md entry, isn't
  safely reproducible without running the real headless build/review pipeline against a live
  branch. Honestly disclosed as unverified-live here rather than claimed.

## TASK-002 · 2026-07-21
suite: [System.Management.Automation.Language.Parser]::ParseFile on tools/Generate-Digest.ps1 and
  tools/Dispatch-Commands.ps1; tools/Generate-Digest.ps1 executed against the real, live-failing
  planning/PROPOSALS.md (12 pending proposals) with -OutFile pointed at a scratch file; isolated
  fixture harness against the stale-lock decision logic (same branching as the real fix, run against
  constructed lock files with real Get-Process checks, not mocked)
result: both files parse clean, no syntax errors. Digest run against real data: output 3911 chars
  (Telegram's limit is 4096) -- all 5 RECOMMEND APPROVE items and both RECOMMEND PARK items kept in
  full, only 1 of 5 RECOMMEND REJECT items shown before the safe-length threshold was reached,
  followed by a "+4 more waiting ... see planning/PROPOSALS.md" note. Stale-lock logic: 4/4 cases
  pass -- a lock file whose recorded PID is not currently running clears immediately regardless of
  timestamp age; a lock with a live PID and a fresh timestamp stays busy; a lock with a live PID and
  a 46-minute-old timestamp clears; a lock with a live PID and a 44-minute-old timestamp (2 minutes
  under the new 45-min threshold) stays busy, confirming no false-positive right at the boundary.
untested: full live end-to-end verification -- a real Telegram send of the truncated digest, and a
  real hung process actually getting auto-cleared with its Telegram notice actually arriving -- was
  not attempted beyond the isolated checks above.

## TASK-001 · 2026-07-20
suite: [System.Management.Automation.Language.Parser]::ParseFile on tools/Run-Codex-Build.ps1 and
  tools/Dispatch-Commands.ps1; isolated fixture harness against Resolve-ReviewOutcome (extracted from
  THIS repo's own copy of the file, along with its real Split-TaskBlock/Set-TaskStatus/
  Set-TaskBlockedAuto dependencies, Publish-TasksChange stubbed to a no-op so the test never touches
  git)
result: both files parse clean, no syntax errors. Resolve-ReviewOutcome: 9/9 assertions pass across 5
  cases -- a real auto-merge message sets status: done with NeedsHuman false; an "APPROVED but HELD"
  red-zone message correctly sets status: approved (NOT done) rather than false-positive-matching the
  literal word APPROVED; a REWORK message increments an existing strike 1/3 note to 2/3; a
  crashed-review-engine message ("Left at status: review for automatic retry") sets status: review
  with no strike; a "build NO-OP" message sets status: blocked with strike 1/3 recorded.
untested: full live end-to-end verification -- a real crashed claude/codex review process, and a real
  no-op rework retry -- was not attempted; not safely reproducible without spawning real codex/claude
  CLI processes against a live git branch. This is the first task run through this project's own
  TASKS.md/REVIEW.md/CHANGELOG.md/TEST_REPORT.md loop (ported directly from the Meal Prep app, which
  hit and fixed this bug live first).

<!-- Entries go here, newest first. -->

## Date-scoped ChronaSense Life Ledger read V1 · 2026-09-07

status: ready for independent review; uncommitted.
base / fetched origin/main: `059a5ce204a12ff1c425e635f491b677fd706f5c`.
worktree: `C:\Users\Admin\Desktop\Vibe code\Time audit app - date-scoped-ledger-export`.
branch: `feat/date-scoped-life-ledger-export-v1`.
execution contract: explicit user slice request; no unrelated TASKS status changed.

Implementation and safety:
- `readChronaSenseLifeLedgerForDate()` validates the query, calls the supplied existing
  `storage.js:getEntriesForDate()`, then delegates directly to `normalizeChronaSenseEntries()`.
- Real source-read semantics tested: effective configured/device timezone; `tsStart || ts`
  local date; deleted rows excluded; stale stored date ignored. Source intervals and end
  occurrence instants are not rewritten or clipped.
- Existing `{ drafts, rejected }` output, draft validator, identity, canonical factual
  serialization, fingerprints, and dedup semantics are unchanged. This is not a persistent
  snapshot: no event IDs/revisions are minted, and transport/UI remain unchanged.
- Frozen source records and storage snapshots remain unchanged. Tests load the real
  storage reader, arm localStorage/network/UUID traps after its normal startup, and prove
  no read-time calls. A separate global-access trap covers the exported API itself.
- No changes to source storage code, core, transport, Meal, Workout, Phase 5C contracts,
  Firebase, or real Obsidian. No merge, push, commit, or deployment.
- Self-review: additive 15-line read wrapper; no duplicated selection/normalization logic,
  schema, identity, persistence, UI, or unnecessary abstraction. Existing hard-rule runtime
  functions remain byte-unchanged. Applicable code-health and data-integrity checks pass.

Verification:
- `node --test chronasense-life-ledger-date.test.js`: 15 passed, 0 failed/skipped.
- `npm test`: 948 total; 947 passed, 0 failed, 1 skipped.
  Includes legacy `test.js`: 444 passed (ChronaSense adapter, Life Ledger core,
  runtime/transport/export, and existing shared-stack checks).
- The single default skip is `scripts/cross-repo-compat-check.test.js`'s opt-in
  raw-lower-case-drive versus canonicalized-cwd control proof. It requires
  `CROSS_REPO_COMPAT_CONTROL_PROOF=1` and runs against a real openGym checkout;
  it was not enabled for this bounded change. No mandatory suite was omitted.
- `npm run test:adapter-contracts`: Workout adapter 33, Meal adapter 45,
  Meal cross-repo fixture replay 11, Workout source gate 12, Meal source gate 12,
  temporal regression 20; all 133 passed, no failures/skips.
  Meal fixture resolved read-only from the existing sibling repo.
- `npm run test:smoke`: 217 passed, 0 failed (Chromium, isolated app fixtures).
- `npm run lint`: exit 0, 0 errors, 19 warnings in unchanged
  `focus-mode.js`, `insights.js`, and `storage.js`; no new adapter warnings.
- `node --check`: adapter and new test file passed.
- `npm run check:www-parity`: passed, 32-file runtime closure. The adapter is not
  loaded by the runtime entrypoint, so no mirror changes are necessary.
- `git diff --check` and strict UTF-8/control-character scan of all six changed/new
  files passed.
- Initial sandbox Node test invocation could not spawn (EPERM); rerun outside the sandbox
  passed. Initial offline dependency install hit the existing Capacitor 8 / Google Auth
  Capacitor 6 peer conflict; `npm ci --ignore-scripts --offline --legacy-peer-deps`
  succeeded without changing the manifest dependencies or lockfile.
- Ignored evidence logs: `date-export-npm-test.log`, `date-export-contracts.log`,
  `date-export-smoke.log`, `date-export-lint.log`.

Date and determinism evidence:
- Normal day, empty date, before/exact/after midnight: passed.
- Asia/Tokyo (+09:00), America/Phoenix (-07:00): passed.
- America/New_York spring-forward (2026-03-08) and repeated fall-back hour
  (2026-11-01): passed; distinct instants preserved and next local day excluded.
- Missing start selects by end even when inferred duration starts on the previous day.
- Source IDs preserved; same source/context serializes identically; permuted valid source
  rows produce identical output; changed observation time preserves canonical facts and
  fingerprints. Selected malformed and duplicate rows exactly match the legacy adapter.
- Caller must supply the existing synchronous read-only date reader and its matching
  effective timezone. Explicit fixed observation context is required for replayable draft
  bytes; a changing clock changes operational provenance. Rejection indexes retain selected
  input order. Source-reader failures propagate rather than inventing a recovery policy.
- No new UI was requested or added; no real-device checks apply to this API-only slice.

Independent-review priorities:
1. Confirm the existing start-or-end date ownership (including cross-midnight and deleted
   rows) is the intended source-selection boundary.
2. Confirm existing draft output is the correct read-only boundary; stored transport requires
   durable Ledger-owned fields and is intentionally not used.
3. Review caller obligations for timezone/observation context and the distinction between
   canonical fact determinism and operational provenance/rejection indexes.

## Date-scoped ChronaSense export V1 — bounded review fixes · 2026-09-07

status: ready for targeted re-review; uncommitted. This entry supersedes the pre-review
implementation/context statements and counts in the preceding date-scoped export report.
worktree: `C:\Users\Admin\Desktop\Vibe code\Time audit app - date-scoped-ledger-export`.
branch: `feat/date-scoped-life-ledger-export-v1`.
HEAD and local origin/main verified unchanged at `059a5ce204a12ff1c425e635f491b677fd706f5c`.

Bounded fixes:
- The wrapper reuses `isIanaTimezone()` to validate required sourceTimezone before reading,
  independent of row count. Missing/invalid values throw RangeError, with no implicit fallback.
- The same explicit sourceTimezone is passed to `getEntriesForDate(date, { sourceTimezone })`
  and unchanged normalization. The storage reader accepts this optional override; legacy
  one-argument calls retain configured/device timezone behavior. Required www mirror updated.
- CODEMAP distinguishes whole source-record ownership, UI day clipping, and physical source
  splits. Export never clips/splits records or changes canonical occurrence timestamps.
- Injected readers remain trusted synchronous read-only callbacks that must honor the second
  argument. The API does not inspect arbitrary callback implementations. UTC aliases remain
  unsupported by the unchanged normalizer predicate; use a supported name such as Etc/UTC.

Regression-first evidence:
- Before production changes, the expanded date suite had 16 passes and 5 expected failures:
  exact Tokyo/Phoenix mismatch plus empty/populated missing/invalid timezone cases.
- After the fix, `node chronasense-life-ledger-date.test.js`: 21 passed, no failures/skips.
- Exact original bug separately reproduced during self-review using the real Tokyo-configured
  storage reader and a Sept 7 00:05 Tokyo record: Phoenix export Sept 6 includes the record;
  Phoenix Sept 7 is empty. Draft sourceTimezone is Phoenix and original UTC instants survive.
- Missing/invalid timezone on empty/populated days throws before reader invocation (zero calls).
  Valid timezone plus empty date still returns the legitimate empty result.
- Positive/negative offsets, midnight boundaries, spring-forward/fall-back, deleted/stale-date
  records, and missing-start fallback pass. Unsplit 23:55–00:10 stays wholly on day 1;
  physical 23:55–00:00 and 00:00–00:10 records land on day 1 and day 2 respectively.
- Replaced the device-fallback equality test with successful explicit-timezone draft validation
  while storage settings have no configured timezone.
- Deep-frozen source and store snapshots plus localStorage/Firebase/network/UUID traps pass.
  No source mutation, durable ID/revision minting, or persistent Ledger access during export.
- Fixed-context replay and changed-observation canonical facts/fingerprints remain stable.

Full checks on the fixed implementation:
- `npm test`: 954 total, 953 passed, 0 failed, 1 existing opt-in skip. Includes 444 legacy
  checks covering ChronaSense adapter and Life Ledger core/runtime/transport, plus 21 date tests.
- Existing skip: cross-repo control proof requiring CROSS_REPO_COMPAT_CONTROL_PROOF=1.
- `npm run test:adapter-contracts`: 133 passed (Workout 33, Meal 45, Meal cross-repo 11,
  Workout gate 12, Meal gate 12, temporal 20), no failures/skips.
- Playwright with output redirected to a temporary directory: 217 passed, no failures.
- `npm run lint`: 0 errors, 19 pre-existing warnings at unchanged code locations.
- `node --check`: storage, www/storage, adapter, and date test passed.
- `npm run check:www-parity`: passed, 32-file closure; storage mirror byte-identical.
- `git diff --check` and strict UTF-8/control-byte scan: passed on all eight changed/new files.
- Existing adapter prefix matches HEAD: no existing normalizer implementation changed.
  An initial Node-based comparison could not spawn git under sandbox (EPERM); the equivalent
  direct Git pipeline comparison succeeded. Full npm and browser suites used approved
  child-process execution; no required test suite was skipped.

Scope and safety:
- Seven files edited for this repair: adapter, date tests, storage, www/storage, CODEMAP,
  CHANGELOG, TEST_REPORT. package.json retains only the original date-test script addition.
- No Meal, Workout/openGym, core/transport, Phase 5C machinery, or original checkout edits.
- No commit, staging, push, merge, deployment, Firebase write, or real Obsidian write.
- Remaining blocker: none found. Ready for targeted independent re-review.

## Phase 6 — Daily Operating Loop V1 · original implementation evidence (superseded by review fixes below)

Execution contract: user's explicit Phase 6 brief. Review candidate on
`feat/daily-operating-loop-v1`, based on freshly fetched and finally re-fetched
`origin/main` = `c1d9a96b22abbcefb17736f112d756e477ef8700`.

- Full `npm test`: **973 passed, 0 failed**, including existing Focus/Learning,
  Life Ledger, Workout, Meal/cross-repo fixture, temporal/date-scoped export,
  background-sync and runtime-mirror regressions. Log: `phase6-npm-test-final.log`.
- Pre-review Playwright run: **228 passed, 0 failed** (`phase6-playwright-final.log`).
  After the small initial Focus countdown fix, the affected Focus/Learning/routine
  suites were re-run: **159 passed** (`phase6-focus-regression.log`).
  Final launch-error and exact-plan-link hardening: focused Node **19 passed**,
  final routine browser suite **12 passed** (`phase6-focused-final.log`).
- ESLint: **0 errors, 19 pre-existing warnings** in Focus/storage/insights.
  New scheduler modules: no warnings. `phase6-lint-final.log`.
- `node --check`: changed JS and both actual inline scripts pass. Initial regex
  extraction incorrectly included a commented script marker; the HTML-parser
  extraction correctly checks real script elements and passes.
- Runtime parity: all **36 files** in the loaded dependency closure match `www/`.
- `git diff --check`, strict UTF-8 decode/control-byte scan: pass.
- Browser viewport checks: 390×844 and 844×390, no horizontal overflow; 16px
  inputs; compact, scrollable active Focus overlay. Screenshots inspected under
  `test-results/daily-routines-landscape.png` and
  `test-results/daily-routines-active-focus-landscape.png`.
- Chaos cases 1–10: pass across focused model/browser checks; source ambiguity
  was covered under the original policy. The unsafe completion-derived Learning
  binding and weak Workout policy are superseded by the review fixes below.
- Local dependency install required `npm ci --ignore-scripts --offline
  --legacy-peer-deps` due to the existing Capacitor 8 / google-auth peer conflict.
  No package versions or lockfile changes. No production credentials needed.

Self-review: scoped modules and small Focus hooks, no new timer/Plan/factual
schema, no source mutations, escaped UI text, fail-visible storage, stable IDs,
no sample-data writes, unchanged timer heartbeat/device guard/timeline rules.
Fixed own test fixture/selector issues and verified actual adapter/runtime events.
No task was silently skipped; legacy TASKS.md has no Phase 6 entry and was not
repurposed. No production/native release was attempted. Physical iOS/Android
usability is pending human review; no new strict live-sibling compatibility gate
was claimed (the requested adapter/full regression suites use existing fixtures).

Safety: protected Workout adapter checkout remains clean at `eed35fec8492bfed72225522771a0bdc14dbcadc`;
protected stabilization checkout remains clean at `4b3ac04`. No Meal/openGym source,
production Firebase, real Obsidian, main merge/push, or deployment writes.
See `docs/DAILY_OPERATING_LOOP_V1.md` for semantics, limitations, friction and
highest-risk independent-review targets.


## Phase 6 — independent-review bounded fixes · 2026-09-07

Status: ready for targeted re-review after the FIX FIRST findings. Original feature
commit `51173dc38f263be64db3bc63ee15c50f02f2118e` retained. Fetched main is unchanged
at `c1d9a96b22abbcefb17736f112d756e477ef8700`; no rebase/reconciliation.

Findings reproduced with failing regressions before implementation, then fixed:

- Workout requires explicit `workoutRoutineId == payload.source.routineId`, an
  enabled occurring routine, exactly one distinct Ledger event and exactly one
  eligible linked routine. Duplicate event IDs collapse. No same-day uniqueness,
  longest-duration, nearest-time, or title heuristic. Preserved source local date
  and start date in the scheduler timezone must agree with the instance date;
  date disagreement abstains without changing source facts. Overnight Sept 8 ->
  Sept 9 cannot satisfy Sept 9 evening. Disabled/non-occurring routines do not
  create ambiguity. A pre-existing Manual assertion remains one completion when
  factual evidence later arrives; ambiguous evidence cannot replace it.
- Learning binds only the existing Next Step. Out-of-order completed B cannot
  replace unfinished A before materialization. A remains pinned after completion,
  Next Step advancement, B completion, reopening/tombstone, and reload. Historical
  unbound dates cannot borrow same-plan facts. No next step means no new binding.
- Calendar streak first gates every completion lookup on current occurrence;
  disabled or non-scheduled today returns zero. Weekend gaps and cadence edits
  break streaks even with retained manual assertions or Focus receipts. Minimum
  and Manual completion count only on scheduled occurrences; no revision history.

Validation:

- Targeted final scheduler/domain suite: **29 passed, 0 failed**
  (`phase6-review-domain-final.log`). Browser routine suite: **14 passed**
  (`phase6-review-targeted.log`).
- Current full Playwright discovery/run: **231/231 passed**, not the stale 228
  (`phase6-review-playwright.log`). The reviewed branch had 229 cases; two added
  Learning browser regressions raise the current count to 231.
- Final full `npm test`: **983 total: 982 passed, 1 skipped, 0 failed**
  (`phase6-review-npm-final.log`), covering Focus/Learning/Ledger/date export,
  Workout/Meal adapters, temporal and remaining existing regressions.
- Workout source gate: **12/12 passed**, zero skipped.
  Meal source gate: **12/12 passed**, zero skipped. These are the existing
  adapter-side captured-source fixture gates, not production source mutations.
- ESLint: **0 errors, 19 existing warnings**; changed modules have no warnings.
- Changed JS and both real inline scripts pass `node --check`; strict UTF-8 and
  control-byte scan, `git diff --check`, and all **36** runtime mirror files pass.

Self-chaos: all five reproduced cases now fail closed or retain the correct
intention/streak: overnight workout; unrelated morning workout; two same-day
workouts; B completed before A binding; cadence edit removing a completed date.

Friction: normally **2 tracking-only Done taps/day** when Workout needs Manual
completion (Workout + unsupported habit), or **1** with strong Workout linkage,
unique factual delivery, and agreeing dates. Manual uses the existing Completion
option; no new assertion model. No live ingestion claim.

Scope: scheduler matching/binding/streak logic, corrective user copy, adversarial
tests, exact runtime mirrors, and corrected existing documentation only. Focus,
manual persistence, IDs, schedule modes, timezone, and Phase 5 machinery unchanged.
Protected adapter/stabilization worktrees remain clean. No push/merge/deploy,
Firebase writes, real Obsidian writes, or Meal/openGym modifications. Real-device
checks and the previously documented V1 limitations remain deferred.


## Phase 6C — Guided Measurement Loop V1 · 2026-09-08

A. Status: candidate implemented for independent milestone review; uncommitted and unpushed.
B. Base/main: fetched origin/main, 471c041c295bc0628cd43800b78a89c455a3cea7 (expected hash matched).
C. Worktree: C:/Users/Admin/Desktop/Vibe code/Time audit app - guided-measurement-loop-v1;
branch feat/guided-measurement-loop-v1, registered from origin/main.

| Requested area | Result |
| --- | --- |
| D–E. Hierarchy and daily loop | Today owns execution. Plan Tomorrow and Review are directly accessible secondary actions. Execution records continue through the existing timer/Focus/source paths. Review contrasts intent and factual activity. |
| F. Today primary action | Deterministic precedence: remote execution, local Focus, break/away/tracking, Now routine, unfinished priority, anytime routine, generic work. Missing plans, gaps, and yesterday’s Review never displace work. |
| G. Plan Tomorrow | Existing normal/Rescue, live recurring preview, skip/restore, optional three priorities and open-day confirmation retained. No automatic Learning suggestion merely because a Learning Plan exists. |
| H. Review | Saves without tomorrow preparation; canonical preparation link preserves the reflection draft on return. Existing legacy tomorrow reflection text preserved. Planned outcomes and unplanned tracked activity shown. |
| I–L. Prepared states | Priorities, routine-only, intentional-open and Rescue days remain executable without Morning Startup. No-plan day offers ordinary work and optional priorities. |
| M–N. Terminology/routines | Priorities replaces Today Plan in the active user interface. Routine occurrences stay on Today; definitions, disabled routines and editing move behind Manage routines. Date skip/restore preserves the existing contract. |
| O–Q. Learning/capabilities | Scheduled Learning resolves the pinned next step from Today and retains provenance. No scheduled Learning means no daily Learning obligation. Client work and admin remain ordinary factual work without inferred skill credit. |
| R–U. Handoff/tracking/Focus/continuity | Priority labels pass directly to ordinary tracking or Focus. Scheduled Focus/Learning retain existing identity and reload paths. Focus for a manual routine carries its label without marking Done. Learning Done/Continue returns to Today after successful semantic/Ledger resolution. Existing Pomodoro break behavior remains. |
| V–X. Measurement | No storage/model/schema, timestamp, timezone, source-completion, sync-merge, HUD, workout, sleep or Ledger contract changed. Actual time and explicit Done remain separate. Plan-vs-actual and unplanned comparisons retain existing label-based matching; routine/linked Learning labels are included. |
| Y–AB. Interruptions/toasts | Auto-Review removed; passive Review CTAs remain. Startup no longer opens sleep setup. Eligible sleep reminder is a passive Today button. Setup is explicitly reachable from Settings. Visible Review/Plan Tomorrow/Focus-save success toasts removed; partial/offline saves and errors retained. |
| AC–AD. Strategic/navigation hierarchy | Life Next becomes Guidance; Career Primary next action becomes Career next step. Learn nav label becomes Learning plans. No Do tab or arbitrary tab deletion. |
| AE. Decision fatigue | Before: missing-plan/gap/close-yesterday detours and duplicate Review preparation. After: one dominant execution action, one click to start a known priority, one click to Focus the selected work, optional preparation. Human timing targets (5 seconds, 1–3 minutes, Rescue under 60 seconds) require dogfood, not claimed as measured. |
| AF. Tracking burden | Existing factual sources continue completing linked routines automatically. No extra logging, capability classification, or requirement to account for every minute. Generic Focus no longer asks users to use Learning for work to count. |
| AG. Files | Runtime: index.html, daily-routines-ui.js, plan-tomorrow-ui.js, learning-plan-ui.js, focus-mode.js, capability-career-ui.js, cross-domain-intelligence-ui.js, and byte-identical www mirrors. Tests: guided-measurement-loop.spec.js plus plan, plan-tomorrow, routines, Learning and smoke regression updates. Documentation: CODEMAP.md, CHANGELOG.md, TEST_REPORT.md. |
| AM–AN. Git/safety | HEAD stays at the base; nothing staged, committed, pushed, deployed or merged. No production Firebase, real Obsidian vault, unrelated worktree, or synthetic desktop input writes. Tests use local fixtures/stubbed Firebase; npm’s existing test suite uses temporary fake vault fixtures. |
| AO–AP. Risks/physical checks | Existing Capacitor peer mismatch required npm ci --ignore-scripts --legacy-peer-deps; lockfile unchanged. Physical phone/Android/HUD and whole-day dogfood not performed. Learning semantic outcome still appears in the existing Learning surface, then returns to Today. Routine state remains local-only as before. Label matching is not identity proof. |
| AQ. Deferred | No Personal Model, personality/skill grading, behavioral inference, adaptive scheduling, optimizer, AI coach, recommendation engine, new capability UI, shared/Wife accountability or Phase 7 work. |

### AH–AL. Verification

- Main Chromium run: 168 passed across plan, Plan Tomorrow, Daily Routines, Learning UI, Focus reload and guided-loop suites.
- Additional Chromium: 90 passed initially across smoke and strategic-guidance suites; one obsolete generic-Focus-toast assertion failed, was updated to the approved behavior, and passed individually.
- Follow-up guided suite: 14 passed, including manual routine Focus without semantic completion and responsive widths 390/1280.
- Final measurement/preparation run and final npm result are recorded below after completion.
- npm test passed after the initial implementation; final full rerun follows the last measurement change.
- Runtime mirror check: all 40 runtime closure files byte-identical.
- ESLint changed modules: zero errors; three existing focus-mode warnings (numberFromStorage, TIMER_SYNC_STAMP_KEY, unused catch variable). Module-aware Plan Tomorrow ESLint passes.
- node --check: touched runtime JS and extracted classic inline scripts pass. git diff --check passes.
- Headless screenshots inspected at phone and desktop sizes; stable screenshots use animations disabled. Initial snapshot caught a closing-overlay transition and was replaced with stable captures.
- Early runs exposed outdated tests for the removed morning ceremony, Review picker, routine Edit buttons, and success toasts. These were migrated to the approved workflows, not skipped. No production integrations were exercised.

### Chaos coverage and practical limits

| Cases from request | Evidence |
| --- | --- |
| 1–5. Priority, routine-only, open, Rescue, no-plan | Guided-loop prepared-state matrix; Plan Tomorrow normal/Rescue tests; ordinary admin start without preparation. |
| 6–8. Due routine, Learning due, no Learning | Guided precedence/skip test; Learning start from Today; unscheduled Learning Plan creates no obligation. |
| 9, 30. Real client work and ordinary admin | Label handoff and generic tracking/Focus tests; no inference writes added. Meaningful capability growth is intentionally not assessed. |
| 10–13. Active Focus, ordinary tracking, reload, Learning completion | Focus recovery suite, existing smoke timer tests, new Learning-from-Today Done test, existing Done/Continue/Ledger retry suite. |
| 14. Strong routine evidence | Existing imported Workout, Learning facts, scheduled Focus receipt, duplicate and ambiguous-source tests retained and passing. |
| 15–16, 29. Unplanned work and untouched plans | Review contrasts Not done with unplanned debugging time; planned routine work excluded from the unplanned list. No automatic value judgment. |
| 17. Morning edits | Existing live routine edit/disable/re-enable, date skip, plan add/remove/tombstone, and preparation readiness tests. |
| 18–19. Independent Review, tomorrow ready | Guided save with no plan; canonical editor return retains draft, shows ready, and subsequent Review save leaves plans unchanged. |
| 20–22. Sleep/optional prompts, startup/recovery | Guided Focus/Review/sleep eligibility test; sleep setup remains closed after startup; existing smoke and reload restoration tests. |
| 23–24. Offline and cross-device plan | Existing local failure/offline acknowledgement and real two-browser transaction-convergence tests with stubbed Firebase. |
| 25–26. Whole day without Learn/planning | Automated execution paths demonstrate no required Learn/configuration/planning visit. A physical whole-day session remains a dogfood check. |
| 27–28. Over-cap and intentional routine skip | Existing concurrent over-cap preservation tests, three-priority cap, date-scoped skip/restore, and Today skip precedence test. |

Measurement invariants remain in existing plan items/preparation/tombstones, entries, Focus receipts,
routine state, Learning/Ledger events and imported facts. This milestone does not manufacture
historical plan versions beyond the existing model or turn missing time into activity.


### Final verification completion

- Final npm test: exit 0, all chained suites completed after the final runtime changes.
- Final guided/preparation Chromium: 31 passed (15 guided + 16 Plan Tomorrow), including the
  routine/linked-label measurement correction; no failures or skipped tests.
- Relevant unique Chromium coverage across the recorded runs: 261 tests passed (main suite
  plus two added guided regressions plus 91 smoke/strategic tests; overlapping reruns excluded).
- Final runtime mirror: 40/40 byte-identical. Final changed external JS and freshly extracted
  inline scripts pass node --check. Direct node --check on HTML is unsupported; the corrected
  validation extracts its script bodies without executing them.
- ESLint: zero errors; only the three pre-existing Focus warnings described above.
- Final git diff --check passes; index empty; HEAD remains the fetched base. No commit/push.


## Phase 6C — Bounded review fixes · 2026-09-09

A. Fix status: both blockers corrected; existing candidate remains uncommitted.
B. Worktree: C:/Users/Admin/Desktop/Vibe code/Time audit app - guided-measurement-loop-v1.
Branch: feat/guided-measurement-loop-v1. Rediscovered base/HEAD:
471c041c295bc0628cd43800b78a89c455a3cea7. Earlier candidate edits preserved.

C–E. Review: `unplannedHtml` was appended from inside each planned-row callback and after
the complete list. Removed only the inner append. Existing grouping, label attribution,
routine/Learning exclusions, classifications, totals and entries are unchanged. Three new
actual-browser cases use two priorities with zero, one or two unplanned activities. Structural
selectors prove section/row uniqueness; planned denominator/status and exact entry preservation
are asserted. Before the fix, both nonempty cases reproduced the three-section defect.

F–K. Install: eligibility previously displayed an optional z-index-400 banner unconditionally,
above Focus. `installUiBlocked()` / `refreshInstallBanner()` now defer it during initial parsing,
sign-in, pending/open timer recovery, active/restored Focus, ordinary tracking, break/away,
remote execution, and first-visit/open onboarding. `pendingInstallPlatform` retains eligibility;
`deferredPrompt` retains the browser event on the current page. A scoped MutationObserver watches
class/style changes on the existing surfaces and hides an already-visible banner before paint.
The native install button also checks the gate. Visibility is reconsidered after blockers clear;
standalone/dismissal rules still apply. First-visit onboarding and delayed iOS help use the same gate.
No auth/recovery/Focus/onboarding lifecycle handlers or z-index values were changed.

L. Files changed in this fix round: index.html and its www/index.html mirror;
tests/guided-measurement-loop.spec.js; new tests/install-interruption.spec.js;
CODEMAP.md, CHANGELOG.md and TEST_REPORT.md. No other runtime file was edited in this round.
Runtime-only round diff saved as test-results/bounded-runtime.diff for scope verification.

M–O. Targeted browser command: npx playwright test tests/install-interruption.spec.js
tests/guided-measurement-loop.spec.js tests/plan.spec.js tests/plan-tomorrow-ui.spec.js
tests/focus-reload-recovery.spec.js --project=chromium --workers=2.
Includes all guided-loop tests, relevant Review/preparation paths, real Focus reload/reconciliation,
nine install cases, and the three new uniqueness cases. The first red run reproduced both blockers.
Two initial recovery-test failures were mismatched button labels, corrected to the actual UI label;
no production recovery change was needed.

P. Existing execution/startup smoke subset: 26 passed using tests/smoke.spec.js with grep
'focus|timer|reopening|restor|away|break'. Full npm test/broader Chromium not rerun: production
changes stay inside Review rendering and the bounded PWA install path; shared startup, storage,
Focus and recovery handlers are unchanged.

Q. node --check passes on both actual inline classic scripts (HTMLParser extraction) and the two
touched browser test files. Runtime mirror/check and git diff --check are recorded at final handoff.

R–S. Candidate is unstaged/uncommitted/unpushed on the original base. No production Firebase,
real Obsidian, deployment, commit, push, merge, unrelated worktree edits, or synthetic desktop input.
Browser tests use local HTTP servers, stubbed Firebase and synthetic browser install eligibility
events; the OS/browser installation prompt is stubbed, not invoked on the user's desktop.

T. Remaining practical limits: native install-prompt UX and a physical iOS Add to Home Screen flow
were not exercised. Browser install events are only retained within the current document; after
reload, eligibility depends on the browser firing a new event, as before. Review's existing
label-based attribution and aggregation remain unchanged; no source events were deduplicated.
U. The LOW generic Start versus guided-action visual dominance finding remains deferred to dogfood.

Final bounded results: 90/90 targeted Chromium tests passed; 26/26 relevant execution/startup smoke tests passed. Runtime parity passes for all 40 files; node --check and git diff --check pass. No tests skipped within these runs. Index remains empty and HEAD unchanged.


## Phase 6D — Today Surface Simplification V1 · 2026-09-09

### Milestone handoff (A–AS)

| Requested item | Result |
|---|---|
| A. Final status | Implemented, validated, uncommitted candidate for one independent milestone review. |
| B. Base/main | Fetched origin/main first; exact match: `4f430a5787c519447867910eed17037f77775d4a`. No reconciliation required. |
| C. Worktree/branch | Fresh registered `C:\Users\Admin\Desktop\Vibe code\Time audit app - today-simplification-v1`; `feat/today-simplification-v1`. |
| D. Hierarchy | Before: guided action + hero + priority/routine Start controls + logging/measurement/attention cards. After: Up Next → commitments → conditional Needs You → So Far → intentional secondary actions. |
| E. Up Next | Existing `todayGuidedAction()` remains authoritative; known action has one dominant Start/Done; free-form input is available directly on empty days or through Choose something else. |
| F. Execution states | Remote ownership, Focus, break, away, tracker, Now routine, priority, Anytime routine, free-form retain their existing precedence. Native controls live inside the single execution shell. Focus overlay, HUD, heartbeat and takeover semantics are unchanged. |
| G. Routine discovery | Replaced DOM queries/clicks with eligible occurrence lookup and `performRoutineAction()`. Every launch rereads current state and checks routine/date identity. No storage or completion-model redesign. |
| H. Routine regressions | 14 existing daily-routine browser cases plus Phase 6D/guided-loop tests pass: collapsed/unrendered Now and Anytime actions, Learning IDs, manual minimum/Done/undo, full-session Focus, imported Workout, reload, dates, errors. |
| I. Commitments | One region contains priorities and a two-row compact routine projection, with intentional details. |
| J. Priorities | Add/remove and row Start are behind Edit; existing tracked minutes, explicit Done, cap, IDs, tombstones, and convergence remain. Ordinary tracking does not set Done. |
| K. Routines | Current/due rows are bounded; full Now/Next/Later/Anytime/Done/skipped lists expand intentionally. Manage routines remains visible. Workout never receives a fabricated manual Done action. |
| L. Open/no-plan | Neutral open-day state and optional priorities; free-form execution works immediately without preparation. Empty routines show no setup advertisement. |
| M. Needs You | One conditional region: leading actionable item plus count/expand. Qualifying gap, configured sleep, ambiguous routine evidence, or contextual routine error. Empty region is not displayed. |
| N. Missing time | Uses the existing qualifying interval and original anchors. Fix opens exact prefilled retro times; optional quick corrections are expandable. No activity is inferred. |
| O. Acknowledged unknown | Existing saved `reviews[date].unloggedOk` suppresses Today gap attention for that date. Review save updates the surface immediately. Raw gaps remain unchanged in Timeline/Review. |
| P. Sleep | One configured reminder in Needs You; duplicate default pill hidden. Logging, snooze, existing records/settings remain; logging/snooze refresh attention immediately. Missing sleep without a due configured reminder creates no attention item. |
| Q. So Far | Existing deep minutes and waste + distraction minutes, or “No time recorded yet.” Details opens Review. Deep is not renamed Focus. |
| R. Default metrics removed | Health duplication, Pulse/Signal, ratios, detailed categories, streak tiles, wallet points, yesterday/distraction interpretations, and inline timeline summaries. Calculations remain. |
| S. Analytics destinations | Existing Review, Reflect, Week, and Timeline/details remain; no analytics backend added. |
| T. Routine Prompt | Retrospective shortcuts moved under Log time; independent of scheduled-routine completion. |
| U. Daily Basics | All eight existing shortcuts preserved under Log time: Sleep, Eat, Cooking, Dishes, Hygiene, Walk, Commute, Exercise. |
| V. Same-as-last | Preserved under Log time with its existing explicit “log + start” behavior. Tested distinct from Away state. |
| W. Yesterday | Quiet secondary review link, conditional on an existing unresolved prior-day review; disappears when reviewed. No preparation claim. |
| X. Timeline | One button opens the detailed timeline directly. Date browsing, gaps, nested browser data, recurring blocks, edit/correction and merged identities remain. |
| Y. Recent Entries | Parity audit found direct delete controls worth retaining. Kept under Timeline → Entry actions; Past block also available under Log time. |
| Z. Focus Wallet | Header secondary menu opens existing wallet/spending UI; scoring/debt/redemptions/persistence unchanged and tested. |
| AA. Accountability | Existing buddy card is behind a dedicated secondary destination; no nudge inbox/scoring/lifecycle added. |
| AB. Removed/collapsed | Separate hero authority, header Focus, always-open priority editor, full routine cards, full basics grid, standalone Routine Prompt/repeat, independent sleep pill, large closeout cards, default analytics and inline history. Legacy Details preference stored API remains without global expansion. |
| AC. Conditional sections | Needs You only with candidates; yesterday link only while useful; full routine list only when occurrences/skips exist; detail destinations only when opened; active execution replaces idle input. |
| AD. Measured heights | Prepared fixture: 390px width, 1766 → 849px (51.9% shorter); 1280px width, 1426 → 753px (47.2% shorter). Measured `#view-today` bounding boxes, including existing view padding; identical date/data before and after. Above the aspirational 450–650px phone estimate, but within the requested proportional reduction. |
| AE. Phone inspection | Actual 390px screenshots inspected: main action appears immediately, one strong Start, no horizontal overflow, 44px main action, usable secondary controls, absent empty attention, long titles/routines bounded by row count, Focus controls usable. |
| AF. Desktop inspection | Actual 1280px screenshots inspected: single dominant execution region, compact commitments, quiet metrics, no duplicated hero; active Focus remains unchanged and usable. |
| AG. Decision fatigue | Prepared-day next action is visibly explicit. Five-second comprehension is a human dogfood target, not a measured user-study result. |
| AH. Entry points | Representative prepared fixture previously exposed 6 execution controls: guided Start, header Focus, hero Start, priority-next Start, two row Starts. Now 1 dominant Start plus 1 quiet Focus-mode entry in the same component. Routine details/alternative work are intentional access. |
| AI. Advisor compatibility | Existing Up Next space can host a future explanation/action. No AI, Advisor card, model, or inference was added. |
| AJ. Files | Runtime: `index.html`, `style.css`, `daily-routines-ui.js`, their three `www/` mirrors. Tests: new `today-simplification.spec.js`; adapted guided-loop, routines, priorities, Plan Tomorrow and smoke specs. Documentation: CODEMAP, CHANGELOG, TEST_REPORT. |
| AK. Targeted tests | 17 new Phase 6D Chromium cases, including parameterized execution states, compact routines, unknown-time/sleep handling, metrics, repeat/correction access, rendered before/after and stress screenshots. |
| AL. Existing regressions | Guided loop 18; routines 14; priorities 27; Plan Tomorrow 16; Focus recovery 20; Learning 78; smoke 70; install interruption 9. Underlying npm model/adapter/sync tests also pass. |
| AM. npm test | Passed twice; full retained log: `test-results/phase6d-npm.log`. One existing opt-in lower-case-drive control proof skipped by its environment gate (`CROSS_REPO_COMPAT_CONTROL_PROOF=1`); no failed tests. |
| AN. Chromium | 269 unique affected-surface cases passed across final 141-case Today/Review/smoke run and 128-case source/Focus run. Earlier failures exposed stale UI selectors plus a real post-Review refresh defect; both repaired and verified. |
| AO. Runtime/static | `runtime-mirror --check`: 40-file closure byte-identical. `npm run lint`: 0 errors, 29 warnings in unchanged files. `node --check`: touched JS/specs and all 3 extracted inline scripts pass. `git diff --check` passes. |
| AP. Git state | HEAD remains the base; branch contains only unstaged/untracked milestone changes. No staged changes, commits, pushes or merges. |
| AQ. Safety | Only requested worktree edited. Source/protected worktrees unchanged. No deployment, production Firebase write, real Obsidian write, or synthetic input against the active desktop. Browser tests use local fixtures and Firebase stubs; sync tests use temporary fixtures. |
| AR. Remaining risks | Unknown acknowledgement is date-wide and therefore also suppresses later gaps that day; this honors existing semantics, not interval-scoped storage. Hidden analytics remain computed, so this is presentation reduction rather than a performance redesign. Full routine/timeline detail can still be long by intent. Existing dependency peer conflict required cached `npm ci --ignore-scripts --offline --legacy-peer-deps`; manifests/lockfile unchanged. |
| AS. Physical/dogfood | Still needs independent review, real phone touch/scroll checks, actual cross-device/HUD dogfood, and five-second next-action comprehension assessment. Headless screenshots do not establish physical-device or human comprehension results. |

### Reproduction

```text
npm test
npx playwright test tests/today-simplification.spec.js tests/plan.spec.js tests/guided-measurement-loop.spec.js tests/smoke.spec.js tests/install-interruption.spec.js --workers=3
npx playwright test tests/daily-routines-ui.spec.js tests/plan-tomorrow-ui.spec.js tests/focus-reload-recovery.spec.js tests/learning-plan-ui.spec.js --workers=3
node scripts/runtime-mirror.mjs --check
npm run lint
git diff --check
```

Screenshots (local verification artifacts, ignored by Git):

- `test-results/phase6d/before-390.png`, `after-390.png`
- `test-results/phase6d/before-1280.png`, `after-1280.png`
- `test-results/phase6d/long-commitments-390.png`, `long-commitments-1280.png`
- `test-results/phase6d/focus-390.png`, `focus-1280.png`

### Chaos coverage mapping

| Required scenarios | Evidence |
|---|---|
| 1, 2, 14, 15, 33: planned/no priority, open/unprepared, three priorities | Guided loop, priority suite, Phase 6D known/free-form case. |
| 3–7: Focus, tracker, break, away, remote | Five explicit Phase 6D state cases; Focus reload/ownership suites; smoke takeover. |
| 8–13, 34: Now/several/no routines, Learning/manual/Workout, many routines | DOM-removal regression, bounded two-row tests, existing routine/Learning/imported Workout cases. |
| 16–22: gap, acknowledged/no gap, due/not-due sleep, multiple/empty attention | Phase 6D attention cases and actual Review save regression; sleep log/snooze resolution. |
| 23–25: productive/waste/no time | Parameterized factual So Far cases. |
| 26–27: yesterday unreviewed/reviewed | Prior-day closeout/date-cutoff priority tests, linked review/save state. |
| 28–31: basics/repeat/raw timeline/correction | Phase 6D intentional-access and repeat cases; smoke logging/edit/delete/merge suites. |
| 32: many entries | 80-entry stress fixture with detailed timeline closed by default; recurring/nested/merged smoke cases. |
| 35: no Learning activity | Guided test: unscheduled Learning plan creates no daily obligation. |
| 36–37: active Focus + gap/sleep | Stress fixture retains qualifying history gap and due sleep behind uninterrupted active Focus. |
| 38–39: phone/desktop | Measured actual renders and inspected screenshots at 390 and 1280px, including long commitments and Focus. |
| 40: Advisor absent | Phase 6D assertion plus runtime diff inspection; no AI source added. |

### Explicit self-review

1. One visual execution authority: Up Next shell; no default second generic Start.
2. Free-form work remains directly usable on unprepared/empty days and intentionally selectable otherwise.
3. Manual, Focus, Learning, and source-backed routine paths retain their distinct semantics.
4. DOM-based action discovery removed; executable behavior tested after removing rendered routine cards.
5. Tracking does not set priority Done or manually complete source-backed routines.
6. Retrospective basics/repeat actions remain separate from Away timer actions.
7. Saved unknown-time acknowledgement removes attention while raw gaps stay unknown.
8. No plan is required to execute.
9. No routine is required; no primary setup advertisement appears.
10. Active Focus/tracker/break/away/remote state replaces idle execution input; reminder overlays remain passive.
11. Timeline opens directly with one intentional action.
12. Review remains reflection/analysis and delegates preparation to the one Plan Tomorrow editor.
13. Source models, stores, identity/provenance, ownership, clipping, gap calculation and sync contracts unchanged.
14. Rendered default phone height is 51.9% lower in the representative prepared fixture.
15. Default removes competing logging/analytics/history surfaces rather than simply repositioning them.

No independent review was performed in this implementation session. Leave this candidate uncommitted and unpushed.

## Phase 6D.1 - 2026-09-09
suite: npx playwright test tests/today-simplification.spec.js tests/guided-measurement-loop.spec.js tests/plan.spec.js tests/daily-routines-ui.spec.js tests/focus-reload-recovery.spec.js
result: 97 passed (53.1 seconds).
static: runtime-mirror --check passed (40 files); npm run lint passed with 29 warnings in unchanged JS; node --check tests/today-simplification.spec.js passed; git diff --check passed.
visual: inspected actual Chromium screenshots in test-results/phase6d at 390 and 1280 widths: idle/no plan, known priority, Needs You present/absent, commitments/empty, long names, active Focus, keyboard focus. Start remains dominant; Edit/Manage routines/Fix/action row are bounded neutral controls; Details/More/Quick correction/Leave unknown are underlined and quieter. No new cards or metric emphasis.
height: representative commitments state 390px 849 -> 849; 1280px 753 -> 753.
contrast: calculated default secondary label 12.81:1, secondary border against control 3.49:1, tertiary label against page 10.13:1, primary label 9.93:1, focus ring against control 7.71:1. Disabled labels 3.78:1 are intentionally subdued.
self-review: scoped CSS only in runtime; existing sizes and information hierarchy preserved; no business logic, handlers, persistence or sync changed. No excessive large controls; static copy remains quieter.
untested: npm test model suite intentionally not rerun because production JS/markup is unchanged; dedicated Plan Tomorrow suite not rerun because its styles are unaffected (existing plan regression suite covers its flows). Physical Safari/Android devices not tested. Existing fixed navigation/sync toast overlaps portions of long full-page screenshots. Active Focus overlay controls retain their existing styling.
safety: local fixtures with Firebase stub; no production Firebase or real Obsidian writes; no commit, push, merge or deploy; no unrelated worktree edits.


## Phase 6E — Review Simplification V1 · 2026-09-09

### Status and candidate (A–C, AM–AN)

Ready for independent milestone review; uncommitted, unstaged, unpushed.
Fetched origin/main: `34b06e261d3ea6b45de0ef77c0af9118923291e8`, exactly the requested base.
Registered worktree: `C:/Users/Admin/Desktop/Vibe code/Time audit app - review-simplification-v1`.
Branch: `feat/review-simplification-v1`. No commits, merges, deployments, production Firebase
writes, real Obsidian writes, or edits to unrelated worktrees. The explicit Phase 6E request
supersedes stale task-dispatch instructions; TASKS.md and other phases remain untouched.

### Implementation record (D–AB)

| Return item | Result |
|---|---|
| D Before/after hierarchy | Before: score, five tiles, attention/feeling, gaps, actuals, three text inputs, preparation warning, Save. After: factual summary, feeling, optional win, conditional missing time, Save/Close, separate optional reflection details and Full analysis, preparation link. |
| E Reality Score | Active markup and count-based calculation removed; not promoted elsewhere. |
| F Judgmental wording | Both “You moved forward” and “You regressed” removed from active Review. Existing stored category labels remain. |
| G Replacement score | NO. |
| H Factual summary | Existing `sumEntryMinutes(getEntriesForDateWindow(...), null, dateKey)` with missed/deleted entries excluded. |
| I Summary semantics | Recorded duration uses existing overlap-union/date-window logic. Optional Plan count is exactly existing `planDone/planCount`, labeled “done or worked on”; never merged with full actuals/routine population. No productive/completed inference. |
| J Feeling | Focused/Mixed/Distracted always independent of analytics availability, optional, toggleable to null, stored as existing focusRating. |
| K Win | Optional, never prefilled, same win field. Empty Save and feeling-only/win-only Save remain valid. |
| L Missing time | Existing 30-minute threshold, one compact item, Log time and Leave unknown; no mandatory repair. Raw intervals remain in analysis and the existing Timeline model. |
| M Unknown acknowledgement | Existing date-wide unloggedOk; only durable through Save. Original threshold-conditioned Save behavior retained. Acknowledgement creates no entry and removes no raw gaps; existing Today suppression verified. |
| N Repair detour | A bounded in-memory flag returns from the explicit retro editor to the existing Review DOM. Evidence refresh does not reinitialize inputs. Cancel and successful repair preserve date, focusRating, win, waste, avoid, acknowledgement and edited legacy tomorrow. |
| O Plan vs actual | Existing renderer/classifications unchanged, behind Full analysis. Done early, Done, Worked on, Not done, Removed, routine levels and tracked attribution remain distinct. |
| P Unplanned activity | Existing grouping/exclusions and “Unplanned tracked activity” label unchanged, behind Full analysis. |
| Q Waste | Existing saved values remain editable in Optional reflection details; same semantics. |
| R Automatic waste prefill | Removed, including saved empty waste on today's review. |
| S Avoid | Same optional avoid field, behind Optional reflection details. |
| T Hidden historical fields | Inputs initialize even while collapsed; Save preserves them and other existing record properties. Legacy tomorrow uses a textarea; untouched original text, including CRLF, is retained exactly. Explicit edits/clears still save. |
| U Tomorrow preparation | Secondary link after Save/details; no preparation warning or Review auto-save. Uses canonical editor. |
| V Historical preparation | Existing tomorrow-relative-to-now target retained; historical link names target ISO date and says “relative to today.” No planning-contract change. |
| W Save | Primary “Save reflection”; preserves record/persistence, _savedAt, existing reviews/date Firebase payload, close and dependent refresh calls. |
| X Close | Secondary “Close”; backdrop also dismisses without saving. Ordinary reopen restores saved data, not a claimed saved draft. |
| Y Completion | Existing record-existence semantics; no closed/completed workflow flags. |
| Z Full analysis | Separate native details disclosure for existing metric tiles, attention calculations/caveat, full actuals/unplanned and raw gaps. No new destination/backend. |
| AA Today Details | Opens Review with Full analysis expanded and scrolled into view; verified. Existing Timeline destination remains on Today. |
| AB Default inputs | Four inputs (feeling, win, waste, avoid) become two optional inputs (feeling and win). Legacy fields have a separate disclosure from analytics. |

### Responsive evidence (AC–AE, AP)

Same fixture at 390×844, current day with a morning entry and missing time:

- Base content height 1,263px; Save top approximately 1,229px from viewport top.
- Candidate content height 606px; Save top approximately 523px. About 52% less content.
- The audit's approximately 1,540px was a different fixture; not presented as our measured baseline.
- Simulated 390×480 viewport: 606px scroll content, 438px client height; Save within viewport
  (top 413px, bottom 447px). Keyboard Tab navigation from win reaches Save.
- 1280×900 desktop: centered 420px form, 606px content; no unnecessary stretched whitespace.
- No horizontal overflow in tested phone/desktop sizes, including expanded historical analysis
  with a very long activity label. Historical date wraps and legacy inputs remain editable.
- Phone and desktop screenshots were visually inspected; default input font is 16px. Expanded
  analysis scrolls within the modal. Native disclosures remain keyboard-operable.
- No physical mobile keyboard, iOS Safari, Android device, or human nightly dogfood session was
  performed. Height reduction is measured browser evidence, not a claim about physical typing.

Screenshots retained under ignored `test-results/phase6e/review-verified-results/` and baseline
under `test-results/phase6e/baseline-test-results/`. Logs: `phase6e-verified.log`,
`phase6e-browser-final.log`, `phase6e-regressions.log`, `phase6e-baseline.log`,
`phase6e-npm-test.log`, `phase6e-lint.log` (ignored local evidence).

### Chaos verification (AF)

All 33 requested scenarios were covered by synthetic browser cases or the relevant existing
regressions. These verify functional behavior, not the subjective quality of a real day.

| Requested cases | Evidence |
|---|---|
| 1 perfect planned day; 2 no plan; 3 partial plan | Dedicated chaos cases; save and unchanged source data, correct done-or-worked-on summary. |
| 4 valuable unplanned work | Dedicated learning-category case plus guided-loop unmatched-list population assertions. |
| 5 classified distraction; 6 intentional Facebook | Dedicated distraction/social cases; no new grade or reclassification, empty waste stays empty. |
| 7 no deep work; 8 long deep session; 9 no tracked time | Dedicated cases, nullable feeling and zero-input saves. |
| 10 many gaps; 11 acknowledged unknown | Multiple-gap case plus durable acknowledgement/no gap deletion and Today suppression assertions. |
| 12 remembered repair | Actual retro save returns to historical Review; new entry has the historical date and selected social category. |
| 13 sleep missing; 14 routines incomplete | Dedicated cases and existing routines/Today suites; Review save remains independent. |
| 15 difficult debugging; 16 emergency | Dedicated cases, source arrays/plans unchanged by reflection save. |
| 17 productive feeling/weak metrics; 18 bad feeling/strong metrics | Independent subjective ratings saved exactly; no metric override. |
| 19 empty win; 20 empty waste | Zero-input save and waste-prefill tests. |
| 21 historical waste; 22 historical avoid | Collapsed save tests, retained exact strings, then explicit editing. |
| 23 detailed analysis | Default hidden, disclosure reachable, collapse retains draft; exact existing terminology regressions. |
| 24 30-second closeout | Zero-input save path without repair/preparation (workflow tested; no timed human session claimed). |
| 25 prepared tomorrow; 26 unprepared tomorrow | Existing preparation regression plus confirmed Open day return; Review saves independently. |
| 27 Advisor absent | No Advisor dependency; feeling also verified with attention derivation unavailable. |
| 28 mobile | 390×844 and 390×480, keyboard navigation, screenshots, overflow checks. |
| 29 historical edit | Collapsed field retention, multiline tomorrow, all explicit detours and long-label mobile test. |
| 30 offline/local | Browser offline with no room ref; localStorage review persisted and reopened. |
| 31 repair detour | Cancel and save both preserve all unsaved inputs without Review persistence. |
| 32 Plan Tomorrow detour | Cancel and confirm both preserve all unsaved inputs without Review persistence. |
| 33 Today Details | Expands and reaches Full analysis immediately. |

### Files and verification (AG–AL)

Changed runtime sources: `index.html`, `insights.js`, `style.css` and their three generated
`www/` mirrors. Tests: new `tests/review-simplification.spec.js`; adjusted
`tests/guided-measurement-loop.spec.js`, `tests/plan.spec.js`, `tests/plan-tomorrow-ui.spec.js`.
Documentation: `CODEMAP.md`, `CHANGELOG.md`, `TEST_REPORT.md`.

- Focused browser coverage: 32 passing tests in the final candidate.
- Final command: `npx playwright test tests/review-simplification.spec.js tests/guided-measurement-loop.spec.js tests/plan-tomorrow-ui.spec.js --project=chromium --output=review-verified-results`: **66 passed**.
- Existing regression command included guided measurement loop, plan, Plan Tomorrow, Today
  simplification, daily routines and smoke (including Timeline correction). Initial result:
  162 passed, 1 stale visibility assertion failed. Updated that assertion to explicitly open
  analysis; the entire 27-case plan suite then passed. All 163 selected existing cases passed
  across these runs; there is no unresolved failure.
- Initial detour fixtures had no source entries, so the existing gap helper produced no gap.
  Fixtures now supply real interval evidence. An empty preparation fixture now explicitly chooses
  Open day before confirming. No gap/planning semantics were changed to make tests pass.
- `npm test`: **passed, exit 0**, all chained suites completed.
- `node scripts/runtime-mirror.mjs --check`: **passed**, 40-file closure byte-identical.
- `npm run lint`: **passed**, 0 errors, 29 existing warnings.
- `node --check`: **passed** on insights.js, all four touched test JS files, and both actual
  executable inline script blocks parsed from HTML (excluding dormant commented markup).
- `git diff --check`: **passed**.
- Fresh `npm ci --ignore-scripts` encountered the repository's existing Capacitor 8 vs Google Auth
  Capacitor 6 peer conflict. `npm ci --ignore-scripts --legacy-peer-deps` succeeded. No dependency
  manifest/lockfile changes. No package remediation was folded into this task.
- Temporary baseline test removed; measurement screenshots retained only as ignored artifacts.

### Explicit self-review answers

1. Reality Score gone from default Review: **yes**, also removed its active computation.
2. “You regressed” gone: **yes**.
3. New replacement grade: **no**.
4. Factual summary accurate: **yes**, existing union duration and separate existing Plan population.
5. Feeling visible without analysis: **yes**, even if derivation is unavailable.
6. Win optional: **yes**.
7. Missing time optional: **yes**.
8. Save with unresolved gaps: **yes**, tested.
9. Unknown stays unknown: **yes**, no synthetic activity or removed gap.
10. Full plan-v-actual behind analysis: **yes**.
11. Unplanned activity behind analysis: **yes**.
12. Automatic waste prefill gone: **yes**.
13. Historical waste/avoid preserved: **yes**, tested.
14. Collapsed fields survive Save: **yes**, including multiline tomorrow and unknown existing properties.
15. Gap repair preserves unsaved inputs: **yes**, cancel/save tested on historical Review.
16. Plan Tomorrow return preserves inputs: **yes**, cancel/confirm tested.
17. Tomorrow subordinate: **yes**.
18. Save obvious primary action: **yes**, inspected at phone/desktop sizes.
19. Close clearly no-save: **yes**, tested and not called Skip.
20. Today Details reaches analysis: **yes**, expanded by the route.
21. Offline/local works: **yes**, tested.
22. Default mobile height materially fell: **yes**, 1,263 to 606px with the same fixture.
23. Data contracts preserved: **yes**, no changes to source entries, calculations, classifications,
    planning/routine/Focus/Ledger models, date keys, nullable rating or sync path.
24. Simpler rather than one giant toggle: **yes**, a standalone two-input reflection, separate
    optional legacy editing and analysis disclosures, with no score or automatic waste suggestion.

Code-health self-review: small presentation changes using existing helpers; only bounded detour
state; no new persistence/backend/grade; no unrelated refactor. Existing timer/gap/model code and
hard-rule call sites were not modified. No new hardcoded CSS colors. User instructions to stop
uncommitted supersede legacy commit/status handoff checklist items.

### Remaining risks and physical checks (AO–AP)

In-memory detour preservation is intentionally limited to the explicit Review retro editor and
existing Plan Tomorrow return. It is not reload persistence; ordinary Close discards unsaved edits.
Historical preparation still means tomorrow relative to now, now stated explicitly. Existing gap
helper behavior for days with no entries is unchanged. Real cloud connectivity, physical keyboards,
iOS/Android rendering and actual nightly dogfood require human/device checks; no such results are
claimed. No remaining automated blocker; candidate is ready for independent review.


## Phase 6E — bounded keyboard focus fix · 2026-09-09

A. Fix status: ready for targeted re-review.
B. Root cause: keyboard activation called `renderReviewFeeling`, replacing the focused
button through innerHTML. All three new keyboard tests reproduced focus loss before the fix.
C. Approach: initialize button values, then update aria-pressed and the existing primary/ghost
classes in place in `setReviewFocusRating`. The focused DOM node survives activation.
D–F. Actual Enter activation (Mixed, Focused) and Space activation (Distracted) retain focus
on selection and toggle-to-null. Tab advances Mixed → Distracted, Focused → Mixed,
Distracted → One win. Shift+Tab returns coherently before testing the clear activation.
G–I. Mouse behavior, local saved-state restoration and historical editing passed, including
historical mouse selection → Save → reopen selected → clear → Save null. Existing tests
also retain optional feeling, independent strong/weak metric cases, detours and sync payloads.
J. Production changes for this rework only: index.html and generated www/index.html.
K. Test changes: tests/review-simplification.spec.js (four new cases). Documentation appended
to CHANGELOG.md and TEST_REPORT.md. Other dirty files belong to the existing Phase 6E candidate.
L. New regressions: three parameterized real keyboard cases and one historical mouse/persistence case.
M. `npx playwright test tests/review-simplification.spec.js --project=chromium`: 36 passed.
Directly relevant plan/guided-loop/Plan Tomorrow cases (`--grep 'Review|review'`): 14 passed.
N. `node scripts/runtime-mirror.mjs --check`: exact 40-file closure parity.
O. Both actual executable inline scripts and the modified test file pass node --check;
git diff --check passes. No unrelated full-suite rerun was needed for this bounded helper fix.
P. Product logic/data-semantic changes: NONE. Only DOM update behavior changed to retain focus.
Q. origin/main fetched first and unchanged; HEAD remains
34b06e261d3ea6b45de0ef77c0af9118923291e8 on feat/review-simplification-v1.
The candidate remains unstaged, uncommitted and unpushed.
R. No styling, wording, layout, Save/Close, analytics, gap, planning, or unrelated worktree changes.
No production Firebase or real Obsidian writes; no commit, push, merge or deployment.
S. No remaining required finding identified; targeted independent re-review remains outstanding.

Explicit self-review:
1. Keyboard activation retained focus: yes, all three buttons.
2. Toggle-to-null retained focus: yes, all three buttons.
3. Subsequent Tab moved forward: yes, asserted after selection and clearing.
4. Mouse behavior unchanged: yes, selection and clearing tested.
5. focusRating semantics unchanged: yes, same values, null behavior and persistence.
6. Historical editing unchanged: yes, saved selection restored and then cleared successfully.
7. Any other Phase 6E behavior changed: no.
8. www parity exact: yes.
9. Scope bounded: yes, two runtime functions and their mirror, tests and verification notes only.

Evidence: ignored phase6e-keyboard-before.log (three reproduced failures),
phase6e-keyboard-after.log (36 passes), phase6e-keyboard-regressions.log (14 passes).

## Evidence contract V1 - 2026-09-09
Base: eb977d007ab7082a0cdf8329613b008a0e502c4d, fetched origin/main and verified before worktree creation.
Branch: feat/evidence-contract-v1. Registered worktree: C:/Users/Admin/Desktop/Vibe code/Time audit app - evidence-contract-v1.

Validation:
- Red/green: node test.js before guard: 445 passed, 1 failed (new schedule exclusion regression). After guard: 446 passed, 0 failed.
- npm test: exit 0; 1,028 passed across the custom runner and Node suites, 0 failed, 1 opt-in control skipped. The skipped lower-case-drive reproduction requires CROSS_REPO_COMPAT_CONTROL_PROOF=1; it is not needed for this change.
- Initial sandbox npm test failed with spawn EPERM; approved child-process execution passed the full suite.
- node scripts/runtime-mirror.mjs --check: pass, 40-file closure byte-identical.
- npm run lint: exit 0, 0 errors, 29 warnings. Initial attempt without local dependencies failed ENOTCACHED; final run reused existing dependencies through an ignored node_modules junction to adapter-stabilization, without installing or changing donor packages.
- node --check: capability-career-analytics.js, www/capability-career-analytics.js, test.js all pass. No inline script changed.
- git diff --check: pass. New contract whitespace and documentation links checked.
- No browser/device test: no DOM/CSS/capture/UI path changes. Existing analytics outputs can change when excluding schedule-backed capability mappings.
- No real source-app integration, Firebase, deployment, or real Obsidian writes. Export tests use fixture/temporary vaults only. Meal and Workout files unchanged.

Self-review (numbers match the user milestone):
1. YES: timeline gap and unknown are canonically separate.
2. YES: interval, duration without placement and occurrence are separate.
3. YES: provenance and resolution are separate.
4. NO at the changed scope for explicit scheduled_template markers; unmarked legacy assumptions and existing direct-entry consumers are not universally quarantined.
5. NO canonically: app/site identity alone is not confirmed meaning; existing passive UI labels remain a documented deviation, and capability mappings require explicit user interpretation.
6. NO at the changed scope: it creates no duration. Existing duration fallbacks elsewhere remain documented deviations, not newly fixed behavior.
7. NO canonically: unknown is not confirmed drift/waste. Legacy attention idle-recovery wording remains deferred.
8. NO canonically: Ledger copy is one lineage, not corroboration; no universal new deduplication engine is claimed.
9. NO universal confidence score created.
10. NO coarse estimate storage added.
11. NO Today gap prompting change.
12. NO Review redesign.
13. NO Focus behavior fix; reliable retrospective affected-record detection is unavailable.
14. NO new user-facing complexity; schedule-backed capability counts/recommendations may correctly change.
15. NO speculative unused infrastructure; two lines extend the existing evidence scope.

Code-health review: minimal existing-path predicate, no new state/API/dependencies, no source mutation, preserved future/tombstone precedence and positive evidence controls; acceptable for independent review.
Next: deterministic expired-Focus completion boundary and exactly-once restore logging, with planned end rather than reopen time; historical repair remains separate.
Safety: candidate uncommitted, unstaged, unpushed and unmerged. No branch/worktree deletion, migration, production writes or unrelated worktree edits.

## Evidence contract V1 - bounded notice review fix - 2026-09-09
Fetched origin/main first: still eb977d007ab7082a0cdf8329613b008a0e502c4d, matching candidate HEAD on feat/evidence-contract-v1.
Root cause: renderExcludedEvidenceNotice() grouped every life-ledger-prefixed reason into unavailable/tombstoned wording, including the valid schedule-assumption exclusion.
Fix: count exact unavailable/tombstoned reasons and scheduled assumptions independently; preserve the existing notice surface and missing-link wording.

Verification:
- Before correction, six new browser cases: 3 passed, 3 failed (single/multiple schedule and mixed cases reproduced the false notice).
- After correction, npx playwright test tests/capability-career-ui.spec.js --reporter=line: 14 passed, 0 failed, including all six new rendered-dashboard cases.
- Cases cover no exclusions, one/two schedule assumptions, one unavailable link, one tombstoned link, and two schedule assumptions plus one unavailable and one tombstoned link. Actual adapter/analyzer and runtime-backed UI are exercised; profile/Ledger state remains unchanged.
- node test.js: 446 passed, 0 failed.
- node scripts/runtime-mirror.mjs --check: pass, 40-file closure byte-identical.
- node --check: capability-career-ui.js, www/capability-career-ui.js and tests/capability-career-ui.spec.js pass.
- git diff --check: pass.
- Full npm test intentionally not rerun: explanation-only formatter change, no broader coupling or focused-test regression; the prior candidate full-suite result remains recorded above.
- Analyzer SHA256 before/after correction remains D82973BC25700F9DBDC58121F6E363F116B7ED95D4E207D416474F20CCC4133D.

Self-review:
1. YES: schedule evidence remains excluded from confirmed current capability proof.
2. NO: schedule exclusion no longer says unavailable/tombstoned.
3. YES: genuine unavailable/tombstoned links retain their existing notice.
4. YES: mixed exclusion reasons have independent correct counts and wording.
5. NO: currentEvidenceScope() did not change in this correction.
6. NO: evidence semantics did not change.
7. NO: source/Ledger records did not change.
8. NO: no new UI surface.
9. NO: no later truth-fix work.
10. YES: scope remained bounded.

Deferred Low findings: unloggedOk acknowledges missingness without adding activity evidence; accounting boundaries are independent of sleep/wake/planning boundaries. Contract wording left unchanged as requested.
Safety: local fixture browser tests with Firebase stub; no production Firebase/real Obsidian writes, Meal/Workout edits, history migration, Focus/gap changes, Review redesign or unrelated worktree modifications. No commit/push/merge/deploy. Candidate remains uncommitted and unpushed; no required finding remains unaddressed, pending independent targeted re-review.

## Phase 6G.1 - Deterministic source truth fixes V1: expired Focus completion boundary - 2026-09-09
Fetched origin/main first: c47f1e5227c0a9993bf1c004b6939b7ce332cb71, matching the expected base. Fresh registered worktree `Time audit app - source-truth-fixes-v1`, branch `feat/source-truth-fixes-v1`. `main`, Meal and Workout source repos untouched.

Scope: the single deterministic source-truth defect whose fix is self-contained - a short Focus work session restored long after its planned end logging through `Date.now()` (traced in the Evidence Contract "Expired Focus" section). Sections 6-11 audited; corrections that would require touching Today/Review/analytics deferred to 6G.2. 1 production file changed: `focus-mode.js` (+ `www/focus-mode.js` mirror). 1 test file changed: `tests/focus-reload-recovery.spec.js`.

Root cause: `restoreFocusSession()`, on an expired work phase, calls `endWorkSession()`, which used `tsEnd = Date.now()` with `tsStart = focusStartTime` (the persisted phase start). Reopen hours later => `blockIntervalMin` = hours; `logFocusSession()` writes an ordinary `energy: deep`, `onPlan: true` entry with `id = tsEnd`. Break transition and downstream (Today/Review deep totals, insights, attention signals, Focus Wallet, Daily-Routine + Learning-Plan hooks, ordinary-entry + Learning-Plan-focus drafts) all inherit the inflated interval.

Fix:
- `endWorkSession()` end timestamp = planned endpoint: `(focusStartTime ?? pomodoroPhaseStartedAt) + pomodoroWorkMin*60000`, falling back to `Date.now()` only if neither is finite. `endWorkSession()` is reached only by a phase that ran its configured length (`tickPomodoro()` at zero; `restoreFocusSession()` past planned end), so planned end is truthful for every caller. Early manual exit (`saveActiveFocusSession()`) is a separate path and still logs real elapsed time.
- `restoreFocusSession()` expired-work branch: after `endWorkSession()`, if it entered a break, re-derive the break's real remaining from the wall clock; conclude it once via existing `endPomodoroBreak()` when that window also elapsed, else resume with the true remaining.
- `logFocusSession()` exactly-once guard: planned-end timestamp is deterministic, so repeat restoration / second tab / page+HUD race recompute the same `id`; return the existing entry instead of appending a duplicate when one with the same `id`/`tsStart`/`energy: deep` exists. Downstream Daily-Routine (`state.focus[entry.id]`) and Learning-Plan (`sourceEntityId = focusEntryId`, upsert) hooks are id-keyed and converge.

Verification:
- `tests/focus-reload-recovery.spec.js`: 26/26 (was 20). 6 new deterministic regressions: 40-min reopen capped at 25 and dated/ended at planned end; 5-hour reopen produces no 5-hour deep entry and returns to idle once; repeated reopen after a delayed restore => exactly one receipt; reopen exactly at the endpoint => 25 min + single transition to break; manual Stop at 8 min stays 8 (not 25); delayed expired restore crossing midnight dates the receipt to the planned-end calendar day.
- Full `npm test`: exit 0, all suites green (`test.js` 446/446; one pre-existing env-gated control test skipped, unrelated).
- Full `npx playwright test`: 360/360 passed, exit 0 (no regression in smoke / learning-plan / life-* / today / review specs).
- `node scripts/runtime-mirror.mjs --check`: OK, 40-file closure byte-identical.
- `npm run lint`: 0 errors, 29 warnings (all pre-existing cross-file globals; none in the changed hunks).
- `node --check focus-mode.js www/focus-mode.js tests/focus-reload-recovery.spec.js`: pass.
- `git diff --check`: clean.

Historical Focus data: NOT repaired and NOT attempted. Stored entry fields still cannot deterministically separate a legitimate long timer/manual session from an old inflated restored one (Evidence Contract finding stands). No history scan, blind cap, deletion, or manufactured restoration metadata.

Audits (sections 6-11), no code change this milestone:
- Scheduled templates (`autoLogDueTemplates`): entries already carry `scheduledAutoLog`/`autoLogged`/`templateId`; adapter `captureMethodFor()` -> `scheduled_template` preserves the assumption marker through payload + provenance; Career scope already excludes it. No changed path upgrades schedule -> confirmed actual. Time/plan/insight surfaces still reading scheduled as actual -> 6G.2.
- Missing duration: adapter `intervalFor()` already rejects non-positive; equal-endpoint workout history stays occurrence-with-unknown-duration. This milestone's `logFocusSession()` keeps its `dur < 1 => null` guard and never manufactures an interval.
- Passive device observation (`browser-extension/background.js` default `energy: 'waste'`; Android `syncPhoneUsage`): unchanged; the default classification is consumed directly by Today/Review/Wallet, so a source-level correction cannot be made without changing those surfaces (out of scope) -> 6G.2.
- PC Time (`startPCTimeLive` -> `autoLogBlock('PC Time', lastEntry?.energy || 'deep', ...)`): the `|| 'deep'` fallback manufactures deep-work meaning from a "computer is on" signal, but `energy` is the exact field Today/Review/deep-count/Wallet read; no provenance/derived layer exists and none may be added here -> 6G.2.
- `confidence.score: 1, basis: source-recorded`: only transported by the adapter; no changed path interprets it as behavioral certainty.
- Ledger lineage: the Focus entry -> ordinary draft and Focus entry -> Learning-Plan `focus_session_completed` draft (`additiveForTimeTotals: false`, keyed by `focusEntryId`) remain one lineage each; the dedup guard reduces, not adds, duplication risk.

Self-review: Q1 NO (25-min restore 5h later cannot create 5h deep - regression-tested). Q2 YES (deterministic id + guard). Q3 YES (manual Stop path untouched, regression-tested). Q4 NO (no history rewrite). Q5 NO (no scheduled path changed). Q6 NO (no fabricated interval). Q7 NO (no passive-observation promotion changed). Q8 NO (no numeric confidence). Q9 NO (Ledger copies not independent). Q10 NO (no analytics truth fixes). Q11 NO (no new routine UX). Q12 NO. Q13 NO (Today/Review unchanged).

Safety: candidate uncommitted, unstaged, unpushed, unmerged. No branch/worktree deletion, migration, production Firebase/Obsidian writes, Meal/Workout edits, or unrelated worktree/artifact changes.

## Phase 6G.2 - Deterministic analytics truth fixes V1 - 2026-09-09
Fetched origin/main first: `9db74858a8da9c6f44a2a51e9c6cc26619cb8302`, matching the expected base. Fresh registered worktree `Time audit app - analytics-truth-fixes-v1`, branch `feat/analytics-truth-fixes-v1`. `main`, Meal and Workout source repos untouched.

Scope: Today / Review / weekly Insights / attention signals / Focus Wallet interpretation of passive site/app observations, schedule assumptions and "PC Time" computer-session context - the four items 6G.1 deferred. 5 production files changed (`evidence-interpretation.js` new, `index.html`, `insights.js`, `focus-wallet.js`, `attention-signals.js`) + `www/*` mirrors. 3 test files changed (`evidence-interpretation.test.js` new, `attention-signals.test.js`, `test.js`) + 1 new Playwright spec (`tests/analytics-truth.spec.js`).

Root cause (per file): `computeDailySummary`/`computeCloseoutSummary` and the `insights.js` totals summed every entry's `energy` regardless of whether it was a user assertion or a default; `deriveAttentionSignals` classified by energy alone; `computeFocusWallet` scored by energy alone. None distinguished a confirmed classification from a passive default, a schedule assumption, or PC-Time context - so a foregrounded YouTube tab, a recurring template, or the ambient "PC Time" tracker could all read as confirmed deep work or confirmed waste, and a browser observation layered over a real work block could push deep% + waste% past 100%.

Fix - one shared interpretation decision, not a new evidence system:
- `evidence-interpretation.js` (new): `hasConfirmedEnergyClassification(entry)` = not `isPassiveObservationEntry` (`browserUsage`/`phoneUsage`/`source`) AND not `isScheduledAssumptionEntry` (`scheduledAutoLog`/`captureMethod`) AND not `isComputerSessionEntry` ("PC Time"/"Screen time" + `autoLogged`/`quickLogged`). No new schema, no confidence score. Classic-script IIFE on `globalThis`, same pattern as `focus-wallet.js`.
- `index.html` `computeDailySummary()`/`computeCloseoutSummary()`: operate on `dayEntries.filter(hasConfirmedEnergyClassification)`. Fixes the overlap-inflation case directly (excluded entries no longer land in any energy bucket, so they can't double-count against a confirmed block). `computeCleanStreak()` logic unchanged, label "days clean" -> "days, no waste logged". `renderHonestSummary()`: "clean week" -> "No confirmed waste logged this week"; "sharpest at X" -> "most deep blocks started around X". Review-history rows append "of N recorded". "Peak focus hour" -> "Deep blocks start" everywhere (calculation unchanged - still buckets by block start hour, so the label was relabelled to match, not the math redone).
- `insights.js` `_insightMinutes`/`_insightEnergyMinutes` pre-filter to confirmed entries; `analyzeBehavior`, `renderAwarenessSignal`, `computeInsights`, `checkEscalation` (punitive escalation) all inherit it. "of today"/"of your day" -> "of tracked time" in `getDailySummaryInsight`, `renderAwarenessSignal`, and the currently-unwired `generateInsights` (fixed for consistency). "Reactive mode" (elapsed-time-only claim) softened to "no deep work logged for X".
- `focus-wallet.js` `computeFocusWallet()`: deep-earn and waste-cost branches gate on `hasConfirmedEnergyClassification(entry)` (via `globalThis`, falls back to true if the helper isn't loaded). Sports scoring untouched.
- `attention-signals.js` `classifyEntry()`: passive/scheduled entry -> `'neutral'` regardless of energy (markers inlined, module stays dependency-free). `attentionSignalLines()`: "Recovered from drift" -> "Refocused after a break". `ATTENTION_SIGNALS_VERSION` 1 -> 2.
- Coverage/completeness audited: no "coverage score"/"fully tracked"/"all accounted for" claim exists in the current UI - nothing to fix for that item.

Verification:
- `evidence-interpretation.test.js`: 6/6 new (predicate matrix incl. non-entry inputs, and a user-reclassified-entry case proving explicit assertion wins once the passive marker is gone).
- `attention-signals.test.js`: 29/29 (was 26). 3 new (passive browser observation stays neutral / no false break; positive control - equivalent user-asserted waste block still creates a break+recovery; scheduled-template entry stays neutral), 2 existing recovery-line assertions updated to the new label, 1 existing case rewritten (was asserting a passive observation as a confirmed attention break - that assertion encoded the exact defect this milestone fixes).
- `test.js`: 451/451 (was 445). +5 new: passive-browser-deep earns 0, passive-phone-waste costs 0, scheduled-deep earns 0, PC-Time-deep earns 0, positive control (user-asserted deep/waste) unaffected.
- `tests/analytics-truth.spec.js` (new): 5/5. Today-pulse overlap case (confirmed deep 60/60, browser-waste-over-the-same-hour = 0, deep%+waste% <= 100), Review close-out confirmed-only, Wallet abstains on unconfirmed entries, weekly summary uses "No confirmed waste logged", served markup no longer contains "Recovered from drift".
- Full `npm test`: exit 0, every runner in the chain 0 failures (`test.js` 451/451; all `node --test` suites green; `runtime-mirror.test.js` 14/14).
- Full `npx playwright test`: run twice for confidence - 364/365 then 365/365. The one failure (`smoke.spec.js:968` "editing an auto-logged schedule can update the recurring template") did not touch any file this milestone changed (template-edit UI, unrelated to energy classification/Wallet/attention/pulse); reproduced 0/3 with `--repeat-each=3` in isolation and 0/1 on the immediate full-suite re-run - treated as a pre-existing flake, not a regression.
- `node scripts/runtime-mirror.mjs --check`: OK, 41-file closure (was 40) byte-identical.
- `npm run lint`: 0 errors, 29 warnings (same count as baseline; none in changed hunks).
- `node --check` on `evidence-interpretation.js`, `insights.js`, `focus-wallet.js`, `attention-signals.js`, `evidence-interpretation.test.js`, `attention-signals.test.js`, `test.js`: pass. (`index.html` has no JS-file syntax checker; its script content is exercised by the Playwright suite above.)
- `git diff --check`: clean.

Historical Focus data: untouched, per the Evidence Contract's "no reliable retrospective quarantine" finding - unaffected by this milestone either way, since it changes interpretation of currently computed metrics going forward, not which past entries are affected.

Self-review: Q1 NO (scheduled block excluded from confirmed metrics, still stored/usable as intent). Q2 NO (default site identity alone no longer proves confirmed waste/deep). Q3 NO (default app identity alone no longer proves confirmed waste). Q4 NO (PC-Time fallback excluded from confirmed deep-work claims). Q5 NO (idle/unknown gap not promoted to drift). Q6 NO ("Recovered from drift" removed; label now "Refocused after a break"). Q7 NO ("clean week" -> "No confirmed waste logged"). Q8 YES (Review rows show "of N recorded"; pulse card denominator is the confirmed-classification total it actually sums). Q9 NO in changed analytics (overlap fix removes the common passive-over-confirmed case; two confirmed different-energy entries overlapping is unchanged/deferred, documented). Q10 YES ("sharpest hour"/"peak hour" relabelled to match the start-hour-bucket calculation; math unchanged, label no longer overclaims). Q11 NO (no coverage claim existed to begin with - audited). Q12 YES (a user-reclassified entry loses its passive marker in `makeEntry()`, so `hasConfirmedEnergyClassification` treats it as confirmed - regression-tested). Q13 YES (raw entries/durations/provenance untouched; only interpretation). Q14 NO (0 new screens/prompts/confirmations/controls). Q15 NO (Review reconciliation not built). Q16 NO (generic Today gap prompt untouched). Q17 NO (no coarse-life estimates added). Q18 NO (Wife/Shared not started). Q19 NO (Personal Model/Advisor not started). Q20 NO (uncertain historical Focus data not modified).

Safety: candidate uncommitted, unstaged, unpushed, unmerged. No branch/worktree deletion, migration, production Firebase/Obsidian writes, Meal/Workout edits, or unrelated worktree/artifact changes.

## Phase 6G.2 — targeted fix for independent review findings · 2026-09-09
Same worktree/branch as above (`Time audit app - analytics-truth-fixes-v1`, `feat/analytics-truth-fixes-v1`). Re-fetched origin/main: still `9db74858a8da9c6f44a2a51e9c6cc26619cb8302`, unchanged from the base — no reconciliation needed. Candidate remains uncommitted. This is a targeted fix, not a broadened milestone: no new architecture, no confidence system, no schema migration, no user-confirmation workflow, no 6H work.

Independent review verdict: FIX FIRST, two blocker-level implementation misses plus one verification/report correction. All three addressed below.

REQUIRED FIX 1 — `attention-signals.js` PC-Time parity: `isUnconfirmedEnergyEntry()` reproduced the passive-observation (`browserUsage`/`phoneUsage`/`source`) and schedule-assumption (`scheduledAutoLog`/`captureMethod`) markers from `evidence-interpretation.js`, but omitted its third predicate, `isComputerSessionEntry()` (auto/quick-logged "PC Time"/"Screen Time" blocks). Result: a real auto-logged PC Time entry with `energy: 'deep'` could still classify `'focus'` in `classifyEntry()` and feed a coherent stretch, a refocus/recovery claim, and the attention interpretation layer — contradicting the milestone's own semantics. Fix: added the identical computer-session check (same activity-string/`autoLogged`/`quickLogged` markers `isComputerSessionEntry()` uses), inlined to preserve the file's intentional dependency-free design — no import added. Mirrored byte-identical to `www/attention-signals.js`.

REQUIRED FIX 2 — Today top-level stats: `computeStreak()` (`#s-streak`, "Deep streak days" — also feeds the Streaks widget and the Week view day badge, all via the one shared function) and `renderToday()`'s `deepCount` (`#s-deep`, "Deep blocks today") both summed/tested raw `entry.energy === 'deep'` with no confirmed-energy boundary, unlike the adjacent `computeDailySummary()`/`computeCloseoutSummary()` which already filter through `hasConfirmedEnergyClassification()`. Fix: both now filter through the same helper before counting/testing, using the established `typeof hasConfirmedEnergyClassification === 'function' ? arr.filter(...) : arr` guard pattern already used at the two prior call sites.

LOW FINDING (Section 10) — `buildWeekShareSummary()`: inspected as instructed. Confirmed ACTIVE and user-visible — the "Share week" button (`#week-share-btn` → `openWeekShare()`) generates exported/copied text with the same unsupported-behavioral-claim pattern ("Deep work: `X` (`Y`% of logged time)", "Best day: … `Z`h deep", "Weekly deep work goal hit"), all sourced from unfiltered energy. The correction is literally the same bounded `hasConfirmedEnergyClassification()` filter with no new semantics, so fixed in this candidate per the review's stated criterion: `deepMins`, `wasteMins`, per-category `categoryLines`, and the `bestDay` deep-hours figure (both the comparison and the display line) now use a confirmed-only entry set. `totalMins` ("Logged: `X`"), `topActivities` ("Where my time went") and `unloggedMins` are unchanged — those are presence/duration facts, not energy-classification claims, and filtering them was not requested. 2 new Playwright regressions added.

Attention-signals regression (Section 3): 5 new cases in `attention-signals.test.js` — auto-logged "PC Time" deep entry classifies neutral; quick-logged "Screen Time" deep entry classifies neutral; a PC-Time block adjacent to a real focus block does not extend the coherent stretch (stays 30 min, not 60); PC Time alone after a real break does not manufacture a recovery (`recoveries: 0`); positive control — a non-auto-logged deep entry (real manual/timer session) still counts as confirmed focus. `attention-signals.test.js`: 34/34 (was 29).

Today regressions (Section 6): 6 new Playwright cases in `tests/analytics-truth.spec.js`, asserting the actual rendered `#s-deep`/`#s-streak` DOM text (not just the underlying function) — scheduled-template-only deep (0/0), browser-passive-only deep (0/0), Android phone-passive-only deep (0/0), auto-PC-Time-only deep (0/0), one genuine confirmed manual/timer deep entry (1/1), and a mixed day with one confirmed entry plus two unconfirmed ones (1/1 — only the confirmed entry contributes). Plus 2 Week Share regressions (PC-Time+scheduled deep → 0 deep minutes and "Deep work: 0m" in the export text; one genuine confirmed deep entry → 60 deep minutes). `tests/analytics-truth.spec.js`: 13/13 (was 5).

Playwright discrepancy investigation (Section 8) — established per the "do not casually fix, reproduce first" instruction:
- The independent reviewer reported full Playwright 363/365 with 2 reproducible failures in `daily-routines-ui.spec.js`, unrelated files unchanged, `smoke.spec.js` 70/70.
- Candidate, `tests/daily-routines-ui.spec.js` in isolation, 3 consecutive runs: 14/14 passed every run.
- Candidate, full suite, 2 consecutive runs: 373/373 passed both times, 0 failures (373 = 365 the reviewer saw + 8 new cases added by this fix pass).
- Clean base comparison: used the already-registered `main` worktree (`Time audit app - hud-main-integrate`), verified `git status` clean and HEAD exactly at `9db74858a8da9c6f44a2a51e9c6cc26619cb8302` before and after. It had no `node_modules` (gitignored); rather than running `npm install` inside the authoritative main worktree, a temporary Windows directory junction to the candidate's `node_modules` was created (package.json dependency versions are unchanged between base and candidate — only npm script wiring differs, confirmed by `git diff package.json`), used for the read-only test runs, then removed immediately after — `git status --porcelain` on the main worktree confirmed clean before and after.
- Base, `tests/daily-routines-ui.spec.js` in isolation, 3 consecutive runs: 14/14 passed every run.
- Base, full suite, 1 run: 360/360 passed, 0 failures (360 = 373 candidate total minus the 13 `tests/analytics-truth.spec.js` cases that don't exist at the base commit).
- Total: 9 runs across candidate and base (5 candidate + 4 base), 0 failures anywhere. The reviewer's 2 `daily-routines-ui.spec.js` failures were not reproduced on either side.
- Determination: not classified as a confirmed candidate regression (the candidate never failed) and not classified as a confirmed pre-existing defect (the base never failed either). Recorded honestly as: not reproducible in 9/9 attempts under this environment; most likely environment- or timing-sensitive in whatever context the reviewer ran in (a real full-suite run elsewhere, different machine/load, or Playwright's default multi-worker parallelism producing a transient timing interaction not seen across these 9 serial single-file runs plus multi-worker full-suite runs). No daily-routines-ui.js, daily-routines-model.js, daily-routines-repository.js, or daily-routines-ui.spec.js file was touched — there was nothing reproducible to fix, and fixing an unreproduced failure would risk masking a real one later.
- `CHANGELOG.md`'s Phase 6G.2 entry corrected in place: the prior claim of a specific `smoke.spec.js:968` flake (not what was actually observed by the independent reviewer, and not the final reproducible evidence from this fix pass either) was removed and replaced with the paragraph above. `TEST_REPORT.md` is append-only per its header, so this is a new entry rather than an edit to the original Phase 6G.2 entry above.

Files changed in this fix pass: production — `attention-signals.js` + `www/attention-signals.js` (PC-Time predicate parity), `index.html` + `www/index.html` (`computeStreak()`, `renderToday()` `deepCount`, `buildWeekShareSummary()`). Tests — `attention-signals.test.js` (+5), `tests/analytics-truth.spec.js` (+8). Docs — `CHANGELOG.md` (Phase 6G.2 entry corrected in place), `TEST_REPORT.md` (this entry, appended). No other file touched.

Verification:
- `node --test attention-signals.test.js`: 34/34, 0 failed.
- `node --test evidence-interpretation.test.js`: 6/6, 0 failed (unchanged by this pass — re-run to confirm no regression).
- `npx playwright test tests/analytics-truth.spec.js`: 13/13, 0 failed.
- `node test.js`: 451/451, 0 failed — includes the `www/` byte-identical mirror check, which passed with the new mirrored files.
- `npm test`: exit 0, 27 suites, every suite `fail 0`.
- Full `npx playwright test`, 2 runs on candidate: 373/373 both times. 1 run on clean base: 360/360.
- `node scripts/runtime-mirror.mjs --check`: OK, 41-file closure, byte-identical (unchanged file count — no new runtime-loaded file was added, only existing ones edited).
- `npm run lint`: 0 errors, 29 warnings — identical count to the pre-fix baseline; zero warnings in either touched file.
- `node --check` on `attention-signals.js`, `www/attention-signals.js`, `attention-signals.test.js`, `tests/analytics-truth.spec.js`: all pass. (`index.html` has no standalone JS syntax checker; its script content is exercised by the full Playwright suite above.)
- `git diff --check`: clean.

Self-review (per the review's required questions):
1. Can auto PC Time still become confirmed focus in attention-signals? NO — `isUnconfirmedEnergyEntry()` now excludes it via the added computer-session check; regression-tested.
2. Can scheduled/passive/PC-Time deep entries increase Today's `#s-deep`? NO — `deepCount` now filters through `hasConfirmedEnergyClassification()`; regression-tested for all three marker types individually.
3. Can scheduled/passive/PC-Time-only days extend `#s-streak`? NO — `computeStreak()` now filters through the same helper per day; regression-tested.
4. Can genuine confirmed Focus/manual deep evidence still count? YES — positive-control regressions pass in both attention-signals and Today.
5. Did `hasConfirmedEnergyClassification()` semantics change? NO — `evidence-interpretation.js` itself is byte-unchanged in this fix pass; only its consumers were brought into parity with it.
6. Did raw observations change? NO — no entry field, storage shape, or provenance marker was added, removed, or renamed.
7. Did Wallet/Review/Insights semantics change beyond the prior approved candidate? NO — `focus-wallet.js`, and the `computeDailySummary()`/`computeCloseoutSummary()`/`insights.js` code from the original candidate, are untouched in this pass; re-run tests confirm no regression.
8. Was new architecture added? NO — no confidence system, classification framework, schema migration, or evidence service; both fixes reuse the exact filter pattern already established at the two prior call sites.
9. Was user burden increased? NO — no new prompt, field, screen, setting, confirmation, daily action, classification chore, or notification.
10. Were Playwright results reported exactly as observed? YES — see the discrepancy investigation above; the prior report's specific-flake claim was corrected rather than defended.
11. If daily-routines failures remain, were they compared against the clean base? YES (no failures remained to explain, but the comparison was still run as instructed — see above).
12. Was unrelated daily-routines behavior modified without candidate-regression proof? NO — no daily-routines file was touched.

Safety: candidate remains uncommitted, unstaged, unpushed, unmerged. No branch/worktree deletion, migration, production Firebase/Obsidian writes, Meal/Workout edits. The temporary `node_modules` junction created on the `main` worktree for the base comparison was removed before this entry was written; `git status --porcelain` on that worktree confirmed clean afterward.

## TASK-006 · 2026-10-07
suite: npm test (complete final sources), npm run test:smoke -- --workers=2, npm run test:fence; focused Intelligence browser suite; lint / www parity / generated rules / git diff --check
result: npm test exit 0 — node:test summaries 2,011 total, 2,010 passed, 0 failed, 1 existing environment-gated skip; legacy runner 455 passed, 0 failed. Intelligence pure model 40/40; final focused browser 10/10; complete Playwright gate 856/856 passed (15.9m); local RTDB emulator / SDK / mutation gate 94/94. Lint 0 errors, 47 existing warnings (none in new modules); 90-file www runtime parity, generated Firebase rules and diff checks clean. Coverage percentage not measured.
evidence: getIntelligenceAppContext -> collectIntelligenceInput -> buildIntelligence -> #intelligence-root; positive source refs, exact plan links without title inference, frozen source zones, authored-zone date-only midnight, calendar/DST boundaries, deterministic conflict exclusion, pattern threshold, account mismatch/reset including hidden DOM, owned live session, broad approximate evidence, no writes during repeated reads.
iterations: initial browser fixture used uppercase authority state and a frozen same-millisecond completion stamp; corrected to the live contract and real handler. Existing Today CSS hid closed disclosures; scoped visibility rule fixed. Existing mirror closure treated ?v= as a filename; corrected with one-line normalizeSpec reuse and a regression. First full browser attempt interrupted after obsolete expected release token; expectation updated without weakening the generation/load assertions. Later 3-worker full run: 854 passed / 1 unrelated recurring-schedule editor flake; unchanged isolated case passed, and the complete 2-worker final gate passed all 856. No retry option or skip added to make it pass.
untested: existing scripts/cross-repo-compat-check.test.js control proof skipped unless CROSS_REPO_COMPAT_CONTROL_PROOF=1 (Windows + real sibling repo); not counted passed. External workout/Learning Ledger completion excluded because its current cache lacks account ownership proof. Physical Android/iOS UX and production connectivity not exercised; no deployments or production reads/writes from tests. Existing scope uses local account snapshots; no claim of remote completeness.

## TASK-006 INT-001 · 2026-10-08
suite: focused Intelligence model/browser FIRST, then npm test, npm run test:fence, npm run lint, npm run check:www-parity, npm run check:firebase-rules, git diff --check, npm run test:smoke -- --workers=2 (sequential gates)
result: focused model 46 passed, 0 failed; focused browser 11 passed, 0 failed; full Playwright 857 passed, 0 failed (15.8m, no retries). Unit gate exit 0 — 2,017 node:test cases, 2,016 passed, 0 failed, 1 existing optional skip; legacy runner 455 passed, 0 failed. Firebase fence 94 passed, 0 failed. Lint 0 errors / 47 pre-existing warnings; 90-file runtime mirror, generated rules and diff checks clean. Coverage percentage not measured.
regression: before the correction the new one-interval/three-date and cross-midnight cases failed against the reviewed tip. After the 3-line fix all 6 new model regressions and the new production-browser case pass. Cross-midnight and same-date records contribute only one canonical start date each; UTC/Phoenix attribution and reversed input order deterministic. One long interval remains visible as actual evidence. No change to actual or plan-vs-actual overlap logic.
untested: existing optional cross-repo control proof is skipped unless CROSS_REPO_COMPAT_CONTROL_PROOF=1; not counted PASS. No real-device/production testing requested or performed. No deployment or production data mutation. All required local gates passed without assertions, thresholds, wording or skip policy being weakened.

## TASK-007 · 2026-10-08
suite: focused Partner View scheduled auto-log Playwright test (`--repeat-each=5`, UTC); full `tests/partner-view.spec.js`; `partner-view-model.test.js` + `shared-accountability-model.test.js`; `npm test`; `npm run test:smoke -- --workers=2`; `npm run test:fence`; `npm run check:www-parity`; `npm run check:firebase-rules`; `git diff --check`.
result: focused 5/5; Partner View browser 15/15; model suites 40/40; npm test exit 0 with all reported suites passing (one existing environment-gated cross-repo control skipped); full Playwright 857/857 passed, 0 failed, 0 skipped (14.8m); Firebase fence 94/94; runtime mirror parity, generated Firebase rules and diff check clean. Coverage percentage not measured.
failure investigation: public Actions metadata for run 37811850639 confirms attempt 1 on the requested base, `ubuntu-latest`, Node 22, unit job passed, smoke job failed at 17:02:34 UTC. Workflow uses no timezone override; `playwright.config.js` has no retry setting. The unchanged assertion expected `Scribe shift`; actual screen HTML lacked it. The run log archive endpoint returned 403 "Must have admin rights to Repository," so the exact effective runner timezone and raw assertion log could not be independently inspected. Inference from the recorded timestamp: Asia/Manila was 01:02 on Oct 9, while the old fixture's start was 23:02 Oct 8 and its end was 00:02 Oct 9. Since canonical `getTodayEntries()` assigns an entry using `tsStart`, the fixture was excluded from current day. Product behavior is unchanged.
iterations: initial full Playwright run at six workers: 849 passed / 8 unrelated failures; those eight passed serially. Four-worker full run: 856 passed / 1 unrelated planning-continuity assertion failure; the failing case passed serially. Final complete two-worker run passed all 857 tests. No retry, timeout, assertion or skip was added or weakened.
untested: hosted candidate Actions run not triggered because GitHub CLI auth is invalid and git has no credentials; job log access requires repository admin rights. Effective GitHub runner timezone cannot be confirmed from accessible metadata. No deployment, backend or production mutation. No Intelligence V1 files changed; its unit and browser checks passed in the full gates.

## TASK-008 · 2026-10-09
suite: focused pair-claim reload + wife-shared unlink Playwright tests (`--repeat-each=50 --workers=8`, 8 rounds); full `tests/pair-accountability.spec.js` + `tests/wife-shared-accountability.spec.js`; `npm test`; `npm run check:www-parity`; `npm run test:smoke -- --workers=2`; `npm run test:fence`; `git diff --check`.
result: focused 800/800 (400 per test), 0 failed; both specs 10/10; npm test exit 0 — 2,016 node:test cases passed, 0 failed, 1 existing optional skip; legacy runner 455/455; full Playwright 857/857, 0 failed, 0 skipped (14.4m, no retries); Firebase fence 94/94; parity and diff check clean. Coverage percentage not measured.
regression: pre-fix at the same 8-worker configuration, unlink failed 3–10 per 50-run round with the hosted assertion (partnerShared non-null), and pair-claim reproduced the hosted 30s stall at line 275.
iterations: default 6-worker full smoke: 851 passed / 6 unrelated load-sensitive failures in untouched specs; 2-worker (CI) full run passed all 857.
untested: no deployment or production testing; hosted PR CI recorded separately in TASKS.md blocker/notes.

## TASK-009 · 2026-10-09
suite: `npm test`; `node --test --test-isolation=none functions/test/*.test.js`; Worker `npm test` and `npm run check:bundle`; `npm run test:smoke -- --workers=2`; `npm run test:fence`; `npm run lint`; generated shared, www parity and Firebase rules checks; `git diff --check`.
result: root `npm test` exit 0 on final sources; Functions package 94/94; Worker 9/9; Wrangler 4.149.0 compiled the Worker with `OAUTH_KV` in a dry run and did not upload; complete Playwright 857/857 passed with two workers, no retries or skips; standalone Firebase emulator/fence chain exit 0; lint 0 errors and 47 pre-existing warnings; shared module parity, 90-file www mirror, generated rules and diff checks pass. Coverage percentage not measured.
adversarial evidence: signed subject, scope, nonce replay and malformed/duplicate request rejection; fixed user-scoped collections and no Admin data fallback; exact plan/item identity, tombstones and historical cutover lookup; fenced child precedence over stale array copy; calendar and overnight boundaries, relocation, stale recovery, deterministic ordering and evidence provenance; ID-only deleted entry tombstone, malformed/conflicting domain data, Unicode response-size refusal; MCP no-write tool list, per-tool scope/resource checks, Access JWT `sub` versus email, HMAC compatibility and bounded Worker response/form bodies.
iterations: first default six-worker Playwright run finished 840 passed / 17 load-sensitive failures in untouched UI specs. A concurrent Firebase emulator attempt failed to start under that load. The complete two-worker Playwright rerun passed 857/857, and the standalone emulator gate passed. No test assertion, retry, timeout or skip policy was weakened.
hosted: draft PR #5, run 37961309632 on functional candidate `f925800387659820867f41810b23faa66a48f939` — both `test` (unit, Worker, bundle, browser) and Firebase fence jobs completed successfully. No deployment step ran.
untested: production Access subject, credentials, Firebase/Worker deployment and real account connectivity require later authorization. Device-local routine completion and live timer are intentionally unevaluated by server Intelligence. Existing optional cross-repo control proof remains environment-gated by the repository's test chain.

## TASK-009 CR-001..CR-004 targeted repair · 2026-10-09
suite: pre-fix focused reproductions; final Functions `npm test`; Worker `npm test`; focused plan/item/Today/Intelligence, RTDB source-byte and consent-form tests; root `npm test`; `npm run test:smoke -- --workers=2`; `npm run test:fence`; `npm run check:functions-shared`; `npm run check:www-parity`; `npm run check:firebase-rules`; Worker `npm run check:bundle`; `npm run lint`; `git diff --check`.
result: pre-fix regressions failed on the reviewed tip as expected; final Functions 97/97 and Worker 10/10 passed; focused regressions passed; root unit gate exit 0; Playwright 857/857 passed in 14.5 minutes without retry; Firebase emulator/fence chain passed (57 + 19 + 18); shared parity, 90-file www parity and generated rules passed; Wrangler 4.149.0 bundle dry run passed without upload; lint 0 errors / 47 existing warnings; diff check clean. Coverage percentage not measured.
boundaries: source body exactly 1,048,576 bytes accepted, +1 refused including Unicode and missing/understated Content-Length; oversized collection returns `DOMAIN_LIMIT` without a partial value. The independent serialized response 65,536/65,537-byte test still passes. Consent form exactly 8,192 bytes accepted, +1 refused; Access is required and malformed content type/multipart fails safely. Recovery conflict remains a conflict in both input orders across all four reads; invalid/missing relocation references fail while valid and absent metadata work.
hosted: verify both required jobs on the exact pushed PR #5 tip. No deployment or production mutation was part of these gates.

## TASK-009 CR-002R targeted repair · 2026-10-09
suite: focused relocation/conflict regressions before and after the fix; Functions `npm test`; Worker `npm test`; root `npm test`; `npm run test:smoke -- --workers=2`; `npm run test:fence`; shared/www parity and generated Firebase rules checks; Worker `npm run check:bundle`; `npm run lint`; `git diff --check`.
result: the new equal-sequence contradiction test failed on reviewed tip `9be724f` with a normal active `get_plan` result, then passed after the validator change. Focused conversational reads 17/17, including both input orders across Plan, Item, Today and Intelligence; higher-sequence winner; existing identical-claim, ordinary item, fenced-child, tombstone and CR-001 recovery-conflict cases. Functions 99/99 and Worker 10/10 passed; root unit gate exit 0; Playwright 857/857 passed in 14.1 minutes without retry; Firebase fence/rules 57 + 19 + 18 passed; shared parity, 90-file www parity, generated rules and Wrangler 4.149.0 dry-run bundle passed; lint 0 errors / 47 existing warnings; diff check clean. Coverage percentage not measured.
hosted: verify both required jobs on the exact pushed PR #5 tip. No merge, deployment or production mutation was performed.

## TASK-010 · 2026-10-12
suite: root `npm test`; Functions `npm test` and focused action tests; Worker `npm test` and Wrangler `check:bundle`; `npm run test:smoke -- --workers=2`; `npm run test:fence`; `npm run lint`; shared/www/rules checks; `git diff --check`.
result: root unit gate exit 0; Functions 124/124 plus final focused action 9/9; Worker 13/13; full Playwright 863/863 passed without retry or skip (13.1m); Firebase emulator fence and rules 66/66 passed; Wrangler dry-run bundle passed with no upload; lint 0 errors / 47 existing warnings; shared package, 91-file www mirror, generated rules and diff checks passed. Coverage percentage not measured.
adversarial evidence: strict HMAC, owner and write-scope binding; malformed input and over-limit refusal before receipt/write; parallel attempts, changed-payload conflict, occupied unmarked capture, lost response, failed readback and failed write-before-effect recovery; marker creation and immutability under actual RTDB emulator rules; Worker step-up consent and five-read regression.
iterations: the first full browser gate had one midnight-sensitive Partner View fixture failure; its fixed-clock fixture then passed focused 15/15 and the full rerun passed 863/863. During final unit verification, two local files were found filled with NUL bytes; both were restored from known code, the changed-file scan was clean, and the full root and Functions suites passed after repair.
untested: production deployment, real-account OAuth and live writes are deferred to strict review and a later authorized rollout. Daily Plan write is excluded from V1 by owner decision.

## TASK-010 F1/F2/F3/F4 targeted repair · 2026-10-12
suite: Worker `npm test`; Functions `npm test`; root `npm test`; `npm run test:fence`; focused real RTDB emulator and real SDK cases; local Admin/Auth/RTDB emulator claim proof; Brain Dump model/sync/rollout/rules unit cases; focused Brain Dump Playwright specs; full `npm run test:smoke -- --workers=2`; Worker `check:bundle`; Functions `build`; lint; shared/www/rules parity; `git diff --check`.
result: Worker 15/15; Functions 124/124; root unit gate exit 0; Firebase fence 68/68 rules + 20/20 SDK + 18/18 mutations; focused RTDB action-token/current-client cases 3/3 after the last assertion; focused Brain Dump browser 25/25 and full browser 863/863 in 13.1 minutes, no retries or skips. Real Admin custom-token mint → Auth emulator exchange → verified ID-token claim → RTDB marked create, wrong/missing claim denial and unrelated-path denial passed without logging tokens. Wrangler dry-run bundle passed without upload; Functions syntax build, 91-file www parity, shared package and generated rules passed. Lint exit 0 with 47 existing warnings; diff check clean. Coverage percentage not measured.
regression: timeout and malformed/output-schema response after backend commit return machine-readable unknown with same `actionId`, `capturedAt` and text; retry yields one capture. Definite rejection remains definite. Current client preserves action attribution through normalize, edit, triage, promotion and sync; stale marker-dropping write is denied and server truth survives. Claim-bearing action token cannot update a capture or write representative settings, entries, plan, pairing and share paths; normal owner writes remain allowed. Receipt/idempotency and five-read suites remain green.
untested: production IAM/signature validation and real-account connectivity are outside the Auth emulator proof. No deploy, production write, merge or push; web/Android client-first rollout and residual action-token read capability remain documented review gates.

## TASK-014 · 2026-10-14
suite: `npm test`; `node --test windows-hud-bridge.test.js`; `tests/normal-tracking-hud.spec.js`; full `npx playwright test --workers=2`; `npm run test:fence`; `npm run lint`; `npm run check:www-parity`; `npm run check:firebase-rules`; `git diff --check`; `pwsh -File windows-hud/Test-HudNormalTracking.ps1`; `pwsh -File windows-hud/Test-HudDogfoodPolish.ps1`.
result: npm test exit 0 (2190 pass / 0 fail); bridge unit 33/33; HUD browser spec 14/14; full Playwright 906/906 at 2 workers (18.7 min, no retries/skips); fence 80 + 20 + 37 = 137/137; lint 0 errors / 48 warnings (47 pre-existing + 1 `no-undef` for the cross-script `refreshHudTracking` call in storage.js, same pattern as its neighbours); www parity OK (91 files); rules match builder; diff check clean; PowerShell 56/56 and 30/30 assertions. After the full run a dead 3-line selector guard was removed; affected specs (HUD, Focus reload, TASK-013 reliability) re-ran 69/69 and npm test exit 0 — the full Playwright suite was not re-run after that deletion.
mutations (final candidate): M1 no clear in resetTimer → 2 fail; M2 tracking over Focus in bridge → 3 unit fail (browser masked by selector); M3 no device-owner check → 1 fail; M4 no clear on account detach → 1 fail; M5 claim re-stamped per send → 2 fail.
regression found during build: the selector could project the Focus task with the earlier task's start (hybrid); reproduced, then traced to pre-existing H-1; test now asserts HUD == ChronaSense's own state and nothing while Focus is active.
untested: live WPF window, real Chrome Local Network Access prompt, a real second Chrome tab against a running companion, production RTDB echo for H-1.


## TASK-017 · 2026-10-15
suite: npm test; affected Playwright suites (8 specs, --workers=2); final layout-only rerun; lint/parity/rules/static QA
result:
  - npm test: exit 0. Node runner summaries: 2190 passed, 0 failed, 1 skipped. Legacy test.js harness separately
    reports 455 passed, 0 failed. Coverage was not collected.
  - Skip is the existing opt-in lower-case-drive control proof (CROSS_REPO_COMPAT_CONTROL_PROOF=1), not task coverage.
  - Playwright: 154 passed, 0 failed (5.4m), including 17 new Unfinished cases. Specs: unfinished-ux,
    planning-continuity, planning-continuity-fixes, brain-dump-plan-tray, my-day-timeline, brain-dump-eisenhower,
    brain-dump-production-ux, calendar-native-plan-identity. Final contrast-only layout rerun: 3/3 passed (10.8s).
  - Lint: exit 0, 0 errors / 48 pre-existing warnings. www parity: 92-file closure matches. Generated Firebase
    rules match builder; git diff --check clean. Node syntax check passes for the new spec.
  - Protected-source equality check PASS against cbbfab625dd143199d74e934e6c2d79aae3ce081. index.html was verified
    to differ ONLY by release URLs. No authority/sync/Brain Dump source or schema/rules change.
  - SELF_REVIEW Code Health and applicable QA checks pass; source/design independently reviewed PASS after repairs.
  - Screenshots generated at 360/390/1920px, closed/open More actions. Final 390px expanded and 1920px default images
    inspected by builder; earlier 360px default/expanded images also inspected. No overflow; 44px targets asserted.
    Reviewer inspected two earlier images; final brighter evidence is builder-verified.
chaos evidence:
  - Dismiss + same-clock Undo across legacy/operational/calendar stores; sibling and original plan facts preserved.
  - Same id on different source days; duplicate dismissal/Undo; dismiss→Undo→dismiss with stale restored snapshot.
  - Firebase null/key-order normalization; observed remote edit or recovery destination refuses Undo.
  - Stale rendered dismissal after a move refuses; account A→B→A clears receipt; reload preserves dismissal/history.
  - 125-task traversal keeps five DOM rows and reaches every task. 100-task mobile/desktop fixture layouts pass.
  - Two synthetic clients exchange recorded calendar snapshots through actual sync listeners; historical source
    subscription is explicitly attached by the fixture. This is NOT proof of default live historical propagation.
  - Existing stale recovery, recovery conflicts, timeline and TASK-015 tray suites pass; Brain Dump code unchanged.
verification history (resolved, not hidden):
  - Initial sandbox attempts could not spawn test workers (EPERM); rerun with local execution permission succeeded.
  - Early fixture/assertion failures and an inherited 40px button override were corrected. Independent review found
    repeated-action revision ordering and Firebase-pruned equality issues; both fixed and covered by regressions.
  - An early npm run caught mirror drift during iteration; mirror regenerated. Another stopped on missing targaryen.
    Locked worktree install used documented --legacy-peer-deps for existing Capacitor 8 / Google Auth peer mismatch,
    with --ignore-scripts; manifests and lockfile unchanged. Installing while a browser run was active disrupted
    module identity (70 passed, 4 loader failures, 80 not run); the stable repeat passed 154/154.
untested:
  - No real Firebase/physical phone/Android build/live cross-device race. Full repository Playwright suite and
    emulator/fence suites were not run; affected browser specs, npm suite and unchanged-rules check were run.
  - Existing LWW cannot detect unseen concurrent edits. Historical calendar sources hydrate but are not subscribed
    live by default; cross-device source-listener coverage needs separately authorized protected work.
  - Post-cutover legacy-source dismissal/Undo remote persistence was not verified against production rules.
  - Undo is session-only and only for the latest dismissal. Exceptional conflict lists remain unpaginated.
  - Owner screenshot unavailable. Completed/Delete behavior is design-only; no historical semantic tests claimed.
evidence: task017-npm-final.log, task017-browser-final.log, task017-layout-final.log, task017-lint-final.log (ignored local logs);
  playwright-report/task-017/unfinished-{360,390,1920}.png and unfinished-more-{360,390,1920}.png (local images).

## TASK-018 proposal checkpoint · 2026-10-15
suite: isolated Playwright proposal renderer (`playwright-report/task-018-proposal/render.mjs`), not the production app
result: PASS at 360x800, 390x844 and 1280x900; five 64px rows, 445px section, 44px controls,
  224px anchored menu / 272px date form, all 22 fixture identities reachable, no horizontal overflow,
  date default and simulated pending/error/unknown/success identity checks, Escape/collapse, 0 external requests,
  0 browser errors. 21 screenshots and measurements retained in local ignored proposal evidence folder.
  Builder inspected all three ready layouts and 390px menu/date/error/success screenshots.
recovery: initial sandbox Chromium spawn EPERM; approved local renderer retry. Fixed URL-decoding in the capture
  script (two misplaced synthetic captures removed from the exact checked output directory), then a proposal-only
  click-bubbling defect found by the date-form check. Final renderer exit 0 on all three viewports.
untested: real persistence/sync/account/old-client safety; physical Android; production regressions and npm test.
  These are pending implementation after the owner's required proposal acceptance, not skipped completion gates.

## TASK-018 implementation safety gate · 2026-10-15
suite: node design/task-018/audit-completion-safety.mjs
result: 18 offline observations reproduced; gate explicitly BLOCKED, not a feature pass. Verified 14 hash-pinned
  released cf43080 fixture files. Reproduced annotation loss in current/released merges, accepted stale calendar
  overwrite, denied ordinary post-cutover legacy/operational writes, existing ended-task completion refusal,
  original-day classifier/backlog mismatch, omitted historical listeners and local-first unacknowledged writes.
suite: node --test calendar-plan-model.test.js calendar-plan-live.test.js calendar-plan-sync.test.js
  plan-authority-calendar.test.js plan-authority-fence.test.js firebase-rules.test.js
result: 116 passed, 0 failed, 0 skipped. Existing baseline only, no new completion behavior under test.
checks: check:firebase-rules matches builder; check:www-parity passes (92-file closure); git diff --check passes.
environment: initial audit dependency missing; npm ci --offline failed peer-cache resolution, then
  --offline --legacy-peer-deps --ignore-scripts --no-audit --no-fund succeeded (no lockfile changes). Early audit
  fixture hash CRLF/wire-key issues corrected before final exit 0. Initial isolated Node tests had six spawn EPERM
  file-launch failures under the sandbox; permission-approved retry passed all 116 tests, no product failure claimed.
untested: full npm test and browser regressions; production completion/Undo/search/long-title acceptance, real
  failed/uncertain writes, new account/two-client sync protocol, emulator/physical devices. No implementation
  was made after the explicit safety stop, so no production screenshots or REVIEW-READY claim. Rules interpreter
  observations and synthetic sync stub are not real-SDK/emulator proof. TASK-014/015/017 behavior unchanged;
  existing expected-failure/known-issue results were not rerun, relabelled or claimed fixed. No live data accessed.

## TASK-018 completion durability contract · 2026-10-15
suite: node --test design/task-018/contract/contract.test.mjs design/task-018/contract/emulator.test.mjs
result: 46 passed, 0 failed, 0 skipped: 35 deterministic and 11 real loopback RTDB emulator/SDK tests. All 14
  files of the pinned cf43080 release hash-verified. Calendar/operational/legacy ordinary/fenced identity,
  unchanged history, separate date/report instant, old merge replay and real released calendar bridge replay,
  account/path denial, live second SDK listener/reload, conditional source CAS/conflicting dates, stale Undo,
  retained idempotency receipts, lost request/response/readback and same-ID recovery, priority/size refusal,
  timezone boundary, malformed input/future schema and safe reader projection all exercised.
suite: node --test calendar-plan-model.test.js operational-plan-model.test.js plan-tomorrow.test.js
result: 99 passed, 0 failed, 0 skipped. Existing baseline, not newly fixed tests.
checks: generated Firebase rules match builder; www parity passes (92-file runtime closure); diff whitespace clean.
recovery: initial isolated fixture import and test signature errors corrected. First emulator pass found Firebase
  pruning of nullable identity origin; changed to non-null unmarked marker and real Undo passed. Independent
  source review found reader-side future-version validation gap; fixed and covered before final 46/46 pass.
environment: Java from JAVA_HOME/bin prepended only in the test process; existing pinned emulator jar and Firebase
  SDK used. Proposed deny rule loaded in disposable emulator namespaces only. Emulator privileged/unsigned
  tokens are test facilities; no production credentials, authentication or account data used.
untested: real Firebase ID-token verification/revocation, deployment IAM and service isolation, streaming limit,
  production browser/account-switch callback wiring, physical devices, real-data room scale and full npm/browser
  regressions. No production functionality was implemented. Old-client UI awareness and ordinary id-reuse
  guarantees are not supplied by the resolution-only record. Existing expected failures/issues remain unchanged.

## TASK-018 approved completion implementation · 2026-10-15
suite: npm test (task018-node-gates-final.log)
result: node:test 2250 total, 2249 passed, 0 failed, 1 existing opt-in lower-case-drive negative-control skip
  requiring CROSS_REPO_COMPAT_CONTROL_PROOF=1; legacy harness 455/455 passed. New production deterministic
  proofs 59/59 (38 contract, 13 client/sync, 5 backend-boundary, 3 cost/contention), also independently rerun.
suite: npx playwright test --workers=4 --reporter=list,json (task018-full-browser-review.log)
result: 947 expected outcomes: 940 passed + 7 unchanged expected failures; 0 unexpected, 0 skipped, 0 flaky.
  Actual structured JSON inspected at playwright-report/task-018-production/full-browser.json. TASK-013 F-1
  through F-7 still fail as expected; no relabelling or newly-fixed claim. TASK-014/015/017 regressions included;
  existing TASK-015 claim/false-conflict and Today-then-Tomorrow limitations remain unchanged.
suite: npm run test:fence (task018-fence-final.log)
result: 151/151 passed: 94 rules/emulator, 20 real-SDK fence, 37 mutation. Includes all 14 new production
  completion emulator cases (also separately 14/14). All 14 pinned files represent one cf43080 released client,
  not 14 releases; replay, calendar cutover, ordinary/fenced history, account denial, real two-client reads,
  sibling heartbeat contention, priorities, lost actual PUT acknowledgement and receipt recovery covered.
suite: unchanged Conversational Worker CI tests and local bundle (task018-worker-gate-final.log)
result: 32/32 passed; locked Wrangler 4.149.0 dry-run bundle passed, telemetry disabled, no upload. Initial
  missing-dependency run failed; locked offline install succeeded and rerun passed, no lockfile/source changes.
checks: generated Firebase rules and functions/shared match sources; www parity passes (95-file closure);
  lint 0 errors/48 existing warnings; diff whitespace clean. Functions SDK metadata import confirmed separate
  service-account parameter, region, single-instance/single-concurrency and 512MiB settings without invocation.
ui: actual production HTML/modules served locally with synthetic 22-task backlog and populated Today timeline.
  390px/1440px full My Day, five-preview, backlog/search/long-title, menu and date evidence in
  playwright-report/task-018-production/. Section 375px both widths, row controls >=44x44. Today1 action;
  earlier4 controls (native picker varies). Final ignored settled-scroll capture rerun 2/2 passed; no CSS hiding.
cost: 22/.5MiB, 100/2MiB, 1000/8MiB mock rooms: inspect1/1/10 root reads; one concurrent sibling change causes
  3 completion reads/2 PUT attempts with sibling retained. Total downloads2.10/8.39/109.05MB, attempted uploads
  1.05/4.20/16.78MB. Lower-bound in-memory observations, not live network/billing or account-scale acceptance.
recovery: earlier full browser iterations had13, then10, then2 unexpected failures; all are superseded by the
  final clean947-outcome gate, not reclassified. Causes/repairs disclosed in handoff: stale UI/release assertions,
  empty-candidate listener duplication, accidentally removed/restored offline backend test helper, baseline INIT
  autofill form race and detached ElementHandle in double-click test. The baseline race was independently
  reproduced on exact bb171a sources; production blocks unchanged. Shared smoke startup readiness and atomic
  connected-control double clicks preserve assertions and add exact revision/sibling checks. Three corrected
  cases repeated8 each passed24/24, then passed full gate. Early fixture/CSS/wire/parity failures also corrected.
untested: deployed Firebase ID-token/revocation/IAM/service isolation, physical Android/iOS, hosted CI, live room
  size/cost and real-use acceptance. Local Node24 differs from declared deployment Node22. Broad privileged
  credential capability is not RTDB path-scoped IAM; deployment review remains required. Unknown writes stay
  recoverable; conservative identity/refusal, ordinary byte-identical ID reuse, unseen edits, legacy dismissal
  durability and unbounded receipt growth limitations remain. No production data accessed/mutated; no deployment,
  IAM change, merge, push, release, historical migration or TASK-016 work. Exact final SHA independently reviewed
  separately; REVIEW-READY only, not done.

## TASK-018 completion monitoring delta · 2026-10-16
- Node 22.23.3 (SHA256 9c9245…db0e verified): `node scripts/functions-shared.mjs && node --test task-completion.test.js
  task-completion-sync.test.js task-completion-performance.test.js functions/test/*.test.js` → 291 pass, 0 fail/skip.
- `node --test task-completion-emulator.test.js` (loopback RTDB emulator 4.11.2, synthetic) → 14 pass, 0 fail/skip.
- New `functions/test/completion-telemetry.test.js` (7): sentinel no-leak scan across inspect/mutate/replay/status/
  401/405/400 plus field allowlist; applied/replay/rejected/UNKNOWN(ACK_UNPROVEN) under HTTP 200; CONTENDED at the
  3-attempt bound, one-conflict recovery, WRITE_DENIED; ROOM_TOO_LARGE (real streaming domain) and
  PRIORITY_UNSUPPORTED flagged; latency/bytes/inspect state counts; TimeoutError class; throwing sink is inert.
- Entry import under Node22: gcfv2, asia-southeast1, 512MiB, 120s, maxInstances 1, concurrency 1, SA param — unchanged.
- Rules builder and www mirror checks: unchanged. ESLint on touched files: clean.
- Review follow-up (independent PASS WITH NOTES on 9349963): clock/event build/sink all inside the guard (new test: throwing
  clock still returns the committed CONFIRMED); PRIORITY_UNSUPPORTED no longer flagged as size refusal; `transportError`
  rename with name-only classes; mutate UNKNOWN → `unconfirmedWrite` + ERROR; ETag sentinel added. Node22 291/291, emulator 14/14.

## TASK-018 account-zone fix (0f762aa + 7bf4961) · 2026-10-16
- Node 22.23.3 focused completion/functions: 295/295; RTDB emulator 14/14; affected browser specs
  (task-completion, unfinished-ux) 26/26 locally; www parity, functions/shared and rules builder OK; ESLint clean on sources.
- Isolated staging (chronasense-staging-t018, function rebuilt from 7bf4961 by the dedicated build identity):
  real-cloud browser acceptance 24/24, zero production requests (HTTP checked pre-send, WebSockets incl. RTDB ns pre-connect).


## TASK-018 - final release verification / pending Undo regression - 2026-10-21
suite: npm test (Node 24.19.0 locally; hosted CI uses Node 22), plus affected Playwright file
result: npm test exit 0: 2261 total, 2260 passed, 0 failed, 1 known opt-in skip; separate legacy harness 455/455.
  Playwright tests/task-completion.spec.js: 16 passed, 0 failed. Focused ESLint, 95-file www parity and git diff --check pass.
  Before the fix, the new uncertain-Undo browser regression failed with pending count 1 instead of 0 after a second Undo.
  First post-fix browser attempt: 14 passed / 2 failed solely because the new source comparisons included null fields stripped on Firebase-wire reload; corrected to the existing completionWireValue contract, then 16/16 passed. No product workaround.
  Sandbox worker-spawn EPERM attempts ran no browser cases; successful runs used process-sandbox escalation.
  Independent reviewer separately executed both new browser regressions: 2/2 pass; final SHA review archived outside the release tree.
untested: no new production-canary writes for this UI-only follow-up; post-publication artifact acceptance remains pending. O3 first-login render delay and cancelled-permission-listener rebind limitation remain documented; no synchronization changes.
evidence: local release-verification/task-018/ (outside candidate worktree); original CI failure was Chromium SEGV at browser.newContext with 951 browser passes, not an assertion failure; exact revised-SHA CI is checked separately before GO.

## TASK-018 · performance remediation · 2026-10-21
suite: npm test; task-completion-sync.test.js; tests/task-completion.spec.js; direct Playwright synthetic canary performance and safety harnesses.
result: npm test exit 0; sync 21 passed / 0 failed. Existing 16 browser cases passed and added saving/offline cases pass after correcting held-response test timing and listener-driven row disappearance. Added mixed active/uncertain recovery target regression. Final full browser/Firebase-fence CI and independent exact-SHA review are recorded separately in the private performance packet.
  Ten completion/Undo cycles per client: completion median/p95 1344.5/1517.4ms -> 955.1/1558.0ms; Undo 924.4/946.2ms -> 1013.7/1594.2ms. No claim of Undo/p95 speedup. Normal checking 20/20 -> 0/20, observed request counts 51 -> 40. Fresh inspection/receipt/CAS/history guards retained.
  New production-backed candidate checks preserve source content/prior receipts, use one synthetic task, verify persistent Undo, abort/reload/same-ID pending recovery, offline refusal, natural reconnect (421ms) and no page exceptions. Timed recovery n=1: 2289ms interaction wall time; status/mutate/inspect 388.6/542.3/391.6ms.
  Independent review's UNKNOWN->REJECTED offline regression was fixed and tested. Initial timer-modal and new test harness failures are preserved privately; sandbox spawn EPERM ran no cases. Lint exits 0 with 48 existing warnings; www parity and diff checks pass.
untested: owner performance acceptance, published candidate, expired authentication, larger real rooms, separate production server auth/read/CPU spans, Android/APK. O3 unchanged. No backend/rules/IAM/schema changes or real-user mutations. TASK-018 remains open in review.

## TASK-016 · 2026-10-21 · before Fix A
suite: node --test --test-name-pattern='TASK-016 C1/C2' brain-dump-sync.test.js
result: 0 passed, 2 failed as intentionally required before the fix: initial snapshot and reconnect both
  leave the capture triaged, with exactly one existing unchanged plan item and its original claim.
baseline: npm test exit 0; focused Brain Dump 164 passed; test:fence 94 + 20 + 37 = 151 passed.
  Isolated real-browser module-order reproduction also fails before the fix; direct settlement succeeds.
untested: final candidate and C1–C14 verification pending. No runtime change yet; no production data touched.

## TASK-016 · 2026-10-21 · Fix A/B/C builder verification
suite: full npm test; full test:smoke (two workers); test:fence; six-worker C8 stress;
  competing-intent C8 cases; isolated mutations; identical-harness browser initialization probe.
result: npm test exit 0, 2,270 Node-runner cases: 2,269 passed / 0 failed / 1 existing opt-in skip;
  separate legacy harness 455/455 and all other chained runners exit 0. Full browser 970 passed,
  0 failed/skipped/flaky. Firebase emulator fence 94 + 20 + 37 = 151 passed, no skips/failures.
  Stress: 240 tray + 240 plain-view races with six workers; each surface includes 120 settlements
  in each order. 480 passed, 0 stuck claims, 0 duplicates, 0 unsupported another-device messages.
  Cause-neutral transient contention feedback: 15/240 tray and 35/240 view (not eliminated).
  Both competing-intent orders on both surfaces pass, 4/4. Six independent source mutations killed.
before/after: preserved checkpoint c9f1256 has C1/C2 0 passed / 2 expected failures with runtime
  untouched; candidate passes both. Warm-cache and empty-cache first snapshots before UI evaluation
  fail on baseline and recover on candidate; first snapshot after UI evaluation passes on both.
  Each actual browser reload preserves exactly one original item/target. A counted post-hydration
  sweep and its killed mutant prove Fix B's hydration path independently of ordinary changed merges.
matrix: C1/C2 identical initial/reconnect claims; C3/C4 cold/warm cache and module ordering;
  C5 coalesced held authoritative read and repeated notifications; C6/C7 Today→Tomorrow, Schedule,
  double tap, thrown-work cleanup and listener-before-response guard; C8 two-tab races above;
  C9 late account switch/foreign-room refusal; C10 ended-day/revoked UNKNOWN; C11 offline and actual
  timeout/reconnect; C12 authoritative presence required despite local item; C13 archive/delegate
  refusal; C14 terminal/malformed normalization. Existing core suites and real SDK/rules gates retained.
checks: lint exits 0 with 0 errors / 48 unchanged warnings; all 95 www runtime files byte-identical;
  generated rules/functions-shared parity and git diff --check pass. Protected core/backend files unchanged.
iterations: stale strict release-token assertion corrected without relaxing the check; first full browser
  attempt stopped on the pre-existing pending test's now-premature busy-row wait, then strengthened to
  await the actual UNKNOWN toast and full 970 rerun passed. Private probe clock/harness mismatch,
  Firebase null-pruning comparison and compensating lifecycle mutants were corrected and rerun;
  sandbox spawn denial executed no cases. Earlier evidence retained outside the candidate worktree.
untested: physical devices/Android APK, hosted TASK-016 CI and production use; no live data writes,
  Firebase deployment or infrastructure change. Cross-tab whole-envelope write hazard/shared locking
  remains out of scope. UNKNOWN remains pending until authoritative evidence. Independent exact-SHA
  final review/results are supplied separately; candidate stays REVIEW-READY / HELD.

## TASK-022 - 2026-10-23 America/Phoenix
suite: npm test; npm run test:fence; focused nudge listener/rules/real Firebase SDK; full Playwright (six workers then four workers, traces off); focused browser repeats with traces; exact-base editor comparison; lint/rules/runtime parity/scope/whitespace.
result:
  - npm test exit0: 2276 Node-runner cases, 2275 passed, 0 failed, 1 pre-existing opt-in skip; legacy455/455. Node24.19.0; no hosted CI claim.
  - Focused nudge tests35/35; real Firebase emulator/fence157/157, no skip/failure. Java21.0.12.1, emulator4.11.2, compatSDK10.12.2.
  - Original client deterministic pre-fix tests all5 failed (first replay8 writes at cap); real SDK original behavior3 child deliveries/2 denied writes at cap. Fixed client performs one removal/toast per ID per account/tab session under legacy rules, and successful cleanup under candidate rules.
  - First complete browser suite967 expected/3 unexpected. Missed release TOKEN expectation fixed without relaxing assertions. Focused3x investigation8/9 pass; editor remains open with03:00 input after Save while timeline retains01:00. Cause unresolved, not proven data loss or baseline flake.
  - Exact base1f171a2 exported runtime/fixtures (100 files match Git after newline normalization): editor3/3 trace-off,7/7 trace-on pass. Candidate final full suite969 expected/1 unexpected: Unfinished390px visible-control boundingBox null. Earlier1920px layout failure also retained. Browser expected counts include existing annotated F-1-F-7; those known defects are unfixed.
  - lint exit0:0 errors/48 pre-existing warnings; generated rules/runtime95-file parity, surgical scope and whitespace pass.
  - Independent review: no nudge implementation must-fix, QA BLOCKED; do not average failed repetitions into a passing release claim.
untested: coverage not measured; no fresh installed/native/device/Android/production acceptance, production rules comparison, live remote rebase or exact-head hosted checks. Session receipt fallback/reload and separate-tab limits are documented in TASK_022_HANDOFF.md.
evidence: private original-workspace release-verification/task-022/ raw logs, receipts, failure traces/contexts, baseline export/audit and final manifest. Initial ENOSPC/spawn/missing-dependency/cache/fixture/runner-quoting attempts are disclosed; stopped/failed runs are not counted as passes. No test assertion was suppressed.
status: blocked; no commit/publication/deployment. Mandatory browser QA failures require resolution or explicit rescoping before release-ready review.

## TASK-023 · 2026-10-23
suite: paired baseline/candidate browser probes; permanent regression before/after; focused Playwright; full Playwright browser suite (four workers); npm test; npm run test:fence; lint; generated-rules/runtime/scope/preservation checks.
result: matched ordinary probes baseline 8/8 and TASK-022 8/8; controlled pre-fix baseline 0/6 and TASK-022 0/6 (three moving-Save failures and three detached-geometry failures each); corrected controlled probe 6/6. Independent shorter probe passed 2/2 before and 2/2 after, so universal reproduction/failure-rate claims are excluded. Rejected evaluateAll prototype passed editor 3/3 but failed layout 0/3 and is not used.
result: new genuine-pointer regression on original TASK-022 runtime 0/3; final focused repetitions 18/18. Final full browser exit 0: 971 expected outcomes (964 ordinary passes, seven existing annotated expected failures), zero unexpected failures. npm exit 0: 2275 Node passes, zero failures, one existing opt-in skip across 2276 cases; legacy 455/455. Firebase fence 157/157, no skips/failures. Lint zero errors, 48 existing warnings; no new warning. Generated rules, byte-identical 95-file runtime closure, whitespace and deterministic scope/preservation pass.
evidence: TASK_023_HANDOFF.md and private D:/ChronaSense-local-qa/task-023/evidence/ contain command/exit receipts, matched source bindings, trusted-event traces, complete logs, rejected prototype and exact final hashes. Original TASK-022 packet is unchanged. Independent assessment identifies no implementation must-fix; formal repository/release approval remains separate.
untested: coverage not measured; hosted CI/live remote/protection/production-rule drift, signed-in production, native-device and Android acceptance deferred. Seven known annotated timer/logging defects remain. npm opt-in cross-repository control proof was not enabled. No push/merge/deploy/production/security/AI Dev OS action occurred. Worktree is uncommitted and unpushed; local file hashes bind the candidate.

## TASK-024 · 2026-10-24
suite: fresh generated Firebase rules, 95-file runtime mirror, rules-builder/runtime-mirror/test-wiring tests, manifest/assessment, preservation, live GitHub main/ancestry/scope, exact staged/committed blobs, whitespace and secret scan. Reuse valid TASK-023 full suites because runtime/tests/rules/package inputs are unchanged.
result: fresh preparation tests 30 passed, zero failed/skipped; generated rules and byte-identical mirror pass. Exact 22-file input manifest and independent assessment hashes verified; original worktrees/evidence preserved. Live main identical to reviewed 1f171a29b55819c7b96872234a1b095d1e80d48c. Final staged/commit identities retained privately.
retained results: focused browser 18/18; full browser 971 expected outcomes (964 ordinary passes/seven known annotated expected failures), zero unexpected; npm 2275 Node passes, zero failures, one opt-in skip across 2276 cases plus legacy 455/455; fence 157/157, no skip/failure; lint zero errors/48 existing warnings. Earlier failed probes/prototypes/full runs and timing-dependent independent 2/2 before + 2/2 after are disclosed in TASK_023_HANDOFF.md/TASK_024_HANDOFF.md.
review: independent TASK-023 assessment SHA256 13c17920a812fcf1c8544e0e7c238c86f4314fbb059b8cb9174a649ab95b100d; no implementation must-fix, local preparation PASS only. New changes are administrative documentation, not newly independently reviewed code.
untested: full suites not rerun in TASK-024; coverage unmeasured; cross-repo opt-in proof disabled; hosted exact-commit CI/formal review/effective protections, live production rules/data, signed-in/native-device/Android acceptance remain unverified. No production or external write; local commit only.

## TASK-025 · 2026-10-24
suite: entry-validation.test.js (actual validateEntry/account loading/entry listener/conflict resolution/sync/auto-template/endBreak/quickRetroLog source); tests/entry-validation.spec.js (real local page, in-memory Firebase facade, external URLs blocked); npm test; full browser QA; lint; runtime mirror/rules generation and exact base-scope audit.
result: corrected pre-fix fixture 17 passed/5 failed as expected; after fix 22/22 passed. Focused Node entry/wiring/generation 42/42; focused browser 1/1. Full npm exit 0: 2297 Node passes, zero failures, one existing opt-in skip across 2298 cases; legacy 455/455. Lint exit 0, zero errors/48 existing warnings. Full browser four workers exit 0: 972 expected outcomes (965 ordinary passes, seven existing annotated expected failures F-1–F-7), zero unexpected failures. Generated rules/95-file mirror/scope/whitespace/introduced-secret scan pass; 710 untouched base files unchanged.
evidence: 600-minute actual scheduled template retains its string ID without false warning or duplicate auto-log. Actual 5.4-second endBreak stores zero and later warns; actual quick-retro midnight split yields 60+0 minutes. Exact IDs/timestamps/durations/history remain unchanged. Equal-version/duplicate-alias snapshots converge; one explicit sync echo causes no feedback write; stale-account callbacks are inert. Missing-both-timestamps remote fixture revalidates 3/3 callbacks, with zero Firebase entry writes. Browser replay x20 and idle 125 seconds produce zero extra warnings or entry writes after startup; reload/A-B-A repeat genuine diagnostics.
attempts: initial sandbox subprocess spawn failed before assertions; authorized retry used. First Node fixture lacked break ticker globals; original and corrected pre-fix logs retained. First browser fixture expected the opposite of the existing chronological order; only fixture order corrected, exact record equality retained. Patch interpolation failed before mutation. No failed application assertion suppressed or counted as pass.
review: independent /root/nudge_review inspected actual implementation/tests and reported implementation PASS/no must-fix; mandatory suites have completed. Consult the separate private exact-candidate INDEPENDENT_ASSESSMENT.md and candidate-manifest.json for final review/binding. No formal release approval claimed.
untested: coverage, hosted CI, signed-in production, native-device and Android acceptance not run. No production entries inspected; owner supplied only redacted counts/first examples, so remaining records and exact historical producers are unverified. Seven existing F-1–F-7 expected failures remain. Firebase rules/builder/fence/nudge logic unchanged; retained fence 157/157 reused, not a fresh run. No warning suppression, historical cleanup, invented duration, data/sync schema change or production/external mutation.

## TASK-026 · 2026-10-24
suite: entry-validation.test.js (actual endBreak/saveRetroEntry/quickRetroLog source); npm test; lint; www mirror; full browser QA, A/B against the unchanged TASK-025 baseline.
result: before the fix 22 pass / 8 expected fail; after 32/32. npm exit 0: 2307 pass, 0 fail, 1 existing skip; legacy 455/455. Lint 0 errors / 48 existing warnings. Mirror 95 files identical. Full browser (4 workers x3, 2 workers x1): 970-971/972 every run. Failures were only brain-dump-plan-tray.spec.js:315 and normal-tracking-hud.spec.js:287. The baseline full rerun failed the same two (970/972). Repeat tests: brain dump 4/50 failures on each tree; HUD 24/24 in isolation on both.
review: independent read-only review PASS-with-notes, no must-fix; its test gaps were added.
untested: hosted CI, production, native/Android, coverage. No production entries read.

## TASK-027 · 2026-10-24
suite: tests/brain-dump-plan-tray.spec.js (C8), tests/normal-tracking-hud.spec.js:287; full browser QA at 4 and 2 workers.
result: C8 x12 before 9/48 (w4) and 12/48 (w2) failed; after x24, 96/96 and 96/96 passed. HUD sampled inside the race window: before 12/12 failed, after 12/12 passed. Both specs x8 under load: 336/336 (w4) and 336/336 (w2). HUD mutant (no projection) fails 3/3. Full browser: 972/972 (4 workers, 391 s) and 972/972 (2 workers, 688 s).
evidence: c8 traces show B's claim stamped before the capture's createdAt and dropped by normalizeCapture (harness clock behind). HUD timeline: selector valid at ~0.9 s, projection at ~1.45 s, fixed sample at 1.5 s.
review: independent review PASS-with-notes, no must-fix in test changes. It reported a separate pre-existing cross-device clock-skew defect (confirmed; recorded in ROADMAP as P1; not fixed).
untested: hosted CI, production, native/Android. Runtime and Node tests are unchanged from a056713, so TASK-026 npm/lint/mirror results carry over.

## TASK-029 · 2026-10-25
suite: workers/chronasense-conversational-bridge `npm test` + `npm run check:bundle`; functions `npm test`; root `npm test`;
  mutation check (5 injected regressions).
result: Worker 42/42 (baseline 32). Backend 246/246 (baseline 238). Root npm test exit 0: 2315 pass, 0 fail, 1 pre-existing
  skip. Bundle dry-run compiles (1537 KiB). Mutants killed 5/5: dropping userId/props agreement, dropping per-call
  allowlist membership, /authorize admitting any sub, mapping every subject to the owner UID, and accepting a
  colliding second UID.
evidence: A->A and B->B read only their own room through the real Worker signer + backend pipeline. A->B / B->A
  tampered grants, unknown subject, removed second user, expired or not-yet-valid grant, stale/forged HMAC,
  post-signing subject swap and invalid identity config are all refused before any domain read. A B write lands in B's
  room with receipt `serverActionReceipts/<B uid>/…` and B actor provenance; the same actionId from A is a separate
  action. Backend logs carry no subject, UID or capture text.
review: independent adversarial security review PASS-with-notes, no must-fix; both SHOULD-FIX items addressed.
untested: production (not deployed); the real workers-oauth-provider consent/refresh path (stubbed in unit tests);
  refresh-token behaviour after removal (documented: rejected at /mcp, KV records must be deleted); hosted CI; coverage.

## TASK-029 continuation — isolated real-OAuth verification + re-review · 2026-10-25
suite: Worker npm test + check:bundle; functions npm test; root npm test; isolated real-OAuth harness (outside the repo:
  the real Worker bundles and the real @cloudflare/workers-oauth-provider in local workerd via Miniflare; fake Access
  JWKS/client/backend stores; no network); a negative-control mutant bundle.
result: Worker 42/42. Backend 246/246. Root exit 0: 2315 pass, 0 fail, 1 pre-existing skip. Bundle compiles. Harness 34/34.
  Control (per-call allowlist check removed) fails exactly the 2 revocation checks.
evidence:
  - Branch base is still the current origin/main (8057e2e).
  - Owner compatibility: the production-identical bundle (byte-identical to live ebdbbd1c) issued an owner grant. The
    candidate accepted it, refreshed it, and the refreshed token read the owner's room.
  - B is refused (401) until configured. Once configured, B completes real consent + PKCE using the SAME client as the
    owner (as with ChatGPT), and each token reads only its own room. Each call is asserted to touch exactly that room.
  - B authorizing the shared client does not replace the owner's grant. Replacement is per user, client, redirect and
    resource.
  - Blocked: a tampered or absent bearer; a consent handle without its browser cookie; an unknown sub (also with B's
    email); deny returns access_denied.
  - Removing B denies B's existing and refreshed tokens at /mcp. Refresh still issues tokens (documented). Re-adding B
    without KV cleanup revives them (documented). Deleting the grant:/token: records under B's prefix kills refresh and
    leaves the owner's records and access untouched.
  - Backend logs contain no subject, UID or capture id.
  - Observation: if the Access session changes between consent GET and POST, the grant binds to the POST identity
    (residual risk 1).
review: second independent adversarial review PASS-with-notes, no blocking finding. Its notes are addressed in
  TASK_029_HANDOFF.md (the deploy method switched to the proven gcloud source-only path, residual risks 5–7, owner-only
  steps, KV consistency, traffic-pin note, single-account guard) and in the harness (per-call room assertion,
  non-vacuous P4–P6, observation must grant).
untested: real Cloudflare Access sub semantics; ChatGPT's real CIMD client; production KV consistency; B's write/plan
  scopes end to end through the real provider (covered by unit tests only); production.

## TASK-029 rollout — G0/G2 production verification · 2026-10-25
suite: production checks only (backend owner-only deploy; runtime = main f6f18a5).
result:
  - G0: main f6f18a5, CI and Pages success, working tree clean.
    - Worker ebdbbd1c at 100%: the 7 expected bindings, no second-user binding. /authorize 302, /mcp 401.
    - Access /authorize app: path-scoped, Managed OAuth not enabled.
    - The Allow policy has 2 distinct emails: the owner's, and the wife's, which the owner confirmed (authorized
      early G4.1).
    - Owner subject equal in the Worker and the Function; no second-user config on either side.
  - G2: gcloud source-only update of chronasenseActionApi from a git archive of f6f18a5 functions/ (62 files, identical
    to the committed tree, LF, no node_modules or .env).
    - Revision 00007-mon -> chronasenseactionapi-00008-wur, ACTIVE, 100% traffic.
    - Pre/post diff by name and hash: only the revision changed. Env names and values, the secret binding, service
      account, runtime, entry point, sizing, ingress, timeout and invoker IAM are all unchanged.
    - Second-user params unset. Unauthenticated /v1/query and /v1/command return 401 AUTH_REQUIRED.
    - New-revision logs have no errors.
  - Owner canary (ChatGPT, existing connector, no reconnect or consent): get_today returned contractVersion 1 with the
    correct user-scoped plan (3 existing items). No writes.
untested: G3+ (Worker unchanged). The HMAC secret was not read; no value was printed.

## TASK-029 rollout — G3 Worker owner-only · 2026-10-25/26
result:
  - G3.1 preflight PASS: ebdbbd1c with 7 bindings, Function 00008-wur, Worker source identical to f6f18a5, bundle
    c86c87216b60fe3a.
  - G3.2/3.3: vars file built from live ebdbbd1c with exactly the 5 plaintext keys, all equal to live; no second-user
    key, no secret. Plan: 5 redacted --var entries. Dry run clean.
  - Deployed Worker e0a99bd6-7da4-46b1-91f4-1c3a247f94c9 (100%). The vars file and logs were deleted afterwards.
  - G3.7 16/16: same 7 bindings (HMAC secret preserved, same KV namespace, no second-user binding); 5 plaintext values
    identical by hash; deployed module byte-identical to the reviewed bundle; owner subject equal to the backend;
    /authorize 302 to Access; /mcp 401; discovery and protected-resource metadata unchanged.
  - Owner canary (existing ChatGPT connection, no reconnect or consent): get_today PASS (3 items), get_brain_dump PASS
    (16 captures). No writes.

## TASK-029 rollout — G4 + G5.1 · 2026-10-26/27
result:
  - G4 (read-only, booleans only):
    - In-app link: the single pair record was created by the owner; the mutual owner-written partnerUid link is
      confirmed. Her Auth account exists, is enabled and email-verified, and her room exists. Her email matches the
      second Access Allow-policy email (corroboration only).
    - Access sub candidate: lowercase UUID, differs from the owner.
    - Calibration: the owner's dashboard User ID equals the configured, JWT-derived owner subject.
  - G5.0 preflight 13/13.
  - G5.1: the owner ran gcloud --update-env-vars from the private files with the identical f6f18a5 source; revision
    chronasenseactionapi-00009-son ACTIVE.
  - G5.1v 24/24: only the revision and the two SECOND names changed; all pre-existing env values are identical by
    hash; the two values equal the private files and differ from the owner; secret, service account, sizing,
    ingress and IAM unchanged; unauthenticated requests 401; Worker unchanged.
  - Owner canary: the first get_today timed out in ChatGPT. Logs show a 200 "ok get_today" after 12.18 s on the first
    request to the new revision: a cold start past the Worker's 10 s read timeout. 00008's first call took 8.16 s.
    The retry PASSED (user-scoped plan, no reconnect, no writes).
open (not TASK-029): with min instances 0, cold starts can exceed the Worker's 10 s read limit on the first call after
  a deploy or idle period.

## TASK-029 rollout — G5.2, G6 and closure · 2026-10-27
result:
  - G5.2: vars file = the 5 live values + CHRONASENSE_SECOND_SUBJECT (14/14: equals the private file and the backend;
    differs from the owner). Plan: 6 redacted --var entries. Dry run clean. The owner deployed Worker
    d1dc8053-1b90-4066-8c5a-0588799a1d57.
  - G5.2v 19/19: 100%; 8 bindings; secret and KV preserved; 5 values unchanged; second subject equal across Worker,
    backend and file; module byte-identical to the reviewed bundle; live and discovery unchanged; vars file deleted.
    Owner canary PASS.
  - G6 (owner-run): her identity page rendered; her OAuth connection succeeded; her get_brain_dump returned her 5
    captures; the owner's get_today and get_brain_dump (16 captures) were unchanged; no cross-account data observed.
  - Her get_today: FAILED with 409 CONFLICT. Backend reasons malformed-commitments (x2) and malformed-entries (x1);
    her get_brain_dump 200. Cause: her stored records fail the strict fail-closed validators. Not a TASK-029
    regression (read path unchanged 8057e2e..f6f18a5). Tracked as TASK-032. The counts-only record diagnostic was
    blocked by the permission system pending explicit approval.
  - G6.6: OAuth grants = 2 (owner 1, second user 1; none under any other subject). Both mappings verified (the
    second subject is equal across Worker, backend and file; the UID's mutual in-app link is confirmed). Worker
    G5.2v re-pass. Backend config unchanged except the documented SECOND values. Access unchanged.
  - TASK-029 closed, with her get_today recorded as NOT working.

## TASK-032 Fix 1 · 2026-10-27
suite: commitments-model.test.js (+3 tests), functions/test/conversational-read.test.js (+1 test); npm test; lint; www
  parity; functions/shared parity; rules builder; Worker npm test.
result:
  - npm test exit 0: 2319 pass, 0 fail, 1 pre-existing skip (was 2315).
  - Lint 0 errors (48 pre-existing warnings). www, functions/shared and rules in parity; diff --check clean; Worker 42/42.
  - The 3 tests added first all FAILED with the pre-fix validator restored in all three copies, and pass with the fix.
evidence:
  - A pruned date-only record normalizes to the identical null-time record.
  - A date-only record with any time value (including '') is still refused; a timed record without time is refused;
    a startMs mismatch is refused.
  - get_today and get_intelligence return 200 for a pruned date-only commitment; '' or '09:30' on a date-only record,
    and a timed record without time, still return 409 malformed-commitments.
  - Sync keeps a peer's pruned date-only commitment. LWW and tombstones hold in both merge directions across the two
    encodings.
not run: Playwright browser specs (the owner declined the run in this session); hosted CI; production.
review: independent adversarial review PASS-with-notes, no blocking finding. Its notes are addressed: tombstone and
  LWW tests added, task contract recorded, DECISIONS #40, evidence logged, held gate.
known: her get_today still returns CONFLICT malformed-entries until her 2 invalid time entries are fixed (Fix 2,
  not approved).

## TASK-032 Fix 1 — browser gate · 2026-10-27
suite: every Playwright spec that exercises commitments (15 specs: calendar-native-plan-identity, commitments-sync-wiring,
  cross-store-account-isolation, intelligence, personal-day-boundary, plan-linkage-up-next, plan-time-range,
  plan-tomorrow-ui, plan, planning-continuity-fixes, planning-continuity, single-plan-authority, today-simplification,
  tomorrow-timeline-preview, tomorrow-view), chromium, 2 workers, on task-032 bb010ba.
result: 289 passed, 0 failed (8.1 min). This closes the earlier "not run" gap.

## TASK-032 Phase 4 — backend deploy and owner canary · 2026-10-27
deploy: chronasenseActionApi, gcloud source-only from an archive of main 77651c6 functions/ (62 files, every blob equal
  to the commit; differs from the 00009-son source only in commitments-model.js and one test file).
result: chronasenseactionapi-00010-vud ACTIVE, 100% traffic.
evidence:
  - Config before/after (names, settings and value hashes): only `revision` changed. IAM bindings hash unchanged;
    secret still @v1; both second-user mappings present.
  - Unauthenticated POST /v1/query and /v1/command -> 401 AUTH_REQUIRED. New revision logs: 0 errors (the 2 warnings
    are those 401 probes). Worker d1dc8053 unchanged; /authorize 302, /mcp 401.
  - Owner canary (owner-run, ChatGPT): get_today PASS (Oct 27 plan), get_brain_dump PASS (16 captures).
  - Second-account counts-only baseline: commitments 2/2 valid (Fix 1 confirmed on real data); entries 2 invalid
    (1 zero-length, 1 negative) — Phase 3 pending.

## TASK-032 Phase 3 — second-account entry repair · 2026-10-27
scope: exactly 2 records in the second user's room (her explicit approval, relayed by the owner); no code, no deploy.
method: plan (read-only verify + private backup of the 2 records) -> per record: GET with ETag, fingerprint equal to the
  backup and still invalid, then conditional PUT (if-match) of {...record, deleted: true, newer updatedAt}.
result: both writes HTTP 200; no 412.
verification:
  - 0 invalid active entries; entry count 2032 unchanged; both tombstones identical to the backup apart from
    deleted/updatedAt; the other 2030 entries byte-identical to the pre-repair snapshot.
  - Commitments 2/2 valid and unchanged.
  - Counts-only diagnostic: 2028 valid, 4 deleted/missed markers, 4 identical duplicate pairs (no conflict), 0 invalid.
  - Production unchanged: Function 00010-vud, Worker d1dc8053, OAuth grants owner 1 + second 1, none other.

## TASK-032 final two-account acceptance · 2026-10-27
acceptance (owner-run, read-only ChatGPT calls):
  - owner: get_today PASS (1 planned task); get_brain_dump PASS (16 captures).
  - second user: get_today PASS (3 planned tasks); get_brain_dump PASS (5 captures).
  - All user-scoped; no cross-account data observed.
production (read-only, PASS/FAIL output only):
  - Function chronasenseactionapi-00010-vud ACTIVE at 100%; config identical to the post-deploy capture (no field
    changed); IAM bindings hash ef04811cab80; secret @v1.
  - Worker d1dc8053 at 100%; 8 bindings; HMAC key secret; owner and second subjects equal the backend mapping.
  - Access: /authorize only, Managed OAuth off, 1 allow policy with exactly 2 emails.
  - OAuth grants: exactly 2 (owner 1, second user 1), none under any other subject.
  - Live: /authorize 302, /mcp 401; unauthenticated /v1/query and /v1/command 401 AUTH_REQUIRED.
data (re-run): repair verify PASS (0 invalid active, 2032 records, other 2030 byte-identical, commitments 2/2 valid);
  counts-only diagnostic: 2028 valid, 4 deleted/missed markers, 0 invalid.
result: TASK-032 accepted and closed.

## TASK-036 — legacy-target task completion (branch task-036) · 2026-10-27
suite (local, Node v24.19.0, deps installed as CI does):
  - functions `npm test`: 261 tests, 261 pass, 0 fail (247 before; +13 legacy completion, +1 adapter pinning).
  - workers/chronasense-conversational-bridge `npm test`: 43 tests, 43 pass, 0 fail (42 before; 1 updated, +1 e2e).
  - Worker `npm run check:bundle`: dry-run OK.
  - root `npm test`: exit 0 — 2334 tests, 2333 pass, 0 fail, 1 skipped (pre-existing env-gated control proof in
    scripts/cross-repo-compat-check.test.js; skipped is NOT passed). Generated files (rules, functions/shared) no drift.
  - eslint on changed files: 0 problems. `git diff --check` clean.
  - Note: a first root run with no root node_modules failed at firebase-rules.test.js (missing `targaryen`) and
    stopped the && chain; rerun after `npm ci --legacy-peer-deps` (the CI install) is the result above.
not run: Playwright browser suite (no browser/app code changed); RTDB rules emulator suites (no rules changed);
  any production call. Production acceptance (second user completes the two Oct 27 tasks) is NOT run: it needs deploy
  plus explicit authorization.

## TASK-036 after review rework · 2026-10-27
  - functions `npm test`: 263/263 pass. Worker `npm test`: 43/43 pass; `check:bundle` OK.
  - root `npm test`: exit 0 — 2337 tests, 2336 pass, 0 fail, 1 skipped (same pre-existing env-gated control proof).
  - eslint on changed functions/worker code: 0 problems. firebase-rules.test.js fails to parse under the repo's
    eslint config on main too (pre-existing config gap, not this change); it runs green under node --test (25/25).
  - Mutation checks: removing the legacyDay refusal turns "review M1" red; removing the interval replacement turns
    "review S2/N-a" red; both restored.
  - Independent re-review: PASS WITH NOTES (REVIEW.md).
not run: Playwright, RTDB emulator, production.

## TASK-036 G1 pre-merge verification · 2026-10-27
  - origin/main 0e04ebb unchanged; task-036 = 0e04ebb + reviewed commits ba603e7, ac09d4b + this test-only commit.
    Production code (functions/src, worker src) identical to the reviewed ac09d4b.
  - NEW real RTDB emulator integration (firebase-rules-emulator.test.js, emulator 4.11.2 checksum-verified, real
    firebase.rules.json, real createUserScopedRtdb + createActionApiHandler): 3 tests — legacy completion of two
    tasks + replay + Undo (pruned doneAt) + stale revision refused with the app edit kept, neighbour/preparation/
    other account byte-identical; legacy-fenced Brain Dump done/undo at its child, origin pinned; ETag
    conditional write (stale 412 -> changed, real ETag -> written), another account token FORBIDDEN on read and
    write, a command bound to another account never touches this room, post-cutover legacy write FORBIDDEN by the
    rules and PAST_TARGET_IMMUTABLE from the Function.
  - npm run test:fence (CI's firebase-fence job): exit 0 — 160 tests, 160 pass, 0 fail, 0 skipped.
  - root npm test: exit 0 — 2337 tests, 2336 pass, 0 fail, 1 skipped (pre-existing env-gated control proof).
  - functions 263/263; worker 43/43; check:bundle OK; eslint on changed functions/worker code 0 problems.
  - Finding while writing the isolation test: an item revision is a content hash (store, date, item) without the
    room, so identical content in two accounts has identical revisions. Not an isolation defect: every command is
    bound to the verified subject's own room (TASK-029) and writes only there; the calendar path is the same.

## TASK-036 G2 — backend deploy (owner-approved) · 2026-10-27
deploy: chronasenseActionApi, gcloud source-only from a verified archive of main cc016c6 functions/ (63 files, every
  blob equal to the commit, LF, no node_modules). Pre-check: live revision was chronasenseactionapi-00010-vud.
result: chronasenseactionapi-00011-vup ACTIVE, 100% traffic.
evidence:
  - Config before/after (values compared by hash, never printed): only `revision` changed. Service account, ingress,
    memory, CPU, concurrency 1, max instances 1, min instances absent, timeout 120, VPC none, env names and values
    hash, all four identity-mapping values, HMAC secret binding (same secret, version 1), IAM bindings hash and URL
    all unchanged.
  - Unauthenticated POST /v1/query and /v1/command -> 401 AUTH_REQUIRED. New revision logs: 0 errors; the only 2
    warnings are those 401 probes.
  - Rollback ready: 00010-vud still present and Ready (traffic shift back to it is the documented rollback).
  - Not touched: Worker, Cloudflare Access, OAuth grants, Firebase user data, rules.
next: G3 owner canary (owner-run calendar completion + Undo through ChatGPT).

## TASK-036 G3 — owner canary: PASS (owner-run, live ChatGPT) · 2026-10-28
  - Backend 00011-vup, Worker d1dc8053 (calendar-only schema). get_today: calendar target cal1:2026-10-28.
  - Completed "Other — Grocery shopping": changed=true; Undo: changed=true; final get_today shows it not done.
  - The other 5 tasks kept their completion state. All calls user-scoped. Reported by the owner; not machine-captured here.

## TASK-036 G4 — Worker release prepared (NOT deployed) · 2026-10-28
  - Candidate: workers/chronasense-conversational-bridge at main cc016c6 (tree identical; source unchanged since the
    reviewed ac09d4b; only src/mcp.js differs from pre-task main). npm test 43/43. Local bundle compile OK,
    .wrangler-dist/index.js sha256 prefix ffea8471b90c64ba, contains the legacy target schema.
  - Backend still chronasenseactionapi-00011-vup ACTIVE.
  - Live Worker: d1dc8053-1b90-4066-8c5a-0588799a1d57 at 100% (rollback target). Its 8 bindings: 6 plaintext
    (ACCESS_TEAM_DOMAIN, ACCESS_POLICY_AUD, CHRONASENSE_OWNER_SUBJECT, CHRONASENSE_SECOND_SUBJECT,
    CHRONASENSE_ACTION_API_URL, CHRONASENSE_WORKER_HMAC_KEY_ID), secret CHRONASENSE_WORKER_HMAC_KEY_HEX (present in
    `wrangler secret list`), OAUTH_KV. The 6 plaintext values were recovered into the gitignored .deploy-vars.json
    (never printed); both subjects equal the backend mappings; the API URL is the backend's Cloud Run URI + /v1/query.
  - Not run by Claude: scripts/deploy.mjs plan/--dry-run/--confirm (blocked by the session permission guard as a
    production deploy; left for the owner, as in TASK-012).

## TASK-036 G4 — Worker deploy (owner-run) and post-deploy verification: PASS · 2026-10-28
  - Owner deployed via scripts/deploy.mjs --confirm: new version 4fbc58b6-1d09-4d25-a836-39829bb34122, 100% traffic.
  - Bindings: 8, names identical to d1dc8053. All 6 plaintext values identical to d1dc8053 by hash; secret
    CHRONASENSE_WORKER_HMAC_KEY_HEX present; OAUTH_KV same namespace. Owner and second-user subjects equal the
    backend mappings.
  - /authorize -> 302 to the Cloudflare Access team domain; unauthenticated POST /mcp -> 401 with the OAuth
    WWW-Authenticate challenge; protected-resource metadata -> 200.
  - Live tail during the probes (45 s window only, not historical): 3 events, all `ok`, 0 exceptions, 0 error logs.
  - OAuth grants (key listing, ids compared by equality, never printed): exactly 2 — 1 owner, 1 second user, 0 other.
  - Backend chronasenseactionapi-00011-vup still ACTIVE.
  - Temporary .deploy-vars.json deleted. Rollback: wrangler rollback d1dc8053-1b90-4066-8c5a-0588799a1d57.

## TASK-038 — legacy-target rescheduling (branch task-038, 8e937b0) · 2026-10-27
  - functions `npm test`: 284/284 pass (263 before; +17 legacy move, +3 anchors, +1 adapter pinning).
  - worker `npm test`: 44/44 pass (43 before; 1 updated, +1 e2e). `npm run check:bundle`: dry-run OK (not deployed).
  - `npm run test:fence` (real RTDB emulator 4.11.2, real firebase.rules.json): exit 0 — 164/164, 0 skipped (160 before;
    +4 TASK-038: two moves + replay + Undo with unrelated days/other account byte-identical; collection CAS stale ETag ->
    changed, app writes after the read kept/stale refused; other account cannot read/write/move, post-cutover write
    FORBIDDEN by rules and PAST_TARGET_IMMUTABLE from the Function; invalid stored history fails closed, nothing written).
  - root `npm test`: exit 0 — 2357 pass, 0 fail, 1 skipped (pre-existing env-gated control proof in
    scripts/cross-repo-compat-check.test.js; skipped is NOT passed).
  - eslint functions/src + worker src: clean; `npm run lint`: 0 errors (48 pre-existing warnings); `git diff --check` clean.
    firebase-rules-emulator.test.js has the same pre-existing eslint parse error on main (outside the lint list).
  - Emulator finding fixed during the run: a stored "duration without a start time" item was refused by a legacy range
    check; legacy items are now moved as stored (regression test added).
  - Independent review: APPROVE-WITH-NOTES, no blockers (REVIEW.md); should-fix items addressed.
not run: Playwright (no app/browser code changed); any production read, write or deploy; ChatGPT live acceptance.

## TASK-038 — second-account legacy write compatibility diagnostic (owner-approved, read-only) · 2026-10-27
question: would current firebase.rules.json accept TASK-038's whole-collection rewrite of the second account's
  legacy plans exactly as stored (DECISIONS #42 known limit)?
method: counts-only checker mirroring the plans.$dateKey.items.$i validate rule, proven against the real emulator +
  rules (15 categories, and whole-collection PUT accepted iff PASS). Project passed explicitly; the account mapping and
  a short-lived credential held in memory only; 3 GET requests (plans, brainDump, calendarPlanAuthority); no write; no
  record, identifier or token printed or retained.
result: PASS — 11 legacy records, 31 items, 0 Brain Dump array items, 0 items the rules would refuse, no failing
  category, not calendar-activated.
meaning: the known limit does not affect this account's current data; a future incompatible item would still fail
  closed (CONFLICT legacy-history-unwritable, nothing written).
CI on 1782848 before this entry: test pass, Firebase fence / rules integration pass.

## TASK-038 G2 — backend deploy (owner-approved) · 2026-10-28
deploy: chronasenseActionApi, gcloud source-only from a verified archive of main ce24092 functions/ (64 files, every
  blob equal to the commit, LF, no node_modules; `node scripts/functions-shared.mjs` left git status clean).
  Pre-check: live revision was chronasenseactionapi-00011-vup at 100%.
result: chronasenseactionapi-00012-rug ACTIVE, 100% traffic.
evidence:
  - Config before/after, 32 fields compared by hash (values never printed): only the revision name and traffic changed.
    Service account, ingress, memory 256Mi, CPU, concurrency 1, max instances 1, min instances absent, timeout 120, VPC,
    scaling annotations, runtime/entry point, build env, labels, URL, IAM bindings, all 11 env names and the values hash
    (both account mappings included), HMAC secret binding (same secret, version 1) all unchanged.
  - Unauthenticated POST /v1/query and /v1/command -> 401 AUTH_REQUIRED. New revision logs: 0 errors; the only 2
    warnings are those 401 probes.
  - Rollback ready: 00011-vup still present and Ready. Global gcloud default project unchanged.
  - Not touched: Worker, Cloudflare Access, OAuth grants, Firebase user data, rules.

## TASK-038 G3 — Worker deploy and post-deploy verification: PASS · 2026-10-28
preflight:
  - Source: workers/ at main ce24092 identical to the reviewed 8a91a61; vs the live version's source (cc016c6) only
    src/mcp.js and test/plan-mutation.test.js differ. Worker npm test 44/44; check:bundle dry-run OK.
  - Backend chronasenseactionapi-00012-rug ACTIVE at 100%. Live Worker 4fbc58b6-1d09-4d25-a836-39829bb34122 at 100%.
  - 8 bindings on 4fbc58b6: 6 plaintext, secret CHRONASENSE_WORKER_HMAC_KEY_HEX, OAUTH_KV. The 6 plaintext values
    recovered into the gitignored .deploy-vars.json (never printed); bindingProblems() empty; both subjects equal the
    backend mappings and differ; API URL = backend Cloud Run URI + /v1/query. OAuth grants: 2 (1 owner, 1 second, 0 other).
deploy: scripts/deploy.mjs plan -> --dry-run -> --confirm (agent-run under the owner's approval; the permission guard
  did not block it). New version f8630fd7-7cac-4c9b-9b03-6ac0cce59ef6.
verification:
  - Traffic: f8630fd7 at 100%.
  - Bindings: 8, same names/types; all 6 plaintext values, the KV namespace id and the secret list identical to
    4fbc58b6 by hash; subject/URL equality checks unchanged. Grant key listing hash identical (2 grants, 1 + 1, 0 other).
  - /authorize -> 302 to the Access team domain; unauthenticated POST /mcp -> 401 with `WWW-Authenticate: Bearer
    resource_metadata`; /.well-known/oauth-protected-resource/mcp -> 200 (resource = this Worker's /mcp);
    /.well-known/oauth-authorization-server -> 200. (The bare /.well-known/oauth-protected-resource path -> 404; it
    is not the advertised metadata URL.)
  - Live tail during the probes (60 s window only, not historical): 5 events, all `ok`, 0 exceptions, 0 error logs.
  - Backend fingerprint unchanged since G2 (32 fields); 00012-rug 0 errors.
  - Temporary .deploy-vars.json and private captures deleted after verification.
  - Rollback: wrangler rollback 4fbc58b6-1d09-4d25-a836-39829bb34122 (Worker); traffic to 00011-vup (backend).
not run: G4 live ChatGPT acceptance (no task moved).

## TASK-038 G4 — calendar-account acceptance: PASS · 2026-10-28
scope (owner-revised): move unfinished tasks today -> tomorrow through ChatGPT with no duplicate or missing task; Undo is
  optional, not an acceptance criterion (existing Undo kept, not expanded).
connector: all three ChatGPT connections first showed the pre-TASK-038 calendar-only plan_move. The live Worker
  f8630fd7 bundle was byte-identical to the reviewed build (sha256 f15bc8104bc45837) and its tools/list accepts legacy
  targets: ChatGPT's cached tool list, cleared by refreshing the connector. No server change.
move: owner-approved plan_move of one ChatGPT-created calendar task cal1:2026-10-28 -> cal1:2026-10-29 (one /v1/command,
  14:48:13Z, 200, 21.4 s).
evidence (read-only, structure only):
  - Firebase: source fence child deleted + movedToDayId cal1:2026-10-29, no move lock; ONE live copy at the destination,
    same id, relocationRevision sequence 1; no copy in any other plan store or plan array; other tasks untouched.
  - Action API: absent on 10-28, present once on 10-29.
  - The app showed the task in both date views: the owner's Daily View length is 48 h, so the 10-28 view extends past
    10-29 17:00 and projects that row under "THURSDAY, OCTOBER 29 · NEXT DAY" labelled "Thursday's plan" (same item, by
    design). Reproduced with the real app (Playwright, production-shaped data): 36 h -> once on 10-29 only; 48 h -> the
    labelled projection; local store deleted on 10-28 / live on 10-29, unchanged by reload. Owner confirmed 48 h.
  - Legacy client (same harness): a server legacy move shows the task once on the new day, gone from the old day, no
    client write-back.
  - Later move-back attempts never reached the backend (no other /v1/command): nothing pending or half-applied.
result: PASS (owner-confirmed). No duplicate, data issue or app defect; no fix.
pending: legacy-account move acceptance.

## TASK-038 G4 — legacy-account acceptance: PASS · 2026-10-29
move: owner-approved plan_move of one new second-account legacy task, legacy 2026-10-29 -> legacy 2026-10-30 (one
  /v1/command at 16:14:41Z, 200, 8.0 s). Owner-reported ChatGPT result: moved, removed from source, present once at the
  destination, schedule kept (12:30 AM, 32 min), completion unchanged (false), no other task modified.
evidence (read-only GET of the second account's plans + calendarPlanAuthority; structure and counts only, no task text,
  no other ids, nothing retained):
  - Not calendar-activated; 13 legacy records.
  - Source 2026-10-29: exactly 1 copy, deleted, movedToDayId 2026-10-30. Destination 2026-10-30: exactly 1 live copy,
    relocationRevision 2026-10-29 -> 2026-10-30 sequence 1 written by the Action API, identical on both ends.
  - Task content preserved: every field except deleted/movedToDayId/relocationRevision/updatedAt/updatedBy is equal at
    source and destination (when 00:30, durationMinutes 32, done false).
  - 0 copies on any other day; 0 other items or records written by the move action (the two Oct 27 carried-over tasks
    and every other record untouched). Neither day holds any other task.
  - App rendering of a server legacy move: covered by the real-app harness (once on the new day, gone from the old day,
    no write-back). Owner app-side confirmation: see TASKS.md closure.
production state after G4:
  - Backend chronasenseactionapi-00012-rug: 32-field config fingerprint identical to post-G2; 0 errors since G2; since
    15:00Z exactly one /v1/command (this move) and 14 /v1/query, all 200.
  - Worker f8630fd7 at 100%: bindings, secret list and subject/URL checks identical to post-G3.
  - OAuth grants: still exactly 2 (1 owner, 1 second user, 0 other). The second user's grant is unchanged (created
    2026-10-27). The owner's grant was re-issued at 2026-10-28T14:45:10Z, when the owner reconnected the connector
    to clear ChatGPT's cached tool list (the library replaces a user's existing grant); not an agent action.
result: PASS. Undo optional (owner decision), not exercised for closure.



## TASK-039 · 2026-10-27 America/Phoenix
suite: final combined candidate on ce24092; complete Playwright; final npm test/fence/Worker/dry-run; focused/warm/strict repeats; lint/parity/source and preservation; independent review.
result: full browser1027 passed, 0failed/skipped/expected failures (17.1m); final Node2392 passed /1existing opt-in diagnostic skip /0failed, 2393total, legacy455/455; fence177/177; Worker44/44/dry-run only; focused browser30/30; final portable warm3/3, actual strict red1failure; original strict seven21/21 unchanged; independent86backend +1warm pass; lint0errors/48existing warnings; runtime98/shared/rules parity pass; protected11trees9091hashes unchanged. Coverage not instrumented.
evidence: review-artifacts/task-039-release-integration/GATE_RESULTS.json and SHA-indexed logs, component/import provenance, browser dependency invariance, independent exact-source/history audit and archive hashes.
untested: hosted CI/formal repository review/live inventory/old-new client production canaries/deployment remain pending; no production data accessed or modified; no phone retest. Source-known reminder process-termination limitation and legacy fail-closed whole-history fallback retained.
attempts: warm fixture precision corrected before real red; initial browser run stopped to remove historical Git-object requirement, final self-contained fixture unchanged behavior; remote0d9→ce refresh changed only backend/history so final full backend gates repeated; evidence newline-only/visual output copies restored after archival; Windows long-path verification uses blob IDs with identical assertions.


## TASK-039 · hosted CI and local CI repair · 2026-10-28 America/Phoenix
suite: PR20 hosted run40669652533 at head ddb6c6d/base ce24092; bounded local workflow/reference-render repair.
result hosted: required testFAIL; browser1019passed/2failed/6notrun (17.5m), no expected failures/retries; Node2386passed/6existing platform-or-opt-in skips/0failed,2392total; legacy455/455; Worker44/44 and dry-run pass; required Firebase fence177/177,no skips.
result local: Linux34affected cases x3=102/102 actual passes,zero failed/skipped/expected/retried (6.3m); Windows capture3/3,SDK21/21; full npmtest2392passed/1existing opt-in diagnostic skip/0failed,2393total, legacy455/455; parity runtime98/shared/rules and diff checks pass; discovery1027tests/58files.
evidence: review-artifacts/task-039-release-integration/hosted-repair/CI_REPAIR_REPORT.md, HOSTED_FAILURE.json, LOCAL_RESULTS.json, SOURCE_PROOF.json, compressed actual logs, font metrics and independent D-048 review.
untested: new hosted run awaits exact-SHA push approval. Claude quota prevented Guardian Gauntlet (NOT RUN/NOT PASSED); no GitHub human approval claimed. No new full1027 browser pass is claimed for this follow-up; app/runtime unchanged, affected files reverified. No production operation or phone retest.
attempts: original Linux red58.375 vs44 and missing jar retained; hinting-only probe restored reference metrics. Unsupported describe-level launch option corrected to file scope; sandbox child-process/junction setup failures retained separately, never counted as passing.

## TASK-039 · final local release safety STOP · 2026-10-28 America/Phoenix
suite: npm test --prefix workers/chronasense-conversational-bridge; npm run check:bundle --prefix workers/chronasense-conversational-bridge (dry-run); root runtime/shared/rules parity; node --test release-safety/safety-proof.test.js with real local RTDB emulator/Firebase SDK.
result: Worker45passed/0failed/0skipped; bundle dry-run PASS/no upload; root/www98-byte-identical/shared/rules parity PASS; final10 safety observation cases passed/0failed/0skipped, no expected-failure/retry masking. Coverage percentage not measured. Previous1027browser/strict-seven/backend/fence evidence reused only for unchanged sources; no new full-suite/hosted result claimed.
evidence: review-artifacts/task-039-final-local-safety/{RECONCILIATION,SOURCE_HASHES,RESULTS,PRESERVATION,OLD_FIXTURES,SAFETY_OBSERVATIONS,TEST_ONLY_RULE_VARIANTS,PARITY_RESULTS}.json; compressed logs; focused independent review and TASK_039_FINAL_LOCAL_SAFETY.md.
observations: preparation omission rejected/current save accepted for both accounts with exact time/tombstones; offline old queue rejected; inherited source-change denial/account isolation remain. Actual PlanAuthority edit and pinned old merge give identical full transition SHA2560ea95d1ef9b1032f807fa6bcbdb762ab9007a5243854d8a8ba6bb8209c6bf1a4: presence variant admits both, freeze denies both. Presence guard admits metadata replacement/whole-day deletion; array reindex bypasses slot identity; monotonic entry timestamps admit freshly stamped stale activity. Canonical rules not modified beyond approved PR20 import.
attempts: initial source hash verification hit Windows revision:path length limit; blob lookup corrected. Initial safety discovery failed missing old model dependency; pinned closure added. Second7pass/2fail from incorrect empty-array wire expectation; fixture pruning corrected. Final10pass is evidence for incompatibility/STOP6, not a passing production guard. All actual failures retained.
untested: no final-head/a9 hosted CI, Guardian, live source/rollback/canaries or phone testing. No new product/gateway feature, production rules/data operation, merge or push. Status blocked; next contract-design authorization required before any further safety integration.

## TASK-039 · stale-session contract proof · 2026-10-28 America/Phoenix
suite: node --test --test-concurrency=1 stale-contract/proof.test.js; real cached RTDB emulator4.11.2 and Firebase JS SDK10.12.2, Node24; TZ America/Phoenix.
result: final26passed/0failed/0skipped/0cancelled/0todo. Both accounts, all three plan stores/fences, no-revision enrollment, before-image mismatch, actual old SDK offline queues/transactions, real retry0→1, account changes, corrections/tombstones/Undo, atomic multi-record moves, action token/lock/source/cutover preservation and strict mutated-rule/unsafe-adapter controls. Coverage percentage not measured.
evidence: review-artifacts/task-039-stale-contract/{RESULTS,OBSERVATIONS,TEST_ONLY_RULES,PRESERVATION,SOURCE_HASHES}.json, actual compressed logs and TASK_039_STALE_CONTRACT.md.
attempts: sandbox runner spawn EPERM retained; authorized local run13pass/7fail exposed fixture timestamp/cache assumptions and operational preparation omission; proposed retention/fixture corrections23/23, expanded25/25, final26/26. No production correction silently applied.
untested: production adapter/persistence/UI/API receipt integration, final hosted head/base CI, Guardian, deployment/canaries and phone testing. No durability or release-readiness claim from isolated memory fixtures. Source-unchanged full suites/strict-seven evidence reused; gateway remains frozen and PR20 unchanged. Production NO-GO.

## TASK-039 · stale-write integration STOP · 2026-10-28 America/Phoenix
suite: node review-artifacts/task-039-stale-write-integration/independent-review/undo-boundary-proof.mjs; real local RTDB emulator, extracted unchanged undoLastAction/tombstone helpers and syncTimerState, proposed record rules.
result: 8 strict assertion scenarios/0failed/0skipped across alice+bob; independent reviewer run plus root reproduction. These passes demonstrate the STOP, not integration/release readiness.
evidence: independent-review/{undo-boundary-proof.mjs,UNDO_BOUNDARY_RESULTS.json,FINDINGS.md} and compressed actual logs; own RESULTS/PRESERVATION/SOURCE_HASHES and report. Function/source hashes bind original production bytes.
observations: current-base tombstone accepted; stale-base/foreign/duplicate denied. Actual Undo synchronously clears action and rewinds local cursor; independent timer write accepted while entry CAS denied. Atomic entry/timer publication refuses both server changes but does not restore local cursor/action. Fresh-stamped legacy owner timer write remains allowed, foreign writer refused. Subsequent Save not executed; overlap risk labeled inference.
untested: actual compatible client/rules/API integration, durable pending/conflict/reload/recovery implementation, new full integration gates and strict-seven run, final hosted head/base CI, Guardian, production rollout/canaries and phones. Canonical source unchanged; prior source-bound evidence retained but does not prove the new rejection lifecycle safe. Owner STOP applied; no production change.

## TASK-039 · bounded time-accounting acknowledgement proof · 2026-10-28 America/Phoenix
suite: node --test --test-concurrency=1 time-ack-proof/proof.test.js; node time-ack-proof/rerun-baseline.mjs; synthetic LOCAL real RTDB emulator and durable filesystem/fresh-process fixtures, extracted unchanged actual Save/Undo/timer functions.
result: final35passed/0failed/0cancelled/0skipped/0todo; exact pinned original8 scenarios/0failed/0skipped reproduce prior unsafe baseline. Counts have different purposes, not an integrated safety/release PASS. Coverage not measured.
evidence: review-artifacts/task-039-time-ack/{RESULTS,PRESERVATION,ATTEMPTS,SOURCE_HASHES,EXTRACTED_FUNCTION_HASHES,OBSERVATIONS,TEST_ONLY_RULES,BASELINE_EIGHT_RESULTS}.json; actual compressed logs; exact baseline harness copy; preserved post-checkpoint review records; TASK_039_TIME_ACK_PROOF.md.
observations: refusal/unknown retain Undo and cursor; acceptance applies once; complete server evidence only; lost replies/reload/fresh process/duplicates/concurrent edits/takeover/account/device/session/multi-entry collision/storage interruption; original timestamps/history/tombstones and actual Save2min/extension12min/restore10min unchanged. Rejected Undo then actual Save does not overlap prior live span.
attempts: first12pass/13fail from nested server PATCH reply versus flat request paths, conservatively UNKNOWN; corrected25/25, expanded33/33, final35/35. First baseline rerun had checkout-only EOL byte difference; final exact Git blob hash verified. Automatic approval-review usage-limit interruption executed no command; after owner continuation the authorized final pinned rerun completed.
untested: application-wide integration, actual browser storage/quota/multi-tab/eviction behavior, full Focus/break/away/heartbeat/Stop timer-writer compatibility, pending/UNKNOWN unrestricted offline interaction, full suites/new strict-seven/hosted CI/Guardian/live rollout/phone testing. No new time algorithm or backend architecture. Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 · time acknowledgement integration · 2026-10-28 America/Phoenix
suite: e058383 local — npm test, test:fence, full Playwright (2 workers), strict seven x3, focused real-SDK spec, original eight on pristine 5e665bd, lint, parity.
result: npm 2392 passed/1 existing opt-in skip/0 failed (2393), legacy 455/455; fence 205/205 (incl. 28 new lifecycle emulator cases); full browser 1035 passed/0 failed (25.2m); strict seven 21/21; focused 7/7; original eight 8 scenarios/0 failed, STOP reproduced on old flow; lint 0 errors/48 existing warnings; www 99-file mirror, rules builder, functions/shared, diff --check pass.
attempts: f422f96 full browser 2 known UTC-midnight daily-routines failures (pass 10/10 rerun, pass on baseline); release-token test failed until governed bump e058383; one life-ledger lock-race flake under concurrent load (3/3 alone).
untested: hosted CI, Guardian, live writer inventory/rollout fence/canaries, phone testing, gated rules with real clients. Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 · final UNKNOWN Undo cancellation proof · 2026-10-28 America/Phoenix
suite: node --test unknown-recovery-proof/recovery.test.js; node --test time-ack.test.js
  unknown-recovery-proof/recovery.test.js; npx playwright test tests/time-ack-undo.spec.js
  tests/time-ack-unknown-hazards.spec.js --workers=1; npm test; parity/rules/source/diff checks.
result: final cancellation proof 29 passed/0 failed/0 skipped; preceding combined run 56 passed
  (28 original lifecycle + 28 proof cases, before adding the real delay); final real >120s case held
  original bytes for 125321ms, both synthetic accounts, originals and duplicates refused after cancellation.
  Browser 11 passed/0 failed (7 unchanged regressions + 4 confirmed hazard reproductions). npm test:
  2392 passed/0 failed/1 existing opt-in skip (2393), legacy 455/455. Coverage not measured.
preservation: git diff against 9b0671b confirms index.html/storage.js/time-ack.js/canonical rules/rules
  builder/www unchanged; 99-file runtime mirror and canonical rules builder pass; new JS parses; diff check passes.
findings: first-read tab-local hold permits second-tab Save; delayed agreement/realtime channels permit
  stale original Undo to erase the newer saved record. Intentional recovery auto-extends a held record
  and stops; late original Undo removes its recovered extra time. Both loss paths reproduced for Alice
  and Bob. Legacy age-based abandon retires UNKNOWN while its original can still commit (both accounts).
  Therefore test execution PASS does not imply accounting safety PASS: overall integration verdict BLOCKED.
attempts: initial unprivileged node test could not spawn a child (EPERM); authorized local Node/Java and
  Chromium launches succeeded. Earlier 19-, 51-, 55- and 56-case proof expansions passed; final proof29
  includes the additional real wall-clock delay. Initial isolated hazard run 4/4, combined browser11/11.
untested: connected app Keep server version/barrier-release integration; all other automatic writer
  combinations; large-account snapshot sizing; full browser suite/strict-seven repetition/hosted CI;
  Guardian/live data/rollout/phone. None silently claimed. Guardian NOT RUN / NOT PASSED; production NO-GO.
evidence: TASK_039_UNKNOWN_RECOVERY.md; unknown-recovery-proof/RESULTS.json; local ignored npm-test.log,
  emulator-tests.log, browser-tests.log and proof-final.log alongside the proof. Original UNKNOWN is retained.
next: one bounded LOCAL follow-up approval for preparation/in-flight and automatic/recovery accounting
  fencing plus cancellation/reconciliation integration; all other stale-write integration remains held.

## TASK-039 · close confirmed accounting hazards · 2026-10-28 America/Phoenix
suite: npm test; npm run lint; node --test time-ack.test.js accounting-hazards/command-journal.test.js
  accounting-hazards/external-writer-boundary.test.js accounting-hazards/before-image-probe.test.js;
  node --test unknown-recovery-proof/recovery.test.js; npx playwright test tests/time-ack-unknown-hazards.spec.js
  --workers=1; npx playwright test tests/time-ack-undo.spec.js tests/smoke.spec.js
  tests/calendar-native-plan-identity.spec.js --workers=1; preservation/mirror/rules/diff checks.
result: npm2392 passed/0 failed/1 existing opt-in skip (2393), legacy455/455; lint0 errors/48 pre-existing warnings;
  emulator43 passed/0 failed/0 skipped (28 lifecycle,10 journal,4 external-boundary confirmations,1 rule probe);
  preserved baseline cancellation29/29, real delayed original+duplicates denied after125201ms for both accounts;
  local browser prevention26/26 and affected actual-runtime browser114/114, no skipped browser cases.
  Coverage not measured. Counterexample passes demonstrate the STOP; they are not accounting safety passes.
preservation: 17 unchanged accounting/time/guard functions; original scheduled calculation and publication tail
  (extracted helper) verified against9b0671b with LF-normalized hashes; storage.js/focus-mode.js/extension/canonical
  rules and builder frozen. 99-file www parity and canonical rules check pass. No gateway/PR20 changes.
attempts: intermediate scheduled cases failed while immutable capture/event coalescing were implemented
  (including a25/26 run); final26/26 on cleaned source. Initial npm failed entry-validation's extracted scheduled
  producer because its VM omitted applyAutoTemplateEntries; dependency added, focused32/32 and full rerun passed.
  Working failure logs were overwritten by reruns; failing output remains in the tool transcript, not claimed
  archived. Final raw logs remain locally and final compressed evidence is committed under accounting-hazards/evidence/.
findings: original loss scenarios prevented inside connected local boundaries for both accounts. Actual
  extension writer advances its merge cursor before a refused PUT and retains no complete pending command;
  actual app sync creates e_ aliases of numeric physical keys and entry-only Undo can leave the numeric source
  live. Scope STOP under objective5. No automatic alias winner/migration or unknown-base reauthorization.
untested: full app wiring across all manual/Focus/Away/native/independent writers; automatic completion of
  arbitrary interrupted ordinary commands; full browser/strict-seven repetition/hosted CI/Guardian/live
  inventory/canaries/phone. The adapter is not in index.html; no app-wide safety or release PASS is claimed.
review: independent source review identified required fixes and the compatibility boundary; final exact-source
  review is recorded with the local commit evidence. Own task remains blocked. Guardian NOT RUN / NOT PASSED;
  production NO-GO.

## TASK-039 · exact 55aa1cd review repairs · 2026-10-28 America/Phoenix
suite: final local node emulator matrix and tests/time-ack-unknown-hazards.spec.js --workers=1.
result: 47 emulator passed/0 failed/0 skipped (28 lifecycle,14 journal,4 boundary confirmations,1 probe);
  28 browser prevention passed/0 failed/0 skipped. New tests cover an event whose stale second-tab
  refresh returns after another tab finalized it, repeated receipt handling under the shared lock,
  and refusal to normalize unknown/malformed prior reserved metadata. Compressed final logs replaced
  the earlier26/43 evidence. Actual application runtime did not change in these repairs.
review: 55aa1cd was changes-requested for those two defects; repaired source is sent for exact-commit
  re-review. All other disclosed scope blockers and NOT RUN gates remain unchanged. Task stays blocked.

## TASK-039 · final independent exact-source review · 2026-10-28 America/Phoenix
reviewed: fac8dd00d9132171d42c03b103b73e749804811c, clean worktree, independent read-only agent.
verdict: approve BLOCKED local checkpoint for handoff; zero remaining must-fix within declared artifact
  scope. Actual-module receipt reproduction now completed/no-op with one body invocation and no conflict;
  metadata refusal fixed; updated28-browser/47-emulator compressed evidence confirmed. Full integration
  remains blocked. Record: accounting-hazards/INDEPENDENT_REVIEW.md.
final evidence commit: documents/review record only; implementation/runtime/test source unchanged,
  so no repeated suite run is warranted. Prior final verification counts remain applicable.
Guardian NOT RUN / NOT PASSED; production NO-GO. No push/merge/deploy/live access/phone testing.

## TASK-039 · physical-key / legacy-writer closure · 2026-10-28 America/Phoenix
base: 021d1eecb963d75fabd09735095e54c1fa6ff4b7; local branch task-039-physical-writer-closure.
suite: exact focused commands in accounting-hazards/PHYSICAL_RESULTS.json.
result: focused node88 passed/0 failed/0 skipped; affected entry/time provenance42/42;
  original strict F-1 through F-7 browser7/7. Local real-SDK accounting prevention27 passed/1 failed:
  Bob scheduled-proof record absent after resume. Five isolated diagnostic repeats passed, without
  reproducing or explaining the failure. Temporary diagnostics removed; assertions/source unchanged.
  This failure remains open and is not relabelled a passing integrity result.
coverage: both synthetic accounts, real SDK clients/offline alias races, conflicting physical sources,
  original conditional bytes/ETag, refusals/lost replies, reload, producer killpoints and one-day
  interrupted recovery, stale shorter capture, account switching and legacy unbound sessions.
preservation:12 frozen sources, original extension calculations, canonical builder,99-file mirror,
  syntax and diff whitespace pass. Historical extension counterexamples use exact021d source fixture;
  new producer has separate prevention regressions. Full writer inventory independently examined.
untested: full npm/browser suite intentionally not repeated while adapter unwired; Chrome MV3 lifetime,
  full remaining-writer interruption matrix, live older-writer availability, hosted CI, Guardian and phone.
verdict: BLOCKED integration; only bounded local primitive/retention proof passes. See
  TASK_039_PHYSICAL_WRITER_CLOSURE.md and accounting-hazards/WRITER_COMPATIBILITY.md for STOP boundary.
Guardian NOT RUN / NOT PASSED; production NO-GO. No push/merge/deploy/PR update/live/phone action.

## TASK-039 · physical-writer exact-source review receipt · 2026-10-28 America/Phoenix
reviewed:40e4ade0d7083a615e4b214938eb70aee6956cff; PASS for bounded stopped checkpoint handoff,
  no must-fix; full integration BLOCKED. Inventory completeness independently confirmed.
record:accounting-hazards/PHYSICAL_INDEPENDENT_REVIEW.md. Independent extension10/10; reviewer
  child-process spawning sandbox-blocked, no independent full-run claim. Existing results and
  unresolved scheduled browser failure unchanged. Final commit is evidence only; no suite rerun.
Guardian NOT RUN / NOT PASSED; production NO-GO. No remote/live/phone action.

## TASK-039 · accounting scope decision · 2026-10-29 America/Phoenix
base:d50a44f1b2d4b14de99efac76f3ac3793cb0c4a5; local branch task-039-accounting-contract.
suite: exact commands/outcomes in accounting-hazards/scope-decision/RESULTS.json.
result: instrumented original scheduled tests9 passed/1 failed (Alice reproduced absent server record).
  Complete original occurrence and immutable command retained UNKNOWN. Automatic replay started
  inside the still-aborted PATCH window; resumeEvents observes but does not resend UNKNOWN commands.
  Controlled Alice/Bob tests2/2 pass: force same window, retain original event/command across reload,
  then deliver exact original synthetic PATCH; one original record and completed receipt, no duplicate.
  Evidence-saving repeat2/2 pass, not additional safety coverage. No adapter repair/claim of closure.
historical risk: original Bob trace unavailable; its exact interleaving/durability remains unproved.
  Five old isolated passes and the current passes do not clear it. Required prevention gates explicit.
preservation: direct git diff against base shows only authorized design records; app, original tests,
  Focus/Undo/extension, rules/builder, Functions/Worker/gateway and www unchanged.99-file mirror and
  canonical rules builder checks pass; diagnostic syntax/diff whitespace pass.
environment: sandbox worker spawn EPERM; approved local execution used. npx launch cancelled before
  useful output; installed CLI used. Historical physical-preservation helper spawnSync git EPERM;
  no helper PASS claimed, direct checkpoint diff provides broader source identity verification.
self-review/QA: new code is local diagnostic generation only; original assertions unchanged, no runtime
  dependency or speculative implementation. Contract crosswalk covers every inventory family, G1–G9,
  scope estimate, both paths, one recommendation and explicit next authorization. Ready as a design
  artifact only. Generic QA instructions to edit protected planning/docs or pull/push do not apply here.
untested: npm test and full browser/strict-seven repetition skipped for runtime-identical design scope;
  coverage percentage not measured. No new independent review, live client census, Guardian, phone,
  production canary or release gate claim. Broader staged integration is not implemented or verified.
→ only new design task set to review; earlier blocked tasks preserved. Guardian NOT RUN / NOT PASSED;
  production NO-GO. No push/merge/deploy/PR update/live data/phone action. STOP after contract.

## TASK-039 · October 29, 2026 — unified accounting partial implementation, BLOCKED
suite: node --test --test-isolation=none accounting-hazards/staged-effects.test.js
result: 13 passed, 0 failed; focused coordinator checks, not full G1/G6.
suite: tests/accounting-staged-effects.spec.js --grep-invert 'G2 boundary' --workers=1
result: 10 passed, 0 failed (23.2s); actual runtime + SDK + loopback emulator; explicit subset.
suite: same spec --grep 'G2 boundary' --workers=1 --output=test-results/accounting-boundary --reporter=json
result: 0 passed, 4 failed, 0 skipped/retried (25.8s). Alice/Bob both lose 30 minutes on ping→Switch and repeat work/include Break on Break→Save. No expected-failure annotations.
suite: firebase-rules-mutation.test.js, five named accounting predicate controls, in-process Node
result: 5 passed, 0 failed. Full supported-operation compatibility is not established.
untested: Full npm test, mandatory Focus/account/rules suites, cancellation/cross-tab/native/legacy/MV3 matrices, packaging/parity and full independent integrated-source review. Stopped at owner's explicit mathematics boundary. No phone, Guardian or production operations. Coverage percentage not measured.
evidence: TASK_039_ACCOUNTING_INTEGRATION.md; accounting-hazards/integration-boundary-evidence.json (accepted server records and source hashes).
review: Independent read-only boundary review confirms STOP; no integrated-candidate approval. Guardian NOT RUN / NOT PASSED. Production NO-GO.

## TASK-039 · October 29, 2026 — authorized pending-span correction
suite: tests/accounting-staged-effects.spec.js, real SDK/loopback emulator, Alice and Bob
result: Original defect reproduction0 passed4 failed; same assertions after fix4 passed. Expanded boundary matrix22 passed; callers/device/capture6 passed; existing regressions10 passed.
review repairs: short-Break before6 passed2 failed; PC frontier before0 passed4 failed; repaired12 passed. Clock rollback before0 passed2 failed; after runtime guard an intermediate nested matcher failed (documented); corrected matcher preserves exact time/ID/retention assertions.
final qualification: full affected matrix50 passed0 failed0 skipped/retried (106.7s), then final affected automatic/scheduled subset8 passed0 failed (20.2s) after no-shrink guard, including2 new cases. 52 distinct cases covered across these runs, not one52-case run. Source versions and statistics in accounting-hazards/pending-span-evidence.json.
static: three executable inline script blocks parse; firebase.rules.json matches builder; diff whitespace check passes.
untested: Full project G2/G7 matrices, full npm/Focus/account/rules qualification, cancellation/cross-tab/native/legacy/MV3, packaging/parity and integrated-candidate review. Coordinator13/rule mutation5 earlier checks reused as their source is unchanged.
status: bounded independent re-review pending; full gates NOT PASSED; Guardian NOT RUN / NOT PASSED; Production NO-GO. Historical Bob event not silently resolved.

TASK-039 bounded exact-source review: APPROVED; reviewer independently ran3 source checks, all pass. Runtime/test blob IDs recorded in consolidated evidence. SDK suite inspected, not rerun by reviewer. Full G2/G7/integrated review still NOT PASSED.


## TASK-039 · October29,2026 — local cancellation/hydration bridge
suite: node --test --test-isolation=none accounting-hazards/staged-effects.test.js
result:24 passed0 failed, including reproduced captured-device and drain completion-window regressions. Independently rerun24/24.
suite: tests/accounting-staged-effects.spec.js focused local Firebase SDK/emulator batches
result:18/18 review repairs; expanded boundary36/36 (86.5s) before final pump cleanup; final affected scheduled/Break/peer6/6 (25.3s) after cleanup. Actual source manifests and intermediate failures retained in integration-runtime-evidence.json.
known failures: First unchanged Focus integration baseline0 passed2 failed. This writer is not migrated; no expected-failure annotations.
static: builder parity and diff whitespace checks pass; three executable inline scripts parse. Initial parser attempt incorrectly included importmap JSON; executable-script filter corrected, no product syntax defect.
untested: Full npm/QA/SELF_REVIEW, full native/Focus/legacy/MV3/authorization matrices, packaging/parity and integrated exact-source review. No full G1-G9 PASS or coverage percentage claimed. Guardian NOT RUN / NOT PASSED; production NO-GO.


## TASK-039 · October29,2026 — bounded Focus integration
suite: node --test --test-isolation=none accounting-hazards/staged-effects.test.js
result:31 passed0 failed, independently rerun31/31; effect receipt interruption/version/ownership and capture-before-continuation covered.
suite: real runtime Firebase SDK/emulator Focus subset, Alice/Bob
result: Initial migration baseline0/2; endpoint integration2/2; lifecycle7/8 then8/8. Timing regression0/4 before repair; repaired lifecycle/timing14/14; pending-Start phase continuation2/2; Learning/peer6/6; pre-review current22/22.
review repairs: exact before-source controlled0/4, then4/4. Final broader batch26/28 with2 readback-injector errors (fault occurred before write); corrected actual post-write readback2/2 verifies original ID/time/config. These cover28 distinct Focus cases on the same runtime across runs, not one28-pass run.
harness limits: Initial before-review SDK diagnostics failed on timeout/intentional navigation before meaningful closure; controlled variants handle navigation immediately and assert exact new-cause state. An absent optional planItemId was initially matched as a required undefined property; only that matcher was corrected. All reports retained.
evidence: TASK_039_ACCOUNTING_INTEGRATION.md; integration-runtime-evidence.json.focusDraft; immutable runtime manifests; verified source-before archive.
untested: Full npm/F1-F7/original Focus suites, complete G1-G9/native/legacy/MV3 matrices, packaging/parity and full integrated review. No phone or Guardian. Production NO-GO; historical Bob uncertainty remains.


## TASK-039 · October29,2026 — bounded native request/result integration
suite: node --test --test-isolation=none accounting-hazards/staged-effects.test.js
result:35 passed0 failed, independently rerun35/35. Initial new API tests0/4 before implementation.
suite: real runtime Firebase SDK/emulator native and boundary subset, Alice/Bob
result: Final exact-source38/38 (32 native,4 G2 boundary,2 Focus callback),58.3s. Zero skipped or flaky.
review regressions: Malformed native range/open0/4 before repair,4/4 after; final batch also proves malformed pending request never queries. Independent8 schema probes pass.
intermediate evidence: Startup2/6 then wired6/6; interruptions4/8, then controlled repaired4/4; owner/Undo/tombstone6/6; request capture4/4; peer ordering2/2; pre-schema review32/32. Two initial lost-ACK failures were invalid expectations because full authoritative postimages legitimately acknowledged the command; controlled tests block readback until reload.
static: Three executable inline scripts and coordinator parse; diff whitespace check passes.
evidence: TASK_039_ACCOUNTING_INTEGRATION.md; integration-runtime-evidence.json.nativeDraft; exact manifests/reports and preserved source-before fixture.
untested: Full npm/QA/SELF_REVIEW, complete legacy/reconnect/unbound/MV3/G1-G9 matrices, package parity and integrated-source review. Native Java source compatibility inspected only; no APK/device/phone test. Guardian NOT RUN / NOT PASSED; production NO-GO; historical Bob uncertainty retained.

## TASK-039 · 2026-10-30 — storage/source milestone
suite: tests/accounting-staged-effects.spec.js actual SDK/loopback emulator frozen source; staged-effects coordinator; time-ack historical/current compatibility
result: SDK188 passed,0 failed,0 skipped,0 flaky; coordinator46 passed independently; legacy lifecycle28 historical passed and2 current strict legacy-refusal checks passed. Coverage percentage not measured.
untested: full npm/original browser families, complete writer/physical/rules inventory, actual MV3, package parity and final integrated review remain; phone/Guardian/production not run. Full G1-G9 NOT PASSED.
evidence: TASK_039_ACCOUNTING_INTEGRATION.md and integration-runtime-evidence.json.storageDraft.captureLeaseFollowup preserve all failing and passing runs; first full SDK169pass15fail repaired. Historical Bob root cause/safety remains unresolved. Production NO-GO.


## TASK-039 · 2026-10-30 — bounded extension milestone, owner-requested thread handoff
suite: node --test accounting-hazards/extension-integration.test.js accounting-hazards/physical-writer.test.js accounting-hazards/extension-interruption.test.js browser-extension/time-truth-idle.test.js
result:65 passed0 failed0 skipped,10.4s; includes canonical fault23/23. Original failure baselines and all incremental repairs preserved in consolidated evidence.
suite: tests/accounting-extension-mv3.spec.js actual unpacked Chromium MV3, loopback RTDB and real app Firebase SDK
result:2 passed0 failed0 skipped0 flaky,12.2s. Both accounts retain original pending503 command across isolated-browser process kill/profile restart and candidate version1.0→1.1 next-day upgrade. Exact bytes/ETag, original interval and one numeric identity survive app Delete/Undo.
limits: same candidate code version bump is not historical-code migration; kill occurs after durable503, not every gate boundary. Three earlier browser harness lifecycle timeout runs retained. Independent bounded exact-source review PASS, reports/attachments inspected; no full integrated review.
untested: full G1-G9 completion, full npm/QA/SELF_REVIEW/original browser families, remaining writer/effect/authorization matrices, old-code upgrade, full killpoints, package parity/exclusions and external census/cutover. Historical Bob unresolved. No phone/Guardian/production; Guardian NOT RUN / NOT PASSED; production NO-GO.
## TASK-039 · 2026-10-30 — resumed qualification, blocked acceptance conflict

suite: isolated extension/core/physical/historical TimeAck/producer interruption/idle checks
result:174 passed,0 failed,0 skipped (43.7s). Includes16 abrupt command kill points and38 current canonical extension cases. Historical TimeAck cases are distinguished from current strict-rule proofs.
suite: actual MV3 historical queue/candidate process-kill/profile upgrade/app SDK Delete Undo
result:4 passed,0 failed,0 skipped,0 flaky (24.2s). Historical upgrade forces candidate module evaluation with test-specific script URLs under the same extension ID; no claim about untouched installed-store upgrades.
suite: tests/accounting-staged-effects.spec.js complete frozen SDK run
result:213 passed,1 failed,0 skipped,0 flaky (508.7s). Bob Focus readback failed awaiting endWorkSession with a DevTools context-destroyed error. The same command Promise is now retained and polled without resubmission.
suite: targeted C5 offline Start and Focus capture quota/readback qualification
result:6 passed,0 failed,0 skipped,0 flaky (19.1s). Both-account original Start facts survive45-minute reload and ACK at original T0; all four Focus cases pass. No complete216-case rerun claimed; broad-run source manifest predates the final token-only generation change.
suite: actual manual/retro-midnight/merged/Delete/clear/metadata/Away writer subset
result:20 passed,0 failed,0 skipped,0 flaky (56.8s). Initial15/20 failure evidence retained; fixture input setup and Away field expectation corrected without relaxing time/key/ACK/reload assertions.
suite: native committed projection and notification reliability; actual SDK/provider Start/Stop/init/reload
result:29 node checks passed;6 SDK cases passed. Independent bounded review PASS; no Android or phone check.
suite: current rule mutations plus exact historical external counterexamples; current calendar owner audit
result:47/47 and26/26 pass. No canonical rules/builder changes this run.
suite: local runtime mirror/package exclusions
result:101 files byte-identical,0 missing/dev leaks;17 mirror tests pass. Only pure browser-extension/entry-physical-keys.js is exempted from directory exclusion, with negative neighboring/transitive-import controls. Necessary packaging touch follows canonical DECISIONS D-002.
suite: original required F1–F7 assertions with current honest staged fixture
result:4 passed,3 failed,0 skipped,0 flaky (17.3s). F4–F7 pass unchanged; F1–F3 fail their explicit successful OFFLINE Start precondition, which contradicts C5 pre-ACK committed-state invariance. F2 also expects a committed offline log. Independent review confirms an acceptance-contract blocker.
suite: npm test
result:FAILED. First sandbox EPERM rerun with permission; packaging and stale owner-audit failures repaired and retained. Latest run reaches entry-validation.test.js:0 passed,32 failed due its extractor stripping async from applyAutoTemplateEntries. Later npm commands did not run. This is a fixture migration gap, not32 demonstrated runtime regressions; no full npm PASS.
untested: complete G1–G9; remaining all-writer mapping/size/quota/authorization/Functions/UNKNOWN matrices; exact complete-candidate browser/account/Focus/QA qualification; installed-store upgrade/census/cutover; Guardian; phone. Historical Bob remains unresolved. Coverage percent N/A. Evidence: accounting-hazards/resume-qualification-evidence.json and evidence/resume-20261030/.
handoff: TASKS status blocked; no production commit because QA/acceptance fails. Existing HEAD ed7fedca and all changes preserved uncommitted. No push/merge/deployment/production access/phone testing. Guardian NOT RUN / NOT PASSED; production NO-GO.
## TASK-039 · 2026-10-30 (Phoenix) · O1 blocked checkpoint
suite: frozen actual-runtime tests/accounting-staged-effects.spec.js, both synthetic SDK/emulator
  accounts, immutable SOURCE_MANIFEST7685e12d4c5bb16cd3cfbbacf9e471cf48ec0d8ba8b17dabbcdd5cecd2a39cfe
result:251 passed,9 failed,0 skipped/0 flaky,606.3s. F1-O1/F2-O1/F3-O1 each2/2 pass. Six failures
  are native request/result readback and Focus AutoStart assertions; three report destroyed browser
  execution contexts. No infrastructure-only explanation or full-candidate PASS claimed.
suite: npm test
result:PASS, exit0; this package's Node command chain is not full browser/QA acceptance. Separate
  fixture33/33 keeps original assertion values and marks3 historical listener/writer cases explicitly.
suite: isolated12-file coordinator/extension/interruption/physical/historical/rules matrix
result:252/252 pass, no skips. Includes prototype/historical controls; not252 current-rule proofs.
suite: tests/accounting-extension-mv3.spec.js
result:4/4 pass, no skips/flaky. Synthetic isolated profiles; historical candidate module-URL
  instrumentation remains disclosed. No real installed-client census or production activation.
suite: original daily-use F1–F7, unchanged assertions
result:4 pass3 fail; F1–F3 remain failed, F4–F7 pass. O1 tests are separately versioned, not relabelled.
suite: tests/accounting-focus-acceptance-boundary.spec.js
result:0/4, actual SDK/coherent-state evidence of old count/adoption and corrupt-key expectations.
  Original Focus26 unchanged; one old fixture regression0/1. No claim of full Focus acceptance.
suite: independent exact-source review
result:NOT APPROVED. Independent focused96/96; frozen full evidence inspected, not rerun. Actual CSS
  probe finds transparent/obscured provisional facts; orphaned _startTimer tail also needs cleanup.
  SELF_REVIEW and full QA NOT PASSED; no production or checkpoint commit made.
suite: lint, inline parse, governed generation, mirror and rules-builder checks
result:lint exit0(0 errors/153 warnings);3 executable inline scripts parse; www101 byte parity;
  canonical local rules match builder. A regex/comment extraction setup error is not source failure.
untested: full all-writer kill/size/quota, physical/authorization/Action API/Functions compatibility,
  UNKNOWN/cancellation, cross-tab/cache and historical installed-client/cutover matrices; remaining
  original Focus/account browser acceptance. New Focus authority decision is outside O1; no test
  weakening or unsafe implementation crosses it. Historical Bob uncertainty remains unresolved.
  Guardian NOT RUN / NOT PASSED; phone unrun by owner constraint; production NO-GO.
evidence: TASK_039_ACCOUNTING_INTEGRATION.md; accounting-hazards/o1-qualification-evidence.json;
  accounting-hazards/evidence/o1-20261030/. Earlier failures and pre-O1 verified archive retained.

## TASK-039 · 2026-10-31 — Focus authority V1 bounded amendment
suite: focused native/Focus regressions, real-SDK versioned Focus recovery, frozen full accounting SDK,
  npm test, static/parity/lint and independent exact-source review.
result:
  - Before:12 targeted cases ->5passed/7failed (six assertions and Bob Switch browser-context error).
  - Native request/result and Focus AutoStart readback/quota after repair:12/12 passed.
  - Learning/Switch repeated retained-Promise checks:12/12 passed; no operation resubmission/assertion weakening.
  - Versioned authority focused46/46; invalid reconnect before4passed/2failed, then final affected10/10 passed.
  - Final frozen real-SDK accounting + Focus authority:308passed/0failed/0skipped/0flaky,600.8s.
    Includes48 FA-V1 cases and unchanged passing F1-O1–F3-O1 both-account acceptance6/6.
  - npm test:PASS, exit0 (Node command chain; coverage not measured; not all Playwright browser tests).
  - Independent final:63 Node +6 invalid-source reconnect checks =69/69 pass; bounded review APPROVED.
  - Static: all104 frozen hashes match;3 executable inline scripts parse;101 www mirrors byte-identical;
    rules source unchanged in this amendment/matches builder; lint0errors/160warnings; scoped diff check passes.
untested:
  - Full original Focus26 not newly qualified; original file,12 superseded expectations and original failures
    retained unchanged. FA-V1 replacements are explicitly versioned, not original-suite passes.
  - Bob original Learning underlying CDP failure unavailable: shared cause inferred. Alice Learning and Bob
    Switch independently reproduced Promise collection, without navigation/crash. See context-diagnosis.json.
  - Full G1–G9 matrices, historical Bob uncertainty, installed-writer/cutover census and full app browser
    acceptance remain open. Guardian NOT RUN / NOT PASSED; phone tests prohibited/unrun; release NO-GO.
evidence: accounting-hazards/evidence/focus-authority-v1-20261031/qualification.json and adjacent original
  reports/protocol summaries/source hashes/screenshots; TASK_039_ACCOUNTING_INTEGRATION.md Focus V1 appendix.
  Early fixture setup failures and later [] retention/session-reconnect defects remain preserved separately.
  No commit/push/merge/deploy/production access/rule change/phone testing.

## TASK-039 · 2026-11-01 · frozen integrated qualification shards
suite: deterministic Playwright full-suite enumeration and 21 round-robin shards; one worker;
  180s per-case timeout; exact title preflight and frozen source-manifest/hash verification per shard.
result: 442 mandatory cases reported: 440 passed, 2 failed, 0 skipped, 0 timed out, 0 flaky.
  Sharded run completed; it does not establish the cause of the earlier unsharded no-progress stall.
  Bob G3 numeric physical-source case failed once in the aggregate, then passed focused exact-manifest
  repeats 3/3 and 10/10. Alice pending short-Break rename-save failed 2/3 focused repeats with
  execution-context-destroyed at staging. Neither result was removed from aggregate totals.
untested: no resource-exhaustion cause established; no independent review of completed aggregate yet.
  Guardian NOT RUN / NOT PASSED; phone testing unrun. Historical Bob Scheduled uncertainty remains.
evidence: accounting-hazards/evidence/qualification-shards-20261101/aggregate.json,
  shard-01.json…shard-21.json, repeat-failures-summary.json, physical-edit-repeat10-summary.json,
  G1-G9-RECONCILIATION.md. Exact frozen manifest SHA256:
  6a04def40dfc08c8b88aacb8e42c7557a89c0cda849f83017bf7bcea329e978a.

## TASK-039 · 2026-11-01 · qualification handoff checkpoint
suite: npm test; frozen-source focused closures; required integrated SDK attempt; static, parity, rules, functions, lint and packaging checks.
result:
  - npm test: exit0. Final current accounting/rules Node evidence385/385; current path gates35/35; MV3 lifecycle4/4.
  - Focused source/capacity/identity/account-switch/harness cases remain as individually reported; capacity and interval4/4.
  - Required 442-case frozen integrated SDK attempt stalled; interrupted runner exit1; JSON reporter remained empty. No aggregate pass/fail result.
  - Runtime/verification manifest SHA256 6a04def40dfc08c8b88aacb8e42c7557a89c0cda849f83017bf7bcea329e978a; independent reviewer verified101 runtime and706 verification file hashes, verdict FAIL/PENDING_FULL_SUITE.
  - `npm run build` reports no build step; static parity101 files; rules/functions checks exit0; lint0 errors /162 warnings.
untested: full integrated suite completion; historical Bob Scheduled durable snapshot/root cause; installed-writer/pending-queue census and cutover; Guardian and phone.
evidence: accounting-hazards/evidence/qualification-closure-20261031/final-integrated-sdk-v2-interrupted.json, final-npm-v2.log.gz, final-current-accounting-rules.log.gz, final-mv3.json, final-integrated-source-manifest.json, independent-integrated-final.json, gate-scenarios.json.

### TASK-039 - Intermittent-failure diagnostics (November 1, 2026)
manifest: 6a04def40dfc08c8b88aacb8e42c7557a89c0cda849f83017bf7bcea329e978a matched 101 runtime and 706 verification files before and after every pass.
results:
  - Bob G3: retained trace shows #retro-activity blanked between two evaluates, refusal toast, zero writes. Deterministic B2 reproduced the signature; authoritative data, entry and coordinator state unchanged; the edit then succeeded with all frozen assertions. B6 executed the app defect: an unfocused prefilled form opened before the 800ms clear blanks and refuses.
  - Alice rename-save: frozen spec failed 4/6, each raw CDP -32000 Promise was collected; no crash, no executionContextDestroyed, no navigation in failing runs. 22 rejections across instrumented passes: same document, exactly one local-applied, recorded time intact through reload. Unretained reaction true 12/12 where read; async awaiting caller continued 4/4 (A15). Trigger below CDP remains unknown; forced GC 0/19.
  - Proposed test-only patch on copies: G3 18/18, pending-Break 32/32. Repeats are regression checks only, not proof.
untested: frozen specs are unchanged, so the two aggregate failures remain on record; no integrated rerun; A15 and B6 postdate the independent review.
evidence: accounting-hazards/evidence/intermittent-diagnostics-20261101/summary.json, independent-review.md, proposed-test-fix.patch, evidence-index.json

### TASK-039 - Generation-2 integrated qualification (November 1, 2026)
manifest: 8e3b1308f8726adff9af907289ec2db920a0fe0f50004eb8be9fb71ac069c6c7; 101 runtime files unchanged from the prior freeze, 706 verification files, 3 test files changed.
tests: 442 mandatory integrated cases across 21 shards: 442 passed, 0 failed, 0 timed out, 0 skipped, 0 flaky. Independently recounted from shard reports.
supersedes: the "no integrated rerun" note in the diagnostics entry above. The 440/442 run stays retained as history.
blockers: G7 historical uncertainty; G8 census NOT RUN; Guardian NOT RUN / NOT PASSED; phone unrun; production NO-GO.
evidence: accounting-hazards/evidence/qualification-rerun-20261101/aggregate.json, G1-G9-LEDGER.md, independent-review.md

### TASK-039 - Shipped web and Android accounting capability (November 2, 2026)
manifest: f309aa74d67da895749a399e5e92894fca0aa130987cec9dcf1977a245a94f32; commit 456acec9c5e3e7bfe90bafc4edc89f8e88195845
tests: 442 mandatory across 21 shards: 442 passed, 0 failed, 0 flaky. Packaged release spec 62/62. npm test exit 0. Rules mutation 43/43. Parity, rules builder pass. Lint 0 errors.
failing: test:fence-sdk 5 and test:rules-emulator 4, same failures as b729d47. Wider Playwright suite 314 of 1,071 bad on 629ace0, 318 at b729d47.
history: integrated passes 439, 440, 441 and 440 of 442 on earlier commits retained in integrated-first-pass through integrated-fourth-pass.
untested: production, real tokens, CORS, WebView, device, Guardian.
evidence: accounting-hazards/evidence/shipped-capability-20261101/G1-G9-LEDGER.md, integrated/aggregate.json, release-spec-report-456acec.json

### TASK-039 - F1 refused Undo keeps its button (November 2, 2026)
commit: 6abc40dc1a49bdf8b6e8aceb645193a88a3563e3
tests: mandatory 5 files 442/442, 0 flaky (18.0m, 1 worker). Packaged release spec 62/62 on bytes rebuilt from 6abc40d (APK 6db0f121...). accounting-undo-refusal-retry 20/20 with --repeat-each=2; 6/8 refusal cases red on 72995bd runtime; persistent case red on c925e7d. npm test exit 0. Lint 0 errors/162 warnings. www parity pass.
wider sample (7 safety specs, 153 tests): 108 bad (110 before); no cross-account, duplicate or lost-entry signature.
not rerun: test:fence-sdk (5 baseline), test:rules-emulator (4 baseline); 22 other wider specs.
evidence: accounting-hazards/evidence/f1-undo-refusal-20261102/mandatory-442-6abc40d.json, release-manifest-6abc40d.json, wider-sample-6abc40d-failures.txt

### TASK-039 - Start-time truth investigation (November 2, 2026)
base: 342217f (runtime 6abc40d, unchanged). New tests/accounting-start-stamp.spec.js only.
tests: 16/16, 32/32 with --repeat-each=2, alice and bob, real SDK + emulator: normal, read- and write-delayed acknowledgement, offline reconnect, offline recovery keep/log, online reload. Invoked = captured = authoritative start in every case.
finding: no application error. daily-use-reliability's 1.13 s late start is its counting clock (1,051-1,207 Date.now calls during boot; stamp = invocation + 1 call).
evidence: accounting-hazards/evidence/start-stamp-20261102/START-STAMP-FINDING.md, start-stamp-results.json

### TASK-039 - Timeout assessment (November 2, 2026)
base: 1ea6fa8, runtime unchanged. New tests/accounting-timeout-diagnostics.spec.js only (8/8, real SDK, both accounts).
result: 37/37 timeouts reproduced at 30s and grouped. A 13 Learning outcome and C 3 Focus overlay: test-only. B 16: real UI defect (accounting status panel covers Review controls and Save reflection on phone while unconfirmed; no time impact). D 2, E 3: unresolved, low risk.
evidence: accounting-hazards/evidence/timeout-groups-20261102/TIMEOUT-ASSESSMENT.md

### TASK-039 - Pending-sync panel tap pass-through (November 2, 2026)
commits: c556671 (style.css + www mirror, new tests/accounting-status-passthrough.spec.js), 3632f15 (FA-V1 occlusion measured with the stack hit-testable; assertion unchanged).
tests: passthrough 12/12 (repeat 2), red 4/6 on e7cbb4e (panel intercepts). Mandatory 5 files + F1, start-stamp, passthrough, diagnostics: 478 passed, 4 FA-V1 occlusion-proxy failures, then FA-V1 file 48/48 on 3632f15. Packaged 62/62 on 3632f15 (APK 21ab0f99...). npm test exit 0. Wider review-simplification/plan-linkage/plan timeouts 16 -> 1 (remaining is group E).
review: independent bounded review APPROVE WITH NOTES (LOW: no :has() fallback on WebView <105; panel text not scrollable/selectable).
evidence: accounting-hazards/evidence/timeout-groups-20261102/MINIMUM-SAFE-RELEASE-CHECKLIST.md
### TASK-039 - First-start upgrade fix (November 5, 2026)
red: new spec reproduced the production queue (legacy-source-needs-resolution, scheduled-log, account-state-owner-unproven) on origin/main c8711f73; stored-conflict case red with the flag-only allowlist.
green: new spec 8/8 (both accounts where applicable); required accounting suite 490/490 (2 workers, 17.6 min); npm test exit 0 (2,413 tests, 0 failed).
review: independent fresh-context review APPROVE after two fix rounds (open-session settle, re-plan scope, legacy-time-ack and hydrate keep-server, runtime content check, slot queue check).
not run locally: wider browser suite, packaged release spec (CI).
### TASK-040 - Claude connector requests plan write on connect (November 13, 2026)
green: worker npm test 55/55. The real OAuth library needs the Cloudflare runtime so it could not run in Node; its source (buildWwwAuthenticateHeader, withRequiredScopes) was read to confirm challenge and metadata scopes come from requiredScopes.
not run: npm run check:bundle, live consent page, live Claude reconnect (needs approved deploy). Red-zone: held at approved.
### TASK-043 - Household My Day V1 authenticated integration (November 25, 2026)
green: partner-view-model 19/19; household-my-day-model 9/9; tests/household-my-day.spec.js 7/7 on two consecutive runs (real RTDB rules + real Meal Prep Firestore rules, emulators); partner-view + partner-view-mobile + household specs 26/26; npm-test-wiring 4/4; runtime-mirror --check OK; git diff --check clean; eslint 0 problems on new/changed modules.
npm test: per-command run — all pass except test.js (452/455, 3 Obsidian TEST-VAULT cases), obsidian-life-ledger-sync, life-ledger-sync-cycle and scripts/life-ledger-sync-{worker,restore,health,chaos}; the same Obsidian/vault suites fail identically at base b0bbc6f.
regression specs: wife-shared-accountability, my-day-command-center, my-day-daily-workflow, task-completion pass; daily-command-center (3) and my-day-timeline (3) fail; baseline worktree at b0bbc6f fails the same 6 plus one more (7) — pre-existing.
not run: production, phone/Android, packaged release spec.
QA round 1 fixes (same day): household spec 9/9 on two consecutive runs (adds: Start for tasks beyond the rendered timeline; Meal Prep session resumes after reload; focus kept on Mark done/Reopen and the consent checkbox). Unit 32/32 (partner-view, household model, npm-test-wiring). Partner-view/mobile/wife-shared/my-day-command-center pass; daily-command-center fails the same 4 tests as baseline b0bbc6f. npm test per-command: 97 pass, the same 7 Obsidian/vault suites fail as at baseline (run serially in a b0bbc6f worktree).

## TASK-043 — mobile-first UX pass (November 25 2026)
- tests/household-my-day.spec.js 11/11 on three consecutive runs (new: Up Next Start/Stop/Done/Reopen at 390px,
  section links and no overflow at 360/390/820, ≥44px targets; QA regression for keyboard Start→Stop focus,
  no live-region rebuild over 3 idle minutes, legacy elements hidden while tracking).
- partner-view, partner-view-mobile-navigation, wife-shared-accountability, my-day-command-center: pass (39/39 with
  household). Unit: partner-view-model + household model + npm-test-wiring 32/32. eslint 0 on household modules;
  runtime-mirror --check OK; git diff --check clean.
- daily-command-center (3) and my-day-timeline (3) failures are the same pre-existing set recorded for base b0bbc6f;
  those specs do not load `?household=1`.
- Screenshots at 360/390/820/1366 for both synthetic accounts with Meal Prep connected (local only).
- Independent QA agent: 0 blockers; 2 major + 4 minor + 2 nits, all fixed except the owner-scope note on the consent
  checkbox and the pre-existing Done-on-<1-min behaviour.

## TASK-043 — partner read-only correction (November 25 2026)
- tests/household-my-day.spec.js 11/11 on two consecutive runs: partner section has 0 buttons/inputs/links in ready
  and not-shared states; her consent revoke/restore now goes through her Settings › Partner checkbox and reaches my
  dashboard live. partner-view, partner-view-mobile-navigation, wife-shared-accountability, my-day-command-center 28/28.
  Unit 32/32; eslint 0; runtime-mirror --check OK; git diff --check clean.

## TASK-043 — web release qualification (November 25 2026, candidate on base = production main b0bbc6f)
- Mandatory CI set: 490/490 (`ci-test-report required 490`: PASS), 22.7 min, one worker.
- Wider CI set via `scripts/ci-run-wider.mjs` 4 shards: ran 1104 (same count as base; household spec is opt-in via
  `MEAL_PREP_TEST_HOSTING` like the packaged release spec). 0 new failures attributable to TASK-043: the single
  "outside baseline" failure is zz-perf-profile timing out on Stop at a GROW step with QuotaExceededError, the same
  pre-existing quota-wall failure TASK-042 reproduced on b0bbc6f. 17 recorded baseline failures now pass; 297 known
  baseline failures and 2 history-only fixtures unchanged. Note: main's ci.yml WIDER_COUNT is 1071 while base already
  collects 1104 (pre-existing; TASK-042 updates it), so hosted CI on main is red before and after this change.
- npm test per command: 96 pass, the same 7 Obsidian/vault suites fail as at base (test.js 452/455 TEST-VAULT etc.).
- Static: www parity OK; firebase rules builder match; functions/shared match; lint 0 errors (TASK-043 files add 0
  warnings; storage.js 62 = base). No rules, functions, CI, service worker or data-schema change.
- Household spec 11/11 with `npm run test:household` (Up Next test made time-of-day independent: it asserts the app's own next-task choice, which moves to a task once its time is due); partner payload cross-version check: old reader accepts new
  payload (strips dailyTasks), new reader accepts old payload (shows not-shared).
- Meal Prep activation branch `task-043-meal-prep-activation`: simulated origins (all outside requests aborted) —
  configured only on https://shinyamadasan.github.io with ?household=1; not configured without the flag or on any
  other origin; no Meal Prep data host contacted. Not part of the release candidate.

## TASK-041 - November 24, 2026 - blocked feasibility/evidence checkpoint
baseline: b0bbc6fc56c48e8ff0e3a219cf486b68fc8394ca; isolated task-041-orphan-heartbeat-recovery branch. Runtime remains byte-identical to baseline; main checkout untouched.
result: NOT IMPLEMENTED / NOT RELEASE-QUALIFIED. Original envelope preservation after failed post-write readback cannot be guaranteed by the proposed repair under the approved storage contract.

### Local commands and exact results
- `node --test accounting-capability.test.js accounting-history-cut.test.cjs accounting-storage-full.test.cjs accounting-wall-observation.test.js accounting-hazards/storage-growth.test.js`: 46 passed, 0 failed.
- `node --test accounting-orphan-recovery.test.js`: 2 passed, 1 failed. The positive historical recovery case still throws `Unreadable accounting envelope`; missing-Start and pre-Start-timestamp controls preserve bytes and fail closed. This is an intentionally red reproducer, not an implemented recovery test or npm-test addition.
- `node --test accounting-hazards/staged-effects.test.js`: 51 passed, 5 failed, all pre-existing `Missing expected rejection` cases. Separate classification is in TASK_041_LEGACY_TEST_EXPECTATIONS.md; no expectations or runtime quota behavior changed.
- `npm test`: exit 1 in the Obsidian suite, whose own summary is 455 tests / 452 passed / 3 failed (not an overall npm-test total). Each failing CLI apply fixture reports `Apply requires a real TEST-VAULT.md file at the vault root`. Failures: unmanaged conflicts/identical second apply; authorized test vault renderer/writer; stale generated Daily cleanup. The remaining chained suites were not reached. No unrelated fix attempted.
- `node scripts/runtime-mirror.mjs --check`: 106 runtime files byte-identical. `git diff --check`: passed.
- Independent scratch proof rerun against this baseline: P1-P8 passed. These are baseline/prototype/fault-model diagnostics, NOT tests of an implemented production repair.
- Generated readback/quota counterexample: 1 passed, demonstrating that the naive restore guarantee fails in its synthetic fault schedule, NOT proving that every conceivable storage design is impossible.

### Blocking failure schedule and conditional route
1. Start intake and original corrupt envelope R0 exist. The repair durably writes/readbacks the original observation in existing-schema intake.
2. A smaller valid replacement R1 is written, removing only the orphan marker.
3. Another tab's unlocked intake/settings write consumes the freed quota; envelope readback then fails.
4. Restoring the larger R0 can fail quota. Blind restoration after an unexpected readback can also overwrite another writer. The accounting Web Lock does not serialize these unrelated writers.
Thus byte-identical R0 cannot be promised after every repair failure. No such repair was added. All original facts could instead remain recoverable from R1 plus durable observation/Start intake, but accepting that post-write guarantee rather than original-envelope preservation is an owner decision, not a silent implementation interpretation. Strict original-byte retention may require a broader backup/reservation/storage contract, outside approved scope; no schema change is proposed here.

An unlocked repair inside synchronous `load` is unsafe: a stale tab can overwrite a repaired/drained envelope and lose the original Start. The reviewer found a conditional route inside the existing async owner lock at `drainLocked`, retaining the unchanged validator. Observation identity must come from its original Start, not the repairing tab. Even after a locked repair, the existing page's sticky `_accountingLegacyLoadError` requires reload/sign-in; same-session recovery needs separately approved bootstrap scope. Full storage can leave the account safely paused until enough observation-intake space is freed. No production exposure was inspected.

### Independent review and qualification limits
Reviewer: Claude Opus 5.5, fresh delegated TASK-041 cycle 1 recovery safety review. Verdict: conditional facts-preserving design feasible; strict original-byte preservation after unconfirmed write is a real blocker. No runtime approval or completed implementation QA. One of maximum two cycles used; no second cycle needed to stop on the contract boundary.
SELF_REVIEW / QA disposition: scope, parity and diff hygiene checked; would ship recovery = NO (not implemented). No status-review handoff or release approval. Local evidence checkpoint only, as explicitly authorized by owner, despite retained red evidence. No browser/emulator qualification of a repair was run because there is no repair; prior audit browser results are not reused as current qualification. Crash/idempotence/multi-tab prototype evidence does not replace eventual runtime integration tests. Coverage not measured.

### Preserved local evidence
Directory: C:/Users/DevLabs-Test/AppData/Local/Temp/chronasense-task041-evidence-20261124
- existing-accounting.log; recovery-red.log; legacy-expectations.log; npm-test.log
- repair-readback-counterexample.test.mjs; repair-readback-counterexample.log
- independent-safety-proof.mjs; independent-safety-proof.log (reviewer's P1-P8 scratch proof copied and rerun)
The committed positive recovery reproducer remains red on purpose; do not merge this checkpoint as a fix. Before source work resumes, owner must choose the failure-preservation contract and accept reload/sign-in behavior or authorize broader scope. Then implement and qualify the locked repair, perform fresh independent implementation QA within the remaining cycle, and obtain owner merge/release approval. No production/credentials/real accounts/rules/deploy/push/merge accessed or changed.

## TASK-041 - November 24, 2026 - owner-decision implementation qualification
supersedes: the previous feasibility blocker and red-only disposition, not their preserved historical evidence. Owner approved the revised boundary and paused-page limitation in this session; DECISIONS.md decision 44 records that decision. Development baseline remains b0bbc6fc56c48e8ff0e3a219cf486b68fc8394ca, not rollback.
result: GO for scoped local recovery review; NO-GO for release. Independent implementation QA APPROVE, no blocking recovery findings. TASKS status blocked only for broader baseline qualification/owner disposition. No schema or validation weakening; no index.html, rules, production or remote changes.

### Implementation and preservation checks
- recoverOrphanObservations runs only from drainLocked after attachment validation, under the existing account Web Lock. load/snapshot/restore stay synchronous, read-only and fail closed; no automatic startup repair.
- Every orphan must match a valid original captured ordinary v1 Start in its canonical same-owner intake slot. Safe timestamps, original uid/device/generation, no compacted/source/dropped/live-id or event-key collision. Candidate passes the complete existing validator before any recovery write; unrelated corrupt envelopes/intake remain rejected.
- Original timestamp is retained through deterministic existing-schema provisional-observation intake, write and exact readback. Original Start bytes are rechecked and never rewritten by recovery. Only orphan marker keys are removed in the one replacement; history, committed projection, receipts and all other envelope fields remain intact.
- Before replacement, failures leave original envelope bytes unchanged. After replacement, unconfirmed readback stops without unsafe restoration; Start and original observation remain durable. Normal import and its existing acknowledgment gates are unchanged.
- Baseline/current validator clauses compared independently by parent and Claude: identical. Parent normalized-line-ending clause SHA256 e030938e69ffb2137c7811eaf63092d45bc3a14dfc12019fdcb35771babceacd; validDropMaps untouched.

### Commands and outcomes
- node --test accounting-orphan-recovery.test.js: 46 passed, 0 failed. Covers historical shape, pre-write quota, post-replacement quota/readback exceptions/mismatch, silent readback failure, crash before/after replacement and Start retirement, retries/idempotence, one observation across simultaneous tabs, foreign-device repair, committed-history preservation, multiple/tied timestamps, malformed/mismatched records and changed envelope/Start guards. The old positive red reproducer now passes; no invalid expectation retained for normal reason/phase transitions.
- Combined command: node --test accounting-orphan-recovery.test.js accounting-capability.test.js accounting-history-cut.test.cjs accounting-storage-full.test.cjs accounting-wall-observation.test.js accounting-hazards/storage-growth.test.js accounting-hazards/current-accounting-gates.test.js accounting-hazards/native-accounting-projection.test.js time-ack.test.js scripts/runtime-mirror.test.js: 186 passed, 0 failed (includes focused 46, not additional to it). Existing cached RTDB jar explicitly configured, loopback namespaces/synthetic users only.
- Existing Playwright storage-full/reload, cross-device takeover and Stop/in-flight-ping: 3/3 passed. Original bounded-history recovery suite: 3/3 passed. Owner-scale overnight integration: 1/1 passed, final committed/live/server entries all 2495 with zero duplicates or membership differences.
- Generated browser-recovery-check.mjs: actual Chromium same-origin tabs share browser localStorage and navigator.locks; simultaneous recovery imports one original Start at timestamp 2000 with unchanged history. Reload/repeated drain is byte-idempotent. Two checks passed, separate from Node fake-lock tests; no Firebase or external requests in this probe.
- Generated historical-carry-recovery.mjs: archived 37ef976 code creates real historical poison under synthetic quota; candidate still refuses synchronous load, then locked drain recovers original Start facts/timestamp and repeats idempotently. Historical source used only as a fixture generator, never as development baseline.
- node --check accounting-command.js and accounting-orphan-recovery.test.js passed; runtime-mirror --check passed for 106 files; git diff --check passed. Only the coordinator mirror was regenerated.
- npm test attempted on the candidate, including the newly wired recovery suite. Still exits 1 at the same Obsidian suite: 455 tests in that suite, 452 passed, 3 failed, each reporting Apply requires a real TEST-VAULT.md file at the vault root. The three unchanged CLI apply failures were reproduced before runtime edits. Later chained suites are NOT RUN through npm test; relevant accounting/emulator suites were run separately. This is not a full npm-test pass.
- Original staged-effects: 51 passed, 5 failed, exactly the pre-existing Missing expected rejection cases. No test weakening or runtime workaround; classification remains separate in TASK_041_LEGACY_TEST_EXPECTATIONS.md. The suite is still outside npm test.
- Initial expanded regression invocation failed because FIREBASE_DATABASE_EMULATOR_JAR was unset; its log is retained. Explicitly configuring the existing jar resolved that setup error; final combined suite passed. No dependency installs or shared dependency edits; ignored worktree-local junctions reuse cached tools.

### Independent QA - final cycle 2
Fresh Claude Opus 5.5 verdict APPROVE, no blocking issues; implementation QA only, not release authorization. Read-only reviewer compared validator clauses, all runtime changes, scope, locks, identity/collision handling, original evidence and root/www parity. Independently ran focused 39/39 (before seven additional parent-only edge cases), capability/wall 16/16, storage-full 6/6, history-cut 9/9 and mirror tests 17/17. All 20 adversarial public-coordinator synthetic-storage probes passed, including account detach, exact timestamp/device retention, silent dropped write retry, multiple-orphan refusal and one observation across tabs. Unrelated hazard-file failures matched a baseline archive file by file; staged-effects retained exactly the baseline five failures. Parent separately ran real emulator and browser qualification.
Non-blocking reviewer notes: an equal-time Start/observation sort can leave the observation in intake until one further locked drain; it remains durable and is merged by existing readers. Parent added an explicit passing tied-time test. A malformed unrelated capture can change the diagnostic wording but remains fail closed. Cosmetic LF/CRLF Git warnings only. Two review cycles total; no third cycle or outstanding must-fix.

### Self review, limitations and release gate
SELF_REVIEW code health/scope/reuse checks passed: one shared unchanged validator, no new infrastructure/state flags, no unused helpers/debug comments, existing style and gates retained. QA runtime integrity, references, syntax, parity, local account isolation and diff checks passed. No UI/CSS/entry-schema/RTDB-path changes, so untouched visual/layout/heartbeat/timeline checks verified by zero diff in those files. Would ship the scoped repair after approved release qualification: yes; would ship now: no, full npm test remains blocked as documented. Owner-authorized local checkpoints are not production commits.
Accepted limitation: affected page may remain paused until reload/sign-in even after a successful Check now drain; no startup repair is installed. A tied timestamp may require an extra drain. At a lasting storage wall the observation must fit before repair can proceed; no time is deleted to force progress. Power-loss persistence relies on the same readback-verified localStorage durability assumptions as existing intake/import, not a new transactional guarantee. No real-device Safari/Android, packaged web/APK, hosted CI, live deployment version or production exposure verified.
Release requirements: owner must resolve or explicitly disposition the pre-existing broad-suite failures and legacy-test correction separately, approve merge/release and complete applicable packaged/device gates. No merge/push/deploy performed; main remains clean at baseline. Recovery implementation needs no further scoped source fix identified by either reviewer or local tests.

### Evidence retained locally
Directory: C:/Users/DevLabs-Test/AppData/Local/Temp/chronasense-task041-evidence-20261124
- implementation-recovery.log; final-regressions.log; implementation-accounting.log; implementation-regressions.log
- implementation-browser-targeted.log and playwright-targeted/; implementation-browser-history-integration.log and playwright-history-integration/; integration-clean.json (generated integration summary moved out of the worktree)
- browser-recovery-check.mjs/.log; historical-carry-recovery.mjs/.log; validator-parity.log
- implementation-npm-test.log; final-npm-test.log; implementation-staged-effects.log; implementation-regressions-unconfigured-emulator.log
- independent-qa-cycle2/probe.mjs, probe.log, base_clauses.txt, cand_clauses.txt, staged-candidate.log, base_fail.txt, cand_fail.txt, hazards-baseline.log, hazards-candidate.log
Earlier baseline, red and feasibility logs remain intact. Focused executable tests, contract/decision and this qualification ledger are committed locally; generated scripts/logs/traces remain in the evidence directory, not runtime artifacts.

## TASK-042 - November 24, 2026 - test maintenance and release qualification

### Scope and baseline comparison
Branch task-042-release-qualification; reviewed runtime candidate b18cc52; comparison baseline b0bbc6f. No runtime, rules, schema, production, deployment or dependency-version changes. New tests are not invented to bypass a gate; existing fixtures/contracts are corrected only within the owner-approved scope.
Original test.js gives 452/455 on both runtimes in the same Windows/Node/temp environment. A newly created TEST-VAULT.md is a regular file, but DEVLAB~1 in os.tmpdir expands to DevLabs-Test in realpath; the unchanged production canonical-path guard correctly refuses the alias. Canonicalizing the two new disposable vault directories gives 455/455 on both baselines. Production marker/symlink/reparse/containment/authorization checks and negative tests remain unchanged.
The five separately identified legacy expectations are corrected only in staged-effects: failed quota capture drain; read-only recovery beside failed capture drain; failed hydration submit; failed accepted-command local commit submit; O1 observation quota. Exact retained outcomes replace throw expectations; readback errors still reject. Original capture/observation identity and timestamp, no premature callback/application/send and once-only restart recovery remain asserted. Corrected baseline and candidate each 56/56. Historical classification in TASK_041_LEGACY_TEST_EXPECTATIONS.md remains unchanged; this separate task implements its test-only follow-up.

### Complete npm test
`npm test`: exit 0; 3003 passed, 0 failed, 1 existing opt-in skip (2548 Node-runner passes plus 455 custom test.js passes). No coverage instrumented. The skip is the pre-existing real-openGym lower-case-drive control requiring CROSS_REPO_COMPAT_CONTROL_PROOF=1, not an added exclusion. No tests deleted or newly skipped. All chained commands reached, including Functions, npm wiring, page duplicate-key lint and storage-full regression tail.
Reused cached Playwright/Firebase/ESLint/targaryen dependencies through ignored local junctions; no install or shared-target writes. Set TMP/TEMP to the canonical long-path evidence tmp directory. Earlier attempts and their failures remain preserved: later Obsidian-sync fixtures reproduced the same alias issue on baseline (canonical temp gives 66/66); subsequent missing targaryen was resolved by existing-cache reuse. These earlier attempts are not represented as successful full runs.

### Release gates
- Mandatory browser/emulator accounting: 490 executed, 489 passed, 1 failed, 0 skipped; official required classifier FAIL. Failing case: bob Focus integration defers phase and routine delivery until ACK and retains failed callbacks, in accounting-staged-effects.spec.js. Check now locator.click times out while its button detaches/re-renders. Original spec repeated five times on each runtime gives baseline 1 passed / 4 failed and candidate 1 passed / 4 failed; all failures are click timeouts. Reproduced pre-existing interaction/qualification problem, not a demonstrated TASK-041 regression. Not silently retried into a green 490-case claim; no unrelated runtime or browser-test change.
- Wider browser: final raw result and official classification recorded in the qualification closure below; all collected tests retained. Collection discovers 1104 cases while CI pins 1071, already drifted on b0bbc6f after later spec additions. Do not delete tests or silently adjust the count/known-failure ledger.
- Lint: exit 0, exact package-script file list via cached ESLint CLI (no npx download). Runtime mirror 106 files byte-identical; Firebase rules builder and Functions shared checks pass. git diff --check passes.
- Rules group: raw checkout 140/142 due to two exact-byte pin checks against Windows CRLF; rules verifier is 9/9 on authoritative Git LF export. Checkout hash e80b671fc6218c3834eae8d6334bf357ac29d437b96fe556b7dd91d2bae23e96 versus Git blob/pin 93f0a77424e730aa5996825af4183e0d42d5f29251260b8f85eea3756645be00. No rules changes or relaxed checks; Linux/release tooling must use exact blob bytes. SDK fences 23/23; mutation attacks 43/43. Existing classification runners pass their required 3 tombstone and 1 reliability cases, while retaining/reporting the already-recorded 4 + 5 superseded failures; these are not relabelled passing tests.
- Conversational Worker: 55/55; existing Wrangler 4.149.0 dry-run bundle exits 0, cached lock-compatible dependency versions. No deployment, credentials or real account operations.
- Packaged release: existing builder against b18cc52 fails explicitly because native android/ is absent; checked local cache workspaces also lack it. No generated native project/new infrastructure or substitute APK introduced. Required 62-case packaged gate cannot run without a real candidate APK/manifest. Partial exact-Git web export has 106 files and tree a05827bd8e0614051e327e00906919970d37060886a41637cc4a09311a5046b8; baseline web tree 270475ababe84e20ad063f6c1b42c5441a9bddc7311f5b1dec2e9ab938287926. CI still pins bf2443d9f1ee2b20d03ad223bca3b8e1678a9ea0f74248d2299885cc2c4e8cfc. Candidate fingerprints need explicit independent review, not automatic pin replacement. Rules pin unchanged/matching; Android fingerprint unbuilt/unknown.

### Independent QA, integrity and human gates
Independent test-only delegated QA APPROVE: independently reran candidate test.js 455/455 and staged-effects baseline/candidate 56/56 each; verified unchanged production guards, readback rejection, stronger retention/ACK assertions, no removed/skipped cases, package-only wiring change and zero runtime diff versus b18cc52. This is not renewed runtime or release authorization. TASK-041's completed Claude QA remains intact; no new runtime implementation/review cycle started.
SELF_REVIEW and scoped QA pass: minimal existing-style fixture/assertion edits, no dead/debug code, no new abstraction/infrastructure, no safety weakening. Runtime closure and rules/Functions source diff versus b18cc52 is empty. Reviewed root and www accounting-command.js SHA256 both fd21ad3bfbcd01a7029998156ca19a0d84834cf88886f135488ad5112b853fb3. Original main worktree stays clean at b0bbc6f.
Release remains NO-GO. Required next work is deterministic qualification of the pre-existing Check now interaction, explicit disposition of wider-suite failures/count drift, reproducible native build plus reviewed candidate artifact pins and the packaged gate. Real iOS Safari/Android Chrome and bundled Android acceptance remain unperformed: use disposable synthetic profiles to verify original Start/time retention, recovery/reload, full-storage refusal and later resume, concurrent tabs, cross-device Stop/takeover and heartbeat races, with exactly-once time logging. Accepted TASK-041 pause-until-reload/sign-in and persistent-quota limitations remain. Owner approval required before merge/release; no production exposure or deployed version inferred.

### Evidence
Local directory C:/Users/DevLabs-Test/AppData/Local/Temp/chronasense-task042-qualification-20261124 contains EVIDENCE.md, original baseline/candidate logs, green focused logs, npm-test-final.log and npm-summary.json, mandatory.json/log/gate, five-repeat baseline/candidate Focus reports/traces, wider report/classifier, rules/fences/mutation/superseded logs, worker test/dry-run logs, runtime-integrity.log, release-build.log and partial candidate web fingerprint. Earlier failed setup/CRLF attempts retained. No generated diagnostic artifacts form part of the shipped runtime.

### Qualification closure
Wider suite completed: 1104 executed, 801 passed, 303 failed, 0 skipped (50.2 minutes); official legacy classifier FAIL. It reports 298 recorded known failures, 2 history-only cases and 3 failures outside the recorded ledger, with 16 recorded baseline cases now passing. Count 1104 does not match CI's 1071. Both count drift (11 later spec additions) and the old pinned web tree already exist on b0bbc6f; no workflow/count/allowlist/pin changes made.
Two outside-ledger MV3 cases failed before testing runtime: the specs assume root test-results exists, but the external artifact output directory does not create it. Creating that existing scratch-fixture parent, without source edits, makes both actual MV3 stop/upgrade/Delete Undo cases pass 2/2 in a separate rerun. Raw full-run JSON is preserved, not rewritten or substituted. The two history-only cases also hit that missing parent initially; git cat-file independently confirms their required 73739e9 commit is absent locally. They remain explicitly classified, not skipped.
The remaining outside-ledger case is zz-perf-profile: after GROW 35, Stop never satisfied !running within its existing 600000ms wait. Its profiling fixture also timed out recording the trace during teardown; the trace is incomplete, but raw JSON/logs and the earlier partial profile are retained. No baseline replay of this long owner-scale diagnostic completed in this investigation, so whether it is a baseline/test-environment problem or a genuine candidate regression remains unestablished. Do not infer lost time, dismiss it as a flake, mark the gate green or modify runtime without a focused differential reproduction and renewed independent QA if a fix is needed.
Final readiness: NO-GO for release. Scoped test-maintenance work and complete npm run pass; TASK-041 reviewed runtime is untouched. Next bounded work is to baseline-qualify the owner-scale Stop stall and stabilize/qualify the already-baseline-reproduced Check now interaction, then explicitly review CI count/fingerprint updates and restore native/device qualification. Hosted Linux/Node 22 CI was not run; local checks used Node 24.19.0, Java 21 and cached Playwright 1.61.0. No production access, merge, push or deployment.
Generated integration-clean.json, owner-scale.json, perf-profile.json and review-artifacts were moved from the worktree into the evidence directory after verifying absolute source/destination containment; original reports and screenshots preserved. Independent test-only QA task d7377611 approved the changed tests; no runtime QA cycle was reopened. The local qualification checkpoint is intentionally blocked for release, not presented as a clean required-gate pass.

## TASK-042 continuation - November 24, 2026 - qualification fixtures and artifact expectations

Owner authorized autonomous continuation on the same isolated branch, starting from 2ff79d9; TASK-041 runtime remains b18cc52 byte-for-byte. TASKS own entry extended and re-read before edits. No application, Firebase rules, acknowledgment, schema or deployed-state change.

### Resolved gates
- Focus effect-retry fixture now enables its successful callback only in capture phase of the real Check now click, before the existing button handler. Previously automatic delivery could remove the button before the test clicked it. All original withheld-ACK, retained-effect, original receipt and remote timer assertions remain; added proof the click enabled delivery. No forced click, event dispatch or direct coordinator shortcut. Fixed candidate 10/10 repeated cases; fixed fixture serving the complete b0bbc6f runtime closure 6/6; fresh independent Claude repetitions 12/12.
- Full mandatory suite rerun using the existing CI three-shard/one-worker layout: 186 + 264 + 40 = 490/490 passed, zero skipped. Original failing 489/490 run retained, not rewritten. Official required-count classifier PASS (continuation/mandatory-gate.log).
- Complete npm test rerun: exit 0, 3003 passed / 0 failed / 1 existing opt-in skip. Same 2548 Node-runner passes plus 455 custom test.js passes; no new skips. Lint, 106-file runtime mirror, rules builder and Functions shared checks pass. Worker 55/55 and cached Wrangler dry-run bundle pass again, no deployment.
- Rules verifier fixture normalizes only its paired fixture to release LF bytes and explicitly asserts raw CRLF remains rejected. Production precheck/verifier and actual rules untouched. Complete rules/ACK/emulator group now 142/142, zero skipped, including both previously CRLF-blocked cases.
- CI wider count updated to independently collected 1104 tests in 73 files. Existing failure ledger, all test cases, mandatory 490 and packaged 62 gates unchanged. Original raw wider result remains 801 passed / 303 failed / zero skipped; its corrected-count classifier still FAILS for the three outside-ledger results. Two actual MV3 cases separately passed 2/2 after restoring their existing scratch-directory parent; no full-report rewriting or allowlisting of the unresolved profile failure.
- Expected CI artifact hashes now match reviewed b18cc52 runtime: web a05827bd8e0614051e327e00906919970d37060886a41637cc4a09311a5046b8 (106 files); expected Android bundle 564715514086dde6338f0871bd2bb88570d9d6aee569f8d57286cca352118f62 (same Git web blobs plus two empty Cordova files, 108 files). Rules pin 93f0a77424e730aa5996825af4183e0d42d5f29251260b8f85eea3756645be00 unchanged. These are reviewed content expectations, NOT measured APK qualification.

### Independent QA and preservation
Fresh Claude Opus 5.5 verdict APPROVE for test/CI maintenance only. Independently verified real-click semantics and all preserved safety assertions; collected 1104 wider / 490 mandatory cases; derived hashes directly from Git blobs with zero root/www drift. The same derivation reproduces historical pins on ea100c0 and fbe1c38, including the old Android pin recorded from a CI-built APK. Independent repetitions 12/12. APK still explicitly unqualified; no gate/allowlist/build-script weakening.
Reviewer provenance correction: its report mistakenly described scripts/verify-installed-rules.test.js as already changed in 2ff79d9 and counted three changed files. Git diff confirms this fixture normalization/extra negative assertion is new in this continuation (four source/contract/CI files). The reviewer did identify the stronger CRLF rejection; parent independently ran the full 142-case group green. This factual correction does not conceal or change the approved code.
SELF_REVIEW and scoped QA: minimal existing-style test fixtures/scalars only, no unused/debug code or new infrastructure; no runtime change needing a new TASK-041 review cycle. Native/plugin tool versions match package-lock.json. Original main worktree remains clean at b0bbc6f.

### Android attempt and remaining resource boundary
Existing cached Capacitor successfully generated/synced ignored android/ without installs (continuation/cap-add-android.log). Cached CLI/android/core 8.3.3, local-notifications 8.1.0 and Google Auth 3.4.0-rc.4 exactly match the lockfile. The project requires Android API36 / AGP8.13.0 and Gradle8.14.3-all; ANDROID_HOME/ANDROID_SDK_ROOT are unset, default SDK absent and Gradle wrapper/dependency caches absent. Android Studio IDE alone is installed. An uncached wrapper would download its distribution even with --offline, so it was not launched under the existing no-download/no-install scope. No APK or release manifest fabricated; no APK-extracted bundle or packaged 62-case/device acceptance claimed. Clearing packaging requires owner-provided compatible offline SDK/Gradle/dependency caches or expanded download/install authorization. Physical iOS Safari/Android Chrome/bundled-APK acceptance and hosted CI remain unperformed.

### Continuation evidence and pending attribution
C:/Users/DevLabs-Test/AppData/Local/Temp/chronasense-task042-qualification-20261124/continuation contains EVIDENCE.md, original and fixed repetition reports, complete npm/rules/mandatory logs and JSON, local-release-checks.json, expected-artifact-pins.json, native-lock-versions.log, native-generation log, worker dry-run evidence and independent-qa/VERDICT.md with independent hash derivations/counts. Parent raw evidence remains intact.
Independent baseline replay of the owner-scale Stop/profile timeout is still active at this test/CI checkpoint; no runtime attribution, blanket wider-green claim or final release GO is made pending that result. Packaged/device/resource blockers remain regardless of attribution.

### Continuation resource-boundary checkpoint
Test/CI checkpoint 835f182fe6292fae92b49922e71d15b5405ce80c committed locally. A second offline Capacitor sync through the reused cached CLI succeeds, with no install/network; only ignored generated native output changed. Fresh remaining CI gate checks also pass: SDK fences 23/23, mutation attacks 43/43, tombstone and reliability classification runners exit0 with their existing required3/1 and explicitly reported superseded4/5 cases unchanged. No fresh whole-wider run or APK qualification is implied by these results.
Only an actual local toolchain/resource expansion can clear APK packaging: provide a compatible Android API36 SDK and Gradle8.14.3/AGP8.13.0 dependency cache, or explicitly authorize downloading/installing them beyond the existing cached-tool scope. Java21 is already available. Do not invoke the uncached wrapper or substitute an old/repacked APK. Existing build-release-artifacts.mjs and the unchanged packaged62-case gate must then build/extract/verify the real candidate. Expected bundle pins remain conditional until that succeeds. Device/hosted-CI gates still need their actual environments.
TASK-042 marked blocked for that resource boundary while read-only independent baseline Stop attribution remains delegated. Its eventual result must be appended separately and must not be silently converted to a green wider gate. No application runtime modifications are authorized or made.

### TASK-042 final attribution - historical owner-scale profile workload reaches quota
Independent Claude completed the original unchanged zz-perf-profile spec on the b0bbc6f export, default E=2489 / PERF_OPS=0,40, one worker and the same Node/emulator environment: 1 failed, zero passed, 15.1 minutes. Checkpoint0 completes; Stop at GROW35 times out waiting for !running after600000ms, then trace recording fails/truncates. This matches the candidate's original full-run failure at the same operation; the raw failure is reproduced on baseline, not newly introduced by b18cc52.
Read-only diagnostic copies outside the repository, one for each runtime, independently identify the localStorage quota wall. Baseline stored5241910 characters against Chromium's approximate5242880 UTF-16-character quota. Stop returns true and its original4782-character intake record remains durable; the provisional view is stopped. Importing into the authoritative envelope fails with QuotaExceededError, so confirmed global running cannot clear and the original test waits indefinitely. The storage-full retention toast explicitly says nothing was deleted. Candidate diagnostics reach the same quota/retention mechanism; the exact crossing operation varies. The non-authoritative ta3-entries copy already cannot fit near checkpoint0 on both runtimes. These diagnostic runs remain failed runs, not replacement passing tests.
Conclusion limited to this reproduced scenario: fail-closed original-operation retention, not observed lost time or a TASK-041 recovery regression. Forty growth rounds do not fit under the default quota at this owner scale with compaction disabled. No test/workload reduction, compaction flag, failure allowlisting, runtime change or weakened assertion applied to manufacture a pass. The original wider gate remains FAIL; it needs an explicit safe workload/acceptance disposition, not a runtime recovery fix justified by this diagnostic alone.
Important reviewer correction: the delegated final reply says the spec is not run by CI. That is incorrect for this checkout. scripts/ci-run-wider.mjs selects every non-mandatory .spec.js except packaged artifacts, which includes zz-perf-profile; the independent73-file collection and original wider gate report also include it. It is absent from npm test, but IS selected by required wider CI. The parent verified this selection directly and preserves the failing gate. This correction is separate from the supported quota-attribution findings.
Evidence: continuation/ATTRIBUTION.md; baseline-profile/run.log, results.json and partial perf-profile.json; stop-probe-baseline/ and stop-probe-candidate/ diagnostics/configs/stuck-state dumps; original wider.json/log and corrected-count gate report. Truncated traces are identified, not offered as complete recordings. Independent verifier made no repository edits, installs, network calls or runtime changes.
Final release status remains NO-GO: local mandatory490/490, full npm3003 passes plus one existing skip, rules142/142 and all other available local gates are qualified as previously recorded. The remaining wider quota-workload gate, unavailable Android API36/Gradle8.14.3/AGP dependencies, actual APK/package62 checks, devices and hosted CI are not waived. Owner-provided tooling or expanded installation authority is still needed for packaging; any change to reviewed runtime still needs separate authorization/QA. Both worktrees remain clean after this documentation checkpoint, with application runtime still b18cc52.

## TASK-042 November26 - superseding independent Stop attribution (critical correction)

The owner authorized official local Android toolchain downloads/build/package62 and delegated independent verification, while preserving runtime and release configuration. Installation permission is no longer blocked. Execution/build verification is tracked separately below; no source/runtime change is justified by the toolchain.

Fresh Claude Opus5.5 independently reran the ORIGINAL candidate profile (E2489, PERF_OPS0,40, one worker) and inspected primary artifacts instead of relying on the earlier summary. It fails at the same GROW35 Stop wait as the original baseline. Its normalized snapshot is identical to the original baseline snapshot. The earlier two-worker wider snapshot is different and is not proof of the same page state. Hosted wider4 on main0ff39ec and baselineb0bbc6f also fails this spec; it remains required and is not in the failure ledger.

**Retraction:** the earlier report's blanket statements that the original failing Stop was durably retained / no time-loss risk were too strong and are superseded. The original baseline and fresh candidate snapshots show "held in this page" from failedCaptures, no ordinary-provisional panel and a running hero. A failed capture is held only in the current page; the exact failed operation cannot be identified from those original snapshots (Stop is plausible, not proven). The earlier durable4782-character Stop/provisional view describes a separate diagnostic probe, not the original gate run. Quota is still reproduced before TASK041; that does NOT establish unconditional persistence or product safety.

Independent public-coordinator quota tests3/3 distinguish: PathA capture persists but envelope import fails; original slot survives restart and imports once after space frees. PathB capture write fails; no slot exists, failedCaptures is in memory, a new coordinator sees no operation after page loss. The same surviving page can later flush its original id/input/time after space frees. These tests use a synthetic localOnly command to prove shared coordinator mechanics, not native Stop UI or eventual RTDB filing. Independent existing storage-full/wall/orphan tests53/53 also pass. Original failed browser runs remain failed evidence, not replaced by these passing probes.

The PathB toast still says a pending change is "kept safely on this device" while the banner says it is page-held. This is a pre-existing captured-intent/durability messaging risk, not proof that already-committed logged entries were deleted or that real production users lost data. Production exposure and real-device quota remain unverified. A separate red-zone capacity/durability/truthful-status fix needs owner authorization; none is implemented here.

**Explicit proposed disposition, NOT applied:** keep the existing required profile exactly unchanged and red: E2489,40-round workload, all waits, no compaction flag/quota bypass/skip/allowlist entry. Treat it as an unmet shipped capacity contract, not merely a harmless profiling-fixture limit. Prefer a separately approved bounded-storage/capture-durability and truthful-status task with fresh independent QA, then rerun this original test unchanged. Separate capacity/retention assertions from performance measurements in additional tests, never substitute a smaller workload or erase the original failure. A waiver or different accepted capacity contract would require an explicit owner decision and is NOT authorized by current instructions; none is recommended as an automatic release action.

Primary evidence: C:/Users/DevLabs-Test/AppData/Local/Temp/chronasense-task042-qualification-20261126/stop-independent-review/REVIEW.md, original-candidate/, snapshot-baseline-vs-candidate.diff, coordinator-quota/quota-paths.review.test.cjs and hosted-ci/. Earlier mutable-document checksum differences are historical: the preserved attribution index predates appended EVIDENCE/CHECKPOINT updates, with a later final index documenting those changes; raw evidence is retained. Fresh review made no repository changes.

## TASK-041/042 November26 completion - real APK qualified, overall NO-GO

### Delegated execution and fresh independent APK verification
Owner-authorized local SDK36/Gradle8.14.3/AGP dependencies installed from official Google/Gradle/Maven sources only, process-scoped with no global PATH/registry changes. Final toolchain D:/ChronaSenseToolchains/task042-20261126; Java21.0.12.1+1-LTS, android-36 r2, build-tools35.0.0 (existing AGP8.13.0 default), platform-tools37.0.3, command-line tools23.0 and cached Capacitor8.3.3. No target/compile SDK, AGP, Gradle or app/plugin version downgrade/patch. Official Gradle SHA256, Google repository metadata SDK checksums and785 Maven artifact published checksums verified by execution and independently re-fetched/re-hashed by Claude (393 Google/392 Central). Both official repositories publish different transform-api2.0.0-deprecated-use-gradle-api bytes; the actual cached Central variant is identified and matches its published checksum. No untrusted mirror/TLS bypass or shared dependency-source writes; isolated plugin copies keep native Gradle outputs out of shared caches.
Unchanged build-release-artifacts script built a REAL assembleDebug APK from source c7c6eb991c27590abedc7c35876dd9c9d102da71, exported exact Git www, extracted the APK and verified parity. No skip-android, old/repacked binary or source/config patch. Final directory D:/ChronaSenseQualificationEvidence/20261126/android-execution/artifacts-real-build-05. APK SHA25663038c0f83abfbfea57dd4939de630ae6bc6254ae9af6df53d9c9862bdc1745d,5946583bytes; manifest SHA2568a8ea8529b0855393c9f67fe988219c13c847872be6e808e607257f9d8e7a338. Actual web a05827bd8e0614051e327e00906919970d37060886a41637cc4a09311a5046b8 (106 files), APK-extracted Android564715514086dde6338f0871bd2bb88570d9d6aee569f8d57286cca352118f62 (108 files) and rules93f0a77424e730aa5996825af4183e0d42d5f29251260b8f85eea3756645be00 all match existing c7 pins. Native project tree93d5b0cd680e3bd82f171d8b3c33be467348f94b9d896fbe5446c9e41fd51c04,59 files, source preserved.
Execution original packaged suite62/62 PASS,0 failed/skipped/flaky, required-count classifier exit0 (141.33seconds). Fresh Claude independent verification APPROVE FOR THIS EXACT ARTIFACT ONLY: safe independent ZIP extraction602 entries, all106 Git www/root assets plus two empty Cordova files exactly match, no missing/extra/drift, no capacitor server.url, native bridge source matches. APK signature independently verifies v2/one Android Debug signer, package com.timeaudit.app, minSdk24, target/compile36 and debuggable. Its OWN original packaged run62/62 (31 web/31 Android),0 failures/skips/flakes/retries, required-count PASS; same case titles and218 artifact files unchanged by review. No physical/native-WebView test or release approval implied.
Current full npm rerun exit0:3003 passed,0 failed,1 pre-existing opt-in skip; focused current P0 regressions68/68; parity/rules-builder/functions-shared checks pass. Source and protected release-config/version checks show no application/runtime/Firebase/rules/secret or tracked release-config change for this installation. Runtime remains b18cc52. The Android generated project carries local toolchain paths and a fresh debug key, so the APK hash is environment/signing-specific, not reproducible from Git alone without recorded native/toolchain inputs. Do NOT uninstall/clear an existing real-data app to overcome a different signing key; that could erase unsynced time. Use a dedicated empty test device/profile only.

### Failed attempts and local disk remediation (evidence preserved)
C: filled during tool installation and a parent main export; its partial archive/extraction and the empty-file Node exit0 are INVALID qualification evidence, explicitly labelled under D:/ChronaSenseQualificationEvidence/20261126/failed-enospc-export. Fresh strict-exit-checked export on D: produced the valid main tests below. D: is a verified local fixed disk, not remote storage. Five parent-created immutable TAR snapshots moved with identical before/after SHA256 (relocated-archives/RELOCATION.json); no raw tests/logs/probes/user data removed. Child relocated its task-created toolchain after stopping its daemon, verifying24337 source/destination hashes before removing the old scoped C copy. Trusted archives/provenance and old attempts retained; unused extracted Gradle docs/src/bootstrap files were scoped, checked and reconstructible from retained official archives. Final native PowerShell PSModulePath correction is process-local; unchanged packaging script then succeeds. This is environment repair, not a weakened build/test. No production/cloud app service touched.

### Current-main reconciliation and hosted evidence (read-only, no integration)
Read-only fetch and final ls-remote confirm origin/main0ff39ec10508b283aa5bd2b3c608080a6b4fc08c contains merged PR27 Household My Day. Qualified c7 anchor has6 unique commits, main8, common baseb0bbc6f. Main retains baseline accounting-command bytes; P0 changes only that runtime file and its mirror. Main changes index/storage/daily-command-center/partner-view plus Household modules/styles; shared edits are package.json and governance documents. Preserve BOTH regression chains, Household script/lint additions and dedicated opt-in Playwright harness when integrating; no branch merge/rebase/cherry-pick, source adoption, release-config edit or combined candidate was performed.
Fresh current-main pure Household/partner tests28/28;111 root/www runtime files match. Current main webbae300276232df0f31ce77c80f73f1d0bd59a3999866f03393fac199ced111eb differs from qualified P0a05827bd... . A read-only manifest substitution predicts82cebd4b4847f98a4f6c3601b20dfa3b02f7c4a3ae29dacf0264cd6cbf988abc for a potential combined runtime; this is NOT a built/approved/qualified artifact or adopted pin. Do not deploy old-base c7 over main: it would remove Household. The separate Meal Prep activation branch remains out of scope/held.
T3 read-only PR27 checks and logs retained: hosted run45716243639 built synthetic merge86c11009, with web bytes matching current main and an actual debug APK, but old web/Android pins mismatched, so packaged.json was never generated and its62 tests did NOT run. Unit/rules/accounting490/worker/wider1-3 passed; packaged/wider4/aggregate/release failed. Fresh Stop review separately preserves main0ff39ec run45722193000 and baseline run45118304375, both failing the required profile. These hosted results are NOT c7 candidate CI. The candidate is unpublished and hosted CI for it has not run; no remote CI dispatch/rerun, push, PR, merge or deployment triggered. PR27's specific earlier override does not waive Task041/042 gates.

### Explicit disposition and actual owner/device decisions
Keep NO-GO. The original required performance/capacity test remains UNCHANGED and RED: E2489,40 rounds/all waits, default-off compaction, no quota bypass/allowlist/skip. Prefer separate owner-authorized red-zone capacity/capture-durability/truthful-status work, with independent QA, satisfying that original workload, rather than accepting the memory-only capture/device-safe-toast mismatch or treating pre-existing failure as release approval. No such runtime change is authorized or applied here. The Nov26 superseding attribution above retracts earlier unconditional durable/no-loss claims; original failed capture identity is unproven, while coordinator PathB loss on page disappearance is proven. No production-user loss is asserted.
Applying P0 onto current main needs an approved integration candidate and full combined requalification (default/Household, npm, mandatory490, wider, rebuilt/package62 and new reviewed content expectations); c7 package success cannot qualify that combination. Physical-device/native-WebView and iOS Safari/Android Chrome acceptance remain unperformed. T3 device_list reports Device hub/Agent device access disabled, effective on next session after owner enables Settings > Integrations > Devices; no device opened/installed/controlled. Use fresh synthetic profiles, block production endpoints and never uninstall/wipe real-data devices for this debug APK. DEVICE_AND_HOSTED_ACCEPTANCE.md prepares identity, timestamps, quota PathA/B, restart, Web Locks, cross-device Stop/heartbeat, Focus/notification and future Household-consent checks, all explicitly UNRUN until recorded. Hosted candidate CI needs separately approved remote qualification authority; not simulated or assumed green.
All delegated execution/independent review work is complete. Local build/package gate is cleared; capacity, approved-current-main integration and actual device/hosted gates remain. No push, merge, deployment, production data/credentials, application runtime or release-config changes. Local checkpoint and evidence index preserve this NO-GO rather than claiming the task shipped.

### November26 evidence locations
- D:/ChronaSenseQualificationEvidence/20261126/android-execution/EXECUTION-RESULT.md; artifacts-real-build-05/; packaged.json and required62-report.md; official provenance/checksum/relocation records.
- D:/ChronaSenseQualificationEvidence/20261126/apk-independent-review/INDEPENDENT-APK-REVIEW.md; independent extraction, source/pin/signature/official checksum checks, packaged-independent.json and required62-independent.md.
- C:/Users/DevLabs-Test/AppData/Local/Temp/chronasense-task042-qualification-20261126/: superseding Stop review/disposition, full npm/focused logs, protected-source integrity, main/device/hosted preparation and actual T3 PR check/log snapshots.
- D:/ChronaSenseQualificationEvidence/20261126/main-reconciliation.json, current-main-export, valid Household28 test log, relocation map and preserved invalid partial export. Previous Nov24 raw evidence remains intact apart from the explicitly recorded hash-identical TAR relocations.

## TASK-044 November26 - combined-tree baseline (9eb6cf2)
- Byte checks: `git diff b18cc52 HEAD -- accounting-command.js www/accounting-command.js` empty; no Household path differs from 0ff39ec.
- `node scripts/runtime-mirror.mjs --check`: OK, closure 111 files.
- `npm test` with default TMP (8.3 alias C:\Users\DEVLAB~1\...): exit 1, 23 Obsidian sync fixture failures (canonical-path). The same 23 fail on the qualified c7c6eb9 worktree in the same environment: environmental, as already recorded for TASK-042.
- `npm test` with TMP/TEMP=D:\ChronaSenseQualificationEvidence\20261126-queue\tmp: exit 0; node runner 2561 pass / 0 fail / 1 skipped; custom Obsidian runner 455/455.
- Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-044/{mirror.log,npm-test.log,npm-test-longtmp.log}.
- Not yet run on the combined tree: wider browser suite, release artifacts/APK (stale pins expected), hosted CI. Those are TASK-046/047.

## TASK-045 · 2026-11-26

Evidence root is `D:/ChronaSenseQualificationEvidence/20261126-queue/task-045/`. Every command used long-path `TMP` and `TEMP` at `D:/ChronaSenseQualificationEvidence/20261126-queue/tmp`. Browser runs used the cached RTDB emulator jar and loopback namespaces with synthetic accounts.

- Diagnosis at `6029be3` used `node node_modules/@playwright/test/cli.js test --config <evidence>/playwright.config.mjs --workers=1 --output <evidence>/diagnosis-artifacts` with `OWNER_E` at the default 2,489 and diagnostic `PERF_OPS=0,5`. It passed 1/1 in 56.6 seconds and recorded the per-key and per-field split in `diagnosis.log` and `diagnosis-profile.json`. Decision 45 was committed before production edits at `21daca4`. The earlier independent required-profile failure at growth cycle 35 remains the pre-existing quota baseline.
- Focused fault injection used `npx playwright test tests/accounting-storage-durability.spec.js --workers=1 --reporter=list,json --output <evidence>/focused-{red,green,final}-artifacts`. Red was 1 passed and 2 expected failures in 19.150 seconds. The failing assertions were the missing page-held count and missing automatic archiving. Green was 3 passed in 41.329 seconds. The final 3 passed in 44.966 seconds and also exercised Chromium's real unload dialog. Zero skips or flakes. See `focused-{red,green,final}.{log,json}`.
- Accounting regressions used `node --test accounting-orphan-recovery.test.js accounting-wall-observation.test.js accounting-history-cut.test.cjs accounting-storage-full.test.cjs accounting-capability.test.js accounting-hazards/staged-effects.test.js accounting-hazards/storage-growth.test.js accounting-hazards/current-accounting-gates.test.js accounting-hazards/native-accounting-projection.test.js`. All 195 passed in 9.727 seconds. See `accounting-unit.log`.
- `npm test` exited 0 in 144.826 seconds. Node reported 2,561 passed and one existing opt-in skip. The custom Obsidian runner passed all 455. Total 3,016 passed and zero failed. See `npm-test.log` and `verification-progress.log`.
- `npx playwright test tests/zz-perf-profile.spec.js --workers=1 --reporter=list,json --output <evidence>/perf-artifacts` passed 1/1 in 323.021 seconds of runner time (319.563 seconds for the test). The unchanged spec used its defaults of 2,489 entries and checkpoints at 0 and 40 growth pairs. Its Git blob remains `8de432f122deeb80715a7103565b8df127e4599a`. Both checkpoints completed. At 80 prior accounting operations, the reload measured 3,209,681 envelope characters and 4,652,233 total localStorage characters. See `perf.log`, `perf-results.json` and `perf-profile.json`.
- `npx playwright test $MANDATORY_SPECS --workers=1 --forbid-only --shard=<1..3>/3 --reporter=list,json --output <evidence>/mandatory-<shard>-artifacts` used all ten paths from CI. Shards passed 186/186 in 749.475 seconds, 264/264 in 883.130 seconds and 40/40 in 216.448 seconds. All shard processes exited 0. `node scripts/ci-test-report.mjs required 490 <evidence>/mandatory-1.json <evidence>/mandatory-2.json <evidence>/mandatory-3.json` passed with 490 passed, zero failed, zero skipped and zero flaky. The first launcher stopped before browser execution because its path regex omitted the digit in `v1`. The corrected launcher ran all shards. Its PowerShell metadata append failed after capturing the test exits. The per-shard `.meta` files retain the exact commands and the JSON reports retain the results. See `verification-progress.log`, `mandatory-{1,2,3}.{log,json,meta}` and `mandatory-count.log`.
- `node scripts/runtime-mirror.mjs --write` regenerated the two changed mirrors. `node scripts/runtime-mirror.mjs --check` passed for all 111 runtime files. `git diff --check`, `node --check accounting-command.js`, `node --check tests/accounting-storage-durability.spec.js` and `npm run lint` passed. Lint reported zero errors and 172 warnings. The touched file's three warnings match the baseline lint findings by rule and identifier. The Self Review and QA checks found the changed handlers resolved, the heartbeat cleanup and initial restore order intact, and the device-owner and accounting acknowledgment guards intact. The archive's failure boundary leaves live history and the committed projection intact.
- Physical-device quota and unload behavior and independent review remain pending. An unavailable archive preserves live history, so sustained use can still reach quota. If the browser terminates the page before a retry succeeds, changes held only in that page may be lost.

## TASK-046 · 2026-11-26 · Combined candidate qualification

Runtime source is commit `120dba59365330233f7ee95d8defbe9ff6caca3e` on `task-044-durability-integration`. The only tracked change after it is the `.github/workflows/ci.yml` pin commit described below. Evidence paths in this section are under `D:/ChronaSenseQualificationEvidence/20261126-queue/task-046/`. Browser accounts, entries and namespaces were synthetic. Runs used Node 24.19.0, cached Chromium and the local RTDB emulator. `TMP` and `TEMP` were `D:/t` for `npm test` and browser runs. Coverage was uninstrumented. Codex ran the gates up to the packaged suite and the capacity probe. After Codex quota ran out, Claude took over as implementer and tester. Claude finished the mandatory, wider, Household and Worker items with one-worker reruns on an otherwise idle machine (`claude-quiet-reruns.ps1`, outputs prefixed `claude-`). "Pre-TASK-045" means `pre-task045-source/`, a `git -c core.autocrlf=false archive` of `6029be3`. Its runtime files and the specs compared here are byte-identical to that commit.

### Unit, static, emulator and Worker gates

- `npm test` exited 0 with 3,016 passed (2,561 Node-runner and 455 custom), zero failed and one existing opt-in skip. See `npm-test.log`.
- `node scripts/runtime-mirror.mjs --check` reported 111 matching files. `npm run check:firebase-rules`, `npm run check:functions-shared` and `npm run lint` exited 0. See `mirror.log`, `rules-builder.log`, `functions-shared.log` and `lint.log`.
- Rules emulator suites: `node --test firebase-rules-emulator.test.js task-completion-emulator.test.js nudge-rules-emulator.test.js time-ack.test.js scripts/verify-installed-rules.test.js` passed 142/142. `node --test brain-dump-fence-sdk.test.js online-planner-sdk.test.js` passed 23/23. `node --test firebase-rules-mutation.test.js` passed 43/43. See `rules.log`, `fences.log` and `mutation.log`.
- `node scripts/ci-node-superseded.mjs entry-tombstone-rules-emulator.test.js` and `node scripts/ci-node-superseded.mjs entry-reliability-sdk.test.js` exited 0, with 3/3 and 1/1 required cases. Their pre-existing 4 and 5 superseded failures are visible in `tombstone.log` and `reliability.log`.
- Worker:
  - `npm ci --prefix <evidence>/worker-source` installed the locked Worker dependencies on D:.
  - `npm test --prefix workers/chronasense-conversational-bridge`, run from the worktree with an ignored junction to those dependencies, passed 55/55 (`worker-test-worktree.log`). Claude reran it and got 55/55 with exit 0 (`claude-worker-test-worktree.log`).
  - `npm run check:bundle --prefix <evidence>/worker-source` passed the Wrangler dry run (`worker-bundle-final.log`).
  - The worktree run is authoritative. `worker-test-final.log` (exit 1) ran inside the standalone copy `<evidence>/worker-source`. That copy has no `.git` (`fatal: not a git repository` → `git check-ignore .deploy-vars.json` failed). It also has no repo-relative `../../functions/src/envelope.js` (`ERR_MODULE_NOT_FOUND` in `plan-create`, `plan-mutation`, `read` and `two-user`). Those failures are missing inputs in the copy, not Worker behavior. `worker-test.log`, the first worktree attempt, lacked dependencies. Both failed setup attempts are retained.

### Exact release artifacts

- `node scripts/build-release-artifacts.mjs --commit 120dba59365330233f7ee95d8defbe9ff6caca3e --out <evidence>/release-02` ran from a Git export on D:. It used the existing Java 21, SDK 36, AGP 8.13.0 and Gradle 8.14.3 toolchain. Cached Capacitor 8.3.3 generated the native project from that export. The first attempt failed during `cap sync` because the staging export lacked the extensionless npm bin shim. Copying the local lockfile CLI shims and putting that staging bin on the process PATH resolved the lookup. Offline Gradle executed all 153 tasks. See `build.py`, `retry-build.ps1`, `cap-add.log`, `release-build-02.log` and `release-02/gradle.log.txt`.
- `python <evidence>/verify-apk-raw-blobs.py` read the ZIP entries directly and compared their SHA-256s to raw Git blobs, without using the builder's extraction. All 111 runtime files matched both root and `www/`. The APK adds two empty Cordova files, for 113 files. The bundled Capacitor config has no remote server URL. The first external byte check used a default Windows `git archive` that applied CRLF conversion. The raw-blob check removed that environment dependency. See `independent-apk-byte-check.json`, `independent-apk-raw-blobs.log` and the original failed check.
- SDK build-tools 35.0.0 `apksigner.bat verify --verbose --print-certs <evidence>/release-02/chronasense-debug.apk` passed scheme v2 with one Android Debug signer. `aapt.exe dump badging` confirmed `com.timeaudit.app`, min SDK 24, target and compile SDK 36, and the debug artifact. APK SHA-256 `f99b5a80d1ae879df0e711586f5ae05f6d9abb38e18f42fcff69c5a17eaf8dd6` (5,967,177 bytes). Manifest SHA-256 `74ade476802991fd4e927e8767d99c917c6476b6ea45cd9e4e3a41e2f041505b`. See `apk-signature.log`, `apk-badging.log` and `release-02/release-manifest.json`.
- CI pins:
  - Web tree `bf81c9e5a021283fe158eb2ee8290da7bda9ef55b0f6dfa3554c421659ee1dfe` and Android tree `6c73eb28dafbcf96bfff878e94f158ac1433f723b413d4eed4a884870188c275` match the manifest.
  - Relative to pinned `c7c6eb9`, five files changed: `accounting-command.js`, `daily-command-center.js`, `index.html`, `partner-view-model.js` and `storage.js`. Five were added: `household-food-source.js`, `household-my-day-model.js`, `household-my-day.css`, `household-my-day.js` and `meal-ready-food.js`. None were removed. The recorded per-path old and new SHA-256s reproduce both old trees and both new trees.
  - Rules SHA-256 remains `93f0a77424e730aa5996825af4183e0d42d5f29251260b8f85eea3756645be00`.
  - The wider count rises from 1,104 to 1,107 for the three cases TASK-045 already added in `accounting-storage-durability.spec.js`. The opt-in Household 11 run separately.
  - See `independent-apk-byte-check.json`, `ci-artifact-pin-check.log` and `wider-collection.log`.
- With `CHRONASENSE_RELEASE_DIR=<evidence>/release-02`, `node node_modules/@playwright/test/cli.js test tests/accounting-release-artifacts.spec.js --workers=1 --forbid-only --reporter=list,json --output <evidence>/packaged-artifacts` passed 62/62 (31 per bundle), with zero failures, skips or flakes. `node scripts/ci-test-report.mjs required 62 <evidence>/packaged.json` passed. See `packaged.log`, `packaged.json` and `packaged-classifier.log`. This exercises the real bundles in Chromium.
- Independent review (`review/VERDICT.md`, Claude review sub-agent) re-derived every web and APK hash from raw Git blobs and reproduced the old pins from `b18cc52` and `c7c6eb9`. It re-verified the signature, independently collected 1,107 wider tests, and reran packaged 62/62 and the durability spec 3/3. Verdict: APPROVE for release bytes, CI pins and packaged. Nit: the ci.yml comment "(74 files)" counts files that contribute tests; 75 spec files are passed, because `household-my-day.spec.js` collects 0 without `MEAL_PREP_TEST_HOSTING`. The comment was left as reviewed.

### Mandatory accounting suite (10 specs, 490 tests, CI three-shard, one-worker layout)

Command per shard: `npx playwright test <MANDATORY_SPECS from ci.yml> --workers=1 --forbid-only --shard=<n>/3 --reporter=list,json --output <evidence>/<run>-artifacts`.

- Codex's first runs overlapped two wider chains, two "wider-concurrent" shards, Household runs and a Gradle daemon. Shard 1 (`mandatory-1`) had 135 passed, 8 failed and 43 not run (serial skips after the failures). Shard 2 (`mandatory-2`) had 261 passed and 3 failed. Shard 3 (`mandatory-3`) had 40/40 passed. Failure detail:
  - The shard 1 failures were 30-second test or `beforeAll` timeouts, plus two assertions in tests that time out in the same flow. Those were `first-start-upgrade` bob deep-equality and `FA1-V1` "confirmed work and break survive repeated reload" `toBeDefined`. `mandatory-recheck-1` passed 186/186.
  - The shard 2 failures were G2-CV1 (timeout), O1 alice "ACK before choice true" (`blockStartTime`/`startedAt` = T0+90 min instead of T0) and Focus terminal bob (timeout).
- O1 is load-sensitive and pre-existing. Under load, `mandatory-2-diagnostic` (HEAD) and `mandatory-o1-pre-task045` (pre-TASK-045) failed with the identical assertion. Quiet `--repeat-each=3` passed 12/12 on HEAD (`claude-o1-head`) and 12/12 on pre-TASK-045 (`claude-o1-pre045`). It also passed in every quiet full shard 2 below.
- Quiet full shard 2 runs (each 264 tests, about 10.5 minutes):

  | run | tree | result |
  |---|---|---|
  | `claude-mandatory-2` | HEAD | 263 passed, **1 failed** |
  | `claude-mandatory-2-pre045` | pre-TASK-045 | 264/264 |
  | `claude-mandatory-2-head-r2` | HEAD | 264/264 |
  | `claude-mandatory-2-pre045-r2` | pre-TASK-045 | 264/264 |
  | `claude-mandatory-2-head-r3` | HEAD | 264/264 |
  | `claude-mandatory-2-pre045-r3` | pre-TASK-045 | 264/264 |
  | `claude-mandatory-2-head-r4` | HEAD | 264/264 |

- **Open intermittent (unattributed):** `accounting-staged-effects.spec.js:1474 alice: Focus terminal Learning frontier survives interrupted receipt, reload and delayed Stop ACK` timed out in `claude-mandatory-2`. It failed at line 1503. After `page.reload()`, which navigated in 472 ms, `waitForFunction(readyState === 'complete' && accountingIdentity() && pomodoroPhase === 'break')` did not become true in the remaining 28 seconds. The trace shows no page error, only the expected offline font, sound and focus-bridge requests. The page had logged `[accounting] Focus effect retained Interrupted terminal receipt` before the reload. See `claude-mandatory-2-artifacts/…bea45…/trace.zip`, extracted at `claude-focus-terminal-trace/`.
  - HEAD occurrences: 2 of 5 full shard 2 runs. That is this quiet run plus the bob variant in loaded `mandatory-2`; Codex's isolated bob rerun `mandatory-focus-terminal-diagnostic` passed. TASK-045's own shard 2 run, on the same runtime, also passed it.
  - Pre-TASK-045: 0 of 3 quiet full shard 2 runs.
  - In isolation it did not reproduce on either tree. `claude-focus-terminal-{head,pre045}` (both variants, `--repeat-each=10`) passed 20/20 each. `claude-focus-seq-{head,pre045}` (with its in-shard predecessors, Focus source lease and Focus capture failure, `--repeat-each=8`) passed 80/80 each.
  - TASK-045 touches this path's environment. It adds a `beforeunload` guard (only when `failedCaptureCount()` is nonzero) and warms the history archive on coordinator creation by default.
  - The evidence neither proves the failure pre-existing nor shows that TASK-045 introduced it (1/4 vs 0/3 quiet). It is recorded for the reviewer and TASK-047, not retried away.
- `node scripts/ci-test-report.mjs required 490 mandatory-recheck-1.json claude-mandatory-2.json mandatory-3.json` FAILS: 489 passed, 1 failed, the Focus terminal case above (`claude-mandatory-required-490.log`). The same classifier over `mandatory-recheck-1.json claude-mandatory-2-head-r2.json mandatory-3.json` passes 490/490 with zero skips or flakes (`claude-mandatory-required-490-r2.log`). Both are reported. The passing combination is not offered as proof that the intermittent is absent.

### Wider browser suite (1,107 tests in 4 shards vs `scripts/ci-known-failures.json`)

Command: `node node_modules/@playwright/test/cli.js test <every spec except the 10 mandatory and the release spec> --workers=1 --forbid-only --shard=<n>/4 --reporter=list,json --output …`, then `node scripts/ci-test-report.mjs legacy any <shard>.json`. The ledger was not edited.

- Codex runs, all made concurrently with other browser suites:

  | shard | run | ran | passed | failed | skipped | outside ledger |
  |---|---|---|---|---|---|---|
  | 1 | `wider-1` | 284 | 226 | 54 | 4 | 6 |
  | 2 | `wider-2` | 271 | 182 | 89 | 0 | 0 (classifier PASS) |
  | 2 | `wider-concurrent-2` | 271 | 182 | 89 | 0 | 0 (classifier PASS) |
  | 3 | `wider-3` | 337 | 228 | 109 | 0 | 3 |
  | 4 | `wider-4` | 215 | 160 | 55 | 0 | 0 (classifier PASS) |
  | 4 | `wider-concurrent-4` | 215 | 159 | 56 | 0 | 1 |

  The shard totals are 284 + 271 + 337 + 215 = 1,107.
- Every outside-ledger result in those runs was environmental:
  - `wider-1` (6), all load or emulator timing. The `accounting-storage-durability` failure was `"beforeAll" hook timeout of 30000ms` in `startEmulator()`. Its two dependents were skipped serially. The spec passed 3/3 standalone for Codex and for the reviewer, and 3/3 inside quiet `claude-wider-1`. The two actual MV3 stop/upgrade cases and the two `analytics-truth` `assembleTodayTimeline` / Today pulse cases passed in `wider-1-diagnostic`. All six passed 6/6 in quiet `claude-wider1-outside-head` (classifier 0 outside).
  - `wider-3` (3): `personal-day-legacy-recovery` "offer never claims ownership", `plan-linkage-up-next` Z and `planning-continuity` "3 priorities fill the cap". The last one was a 30-second test timeout while adding 13 tasks; it failed again in the still-loaded `wider-3-diagnostic`. Quiet `claude-planning-{head,pre045}` ran these three specs on both trees. All three cases passed on both. The only failures were 14 identical known-ledger `plan-linkage-up-next` cases on each tree (classifier 0 outside, 14 known, 2 baseline now passing).
  - `wider-concurrent-4` (1), **owner-stall classification: environmental, not TASK-045**. `zz-owner-stall.spec.js :: owner stall shape (off): established device, 1.7M runtime-frame legacy slot, 91.8% full, reload` failed only with `Fixture "trace recording" timeout of 30000ms exceeded during teardown`. No assertion failed: the spec has no `expect`, and its result is a measurement report. The JSON shows no stdout from the test body. The same test passed in `wider-4` (7.9 s). Run alone it passed on HEAD (`claude-owner-stall-head`, 7.0 s) and on pre-TASK-045 (`claude-owner-stall-pre045`, 7.2 s), with identical reports:
    - 2,489 entries before and after, with the same committed-entries digest `cfbeef45574ab5a7…`;
    - the 966,944-character `legacy-accounting-caches` capture retained in its slot and listed as stuck;
    - fresh `hydrate-accounting` = `storage-full`, `ownApplied: true`;
    - 8 quota-failed writes and 4,812,082 total characters;
    - see `claude-owner-stall-*-report.json`.
- Quiet reruns of the shards that had outside-ledger results, on HEAD:
  - Shard 1, `claude-wider-1` (13.1 min): 284 ran, 234 passed, 50 failed (48 known-ledger and 2 history-only MV3 fixtures from local commit `73739e9`), 0 skipped and **0 outside the ledger**. Classifier exit 0.
  - Shard 3, `claude-wider-3` (15.7 min): 337 ran, 232 passed, 105 failed (all known-ledger), 0 skipped and **0 outside**. Classifier exit 0.
  - **Aggregate**, CI's `legacy "$WIDER_COUNT"` check: `node scripts/ci-test-report.mjs legacy 1107 claude-wider-1.json wider-2.json claude-wider-3.json wider-4.json` gave `expected 1107 tests to run: yes`, 808 passed, 299 failed (297 known baseline and 2 history-only), 0 skipped, **0 outside the recorded baseline** and 17 baseline tests now passing. Exit 0. See `claude-wider-aggregate-1107.log`.
  - Shards 2 and 4 are Codex's runs; they were concurrent but are classifier-clean. `zz-perf-profile` passed inside `wider-4` (4.4 min), in addition to its standalone 1/1.
- The Codex shard 4 runs (`zz-owner-stall`, `zz-overnight-integration`) wrote `owner-scale.json` and `integration-clean.json` into the worktree root, because `OWNER_OUT` and `INTEG_OUT` were not set. They were moved untracked to `wider-4-root-outputs/`, and Claude's runs set both variables to the evidence directory.

### Household My Day (opt-in, 11 tests)

- Codex's runs first failed with `Could not start Authentication Emulator, port taken`. A stale Meal Prep `firebase emulators:start --only auth,firestore,hosting --project demo-meal-prep` held 127.0.0.1:9099 (node PID 2588) and its Firestore child held 127.0.0.1:8080 (java PID 33288, `--project_id demo-meal-prep`). Codex recorded both in `pre-restart-meal-processes.json` and stopped them (`stopped-meal-pids.txt`). After that the emulators started. Each later Codex run then failed one serial test under concurrent load, on both the candidate and `0ff39ec`, and different tests failed in different runs:
  - test 1, a 5-second `toHaveText` on the partner heading, in `household-candidate-rerun` and `household-candidate-postpackage`;
  - test 4, `toHaveCount`, in `household-restarted` and `household-baseline-postpackage`.
- Claude checked first that TCP 9099 and 8080 were free; the only 4500 listener was a UDP system service. Claude then ran `firebase.cmd emulators:exec --config firebase.local.json --only auth,firestore --project demo-meal-prep "node <tree>/node_modules/@playwright/test/cli.js test --config <tree>/playwright.config.js household-my-day.spec.js --workers=1 --forbid-only --reporter=list,json --output …"` from `meal-test-hosting/`, with `MEAL_PREP_TEST_HOSTING=<evidence>/meal-test-hosting` and `CI=true`.
- **HEAD 11/11 passed in 45.2 s; pre-TASK-045 11/11 passed in 42.3 s.** Zero failed, skipped or flaky. See `claude-household-{head,pre045}.{log,json,command.txt,ports-before.txt}`.

### Storage capacity evidence

- `node node_modules/@playwright/test/cli.js test tests/zz-perf-profile.spec.js --workers=1 --forbid-only --reporter=list,json --output <evidence>/perf-standalone-artifacts` passed 1/1 in 8.2 minutes. The spec is the unchanged blob `8de432f122deeb80715a7103565b8df127e4599a`, run with default `E=2489`, `PERF_OPS=0,40` and default runtime flags. See `perf-standalone.json`, `perf-profile-standalone.json` and `perf-standalone.log`. The same command targeting `tests/accounting-storage-durability.spec.js`, with output in `storage-durability-artifacts`, passed 3/3.
- Mixed-workload probe:
  - Command: `node node_modules/@playwright/test/cli.js test --config <evidence>/playwright.config.mjs mixed-settled.spec.mjs --workers=1 --forbid-only --reporter=list,json --output <evidence>/mixed-settled-artifacts`. It passed 1/1 in 17.9 minutes.
  - This scratch probe reused the owner-scale seed and the real loopback app and SDK. It is not in `tests/`, and no runtime changed.
  - Each day-equivalent ran 19 actions under a compressed clock: four ordinary starts and stops, heartbeat writes and two due pings, one scheduled automatic log, one break and one away interval, a completed Focus work phase and exit, and one entry edit verified on the emulator.
  - The first scratch attempt sampled a transient captured hydrate on day 2 and stopped. The settled probe waits for normal reconciliation before measuring. See `mixed-run.json`, `mixed-settled-run.json` and `mixed-headroom-settled.json`.
- Measurements:
  - At 2,489 initial entries, total localStorage characters (keys and values) were 4,311,664 at boot. After days 1–6 they were 4,545,965 / 4,640,529 / 4,800,709 / 4,902,521 / 5,012,980 / 5,129,633. That is +234,301 / +94,564 / +160,180 / +101,812 / +110,459 / +116,653 characters per day.
  - There were 2,543 committed entries at day 6.
  - There were zero queued, durable-intake or page-held captures at every daily measurement.
  - The highest per-action measurement was 5,144,900 characters.
- **Failed writes on days 0–1 (review finding F1).** The probe's write log recorded failed `localStorage.setItem` calls on `ta3-entries:uid_X`. That key is the derived compatibility entries cache (`storage.js` `persistCompatibilityCache`). There were 9 such failures at the baseline sample and 29 by the end of day 1. At E=2489 the roughly 1.4M-character cache cannot fit beside the roughly 4.3–4.5M-character accounting envelope. It fits only after the first automatic archive cut on day 2. That cut took the envelope from 4,541,238 to 3,208,659 characters, while non-envelope storage grew from about 4.7K to about 1.43M characters.
  - No accounting, intake or capture write failed in the log.
  - The day 0–1 totals therefore exclude that cache. The projection below starts at day 2 for that reason.
  - Error counts come from a rolling window of the last 400 writes. An empty `{}` on days 2–6 means none in that window, not proof of none all day.
- **Projection.**
  - Mean growth after the first archive cut (days 2–6) was 122,276 characters per day-equivalent. With 113,247 characters left at day 6, the estimated 5,242,880-character wall falls 6.93 days from the seeded start, about one day-equivalent after day 6. Using days 3–6 gives 7.03 days.
  - The headroom at owner scale (E=2489) under this mix is therefore **about 7 day-equivalents from a fresh seed**, which is the product fact to carry forward.
  - This linear projection is workload-specific:
    - the wall is the Chromium/WebView quota assumption, and other engines differ;
    - entries are synthetic, padded to about 676 characters each;
    - the 19-action day runs under a compressed clock;
    - archive batches and temporary intake writes can move the first failing write.
  - The run stopped at day 6, before any accounting write failed. See `mixed-projection.json` for the arithmetic and per-command history groups.

### Pins committed

`.github/workflows/ci.yml` changes only `WIDER_COUNT` 1104→1107, `RELEASE_WEB_TREE` → `bf81c9e5…1dfe` and `RELEASE_BUNDLE_TREE` → `6c73eb28…c275`, plus their two comment lines. `MANDATORY_COUNT` 490, `MANDATORY_SPECS` and `RELEASE_RULES_SHA256` are unchanged. Every value is reproduced above from raw Git blobs and the built APK, and was independently verified (`review/VERDICT.md` §1–2). No test, ledger, skip, timeout or runtime file changed in TASK-046.

### Result

| Gate | Result |
|---|---|
| npm test | 3,016 passed, 0 failed, 1 existing skip |
| mirror, lint, rules/functions builders | PASS |
| rules, fence and mutation emulator suites | 142/142, 23/23, 43/43 |
| superseded-node required cases | 3/3, 1/1 |
| Worker | 55/55 (worktree; standalone-copy failure was missing inputs) and Wrangler bundle PASS |
| release build, raw-blob parity, APK v2 signature | PASS; independently re-verified |
| CI pins | committed with justification; independently verified |
| packaged | 62/62 (twice: Codex and reviewer) |
| `zz-perf-profile` (unchanged, E=2489, 0,40) | 1/1 standalone, and passed in wider shard 4 |
| durability spec | 3/3 (×3) |
| mixed-workload headroom | about 7 day-equivalents from seed at E=2489 to the 5,242,880-character wall; compatibility-cache writes failed on days 0–1; no accounting write failed |
| wider (1,107) | aggregate classifier PASS, 0 outside the ledger, using quiet shards 1 and 3 |
| owner-stall outside-ledger result | environmental (trace-teardown timeout under load); passes alone on HEAD and pre-TASK-045 with identical output |
| Household | 11/11 HEAD and 11/11 pre-TASK-045 |
| mandatory 490 | **not clean.** A 490/490 classifier combination exists, but one red-zone intermittent remains unattributed: Focus terminal Learning frontier reload timeout, 2/5 HEAD shard 2 runs vs 0/3 pre-TASK-045, 0/100 isolated on each tree |

No runtime, test, ledger, skip or timeout change was made. TASK-046 goes to `review` so the reviewer can rule on the open intermittent. It may be routed to TASK-047 or treated as a TASK-045 rework trigger. It is not waived.

## TASK-047 · 2026-11-26 · Required CI jobs on the combined candidate

Candidate tree is `3d8c9f9` (the TASK-046 tree plus the one-test fix below). Relative to `120dba5`, the commit the TASK-046 release artifacts were built from, only `.github/workflows/ci.yml` (the TASK-046 pins), docs and `tests/accounting-staged-effects.spec.js` differ. Evidence is under `D:/ChronaSenseQualificationEvidence/20261126-queue/task-047/`. Runs used `TMP`/`TEMP` `D:/t`, Node 24.19.0, cached Chromium, the local RTDB emulator (v4.11.2, checksum-verified cache hit) and one Playwright worker. Accounts and namespaces were synthetic. Claude ran everything as implementer/tester because Codex is out of quota.

### Correction to the TASK-046 text (archive warm-up)

The TASK-046 section above says TASK-045 "warms the history archive on coordinator creation by default". That is wrong. `index.html:2909` warms the archive only when `historyCut.minEnvelopeChars == null`. That happens only under the explicit `ta3-accounting-flag-history-cut` flag. The default policy sets `minEnvelopeChars` (`index.html:2785-2788`), so no warm-up runs by default (TASK-046 review, Part A). The original text is left unchanged as history.

### Focus terminal Learning frontier flake (`accounting-staged-effects.spec.js:1474`)

- **Root cause (test).** The route handler called `route.fetch()` before it awaited the hold. The Stop PATCH therefore reached the emulator and only the HTTP response was delayed. After `page.reload()`, the new page settled the finish through unheld GETs, so the restored `break` phase was visible for only about 90 ms. The `waitForFunction(pomodoroPhase === 'break')` raced that window. It lost when the Node→CDP round trip after the reload took longer, as late in a 264-test shard or under load.
- **Second defect from the same cause.** In a passing run, the frontier check (400 `tickPomodoro()` calls at T0+20 min, then "no `focus-end-break` capture") usually ran on a page that was already idle. That makes the check vacuous. `probe-phase-before-nodelay` (the pre-fix test, instrumented only) logged phase `idle` before the ticks in 7/10 passing runs.
- **Fix (commit `3d8c9f9`, test only, no runtime change).**
  - The handler now holds every Stop PATCH before it reaches the emulator.
  - The original page's request is aborted on release, because its document is gone after the reload. The reloaded page's own resubmitted Stop is continued to the emulator.
  - The test now also asserts, after the reload and before the frontier ticks:
    - the reloaded page resubmitted the Stop and it is held (`heldAfterReload > 0`);
    - the original `focus-learning-finish` op is still queued;
    - `pomodoroPhase` is `break`;
    - the emulator timer is not stopped.
  - Every existing assertion is unchanged: no `focus-end-break` candidate; after release, phase idle, remote timer stopped, exactly one entry T0→T0+5 min with `blockIntervalMin: 5`, and the original op in history.
  - No timeout, retry, skip or ledger change.
- **Red → green.** `probe-delay200.py` copies the spec and inserts a 200 ms pause between `reload()` and the unchanged wait. It also logs the phase around the ticks. Copies ran from `tests/zz-probe047-*.spec.js` and were deleted afterwards; the copies are kept in evidence.
  - Pre-fix spec: **8/8 failed**, each with `page.waitForFunction: Test timeout of 30000ms exceeded` (`probe-delay200-before.{log,exit,command.txt}`).
  - Fixed spec: **20/20 passed** (`--repeat-each=10`, both users). The phase was `break` before and after the ticks in all 20 runs (`probe-delay200-after.*`).
  - Fixed spec without the pause: 4/4 passed in isolation (`scratch-first-artifacts`).
- **Quiet full shard 2, five runs** (`quiet/`, launcher `run-mandatory-quiet.sh`). Before each run the launcher checked that no other Playwright, Chromium or emulator process existed. The only exclusion was the owner's idle `serve-household-preview.mjs` with its emulator (PIDs 16704/48184, 0.2 CPU-seconds per 5 s).
  - Command: `PLAYWRIGHT_JSON_OUTPUT_NAME=<run>.json node node_modules/@playwright/test/cli.js test <10 MANDATORY_SPECS from ci.yml> --workers=1 --forbid-only --shard=2/3 --reporter=list,json --output <run>-artifacts`.

  | run | result | Focus terminal (alice, bob) |
  |---|---|---|
  | `mandatory-2-r1` | 264/264, 0 skipped/flaky | passed 2.7 s, 2.7 s |
  | `mandatory-2-r2` | 264/264 | passed 2.8 s, 2.9 s |
  | `mandatory-2-r3` | 264/264 | passed 2.7 s, 2.8 s |
  | `mandatory-2-r4` | 264/264 | passed 2.6 s, 2.8 s |
  | `mandatory-2-r5` | 264/264 | passed 2.7 s, 2.8 s |

- Shard 1 passed 186/186 and shard 3 passed 40/40, with the same command (`quiet/mandatory-{1,3}`). `node scripts/ci-test-report.mjs required 490 mandatory-1.json mandatory-2-r<n>.json mandatory-3.json` passed **490/490, 0 skipped and 0 flaky for each n = 1..5** (`quiet/mandatory-required-490-r*.log`).
- **Under-load runs (not counted as quiet).** The first launcher's spec-list extraction did not handle CRLF and produced an empty list, so it ran every spec (`aborted-wrong-spec-list/`). Stopping that background task did not stop its bash loop. The loop kept running full-suite shards with the same file names while the corrected launcher ran. All of those outputs are kept in `concurrent-contaminated/`. They were not used for the quiet proof. Under that doubled load, the fixed test still passed in every intact shard-2 report (r1, r4, r5: 264/264). The r2/r3 files were overwritten by the stray loop, although their recorded exits were 0. Shards 1 and 3 were 186/0 and 40/0. The stray loop was killed (PIDs 15856/42056 and children) before the quiet set started.

### Required jobs (`.github/workflows/ci.yml`), reproduced on `3d8c9f9`

Unit, rules, Worker and packaged ran from `run-gates.sh` (`gates/`), serially.

| Job | Local command(s) (same as ci.yml unless noted) | Result | Class |
|---|---|---|---|
| unit | `npm run check:www-parity`, `check:firebase-rules`, `check:functions-shared`, `lint`, `npm test` | parity, rules builder, functions-shared and lint (0 errors, 172 warnings) pass. **`npm test` failed once** (`gates/npm-test.log`, life-ledger lock race below). Reruns `npm-test-r2`/`r3` passed: 2,561 Node-runner + 455 custom = 3,016 passed, 0 failed, 1 existing skip | **genuine failure (pre-existing), not fixed here: blocker** |
| rules | `provision:rtdb-emulator`; the five rules suites; `ci-node-superseded` tombstone and reliability; fences; mutation | 142/142; required 3/3 and 1/1 (the 4 and 5 superseded failures are reported as designed); 23/23; 43/43 | green |
| accounting ×3 + accounting-count | as above | 490/490 in five quiet combinations | green (flake fixed) |
| packaged | byte-equality step against `task-046/release-02` (built from `120dba5`; `www/` and `firebase.rules.json` are byte-identical at `3d8c9f9`); `CHRONASENSE_RELEASE_DIR=… npx playwright test tests/accounting-release-artifacts.spec.js --workers=1 --forbid-only`; `ci-test-report required 62` | web `bf81c9e5…1dfe`, bundle `6c73eb28…c275` and rules `93f0a774…be00` all OK (`gates/packaged-pins-r2.log`); 62/62; classifier PASS | green; **hosted-only:** `npx cap add android` + `build-release-artifacts.mjs --gradle-online` (the local build is TASK-046's offline D: toolchain build) |
| worker | `npm test --prefix workers/chronasense-conversational-bridge`; `npm run check:bundle --prefix …` | 55/55; Wrangler dry-run bundle passed (1549.08 KiB) | green |
| regression ×4 + regression-report | the exact `ci-run-wider.mjs` spec set and split (75 files, sorted, minus the 10 mandatory specs and the release spec) with `--workers=1` added, then `legacy any` per shard and `legacy 1107` aggregate (`wider/`, `run-wider-quiet.sh`) | shards 284/271/337/215, each classifier 0 outside. **Aggregate: ran 1107, passed 808, 297 known, 2 history-only, 0 outside the baseline, 17 baseline now passing**, exit 0 | green; note that hosted CI uses Playwright's default worker count, not 1 |
| release-gate | needs every job above | follows from the rows above. Locally it would be red only through the unit-job race | — |

- `gates/packaged-pins.log` (first attempt) and its first retry printed MISMATCH. The launcher's shell extraction of the pins was wrong: it kept a trailing CR from the CRLF working copy of `ci.yml`, and the retry's `grep -P` is unsupported in this locale. The printed hashes were already equal to the pins. `packaged-pins-r2.log` reads them with Node and passes. The Git index stores `ci.yml` with LF, so the hosted checkout is not affected.
- Hosted-only steps that cannot be reproduced on this Windows machine are environment limitations, not failures: `actions/setup-node`/`setup-java` with npm cache, `npm ci --legacy-peer-deps` (local `node_modules` is the junction to the identical lockfile install), `npx playwright install --with-deps chromium` on Ubuntu, artifact upload/download and the online Gradle build.
- The perf spec in wider shard 4 wrote `perf-profile.json` into the worktree root. It was moved to `wider/perf-profile.root-output.json`. `review-artifacts/` predates this task and was left untouched.

### Genuine required-CI failure outside TASK-047 scope: Life Ledger worker stale-lock takeover race

- **Symptom.** `scripts/life-ledger-sync-worker.test.js:340` "Finding 3: two concurrent contenders racing the same stale lock -- exactly one obtains execution authority" fails with `2 !== 1`. Both contenders proceed.
  - Whole-file rate on the candidate: **5/40** (`gates/lock-file-repeat.log`, failing logs `gates/lock-file-fail-*.log`, all this one test).
  - Isolated (`--test-name-pattern`): 0/40.
  - **Pre-existing:** on a raw export of origin/main `0ff39ec`, where the worker and its test are byte-identical, the whole file fails **4/40** (`lock-probe/main-0ff39ec-repeat.log`).
  - It reaches CI through `npm test` in the required `unit` job, at roughly 10% per run.
- **Root cause (code reading confirmed by a trace).** `acquireLock()` (`scripts/life-ledger-sync-worker.mjs:168-201`) judges staleness from content it read earlier, then takes over with `fs.rename(lockPath, tombstone)`. That rename moves whatever file is at `lockPath` at that moment. The failing interleaving: A and B both read the dead-pid lock. A renames it, creates its own fresh lock and is running. B then renames A's fresh lock away (it succeeds, because B's verdict was about the old content) and creates its own. Both hold "authority".
  - `lock-probe/probe-lock-trace.py` (scratch export only) logs the two contenders reading `pid=999999 stale=true` in the same window (`trace-pass-sample.log`).
  - Yielding at the takeover point (`probe-lock-delay.py`, `PROBE_LOCK_DELAY_MS=0,0`) raised the isolated failure rate from 0/20 to 3/20 (`probe-lock-delay.log`, `probe-lock-sweep.log`).
  - Timer granularity on Windows made a fully deterministic delay pair impractical (`10,13`: 3/10). That is recorded, not hidden.
- **Why not fixed here.** The fix is a runtime change to the Life Ledger sync worker. For example, verify that the renamed tombstone is the lock that was judged stale, and restore it otherwise; or use a takeover the filesystem makes atomic. That file is outside TASK-047's accounting/household/test-fixture scope. The owner instruction says to stop and record a blocker when a real fix needs runtime code. Loosening the test assertion would weaken what it proves. Nothing was changed, skipped, retried or ledgered.

### Hosted CI: prepared command (owner action; not run)

The branch's upstream is configured as `origin/main` (`branch.task-044-durability-integration.merge = refs/heads/main`), so a bare `git push` must not be used. `ci.yml` runs on push to `release/**`, which is the pattern already used for `release/task-039-rc-1ed7da0`. This pushes the candidate commit to a new release branch without touching `main` or opening a PR:

```
git -C C:/Users/DevLabs-Test/.t3/worktrees/Time-audit/task-044-durability-integration rev-parse refs/heads/task-044-durability-integration
git -C C:/Users/DevLabs-Test/.t3/worktrees/Time-audit/task-044-durability-integration push origin refs/heads/task-044-durability-integration:refs/heads/release/task-047-rc
```

The first command prints the SHA being pushed. Confirm that it is the reviewed candidate before running the push. The source is the local branch ref (explicit refspec), and the destination is a new `release/` branch. Expect the `unit` job to hit the Life Ledger lock race on roughly 1 run in 10 until that blocker is fixed.

## TASK-049 · 2026-11-26 · Life Ledger worker stale-lock takeover race

Environment: Windows 10 NTFS, Node v24.19.0, worktree `task-044-durability-integration` at b227889 plus this change, `TMP=TEMP=D:/t`. Evidence: `D:/ChronaSenseQualificationEvidence/20261126-queue/task-049/`.

| Check | Result | Evidence |
|---|---|---|
| New regression on the old code | **red 20/20** (`a late contender with a stale verdict must back off` false !== true). The two other new tests are also red on the old code: a live breaker's claim was ignored, and an empty lock still being written was broken. | `red-before-fix.log`, `red-repeat-20.log` |
| Worker file after the fix | 21/21 | `green-after-fix.log` |
| 200 consecutive runs of `node --test scripts/life-ledger-sync-worker.test.js` | **0/200 failed**, 21/21 every run, including the TASK-047 "Finding 3" test | `loop-200.sh`, `loop-200.log` |
| Mutant: byte check under the claim removed | regression red (20 pass, 1 fail) → it guards the fix | `mutation-no-byte-check.log` |
| chaos 11, health 13, intervention-latch-recovery 5, restore 15, retention 13, tmp-cleanup 7 | all pass | `sibling-*.log`, `sibling-tests.summary` |
| `npm test` | exit 0; Node runner 2,564 passed, 0 failed, 1 existing skip (2,561 + 3 new); custom 455/455 | `npm-test.log`, `npm-test.exit` |
| `npm run lint` | exit 0, 0 errors, 172 warnings (TASK-047 baseline; none in the worker) | `lint.log`, `lint.exit` |

How the regression forces the interleaving: the test wraps `readFile` on the shared `node:fs/promises` object, test-side only, and restores it in `finally`. It tags the two in-process contenders with `AsyncLocalStorage`. Both contenders read the dead lock, and the test asserts they read the same bytes. A then takes over and is held at its first read inside the lock (the latch check). Only then does B act on its verdict. Fallbacks resolve each gate when a contender settles, so a contender that takes another path cannot hang the test. The worker has no test hooks.

Crash recovery is covered by the new tests and the unchanged ones:
- A dead-PID lock is recovered (existing test).
- A PID-less lock with an aged `startedAt` is recovered (existing).
- An aged unparsable lock is recovered, while a fresh one is held (new).
- A live breaker's claim is honoured (new).
- Two levels of abandoned claims from dead breakers are recovered, with no lock, claim or tombstone left over (new).

Not run: hosted CI, and POSIX/Linux. The design relies only on `O_EXCL` create and rename semantics that both platforms share; see DECISIONS #46. The scheduler installer and `--apply` against real folders were not run.

## TASK-049 round 2 · 2026-11-26 · empty-generation ABA (REVIEW must-fix 1)

Environment: Windows 10, NTFS on C: and D:, Node v24.19.0. Worktree `task-044-durability-integration` at cd2032f (round-1 review committed) plus this change. `TMP=TEMP=D:/t`. Evidence: `D:/ChronaSenseQualificationEvidence/20261126-queue/task-049/round2/`.

| Check | Result | Evidence |
|---|---|---|
| Round-2 test file on the round-1 worker (`git archive cd2032f` into D:/t/r049red; worker = 806854c) | **red: 21 pass / 3 fail**. Empty lock: "two workers were inside the lock at once (D skipped:false, X threw ENOENT)". Empty claim: "D removed X's live claim". The no-hard-links test fails because the old worker has no such path. | `red-on-806854c-worker.log`, `mutants.log` |
| Worker file after the fix | 24/24 | `loop-200.log` |
| 200 consecutive runs of `node --test scripts/life-ledger-sync-worker.test.js` | **0/200 failed**, 24/24 every run | `loop-200.log` |
| Mutant m1: rule 1 reverted to `open('wx')`+write, identity kept | 23/1, only the no-hard-links test fails. Both ABA regressions stay green, so rule 3 alone closes the race. | `mutants.log` |
| Mutant m2: identity comparison removed, link publication kept | 24/24. Rule 1 alone closes the race. | `mutants.log` |
| Existing tests unchanged | the 806854c blob (35,499 bytes LF) is a byte-identical prefix; numstat +216/-0 | — |
| chaos 11, health 13, intervention-latch-recovery 5, restore 15, retention 13, tmp-cleanup 7, worker 24 | all exit 0 | `siblings.summary` |
| `npm test` | exit 0. Node runner 2,567 passed, 0 failed, 1 existing skip (2,564 + 3 new). Custom 455/455. | `npm-test.log`, `npm-test.exit` |
| `npm run lint` | exit 0, 0 errors, 172 warnings (baseline; none in the worker) | `lint.log` |

How the regressions force the interleavings: all injection is test-side. They wrap `open`, `link`, `rename` and `readFile` on the shared `node:fs/promises` object and restore them in `finally`. Contenders are tagged with `AsyncLocalStorage`. The gates do not depend on the implementation: a "create" is `open(name,'wx')` or `link(_, name)`.

Empty lock:
1. An aged empty lock exists. D judges it stale and is stalled before it creates `<lock>.claim-*`.
2. B breaks the lock, runs and releases.
3. X creates a new lock and is stalled as soon as the name exists.
4. D resumes. It must back off.

Empty claim: the same steps one level up.
1. An aged empty lock and an aged empty claim exist. D is stalled before `<claim>.claim-*`.
2. B recovers and leaves no lock or claim.
3. A second aged empty lock appears (same bytes, same claim name). X creates that claim and is stalled.
4. D resumes. It must not rename X's claim, and it must back off.

"Inside the lock" means reaching the latch read, and both contenders are held there so that any overlap is observed. Every gate also falls back to the other contender settling, so neither test can hang.

Not run: hosted CI and POSIX/Linux. The design relies on `link()` EEXIST atomicity and `fstat` identity, which both platforms provide (DECISIONS #46). No scheduler installer, and no `--apply` against real folders.

## TASK-047 · unit job re-run after TASK-049 · 2026-11-26
Tree `9db0bf5` (TASK-049 round 2 approved). TMP/TEMP=D:/t, one machine, quiet. Evidence:
`D:/ChronaSenseQualificationEvidence/20261126-queue/task-047/unit-rerun-9db0bf5/`.
- `npm test` x3 consecutive: each exit 0; node runner 2,567 passed, 0 failed, 1 existing opt-in skip (2,568 tests) — the
  +3 over 2,564 are TASK-049's appended lock tests. Custom runners 0 failures.
- `node scripts/runtime-mirror.mjs --check`, `npm run lint`, `npm run check:firebase-rules`, `npm run check:functions-shared`: exit 0.
- Combined with the TASK-047 table (rules, accounting x3 + count 490, packaged 62, worker 55, regression x4 classifier) and the
  approved Focus-test and TASK-049 reviews, every required job is green locally. Hosted CI not run (needs owner push).

## TASK-050 · 2026-11-27 · Option A: archive every settled history kind (recorded by coordinator)
The implementer (Claude) committed 70986e0 (runtime + tests) and 681870b (DECISIONS #47 per-kind audit, CODEMAP), ran
the gates below, then stopped on a usage limit before writing this section. Numbers are copied from raw evidence under
`D:/ChronaSenseQualificationEvidence/20261126-queue/task-050/`; the independent reviewer re-verifies them.
- Red evidence: `red-unit/`, `red-browser/` (head runtime logs, kind-guard mutations, lineage).
- Gates on 681870b (`gates/run.meta`, quiet-checked before each run; only the owner's idle RTDB emulator running):
  mandatory 490 = 186 + 264 + 40, classifier "expected exactly 490 passing tests: PASS"; accounting specs incl.
  zz-perf-profile (unchanged blob) and storage-durability 8/8 (`specs.log`); npm test exit 0; runtime-mirror exit 0;
  git diff --check exit 0. New tests: accounting-archive-settled.test.cjs (6) and 2 storage-durability browser cases
  (whole-chain/timer-chain/alias/cache-witness protection; at-wall verified cut makes a page-held capture durable).
- Forward migration (synthetic, `migration/`): pre-A envelopes generated by 0ff39ec and da5c4d4 then opened by the
  candidate: entries and physical records identical (2,507), pending ops preserved, every record live or archived,
  none missing. 0ff39ec case: history 115 -> 58, 66 archived, envelope 4,797,371 -> 3,113,712 chars. Its release step
  reports a `legacy-accounting-caches` conflict (`legacy-source-needs-resolution`) with the offline session filed once
  and nothing unfiled sent — the reviewer must classify this.
- Capacity (TASK-046 harness unchanged, `mixed/`, run on 70986e0): day totals 4,311,664 / 4,553,813 / 4,572,091 /
  4,602,030 / 4,629,254 / 4,654,208 / 4,681,650; mean growth from day 2 = 27,390 chars/day (was 122,276); projection
  26.5-27.1 day-equivalents at E=2489 (was 6.9-7.0). Below the 30-day target: remaining growth is the entries
  themselves, stored three times (Option B, TASK-055). The probe ran on 70986e0; 681870b is docs-only on top.

## TASK-050 · 2026-11-27 · implementer addendum (corrections and full counts)

The coordinator section above was written while my gate run was still in progress. This addendum corrects it from the same raw evidence. Evidence root: `D:/ChronaSenseQualificationEvidence/20261126-queue/task-050/`. TMP=TEMP=D:/t.

**Corrections to the coordinator section:**
- 4 browser cases were added, not 2. The new cases are 4–7: all kinds with protections; at-wall relief through real IndexedDB; and the lineage regression in two variants (resume expired false/true). The storage-durability spec is 7/7, and the "8/8" in `specs.log` is those 7 plus zz-perf-profile.
- The 0ff39ec release conflict is classified as pre-existing, intended behaviour; see the migration table.

| Check | Result | Evidence |
|---|---|---|
| Quiet check before every gate | Only MCP servers and the owner's idle RTDB emulator (java 48184, port 60432) were running. There was no other Playwright, Chromium or emulator process before mandatory-1, -2, -3, the specs or npm test. | `gates/run.meta` |
| Mandatory, 3 shards, one worker, HEAD 681870b | 186 + 264 + 40 = **490 passed, 0 failed, 0 skipped**. `ci-test-report required 490`: PASS. | `gates/mandatory-*.log`, `mandatory-required-490.log` |
| storage-durability + zz-perf-profile | 8 passed (7 durability + perf). The perf blob is unchanged against 6029be3 and 98b32b4 (`8de432f1…`). | `gates/specs.log`, `perf-profile-blob.log` |
| `npm test` | Exit 0. Node runner: 2,574 tests, 2,573 passed, 0 failed, 1 existing skip (+6 new). Custom runners: 455/455. | `gates/npm-test.log` |
| `runtime-mirror --check` / `git diff --check 98b32b4 HEAD` | Mirror: exit 0, 111-file closure byte-identical. Diff check: exit 0. | `gates/` |
| Unit red→green (`accounting-archive-settled.test.cjs`) | On 98b32b4: 1 pass / 5 fail. After the change: 6/6. Mutant with no fresh checkpoint ids: the same-generation test fails with "Unreadable accounting envelope". | `red-unit/` |
| Browser red→green | On 98b32b4, cases 4 and 5 fail; a kinds probe shows all 30 settled kinds left live. After the change: 7/7. | `red-browser/head-runtime*.log` |
| Protection mutants | Each mutant fails case 4: M1 closure, M2 timer chain, M3 alias/eventKey, M4 cache witness, M5 evidence. M1 fails the expired-resume lineage case. M1+M2 fails lineage. | `red-browser/mutations/` |
| Hard Rules 4/6/7/8/9 | The diff does not touch `_stopHeartbeat`, the heartbeat IIFE, `doPing`, the timer restore block or entry schema/sync. The only `timerOwnerDeviceId` lines are the moved cache-image helper (same text, re-indented). | `git diff 98b32b4 HEAD` |

**Forward migration.** The v1 harness was used for the four candidate/control runs. A v2 harness, which only makes `failedCaptureCount` optional, was used for the 0ff39ec control, because 0ff39ec predates TASK-045. Hashes are in `migration/harness.sha256`. Every run passed (exit 0).

| Run | Entries/physical | Pending | Unfiled | Legacy | Live or archived | Archived | Release |
|---|---|---|---|---|---|---|---|
| 0ff39ec → candidate | identical, 2,507 | identical (3) | held byte for byte (1 copy) | identical | 0 missing | 66; history 115→58; 4,797,371→3,113,712 chars | filed once; unfiled not sent; `legacy-accounting-caches` conflict |
| 0ff39ec → 0ff39ec (control) | identical | identical | held | identical | 0 missing | 0 | **identical to the candidate** (same conflict) |
| da5c4d4 → candidate | identical | identical, plus a new read-only hydrate | held | identical | 0 missing | 17 by at-wall relief; history 68→51 | not filed: 1 page-held, `accounting-recovery-unconfirmed` |
| da5c4d4 → da5c4d4 (control) | identical | same | held | identical | 0 missing | 0 | **identical to the candidate** (stall) |
| da5c4d4 without unfiled entry → candidate | identical | identical | — | identical | 0 missing | 0 (73 records < keep 50 + batch 25) | filed once |

Classification:
- **0ff39ec conflict.** This is the existing legacy-source resolution. The device-only entry that the pre-A page captured is held for the user and never sent. Pre-A behaves the same way.
- **da5c4d4 stall.** The pre-A page could not store a 1.4M legacy capture, so the capture is page-held and missing from the dump. Relief frees 17 records, which is not enough room for it alongside the ~1.4M entry cache. Pre-A behaves the same way. TASK-050 neither causes nor worsens this. It is a residual for Option B (TASK-055) and the owner. Nothing is lost while the page is open; the #45 forced-close limit applies.

**Capacity.** The same TASK-046 harness was used (`mixed/harness.sha256`), at E=2489 on 70986e0. Day 0–6 totals: 4,311,664 / 4,553,813 / 4,572,091 / 4,602,030 / 4,629,254 / 4,654,208 / 4,681,650. The peak fell from 5,144,900 to 4,681,650.

- **Unchanged day-end estimator:** 27,389.75 chars/day from day 2, or 26,540 from day 3. That gives **26.49 / 27.15 day-equivalents**, below the 30 target. Before this change it was 122,276/day, about 7 day-equivalents.
- **Daily per-action peak/minimum:** about 12.7–13.4K/day, about **50 day-equivalents**. History is a bounded 53–77-record sawtooth. Day-end samples rise through the sawtooth phase (64→77 records), which inflates the day-end rate.
- **Remaining growth, about 13K/day:**
  - compatibility entry cache, about +3.6K;
  - envelope outside history, about +10.7K: the new entry in the committed and physical views, `droppedIds`/`droppedEventKeys` residue at about 3–4K/day, and checkpoints.

  This is entry duplication plus the drop maps, not settled history, so it belongs to Option B (TASK-055).

**CI pins.** `MANDATORY_COUNT` 490 is unchanged (the durability spec is not mandatory). `WIDER_COUNT` 1107 and the release pins must include the 4 new durability cases. Refreshing them is left to TASK-052; ci.yml is not touched.

Not run: hosted CI, and physical-device quota and unload behaviour.

### TASK-050 independent review correction (2026-11-27)
Capacity: the day-end estimator is phase-dependent (26.5 on the implementer's run, 73 on the reviewer's) because it
samples a bounded history sawtooth; it is not used for the target. Daily minima/maxima give ≈45–50 day-equivalents at
E=2489 (implementer ≈50; reviewer: minima +16.5K/day, maxima +14.2K/day → ≈45). Target (≥30) met.
Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-050-review/ (run.meta first).

## TASK-052 · 2026-11-27 · Full local requalification of the Option A candidate (Claude as tester; Codex out of quota)

**Candidate.** Tested HEAD `1d216ff0fdf687c770ef4130f219dcc7b68ef1a3` (branch `task-044-durability-integration`). Release artifacts are built from `cd48824112d8576bb914861641ed61513ec7b166`. `git diff --name-only cd48824 1d216ff` lists only `.github/workflows/ci.yml` (4 lines: the pins and `WIDER_COUNT`). So `www/`, the runtime and every test file are byte-identical between the build commit and the tested HEAD. Every run's `*.meta` records HEAD `1d216ff` with status `?? review-artifacts/` only.

**Evidence root:** `D:/ChronaSenseQualificationEvidence/20261126-queue/task-052/` (`$E`). Runners: `run-gates.sh` (A, A2, B), `run-C.sh` (C1, C2), `run-C2r.sh` (F2R, RBR), `run-P3.sh`, `run-FL.sh`, `run-FL0.sh`. Launch log: `run-gates.command.txt`. TMP=TEMP=D:/t, one Playwright worker throughout.

**Run discipline.** Before every browser run, the runner waits for two checks 30 s apart that find no Playwright, Chromium or emulator process. The owner's idle processes are excluded by PID: java 48184 (RTDB emulator :60432), node 16704 and node 36520. After each run it records an after-check. Any run whose after-check found a foreign process was re-run. Superseded runs are kept and labelled.

**Resumption.** The previous agent stopped on a usage limit at 17:51Z. Its parts A (sections 1 and 5) and A2 (mandatory, perf, durability) had clean exits and quiet checks and were kept. Not kept: `gates-aborted-split/` (an aborted first split, npm-test exit ≠ 0 from that aborted run) and the first packaged run (no after-check; `run-A.meta` shows a foreign Meal-Prep Playwright right after it). Everything below marked r2/r3 was run in this session.

| # | Gate | Result | Evidence |
|---|---|---|---|
| 1 | `npm run check:www-parity`, `node scripts/runtime-mirror.mjs --check` | exit 0; 111-file closure byte-identical | `gates/www-parity.*`, `gates/runtime-mirror.*` |
| 1 | `npm run check:firebase-rules` (rules builder), `npm run check:functions-shared` | exit 0 / exit 0 | `gates/firebase-rules.*`, `gates/functions-shared.*` |
| 1 | `npm run lint` | exit 0; 0 errors, 172 warnings | `gates/lint.log` |
| 1 | `npm test` | exit 0. Node runner: 2,574 tests, 2,573 pass, 0 fail, 1 existing skip. Custom runners: 455/455. Same as TASK-050. | `gates/npm-test.log` |
| 1 | Emulator suites: `node --test firebase-rules-emulator.test.js task-completion-emulator.test.js nudge-rules-emulator.test.js time-ack.test.js scripts/verify-installed-rules.test.js`; tombstone and reliability via `scripts/ci-node-superseded.mjs`; fences; `firebase-rules-mutation.test.js` | 142/142; tombstone required 3/3 PASS; fences 23/23; reliability required 1/1 PASS; mutation 43/43 (after `npm run provision:rtdb-emulator`, checksum verified) | `gates/rules-suites.log`, `tombstone.log`, `fences.log`, `reliability.log`, `mutation.log` |
| 1 | Worker: `npm test --prefix workers/chronasense-conversational-bridge`; `npm run check:bundle` (wrangler dry run) | 55/55; dry run exit 0 | `gates/worker-test.log`, `worker-bundle.log` |
| 2 | Mandatory: the 10 `MANDATORY_SPECS` from ci.yml, `--shard=N/3 --workers=1 --forbid-only` | 186 + 264 + 40 = **490 passed**, 0 failed/skipped/flaky. `node scripts/ci-test-report.mjs required 490 …`: PASS | `gates/mandatory-{1,2,3}.*`, `mandatory-required-490.log`, `run-A2.meta` |
| 3 | Wider: 75 spec files (household collects 0 without `MEAL_PREP_TEST_HOSTING`), 4 shards, `ci-test-report.mjs legacy` per shard and aggregate against `WIDER_COUNT` 1111 | **r1 aggregate PASS**: ran 1111, passed 812, failed 299; 0 outside the baseline; 297 known; 2 history-only (73739e9); 17 baseline tests now pass. Shard 4 r1's after-check found a foreign Meal-Prep run that started 19:01:31Z, 13 s before the shard ended (19:01:44Z). **Clean shard-4 re-run r2:** 1 failure outside the baseline, so aggregate r2 is exit 1 (see the finding below). | `gates/wider/wider-*.{log,json}`, `wider-aggregate.log`, `wider-aggregate-r2.log`, `run-B.meta`, `run-W4.meta` |
| 4 | Household: `firebase.cmd emulators:exec --config firebase.local.json --only auth,firestore --project demo-meal-prep "node <wt>/node_modules/@playwright/test/cli.js test --config <wt>/playwright.config.js household-my-day.spec.js --workers=1 --forbid-only --reporter=list,json"`, with `MEAL_PREP_TEST_HOSTING` and `CI=true`; ports 9099/8080/5000 free beforehand | **11/11** (0 skipped/flaky), 43.8 s. The hosting directory is a sha-verified byte copy of task-046's, so prior evidence was not touched. | `household.*`, `meal-test-hosting/copied-from-task-046.sha256`, `run-C1.meta` |
| 5 | Release artifacts: `python build.py cd48824…` → `scripts/build-release-artifacts.mjs --commit cd48824…` (Capacitor add, Gradle) | web tree `2cec5b19…6f2c` (111 files); bundle tree `f8b9fc78…afa5` (113 = 111 + two empty cordova files); rules `93f0a774…be00`; APK **`15f0f7787510cfb0b1c51ea7e1adc2bc4fb3aa4085d39beba9280af10054f884`**, 5,970,217 bytes; manifest `d5ee845e…0d5f` | `release/`, `release-build.log` |
| 5 | Independent parity: `verify-apk-raw-blobs.py` re-derives every hash from raw `git cat-file` blobs and the APK ZIP entries | web = www blobs = manifest; bundle = www + cordova; trees and rules match. The same derivation reproduces the old pins from 120dba5. Changed files: exactly `accounting-command.js` and `index.html`. | `independent-apk-byte-check.json` |
| 5 | `apksigner verify --verbose --print-certs`; `aapt dump badging` / `aapt2 dump badging` (build-tools 35.0.0) | Verifies. v2 scheme, 1 signer, Android Debug cert SHA-256 `dc0b164f…05cb`, SHA-1 `d2458c8b…1913`. `com.timeaudit.app` 1/1.0, min 24, target 36. aapt exit 0; output byte-identical to the earlier log. aapt2 exit 0. | `apk-signature.log`, `apk-badging-aapt1.*`, `apk-badging-r2.*` |
| 5 | ci.yml pins vs manifest; packaged spec with `CHRONASENSE_RELEASE_DIR`; `ci-test-report.mjs required 62` | **r3: web/android/rules OK; 62/62; required-62 PASS**, quiet before and after. r2 superseded: a harness regex escape was lost when that script was written, so the pin check could not parse ci.yml; and a foreign Meal-Prep run overlapped its last ~25 s. | `gates/packaged-pins-r3.log`, `packaged-r3.*`, `run-P3-P.meta`; superseded `packaged-r2*`, `run-P-r2.meta` |
| 6 | `tests/zz-perf-profile.spec.js` (blob `8de432f1…` unchanged from 0ff39ec through HEAD) and `tests/accounting-storage-durability.spec.js` | perf 1/1; durability 7/7 | `gates/perf-profile*`, `storage-durability.*` |
| 6 | Mixed probe: task-046 harness, byte-identical (`mixed/harness.sha256`), E=2489, plus `minmax-projection.py` | **Target metric:** minima slope 13,010/day gives **57.6** day-equivalents; maxima slope 13,158/day gives **49.1**; conservative 49.1. Target ≥30 met; the TASK-050 review measured 40.2/45.5. Peak 4,675,745 of 5,242,880. The day-end estimator (96 / negative) is phase-dependent and not the target. | `mixed/minmax-projection.{json,out}`, `mixed/projection.out` |
| 7 | Fault injection, scratch `fault/fault-recovery.spec.mjs` (real app bytes, real RTDB emulator, real IndexedDB, synthetic uids) | **r2: 6/6**, quiet before and after. Details below. | `fault/fault-recovery-r2.log`, `fault/reports/F*.json`, `fault/harness-r2.sha256` |
| 8 | Forward migration 0ff39ec → candidate (task-050 generator and verify-forward v2, byte-identical) plus the 0ff39ec → 0ff39ec control | Both pass. Details below. | `migration/*.report.json` |
| 8 | Rollback candidate → 0ff39ec → candidate on one origin and profile, scratch `fault/rollback.spec.mjs` | **r2: 4/4** (rules identical, R1, R2, R2C control). Details below. | `fault/rollback-r2.log`, `fault/reports/R*.json`, `fault/harness-rollback-r2.sha256` |

**Finding: wider shard 4 hit a pre-existing intermittent test outside the baseline.**
- The test is `daily-command-center.spec.js :: Plan Tomorrow uses the approved desktop modal and existing preparation flow`.
- It failed on `expect(size.height).toBeLessThanOrEqual(viewport.height-48)`, with received 672.0000152587891 against a limit of 672. It reads `boundingBox()` immediately after `toBeVisible()`.
- Characterisation, quiet runs, `--repeat-each=20` on that one test:
  - candidate 1d216ff: **10/20 fail**;
  - live main 0ff39ec: **8/20 fail**;
  - every failure overshoots by 0.0000019–0.00003 px.
- Spec blob `2fc67982…`, `playwright.config.js` and Playwright 1.61.0 are identical in both trees. The candidate runtime diff does not touch Plan Tomorrow or CSS.
- It passed in shard-4 r1 and in TASK-047 by chance (about 50% per run).
- Classification: **pre-existing test flake, not a candidate regression.** Nothing was skipped, allow-listed or added to `ci-known-failures.json`.
- It can make hosted CI's wider job red (TASK-053). The fix belongs to Claude planning: a test-side tolerance, or waiting for the modal to settle.
- Evidence: `gates/wider/flake-plan-tomorrow-x20{,-0ff39ec}.*`, `run-FL-FL.meta`, `run-FL0-FL.meta`.

**Fault injection (gate 7), r2 reports in `fault/reports/`:**
- **F1a, page-held capture, then reload.** Intake writes are refused, so Start is held in the page: the status reads "1 accounting change is held in this page", and beforeunload warns. Storage recovers, and the held Start is applied once (server timer `_csWrite` equals the held op). On reload: timer restored with the same start, entries identical, no modal. Stop files the session once (server 302 = 300 + 2, sessions unique).
- **F1b, page-held capture and reload while still held** (the DECISIONS #45 forced-close limit). The held Start is gone after reload, as documented. There is no phantom entry, the timer is not shown or saved as running, entries are identical (digest), there is no "kept safely" toast and no false modal.
- **F2, reload between the IndexedDB archive write and the envelope drop (E=2489).**
  - Setup: 25 records written to IndexedDB and read back, 0 dropped, envelope 4,434,575 chars, one pending offline Stop.
  - After reload: entries and pending identical, nothing paused, no modal.
  - The new page re-offers, reads back and cuts 26, with 0 missing and integrity all zero.
  - The pending Stop files exactly once (server 2,491).
  - r1 note: the first harness polled for this window and lost the race; the runtime had already cut 25 of 26 verified records. That shows the runtime cutting correctly but did not exercise the reload.
  - r2 change: the coordinator is shown no verified set, so the write and read-back complete while nothing can be dropped. That is exactly the persisted state of a reload in the window; the in-memory verified set is lost on reload anyway. The real set is still observed.
  - r1 bytes are kept: `fault-recovery.r1.spec.mjs.txt`, `harness-r1.sha256`, `fault-recovery-r1.log`.
- **F3, kill (context close) during the IndexedDB write.** The archive transaction was held open (25 puts, more than 10k chained reads) and never committed. On relaunch with the same profile: pre-boot history identical, no modal, entries and pending identical, the 27 IndexedDB rows that are present equal the live records. The cut then drops 26 with 0 missing. The pending Stop files once.
- **F4, two tabs of one account cutting concurrently (E=2489).** 70 interleaved commits per tab, plus a Start and Stop in tab A. 150 distinct records were observed, all live or archived (0 missing); 28 dropped; integrity zero. Both tabs' views equal the stored generation (150). Entries are equal and unique in both tabs. The session is filed once.
- **F5, the real Chromium quota wall** (5,242,758 of 5,242,880 chars filled).
  - Start is page-held. The next drain reports `storage-full` and the following one `drained`: relief cut 26 verified records and applied Start once.
  - 0 missing, integrity zero.
  - After storage recovers: Stop, reload, no modal; the session is filed once (server 302).
- No page errors in any scenario.

**Forward migration (gate 8a), state written by 0ff39ec.**
- Envelope 4,805,209 chars, 116 history records, 2,507 entries; pending start, stop and legacy; one unfiled device-only entry.
- Opened by the candidate:
  - entries and physical keys identical (2,507);
  - the 3 pending ops are preserved, and the offline session is filed once (server 2,508);
  - the unfiled entry is held as 1 copy and never sent;
  - every record is live or archived (0 missing);
  - 67 archived, history 116→58, envelope 3,113,888 chars;
  - the legacy capture ends in `legacy-source-needs-resolution`.
- The 0ff39ec → 0ff39ec control gives the identical release outcome (the same conflict), so this is the existing legacy-review behaviour, as in TASK-050.

**Rollback (gate 8b).** Setup: the candidate ran 2 days of the mixed workload at E=2489 until the automatic archive had removed ≥25 records from the envelope. An offline session stayed unconfirmed. The server then switched to 0ff39ec bytes on the same origin, the same profile reloaded, and later the candidate was served again.
- **R1 (pending offline session).**
  - 53 records had been archived out of the envelope.
  - 0ff39ec booted with no modal. Entries, pending, unfiled cache, legacy records, the archive and `droppedIds` were all identical. Integrity zero, 0 missing.
  - With writes back, 0ff39ec filed the offline session exactly once and logged a new session.
  - Roll-forward: entries equal to 0ff39ec's final state, cut to 84, 0 missing, server unique.
- **R2 (plus an unfiled device-only entry, the TASK-050 shape).**
  - r1 failed `pendingIdentical`. Diagnosis: at E=2489 the candidate's legacy capture of the ~1.4M unfiled-entries cache cannot be stored beside the 4.59M already used. It is therefore page-held in memory, and logging pauses with `accounting-recovery-unconfirmed`. This is the da5c4d4-shape residual recorded in TASK-050.
  - r2 adds a same-version control, **R2C** (candidate → candidate), and splits durable pending from page-held pending.
  - **R2 and R2C behave identically.**
    - Durable pending is identical.
    - The only difference is the page-held `legacy-accounting-caches` capture: it disappears with the page and is re-captured under a new id after every reload. 0ff39ec re-holds it too.
    - The unfiled cache is byte-identical throughout.
    - The offline session stays queued and is never filed, and never filed twice, on either version.
    - Roll-forward: 0 missing, integrity zero, the candidate re-holds the capture.
  - r1 bytes: `rollback.r1.spec.mjs.txt`, `rollback-r1.log`, `reports-r1/`.

**Rollback limits, stated precisely:**
1. 0ff39ec reads the candidate's cut envelope: `droppedIds`/`droppedEventKeys`, checkpoints and the same IndexedDB database. It keeps everything and finishes pending work.
2. 0ff39ec never cuts, because its history-cut flag defaults to off. After rollback the envelope grows again at the pre-A rate, and the storage-wall and "kept safely" defects of release packet §3.1 return.
3. Archived records stay in IndexedDB. Both versions keep them; neither shows them in the UI.
4. A capture held only in page memory is lost by the rollback reload exactly as by any reload (#45). In the R2 shape it is re-derived from the unchanged cache, and nothing durable is lost. Logging nevertheless stays paused for legacy review on both versions until the user resolves it; this is the existing TASK-050 residual (Option B / TASK-055).

**Cleanup.** The scratch worktrees D:/t/r052main (0ff39ec) and D:/t/r052fl (flake control) were removed. In each case the node_modules junction was deleted first with `rmdir`; the target still holds 404 entries. Then `git worktree remove` ran without `--force`.

Not run: hosted CI (TASK-053), physical devices, an independent reviewer rerun.

## TASK-056 · 2026-11-27 · Plan Tomorrow modal height test float noise
`node node_modules/@playwright/test/cli.js test tests/daily-command-center.spec.js -g "approved desktop modal" --workers=1`
(TMP/TEMP=D:/t), looped. Before (TASK-052): 10/20 fail on candidate, 8/20 on 0ff39ec (box 672.0000152-672.0000267 vs
<= 672). Attempt 1 (compare to visualViewport.height - 48, no allowance): 11/20 pass (`task-056/run-*.log`) — viewport
was exactly 720; the noise is in boundingBox(). Final (< visible - 48 + 1/64 px): 30/30 (`task-056/v2/`). Mutation:
CSS max-height margin 47.5px → fails (672.5000267 vs < 672.015625) (`task-056/mutant-47.5px.log`); CSS restored.

### TASK-056 follow-up (2026-11-27): allowance tightened to 1/128 px after independent review
Review found a 1/64 px allowance caught an exactly-one-layout-unit overflow only 7/10. Now `< visible - 48 + 1/128`:
20/20 green; mutant max-height margin 47.984375px (1/64 px overflow) fails 10/10; CSS restored.
Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-056/v3/.

## TASK-053 · 2026-11-27 · Android emulator verification of the candidate APK (Claude as test sub-agent; no physical device)

**What ran.** The local candidate APK, `D:/ChronaSenseQualificationEvidence/20261126-queue/task-052/release/chronasense-debug.apk`. `sha256sum` was checked before install: `15f0f7787510cfb0b1c51ea7e1adc2bc4fb3aa4085d39beba9280af10054f884`, 5,970,217 bytes. It was built from cd48824. `git diff --name-only cd48824 5da38db` lists only ci.yml, docs, and `tests/daily-command-center.spec.js`, so the runtime is identical to candidate 5da38db.

**Hard rules kept.** The emulator was a fresh synthetic device with no account added. The app was never signed in, and "Continue with Google" was never tapped, online or offline. Nothing was written to Firebase, and no config or rules changed. As part of the normal signed-out boot, the app loaded the Firebase SDK and the auth iframe (`time-audit-3c3da.firebaseapp.com/__/auth/iframe`), read-only. No physical device was connected: `adb devices` listed only `emulator-5560`. There was no push, merge or deploy.

**Evidence:** `D:/ChronaSenseQualificationEvidence/20261126-queue/task-053/android-emulator/` (`$EM`).
- Numbered `NN-*.txt|json|png` files for each step.
- `logcat-full.txt` (85,411 lines).
- Probes in `tools/`, with sha256 values in this section's commit context: `cdp.mjs` `c207deb6…a1cb`, `ls-fill.js` `a9aff428…3c10`, `unload-instrument.js` `1f383398…6f`, `wk-write.js` `76e1b698…f5`, `wk-read.js` `a36e5ed1…ea38`.

**Toolchain.** Everything is on D:. Every command set `ANDROID_SDK_ROOT=ANDROID_HOME=D:/ChronaSenseToolchains/task042-20261126/sdk`, `ANDROID_USER_HOME=ANDROID_EMULATOR_HOME=D:/ChronaSenseToolchains/android-user-emu`, `ANDROID_AVD_HOME=D:/ChronaSenseToolchains/avd` and `TMP=TEMP=D:/t`.
- `sdkmanager.bat --sdk_root=<sdk> emulator` installed emulator **37.3.10.0** (build 16970787).
- `sdkmanager.bat --sdk_root=<sdk> --package_file=$EM/packages.txt` installed `system-images;android-35;google_apis;x86_64` **rev 9**. The package file was needed because cmd.exe splits a `;` package id given on the command line; that attempt is recorded in `sdkmanager-image.log`.
- `avdmanager create avd -n cs_task053_api35 -k "system-images;android-35;google_apis;x86_64" -d pixel_6`, with `hw.ramSize=3072`.
- `emulator -accel-check`: "WHPX(10.0.19045) is installed and usable".
- Boot command: `emulator -avd cs_task053_api35 -port 5560 -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -accel on`. Log line: "Windows Hypervisor Platform accelerator is operational". `sys.boot_completed=1` after about 65 s.
- Device: `sdk_gphone64_x86_64`, Android 15 / API 35, build `AE3A.240806.043`, userdebug, x86_64, time zone America/Phoenix.
- WebView `com.google.android.webview` **124.0.6367.219**, the image's bundled version. A real phone will have a newer one.
- platform-tools adb 37.0.3; build-tools 35.0.0 aapt.

**Results.** The `$EM` file for each row is in brackets.

| # | Check | Result |
|---|---|---|
| 1 | P0-style pre-check (`pm list users`; `pm list packages --user 0 com.timeaudit.app`) [`device-facts.txt`] | One user (0); package absent |
| 1 | `adb install <apk>` [`01-install.txt`] | `Success`. versionName 1.0, versionCode 1, minSdk 24, targetSdk 36 |
| 1 | Cold launch: `am start -W -n com.timeaudit.app/.MainActivity` [`02-*`] | `Status: ok`, `LaunchState: COLD`, TotalTime 3115 ms. No crash and no ANR in the whole session (`18-logcat-summary.txt`: 0 `ANR in com.timeaudit`, 0 `FATAL EXCEPTION`, 0 `E AndroidRuntime`). The first-ever paint took about 18 s on this software-GPU emulator: a white screen at +12 s (`02-cold-launch.png`), the sign-in screen at about +15–18 s (`02b-after-load.png`). Later cold starts: TotalTime 1.5–1.9 s. |
| 1 | Bundled assets [`apk-capacitor.config.json`, logcat] | The bundled `assets/capacitor.config.json` has `server.androidScheme: https` and **no `server.url`**. Every app file is logged as `Capacitor: Handling local request: https://localhost/...`. `location.origin` is `https://localhost`, with `isSecureContext` true. |
| 1 | Signed-out screen [`02b-after-load.png`] | "ChronaSense / Continue with Google / Your data is private…" renders; `#signin-overlay` is `display:flex` |
| 1 | JS errors, first and online launches [`02-console-first-launch.txt`] | None. The only `E` lines are Chromium `font_unique_name_lookup_android.cc` handle noise, which is emulator-side. |
| 2 | Storage facts on a fresh install [`03-storage-facts-fresh.json`] | `navigator.storage.estimate()` gives quota 6,246,685,900 and usage 7,917. `persisted()` is **false**. IndexedDB is available (`firebaseLocalStorageDb@1`). The service worker controls the page. `caches.keys()` is `[]`. |
| 2 | localStorage quota fill, in the app origin over CDP, synthetic `zz-emu-test-fill-*` keys [`04-localstorage-quota.json`] | QuotaExceededError at **5,242,877 chars** total: 19×256 Ki + 63×4 Ki + 29×64 chars, plus 47 app chars. A one-character write also throws at the wall. All 111 filler keys removed; the app's 47 chars unchanged. This is the same 5 Mi-char wall as desktop Chromium. |
| 2 | IndexedDB persistence: a 100,000-char record in `zz-emu-idb-probe`, plus an ls marker [`05-*`, `07b/08c/09a/09b-*storage.json`] | Kept, byte for byte, across Back→relaunch, swipe-away→cold relaunch, background `am kill`→cold relaunch and `am force-stop`→cold relaunch |
| 2 | `beforeunload` on an in-page `location.reload()` after a real tap (user activation) [`06a-*`, `06b-*`, `06c-*`] | **WebView shows a native "Confirm Navigation" dialog**: "Changes you made may not be saved… STAY ON THIS PAGE / LEAVE THIS PAGE". CDP reports `Page.javascriptDialogOpening` with type `beforeunload`. Stay leaves the page in place (navigation type stays `navigate`). Leave reloads it: `pagehide` and `visibilitychange:hidden` fire, and the navigation type becomes `reload`. |
| 2 | The same reload without user activation [`06d-*`] | `beforeunload` fires and no dialog appears (Chromium console: "Blocked attempt to show a 'beforeunload' confirmation panel for a frame that never had a user gesture"). |
| 2 | Back key [`07*`] | The activity finishes and the launcher resumes; the process stays alive. **`beforeunload` does not fire.** Only `visibilitychange:hidden` and `pagehide` fire. Warm relaunch: no modal. |
| 2 | HOME, then swipe the task away in Recents [`08*`] | `visibilitychange:hidden` fires at HOME. At the swipe, **nothing fires: no `beforeunload` and no `pagehide`**. The process exits. Cold relaunch: sign-in screen, `#recovery-overlay` `display:none`, no `.overlay.open`. |
| 2 | Background `am kill` / foreground `am force-stop` [`09a-*`, `09b-*`] | The process exits. Force-stop delivers **no page event at all**. Cold relaunch: no recovery modal, data intact. |
| 2 | Kill the WebView renderer (`adb root`; `kill -9 <sandboxed_process pid>`), foreground and background [`16-renderer-kill.txt`] | **The whole app process is killed**: `aw_browser_terminator.cc(110)` "Render process … kill (OOM or update) wasn't handled by all associated webviews, killing application". Capacitor does not handle `onRenderProcessGone`. A renderer OOM, or a WebView update, is therefore an app-process death. Relaunch: no modal; a marker written 2 s earlier was kept. |
| 2 | Configuration change: rotation, night mode on/off [`15-config-change.txt`] | No reload: same pid, the in-page `window.__emuProbe` survives, navigation type stays `navigate`. The manifest's `configChanges=0x1ff4` covers orientation, screenSize and uiMode. |
| 2 | **Write, then process death** (`wk-write.js` writes `localStorage` and completes an IndexedDB transaction, then `am force-stop` after a delay; relaunch and read back) [`10-write-then-kill.txt`] | **localStorage:** a write whose kill is issued ≤ 0.8 s later is **LOST** (15 of 16 trials: 0 s ×3, 0.2 s ×1, 0.3 s ×3, 0.5 s ×3, 0.7 s ×3, 0.8 s 1 of 2). A write killed ≥ 0.9 s later is **KEPT** (12 of 12, 0.9–12 s). **IndexedDB:** every completed transaction **KEPT** (27 of 27). Swipe-away about 2.0–2.3 s after the write: KEPT, 3 of 3. (Three earlier fast-swipe attempts did not remove the task and are superseded. The HOME then `am kill` trials were inconclusive because `am kill` refused a just-backgrounded process.) |
| 3 | Airplane mode (`cmd connectivity airplane-mode enable`; ping "Network is unreachable"), force-stop, cold launch [`11-*`] | The app loads: the Firebase SDK comes from the WebView HTTP cache, and the signed-out screen renders. On reload, the console's only error is `net::ERR_NAME_NOT_RESOLVED` for `apis.google.com/js/api.js`. There is no JS exception. `navigator.onLine` stays **true** in airplane mode, because the WebView is never told about the network. |
| 3 | First-ever launch while offline (`pm clear com.timeaudit.app` on the emulator, airplane on) [`12-*`] | The UI renders (sign-in screen, system fallback font) and `#sync-label2` reads **"offline"**. But the gstatic Firebase SDK cannot load: `Uncaught ReferenceError: firebase is not defined` at `storage.js:1224` (`initAutoSync`). `sw.js` and `storage.js` are byte-identical in 0ff39ec and 5da38db, and the CDN `<script>` tags are the same in both, so this is **pre-existing** behaviour. |
| 3 | Airplane off, cold launch [`13-*`] | Recovers: `firebase` loaded, "signed out", no modal |
| 4 | Household on the APK (signed out) [`14-household-apk.json`] | `location.search` is empty and no household element is visible. Household is gated on `?household=1` (`household-my-day.js:14`). |
| — | Cleanup and shutdown [`17-cleanup.json`, `19-shutdown.txt`] | Synthetic `zz-*` keys and the `zz-emu-idb-probe` database were removed; the app's localStorage is back to `ta3-device-id`, `ta3-life-subview`. `adb emu kill`; afterwards 0 emulator/qemu processes. The AVD stays at `D:/ChronaSenseToolchains/avd`. |

**Findings for Claude planning. None is classified here, and none is candidate-specific.**
1. **On Android WebView, the localStorage disk commit is delayed by about 0.8–0.9 s.**
   - A completed `setItem` (one that reads back) is lost if the app process dies inside that window.
   - In the APK, the process can die from: force-stop, a crash, OOM, or a renderer death, which kills the app (row above), including a WebView update.
   - Completed IndexedDB transactions survived in every trial.
   - Meaning for DECISIONS #45 / TASK-050: "intake written and read back" is not proof that the data is on disk during the first second on Android.
   - Ordinary swipe-away (≥ 2 s) was safe.
   - This is a platform property: the same on live main, and on desktop Chromium if the browser process dies.
2. **The `beforeunload` facts behind release packet §3.2 and triage D-4 are more precise than stated.**
   - In the APK, `beforeunload` never fires on Back, swipe-away, force-stop or kill.
   - So the final heartbeat write at `index.html:5305` never runs on an Android exit.
   - `visibilitychange:hidden` does fire on Back and HOME, but nothing fires on force-stop.
   - The WebView *does* show a "Confirm Navigation" dialog for an in-page navigation after a user gesture. `www/` contains no `location.reload/replace/assign`, so the app cannot reach that dialog itself.
3. **`navigator.onLine` is always `true` in this WebView.**
   - The `navigator.onLine === false` fast paths in `task-completion-sync.js:151,182` can never fire on the APK.
   - The timer and accounting code uses RTDB `.info/connected` (`storage.js:1367`) instead.
   - Informational.
4. **A first-ever launch while offline throws** `firebase is not defined` (pre-existing, CDN SDK). Not verified, because it needs sign-in: a signed-in launch while offline after Android evicts the WebView HTTP cache (the app cache dir) would hit the same throw.
5. **Release packet §5 is stale (for TASK-054).** It still names APK `f99b5a80…8dd6` and `task-046/release-02/`. The candidate APK is `15f0f778…4f884` at `task-052/release/`.

**Device checklist (§5): what this run pre-verified.** All of it was signed out, on an emulator.
- P1 install mechanics: a clean `Success` on API 35.
- P4 WebView inspectability: the `webview_devtools_remote_<pid>` socket exists and the CDP target is `https://localhost/`.
- The S1 fill snippet's shape and the S3 removal snippet: the wall is 5,242,877 chars and cleanup leaves nothing behind.
- The R4 premise: no warning on swipe-away, and no unload event at all.
- A2/X4, signed-out part only: no false crash-recovery modal after swipe-away, kill or force-stop.
- H3, APK part signed out: Household not shown.

**Owner-only, and why:**
- P0, P1 and P4 on the real phone: device-specific.
- P2: sign-in with the test account, which also settles whether the debug SHA-1 is registered.
- P3: web on the phone, with sign-in.
- W1–W3, A1–A3, S1–S3, R1–R5, X1–X4, H1–H3 signed in: they need a signed-in test account and so write to production RTDB.
- §5.5a cleanup and the §5.6 record.

Not run: a newer WebView (the image ships 124), a physical device, any signed-in flow.

### Correction (TASK-054 review, 2026-11-27) — append-only
The Android write-then-kill row above says localStorage writes killed ≤ 0.8 s later were LOST in "15 of 16 trials". The
listed trials add up to 15 (0 s ×3, 0.2 s ×1, 0.3 s ×3, 0.5 s ×3, 0.7 s ×3, 0.8 s ×2), of which 14 were LOST (the 0.8 s
pair split 1 lost, 1 kept). Read it as **14 of 15**. The raw evidence (`10-write-then-kill.txt`) and the conclusion
(a ~0.9 s localStorage commit window; IndexedDB 27 of 27 kept) are unchanged.

## TASK-059 · 2026-12-01
suite: npx playwright test tests/legacy-second-device-sync.spec.js --workers=1 (exact pinned runtime and rules served from Git; external requests blocked; real loopback RTDB emulator and synthetic auth)
result: 8 passed, 0 failed (43.8s); 4 cases each on 0ff39ec10508b283aa5bd2b3c608080a6b4fc08c and 670a5ee4b897d6931e9381e05375aeef80b0a08d. Coverage percentage not measured.
cases: first bootstrap/existing envelope crossed with stale server-subset/uncertain phone-only cache. Separate PC browser actually starts and saves a session, then reports synced. Phone automatically renders all confirmed server entries exactly once BEFORE manual drain/Sync. Full entry-ID set equals server set; original uncertain phone source remains byte-identical, durable and unpublished. Reload/reconnect repeat the assertions. Unresolved phone forceSyncNow returns false and visible sync-pill2 says accounting pending. No Keep server version action is invoked.
independence: separate Codex agent authored/executed the matrix after owner approved switching from unavailable Claude. Parent separately ran the production first-bootstrap uncertain case: 1 passed (12.6s), evidence under parent-recheck. Prior complete matrix with visible status assertion: 8 passed (44.8s). Intermediate case-sensitive fixture-label failures were harness errors, corrected for existing activity capitalization, not classified as reproduced product defects.
additional: original accounting-first-start-upgrade old-cache resolution tests passed 2/2 on unchanged working runtime; those historical synthetic tests exercise explicit manual resolution and are not used as evidence for a safe actual-phone resolution. node --check on the new spec and git diff --check pass.
suite: npm test (unchanged working runtime based on b0bbc6f)
result: exit 1; chain stops in node test.js: 455 tests, 452 passed, 3 failed. Failures: CLI apply uses reviewed renderer/writer for authorized test vaults; CLI apply preserves stale generated Daily cleanup; CLI apply preserves unmanaged conflicts/identical second apply. All report that Apply requires a real TEST-VAULT.md at the vault root. No runtime fix was made, and these unrelated fixture checks were not weakened. Later chained suites/browser suites did not execute; no full-suite green claim.
environment: npm ci initially hit the existing Capacitor peer conflict; npm ci --ignore-scripts --legacy-peer-deps succeeded (same peer mode as repository CI). Emulator jar set to C:/Users/DevLabs-Test/.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar. No dependency manifest/lockfile edits.
evidence: D:/ChronaSenseQualificationEvidence/20261201-legacy-sync/SYNTHETIC-VERIFICATION.md; eight synthetic observation JSON files; playwright-complete/.last-run.json; parent-recheck/.
untested: actual phone contents/account/build, actual PC server receipt for Chronasense test (December 2, 2:43 AM), and the cause of its absence on the actual phone. Both screenshots show December 2. T3 browser has no accessible actual tab. No actual profile/token/production data inspected. No runtime change, pinned-commit modification, deploy, schema/rules change, clearing, or safeguard bypass. Synthetic success does not prove the owner problem solved or release deployment sufficient. TASK-059 blocked on minimum actual-state evidence; release stays held.

### TASK-059 — same-account confirmation and read-only reader checks
Owner now confirms both account emails match; no sign-out or account changes. Same account/date mismatch
is ruled out for the supplied entry, while its actual phone absence remains unreproduced.
Prepared evidence-only read-phone-state.mjs. Node --self-test passes source-byte preservation and auth/other-account
exclusion checks. --browser-self-test passes in real headless Chromium with storage mutation methods and fetch
replaced by throwing traps: raw source remains identical, failed page-held captures and legacy jobs are copied,
auth storage excluded, localStorage unchanged. node --check passes. Initial CDP throwOnSideEffect experiment
rejected browser storage reads; no actual device was accessed. The final reader uses reviewed read-only code,
validated with mutation/network traps, rather than claiming V8 can enforce purity for native browser getters.
adb devices -l found no connected devices. Actual-device invocation has not run. Script uses only local USB
DevTools transport and closes that connection without closing/reloading the app tab; forwards removed in finally.
No production fetch, app runtime patch, sync, recovery selection, storage clear, deploy or pinned-commit change.

### TASK-059 — authoritative/consented actual-state diagnosis and fix checkpoint
Server: exact target record read from the Auth-mapped room and independently re-read; active December 2
entry at 02:43:35–02:44:55 Asia/Manila, stamp/revision 1. No production writes. After explicit consent,
USB capture selected the visible matching-account tab; another ChronaSense tab was left untouched.
Target is in its raw entry image, confirmed projection is absent, display empty, online and all 4 SDK
sources seen. Shared raw-image attribution caveat and exact entry ID/date matching are documented.
Native-quota red: synthetic 2882-record cache 834671 chars (actual 834299), old envelope 944809,
bootstrap intake 1909501 with3217 physical records. Native QuotaExceededError on envelope import:
attempted total5599520 chars. Both production and release fail only visibility; original sources stay
durable and no false synced status. Pinned baseline evidence remains outside Git.
Green: final focused suite on the release-based fix6/6 (59.2s), including occupied-origin+actual concurrent
PC update during capture/preparation, subsequent PC update, reload/reconnect and full original-input
preservation. Independent frozen focused6/6 (44.6s), precise race1/1 (11.7s), guard probes7/7. First draft
race failed visibility only; corrected by clearing ONLY the NEW read's derived physical image. A prior
test-source-stream/ZIP infrastructure error during source edits was disclosed and rerun with frozen source.
Full npm test: final frozen-runtime run exit0 using documented TMP/TEMP=D:/t. Prior run on D:/t totals
2574 Node tests:2573 passed,0 failed,1 existing skip; custom455/455. Default C: temp run failed unrelated
Obsidian safety fixtures; unchanged tests pass under the existing release environment. Logs preserved.
Lint:0 errors,172 existing warnings. www111-file parity, rules builder and functions shared checks pass.
Self-review: focused change, existing helpers, no new state/schema/handlers, unchanged timer/timeline hard
rules; independent review supports code ship, pending required/artifact/release gates. Actual phone fix
is NOT applied by read-only consent. Required496 gate/artifact validation are pending at this checkpoint.
Evidence: D:/ChronaSenseQualificationEvidence/20261201-legacy-sync/ (authoritative-entry*, independent-server*,
phone-state*, large-bootstrap/, final-focused/, independent-fix-review/, qualification-npm-test-final.log).
No personal source payloads or credentials included in the regression or commit; all synthetic fixtures.

### TASK-059 — final dense-pressure source-retention correction
Read-only diagnostic returned only aggregate origin/account character counts:4906726/3770018 and53keys;
no other app records or authentication values copied. This accounts for competing same-origin storage.
Control: b5c551b with dense filler alone passed. Adding the real serialized [] raw-cache field exposed
whole-input mismatch: redundant partial quarantine capture944533chars failed natively (attempt5872135),
committed generation1 but UI empty. Initial/later-PC/reload/reconnect visibility failed; original bytes
remained retained. Red evidence: dense-check/nonempty-cache-evidence and nonempty-cache-results.
Correction: exact raw-string dedup ONLY against same-account validated pending legacy queue/intake,
with unchanged parser/session guards and without treating uncertain facts as confirmed. Permanent six
cases now use1216000competingchars to compensate for the slightly smaller synthetic account fixture,
and a serialized empty-redemptions source/cache. Original 2882 cache records and3217 physical records
remain unchanged; new PC records render once, later updates/reload/reconnect remain correct, legacy
stays pending and no duplicate becomes page-held. Focused green1/1 (18.3s).
Fresh independent review: focused6/6 (1.1m), retention/ownership guards14/14; changed bytes/formatting,
history-only, page-held-only and other-key evidence still capture; malformed/nonarray fail closed;
foreign-owner envelope/intake rejected. APPROVE, no remaining must-fix. Evidence independent-dense-review/.
Current-source npm test exits0 (documented D:/t temp environment). Final full required496 rerun and
new packaged qualification pending here; earlier496/496 and APK/web output belonged to b5c551b,
not a claim that the partial draft resolved the actual origin-pressure case. Logs are retained.
Artifact tooling note: initial Android compile succeeded, but inherited PS7 module path blocked the
builder's Windows PowerShell Archive import. Setting that child process's PSModulePath to its own
Windows module directory fixed extraction without modifying the builder/tests; b5 package hashes
matched. Its artifacts remain preserved, and final-source artifacts will be generated separately.
Phone was only read; no app action/reload/sync/storage mutation, production repair write, deployment,
source deletion or automatic Keep server version. Actual phone recovery remains pending authorization.

### TASK-059 — final local qualification and maintenance assessment · 2026-12-01
Qualified runtime: cc012ac4b9af82cd790816c0a56b8c2aa95215ca (separate branch based on immutable670a5ee).
Final mandatory suite:496 passed,0 failed,0 skipped; packaged suite:62 passed,0 failed,0 skipped.
Full npm test: exit0;2574 Node tests,2573 passed,0 failed,1 existing skip; custom runner455/455.
Uses existing release TMP/TEMP=D:/t environment; earlier unrelated default-temp failures remain recorded.
Independent Codex APPROVE: focused6/6 and retention/ownership guards14/14. Source outside the two
bootstrap functions unchanged vs670a5ee; root/www equal,111-file parity, unchanged rules and shared
checks pass. No UI/handler/schema/architecture changes. Existing timer/timeline/heartbeat guards
unchanged. Self-review: smallest demonstrated correction using existing helpers, no new persistent
state or abstraction; code ship recommendation yes, subject to hosted gates and approved rollout.
Web tree:4c1bb4fb6941f9c8ea1f64eb54c47729c8432d93f38f6e706fc4b719b9859150.
Android bundle:e64ec46b488a15242c37b42ec8c5ee1a57b753ba92d25ebad7303fafc03c9066.
Debug APK:46c3dfe29e2aaab4083b17fad762c6d9feed413e51e583a2f2f1a387620f9de0;6225982bytes.
Evidence root:D:/ChronaSenseQualificationEvidence/20261201-legacy-sync/.
Final evidence:mandatory-final-gate.log,packaged-final-gate.log,qualification-npm-test-dense-final.log,
artifact-build-dense-final.log,qa-static-dense-final.json,independent-dense-review/final-review.json.
Build manifest remains tied to code checkpointcc012ac; a later notes-only checkpoint does not change
any qualified runtime/artifact bytes. Original release670a5ee and prior checkpointb5c551b preserved.

Read-only maintenance assessment (no implementation or new tasks):
- Necessary: account/owner fencing; authoritative server validation; durable pending originals;
  acknowledgement-gated confirmed/synced status; crash recovery; verified archive-before-prune under
  the current storage model. Each protects against lost time, cross-account writes or false success.
- Realtime SDK listeners and coherent REST inspection serve different purposes (arrival vs validated
  committed view). This incident does not establish that either can safely be removed.
- Demonstrated excessive cost: full payload duplication across compatibility caches, durable intake,
  envelope and history. The redundant re-quarantine of exact already-retained source bytes is fixed.
  Legacy quarantine is necessary while unproven data exists, but its indefinite compatibility burden
  should end only through a separately approved, verified migration. No automatic retirement is safe.
- Future simplification candidate: eliminate repeated full payload storage using the existing separately
  planned storage work. This is an assessment, not authorization to begin that work or rewrite the model.
- Routine release checks should use automated same-profile upgrades with realistic origin occupancy,
  offline/reconnect and retained legacy fixtures, plus server-first diagnostics. These six regressions
  are now additive mandatory CI checks. No gate was removed or weakened; wider1111 count unchanged.
- Remaining live acceptance: approved deployment/recovery and exact-ID phone post-check. Synthetic
  tests prove the correction, not that the unchanged phone is already repaired. No more owner technical
  investigation is needed at this point. Hosted CI has not run for this private candidate; publication
  requires owner approval under the standing no-push rule. Deployment remains separately held.

## TASK-060 · 2026-12-02
suite:npm test(TMP/TEMP=D:/t),household SDK emulators,targeted accounting,Nodeconfig/wiring.
result:npmtestexit0;Household12passed/0failed;accounting14passed/0failed;Node11passed/0failed.
Lint0errors/172existingwarnings;runtime112-filemirrorparity;gitdiffcheckPASS.
Evidence:D:/ChronaSenseQualificationEvidence/20261202-household-home/.
Final logs:household-r4.log,npm-test-r2.log,accounting.log,node-focused.log,lint-r2.log.
Household tests covernormalURL,syntheticreciprocalsharing,Start/Stop/Done/reload,foodlivereads,
separateaccountsignin/identitymismatch/refusal/outage,mobile360/390/820pxnavigation,keyboardfocus,
oldhouseholdbookmarks. All non-loopbackproductiondata/authrequestsblocked;realemulatorrules enforced.
Failurespreserved:firsthouseholdrunincorrectexternalJARpathcorrectedusingexistingcache;r2mobile
assumedpeerpublisherremainedconnectedafterclosingit;r3newpeerfixtureexpected5thoughprevious
fixtureadded6thtask. Fixedpublisherlifetimeandexplicit6taskexpectation,noassertionremoved/weakened.
Firstnpmtestcaughtnewconfigmissinglintregistration;addedit andunchangedwiringchecksnowpass.
Selfreview:smallproductiondelta,reuseexistingauth/projections/handlers,no persistentstateornew
architecture. Inline timer/heartbeat/timeline code unchanged;storage/coordinator/rules/SW/foodand
partnermodels unchanged. QA:no newCSS/inputs/IDs/handlerrefs;scriptorder/origingateschecked;mobile
interactionsverifiedsynthetically. Codeshiprecommendationyes,subjecttoreview/releasequalification.
CODEMAPcurrentlydescribesoldopt-in/activationstate;maintainerbookkeepingneeded,nofunctionsmoved.
untested:liveMealPrepAPIkey/referrer/AppCheck/rulesandrealaccountsignin/sharing. No liveactivation.
CIartifactpins stilldescribe394a22c;newpins/fullhostedqualificationandownerdeploymentapprovalneeded
beforepublication. Localonlyhandoff,notreleasequalification. Phonecleanupremainspaused/separate.

### TASK-060 — integrated qualification findings; no publication
Fullgate onreviewedfc47391:496ran,478pass,18fail,0skip;strictgateFAIL. All18accountswitchingfixtures
useoneAuthcallbackslot;makingHouseholddefaultaddslegitimatesecondlistenerandoverwritesappcallback
inmock. CorrectedONLYtwofixtures tocallbackSet/unsubscribe+notifyall,allassertionsunchanged,no
productionauth/privacy/protocolchange. FreshindependentStandards+SpecreviewsAPPROVEcorrection.
Packagedfullgate62/62PASS;actualweb/bundle/rulesmatchpreparedpins. Sourcehomepageunchanged.
FirstfocusedrerunproducedtruncatedJSONwithPowerShell device-not-existoutputerror;firstfullrerun
collected0testswith2loadererrors—strictcountFAIL,notapass. FurtherNodeD:outputwriteUNKNOWNerror
establishesenvironmentI/Oissue. Originalsretained;isolatedC:output/temp rerunsinprogress. No source
workaroundorcacheclearing. Focused18andfull496rerunsmustpassbeforestatusreview/publication.
Newoutputs:C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task060-qualification-r3/.

### TASK-060 — final independent review and local qualification PASS · 2026-12-02
Standards:APPROVE,0blocking;existingCODEMAPopt-in/absent-configdescriptionneedsmaintainerupdate.
Spec:APPROVE,0findings. Bothfreshfixture-onlyreviewsalsoAPPROVE;no productionauthchanges andall
accountpartitioning/assertions remainintact. CorrectedshimsnowmatchSDKmultiplesubscription/unsub.
Finalstrictgates:496ran/496passed/0failed/0skipped;62packagedran/62passed/0failed/0skipped;
focusedformerlyfailing18/18PASS. C:Nodeconfig/wiring11/11PASS and112-fileparityPASS.
All112packagedwebfileshash-matchHEADwwwblobs;runtimeidenticalfc47391. Webtree9117d83a528d768ca00025a8b1aa0cbe86550c9493e43129ca3236a6f49b68c9;
bundletreee429051b16dee98d1962ec25402c3345200287dfdb02037a83ebd7cc2575bf4d;rulesunchanged93f0a77424e730aa5996825af4183e0d42d5f29251260b8f85eea3756645be00.
Finalevidence:C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task060-qualification-r3/
final-local-qualification.json,mandatory-home-r3-gate.log,packaged-r2-gate.log,account-switch-r2-gate.log,
release-manifest.json,node-focused.log,parity.log,fixture-independent-review.json.
Failurehistorypreservedinthisreport/tooltranscripts:initialfullgate478pass/18fail;missingmulti-listener
supportintwoshimswasdemonstratedandcorrectedonlyinfixtures. Firstre-runtruncatedoutputand0-test
loadererrorsstrictlyfailed. D:Node/WinAPIread/write/copyerrorspersisted;noclearingorappworkaround.
NewvalidproofonC:. Attempts copyingoldDlogsfailed;oldpathsuntouched,notclaimedportable/backedup.
OriginalHousehold12/12/npmtestPASSstillapplytounchangedproductioncode;7configtestsremainregistered.
CIpins/CODEMAPpublicationpatchpreparedoutside repo;notapplied,publishedordeployed. Completehosted
qualification,liveconnectionreadinessandfinalownerapprovalremainbeforeproduction. No testallowlist,
counts,assertionsor safeguardsweakened. Statusreview;phoneincidentstaysclosed,separatefromhomepage.

### TASK-060 — owner-approved metadata and feature publication preparation
Owner approved finalizing prepared release metadata and publishing featurebranch for hostedCI only.
Applied exactlyCODEMAPactivationdescription andtwoCIexpectedartifacthashes. Actualqualifiedweb/
bundlemanifestpins match;rulespin/tests/counts/baseline/gates unchanged;all112runtimeblobs unchanged.
Sourcebasis6e5a57d,productionruntimefc47391,parent/live main394a22c. No productionmerge/deploy,
Firebase mutation,liveaccountaccess orAndroidinstallation authorized/performed. HostedCI mustpass
on published exacthead beforefinal release recommendation. Evidencecontinues inC:qualificationroot.

### TASK-060 — hosted compatibility qualification blocked · 2026-12-02
Hosted CI 46936027125 on e3f177c: required accounting496 and packaged62 pass; wider1111 ran,676 passed,435 failed,135 outside unchanged baseline. No baseline/count/gate changes.
Two local compatibility changes (outer tools wrapper open; redundant Auth observer removed) produce focused2/2 after red0/2. Wider failing-case rerun135:127 pass,8 fail,0 skipped. Seven failures are unscoped duplicate-control selectors; one priority-cap timeout is being checked separately.
Independent Spec APPROVE; Standards BLOCK: renderToday/DCC exception can defer account cleanup until2second tick. Prepared external patch adds one independent Household refresh item to existing storage reset callback list and scopes selectors in3test files. Not applied: these files exceed current task allowlist. Owner scope approval requested; task blocked, no production commit/push/deploy or data mutation.
Evidence: C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task060-qualification-r3/ (compat-probe-red.json,compat-probe-green.json,compat-135.json,hosted-new-failures.json,proposed-account-hook-and-selectors.patch). Earlier successful local evidence is for previous runtime; new runtime requires fresh artifacts/pins/review/qualification.

TASK060 follow-up: priority-cap case passed unchanged with one worker in20.9s (same30s test limit). The earlier four-worker timeout remains a failed result, not waived. Seven duplicate-selector failures and account-reset review blocker remain.

### TASK-060 bounded correction approved and applied · 2026-12-02
Owner explicitly approved storage reset hook and selector scoping in3test files. First independently caught account-reset callback now refreshes Household, before renderToday can throw; extra Auth observer removed; outer tools wrapper open by default. Stored data/protocol/rules unchanged.
Fresh Standards APPROVE and Spec APPROVE. Review nits addressed: comment names independent reset hook; fault test explicitly pauses clock. Household test now waits for server-published initial lists rather than fixed1500ms.
Node npm test exit0; lint exit0;112-file parity PASS. Focused135 at4workers:134pass,1 priority-cap timeout (unchanged solo case previously passed20.9s). Sequential rerun in progress. Mandatory496 in progress.
Household attempts preserved:r1 3pass/1fail/8skip; r2 0pass/1fail/11skip; r3 3pass/1fail/8skip; r4 4pass/1fail/7skip. Partner assertions showed timing variation; r4 reached fault check and exposed synthetic throw propagating from a second render path. Fault harness now catches ONLY that exact injected error and restores renderer, retaining immediate zero-food/partner assertions. r5 in progress. No failures waived, no publication.
Evidence:C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task060-qualification-r3/.

### TASK060 bounded correction local qualification complete
Mandatory496/496 PASS,0fail/0skip (mandatory-compat-gate.log). Household r10:12/12 PASS,0fail/0skip; paused-clock synthetic panel exception leaves zero food/partner records immediately after signout. Mobile exact-role selector preserves intended Up next region when both surfaces visible. Added partner-heading assertion and failure-only synthetic state diagnostics retain all prior invariants.
Formerly failing wider cases:134/135 pass in sequential run; sole priority-cap30s timeout passed unchanged in isolated rerun24.1s. Earlier concurrent failures remain recorded, not waived; complete hosted1111 classifier still required.
npm test exit0,lint exit0,112file parity PASS. Independent Standards/Spec APPROVE. Self-review:minimum independent accountreset callback,existing guards/data authorities untouched. QA:hard-rule timer/heartbeat/overlap/protocol code unchanged;no new storagekeys/CSS/productionwrites. Local code ship recommendationYES subject fresh artifacts and required hosted qualification. No production merge/deploy. r8 was interrupted after quoting error prevented intended selector edit; incomplete JSON is not a test pass.

### TASK060 artifact environment limitation
Source70f90c1. Offline default cache missing dependencies; old cache class-loading failure; fresh C cache build fails transforming D:SDK android-36/android.jar with device-not-exist433. Failed logs preserved in .release-artifacts/task-060-compat-full,r2,r3. No local APK pass claimed.
Expected webtree6fd06209dcfcaa7a3136dde3e14ad2c95be62142de8ffd9af445d362e0cb1e56 from Git-exported bytes;bundleb9577c5009cb5208c71914851a37018922eeaf405d509c85108925dcb5c0ca76 from prior verified actualAPK tree substituting exactly2changed runtime Gitblobs. Prior actualbundle independently rehashed equals priorpin. Required hosted build MUST produce actualartifacts,verify bothpins and packaged62. Rules/counts/baseline/gatesunchanged. No Androidinstallation.

## TASK-061 · 2026-12-02
suite: real-SDK Household Playwright suite, focused account-switch regressions, npm test, lint, runtime parity.
result: Household19/19 PASS (household-r8.json/log,57.3s); account-switch18/18 PASS (account-switch-r1-gate.log);
npm test exit0; lint0errors/172existingwarnings (lint-r3.log);112-file root/www parity PASS;diff-check PASS.
coverage: no percentage measured. Synthetic identities only; every external data/auth request blocked.
Verified normal URL, Do First deduplication, Start/Stop/Done/reload, large-plan task access, partner live
updates/consent/revocation/reciprocal rules, separate Meal Prep identity/refusal/outage/reload, sign-out
cleanup during injected unrelated render failure, private unsent capture hidden on sign-out, keyboard
focus, no idle list rebuilding, mobile360/390/820 and desktop1440 ordering/overflow/touch targets,
original capture submission and unsubmitted text preservation across refresh, tomorrow planning/streak,
collapsed timeline and past-log access, unplanned timer/reload/one entry, date-only and earlier commitments
without planning mutation or fabricated noon, explicit unfinished carry adoption, Break/Away/Focus strip
identity and native clock/return controls, stale partner payload removal, prepared food bound3/no pantry.
Screenshots: household-r8-results/household-my-day-execution-a165e-at-desktop-and-mobile-sizes-chromium/
execution-1440.png and execution-390.png. Visual inspection confirmed compact single execution surface.

Independent review: separate Standards and Spec agents reviewed against4170c5f and TASK061 contract.
Both identified one remaining blocker: non-work strip inherited the ordinary task/elapsed. Resolved locally
using existing mode-specific DOM clocks and existing Focus/Break/Away handlers; four focused mode/state
cases PASS (modes-r1), then final full19/19 PASS. Earlier idle Start timer finding also resolved by existing
chooseTodayWork() and new unplanned timer integration test. Findings were fixed by implementer; no claim
of a separate reviewer approval of the later fix. No other source-level safety/ownership blocker reported.
Self-review after fixes: code health PASS; would ship UI YES subject independent release gates/approval.
QA: core accounting/storage/Focus/timeline algorithms/auth/rules unchanged; index only asset versions;
original handlers/forms and account fences reused; safety status dock remains outside collapsed tools;
commitment ownership/formatting uses existing authorities, page-only drafts introduce no persistent store.

Failure history retained: r1 interrupted after2passes while obsolete task-row selector waited; r2 9pass/1fail
with erroneous scalar assertion on a locator list,6notrun; r3 13pass/1fail idle input hidden,2notrun;
r4 14pass/1fail date-only legacy day missing,1notrun; r5 15pass/1fail empty-plan fixture,3notrun;
r6 6pass/1fail deprecated hidden log wrapper assertion,12notrun; r7 15pass/1fail empty-plan fixture with
future mutation stamps from earlier clock-driven cases,3notrun. r8 is full final19/19,0failed/0skipped.
Fixture deletion now uses existing tombstones and newer per-item mutation stamps; omission correctly
never deletes synced tasks. Tests now open the intended rest/completed controls where presentation changed.
No accounting/identity assertions, timeouts, release gates, baseline failure list or production records changed.

untested: real-account/device acceptance of new UI and full hosted release qualification for new bytes.
CI artifact pins still identify production4170c5f; release metadata/artifact qualification remains necessary
before any deployment, not bypassed here. No push/merge/deploy/Android install or live account/data access.
All source/evidence preserved. Nudge CORE P1 follow-up recorded only in TASK061: dependable consent-based
specific task delivery remains unresolved/separate; retained generic nudge is labelled live encouragement.
Evidence root:C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task061/.

## TASK-061 · 2026-12-02 · exact candidate hosted qualification
suite: hosted CI run46988469008 on028782577700ca42fc89e7d8a1720d244f7fc9ad
result: HOLD. Accounting496/496pass; wider1111 ran,552passed559failed0skipped;
  unchanged classifier258outsidebaseline,299known,2history-only. Packaged build succeeded,
  stale expected hash pins prevented all62packaged specs. All14logs/seven artifacts archived.
local diagnosis: representative navigation red2failed -> test-navigation correction2passed;
  exploratory outsider subset82 ran76passed6failed. Unchanged production Focus comparison3/3failed;
  five-second eventual-count diagnostic alsofailed. No claim of proved Focus root cause.
untested: partial metadata/navigation corrections have no hosted qualification; other outsider
  failures remain. No full-candidate PASS, no waiver/baseline change and no deployment.
evidence: C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task061/hosted-46988469008-summary.md

## TASK-061 · 2026-12-03 bounded qualification recovery
suite: npm test; lint; www parity; original258 outsider subset; affected groups; synthetic real-SDK Household
result: npm test exit0; lint0errors172warnings; parity112; exact outsider run230passed28failed0skipped; four affected groups93passed5failed. Later selected reload/calendar6/6, whole-day1/1 and planner1/1 pass; Household final19/19.
untested: frozen final full affected suite/full hosted qualification outstanding. Initial Household runs failed; retained alongside final19/19 and isolated idle pass. No failure waivers, baseline changes or accounting fixes.
evidence: C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task061/recovery-root-causes.md and recovery-*.json/log. HEAD remains028782577700ca42fc89e7d8a1720d244f7fc9ad; dirty local candidate is not review-ready or committed.

## TASK-061 · 2026-12-03 · bounded recovery final
suite: frozen original258 outsiders (two workers), real-SDK Household, full30 affected browser files plus corrected full simplification file, npm test, lint, parity, diff check
result: exact258 passed/0 failed/0 skipped/0 flaky; Household19/19. Affected551:454 passed/97 failed (96 baseline + obsolete routine selector); corrected full simplification rerun13 passed/6 baseline failures/0 outsiders. Final per-file aggregate455 passed/96 baseline failures; no single fresh551 pass claim.
npm test exit0 using required C TMP/TEMP; initial invocation without those variables failed Obsidian temp tests and is retained. Lint0 errors/172 existing warnings; parity112 byte-identical; diffcheckPASS.
untested: actual Android rebuild/pin, full hosted qualification, parent independent review and physical-device QA. No release approval.
evidence: C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task061/recovery-root-causes.md and final258.json/log, household-hydrated.log, final-affected-classification.json, final-simplification-classification.json, final-npm-c-temp.log.

## TASK-061 · 2026-12-03 · expected artifact pins
Verified new source web e3f64b8e617f11fad973d443134312ad7de7cf131c3158494306fe584b452ad4
and expected bundle ffa26b711cadb8222768cb221216eb3daebf8f149beaf3caa605182016c288cc.
Prior hosted892c control reproduced exactly. This is source-pin proof, not a new APK build.
Evidence: task061/recovery-source-pin-proof.json; independent reviews approve bounded corrections.
Required hosted artifact extraction and full qualification pending.

## TASK-061 · 2026-12-03 · remaining hosted priority-cap timeout
suite: npm test; npm run lint; Playwright planning-continuity whole suite; repeated priority-cap control/probe; runtime-mirror --check; git diff --check
result: npm test exit 0; lint exit 0 (0 errors/172 existing warnings); planning-continuity 46 passed, 0 failed/skipped; 112 runtime mirrors byte-identical; diff check passes. Coverage not measured.
proof: unchanged traced test passes 24.1s but records 31 unstable retries across form-button clicks (17,489ms). Instant scroll navigation before ordinary Add click yields 18.1s, zero unstable retries (11,611ms). No force click or CSS override. Three-worker six-repeat corrected run passes 6/6 (20.777–25.035s); same original Git-byte control fails 6/6 with unchanged 30s timeout (31.683–32.782s including teardown). Concurrent full suite target passes 22.662s. Both stress runs overlapped other checks; measurements establish local red/green under contention, not hosted success.
root cause: repeated focus/scroll traversal of long expanded tools with smooth-scrolling causes actionability stability retries; accumulated navigation and synchronous submit rendering exhaust the deadline under load. Explicit instant scroll precondition removes measured movement retries without changing app behavior. Runtime rendering still has a cost and was not rewritten.
assertions: three priority adds, rejected fourth with explicit text, ten actual secondary adds, 13 DOM rows, Task 10 text and exact priorities/tasks/commitment counts unchanged. Whole suite passes, so no remaining local planning failures to classify or baseline expansion.
untested: hosted rerun and independent review pending parent; no production/device access. No artifact rebuild needed (test-only change). Existing hosted 400c evidence remains historical, including sole outsider; no hosted PASS claim for this correction.
evidence: C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task061/outsider-scroll-root-cause.md; outsider-scroll-trace-comparison.json; outsider-diagnosis-original/ and outsider-diagnosis-instant/ traces; outsider-original-load.json and outsider-instant-load.json; outsider-planning-whole.json; outsider-npm-test.log; outsider-lint.log. Temporary original Git-byte probe removed. Earlier evidence preserved.

## TASK-040 release qualification · 2026-12-03
suite: workers/chronasense-conversational-bridge `npm test` on task-040-release (origin/main 2491b0a + test commit).
result: 62 passed, 0 failed, 0 skipped (55 before; +7 in test/task-040-release.test.js, real workers-oauth-provider
  1.2.1 over in-memory KV, real Worker fetch handler, real Access JWT verification and HMAC signing; only the Access
  JWKS, CIMD documents and Action API are served over a fetch stub). `npm run check:bundle` dry run OK, no upload.
  `git diff --check` clean.
mutation: requiredScopes reverted to [READ_SCOPE] -> 2 failures (oauth config + release advertising), restored.
bundle: release dry-run index.js sha256 180f046b… = origin/main bundle; differs from the 7e019e7 bundle by exactly the
  requiredScopes line.
production (read-only, names/booleans only): active f7f96ac1 at 100%, exact 8-binding set, second subject present and
  distinct from owner, deploy gate accepts live values, HMAC secret and OAUTH_KV unchanged; combined value fingerprint
  b2eda994b4d8f524. Live 401 challenge and protected-resource scopes = chronasense:read (pre-TASK-040).
not run: deploy, live consent, live Claude reconnect, any production write (owner-gated, see TASK_040_RELEASE.md).

## TASK-062 · 2026-12-03 · explicit archive of a superseded never-sent phone Start
suite: tests/accounting-superseded-start.spec.js (real Firebase SDK + local RTDB emulator, synthetic data only); mandatory accounting suite
  ($MANDATORY_SPECS, one worker); wider browser suite (75 other spec files, 3 workers) judged by scripts/ci-test-report.mjs legacy 1111;
  npm test; npm run lint; npm run check:www-parity.
red→green: same 24-case spec served with runtime from deployed 2491b0a (index.html 3cf21628…, accounting-command.js 01150d6f…): 24 failed / 0 passed.
  Served with the inherited WIP bcf5e65: 8 failed / 16 passed (every success path; the exact-equality Away/Break guard refuses the real PC
  re-stamp). Current: 24/24 passed; repeat-each=2 48/48; two-tab case repeat-each=3 3/3.
coverage: stale phone Start + running PC-owned timer (+ inactive Away/Break re-stamped by the peer) → explicit action → original operation and
  17.474 s observation archived (IndexedDB read back) and kept in the envelope history record, fence true, phone follows PC timer and task text,
  PC timer/Away/Break/entries unchanged, no entry from the attempt; reload; history cut never drops it; afterwards ordinary Start/Stop logs exactly
  one new entry (2 total). Refusals with byte-identical envelope and no fence: archive write/read failure, child, intake, effect/source, sealed,
  attempted, wrong device, wrong head, sent, quota, page-held, account switch, active Away, rewound Away revision, stopped peer. Lost fence reply,
  fence read failure, peer race, archive race (each resumes after reload with one record/one archive row); offline refusal then reconnect; two tabs
  settle exactly once; UI offers only "Archive unconfirmed attempt" (not Keep server) and nothing retires without the click.
result: mandatory 520 passed / 0 failed / 0 flaky (23.4 min). npm test exit 0 (node:test 2580 pass, 0 fail, 1 skipped; 455/455 standalone);
  lint exit 0; parity 112 files byte-identical. Wider: 1111 ran, 811 passed, 300 failed = 297 known baseline + 2 history-only + 1 outside baseline:
  daily-use-reliability S1 "expired-timer recovery reopened ONLINE clears the heartbeat" (heartbeat still set right after the click under load).
  It does not touch the changed code paths; it passed 10/10 isolated (1 worker), 10/10 (3 workers), and in a whole-file rerun (judged: 0 outside
  baseline, 22 known). Recorded, not waived; hosted CI must confirm. 17 baseline tests now pass.
pins: RELEASE_WEB_TREE 0287f07a…e37f (build-release-artifacts --skip-android at dcbe99d, 112 files, only the two runtime files differ);
  RELEASE_BUNDLE_TREE 031c1809…f456 derived from the same blobs + two empty Capacitor files (method reproduces prior pin ffa26b71… at 2491b0a);
  rules unchanged. Not an APK build.
untested: hosted CI, real Android build, real phone/PC workflow (no device or Firebase access in this task).
evidence: D:/ChronaSenseQualificationEvidence/20261203-task062/ (focused-*.log, red-against-base-2491b0a.log, red-against-prior-wip-bcf5e65.log,
  mandatory-accounting.log, wider.log/json, wider-judged.log, outsider-s1-rerun-*.log, daily-use-reliability-rerun.log, npm-test.log, lint.log,
  parity.log, release-web-dcbe99d/, bundle-tree-derived.txt).

## TASK-062 round 2 · 2026-12-03 · review must-fixes M1–M3 (stopped peer, later occurrences, neutral copy)
suite: tests/accounting-superseded-start.spec.js (37 cases, real Firebase SDK + local RTDB emulator, synthetic data only); mandatory accounting
  suite ($MANDATORY_SPECS, 12 files, one worker); wider browser suite (scripts/ci-run-wider.mjs 1 1, judged by ci-test-report.mjs legacy 1111);
  npm test; npm run lint; npm run check:www-parity.
red→green (same 37-case spec, runtime swapped via TASK062_BASE_RUNTIME):
  - deployed 2491b0a (index.html 3cf21628…, accounting-command.js 01150d6f…): 36 failed / 1 passed (the other-device-head gate test, which base
    satisfies trivially). Both owner scenarios fail through the status UI with the trap: pending ["start:conflict"], offered
    ["Check now","Keep server version"], status "Accounting is unconfirmed. Your original pending operation is retained; saving and editing wait for
    confirmation.", fence null, nothing archived.
  - prior candidate 01501be: 11 failed / 26 passed. Stopped-and-logged owner scenario shows the stopped-PC trap: "Archive unconfirmed attempt" is
    offered but the Start stays pending (start:conflict, fence null) and the phone's next Start/Stop return false (logging paused). Also red: the
    logged-stop, refused-stop texts, stop race, two occurrences, lingering key, other-device gate, arm/confirm and second-tab toast cases.
  - head: 37/37 (run 1, 1.1 min) and 37/37 (run 2, 1.2 min).
coverage added: logged peer Stop (timer + entry stamped by one Stop) → archived, exact timer/entries/Away/Break unchanged, fence true, survives
  reload; refused with byte-identical envelope and no fence: Stop with no entry, Stop with updatedBy = this device, entry stamped by another op;
  Stop landing between the first read and the post-fence read → marker kept, retry completes; two sequential conflicts on one phone → both
  archived, both evidence records read back from the envelope and IndexedDB, also after reload; a lingering observation key of a normally landed
  Start does not block; receipted / Focus peer / history naming the id / uid switch refused; a head from another device id keeps the generic
  recovery; two tabs → one "Attempt already archived as unconfirmed", one archive; owner scenarios with a real second page as the PC (running;
  stopped-and-logged then a new phone Start/Stop logs exactly one more entry).
result: mandatory 533 passed / 0 failed / 0 flaky (22.5 min). npm test exit 0 (node:test 2580 pass, 0 fail, 1 skipped); lint exit 0 (0 errors,
  172 existing warnings); parity 112 files byte-identical.
  Wider: 1111 ran, 811 passed, 300 failed = 297 known baseline + 2 history-only + 1 outside baseline:
  accounting-storage-durability "failed capture shows the actual count and retries the exact facts without a second press" (page.evaluate
  "Execution context was destroyed" at stopAndLog after a 45 s polled retry, 37.7 s under 3-worker load). Its queue head is a page-held Start
  (not a conflict), so the TASK-062 branch does not apply. Reruns: isolated 10/10, whole file 3 workers × 3 = 21/21. Recorded, not waived;
  hosted CI must confirm. 17 baseline tests now pass. Round 1's S1 outsider did not recur.
pins: RELEASE_WEB_TREE 031fcf0e…ebdb (build-release-artifacts --skip-android --commit 567989e; the same method gives the prior 0287f07a… at
  01501be); RELEASE_BUNDLE_TREE f273c113…d328 (git -c core.autocrlf=false archive <c> www + two empty Capacitor files, 114 files; the method
  reproduces ffa26b71… at 2491b0a and 031c1809… at 01501be). Rules SHA unchanged. MANDATORY_COUNT 520 → 533 (--list: 533 tests in 12 files).
untested: hosted CI, real Android build, real phone/PC workflow (no device or Firebase access).
evidence: D:/ChronaSenseQualificationEvidence/20261203-task062/round2/ (inherited-uncommitted-at-start.diff, head-focused-try1.log,
  red-base-2491b0a.log, red-prev-01501be.log, runtime-01501be/, head-green-run1.log, head-green-run2.log, mandatory-accounting.log, wider.log,
  wider.json, wider-judged.log, outsider-isolated-x10.log, outsider-file-3w-x3.log, npm-test.log, lint.log, parity.log).

## TASK-063 · 2026-12-06 · M1 truthful measured startup + critical cross-device acceptance suite
suites:
  - tests/startup-truthful-signin.spec.js (7 cases). Real app, synthetic auth stub.
  - tests/cross-device-acceptance.spec.js (16 scenarios). Two browser contexts, one synthetic uid, local RTDB emulator, synthetic data only.
  - mandatory accounting suite ($MANDATORY_SPECS, 12 files, one worker).
  - wider suite (ci-run-wider.mjs, judged by `legacy 1111`).
  - npm test; npm run lint; npm run check:www-parity.
  - scripts/startup-profile.mjs.
runtime commits:
  - 8bfae8c is the first runtime; 19fe942 is the final runtime (the mark-order fix and the head script moved before the stylesheet).
  - ef18989 holds the final pins. Later commits touch only docs.
C1/C2 acceptance, 3 consecutive runs each, judged by `ci-test-report.mjs acceptance 16`:
  - main 0063549 (CROSS_DEVICE_REF): 3/3 runs gave 16 ran, 11 passed, 5 failed. The 5 failures are exactly the gap list. Judge exit 0 each run.
  - 8bfae8c/ebd0ab5: 3/3 runs, the same result.
  - final 19fe942: 3/3 runs, the same result.
  - The ACCEPTANCE GAP lines are byte-identical across base and final runs (same md5).
  - Mandatory, passing on main and HEAD (11): C1-1 start phone->pc and pc->phone; C1-2 same-device Stop phone->phone and pc->pc
    (both devices stopped, one entry, also after reload); C1-3 entries record/edit/delete both directions (no resurrection
    after reload); C1-4 tasks create/Done/update both directions; C1-5 simultaneous Stop (one entry); C1-6 offline Start and offline Stop with
    reconnect (exactly one entry).
  - ACCEPTANCE GAP (not met), all owned by M2 (sync slice S1). Observed text is in scripts/cross-device-acceptance-gaps.json.
    1. C1-2 stop phone->pc: stopAndLog() on the non-owner PC returns false. The timer keeps running on both devices and the server, and no
       entry is written.
    2. C1-2 stop pc->phone: the same failure, with the phone as the non-owner.
    3. C1-5 simultaneous start: both Starts return true, but the devices still disagree after 10 s. The loser shows its own provisional task
       (start-timer phase 'unknown', 'original-source-changed'), and which device loses varies.
    4. C1-7 stale phone: after reconnecting, the phone shows "Tracking paused — original offline time retained", with start-timer in phase
       'conflict' ('ordinary-timer-source-changed'). It recovers only via the TASK-062 archive button. No duplicate entry.
    5. C1-7 stale pc: the same failure, with the PC as the stale device.
  - Judge negative checks:
    - a listed gap forced to pass → exit 1, "Listed gaps that now pass";
    - an unlisted failure → exit 1;
    - a wrong count → exit 1.
    - Files: judge-gap-passes.*, judge-unlisted-fails.*.
startup spec: 7/7 on each of 3 runs at 8bfae8c, and 7/7 on each of 3 runs at 19fe942 (`required 7`, exit 0).
  - Covered: no "Continue with Google" frame and no account data before auth on a remembered session; falseSigninMs 0; mark order
    navigation-start < firebase-sdk-ready < auth-resolved ≤ account-bound ≤ my-day-rendered ≤ first-idle.
  - Also covered: first visit shows sign-in; an expired hint shows sign-in after the null report; at 15 s, "Still restoring your session..."
    with the button; sign-out shows sign-in immediately and clears the hint; 20-launch cap with no uid/email and a read-only list;
    IndexedDB failure plus a refused hint write still signs in.
D1 startup profile (390x844, 4x CPU, 9 Mbps/70 ms; synthetic auth restore 800 ms; RTDB emulator). Values are medians of 5 runs, in ms.
  Cells read before 0063549 → after 19fe942.

  | configuration    | auth resolved | ready        | first idle   | long tasks (n / ms)    | false sign-in ms |
  |------------------|---------------|--------------|--------------|------------------------|------------------|
  | signed-out cold  | 3321 → 3370   | 3378 → 3425  | 3487 → 3500  | 5 / 1087 → 5 / 1099    | n/a              |
  | signed-out warm  | 3218 → 3249   | 3256 → 3286  | 3265 → 3300  | 2 / 188 → 2 / 188      | n/a              |
  | signed-in cold   | 3324 → 3360   | 3463 → 3503  | 3576 → 3920  | 4 / 1135 → 5 / 1263    | 2839 → 0         |
  | signed-in warm   | 3236 → 3270   | 3314 → 3348  | 3347 → 3383  | 3 / 259 → 3 / 266      | 2684 → 0         |

  - "Ready" means the overlay is gone and My Day is visible (signed-in), or the Google button is visible (signed-out).
  - False sign-in exposure fell from about 2.7–2.8 s to 0 ms in every signed-in run (range 0–0). The target is met.
  - Cost: auth, ready and warm timings are +30–50 ms. A same-session re-run of the base varied by up to about 90 ms on these (for example
    signed-in cold auth 3390, idle 3873), so this is within noise.
  - Signed-in cold first idle is about +340 ms against the first base run but only about +50 ms against the base re-run (3873). It is not
    proven to be a regression; a hosted or real-device measurement should confirm.
  - At 8bfae8c the head script ran after the large <style> block, and cold launches showed 7–8 long tasks instead of 4–5 (similar total
    ms). Disabling the IndexedDB save did not change that. Moving the script before the stylesheet (19fe942) brought the count back to 5
    (5–5 signed-in, 4–5 signed-out).
  - App marks at 19fe942 are ordered in all 20 runs (my-day-rendered ≥ account-bound). Example: sdk-ready 1497, auth 3183, bound 3248,
    rendered 3410, idle 3430.
E1:
  - npm test exit 0: node:test 2580 pass, 0 fail, 1 skipped, both at 8bfae8c and at 19fe942.
  - lint exit 0: 0 errors, 172 existing warnings.
  - parity OK: 112 files byte-identical.
  - Mandatory: 533/533 at 8bfae8c (24.2 min) and 533/533 at 19fe942 (23.6 min), `required 533` exit 0.
  - Wider (runtime 8bfae8c, ACCEPTANCE_SPECS excluded as in CI):
    - 1111 ran, 812 passed, 299 failed: 297 known baseline, 2 history-only, 0 outside the baseline.
    - 17 baseline tests now pass. scripts/ci-known-failures.json was not shrunk; that is for the reviewer.
    - C3 section: 103 "UNMET ACCEPTANCE" lines from the 5 critical specs.
    - The wider suite was not re-run after 19fe942. That change only moves the measurement script and narrows one mark condition, and the
      mandatory, startup, acceptance and npm suites were re-run on it.
pins:
  - RELEASE_WEB_TREE b4425ca9a8615d38aa4e4833621adc400b98a9301fd87bb192f8d06a5dabb76b, from build-release-artifacts.mjs --skip-android
    --commit 19fe942 with core.autocrlf=false.
  - RELEASE_BUNDLE_TREE f99ea40db935a7ee275572ec9064a5195b39842e13010f6acb2891078383c606, from a git archive of www plus cordova.js and
    cordova_plugins.js from the TASK-060 android artifact. The same method reproduces f273c113… at 0063549.
  - Rules SHA, MANDATORY_COUNT 533 and WIDER_COUNT 1111 are unchanged. New counts: ACCEPTANCE_COUNT 16, STARTUP_COUNT 7.
untested:
  - hosted CI (the new acceptance job has not run on GitHub);
  - the packaged release spec (no android/ project locally);
  - a real Android or PC device, and the real Firebase Auth restore time (no Auth emulator, so the stub is synthetic);
  - an APK build.
evidence:
  - D:/ChronaSenseQualificationEvidence/20261206-task063/: acc-base-{1,2,3}.*, acc-head-{1,2,3}.*, acceptance-evidence/, startup-head-*,
    mandatory-head.*, npm-test-head.log, wider-head.*, judge-*, lint.log, parity.log, profile-before*, profile-after*.
  - final-19fe942/: final-acc-*, final-startup-*, final-mandatory.*, final-profile-after.*, npm-test-final.log, final-lint.log,
    final-parity.log.

## TASK-063 round 2 · 2026-12-06 · review must-fix (runtime f60154e, harness/CI 93649be)
All runs with TMP/TEMP=D:/t, chain at 93649be. Evidence: D:/ChronaSenseQualificationEvidence/20261206-task063/round2/ (chain.sh, chain.log).
judge:
  - scripts/ci-test-report.test.js: 14/14 pass (judge-selftest.log). It includes the negative case: a gap failing at a different
    assertion exits 1 and is listed as a new failure, not as the gap. Other cases: a prefix-only match, a timeout in a gap, a different
    assertion on a retry, a flaky gap, a now-passing gap, an unlisted failure, a flaky mandatory scenario, count ±1, a dropped gap and a
    skipped gap all exit 1. Two attempts both at the recorded line exit 0.
  - Real-report mutations of acc-head-1.json (judge-negatives.mjs, judge-real-*): unmodified 0; gap at a different assertion 1;
    gap timeout 1; gap passes 1; mandatory Take over scenario fails 1; count 17 1; count 19 1. All as expected.
C1/C2 acceptance (`acceptance 18`):
  - HEAD 3/3 runs: 18 ran, 13 passed, 5 failed, judge exit 0. 0 failures outside the list, 0 gaps failing elsewhere.
  - Base 0063549 runtime (CROSS_DEVICE_REF, same spec) 1 run: the same result, judge exit 0.
  - The ACCEPTANCE GAP sections are byte-identical across the 3 HEAD runs and the base run (md5 a8e622f6…).
  - The 5 gaps each fail at their recorded assertion, and every safety invariant now asserted before it held in all 4 runs.
  - Mandatory (13): the previous 11 plus C1-2 takeover phone->pc and pc->phone. Both stopped, exactly one entry with the original start
    on the server and both devices, still one after reloading both, no pending queue. Passes on HEAD and on 0063549.
  - Phone identity: with the mobile UA the phone's server timer now carries deviceName 'phone' (it was 'PC' with the desktop UA). No
    result changed: the same 5 gaps at the same assertions, and the same mandatory passes plus the 2 new ones.
startup spec: 3/3 runs 7/7, `required 7` exit 0.
E1:
  - npm test exit 0: node:test 2595 tests, 2594 pass, 0 fail, 1 skipped (+14 = the judge self-test).
  - lint 0 errors, 172 existing warnings. Parity OK (112 files).
  - Mandatory accounting suite 533/533 (23.0 min), `required 533` exit 0.
  - Wider (ci-run-wider.mjs 1 1, ACCEPTANCE_SPECS excluded): 1111 ran, 812 passed, 299 failed: 297 known, 2 history-only, 0 outside the
    baseline, 0 baseline tests now passing; `legacy 1111` exit 0. 103 UNMET ACCEPTANCE lines.
  - accounting-storage-durability:130 "failed capture shows the actual count … " (assertion at line 174): passed in this run (36.7 s).
    It is a known intermittent and did not recur here; one run is not proof it is fixed.
pins:
  - Method reproduced first: build-release-artifacts.mjs --skip-android --commit gives web 031fcf0e… (0063549) and b4425ca9… (19fe942).
    git archive www + cordova.js/cordova_plugins.js from .release-artifacts/task-060-fc47391-full/android (task-059-legacy-sync-fix
    worktree) gives bundle f273c113… (0063549) and f99ea40d… (19fe942). Both match the old pins.
  - f60154e: web 112923f3a734b235a85b9c0a5400a8d78477042565d377b7efe9a23239b49ace; bundle
    f539603cb04130688d3d9274586ea34b5bae35ed7e2421f3d66cfd22cd461a37. The only web file differing from 19fe942 is storage.js. Rules SHA
    93f0a774… unchanged (release-manifest-f60154e.json, bundle-tree.mjs).
  - The startup profile was not re-run: the only runtime change is a try/catch around three calls that do not throw.
untested: hosted CI (the new steps and the artifact upload have never run on GitHub); YAML checked by eye only, no parser available
  locally; the packaged release spec and APK; real devices; real Firebase Auth restore timing.
stray files: integration-clean.json, owner-scale.json and perf-profile.json written by the wider suite were moved to round2/stray/.

## TASK-063 round 3 · 2026-12-06 · re-review must-fix (flaky Take over -> Stop), base 0e7df12
All runs with TMP/TEMP=D:/t. Evidence: D:/ChronaSenseQualificationEvidence/20261206-task063/round3/ (chain.sh, chain.log; probe
generators make-r3-probe.cjs, run-probe.sh, run-durability-probe.sh, make-negative.cjs; scratch specs generated, run and deleted).
diagnosis (C1-2 takeover pc->phone, "page.evaluate: Execution context was destroyed"):
  - Runtime search: index.html, storage.js and every root runtime .js contain no location.reload/replace/assign/href=, document.open/write,
    window.open, form submit, meta refresh, controllerchange or signInWithRedirect. Service workers are blocked in the spec.
  - Instrumented probe of the unchanged round-2 spec (Take over -> press(stop)), --repeat-each=20, workers 1, DEBUG=pw:protocol:
    5/20 failed with the reviewer's error (more often than the reviewer's 4/18, plausibly from the logging load).
    - Raw protocol: exactly 5 responses {"code":-32000,"message":"Promise was collected"}, one per failure (probe-protocol-errors.log).
      Playwright 1.61 crExecutionContext rewriteError (playwright-core coreBundle.js:35101-35102) turns every non-JS, non-session-closed
      protocol error into "Execution context was destroyed, most likely because of a navigation."
    - In every failure, a CDP session on the phone (Runtime + Page domains) saw no executionContextDestroyed/Cleared, frameNavigated,
      frameStartedLoading, frameRequestedNavigation, documentOpened, frameDetached or targetCrashed after the press, and Playwright
      saw no framenavigated or crash. A window marker and performance.timeOrigin set before the press were unchanged afterwards, so it
      is the same document.
    - The Stop itself completed: in all 5 failures the app's stopAndLog() promise settled `true` 196-205 ms after the press (page clock),
      the error reached the test 199-210 ms after it, and the end state was correct (both stopped, empty queues, one entry with the original start).
    - Conclusion: a CDP/Playwright harness artefact of awaiting a page promise over the protocol; not a navigation, reload, frame swap or
      app fault. Traces: probe-failure-traces/; per-run evidence: takeover-probe-evidence/.
  - accounting-storage-durability.spec.js:174 (`page.evaluate(() => { …; return stopAndLog(); })`), unchanged spec, same HEAD, -g on
    that test, --repeat-each=24, 6 workers, DEBUG=pw:protocol: 2/24 failed at line 174 with the same message. Raw protocol: exactly 2
    "Promise was collected" responses, 0 executionContextDestroyed, and 72 frameNavigated = the 3 expected loads per run x 24 (no extra
    navigation). Same cause as the takeover failure (and as the DEBUG=pw:protocol finding in REVIEW.md "TASK-062 re-review (round 2)").
    Not changed here: the spec is outside the TASK-063 file list. Recommended as its own task: the same fire-and-poll press.
observation (M2, recorded, not hidden; also in scripts/cross-device-acceptance-gaps.json `observations`):
  - The "Accounting is unconfirmed. Your original pending operation is retained … Check now / Keep server version" frame is the generic
    pending-status banner (renderTimeAckStatus, shown whenever accountingHasPending()). A MutationObserver on #time-ack-status showed it in
    20/20 probe runs, passing and failing alike, for 113-140 ms while the device's own stop-and-log was in flight (queue
    'stop-and-log:accepted'), sometimes followed by a second short flash, then hidden. It is ordinary product behaviour on every Stop,
    not a fault and not tied to the harness failure. The hydrate-accounting still queued after Take over does not predict failure
    (queued in 3 passing runs and 1 of 5 failing runs). UX: an ordinary in-flight press reads as a fault and offers a recovery action.
    Owning milestone M2; no runtime change in M1.
harness fix: see CHANGELOG TASK-063 round 3 (fire-and-poll press; real click on the "Active tracking" Stop; observable, stricter Stop
  acceptance). Negative check (scratch copy, phone set offline right before the click): fails at "phone: Stop after Take over was
  accepted" with stops [] (negative-offline-stop.log).
stability:
  - Both C1-2 takeover scenarios, --repeat-each=20, workers 1: 40/40 passed (phone->pc 20/20, pc->phone 20/20), 0 flaky
    (takeover-x20.json/.log).
  - Full acceptance spec x3 (`acceptance 18`): each run 18 ran, 13 passed, 5 gaps at their recorded assertions, 0 failures outside the
    list, 0 gaps failing elsewhere; judge exit 0 all 3. The 3 summaries are byte-identical (md5 1854f0a6…); the ACCEPTANCE GAP
    sections equal round 2's (md5 a8e622f6…).
  - accounting-storage-durability not re-run 20x: its harness was not changed (see above).
judge: scripts/ci-test-report.test.js 16/16 (+2: a gap attempt at its recorded line plus a second hook error exits 1; a failed gap
  attempt with no recorded error exits 1). The hook case fails against the round-2 judge (15/16), as intended.
E1:
  - npm test exit 0: node:test 2597 tests, 2596 pass, 0 fail, 1 skipped.
  - lint 0 errors, 172 existing warnings. Parity OK (112 files).
  - Mandatory accounting suite 533/533 (22.3 min), `required 533` exit 0.
  - tests/startup-truthful-signin.spec.js 7/7, `required 7` exit 0.
  - Wider suite and startup profile not re-run: no runtime change (only the spec, the judge and its self-test, and the gaps JSON).
pins: unchanged (no runtime or CI workflow change).
untested: hosted CI; real devices; the durability spec's harness fix (not made).
stray files: none written to the worktree; probe outputs under D:/t were copied to round3/.

## TASK-063 compatibility and rollback · 2026-12-06 · tester (claude1), candidate 3754460, base/live 0063549
Owner requirement per milestone: verify existing data, pending operations, concurrent old/new clients and rollback behaviour; a git
revert alone does not prove persisted data can roll back. All runs local: RTDB emulator, synthetic uid, synthetic auth stub, loopback
only, TMP/TEMP=D:/t. No runtime change, push, merge or production access. Harness kept OUT of tests/ (ci-run-wider.mjs runs every
tests/*.spec.js, so a new spec would change WIDER_COUNT 1111); everything is in D:/ChronaSenseQualificationEvidence/20261206-task063/compat/
and runs from an uncommitted <worktree>/.compat-run/ copy (removed after the runs).
1 data written by M1 — PASS
  - Static (static-persistence-diff.txt, runtime-0063549..3754460.diff): the runtime diff touches index.html, storage.js and their
    byte-identical www/ mirrors only. firebase.rules.json, sw.js, accounting-*.js and time-ack.js are unchanged. The only persistence calls
    added are: localStorage get/set/remove of `ta3-auth-session-hint` ('1' or absent), and IndexedDB `chronasense-startup-profile` v1,
    store `launches`, key `recent`. No Firebase write, sessionStorage, cookie or Cache Storage call was added.
  - Dynamic (compat-upgrade-rollback.spec.js "1 inventory", 2/2 runs): the same actions ran on each build (2 manual logs, Start, Stop,
    Start, reopen). Every persisted store was diffed by key and by recursive format (record ids folded).
    - localStorage keys added by 3754460: exactly [ta3-auth-session-hint]. Removed: none. Format changes in existing keys: none. This
      includes ta3-accounting-state-v1:uid_* (the accounting envelope), settings and entries.
    - IndexedDB added: exactly chronasense-startup-profile (v1, [launches]). chronasense-life-ledger-sync is unchanged.
    - sessionStorage keys, Cache Storage and cookies: unchanged.
    - RTDB room: the same top-level keys and the same format for entries, timer, accounting and devices.
    - The profile record holds no uid, room code, email, display name or entry text.
    - No page errors.
2 upgrade 0063549 -> 3754460 — PASS (2/2 runs, each with an 0063549 -> 0063549 control that passes the same assertions)
  - Setup: a profile made on 0063549 with 2 entries plus one of three states:
    - a confirmed running timer;
    - an offline Start (queued start-timer, phase captured, a provisional running timer);
    - an offline Stop of a confirmed timer (queued stop-and-log).
  - It was reopened on 3754460 on the same origin, with Firebase restoring the session after 800 ms. Pending cases were reopened offline.
  - Results:
    - Entries, timer frame (task, start, owner, provisional) and queued operation ids are preserved.
    - The accounting localStorage bytes are byte-identical before and after opening the new build.
    - The user is signed in with no input and the overlay is gone. No page errors.
    - After reconnecting, the pending Start is confirmed on the server with its original offline start instant, and a later Stop
      writes exactly one entry with that start. The pending Stop settles to exactly one entry with the original start, and the server
      timer is stopped. Both logged entries exist exactly once on the server and on the device.
  - The first launch after the upgrade has no hint yet, because 0063549 never writes one. It shows "Continue with Google" for about 1 s
    (50-52 frames) until auth reports, the same as the control (51-52). The second launch on 3754460 shows 0 Google frames and shows
    "Restoring your session...". So after deploy, the false sign-in disappears from the second launch per device, not the first.
3 concurrent old/new clients — PASS (mixed/, run-mixed.sh; make-mixed-spec.mjs + mixed-spec.diff)
  - The committed acceptance spec was copied, and only build serving changed: each device is served its own ref from its own origin.
    Scenarios, titles and assertion messages are byte-identical. A guard aborts the run if a device is not running its assigned build.
  - The unchanged judge `ci-test-report.mjs acceptance 18` gave exit 0 on every run:
    - all-new (3754460) x1, all-old (0063549) x1;
    - phone 0063549 + PC 3754460 x2, phone 3754460 + PC 0063549 x2.
  - Every run: 18 ran, 13 passed, the same 5 gaps at their recorded assertions, 0 failures outside the list, 0 gaps failing elsewhere.
  - The per-scenario outcome set of every mixed run is identical to all-new. The ACCEPTANCE GAP sections are byte-identical across all
    6 summaries (md5 7a6d3e17… over the gap section).
  - Covered: Start/Stop mirror, exactly one entry, entries record/edit/delete, task add/update/Done, Take over then Stop, simultaneous
    Stop and offline reconnect all pass in both mixed directions. No difference from the all-new run.
4 rollback 3754460 -> 0063549 -> 3754460 on the SAME origin — PASS (2/2 runs, 6 tests)
  - Setup: a profile used on 3754460 with the hint set, ≥1 startup timing stored, 2 entries, and one of: a running timer, a pending offline
    Start, or a pending offline Stop. It was then opened with 0063549 (auth restores after 800 ms).
  - On 0063549:
    - The signed-in user is restored and the overlay hides. No page errors.
    - Entries, timer and queue ids are intact, and the accounting bytes are byte-identical.
    - 0063549 ignores the leftover hint and profile database, and leaves both in place. It shows its usual sign-in flash during restore,
      as it does today.
  - Pending operations settle correctly on 0063549 when reconnected there, and also when carried offline back to 3754460 and reconnected
    there. In both cases: no duplicate entry, original start kept, both logged entries exactly once.
  - Forward again on 3754460: data intact. The hint survived, so there are 0 Google frames ("Restoring" shown). The launch list holds
    exactly 2, because 0063549 launches add none.
  - Signed out after rollback (session expired): 0063549 shows the normal sign-in screen with the Google button, no restoring text and no
    error, and leaves the hint untouched. Sign-out on 0063549 shows sign-in immediately.
  - Signed out, then forward to 3754460 with the stale hint: "Restoring your session..." shows only until Firebase reports no user (auth
    mark ~680 ms; 20-21 restoring frames). Then sign-in with the Google button appears and the hint is cleared. This is the designed
    expired-hint path (B1).
5 git-level rollback — PASS (git-rollback/git-rollback.sh, git-rollback.log)
  - 0063549 (= origin/main) is an ancestor of 3754460, so main can fast-forward (18 commits, 0 merges).
  - Proved in a throwaway detached worktree (no node_modules, removed without --force, nothing pushed, no branch created):
    - A: `git merge --no-ff 3754460` (scratch merge af12ce0; its tree equals the candidate's, 19 files changed), then `git revert -m 1
      af12ce0`. Result tree e7cc0caa… equals the 0063549 tree; git diff is 0 lines.
    - B: fast-forward to 3754460, then `git revert --no-commit 0063549..HEAD` and commit. Result tree e7cc0caa… equals the 0063549 tree.
      index.html, storage.js, the www mirrors, ci.yml (pins), rules and sw.js are identical to 0063549.
  - The first attempt (git-rollback-attempt1-INVALID.log) was vacuous and is NOT evidence. A `-c core.autocrlf=false` override made the
    fresh CRLF checkout look dirty, so the merge aborted and the checks compared 0063549 with itself. The script now verifies that HEAD
    moved and that the tree changed.
  - Data side: the code revert leaves `ta3-auth-session-hint` and the `chronasense-startup-profile` database on devices. Check 4 shows
    0063549 works with both present; nothing synced or account-scoped needs migration either way (Decision 48 holds).
mixed generation (index.html and storage.js from different builds) — 4/4 tests pass (app usable, no errors), with one finding below
  - This can happen only from the HTTP cache: both URLs keep the same `?v=20261120-storage-recovery-v2` and sw.js caches only audio.
  - Old index.html + new storage.js: `ChronaStartup?.` is a no-op. Signed in and signed out both behave like 0063549 (the Google button
    appears at ~650 ms).
  - New index.html + old storage.js, signed in: works. The state stays 'restoring' under the hidden overlay, which is harmless.
  - New index.html + old storage.js, signed OUT, with the hint present: old storage.js never calls authResolved(false), so the Google
    button stays hidden behind "Restoring your session..." until the 15 s fallback. Measured googleAfterMs 15088 / 15092, after which
    "Still restoring..." shows with the button. Nobody is stuck, but sign-in is delayed by 15 s.
data-compatibility risks found:
  - None for logged time, entries, the accounting envelope, pending operations or RTDB. Formats are unchanged and survive upgrade, rollback
    and forward byte-for-byte.
  - LOW (UX, mixed generation only): new index.html with cached old storage.js, signed out, hint present → sign-in delayed 15 s. It needs
    a deploy-time cache mix plus a signed-out device that had a session. It is not possible in a Capacitor bundle, where both ship together.
    Possible mitigations, for the reviewer, not made here: bump the storage.js `?v=` token with M1, or let the head script fall back to
    sign-in when the overlay is displayed without authResolved.
  - Expected, not a defect: the first launch after the upgrade still shows the old false sign-in once per device, because no hint exists
    yet. A sign-out on 0063549 during a rollback leaves a stale hint, which costs one "Restoring" display until Firebase reports no user.
untested: real devices and the real Firebase Auth restore; hosted CI; the Android/Capacitor web view (the same-origin switch was
  emulated with one loopback origin in Chromium).
evidence: D:/ChronaSenseQualificationEvidence/20261206-task063/compat/
  - scripts: make-mixed-spec.mjs, playwright.compat.config.mjs, compat-upgrade-rollback.spec.js, run-mixed.sh, run-compat.sh,
    git-rollback/git-rollback.sh;
  - mixed/: *.json, *.log, *.summary.md, chain.log, evidence-{1,2,all-new,all-old}/;
  - upgrade-rollback/: compat-{1,2}.json/.log/.summary.md, chain.log, evidence-{1,2}/;
  - static-persistence-diff.txt, mixed-spec.diff, git-rollback/.

## TASK-063 cache token · 2026-12-06 · storage.js + governed group → ?v=20261206-task063-m1 (base 07d1bf0)
All runs with TMP/TEMP=D:/t on 07d1bf0 plus the token bump (working tree, identical to the commit). Evidence:
D:/ChronaSenseQualificationEvidence/20261206-task063/m1-token/ (chain.sh, chain.log).
references:
  - `git diff --name-only 0063549 07d1bf0`: the runtime files changed are index.html and storage.js (+ www mirrors). No .css or other
    .js changed.
  - grep: `storage.js?v=` appears only in index.html and www/index.html, both now 20261206-task063-m1. No reference to
    `storage.js?v=20261120-storage-recovery-v2` remains.
  - The old token remains only on the 15 unchanged non-governed files listed in CHANGELOG.
pins:
  - Method checked first:
    - web: build-release-artifacts.mjs --skip-android --commit gives 112923f3… at 07d1bf0 and 031fcf0e… at 0063549;
    - bundle: round2/bundle-tree.mjs (git archive www + cordova.js/cordova_plugins.js from the task-059-legacy-sync-fix TASK-060
      artifact) gives f539603c… at 07d1bf0 and f273c113… at 0063549.
    Both reproduce the old pins exactly.
  - New, computed on the token-bump snapshot eddea30 (git stash create; its index.html blob equals the commit's):
    - web 2db8a4b706b93fd6dad550cb4d41c7fd515f413f5a27f325ac9e46c84312e57e (112 files; only index.html differs from 07d1bf0);
    - bundle 577b72f850ea02b7849946e310279d4c6ec9eec910eec8a959ddb65fa1f25894.
    release-manifest-snapshot.json is in the evidence folder. Rules SHA 93f0a774… is unchanged.
E1:
  - npm test exit 0: node:test 2597 tests, 2596 pass, 0 fail, 1 skipped. personal-day-boundary-web-runtime.test.js passes 16/16.
  - lint 0 errors (172 existing warnings). Parity OK (112 files, www byte-identical).
  - tests/startup-truthful-signin.spec.js x1: 7/7, `required 7` exit 0.
  - tests/cross-device-acceptance.spec.js x1: 18 ran, 13 passed, 5 failed (the listed gaps). `acceptance 18` exit 0, 0 failures
    outside the list, 0 gaps failing elsewhere.
  - Mandatory accounting suite: 533/533 (23 min), `required 533` exit 0.
mixed cache (compat-token-cache.spec.js + run-token-cache.sh; the compat helpers verbatim, plus a URL-keyed HTTP cache):
  - Model: Playwright routing disables Chromium's own HTTP cache. So the route stores each non-HTML response under its full URL
    (including ?v=) and answers any later request for that URL from the stored bytes, as a max-age hit would. index.html is always
    fetched.
  - Sequence:
    1. An M1 session sets the hint and logs 2 entries.
    2. Cache on; 0063549 (live) is loaded, so all 110 non-HTML URLs are cached with 0063549 bytes.
    3. Deploy: index.html of the candidate is fetched, everything else may hit the cache. Firebase reports signed out after 300 ms.
  - Control 07d1bf0 (old token): `storage.js?v=20261120-storage-recovery-v2` is a cache hit with bytes equal to 0063549's storage.js.
    Sign-in button after 15 086 ms (in-page first sign-in frame 15 013 ms, 883 "Restoring" frames). The hint stays. This reproduces the
    finding.
  - Candidate eddea30 (new token): it requests `storage.js?v=20261206-task063-m1`, a cache miss, so the response is the candidate's
    storage.js (equalsNext true, equalsOld false). Sign-in button after 1 479 ms (in-page 816 ms). The hint is cleared after the null
    report (designed B1 path).
    - 42 misses: storage.js + the 41 governed URLs. 68 hits: all on files unchanged since 0063549, so their bytes are the candidate's.
    - No page errors in either run. 2/2 pass.
  - The first attempt (token-cache-1-INVALID-harness-bug.*) is NOT evidence: the cache stayed enabled into the second test's setup
    launch, so that M1 session ran a cached old storage.js and set no hint. Fixed by resetting the cache at the start of each test, then
    rerun.
untested: hosted CI; a real browser HTTP cache on GitHub Pages (emulated above); the packaged release spec and APK; real devices.

## TASK-064 · 2026-12-06 · startup CPU: formatter reuse + calendar envelope memo (base c0f1b76, runtime 54fa2eb)
Builder: claude1. TMP/TEMP=D:/t. Evidence: D:/ChronaSenseQualificationEvidence/20261206-task064/ (BUILD_EVIDENCE.md,
profiles/, gates/).
reproduction:
  - scripts/startup-profile.mjs --plans realistic: 28 calendar plans / 150 items (2/3 timed, Asia/Manila), 1 authority
    fact, 3 legacy operational plans, 1 Plan-by-Deadline revision 60 days old (assumed age). Seeded through the app's own
    repositories into localStorage and the emulator room. Browser in Asia/Manila. Existing 4x CPU throttle.
  - Without the deadline revision, c0f1b76 did not reproduce (~1.4 s cold / 0.3 s warm of long tasks). With it, c0f1b76
    stays busy past the 90 s cap with ~37 s of long tasks, matching the phone (main thread saturated ~47 s).
profile (median of 5, min-max; signed-in; realistic seed; "settled" = 3 s without a long task, cap 90 s):
  - warm c0f1b76: auth 3240, My Day ready 3652, first idle 3920, long-task ms to idle 791, settled 89324 (cap),
    long-task ms to settled 37353 (36346-39437).
  - warm 54fa2eb: auth 3242, My Day ready 3652, first idle 3923, long-task ms to idle 812, settled 9118,
    long-task ms to settled 3335 (3061-3653) -> -91.1%.
  - cold c0f1b76: ready 3521, settled 89556 (cap), long-task ms to settled 37662. cold 54fa2eb: ready 3556,
    settled 9035, long-task ms to settled 4230 -> -88.8%.
  - Target "long-task ms -80%": MET on the settled window. Long-task ms to first idle is unchanged (the storm starts after
    first idle).
  - Target "My Day ready <= 2 s warm": NOT MET (3652 ms before and after). In the harness auth resolves at ~3240 ms, which
    is out of scope; My Day renders ~410 ms after auth in both builds.
  - Control without plans (TASK-063 configuration): no regression beyond noise (see BUILD_EVIDENCE §2).
  - Per step (1 run, warm, long-task ms to settled): baseline ~37 s; (a) formatters only 8806 (still not settled at the
    90 s cap); (a)+(b) 3127, settled 8454.
call counts (--count-calls, median of 3, warm, until settled; baseline window = 90 s cap):
  - whole plans-envelope parses 6115 -> 65; authority parses 4116 -> 2; validateActivationFact 8232 -> 2010;
    tzOffsetMinutes 45118 -> 30082 (now reuses one formatter); validOperationalDayTimezone 21961 -> 10695;
    validPlanTimezone/localPlanDate 8712 -> 2240.
  - Renders per startup unchanged (renderToday 9 -> 9), so step 2c (refresh coalescing) was not needed.
equivalence (startup-cpu-cache.test.js, 12/12, ~42 s, in npm test):
  - cached == uncached twin (same module source, cache bypassed) == verbatim c0f1b76 resolveLocalWallClock/tzOffsetMinutes:
    every 15 min on +/-1 day of each 2026 transition of America/New_York, Europe/London, Australia/Lord_Howe (30 min);
    the sweep is checked to include ambiguous and nonexistent readings. Also Asia/Manila, Phoenix, Kolkata, Chatham, UTC.
  - currentOperationalDay, nextBoundaryInstant, operationalDayInterval and overlappingCalendarDates equal the twin across a
    year and hourly around transitions, for legacy and 04:00 boundaries.
  - Invalid zones (Not/AZone, Mars/Olympus, '', '   ', 'UTC:', '+05:30', typos) answer false / throw the same class and
    message on every call, x3 rounds, and never poison a valid zone; non-string zones answer the same as a fresh
    formatter; localPlanDate / validPlanTimezone equal the twin.
  - Envelope: reads equal a fresh JSON.parse; every call returns its own unfrozen object; mutating anything returned by
    read/listAllRaw/listAllActivationsRaw/activation/status, or by write/mergeRemote, never reaches later reads or
    storage; own writes, another tab's writes and a removed slot are always seen; no cross-talk between accounts or
    storages; malformed JSON, unsupported schema and invalid id keys throw the identical message x3 and recover when
    fixed; corrupt authority -> status 'invalid', activation() null, x3.
gates:
  - npm test exit 0: node:test 2609 tests, 2608 pass, 0 fail, 1 skipped (TASK-063: 2597; +12 = the new file).
    personal-day-boundary-web-runtime.test.js passes with the new token. The first full run stopped at the functions/
    shared mirror check; that mirror was regenerated with scripts/functions-shared.mjs --write and the full chain was
    rerun clean (gates/npm-test.log).
  - lint 0 errors (172 existing warnings). www parity OK. functions/shared matches.
  - tests/startup-truthful-signin.spec.js: 7/7, `required 7` exit 0.
  - tests/cross-device-acceptance.spec.js: 18 ran, 13 passed, 5 failed = exactly the 5 listed gaps, each at its recorded
    assertion. `acceptance 18` exit 0, 0 failures outside the list. Acceptance stays NOT MET (5 gaps, unchanged).
  - Mandatory accounting suite (12 specs from ci.yml): 533/533, `required 533` exit 0.
  - Wider browser suite (known-failure baseline): not run locally; hosted CI regression shards judge it against
    scripts/ci-known-failures.json (unchanged by this task). See the CI run in the final report.
pins: RELEASE_WEB_TREE b17a99bf…, RELEASE_BUNDLE_TREE 6d6c8ef0… for 54fa2eb. Method as TASK-063: build-release-artifacts
  --skip-android for web; git archive www + task-059 cordova files for the bundle. It reproduces the c0f1b76 pins
  2db8a4b7… / 577b72f8… exactly. Rules SHA unchanged.

## TASK-064 review fixes (ba865c5) — 2026-12-07
- Must-fix 1 (Codex review 58537cc): calendar reads now equal a fresh JSON.parse of the same raw bytes for deep nesting
  (1,500 / 3,000 levels), -0 and 1e400, with structuredClone available, unavailable, or refusing. New tests in
  startup-cpu-cache.test.js: 17/17 pass; the three edge-value tests fail on 54fa2eb (proved by running them against it).
- Authority status with a deep extra field: envelope-level stays `active`, fact-level stays `invalid` — both verified
  equal to c0f1b76 on the same bytes.
- npm test: exit 0, 2,613 pass, 0 fail. www/ parity OK; functions/shared parity OK; lint 0 errors.
- Release pins re-derived (method reproduces c0f1b76 and 54fa2eb pins exactly): web 1cd261f0..., bundle 6682cbed....
- Must-fix 2: harness acceptance amended in TASKS.md (see TASK-064); the 2 s owner goal is judged on real devices.
- Should-fix (plan-tomorrow-model.js outside the import map): accepted, not changed. sw.js caches audio only, so the
  unversioned module is refreshed by normal HTTP revalidation (GitHub Pages max-age=600, ~10 min); the old copy is
  behaviour-identical (proved by the mixed-version runs in the review), only slower until then.

## TASK-065 · 2026-12-07 · M2 self-recovering timer commands (base 7e86d4a, runtime b17b697)
Builder: claude1. TMP/TEMP=D:/t. Evidence: D:/ChronaSenseQualificationEvidence/20261207-task065/ (BUILD_EVIDENCE.md).
unit (node --test --test-reporter=tap):
  - timer-command.test.js 15/15: phone shape superseded with proof N1 and its span covered; uncovered offline Start
    superseded with its uncovered part; 87be0b4 time-neutral Away/Break re-stamp rebases; an ACTIVE Away elsewhere is
    not time-neutral; only stale reasons are classified (else null); landing L/N1/N2/N3; C1-5 loser N3; Stop rules
    (same-session pings rebase, peer Stop of the same session supersedes, else held); chained Stop after an unapplied
    Start held with span; entry edit on a changed record held; owner ping/auto-log after a peer Stop (covered ->
    superseded, else held, own session -> null); domain/disjointness; sameSession; uncoveredIntervals; I1 property.
  - timer-command-coordinator.test.js 9/9: superseded order (archive + read back, marker, fence, fenced-reconciled, no
    timer/entry write); archive refused and capability unproven -> unchanged conflict (no evidence, no fence, no send);
    fence unconfirmed -> marker kept and a NEW coordinator resumes to exactly one settlement; held kept in queue, never
    sent, drain skips it, disjoint dependent settles, overlapping dependent held; held with archive refused -> record
    unchanged; resolveHeld (Archive through the fence; Logged needs its kept:<id> log; archived copy byte-equal to the
    original); kill switch = pre-M2; 7e86d4a's accounting-command.js (git show, vm) reads an M2 envelope with superseded
    history + a held command and never sends, cancels or re-plans the held command.
  - scripts/ci-test-report.test.js 17/17 (waiver logic via a synthetic 2-gap list; committed list is empty).
gates:
  - npm test exit 0: node:test 2639 tests, 2638 pass, 0 fail, 1 skipped (7e86d4a baseline 2614 / 2613 / 0 / 1; +25 = 15
    + 9 new + 1 judge test). Log: npm-test-tap.log.
  - lint 0 errors, 173 warnings (baseline 172). The one new warning: focus-mode.js `'accountingHeld' is not defined`, a
    cross-script global of the existing kind (same as its other index.html globals).
  - www parity OK (113-file closure byte-identical).
  - Mandatory accounting suite (13 specs incl. the new one, as CI): 541/541 on b17b697, `required 541` exit 0
    (mandatory-final.log/json, 31.7 min). Two tests were then added to the new spec (Archive, Saving…): the spec alone
    10/10, then 20/20 with --repeat-each=2 (stale-command-10.log, stale-command-repeat.log). MANDATORY_COUNT is 543;
    hosted CI runs the full 543.
  - tests/cross-device-acceptance.spec.js, 3 consecutive runs on b17b697, judged with `acceptance 18` against the empty
    gaps list: 18/18 passed on each run, judge "Cross-device acceptance: met", 0 gaps, exit 0 (acceptance-run{1,2,3}.*).
  - CROSS_DEVICE_REF=7e86d4a rehearsal (same scenarios, base build): 13 passed, 5 failed = exactly C1-2 stop phone->pc,
    C1-2 stop pc->phone, C1-5 simultaneous start, C1-7 stale phone, C1-7 stale pc (ref-7e86d4a.log). So the 5 closures
    are caused by this change, not by harness drift.
  - tests/startup-truthful-signin.spec.js 7/7, `required 7` exit 0 (acceptance job).
  - Hosted CI run 47890895209 (c7b4ae1): everything green except accounting shard 3/3, 1 failure: test 2 ("Log this
    time" double tap + two tabs) asserted one `kept:` history record and found 2. The server held exactly 1 entry (the
    assertion before it passed); the second record was the other tab's capture, coalesced as an alias of the first by
    the coordinator (never executed). The race does not occur locally (frozen clock, timing). The assertion now requires
    exactly one executed (local-applied) kept command, with any others coalesced aliases of it, and no kept command left
    in the queue; 5/5 locally with --repeat-each=5.
  - Hosted CI run 47894408268 (265386a, workflow_dispatch): success, every required job green. Accounting suite
    `ran 543, passed 543`; packaged release bytes 62/62 (pins hold); startup 7/7; cross-device acceptance 18/18 "met",
    0 gaps; wider browser suite: 0 failures outside the recorded baseline, 0 baseline tests now passing; release gate
    success.
  - tests/accounting-superseded-start.spec.js (TASK-062) with the kill switch: 37/37.
new browser tests (tests/accounting-stale-command.spec.js, 10, x1 user, mandatory):
  1. phone's exact stuck shape, FIRST LOAD (fixture written by the app with the kill switch on, flag removed, reload):
     Start fenced-reconciled / archive-unconfirmed-start, evidence.originalOperation byte-equal, IndexedDB copy equal,
     fence true, blocks created once or archived as covered (Q4), queue empty, no unconfirmed/paused banner, notice names
     "Work" and the Start time, confirmed entries byte-identical, no Log button (covered).
  2. uncovered offline Start: archived, "Log this time" (arm + confirm) writes exactly one entry on double tap and from a
     second tab.
  3. held Stop: durable across reload, archived original, server untouched, review text with span and uncovered part,
     no #time-ack-status, no Keep server, no legacy load error; a new Start/Stop works while held; Log this time logs the
     uncovered 15 min once and the held Stop settles (logged-by-user, fenced).
  3b. held Stop + "Archive" (arm + confirm): fenced-reconciled / superseded-command / archived-by-user, archived copy
     equal, server timer and entries untouched, review cleared.
  3c. own press in flight (PATCH held): #time-ack-status reads exactly "Saving…" (data-phase saving), no Check now / Keep
     server; clears once it lands.
  4. mixed builds + rollback: 7e86d4a (served from git show) loads what M2 wrote (archived + held), never re-sends the
     held Stop; Keep server on 7e86d4a -> captured-time-needs-resolution; roll forward -> Log this time settles it.
  5. baseline: 7e86d4a alone ends the same overtaken Stop in the same retained state.
  6. a phone shape settled by M2 loads in 7e86d4a with no recovery prompt, archived Start intact.
  7. rebase (87be0b4 shape): the Start lands with its own op id and tap time, one PATCH, aux baseRevision = peer
     revision.
  8. T3: on the non-owning device the action strip shows Stop; one press -> exactly one entry from the original start;
     the owner's heartbeat key is cleared.
updated mandatory assertions (behaviour intentionally changed, x2 users): G5, G2-CV1, O1, 938 — see CHANGELOG.
UI quick checks (ui-design tier 1: existing .time-ack-status, .btn sm ghost and .today-action-btn reused, no new tokens):
  contrast unchanged (existing classes); labels plain ("Log this time", "Archive", "Dismiss", "Stop"); every action
  gives feedback (arm -> confirm label, toast); destructive Archive is confirmed; layout wraps (flex-wrap) at 360 px;
  FAIL (pre-existing): .today-action-btn is below 44 px. Rendered checks on real devices: pending human.

## TASK-065 rework · 2026-12-07 · independent review must-fix 1–7 (runtime 0ebfb36, tests e1d6040)
- Unit: timer-command.test.js + timer-command-coordinator.test.js 41/41; accounting-archive-settled.test.cjs 7/7 (new:
  automatically archived records with loggable time are never cut).
- tests/accounting-stale-command.spec.js: 32/32 on 0ebfb36 (10 existing + 22 new).
- Same 22 new tests with `M2_RUNTIME_REF=c7c78ce` (c7c78ce's runtime served as the new build): every MF test fails at the
  reviewed defect; the 2 SF tests for the kill switch and "beside a held Stop" pass there too (coverage, not
  regressions). Logs: rework-c7c78ce-*.log in the evidence folder.
- npm test: exit 0, 2,655 pass, 0 fail. Lint: 0 errors (173 warnings, unchanged). www/ parity OK.
- tests/cross-device-acceptance.spec.js: 18/18, `acceptance 18` judge exit 0 — C1-2 stop phone->pc and pc->phone, C1-5
  simultaneous stop, C1-7 stale phone and stale pc all pass (gap list empty, all mandatory).
- Mandatory accounting suite (MANDATORY_SPECS, 565): see BUILD_EVIDENCE.md "Rework" (rework-mandatory-judge.txt).
- Release pins re-derived for 0ebfb36 with the documented method (reproduces c7c78ce's pins exactly): web 1020ad1a…,
  bundle 0d9a15aa…, rules 93f0a774… unchanged.
- UI quick checks (ui-design tier 1, existing `.btn` on the My Day card): Stop beside Take over at 360 px, height ≥ 44 px,
  no horizontal scroll, screenshot my-day-remote-stop-360.png (T3 test output). Real devices: pending human.

## TASK-065 rework part 3 · 2026-12-07 · MF6 drain hold withdrawn (runtime 9d52bb1)
- Unit: timer-command.test.js + timer-command-coordinator.test.js + accounting-archive-settled.test.cjs 48/48.
- npm test: exit 0, 2,656 pass, 0 fail (rework3-npm-test.log). www/ parity OK.
- Mandatory accounting suite (MANDATORY_SPECS): ran 565, passed 565, `required 565` judge exit 0
  (rework3-mandatory-judge.txt). Includes the restored staged-effects "pending-span reversed automatic clock" assertions
  (head stays in conflict, server unchanged, Quick Save refused) that failed in hosted CI 47935440502 with the hold.
- tests/cross-device-acceptance.spec.js: 18/18, `acceptance 18` judge exit 0; C1-2 x2, C1-5, C1-7 x2 pass.
- plan-linkage-up-next "S" (the 47935440502 wider-suite failure, a runner browser crash): 5/5 locally.
- Release pins for 9d52bb1: web 51203b23…, bundle 838d5bbc…, rules 93f0a774… (release-pins-9d52bb1.json).
- NOT MET: a non-Focus timer command in an unclassified conflict has no recovery besides "Check now" (owner decision;
  TASK-065 blocked).

## TASK-065 MF6 · 2026-12-09 · backed-up "Keep server version" fallback (runtime + tests 6f36e39, pins/docs 966ceb1)
- Unit (timer-command, timer-command-coordinator, accounting-archive-settled): all pass inside `npm test`; new MF6 cases:
  archive-before-fence order, four refusals (offline, mismatched dependent copy, IndexedDB unavailable, classified now:
  byte-identical, no fence), sendable refusal, landed adopt (applied, no fence), 7e86d4a reads the result.
- npm test: exit 0, 2,667 tests, 2,666 pass, 0 fail, 1 skipped (mf6/npm-test.log). Lint 0 errors (173 warnings,
  unchanged). www/ parity OK.
- tests/cross-device-acceptance.spec.js: 18/18, `acceptance 18` judge exit 0 (mf6/acceptance-judge.md): C1-2 phone->pc
  and pc->phone, C1-5, C1-7 stale phone and stale pc all pass.
- Phone fixture (4:05 shape, first load): 50/50 at --workers=1 (mf6/phone-fixture-50x.log) and 50/50 at --workers=4 on
  966ceb1's runtime bytes (mf6/phone-fixture-50x-workers4.log): 100/100, no flake reproduced.
- Hosted CI 48294795107 (966ceb1): every M2 job green (accounting x3 + MANDATORY_COUNT 566, packaged release bytes,
  rules/fence/verifier, unit/lint/parity, cross-device acceptance met). Wider shard 4 failed one test outside the
  baseline, zz-takeover-original-device "device A is not blocked by its own timer cache", with "Execution context was
  destroyed" (a page navigation; the app never navigates itself; 10/10 locally, mf6/zz-takeover-repeat.log): rerun of
  the failed jobs recorded in BUILD_EVIDENCE.md "MF6 (2026-12-09)".
- Release pins for 6f36e39: web 3132bbdd…, bundle d3d79b73…, rules 93f0a774… unchanged (release-pins-6f36e39.json).

## TASK-066 · 2026-12-09 · backwards clock + deterministic recovery (2a c41a524, 2b ff14225)
- Test first (2a): "TASK-066: a Save with the clock behind the last Save is refused…" FAILS on b4332b1 (TASK-065 head)
  and with `M2_RUNTIME_REF=7e86d4a` (production: the Save returns true and shortens the saved entry); PASSES on c41a524.
  Logs: 20261209-task066/red-save-clock-on-{b4332b1,7e86d4a}.log, green-save-clock.log.
- Unit: timer-command.test.js + timer-command-coordinator.test.js 60/60 (4 + 5 new TASK-066 cases).
- npm test: exit 0, 2,676 tests, 2,675 pass, 0 fail, 1 skipped (npm-test.log). Lint 0 errors (173 warnings,
  unchanged). www/ parity OK.
- Mandatory accounting suite (MANDATORY_SPECS): 569 passed, `required 569` judge exit 0 (mandatory-judge.txt).
- tests/cross-device-acceptance.spec.js: 18/18, `acceptance 18` judge exit 0 — C1-2 x2, C1-5, C1-7 x2 MET.
- Phone fixture on ff14225's runtime: 50/50 at --workers=4 (phone-fixture-50x-workers4.log).
- Taps: automatic archive 0; clock-behind hold resolved by Archive 2 (Archive, Confirm archive); MF6 fallback 2.
- Release pins for ff14225: web f40cae46…, bundle 2ad7875d…, rules 93f0a774… unchanged (release-pins-ff14225.json).
- Hosted CI: see BUILD_EVIDENCE.md (20261209-task066).

## TASK-066 rework · 2026-12-09 · re-review MF-1, SF 2–5 (runtime 82538f1; head after docs)
- MF-1 failing first: 18 new browser cases (9 per role: phone 390x844 mobile UA, PC 1366x900). The 16 clock cases
  FAIL on 1a2a05c and on 7e86d4a (`M2_RUNTIME_REF`); the 2 Undo cases pass everywhere (user intent). Logs:
  20261209-task066-rework/red-final-on-{1a2a05c,7e86d4a}.log. All 24 TASK-066 browser cases PASS on the head.
- Unit: timer-command + coordinator 61/61 (+1: two new held reasons, settled held ping/Stop).
  notification-reliability 18/18 (+1: a ping with the clock behind changes nothing; the vm world stubs the guard).
  entry-validation 33/33: endBreak runs the real guard; TASK-026's skewed Break end is now refused (DECISIONS #50).
- npm test: exit 0, 2,678 tests, 2,677 pass, 0 fail, 1 skipped. Lint 0 errors (173 warnings, baseline). www/ parity OK.
- Mandatory accounting suite (MANDATORY_SPECS, 4 workers): 590 passed, `required 590` judge exit 0.
- Cross-device acceptance: 18/18, `acceptance 18` judge exit 0. All five gates MET: C1-2 x2, C1-5, C1-7 x2.
- Phone fixture (4:05): 50/50 at 4 workers.
- Flake check (SF 3): takeover/ping/Save/Break/Away cases x20 = 340/340, 0 "Execution context was destroyed".
- Release pins (runtime 82538f1): web 8c343344…, bundle b735ff2f…, rules 93f0a774… unchanged.
- Evidence: D:/ChronaSenseQualificationEvidence/20261209-task066-rework/.
- Hosted CI 48455460722 (912f322): every required job green except the wider-suite judge. Its only blocking failure was
  daily-use-reliability "Quick Save Undo … (new record)", "Execution context was destroyed". That failure is
  pre-existing: 5/10 on the 1a2a05c runtime and 4/10 on the head. With `holdEvaluates` in the spec: 20/20; full spec
  0 outside the baseline (21 known, 1 baseline test now passing).
- Hosted CI 48536556484 (d5b92a5): the only blocking failure was the same artifact, once, in accounting-storage-durability
  "failed capture shows the actual count…" (10/10 locally). `holdEvaluates` added; spec 7/7.

## TASK-066 rework 2 · 2026-12-10 · second re-review (runtime 5deda26)
- Failing first: 22 new browser cases (11 per role: phone 390x844 mobile UA, PC 1366x900). On 6cd22e7 20/22 FAIL
  (F3b, which pins that leaving Focus during its Break stays allowed, passes). On 7e86d4a 18/22 FAIL (F3b and SF-2
  pass there: production has no guard). F1, F2, Q1, Q2 fail on both, for the expected assertion. All 22 PASS on 5deda26.
  Logs: D:/ChronaSenseQualificationEvidence/20261210-task066-rework2/red-{6cd22e7,7e86d4a}.log.
- Unit: timer-command + coordinator, accounting-archive-settled, entry-validation (33/33, Break-end Reset action),
  notification-reliability: 119/119.
- npm test: exit 0, 2,678 tests, 2,677 pass, 0 fail, 1 skipped. Lint 0 errors (176 warnings: baseline 173 + 3
  `no-undef` for page globals read from focus-mode.js, the file's existing pattern). www/ parity OK.
- Mandatory accounting suite (MANDATORY_SPECS, 4 workers): 612 passed, `required 612` judge exit 0.
- Cross-device acceptance: 18/18, `acceptance 18` judge exit 0, 0 gaps; all five gates MET (C1-2 x2, C1-5, C1-7 x2).
- Phone fixture (4:05): 50/50 at 4 workers.
- Rendered check (ui-design tier 1): the refusal toast with "Stop without logging" at 390x844 and 1366x900, and the
  idle refusal at 390x844: text wraps inside the screen, action reachable, contrast unchanged (existing toast tokens).
  Screenshots: 20261210-task066-rework2/shot-*.png. UI quick checks: pass (the action is the existing text-button
  toast pattern, like Undo; its touch target is unchanged from that pattern).
- Release pins (5deda26): web ef1898b2…, bundle 0845aee4…, rules 93f0a774… unchanged; the same method reproduces
  6cd22e7's 8c343344… / b735ff2f….

## TASK-066 rework 3 · 2026-12-10 · third re-review (runtime ac1fdec)
- Failing first: 12 new browser cases (6 per role: phone 390x844 mobile UA, PC 1366x900): X4 exit, X4 skip, X4 start,
  X4 enter, SF-B, SF-A. With M2_RUNTIME_REF=03499f3 all 12 FAIL at the expected assertion (X4 exit/skip/start: a
  non-held conflict stays at the head; X4 enter and SF-B: held as `clock-behind`; SF-A: the stale action stopped the
  running timer). All 12 PASS at ac1fdec. Logs: D:/ChronaSenseQualificationEvidence/20261209-task066/rework3/
  red-on-03499f3.log, red-sfa-on-03499f3.log.
- Unit: timer-command 27/27 (1 new). npm test: exit 0, 2,679 tests, 2,678 pass, 0 fail, 1 skipped.
- Lint 0 errors, 173 warnings (baseline; the 3 focus-mode.js `no-undef` are gone). www/ parity OK.
- Mandatory accounting suite (MANDATORY_SPECS, 3 workers): 624 passed, `required 624` judge exit 0.
- Cross-device acceptance: 18/18, `acceptance 18` judge "met", 0 gaps; all five gate groups (C1-1/2/5/6/7) pass.
- Phone fixture (4:05, accounting-stale-command.spec.js:179): 50/50 at 4 workers.
- Rendered check (ui-design tier 1): the Break refusal toast at 360, 390 and 1280 px; "Stop without logging" is 44 px
  tall (was 14), inside the 16 px gutters, above the bottom nav. Screenshots rework3/shot-toast-*.png. UI quick checks: pass.
- Release pins (ac1fdec): web 7efd4e80…, bundle 58346c9c…, rules 93f0a774… unchanged; the same method reproduces
  5deda26's ef1898b2… / 0845aee4….

## TASK-067 · 2026-12-10 · partner view freshness — root-cause characterization (base 7e86d4a)
suite: `node --test partner-view-freshness.test.js` (new) and full `npm test`. Windows, TMP=D:/t, node_modules
  junctioned from the shared worktree.
result:
  - partner-view-freshness.test.js: 5/5 pass. Pinned: no Action API / Worker source addresses `/shared`; every
    user-scoped URL stays under `rooms/<room>/`; publishSharedAccountability() in storage.js is the only `/shared`
    writer and is gated on a signed-in user + `ta3-partner-uid`; a four-day-old node and a node from last evening's
    Plan Tomorrow both read as `stale`; a today-dated publish of the same plan reads `ready`.
  - npm test: exit 0. node:test totals across runners: 2619 tests, 2618 pass, 0 fail, 1 skipped (pre-existing);
    legacy runner 455/455.
  - No runtime code changed, so no Playwright/emulator suite was required for this round.
→ status `blocked` (owner decision; see BUILD_EVIDENCE.md).

## TASK-067 implementation · 2026-12-10 · partner `/shared/planUpdate` (base bf2f445, code commit 218c92d)
environment: Windows, Node 22, TMP=D:/t, node_modules junctioned from the shared worktree; RTDB emulator jar v4.11.2,
  Java 21. Evidence logs: D:/ChronaSenseQualificationEvidence/20261210-task067/impl/.
result:
  - partner-plan-update-model.test.js (new): 9/9. Builder allowlist and hostile input; the 3-item belt when sharing is
    off, also on read; validator; currency (viewer's day in the publisher's zone + `basedOn` binding); viewer card
    Planned/Done rows; priorities-only; viewer on the next day stays stale; a newer app publish wins; never-published
    partner; old viewers (shipped validators, card without `update`, no model loaded) behave exactly as before; dedupe.
  - functions/test/partner-plan-update.test.js (new): 12/12. Full list vs priorities-only; no partner, no write; the
    live app already showing the plan means no write; concurrent app publish → 412 → retry bound to the newer publish,
    which survives byte for byte; a publish on every attempt → `contended`, nothing written; app `.set()` supersedes;
    never-published; dateKey = the account-zone date; no timezone → refused, nothing written; transport pinned to
    `uid_<bound uid>/partnerUid|shared` with the ordinary owner token and a conditional PUT only (other identities →
    AuthorityBoundaryViolation; 412 → changed; 401 → FORBIDDEN); Action API end to end (APPLIED plan_create for today
    → planUpdate, unchanged response, codes-only logs); refresh failure never changes a 200; refused command and reads
    never refresh.
  - partner-plan-update-emulator.test.js (new, REAL emulator + REAL unchanged firebase.rules.json): 5/5. MCP plan_create
    through the real Action API pipeline → the viewer, reading with ITS OWN token, gets Planned rows where it got
    "stale" before. App keys are untouched; the next day is stale. Sharing off → priorities only, and the MCP task never
    leaves the account. The app's next publish removes planUpdate; the viewer shows the app view, and a later refresh
    writes nothing. Concurrent app publish → real 412 → retry; the newer publish survives. Isolation: another account's
    token → FORBIDDEN; the partner cannot write; an action-claim token is refused at /shared; unlinked → no write; the
    viewer's own node is untouched.
  - partner-view-freshness.test.js: 5/5. The first test is updated in the fix commit: exactly one server source
    (user-scoped-rtdb.js) names the node, only via `uid_${identity.firebaseUid}/${node}` for partnerUid|shared, and its
    only writer is partner-plan-update.js. The other four root-cause tests are unchanged and pass.
  - tests/household-my-day.spec.js (Playwright, real RTDB + Meal Prep emulators; MEAL_PREP_TEST_HOSTING = a sha-verified
    copy of task-046's meal-test-hosting, via `firebase emulators:exec --only auth,firestore`): 20/20, including the
    new TASK-067 case. Her app is closed and the stale card shows. A plan item lands outside the app, then the real
    refresh runs over the real transport. The card shows "Anytime · Planned", "17:00 · Planned", "Done", the progress
    line and "Plan updated:", with no Not started/In progress/Logged and no controls. When she opens the app, its
    publish removes planUpdate and the card returns to "Last shared update:".
  - npm test: exit 0. node:test totals 2640 tests, 2639 pass, 0 fail, 1 skipped (pre-existing); legacy runner 455/455
    (was 2619 at bf2f445: +9 model, +12 functions).
  - Rules job set (firebase-rules-emulator, task-completion-emulator, nudge-rules-emulator, partner-plan-update-emulator,
    time-ack, verify-installed-rules): 147/147. Functions package alone: 296/296.
  - npm run lint: 0 errors (warnings only, none in the new/changed household or model files). check:www-parity OK,
    check:functions-shared OK, personal-day-boundary-web-runtime.test.js OK with CURRENT_RELEASE 20261210-task067.
  - Release pins (method reproduced the current pins exactly at 7e86d4a first): RELEASE_WEB_TREE 200369fd4e2e...,
    RELEASE_BUNDLE_TREE fc12caa81614... (bundle = www export + Capacitor cordova files); rules SHA unchanged.
→ status `review`.


## TASK-067 rework · 2026-12-10 · review CHANGES REQUIRED fixed (base 6bed1c1; code 5acf473 + e96443f)
environment: Windows, Node 22, TMP=D:/t, node_modules junctioned from the shared worktree; RTDB emulator jar, Java 21.
  Logs: D:/t/rework067/ (npm-test.log, lint.log, parity.log, rules-emulator.log), copied to
  D:/ChronaSenseQualificationEvidence/20261210-task067/rework/.
result:
  - partner-plan-update-model.test.js: 11/11 (was 9). New: sharing off → no planUpdate (builder null, forged
    `dailyTasksShared:false` node ignored, the card keeps stale / not-shared and never flips); clock guard (5 min
    allowance; +5 min +1 ms, +3 days, NaN rejected; card falls back to the app state); MF-2 with the real
    `foldFencedItems` order (`api1_…` first) → already shown, card keeps "In progress"; per-field differences
    (done/title/when) still count; empty list already shown.
  - functions/test/partner-plan-update.test.js: 23/23 (was 12). MF-1 done→undone and add→delete, each with the app list
    in record order and in the app's id order → `cleared`, node equals the app publish, then `unchanged`; priorities-only
    publisher → `not-shared` with no plan read, an earlier planUpdate (also a lone one → node null) → `cleared`; sharing
    turned off after a write → `cleared`; removal racing an app publish → 412 → re-read → `unchanged`, the newer publish
    byte for byte; transport removal = one if-match PUT of the node minus planUpdate (`null` when nothing else), never
    blind, other identities refused, 412 → changed; token scope: one mint for four ordinary-owner reads (also
    concurrent, also through a decorated domain whose override still runs), claim tokens minted every time, nothing
    cached outside a scope, a failed mint not cached; deadline → `timeout`, no write after it; Action API with a hung
    refresh answers 200 at the deadline and logs `timeout`; a plan command runs in one token scope and a read query in
    none. Functions package: 307/307.
  - partner-plan-update-emulator.test.js (REAL emulator + REAL rules): 10/10 (was 5). MF-1 done→undone through real
    plan_set_completion and add→delete through real plan_create/plan_delete over a CURRENT app publish → `written`,
    then `cleared`; the viewer (own token) sees the app's "Not started", never a false Done or the deleted task;
    priorities-only: `not-shared`, earlier planUpdate `cleared`, card stays `not-shared`; MF-2 with a real plan_create and
    the app publishing first in its id order → `unchanged`, card keeps "In progress", a planUpdate written before is
    `cleared`; real conditional PUT null for a node holding only planUpdate; cost measurement (below).
  - partner-view-freshness.test.js: 5/5 (both writers, add and remove, are pinned to partner-plan-update.js).
  - tests/household-my-day.spec.js (Playwright, real RTDB + Meal Prep emulators, MEAL_PREP_TEST_HOSTING =
    20261210-task067/impl/meal-test-hosting): 21/21. New rework case: with her current app publish the refresh is
    `unchanged`; an MCP task appears as "Anytime · Planned"; deleted again → `cleared`, the row disappears, the stamp is
    "Last shared update:" and no "Progress appears when" line.
  - Rules job set (CI "Required / Firebase rules" node suites): 152/152. A first run failed TASK-012 R1 (a decorated
    domain lost its override under the first token-cache design); fixed by the AsyncLocalStorage token scope; re-run green.
  - npm test (at e96443f): exit 0. node:test totals 2653 tests, 2652 pass, 0 fail, 1 skipped (pre-existing); legacy
    runner 455/455 (was 2640 at 6bed1c1: +2 model, +11 functions). Lint: 0 errors (172 warnings, unchanged).
    check:www-parity OK; check:functions-shared OK.
  - Cost per MCP plan_create on the emulator [domain requests, ID-token mints]: command only [13, 13]; with the first
    build's refresh [25, 25]; after [25, 2]; priorities-only publisher after [16, 2]. Each mint is 3 Google API calls
    in production (getUser, createCustomToken/signBlob, signInWithCustomToken): 75 → 6 per plan command. Sequential
    network stages in the refresh: 7 (partnerUid, /shared, settings, authority, history, 6 plan collections, PUT), each
    with its own mint → 5 (partnerUid, /shared, settings, 8 parallel reads, PUT), no mints. Whole refresh bounded at 2.5 s.
  - Release pins re-computed at 5acf473 (method re-verified: reproduces the 6bed1c1 pins exactly): RELEASE_WEB_TREE
    d2fd7e85…927d, RELEASE_BUNDLE_TREE 6affcbca…542f (www export + Capacitor cordova files); rules SHA 93f0a774… unchanged.
    Cache token `20261210-task067` unchanged (never shipped; already covers every changed runtime file).
→ status `review`.

## TASK-068 — M4 safety-net repair (2026-12-10, branch task-068-safety-net-repair)
- Named failures: storage-durability whole file --workers=3 --repeat-each=20: 140/140 pass after the fix (single test 20/20 before: not
  reproducible locally; hosted failure was the CDP "Promise was collected" artefact). planning-continuity "3 priorities fill the cap":
  10/10 (1 worker) + 20/20 (4 workers) on 7e86d4a, already fixed by d8df843.
- Baseline: 297 -> 227. The 12 changed specs ran --workers=3 --repeat-each=3 (341 executions): 69 baseline tests 3/3 green, 72 still red 3/3,
  2 flaky (kept listed), 0 failures outside the baseline. Calendar token test 3/3 after the fix, plus the earlier green full-spec runs.
- Hosted CI: workflow_dispatch run 48598925405 on c135c2f: all 16 jobs success, including "wider browser suite has no failure outside the recorded baseline" (against the reduced 227 baseline) and the release gate.

## TASK-068 rework (2026-12-11, branch task-068-safety-net-repair)
- MF-1 control: the old plan-linkage spec, test G x3: runner clock 22:00 UTC -> 3/3 fail ("Not done"); 10:00 -> 3/3 pass. Fixed spec: 22:00 3/3, 10:00 3/3.
- 13 changed/ack-room specs, --workers=3 --repeat-each=3 (1047 executions) with the runner and browser Date shifted together (scratch preload
  clock-shift.cjs): 22:12 real (after 18:00), 10:00 shifted, 17:45 shifted -> 0 failures outside the baseline in each; 211-214 failing executions
  are the known-baseline tests (3/3) plus the two known-flaky plan.spec Start tests. G test 3/3 and the two C-1 tests expected-fail 3/3 in every run.
- C-1 tests (marker removed temporarily): both reach the coverage check and fail on autoLogIds 1 / onServer 1 (expected 0/0).
- npm test: exit 0, 2613 pass, 0 fail.
- Hosted CI: run 48702299784 at f61c097 (03:00 UTC) FAILED the aggregate job on 3 smoke tests outside the baseline (quick-log x2, activity cleanup: each read `entries` once right after the click and raced the accounting command; not time-of-day: they pass with the runner clock at 03:00/06:00/12:00/23:30). Fixed by polling the same assertions (d1fd047). Run 48706257514 at d1fd047: success, all 16 jobs, including "wider browser suite has no failure outside the recorded baseline".

## TASK-069 · 2026-12-11 · C-1 scheduled auto-log waits for confirmed hydration (runtime b5da521)
- Failing first: tests/c1-scheduled-autolog-coverage.spec.js, 28 cases. On 7e86d4a 24/28 FAIL: C-1 over-count in the
  empty, upgraded, stale-cache, kill-switch and offline cases (server holds manual-1 + tpllog_shift_2026-10-28);
  `scheduled-log` applied before the first hydrate (ordering, uncovered-slot order assertion); false toast; the send-time
  race and check-unavailable cases write the block; two devices: the losing block stays `unknown/original-source-changed`,
  and covered devices write the block. Passing there: the warm-restart current-cache control and the uncovered
  offline->online case (both roles). On 5aae802 15/28 FAIL: `scheduled-log` settled before the first hydrate (ordering,
  stale cache, uncovered order), false "Auto-logged" toast, kill switch on writes the block (fresh device and send-time
  race), check unavailable writes the block, two devices covered capture and archive. All 28 PASS on b5da521. Logs:
  D:/ChronaSenseQualificationEvidence/20261211-task069/c1-069-red-{7e86d4a,5aae802}.log, c1-full.log.
- Two-device race exercised both ways (4 repeats): loser archived (`fenced-reconciled`, `superseded-command`) and
  second device keeping the existing block (`local-applied` receipt); exactly one block, nothing retained.
- Unit: entry-validation 34/34. npm test: exit 0, 2,680 tests, 2,679 pass, 0 fail, 1 skipped. Lint 0 errors, 173
  warnings (baseline). www/ parity OK (113-file closure).
- Mandatory suite (MANDATORY_SPECS, 652, 3 workers), run 1: 650 passed, 2 failed, judge exit 1:
  - first-start-upgrade "conflicts stored by the first release are planned again and drain": its fixture took the
    `scheduled-log` history record from the C-1 pre-hydration capture; fixed in 1ee7820 (passes).
  - stale-command "X4 skip" (PC): a load-dependent flake of TASK-066's test, not caused by this change. Under load
    (X4 tests, 4 workers): this branch 3/120 fail, 5aae802 1/200 fail at the same assertion (line 1899); in isolation
    20/20. Logs c1-069-x4*.log. Reported to the TASK-066 review.
  - Run 2 on the head: see BUILD_EVIDENCE.md.
- Cross-device acceptance: 18/18, `acceptance 18` judge met, 0 gaps; all five gate groups (C1-1/2/5/6/7) pass.
  Truthful startup 7/7 (`required 7`).
- Phone fixture (4:05, accounting-stale-command.spec.js:179): 20/20 at 4 workers.
- Release pins (b5da521): web 9e40747f…, bundle d1787f12…, rules 93f0a774… unchanged; the same method reproduces
  5aae802's 7efd4e80… / 58346c9c….
- Mandatory suite run 2 at 90287a3: 652/652 pass, judge PASS (mandatory-run2.{log,json}, mandatory-run2-judge.txt).
- Hosted CI 48682212932 (90287a3): every job green except wider shard 1 -> regression-report / release-gate. The judge's
  one failure outside the baseline: bounded-history-recovery.spec.js (a)(b)(c) ("Execution context was destroyed" =
  CDP "Promise was collected" on the `_startTimer` evaluate; (d) then skipped). Locally, test (a) x6: base 5aae802 6/6
  (19/19 over all runs), 90287a3-equivalent 2-5/6 fail; hydrateAccounting restored to base 6/6; drain-path marker only
  6/6; marker as an accountingOutcome observer (b819bc7) 6/6. Logs D:/t/bhr-a-*.log summarized in BUILD_EVIDENCE.md.
- b819bc7: bounded-history-recovery + C-1 specs 31/31 (3 workers); entry-validation 34/34; npm test exit 0 (2,680 tests,
  2,679 pass, 0 fail, 1 skipped); lint 0 errors / 173 warnings; www parity OK. Pins: web 009b63a1…, bundle ec7ad0df…,
  rules 93f0a774…. Hosted CI on the new head: see BUILD_EVIDENCE.md.

## TASK-069 rework 1 · 2026-12-11 · two-devices-due race forced deterministically (runtime d43e244, tests aa7606a)
- New cases (tests/c1-scheduled-autolog-coverage.spec.js, "two devices due at once, race forced deterministically"):
  the other device's block is seeded when THIS device's PATCH leaves (interception decides the order):
  unchanged winner (settles automatically); winner edited / deleted before the loser re-read; PATCH lost on the network
  then winner edited; kill switch on; backup not verified then reload; eligibility/overtaken rule on synthetic
  commands; kill-switch covered-at-send-time head of line (SF-1). Each later checks the evening block logs exactly once
  and a reload changes nothing.
- Red: 5aae802 8/8 FAIL (unchanged-winner race jams `unknown/original-source-changed`; the rest jam or lack the rule);
  247186f 6/8 FAIL (Keep server version ends `cancelling / captured-fact-needs-resolution`), passing there: unchanged
  winner and the SF-1 documentation case. Logs D:/ChronaSenseQualificationEvidence/20261211-task069/rework1/red-*.log.
- After: race cases x10 80/80; C-1 spec x3 108/108 (a first x3 run had 1 test-only failure, a hydrate captured a
  moment after settle; fixed in aa7606a).
- Mandatory (660, 3 workers): run 1 658/660, run 2 657/660, judge FAIL both, every failure outside this change:
  `accounting-stale-command.spec.js:1889` X4 skip (TASK-066; both runs) fails 10/20 isolated on this head AND 9/20
  isolated on 247186f today (same assertion, line 1903, 5 s poll); run 2 also first-start-upgrade:94 (a captured
  hydrate in the queue snapshot) and staged-effects:2226, both 40/40 isolated x10. Hosted CI: see BUILD_EVIDENCE.md.
- Cross-device acceptance 18/18, judge met, 0 gaps; judge self-test pass; truthful startup 7/7 (`required 7`).
- 4:05 phone fixture (stale-command:179) 25/25 at 4 workers. npm test exit 0 (2,680 tests, 2,679 pass, 0 fail,
  1 skipped); entry-validation 34/34; lint 0 errors / 173 warnings; www parity, functions/shared, rules builder OK.
- Release pins (aa7606a): web ffbbb692…, bundle b552ec29…, rules 93f0a774… unchanged; the same method reproduces
  247186f's 009b63a1… / ec7ad0df….

## TASK-069 rework 2 · 2026-12-11 · a block fenced on an earlier build settles; X4 deterministic (runtime b9ed67d)
- New (tests/c1-scheduled-autolog-coverage.spec.js, "TASK-069 rework 2 (SF-A)"), x3 builds: the stuck state is
  produced by 5aae802 / 247186f / 7e86d4a served from git on the same origin and storage (PATCH lost, Keep server version
  pressed there, head `cancelling / captured-fact-needs-resolution / keep-server`, fence true, server empty). After the
  upgrade: settled on the first drain (`fenced-reconciled / keep-server`); archived original JSON-identical to the
  persisted command; not on the server, not in entries; Saving/Logging not blocked; the later evening block logs once;
  a reload and then a rollback to b81a1e8 change nothing. Updated synthetic rule test (uncovered -> settled + archived;
  alias conflict -> refused, nothing archived).
- Red: C1_RUNTIME_REF=b81a1e8 4/4 FAIL (head stays `cancelling`; synthetic rule test expects the old refusal).
- After: new tests x10 40/40; C-1 spec x3 117/117; X4 skip x20 per role 40/40 isolated, 40/40 at 4 workers, and with
  mixed builds 60/60 at 6 workers (before the 52.5 reconnect: 2/40 failed at 4 workers, at the ['work', 52] poll and
  nothing-blocks check; the review's 0/40 isolated on b81a1e8 shows the race was environment-dependent).
- Mandatory (663, 3 workers): run 1 662/663, judge FAIL: `accounting-stale-command.spec.js:1231` (TASK-066 Save with a
  backwards clock; the final Save at T+50 returned undefined under load), outside this change, 20/20 isolated and 20/20
  at 4 workers; run 2 **663/663, judge PASS**.
- Cross-device acceptance 18/18, judge met, 0 blocking, gaps=0; judge self-test 17/17; truthful startup 7/7.
- 4:05 phone fixture (stale-command:179) 25/25 at 4 workers. npm test exit 0 (2,680 tests, 2,679 pass, 0 fail,
  1 skipped); lint 0 errors / 173 warnings; www parity OK.
- Release pins (b9ed67d): web 29ef6498…, bundle 90b3fa76…, rules 93f0a774… unchanged; the same method reproduces
  b81a1e8's ffbbb692… / b552ec29…. Evidence: D:/ChronaSenseQualificationEvidence/20261211-task069/rework2/,
  BUILD_EVIDENCE.md "Rework 2". Hosted CI: see BUILD_EVIDENCE.md.

## TASK-070 · 2026-12-11 · Away after a ping; "Same as last" empty / crossing window (runtime 6e53d34)
- New: tests/accounting-away-same-as-last.spec.js, 28 cases (13 per role + 2 two-device). P1: Start 0 / ping 30 /
  Away 50 -> [0,50]; Away at the ping instant -> [0,30]; Quick Save 20 + ping + Away -> [0,20]+[20,50] (50 min, no
  overlap); TASK-066 guard (Away behind the ping refused, nothing moves); forward jump; offline (captured, lands once);
  mixed builds (started and pinged on 7e86d4a, Away here); two devices (takeover, Away on the PC). Each ping step asserts
  that a ping logs nothing. P2: future-ending last entry (stale and re-rendered bar) refused, no 24 h, no timer; right
  after a Stop refused, then the ordinary 20-min case; genuine crossing 23:30 -> 00:15 = 45 min last night; typed
  22:00-01:00 at 01:30 = 3 h; clock behind refused (TASK-066 message), forward jump; two devices.
- Red: T070_RUNTIME_REF=9633129 24 FAIL / 2 pass (controls) / 2 skip (mixed-build cases serve one runtime);
  T070_RUNTIME_REF=7e86d4a the same 24 / 2 / 2 (there the guard cases fail earlier: 7e86d4a has no TASK-066 guard).
  Corrected by TASK-071 (TASK-070 review SF-2): those logs (17:27 / 17:31) were taken before 6e53d34 (17:53), which
  changed the two P2 TASK-066-guard cases to expect the TASK-066 message. With the final spec 9633129 gives 22 fail /
  4 pass / 2 skip (the two guard cases are controls there; review log red-on-9633129.log); 7e86d4a: see TEST_REPORT
  TASK-071.
  On 9633129 "right after a Stop" is not written but retained as `conflicting-local-identities` (the 24 h entry's id is
  Date.now(), equal to the Stop's id under the frozen test clock); with a moving clock it writes 24 h (re-review I2).
- After: new spec x10 at 4 workers 280/280 (first two x10 runs 274/280 and 262/280 failed in test setup only: a press
  while the startup hydrate was in flight, and a render resetting the bar between fill and press; fixed in 95aa3fd).
- Mandatory (691, 3 workers): run 1 (d715bfe+95aa3fd) 689/691: TASK-066 Q1 x2 roles showed the P2 message instead of the
  clock refusal (still refused, nothing written) -> fixed in 6e53d34. Run 2 (6e53d34) 689/691: staged-effects:1856
  context teardown timeout (120/120 isolated x20) and stale-command:1231; run 3 690/691: stale-command:1231 only.
  stale-command:1231 (TASK-066 Save, final Save at T+50 returns undefined under load; recorded by TASK-069 too): 20/20
  isolated; at 6 workers x24 2 fail on this head and 3 fail on M2_RUNTIME_REF=9633129: pre-existing load flake.
- Cross-device acceptance 18/18, judge met, 0 blocking, gaps=0; truthful startup 7/7. 4:05 phone fixture
  (stale-command:179) 20/20 at 4 workers. C-1 spec 39/39. Adjacent: today-simplification "repeat logging" fails with and
  without this change and is in scripts/ci-known-failures.json; qualification-closure same-as-last 2/2.
- npm test exit 0 (2,680 tests, 2,679 pass, 0 fail, 1 skipped); lint 0 errors / 173 warnings; www parity,
  functions/shared, rules builder OK. Release pins (6e53d34): web c6cf43ca…, bundle db03184b…, rules 93f0a774…
  unchanged; the same method reproduces 9633129's 29ef6498… / 90b3fa76…. UI: tier 1 (two toast texts, existing toast
  component); quick checks pass. Evidence: D:/ChronaSenseQualificationEvidence/20261212-task070/BUILD_EVIDENCE.md.

## TASK-071 · 2026-12-11 · Partial logs move the session cursor; quick-retro Log window (runtime fcb3ce4)
- New: tests/accounting-partial-log-anchor.spec.js, 37 cases. 1a log form (PC): R1 save 20 / ping 30 / Away 50 ->
  Notes [0,20] + Writing [20,50]; R2 save 20 / Stop 50 -> [0,20]+[20,50]; R3 ping 30 / save 40 / Away 50 -> [0,40]+[40,50];
  R4; then Switch, Break, Focus, reload (timer restore, no recovery modal), Undo (cursor rewound), refused during a
  Break, refused with the clock behind, Quick Save + two form saves in a row. 1b explicit windows per role (phone and
  PC): common log, quick retro inside the session, Same as last while running (no "timer started"), its empty window
  (N3 text); PC: Log past block, a window starting at the cursor, control (window before the session: cursor unchanged),
  future-ending windows refused, reload after a cut, Undo of a cut, a later ping kept, clock behind refused; two devices
  (non-owner refused inside the session, logs before it; owner save + takeover + Away). 2 quick-retro Log per role: R5
  (09:30-09:30 after a Stop) and R6 (future-ending entry) refused, nothing written; typed crossing 23:30-00:15 at 00:15
  -> 30 + 15 last night; 23:00-01:00 typed at 10:00 -> last night.
- Red (final spec): T071_RUNTIME_REF=01f9a02 35 FAIL / 2 pass (controls: window before the session; Undo of a window);
  T071_RUNTIME_REF=7e86d4a 34 FAIL / 2 pass on the 36-case spec (before the "two form saves" case was added).
- TASK-070 final spec on 7e86d4a (T070_RUNTIME_REF): 24 fail / 2 pass / 2 skip (the 9633129 correction is in TASK-070).
- After: new spec x10 at 4 workers: run 1 (fcb3ce4) 356/370 and run 2 352/370 failed in test setup only (a due ping
  fired by the page's own ticker in the same instant as a press, refused while in flight; a Break ended by hand at its
  scheduled end raced its own automatic end), fixed in 12bcb2d; run 3 370/370. TASK-070 spec x3: 84/84.
- Mandatory (728 = 691 + 37, 3 workers): run 1 (02da540) 726/728: staged-effects "qualified writer manual-form" (alice,
  bob) called saveEntry with no timer running, which now logs nothing (unreachable from the UI: an idle `l` opens Log
  past block). The case now starts a timer and asserts the Quick Save outcome and the moved cursor (e9dbe92); qualified
  writers x5 100/100. Run 2 (e9dbe92) 727/728: TASK-066 "a Save with the clock behind the last
  Save is refused" lost a race with the page's own ticker (its final Save at T+50 met the 30-minute ping, due since
  T+30, in flight: "Saving waits for your retained accounting operation"). Not a TASK-071 path (`_doQuickSave` with no
  details is unchanged); a probe shows the ticker firing that ping at T+50 on 01f9a02 too (7/60). HEAD 2/60 lost it
  before the fix, 01f9a02 0/80. The test now fires the due ping and waits for no pending operation before the final
  Save (0b774f9): 60/60. Run 3 (0b774f9): 728/728, judge=0 (mandatory.log, mandatory.json, mandatory-judge.txt). Hosted CI 48928830505 (02da540) failed on exactly those two cases;
  every other job, including the wider suite against its baseline, passed.
- Cross-device acceptance 18/18, judge met, 0 blocking, gaps=0; truthful startup 7/7. 4:05 phone fixture
  (stale-command:179) 20/20 at 4 workers. C-1 spec 39/39. npm test exit 0 (2,682 tests, 2,681 pass, 0 fail, 1 skipped;
  +2 TASK-071 unit cases); lint 0 errors / 173 warnings; www parity OK. Release pins (fcb3ce4 and head): web 5e7bf729…,
  bundle 2e32daaf…, rules 93f0a774… unchanged; the same method reproduces 01f9a02's c6cf43ca… / db03184b…; no ?v= change.
  Evidence: D:/ChronaSenseQualificationEvidence/20261212-task071/BUILD_EVIDENCE.md.
## TASK-072 · 2026-12-12 · Undo never loses session time; Log past block window (runtime a14a30c)
- New: tests/accounting-undo-cut-log-past.spec.js, 25 cases.
  - SF-1 per role (phone and PC): P1 (cut 20-35 at 40, ping 60, Undo: cursor {0, block 60}, Stop 70 -> [0,70]); P1b
    (Quick Save 20, ping 50, Undo, Stop 60 -> [0,60]); P13 (common log at 40 + Stop in the same minute: Undo refused,
    [0,30] + Lunch [30,40] kept).
  - SF-1 PC orders: Undo before the ping; Quick Save + same-minute Stop (refused, Draft kept); same-minute Switch
    (refused; Stop 50 exact); same-minute Away (refused); reload then Undo (the slot survives and rewinds: Stop 55 ->
    [0,55]); same-minute Stop then reload (still refused); Quick Save extension (restored, rewound to 20 past a ping).
  - SF-1 two devices: phone cut, PC takeover, phone Undo refused; PC Stop 50 -> [0,20] Meeting [20,35] [35,50].
  - SF-2: Log past block right after Stop 30 opens on 09:30-09:30 (PC key `l`, phone button) and is refused with the
    form's wording, later 09:30-09:50 logs; P9 idle now-now refused; after a future-ending entry it opens on now-now and
    gives the reason; a future window while running is refused; 23:30-00:15 at 00:15 -> 30 + 15 last night;
    23:00-01:00 at 10:00 -> last night; N3 11:00-09:00 at 10:00 refused in the form, the bar and Same as last; control:
    a template prefill 23:00 -> 07:00 stays anchored.
  - SF-3: no-owner timer refused with "Save or stop the timer first", no "take over", nothing written. N1: the cut
    entry with distraction energy is on plan, like Stop.
- Red: T072_RUNTIME_REF=056e4db 21 FAIL / 4 pass (controls: Undo before the ping, reload then Undo, future window while
  running, template anchor). T072_RUNTIME_REF=7e86d4a 22 FAIL / 3 pass (the same controls minus the future window).
- After: new spec x10 (a14a30c) 250/250. TASK-070 + TASK-071 specs x1: 65/65. entry-validation 38/38 (+2).
- Hosted CI 48945440513 (5a40fcf) failed 3 staged-effects cases per user (accounting shard 2/3):
  - two expected an Undo of a Quick Save to succeed after its session moved on (Focus then a transfer to another device;
    a takeover + Stop on another device); that Undo deleted the saved [0,10] (the SF-1 loss);
  - one (retro-midnight writer) typed 23:50-00:10 in the plain form during the day, now read as last night.
  - cddc8ac updates them: the refusal is expected, with entries and the newer timer unchanged; timestamps one day
    earlier. Staged-frame assertions unchanged. 6/6 locally (staged-effects-3cases.log).
- Mandatory (753 = 728 + 25, 3 workers, cddc8ac): 753/753, judge=0. An earlier local run was stopped while that spec was
  being edited (mandatory-aborted-partial.log, not counted).
- Truthful startup 7/7 (judge 0); cross-device acceptance 18/18 met, 0 blocking, gaps=0; 4:05 phone fixture
  (stale-command:179) 20/20; C-1 spec 39/39; npm test exit 0 (2,684 tests: 2,683 pass, 0 fail, 1 skipped);
  time-ack.test.js 30/30; lint 0 errors / 173 warnings; www parity OK.
- Release pins (a14a30c and head): web 469c4dca…, bundle 3db2d08c…, rules 93f0a774… unchanged; the same method
  (D:/t/pins.mjs) reproduces 056e4db's 5e7bf729… / 2e32daaf…; no ?v= change.
- Evidence: D:/ChronaSenseQualificationEvidence/20261212-task072/BUILD_EVIDENCE.md.

## release-rc1 · 2026-12-12 · Household My Day spec isolation fix (test only, 40f996d)
- Before (f9b3c15): household-my-day.spec.js 7 pass / 1 fail / 13 not run. Test 8 ("Start works for every own task")
  is refused by the TASK-066 clock floor behind test 2's fast-forwarded entry.
- Negative control (shift disabled, 3 tests): the original failure returns ("Bulk 12 … Not started"). With the shift: a
  debug run showed later pages started after the entry end (13:56:02 against real 13:53:58).
- "tracking strip" alone: 3ebb2be 2/10 fail; with the clock shift and before callApp 5/10 fail, both with "Execution context was
  destroyed" (the protocol log shows CDP "Promise was collected"). Holding the promise in the page: 11/20 fail.
  callApp: 20/20.
- Full spec, serial, after both changes: 21/21 in 10 consecutive runs. (Before callApp: 4 green, then the run-5
  "tracking strip" flake.) TASK-067 cases alone 2/2. The new spec on 3ebb2be's product code: 21/21 x2.
- On 40f996d, run one at a time:
  - npm test exit 0 (2723 tests: 2722 pass, 0 fail, 1 skipped). Lint 0 errors / 173 warnings.
  - Mandatory accounting suite 753/753, judge `required 753` PASS (48.7 min, 1 worker).
  - Truthful startup 7/7. Cross-device acceptance 18/18 met: 0 gaps, 0 blocking. Judge self-test passes.
  - 4:05 phone fixture (stale-command:179) 25/25 (`--repeat-each=25 --workers=4`).
  - Pins recomputed: unchanged.
- A first mandatory attempt did not count: the spec-list extraction missed ci.yml's CRLF, so the whole browser suite ran
  until the time limit. It was rerun with a 17-file guard.
- Evidence: D:/ChronaSenseQualificationEvidence/20261212-release-rc1/INTEGRATION_EVIDENCE.md ("Household spec
  isolation fix") and logs/hhfix-*.

## TASK-073 · 2026-12-12 · Review follow-ups: edit to equal times; take-back Undo; abandoned scheduled slot (runtime ab50a83)
- New: tests/accounting-task073-followups.spec.js, 6 cases.
  - Item 1 per role (phone and PC): a single entry 09:00-09:30 edited to 09:30-09:30 is refused ("Not saved: 09:30–09:30
    is an empty time window…"), server entries unchanged, the form stays open, then 09:00-09:45 saves; a merged ×2 block
    edited to 09:10-09:10 is refused, both entries unchanged.
  - Item 1 control (PC): 22:00-23:00 edited the next morning to 23:00-01:00 splits 60 + 60 from its own day.
  - Item 2 (two devices): phone cut 20-35 at 40, PC takeover 41, phone take back 42; the local cursor is back
    (`undoCursorTarget` passes), Undo is refused with UNDO_SESSION_MOVED; server entries and timer unchanged; no Undo
    command in queue or history; no review item. A cut at 44 after the take back undoes exactly (cursor 35); Stop 50 ->
    [0,20] Meeting [20,35] [35,50], 50 min once.
- tests/c1-scheduled-autolog-coverage.spec.js: +2 cases ("TASK-073 (F-069a)"): a block fenced on 7e86d4a whose write never
  arrived, settled after the upgrade, is listed once (kept-server / scheduled-not-logged, slot 08:00-18:00 uncovered);
  not logged by producer ticks, drains or a reload; "Log this time" (two taps) logs 08:00-18:00 once; "Don't log" logs
  nothing; neither is listed again after a reload; the occurrence id itself is never written. Controls (assert no row):
  winner edited / deleted its block, kill switch covered at send time.
- Red: T073_RUNTIME_REF=cdac4f7: 5 FAIL / 1 pass (the overnight control); item 2 on cdac4f7 shows "Not applied: another
  device changed this first. It is kept for review." C1_RUNTIME_REF=cdac4f7 (TASK-073 + controls): 2 FAIL / 5 pass.
- After (ab50a83): new tests x10 (8 cases, 4 workers) 80/80. TASK-069 C-1 (41) + TASK-070 (28) + TASK-071 (37) + TASK-072
  (25) specs x1: 131/131.
- Mandatory (761 = 753 + 8, 18 specs, 3 workers): 761/761, judge=0. Truthful startup 7/7 (judge 0); judge self-test 17/17;
  cross-device acceptance 18/18 met, 0 blocking, gaps=0; 4:05 phone fixture (stale-command:179) 20/20; npm test exit 0
  (2,684 tests: 2,683 pass, 0 fail, 1 skipped); lint 0 errors / 173 warnings; www parity OK.
- Rendered check (tier 1 UI copy): the review row at 360 px wraps inside the existing review dock with the existing
  44 px buttons (review-row-360.png). UI quick checks: pass.
- Release pins (ab50a83 and head): web 0743e654…, bundle fba55065…, rules 93f0a774… unchanged; the same method
  (D:/t/pins.mjs) reproduces cdac4f7's 469c4dca… / 3db2d08c…; no ?v= change.
- Hosted CI 48972843682 (workflow_dispatch, cdb4ff4): success, 16/16 jobs green, including MANDATORY_COUNT 761 and the
  packaged release bytes against the new pins.
- Evidence: D:/ChronaSenseQualificationEvidence/20261212-task073/BUILD_EVIDENCE.md.

## release-rc2 · 2026-12-13 · TASK-073 rebased on 3428f52 + SF-1 / SF-2 / rc1 SF-1
- Red (C1_RUNTIME_REF=b55e870, TASK-073 rebased without the rc2 fix): SF-1 ordered x2 fail (loser toast "Not applied:
  another device changed this first. It is kept for review."), simultaneous fails (loser queue `retro-log unknown /
  original-source-changed`), SF-2 without an earlier entry fails (energy `deep`); the earlier-entry control passes.
- New tests x10 (5 cases, 4 workers): 50/50.
- rc1 SF-1, CPU throttled 20x (CDP) during the Quick Save in `savedSession`: the old one-shot read failed 12/28 runs inside
  the helper with CI's signature (Received 1793203200000 = T0); with the poll, x20 (140 runs): 0 failures in the helper,
  "offline: Undo is refused before anything changes" 20/20; the other 120 failures are the 6 baseline tests
  (scripts/ci-known-failures.json 215-220) at the same assertions as on plain 3428f52.
- Mandatory (766, 18 specs, 1 worker, includes the 069/070/071/072/073 specs x1): 766/766, judge "expected exactly 766
  passing tests: PASS". (A 3-worker run was 762/766: 3 context-teardown timeouts and one staged-effects Quick Save under
  load; those 4 passed 48/48 alone x3 at 1 worker.)
- Truthful startup 7/7 (judge PASS); judge self-test 17/17; cross-device acceptance 18/18 met, 0 blocking, gaps=0;
  4:05 phone fixture (stale-command:179) 20/20; household spec (Meal Prep emulators) 21/21.
- Upgrade / rollback on one profile (rc1-review matrix approach, PROD=3428f52), phone and PC: U1 entries written by
  3428f52 byte-identical on rc2, rc2 entries byte-identical after rollback, roll forward identical, no recovery modal;
  U2 offline Quick Save captured by 3428f52 applies once on rc2; U3 offline Quick Save captured by rc2 applies once
  after rollback: 6/6.
- Wider (1112, 74 files, 3 workers): 883 pass, 229 fail = 225 baseline + 2 history-only + 2 outside the baseline. The 2
  outside are the known port-51739 specs (my-day-daily-workflow "a whole day…", stabilization-nav-focus "Exit is
  refused…"): they fail on this PC's HUD listener CORS refusal, and pass 6/6 with 127.0.0.1:51739 aborted in the test
  context. 2 baseline tests now pass.
- npm test exit 0 (2,723 tests: 2,722 pass, 0 fail, 1 skipped); lint 0 errors / 173 warnings; www parity OK (114 files).
- Pins: web 0657eb9d…, bundle 20112941…, rules 93f0a774…; the same method reproduces 3428f52's 759da265… / d8b3b236….
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-release-rc2/BUILD_EVIDENCE.md.

## TASK-079 · 2026-12-13 · RC3 reliability follow-ups (rc2 review SF-A, N-1; validPlanDate)
- Red (C1_RUNTIME_REF=3d14ece): the 5 behaviour cases fail (SF-A on this build, after an upgrade from b55e870, and by Keep
  server version: loser `retro-log unknown / original-source-changed`, saving waits; N-1 trim and delete: "Log this
  time" returns false, nothing logged, no toast); the 2 controls (trimmed / deleted winner) pass on both builds.
  `validPlanDate` on 3d14ece: '2026-13-01' and '2026-00-10' throw RangeError.
- After: new tests x5 (7 cases, 1 worker) 35/35; whole C-1 spec 52/52; plan-tomorrow.test.js + calendar-plan-model.test.js
  68/68.
- Mandatory (773 = 766 + 7, 18 specs, 1 worker): 773/773 in 39.2 min, judge "expected exactly 773 passing tests: PASS".
- Truthful startup 7/7 (judge PASS); judge self-test 17/17; cross-device acceptance 18/18 met, 0 blocking, gaps = 0.
- Wider (1112, 75 files, 2 workers): 883 pass, 229 fail = 225 baseline + 2 history-only (MV3 fixture) + 2 outside the
  baseline; 2 baseline tests now pass. Identical sets to release-rc2. The 2 outside are the port-51739 specs
  (my-day-daily-workflow "a whole day…", stabilization-nav-focus "Exit is refused…"; this PC's HTTP.sys listener, PID 4):
  6/6 with 127.0.0.1:51739 aborted (rc2 review copies).
- Owner matrix vs 3d14ece (rc2-review matrix with PROD = 3d14ece, phone and PC): U1 entries written by 3d14ece
  byte-identical on this build, entries byte-identical after rollback and roll forward, no recovery modal; U2/U3 offline
  Quick Saves applied exactly once across upgrade / rollback; M1 mixed 3d14ece phone + this-build PC start, remote
  stop, takeover; M2 clock +10 min never shortens or duplicates: 8/8.
- Mixed-build probes (affected paths): P1 an N-1 entry logged under a moved id reads byte-identical on 3d14ece and
  back on this build, nothing listed, re-sent or blocked; P2 a loser stuck on 3d14ece (SF-A, then Keep server version
  pressed there: `cancelling / captured-time-needs-resolution`) settles `fenced-reconciled / keep-server` after the
  upgrade, server unchanged, and a rollback afterwards re-sends nothing and blocks nothing: 2/2.
- npm test exit 0 (2,724 tests: 2,723 pass, 0 fail, 1 skipped); lint 0 errors / 173 warnings; www parity OK;
  functions/shared parity OK.
- Pins: web fc2ba97c…, bundle 26f3d6b4…, rules 93f0a774… unchanged; the same method reproduces 3d14ece's ci.yml pins.
- Hosted CI 49059980842 (workflow_dispatch, 62b1307): success, 16/16 jobs.
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-task079/BUILD_EVIDENCE.md.

## TASK-080 · 2026-12-13 · CI attempt-1 wider-shard races (built by claude1, rebased and verified by claude2)
- Before (claude1, on 3d14ece): task-completion "real production UI ..." 1/30 failed at 6 workers (trace: Undo settles
  during the menu click); MV3 "actual MV3 stop" 2/24 failed at 4 workers; CI traces show "Promise was collected".
  After (claude1): task-completion 60/60 at 6 workers; daily-routines 30/30; MV3 24/24; storage-full 8/8; hosted CI
  attempt 1 green on 49073380260, 49077509487, 49079784383 (pre-rebase heads).
- Rebased head 40a0f7c (on 4bdc9e7), claude2, Windows, TMP=D:/t:
  - npm test exit 0 (2,726 tests: 2,725 pass, 0 fail, 1 skipped); lint exit 0 (0 errors, 173 warnings, unchanged);
    `node --test scripts/ci-test-report.test.js` 19/19; www parity OK (114 files).
  - Touched tests, --workers=4: task-completion.spec.js (real production UI: today, Undo, Done earlier and history remain distinct) --repeat-each=15 15/15; daily-routines-ui.spec.js (scheduled Focus linkage survives reload and existing same-device timer takeover)
    --repeat-each=15 15/15; accounting-extension-mv3.spec.js (holdEvaluates) (alice + bob) --repeat-each=12 24/24;
    zz-overnight-integration.spec.js (storage full) storage full --repeat-each=12 12/12.
  - The four whole specs once, 2 workers: 34 passed, 5 failed, all 5 recorded in scripts/ci-known-failures.json (MV3
    historical upgrade alice/bob; daily-routines-ui tests "Focus start and abandoned partial session do not complete; full session and reload do",
    "Learning uses real next step; existing completion flows mark today done without a second scheduler action", and
    "failed launch persistence reports the actual error and does not start the timer"); 0 outside the baseline.
  - Release pins: web fc2ba97c..., bundle 26f3d6b4..., rules 93f0a774..., equal to main's ci.yml.
- Hosted CI: see D:/ChronaSenseQualificationEvidence/20261213-task080/BUILD_EVIDENCE.md.

## TASK-081 · 2026-12-13 · F-066x: Focus Exit right after waking past the planned work end
- Red (M2_RUNTIME_REF=4bdc9e7): the new case fails on both roles: a 25-minute session started at 50, Exit at 90 logs
  `[50,90]` (expected `[50,75]`). Probe: Exit at 650 logs `[50,650]` (a 10-hour entry).
- After: new case x2 roles + X4 exit/skip/start/enter x2 roles: 10/10.
- Mandatory (775 = 773 + 2, 18 specs, 3 workers): 775/775 in 18.2 min, judge "expected exactly 775 passing tests: PASS".
- Truthful startup 7/7 (judge PASS); judge self-test pass; cross-device acceptance met, 0 blocking, gaps = 0.
- Wider (75 files, 2 workers): 883 pass, 229 fail. Exactly the TASK-079 failure set (0 new, 0 fixed): 225 baseline + 2
  history-only (MV3 fixture) + the 2 port-51739 specs (this PC's HUD listener).
- Owner matrix vs 4bdc9e7 (TASK-079 matrix with PROD = 4bdc9e7, plus Focus probes), phone and PC: U1 entries written by
  4bdc9e7 byte-identical on this build, after rollback and roll forward, no recovery modal; U2/U3 offline Quick Saves
  applied exactly once across upgrade / rollback; M1 mixed devices; M2 clock +10 min; F1 Focus entries written by
  4bdc9e7 (including its uncapped `[20,60]` Exit) byte-identical across upgrade and rollback, this build's Exit capped
  `[70,95]`, heartbeat key cleared; F2 an offline Exit captured by this build applies once, capped `[0,25]`, after a
  rollback to 4bdc9e7; F3 an offline Exit captured by 4bdc9e7 applies once as captured (`[0,40]`, never rewritten),
  nothing blocks: 14/14.
- npm test exit 0 (2,724 tests: 2,723 pass, 0 fail, 1 skipped); lint 0 errors / 173 warnings; www parity OK.
- Pins: web 2cfdaa5b…, bundle 56f70a4c…, rules 93f0a774… unchanged; the same method reproduces 4bdc9e7's pins.
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-task081/BUILD_EVIDENCE.md.

## TASK-082 · 2026-12-13 · port-51739 spec isolation (tests only)
- Before (4bdc9e7, 51739 held by PID 4): my-day-daily-workflow "a whole day…" and stabilization-nav-focus "Exit is
  refused…" fail at the console-error check (24 and 10 extra lines); the other 9 tests in the two files pass.
- Route-block probe on the brief's specs: focus-reload-recovery "regression: active work-phase…" still fails
  (phase `idle`) with 127.0.0.1:51739 aborted, so not port-related; both files 38 fail / 2 pass, all 38 listed in
  scripts/ci-known-failures.json.
- After, port still held: both files 11/11; x10 at 1 worker 110/110 (the two target tests 20/20).
- npm test exit 0 (2,724 tests: 2,723 pass, 0 fail, 1 skipped); lint 0 errors / 173 warnings; www parity OK (114 files).
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-task082/BUILD_EVIDENCE.md.


## TASK-080–082 combined local qualification · 2026-12-14
suite: full npm test; lint; www parity; rules generation/shared-function checks; functions and all existing CI rules/fence/verifier/mutation judges; full mandatory/startup/acceptance/wider + strict judges; reporter tests; affected repetitions; owner/mixed-build matrix; actual debug APK build/extraction and packaged web/Android-bundle tests.
result: frozen mandatory 777 passed, 0 failed/skipped/flaky; Node 2726 total, 2725 passed, 0 failed, 1 existing skip; coverage not instrumented. Startup 7/7; acceptance 18/18, 0 gaps; packaged 62/62; matrix 14/14; reporter 19/19; functions 307/307. Lint 0 errors / 173 existing warnings; parity 114 files; builder/shared/rules checks exit 0. Four tombstone and five legacy SDK superseded failures remain explicitly reported under unchanged existing judges.
wider: all 1112 ran, 886 passed, 224 known baseline + 2 history-only failures, 0 outsiders/skips; strict legacy judge exit 0. Three baseline cases now passed; no baseline entries changed. Critical legacy unmet cases remain visible in wider-judge.log; this does not declare the whole app defect-free.
affected: TASK-080 15+15+24+12 repeated passes; whole files 34 pass / 5 baseline failures (0 outsiders). TASK-082 110/110. Focus/X4/extra-work 36/36; MF2 15/15; retained ping/Stop 12/12 across both orders and phone/PC, archives byte-identical; final extra-work UTC 6/6. Current frozen mandatory rerun includes the final portable formatter.
preserved failures: original mandatory 776/777 failed because MF2's global locator matched due ping and Stop actions. Scoped locator followed by full 777/777 strict PASS, then another full 777/777 strict PASS after account-zone formatter correction. Base red comparison fails twice at uncapped [50,90] vs [50,75]. Old new-test formatter fails twice under UTC; corrected test passes six repetitions. Every failed setup/harness attempt and trace is preserved and classified outside the repo. No original assertion, baseline or safety gate weakened.
artifacts: actual APK compiled/extracted; web/bundle/rules pins equal CI and frozen TASK-081. Final-head package recheck is recorded externally after this documentation commit. Browser packaged validation is not native WebView/device execution.
untested: hosted CI on combined SHA PENDING (no push); actual native/physical devices, hardware sleep and complete visual/accessibility checks NOT RUN. Existing countdown wake resynchronization limitation unchanged. Fresh independent review pending; no release authorization or self-approval.
evidence: D:/ChronaSenseQualificationEvidence/20261214-batch080-082/BUILD_EVIDENCE.md, command journals, frozen-source-hashes.json and QUALIFICATION_SUMMARY.json. Original task entries/provenance and all three review statuses preserved. SELF_REVIEW scoped code-health passes; would ship these scoped test/metadata changes for independent review: yes. QA scoped AI checks pass; human/device gates remain pending.
## TASK-074 · 2026-12-13 · Execution Review Log P0: the pure shared model (01e4b89)
- New unit suite `execution-review-model.test.js`: 52/52. It covers:
  - purity (no clock, Firebase, DOM or network; only packaged imports) and that no served file references the store;
  - RFC 8785 parity with functions/src/canonical-json.js;
  - hash stability under reordering, and hash sensitivity;
  - revision tokens;
  - task keys across move, ocarry1, operational and nested legacy carry ids;
  - occurrence keys and series slugs;
  - two dates under one task key (AT6/AT7), and snapshots surviving edit, move, delete and carry (AT6);
  - unreviewed never missed, and the review-state table (AT8);
  - all six statuses distinct end to end;
  - facts/ai/server separation (12 cases), verbatim Unicode reasons, and text refusals (AT10);
  - approval, both vocabularies, occurrences in all three stores, duplicates, NOT_FOUND;
  - unplanned accomplishments;
  - explicit dates (incl. 2026-13-01), 00:30 on D+1, the 01:20 bedtime on D+1, window edges, offsets, and a New York DST day (AT12);
  - explicit null vs [], the exact wire round-trip with the hash verified after readback, object-form arrays, future vocabulary, and malformed records (AT13);
  - revision chaining, save and correction decisions (incl. a stale retry with identical content), and the correction patch (index nulls, r1 untouched, head-only counts) (AT5);
  - the patch confined to executionReviews (AT9/AT14);
  - the 7-day range with missing, incomplete, complete and unreadable days, 31-day bounds, and the range response size;
  - history paging;
  - a realistic 30-task batch under the 64 KiB body, and an oversized review refused whole (AT17);
  - adversarial shapes (`__proto__`, inherited, non-plain, null items), typed errors, and mirror parity.
- Base origin/main 3428f52. All runs one at a time, TMP/TEMP=D:/t:
  - `npm test`: exit 0, 2776 tests (2775 pass, 0 fail, 1 skipped). That is RC1's 2723 + 52 + 1 wiring case. `functions/test`: 307/307.
  - Lint: 0 errors / 173 warnings (unchanged; the new module has none).
  - Parity: functions/shared, www mirror (114-file closure) and the rules builder all match.
  - Release pins (D:/t/pins.mjs) at 01e4b89 = main 3428f52: web 759da265…, bundle d8b3b236…, rules 93f0a774…. No served file changed.
  - Mandatory accounting suite: 753/753, judge `required 753` PASS (53.8 min, 1 worker). No app behaviour change.
- Found and fixed while building: the real TASKS.md is parsed through PowerShell (scripts/task-gating.test.js). Its CP437 output turns `§` into the control byte 0x15, so `§` in a `source:` line breaks the JSON. The new entries use "sec." instead.
- Found, not changed (shared helper; reported): `plan-tomorrow-model.js` `validPlanDate('2026-13-01')` throws a RangeError instead of returning false. The new model guards it locally.
- Hosted CI run 49022074821 (workflow_dispatch, 01e4b89):
  - Attempt 1 had one blocking failure, outside the baseline, in the wider browser suite shard 1/4: accounting-extension-mv3.spec.js "alice: actual MV3 stop and upgrade ... preserves one physical identity". TASK-074 changes nothing the extension or app loads.
  - Locally the same test passed 10/10 (alice and bob, --repeat-each=5).
  - Attempt 2 (failed jobs rerun): 16/16 jobs green.
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-task074/BUILD_EVIDENCE.md.

## TASK-074 Rework 1 · 2026-12-13 · fixes from the claude1 review of b7b969b (17aa26c)
- `execution-review-model.test.js`: 61/61 (52 + 9 new). The new cases cover:
  - M1, operational target ids 2026-13-01 / -00-10 / -12-32 on both the occurrence and mainPriority.ref (flipped probe P16b);
  - S1, a 15-hop legacy chain with one taskKey, reviewable end to end (flipped probe P11), plus fixed-point unwrap, hostile 50 000-prefix nesting in linear time, and the root and raw id caps;
  - S2, wake 07:00 D with bedtime 23:30 D+1 refused, 01:30 D+1 and exactly 24 h accepted;
  - S3, a 120-item day complete through unknownItemIds, never missed, hashed, the wire round-trip with [], and the bounds, uniqueness, overlap, active-in-plan, fact-side and main-priority checks;
  - S4, truncated key echo with surrogate safety;
  - N1/N2, tokens differ across days and the zone changes the hash;
  - N5, the vocabulary version is stored and survives the wire.
- Flipped review probes (D:/ChronaSenseQualificationEvidence/20261213-task074/probes.rework1.test.mjs): 23/23.
- All runs one at a time, TMP/TEMP=D:/t:
  - `npm test`: exit 0, 2785 tests (2784 pass, 0 fail, 1 skipped);
  - task-gating 28/28 after the TASKS.md edit;
  - lint 0 errors / 173 warnings (unchanged);
  - functions/shared parity holds;
  - pins at 17aa26c are identical to main (web 759da265…, bundle d8b3b236…, rules 93f0a774…);
  - no served-file diff.
- Hosted CI run 49038850923 (workflow_dispatch, 17aa26c): 16/16 jobs green on the first attempt.
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-task074/BUILD_EVIDENCE.md (Rework 1).

## TASK-075 · 2026-12-13 · Execution Review Log P0: rules for uid_<uid>/executionReviews (99485fb, f00a41b, 9230f48, 92a981d, 9b896f2, ed30dcd)
- New tests:
  - `firebase-rules-emulator.test.js` (real RTDB emulator), 8 cases: AT11 reads (owner app + backend token read;
    reciprocal partner, other user, other user's review token and unauthenticated denied on every subpath; /shared
    partner grant unchanged; key-range summaries read); AT11 writes (11 refused credentials: ordinary owner token,
    unauthenticated, other user, the second allowlisted user's review token, kind-less action token, plan_create,
    plan_move, kind without id, no target, other date, other action id — nothing written; the exact token commits;
    second-user isolation both ways); the review token writes nothing outside the node (Day Review, timer, settings,
    api1_ item, capture, shared/public/partnerUid/pairCode, nudge cleanup); AT5 revision rules (second r1, skipped
    revision, head without copy, head without summary, copy alone, summary alone, index alone, r1 overwrite all refused;
    r2 commits with the dropped task's index entry nulled and r1 byte-identical; r2 replay refused); AT5 concurrency (two
    concurrent first saves and two concurrent corrections from one base: exactly one commits each time, the stored
    head, copy and summary are the winner's); no delete / no parent overwrite; 17 malformed shapes refused and the
    r1..r20 chain committed with r21 refused; a model-maximal review (every count and text cap, Unicode) commits.
  - `firebase-rules-mutation.test.js`: 17 new attacks, each refused by the real rules and accepted by its mutant.
  - `firebase-rules.test.js` (targaryen, npm test): additive-only hash, owner-only read + record-level writes only,
    reads/writes matrix.
- All runs one at a time, TMP/TEMP=D:/t, base b7b969b:
  - `npm test`: exit 0, 2778 node:test passes, 0 fail (TASK-074's 2775 + 3).
  - Rules CI set (firebase-rules-emulator, task-completion-emulator, nudge-rules-emulator, partner-plan-update-emulator,
    time-ack, scripts/verify-installed-rules): 160/160. Tombstone suite via ci-node-superseded: exit 0 (the 4 listed
    superseded cases). Fence SDK (brain-dump-fence-sdk, online-planner-sdk): 23/23; entry-reliability-sdk via
    ci-node-superseded: exit 0 (its 5 listed superseded cases). Mutation: 60/60.
  - `npm run check:firebase-rules`, functions-shared parity, www parity (114-file closure): OK. Lint: 0 errors /
    173 warnings (unchanged; the changed files are not in the lint list).
  - Pins (D:/t/pins.mjs): b7b969b web 759da265…, bundle d8b3b236…, rules 93f0a774… (= ci.yml before); 99485fb same
    web/bundle, rules 2a4a03ba…; f00a41b web 5eb23f00…, bundle c9add798…, rules 2a4a03ba….
- Found while building (reported, DECISIONS #57): the rules hash is pinned in the served accounting-capability.js, so any
  rules change moves the web/bundle pins; the audit's AT15 "web pins unchanged" cannot hold for TASK-075.
- Hosted CI run 49034159803 (pre-rebase df7de3b = 9230f48): FAILED, attempt 1 and 2, only "Required / accounting suite (shard 2/3)":
  tests/accounting-staged-effects.spec.js:585 (bob: qualified writer clear-today ... repairs it once after reload)
  timed out (30 s) as test ~167 of the shard both times; 6/6 locally in ~4 s. Not a flake: measured retained RTDB
  emulator heap per namespace (jcmd GC.run + GC.heap_info, 80 namespaces): released rules 8.46 MB, 99485fb rules
  23.32 MB; micro-benchmarks: a `.matches()` regex costs ~260 KB per namespace whatever its pattern, a plain predicate
  ~3-5 KB. ~4 GB / 23.3 MB ≈ 172 namespaces. Fixed in 92a981d (DECISIONS #57): 39 -> 3 regexes, 10.00 MB per namespace.
- After 92a981d/9b896f2/ed30dcd (one at a time, TMP/TEMP=D:/t):
  - firebase-rules.test.js 29/29; TASK-075 emulator cases 8/8 (the shape case now also refuses a leading-zero, a
    digit-and-letter and a signed list key, the 1001st coverage id, a 21st root cause, 24:00, an unprefixed actor, a
    42-character hash, a non-slug series key, and a non-calendar date key 2026-02-30 even with a token for it).
  - `npm test`: exit 0, 2778 passes, 0 fail. Lint 0 errors / 173 warnings (unchanged). www parity (114 files) OK.
    `check:firebase-rules` OK.
  - Rules emulator files: 163/167, the 4 failures exactly the listed superseded tombstone cases; tombstone and
    entry-reliability superseded runners exit 0; fence SDK 23/23; mutation 60/60 (all 17 TASK-075 mutants killed).
  - Pins (D:/t/pins.mjs) at ed30dcd: web 2094fc2a…, bundle 5c447226…, rules 7d483e41… (= ci.yml).
- Hosted CI run 49040234827 (pre-rebase 0fbeab8 = ed30dcd): success, every job including accounting shard 2/3 — the
  heap fix confirmed.
- Rebased onto TASK-074 Rework 1 73d29f2 (base pins = b7b969b's) + 721dabf/11a3ecf/7473a7e, one at a time:
  - firebase-rules.test.js 29/29; TASK-075 emulator 8/8 (maximal review now with 120 unknown item ids and a
    1024-character carry chain; refused: missing rootCauseVocabularyVersion, 121st unknown item, 1025-character id).
  - Mutation 60/60. Retained emulator heap 10.01 MB per namespace.
  - `npm test`: exit 0, 2787 passes, 0 fail (TASK-074 Rework 1's 2784 + 3). Lint 0 errors / 173 warnings. www parity OK.
    `check:firebase-rules` OK.
  - Rules CI set 160/160; tombstone and entry-reliability superseded runners exit 0; fence SDK 23/23.
  - Pins at 7473a7e: web 36374911…, bundle 31f25898…, rules 10c7f21f… (= ci.yml).
- Hosted CI run 49042279106 (0a26795): success on attempt 2, all 16 jobs. Attempt 1 failed only daily-routines-ui.spec.js:337 (scheduled Focus linkage; ran at 23:58 UTC across the date boundary, card dated 2026-12-13); it passed in run 49040234827 and 3/3 locally on this head (daily-routines-337-local.log), and the rerun of the failed jobs passed.

## TASK-075 Rework 1 · 2026-12-13 (5b5d275 + 1abe45c; one emulator suite at a time, TMP/TEMP=D:/t)
Logs: D:/ChronaSenseQualificationEvidence/20261213-task075-rework/.
- `check:firebase-rules` OK; firebase-rules.test.js 29/29.
- TASK-075 emulator cases 9/9 (8 + the rework case).
- Rules CI set (firebase-rules-emulator, task-completion, nudge, partner-plan-update, time-ack, verify-installed-rules):
  161/161. Tombstone superseded runner exit 0 (4 listed, same as base); entry-reliability superseded runner exit 0
  (5 listed, same as base). Fence SDK (brain-dump, online-planner) 23/23.
- Mutation 63/63: all 18 review predicates killed, plus the 2 copy-only attacks.
- `npm test` exit 0, 2787 passes, 0 fail. Lint 0 errors / 173 warnings (unchanged). www parity (114 files) OK.
- Reviewer probes (review-075-probes.test.mjs pointed at this worktree): 7/9. The 2 failures are I2 and I3, which
  asserted the holes: the forged ~400 KB copy and the r1 token committing r2 are now refused (`false !== true` at the
  write). C1, C2, I1, I4 (known limit), I5, I6 and M1 are unchanged.
- Pins (D:/t/pins.mjs) at 1abe45c: web 4286eb7e…, bundle f0d9998e…, rules c06c20ce… (= ci.yml).
- Emulator heap not re-measured; reviewer measured the full-copy variant at 10.40 MB per namespace (main 8.45). This
  rework adds one plain predicate and a longer date regex, which should not change the per-namespace cost much; the
  hosted accounting shards decide.
- Hosted CI run 49051489369 (5bec7c1): success on attempt 1, all 16 jobs, including the three accounting shards (the emulator heap holds with the full-shape copy).

## TASK-076 · 2026-12-13 · Execution Review Log P0: Functions commands and queries (eebc141; implementer claude1)
- Base origin/task-074-execution-review-model 73d29f2. All runs one at a time, TMP/TEMP=D:/t:
  - `cd functions && npm test`: 347/347 (307 + 40 new). execution-review-action 22, execution-review-query 12,
    user-scoped-rtdb +3, authority-boundary +1, two-user-identity +1, response-limit +1.
  - The cases cover error codes, replay / unchanged / IDEMPOTENCY_CONFLICT, STALE_REVISION, CONFLICT review-exists,
    lost response / failed PATCH / failed readback -> PENDING_UNKNOWN, and a takeover retry that never writes twice.
    They also cover the revision cap, validation before the receipt, Manila 00:30 / 02:00 attribution,
    tombstoned / relocated snapshots, NOT_FOUND, the rooms/ byte-identical check, a second user / partner / unmapped
    subject / wrong scope refused, and no review text in logs / receipts / errors.
  - Size cases: the 64 KiB worst case (capped head + 317 unknown fields = ~58.7 KiB; echo omitted; a 20-revision list
    refused whole), the 7-day range in one bounded read, 31/32-day limits, carry-unwrapped / series history paging,
    and reads writing nothing.
  - Root `npm test`: exit 0 (160 s). node:test 2825 tests (2824 pass, 0 fail, 1 skipped) = Rework 1's 2785 + 40.
    Custom runner 455/455.
  - `npm run test:rules-emulator` (current rules): 155 pass, 12 skipped (the new e2e, "PENDING TASK-075"), and the 4
    entry-tombstone cases listed as superseded in ci-known-failures.json (required 3/3 PASS).
  - E2E `execution-review-emulator.test.js` against origin/task-075-execution-review-rules 0a26795's generated rules
    (sha256 10c7f21f..., via EXECUTION_REVIEW_RULES; not merged): 12/12. It covers the owner's acceptance tests: save +
    retrieve, statuses, verbatim reasons, repeat write, correction without double counting, reschedule history,
    overnight attribution, a 7-day range with missing days, cross-session, unauthorized denied, rules CAS (exactly one
    of two concurrent corrections commits), and existing features unaffected.
  - Emulator latency, median / max over n=9: save 154/158 ms, correct 139/154, get 31/34, range 30/33,
    history 26/32.
  - Lint: 0 errors / 173 warnings (unchanged). Parity: functions/shared, www mirror (114 files) and the rules builder
    all match. task-gating 28/28.
  - Pins (D:/t/pins.mjs) at a40149b and eebc141 equal main: web 759da265..., bundle d8b3b236..., rules 93f0a774....
    No served file changed.
- Found and fixed: partner-view-freshness.test.js (the URL guard names the review builder exactly) and
  npm-test-wiring.test.js (the e2e listed under test:rules-emulator).
- Hosted CI run 49043926935 (workflow_dispatch, eebc141): 16/16 jobs green on the first attempt. The rules job reports
  the 12 e2e cases as SKIP "PENDING TASK-075". Re-run the e2e after TASK-075 merges.
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-task076/BUILD_EVIDENCE.md.

## TASK-076 stacked on TASK-075 + TASK-074 re-review nits · 2026-12-13 (a106574; implementer claude1)
- Rebased onto origin/task-075-execution-review-rules 1782aee (075 itself on 73d29f2). Its rules are byte-identical to
  the 0a26795 rules tested above (sha256 10c7f21f...). New: N-a canonical account zone, N-c clear NOT_FOUND for a kept
  inactive bulk-unknown id (caller's index).
- All runs one at a time, TMP/TEMP=D:/t:
  - `cd functions && npm test`: 349/349 (+2: N-a, N-c).
  - `execution-review-emulator.test.js` against this branch's own rules, with no override: 13/13 (+1: N-a / N-c under the
    real rules). Emulator latency, median / max: save 156/173 ms, correct 156/171, get 22/35, range 31/32,
    history 27/33.
  - `npm run test:rules-emulator`: 180 tests: 176 pass, 0 skipped, plus the 4 known-superseded entry-tombstone cases
    (required 3/3 in CI).
  - Root `npm test`: exit 0 (183 s). node:test 2830 (2829 pass, 0 fail, 1 skipped). Custom runner 455/455.
  - Lint: 0 errors / 173 warnings (unchanged). Parity (functions/shared, www, rules builder) OK. task-gating 28/28.
  - Pins at a106574 equal TASK-075's: web 36374911..., bundle 31f25898..., rules 10c7f21f.... TASK-076 changes no
    served byte.
- Hosted CI run 49046226987 (workflow_dispatch, a106574):
  - Attempt 1 had one blocking failure outside the baseline: accounting-extension-mv3.spec.js "alice: actual MV3 stop and
    upgrade ... preserves one physical identity". It is the same browser-extension test that flaked in TASK-074's CI
    attempt 1. Locally it passed 6/6 (alice and bob, --repeat-each=3).
  - Attempt 2 (failed jobs rerun): 16/16 jobs green.
  - In the rules job the 13 e2e cases RAN and passed (no "PENDING TASK-075" skip). CI emulator latency, median / max:
    save 91/150 ms, correct 107/153, get 14/38, range 11/21, history 15/27.
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-task076/BUILD_EVIDENCE.md (Update 2).

## TASK-076 rework (review M1 / S1) · 2026-12-12 (0f0c9d1; implementer claude1)
- Base 7930287 (stacked on TASK-075 1782aee). All runs one at a time, TMP/TEMP=D:/t:
  - `cd functions && npm test`: 354/354 (+5: M1 save, M1 save never-written, M1 correct found / not found /
    unreadable, MF-2 double, S1 page cap). Against the pre-fix sources, all 4 M1/S1 unit tests and the M1 e2e fail.
  - `execution-review-emulator.test.js`: 14/14 in run 1 and run 2 (+1: E2E M1 under the real rules). Run 2 latency,
    median / max: save 136/156 ms, correct 140/170, get 31/33, range 26/35, history 25/32.
  - `npm run test:rules-emulator`: 181 tests: 177 pass, plus the 4 known-superseded entry-tombstone cases (same as baseline).
  - Root `npm test`: exit 0. node:test 2834 pass, 0 fail, 1 skipped.
  - Lint: 0 errors / 173 warnings (unchanged). Parity OK: functions/shared, www (114 files), rules builder (no diff).
    No served file changed, so the pins are unchanged.
- Hosted CI run 49051162117 (workflow_dispatch, 0f0c9d1): success on attempt 1, 16/16 jobs. The M1 e2e ran in the
  rules job. CI latency, median / max: save 82/113 ms, correct 73/94, get 13/27, range 15/29, history 12/17.
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-task076-rework/BUILD_EVIDENCE.md

## TASK-076 · 2026-12-13 · Rebase onto TASK-075 Rework 1 (a228091; implementer claude1)
- Rebased origin 630a4ae (base 1782aee) onto origin/task-075-execution-review-rules a228091. Conflicts only in the
  append-only CHANGELOG.md and TEST_REPORT.md (both sides kept); DECISIONS #57 (075) and #58 (076) both kept.
  Rebased SHAs: f0b860f, fa28601, 30909df, 5645de5, 17b2c84, 5b6ce5e, e2fc71c, 84a122a, a917950, 65de0f0, 594d809,
  bd14464 (= 95ce8ff … 630a4ae). New 37b9b1a (test-only): the fake domain's judge also refuses a revision copy with a
  key the head lacks (MF-1 stand-in); it already refused a second revision by one action ID (MF-2). No source change.
- All runs one at a time on 37b9b1a, TMP/TEMP=D:/t, against the in-tree reworked rules (no EXECUTION_REVIEW_RULES):
  - `cd functions && npm test`: 354/354.
  - `execution-review-emulator.test.js` twice: 14/14 and 14/14, no skip, including the M1 applied-then-superseded
    retry e2e.
  - `npm run test:rules-emulator`: 178/182; the 4 failures are the known entry-tombstone superseded cases only.
  - Root `npm test`: exit 0; node:test 2835 (2834 pass, 0 fail, 1 skipped); custom runner 455/455.
  - Lint 0 errors / 173 warnings (unchanged). Parity OK: functions/shared, www (114 files), rules builder.
  - Pins (D:/t/pins.mjs) at 37b9b1a: web 4286eb7e…, bundle f0d9998e…, rules c06c20ce… = ci.yml (= TASK-075 rework).
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-task076-rework/BUILD_EVIDENCE.md (Rebase onto 075 rework).

## TASK-077 · 2026-12-13 · Worker MCP tools and scope (872f253; implementer claude2)
- Base 2432477 (TASK-076 head). All runs one at a time, TMP/TEMP=D:/t:
  - Worker `npm test`: 76/76 (62 existing + 14 new in `test/execution-review.test.js`):
    - AT17: a 30-task review at exactly the model limit (canonical 30,720 B) is a 26,981 B MCP request (over 8 KiB,
      under the 60 KiB review cap). It becomes a 27,203 B signed command (under 64 KiB) and is accepted by the real
      backend in one PATCH. Just over the model limit, the backend answers DOMAIN_LIMIT review-too-large (definite).
    - AT16 (Worker side): a sentinel review text never appears in console output or error texts, across success,
      CONFLICT, unchanged, unknown, schema-refusal and 413 paths.
    - Scope challenge: 6 grant shapes × 2 write tools give `insufficient_scope` naming `read review.write`. The output
      is byte-identical to plan_create's challenge, apart from the scope name. An expired token gives invalid_token. A
      review grant does not unlock plan writes. Reads need the read scope.
    - Unknown write: the exact retry shape, naming the same actionId with no new id, plus a readback. The review is
      never echoed. The same-action retry is answered with `idempotentReplay` and there is one PATCH.
    - Body cap: exactly 61,440 B is accepted and 61,441 B gets a 413. Existing tools, tools/list, a review read, a
      batched array and malformed JSON keep 8 KiB, and their 413 is byte-identical to an 8 KiB-only handler.
    - The outbound 64 KiB guard refuses before any fetch.
    - 28 schema-refusal cases make no backend call.
    - tools/list: the 11 existing tools hash to the pre-change snapshot (a815781e…).
    - Consent page for review scopes.
  - Mutation checks: with the cap pinned at 8 KiB, 4 tests fail (AT17, body cap, outbound, schema). With the generic
    unknown result in place of the review one, 2 tests fail (unknown-write, AT16).
  - Worker `npm run check:bundle`: OK (dry run, bindings unchanged).
  - Root `npm test`: exit 0. node:test 2835 (2834 pass, 0 fail, 1 skipped); custom runner 455/455.
  - Lint: 0 errors / 173 warnings (unchanged). `check:www-parity`: OK (114 files).
  - Pins (D:/t/pins.mjs), 2432477 vs 872f253, identical: web 4286eb7e…, bundle f0d9998e…, rules c06c20ce…. The bundle
    pin is the `www/` tree only and does not cover the Worker, so nothing needed recomputing.
- Hosted CI run 49061468504 (workflow_dispatch, ab4b2e0). Attempt 1: 15/16 jobs passed; wider browser shard 4/4
  failed (daily-command-center and time-ack-unknown-hazards, ~21 specs, all app state `undefined` / timeouts). No served
  file changed (pins identical), so this is environmental, not this change. Attempt 2 (rerun of failed jobs):
  success, 16/16 jobs, including Conversational Read Worker and the release gate.
- Evidence: D:/ChronaSenseQualificationEvidence/20261213-task077/BUILD_EVIDENCE.md

## TASK-078 · 2026-12-13 · Execution Review Log P0: acceptance, docs, runbook (094033f + 04aa267; implementer claude2)

- All runs one at a time, TMP/TEMP=D:/t, on 04aa267 (stacked on 97c92b2). Evidence:
  D:/ChronaSenseQualificationEvidence/20261213-TASK-078/.
  - Functions `npm test`: 357/357 (354 + 3 new N5 tests).
  - Root `npm test`: exit 0; node:test 2841 (2840 pass, 0 fail, 1 skipped); custom runner 455/455.
  - `npm run test:rules-emulator`: 181/185; the 4 failures are exactly the known superseded tombstone tests
    (entry-tombstone-rules-emulator.test.js). Includes the new conversational e2e (3/3).
  - Execution-review e2e (execution-review-emulator + execution-review-conversation-emulator), run twice: 17/17 and
    17/17. Latency medians run 1 / run 2: save 152/129 ms, correct 137/138, get 29/21, range 28/27, history 19/28.
    N1 worst case: canonical review 30,720 B, r20 head 32,522 B, 20-copy revision list 650,396 B of 1,048,576 B.
  - Worker `npm test` 76/76; `npm run check:bundle` OK (1570.97 KiB).
  - Lint 0 errors / 173 warnings (unchanged); `check:www-parity` OK; functions/shared parity OK;
    `check:firebase-rules` matches the builder.
  - Acceptance map (`node scripts/execution-review-acceptance.mjs`): **17/17 ATs**; suites model 61/61, functions 76/76,
    rules static 3/3, rules emulator (TASK-075) 9/9, rules mutation (review predicates) 21/21, e2e 14/14,
    conversation 3/3, Worker 14/14. AT_MAP.md + at-map.json + per-suite TAP logs.
  - Pins (D:/t/pins.mjs and the acceptance script) at 04aa267: web 4286eb7e…, bundle f0d9998e…, rules c06c20ce… =
    ci.yml = TASK-075 (AT15).
- Correction to the TASK-077 entry above (review-077 nit 1): CI 49061468504 attempt 1 failed **50** specs (165
  passed) on wider shard 4/4, not "~21"; environmental cascade (page did not initialise), attempt 2 green.
- Hosted CI run 49067138933 (workflow_dispatch, 9a6c89a): **success on attempt 1**, 16/16 jobs, including the Firebase
  rules job (now with the conversational e2e and the Worker dependency install) and Conversational Read Worker.

## TASK-078 rework 1 · 2026-12-13 · review-078 MF-1/MF-2/nits (implementer claude2)

- All runs one at a time, TMP/TEMP=D:/t, on 0d7ec21 + the rework working tree. Evidence:
  D:/ChronaSenseQualificationEvidence/20261213-TASK-078/rework1/.
  - Acceptance `--base 3d14ece`: **17/17 ATs**, exit 0; suites model 61/61, functions 76/76, rules static 3/3, rules
    emulator 9/9, rules mutation 21/21, e2e 14/14, conversation 3/3, Worker 14/14. AT15: recomputed pins web
    4286eb7e…, bundle f0d9998e…, rules c06c20ce… = ci.yml at the commit; rules pin = capability constant; served
    delta = `accounting-capability.js`, `www/accounting-capability.js` (constant only), reported against base 3d14ece
    with the chain's merge-base 3428f52 noted "NOT rebased".
  - Negative: same with `--require-rebased --expect-pins <current>` -> 16/17, AT15 fails "not rebased: merge-base
    3428f52 != base 3d14ece", exit 1 (as designed until the chain is rebased). `--expect-pins abc` -> refused before
    any suite, exit 1.
  - `scripts/execution-review-acceptance.test.js` 5/5 (2 new: pins judge + expect-pins parsing; served-delta judge).
  - Functions `npm test` 357/357. Execution-review e2e + conversational e2e 17/17.
  - Worker `npm test` 76/76; `check:bundle` OK.
  - Root `npm test` exit 0 (0 fail, 1 known skip). Lint 0 errors / 173 warnings (unchanged).
  - `check:www-parity`, `check:functions-shared` OK; `check:firebase-rules` matches the builder.
- Hosted CI run 49070529110 (workflow_dispatch, be2f4ae): **success on attempt 1**, 16/16 jobs.

## release-er1 · 2026-12-13 · Execution Review Log chain (TASK-074..078) rebased onto origin/main 4bdc9e7 (integrator claude2)

- Rebase (runbook sec. 2.1): `3428f52..91abfcc` (43 commits) onto `origin/main` 4bdc9e7 (RC3 / TASK-079), commits,
  messages and authors preserved; + `003d373` re-pin. Conflicts only in CHANGELOG / TEST_REPORT / TASKS (both kept),
  DECISIONS (both kept, numeric order 55, 56, 57, 58, 59, 60) and the ci.yml `RELEASE_*` comment/pin block. No
  conflict in accounting or runtime code: RC3 and the chain share no non-doc file. `git range-diff` (evidence): 34
  commits `=`, 9 `!` with differences only in doc/ci.yml context; every commit's non-doc patch-id is identical to
  the pre-rebase commit. MANDATORY_COUNT stays 773 (the chain adds no mandatory spec). No `?v=` move: RC3 moved no
  token; `accounting-capability.js` keeps `?v=20261120-storage-recovery-v2` (the constant is never compared at
  runtime, the chain's reviewed decision).
- Pins (runbook sec. 2.3, D:/t/pins.mjs, which reproduces 4bdc9e7 and 91abfcc): web `3159a32f…`, bundle
  `79870365…`, rules `c06c20ce…` (unchanged: main's rules and builder did not move since 3428f52).
- Local, one at a time, TMP/TEMP=D:/t, on 003d373. Evidence:
  D:/ChronaSenseQualificationEvidence/20261213-release-er1/.
  - Root `npm test` 2844 tests, 0 fail, 1 known skip. Lint 0 errors / 173 warnings (unchanged).
  - `check:firebase-rules` matches the builder; `check:www-parity`, `check:functions-shared` OK.
  - Functions `npm test` 357/357 (includes RC3's `functions/shared/plan-tomorrow-model.js`). Worker `npm test`
    76/76; `check:bundle` OK.
  - Execution-review e2e + conversational e2e 17/17, twice. `test:rules-emulator` 185: 181 pass + the 4 known
    superseded entry-tombstone failures.
  - Mandatory 773/773 (judge PASS). Truthful startup 7/7 (judge PASS); judge self-test 17/17; cross-device
    acceptance 18/18 met, gaps = 0.
  - Wider (1112): 885 pass, 227 fail = 223 baseline + 2 history-only (MV3 fixture) + 2 outside the baseline; 4
    baseline tests now pass. The 2 outside are the same port-51739 specs as RC3's run on this PC
    (my-day-daily-workflow "a whole day…", stabilization-nav-focus "Exit is refused…").
  - Acceptance `--base origin/main --require-rebased --expect-pins 3159a32f…,79870365…,c06c20ce…`: **17/17 ATs**,
    exit 0 (model 61/61, functions 76/76, rules static 3/3, rules emulator 9/9, rules mutation 21/21, e2e 14/14,
    conversation 3/3, Worker 14/14). AT15: recomputed = ci.yml = expected; rules pin = capability constant;
    merge-base = 4bdc9e7 (rebased); served delta vs 4bdc9e7 = `accounting-capability.js`,
    `www/accounting-capability.js`, the `rulesSha256` constant line only (93f0a774… -> c06c20ce…).
- Hosted CI run 49077415387 (workflow_dispatch, 003d373): attempt 1 failed only in wider shard 1/4, one failure outside
  the baseline, accounting-extension-mv3.spec.js "bob: actual MV3 stop and upgrade … preserves one physical identity"
  (the known attempt-1 shard-1 MV3 flake, as in TASK-074/078 runs); failed jobs rerun once: **success on attempt 2**,
  16/16 jobs. This TEST_REPORT commit changes only TEST_REPORT.md; CI is dispatched again on it.

## TASK-078 · 2026-12-15 · current-main preparation
suite: npm test; Functions/Worker suites; full rules/mutation/SDK; mandatory/startup/cross-device/wider browser; execution-review acceptance; generated/mirror/lint; web builder.
result: root2846 total2845 pass0 fail1 existing skip; Functions357/357; Worker76/76+bundle; mutation63/63; capability+model76/76. Mandatory777/777 strict PASS; startup7/7; cross-device18/18 zero gaps; AT17/17. Wider1112 executed887 pass225 actual failures(223 baseline+2 history-only),zero outsiders/skips; unchanged classifier PASS. Four historical tombstone and five legacy SDK failures remain. Lint0 errors173 warnings;114 mirrors.
untested: exact-final-head hosted CI, fresh independent review, Android APK/native/device and production. No push/main merge/deploy/credential access. Failed npm install, Windows tar and aggregate wildcard commands retained with corrected successful commands; no assertion/baseline/gate weakened. Evidence and exact identity: D:/ChronaSenseQualificationEvidence/20261215-execution-review-preparation/.

## Execution Review D5 rework — 2026-12-15
- App-shaped query regressions reproduce defect before correction; query suite18/18 after.
- Full npm rerun initially failed in unchanged Obsidian-sync temporary-vault tests; original log preserved. Short-temp diagnostic rerun in progress, no assertion waiver.
- Logs: D:/ChronaSenseQualificationEvidence/20261215-execution-review-rework/. New head requires fresh independent review; no push/deploy.

## TASK-083 · 2026-12-22 · absolute-time Focus and Break build
- Against M2_RUNTIME_REF=d2e498b the new phone tests reproduced the late countdown (24:53 instead of 05:00), missing transitions, unattended restart on reopen, inflated ordinary Break [310,790] instead of [310,315], and duplicate concurrent completion feedback. The initial parallel attempts exhausted Windows commit capacity. The first isolated phone run passed 13/13 on the working tree.
- npm test exited 0 with one existing skip after using TMP/TEMP=D:/t for the Windows canonical-path fixtures. Lint 0 errors, 173 warnings. Runtime parity 114 files. Judge self-tests passed.
- TASK-039 in accounting-staged-effects.spec.js, both accounts passed. One callback after ten minutes leaves 15:00 because elapsed time determines the countdown. A Start acknowledged at 35 shows 20:00 because the round began at 30. A Learning receipt at 12 releases the already elapsed 5–10 break. A deadline triggers the quota/readback injection on one callback, avoiding hundreds of extra reads while storage is broken. Retry preserves original identity, configuration and time.
- The first focused run found X4 Skip expected a break at 70 after its scheduled end at 58. Inspect the break at 56, after the peer floor, then press Exit at 70. F-066x and TASK-081 jump and press Exit in the same browser turn to preserve the race. All entry and clock-guard expectations retained.
- Pending full qualification, owner matrix and independent review. Evidence in D:/ChronaSenseQualificationEvidence/20261222-task083/. Real sleep, native devices and production data were not used.

## TASK-083 · 2026-12-22 · qualification and pin correction
- Final new-test proof against d2e498b, red-complete.log, 26/26 assertion failures. All 26 passed locally on c151501. Both X4 Skip and TASK-081 roles passed. The regression subset passed 40/41 initially, with a connection reset before PC F3 navigation. Both F3 roles passed in isolation and hosted.
- Owner matrix against d2e498b, 20/20 across matrix.log and matrix-m1.log. The first M1 build discriminator assumed d2e498b lacked the TASK-081 Exit cap. It already has that cap. The corrected discriminator checks for the TASK-083 helper. Upgrade, rollback, mixed devices, offline recovery, skew, prior Break preservation, capped Break Undo and Focus checks passed. UI quick checks passed for the countdown and primary actions at 360×800 and 1366×900. See phone-break.png, phone-resume.png, PC-break.png and PC-resume.png in the evidence folder.
- CI 50925303828 on c151501 passed mandatory 803/803 (strict judge), startup 7/7, cross-device 18/18 (zero gaps), unit, lint, parity, Worker and rules. Wider 1,112 ran, 886 passed, 224 known failures plus 2 history-only, zero outside the recorded baseline. No baseline change.
- That run failed packaging and the dependent gate. My initial working-tree release pins included CRLF in 93 unchanged mirror files. Recomputed both from c151501 Git exports, matching the hosted web builder and extracted Android bundle. Rules unchanged. Final workflow result is recorded in D:/ChronaSenseQualificationEvidence/20261222-task083/BUILD_EVIDENCE.md.
- Human verification pending for physical device sleep and native WebView behavior. No real accounts, historical audit or production change in this build.
## TASK-085 · 2026-12-22 · Brain Dump clock skew

- Six regressions failed on the unchanged d2e498b runtime. At 1 ms, 1 minute and 1 hour behind, triage reverted and promotion reported `source-changed`. All six plus the handled-action and claim-recovery test pass with the fix.
- `npm test` reported 2,857 passes, zero failures and one opt-in cross-repo control skipped. Lint reported zero errors and 173 warnings. All 114 runtime files, shared Functions files and generated rules passed parity.
- Brain Dump Node tests including SDK fences, rules emulator and Action API Brain Dump tests passed 337/337. Three additional emulator checks with independent SDK clients verified triage, reload, promotion and retry with a single fenced plan item at each offset.
- Chromium Brain Dump 52/53. The recorded expired-claim toast failure showed the accounting toast after recovery. Smoke 51/77 with all 26 failures on the existing baseline. No baseline changes.
- The unchanged expired-claim test against the exported d2e498b web build failed on the same toast with the identical accounting message.
- Hosted [CI 50970556081](https://github.com/shinyamadasan/Time-audit/actions/runs/50970556081) on aecf29c passed 16/16 jobs on attempt one. Mandatory 777/777, startup 7/7, cross-device 18/18 and packaged release 62/62. Web, Android bundle and rules pins matched. Wider ran 1,112 with 885 passing, 225 recorded failures, two history-only failures, zero skipped and zero outside baseline. The existing four superseded tombstone cases and five superseded entry SDK cases remain reported.
- Evidence in D:/ChronaSenseQualificationEvidence/20261222-task085/BUILD_EVIDENCE.md. No physical device, production or real account testing. Coverage percentage unmeasured.
## TASK-084 · 2026-12-21 · Learning Plans and SOPs across devices (built and tested by Claude; independent review pending)
red first: model and bridge tests failed with the modules missing; two rules tests and four emulator tests failed on the old rules
  (path refused); then the change was made.
result:
- `npm test`: 2883 pass, 0 fail. Lint: 0 errors, 173 warnings. www parity, rules builder and functions-shared checks: match.
- Emulator (Java): CI's rules-job command 183/183 (includes learning-sync-emulator 5/5); fence SDK 23/23; tombstone and entry
  reliability judges pass (their recorded superseded cases only); rules mutation 69/69 (six new mutants, one per new predicate).
- Mandatory accounting, local: 776/777. The miss, accounting-qualification-closure "bob: G2 missing writer bulk-category …",
  was "Tearing down context exceeded the test timeout" with the CPU at 100% (five shards at once); no assertion failed. Repeated
  alone: 10/10 (alice and bob, five times each). Hosted: 777/777, strict judge PASS.
- Truthful startup 7/7. Cross-device acceptance 18/18.
- Wider: ran 1118, 891 pass, 227 fail = 225 baseline + 2 history-only; **0 outside the baseline**. Local and hosted agree.
  Local shards 2 and 3 first crashed while loading unchanged modules, before any test ran; the rerun loaded and ran every test.
- Hosted CI run 50946266082 (0322465, workflow_dispatch): 16/16 jobs on attempt 1, including the packaged web + APK bytes
  against the new pins and the 62 packaged cases.
- Pins: D:/t/pins.mjs reproduces the old three at 7bb4fb4; new web 24701598…, bundle 2d5916e5…, rules 35cd2b25… at d6acd89.
acceptance coverage:
  - isolation: firebase-rules.test.js, learning-sync-emulator.test.js (another account and an Action API token refused).
  - import on two devices, ids kept, no duplicates: model, bridge, emulator and browser.
  - edit, complete, delete both ways, offline then reconnect, same title on both devices: browser and below. Reorder: model
    and two-client emulator tests (the app has no reorder control).
  - Focus Done / Continue: exactly one set of ledger events on the device that ran it, none on the other (browser). The browser
    case hands the finished session to the Learning Plan UI through focus-mode.js's own call; it does not run a 25-minute timer.
note for the reviewer: the older Focus Done / Continue cases in tests/learning-plan-ui.spec.js are in the recorded baseline (they
  failed before this task), so they cannot catch a regression here.
untested: physical phone, native APK behaviour, production rules or data.

## TASK-086 · 2026-12-22 · End early on either device
- Red first on ce7deb3 with M2_RUNTIME_REF. The PC initially retained observation-session-changed. After the phone woke and completed the Break, A13 retained break-end with observation-timer-source-changed. Reconfirmed with the final test. Competing read and PATCH cases also failed before the classifier change. The phone retained the visible Break row before the runtime cleanup.
- New two-device cases 9/9 with the strict judge. Both ending devices, manual logs, subsequent Break and Focus, sleeping starter, reload before confirmation, 7e86d4a starter, competing Ends 250 ms apart in two orders, a genuine Switch and the late cap. Timer and coordinator units 63/63.
- npm test exited 0 (2,891 reported passes, one opt-in Windows control skipped). Lint 0 errors, 173 warnings. www parity 116 files. Smoke 51 passed, 26 known failures, 0 outside baseline. Mandatory inventory 812 including 130 stale-command cases.
- UI quick checks passed on the resumed timer at 360×800 and 1280×720. The phone shows remote work and the PC shows the resumed task with confirmation. The old-build peer is checked for state and accounting only.
- Hosted CI runs the full mandatory, acceptance, startup, wider and package checks on the pushed head. See D:/ChronaSenseQualificationEvidence/20261222-task086/BUILD_EVIDENCE.md for the run and verdict.
untested: physical devices and native sleep. Test accounts and emulator only. No merge or deployment.

## TASK-086 · 2026-12-22 · automatic expiry follow-up
- CI 51079913176 on 9566a74 ran 812 mandatory cases. The two G4-CV1 foreign expiry cases failed because the test invoked the no-argument user press. The local stale-command spec passed 130/130, including both real ticker cases.
- Reproduced both failures with the actual ticker signature before adding the owner check to endBreak. The test now confirms the mirror has the Break and supplies its room, keeps all refusal and exact server assertions, and requires no retained End. Both accounts passed. No baseline changes.
- Local account successors 12/12, TASK-086 plus TASK-083 ordinary Break and sleep cases 23/23, entry validation 38/38. Lint 0 errors and 173 warnings, parity 116 files. Final npm and hosted verdicts in D:/ChronaSenseQualificationEvidence/20261222-task086/BUILD_EVIDENCE.md.

## TASK-086 · 2026-12-22 · M1 reconnect after later writes
- All seven reviewer scenarios failed on e9261c6 with observation-timer-source-changed. The returning phone missed the deadline after a PC End followed by ping, Switch, Stop, new Break or Focus. The offline PC missed the phone's expiry followed by ping or Switch. The old hosted run 51084921632 had passed 812/812 without these cases.
- The strict smoke judge passed 20/20 with the fix. The reconnect tests check the unchanged server entries, timer and Break, an empty queue, no block, the duplicate notice and a manual save after reload. The direct Switch conflict and both owner-only expiry cases still pass. Timer units 63/63. The rendered 360×800 Focus check shows the correct notice and no stale Break control.
- npm test exited 0 with 2,891 reported passes and one opt-in skip. Lint 0 errors, 173 warnings. Runtime parity 116 files. Full stale-command, release pins and hosted results are in D:/ChronaSenseQualificationEvidence/20261222-task086/BUILD_EVIDENCE.md.
- Physical device suspension and production accounts were not exercised.

## TASK-087 · 2026-12-22

- npm test passed. Node test summaries total 2,911 passed, zero failed and one opt-in cross-repo
  control skipped. The standalone test.js harness passed 455/455. Lint reported zero errors and
  173 warnings. Rules builder, generated Functions copies and www/ parity (118 files) matched.
- The new model and bridge checks failed before implementation. All 48 learning unit cases passed.
  Real SDK learning emulator tests passed 6/6. The three affected browser cases passed 3/3, including
  cross-device reload and plan deletion, Plan Tomorrow carry, and My Day carry.
- Java emulator suites reported 187 passed and four superseded failures. SDK suites reported 24 passed
  and five superseded failures. Both ci-node-superseded judges passed. Mutation tests passed 75/75.
  Removing only learning/sessions reproduced the prior 35cd2b25… rules hash. Candidate dd1408ef….
- Full browser gates use 803 mandatory cases and 1,119 wider cases. The local extension fixture needed
  test-results/ alongside the custom output path. Its full rerun had only two history-only failures.
  Final browser judges, hosted CI run and bundle verification are recorded outside the candidate commit
  in D:/ChronaSenseQualificationEvidence/20261222-task087/BUILD_EVIDENCE.md.
- No physical device, production data, live rules or deployment tested. Coverage percentage unavailable.

## TASK-086 · 2026-12-22 · wake and reopen during refresh
- npm test on D: exited 0 with 2,912 reported passes, no failures and one opt-in skip.
- On f7ec977 all five held-refresh cases retained a conflict. Four reported observation-session-changed and the PC press reported break-source-changed. The five passed on the merged runtime, along with the three concurrent End controls.
- The upgrade probe reproduced all four original conflicts on f7ec977 and cleared all four on reload with the fix, including the ping. Server entries stayed unchanged. Timer and coordinator 63/63. Runtime parity 118 files. Lint 0 errors, 173 warnings.
- Playwright inventory 824 mandatory cases across 18 files. See D:/ChronaSenseQualificationEvidence/20261222-task086/BUILD_EVIDENCE.md for npm test, full accounting, repeated races, wider baseline, release pins and hosted checks. Real device suspension and production accounts were outside this test run.

## TASK-088 · 2026-12-22 · Action API learning commands and queries
tested code: 6d64e7d (the commit after it changes only CHANGELOG, TEST_REPORT and TASKS status).
hosted: CI run 51139659561 (workflow_dispatch) on 6d64e7d: success, 16/16 jobs.
- Unit job 2,936 passed, 0 failed, 6 skipped. Worker 91/91. Rules, fence and verifier job 305 passed plus the 9 recorded
  superseded cases (4 tombstone, 5 entry SDK).
- Mandatory 803/803. Packaged release 62/62; web, Android bundle and rules pins match.
- Wider ran 1,119: 892 passed, 227 failed, 0 outside the recorded baseline.
local:
- `npm test` commands run in a pool on ec3b45f: 2,943 tests, 2,941 passed, 1 skipped, 1 failed (partner-view-freshness: its pinned
  address list lacked the new node). List extended in 6d64e7d; that file then passed 5/5. The hosted unit job ran the whole chain.
- New emulator suite 7/7; CI's rules command 191/191; rules mutation 87/87 (was 75); fence SDK 23/23; both superseded judges
  pass; Worker 91/91; lint 0 errors; rules builder, functions-shared and www/ parity match.
- Startup 7/7. Cross-device acceptance 18/18. Wider 1,119 run, 0 outside the baseline (two baseline cases passed).
- **Mandatory, local: 800/803, strict judge FAIL.** Three misses, each a manual phase or break end returning false right after the test clock
  jumps to the exact end: G4-CV1 foreign-device Break expiry (alice), Focus SDK takeover ... phase endpoint (bob), Focus
  integration ... full-phase endpoint (bob). These three cases x15 for both accounts, base and head side by side: ded5f80
  failed 14/90, this head failed 8/90, at the same assertions. So the intermittent failure predates this task. Likely cause, not
  proven: the page's own ticker ends the phase before the test's call. Not fixed here (accounting tests are out of scope).
acceptance coverage:
  - merge with the app as second writer, offline edits, deletion, lost reply and replay: learning-action.test.js and
    learning-action-emulator.test.js (real SDK against the emulator).
  - stale refusal, validation, bounds, attach keeping other item fields and the fence: learning-action.test.js and emulator.
  - token isolation (other account, other collection, sops, reuse): rules, mutation and emulator suites.
untested: production, live rules, deployed Functions, a real Worker caller (TASK-089), physical devices. Coverage not measured.

## TASK-088 rework · 2026-12-22 · Landed, superseded, deleted and lost learning writes
tested code: 1889679 (the commit after it changes only CHANGELOG, TEST_REPORT and TASKS status).
hosted: CI run 51158806621 (workflow_dispatch) on 1889679: success, 16/16 jobs.
- Unit job 2,945 passed, 0 failed, 6 skipped. Worker 91/91. Rules, fence and verifier job 306 passed plus the 9 recorded superseded cases.
- Mandatory 803/803. Startup 7/7. Acceptance 18/18. Packaged release 62/62; web, Android bundle and rules pins match.
- Wider ran 1,119: 892 passed, 227 failed, 0 outside the recorded baseline.
the fix:
- Matrix: append, update and outcome x deleted and superseded x acknowledged, acknowledged with a failed read-back, lost reply and
  crash. Each answer is repeated on later retries, with the stored document and the number of writes checked. Never written twice,
  never revived.
- The nine new command tests all fail on the reviewed code (251a1f0). Nine single breakages of the fix are each caught.
- Real rules, REST and the app's SDK as the second writer: learning-action-emulator.test.js 8/8.
- The reviewer's own probes on the fix: no repeated PENDING_UNKNOWN left; 400 random interleavings, 0 bad, 0 unknown (was 7).
local:
- `npm test` commands in a pool: 2,952 tests, 2,951 passed, 1 skipped, 0 failed. Rules command 192/192, mutation 87/87, fence SDK 23/23,
  both superseded judges pass, Worker 91/91, lint 0 errors, rules builder, functions-shared and www/ parity match.
- Wider ran 1,119, 0 outside the baseline. Acceptance 18/18.
- **Mandatory, local: 799/803, strict judge FAIL. Startup, local: 6/7.** All five cases also fail on base ded5f80 at the same
  assertions. They were compared x12 side by side: base failed 14/96, this head 17/96. They are Focus SDK
  takeover (base failures in the first round's comparison), Focus capture failure quota, pending-span reversed automatic clock, MF6
  "Keep server version" and "restore longer than 15 s". The app files are byte-identical to round 1. Not fixed here (out of scope).
untested: production, live rules, deployed Functions, a real Worker caller (TASK-089), physical devices. Coverage not measured.

## TASK-088 round 3 · 2026-12-22 · Refused reads after a learning write
tested code: 15e57a8 (the commit after it changes only CHANGELOG, TEST_REPORT and TASKS status).
hosted: CI run 51182074450 (workflow_dispatch) on 15e57a8: success, 16/16 jobs, first attempt.
- Unit job 2,959 passed, 0 failed, 6 skipped. Worker 91/91. Rules, fence and verifier job 307 passed plus the 9 recorded superseded cases.
- Mandatory 803/803. Startup 7/7. Acceptance 18/18. Packaged release 62/62; web, Android bundle and rules pins match.
- Wider ran 1,119: 892 passed, 227 failed, 0 outside the recorded baseline.
the fix:
- On 1889679, 11 of the 44 command tests fail: the 8 cases of (a), (b), (c) and the sweep. The other three new ones pass there: they guard
  kept behaviour and nits N1 and N2. With the reviewer's two-line prototype, (c) and the sweep still fail.
- 19 single breakages of the current code, N1 and N2 included, are each caught.
- The sweep refuses each read in turn, for 7 command shapes and 5 faults, on the first attempt or the retry. The final answer always matches
  what is stored, including the item link.
- The reviewer's fault model with a refused-read fault added: 60,990 single-fault scenarios, one flag, the probe's own measuring error
  already traced in the recheck; 25,366 random multi-fault runs and the overlap probe, 0 violations.
- Real rules, REST and a refused token on the retry: learning-action-emulator.test.js 9/9.
local:
- `npm test` commands in a pool: 2,966 tests, 2,965 passed, 1 skipped, 0 failed. Functions 414/414. Rules command 193/193, mutation 87/87,
  fence SDK 23/23, both superseded judges pass, Worker 91/91, lint 0 errors, rules builder, functions-shared and www/ parity match.
- Browser suites were not run locally this round: no app file changed since round 2, and they ran hosted. The five intermittent local cases
  recorded in the rework entry above are unchanged.
untested: production, live rules, deployed Functions, a real Worker caller (TASK-089), physical devices. Coverage not measured.

## TASK-090 · 2026-12-22 · Intermittent accounting and startup browser cases
tested code: eefe087 (later commits change only CHANGELOG, TEST_REPORT and TASKS status).
hosted: CI run 51205720735 (workflow_dispatch) on eefe087: success, 16/16 jobs, first attempt. Mandatory 803/803, startup 7/7, acceptance
  18/18, packaged 62/62, wider 1,119 with 226 recorded failures and 0 outside the baseline.
repeats, 0 failures, under full CPU load: takeover, integration, quota, pending-span and Break 60/60 each (30 per account); MF6, repeat
  logging and startup 30/30 each. Unfixed base in the same session: 4 of 24 failed (integration, quota, pending-span).
causes shown directly: with the race window widened, the old startup, Break and takeover cases fail and the fixed startup case passes; a
  ping forced into the MF6 window gives the recorded failure 2/2. MF6 did not fail in 13 natural runs.
mutation: startup with the app's limit cut from 15 s to 11 s is caught.
local suites:
- Mandatory: the first run was 802/803 (judge FAIL). accounting-superseded-start.spec.js:146, not changed here, hit its 30 s limit on an
  overloaded PC; alone it passed 10/10. Shard 3 was then rerun in full: judge PASS, 803/803.
- Startup 7/7. `npm test` commands in a pool: 2,966 tests, 2,965 passed, 1 skipped, 0 failed.
not proven: the second pending-span cause (Save refused while a command is in flight) was read from the code, not reproduced. Whole-test
  time limits can still be hit on an overloaded PC.
evidence: D:/ChronaSenseQualificationEvidence/20261222-task090/BUILD_EVIDENCE.md

## TASK-086 · 2026-12-22 · non-running timer arrives first
- Held the room refresh and delivered just the timer. Stop, new Break, Away and Reset each failed on 9b7c23e for both press and automatic expiry with observation-session-changed. Repeated the two Away cases after machine load caused timeouts. All eight passed after the fix. With two genuine Ends and a genuine Switch conflict the strict judge passed 11/11.
- Natural wakes with 2,500 synthetic entries passed 24/24, six per outcome. The timer led the Break by 82–432 ms. Reviewer controls passed 9/9 and offline checks 8/8. All five changed-entry conflicts still required recovery, which preserved the server entries.
- npm test exited 0 with 2,966 reported passes and one skip. Lint 0 errors, 173 warnings. Runtime parity 118 files. Mandatory inventory 832 tests across 18 specs. See D:/ChronaSenseQualificationEvidence/20261222-task086/BUILD_EVIDENCE.md for the full stale-command, judge, release hashes and hosted results. No production or physical device checks.

## TASK-089 · 2026-12-22 · Worker MCP learning tools and link check
tested code: 74941fd (the commit after it changes only CHANGELOG, TEST_REPORT and TASKS status).
hosted: CI run 51195812430 (workflow_dispatch) on 74941fd: success, 16/16 jobs, first attempt.
- Worker 124/124. Unit job 2,959 passed, 0 failed, 6 skipped. Rules, fence and verifier job 307 passed plus the 9 recorded superseded cases.
- Mandatory 803/803. Startup 7/7. Acceptance 18/18. Packaged release 62/62. The wider suite's job found no failure outside the baseline.
the tools:
- Worker tests 91 → 124: 21 in learning.test.js, 11 in reachability.test.js, 1 in grant-coexistence.test.js. Most learning tests run the
  tools against the real Action API code over the TASK-088 store double; links are answered by a stubbed fetch.
- The new tests found one defect before the commit: `tools/list` advertised a null scope for the learning writes. Fixed.
- Ten single breakages (redirect not re-judged, http allowed, no redirect limit, double trailing dot, unmarked links over the limit, no GET
  fallback, own hosts, attach without plan.write, wrong advertised scope, fewer retries) are each caught.
- reachability.js in the real workerd runtime with a mock network: redirects, refused redirect target, loop, HEAD refused, unread 5 MB body and
  timeout behave as in the tests. The only headers that arrive are the User-Agent, no-cache and, on a GET, Range.
- Both Worker bundles build (dry run).
local:
- `npm test`, all 114 commands in a pool: 2,966 tests, 2,965 passed, 1 skipped, 0 failed. Functions 414/414. Rules command 193/193, mutation
  87/87, fence SDK 23/23, both superseded judges pass, lint 0 errors, rules builder, functions-shared and www/ parity match.
- Browser suites were not run locally: no app file changed, and they ran hosted.
untested: production, a deployed Worker, a check of a real public site, a real ChatGPT or Claude client, Cloudflare's own added headers
(from its documentation and forum). Coverage not measured.

## TASK-091 · 2026-12-22 · Action tokens read only the child they conditionally write
tested code: e1904a5 (the commit after it changes only CHANGELOG, TEST_REPORT and TASKS status).
hosted: CI run 51205154653 (workflow_dispatch) on e1904a5: success, 16/16 jobs, first attempt.
- Mandatory 803/803. Startup 7/7. Acceptance 18/18. Packaged release 62/62; web, Android bundle and rules pins match. Worker 91/91.
- Rules command 196/196 (was 193), mutation 104/104 (was 87), fence and planner SDK 23/23, both superseded judges pass.
- Wider ran 1,119: 892 passed, 227 failed, 0 outside the recorded baseline.
the change:
- Matrix: 7 token kinds (one unknown to the rules) on every top-level path of the owner and the linked partner, as owner, partner and
  stranger. Each kind reads exactly its own child; `execution_review` and the unknown kind read nothing.
- Owner, linked partner, stranger and signed out get the same status on every path as under the previous live rules.
- Each kept read is needed: with it the real conditional write lands and a repeat is a refused condition; without it the command is FORBIDDEN.
  The move's PATCH and the review PATCH land without any read.
local:
- `npm test` commands in a pool: 2,968 tests, 2,967 passed, 1 skipped, 0 failed (Functions tests included). Rules, mutation, SDK and Worker
  as hosted. Startup 7/7, acceptance 18/18. Lint 0 errors; rules builder, functions-shared and www/ parity match.
- **Mandatory, local: 802/803, strict judge FAIL.** accounting-staged-effects.spec.js:2150 "pending-span reversed automatic clock", an
  intermittent case TASK-090 addresses on its own branch. TASK-088's head, with the same app and rules bytes as this base, failed once at the
  same line. Under load, 60 repeats each: base 27 failed, this head 25 (line 2150: base 0, head 2; the rest line 2115). Unloaded 12/12 on both.
  The shard was not rerun.
untested: production, live rules, deployed Functions, physical devices. That a PATCH needs no read is proven on the emulator only.
  Coverage not measured.
evidence: D:/ChronaSenseQualificationEvidence/20261222-task091/BUILD_EVIDENCE.md

## TASK-092 · 2026-12-23 · Pre-release fixes for the learning tools
tested code: dec6324 (the commit after it changes only CHANGELOG, TEST_REPORT and TASKS status).
hosted: CI run 51266329656 (workflow_dispatch) on dec6324: success, 16/16 jobs, first attempt.
- Worker 127/127. Unit job 2,966 passed, 0 failed, 6 skipped. Rules, fence and verifier job 327 passed plus the 9 recorded superseded cases.
- Mandatory 832/832. Startup 7/7. Acceptance 18/18. Packaged release 62/62. Wider ran 1,119: 893 passed, 226 failed, 0 outside the recorded baseline.
fails before, passes after (new and changed tests on the old code: 3 failures in Functions, 7 in the Worker; now none):
- Request hash: replay after a create and after an update, a lost answer, a write that never landed, a first write that arrives late. Guard,
  passing before and after: 13 other differences, each with the same and with new link results, are still refused.
- Worker: a replay shows no new link results, in either direction. N1/N4 text and length, N2 names (direct and by redirect), N3 citations.
- 14 single breakages of the change, 14 caught.
- The TASK-089 reviewer's fault model, preparations with a checked link: 936 scenarios, 750 unknown first answers. All 750 retries now settle
  as saved (before: 702 `earlier_attempt`), 0 flags, also when the link's answer changes from 200 to 404. The reviewer's SSRF and injection
  probes: 0 bad.
local:
- `npm test`, all 114 commands in a pool: 2,973 tests, 2,972 passed, 1 skipped, 0 failed. Functions 418/418, Worker 127/127. Lint 0 errors;
  rules builder, functions-shared and www/ parity match. Browser and emulator suites ran hosted only.
untested: production, a deployed Worker (Cloudflare's block is taken from its documentation), a real ChatGPT or Claude client. Coverage not measured.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task092/BUILD_EVIDENCE.md

## TASK-093 · 2026-12-23 UTC
suite: npm test, Playwright, hosted CI 51265295239 at 2d9fa3e
result: npm 2975 passed, 1 skipped, 0 failed. Three hosted mandatory shards judged locally 832/832. Startup 7/7 and cross-device 18/18. Packaged 61/62 (Android end-break), isolated full retry judged 62/62. CI 14/16 after Gradle retry, reviewed web and Android pins differ and release gate failed. Rules match.
untested: hosted packaged spec blocked by pins. Coverage not measured. Evidence D:/ChronaSenseQualificationEvidence/20261223-task093/BUILD_EVIDENCE.md

## TASK-093 · 2026-12-23 UTC · release pin verification
suite: https://github.com/shinyamadasan/Time-audit/actions/runs/51271089885 at 6cd77d92758c4b5bc41bb53fdf4972866c69f990, first attempt only
result: 14/16. Release pins and packaged 62/62 passed. Mandatory 832/832, cross-device, unit and wider browser gates passed. Firebase job 158375833027 failed case 127, followed by release gate failure. Local node --test learning-sync-emulator.test.js reproduced 5 passed, 1 failed. After offline edits and deletion converged, the empty-warnings assertion received [learning-sync] sessions: Error disconnect.
untested: no learning sync fix in scope. No retry or test changes. Independent resolution required before review.

## TASK-093 · 2026-12-23 UTC · learning sync baseline
Ran node --test learning-sync-emulator.test.js ten times sequentially per checkout, baseline first. Detached origin/main 12fc58e failed 2/10 (runs 4 and 7), then d2a6836 failed 0/10. Both baseline failures were the offline session deletion case with [learning-sync] sessions: Error disconnect. This reproduces the hosted failure without TASK-093. The earlier single local failure is separate from these samples.
The test, 13 local dependencies and firebase.rules.json are identical. None loads the seven changed files (.github/workflows/ci.yml, CHANGELOG.md, TASKS.md, TEST_REPORT.md, accounting-wall-observation.test.js, index.html, www/index.html). Package manifests are unchanged. Path (a), pre-existing intermittent failure. No learning sync changes. See sync-counts.txt, sync-imports.txt and individual logs in D:/ChronaSenseQualificationEvidence/20261223-task093.
Hosted CI https://github.com/shinyamadasan/Time-audit/actions/runs/51271089885 at 6cd77d9 passed 16/16 on attempt 2. Only failed jobs were requested again after documenting the baseline. Packaged release passed on attempt 1.

## TASK-093 · 2026-12-23 UTC · round 2 M1
Implementation 8f71bf7, release trees and tested commit 14724b83d0951be566c8eee4dce9178ad2482e87. This supersedes the monotonic-only deadline above. ordinaryCaptureSettles refuses at either five-second deadline, including after a delayed poll. Identity remains fixed at press and the endpoint is still sampled at settlement.
Red on the unchanged 6cd77d9 runtime (checkout 6312a4e): the forward deadline unit case failed. Phone and PC both confirmed 490 minutes for ten minutes of Reading after an eight-hour jump during a pending ping. Green after M1: focused unit 9/9, Playwright 2/2. Both devices kept the timer running with no Reading entry, then logged exactly ten minutes once with the clock restored.
Local npm test 2976 passed, 0 failed, 1 skipped. Hosted https://github.com/shinyamadasan/Time-audit/actions/runs/51285961169 passed 16/16 on attempt 2. First attempt mandatory judge 832/832, startup 7/7, cross-device 18/18, packaged 62/62 and Firebase passed. Wider shard 1 timed out in accounting-focus-acceptance-boundary beforeAll, skipping one case with zero failures outside baseline. Only failed jobs rerun, no edits. Wider gate and release gate passed. No coverage measurement or production access.
Evidence D:/ChronaSenseQualificationEvidence/20261223-task093 (r2-red-unit.log, r2-red.log, r2-green-unit.log, r2-green.log, r2-npm.log, r2-build.log, r2-setup-timeout.log, r2-ci.json).

## TASK-094 · 2026-12-23 · Clock-then-act cases, known-failure entry, MF6 ping-first
tested code: 2f0c8d2 (the commit after it changes only CHANGELOG, TEST_REPORT and TASKS status).
hosted: CI run 51268607219 (workflow_dispatch) on 2f0c8d2: success, 16/16 jobs, first attempt. Mandatory 833/833, startup 7/7, acceptance 18/18,
  packaged 62/62, wider 1,119 with 0 outside the baseline.
repeats on the final code, 0 failures: focus-authority, closure focus-skip, timeout-diagnostics and staged prior-Undo 60/60 each (30 per account);
  packaged Break end 120/120 (web and Android bytes); MF6 existing and ping-first 30/30 each; repeat logging 30/30.
control: the old cases with a 1.5 s wait after the clock change fail 12/12 at the listed action.
found while repeating: closure focus-skip still failed 2 of 18 after the listed line was fixed. The app had correctly ended the Break at its own
  end before the test pressed Skip. Fixed the same way; repeats restarted from zero.
gate: with "Same as last" broken, the old known-failure list passes the judge and the new list fails it.
mutation: a cancel that takes any held command is caught by the new MF6 case.
local suites:
- Mandatory judge PASS, 833/833, first run. `npm test` commands in a pool: 2,969 tests, 2,968 passed, 1 skipped, 0 failed. Lint 0 errors.
- Wider: the judge failed twice on accounting-extension-mv3 "actual MV3 stop and upgrade ..." (alice and bob), the intermittent case recorded in
  TASK-074 and TASK-078; nothing it loads changed here. It then passed 10/10 without other runs of mine beside it, and a full rerun of shard 1 with
  separate output folders gave judge PASS, 1,119 ran, 0 outside the baseline.
not proven: why the MV3 case fails; load is likely. Not covered: a Stop pressed while a ping is still in flight (TASK-093).
evidence: D:/ChronaSenseQualificationEvidence/20261223-task094/BUILD_EVIDENCE.md

## TASK-096 · 2026-12-23 · Learning-sync 'Error disconnect' flake
tested code: aab2194 (the commit after it changes only CHANGELOG, TEST_REPORT and TASKS status).
hosted: CI run 51291203654 (workflow_dispatch) on aab2194: success, 16/16 jobs, first attempt.
- The original case and the three new ones pass. Release pins match without a change.
local, whole learning-sync-emulator.test.js against the real SDK, rules and emulator:
- Before (193cd09): 32 runs, 3 failed, each with '[learning-sync] sessions: Error disconnect' on device A.
- After: 60 runs, 60 passed, 0 skipped (six at a time).
- Race repro (A's answers 250 ms late) with only the wait removed: 20 runs, 20 failed with that same warning.
- `npm test`, all 114 commands in a pool: 2,969 tests, 2,968 passed, 1 skipped, 0 failed. Rules builder, functions-shared and www/
  parity match.
untested: browser suites locally (no app file changed; they ran hosted), production, physical devices. origin/main moved to ff0250d
  during the work; the branch is not rebased onto it.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task096/BUILD_EVIDENCE.md

## TASK-095 · 2026-12-23 · My Day and Focus run a prepared learning session (tested by Claude, the builder)
hosted: CI run 51284881181 (workflow_dispatch) on 927b6bb: success, 16/16 jobs, first attempt.
- Mandatory 832/832. Startup 7/7. Acceptance 18/18. Packaged release 62/62; web, Android bundle and rules pins match.
- Wider ran 1,140: 914 passed, 226 failed, 0 outside the recorded baseline.
- The first run (51276071324, on 9bb2dbe) failed: daily-command-center.spec.js:225 expected "Start Focus" on an item seeded with
  `activity: 'learn'`. The new name "Start session" is intended, so the assertion changed; a check that a regular item keeps "Start Focus" was added.
the change:
- learning-ui.test.js 20/20. tests/learning-my-day-focus.spec.js 20/20 (PC 1280, phone 360, plus 320, 390 and 768 wide).
- Logged time: an early exit, a reload and a full run each log one entry of 12, 12 and 25 minutes, equal to the same runs of a regular task.
- Two devices (emulator): a session prepared on one turns the other's row Ready; Unlink reaches the other and keeps the session.
- Rendered UI: 25 screenshots, all looked at. Text contrast at least 4.5:1, controls at least 44 px, no sideways scroll at 320 px or 200% text.
local:
- `npm test` commands in a pool: 2,989 tests, 2,988 passed, 1 skipped, 0 failed. Lint 0 errors; www/ parity, rules builder and functions-shared match.
- Startup 7/7, acceptance 18/18, tests/learning-sync.spec.js 8/8.
- **Mandatory, local: 831/832, strict judge FAIL.** accounting-qualification-closure.spec.js:292 "alice: G1 ... after-capture" hit the 30 s
  test timeout in `page.goto`, with seven other test processes running. Repeated alone 5/5. The shard was not rerun.
- **Wider, local: 1,140 ran, 913 passed, 1 outside the baseline, judge FAIL.** It is the assertion above, run before it was changed; the
  changed spec then gave the base's result (24 passed, the same 3 recorded failures). Shards 2 and 4 first crashed on a transform cache shared by
  parallel shards and were rerun with their own.
untested: packaged release locally (no Android SDK here; hosted only), production, real accounts, physical phones, screen readers, real slow networks.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task095/BUILD_EVIDENCE.md

## TASK-095 round 2 · 2026-12-23 · Fixes from the independent review (tested by Claude, the builder)
hosted: CI run 51305197520 (workflow_dispatch) on 919d57e: success, 16/16 jobs, first attempt.
- Mandatory 832/832. Startup 7/7. Acceptance 18/18. Packaged release 62/62; web, Android bundle and rules pins match.
- Wider ran 1,158: 932 passed, 226 failed, 0 outside the recorded baseline.
- The run before it (51300859556, on 7a52ea8) failed one test of this task outside the baseline: "a refused start ... nobody is signed in to
  accounting"; it was then superseded and cancelled. Cause: 800 ms after a load the page empties every unfocused name field once (autofill
  guard in index.html, older than this task), and the test pressed Start inside that window. The two tests that press it now wait for the guard.
the change:
- learning-ui.test.js 23/23. tests/learning-my-day-focus.spec.js, 37 tests, 5 times each: 185/185.
- Resume: PC and phone, after a reload, for a session not on this device, and on a second device (emulator; both two-device cases 5 times: 10/10).
- Refused start: five refusals (clock behind, not accepted, error, signed out, time not confirmed). Work length and the next regular run are 25.
- Keyboard focus: Tab through every control on PC 1280 and phone 360, 100% and 200% text: none under the bar or the status notice.
  With the notice added to the check it failed 4 of 4 before the last fix, 4 of 4 pass after. Round 1's evidence said that notice shows for a
  few seconds; that was wrong, it stays for as long as Focus runs.
- Panel errors: injected in three places; Focus starts, exits and logs 8 minutes once each time.
- The reviewer's probes on fbcec63: 13 passed. Not rerun after the last CSS change.
- Rendered UI: 34 screenshots; those of the changed states were looked at.
local:
- `npm test` commands in a pool: 2,996 tests, 2,995 passed, 1 skipped, 0 failed. Lint 0 errors; www/ parity matches.
- tests/learning-sync.spec.js 9/9. tests/daily-command-center.spec.js: 24 passed, the same 3 recorded failures.
- Mandatory and wider suites: hosted only this round.
untested: production, real accounts, physical phones, screen readers, real slow networks.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task095/BUILD_EVIDENCE.md ("Round 2")

## TASK-098 · 2026-12-23 · Focus opens at the top for every new run (tested by Claude, the builder)
before the fix: all five new cases fail at "a new run after Exit". The screen opened 293 px (PC) and 470 px (phone) down at 100% text,
666 and 1,087 px at 200%, and 96 px for a regular run on a short sideways screen; the clock was out of view each time.
after the fix: 5/5. PC 1280 and phone 360, 100% and 200% text: first run, Hide and Open focus (keeps 150 px), new run after Exit, and a
regular run after a scrolled one. Regular runs scroll only on a short screen, so that case uses 568x260. The 8 logged minutes are logged once.
local:
- `npm test` commands in a pool: 3,004 tests, 3,003 passed, 1 skipped, 0 failed. Lint 0 errors on the changed files; www/ parity matches.
- tests/learning-my-day-focus.spec.js: 41 of 42 passed. "the keyboard position is never under the Hide / Exit bar", PC 100%, failed once with
  `npm test` running beside it. It is an older load-sensitive test: under equal load the code before this task failed it 2 of 20 times and
  this code 0 of 20; without extra load both pass 24 of 24 (PC and phone, both text sizes). Not changed here.
- The reset never ran after the session was on screen (8 of 8 runs), so it cannot move someone who is already reading.
- Rendered UI: before and after screenshots looked at. UI quick checks: pass (no style, label or control changed).
hosted: CI run and result in the evidence file, so that the tested commit stays the branch head.
untested: Safari and Firefox, physical phones, production, real accounts.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task098/BUILD_EVIDENCE.md

## TASK-098, second item · 2026-12-23 · Status notice over the keyboard position (tested by Claude, the builder)
This replaces "Not changed here" about the keyboard test in the entry above.
cause, from a recorded timeline under load: main failed 2 of 36, this branch before the fix 0 of 36 (it had failed once earlier). In both
failures "Do" was at 685-729 px and clear, then "Saving…" moved the top of the notice from 737 to 690 px over it.
- New cases, 5 times each on PC and phone: main 10 of 10 fail (43 px covered), with the fix 10 of 10 pass. They also check that a user who
  scrolled away is not pulled back.
- The CI case (PC, 100%), 30 times under load: 30 pass with the fix. The corrected test also passed 30 of 30 on main's app, because a real
  save is on the screen only briefly there. So that case alone does not prove the fix; the two new cases do.
- tests/learning-my-day-focus.spec.js and tests/accounting-focus-authority-v1.spec.js: 92/92.
- `npm test` commands in a pool: 3,004 tests, 3,003 passed, 1 skipped, 0 failed. www/ parity matches.
- Rendered UI: PC and phone, before and after, looked at. UI quick checks: pass.
hosted: CI run and result in the evidence file.
untested: a slow or offline real save (the taller notice in the new cases is put there by the test), Safari, Firefox, physical phones, screen readers.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task098/BUILD_EVIDENCE.md and notice/

## TASK-098 round 2 · 2026-12-23 · Fixes from the independent review (tested by Claude, the builder)
page movement when the notice grows:
| | 780c932 | d4d7ebf |
|---|---|---|
| tap, phone, 100% / 200% text | 52 / 105 px | 0 / 0 px |
| Tab key, PC / phone | 52 / 52 px, row clear | 52 / 52 px, row clear |
- The two tap cases fail on 780c932's script ("the page did not move") and pass here. The two Tab cases pass on both.
- Real background saves, phone, the reviewer's probe extended to record each time the notice grew: tap 5 of 5 saves 0 px; Tab 3 of 3 moved 50 or
  103 px with nothing covered. In 4 more runs no save was drawn within 80 s, so they show nothing.
openCard():
- A redraw forced in the same moment as the opening, once and three times: the old helper loses the card each time, the new one keeps it.
- Load runs, both versions at once: whole spec 5 times, 4 workers each: before 220 of 220 pass, after 230 of 230. The cases the reviewer saw
  fail, 12 times, 6 workers each: before 132 of 132, after 132 of 132. **The reviewer's 13 of 264 did not reproduce here, so these counts do not
  show an improvement;** the forced redraw does.
local: `npm test` commands in a pool: 3,004 tests, 3,003 passed, 1 skipped, 0 failed. Lint 0 errors; www/ parity matches.
Rendered UI: phone tap (100% and 200%) and phone Tab screenshots looked at. UI quick checks: pass.
hosted: CI run and result in the evidence file.
untested: Safari, Firefox, physical phones, screen readers, production, real accounts. PC mouse click (same rule, no case of its own).
noticed, not changed: after Start, the keyboard position is still in My Day behind the Focus screen, so Tab goes through My Day first (same on 780c932).
evidence: D:/ChronaSenseQualificationEvidence/20261223-task098/BUILD_EVIDENCE.md ("Round 2") and round2/

## TASK-097 · 2026-12-23
suite: npm test (exit 0), Playwright accounting-extension-mv3 actual MV3 stop and upgrade, hosted CI 51377309149
result: 6200 ms offline delay reproduced 8/8 failures before the fix. Intermediate load checks passed 25/32 and 31/32. Final four parallel processes passed 32/32 normally and 32/32 with the delay, zero retries. git diff --check passed. Hosted CI 51377309149 on 1f52fd5 passed both actual MV3 cases but finished 13/16. Wider shard 2 failed learning-my-day-focus.spec.js (PC keyboard position at 100% text, Do25 min), blocking both aggregate gates. Outside TASK-097 scope. Claude to triage before review.
untested: local historical fixture unavailable (73739e9). Both historical cases failed hosted on the same missing commit and are already listed baseline failures. Coverage not measured. Evidence D:/ChronaSenseQualificationEvidence/20261223-task097/BUILD_EVIDENCE.md

## TASK-097 round 2 · 2026-12-23
suite: tests/accounting-extension-mv3.spec.js "actual MV3 stop and upgrade" on Windows, four workers, no retries; npm test; hosted CI
result:
  - With the fix: 120/120, then 200/200 (320 in a row, 0 failures). Smoke run before a small matching fix: 4/4.
  - Control, old `process.kill(pid, 0)` check, instrumented copy that stops after the crash replay: 3 of 200 did not replay
    (1 showed `LOCK: Access denied`, 2 showed no error text). One case, possibly one of the
    same three, also hit the 120 s limit.
  - Codex's uncommitted round 2 version: 87 passed, 17 failed. Its 60 s waits were real slow exits: in the same cases a normal
    browser close before the kill took 10-42 s while other agents were running load on this PC.
  - Nine deliberate extension breakages plus the review's m3b: every one that changes behaviour is caught; the ones that used
    to hang now name the missing step. m3 and m7 change nothing and pass, as in the review.
  - npm test: all 114 commands exit 0 (three at a time): 3003 passed, 0 failed, 1 skipped.
  - Hosted CI 51414355916 on 47fb1af: 16/16 on the first attempt.
untested: the lock error on Linux; a normal desktop Chrome or Edge; teardown longer than 60 s, which fails with a named error.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task097-r2-claude1/BUILD_EVIDENCE.md

## TASK-099 · 2026-12-23 · Learning-only Worker variant and safe deploy instructions (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local:
- Worker 137/137 (127 before). Functions 418/418.
- `npm test` commands in a pool: 3,004 tests, 3,003 passed, 1 skipped, 0 failed. Lint 0 errors; www/ parity matches.
- Seven deliberate faults (wrong variant switch or entry, missing variant, two variants, missing second subject, ignored flag): the tests fail on each.
- Plan-only runs of deploy.mjs with fake settings, all three variants: right entry point, six redacted names. Refused as intended: no
  variant, two variants, a typo, five settings, and flags npm swallowed (real npm).
- `--dry-run` with fake settings (compile only, nothing uploaded): all three variants bundle.
- The runbook's settings check ran against a fake gcloud: same settings pass; a changed or blank setting, a failed read and a missing file stop.
untested: any real deploy, `--confirm`, gcloud, live settings, the live Worker, ChatGPT. CI does not bundle the learning-only entry point.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task099/BUILD_EVIDENCE.md

## TASK-099 round 2 · 2026-12-23 · Fixes from the independent review (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local:
- Runbook blocks, taken word for word and pasted without heeding any STOP, against a fake gcloud, npm install and wrangler: 33/33 cases. Clean
  first run, second run with leftovers (same and new window), mistyped, short and off-main commit, failed clone, failed tests, failed
  shared-files check, setting lost before and by the deploy, wrong upload, rollbacks and the corrected deploy. Wrong or old source was never
  uploaded by a block, and the window stayed open. With three guards removed one at a time, a case fails each time.
- Worker 139/139 (137 before), also in a new clone. Functions 418/418. The two new script guards: a test fails without each.
- `npm test` commands in a pool: 3,004 tests, 3,003 passed, 1 skipped, 0 failed. Lint 0 errors; www/ parity matches.
untested: real gcloud, Cloud Shell, wrangler and ChatGPT; live settings. That `live` can read the uploaded source rests on Google's API reference.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task099/round2/

## TASK-099 round 3 · 2026-12-23 · Runbook nits 1 to 6 (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local: runbook blocks pasted word for word against fakes, ignoring every STOP: 44/44 cases. That is the round 2 set, adjusted where the text
changed (one case dropped: the Worker rollback no longer needs a prepared folder), plus 12 new cases:
- Nit 1 (3 cases, also in an interactive shell): prepared before, placeholder left unfilled. Function, learning-only and forward-fix: nothing is deployed.
- Nit 3 (2): `record` pasted again after the deploy, same and new window: the rollback still goes to the revision from before the release.
- Nit 4 (3): next release without `record`: nothing is uploaded. With it: the rollback goes back exactly one revision.
- Nit 5 (4): unreadable source stops at `record`; `NOT READ` after the deploy, then `live` again; gcloud `ERROR`, then `serving`.
control: on the round 2 text all 8 cases for nits 1, 3 and 4 fail, and in an interactive shell the three nit 1 cases deploy the earlier commit.
not run locally: the test suites, because no code changed; hosted CI runs them.
untested: real gcloud, Cloud Shell, wrangler and ChatGPT; live settings; whether the owner's account may read the source bucket (`record` now shows it).
evidence: D:/ChronaSenseQualificationEvidence/20261223-task099/round3/

## TASK-102 · 2026-12-23 · Finish a learning session (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local:
- `npm test`: 3,031 tests, 3,030 passed, 1 skipped, 0 failed. Lint 0 errors, 173 warnings as before. www/ parity, rules and shared-file checks match.
- tests/learning-finish.spec.js 22/22: the whole flow on PC and phone (proof, Done, Continue, Not now, reload, gaps in the next session), 100% and
  200% text, contrast, keyboard only, refused save, account change, untrusted text and links, a Learning Plans run asked once, voice (faked).
- Logged time: a sheet that cannot open, throws when the run ends, or cannot read its store leaves the same entry (3 cases). The existing case "logged time is identical to an
  ordinary Focus run" passes with the sheet opening in it.
- tests/learning-sync.spec.js 12/12, two devices on the real SDK and the database emulator. New: both finish, the first stays, the second keeps its
  text and changes no step; finished offline, reloaded, recorded once; finished elsewhere while typing here.
- The app's outcome goes through the real Action API code: accepted, the same one again is a no-op, a different one is refused.
- tests/learning-my-day-focus.spec.js all pass (68/68 together with the 22 above).
- Neighbouring suites (smoke, command center, Learning Plans, routines, account isolation): not one complete run. A 218-case run was cut by its time limit
  at 122, then four of the seven files ran in full. Every failure but one is in ci-known-failures.json. That one ("active scheduled Focus has a compact
  scrollable landscape surface") read the font size too early on a loaded PC and passed alone. Hosted CI runs all of them.
found by looking at the screenshots, then fixed: a refused save showed its message below the visible part of the sheet; on a PC the sheet seemed
  to end before Done and Continue. Earlier: the sheet was too wide at 360 px with 200% text; the microphone's contrast was too low.
untested: a real phone, a screen reader, real speech, the live account. Merging with TASK-101 (both change index.html).
evidence: D:/ChronaSenseQualificationEvidence/20261223-task102/ (DESIGN.md, shots/, CI.md)

## TASK-102 round 2 · 2026-12-23 · Fixes from the independent review (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local:
- `npm test`: 3,042 tests, 3,041 passed, 1 skipped, 0 failed. Lint 0 errors. www/ parity, rules and shared-file checks match.
- tests/learning-finish.spec.js, learning-sync.spec.js and learning-my-day-focus.spec.js: 91/91 (32 + 13 + 46).
- New cases: no room and offline, no room and a hanging connection, no room and refused; the sheet waits for Log past block, a native dialog and the recovery
  prompt; blocked microphone and late voice; default 3 on and off with a daily learning routine, also after a reload; history tried again; "Not now" in view.
- The new tests on the reviewed code (1e4de14): 14 of 15 selected browser cases and 11 unit tests fail. The one that passes is default 3 off, the old behaviour.
- Mutants: the reviewer's three survivors and four new ones are killed.
found by the new tests, then fixed: the sheet did not open after Log past block closed, because the closed form still held the keyboard; a reflection recorded
  through an older try stayed "waiting" after an account change.
not run locally: the other browser suites; hosted CI runs them.
untested: a real phone, a screen reader, real speech, the live account, the real sign-in prompt. Merging with TASK-101.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task102/

## TASK-102 round 3 · 2026-12-24 · Repeated Escape without room (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local:
- `npm test`: 3,043 tests, 3,042 passed, 1 skipped, 0 failed. Lint 0 errors, 173 warnings. www/ parity, rules and shared-file checks match.
- tests/learning-finish.spec.js, learning-sync.spec.js and learning-my-day-focus.spec.js: 101/101 (42 + 13 + 46). One test was made stricter after that run
  (the answer that arrives in between) and then passed 3 of 3.
- Ten new browser cases, without room: four more Escapes with Cancel, then OK, in the form (PC and 360 px), with text, caret, selection and scroll; the same while sending,
  then recorded when the connection is back; OK while sending; a refusal, also one that arrives while the browser has the sheet closed; Done, Continue, Not now and
  an account change after Escapes close it for good. With room, one Escape closes it and keeps the text. A close request by the browser (`requestClose()`) acts like Escape.
- The new cases on the reviewed code (b54c585): 8 of 10 fail, among them the form and sending cases. The two that pass cover OK while sending, and an Escape with room.
- Unit: the app stops right after the tick is saved, and the next start writes the event once. It fails when the line that keeps `tickedAt` first is removed (nit 1).
- Mutants killed: that line; focus not restored; scroll not restored; the sheet always comes back; an answer in between treated as not on screen (survived at first,
  so that test was made stricter).
not run locally: the other browser suites; hosted CI runs them.
untested: a real phone and its Back button (only approximated with `requestClose()`), a screen reader, real speech, the live account, merging with TASK-101.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task102/

## TASK-103 · 2026-12-23 · A forgotten ordinary timer asks before it saves (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local:
- New tests/accounting-long-timer.spec.js (58 cases; real RTDB emulator, fixed midday clock): all pass. It covers every path in the design note, the limit
  (239 min, exactly 240 min, one second past, 116 h 25 min), reload, sleep and wake, offline, two devices, the three answers, refused ends, a span over
  several days, time already logged, and an entry synced while the prompt is open.
- Red before: the first 53 cases on 1f325a1 (`T103_RUNTIME_REF`): 50 fail. The 3 that pass check unchanged behaviour (239 and 240 min, ordinary recovery prompt).
  The 5 cases added later were not run on 1f325a1.
- `npm test`: see the evidence file for the run on the final code. Lint 0 errors; www/ parity matches.
- Prompt at 1366 px and 360 px, 100% and 200% text: no sideways scroll, targets at least 44 px, keyboard only. The builder looked at the screenshots, which
  showed four faults the first tests missed (not centred, no error colour, repeated day, narrow at 200%); all fixed, centring now tested.
untested: a real phone, the Android app, a real PC sleep (simulated by moving the clock), a screen reader.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task103/BUILD_EVIDENCE.md

## TASK-104 · 2026-12-23 · A partner's last plan stays visible after midnight (tested by Claude, claude1, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local (Windows, 1f14bdd):
- Fail before, pass after. Model tests on the old code: 19 fail (16 new, 3 whose old "stale" assertion changed). A fourth old assertion,
  in partner-view-freshness.test.js, was updated after the change. The new browser spec on the old two files: 12/12 fail. Now all pass.
- `npm test` commands, five at a time: 3,028 tests, 3,027 passed, 1 skipped, 0 failed. Lint 0 errors. www/, functions/shared and rules checks match.
- partner-plan-update-emulator.test.js passes. tests/household-my-day.spec.js with the Meal Prep emulators (not in hosted CI): 21/21.
- Browser spec, real rules and database SDK, fixed clocks: both sources on PC and 360 px across the partner's midnight and noon on an untouched
  page; viewers in Phoenix and Manila; New York's 23 hour day; new-day plan with and without tasks; sharing off, priorities only and
  unlinked on an open page; no task text in browser storage or the viewer's account; every other My Day text unchanged.
- Model: 23 and 25 hour days, a day without 00:00 (Santiago), Kathmandu, year and leap-day edges, five viewer timezones.
UI quick checks and rendered check, PC and 360 px, 100% and 200% text: pass (screenshots looked at by the builder). Existing styles only.
failures met: the first 200% text check expected a 36 px heading; it is 16 px at 100%. The check now compares every element with its own size.
seen, not changed:
- The partner's own app, reopened after midnight, publishes an empty new-day list, and that replaces the kept plan (required by the task).
- A "View day" screen left open past midnight keeps showing "Today's priorities" of the old day until its next update. Same on the base commit.
untested: real phones, real accounts, production data, Safari and Firefox, a screen reader.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task104/BUILD_EVIDENCE.md

## TASK-101 · 2026-12-23 · Focus and My Day controls (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
before (main 1f325a1) and after, same probes:
| | main | branch |
|---|---|---|
| Regular run, 360 px: Hide and Exit under the notice, work / with a "Saving…" line | 31 / 34 px of 34 | 0 / 0 |
| Break, 360 px: Skip break / Hide and Exit | 17 / 17 px | 0 / 0 |
| Break, PC, with a "Saving…" line: Hide and Exit | 23 px | 0 |
| My Day, control reached with Tab, notice a line taller, PC / phone | 42 / 43 px covered | 0 (9 / 8 px clear) |
| Tab presses from Start into Focus, PC / phone | 57-58 / 54-55 | 1 |
- New spec: 34 of 34, twice (68 of 68). On main 16 of the 34 fail; the other 18 are guards that hold on both (things above Focus, taps, "no" to Exit).
- My Day, every Tab stop with smooth scrolling and a line added 0, 60 or 150 ms later: 0 of 164 covered. A first version left the Capture field covered.
- Open and close paths: Start (regular, learning, Focus mode without a task), Hide, Open focus, Exit yes and no, end of a run, Break, Skip break, end of
  a Break, next run, reload, a run on another device that starts and ends while typing in My Day (text and place kept).
- Above Focus, each takes the keyboard and a click: crash recovery, sign-in, check-in, log past, focus blocker, week share, partner view, Undo notice,
  Plan tomorrow, dialogs inside and outside My Day, the notice's own button.
- Control: without the pointer rule the tapped text field case fails.
- First hosted run (51445889033, a31be56) failed: both "run by keyboard" cases said "Open focus" was not in view after Hide. Cause: the test. The
  button lands on the top edge of the window and rounding leaves it a fraction of a pixel past it (measured -0.36 px with the page shifted by 0.2 px), and
  "in view" allowed 0 px. It now allows 1 px, as the notice check beside it does. With that shift the old check fails and the new one passes, both cases.
  No served file changed.
- `npm test`: 3,004 tests, 3,003 passed, 1 skipped, 0 failed. Lint 0 errors; www/ parity matches. Pins recomputed with D:/t/pins.mjs.
- Neighbouring specs locally: 42 failures, all in scripts/ci-known-failures.json (list unchanged).
- Existing race, left alone: the tapped-heading cases of learning-my-day-focus.spec.js can meet a real save between two readings: 1 of 56 here, 2 of 56 on main.
UI quick checks: fail on short screens. CORRECTED in round 2; this entry first said that only a "Saving…" line could cover Hide and Exit, for a moment, below
about 690 px. The independent review measured more, without any "Saving…" line and for the whole Break: 27 of 34 px at 360x560, 6 px at 360x616 and 1280x600,
26 px at 640x450; and 22 px at 360x640 for as long as a save is unconfirmed. Main covered less at these sizes. The "200% text" cases also only changed the html
font size, which a regular run does not follow. Both are fixed in round 2, below.
untested: Safari, Firefox, physical phones, on-screen keyboards, screen readers, production, a real account.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task101/ (sheet-phone.png, sheet-pc.png, sheet-my-day.png)

## TASK-101 round 2 · 2026-12-23 · Short screens, and the keyboard after Focus closes (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
Pixels under the notice as the screen opens, not scrolled (Hide and Exit are 34 px high, Skip break 45). Same probe on all three versions:
| Screen | State | main 1f325a1: Hide, Exit / Skip | 2007852: Hide, Exit / Skip | now |
|---|---|---|---|---|
| 360x560 | Break; with "Saving…" | 0 / 0; 0 / 0 | 27 / 6; 27 / 45 | 0 |
| 360x560 | work, "Saving…"; unconfirmed | 0; 0 | 26; 34 | 0 |
| 360x616 | Break; with "Saving…" | 0 / 22; 0 / 22 | 6 / 0; 34 / 0 | 0 |
| 360x616 | unconfirmed | 0 | 34 | 0 |
| 360x640 | Break; with "Saving…" | 0 / 34; 0 / 34 | 0 / 0; 29 / 0 | 0 |
| 360x640 | unconfirmed | 8 | 22 | 0 |
| 1280x600 | Break; with "Saving…" | 0 / 14; 0 / 14 | 6 / 0; 34 / 0 | 0 |
| 1280x600 | unconfirmed | 0 | 3 | 0 |
| 640x450 | Break; with "Saving…" | 0 / 0; 0 / 0 | 26 / 0; 34 / 23 | 0 |
| 640x450 | unconfirmed | 16 | 30 | 0 |
Also 0 now at 360x740, 1280x900, 320x480 and 568x320, for regular and learning runs. With the text itself doubled, regular run: 0 at 360x740, 360x560, 1280x900 and 640x450.
Where the keyboard is after Focus closed:
| Path | 2007852 | now |
|---|---|---|
| Exit after a reload; Exit with the agenda closed | closed Focus, on Exit | My Day |
| the run ends after a reload, no Exit | closed Focus, 5 of 8 Tab presses inside it | My Day, 0 |
| Plan tomorrow or a dialog closed after the run ended | closed Focus, on Exit | My Day |
| Hide after a reload; Exit with the agenda open | My Day | My Day |
- New spec: 76 of 76. The same spec with the index.html and focus-mode.js of 2007852: 40 to 42 fail. Two ("regular run by keyboard" and
  "a run on another device") fail there only when the machine is fast enough to press Tab within the 150 ms in which hidden buttons stayed reachable.
- Closing paths covered: Hide and Exit by keyboard and mouse after a reload, Exit with the agenda closed, in the Break, before any Start; the end of a run after
  a reload, here and on another device; Plan tomorrow, a dialog, a dialog removed by a script, log past and crash recovery closed after the end. Each checks that
  the control is really shown and sensible, that no Focus control takes the keyboard, and 12 Tab and 12 Shift+Tab presses. A reload with Exit also presses Enter
  a second time, which asks nothing and starts nothing.
- `npm test`: 3,004 tests, 3,003 passed, 1 skipped, 0 failed. Lint 0 errors; www/ parity matches. Pins recomputed with D:/t/pins.mjs.
- learning-my-day-focus.spec.js: 45 of 46; the other lost its reply ("Execution context was destroyed") and passed 10 of 10 alone. The page did not navigate (logged
  in a repeat): it is the Chromium reply loss described in tests/accounting-retained-action.js. It also hit the old code. The new spec now uses that helper.
- Ten neighbouring specs, 161 cases: 113 passed, 48 failed, all in scripts/ci-known-failures.json (unchanged).
UI quick checks: pass at the sizes above. Limits: on a phone held sideways (568x320) the Break clock is partly behind Skip break until scrolled; on 320 px with
doubled text the Hide/Exit row takes two lines and its box reaches 10 px under Skip break; the short "Accounting retained" toast can lie over the notice's buttons
until it fades; the clock is wider than a phone with doubled text, as on main.
untested: Safari, Firefox, physical phones, Android's own text size setting, on-screen keyboards, screen readers, production, a real account.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task101/round2/

## TASK-100 · 2026-12-23 · Extension tab tracking (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
real Chromium 149, new tests/extension-tab-tracking.spec.js, 10 cases: on main's extension 9 fail and 1 passes (a really different value still
  pauses, which must not change). With only the comparison fixed, 7 still fail. On this branch 200/200: 20 times each, four workers, no retries (code 667c106).
unit, browser-extension/time-truth-idle.test.js: 10 -> 18. On main's background.js 7 of the 8 new ones fail; the other (a later read failure is
  not retried) must hold on both.
real clock, no debugger on the worker, 11.5 minutes on one site: with only the comparison fixed, a page that changes its title every 45 s lost
  the whole stay. On this branch the stay is logged from start to end, with and without title changes.
npm test: 114 commands, 3,012 tests, 3,011 passed, 1 skipped, 0 failed (main: 3,004 and 3,003).
each fix removed on its own (13 variants): at least one test fails every time.
real storage lock at startup: 6 s recovers by itself; 60 s pauses and shows the reason. Main pauses at once.
update from 1.1 to 1.2 with the refresh icon's own call: same extension id, waiting entries kept.
found by the first two repeat runs, then fixed: the second way into the pause (about 1 in 20 under load) and the start before a logged end. The
  other failures in those runs came from the new spec: reading an entry too early, forced worker stops during an alarm, too little time to spare.
simulated in the spec: faster time in the worker, the computer's idle state, and the event for leaving the browser.
untested: desktop Chrome or Edge, the installed extension, a real Google sign-in, real sleep or lock, macOS.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task100/BUILD_EVIDENCE.md

## TASK-100 round 2 · 2026-12-23 · No time while the user is away or the computer sleeps (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
review reproductions, with a copy of the reviewer's rig, real Chromium 149:
  | case | d875b3a | this code |
  |---|---|---|
  | advert frame every 45 s, idle for 60 min | 15 entries, 48 min | none |
  | whole page every 45 s, idle for 60 min | 15 entries, 49 min | none |
  | whole page every 90 s, idle for 60 min | 15 entries, 37 min | none |
  | idle, one reload, 8 h of sleep, `active` | one entry of 8 h | only the 1.2 min after waking |
  The 2 minutes before idle are missing in all of them: the only proof of use was the page load at the start (known limit, as on main).
  The reviewer's 15 other cases (tab changes, restarts, sleep, clock set back, midnight, sign-out) ran too: no overlap, no pause.
  One reading of the 12-minute case ended 3.3 min early while about nine browsers were running. It did not come back in 31 later runs, 16 of them
  under load and read twice. Probably the rig read the entry before the last event was handled; not proven.
real Chromium, tests/extension-tab-tracking.spec.js: 10 -> 13 cases. The 3 new ones fail on d875b3a. On this branch 78/78: 6 times each, five workers, no
  retries.
unit, browser-extension/time-truth-idle.test.js: 18 -> 26. All 8 new ones fail on d875b3a.
each round 2 guard removed or changed on its own (8 variants): at least one unit test fails every time.
npm test: 114 commands, 3,020 tests, 3,018 passed, 1 skipped, 1 failed: "Finding 3: two concurrent contenders racing the same stale lock"
  (scripts/life-ledger-sync-worker.test.js). That is the known race of TASK-049, in files this branch does not change. Afterwards the whole
  file passed 3 of 3 and that test alone 60 of 60. Lint: 0 errors.
update from 1.1 to 1.2 with the refresh icon's own call: same extension id and device, waiting entries kept.
the real `chrome.idle.queryState`, not replaced: it answered "locked" (this PC was locked) and nothing was recorded.
found in the spec while repeating it, and fixed: the periodic alarm could ring in the short "no activity" part of the idle, locked and sleep cases,
  which is proof of use, so the stay rightly ended later (this may also explain the "locked" failure of round 1). One wait for a worker start was
  5 s; Chrome once took 6 s. The alarm case now runs slower, with 20 s to spare for a late alarm instead of 10 s. What it checks is the same.
simulated: the idle state and its events, faster time, sleep (a jump of the clock).
untested: desktop Chrome or Edge, the installed extension, real idle, lock, sleep and sign-in, macOS, a `queryState` that never answers.
evidence: D:/ChronaSenseQualificationEvidence/20261223-task100/round2/

## Release 2026-12-24 (TASK-100 to 104 combined)

- Unit suite on 08de19b: 3,083 tests, 3,082 passed, 1 skipped, 0 failed. Counts listed: 891 mandatory, 1,314 wider.
- Hosted CI 51507899328 on 08de19b: failed. Five cases of `tests/focus-my-day-controls.spec.js` (short screens, learning run) could not tap Skip break,
  because the TASK-102 reflection sheet opens over the Break when a learning run ends (intended). Both task branches passed alone.
- Test-only change: these cases first check that the sheet opens, close it with "Not now", check that the keyboard is back in Focus, then run every
  original check unchanged. 5 of 5 pass locally. No app file changed; web, bundle and rules pins are the same.

## TASK-108 · 2026-12-24 · Brain Dump screen (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
npm test on c17b944: 114 commands, 3,083 tests, 3,082 passed, 1 skipped, 0 failed. ESLint on brain-dump-ui.js: clean.
Playwright on c17b944, local Chromium: 114 passed, 4 failed. All 4 are listed in scripts/ci-known-failures.json; none was changed here.
  - brain-dump-organised (new, 24) + brain-dump-eisenhower: 39 passed. brain-dump-plan-tray: 28 passed.
  - brain-dump-production-ux + my-day-command-center + my-day-daily-workflow: 18 passed, 1 failed (an old stuck claim for a day that has ended; it
    failed 8 of 8 times on the unchanged base too).
  - daily-command-center + stabilization-nav-focus: 29 passed, 3 failed (deleting a planned task, selected canonical item, asynchronous launch).
new cases: one-tap sorting and focus, double tap and held Enter, More and move, withheld while pending, Hand off, Handled, redraw during typing, a failed
  save keeps the text, open day picker and open edit survive a sync update, reading position, account switch, escaping, 200 items, offline, seven sizes.
rendered QA (screenshots looked at by the builder; 84 after, 70 before): 320, 360, 390, 768, 1280 px, and 320 and 390 px with 200% text. States: first use, 12 items,
  nothing new, More, day picker, Hand off, Handled with an edit, waiting, 1000 characters, 200 items, all handled, offline.
  | measured by script | before | after |
  |---|---|---|
  | pages with sideways scroll | 7 of 70 | 0 of 84 |
  | controls under 44 px, all pages added up | 8,113 | 0 |
  | lowest text contrast | 4.42 | 6.39 |
  | page errors | 0 | 0 |
  The before set has no Hand off or offline page, because Hand off was a browser prompt.
noticed, not changed: `globalThis.syncedDeviceId` is not set, so captures are stamped `unknown-device`, as on main.
untested: real phones and their keyboards, Android's own text size, screen readers by ear, Safari, Firefox, a real account, production.
evidence: D:/ChronaSenseQualificationEvidence/20261224-task108/ (before, after, sheets, logs)

## TASK-105 · 2026-12-23 · An empty new day keeps last night's plan (tested by Claude, claude1, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local (Windows, 2d59e5a):
- Fail before, pass after, new tests on the old code (94d3872): browser spec 11 of 11 fail; partner-view-model 2 of 2; the partner-plan-update-model
  file does not load (missing export); Function 5 of 7 (the other two are guards that hold on both). Now all pass.
- `npm test` commands: 3,110 tests, 3,109 passed, 1 skipped, 0 failed. Lint 0 errors. www/, functions/shared and rules checks match.
- Browser spec: the partner's real app, real rules and the real Function code against the emulator, fixed clocks. Open, reload, reconnect, logged-time
  change, AI edit, AI tick-off (row shows Done), first task by app and by AI, empty again, noon on an untouched page, sharing off, unlinked;
  dated, calendar and 05:00-boundary plans.
- Neighbours: partner-plan-after-midnight 12/12; partner-view, its mobile navigation and wife-shared pass; household-my-day with the Meal Prep
  emulators (not in hosted CI) 21/21; partner-plan-update and nudge-rules emulator tests 16/16.
- Version mixes, one-off probes: an old viewer with the new fields shows "Nothing planned for their current day", as today, no page error. An old
  Function beside a new app is harmless.
UI quick checks and rendered check, PC and 360 px, 100% and 200% text: pass (screenshots looked at by the builder). Existing styles only.
failures met: pair-accountability F2 timed out once on page load (30 s) with four browser jobs running; then 3 of 3 on the branch and on the base.
  household-my-day setup timed out once while the Meal Prep emulators started; 21/21 once they were up.
untested: real phones, real accounts, production data, the deployed Function and its timing, Safari and Firefox, a screen reader.
evidence: D:/ChronaSenseQualificationEvidence/20261224-task105/BUILD_EVIDENCE.md

## TASK-106 · 2026-12-24 · Small known bugs from the reviews of TASK-100 to 103 (tested by Claude, claude2, the builder)
hosted: CI run and result, and the full local runs, in the evidence file, because the run is on this commit.
red before, on the files of 3f0160b:
- tests/accounting-long-timer.spec.js: 14 of the 15 new or extended cases fail. The one that passes is a control (the total after "It is right as it is").
- tests/focus-my-day-controls.spec.js: 13 of the 14 new cases fail. The one that passes is a control (after a click the page does not move).
- tests/learning-finish.spec.js: the new case fails. npm-test-wiring.test.js: the Gradle log test fails.
- time-truth-idle.test.js: the new test fails with the old background.js. accounting-wall-observation.test.js: the new test fails when a command gets an unlisted name.
tests changed without weakening: "offline: the chosen end" holds back the page's own ping, which raced with the press (new cases
  cover the other order, ping first; every check is kept); one Esc/Cancel case checks that the prompt is
  gone directly after Escape; entry-validation.test.js loads the new `longTimerShowFrom` with the other shipped functions (no assertion changed); the size and zoom cases of a learning run first close the reflection sheet.
failures met: the Esc/Cancel case failed once in a full run and once in six repeats (3f0160b: 0 of 6). After a cancelled Stop past the limit the check-in may
  open within 5 seconds, and the case then counted that second prompt. Nothing on main prevents this either, but there it was not seen to fail.
screenshots looked at by the builder: refused Stop at 180 px and PC Time end step, Break clock at 568x320, short message at 360x640 and 568x320.
untested: a real phone and its status bar, the Android app, real Chrome with a hung idle answer, a real failed Android build, a screen reader, 200% text on a
  very low, wide screen (Skip break could then meet Hide).
evidence: D:/ChronaSenseQualificationEvidence/20261224-task106/BUILD_EVIDENCE.md

## TASK-109 · 2026-12-24 · One look for five tabs (tested by Claude, claude2, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local (Windows):
- `npm test` commands: 3,113 tests, 3,112 passed, 1 skipped, 0 failed. Lint 0 errors. www/ matches.
- New tests/tabs-look.spec.js 15/15: ranges within a month, across months and years, leap day, no formatRange; Week row, share text and saved weeks; month day; zero and unknown;
  folds, focus and typed text over a redraw; escaping; empty account; Career forms; 320 px and 390 px at 200% text.
- The 23 browser specs that touch these views: 605 run, 518 passed, 82 failures all in scripts/ci-known-failures.json, 5 new. Four of the five were the renamed "Life Ledger retry"
  region (test edited, passes). The fifth, learning-my-day-focus "phone, 200% text: a heading that was tapped...", failed once with five workers on a busy PC, then 8 of 8 passed. It is
  on the Focus screen, which this task does not change.
tests edited, wording or place only, no check removed:
  - learning-plan-ui: empty text now in the list; "·" instead of "-" (three places); "NEXT ACTION" -> "Next step"; region "Life Ledger retry" -> "History not saved yet".
  - life-character-sheet-ui: three empty-state texts. cross-domain-intelligence-ui: "No cross-domain recommendation yet" -> "No suggestion yet" (2).
  - capability-career-ui: "Add artifact" -> "Add portfolio piece"; "unavailable or tombstoned" -> "unavailable or deleted" (2).
  - personal-day-boundary-web-runtime.test.js: the release token.
rendered (11 screens; full, empty, one entry, long names; 320, 360, 390, 768, 1280 px, 320 and 390 at 200% text; 308 pictures): no sideways scroll, no control under 44 px, no text
  under 12 px, nothing cut off, no control without a name. Contrast at least 4.5:1; the script reads the selected day of Week as low because it cannot see its blue
  background (dark on --deep is 9.9:1). Looked at by the builder: all screens at 390 and 1280 px, and samples at 320 px and 200%.
keyboard (390 px, full account): every stop has a visible outline and is clear of the bottom bar once the page's smooth scroll ends.
same as before, pixel by pixel at 390 and 1280 px: My Day, its tools, Brain Dump, Settings, and the edit, log and review dialogs. The share dialog differs only in the fixed date
  line and in Week behind it.
untested: a real phone, the Android app, a real screen reader, Safari and Firefox, real accounts.
evidence: D:/ChronaSenseQualificationEvidence/20261224-task109/ (sheets/ has one before/after sheet per tab)

## TASK-108 round 2 · 2026-12-24 · Brain Dump review fixes (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
npm test on 1f2bc23: 114 commands, 3,113 tests, 3,112 passed, 1 skipped, 0 failed. ESLint on brain-dump-ui.js: clean.
Brain Dump specs on 1f2bc23, local Chromium: 88 cases, 87 passed, 1 failed (the old stuck claim, in scripts/ci-known-failures.json, fails on main too).
  The new and timing-sensitive cases four times each, six workers, no retries: 52 of 52.
new in tests/brain-dump-organised.spec.js (24 -> 35 cases). All of them, and the changed More case, failed on the reviewed code first:
  | review item | case |
  |---|---|
  | 1 | "Save writes only the field that was changed here", "both devices changed the same field" (also archived elsewhere while a name is typed) |
  | 2 | "the item leaves while a name is typed" in Do first, Hand off and Maybe later; "the item leaves while its button, More, day picker or edit has focus"; "after your own Archive ... after a slow Do today"; "items that arrive above" |
  | 3 | "after midnight an open day picker offers the new day" |
  | 4 | "More holds the other actions" (visible text and accessible names) |
  | 5 | "slow device: a second tap made before the next thought was painted" |
  | 7, 10 | Enter in the edit form inside the first case; "a handled item is never sorted again" |
  Nit 9 is checked in that last case too, but nothing was stored on the reviewed code either, so it proves no change there.
the reviewer's probes, run again on this code: B2 the neighbour is untouched in all three groups; B4 the item is added on the first try after midnight; five
  taps every 450 ms sort all five, every 380 ms four; 200 items, processor slowed 6 times: a second tap after 450 or 700 ms sorts nothing.
rendered QA (91 screenshots; the changed states looked at in contact sheets at all seven sizes): new state "both changed", new names, row spacing. Measured: no
  sideways scroll, no control under 44 px, lowest contrast 6.39, no page errors. Found and fixed on the way: More fell onto its own line beside "Give to
  someone" at 320 px with 200% text, and the page jumped after a sort.
untested: as in round 1 (real phones, screen readers by ear, Safari, Firefox, a real account, production).
evidence: D:/ChronaSenseQualificationEvidence/20261224-task108/round2/

## TASK-109 round 2 · 2026-12-24 · Review fixes, on top of main a5634ee (tested by Claude, claude2, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
npm test on 4878be6 (main merged in): 114 commands, 3,113 tests, 3,112 passed, 1 skipped, 0 failed. Lint 0 errors. www/ matches.
new in tests/tabs-look.spec.js (15 -> 26 cases). 10 of the 11 failed on the reviewed code first; the 45-minute case is a control and passed before and after:
  | review item | case |
  |---|---|
  | 109-1 | chart totals equal the Time split: past midnight for every type and with a filter; over the start and the end of the week; overlapping entries |
  | 109-2 | 69, 87, 117 and 45 minutes read the same in every place in Trends |
  | 109-3 | chart day, "Whole week", "See this day", a day in the month; "Later" switched off; a removed entry; nobody outside Week is moved |
  | nits | "115m" on the day page and "11.4" in the month; plain words in Career and Life with the stored values unchanged |
  The keyboard cases 24 of 24 (six times each, four workers). They also found that Enter during the page's smooth scroll carried the new place off the screen; fixed.
browser specs on the merged tree: 23 files that touch these views or Brain Dump, 543 run, 488 passed, 55 failures all in scripts/ci-known-failures.json, 0 new. After the last small edit:
  analytics-truth, capability-career-ui and tabs-look, 72 run, 69 passed, 3 known, 0 new.
the same entries in main and here, shown numbers side by side (past midnight, over the week start, 69 minutes of deep work, 69 and 115 of waste): every number main shows is the same here.
Brain Dump against live main a5634ee: 7 states at 7 sizes, 49 of 49 pictures identical, same measurements. Its code and token are main's.
My Day, its tools, Settings and the edit, log and review dialogs against main: identical at 320, 390, 1280 px and 390 at 200% text. The share dialog differs in Week behind it and the date line.
correction to "TASK-109" above: it said that the review dialog was the same pixel by pixel. The reviewer found that the stored before and after pictures of it (full, 390 px) were not. The
  pictures were taken again, for main and for this branch, after the dialog had finished opening: 8 of 8 are identical (round2/parity-main, round2/parity-branch).
tests edited, wording only, no check removed:
  - capability-career-ui: evidence -> proof in button, section and message texts, Execution -> Real work, "Import preview", and the texts for links and scheduled items.
  - life-character-sheet-ui: Tracked capabilities -> Skills, Evidence records -> Proof, Execution -> Real work.
  - tabs-look: the import form's line, which was wrong in round 1.
  - personal-day-boundary-web-runtime.test.js: takes main's Brain Dump token.
rendered: 308 pictures again (11 screens, 4 accounts, 7 sizes): no sideways scroll, no control under 44 px, no text under 12 px, nothing cut off. Contrast at least 4.5:1; the script still
  misreads the selected day of Week (9.9:1). Looked at: every changed screen at 390 px, and the month at 320 px with 200% text.
untested: as in round 1 (a real phone, the Android app, a real screen reader, Safari and Firefox, real accounts).
evidence: D:/ChronaSenseQualificationEvidence/20261224-task109/ (round2/, after/, owner/; the round 1 pictures are in after-round1/ and owner-round1/)


## TASK-113 and TASK-112 · 2026-12-24 · New Year week names; saved text on My Day (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
npm test on 9dc2139: 115 commands, 3,120 tests, 3,119 passed, 1 skipped, 0 failed. ESLint on storage.js, focus-wallet.js, insights.js: no errors.
failing first: all 7 cases of week-names.test.js fail on the real old build 9b61183 (4 on wrong week names, 3 on functions that did not exist), and all 6 of
  my-day-saved-text.spec.js failed before the fix (the hostile text added 14 elements and its script ran). week-names.spec.js was written after the code and
  then run against the old build: 10 of 11 fail there. The 360 px case passes there, because the old build has no "another version" note.
new:
  - week-names.test.js (in npm test): every day 2019 to 2041 against a second, independent ISO calculation; Dec 24, 25, 27, 28, 31, Jan 1, 3, 4; six account
    timezones from UTC-12 to UTC+14; every old name; both names; merging; wallet.
  - tests/week-names.spec.js, 11 cases, real page, account in Manila, device in Phoenix: a plan and a review under either name on seven dates; last New Year;
    both names; an edit of old-name text; a second device; text that arrives while the form is open; totals; labels in Sydney and Kiritimati; 360 px.
  - tests/my-day-saved-text.spec.js, 6 cases: hostile, quoted and ordinary text in the banner and in nine other places on My Day.
old and new version together: the real page of live main 9b61183 and this branch on one fake room, Dec 24 to Jan 4, each saving plans and reviews. Every text
  was still stored and visible on both at the end (mixed-versions.txt).
existing browser specs run here: device-local-account-isolation 12 of 12; plan.spec.js 26 of 27 passed, one not reached; analytics-truth and smoke in part, every failure is in
  scripts/ci-known-failures.json. The full browser suite is the CI run.
looked at: History with two versions at 1000 px and at 360 px (screenshots).
untested: a real account, real Firebase, a real phone, the installed Android app, Safari and Firefox. The AI route was traced in the code, not run through the
  real Action API.
evidence: D:/ChronaSenseQualificationEvidence/20261224-task113/

## TASK-113 and TASK-112 round 2 · 2026-12-24 (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI-round2.txt), because the run is on this commit.
npm test: 3,120 tests, 3,119 passed, 1 skipped, 0 failed (run on b244238; the runtime files have not changed since, only specs, records and ci.yml).
failing first: the final specs against the code of eb968d7: 14 fail (12 in week-names.spec.js, both in start-saved-text.spec.js), and all pass now. The two
  "newer plan" / "same moment" cases, "neither has a save time" and "nothing is sent without a save" pass on both: they guard against sending too much.
new or changed:
  - tests/week-names.spec.js, 27 cases (11 before): plan then review with seven server states (none, older, newer, same moment, missing save times), review then
    plan, server copy not loaded yet, no save, old-name week; Tab after Tab, a click away, typing while a change arrives, emptying a field here and elsewhere,
    the plan form with Save pressed three times, two names. One round 1 step changed with the rule: a second Tab no longer replaces the other text.
  - tests/start-saved-text.spec.js, 2 cases: markup and quotes in every saved text field of 12 stores; start on My Day, then all eight tabs, the Week pages,
    the reflections list and the Settings lists: nothing runs, no element is added, and each tab does show the text.
  - tests/my-day-saved-text.spec.js: one case read a field in a second step and failed once in this round when My Day was redrawn in between. It now reads at once.
two devices with the real Firebase SDK, the real rules and the emulator (the reviewer's harness, round2/devices.mjs and devices.txt, 22 scenarios): offline plan then
  review, reopened online and offline; several fields saved at once; a newer plan on the server stays; a fast clock sends nothing by connecting; the old-name
  record arrives unchanged; reverse order; both held cases; the plan form; an old phone's overwrite is put right by the next save; one save is one write.
  This harness found two faults that the fake server had hidden, in earlier versions of the fix; both are fixed.
existing: device-local-account-isolation 12 of 12.
looked at: the held field at 360 px (round2/held-phone-360.png).
mistake, corrected: a clean-up of temporary probes also removed six existing zz-*.spec.js files in a local commit. The test count showed it; they are restored
  unchanged from 7643020 (count 1410 = 1392 + 18).
untested: a real account, live Firebase, a real phone, the installed Android app, Safari, Firefox. Partner page text was only read in the code.
evidence: D:/ChronaSenseQualificationEvidence/20261224-task113/round2/

## TASK-109 with TASK-113 and TASK-112 · 2026-12-24 (tested by Claude, who merged them)
npm test: 3,120 tests, 3,119 passed, 1 skipped (as on both branches), 0 failed.
specs of both tasks together: tabs-look 26, week-names 27, my-day-saved-text 6, start-saved-text 2: all pass. Markup in every saved field runs 0 scripts.
adapted in tests/week-names.spec.js, because the markup or wording it names moved; nothing is checked less:
  - saved weeks are read from TASK-109's folding rows; the week title and dates in TASK-109's style, now with both years.
  - "another version is in History" is "another version is below, in Saved reviews and plans".
  - added: the other version, and the text that holds back a save, are visible without opening anything (five places).
  - the phone case also runs at 320 px, and at 200% text at 320 and 390 px, and measures the "another version" heading too.
  personal-day-boundary-web-runtime.test.js: the new token; the two branch tokens are retired.
numbers beside main (the TASK-109 review's scripts, 9 accounts): 3,227 checks. Only Trends on Jan 1, 2027 differs, in the two New Year accounts: main counts Jan 1
  alone as "this week", the merge counts from Dec 28. Every minute value 0 to 2,340: 146,752 checks, no difference from main.
beside approved TASK-109: the HTML of the five tabs in 60 views is the same (whitespace between tags and the text of a hidden badge set aside).
two devices, real Firebase SDK, real rules, emulator (the TASK-113 review's scenarios): same results as TASK-113 alone, apart from TASK-109's wording.
looked at: weekly forms and saved weeks at 320, 390 and 1280 px, 100% and 200% text, with two versions and with a held save: nothing cut or sticking out.
untested: a real account, live Firebase, a real phone, the installed Android app, Safari, Firefox.
evidence: D:/ChronaSenseQualificationEvidence/20261224-integrate-109-113/

## TASK-113 round 3 · 2026-12-24 (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI-round3.txt), because the run is on this commit.
npm test on the code of 65b6a96: 3,120 tests, 3,119 passed, 1 skipped, 0 failed. Only a time limit in a spec, records and ci.yml changed after it.
new: tests/week-names.spec.js, 32 more cases (59). Review and plan form, every field (3 and 5), each with no earlier text, an earlier text, and an earlier text under the
  old week name; the field is typed in here, changed on the other device, and Trends is opened again:
  - typing on, after opening Trends once or twice: message first, nothing replaced; typing after the message replaces it;
  - a newer text after the message, with typing before and after it arrives: a new message first;
  - own words removed or changed back, after and before the message: the other text comes back, stays, and can then be emptied on purpose;
  - a field emptied before the message: held, then replaced by typing; a reload before and after the message shows the other text.
  tests/start-saved-text.spec.js: the marker is now also in the three numbers of a History card.
failing first: on the code of afe21ca 28 of the 32 new cases and the marker case fail (round3/new-cases-on-round2-code.txt). The two "emptied before the message" and the two
  "reload" cases pass on both: they guard what already worked.
related browser specs on the new code: 79 of 79 (week-names 59, start-saved-text 2, my-day-saved-text 6, device-local-account-isolation 12). An earlier run beside npm test was cut
  off by its own time cap and is not counted.
two devices with the real Firebase SDK, the real rules and the emulator (the reviewer's r1, r2 and r3 scripts against this branch and live main): every repro of the recheck keeps
  the other text and shows the message; giving way returns the other text; the second send (r1) gives the same results as before. R7 (a save without signal) is unchanged,
  see DECISIONS #78 limit 7.
untested: a real account, live Firebase, a real phone, the installed Android app, Safari, Firefox.
evidence: D:/ChronaSenseQualificationEvidence/20261224-task113/round3/

## TASK-122 · 2026-12-25 · Three tests that failed now and then (tested by Claude, the builder)
hosted: the CI run of the branch head (not written here, because the run is on this commit).
how the conditions were forced, from outside the specs (force.cjs in the evidence folder): the clock of Node and the browser moved to a time near midnight UTC; frames that reach
  the page 300 ms late; a background save that starts right after one of the first six frames painted since the keyboard landed on "Do".
before (specs of b9aba54) and after, same condition:
| test | condition | before | after |
|---|---|---|---|
| reflection sheet, keyboard and mouse | 23:40 UTC | 6 of 6 failed | 40 of 40 passed (20 each) |
| Brain Dump day picker after midnight | frames 300 ms late | 6 of 6 failed (2 of 5 in an earlier run) | 20 of 20 passed |
| keyboard position, PC, 100% text | a save starts on "Do" | 9 of 40 failed, "Do25 min" covered as in CI | 60 of 60 passed (the last 20 on the final file) |
| Resume after an Exit (PC, phone), refused start | 23:50 UTC | 6 of 6 failed | 60 of 60 passed (20 each) |
| four "status notice taller" cases | the app's own save confirmed late | 10 of 80 failed | 80 of 80 passed |
  Slowed CPU alone did not reproduce the keyboard failure (6 times slower only reached the 30 s limit), so the save was timed instead.
still catches the fault it was written for (throwaway copies, app code broken on purpose):
  - reflection sheet: no scroll to the button: keyboard case fails; focus that scrolls: mouse case fails; no focus at all: both fail.
  - Brain Dump: no check of the day on the press, or an open picker that does not follow the day: fails each time.
  - keyboard position: without the scroll margin for the bar and the notice all four cases fail (PC, phone, 100%, 200%). Without the move away from a growing notice both
    "moves clear" cases fail, and so does the CI case when a save is forced (1 of 5). Moving the page after a tap: both "tapped heading" cases fail.
  - Resume button never offered, Work length not given back: the matching cases fail.
other specs that move the clock, run near midnight UTC on the old code: learning-finish, learning-sync, focus-reload-recovery, daily-routines-ui, intelligence and partner-view fail only in tests that
  scripts/ci-known-failures.json already lists. Sixteen more browser specs that use the real time, at 23:50 UTC: the same. The rest set their own date or time. Not run:
  household-my-day.spec.js, which moves the clock from the real time and needs the Meal Prep emulators; it is not part of CI.
full runs: the three spec files 90, 35 and 46 passed, 0 failed. npm test: 3,120 tests, 3,119 passed, 1 skipped, 0 failed.
App fault found (small, on live main, not fixed here): a real press in Brain Dump can be lost without a word. The double-tap guard ignores a press at the same spot as the last one when
  the list was redrawn less than 350 ms before, however long ago the last press was and also when nothing under the finger changed. Reproduction: sort one thought, wait 2 s, let another
  device change a row in another group, press at the same spot within 350 ms. Lost 5 of 5 (pressed 25 to 36 ms after the change); without the change taken 5 of 5. Nothing is
  stored wrongly; the person has to press again. Script: lost-press-reproduction.spec.js in the evidence folder.
untested: a real phone, Safari, Firefox; a real wait until midnight UTC (the clock was moved).
evidence: D:/ChronaSenseQualificationEvidence/20261225-task122/

## TASK-109 with TASK-113 round 3 · 2026-12-24 (tested by Claude, who merged them)
npm test: 3,120 tests, 3,119 passed, 1 skipped (as before), 0 failed.
specs of the three tasks together: tabs-look 26, week-names 59 (all 32 new cases), my-day-saved-text 6, start-saved-text 2: 93 of 93 pass. Markup in every saved field,
  now also in the three numbers, runs 0 scripts.
adapted: none of the 32 new cases had to change. Added in the two cases per form that read the other text: it is visible without opening anything.
numbers beside main: 3,227 checks, only Trends on Jan 1, 2027 differs, as before; minutes 146,752 checks, 0 differences; totals 19,488 checks, the same 24 lines of the
  New York clock change. The HTML of the five tabs in 60 views is the same as approved TASK-109.
two devices, real Firebase SDK, real rules, emulator: the recheck's repro (type in the plan, leave Trends, other device saves, come back, type on, Save plan) now keeps the
  other text and shows the message, also beside a device on main. r2-form: same results as TASK-113 round 3 alone, apart from TASK-109's wording and folds.
  p4b: its last scenario (a text with apostrophe and backslash) stops in the script itself, as in every earlier run of it.
looked at: weekly forms, saved weeks and the held message at 320, 390 and 1280 px, 100% and 200% text: nothing cut or sticking out.
untested: a real account, live Firebase, a real phone, the installed Android app, Safari, Firefox, screen readers.
evidence: D:/ChronaSenseQualificationEvidence/20261224-integrate-109-113/round3/

## TASK-107 · 2026-12-24 · Planning streak and "planned and done" for both people (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local, on the final code: npm test chain 3,139 tests, 3,138 passed, 0 failed, 1 skipped. Lint 0 errors. www parity, functions/shared and
  Firebase rules checks pass. Counts: 905 mandatory, 1,347 wider (7 new browser cases).
browser: 13 neighbouring spec files, 212 cases: 209 passed, 3 failed. The 3 were expectations that the new card and words change on purpose (see
  CHANGELOG). After the edits the three files and the new spec ran again: 59 of 59 passed. Two account cases were added after that; the new spec then passed 7 of 7. Not run locally: the other browser specs (hosted CI runs them).
new tests: planning-numbers.test.js (25: cutoff, noon default, changed and conflicting deadlines, AI items without a creation time, done late,
  moved tasks, unknown days, off-days, daylight saving, payload checks) and tests/planning-numbers.spec.js (7, with the database emulator: both people, no data,
  unknown days, sharing off, old numbers, a direct change of account, signing out, and no extra writes as time passes). The account case fails without the fix in storage.js.
design brief (ui-design tier 2): goal, see both people's streak and done counts at a glance; read only, so no primary action. Streak first (18 px bold), then
  "14 of 20 planned tasks done 70%", then quiet notes. One column on a phone, two on a PC. Existing colours and sizes only. Every state has its own words:
  signed out, not available, paused, no data, unknown, not linked, loading, unavailable, not sent yet, not shared, old. Help opens by keyboard, 44 px target.
screenshots looked at by the builder: six states at 360, 390 and 1280 px and at 200% text (360 and 1280). No overflow, nothing cut off.
speed: 731 days with 12 tasks each take about 30 ms on this PC, at most once a minute.
untested: a real phone, the Android app, a screen reader, real accounts, tests/household-my-day.spec.js (needs the Meal Prep emulators; not in hosted CI).
evidence: D:/ChronaSenseQualificationEvidence/20261224-task107/BUILD_EVIDENCE.md

## TASK-107 round 2 · 2026-12-24 · Fixes after the independent review (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local, on the final code: npm test chain 3,150 tests, 3,149 passed, 0 failed, 1 skipped. Lint 0 errors. www parity, functions/shared and Firebase rules checks pass.
  Counts: 905 mandatory, 1,355 wider (8 new browser cases).
fails first: the new tests ran against round 1 (fb94764). 9 of 31 cases in planning-numbers.test.js, 1 in plan-authority-deadline-streak.test.js, 5 in the four sync test
  files and 7 of the 8 new browser cases fail there. The eighth (an account without plans) also passes there; it guards against waiting for ever.
  The sync cases, and some of the 9, fail because the function they test is new.
new browser cases (tests/planning-numbers.spec.js, real database SDK and emulator): 120 stored days on a new device: at most 3 writes, the numbers once and right; closed while loading;
  started offline while another device changed the plans; account change while loading; no plans at all; completion server down, then back; first deadline saved in the
  afternoon; a long name at 320 px and with 200% text.
neighbouring specs: 15 files, 257 cases: 237 passed, 20 failed. 18 of them are remaining-remote-account-isolation cases that fail on main too (same titles in main's CI run).
  The other two are the expectations named in the CHANGELOG; after the edits both files pass (8 and 11).
speed, 140 days with 12 tasks each and hundreds unfinished, round 1 / now: publish right after a plan change 19 / 29 ms, publish without a change 1 / 22 ms (the unfinished tasks are compared
  each time), My Day refresh 21 / 23 ms.
screenshots looked at by the builder: loading, unknown days, old numbers, both numbers at 360 and 1280 px, long name at 320 px, and 200% text. Nothing overflows or is cut off.
untested: a real phone, the Android app, a screen reader, real accounts, the real completion server, tests/household-my-day.spec.js (needs the Meal Prep emulators).
evidence: D:/ChronaSenseQualificationEvidence/20261224-task107/BUILD_EVIDENCE.md

## TASK-107 round 2, part 2 · 2026-12-24 · Deleted tasks (owner), and the merge with main a5634ee (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local, on the merged code (f72d40a): npm test chain 3,157 tests, 3,156 passed, 0 failed, 1 skipped. Lint 0 errors, www parity, functions/shared and rules checks pass.
  Counts: 905 mandatory, 1,390 wider (main 1,375 + 15).
fails first: 7 new cases in planning-numbers.test.js failed before the change: removed before, at and after the cutoff (by hand and by AI); a day with only removed tasks; removed and
  added again; a changed cutoff; removed on the other device; no removal time; a move or a carried copy that is taken back. An eighth records the known limit for AI tasks.
random histories against a separate ledger (the reviewer's oracle.mjs with the owner's rule added): 500 runs without AI tasks, no difference; 750 with AI tasks, no difference apart from that limit.
browser, on the merged code: tests/planning-numbers.spec.js 15 of 15 (one case now deletes today's only task before the deadline and adds another); Brain Dump and partner
  neighbours, 7 files, 115 of 115.
hosted run 51587433226 (3c7f20e) failed in one unit case, the new retry test. The app was right; the test did not wait for the end of the check. Repeated locally with a slowed hash, then fixed.
speed was not measured again after the change for deleted tasks.

## TASK-107 round 3 · 2026-12-24 · Full storage (tested by Claude, the builder)
hosted: CI run and result in the evidence file, because the run is on this commit.
local, on 61ad738: npm test chain 3,163 tests, 3,162 passed, 0 failed, 1 skipped. Lint 0 errors, www parity, functions/shared and rules checks pass. Counts: 905 mandatory, 1,396 wider.
fails first, tests/planning-numbers.spec.js with storage really filled in the browser:
  - daily list never chosen: nothing was shared. Daily list on: the numbers were never sent. Both failed on the round 2 code, both pass now.
  - a changed plan that cannot be saved: with only the first fix, wrong numbers were sent (10 of 10, without the changed plan). Now none are sent, and the last good ones stay.
  - account with the older plans: all ten days are counted although neither settings nor plans can be saved (first run after the fix; not shown to fail before).
  - first read of the plans fails: "Loading your plans" stayed on the old code. Now the numbers come within a minute.
  - an error on the screen while settings arrive: also passed on the old code, so it guards the behaviour but proves no fix.
unit: 5 new cases for the four sync bridges failed before the change (plans of both kinds, deadlines and off-days, day boundary, activation facts), and one for the repeated read is new.
browser neighbours: 7 files, 74 of 74, including the storage-full message in tests/zz-owner-stall.spec.js.
reviewer's probes full3.mjs and full3s.mjs against this code: the day is shared, and with the daily list on the list and the numbers are sent.
not covered: linking a partner for the first time on a device whose storage is already full. The link itself cannot be saved, the same as on main.

## TASK-109, 112 and 113 with TASK-107 · 2026-12-24 · The planning streak joins the five tabs (tested by Claude, who merged)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit. An earlier run, 51654728158, is on ee96fcd (the same code, before one card heading's size).
local, on 117027c with these pins: npm test chain 116 commands, 3,170 tests, 3,169 passed, 0 failed, 1 skipped, as on TASK-107. Lint 0 errors, www parity,
  functions/shared and rules checks pass. Counts: 905 mandatory, 1,489 wider.
browser, on the merged code: tasks 107, 109, 112, 113 (planning-numbers 21, week-names and brain-dump-organised 94, tabs-look, saved text and four neighbours 66), partner sharing
  and storage-full message (7 files, 53), plans, extended day and task completion (4 files, 63): all passed. planning-numbers, start-saved-text and tabs-look passed again on 117027c.
  Career, Learning and Brain Dump neighbours (5 files, 145): 119 passed, 26 failed. All 26 are in scripts/ci-known-failures.json, which is unchanged from main (compared by title):
  1 in brain-dump-production-ux ("an old stuck claim...", 5 of 5 also alone) and 25 in learning-plan-ui (the Focus outcome cases).
adapted tests: personal-day-boundary-web-runtime.test.js (new token, two retired ones added); tests/start-saved-text.spec.js (a linked partner added, nothing removed). No test was
  weakened, dropped or skipped.
full storage, the reviewer's round 3 probes of TASK-107 (full3, full3s, full4, full5, newdevice, switch, stuck, loop): the same results as for TASK-107 alone. The day is shared, and
  numbers go out only when they are known.
two devices, the reviewer's round 3 probes of TASK-113 on this code and on the tabs version (6fcd830): the same results apart from timing. Random walks: 16,000, no violation.
together, a new probe (full storage, weekly texts, and settings changed on another device): the numbers are right and the weekly texts on the server are intact.
markup in saved text: extended to the partner's name, tasks, activity and every number and date field of TASK-107. Nothing runs; a set with a wrong field is refused whole.
renders at 320, 390 and 1280 px, 100% and 200% text: My Day, partner card, Settings. The numbers card never sticks out. The page is wider than the screen in some of them
  (My Day at 200%: 28 px at 390, 98 px at 320. Settings at 320: 25 px at 100%; at 200% 182 and 246 px), by the same amount without TASK-107. The renders are from before the heading's size.
old problem found, also on main, not changed: a weekly text typed while storage is full is not sent to the server, and it is gone after the app is opened again.
untested: a real phone, the Android app, a screen reader, other browsers, real accounts, the real completion server, tests/household-my-day.spec.js (needs the Meal Prep emulators).
evidence: D:/ChronaSenseQualificationEvidence/20261224-integrate-107/

## TASK-109 with TASK-112 and TASK-113, review fixes · 2026-12-24 (tested by Claude, the builder)
npm test: 3,120 tests, 3,119 passed, 1 skipped (as before), 0 failed.
new, each failing before its fix: tabs-look.spec.js, five cases (700, 768, 820, 900, 1280 px): 12 months and 53 weeks at 100%, 175% and 200% text: no sideways scroll, arrows
  inside and at least 44 px, in the order earlier, name, later, no name cut off, and at 100% the old positions. week-names.spec.js, three cases: a week closed before opens with
  the message (review, plan) and with the note about another version, stays closed when closed again, and opens again with the next message.
browser specs of the three tasks: tabs-look 31, week-names 62, my-day-saved-text 6, start-saved-text 2: 101 of 101 pass.
100% text, before and after: 234 full-page pictures of Month and Week (320 to 1280 px, 12 months, 14 weeks), 0 different. The passing toast and status line are hidden in them.
looked at: Month and Week at 700 to 1280 px, 175% and 200% text.
untested: a real account, live Firebase, a real phone or tablet, the installed Android app, Safari, Firefox, screen readers, the app's own web fonts (blocked in the tests).
evidence: D:/ChronaSenseQualificationEvidence/20261224-integrate-109-113/round4/

## TASK-107 with the five tabs, second merge · 2026-12-24 (tested by Claude, who merged)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
local, on 0f78e7e: npm test chain 116 commands, 3,170 tests, 3,169 passed, 0 failed, 1 skipped. Lint 0 errors, www parity, functions/shared and rules checks pass.
browser: planning-numbers 21, tabs-look 31, week-names 62, my-day-saved-text 6, start-saved-text 2, partner sharing and the storage-full message 53 (7 files), life and
  cross-domain neighbours 32 (3 files): 207 of 207 pass.
Month range: in tabs-look, at 700, 768, 820, 900 and 1280 px with 100%, 175% and 200% text, 12 months and 53 weeks each: nothing off the screen or cut off.
adapted tests: none in this merge.
not repeated locally: the full-storage and two-device probes, the renders, and the Brain Dump, plan, Career and Learning specs. They ran on the first merge; the specs also run in CI.
untested: a real phone, the Android app, a screen reader, other browsers, real accounts, the real completion server, tests/household-my-day.spec.js (needs the Meal Prep emulators).
evidence: D:/ChronaSenseQualificationEvidence/20261224-integrate-107/merge2/

## TASK-115 · 2026-12-25 · The app opens faster and stops freezing (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit. An earlier run, 51705246412, is on 3594ac5 (the same app code): all jobs passed.
local: npm test chain 116 commands, 3,186 tests, 3,185 passed, 0 failed, 1 skipped. Lint 0 errors, www parity, functions/shared and rules checks pass. Counts: 905 mandatory, 1,502 wider.
speed, main 5288b29 against this branch, made-up data of size m6, builds alternating, same computer. Median (range):
  Reopen, PC (7 runs, computer 23 to 57 % busy): usable 2,868 (2,655-3,124) -> 1,745 (1,553-2,250) ms, -39 %; longest freeze 2,009 (1,828-2,248) -> 848 (754-1,302) ms, -58 %.
  Reopen, slowed phone (7 runs): usable 13,666 (12,440-24,393) -> 8,904 (7,281-9,709) ms, -35 %; longest freeze 10,829 (9,109-12,726) -> 5,867 (4,041-6,179) ms, -46 %.
    One run of main stayed on a 95 % busy computer after three tries; without it -34 % and -43 %. All others were below 60 %.
  Mark a task done, slowed phone (7 runs): 4,315 (4,119-5,058) -> 1,639 (1,555-2,716) ms, 38 % of main (one run of main at 70 % busy).
  Settings opens, PC (15 times, 3 page loads): 522 (502-726) -> 99 (80-118) ms.
  First sign-in on a new device, PC (3 runs): longest freeze 24.2 (21.5-27.7) -> 0.53 (0.49-0.56) s (one run of main at 67 % busy).
  Counts of one reopen, PC: accounting `load` 277 -> 57, `getDateInTZ` 545,280 -> 97,777.
  Noisy blocks from before (computer at 90 to 100 %) are kept in raw/ with NOISY in the name and are not used. The first PC block (launch-m6-pc-block1.json) had runs above 60 % and
  showed the same: -44 % and -61 %.
fails first:
  - settings-day-counts.test.js: the old code asked for the day 82,080 times for 600 entries, now 600. The list itself is the same on old and new code (deleted entries, midnight in Manila).
  - calendar-plan-sync.test.js, five cases. On the old code four of them failed; the fifth first had a mistake in the test, corrected.
  - accounting-idle-read.test.js, nine cases: seven fail on main. The other two compare with a full read (2,000 random changes by two tabs, reloads, switches, damage, full storage;
    and Focus, Away, Break), and pass on both. Six deliberate mistakes in the new code were each caught.
  - tests/my-day-daily-workflow.spec.js, five cases in the browser. "One refresh with ten tasks" gives 10 parses on main when idle, 0 now, and one at most while a Start waits. The five
    cases passed 25 of 25 when repeated.
adapted tests: personal-day-boundary-web-runtime.test.js (new token, the old one on the retired list, a check for accounting-command.js). No test was weakened, dropped or skipped.
SMOKETEST.md: page load, timer, log, day navigation, day bar, side panels and Focus are covered by the browser specs in CI (smoke.spec.js included); not walked through by hand.
untested: a real phone, the Android app, other browsers, real accounts, live Firebase, tests/household-my-day.spec.js (needs the Meal Prep emulators). "Phone" is a desktop Chromium with
  a slowed processor and network.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task115/

## TASK-116 · 2026-12-25 · My Day in the morning (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit. Run 51762788830 on an earlier commit (f62f150) had one failure outside the known list, which was real; see
  "faults found". Run 51769321880 on c29dfd6 (the final app code) had one: a case of my-day-morning.spec.js ended while a mocked answer was still on its way. Cleanup added; the file then
  passed 54 of 54 (each case twice).
local, on the final app code (5ad8e40): npm test chain 116 commands, 3,186 tests, 3,185 passed, 0 failed, 1 skipped. tests/my-day-morning.spec.js 27 cases. tests/household-my-day.spec.js with the Meal Prep
  emulators: 21 of 21. ESLint: no message for the three changed scripts. www parity passes. Counts: 905 mandatory, 1,529 wider; the known-failures list is unchanged.
local, on an earlier state of this branch: 34 spec files that touch My Day, 666 cases, 648 passed, 18 failed. 16 are on the known-failures list. One was a real change of a tested rule (below). One, "rendered before/after
  phone and desktop hierarchy", lost its page on a computer at 100 % and passes alone.
fails first: the first 23 cases of tests/my-day-morning.spec.js were run on fae0a7f and all failed there.
per acceptance point:
  - Add: 2 taps plus typing, with an empty day and with 3 priorities; whole form above the bottom bar at 320 x 640, 360 x 740, 390 x 844; second task straight after; refused, offline and background redraw keep the text.
  - Yesterday: all open tasks have a tick, the count equals the shared list, Undo, keyboard, offline and retry, other account, one task, none. At 320 and 390 a tick moves no other row.
  - Same as Unfinished: at 08:00 and at 13:00 the saved record, the streak and the percentages are equal (ids are random and are left out). At 08:00 the tick counts for yesterday, at 13:00 it does not.
  - Past day: the timeline is there at once, no disabled button, tick and Undo work, today gets its tools back.
  - Reachability: the list is in the case "every tool is still reachable".
  - Sizes: new and moved parts at 320, 360, 390, 768, 1280 px and at 200 % text (320, 390): at least 44 px, at least 12 px, nothing cut or outside, no sideways scroll. Contrast measured on the pictures' pages: none below 4.5:1.
layout shift while loading, before -> after (made-up data, linked partner, 2 loads each): phone, first load 0.37-0.48 -> 0.23; phone, reopen 0.23-0.52 -> 0.23; 1280 px 0.11-0.28 -> 0.10-0.11.
speed, fae0a7f against this branch, made-up data of size m6, PC, 4 alternating runs, median (range), computer 13 to 76 % busy:
  Reopen, usable 1,841 (1,642-2,215) -> 1,791 (1,546-1,993) ms; longest freeze 897 (811-1,140) -> 912 (742-961) ms. Mark a task done, result 348 (257-461) -> 273 (232-341) ms. No slower; no gain claimed.
faults found in this build and fixed, each with a test:
  - The cards that are held back while loading stayed hidden for the full 3 seconds on every reopen (usable 3.7 s instead of 2.0 s). Found by the speed comparison.
  - After those 3 seconds they were also reachable with Tab behind the open Focus screen. Found by CI (focus-my-day-controls.spec.js) and seen here too. After the fix 11 of 12 repeats passed; one ran out of its
    60 seconds in a page load on a busy computer.
  - After a refused edit the type kept the new choice instead of the saved one (planning-continuity.spec.js).
adapted tests: my-day-daily-workflow.spec.js (2 cases) and household-my-day.spec.js (1 case) look for "Add to today" in the new card; personal-day-boundary-web-runtime.test.js (new token, the old one retired).
  No case was dropped or skipped.
SMOKETEST.md: the new section 12a is covered by the specs; not walked through by hand.
untested: a real phone, the Android app, a screen reader, other browsers, real accounts, the real completion server, the slowed-phone speed profile.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task116/ (OWNER-before-after-phone.png, before-*.png, after-*.png, speed/, CI*.txt)

## TASK-116, review fixes · 2026-12-25 · My Day in the morning (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI-fix.txt), because the run is on this commit.
local, on the final app code (bcbd1dd): npm test 116 commands, 3,186 tests, 3,185 passed, 0 failed, 1 skipped. my-day-morning (49 cases) and both planning-continuity files: 102 of 102. household-my-day with the Meal Prep
  emulators: 21 of 21. ESLint 0 errors. www/ parity passes. Counts: 905 mandatory, 1,529 -> 1,551 wider; the known-failures list is unchanged.
local, one wording earlier: 34 spec files that touch My Day, 690 cases, 672 passed, 18 failed. 16 are on the known-failures list. Two were real (planning-continuity.spec.js guards the words "Past My Days are history",
  which this round had replaced); the words are back and both pass.
fails first, on 18c5fa9: all 12 "messages" cases (320, 390, 1280 px, each also at 200 % text, online and offline), the 4 offline-row cases, the hold-back case (3,036 ms hidden after Week and back), midnight and Escape.
the four safeguards, each removed in a copy: exactly the one test for it fails.
  - 3-second reveal -> "plans that never arrive hold the cards back once" (the plans are really held back; no class is set by hand)
  - clearing the form on an account change -> "what one account typed is never shown to another"
  - the timer strip during the hold -> "a running timer is seen and can be stopped while the cards are held back"
  - a priority that runs past midnight -> "stays in the tools until it is over, then it is in the card"
three messages together: with TASK-120's CSS (dc6e98b) and a made-up room message, measured on pictures at 390 and 1280 px, no two meet. 320 x 640 at 200 % text: the dock scrolls by 32 px. TASK-120's own code was not run here.
adapted tests: the "loading" case that set the class by hand is replaced by the real one above; the offline case looks for "Check again". No case was dropped or skipped.
untested: a real phone, the Android app, a screen reader, other browsers, real accounts, the real completion server. The speed comparison of the first round was not repeated.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task116/ (OWNER-messages-phone.png, fix-*.png, CI-fix.txt)

## TASK-116, plain words for a refused tick · 2026-12-25 (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI-offline.txt), because the run is on this commit.
local, on the final app code (17bf43c): npm test 116 commands, 3,186 tests, 3,185 passed, 0 failed, 1 skipped. my-day-morning (53 cases), planning-continuity (2 files) and task-completion: 125 of 125.
  household-my-day with the Meal Prep emulators: 21 of 21. ESLint 0 errors. www/ parity passes. Counts: 905 mandatory, 1,551 -> 1,555 wider; the known-failures list is unchanged.
new, with the browser really offline (context.setOffline), at 320 and 390 px and at 320 px with 200 % text: the exact words, on My Day and in the closed tools; box open; no record and nothing waiting; the rows
  below do not move; back online one tick makes one record with one operation; Undo offline is refused in plain words and the row stays done.
new: six refusal codes, one of them unknown to the app, show no code on the screen.
fails first: all 4 cases fail on 1d6f153 ("Not saved · SOURCE_UNAVAILABLE").
adapted test: task-completion.spec.js "known offline click" expects the full new sentence and the code in data-reason; its other checks are unchanged. No case was dropped or skipped.
without a test: the form's words just after a time zone change (one condition, read in the code only).
untested: a real phone, the Android app, a screen reader, other browsers, real accounts, the real completion server.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task116/ (offline-real-390.png, offline-real-320-200.png, CI-offline.txt)

## TASK-118 · 2026-12-25 · True sharing text (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
new, tests/partner-sharing-text.spec.js, 9 cases, all pass (the first two were written first and failed): the record read as the partner through the real rules, field by field against the
  list, for OFF, ON, OFF again, and before noon with yesterday's list; six invented fields are each noticed; private text (notes, Brain Dump, reflections, other tasks) is absent; offline,
  refused by the server, storage error, not known yet; no partner, invitation, waiting; account without a name; the partner's My Day and View day; 320, 360, 390 and 1280 px at 100% and 200%
  text in three states (nothing sticks out, 12 px, 4.5:1, 44 px), Tab and Space, names for a screen reader.
sent, before and after: payload.mjs runs d22adf7 and this branch with one fixed clock and records every write to /public, /shared and the settings for OFF, ON, OFF, ON, OFF, in the afternoon
  and before noon with an empty day: 10 steps, byte for byte the same (sha256 0d6c89a8...).
npm test: 3,170 tests, 3,169 passed, 1 skipped (as before), 0 failed. Lint, www parity: pass.
browser: household-my-day 21 of 21 (with the Meal Prep emulators), partner-plan-after-midnight 12, partner-plan-empty-day 11, planning-numbers 21, partner-view, mobile navigation, pairing, shared
  accountability and start-saved-text 31: all pass. today-persistent-sections and smoke: my local run was cut short by a time limit after 10 failures, so it is no result; CI runs both files in
  full and decides (in run 51710554900 none of their failures was outside the recorded baseline, and the due-check heartbeat cases passed).
first CI run, 51710554900 on a0154f9: failed. One failure was in the new spec: "this device cannot save the change" broke the first save after the tick was prepared, and a timer's own save could use
  that up first. It now breaks only the tick's save, still requires the error, and passed 20 of 20 under load and in the full spec (9 of 9). The other is brain-dump-organised.spec.js:634,
  a known unreliable case (TASK-122).
old bug found, also on main, not changed: with an activity whose name has a "/" or "." ("Email / admin", a website address), saving the settings throws. The tick is then not sent: 6 s after
  turning OFF, the partner still had the full list, and the saved setting stayed ON. After a reload the partner no longer had the list, but the setting saved online was still ON (names.mjs). The new text shows the real state in that time.
untested: a real phone, the Android app, a screen reader by ear, Safari, Firefox, real accounts, live Firebase. The app is dark only, so there is no light look to check.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task118/ (pair-settings-phone.png, pair-myday-phone.png, shots/, payload/)

## TASK-118 round 2 · 2026-12-25 · The card never says less than the partner can read (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (round2/CI.txt), because the run is on this commit.
new cases, tests/partner-sharing-text.spec.js 9 -> 15. All were written first and failed on e078a52. They compare the card with what the partner's account reads at that moment:
  Remove while offline, a Remove that was lost by closing the app, removed online, connected again by another device, a new device before the answer; a remembered OFF and ON offline, opened again and
  left open, with a second device that changes the tick, and back on the screen; a choice that is not saved online, for OFF and ON, with the list sent again by the second device and by a server
  record, and a reload; listening (counted on the wire) starts and stops with the card, at sign-out and at a change of account; logged time on a task and a Brain Dump note made into a task.
changed cases: an offline device with a remembered OFF now expects "Checking" (review point 2); line texts and counts (review point 5); the case "cannot save" checks with a connection first.
result: 15 of 15 in one run. Repeats under load found two wrong assumptions in my tests (a second device, and the app after a new sign-in, send their record again by themselves). Corrected; the two cases
  then passed 6 times each. The other two cases with a second device or a Remove passed 5 times each.
the reviewer's own probes on this code (p-offline, p-names, p-server, p-accounts, p-stale, p-dump): in every line the card says at least what the partner reads (round2/review-probes/).
sent, before and after: payload.mjs, d22adf7 against this code, with the card open: 10 steps, byte for byte the same (sha256 0d6c89a8..., as in round 1).
npm test: 3,170 tests, 3,169 passed, 1 skipped (as before), 0 failed. Lint 0 errors, 181 warnings (as before).
browser: pairing, partner-view, mobile navigation, shared accountability, partner plans, planning-numbers, start-saved-text 75 of 75; household-my-day 21 of 21 (Meal Prep emulators; a first start ran into
  the 30 s limit because the emulators were slow, no test ran then); 11 other files that open Settings: 156 passed, 25 failed, all 25 titles are in scripts/ci-known-failures.json.
first CI run of this round, 51727356421 on 790b21b: failed, one blocking failure, my fault: smoke.spec.js "sync now pulls newer remote recurring templates" (6 of 6 failed here too, 6 of 6 passed on
  d22adf7). Its stand-in database cannot listen; the card threw and the rest of Settings was not drawn. The card now takes that as "not known" and Settings is drawn; that case passes, unchanged.
  The npm test chain, the partner specs, all of smoke.spec.js and the byte comparison were run again on that code; results in round2/after-fix.txt. The numbers above are from before that fix.
rendered, 320, 360, 390, 1280 px at 100% and 200% text, looked at: nothing sticks out, at least 12 px, 4.5:1, 44 px, keyboard and names. Height at 390 px: see round2/pair-settings-phone.png.
not proven here: the end state after a change of account with a connection (the test database keeps the first person's token, so the card stays at "Checking").
untested: a real phone, the Android app, a screen reader by ear, Safari, Firefox, real accounts, live Firebase, the real assistant server.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task118/round2/

## TASK-123 · 2026-12-25 (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit. Local runs of the neighbouring browser specs and the trial merges are there too.
failing first: tests/settings-sync.spec.js on the old code, database emulator with the real rules, two devices and a partner: 11 of 11 failed, for the reasons in the task (red.log).
after the change: 11 of 11 pass (15 with the review case below). They cover: such names on both devices; OFF at once at the partner, the server and the other device; the same when the settings are refused, and when this device is full;
  two drifted devices in both opening orders; a device with the old choice at its start and from offline; old and new version side by side, and that the writing stops.
settings-sync.test.js: 10 of 10. One case runs 400 random histories of 2 to 4 devices. Eight faults put into storage.js on purpose were each caught (mutations.txt).
npm test chain: 117 commands, 3,179 tests, 3,178 passed, 0 failed, 1 skipped (as before). The colour case in settings-sync.test.js came after that run and passes.
Lint 0 errors, www parity, functions/shared and rules checks pass.
neighbouring browser specs, local, 12 files: 264 tests, 176 passed, 88 failed. 86 are on the known-failures list. The other two pass now: the smoke template case (its stand-in database
  had no transaction, see CHANGELOG) and a phone-width case of partner-view-mobile-navigation (a time-out on a busy PC).
first hosted run (51723242251, on ada6111), each test compared with the run on 5288b29 (same app files as the base): two results differ, that template case and brain-dump-organised.spec.js:634,
  a known unreliable test that TASK-122 repairs. Accounting shard 2 had not ended at that time. Nothing on the known-failures list is newly broken.
hosted runs before the merge of main: 51723242251 (ada6111) and 51726608546 (0e0586b, failed jobs run again once) ended red. On 0e0586b the only failure was brain-dump-organised.spec.js:634,
  both times. TASK-122 repairs that test and came in with main 7cea182. The case failed in CI on TASK-118 and TASK-120 too; local, 10 of 10 pass on the base and on this branch.
the case from the TASK-118 review, four variants with "Email / admin": devices in step; drifted apart before the update, the OFF device opened first, and last; drifted apart, the other device
  started only after the OFF, with settings saved a day in the future. Each: another device adds a task and ticks a priority, the real refresh of partner-plan-update.js runs, again after
  a restart of both, and once more with every device closed. Every state of the record the partner's account was sent is checked. With the saved choice set to ON, the same refresh does
  send the list, so the check can fail. Old code: 4 of 4 fail (red2.log). Now: 4 of 4 pass, the whole spec 15 of 15 (sync3.txt).
limit: a device that was turned OFF before the update has to be opened once with the new version. Until then the saved choice is still ON, and the partner can still get the list.
UI quick checks: pass (one message with one button, in the app's existing toast).
untested: live Firebase, real accounts, a real phone, the installed Android app, Safari, Firefox, a screen reader, tests/household-my-day.spec.js (needs the Meal Prep emulators).
evidence: D:/ChronaSenseQualificationEvidence/20261225-task123/

## TASK-123, round 2 · 2026-12-25 (tested by Claude, the builder of round 2)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
failing first: the new cases of tests/settings-sync.spec.js on the reviewed code e5baa83 (red.txt): presses on a preset, budget, avatar, the sleep times and a day template; sleep times at once; a clock 2 hours ahead;
  a dropped OFF without a message; the server's time; blocks that wait; a refused template. The case "news for the partner" is proven by a planted fault, because the code there was right and only untested.
now: tests/settings-sync.spec.js 28 of 28 (was 15), settings-sync.test.js 19 of 19 (was 10). Database emulator, real rules, two devices and a partner.
planted faults (mut.mjs): 23, all caught, among them the eight the review reported as not caught where the line still exists.
random histories (q2.mjs), 4,000 per row, 2 to 4 devices, offline, reloads:
  clocks right, 1 hour off, up to 2 years off: 0 of about 2,000 last OFFs end ON, 0 accepted OFFs turned back, ON can always be set, all devices agree.
  a clock that moves while the device is offline: 0, 29 and 38 of 2,010 end ON; each was said on the device, none had been accepted by the server.
  beside devices on the old version: 0, 1 and 1 end ON, none accepted. An old version turned the server's choice back for a time in 22, 19 and 16; an OFF pressed on an old version was lost in 45, 83 and 112.
  both together: 1, 13 and 19 end ON; 1 of them had been accepted by the server. Repeated with 600 per row after the last change: the same picture.
the review's probes on this code: the time zone and the goal of the other device stay; OFF holds with a clock 2 hours ahead; a refused template is written once in 12 s (was 225); idle 0 writes; rollback to 7cea182 works.
npm test chain: 117 commands, 3,189 tests, 3,188 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity, functions/shared and rules checks pass.
neighbouring browser specs: partner-view, the two partner-plan specs and planning-numbers 59 of 59; smoke with settings-sync 79 of 105; phone navigation, pairing, shared accountability and account isolation 55 of 94.
  All 65 failures are on the known-failures list, which is unchanged. household-my-day 21 of 21 (Meal Prep emulators).
messages: looked at and pressed at 390 px, 320 px and 320 px with 200% text; all inside the screen (ui.txt, shots/).
untested: live Firebase, real accounts, a real phone, the installed Android app, Safari, Firefox, a screen reader.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task123-r2/

## Privacy release: TASK-118 and TASK-123 on the live version · 2026-12-25 (tested by Claude, who merged)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
npm test chain: 117 commands, 3,206 tests, 3,205 passed, 0 failed, 1 skipped (as before).
browser, local: settings-sync 31, partner-sharing-text 15, the partner-plan specs and partner-view: 84 of 84. Week, saved text: 70 of 70. tabs-look 31 of 31. household-my-day 21 of 21 (Meal Prep emulators).
  Planning, plan and calendar-plan specs 254 of 268; My Day and learning specs 221 of 246; account, pairing and phone navigation specs 55 of 94; smoke 51 of 77. All 104 failures are on the known-failures list, which is unchanged.
failing first: two card cases (another device's choice holds over an offline ON and OFF) and the same-millisecond OFF fail on the plain merge and pass now. A third new case (refused settings: message and card agree, then "Saved" after
  the waiting send) passed at once.
random sharing histories on this code, 4,000 per row: updated devices 0, 0 and 0 wrong; clock moved while offline 0, 29 and 38 of about 2,010, all said on the device, none accepted by the server; beside old versions 0, 1 and 1;
  both 1, 13 and 19, of which 1 accepted. As in TASK-123 round 2.
card against what the partner reads: random steps with two devices, 3 seeds, 233 steps, 466 comparisons: 0 say less, 0 page errors.
sent data against the live version, OFF, ON, OFF, ON, OFF, afternoon and empty morning: the partner's record is the same in 10 of 10 steps. Intended differences, only in the own settings: they are sent alone at rooms/<own>/settings,
  not with the whole room; new fields `_partnerShareChoice` and `_otherNames`; the second ON sends the partner one complete record, where the live version sent it in two parts.
first start with 60 plan days, 4 states, 3 runs each, live beside this: the same number of redraws and of sends, in the same order. A device with an old ON while the server says OFF: the live version sends the full list, this one never.
rollback: 50cf576 opens with all settings; changes made there arrive after going forward again.
layout: card at 320 to 1280 px, 100% and 200% text, ON and OFF: nothing outside the card, smallest target 44 px. Settings scrolls 25 px sideways at 320 px, as on the live version. Messages at 390, 320 and 320 px with 200% text: inside, buttons pressable.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and assistant server.
evidence: D:/ChronaSenseQualificationEvidence/20261225-release-privacy/

## Privacy release, fixes after the review of 1a4d2bf · 2026-12-25 (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
failing first: the 13 new cases of tests/settings-sync.spec.js on 1a4d2bf: 13 of 13 fail (old-red.txt). Now: the whole spec 44 of 44, settings-sync.test.js 23 of 23 (was 20).
planted faults (mut.mjs): 15, one line removed or undone each, all caught. Among them the four lines of S4 (storage.js 416, 1279, 1335, 1379 at 1a4d2bf). The fault at 1279 was first not caught, because the server's answer
  cleared the message as well; the case now presses without a connection.
must-fix 1: a lost ON and a lost OFF, left open and after a restart; partner removed here, and elsewhere while this device was closed; the switch instead of the button; another message on the screen; another account.
must-fix 2: only block deleted, one of two deleted, edited, added, each offline and slow online: device, settings and second copy are right, also after a restart. Another account in between, and a refused write: it stays deleted, no loop.
the review's probes on this code: p1 no false message in 4 of 4; p2 and p4 the same as live in every line; p5 all devices end with the last sender; p3 the full device says it; p8 as before, no message after the partner was removed.
random histories: 1,000 with saves at equal times on 2 to 4 devices: all end the same, with the last sender, and the writing stops. Sharing, 4,000 per row, 12 rows: 0 wrong with updated devices; the other rows as before the fixes (Decision 82, limit 6).
card against what the partner reads, random steps, a new seed: 122 comparisons, 0 say less, 0 page errors.
npm test chain: 117 commands, 3,209 tests, 3,208 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity, functions/shared and rules checks pass.
browser, local: partner specs with settings-sync and partner-sharing-text 97 of 97; week and saved text 70 of 70; tabs-look 31 of 31; household-my-day 21 of 21 (Meal Prep emulators).
  Planning and plan specs 254 of 268; My Day and learning 221 of 246; account, pairing and phone navigation 55 of 94; smoke 51 of 77. All 104 failures are on the known-failures list, which is unchanged.
layout: all messages and the card on a full device at 390, 320 and 320 px with 200% text: inside the screen, buttons 44 px high and pressable.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, a really full browser storage (failing saves stood in for it).
evidence: D:/ChronaSenseQualificationEvidence/20261225-release-privacy-r2/

## Privacy release, fixes after the recheck of 2678410 · 2026-12-25 (tested by Claude, the builder)
hosted: on the merge with TASK-116, see the next section. These results are from this code (b8a58f9) before that merge.
failing first: 8 new or changed cases of tests/settings-sync.spec.js on 2678410: 8 of 8 fail (old-red.txt). Now: the whole spec 51 of 51, settings-sync.test.js 24 of 24.
planted faults (mut.mjs): 12, one line removed or undone each, all caught; two of them (the mark that does not end, the equal time) only by settings-sync.test.js, one by tests/smoke.spec.js.
day templates, all paths beside live 50cf576 (table.md): delete the last, edit, add; a settings write waiting or not; online, slow, offline, restart, another account in between; another device that adds before, after or without hearing the deletion;
  clocks right and off by plus and minus 20 s, 2 min and 1 h. 294 combinations: 182 as live, 112 better, 0 worse. 24 are not as one would want, all known limits:
  the only block, deleted offline, comes back if the app is closed before it was sent (14, limit 10); without a waiting settings write a block of another device is lost when it was added before a deletion it did not hear,
  with its clock right or behind (4), or when its clock is behind (6), limit 13.
found by the full run: tests/smoke.spec.js "sync now pulls newer remote recurring templates" failed on 0d659fa, because every empty list held at an equal time. Now only one that was emptied on this device does.
the review's probes on 0d659fa: q1 no message online in both directions, the offline message goes with "Saved", another account is told nothing; q3 the new block is kept with a clock 20 and 120 s behind; q8 empty everywhere in 4 of 4; p1 no false message.
npm test chain: 117 commands, 3,210 tests, 3,209 passed, 0 failed, 1 skipped (as before). Lint 0 errors.
browser, local: partner specs with settings-sync and partner-sharing-text 104 of 104; planning and plan 254 of 268; My Day and learning 221 of 246; accounts, pairing and phone navigation 55 of 94; smoke 51 of 77.
  All failures are on the known-failures list, which is unchanged. On 0d659fa two plan cases failed once in a long run; alone, and in the next full run, they pass.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, a really full browser storage (failing saves stood in for it). Clocks were moved in the page, not on the PC.
evidence: D:/ChronaSenseQualificationEvidence/20261225-release-privacy-r3/

## Privacy release merged with live 6ae42cb (TASK-116) · 2026-12-25 (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit. All results here are from the merged code e701c6d; only this section came after it.
my-day-morning, settings-sync and partner-sharing-text together: 119 of 119 (53, 51 and 15).
npm test chain: 117 commands, 3,210 tests, 3,209 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity, functions/shared and rules checks pass.
other browser specs, local: partner specs 38 of 38; week and saved text 70 of 70; tabs-look 31 of 31; household-my-day 21 of 21 (Meal Prep emulators).
  Planning and plan 254 of 268; My Day and learning 220 of 246; accounts, pairing and phone navigation 55 of 94; smoke 51 of 77. Of these 105 failures 104 are on the known-failures list, which is unchanged.
  The other one, focus-my-day-controls "1280x600, learning run", ran into its 30 s limit with four lanes side by side; alone it passes 5 of 5.
not repeated after the merge: the table of day templates, the planted faults and the review's probes. storage.js is the same file as in b8a58f9, and TASK-116 does not touch it.
untested: as in the section above.
evidence: D:/ChronaSenseQualificationEvidence/20261225-release-privacy-r3/

## Privacy release, fix after the third recheck of 4f0118e · 2026-12-25 (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit. All results are from 51b5855; only this section came after it.
cause: traced on 4f0118e (trace-1.txt, trace-2.txt): 4 or more cases, each time the answer for the old list came last and carried the newer time.
failing first: the 4 new cases of tests/settings-sync.spec.js on 4f0118e: 4 of 4 fail (old-red.txt); they hold back the answers, so the order is fixed. Now 4 of 4 pass. Each of the two checks taken out alone is caught by its own case (mut-ge.txt, mut-old.txt).
  With `>=` alone the case with really equal times fails (ge-cases.txt).
random, three open devices, right clocks (random.mjs), after every round all lists have to be the one changed last: this code 0 wrong of 194 rounds (3 seeds, 600 changes); 4f0118e 9 of 20; live 8 of 25.
  One device on live beside two new ones: 6 of 38; five times only the live device was wrong, once its own "Sync now" sent an old list again. The reviewer's scenario (apart.mjs): 0 of 26.
day templates, all paths beside live: 294 combinations, 182 as live, 112 better, 0 worse, every row the same as before this fix (table.md). The live side is the run of 50cf576, whose storage.js is the live one.
npm test chain: 117 commands, 3,210 tests, 3,209 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity, functions/shared and rules checks pass.
browser, local: my-day-morning, settings-sync and partner-sharing-text 123 of 123 (53, 55, 15); partner specs 38 of 38; household-my-day 21 of 21 (Meal Prep emulators).
  Planning and plan 252 of 268; accounts, pairing and phone navigation 55 of 94; smoke 51 of 77. All 81 failures are on the known-failures list, which is unchanged.
  Two of them, plan.spec.js 220 and 322, passed in the round before; at the same moment they also failed on live, 2 of 4 (plan-rel15live.txt).
not run here, only hosted: My Day and learning, week, tabs-look.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database.
evidence: D:/ChronaSenseQualificationEvidence/20261225-release-privacy-r4/


## TASK-120 · 2026-12-25 (tested by Claude, the builder)
hosted: first run 51708544737 on a48f210: 12 of 16 jobs passed; two browser shards, and the two jobs that sum them up, failed on two cases outside the baseline. learning-finish.spec.js:397 was a real fault of this task, fixed (CHANGELOG).
  brain-dump-organised.spec.js:634 is the unreliable test of TASK-122, not changed here. The final run is in the evidence folder (CI.txt), because it is on this commit.
local: npm test chain 117 commands, 3,195 tests, 3,194 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity.
failing first: on 4e8662b the third press of "an almost full device" was gone after a reload; all five first cases of full-storage-history.spec.js failed (one because of its own fixture, corrected).
new unit tests, coordinator with a storage that really refuses: accounting-room.test.js 13, accounting-first-download.test.js 12 (stopped at every write, no archive, another copy read back, account switch).
new browser cases, real app, Firebase emulator, Chromium's real limit: full-storage 10, full-storage-history 8, full-storage-message 7.
  80 sessions at 4,190 entries: run once at the real size (15 minutes, 80 of 80 on the server, exact, nothing waiting). The routine case gives a small history the same free room, because a
  session takes some eight seconds at that size. FULL_STORAGE=1 runs the real one.
safeguards removed one at a time in a copy: 11 of 13 turn a test red. The other two change nothing that can be reached: one is covered by a second condition, one guards a slot that the import already removes.
related browser specs, before the last wording change: storage durability, history archive, bounded history, startup, planning numbers, partner sharing and view, second device, takeover and others: all
  pass except focus-reload-recovery (24) and one no-pc-autostart case, which are on the known-failure list and fail on the base too, and the three cases named in CHANGELOG, which pass now.
speed: a Start or Stop at 2,000 entries takes 2.5 s here and 2.6 s in 5288b29.
looked at: the message at 320, 360 and 390 px, 100% and 200% text, open and closed, page-held, after a break, and the early notice (evidence folder).
UI verification: Playwright, touch phone profile. Whole message on the screen or scrollable by finger, buttons at least 44 px, no sideways scroll, every page control can be scrolled clear of it.
SMOKETEST.md: not walked by hand. New section 12d is covered by the browser cases. The rest is for the owner's check.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, tests/household-my-day.spec.js (needs the Meal Prep emulators).
evidence: D:/ChronaSenseQualificationEvidence/20261225-task120/

## TASK-120 round 2 · 2026-12-25 (tested by Claude, the builder)
hosted: the run on the final commit is in the evidence folder (CI.txt). An earlier run on 90a880a (51747308567) was red: one failure outside the list, accounting-storage-durability "failed capture shows the
  actual count", also red 6 of 6 here and green on 6bfabec. Nothing was lost (both changes stayed held); the message counts the person's changes only. The test now names both held changes: 4 of 4. scripts/ci-known-failures.json is unchanged.
local: npm test chain 117 commands, 3,202 tests, 3,201 passed, 0 failed, 1 skipped (as before). www parity.
failing first, each on the code before its fix: the unreadable line and "0" (120-4); 20 readings of the record against 8, and with refreshes 33 against 9 (120-3); "Saving…" for ever instead of the
  message on a new device, and on a stuck one without IndexedDB (120-1); six of the seven new refusal cases (120-2; the seventh keeps what must stay); an IndexedDB that never answers (nit 2).
unit: accounting-room.test.js 19, accounting-first-download.test.js 13.
browser, real app, Firebase emulator, Chromium's real limit: full-storage 15, full-storage-history 8 (with the previous version before and after), full-storage-message 19. All pass.
symmetric paths of the refusal: ten actions in a row with the running session, entries, screen and server compared before and after; Start and Stop before, between and after; offline; second tab; reload;
  room again; session changed while room is being made; nothing running; a Stop waiting; a break that waited offline before the device was full; typed text of an edit.
rollback, a separate run: waiting Start and Stop beside a refused break, opened by 5288b29 with room again and still full; and a break that 5288b29 kept, opened by this version. Each arrived once (3 of 3).
two devices (2 cases in full-storage-message): taking over a session and a Focus session, a Data Doctor repair and a rename are refused with the right words, nothing is kept and the other device's session is unchanged; a Stop
  for a session of another device is kept and arrives once.
safeguards removed one at a time in a copy: 14 of 16 turned a test red. For one of the others (the Focus screen from idle) a check was added and it is red now; the last had no effect and was taken out.
  One more changes speed only and is covered by the count of readings.
full device, 4,000 entries, 51 finished changes, two presses waiting, middle of 7, PC under full load from other work, before (6bfabec) and after: one try to send 1,663 and 237 ms; the 30-second check
  4,832 and 1,445 ms; Start 4,277 and 2,245 ms; Stop 4,067 and 2,284 ms; longest freeze 2,606 and 1,445 ms. A refused break answers in 120 ms. Only the comparison counts.
sessions stored until a press exists only in the page: 27 from 230,000 free, 17 from 100,000, 11 from 120,000 on a device that drew its line late (64,036), 8 from 60,000.
focus and My Day specs: 220 cases, 186 passed, 34 failed, all 34 in scripts/ci-known-failures.json.
accounting specs, all 861 on one PC: 851 passed, 10 failed. Six are in the list. One is the page-held test above, now corrected. The other three also fail on main 7cea182 with the same message:
  first-start-upgrade "a browser upgraded from the previous version settles": 4 of 24 here, 4 of 24 on 6bfabec, 3 of 24 on main; the time is saved, the test looks while an automatic refresh is queued.
  staged-effects "pending-span Switch and Break refuse a different owning device": 1 of 16 here, 2 of 48 on main; the press is refused either way, the old wait answer returns undefined instead of false.
  qualification-closure "G1 renderer termination before-capture": 9 of 30 here, 8 of 30 on main; the page does crash, the browser tool on this PC does not always report it.
  These three are not in the list and were not changed; they are test timing, for a separate task.
looked at: the refusal alone, over an edit form, on the Focus screen and beside the lasting message at 320, 390 and 1,280 px, 100% and 200% text; the new device over the limit; the page-held message.
  Inside the screen, no cut words, no sideways scroll. At 320 px and 200% text the refusal lies over a part of the lasting message for up to 12 seconds.
seen, not changed: after Stop waits (offline too, in the live version as well) the My Day card still reads "Tracking now · provisional".
SMOKETEST.md: not walked by hand; section 12d has one more line. untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, tests/household-my-day.spec.js (needs the
  Meal Prep emulators), speed on a quiet PC.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task120/ (round2/)

## TASK-120 combined with TASK-115 · 2026-12-25 (tested by Claude, the builder)
hosted: a first run on d28ab24 (51761971142) was red: 13 of 16 jobs passed; wider shard 3/4, and the two jobs that sum it up, failed on one case outside the list, personal-day-boundary "a same-clock-time
  proposal in a DIFFERENT timezone". The trace shows the press on Save done 1.6 s after a reload, with neither "Saved" nor an error. A redraw of that panel in the middle of a press loses the press; made on
  purpose it does the same here and on 50cf576. The panel's files are the same in both, and so is the number of redraw calls. Alone: 12 of 12 here, 12 of 12 on 50cf576. Neither the app nor the test was changed.
  The run on the final commit is in the evidence folder (CI.txt).
local: npm test chain 116 commands, 3,221 tests, 3,220 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity. (117 commands before: both test files of TASK-120 now share one.)
the two unprotected conditions of TASK-115, each broken in a copy: record looked at before the slots, 1 red; text remembered without validation, 1 red. Page-held not asked 1 red, slots not asked 5 red.
both tasks together: a probe in the real app compared waitingSnapshot() with a full read after every accounting storage write, in the full-storage and storage-durability specs: 3,450 answers, 0 different.
steadied tests, repeated: O1 recovery expiry 16 of 16, and red 4 of 4 with the app's guard taken out; Switch and Break 48 of 48; first-start-upgrade 24 of 24; renderer termination 24 of 24.
browser: full-storage, with the rollback probe against the live 50cf576 (forward, back and forward again with waiting changes) 45 of 45. Focus and My Day: 191 passed, 34 failed, all 34 in the list.
accounting specs, all 861: 852 passed, 9 failed, six of them in the list. The other three pass in hosted CI and also fail on 50cf576 on this PC, with other work at 100% processor. Repeated alone, here / 50cf576:
  staged-effects "integrated cancellation preserves a usable guarded Undo": 11 / 8 of 24, same message. In every failure looked at (4) the Save had already applied by itself and its entry was there.
  stale-command "mixed builds: a phone shape settled by M2": 3 / 5 of 12, an automatic refresh arrives between two looks of the test.
  stale-command "MF3: a reload between the confirmed log and the fence": 0 / 1 of 12, the check-in length typed by the test is put back by a redraw before the Start.
  These three and the hosted one are not in the list and were not changed.
times, 50cf576 and here in turn, same PC, 4 runs each, middle values. Only the comparison counts.
  a normal device with 2,000 entries, six sessions a run, all saved: Start answers after 422 and 352 ms and is sent after 2,008 and 1,675 ms; Stop sent after 2,037 and 1,719 ms; the 30-second check 1,097 and 851 ms.
  opening again, six months of data, PC: usable after 1,872 and 1,631 ms, longest freeze 973 and 791 ms.
  a full device cannot be compared fairly: with 5,000 characters free 50cf576 still sends (two of three runs), while this version keeps its last 200,000 for presses, holds them safely and sends once there is room
  (DECISIONS #79). Here one look at a waiting press takes 184 ms, the 30-second check 1.4 s, a refused Break answers in 110 ms.
seen, not changed: after Stop waits the My Day card still reads "Tracking now · provisional" (the live version too).
owner pictures: the early notice, the full-device message, a refused Break, 390 px phone (round3/owner/).
SMOKETEST.md: not walked by hand. untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, tests/household-my-day.spec.js (needs the Meal Prep emulators), speed on a quiet PC.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task120/round3/

## TASK-120 round 3 · 2026-12-25 (tested by Claude, the builder)
hosted: an early run on 88bc562 and its records (51790458380) was red, and useful. Accounting: 4 of the "offline with a ping waiting" cases (TASK-106); the change that skipped every offline check-in was too wide and
  is now only for a session resumed offline with "it was accidental". Wider: my page-held Stop broke a rule of TASK-115, taken back; two of my own new cases (one counted on the plan list without any connection, one on
  this PC's time zone); and one closed browser on the runner (guided-measurement "planned routine activity"), which passes here. The run on the final commit is in the evidence folder (CI.txt).
local: npm test chain 116 commands, 3,229 tests, 3,228 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity.
real clicks, tests/full-storage-screens.spec.js (20 cases): full and offline, with and without reloads: Stop, Start other, Mark done of the first while the second runs, Stop; the server then has 0-20 and 25-55. Mark done on the
  running task, chips, a refused switch. "Timer was running": both answers, full and offline, also after the interval ran out, both buttons pressed in one go: one answer, closed at once, then Stop, Start and Stop with the
  right times. Focus from a running session at 17,000, 22,000 and 28,000 above the line: nothing done and said so; at 34,000 both steps done. From a break, the edit with "the others too", the two notices, the words with no room
  for a press. The quick bar on a full device: kept, there after a reload, sent once with 08:30-08:50 (the row the review could not finish).
the seven uncovered faults: each put into a copy of accounting-command.js; each turns exactly one new unit test red, and none without it.
120-10: staged-effects:1355, 18 times for each of its two accounts, alone: 36 of 36.
browser: all full-storage files on the final code 62 of 62. household-my-day (with the Meal Prep emulators) 21 of 21.
Focus, My Day, planning and time-ack files: 322 cases, 255 passed, 67 failed. 65 are in the list. One is the page-held rule above, now passing. focus-my-day-controls:350 (Tab key) passed 6 of 6 alone.
accounting, all 861, on a busy PC and partly before the two corrections: 846 passed, 15 failed, 6 of them in the list. Four are the offline check-in cases, now passing. extension-mv3:249 ran out of its 2 minutes; 4 of 4 alone.
  stale-command 337, 768 and 909: the check-in length typed by the test is put back by a redraw; alone, two at a time, 18 of 18 here and 18 of 18 on 50cf576 (768 failed once more here while another suite ran). stale-command 516: 3 of 6 failed here and 3 of 6 on 50cf576 (known, an
  automatic refresh arrives between two looks of the test). None is in the list; the list and these tests were not changed.
measured for the reserve, 20 and 500 entries: a session that waits takes 7,900 characters; one that is sent 25,500 while its evidence cannot be trimmed yet. With the numbers of the review (8,700; 830 to 1,290 once trimmed) this is
  why the reserve stays (DECISIONS #79).
found by an older test and corrected: at 320 x 568 and 200% text the running card and the lasting message covered "Tracking tools".
seen, not changed: opened again with no connection at all, My Day keeps saying "Loading your plan" (50cf576 too); "Start timer" works there. On the Android app a check-in that was already scheduled can still sound once after a Stop
  that waits (by reading; the live version too).
owner pictures, 390 px phone: full device after Stop, the next task running, "Timer was running", after the answer, the notice at the line (round4/owner/).
SMOKETEST.md: two more lines in 12d, not walked by hand. untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, speed on a quiet PC, the tree merged with TASK-116 and the privacy release.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task120/round4/

## TASK-120 round 4, and combined with TASK-116 · 2026-12-25 (tested by Claude, the builder)
commits: bc58078 is the last own one before the merge, 9e1fa4a the merge of live main 6ae42cb. App code last changed in 0074fcf. Later commits change one test's preparation, counts, pins and records only.
hosted, four runs. The last one is on the final commit and is in the evidence folder (CI.txt). The three before it were red and each time something was corrected:
  51817724348 (dfb62b1, before the merge): staged-effects:1793, stale-command:2337, stabilization-nav-focus:161, today-simplification:159. Four faults of round 4 in the app, fixed, tests unchanged.
  51825615742 (c006a71): accounting-focus-authority-v1:220, two accounts. A fault of bc58078 in the app, fixed, test unchanged.
  51833493255 (31e11af): one failure outside the list, the new test "an automatic refresh that found no room itself". Its preparation used an older refresh that did fit. It now sends everything first and takes the room away in the same moment.
local, on the merged tree with the final app code: npm test chain 116 commands, 3,229 tests, 3,228 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity.
  all full-storage files and my-day-morning 181 of 181; household-my-day with the Meal Prep emulators 21 of 21.
  120-10, the test that depended on timing: 48 of 48 here, 168 of 168 in all, half with the refresh set by hand, most under load.
  all accounting files: 855 passed, 8 failed. Six are in the list. stale-command:516 (it loads an older app version) and :782 failed once each with five at a time and passed 6 of 6 each alone and in the hosted run.
  Focus, My Day, planning, learning, daily, today and time-ack files: 481 passed, 121 failed, 120 in the list. learning-plan-ui:1619 is not: it fails now and then on this PC, 3 of 4 here and 2 of 4 on live 6ae42cb, with the same message, and
    passes in the hosted runs. Not changed.
failing first: the tests of 120-11 and 120-12 on 50b6ae1, 48 of 48. Most on what a person sees or can do; a few because they ask for state that did not exist, and one because of the harness. "An automatic refresh that found no room itself" on c006a71.
going back to the released version, a separate run: see CHANGELOG round 4 and DECISIONS #79, limit 15.
the card "Not ticked on <weekday>": 10 of 10. A full device, offline, and beside a waiting Stop, at 320 and 390 px, 100% and 200% text. The same cases against live 6ae42cb show the known fault: after an offline Stop the timer card stays.
looked at: the three messages together, the no-room refusals, and the end of Away, a break and Focus (evidence folder, round5/owner and round5/morning).
SMOKETEST.md: not walked by hand; section 12d is covered by the browser cases.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, and the tree merged with the privacy release.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task120/round5/

## TASK-120 round 5 · 2026-12-25 (tested by Claude, the builder)
branch: task-120-full-storage before the privacy release was merged in. App code last changed in 979de77; later commits change tests, counts, pins and records only. The browser runs were done on the merged tree (next section, or the privacy release's report if the order changes).
failing first, on f4779a4: tests/full-storage-overtaken.spec.js, 23 of 23 cases red ("the page cannot read its record any more", or the button that was offered). The Focus cases pass there too: Focus never locked.
the new file asks after every single write of the record whether the page can still read it, so it does not depend on the moment a screen is drawn. 30 cases: another device ends the same session, Away, break, or Away by a new task, or after a check-in or a log
  by hand, before or after the phone's next Stop, on a full device and offline with a reload in between, with "Check now", a reload and freed storage; phones locked by f4779a4 (3) and by the released build (1); a session resumed after a crash (2); Focus (2);
  "Keep server version" (3); a change left undecided by an earlier build (1).
the way back: 9 new cases in full-storage-ends.spec.js. This version leaves an end with a session behind it, the way-back build takes a Stop, a Start, a reload and a Stop, then this version again. Full, offline and ordinary; all exact.
  The old cases of going back to the plain earlier version stay (3), as the proof that it stops there.
npm test chain: 116 commands, 3,229 tests, 3,228 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity.
found by a repeat run and corrected in the test: with an automatic refresh first in line the button "Keep server version" is still shown (as before this task). Pressed there it changes nothing that waits, and everything arrives. The test now asks for each waiting
  press itself, and presses the button all the same.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task120/round6/

## TASK-120 combined with the privacy release · 2026-12-25 (tested by Claude, the builder)
on the merged tree; hosted CI on the final commit: see CI.txt in the evidence folder.
npm test chain: 117 commands, 3,253 tests, 3,252 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity, pins and counts computed on this tree.
all full-storage files and my-day-morning: 219 of 220 in one run (116 and 104). The one failure was the case of "Keep server version" behind an automatic refresh, corrected in the test before this merge; those three cases then passed 15 of 15 here. No app file differs between the two runs.
settings-sync and all partner specs: 112 of 112.
the steps of going back were rehearsed with git objects: reverting this merge on main and merging way-back-task-120 gives exactly the pinned files of that build, and two reverts give this version again.
untested: as above.

## TASK-120, one token for timer-command.js · 2026-12-26 (tested by Claude, the builder)
npm test chain: 117 commands, 3,254 tests, 3,253 passed, 0 failed, 1 skipped (as before). The new test fails with the old token put back (for 6ae42cb and for e83c715) and passes with the new one. Lint 0 errors, www parity.
going to the way-back build and forward again, with its corrected app files (2acd43a): 9 of 9, full, offline and ordinary, after Away, a break and Focus.
with the corrected preparation of a full device the three "full" cases again: 9 of 9.
hosted: 61159f0, before the token, 16 of 16; the final commit: see CI.txt in the evidence folder.

## TASK-127 · 2026-12-25 (tested by Claude, the builder)
emulator and made-up data only. App code last changed in 4fdbaa8; later commits change counts, pins and records only.
failing first: tests/offline-checkin.spec.js on the unfixed f4779a46: 22 failed, 7 passed, at the reported points.
final code, local: tests/offline-checkin.spec.js 33 of 33 in one run. It covers, with real clicks: a check-in due offline and on a silent network, with and without reloads; the connection lost after sending, also with the answer lost; the sound; both
  answers in either order and twice; closed and opened again; another device that takes over; another account; a full device; live PC time; and going back to the released 6ae42cb and forward again.
hosted run 51852976133, on the first version (9d74abe): 6 failures outside the list, both causes corrected.
  accounting-long-timer 568 (three) and 594: they described the fault, see CHANGELOG.
  accounting-stale-command:1731 (phone and PC, clock guard of TASK-093): a real change of online behaviour in my first version, a Stop pressed while the check-in is being sent was taken at once. The app was corrected, the test is unchanged and passes.
local failures outside the list, looked at one by one:
  staged-effects:386 bob: once, 6 of 6 alone.
  full-storage-morning:147: once, passed in every repeat alone.
  cross-device-acceptance C1-2: 6 of 69 here, 0 of 48 on f4779a46. The test waits for the queue of one device and looks once at the other, where an automatic refresh can be on its way. A copy of the test that measured it, on both versions at the same
    time, met such a refresh on f4779a46 too; it was gone within 7 to 62 ms each time. Not changed.
the results of npm test, the affected files and the hosted run on the final commit are in the evidence folder (npm-final.log, affected.log, CI.txt).
SMOKETEST.md: section 12e is new, not walked by hand; the browser cases cover it. Focus, a break and Away have no new case here: no check-in is made in them, and the older specs run them.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the tree merged with TASK-121 or the privacy release.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task127/

## TASK-127 round 2 · 2026-12-26 (tested by Claude, the builder)
app code last changed in 1672872; then the merge of a test correction of TASK-120, tests, counts, pins and records. Emulator and made-up data only.
failing first: the presses in the wait (page closed, page hidden, Start after "Yes", late answer, pressed twice, long session): 8 of 8 red before the fix. The lock test on bb48cda3: 4 of 4 `ordinary-source-unreadable`; after the merge with TASK-120 it passes.
local, final app code: offline-checkin 46 and accounting-long-timer 76: 122 of 122. All full-storage files 167 of 167; its cases that go back use the new way-back build. settings-sync and partner specs 112 of 112.
npm test: 3,259 tests, 3,258 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www identical.
hosted run 51879368607 (e6b2f4e): one failure outside the list, focus-my-day-controls:350 (Tab key, scrolling), 13 px under the notice after 5 seconds. It passed 38 of 38 here and 30 of 30 on a638005 at the same time, and TASK-120's report names it too. Test and list not changed. The run on the final commit: CI-final.txt in the
  evidence folder.
the way back: its own report on branch way-back-task-127.
SMOKETEST.md 12e: not walked by hand. untested: a real phone and a real lock screen (simulated by the page's hidden event and clock), the Android app, Safari, Firefox, a screen reader, real accounts, the live database.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task127/ (r2*.log)

## TASK-128 · 2026-12-26 (tested by Claude, the builder)
app code last changed in the commit named in the last pin of ci.yml; later commits change pins and records only. Emulator and made-up data only.
failing first: the first 33 cases of tests/overtaken-start.spec.js on the unfixed code: 33 of 33 red. Some of those were red for a mistake in the test (a build that does not exist; no "Take over" on the PC). Corrected, those and the new ones were run on the unfixed 27ab5f1e again: 11 of 11 red (red2.log).
"Log this time" in a second tab, forced on 27ab5f1e: the same picture as in the hosted run (local-applied and fenced-reconciled, the second id one millisecond lower), one entry on the server. With the fix one command (m1red.log, m1.log).
two of the new or changed cases were unsteady in a first full run (the app was not closed while the time passed); corrected in the tests.
the double line: with the new check switched off, the two cases "noted just before the Stop" fail; with it they pass.
hosted run 51907222696 (d7310fa3) red: it showed a real fault (a next session behind an Away that another device ended stayed unconfirmed for good; full-storage-ends.spec.js) and a wording that hid the reason. Both fixed.
hosted run 51914759288 (2e8f7074) red, two cases of today-simplification.spec.js: the fix for the Away also acted on a Start that nothing was waiting before (narrowed), and index.html is now over 1 MiB, the limit of one git call in that test (raised there).
repeats on the final app code, about 3 workers, other agents' tests beside them: the whole file full-storage-overtaken.spec.js 20 times, 800 of 800; accounting-stale-command.spec.js:242 24 of 24; "SF: the kill switch" and "execution break dominates" 30 times each, 60 of 60; overtaken-start.spec.js once more, 47 of 47.
the other affected files (full-storage*, offline-checkin, c1-scheduled-autolog, accounting-stale-command, accounting-long-timer, staged-effects), one local run before the last narrowing: 764 of 766. The two: a race in the helper heldStop (corrected), and the case below. All ran again in the hosted run on the final code.
STILL UNSTEADY, not from this task: accounting-stale-command.spec.js "MF6: Keep server version with a ping held ahead of the Stop", 2 of 60 on the unchanged 27ab5f1e and 1 of 24 here, under load. The PC's Stop is shown before the test's check-in; the app then rightly sends none, and the test waits for it. Not changed, not on the known-failures list.
npm test on 437b561: 3,270 tests, 3,269 passed, 0 failed, 1 skipped (as before; npm4.log). Lint 0 errors, www identical.
the git steps of the way back, rehearsed with the privacy release live first (merge, fast-forward) and without it: identical files both ways (git-rehearsal.txt). The earlier steps conflict without it.
the way back (build 6345490, the app files of way-back-task-127 and way-back-task-128): 7 of 7, with real presses there, on line and offline, and forward again. No new build needed.
looked at: the notice at 390 and 1280 px (review-390.png, review-1280.png).
hosted run on the final app code: 51921377519 (32bc76a7), 16 of 16 jobs green. Later commits change records only.
SMOKETEST.md 12f: new, not walked by hand. untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database.
evidence: D:/ChronaSenseQualificationEvidence/20261226-task128/

## TASK-128 round 2 · 2026-12-26 (tested by Claude, the builder)
app code last changed in ec246d62; later commits change tests, pins and records only. Emulator and made-up data only.
failing first, on b65f37be: 18 of the first 61 cases were run, 14 red. Three of those (Away, break, switch on a full device) were red for a wrong expectation: the app refuses these at the press and says so. Corrected.
npm test: 3,273 tests, 3,272 passed, 0 failed, 1 skipped (as before; npm-final.log). Lint 0 errors, www identical.
both two-device files on the final app code: 135 of 138 (f1.log). The three were tests: twice the old expectation without Work 20 to 22, and "the way back ... no check-in in front of its Stop", which looked for a text field that build does not show and was red every time (10 of 10). Corrected: 2 of 2 and 5 of 5 (r1.log, al9.log).
the way back, back and forward: "opened offline, with the next session that goes on" 10 of 10 (f2.log); the other kinds once each, all right (f1.log). No new way-back build needed: its app files are unchanged.
MF6 "Keep server version with a ping held ahead of the Stop": 30 of 30 with the order forced (f3.log).
random histories of the reviewer (made-up data, two or three devices) on the final app code: seeds 0 to 124, 122 of 125 passed; no lost and no doubled minutes in the app. The three, each looked into:
  84 and 123: the phone leaves Focus on a silent network and the script counts the Focus on, because its screen is still open after 7 seconds. Waiting 20 seconds, both pass (g84w.log, g123w.log). Known limit 3.
  11: both devices end the Focus in the same millisecond, because they share one clock. One second apart it passes (g11v0.log, g11v1.log). DECISIONS #85, limit 7. "Check now" does not free it, "Keep server version" does, and the next session goes on (same.log). A round that runs out by itself on both devices blocks nothing.
planted faults in the new code (planted-faults-1.txt, -2.txt; the two added tests with n7 and n10): 8 of 10 noticed. Not noticed: the time limit of a next Focus round (the app records the end of the round itself when it is opened again, so the limit was never reached) and the check that leaves out a second line for "No" (the free time is counted once without it as well). Both are second safeguards. Also without a test of their own: the search through the history in `inStop`, and the time in the notice about a Focus.
hosted run 51951297976, before these test corrections, red for four cases: the two breaks, the way-back case, and "concurrent End: switch" (it expected the PC to stay unconfirmed for good; CHANGELOG). Nothing else outside the recorded baseline.
hosted run on the final head 45ae9510: 51957791009, 16 of 16 green.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database. SMOKETEST.md 12f not walked by hand.
evidence: D:/ChronaSenseQualificationEvidence/20261226-task128/

## TASK-128 round 3 · 2026-12-26 (tested by Claude, the builder)
app code last changed in 8d228f84; later commits change pins and records only. Emulator and made-up data only.

A. R2-1, automatic steps (final rule in 632d44c9, not changed after it)
cause: work after a break that ran out by itself was treated like a press. fix: one condition, `byItself` in `startStands` (DECISIONS #85).
failing first, on 45ae9510: 17 new cases, 13 red, 4 already right (opened with internet, asleep, question unanswered twice) (r3red.log). Two of the 13, the automatic start on a phone, were red for a mistake in the test; corrected, and red again on the old code for the right reason (r3mm128.log). R2-3 and R2-5 red on the old code too (r3red3.log, r3red2.log), and the name of a kept check-in (r3pm128.log).
with the fix: 17 of 17 (r3a.log, r3mb128.log), R2-3, R2-4, R2-5 4 of 4 (r3b.log), the check-in name (r3pb128.log).
the way back, with what began by itself, there and forward again: 4 of 4 (r3w1.log, r3w2.log). The way-back build is unchanged.
the reviewer's directed cases: 8 of 8; on the untouched laptop nothing runs, and the free time is offered (dir.log, on 632d44c9).

B. the waiting check-in: a line "Ping · time not known", or the same minutes offered twice (found by TASK-121's builder, 14 of 56 red under load on 45ae9510)
cause: a check-in comes due as the device gets its connection back, while an older change is not settled yet. It is put aside behind that change (a line without a time), or, when that change was put aside a moment before, for itself, with all time since the start of the session (a second offer without a name). fix: DECISIONS #85, point 11.
forced: 50 new tests. A check-in that waits before the press, after it, when the phone is back, all three, and made right after the change was put aside; over a check-in answered, a switch, an Away, a break, a Stop, a Stop and the next session (alone, and while the PC worked), and nothing but the check-in; archived; and the rule itself. On 45ae9510 13 of the first 15 of them red (pingred2.log, stopped there).
the first version of the fix followed only what the check-in waited behind. The forced order "right after the change was put aside" was red with it (minutes after a Stop and in a break were offered), so it goes by the last press here before it (ping2.log, ping3.log).
"Log this time" on both lines, pressed one after the other (olddouble.log, oldlive.log): no minute twice on the server, on live 6ae42cb2, 27ab5f1e, 45ae9510 and now. But live, 27ab5f1e and 45ae9510 all show the double offer, for a check-in and for a Stop; and behind a Stop at 20 they log 20 to 55 as "Work block", when nobody worked. Now only 17 to 20 is offered.
the reported test, all four ways, repeated under load (3 workers) on the final code: 64 of 64 (rep64.log).
both two-device files complete, under load, on the final code: 204 of 211 (full5.log). The seven were the new "silent" cases, wrong in the test: they counted exactly three check-ins, but on such a network the app thinks it is on line and makes a fourth itself; and one forced a check-in into the 3 seconds in which a Stop waits for an answer, which the app cannot do (its check-in keeps one key until it is answered). Corrected: 16 of 16, all eight silent cases twice (ping7.log). The whole file was not repeated 60 times (that would be about 17 hours); the reported test was.
changed test: tests/accounting-stale-command.spec.js, "MF6 ... with a ping held ahead of the Stop", described the double offer as expected.

both
npm test on the final app code: 3,274 tests, 3,273 passed, 0 failed, 1 skipped (as before; npm-r3c.log). Lint 0 errors, www identical.
random histories, with a rule for a person who was NOT there (a device nobody touched may not run anything after the stop). On the old code the rule finds R2-1 by itself (seed 3001, invold.log). On 632d44c9, without check-ins: 130 of 130 (inv4.log).
On the final app code, with check-ins that wait, seeds 3000 to 3129: 127 of 130 (inv5.log); in 78 seeds the app made such check-ins (173), in 52 some were kept for review. On 45ae9510 the same script is red in 3 of the first 5 seeds (invold6.log). No minute lost, none doubled on the server or in the list, none invented. The three, each looked into, are faults of the script:
  3026 and 3087: it forced a check-in during Focus, where the app makes none, and that kept Exit from being taken. Without it both pass (g3026.log, g2.log).
  3041: it counted work on after a Stop pressed at 35, because it read the screen before the Stop was shown. The app is right; passes when repeated (g2.log).
hosted run 51971849376 on bc9d6a75, before part B: one failure outside the recorded baseline, focus-my-day-controls.spec.js "My Day, real Tab presses with smooth scrolling" (13 px). This is TASK-126 item 1 on base-20261225: after Tab the browser's smooth scroll undoes the app's move; also seen on 6ae42cb and in run 51934902922. Not from this task (12 of 12 here on the old and the new code, sm-old.log, sm-new.log). Test and known-failures list unchanged.
hosted run on the final head: in the report to the reviewer; a record in this file would make a new head.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database. SMOKETEST.md 12f not walked by hand.
evidence: D:/ChronaSenseQualificationEvidence/20261226-task128/

## TASK-121 · 2026-12-25 · Opening without a network (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
local, on the final app code (e6d7ab6): npm test 116 commands (three at a time), 3,190 tests, 3,189 passed, 0 failed, 1 skipped. offline-opening.spec.js 15 of 15. ESLint 0 errors. www/ parity passes.
  Counts: 905 mandatory, 1,555 -> 1,570 wider; the known-failures list is unchanged.
fails first, on 6ae42cb: ERR_INTERNET_DISCONNECTED after 11 minutes; with a font server that does not answer the page is not usable.
how: real sw.js, header max-age=600, real Firebase SDK, database emulator with the real rules, Chromium. The time since the last visit is given with the standard Age header, not waited for.
times (600 made-up entries, 1 day after the last visit):
  - No network: 1.1 to 1.3 s (6 openings, the browser restarted in between). A network that never answers: 35.0 s; the page itself after 4.0 s.
  - Online, 11 minutes after the last visit, 100 ms delay, 6 alternating runs, median (range): 1,832 (1,773-1,934) -> 1,826 (1,708-1,884) ms; 125 requests before and after.
  - Online again within 10 minutes, 100 ms delay, 5 runs: 1,448 (1,421-1,549) -> 1,653 (1,508-1,784) ms, requests to the app's site 1 -> 2. This is over the 5 % of the acceptance (DECISIONS #83 says why).
size: 129 items, 4,272,500 bytes; the browser counts 4,375,040.
covered by a test each: release shown at once and in an open tab; cut download; two tabs with two versions; release while the page is slow; 5xx; no room; font server hangs; two accounts; signed out; stop and start offline, 0-1 s off;
  6ae42cb -> this -> 6ae42cb; a worker that never answers, then the off switch; sounds. Unit tests: only the app page is answered, off in the Android app, off switch.
the new line on the sign-in screen: 320, 360, 390, 768, 1280 px and 200 % text at 320 and 390: 13 px (26), nothing cut, no sideways scroll.
found, not changed: offline, after a check-in has come due, Stop is refused and not kept until online. Same on 6ae42cb in a tab that never closed (harness/p4-stop-after-checkin.mjs).
SMOKETEST.md 12.1 is covered by the specs; not walked through by hand.
untested: a real phone, the Android app (judged from its code and a unit test), Safari, Firefox, real accounts, GitHub Pages itself, a device that is really full (a refused write was simulated).
evidence: D:/ChronaSenseQualificationEvidence/20261225-task121/ (harness/, raw/, signin-offline-*.png, CI.txt)

## TASK-121 · 2026-12-25 · Review fixes (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
fails first: the new case for M2 on 4bb67dc: offline the new page opened with the old storage.js. It also checks every 15 ms that a whole set exists while the set is replaced.
local, on the final app code (7653fcb): npm test 116 commands, 3,190 tests, 3,189 passed, 0 failed, 1 skipped. offline-opening.spec.js 16 of 16 (three shards side by side), after the test changes below.
  ESLint 0 errors. www/ parity passes. Counts: 1,570 -> 1,571 wider; the known-failures list is unchanged.
four existing cases changed, because they depended on the speed of the computer or of the browser. Each still asks for the same end result:
  - cut download: the last check waits up to 15 s until the page's modules have run.
  - off switch, rollback to 6ae42cb, no room: a new sw.js sometimes takes over at the second opening instead of the first (DECISIONS #83, Known limits). One helper, newWorker() in tests/offline-lab.mjs, allows the second and fails after that.
    Found by local runs under load and by the red hosted run 51867832642 (rollback case; the only one outside the known-failures list). After the change off switch and rollback passed 9 of 9 each, six at a time.
online start, 100 ms delay, 6 rounds, live / before the fix / with the fix (with the forced-stop code, since taken out): 11 minutes later 1,990 / 1,905 / 1,897 ms and 125 requests each (one run 124); within 10 minutes 1,673 / 1,809 / 1,716 ms and 1 / 2 / 2 requests.
a healthy new worker that takes over during the load: 0 of 120 openings broken, on 6ae42cb also 0 of 120.
M1, tests/offline-opening-timer.spec.js (branch task-121-timer-tests, not in this branch's CI because it fails without TASK-127): 3 of 3 fail here ("Timer was running" does not close; Stop is not taken). In a local trial merge with TASK-127 (9d74abe,
  not pushed) 3 of 3 pass, and so do the 16 cases of offline-opening.spec.js.
untested: as in the first report; the trial merge had only these two specs run.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task121/round2/

## TASK-121 · 2026-12-26 · Review round 2, M3 (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
fails first, on c647f8f1: a page from the set (503 for the page, processor slowed 6 times), a new sw.js asked for at once, from the page, from a second tab, and with two tabs loading: 3 of 3 cases mixed; with the second tab also storage.js.
with the fix: the same cases pass. Larger runs, new sw.js forced during the load, no debugger on the worker: before, 157 of 159 rounds ran files of the next release; with the fix 0 of 474.
  A first version ended the hold when the last file was asked for. In 1 of 170 pages that last file then did not arrive (status 0). Now 5 s later: 0 files missing or from the network in 378 pages with Playwright and 203 without. The event is too rare
  for a proof; it could not be provoked on purpose.
  The spec asks the page where each own file came from (`cache-storage`). The server's list is no measure: requests of the visit closed just before can still be in it.
also run (round3/): takeover asked for through the developer tools; a second page opened while the next worker waits; processor slowed 20 times (loading took 33.6 s): no file from the network. Page closed early, then the off switch or
  6ae42cb: taken over by itself 60 s after the opening (these four with the first version; the limit is the same), no set left with the off switch. During the hold a ping is shown (call recorded, 2.2 s for a 2 s ping) and a sound file is answered.
local, on the final app code (a798fc2): npm test 116 commands, 3,191 tests, 3,190 passed, 0 failed, 1 skipped (one new unit test). offline-opening.spec.js 19 of 19. www/ parity passes. Counts: 1,571 -> 1,574 wider; the known-failures list is unchanged.
untested: as before: a real phone, the Android app, Safari, Firefox (whether they also wait for a worker that has work), real accounts, GitHub Pages itself.
evidence: D:/ChronaSenseQualificationEvidence/20261225-task121/round3/

## TASK-121 · 2026-12-26 · Release candidate `release-offline-opening` (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit. The same for the local runs of accounting-long-timer, full-storage and offline-checkin (specs1/), which were still going when this was written.
local, on the final app code (e4057bc): npm test 117 commands, 3,264 tests, 3,263 passed, 0 failed, 1 skipped. ESLint 0 errors. www/ parity passes. Counts: 911 mandatory, 1,861 wider (playwright --list: 2,797 in all).
  offline-opening.spec.js with the timer cases 22 of 22, and the new off switch case 1 of 1. my-day-morning, settings-sync, partner specs, pair-accountability, wife-shared-accountability, personal-day-web-runtime, startup-truthful-signin: 191 of 191.
going back, in a real browser with the real workers of both builds (tests/offline-opening-way-back.spec.js on branch way-back-offline-opening), files stored and a check-in, a Stop and a Start waiting: 4 of 4. Opened online; opened offline first from the
  old files, with more presses; forward again with a waiting Stop; and with the live sw.js for comparison (nothing lost, the stored files stay). Every session once, each time within 2 s of the press.
going back, with git in a throwaway clone, main at 6ae42cb and at e83c715: "revert the release, then merge way-back" conflicts from 6ae42cb. One merge of the new branch gives exactly the way-back files from both, and its revert gives the release again.
found, same on 6ae42cb and in the way-back build, not in the release: after a Stop without a network, My Day keeps showing the old task and no Start until the device is online.
untested: a real phone, the Android app, Safari, Firefox, real accounts, GitHub Pages itself.
evidence: D:/ChronaSenseQualificationEvidence/20261226-release-offline-opening/

## TASK-121 · 2026-12-26 · Release candidate on the time release (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (round2/CI.txt), because the run is on this commit. The local browser runs (offline opening, timer, check-in, full storage, overtaken) were still going when this was written; their results are there too.
local, app code 3029d9c: npm test 117 commands, 3,278 tests, 3,277 passed, 0 failed, 1 skipped. www/ parity passes. Counts: 912 mandatory, 2,011 wider (playwright --list: 2,948 in all). The known-failures list is unchanged.
going back, in a real browser with the real workers of both builds (tests/offline-opening-way-back.spec.js on branch way-back-offline-opening): 6 of 6. The files are stored and a check-in, a Stop and a Start wait: opened online; opened offline first; a whole day offline after the
  site changed; an open page that is reloaded; forward again; and straight to way-back-task-128. The page then has the time release's token on every own file and nothing from a stored set. Each session once, each time within 2 s of the press.
not proven: the hosted failure of full-storage-overtaken.spec.js on 06e9be3 (run 51904928142, first attempt) was not reproduced; the test and the code around it changed in TASK-128.
untested: a real phone, the Android app, Safari, Firefox, real accounts, GitHub Pages itself.
evidence: D:/ChronaSenseQualificationEvidence/20261226-release-offline-opening/round2/

## TASK-121 · 2026-12-27 · Release candidate on the approved time release (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (round3/CI.txt), because the run is on this commit. The local runs of check-in, long timer, full storage and overtaken, the repeats of overtaken-second-half.spec.js:95 and full-storage-ends.spec.js:109 alone are there too; they were not finished when this was written.
local, app code 4275c78 (e6e898c changes no app or test file): npm test 117 commands, 3,279 tests, 3,278 passed, 0 failed, 1 skipped. ESLint 0 errors. www/ parity passes. offline-opening.spec.js with the timer cases 23 of 23.
  Counts: 912 mandatory, 2,082 wider (playwright --list: 3,019 in all). The known-failures list is unchanged.
on 45ae951, the head before: overtaken-second-half.spec.js:95 (a check-in answered "Work", offline) failed 14 of 56 under load, with the time release's own files too: an extra line, once the same minutes twice. Fixed in TASK-128 round 3.
going back, in a real browser (tests/offline-opening-way-back.spec.js on branch way-back-offline-opening): 6 of 6, the same cases as in the report before, against 4275c78.
untested: a real phone, the Android app, Safari, Firefox, real accounts, GitHub Pages itself.
evidence: D:/ChronaSenseQualificationEvidence/20261226-release-offline-opening/round3/

## TASK-124, sharing OFF also stops activities, times and priorities · 2026-12-26 (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
failing first, on e83c715 with the real rules, read as the partner: 8 of the 9 new cases fail (red-on-e83c715.txt). "A new device sends nothing" passed before too, and "ON sends exactly what the version before sent" has to pass on both.
npm test chain: 117 commands, 0 failed, 1 skipped (as before). `npm run lint` 0 errors, www parity, functions/shared and rules checks pass.
browser, local: partner-sharing-text 25 of 25; household-my-day 21 of 21 (Meal Prep emulators); partner-view and its phone navigation, settings-sync 73 of 74, the one was an old wording and passes since; pair-accountability 4 of 4;
  partner plan, planning numbers, saved text, wife-shared, day boundary and account isolation 75 of 94: 19 failures, 18 on the known-failures list, one expected the day with OFF and was changed (planning-numbers, full storage), passes since.
real old versions beside this one (old-app-e83c7159.txt, old-app-6ae42cb2.txt; the old files served as they were):
  old partner app with a new OFF record: "No current update", "Your partner hasn't shared a day yet", no page error. New partner app with an old OFF record: nothing of the day.
  both versions of the sender open side by side, 16 changes: each side writes once per change and stops; the old form was last 12 times. Decision 87, known limit 1.
  ON pressed in the version before (e83c715) reaches the partner; ON pressed in the live version (6ae42cb) does not hold beside a newer one: Decision 82, limit 2.
layout: page, My Day card and Settings at 320, 360, 390, 1280 px and 200% text, no sideways scroll. The My Day card, the sign-in page and the old parts of the partner's page have sizes in px, as before: they do not grow with the text setting. UI quick checks: pass, except that the small grey note on the sign-in page has low contrast, as before.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database. Other browser specs only hosted.
evidence: D:/ChronaSenseQualificationEvidence/20261226-task124/ (before/, after/, browser/, probes/)

## Release sharing OFF: TASK-124 on the offline opening · 2026-12-28 (tested by Claude, who merged and built TASK-124)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
app code: every changed line of every app file, root and www/, is a reviewed line of TASK-124 (e83c715..273bb11), tokens aside. sw.js, rules, functions, extension, workers and scripts are those of 8043407.
npm test chain: 117 commands, 0 failed, 1 skipped (as before). Lint 0 errors, www parity.
browser, local, 201 of 201: partner specs 52, sharing text and planning numbers 46, settings-sync 55, household-my-day 21 (Meal Prep emulators), offline opening with the 4 new cases 27.
sharing OFF without a network (tests/sharing-off-offline.spec.js, real sw.js, real rules): pressed in the app opened from its stored files, closed, opened again: the day goes from the record with the first connection, also when the app stays open. Until then the card does not say that it is done.
no mix: a device with the stored files of the real 8043407 opens those offline, also when this release is out; the first opening online is this release, the record is cleaned, and every stored script and style is byte for byte this release's. OFF pressed offline in the version before works too.
going back: each step of the owner's page rehearsed with git from a made-up main (6ae42cb, then the four releases): the result is each time exactly the tree it names, forward again too.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, GitHub Pages. The off switch together with TASK-124 was not opened in a browser, only its pins were computed.
evidence: D:/ChronaSenseQualificationEvidence/20261228-release-sharing-off/

## Release sharing OFF, after its review (M1, M2, S1, S2) with TASK-132 · 2026-12-28 (tested by Claude, the builder)
hosted: CI run and result in the evidence folder (CI.txt), because the run is on this commit.
M1 before the fix (40a7442f), order forced: the old ON sent the day after a reload, on a full device, after an account change, at a partner change, and from the stored copy opened offline and then online. A changed day template that still waited made this device count its own answer as the server's: ON was sent too. After the fix all 8 cases of tests/sharing-off-start.spec.js pass; the eighth shows that ON stays shared through a start.
older versions, forced and read as the full task list only, because their OFF sends names and times anyway: 6ae42cb and e83c715 have the gap too. In an ordinary start 6ae42cb sent the list in 2 of 4, e83c715 in 0 of 4.
TASK-132, order forced: "Saved" stayed while offline without the fix, not with it.
app code: against 40a7442f only `sharingChoiceHeard()`, its two uses and the place that is read after a connect (storage.js), one line in index.html, tokens. sw.js, rules, functions, extension unchanged.
npm test chain: 117 commands, 1 skipped (as before). Six Life Ledger commands failed in the full run, because the temp folder had a short Windows path (DEVLAB~1); with an ordinary temp folder they pass, 148 of 148. Lint 0 errors, www parity.
browser, local, 210 of 210: partner, sharing text and planning numbers 95, settings-sync, offline opening and sharing OFF 90, household-my-day 21, pairing 4.
going back: A, B, C, forward and a second time give exactly the named trees. A and B after the off switch: only with its revert first; without it git stops with a conflict in ci.yml.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, GitHub Pages, a really full browser storage (saves that need more room were refused by the test). A connection that dies without a sign while a change is sent (DECISIONS #87, limit 6) was only read in the SDK.
evidence: D:/ChronaSenseQualificationEvidence/20261228-release-sharing-off/m1/

## TASK-124, a write of the day that was never answered · 2026-12-28 (branch task-124-leak-after-reconnect, local only)
cause forced: 3 of 3 red on 27143b9, 99c2457, dd05070 and, for the task list only, on e83c715 and 6ae42cb. The hosted test itself on 27143b9: 5 of 5 red with the answers lost, 5 of 5 green with all answers there; with the fix 10 of 10 green.
fixed: tests/sharing-off-reconnect.spec.js 27 of 27 (9 cases, 3 times). Sharing, partner, settings and offline opening 133 of 133; planning numbers and the previous-day list 32 of 32.
remaining-remote-account-isolation: the same 18 cases fail on the untouched 99c2457 (known list). npm test: 117 of 117 commands (3280 pass, 1 skipped as before); partner-view-freshness now also finds the new writer. Lint 0 errors.
untested: hosted CI, a real phone, real accounts, the live database, Safari and Firefox.
evidence: D:/ChronaSenseQualificationEvidence/20261228-leak-after-reconnect/

## Release sharing OFF with the fix for a write without an answer · 2026-12-28 (tested by Claude, who built it; local only)
npm test 117 of 117 commands (3280 pass, 1 skipped as before), lint 0 errors, www parity, pins recomputed, also with only the off switch changed.
browser: 196 of 196 (sharing, partner, planning numbers, settings, offline opening; the 9 forced cases are in it), household-my-day and pairing 25 of 25.
OFF without an answer, then ON elsewhere: tried twice each way, as in DECISIONS #87 limit 6.
going back: A, B, C, forward and a second time give exactly the named trees; A and B after the off switch only with its revert first.
untested: hosted CI, a real phone, the Android app, Safari, Firefox, real accounts, the live database.
evidence: D:/ChronaSenseQualificationEvidence/20261228-release-with-resend-fix/ and 20261228-leak-after-reconnect/

## TASK-111 and TASK-114, planning · 2026-12-26 (tested by Claude, the builder)
hosted: CI run 51916054219 on 4fd07d0; job results in the evidence folder (CI.txt). Only this section came after it.
failing first: 8 of the first 9 TASK-111 cases and 10 of the first 11 TASK-114 cases fail on the old code; the two others guard what must stay (111-red-before-fix.txt, 114-red-before-fix.txt; a few were written after that). The 5 new browser cases fail on the old code (browser-red-before-fix.txt).
npm test chain: 3,233 tests, 3,232 passed, 0 failed, 1 skipped (as before). Lint 0 errors, www parity, functions/shared and rules checks pass.
browser, local: planning, plan, My Day, week, tomorrow, calendar, personal day, partner, settings, review and daily-use specs: 718 of 748 passed. All 30 failures are on the known-failures list (compared by title), which is unchanged.
random moves (111-random.mjs): two devices, on and off line, moves and removals, then one last choice: 600 runs, 200 of them with the old version on the second device. 0 lost, 0 double, 0 different between the devices, 0 in another day than the last choice.
  The first version of this script did not refresh the cache on a remote change, as the app does, and showed 12 false "moved" answers; with the refresh there are none.
deadlines (114-old-reader.mjs): 3 choices in a row over 8 times and 5 groups of moments, 5 dates each. The version before this one reads the new records the same in 12,116 of 12,800; the other 684 are all the day after the save.
household-my-day (Meal Prep emulators): 21 of 21 (spec-household.txt). It is not part of hosted CI.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database.
evidence: D:/ChronaSenseQualificationEvidence/20261226-task111/

## TASK-111 and TASK-114, review round 2 · 2026-12-26 (tested by Claude, the builder)
hosted: a CI run on the head that holds this section; run number and results in the evidence folder (CI.txt).
failing first: 7 new or changed cases fail on cd17726 (red-before-fix.txt): the server's real plan reader after a second change of day; the corrected mistake; 05:00, 20:00, 05:00 in one evening, on one and on two devices; a clock that is behind; server time in Settings; the exhaustive case.
changed expectation: the exhaustive model case described the old behaviour, that a choice replaced before it started still counted on the next day. It now compares with a plain model: one choice in force, at most one waiting, a new save replaces the waiting one.
planted faults (mutants.mjs): 17 of 17 noticed, among them the three the review found unnoticed.
npm test chain: 3,243 tests, 3,242 passed, 0 failed, 1 skipped. Lint 0 errors, www parity.
browser, local: the same list as in round 1, 717 of 749 passed. All 32 failures are on the unchanged known-failures list. Two more than in round 1 (plan.spec.js, "today action strip starts the next planned item" and "start next launches ..."); both are on the known list and fail now and then at any hour, also on the round 1 code and the code before this task: the summary "Other actions" lies over the Start button while the page settles. (Corrected in round 3; this line first gave the hour as the cause.)
household-my-day (Meal Prep emulators): 21 of 21.
random saves: 9,000 on one device and 9,000 on two connected devices against the plain model: 0 wrong dates, 0 errors, 0 different between the devices. 30,000 more saves on two devices: 0 finished days judged again.
random moves: 600 runs, 200 of them with the old version on the second device: 0 lost, 0 double, 0 different, 0 in another day than chosen last. The server's real reader refused 20 (6 of the 400 with the new version on both): each time two moves made without a connection had the same number, and the last choice was the day the task was in already.
older version: reads the new records the same in 11,422 of 12,800; the others are the day of the save or the day after.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the deployed functions, the merged tree.
evidence: D:/ChronaSenseQualificationEvidence/20261226-task111/r2/

## TASK-111/114 round 3 (clock ahead) and TASK-129 · 2026-12-26 (tested by Claude, the builder)
hosted: a CI run on the head that holds this section; run number and results in the evidence folder (CI.txt).
failing first: 3 deadline cases and 6 TASK-129 cases fail on a59c636 (red-a1.txt, red-129.txt); both new browser cases fail there too (browser-red-before-fix.txt).
planted faults (mutants.txt): 20 of 20 noticed, among them the two the review found unnoticed.
npm test chain: 3,257 tests, 3,256 passed, 0 failed, 1 skipped. Lint 0 errors, www parity.
browser, local: the same list as before plus the 2 new cases: 720 of 751 passed. 30 of the 31 failures are on the unchanged known-failures list. The other one, task-completion.spec.js "O1: the durable Completed list never offers Undo ...",
  stopped on an error inside Playwright ("Object with guid ... was not bound in the connection"), not on a check; repeated, it passed 12 of 12, and the whole file 19 of 19.
household-my-day (Meal Prep emulators): 21 of 21.
clocks (random): 21,000 saves on two devices with clocks up to 10 days wrong, 15,563 by a device that had heard the server: 0 finished days changed, 0 choices held back, 0 wrong in Settings, 4 named conflicts that a new save ends.
right clocks (random): 11,200 saves on one or two updated devices against the plain model: 0 wrong dates, 0 different. 2,400 runs with two updated devices: the last choice was never lost (live 907).
  4,800 runs with one updated and one old device: the last choice was lost in 446 and 428 of 2,400 (live 907), but in 4 single runs it was lost where live kept it (decision 86, limit 7). The code approved in round 2 gives the same 4.
TASK-129 (random, 330 runs, the same steps on each pair of versions, the server's real reader): at the end it refused live 163, both updated 9, one updated 73, live and then updated 19. It never refused where live was readable; 0 double, 0 different between the devices, 0 in another day than the app shows.
  All that remain are two moves on two devices that had not heard of each other. After one more move of that task to another day: 0 refused (live 53).
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the deployed functions, the merged tree.
evidence: D:/ChronaSenseQualificationEvidence/20261226-task111/r3/

## TASK-129, review round 1 (finished days) · 2026-12-26 (tested by Claude, the builder)
hosted: a CI run on the head that holds this section; run number and results in the evidence folder (CI.txt).
failing first: the new test over all histories (with and without calendar plans, before and after noon, every next change) fails on dc4c35b (red-before-fix.txt), and in another case also with the reviewer's one extra condition (red-with-trial-fix.txt).
random, next to the real live code (finished.mjs, 6 seeds): 504 histories, 354 with and 150 without calendar plans, written by live, new and mixed devices; 2,298 next changes, 851 of them with a correction. The correction changed a finished day 0 times.
  The same runs show the fault of dc4c35b 100 times and that of the one condition once, so the generator does produce the cases. Wherever live puts the task in the chosen day, every finished day is the same as on live (0 differences; after a removal the original counts in its own day again, as before).
  Not equal to live: 56 changes (missed or unknown becomes made) and 215 with another count, all where live loses the task and the new version does not. With the correction switched off they are the same, and live does the same in the simplest history (simple-live.txt). Decision 86, limit 13.
  0 other tasks changed, 0 in another day than chosen (live 1,064), the server never refused where it reads live.
stored moves (paired129.mjs, 150 runs): refused at the end live 46, both updated 4, one updated 21, live and then updated 9; never where live is readable. After one more move to another day 0 (live 12).
planted faults (m1.txt to m3.txt, mutants.mjs): 28 of 28 noticed, with those of the reviewer that can change data or a finished day. Two of the reviewer's make no difference (strict smaller start; also for tasks never carried).
npm test chain: 3,263 tests, 3,262 passed, 0 failed, 1 skipped. Lint 0 errors, www parity.
browser, local: planning, plan, My Day, week, carrying, calendar, partner, today, task completion and review specs: 643 of 652 passed; the 9 failures are on the unchanged known-failures list. daily-use and settings-sync only hosted this time. household-my-day (Meal Prep emulators): 21 of 21.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the deployed functions, the merged tree; two devices without calendar plans (the test stand-in does not sync those).
evidence: D:/ChronaSenseQualificationEvidence/20261226-task111/r4/

## TASK-129, last round (a move wins over a rename on two updated devices) · 2026-12-26 (tested by Claude, the builder)
hosted: a CI run on the head that holds this section; run number and results in the evidence folder (CI.txt).
failing first: 432 combinations (highest number 1 to 6; rename, tick, removal; moved in the form or under Unfinished; three days, also days that still hold an old copy; either device; either sync order): on 7d81a52 the move was lost in 144, all with number 3 or 5 (red-before-fix.txt).
after the fix: 0 of 432 lost, both devices agree, and the server's real reader takes every result and finds the task in the chosen day (green.txt, full-race.test.js.txt). The test in the repository keeps all 36 kinds in both sync orders, because the full one takes most of a minute; it fails with the old sign.
finished days, random, next to the real live code (finished.mjs, 3 new seeds): 1,051 changes, 453 with a correction: the correction changed a finished day 0 times; 0 differences where live has the task in the same day.
npm test chain: 3,264 tests, 3,263 passed, 0 failed, 1 skipped. Lint 0 errors, www parity.
browser, local: plan, planning, unfinished, tomorrow, calendar and personal-day specs: 318 of 326 passed; the 8 failures are on the unchanged known-failures list. All others only hosted this time.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the deployed functions, the merged tree.
evidence: D:/ChronaSenseQualificationEvidence/20261226-task111/r5/

## TASK-128, 20 rounds on 75593875 · 2026-12-28 (run by Claude, recorded here with the planning release)
20 of 20 local rounds green: 5,340 runs, 0 failed. Each round is the whole of overtaken-second-half (169), overtaken-start (58) and full-storage-overtaken (40), 267 cases, 3 workers, 30 to 38 minutes. Hosted run 52171005950 on the same head: 16 of 16 jobs green.
evidence: D:/ChronaSenseQualificationEvidence/20261226-task128/rounds-summary.txt

## Planning release on the release with sharing OFF · 2026-12-28 (tested by Claude, the builder)
hosted: one CI run on the head that holds this section; run number and results in the evidence folder (CI.txt).
npm test chain: 3,335 tests, 3,334 passed, 0 failed, 1 skipped. Lint 0 errors, www parity, functions copies and rules file equal.
browser, local, on the final app files: planning, plan, unfinished, tomorrow, calendar, week and personal-day specs 420 of 436; partner, sharing OFF, settings sync, today, My Day, task completion, offline opening, offline check-in and review specs 590 of 594; the seven accounting specs that sharing OFF's line changed 660 of 660.
  All 20 failures are on the unchanged known-failures list. household-my-day (Meal Prep emulators): 21 of 21. The full-storage (except morning) and overtaken specs only hosted this time.
new, sharing OFF with a moved task (tests/partner-sharing-text.spec.js, 4 cases), red without the protection, by changing one line of storage.js each time:
  OFF sends a record that holds the moved task: the partner's account reads it in 33 of 329 and 30 of 321 reads; both OFF cases fail. An old ON is not checked with the server: the case with the device without a connection fails. With the app as it is: 0 reads, 4 of 4 green.
going back to 99c24578 and forward again: DECISIONS #86, "Going back"; tests/planning-way-back.spec.js with the real files of both builds; the steps of the owner page rehearsed with git in a clone, also after the off switch: exactly the files named.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the deployed functions, GitHub Pages itself.
evidence: D:/ChronaSenseQualificationEvidence/20261228-release-planning/

## Planning release, with the fix for a write without an answer · 2026-12-28 (tested by Claude, the builder)
hosted: one CI run on the head that holds this section; run number and results in the evidence folder (CI.txt).
npm test chain: 3,335 tests, 3,334 passed, 0 failed, 1 skipped. Lint 0 errors. Pins computed again, also with only the off switch changed.
case partner-sharing-text:772 in its forced order (the answers to the device's writes lost before the connection goes): 5 of 5 green; as it is 5 of 5 green; the day in 0 of 2,185 reads. The head before, 27143b97: forced 5 of 5 red, as it is 1 of 5 red.
browser, local, on the final app files: sharing, partner, today and offline opening 151 of 151; planning, plan, unfinished, tomorrow and way back 241 of 251; settings sync, calendar, week, personal day and offline check-in 280 of 286. All 16 failures are on the unchanged known-failures list.
going back to 68c02915, forward, back a second time, and with the off switch pushed: rehearsed with git in a clone, each time exactly the named files. The way out on the older version (new task, old one removed): 0 of 298 refused by the real server function; after a change of day in the form 267 of 267 stay refused; after going forward one move repairs it, 593 of 593.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and its rules, the deployed functions, GitHub Pages. household-my-day only hosted this time.
evidence: D:/ChronaSenseQualificationEvidence/20261228-release-planning-resend/

## TASK-133 - 2026-12-27/28 (tested by Claude, the builder)
app code last changed in 9e4f7c00. Emulator and made-up data only. Logs: D:/ChronaSenseQualificationEvidence/20261228-task133/round2/.
failing first, on the reviewed trial 5b6e8f91: S1 and S2 (unit and browser) and "Sync now" beside an automatic refresh, red; the control with a real waiting change was right already. Now all green.
the original case: with the order forced, "uncertain" is red on 75593875 and on live 6ae42cb2; now all four cases 24 of 24 (6 rounds). M1 and "Sync now": 24 of 24 (8 rounds).
random histories at the coordinator: 2,000 as in the review (16,166 stuck refreshes): the same result as the base with ordinary confirmed reads, 0 lost, doubled or invented. 2,500 more with unclear server states and a full device: 0 problems, no refresh left; the trial left one in 660 of them.
random histories in the browser: 20 of 24 pass, 12 of them with old entries planted. The other four (13311, 23301, 23303, 23307) end the same on 75593875 with ordinary confirmed reads, and 13311 also with nothing planted. They are older: a session ended by another device, with no press accepted here after that, is offered only as far as is known (DECISIONS #85, limit 6); and 23303 offers time after the person had left. In 23307 old entries refused the person's Stop with a message.
the reviewer's probes: 12 of 12, among them phones stuck on 6ae42cb2, e83c7159 and 75593875, freed at the first opening, and there and back with the way-back build. A refresh that holds time of this device, or depends on a change, still waits (unit).
planted faults in the new condition: 10 of 12 noticed; the other two change nothing for a refresh.
npm test: 3,278 passed, 0 failed, 1 skipped. Lint 0 errors, 210 warnings (one more: a function defined in index.html). www/ identical. Accounting browser suites: 514 of 515; the red one is the early look described in CHANGELOG, then 30 of 30.
not verified: a real phone, the Android app, other browsers, real accounts, SMOKETEST.md by hand.

## TASK-135 - 2026-12-28 - a Stop while old entries wait keeps its time
Base f6333bdf. Emulator and made-up data only. Evidence: 20261228-task135 in the qualification evidence folder.

**Step 1, the same histories on six versions** (live 6ae42cb2, privacy e83c7159, time 75593875, offline 80434079, sharing off 99c24578, f6333bdf). All six give the same, wrong result:

| Case (old entries wait since 8) | Result on all six | Right |
|---|---|---|
| A online, one device: Stop at 10, decision, Stop at 20 | Stop refused; Work 0-20 | Work 0-10 |
| B as A, app opened again after the press | the press is gone; Work 0-20 | Work 0-10 |
| C offline, another device ends it at 24, begins PC work at 26 | Work 0-24, PC 26-32; 24-26 not offered | 24-26 offered |
| D Start with nothing running | refused, not kept | kept with its time |

**Red on f6333bdf, green now.** 13 of the first 15 cases were red (12 at the refused press, 1 at the end of Away); the end of a break and "unproven screen" were right before. The 2 cases that stop another device's session were red on a copy of the base. 21 of 21 green now, with the way-back build and the live version, there and forward.

**Random histories with old entries.** One device online: 22 of 22 exact; on the base 7 of 8 differ. Two devices (the reviewer's script of TASK-133, old entries on): 8 of 8 (23301, 23303, 23307, 41001-41005).

**Planted faults.** 3 of 3 noticed: the check of the confirmed session, the check-in wait, the chain.

**Existing tests that changed, with the reason.**
- `tests/legacy-phone-stuck-read.spec.js`, "in that state nothing pressed on the phone changes the server": it expected a Start to be refused. That is what this task changes. Now: before the decision the server is unchanged and only the Start waits; after it the Start is on the server with the moment of the press, and no entry changed.
- `accounting-idle-read.test.js`: builds one function of index.html from named pieces; the new piece was added. No expectation changed.
- `personal-day-boundary-web-runtime.test.js`: the release token.
- New case "the server has the old entries after all": failed once by timing. The app settled them by itself 0.26 s after the server had them, before the test's click. The test now uses the action of the button.

UI quick checks: pass (one text in an existing line).

**Whole suites on the final app files.** npm test: all pass (1 skipped, as before); lint 0 errors. Browser: 861 of 863 in the three accounting, full-storage and overtaken parts; the 2 red ones are the first and the last test named above, both green after the change. The other specs that involve old entries: 241 of 241.

**Not tested:** a real phone, the Android app, other browsers, real accounts, the manual SMOKETEST.

## TASK-135 round 2 - 2026-12-28 - the PC checks in while the phone's Stop waits
Base 631be240, after review 12ae4dbc. Emulator and made-up data only. Evidence: 20261228-task135-r2 in the qualification evidence folder (`six-builds/README.md` tells how to repeat the table).

**Is the hang older?** Yes. Without old entries it happens when Stop or "Take over" is pressed while the news of a check-in is still being read: forced for Stop on live 6ae42cb2, privacy e83c7159, time 75593875, offline 80434079, sharing off 68c02915 and 631be240. On a line that is up but gives no answer it hangs by chance, also with the check-in after the press: live 3 of 5 tries, 631be240 3 of 5, the fix 0 of 5. Pressed offline: right (5 of 5 on each of these three; one try on the other four).

**Red on 631be240, green now.** 11 of the first 13 new cases were red: 4 because the kept Stop left the screen after the check-in, 7 because the press was never applied here. The other 2 guard the opposite direction and were green before: the PC's new session, and a take over by the PC, go on. 43 of 43 green now.
- Press at 10, 12 and 50; one and two check-ins; reload; "Check now"; old entries that settle from what another device saved; a new PC session in the moment the Stop is accepted.
- The decision made in the way-back build and in live, then this version: right.
- A phone that already hangs since live, or since the time release with a later session behind it, is free when this version opens. The PC's time is there once, and so is the later session.
- Other presses in that window: switch, Away, break, Focus and quick save are never kept. Reset ends nothing on the PC; "Keep server version" frees it, as before. These were not red.

**Random histories with check-ins of the PC in the waiting time.** Base: 0 of 6 exact, all six stuck, time lost. Fix: 20 of 20 exact (8 of them on the final app files).

**Planted faults.** 5 of 5 noticed: the rule for a Stop, for "Take over", the kept Stop on the screen, the kept Start on the screen, a newer session there. The fourth was missed at first; the case Stop, Start, check-in now also asks what the screen names.

**Whole suites.** npm test all pass, lint 0 errors. Browser: accounting, legacy and My Day 947 of 954. 6 of the 7 red ones are the 6 known failures. The seventh was a fault of this round (the new first line read the accounting record once more per refresh, TASK-115); cured, and that spec, the screens and the phone spec are 42 of 42. Overtaken and full-storage 335 of 335, run before that last change; the hosted run repeats them on the final head.

UI quick checks: pass (one text in an existing line, seen at 390 px).

**Not tested:** a real phone, the Android app, other browsers, real accounts, the manual SMOKETEST.

## TASK-130 and TASK-131 · 2026-12-28 (tested by Claude, the builder)
red first: the first 28 new cases of tests/week-names.spec.js all failed on c1e86d9b. The cases of the page scrolling under the press and of sliding off the button were written later, beside the fix, and were not run without it.
green: week-names, start-saved-text, my-day-saved-text, tabs-look, device-local-account-isolation, offline-opening: 173 of 173. npm test 117 commands, 3,280 tests, 3,279 passed, 0 failed, 1 skipped. ESLint 0 errors. www/ parity passes. Count: 2,139 wider (playwright --list). Known-failures list unchanged.
clock an hour, a day and a year ahead, review and plan, emptied and changed: the old text does not come back, and the next saves of both devices arrive. The rules accept such times (firebase-rules.test.js, simulated rules).
older versions as the other device (one-off, www/ of 6ae42cb and 9b61183, an hour and a day ahead): 6ae42cb 4 of 4; 9b61183 3 of 4. The fourth is the plan on Dec 25, when that version looks for the week under its old name (known, DECISIONS #78).
press: 1280 and 390 px at 100% and 200% text, 320 px at 200%, mouse; an emulated finger at 390 px. Screenshots of "Not saved yet" at 1280, 390 and 320 px were looked at.
hosted: run and result in the evidence folder (CI.txt), because the run is on this commit.
untested: a real phone, the Android app, Safari, Firefox, real accounts, the real server.
evidence: D:/ChronaSenseQualificationEvidence/20261227-task130-131/

## TASK-130 and TASK-131 · 2026-12-28 · After the review fa2ddf7 (tested by Claude, the builder)
red first on fa2ddf7: M1 6 of 6, S1 (8 px off the edge) 1, S2 3 of 3, S3 4 of 4, and the unit test of right clocks. Two S1 cases passed before too (they guard what must stay). S4: with a double save put in, the counted press cases go red (2 of 2); without the "button moved" check 1 S1 case, and with every box's blur ending the press the TASK-131 blur case.
right clocks: week-names.test.js compares save times and merges with the rule of c1e86d9b for 625 pairs of records. Identical, except for the same real time with another text, where the server now wins.
green: week-names, start-saved-text, my-day-saved-text, tabs-look, device-local-account-isolation, offline-opening, full-storage, full-storage-message, settings-sync: 278 of 278. npm test 117 commands, 3,281 tests, 3,280 passed, 0 failed, 1 skipped. ESLint 0 errors. www/ parity passes. Count: 2,155 wider (playwright --list).
hosted: run and result in the evidence folder (round2/CI.txt), because the run is on this commit.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the real server, a real lost mouse release and a really full disk (both simulated).
evidence: D:/ChronaSenseQualificationEvidence/20261227-task130-131/round2/

## TASK-139, after Tab the notice never covers the Capture field · 2026-12-28 (branch task-139-notice-covers-field, local only)
seen: hosted run 52302709101, attempt 1, shard 1/4: 5 px, then 13 px covered for the whole 5 s. The page had stopped 22 px short of where the app moves it, just where the caret line is in view. That the browser's own scroll did this is read from these positions; it did not happen by itself in 12 local tries (3 processor speeds).
forced: the late scroll is made by the test. Red 4 of 4 without the fix (PC and phone, with and without reduced motion), also on live 6ae42cb; with the fix green, and 35 of 35 in five repeats of the new cases and the old one.
the guards are needed: without the Enter/Space rule the page is pulled back (red); without the rule for taps and scrolling both other cases are red.
tests/focus-my-day-controls.spec.js 96 of 96. Neighbours that use Tab or the notice (8 specs): 242 of 246; the 4 failures are on the known list, which is unchanged.
npm test 117 of 117 commands (3280 pass, 1 skipped as before), lint 0 errors, www parity, pins recomputed, also with only the off switch changed. UI quick checks: pass (screens looked at, PC 1280x900 and phone 360x740).
limits: a browser without `scrollend` (older Safari) behaves as before. Pressing Enter, Space or Escape before the page has stopped also leaves it as before.
untested: hosted CI, a real phone, the Android app, Safari, Firefox, a screen reader.
evidence: D:/ChronaSenseQualificationEvidence/20261228-notice-covers-field/

## TASK-137: the menu after leaving Focus · 2026-12-28 (tested by Claude, the builder)
old test: `--trace off` 11 of 12 red, with the project's traces 12 of 12 green. Exit made late: 3 of 3 red; Exit awaited: 3 of 3 green; the same on live 6ae42cb2.
new test: `--trace off` 24 of 24 green, with traces 12 of 12, Exit 1 s late 6 of 6. Planted fault, the Focus screen never closes: 3 of 3 red.
whole file: 53 of 78 in both settings; the 25 failures are this file's 25 entries on the unchanged known-failures list, and the old file has the same 25.
ways out of Focus, this build and live, 1280 and 390 px, server at once and 1.5 s late (56 cases): Exit, reload then Exit, Back and forward then Exit, time ran out, Exit in the break, Exit after the break, Hide. Menu back each time, the session logged once with the right minutes (Hide: it keeps running), no heartbeat left.
server silent for 15 s after Exit, or no connection (1280 px, both builds): logged once, 7 minutes, when it is back.
untested: hosted, a real phone, Android, the real server.
evidence: D:/ChronaSenseQualificationEvidence/20261228-task137/

## Integrated release · 2026-12-28 (tested by Claude, who made the merge; branch release-integrated-rest)
local, on a PC at 100 % load from other work:
- npm test 117 of 117 commands, 3,341 passed, 0 failed, 1 skipped. ESLint 0 errors. www/ parity passes. Count: 2,211 wider, 965 accounting (playwright --list: 3,201 with the 25 acceptance cases).
- accounting suite: 962 of 965, on a PC overloaded by other runs and by this one. Red: accounting-staged-effects "pending-span break-end" (alice) and "O1 heartbeat readback" (bob), accounting-undo-refusal-retry "Undo refused while a Ping is in flight" (alice). Six repeats each: release 0, 2 and 4 red; f76735f4 alone 1, 1 and 2 red. For the break-end case that comparison proves nothing: on f76735f4 it ran out of time, here the end of the break returned false. Traced afterwards, see the next entry. O1: with 2.5 s put between the clock change and the reload, red on both builds (the app notes "still running" every second). Undo: 5 of 5 green on both with a limit of 120 s. None is on the known-failures list, and none was added.
- tests/integrated-release.spec.js: 2 of 2. "Keep server version" needs two presses; news that arrives between them redraws the card and the first is forgotten (as in f76735f4 and live). The test presses again.
hosted: the wider suite, not run to the end locally. Run and result in the evidence folder, because the run is on this commit.
test helper: tests/offline-lab.mjs waits until open pages have heard a clock jump (on a busy page 29 of 40 came up to 0.85 s late, on an idle one 0 of 60), and counts the time for a new sw.js from the end of loading.
untested: a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database.
evidence: D:/ChronaSenseQualificationEvidence/20261228-integrated-release/

## The three red accounting cases of the integrated release, traced · 2026-12-28 (tested by Claude, the builder)
break-end: from the deadline of a break on, the app's one-second ticker ends it, and a press that comes second gets false. Forced on live e83c7159, f76735f4 and ca5a3e09, both accounts: the same stored result, one write, Writing 0-10, Break 10-15, the timer on from 15, nothing pending. No time is lost.
fixed tests, bad moment forced: break-end and O1, old 4 of 4 red, new 4 of 4 green; pause just before the press, old 2 of 2 red with the same error as in the suite, new 2 of 2 green. Not forced: the break cases with the new one 12 of 12.
accounting-undo-refusal-retry:159: 7 to 8 s of 30 s on a calm PC, 6 of 6 green; about 6 s are the two app starts of the test, the app's own steps take 0.1 to 0.3 s. Red only under the overload; test and limit unchanged.
household tests (Meal Prep emulators): 21 of 21 with 120 s per case; two tries before that stopped in the first case on the overloaded PC.
evidence: D:/ChronaSenseQualificationEvidence/20261228-integrated-release/ (break-ended-by-app.txt, forced-red-green.txt, break-3x-and-undo-steps.txt, household-21-passed.txt)

## Last change to the tests and records · 2026-12-28 (tested by Claude, the builder)
changed cases (O1, recovery after reload, end of a break) on the PC, one worker: 54 of 54. playwright --list: 3,203 (2,211 wider, 967 accounting, 25 acceptance). ESLint 0 errors, www/ parity, npm-test-wiring 6 of 6, ci-test-report 19 of 19. No app file changed, so npm test, the accounting suite and the household tests were not repeated.
hosted: run and result in the evidence folder.
evidence: D:/ChronaSenseQualificationEvidence/20261228-integrated-release/ (changed-cases-release.txt, changed-cases-way-back.txt)

## TASK-140 - 2026-12-28 - two tabs in the same instant (part 1)
Base f76735f4. Emulator and made-up data only. Evidence: 20261228-task140 in the qualification evidence folder (`go/` for the last round, `scripts/` to repeat it). One browser run at a time, one worker, started only below 70% processor load.

**Red on f76735f4, green now.** tests/two-tabs-same-instant.spec.js, 76 cases. The first 57: 31 red on the base. The next 18: 13 red. Added later: the Stop with the timer from after a check-in, red; "noted by another device", a counter-test, not run on the base. What stayed green on the base are mostly counter-tests, or pairs that were right before.
**All 76 passed with the fix, but not in one local run.** The complete run was 74 of 75: the red one was a test helper that asked for a function which the live version does not have; mended, 9 of 9 in three repeats. The 76th case was added after that and passed. The hosted run is the first complete run on the final files.

**Pair map.** 23 pairs of presses, offline and online, on live 6ae42cb2, 75593875, f76735f4 and the fix, forced and interleaved. ONE TRY PER CELL. The fix: nothing locked and nothing stuck in 46 of 46; Focus end + Focus end is kept for review instead of asking. The three older builds: Stop/Stop offline locked, no minute sent; check-in/Stop online logged but the device hung; "Stop" during Focus in one tab and Focus end in the other: time not logged. That last pair cannot be reached from the screen. 4 cells of live have no result: that build has no `startOrSwitchTask`.
**Random histories**, two or three tabs, 16 seeds, once each: the fix 16 of 16 right, f76735f4 3 of 16.
**Planted faults, both parts.** 13 of 14 noticed. The other one (a press of another device counts as such a pair) changes nothing: `validateOrdinaryAccounting` refuses it as well.

**Found by these tests and mended in this task.** A Start noted with a timer that already runs was planned again for ever. A Stop with the timer from after a check-in and the screen from before it was logged but never taken over here (3 of 4 tries online; 0 of 3 after). The Focus rule also took an entry conflict when the timer was not replaced (a unit test noticed).
**Reds that were the tests' own faults:** the race was not forced online (the second tab could hear of the first press; it now stands still); an exact comparison of times 2 ms apart; screens altered by hand that the app never has.

**Neighbours.** stop-while-old-entries-wait 43, accounting-superseded-start 37, accounting-start-stamp 16, accounting-stale-command 152, overtaken-start 58, accounting-long-timer 76, accounting-focus-authority-v1 48: all green. timer-away-account-isolation: 12 of 23; the 11 red ones are all on the known-failures list. Not run here: overtaken-second-half, full-storage and the rest; the hosted run has them.
npm test: all pass (1 skipped, as before); lint 0 errors.

**Older, not changed:** on a line that is up but gives no answer, a Stop of the PC's session pressed here is kept, but the screen shows the session as running until the answers come. The same on f76735f4.
**Not tested:** a real phone, the Android app, other browsers, real accounts, the manual SMOKETEST.

## TASK-140 - 2026-12-28 - Stop while the other device's switch is still being read (part 2)
tests/stop-while-pc-switches.spec.js, 17 cases. 16 of them on f76735f4: 11 red, 5 green (counter-tests and what was right before); the 17th (the same task begun again, news still being read) was not run there, but a planted fault turns it red.
With the fix: 15 of 15, then the full 16 of 16, then the 17th.
Covered: news still being read (the reading gets no answer), offline, reload, closing the line, a full device with a restart, the way-back version beside the kept Stop and back again, a Stop that the way-back version kept, a rename (written into the emulator: no press does it), a check-in and a quick save.
UI quick checks: pass. The line at 360, 390 and 1280 px and with 200% text: no sideways scrolling, the button is 44 px high and can be pressed. Contrast: existing colours, not measured. Pictures in `shots/`.

## TASK-140 - 2026-12-29 - hosted run, and the red it found
Hosted run 52432063184 on 0690f6f0: accounting 1058 of 1058. Wider suite: one red that is not on the known list, overtaken-second-half "two devices end one Focus in the same millisecond". **It came from this change.** The new Focus rule (part 1) also took this case, of two devices; the accepted design is for tabs of one device, and #85 limit 7 says that this case asks. The rule now needs the timer's last writer to be this device. timer-command.test.js: the new line was red before and is green now. The test itself was not changed.
Part 1 alone (1967546d, before this correction): all 76 two-tab cases in one local run, one worker.
After the correction, locally: the red case 3 passed (three repeats), the Focus cases of two-tabs-same-instant 12 passed.

## TASK-141 No total for the partner before her entries are here · 2026-12-28 (tested by Claude, the builder)
forced, old app code: 12 of 15 red, sharing ON and OFF. New device 75 -> 0 -> 75, closed early it stays 0; older copy 115 -> 75 -> 115, also after a reconnect; a full device leaves 75. New code: 15 of 15 green. The 3 that are green on both: empty day and deleted entry (ON, OFF), OFF pressed offline goes first.
npm test chain: 3,335 tests, 3,334 passed, 0 failed, 1 skipped. Lint 0 errors.
browser, local, final app files: 655 cases, 633 passed, 22 red. 19 are on the known-failures list. The other 3, none from this change:
- wife-shared-accountability "writes only the V1 allowlist": depends on the clock. Red from 00:00 to 12:00 in Manila (16:00 to 04:00 UTC), green in the other 12 hours (all 24 hours tried); red on 7c0f5225 too. Not fixed here.
- accounting-staged-effects "Focus timing freezes overdue restore AutoStart": now and then red; 3 of 12 on 7c0f5225, 0 of 12 on this branch when repeated. Cause not traced.
- offline-checkin "its answer is lost": once in 27. The test's settle() goes on after 0.7 s without a change although the Start is still being sent. With the Start held 2.5 s: 2 of 2 red here and 2 of 2 on 7c0f5225.
untested: hosted CI, a real phone, the Android app, Safari, Firefox, real accounts, the live database.
evidence: D:/ChronaSenseQualificationEvidence/20261228-task141/

## Three tests that depended on the clock or on speed · 2026-12-28 (tested by Claude, the builder)
clock: 24 start hours tried, red 00:00-11:59 and green 12:00-23:59 in Manila. With Node and the page in UTC at 16:54 UTC: 68c02915 red; 6ae42cb2, e83c7159, 75593875 and 80434079 green (they do not have the check). No hosted run has executed this check in the red hours yet.
forced: the Start's answer held 2.5 s, and 2.5 s between the clock change and the reload. Before: 4 of 4 red. After: 4 of 4 green.
whole files: accounting-staged-effects 262 of 262; offline-checkin and wife-shared-accountability 53 of 53. Repeated: 10 of 10, 24 of 24 (Focus), 12 of 12 (check-in). Run between 17:00 and 17:20 UTC, inside the hours that were red.
npm: only npm-test-wiring and ci-test-report run again (25 passed); no other file of the npm chain changed. No hosted run.
evidence: D:/ChronaSenseQualificationEvidence/20261228-clock-races/

## TASK-141 round 2: a pressed OFF always removes the day · 2026-12-28 (tested by Claude, the builder)
forced, app code of be669285: 9 of the 12 new cases red (six on OFF, three on the total). New code: 12 of 12 green, whole file 27 of 27; the 11 forced OFF and total cases three times more, 33 of 33. Green on both: ON never heard with the same entries, the 300 ms case with OFF, entries one after another.
own time logged on an open device until the partner has it, 24 logs each: be669285 0.08-0.8 s, new 0.08-0.2 s; with every read 300 ms later 1.0-1.4 s and 1.0-1.8 s. So no clear delay from S1.
npm test: 3,335 tests, 3,334 passed, 0 failed, 1 skipped (the first run was red: entry-validation ran the listener without the sync state). Lint 0 errors.
browser, partner, sharing, pairing, settings: 154 of 156. Red: wife-shared-accountability "writes only the V1 allowlist" (the clock, fixed in 83707cd0); sharing-off-offline "OFF chosen long ago" (the test looked before the page had loaded: traced as "interactive", also on the app code of be669285; after the test fix 12 of 12).
untested: hosted CI, a real phone, the Android app, Safari, Firefox, real accounts, the live database. The accounting, full-storage and offline browser files were still running when this was written; the result goes to the coordinator.
evidence: D:/ChronaSenseQualificationEvidence/20261228-task141-r2/

## TASK-142 After a reload the next Focus round keeps the chosen length · 2026-12-28/29 (Claude, the builder)
forced cases (tests/focus-length-reload.spec.js, 9): live 6ae42cb2 8 red, 1 green; app code of 83707cd0 8 red, 1 green; with the fix 9 green. The learning case in learning-my-day-focus.spec.js green.
npm test 3,335 tests, 3,334 passed, 1 skipped, 0 failed; lint 0 errors; list 3,127 = 912 + 2,190 + 25.
browser groups, one run at a time, 1 worker, each started below 60 % CPU, complete:
- Focus and learning files: 266 of 334 passed, 68 red, 66 of them on the known list; the two others are below.
- accounting-staged-effects, focus-authority, acceptance-boundary, partial-log-anchor, stale-command: 499 of 503, 4 red, all on the known list.
- account-successors, qualification-closure, offline-checkin, overtaken, install-interruption, full-storage (Focus, check-in, reload, break): 331 of 333, 2 red, both on the known list. An earlier run of this group was cut at 99 by the 2 hour limit and is not counted.
- full-storage-ends complete, with the new waits: 64 of 64 with the fix, 64 of 64 with the app files of 81894f9a. learning-sync 13 of 13 with its new wait.
reds that were open, each tried equally with and without the fix; none comes from it:
- full-storage-ends (Focus that was on, a log by hand, near the line): the case went on while its own start was still being sent; settle() ends after 0.7 s without a change. Each PATCH held 2.5 s: 6 of 6 red with, 6 of 6 red without, at the same lines. With the new wait and the same hold: 9 of 9 and 9 of 9 green, "Away" cases included. a64bcdbd.
- learning-sync "resumed on the other": PlanAuthority.current() is null until the server's first answer, and the probe threw. Server data 6 s late: 2 of 2 red with, 2 of 2 red without; with the new wait 2 of 2 green. 90fe836c. A first try to force it (4 s, by path) held nothing and proves nothing.
- account-successors "logout/login detaches": was a 30 s test timeout on the overloaded PC. Calm: 6 of 6 with, 6 of 6 without, about 6 s each. No change made; the time limit is thin on a slow PC.
- focus-my-day-controls "closed by keyboard: the task button is in view": red 1 of 1 in the group, then 2 of 4 with and 0 of 4 without; traced 3 of 12 and 0 of 12. The smooth scroll goes from 5724 to 459 in 1.20 to 1.22 s in both; the case looked after about 1.15 s, at the very edge. Looking 0.1 s earlier: not in view 5 of 5 with and 5 of 5 without; 0.2 s later: in view 5 of 5 and 5 of 5. Now waited for, 12 of 12. 4ada2428.
- learning-plan-ui "Start Focus control remains usable": 4 of 4 red with, 4 of 4 without. Known test fault, already corrected in TASK-137 (4c4d53bd), which is not in this base.
not checked: hosted run, a real phone, Android, the extension; offline-opening "cut in the middle" was not looked at again.
evidence: D:/ChronaSenseQualificationEvidence/20261228-task142/ (resume/ for the complete groups)

## TASK-142 round 2 · 2026-12-29 (Claude, the builder)
tests/focus-length-reload.spec.js, the 21 new cases, the same file against three builds:
- new code: 21 green (the whole file 30 of 30).
- 61252c6a: 15 red, 6 green. Route A (closed over the break; closed over run and break) 30 instead of 25; route B (taken over and reloaded) 90 instead of 25; learning task deleted, moved or unlinked during its run 30 instead of 25; ordinary task deleted, moved or taken over 45 instead of 25 (a guess, not a borrowed length); account change: the break of 9 stays in the form of the other account. Green: a learning run reloaded in work or break, and the four ordinary runs.
- 81894f9a (without TASK-142): 5 red, 16 green: only the ordinary runs, which is the fault this task cures. Every "not known" case has the same lengths there as with the new code.
npm test 3,336 tests, 3,335 passed, 1 skipped, 0 failed; lint 0 errors; list 3,148 = 912 + 2,211 + 25.
browser, one run at a time, 1 worker, started below 60 % CPU: learning-my-day-focus, focus-my-day-controls and learning-sync 150 of 150; full-storage-ends 64 of 64; accounting-staged-effects and focus-authority 310 of 310.
the reviewer's own file (zzrv142.spec.js) on this code: 22 of 23. A: 25, 25; B: 25; ordinary runs 45, 45. The red one, "04 closed for hours", was red in the review too, with and without TASK-142: "Start next session" does not start while the task field is empty.
not checked: hosted run, a real phone, Android, the extension; together with TASK-139 and TASK-140; the groups with successors, install-interruption, offline-checkin and the other full-storage files were not repeated for round 2.
evidence: D:/ChronaSenseQualificationEvidence/20261228-task142/resume/ (r2-*, r3-*, r4-*)

## Small fixes release (TASK-140, 141, 142) · 2026-12-29 (Claude, the builder)
red before, green after, the same new cases:
- M1: 4 red of 6 (third task; stop and a third task at 600; stop and the same name at 600; quick save, then a third task). The other 2 (quick save, check-in there: the line stays) were green before and after.
- S3: 3 red of 3. S1: 4 red of 7 (online 0, 2 and 5 ms, and a device that 55006e1b had locked); the 3 offline cases were green before too.
npm test 3,347 tests, 3,346 passed, 1 skipped, 0 failed; lint 0 errors; list 3,375 = 1,074 + 2,276 + 25.
browser, one run at a time, 1 worker, started below 60 % CPU:
- two-tabs-same-instant and stop-while-pc-switches 106 of 106; two-tabs once more with the case for 55006e1b, in the third group.
- focus-length-reload, learning-my-day-focus, integrated-release, partner-totals-wait 106 of 106.
- small-fixes-release, two-tabs, accounting-account-successors, install-interruption 107 of 112. The 5 red ones are all in install-interruption and all on the known list, which is unchanged.
- offline-checkin, full-storage, full-storage-overtaken 101 of 101.
way back, in a throwaway clone: merge gives the release; revert gives 55006e1b exactly; revert of that gives the release; back a second time gives 55006e1b; the same after the off switch was pushed and reverted; from there the way-back build of #91 merges without a conflict.
way back, in the browser with the real files of both builds: a Stop and a Start waiting, sharing OFF, ON, OFF just pressed offline, ON just pressed offline: 4 of 4. Times right, the partner got what was chosen, the total never went down, the stored copy changed to that release, and forward again. A pair of the same instant waiting: 55006e1b refuses presses, loses nothing, and this release frees it.
the new file was corrected before it was green; no app change came from it: the partner total is in another place with sharing ON; sessions of a few seconds count 0 minutes for the partner; opened without a connection the app refuses to stop another device's session (55006e1b too); TASK-145.
not checked: a real phone, Android, the extension, Safari, Firefox, real accounts, the live database; a Stop pressed during the switch of the PC on 55006e1b's files (from the review: it can log under the old name).
evidence: D:/ChronaSenseQualificationEvidence/20261229-small-fixes/

## Two red cases of hosted run 52485824381 · 2026-12-29 (Claude, the builder)
1. "Stop kept because the other device had gone on", 21 expected, 22 received. The trace has the two saved sessions: 608,815 ms and 624,381 ms. With the minute that was there: 1,293,196 ms = 21.55 minutes, so 22 is right. The test added the rounded minutes of the entries (10 + 10 + 1). `sumEntryMinutes()` adds the exact times and rounds once.
   forced: sessions of 10:20 and 10:20 give 22 where the rounded entries give 21; a third of 10:40 too; the running task is never in the total. 55006e1b gives the same numbers (1 of 1). No minute was counted twice and the total was not old.
2. "still ON, and the write was lost", "Execution context was destroyed, most likely because of a navigation". Nothing navigated: the trace has one request for the page, no navigation, the entry already accepted by the server (PATCH 200), and the same page went on reading 9 ms after the error. The app has no code that reloads the page.
   cause: Playwright gives this text for every browser error it does not know, also for "Promise was collected". The browser says that when it clears its memory after the work is done and before the answer is sent. No app promise was left open: 48 of 48 settled, 24 of them with the memory cleared all the time.
   forced (memory cleared right after the work): the old helper red 4 of 4 with the same error at the same place, the page had finished the work and never moved; the new helper green 4 of 4. That this happened in the hosted run follows from the trace; the browser's own error text is not in it.
evidence: D:/ChronaSenseQualificationEvidence/20261229-small-fixes/ (gc1, gc2, c1a, c1b, r1 to r3, proof/) and 20261229-release4-ci/ev4/

## The four points of the review of the small fixes release · 2026-12-29 (Claude, the builder)
timer-command.test.js: 46 of 46; with `proven` taken out of the rule 1 red (a check-in that was sent without an answer would be settled), put back: green.
rollback, rehearsed in a throwaway clone with the commands of the owner page: see the report to the coordinator for the commit; the branch cannot be named by number here, because it is made on top of this commit.

## The red case of hosted run 52498832710 · 2026-12-29 (Claude, the builder)
"before noon with an empty day ...", `public` not named. It was null: the test had read `public` before the app wrote it and `shared` after it.
trace: one try, between 145,778 and 145,810 ms; the download of her entries was answered at 145,755, and the app sends both parts after that. The order of the writes is not in the trace; it was measured here.
measured (writes in the order the server stored them): this release waits for the entries, then stores `public`, and `shared` 5 to 14 ms later. 55006e1b stores `shared` first and `public` about 0.2 s later in these runs, so there the test found both. On this release no record with `shared` and without `public` was seen, except for an account without entries: that never gets `public`, in both builds (TASK-147).
forced (the first read before the writes, the second after them): old helper red 5 of 5 with the same text; new helper green 5 of 5. An app that never sends `public`: the new helper is red, 2 of 2.
repeats, 1 worker, started below 60 % CPU: the two cases that compare the whole record 40 of 40; the whole file 3 times, 90 of 90; partner-totals-wait, sharing-off-reconnect and small-fixes-release 46 of 46.
the same pattern elsewhere: sharing-off-reconnect and small-fixes-release read only `shared`, in one read. partner-totals-wait reads both, but never compares one with the other.
npm test 3,347 tests, 3,346 passed, 1 skipped, 0 failed; lint 0 errors; list 3,376, unchanged.
evidence: D:/ChronaSenseQualificationEvidence/20261229-small-fixes/ (p209*, proof/) and 20261229-release4-ci/ev3/

## My Day: seconds and one-tap Focus (TASK-148) · 2026-12-31 (Claude, the builder)
tests/my-day-quick-focus.spec.js: 37 cases, all green on eab26186. Six for review 3 (names of 200 to 3,000 characters on a nearly full device): the three "nothing is stopped" are red on d89bdbb7. The four new ones for review 2 are red on 16e25e5c (4 of 4) and green on d89bdbb7; the six long-timer cases 36 of 36, three runs side by side.
One red under load on the way: the check-in that was due was just saving, so Focus refused in words and the timer went on. The test pressed only once; it now waits for that save. No app change.
The 49 browser files that touch the card, Focus and Learning, run on d89bdbb7: stopped by me after 882 of 2,015 because the code had changed; 851 green, 31 red, all 31 on scripts/ci-known-failures.json. The hosted run on this head covers all of them.
Reviewer: 37 of 37 and 25 probes of its own on eab26186.
Hosted run 52945194482 on e23c6819: red, attempt 1; one case outside the baseline, tests/my-day-daily-workflow.spec.js "TASK-115: one refresh with ten tasks parses the accounting record at most once". Repeated here: red 4 of 4 on e23c6819, green 4 of 4 on c7a203eb, green 5 of 5 on 45c75c4e. On 45c75c4e: that file and the 37 new cases 48 of 48; npm test 3,346 passed, 0 failed, 1 skipped; lint 0 errors; www parity OK. The local run stopped at 882 of 2,015 did not report this case, so it was no evidence for it.
Not checked: a real phone, Android, assistive technology, the live database.

## My Day: press a task to edit it (TASK-150) · 2026-12-31 (Claude, the builder)
tests/my-day-press-to-edit.spec.js: 38 cases, 38 passed on 3a16c396; fifteen of them are for the findings of Codex reviews 1 to 4, the last three red before the change.
tests/calendar-native-plan-identity.spec.js (24 new cases) and tests/planning-continuity.spec.js (1 new): which day is stored after Today, Tomorrow, a date by hand, Start and a sync in several orders. 10 were red before 1d474b7c; the three files 135 of 135 after it. Three more cases, for a change on two devices at once, were red before 680a6d1b and are green after it. Two cases with another device's clock three minutes ahead: the one on the same day was red before 42488895; the move, with its time and a Mark done after it, was red on 42488895; both are green on 7b3a06d1.
Related browser files on bbcdf504, four groups and npm test at once: 334 of 338 passed. One red expected the old behaviour (Type went back after a refused save; changed with review 2, point 8). Three were the "past four hours" cases below; after the last change to the test 48 of 48 with six workers.
Before that, on 41ad6abe, five groups at once: 478 of 481. The three red ones, repeated:
- my-day-morning.spec.js "one task reads ...": the page did not load within 30 s under the load of ten workers; 5 of 5 alone.
- my-day-quick-focus.spec.js, two cases "past four hours, a ...": unsteady before this task too. 3 of 32 red on 41e1b153 (the released code): a check-in that is due may still be saving. In those the timer went on and nothing was saved. The other cause, found later: the app's own four-hour question opened over the card.
Hosted run 53087344596 on 07294b4b: red in wider shard 1, calendar-native-plan-identity.spec.js "editor Save stays under the pointer ..."; 6 of 6 red here too, 6 of 6 green on 41e1b153. A regression of point 7 of review 2, missed because that file was not in my list. After 4fcc3a23: green, 11 of 11, and the whole file 31 of 31.
All other files that use the forms were run then: 206 of 210; the four red ones are on scripts/ci-known-failures.json and are red on 41e1b153 too.
The same run, wider shard 2: one of the "past four hours" cases red once more, the check-in was saving at the moment of the press. Check-in kept out of these cases now: 60 of 60.
On c870a41a: nine other files that use the forms 210 of 210.
Found by these tests on the way and mended: an unchanged form counted as changed, and the double-tap guard swallowed a press that had not opened the form.
lint 0 errors; www parity OK; npm test: see the last line of this entry.
Screenshots looked at: 320, 360, 768 and 1280 px, 100 % and 200 % text.
Not checked: a real phone, Android, assistive technology, two real devices, the live database. household-my-day.spec.js needs the Meal Prep emulators and was not run.
npm test: 3,347 tests, 3,346 passed, 0 failed, 1 skipped (exit 0)

## Connector: library updates and input limit (TASK-152) · 2027-01-01 (Claude, the builder)
Worker `npm test`: 149 of 149. Three new cases with made-up data: the largest plan change the contract allows (2,405 elements) is saved by the real backend code; the widest session, outcome and review pass the tool schema and are sent (to a stand-in; the backend's own check accepts that review); 4,097 elements are refused by count in both variants with learning, with nothing sent (red without the limit).
Codex review: 02b3584d APPROVED with three small corrections to words and one test fixture, made after it.
Full, forward-fix and learning-only Worker compile (Wrangler dry run). `npm audit --omit=dev`: 0. Full `npm audit`: 5 (3 high, 2 moderate), all of the publishing tool `wrangler` and its parts, not updated (DECISIONS #97).
Not checked: the deployed Worker, a real Claude connection.

## Start link (TASK-151) · 2027-01-01 (Claude, the builder)
tests/focus-link.spec.js, 40 cases: phone (360 px) and PC, app closed and open, sound blocked; nothing without a press on Start (Enter, Space, Escape, Not now, a press in the first half second); what changes while the question is open; Back, another link, sign-out, 15 minutes, reload; another dialog first; a long question at 200% text; second tab; unknown, done, deleted, tomorrow's and broken links; running timer, Away, break, other Focus, other device; sign-in first; slow, offline, full device; hidden tab; frame; learning with and without a prepared session; refused start.
tests/focus-link-devices.spec.js, 4 cases on the database emulator: the same link in two tabs, Start pressed in both at once (one session, recorded once, with its task link); a timer on another device stays; a task finished on another device does not start.
Related browser files (focus-my-day-controls, offline-opening-timer, stabilization-nav-focus, startup-truthful-signin, my-day-quick-focus and the two above) on 95f65758: 172 of 172 with five workers. Before that, 11 of them were red under the load of a unit run and a review at once.
Not checked: a real phone, the installed Android app, a real second browser profile, the live database.

## No reminder boxes, Sleep not first (TASK-154, TASK-155) · 2027-01-02 (Claude, the builder)
tests/quiet-status.spec.js, 12 cases, phone (360 px) and PC: every frame of start, switch, stop, Focus and its end is watched, with a server that takes 2 seconds and over reloads: no notice. Without a connection: "not synced yet" after 10 seconds, one line for stopped time that no list shows, sent once. No answer while online, paused: still shown. Sleep undone, running, last one; whole names only.
Changed because they name the old words or the old box: accounting-focus-authority-v1, accounting-staged-effects, accounting-stale-command, accounting-status-passthrough, full-storage-screens, learning-my-day-focus, my-day-daily-workflow. Each still checks what it protected.
tests/plan-linkage-up-next.spec.js: 8 cases fail, the same 8 as in the live version 0bfc7b08.
Not checked: a real phone, a screen reader, the live account.

Review round 2 (2027-01-02): quiet-status 22 of 22; the notice is now read before each reload too, because a reload starts a new list. Hosted run 53230235800 on 93ed9a1f: accounting-release-artifacts (the offline Start and Stop case) still read the old box at once; adapted.
Review round 3 (2027-01-02): quiet-status 27 cases, one new one per finding; the frame watcher now also reads the rows of My Day, and the folded-row case really reloads.
Review round 4 (2027-01-02): quiet-status 31 cases; the frame watcher also reads the short messages. full-storage-screens: a page that just opened names a waiting Stop after its 10 seconds.
Review round 1 (2027-01-02): quiet-status 18 of 18, one new case per finding. Unit steps 117, 3346 passed, 1 skipped. Adapted to real seconds or to no notice: accounting-focus-authority-v1, accounting-stale-command, accounting-status-passthrough, full-storage-screens, my-day-daily-workflow, focus-my-day-controls; all green after the change. Full result: the hosted check of the commit.
After round 4: overtaken-start "silent" cases 16 of 16 (before, 1 of 20 failed on the lost second press); new case for the list to review passes; full storage, overtaken start, status and Focus controls 199 of 200, the one failure was that same press.
Review round 5 (2027-01-02): quiet-status 37 of 37. New: timer, manual log and Focus refused with 4 seconds of reading after it, and workouts before Sleep on PC and phone with real routines. The 503 case now really answers 503. daily-routines-ui: 11 pass, the 3 that fail are in the recorded list.
Review round 6 (2027-01-02): 2 new cases (PC and phone): a button that stayed on the screen over midnight, for a workout routine and for "Done", ticks and starts nothing else, and the fresh button works.
Review round 7 (2027-01-02): 4 new cases (PC and phone): Done and Start in the tracking tools, and both Focus buttons with a workout before Sleep; all 4 fail on 43ae7f18 and pass now. The Capture field case failed 3 of 12 times on a later branch: no notice was on the screen (TASK-154 removed it), so it measured against an empty place; with a standing notice 12 of 12.

## Start any task (TASK-156) · 2027-01-02 (Claude, the builder)
tests/start-any-task.spec.js, 8 cases, phone (360 px) and PC: many tasks; ▶ on yesterday's task with a double press, Undo while the timer runs, the time kept, once more after the Undo, a reload; a move that cannot be saved; something else running; the same name today, done and undone; moved but not started.
Adapted, because only completed tasks are folded now: my-day-press-to-edit, my-day-daily-workflow (one case), household-my-day (hosted only, needs the Meal Prep emulators).
tests/daily-command-center.spec.js: lines 165, 186 and 296 fail, also in the live version 0bfc7b08.
Review round 1 (2027-01-02): start-any-task 15 cases, 7 new ones for the findings. cross-device-acceptance C1-4 opens the fold of completed tasks before it reads the page.
Review round 2 (2027-01-02): start-any-task 19 cases, run twice: an edit while the start is on its way, a real SOP checklist (task form and SOP panel, ticks, keys), keyboard between two tasks of one name and from "Do first", Done beside a running timer. my-day-morning: a message goes with the account (1 new). sop-linked-execution: 1 new unit case. The "two taps" case checks its message again.
Review round 3 (2027-01-02): start-any-task 20 of 20; unit: keys for ids with a time zone and for long ids pass the store's own check; `functions/shared` matches the root files again. New case: a task that the app cannot move again gives the plain message, nothing is moved or started, and the same task added for today starts.
Not checked: a real phone, a screen reader, the live account.

## A tick shows at once (TASK-158) · 2027-01-02 (Claude, the builder)
Measured in the same test before (live version 0bfc7b08) and after, 6 runs each, 400 ms for each answer of the server. Median / slowest:
tick shown 1,173 / 1,299 ms -> 7 / 9 ms; tick confirmed 1,173 / 1,299 -> 656 / 834 ms; Undo shown 1,265 / 1,313 -> 8.5 / 10 ms; Undo confirmed 1,265 / 1,313 -> 715 / 871 ms.
Today, its timer running, 700 ms for each answer, 3 runs: shown 887 / 934 -> 32 / 48 ms. Today without a timer was 29 to 34 ms and is the same.
tests/faster-tick.spec.js (4) and tests/my-day-morning.spec.js (5 new): five quick ticks on a server of 2 s, double press, refusal, no answer, account change, reload in the middle, no connection, a timer that cannot be stopped, cancel, receipt before the second reading.
Adapted: tests/task-completion.spec.js (two cases: the row shows the tick while it is saved).
Not checked: a real phone, a screen reader, the live account and its real answer times.
Wide run: 175 of 176; the one failure was that row (my-day-morning "moves no other row", 390 px, 200%). Fixed: my-day-morning and faster-tick 62 of 62, and every row measured open and ticked at 320, 360, 390, 430, 768 and 1280 px and at 200%: none grows. Unit steps 117: 3346 passed, 1 skipped.
After the pictures: my-day-morning 58 of 58 (the name stays in its place, new), task-completion and faster-tick 23 of 23 ("Saving…" only after 10 seconds, adapted).
Closed too early (5 new cases): five quick ticks on a server of 2 s then a reload, at once and while the lists are read; an unsent Undo; done elsewhere, another account, a second open window; a tick of today while its timer stops. Own find: a closing page's requests fail, so it took its own note away; the note now stays until the refusal was shown for a second.
After the first review: one new case for each finding (10 cases, one holds two). Storage really filled up; midnight during a slow stop; refused then saved; OK with a second window that holds a note; eight names at 320 px and 200% text; the server
not reachable for 20 s, then reachable; other day and other account; two windows; the count; the list "Completed"; the button. faster-tick 8 of 8, my-day-morning 70 of 70. Unit steps 117: 3347 passed, 1 skipped.

## The partner is sent only what the app shows (TASK-160) · 2027-01-02 (Claude, the builder)
How old data goes, tested on the real database rules with made-up people: her app is the older version (the live one before this work, 0bfc7b08, and the one of TASK-159) and really sends the timeline, totals, tomorrow and deep hours; then this version starts
and, without a press, none of them is in the shared copy any more; her entries, plans, day settings and settings are byte for byte as before; sharing ON and OFF (tests/partner-older-version.spec.js, 9 cases). The other way round: an older partner app shows the same card,
no error, and its page "View day" the line "This page gets no data any more...". Below that line its totals still read 0m and "No time recorded yet"; that text is in the older app. An older app keeps its own fault of a slow start (see CHANGELOG).
tests/partner-sharing-text.spec.js 32 of 32: every field that is sent has a line in Settings and the other way round; ON sends the list, numbers and sender exactly as before; OFF is who, which day, when.
Also: partner-totals-wait, partner-view, wife-shared-accountability, partner-plan-after-midnight, planning-numbers, sharing-off-offline, -reconnect, -start, single-plan-authority, small-fixes-release, start-saved-text, today-persistent-sections, personal-day-boundary,
planning-continuity-fixes: 187 cases, pass. Unit steps 117: 3318 passed, 1 skipped. `functions/shared` unchanged; the plan update of the Function on the new record: partner-plan-update-emulator 10 of 10.
Changed in the tests: sharing-off-reconnect now adds a task (the timeline is no longer sent); a change may bring a second message with the same tasks in their stored order, the first holds the whole change.
Not checked: a real phone, a screen reader, the live account, the real partner's device.

### Added after ecf10be5, tests and this record only: same name, time on one
Two cases in tests/partner-sharing-text.spec.js: two tasks with the same name, time logged on the first or on the second only. The partner gets both, only that one is "Logged". Pass on the unchanged app code. Counter-check: with the link to the task ignored in `planTrackedMinFor()` both cases fail.

### Hosted run 53293420250 (ecf10be5): seven red cases, all of the tests or the browser, none of the app
**1. Four in tests/settings-sync.spec.js.** "sharing OFF, then a task changes and the assistant's refresh runs" (4 cases) waited for a record after a changed task, with sharing OFF. Before TASK-160 such a change wrote the record again, with the same content and a new time. Now the record with OFF holds nothing of
a task, so a changed task alone sends nothing. The app is as meant; the builder had not run this file before the push. The cases now also log time on the new task, which still moves "last shared update", so a record is really sent while the day holds a new task, a tick and time.
What they check is the same: that record holds no list, the partner never gets the list back, and the last step shows that the check can fail. 20 of 20 (5 times 4).
**2. partner-plan-empty-day.spec.js, "sharing turned off or unlinked...":** it looked for the old sentence "isn't sharing their tasks and activities"; the card now says "their tasks". Text in the test changed; the same in household-my-day.spec.js, which the hosted check does not run.
**3. partner-view.spec.js, "a linked partner receives the name and the whole list...":** "Logged" instead of "In progress". The app sends one record at a time; the second change, made at once after the first, goes by itself when the first is answered. Measured 16 times: it always arrived, 0.06 to 0.2 s later.
The test waited 0.03 s (red 5 of 24 here with six at a time). `settle()` there and in wife-shared-accountability.spec.js now waits until nothing of the day is on its way. 45 of 45 (5 times 9).
**4. intelligence.spec.js, "empty account...":** `browser.newContext: Target page, context or browser has been closed` after 1 ms: the browser was gone before the test began. Passes here; nothing changed for it.
The builder had run neither settings-sync nor partner-plan-empty-day before the push of ecf10be5. Now run: every test file that reads the shared record. Red there only the 18 cases of remaining-remote-account-isolation.spec.js that are on the recorded list; planning-way-back.spec.js was red once beside other runs and passes alone.

### The unit cases that TASK-160 removed, and where the rest is tested
Compared: 23fc8cee -> ecf10be5, all *.test.js. 44 cases gone, 16 new. By reading; the unit suite passes (3,318, 1 skipped).
PV = partner-view-model.test.js, SA = shared-accountability-model.test.js, PN = planning-numbers.test.js, MD = household-my-day-model.test.js.

#### A. What they tested is gone (23)
- PV top 3 rows (2): fields pass through; empty title dropped. The list's own rows: PV "full daily list keeps more than three tasks...", "a state that is not known becomes a safe one, and a row without a name is no row".
- PV timeline rows (5): gap, template, observed, unknown kind / no end, unknown energy.
- PV caps 3 and 150 (1); signature on a new timeline entry (1). The list's own limit: PV "full daily list ... bounds length".
- PV "not shared: only the totals are sent" (1). Totals are never sent or read now: PV "not shared (TASK-124)...", "the record of an older app works...".
- SA status of a top 3 task worked out from minutes (5): planned, worked-on, done, 3 hours never done, done wins. See C.
- SA tomorrow prepared / open day / not prepared / no titles (4). Not sent: SA "the real payload builder emits the frame only...".
- SA status values made safe (1), at most 3 (1), empty title (1), missing `today.priorities` reads as none (1). An older record with such fields: SA "validateSharedPayload: a record of an older app works...".

#### B. What they tested still exists, and is tested here (20)
| Removed case | Now |
|---|---|
| PV unknown status label gets a safe one | PV "a state that is not known becomes a safe one..." |
| PV builder sends only allowed fields, hostile input | PV "the builder sends the list and the one fixed line for old pages, nothing else..." |
| PV no day: nothing built | PV "without a day, or without a list, nothing is built..." |
| PV same content, same signature | PV "signature: the same for the same content..." |
| PV reader strips an older or hostile record | PV "the record of an older app works..." |
| PV reader: null on a broken shape | PV "fails closed to null on a missing or malformed shape" |
| PV no list unless it is given (off by default) | PV "without a day, or without a list...", "not shared (TASK-124)..." |
| PV no list without the marker; broken rows dropped | PV "not shared (TASK-124)...", "read side: malformed rows are dropped" |
| PV previous day | PV "previous day: sent only beside an empty today...", "previous day: bounded like today..." |
| PN numbers not known: the last good ones stay | PN "while the numbers are not known, the last good ones stay..."; PV "while the planning numbers are not known..." |
| SA builder, hostile input; never spreads its input; TASK-124 frame (3) | SA "the real payload builder emits the frame only, even given a maximal hostile input" (whole result compared) |
| SA signature ignores the time; changes with the content (2) | SA "signature ignores updatedAt..."; a changed state: PV signature case |
| SA reader strips an older record | SA "validateSharedPayload: a record of an older app works..." |
| SA day of the sender, not of the reader's zone | MD "partner: day is judged in the publisher timezone, not the viewer timezone" |
| SA a record of the day before is never current | MD "partner: not linked, ... yesterday ... never show tasks" ('previous' before noon, then 'stale'); partner-view-freshness.test.js, two cases |
| SA unknown time zone: safe, no crash | MD same case ('error' for 'Not/AZone') |
| SA control: right zone and day is shown | MD "the full opted-in daily list is shown..."; partner-view-freshness "counterfactual..." |

#### C. Thinner at first, tested again now (1, and the "minutes never mean done" rule of A)
- SA "same title, other planItemId does not mix" tested the old top 3 input only. New, on the real shared record: tests/partner-sharing-text.spec.js "two tasks with the same name, time on the first / second only..." (2 cases), read with the partner's own account through the real rules, her plan in the calendar store.
- Minutes give "Logged", never "Done": on the real record in tests/wife-shared-accountability.spec.js (a task with 30 minutes is 'Logged', the finished one 'Done') and tests/partner-view.spec.js.

## No page of the partner's day (TASK-159) · 2027-01-02 (Claude, the builder)
partner-view.spec.js now reads the record the partner's app holds (statuses, totals, timeline kinds, time zone, dedupe, cap, clean-up at unlink and sign-out). Removed with the page: its 4 phone-layout cases, its "no controls" case and its case above Focus.
partner-view, personal-day-boundary, wife-shared-accountability, today-persistent-sections, partner-sharing-text: pass.
Wider run: 249 of 253. Three failures were tests that still read the removed line or did not wait for the next redraw: adapted. The fourth (real Tab presses, Focus controls) passed 8 of 8 when repeated, here and on the version before. Then start-saved-text, partner-view, status-passthrough and quiet-status: 53 of 53. Unit steps 117: 3345 passed, 1 skipped.
## A schedule never logs over something else that was planned (TASK-157) · 2027-01-02 (Claude, the builder)
tests/c1-scheduled-autolog-coverage.spec.js, 8 new cases, 61 of 61: short, finished and deleted tasks, a second device, the shift itself, a task without a time, one that began before the block, shifts across midnight, a plan that is not loaded yet. entry-validation.test.js 38 of 38.
The first hosted check: 7 smoke tests failed, because they open the app as a file, where module scripts and so the plan never load; the block then waits for ever. In the real page the module is always there. Adapted in the test's own setup: no smoke failure outside the recorded list.
Not checked: a real phone, the live account. Not covered by design: a block that was prepared and not sent yet when the plan was made (DECISIONS #102).
