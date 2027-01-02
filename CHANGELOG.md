# ChronaSense — Changelog

## TASK-018 — formal closure after owner real-use acceptance; TASK-016 planning (docs only, 2026-10-21)
base: origin/main `57754a3dad6817cc00bcc99fbfcf4b6939b35ce7` (the TASK-018 performance squash, already merged
  and deployed under separate owner authorization). Branch `docs/task-018-closure-task-016-plan`.
changed:
  - TASKS.md: TASK-018 `status: review` -> `status: done`, with a new top `closure` block recording owner
    real-use acceptance PASS, the merged squash, the Pages deployment, the verified gate numbers, the
    Firebase-unchanged evidence, the honest Undo/p95 limitation and every carried-forward limitation.
  - TASKS.md: new TASK-016 entry at `status: todo` (planning authorization only, NOT implementation),
    carrying the audit finding and the required solution properties.
  - docs/TASK_016_PROMOTION_RELIABILITY_DESIGN.md (new): the full TASK-016 audit, root-cause analysis,
    bounded design, test matrix, acceptance plan, risk/rollback, review requirements and GO/NO-GO.
  - No runtime code changed. No Firebase redeployment. No www mirror change. No index.html change.
tests: no runtime change to test. See TEST_REPORT.md "TASK-018 closure verification".
→ TASK-018 `done`; TASK-016 `todo` pending a separate owner GO.

## TASK-015 — post-rebase F3 rewrite and docs (branch: task-015, 2026-10-15)
base: rebased by the lead onto origin/main `2411ee4`, then cleanly onto `8abe63b` (TASKS.md-only delta). Tokens: governed = `20261014-task014-normal-tracking-hud-v1`;
  Brain Dump = `20261015-task015-plan-tray-v1`.
changed:
  - tests/brain-dump-plan-tray.spec.js: both F3 tests made deterministic. Claims are held in flight with __bdHold,
    the queue depth is asserted, then the holds are released; the two-tab test runs in both settle orders. The
    cross-tab false-conflict toast assertion is dropped, because that copy is pre-existing protected-layer
    behaviour. The same-tab double tap keeps its toast assertion (reviewer S2).
  - TASK_015_HANDOFF.md: post-rebase state, results, stuck-claim investigation, known limitations; S3 is an open
    follow-up.
  - No production code changed.
tests: see "TASK-015 post-rebase" in TEST_REPORT.md.
→ status stays `review`.

## TASK-015 — Unified My Day + Brain Dump V1 planning tray (branch: task-015, 2026-10-15)
base: origin/main `cbd82fc` + planning commit `d29f508`. Not pushed, not merged, not deployed.
changed:
  - brain-dump-ui.js: My Day tray rendered into `#bd-plan-tray` by the existing module (`renderTray`, `trayDays`,
    `trayDateHint`, `trayRowHtml`, `trayButtonHtml`, `trayOrder`, `toggleTray`, `showAllTray`, `trayPlace`). Today reuses
    `doToday()`; Tomorrow uses the new DOM-free `scheduleTo()` extracted from `confirmSchedule()` and is offered only when
    `dayForScheduledDate(date, '')` resolves to `next(current()).id`. Midnight guard refuses a tap rendered for another
    day ("The day just changed — check where this goes.") and writes nothing. Pending ids show "Still confirming…" with
    no Today/Tomorrow. Up to 5 triaged rows + "Show all (N)" inline; up to 3 untriaged texts read-only + "M to triage"
    (opens the Brain Dump view). Expanded state per device in `ta3-bd-tray-open` (try/catch). `render()` and
    `refreshBrainDumpSurfaces` refresh the tray; `globalThis.refreshBrainDumpTray` exposed.
  - index.html: one `<section id="bd-plan-tray" hidden>` after `#planning-continuity-section`; one line
    `globalThis.refreshBrainDumpTray?.()` in `refreshAuthoritativePlanSurfaces()`; one stylesheet link; Brain Dump
    import-map + entry-tag token `20261012-brain-dump-action-attribution-v1` -> `20261015-task015-plan-tray-v1` (7 URLs).
    Governed token unchanged.
  - brain-dump-tray.css (new): `.bdt-*` and `#bd-plan-tray` only; 44px touch targets at <=520px.
  - personal-day-boundary-web-runtime.test.js: `BRAIN_DUMP_RELEASE` pin moved to the new token; old token retired.
  - www/: regenerated mirror (`npm run mirror:www`).
  - CODEMAP.md: Brain Dump section documents the tray.
tests: tests/brain-dump-plan-tray.spec.js (14 cases, all pass). See TASK-015 in TEST_REPORT.md.
blockers: none.
deviations: Brain Dump view's existing pending copy "Still confirming a previous action…" kept as-is (F11 forbids
  changing existing tests that pin it); the tray uses "Still confirming…". F6 "refused claim" exercised as a rejected
  claim transaction (definite transport failure).
→ status set to `review` in TASKS.md. Gate if accepted: approved (held), per the task.

## TASK-013 — integration and closure (2026-10-14)

Owner-authorized fast-forward of origin/main `bc71f14..e123059` (reviewed `d158084` + TASKS.md approval commit), then
documentation-only lifecycle closure. Independent review PASS. Hosted CI run 38662124556 success; Pages run 38662124031
success. No application runtime, Firebase, Cloudflare, Worker, Function, OAuth or secrets change; no production data
mutation.
changed:
  - TASKS.md: TASK-013 `approved` -> `done`, with integration and closure records.
  - CHANGELOG.md, TEST_REPORT.md: closure entries.
→ TASK-013 `done`. TASK-014 not started (owner decisions D-2, D-4 pending).

## TASK-013 — FIX FIRST rework R1–R3 (branch: task-013, 2026-10-14)
Reviewed candidate `6d9dbb9` → independent review FIX FIRST. Only the owner-authorized R1–R3 corrections;
no runtime, Firebase, Worker, Function, OAuth or production change; TASK-014 not implemented.
changed:
  - tests/daily-use-reliability.spec.js (R1) `knownFailure()` now runs immediately before each contract
    assertion, after setup and explicit preconditions: recovery prompt content and no remote timer (F-1);
    clean exit logged once (F-2); persisted running session and heartbeat before termination (F-3);
    quick-log overlay, Continue button and exactly one created entry in memory and slot (F-4/F-5); both
    retro logs created locally with exact instants, in memory and slot, and a remote push (F-6/F-7).
    (R2) D-2 asserts the quick-log entry before Stop and exactly one quick-log + one Stop entry after;
    S5 native asserts `schedule` was called. F-4 relabelled EXPECTED FAILURE (DESIGN_DECISION_NEEDED);
    the S6 toast assertion is commented as stub-dependent.
  - docs/RELIABILITY_BASELINE_V1.md (R3) F-4 → D-4; F-5 frequency unverified; TASK-014 dependencies
    (D-1/D-2/D-4) and red-zone reach; forced `ta3-session-started` flag + reopen-with-auto-start gap;
    stub-vs-SDK differences (offline `once()`, rejected vs pending writes, reconnect order); stub-dependent
    toast; clock description; mutation M2/M3 evidence.
  - TASK_013_HANDOFF.md, TASKS.md, TEST_REPORT.md: rework evidence and re-review instructions.
tests: see TASK-013 FIX FIRST rework in TEST_REPORT.md.
blockers: none.
deviations: none.
→ status stays `review` in TASKS.md for targeted independent re-review; no merge or push.

## TASK-013 — Daily-Use Reliability Baseline V1 (branch: task-013, 2026-10-14)
Owner-direct, test-hardening only. Base `origin/main` `bc71f14`. No production runtime, schema, rules, auth,
Worker/Function, CI or infrastructure change.
changed:
  - tests/daily-use-reliability.spec.js (new, 29 Playwright tests): real index.html/storage.js runtime with a
    persisted, room-partitioned Firebase stub and a controlled persisted clock; covers reload/termination
    recovery, ping ownership, delayed pings, notification permission (browser + fake Capacitor bridge),
    notification-tap quick log, offline log/reconnect, account separation, manual-vs-automatic precedence,
    cross-midnight and retro-log identity. 7 reproduced pre-existing failures kept explicit with `test.fail`
    (raw failures with `T13_STRICT=1`).
  - docs/RELIABILITY_BASELINE_V1.md (new): reliability matrix, confirmed failures F-1..F-7 with repro steps,
    coverage gaps, platform verification, design decisions D-1..D-3, device acceptance checklist, and the one
    recommended next task (TASK-014: notification-tap quick log records the completed block, F-4 + F-5).
  - TASKS.md: TASK-013 owner-direct entry.
tests: see TASK-013 in TEST_REPORT.md.
blockers: none.
deviations: STATUS.md / CODEMAP.md not updated (no code structure moved; STATUS left to closure). Doc drift
  noted, not edited: CODEMAP "Ping delivery (sound + modal)", DECISIONS #17 and QA.md's quoted doPing guard
  text no longer match `doPing()` (D-1).
→ status set to `review` in TASKS.md; no merge, push or deployment.

## TASK-012 — production rollout and closure (2026-10-14)

Owner-authorized staged rollout of reviewed runtime `b8c2f31`; no runtime change during rollout or closure.
deployed:
  - RTDB rules: REST PUT of `git show b8c2f31:firebase.rules.json`; live parsed-JSON SHA-256 `197cc3be…38fa20`
    (was TASK-011 `bc4cac30…cab6e`, captured for rollback).
  - Function `chronasenseActionApi`: gcloud source-only update from a git-archive of `b8c2f31` functions/ (55 files, every
    blob verified, LF, no node_modules); revision `-00006-xor` -> `-00007-mon`; service account, ingress, memory, CPU,
    concurrency, max instances, timeout, VPC, secret binding v1, env names/values hash and invoker unchanged;
    minInstanceCount absent before and after; unauthenticated /v1/query and /v1/command -> 401 AUTH_REQUIRED.
  - Worker: `scripts/deploy.mjs` (plan, dry run, then the owner ran `--confirm`: the session permission guard blocked an
    agent-run confirmed deploy) with the five plaintext bindings recovered from known-good `626afd01…` into the
    gitignored vars file (values never printed; file deleted afterwards); active version `ebdbbd1c-418a-4123-ae8a-6dbf83a610bc`
    with all five plaintext bindings, the HMAC secret and OAUTH_KV. No binding was lost this time.
oauth: the owner re-authorized the same connector under the new consent text; the library's default revokeExistingGrants
  replaced the TASK-011 plan.write grant (verified by hashed grant keys: old absent, new one with all three scopes).
acceptance: 11 tools; canary `act1_82041c20-2ab4-4fa8-8357-275536ad7d0c` moved `api1_bd46a3e6…` from `cal1:2026-10-21`
  to `cal1:2026-10-22`; exact replay idempotent; one current item (see TEST_REPORT.md).

## TASK-012 — R1 lost-update fix (branch: task-012, on top of 55647d0)

Targeted cross-model review FIX FIRST, R1 (HIGH): a stale api1_ cross-day move could overwrite a newer accepted owner edit,
because the commit-time guard was the source's writer stamp (updatedAt + updatedBy) and the client can produce different
accepted content under the same stamp. Local only; nothing pushed or deployed.
changed:
  - Guard replaced by a server-timed move lock: the Function takes `moveLock { actionId, destination, at }` on the source
    with a PUT conditional on the source child's exact content (ETag; `at` = server timestamp); the rules refuse every
    ordinary write while it is active (60 s from `at`), refuse another move's lock and any client-chosen lock time, and
    accept the atomic relocation only under this action's active lock. (A conditional multi-path PATCH does not exist:
    RTDB answers `if-match` on PATCH with 400.) Predicates: actionMoveSourceStamp removed; actionMoveLocked,
    actionMoveLockExclusive, actionMoveLockServerTime, actionMoveLockRespected added; plan_create cannot write a lock.
  - functions/src/user-scoped-rtdb.js: `lockActionPlanItemForMove`; plan_move claims no longer carry a stamp;
    `relocateActionPlanItem` refuses a lock on either end. functions/src/plan-read.js: `itemRevision` excludes a lock
    (unchanged for every unlocked item). functions/src/plan-mutation-action.js: lock (re-take once if expired) -> relocate;
    another action's active lock -> CONFLICT `item-move-in-progress`; rounds 4 -> 6.
  - F3 (DECISIONS #38) / F4 (engine comment) wording only.
  - Tests: R1 same-stamp title / completion / time / duration (Function suite and real emulator through the Function),
    lock-window refusal, foreign/expired lock, 4 rules-mutation attacks, 2 new engine anchors, 1 client compatibility case.
unchanged: client runtime, index.html, www/, Worker, every non-api1_-move behavior.

## TASK-012 — api1_ cross-day move gap closure (branch: task-012, on top of 400c770)

Owner-direct follow-up: "Move my ChatGPT gym task to Friday" must succeed. Local only; nothing pushed or deployed.
changed:
  - scripts/firebase-rules-builder.mjs + generated firebase.rules.json: `api1_` fence children gain `moveIn`/`moveOut`
    branches for a `plan_move` token (one atomic multi-path update: destination created absent-only with the source's
    next relocationRevision; source tombstoned with movedToDayId only while live and carrying the token's writer stamp;
    each end checked against the other's new state) and `actionRelocationImmutable` for ordinary owner writes;
    `actionRelocationRefused` now applies to plan_create. Six new mutation-proven predicates. Nothing else changes.
  - functions/src/user-scoped-rtdb.js: `plan_move` token claims (action, kind, destination, source, item, source
    stamp/writer) and `relocateActionPlanItem` (one PATCH of exactly the two item paths under calendarPlanFences).
  - functions/src/plan-mutation-action.js: `plan_move` moves an `api1_` item (same id, next relocation, source move
    tombstone), freezing the destination origin first; refuses `bdp1|`, and a move back onto the item's own tombstone;
    a refused relocation is re-observed once so a racing edit reports STALE_REVISION.
  - Worker: plan_move description; README. Docs: DECISIONS #38 (supersedes #37's V1 move refusal), API doc §10,
    CODEMAP, functions README, TASK_012_HANDOFF.md.
  - Tests: 7 api1_ move tests + fake rules (plan-domain-support), primitive/claim pins, 2 real-emulator cases (Function
    end to end; direct attacks), 6 rules-mutation attacks, 4 engine mutation anchors, 2 unchanged-client cases.
unchanged: every client runtime module, index.html, www/; completion/edit/delete/array-move/receipt behavior of 400c770.

## TASK-012 — Expanded Conversational Plan Actions (branch: task-012)

Owner-direct, built autonomously to REVIEW-READY from origin/main `2dfa1df`. Local only; nothing pushed, merged or
deployed; no production data, Cloudflare, OAuth/IAM or secret touched. DECISIONS #38.
added:
  - functions/src/plan-mutation-action.js: `plan_set_completion`, `plan_edit`, `plan_move`, `plan_delete` (server twin
    of Plan Authority `updateItem` / `completeCarryoverItem` / in-place tombstone). expectedRevision checked against the
    item's ETag-read physical copy; one conditional write (record, fence child, or for a move ONE `calendarPlans`
    collection CAS); receipt intent (deterministic stamp, writer = actionId, planned revisions) recorded before the
    first write; APPLIED only after a re-read; REJECTED only when no write of the action can still land.
  - functions/src/envelope.js: four mutation kinds (`mutation: true`), required `rev1:` expectedRevision, strict
    allowlisted parameters (absence = unchanged; `clearSchedule: true` the only schedule removal), DST gap pre-claim.
  - functions/src/user-scoped-rtdb.js: owner-token pinned `readPlanFenceItemWithEtag`/`putPlanFenceItemIfMatch`
    (existing api1_/bdp1| child only, never create/delete) and `readCalendarPlansWithEtag`/`putCalendarPlansIfMatch`.
  - functions/src/action-api.js: dispatch. functions/src/plan-create-action.js: `ensurePlanOrigin`/`hasOrigin` exported (no behavior change).
  - Worker: four MCP tools (plan.write; `plan_delete` destructiveHint), expectedRevision carried and kept in the typed
    unknown-outcome retry, STALE_REVISION definite with its details, consent wording; `scripts/deploy.mjs` deploy gate
    (five plaintext bindings from untracked `.deploy-vars.json`, validated, passed as `--var`, redacted; secrets
    refused), `deploy-vars.example.json`, `npm run deploy`, `.gitignore`.
  - Tests: functions plan-mutation-action (35), plan-mutation-anchors (7 source mutants + baseline), plan-domain-support
    (RTDB-shaped fake), N1 (plan-create-action), N2 + new primitive pins (user-scoped-rtdb); fake infra now prunes
    nulls like RTDB; 3 real-emulator TASK-012 cases; Worker plan-mutation (7) and deploy-bindings (4).
  - Docs: DECISIONS #38, docs/CHRONASENSE_ACTION_API_V1.md §10, CODEMAP, functions/README, Worker README, TASK_012_HANDOFF.md.
unchanged: firebase.rules.json, every client runtime module, index.html, www/, the five reads, brain_dump_add, plan_create behavior.
found during build and fixed (each now covered by a test): a move written as two record CASes could undo a concurrent
  owner delete (-> one atomic collection CAS); RTDB pruning of `doneAt: null` / `destinationRevision: null` defeated
  the readback proof (-> wire form); an attempt's own definite 412 was reported unknown (-> STALE); a post-crash move
  takeover refused its own relocated source; two different actions with an identical intent could claim each other's
  write (-> writer = actionId).

## TASK-011 — production rollout and closure (2026-10-13)

Owner-authorized staged rollout of reviewed runtime `6d4185e`; no runtime change during rollout or closure.
deployed:
  - Pages: TASK-011 client live (byte-identical to the reviewed client; governed token `20261012-task011-plan-action-items-v1`).
  - RTDB rules: REST PUT of `git show 6d4185e:firebase.rules.json`; live parsed-JSON SHA-256 `bc4cac30…cab6e`
    (was TASK-010 `d96d9e77…e323e5`).
  - Function `chronasenseActionApi`: gcloud source-only update from a clean LF export of `6d4185e` (51 files, no
    node_modules); revision `chronasenseactionapi-00005-tih` -> `-00006-xor`; service account, ingress, memory, CPU,
    concurrency, limits, timeout, secret binding v1 and public invoker unchanged; unauthenticated probe -> AUTH_REQUIRED.
  - Worker: reviewed bundle; final active version `626afd01-da5d-4634-9879-0256db921b74` (100%).
incident (repaired during rollout): the first Worker deploy (`d4175162…`, plain `wrangler deploy`) dropped the five
  plaintext bindings managed outside `wrangler.jsonc`, breaking `/authorize`; its post-deploy checks (OAuth discovery,
  deployment list, unauthenticated /mcp) did not cover those bindings. A `--keep-vars` redeploy (`747cf911…`) still
  lacked them. Repaired by deploying the reviewed source with a temporary external config carrying the five values
  recovered from known-good `1a47f247…` (HMAC secret and OAUTH_KV untouched; values never printed; temp files deleted).
acceptance: seven tools, three scopes; canary `act1_bd46a3e6-4e29-47f3-a3dc-1a6c5a48cad8` -> item
  `api1_bd46a3e6-4e29-47f3-a3dc-1a6c5a48cad8` on previously absent `cal1:2026-10-21`; first create and exact replay
  passed with one final item (see TEST_REPORT.md).
follow-ups (not implemented): explicit deploy-time source of truth for the Worker's environment-specific plaintext
  bindings (never rely on `--keep-vars` alone, and verify bindings after every Worker deploy); N1 test that origin CAS
  exhaustion / transport-unknown cannot fall through to item creation; N2 direct unit tests pinning the owner-token
  plan primitives to UID/planId/ETag, optionally hardening the accepted plan-record shape.

## TASK-011 — bounded FIX FIRST pass (R011-01, R011-02) (branch: task-011)

On top of reviewed candidate `a16b6e6`. Local only; nothing deployed or pushed.
changed:
  - R011-01 functions/src/plan-create-action.js: the elapsed-time rule (`MAX_ATTEMPT_MS`) is removed. REJECTED is
    written only by an action's first attempt; a takeover's refusal settles PENDING_UNKNOWN (same-action retry only)
    and converges to APPLIED when the exact child shows the attributed item.
  - R011-02 functions/src/plan-create-action.js `ensurePlanOrigin` + functions/src/user-scoped-rtdb.js
    `readCalendarPlanWithEtag` / `putCalendarPlanIfMatch` (pinned to calendarPlans/<planId>, ordinary owner token):
    an absent plan's canonical origin is frozen before its first action item, via mergeCalendarPlanRecords + ETag CAS;
    re-judged if another device's origin wins in another zone.
  - Tests: R011-01 race orderings, concurrent takeovers, never-appearing item, first-attempt control; R011-02 timed /
    date-only origin, zone change, no reopen, concurrent owner record, two actions, pre-switch; emulator owner-record +
    zone-freeze case; client test for a server-frozen origin; Worker test double gains the origin primitives.
  - DECISIONS #37, CODEMAP, functions README, handoff updated.
unchanged: rules, tool surface, scopes, client runtime modules, Brain Dump.

## TASK-011 — Plan Authority + Conversational Scheduling V1 — review candidate (branch: task-011)

From origin/main `327e0cb`. Local only: not pushed, merged or deployed; no production data, rules, Function, Worker,
OAuth, IAM or secret touched. Red-zone (rules, sync boundary, Action API): land at `approved` for a human merge.
changed:
  - ONE new write tool `plan_create` ("Add gym tomorrow at 6 PM") behind `chronasense:plan.write` (DECISIONS #37).
    The item `api1_<uuid>` with immutable `creationActionId` lives at its keyed child
    `calendarPlanFences/<planId>/api1_<uuid>`; the item never enters the plan array. No migration.
  - plan-item-origin.js: `isActionPlanItem`, `actionPlanItemIdFor`, `fencedMoveRefusal`, `ACTION_PLAN_ITEM_MOVE_REFUSED`;
    action items count as fenced (split/fold/merge; tombstone monotonic; attributed copy wins). plan-authority.js:
    cross-day move refused; the saveItems funnel never introduces one into a plan. planning-continuity-ui.js: date pinned.
  - scripts/firebase-rules-builder.mjs -> firebase.rules.json: action-token-only create bound to the token's id/kind/
    target claims on a calendar-activated account; owner updates keep the marker pinned, tombstone monotonic, no
    relocation/delete/parent overwrite; arrays reserve `api1_` and refuse markers; plan tokens cannot create Brain Dump
    captures. Ten new named predicates, each mutation-proven on the real emulator.
  - functions: `envelope.js` (`COMMAND_KINDS`, strict plan_create parameters, pre-claim time/DST/extent validation),
    `plan-create-action.js` (new), `user-scoped-rtdb.js` (plan-scoped token claims, pinned create/read),
    `plan-read.js` (reads action items; exports `revision`), `receipts.js` (`plannedTarget`), `action-api.js` (dispatch).
  - Worker: `plan_create` tool, per-tool write scope, generalized unknown-outcome retry payload, OAuth scope + consent.
  - Governed import-map generation -> `20261012-task011-plan-action-items-v1`; www/ mirror regenerated.
  - Tests: plan-action-item.test.js, functions/test/plan-create-action.test.js, worker test/plan-create.test.js, new
    emulator cases (rules matrix + end-to-end signed plan_create) and mutation attacks; two Worker tests that pinned the
    TASK-010 surface (one write tool, two scopes) updated to the intended surface.
  - Docs: DECISIONS #37, CODEMAP, Action API implementation note, functions/Worker READMEs, TASK_011_HANDOFF.md.
unchanged: brain_dump_add behavior and its TASK-010 token claims; the five read tools' projections; legacy/operational
  plan stores; calendar activation, Personal Day boundary, carryover and preparation semantics.

## TASK-005 — Phase A1 FINAL FIX FIRST (A1-03 comment bypass, A1-04 lifecycle gate) (branch: task-005)

On top of `4d69095`. Test-only changes; no production code, rules, packaging, TASKS.md or gating logic touched.
changed:
  - functions/test/authority-scan.js: checks now run on executable code only, via a small lexer that blanks
    line/block comments, string and template text (keeping `${}` code) and regex-literal bodies, length- and
    newline-preserving. Comments can no longer hide `import (…)` / `require (…)` / createRequire, nor fake them.
  - functions/test/authority-boundary.test.js: +3 tests (comment bypasses incl. newline and regex-literal cases;
    comment/string/template-only false positives; lexer fidelity over every real package import).
  - scripts/task-gating.test.js: TASK-005's lifecycle status is no longer pinned. The real entry is exercised with
    its status line rewritten to codex / review / approved: owner-direct + TASK-004 dependency parsed in all three;
    as codex the existing manual-blocked-until-merged / unattended-refused proof; as review or approved it is never
    built (manual or unattended, TASK-004 merged or not). Verified with the real TASKS.md set to review and to
    approved (28/28 each), then restored to `status: codex`.

## TASK-005 — Phase A1 FIX FIRST (A1-01, A1-02, A1-03) — targeted re-review (branch: task-005)

On top of reviewed candidate `8b0ff02`. NOT deployed; no push; no production Firebase access.
changed:
  - A1-01 packaging: scripts/functions-shared.mjs (new) generates functions/shared/{brain-dump-model.js,
    plan-item-origin.js} as byte-identical copies of the root authority and checks parity (differs / missing /
    stale extra file / unpackaged import; only CRLF vs LF tolerated). Run by `npm test`, by functions `npm test`,
    and by the firebase.json functions predeploy hook; root scripts check:/build:functions-shared, functions
    build/check:shared. functions/src/brain-dump-query.js now imports ../shared/brain-dump-model.js.
    functions/test/packaging.test.js (5).
  - A1-02 response limit: functions/src/action-api.js serializes the body once, refuses > 65536 UTF-8 bytes
    (inclusive "maximum 64 KiB", §5) with DOMAIN_LIMIT 422 `details.limitBytes`, never a partial list; returns
    `payload`, which functions/index.js now sends verbatim. functions/test/response-limit.test.js (6).
  - A1-03 guard: functions/test/authority-scan.js (bounded scan: static + literal dynamic import specifiers, non-
    literal import(), require(, createRequire) over index.js, src/ and shared/; authority-boundary.test.js
    extended (+4 focused tests).
  - functions/README.md (packaging + response-size sections; resolved open items removed).
gate correction: `8b0ff02` FAILED `npm test` (scripts/task-gating.test.js pins the real TASK-005 `Status: codex`);
  the round-1 handoff set `status: review` after the last full run. TASKS.md is restored to the base line
  (`status: codex`); scripts/task-gating.test.js is untouched. Reconciling that test with the review lifecycle (as
  f4c159b did for TASK-004) is left to the owner.
unchanged: root brain-dump-model.js / plan-item-origin.js, firebase.rules.json + builder, HMAC, identity, nonce,
  receipt, get_brain_dump field semantics.

## TASK-005 — ChronaSense Action API Phase A1 — review (branch: task-005)

Owner-direct (2026-10-07), base `0958da4` (= origin/main, TASK-004 merged, main CI green). Built by Claude on the
owner's explicit instruction. **NOT deployed; no push; no production Firebase access.** Red-zone (auth, security,
Firebase rules): hold at `approved` for the human merge; deploy (rules first) is a separate authorization.
changed:
  - functions/ (new): Firebase Functions v2 HTTPS `chronasenseActionApi`, asia-southeast1. `src/service-auth.js`
    (§2 HMAC tuple, constant-time compare, raw-body SHA-256, ±300 s, canonical path, duplicate/unknown header,
    unknown key/service, normalized scopes), `src/canonical-json.js` (strict parse: duplicate keys, invalid UTF-8,
    BOM, lone surrogates, non-finite; RFC 8785 JCS), `src/envelope.js` (§5 strict envelope; only
    `get_brain_dump`), `src/identity.js` (signed subject == configured owner → configured UID → `uid_<uid>`),
    `src/infra-rtdb.js` (Admin-credential REST, allowlisted to the two private nodes), `src/nonce-store.js`
    (conditional create `if-match: null_etag`; 660 s retention; bounded indexed sweep), `src/receipts.js`
    (foundation: claim, JCS request hash, state machine; unused by any request path), `src/user-scoped-rtdb.js`
    (getUser + custom token → signInWithCustomToken → ID token → RTDB REST `?auth=`; no fallback),
    `src/brain-dump-query.js` (typed projection via `brain-dump-model.js` normalizeCapture; `rev1:` revisions;
    malformed data → CONFLICT), `src/action-api.js` (ordered pipeline), `src/config.js`, `index.js`, README,
    package.json + package-lock.json, 8 test files.
  - scripts/firebase-rules-builder.mjs: explicit `serverRequestNonces` (`.indexOn: expiresAt` under `$service`)
    and `serverActionReceipts` nodes, `.read`/`.write` false; firebase.rules.json regenerated by the builder.
  - firebase-rules-emulator.test.js (+6 real-emulator proofs), firebase-rules.test.js (+1 structural rules test),
    firebase.json (functions entry), package.json (`node --test functions/test/*.test.js` in `npm test`).
tests: functions suite 62/62; firebase-rules.test.js 23/23; test:fence 57 + 19 + 18; npm test exit 0.
blockers: none.
deviations / interpretations (for review):
  - Subject and scopes travel in signed headers `x-chronasense-subject` / `x-chronasense-scopes` (§2 lists them as
    sent but names only five header-carried values; unknown envelope fields are refused, so headers are the only
    carrier). Body `requestId` must equal the signed header.
  - Nonce partition is the service identity: `serverRequestNonces/chronasense-plugin-worker-v1/<requestId>`.
  - Private-node access uses RTDB REST with the Admin credential's access token (the Admin SDK credential, not
    the Admin Database client) so the atomic primitive is provable against the emulator.
  - Malformed Brain Dump records fail the whole read (CONFLICT) instead of being omitted (omission = "absent").
noticed, not built:
  - Deploy packaging: `functions/src/brain-dump-query.js` imports root `brain-dump-model.js`; Firebase uploads only
    `functions/`, so a reviewed vendoring/packaging step is required before any deploy.
  - §13 rate limits / bounded concurrency and the Cloud Run invoker policy are not set (deploy-time decisions).
  - Response size: the 64 KiB cap is applied to request bodies; large `get_brain_dump` responses are uncapped.
  - The deployed URL's request path must be verified to be `/v1/query` in Phase B.
→ status set to `review` in TASKS.md


## ChronaSense Action API V1 architecture — ready for strict review

Docs-only specification on `design/chronasense-action-api-v1`, based on verified production commit `745123d697175b314b82bd0de0dd3400679e8266`. Adds the backend/MCP boundary, identity and HMAC authentication contracts, user-scoped Firebase authority strategy, typed query/command tools, immutable action IDs, receipts/reconciliation, opaque revisions, provenance/evidence separation, explicit time handling, scopes, errors, security, phases and stop conditions. Adds Action Provenance V1 and clarifies the evidence contract without changing its semantic model. Updates CODEMAP and records proposed architecture decision #34. No runtime code, Firebase rules, deployment, production data, or release generation changed.

Checks: `git diff --check`; documentation/reference test inventory reviewed (none dedicated to these contracts). Runtime/browser suites not run for this docs-only change.

## Location-Bound Brain Dump Promotion Fence V1 — candidate, NOT integrated

Branch `fix/location-bound-brain-dump-fence-v1`, on top of `37d5fed`. Not pushed, merged or deployed; no production data touched.
**Governed persistent-data / Firebase-rules change** (DECISIONS #33; supersedes #32's representation).

**Why:** the array-indexed fence could not be enforced (plan item arrays are re-sorted, so the server cannot name "this item").
**What:** a fenced Brain Dump item now lives at a stable keyed child OUTSIDE the plan record
(`calendarPlanFences/<planId>/…`, `operationalPlanFences/<base64url(dayId)>/…`, `planFences/<dateKey>/…`), bound to ONE physical location
for life. `brainDumpOrigin` is `{ v: 2, claimEpoch, type, store, targetKey }`; claims and promotions carry `targetKey`.
- `firebase.rules.json` (now GENERATED by `scripts/firebase-rules-builder.mjs`): location binding, id <-> capture binding, immutable
  origin, monotonic tombstone, revoke freeze, exact-destination presence/absence for finalize/recover, and a full capture state machine
  (no grant on the collection: no parent overwrite, no capture deletion; claim replacement, un-revoke, epoch decrement/skip denied).
- Boundary: `plan-fence-sync.js` (new governed module), the calendar/operational bridges, `storage.js` (legacy) and the repositories
  split fenced items out on push and fold them in on listen/hydrate; Plan Authority's `remoteItemPresence` reads the exact child.
- **V1 refusal:** a Brain Dump task cannot change plan — refused in `updateItem`, in the `saveItems` funnel, in the task editor
  ("Brain Dump tasks can't be moved to another day yet.") and by the server. Cross-midnight timing is still supported.
- Old clients: a cf43080 client's whole-record writes never touch (or see) a fenced item; verified with the real cf43080 modules.
  Pre-fence (cf43080-shaped) claims/items are grandfathered and authorized by capture state alone; never migrated or fabricated.
- A claim is first-committed-wins (`arbitratePromotionClaim` refuses a competing or revoked claim).
- Unauthorized fenced items no longer block the ordinary plan: they are refused individually (`fence-denied`).

**Tests (new):** `firebase-rules-emulator.test.js` (rewritten, 51 real-emulator cases), `brain-dump-fence-sdk.test.js` (two real SDK
connections: forced orderings + 70x2 races, new stack recovery, real cf43080 client), `firebase-rules-mutation.test.js` (rules
mutants), `fence-source-mutation.test.js` (client mutants), `plan-item-origin.test.js`, `plan-fence-sync.test.js`,
`legacy-fence-sync.test.js`, `plan-authority-fence.test.js`, two Playwright cases. `npm run test:fence` runs the emulator ones
(needs Java + the emulator jar); the rest are in `npm test`. `firebase@10.12.2` is now a devDependency (the real SDK in tests).

**Release:** governed token `20261003-brain-dump-promotion-fence-v1` -> `20261005-location-bound-fence-v1` (the old one is retired,
`plan-fence-sync.js` joins the group); Brain Dump `…-fix4` -> `20261005-brain-dump-location-bound-fence-v1`.
**Rules must deploy before the client** (backward compatible with cf43080).

## Brain Dump Production UX Correction V1 ARCHITECTURE FIX #5 — candidate, NOT integrated

Same branch, on top of `27aec2d`. Not pushed, merged or deployed. **Governed plan contract change** (DECISIONS #32).

**F8 (crashed new-client claim claimed forever) is closed by a server-side promotion fence.**
- Brain Dump plan items (`bdp1|<captureId>`) carry an immutable `brainDumpOrigin { v: 1, claimEpoch, type,
  targetId }`.
- `firebase.rules.json` accepts such an item in `calendarPlans`, `operationalPlans` or legacy `plans` only
  while the capture authorizes exactly that origin: an unrevoked claim, or the promotion it became, at the
  same claimEpoch. Capture records gain server-side claimEpoch monotonicity and no-un-revoke.
- An ended claim is REVOKED (frozen server-side), then resolved from the destination's authoritative REMOTE
  record (new Plan Authority `remoteItemPresence`, backed by `readRemotePlan` / `readRemoteDay` /
  `readRemoteDatePlan` per store): present → promoted; absent → triage; unknown → retried, never permanent.
- `planWriteStarted` is removed (it described a guess). Claims carry `revokedAt` instead.
- A newer claimEpoch beats an older-generation "promoted" record.

**Client queue guard:** `plan-item-origin.js` (new governed module, import-mapped) lets each plan sync
bridge withhold and purge, from its own cache, a Brain Dump item its device's Brain Dump cache proves
superseded. It is injectable per bridge. The server remains the authority.

**Tests:**
- `firebase-rules-emulator.test.js`: the REAL emulator and the real rules, all three stores, the full
  authorization matrix (`npm run test:rules-emulator`; needs Java and the emulator jar).
- `brain-dump-promotion-fence.test.js`: crash points C2–C10, late writes, recovery + new Do Today/Schedule
  in both orders, two-device retry and cf43080 compatibility. Each device has its own real Plan Authority
  over one rules-enforcing, wire-faithful database (`brain-dump-fence-harness.js`).

**Release:** governed token `20261002-brain-dump-eisenhower-v1-fix1` → `20261003-brain-dump-promotion-fence-v1`
(retired). Brain Dump `…-fix3` → `…-fix4`. **Rules must deploy before the client.**

## Brain Dump Production UX Correction V1 FIX FIRST #3 — candidate, NOT integrated

Same branch, on top of `bf6689d`. Not pushed, merged or deployed.

**Expired stuck claims return to Brain Dump.** A claim whose day has ended and whose plan item provably
does not exist is resolved, and the capture goes back to the active list (same id, text and classification)
with one message: "Couldn't add this to <day> because that day had already ended. It's back in Brain Dump."
A quiet row note stays until the owner acts. If the item already exists, the capture is finalized as
promoted instead.

**How absence is proven:** new clients mark a claim `planWriteStarted` remotely before writing its plan
item, and claims they mint are born marked. An unmarked claim never had its item written, and that covers
every claim the only previously deployed Brain Dump build left behind. "Ended" comes from Plan Authority's
own public `assertDirectSchedulingTarget`. Uncertainty never releases a claim. Recovery is a remote
transaction that re-checks the exact unmarked claim.

**Monotonic:** a new `claimEpoch` counter (higher wins below promoted rank) plus `expiredClaim` provenance,
on the existing generation 2. A stale new copy loses the merge, the old client is refused by the existing
rule, and promoted still wins. A bind-time sweep heals claims that expired since the last session.

**Files:** brain-dump-model/-sync/-promotion/-ui (+ www); new `brain-dump-expired-claim.test.js` (real Plan
Authority, wire-faithful room with the real rules, real cf43080 client); wire fixture re-recorded with the
real SDK and emulator (11 states); Playwright recovery test. Brain Dump token ->
`20261003-brain-dump-production-ux-fix3`. No rules change. No schema version beyond 2.

## Brain Dump Production UX Correction V1 FIX FIRST #2 — candidate, NOT integrated

Same branch, on top of `3a2529b`. Not pushed, merged or deployed.

**F5, the real wire format:** Firebase RTDB prunes null-valued keys, recursively. This was proven with the
real Firebase JS SDK 10.12.2 (compat) against the real RTDB emulator 4.11.2. `normalizeCapture` required
literal nulls, so it rejected EVERY non-terminal record read back from the wire (untriaged, triaged,
claimed, reopened). On the real wire that meant:
- the claim transaction's merge treated the remote as absent;
- neither the listener nor finishClaimAttempt could merge the committed claim back;
- the foreground got `already-claimed` ("Already being promoted elsewhere");
- no plan item was ever created, and the remote kept a stuck claim.
Cross-device sync of active captures, and promote-vs-archive arbitration against a remote claim, were
silently inert for the same reason. The listener-first race fixed in V1 is real, but only becomes visible
once normalization works. The fix: absent optional nullable fields now read as null; required fields stay
required. A stuck claim on a current or future day self-recovers when a client loads it. One on a day that
has ended cannot (Plan Authority refuses past days); see "Known residual".

**F6, legacy provenance:** finalized promotions record `intentRecorded: true`. A legacy promotion's timing
is unknown, never "untimed", so it is never reported equivalent to a new Schedule. Do Today is untimed by
construction.

**Tests:** `fixtures/brain-dump-rtdb-wire-capture.json` (recorded with the real SDK and emulator) and
`brain-dump-wire-format.test.js`, which pins `pruneLikeFirebase` to that recording. EVERY Brain Dump fake room
and the Playwright stub now store and deliver only the pruned wire form (`brain-dump-test-support.js`). A
literal-null mutation fails 52 tests across 5 suites. Brain Dump token -> `20261003-brain-dump-production-ux-fix2`.
No rules change.

**Known residual:** a claim already stuck in production on a day that has since ENDED stays claimed with no
plan item, and it still blocks archive/delegate. Releasing it would be new unpromotion semantics, so it is
left for a product decision.

## Brain Dump Production UX Correction V1 FIX FIRST — candidate, NOT integrated

Same branch, on top of the reviewed candidate `80c1e83`. Not pushed, merged or deployed.

**F1, coherent module generation:** every `brain-dump-*.js` module (model, repository, promotion, sync,
ui) is now in the import map, pinned to the Brain Dump token `20261003-brain-dump-production-ux-fix1`,
which both entry tags also carry. A fresh entry can no longer link against an old cached bare model; the
reproduced error was "does not provide an export named 'promotedTo'". The governed token is unchanged. The
release guard enforces this by crawling the graph.

**F2, rollout compatibility:** a reopen upgrades that one record to `schemaVersion: 2`. The merge keeps the
higher generation. A new `firebase.rules.json` `.validate` refuses any write that lowers a capture's
`schemaVersion`, so an old client can no longer push Archived/Delegated back over a reopen. Untouched
records stay generation 1. **Requires a scoped rules deploy BEFORE this client ships.**

**F3, exact promotion intent:** `samePromotionIntent()` compares type, store, targetId, planItemId, when
and durationMinutes. It is used for the claim-win check, the listener-first self-recognition, the local
re-claim check and the "already promoted" entry check. A finalized promotion now records `when`/
`durationMinutes`. A same-day Do Today vs Schedule, or 14:00 vs 15:00, is no longer reported as success.

**F4, destination:** `promotionDestination()` (promotion.js, pure) reads the destination from Plan
Authority. "Open in plan" is offered only when the date navigation resolves to the promotion's own
targetId. A Personal Day (operational) target is labeled "Personal day from <start>" and gets no button.

**Tests:** new `brain-dump-rollout-compat.test.js` runs the REAL cf43080 client (vendored verbatim in
`fixtures/brain-dump-pre-reopen/`) against the real rules via targaryen. New
`brain-dump-destination.test.js` runs against the real Plan Authority. Also added: F3 cases, rules test E,
release-guard Brain Dump generation tests, and an F1 Playwright test with a stale bare-URL cache.

## Brain Dump Production UX Correction V1 — candidate, NOT integrated

Branch `fix/brain-dump-production-ux-v1` from `origin/main` @ `cf43080`. Not pushed, merged or deployed.

**False "Already being promoted elsewhere" (root cause):** real Firebase raises the whole-subtree `value`
event for a committed transaction before the transaction's own Promise resolves. The listener merged the
fresh claim, `onRemoteChange` ran the UI's reconciler, and that reconciler created the plan item and
finalized the capture. Then `finishClaimAttempt` saw a promoted record with no claim and returned
`already-claimed`. So every fresh Do Today / Schedule really succeeded, but reported a conflict. Fix:
`finishClaimAttempt` re-reads the record after the hook runs, and the sync and promotion layers accept
"promoted into exactly my destination" (`promotedTo`) as the caller's own success. The reconciler is not
suppressed, because doing so would strand a timed-out claim.

**Handled items:** archived/delegated rows in "Recently handled" get Edit (text; plus delegatedTo for
delegated, status unchanged) and Reopen (back to triage, same id). Promoted rows show their destination
day/time, read from Plan Authority, plus "Open in plan" (existing `jumpTimelineToDate`). There is no
Edit/Reopen for promoted rows. New `reopenCount` generation, DECISIONS #31.

**Copy:** "Added to today's plan." / "Added to your plan." on success. "Already added to your plan." /
"This item was already archived/delegated." on a repeat. "This item is already being added to your plan on
another device." is shown only for a genuinely different claim. The promoted label reads "Added to plan ·
<day>" instead of "Done today".

**Files:** `brain-dump-model.js`, `-repository.js`, `-sync.js`, `-promotion.js`, `-ui.js` (+ `www/` mirror);
new `brain-dump-production-ux.test.js` (wired into `npm test`) and `tests/brain-dump-production-ux.spec.js`
(stub reproduces real listener-before-resolve ordering). Brain Dump entry tags move to
`?v=20261003-brain-dump-production-ux-v1`. The governed Personal Day / plan token is unchanged, and so are
the Firebase rules.

## Configurable 24–48 Hour Daily View V1 — candidate, NOT integrated

Branch `feat/configurable-daily-view-window-v1` from `origin/main` @ `7557562`. Not pushed, merged or deployed.

**What changed:** a calendar-day Today timeline is now `[selected date 00:00, +N hours)` with N = Daily View
Length (24–48, default 36), in the selected plan's home zone. Planned rows from the previous/next dates' plans
that intersect the window are projected in place — never copied, re-dated or re-owned — and keep their owner's
`dayId`/`itemId`, so Edit / done-toggle / "Log it" / "Off today" act on the owning record. A carry-in row is
placed at the window start ("Continues from Saturday") and keeps its real times; a row from another date's plan
says whose it is ("Sunday's plan"); the first next-date row is preceded by a "SUNDAY, … · NEXT DAY" divider.
DECISIONS #30.

**Retired:** Extended My Day's content-driven extension (`extendedMyDayEnd`, `MY_DAY_EXTENSION_PADDING_MINUTES`,
`displayEndMs` / `data-display-end-ms`) and, for calendar dates, the separate "Carryover from <day>" section —
the window subsumes both. `data-daily-view-hours` / `-start-ms` / `-end-ms` now describe the window.

**Files:** new pure `daily-view-window.js` (window, half-open intersection, bounded D-1/D/D+1 projection) with
its own entry tag `?v=20261002-configurable-daily-view-window-v1`; `index.html` (Settings → Daily view control,
device-local `ta3-daily-view-hours`, renderToday wiring, template occurrences for the window, owner/carry-in
labels, NEXT DAY divider); `tomorrow-timeline-model.js` (extension removed). The governed Personal Day / plan
release token is unchanged: no governed module changed.

**Scope boundary:** evidence entries, gaps and So Far stay calendar-date evidence; legacy and Personal Day views
are unchanged.

## Brain Dump + Eisenhower V1 FIX FIRST round 3 — candidate, NOT integrated

**Same branch**, on top of round 2's fix `ec0012ca`. The governed release token
(`20261002-brain-dump-eisenhower-v1-fix1`) is UNCHANGED this round — no governed file changed. Brain
Dump's own independent entry tags (`brain-dump-sync.js`, `brain-dump-ui.js`) move to `...-fix3`, since
both files' content changed again. Firebase rules are untouched, per policy — nothing required reopening
them.

**The remaining blocker, closed:** round 2's `claimPromotionRemote()` wrapped the real Firebase
transaction in `Promise.race([attempt, timeout])` and, when the timeout won, reported `reason:'offline'`
— but the underlying `attempt` kept running, unobserved. If it later committed a real authoritative claim,
nobody was left to process it: no merge, no reconciliation, no plan item, and Archive/Delegate permanently
blocked by a claim nobody could finish — a ghost claim.

**Fix: the transaction is never abandoned, and a timeout now means PENDING, never OFFLINE/FAILED.**
`claimPromotionRemote()`'s foreground race and the transaction's own eventual settlement are now two
separate things. `finishClaimAttempt()` always runs — whenever `attempt` actually resolves, independent
of whether the foreground caller already gave up — and re-checks room ownership AT SETTLEMENT TIME (not
just at call time) before merging, so a late result is never adopted under an account that has since
switched away. The foreground caller only races a *view* of that settlement against the bounded timeout;
when the timeout wins, this now resolves `{ok:false, reason:'pending'}` — explicitly UNKNOWN, never a
claim that nothing happened and never a claim that it failed. `'offline'` is reserved for genuinely
definite cases: no room ref, wrong cache owner, or a transport-level rejection (the real SDK answering
"no"), never a timeout (this module's own impatience, not the SDK's).

**The claim is now self-recoverable.** `promotionClaim` gains `when`/`durationMinutes` (optional, carried
alongside the existing `type`/`store`/`targetId`/`planItemId`) so an authoritative claim can be finished
by a session that never made the original call. New `reconcilePromotionClaim()` in
`brain-dump-promotion.js`: given a capture with an outstanding claim, reconstructs the ORIGINAL destination
via `PlanAuthority.targetById(claim.targetId)` — never by re-deriving "today" or re-resolving a schedule
date fresh — and runs the same idempotent create+finalize phase `promoteCaptureToPlan()` already used.
Succeeds from the SAME device after the foreground call gave up, a DIFFERENT device, or a fresh app load
whose repository just hydrated the claim from remote — no exact-action retry required. Wired into
`brain-dump-ui.js` via the SAME `onRemoteChange` hook every other merge already fires (the claim's own
late settlement, the ordinary whole-subtree listener, a reconnect replay, and a fresh hydration on load
all flow through this one hook), with an in-memory in-flight guard so concurrent notifications for one
capture never run the reconciler twice. The UI shows "Still confirming…" (never success or failure) for
a pending attempt and withholds Do Today/Schedule — never a second, incompatible promotion attempt from
the same local state — while leaving Archive/Delegate available, since the authoritative remote ordering
(never which local toast appeared first) is what should decide that race.

**Test coverage.** `brain-dump-sync.test.js` gains a genuinely delayable (not merely never-settling) fake
room and 7 new tests (A/B/C/E/G/H, the required late-settlement set) proving the transaction's eventual
outcome is always processed, whichever side of the race wins. `brain-dump-promotion.test.js` gains the
mandatory app-restart test (a session that never made the original call reconciles purely from persisted
provenance) and a two-device simultaneous reconciliation test (one logical destination, idempotent
finalize). `brain-dump-model.test.js` gains coverage for the new claim fields.

## Brain Dump + Eisenhower V1 FIX FIRST round 2 — candidate, NOT integrated

**Same branch**, on top of the round-1 fix `708c84a1`. The release token
(`20261002-brain-dump-eisenhower-v1-fix1`) governing storage.js and the rest of the pinned Personal
Day/plan group is UNCHANGED this round — nothing governed changed. Brain Dump's own independent entry
tags (`brain-dump-sync.js`, `brain-dump-ui.js`) move to `...-fix2`, since both files' content changed
again.

**The remaining blocker, closed:** round 1's `claimPromotion()` only ever checked LOCAL cache before
declaring a claim won — the actual remote push happened afterward, as a separate async step, by which
time Plan Authority had already been written to. A stale/offline device that still saw a capture as
TRIAGED could mint a winning local claim and create a real plan item even though the AUTHORITATIVE remote
record had already moved to `archived`/`delegated` (or a different device's `promoted`) — exactly
the contradiction round 1 set out to prevent, just reached through the window round 1 didn't close.

**Fix: the claim is now established against the AUTHORITATIVE REMOTE record, via a real Firebase
transaction, BEFORE Plan Authority is ever touched.** `brain-dump-sync.js` gains
`claimPromotionRemote(id, promotion)`: refuses immediately (`reason:'offline'`, zero writes) if there is
no room ref or this cache is not the joined room's; otherwise runs a `.transaction()` against
`rooms/<room>/brainDump/<id>` whose update function is a NEW, stricter gate —
`brain-dump-model.js`'s `arbitratePromotionClaim()` — which refuses outright (no write at all) if the
remote is ALREADY a settled terminal state (archived/delegated/promoted by someone else), and only falls
back to the ordinary rank+tie-break merge when remote carries its own non-terminal outstanding claim
(two genuinely concurrent new claims, neither with a side effect yet). This is deliberately a DIFFERENT,
stricter rule than `mergeCaptureRecords`'s ordinary rank logic, which is still unchanged and still
correctly protects an ALREADY-ESTABLISHED claim/promotion from a stale archive/delegate's own later push
(round 1's fix, still in force for that case). A bounded timeout (default 8s, injectable) guards against
the real Firebase SDK's documented behavior of a `transaction()` that does not settle at all while
genuinely offline, so this call always resolves to an explicit non-success result in bounded time rather
than hanging. `promoteCaptureToPlan()` is now `async`: phase 1 (claim) awaits this remote gate before
phase 2 (Plan Authority write) is ever reached; phase 3 (finalize) stays local-first, since by then the
claim is already authoritative and the plan item already exists — no new side effect is left to protect,
so no second remote round trip is needed. `brain-dump-ui.js`'s `doToday()`/`confirmSchedule()` are now
`async` too, with a new "Could not confirm with the server" toast for `reason:'offline'`.
`brain-dump-repository.js`'s local-only `claimPromotion()`/`finalizePromotion()` are unchanged in shape —
`finalizePromotion()` remains the production phase-3 path; `claimPromotion()` is no longer called by
production (superseded by the remote gate) but remains as the local building block
`claimPromotionRemote()` itself reuses for its pre-flight local check, and as a pure-local test seam.

**Corrected test coverage.** The previous round's "archive wins first" / "delegate wins first" tests
shared one repository between simulated "devices", which could not actually reproduce a stale client.
`brain-dump-promotion.test.js` is rewritten around `makeDevice()` — its own repository AND its own real
sync bridge, sharing one fake Firebase room — so staleness is genuine: a device only learns of another's
write by actually syncing. 19 tests (was 20; consolidated/corrected), covering the full required set:
archive/delegate-first-then-stale-promote (both blocked, no plan item, provenance preserved, stale device
converges on reconnect), promote-first-then-archive/delegate (stale local write is not refused, but its
*push* loses the rank-merge, exactly as round 1 already proved), Schedule parity, two different
targets racing (exactly one claim/destination survives), offline (no side effect, retryable, resolves on
retry), the crash-before-plan-write and plan-write-then-finalize-fails windows (idempotent retry, no
duplicate), and a stale snapshot unable to resurrect over an already-settled truth. `brain-dump-model.test.js`
gains 5 pure-model tests for `arbitratePromotionClaim()` specifically (the new, stricter gate, as distinct
from the unchanged `mergeCaptureRecords` rank rule). `brain-dump-account-isolation.test.js` gains the
required account-switch-during-an-in-flight-remote-claim test (a genuinely deferred transaction,
released only after the switch, proving the stale in-flight response is never adopted under the new
room).

## Brain Dump + Eisenhower V1 FIX FIRST — candidate, NOT integrated

**Same branch**, on top of the reviewed candidate `6d71ed16`. Release token bumped to
`20261002-brain-dump-eisenhower-v1-fix1` (retires `20261001-daily-plan-ux-v2-time-ranges-extended-my-day1`)
because this FIX FIRST wires `BrainDumpSync` into `storage.js`'s runtime lifecycle, moving the whole
governed Personal Day / plan module group with it — `focus-mode.js`'s entry tag (coincidentally sharing
the retired token, though it is outside the governed group) moves too, so no retired token is left
referenced anywhere in `index.html`. Three review blockers fixed:

1. **Firebase rules.** `rooms/$roomId/brainDump` had no rule at all — add-only, mirrored exactly on
   `commitments` (the nearest analog): owner-only `.write`, no new `.validate`, no broadened access.
   `firebase-rules.test.js` gains explicit Brain Dump coverage (owner read/write, foreign-account denial,
   unauthenticated denial, no calendar-cutover barrier, sibling-path non-interference) and `brainDump` joins
   the enumerated "every ordinary owner-write room path" regression array.

2. **Promote-vs-archive/delegate race (the serious one).** The reviewed candidate let a capture converge to
   `archived`/`delegated` via plain last-write-wins while a real, already-created plan item silently
   survived with no provenance connecting them. Fixed with the smallest capture-side arbitration compatible
   with the existing repository pattern: a `promotionClaim` field, written BEFORE Plan Authority is ever
   touched (`claimPromotion`/`finalizePromotion` replace the old one-shot `promoteCapture`), plus an
   authority-rank merge rule (`promoted` > claimed > `archived`/`delegated` > active) that wins a merge
   OUTRIGHT regardless of `updatedAt` — so a late-arriving stale archive/delegate can never resurrect over
   an already-claimed or already-promoted truth, and `archiveCapture`/`delegateCapture` fail closed
   (`reason: 'promotion-claimed'`) the instant a claim exists, win or lose the underlying race. 37 model
   tests (brain-dump-model.test.js, +10 from the prior candidate), 20 orchestration tests
   (brain-dump-promotion.test.js, +10 — the required adversarial set: promote/archive/delegate in both
   orders, competing-target claims, the crash-window retry, late-stale-snapshot, the equal-authority tie,
   Schedule parity), and one new account-isolation test (the stale-callback-under-another-room case).

3. **Release generation.** See above.



**Branch `feat/brain-dump-eisenhower-v1`**, created from fresh `origin/main` @ `7c75e05` (Daily Plan UX V2 +
Time Ranges + Extended My Day). Not pushed, merged or deployed. New, independently-versioned module graph
(`?v=20261001-brain-dump-eisenhower-v1`) — not joined to the pinned Personal Day / plan module importmap
group, since nothing in that group imports these files. `www/` re-mirrored, parity clean
(`npm run check:www-parity` passes, 85-file runtime closure).

**NEW:** a fast, account-owned capture queue — "Brain Dump" — for thoughts/tasks the owner wants out of
their head before deciding where they belong. Capture collects text only (no time, date, duration,
category or priority). Triage asks exactly two yes/no questions (Important? Urgent?) and labels the
resulting Eisenhower quadrant, advisory only. The owner then explicitly promotes a triaged item: **Do
Today** and **Schedule** write a real plan item through the existing `PlanAuthority` (never around it);
**Archive** and **Delegate** are terminal dispositions recorded on the capture itself.

**Scope decision (owner-confirmed):** this codebase has no existing delegation/handoff model (confirmed by
a full-repo grep before writing any code). Building one would be the second task-management system the
product brief explicitly forbids. **Delegate is a minimal disposition** — a terminal status plus an
optional free-text "delegated to" note on the capture — not a tracked destination. Flagged as a bounded,
owner-approved V1 scope choice, not a silent gap.

**What was built.**
- `brain-dump-model.js` (pure: schema, atomic triage, idempotent promote/archive/delegate, per-record LWW
  merge with a canonical tie-break — the same algorithm commitments and plan items already use —
  deterministic ordering, the Eisenhower quadrant label, and the deterministic plan-item id a promoted
  capture mints: `bdp1|<captureId>`).
- `brain-dump-repository.js` (room-scoped local storage, mirrors `commitments-repository.js`'s envelope,
  validate-before-write and `mergeRemote` seam; storage key `ta3-brain-dump-v1`, pre-scoping key quarantined).
- `brain-dump-sync.js` (per-record Firebase transaction push + one whole-subtree listener over
  `rooms/<room>/brainDump`, same owner-mismatch/offline-queue/stale-token discipline as
  `commitments-sync.js`; wired into `storage.js`'s `startSync()` / reconnect / `teardownRoomListeners()`
  alongside the other sync bridges — no rules change, `rooms/$roomId` already owner-only).
- `brain-dump-promotion.js` (Do Today / Schedule orchestration: resolves the target via `PlanAuthority`,
  checks for the deterministic plan-item id before writing so a retry — crash, network drop, or a
  second device racing the same action — never duplicates the plan item; records provenance on the
  capture only after the plan write succeeds).
- `brain-dump-ui.js` + a new "Brain Dump" nav entry/view in `index.html` (capture form; To-triage list with
  inline Important/Urgent toggles; Triaged list with quadrant label and the four destination actions;
  a "Recently handled" strip distinguishing promoted/archived/delegated from "still pending" — never a
  silent delete, since V1 has no delete action at all).

**No new task/plan store competing with the existing architecture.** Do Today and Schedule both go through
`PlanAuthority.current()` / `dayForScheduledDate()` / `addItem()` exactly as every other planning consumer
does; an untimed "Do Today" item uses the existing `when: ''` (anytime) representation, not a new concept.

**Tests:** `brain-dump-model.test.js` (27), `brain-dump-sync.test.js` (9), `brain-dump-account-isolation.test.js`
(7, direct-switch leak, offline-queue-per-owner, stale-callback-drop, two-device LWW convergence, pre-scoping
key quarantine — mirrors Cross-Store Account Isolation V1's proven harness), `brain-dump-promotion.test.js`
(10, idempotent retry/duplicate-prevention against a fake Plan Authority), and
`tests/brain-dump-eisenhower.spec.js` (15 Playwright: capture/triage/promote/archive/delegate, reload
persistence, My Day regression check). All four unit suites wired into `npm test` and `npm run lint`;
`npm-test-wiring.test.js` passes. Full `npm test` (76 files) and the full canonical Playwright suite both
green. No production mutation: no push, no deploy, no Firebase rules change.

## Calendar-Native Plan Identity V1 — candidate, NOT integrated

**Branch `feat/calendar-native-plan-identity-v1`**, created from the immutable WIP commit `9e2a45f`
(Calendar Day + Extended My Day V1 FIX FIRST, itself on `origin/main` @ `b7796e4`). Not pushed, merged or
deployed. Release token `20260927-calendar-native-plan-identity-v1` (retires
`20260927-calendar-day-extended-my-day-fix1`). `www/` re-mirrored, parity clean.

**NEW:** calendar-native plan identity is authoritative for new planning. Once an account has cut over,
Sunday's plan is Sunday's (`cal1:2026-09-27`) whatever a Personal Day boundary says, and it can continue
past midnight (Monday 01:00 / 04:00 / 09:00) without becoming a Monday-owned duplicate.
**LEGACY:** Personal Day / operational plans and `plans[dateKey]` remain historical compatibility inputs.
**Legacy data was NOT migrated** — no record is rewritten, copied or deleted by the cutover.

**Resolves the previous phase's STOP.** The FIX FIRST proved that no operational-day ref can represent
"Sunday" as its own plan identity while holding a real Sunday-11:00 timestamp under an active 18:00
boundary. This phase adds the identity that can: a versioned calendar-plan store (`calendarPlans/cal1:<date>`)
whose items carry `when` + `whenDayOffset` (0|1) + an item-owned `whenTz`, so an instant is a pure function
of the record and never of the account's current zone or the boundary. Architecture, authority map, schema
and the cutover contract: `docs/CALENDAR_NATIVE_PLAN_IDENTITY_V1.md`.

**What was built.**
- `calendar-plan-model.js` (pure: identity, item time truth, merge, activation facts),
  `calendar-plan-repository.js` (room-scoped, owner-guarded, validating), `calendar-plan-sync.js` (per-record
  transaction, per-item merge, listener generation/room guards, hydrate), `calendar-plan-live.js` (activation,
  listener lifecycle, reconnect re-push of EVERY plan), `calendar-plan-ui.js` (Settings "Plan day", the Today
  switch card, read-only "Older plans").
- `plan-authority.js` gains a third store, `calendar`, behind the same target abstraction: `current()`,
  `upcoming()`, `containing()`, `next()/previous()`, `dayAhead()`, preparation, streak (`calendarStreak`),
  Plan-by qualification (the plan's own date — no compatibility shift), `calendarCarryoverFor()`,
  `supersededPlans()`, `completeCarryoverItem()` for calendar plans.
- **Cutover:** an account-owned, explicit, one-way activation fact (grow-only set; the earliest
  `(activatedAtMs, id)` is effective — order-independent). A calendar plan can only be written by an activated
  account; a device that has not heard the cutover is legitimately still on the legacy chain and follows when it
  hears it; its offline legacy work is surfaced under "Older plans", never discarded or merged.
- **Supersession, not migration:** every legacy day is treated as ended at the activation instant, so its
  unfinished tasks flow through the EXISTING Unfinished/move recovery (deterministic ids, provenance, never twice).
- UI: "next day" control on the Today add rows and in the Plan Tomorrow schedule panel; cross-midnight ranges
  (22:00 → 06:00) in the real editor; items ordered by real time (offset-aware) on Today and the Tomorrow preview;
  a carryover section over Sunday's own record; static "Tomorrow" labels no longer say "Next personal day" after
  the switch; the legacy Personal Day setting says it is legacy once plans follow the calendar.
- Review: minimal adapter only — linked work counts across a plan's second date by exact `planItemId`; actuals
  keep their factual timestamps; Sunday's linked Monday work is not "unplanned" in Monday's review.
- WIP deadline/carryover/off-day/conflict/revision-owned-timezone work preserved unchanged.

**Defect found in the previous WIP and fixed here; one pre-existing defect noted.**
1. **Plan-by deadline sync was never wired to the room lifecycle** — `PlanByDeadlineSync` was only pushed on Save:
   never attached at join, never re-pushed on reconnect, never detached at sign-out, so an account-owned deadline
   never reached (or left) another device. Now attached/re-pushed/detached in `storage.js` (with the same
   late-attach the boundary and commitments singletons carry), pinned by browser tests that fail when the wiring
   is removed.
2. `plan-tomorrow-model.js`'s `validPlanDate` throws `RangeError` for an impossible date (`2026-13-40`) instead
   of answering false — pre-existing, left as is; the calendar model guards it locally.

**Verification** (final code). `npm ci --legacy-peer-deps`; `npm test`: exit 0, exit 0 — 1560 tests, 1559 pass, 0 fail, 1 skipped (a pre-existing env-gated control proof in scripts/cross-repo-compat-check.test.js; skipped is NOT counted as passed); full Playwright:
785 passed, 0 failed (exit 0); the two known-flaky specs passed in this run and passed in isolation when they failed under load in an earlier full run; `npm run lint`: 0 errors (warnings are pre-existing plus none new in this phase's files);
`check:www-parity` clean; `git diff --check` clean. Mutation sampling (§28): 10/10 semantic mutations turn
tests red (legacy `current()`, boundary `upcoming()`, dual-write, carryover clone, current-timezone restamp,
cutover ignored on a stale device, remote owner guard removed, load-order authority, write-before-activation,
bare-key cache), plus browser mutations for the storage.js lifecycle hooks and both Review adapter pieces, and a
mutation of the npm-test wiring caught by the new `npm-test-wiring.test.js` (closes the gap the previous phase
left unguarded).

**Known, carried forward (NOT changed here).** Timer/Away remote cross-room leak; Life Ledger local cross-account
visibility; Intention likely remote cross-room leak; the known CI flakes (`smoke.spec.js` "editing an
auto-logged schedule…" and `wife-shared-accountability.spec.js` "unlink clears the partner card…" fail under full
load and pass in isolation); `personal-day-boundary-recovery.js` is not in the lint list (pre-existing, named
in `npm-test-wiring.test.js`); one env-gated control-proof test is skipped in `scripts/cross-repo-compat-check`.
**Pre-existing legacy hazard observed:** Realtime Database prunes empty arrays, and the legacy/operational
`normalizePreparation` rejects a preparation whose `routineInstanceIds: []` was pruned, so a second device can
read a prepared legacy plan as "unknown". The calendar store restores pruned fields at its merge choke point
(`restorePrunedPlanRecord`); the legacy stores are untouched.

**Owner decisions flagged.** (1) Activation is owner-triggered (one tap), not automatic: auto-activation would
silently flip the meaning of "today" for existing data and invalidate ~130 browser tests that encode the legacy
model. (2) A plan spans two calendar dates. (3) The streak day straddling the cutover is judged by its legacy
successor.

---

## Calendar Day + Extended My Day V1: FIX FIRST applied — candidate, not integrated

**Same branch `feat/calendar-day-extended-my-day-v1`**, from `origin/main` @ `b7796e4`. Strict review of
`77efac6` returned FIX FIRST with 5 bounded blockers; 4 fixed, 1 remains a genuine structural STOP (not
faked). Release token `20260927-calendar-day-extended-my-day-fix1` (retires
`20260927-calendar-day-extended-my-day-v1`). `www/` re-mirrored.

**Corrects the entry below — its central claim was FALSE:** "an account with no deadline configured keeps
its historical number... the two streak models never disagree" implied the new deadline-streak was
consistent with live planning. It was not, for any account with an ACTIVE non-midnight Personal Day
boundary. `planTargetOriginatingOnCalendarDate(dateKey)` resolved the operational day whose OWN
`boundaryStartDate` equalled the calendar date being asked about — under an 18:00 boundary at Sunday 11:00,
that is a DIFFERENT, empty target than `current()` (which is still Saturday's operational day, Sat 18:00 →
Sun 18:00). A plan prepared through the ONE normal workflow (which always targets `current()`) was
therefore invisible to the streak — a genuine split-brain, reproduced with a real operational-plan
repository + live wiring in review, not a labeling issue. `planTargetOriginatingOnCalendarDate` is removed.

**BLOCKER 1 (calendar-primary planning authority) — STOP, not faked:** proven with the real model
(`operationalDayStartingOn`, `operationalDayInterval`, `resolveClockTimeInOperationalDay`) that under an
18:00 boundary, NO existing ref can represent "Sunday" as its own plan identity while containing a real
Sunday-11:00 timestamp — the ref that starts on Sunday only begins at Sunday 18:00, and an anchor-governed
("legacy calendar-day") ref routes straight to the frozen `plans[dateKey]` store via
`resolvePlanAuthority()`'s `isLegacyOperationalDay` check (12 files depend on that routing invariant),
which cannot hold cross-midnight items. Making `current()` genuinely calendar-primary requires the
operational-plan model itself to gain a calendar-midnight-native identity — real architecture expansion,
out of this phase's bounded scope. **Fixed instead (smaller, sound, and the actual root cause of the
concrete failing case):** the deadline-streak now walks the SAME `current()`/`previous()` target chain
every planning surface already reads and writes — never an independently-derived one — so reads and writes
are structurally the SAME record. This is not full calendar-date primacy for a boundary-ENABLED account
(such an account's "day" for planning/streak purposes remains the boundary-defined operational day, exactly
as it already was for every other surface); it eliminates the split-brain, which was the actually damaging
defect.

**BLOCKER 2 (historical timezone stability) — fixed:** `DeadlineRevision` now owns `timezone` (captured once
at `proposeDeadlineRevision()` time, canonicalized, immutable), mirroring `BoundaryRevision`.
`deadlineInstantForCalendarDate(dateStr, revisions)` dropped its external timezone parameter entirely and
is now a pure forward simulation over revisions in effective order, comparing only absolute instants — never
mixing civil time across two revisions' timezones — so it generalizes correctly across a timezone change
with no special case. A revision's clock time can be EARLIER than the account's Personal Day boundary time
(a plausible combination — an 08:00 "plan by" deadline under an 18:00 evening boundary): the naive
origin-date deadline would then precede the operational day's own start, so `effectiveDeadlineDateKey()`
uses the FOLLOWING calendar date's occurrence instead when that happens — still one governing instant,
correctly inside the target's own interval, used identically for the deadline lookup AND the intentional
off-day lookup (exposed to Settings via `PlanAuthority.deadlineDateKeyForTarget()`, never re-derived).

**BLOCKER 3 (carryover actionability) — fixed:** a live/current carryover row is now completable.
`PlanAuthority.completeCarryoverItem()` bypasses `updateItem`'s general "past My Day" refusal
(`assertDirectSchedulingTarget`) but independently RE-VERIFIES, from the item's own real resolved start
instant, that it lands on today's calendar date before writing — never trusting the caller, so it can never
edit an arbitrary historical day. Writes through the existing guard-free `saveItems` to the SAME
Sunday-originating dayId + itemId; no clone under Monday.

**BLOCKER 4 (standard test/lint gates) — fixed:** `plan-by-deadline-model.test.js`,
`-repository.test.js`, `-sync.test.js`, `plan-authority-deadline-streak.test.js` wired into `npm test`'s
actual chained command; the 4 production modules added to `eslint.config.js`'s module-sourceType group and
to `npm run lint`'s file list (they were parsing-erroring before — 3 real lint errors, now 0).

**BLOCKER 5 (equal-authority contradictory revisions) — fixed:** two deadline revisions sharing an
`effectiveFromInstant` with different facts are no longer resolved by arrival order (the prior design
rejected whichever arrived second, permanently, per-device — a silent, arrival-order-dependent split-brain
in the opposite direction from lexicographic-id-picking, but still order-dependent). Both facts are now
WRITTEN and preserved (`mergeRemoteDeadlines` no longer gates the write on
`normalizeDeadlineRevisionHistory`); `findEqualAuthorityConflicts`/`activeEqualAuthorityConflicts` detect it
without picking a winner; `planningDeadlineStreak()` reports an explicit `'conflict'` status (never a false
`'missed'`) until the owner resolves it by saving a new revision — `proposeDeadline()` builds from the
conflict-free subset already, so that always works, and the old conflict is preserved as history, never
deleted.

**Tests:** 79 plan-by-deadline unit tests (up from 60 — 8 new for historical-timezone stability and
conflict detection at the model layer, 4 new at the repository layer for conflict merge/preserve/resolve, 7
new at the plan-authority layer including the production-equivalent boundary-ENABLED reproduction of the
concrete failing case), all passing. `tests/calendar-day-extended-my-day.spec.js` grew from 7 to 9 cases
(the carryover no-duplication test now proves an actual completion round-trip instead of asserting the
pre-fix disabled state; one new negative test for the completion safety re-check).

## Calendar Day + Extended My Day V1 — candidate, not integrated

**SUPERSEDED by the FIX FIRST entry above: this entry's "no split-brain" and "the two streak models never
disagree" claims are FALSE as written — see the correction above for the actual finding and fix.**

**Candidate on `feat/calendar-day-extended-my-day-v1`** (from `origin/main` @ `b7796e4`, Device-Local Account
Isolation V1). Not pushed, merged or deployed. Release token `20260927-calendar-day-extended-my-day-v1`
(retires `20260926-device-local-account-isolation-fix1`). `www/` re-mirrored.

**OLD:** the Personal Day boundary defined the primary My Day window and governed planning-streak timing
(a day was "earned" only if the FOLLOWING personal day was prepared before it began — see
`plan-authority.js`'s existing `habitEarned`/`streak`).

**NEW:** calendar date is canonical for the primary UI; the Personal Day boundary subsystem is fully
preserved (relabeled "legacy/advanced" in Settings, still live, still synced, still recoverable — nothing
deleted, nothing migrated) but is no longer the primary day/streak authority. A new, independent,
account-owned **Plan-by deadline** setting now governs planning-streak evaluation:

- `plan-by-deadline-model.js` — pure math: a revision history with NO anchor concept (unconfigured = paused,
  never a guessed default), reusing `personal-day-boundary-model.js`'s DST-safe civil-time primitives
  (`resolveCivilBoundary`, `nextBoundaryInstant`) rather than re-implementing them. `proposeDeadlineRevision`
  gives exactly the §9 activation rule (today if the new time hasn't passed yet, tomorrow otherwise) for free.
  `deadlineInstantForCalendarDate` handles a revision change taking over mid-date. `evaluatePlanningDeadlineQualification`
  and the intentional-off-day helpers are pure, deterministic, timer-free (§12).
- `plan-by-deadline-repository.js` / `-sync.js` — local persistence + cross-device sync for deadline revisions
  and Intentional Off-Day records, mirroring the Personal Day Boundary's `<key>:<roomId>` room-scoping
  (`appRoomOwner()`) exactly, so account isolation is structural, not bolted on. The sync bridge is a lighter
  per-child `update()` + whole-collection listener (not `personal-day-boundary-sync.js`'s Firebase
  `.transaction()`) — deadline/off-day changes are rare, single-user, per-own-id writes, so the transactional
  machinery built for a different subsystem's observed race isn't needed here.
- `plan-authority.js` — additive: `planningDeadlineStreak(nowMs)` (new deadline-based streak, independent of
  the existing `streak()`), `planTargetOriginatingOnCalendarDate(dateKey)` (the day that actually STARTS on a
  calendar date, vs. `daysOverlappingCalendarDate`'s "every day overlapping it"). The existing `streak()` and
  `habitEarned()` are byte-for-byte untouched; an account with no deadline configured keeps its historical
  number exactly as before (§8).
- `index.html` My Day: `#timeline-date-label` is calendar-date-primary now ("Today's timeline" / "Friday,
  September 25's timeline"), never the old "My Day · Fri 6PM → Sat 6PM" interval span. A date-break divider
  separates rows landing on two different calendar dates within one still-active personal day (§21, case 1).
  A new **"Carryover from Sunday"-style** section surfaces a PRIOR operational day's items that land on
  today's calendar date once that day is no longer current (§21, case 2) — a pure projection via
  `TomorrowTimelineModel.deriveMyDayPlannedRows` called against the prior day's own target, rendered through
  the SAME row template and the SAME `toggleTimelinePlanDone(dayId, itemId)` handler: no cloned record, no
  duplicate completion state. Once the source day has fully ended, its items are correctly read-only there
  too — the pre-existing `isTimelineTargetEditable` "past My Days are history" rule, not a new one.
- Settings: a new "Planning deadline" section (`plan-by-deadline-ui.js`) is now primary; "Personal day
  boundary" is relabeled "(legacy/advanced)" but left fully visible/interactive (a collapsed `<details>` was
  tried and reverted — it hid the panel from a dozen existing, still-valid regression tests and from
  assistive tech, which is not what "de-emphasize" means here). The streak line shown on Today (`s-streak`
  Planning-streak text and the Partner card) now prefers `planningDeadlineStreak()` once configured, falls
  back to the historical `streak()` otherwise.
- Scope explicitly NOT changed: the legacy `plans[dateKey]` store still cannot hold cross-midnight items
  (frozen, per §18/19) — cross-midnight plans and carryover are only possible for accounts that have an
  active operational day (i.e. have ever configured ANY boundary revision, including 00:00), exactly as
  before this phase. A never-enabled account's My Day was already plain-calendar-canonical; this phase adds
  the deadline/off-day streak model for it too (verified with a never-enabled account in
  `plan-authority-deadline-streak.test.js`) but does not and cannot add cross-midnight carryover to the
  frozen legacy store without the destructive migration §1/§18 forbid.

**Bug found and fixed by the new browser suite** (not by unit tests): `validateIntentionalOffDayRecord`
required `revokedAtMs > declaredAtMs` strictly; a revoke in the SAME instant as the declare (realistic with a
fast UI action or a frozen/mocked clock) failed validation and threw mid-render, leaving the Settings toggle
stuck. Now `>=`.

**Tests:** `plan-by-deadline-model.test.js` (23), `plan-by-deadline-repository.test.js` (15),
`plan-by-deadline-sync.test.js` (10), `plan-authority-deadline-streak.test.js` (12) — 60 new, all passing, zero
existing test behavior changed except the ones below. `tests/calendar-day-extended-my-day.spec.js` — 7 new
Playwright cases (settings, off-day round-trip, date-break, carryover + no-duplication proof, midnight
boredom). Updated (not weakened) 8 pre-existing assertions across `tests/my-day-timeline.spec.js` and
`tests/planning-continuity.spec.js` that asserted the OLD interval-spanning label text — the primary label
semantic they were pinning intentionally changed; their underlying content/behavior assertions are untouched.

---

## Device-Local Account Isolation V1 — candidate, not integrated

**Candidate on `fix/device-local-account-isolation-v1`** (from `origin/main` @ `7ae7c68`, Focus Redemption
Account Isolation V1). Not pushed, merged or deployed. First reviewed at `2bf9cf4` (strict review: FIX FIRST,
see "FIX FIRST" below). Release token `20260926-device-local-account-isolation-fix1` (retires
`20260925-device-local-account-isolation-v1`, the reviewed candidate's token, and
`20260924-focus-redemption-account-isolation-v1`).
storage.js changed, and the Learning Plan / Capability-Career / Daily Routine repositories joined the pinned
import-map group, so every importer (Learning, Career, Life view, Plan Tomorrow, routines) resolves ONE scoped
instance of one generation. The learning-plan-ui / capability-career-ui / daily-routines-ui entry tags moved
to the same token. `www/` was re-mirrored.

**Reproduced before the fix** (real browser, real index.html + runtime modules, real auth switch order,
room-partitioned Firebase fake, `origin/main` @ `7ae7c68`), direct A -> B, no sign-out, no reload:
- Learning Plans (`ta3-learning-plans-v1`), Capability/Career (`ta3-capability-career-v1`) and Daily Routines
  (`ta3-daily-routines-v1`) were one unowned slot per device. B's Learning, Career, Today-routines and Life
  views showed A's plan / skill / routine; the Learning view still held A's plan in its DOM with no re-render.
  Device-local only: none of the three has a Firebase path.
- Daily reviews (`ta3-reviews`) and weekly reviews (`ta3-weekly-reviews`) were one unowned map each, read once
  at boot and merged with whichever room was joined. B's Reflect view listed A's reflections; the weekly
  forms stayed pre-filled with A's text; the review modal pre-filled A's fields.
- **Reviews / weekly reviews remote classification: C + D + E — they push (`fbRoomRef.update` on save),
  merge bidirectionally (the listener merges remote into the unowned map by `_savedAt`), and had stale-listener
  risk (no `isCurrentSync()` guard; the sign-out teardown never detached them).
  REMOTE CROSS-ROOM LEAK — PROVEN:** B's own save of today's review wrote `{win: <B>, waste: <A's text>}` to
  `rooms/uid_B/reviews/<date>` (the save spreads the existing, A-derived record), and merely focusing and
  blurring one weekly field (onblur autosave) wrote A's weekly review to `rooms/uid_B/weeklyReviews/<week>`.
  A late delivery from A's room after the switch merged into B's map; sign-out left every review in memory.
  There is no bulk push of reviews on connect, so the leak needed a B save of a date/week A had written.
- All 10 cases of the new spec fail against `7ae7c68` (run in a throwaway detached worktree, since removed).

**What changed — bounded; no new identity or sync mechanism:**
- `storage.js`: `reviews` / `weeklyReviews` join the existing per-room group (`ta3-reviews:<room>`,
  `ta3-weekly-reviews:<room>`), loaded and cleared by `bindAccountLocalState()`, persisted via
  `setAccountLocal()`. Both listeners now return early unless `isCurrentSync()`. `rebindAccountLocalState()`
  closes and blanks the review modal, cancels a pending gap-editor detour back into it, and calls the three
  module reset hooks, `renderReflectView()` and the Life view render. Scope of that guarantee: the five
  account-scoped stores' own UI and the Review modal (see FIX FIRST) — NOT all application DOM. The Life view
  still renders the device-global Life Ledger, which remains cross-account visible (see residual risks).
- `index.html`: the review modal and the Reflect weekly forms record the account they were filled from;
  `saveReview()` / `saveWeeklyReview()` / `saveWeeklyPlan()` refuse (toast, no write) unless that account is
  still the owner and the joined room; their pushes go through `ownedRoomRef()`. An empty Daily Reflections
  list now clears its hidden DOM too.
- `learning-plan-repository.js`, `capability-career-repository.js`, `daily-routines-repository.js`: over the
  real localStorage the slot is `<key>:<room>` via the existing `appRoomOwner()` (the coarse-evidence idiom),
  re-resolved on every call. No room -> empty/default reads and writes refused (`no_account`). Injected-storage
  callers (unit tests) are unchanged.
- `learning-plan-ui.js`, `capability-career-ui.js`, `daily-routines-ui.js`: each exposes a reset hook that drops
  the previous account's in-memory state (plans/profile/cached view, selections, open editors, half-typed
  create/import forms, a pending Learning Focus outcome prompt and its Life Ledger retries, the routine
  dialogs and their rendered content) and re-renders. Writes are refused if the state they were built from
  was loaded for another account; routine record controls carry the account they were rendered for, so a
  control from A never acts on B's routine with the same id.
- Life view / Cross-Domain Intelligence / Character Sheet / Plan Tomorrow needed no change: they already
  construct the repositories per render, which are now scoped.
- `eslint.config.js`: declares the two cross-script globals storage.js now reads (`renderReflectView`,
  `_reviewGapDetour`).

**Unowned-key policy:** the bare `ta3-learning-plans-v1`, `ta3-capability-career-v1`, `ta3-daily-routines-v1`,
`ta3-reviews`, `ta3-weekly-reviews` keys are QUARANTINED — never read, adopted, merged, uploaded, rewritten or
deleted. Reviews an account already holds in its own room hydrate back into its scoped slot through the normal
listener. Device-local-only data that exists only in a bare key becomes hidden; no recovery UI. Side effect,
accepted: the legacy boot-time intention prefill from yesterday's review `tomorrow` field no longer fires at
boot (no account owns local state at boot; it used to read the unowned map).

**LOCAL CROSS-ACCOUNT VISIBILITY — FIXED:** learning plan, career/capability, daily routines, reviews, weekly
reviews. **REMOTE CROSS-ROOM LEAK — PROVEN and FIXED:** reviews, weekly reviews.

**Tests:** `tests/device-local-account-isolation.spec.js` (10 cases: A -> empty B, B's own saves into its room,
A -> B with B history + legitimate B editing through the real controls, A -> B -> A, sign-out, late A
listener deliveries, offline, stale editors, same-id stale routine control, same-id stale Learning/Career
writes). Mutation-checked in scratch (each repository unscoped; reviews not rebound; each listener guard
removed; each editor owner guard removed; module rebind hooks removed; routine owner stamp removed; review
modal not blanked; Reflect/Life re-render removed): each turns the spec red. **Correction (strict review):**
the candidate's "review push back on raw `fbRoomRef`" mutant was reported as killed, but that run also
removed the `reflectionOwnerCurrent()` guard. On its own, replacing `ownedRoomRef()` with raw `fbRoomRef` in
`saveReview()` SURVIVES: the write stays protected by `reflectionOwnerCurrent()`, which independently refuses
every scenario the spec exercises. `ownedRoomRef()` there is defense-in-depth and architectural consistency
with the other owned pushes, not a separately tested barrier. Neither guard was weakened. Unit tests: the "omitted storage" Learning Plan test now asserts the scoped contract;
new scoped-repository tests for all three module stores. Existing specs that seeded the now-quarantined bare
keys were moved to the scoped keys (same approach as prior isolation phases).

**Not done here (deliberately):** the bare `ta3-tz` fallbacks in coarse-life-evidence-ui / cross-domain /
character-sheet / life-feed / life-ledger-runtime were left: unreachable in the app (`window.settings` is a
getter whose `timezone` is always set), and removing them would touch five unrelated modules with only
source-level coverage.

**FIX FIRST (after strict review of `2bf9cf4`):**
- *Hidden Review-analysis residue — reproduced on `2bf9cf4`.* With A's entries/plan populating the Review
  analysis, a direct A -> B left, in the closed modal's hidden DOM, `#rv-plan-vs-actual` text
  "A-private planned task" and "A-private tracked activity · 30m" (the candidate blanked only the four inputs).
  Fixed: `resetReviewModalForAccount()` (index.html), called by `rebindAccountLocalState()`, closes the modal,
  resets its per-open state and empties every container it renders from account data (`rv-date-label`,
  `rv-closeout-summary`, `rv-feeling`, `rv-unlogged-decision`, `rv-coarse-evidence`, `rv-metric-details`,
  `rv-attention`, `rv-plan-vs-actual`, `rv-gap-details`, `rv-tomorrow-status`) plus the fields, and collapses
  both details sections. `openReview()` re-renders all of it for the new owner.
- *Sign-out listener teardown — reproduced on `2bf9cf4`.* The sign-out branch detached only a hand-picked
  subset, so `reviews`, `weeklyReviews`, `templates`, `plans`, `focusRedemptions` and `awayState` stayed
  physically attached (inert only through `isCurrentSync()`). Sign-out now calls the existing
  `teardownRoomListeners()` — the one path a direct switch, `disconnectSync()` and `joinRoom()` already use —
  while `roomCode` still names the room, then clears `fbRoomRef`/`roomCode` and rebinds. No new registry;
  `startSync()` re-creates every listener it removes.
- Tests: two new browser cases (hidden Review-analysis residue with an entries/plan marker; sign-out physical
  detach + late-callback inertness + re-sign-in attaching each listener exactly once). Both fail on `2bf9cf4`.
  Scratch mutations killed: reset not called; analysis containers not emptied; sign-out back to the partial
  detach.

**Residual account-isolation risks (NOT fixed here; the app-wide foundation is NOT completely closed):**
- **TIMER / AWAY: REMOTE CROSS-ROOM LEAK — PROVEN** (strict review, pre-existing, same on base): a direct
  A -> B while A's block is running can write A's timer state into `rooms/uid_B/timer` and continue the block as B.
- **LIFE LEDGER: LOCAL CROSS-ACCOUNT VISIBILITY — PROVEN** (strict review): A's plan/step titles appear in B's
  Life view through the device-global `ta3-life-ledger-v1`; remote Firebase path not observed.
- **INTENTION: LIKELY REMOTE CROSS-ROOM LEAK** — `ta3-intention` is device-global and survives a switch,
  and `syncIntention()` writes via raw `fbRoomRef` on blur, so the blur path could write to B; no normal
  user-reachable trigger was established.

## Focus Redemption Account Isolation V1 — candidate, not integrated

**Candidate on `fix/focus-redemption-account-isolation-v1`** (from `origin/main` @ `cb71298`, the
Remaining Remote Cross-Account Isolation V1 commit — the branch this candidate was built on carries the
full history above). Not pushed, merged or deployed. Release token
`20260924-focus-redemption-account-isolation-v1` (retires `20260924-remaining-remote-account-isolation-v1`):
storage.js changed again, and its entry tag moves to the same generation as the whole pinned import-map
group. `www/` was re-mirrored.

**Corrects the previous phase's classification.** The prior entry above classified focus redemptions as
"UNKNOWN," describing `syncFocusRedemptions()` as only "a likely remote path, not fixed or classified as
proven here." That is now classified precisely:
**REMOTE CROSS-ROOM LEAK — PROVEN, and FIXED in this phase.**

**Reproduced before the fix** (real browser, real storage.js lifecycle, room-partitioned Firebase fake,
`fix/remaining-remote-account-isolation-v1` @ `cb71298` code, before this candidate's changes). Unlike
entries/settings/legacy plans, focus redemptions were never scoped by the prior phase — the single
unscoped `ta3-focus-redemptions` local key was the ONLY unowned store `syncFocusRedemptions()` still read.
On a direct A -> B switch (no sign-out, no reload):
- A creates a redemption; it persists to the unscoped `ta3-focus-redemptions` and syncs to
  `rooms/uid_A/focusRedemptions/r_<id>`. `onAuthStateChanged(B)` sets `roomCode = uid_B` and calls
  `startSync()` while memory still held A's redemptions (loaded from the unowned key). First wrong write:
  `startSync()`'s final `syncFocusRedemptions()`, which checked only `if (!fbRoomRef)` — never which
  account's redemptions were in memory — pushed A's redemption to `rooms/uid_B/focusRedemptions/r_<A id>`.
  A's redemption was then also visible/usable as B's (the in-memory `focusRedemptions` array was never
  rebound on the switch).
- The remote `focusRedemptions` listener attached in `startSync()` had no sync-generation guard either: a
  late delivery from A's room, arriving after B became current, could still merge into the (unrebound)
  `focusRedemptions` array and re-persist it to the unscoped key.
- 10 of the 12 new adversarial cases below fail against this pre-fix code (confirmed by temporarily
  reverting storage.js to `cb71298` and re-running the new spec); the 2 that pass on both are the
  same-account-reconnect and legitimate-B-redemption cases, which were never broken.

**What changed (storage.js only, mirrored to `www/`):**
- `focusRedemptions` joins the account-scoped local-state group entries/settings/plans already use:
  `ta3-focus-redemptions:<room>`, loaded and cleared by the same `bindAccountLocalState()` /
  `rebindAccountLocalState()` a direct switch and sign-out already run for the other three stores — no
  second identity system, no new rebind path.
- `syncFocusRedemptions()` now goes through `ownedRoomRef()` (the same primitive `syncEntries()` uses),
  checked immediately before the write, exactly like the other three stores.
- The remote `focusRedemptions` listener in `startSync()` now checks `isCurrentSync()` before applying a
  delivery, the same generation guard the entries/settings/templates/plans listeners already carry.
- `persist()`/`load()` route `ta3-focus-redemptions` through `setAccountLocal()` / the scoped read inside
  `bindAccountLocalState()`, instead of an unconditional device-wide key.
- Semantics unchanged: redemption tombstones (`deleted: true` via `tombstoneUndoRedemptions`), the
  merge-by-`updatedAt` rule in the remote listener, and Focus Wallet's dormant read of `focusRedemptions`
  (unchanged since Motivation Pressure Cleanup V1 — the wallet UI itself stays removed). No creation UI is
  currently wired to this store (dormant, per that phase); the fix is exercised the same way the app
  itself would call `persist()` / `syncFocusRedemptions()` on a real redemption record.

**Unowned pre-scoping data — QUARANTINE:** the bare `ta3-focus-redemptions` key carries no owner. It is
never read, adopted, merged, uploaded, rewritten or deleted. A redemption already in an account's own
room hydrates back into that account's scoped slot through the normal listener. Anything that existed
ONLY in the old bare key (never synced) is hidden. No recovery UI in this phase, matching the policy
already applied to entries/settings/plans.

**Contract note (not changed by this phase):** unlike entries, focus redemptions have no automatic
reconnect-triggered push on a bare `.info/connected` transition from offline to online — convergence
happens via `forceSyncNow()` ("Sync Now") or the next `startSync()` (the next sign-in/switch). This is
pre-existing behavior; the new offline-reconnect test drives convergence the same way a user's "Sync Now"
click would, rather than asserting an automatic push that the product does not perform for this store.

**Correction to the previous phase's timezone claim:** the entry above states the Life surfaces that
resolve the account timezone "never fall back to the unowned key." That is only true while
`window.settings.timezone` is truthy. `cross-domain-intelligence-ui.js`, `life-feed-ui.js` and
`life-character-sheet-ui.js` still contain `(window.settings && window.settings.timezone) ||
localStorage.getItem('ta3-tz') || ''`, and `coarse-life-evidence-ui.js` / `life-ledger-runtime.js` still
read the bare `ta3-tz` key directly as a fallback expression. None of these were touched by the prior
phase or this one; fixing them is unrelated debt, out of scope here.

**Tests:** new `tests/focus-redemption-account-isolation.spec.js` (12 cases, real browser, same
room-partitioned Firebase-fake pattern as `tests/remaining-remote-account-isolation.spec.js`). Covers:
direct A -> empty B (the reproduced leak); A -> B with B history (no merge/overwrite) plus a legitimate B
redemption afterward; A -> B -> A (no duplicates); a direct wrong-room push; a stale late listener
delivery from A after the switch; sign-out (stale callback refused, scoped slot/legacy key untouched,
sign-back-in restores A); offline A -> B with no B cache and with a B cache; same-account reconnect;
the unowned key never adopted/uploaded; same-id A/B isolation. Verified against `cb71298` (pre-fix): 10/12
fail; against the candidate: 12/12 pass.

**Regression:** `tests/remaining-remote-account-isolation.spec.js` (20), `tests/cross-store-account-isolation.spec.js`
(10), `tests/commitments-sync-wiring.spec.js` (6), `tests/coarse-life-evidence.spec.js` (12),
`tests/personal-day-boundary.spec.js` (15) and `personal-day-boundary-web-runtime.test.js` (13, updated for
the new release token) all still pass. Full `npm test` (61 suites) and `npx playwright test` (745 tests)
pass; `npm run lint` reports only pre-existing warnings (0 errors); `npm run check:www-parity` and
`git diff --check` are clean.

**Classification after this phase. App-wide account isolation is still NOT complete.**
- **REMOTE CROSS-ROOM LEAK — FIXED in this phase:** focus redemptions.
- **REMOTE CROSS-ROOM LEAK — FIXED (prior phase):** entries, settings/templates, legacy plans.
- **LOCAL CROSS-ACCOUNT VISIBILITY — PROVEN (unchanged):** learning plan, career/capability, daily
  routines, reviews, weekly reviews.
- **REMOTE WRITE PATH UNKNOWN (unchanged):** reviews, weekly reviews.
- **UNKNOWN (unchanged):** intention, timer/away state.
- **ALREADY SCOPED:** Personal Day boundary, operational plans, commitments, coarse life evidence,
  entries, settings/templates, legacy plans, and now focus redemptions.

Remote cross-room leakage is closed for every synced store proven so far; device-local cross-account
visibility (learning plan, career/capability, daily routines, reviews, weekly reviews) and the
reviews/weekly-reviews remote write path remain open, separate phases.

## Remaining Remote Cross-Account Isolation V1 — candidate, not integrated

**Candidate on `fix/remaining-remote-account-isolation-v1`** (from `origin/main` @ `c346388`). Not pushed,
merged or deployed. Release token `20260924-remaining-remote-account-isolation-v1` (retires
`20260924-cross-store-account-isolation-fix1`): storage.js changed, and its entry tag moves to the same
generation as the whole pinned import-map group, so one page load runs one module generation. `www/` was
re-mirrored.

**Reproduced before the fix** (real browser, real storage.js lifecycle, room-partitioned Firebase fake,
unmodified `origin/main` code). On a direct A -> B switch (no sign-out, no reload):
- **Entries.** `onAuthStateChanged(B)` set `roomCode = uid_B` and called `startSync()` while memory still
  held A's entries (loaded from the unowned `ta3-entries`). First wrong write: `startSync()`'s final
  unconditional `syncEntries()` -> `update rooms/uid_B/entries/e_<A id>`. B's Today showed A's entry.
  Derived stats from A's entries were also published to `uid_B/public`.
- **Settings/templates.** Empty B: `.info/connected` -> `syncSettings()` saw no remote settings and wrote
  A's whole settings object (A's deepGoal, templates, timezone, A's activity names in `activityColors`)
  to `rooms/uid_B/settings`. B with its own older settings: A's newer `_savedAt` made `syncSettings()`
  OVERWRITE `rooms/uid_B/settings`, `rooms/uid_B/templates` and `templatesSavedAt`.
- **Legacy plans.** B's plans listener merged B's remote plans into the single unscoped `plans`
  (A + B, persisted to `ta3-plans`). An ordinary B edit (`addPlanItem` -> `savePlanItems` -> `syncPlans`)
  then transacted A's task into `rooms/uid_B/plans/<date>`.
- **Also found:** the in-memory undo snapshot survived the switch (Undo restored A's entry into B's room);
  the device-wide timezone pin `ta3-tz` was overwritten by B's hydration and would then be read as A's
  on the way back (A would show, and later push, B's timezone).

**What changed:**
- `entries`, `settings` (templates included) and legacy `plans` are stored per room:
  `ta3-entries:<room>`, `ta3-settings:<room>`, `ta3-plans:<room>`. The sync metadata that decides pushes
  is scoped with them: `ta3-lv:<room>` (local version) and `ta3-last-sync:<room>`. The owner comes from
  storage.js `roomCode`, the same source `appRoomOwner()` reads. No new identity system.
- The timezone pin is per account (`ta3-tz:<room>`). Its precedence is unchanged: within an account the
  pin still wins at load, and newer remote settings still overwrite it. Only its ownership changed.
  Time Truth V1 already defines it as the *account* timezone. The Life surfaces that resolve the
  timezone from `window.settings` first now get a read-only view of the active account's settings,
  so they never fall back to the unowned key.
- A direct switch tears down the previous room's listeners (the existing `teardownRoomListeners()`,
  documented as "call before switching rooms") and rebinds memory to the new account's slots BEFORE
  `startSync()` can push or merge anything. The rebind also drops the previous owner's deferred remote
  plan candidates and undo snapshot. Sign-out rebinds to "no account": memory is empty or default and
  nothing is persisted for these stores (plan saves are refused).
- Every push of these stores (`syncEntries`, `syncSettings`, `syncTemplates`, `syncPlans`, the settings
  saves and the entry-clearing actions in index.html) goes through `ownedRoomRef()`. It requires joined
  room == owner of the state in memory == the room the ref points at, including the Firebase ref's own
  `key`.
- Async continuations are bound to the account that started them:
  - The settings read, `forceSyncNow` and `reconcileRemoteActiveState` check ownership after their awaits.
  - The legacy-plan transaction re-checks inside every run, including Firebase retries, and aborts when
    ownership changed. It never writes a committed result into another account's local plans.
  - Listener callbacks for entries, settings, templates, plans and the reconnect hook carry a sync
    generation. They go inert after a switch, sign-out or a later `startSync()`.
- Semantics unchanged: entry conflict resolution (`resolveEntrySync`, tombstones as `deleted` flags),
  the legacy plan merge model, and settings/template stamp precedence. Legacy plans still have no
  reconnect replay of their own: the next same-date save transacts the whole local plan, as before.
  Operational plans / Personal Day / commitments / coarse evidence modules are untouched.

**Unowned pre-scoping data — QUARANTINE:** the unscoped `ta3-entries`, `ta3-settings`, `ta3-plans`,
`ta3-tz`, `ta3-lv` and `ta3-last-sync` keys carry no owner. They are never read, adopted, merged,
uploaded, rewritten or deleted. Records already in an account's own room hydrate back into that
account's scoped slot through the normal listeners. Anything that existed ONLY in the old local key
(never synced) is hidden. That includes a device-pinned timezone that differed from the account's synced
timezone. No recovery UI in this phase.

**Tests:** new `tests/remaining-remote-account-isolation.spec.js` (20 cases, real browser). It covers:
- A -> empty B, and A -> B with B history for all three stores;
- an ordinary B plan edit, and B settings/template edits;
- A -> B -> A, and direct wrong-room pushes;
- stale settings reads (two variants), plan-transaction retry and listener delivery; stale undo;
- sync-metadata ownership, offline switch with and without a B cache, and sign-out;
- same-account reconnect, same-id tombstones, unowned-key quarantine and cloud re-hydration;
- device-local keys, reload as another account, and operational-plan caches.

It fails 19/20 against `origin/main` code (some only because the scoped slots do not exist there; the leak cases fail on the leak itself) and passes 20/20 on the candidate. Mutation checks: removing the switch rebind, the ref-key check, the transaction re-check, the settings-read re-check, the undo reset, the entries/settings/plans listener guards, the scoped lv read or the sign-out rebind each makes it fail. Removing only the teardown-on-switch or only the reconnect-hook guard does not, because each is covered by the other layer. The post-commit plan check is only reachable if the in-transaction re-check also fails.
Existing specs that seeded the unscoped keys now seed the signed-in test account's scoped slots. Harnesses
that faked "signed in" with only `currentUser`, or swapped in a capture `fbRoomRef`, now join/bind the
room the way `onAuthStateChanged`/`startSync` do.

**Classification after this phase. App-wide account isolation is still NOT complete.**
- **REMOTE CROSS-ROOM LEAK — FIXED in this phase:** entries, settings/templates, legacy plans.
- **LOCAL CROSS-ACCOUNT VISIBILITY — PROVEN (unchanged):** learning plan, career/capability, daily
  routines, reviews, weekly reviews.
- **REMOTE WRITE PATH UNKNOWN (unchanged):** reviews, weekly reviews.
- **UNKNOWN (unchanged):** focus redemptions, intention, timer/away state. (Code reading: `startSync()`
  still ends with `syncFocusRedemptions()`, which pushes every local redemption into the joined room.
  That is a likely remote path, not fixed or classified as proven here.)
- **ALREADY SCOPED:** Personal Day boundary, operational plans, commitments, coarse life evidence, and
  now entries, settings/templates, legacy plans.

Remote cross-room leakage is closed for the synced stores proven so far; device-local cross-account
visibility remains.

## Cross-Store Account Isolation V1 — integrated on `main` @ `c346388`

(Heading corrected: this section was written while it was a candidate. It was fast-forwarded to `main`
at `c346388` on 2026-09-24. The text below describes the candidate as reviewed.)

**Candidate on `fix/cross-store-account-isolation-v1`** (from `origin/main` @ `cfe8800`). Not pushed,
merged or deployed. First reviewed at `1edc639` (strict review: FIX FIRST, see below). Release token is
now `20260924-cross-store-account-isolation-fix1` (the `1edc639` candidate used
`20260924-cross-store-account-isolation-v1`, now retired; before that `20260924-operational-plan-account-isolation-v1`).
The four changed repository/sync modules and `coarse-life-evidence-ui.js` are in the pinned import-map
group, and the `commitments-sync.js`, `coarse-life-evidence-sync.js` and `coarse-life-evidence-ui.js` entry
tags carry the same token, so one page load runs one module generation. `www/` was re-mirrored.

**Stores fixed (PROVEN, then fixed):**
- **Commitments** (`ta3-commitments-v1`). Reproduced before the fix, both in a unit harness following
  storage.js's order and in a real browser against unmodified `origin/main`. On a direct A -> B switch
  (no sign-out, no reload) the first wrong write was a transaction at `rooms/uid_B/commitments/<A id>`
  (commitments-sync.js `syncCommitment` <- `pushAllLocal` <- storage.js `.info/connected`). The subtree
  listener stayed bound to A's room, and A's commitments (and A's My Day rows) read as B's current state.
- **Coarse life evidence** (`ta3-coarse-life-evidence-v1`). Reproduced the same two ways. The first wrong
  write was `update rooms/uid_B/coarseLifeEvidence/<A id>` from `pushAllLocal`, diffing A's cache against
  A's stale snapshot, so every A record A's remote lacked went to B. A's records also read as B's, a
  UI edit under B wrote them into B, and A's other devices kept merging into the shared cache under B.

**What changed:**
- Both caches are stored per room (`<key>:<room>`). The owner comes from the existing canonical
  `appRoomOwner()` (storage.js `roomCode`), not from a new identity store. With no room there is no
  active cache: reads are empty, commitment writes return `{ok:false, reason:'no-account'}`, evidence
  `save()` throws (the UI already shows the message), and `remove()` / merges change nothing.
- Every push requires joined room == cache owner == target room, or it writes nothing. For commitments
  this is re-checked inside the transaction (including a Firebase retry) and before merging a committed
  result back. For evidence, `pushRecord` also requires the record to be exactly what the active cache
  holds, and `pushAllLocal` diffs only against a snapshot from that same room (before the first
  snapshot it waits for the bootstrap push instead of clobbering a newer remote value). Evidence pushes
  are single `update()` calls: no transaction or retry callback exists, and nothing is merged back.
- Each listener carries its room and a token. `attach()` under a different room detaches and rebinds.
  Stale, old-room and post-sign-out callbacks are dropped, and bridges announce a rebind so surfaces
  re-render.
- The coarse-evidence editor is bound to the account it was opened under (see the FIX FIRST section:
  closing it alone did NOT protect against a cross-account save).
- Commitment offline intents are queued per owner room: B's reconnect neither drains A's queue nor
  loses it.
- The coarse-evidence bridge now attaches itself if the room was already joined before the deferred
  module loaded (the same fix commitments-sync.js and personal-day-boundary-live.js already carry).
  This was pre-existing debt, but scoping made it necessary: the scoped slot is filled from the room's
  own copy by that listener.
- storage.js is unchanged.

**Legacy quarantine policy (both stores):** the unscoped `ta3-commitments-v1` and
`ta3-coarse-life-evidence-v1` keys are unowned. They are never read as current, adopted, merged into,
uploaded or deleted, and they stay byte-identical on the device. Records that were synced before still
come back for their real owner from that owner's room. Records that exist only in the legacy key (never
synced) stay invisible. No recovery UI is included; a provenance-based recovery would be a separate
phase if wanted.

**Adjacent stores — audited only, NOT fixed. App-wide account isolation is NOT complete.**
Each store is classified on two separate questions: REMOTE (can account A's data be written into
account B's Firebase room?) and LOCAL (does account B's session on the same device see account A's
data?). "Not remotely synced" does NOT mean "account isolated".

- **REMOTE CROSS-ROOM LEAK — PROVEN** (executed in a real browser against `origin/main` code; storage.js
  is identical on this candidate). These are also LOCALLY VISIBLE across accounts:
  - **Entries.** `startSync()` ends with an unconditional `syncEntries()`, so a direct switch wrote A's
    entry to `rooms/uid_B/entries/e_<id>`. A's entries also show as B's (merged with B's).
  - **Settings, including templates.** `syncSettings()` on connect wrote A's settings to
    `rooms/uid_B/settings`. When B had its own settings, A's templates overwrote B's
    (`settings.templates` and `rooms/uid_B/templates`).
  - **Legacy plans** (`plans[dateKey]`). B's remote plans merge into the unscoped local store. An ordinary
    B plan edit (`savePlanItems`) then pushed A's task into `rooms/uid_B/plans/<date>`.
- **LOCAL CROSS-ACCOUNT VISIBILITY — PROVEN; NOT REMOTELY SYNCED:** learning plan
  (`ta3-learning-plans-v1`), career/capability (`ta3-capability-career-v1`) and daily routines
  (`ta3-daily-routines-v1`). Each is one unscoped device-wide key with no owner or room concept, and
  none has a Firebase path, so there is no cross-room write. But every account signed in on the device
  sees (and can edit) the same data. The strict reviewer reproduced this, and the code has no account
  scoping at all.
- **LOCAL CROSS-ACCOUNT VISIBILITY — PROVEN; REMOTE WRITE PATH — UNKNOWN:** **reviews** (`ta3-reviews`,
  storage.js global `reviews`) and **weekly reviews** (`ta3-weekly-reviews`, global `weeklyReviews`).
  Both were reproduced in a real browser: after a direct A -> B switch, B's session held A's review and
  A's weekly review. The switch itself wrote neither into B's room (the only B write observed there was
  `settings`). Whether a later B save of the same day or week can carry A's data into B's room was not
  tested.
- **UNKNOWN (not audited):** focus redemptions, intention, timer/break/away state. These are unscoped
  storage.js globals; neither question was answered for them.
- **ALREADY SCOPED (both questions):** Personal Day boundary, operational plans, commitments, coarse life
  evidence.

**FIX FIRST (strict review of `1edc639`) — coarse-evidence editor owner binding:**
- Reproduced in a real browser against `1edc639`: account A opened Edit on a persisted record, then
  switched directly to B. The rebind "close" only removed the `open` class. The overlay stayed in the
  DOM (hidden by opacity only), the inputs still held A's record, and focus stayed inside it. Tab to
  Save, then Enter, ran `saveCoarseEvidenceEditor` -> `repository.save`. The first write was A's record
  into the local slot `ta3-coarse-life-evidence-v1:uid_B`, then `pushRecord` wrote
  `rooms/uid_B/coarseLifeEvidence/<A id>`. The bridge guards could not catch it: by then it really was a
  B-cache write.
- What now holds (coarse-life-evidence-ui.js only; the repositories and sync bridges are unchanged):
  - Each editor session is bound to the room that was joined when it opened (the canonical
    `appRoomOwner()`).
  - Save refuses before reading any field unless that room is still the joined room. A closed or
    invalidated session never saves.
  - Closing the editor (Cancel, a save, or the account-rebind close the sync bridge already triggers)
    ends the session. It clears the record identity, every field value, the edit/add title and the
    error, and moves focus out of the hidden overlay.
  - The Review list's Edit and Remove actions are bound to the room the list was rendered for. This
    matters because ids are `date::label`: without it, a stale A row's Remove would delete B's own
    record with the same id.
  - A save while signed out keeps the existing "Sign in" message and writes nothing.
- Add mode: unsaved A-side input is cleared on rebind and cannot be saved under B.

**Residuals:** if a DST-ambiguity choice is pending in the commitment form when the account switches,
confirming it saves to the new account. This is unsaved text the user typed, not persisted A data;
otherwise the form re-renders blank and edits resolve to `not-found`. planning-continuity-ui.js has no
account-rebind hook that could clear it without new UI plumbing, so it stays as documented debt.
`pushAllLocal` still drains only the queue when the queue is non-empty (pre-existing same-account
behaviour, unchanged).

## Operational Plan Account Isolation V1 — integrated 2026-09-24

**Integrated to `main` @ `cfe8800295df2a3ec83ffc6a595c926eccc2a24b`** (fast-forward from `1e7967a`; built on
`fix/operational-plan-account-isolation-v1`). *Corrected 2026-09-24: this entry was first written while
it was still a candidate.* Release token bumped to `20260924-operational-plan-account-isolation-v1`
(was `20260923-pdb-legacy-recovery-v2`) so every changed module in the pinned Personal Day / plan graph
is served at a new URL: one page load, one module generation.

**PROVEN / FIXED:**
- The operational-plan cache was one unscoped localStorage key (`ta3-operational-plans-v1`). On a direct
  account switch (A -> B, no sign-out, no reload) the reconnect push sent every record in it into the
  joined room: Account A's plan data was written into Account B's Firebase room, even when B had never
  enabled a Personal Day boundary. Reproduced before the fix.
- Operational plans are now stored in room-scoped local slots (`ta3-operational-plans-v1:<room>`), owned
  by the same room identity the Personal Day cache uses. No room joined = no active cache.
- Push, transaction retry, post-commit merge, hydration, listener and PlanAuthority derived-cache paths
  all enforce room ownership (joined room == cache owner == target room); a mismatch writes nothing.
- Stale cross-room listener callbacks (after a switch, or after sign-out's detach) are rejected.

**LEGACY POLICY:** the old unscoped `ta3-operational-plans-v1` is unowned and quarantined: it is not read,
adopted, uploaded or deleted. No legacy recovery is included; plans that exist only there (e.g. written
offline and never synced) stay invisible until a separate, provenance-based recovery phase, if wanted.

**OPEN ADJACENT DEBT — cross-account leakage is NOT solved app-wide:**
- PROVEN vulnerable (reproduced with the same direct-switch order): commitments, coarse life evidence.
- LIKELY vulnerable (code path only, not executed): entries, settings, legacy plans (`plans[dateKey]`).
- UNKNOWN / not yet audited: routines/templates, learning plan, career/capability.
- ALREADY SCOPED: Personal Day boundary; operational plans after this candidate.

**Non-blocking performance debt:** hydration fills a fresh slot with the room's full operational-plan
history, and reconnect re-pushes every stored record (idempotent merges, but one transaction each), so
reconnect cost grows with history.

## Personal Day Recovery Compatibility Fix — integrated 2026-09-23

**Integrated to `main` @ `3a7788a` by fast-forward** (from `origin/main` @ `6f0080e`, unmoved since
review), pushed. Deployment is automatic on push to `main` (GitHub Pages); see the deploy record for
this push's run.

A real account's diagnostics showed `remote compatibility: false` even though every
individually-checked precondition (legacy present/valid, remote not rejected/conflicting) held.

**PROVEN:** `representedIn()`'s exact-id-match branch compared revisions with
`JSON.stringify(exact) === JSON.stringify(needle)` — a byte-level comparison that is sensitive to
JS object property order. A real Firebase RTDB `.val()` round-trip does not guarantee it preserves
the property order a revision was originally written in, while a legacy anchor read from
localStorage keeps its original construction order — so two semantically identical anchors could
serialize differently and be misjudged as incompatible. `recover()`'s own post-push read-back
confirmation had the identical defect and would have mis-reported a genuinely successful recovery
as failed/uncertain.

**FIXED:** both sites now reuse the model's own `revisionsAreSemanticDuplicates()` — already
field-by-field, already order-independent, already the established equivalence contract for this
schema (which has no fields beyond id/boundaryTime/timezone/effectiveFromInstant to begin with).
Verified with synthetic-only fixtures that the fix is exactly order-independent and not more
lenient: a different timezone, boundary time, or effective instant under the same id is still
correctly reported incompatible; only property order stopped mattering.

**UNCONFIRMED:** whether property order was in fact the specific cause of the real account's
`compatible: false` — that can only be confirmed once the owner reopens `?pdbdiag=1` on the
affected device and the new `remote compatibility reason` diagnostics row is read. Do not treat the
owner's account as fixed until that is observed.

**Remaining, deliberately out of scope:** `personal-day-boundary-sync.js` still has two other
`JSON.stringify`-based revision comparisons (`pushRevision`'s `existingSameId` idempotency check,
`pushAllLocal`'s diff check) carrying the same latent property-order risk. Real, reachable, but not
implicated by the reported symptom — left as open follow-up debt, not fixed here, to keep this
change to the smallest possible correction.

No production Firebase write, recovery click, or attestation occurred as part of this fix or its
integration.

Verification before push: `npm test` 453/453, full Playwright 707/707 (1 confirmed pre-existing
flake — passed clean in isolation, no overlap with the 4 files this change touched), lint 0
errors/38 warnings (baseline), `check:www-parity` OK (71 files), `git diff --check` clean — all
reproduced in a clean, isolated integration worktree on the fast-forwarded tree.

## Personal Day Legacy Recovery V2 — integrated 2026-09-23

**Integrated to `main` @ `eb560c5` by fast-forward** (from `origin/main` @ `6c10d0c`, unmoved since
review), pushed. Deployment is automatic on push to `main` (GitHub Pages); see the deploy record for
this push's run.

- **Structural compatibility is not ownership proof.** `analyzeRecoveryCompatibility` decides only
  whether appending a device's old, unowned legacy cache would be structurally safe — deterministic,
  append-only, no contradiction. It never claims, and cannot know, whose account the cache belongs to.
- **The legacy cache remains unowned.** Nothing this app persists proves who created it; it is read,
  never adopted automatically, never deleted, never rewritten.
- **Explicit owner attestation is the provenance gate.** A checkbox — "I confirm this setting is
  mine and should be attached to the account I'm currently signed in to" — is the only thing that
  authorizes a write. False by default, never inferred from the Recover click itself.
- **Attestation is session-local and invalidates on reload, account switch, or a change in what
  would actually be appended.** It is never persisted as account data, and is re-checked fresh
  (current room + current compatible set) every time `recover()` runs.
- **No automatic recovery.** Verified directly: the only call sites of `attest()`/`recover()` in the
  whole runtime are the checkbox's own change handler and the Recover button's own click handler —
  nothing in module initialization, hydration, rendering, diagnostics, the auth callback, or the
  sync callback ever calls either.
- **Deployment itself performs zero recovery writes.** Loading the app, signing in, and syncing
  never call `recover()` — a production recovery still requires the owner's explicit checkbox check
  and Recover click, on their own device, after reviewing the boundary/timezone shown and the
  ownership disclaimer.

Still open, unrelated to this work: phone/mobile web authentication state; the operational-plan
cross-account leakage noted in a prior review.

Verification before push: `npm test` 1321/1320/0 (1 known pre-existing skip), full Playwright
707/707 clean, lint 0 errors/38 warnings (baseline), `check:www-parity` OK (71 files), `git diff
--check` clean — all reproduced in a clean, isolated integration worktree on the fast-forwarded
tree, not just on the feature branch in isolation.

## Personal Day Legacy Recovery V2 — 2026-09-23

**Built on `fix/personal-day-legacy-recovery-v2`, branched fresh from `main` @ `6c10d0c`** (the
integrated wire-format fix) — not the superseded `fix/personal-day-legacy-recovery-v1` (preserved,
unchanged @ `b351220`, historical only). Not merged, not deployed.

**Product decision: recovery via human owner attestation, not inferred provenance.** The prior
design reasoned "the account's cloud history is a structural subset of the device's old legacy
cache, therefore recovery is provably safe" — but the legacy cache is UNOWNED (nothing this app
persists proves which account created it), so content compatibility can never be ownership proof.
This version separates the two questions:

- **Compatibility** (`analyzeRecoveryCompatibility` — renamed from `analyzeRecovery`; the result
  field is `compatible`, never `recoverable`/`provenSafe`/`safe`) answers only "would appending the
  missing revision(s) be structurally safe" — deterministic, append-only, no contradiction. A
  same-timezone different account, or an authoritatively empty account, can be a compatible
  candidate purely by coincidence, and the software says so honestly rather than implying ownership.
- **Provenance** is gated entirely on an explicit, session-local owner attestation (a checkbox: "I
  confirm this setting is mine and should be attached to the account I'm currently signed in to").
  It is false by default, never inferred from a click, never persisted as account data, and is
  re-validated live against the CURRENT room and the CURRENT compatible set every time it matters —
  so it is silently invalidated by an account switch, a change in what would actually be appended,
  or a reload, with no separate event wiring needed.
- The confirmation card now reads "**Old personal day setting found on this device**" (not
  "Previous personal day setting found") and states plainly that the device's cache "did not record
  which account owned it" and that ChronaSense "cannot verify that it belongs to the account you are
  currently signed in to." The action stays disabled until attested.
- `recover()` refuses outright, zero writes, unless a current, current-room-scoped attestation is
  present — re-checked inside the function itself, never trusted from whatever the UI last
  rendered. The append-only algorithm (existing `pushRevision`, read-back, no delete/rewrite) is
  unchanged.
- Diagnostics (`?pdbdiag=1`) reports `legacy history present`, `legacy history validates`, `remote
  compatibility`, and a constant `attestation required: yes` reminder — never "ownership verified"
  or "safe owner match", which software cannot know.

No regression to the wire-format fix (the narrow, anchor-shape-proving decoder; wire sentinel;
anchor-only incomplete semantics; account-scoping guards; module-generation consistency) or to any
existing account-scope regression coverage.

Tests: `personal-day-boundary-recovery.test.js` (21 cases: cross-account compatibility without
writes, attestation gating, room-switch and remote-change invalidation, reload resets, partial-push
"uncertain", append-only, legacy-cache quarantine) and `tests/personal-day-legacy-recovery.spec.js`
(the real confirmation UI: disabled until attested, unchecking withdraws it, a reload requires
re-attesting, no ownership language anywhere). Shared release token bumped;
`personal-day-boundary-recovery.js` added back to the import map; www/ re-mirrored.

## Personal Day Boundary Wire Fix — integrated 2026-09-22

**Integrated to `main` @ `7a3ac02` by fast-forward** (from `origin/main` @ `dc05287`, unmoved since
review), pushed. Deployment is automatic on push to `main` (GitHub Pages); see the deploy record for
this push's run.

- **PROVEN:** Firebase RTDB null pruning broke the old anchor wire representation — every account's
  first Personal Day anchor push was silently corrupted the moment it round-tripped through real
  Firebase.
- **FIXED:** semantic null anchors now round-trip safely through the wire representation
  (`personal-day-boundary-sync.js`'s wire-safe sentinel encode/decode).
- **BACKWARDS COMPATIBLE:** old, already-corrupted (pre-fix, field-entirely-absent) anchors remain
  readable, through the narrow, anchor-shape-proving predicate — never a generic "any revision
  missing this field is probably the anchor" guess.
- **NOT FIXED:** the owner's historical missing custom boundary revision. This fix corrects the wire
  format and semantics going forward; it does not recover anything.
- **NOT TRUSTED:** the old, unowned local cache. It remains exactly as it was — unowned, quarantined,
  never read, never adopted, never pushed by anything in this integration.
- **NOT INCLUDED:** Legacy Recovery V1 (the confirmation card, `analyzeRecovery`, `recover()`,
  recoverable diagnostics). It remains a separate, still-under-review candidate on
  `fix/personal-day-legacy-recovery-v1` (preserved, untouched, unmerged).

Still open: phone/mobile web authentication state; the operational-plan cross-account leakage noted
in a prior review. Do not read this integration as the owner's Personal Day being already recovered.

Verification before push: `npm test` 1301/1300/0 (1 known pre-existing skip), full Playwright
701/701 clean, lint 0 errors/38 warnings (baseline), `check:www-parity` OK (70 files), `git diff
--check` clean — all reproduced in a clean, isolated integration worktree on the fast-forwarded tree,
not just on the feature branch in isolation.

## Personal Day Boundary Wire Format V1 — 2026-09-22

**Built on `fix/personal-day-boundary-wire-format-v1`, branched from `main` @ `dc05287`** (not merged,
not deployed). Extracted from the independently-reviewed `fix/personal-day-legacy-recovery-v1`
(preserved unchanged @ `b351220`) — this branch ships ONLY the wire-format correction; Legacy
Recovery V1 (the confirmation card, `analyzeRecovery`, legacy-cache reads) is a separate,
still-under-review candidate and is not part of this branch.

**PROVEN:** Firebase RTDB deletes any object field whose value is a literal `null`. The Personal Day
anchor revision is the only place this app ever persists `effectiveFromInstant: null`, so every
account's very first anchor push was silently corrupted the moment it round-tripped through real
Firebase, and every later read (including the pushing device's own) then failed
`validateBoundaryRevision` and was rejected — exactly the signature a real device reported (one
revision received, one rejected, no conflict, permanently unapplied).

**FIXED:** `personal-day-boundary-sync.js` now encodes the anchor's `null` as a wire-safe string
sentinel before every write, and decodes both the sentinel and the old, already-corrupted
(field-entirely-absent) shape back to `null` on every read, before any validation. The decoder
requires PROOF the object is anchor-shaped (the reserved anchor id + boundaryTime `'00:00'` + a real
timezone — the exact, only shape this codebase's one anchor factory has ever produced) before
treating a missing/sentinel field as semantic null; a revision merely missing the field for some
other, unrelated reason is left alone and correctly rejected. `personal-day-boundary-repository.js`
never persists an anchor alone as `'custom'` (an anchor-only remote fact is retained, not discarded,
for a later merge to complete against) — closing a gap the decode fix would otherwise open (silently
enabling the boundary at `00:00` nobody chose). `remoteStatus()` reports this as `incomplete`,
distinct from a genuine `unapplied` rejection/conflict.

**NOT FIXED:** any specific owner's historical custom boundary revision that is still missing from
their account's scoped/cloud history — this branch corrects the wire format and the semantics going
forward; it does not recover anything.

**NOT TRUSTED:** the old, pre-account-scoping unowned local cache remains exactly as before —
unowned, quarantined, never read for this fix's purposes, never adopted, never pushed.

**NOT INCLUDED:** Legacy Recovery V1 (the confirmation card, `analyzeRecovery`, `recover()`,
recoverable diagnostics). A source-level test in this branch asserts no recovery module, symbol, or
copy exists anywhere in the runtime.

Also unchanged / still open: phone authentication remains a separate concern from this fix; the
operational-plan cross-account leakage noted in a prior review remains open.

Tests: `personal-day-boundary-wire-encoding.test.js` (the reproduction against a fake that actually
simulates Firebase's null-pruning, plus the 6 decoder-hardening cases required by review: old pruned
anchor accepted, new sentinel accepted, an ordinary finite revision left alone, a malformed non-anchor
missing the field rejected, malformed anchor fields rejected, unknown extra fields preserved).
Existing sync/live/account-scope/cross-device test helpers updated to decode wire data, matching real
callers. The shared Personal Day / plan module release token was bumped (no new module added to the
group); www/ re-mirrored.

## Personal Day Web Sync Runtime Hardening — integrated 2026-09-22

**Integrated on `main` — implementation @ `e5ec3a7`** (pure fast-forward from `75b0f65`; feature branch
`fix/personal-day-web-sync-runtime-v1` preserved). Independent strict review passed 2026-09-21; reached
the web/PWA client through the automatic GitHub Pages deploy from `main`. CI green at `e5ec3a7`.

**Proven** by this integration:
- The mixed-generation Personal Day module graph (reproduced independently, see below) is real.
- Fresh/reloaded clients now run one coherent release generation of the whole group.
- `live.js`'s duplicate evaluation is removed for the pinned graph (one instance, one singleton).
- A Firebase listener failure now has an explicit `error` state instead of hanging at "Checking…".
- An unappliable remote history no longer renders as "Off".
- `?pdbdiag=1` diagnostics is deployed and read-only (verified against the live Pages URL with all
  outbound Firebase traffic blocked: the panel renders, nothing is written to `localStorage` /
  `sessionStorage`, and no production Firebase endpoint was contacted).

**Still unproven:** which of these conditions (or a stale resident PWA, or a different account/project)
caused the owner's actual phone symptom — no real phone has been verified yet. This is the next
evidence gate; see the owner diagnostic step below.

Also still true:
- A resident, already-open PWA is not fixed by this deploy until it is fully closed and reopened; the
  diagnostics view shows `release match: NO (stale)` in that case.
- Unsupported (no import-map) browsers do not receive the generation-consistency protection — the repo
  states no formal browser-support policy, so this is a real, undocumented-elsewhere gap, not a claim.
- Operational-plan cross-account leakage remains separate, open, high-priority debt — untouched by this
  integration (only its module versioning changed, not its account-scoping behavior).

Do not claim "mobile sync fixed." That claim waits on the owner's two diagnostic screenshots (below).

---

Reported: after the cross-device sync fix was deployed, the mobile **web/PWA** (not the Capacitor app)
still showed Personal Day Off while the desktop was on. Against the deployed Pages build (files
byte-identical to `main`) with a stubbed Firebase, clean loads on desktop and every mobile emulation
converged, with late auth and a slow first snapshot too — so viewport / UA / bootstrap order was ruled
out. Two real deployed-runtime defects were reproduced instead:

- **Mixed module generations.** Entry scripts carried `?v=`, but the modules they import
  (`personal-day-boundary-sync/repository`, and `live` via `ui`/`plan-authority`/`plan-tomorrow-ui`/
  `tomorrow-view-ui`) were bare URLs that browsers cache independently of `index.html`. Reproduced:
  previous-generation code (a resident/stale PWA) = permanent Off; new `storage.js` + old `live.js` =
  permanent Off; old `storage.js` + new modules = room identity never known; **old `repository.js` + new
  `sync.js` = a link error that stops PlanAuthority loading at all**. `index.html` now carries a single
  release token and an import map that pins the whole 10-module Personal Day / plan group to it, so one
  page load runs one generation of the group (and one instance of each module — this also ends the
  `live.js` double evaluation). Change the token in the map, the `pdb-release` meta and the
  storage/live/ui/operational-plan-ui tags together; a test enforces it.
- **Unknown rendered as Off.** A snapshot holding revisions the device could not apply (e.g. a history
  with no anchor) on an empty-cache device showed "Off" with no message, and a cancelled/denied room
  listener would sit at "Checking…" forever (no Firebase error callback). Now: the listener has an error
  callback (`syncState() === 'error'`), the bridge reports `remoteStatus().unapplied`, the Settings panel
  says "Could not load…" / "…could not be applied on this device…", and Save is blocked in both states
  (a first save would mint a competing anchor). Genuinely empty accounts are still Off.
- **Diagnostics for a real device.** Opening the app with `?pdbdiag=1` shows a read-only view (lazy
  module, web only): auth/room/listener/snapshot/sync state, cache counts, effective boundary, PlanAuthority,
  UI state, the running vs deployed release, and which module URLs actually loaded (versioned? from cache?).
  Identity appears only as short SHA-256 fingerprints; no uid, token, email or revision content.

Unchanged: cloud schema/authority, revision semantics, account scoping and its guards, the quarantine of
the unowned legacy cache. **Not established:** which of these (or a stale resident PWA, or a different
account/project) the owner's phone actually hit — that needs the diagnostics screenshot. A stale resident
PWA that is never reloaded still runs its old code; the diagnostics view shows "release match: NO (stale)".
Operational-plan cross-account isolation remains open high-priority debt.

## Personal Day Cross-Device Sync V1 — 2026-09-20

**Integrated on `main` — implementation through `f128a16`** (pure fast-forward from `b9e2de8`; feature branch preserved). Reached the web/PWA client only through the automatic GitHub Pages deploy from `main`; **the installed Android (Capacitor) app has not been rebuilt** and is not claimed fixed.

Reported: the same account showed Personal Day configured on the PC and off/default on mobile.
The synced store (`rooms/<uid>/dayBoundaryRevisions`) and its merge semantics were already correct
and are unchanged; the defects were in how a device joins and reflects it.

- **Startup race fixed.** `storage.js` attaches the boundary sync from `onAuthStateChanged` only
  `if (globalThis.PersonalDayBoundaryLive)`, and that singleton comes from deferred ES modules. A
  device where auth resolved first never subscribed and stayed on the default for the whole
  session. `personal-day-boundary-live.js` now attaches and drains itself if the room is already
  joined when it loads (the same fix `commitments-sync.js` already had); both orderings are
  idempotent.
- **Arrival now recomputes everything.** An inbound revision used to repaint Settings only. It now
  runs `refreshAuthoritativePlanSurfaces()` (Today plan, Tomorrow, My Day timeline, commitments),
  exactly like an inbound remote plan.
- **Unknown is no longer "Off".** The sync bridge reports `local-only | pending | synced`. Until the
  account's first snapshot arrives, an empty local cache shows "Checking your synced personal day
  setting…" and Save is blocked (a first save on an unheard device would mint a legacy anchor that
  competes with the account's real one). A device holding a cached revision is unaffected and works
  offline.
- No new revision semantics: legacy/default vs custom 00:00, prospective activation, revision-owned
  timezone and historical ownership are untouched, and a stale device still cannot overwrite a
  newer revision.
- Tests: `personal-day-boundary-cross-device.test.js` (two-device convergence, scenarios A–J) and
  `tests/personal-day-cross-device.spec.js` (real-app startup race, neutral state, PC → fresh mobile).
  `future-day-planning`, `personal-day-boundary-live` and `plan-authority` test factories now model
  "a device in a room has heard the account before its owner acts".

### Account-scope correction (review: FIX FIRST)

An independent review found that account A's local boundary cache survived sign-out and was
uploaded into account B's room — into an empty room, and into a room that already held B's own
18:00 history (where A's later-effective 20:00 silently changed B's effective Personal Day). Fixed
in the same milestone. **The installed Android phone is not claimed fixed** until its `www` bundle is
rebuilt/`cap sync`ed and checked on the device.

- **The boundary cache is account-scoped.** It is stored per joined room —
  `ta3-day-boundary-revisions-v1:<room>` (`uid_<uid>`) — so a cache can only be read, merged into or
  pushed as *its own* account's. Signing out or switching account makes the previous slot inactive
  (it is kept for that account's next, possibly offline, launch); an account with no trusted cache
  is **pending** until its own snapshot arrives, and the previous account's boundary never shows.
- **Cross-account local revisions cannot be uploaded.** `pushRevision`/`pushAllLocal` refuse
  (`owner-mismatch`, zero writes) unless the active cache owner equals the room being pushed to, and
  a transaction re-run after a room switch aborts. Remote snapshots merge only into the joined
  room's own cache; a late callback from a room the device left is dropped.
- **Direct account switch.** `attach()` used to be a no-op while any listener existed, so a switch
  A → B with no sign-out never subscribed B. It now re-binds to the joined room and drops the old
  listener and hydration state. Sign-out/bind recompute PlanAuthority, Settings and the plan
  surfaces so nothing stays painted from the previous account.
- **Legacy unowned cache is not trusted.** Existing installs hold `ta3-day-boundary-revisions-v1`
  with no owner, and the app persists nothing (a `uid_<uid>` room is never stored) that could prove
  whose it is. It is therefore never adopted, read, merged or pushed; it is left in place untouched.
  An account's scoped cache is populated from that account's authoritative snapshot. Consequence:
  the first launch after upgrading needs one online sync before an account's boundary is available
  offline (until then it shows "Checking…", not "Off").
- **First paint.** `index.html`'s pre-module probe no longer reads the unowned key: with a room
  joined only its slot answers; with the room not yet known, any locally held slot keeps first paint
  neutral instead of guessing. This ends when the room joins or the module graph loads.
- **Unchanged:** the cloud revision schema and authority (`rooms/<uid>/dayBoundaryRevisions`, no
  owner field added), revision semantics, and same-account offline support (an account's own slot
  still provides its boundary offline).
- Tests: `personal-day-boundary-account-scope.test.js` (A→empty B, A→B with own history, A→B→A,
  no-reload/direct switch, late old-room callback, wrong-room push, legacy cache, offline, custom
  00:00, pending vs empty) and account-switch specs in `tests/personal-day-cross-device.spec.js`.
  Existing factories/fixtures now carry an account identity and seed the scoped slot.
- **HIGH-PRIORITY DEFERRED DEBT — operational plans are NOT account-isolated.** The reviewer reproduced
  the same cross-account leak in the operational-plan store. Only the Personal Day boundary cache is
  account-scoped; this milestone does not make the app's local stores cross-account safe.
- Other deferred debt (deliberately untouched): other per-device stores (entries, legacy plans,
  commitments) are also unscoped; `CoarseLifeEvidenceSync` has the same one-shot
  attach race; `personal-day-boundary-live.js` is imported with and without `?v=` (evaluates twice,
  idempotent); a Firebase listener error has no UI; a cache-bust mixed-module window (new modules
  against a stale cached module) can exist briefly after a deploy; Node/GitHub Action deprecation notices.

## My Day UX Simplification V1 — 2026-09-19

**Integrated on `main` — implementation through `af78fc5`** (not deployed).

My Day is now one calm daily command center: `UP NEXT`, universal `+ Add`, one authoritative
plan-plus-evidence timeline, then compact recovery/accountability information.

### FIX FIRST corrections

- Final form date/time correction: a truncated current My Day with no local-noon inverse no longer
  crashes Add/Edit. An untouched form preserves its authoritative target; entering a clock time
  selects the unique matching instant inside that target, with start included, end excluded, and
  DST ambiguity refused. Changing the civil date explicitly retains the existing exact-time or
  date-only noon rescheduling semantics. Today and Tomorrow select authoritative targets, and the
  date field is only a scheduling command after the owner changes it.

- Every refused task Add/Edit synchronizes the visible anchored date hint with target-preserving
  form state. A retry cannot silently retain an earlier explicit-date scheduling command.

- For ordinary non-truncated days, displayed Today/Tomorrow/default/edit dates remain Plan
  Authority-derived hints and round-trip through the local-noon or exact date/time ownership
  contract. Coverage spans 00:00, 04:00, 12:00, 17:00, and 18:00 boundaries.
- Universal Add and ordinary row Edit reject targets whose authoritative interval has ended.
  They do not clamp or rewrite history; provenance-preserving Unfinished recovery remains the
  sanctioned path from an ended day.
- Cross-day direct edits preserve the immutable item id and add a relocation revision to the live
  destination and source tombstone. Relocation authority wins over ordinary stale edits in both
  legacy and operational merges; equal-sequence conflicting destinations resolve by stable
  writer/from/to facts, while a later explicit move increments the sequence. Plan Authority
  therefore exposes at most one canonical active location across both stores without deleting
  historical records or adding another plan store.
- Clearing time removes `durationMinutes` and `endClock`, keeps the same id, and returns one item
  to Anytime in either store. Inspect routines now opens the existing routines dialog, expands
  its details, and focuses the summary. So Far now visibly says `Calendar today`; its factual
  calendar-day evidence semantics are unchanged.

Integrated verification: Plan Authority **72/72**; required focused Playwright **85/85**, including
full planning-continuity **46/46**; `npm test` PASS; full Playwright **680/680**; lint 0 errors /
38 existing warnings; 70-file runtime parity and diff checks clean. Earlier correction-run details
remain in `TEST_REPORT.md`.

- Top Priorities and Other Tasks are projected into the timeline without copying or migrating
  canonical plan data. Untimed items live in a bounded `ANYTIME` lane; timed items appear at their
  exact time. Planned tasks, commitments, template/routine hints, and actual activity have typed,
  non-color-only treatments and stable same-time ordering.
- Timeline checkboxes update plan completion only; they never create evidence. The row editor can
  change text, priority/task kind, date, and time while retaining the same id. The existing Top 3
  cap is enforced. Clearing a time returns the same item to Anytime.
- The universal Add flow creates tasks for Today, Tomorrow, or a directly picked date and can add
  commitments through the existing commitment path. Calendar-date ownership is resolved through
  `PlanAuthority`: date-only tasks use existing local-noon semantics and timed tasks use their
  entered instant. Full future-day browsing remains available as a secondary menu action.
- The timeline header is the sole visible My Day identity, with authoritative interval,
  previous/next controls, and direct calendar jump. The standalone summary, Today/Next switcher,
  large Upcoming card, separate Top Priorities/Other Tasks blocks, permanent Day Actions,
  standalone routines block, Entry Actions heading, and Accountability heading were removed from
  the normal page hierarchy.
- Unfinished recovery is collapsed to a counted line until opened. So Far remains unchanged
  calendar-day evidence near the bottom. Planning Streak and partner status share one compact
  card; partner detail and actionable Nudge remain reachable.
- Routine identity and calendar-day completion semantics, actual/history evidence semantics,
  Personal Day boundaries, planning readiness/streak rules, Firebase sync, commitment truth, and
  partner payloads are unchanged. Routine completion/configuration stays reachable in a secondary
  dialog.

Verification results are recorded in `TEST_REPORT.md`; the candidate is not merged and nothing
was deployed.

## Planning Continuity V1 + My Day — 2026-09-19

**Integrated — `e838321`** (pure fast-forward from `795ce08`; 13 reviewed commits, no merge
commit, no squash, no rebase; feature branch `feat/future-planning-capacity-v1` preserved at the
same SHA). Strict independent review returned FIX FIRST, four blockers were corrected, and a
targeted re-review PASSED.

Planning stops being capped at three items, appointments become real scheduled facts, and the
day you plan in is the day you actually live.

- **"3" limits priorities, not planning.** A day holds at most three Top Priorities plus any
  number of Other planned tasks. The distinction is one optional item field, `kind`, where
  absent means priority — so every item already stored keeps its exact bytes, id and behaviour,
  with no migration. Priority order is never inferred from list position. Items can be moved
  between the two with "Make task" / "Make priority", keeping their id, time, done state and
  tracked-time links; promoting into a full Top 3 is refused rather than silently swapping.
- **Readiness cannot be inflated.** Preparation records the Top Priorities only, so secondary
  tasks and commitments cannot make a day count as prepared, extend the Planning Streak, raise
  the focus deep-work goal, or reach Partner View. Identical results for all existing data.
- **Scheduled commitments.** A commitment ("Dentist — Sep 30, 9:30 AM") owns its real instant
  plus the date, optional time and explicit timezone it was written in. The personal day
  containing it is worked out when read, so changing the boundary can move which day shows it
  but never moves the appointment, and it can never appear in two days. Leaving the time blank
  makes it date-only, shown as a date with no invented time. A clock time that does not exist
  is refused; one that happens twice asks which was meant and records the answer. Optional
  duration and note can be set and cleared. Commitments sync per record under the existing
  owner-only room path, with no Firebase rules change and no date horizon, and an offline write
  is pushed on reconnect.
- **Plan any future day.** Future personal days are addressable and preparable through the one
  existing preparation workflow, with days listed by the real hours they cover. A calendar date
  that overlaps two personal days offers both; no calendar-date plan identity is created. Three
  durability gaps that only mattered once days weeks ahead can be prepared are closed: those
  days now get remote listener coverage, offline writes to them are re-pushed on reconnect, and
  a boundary change that would strand one names it first.
- **Unfinished from previous days.** Unfinished tasks from yesterday, three days ago or weeks
  ago stay discoverable across both plan stores and can be moved to today, rescheduled to a
  future day, or dismissed. Moving keeps the original on its own day as history, creates exactly
  one copy even across devices, and lands as an Other planned task when the Top 3 is already
  full. There is deliberately no "mark done" here, because that would record an old day as done
  when it was not, and nothing is ever carried forward automatically.
- **My Day, 6 PM to 6 PM.** With an 18:00 Asia/Manila boundary, My Day is
  `[Fri 6:00 PM, Sat 6:00 PM)` and Today's timeline now shows exactly that: the previous
  evening's schedule and entries, the overnight and morning hours, and nothing from the next
  My Day. The exact end belongs to the next day. Timestamps stay ordinary Philippine time —
  only the grouping changes, and no second timezone system exists. The timeline rolls at the
  boundary, including mid-session, and not at midnight. Planning Streak and readiness were
  audited and already followed My Day; they were not rewritten. Accounts with no boundary keep
  plain calendar days, and browsing a past date stays factual calendar history.

Verification against the integrated ref (`e838321`, project-local tooling): `npm test` exits 0
across 53 suites; focused Playwright (`my-day-timeline`, `planning-continuity`,
`planning-continuity-fixes`, `commitments-sync-wiring`, `personal-day-boundary`) 59/59; full
Playwright **653/653 clean**; lint 0 errors with the same 38 pre-existing warnings; `www/`
parity clean; `git diff --check` clean.

Deliberately **not** included, and still not built: reminders or notifications, a recurrence
engine, external calendar sync, sharing commitments with a partner, a Personal Day Boundary
"turn off", commitments inside the evidence timeline, and a UI for undoing a dismissal or
re-targeting an already-moved task (both exist only in the model). The Routines checklist on
Today is still calendar-day, because routine completions are keyed to a calendar date; moving it
to My Day is an open owner decision. "So far", deep-block counts, closeout and reviews remain
calendar-day evidence by design. Full detail and known limits: `APP_CONTEXT.md`'s "Planning
Continuity V1" section and `STATUS.md`'s 2026-09-19 entries.

## Personal Day UX V1.1 + Partner View Provenance Fix — 2026-09-18

**Integrated — `0bf7a76`** (fast-forward from `edf4122`; feature branch
`feat/personal-day-ux-cleanup-v1.1` preserved at the same SHA). Independent targeted review
found one FIX FIRST defect, corrected, re-reviewed PASS.

- **Custom-boundary terminology reads correctly the instant a boundary is enabled**, before it
  has taken effect: "Plan next personal day" / "Prepare next personal day" / "Starts today at
  18:00" across the Plan Tomorrow modal, hamburger menu, Tomorrow tab, Today quick action,
  closeout card and review-flow action. Legacy accounts are unchanged.
- **Partner View's shared-plan label is now provenance-neutral.** It previously described the
  publisher's shared upcoming plan using the viewer's own local boundary configuration, which
  could mislabel it whenever the two accounts' configurations differed. Partner Card and the
  Partner View screen now always read **"Upcoming plan"** ("No upcoming plan yet" when empty)
  regardless of either party's Personal Day Boundary state. No shared-payload schema change.

Full detail, the four-combination mislabel analysis, and verification: `STATUS.md`'s
2026-09-18 "Personal Day UX V1.1" entry (top).

## Single Plan Authority + Personal Day Boundary V1 — 2026-09-18

**Integrated — `8914751`** (fast-forward from `9f5773e`; feature branch
`feat/single-plan-authority-personal-day-v1` preserved at the same SHA, and the earlier
`feat/personal-day-boundary-live-wiring-v1` preserved at `677931f`). Strict independent review,
one bounded FIX FIRST correction, targeted re-review, PASS.

Makes the adjustable Personal Day Boundary live and gives the app a single plan authority.

- **Personal Day Boundary is usable.** Enable once, then adjust the start time and its timezone
  afterwards; changes are prospective and are stated before saving. Graveyard case: at 08:00 the
  owner prepares the personal day that begins at 18:00 that same calendar date; that exact plan
  becomes current at 18:00; calendar midnight does not rotate it; the next personal day begins at
  the following 18:00. Custom `00:00` stays operational rather than legacy, and V1 deliberately
  offers no Disable / Return-to-legacy control.
- **One authority, one editable workflow.** New `plan-authority.js` is the single layer every
  planning consumer resolves through, in authoritative-day targets rather than bare dates;
  authority comes from `resolvePlanAuthority()` and the governing boundary revision, never from
  which store holds data. The second editable planning surface from Live Wiring V1 was removed —
  Today's priorities strip edits the current authoritative day, Prepare Tomorrow edits the
  upcoming one, and the personal-day section is read-only status plus Prepared Plans.
- **Consumers on authoritative-day semantics.** Planning Streak, tomorrow-ready state, Daily
  Reconciliation, routines/templates, Partner View, Review Plan vs Actual, Review attention
  signals and calendar-date history browsing. Routine ownership: by the instance's own start
  instant, or a 12:00 noon anchor on its own date for untimed routines, resolved in the routine
  subsystem's timezone; routine instance identity stays `[routineId, calendarDate]`. A calendar
  date is a history lookup key: history shows every overlapping authoritative day, read-only and
  labeled, never merged.
- **Legacy accounts unchanged.** Calendar-day behavior, `plans[dateKey]` authority and the
  existing `planningStreak()` function are preserved; nothing in the new machinery is created by
  merely using the app.
- **Prepared Plans.** A boundary change that would push an already-prepared future personal day
  out of Now/Upcoming warns by name first, and the plan remains discoverable under Prepared Plans
  — never deleted, moved, copied or merged.
- **Bounded fixes carried in this milestone.** Start-only operational plan items must have
  genuinely absent range fields and must resolve inside a revision-truncated day; the 60s tick
  refreshes live day listeners and rotates the visible plan at a rollover; and the FIX FIRST
  correction made the enabled-account Planning Streak `best` exact over available history instead
  of capping it at 400 authoritative days.

Non-blocking debt recorded in `STATUS.md`'s 2026-09-18 entry: streak traversal cost on very long
histories, three pre-existing literal NUL bytes in `operational-plan-model.js`, and two
separately-identified wall-clock-sensitive Playwright tests. CI on `main` remains red for the
same three pre-existing `obsidian-life-ledger-writer` failures, unchanged by this work.

## Documentation reconciliation note — 2026-09-16

The five entries below were never logged here even though they are integrated on
`main` (verified via `git log`, `docs/current-state-reconciliation-v1` reconciliation
pass). Kept brief — see the commit messages / `STATUS.md`'s top entry for full detail
rather than expanding this into a narrative changelog entry per commit.

- **Plan Time Range + Faster Scheduling V1** (integrated — `980129a`, review-fix
  `fc68b12`) — 2026-09-13. Adds explicit start/end time ranges to plan items with
  range-validity enforced at write time, not just display.
- **Tomorrow Timeline Preview V1** (integrated — `45fce6a`) — 2026-09-13. Read-only
  projected timeline view for tomorrow, alongside Today/Tomorrow coherence work.
- **Partner View mobile navigation + planning nudge V1** (integrated — `b0b3ab8`;
  planning-reminder "Leg B" explicitly held back, not shipped — `da4e332`) —
  2026-09-13/14. Mobile nav for Partner View shipped; the planning-reminder nudge
  was deliberately not built because calendar-tomorrow truth was judged
  insufficient to support it. Do not rebuild the reminder without a fresh request.
- **Personal Day Boundary Foundation V1** (integrated — `76f04ff`, adversarial
  review-fix `e045d50`) — 2026-09-15. Establishes an operational-day boundary
  (configurable day-start clock, e.g. 18:00) distinct from the legacy calendar
  date, as its own identity/store, ahead of Persistence V1 below.
- **Personal Day Boundary Persistence + Operational Plan Authority V1** (integrated
  — `6e624b5`, plus two follow-up hardening commits `a1982ad` atomic whole-history
  boundary-revision transactions and `444f3eb`/`14a2031` retry/reattach regression
  coverage) — 2026-09-16. Makes the operational day boundary durable and gives the
  operational plan store authority over the legacy calendar-keyed plan store for
  non-legacy days. Persistence/authority only — no Today/Tomorrow UI adoption yet.
  **Known non-blocking debt:** `personal-day-boundary-sync.js` initializes its
  transaction `outcome` variable outside the Firebase transaction callback; not
  fixed in this reconciliation, deferred to the next intentional change in that
  file.

## Tomorrow View V1 (integrated to main — 73eefb8) — 2026-09-13

Adds a read-only "Tomorrow" view next to Today's own commitments, so the plan
Plan Tomorrow already prepares can be inspected without reopening the editor.

- **Navigation**: a `Today` / `Tomorrow` pair of `aria-pressed` buttons next to
  the existing "Today's commitments" heading. Selection is a device-local UI
  preference (`localStorage['ta3-commitments-view']`), never plan truth —
  switching, reloading, or leaving the tab open across a date rollover writes
  nothing to `plans[dateKey]`.
- **Single source of truth**: Tomorrow View owns no storage of its own. It
  reads `plans[tomorrowKey]` through the same `getPlanTomorrowAppContext()`
  Plan Tomorrow itself uses, derives the target date via the same
  `PlanTomorrowModel.planTomorrowTargetDate()`, orders one-off items via the
  same `planDisplayOrder()` Today's own plan strip uses (now also exposed on
  `globalThis` for this reuse), and projects routines via the existing
  `getPlanTomorrowRoutineSummary()` (`generateInstances`/`occursOn` under the
  hood) — no new date arithmetic, ordering algorithm, or recurrence logic.
- **Prepared vs draft truth**: a new pure `tomorrow-view-model.js`
  (`deriveTomorrowViewState`) distinguishes four states from
  `PlanTomorrowModel.normalizePreparation()`'s result plus live item/routine
  counts: no plan at all, content exists but was never confirmed, confirmed
  prepared, and explicit Open Day (`preparation.intentionalBlank === true`) —
  Open Day is never inferred from a zero item count.
- **Read-only surface**: no inline editing. A single "Plan tomorrow" / "Edit
  tomorrow" action opens the existing Plan Tomorrow modal — no parallel editor.
- Carried-forward items (Daily Reconciliation) appear as ordinary priorities,
  exactly once, with no special visual treatment (none exists elsewhere in the
  app to reuse).
- New files: `tomorrow-view-model.js`, `tomorrow-view-model.test.js`,
  `tomorrow-view-ui.js`, `tomorrow-view.css`, `tests/tomorrow-view.spec.js`.

## Daily Reconciliation V1 — review fixes (integrated to main — 3463126) — 2026-09-13

Independent review of `ee1fd1a` returned **FIX FIRST** with two blockers. Both
fixed on top of that commit (not amended, so the original reviewed candidate
stays inspectable):

1. **Cross-device carry was not deterministic.** `toggleCarry` created the
   tomorrow item through `createItem`, which assigns a random id — two devices
   independently carrying the same today item before syncing produced two
   different ids, and `mergeDatePlans`'s per-id merge has no way to know they
   represent the same relation, so both survived. Fixed by giving the carried
   item a new pure `carriedItemId(sourceDate, sourceItemId)` in
   `plan-tomorrow-model.js` — `carry:<sourceDate>:<sourceItemId>` — instead of
   a random id. This can never collide with an organic `createPlanItem` id
   (those are `'p' + base36 timestamp + random chars`, never containing `:`),
   is stable across devices, and is date-scoped so it doesn't depend on source
   ids being globally unique across dates. Two devices carrying the same
   source item now both write to the *same* tomorrow item id, so the existing
   `mergeDatePlans`/`chooseItem` per-id convergence (highest `updatedAt` wins,
   ties broken canonically) collapses them into one — no second merge engine.
   Re-carrying after an un-carry reuses the same id and simply stamps a fresh
   `updatedAt`, so the existing "highest timestamp wins" rule already makes a
   newer re-carry supersede an older tombstone with no special-casing needed.
   Un-carry still tombstones (`deleted:true` via `stampItem`), exactly like
   the pre-existing Remove control. `carriedItemFor`/`toggleCarry` now look up
   by this deterministic id instead of scanning `draft.items` for a matching
   `carriedFromId`.
2. **A classification failure was indistinguishable from "nothing to
   reconcile."** `buildReconciliation`'s catch block returned `rows: []`,
   which the renderer treats identically to a legitimate empty day — silently
   claiming "0 unfinished" when the truth was actually unknown. Fixed by
   giving the result an explicit `failed` flag (`{ todayKey, rows, failed:
   false }` normally, `{ todayKey, rows: [], failed: true }` on a caught
   error). `reconciliationHtml()` now renders a neutral abstention ("Today's
   priorities couldn't be reconciled right now. You can still plan tomorrow.")
   with no reason boxes, no carry controls, and no counts when `failed` is
   true, and still renders nothing at all for a genuine empty day — the two
   states are now observably different. The failure is presentation-only:
   nothing is persisted, Plan Tomorrow still opens and still confirms
   normally, and no `plan.preparation` is created merely by the failure.
- Tests: `plan-tomorrow.test.js` gains a `carriedItemId` unit test plus four
  merge-algebra tests (two-device convergence, tombstone-superseded-by-newer-
  re-carry, distinct-source-no-collision, manual-same-title-independence), all
  exercising the real `mergeDatePlans`. `tests/daily-reconciliation.spec.js`
  gains: a full carry/un-carry/re-carry/confirm/reopen lifecycle test; a real
  two-browser-page convergence test (each page runs the actual production
  carry/confirm UI code independently, then their real resulting plan objects
  are merged both orientations and asserted equal); a classification-failure
  abstention test (forced via the existing `getPlanTomorrowAppContext`
  override seam — no production code changed for testability) proving the
  failure copy renders, no controls/counts appear, and Plan Tomorrow remains
  fully confirmable; and a genuine-empty-day contrast test. Full suite:
  `npm test` runs clean through every suite before and after the pre-existing
  `firebase-rules.test.js` gap (unchanged, unrelated); `npx playwright test`
  525/525 passing (521 prior + 4 new).
- Scope: no other change. The four optional findings from the original review
  (Review's numeric summary vs. Daily Reconciliation's unfinished mapping,
  whole-object LWW losing concurrent unrelated field edits, no model-level
  240-char cap on the reason field, missing hostile-rendering/mobile/day-
  boundary coverage) remain open, non-blocking technical debt — untouched.

## Daily Reconciliation V1 (integrated to main — ee1fd1a) — 2026-09-13

Closes the Plan → Do → observe → reconcile → prepare loop: opening Plan Tomorrow
now shows a compact reconciliation section for today's one-off priorities before
tomorrow's own planning controls, reusing existing authorities end to end rather
than inventing new completion/identity rules.

- **Completion is derived, never guessed.** Each of today's active one-off items
  is classified with the existing, already-tested `classifyOneOffActual` — the
  same function the Review "Plan vs Actual" widget has used since Phase 6I/J —
  fed the same `trackedMinutes`/`preparedAt` inputs (now exposed on
  `getPlanTomorrowAppContext` as `trackedMinutes`/`todayKey`/`saveItems`). No new
  inference from title text, ordering, or disappearance. A new pure
  `reconciliationBucket(status)` in `plan-tomorrow-model.js` maps that existing
  status vocabulary to what the section shows: `'removed'` (deleted after prep)
  is excluded entirely — nothing to reconcile once an item is gone — `'done'`/
  `'done-early'` are `'completed'`, and `'not-done'`/`'worked-on'` are
  `'unfinished'` (tracked time alone is not completion). **Scope decision:**
  routines are intentionally out of V1 — they already recur/skip on their own
  cadence via `daily-routines-model.js`, and "carry forward" has no analog for a
  recurring instance; only one-off priorities are reconciled.
- **Completed priorities render as read-only context** — task text only, no
  reason box, no carry control, no interaction to skip.
- **Unfinished priorities get an optional free-text reason** (`item
  .reconciliationReason`, ≤240 chars). No bounded taxonomy existed anywhere in
  the codebase for a missed/slipped reason, so free text was used rather than
  inventing categories the product has no other use for. The reason is written
  straight through the existing `savePlanItems`/`stampItem` path — the same one
  Today's own UI already uses for done/delete — and **never** through
  `confirmPreparedDatePlan`. That keeps it fully outside `plan.preparation`:
  recording or editing a reason cannot make tomorrow look "prepared" and cannot
  move the Planning Streak, satisfying the requirement that opening/editing
  reconciliation never substitutes for actually confirming tomorrow's plan.
- **Carry forward is explicit, not automatic.** Clicking "Carry to tomorrow"
  pushes a brand-new item into the draft via the same canonical
  `createItem`/`stampItem` path manual add and Quick Time already use, tagged
  with a new minimal provenance field, `carriedFromId` (→ today's item id).
  This field is the smallest addition that's demonstrably required for
  correctness: without it, reopening Plan Tomorrow after a carried item was
  already confirmed into tomorrow's plan would have no way to detect "already
  carried" and clicking Carry again would silently create a duplicate. No
  dedup by title anywhere — two priorities named identically stay fully
  independent, both before and after carrying. Clicking Carry again on an
  already-carried item un-carries it using the exact same tombstone
  (`deleted:true` via `stampItem`) pattern the existing Remove control uses,
  never a splice. Today's item itself — `done`, `doneAt`, `deleted` — is never
  touched by carrying; today's history cannot be rewritten to simplify
  tomorrow.
- **Non-blocking by design.** No reason, no carry, and an untouched
  reconciliation section are all valid — `confirmDraft()`'s existing gate
  (one priority, a kept routine, or Open Day) is completely unmodified.
  Reconciliation is supplementary context, not a precondition.
- `plan-tomorrow-ui.js`: `buildReconciliation` (defensively wrapped — a
  classification failure degrades to an empty section rather than blocking
  Plan Tomorrow from opening at all), `reconciliationHtml`, `carriedItemFor`,
  `toggleCarry`, `saveReconciliationReason`. New reconciliation rows use their
  own classes (`.pt-reconcile-row`/`.pt-reconcile-task`), not `.pt-oneoff` —
  they are not part of tomorrow's actual one-off list and must not be counted
  as such by anything (including existing tests) that already treats
  `.pt-oneoff` as that count.
- `plan-tomorrow.css`: new `.pt-reconcile-*` rules layered onto the same
  tokens/row shape `.pt-routine`/`.pt-oneoff` already use, `.selected` reused
  for the carried state — no new visual language.
- Tests: `plan-tomorrow.test.js` gains coverage for `reconciliationBucket`;
  new `tests/daily-reconciliation.spec.js` (8 cases) covers completed-vs-
  unfinished rendering, exclusion of removed items and of an all-resolved day,
  worked-on-without-done classification, reason persistence isolated from
  `preparation`, carry-forward identity/provenance, duplicate-carry protection,
  identical-title independence, and non-blocking confirmation. Full suite:
  `npm test` runs clean through every suite before and after the pre-existing
  `firebase-rules.test.js` gap (missing `targaryen` dependency, unmodified
  file, unrelated to this branch — verified individually, 0 failures) plus
  `npx playwright test` 521/521 passing (513 pre-existing + 8 new).

## Plan Tomorrow Quick Time V1 (integrated to main — 3345c64) — 2026-09-12

Plan Tomorrow already had structured planned-time support end to end — one-off
items carry a canonical `when` field (24h `HH:MM`, validated by a bounded regex),
Today's ordering (`dueTimedPlanItem`/`getNextPlanItem`/`planDisplayOrder`) already
ranks by it, and Today's own add-row already used a native `<input type="time">`.
What was missing was any way to set, change, or clear that time for a priority
*already in the list* from inside Plan Tomorrow itself — the only existing control
was Plan Tomorrow's add-form free-text `when` box (kept exactly as-is; a regression
test relies on it accepting non-time text like "after lunch"), and once an item
existed its time was static, unclickable text with no edit/remove path short of
delete-and-recreate.

- `plan-tomorrow-model.js`: two small pure additions — `validPlanItemTime(value)`
  (the same bounded zero-padded `HH:MM` check Today's own `PLAN_TIME_RE` already
  enforces, re-derived here since index.html's copy isn't imported by this module)
  and `formatPlanItemTime(value)` (`"09:00"` → `"9:00 AM"`, display-only — storage
  never changes format). No new field, no new persistence path.
- `plan-tomorrow-ui.js`: each one-off row now renders a small, secondary time
  affordance under the task title — `+ Add time` when untimed, or the formatted
  time plus `Change`/`Remove time` when set. Clicking any of these swaps that row's
  control for a focused native `<input type="time">` (transient `draft.editingWhenId`
  state, never persisted); a `change` event commits the new `when` onto the draft
  item via the existing `stampItem()` path (same mutation shape as remove/rename),
  and a `focusout` with no committed change just closes the picker, leaving the item
  untimed/unchanged — no new write path, no extra Firebase node. A legacy free-text
  `when` (from the old add-form, or synced from another device) still displays
  verbatim; the row still offers `+ Add time` to convert it to a real time going
  forward, but nothing auto-migrates it.
- `plan-tomorrow.css`: new `.pt-oneoff-main`/`.pt-oneoff-time`/`.pt-time-link`/
  `.pt-time-input` rules only — title stays primary, the time row is smaller/muted
  underneath, wraps at phone width, no dense form.
- Confirmation, reopen, rename, reorder, Open Day, Planning Streak, and multi-device
  merge are all unaffected: the time lives on the same item object the existing
  `confirmPreparedDatePlan`/`mergeDatePlans`/`chooseItem` machinery already carries
  by id, so nothing about *how* items persist or merge changed — only how a time
  gets in or out of the `when` field before that existing path runs.
- Tests: `plan-tomorrow.test.js` gains unit coverage for
  `validPlanItemTime`/`formatPlanItemTime`; `tests/plan-tomorrow-ui.spec.js` gains
  14 cases (A–N) covering untimed display, add/change/remove time, reopen preload,
  rename/reorder independence, duplicate-free re-confirmation, Planning Streak
  non-interference, legacy free-text tolerance, click-away cancel, Today receiving
  the time through the existing field, and phone-width layout. Full suite: `npm test`
  673 passing (pre-existing `firebase-rules.test.js` failure is an environment gap —
  missing `targaryen` dependency, unmodified file, unrelated to this branch) plus
  `npx playwright test` 513/513 passing.

## Today Persistent Sections V1 (integrated to main — 931c40c) — 2026-09-12

Timeline and Accountability answer "what actually happened today" and "how is my
accountability partner doing" — two of Today's three core questions — but both
previously lived behind a reveal click: `#timeline-details`/`#accountability-details`
were plain `<details class="today-destination">` with no `open` attribute, and a CSS
rule (`.today-destination:not([open]){display:none}`) hid the whole element, header
included, until something explicitly set `.open = true` (the "Timeline" nav button,
or a now-removed "Accountability" `···`-menu item). A linked partner's Accountability
card was invisible by default every session. This milestone makes both sections
visible by default while keeping them independently collapsible and remembering each
user's choice — presentation only, no change to what is tracked, rendered, or synced.

- `style.css`: `#timeline-details,#accountability-details{display:block}` exempts
  just these two sections from the blanket closed-`<details>` hide (Log time,
  `#log-time-details`, is untouched — still reveal-on-click). A `.tds-summary` span
  shows a compact factual label only while collapsed; a `.tds-chevron` flips ▾/▸.
- `index.html`: both `<details>` default `open`; `initTodayPersistentSection()`
  reads/writes independent localStorage flags (`ta3-timeline-open`,
  `ta3-accountability-open`, first-run default true) and keeps `aria-expanded` on each
  `<summary>` in sync via the native `toggle` event — no new reveal/hide logic, native
  `<details>` disclosure semantics do the rest, including keyboard activation.
- `renderPartnerCard()` now also hides the entire `#accountability-details` section
  (not just the inner card) when no partner is linked, so there is no permanent empty
  Accountability space — and sets the collapsed-state label (`· <name>` [`· Updated
  Xm ago`]). The old "Accountability" `···`-menu item (whose only job was to reveal
  this same, now-always-visible section) is removed; the "Timeline" nav button and
  `scrollToTimeline()`/`scrollToFirstEnergy()` are unchanged and still force-expand +
  scroll. The collapsed Timeline label reuses the exact, already-computed
  `#timeline-summary` string (`Xh deep · N blocks`) — no new analytics.
- Collapsing is presentation-only: neither section's own content rendering,
  Timeline/evidence computation, Partner View, Nudge, or `/shared` publish/subscribe
  wiring changed. A `<details>` element keeps rendering its children while closed, so
  an Accountability update that lands while collapsed is not stale when re-expanded.
- Tests: new `tests/today-persistent-sections.spec.js` (12 cases — default-open
  Timeline/Accountability, independent collapse, cross-reload persistence per
  section, no-partner hides the section entirely, View day / Nudge unaffected, a
  collapsed-then-expanded Accountability shows the latest live payload rather than a
  stale pre-collapse snapshot, `aria-expanded` + keyboard toggle, mobile tap
  targets/no overflow). `tests/smoke.spec.js` and `tests/today-simplification.spec.js`
  updated where they had asserted the old default-collapsed Timeline behavior (one
  height-parity check now accounts for the one deterministic +40px persistent-header
  row this milestone intentionally adds).
- Verify: focused spec 12/12, `tests/smoke.spec.js` 76/76, `tests/today-simplification.spec.js`
  18/18, `partner-view.spec.js` + `wife-shared-accountability.spec.js` +
  `pair-accountability.spec.js` + `plan.spec.js` 52/52, full `npx playwright test`
  500/500, `npm test` 452/453 (`firebase-rules.test.js` fails on missing `targaryen`
  in this fresh worktree — environment/dependency gap, unrelated to this diff and
  pre-existing), `npm run lint` 0 errors, `check:www-parity` clean, `git diff --check`
  clean. No Firebase rule, browser extension, auto-log, Time/Timeline Truth, Partner
  View projection/security, or Planning Streak code touched.

## Partner View V1 (integrated to main — 5096abe) — 2026-09-12

Corrected product requirement: Wife/Shared Accountability V1's narrow 3-priority/prep-
status allowlist is no longer the maximum allowed partner visibility. Two securely-
linked partners now get reciprocal, read-only visibility into each other's whole
user-facing **Today** — priorities, So Far, actual Timeline (with TIMER/OBSERVED/
template-hint/gap distinctions preserved), and tomorrow's plan — so they can notice
and help correct each other. The existing summary `#partner-card` stays as a quick-
glance entry point; **Partner View** (`#partner-view-screen`, opened via a new "View
day" button) is the new ceiling. **No Firebase rule changed** — the existing `/shared`
owner-write/reciprocal-partner-read rule already covers any new descendant node.

- New pure module `partner-view-model.js` (sibling to, and independent of, the
  unmodified `shared-accountability-model.js`) owns the `/shared/partnerView`
  allowlist: `today.{priorities, soFar:{deepMin,wasteMin}, timeline}` +
  `tomorrow.{priorities}`. Timeline rows are `{kind: actual|observed|template|gap,
  activity?, energy?, evidenceLabel?, tsStart?, tsEnd, autoLog?}` — a gap never
  carries `energy`/`activity` (gap ≠ waste) and a template row never carries
  `evidenceLabel` (hint ≠ actual/observed). Priorities capped at 3, Timeline capped
  at 150 rows (documented bound).
- `partnerView` is published as a sibling key on the exact SAME payload object and
  SAME `.set()` write `publishSharedAccountability()` already performs for the
  summary card — a change to one half can never wipe the other. Write-dedupe now
  covers both halves, so a Timeline-only change (no priority/prep change) correctly
  triggers exactly one bounded republish.
- `index.html`: new `classifyPartnerViewTimelineItems`, `buildPartnerViewPriorityInputs`,
  `buildPartnerViewProjectionForPublish` (additive) classify the SAME canonical Today
  truth (`assembleTodayTimeline`, `computeTodayHealth`, `getPlanItemStatus`,
  `generateTemplateEntries` — all untouched) into the allowlisted shape, always for
  the publisher's actual current day regardless of what date the owner's own UI
  happens to be browsing.
- New `#partner-view-screen` (own module CSS `partner-view.css`): "Viewing `<name>`" /
  "Read only" banner + "Back to my day", then priorities/So-Far/Timeline/Tomorrow from
  the validated projection. No new top-level tab. Read-only is structural — the
  screen's render functions never emit a single mutation `onclick`.
- Unlink and sign-out both now also clear `partnerViewShared` and close
  `#partner-view-screen` immediately.
- Tests: `partner-view-model.test.js` (15 pure-allowlist/hostile-input/cap/dedupe/
  validation cases) + `tests/partner-view.spec.js` (12 real two-page linked-partner
  cases: open/read-only, no-plan, priority-status + So-Far parity, all four Timeline
  kinds, scheduled-auto-log-as-actual, publisher-timezone authority, stale payload,
  zero mutation controls, hostile/malformed node, unlink, a real sign-out transition,
  write-dedupe/timer-tick/exactly-one-write, and the Timeline cap). One pre-existing
  `tests/wife-shared-accountability.spec.js` allowlist assertion updated (not
  loosened) to reflect the corrected requirement — the summary card's own narrow
  allowlist is otherwise unchanged and still passes. `firebase-rules.test.js` and
  `tests/pair-accountability.spec.js` re-run clean, unmodified. `www/` runtime mirror
  re-synced (`npm run mirror:www`).

No Week/Trends/Life/Learning/Career sharing, no chat/comments/notifications, no
scoring or streak comparison, no browser-extension change, no auto-log architecture
change. See `APP_CONTEXT.md` → "Partner View V1" for the full contract.

## Scheduled Auto-Log Reliability V1 (integrated to main — 6de1260) — 2026-09-12

Bounded reliability + coverage-truth fix for recurring `autoLog` templates, prompted by
a confirmed overnight incident: a 22:00→08:00 "Scribe shift" template's occurrence was
created correctly server-side (`tpllog_moyqhkhg_2026-09-11` existed) but didn't render
until a hard refresh — the sweep was demand-driven only and had no dedicated
due-time check. Timezone precedence was confirmed correct on the affected device and is
**not** touched here.

- `index.html`: `autoLogDueTemplates()` now also runs from a new `autoLogHeartbeatTick()`
  wired into the existing 60s Today interval, unconditionally (not gated on
  `running`/`breakActive` like the neighboring date-rollover check) — a due occurrence
  is evaluated within a minute of its end time even if nothing else re-renders the app
  (e.g. left open and idle overnight). When nothing is due this is a cheap
  `settings.templates` scan with no entries mutation, persist, sync, or render; when
  something *is* created, it force-renders Today/Timeline immediately. No second
  polling subsystem — this reuses the interval that already existed.
- Cross-midnight coverage bug fixed: `templateSlotCovered` and `generateTemplateEntries`
  checked coverage via `getEntriesForDateWindow(dateKey)`, which clips to one calendar
  day — for a 22:00→08:00 slot anchored on Day A, only the first 2 of 10 hours
  (22:00-24:00) were ever visible, so post-midnight evidence couldn't be seen from that
  side. Both now use a new `getEntriesOverlappingRange(tsStart, tsEnd)` against the
  template's actual `[tsStart, tsEnd)` interval, and share one `templateCoverageDuration()`
  formula (previously duplicated between the two functions).
- Coverage-truth tightened in `entryCoversTemplateSlot`: previously *any* non-deleted,
  non-missed entry counted toward a scheduled block's ≥50% coverage regardless of
  activity or provenance. Passive OBSERVED evidence (`entry.browserUsage`, e.g.
  browser-extension Facebook/Gmail entries) and generic computer-session time
  (`isPcTimeEntry`) no longer count, ever — template ≠ actual, and passive observation
  or unrelated PC time is not proof the specific scheduled activity happened. A
  non-deleted entry now only counts when it matches the template's canonical activity
  or `templateId` (no fuzzy matching). The deterministic occurrence ID
  (`tpllog_<templateId>_<dateKey>`) remains the primary, provenance-independent
  idempotency guard and is checked against the full entries list first, before any
  coverage math runs.
- Tests: 9 new `tests/smoke.spec.js` cases against the real production functions —
  same-day and cross-midnight due-check creation, manual same-activity coverage
  suppressing a duplicate, OBSERVED and generic PC-Time overlap *not* suppressing,
  deterministic-ID dedupe, a no-op heartbeat tick doing zero renders/writes, and
  idempotent repeated heartbeat ticks. Full existing suite (473 Playwright + 453 `npm
  test`) re-runs clean, including the pre-existing same-day and skip-day auto-log
  tests. `www/` runtime mirror re-synced (`npm run mirror:www`).

No timezone-precedence change, no browser-extension change, no Firebase rules change,
no production data touched. See `APP_CONTEXT.md` → "Scheduled Auto-Log Reliability V1"
for the full contract.

## Wife / Shared Accountability V1 (integrated to main — d8761e4) — 2026-09-11

Smallest useful shared-accountability experience between two securely-linked users,
built on the already-deployed `shared-access-hardening-v1` boundary. **No Firebase
rule changed.** A partner sees only: today's planned priorities and each one's status
(Planned / Worked on / Done), and whether tomorrow was prepared (Prepared / Open day /
Not prepared yet) — never minutes, scores, streaks, review text, Timeline, browser/app
activity, or tomorrow's task titles.

- New `shared-accountability-model.js` — the pure, allowlist-only payload builder and
  status/prep derivation (`buildSharedPayload`, `deriveTodayItemStatus`,
  `deriveTomorrowPrepStatus`, `isSharedTodayFresh`, `validateSharedPayload`). Never
  spreads an internal object; builds the payload field by field.
- `storage.js`: `publishSharedAccountability()` (event-driven, content-deduped —
  `sharedPayloadSignature()` excludes `updatedAt` so a timestamp alone cannot force a
  repeat write) publishes to the hardened `uid_<uid>/shared` node on plan
  add/edit/delete/done-toggle, a newly-synced actual entry, a timezone edit, a
  cross-device plan sync, and the partner link becoming active. `initPartnerSharedListener()`
  reads only the partner's own `/shared` projection, re-validated before render — never
  the partner's entries/plans/settings/Timeline/review/Ledger.
- `index.html`: `renderPartnerCard()` now reads the validated `/shared` payload instead
  of the legacy `/public` node (which is left in place, untouched, for anything else
  that may still use it). Read-only card — no partner-task edit/reorder/start/delete
  control. Stale cross-timezone payloads show "No current update" instead of a prior
  day's priorities. Unlink now clears `card.innerHTML` (previously only hid it via
  `display:none`), so no stale partner content lingers in the DOM after disconnect.
  Nudge, empty-state copy, and no-gamification posture are unchanged.
- Tests: `shared-accountability-model.test.js` (privacy allowlist against a maximal
  hostile input, status/tomorrow/staleness semantics, write-dedupe signature) and
  `tests/wife-shared-accountability.spec.js` (real two-page linked-partner integration:
  allowlist-only write, read-only card rendering, unlink clears the card, stale payload
  never shown as current, 60 no-op publishes produce zero additional writes).
  `firebase-rules.test.js` / `tests/pair-accountability.spec.js` re-run clean, unmodified.

No new tab, chat, shared calendar, or partner Timeline. No gamification. No production
data migration. See `APP_CONTEXT.md` → "Wife / Shared Accountability V1" for the full
contract.

## Timeline Truth Follow-up V1 (integrated to main — c80134d) — 2026-09-11

Bounded fix for three dogfood truth/semantics gaps a production audit found exposed
(not caused) by Time Truth V1. `index.html` only:
- `computeTodayHealth()` (the Today "So Far" stat) now counts only
  `hasConfirmedEnergyClassification()` entries — passive browser/phone observation no
  longer inflates deep/waste minutes, matching the rule `computeCloseoutSummary()`
  already applied.
- Timeline gap rows now read "No confirmed activity" instead of "Untracked" — a gap
  excludes unverified-presence entries from closing, so it can legitimately span a
  period that still shows OBSERVED evidence. Gap math itself is unchanged.
- `assembleTodayTimeline()` only nests a browser observation under a genuine
  `isComputerSessionEntry()` container now, not any time-overlapping non-browser entry
  — an ordinary manual task can no longer be mislabeled "PC time · `<site>`".
- `saveRetroEntry()`'s single-entry edit path now preserves `autoLogged`/`quickLogged`
  provenance on an existing auto-generated PC-Time entry through a normal edit, so it
  doesn't silently lose its `TIMER` identity — including on both resulting entries when
  the edit retimes the block to cross midnight (fix-first, per independent review: the
  post-midnight part was still built with no provenance at all). An ordinary entry
  merely named "PC Time" still never gains that provenance from text alone, on either
  side of a midnight split.

## Time Truth V1 (integrated to main — e86bc2b) — 2026-09-11

Cross-device timezone correctness. Canonical rule: `absolute instant + account timezone
(settings.timezone) → ChronaSense dateKey`; device OS timezone is provenance only. A work
PC on one OS timezone and a phone on another now produce the same day assignment for the
same instant.

Rediscovery found the core architecture (`getDateInTZ`/`toDateKey`, cross-midnight
clipping in `sumEntryMinutes`/`clipEntryToDateForDisplay`, plan-`when` semantics via
`tzParseTime`) was already correctly account-timezone-aware. Fixed the real gaps:
- `storage.js`: `getWeekKey()` no longer uses device-local `Date` getters; added
  `weekKeyOffsetFromToday()`/`currentWeekKey()` so Reflect/Weekly-Review week selection
  resolves via the account timezone, not raw ±7-day device-local arithmetic.
- `browser-extension/background.js`: `signIn()` awaits the account-timezone fetch before
  tracking starts; `init()` re-fetches it on every service-worker wake. Added
  `chrome.idle` (5-min threshold), a `lastHeartbeat` cap, and restart-gap detection —
  idle/lock/an unobserved SW-restart gap now closes the session at the last confirmed-
  active moment instead of bridging it forward as continuous browsing. New `idle`
  manifest permission.
- `index.html`: `startPCTimeLive()` no longer inherits `lastEntry?.energy || 'deep'` —
  fixed `'shallow'`, never a confirmed-work claim. `computeGaps()`/`renderUnloggedHours()`
  no longer treat unverified-presence entries (passive browser/phone observation or
  PC-Time context) as solid gap-closing coverage. Passive/computer-session Timeline rows
  carry a small label — reserved "OBSERVED" for genuine device/site telemetry
  (`isPassiveObservationEntry`) and "TIMER" for the native PC-Time ticker
  (`isComputerSessionEntry`, no idle/lock/activity signal at all), never conflating the
  two (fix-first). A device-vs-account-timezone hint appears near the plan time input
  when they differ. `clearTodayOnly()` now derives "today" via `getDateInTZ` instead of
  the raw stored `e.date` field, matching `clearSelectedDay()` (fix-first — a destructive
  action that could otherwise skip or wrongly delete entries with a stale stored date).
- `evidence-interpretation.js`: new `isUnverifiedPresenceEntry()` (passive observation OR
  computer-session context) for the gap-closing/unlogged-hours consumers above.
- `chronasense-life-ledger-adapter.js`: native PC-Time/Screen-Time context is now tagged
  `captureMethod: 'computer_session'`, distinguishable from a real manual `quick_log`.
- `capability-career-analytics.js`: `currentEvidenceScope()` now excludes
  `browser_usage`/`phone_usage`/`computer_session` Life Ledger captureMethods from
  confirmed capability/career evidence, not just `scheduled_template`.

No custom life-day boundary. No historical data rewritten. Firebase security rules,
Shared Access architecture, and Wife/Shared untouched.

New focused tests: `time-truth-timezone.test.js` (Phoenix/Manila same-instant-same-dateKey,
plan-time, week-key, midnight-clip), `time-truth-pc-time.test.js` (energy-inheritance/
default-deep removal, static source check), `browser-extension/time-truth-idle.test.js`
(idle/heartbeat/restart-gap behavior, mocked `chrome.*`), plus extensions to
`test.js`/`evidence-interpretation.test.js`/`tests/analytics-truth.spec.js` for the
Ledger/Career exclusion and gap-closing changes.

**Fix-first pass (2026-09-11, same day)**, after independent review returned FIX FIRST
with two blocker-level findings, both fixed — no other part of the milestone was
reopened: (1) the OBSERVED/TIMER label distinction above (`renderEntryRow()` in
`index.html`, plus its nested PC-Time-sub-activity `pcRow` path); (2)
`clearTodayOnly()`'s stale-`.date` bug above. 6 new focused Playwright tests added to
`tests/analytics-truth.spec.js` covering both (TIMER vs OBSERVED for container/nested/
plain rows and an unaffected manual entry; `clearTodayOnly` forward and reverse
stale-date cases). Re-ran the full suite after the fix: `npm test` 681 assertions,
Playwright 449 tests (443 + 6 new), `npm run lint` 0 errors, `check:www-parity` OK,
`git diff --check` clean — all pass.

## Shared Access Hardening V1 (integrated to main — 6d491e6) — 2026-09-10

Prerequisite security milestone for a future Wife/Shared Accountability feature. That feature —
letting a linked partner see today's planned priority titles and progress — was correctly
stopped at a privacy gate: the only shared read path (`uid_<uid>/public`) was readable by *any*
authenticated user, `uid_<uid>/partnerUid` was writable by any authenticated user, and
`pairs/<code>` exposed both partner UIDs to any authenticated user. Human-readable task titles
could not have acceptable confidentiality on that model. This milestone fixes the authorization
layer first; the Wife/Shared feature stays blocked and unbuilt until these rules are deployed.

**Outcome:** for any partner-visible state the **owner writes** and the **reciprocally-linked
partner reads** — everyone else is denied, and an attacker cannot self-grant access by writing
their own `partnerUid`.

**`firebase.rules.json` (reviewed candidate — no `firebase deploy` run):**
- New `uid_<uid>/shared` node: owner-write, reciprocal-partner-read, else deny. Reserved for the
  future feature; no client code reads or writes it yet.
- `uid_<uid>/public` read tightened from `auth != null` to owner + reciprocal partner (write
  rule and the deep-hours payload unchanged — the partner card still renders).
- `uid_<uid>/partnerUid` write tightened to owner-only (was `auth != null`).
- `uid_<uid>/nudges` write tightened to the linked partner only (was `auth != null`).
- `pairs/<code>` read restricted to its two participants (was `auth != null` — a UID
  directory); write rules make `partner` a one-shot claim and `creator`/`createdAt` immutable.

**Pairing flow reworked so no client writes another user's relationship field.** The code
creator and joiner coordinate through the shared `pairs/<code>` record and each writes only its
own `uid_<me>/partnerUid`. `connectPartner()` claims the open `partner` slot first (the record
is not readable until you are a participant); `removePair()` clears only its own side.
Reciprocal linking, one-sided disconnect, and multi-device pickup all still work.

**Targeted fixes from the first independent security review** (model PASSED; two bounded
join-path defects to fix):
- **F1 — cryptographic pair codes.** New `securePairCode()` (`storage.js`) generates the code
  from `crypto.getRandomValues` with rejection sampling, never `Math.random()`. Format
  unchanged: 6× `[0-9A-Z]` (~2.18e9 keyspace ≈ 31 bits). No secure RNG → throw, never a
  silent fallback. No new dependency.
- **F2 — explicit creator acceptance.** Claiming `pairs/<code>/partner` is now only a
  *request*. `watchPairCode()` no longer auto-links the creator; it surfaces a pending
  "Accept / Reject" panel (`#partner-pending`) and **writes nothing to
  `uid_<creator>/partnerUid` until the creator clicks Accept** (`acceptPairClaim()`). The
  joiner shows "waiting for approval" and writes its own `partnerUid` only after observing
  `pairs/<code>/accepted` — a non-authoritative handshake flag the joiner cannot forge (rules
  still gate on the two `partnerUid` values). Reject (`rejectPairClaim()`) burns the code and
  links no one; Cancel (`cancelPairRequest()`) releases the joiner's claim. Pending state
  survives reload and never auto-accepts on any path (initial listener, reload, reconnect).
  This closes the "guessed/obtained code → automatic relationship" window from the review.
  **Rule fix (second re-review):** the non-creator `pairs/<code>` write clause pinned
  `creator` unchanged but not `accepted`/`createdAt`, so a claimant could send one combined
  write that both claimed `partner` and set `accepted:true`, suppressing the creator's Accept
  prompt (no `/shared`/`/public` access followed, but it broke the consent contract).
  `firebase.rules.json` now pins `accepted` and `createdAt` unchanged on every non-creator
  transition; only the creator's own-node write clause may still set `accepted`. No client
  code changed. Correction to the prior claim that "the joiner cannot forge `accepted`" — true
  for a single-field write, not for a combined one; this closes that gap.

**Proof:**
- `firebase-rules.test.js` — 13 tests / ~55 assertions via `targaryen` (pure-JS RTDB rules
  interpreter; the Java Emulator Suite is unavailable here — no JDK, no Firebase CLI), incl.
  F2: joiner cannot forge `accepted`, and a claim + `accepted` flag alone grants no read.
- `tests/pair-accountability.spec.js` — two-page (Alice + Bob) client handshake over a shared
  in-memory RTDB: F1 RNG (crypto-backed, `Math.random` poisoned, throws without crypto),
  claim does not auto-link, Reject leaves zero `partnerUid` writes, Accept converges with each
  side writing only its own `partnerUid`, pending state survives a creator reload.
- `npm test` 662/662 · `npx playwright test` 440/440 · `runtime-mirror --check` OK ·
  `npm run lint` 0 errors. Added `targaryen` devDependency + `test:firebase-rules`.

**Not done / deferred:** no production Firebase write, no `firebase deploy`, no Wife/Shared
feature code, no `/shared` payload, no schema migration. **Pair-code TTL** is explicitly
deferred (the reviewer classified it safe-to-defer once F1 + F2 land). Official
Firebase-emulator verification remains a separate hard gate before deployment.

## Motivation Pressure Cleanup V1 (integrated to main — 57ce9aa) — 2026-09-10

`today-simplification-v1` already CSS-hid the wallet card, streak tile, "Today's pulse" score
and Awareness Signal from the Today surface. But four pressure mechanics were still reachable
through secondary doors (a menu, the Week tab, a toast, the Trends tab) and each contradicted the
new onboarding contract — planning is optional, an open day is fine, unknown time is fine, a
missed day creates no backlog. This milestone closes those doors. Deletion-only: no data model,
no Firebase rule, no `focusRedemptions` migration; every time `entry` and wallet record is intact.

**Focus Wallet — user surface removed.** Header "···" menu item, the dead `#focus-wallet-card`,
the `#focus-wallet-overlay` reward sheet, and the "Wallet — N pts" cell in Review → Full analysis
are gone, along with `renderFocusWallet` / `openFocusWallet` / `logFocusReward` / the reward
presets and the wallet fields on `computeCloseoutSummary` / `computeTodayHealth` /
`renderTodayHealth`. `focus-wallet.js` scoring rules and `focusRedemptions` storage/sync are
untouched and dormant; `getCurrentFocusWallet()` / `formatFocusPoints()` are kept only so the
Phase 6G.2 "unknown/passive evidence is not penalised" regression can still exercise the maths.
No "focus debt", points, or reward loop is shown anywhere.

**Deep-work streak — removed from every user-facing and shared surface.** The "N day streak"
line on the Week view is gone; `publishPublicStats()` no longer writes `streak`; `renderPartnerCard()`
no longer reads or shows "🔥 Nd streak"; the partner-settings copy now says only "deep hours today
are shared". `computeStreak()` / `computeCleanStreak()` stay (they still back the CSS-dead desktop
side panel and `#s-streak` Today tile — no live pressure, left per scope). No replacement
consistency signal was added. The "💪 Nudge" partner action is unchanged — it was never
streak-specific.

**Penalty mode / focus lock — removed.** `checkEscalation()` (insights.js) and
`triggerPenaltyMode()` (index.html) and all three entry-log call sites are deleted, plus the
ESLint global. The app no longer silently sets `exitDelay = 60` / `intervalMin = 60` or toasts
"Penalty mode" / "Focus lock active" after a run of waste/missed entries. User-chosen timer
settings are never touched; no new defaults.

**0–100 "Score N" pill — removed** from Reflect → "Today's summary" (`buildDailySummaryHTML`,
`insights.js`) with its `.ds-score-pill*` CSS. The factual split bar, the deep/productive/waste
metric tiles and the peak-hour line all remain. `focusScore` is still computed and still selects
the summary's insight tier, but no grade is displayed. "Brutal Mirror" coach tone is unchanged
(opt-in, default `analyst`) — flagged for Wife/Shared V1 to force `analyst` on shared instances.

Kept, untouched: pomodoro dots, the Focus "X / Y blocks" progress bar, the user-set weekly deep
goal, the calm 60-second Review, ordinary Start as a first-class mode, Plan linkage / Up Next
ordering.

changed: `index.html`, `insights.js`, `storage.js`, `style.css`, `eslint.config.js`,
`www/{index.html,insights.js,storage.js,style.css}` (runtime-mirror re-sync), `APP_CONTEXT.md`
(Motivation Layer inventory + Known Live Bugs rewritten to current truth).

tests: `tests/smoke.spec.js` — the wallet-spend flow test is replaced by one asserting the wallet
surface is gone (menu / overlay / card / `#th-wallet` absent, dormant bridge still loads); the
PROP-007 escalation test is rewritten to assert 5 leading waste entries no longer change
`exitDelay` / `intervalMin` and produce no penalty/lock toast; `#th-wallet` / `focus-wallet-card`
assertions in two Today-health tests updated to `toHaveCount(0)`. `tests/today-simplification.spec.js`
drops `focus-wallet-card` from a hidden-elements list. `tests/analytics-truth.spec.js` unchanged
(still validates the dormant `computeFocusWallet` honesty boundary). Full run: `npm test` green,
436/436 Playwright green, `runtime-mirror --check` clean, `npm run lint` 0 errors.

## Onboarding Rewrite V1 (integrated to main — baa001b) — 2026-09-10

First-run onboarding still taught the pre-Plan-Tomorrow product: a 30-minute ping loop
("ChronaSense pings you every 30 minutes and asks… what were you just doing?"), "log every
block", a 9-category tour, phone/PC auto-tracking, `chronasense://` URL-scheme home-screen
shortcuts, and a "set your timezone before you start" step. None of that is how the product
works now (Plan Tomorrow → Today/Up Next → Start/Focus → evidence → Review).

This is a copy + step-count rewrite of the existing `#ob-overlay` sheet — no new onboarding
system, no navigation rebuild, no new persistence. Same overlay, same `ta3-onboarded` flag, same
Skip/Next controls, same "? How to use" replay entry point in Settings.

changed (`index.html`):
  - The onboarding sheet goes from 6 steps to 4: **Welcome** (Plan a little / Do the work /
    Review reality / Adjust tomorrow — "you don't need to track every minute"), **Plan what
    matters** (Prepare tomorrow, up to three things, open day is fine, routines exist),
    **Today shows what's next** (Up next = one clear action, Start vs Focus, "no need to time
    every little thing — ChronaSense also picks up evidence from timers, routines, and device
    activity"), **Review, then reset** (intention vs actual, "Unknown time is fine — it isn't a
    failure", miss a day and nothing piles up).
  - `OB_STEPS` 6 → 4; `.ob-dots` 6 → 4. `_renderObStep()`/`obNext()`/`closeOnboarding()` and the
    first-run trigger are unchanged.
  - Removed the categories, auto-tracking, URL-shortcut, and timezone-setup steps. The 30-minute
    ping is not deleted as a feature — it is simply no longer taught as ChronaSense's identity.

changed (`style.css`): removed the now-unused `.ob-cats` / `.ob-cat` / `.ob-cat-dot` /
  `.ob-cat-name` / `.ob-cat-desc` rules (orphaned by dropping the categories step).

changed (`www/index.html`, `www/style.css`): runtime-mirror re-sync only (`node
scripts/runtime-mirror.mjs --write`).

tests: new `tests/onboarding.spec.js` (8 cases) — first-run opens on the Plan→Do→Review welcome
with no 30-minute-ping copy; the four steps teach Plan / Today+Up Next / Start-vs-Focus / Review;
exactly 4 steps and 4 dots; the sheet asks for no input and no mandatory decision; click-through
completes + persists `ta3-onboarded` + lands on a usable Today (free-text Start, no forced plan);
Skip also completes; onboarding does not reappear on reload; "? How to use" replays from step 1.
No production-code test needed changes; the one pre-existing onboarding assertion
(`tests/install-interruption.spec.js`, "first-visit … never compete with install") still passes
unchanged.

## Plan Linkage + Up Next Ordering V1 — targeted fixes from independent review (integrated to main — 724f305) — 2026-09-10

An independent review verdict of **FIX FIRST** (architecture accepted, four confirmed defects)
was addressed before landing:

1. **UP NEXT could contradict the plan strip's own chronological order before anything was due**
   (e.g. at 08:00 with `13:00` typed before `09:00`, UP NEXT recommended the 13:00 item).
   `getNextPlanItem()` no longer requires an item to be "due" for its own scheduled time to
   matter — among not-done, unworked candidates it now reuses `planDisplayOrder()` (earliest
   parseable time first, then everything else in stable order) instead of raw array/insertion
   order. `dueTimedPlanItem()` (the separate, still due-gated check that decides whether a timed
   one-off outranks a due-now routine) is unaffected in its own due-gating, only in tie-breaking.
2. **An already-worked-on-but-not-done morning item could permanently block a newly-due
   afternoon item** from ever reaching UP NEXT. Both `getNextPlanItem()` and `dueTimedPlanItem()`
   now rank unworked candidates (`planTrackedMin === 0`) ahead of worked-on ones (new
   `unworkedPlanItems()`/`workedOnPlanItems()` helpers) — restores the two-tier preference the
   pre-linkage fallback always had, which the due-time fast path had silently dropped.
3. **The `when` input was freeform text with a content-free placeholder**, so a normal `9am` /
   `9:00` / `09:00 AM` entry silently produced no due-time behavior at all. `#plan-when` is now a
   native `type="time"` input (the same convention already used in eleven other places in this
   app), guaranteeing canonical `HH:MM` output for new entries with no natural-language parsing
   added. Historical free-text `when` values already stored are untouched and still display
   safely (never migrated, never rewritten).
4. **The plain (non-Focus) running timer's plan link did not survive a page reload**, while every
   other piece of that timer's state — task, elapsed time, even the cross-device owner id —
   already did. `persist()`/`load()` (`storage.js`) now write/restore `planItemId` in the
   `ta3-timer` blob alongside the existing fields; a pre-migration blob with no `planItemId` key
   restores with `null` (no fabricated linkage), matching every other optional-field migration in
   this codebase.

Not changed: the accepted architecture (optional `planItemId`, id-preferred/text-fallback
matching, no fuzzy matching, no new completion states, no Timeline layer, no new user action, no
settings toggle for the routine-vs-priority precedence).

tests: 9 new regressions in `tests/plan-linkage-up-next.spec.js` (before-first-due ordering,
worked-on stickiness, plain-timer reload incl. a pre-migration-blob compatibility check, Focus
reload, two switch-no-leak adversarial cases, the multiple-overdue tie-break pinned as
intentional, and the `type="time"` input change). 3 pre-existing tests in `tests/plan.spec.js`
were updated (not weakened) for the `type="time"` change — they used free-text `when` values
(`"first block"`, `"after lunch"`) that a native time input can no longer accept on entry;
historical free-text display itself stays covered by the new spec's own test. Full `npm test`
(451), `npm run lint` (0 errors; 33 warnings — 31 prior + 2 new `no-undef` on
`currentTaskPlanItemId` referenced in `storage.js`, same expected cross-script-file class as
before), full `npx playwright test` (428/428, 0 failures this run), `node
scripts/runtime-mirror.mjs --check` (clean after `--write`).

## Plan Linkage + Up Next Ordering V1 (integrated to main — 724f305) — 2026-09-10

Closes the two real gaps a Plan-to-Actual daily-loop audit found in an otherwise-shipped
feature: plan-to-actual matching was pure text equality (a rename between planning and starting
silently misclassified real work as "not done"), and UP NEXT ignored a planned item's own time,
letting a due-now routine pre-empt a deliberately-scheduled priority. No new UI, no new
completion states, no Timeline change, no structured-duration schema — both fixes are additive
and backward-compatible.

added (`index.html`):
  - `currentTaskPlanItemId` — parallels `currentTask`; set only by a plan-linked
    `_startTimer()`/`switchToTask()` call (i.e. `startPlanItem()`), reset to `null` by every other
    start path and by `resetTimer()`. Consumed by every site that logs the block it names
    (`stopAndLog`, `switchToTask`, `switchTaskMidBlock`, `startBreak`→`autoLogBlock`,
    `enterFocusMode`'s pre-Focus auto-log), stamping the resulting entry's optional `planItemId`.
  - `parsePlanItemTime(when)` — bounded parser: only an unambiguous zero-padded 24h `HH:MM`
    (`09:00`, `13:30`) is ever treated as a real time; anything else (blank, "after lunch",
    "9am") is left unparsed.
  - `dueTimedPlanItem(items, dateKey)` — the earliest not-done one-off whose parseable `when` is
    at/before right now, or `null`. Ties resolve to the earlier scheduled time.
  - `planDisplayOrder(items)` — display-only projection for the plan strip (timed items first,
    earliest first, then everything else in its existing stable order); never rewrites the
    persisted item array.

changed (`index.html`):
  - `planTrackedMin(task, dateKey, planItemId)` — prefers an exact `planItemId` match; unlinked
    entries (no `planItemId`) still fall back to the legacy normalized-text match. An entry
    linked to a *different* plan item never counts, even on a text coincidence. Callers
    (`renderTodayPlan`, `getNextPlanItem`, `renderReviewPlanVsActual`) now pass the item's id.
  - `isPlanTaskActive`/`getPlanItemStatus`/`getActivePlanItem` — same id-preferred, text-fallback
    rule, so a mid-run rename doesn't lose "In progress" status.
  - `getNextPlanItem()` — checks `dueTimedPlanItem()` before its existing tracked-minutes
    ordering.
  - `todayGuidedAction()` — new precedence: remote → Focus/break/away/running → **a due timed
    one-off** → due-now routine → next remaining one-off → anytime routine → free-text fallback.
    A due timed priority now outranks a due-now routine (previously the routine always won,
    undocumented anywhere as a deliberate choice).
  - `startPlanItem(id)` passes the item's id into `_startTimer`/`switchToTask`.
  - `renderReviewPlanVsActual()`'s "unplanned" bucket now also excludes entries whose
    `planItemId` matches a planned item (previously text-only), so a renamed-but-linked entry is
    never double-counted as both "worked on" and "unplanned".

changed (`focus-mode.js`):
  - `pendingFocusPlanItemId`/`activeFocusPlanItemId` — mirror the existing
    `pendingFocusLearningPlan`/`activeFocusLearningPlan` pending→active→cleared lifecycle.
    `enterFocusMode({planItemId})` (only `focusTodayAction()` ever passes one, from
    `todayGuidedAction()`'s `state.planItemId`) → `startPomodoro()` commits it → `logFocusSession()`
    stamps it on the completion entry. Persisted/restored across reload alongside the learning-plan
    context. A daily-routine-linked Focus session never receives one.
  - The pre-Focus auto-log in `enterFocusMode()` (when entering Focus while a plain-timer block
    was already running) now also stamps that outgoing entry from `currentTaskPlanItemId`.

not built (deliberately out of scope): structured time/duration fields, any Timeline plan layer,
PC-time fragment collapsing, the mid-day-add-not-in-preparation edge case, any new completion
state, any change to Plan Tomorrow's routine section, cross-device sync/persistence of
`currentTaskPlanItemId` itself (an in-progress, not-yet-logged plain-timer block's linkage is
best-effort and resets on reload — only the Focus-session linkage is reload-durable, matching how
`activeFocusLearningPlan` already behaves).

tests: 18 new scenarios in `tests/plan-linkage-up-next.spec.js` (A–R from the milestone spec:
linkage survives Start/Focus/rename, legacy text-match preserved, unplanned work never
double-counted, Done stays independent of tracked time, removed items still show Removed, the
`when` parser and due-time precedence including routine-vs-priority, a routine-linked Focus never
picks up a stray plan item id). Full `npm test` (465), `npm run lint` (0 errors; 31 warnings — the
29 pre-existing plus 2 new `no-undef` on `currentTaskPlanItemId` in `focus-mode.js`, the same
class of expected cross-script-file warning already present for `updateTimerTaskLabel`/
`cancelNativePing`/etc. in this codebase), full `npx playwright test` (419/419), `node
scripts/runtime-mirror.mjs --check` (clean after `--write`).

## Coarse Evidence Durability V1 — independent-review fix pass (integrated to main — 4e95098) — 2026-09-10

Three findings from an independent review, fixed before landing (no rebuild, same architecture):
- `coarse-life-evidence-repository.js` `save()` now stamps `undoRestoredAt` when a save lands on
  a tombstoned identity (plain Add or a rename/date-move onto a free identity) — without it, a
  resurrection (delete then re-add) never propagated to a device that already held the tombstone,
  since `resolveCoarseEvidenceSync`'s guard requires that marker. Mirrors the existing `entries[]`
  precedent (`restoreUndoEntries()` in `index.html`).
- `coarse-life-evidence-sync.js` `pushAllLocal()` now diffs against the last remote snapshot the
  bridge observed instead of unconditionally rewriting every local record on every `attach()` —
  fixes both a redundant-write-on-every-reload issue and a narrow window where a stale local
  tombstone could be re-broadcast over a newer remote value on reattach.
- `storage.js`'s existing `.info/connected` reconnect handler now also calls
  `CoarseLifeEvidenceSync.pushAllLocal()` (a no-op once converged, per the diff above), so a push
  that failed while offline is retried on reconnect instead of only on the next edit to that
  record — matching the CHANGELOG's original "syncs later" claim.

Not fixed (documented, deferred): `resolveCoarseEvidenceSync` remains a hand-duplicated copy of
`storage.js`'s `resolveEntrySync` rather than a shared helper — low risk, tracked for a future
consolidation pass, not required to close the durability gate.

tests: 2 new regressions in `coarse-life-evidence-sync.test.js` (cross-device resurrection now
converges instead of staying stuck deleted; reattach with no local changes issues zero redundant
writes) + 2 new in `coarse-life-evidence.test.js` (`undoRestoredAt` stamped on resurrection, not
stamped on an ordinary edit). Full `npm test` (465 cases), `npm run lint` (0 errors, 29
pre-existing warnings), full `npx playwright test` (400/401; the one failure, an unrelated
auto-logged-schedule smoke test, reproduced clean 3/3 in isolation — a pre-existing parallel-run
flake, not a regression from this pass), `node scripts/runtime-mirror.mjs --check` (clean after
`--write`).

## Coarse Evidence Durability V1 (integrated to main — 4e95098) — 2026-09-10

Closes the pre-dogfood durability gate: coarse life evidence (Phase 6H) was local-only
(`ta3-coarse-life-evidence-v1`), so another browser/device never saw it and clearing browser
storage destroyed it. Adds an account-scoped durable remote copy — no sharing, no export/import,
no new daily user action, no UI change to Today/Review/Plan Tomorrow. Reuses the identical
record-level `updatedAt`-last-write-wins pattern `storage.js` already runs live for
`entries`/`reviews`/`plans`; not a new sync architecture.

added:
  - `coarse-life-evidence-sync.js` — dependency-injected Firebase sync bridge
    (`createCoarseEvidenceSyncBridge`). Subscribes to `rooms/<roomCode>/coarseLifeEvidence`
    (same private per-user room every other collection syncs through — no `firebase.rules.json`
    change). On first connect, merges remote into local, then bootstrap-pushes any local-only
    records once (migrates a pre-durability install automatically, no user action). After that,
    each save/remove pushes just that one changed record, best-effort and non-blocking.
  - `coarse-life-evidence-sync.test.js` — bridge lifecycle, offline safety, and a two-client
    chaos simulation (concurrent create/edit, and the key resurrection test: a client offline
    during a delete must not resurrect it on reconnect).

changed:
  - `coarse-life-evidence-model.js`: new pure `resolveCoarseEvidenceSync(local, remote, nowTs)` —
    the deterministic conflict rule (last-write-wins by `updatedAt`, with a tombstone-resurrection
    guard requiring an explicit `undoRestoredAt` to override a local delete). New
    `COARSE_LIFE_EVIDENCE_REMOTE_PATH` constant. `validateCoarseEvidenceRecord()` now tolerates
    (and validates) the optional `deleted`/`undoRestoredAt` sync markers.
  - `coarse-life-evidence-repository.js`: `remove()` now tombstones (`deleted: true`) instead of
    erasing the row, so a stale remote/device echo cannot resurrect it — ordinary reads
    (`list()`/`listForDate()`/`get()`) still treat it as gone. New sync-only `getRaw()` /
    `listAllRaw()` (see tombstones) and `mergeRemoteSnapshot()` (record-level remote merge, never
    a collection replace). The rename/date-move collision guard now treats a tombstoned identity
    as free, and a rename tombstones the vacated old identity instead of deleting it outright, so
    a durable remote copy of the old id also converges to "deleted."
  - `coarse-life-evidence-ui.js`: pushes the saved/removed record (and, on a rename, the
    old-identity tombstone) through the sync bridge after every local write; new
    `refreshCoarseEvidenceListIfMounted()`, called by the sync bridge so an open Review reflects
    another device's edit (no-op when Review isn't open).
  - `storage.js`: exposes `globalThis.getChronaSenseRoomRef` (one-line accessor so the sync
    module, an ES module, can read this classic script's `fbRoomRef`) and attaches/detaches the
    sync bridge alongside every other room listener (`startSync()`, sign-out,
    `teardownRoomListeners()`).
  - `contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md`: durability implementation-status entry
    added; gate (1) of the pre-Wife/Shared/dogfood list marked satisfied.
  - `tests/coarse-life-evidence.spec.js`: the two `remove()` assertions updated for the tombstone
    contract (still asserts "gone" from every ordinary read; the raw envelope now retains one
    tombstoned row instead of zero).

tests: `npm test` (451 cases incl. the two new/extended coarse-evidence suites), full
`npx playwright test` (401 cases), `npm run lint` (0 errors), `node scripts/runtime-mirror.mjs
--check` (clean after `--write`). No production Firebase writes made or required by any test —
sync tests use an in-memory fake Firebase room ref.

not built (deliberately out of scope): Wife/Shared, export/import, Life Ledger projection of
coarse evidence, a sync-status widget, a "Sync now" action, onboarding rewrite, Focus Wallet /
streak decision.


## Phase 6I/J — Day-to-day UX correction pass (integrated to main — 02bc5d1) — 2026-09-10

A REMOVE / HIDE / QUIETEN pass over the 6I/J candidate — no rebuild, no new persistence,
no new daily action. Net default UI decreased. Technical architecture unchanged
(`reviews[dateKey].reconciliation`, `unloggedOk` compat, `computeGaps`/`getCloseoutGaps`,
selected-date ownership, Plan Tomorrow detour, generic Today gap removal all preserved).

changed (`index.html` + `style.css`, mirrored to `www/`):
  - **Reconciliation prompt retoned + re-ranked.** `.rv-gap-check` lost its amber-alarm
    styling for a calm neutral surface. Un-acknowledged: one primary action —
    **Looks about right** — with **Add broad activity** and **Leave unknown** as equal
    secondary ghost buttons and **Log time** demoted to a small text link (`.rv-gap-link`,
    shown only when a >=30m diagnostic gap exists). Acknowledged: the box is gone — a single
    quiet `✓ Looks about right` / `✓ Left unknown` line with two small links, **Add activity**
    and **Change** (was: a bordered box with a sentence and three buttons incl. Revisit/Log
    time). Reconciliation stays available every daily Review (no auto-hide — there is no
    truthful deterministic "whole day known" criterion; `computeGaps()==[]` ≠ complete) but
    is now visually secondary.
  - **`#th-unlogged` removed.** The "Xh Ym unlogged" debt figure is gone from Today Health
    (`computeTodayHealth` no longer computes it; the element and its `.warn` CSS are
    deleted). Raw gaps remain in Timeline, Review's Full analysis, and the Week view.
  - **Generic meal/chore check-ins removed.** `ROUTINE_PROMPTS` (breakfast / lunch / dinner /
    evening) and the whole prompt chain (`getRoutinePromptCandidate`, `routinePromptWindow`,
    `routinePromptAlreadyLogged`, `getDismissedRoutinePrompts`, `markRoutinePromptDismissed`,
    `routinePromptStorageKey`, `quickLogRoutinePrompt`, `dismissRoutinePrompt`) deleted;
    `renderRoutinePrompt()` reduced to "hide `#routine-prompt`"; the `.routine-prompt` /
    `.routine-chip` / … CSS block removed. The passive **Daily basics** quick-log grid and
    all **explicit user routines** / routine errors are untouched.
  - **Close Day copy neutralised**: "Review today, name the leak, pick tomorrow." →
    "Review today, then prepare tomorrow."
  - **"Reflect" nav tab renamed to "Trends"** (nav button text + `#view-reflect` page title
    only — routing, view id, and function names unchanged).

tests: `tests/review-reconciliation.spec.js` +6 UX-pass cases (button hierarchy, neutral
  surface, quiet acknowledged state, no `#th-unlogged`, no meal/chore prompt, neutral Close
  Day copy, "Trends" rename, concrete sleep signal preserved); the two `tests/smoke.spec.js`
  routine-prompt tests replaced by one "generic meal/chore prompts gone; Daily basics still
  works" test; the two `#th-unlogged` smoke tests reworked to assert the stat is absent;
  `tests/review-simplification.spec.js` gap-detour tests now click **Change** before
  **Log time** (acknowledged state has no Log time button).

## Phase 6I/J — Review reconciliation + Today gap replacement V1 (integrated to main — 02bc5d1) — 2026-09-10

Base `2948e2e2e591e18d7f40bade92c531338b77885a` (origin/main, verified). Isolated worktree;
primary worktree (dirty `README.md` on `docs/phase12-personal-intelligence-design`) untouched;
Meal and Workout source apps untouched. No commit/push/merge/deploy; no Firebase or Obsidian
writes; no historical data migrated.

Scope: the minimum end-of-day reconciliation flow that replaces generic daytime gap nagging
without turning Review into a time-sheet. Reworks Review's existing unlogged-decision block
into one small optional "Anything important missing?" prompt (not gated on gap size), then —
only once that works — removes the generic Today "first gap >= 30m → Needs You / fill gap"
interruption. `computeGaps()` and all raw-gap diagnostics are preserved.

changed (`index.html`, mirrored to `www/`):
  - `renderReviewUnloggedDecision()` — reworked from a gap-gated ("`unloggedMin < 30` → hide")
    two-button block into the always-available (until acknowledged) whole-day reconciliation
    prompt: header "Anything important missing?", helper "Food, care, household time, travel,
    people, or downtime …", and up to four actions — **Log time** (only when a >=30m diagnostic
    gap exists; unchanged gap-jump to the retro editor), **Add broad activity**
    (`openCoarseEvidenceEditor(dateKey)` — the 6H editor, for Review's selected date),
    **Leave unknown**, **Looks about right**. Once acknowledged, reopening shows a compact
    "Looks about right" / "Left unknown" line with **Add broad activity** + **Revisit**, not
    the full prompt.
  - new state var `_reviewReconciliation` (`null` | `'reviewed_ok'` | `'left_unknown'`); loaded
    in `openReview()` from `reviews[k].reconciliation`, with a backward-compat inference:
    a pre-6I record with `unloggedOk: true` and no `reconciliation` field reads as
    `'left_unknown'` (never rewritten).
  - `markReviewUnloggedIntentional()` now also sets `_reviewReconciliation = 'left_unknown'`
    (keeps setting `_reviewUnloggedOk = true` exactly as before). New `markReviewReconciliationOk()`
    (`'reviewed_ok'`) and `resetReviewReconciliation()` (explicit Revisit only).
  - `saveReview()` — persists `reconciliation: _reviewReconciliation || null` through the
    existing durable Review path. `unloggedOk` unchanged (still `unloggedMin >= 30`-gated).
  - `renderGapRecoveryInbox()` — reduced to "always hide `#gap-recovery`". The generic Today
    gap interruption is gone.
  - `renderCloseoutCta()` — dropped the "Fill or mark missing time, then pick tomorrow."
    sub-copy branch (same gap-based pressure).

removed (orphaned by the Today-gap-interruption removal):
  - `GAP_RECOVERY_OPTIONS`, `currentGapRecoveryRange()`, `fillGapRecovery()`,
    `openGapRecoveryOther()`, `logGapRecoveryActivity()`.

retained deliberately:
  - `getGapRecoveryCandidate()` — now a pure diagnostic (no production UI consumer), kept for
    debugging and regression tests per Evidence Contract §16.
  - `computeGaps()`, `getCloseoutGaps()`, Review's factual summary, Full analysis "Unlogged
    intervals", Today Health's quiet `unlogged` stat — all unchanged.
  - concrete Needs You signals (sleep reminder, routine due/error, Focus reload recovery).

tests:
  - new `tests/review-reconciliation.spec.js` (13 cases): prompt appears / is optional / Save
    works untouched; "Looks about right" and "Leave unknown" persist and fabricate/close
    nothing; reopen shows a calm summary without re-nagging; pre-6I `unloggedOk` record is not
    re-nagged; "Add broad activity" opens the 6H editor prefilled to the review date and stores
    it there; adding coarse evidence after acknowledgment keeps the acknowledgment;
    after-midnight review owns the prior day; empty historical day reconciles with no
    completeness claim; Today raises no Needs You for 35m / 5h / multiple gaps while the raw
    gaps still compute and Full analysis still lists them; today's future time is not treated
    as missing.
  - updated: `tests/smoke.spec.js` (the two `today gap recovery …` tests replaced by one
    "Today no longer interrupts for a generic timeline gap" test), `tests/today-simplification.spec.js`
    ("Needs You respects acknowledged unknown …" and "action polish … missing-time affordances"
    reworked to the no-nag behavior), `tests/plan.spec.js` (one copy assertion:
    "Needs you" → "Anything important missing?").

not done (out of scope / smaller truthful behavior chosen): whole-day coverage model /
coverage %, combined exact+estimated allocation, coarse-evidence durability / cross-device
sync, Life Ledger projection, export/import, Wife/Shared, Personal Model/Advisor. **Durability
is still required before Wife/Shared or serious dogfood.**

## Phase 6H — Coarse life evidence V1 (integrated to main — 2948e2e) — 2026-09-09

Base `3c4678a7cd1688476b9b0b35849c25b7fd26d479` (origin/main, verified). Isolated worktree;
`main`, Meal and Workout source apps untouched. No commit/push/merge/deploy; no Firebase or
Obsidian writes; no historical data migrated.

Scope: the first implementation of the Evidence Contract's "duration without placement"
positive evidence form — a day-scoped ESTIMATED activity duration with no start/end time
(e.g. "Cooking / eating — about 1h 20m today"). Adds the smallest truthful storage form, a
deterministic replace-not-append identity model, and a reusable capture/edit UI mounted as
one small optional access point inside Review. Does not build daily reconciliation, does not
touch the generic Today gap prompt, does not touch the timeline/gap engine, and never
contributes to deep/waste/streak/Wallet/attention analytics.

added:
  - `coarse-life-evidence-model.js` (new module) — pure model: `validDate()`, `normalizeLabel()`,
    `coarseEvidenceId()` (deterministic identity = `date::normalized-label`),
    `createCoarseEvidenceRecord()`, `validateCoarseEvidenceRecord()`, and the day read model
    `getCoarseEvidenceForDate(records, date)` (§27 of the milestone spec — reusable by a later
    Review reconciliation milestone without redesign). Record fields: `id`, `date`, `timezone`,
    `label`, `estimatedMinutes`, `resolution: 'duration_without_placement'`,
    `measurement: 'estimated'`, `provenance: 'user_assertion'`, `createdAt`, `updatedAt`. No
    `tsStart`/`tsEnd`/`start`/`end` field is ever legal on this record — validated and enforced.
  - `coarse-life-evidence-repository.js` (new module) — local-only versioned repository
    (`ta3-coarse-life-evidence-v1`), following the same established local-storage-envelope
    pattern as `daily-routines-repository.js` / `capability-career-repository.js` (Learning
    Plans, Daily Routines and Capability/Career are all local-only in this app — not
    Firebase-synced — so this is the precedented, not a new, persistence pattern).
    Deterministic replace-not-append `save()`: saving the same (date, normalized label) identity
    again — unchanged or with an edited duration — updates that one record; it never appends an
    additive duplicate. `previousId` lets an edit that changes the label merge cleanly into the
    new identity.
  - `coarse-life-evidence-ui.js` (new module) — the reusable "what broad thing? / roughly how
    long?" capture/edit modal (`#coarse-evidence-overlay`) plus a read-only list mounted inside
    Review's existing optional-details section (`#rv-coarse-evidence`, rendered by
    `renderCoarseEvidenceList()`, called from `openReview()`) — the one small, optional access
    point the milestone spec allows there. Hours+minutes duration input, a free-text activity
    field with a small suggested-label datalist (Food/cooking, Household, Care/pets, Errands,
    Family/social, Entertainment, Travel, Recovery/downtime, Other), and an explicit date field
    defaulting to the day Review is open on — never fabricated from `Date.now()`. Renders "~1h
    20m · Approx." — never a timeline block. No new top-level nav tab, no mandatory daily card,
    no recurring prompt.
  - `coarse-life-evidence.test.js` — 16 `node:test` cases: model validation (malformed duration
    incl. zero/negative/non-integer/>1440min, empty label, malformed date, placement-field
    rejection), deterministic identity, the day read model, and repository persistence/edit/
    delete/non-additive-dedup/storage-corruption behavior.
  - `tests/coarse-life-evidence.spec.js` — 7 Playwright end-to-end cases: add with no start/end
    time written, edit replaces (80→100 stays 100, not 180), reopen-unchanged does not
    duplicate, remove touches only the coarse record, a same-category exact interval and a
    coarse estimate render separately without being summed into one "actual" total, malformed
    input is rejected without saving, and an evidence-only day never fabricates a timeline block
    or enters `computeDailySummary()`'s deep/waste math.

Deferred / not built this milestone (see contract implementation-status below for why):
  - Life Ledger projection — no new Ledger event type or store change.
  - Cross-device sync — local-only, matching the existing Learning Plans/Daily
    Routines/Capability precedent; not wired into the CSV export or the Life Ledger snapshot
    export (neither is a centralized "export everything" backup surface today).
  - Daily Review reconciliation flow, the generic Today gap prompt, combined exact+estimated
    allocation, Wife/Shared, Personal Model/Advisor — all explicitly out of scope for 6H.

### Phase 6H — targeted independent-review fix pass (same candidate, still uncommitted) — 2026-09-09

Independent review verdict was FIX FIRST on three implementation defects; storage
architecture, record semantics, capture model, analytics/gap/timeline isolation, and Review
scope all passed unchanged. This pass fixes only the three required findings — no redesign,
no 6I, no sync/backup work.

FIXED:
  - **Destructive ID-collision on rename/date-edit** — `coarse-life-evidence-repository.js`
    `save()`: when `previousId` is supplied and differs from the newly-computed identity, and
    that identity already belongs to a different existing record, `save()` now throws a
    descriptive error ("An activity named "X" already exists for `date`. Edit that activity
    instead, or choose a different label.") instead of silently overwriting the other record.
    The UI's existing `catch` in `saveCoarseEvidenceEditor()` already surfaced repository
    errors into `#cle-error`, so this required no separate UI change to display. Normal update
    semantics (same-id duration edits, rename/date-move onto a *free* identity, repeated
    unchanged saves, case/whitespace-only same-identity edits) are unaffected — the guard only
    fires when `previousId` names a genuinely different record than the target identity.
  - **Inline-`onclick` id injection** — `coarse-life-evidence-ui.js`
    `renderCoarseEvidenceList()`: the record `id` (derived from free-text label) is no longer
    interpolated into an inline `onclick="...('${r.id}')"` JS-string context, where a label
    containing a quote could break out and execute arbitrary script on click. Edit/Remove
    buttons now carry the id in a `data-cle-id` HTML attribute (escaped the same way the
    visible label already was) and a single delegated `root.onclick` handler
    (`handleCoarseEvidenceListClick`) dispatches the click — assigned as a property, so
    re-rendering the list never accumulates duplicate listeners.
  - **Corrupted store could block Review from opening** — `renderCoarseEvidenceList()` now
    wraps its `repository().listForDate(dateKey)` call in a `try`/`catch`; on failure it shows
    "Approximate activities unavailable on this device." for just that widget instead of
    letting the exception propagate up through `openReview()` and prevent the whole Review
    modal from opening. The repository itself is unchanged and still throws on a corrupted
    envelope (correct in isolation, unit-tested) — the fix is containment at the widget
    boundary, not softer validation. The corrupted store is never auto-repaired or wiped.

DEFERRED (reviewed, not required to land):
  - Same-label "+ Add" silently updating an existing day's estimate — this is the documented,
    intended one-estimate-per-identity behavior (see §13 of the milestone spec), not a defect;
    the existing list already renders above the "+ Add" button so the duplicate is visible
    before Save in the common case.
  - "Approximate activities: ~X total" wording nuance around possible category overlap — minor
    copy-polish, not touched.

ROADMAP GATE (recorded, not implemented here): coarse-life-evidence durability — either
cross-device sync or export/backup — **must** be addressed before Wife/Shared or serious
dogfood use. Local-only storage remains acceptable through 6I.

Tests: 6 new unit cases (`coarse-life-evidence.test.js`, now 22 total) covering the rejected
rename/date-edit collisions, the still-working free-identity rename/move, the still-working
same-identity case/whitespace edit, and normal update semantics unaffected by the guard. 5 new
Playwright cases (`tests/coarse-life-evidence.spec.js`, now 12 total): the UI-level rename
rejection with both records surviving, a label containing `'`/`"`/`<`/`>`/`&`/the exact
`x');...//` breakout pattern proven inert through both Edit and Remove with the correct record
still targeted, and three corrupted-store variants (invalid JSON, unsupported schemaVersion, a
structurally invalid record) each proving Review still opens and stays usable.

## Phase 6G.2 — Deterministic analytics truth fixes V1 (integrated to main — 3c4678a) — 2026-09-09

Base `9db74858a8da9c6f44a2a51e9c6cc26619cb8302` (origin/main, verified). Isolated worktree;
`main`, Meal and Workout source apps untouched. No commit/push/merge/deploy; no Firebase or
Obsidian writes; no historical data touched.

Scope: the follow-up to 6G.1 — where 6G.1 stopped ChronaSense from manufacturing a bad fact,
6G.2 stops existing analytics from turning a real-but-partial fact into a stronger conclusion
than the evidence supports. Today, Review, weekly Insights, attention signals and Focus Wallet
now distinguish a confirmed classification (a user assertion, or a timer + chosen label) from a
passive site/app default, a schedule assumption, or "PC Time" computer-session context — and
stop counting the latter as confirmed deep work or confirmed waste. No new tracking burden, no
coarse-life storage, no Review reconciliation, no generic Today-gap redesign.

added:
  - `evidence-interpretation.js` (new module) — the one shared, bounded predicate every touched
    consumer needed: `hasConfirmedEnergyClassification(entry)`, built from
    `isPassiveObservationEntry()`, `isScheduledAssumptionEntry()` and `isComputerSessionEntry()`.
    Reads existing markers only (`browserUsage`, `phoneUsage`, `source`, `scheduledAutoLog`,
    `captureMethod`, "PC Time"/"Screen time" + `autoLogged`/`quickLogged`) — no new schema, no
    confidence score. Classic-script IIFE attaching to `globalThis`, mirroring
    `focus-wallet.js`'s existing pattern. `evidence-interpretation.test.js` (predicate matrix).
  - `tests/analytics-truth.spec.js` — 13 end-to-end Playwright cases (5 from the original
    candidate + 8 added in the targeted independent-review fix pass below).

changed:
  - `index.html` `computeDailySummary()` — summarises only
    `dayEntries.filter(hasConfirmedEnergyClassification)`; fixes the common overlap case where a
    passive browser/phone observation layered over a confirmed work block pushed deep% + waste%
    past 100%. `computeCloseoutSummary()` — Review "Day details" Deep/Waste minutes are
    confirmed-only. `computeCleanStreak()` — unchanged detection, relabelled "days clean" →
    "days, no waste logged". `renderHonestSummary()` — "clean week" → "No confirmed waste logged
    this week" / "`N` of confirmed waste logged this week"; "sharpest at `X`" → "most deep blocks
    started around `X`". Review-history rows now show "of `N` recorded" alongside the percentage.
    "Peak focus hour" relabelled "Deep blocks start" everywhere it appears (Today pulse, weekly
    Insights, Reflect stats) — the calculation (bucket by block start hour) is unchanged; only
    the label now matches what it measures. **Targeted independent-review fix pass:**
    `computeStreak()` (Today "Deep streak days" / `#s-streak`, also the Streaks widget and Week
    view) and the `renderToday()` "Deep blocks today" (`#s-deep`) `deepCount` were both missed by
    the original candidate and still counted scheduled/passive/PC-Time 'deep' entries as
    confirmed — both now gate on `hasConfirmedEnergyClassification()`, mirroring
    `computeDailySummary()`. `buildWeekShareSummary()` (the "Share week" export) had the same
    unfiltered-energy pattern (flagged Low, deferred at first pass) — deep/waste minutes,
    category lines and the "Best day" deep-hours figure now use the same confirmed-only filter;
    "Logged" total, "Where my time went" activity breakdown and unlogged-gap minutes are
    unchanged (those are presence/duration facts, not energy-classification claims).
  - `insights.js` `_insightMinutes()`/`_insightEnergyMinutes()` — pre-filter to confirmed
    entries, so `analyzeBehavior`, `renderAwarenessSignal`, `computeInsights`,
    `checkEscalation()` (punitive focus-lock/penalty-mode escalation) and the weekly worst-waste
    / deep-start-hour buckets all inherit the correction. Denominator copy "of today"/"of your
    day" → "of tracked time" (`getDailySummaryInsight`, `renderAwarenessSignal`,
    `generateInsights` — the last currently unwired, fixed for consistency). "Reactive mode"
    phrasing tied only to elapsed time since the last deep block (not a logged distraction)
    softened to factual "no deep work logged for `X`".
  - `focus-wallet.js` `computeFocusWallet()` — deep-work points and waste costs now gate on
    `hasConfirmedEnergyClassification()` (falls back to "confirmed" if the helper isn't loaded).
    Sports-session scoring is unaffected.
  - `attention-signals.js` `classifyEntry()` — a passive observation or scheduled-template entry
    classifies `'neutral'`, never focus or distraction, from energy alone (markers inlined to
    stay dependency-free). `attentionSignalLines()` — "Recovered from drift" → "Refocused after a
    break" (an idle gap is unlogged time, not established drift; a logged distraction is only a
    break in the record). `ATTENTION_SIGNALS_VERSION` 1 → 2. 3 new regression cases, 2 existing
    label assertions updated; 1 existing case (`browser-extension` "waste" observation asserting
    a confirmed attention break) rewritten to assert the corrected neutral behaviour, with a new
    positive-control case alongside it proving a user-asserted waste block is unaffected.
    **Targeted independent-review fix pass:** `isUnconfirmedEnergyEntry()`'s inlined predicate
    reproduced the passive-observation and schedule-assumption markers but omitted the
    computer-session ("PC Time" / "Screen Time" + `autoLogged`/`quickLogged`) marker the shared
    `evidence-interpretation.js` helper carries — so a real auto-logged PC Time entry with
    `energy: 'deep'` could still classify `'focus'` and feed a coherent stretch, a refocus/
    recovery claim, or the attention interpretation layer. Added the same computer-session check
    `isComputerSessionEntry()` uses. 5 new regression cases (PC Time and Screen Time auto/quick-
    logged deep entries stay neutral; a PC-Time block does not extend an adjacent real focus
    stretch; PC Time alone after a real break does not manufacture a recovery; positive control —
    a non-auto-logged deep entry still counts as confirmed focus).
  - `www/*` — byte-identical mirror of every changed/added file above (`runtime-mirror --check`
    passes, 41-file closure).

unchanged: raw entries, their durations, provenance markers and timeline rendering; scheduling
functionality and plan-v-actual/intent use of scheduled entries; the PC-Time `|| 'deep'`
fallback itself (still can't distinguish inherited real context from the pure fallback — both
are excluded from confirmed metrics the same way, as documented rather than guessed);
`chronasense-life-ledger-adapter.js`, `life-ledger-core.js`, `life-ledger-runtime.js`,
`life-feed-model.js`, `life-character-sheet-model.js`, `capability-career-analytics.js`,
`cross-domain-intelligence-model.js`, `life-ledger-transport.js`,
`obsidian-life-ledger-renderer.js` — none consume the new helper. The generic ≥30-minute Today
gap prompt, coverage/completeness language (audited — none existed to fix), Review
reconciliation, coarse-life storage, Wife/Shared and Personal Model/Advisor are all untouched.

historical: not repaired. Historical Focus entries potentially inflated by the pre-6G.1 defect
remain unidentified and unmodified — this milestone changes how currently computed metrics
interpret entries going forward, not which past entries were affected.

tests: `evidence-interpretation.test.js` (predicate matrix). `attention-signals.test.js` 34
cases (was 26): 3 new (original pass) + 5 new PC-Time/Screen-Time regressions (targeted fix
pass) + 2 label updates + 1 rewritten. `test.js` 451/451 (+5 Focus Wallet gating cases from the
original pass; unchanged by the targeted fix pass). `tests/analytics-truth.spec.js` 13/13 (5
from the original pass + 8 from the targeted fix pass: 6 Today `#s-deep`/`#s-streak` DOM
regressions covering scheduled/browser-passive/phone-passive/PC-Time/genuine-confirmed/mixed
evidence, + 2 `buildWeekShareSummary()` regressions). Full `npm test` green (0 failures across
every runner in the chain, 27 suites). `node scripts/runtime-mirror.mjs --check` OK (41 files,
byte-identical). `npm run lint` 0 errors (29 pre-existing warnings, unchanged count — none in
changed hunks). `git diff --check` clean. `node --check` on every touched/added executable JS
file (`evidence-interpretation.js`, `attention-signals.js` + `www/` mirror,
`evidence-interpretation.test.js`, `attention-signals.test.js`, `tests/analytics-truth.spec.js`,
`test.js`).

Playwright — corrected finding (this replaces the original candidate's flake claim, which named
a `smoke.spec.js` failure that was not the actual reproducible evidence): the independent
reviewer reported 363/365 with 2 reproducible failures in `daily-routines-ui.spec.js`. Targeted
reproduction attempt in this fix pass: `tests/daily-routines-ui.spec.js` alone, 3 consecutive
runs on the candidate — 14/14 passed every time. Full suite on the candidate, 2 consecutive runs
— 373/373 passed both times (373 = 365 + 8 new cases added in this fix pass), 0 failures. For
comparison, `tests/daily-routines-ui.spec.js` alone against a clean checkout of the exact base
commit (`9db74858a8da9c6f44a2a51e9c6cc26619cb8302`, the existing registered `main` worktree, left
otherwise untouched) — 3 consecutive runs, 14/14 passed every time; full suite once — 360/360
passed (360 = 373 candidate total minus the 13 `tests/analytics-truth.spec.js` cases the base
commit doesn't have). Total: 9 runs across candidate and base, 0 failures anywhere. The
reviewer's 2 failures could not be reproduced on either side, so no daily-routines production or
test file was touched — there is no reproduced regression to fix, and nothing here supports
calling it a confirmed pre-existing defect either. Recorded as: not reproducible in 9/9 attempts,
environment/timing-sensitive rather than a demonstrated candidate regression.

status: uncommitted candidate, ready for targeted independent re-review after the FIX FIRST
findings (PC-Time attention-signals parity, Today `#s-deep`/`#s-streak` confirmed-energy
boundary, and this corrected Playwright finding). Not a queued task — direct user milestone,
TASKS.md unchanged.

## Phase 6G.1 — Deterministic source truth fixes V1: expired Focus completion boundary (integrated to main — 9db7485) — 2026-09-09

Base `c47f1e5227c0a9993bf1c004b6939b7ce332cb71` (origin/main, verified). Isolated
worktree; `main`, Meal and Workout source apps untouched. One production file changed
(`focus-mode.js`, mirrored to `www/focus-mode.js`). No commit/push/merge/deploy; no
Firebase or Obsidian writes; no historical data touched.

Scope: only the one deterministic case where ChronaSense itself creates evidence claiming
more than the source establishes and the fix is self-contained — a short Focus work
session restored long after its planned end logging through `Date.now()` and producing
hours of apparent deep work. Today, Review, analytics copy, reconciliation, coarse life
estimates and the passive-observation / PC-Time / schedule-vs-actual interpretation layer
are explicitly deferred to 6G.2.

changed:
  - `focus-mode.js` `endWorkSession()` — end timestamp is now the planned endpoint
    (`focusStartTime`, or `pomodoroPhaseStartedAt` as fallback, plus configured work
    minutes) instead of `Date.now()`. `endWorkSession()` is only ever reached by a work
    phase that ran to its configured length (`tickPomodoro()` at zero, or
    `restoreFocusSession()` after the planned end already passed), so the planned endpoint
    is the truthful end for every caller. A delayed restore no longer asserts work
    continued until reopen time; time after the planned endpoint stays unobserved.
  - `focus-mode.js` `restoreFocusSession()` — after concluding an expired work phase, the
    following break's real remaining is re-derived from the wall clock; if that window
    also fully elapsed it is concluded once through the existing `endPomodoroBreak()`,
    otherwise the break resumes with its true remaining rather than a full fresh
    countdown.
  - `focus-mode.js` `logFocusSession()` — exactly-once guard. The planned-end timestamp
    is deterministic, so a repeat restoration, a second tab, or a page/HUD race recompute
    the same entry `id`; the function now returns the existing entry instead of appending
    a duplicate when one with the same `id`/`tsStart`/`energy: deep` is already present.
    Downstream Daily-Routine and Learning-Plan hooks are keyed by that entry id and
    converge.
  - `www/focus-mode.js` — byte-identical mirror (runtime-mirror `--check` passes).

unchanged: manual Focus exit (`saveActiveFocusSession()`) still logs real elapsed time and
stays authoritative; `restoreFocusSession()` corrupt/incomplete/absent-record safety, the
multi-device reconciliation window, HUD projection, break/skip flow, and the Learning-Plan
linkage all behave as before. No adapter, Ledger, storage-schema, Today, Review, insights,
attention-signals or Focus-Wallet change. No new screen, prompt, field, setting, badge,
score or daily interaction.

historical: not repaired and not attempted. Stored fields still cannot deterministically
distinguish a legitimate long timer/manual session from an old inflated restored one, so
no history scan, blind cap, deletion or manufactured restoration metadata was added
(consistent with the Evidence Contract "no reliable retrospective quarantine" finding).

tests: `tests/focus-reload-recovery.spec.js` +6 deterministic regressions (40-min reopen
capped at 25; 5-hour reopen produces no 5-hour deep entry; repeated reopen exactly once;
reopen exactly at the endpoint; manual Stop stays real-elapsed; delayed expired restore
crossing midnight dates to the planned end). Full `npm test` green; full Playwright suite
360/360; `node scripts/runtime-mirror.mjs --check` OK; `npm run lint` 0 errors;
`git diff --check` clean; `node --check` on both touched files.

status: uncommitted candidate for one independent review. Not a queued task — direct user
milestone, TASKS.md unchanged.

## Phase 12.0A — Static root↔www runtime parity + safe tooling (integrated to main — 922297d) — 2026-09-06

Infrastructure-only slice ahead of Phase 12 (Personal Intelligence). Split out of
the original 12.0 per design review so Android runtime work stays independently
reviewable from tooling safety; deterministic v1 itself is unbuilt (12.1+).

added:
  - `scripts/runtime-mirror.mjs` — computes the browser-runtime dependency closure
    live from root `index.html` (`<script src>`, `<script type="module" src>`,
    `<link rel="stylesheet">`, `navigator.serviceWorker.register(...)`, plus
    transitive local `import`/`export ... from`/`import()`), not a hand-maintained
    file list or a blind `*.js` glob. `--check` (default): verifies every closure
    file exists in `www/` and is byte-identical to root, flags any dev-only file
    that leaked into the closure or any stale file in `www/` outside the closure,
    performs zero writes, non-zero exit on drift. `--write`: mirrors the closure
    into `www/` and removes stale copies.
  - `scripts/runtime-mirror.test.js` — 14 contract/negative tests (resolution,
    fixture-based drift/missing-file detection, dev-file exclusion, ordering
    independence, external/CDN URL exclusion, check-mode-zero-writes, and
    static assertions that `sync.bat`/`sync.sh`/`deploy-release.ps1` contain no
    git mutation or `cap sync` path).
  - `scripts/deploy-release.ps1` — the only script that runs `npx cap sync
    android`. Refuses to run on `main`, dry-run by default (`-Confirm` required),
    runs the parity check first, performs no git add/commit/merge/push. Not run
    yet.
  - `www/`: the 7 previously-missing module entrypoints (`learning-plan-ui.js`,
    `capability-career-ui.js`, `life-feed-ui.js`, `cross-domain-intelligence-ui.js`,
    `life-character-sheet-ui.js`, `life-ledger-export-ui.js`,
    `life-ledger-sync-status-ui.js`) plus 15 transitive modules and
    `capability-career.css` — all of Learn / Career / Life / Next / Life-Ledger
    export+sync-status were previously absent from the Capacitor Android bundle.

changed:
  - `sync.bat` / `sync.sh` reduced to thin wrappers around `runtime-mirror.mjs`.
    Removed: `npx cap sync android`, `git add`/`git commit`/`git push origin
    main` (the old pipeline could publish to production main unconditionally on
    every run); `sync.sh`'s `<!-- DO NOT EDIT -->` header injection (which made
    byte-identical parity impossible) is gone.
  - `www/focus-mode.js`, `www/style.css` resynced to byte-identical (had drifted
    behind root).
  - `test.js`: the hardcoded 3-file parity block (`index.html`, `storage.js`,
    `focus-wallet.js`) replaced with two closure-derived live guards that pick up
    new `<script>` tags/imports automatically.
  - `package.json`: `check:www-parity` / `mirror:www` scripts; parity test wired
    into `npm test`; lint covers `scripts/runtime-mirror.mjs`.
  - `.github/workflows/ci.yml`: explicit "Check www/ runtime parity" step on
    every push/PR to `main`.

removed:
  - `www/eslint.config.js`, `www/playwright.config.js`, `www/test.js` — stale
    dev-only files that had no business being mirrored to the Android bundle.

Not done here (12.0B / later): Android runtime compatibility, `showDirectoryPicker`
feature-detection, APK build/smoke, Personal Intelligence code.

## Phase 11.8 — Minimal distraction signals (integrated to main — bc552ca; independent-review fix 254ab57) — 2026-09-05

A thin, mostly-automatic attention-awareness layer derived from data ChronaSense already
captures. Not a new tracking product: no new collector, tab, dashboard, score, daemon, blocker,
Firebase subsystem, or Life Ledger coupling. Awareness Signal, Focus Wallet, streaks, Focus Mode
KEEP unchanged; penalty/escalation stays FREEZE.

added:
  - `attention-signals.js` / `www/attention-signals.js` — new pure computation module.
    `deriveAttentionSignals(entries, options)` and `attentionSignalLines(signals)`. ESM with a
    `globalThis` attach (mirrors `focus-wallet.js`). No DOM, no `Date.now()`, no mutation of
    inputs, no network, no ML/AI — deterministic: same input → same output. Loaded from
    `index.html` as `<script type="module">`.
    - **Context class per block:** `focus` (energy `deep`/`learning`, or the activity matches a
      Today Plan task), `distraction` (energy `waste`/`distraction`), else `neutral` (`shallow`,
      `nine5`, `errands`, `exercise`, `recovery`, `social`, `admin`). Classification is by the
      block's own label — never by app/site/window — so switching VS Code → Claude → GitHub →
      docs while all logged `deep` stays ONE coherent stretch.
    - **Longest coherent stretch:** wall-clock span of the longest run of focus blocks. A run
      must reach `minStretchMin` (10) focused minutes to count. It ends only on: a distracting
      block ≥ `debounceMin` (10 min); an untracked gap ≥ `idleGapMin` (25 min); or an unbroken
      non-focus run ≥ `contextShiftMin` (30 min). A context-shift trims trailing neutral time
      and is NOT a break. Because a stretch can hold short neutral runs and sub-debounce
      distraction dips, the line renders as `N min span · M min focused` whenever the classified
      focus minutes are below the span, and the concise `N min` only when the whole span is
      focus — the span can never be misread as actual focused time.
    - **Attention breaks:** count of stretch-ending events that are a sustained distraction or a
      long idle gap. A distraction shorter than `debounceMin` is a within-stretch dip, not a
      break (rapid-noise debounce). A budding run below `minStretchMin` broken by real drift
      produces no break.
    - **Likely distraction:** `~N min` = sum of distraction-class block minutes, surfaced only
      when ≥ `distractionSupportMin` (15); withheld (null) below that rather than forced.
    - **Recovery:** each break matched to the next coherent stretch beginning within
      `recoveryWindowMin` (60). `medianRecoveryMin` reported only with ≥ 2 recoveries.
    - Returns supporting metadata (`segments`, `stretches`, `breaks`, `config`, `meta`) so the
      computation is inspectable. Phase 12 may interpret the outputs; it must not change them.
  - `attention-signals.test.js` — 26 deterministic tests over synthetic timelines (incl. the
    span-vs-focused-minutes display case). Wired into `npm test` and `npm run test:attention-signals`.
  - `insights.js` / `www/insights.js` — `renderReviewAttention(dateKey, selfRating)`. Formats the
    derived signals into the existing `.rv-closeout` card style and hosts the three optional
    rating buttons. Only data-supported metrics render (progressive disclosure). Copy is hedged.
  - `index.html` / `www/index.html` — an **"Attention today"** block (`#rv-attention`) in the
    end-of-day review modal, between the closeout summary and the win/waste fields. New review
    field `reviews[dateKey].focusRating` (`'focused' | 'mixed' | 'distracted' | null`), toggled
    by `setReviewFocusRating()`, loaded in `openReview()`, persisted in `saveReview()`, synced
    through the existing `rooms/<code>/reviews` last-writer-wins merge. No schema migration —
    `reviews` is raw JSON and the field is optional.
  - `eslint.config.js` — `attention-signals.js` moved to the module-sourceType group; new app
    globals registered for `insights.js`.
  - `package.json` — `attention-signals.test.js` added to `test`; new `test:attention-signals`
    script; `attention-signals.js` added to `lint`.

not done (deliberately):
  - No Awareness Signal ("Today's Signal") line and no weekly Reflect surface — kept to the
    single daily-review host to stay minimal. Both are natural follow-ups.
  - No persistence of the derived numbers — recomputable from `entries`; only the subjective
    `focusRating` is stored.
  - `focus-mode.js` NOT touched — the module reads finished `entries`, so the known root/www
    `focus-mode.js` Learning-Plan drift is not widened here.
  - PROP-014 (DST date-window) untouched — not on the derivation path (the module is
    timestamp-only and day-agnostic; the caller owns the date window).

## Phase 11.7 — Bloat consolidation / UX simplification (integrated to main — b1b0fa0) — 2026-09-05
A simplification phase, not a feature phase. Reduces two genuine conceptual duplications without
weakening the core behavioral loop (capture → understand → interrupt → review → improve) and
without splitting the app. Small, high-confidence, reversible changes only; everything else
audited and deferred (see `planning/ROADMAP.md`). Focus Mode, Awareness Signal, streaks, Focus
Wallet, and the daily/weekly/missed-recovery review surfaces are unchanged. Penalty/escalation
stays FREEZE — audited as already quiet (two toasts on a 5+ waste streak, no dedicated UI or
settings), so no change was warranted.

removed:
  - index.html / www/index.html — **Identity level** (`computeIdentityScore()`,
    `getIdentityLevelWithEmoji()`, the `#s-identity` / `#s-identity-sub` stat tile, and the
    ~17-line tier/colour render block in `renderToday()`). The tile had been `display:none` since
    2026-07-10 (`21af9cc` "Simplify daily driver view"); this finishes that removal. Its only
    input was today's deep-block count — identical to the `#s-deep` "Deep blocks" tile beside it —
    bucketed into four labels (Drifting/Trying/Builder/Operator). It gated no behaviour, unlocked
    nothing, and persisted no data (computed live from the entries array each render), so there is
    nothing to migrate. The Awareness Signal already gives the honest deep/waste read the label
    was gesturing at.
  - test.js — the `computeIdentityScore()` / `getIdentityLevelWithEmoji()` unit blocks (their
    local test copy had already drifted from production: it filtered `onPlan === true && energy
    === 'deep'` where production filtered only `energy === 'deep'`).
  - CODEMAP.md — the two removed functions dropped from the `[Statistics & Scoring]` map.

changed:
  - DECISIONS.md — declared the **canonical decision log**. The repo had two parallel decision
    records (root `DECISIONS.md`, 22 numbered architecture entries; `docs/DECISIONS.md`, an
    ADR-lite scaffold whose `D-001` was never filled in, plus three real entries
    D-002/D-003/D-004). D-002/D-003/D-004 were migrated verbatim into the root log as entries
    23/24/25 with their original `D-0NN` ids retained as aliases — no decision history lost.
  - docs/DECISIONS.md — replaced with a pointer stub: canonical log is `../DECISIONS.md`, plus a
    migration table and a note that the file is retained (not deleted) because
    `tools/Verify-Decisions.ps1` and `tools/Check-DocsConsistency.ps1` still read that exact path.
    Rewiring those scripts is deferred (they touch the `tools/` red zone).
  - PROMPTS.md (P6), AGENTS.md (task-read step, escalation policy) — decision-log pointers now
    name the root `DECISIONS.md`.
  - APP_CONTEXT.md — motivation-layer inventory: Identity level row marked REMOVED (Phase 11.7);
    penalty/escalation row and Known Live Bugs section de-staled (Phase 11.6 restored
    `triggerPenaltyMode()`); decision-log duplication marked resolved.
  - STATUS.md, planning/ROADMAP.md — Phase 11.7 recorded; stale "(built, NOT integrated)" wording
    on the Phase 11.6 line corrected where touched.

## Phase 11.6 — Core-loop bug cleanup (integrated to main 2026-09-04, commits f3887db + dbbbc31) (branch: fix/core-loop-bugs-v1) — 2026-09-04
Live-verified the five historical bug candidates from `planning/PROPOSALS.md` (PROP-004, 007,
008, 009, 013) against current source and fixed the three that were confirmed active,
data/correctness-affecting bugs. No feature work, no motivation-system redesign, no UI
consolidation — see `APP_CONTEXT.md`'s Phase 11.5 product boundary and Known Live Bugs section,
which this phase resolves.
changed:
  - index.html — `triggerPenaltyMode()` (PROP-007) is now defined. `checkEscalation()` in
    `insights.js` called it on a 5+ consecutive waste/missed streak, but it only ever existed in
    dead prototype HTML files and as an ESLint `readonly` global — every call threw a silent
    `ReferenceError`, which also skipped `checkBudget()` on the same call path (two of three
    `checkEscalation()` call sites call `checkBudget()` immediately after). Fixed by defining it
    next to `startSprint()`, reusing the same safe pattern (adjust `totalSecs`/`remaining` for an
    already-running block via `syncTimerState()`, otherwise queue the 60-min duration for the next
    start via `settings.intervalMin`/the interval input) rather than the prototype's force-start
    approach, which depends on `intention` being set and can't run unattended from escalation.
    Penalty/escalation remains FREEZE per Phase 11.5 — this is a correctness fix, not an
    expansion: no new mechanism, no forced-start behavior beyond what the exit-delay lock already
    did.
  - storage.js — `persist()`/`load()` (PROP-004) now round-trip `blockStartTime` through the
    `ta3-timer` localStorage record. It was the only running-timer field never saved or restored:
    `running`, `timerStartedAt`, `currentTask`, etc. all survived an app close/reopen but
    `blockStartTime` silently reset to `null`. Confirmed live: reopening with a timer running and
    then entering Focus Mode (`enterFocusMode()`'s `if (running && blockStartTime …)` auto-log
    guard) silently dropped the pre-reopen block with no log entry and left `running: true`
    stuck — a genuine silent time-loss bug, not just a display issue. `load()` now restores
    `blockStartTime = saved.blockStartTime || saved.timerStartedAt` (old saved sessions without
    the field fall back to the block starting when the current ping interval did).
  - focus-wallet.js — `isFocusWalletSportsEntry()` (PROP-009) now requires a left word boundary
    before a sports keyword match instead of plain substring `includes()`. `'transport'.includes
    ('sport')` was `true`, so any "Public transport" / "Transport to office" activity silently
    consumed a free Focus Wallet sports-session slot and could incur real point costs. Fixed with
    a boundary-anchored regex per keyword (`sport` still matches `sport`/`sports`, no longer
    matches `transport`/`transportation`).
added:
  - tests/smoke.spec.js — "a 5-waste-streak escalation does not throw…" (PROP-007): drives
    `checkEscalation()` with 5 seeded waste entries through a real page, asserting no `pageerror`
    and that the recovery duration is truthfully set. Fails with
    `ReferenceError: triggerPenaltyMode is not defined` before the fix.
  - tests/smoke.spec.js — "reopening the app with a running block preserves blockStartTime…"
    (PROP-004): starts a real timer, rewinds it 5 minutes, reloads the page (simulating close +
    reopen) without wiping localStorage, then enters Focus Mode and asserts the block is logged
    instead of silently dropped. Fails (`blockStartTime: null`, 0 entries logged) before the fix.
  - test.js — "transport activities are not misclassified as sports sessions" and
    `"sport"`/`"sports"` still-match coverage (PROP-009) for `isFocusWalletSportsEntry()` via
    `computeFocusWallet()`.
not fixed (see reconciliation below):
  - PROP-013 (unlogged-day navigation off-by-one) — live-verified, could not reproduce on the
    original reported symptom. Traced the full chain (`renderUnloggedHours()` → `setViewDate()`
    → `getViewingDateKey()` → `getEntriesForDateWindow()` → `tzParseTime()`/`getDateInTZ()`) and
    empirically reproduced the exact repro shape (viewing Friday, clicking Wednesday from the
    unlogged-hours list, entries seeded on both Wednesday and Thursday) against a real
    negative-UTC-offset timezone (America/New_York, non-DST date) both by calling the click
    handler directly and by dispatching a real DOM click — both correctly showed Wednesday's data
    in the header and the timeline body. Classified STALE / CANNOT REPRODUCE; not fixed. **Correction
    (2026-09-04 www-parity review):** this is not a claim that the date-window logic is
    universally timezone-correct — a separate, pre-existing DST-transition defect in
    `tzParseTime()` was found in the same review pass (see PROP-014 below) and was not the
    mechanism behind PROP-013's original symptom. See `planning/PROPOSALS.md` PROP-013/PROP-014
    for both.
  - PROP-008 (Focus Mode auto-log has no undo) — confirmed live (`enterFocusMode()` calls
    `showToast()` instead of the `rememberCreatedUndo()` + `showUndoToast()` pattern every other
    logging path uses), but classified UX debt, not a correctness/data-safety bug: the auto-
    logged entry is not irreversible — it remains editable/deletable from the timeline exactly
    like any other entry, only without the 1-tap undo convenience. Deferred to Phase 11.7 or a
    dedicated UX pass, per this phase's scope boundary.

### Phase 11.6 review fix — Capacitor www runtime parity — 2026-09-04
Independent review of the Phase 11.6 commit above passed all three source fixes but found one
blocking gap: Capacitor's `webDir` is `"www"` (`capacitor.config.json`), so `www/*.js` /
`www/index.html` are what an Android build actually ships, not a stale reference copy — and
nothing regenerates them automatically (`sync.bat` does, but it also commits and pushes to
`origin main`, so it isn't something this fix pass runs). The three fixed root files had drifted
from their `www/` mirrors before this phase even started, so PROP-007/004/009 shipped fixed on
web/PWA but would still have shipped broken on a current Android build.
changed:
  - www/index.html, www/storage.js, www/focus-wallet.js — synchronized to be byte-identical to
    the reviewed root files (sha256-verified), mirroring exactly what `sync.bat`'s own copy step
    does. No fix was re-edited a second time; this is a straight file copy of the already-reviewed
    root source.
added:
  - test.js — "Capacitor www runtime mirror parity": asserts `www/index.html`, `www/storage.js`,
    and `www/focus-wallet.js` are byte-identical to their root counterparts. Fails (3/3) if any of
    the three mirrors goes stale again; verified failing before this fix and passing after.
not run:
  - `npx cap sync android` — attempted in the feature worktree to determine necessity per the
    review's instruction; failed immediately with `[error] android platform has not been added
    yet.` The real native `android/` project is gitignored (`.gitignore`: `android/`) and exists
    only in the authoritative main working directory outside this worktree/branch, so it produces
    no tracked diff in this repo regardless of whether or when it's run — that step belongs to an
    actual Android build, which remains out of scope (no build, install, or deploy was performed).
    `git status` before and after the attempt was identical (only the three `www/*` files above).
  - `sync.bat` — read, not executed: besides the file copy, it also runs `git commit` and
    `git push origin main` unconditionally, which this bounded review-fix pass must not do.
deferred (found during this review pass, not fixed):
  - Focus Wallet sports-keyword matching still lets compound activities like `"sports-car"` /
    `"sportscar"` count as a sports session (the left-word-boundary fix from PROP-009 only
    guarantees "sport"/"sports" match while "transport" doesn't — it doesn't define compound-word
    semantics either way). No existing spec settles this; recorded as a non-blocking follow-up on
    PROP-009 in `planning/PROPOSALS.md` rather than inventing new matching rules.
  - PROP-014 (new) — `tzParseTime()` in `storage.js` collapses to a zero-width day window on a
    DST spring-forward date (verified: `America/New_York`, `2026-03-08`). Pre-existing, unrelated
    to and not caused by Phase 11.6, and not the mechanism behind PROP-013's original symptom.
    Logged in `planning/PROPOSALS.md` as its own entry for a future date/timezone bug pass.

## Phase 11 — Review fix pass (built, NOT integrated) (branch: feat/life-ledger-production-hardening-v1) — 2026-09-04
Fixes for seven confirmed findings from an independent adversarial review of the Phase 11
commit below. Built and tested entirely against disposable fixtures; the real scheduler, worker
config, outbox, backups root, and vault were never mutated during this fix pass.
changed:
  - scripts/life-ledger-sync-retention.mjs (Finding 1) — a CORRUPT (present but unparseable)
    intervention latch now blocks ALL run-log and receipt pruning outright
    (`retentionBlocked: true, retentionBlockedReason: 'corrupt_intervention_latch'`), not merely
    the count-floor fallback it silently relied on before. Lock-tombstone cleanup is unaffected
    (always-orphaned, never references incident evidence). Resumes normal pruning once a human
    clears the corrupt latch via the already-reviewed `--clear-intervention`.
  - scripts/life-ledger-sync-restore.mjs (Findings 2, 3, 5) — an existing file whose bytes differ
    from a receipt's pre-incident backup is no longer auto-overwritten: this system keeps no
    durable evidence of the expected post-incident bytes (`written[]`/`failedRelativePath` are
    paths only, never content or hashes, and the in-memory plan is gone once the failed process
    exits), so such a difference could be the failed apply's own write OR a later human edit, and
    the two are indistinguishable from evidence this system actually keeps. Now classified
    `ambiguous_current_state` with full diagnostic detail (current/pre-incident sha256, backup
    source path) and left completely untouched. A file CREATEd by an apply that later failed
    (absent from that apply's own pre-incident backup by construction) is classified
    `residual_created_file` — write-only restore cannot remove it, and its presence always forces
    the result to `manual_review_required`, never a false "restored successfully". Every
    preview/apply result now carries a `completeness` field
    (`noop` / `exact_restore_possible` / `exact_restore_complete` / `manual_review_required`).
    `applyRestore` no longer accepts/requires `--backups-root` (nothing is ever overwritten, so
    there is nothing to copy aside as evidence — the untouched file already is the evidence).
    `planFingerprint` trust semantics documented precisely: shape-validated only, never compared
    against a freshly re-derived plan (that would require the original outbox snapshot bytes,
    not guaranteed to still exist); the bindings actually verified are live vault/root identity
    and backup content-integrity hash reproduction (integrity, explicitly not authentication).
  - scripts/life-ledger-sync-health.mjs (Finding 4) — the current outbox snapshot's sha256 and
    the worker's last-*processed* outbox sha256 (`backupsRoot/status.json`'s `outboxSha256`) were
    both already computed but never compared. Now compared and surfaced as
    `facts.outboxProcessed`: a mismatch (or no worker status yet, given a snapshot exists) is
    PENDING, not HEALTHY; a malformed `status.json` is UNAVAILABLE (worker status genuinely
    unknown). No wall-clock "stale evidence" threshold was added on the Node side — documented
    reason: no reliable cadence context is available there (the scheduling interval lives only in
    the Windows Task Scheduler trigger, which this module cannot read).
  - setup-life-ledger-sync-scheduler.ps1 (Finding 7) — `-Action RunOnce` gained an optional
    `-ConfigPath`, forwarded to the worker's own `--config` flag.
  - scripts/test-life-ledger-sync-scheduler-install.ps1 (Finding 7) — Part D's `Invoke-RealRunOnce`
    previously moved the REAL `scripts/life-ledger-sync-worker.config.json` aside, copied a
    disposable config over that exact path, ran RunOnce, then restored it — a real-production-
    config risk this project's own rules forbid, and the root cause of a harness/environment
    discrepancy a reviewer observed (a fragile swap, not a worker regression). Rewritten to use
    `-ConfigPath` directly; the real config path is never read, written, or moved by this harness
    now. Two new regression checks added (C.4 static, D.4 dynamic — the real config path's
    presence/bytes are proven identical before and after Part D). Reproducibly 27/27 across
    repeated runs, independent of working directory.
  - docs/PHASE11_PRODUCTION_HARDENING.md — corrected per Finding 6: corrupt- vs healthy-latch
    retention behavior, restore ambiguity/human-edit/residual-file behavior in full, the
    integrity-vs-authentication distinction, `planFingerprint` trust semantics, Health's
    outbox-processed comparison, and the harness-isolation fix.
added:
  - scripts/life-ledger-sync-restore.test.js — REQUIRED end-to-end scenarios using a REAL injected
    partial-apply failure (not simulated): a human edit made to an already-owned file after the
    failure is never overwritten (Finding 2), and a file CREATEd just before the failure is a
    named residual that restore never claims to have fully resolved (Finding 3). Plus unit-level
    ambiguous/residual/malformed-receipt/no-delete-capability coverage.
  - scripts/life-ledger-sync-retention.test.js — corrupt latch + old evidence far outside the
    min-keep floor + many newer entries -> zero run/receipt pruning; lock tombstones still prune;
    normal pruning resumes after an explicit human clear.
  - scripts/life-ledger-sync-health.test.js — outbox hash mismatch -> PENDING; malformed
    status.json -> UNAVAILABLE; snapshot with no worker status yet -> PENDING; matching hashes
    contribute to HEALTHY.
  - scripts/life-ledger-sync-chaos.test.js — CORRUPT-LATCH UNDER LOAD: many real cycles, a real
    latch made corrupt afterward, retention blocks ALL run/receipt pruning (not just the one
    receipt the latch used to reference).
verification: full suite re-run — see the fix-pass final report for exact counts.

## Phase 11 — Production hardening (built, NOT integrated) (branch: feat/life-ledger-production-hardening-v1) — 2026-09-04
Operational hardening for the now-live Phase 10 background sync, built entirely against
disposable fixtures — the real scheduler, worker config, outbox, backups root, and vault were
never mutated during this Builder pass (read-only inspection only, confirmed before and after).
No product features, no architecture changes.
added:
  - scripts/life-ledger-sync-retention.mjs — age-with-a-count-floor bounded retention for
    `runs/*.json`, `receipts/<runId>/`, and `life-ledger-sync-worker.lock.stale-*` tombstones
    under one worker's backupsRoot. Dry-run by default, idempotent, reparse-safe (lstat +
    realpath containment on every entry), and never prunes the run log or receipt an active
    intervention latch depends on.
  - scripts/life-ledger-sync-tmp-cleanup.mjs — cleanup for the two exact, fully-known orphaned
    `.tmp` atomic-write artifacts the worker can leave behind after a hard kill
    (`intervention-required.json.tmp`, the outbox status `.tmp`). Gated on both an age threshold
    and the worker lock not currently being live, so a possibly-in-progress write is never
    touched. Per-vault-content-file `.tmp` cleanup (inside the managed `Life Ledger/` subtree) is
    explicitly out of scope — see the Phase 11 final report.
  - scripts/life-ledger-sync-restore.mjs — human-authorized recovery assistant
    (inspect -> verify -> preview -> explicit `--apply-restore`) for a Phase 9/10 rollback
    receipt. Write-only: restores exactly the files a verified receipt backed up back to their
    exact backed-up bytes; never deletes anything. Preserves the pre-restore bytes of anything
    it overwrites before touching it.
  - scripts/life-ledger-sync-health.mjs — one read-only health command classifying the worker as
    HEALTHY / PENDING / BLOCKED / ACTION_REQUIRED / UNAVAILABLE from config validity, outbox
    state, last-run status, the intervention latch, current vault ownership, and backup-root
    storage footprint / pruning-due state.
  - setup-life-ledger-sync-scheduler.ps1 -Action Health — merges the Scheduled Task's own
    state/LastTaskResult with the Node health script's classification (always the worse of the
    two), so the owner has one command to run without understanding hashes or receipts.
  - scripts/life-ledger-sync-{retention,tmp-cleanup,restore,health,chaos}.test.js,
    scripts/life-ledger-sync-intervention-latch-recovery.test.js — new coverage, all against
    disposable temp vaults/backups roots.
changed:
  - scripts/life-ledger-sync-worker.mjs — `--clear-intervention` now succeeds even when
    `intervention-required.json` is corrupt/unparseable JSON (previously it threw and could not
    clear itself): it now inspects the exact latch path directly, refuses anything that isn't a
    plain file, and — on corrupt JSON — renames the file aside (preserving the bytes as evidence)
    instead of requiring a parseable latch to clear one. Healthy-latch clearing is unchanged.
    Also exports `isBackupsRootLockLive()`, reused by the tmp-cleanup tool.
verification: `npm test` (426 checks, 0 failures, including all new Phase 11 suites), `npm run
  lint` (0 errors, 0 new warnings), `node --check` on every changed/new file, `git diff --check`
  clean, `scripts/test-life-ledger-sync-scheduler-install.ps1` (26/26, unchanged), strict
  cross-repo compatibility gate PASS.

## Phase 10 — RunOnce argument fix (built, NOT activated) (branch: feat/life-ledger-background-automation-v1) — 2026-09-04
The retry of the disposable Windows Task Scheduler proof PASSED (Install, exact
task registration, live task properties, finite repetition, scheduler-fired
`--apply` execution, idempotent later cycles, intervention latch,
ClearIntervention, and Uninstall all verified live). It also surfaced one new,
narrowly-isolated defect: `setup-life-ledger-sync-scheduler.ps1 -Action RunOnce -Apply`
failed with `Unknown argument: -`. Root cause: `$applyArgs = if ($Apply) { @('--apply') } else { @() }`
— capturing an `if`/`else` statement's output collapses a one-element array
literal to its bare scalar element in PowerShell, and splatting that scalar
with `@` then expands it character-by-character. This was isolated to
`RunOnce` — the `Install` branch's argument string (built by plain string
concatenation, never an array/splat) was unaffected, and so was the actual
registered scheduled task's arguments (both proven correct in the disposable
proof).
changed:
  - setup-life-ledger-sync-scheduler.ps1 — `RunOnce` now builds
    `[string[]]$applyArgs = @()` then conditionally `$applyArgs += '--apply'`,
    an explicit typed-array accumulation that never goes through the
    collapsing assignment pattern. No other action, no scheduling semantics
    (interval/repetition/`IgnoreNew`/`StartWhenAvailable`/logged-on-only/
    no-elevation/task naming), and no worker CLI behavior changed.
  - scripts/test-life-ledger-sync-scheduler-install.ps1 — added Part C
    (AST-based static checks: no collapsing `if/else` assignment to
    `$applyArgs`, the typed-array initializer is present, the `+=`
    accumulation is present — correctly written against the AST rather than
    raw text, since the fix's own explanatory comment quotes the buggy
    pattern as a documentation example and would otherwise false-positive a
    plain text search) and Part D (dynamic: runs the real `RunOnce` action
    against a disposable owned vault + outbox, no Task Scheduler involved,
    proving `--apply` forwards as exactly one argument, no-`-Apply` forwards
    zero worker flags, the worker script path survives intact despite
    containing spaces, exit 0 propagates on success, and a genuine business
    failure — missing vault — propagates non-zero without ever being confused
    with the argument-parsing bug). 26/26 checks pass.
verification: PowerShell AST parser clean; the harness reports 26/26 checks
  passed; live-repro-style check against a disposable config (temporary
  gitignored `scripts/life-ledger-sync-worker.config.json`, removed after)
  confirmed both `RunOnce` and `RunOnce -Apply` now complete with no
  "Unknown argument" and exit 0; `npm test` (node:test aggregate) 374/375
  pass, 0 fail, 1 pre-existing env-gated skip — unchanged, no JS touched;
  `npm run lint` 0 errors, same 19 pre-existing warnings; STRICT
  `npm run test:cross-repo-compat` (explicit MEAL_REPO_PATH /
  OPENGYM_REPO_PATH) PASS ChronaSense / PASS Meal / PASS Workout 29/29, zero
  leg skips, exit 0; `git diff --check` clean. Playwright not re-run (no
  browser-facing code changed). Real vault
  (`C:\Users\Admin\OneDrive\2nd Brain\Life Ledger`) hashes verified
  byte-identical before and after. No real or disposable scheduled task
  exists afterward. Sibling repos and the authoritative main ChronaSense
  checkout unmodified.

## Phase 10 — scheduler installer fail-safe fix (built, NOT activated) (branch: feat/life-ledger-background-automation-v1) — 2026-09-04
An owner-authorized disposable Windows Task Scheduler proof found that
`setup-life-ledger-sync-scheduler.ps1 -Action Install` printed "Task registered"
success text even though no task was ever created. Root cause (confirmed by an
isolated repro): PowerShell variable names are case-insensitive, and the
script's own `-Action` parameter (`[ValidateSet('Install','Uninstall','Status',
'RunOnce','ClearIntervention')] [string]$Action`) collided with a local
`$action` variable the `Install` branch used to hold the `New-ScheduledTaskAction`
CIM object — the assignment failed its inherited validation set, the
subsequent `Register-ScheduledTask` call received a stale string instead of a
real action object, and because neither failure was caught (no terminating-
error handling anywhere in that branch), execution fell through to the
hardcoded success messages regardless. No task was ever registered; the real
vault and all other tasks were unaffected — see the disposable-proof
transcript for full verification.
changed:
  - setup-life-ledger-sync-scheduler.ps1 — renamed the colliding local variable
    to `$taskAction`; audited every other branch for the same case-insensitive
    collision pattern against all four parameters (`$Action`/`$TaskName`/
    `$IntervalMinutes`/`$Apply`) — none found. Wrapped `New-ScheduledTaskAction`
    / `New-ScheduledTaskTrigger` / `New-ScheduledTaskSettingsSet` /
    `Register-ScheduledTask` in a `try`/`catch` with `-ErrorAction Stop` on
    each, so a real failure now throws instead of being silently swallowed.
    Added an independent `Get-ScheduledTask -ErrorAction Stop` verification
    inside that same `try` block immediately after registration — the
    "Task registered" success text can now only ever print after the exact
    task has been confirmed to actually exist. A failure at any step now
    prints a clear error and exits non-zero; documented that a failed
    replacement can leave no task registered under that name until Install
    is re-run (no transactional rollback built — out of scope for Phase 10).
    No change to interval/repetition/`IgnoreNew`/`StartWhenAvailable`/user-
    elevation semantics.
  - scripts/test-life-ledger-sync-scheduler-install.ps1 (new) — 14-check
    regression harness, no new test framework: static AST checks (no `$action`
    collision, `$taskAction` present, `Register-ScheduledTask` inside a `try`
    with `-ErrorAction Stop`, `Get-ScheduledTask` verification inside the same
    `try`, success text ordered strictly after verification) plus three
    dynamic scenarios that run the real `Install` branch in a disposable child
    `pwsh` process with all six `ScheduledTasks` cmdlets replaced by mock
    functions (success; `Register-ScheduledTask` throws; `Register-ScheduledTask`
    "succeeds" but `Get-ScheduledTask` finds nothing) — proving the exact false-
    success regression this fix closes can never recur, without ever touching
    a real scheduled task. (Along the way, confirmed empirically that `exit N`
    inside a dot-sourced/called nested script only sets `$LASTEXITCODE` in the
    caller's scope — the caller must itself re-`exit $LASTEXITCODE` for a real
    process exit code; documented inline in the harness.)
verification: PowerShell AST parser clean on both files; the new harness
  itself reports 14/14 checks passed (0 real/mock tasks left behind — confirmed
  via `Get-ScheduledTask` before and after); `npm test` (node:test aggregate)
  374/375 pass, 0 fail, 1 pre-existing env-gated skip — unchanged from before
  this fix, since no JS/browser file was touched; `npm run lint` 0 errors,
  same 19 pre-existing warnings; STRICT `npm run test:cross-repo-compat`
  (explicit MEAL_REPO_PATH / OPENGYM_REPO_PATH) PASS ChronaSense / PASS Meal /
  PASS Workout 29/29, zero leg skips, exit 0; `git diff --check` clean.
  Playwright not re-run (no browser-facing code changed). Real vault
  (`C:\Users\Admin\OneDrive\2nd Brain\Life Ledger`) hashes verified byte-
  identical before and after. No real or disposable scheduled task exists
  afterward (`ChronaSense Claude Overnight` / `ChronaSense Command Dispatcher`
  — the two pre-existing unrelated tasks — confirmed untouched throughout).
  Sibling repos and the authoritative main ChronaSense checkout unmodified.

## Phase 10 review-fix pass — intervention latch, serialized mirror writes, lock hardening (built, NOT activated) (branch: feat/life-ledger-background-automation-v1) — 2026-09-04
Closes four findings from the independent adversarial review of Phase 10 (architecture approved,
bounded hardening requested). No redesign — every fix composes on top of the existing modules.
Real scheduler activation and real-vault writes remain explicitly out of scope for this pass.
changed:
  - scripts/life-ledger-sync-worker.mjs — **persisted intervention latch** (Finding 1): a real
    (`--apply`) cycle result of `outcome === 'intervention_required'` now writes
    `<backupsRoot>/intervention-required.json` (schema version, `createdAt`, `runId`, outcome/
    category/reason/message, `planFingerprint`, `outboxSha256`, `receiptPath`, `written`,
    `failedRelativePath` — no vault contents, no secrets). Every later `--apply` invocation checks
    for the latch BEFORE calling the cycle at all and, if present, is refused outright: zero
    rollback-artifact preparation, zero backup copy, zero managed write, zero new receipt-
    directory churn no matter how many times the scheduler fires. New `--clear-intervention` flag
    (also exposed as `setup-life-ledger-sync-scheduler.ps1 -Action ClearIntervention`) removes
    only the latch file, touches nothing else, reports what was cleared, and is idempotent when
    nothing is latched. Dry runs may still observe/report the same underlying state while latched
    but never create or clear the latch. — **atomic stale-lock takeover** (Finding 3): breaking a
    stale lock is now a rename-to-a-unique-tombstone (`fs.rename`, atomic on a shared source path)
    instead of an unconditional `rm` + `open('wx')`; two contenders racing the same stale lock now
    resolve to exactly one winner, with the loser getting a clean `ENOENT` and backing off as
    "already running" rather than an unhandled exception or a double-acquisition. —
    **liveness-over-age lock semantics** (Finding 4): a lock with a parsable, confirmed-alive PID
    is now held regardless of age (previously a live-owner lock older than 30 minutes was
    incorrectly stolen); a confirmed-dead PID remains immediately reclaimable regardless of age;
    only a lock with no usable PID at all falls back to the 30-minute age ceiling, documented as a
    conservative last resort.
  - life-ledger-sync-bridge.js — **serialized mirror writes** (Finding 2): `writeOutboxSnapshotIfEnabled()`
    is now a strict FIFO promise queue (`enqueueWrite()`) — each call's snapshot is captured only
    when its task actually starts executing, and a later call's task cannot begin until every
    call enqueued before it has fully settled. This guarantees disk-commit order always matches
    call order and the final on-disk content always reflects the state at the time of the LAST
    call to actually execute, even when an earlier call's I/O is slower. A failed write resolves
    (never throws), so one failure never blocks the queue for later calls. `enable()`/`resume()`
    now route through the same queue. Also adds a best-effort **self-healing mirror refresh**
    (soft requirement): `getStatus()` compares the current canonical hash against the hash of what
    this bridge instance last successfully wrote and, on mismatch, schedules exactly one refresh
    through the same queue — never an aggressive retry loop — so a failed last-action mirror can
    recover the next time Settings is opened or the app reloads, without needing an unrelated new
    Ledger event.
  - life-ledger-sync-status-ui.js — `worker.outcome === 'intervention_required'` with
    `category === 'latched'` now renders distinct "paused pending manual review — clear the
    intervention latch" wording (still tone `error`), so the UI accurately implies automation has
    stopped pending a human action rather than the generic "needs attention" phrasing.
  - setup-life-ledger-sync-scheduler.ps1 — added `-Action ClearIntervention`; replaced
    `-RepetitionDuration ([TimeSpan]::MaxValue)` with a documented 10-year finite `TimeSpan`
    (some Windows Task Scheduler builds have been reported to handle a near-int64-max repetition
    duration inconsistently); `-Action Status` now surfaces whether the intervention latch is
    set; added explicit documentation that the registered task runs only while the owner is
    logged on and requires no elevation (intentional for this single-user desktop setup, not an
    oversight) — no scheduling-behavior change, comments/description text only plus the TimeSpan
    fix. Still not run with `-Action Install` in this pass.
  - docs/PHASE10_BACKGROUND_AUTOMATION.md — new "Persisted intervention latch" section; failure
    taxonomy table updated to reflect latch behavior (previously said a partial-write failure was
    just "never auto-retried" without mentioning the durable cross-invocation block this pass
    adds); new "Mirror write serialization" and "Self-healing mirror refresh" notes; documented
    run-log/receipt/backup retention as unbounded except where the latch itself prevents a fault
    loop from creating new receipts; documented Task Scheduler logged-on/no-elevation behavior and
    the TimeSpan fix; recorded orphaned-`.tmp`-file cleanup as Phase 11 info (pre-existing
    Phase-9-level characteristic, not a Phase 10 gap — no automatic deletion of unrecognized files
    was added).
  - CODEMAP.md — updated the four changed-module entries with the new latch/lock/queue behavior.
  - Test additions: life-ledger-sync-worker.test.js +9 (two-contender atomic takeover; latch
    scenarios A/B+C/D/E/E-idempotent/F/G per the review's required list), life-ledger-sync-bridge.test.js
    +8 (delayed-older-write ordering, three rapid writes, failure-does-not-poison-queue, revision,
    tombstone, focus+plan-step back-to-back, two self-healing tests), life-ledger-sync-status-ui.test.js
    +1 (latched wording). One existing worker test (`an old lock ... is broken even if the PID
    happens to be reused`) was rewritten to assert the CORRECTED Finding-4 behavior (a live-PID
    lock is now held, not broken, regardless of age) plus a new companion test for the
    malformed-lock age-fallback path.
verification: `node obsidian-life-ledger-sync.test.js` 66/66 unchanged; `npm test` (node:test
  aggregate) 374/375 pass, 0 fail, 1 pre-existing env-gated skip; `npm run lint` 0 errors (same
  19 pre-existing warnings, none in files this phase touched); STRICT `npm run test:cross-repo-compat`
  (explicit MEAL_REPO_PATH / OPENGYM_REPO_PATH) PASS ChronaSense / PASS Meal / PASS Workout 29/29,
  zero leg skips, exit 0; `npx playwright test` 214/214 unchanged; `git diff --check` clean;
  `node --check` clean on every Phase 10 JS/MJS file; PowerShell AST parser clean on the updated
  scheduler script. Real vault (`C:\Users\Admin\OneDrive\2nd Brain\Life Ledger`) hashes verified
  byte-identical before and after this fix pass. Sibling repos (Meal prep app, openGym-longevity)
  and the authoritative main ChronaSense checkout were not modified.
  `OBSIDIAN_PRODUCTION_SYNC_ENABLED` untouched at `true`. Real Windows Task Scheduler registration
  and any real-vault write were both explicitly NOT performed.

## Phase 10 — Life Ledger background sync automation (built, NOT activated) (branch: feat/life-ledger-background-automation-v1) — 2026-09-03
Removes the manual "export JSON, run the sync CLI by hand" step from the proven Phase 9 flow.
Adds a browser-side durable outbox mirror, a one-shot Windows background worker, and an
existing-root safe sync transaction (fresh rollback artifact per changing cycle, fail-closed on
any conflict, no blind retry after a partial write). All Phase 9 write-path safety logic
(ownership sentinel, manifest binding, preflight precondition re-check, production authorization
chain) is reused unchanged — Phase 10 is transport and scheduling around it, not a rewrite of it.
The real Windows scheduled task was never registered and the real OneDrive vault was never
written to during this build; see `docs/PHASE10_BACKGROUND_AUTOMATION.md` for the full design and
the post-review activation steps.
changed:
  - life-ledger-sync-cycle.js (new) — `runLifeLedgerSyncCycle()`: parses an outbox snapshot,
    plans (read-only), classifies into `no_source` / `unchanged` / `would_sync` (dry run) /
    `conflict` / `synced` / `intervention_required` / `error`, and — only for safe changes —
    prepares a fresh `prepareObsidianRollbackArtifact()`, verifies it, applies, and re-plans to
    verify the resulting state. Refuses to auto-acknowledge a first-run state
    (`unexpected_first_run_state`) — recreating a managed root stays a human-only decision via
    the existing `--first-run-ack` CLI path. `summarizeCycleResultForOutbox()` trims a result to
    a small, path-free subset safe for the browser-writable outbox folder.
  - scripts/life-ledger-sync-worker.mjs (new) — one-shot CLI: config resolution (flags override
    `scripts/life-ledger-sync-worker.config.json`, gitignored), a single-instance lock file with
    stale-lock detection (dead PID or >30min old), reads the outbox snapshot, calls the cycle
    (dry run unless `--apply`), writes a run log + `status.json` under `backupsRoot`, and writes
    a truthful status file back into the outbox folder.
  - life-ledger-sync-bridge.js (new) — browser-side durable transport: a one-time
    `showDirectoryPicker()` grant (persisted in IndexedDB) lets every successful Life Ledger
    write mirror the exact deterministic `exportLifeLedgerSnapshotJson()` envelope into a local
    outbox file, with no manual export click. Never throws into the caller; never auto-prompts
    for a lapsed permission (only an explicit user-gesture `resume()` re-requests it). Fully
    dependency-injected for testing (fake handle store / picker / digest).
  - life-ledger-sync-status-ui.js (new) — Settings UI wiring plus the pure, DOM-free
    `describeLifeLedgerSyncStatus()`: only ever renders "Life Ledger synced." when the worker's
    own reported outcome AND its recorded outbox hash match the CURRENT local snapshot — local
    persistence alone is never treated as proof of sync.
  - learning-plan-ui.js — added `mirrorLifeLedgerToOutbox()` (fire-and-forget, swallows its own
    errors) called after each of the five existing successful Life Ledger record paths (manual
    complete, manual reopen, focus-session-completed, plan-step-completed, and the retry-queue
    success path). No existing function signature changed.
  - index.html — added the Background Sync button/status elements under Settings → Data, and the
    `life-ledger-sync-status-ui.js` module script include. No existing markup removed or altered.
  - setup-life-ledger-sync-scheduler.ps1 (new) — `-Action Install|Uninstall|Status|RunOnce`
    Windows Task Scheduler install/start/stop/diagnostic interface, mirroring the existing
    `setup-task-scheduler.ps1` registration pattern (`MultipleInstances = IgnoreNew`). `Install`
    defaults to dry-run-only scheduled cycles unless `-Apply` is passed. Not run against the real
    task name during this Builder phase.
  - scripts/life-ledger-sync-worker.config.example.json (new) — committed placeholder shape;
    the real, machine-specific config file is gitignored.
  - eslint.config.js — added the three new browser-facing `.js` files to the ESM file list (and
    its `sourceType:'script'` fallback block's `ignores`), matching the existing pattern for
    every other `import`/`export`-using root file.
  - package.json — wired the four new test files (`life-ledger-sync-cycle.test.js`,
    `life-ledger-sync-bridge.test.js`, `life-ledger-sync-status-ui.test.js`,
    `scripts/life-ledger-sync-worker.test.js`) into the aggregate `test` script plus individual
    `test:life-ledger-sync-*` shortcuts, added `life-ledger-sync:run-once`, and added the four
    new source files to `lint`.
  - .gitignore — ignores the real (non-example) worker config file.
  - CODEMAP.md — five new module entries; corrected two stale "production sync is hard-disabled
    (`OBSIDIAN_PRODUCTION_SYNC_ENABLED = false`)" claims left over from before Phase 9B enabled
    it, found while documenting the module Phase 10 builds directly on top of.
  - docs/PHASE10_BACKGROUND_AUTOMATION.md (new) — full architecture writeup: transport authority,
    worker model, existing-root transaction, rollback-artifact lifecycle, failure taxonomy, status
    truthfulness contract, install/start/stop, what's automated vs. manual, known limitations.
  - New test files: life-ledger-sync-cycle.test.js (19), life-ledger-sync-bridge.test.js (14),
    life-ledger-sync-status-ui.test.js (11), scripts/life-ledger-sync-worker.test.js (9),
    tests/life-ledger-background-sync-ui.spec.js (2, Playwright) — 53 new node:test cases + 2 new
    Playwright tests, all against disposable temp vaults/dirs; the real vault was never touched
    by any test. [Corrected 2026-09-04: the original count here said 20/54 — off by one on the
    cycle suite; see the review-fix entry above this one.]
verification: `npm test` (node:test aggregate across all suites) 356/357 pass, 0 fail (the one
  skip is the pre-existing env-gated cross-repo control test, same as baseline); `npm run lint`
  0 errors (same 19 pre-existing warnings in files this phase did not touch); `npx playwright
  test` 214/214, all 214 pre-existing-plus-new tests counted together (not 216 as originally and
  incorrectly stated — see the correction above); STRICT `npm run test:cross-repo-compat`
  (explicit MEAL_REPO_PATH / OPENGYM_REPO_PATH)
  PASS ChronaSense / PASS Meal / PASS Workout 29/29, zero leg skips, exit 0. Real vault
  (`C:\Users\Admin\OneDrive\2nd Brain\Life Ledger`) hashes verified byte-identical before and
  after this entire build. Sibling repos (Meal prep app, openGym-longevity) and the authoritative
  main ChronaSense checkout were not modified. `OBSIDIAN_PRODUCTION_SYNC_ENABLED` left
  untouched at `true`. Real Windows Task Scheduler registration and any real-vault write were
  both explicitly NOT performed — see `docs/PHASE10_BACKGROUND_AUTOMATION.md`'s Activation
  section for the deliberate post-review steps.

## Phase 9B — receipt activation-path hardening (pre-production, still disabled) (branch: fix/phase9b-receipt-activation-hardening) — 2026-09-03
Small hardening slice closing the two activation-path findings from the independent review of
the approved first-run rollback receipt. No production enablement, no real-vault write, no
receipt modification. `OBSIDIAN_PRODUCTION_SYNC_ENABLED` stays `false`. One local commit; not
pushed, not integrated. Stops for independent hardening review.
changed:
  - obsidian-life-ledger-sync.js — FIX 1: `verifyObsidianRollbackReceipt()` now requires
    `receipt.backup === null` (strict) whenever `receipt.managedRootExistedBefore === false`.
    A first-run receipt carrying any backup payload is structurally wrong and is rejected
    before the pre-state check. The existing-root path (`managedRootExistedBefore === true`)
    is untouched — it still requires a present, byte-verified backup.
  - scripts/sync-life-ledger-to-obsidian.mjs — FIX 2: `--rollback-receipt` is now loaded via
    `loadRollbackReceiptFromDisk()` (exported), which resolves/canonicalises the path, reads
    the exact on-disk bytes, `JSON.parse`s them, and attaches runtime-only `receiptPath`
    (resolved path) + `receiptSha256` (SHA-256 of the live bytes — never a caller-supplied
    hash) to the in-memory object only. Nothing is written back to the receipt JSON. Fails
    closed on a missing / unreadable receipt, invalid JSON, or non-object JSON. The previous
    bare `JSON.parse(readFile(...))` (which never attached the runtime metadata the verifier
    needs) is replaced.
  - obsidian-life-ledger-sync.test.js — +13 tests: first-run receipt backup:null valid;
    backup:{...} / backup:"anything" / backup:{} / backup:undefined invalid; non-first-run
    semantics preserved (real backup valid, backup:null rejected); first-run managed root
    appears -> invalid; CLI loader reads real bytes / computes SHA-256 / attaches
    receiptPath+receiptSha256 / does not mutate the file; post-load byte change rejected;
    reloaded-modified receipt still rejected on plan binding; missing receipt / malformed
    JSON fail closed; planFingerprint mismatch and canonical-vault mismatch fail closed; CLI
    production --apply with a real receipt path stays `production_sync_disabled` and never
    rewrites the receipt.
verification: `node obsidian-life-ledger-sync.test.js` 63/63; `npm test` all green (0 fail;
  the single skip is the pre-existing env-gated cross-repo control test); `npm run lint` 0
  errors (19 pre-existing warnings); STRICT `npm run test:cross-repo-compat` PASS ChronaSense
  / PASS Meal / PASS Workout 29/29, zero leg skips, exit 0; `git diff --check` clean;
  `node --check` on all three changed files OK; non-ASCII scan clean (em-dash only, matching
  the file). Real approved receipt (Phase9B-FirstRun-Receipt-20260903-102747), READ-ONLY:
  disk SHA-256 still cb5dea254938e7cfa9da9c7a1906c3b5eda6192b2c4c48bd264f2f141168763f; the
  CLI loader enriches it (receiptPath resolved, receiptSha256 = live-byte hash, file
  unmodified); `verifyObsidianRollbackReceipt()` returns true against a plan carrying the
  approved fingerprint 10cb4dc2326674ebc141c1ff2c358b108cb63690341aaf9ad90d00251a153286
  (the approved plan's source snapshot is live-only and not persisted, so the plan was
  reconstructed from the receipt's own bindings — the receipt→planFingerprint binding is the
  generic mechanism). Real vault `C:\Users\Admin\OneDrive\2nd Brain\Life Ledger` absent
  before and after. Authoritative main unchanged at 90ea1f0 (M README.md / ?? APP_CONTEXT.md
  intact, protected hashes unchanged).
future work (NOT in this slice):
  - No `delete_managed_root` rollback executor exists. Any future one MUST call
    `inspectManagedRoot`, require `state === 'owned'`, verify the sentinel↔manifest binding,
    and never blindly `rm -rf` an unverified subtree. Separately reviewed change.

## Phase 9 — Obsidian ownership + rollback hardening (post independent review) (branch: feat/real-obsidian-integration-v1) — 2026-09-02
FIX FIRST pass. Architecture unchanged (Ledger → renderer → planner → authorization → apply);
one consolidated filesystem/ownership hardening pass, one local fix commit. Still no push, no
merge, no production enablement, no real-vault write. Ready for targeted independent re-review.
changed:
  - obsidian-life-ledger-sync.js — 12 hardening fixes; the plan/apply architecture is intact:
    - FIX 1 NO SENTINEL-ONLY OWNERSHIP: a root counts as owned ONLY when a schema-v2 sentinel
      validates, manifest.json exists and validates, AND `sha256(manifest bytes)` equals the
      sentinel's `manifestSha256`. Sentinel-valid + manifest-absent → BLOCK
      `missing_manifest_baseline`. Legacy v1 sentinel (no binding) → BLOCK
      `legacy_sentinel_migration_required` — old Phase-1-pass content is never silently adopted.
    - FIX 2 SENTINEL↔MANIFEST BINDING: sentinel schema advanced to v2 with a required
      `manifestSha256: <sha-256>` field. Manifest bytes edited → mismatch → BLOCK
      `manifest_integrity_mismatch`. Sentinel prose edited → `sentinelContent()` is fully
      deterministic given its hash, so any deviation → BLOCK `sentinel_content_mismatch`.
      Manifest present + sentinel missing → BLOCK. (Not called cryptographic authentication —
      integrity detection for hand edits, OneDrive conflict copies, partial applies.)
    - FIX 3 PER-FILE BASELINE REQUIRED: deleted the `adopting_sentinel_owned_file` UPDATE
      branch. An existing generated file: byte-identical → UNCHANGED; differs + no sentinel
      marker → CONFLICT `unowned_collision`; differs + marker + NO trusted manifest baseline →
      CONFLICT `missing_manifest_baseline` (never UPDATE); differs + baseline ≠ disk → CONFLICT
      `human_modified_owned_file`; differs + baseline == disk → UPDATE `content_drift`.
    - FIX 4 WINDOWS-NORMALIZED MANIFEST KEYS: `manifestKeyIdentity()` lowercases + slash-
      normalizes for identity/dedup only; the stored/rendered path stays the code-owned
      canonical form. Case-only and slash-vs-backslash duplicates reject the whole manifest.
    - FIX 5 MANIFEST ALLOWLIST: every manifest entry must be a known generated CONTENT path
      (`System/README.md` or `Daily/YYYY-MM-DD.md`), 64-hex sha256, Windows-safe. Unknown /
      absolute / traversal / duplicate entries reject the manifest → BLOCK.
    - FIX 6 UNCHANGED TOCTOU: apply preflight now re-hashes EVERY operation (UNCHANGED and
      STALE included), not just CREATE/UPDATE. Any drift → `precondition_changed`, zero writes.
    - FIX 7 PER-WRITE LINK RECHECK: `guardedAtomicWrite()` re-resolves the destination and
      re-runs containment + `assertNoLinkEscape` + `assertSafeExistingLeaf` immediately before
      each write, and again after `mkdir` so a junction inserted for a not-yet-existing parent
      is caught.
    - FIX 8 CONTENT HASH ASSERTION: `sha256(operation.content) === operation.contentSha256`
      is asserted before each write → `invalid_plan_content`, zero further writes.
    - FIX 9 EXPLICIT APPLY ORDER: operations carry a `phase` (0 content, 1 manifest, 2
      sentinel). Apply writes strictly by phase — content, then manifest, then sentinel LAST —
      never by filename sort. A valid on-disk sentinel therefore implies a matching manifest
      and complete content.
    - FIX 10 PARTIAL-APPLY RECOVERY: a mid-apply failure throws `partial_apply_failure` with
      the written list; a fresh plan afterward always fails closed (sentinel missing, or
      `manifest_integrity_mismatch`) — partial state is never auto-adopted.
    - FIX 11 REAL ROLLBACK ARTIFACT API: `prepareObsidianRollbackArtifact({ target, plan,
      backupRoot })` → frozen receipt bound to canonical vault + managed root + plan
      fingerprint + `managedRootExistedBefore`. First run: a pre-state receipt (managed root
      must still be absent at verify time). Existing root: copies ONLY the `Life Ledger/`
      subtree, hashes every file, invalidates on backup mutation. Refuses a `backupRoot`
      inside the vault; never overwrites an existing artifact.
      `verifyObsidianRollbackReceipt()` re-checks all bindings + the on-disk receipt hash +
      the backup bytes.
    - FIX 12 WINDOWS PATH HARDENING: `assertSyncRelativePath()` also rejects any `:` in a
      segment, trailing dot/space, and reserved device names (CON/PRN/AUX/NUL/COM1-9/LPT1-9).
    - PRODUCTION AUTH: `evaluateProductionAuthorization()` now requires `rollbackReceiptValid`
      (verified receipt) before the first-run token. `OBSIDIAN_PRODUCTION_SYNC_ENABLED` stays
      false; `applyObsidianSync` still throws `production_sync_disabled` before any receipt
      check.
  - scripts/sync-life-ledger-to-obsidian.mjs — `--first-run-backup-confirmed` replaced by
    `--rollback-receipt <path>` (reads a receipt JSON); summary carries `blockState` +
    `planFingerprint`.
  - obsidian-life-ledger-sync.test.js — rewritten: 50 tests including the review's A–I
    ownership-chaos matrix, J–M file-baseline matrix, N–Q manifest-identity matrix, R–T TOCTOU
    matrix, explicit apply-order assertion (rename order instrumented), sentinel↔manifest
    binding, rollback-artifact first-run + existing-root + tamper cases, production hard-block
    with a valid receipt, and the CLI surface.
  - obsidian-life-ledger-writer.js — no further change (still additive exports only from the
    first pass). `writeFileAtomically` is no longer imported by the sync module (it uses
    `guardedAtomicWrite`).
  - CODEMAP.md — sync-module + CLI entries updated for the v2 schema and rollback API.
verification: `node obsidian-life-ledger-sync.test.js` 50/50; `node test.js` 448/448; `npm test`
  721 (0 fail, 0 skip); `npm run test:adapter-contracts` PASS; `npm run lint` 0 errors (19
  pre-existing warnings); Playwright NOT run (no UI change). Test-vault E2E proof
  (Second-Brain-Test-Vault): v1 pass-1 fixture correctly BLOCKED
  `legacy_sentinel_migration_required` → Phase-9 test artifacts reset (authorized) → 5-file
  CREATE → apply → schema-v2 sentinel with a matching `manifestSha256` binding, manifest lists
  content files only → second plan all UNCHANGED → human edit → CONFLICT
  `human_modified_owned_file`, apply refused, edit preserved → manifest byte appended → BLOCK
  `manifest_integrity_mismatch` → clean restore. Real active vault
  (C:\Users\Admin\OneDrive\2nd Brain): READ-ONLY; `Life Ledger/` absent before and after; git
  HEAD d265b96 and 35-line status unchanged before and after; test mode → `denied_vault_root`,
  production with every flag → `production_sync_disabled`, zero writes. `node --check` all
  changed files OK; `git diff --check` clean; UTF-8/control-byte scan clean (only non-ASCII is
  the em-dash, matching the renderer). STRICT `npm run test:cross-repo-compat`: ChronaSense +
  Meal legs PASS; Workout leg STILL FAILS via the spawnSync path with the SAME pre-existing
  Windows environment artifact ("Cannot read properties of undefined (reading 'config')" at
  workout-ledger-source-contract.test.js:69) — reproduces identically on unmodified main and
  when this Builder runs the compat script directly; the workout suite passes 29/29 invoked
  directly and the Meal leg (also vitest) passes via the identical spawn path; NOT a Phase 9
  regression; per review instruction the compat runner and the Workout repo were NOT modified.

## Phase 9 — Real Obsidian Integration V1 (production-safe, real-write-DISABLED) (branch: feat/real-obsidian-integration-v1) — 2026-09-02
FIRST-PASS builder milestone. No commit beyond one local feature commit; no push, no merge, no
real-vault write. Production apply is hard-blocked pending independent adversarial review.
added:
  - obsidian-life-ledger-sync.js (new — the production-capable Obsidian sync planner/applier,
    deliberately separate from obsidian-life-ledger-writer.js because that writer is
    test-vault-only by design and its own tests assert it unconditionally blocks both real
    vaults):
    - TARGET MODEL: `createObsidianSyncTarget({ vaultPath, managedRoot:'Life Ledger',
      mode:'test'|'production', allowApply:false })` — frozen, validated; managedRoot must be
      exactly 'Life Ledger' (an arbitrary caller string can never pick the filesystem target).
    - IDENTITY CHECK: `verifyObsidianVaultIdentity()` — read-only, never throws for an ordinary
      "not safe" outcome (returns `{ ok:false, reason }`). Canonical realpath; rejects a
      missing path, a non-directory, a symlink/junction vault root, the stale Desktop vault
      (always), the real OneDrive vault (test mode), the test vault (production mode), and a
      vault path inside a supplied known-repo-root list. Production mode additionally requires
      an exact `expectedCanonicalVaultPath` match — it never auto-discovers a vault. Soft
      signals: `.obsidian` presence, OneDrive-path heuristic.
    - OWNERSHIP SENTINEL: `Life Ledger/System/MANAGED-BY-CHRONASENSE.md` — deterministic
      machine-readable frontmatter (owner + schemaVersion + managedRoot), no volatile fields.
      Presence alone is NOT ownership proof; it is one signal.
    - MANIFEST: `Life Ledger/System/manifest.json` — deterministic (sorted, SHA-256 per file,
      schema version, relative managed paths only, duplicate entries reject the whole
      manifest). Drives human-edit drift detection. manifest.json is treated as pure
      operational metadata (always safe to rewrite once the sentinel proves the root owned).
    - PLAN / APPLY SPLIT: `planObsidianSync()` returns a frozen plan of
      `CREATE|UPDATE|UNCHANGED|CONFLICT|BLOCKED|STALE` ops (sorted by relativePath, each with
      contentSha256 + previousSha256) plus `rollbackPlan`. `applyObsidianSync(plan,
      authorization)` re-verifies every writable target's precondition hash against the plan
      (TOCTOU) with ZERO writes if anything changed, then two-phase preflight-then-write.
    - OWNERSHIP MODEL (safest coherent V1): only code-allowlisted generated paths
      (`System/README.md`, `System/MANAGED-BY-CHRONASENSE.md`, `System/manifest.json`,
      `Daily/YYYY-MM-DD.md`) are app-owned. An existing `Life Ledger/` without a valid
      sentinel (INCLUDING an empty dir, and INCLUDING the pre-Phase-9 old-schema test-vault
      folder) is classified `unmanaged_conflict` and never auto-adopted or merged. A
      sentinel-bearing generated file whose on-disk SHA-256 ≠ its last manifest hash is a
      `human_modified_owned_file` CONFLICT — never silently overwritten. Any CONFLICT blocks
      the entire apply.
    - NO DELETION BY ABSENCE: a manifested Daily file absent from a later snapshot is reported
      `STALE` and left on disk (this new module supersedes the legacy writer's stale-Daily
      cleanup for production-capable flows; the legacy CLI/writer behavior is unchanged).
    - PARTIAL FAILURE: a mid-apply write error throws `partial_apply_failure` carrying the
      list of files already written — never a bare fs error that looks like "nothing
      happened", never a false success.
    - PRODUCTION HARD BLOCK: `OBSIDIAN_PRODUCTION_SYNC_ENABLED = false` — every production
      apply throws `production_sync_disabled` before any other check, regardless of flags or
      tokens. `evaluateProductionAuthorization()` is the pure, separately-testable second
      layer (mode + allowApply + apply + exact canonical-path match + path-bound
      `FIRST-RUN-CONFIRMED:<path>` token + first-run backup acknowledgement) for when the
      constant is deliberately flipped after review.
  - scripts/sync-life-ledger-to-obsidian.mjs (new — production-capable CLI parallel to the
    untouched export-life-ledger-to-obsidian.mjs. `--mode test|production` required, no
    default; plans + previews always; writes only with `--apply`; production needs
    `--expected-vault` / `--first-run-ack` / `--first-run-backup-confirmed` and is still
    refused by the build constant).
  - obsidian-life-ledger-sync.test.js (new — 54 tests: target-model validation, denied/stale
    vault rejection in both modes, exact canonical-path binding, known-repo-root rejection,
    unmanaged-root conflict (incl. empty dir), valid/invalid sentinel, malformed manifest,
    unowned collision, manifest-drift human-edit conflict, block-entire-apply-on-conflict,
    idempotency, deterministic ordering + byte-identical plan content, STALE-not-delete,
    TOCTOU abort with zero writes, symlink-after-plan abort, manifest shape (SHA-256, sorted,
    no dupes, relative paths), production hard-block via applyObsidianSync even with perfect
    auth, second-layer authorization via evaluateProductionAuthorization, rollback artifact,
    partial-failure honesty, preview format (no absolute paths leaked), plus 10 CLI tests).
changed:
  - obsidian-life-ledger-writer.js — additive `export` keywords only on the denylist-agnostic
    containment primitives (assertRelativePath, assertNoLinkEscape, assertSafeExistingLeaf,
    pathEqualsOrContains, isLinkStats, realPathOrResolved, readTextIfExists, writeFileAtomically,
    defaultFsAdapter) + a read-only `OBSIDIAN_LIFE_LEDGER_DENIED_VAULT_ROOTS` alias. Zero logic
    or behavior change; existing 448 test.js tests unaffected.
  - package.json — `test` chains `node obsidian-life-ledger-sync.test.js`; new
    `test:obsidian-sync` script; `lint` covers the two new files.
  - eslint.config.js — obsidian-life-ledger-sync.js added to both file lists (scripts/**/*.mjs
    glob already covered the new CLI).
  - CODEMAP.md — entries for obsidian-life-ledger-sync.js and scripts/sync-life-ledger-to-obsidian.mjs.
verification: `node obsidian-life-ledger-sync.test.js` 54/54; `npm test` 725 model/unit
  (0 fail, 0 skip — test.js 448 + workout-adapter 33 + meal-adapter 45 + meal-cross-repo 10 +
  temporal 20 + life-feed 36 + life-character-sheet 34 + cross-domain 45 + obsidian-sync 54);
  `npm run test:adapter-contracts` PASS; `npm run lint` 0 errors (19 pre-existing warnings);
  Playwright NOT run (no UI change). Strict `npm run test:cross-repo-compat`: ChronaSense +
  Meal legs PASS; Workout leg FAILS via the spawnSync path with a pre-existing Windows
  nested-npm/vitest environment artifact ("Cannot read properties of undefined (reading
  'config')") that reproduces IDENTICALLY on unmodified main and is NOT a Phase 9 regression —
  the workout source-contract suite itself passes 29/29 when invoked directly. `node --check`
  on all changed/new files OK; `git diff --check` clean; UTF-8/control-byte scan clean.
  Test-vault E2E proof (real Second-Brain-Test-Vault): old-schema fixture correctly BLOCKED as
  unmanaged_conflict → fixture reset (authorized by TEST-VAULT.md + spec §22) → CREATE plan →
  authorized test apply (4 files) → second plan all UNCHANGED → human edit → CONFLICT + apply
  refused + edit preserved on disk → reset to a clean Phase-9 managed subtree. Real active
  vault (C:\Users\Admin\OneDrive\2nd Brain): READ-ONLY inspection only; `Life Ledger/` absent
  before and after; git status 29 lines and HEAD d265b96 unchanged before and after; test
  mode → denied_vault_root, production mode with every correct flag → production_sync_disabled,
  zero writes.

## Phase 8 — recommendation-honesty fixes (post independent review) (branch: feat/cross-domain-intelligence-v1) — 2026-09-02
changed:
  - cross-domain-intelligence-model.js — two bounded fixes from the independent review; no
    redesign, no UI code change:
    - BLOCKER 1 (bare recency-fallback plan): `learningCandidate()` now returns null when the
      active plan is neither target-aligned nor actively tracked. The Character Sheet's
      active-plan pick can fall back to `updatedAt` (a metadata-only edit can flip it) — that
      heuristic alone must never become a top-level recommendation. The
      `learning-plan-incomplete` attention signal still carries plan title + progress + next
      step; the engine abstains (`recommendedAction: null`, confidence INSUFFICIENT). "Actively
      tracked" = ≥1 current-truth `plan_step_completed` maps to the plan (derived from the feed,
      not the `latestCompletedStep` proxy).
    - BLOCKER 2 (plan-level historical alignment): `learningAlignment()` now imports
      `CAPABILITY_CAREER_ANALYTICS_RULES` and requires a linking evidence record within
      `recentDays` of `generatedAt` (identical temporal test to `analytics.recentEvidence()` —
      no new magic number). An old historical link no longer grants HIGH / tier 2 indefinitely;
      it falls through to non-aligned logic (MEDIUM when the plan is actively tracked).
    - explanation: HIGH now says recent evidence links *past completed steps* to the target
      "— not the next step itself"; MEDIUM (tracked, unaligned) states factual tracking only;
      the recency-fallback abstention reason names the plan as "picked only by recency".
  - cross-domain-intelligence-model.test.js — 45 model tests (was 35): scenarios M / M2 / N /
    N2 / O added; alignment recency-boundary tests (observedAt at the lower bound / 1 ms before
    / in the future); the "Character Sheet parity: step counts" test split into an abstention
    variant + a tracked-plan variant; B / C / J / L / analyzer-throw / hostile-text /
    performance / revised-planId / non-target-project fixtures updated to seed an actively
    tracked completion where a candidate is genuinely expected (they previously encoded the
    now-removed bare-LOW behavior).
  - tests/cross-domain-intelligence-ui.spec.js — 13 tests (was 12): a new "recency-only plan
    is not recommended" abstention-rendering test; the shipping-beats-learning fixture now
    seeds a tracked completion so learning is a valid alternative; the "aligned learning" test
    renamed to "actively tracked learning" and asserts the MEDIUM strength tag exactly.
verification: `node cross-domain-intelligence-model.test.js` 45/45; `npm test` 671 model/unit
  (0 fail, 0 skip); `npm run test:adapter-contracts` PASS; `npm run lint` 0 errors (19
  pre-existing warnings); Playwright full suite 208/208; strict `npm run test:cross-repo-compat`
  3/3 legs PASS, no skips, exit 0; `node --check`, `git diff --check`, control-byte scan (0).

## Phase 8 — Cross-Domain Intelligence / Highest-Leverage Next Action V1 (branch: feat/cross-domain-intelligence-v1) — 2026-09-01
added:
  - cross-domain-intelligence-model.js (new — the pure, deterministic, rule-based engine that
    answers "what deserves my attention next, and what is the single highest-leverage next
    action I can actually take?". `buildCrossDomainIntelligence({ characterSheet, ledgerEvents,
    learningPlans, capabilityProfile })` → { coverage, capability, signals[], candidates[],
    recommendedAction, alternatives[], blockedDomains[], abstained, abstentionReason,
    explanation }. No LLM. Never persisted as a new truth store; never mutates its inputs;
    order-independent. FOUR LAYERS kept separate: FACT (read off the Character Sheet /
    analyzer) → SIGNAL (a factual condition that may deserve attention, no step implied) →
    CANDIDATE (a bounded thing the system could recommend, with stable provenance) →
    RECOMMENDATION (the single highest-ranked justified candidate + a fully traceable "why").)
  - COVERAGE-AWARE REASONING: a domain participates only when its Character Sheet coverage is
    `active` or `no-events-yet` (a truthful live zero). Workout / Meal / free-form activity are
    reported in `blockedDomains` as "not evaluated" — never inactive / healthy / unhealthy /
    on-track / off-track / behind. An old imported workout never becomes "you haven't worked
    out"; no focus session today never becomes a productivity verdict. Missing data is never
    turned into a negative signal.
  - CANDIDATE SOURCES (V1): (a) `learning-plan-step` — the Character Sheet's active-plan next
    unfinished step (reused verbatim, not re-traversed); (b) `capability-next-action` — the
    analyzer's own `nextAction`, but only when it is stall-driven AND (for ship / portfolio
    kinds) points at an explicit target-linked project. Setup states and bare shipping stalls
    with nothing concrete to act on stay SIGNALS — no task is invented to fill the slot.
  - ALIGNMENT CHAIN (explicit ids only, no keyword matching): a learning candidate is "aligned"
    iff there is capability evidence (source: life-ledger, not future-dated) that points at a
    plan_step_completed event of the active plan AND is attached to a skill linked to the
    active career target — plan step → Ledger event → evidence → target skill → career target.
  - RANKING: four discrete transparent tiers — (1) resolve a stall with a concrete
    target-linked project, (2) advance target-aligned committed work, (3) resolve a bare
    stall, (4) advance the learning plan — then evidence strength (HIGH / MEDIUM / LOW), then
    a stable domain / candidateId tie-break. No fake points or percentages. First-time career
    setup is an attention signal, never a candidate.
  - ABSTENTION is a feature: `recommendedAction: null` + a plain-language reason when there is
    no active plan step and no explicit career action. The engine never forces a recommendation
    to fill the UI.
  - cross-domain-intelligence-ui.js (new — renders the read-only "Next" view into
    #cross-domain-intelligence-root. Reads the Life Ledger runtime, Learning Plan repository
    and Capability profile ONCE per render, builds the pure Character Sheet, hands it to the
    pure engine, and paints: recommendation (headline + "why this" + evidence + strength tag) →
    other valid options → what's driving attention (signals) → data not evaluated. The only
    control is a plain `showView()` navigation link — no plan-step completion, no focus start,
    no writes. Semantic headings, textual (not colour-only) confidence, keyboard-operable,
    escaped rendering.)
  - cross-domain-intelligence-model.test.js (new — 35 model tests: scenario matrix A–L,
    abstention, Character Sheet / Capability analyzer / Learning parity, driving-stall parity,
    non-target-linked project → signal-not-candidate, determinism under event & profile
    reordering, temporal chaos (stale import, future evidence, cross-zone step), coverage
    chaos (imported-not-live, analyzer throw, malformed sheet), read-only,
    hostile-text-stays-inert, neutral-language, performance.)
  - tests/cross-domain-intelligence-ui.spec.js (new — 12 Playwright tests: third "Next"
    sub-tab with still-7 bottom-nav, honest empty state, aligned recommendation with traceable
    why + evidence, shipping-beats-learning with learning as alternative, data-not-evaluated
    explained in words, "Open in Learning Plans" navigates with zero writes, byte-level
    read-only proof across tab switches, keyboard operability, hostile-HTML escaping,
    aria-live, no-horizontal-overflow on a 390px phone, no moral/productivity language.)
changed:
  - life-character-sheet-model.js (learning section now also exposes stable ids —
    `activePlan.id`, `activePlan.nextStep.{stepId,lessonId,phaseId}`,
    `latestCompletedStep.planId`. Additive only; ids are facts. Phase 8 consumes these for
    candidate provenance and to reuse the exact active plan / next step the sheet already
    picked, guaranteeing learning parity by construction. No change to any existing field.)
  - life-character-sheet-model.test.js (2 new tests covering the exposed ids.)
  - life-character-sheet-ui.js (the Life sub-navigation is now three-way — Character Sheet ·
    Timeline · Next. `showLifeSubview()` / `initialSubview()` handle the third view and call
    `window.renderCrossDomainIntelligence()`; the stored `ta3-life-subview` preference accepts
    `next`. No change to the Character Sheet render itself.)
  - index.html (#view-life gains a third `.life-subnav` button (`#life-subnav-next`) and a
    `#cross-domain-intelligence-root` mount that starts hidden; new module `<script>` include.
    Still 7 bottom-nav items — no 8th.)
  - style.css (appended `.cdi-*` block — committed dark theme, reuses existing tokens; strength
    tag is bordered text, never colour-only.)
  - package.json (test script runs cross-domain-intelligence-model.test.js; new
    test:cross-domain-intelligence script; lint covers the two new modules.)
  - eslint.config.js (registers cross-domain-intelligence-model.js + -ui.js.)
verification: npm test (661 model/unit — test.js 448 + 35 new intelligence + 2 new Character
  Sheet id tests + the existing suites), test:adapter-contracts, strict test:cross-repo-compat
  (3/3 legs, no skips, exit 0), lint (0 errors, 19 pre-existing warnings), Playwright smoke /
  learning-plan-ui / capability-career-ui / plan / life-feed-ui / life-character-sheet-ui /
  cross-domain-intelligence-ui (207/207), node --check, git diff --check, control-byte scan (0).

## Phase 7 — Life Character Sheet V1 (branch: feat/life-character-sheet-v1) — 2026-09-01
added:
  - life-character-sheet-model.js (new — the canonical, UI-independent "where am I right now?"
    projection. `buildLifeCharacterSheet({ ledgerEvents, learningPlans, capabilityProfile, now,
    referenceTimeZone, liveIngestedTypes })` → a pure derived snapshot with focus / time /
    learning / capability / workout / meal / coverage sections. Never persisted as a new truth
    store; never mutates its inputs. Feed parity by construction: every Ledger-derived fact is
    read off the item set produced by buildLifeFeed() (same accept / tombstone / revision /
    day-bucketing rules), then joined back to the raw event only for a numeric payload value.
    Capability facts come straight from analyzeCapabilityCareer() (tombstone-aware evidence
    scope, no title/keyword inference). Learning progress + next step reuse
    getLearningPlanProgress() and findNextLearningPlanStep().)
  - life-character-sheet-ui.js (new — renders the snapshot into #life-character-sheet-root and
    owns the new Life view sub-navigation (Character Sheet ⇄ Timeline). Reads the Life Ledger
    runtime store, Learning Plan repository, and Capability profile ONCE per render; never
    writes to any of them. <progress> element for bounded plan progress; semantic headings;
    no color-only status; factual copy only — no scores, no advice, no red/yellow/green.)
  - life-character-sheet-model.test.js (new — 32 model tests: focus today/7-day counts &
    minutes, midnight/timezone/DST, learning active-plan selection + progress + next step,
    workout unknown-duration vs zero, meal date-only prep, capability explicit-evidence-only,
    coverage chaos A–F, Feed/Learning/Capability parity, revision & tombstone truth,
    order-independence, read-only, performance.)
  - tests/life-character-sheet-ui.spec.js (new — 10 Playwright tests: default-to-sheet, honest
    empty state with no faked zeros, real focus/learning render with bounded progress bar,
    imported-Workout "not updating automatically" coverage line, capability mirror,
    sub-nav keyboard operability, no-coaching-language scan, byte-level read-only proof,
    hostile-HTML escaping, aria-live.)
  - ZERO vs UNKNOWN: `liveIngestedTypes` (default focus_session_completed + plan_step_completed)
    controls when a domain may state a literal 0. Focus/Learning report a truthful 0 when live
    and empty; Workout/Meal/activity_logged report "Not connected to the Life Ledger yet" (or
    "loaded from an import · not updating automatically" when snapshot events exist) — an
    absent adapter is never rendered as behavioural zero.
changed:
  - index.html (#view-life restructured: adds .life-subnav with Character Sheet / Timeline
    buttons, #life-character-sheet-root mount, #life-feed-root now starts hidden. showView('life')
    now calls window.renderLifeView() (falls back to renderLifeFeed). New module <script> include.
    No 8th bottom-nav button — still 7 items.)
  - life-feed-ui.js (now resolves a reference timezone the same way the Character Sheet does —
    an explicit 'UTC' setting maps to 'Etc/UTC' — and passes it to buildLifeFeed so the two Life
    surfaces bucket "today" identically for the same events. No change to the feed model.)
  - style.css (appended .life-subnav + .lcs-* block — committed dark theme, matches existing
    tokens; <progress> styled for the plan bar.)
  - package.json (test script runs life-character-sheet-model.test.js; new
    test:life-character-sheet script; lint covers the two new modules.)
  - eslint.config.js (registers life-character-sheet-model.js + life-character-sheet-ui.js.)
  - tests/life-feed-ui.spec.js (openLife() now selects the Timeline sub-tab, since the Life
    view opens on the Character Sheet.)
verification: npm test (219 model/unit incl. 32 new), test:adapter-contracts, strict
  test:cross-repo-compat (no SKIPs, exit 0), lint (0 errors), Playwright 195 (life-character-sheet
  10 + life-feed 9 + smoke/learning-plan/career/plan), node --check, git diff --check,
  UTF-8/control-byte scan — all pass. Original main untouched.

## Phase 6 — Unified Life Feed V1: targeted review fixes (branch: feat/unified-life-feed-v1) — 2026-09-01
changed:
  - life-feed-model.js (BLOCKER 1 — revision/tombstone-aware raw dedupe. `buildLifeFeed` now
    resolves duplicate raw records that share an eventId into ONE deterministic current record
    BEFORE any display or tombstone decision, via `resolveCurrentRecords()`: highest valid
    `revision` wins regardless of input array order; records tied at the top revision must be
    equivalent (exact-duplicate case) or the event is reported as a `revision_conflict` skip;
    the winner then passes through the normal readable-guard + tombstone-exclusion checks, so a
    newer tombstoned revision correctly supersedes an older active one. Replaces the previous
    first-seen `seenEventIds` guard, which let output depend on array order and let a discarded
    tombstone fail to supersede an older active revision. No Ledger-store redesign; no mutation
    of input; comparison scoped to feed-relevant facts via a small `stableSerialize`.)
  - life-feed-ui.js (BLOCKER 2 — honest empty state: "Nothing here yet. Finish a learning step
    or a focus session and it shows up on your timeline." — no longer implies time logging /
    workouts / meals populate the feed today. BLOCKER 3 — reason-neutral skipped footnote:
    "N Ledger events could not be displayed." replaces "... not shown (unrecognized type)".
    The model still preserves detailed `reason` codes.)
  - index.html (BLOCKER 2 — honest Life tab subtitle: "Your timeline from the Life Ledger.
    Learning steps and focus sessions appear now; time, workouts and meals join as their
    integrations are connected.")
  - life-feed-model.test.js (+6 tests: rev1/rev2 order-independence with byte-equal output,
    newer-tombstone-supersedes-older-active in either order, older-active-never-wins,
    same-revision contradiction → conflict skip, no input mutation, per-skip reason codes)
  - tests/life-feed-ui.spec.js (empty-state test rewritten to assert honesty + absence of
    over-promised domains; new subtitle-honesty test; note explaining the skipped footnote is
    defensive-only and unreachable through the runtime store)
verification: npm test, test:adapter-contracts, strict test:cross-repo-compat (no SKIPs,
  exit 0), lint (0 errors), Playwright (life-feed 9, smoke + learning-plan 141, career + plan
  35), node --check, git diff --check, UTF-8/control-byte scan — all pass.

## Phase 6 — Unified Life Feed V1 (branch: feat/unified-life-feed-v1) — 2026-09-01
added:
  - life-feed-model.js (new — the canonical, UI-independent Unified Life Feed projection. Pure
    read over stored Life Ledger events: `buildLifeFeed(events, {now, referenceTimeZone})` →
    `{ items, days, counts, skipped, isEmpty }`, plus `filterLifeFeed(feed, domain)` and the
    exported `compareFeedItems` comparator. Domain mapping: activity_logged/focus_session_completed
    → Time, plan_step_completed → Learning, workout_completed → Workout,
    meal_prepared/meal_consumed → Meal. Ordering mirrors obsidian-life-ledger-renderer.js's
    sortEvents() exactly — occurredAt (instant) / occurredDate (date-only, a lexicographic prefix
    that sorts before the same day's timed events) as the primary key, recordedAt as a tiebreak
    ONLY when a date-only event is involved, then type + eventId. Never fabricates a time for a
    date-only meal_prepared, never assumes a weight unit, omits unknown durations rather than
    printing "unknown". Tombstoned events excluded; unsupported/unreadable events collected into
    `skipped[]` (never thrown, never reinterpreted). Intl.DateTimeFormat instances are cached per
    zone so a multi-thousand-event history builds in well under a second.)
  - life-feed-model.test.js (new — 30 tests: domain mapping, instant ordering, date-only handling,
    deterministic ties, tombstone exclusion, revision/current-fact, unknown duration, unknown
    workout unit, missing optional fields, unicode/HTML-like/long titles, unknown-event policy,
    Today/Yesterday grouping, filtering, empty feed, no-input-mutation, temporal chaos (midnight,
    multi-timezone, recordedAt≠occurredAt, DST boundary, equal start/end), the mixed-life chaos
    day, a 3000-event performance check, and Obsidian fact-parity.)
  - life-feed-ui.js (new — the Life tab renderer. Reads the runtime Life Ledger store once, builds
    the feed with a cheap event-signature cache, renders date-grouped scannable rows with domain
    filter chips + counts, domain-aware empty states, and an "N events not shown" footnote for
    unrecognized types. role="tablist" filters, aria-selected state, keyboard-operable chips,
    aria-live feed region, domain conveyed by text label + left border (not colour alone).
    Strictly read-only w.r.t. the Life Ledger, Meal, and Workout.)
  - tests/life-feed-ui.spec.js (new — 8 Playwright tests: empty state, mixed-life day render + order
    + domains through the product, filter subsetting + aria state, zero-match domain empty message,
    tombstone exclusion, hostile-HTML-is-text, read-only ledger after view/filter, keyboard filters.)
  - index.html (new `#nav-life` bottom-nav button + `#view-life` container with `#life-feed-root`;
    `showView('life')` calls `window.renderLifeFeed()`; `life-feed-ui.js` module script include)
  - style.css (appended `.life-feed-*` block — mobile-first compact rows, sticky day headers,
    filter chips, focus-visible outlines, per-domain left-border accents)
  - eslint.config.js / package.json (new module files added to lint + module-config lists; new
    `test:life-feed` script; `life-feed-model.test.js` added to `npm test`)
  - CODEMAP.md (new life-feed-model.js / life-feed-ui.js stubs + "HTML — Unified Life Feed View")
verification:
  - npm test — all suites pass (test.js 448, node:test groups incl. life-feed-model 30/30)
  - npm run test:adapter-contracts — pass
  - npm run test:cross-repo-compat (STRICT, MEAL_REPO_PATH + OPENGYM_REPO_PATH set) — all legs
    executed and passed, no SKIPs
  - npm run lint — 0 errors (pre-existing warnings only)
  - npx playwright test — smoke 64, learning-plan/career 85, plan 27, life-feed 8 — all pass
  - node --check on all new/changed JS + eslint.config.js; git diff --check clean;
    UTF-8/no-BOM/zero-control-byte scan clean on all changed files
notes:
  - The live app currently only writes plan_step_completed / focus_session_completed into the
    runtime Life Ledger (via learning-plan-ui.js). activity_logged / workout_completed /
    meal_prepared / meal_consumed have adapters + contracts but are not yet wired into the
    ChronaSense runtime store — that wiring is source-adapter integration work, out of Phase 6
    scope. The feed model + tests fully support and exercise all six types today.


## Workout → Life Ledger Adapter V1 — third targeted fix pass (branch: feat/workout-life-ledger-adapter-v1) — 2026-08-31
changed:
  - obsidian-life-ledger-renderer.js (the previous pass's renderer/core "field-for-field mirror" claim
    was incomplete: it did not cover the `startedAt`/`endedAt`/`durationMinutes` time-and-interval
    contract at all, so the renderer still accepted and rendered a workout_completed event with a
    missing `startedAt`/`endedAt`, `durationMinutes: 0`, an end before its start, or an `endedAt` that
    disagreed with the top-level `occurredAt` — all cases the shared core already rejected. Added an
    independent time-facts guard mirroring `life-ledger-core.js`'s `PAYLOAD_RULES.workout_completed`
    time/duration contract exactly (required valid ISO instants, positive-duration-or-omitted-with-
    zero-interval, occurredAt/endedAt agreement), and removed the `event.payload?.startedAt ||
    event.occurredAt` silent fallback from the rendered line — a missing/invalid workout timestamp now
    fails validation before any Markdown is generated, instead of rendering a fabricated time)
  - workout-life-ledger-adapter.js (fixed a genuine correctness defect, not merely a theoretical one:
    a 32-bit FNV-1a fingerprint collision — reproduced end-to-end through this adapter's own
    normalization pipeline — could cause a changed same-ID workout's `note` to be silently treated as
    an idempotent unchanged retry instead of an `immutable_workout_conflict`, discarding the incoming
    change without any conflict signal. Both places in the adapter that compare "is this the same
    workout" — the within-batch duplicate/conflict grouping in `normalizeWorkoutBackup()`, and the
    against-existing-stored-record check in `importWorkoutBackup()` — now compare the actual canonical
    factual serialization (`serializeLifeLedgerFacts()`) directly rather than trusting fingerprint
    equality as sufficient proof. The shared fingerprint algorithm in `life-ledger-core.js` itself is
    unchanged; this is scoped entirely to the workout adapter's own conflict/duplicate comparisons.
    `life-ledger-core.js`'s generic `upsertManyLifeLedgerEvents()` duplicate-physical-input check
    still compares by fingerprint only — that generic path is out of this bounded fix's scope and is
    called out as a remaining risk, not silently left undocumented)
  - docs/LIFE_LEDGER_CONTRACT.md (corrected the "Immutable-after-first-acceptance conflict policy"
    section, which previously described the comparison as fingerprint-based; it now documents the
    canonical-factual-content comparison and explicitly notes the fingerprint collision risk that
    motivated it. Expanded "Optional duration" to state the full time/interval contract explicitly and
    that both validators enforce it identically)
  - test.js and workout-life-ledger-adapter.test.js (expanded `WORKOUT_PARITY_FIXTURES` with 9 new
    time/interval cases — missing/invalid startedAt or endedAt, end before start, zero duration, a
    duration claimed against a zero interval, occurredAt/endedAt disagreement, and the valid
    unknown-duration case — all proven to reject/accept identically in both validators; added a
    verified real fingerprint-collision regression proving `immutable_workout_conflict` still fires,
    the original event/eventId/revision/note are preserved unchanged, no duplicate event is created,
    and a separate test confirming a true identical-facts retry still resolves to `unchanged`)
tests:
  - `npm run test:workout-adapter` — 33 passed
  - `npm test` — 471 passed (438 ChronaSense/core/export tests + 33 adapter tests)
blockers: none
deviations: same as the entries below — openGym remained read-only, deletion/restore remain
  unsupported, and no commit/push/merge/deploy/production write occurred in this fix pass either. The
  reviewer's own example note-value collision pair (`n1v5w5xb15ui35j` / `n1h9c8k30sht75r`) could not
  be reproduced against this repo's specific canonical fixture shape and was not used verbatim; an
  equivalent genuine collision (`n6vl8` / `nnpd6`, both hashing to `fnv1a32:9ce28ae5`) was found by
  direct search against this adapter's real serialization/hash output, independently re-verified
  end-to-end before being committed to the regression test, and proves the identical class of defect.

## Workout → Life Ledger Adapter V1 — second targeted fix pass (branch: feat/workout-life-ledger-adapter-v1) — 2026-08-31
changed:
  - life-ledger-core.js (the `workout_completed` payload shape validator is now a fully allowlisted
    schema, not a type-check that tolerates arbitrary extra keys: `program` and a top-level `sets`
    field are removed from the allowed payload keys and now rejected outright rather than passing
    through unchecked; `payload.source`, `exercises[]`, `exercises[].sets[]`, and
    `exercises[].prescription` each reject any key outside their documented allowlist;
    `payload.source.timezoneContext`/`weightUnitContext` reject extra nested keys, and a
    `weightUnitContext` of `{ authority: 'unknown', unit: 'lb' }` — a contradictory combination — is
    now rejected instead of silently accepted; `recordOrigin` and `completionBasis` are now enum-locked
    to the exact values the adapter produces instead of accepting any non-empty string, so an
    overclaiming value such as `definitely_native` or `cryptographically_verified` is rejected.
    Scoped entirely to `event.type === 'workout_completed'`; no other event type's validation changed)
  - obsidian-life-ledger-renderer.js (the renderer's independent workout_completed payload guard is
    now a field-for-field, allowlist-for-allowlist mirror of the core validator above — closing a
    semantic-drift gap where the renderer previously accepted payloads the core rejected: missing
    `exerciseId`, missing/invalid `mode` paired with an unchecked `sets` array, an empty `sets` array,
    out-of-range `rir`/`rpe`, an entirely unvalidated `prescription` object, and a `bodyWeight` with
    extra fields. `test.js`'s `WORKOUT_PARITY_FIXTURES` matrix now runs every fixture against both
    validators and asserts they agree, acting as an ongoing drift guard between the two independent
    copies)
  - workout-life-ledger-adapter.js (a fatal batch/context rejection — missing observation clock,
    invalid timezone/weight-unit assertion — now returns one `invalid` outcome per physical input
    record, once the physical record count is known from a confirmed `backup.workouts` array, instead
    of an empty `outcomes: []` that understated what was actually in the batch. A backup that isn't a
    well-formed object, or whose `.workouts` isn't an array, still returns `outcomes: []` since no
    coherent physical record set exists to enumerate in that case)
  - docs/LIFE_LEDGER_CONTRACT.md (documented the exact allowlisted `workout_completed` payload shape —
    per-mode set fields, prescription fields, the full `payload.source` enum/shape table — and the
    complete top-level `importWorkoutBackup()` status matrix, including fatal-context outcome
    accounting)
  - test.js and workout-life-ledger-adapter.test.js (added the shared core/renderer parity matrix and
    regression coverage for every case above, plus fatal-context outcome proofs for 3-record and
    0-record batches and re-confirmed all previously approved source-authority behaviors)
tests:
  - `npm run test:workout-adapter` — 30 passed
  - `npm test` — 468 passed (438 ChronaSense/core/export tests + 30 adapter tests)
  - `npx playwright test` — 176 passed
  - `node --check` on the adapter, adapter tests, core, runtime, transport, renderer, CLI export
    script, and `test.js` — passed
  - `git diff --check` — passed
  - control-byte/UTF-8 round-trip scan over every changed file — passed
  - ESLint — 0 errors; 19 pre-existing warnings outside the adapter/core/renderer
blockers: none
deviations: same as the entry below — openGym remained read-only, deletion/restore remain
  unsupported, and no commit/push/merge/deploy/production write occurred in this fix pass either.

## Workout → Life Ledger Adapter V1 — final consolidated fix pass (branch: feat/workout-life-ledger-adapter-v1) — 2026-08-31
changed:
  - workout-life-ledger-adapter.js (new deterministic openGym backup normalization/import boundary;
    first-valid immutable acceptance; explicit same-ID conflicts; stable ID mapping; source-compatible
    native/CSV fixtures; unknown duration; asserted timezone/optional weight-unit context; strength,
    timed, cardio, bw, topW, rating, note, PR, and prescription facts; record-level partial results;
    no inferred deletion or restore. Fix pass: bounded/control-character-safe text and identifier
    validation (workout/exercise name, exercise/routine/PR IDs, progression rule, note); malformed
    exercise-name values are now rejected instead of silently dropped; an explicit per-physical-record
    outcome — `accepted` / `duplicate` / `conflict` / `invalid` / `failed` — for every backup row, so
    identical duplicate rows are never silently collapsed without a trace; top-level `importWorkoutBackup()`
    `status` now also reflects individual ledger-upsert rejections, not only normalization/conflict
    counts; `iw`-prefixed records are now labeled `csv_import_path_compatible` with
    `confidence.basis: 'validated-supplied-backup-record'` instead of the overclaiming
    `csv_imported_history` / `validated-imported-history-record` labels)
  - life-ledger-core.js (allows `workout_completed` to omit duration only for equal start/end instants;
    removed the rejected generic source-snapshot watermark behavior. Fix pass: added a `workout_completed`-
    only deep payload shape validator — reachable through `validateLifeLedgerEvent`/`validateLifeLedgerEventDraft`
    for any caller, not only the adapter — so a hand-built or corrupted event with a wrong-typed
    `workoutName`/`exercises`/`bodyWeight`/`rating`/`note`/nested set no longer passes shared validation.
    Scoped to `event.type === 'workout_completed'` only; no other event type's validation changed)
  - obsidian-life-ledger-renderer.js (deterministic compact Workout section for mixed Ledger exports.
    Fix pass: added a self-contained `workout_completed` payload guard — mirroring the core validator's
    checks without importing it, keeping the renderer dependency-free — so a malformed workout event
    handed to the renderer directly throws an explicit error instead of producing a plausible-looking
    fabricated line such as `Workout **[object Object]** · 0 exercises`)
  - workout-life-ledger-adapter.test.js and test.js (source-compatible, adversarial, core-contract,
    mixed-renderer, hostile-input, retry, conflict, and fail-closed coverage, plus fix-pass regression
    coverage: malformed-payload rejection at the shared-validation and renderer layers, oversized/control-
    character text and identifier rejection, per-record duplicate/conflict outcome classification with
    reversed input order, forced ledger-upsert-rejection status proof, and a forged `iw`-prefixed record)
  - package.json and eslint.config.js (included the adapter in focused/full test and lint tooling)
  - CODEMAP.md (documented the adapter authority model and renderer support)
  - docs/LIFE_LEDGER_CONTRACT.md (rewrote the `workout_completed` section to document the actual
    reviewed V1 contract: stable source-owned identity, optional duration, the adapter-enforced
    immutable-after-first-acceptance conflict policy as a documented exception to the general revision
    rule, no `_ts` causal versioning, unit/timezone/observation-time assertion semantics, `payload.source`
    field meanings, `iw`-prefix provenance uncertainty, unsupported deletion/restore, and per-record
    malformed-input outcomes)
tests:
  - `npm run test:workout-adapter` — 27 passed
  - `npm test` — 464 passed (437 ChronaSense/core/export tests + 27 adapter tests)
  - `npx playwright test` — 176 passed
  - `node --check` on the adapter, adapter tests, core, runtime, transport, renderer, CLI export
    script, and `test.js` — passed
  - `git diff --check` — passed
  - ESLint — 0 errors; 19 pre-existing warnings outside the adapter/core/renderer
blockers: none
deviations: openGym remained read-only. Its backup supplies stable workout IDs, but no durable
  per-workout version or historical unit; global `_ts` and current `unit` are therefore not authority.
  Backup JSON cannot prove whether a structurally valid record was native, restored, or injected, so
  provenance says supplied backup plus validation rather than claiming native origin. Deletion/restore
  remain unsupported. No TASKS/status workflow file was changed because this was the user-directed
  Goal Mode milestone. No commit, push, merge, deploy, production/Firebase/Obsidian write, Meal change,
  openGym mutation, or real user-data import was performed.

## Capability/Career V1 reviewer fix packet — ready (branch: feat/capability-career-v1) — 2026-08-31
changed:
  - capability-career-analytics.js (filters current evidence to exclude future timestamps and
    unavailable/tombstoned Life Ledger references; treats active targets with no linked active
    skills as setup; prevents archived/paused project portfolio stalls and project next actions)
  - capability-career-model.js (repository/hydration validation now enforces the same string caps as
    constructors for names, titles, summaries, notes, references, and evidence fields)
  - capability-career-ui.js and capability-career.css (Life Ledger picker only offers live events,
    dashboard shows held-aside historical evidence, analytics receives full Ledger availability, and
    actionable projects can be explicitly marked portfolio-ready)
  - test.js and tests/capability-career-ui.spec.js (regressions for archived/paused projects,
    target-skill mapping, future evidence boundaries, Ledger tombstone/restore, portfolio-ready UI
    resolution, and oversized durable strings)
tests:
  - `npm test` — 424 passed, 0 failed
  - `npx playwright test tests/capability-career-ui.spec.js` — 8 passed
  - `npx playwright test tests/learning-plan-ui.spec.js` — 77 passed
  - `npm run test:smoke` — 176 passed
  - `npm run lint` — 0 errors; 19 pre-existing warnings outside Career files
  - `node --check capability-career-model.js capability-career-repository.js capability-career-import.js capability-career-analytics.js capability-career-ui.js test.js tests/capability-career-ui.spec.js` — passed
  - `git diff --check` — passed; only existing LF/CRLF normalization warnings on touched files
blockers: none
deviations: no TASKS.md status was changed because this was a bounded reviewer fix packet, not an
  active TASKS.md Codex task; no commit, push, merge, deploy, Firebase write, Obsidian write, or
  external data access was performed.

## Capability/Career V1 — milestone ready (branch: feat/capability-career-v1) — 2026-08-31
changed:
  - capability-career-model.js (new local profile schema, constructors, validation, archival, and
    mutation helpers for explicit skills, targets, projects, artifacts, and evidence)
  - capability-career-repository.js (new versioned localStorage repository at
    `ta3-capability-career-v1`, with read/write validation and corruption-safe errors)
  - capability-career-import.js (new strict JSON preview/import pipeline with name/title references,
    no caller-supplied durable IDs, and no partial persistence on invalid imports)
  - capability-career-analytics.js (new deterministic, non-LLM stall and next-action analysis over
    explicit evidence dimensions)
  - capability-career-ui.js and capability-career.css (new Career dashboard, progressive setup,
    import preview, Life Ledger evidence picker, project/proof/artifact flows, and mobile-safe
    styling)
  - index.html (wired the Career view, nav entry, stylesheet, module script, and render hook)
  - test.js and tests/capability-career-ui.spec.js (new model/repository/import/analytics unit
    coverage and browser workflow coverage)
  - package.json and eslint.config.js (included new Career modules in lint/test tooling)
  - CODEMAP.md, docs/ARCHITECTURE.md, docs/DECISIONS.md (documented the new Career module map,
    storage boundary, Life Ledger read-only evidence rule, and deterministic analytics rule)
tests:
  - `npm test` — 412 passed, 0 failed
  - `npm run lint` — 0 errors; 19 pre-existing warnings outside the Career files
  - `npx playwright test tests/capability-career-ui.spec.js` — 7 passed
  - `npx playwright test tests/learning-plan-ui.spec.js` — 77 passed
  - `npm run test:smoke` — 175 passed
  - `node --check capability-career-model.js capability-career-repository.js capability-career-import.js capability-career-analytics.js capability-career-ui.js` — passed
  - `git diff --check` — passed; only existing LF/CRLF normalization warnings on touched files
blockers: none
deviations: no TASKS.md status was changed because this was a bounded Goal Mode milestone, not an
  active TASKS.md Codex task; no commit, push, merge, deploy, Firebase write, or Obsidian write was
  performed.

## TASK-003 — approved, held for /merge (branch: task-003) — 2026-07-21
changed:
  - tools/Run-Codex-Build.ps1 (new `Get-TaskBlockText`/`Get-TaskDeclaredFiles` helpers; after the
    existing deny-list guard, computes changed files not declared by any tracked task and not a
    standard evidence file; writes a task-ID-tagged note to gitignored `.scope-note.txt` on
    mismatch, soft -- never blocks the build)
  - tools/Run-Claude-Review.ps1 (reads `.scope-note.txt`, uses it only if it names the task
    currently under review, always deletes it after reading; folds it into the Claude reviewer
    prompt as an explicit item to address in REVIEW.md)
  - .gitignore (added `.scope-note.txt`, same transient-handoff-file convention as
    `.last-phase-result.txt`)
tests: `[System.Management.Automation.Language.Parser]::ParseFile` on both changed files (pass);
  direct diff against Meal Prep's pre-port versions confirmed both files were functionally
  identical beforehand; fixture harness against the ported file/scope-parsing helpers, re-run
  against this app's own copy (8/8 assertions pass)
blockers: none
deviations: ported from the sibling Meal Prep app (its TASK-034/D-053), which built this first
  after comparing the shared AI Dev OS template against github.com/cathrynlavery/codex-build; no
  live end-to-end run in either app -- disclosed as unverified-live in TEST_REPORT.md
→ status set to `approved` in TASKS.md (red-zone automation surface, held for human /merge)

## TASK-002 — approved, held for /merge (branch: task-002) — 2026-07-21
changed:
  - tools/Generate-Digest.ps1 (builds the digest incrementally, stops before a safe char threshold,
    appends a "+N more" note instead of truncating the raw string)
  - tools/Dispatch-Commands.ps1 (stale-lock check now verifies the recorded PID is actually still
    running; lowered the still-running staleness wait from 2 hours to 45 min; sends a Telegram
    notice via the existing OUTBOX relay when it clears a stale lock instead of clearing silently)
tests: `[System.Management.Automation.Language.Parser]::ParseFile` on both files (pass); digest fix
  run against the real, live-failing planning/PROPOSALS.md (12 proposals) -- output 3911 chars,
  under Telegram's 4096 limit, all Approve/Park items kept; isolated 4-case fixture test of the
  stale-lock decision logic (dead PID, live+fresh, live+46min, live+44min-boundary), all pass
blockers: none
deviations: found live in the same session as TASK-001 -- a real Telegram digest-delivery failure
  ("message is too long") led to investigating why the queued TASK-001 /merge commands sat
  unprocessed, which led to discovering the hung-process/2-hour-stale-lock gap. The emergency
  DIGEST.md content regeneration already landed on main directly, ahead of this branch, since it's
  a data refresh rather than automation-surface code
→ status set to `approved` in TASKS.md (red-zone automation surface, held for human /merge)

## TASK-001 — approved, held for /merge (branch: task-001) — 2026-07-20
changed:
  - tools/Run-Codex-Build.ps1 (before auto-chaining a status:-review build into review, requires the
    build touched CHANGELOG.md or TEST_REPORT.md; blocks as a no-op with a clear note otherwise)
  - tools/Dispatch-Commands.ps1 (factored build/review classification into a shared
    Resolve-ReviewOutcome; added crashed-review-retry and no-op-retry cases; fixed a HELD-vs-APPROVED
    false-positive; added a pending-review-resume step to Invoke-Autopilot so plain /go resumes a
    stuck review; RETRYING vs NEEDS YOU summary wording)
tests: `[System.Management.Automation.Language.Parser]::ParseFile` on both files (pass); isolated
  fixture harness against Resolve-ReviewOutcome, extracted from this repo's own copy of the code (5
  cases / 9 assertions, all pass)
blockers: none
deviations: ported directly from the Meal Prep app (sibling project, sharing this exact
  tools/Dispatch-Commands.ps1 / tools/Run-Codex-Build.ps1 template) after that app found and fixed
  this bug live as its own TASK-032/D-051; full live end-to-end verification (a real crashed review,
  a real no-op retry) not attempted here either -- not safely reproducible without spawning real
  codex/claude CLI processes against a live branch
→ status set to `approved` in TASKS.md (red-zone automation surface, held for human /merge)

## [0.4.0] — 2026-04-19
### Added
- **Phone usage auto-tracking (Android)** — detects Instagram, YouTube, TikTok, Facebook, Twitter/X, Reddit, Snapchat, Pinterest, Netflix, Google Meet, Telegram, WhatsApp, Chrome and more via Android UsageStats API. Sessions logged automatically every 15 minutes.
- **Browser extension (Chrome/Edge)** — silent background tracker logs active browser tabs to your account. Supports YouTube, Reddit, LinkedIn, Notion, GitHub, Figma, Slack and more. Sign in with Google once, works for multiple users each with their own account.
- **URL scheme shortcuts** — `chronasense://start?task=X` starts the timer, `chronasense://quicklog?task=X&energy=Y` instantly logs a past block. Use with home screen launchers or Tasker.
- **PC Time auto-start** — timer starts automatically as "PC Time" when Edge/Chrome opens, so no time is lost before you set a task.
- **2-way full sync** — timer start/stop/task name, Away state, Settings, Reviews, and Weekly Plans all sync instantly across all devices via Firebase.
- **Edit buttons on entries** — pencil icon on Today timeline and Week all-entries list to edit past logs.
- **Unlogged hours card** — stacked bar below Top Activities showing unlogged time per day this week.
- **Timer block details** — shows start time, current time, and elapsed in h+m format.
- **Onboarding updated** — new steps covering phone tracking, browser extension, and URL shortcuts.

### Fixed
- Phone auto-logs skip time windows already covered by manual entries (manual always wins)
- Stop syncs correctly as full reset (not pause) across devices
- Away state syncs to other devices in real time
- Settings sync now applies all fields, not just timezone
- Reviews and weekly plans sync bidirectionally by timestamp

---

## [0.3.0] — 2026-04-09
### Added
- Pomodoro focus mode (25/5 default, adjustable work/break durations)
- Auto-logs work session on pomodoro completion
- Session dots showing completed pomodoros
- Deep work progress bar in focus mode
- Editable task input in focus mode (instead of showing today's intention)
- Current task label shown above timer when running
- Editable timeline entries — tap any entry to edit time, activity, energy

### Fixed
- Switch task button now skips "Still on" — opens form pre-filled with current task
- Focus mode "Switch task" calls correct function (no more duplicate log)
- Two timers conflicting when main timer + pomodoro both running
- End early break button broken (endBreak name collision with pomodoro)
- Untracked blocks removed — gap detection handles missed pings instead
- "YOU SAID" bar removed from ping modal (redundant with "Still on" button)
- Sync pill removed from header (always synced when signed in)

### Changed
- Week view day tabs redesigned to two-row layout with actual dates
- Elapsed time on ping modal shows actual block time, not hardcoded interval

### Renamed
- App renamed from "Time Audit" to "ChronaSense"
- New icon applied to all Android densities + splash screens

---

## [0.2.0] — 2026-04-08
### Added
- Google sign-in via Firebase Auth
- Break timer with auto-resume
- Gap detection — auto-detects unlogged time between entries
- Retro log (Past block) — log anything with custom start/end time
- Away stamper — mark gaps as Sleep, Commute, Break, Offline
- Recent activity chips in log modal
- Quick log redesigned as bottom sheet with chips and energy grid
- Activity colors — 32 curated palette + HSL golden-angle overflow
- Timeline bucketed in 30-min windows, expandable to micro detail
- Week view redesign — day detail, month view, energy split, top activities
- "YOU SAID" context bar in ping modal showing committed task
- Switch task mid-block — logs current, opens pre-commit for new task
- Capacitor Android setup with local notifications for background pings
- Settings tab black space fixed

---

## [0.1.0] — 2026-04-06
### Initial version
- Ping timer with adjustable interval (default 30 min)
- Log modal — activity, energy type, on-plan flag
- Firebase Realtime Database for persistence
- Today's timeline view
- Basic week view
- Settings tab
- Daily review — win, waste, tomorrow's focus
- Live cost tracker ($x drifting)

## Date-scoped ChronaSense Life Ledger read V1 — ready for review — 2026-09-07

- Added `readChronaSenseLifeLedgerForDate()` to the existing adapter. It validates the
  query date, delegates source selection to the injected existing date reader, and calls
  `normalizeChronaSenseEntries()` unchanged.
- Returns contract-valid drafts and existing rejection outcomes without creating durable
  event IDs or accessing a Ledger store, localStorage, Firebase, or Obsidian.
- Added 15 regression tests and included them in `npm test`; API usage and precise date,
  observation-context, error, and transport boundaries are documented in `CODEMAP.md`.
- Base: `059a5ce204a12ff1c425e635f491b677fd706f5c`; branch:
  `feat/date-scoped-life-ledger-export-v1`. Implementation left uncommitted for independent review.
- Scope follows the explicit user request; no unrelated TASKS status or Phase 5C machinery changed.

## Date-scoped ChronaSense export V1 — bounded review fixes — 2026-09-07

- Bound export selection and normalization to the same explicit validated `sourceTimezone`.
  `getEntriesForDate(date, { sourceTimezone })` overrides settings for that read; existing
  one-argument callers retain their behavior. Updated the required `www/storage.js` mirror.
- Missing/invalid export timezone now throws before source reading, even for empty dates;
  the existing normalizer, canonical drafts, identity, fingerprints and dedup remain unchanged.
- Added the exact Tokyo/Phoenix omitted-day regression and invalid-context cases. Replaced
  the misleading device fallback test with successful explicit-timezone export coverage.
  Added physical-split versus unsplit midnight coverage; the date suite now has 21 tests.
- Clarified source-record ownership versus clipped UI daily accounting in CODEMAP.
- Remains uncommitted for targeted re-review; no Meal/Workout or Phase 5C changes.

## Phase 6 — Daily Operating Loop V1 (branch: feat/daily-operating-loop-v1)

Added Today reusable routines, a compact editor, hybrid cues, deterministic daily identities, local persistence, manual correction, source completion matching, and calendar streak/count. Reused existing Learning and Focus; added bounded full-session hooks and local launch linkage. Updated browser/Capacitor runtime parity. Added focused model/browser tests and narrow documentation. No merge/deploy or external production writes. Execution contract: explicit user Phase 6 brief; legacy TASKS.md has no Phase 6 task and remains unchanged. Independent review required; see docs/DAILY_OPERATING_LOOP_V1.md and TEST_REPORT.md.


## Phase 6 — bounded independent-review fixes (feat/daily-operating-loop-v1)

Require strong Workout routine linkage and unique eligible facts, with agreeing
source/start dates; fail closed on unlinked or ambiguous evidence. Bind Learning
only from Next Step and retain the pin. Gate streak history on current occurrence
and enabled state. Preserve existing identity, Focus/manual/timezone/persistence
architecture. Add adversarial domain/browser regressions, update runtime mirrors,
and correct policy/friction/count documentation. See TEST_REPORT.md for green
regressions and docs/DAILY_OPERATING_LOOP_V1.md for final semantics. No push.


## Phase 6C — Guided Measurement Loop V1 (branch: feat/guided-measurement-loop-v1)

Today now leads with the next executable action and passes known task context into tracking/Focus.
Priorities and prepared empty days no longer trigger Morning Startup. Review saves independently
and links to Plan Tomorrow with draft preservation. Routine configuration is secondary; scheduled
Learning can start from Today and returns after its outcome decision. Auto-Review and sleep setup
popups are removed, sleep reminders are passive, and redundant success toasts are reduced.
Review includes unplanned tracked activity while retaining routine/priority intent matching.

Data/storage/source contracts and HUD controls are preserved. Tests and evidence are recorded in
TEST_REPORT.md. User-supplied Phase 6C contract supersedes the historical task-queue workflow;
TASKS.md is unchanged. Candidate intentionally left uncommitted/unpushed for independent review.


## Phase 6C — Bounded review fixes · 2026-09-09

Fixed the two independent-review blockers only: Review appends unplanned activity once after
the planned rows, and install eligibility is deferred/suppressed during auth, recovery,
execution and onboarding. The install gate also hides an already-visible banner and retains
the browser event for later use. Existing installation and iOS help remain supported.
Direct browser regressions cover uniqueness, outcome denominators, data preservation, real
install events, timer/Focus recovery, first-visit onboarding and deferred availability.
The approved architecture and low-severity visual hierarchy remain unchanged. No commit/push.


## Phase 6D — Today Surface Simplification V1 (uncommitted review candidate)

- Consolidated Today around Up Next, compact commitments, conditional Needs You, and So Far.
- Kept the Phase 6C action precedence and existing execution controls. Routine action discovery
  now uses model state and a shared identity-checked handler instead of rendered card buttons.
- Moved logging, timeline/corrections, wallet, and accountability behind intentional access.
- Respected Review's date-scoped unknown-time acknowledgement, including immediate attention
  refresh after Review save and configured sleep resolution.
- Preserved models, repositories, sync, Focus internals, and primary navigation; mirrored runtime files.
- Validation and A–AS milestone handoff: see the Phase 6D entry in TEST_REPORT.md.
- No TASKS.md status changed: this milestone was directly authorized by the user, outside the
  historical completed task queue. No commit, push, merge, deployment, or independent review performed.

## Phase 6D.1 - Today action visibility polish (uncommitted candidate)
changed:
  - style.css and www/style.css: Today-scoped primary, neutral secondary, and underlined tertiary treatments; hover, pressed, focus-visible and disabled states. No layout or application logic changes.
  - tests/today-simplification.spec.js: Phase 6D height-preservation baseline and idle/missing-time/focus-ring screenshots.
tests: 97 focused browser tests passed; runtime mirror and static checks passed.
blockers: none
deviations: explicit user brief is the contract; TASKS.md left unchanged. No commit or push.


## Phase 6E — Review Simplification V1 (branch: feat/review-simplification-v1)
changed:
  - index.html: compact factual summary, independent feeling/win, optional legacy fields,
    separate full analysis, bounded gap-editor return, explicit historical planning destination,
    no-save Close and primary Save reflection; remove active Reality Score and waste prefill.
  - insights.js: retain automatic attention analysis/caveat; move feeling into Review itself.
  - style.css: scoped compact Review disclosures, wrapping, 16px fields and reachable Save.
  - www/index.html, www/insights.js, www/style.css: generated runtime mirrors.
  - tests/review-simplification.spec.js: data, detour, sync, offline, chaos and responsive coverage.
  - tests/guided-measurement-loop.spec.js, tests/plan.spec.js, tests/plan-tomorrow-ui.spec.js:
    adapt presentation assertions to the intentional new labels/disclosures.
  - CODEMAP.md: describe Review entry points and bounded return behavior.
verification: see the Phase 6E entry in TEST_REPORT.md.
blockers: none.
deviations: direct user-approved Phase 6E request is the execution contract; no unrelated
TASKS.md status changed. Historical planning date semantics deliberately remain unchanged.
Candidate remains uncommitted and unpushed for one independent milestone review.


## Phase 6E — bounded keyboard focus rework
- Confirmed feeling activation removed the focused button by rebuilding its group.
- `setReviewFocusRating` now updates existing button pressed states and existing classes
  in place; `renderReviewFeeling` supplies stable button values. No styling, wording,
  layout, persistence, analytics, or other product semantics changed.
- Generated only the corresponding `www/index.html` mirror update.
- Added three actual keyboard selection/clear/Tab cases and historical mouse save/restore
  coverage. Review suite: 36 passed; directly relevant Review regressions: 14 passed.
- Candidate remains uncommitted and unpushed for targeted re-review.

## Evidence contract V1 - candidate (feat/evidence-contract-v1)
changed:
  - Added contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md as canonical semantic authority, with CODEMAP and Ledger confidence pointers.
  - currentEvidenceScope() excludes explicit scheduled_template Ledger assumptions from current capability proof; source/profile records remain intact.
  - Mirrored the two-line production guard in www/capability-career-analytics.js.
tests: two regression cases in test.js (three provenance variants and three positive capture variants); full npm test passes.
limits: no universal runtime fitness gate; Focus detection/repair and other documented deviations remain deferred. Existing capability outputs can change for schedule-backed mappings, with no new UI or user burden.
status: uncommitted candidate for independent review; TASKS.md unchanged because this is a direct user milestone, not a queued task.

## Evidence contract V1 - bounded notice review fix
changed:
  - renderExcludedEvidenceNotice() counts explicit unavailable/tombstoned reasons separately from schedule assumptions on the existing notice surface; runtime mirror updated.
  - Added six rendered-browser regression cases for zero, single/multiple schedule, unavailable, tombstoned and mixed exclusions.
unchanged: currentEvidenceScope(), evidence filtering, source/Ledger records and all later truth-fix milestones.
status: uncommitted and unpushed; required Medium finding addressed, pending targeted re-review.
deferred Low findings: explicit unloggedOk missingness wording; accounting boundaries versus sleep/wake/planning boundaries.

## TASK-006 — done (branch: task-006)
changed:
  - intelligence-read-model.js (176 loc; deterministic, read-only authoritative snapshot derivation)
  - intelligence-ui.js (109 loc; scoped source readers and fact/derived/unknown/pattern review UI)
  - intelligence-read-model.test.js (203 loc; invariant and boundary proofs)
  - tests/intelligence.spec.js (230 loc; production-browser, read-only and account-lifecycle proofs)
  - index.html (getIntelligenceAppContext, Intelligence mount/module, renderToday refresh; governed release 20261007-intelligence-v1)
  - storage.js (one resetIntelligenceForAccount call before PlanAuthority invalidation)
  - style.css (14 loc of scoped disclosure/row styles, existing palette and mobile wrapping)
  - scripts/runtime-mirror.mjs (1-line normalizeSpec reuse for versioned module physical paths); scripts/runtime-mirror.test.js (1 regression)
  - package.json / eslint.config.js (new model/test/runtime wiring); release assertions updated, old token retired, no gate relaxed
  - CODEMAP.md (Intelligence section); INTELLIGENCE_V1_HANDOFF.md (authority map, contracts, exact base, gates, limits and hotspots)
  - www/ (generated copies only: index, storage, styles, the 2 new runtime modules)
tests: intelligence-read-model.test.js (40 cases, all pass); tests/intelligence.spec.js (10 cases, all pass); complete browser gate 856/856 passed; npm test exit 0; local Firebase fence gate 94/94 passed; lint/parity/rules/diff checks pass
blockers: none. Existing Life Ledger cache has no account ownership proof: external workout/Learning routine completion visibly unevaluated; scoped manual and Focus facts supported. Appointment records have no completion authority: elapsed time stays unknown.
deviations: supporting 1-line runtime-mirror query/fragment fix was required for the independently pinned Intelligence model. Both release-token assertion files advanced with the governed token; no assertion weakened. Existing unrelated recurring-schedule editor flake passed unchanged in isolation and in the complete final gate.
self-review: adversarial Code Health + applicable QA AI checks pass; Would I ship this bounded read surface? yes. Hard Rules and source domain writes unchanged. Physical-device feel/render checks remain human verification.
release: no push, merge, integration, deployment, production mutation or write tool. The stale docs worktree remained unchanged.
→ status set to `review` in TASKS.md

## TASK-006 — INT-001 fix (branch: task-006, 2026-10-08)
previous-tip: b5ece25e573795cc8fc6d440638d2ed9d9f396b0
changed:
  - intelligence-read-model.js (3 functional lines in recent-pattern grouping: each unique eligible record contributes localPlanDate(startMs, account timezone), once)
  - intelligence-read-model.test.js (6 focused regressions: one 3-date interval, 2/3 independent dated records, same-date/cross-midnight, seven-date boundary, timezone and order)
  - tests/intelligence.spec.js (1 new browser regression retaining actual interval visibility; 3 cache-import fixture URLs advanced)
  - intelligence-ui.js / index.html (Intelligence-only cache URLs: 20261008-intelligence-int001; no rendering/architecture change)
  - www/ (generated index and 2 Intelligence module copies); INTELLIGENCE_V1_HANDOFF.md (targeted re-review evidence)
tests: focused model 46/46; focused browser 11/11; full Playwright 857/857, 0 failed; npm test exit 0 (2,016 node:test passes, 0 fails, 1 existing skip; legacy 455 passes); Firebase fence 94/94; lint / mirror / rules / diff checks pass
blockers: none
deviations: none. Existing helper reused; threshold, wording and seven-calendar-date window unchanged. No more specific source-owned date exists in normalized interval inputs; start attribution matches existing analytics. Other Intelligence derivations, interval attribution, domain writes and persistent data untouched.
self-review: bounded correction, no new date rule or input mutation, ID deduplication plus one date per source guarantees independent evidence; applicable Code Health and QA checks pass.
release: no deploy, production mutation, main refresh, rebase, push or merge. TASK-006 remains at review for targeted re-review.

## TASK-007 — local candidate; hosted CI blocked (branch: task-007, 2026-10-08)
changed:
  - tests/partner-view.spec.js — freeze UTC browser time at the reported Manila-midnight boundary and construct the scheduled auto-log interval on the publisher's current Manila date with `getDateInTZ()` / `tzParseTime()`; assertion and product code unchanged.
  - TASKS.md — recorded owner-direct TASK-007 and the external hosted-CI blocker.
tests:
  - focused scheduled auto-log test repeated 5 times: 5/5; complete Partner View browser suite: 15/15; Partner View and Shared Accountability model suites: 40/40.
  - npm test: exit 0; npm run test:smoke -- --workers=2: 857/857; npm run test:fence: 94/94; npm run check:www-parity and npm run check:firebase-rules: pass; git diff --check: clean.
investigation:
  - Public run 37811850639 confirms base 8193a90c6eddebf6d9392d5ba2ac27c00315182e, attempt 1, Ubuntu latest / Node 22, unit job passed, smoke job failed and ended 2026-10-08 17:02:34 UTC. Workflow and Playwright config set no retry and no timezone override. The recorded assertion expected "Scribe shift" in the current Partner View timeline; actual was empty.
  - At 17:02 UTC, the old `Date.now()-120m` start was 23:02 on the prior Asia/Manila date and `Date.now()-60m` end was 00:02 on the current date. `getTodayEntries()` keys by `tsStart`, so the fixture belonged to yesterday and was excluded. The test now seeds 00:02–00:42 within today's publisher date. This is test-fixture determinism; no Partner View semantics changed.
blockers:
  - GitHub's job-log download endpoint returned 403 "Must have admin rights to Repository"; the public annotation exposed only a generic process exit. `gh auth status` reports an invalid keyring token, and git reports no GitHub credentials. Could not verify the effective runner timezone from logs, trigger/push the candidate, or obtain a hosted green run.
deviations: hosted CI and complete hosted logs unavailable; all local CI-equivalent gates completed. The first six-worker full smoke attempt had 8 load-sensitive unrelated failures and the four-worker attempt had one unrelated planning-continuity failure; those failures passed serially, and the full two-worker run passed all 857 tests without retries or skips.
review: test-only diff is bounded and uses canonical date/time helpers; no Intelligence V1 or product files changed. Applicable AI QA checks and `git diff --check` pass. Coverage percentage not measured.
→ status set to `blocked` in TASKS.md

## TASK-008 — CI stability sweep candidate (branch: task-008, 2026-10-09)
changed:
  - tests/pair-accountability.spec.js — serve the app over a throwaway local http origin (same pattern as tests/wife-shared-accountability.spec.js) instead of `file://`; the creator-reload test now asserts the reloaded page sees the persisted pair code before resuming the watch. Assertions otherwise unchanged.
  - tests/wife-shared-accountability.spec.js — the unlink test now waits for Bob's own link teardown (`ta3-partner-uid` removed by clearPartnerLink, the same synchronous block that nulls partnerShared/partnerViewShared and re-renders the card) instead of a card-text condition; added `not.toContain('ALICE')` on the unlinked card. No product code changed.
  - TASKS.md — recorded owner-direct TASK-008 (on resumption; worktree + temporary diagnostic predated the entry, noted in context).
investigation:
  - Hosted run 37863426417 (e35ed20): pair-accountability.spec.js:253 hit the 30s test timeout at the post-reload `waitForFunction(_pendingPairClaim === 'bob')` (normally ~3s); wife-shared-accountability.spec.js:342 read a non-null partnerShared (Alice's full payload). Same unlink failure in run 36254429147. Both reproduced locally at 8 workers (pair 5/40 first run, rarer later; unlink 3–10 per 50).
  - Unlink: the partner card renders only `name · status`, never priority titles, so `!card.includes('Some priority')` was true before unlink started. Alice's removePair() deletes `pairs/<code>` after an un-awaited once() round-trip; Bob's watchPairCode listener then runs clearPartnerLink(). The test read partnerShared before that chain completed. Product teardown is correct (partnerShared is nulled together with the link); test synchronization was wrong.
  - Pair-claim: non-perturbing probes captured the stall with rAF firing, page visible, currentUser = alice, `_pairCodeRef` null, and `localStorage['ta3-pair-code']` null on the reloaded page while the old page still held it and the DB pair record was intact. A Storage.prototype recorder showed no removeItem/clear of that key by either page; the reloaded `file://` page started with zero localStorage keys (none of the old page's) and still read null 11s later. The guarded `if (localStorage.getItem('ta3-pair-code')) watchPairCode()` therefore silently skipped and the wait could never succeed. Harness defect (divergent `file://` storage between two pages of one context under load), not a product race; app JS never removed the key.
tests:
  - focused (both tests, 8 workers, --repeat-each=50 × 8 rounds): 800/800 (400 each), 0 failures; pre-fix the same configuration failed every round.
  - pair-accountability + wife-shared specs: 10/10. npm test: exit 0. npm run test:smoke -- --workers=2: 857/857. npm run test:fence: 94/94. check:www-parity: pass. git diff --check: clean.
deviations: a default-worker (6) local full smoke run had 6 load-sensitive failures in untouched specs (timeouts / Playwright "object not bound" connection error), the same class TASK-007 recorded; the full run at CI's 2 workers passed 857/857. Temporary tests/zz-diag.spec.js and in-place probes were investigation-only and are not committed.
release: no deploy, production mutation or merge.
→ status set to `review` in TASKS.md

## TASK-009 — Conversational Read V1 (branch: task-009-conversational-read-v1, 2026-10-09)
changed:
  - functions/src/ and functions/shared/ — extend the TASK-005 signed query pipeline with fixed Today, Plan, Item and Intelligence reads; preserve get_brain_dump, user-scoped data access, authoritative plan identity, frozen time and deterministic interpretation.
  - scripts/functions-shared.mjs — package byte-identical root domain models needed by the deployable Function.
  - functions/test/ and functions/README.md — add adversarial read tests and document the exact contract and known source gaps.
  - workers/chronasense-conversational-bridge/ — add the canonical thin read-only OAuth/MCP Worker with Access-sub owner binding, dedicated OAUTH_KV and matching Action API HMAC, plus Worker tests.
  - .github/workflows/ci.yml — require Worker tests in PR CI without any deployment.
  - TASKS.md and CONVERSATIONAL_READ_V1_HANDOFF.md — track the owner-direct milestone and strict-review handoff.
tests: see TASK-009 in TEST_REPORT.md.
deviations: no production deployment or mutation; real Access sub and service secrets remain deployment-phase configuration.
→ status set to `review` in TASKS.md after hosted CI passed; no merge or deployment.

## TASK-009 — CR-001..CR-004 targeted strict-review repair (branch: task-009-conversational-read-v1, 2026-10-09)
reviewed tip: `7ea76d611b6878de3ca65f13d34917c39ddd6047`; base remains `a32dae209d1a95a13d9df832a7177992cfff205a`.
changed:
  - CR-001: Function plan read invokes the shipped recovery-conflict projection before returning plan, Today, Intelligence or plan-item truth. Equal-authority divergent destinations now return typed `CONFLICT`, independent of record order.
  - CR-002: Function validates every present relocation revision after fenced-item merge and checks its day identity and source/destination references. Malformed and impossible claims return typed `CONFLICT`; valid moves, absent metadata, fenced precedence and tombstones retain their behavior.
  - CR-003: user-scoped RTDB collection reads have an inclusive 1 MiB source-byte cap during streaming, before JSON parse. Exceeding it returns `DOMAIN_LIMIT` for the complete read; the separate 64 KiB serialized response cap remains.
  - CR-004: Worker consent POST uses the existing inclusive 8,192-byte form bound before parsing, after Access verification. Token endpoint uses the same bounded reader; consent and read-only MCP behavior remain.
  - Focused adversarial tests and readme/handoff notes cover the four findings and limits.
tests: see the TASK-009 CR-001..CR-004 entry in TEST_REPORT.md. Draft PR #5 carries hosted CI for the pushed tip.
release: no deployment, production mutation or merge. TASK-009 remains `review`.

## TASK-009 — CR-002R relocation conflict repair (branch: task-009-conversational-read-v1, 2026-10-09)
reviewed tip: `9be724f38f46b36dd7b15a536d1321e2260e35e0`.
changed:
  - The existing Function relocation validator now compares normalized claims for each stable item ID at its highest sequence. Equal-sequence claims with different source or destination identities return typed `CONFLICT` before any read projection. A later valid sequence still supersedes lower claims; the canonical comparator and valid response shapes are unchanged.
  - Focused tests reproduce the reviewed contradiction in both record orders across Plan, Item, Today and Intelligence reads, then verify a later sequence wins. Existing same-identity, ordinary-item, fenced-child, tombstone and recovery-conflict cases remain in the suite.
tests: see TASK-009 CR-002R in TEST_REPORT.md. PR #5 carries the exact-tip hosted result.
release: no deployment, production mutation or merge. TASK-009 remains `review`.

## TASK-010 — Brain Dump conversational create (branch: task-010, 2026-10-12)
changed:
  - Brain Dump model and generated RTDB rules preserve and protect immutable action attribution for deterministic captures.
  - Action API adds one scoped, user-authorized create command with a private receipt, conditional domain create, exact readback, replay and unknown-outcome recovery.
  - Conversational Worker adds one Brain Dump create tool and explicit write-scope consent; five read tools remain available.
  - Root and www runtime mirrors, Function package, CODEMAP and contract notes reflect the new field and route.
tests: see TASK-010 in TEST_REPORT.md.
blockers: none; owner authorized the governed Brain Dump field/rules extension and limited V1 to this one write.
deviations: Daily Plan scheduling is excluded by owner decision; no production rollout.
→ status set to `review` in TASKS.md; no merge or deployment.

## TASK-010 — F1/F2/F3/F4 targeted strict-review repair (branch: task-010, 2026-10-12)
reviewed tip: `4647f6a9585bdec8d972f2b1528b02b1d7e33bf2`.
changed:
  - Worker `brain_dump_add` returns a typed unknown result with the exact same-action retry arguments for timeout, unreadable response, malformed response, backend unknown outcome and output-schema failure. The command timeout is 130 seconds against the Function's 120-second request cap; reads keep 10 seconds. Definite backend rejections stay definite.
  - Generated RTDB rules confine action-claim ID tokens to creating the matching marked Brain Dump capture. Normal owner writes retain their rules. Current Brain Dump clients preserve `creationActionId`; emulator and SDK regressions prove stale-client marker drops are denied without changing server truth, and the current client converges afterward.
  - Local Auth/RTDB emulator proof exercises real Admin `createCustomToken`, Auth exchange, verified ID-token claim and rules enforcement. `DECISIONS.md` records web/Android/rules/Function/Worker rollout order and the residual owner-read capability of an escaped action token; `CODEMAP.md` and package READMEs locate the contract and proof.
tests: see TASK-010 F1/F2/F3/F4 in TEST_REPORT.md.
blockers: none. Auth emulator does not prove production custom-token signature/IAM validation; production rollout remains separately gated.
deviations: no production deployment, data mutation, OAuth scope change, merge or push. Exactly one write tool and five TASK-009 read tools remain.
→ TASK-010 remains `status: review` for targeted re-review.

## TASK-014 — Normal Tracking HUD V1 (branch: task-014, 2026-10-14)
changed:
  - windows-hud-bridge.js projects ONE session: Focus first, else this device's normal tracking (read-only `getHudTrackingFields()` selector), else nothing. New `tracking-active` snapshot; every snapshot carries a title-free `sessionKey` and per-tab `claimedAt`. 1 s change-only selector poll, 4 s heartbeat, exactly one clear per session.
  - index.html: `getHudTrackingFields()` + `refreshHudTracking()`; one-line re-projection after `_startTimer()`, `resetTimer()`, `startBreak()` and the Away stop. storage.js: one read-only call at the end of `detachTimerAwayRuntime()` (sign-out / account switch). Governed release token moved to `20261014-task014-normal-tracking-hud-v1`.
  - windows-hud/ChronaSenseHud.ps1: accepts `tracking-active`; validates optional `claimedAt`/`sessionKey`; multi-tab arbitration (`Resolve-HudSnapshotUpdate`, 202 = superseded); TRACKING render with `Xm on task`; hide follows the session kind.
  - Docs: windows-hud/README.md (Normal tracking, schema, two tabs, known gaps), CODEMAP.md (bridge block, Timer functions), DECISIONS.md #39, TASK_014_HANDOFF.md.
tests: see TASK-014 in TEST_REPORT.md.
blockers: none. Finding H-1 (pre-existing Focus-echo → normal timer after a break ends in the overlay) documented with a bounded recommendation; not fixed (red-zone timer change outside the brief).
deviations: none from the brief. No Firebase schema/rules, Action API, Worker, OAuth or Function change; no push, merge or deploy.
→ status set to `review` in TASKS.md.


## TASK-017 — done (implementation only; branch: task-017; review-ready)
changed:
  - planning-continuity-ui.js: five-row paging, More actions, account/source-guarded session Undo through existing
    Plan Authority; stampStaleMutation and sameOnWire protect repeat ordering/wire equivalence (107 changed loc).
  - planning-continuity.css: scoped responsive hierarchy, 44px targets, two-line titles and readable metadata (27 loc).
  - index.html: governed generation and planning CSS URLs only; matching release assertions in
    personal-day-boundary-web-runtime.test.js / tests/calendar-native-plan-identity.spec.js.
  - tests/unfinished-ux.spec.js: 17 regressions; tests/planning-continuity.spec.js: disclosure/paging expectations.
  - www/index.html, www/planning-continuity-ui.js, www/planning-continuity.css: generated mirrors.
  - CODEMAP.md, TASKS.md, TEST_REPORT.md, TASK_017_HANDOFF.md, TASK_017_COMPLETION_DELETE_DESIGN.md: contract,
    evidence, separate historical-resolution design and exact file manifest. Independent source/design review PASS.
tests: npm test exit 0 (2190 Node passes + separate 455-case legacy harness, 0 failed, 1 existing opt-in skip);
  affected Playwright 154/154 including 17 new; final contrast-only layouts 3/3; lint 0 errors (48 baseline warnings);
  parity/rules/diff/static QA pass. See TEST_REPORT.md for environment retries and unverified scenarios.
blockers: no remaining UI implementation blocker; strict unseen-remote conflict protection and default live
  historical-source synchronization require separately authorized protected work. Historical Completed/Delete
  intentionally remain design-only, pending separate owner authorization.
deviations: owner screenshot unavailable; written feedback used. Full Playwright/emulator suites and physical
  devices not exercised. Only observed-state Undo safety is claimed under existing LWW. No integration/push/deploy.
→ status set to `review` in TASKS.md; stop at REVIEW-READY.

## TASK-018 — proposal checkpoint (branch: task-018)
changed:
  - TASK_018_UX_PROPOSAL.html / TASK_018_UX_PROPOSAL.md: isolated compact-row proposal and explicit pending completion-contract audit.
  - TASKS.md: record owner-direct scope and required proposal-acceptance gate; status remains codex.
tests: isolated proposal renderer passes three viewports, 22 synthetic tasks and simulated action states; see TEST_REPORT.md.
blockers: waiting for the owner-requested UX acceptance before production implementation; persistence contract audit pending.
deviations: none — no production code, model, rules, sync, www, deployment or live-data changes.
→ proposal only; final review-ready candidate and independent review pending.

## TASK-018 — approved Refined A implementation safety gate (branch: task-018)
changed:
  - TASKS.md: record current owner implementation authorization and blocked safety-gate result.
  - TASK_018_IMPLEMENTATION_SAFETY_GATE.md: exact all-store retention, old-client and cutover blockers;
    required contract, source consumers, evidence and explicitly unfulfilled implementation deliverables.
  - design/task-018/audit-completion-safety.mjs: offline synthetic reproduction of 18 current-contract observations,
    with integrity checks for all 14 released-client fixture files. Not a production completion implementation.
tests: 18 observations reproduced (gate BLOCKED); 116 existing focused baseline tests pass; rules/parity/diff checks pass.
blockers: old writers can erase an annotation; post-cutover ordinary legacy sources deny the write. Need a reviewed,
  proven server-enforced stable-identity retention/transition and compatibility protocol across all source stores,
  plus historical convergence and exact acknowledgements/conditional Undo. See safety-gate report.
deviations: stopped as owner required before production edits. No implementation SHA, real completion acceptance,
  production screenshots or full regression/emulator/device evidence. Existing unrelated dirty design files preserved.
  No new completion/delete behavior, production/rules/sync/live-data changes, merge, push or deployment.
→ status set to `blocked` in TASKS.md; independent review requested for exact local audit checkpoint, not an implementation.

## TASK-018 — completion durability contract and offline proof (branch: task-018)
changed:
  - TASK_018_COMPLETION_DURABILITY_CONTRACT.md: independent resolution-only records, stable source identity,
    dedicated backend room CAS, confirmed/unknown recovery and conditional Undo; owner architecture gate explicit.
  - design/task-018/contract/: four isolated proof/fixture/test modules; existing source validators and one
    14-file hash-pinned cf43080 release reused; no production imports or endpoint.
  - TASKS.md: record current owner contract-only instructions and proof delivery; implementation remains blocked.
tests: 46 isolated checks pass (35 deterministic + 11 real loopback RTDB emulator/SDK); 99 existing model tests pass.
blockers: owner must approve privileged-domain exception and bounded identity/size/priority/contention policy
  before production implementation; real authentication/IAM, app integration and release gates remain unproved.
deviations: none. Original audit and all mockups/uncommitted prototype edits preserved. Production/rules/backend
  and live data unchanged; no UI redesign, integration, push or deployment.
→ contract recommendation handed off for exact-checkpoint independent review; stop at OWNER APPROVAL GATE.

## TASK-018 — local completion implementation, review-ready (branch: task-018)
changed:
  - task-completion-model/repository/sync.js and functions/src/completion-api/domain.js: approved dedicated
    authenticated resolution facts, account/source/revision binding, bounded room ETag CAS, immutable receipts,
    confirmed readback, unknown recovery and conditional Undo. No original plan/history rewrite or task copy.
  - functions/index.js, rules builder/generated rules and functions shared generation: separate required-service-
    account export and direct-client resolution write denial. No deployed backend, rules, IAM or account writes.
  - plan-authority.js/rawStaleUnfinished and storage.js account seam: confirmed read-only Unfinished overlay,
    source/context invalidation, account-generation guards and teardown. Existing Action API/Brain Dump intact.
  - planning-continuity-ui.js/.css: approved Refined A five-row preview, searchable bounded backlog, anchored
    More/Done earlier, separate long-title access, 44px targets, honest pending/error/unknown feedback and Undo.
    Today's timeline check styling aligned without changing its completion callback.
  - index.html governed release wiring, generated www mirrors, test/lint wiring and focused completion tests;
    existing planning regressions follow approved controls while retaining history assertions. Shared smoke
    startup readiness and connected-control double-click harness corrections preserve/strengthen assertions.
  - CODEMAP.md, TASKS.md status and TASK_018_IMPLEMENTATION_HANDOFF.md: exact 45-file manifest, UI evidence,
    synthetic cost observations, failed-iteration disclosures, limitations and human/deployment holds.
tests: npm test: 2249/2250 node:test pass, 0 fail, 1 existing opt-in skip; legacy 455/455 pass. Full browser:
  940 pass + 7 unchanged expected failures, 0 unexpected/skip/flaky. Firebase fence: 151/151 pass, including
  14 completion emulator cases. New deterministic proofs 59/59, Worker 32/32 and local dry-run bundle pass;
  generated rules/shared/www parity pass; lint 0 errors/48 existing warnings. See TEST_REPORT.md and handoff.
blockers: none for local review handoff; exact-candidate independent verdict supplied separately. Integration,
  service-account/IAM/live-auth review, physical-device testing and real-use acceptance remain separate gates.
deviations: existing baseline autofill draft-clear race reproduced independently; only smoke setup waits for
  startup, production race not fixed. Double-click test avoids a detached ElementHandle and adds exact revision/
  sibling assertions. Three prior dirty design artifacts preserved and excluded. No merge/push/deployment.
→ status set to `review` in TASKS.md. REVIEW-READY ONLY; not done or authorized for integration.

## TASK-018 — completion monitoring delta (owner-direct staging preparation, branch: task-018-monitoring)
changed:
  - functions/src/completion-telemetry.js (new): per-request transport meter and sanitized structured event —
    outcome (CONFIRMED/REJECTED/UNKNOWN even under HTTP 200), allowlisted reason, CAS attempts, 412 conflicts,
    denials, reads, read/response byte buckets, latency, transport failure class, size-refusal flag, severity.
  - functions/src/completion-api.js: handler accepts optional `log`/`clock`, meters its transport and emits once
    per request. `execute`, `propose`, validation, response bodies and status codes are unchanged.
  - functions/src/completion-domain.js: `read` also returns received `bytes`; `readCompletionJson` unchanged.
  - functions/index.js: JSON log sink (`component: chronasense-completion-api`, Cloud Logging `severity`) and a
    class-only `completion-unavailable` event on the 503 path. Endpoint metadata unchanged.
tests: Node 22.23.3 focused completion/functions 291/291 (284 prior + 7 new), RTDB emulator 14/14, lint clean,
  rules/shared/www parity unchanged. No deployment, IAM, cloud, push or merge.

## TASK-018 — monitoring clarification (release candidate)
- `readBytes` buckets the SUM of bytes across all room reads in one request (resolution-key reads excluded); it is a
  read-amplification signal, not a room-size measure. Room-size refusal is reported only as `reason=ROOM_TOO_LARGE` /
  `sizeRefusal=true`. Cloud Logging lifts the JSON `severity` to LogEntry severity (observed in isolated staging).
- Isolated staging (separate project): API acceptance 53/53, browser acceptance 22/22 with zero production requests.
- Release hygiene: TASK-018 design prototypes, capture scripts and the interactive UX proposal (`design/task-018/`,
  `TASK_018_UX_PROPOSAL.html`) are not shipped (GitHub Pages serves the repository root). They are preserved on the
  local branch `task-018` at 07f77d4 (worktree `.worktrees/task-018`); historical references in TASK-018 docs point there.
- Fix (found in isolated staging): a fresh device locks its own browser zone (`ta3-tz`) and never adopts the account's
  `settings.timezone`, so every historical completion was refused with ACCOUNT_ZONE_CHANGED ("UTC" vs "Etc/UTC").
  Inspect now returns the account zone from the same snapshot; `complete()` uses it after its own refresh ("today"
  computed in it); a mismatching caller zone or a missing zone refuses locally. Server checks unchanged.
  Staging: browser acceptance 24/24 on the fix (fresh-device completion saved in the account zone).


## TASK-018 - done (branch: task-018-candidate; final-release Undo fix, 2026-10-21)
changed:
  - planning-continuity-ui.js / www mirror: runCompletionUndo resumes the existing pending task operation; Completed rows show Check status while uncertain. Receipt-read errors refuse before dispatch; cancelled-listener comments match the fail-closed contract (18 changed lines per runtime copy).
  - tests/task-completion.spec.js: two real-browser regressions preserve the same Undo operation across reload, for request failure before commit and acknowledgement loss after commit (57 changed lines).
tests: affected browser file 16/16; npm test 2260 pass / 0 fail / 1 known opt-in skip plus legacy harness 455/455; 95-file www parity, focused ESLint and git diff check pass.
blockers: none in local verification; exact-SHA hosted CI and independent review remain release gates.
deviations: none. Backend, rules, schema and synchronization unchanged; O3 remains deferred. No merge or publication.
-> status remains `review` in TASKS.md; owner release approval required.

## TASK-018 — performance remediation review checkpoint (branch: task-018-performance, 2026-10-21)
changed:
  - task-completion-sync.js: reuse listener-valid inspection; retain backend/post-inspect verification; consume scheduled refresh; coalesce Undo/resume; refuse new offline actions while preserving prior UNKNOWN commands.
  - planning-continuity-ui.js and www mirrors: immediate Saving feedback; reserve recovery controls for inactive pending commands; keep separate UNKNOWN visible.
  - sync/browser tests: source/zone races, request counts, coalescing, offline/UNKNOWN and normal-saving regressions; TASK_018_PERFORMANCE_REPORT.md and task phase record.
tests: npm test exit 0; sync 21/21; existing browser cases 16 pass plus new saving/offline cases pass after harness corrections. Added mixed pending/active recovery target regression. Final exact-head hosted CI/review results are in the private performance packet.
blockers: owner performance acceptance remains open; final CI/review must be observed before release consideration.
deviations: no deployment/merge, protected backend/rules/schema or O3 changes. Completion median 1344.5→955.1ms; Undo and p95 improvement not established.
→ status remains `review`; TASK-018 is not done.

## TASK-016 — failing regression checkpoint (branch: task-016, 2026-10-21)
base: verified main c2dd2262d875d18ab35265b2cb667a67b33be114 after documentation PR #10.
authorization: owner explicitly approved design Fix A/B/C and C1–C14 in this session; this supersedes
  the task's historical planning-only note. No TASK-016 merge/deploy or live data mutation authorized.
changed:
  - brain-dump-sync.test.js: preserved C1/C2 failing tests before any runtime fix.
tests: both targeted cases fail as intended: identical local/remote claim stays triaged rather than promoted.
  Existing focused baseline 164/164; full npm test exit 0; real emulator fence 151/151.
blockers: none; this commit intentionally preserves the reproduction, not a release candidate.
deviations: none. TASK-016 status codex; final candidate must undergo independent review and remain HELD.

## TASK-016 — review-ready (branch: task-016, 2026-10-21)
changed:
  - brain-dump-sync.js and www mirror: separate outstanding-claim observation on unchanged merges;
    once-per-binding first-hydration callback with room ownership and listener-token guards.
  - brain-dump-ui.js and www mirror: reuse reconciliation at initialization, online and visible return;
    share a foreground guard across both surfaces, clear it in finally, preserve separate UNKNOWN state;
    remove unsupported another-device explanations. No polling or protocol changes.
  - index.html and www mirror: advance the complete Brain Dump module group release token.
  - brain-dump-sync.test.js and tests/brain-dump-plan-tray.spec.js: C1–C14 regression coverage,
    actual module-order reloads, authoritative UNKNOWN recovery, held requests and two-tab races.
  - personal-day-boundary-web-runtime.test.js: matching strict release token; existing production UX
    pending case now waits for the actual UNKNOWN timeout rather than the new immediate busy row.
  - CODEMAP.md: current callbacks, initialization and guard lifetimes; TASKS.md: status only.
tests: npm test exit 0 (2,269 passed, 0 failed, 1 existing opt-in skip; legacy 455/455);
  full browser 970/970, Firebase fence 151/151, six-worker same-intent stress 480/480 and
  competing-intent orders 4/4. Six trigger/guard mutations killed in an isolated checkout.
  Lint 0 errors/48 existing warnings; 95-file www, rules/shared parity and diff checks pass.
self-review: SELF_REVIEW.md Code Health passes; would ship this scoped implementation: yes.
  QA.md AI checks pass for the changed scope; unchanged timer/logging hard rules and protected
  model/repository/promotion/Plan Authority/storage/backend/rules remain intact. Repository ownership
  rules take precedence over QA's generic requests to edit STATUS/planning/decision documents.
blockers: none for builder handoff; independent exact-SHA final verdict is recorded separately.
deviations: two ancillary test adjustments described above; no weakened assertion. Physical-device/APK
  acceptance is untested. Neutral contention feedback remains (tray 15/240, view 35/240); stuck claims
  and duplicates both 0/480. Cross-tab whole-envelope writes/shared locks remain out of scope.
→ status set to `review` in TASKS.md. REVIEW-READY / HELD; no TASK-016 merge, push or deployment.

## TASK-022 - implementation complete, QA BLOCKED (branch: task-022)
changed:
  - storage.js: startSync incoming nudges only; account/session receipts before cleanup, stale UID/generation/ref guards, bounded removal and observable rejection (23 additions / 5 removals, including receipt state).
  - scripts/firebase-rules-builder.mjs and generated firebase.rules.json: recipient individual-child delete-only grant; narrow existing partner grant against self-links; no unrelated rule change.
  - nudge-listener.test.js, nudge-test-support.js, nudge-rules-emulator.test.js: deterministic and real-SDK replay, lifecycle/account/session and authorization regressions.
  - firebase-rules.test.js, package.json, npm-test-wiring.test.js: nudge boundaries and mandatory suite wiring.
  - index.html, personal-day-boundary-web-runtime.test.js, tests/calendar-native-plan-identity.spec.js: governed generation/retired-token expectation only; generated www/index.html and www/storage.js parity.
  - TASK_022_HANDOFF.md and owner-direct TASK-022 entry: authority, verification, limits, independent assessment, hold and distinct future approvals.
tests: focused 35/35; fence 157/157; npm test 2275 Node passes/0 failures/1 existing opt-in skip, legacy455/455; lint0 errors/48 existing warnings; rules/parity/scope/whitespace pass.
blockers: full browser final969 expected/1 unexpected layout failure; focused editor repeat8/9 with unresolved Save submission; base editor10/10 pass, so baseline flakiness is not proven. Independent review finds no nudge must-fix but requires QA BLOCKED.
deviations: no release-ready handoff/commit due mandatory QA failures. Environmental disk/spawn/dependency/runner attempts retained in private evidence; no planning/layout repair, assertion weakening, push/merge/deployment/production or AI Dev OS action.
-> TASK-022 status set to `blocked` in TASKS.md; uncommitted worktree retained for the owner/Claude.

## TASK-023 — ready for review (branch: task-023)
changed:
  - planning-continuity-ui.js: editTask uses instant editor navigation (one option); smooth scrolling moved Save away before trusted input arrived. Planning persistence is unchanged.
  - tests/calendar-native-plan-identity.spec.js: genuine-pointer end-only regression; tests/unfinished-ux.spec.js: same-turn control selection/geometry with exact 12-control and 44px checks, removing a detached-element sampling race without weakening assertions.
  - index.html, personal-day-boundary-web-runtime.test.js and generated www mirrors: governed task-023 generation only beyond the single runtime correction.
  - TASKS.md: owner-direct TASK-023 contract/status; TASK_023_HANDOFF.md: causes, matched before/after evidence and release boundary. Original TASK-022 code/rules/worktree/evidence preserved.
tests: focused 18/18; full browser 971 expected outcomes (seven existing annotated expected failures), zero unexpected; npm 2275 Node passes/one existing opt-in skip plus legacy 455/455; fence 157/157; lint zero errors/48 existing warnings; parity/scope/preservation pass.
blockers: none for local review/release preparation; publication/integration/production rules/native acceptance remain separately held.
deviations: new isolated worktree moved to D: due C: disk pressure; exact local base only, no live pull/hosted/production claim. Timing-dependent reproductions and the rejected prototype are retained; no unexplained final failure is hidden.
→ status set to `review` in TASKS.md; independent exact-candidate assessment retained privately, not formal release approval.

## TASK-024 — local release preparation (branch: task-024)
changed:
  - TASKS.md: own owner-direct preparation entry/status; TASK_024_HANDOFF.md: exact reviewed input/review hashes, complete validation, source rollback baseline and remaining approvals.
  - CHANGELOG.md and TEST_REPORT.md: append-only preparation evidence. All implementation, tests, rules, package wiring and generated mirrors remain the exact reviewed TASK-022/023 input.
tests: retained combined candidate browser 971 expected/zero unexpected, focused 18/18, npm 2275 Node passes/one existing skip plus legacy 455/455, fence 157/157, lint zero errors/48 existing warnings. Fresh preparation tests 30/30; rules/mirror/preservation/scope/staged/whitespace/secret checks required before local commit.
blockers: none for bounded local preparation; publication, exact-head hosted checks/formal review, trusted integration/Pages release, production rules and acceptance remain held/unverified.
deviations: no full-suite rerun for identical reviewed code; read-only live main comparison replaces a pull into preserved existing worktrees. Local base/main 1f171a29b55819c7b96872234a1b095d1e80d48c.
→ status set to `review` in TASKS.md; one local commit only, no publication authority.

## TASK-025 — entry validation reliability (branch: task-025)
changed:
  - storage.js: validateEntry accepts the existing deterministic scheduled-template ID grammar and finite positive numeric IDs; all duration/other-field diagnostics remain. No entry mutation, producer or sync protocol changes.
  - entry-validation.test.js and tests/entry-validation.spec.js: actual-source producer/account/sync regressions and isolated real-page Firebase fixture; package.json adds the Node suite.
  - index.html/runtime-generation tests and generated www/index.html/www/storage.js: governed generation only beyond the validator correction; 95-file mirror preserved.
  - TASKS.md: own owner-direct entry/status; TASK_025_HANDOFF.md: causes, redacted sample limits, repetition/write evidence, unchanged zero-duration history and release limits.
tests: pre-fix corrected source fixture 17 pass/5 expected regression failures; after 22/22, focused Node 42/42, focused browser 1/1. npm 2297 Node passes/one existing opt-in skip plus legacy 455/455; lint zero errors/48 existing warnings. Full browser 972 expected outcomes (965 ordinary passes/seven existing annotated failures), zero unexpected. Rules generation/95-file mirror, whitespace and deterministic 13-path scope pass; 710 untouched base files preserved.
blockers: none for the scoped local correction; independent implementation review PASS/no must-fix, final exact-candidate assessment separately bound in private evidence. Genuine rounded-zero history remains diagnostic; duration policy/cleanup is outside this correction. No release approval is claimed.
deviations: no Firebase fence rerun for unchanged authorization paths; retained TASK-024 157/157 is identified as prior evidence. Initial spawn/fixture/tool errors are retained privately. No production entry access or unrelated repair.
→ local candidate only; no commit, push, merge, deployment or production change authorized/performed.
→ status set to `review` in TASKS.md.

## TASK-026 — zero-minute entries at their creation source (branch: task-026)
changed:
  - index.html: endBreak, saveRetroEntry, quickRetroLog. Positive intervals are stored as at least 1 minute with exact timestamps; empty or skewed intervals are never stored; a block ending at midnight is not split. The validator is unchanged.
  - entry-validation.test.js: the two TASK-025 tests describing the defect are inverted; 12 regressions added. Every other TASK-025 test is unchanged.
  - www/index.html: generated mirror. TASKS.md: own entry. TASK_026_HANDOFF.md: contract, determination, attribution limit.
tests: 22/8 before, 32/32 after; npm 2307 pass, 0 fail; lint 0 errors. Full browser: 0 of 4 runs green because of two flaky tests that also fail on the unchanged TASK-025 baseline.
blockers: full browser gate not green. See TASK_026_HANDOFF.md.
→ status set to `blocked` in TASKS.md.

## TASK-027 — browser QA stability (branch: task-027)
changed:
  - tests/brain-dump-plan-tray.spec.js: a second tab shares the context's mock-clock origin, as two real tabs share one device clock. C8 assertions unchanged.
  - tests/normal-tracking-hud.spec.js:287: waits for the exact tracking-active projection instead of racing the 1 s poll; adds an identity check on every post-break projection.
  - planning/ROADMAP.md: P1 backlog item for the Brain Dump cross-device clock-skew defect (owner-directed; not fixed here). TASK_027_HANDOFF.md; TASKS.md statuses.
tests: C8 before 21/96 failed, after 0/192; HUD race window before 12/12 failed, after 12/12 pass; mutant fails 3/3. Full browser 972/972 at 4 workers and 972/972 at 2 workers.
blockers: none. Independent review PASS-with-notes.
→ TASK-026 and TASK-027 set to `approved` (held; no merge).

## TASK-029 — two-user authentication for the conversational MCP bridge (branch: task-029, 2026-10-25)
base: origin/main `8057e2e`. Owner-direct. Staged only: no commit to main, no merge, no deploy.
preflight (read-only, no values printed): live Worker version `ebdbbd1c` (2026-10-14) is byte-identical to a local
  dry-run bundle of origin/main source; its bindings are the expected seven. Live Function `chronasenseactionapi-00007-mon`:
  identity.js, service-auth.js, action-api.js, user-scoped-rtdb.js, receipts.js, nonce-store.js and config.js are
  identical to origin/main. (origin/main also has the undeployed TASK-018 completion endpoint, which is unaffected.)
  The Worker and Function owner subjects are equal; the owner subject has Access-UUID shape; no second-user config exists.
changed:
  - functions/src/identity.js: `identityAllowlist()` — the owner pair plus an optional complete, distinct second pair.
    Half-set, colliding or malformed config refuses every call. `bindIdentity()` maps the signed subject to its own
    UID and room.
  - functions/index.js: params CHRONASENSE_SECOND_SUBJECT / CHRONASENSE_SECOND_FIREBASE_UID (default empty = owner only).
  - workers/.../src/mcp.js: `allowedSubjects(env)`. Every tool call requires the grant's userId to be allowlisted and
    to equal props.ownerSubject, then signs exactly that subject.
  - workers/.../src/index.js: /authorize admits allowlisted subs only; the grant userId and props come from that sub.
    The consent page names the signed-in person (Access email, display only).
  - workers/.../scripts/deploy.mjs: optional, validated, redacted CHRONASENSE_SECOND_SUBJECT (absent = removed).
  - Tests: workers test/two-user.test.js (9), functions test/two-user-identity.test.js (8), deploy-bindings (+1).
  - Docs: both READMEs, docs/CHRONASENSE_ACTION_API_V1.md §2 amendment, TASKS.md, REVIEW.md.
not done (owner approval required): identifying the second user's Access sub/Firebase UID, Access policy change,
  production params/vars, deploy.
tests: see TEST_REPORT.md "TASK-029".
→ TASK-029 `approved` (held, red-zone).

## TASK-029 continuation — verification, re-review and commit preparation (branch: task-029, 2026-10-25)
changed: TASK_029_HANDOFF.md (new): residual risks, read-only production config checks, the staged deployment sequence
  G0–G6 (backend then Worker; gcloud source-only update for the Function, matching the live revision's method), owner
  acceptance tests, and rollback R1/R2. No code change after the first review's fixes.
tests: see TEST_REPORT.md "TASK-029 continuation".
→ TASK-029 stays `approved` (held, red-zone). Committed on task-029 only; no merge, push, deploy, config or policy change.

## TASK-029 rollout — G2 backend owner-only (2026-10-25)
deployed: Function chronasenseActionApi -> chronasenseactionapi-00008-wur (gcloud source-only update from main f6f18a5;
  configuration unchanged; second-user mapping unset). Owner canary PASS. Worker, Access, KV and secrets untouched.
recorded: the owner confirmed the second /authorize Allow-policy email is the wife's (authorized early G4.1).
→ G2 complete. Next: G3 (Worker owner-only), separate approval required.

## TASK-029 rollout — G3 Worker owner-only (2026-10-26)
deployed: Worker e0a99bd6-7da4-46b1-91f4-1c3a247f94c9 (from main f6f18a5; bindings and values unchanged; no second
  subject). Owner canary PASS. Backend, Access, KV and secrets untouched.
→ G3 complete. Next: G4 identity preparation (read-only); G5 activation needs separate approval.

## TASK-029 rollout — G5/G6 and closure (2026-10-27)
deployed: backend chronasenseactionapi-00009-son (second-user mapping) and Worker
  d1dc8053-1b90-4066-8c5a-0588799a1d57 (CHRONASENSE_SECOND_SUBJECT). Both canaries PASS. G6 identity, OAuth and
  isolation PASS.
known issue: her get_today/get_intelligence -> CONFLICT malformed-commitments/entries (data compatibility, not
  TASK-029) -> TASK-032 (new, todo). planning/ROADMAP.md Known Issues updated.
→ TASK-029 closed.

## TASK-032 Fix 1 — date-only commitment time: absent == null (branch: task-032, 2026-10-27)
changed:
  - commitments-model.js: one condition, regenerated into functions/shared/ and www/ (byte-identical). Date-only
    commitments accept a missing time (Realtime Database prunes null); every other rule is unchanged.
  - Tests: commitments-model.test.js (+3), functions/test/conversational-read.test.js (+1). DECISIONS.md #40.
effect: date-only commitments no longer make the fail-closed get_today/get_intelligence return CONFLICT, and no longer
  vanish from other devices on sync.
→ TASK-032 `approved` (held, red-zone sync/validator). Not merged, not deployed. Her get_today still needs Fix 2.

## TASK-032 rollout and closure (2026-10-27)
merged: main f6f18a5..77651c6 (guarded fast-forward); CI and Pages green; live commitment model matches main.
deployed: backend chronasenseactionapi-00010-vud (gcloud source-only from 77651c6; only the revision changed). Worker,
  Access, KV, OAuth grants and secrets untouched. Owner canary PASS.
data: the second user's 2 invalid time entries (1 zero-length, 1 negative) soft-deleted with her approval: the app's
  tombstone shape, ETag-conditional, private backup outside the repo. Nothing else written.
accepted: two-account get_today and get_brain_dump PASS, user-scoped, no cross-account data. planning/ROADMAP.md
  Known Issue removed.
→ TASK-032 `done`.

## TASK-036 — conversational task completion on legacy plan targets (branch: task-036, 2026-10-27)
base: origin/main `0e04ebb`. Not merged, not deployed. Owner-direct; red zone (plan mutation) -> held at `approved`.
root cause: `get_today` routes an account that never ran the calendar cutover (DECISIONS #29) to its legacy plan
  `{ store: 'legacy', id: 'YYYY-MM-DD' }`, but every TASK-012 mutation accepted calendar targets only (Worker schema
  `store: 'calendar'`; envelope `plan-store-unsupported`). The second user's ChatGPT could read but not complete her
  tasks. The owner's account is calendar-activated and was unaffected.
changed:
  - functions/src/envelope.js: `plan_set_completion` alone accepts an exact legacy target (valid `YYYY-MM-DD`);
    operational stays `DOMAIN_LIMIT`; edit/move/delete unchanged (calendar only).
  - functions/src/plan-mutation-action.js: store-aware completion. Legacy array items: one CAS of `plans/<date>`
    replacing only that item (new `inPlaceRecord`, deliberately not `mergeDatePlans`); legacy `bdp1|` items: CAS of
    their `planFences` child. Revisions, receipts (`plannedTarget`/`effectiveTarget`/`authority` carry the store),
    intent and recovery unchanged. Legacy day ended at midnight or at any cutover -> `PAST_TARGET_IMMUTABLE`; no
    calendar origin freezing and no carryover exception for legacy. Calendar behaviour unchanged.
  - functions/src/plan-read.js: exposes `calendarActivated`.
  - functions/src/user-scoped-rtdb.js: `readLegacyPlanWithEtag`, `putLegacyPlanIfMatch`,
    `readLegacyPlanFenceItemWithEtag`, `putLegacyPlanFenceItemIfMatch`, pinned to `rooms/uid_<bound uid>/plans|planFences/<valid date>`,
    ordinary owner token, existing ETag only.
  - workers/chronasense-conversational-bridge/src/mcp.js: `plan_set_completion` input accepts the legacy target; its
    result target store is `calendar|legacy`; description updated.
  - tests: new functions/test/plan-legacy-completion.test.js (13); legacy store in plan-domain-support.js; adapter
    pinning test; Worker forged-argument cases updated (legacy completion now reaches the backend only when exact;
    legacy edit/move/delete and operational completion still refused) + legacy end-to-end regression.
  - DECISIONS.md #41; docs/CHRONASENSE_ACTION_API_V1.md; TASKS.md TASK-036.
not changed: firebase rules, index.html, www/, app runtime, production data.

## TASK-036 review rework (branch: task-036, 2026-10-27)
- functions/src/plan-read.js: `legacyDay(date)` — the date routed exactly as Plan Authority routes it; null when a
  Personal Day boundary owns it. Read paths unchanged.
- functions/src/plan-mutation-action.js: a legacy completion requires `legacyDay` (else NOT_FOUND) and uses its
  interval as the day's end (review M1, S2).
- functions/src/envelope.js: completion with any non-calendar, non-legacy store names both supported stores (N2).
- tests: M1 and S2 regressions (both red without the fix); firebase-rules.test.js targaryen proof of the legacy
  write shapes (S1). REVIEW.md entry; TASKS.md TASK-036 -> `approved` (held, red zone).

## TASK-038 — conversational rescheduling on legacy plan targets (branch: task-038, 2026-10-27)
base: origin/main `0d9ab8f`. Not committed, merged or deployed. Owner-direct; red zone (plan mutation) -> held at `approved`.
root cause: plan_move accepted calendar targets only, so an account that never cut over (the second user) could not
  move any task through ChatGPT.
changed:
  - functions/src/envelope.js: `moveTargets` — plan_move takes calendar->calendar (unchanged) or legacy->legacy; a mixed
    pair, `time`/`durationMinutes` on a legacy move -> DOMAIN_LIMIT before any receipt.
  - functions/src/plan-mutation-action.js: legacy move = same id live at the destination with the next
    relocationRevision + source tombstone (movedToDayId), both in ONE if-match PUT of `plans`, each record changed in
    place (`inPlaceDestination`: replace an earlier same-id copy, else append; absent record created as the app does).
    Source and destination must be Plan Authority legacy days (`legacyDay`) and not ended; cutover ends the source.
    Legacy items are not re-judged on move. A rules refusal of the legacy collection write -> CONFLICT
    `legacy-history-unwritable` (nothing written). Result/receipt destination carries the real store.
  - functions/src/user-scoped-rtdb.js: `readLegacyPlansWithEtag`, `putLegacyPlansIfMatch` pinned to
    `rooms/uid_<bound uid>/plans`, legacy date keys only, owner token, existing ETag only.
  - workers/chronasense-conversational-bridge/src/mcp.js: plan_move target/destination accept the exact legacy shape;
    result store calendar|legacy; description gives the approve-then-move-one-by-one-then-verify workflow and Undo.
  - tests: functions/test/plan-legacy-move.test.js (17); 3 mutation anchors; adapter pinning test; legacy collection in
    plan-domain-support.js; 4 real-RTDB-emulator tests; Worker forged cases + legacy end-to-end (move 2, verify, refuse
    mixed/retime, Undo).
  - DECISIONS.md #42; docs/CHRONASENSE_ACTION_API_V1.md; TASKS.md TASK-038.
not changed: firebase rules, index.html, www/, app runtime, production data, Worker/Function deployments.

## TASK-038 — production release G2/G3 (owner-approved, 2026-10-28)
deployed:
  - Function chronasenseActionApi: gcloud source-only from main ce24092 functions/ -> chronasenseactionapi-00012-rug
    (was 00011-vup); only the revision changed.
  - Worker chronasense-conversational-bridge: scripts/deploy.mjs from main ce24092 -> f8630fd7-7cac-4c9b-9b03-6ac0cce59ef6
    (was 4fbc58b6); 8 bindings identical by hash; OAuth grants unchanged.
not changed: Firebase rules, Cloudflare Access, OAuth grants, user data, app (Pages already on ce24092).
pending: G4 live two-account acceptance. Evidence: TEST_REPORT.md.

## TASK-038 — closure (2026-10-29)
  - G4 acceptance PASS on both accounts (calendar and legacy move to the next day); Undo optional by owner decision.
  - TASKS.md TASK-038 -> `done`; STATUS.md and planning/DONE.md updated. No code, rules, data or deployment change.



## TASK-039 — done (branch: task-039-release-integration)
changed:
  - Integrated 340 approved candidate paths onto current remote main ce24092; retained TASK032 commitment/owner isolation and latest legacy completion/rescheduling/desktop startup behavior. No git merge or main change.
  - index.html: pin unchanged commitments-model in the existing import map; unified generation and required mirror/token tests. Added real warm-cache upgrade regression with self-contained historical fixture.
  - TASK_039_RELEASE_INTEGRATION.md and own evidence/provenance/CI-review/compatibility/rollback packet; main's protected history/documents retained.
tests: browser 1027/1027; final Node 2392 passed + one existing diagnostic skip (legacy455/455); focused UI30/30, warm3/3, strict original seven21/21; final fence177/177; Worker44/44 +dry-run; independent backend86/86 +warm1/1 and full source/history audit PASS; lint0errors/48existing warnings; parity and9091 protected hashes across11trees PASS.
blockers: no local integration implementation blocker; hosted CI, formal exact-head/base review and separately authorized production compatibility/rollback capture/rules-first rollout remain.
deviations: remote main advanced during gates; preserved unchanged browser pass with98-runtime/94-static-dependency proof and reran complete affected backend gates. Setup/evidence housekeeping attempts retained; no weakened assertions/timeouts or production actions.
→ status set to `review` in TASKS.md


## TASK-039 — hosted CI blocker repair (branch: task-039-hosted-ci-repair)
changed:
  - .github/workflows/ci.yml: Java21 plus existing checksum-pinned RTDB provisioner before full smoke; separate runner prerequisites stay strict.
  - tests/daily-command-center.spec.js: three file-scoped reference-font fixture lines; all existing bodies/assertions/timeouts unchanged. No product/runtime/style/rules change.
  - Own hosted-repair evidence and report; exact pushed ddb6c6d preserved on draft PR20.
tests: Linux affected files102/102 (34cases x3), Windows visual3/3 and SDK21/21; full npmtest2392passed/1existing diagnostic skip, legacy455/455; runtime98/shared/rules parity pass. Hosted original testFAIL1019passed/2failed/6notrun; hosted fence177/177, Worker44/44 dry-run pass.
blockers: push exact local repair requires separate owner approval; new hosted green run and formal head/base binding remain; Claude Guardian Gauntlet NOT RUN/NOT PASSED (quota). Production NO-GO.
deviations: isolated local follow-up because hosted Linux exposed font-reference and missing-emulator setup issues; no assertion weakening, timeout increase, app fix, production action or additional phone testing. Failed setup attempts are not passes.
→ status remains review in TASKS.md; no merge/push of repair authorized.

## TASK-039 — final local release safety STOP (branch: task-039-final-local-safety)
changed:
  - Reconciled413 approved PR20 paths onto main a9e22af; retained current-main OAuth offline_access/consent and histories. Only CHANGELOG/TASKS/TEST_REPORT documentation conflicts; no executable conflict, git merge, main/PR update or gateway import.
  - release-safety/: pinned old public model fixtures/dependencies, bounded local rules/SDK observations and exact-source/evidence verification. Own TASK_039_FINAL_LOCAL_SAFETY.md and review artifacts; canonical rules/runtime remain approved PR20 bytes.
tests: Worker45/45 and no-upload bundle; root/www98/shared/rules parity;10/10 final emulator observation cases. Earlier unchanged application/engine/strict-seven/browser/backend/fence evidence reused. Focused independent exact-source review recorded in own packet; Guardian NOT RUN / NOT PASSED.
blockers: STOP6. Actual supported current description revert and old stale freshly stamped merge have identical owner/path/data/newData. Presence-only rules protect omissions but not all metadata/deletion; description freezing blocks supported edits/reindex bypass; timestamps do not establish before-image intent. No deployable non-gateway guard satisfies the unchanged write contract. Production NO-GO.
deviations: no product/runtime/rules redesign or gateway work; no push, merge, deployment, live access/write or phone testing. Ten observation passes prove the blocker, not release readiness. Setup/fixture failures retained separately.
→ own TASK-039 status blocked; checkpoint is source reconciliation plus reviewed STOP evidence only.

## TASK-039 — local stale-session contract proof (branch: task-039-stale-contract-proof)
changed:
  - stale-contract/: isolated revision/existence gate and immutable before-image adapter, real emulator/SDK positive and strict negative controls. Test-only rules; no production source changes.
  - TASK_039_STALE_CONTRACT.md and review-artifacts/task-039-stale-contract/: minimal direct-RTDB contract, required client/rules/API compatibility changes, exact local evidence and release limitations. Own owner-direct TASKS entry only.
tests: focused emulator26/26, zero failures/skips/cancellations; all original production/approved regression sources retained, prior source-bound evidence reused. No full suite or phone test.
blockers: production adapters, durable pending/conflict recovery, untouched operational preparation retention, API record-CAS/semantic revision compatibility and coordinated cutover are not implemented. Guardian NOT RUN / NOT PASSED. Production NO-GO.
deviations: none; gateway frozen, PR20 unchanged; no push, merge, deployment, live rules or production access.
→ own proof task status review; prior release-safety task remains blocked.

## TASK-039 — stale-write integration STOP (branch: task-039-stale-write-integration)
changed:
  - Own implementation task contract/status and TASK_039_STALE_WRITE_INTEGRATION.md; focused independent exact-source emulator evidence, source-preservation capture and concrete legacy-session rollout/forward-recovery policy.
  - No production source/rules/API/mirror/gateway change. Unwired helper prototype removed after the owner STOP condition was demonstrated.
tests: 8 strict emulator scenarios across both owners, zero failures/skips; root independently reran the harness. Current-base entry succeeds, stale/foreign/duplicate refused; actual Undo cursor publication can succeed while stale entry CAS fails. Atomic transport still leaves local cursor rewound/action consumed. Legacy owner timer grant remains open.
blockers: guarded entry-operation/timer-cursor acknowledgement/refusal/offline lifecycle is missing from the accepted record proof and would change the approved accounting lifecycle. Owner forbids that engine change in this scope. Integration incomplete; required integration gates not run. Guardian NOT RUN / NOT PASSED; production NO-GO.
deviations: STOP applied rather than silently broadening scope. No duration formula, device guard, approved UI or source protection changed; no push, PR update, merge, deployment, live access/write, gateway work or phone testing.
→ own TASK-039 implementation status blocked; c7951ad record proof and frozen PR20/gateway preserved.

## TASK-039 — local time-accounting acknowledgement proof (branch: task-039-time-ack-proof)
changed:
  - time-ack-proof/: isolated durable operation lifecycle and extracted unchanged Save/Undo/timer engine harness; test-only entry/timer rule variants, authenticated emulator transport, failure injection and fresh-process reload fixture. No application imports or production changes.
  - TASK_039_TIME_ACK_PROOF.md and own evidence: exact results, original eight-case rerun from pinned Git bytes, minimal implementation boundary and explicit UNKNOWN/barrier/browser-integration limitations. Own task status review; prior integration remains blocked.
tests: final35/35 focused lifecycle/engine/emulator cases; original8/8 failure observations reproduced, zero final failures/skips/cancellations. Earlier source-bound full evidence reused; no new full-suite/release PASS claimed.
blockers: future browser atomic persistence/multi-tab integration, complete timer-writer compatibility, pending/UNKNOWN availability and recovery policy approval; full client/rules/API integration and exact-source release gates remain. Guardian NOT RUN / NOT PASSED; production NO-GO.
deviations: none; no time-calculation/UI/rules/API/gateway change, PR update, push, merge, production access/deploy or phone test. Local proof establishes bounded feasibility, not unchanged unrestricted offline interaction.
→ own proof task status review.

## TASK-039 · integrate time acknowledgement lifecycle · 2026-10-28 America/Phoenix
branch: task-039-time-ack-integration (from 5e665bd); runtime-final e058383; local only.
changed: new time-ack.js (durable account-scoped Undo record, atomic REST PATCH, recover/retry/abandon/finalize under Web Lock); index.html acknowledged Undo, accounting barrier, #time-ack-status UI; storage.js buildTimerPublication (verbatim extraction), held-path deferral, connection hook, governed token 20261028-task039-time-ack-v1; style.css status bar; tests and www mirror; CODEMAP.
unchanged: time arithmetic, guards, heartbeat, restore order, firebase.rules.json, functions/, PR20, gateway.
evidence: TASK_039_TIME_ACK_INTEGRATION.md; review-artifacts/task-039-time-ack-integration/.

## TASK-039 — UNKNOWN cancellation proof; integration BLOCKED (branch: task-039-unknown-resolution)
changed:
  - unknown-recovery-proof/recovery.js (89 lines): local-only permanent original-operation cancellation rules,
    durable immutable resolution intent, authoritative account snapshot and conservative reconciliation candidate.
  - unknown-recovery-proof/recovery.test.js (259 lines): 29 real-emulator proof/counterexample cases, both
    synthetic accounts, including real >120s delivery and replay, lost replies, concurrency and offline recovery.
  - tests/time-ack-unknown-hazards.spec.js (128 lines): four real-SDK browser loss reproductions for first-read
    cross-tab and intentional crash-recovery logging, both accounts. A passing reproduction confirms a blocker.
  - TASK_039_UNKNOWN_RECOVERY.md and unknown-recovery-proof/RESULTS.json: exact mechanism, limits and one next approval.
tests: final cancellation proof 29/29; original lifecycle + prior proof 56/56; focused browser 11/11
  (7 unchanged regressions and 4 hazard confirmations); npm test 2392 passed/1 existing skip/0 failed,
  legacy 455/455; canonical rules builder, 99-file www parity, runtime byte preservation and diff check pass.
blockers: app integration unsafe until shared preparation/in-flight accounting writes and automatic/recovery
  mutations are protected. Existing 120-second abandon is not enforceable cancellation. Original UNKNOWN
  remains durable; no recovery UI or barrier release enabled.
deviations: proof-only boundary; no runtime/canonical rules/time-engine/backend changes. No broader stale-write
  work, push, PR update, merge, deployment, live data or phone testing. Guardian NOT RUN / NOT PASSED; production NO-GO.
→ own task status set to `blocked` in TASKS.md; local evidence retained for the next approval.

## TASK-039 — accounting hazard local candidate; compatibility STOP (branch: task-039-accounting-hazards)
changed:
  - time-ack.js / index.html: shared durable preparing barrier before agreement reads; timeout abandonment
    removed and hidden; keep-server resolution cannot fall through to original Undo replay.
  - index.html scheduled producer: unchanged calculation can return frozen occurrences; verbatim publication
    tail extracted as applyAutoTemplateEntries. Existing default behavior and timestamps preserved.
  - accounting-hazards/: connected LOCAL-only command journal/adapter/rules, immutable automatic events,
    permanent cancellation and authoritative reconciliation, process interruption and actual external-writer proofs.
  - Existing lifecycle/browser tests updated for the safe behavior; entry-validation VM extracts the helper;
    CODEMAP, governed token assertions and generated www mirror updated. Prior cancellation proof preserved.
tests: npm 2392 passed/1 existing skip/0 failed, legacy455/455; runtime browser114/114; local prevention26/26;
  emulator43/43 (includes4 boundary counterexamples), preserved cancellation29/29 including real125s; lint0
  errors/48 existing warnings; source-preservation, canonical rules builder, 99-file parity and diff check pass.
blockers: extension numeric entry keys / app e_ aliases and lossless legacy writer retention need an explicit
  compatibility contract. Local adapter remains unwired; unwrapped writers and partial-command recovery
  are not claimed safe. No complete application integration PASS and no production release approval.
deviations: objective5 STOP; no math redesign selected, no alias migration or winner inferred, no broader
  stale-write work, canonical rules/builder, PR20/gateway, push/merge/deploy/live data or phone testing.
→ own task status `blocked`; Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 — exact-source review repairs after 55aa1cd
changed: local journal checks accepted event receipts again under the account lock; local rules retain
  the proven existing-metadata validity predicate. No application runtime or canonical rule change.
tests: final local browser28/28 (new delayed-refresh two-tab race), emulator47/47 (new repeated-event and
  unknown-metadata controls). Existing npm/runtime-browser/cancellation evidence remains applicable.
blockers: unchanged — physical-key and independent writer retention compatibility; adapter remains unwired.
→ status remains `blocked`; Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 — independent exact-source handoff record
review: fac8dd00d9132171d42c03b103b73e749804811c approved for this BLOCKED local checkpoint;
  no remaining must-fix within the declared artifact scope. Full integration is not approved.
changed: review evidence and documents only; implementation/runtime/tests unchanged.
blockers and next approval: independent writer retention and physical-key compatibility, as recorded
  in TASK_039_ACCOUNTING_HAZARDS.md. Adapter stays unwired; canonical rules frozen.
→ status remains `blocked`; Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 — physical-key / legacy-writer local checkpoint (branch: task-039-physical-writer-closure)
changed:
  - Physical entry resolver, local binding rules and emulator/SDK prevention; contradictory sources retained UNKNOWN.
  - Extension full-intent outbox and producer interruption/account recovery; default sends held without proven physical fence.
  - Complete writer inventory and exact STOP boundary in TASK_039_PHYSICAL_WRITER_CLOSURE.md.
tests: focused88/88; entry/time provenance42/42; original strict seven7/7; affected browser27/28,
  scheduled target5/5 isolated repeats do not clear its failed original run. See PHYSICAL_RESULTS.json.
blockers: pre-ACK live cursor/Undo and async/multistore staging contract, unwired app physical routing,
  canonical/old writer incompatibility; scheduled-event browser failure remains unexplained.
deviations: stopped before materially broader writer integration as instructed. No app/Focus/Undo,
  time arithmetic, canonical production rules, gateway, PR, deployment or live/phone action.
→ own task status `blocked`; Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 — physical-writer independent exact-source review receipt
reviewed: 40e4ade0d7083a615e4b214938eb70aee6956cff; independent read-only review passes this
  bounded BLOCKED local handoff with no must-fix. Inventory completeness and STOP boundary confirmed.
changed: evidence only; implementation/test source unchanged. Scheduled-event failure remains open.
→ status remains `blocked`; Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 — done, local investigation/design only (branch: task-039-accounting-contract)
changed:
  - TASK_039_ACCOUNTING_CONTRACT.md: complete writer mapping, staged capture/seal/atomic local apply,
    exact retry/cancellation, dependencies, mandatory/optional scope, nine safety gates and one strategy.
  - accounting-hazards/scope-decision/: generated local diagnostic harness and durable synthetic evidence.
  - TASKS.md: owner's October 29 design-only contract; only this new entry moves to review.
tests: instrumented original scheduled cases9 passed/1 reproduced failure; controlled both-account
  abort-window/reload/exact-original-command cases2/2 passed (evidence-saving rerun2/2).
blockers: full accounting integration stays BLOCKED. Original Bob historical durability unproven;
  reproduced mechanism established with retained UNKNOWN for Alice and controlled Alice/Bob.
deviations: none. No runtime/original test/canonical rule/gateway/PR or production change.
  Full npm/browser suites not repeated for runtime-identical investigation/design.
→ own design entry status set to `review`; earlier entries unchanged. STOP, no implementation task.
Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 — blocked unified accounting integration (branch: task-039-unified-accounting)
changed:
  - Partial local coordinator, staged entry/timer/Undo/automatic/Break bridge, physical protocol and strict local rules; not packaged or release-ready.
  - TASK_039_ACCOUNTING_INTEGRATION.md contains consolidated source boundary, nine gate results and independent boundary verdict.
tests: 13 coordinator checks pass; 10 affected SDK/browser regressions pass; five local rule mutation controls pass; four G2 browser cases FAIL.
blockers: Existing Switch/Break cursor formulas violate time coverage; correcting credited intervals reaches owner's mathematics STOP. Independent reviewer concurs.
deviations: No integrated candidate or completion commit. Full npm/QA, remaining migration and packaging stopped; PR20/gateway/production preserved.
→ status set to `blocked` in TASKS.md

## TASK-039 — bounded pending-span correction (same unified project)
changed:
  - Preserved original dirty worktree/evidence in a hash-verified local archive before edits.
  - Switch uses the pending task anchor; accepted Break start/end establish work boundaries; seam merges cannot cross a committed Break transition.
  - Accepted PC-Time joins its cursor advance atomically; inconsistent older automatic children remain retained instead of shortening accepted time.
  - Both-account SDK interruption/retry/reload/ACK/Undo/device/history regressions and exact-source evidence added.
tests: Original four failures reproduced then pass. Full affected matrix50 pass; final affected automatic/scheduled subset8 pass (two new reversed-clock cases). All recorded intermediate failures retained.
blockers: Full unified integration/G1–G9 qualification remains incomplete; historical Bob uncertainty remains unresolved.
deviations: Bounded local milestone only, not an integrated release candidate; no production changes.

TASK-039 bounded correction review APPROVED exact source; all three review findings addressed. Same unified project continues; this local checkpoint carries no release approval.


## TASK-039 — local cancellation/hydration bridge checkpoint (same project)
changed:
  - Durable permanent cancellation and guarded Undo reconciliation; unreadable cache/heartbeat preservation.
  - Coherent authenticated hydration replaces listener mutations; newer peer generations survive late ACK.
  - Unknown compatibility facts captured before cache materialization; drain triggers coalesced without a completion-window gap.
tests: Coordinator24/24; SDK review-repair18/18; broader boundary batch36/36 before final drain cleanup; affected final-source SDK6/6. All failing baselines/repairs retained in integration-runtime-evidence.json.
review: Independent exact-source bounded bridge APPROVED, including24 independently run coordinator checks. Full candidate review NOT RUN.
blockers: Focus baseline0/2 fails; native/Focus/legacy/reconnect/extension migration, packaging and complete G1-G9 qualification remain. Historical Bob uncertainty retained.
deviations: Local incremental checkpoint only; no integrated-candidate or completion claim. Task remains codex. No production/PR20/gateway changes.


## TASK-039 — reviewed local Focus integration checkpoint (same project)
changed:
  - Focus entry/phase/timer/checkpoint writers use the unified coordinator and detached reducers.
  - Original callback-counted source continuation and restore timestamps survive pending ACK; UI/cache waits for local receipt.
  - Routine/Learning callbacks have durable versioned effects/receipts; conditional callers await accounting acceptance.
  - Failed quota/readback capture freezes original event/configuration per owner/device; terminal decisions fence restore.
tests:31 coordinator checks pass independently.28 distinct Focus SDK cases covered across recorded runs:26 valid broader-batch cases plus2 corrected post-write readback cases. Timing0/4 and independent-review0/4 failure baselines preserved.
review: Independent exact-source bounded Focus APPROVED; full integrated candidate review NOT RUN.
blockers: Native, replay/legacy, extension, full gate qualification and packaging remain; historical Bob uncertainty retained.
deviations: Local incremental checkpoint only; not an integrated release candidate. No production/PR20/gateway changes. Task remains codex.


## TASK-039 — reviewed local native integration checkpoint (same project)
changed:
  - Unified coordinator retains owned source requests and immutable unprocessed results before processing.
  - Native entry publication and account/device watermark commit together; open foreground continuation survives windows/reload.
  - Query failures, capture/readback errors, detached results and malformed native source bytes remain retained.
  - Legacy watermark remains unproven/unchanged; original pairing/rounding/IDs/timestamps, Undo and tombstones preserved.
tests:35 coordinator checks; final exact-source SDK38/38 (32 native plus4 pending-span and2 Focus timing). Initial startup/interruption/schema failures and repairs retained in the consolidated evidence.
review: Independent bounded native APPROVED;35 units and8 schema probes independently pass. Full candidate review NOT RUN.
blockers: Storage/reconnect/legacy/unbound/extension, complete G1-G9 and packaging remain; historical Bob uncertainty retained.
deviations: Local checkpoint only, not an integrated release candidate. Task remains codex. No production/PR20/gateway changes.

## TASK-039 — local storage/source milestone (branch: task-039-unified-accounting)
changed:
  - storage.js/index.html: coherent bootstrap/reconnect/legacy read model, no fallback accounting SDK writes; exact original legacy bytes retained.
  - accounting-command.js/focus-mode.js: page-held capture recovery, once-only read receipts, validated local frames and exact causal Focus continuation fences.
  - time-ack.js/tests: all-path legacy acknowledgement only; historical rules pinned separately from current strict refusal proofs.
tests: actual-source SDK/emulator188/188; coordinator46/46 independently rerun; historical legacy lifecycle28/28 plus current strict refusal2/2. Full npm/remaining project gates pending.
blockers: historical Bob uncertainty retained; full G1-G9/extension/MV3/packaging/final review incomplete; Guardian NOT RUN / NOT PASSED; production NO-GO.
deviations: none; this is one bounded reviewed checkpoint within the owner-authorized coordinated project, not a completed release.
→ TASKS.md remains `codex` for remaining authorized milestones.


## TASK-039 — reviewed local extension milestone and thread checkpoint (same project)
changed:
  - browser-extension/pending-writes.js: immutable capture/readback before import, owned causal ordering, sealed command validation and exact conditional/alias transport.
  - browser-extension/background.js: persistent device identity, attachment-fenced auth cache/refresh, separate short credential lock and visible retained-operation status.
  - Affected tests, actual MV3 isolated-profile process-kill/version-upgrade plus real app SDK Delete/Undo harness, consolidated evidence and resume boundary.
tests: final affected65/65; canonical faults23/23 included therein; actual MV3 both accounts2/2. Prior app188/188 frozen evidence remains valid; no app runtime change in this milestone.
review: Independent exact-source bounded extension PASS; inspected current reports and decoded matching-source MV3 attachments. Full integrated review not completed.
blockers: all full G1-G9 remain NOT PASSED; historical Bob safety unresolved; historical-code upgrade/full killpoints/writer census/effects/full suites/packaging remain.
deviations: none. Owner requested finish milestone and move to another thread; same authorized project remains codex. No push/merge/deploy/production/phone/PR20/gateway changes. Guardian NOT RUN / NOT PASSED; production NO-GO.
## TASK-039 resumed local milestones — blocked (2026-10-30, task-039-unified-accounting)

changed:
  - Extension delayed-ACK attachment guards, original revision provenance validation, timezone generation fencing and visible generic unbound retention.
  - Native timer scheduling projects the canonical committed frame; original endpoint/quiet lineage and owner guards survive interrupted Start/Stop and provider readiness.
  - Added extension process-kill/historical MV3 and actual SDK writer/native/offline-retention qualification; preserved every failed run.
  - Local 101-file generated www closure, governed generation 20261030-task039-unified-accounting-v1 and extension1.1. Exact resolver packaging exception follows DECISIONS D-002; other extension files remain excluded.
  - Current staged browser/rules fixtures preserve original acceptance assertions and local publication audit; CODEMAP and consolidated integration evidence updated.
tests: isolated174 pass; MV3 4/4; writer subset20/20; native/notification29/29; full SDK213/214 with repaired Focus case covered by final6/6 targeted checks; current mutation/historical boundary47/47; owner audit26/26; parity101. These are bounded runs, not one combined unique-case total.
blockers: Original F1–F3 require offline committed Start (and F2 offline log); contract C5 forbids committed effects before ACK. F4–F7 pass unchanged, F1–F3 fail. Independent review confirms acceptance conflict. Latest npm fails32 legacy async-extraction fixtures; later commands unrun. Full G1–G9 not passed; historical Bob remains unresolved.
deviations: Necessary exact-path runtime packager change flagged under canonical D-002. No backend/sw/Android changes or production capability activation.
→ status set to `blocked` in TASKS.md. Work remains uncommitted; no push/merge/deploy/production access/phone testing. Guardian NOT RUN / NOT PASSED; production NO-GO.
## TASK-039 — O1 blocked local checkpoint (branch: task-039-unified-accounting)
changed:
  - Recorded the owner's approved O1 C2/C5 amendment without erasing the original acceptance evidence.
  - accounting-command.js and index.html ordinary accounting helpers retain provisional Start/Stop/
    recovery, heartbeat observations, original causal facts and exact ACK-only confirmed accounting.
  - storage.js clears only volatile provisional presentation on account rebinding. Existing backend,
    Android, HUD and service-worker architecture remain unchanged; production capability stays refused.
  - Versioned F1-O1–F3-O1 and safety regressions added; original F1–F3/Focus assertions preserved.
  - Separate async/domain/historical fixture maintenance33/33, governed generation/lint wiring and
    standard www101 closure recorded. New local Focus boundary harness preserves old expectations.
tests: frozen real-SDK251 passed9 failed; F1-O1/F2-O1/F3-O1 each2/2 pass. npm test exit0; isolated
  accounting/extension/rules/historical252/252; MV3 lifecycle4/4. Independent focused96/96.
blockers: new original-Focus acceptance/authority decision outside O1; six SDK assertion failures,
  three browser evaluation errors, unreadable/obscured provisional panel, orphaned _startTimer tail,
  incomplete full G1–G9 and historical Bob uncertainty. Exact-source review NOT APPROVED.
deviations: package.json lint wiring is a necessary small dependency touch under D-002, documented
  for review. Historical fixture checks are explicitly scoped, never substituted for current safety.
No commit/release candidate. TASKS stays blocked. No push/merge/deploy/production access or phone test.
Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 — Focus authority V1 local checkpoint (branch: task-039-unified-accounting)
changed:
  - TASK_039_ACCOUNTING_CONTRACT.md and active TASKS.md entry: approved bounded authority amendment.
  - index.html: exact raw Focus retention, shared session validation, transient read handling,
    stacked provisional/status panels and unreachable _startTimer tail removal.
  - focus-mode.js: protected retained cache, confirmed/provisional/unproven status and proven producer restore.
  - accounting-command.js: typed storage-read access failures, preserving existing source and retry protections.
  - tests/accounting-focus-authority-v1.spec.js:48 versioned real-SDK/visual cases; original Focus tests unchanged.
  - tests/accounting-staged-effects.spec.js: retain single Learning/Stop Promise and assert original outcome.
  - governed generation fixture, CODEMAP and generated www mirrors updated; consolidated evidence appended.
tests: frozen accounting/Focus SDK308/308; npm test PASS; independent final69/69; focused evidence retained.
blockers: full TASK-039 G1–G9 matrices, historical Bob uncertainty and installed-writer/cutover gates remain.
deviations: no new architecture/project, security/accounting exception or release action. Bob original Learning
  protocol cause remains inferred; reproduced Alice Learning/Bob Switch errors are CDP Promise collection.
→ unified status remains `blocked`; bounded amendment independently APPROVED. Release NO-GO;
  Guardian NOT RUN / NOT PASSED. Changes preserved locally without a new commit.

## TASK-039 - owner-authorized preservation checkpoint (2026-10-31)
Verified all104 frozen source/test/rules hashes against the independent Focus V1 review.
Preserve coordinated local implementation, original failures, versioned tests and evidence in one
local checkpoint before qualification audit. This is not a production or completed G1-G9 commit.
No push/merge/deploy; Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 - bounded qualification handoff checkpoint (2026-11-01)
changed:
  - accounting-hazards/evidence/qualification-closure-20261031/: G1-G9 ledger, interrupted full-run record, final source/artifact manifests, preserved original and targeted evidence, independent exact-source review.
  - TASK_039_ACCOUNTING_INTEGRATION.md: final bounded gate disposition and local handoff state.
  - TASKS.md: TASK-039 set to `blocked` with incomplete-suite and external evidence blockers.
tests: npm test exit0; focused qualification evidence recorded in the ledger. Required 442-case integrated SDK run stalled and was interrupted; no aggregate result is claimed.
blockers: G7 historical Bob scheduled uncertainty; G8 installed-writer/queue census and cutover; G9 full integrated run incomplete, Guardian NOT RUN / NOT PASSED, phone unrun.
deviations: final handoff only; no push, merge, deployment, production access, live rule change or phone test.
→ TASK-039 status set to `blocked`; production remains NO-GO.

## TASK-039 — local integrated qualification checkpoint (2026-11-01)
changed:
  - TASK_039_ACCOUNTING_INTEGRATION.md: appended completed-shard findings and reconciled gate disposition.
  - accounting-hazards/evidence/qualification-shards-20261101/: deterministic shard runner, complete retained reports, focused diagnostics, G1-G9 reconciliation and prepared G8 read-only census plan.
tests: 442 mandatory integrated cases across 21 shards: 440 passed, 2 failed, 0 skipped/timeouts/flaky. Exact frozen manifest checked before each shard. Focused repeats: Bob G3 3/3 + 10/10 pass after aggregate failure; Alice pending-Break rename-save 2/3 failed with context-destruction symptom.
blockers: G3 intermittent case unresolved; G7 historical Bob Scheduled uncertainty; G8 census NOT RUN; G9 two integrated failures and independent review pending. Guardian NOT RUN / NOT PASSED; phone unrun; production NO-GO.
deviations: no runtime/source changes; G8 plan prepared but not executed. Earlier unsharded stall cause and repeat failure causes remain unproven.
→ TASK-039 remains `blocked`.

### TASK-039 - Intermittent-failure diagnostics (November 1, 2026)
changed: added accounting-hazards/evidence/intermittent-diagnostics-20261101/ (test-side harness, reports, proposed patch). No runtime, frozen spec or preserved evidence file changed.
classification: Bob G3 test collision with low-severity app UI defect (800ms autofill clear). Alice Playwright/Chromium evaluate reply loss, trigger unknown. Neither shows an accounting defect.
blockers: frozen specs unpatched; integrated rerun not run; G7 uncertainty and G8 census unchanged. Guardian NOT RUN / NOT PASSED; production NO-GO.

### TASK-039 - Generation-2 integrated qualification (November 1, 2026)
manifest: 8e3b1308f8726adff9af907289ec2db920a0fe0f50004eb8be9fb71ac069c6c7; 101 runtime files unchanged from the prior freeze, 706 verification files, 3 test files changed.
tests: 442 mandatory integrated cases across 21 shards: 442 passed, 0 failed, 0 timed out, 0 skipped, 0 flaky. Independently recounted from shard reports.
supersedes: the "no integrated rerun" note in the diagnostics entry above. The 440/442 run stays retained as history.
blockers: G7 historical uncertainty; G8 census NOT RUN; Guardian NOT RUN / NOT PASSED; phone unrun; production NO-GO.
evidence: accounting-hazards/evidence/qualification-rerun-20261101/aggregate.json, G1-G9-LEDGER.md, independent-review.md

### TASK-039 - Shipped web and Android accounting capability (November 2, 2026)
changed: new accounting-capability.js, REST put in time-ack.js, index.html transport seam, status copy, script tag and governed token; www mirror; release builder; packaged release spec; shared test harness; contract amendment; decision 43.
manifest: f309aa74d67da895749a399e5e92894fca0aa130987cec9dcf1977a245a94f32; 102 runtime files, 283 verification files.
tests: 442/442 mandatory; 62/62 packaged; npm test exit 0; rules mutation 43/43. fence-sdk 5 and rules-emulator 4 fail as at b729d47.
deviations: Claude implemented by the owner's explicit instruction. Wider Playwright suite stays 314 of 1,071 bad, not fixed and not rerun on the final commit.
blockers: G7 owner decision; G8 not passed; Guardian NOT RUN / NOT PASSED; phone unrun; production NO-GO.
evidence: accounting-hazards/evidence/shipped-capability-20261101/G1-G9-LEDGER.md, independent-review-final.md, INJECTED-TEST-INVENTORY.md, WIDER-SUITE-CLASSIFICATION.md

### TASK-039 - F1 refused Undo keeps its button (November 2, 2026)
changed: index.html timeAckBlocks/requestAcknowledgedUndo only; www mirror; new tests/accounting-undo-refusal-retry.spec.js. Commits c925e7d, 7bb0928, 6abc40d on 72995bd.
behaviour: transient Undo refusals (in-flight work, sources not seen, offline, timer syncing) keep the Undo button; copy no longer implies queuing; persistent blocks show a neutral no-retry message. Non-Undo labels unchanged.
tests: 442/442 mandatory; 62/62 packaged; new spec 20/20 (both accounts, repeat 2); npm test exit 0.
deviations: owner-direct within TASK-039. 314 wider failures classified, not repaired.
evidence: accounting-hazards/evidence/f1-undo-refusal-20261102/F1-CORRECTION.md, WIDER-SUITE-RISK-CLASSIFICATION.md
### TASK-039 - First-start upgrade fix (November 5, 2026, owner-direct)
changed: index.html (new legacyCachesOnServer; legacy-cache settle in prepare; scheduled-log keeps an occurrence already on the server; inactive ownerless timer/away/break states pass the owner check; Keep server version covers legacy caches, legacy time-ack, held hydrate and unsent scheduled blocks, and is shown for legacy ops); accounting-command.js (legacy-cache localOnly commit; prepare-time conflicts re-planned, flagged or judged by reason); www mirror; new tests/accounting-first-start-upgrade.spec.js; ci.yml mandatory list 490.
behaviour: a browser that ran the previous version starts, hydrates and saves; records the server lacks or a cached open session not on the server still hold a conflict, resolvable with Keep server version.
### TASK-040 - Claude connector requests plan write on connect (November 13, 2026, owner-direct)
changed: workers/chronasense-conversational-bridge/src/index.js (requiredScopes now read + plan.write); test/oauth.test.js expectation; worker README note; TASKS.md entry.
behaviour: the connect-time challenge and protected-resource metadata name read + plan.write, so a new Claude connection is offered plan write on its consent page. No connection can be read-only. Brain Dump write is not added. Existing read-only grants must reconnect. Not deployed.
### TASK-043 - Household My Day V1 authenticated integration (November 25, 2026, owner-direct)
changed: partner-view-model.js (opt-in full daily list: dailyTasksShared marker + allowlisted dailyTasks, max 100); index.html (setPartnerDailyTaskSharing consent + Settings › Partner checkbox, consent-gated publish in buildPartnerViewProjectionForPublish, runtime includes, partner-view-model cache key); storage.js (partnerSharedReadState for the current /shared listener only); household-my-day.js (3 columns over real sources, Stop for the running task); household-my-day-model.js (partner/food state model); new household-food-source.js (Meal Prep named Firebase app, own users/{uid} read, email binding, sign-out on account change); removed mock household-my-day-source.js and mock server; tests/household-env.mjs, tests/household-my-day.spec.js, scripts/serve-household-preview.mjs; package.json test + lint wiring; www mirror.
behaviour: behind ?household=1 only. Partner full list appears only after that partner opts in; default projection unchanged. Meal Prep column reports "not configured" in production (no config shipped). No rules, auth or Meal Prep changes.
deviations: Claude implemented (Codex provider unavailable in this environment).

## TASK-043 — Household My Day mobile-first UX pass (November 25 2026, owner-direct)
- `household-my-day.js` / `.css` only (presentation): Up Next hero at the top (running/focus item, else
  `todayGuidedAction().planItemId`, else `getNextPlanItem()`) with Start/Stop and Done; phone/tablet section links
  (My tasks · partner · Food with counts); compact task rows (done toggle · title/meta · start/stop icon, 44px
  targets, accessible names unchanged); meals show a freshness badge (amber ≤1 day, red use-today) with portions and
  storage; pantry as separate chips under a divider; tools nav moved under the columns; desktop keeps three columns
  with a slim Up Next bar.
- QA fixes: keyboard Start keeps focus on Stop (Start/Stop share a focus key); "updated … ago" stamps tick in place
  (aria-live off) so the partner/food live regions are not rebuilt every minute; `#accountability-details` moved
  into the collapsed details; legacy `#timer-current-task` and empty `#switch-btn` hidden in household mode; Up
  Next take-over button has a distinct name; Up Next buttons 48px.
- No task, food, auth, sharing or rules change. Cache keys `20261125-household-v1e` (css) / `v1d` (js).

## TASK-043 — owner correction: partner section strictly read only (November 25 2026)
- Removed the "Share my full daily list" checkbox from the partner section; the viewer's own consent stays only in
  Settings › Partner (`#partner-share-daily-tasks`, unchanged). Partner section now has no controls in any state.
- Clearer status copy when the partner's list is unavailable (not sharing full list / unavailable / stale / loading).
- Owner froze V1 design and features after this correction. Cache keys `20261125-household-v1f`.

## TASK-043 — web release candidate (November 25 2026)
- household spec opt-in (`npm run test:household`, `MEAL_PREP_TEST_HOSTING`), no machine-specific default path.
- `HouseholdFoodSource.configure({..., appCheckSiteKey})`: optional App Check (reCAPTCHA v3) attestation of the named
  Meal Prep app, inert without production configuration. Cache key `household-food-source.js?v=20261125-household-v1g`.
- `docs/RELEASE_TASK_043_WEB.md`: controlled web release, Meal Prep production checks and rollback.
- Separate branch `task-043-meal-prep-activation` adds `household-meal-config.js` (production origin only); approval required.

## TASK-041 - blocked investigation checkpoint (branch: task-041-orphan-heartbeat-recovery)
changed:
  - TASKS.md: owner-direct contract recorded; status blocked on the approved failure-preservation guarantee.
  - accounting-orphan-recovery.test.js: historical-corruption reproducer and two fail-closed controls; intentionally red, not wired into npm test.
  - TASK_041_LEGACY_TEST_EXPECTATIONS.md: five pre-existing stale quota expectations documented separately; legacy tests unchanged.
  - TEST_REPORT.md: local regression results, fault-model evidence and independent Claude safety review.
tests: existing accounting subset 46/46; new reproducer 2/3; original staged-effects 51/56; npm test stopped at unrelated Obsidian test-vault failures.
blockers: after a successful smaller envelope write with failed readback, restoring original bytes is not guaranteed under quota/concurrent unlocked writers. A conditional facts-preserving route exists, but needs an explicit owner-approved contract decision.
deviations: no runtime implementation, schema change, validation weakening or release candidate. Local evidence-only checkpoint authorized by owner; no merge, push or deployment. One independent review cycle used; second not started.
-> status set to `blocked` in TASKS.md; owner approval required before continuing.

## TASK-041 - local implementation qualified, release held (branch: task-041-orphan-heartbeat-recovery)
changed:
  - accounting-command.js and generated www/accounting-command.js: exact historical orphan observation recovery before load in drainLocked; deterministic original-device intake/readback, then one validated envelope replacement. No unsafe restoration after unconfirmed readback.
  - Existing strict envelope validator extracted unchanged to validateEnvelope; synchronous load/snapshot/restore remain read-only and fail closed. Original Start/history/timestamps and acknowledgment gates preserved.
  - accounting-orphan-recovery.test.js and package.json: focused regression coverage wired into npm test; no legacy expectation or unrelated runtime change.
  - DECISIONS.md decision 44 records the owner's revised preservation contract and accepted reload/sign-in limit; CODEMAP.md records the new helpers.
tests: focused 46/46; combined accounting/ACK/mirror subset 186/186; existing browser/emulator 7/7; real Chromium Web Lock/reload and historical-build carry-over probes passed. Fresh Claude implementation QA APPROVE, no blockers.
blockers: full npm test still stops at three pre-existing Obsidian test-vault fixture failures; original staged-effects remains 51/56 with the same five separately documented stale expectations. No unrelated fixes attempted.
deviations: owner expressly approved local checkpoints and revised preservation; only local work performed. Review limit respected (two cycles total). Root/www byte-identical; main untouched; no production, rules, push, merge or deployment.
-> status held `blocked` for broader release qualification, not an unresolved recovery implementation finding. Owner release approval required.

## TASK-042 - test maintenance complete; release qualification blocked (branch: task-042-release-qualification)
changed:
  - test.js: canonicalize two disposable Obsidian vault fixtures; unchanged production marker/path safety checks. Baseline and candidate reproduce the same original failures and both pass corrected fixtures.
  - accounting-hazards/staged-effects.test.js: correct exactly five obsolete quota-throws expectations, retaining readback rejection and strengthening retained-fact, acknowledgment and once-only recovery assertions.
  - package.json: include staged-effects in the existing npm test chain; no runtime or dependency changes.
tests: complete npm test exit 0, 3003 passed / 0 failed / 1 existing opt-in skip; baseline/candidate staged-effects 56/56 each; independent test-only QA APPROVE. Mandatory accounting browser run 489/490, with the remaining Check now click timeout reproduced 4/5 times on both baseline and candidate.
blockers: mandatory Focus interaction qualification remains red; wider suite 801 passed / 303 failed, including 298 recorded known and 2 history-only failures; of 3 outside-ledger failures, 2 MV3 fixture-parent failures pass corrected-environment reruns, while an owner-scale Stop/profile timeout remains unqualified against baseline. CI count 1071 versus actual 1104 and old artifact pins require review. Android native project unavailable; packaged 62-case gate, hosted CI and real-device acceptance unperformed. No failing cases removed, skipped or relabelled green.
deviations: later Obsidian-sync fixtures use a canonical long-path TMP/TEMP environment instead of unrelated source edits; pinned rules verifier passes 9/9 on authoritative LF Git export but two exact-byte checks fail on Windows CRLF. Cached dependencies reused, none installed. TASK-041 runtime remains exactly b18cc52, root/www parity preserved; no production, push, merge or deploy.
-> status set to `blocked` in TASKS.md for outstanding release gates, not a new TASK-041 recovery defect. Local test-maintenance checkpoint only.

## TASK-042 continuation - qualification test/CI checkpoint (branch: task-042-release-qualification)
changed:
  - tests/accounting-staged-effects.spec.js: schedule callback availability on the real Check now click, preserving all original ACK/effect/remote assertions and adding activation proof.
  - scripts/verify-installed-rules.test.js: use LF paired release fixture; explicitly reject CRLF without changing production verification or rules.
  - .github/workflows/ci.yml: verified 1104-case/73-file wider count and independently reviewed b18cc52 expected web/native-bundle fingerprints; mandatory/package gates and failure ledger untouched.
tests: full npm 3003 passed / zero failed / one existing opt-in skip; mandatory 490/490 and official classifier PASS; rules/ACK/emulator 142/142; Focus candidate 10/10, baseline 6/6, independent Claude 12/12; lint/parity/shared checks, Worker 55/55 and dry-run bundle pass. Independent test/CI QA APPROVE; reviewed runtime unchanged.
blockers: owner-scale Stop baseline attribution pending; generated Android project cannot build without unavailable API36/AGP8.13.0/Gradle8.14.3 offline tooling; APK-extracted bundle/62 packaged cases, hosted CI and real-device acceptance unperformed. Expected artifact hashes do not claim APK qualification.
deviations: none to runtime. Existing cached Capacitor generated only ignored native output; no install, external download, production, merge, push or deployment. Original failing reports and independent reviewer provenance correction retained in TEST_REPORT.
-> TASKS remains `codex` while the independent baseline attribution completes; this is a local test/CI checkpoint, not release authorization.

## TASK-042 continuation - local toolchain boundary
changed: own TASKS status/blockers and TEST_REPORT append only; code checkpoint 835f182 retained.
tests: all490 mandatory cases, all142 rules cases, full npm, worker/dry-run, SDK23/23, mutation43/43 and existing superseded-classification gates pass as recorded; no new skips or relaxed assertions.
blockers: actual APK/packaged62-case qualification requires unavailable API36/Gradle8.14.3/AGP8.13.0 tooling and owner-provided caches or expanded download/install authority. Physical devices/hosted CI unavailable; independent baseline Stop attribution still active, wider gate not declared green.
deviations: none; existing-tool native generation/offline sync completed, no new infrastructure/install/network/production/runtime/push/merge/deploy. Independent test/CI QA APPROVE, APK explicitly unqualified.
-> TASKS status `blocked` for a genuine resource boundary, not a routine implementation decision.

## TASK-042 - final independent quota attribution (documentation checkpoint)
changed: own TASKS blocker and TEST_REPORT append only; reviewed runtime/test/CI checkpoint unchanged.
tests: unchanged baseline owner-scale profile reproduces the candidate failure at GROW35; read-only baseline/candidate diagnostics show the same quota ceiling and durable original-operation retention. Raw failed runs preserved, not relabelled passing.
blockers: the original workload still fails required wider CI despite correct fail-closed retention; APK/toolchain/device/hosted gates remain as recorded. Delegated claim that the profile is absent from CI corrected against the actual collector and raw report. No automatic waiver, workload shrink or compaction flag.
deviations: none; no new implementation, runtime/review cycle, production, push, merge, deployment, installation or external download. Local release remains NO-GO; TASKS stays `blocked`.

## TASK-041/042 November26 - real APK gate cleared; release NO-GO
changed: owner TASK-042 contract/status and appended qualification evidence only; application/runtime and release configuration frozen. Official Android toolchain locally scoped on D after safe disk remediation; no global environment/shared-source modifications.
tests: real Gradle-built c7c6eb9 debug APK/extraction matches all three pins; original package62/62 and fresh independent62/62 PASS, no skips/flakes/retries. Independent APK/provenance/signature review APPROVE for that artifact only. Fresh npm3003 passes/zero failures/one existing skip; P0 subset68/68; main Household/partner28/28 and111-file mirror integrity verified separately.
blockers: fresh Stop review retracts prior blanket durability claim: original failed capture is page-held/not proven durable; coordinator PathB vanishes on reload and device-safe toast misleads. Required original40-round gate stays red/unwaived, needs owner-approved red-zone capacity/durability/truthful-status work. Qualified old-base APK omits merged Householdmain0ff39ec; no combined integration/adoption authorized or tested. Physical devices/Agent access and candidate-hosted CI remain unrun.
deviations: SDK/build-dependency downloads explicitly owner-authorized from official sources,785 Maven checksum checks independently repeated. Initial ENOSPC/partial export invalidated and preserved; only own hash-verified archives/toolchain moved to local fixed D. Environment-only PS module fix, no source patch, workload shrink, test assertion relaxation or compaction flag. No production, secrets, push, merge or deployment.
-> TASKS stays `blocked`; local APK qualification is not release authorization. See TEST_REPORT November26 completion and superseding Stop attribution.

## TASK-044 November26 - TASK-041/042 integrated onto Household main (local branch only)
changed: merge 9eb6cf2 of task-042-release-qualification (a5de93e) onto origin/main 0ff39ec; doc conflicts unioned; package.json = main plus accounting-orphan-recovery and staged-effects tests in npm test. Queue QUEUE-20261126 recorded in TASKS.md.
tests: runtime-mirror OK; npm test exit 0 (2561 node + 455 custom, 0 failed, 1 skip) with long-path TMP on D:.
-> TASK-044 `approved` (held); TASK-045 `codex`. No push, merge or deploy.

## TASK-045 — ready for review (branch: task-044-durability-integration)
changed:
  - accounting-command.js and index.html, with their www mirrors: automatic, verified archiving of settled ordinary receipts under storage pressure. Page-held captures show their count, warn before unload and retry through the account lock.
  - tests/accounting-storage-durability.spec.js: loopback fault injection for durable intake, page-held capture, native unload confirmation, reload, multi-tab recovery and archive failure.
  - DECISIONS.md decision 45 records the pre-code quota diagnosis and archive policy. CODEMAP.md records the new entry points.
tests: focused browser 3/3, accounting Node 195/195, npm test 3016 passed with one existing skip, original owner-scale profile 1/1, mandatory browser 490/490. Mirror, lint and diff checks passed. See TEST_REPORT.md.
blockers: none for implementation handoff. Independent review is pending.
deviations: verification used the long-path D: temp directory and the existing loopback emulator. The mandatory launcher had a path-selection error and a post-run metadata append error. The three actual runs and their reports passed.
→ status set to `review` in TASKS.md

## TASK-046 November26 - combined-tree qualification (Codex start, Claude takeover as implementer/tester)
changed: `.github/workflows/ci.yml` pins only (commit 0dc2a07): WIDER_COUNT 1104->1107 (the 3 TASK-045 durability cases), RELEASE_WEB_TREE bf81c9e5..1dfe and RELEASE_BUNDLE_TREE 6c73eb28..c275 (the APK built from 120dba5; independently re-derived from raw git blobs). MANDATORY_COUNT, MANDATORY_SPECS and RELEASE_RULES_SHA256 unchanged. TEST_REPORT.md section appended; this entry; TASKS.md TASK-046 status. No runtime, test, ledger, skip or timeout change.
tests: npm 3016/0; mirror, lint, rules 142/142, fences 23/23, mutation 43/43; Worker 55/55 (worktree is authoritative; the standalone copy lacked .git and ../../functions inputs); release build, raw-blob parity and APK signature PASS; packaged 62/62; perf-profile 1/1; durability 3/3; wider 1107 aggregate classifier PASS with 0 outside the ledger (quiet shards 1 and 3 plus Codex shards 2 and 4); Household 11/11 on HEAD and on pre-TASK-045; mixed-workload headroom about 7 day-equivalents at E=2489 (review F1 wording fixed: compatibility-cache writes failed on days 0-1, no accounting write failed).
blockers: mandatory 490 is not clean. The 490/490 combination recheck-1 + head-r2 + shard 3 passes, but `accounting-staged-effects.spec.js:1474` (Focus terminal Learning frontier; after reload, the break phase is not restored within 30s) timed out in 2 of 5 HEAD shard-2 runs and 0 of 3 pre-TASK-045 runs, and passed 0/100 failures in isolation on each tree. It is unattributed and handed to review. The O1 and owner-stall outside-ledger results reproduce identically on pre-TASK-045 under load or pass on both trees when quiet, so they are environmental.
deviations: Codex ran gates concurrently, which produced load-only failures. Claude reran one worker at a time on an idle machine and kept every original run. Root-written probe outputs (owner-scale.json, integration-clean.json) were moved to evidence. One of Claude's quiet wider-1 runs was stopped deliberately to run a quiet A/B and kept as `claude-wider-1-aborted.*`. No push, merge, PR or deploy.
-> TASK-046 `review`.

## TASK-047 November26 - required CI jobs on the combined candidate (Claude as implementer/tester; Codex out of quota)
changed: `tests/accounting-staged-effects.spec.js` only (commit 3d8c9f9, test-only). The Focus terminal Learning frontier test now holds the Stop PATCH before it reaches the emulator. On release it drops the original page's request and delivers the reloaded page's resubmitted Stop. It also asserts that, after the reload, the Stop is resubmitted and held, the original op is still queued, the phase is `break` and the server timer is not stopped. Existing assertions are unchanged; no runtime, timeout, retry, skip or ledger change. TEST_REPORT.md section appended (including the archive warm-up correction); this entry; TASKS.md TASK-047 status/result.
tests: 200 ms-pause variant: pre-fix 8/8 failed, fixed 20/20 passed. Quiet full shard 2: 5/5 at 264/264. Shard 1 186/186, shard 3 40/40, `required 490` PASS for all five combinations. npm test 3016/0 (r2, r3); rules 142/142, 3/3, 1/1, 23/23, 43/43; packaged pins OK and 62/62; Worker 55/55 and bundle; wider 1107 aggregate 0 outside the ledger (four quiet shards). Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-047/.
blockers: the required `unit` job's `npm test` is intermittently red, about 5/40 runs of `scripts/life-ledger-sync-worker.test.js` (pre-existing, 4/40 on origin/main 0ff39ec). The cause is a time-of-check/time-of-use race in `acquireLock()` (`scripts/life-ledger-sync-worker.mjs`): a contender holding a stale verdict renames the winner's fresh lock away. The fix is runtime code outside TASK-047 scope, so it is left for a scoping decision. Nothing was weakened.
deviations: the first mandatory launcher produced an empty spec list from the CRLF ci.yml. Its bash loop survived the task stop and ran concurrently with the corrected launcher. All of that output is kept under `concurrent-contaminated/` and excluded from the quiet proof; the quiet set was rerun with a per-run process check. The first pin-check launcher mis-extracted the pins (CR, then `grep -P`); a Node rerun passed. No push, merge, PR or deploy.
-> TASK-047 `blocked` (Focus fix ready for review; one out-of-scope required-CI blocker).

## TASK-049 November26 - Life Ledger worker stale-lock takeover race (Claude as implementer/tester; Codex out of quota)
changed: `scripts/life-ledger-sync-worker.mjs` lock section only. `acquireLock()` now calls `acquireExclusiveFile()`. That function breaks a stale lock only through a `wx` claim file named after that lock generation, `<lock>.claim-<sha256(judged bytes)[0..16]>`. Under the claim it re-reads the lock and removes it only if the bytes still equal the bytes it judged. Then it creates its own lock with `wx`. A claim abandoned by a dead breaker is broken the same way through its own claim. New helpers: `judgeLockFile()` (an unparsable lock is aged by file mtime, so a lock still being written is never broken), `removeViaTombstone()` (rename to the existing `.stale-*` tombstone pattern, then rm) and `newLockPayload()` (adds a random `nonce`). `isLockStale()` and `tryCreateLockFile()` are unchanged. `scripts/life-ledger-sync-worker.test.js` gets three tests appended; its first 27,126 bytes are byte-identical. CODEMAP lock-hardening sentence; DECISIONS #46.
tests: the new regression fails 20/20 on the old code and passes after the fix. The whole worker file passed 200/200 consecutive runs (21/21 each). A mutant without the byte check is caught. The six sibling life-ledger-sync files pass. npm test passes: 2,564 Node-runner tests (1 existing skip) and 455/455 custom. Lint has 0 errors. Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-049/.
behaviour change: an unparsable lock (for example empty, from a worker that crashed between `wx` and its write) is recovered after 30 minutes by file mtime instead of at once. A lock with a pid, or without a pid but with a `startedAt`, is judged exactly as before.
residue: a breaker that dies after its target is gone leaves a few-byte `.claim-*` file that nothing reads and retention does not prune. `isBackupsRootLockLive()` is unchanged.
deviations: none. No push, merge, deploy, scheduler install or `--apply` run.
-> TASK-049 `review`.

## TASK-049 November26 round 2 - empty-generation ABA closed (Claude as implementer/tester; Codex out of quota)
changed: `scripts/life-ledger-sync-worker.mjs` lock section only.
- Publication: `tryCreateLockFile(filePath, lockPath)` writes the nonced payload to a unique `.stale-*`-named temp, `fs.link()`s it to the lock or claim name (EEXIST = held), then removes the temp. A lock or claim therefore never exists empty or partial.
- Unsupported filesystems: when hard links are refused (`EPERM/ENOTSUP/EOPNOTSUPP/ENOSYS/EISDIR/EXDEV`), it throws `lock_unsupported_filesystem`. There is no `wx` fallback.
- Judgment: the new `readLockGeneration()` replaces `judgeLockFile()`. It reads the name, then reads bytes plus bigint `dev:ino:birthtimeNs` and mtime through one open handle. A generation counts as settled only if both reads agree. The new `isGenerationStale()` holds the judgment.
- Removal: under the claim, the lock is removed only if it has the same identity and the same bytes as the judged generation and is still stale.
- `tombstonePathFor()` is factored out. `isLockStale()`, `newLockPayload()`, the claim naming and the tombstone pattern are unchanged.

`scripts/life-ledger-sync-worker.test.js`: three tests are appended (empty-lock ABA, empty-claim ABA, no-hard-links error). The 806854c blob (35,499 bytes, LF) is a byte-identical prefix. DECISIONS #46: the proof is corrected and rewritten around the three rules. CODEMAP: lock-hardening sentence.
tests: on the round-1 worker the round-2 file runs 21 pass / 3 fail. Both ABA regressions fail ("two workers were inside the lock at once"; "D removed X's live claim"). After the fix it runs 24/24, and **200/200** consecutive runs of the worker file failed 0 times. Mutants: rule 1 reverted → 23/1 (only the no-hard-links test fails); identity check removed → 24/24. Each rule closes the race on its own. Six sibling files pass. npm test passes: exit 0, 2,567 Node-runner passed, 0 failed, 1 existing skip; custom 455/455. Lint: 0 errors, 172 baseline warnings. Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-049/round2/.
behaviour change: a backupsRoot on a filesystem without hard links now fails loudly instead of locking. A publication temp left behind by a crash matches the retention tool's tombstone pattern, so retention prunes it.
deviations: the reviewer's probe gates on `fs.stat(lock)`, which the worker no longer calls, so the probe would hang rather than test anything. The appended regression reproduces the same interleaving with implementation-neutral gates (before the claim is created; after the new lock name appears). No push, merge, deploy, scheduler install or `--apply` run.
-> TASK-049 `review`.

## TASK-050 · 2026-11-27 · Archive every settled accounting history kind (Option A)
- accounting-command.js, index.html (+ www mirrors): automatic archive eligibility widened from Start/Stop/hydrate to
  every settled kind per DECISIONS #47; whole causal chains, the timer write chain, aliases and cache witnesses
  protected; at the storage wall a verified quota cut can free room so a page-held capture becomes durable.
- Tests: accounting-archive-settled.test.cjs (wired into npm test), two new storage-durability browser cases.
- Docs: DECISIONS #47 per-kind audit; CODEMAP.

## TASK-050 November27 - implementer addendum (Claude as implementer/tester; Codex out of quota; supersedes the short coordinator entry above where they differ)
changed:
- `accounting-command.js`:
  - `cutHistory(state, { atQuota })` now calls an optional page `historyCut.protect(state, candidates, pending)` hook. If the hook throws or returns something other than a Set, every record is kept.
  - Checkpoint and sink ids are now fresh against every live, queued, source and dropped id. This fixes a pre-existing bug: a cut at the same generation reused `ckpt-<gen>-<n>` and made the envelope unreadable.
  - A walk no longer folds a sink into itself.
  - New `relieveHistory(owner)`: after a real quota failure, `drainOnce()` runs one verified cut under the account lock (batch 1, no threshold) and retries the drain once. This resolves the TASK-045 MINOR. `drainLocked` now marks capture-unconfirmed results with `quota` when the flush failed on quota.
- `index.html`, accounting archive section only:
  - The automatic policy now offers every settled kind: `local-applied`, or `coalesced` with `aliasOf`, and no held `evidence`.
  - New `accountingArchiveProtected()` keeps four groups:
    1. Whole dependency chains behind the committed record, the timer, every pending item, the live Focus producer and ordinary recovery. This answers the coordinator's TASK-051 triage note.
    2. The timer write chain back to its ping.
    3. Records sharing an eventKey with a pending item, and aliases of unsettled originals.
    4. Cache witnesses, via new `accountingCacheWitnesses()`.
  - `retainUnconfirmedCompatibilityCaches()` is refactored, behaviour preserved, onto the shared `accountingRecordCacheImages()`, `accountingCompatibilityCacheImage()` and `accountingCacheFrameKnown()`.
- `www/` mirrored.
- New `accounting-archive-settled.test.cjs` (6 tests), wired into `npm test`.
- `tests/accounting-storage-durability.spec.js`: 4 cases appended (7 in total):
  - all kinds with protections;
  - at-wall relief through real IndexedDB;
  - lineage regression, in two variants (expired resume false/true).
- DECISIONS #47 (per-kind audit) and the #45 known-limit amendment. CODEMAP TASK-045 section.

tests: see the TEST_REPORT TASK-050 section.
- Unit: 5/6 red on 98b32b4; 6/6 green.
- Browser: 2 red on 98b32b4 (all 30 kinds stayed live); 7/7 green.
- Mutants M1–M5 and M1+M2 are each caught.
- Mixed probe at E=2489: 27,389.75 chars/day from day 2, or 26.49 day-equivalents with the unchanged day-end estimator. The peak/minimum estimator gives about 12.7–13.4K/day and about 50 day-equivalents. Before this change: 122,276/day and about 7 day-equivalents.
- Forward migration from 0ff39ec and da5c4d4 envelopes loses nothing.
- Gate counts: see TEST_REPORT.

behaviour change:
- Settled pings, logs, edits, Focus, break/away, undo, native-usage and recovery records now leave the envelope once a verified IndexedDB copy exists and nothing that is still pending, cached or displayed walks them.
- At a real quota failure, one extra verified cut may run before the page-held notice.

residue:
- The da5c4d4-shape pre-existing stall: a legacy capture larger than what relief can free stays page-held. The pre-A tree behaves identically.
- Remaining growth of about 13K/day is entry duplication plus drop-map keys. This is Option B (TASK-055).
- Another tab's live Focus chain is covered only by the coordinator's direct-dependency pin.
- The CI pin `WIDER_COUNT` 1107 and the release pins need refreshing for the 4 new durability tests in TASK-052. `MANDATORY_COUNT` 490 is unchanged because the durability spec is not mandatory. ci.yml is not touched.

deviations:
- `docs/OFFLINE_TIME_LOSS_TRIAGE_20261126.md` (TASK-051) was left uncommitted and unedited.
- The migration verifier's archive-count check was made conditional after two runs: a cut cannot run below keep 50 plus batch 25 unless relief ran, and a pre-A control archives nothing. The four final candidate/control runs used one harness version (v1). The later 0ff39ec pre-A control used v2, which differs only in making `failedCaptureCount` optional, because 0ff39ec predates it (`migration/harness.sha256`).
- No push, merge, PR or deploy. No Firebase rules, config, credentials or production data.

-> TASK-050 `review` (already set by the coordinator in 0744ea2).
## TASK-052 November27 - full local requalification of the Option A candidate (Claude as tester; Codex out of quota)
changed:
- `.github/workflows/ci.yml` only, in 1d216ff (made by the previous agent, verified here):
  - `RELEASE_WEB_TREE` → `2cec5b19…6f2c` and `RELEASE_BUNDLE_TREE` → `f8b9fc78…afa5`. These equal the manifest of the APK built from cd48824 and were independently re-derived from raw blobs.
  - `WIDER_COUNT` 1107 → 1111: the 4 TASK-050 durability cases.
  - `RELEASE_RULES_SHA256` and `MANDATORY_COUNT` are unchanged.
  - `git diff --name-only cd48824 1d216ff` = ci.yml, so www/ and the runtime are byte-identical to the build commit.
- No runtime, test or Firebase change. Scratch harnesses live only in the evidence directory.

tests: TEST_REPORT TASK-052. Evidence: `D:/ChronaSenseQualificationEvidence/20261126-queue/task-052/`. Results:
- unit/static/rules/worker green;
- mandatory 490/490;
- wider r1 aggregate PASS (1111; 0 outside the baseline);
- Household 11/11;
- packaged 62/62 r3 with pins OK;
- APK sha256 `15f0f7787510cfb0b1c51ea7e1adc2bc4fb3aa4085d39beba9280af10054f884` (v2 debug signature verified);
- perf 1/1 and durability 7/7;
- mixed minima/maxima 57.6/49.1 day-equivalents;
- fault injection 6/6;
- forward migration and control pass;
- rollback 4/4, with the R2C control.

findings:
- `daily-command-center.spec.js :: Plan Tomorrow uses the approved desktop modal…` is a pre-existing sub-pixel flake outside the baseline: 10/20 on the candidate, 8/20 on 0ff39ec. It made the clean shard-4 re-run's aggregate exit 1. It was not allow-listed. It needs a planned test fix, because it can redden hosted CI.
- Rollback to 0ff39ec loses nothing durable. The limits are in TEST_REPORT. Page-held captures are lost on any reload (#45). The R2-shape legacy pause is pre-existing and identical in the same-version control.

deviations:
- Two scratch harnesses were corrected after their first run. Both r1 versions are preserved by hash.
  - F2: window injection instead of polling.
  - Rollback: R2C control and a page-held/durable split. R1 stays strict.
- Superseded runs are kept and labelled: packaged r1 and r2, wider-4 r1, fault r1, rollback r1.
- No push, merge, PR or deploy. No Firebase rules, config, credentials or production data.

-> TASK-052 `review`.

## TASK-059 — investigation checkpoint (branch: task-059-legacy-sync)
changed:
  - tests/legacy-second-device-sync.spec.js (187-line synthetic two-device comparison; no runtime change)
  - TASKS.md (owner-direct investigation contract and specific unresolved actual-device blocker)
tests: exact production 0ff39ec and held release 670a5ee, 4 cases each, all 8 pass; parent independently reran the production uncertain-cache case, 1 pass. npm test stops at 3 unrelated Obsidian CLI fixture failures (see TEST_REPORT).
findings: legacyCachesOnServer refuses to retire unproven legacy evidence; retained legacy commands report legacy-source-needs-resolution. hydrateAccounting and the coordinator's confirmed-only read permit confirmed server records to update independently of that safeguard. All synthetic confirmed entries appeared automatically and exactly once, while the original uncertain phone source stayed durable and unpublished through reload/reconnect. The actual missing-PC-entry symptom was not reproduced; the warning alone does not establish its cause.
blockers: real PC screenshot identifies Chronasense test on December 2 at 2:43 AM; phone screenshot has the same date. Need account match and minimum safe actual-state evidence before proposing a correction. No justified runtime patch or proven release-only recovery yet.
deviations: none; no production access/data writes, clearing, automatic Keep server version, push, merge or deploy. Release 670a5ee and production comparison pin 0ff39ec unchanged. Claude verifier unavailable due to usage limit; owner explicitly authorized independent Codex verification instead.
→ status set to `blocked` in TASKS.md; deployment remains held.

### TASK-059 — actual-device capture prepared
Owner confirmed matching account emails with no account changes; both screenshots show December 2.
No runtime changes justified by the synthetic results. Prepared an evidence-only local CDP reader under
D:/ChronaSenseQualificationEvidence/20261201-legacy-sync/read-phone-state.mjs to copy account-scoped
ChronaSense source bytes, page-held captures, displayed entries and the last received SDK entry image.
It invokes no app actions, sync, navigation, reload, storage mutation or page network request, and excludes
Firebase auth storage. Actual phone is not connected (adb device list empty). Task remains blocked on
physical/debug access to the existing phone tab. No further account/date interview or release action.

### TASK-059 — demonstrated quota cause; minimal fix under qualification
Authoritative Firebase and independent re-read confirm the exact December 2 entry. The consented phone
capture shows received raw data but no committed display, with a large old bootstrap intake. Synthetic
native localStorage quota reproduces the empty view on production and held release; no injected quota.
changed: hydrateAccounting only (and www mirror), plus a six-case focused regression and additive
mandatory CI registration/count 490 -> 496. Original source/intake bytes remain preserved. The fix
reuses existing confirmed reads/hash references, fences account changes, bounds retries, and rebuilds
the new read's derived physical image from coherent server data. No schema or coordinator rewrite.
review: independent APPROVE; draft mutable-image race was caught, corrected and locked into regression.
tests: focused 6/6, independent race 1/1 and guards 7/7; npm test exit 0 with documented D:/t temporary
directory setting. Required 496 and packaged qualification continue on task-059-legacy-sync-fix from
670a5ee. Existing release pins remain immutable; new artifact pins describe only the private fix branch.
Phone remains unchanged; no push, merge, deployment or automatic legacy resolution. Assessment remains read-only.

### TASK-059 — exact origin pressure and already-retained array source
An aggregate-only, consented phone read measured4906726 origin characters (account3770018). At this
pressure, a serialized empty-cache field makes the existing full legacy input differ from a later partial
quarantine request, causing another unnecessary full-array copy. Evidence-only b5c551b reproduction
failed visibility with a native-quota/page-held duplicate; source records remained preserved.
changed: retainUnconfirmedCompatibilityCaches reuses its validated pending list and skips re-capture
only for an exact raw array-source string already durable in that account's pending legacy operation.
History and page-held records do not qualify. No legacy authority, receipt, parsing or session guard changed.
tests: permanent same six cases strengthened to actual origin pressure and serialized cache semantics;
no page-held duplicate allowed. Exact-pressure green1/1; fresh independent focused6/6 and guards14/14,
APPROVE with no must-fix. Full current npm test passes; final496/package qualification continues.
The original approved release, prior private checkpoint and all red/green evidence remain preserved.

### TASK-059 — final local qualification; rollout remains held
Code checkpoint: cc012ac4b9af82cd790816c0a56b8c2aa95215ca on task-059-legacy-sync-fix, based on unchanged670a5ee.
Final current-source gates: mandatory496/496 and packaged62/62, zero failures/skips; npm test exits0.
Independent Codex review APPROVE, focused6/6 plus14 retention/ownership guards. Web and Android
artifacts rebuilt from the final code; expected CI tree hashes match. Synthetic fixtures contain no
personal records. Actual phone remains unchanged under read-only consent; no claim of live recovery.
Read-only maintenance assessment recorded in TEST_REPORT.md; no refactor or additional task started.
Blocker: permission to publish the private fix branch for hosted CI, followed by remaining hosted
qualification and separately approved rollout/recovery. No push, merge or deployment performed.
TASK-059 remains blocked because actual affected-phone acceptance requires that approved rollout.

## TASK-060 — done (branch: task-060-household-home)
changed:
  - household-my-day.js +www:removeopt-in guard;normalURL shows HouseholdMyDay.
  - household-meal-config.js +www:reuseprepared12-line production-origin-only config withoutqueryguard.
  - index.html +www:loadconfigafterfoodadapter,beforerenderer;versionrendererasset.
  - package.json:focusedtest/lintregistration;household-home.test.js:7configuration/loadordercases.
  - householdtestenv/spec:exercise normalURL andlegacybookmarks;keep partnerpublisher connected
    duringmobiletest,with6tasksafterearlierfixtureaddition. Existingassertionspreserved.
tests:Household12/12;accounting14/14;Nodeconfig/wiring11/11;npmtestPASS;lint0errors;parity112PASS.
blockers:none forlocalcode;review/productionqualification/deployment remainheld.
deviations:none. No liveaccountread/write,push,merge,deploy,phonecleanuporunrelatedwork.
-> statusreview in TASKS.md.

### TASK-060 — independent review/qualification complete; publication held
TwoexistingaccountswitchAuthshimssupportedonecallbackonly;defaultHouseholdlegitimatelyregistersa
secondlistener. Correctedbothshims toSet+unsubscribe/broadcast;alltestassertionsunchanged.
FreshindependentreviewAPPROVEonStandardsandSpec. Finalfull496/496,packaged62/62,focused18/18PASS.
Runtimeunchangedfc47391;all112builtwebhashesmatch. Node11/11/parityPASS;earlierunit/householdPASS.
Initialgate478/18andD:I/Ore-runfailuresdisclosed;validfinalevidenceonC:aslisted inTEST_REPORT.
Preparedpublicationmetadataoutside repo:CODEMAPdescription+twohashpins;requiresownerpreparation/
featurepushauthorization. No push/merge/deploy/liveaccountaccess orphonechanges. Statusreview.

### TASK-060 — owner-approved metadata and feature publication preparation
Owner approved finalizing prepared release metadata and publishing featurebranch for hostedCI only.
Applied exactlyCODEMAPactivationdescription andtwoCIexpectedartifacthashes. Actualqualifiedweb/
bundlemanifestpins match;rulespin/tests/counts/baseline/gates unchanged;all112runtimeblobs unchanged.
Sourcebasis6e5a57d,productionruntimefc47391,parent/live main394a22c. No productionmerge/deploy,
Firebase mutation,liveaccountaccess orAndroidinstallation authorized/performed. HostedCI mustpass
on published exacthead beforefinal release recommendation. Evidencecontinues inC:qualificationroot.

### TASK-060 — hosted gate blocked; correction prepared
Hosted e3f177c wider gate exposes default-home compatibility regressions. Local two-line probe restores tools visibility and canonical account refresh;127/135 formerly failing cases now pass. Standards review requires independent account-reset hook; remaining duplicate selectors need scoped test locators. Additional-file patch prepared externally pending owner approval under AGENTS.md. No deployment; baseline and all assertions preserved. See TEST_REPORT.md and task blocker for evidence.

## TASK-060 — bounded compatibility correction (branch: task-060-household-home)
changed:
  - household-my-day.js: outer tools visible initially; remove redundant Auth observer.
  - storage.js rebindAccountLocalState: refresh Household first in independently caught callbacks.
  - Three approved browser specs scope duplicate controls; Household tests verify initial tool access and immediate account cleanup during unrelated render failure. Generated www mirrors match.
tests: mandatory496/496,Household12/12,npmtest andlint exit0;formerly failing wider134pass+one isolatedpass;hosted full classifier pending.
blockers: publication qualification pending;no deployment authorized.
deviations: none;owner approved added file scope.

TASK060 metadata:artifact pins calculated for70f90c1 runtime. Local packaging blocked by D:SDK I/O;required hosted build must verify actual artifacts and packaged tests before release.

## TASK-061 — implementation complete (branch: task-061-household-execution)
changed:
  - household-my-day.js: one execution surface; planning/streak, sticky native-mode tracking, visible
    incomplete shared tasks/progress, separate commitments, original capture, bounded meals and tools.
  - household-my-day.css: responsive two-column/stacked hierarchy, compact controls, collapsed detail UI.
  - index.html: two UI asset version references only; generated www mirrors match.
  - tests/household-my-day.spec.js: approved new UI expectations plus seven focused regression cases.
  - CODEMAP.md: UI anchors and existing authority/handler paths; TASK061 owner-direct contract/follow-up.
tests: Household19/19 and account-switch18/18 PASS; npm test exit0;lint0errors/172existingwarnings;parity112.
blockers: no implementation blocker after review findings fixed/tested; full hosted release qualification
  and separate owner deployment approval remain. No push or deployment performed.
deviations: none. Dependable task-specific nudges recorded CORE P1 after this release, not implemented.
→ status set to review in TASKS.md

## TASK-061 — hosted qualification HOLD (branch: task-061-household-execution)
changed:
  - Prepared local, uncommitted verified web/APK-bundle pins and test-only navigation to the
    deliberately collapsed secondary tools / visible Plan Tomorrow and Start timer controls.
  - Runtime remains exact0287825. Main remains4170c5f. All original hosted failures preserved.
tests: accounting496/496pass; wider258outsidebaseline; packaged62unrun; local partial subset76/82pass.
blockers: required hosted gates fail; partial corrections are incomplete and unqualified.
deviations: no baseline, count, timeout, accounting, Firebase, authorization or production changes.
→ status set to `blocked` in TASKS.md; no merge/deploy.

## TASK-061 — qualification recovery in progress (local, uncommitted)
changed:
  - Existing browser specs and my-day-tools/agenda-actions helpers use visible secondary disclosure paths and household controls; original data/behavior assertions and baseline preserved.
  - Household Bulk 12 confirmation assertion polls the same expected confirmed task.
tests: exact original outsiders 230 passed / 28 failed / 0 skipped; subsequent focused navigation corrections pass separately; Household final 19/19; npm test exit0; lint0errors; parity112.
blockers: qualification remains incomplete; unresolved cases and evidence grouped in incident archive task061/recovery-root-causes.md.
deviations: no runtime change, push, commit, merge or deploy; status remains codex pending completion.

## TASK-061 — bounded qualification recovery (local review candidate)
changed:
  - household-my-day.js ownTasks: preserve explicit remaining carry choices after an item is planned (1 line); www mirror and index asset token.
  - Browser navigation/helpers: visible secondary disclosures, current household planning/task/routine controls, exact partner View day, keyboard modality and completed end scroll; original behavior assertions preserved.
  - Synthetic Household harness waits for modules/initial plan hydration before fixture seeding.
  - CI web tree recomputed from staged blobs; Android bundle remains prior hosted pin pending parent actual build.
tests: original 258 outsiders all pass; Household 19/19; affected 551 run plus full corrected simplification file: 96 unchanged-baseline failures, zero remaining outsiders; npm test/lint/parity/diff check pass.
blockers: none for local independent review; hosted qualification and actual Android bundle pin remain required.
deviations: no baseline/accounting/auth/rules/Firebase source changes; no push/merge/deploy.
→ status set to review in TASKS.md

## TASK-061 — qualification artifact pin follow-up
Independent Standards+Spec approve bounded6d44be6 corrections for feature CI only.
Updated expected Android bundle pin from exact Git web bytes plus Capacitor files; method
reproduces prior actual hosted bundle hash. Actual new hosted build/extraction remains required.
No baseline, gate, runtime or production changes in this follow-up.

## TASK-061 — remaining hosted outsider navigation repair (branch: task-061-household-execution)
changed:
  - tests/planning-continuity.spec.js (submitTaskForm explicitly scrolls Add into view instantly before normal actionability-checked click; 11 added/3 replaced lines). Repeated-add helpers and fourth refusal use it.
tests: planning-continuity 46/46 pass; target 6/6 pass under 3-worker load; unchanged control 0/6 (30s timeouts). All 13 UI adds, fourth refusal and exact DOM/domain count assertions preserved.
blockers: hosted requalification remains required after independent review; no release approval.
deviations: none; no runtime/artifact/baseline changes, no push/merge/deploy. Existing TASKS checkpoint and unrelated dirty files preserved.
Self-review: scoped Code Health and AI QA pass; would ship this test navigation correction: yes. No new runtime handlers, schema, CSS or hard-rule paths. Evidence: ChronaSenseIncidentArchive/task061/outsider-scroll-root-cause.md. Existing TASK-061 status remains review.

## TASK-062 — explicit archive of a superseded never-sent phone Start (branch: task-062-phone-start-resolution, base 2491b0a)
changed:
  - accounting-command.js `createCoordinator().archiveSupersededStart(id, {projectPeer, retain})` (new, exported beside `cancel`): under the account lock,
    only for the lone queue head of this account/device that is an unsealed, never-attempted ordinary Start conflict `ordinary-timer-source-changed`
    (no dependency/alias/proposal/attempts/authority/source/records/effects, no sources/effects/intake/page-held captures, no history reference,
    only its own provisional observation). Order: dry-run peer projection → retain original operation + observation as evidence and read it back
    → recheck → durable `resolution: archive-unconfirmed-start` marker (`replannable: false`, so no drain retries it) → existing permanent
    cancellation fence → authoritative read (fence present, peer timer unchanged) → recheck → one `commitProjection` (`phase: fenced-reconciled`,
    `authority: permanent-operation-fence`, `deliverEffects: false`, `settledWrites: {}`, `evidence`). Any failure leaves the head retained;
    a marked head resumes only with identical evidence. Generic `cancel`/Keep server is unchanged.
  - index.html [Accounting bridge]: `projectSupersededOrdinaryStart` (peer must be a running, non-focus, same-room timer owned by another device at a
    newer revision than the Start's base; Away/Break equal or re-stamped inactive at a newer revision; no server record naming the operation; live
    entries/redemptions/phone usage equal confirmed; no Away/Break/Focus/legacy/open Undo) and `archiveSupersededOrdinaryStart` (stores the evidence
    in the existing `AccountingHistoryArchive` and reads it back; one attempt per page). `renderTimeAckStatus`: for that lone head it shows
    "This Start conflicts with another device. Archive the attempt as unconfirmed evidence to follow its confirmed timer; no work time will be added."
    with **Archive unconfirmed attempt** instead of Keep server version; safety messages still win; any other held command keeps the prior recovery.
  - Correction of the inherited WIP (bcf5e65 → 87be0b4): the real account shows the PC re-stamping inactive awayState/breakState when it starts its
    timer (only `_csWrite` differs), so the WIP's byte-equality guard would have refused the actual incident; now narrowly accepted (inactive + newer).
  - www/ mirrors (byte parity); tests/accounting-superseded-start.spec.js (24 real-SDK emulator cases); .github/workflows/ci.yml registers it as
    mandatory (496 → 520) and re-pins RELEASE_WEB_TREE/RELEASE_BUNDLE_TREE (rules unchanged).
tests: see TEST_REPORT TASK-062. Focused 24/24 (red 24/24 on 2491b0a, 8/24 on the prior WIP); mandatory 520/520; npm test, lint, parity pass.
blockers: none for review. Not done: CODEMAP.md function lists (outside this task's allowed files), hosted CI/APK build, real-phone resolution.
deviations: no Firebase/rules/auth/storage-cleanup/homepage changes; no push/merge/deploy; Keep server not used.

## TASK-062 round 2 — review must-fixes M1–M3 (branch: task-062-phone-start-resolution, bc611e9 → see TEST_REPORT)
changed:
  - M1 index.html `projectSupersededOrdinaryStart`: the peer may be (a) a running, non-Focus timer owned by another device, as before, or
    (b) a peer Stop proven by its own logged session: `running:false`, `stopped:true`, no owner/mode, `updatedBy` another device, its `_csWrite`
    Stop id ≠ the Start's id, and a confirmed entry (`tsStart` finite, `ts > tsStart`) stamped with the same Stop id (one atomic peer command).
    The same-room, newer-revision, Away/Break, `namesOperation` and live-equality checks are unchanged. A stop with no such entry stays refused.
  - M2 accounting-command.js `archiveSupersededStart` eligibility: other `provisionalObserved` keys no longer refuse when each belongs to a
    `state.history` operation in `local-applied` or `fenced-reconciled`; keys of queued, intake or source operations still refuse. No storage
    is pruned or cleared.
  - M3 neutral refusal toast "Attempt retained; it can't be archived yet. Use Check now and try again." (no instruction to act on another device);
    a second tab whose head was already archived by another tab shows "Attempt already archived as unconfirmed".
  - Should-fixes: status archive branch gated on `head.device === syncedDeviceId` and the head's uid (another device id keeps the generic
    recovery); the button arms first ("Archive unconfirmed attempt" → "Confirm archive attempt") because the fence is permanent; the page passes
    the head id it rendered for; CODEMAP.md TASK-062 block lists the three functions.
  - tests/accounting-superseded-start.spec.js 24 → 37 cases: logged peer Stop archives (+reload); three refused Stops (no entry, stopped by this
    device, entry of another op); Stop landing between reads (marker kept, retry completes); two sequential conflicts on one phone (+reload);
    lingering key of a normally landed Start; refusals receipted / focus peer / history names id / uid switch; other-device head; two owner
    scenarios through the status UI with a real second page as the PC (running; stopped-and-logged, then phone Start/Stop logs). The unrealistic
    `{...peer, running:false}` stopped case is replaced.
  - www/ mirrors resynced (the interrupted builder had left www/index.html behind the root); .github/workflows/ci.yml MANDATORY_COUNT 520 → 533
    and RELEASE_WEB_TREE/RELEASE_BUNDLE_TREE re-pinned (rules SHA, jobs, gates, baseline unchanged).
  - Continuation note: the inherited uncommitted diff (backup round2-snapshot/uncommitted.diff) was reviewed; one broken spec edit (duplicate
    `const RETAINED`, lost `toasts` helper) was repaired, and the owner-scenario archive lookup reads the page-scope const.
tests: see TEST_REPORT TASK-062 round 2.
blockers: none for review. Still refused by design (missing evidence: a confirmed record, written atomically with the Stop, that names the stopped
  session): a peer Stop that logged no entry, a stopped timer later re-stamped by another operation, a peer that does not co-stamp. Not done: hosted
  CI, APK build, real-device resolution.
deviations: no Firebase/rules/auth/storage-cleanup/baseline changes; no push/merge/deploy; Keep server not used.

## TASK-063 — M1 truthful measured startup + critical cross-device acceptance suite (branch: task-063-m1-startup-acceptance, base 0063549)
changed:
  - A1 index.html: an inline measurement-only head script (`window.ChronaStartup`, CODEMAP "TASK-063 truthful startup") runs before the
    stylesheet. It sets `performance.mark('chronasense:<name>')` for navigation-start, firebase-sdk-ready (inline script after the
    auth-compat tag), auth-resolved, account-bound, my-day-rendered and first-idle. my-day-rendered is the first renderToday() that completes
    after account-bound; renderToday is wrapped after installPerfInstrumentation() and its behaviour is unchanged. first-idle comes from
    requestIdleCallback, with a 20 s fallback. It also records long tasks (PerformanceObserver), the outcome, and falseSigninMs (ms the
    "Continue with Google" state was shown before a signed-in result). The last 20 launches are kept in IndexedDB
    `chronasense-startup-profile`/`launches` (one capped record). Every storage call is in try/catch and fire-and-forget. No uid or email is
    stored and nothing is synced. A read-only `<details id="startup-profile">` under #sync-event-log in Settings > Sync details lists the
    launches; rows are built with textContent.
  - B1 index.html: overlay markup adds `#signin-restoring` (spinner, "Restoring your session...", "Still restoring your session...").
    `<html data-signin-state>` is restoring | slow | signin. When restoring, CSS hides the Google button and the note. After 15 s the state
    becomes slow: the button shows beneath "Still restoring your session...". The device-local boolean hint `ta3-auth-session-hint`
    (localStorage value '1') is set when a user is reported and removed on a null report. A null report always switches the state to signin.
  - B2 storage.js: only the onAuthStateChanged handler changed, with three optional calls:
    `globalThis.ChronaStartup?.authResolved(!!user)` first, and `accountBound()` after rebindAccountLocalState() in both branches.
    Auth provider, persistence, overlay show/hide lines, account isolation and listener teardown are unchanged. No account data renders
    before auth because the overlay still covers the app until the existing handler hides it.
  - C1 new tests/cross-device-acceptance.spec.js (16 scenarios). It uses the real app on the RTDB emulator: phone 390x844 and PC 1280x900
    contexts, one synthetic uid, a shared clock offset, and CROSS_DEVICE_REF to run the same suite against a git ref.
    Scenarios: start x2, stop x2, entries record/edit/delete x2, tasks create/Done/update x2, simultaneous start, simultaneous stop,
    offline Start and offline Stop with reconnect, and stale operation x2. Evidence is JSON per scenario.
  - C2 new scripts/cross-device-acceptance-gaps.json (5 gaps, see TEST_REPORT). New `acceptance` mode in scripts/ci-test-report.mjs:
    - the heading reads "Cross-device acceptance: NOT MET (N acceptance gaps)";
    - each gap is printed as "ACCEPTANCE GAP (not met)" with the observed failure and the owning milestone;
    - the job fails on a wrong count, an unlisted failure, a listed gap that passes, a listed gap that did not run, or a skip.
  - C3 ci-test-report.mjs legacy mode adds "Critical cross-device known failures (unmet acceptance, not passing)". It lists each still-failing
    known failure in the 5 named specs as "UNMET ACCEPTANCE:". scripts/ci-known-failures.json was not changed by the implementer;
    CORRECTION (round 2): the reviewer then reduced it from 314 to 297 recorded failures (1da0817), removing 17 tests that genuinely pass
    (4/4 runs each), which are now mandatory.
  - D1 new scripts/startup-profile.mjs (`--ref <git ref|working> --runs N --auth-ms --entries --out`): CDP 4x CPU, 9 Mbps/70 ms, 390x844,
    cold (new context) and warm (reload), signed-out and signed-in. It reports medians and ranges.
  - tests/startup-truthful-signin.spec.js (7 cases), covering:
    - remembered session: no Google-button frame, no account data before auth, mark order, falseSigninMs 0;
    - first visit; expired hint; the 15 s fallback; sign-out;
    - the 20-launch cap with no uid/email and the read-only list;
    - IndexedDB open throwing plus a refused hint write.
  - .github/workflows/ci.yml:
    - new jobs `acceptance-gaps` (gap count) and `acceptance`. The title is dynamic, "Required / cross-device acceptance NOT MET -
      N acceptance gaps listed (...)". The startup spec is judged `required 7`, the acceptance spec `acceptance 16`. Both new jobs gate
      release-gate. ACCEPTANCE_SPECS are excluded from the wider shards so they do not run twice.
    - RELEASE_WEB_TREE re-pinned 031fcf0e… → b4425ca9…dabb76b and RELEASE_BUNDLE_TREE f273c113… → f99ea40d…383c606 for the runtime at
      19fe942.
    - Rules SHA, MANDATORY_COUNT 533, WIDER_COUNT 1111 and the known-failure baseline are unchanged.
  - CODEMAP.md: new section "TASK-063 truthful startup + cross-device acceptance (M1)".
tests: see TEST_REPORT TASK-063.
blockers: none for review. The 5 acceptance gaps belong to M2 (sync slice S1) and are reported, not fixed, per the task.
deviations:
  - The profile ring is stored in IndexedDB, not localStorage. Reason: it never competes with the accounting envelope for the localStorage
    quota (storage-wall behaviour stays untouched), and a failed open is ignored. Suggested DECISIONS.md entry for Claude.
  - The auth restore in the spec and the profile is a synthetic stub (800 ms in the profile), because no Firebase Auth emulator is available
    locally. RTDB is the real emulator.
  - The measurement-only head script now runs before the large <style> block (19fe942).
  - No accounting/timer/sync-write/rules/auth-provider/persistence/schema change. No push, merge or deploy. Synthetic data only.

## TASK-063 round 2 — review must-fix (branch: task-063-m1-startup-acceptance, 1da0817..)
changed:
  - f60154e storage.js (+ www/ mirror): the three ChronaStartup calls inside onAuthStateChanged (authResolved, accountBound x2) are each
    wrapped in try/catch at the call site. Measurement only; auth flow, binding and overlay handling unchanged.
  - ci.yml re-pin for f60154e (storage.js is the only web-tree difference from 19fe942; rules SHA unchanged):
    RELEASE_WEB_TREE b4425ca9… → 112923f3a734b235a85b9c0a5400a8d78477042565d377b7efe9a23239b49ace,
    RELEASE_BUNDLE_TREE f99ea40d… → f539603cb04130688d3d9274586ea34b5bae35ed7e2421f3d66cfd22cd461a37.
  - Must-fix 1: scripts/cross-device-acceptance-gaps.json gives every gap `failing`, the first line of its expected failing assertion.
    scripts/ci-test-report.mjs acceptance waives a gap only if every attempt fails with exactly that line (ANSI and "Error: " stripped).
    A gap failing elsewhere (another assertion, timeout, crash), a flaky gap and a gap without `failing` now block CI.
    New scripts/ci-test-report.test.js (14 cases; in npm test, which the npm-test-wiring rule requires, so package.json changed by one
    `&& node --test scripts/ci-test-report.test.js`; also a step in the CI acceptance job).
  - Must-fix 2: tests/cross-device-acceptance.spec.js asserts the safety invariants before each gap assertion:
    C1-2 refused Stop → no entry on the server or either device, server timer running with the original task and start;
    C1-5 simultaneous start → no entry on the server or either device, one running server timer for one of the two pressed tasks;
    C1-7 → server keeps the winner's running timer and start, 0 entries, no invented entry on the stale device, original intent retained
    and shown. The gap assertion messages are unchanged.
  - Must-fix 3: C1-2 gap text corrected (the non-owning device offers Take over, not Stop; the direct Stop is refused, nothing is lost;
    Take over then Stop saves exactly one entry). Scenario names now say "in one press".
  - Should-fix: new mandatory "C1-2 takeover a->b" in both directions (ACCEPTANCE_COUNT 16 → 18); the phone context is an Android Chrome
    phone (Pixel 7 UA, isMobile, hasTouch, 390x844, DPR 3); the acceptance job uploads startup.json, acceptance.json, the judge summary
    and test-results/cross-device-acceptance/ as artifact `cross-device-acceptance`, and the judge step no longer pipes its exit code.
  - DECISIONS.md 48 (startup profile in IndexedDB, never localStorage); CODEMAP TASK-063 section updated.
  - The TASK-063 line on scripts/ci-known-failures.json is corrected above (reviewer reduced it 314 → 297).
tests: see TEST_REPORT TASK-063 round 2.
blockers: none. The 5 acceptance gaps remain M2.
deviations: package.json changed (one test added to the npm test chain), not in the TASK-063 file list; required by npm-test-wiring.test.js.

## TASK-063 round 3 — re-review must-fix (branch: task-063-m1-startup-acceptance, 0e7df12..)
changed:
  - Root cause of the flaky mandatory "C1-2 takeover pc->phone" (diagnosis in TEST_REPORT TASK-063 round 3): a test-harness/CDP
    artefact, not app behaviour. The harness awaited the app's Stop promise inside page.evaluate; Chromium answered that
    Runtime.callFunctionOn(awaitPromise) with CDP -32000 "Promise was collected" even though the page settled it `true`, and
    Playwright 1.61 rewrites every such protocol error as "Execution context was destroyed, most likely because of a navigation."
    No navigation, reload or context swap occurs; the runtime has no reload/navigation call at all.
  - tests/cross-device-acceptance.spec.js:
    - press() no longer awaits an app promise over the protocol: one short evaluate starts the action and returns an id, short
      synchronous polls read its settled value (identical return values: true / false / 'threw: …' / 'pending' after the same
      window). Nothing is pressed twice. The same fire-and-poll path (settle()) now also runs ready()'s accounting drain and the
      C1-7 read-only "original intent retained" check, the other two awaited evaluates in the spec.
    - C1-2 takeover (both directions): Stop is now one trusted click on My Day's "Active tracking" Stop button (which dispatches to
      stopAndLog()), right after Take over and without waiting for the queue, i.e. as a user presses it. "Stop after Take over was
      accepted" is asserted from observable state and is stricter than before: the click created exactly one new stop-and-log
      operation on that device, it reached `local-applied`, and that same operation id wrote the stopped server timer
      (updatedBy = that device) and the one server entry. Every other assertion is unchanged (both stopped, empty queues on both
      devices, exactly one entry with the original start on the server and both devices, also after reloading both).
  - scripts/ci-test-report.mjs (review nit): a listed gap is waived only when every attempt failed and EVERY error of every attempt
    (not only the first) is exactly the recorded `failing` line; a second error such as a failing hook now blocks. Two new self-test
    cases in scripts/ci-test-report.test.js (16 cases; the hook case fails against the round-2 judge).
  - scripts/cross-device-acceptance-gaps.json: new `observations` entry (not a gap; the judge ignores it) recording the M2 status-UX
    observation: every ordinary Stop briefly shows "Accounting is unconfirmed … Keep server version" while it is in flight.
  - No runtime, rules, CI workflow or pin change. tests/accounting-storage-durability.spec.js unchanged (same proven cause; outside the
    TASK-063 file list, reported only).
tests: see TEST_REPORT TASK-063 round 3.
blockers: none. The 5 acceptance gaps remain M2.
deviations: none.
## TASK-063 cache token — new index.html can no longer pair with an HTTP-cached old storage.js (branch: task-063-m1-startup-acceptance, 07d1bf0..)
changed:
  - Fixes the LOW finding in TEST_REPORT "TASK-063 compatibility and rollback". Between 0063549 and 07d1bf0 the only changed runtime
    files are index.html and storage.js, both still on `?v=20261120-storage-recovery-v2`. So within the GitHub Pages max-age window, a
    new index.html could run an HTTP-cached old storage.js. That old file never calls authResolved(false), so a signed-out device with
    a session hint waited 15 s for sign-in.
  - index.html + www/index.html (byte-identical): storage.js now loads as `storage.js?v=20261206-task063-m1`.
    - The repo's enforced release rule (personal-day-boundary-web-runtime.test.js: "every entry tag for the group, and storage.js,
      carries the SAME release token as the map and the meta") moves the governed Personal Day / plan group with it.
    - Moved: the pdb-release meta, every non-Brain-Dump import-map entry, the 11 governed entry tags (daily-routines-ui,
      learning-plan-ui, capability-career-ui, coarse-life-evidence-ui/-sync, personal-day-boundary-live/-ui, calendar-plan-ui,
      operational-plan-ui, commitments-sync, planning-continuity-ui), the ?pdbdiag diagnostics import and the token in the map's comment.
    - These modules' bytes are unchanged; the move costs one cache miss each.
  - Unchanged files outside the governed group keep the old token: style.css, plan-tomorrow.css, planning-continuity.css,
    daily-command-center.css, time-ack.js, browser-extension/entry-physical-keys.js, accounting-command.js, accounting-capability.js,
    sop-ui.js, plan-tomorrow-ui.js, windows-hud-bridge.js, plan-by-deadline-ui.js, focus-mode.js, my-day-work-model.js and
    daily-command-center.js. No other loader references storage.js: sw.js caches only audio, and nothing else has a `storage.js?v=`.
  - personal-day-boundary-web-runtime.test.js: CURRENT_RELEASE = '20261206-task063-m1', with a comment. The old token is deliberately
    NOT added to PREVIOUS_RELEASES, because the unchanged non-governed files above still use it and that list forbids any reference.
  - .github/workflows/ci.yml: RELEASE_WEB_TREE 112923f3… → 2db8a4b706b93fd6dad550cb4d41c7fd515f413f5a27f325ac9e46c84312e57e;
    RELEASE_BUNDLE_TREE f539603c… → 577b72f850ea02b7849946e310279d4c6ec9eec910eec8a959ddb65fa1f25894; one comment line. Rules SHA and
    counts are unchanged.
  - No JavaScript, CSS, rules or sw.js byte changed.
tests: see TEST_REPORT "TASK-063 cache token".
blockers: none. The 5 acceptance gaps remain M2.
deviations:
  - The brief said "do not bump unchanged files", but storage.js cannot move alone: the release test and the token comment in
    index.html require the governed group to share its token. So the unchanged governed modules moved too. Unchanged non-governed files
    did not.
  - personal-day-boundary-web-runtime.test.js changed (CURRENT_RELEASE), which is required by that rule.

## TASK-064 — Startup CPU: remove repeated timezone/plan-envelope work (branch: task-064-startup-cpu, c0f1b76..)
changed:
  - Problem (owner phone, live c0f1b76): warm reopen 27-38 s, main thread saturated ~47 s with only 28 calendar plans and
    150 items. Two costs grew with plans x refreshes: every civil-time helper constructed a new Intl.DateTimeFormat per
    call (tzOffsetMinutes alone ~45k times per startup in the harness), and every calendar-plan read JSON.parsed and
    re-validated the WHOLE plans slot (~6k times) and authority slot (~4k times).
  - personal-day-boundary-model.js: `cachedFormatter(kind, locale, options, zone)` keeps one Intl.DateTimeFormat per zone
    string for tzOffsetMinutes / formatDateKey / formatHHMM. validOperationalDayTimezone remembers zones that resolved
    (`VALID_ZONES`). It is bounded (64) and remembers only successful constructions: an invalid zone answers false or
    throws on every call exactly as before. Non-string zones (undefined = host default) are always constructed fresh.
  - plan-tomorrow-model.js: the same for validPlanTimezone / localPlanDate (`planDateFormatters`, bounded, success only).
  - calendar-plan-repository.js: the read paths (read, listAllRaw, listAllActivationsRaw, activation, status) use
    `viewPlansEnvelope` / `viewAuthorityEnvelope`.
    - The memo is keyed by storage key and holds the exact raw string. Any different string (own write, another tab,
      sync merge, removal) is re-parsed and re-validated.
    - Absent, malformed or invalid slots are never remembered and throw the same messages as before.
    - The remembered envelope is deep-frozen and never handed out. Public reads return `cloneStored` copies
      (structuredClone, with a JSON fallback), so each caller still gets its own mutable object, as when every read
      parsed afresh.
    - Write and merge paths still parse freshly (`readPlansEnvelope` = `parsePlansEnvelope(storage.getItem(key))`), so
      their behaviour and return values are untouched.
  - www/ mirror (scripts/runtime-mirror.mjs --write) and functions/shared mirror (scripts/functions-shared.mjs --write,
    required by `npm test`; same behaviour-identical change, nothing deployed).
  - index.html + www/index.html: the governed ?v= token moves 20261206-task063-m1 -> 20261206-task064-m1 (pdb-release
    meta, import map, governed entry tags, storage.js, diagnostics import; 51 occurrences). The release test requires one
    shared token. personal-day-boundary-web-runtime.test.js: CURRENT_RELEASE bumped, task063-m1 retired in
    PREVIOUS_RELEASES (no URL keeps it).
    - plan-tomorrow-model.js is not in the import map (pre-existing), so a device may run an HTTP-cached old copy for
      one max-age window. That copy is identical in behaviour, only slower.
  - .github/workflows/ci.yml: RELEASE_WEB_TREE 2db8a4b7... -> b17a99bf92a3e8f5b94d978d7d4496fa891b608306e9598d2c663876f657fc1c,
    RELEASE_BUNDLE_TREE 577b72f8... -> 6d6c8ef0a6083d460218663c06114865ecedf12356c8f46058cfc7016cabdd68 (re-derived for
    54fa2eb with build-release-artifacts' own treeManifest; the same method reproduces the c0f1b76 pins exactly). Rules SHA
    and counts unchanged.
  - New startup-cpu-cache.test.js (in npm test); scripts/startup-profile.mjs `--plans realistic`, `--deadline-days`,
    `--count-calls`, `--modes`, settled metric; new scripts/startup-profile-plans.mjs (tooling only).
  - Not changed: accounting-command.js, time-ack.js, accounting-capability.js, timer state, entry schema, Firebase writes/
    rules, auth, heartbeat, doPing, crash recovery, sync write paths, TASK-063 marks. No UI change. Step 2c (refresh
    coalescing / per-render memo) not done: (a)+(b) met the long-task target.
tests: see TEST_REPORT "TASK-064". Evidence: D:/ChronaSenseQualificationEvidence/20261206-task064/BUILD_EVIDENCE.md.
blockers: none.
deviations:
  - The harness target "My Day ready <= 2 s warm" is not met: 3652 ms before and after. In the harness, auth itself
    resolves at ~3240 ms (synthetic 800 ms restore plus SDK load under the throttle), and My Day renders ~410 ms after auth
    in both builds. Long-task ms to settled fell 91% (warm) / 89% (cold).
  - The realistic seed includes a Plan-by-Deadline revision 60 days old, an assumption: the owner's profile shows the
    streak walk, but the revision's real age is unknown.

## TASK-065 — M2: self-recovering timer commands (branch: task-065-m2-self-recovery, 7e86d4a..)
Builder: claude1 (owner-direct, delegated by the orchestrating Claude thread). Design: D:/ChronaSenseResearch/M2_DESIGN_20261207.md.
commits: ae195b9 (TASKS entry), fb68ef7 (T1+T2), b17b697 (T3), the docs/CI commit after b17b697 (CI pins, gaps file, CODEMAP/DECISIONS/CHANGELOG/
  TEST_REPORT/TASKS).
changed:
  - NEW timer-command.js (pure classifier, `globalThis.TimerCommand`, classic script loaded after accounting-command.js):
    kind / domain / disjoint / landing (L-exact, L-id, N1, N2, N3, U) / sameSession / timeNeutral / uncoveredIntervals /
    classify -> applied | rebase | superseded | held, or null for anything that is not a stale timer command (the
    previous behaviour). Unit tests timer-command.test.js (15).
  - accounting-command.js `createCoordinator`: optional `classify`, `domain`, `retain`, `settleProjection`. A stale
    conflict / refused send / changed sealed basis is classified against the fresh read R:
    - rebase: re-planned with the SAME op id and `at`, one CAS PATCH;
    - superseded: original archived to IndexedDB and read back, then a durable marker (`resolution` + `evidence`), fence
      (timeAckCancellations/<id>), re-read, `fenced-reconciled` with `settledWrites:{}`; resumes from the marker after a
      kill/reload;
    - held: archived first, then `hold` + `replannable:false`, kept in `queue`, never re-sent; drain skips it; a dependent
      proceeds only when its domain is disjoint, else it is held (`held-predecessor`). `heldOriginal` rebuilds the exact
      pre-hold record for the archive. New `resolveHeld(id, 'archived-by-user'|'logged-by-user')`. `submit` reports
      `held` / `superseded` for the caller's own command.
    Without `classify` (kill switch) the coordinator behaves exactly as 7e86d4a. Tests: timer-command-coordinator.test.js
    (9, including 7e86d4a's coordinator run over an M2 envelope via vm).
  - index.html (+ www/): coordinator wiring (`classifyAccountingCommand`, `retainAccountingOriginal`,
    `projectSettledAccounting`, `accountingRebaseProven`, `rebaseAccountingInput`), `accountingHeld`,
    `accountingAutoSettle` (kill switch localStorage `ta3-accounting-flag-no-auto-settle=1`), gates ignore held commands,
    Q4 `scheduledSlotCoveredIn` (a covered delayed block is archived, not written), the review block `#accounting-review`
    after `#time-ack-status` (notices, "Kept for review", "Log this time" / "Archive" / "Dismiss" with arm-and-confirm),
    `logAccountingKept` (Q2: one retro entry, id = span end, event key `kept:<id>`, so a double tap or a second tab meets
    the existing entry), `accountingSaving` ("Saving…" for an own in-flight press), `accountingKeepServerOffered` (Keep
    server version withdrawn for ordinary and held timer heads; kept for generic heads, per design),
    `renderOrdinaryProvisional` clears a stale "Tracking paused" line. T3: the Today action strip shows "Stop"
    (`#today-action-stop`) beside "Take over" while another device runs a non-Focus session; `stopAndLog` then takes the
    generic staged stop-and-log path. Script tags accounting-command / timer-command / focus-mode use
    `?v=20261207-task065-m2`.
  - focus-mode.js `restoreFocusProducer`: held commands are not part of the producer lineage.
  - package.json: npm test runs the two new node suites; lint covers timer-command.js.
  - Tests: NEW tests/accounting-stale-command.spec.js (10, mandatory). Updated existing mandatory assertions where the
    intended behaviour changed (x2 users each): G5 (qualification-closure: the retained command now carries `hold` with
    proof U and is shown in #accounting-review), G2-CV1 (same-end: hold reason `edit-source-changed`, review names
    "Second same end"), O1 and 938 (staged-effects: Start archived / Stop held `predecessor-not-applied`; the 938 op now
    settles local-applied with authority operation-landed). tests/accounting-superseded-start.spec.js (TASK-062) seeds
    the kill switch so it keeps testing the pre-M2 path it was written for.
  - scripts/cross-device-acceptance-gaps.json: `gaps: []`; the 5 former gaps (C1-2 x2, C1-5, C1-7 x2) moved to `closed`
    (closedBy TASK-065); the C1-2 "Accounting is unconfirmed" observation gets its resolution ("Saving…").
    scripts/ci-test-report.mjs reads CI_ACCEPTANCE_GAPS_FILE when set (tests only); ci-test-report.test.js keeps
    exercising the waiver logic with a synthetic 2-gap list and adds a test on the committed (empty) list.
  - .github/workflows/ci.yml: MANDATORY_SPECS + tests/accounting-stale-command.spec.js, MANDATORY_COUNT 533 -> 543;
    `fetch-depth: 0` on the unit and accounting jobs (tests read 7e86d4a with git show); RELEASE_WEB_TREE ->
    580afaf8d94d3f4c1065aa294021a0814fdba9a7be780ee207003faea8484169, RELEASE_BUNDLE_TREE ->
    6e461fcff4fee099a19b5f884f1848ddfdbee869ba088e74825b451db6195fe7 (derived for b17b697; the method reproduces the
    7e86d4a pins exactly). Rules SHA unchanged.
  - Not changed: firebase.rules.json, auth, entry schema, doPing guard, _stopHeartbeat paths, crash-detection IIFE, INIT
    restore order, clip/merge/computeGaps, _todayRenderKey, functions/ (accounting modules are not shared there).
tests: see TEST_REPORT "TASK-065". Evidence: D:/ChronaSenseQualificationEvidence/20261207-task065/BUILD_EVIDENCE.md.
blockers: none.
deviations:
  - T1 and T2 landed as one commit: the hold path shares the classification/archive steps with supersede.
  - A Start overtaken by another device is always superseded (archived, Q1), never held, even when part of its time is
    uncovered; the uncovered part is offered through the notice's "Log this time" (Q2). This is what empties the queue in
    C1-7 and the phone fixture.
  - Keep server version is still offered for a generic (non-timer, non-held) head, as the design scopes the withdrawal
    to timer operations.
  - A sub-minute "Log this time" entry records blockIntervalMin 1 (the field's minimum); tsStart/ts carry the exact span.
  - "Exactly one entry on two devices": the review notices are per device (only the device that pressed sees its own
    command), so the two-writer case is proven with two tabs of one device + the id dedupe (entry id = span end).
  - T3 uses the Today action strip, not the active-device banner, which is hidden app-wide by CSS.
  - The acceptance judge got an env override for its own tests only.
risks:
  - Rollback to 7e86d4a: a held Stop goes back to the pre-M2 conflict state there (visible, retained, nothing lost; Keep
    server on 7e86d4a leaves it `captured-time-needs-resolution`, identical to 7e86d4a alone — proven by the baseline
    test).
  - `.today-action-btn` touch target is below 44 px (existing component, unchanged; the new Stop reuses it).
  - End-to-end coverage gaps (unit-tested only): an owner ping in flight during a peer Stop (classifier tests), a held
    command next to an entry edit / scheduled block / ping (coordinator disjoint-dependent test; the browser test covers a
    new Start/Stop only), and the "offline" fault (classification needs a fresh read R, so offline never reaches it).
  - Two tabs of one device pressing "Log this time" within the same few milliseconds: the later capture is coalesced
    (`aliasOf`, never executed) when its facts match; if the two clocks differ, its facts differ (updatedAt/at) and the
    coordinator keeps it as an `occurrence-changed` conflict, which shows the generic recovery banner (Keep server
    version is offered for that non-timer head). No time is lost or duplicated: the entry id is the span end and the
    second command is never applied over the first. Seen once in hosted CI (run 47890895209, coalesced variant).
  - Read-back mismatch is the same coordinator path as archive refused (`retainAccountingOriginal` returns false); it is
    unit-tested through that path, not by corrupting IndexedDB in a browser.

### TASK-065 rework — independent review CHANGES REQUIRED (D:/ChronaSenseQualificationEvidence/20261207-task065-review/REVIEW_REPORT.md)
commits: 0ebfb36 (runtime + unit tests + www mirror), e1d6040 (browser regressions, CI count and pins), docs commit after.
changes:
  - MF1 byte-exact archive: `retain(owner, record, slot)` returns the copy READ BACK; `archived()` compares JSON bytes
    (`exactCopy`). The exact original is written to its own IndexedDB slot (`<owner>\u0000original\u0000<id>`,
    `putOriginal`/`readOriginal`) before ANY automatic change: settle as superseded, hold, rebase (sealed-unsent and
    conflict paths) and adopt-as-applied. Mismatch, IndexedDB error or a failed read: nothing changes. An inspect failure
    leaves a conflict/unknown command byte-identical.
  - MF2 proof: Start/Resume/Takeover archived only when N1/N2/N3 AND `peerOvertook` (newer timer revision, another op id,
    another device as writer); otherwise held (`outcome-unknown`, `not-overtaken-by-peer`). No seam tolerance: all gaps
    (`gapsIn`) are kept; a Stop with any gap is held with them. Loggable review items never age out (the 7-day filter
    applies only to notices without loggable time) and are shown after a device-id change (uid + owner match).
  - MF3 send-time re-check: "Log this time" stages `keptLog` input; `prepareKeptLog` checks R under the account lock and
    archives the log (`kept-span-covered`) on any overlap; `auditAccountingWrite` records concurrent coverage after the
    ACK and the review list shows it. `resolveLogged`: a held command is `logged-by-user` only when a fresh read shows its
    span covered; it resumes after a reload from the `kept:<id>:` receipt. Post-fence coverage `recheck` on settled
    records.
  - MF4 one-press Stop: `stopAndLog` -> `stopRemoteSession` (press-time refusal when the clock is behind the session
    start; entry built for any positive duration) with `inputExtra.remoteStop`; `prepareRemoteStop` re-plans from R at
    send time (current start after an auto-log, same CAS PATCH as the timer stop) or holds (`stop-endpoint-before-session`,
    `session-changed`, `session-paused`, `stop-span-covered`, `stop-endpoint-taken`). Sealed-unsent commands whose
    basis moved are re-planned (new handler) instead of trapped.
  - MF5 Q4: `scheduledSlotCoveredIn` archives when confirmed non-scheduled work covers the whole slot, or when template
    entries cover >= 50 % measured as a union (`accountingUnionWithin`); otherwise writes.
  - MF6: `accountingKeepServerEligible` (Focus or non-timer only; kill switch restores pre-M2 except held/settling);
    `timeAckUserAction('keep-server', headId)` re-checks at press time; `coordinator.cancel` refuses held, settling and
    non-`cancellable` heads; a non-Focus timer server-source conflict is held (`timer-command-conflict`).
  - MF7: `household-my-day.js` timer card shows Stop (`#household-timer-stop`) beside Take over for a remote non-Focus
    session; 44 px card buttons (`household-my-day.css`); review buttons 44 px.
  - Cache tokens -> 20261207-task065-m2r (accounting-command.js, timer-command.js, household-my-day.js/.css); www/
    mirrored; CI MANDATORY_COUNT 565, pins web 1020ad1a…, bundle 0d9a15aa… (0ebfb36); CODEMAP, DECISIONS #49 rework.
tests: TEST_REPORT "TASK-065 rework". Evidence: BUILD_EVIDENCE.md "Rework".
deviations:
  - The earlier deviation "Keep server version is still offered for a generic (non-timer, non-held) head" stands only
    for non-timer heads; every timer head (ordinary, one-press Stop, switch, Away/Break, ping, auto-log, takeover) except
    Focus is excluded.
  - Per-fix commits were not practical: the seven fixes share the archive, coverage and classification paths. Each
    must-fix maps to the runtime commit 0ebfb36 and named tests (BUILD_EVIDENCE.md "Rework").
risks:
  - A peer's manual entry written in the sub-second window between this device's read and its PATCH is detected after
    the ACK and shown, not prevented (a timer guard would refuse the owner's pings). DECISIONS #49.
  - Gaps under 1 s are evidence only, not "Log this time". Sub-minute entries show as 1 minute in minute-based outputs
    (insights maps, focus wallet); the entry keeps exact tsStart/ts (DECISIONS #49).

### TASK-065 rework, part 2 — MF6 liveness (20f6ec9), after hosted CI 47930713337
- Hosted CI 47930713337 (head 8c12752) failed on the MF6 consequence: Keep-server tests for Quick Save / Undo / an
  ordinary Start (timer commands) in accounting-staged-effects (4 x2) and accounting-release-artifacts (1 x4). A head
  refused Keep server could also stay blocked in an unclassified conflict with no recovery action.
- drainLocked now holds such a head (`timer-command-unresolved`, original archived byte-exact first, non-blocking,
  Archive / Log this time) after a completed authoritative read; never offline, never under the kill switch.
- `timeAckUserAction('keep-server')` without an id targets the current head (eligibility re-checked).
- updated mandatory assertions (behaviour intentionally changed by MF6): the five Keep-server tests first assert the
  refusal with no fence, then prove the unchanged pre-M2 fence mechanics under the kill switch.
- Pins for 20f6ec9: web 66d4a096…, bundle b9136fc3… (same method; reproduces c7c78ce).
- Wider shard 1 in 47930713337 also failed accounting-storage-durability "failed capture shows the actual count…" with
  "Execution context was destroyed" during stopAndLog; it passes locally and passed in 47894408268. Re-checked in the
  next hosted run (BUILD_EVIDENCE.md "Rework").

### TASK-065 rework, part 3 — MF6 drain hold withdrawn (9d52bb1), after hosted CI 47935440502
- Hosted CI 47935440502 (c551c95) failed accounting-staged-effects "pending-span reversed automatic clock" (x2 users):
  with the automatic-log head held, Quick Save under a reversed clock rewrote the confirmed parent entry 45 -> 42 min.
  Excluding ordinary commands fixed the O1 reversed-clock Stop but not this case.
- accounting-command.js returns to 0ebfb36 byte for byte; the `timer-command-unresolved` hold text is removed; the
  unit test asserts the plain refusal again. The Keep-server test changes from 20f6ec9 stay (refusal, then kill switch).
- A non-Focus timer command in an unclassified conflict now blocks with "Check now" only (nothing lost or written).
  That recovery is an owner decision: TASK-065 set to blocked with the question (DECISIONS #49 "Open limit").
- Pins for 9d52bb1: web 51203b23…, bundle 838d5bbc…, rules 93f0a774… (same method).
- Wider shard 3 in 47935440502 (plan-linkage-up-next S) was a runner browser crash ("browser.newContext: Target page,
  context or browser has been closed"), not an assertion; re-run locally x3 (BUILD_EVIDENCE.md "Rework").

### TASK-065 MF6 — backed-up "Keep server version" for unclassified timer commands (owner decision 2026-12-09)
- Owner decision (relayed 2026-12-09, D:/ChronaSenseResearch/M2_DESIGN_20261207.md "Owner decision on MF6 recovery"):
  Step 1 = an emergency fallback, only for timer-command conflicts M2 cannot classify. TASK-065 unblocked.
- accounting-command.js: `keepServerBackedUp` under the account lock — a fresh read; refused with nothing changed when
  offline (`inspection-unconfirmed`), classified now (`classified`), still sendable as pressed (`sendable`) or when any
  original cannot be archived and read back byte-exact (`archive-unconfirmed`). The exact original and every queued
  dependent (transitively) are archived to IndexedDB first. A command whose own write is on the server is adopted
  (applied), no fence. Otherwise `settleSuperseded` with `disposition: 'kept-server-by-user'`, `automatic: false`, span
  and gaps. `cancel` routes `cancellable(op) === 'backed-up'` there. New option `spanOf`; `verdictOf(id)` exposes the
  last in-page classification (null = unclassified). A superseded marker resumes even on a `cancelling` command; an
  `accepted` command ignores a later fence.
- timer-command.js: `classifiable(op, reason)`, `spanOf(op, observedAt)`; `isFocus` exported.
- index.html: `accountingKeepServerEligible` returns `'backed-up'` for an unclassified non-Focus timer command that is
  stuck (not transient, not sendable); `confirmAccountingKeepServer` dialog ("Use the saved version?" — "Back up and use
  saved version" / "Cancel"); plain status line and result toasts; review list shows a kept-server record only while
  some of its time is covered by no session ("Log this time" / "Don't log"); `accountingCoverFor` adds entries of the
  command's own activity to coverage; labels "Save" / "Undo". Cache token `?v=20261209-task065-mf6` on
  accounting-command.js and timer-command.js. www/ mirrored.
- Tests updated to the new contract: staged-effects "accepted Save" / "accepted Undo" (the fallback adopts the landed
  command, no fence), "lost cancellation reply" / "unsubmitted work span" and release-artifacts "Keep server fences…"
  (a lost reply with an unchanged server is not offered: sendable), "pending-span reversed automatic clock" (offered,
  dialog Cancel then confirm, original byte-equal in IndexedDB, parent 45 min untouched, nothing counted, later Save
  works). New: stale-command "MF6 fallback … read by 7e86d4a after a rollback"; MF1 asserts the 4:05 Start is never
  offered; 6 coordinator unit tests (order of archive vs fence, four refusals byte-identical, sendable, landed adopt,
  7e86d4a reads the result) and 2 classifier unit tests.
- Pins for 6f36e39: web 3132bbdd…, bundle d3d79b73…, rules 93f0a774… (same method; reproduces 28e9dab). MANDATORY_COUNT 566.
- Known limit (TASK-066 fixes it): production 7e86d4a already lets a Quick Save with the clock behind the last
  same-activity entry shorten that entry (probe: 45 -> 42 min). Step 1 does not add that path, but ship TASK-065 only
  with TASK-066.

### TASK-066 — a backwards clock never moves confirmed time; deterministic recovery of unclassified timer conflicts (owner-direct 2026-12-09)
- (a) Test first: "TASK-066: a Save with the clock behind the last Save is refused…" fails on the TASK-065 head b4332b1
  and on production 7e86d4a (`M2_RUNTIME_REF=7e86d4a`: the Save returns true and the entry ends at 42 min), passes after
  c41a524. index.html `_doQuickSave` refuses before capture when now < the block start, and its reducer refuses an
  extension that would end before the saved end (plain toast, nothing captured, entries and timer unchanged).
  `draftAutoLogBlock` returns null instead of shortening an entry. Production 7e86d4a is affected on its own (probe
  in the evidence folder).
- (b) timer-command.js `recover(op, R, ctx)`: `superseded` / `unclassified-covered` only for a never-landed (N1/N2/N3)
  Save or automatic log whose every entry R already holds as confirmed time of the same activity and energy;
  `held` / `clock-behind` for `observation-end-precedes-source` and `ordinary-end-precedes-start`; otherwise null.
  accounting-command.js: option `recover`, `recoverStale` at the three points where `verdictFor` found no verdict;
  archive + byte read-back before any change (settleSuperseded / holdOperation); an unverified archive changes
  nothing and resets `verdictOf` to null so the MF6 fallback stays offered. index.html: `recoverAccountingCommand`,
  coordinator wiring (off with the kill switch), hold text "this device's clock was behind when it was pressed",
  notice "… was already logged, so this copy was backed up on this device and not logged again." Cache token
  `?v=20261209-task066`. www/ mirrored.
- Tests: 4 rule unit tests, 5 coordinator unit tests (archive before fence, held + non-blocking + Archive, unverified
  archive → unchanged + fallback, null/kill switch unchanged, 7e86d4a reads both outcomes); browser: Save clock (a),
  automatic archive of the covered reversed automatic log + 7e86d4a rollback (0 taps), clock-behind Stop held + new
  Stop logs once + rollback + Archive (2 taps). Updated: staged-effects "pending-span reversed automatic clock" (now
  archived automatically; Save at T+42 refused; parent stays 45 min) and "O1 reversed-clock Stop" (held, not a
  blocking conflict); stale-command "MF6 fallback" keeps the fallback covered with an undecided recovery.
- Pins for ff14225: web f40cae46…, bundle 2ad7875d…, rules 93f0a774… unchanged. MANDATORY_COUNT 569. DECISIONS #50.

### TASK-066 rework — one clock guard for every block path; held clock-behind commands settle themselves (independent re-review 2026-12-09)
- MF-1 (8807187): index.html `accountingClockRefusal` and its helpers. This is the single guard for Quick Save, Switch,
  mid-block Switch, Break start, Break end, Away start, Away end, the legacy staged Stop, ping, automatic log and
  recovery. At the press, a clock behind this session's recorded time is refused with a plain toast and nothing is
  captured; a ping is skipped silently. Planned against the server, it becomes the conflict
  `clock-behind-recorded-time`, which is held. The ordinary Stop and an expired Resume are held as
  `ordinary-clock-behind`. Reducers never write a zero-length or inverted entry. The doPing device guard is unchanged.
  Tests: 9 cases for the phone and PC roles; all 16 clock cases fail on 1a2a05c and on 7e86d4a; Undo passes everywhere
  (user intent).
- SF (aab62c4): `TimerCommand.recover(op, R, { held: true })` and `settleHeld`, called by the coordinator's
  `reclassifyHeld`. A held clock-behind ping, or Stop whose session ended and whose span R already holds, is archived
  through the superseded protocol with no taps. New notices: `held-session-ended`, `held-clock-ping`. The existing
  held-Stop test now expects the automatic archive after roll-forward; a 7e86d4a rollback reads it and sends nothing.
- SF (f516790): `retainAccountingOriginal` records `_accountingBackupFailure`. While it is set, the status line explains
  that the on-device backup is unavailable, and the backed-up Keep server version (which needs it) is withheld.
  `accounting-stale-command` and `zz-takeover-original-device` now call the existing `holdEvaluates` (retained,
  polled evaluates), the fix for the CDP "Execution context was destroyed" artifact.
- 82538f1: `?v=20261209-task066r` on `accounting-command.js` and `timer-command.js`; www/ mirrored.
- Pins for 82538f1: web 8c343344…, bundle b735ff2f…, rules 93f0a774… unchanged. The method reproduces ff14225's
  pins exactly. MANDATORY_COUNT 590. DECISIONS #50 rework addendum, CODEMAP, STATUS (ship together).
- Unit harnesses: notification-reliability's vm world stubs the clock guard and gains a behind-clock ping case;
  entry-validation loads the real guard into endBreak. TASK-026's skewed Break end (resume with no entry) is now refused
  like every other clock path: the Break stays active until the clock passes its start (DECISIONS #50).
- tests/daily-use-reliability.spec.js also calls `holdEvaluates`. Hosted CI 48455460722 failed only on "Quick Save Undo
  restores the owned pending span (new record)", with the same CDP artifact. It reproduces 5/10 locally on 1a2a05c's
  runtime, and passes 20/20 retained. The full spec has 0 failures outside the recorded baseline.
- tests/accounting-storage-durability.spec.js also calls `holdEvaluates`. Hosted CI 48536556484 hit the same artifact once
  in "failed capture shows the actual count…" (10/10 locally before the change; whole spec 7/7 after).

## TASK-066 rework 2 · 2026-12-10 · second re-review (MF-A, owner decision on idle starts, SF-1..SF-4, nits)
- 275e3e4 (tests first): 11 cases for each of the phone and PC roles in tests/accounting-stale-command.spec.js
  (F1, F2, F3, F3b, Q1, Q2, Q3, SF-1, SF-2, SF-3, SF-4); entry-validation asserts the Break-end refusal action.
- 5deda26 (fix), index.html, focus-mode.js, style.css, root and www/:
  - MF-A: `enter-focus`, `focus-exit` (work phase) and `focus-skip-break` join `ACCOUNTING_CLOCK_CHANGES`;
    `accountingClockFloor` and `accountingClockFrameOf` know the Focus phase anchors. Entering Focus behind the running
    block's floor is refused; leaving Focus behind its start is refused with the plain toast (never discarded), and
    `exitFocusConfirm` keeps that toast. Leaving during the Break writes no time and stays allowed.
    `endPomodoroBreak` does not start the automatic next round behind the floor (the Break still ends; toast).
  - Owner decision 2026-12-10: `ACCOUNTING_IDLE_STARTS` + `accountingIdleClockFloor`: an idle Start, Switch, "Same as
    last" that starts the timer, Away or Focus start is refused behind the newest timer-written entry of the same day
    (any device; capped at its own `updatedAt` + 60 s; this device's unconfirmed, non-held captures included).
    `captureOrdinaryTimer('start')` checks it at the press; staged idle starts are re-checked at send time.
  - SF-2: `accountingClockEntryEnd` (timer-written only, write-time capped) for the in-session floor too.
  - SF-1: the coordinator's send-time clock check runs only when no other device overtook the timer
    (`accountingPeerOvertook`), unless the command is rebased and will be sent.
  - SF-3: own clock-behind hold toast. SF-4: a refused Break end offers "Stop without logging" (Reset).
  - Messages name both times. `.toast` wraps inside the screen (max-width 100vw − 32px), so long messages and their
    action stay readable and reachable on a phone. `?v=20261210-task066r2` on style.css and focus-mode.js.
  - Nits: `stopRemoteSession` also refuses behind the owner's last ping; `_accountingBackupFailure` is per account.
- Docs/pins commit: MANDATORY_COUNT 612; release pins web ef1898b2…, bundle 0845aee4…, rules 93f0a774… unchanged;
  CODEMAP, DECISIONS #50 "Rework 2", STATUS, TASKS.

## TASK-066 rework 3 · 2026-12-10 · third re-review (MF-B, SF-A, SF-B, nits)
- f6a9be2 (tests first): 6 cases for each of the phone and PC roles in tests/accounting-stale-command.spec.js (X4 exit,
  X4 skip, X4 start, X4 enter, SF-B, SF-A with the 44 px target), the re-review's X4 shape; 1 unit case in
  timer-command.test.js. All 12 browser cases fail on 03499f3.
- 02e7119 (fix), index.html, timer-command.js, root and www/:
  - MF-B: `accountingFocusCommand(operation)`; the coordinator's send-time clock re-check of staged commands skips Focus
    commands, so a Focus Exit / Skip Break / Focus start whose server floor a peer's entry raised after the press is
    sent as pressed instead of becoming a permanent blocking conflict.
  - SF-B: other staged commands refused only at send time report `recorded-elsewhere-after-press`; `TimerCommand.recover`
    holds them as `recorded-elsewhere` ("your time changed on another device after it was pressed").
  - `?v=20261210-task066r3` on timer-command.js.
- ac1fdec (fix), index.html, style.css, focus-mode.js, root and www/: SF-A (`endBreak`'s "Stop without logging" acts
  only while the same Break, by `breakStartTs`, is active); `.toast-undo-btn` 44x44 px minimum target; focus-mode.js
  `/* global */` for the two page globals it reads. `?v=20261210-task066r3` on style.css and focus-mode.js.
- Docs/pins commit: MANDATORY_COUNT 624; release pins web 7efd4e80…, bundle 58346c9c…, rules 93f0a774… unchanged;
  CODEMAP, DECISIONS #50 "Rework 3", STATUS, TASKS (P1/P2 listed as candidates, not tasks).

## TASK-067 — Partner view freshness: root cause confirmed, blocked on a product decision (branch: task-067-partner-view-freshness, 7e86d4a..)
changed:
  - partner-view-freshness.test.js (new, registered in npm test): characterization tests pinning the root cause. The
    viewer reads only the publisher's `uid_<uid>/shared`; its one writer is publishSharedAccountability() in the
    publisher's open, signed-in, partner-linked app; no Action API / Worker source addresses `/shared`; a node from
    an earlier day (four days ago, or last evening's Plan Tomorrow) reads as `stale`; the same plan published with
    today's dateKey is shown at once.
  - TASKS.md: TASK-067 recorded (source: owner-direct), status `blocked`.
  - No runtime, Functions, rules, www/ or CODEMAP change. Nothing deployed.
blocker: a server recompute cannot be byte-compatible with the client projection (Timeline helpers, live timer,
  entry matching, PlanAuthority.preparation). Any partial server projection needs an owner decision on what the
  partner sees. Options and questions: D:/ChronaSenseQualificationEvidence/20261210-task067/BUILD_EVIDENCE.md
  (recommended: a plan-only `/shared/planUpdate` sibling written by Functions; no rules change needed).
tests: see TEST_REPORT.md "TASK-067".
→ status `blocked` (owner decision needed).

## TASK-067 — Partner sees a plan made outside the app: `/shared/planUpdate` (branch: task-067-partner-view-freshness, bf2f445..)
changed:
  - Decisions recorded in TASKS.md TASK-067 (option D, viewer rules, no rules change, concurrency). Status `review`.
  - partner-plan-update-model.js (new ES module, mirrored to functions/shared/ via build:functions-shared): the allowlist
    boundary for `uid_<uid>/shared/planUpdate`. Builder: `{schemaVersion, timezone, dateKey, updatedAt, basedOn,
    dailyTasksShared, tasks[{id,title,done,when?}]}`. Full list (max 100) only with partnerShareDailyTasks, otherwise
    priorities only (`kind !== 'task'`, max 3). Validator, `isPlanUpdateCurrent` (viewer-day in the publisher's zone +
    `basedOn` equals the app publish's `publisher.updatedAt`), and server dedupe helpers.
  - functions/src/partner-plan-update.js (new): `refreshPartnerPlanUpdate()`. Linked partner required; reads own
    `/shared` with its ETag, then the current plan (Plan Authority's server read, record order), then one conditional PUT
    that writes back every app key as read and adds planUpdate. 412 → retry (max 3) → `contended`. Skips when the app's
    partnerView already shows the plan or an identical bound update exists.
  - functions/src/action-api.js: step 7, after a plan command returns, a best-effort refresh. It is logged as
    `partner-plan-update` / `partner-plan-update-failed` (codes only) and never changes the response.
  - functions/src/user-scoped-rtdb.js: `readOwnPartnerLink`, `readOwnSharedWithEtag`, `putOwnSharedIfMatch`.
    `ownPartnerNodeUrl` pins them to `uid_<bound uid>/partnerUid|shared`, with the ordinary owner token. The PUT requires
    an ETag and a planUpdate.
  - functions/src/plan-read.js: internal `read(target, {recordOrder})`. Every API read still sorts by itemId (unchanged).
  - Viewer: storage.js validates `raw.planUpdate` into `partnerPlanUpdateShared` and clears it wherever partnerViewShared
    is cleared. household-my-day-model.js `partner({update})` → `fromPlanUpdate()`. household-my-day.js card adds
    "Plan updated:", Planned/Done rows, "Progress appears when <name> opens ChronaSense.", and a priorities-only note.
    The publisher (publishSharedAccountability) is unchanged.
  - index.html: loads partner-plan-update-model.js. The release token moves to `20261210-task067` (storage.js + governed
    group, household-my-day*.js); '20261206-task064-m1' is retired in PREVIOUS_RELEASES. www/ re-mirrored.
  - Completion API not wired: it resolves only ended days' items, so it never changes the current-day plan.
  - Tests: partner-plan-update-model.test.js (new, npm test), functions/test/partner-plan-update.test.js (new),
    partner-plan-update-emulator.test.js (new; test:rules-emulator + CI rules job + npm-test-wiring),
    partner-view-freshness.test.js first test updated in this commit, and a household spec TASK-067 case.
  - CODEMAP.md household section; functions/README.md partner refresh + authority row; eslint/lint lists.
  - No rules, accounting/timer, Timeline-helper or client-publisher change. Nothing deployed.
tests: see TEST_REPORT.md "TASK-067 implementation".
→ status `review`.


## TASK-067 rework — review CHANGES REQUIRED fixed: stale planUpdate removed, order-free dedupe, daily list only, cost (branch: task-067-partner-view-freshness, 6bed1c1..)
changed:
  - Review: D:/ChronaSenseQualificationEvidence/20261210-review-067/REVIEW_REPORT.md (MF-1, MF-2, should-fix 1-3, nits).
  - MF-1 functions/src/partner-plan-update.js: when the app view already shows the plan (or the daily list is not
    shared), the refresh no longer stops at "nothing to write". An existing planUpdate is REMOVED by the same
    conditional PUT (`removeOwnPlanUpdateIfMatch`: the node as read minus planUpdate; null when nothing else is left).
    Outcomes: `written` | `cleared` | `unchanged` | `not-shared` | `not-linked` | `contended` | `timeout`. Before this, a task
    marked done then undone kept showing "Done", and a task added then deleted stayed visible to the partner.
  - MF-2 partner-plan-update-model.js `partnerViewAlreadyShows`: compares the app's published list with the plan as a set
    keyed by id (title, done and when per item), never by order. The app folds Claude/MCP items in sorted by id
    (`foldFencedItems`), so a live app publish no longer gets shadowed by "Planned" rows.
  - Should-fix 2 (orchestrator decision): planUpdate exists only while the publisher shares the full daily list. The
    builder returns null otherwise, the validator rejects `dailyTasksShared !== true`, and the viewer ignores such a node.
    The priorities-only copy is removed from household-my-day.js. No item id leaves a priorities-only account.
  - Should-fix 3 `isPlanUpdateCurrent`: rejects a non-finite, <= 0 or > now + 5 min `updatedAt` (the card's guard for
    `publisher.updatedAt`). The card then falls back to the app's own state.
  - Should-fix 1 (cost): `user-scoped-rtdb.js` `withRequestTokenScope(fn)` runs one request in an AsyncLocalStorage
    token scope: every user-scoped domain mints the ordinary owner token once per UID inside it (claim-bearing tokens and
    failed mints are never cached; outside a scope nothing changes). Keyed in the async context, not on a domain object,
    so a spread/decorated domain keeps its overrides (a first attempt returning a fresh domain broke the TASK-012 R1
    rules-emulator test, which decorates the domain; fixed before push). `action-api.js` runs each plan command and its
    refresh in one scope (`tokenScope` dep; read queries unchanged). The refresh reads consent first (a priorities-only publisher costs no plan read), then
    starts every plan read at once. `refreshPartnerPlanUpdateWithin()` puts the whole refresh under `REFRESH_BUDGET_MS`
    (2.5 s): past it, nothing more is written and `timeout` is logged. The command is unaffected
    (`createActionApiHandler({refreshBudgetMs})` lets tests shorten it). The plan read still loads every day's
    collections: relocation is canonical across days, so a single-day read would not be exact.
  - Nits: TASKS/CHANGELOG wording corrected. The pre-existing day-boundary issue is recorded as a candidate in
    planning/PROPOSALS.md (not fixed here). www/ and functions/shared re-mirrored. Release pins re-computed. The
    `?v=20261210-task067` token is unchanged: it has never shipped, and it already covers every changed runtime file.
  - Tests: partner-plan-update-model.test.js (MF-2 with `foldFencedItems`, clock guard, sharing-off),
    functions/test/partner-plan-update.test.js (MF-1 both orders + priorities-only, removal race, transport removal,
    token cache, deadline, Action API timeout/request scope), partner-plan-update-emulator.test.js (MF-1 done->undone and
    add->delete through real plan_set_completion/plan_delete, priorities-only removal, MF-2 with a real plan_create, PUT
    null, cost measurement), partner-view-freshness.test.js (removal writer pinned), household spec rework case.
  - No rules, accounting/timer, Timeline-helper or client-publisher change. Nothing deployed.
tests: see TEST_REPORT.md "TASK-067 rework".
→ status `review`.

## TASK-068 — M4 safety-net repair: known failures (branch: task-068-safety-net-repair, base 7e86d4a)
changes (tests and baseline only):
  - tests/accounting-storage-durability.spec.js: holdEvaluates(test) (existing helper): a page.evaluate on a long app promise could fail
    with Chromium CDP -32000 "Promise was collected", reported as "Execution context was destroyed" (line 174, stopAndLog). Assertions unchanged.
  - tests/ack-room.js (new): shared signed-in server room for stub-Firebase specs (connected, keeps writes, accounting-path listeners,
    the acknowledging transport, entries seeded as e_<id>) and ackReady(). Applied to plan, review-reconciliation, plan-linkage-up-next,
    today-simplification, guided-measurement-loop, learning-plan-ui, daily-routines-ui, coarse-life-evidence, my-day-timeline.
  - tests/smoke.spec.js: its stub gets the same room (serverRoom option, seeded entries); tests/time-ack-undo.spec.js waits for the four
    accounting sources before Start.
  - tests/calendar-native-plan-identity.spec.js: release token read from index.html; the governed-token assertion covers import-map modules.
  - scripts/ci-known-failures.json: 297 -> 227 (70 removed after 3/3 repeats). Nothing added.
tests: see TEST_REPORT "TASK-068". Evidence: D:/ChronaSenseQualificationEvidence/20261210-task068/BUILD_EVIDENCE.md.
blockers: none.
deviations: 227 known failures remain (classified in the evidence); real-bug candidates C-1..C-3 are recorded, not fixed.

## TASK-068 rework — independent review MF-1, MF-2 (branch: task-068-safety-net-repair)
changes (tests, ci.yml count and docs only; no app code):
  - tests/ack-room.js: plansAtPageClock(plans, nowTs): seeded plan updatedAt/doneAt newer than nowTs-1h are restamped to nowTs-1h. Used by
    tests/plan.spec.js and tests/plan-linkage-up-next.spec.js openApp. MF-1: "G: a removed planned item is still shown as Removed" failed every
    day after 18:00 UTC because the seed carried the runner clock while the page clock was mocked to 18:00. Audited every ack-room spec and smoke:
    no other spec mixes a runner-clock seed with a mocked page clock.
  - tests/smoke.spec.js: the C-1 test now runs with the server room, asserts its precondition (manual entry hydrated in the page and on the server,
    template due) and is marked test.fail() after it (candidate bug C-1, tracked separately); new variant with the manual entry on the server only
    and an empty device (openApp deviceEntries option), also test.fail().
  - .github/workflows/ci.yml: WIDER_COUNT 1111 -> 1112 (the added smoke case). scripts/ci-known-failures.json unchanged (227).
tests: see TEST_REPORT "TASK-068 rework". Evidence: D:/ChronaSenseQualificationEvidence/20261210-task068/BUILD_EVIDENCE.md section 6.
blockers: none.
deviations: none. Merge note: TASK-066 also adds holdEvaluates to tests/accounting-storage-durability.spec.js and edits ci.yml; keep one call, add the WIDER_COUNT deltas.

## TASK-069 · 2026-12-11 · C-1: scheduled auto-log waits for confirmed hydration (base 5aae802; production 7e86d4a)
- Branch `task-069-c1-autolog-hydration` from origin/task-066-quick-save-clock-auto-recovery 5aae802 (unchanged while
  this ran), merged with c1-autolog-investigation 3622a58 (the failing C-1 spec) in 91ae377.
- b5da521 (fix), index.html, root and www/ (no versioned script changed, so no ?v= change; storage.js untouched):
  - `prepareAccountingObservation` (`scheduled-log`): the coverage check on R (`scheduledSlotCoveredIn`) runs whatever
    `accountingAutoSettle()` says; without `TimerCommand` the block waits (`scheduled-coverage-unavailable`).
  - `hydrateAccounting` marks this session's confirmed read (`markAccountingConfirmedSync`,
    `window._accountingConfirmedSync = owner:generation`) and retries the producer; `accountingHydratePending`.
  - `scheduledAutoLogReady()` gates `autoLogDueTemplates` (non-`captureOnly`); `scheduledSlotConfirmedCovered(entry)`
    applies the send-time rule to the confirmed server view (`_accountingRawEntries`).
  - `recoverAccountingCommand` -> `recoverScheduledLog`: a never-landed scheduled block overtaken by the same occurrence
    on R or by coverage settles through the superseded protocol (two devices due at once no longer leaves a blocking
    `original-source-changed`).
  - `applyAutoTemplateEntries` toasts "Auto-logged" only for blocks present in `entries`.
  - entry-validation.test.js: harness stubs for the gate + a producer-gate unit case.
  - tests/c1-scheduled-autolog-coverage.spec.js: C-1 markers removed; 28 cases (13 per role, phone 390x844 mobile UA and
    PC 1366x900, + 2 two-device cases).
- 1ee7820 (test): tests/accounting-first-start-upgrade.spec.js "conflicts stored by the first release…" replays the first
  release's early scheduled capture explicitly (its fixture relied on the C-1 pre-hydration capture).
- Docs/pins commit: MANDATORY_SPECS += the C-1 spec, MANDATORY_COUNT 652; release pins web 9e40747f…, bundle d1787f12…,
  rules 93f0a774… unchanged; DECISIONS #51; CODEMAP; TASKS TASK-069 (status review).
- b819bc7 (fix): hosted CI 48682212932 failed `bounded-history-recovery.spec.js` (a)(b)(c) on this branch only (CDP
  "Promise was collected" on the `_startTimer` evaluate). Bisected with 6-repeat runs against base 5aae802 (19/19 pass):
  the trigger is the extra `.then()` hop the marker added on the hydrate submit path (with it 2-5/6 fail; without it 6/6),
  not the marker's own work. The marker now runs inside `accountingOutcome's` existing callback through an optional
  observer argument (try/catch: it never changes an outcome); the drain path marks without re-reading the intake (the
  gate checks pending reads). Behaviour unchanged. www mirror; pins recomputed.
- Pins commit: release pins web 009b63a1…, bundle ec7ad0df…, rules 93f0a774… unchanged.

## TASK-069 rework 1 · 2026-12-11 · the device that loses a two-device race is never jammed (review CHANGES REQUIRED)
- Review: D:/ChronaSenseQualificationEvidence/20261211-review-069/REVIEW_REPORT.md (MF-1, SF-1..3, N1..N3).
- d43e244 (fix), index.html, root and www/ (no versioned script changed, so no ?v= change; storage.js, rules,
  accounting-command.js, timer-command.js untouched):
  - MF-1: `reconcileAccountingServer` calls `scheduledLogOvertaken(raw, operation)` /
    `keepServerForScheduledLog(raw, operation)`: "Keep server version" for a sent scheduled block whose own patch is not
    on R settles it when R holds the occurrence (another device's block, edited or deleted there) or covers the slot;
    the exact original is kept in IndexedDB and read back byte for byte first (unverified -> nothing discarded, stays
    `cancelling`, retried). A genuinely uncovered block (key absent, slot uncovered) is never discarded.
  - `accountingKeepServerEligible`: not offered for a scheduled block that may still be sent (`sealed`, `pending`,
    `unknown/write-unconfirmed`).
  - N1: `recoverScheduledLog` loses its unreachable "absent and covered" branch (reason is always
    `already-logged-by-another-device`). N2: `scheduledSlotConfirmedCovered` memoized per confirmed view
    (`_scheduledCoverageMemo`) and run before `scheduledAutoLogReady()` in `autoLogDueTemplates`. N3: comment on the
    drain-path marker.
  - tests/c1-scheduled-autolog-coverage.spec.js: `open()` takes `templates`; 8 deterministic forced-race cases.
- aa7606a (test): race assertions ignore a confirmed read a source listener captured a moment ago.
- Docs/pins commit: MANDATORY_COUNT 660; release pins web ffbbb692…, bundle b552ec29…, rules 93f0a774… unchanged;
  DECISIONS #51 (two-device bullet, limit 3 rewritten as a new limit (SF-2), limit 5 kill-switch head of line (SF-1),
  limit 6 residual, rollback note); CODEMAP; TASKS TASK-069 (rework 1 block, status review).

## TASK-069 rework 2 · 2026-12-11 · a block fenced on an earlier build never jams the device (re-review APPROVE WITH NITS)
- Re-review: D:/ChronaSenseQualificationEvidence/20261211-rereview-069/REVIEW_REPORT.md (SF-A, SF-B, X4). b81a1e8 stays
  the fallback candidate; this work is on top of it.
- b9ed67d (fix + tests), index.html, root and www/ (no versioned script changed, so no ?v= change; storage.js, rules,
  accounting-command.js, timer-command.js untouched):
  - SF-A: `scheduledLogOvertaken` also returns true when the occurrence's key is absent and the slot uncovered (reconcile
    runs only after the permanent fence, so the block can never land). A block fenced by "Keep server version" on
    247186f / 5aae802 / production 7e86d4a whose write never arrived settles on the first drain after the upgrade;
    `keepServerForScheduledLog` archives the exact original and reads it back byte for byte first (else nothing settles).
    Not confirmed time; not re-logged (event key settled). An unresolved key (alias conflict) still refuses.
  - tests/c1-scheduled-autolog-coverage.spec.js: the spec's server can serve an earlier commit's runtime from git
    (`runtime`, and `C1_RUNTIME_REF=<sha>` for red baselines); 3 upgrade tests (stuck state produced on 5aae802,
    247186f, 7e86d4a); the synthetic rule test now expects the uncovered case to settle with its archive and an alias
    conflict to refuse.
- 7321fab and 03d0723 (test only, tests/accounting-stale-command.spec.js): X4 skip (TASK-066)
  reconnects at 52.5 and ends the resumed 1-minute work session at its planned end (53) before Exit at 70, so the
  outcome no longer depends on a Focus re-sync race; "mixed builds" (:500) polls the queue empty before its snapshot.
- Docs/pins commit: MANDATORY_COUNT 663; release pins web 29ef6498…, bundle 90b3fa76…, rules 93f0a774… unchanged;
  DECISIONS #51 (Keep-server rule, "Never discarded silently", I2, limit 6 rewritten, limit 7 = SF-B, rollback note);
  CODEMAP (scheduledLogOvertaken description); TASKS TASK-069 (rework 2 block, acceptance, status review).

## TASK-070 · 2026-12-11 · Away after a ping logs from the task start; "Same as last" never logs an empty or 24 h window
- Source: TASK-066 re-review findings P1 (20261210-rereview-066b) and P2 (20261211-rereview-066c); pre-existing, also on
  production 7e86d4a. Stacked on the frozen candidate 9633129 (TASK-065 + 066 + 069). Red zone (timer / accounting).
- d715bfe (fix + tests), index.html, root and www/ (no versioned script changed, so no ?v= change; storage.js, rules,
  timer-command.js, accounting-command.js untouched):
  - P1: `startAway` logs the running block from `taskStartTime || blockStartTime` (was `blockStartTime`, which a ping
    moves while logging nothing), like Stop, Switch, Break and Quick Save.
  - P2: new pure `sameAsLastWindow(dateKey, startVal, endVal, now, intervalMin)`; `quickLogSameAsLast` refuses an empty
    window before capture (toast, nothing logged, no timer started) and reads a midnight crossing so it does not end
    later than now.
  - tests/accounting-away-same-as-last.spec.js: 28 cases (13 per role, phone 390x844 mobile UA and PC 1366x900, plus 2
    two-device), mandatory; `T070_RUNTIME_REF=<sha>` for red baselines. CI: MANDATORY_SPECS + MANDATORY_COUNT 691.
- 95aa3fd (test only): wait for a quiet accounting queue before each press; fill and press the retro bar in one step.
- 6e53d34 (fix): an empty window caused by this device's clock being behind the last timer entry keeps the TASK-066
  clock refusal and message (mandatory Q1, both roles, had shown the P2 message).
- Docs/pins commit: release pins web c6cf43ca…, bundle db03184b…, rules 93f0a774… unchanged; DECISIONS #52; CODEMAP
  (TASK-070 bullet, `sameAsLastWindow`); TASKS TASK-070 (status review).

## TASK-071 · 2026-12-11 · Partial logs while a timer runs move the session cursor; quick-retro Log never logs an empty or 24 h window
- Source: TASK-070 review (20261212-review-070) SF-1a/b, SF-2, N3; pre-existing, reproduced on 01f9a02, 9633129 and
  production 7e86d4a (probes R1-R6). Stacked on 01f9a02 (TASK-070). Red zone (timer cursor / entry-creating paths).
- fcb3ce4 (fix + tests), index.html, root and www/ (no versioned script changed, so no ?v= change; storage.js, rules,
  timer-command.js, accounting-command.js untouched):
  - `_doQuickSave(activity, energy, details)`; `saveEntry` (full log form) now calls it with the form's fields: logs from
    `taskStartTime || blockStartTime` and moves the cursor to now in the same command (owner-only, TASK-066 clock
    guard, Undo rewinds the cursor, its own double-submit guard `_logFormSaving`); refused during a Break.
  - New `runningSessionWindow` / `planRunningSessionWindow` / `draftCarveRunningSession` / `rememberWindowUndo` /
    `carvedToastText`: an explicit window that reaches past the cursor (quick retro, Log past block new entry, Same as
    last while running, common log) is cut out of the running session (the session's task logged up to the window, the
    cursor moved to its end, a later ping kept); refused when it ends after now, lies inside another device's timer, or
    the clock is behind. `undoCursorTarget` accepts `timerCursor.blockThrough`.
  - `quickRetroLog` reads two-time windows with `sameAsLastWindow`; `refuseEmptyRetroWindow` is shared with
    `quickLogSameAsLast` (TASK-066 clock refusal kept). Same as last while running: refusal and success toasts no longer
    say "timer started" (N3); with nothing running it refuses a window that ends after now.
  - tests/accounting-partial-log-anchor.spec.js: 37 cases, mandatory; `T071_RUNTIME_REF=<sha>` for red baselines.
    entry-validation.test.js: harness gains the new functions; two TASK-026 quick-retro crossing cases are pressed just
    after midnight (a crossing typed at noon is now read into the past); two new TASK-071 unit cases.
- 12bcb2d (test only): fire a due ping before each press; end Breaks by hand before they end on their own.
- e9dbe92 (test only): staged-effects "qualified writer manual-form" runs with a timer (the form logs nothing idle) and
  asserts the moved cursor.
- 0b774f9 (test only): the TASK-066 clock-behind Save case fires its due ping and waits for no pending operation before
  its final Save (a race with the page's own ticker, also present on 01f9a02).
- 02da540 docs/CI commit: ci.yml MANDATORY_SPECS + MANDATORY_COUNT 728 (691 + 37), release pins web 5e7bf729…, bundle
  2e32daaf…, rules 93f0a774… unchanged; DECISIONS #52 corrected (claim, limits 2 and 3) and #53; `startAway` comment;
  CODEMAP (TASK-071 bullet, Quick-Retro Bar functions); TASKS TASK-071 (status review); TEST_REPORT TASK-070 red
  numbers corrected.

## TASK-072 · 2026-12-12 · Undo never loses session time; Log past block never logs an empty or 24 h window
- Source: TASK-071 review (20261212-review-071) SF-1, SF-2, SF-3, N1, N3; probes P1, P1b, P7, P9, P13. Stacked on 056e4db
  (TASK-071). Red zone (Undo of the timer cursor; the coordinator's Undo receipt check).
- a14a30c (fix + tests), index.html, root and www/ (no versioned script changed, so no ?v= change; storage.js, rules,
  timer-command.js, accounting-command.js untouched):
  - SF-1: `undoCursorTarget` rewinds the session cursor past a ping (the block start stays where the ping put it); the
    coordinator's Undo receipt check accepts a server timer changed only by pings since the action
    (`accountingUndoTimerPingedSince`: `TimerCommand.sameSession`, block start and revision forward). An Undo whose
    action moved the cursor (`timerCursor`) and can no longer rewind it is refused before staging (`UNDO_SESSION_MOVED`),
    in `undoLastAction` and `requestAcknowledgedUndo`: the entries stay.
  - SF-2: `saveRetroEntry` new blocks in the plain form read their window with `sameAsLastWindow` (empty refused via
    `refuseEmptyRetroWindow({ modal })`, crossing read into the past); equal times refused for every new block;
    prefilled/edited blocks stay anchored to their start day; `openRetroLog` starts at now when the last entry ends
    later than now.
  - SF-3: `runningSessionWindow` refuses a timer with no owning device with "Save or stop the timer first, then log this
    time" (was the "another device / take over" text). N1: `draftCarveRunningSession` writes `onPlan: true` like Stop.
    N3: `sameAsLastWindow` flags a crossing over 16 h (`RETRO_CROSSING_MAX_MS`); the form, `quickRetroLog` and
    `quickLogSameAsLast` refuse it (`refuseLongRetroCrossing`).
  - tests/accounting-undo-cut-log-past.spec.js: 25 cases, mandatory; `T072_RUNTIME_REF=<sha>` for red baselines.
    entry-validation.test.js: harness gains `RETRO_CROSSING_MAX_MS` and `refuseLongRetroCrossing`; the TASK-026 retro modal
    crossing case is pressed just after midnight (typed at noon it is now read into last night); two new TASK-072 cases.
- 5a40fcf docs/CI commit: ci.yml MANDATORY_SPECS + MANDATORY_COUNT 753 (728 + 25), release pins web 469c4dca…, bundle
  3db2d08c…, rules 93f0a774… unchanged; DECISIONS #53 limit 5 marked fixed + addendum, #54; CODEMAP (TASK-072 bullet,
  Quick-Retro Bar functions); TASKS TASK-072 (status review).
- cddc8ac (test only): tests/accounting-staged-effects.spec.js, 3 cases per user (hosted CI 48945440513 shard 2/3): the
  Undo of a Quick Save whose session moved on (Focus + transfer; takeover + Stop on another device) is now refused
  (entries and the newer timer asserted unchanged; it used to delete the saved block); the retro-midnight writer's
  23:50-00:10 typed during the day is last night (timestamps one day earlier; staged-frame assertions unchanged).

## release-rc1 · 2026-12-12 · Household My Day spec isolation fix (test only)
- 40f996d (test only, tests/household-my-day.spec.js; no product, rules, functions or www/ file changed):
  - `open()` reads the person's `rooms/uid_<uid>/entries` from the emulator. When the newest non-deleted entry ends at or
    after real time (left by an earlier test that fast-forwarded its page clock 02:05), the page clock is installed at
    that end + 1 s, never earlier than real time. The TASK-066 idle-Start clock floor (5deda26) is unchanged. A page is
    never placed behind an entry, so no refusal is bypassed.
  - The Meal Prep test installs its own paused clock only when `open()` has not (a second install would move the clock
    back to real time).
  - New `callApp(page, name, ...args)`: runs an async app function in the page, stores its outcome there and polls for
    it. "tracking strip" uses it for startBreak, startAway, enterFocusMode and confirmExitFocus. The direct
    `page.evaluate` intermittently failed with CDP "Promise was collected" (Playwright: "Execution context was
    destroyed"), also at 3ebb2be (2/10 alone). A throw, a rejection or a wrong returned value still fails the test.
- No assertion was removed or relaxed. No retry was added. Pins are unchanged (web 759da265…, bundle d8b3b236…,
  rules 93f0a774…).

## TASK-073 · 2026-12-12 · Review follow-ups: edit to equal times; take-back Undo; abandoned scheduled slot offered once
- Source: TASK-072 review (20261212-review-072) N-A, N-D; TASK-069 rework 2 re-review (20261212-rereview-069c) SF-1,
  SF-2, N-2 (F-069a); owner decision M2 Q2. Stacked on cdac4f7 (TASK-072); next train after release-rc1. Red zone (Undo of
  the timer cursor; accounting review of settled scheduled blocks).
- ab50a83 (fix + tests), index.html, root and www/ (no versioned script changed, so no ?v= change; storage.js, rules,
  timer-command.js, accounting-command.js, household-my-day.* untouched):
  - Item 1: `saveRetroEntry` refuses equal start and end times in an edit (single, merged, untracked): "Not saved: … is
    an empty time window. Set a start and an end time, or delete the entry instead." The form stays open; a genuine
    overnight edit still crosses midnight from its own day.
  - Item 2: `undoServerTimerMovedOn(action)` runs the coordinator's Undo receipt check (`accountingUndoTimerPingedSince`)
    on `_accountingRawTimer`; `requestAcknowledgedUndo` refuses with `UNDO_SESSION_MOVED` before staging when it fails.
    Takeover, take back, Undo is no longer held "for review"; nothing is queued or written.
  - Item 3: `accountingAbandonedScheduledBlock(operation)` + `accountingReviewItems`: a `scheduled-log` settled
    `fenced-reconciled` / `keep-server` whose occurrence is absent on the server and whose slot is not covered (C-1 rule)
    is listed once as `kept-server` / `scheduled-not-logged` ("Scheduled block · … was not logged: you kept the saved
    version…") with the existing "Log this time" / "Don't log". Read only; never logged automatically.
  - tests/accounting-task073-followups.spec.js: 6 cases, mandatory; `T073_RUNTIME_REF=<sha>` for red baselines.
    tests/c1-scheduled-autolog-coverage.spec.js: +2 cases ("TASK-073 (F-069a)", log / don't log) and a no-row assert in
    the winner edit/delete and kill-switch covered cases (controls).
- 43eefe4 docs/CI commit: ci.yml MANDATORY_SPECS + MANDATORY_COUNT 761 (753 + 8); DECISIONS #51 corrected (the settle is silent
  by itself; what 7e86d4a last said; the archived original is not user-visible; N-2), #54 pointer, #55; CODEMAP (TASK-073
  bullet, `undoServerTimerMovedOn`); TASKS TASK-073 (status review).
- cdb4ff4 pins commit: release pins web 0743e654…, bundle fba55065…, rules 93f0a774… unchanged (was web 469c4dca…, bundle
  3db2d08c… at cdac4f7; the same method reproduces both).

## release-rc2 · 2026-12-13 · TASK-073 on production main 3428f52 + review follow-ups (SF-1, SF-2, rc1 SF-1)
- Base: origin/main 3428f52 (release-rc1). Built by claude1 as integrator; independent review by another account before it
  ships. Red zone (accounting review / "Log this time"; Undo of the timer cursor via TASK-073).
- TASK-073 rebased (20261213-review-073: APPROVE WITH NITS, gate `approved`): ab50a83, 43eefe4, fd1642f cherry-picked
  (1e260d2, d2276e7, b55e870); CHANGELOG / TEST_REPORT conflicts resolved by keeping both sides. cdb4ff4 (TASK-073's own
  pins, computed on cdac4f7) dropped; the TASK-073 entry above still names it as built on its branch.
- fe84a90 (fix + tests), index.html, root and www/:
  - SF-1: `prepareKeptLog` counts an entry already on the server under the same id as coverage unless its `_csWrite`
    names this command. Two devices pressing "Log this time" for the same slot build the same id (the gap's end); the
    second now settles through the superseded protocol ("Another device already logged that time; nothing was logged
    twice.") instead of staying `unknown / original-source-changed` with saving and editing waiting until Keep server
    version. `recoverKeptLog` (routed from `recoverAccountingCommand`) does the same for a send refused because both
    were sealed before either landed (own write provably never landed: N1/N2/N3; the server now covers its time).
  - SF-2: the `scheduled-not-logged` row carries the block's energy; `logAccountingKept` uses it when no earlier entry
    of the activity has one (was `deep`). An earlier entry's energy still wins.
  - rc1 review SF-1 (test only): tests/time-ack-undo.spec.js `savedSession` polls the page's `taskStartTime` (20 s)
    instead of reading it once after polling the server; the expected value is unchanged.
  - tests/c1-scheduled-autolog-coverage.spec.js +5 mandatory cases: SF-1 ordered (each device as the winner; the loser's
    authoritative read is held until the winner landed) and simultaneous (both PATCHes held until both are sealed);
    SF-2 with and without an earlier entry. ci.yml MANDATORY_COUNT 761 -> 766.
  - Docs: DECISIONS #55 limit 4 (20261213-review-073 N-2: the row can also appear later for a block settled because its
    slot was covered, if the covering entry is deleted) and the rc2 amendment; CODEMAP (`recoverKeptLog`); TASKS TASK-073
    owner `claude2`, source "orchestrator-planned follow-ups from independent reviews under the owner's continuous-
    engineering directive" (N-4), status `approved`, rc2 record.
- dfc0e75 pins commit: web 0657eb9d…, bundle 20112941…, rules 93f0a774… unchanged (was web 759da265…, bundle d8b3b236…
  at 3428f52; D:/t/pins.mjs reproduces both). index.html is the only runtime file changed vs 3428f52 and carries no
  token, so no ?v= change. sw.js, storage.js, timer-command.js, accounting-command.js, rules, functions untouched.

## TASK-079 · 2026-12-13 · RC3 reliability follow-ups (rc2 review SF-A, SF-B, N-1; validPlanDate)
- Branch task-079-rc3-followups from origin/main 3d14ece (release-rc2 live). Built by claude1 (Claude sub-agent).
  Red zone (accounting recovery of a "Log this time" command; review-list logging): gate `approved`.
- 6d9e143: TASKS entry (source: orchestrator-planned follow-ups from independent reviews, same sourcing as TASK-073).
- 19bdf44 (fix + tests), index.html root and www/:
  - SF-A: `keptLogWhollyCovered(operation, raw)`: every record of a "Log this time" command is a create whose whole
    span R's confirmed coverage holds. `recoverKeptLog` now also settles a `U` landing (the winner edited its entry
    before this device re-read) when it holds, through the same archive-first superseded protocol; N1/N2/N3 unchanged.
    `reconcileAccountingServer` ("Keep server version") returns the server frame for such a command instead of throwing
    `captured-time-needs-resolution` (also releases a command left `cancelling / keep-server` by 3d14ece after the
    upgrade). A partly covered or tombstoned span stays on today's path (retained, nothing discarded).
  - N-1: `logAccountingKept` uses the gap's end as the entry id, or the nearest free id below it (at most 1 min) when that
    id is already held in local entries or `_accountingRawEntries` (a trimmed or deleted earlier entry); a moved id is
    appended to the event key (`@<ids>`) so it is a new press, not a repeat of the first. Never overlaps or rewrites an
    existing entry; two devices with the same view still build the same id.
  - plan-tomorrow-model.js (root, www/, functions/shared): `validPlanDate` answers false for an impossible date (was a
    RangeError from `toISOString`). plan-tomorrow.test.js +1 test. calendar-plan-model.js untouched (governed ?v= group;
    its guard comment is now stale but harmless, left for a future token move).
  - tests/c1-scheduled-autolog-coverage.spec.js +7 mandatory cases ("TASK-079 (rc2 review SF-A)": settles on this
    build, after an upgrade from b55e870, and by Keep server version; controls trimmed / deleted stay retained;
    "(… N-1)": trim and delete, the re-opened gap logged once). ci.yml MANDATORY_COUNT 766 -> 773.
  - Docs: DECISIONS #55 rc2 amendment corrected (SF-B: edited-since, ordered pre-fix N-2, tombstone, rc1 MF6-only
    limits) and #59 (numbered #59 because #56-#58 are held by the TASK-074/075/076 branches); CODEMAP.
- 62b1307 pins: web fc2ba97c…, bundle 26f3d6b4…, rules 93f0a774… unchanged (was web 0657eb9d…, bundle 20112941… at
  3d14ece; D:/t/pins.mjs reproduces both). No ?v= change: index.html carries no token, plan-tomorrow-model.js is a bare
  import outside the governed map. storage.js, timer-command.js, accounting-command.js, sw.js, rules untouched.

## TASK-080 · 2026-12-13 · CI attempt-1 wider-shard races (TASK-077 review §8)
- Built by claude1 (Claude sub-agent) on branch ci-shard-cascade-fix from origin/main 3d14ece (3cc18ba, c5f3282);
  rebased by claude2 onto origin/main 4bdc9e7 (release-rc3 live) as task-080-ci-race-fixes with no conflict
  (`git range-diff`: both commits identical). Tests and CI only: gate `done`.
- Diagnosis (D:/ChronaSenseQualificationEvidence/20261213-ci-cascade/DIAGNOSIS.md): no cascade. The ~45-50 failures per
  failed wider shard are the recorded known-failure baseline; each failed attempt 1 was blocked by one test race.
- fcad0aa: tests/task-completion.spec.js "real production UI ..." waits for the Undo to settle (row not `aria-busy`,
  completion `unfinished`) before opening the row menu. tests/daily-routines-ui.spec.js "scheduled Focus linkage ..."
  waits for `focusStartTime`, asserts `takeOverSyncedFocusTimer()` resolves true and awaits `confirmExitFocus()`.
  scripts/ci-test-report.mjs: `CI_BLOCKING_EVIDENCE_DIR` copies the trace and error context of each failure outside
  the baseline into `<dir>/<n>-<test>/` (+2 tests in scripts/ci-test-report.test.js); scripts/ci-run-wider.mjs sets
  it to `wider-<shard>-evidence`; .github/workflows/ci.yml uploads `evidence-wider-<shard>-attempt-<n>` on failure
  (14 days; the name avoids the regression-report job's `wider-*` pattern); .gitignore `wider-*-evidence/`.
- 40a0f7c: tests/accounting-extension-mv3.spec.js and tests/zz-overnight-integration.spec.js use the existing
  `holdEvaluates(test)` (TASK-068) against the CDP "Promise was collected" artefact; assertions unchanged.
- No served file changed: release pins unchanged from main (web fc2ba97c..., bundle 26f3d6b4..., rules 93f0a774...;
  D:/t/pins.mjs on the rebased head reproduces them).

## TASK-081 · 2026-12-13 · F-066x: Focus Exit right after waking past the planned work end no longer credits the sleep
- Branch task-081-exit-race from origin/main 4bdc9e7 (RC3 live). Built by claude2 (implementation sub-agent).
  Red zone (Focus timer accounting, entry duration): gate `approved`.
- Root cause: the Focus producer counts its phase down one second per interval tick (`tickFocusProducer`) and is not
  re-synced to the clock on waking, so a device that slept past the planned work end has not ended the session yet.
  `confirmExitFocus` logged the work entry up to the press, while every other path (ticker, `endWorkSession`, the
  reload restore) ends it at `focusStartTime + pomodoroWorkMin`. Reproduced on 4bdc9e7, both roles: a 25-minute
  session started at 50 and exited at 90 logged `[50,90]`; exited at 650, `[50,650]` (a 10-hour entry).
- 8ffbd8b (fix + test), focus-mode.js root and www/: `confirmExitFocus` ends a work-phase entry at the earlier of the
  press and the planned end, which is the entry `endWorkSession` writes (same id and content, so a ticker end racing
  the Exit cannot write a second, overlapping row). Exit before the planned end is unchanged; `_stopHeartbeat` still
  runs on the clean exit (Hard Rule 4). index.html `focus-mode.js?v=20261213-task081` (root and www/).
  tests/accounting-stale-command.spec.js +1 mandatory case x2 roles ("F-066x: Exit pressed right after the device
  wakes past the planned work end ..."); ci.yml MANDATORY_COUNT 773 -> 775.
- Pins commit: web 2cfdaa5b…, bundle 56f70a4c…, rules 93f0a774… unchanged (was web fc2ba97c…, bundle 26f3d6b4… at
  4bdc9e7; D:/t/pins.mjs reproduces both). storage.js, timer-command.js, accounting-command.js, sw.js, rules untouched.
- Noticed, not built: the producer's countdown (and so the alert and the automatic break) still runs late by the time a
  device was suspended or a hidden tab was intensively throttled; only Exit's entry was affected in accounting.

## TASK-082 · 2026-12-13 · Test-only: the port-51739 wider specs no longer depend on the host's loopback port
- tests/my-day-daily-workflow.spec.js, tests/stabilization-nav-focus.spec.js: `boot()` routes `HUD_BRIDGE_URL`
  (imported from windows-hud-bridge.js, so the port is not copied) to `abort('connectionrefused')`, which is what CI
  gets with nothing listening. On a host where 127.0.0.1:51739 answers (this PC: HTTP.sys, PID 4) the CORS refusal was
  a console error the specs' "no console errors" check does not filter. No assertion changed; no served file changed.
- The brief's two named specs (focus-reload-recovery, normal-tracking-hud) are not port-dependent: they stub the HUD
  fetch in-page and fail the same way with the port refused; all 38 failures are on scripts/ci-known-failures.json.
  Left unchanged.


## TASK-080–082 — combined local qualification (branch: release-080-082-ratified)
changed:
  - tests/accounting-stale-command.spec.js: two-role additional-actual-work regression through the existing manual form after capped late Focus Exit; exact server/device rows, adjoining intervals, 40-minute total and reload/exactly-once checks. Reuses tzHHMM for account-zone form values.
  - MF2 one-minute-seam assertion targets the captured Stop's stable review key. All gap/history/fence assertions remain; due ping is retained. Exact retained-state replay proves one credit in either action order and byte-identical archives.
  - .github/workflows/ci.yml: discovered mandatory count 775 -> 777; wider 1112 and reproduced release pins unchanged. Qualification adds no runtime, rules, baseline or policy change; candidate runtime equals frozen TASK-081.
tests: full Node 2726/0 fail/1 existing skip; mandatory 777/777 + strict judge; startup 7/7; acceptance 18/18, 0 gaps; actual extracted APK/web packaged 62/62; matrix 14/14; functions 307/307; reporter 19/19; lint/parity/rules/shared checks pass. TASK-080 repetitions 66/66; TASK-082 110/110; Focus/X4/extra-work 36/36; MF2 15/15; retained ping/Stop 12/12; final extra-work UTC 6/6. Wider 886 pass, 224 known + 2 history-only failures, 0 outsiders/skips; unchanged strict judge PASS.
blockers: combined hosted CI PENDING under no-push instruction; real/native device checks NOT RUN; fresh independent review pending. Existing wider and nine superseded rules/SDK failures remain reported, not passed.
deviations: parent-authorized bounded fixture correction and test timezone portability fix; original failures/red comparisons/harness setup evidence retained and classified in D:/ChronaSenseQualificationEvidence/20261214-batch080-082/BUILD_EVIDENCE.md.
→ all three existing task statuses retained as `review`; no approval, push, merge or deployment.
## TASK-074 · 2026-12-13 · Execution Review Log P0: the pure shared model (owner-direct)
- 01e4b89 (no served file, rules, Functions source, Worker or storage change):
  - `execution-review-model.js` (new, pure ES module) + generated `functions/shared/execution-review-model.js`
    (`scripts/functions-shared.mjs` SHARED_FILES). Validation and normalization of an approved daily review: facts
    vs ai separation (AI-only keys in facts, fact keys in ai and server keys in input each refused with their own
    reason); verbatim user text (refused, never rewritten or truncated); statuses completed / partial / missed /
    intentionally_deferred / canceled / unknown; root causes v1 (the owner's list + other_unknown with otherLabel),
    multi-valued and optional; unplanned accomplishments; explicit null for every unreported field, [] = explicitly
    none; canonical ordering so a reordered resend hashes identically.
  - Waking-day rules for any IANA zone: an explicit date (never "today"), not future in the account zone, at most
    400 days old; wake on D, bedtime in [D 12:00, D+2 00:00) so 01:20 on D+1 is D's; ISO-8601 instants with an offset;
    no future instants.
  - RFC 8785 hashing (same output as functions/src/canonical-json.js), `err1:<n>:<hash>` revision tokens, task key
    `tk1_<sha256(carriedFromId || itemId)>` (moves; ocarry1 and nested legacy carry ids), occurrence key, series slug.
  - `buildReviewHead` (plan snapshot copy, NOT_FOUND for a missing occurrence, duplicate task key refused, revision
    chaining with a required correction note), `projectSummary` / `projectTaskIndex` / `projectSeriesIndex`,
    `buildReviewPatch` (one multi-path write under executionReviews, nulls for dropped tasks/series),
    `computeCoverage` + `deriveReviewState` (unreviewed items are listed, never missed), `decideSave` /
    `decideCorrection`, `summarizeRange` (<= 31 days, missing days named), `taskHistoryPage`, `headToWire` /
    `normalizeWire` (exact inverse; RTDB object-form arrays; future vocabulary tolerated), byte caps (review 30 KiB,
    head 48 KiB), `ExecutionReviewError` with Action API codes.
  - Tests: `execution-review-model.test.js` (52 cases) in npm test; `npm-test-wiring.test.js` TASK-074 case; lint list
    + eslint module block.
  - Docs: TASKS.md TASK-074 (review) and TASK-075..078 (codex), all `source: owner-direct` (owner message 2026-12-13);
    DECISIONS #56; CODEMAP "TASK-074 Execution Review Log (P0) — shared model".

## TASK-074 Rework 1 · 2026-12-13 · fixes from the claude1 review of b7b969b (implementer claude1; reviewer claude2)
- Pure module only (`execution-review-model.js` + regenerated `functions/shared/` copy); no served file, rules,
  Functions source, Worker or storage change.
  - M1: `planDateOfTarget` catches the RangeError that `parseOperationalDayId` throws for an impossible month/day, so
    `odv1:…:2026-13-01` / `-00-10` / `-12-32` is INVALID_INPUT `target-id` for both `facts.tasks[].occurrence` and
    `facts.mainPriority.ref`.
  - S1: `rootItemIdOf` unwraps `ocarry1|` and nested legacy `carry:<date>:` to a fixed point (linear; no depth cap).
    New `LIMITS.chainedItemId` = 1024 for occurrence/ref/interpretation item ids and snapshot `carriedFromId`; the
    unwrapped root (and any non-carry id) stays <= `LIMITS.itemId` = 200.
  - S2: with a known wake, a bedtime more than 24 h after it is INVALID_INPUT `bedtime-too-long-after-wake`
    (`review.facts.sleep.actualBedtimeAt`).
  - S3: optional `facts.unknownItemIds` (`LIMITS.unknownItems` = 120; unique; not a detailed task; each an active
    plan item, else NOT_FOUND `unknown-item-not-active`). It is counted as reviewed-unknown in coverage and in
    `counts.unknown`, never missed, and has no task-index entry. It is hashed, and it round-trips the wire with `emptyLists`.
    `computeCoverage` takes `unknownItemIds`. The detailed task cap stays 30.
  - S4: `details.field` echoes a caller-supplied unknown key as at most 64 chars + `…(<n> chars)` (`LIMITS.echoedKey`).
  - N1/N2: `canonicalReviewContent` includes `date` and `timezone`, so every content hash and revision token changes
    versus b7b969b. Nothing is stored yet.
  - N5: each head records `rootCauseVocabularyVersion` (server key; refused as input).
  - Tests: 9 new cases in `execution-review-model.test.js` (61 total). They include the flipped review probes P16b (M1) and P11 (S1).
  - Docs: DECISIONS #56 (bulk unknown, fixed-point identity, 24 h bedtime rule, hashed date/zone, vocabulary version,
    echo bound, known limits 4-5); TASKS.md TASK-074 owner (N7) + Rework 1 acceptance.

## TASK-075 · 2026-12-13 · Execution Review Log P0: rules for uid_<uid>/executionReviews (owner-direct, red zone)
- 99485fb (rules + tests; no served file, Functions, Worker or storage change):
  - `scripts/firebase-rules-builder.mjs` `executionReviewRules()` + 17 named predicates in `PREDICATES`; generated
    `firebase.rules.json` gains `rules.$userNode.executionReviews` (days, summaries, revisions, taskIndex, seriesIndex).
    Additive only: without the node the output is byte-identical to the released rules 93f0a774….
  - Read: owner only, either token. Write: only the owner's `execution_review` action token for exactly that date
    (`chronasenseActionTarget`), with `provenance.actionId` = the token's action id. Revision CAS: head = previous+1;
    the head cannot advance without its create-only copy `r<n>` and its summary at the same token; summary and index
    entries only in the update that advances the head; no delete of days/summaries/revisions; no parent overwrite.
    Closed, bounded shapes = the model's LIMITS (revision cap 20).
  - `fence-rules-fixtures.js`: `reviewToken`, `reviewWrite` (the real TASK-074 model's multi-path patch),
    `sampleReview`, `reviewsAt`. Tests: 8 emulator cases, 17 mutation attacks, 3 static cases.
- f00a41b: `accounting-capability.js` (root and www/) `CAPABILITY.rulesSha256` 93f0a774… -> 2a4a03ba… (the
  capability pins its paired rules; never compared at runtime). This is the only served byte that changed.
- 9230f48: `.github/workflows/ci.yml` RELEASE_RULES_SHA256 2a4a03ba…, RELEASE_WEB_TREE 5eb23f00…, RELEASE_BUNDLE_TREE
  c9add798… (D:/t/pins.mjs; reproduces the old pins at b7b969b). Counts unchanged.
- 92a981d (fix after hosted run 49034159803 failed accounting shard 2/3 at test ~167, twice): the emulator keeps every
  compiled rule per namespace (~260 KB per `.matches()` regex, ~3 KB per plain predicate) and the node had 39 regexes
  (23.3 MB per namespace, 8.5 MB before; a ~264-test shard fills the ~4 GB heap). Field formats are now prefix + exact
  length, digit-only list keys (replace()/string order) and bounded text; regexes remain only on the head's $date and
  the taskIndex/seriesIndex keys; the revision copy keeps the head's top level and scalars, nested content as objects.
  10.0 MB per namespace. +10 emulator shape cases for the regex-free checks and a non-calendar date key.
- 9b896f2: `CAPABILITY.rulesSha256` -> 7d483e41…. ed30dcd: CI pins RELEASE_RULES_SHA256 7d483e41…, RELEASE_WEB_TREE
  2094fc2a…, RELEASE_BUNDLE_TREE 5c447226… (D:/t/pins.mjs).
- Rebased onto TASK-074 Rework 1 (73d29f2; pre-rebase SHAs 5b9cff2/a72f7d6/df7de3b/a9c7b6c/2fbae07/0fbeab8 are the
  commits above). 721dabf: the head requires `rootCauseVocabularyVersion` (integer >= 1) and accepts
  `facts.unknownItemIds` (<= 120 ids); plan item ids (occurrence, main priority ref, snapshot carriedFromId, AI
  interpretations, coverage lists, index entries) bounded at LIMITS.chainedItemId 1024; fixtures build planItems from
  the unknown ids; maximal review with 120 unknown ids and a 1024-character carry chain; 3 new refused shapes.
  11a3ecf: `rulesSha256` -> 10c7f21f…. 7473a7e: CI pins rules 10c7f21f…, web 36374911…, bundle 31f25898….
- Docs: TASKS.md TASK-075 (review), DECISIONS #57, CODEMAP (TASK-074 section, rules bullet). Stacked on TASK-074 73d29f2 (rebased from b7b969b).

## TASK-075 Rework 1 · 2026-12-13 · review CHANGES REQUIRED (claude1; D:/ChronaSenseQualificationEvidence/20261213-review-075/)
- 5b5d275 (rules, tests, capability pin, docs; no Functions, Worker or storage change):
  - MF-1: `revisions/<d>/r<n>` is validated with the full regex-free `head()` shape (closed, LIMITS-bounded) instead
    of top-level-only nested objects; the false builder comment is corrected. New emulator case (a copy with unknown
    nested keys, oversize text, a 100 KB blob or an unknown coverage child beside a correct head is refused) and two
    copy-only mutation attacks (reviewClosedShape, reviewSizeBound proven on the copy).
  - MF-2: new named predicate `reviewOneRevisionPerAction` (when a head exists, its `provenance.actionId` must differ
    from `auth.token.chronasenseActionId`), killed by its own mutant. The revision-cap emulator case uses one action
    id per revision; the reviewRevisionNext mutation attack uses a second action, so it still isolates its predicate.
  - N1: the head `$date` regex accepts 02-29 only in Gregorian leap years (emulator case: 2027-02-29 refused).
  - DECISIONS #57: 18 predicates, copy shape, SF-2 deploy wording (rules from the same commit as the web build carrying
    the matching capability pin), TASK-076 one-token-per-revision consequence, known limits 1 (deep-path advance),
    4 (whole-head cap) and 5 (updatedAt). CODEMAP rules bullet.
  - `accounting-capability.js` (root and www/) `rulesSha256` 10c7f21f… -> c06c20ce…; ci.yml RELEASE_RULES_SHA256.
- 1abe45c: ci.yml RELEASE_WEB_TREE 4286eb7e…, RELEASE_BUNDLE_TREE f0d9998e… (D:/t/pins.mjs; reproduced at 1abe45c).
- SF-1 (owner acceptance before the held merge): the served `accounting-capability.js` constant changes again.

## TASK-076 · 2026-12-13 · Execution Review Log P0: Functions commands and queries (implementer claude1)
- Base origin/task-074-execution-review-model 73d29f2 (TASK-074 Rework 1). Functions source + tests, docs and the CI
  emulator line only; no served file, rules, Worker, storage or index.html change; no deploy.
- New kinds through the existing Action API pipeline (signature → envelope → identity → scope → nonce):
  - `execution_review_save` / `execution_review_correct` (`/v1/command`, new scope `chronasense:review.write` in
    `KNOWN_SCOPES`): exact parameter keys `date`, `review`, `approval` (+ `correctionNote` for correct);
    `expectedRevision` null for save, an `err1:<n>:<hash>` token for correct.
  - `get_execution_review` (`date`, `includeRevisions` none|list), `get_execution_reviews` (`fromDate`, `toDate`),
    `get_task_review_history` (exactly one of `taskKey` / `itemId`(+`target`) / `seriesKey`; `limit`, `beforeDate`).
- `functions/src/execution-review-action.js` (new): validate before the receipt → receipt claim/replay
  (IDEMPOTENCY_CONFLICT on a different command) → head read (hash-verified; malformed → CONFLICT, receipt `conflict`) →
  model decision → plan snapshots via the plan read model (present / tombstoned / relocated; NOT_FOUND otherwise) →
  ONE multi-path PATCH → readback proof (the head, or its immutable `r<n>` copy). Rules refusals become
  STALE_REVISION / CONFLICT review-exists / unchanged from the readback; uncertain outcomes stay PENDING_UNKNOWN.
- `functions/src/execution-review-query.js` (new): bounded exact-child and key-range reads; computed state;
  read-only app Day Review echo (present / absent / unreadable / unavailable / omitted); the 64 KiB response rule
  (omit the echo, else DOMAIN_LIMIT `review-response-too-large`; never truncated); range ≤ 31 days naming missing days;
  history pages ≤ 30 with a cursor, carry ids unwrapped.
- `functions/src/user-scoped-rtdb.js`: `execution_review` action token (kind + action + date claims), path allowlist for
  the review PATCH (this date's `days`, `summaries`, `revisions/r1..r20`, `taskIndex`, `seriesIndex` only; provenance
  must name the action), review read helpers (`orderBy="$key"` ranges with `limitToLast` ≤ 32), app Day Review read.
- `functions/src/plan-read.js`: `dayTarget(date)` (the date's authoritative plan target) and `itemsWithState(target)`
  (every stored item with present / tombstoned / relocated). `envelope.js`, `action-api.js`, `service-auth.js` wiring.
- Tests: `functions/test/execution-review-action.test.js` (22), `execution-review-query.test.js` (12),
  `execution-review-support.js`; +3 user-scoped-rtdb, +1 authority-boundary, +1 two-user-identity, +1 response-limit.
  Root `execution-review-emulator.test.js` (12; real emulator + rules; skips "PENDING TASK-075" until the rules node
  exists; `EXECUTION_REVIEW_RULES` override) added to `test:rules-emulator` and the CI rules-emulator step.
- Docs: functions/README.md "Execution Review Log" (inputs / outputs / errors); DECISIONS #58; TASKS.md TASK-076 → review.
  - Follow-ups in the same task: `partner-view-freshness.test.js` URL guard admits exactly the review builder;
    `npm-test-wiring.test.js` lists the e2e under `test:rules-emulator`.
  - Stacked on TASK-075 1782aee (rebase; 075 itself was rebased onto 73d29f2). TASK-074 re-review nits at the
    Functions boundary: N-a `canonicalAccountZone` (the account record's zone, spelled canonically, is what the model
    stores and hashes); N-c `inactiveUnknownItem` (a kept deleted/moved bulk-unknown id is NOT_FOUND with a clear
    message, details field at the caller's index + itemId + planState). +2 unit tests, +1 e2e case.

## TASK-076 rework · 2026-12-12 · review M1 / S1 / N3 / N4 (implementer claude1; review by claude2: CHANGES REQUIRED)
- M1 `functions/src/execution-review-action.js` step 3: on a takeover (`!claim.claimed`) whose head is another
  revision, read `revisions/<date>` (bounded, ≤ 20 copies). A copy carrying this action ID and content hash proves the
  action applied and was then superseded. It is answered applied with that revision's result plus
  `supersededBy: { revision, revisionToken }` naming the current head, with no write (one action ID writes at most one
  revision, TASK-075 rework MF-2). A failed or malformed read is `PENDING_UNKNOWN`, never a definitive CONFLICT or
  STALE_REVISION. A first attempt never pays the read.
- S1 `functions/src/execution-review-query.js` `seriesHistoryPage`: a date that would push the page past `limit` starts
  the next page. The documented exception is a page's first non-empty date that alone holds more than `limit`; it is
  returned whole so the cursor advances, and it is still ≤ 30.
- N3: a comment on PATCH errors that leave the receipt `started` until the lease expires (fails closed). N4:
  `inactiveUnknownItem` takes `parameters.review.facts.unknownItemIds ?? null` (the caller's list, so the caller's index).
- Readback check (orchestrator note): the readback already recomputes the stored content's hash (`readHeadRecord`)
  before `headMatches`, and the `r<n>` copy is written with the same `headToWire(head)` as the head.
- Tests: +3 M1 unit tests (save found / never-written / unreadable; correct found / not found / unreadable), +1 MF-2
  case in the rules double (`execution-review-support.js` refuses an action advancing a head it wrote, plus a
  `failRevisionsRead` hook), +1 S1 unit test, +1 real-rules e2e (M1 save, including the unreadable-list case).
- Docs: functions/README.md (result `supersededBy`, the retry row, the history page cap); DECISIONS #58 (outcome
  proof, history page cap).

## TASK-077 · 2026-12-13 · Execution Review Log P0: Worker MCP tools and scope (implementer claude2; Codex unavailable)
- Base: origin/task-076-execution-review-functions 2432477 (stacked 074 → 075 → 076, each approved and held).
- `src/mcp.js`:
  - `REVIEW_WRITE_SCOPE = chronasense:review.write`, added to `KNOWN_SCOPES`.
  - Five tools mapped 1:1 to the TASK-076 kinds. Reads use `chronasense:read`: `get_execution_review`
    (`date`, `includeRevisions`), `get_execution_reviews` (`fromDate`, `toDate`), `get_task_review_history` (exactly
    one of `taskKey` / `itemId` (+`target`) / `seriesKey`, plus `limit` 1–30 and `beforeDate`). Writes use read +
    review.write: `execution_review_save` (`date`, `review{facts, ai?}`, `approval{approvedByUser: true, approvedVia:
    'conversation'}`) and `execution_review_correct` (the same plus `correctionNote` and an `err1:` `expectedRevision`).
    Every write takes `actionId` and `capturedAt`.
  - zod schemas mirror the TASK-074 model: strict objects, vocabularies, LIMITS field and count caps, real calendar
    dates, offset instants, no blank or control-character text. There are no transforms, so text stays verbatim.
  - The descriptions state:
    - save only after explicit user approval of the prepared review, as ONE batch;
    - the explicit Manila waking day, never "today"; day D owns its wake and the bedtime that ends it, and a 01:20
      bedtime on D+1 belongs to D;
    - never infer missed: use unknown or unknownItemIds;
    - the user's verbatim userReason stays separate from AI interpretation (ai);
    - on an unknown result, retry with the SAME actionId and verify by readback;
    - corrections replace the whole day and carry a note; STALE_REVISION means re-read with a new actionId;
    - there is no delete.
  - Unknown write (PENDING_UNKNOWN / RETRYABLE_TRANSPORT) returns `{outcome, code, mayHaveCommitted, retry{actionId,
    capturedAt, expectedRevision?, date, sameParameters: true, newActionIdAllowed: false}, verify{tool:
    'get_execution_review', date}}`. It never echoes the review text. Definitive backend codes keep the existing
    `CODE: message {details}` text.
  - Body cap: every request keeps the 8 KiB cap with the SDK's own 413, except ONE JSON-RPC `tools/call` of a review
    write tool, which gets 60 KiB (`requestBodyLimit`). Only an over-size review call's 413 names 60 KiB.
  - The existing tools are registered first, in their original order, with the same handlers.
- `src/action-client.js`: `COMMAND_SCOPES` and `KNOWN_SCOPES` gain review.write. A command whose body is over 64 KiB is
  refused as `DOMAIN_LIMIT` before any fetch, so it can never become an unknown outcome.
- `src/index.js`:
  - `scopesSupported` now includes review.write. `requiredScopes` (the connect scopes) is unchanged, so review.write
    is a step-up, like Brain Dump.
  - The consent page has review headings and a review.write line covering what it can and cannot do. The read line
    now mentions execution reviews. The invalid-scope message is updated.
- Tests:
  - New `test/execution-review.test.js` (14 tests).
  - Existing expectations updated only for the added scope and tools: oauth.test.js scopesSupported,
    task-040-release.test.js authorization-server catalogue, read.test.js tools/list names.
  - deploy-bindings.test.js is unchanged.

## TASK-078 · 2026-12-13 · Execution Review Log P0: acceptance, docs and release runbook (implementer claude2; Codex unavailable)

Stacked on TASK-077 97c92b2 (chain 074 -> 075 a228091 -> 076 2432477 -> 077 97c92b2; merging to main awaits the owner's
explicit feature approval). Commits 094033f (tests + N5), 04aa267 (docs), and the evidence commit.
- `execution-review-conversation-emulator.test.js` (NEW, `test:rules-emulator`, CI rules job): the whole
  conversational path on the real emulator and rules. The Worker MCP handler's signed fetch is routed in-process to the
  real Action API handler. Covers save; a lost answer + same-id retry; verify by readback; whole-day correction with a
  note; a stale correction; range; task history; overnight attribution (02:00 on D+1, 01:20 bedtime); unplanned
  accomplishment (room byte-identical); unchecked/unmentioned = unreviewed, never missed; a future date; and the
  worst case of 20 max-size revisions read whole by a same-action retry (650,396 B < 1 MiB). The CI rules job now runs
  `npm ci --prefix workers/chronasense-conversational-bridge` first.
- `scripts/execution-review-acceptance.mjs` (NEW) + unit test: AT1-AT17 -> named test titles across 8 suites, TAP
  parsed, a skip is not a pass, a renamed test fails; AT15 recomputes web/bundle/rules pins and compares with ci.yml and
  TASK-075's. `.acceptance/` gitignored.
- `functions/src/execution-review-action.js`: `isRevisionList` (N5, TASK-076 re-review). A retry against an existing
  head trusts the revision list only when it is a plain object holding the `r<n>` copy the rules require (the stored
  head's, or this action's revision number when a later head exists); otherwise `PENDING_UNKNOWN`, never a definite
  CONFLICT / STALE_REVISION. 3 new tests (table, takeover x5 list shapes + never-wrote, readback overtaken by two
  revisions); with the guard removed both behavioural tests fail.
- Worker `src/mcp.js`: review tool descriptions say "the account timezone (the owner's is Asia/Manila)" (077 nit 4);
  test asserts it. Worker README: review tools, review.write step-up, 60 KiB review cap, strict output coupling.
- Docs: Action API section 16; `docs/EXECUTION_REVIEW_CONVERSATION_PROTOCOL.md`; `docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md`
  (+ D:/ChronaSenseResearch copy); DECISIONS #57 (NIT-1 wording, known limit 6), #58 (N5, known limits 4-6), #60 (new);
  CODEMAP TASK-077/078; functions/README N5 row; builder/test comments "a token cannot write two consecutive revisions"
  (no rules output change). TASKS: TASK-075 deploy line (NIT-2), TASK-078 entry.
- No served file, rules output, storage, timer or index.html change. Pins unchanged vs TASK-075.

## TASK-078 rework 1 · 2026-12-13 · review-078 REQUEST CHANGES (MF-1, MF-2, nits; implementer claude2)

On 0d7ec21; the chain is NOT rebased here (the orchestrator rebases 074-078 onto the final main in one step after RC3).
- MF-1 `scripts/execution-review-acceptance.mjs`: no hard-coded TASK-075 pins. AT15 now checks two rebase-proof
  invariants: (pins) the recomputed web/bundle/rules pins equal the RELEASE_* pins in the commit's own ci.yml, and
  `--expect-pins <web>,<bundle>,<rules>` when given; the rules pin equals the accounting-capability.js rulesSha256
  constant; (served) against `--base <ref>` (default origin/main), taken from merge-base(base, commit), the only served
  change (web closure + www/) is that constant in accounting-capability.js, root and www/ together. The report names
  the base and the merge-base and says "NOT rebased" when they differ; `--require-rebased` makes that a failure. AT_MAP
  gains an AT15 detail section and the startup-counts-by-construction note (N-5). New exports `CAPABILITY_FILES`,
  `parseExpectPins`, `ciPinsFrom`, `judgePins`, `judgeServedDelta`; 2 new unit tests.
- MF-1 runbook sec. 2: the rebase is required (main moved to 3d14ece; RC3 may land first): 2.1 rebase in one step,
  2.2 local gates, 2.3 re-pin ci.yml, 2.4 hosted CI, 2.5 acceptance with new pins + `--require-rebased`, 2.6 range-diff
  re-review, 2.7 only then merge (with check:www-parity first, N-3). P2/P4/P5/P6 cite the rebased pins/SHAs; no stale
  pin values quoted. DECISIONS #60 AT15 wording and release order; TASKS TASK-078 acceptance/constraints.
- MF-2 runbook sec. 7.3, sec. 9 (ChatGPT, Worker review-only, Worker full rows), new sec. 9.1 and P9; DECISIONS #60
  rollback: a Worker rollback after the reconnect refuses every connector tool (the previous Worker rejects grants
  with an unknown scope) until the owner reconnects without review.write; forward-fix Worker (review tools hidden,
  scope still accepted) documented as the preferred option, to be prepared and tested before the deploy (not built).
- Nits: N-1 `isRevisionList` moved above `resultFor`'s docblock (comment-only move, no logic change); N-2 the REST
  rules read-back needs separate explicit owner credential authorization, console is the default; N-4 API sec. 16 says
  `outcome: unknown` (`mayHaveCommitted: true`); review sec. 6 owner decisions (A1-A4, R1-R2, D1-D7, S3) folded into
  runbook sec. 10. CODEMAP TASK-078 entry updated. Runbook copy in D:/ChronaSenseResearch refreshed.
- No served file, rules output, storage, timer or index.html change.

## TASK-078 — current-main release preparation (2026-12-15, release-er1-current-main)
changed:
  - Existing TASK074–078 range rebased from 4bdc9e7..40a0b97 onto 82a3574; original refs preserved. CI release pins recomputed; mandatory777 and TASK080–082 retained. Only served delta against new main is accounting-capability.js rulesSha256 (root + www).
tests: mandatory777/777; startup7/7; acceptance18/18 zero gaps; feature AT17/17; root/Functions/Worker/mutation pass. Wider1112:887 pass,225 real known/history failures,zero outsiders; historical4 tombstone and5 SDK failures retained.
blockers: final-head hosted CI and fresh independent review pending; production approval/config/rollback prerequisites separate.
deviations: no push/merge/deploy/credential access; skip-android builder path only. Full evidence D:/ChronaSenseQualificationEvidence/20261215-execution-review-preparation/BUILD_EVIDENCE.md.
→ existing review status retained; no approval or done status authored.

## Execution Review rework — D5 app reconciliation echo
- Recognize the app's saved reviewed_ok and left_unknown acknowledgments in appDayReviewEcho; no writes/schema change.
- Replace object-shaped D5 fixture with actual app data; add both acknowledgments/null/absent/unsupported-object pipeline cases.
- Independent review P2 addressed locally; fresh review/hosted CI pending. No production change.

## TASK-083 — build (branch task-083-timer-absolute-time)
changed:
  - focus-mode.js and www mirror. Live, restored and Learning-delayed phases use absolute deadlines. The two-minute automatic start grace ends at the scheduled break end plus 120 seconds.
  - index.html and www mirror. End, Switch and Away cap a completed Break, resume at the observation, and leave the gap untracked. Concurrent End calls give completion feedback once.
  - CODEMAP.md, DECISIONS.md §61 and .github/workflows/ci.yml. Updated runtime map, decision, mandatory count and release pins.
tests: 26 new phone/PC timer cases in tests/accounting-stale-command.spec.js and four revised TASK-039 scenarios in tests/accounting-staged-effects.spec.js. See TEST_REPORT.md for qualification.
blockers: qualification pending
deviations: preserved the existing Skip and wake-Exit assertions by scheduling the test actions at their intended phase boundaries. No historical rewrite or production change.

## TASK-083 — implementation complete (branch task-083-timer-absolute-time)
changed:
  - .github/workflows/ci.yml pins the committed web and Android bundle bytes verified against the hosted builder.
tests: mandatory 803/803, startup 7/7, cross-device 18/18, owner matrix 20/20, wider 0 outside baseline. See TEST_REPORT.md and the external build evidence for CI.
blockers: none for independent review
deviations: corrected the local Windows pin calculation using exported Git bytes.
→ status set to `review` in TASKS.md. Red-zone review and owner approval remain required before release.
## TASK-085 — Brain Dump clock skew (branch `task-085-brain-dump-clock-skew`)

- `brain-dump-model.js` now advances action times past the capture's last update, including a separate claim revocation when present. Triage and promotion survive a slow device clock. Decision #63 explains the ordering.
- Refreshed the Brain Dump cache generation, runtime and Functions mirrors, web and bundle pins. No change to validation, Firebase rules, accounting or timer behavior.
- Seven new regressions in `brain-dump-sync.test.js` and `brain-dump-model.test.js` passed. Updated the exact millisecond expectations for same-clock claim and recovery tests. Local checks found no new browser failures.
- Hosted [CI 50970556081](https://github.com/shinyamadasan/Time-audit/actions/runs/50970556081) passed all 16 jobs on aecf29c, including 777/777 mandatory tests and zero wider failures outside the baseline.
- TASK-085 is ready for independent Claude review. No merge or deployment.
## TASK-084 · 2026-12-21 · Learning Plans and SOPs follow the account across devices (built by Claude, Codex unavailable)
changed:
  - learning-sync-model.js (new, pure): mergeable form of plans and SOPs (field registers, permanent delete markers).
  - learning-sync.js (new): keeps `uid_<uid>/learning/{plans,sops}` and the local repositories the same; per-account
    checkpoint `ta3-learning-sync-v1:<room>:<kind>`. Never touches Focus or the Life Ledger.
  - learning-plan-repository.js, sop-repository.js: announce a saved change; `readStored()` / `replaceStored()` for sync.
    Storage format unchanged.
  - learning-plan-ui.js, sop-ui.js: redraw after another device's change, keeping a title or SOP being typed.
  - storage.js: three hooks (attach in startSync, upload when the connection returns, detach on teardown).
  - scripts/firebase-rules-builder.mjs, firebase.rules.json: additive owner-only `learning` node, six predicates.
    Rules hash c06c20ce… -> 35cd2b25…; accounting-capability.js rulesSha256 re-paired.
  - index.html: import map, one module tag, governed `?v=` -> 20261222-task084. www/ mirrored.
  - ci.yml: learning-sync-emulator.test.js in the rules job; WIDER_COUNT 1112 -> 1118; web, bundle and rules pins.
  - eslint.config.js (not in the task's file list): the two new modules registered as ES modules, or lint cannot parse them.
  - Tests: learning-sync-model.test.js, learning-sync.test.js, learning-sync-emulator.test.js,
    tests/learning-sync.spec.js (two devices in the app), rules static + mutation cases.
  - DECISIONS #62; CODEMAP.
release note: deploy the rules before, or together with, the web build. Until then the new build stays local-only.
tests: see TEST_REPORT.md "TASK-084".
→ status `review`; red zone, gate `approved`.

## TASK-086 — End early on either device (branch task-086-end-early-other-device)
changed:
  - index.html and www/ mirror check the paused timer's captured owner for End early and dismiss the Break controls on confirmed resume, including the other device. Updated the timer-command.js cache token.
  - timer-command.js and www/ mirror recognize a competing End only with proof of the same Break, resumed task and winning write. The existing archive and fence path retires the losing attempt. See DECISIONS #65.
  - CI pins updated from Git exports. Mandatory count rises from 803 to 812.
tests: timer-command.test.js and tests/accounting-stale-command.spec.js add one classifier test and nine two-device cases. See TEST_REPORT.md and the external build evidence.
blockers: none
deviations: isolated local build branch because the planning checkout holds the task branch. Pushed to the named task ref only.
→ status set to `review` in TASKS.md. Red zone requires independent Claude review and owner approval.

## TASK-086 — distinguish expiry from a press
- The ticker passes a captured room. A foreign expiry now returns before capture, while the no-argument End early controls keep working after the deadline. Updated both index copies and pins.
- G4-CV1 exercises the ticker's room argument and checks the follower's queue as well as server state. The isolated entry validation fixture supplies its starting device. See DECISIONS #65 and TEST_REPORT.md.

## TASK-086 — M1 review rework (task-086-end-early-other-device)
- timer-command.js and its mirror recognize an already logged Break after later timer writes. The classifier checks the original Break entry and the successor state before the existing archive and fence path runs. A direct task change remains a conflict for a manual End.
- index.html and its mirror record automatic expiry locally, clear the stale Break row before Focus takes over and explain a confirmed duplicate in the accounting notice. Updated the script token, release hashes, CODEMAP and DECISIONS #65.
- Seven reconnect cases bring the mandatory count to 819. Added classifier checks for automatic expiry, direct Switch and invalid evidence. No baseline changes.
→ status returned to `review` for independent recheck. No merge or deployment.

## TASK-087 — Learning Sessions and plan-item activity (task-087-learning-session-model)

- Added learning-session-model.js and learning-session-repository.js. Readiness is computed from lesson
  content, duration and reachable alternatives. Deleting an item leaves its session readable.
- Extended learning-sync-model.js and learning-sync.js with a third per-account collection using the
  existing L0 merge, deletion and size rules. Generated rules add only learning/sessions.
  Repaired the accounting capability pin from 35cd2b25… to dd1408ef… without changing accounting logic.
- Added planItemActivity and planItemActivityFields. Preserved references when Plan Tomorrow, My Day
  or stale recovery creates a carried item. No controls or rendered markup changed.
- Updated the import map, release generation, generated shared models, www/ mirror, release pins and
  wider count. Registered the new modules and tests in package.json and eslint.config.js.
- Added model, repository, plan transfer, two-device and rules coverage. See TEST_REPORT.md and decision 64.

Review gate remains approved. No deployment or live rule change.

## TASK-086 — wake and reopen rework (task-086-end-early-other-device)
- Integrated main ded5f80 into the task branch. Preserved TASK-087 runtime, rules and import versions. Recomputed web and Android pins.
- index.html and its mirror skip stale Break ends while the confirmed room read catches up. timer-command.js and its mirror also recognize a proven End retained by the earlier build. DECISIONS #65 records both checks.
- Added five mandatory two-device cases in accounting-stale-command.spec.js and extended timer-command.test.js. No baseline change. The direct Switch still conflicts.
→ status returned to `review` for independent recheck. No merge to main or deployment.

## TASK-088 · 2026-12-22 · Action API learning commands and queries (task-088-learning-action-api; built by Claude, Codex unavailable)
changed:
  - functions/src/learning-action.js (new): `learning_plan_upsert`, `learning_session_prepare`,
    `learning_session_record_outcome`. functions/src/learning-query.js (new): `get_learning`, `get_learning_session`.
  - Merge: read the collection with its ETag, change the shown value, stamp the changed registers with the app's own
    learning-sync-model.js (writer = action id), then PUT if-match. A lost race re-reads and rebuilds. Tombstones stay deleted.
  - Wiring only: action-api.js, envelope.js (kinds, parameters, bounds), service-auth.js (scope `chronasense:learning.write`),
    user-scoped-rtdb.js (learning read and conditional write), plan-read.js (items linked to a session),
    plan-mutation-action.js (three existing helpers exported, no behaviour change).
  - functions/shared: five generated learning models, packaged by scripts/functions-shared.mjs.
  - scripts/firebase-rules-builder.mjs, firebase.rules.json: a one-use learning action token may read and write only its one
    named collection, `plans` or `sessions`. Rules hash dd1408ef… → 3969b946…; accounting-capability.js rulesSha256 re-paired
    (root and www/).
  - Tests: functions/test learning-action, learning-query and support; learning-action-emulator.test.js; rules, mutation,
    URL-builder and authority-boundary additions. partner-view-freshness.test.js: its pinned address list gains the learning node.
  - ci.yml (new emulator suite, web, bundle and rules pins), DECISIONS #66, CODEMAP, functions/README.md,
    docs/CHRONASENSE_ACTION_API_V1.md §11 and §17.
release order: rules, then Functions, then the Worker (TASK-089). The app's own code is unchanged.
tests: see TEST_REPORT.md "TASK-088". No merge, deployment, live rule change, production or real account.
→ status `review`; red zone, gate `approved`.

## TASK-088 rework · 2026-12-22 · A landed learning write always answers applied (review M2; built by Claude)
changed:
  - functions/src/learning-action.js: the receipt gets `landed` right after the database acknowledges the write (or the document
    proves it), and its intent holds the revision being written. From then on every answer is applied, marked `deleted` or
    `superseded` (new result field). A lost reply with no proof left is a final `CONFLICT`, `details.outcome: 'unproven'`. An
    action whose every write was refused is no longer in doubt: a retry gets the exact refusal.
  - Also fixed, same cause: a plan or collection that became unreadable after the write kept the action open; a retried session
    create read the plans before it looked for its own session.
  - Nit N2: a material `checkedAt` in the future is refused. N1, N3 and N4 are text corrections. No detach command, and the reads
    of action tokens are unchanged, as instructed.
  - Tests: nine in functions/test/learning-action.test.js, one in learning-action-emulator.test.js.
  - DECISIONS #66, functions/README.md (receipt states), docs/CHRONASENSE_ACTION_API_V1.md §17, CODEMAP.
unchanged: rules bytes (3969b946…, only a comment in the builder), app files, release pins, envelope, queries.
tests: see TEST_REPORT.md "TASK-088 rework". No merge, deployment, live rule change, production or real account.
→ status `review`; red zone, gate `approved`.

## TASK-088 round 3 · 2026-12-22 · A refused read never settles a learning action that may have written (recheck M3; built by Claude)
changed:
  - functions/src/learning-action.js: `withDoubtfulReads` wraps every domain read of a learning command. Once a write may have landed
    (earlier intent, lost reply, landed), and for every read after the learning write is decided, a refused read (401, 403 or a token
    refusal such as 429) answers `PENDING_UNKNOWN` and the retry decides. Fixes M3 (a), (b) and (c).
  - Same cause, not in the review: a refused readiness read stored `readiness: null` for good; a refused plan-origin read could end
    the attachment as `not_attached`; an action that only links the item left no intent, so a retry could answer `rejected` for an
    item that was linked. That action now stores its intent before the item write.
  - Kept: a refused first read with nothing written is `rejected`; malformed or newer data stays final; a refused write gets its
    second look. N3 not done (optional).
  - Tests: 14 in functions/test/learning-action.test.js (the 8 cases of (a), (b), (c), a sweep that refuses every single read, the
    kept first-read refusal, N1, N2) and one in learning-action-emulator.test.js.
  - DECISIONS #66, functions/README.md, CODEMAP.
unchanged: rules (3969b946…), app files, release pins, action-token reads, no detach command.
tests: see TEST_REPORT.md "TASK-088 round 3". No merge, deployment, live rule change, production or real account.
→ status `review`; red zone, gate `approved`.

## TASK-090 · 2026-12-22 · Intermittent browser cases wait for the state they assert on (task-090-flaky-accounting-tests; built by Claude)
changed (tests only):
  - tests/accounting-retained-action.js: `retainedAccountingResult(page, name, at)` moves the page clock in the same page task as the
    action, so the app's one-second ticker cannot end the Focus phase or Break first. Used by the takeover, integration and
    foreign-device Break cases and five other calls of the same shape in accounting-staged-effects.spec.js.
  - tests/accounting-staged-effects.spec.js: the Focus capture-failure retry stays inside the one-minute round it starts; in
    pending-span the due check-in ping runs after the child is captured (its order is now asserted) and the Save is pressed with
    nothing pending.
  - tests/accounting-stale-command.spec.js: `heldStop` uses a 60-minute check-in, so no due ping is held ahead of the Stop.
  - tests/startup-truthful-signin.spec.js: the 15 s are read from the page clock, not from a sleep after the load.
  - tests/today-simplification.spec.js: "repeat logging" seeds its entry in the test server room and awaits the result.
unchanged: app files, playwright config, timeouts, MANDATORY_COUNT, known-failure list. No skip or retry.
found, not changed: the 5 s limit in `ordinaryCaptureSettles` (index.html:4662) follows the device clock; see BUILD_EVIDENCE.md.
tests: see TEST_REPORT.md "TASK-090". No merge, deployment, production or real account.
→ status `review`.

## TASK-086 — non-running timer on wake (task-086-end-early-other-device)
- Integrated main 083613c, keeping TASK-088 rules and accounting capability unchanged. Updated the web and Android release pins for the combined runtime.
- In stageAccountingObservation and its www mirror, skip a Break end when the timer and Break carry different write IDs. This covers a peer ending the Break and then stopping, starting another Break, going Away or resetting. DECISIONS #65 records why the timer's task start cannot identify a Break.
- Added eight mandatory cases to accounting-stale-command.spec.js. All passed, along with 24 natural wakes. No baseline changes.
→ status returned to `review` for independent recheck. No merge to main or deployment.

## TASK-089 · 2026-12-22 · Worker MCP learning tools and the Worker's own link check (built by Claude)
changed (workers/chronasense-conversational-bridge):
  - src/reachability.js (new): the link check. 5 links a call, 3 redirects, 5 s a link, 8 s in all, `HEAD`, then a 1 KiB `GET` only after
    403, 405 or 501; https on port 443 and public names only, judged again at every redirect. Bodies are never read.
  - src/mcp.js: `get_learning`, `get_learning_session`, `learning_plan_upsert`, `learning_session_prepare`,
    `learning_session_record_outcome`; scope `chronasense:learning.write` (attach also needs plan.write). No parameter for `reachable`,
    `checkedAt` or readiness. Own answers for superseded, deleted, not attached, unknown readiness, unknown, unproven and
    earlier_attempt. The Worker retries an unknown answer up to twice with the identical command. Learning writes get the 60 KiB body cap.
  - src/action-client.js: the three kinds and the scope. The forward-fix Worker hides the learning tools and stays at 11 tools.
  - src/index.js (not in the task's file list): the consent page and scope error name the new scope. Without it the owner would approve a
    scope the page does not mention.
  - Tests: learning.test.js and reachability.test.js (new); six existing files extended for the longer tool and scope lists. The old pins
    are still checked over the old tools.
  - DECISIONS #67, CODEMAP, docs/CHRONASENSE_ACTION_API_V1.md §17, Worker README.
unchanged: functions/, rules (3969b946…), app files, release pins, connect-time scopes, existing tools.
release order: rules, then Functions, then this Worker; clients reconnect for the new scope.
tests: see TEST_REPORT.md "TASK-089". No merge, deployment, production or real account.

## TASK-091 · 2026-12-22 · An action token reads only the child it conditionally writes (built by Claude)
changed:
  - scripts/firebase-rules-builder.mjs, firebase.rules.json: the eight broad read grants (room, pairs, public, shared, partnerUid,
    pairCode, nudges, executionReviews) are for the ordinary token only. Two new bound grants open the one capture `brain_dump_add`
    creates and the one plan item `plan_create` creates or `plan_move` locks. `learning` is unchanged. `execution_review` reads
    nothing: its PATCH has no condition. 17 new named predicates. No write rule changed.
  - Rules hash 3969b946… → 14031b8f…; accounting-capability.js rulesSha256 re-paired (root and www/), ci.yml web, bundle and rules pins.
  - Tests: firebase-rules-emulator.test.js (+3: the read matrix, every other credential unchanged, each kept read needed),
    firebase-rules-mutation.test.js (+17 mutants), firebase-rules.test.js (+2: byte-identical without the new clauses, no read grant
    open to action tokens). TASK-075 AT11 asserted that the review token reads; it now asserts that it does not (DECISIONS #68).
    The earlier "additive only" hash checks first take the new clauses out; their expected hashes are unchanged.
  - DECISIONS #68, with pointers from #36 and #57. (#67 is TASK-089's.)
unchanged: functions/, the Worker, app behaviour, timer, entries, accounting logic.
release: rules only. Rollback: deploy the previous live rules file (3969b946…).
tests: see TEST_REPORT.md "TASK-091". No merge, deployment, production or real account.
→ status `review`; red zone, gate `approved`.

## TASK-092 · 2026-12-23 · Pre-release fixes for the learning tools (task-092-learning-prerelease-fixes; built by Claude)
changed:
  - functions/src/learning-action.js: the request hash of `learning_session_prepare` leaves out `reachable` and `checkedAt` of each material.
    A retry with new link results is the same command. Every other difference is still `IDEMPOTENCY_CONFLICT`.
  - Worker src/mcp.js: an answer marked `idempotentReplay` has `linkChecks: null` and points to the stored session. The `earlier_attempt`
    text now says that the command differs. The prepare description asks for the user's agreement first, forbids personal data in links and
    is 2,041 characters long (was 2,325). To fit, it says less about how links are checked and readiness is computed. No other tool text changed.
  - Worker src/reachability.js: also refuses metadata.goog, metadata.tencentyun.com, vcap.me, lacolhost.com and traefik.me. The comment cites
    Cloudflare's always-on private-address block instead of `global_fetch_strictly_public`.
  - Tests: learning-action.test.js (+4), learning.test.js (+2), reachability.test.js (+1, two lists longer).
  - DECISIONS #66 and #67.
changed expectation: the TASK-089 test "a later retry ... refused as a different command" asserted what this task removes. Its first half now
  expects the stored answer; its earlier_attempt assertions all remain, on a retry whose exercises differ.
unchanged: rules, app files, envelope, receipts, scopes, retry policy.
not updated, outside the task's files: docs/CHRONASENSE_ACTION_API_V1.md §5 and §17 (the `IDEMPOTENCY_CONFLICT` row).
release order: rules, then Functions, then this Worker.
tests: see TEST_REPORT.md "TASK-092". No merge, deployment, production or real account.
→ status `review`; red zone, gate `approved`.

## TASK-093 — blocked (branch: task-093-press-wait-monotonic)
changed:
  - index.html and www/index.html ordinaryCaptureSettles use monotonic elapsed time. Stop still pins identity at press and samples the endpoint at settlement.
  - accounting-wall-observation.test.js adds seven Stop regressions.
tests: focused 8/8, mandatory 832/832, startup 7/7, cross-device 18/18, packaged 62/62 on retry.
blockers: hosted CI 51265295239 passed 14/16. Web and Android release pins require separate review and update outside task scope. Release gate failed.
deviations: none to timer semantics.

## TASK-093 — release pins updated (branch: task-093-press-wait-monotonic)
changed:
  - .github/workflows/ci.yml web and Android trees match the verified build per 8bc3694. Rules pin unchanged.
tests: hosted packaged 62/62, mandatory 832/832. CI 51271089885 passed 14/16.
blockers: learning-sync-emulator.test.js offline session disconnect warning reproduced locally. Firebase job and release gate failed. Learning sync is outside scope.

## TASK-093 — ready for review (branch: task-093-press-wait-monotonic)
Learning sync disconnect reproduced on main (2/10) and did not recur in the ten branch runs. No learning sync changes. Hosted CI https://github.com/shinyamadasan/Time-audit/actions/runs/51271089885 at 6cd77d9 passed 16/16 on attempt 2. Only failed jobs were requested again after documenting the baseline. Packaged release passed on attempt 1.

## TASK-093 — round 2 M1 ready for review (branch: task-093-press-wait-monotonic)
changed:
  - index.html and www/index.html ordinaryCaptureSettles refuse on either monotonic or wall deadline. Settlement-time endpoint unchanged.
  - accounting-wall-observation.test.js and tests/accounting-stale-command.spec.js cover forward refusal, retained timer and confirmed duration on phone and PC.
  - .github/workflows/ci.yml web and Android release hashes updated. Rules unchanged.
tests: focused 9/9 and 2/2, npm 2976 passed and 1 skipped, hosted CI 51285961169 passed 16/16 after a wider suite setup timeout rerun.
blockers: none
deviations: none

## TASK-094 · 2026-12-23 · The last clock-then-act cases, and "repeat logging" is required (task-094-flaky-cleanup; built by Claude)
changed (tests and CI lists only):
  - accounting-focus-authority-v1, accounting-qualification-closure (focus-skip), accounting-timeout-diagnostics, accounting-release-artifacts and
    accounting-staged-effects ("keeps an unrelated prior Undo"): the clock moves in the same page task as the action, through
    `retainedAccountingResult(page, name, at)`.
  - accounting-qualification-closure (focus-skip): the later Skip Break had the same race at the Break's end; it now moves its clock too.
  - accounting-stale-command.spec.js: `heldStop` takes `pingFirst`; new case "MF6: Keep server version with a ping held ahead of the Stop is
    refused". MANDATORY_COUNT 832 -> 833.
  - scripts/ci-known-failures.json: "repeat logging stays intentional and separate from Away" removed (226 -> 225); it now blocks CI.
unchanged: app files, playwright config, timeouts, every existing assertion. No skip or retry.
tests: see TEST_REPORT.md "TASK-094". No merge, deployment, production or real account.

## TASK-096 · 2026-12-23 · Learning-sync 'Error disconnect' flake (built by Claude)
root cause: a race in the test. The case went offline as soon as device B showed A's session. The server can tell B before A has the
  answer to its own transaction. Going offline in that gap makes the Firebase SDK end A's sent transaction with 'disconnect', because it
  cannot know the outcome (`cancelSentTransactions_`, @firebase/database). The bridge rightly reports that, and the case expects no warnings.
changed (learning-sync-emulator.test.js only):
  - The session case waits until neither device has an unanswered transaction, then goes offline. The test counts them at the SDK ref. The
    assertion is unchanged: any warning, 'Error disconnect' included, fails the case.
  - New: the same case with A's answers 250 ms late (fails without the wait); a real `permission_denied` still fails the case; a
    connection lost mid-upload is still reported, the edit stays on the device and arrives after reconnecting.
unchanged: app files, rules, release pins, helpers, timeouts. No skip, retry or message filter.
not a sync bug: after such a cut the app uploads again on reconnect (`pushAllLocal`, called by storage.js).
tests: see TEST_REPORT.md "TASK-096". No merge, deployment, production or real account.
→ status `review`.

## TASK-095 · 2026-12-23 · My Day and Focus run a prepared learning session (built by Claude)
changed:
  - learning-ui.js, learning-ui.css (new): Activity chooser, readiness chip, session block with Unlink, Focus session panel.
    A material check older than 7 days counts as not reachable (DECISIONS #69; one constant, the owner may change it).
  - index.html: `#focus-learning-panel`, `learningBadgeHtml()` on timed and Anytime rows, module tag, governed ?v= 20261223-task095.
  - household-my-day.js, daily-command-center.js: the chip on the My Day home and agenda cards. Start on a learning item opens its
    session in Focus through the existing guarded `execute()`. Every other item keeps its Start, label and stored shape.
  - focus-mode.js: three display-only calls to `renderFocusPanel()`. No timer, entry or Focus state change.
  - planning-continuity-ui.js: chooser in the task form; session saved first, taken back if the item is refused.
  - learning-sync.js: a synced session or plan refreshes the rows and the panel. sop-ui.js: `list`, `linkedTitle`, `link`; Unlink also
    clears the item's SOP activity.
  - Tests: learning-ui.test.js (20), tests/learning-my-day-focus.spec.js (20), one two-device case in tests/learning-sync.spec.js.
    tests/daily-command-center.spec.js: its seeded item is a learning item, so one assertion now expects "Start session"; a regular
    item is checked for "Start Focus". ci.yml: WIDER_COUNT 1119 -> 1140, web and bundle pins.
  - DECISIONS #69, CODEMAP, SMOKETEST 12b.
unchanged: rules (14031b8f…), functions/, Worker, storage.js, entry schema, learning-session-model.js.
tests: see TEST_REPORT.md "TASK-095". No merge, deployment, production or real account.
→ status `review`; suggested gate `approved` (it edits focus-mode.js and learning sync hooks).

## TASK-095 round 2 · 2026-12-23 · Fixes from the independent review (built by Claude)
base: a614320 (review) with origin/main ff0250d (TASK-092) merged; conflicts only in CHANGELOG, TEST_REPORT and REVIEW (both sides kept).
changed:
  - 1 Resume: learning-ui.js saves the place when a run begins, and takes the time already logged in the current part off the next run and the
    part's clock (`loggedInPart`). Also for a session that is not on this device, and after a reload.
  - 2 Refused start: the owner's Work length comes back when the run starts or the Focus screen closes, on every refusal and on an error.
  - 3 Hidden keyboard focus: `scroll-padding-bottom` on the Focus screen with a session (learning-ui.css); moving to a part scrolls it into view.
    The status notice above the bar ("Confirmed Focus", shown for as long as Focus runs) covered focused controls too, so its height
    (`--status-dock-h`) is kept free as well.
  - 4 Panel errors: caught in `renderFocusPanel()`, and at the three calls in focus-mode.js (`renderFocusLearningPanel`).
  - 5 Form: a session another open task has is offered last, with that task's name.
  - Tests: +3 unit, +17 browser, +1 two-device. The logged-time test uses one session per run, because a second run is now shorter.
  - DECISIONS #69, CODEMAP, SMOKETEST; ci.yml WIDER_COUNT 1140 -> 1158, web and bundle pins.
unchanged: timer, accounting, entry schema, heartbeat, doPing, rules (14031b8f…), and the four owner questions.
tests: see TEST_REPORT.md "TASK-095 round 2". No merge to main, deployment, production or real account.
→ status `review`; suggested gate `approved`.

## TASK-098 · 2026-12-23 · Focus opens at the top for every new run (built by Claude)
base: 2c4dae2 (origin/main 33646c7 plus the task entry). Fix: 95af14a.
changed:
  - focus-mode.js: `scrollFocusToTop()`, called when Focus opens for a new session and when a run that was not on this screen before
    appears. The browser kept the old position of the closed screen and brought it back when the session panel made it scroll again.
    The same run keeps its place: Hide and Open focus, a sync update, a Break, and the next round after Skip break or auto-start.
    "Start next session" after a Break is a new run and opens at the top (corrected in round 2).
  - index.html: focus-mode.js ?v= 20261223-task098. www/ copies match.
  - Tests: five cases in tests/learning-my-day-focus.spec.js. ci.yml: WIDER_COUNT 1158 -> 1163, web and bundle pins. CODEMAP.
unchanged: timer, accounting, heartbeat, doPing, restore order, entry schema, rules, layout and styles.
tests: see TEST_REPORT.md "TASK-098". No merge, deployment, production or real account.
→ status `review`; suggested gate `approved` (it edits focus-mode.js; display only).

## TASK-098, second item · 2026-12-23 · The status notice no longer covers the control the keyboard is on (built by Claude)
why: tests/learning-my-day-focus.spec.js "the keyboard position is never under the Hide / Exit bar" failed now and then (hosted run
51377309149 on TASK-097, and here). It is a real overlap, on main since TASK-095, not caused by the scroll reset.
cause: a background save adds a "Saving…" line to the notice, which grows 47 px upward over the row the keyboard is on. The app kept the
new height free for later scrolling only.
changed (6c76a3b):
  - index.html (+ www/), the status dock script: when the notice grows over a focused control in a Focus session, that control scrolls clear.
    It acts only if the control was clear before, so someone who scrolled on is not pulled back.
  - Test: the keyboard check measures once the page has laid itself out for the notice's height. Its assertions are the same.
    Two new cases (PC, phone) hold the taller notice on the screen. ci.yml: WIDER_COUNT 1163 -> 1165, web and bundle pins.
unchanged: the notice itself, its place and wording, timer, accounting, rules. Other pages: the same notice can still cover a focused control
on My Day; that is outside Focus and was not changed.
tests: see TEST_REPORT.md "TASK-098, second item".

## TASK-098 round 2 · 2026-12-23 · Fixes from the independent review (built by Claude)
base: f5ccd02 (review records on 780c932). Fix: d4d7ebf.
changed:
  - 1 Page jump after a tap: the status dock script in index.html (+ www/) moves only a control with visible keyboard focus
    (`:focus-visible`). A tap also gives focus, and the next background save then moved the page while someone was reading.
  - 2 Tests: the two notice cases reach the row with real Tab presses. Two new cases (phone, 100% and 200% text) tap a heading and expect
    no movement.
  - 3 `openCard()`: My Day registers an open card a moment after it opens (its toggle event), and a redraw before that closed it again. The
    helper now waits until My Day has registered it. No assertion, timeout or retry setting changed.
  - 4 The TASK-098 entry above said the round after a Break keeps its place. Corrected there: "Start next session" opens at the top.
  - 5 ci.yml: WIDER_COUNT 1165 -> 1167, web and bundle pins. MANDATORY_COUNT and CODEMAP unchanged (no logic moved).
unchanged: focus-mode.js, timer, accounting, sync, storage, entry schema, rules.
tests: see TEST_REPORT.md "TASK-098 round 2". No merge, deployment, production or real account.
→ status `review`.

## TASK-097 — blocked (branch: task-097-mv3-flake)
CORRECTED in round 2 below: the crash-restart cause and the blank tab in this entry are wrong.
changed:
  - tests/accounting-extension-mv3.spec.js (proofProxy and actual MV3 stop and upgrade). The five-second assertion could expire before a valid offline reply. A crash restart could also wait indefinitely for worker discovery. Arm response observers before relaunch, await disconnect, activate a blank tab after SIGKILL, require offline replay and online acceptance, and poll the badge. Allow 120 s across four launches.
tests: npm test passed. Four parallel copies passed 32/32 and another 32/32 with delayed 503 responses.
blockers: Hosted CI 51377309149 on 1f52fd5 passed both actual MV3 cases but finished 13/16. Wider shard 2 failed learning-my-day-focus.spec.js (PC keyboard position at 100% text, Do25 min), blocking both aggregate gates. Outside TASK-097 scope. Claude to triage before review.
deviations: status blocked pending the required green CI run. No product, rules or suite count changes.

## TASK-097 round 2 — crash relaunch waits for the killed browser to really exit (branch: task-097-mv3-flake)
cause (replaces "a crash restart could wait indefinitely for worker discovery"):
  - The first cause stands: the 5 s assertion could expire before a slow offline reply. That fix is kept.
  - The remaining failure came from the test, not the extension. After the simulated crash it relaunched on the same profile
    while the killed browser was still being torn down by Windows and still held the lock on the extension's storage. Chromium
    retries that lock for about 1 s, then reports `LOCK: Access denied`, and the extension keeps its write but does not send it.
  - Earlier checks missed it because `process.kill(pid, 0)` reports a killed process as gone within about 25 ms, long before its
    teardown ends, and the query for "who has this file open" leaves out processes that are being torn down.
  - Seen directly: with the old check, 3 of 200 cases failed. In all three the killed browser was still terminating and holding
    the lock after the relaunch, until 10, 11 and 38 s after the kill. The same was true at the check in 157 of the 200.
changed: tests/accounting-extension-mv3.spec.js only.
  - Before the kill, find every process of this test's own profile (and its children) and hold on to them; after it, wait up to
    60 s for all of them to exit. On Windows this waits on process handles, elsewhere on `ps` state. Other browsers never match.
  - The blank tab and its comment are gone: a tab does not wake a stuck worker.
  - Worker start, disconnect, process exit and the three replies each have a limit and a named error.
  - Assertions: none removed or loosened; one added (the killed PID is among the watched processes).
tests: see TEST_REPORT.md "TASK-097 round 2".
deviations: none. No app, extension, rules, retry, skip, known-failure or suite count change.

## TASK-099 · 2026-12-23 · Learning-only Worker variant and safe deploy instructions (built by Claude, claude2)
changed:
  - Worker src/mcp.js: `LEARNING_ONLY` (learning on, Execution Review off, 16 tools). src/learning-only.js (new): its entry point.
    No tool, scope, OAuth or body-cap code changed.
  - Worker scripts/deploy.mjs: `--learning-only` and `--full`. No default variant: `--confirm` or `--dry-run` without one, and two
    together, are refused. A bare run only checks the settings file. Every variant is refused without CHRONASENSE_SECOND_SUBJECT.
  - docs/LEARNING_RELEASE_RUNBOOK.md (new): Function by gcloud source-only update with a before/after settings check, then the
    learning-only Worker, the reconnect, live checks and rollback.
  - docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md: on hold; Function deploy and rollback moved from the Firebase CLI to gcloud; commands use `--full`.
  - Worker README, DECISIONS #70, CODEMAP.
  - Tests: +10 in the Worker suite. deploy-argv.test.js: `--confirm`/`--dry-run` cases name a variant, and the plan cases use six fake
    settings with `--full`. Every earlier refusal is still tested.
unchanged: functions/, rules, app, www/, package files, CI. The full (21 tools) and forward-fix (11 tools) Workers.
note: the acceptance text "no request gets the review body cap" is built as "no review tool call gets it". The three learning writes keep the
  same 60 KiB cap (TASK-089), because one session may be 40 KiB.
tests: see TEST_REPORT.md "TASK-099". Nothing deployed or merged.
→ status `review`; suggested gate `approved` (it decides what a production deploy turns on).

## TASK-099 round 2 · 2026-12-23 · Fixes from the independent review (built by Claude, claude2)
changed:
  - M1 docs/LEARNING_RELEASE_RUNBOOK.md: pasted blocks stop at the first failure and leave the window open. Every run uses new folders. `prepare`
    needs the full commit, on main; `ready` proves the folder to upload and the recorded settings right before gcloud; `live` downloads the live
    source and compares it. The Worker is built from its own copy of the commit: tests and `--dry-run` first, then the plan, then `--confirm`
    in its own block. The rollbacks and the corrected-source path use the same steps.
  - M1 docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md: the Function, Worker, rules, rollback and forward-fix commands got the same protection.
  - M2 runbook 5.6: both users ask for today's plan before anyone reconnects; roll back if either fails. Also in the Execution Review runbook.
  - scripts/deploy.mjs: `--dry-run` with `--confirm` is refused; a `replace-with-` placeholder as the second subject is refused. +2 tests. The old
    test case for both flags without a variant moved to the new test, because it now gets the clearer message.
  - README and runbook: never run a bare `npx wrangler deploy`. TASK_029_HANDOFF.md R1: pointer to the current way to remove the second user.
unchanged: functions/, rules, app, www/, wrangler.jsonc, package files, CI, tool lists. Follow-up, not here: bundling the new entry point in CI.
tests: see TEST_REPORT.md "TASK-099 round 2". Nothing deployed or merged.
→ status `review`; suggested gate `approved`.

## TASK-099 round 3 · 2026-12-23 · Runbook nits 1 to 6 from the recheck (text only; built by Claude, claude2)
changed:
  - Nit 1: `<release commit>` and `<merged head>` are quoted in every `prepare` and `worker_prepare` line, so an unfilled one stops.
  - Nit 2: Worker rollback in any window: `npx wrangler rollback <old version> --name chronasense-conversational-bridge`, only before the reconnect.
  - Nit 3: `record` refuses to replace a recorded rollback point. For a new release its message gives the line that sets the old one aside.
  - Nit 4: `ready` stops if the recorded revision is not the one that serves.
  - Nit 5: what to do on `NOT READ` and on a gcloud `ERROR`. `record` now also downloads the current live source, so a missing permission shows first.
  - Nit 6: TASK_029_HANDOFF.md R1 names the `STOP` that is expected after the second user is removed.
  - Needed for nit 3: the settings check leaves out `allTrafficOnLatestRevision`. It changes when traffic is pinned, so a corrected deploy
    needed a second `record`. Now the first notes stay valid. `live` still stops while traffic is pinned.
  - The Execution Review runbook has the same fixes where it shares the blocks.
unchanged: src/, scripts/, tests, functions/, rules, app, www/, wrangler.jsonc, package files, CI.
tests: see TEST_REPORT.md "TASK-099 round 3". Nothing deployed or merged.
→ status `review`; suggested gate `approved`.

## TASK-102 · 2026-12-23 · Finish a learning session: proof, what was hard, what is unclear, then Done or Continue (L4a; built by Claude, claude1)
changed:
  - learning-outcome.js (new): the outcome's shape, limits and final-once rule, the same as the Action API's; the gaps of the plan's last session.
  - learning-finish-ui.js (new): the finish sheet, its drafts per account, and sending. `LEARNING_FINISH_DEFAULTS` holds the four product defaults.
  - learning-sync.js: `recordOutcome()`, a transaction that never replaces a recorded outcome. Same document, format, merge and path.
  - learning-ui.js/.css: notices the end of a session run once its entry is logged; "Finish session", "Reflection waiting", "Session finished",
    "Start again"; "Still open from your last session" in the row and in Focus.
  - index.html: `startVoiceLog(sink)` can give the words to a text box; two import-map names; release token 20261223-task102.
  - storage.js: the account change also closes the sheet (one name in the list).
  - tests/ack-room.js: opt-in `learning: true`. tests/learning-my-day-focus.spec.js: the full learning run now closes the sheet; no assertion removed.
  - Cherry-picked 415775e (test only): the logged-time case starts at noon, so it does not cross midnight.
  - CI: count 1167 -> 1192, web and bundle pins. Rules pin unchanged.
unchanged: entry schema, timer, accounting, heartbeat, doPing, restore order, sync format, rules, functions, Worker, extension, focus-mode.js.
decisions: DECISIONS #71, with the four defaults the owner has not confirmed yet.
tests: see TEST_REPORT.md "TASK-102". Nothing deployed or merged.
→ status `review`; suggested gate `approved` (synced learning data).

## TASK-102 round 2 · 2026-12-23 · Fixes from the independent review, and default 3 changed (built by Claude, claude1)
changed:
  - Must fix 1 (learning-finish-ui.js): text is called kept only after it was read back from storage. Without room, the sheet says so, stays open with the text and
    asks before closing: in the form, while sending, and after a refusal. An unkept one is sent from the screen when the connection is back.
  - Must fix 2: the sheet waits while any native dialog or `*-overlay` of the app is on screen (sign-in and recovery prompts too), then opens once.
    A form that was closed but still holds the keyboard does not count as writing.
  - Default 3 is now `recordsStepHistory: true`: Done writes the `plan_step_completed` event of a tick in Learning Plans, and the daily learning routine closes.
    Nit 2: a failed write is tried again on every connection and start and from "See what you recorded", also after a crash; never for a tick made elsewhere.
  - Nit 3: the heading with "Not now" stays in view. Nit 4: a blocked microphone is named, and a late voice answer never replaces "Saving…" (index.html: one handler).
  - Nit 5: labels of many long objectives are shortened further when they alone pass 14 KB. Nit 6: a queued reflection is sent after an account change and back.
  - Nit 7: tests for the account check in the transaction, Learning Plans runs, and the wait for the entry.
unchanged: entry schema, timer, Focus accounting, sync format, rules, functions, Worker, extension, focus-mode.js, learning-sync.js, learning-ui.js.
decisions: DECISIONS #71 updated. The owner still has to confirm the four defaults.
tests: see TEST_REPORT.md "TASK-102 round 2". Nothing deployed or merged.
→ status `review`; suggested gate `approved`.

## TASK-102 round 3 · 2026-12-24 · A repeated Escape no longer loses text that has no room (built by Claude, claude1)
- `learning-finish-ui.js`: a browser lets a page stop Escape only once or twice in a row, then closes the dialog itself, whatever the owner answered. When that happens
  while the sheet still has something to show, it comes back at once with the text, the keyboard focus, the selection and the scroll position (`comeBack`). In the form, while
  sending and after a refusal. Every close of our own (Done, Continue, Not now, OK, an account change) still closes it for good. An answer from the account
  that arrives in that moment is still shown in the sheet.
- If the device has no room even to remember that the Life history event is still to be written, the message says to leave the app open instead of promising a retry.
- DECISIONS #71: the owner confirmed default 3 on 2026-12-24 (UTC); known limits 6 to 8 added.
- ci.yml: wider count 1213, web and bundle pins. Rules unchanged.
tests: see TEST_REPORT.md "TASK-102 round 3". Nothing deployed or merged.
→ status `review`; suggested gate `approved`.

## TASK-103 · 2026-12-23 · A forgotten ordinary timer asks before it saves (built by Claude)
changed:
  - index.html, new "Long Timer" section: one limit (`LONG_TIMER_LIMIT_MS`, 4 h of unlogged time), one dialog with a check-in and a "when did it end" step.
  - Every path that logs the running block asks past the limit: Stop (online, offline, from another device), Mark done, Switch, Break, Away, Start Focus,
    quick log and log form, the four past-block forms when they cut the session, and "closed intentionally" in the recovery prompt.
  - PC Time ticker: writes nothing past the limit with nobody present, and stops growing one entry at 4 h until someone answers. The start stays.
  - Past the limit the check-in replaces the recovery prompt after a reload. Under the limit nothing changed.
  - "Save nothing" from another device is `remoteStop` v 2. A chosen end there uses the press time as the entry id (`entryId`).
  - accounting-wall-observation.test.js: its extracted Stop now includes the shipped gate and limit. No assertion changed.
  - DECISIONS #72, CODEMAP, ci.yml (new mandatory spec, 833 -> 891; web and bundle pins).
unchanged: entry schema, rules, functions, Worker, extension, focus-mode.js, storage.js, past records.
tests: see TEST_REPORT.md "TASK-103". Nothing merged or deployed.
→ status `review`; suggested gate `approved` (timer state).

## TASK-104 · 2026-12-23 · A partner's last plan stays visible after midnight (built by Claude, claude1)
base: e4e83c2 (origin/main 1f325a1 plus the task entry). Cherry-picked first: 415775e, the test-only midnight clock fix.
changed:
  - household-my-day-model.js: new state `previous` for the immediately previous day, from the publisher's midnight to their noon, for the app
    publish and the plan update alike. From noon the "no update" message carries the age of the newest plan, also when that is a plan update.
  - household-my-day.js: heading "Alyssa’s plan for Wednesday", a line that it is not today's plan, Done/Planned rows, no completion count.
  - index.html: ?v= 20261223-task104 on those two files. www/ copies match.
  - Tests: 24 model cases; new tests/partner-plan-after-midnight.spec.js (12); tests/household-env.mjs `meals: false`. ci.yml: WIDER_COUNT
    1167 -> 1179, web and bundle pins. CODEMAP, DECISIONS #73 (#72 on the task branch; renumbered at the release merge).
  - Four older assertions said "stale" for the previous day before noon. They now expect `previous`, and still require that it is never `ready`.
unchanged: partner-plan-update-model.js and its functions/shared mirror, storage.js, publishing, rules, Functions, Worker, CSS, other cards.
tests: see TEST_REPORT.md "TASK-104". No merge, deployment, production or real account.
→ status `review`; suggested gate `approved`.

## TASK-101 · 2026-12-23 · Focus and My Day controls stay visible and reachable by keyboard (built by Claude)
changed:
  - index.html, `<style>` before `#focus-overlay`: a Focus run without a session panel shows the status notice at the bottom edge and keeps a fixed
    room above it, so Hide, Exit and Skip break are never under it and nothing shifts when a save adds a line. If the content does not fit, it scrolls.
    The content sits 56 px higher than before while a notice shows, on PC too. Learning runs are laid out as before.
  - Same style: while Focus is open, My Day, the navigation and closed overlays are `visibility: hidden`: no Tab stop, nothing for a screen reader.
    Not `inert`, because the partner view, week share, the Undo notice and dialogs live inside My Day but are drawn above Focus.
  - index.html, status dock script: `keepClear()`. The TASK-098 rule now also holds on My Day. A tap or click never moves the page, also in a text
    field, which is `:focus-visible` after a tap. A control reached with Tab is also cleared when the browser is still scrolling to it, or stopped
    short, as it does for the Capture field (3 to 4 px under the notice on main before any save).
  - focus-mode.js, new block at the end: the keyboard goes into Focus when it opens and back when it closes (Open focus after Hide; else the control
    it came from, its row, or the navigation). It follows the screen's `open` class, so no start, stop or restore code changed.
  - focus-mode.js ?v= 20261223-task101; www/ copies; ci.yml pins and WIDER_COUNT 1167 -> 1201; CODEMAP.
  - tests/focus-my-day-controls.spec.js: new, 34 cases. Cherry-picked 415775e (test only): the logged-time case no longer crosses midnight.
unchanged: timer, accounting, heartbeat, doPing, restore order, schema, sync, rules, functions, Worker, extension, learning-ui.js.
tests: see TEST_REPORT.md "TASK-101". No merge, deployment, production or real account.
→ status `review`; suggested gate `approved` (focus-mode.js).

## TASK-101 round 2 · 2026-12-23 · Short screens, and the keyboard after Focus closes (built by Claude)
Answers the two must-fixes, the missing tests and the nits of the review at 2007852 (REVIEW.md, a6fce01).
changed:
  - index.html, `<style>` before `#focus-overlay`: the room for the notice is now the bottom border of the Focus screen, and Skip break, Hide and Exit are
    sticky above it. On a short screen the rest scrolls behind them; where everything fits, the layout is as in round 1. Their offsets follow the text size.
  - Same style: the closed Focus screen is `visibility: hidden`, so Tab and Enter cannot reach it. It now disappears at once instead of fading out for 0.3 s.
  - Same style: nothing that Focus hides, and nothing in the closed Focus screen, has a transition. "transition: all" on many controls kept them reachable for
    about 150 ms, also in round 1 (the "run on another device" case fails on 2007852 for this reason when the machine is fast).
  - Same style: a control reached with the keyboard on My Day keeps 8 px above it, so the ring around "Open focus" is whole.
  - focus-mode.js, KEYBOARD POSITION: `leave()` takes the first control that really takes the keyboard, in order: Open focus, where it came from, the task's
    row, the My Day tab, any other. No longer "Start" of the next task (round 1), because a second Enter after Exit would start a run. With a dialog or panel above, it waits until that has closed.
  - ci.yml: pins, WIDER_COUNT 1201 -> 1243. CODEMAP. www/ copies. The ?v= token stays: the version before was never released.
  - tests/focus-my-day-controls.spec.js: 34 -> 76 cases. No case removed or loosened; the "200% text" titles now say what they measure.
unchanged: timer, accounting, heartbeat, doPing, restore order, schema, sync, rules, functions, Worker, extension, learning-ui.js, the known-failure list.
tests: see TEST_REPORT.md "TASK-101 round 2". No merge, deployment, production or real account.
→ status `review`; suggested gate `approved` (focus-mode.js).

## TASK-100 · 2026-12-23 · Extension keeps tracking after a tab change and after a storage error at startup (built by Claude)
the defect: the check after saving the current session compared JSON text. Chrome returns stored keys sorted, so it failed on every tab change.
changed, browser-extension/background.js (version 1.2):
  - The check compares each value. A missing or different value still pauses tracking.
  - The first storage read of a new worker is tried up to 20 times, 1 s apart, for at most 25 s, before anything changes. A failure that lasts
    still pauses and shows its reason. No other read is retried, and `trackingFault` is never cleared.
  - A second way into the same pause, also on main: at worker start `init` edited the current session in place while a tab event was reading it
    back, so the values differed. It now makes a copy.
found behind the pause and fixed, because each one lost time or logged it wrongly on the normal path:
  - A stay longer than 5 minutes could be lost. Every worker start restarted the alarm, so a page that changes its title kept it from ever
    ringing. A running alarm is now kept, and its period is 4 minutes, below the 5-minute gap rule.
  - Page loads on one site less than a minute apart were all dropped. They are now one stay.
  - The last part of a stay was dropped when it came under a minute after the alarm.
  - Going back to a site within 10 minutes stretched its entry over another logged site, or over idle time. It is now a new entry.
  - With another program in front, the last browser tab could be recorded. Only the focused window counts now.
  - A computer that slept while the worker was running could count the sleep. The 5-minute gap rule now applies there too.
  - A site opened while the alarm was still being handled could start a moment before the previous site's logged end. It now starts at that end.
  - A saved session without a heartbeat, which 1.1 could leave, would have been counted up to the update.
also on this branch: 415775e cherry-picked, a test-only fix for learning-my-day-focus.spec.js (its clock crossed midnight). Not part of TASK-100.
other readbacks checked, none has the mistake: the device id and the unbound session are single strings; pending-writes.js stores and compares
  one JSON string (outbox, captures) and compares objects through `EntryPhysicalKeys.same`, which sorts keys. The popup has no readback.
also: SETUP.md, how to update without losing waiting time. CODEMAP. ci.yml WIDER_COUNT 1167 -> 1177. The test mocks know `alarms.get` and `windows.get`.
unchanged: entry fields, outbox, sync, rules, functions, Worker, app, www/. The release pins do not cover these files. No past record is touched.
NOT fixed, needs an owner decision: the shipped extension sends nothing to ChronaSense. It keeps every entry in its own storage as
  `physical-fence-unproven`, because the switch for sending (`__chronasenseExtensionAccountingCapability`) is set only in tests. On main since 1.1.
  Waiting entries are never removed. At 782 bytes per update (measured in review), Chrome's 10 MB limit is reached after about 13,400
  updates; saving then fails and tracking pauses. The old pause hid this too.
tests: see TEST_REPORT.md "TASK-100". Nothing deployed or merged.
→ status `review`; suggested gate `approved` (logged time).

## TASK-100 round 2 · 2026-12-23 · No browser time while the user is away or the computer sleeps (built by Claude)
review: CHANGES REQUIRED on d875b3a (REVIEW.md "TASK-100 review", record 6e5b694). A page or advert that reloads by itself logged 48 of 60 idle
  minutes, and waking from sleep could log the whole sleep.
changed, browser-extension/background.js (still version 1.2, not released):
  - Nothing starts or continues a stay, or renews the heartbeat, unless `chrome.idle.queryState` says "active" (new `userIsActive`). This covers page
    loads, tab changes, window focus, worker start, account change (all through `switchTab`), the alarm and the `active` event. If the user is not
    there, an open stay ends at its last heartbeat; the `active` event starts the new one.
  - The question is asked when the event is seen. The answer is awaited inside the event queue, so tab changes keep their order.
  - A failed or missing `queryState` counts as "not there". The alarm used to assume "active". Time can be lost then, never invented, and tracking
    does not pause.
  - The `active` event applies the 5-minute gap rule before it renews the heartbeat.
  - The alarm now looks at the tab in front when no stay is open. Without this, a stay ended by a query just before Chrome itself reports "idle"
    could stay closed until the next tab change, because no `active` event follows.
unchanged on purpose: reading or watching without input ends after 5 minutes, at the last heartbeat. Leaving the browser and signing out still end
  a stay at that moment, under the gap rule only: Windows may report the lost focus before the lock, and that time was real use.
also: SETUP.md no longer says usage reaches the account. Sending stays off and pending-writes.js is untouched. ci.yml WIDER_COUNT 1177 -> 1180.
known limits of the logged time (not changed here):
  too little: a visit under a minute is not logged. Up to about 4 minutes before idle or lock are missing, because the last heartbeat is
    the end. Reading or watching for more than 5 minutes without input is not counted. A blank new tab ends the stay, so
    parts under a minute around it are dropped. A return missed by Chrome's idle event waits for the next alarm, up to 4 minutes.
  too much: a return to the same site within 10 minutes joins the two stays, and counts the time between them in another program, on a site that is
    not logged, or signed out (5 minutes each time in review; the same on main). Closing and reopening the browser within 5 minutes can count
    the gap. Up to 5 minutes without input count as use, as before.
  shifted: tab events carry no time, so a worker that Chrome starts late logs a site change late (21 s seen once on a busy PC).
  The spec case "leaving the browser ends the site..." has two separate entries only because it also sends an idle event. Without one, they join.
tests: see TEST_REPORT.md "TASK-100 round 2". Nothing deployed or merged.
→ status `review`; suggested gate `approved` (logged time).

## TASK-108 · 2026-12-24 · The Brain Dump screen is organised (built by Claude)
owner: "i want the brain dump part of the app polished like right now its so chaotic there."
changed on screen:
  - Title, one short line and a capture field in the app's own style (it was a white browser box).
  - "New" with a count. The first new thought is open with four choices: Do first, Plan it, Hand off, Maybe later. One tap sorts it and opens
    the next. It took three taps. The other new thoughts show one Sort button.
  - Sorted thoughts sit in those four groups. Each row has its text, one main action (Do today, Pick a day, Hand off, Archive) and a More button
    with the other actions and "Move to".
  - "Handled" is one closed row with a count. It holds Edit, Reopen and Open in plan.
  - Sections show 10 rows, then "Show all". Long text shows three lines until its row is opened.
  - First use, nothing new, all handled, offline and waiting for confirmation each have their own look. The My Day tray uses the same four names.
changed in behaviour:
  - Hand off asks "Who takes this? (optional)" in the row instead of a browser prompt. Cancel now cancels; cancelling the prompt still handed the item off.
  - A sorted item can move to another group, except while an action is unconfirmed or claimed.
  - An open edit or day picker is no longer rebuilt when another device changes something (DECISIONS #75).
files: brain-dump-ui.js, new brain-dump.css, index.html, www/ copies. Brain Dump version token 20261222-task085-brain-dump-clock-v1 ->
  20261224-task108-brain-dump-v1. ci.yml: WIDER_COUNT 1314 -> 1338, web and bundle pins. CODEMAP, DECISIONS #75.
unchanged: brain-dump-model/-repository/-promotion/-sync.js (byte-identical), stored fields, sync, rules, Functions, Worker.
existing tests changed (selectors and wording; each still checks the same behaviour):
  - brain-dump-eisenhower.spec.js: the `triage()` helper taps one group, then waits 400 ms for the double-tap guard. "To triage (n)" -> New count. The
    four quadrant labels and "Triaged (4)" -> the item is in its group. Handled is opened before its rows are read. "Recently handled" -> Handled
    count. The delegate prompt -> the field in the row, "Delegated — Alex" -> "Handed off to Alex". Two titles reworded.
  - brain-dump-production-ux.spec.js: the same helper, Handled opened first, delegate through More, "Triaged (1)" + "Schedule — important, not
    urgent" -> Plan it 1 with the item in it, "Archive candidate" -> Maybe later, "Moved back to triage." -> "Moved back to Plan it.".
  - brain-dump-plan-tray.spec.js: the four names, Handled opened first, "To triage (12)" -> New 12, the "tray has no triage controls" check looks for
    the new controls. One title word.
  - personal-day-boundary-web-runtime.test.js: the new version token; the old one joins the list of previous ones.
tests: see TEST_REPORT.md "TASK-108". Nothing deployed or merged.
→ status `review`; gate `approved` (held for the owner's merge).

## TASK-105 · 2026-12-23 · An empty new day keeps last night's plan on the partner card (built by Claude, claude1)
base: 94d3872 (main 3f0160b plus the task entry).
rule changed (owner decision, DECISIONS #74, supersedes that part of #73): an EMPTY new-day plan no longer replaces the kept plan.
changed:
  - New optional field `previousDay` {dateKey, tasks: id, title, done, when}: in the app's partnerView and in the Function's planUpdate. Each
    publisher reads it from its own plan records, never back from `/shared`.
  - Sent only while daily sharing is on, today's list is EMPTY and it is before noon in the publisher's timezone. This is less than the approach
    in the task ("beside today's"): the viewer would never use it beside a list with tasks.
  - index.html: partnerPreviousDay(); partner-plan-update-model.js now loads before partner-view-model.js; ?v= 20261224-task105 on four files.
  - partner-view-model.js, partner-plan-update-model.js (+ functions/shared mirror): build, validate and compare the field.
  - household-my-day-model.js: the source that decides today also decides the previous list; day and noon are checked again on every read.
  - functions/src/partner-plan-update.js: adds the list from the records already loaded, no extra database read. functions/src/plan-read.js (not in
    the task's file list): dayAtNoon(), so that the Function picks the same previous day as the app with a personal-day boundary.
  - household-my-day.js: the hidden partner card is emptied after sign-out or withdrawn sharing (TASK-104 review nit 1).
  - Tests: new tests/partner-plan-empty-day.spec.js (11) and unit cases. ci.yml: WIDER_COUNT 1314 -> 1325, web and bundle pins.
    No existing assertion changed: a node without the new field still reads as an empty day.
unchanged: storage.js, rules, Worker, CSS, entries, plans, timer state, other cards.
needs a Function deploy (separate approval): the AI cases only. The app cases work with the web release alone.
known limit: if yesterday's record cannot be read, the Function writes the empty new day without the list, and the kept plan is lost.
tests: see TEST_REPORT.md "TASK-105". Nothing merged or deployed; no production data or real account.
→ status `review`; suggested gate `approved`.

## TASK-106 · 2026-12-24 · Small known bugs from the reviews of TASK-100 to 103 (built by Claude, claude2)
base: 56445db on main 3f0160b.
logged time (index.html, Long Timer):
  - 103-7: past 4 h, a Stop on this device that would be refused keeps the prompt and the chosen end, and says what to do. A ping still being sent gets
    the same short wait as an ordinary Stop. The same for "It is right as it is" and "Yes, save nothing".
  - 103-1, 103-3: the check-in does not open while a Stop would be refused, nor over the recovery prompt, the sleep reminder or the sleep setup.
  - 103-5: "Use <time>" keeps its exact moment until the day or time is edited (clocks going back).
  - 103-6: in PC Time the end step says until when time is already saved, and to edit that entry if it ended before then.
  - 103-2: a unit test finds every staged accounting command and requires it to be under the 4-hour question or on a short list of exceptions.
  - 103 display: after a save with an earlier end, the total on this device starts where the timer went on. Device-local and display only: the session,
    its start, entries and sync are unchanged. Undo shows the whole session again.
other:
  - 102-1, 101-5 (learning-finish-ui.js): keys stay in the sheet in the moment before it reopens; a button that gets the keyboard back is scrolled into view
    only when the browser shows a keyboard focus ring.
  - 100-1 (browser-extension/background.js): an idle answer that takes more than 5 seconds counts as "not there". Manifest version unchanged (1.2).
  - 101-1, 101-2, 101-4 (index.html styles): on very low, wide screens Skip break stands beside Hide and Exit; in a regular run the short message stands at
    the top; no sideways scroll, and a smaller clock below 360 px.
  - Focus music (focus-mode.js): after every file failed once in a row, one new try after 30 seconds, not without end.
  - ci.yml: a failed Android build keeps gradle.log.txt for 14 days. Counts 905 and 1329, web and bundle pins. `?v=` 20261224-task106.
unchanged: at or under 4 hours; entry schema, sync, pending-writes.js, extension sending, rules, Functions, Worker.
tests: see TEST_REPORT.md "TASK-106". Nothing merged or deployed.
→ status `review`; suggested gate `approved` (timer state).

## TASK-109 · 2026-12-24 · One professional look for Week, Trends, Life, Learning and Career (built by Claude, claude2)
base: 93ffcdb on main 9b61183.
bug fixed: the date range read "Dec 21 - 2026 (day: 27)". Now "Dec 21 – 27, 2026", "Nov 30 – Dec 6, 2026", "Dec 28, 2026 – Jan 3, 2027" in Week, the share text and
  the saved weeks in Trends (formatDateRange).
new files: DESIGN.md (tokens, sizes, parts, rules), tabs.css (the shared look, scoped to the five views; DECISIONS #77), tests/tabs-look.spec.js (15).
changed on each tab:
  - Week: title, range and arrows in one row; Share and Export quiet; key numbers, then the chart, then details. The chart has patterns and numbers, not only colours. The
    month is a calendar. Activities and older days fold. No data: one line and "Open My Day" instead of empty cards and a red $0.
  - Trends: what the week says first; review and plan are two separate forms, each with its dates; saved weeks fold.
  - Life: Overview, Timeline, Next step. Technical words replaced ("Not connected to ChronaSense yet"); empty lines have the button that fills them.
  - Learning: one empty message instead of two; next step first; edit buttons are small icons with names; "Delete plan" stands apart at the bottom.
  - Career: next step first with its button; skills and projects as lists in words instead of K1 P0 chips; add buttons beside their heading; every form has Cancel.
also fixed in these views:
  - Tapping a day of another week in the month reset the selection (setWeekMode2). It now opens that day in its own week (openMonthDay).
  - Activity and project names, review and plan answers were put into Week and Trends without escaping. They are escaped now.
  - The filters of "All entries", open folds and the keyboard position survive a redraw.
  - The Career import replaces the whole profile (as before). The form now says so when there is something to replace.
unchanged: calculations, stored data, ids and handlers in use, sync, rules, Function, Worker, timer, entries, streak code, My Day, Brain Dump, Settings, Focus, dialogs.
tokens: ?v= 20261224-task109 for the governed group and the changed files; 20261224-task106 is retired. ci.yml: WIDER_COUNT 1340 -> 1355, web and bundle pins.
found, not changed (outside this task or a calculation):
  - My Day, "yesterday" banner (renderYesterdayPromise): the saved waste and avoid texts are not escaped, so markup typed there runs.
  - Month "Distraction cost" counts only the old type `distraction`, so it reads $0 beside hours of waste. The week's cost counts entries, not minutes.
tests: see TEST_REPORT.md "TASK-109". Nothing merged or deployed.
→ status `review`; suggested gate `approved` (held for the owner, as the task says).

## TASK-108 round 2 · 2026-12-24 · Two data faults and the smaller points from the review (built by Claude)
review: back to codex on f941b5f (REVIEW.md "TASK-108 review"). Main 9b61183 is merged in.
changed:
  - 1 Edit under Handled: Save writes only the fields changed here. A field nobody touched follows the other device. If both changed the same field, both
    texts are shown with "Keep mine" and "Use the other one", and Save writes nothing before one is chosen.
  - 2 An item that leaves the list while it is in use: focus waits on the group's heading, never on another item. Keys typed there do nothing, also not
    the app's "l" for Log. A message says what happened and names what was not saved. Checked for the name field, day picker, More, edit, main button,
    Reopen, the four choices, an emptied group, and a row pushed out of a shortened list (it now stays while it has the focus).
    After your own Archive, Give to someone or sort, focus still goes to the next row. After Do today or Add to plan it goes to the heading, because the
    answer comes later.
  - 3 Day picker after midnight: the day moves to the new today; a later day that was chosen stays. If midnight passed with no redraw, Add to plan first
    shows the new day and adds nothing yet.
  - 4 The action is "Give to someone" on the row, under More and in the form; "Hand off" is only the group. Messages and Handled say "Given to Alex".
    Screen readers hear "Move to Hand off: ..." for the move.
  - 5 Double-tap guard: counts from the moment the change was painted. Keyboard and assistive clicks (detail 0) are never held back.
  - nits: 6 tray says "2 new to sort"; 7 Enter saves in every form; 8 row buttons are 8 px apart; 9 an Add in the moment after an account switch stores
    nothing; 10 a handled item is not sorted again; 11 the blank line in ci.yml.
  - also found: the room for the status notice was counted twice, so the page jumped after a sort. Fixed in brain-dump.css.
left: the typed draft still stays behind the sign-in screen after sign-out (part of nit 9), so the same person finds it again after signing in. It is
  removed when another account signs in.
files: brain-dump-ui.js, brain-dump.css, www/ copies. Version token unchanged (never shipped). ci.yml: WIDER_COUNT 1364 -> 1375, web and bundle pins.
unchanged: brain-dump-model/-repository/-promotion/-sync.js equal main.
existing tests changed (wording and selectors only): brain-dump-eisenhower and -production-ux: "Handed off to" -> "Given to", the form's main button is found
  by its form, the wait after a sort counts from the paint. brain-dump-plan-tray: "12 to triage" -> "12 new to sort". brain-dump-organised: the new names.
→ status `review`; gate `approved` (held for the owner's merge).

## TASK-109 round 2 · 2026-12-24 · Three faults and the small points from the review (built by Claude, claude2)
review: changes required on 4e3650d (REVIEW.md "TASK-109 review"). The design is unchanged. Main a5634ee (TASK-108, live) is merged in as 5fe68bb; its Brain Dump code and token are kept exactly.
fixed:
  - 109-1 Week, chart totals: they now come from the same entries and sum as the Time split (sumEnergyMinutes over the week). Tue 22:30 to Wed 01:00 read 1.5h under the chart
    and 2.5h everywhere else. A bar still shows the part of a block on the day it began, as main and the day page do, so the bars can add up to less than the totals.
  - 109-2 Trends, "Lost to waste" and "Top activity": rounded as the sentence above them and as main. 69 minutes is 1.1h in all three places (was 1.1h and 1.2h).
  - 109-3 Week, keyboard: opening or leaving a day (chart, "Whole week", "See this day", a day in the month) puts the focus on that day in the day row, and the page stays there. When the
    pressed control is gone the focus goes to "Earlier" or the page title. Taps and sync never move the page.
  - Month: a day of 10 hours or more shows one decimal, as its own page does (was a whole number).
  - Career import: the form said that an import replaces the page. It never did: import is refused once there is Career data. The form now says that. The same wrong line stands in the round 1
    entry above ("The Career import replaces the whole profile"); this entry corrects it.
round 1 changes that the entry above did not list:
  - A day's "Distraction time" was shown in hours (1.9h). It is in exact minutes again, as on main (115m).
  - The filters of "All entries" stay on when you go to another week: the type always, the activity when that week has it. Main cleared both. This stays, and the filter shows it.
words (display only; stored values, ids, kinds and rules are unchanged):
  - Career: Evidence -> Proof, Execution -> Real work, Shipping -> Delivered, "Low confidence" -> "How sure: low", "Historical evidence held aside" -> "Older proof not counted", and the
    suggestions and warnings that used these words.
  - Life: "Tracked capabilities" -> Skills, "Evidence records" -> Proof, and the same names for the five kinds. "What this looks at" and "Other valid options" use the same words.
files: index.html, tabs.css, capability-career-ui.js, -import.js, -analytics.js, life-character-sheet-ui.js, cross-domain-intelligence-ui.js, -model.js, www/ copies, tests. Token unchanged (never
  shipped). ci.yml: WIDER_COUNT 1401 (main 1375 + 26 in tests/tabs-look.spec.js), web and bundle pins.
found, not changed: "Deep work" at the top of Week and the Time split round differently, so 69 minutes reads 1.1h and 1.2h. Main shows the same two numbers.
not here: the "yesterday" banner (TASK-112) and the week name around New Year (TASK-113).
tests: see TEST_REPORT.md "TASK-109 round 2". Nothing merged to main or deployed.
→ status `review`; gate `approved` (held for the owner's merge).


## TASK-113 · 2026-12-24 · The week around New Year has one name (built by Claude)
base: main a5634ee (TASK-108) merged into the branch as 0f6fcbf, before any code.
changed:
  - storage.js: `getWeekKey` gives the ISO week, so Dec 28 to Jan 3 is 2026-W53 on all seven days. `canonicalWeekKey` reads an old name (2027-W00,
    2025-W53) as the week it was written in. No stored record is rewritten, moved or deleted (DECISIONS #78 has the full rule).
  - Weekly review and plan: the copy under the right name is in the form; a different text under the old name is in History, in the same week card, as
    "another version, saved ...". The same text under both names is shown once.
  - Each save writes only its own part of the week's record, and incoming records are merged part by part. Before, a save wrote the whole record with
    whatever this device remembered of the other part.
  - The reported plan bug is fixed, because "a second device loses nothing" needs it: a plan save set only `plan.savedAt`, and sync compared only the
    record's `_savedAt`, so an edited plan did not reach a second device, and that device could write its old plan back. Confirmed by a failing test.
  - A save is held once when another device changed the text after the form was filled: an untouched form is filled again; typed words stay in the form, the
    other text is shown in History, and the next save goes through.
  - Week labels are counted in UTC. In a timezone with southern summer time, winter weeks were labelled one day early.
  - "This week" suggestions in Plan your next day use the calendar date itself. In UTC+13 and +14 every Monday took the week before, in UTC-12 every
    Sunday the week after.
  - focus-wallet.js (dormant): ISO weeks, and a stored old name is read as its week, so a redemption counts once.
other users of a week key: `computeInsights`, `getEntriesForWeekKey`, week comparison, honest summary, wallet bridge: all go through `getWeekKey`. The Week
  view, week share, planning streak and Functions do not use week names.
files: storage.js, focus-wallet.js, index.html, www/ copies, week-names.test.js, tests/week-names.spec.js, package.json, ci.yml (counts, pins). Tokens:
  governed group, storage.js and focus-wallet.js -> 20261224-task113. Brain Dump code and its token equal main.
→ status `review`; suggested gate `approved` (stored keys and sync).

## TASK-112 · 2026-12-24 · Saved text on My Day is shown as text (built by Claude)
changed:
  - index.html: the "Yesterday's accountability" banner escapes the waste text, the avoid text and the activity names.
  - Same mistake elsewhere on My Day, all one-line fixes: the day bar's hover text, the project label on a timeline row, the activity suggestions (three
    fields) with their click code, the "Pattern trap" hint, the recent tasks in the log windows, and the window after a crash. In insights.js the feedback
    message and Today's Signal, which quote activity names.
  - Weekly History in Reflect is escaped too, because TASK-113 rewrote that function.
the route (now traced): an AI action's task title is only trimmed and limited to 200 characters (functions/src/envelope.js) and is stored as the plan item's
  `task` (plan-create-action.js; plan_edit is the same). Start (`startPlanItem`, or Start on a My Day row) passes it to `_startTimer` / `switchToTask`, which
  keep every character, and the logged entry's `activity` is that text. If the entry is marked Waste, the banner shows it the next morning. So yes, an AI
  title could reach the banner and run. A partner's text cannot: the rules let a partner write only nudges into the owner's data, never plans or entries.
found outside My Day, not changed (reported): Reflect's daily reflections (`renderDailyReflections`: win, waste, avoid, tomorrow), the reflections history
  window (a saved snippet), the honest summary and "This week's numbers" (names of the top waste and top activity). Also `renderLeftPanel`'s "Now" text,
  but its element is not in the page.
files: index.html, insights.js (+ ?v= 20261224-task113), www/ copies, tests/my-day-saved-text.spec.js. No stored text is changed.
→ status `review`; suggested gate `approved`, as the task says.

## TASK-113 and TASK-112 round 2 · 2026-12-24 · Fixes after the review of eb968d7 (built by Claude)
base: review commit 7643020 merged into the branch (REVIEW.md and TASKS.md only). main is still a5634ee.
changed:
  - TASK-113-1 (storage.js `sendUnsentWeekly`, index.html `storeWeekly`): when the server has confirmed a save of a review or a plan, this device compares the
    server's copy of that week and also sends the other part if the server has none or an older one. A plan saved without signal before the app was closed
    now goes out with that week's review, and a review with its plan. Connecting alone sends nothing. An unknown server copy is never taken as empty.
    An old-name record is only completed, never replaced.
  - TASK-113-2 (index.html `syncWeeklyForm`, `weeklyFormToSave`): a save changes only fields typed in here; every other field takes in the text saved on
    another device. A field typed in on both devices is held until its text is changed again, however often Tab or Save is pressed. A message and "not all
    saved" beside the save time say so, and the other text is in History. Same rule for the plan form. Opening Trends again keeps typed, unsaved words.
  - TASK-112-1 (index.html, storage.js): the hidden Reflect page, drawn at every start, shows its text escaped: daily reflections, honest summary, top waste,
    top activity, project list. Also the reflections history snippet and the preset names in Settings. The helper is `tabEsc`, the same as in TASK-109.
  - The new start-up test found three more places of the same kind, fixed because "0 runs in every tab" needs them: the name of a connected device in Settings
    (it ran at start), and the entry names in the two lists of the Week tab.
  - Nit fixed: a plan without a save time is taken from the server when this device has a record without a plan.
corrects: the round 1 text above said "a save is held once ... and the next save goes through", and DECISIONS #78 limit 2 described only a review followed by
  a plan. The usual order is the reverse. Both are rewritten in DECISIONS #78.
left open (nits): an empty review with a stats line under an old name is not shown when the right name holds only a plan; the "another device" message after a
  form was left open over Sunday midnight; the saved line touches the title at 320 px with 200% text; `#yesterday-promise` is hidden by style.css. Old bugs
  that are also on main stay as the review lists them.
files: storage.js, index.html, www/ copies, week-names.test.js, tests/week-names.spec.js, tests/my-day-saved-text.spec.js, tests/start-saved-text.spec.js (new),
  ci.yml (counts, pins). Tokens unchanged: 20261224-task113 was never shipped.
→ both tasks `review`; suggested gate `approved`.

## TASK-109 with TASK-113 and TASK-112 · 2026-12-24 · The two finished branches together (merged by Claude)
base: 945c95e (TASK-109, approved) merged with afe21ca (TASK-113 and TASK-112, in recheck); both on main a5634ee.
rule used: TASK-109's look, wording and numbers; TASK-113's week names and saving. Records keep both sides.
code conflicts in index.html:
  - Week lists, project list, "This week's numbers", daily reflections, honest summary: TASK-109's markup, which already escapes these texts. One `tabEsc`.
  - `formatWeekLabel`: TASK-109's date style ("Dec 28, 2026 – Jan 3, 2027") on TASK-113's `weekKeyMonday`, so an old name gets the right dates too.
  - Weekly forms: TASK-113's `fillWeeklyForm` replaces the plain fill; it also writes TASK-109's dates above each form.
  - Saved reviews and plans: TASK-109's folding weeks, filled from TASK-113's `weeklyVersions`. The other version has its own heading, "Review · another version, saved ...".
contradictions, and the choice that hides no text:
  - TASK-113's messages point to "History", a heading TASK-109 renamed. They now say "below, in Saved reviews and plans".
  - TASK-109 draws the saved weeks shut, TASK-113 promises the other text is visible there. A week with two versions, or with a text that holds back a save,
    is drawn open. Every other week stays shut, and a week the owner opened or closed stays that way.
also: tabs.css gives the note in such a heading a note's weight. One release token, 20261224-tabs-weeks; task109 and task113 are retired (published with other bytes).
files: index.html, tabs.css, www/ copies, personal-day-boundary-web-runtime.test.js, tests/week-names.spec.js, ci.yml, records. Task statuses unchanged.

## TASK-113 round 3 · 2026-12-24 · Fix after the recheck of afe21ca (built by Claude)
base: recheck commit a121d7d merged into the branch (REVIEW.md and TASKS.md only). main is still a5634ee.
changed:
  - index.html `syncWeeklyForm`, `weeklyFormToSave`, `storeWeekly`, new `heldWeeklyFields`: a field typed on two devices goes through three steps, 'held' (nobody was told),
    'told' (the message for the saved text was shown) and 'typed' (changed after that message). Only 'typed' may replace the other text. Before, opening
    Trends held the field without a message and the next key press released it.
  - Giving way: a held field that is put back to what it was, or emptied after the message, takes in the other device's text. Before, the old or empty value
    was saved over it.
  - The reviewer's trial patch was not used as it is: a field held by opening Trends and put back to what it was before any message was still saved over the
    other text. The three steps replace its extra flags.
  - TASK-112: the numbers on a History card (deep hours, deep percent, and the wasted minutes in the same line) are escaped.
records: DECISIONS #78 limits 6 (app closed between the two sends) and 7 (a save without signal writes the whole review or plan). Those behaviours are unchanged.
left open: the nits listed in round 2; from the recheck: an equal save time with different text, and "Not saved" also when other typed fields were saved.
files: index.html, www/index.html, tests/week-names.spec.js, tests/start-saved-text.spec.js, ci.yml (count, pins).
→ TASK-113 `review`; TASK-112 stays `approved`, with the escaped numbers to be looked at in the same recheck.

## TASK-122 · 2026-12-25 · Three tests that failed now and then are reliable (built by Claude)
base: b9aba54 (live main). Test files and records only; no app code, no new or removed test, so no count or pin changes.
changed:
  - tests/focus-my-day-controls.spec.js: every test starts at a fixed noon. Before, a run started after about 23:00 UTC passed midnight when the test moved the clock to its
    end; My Day then shows the new day, without the task whose button the test looks for. The clock still runs at its normal speed.
  - tests/learning-my-day-focus.spec.js: the same fixed noon. The same mistake was in three more cases there: "an Exit during the first part offers Resume" (PC and phone) and
    "a refused start gives the owner's Work length back" (clock behind the last entry). The time test that already pinned noon itself uses this one now.
  - tests/brain-dump-organised.spec.js: the second day picker is opened by pressing "Pick a day", as a person does. The test opened it from a script, so the last press
    the double-tap guard knew was the first "Add to plan", at the very same spot. A redraw less than 350 ms before the second press made the guard swallow it.
  - tests/learning-my-day-focus.spec.js, keyboard position: the test waited until the page had answered the height of the status notice and then measured in a second step. A
    background save that started between the two made the notice taller before the page's next frame, so the test saw an overlap that was never on the screen. Both are now
    read in one moment; the last check of the test too. The checks themselves are the same.
  - tests/learning-my-day-focus.spec.js, the four "status notice taller" cases: they wait until the app's own "Saving…" is gone and keep it away, as focus-my-day-controls
    already does. The app's line going away just as the line of the test came hid the growth they measure (seen once in a run here).
app fault found, not fixed: see TEST_REPORT.md "TASK-122".
→ status `review`; suggested gate `done` (only tests change).

## TASK-109 with TASK-113 round 3 · 2026-12-24 · The fix for held weekly fields joins the five tabs (merged by Claude)
base: a359d1d merged with bb1432e (TASK-113 round 3, in its final recheck). main is still a5634ee.
code conflicts in index.html (three):
  - `showWeeklySaved`, `weeklyFormToSave`: round 3's code ('held', 'told', 'typed'), with this branch's words "below, in Saved reviews and plans".
  - `renderReflectHistory`: TASK-109's folding weeks. Its line with deep hours, deep percent and wasted minutes was already escaped as one text; it is not escaped twice.
adapted without a conflict: the rule that draws a week open read the old `held` list. It now reads `clash`, so the week with the other device's text stays open
  until the clash is settled, also while the user types the replacement. It hides no text.
token: 20261224-tabs-weeks stays, because it was never shipped. files: index.html, www/index.html, tests/week-names.spec.js, ci.yml (count, pins), records. Task statuses are those of bb1432e.

## TASK-107 · 2026-12-24 · Planning streak and "planned and done" for both people (built by Claude)
base: b37491c on main 9b61183.
  - planning-numbers.js (new, pure): streak and done counts for 7 and 30 days, from existing plan records. Shared words for every screen.
  - plan-authority.js: planningNumbers() collects the days (legacy, personal day, calendar) and keeps the result for a minute at most.
    planningDeadlineStreak() keeps its shape and now reads the same numbers. deadlineDateKeyForTarget() uses the same date rule.
  - My Day: new card "Planned and done", you and your partner side by side, with "How this is counted" (household-my-day.js/.css, household-my-day-model.js).
  - One streak text in the My Day header, the plan strip, the partner card and Settings (index.html planningStreakForDisplay()).
  - Settings (plan-by-deadline-ui.js): suggests 12:00 and says that noon applies until a time is saved; plain words for today's state. The sharing
    checkbox now says that the planning numbers are shared too.
  - partner-view-model.js: new optional field `partnerView.planning`, numbers and dates only, only beside a shared daily list, checked on send and on read.
  - storage.js: signing out also clears the partner's last view. task-completion-sync.js: read-only settled() and settledVersion().
  - ?v= 20261224-task107 on the governed group, plan-by-deadline-ui.js and household-my-day.css. ci.yml: WIDER_COUNT 1340 -> 1347, web and bundle pins.
existing tests changed (all follow the owner's rules or the new card in the task):
  - plan-authority-calendar.test.js: one expected streak 0 -> 1, because a date before the first saved deadline is now judged by noon.
  - tests/calendar-day-extended-my-day.spec.js: the text shown without a deadline.
  - tests/calendar-native-plan-identity.spec.js: "Today: maintained" is now "Today: planned in time".
  - tests/partner-plan-after-midnight.spec.js and tests/partner-plan-empty-day.spec.js: the "nothing else on the page changes" comparison leaves out
    the partner's new numbers column, which must change when an update arrives. A new check there: that column holds none of the partner's task titles.
  - tests/household-env.mjs: a switchTo() helper for the account cases. task-completion-sync.test.js (one new test) and personal-day-boundary-web-runtime.test.js (release token and file list).
unchanged: stored plans, entries, totals, timer state, rules, Functions, Worker. planningStreak() and PlanAuthority.streak().
decision: DECISIONS #76. Nothing merged or deployed.
→ status `review`; gate `approved` (held for the owner).

## TASK-107 round 2 · 2026-12-24 · Fixes after the independent review (built by Claude)
base: a18ae2d. Review items (REVIEW.md, TASK-107):
  - Must-fix 1, first saved deadline: planCutoffMs() keeps noon for a date whose noon came before the first deadline was saved, and so for the finish time of the day
    before it. Settings says "Today still counts until 12:00. 20:00 applies from the next day." Stored deadlines are not changed.
  - Must-fix 2, loading: storage.js sends the numbers only when settings, plans, deadlines and the server check have answered for the signed-in account since the last
    connect. Until then the rest of the day is sent with update() and the last good numbers stay, with their own new time `planning.updatedAt`. The own card and Settings
    say that plans are loading. New historyLoaded() in calendar-plan-sync.js, operational-plan-sync.js and plan-by-deadline-sync.js.
  - Must-fix 3, unprovable days: a confirmation after the cutoff no longer counts as knowledge. Unknown days are left out of streak and percentages, and the card names the day.
  - Should-fix 4: moved away and back on the same day uses the first planning time only when the records prove that the task started on that day.
  - Should-fix 5: late completions: the numbers wait for the server check. A failed check repeats itself (30 s, then slower, up to 10 min).
  - Should-fix 6: long names wrap inside the card (household-my-day.css).
  - Nits: the help text says that a moved task's first day keeps its place in the streak; today is shown as unknown as soon as its cutoff has passed without proof.
    A task carried and then not carried counts on its own day again (solved by the owner's rule for removed tasks). Left: hidden old streak text after sign-out (not visible, same on main).
  - Owner decision during this round ("deleted tasks don't count"): a task removed before its day's cutoff is not planned, and a day with only such tasks has no plan.
    removedBeforeCutoff() in planning-numbers.js decides it. A carried copy that is taken back in time gives the task back to its first day. Help text changed.
behaviour change outside the numbers: on a new device nothing is shared until the settings have arrived. Before, the first write said "daily list not shared" for a moment.
existing tests changed:
  - partner-view-freshness.test.js: the only writer of /shared is still the same function; it now has two calls (set, update), and the test names both.
  - tests/partner-plan-empty-day.spec.js: its write counter counts update() as well as set().
  - tests/calendar-day-extended-my-day.spec.js: the test device is marked as one that has held the account's plans; its database stub never connects.
  - plan-authority-deadline-streak.test.js: an untimed task confirmed after the deadline is now unknown (must-fix 3); the same case with a timed task stays "missed".
  - task-completion-sync.test.js: the new retry test waits for the end of a check. It was too fast for the hosted machine (run 51587433226, the only failure).
  - planning-numbers.test.js and tests/planning-numbers.spec.js: new cases; the browser cases now answer the completion check.
  - tests/planning-numbers.spec.js, "no extra writes": after logged time the same numbers are sent with a newer time, so the time is compared separately.
unchanged: stored plans, entries, totals, timer state, rules, Functions, Worker, release token. ci.yml: WIDER_COUNT 1347 -> 1355, web and bundle pins.
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-107 round 3 · 2026-12-24 · Full storage (built by Claude)
base: 8b342f4 (recheck). Main is still a5634ee.
  - Must-fix, nothing shared when storage is full: a failed save of arrived settings or plans no longer stops what follows. storage.js `keepRemoteCopy()` writes the copy, or
    logs a console warning; the values stay in memory. Used for settings, timezone, plans, fenced plan items and replayed plans.
  - An error while the screen is drawn after settings or plans arrive no longer stops the sharing (try/finally, the error is still reported).
  - No false number as a result: the fix alone would have sent numbers without a plan that could not be saved. Now the calendar, personal-day and deadline bridges say that
    their history is not complete, and the boundary and activation facts report it too (`historyKept()`). The rest of the day is sent; the last good numbers stay.
  - Nit: a failed first read of the plans is repeated by the existing 60-second tick, also for personal-day plans (calendar plans already did this).
  - Recorded, not built: TASK-114 / BQ-114 (an older deadline that has not started yet can win over a newer one; also on main).
unchanged: the existing full-storage messages, stored plans, entries, totals, timer state, rules, Functions, Worker, release token.
open, from the recheck: an old app version overwrites the shared node; the partner's text during a deadline conflict; hidden old streak text after sign-out.
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-109, 112 and 113 with TASK-107 · 2026-12-24 · The planning streak joins the five tabs (merged by Claude)
base: 6fcd830 (five tabs, New Year weeks, saved text as text) merged with ed77f71 (TASK-107, approved code ac57694). Both are based on main a5634ee.
preparation only: the owner has not approved the streak's release. Task statuses stay as on each side.
conflicts in code:
  - index.html, nine places: release tokens only. Every other change of both sides is in place as it was: apart from tokens, index.html and storage.js are
    the tabs version plus exactly TASK-107's change (compared line by line).
  - personal-day-boundary-web-runtime.test.js: one new token, 20261224-tabs-streak. 20261224-tabs-weeks and 20261224-task107 are retired, because both were
    published on candidate branches with other bytes. The token now also covers planning-numbers.js, plan-by-deadline-ui.js and household-my-day.css.
  - package.json: both new unit test files run.
order in storage.js (red zone), checked, nothing moved: `startSync()` sets `_planningSync` first, because bridges that attach after it may answer at once;
  `weeklyOnServer = null` stands before every listener that uses it. The settings listener notes "arrived" before it draws, so a drawing error or full storage never
  stops the sharing; the weekly listener keeps the server's copy before it merges. Neither waits for the other. The unsent part of a week still goes out only after a save.
contradictions between the sides: none found. When storage is full, arrived settings, plans and weekly texts all count from memory, and each side kept its own rule.
beyond the text merge, both asked for by this integration:
  - household-my-day.css: the text sizes of TASK-107's card are in rem (DESIGN.md), the same size as before by default. Before, a larger text size did not change them.
  - tests/start-saved-text.spec.js: a linked partner is added. The partner's name, tasks and activity hold the markup, then also every number and date field.
files: .github/workflows/ci.yml (count 1489, pins), household-my-day.css, index.html, www/ copies, package.json, the two tests above, records.

## TASK-109 with TASK-112 and TASK-113, review fixes · 2026-12-24 · Month range at large text; a message opens the week it names (built by Claude)
base: 6fcd830 with main b9aba54 (REVIEW.md and TASKS.md only) and the review fc208d2 (REVIEW.md only) merged in.
changed:
  - tabs.css, from 700 px: Week/Month and the range stand side by side while both fit, and the range takes its own row when the text is large. Before, "Later month"
    went off the screen up to 820 px, and stuck out of its box up to 1280 px. At the normal text size nothing moves.
  - index.html, new `openSavedWeek` (called by `showWeeklySaved` and `weeklyFormToSave`): a saved week the user closed earlier opens when "Not saved ..." is shown, or when
    the note beside the save time first says that something is not saved or that another version is below. Closed again after that, it stays closed until the next message.
    The row is made anew, so a press on it that also leaves the held field does not shut it at once.
  - storage.js: a comment said "History"; it now says "Saved reviews and plans".
left open, from the review: a press on another, lower saved week is lost while a held week opens above it (a second press works); the message does not grow with the text size
  (old, also on main); the nits and should-fix of the TASK-109 and TASK-113 reviews that were open before.
files: tabs.css, index.html, storage.js, www/ copies, tests/tabs-look.spec.js, tests/week-names.spec.js, ci.yml (count, pins), CODEMAP.md, DECISIONS.md. Token unchanged (never shipped).

## TASK-107 with the five tabs, second merge · 2026-12-24 · The Month range and saved week fixes, and main b9aba54 (merged by Claude)
base: e5b8378, approved in 3578f8f (REVIEW.md only), merged with 2850683 (the tabs version with its review fixes and main b9aba54).
conflicts: none in app code. ci.yml (comments of both sides, one count, new pins), CHANGELOG, REVIEW and TEST_REPORT keep both sides.
code: the change of 2850683 to index.html, storage.js, tabs.css and their www/ copies came in line for line; nothing else changed.
token: 20261224-tabs-streak stays for the whole group (never shipped). The tabs version ships first with 20261224-tabs-weeks, which is on the retired list.
statuses: as on each side; TASK-112 and TASK-113 are `done`, from main.
count: 905 mandatory, 1,497 wider (1,489 + 8). Nothing merged to main or deployed.

## TASK-115 · 2026-12-25 · The app opens faster and stops freezing: three small fixes (built by Claude)
base: main 5288b29 plus task records (4e8662b). One commit per part, each can be reverted alone.
  - B (1366c47), index.html `renderSettings()`: counts the entries per day in one pass, not all entries again for every day of the "clear a day" list.
  - C (0177fe5), calendar-plan-sync.js `mergeDownload()` in `hydrateAll()`: merges every day of one download, each on its own as before, then redraws the app once in the same
    turn. Internal subscribers still hear every day. A cutover heard in between is redrawn on its own at once.
  - A (6daad83), accounting-command.js `waitingSnapshot()`, index.html `ordinaryProvisionalState()`, `runningPlanItemId()`, `timerRunsForPlanItem()`, household-my-day.js `ownTasks()`:
    My Day asks once per refresh which task runs. "Nothing waits" is answered without parsing only when this page holds no failed command, no command waits in its own slot, and the
    stored text is exactly one that was already read, validated and had an empty queue. In every other case the record is parsed as before. Reasons: DECISIONS.md #80.
release token: 20261224-tabs-streak -> 20261225-task115. accounting-command.js gets it too (it still had 20261209-task066r): with the old file from a browser cache the page would
  call a function that is not there, and logging would pause.
tools: scripts/speed-profile.mjs and speed-use.mjs can wait for a calm computer (`--calm`, `--calm-wait`) and measure single tabs (`--tabs`).
unchanged: stored formats, sync writes, restore order, heartbeat, '__FORCE__', startup marks, rules, Functions, Worker. ci.yml: WIDER_COUNT 1497 -> 1502, web and bundle pins.
known limits: while a command waits (offline, or held for a decision) every refresh still parses the record once. The plans and the Brain Dump items are two downloads, so a new device can
  redraw twice.
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-116 · 2026-12-25 · My Day in the morning: add a task and tick yesterday's tasks without searching (built by Claude)
base: fae0a7f (live 50cf576 plus task records). Place, look and wording only.
  - My priorities has "+ Add a task for today": the existing task form, opened in the card, with day, time and details folded. "Added to today · <name>" after Add; focus goes back to the
    button. A refused add keeps what was typed and says why, and says so when the chosen date went back to the first one. The old "+ Add" in the tools stays.
  - New card "Not ticked on <weekday>": every open task of the day before, from the same `rawStaleUnfinished()` / `staleUnfinished()` as Unfinished, with its tick, menu, Undo and completion
    call. A ticked row keeps its place and height with Undo. "N older unfinished tasks" opens the full list. "Add to today" for priorities moved from its own block into this card.
  - Log past time, Review day, Timeline & tracking and Brain Dump stand under that card. The tools fold keeps everything it had.
  - A past day opens with its timeline. Its greyed-out "Mark done" is replaced by the Unfinished tick, its Undo, or a sentence that says why there is nothing to tick.
  - While the account or the plans load, the cards are held back (3 s at most), so none jumps when the data arrives.
  - "1 task left", "1 task". The "Completion saved" message is no longer inside the closed tools.
  - An older fault went with it: any background redraw rebuilt the open task form and lost the typed text. The form and lists are now written only when their HTML changed.
release token: 20261225-task115 -> 20261225-task116; planning-continuity.css gets it too (it still had 20261120-storage-recovery-v2).
files: planning-continuity-ui.js, planning-continuity.css, household-my-day.js, household-my-day.css, daily-command-center.js, index.html (tokens only), www/ copies, tests, ci.yml (count, pins),
  CODEMAP.md, SMOKETEST.md.
unchanged: stored formats, completion and plan rules, numbers, sync, rules, Functions, display helpers, '__FORCE__', timer restore order.
known limits: if all of yesterday's tasks were ticked earlier, the card can show for a moment after a reload, until the server has answered. A name of three lines or more can move the
  rows below it by a few pixels when it is ticked.
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-116, review fixes · 2026-12-25 · My Day in the morning (built by Claude)
base: 18c5fa9. Answers the review in REVIEW.md (f742445). Place, look and wording only.
  - Must-fix: the completion message ("Completion saved", "Still checking completion") now stands in `#status-dock`, under the other lasting notices. While it shows, the short message goes to the top of the
    screen, as in Focus. So no message covers another. It is still shown on My Day only, and follows the reader's text size.
  - The cards are held back once for each start of the app, 3 s at most, by a timer in household-my-day.js (it was a CSS animation that started again on every return to My Day).
  - An add form left open until the next day follows today: "A new day has started. This task will be added to today, <date>." If the screen could not say it before Add was pressed, that press only says
    it and the next one adds. A date the owner chose stays; once it is past, the form says so and goes to today. The typed text is kept. The older "+ Add" form does the same.
  - A tick without internet no longer moves the rows below. In the card the line under the name becomes "Check again" and is the button; a finished row says "Done <date>". The menu and Undo are equally wide, so
    a name wraps the same before and after a tick, also at 200 % text and for names of three lines or more (this ends the second known limit of the first entry).
  - Nits: Escape closes the add form while nothing is typed; with typed text it stays open, so one key never throws text away. On a PC the four tools stand on one row.
not taken: at 200 % text on 320 x 640 the Add button is under the bottom bar until you scroll.
for the later merge with TASK-120 (task-120-full-storage, dc6e98b), keep all of these:
  1. `#pc-completion-notice` inside `#status-dock`, after the three existing lines (planning-continuity-ui.js `noticeHost()`).
  2. Both rules that send `.toast` to the top: `body:has(#time-ack-status.is-room…)` in style.css and `body:has(#view-today.active):has(#status-dock .pc-completion-toast)` in planning-continuity.css.
  3. TASK-120's dock rules (60vh, touches for scrolling). This branch also sets 60vh while the completion message shows; the two agree.
  Checked here with TASK-120's CSS and a made-up room message: all three are readable together at 390 and 1280 px. At 320 x 640 with 200 % text they need 32 px more than the dock has, so the dock scrolls there.
  Run "messages: …" in tests/my-day-morning.spec.js again after the merge, with the real room message.
release token: unchanged (20261225-task116 never shipped).
files: planning-continuity-ui.js, planning-continuity.css, household-my-day.js, household-my-day.css, www/ copies, tests/my-day-morning.spec.js, ci.yml (count, pins), REVIEW.md (the reviewer's section, unchanged),
  CODEMAP.md, SMOKETEST.md, TASKS.md.
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-116, plain words for a refused tick · 2026-12-25 (built by Claude)
base: 1d6f153. Answers the should-fix of the approved recheck (REVIEW.md, 7559f22). Words only; what is saved or refused does not change.
  - Offline, a tick says "Not saved. You are offline. Tick it again when you are connected." (was "Not saved · SOURCE_UNAVAILABLE"). The same words on My Day and in the closed tools.
  - The other refusals have plain words too (`refusalText()` in planning-continuity-ui.js). The code is only in `data-reason` on the message, for support.
  - Undo without internet said "Undo refused · task changed", which was not true. Now: "Not undone. You are offline. Press Undo again when you are connected." A real change still says the old words.
  - Just after a time zone change today itself can be over. The add form then no longer promises that the next press adds.
  - SMOKETEST.md 12a: the airplane line is right now, with its own line for a connection that drops while saving. New: docs/RELEASE_20261225d_MORNING.md.
release token: unchanged (never shipped).
files: planning-continuity-ui.js, www/ copy, tests/my-day-morning.spec.js, tests/task-completion.spec.js (one expectation: the new words and the code in data-reason), ci.yml (count, pins), records.
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-118 · 2026-12-25 · Settings says truthfully what the partner can see (built by Claude)
base: d22adf7 (app files as on main 5288b29). Branch task-118-true-sharing. Nothing merged or deployed.
changed:
  - index.html, partner card in Settings: the false sentence is gone. Under the tick stands "What <partner> can see now" with one line per thing that is sent (7 with OFF, 10 with ON), then
    what is not shared. Without a partner, and before an invitation is accepted: "What your partner will see once you are connected".
  - The list shows what the server has. While a change has not arrived: "Your choice is not online yet. Until then, <partner> sees this list."
  - The whole card: text in rem and at least 12 px, 4.5:1, buttons and fields at least 44 px, long names wrap (a long name ran under Remove at 320 px).
  - `setPartnerDailyTaskSharing()`: same steps in the same order. The text is now also redrawn when saving on this device fails; the error is still thrown.
  - household-my-day.js: the partner's My Day no longer says "only their top 3 priorities"; it says what else can be seen, and where.
  - partner-view.css: the look of the card.
found in the code and missing in the task text: the avatar, day template blocks, times with nothing recorded, and whether a priority was started. An account without a name shares the start of
  its email address as its name; the text then says so.
not changed: storage.js, the models, rules, server, default.
files: index.html, household-my-day.js, partner-view.css, www/ copies, tests/partner-sharing-text.spec.js (new), ci.yml (count 1506, pins), CODEMAP.md, DECISIONS.md #81.
token: 20261225-task118 on household-my-day.js and partner-view.css only. The governed group's files did not change, so it keeps 20261224-tabs-streak.

## TASK-118 round 2 · 2026-12-25 · The sharing card never says less than the partner can read (built by Claude)
base: e078a52 plus the review (ee508bf). Branch task-118-true-sharing. Nothing merged or deployed. Answers the review in REVIEW.md, points 1 to 6.
changed, all in the partner card of index.html:
  - 1 "Nothing is shared until then" stands there only after the server said that there is no partner. Before that (Remove pressed offline, a new device): "Checking. If you have a partner, they may
    still see your day, your full task list and planning numbers." The rest of the task list is not called "not shared" then.
  - 2 A remembered "OFF" without a fresh answer, or without a connection, reads as "Checking. ... may also see ...". A remembered "ON" stays.
  - 3 "Saved. This list is up to date." needs the choice saved online to equal the tick. If not: "Your choice is not saved online yet. Your full list may be shared again." (with the tick on: "... may
    stop being shared."). While the card is on the screen it follows the own record, the saved choice and the connection. It stops listening when the card is left, at sign-out and at a change of account.
  - 4 After "Not shared": "A task you log time on, or a Brain Dump note you turn into a task, can show up above."
  - 5 Shorter: one timeline line and one priority line. 4 lines with OFF (were 7), 7 with ON (were 10). Every published field still has a true line. The reviewer's priority line said "if today's are
    started or finished"; the record has that for tomorrow's too, so the line covers both days.
  - 6 The button says "Remove partner".
not changed: what is sent (byte for byte the same), storage.js, the models, rules, server, default. The cause of the failed save (activity names as database keys) is TASK-123. TASK-124 is not built here.
files: index.html, www/index.html, tests/partner-sharing-text.spec.js, ci.yml (count, pins), CODEMAP.md, DECISIONS.md #81, REVIEW.md (the review, merged).

## TASK-123 · 2026-12-25 · Settings are always sent, whatever an activity is called (built by Claude)
base: a5236ab. Decision 82 has the rules, the first start after the update, and the limits.
cause: activity names are keys in two settings maps. Firebase refuses . # $ / [ ] in keys, so one name such as "Email / admin" stopped every settings change of the account, unseen.
  A default preset, "Email / Slack", has such a name, so ordinary use was enough.
code:
  - storage.js: names Firebase refuses travel as one text (settings/_otherNames); all others stay as they were. One merge rule for what arrives and what is sent, inside a transaction.
    Sharing has its own rule: ON holds only if it was certainly chosen after the last OFF. A send that fails shows "Sync failed, saved locally" and is repeated after 30 s, then less often, up to every
    10 minutes, and at every connection. Sync now no longer says that all is well when something was not sent.
  - storage.js, partner: the update does not wait for the settings or for this device's storage. A device with sharing ON sends the list only after it has heard the server.
    Before, every start sent its old choice, so a device that had missed the OFF gave the list back for a moment.
  - storage.js, templates: saving a day template no longer moves the server's settings time without sending the settings. Blocks that only a held-up device had are named once, with "Add back".
  - index.html: budgets, presets, the avatar and the energy of a preset are sent when they are changed. Before, they waited for another settings change. An activity named "__proto__" gets a colour.
changed tests: smoke.spec.js, "sync now uploads local" and "sync now pulls newer remote recurring templates": their stand-in database got a transaction, and each has one check more.
  In the second one the server has templates but no settings, so this device's settings are now sent, with the pulled block in them. entry-validation.test.js loads two more functions. Nothing weakened.
found, not changed: the partner code is also typed text used as a key. "ABC.12" in Connect throws, and nothing is shown. All other keys are made ids, dates, week names or encoded.
  Plan-by deadline: a failed send is silent, and is repeated at the next connection. It is not part of the settings.
files: storage.js, index.html, www/ copies, tests/settings-sync.spec.js and settings-sync.test.js (new), fixtures/settings-sync-before-task123.js.txt (new, the old functions word for word),
  tests/smoke.spec.js, entry-validation.test.js, personal-day-boundary-web-runtime.test.js, package.json, ci.yml (count, pins), CODEMAP.md, DECISIONS.md, TASKS.md.
from the TASK-118 review (N2, N3, p-server.txt): four more cases, no app change needed. After an OFF, another device changes a task and the server's refresh after a plan change
  (functions/src/partner-plan-update.js, the real code) runs. The partner does not get the full list again and the saved choice stays OFF, also after a restart and with every device closed.
main 7cea182 (TASK-122: tests and records) merged in, without conflicts.
token: 20261225-settings-sync; 20261224-tabs-streak is on the retired list. Rules unchanged. Count: 905 mandatory, 1,512 wider (1,497 + 15).

## TASK-123, round 2 · 2026-12-25 · Fixes after the review (built by Claude, another account than round 1)
base: e5baa83 (review: CHANGES REQUIRED). Decision 82, points 3 and 5 to 7 and the known limits are rewritten.
must-fix 1, a press never moves another setting back:
  - index.html: presets, budgets and the avatar are no longer sent at once. As on main, they go with the device's next settings change.
  - Sleep times of the set-up window: sent alone, on top of the server's newest copy (`pushSettings(keys)`, `_pressed`). On main they were sent with the old save time and other devices ignored them.
  - Day templates: a press no longer moves the save time of all settings. In round 1 it did, and a held-up device then sent its whole old copy. Found here, not in the review.
  - The Settings form and the sharing switch still send the whole copy, as on main (limit 2).
must-fix 2, the sharing choice has the server's time (`_partnerShareChoice: {on, at, over}`): `.info/serverTimeOffset`, last value kept per device. ON holds only over the OFFs it knew, or when it is
  more than a minute later. An OFF before the first value is known is later than any ON. A choice made here that does not hold is said, with buttons, until it is answered.
should-fix 3: tests for the wait for the server, the publish after "live", and the other lines the review's mutants showed.
should-fix 4: blocks that only the older schedule had stay in the account's storage (`ta3-settings-notice`) until "Add back" or "Dismiss". Three are named, "and N more". No "undefined".
should-fix 5: after a refusal nothing is sent until the stated time, a new change here or a new connection. A waiting turn of one account no longer holds up the next account.
should-fix 6: Decision 82, limit 1 corrected; the nits that are not fixed are limits 6 to 8 or below.
also found and fixed: a settings change and a day template saved in the same moment, while another device had just changed something. Firebase forgot the settings write: it stayed on this device, nothing was
  sent again and nothing was said. Not on main. Template writes now wait for a settings write under way.
not changed, older than this task: OFF pressed offline in one of two tabs that is then closed is lost when the other tab saves; a silent loss of connection with a publish under way gives the partner the list back
  for some 20 to 45 ms; deleting the last day template before the server was heard brings it back; a direct change of account stops with a page error in `startSync` (`deviceRef`); the partner code "ABC.12" throws.
changed tests: entry-validation.test.js, the stand-in browser got `clearTimeout`. settings-sync.test.js and .spec.js: the budget case expects the behaviour of main again. Nothing weakened.
files: storage.js, index.html, www/ copies, tests/settings-sync.spec.js, settings-sync.test.js, entry-validation.test.js, ci.yml (count, pins), CODEMAP.md, DECISIONS.md, TASKS.md.
token unchanged (never shipped). Rules, functions, extension, entries and timer unchanged. Count: 905 mandatory, 1,525 wider (1,512 + 13).

## Privacy release: TASK-118 and TASK-123 on the live version · 2026-12-25 (merged by Claude, the builder of TASK-123 round 2)
base: main 50cf576 (TASK-115, live). Merged: review/task-118 778fe95 (approved), then task-123-settings-sync 9381510. Owner's page: docs/RELEASE_20261225c_PRIVACY.md.
conflicts: index.html, `setPartnerDailyTaskSharing`: all of both sides (the choice's time, sending also when the device is full, the card drawn last, also after an error). All other places in index.html are tokens.
  package.json: the test list of main with settings-sync.test.js. personal-day-boundary-web-runtime.test.js and ci.yml: new token, counts and pins. Records: both sides.
  tests/partner-sharing-text.spec.js, "this device cannot save the change": three expectations, because the choice now reaches the server from a full device (planned in both reviews).
found in the combination and fixed:
  - The card said "Saved. This list is up to date." after another device's choice had held over the one pressed here, while the message said the opposite. "Saved" is now only for the choice pressed here.
  - storage.js (TASK-123): two OFFs in the same millisecond got the same time; an ON between them then seemed to know the second one, which was dropped. Every OFF has a time of its own now.
decision numbers: TASK-118's decision is #81 (it was #80 on its branch and in its two reviews, which are left as written). #80 is TASK-115, #79 is kept for TASK-120.
token: 20261225-privacy for the governed files, accounting-command.js and partner-view.css. 20261225-task115 (live), 20261225-settings-sync and 20261225-task118 are retired.
count: 905 mandatory, 1,548 wider (1,502 + 15 + 31). Rules, functions, extension, entries and timer unchanged. Nothing merged to main or deployed.

## Privacy release, fixes after the review of 1a4d2bf · 2026-12-25 (built by Claude, who merged)
base: 1a4d2bf with the review 05c6239 (CHANGES REQUIRED). Its section in REVIEW.md is unchanged. Decision 82: points 2, 3 and 7, known limits 6 and 9 to 13.
must-fix 1, a message about sharing that is not true any more:
  - storage.js: `dropSharingNotice()` takes it from the storage and the screen when the choice changes (a copy that arrives, a press here) and when the partner is removed. Another message on the screen is left alone. Without a partner it is not shown.
  - A message on the screen also goes when another account signs in. Found here: its buttons did nothing then, and it named the blocks of the other person.
must-fix 2, the only day template, deleted while a settings write waits, came back:
  - index.html `removeTemplate()` notes the time of the emptied list (`_templatesEmptied`). With that time the empty list holds in `mergeSettings()` and `applyRemoteTemplates()`. No other empty list wins, so a new device can not empty the schedule.
S1, docs/RELEASE_20261225c_PRIVACY.md: what the old Android app does with OFF, its old text, "use the website"; two sentences are now said of the website only.
S2, equal save times: every save has an id (`_savedId`), see Decision 82, point 2. The same for sleep times that are sent alone. The rule for sharing is not touched.
S3, full device: a message, and the partner card for as long as it is so: "This device is full ...". The error is still thrown, as before.
S4: tests for the four lines. Nits: "Another device turned sharing on." without "after"; a comment for the lines on two OFFs. The other nits are known limits 6, 9, 12 and 13.
changed tests: the text of the message in one case; the harness of settings-sync.test.js has `dropSharingNotice` in place of `keepSettingsNotice`. Nothing weakened.
files: storage.js, index.html, www/ copies, tests/settings-sync.spec.js, settings-sync.test.js, ci.yml (count, pins), CODEMAP.md, DECISIONS.md, the release page.
token unchanged (never shipped). Rules, functions, extension, entries and timer unchanged. Count: 905 mandatory, 1,561 wider (1,548 + 13).

## Privacy release, fixes after the recheck of 2678410 · 2026-12-25 (built by Claude, the builder)
base: 2678410 with the recheck d97c304 (CHANGES REQUIRED). Its section in REVIEW.md is unchanged. Decision 82: points 3 and 7, known limits 13 and 14 are new.
point 1, a full device that is online: no message that sharing "may stay on/off" when the server has the choice. The message is shown only while the choice is really not there, and it leaves the screen, with the
  sentence in the card, when the choice arrives (`sharingChoiceSaved()`, called for the server's copy). It is not shown to another account.
point 2, the only day template came back after a change of account: the list and its time are read one after the other, and an old list could come with the time of the new, empty one. With equal times a list emptied on this device holds;
  any other empty list still takes the blocks of the second copy (tests/smoke.spec.js, "sync now pulls newer remote recurring templates").
point 3, a new block of a device whose clock is behind was deleted:
  - `templatesChanged()` (storage.js) is called in all five places that change the list. The change gets a time later than the version it replaces, so the clocks do not decide between a list and a change made to it.
  - The mark of an emptied list ends when the server has it. Until then it wins only against versions this device had or heard, not against a list it has never seen.
  Also better than live, from the same rule: a block deleted or edited on a device whose clock is behind the last change holds. Live undid it.
point 4: the release page. Also two other sentences that promised too much: sharing OFF stays OFF "once the server has it, if all your devices use this version", and what a full device says.
changed tests: tests/settings-sync.spec.js, full device: the online case demanded the wrong message; it now demands none, in both directions, and the message when the write is refused. The offline cases demand more.
  settings-sync.test.js, the emptied list: the harness says which versions are known; two checks more. entry-validation.test.js: three names for its stand-in browser. Nothing weakened.
files: storage.js, index.html, www/ copies, the three test files, ci.yml (count, pins), CODEMAP.md, DECISIONS.md, the release page.
token unchanged (never shipped). Rules, functions, extension, entries and timer unchanged. Count: 905 mandatory, 1,568 wider (1,561 + 7).

## Privacy release merged with live 6ae42cb (TASK-116, the morning in My Day) · 2026-12-25 (Claude)
A normal merge of origin/main after the fixes above (last own commit afffd44). Conflicts: version tokens in index.html, the token test, count and pins in ci.yml, and this log, REVIEW.md and TEST_REPORT.md, where both sides are kept, those of main first.
token: one new token for everything, `20261225-morning-privacy`. `20261225-task116` was shipped and `20261225-privacy` was published on the candidate branch, so both are retired. partner-view.css keeps the common token (TASK-118).
count: 905 mandatory, 1,621 wider (1,502 + 53 of TASK-116 + 66 of this release). Pins recomputed, www/ written from the merged files. No code of either side was changed.

## Privacy release, fix after the third recheck of 4f0118e · 2026-12-25 (built by Claude, the builder)
base: 4f0118e with the recheck aaccceef (CHANGES REQUIRED). Its section in REVIEW.md is unchanged. Decision 82: point 3 and known limit 13 (the two nits).
the fault: with three devices open, one could keep an old list of day templates with the time of the newer one, and its next change deleted the newer block everywhere.
cause, traced: the second copy of the list arrives, and its time is read after that. The device hears the old list and at once sends its own newer one again. Both reads of the time then answer with the newer time, and the answer for the old list can be the last one.
fix, storage.js: the listener notes the newest list that arrived (`_templatesHeard`). When the time comes and another list has arrived meanwhile, the pair is dropped; the later list brings its own. `forceSyncNow()` ("Sync now") read the two apart in the same way and
  could delete another device's new block; it has the same check. The settings copy holds list and time in one place and needs none. No other value of the app is read apart from its time.
  Not `>=` in `applyRemoteTemplates()`: it covers the symptom, but with really equal times every device would keep its own list. `>` lets the list the server got last hold on all.
tests: 4 more cases in tests/settings-sync.spec.js. Nothing weakened.
files: storage.js, www/storage.js, tests/settings-sync.spec.js, ci.yml (count, pins), DECISIONS.md, CODEMAP.md. Token unchanged (never shipped). Rules, functions, extension, entries and timer unchanged. Count: 905 mandatory, 1,625 wider (1,621 + 4).


## TASK-120 · 2026-12-25 · A full device never loses a press, and a new device loads a large history (built by Claude)
branch: task-120-full-storage, on 4e8662b (live main 5288b29 plus task records). Three commits: 0d69834 (part 1), 18e27bb (part 2), 9403b3a (part 3). Parts 2 and 3 can each be
  reverted alone; part 1 after both, together with the fix below.
found by the first CI run (51708544737): the count of used characters read every key, so one key of any feature that cannot be read stopped every accounting write. Such a key now
  counts by its name only. Its unit test failed before the fix, and learning-finish.spec.js:397, which had failed for this reason, passes.
changed:
  - accounting-command.js, storage.js, index.html (part 1): the accounting record leaves the last 200,000 characters of storage to presses. A device already past that
    line keeps half of what it has left. The spare entry cache is removed before anything waits. Check-in pings, live PC time, scheduled blocks and phone usage stand back
    while the record has no room, because waiting they would make the app refuse a Stop.
  - accounting-command.js, index.html (part 2): a device with no older local time stores its first download once. A device that an earlier version filled or left stuck gives
    the second copy back after the complete original was read back from the on-device archive. The switches ref-first-hydrate and strip-first-hydrate stay off (DECISIONS #79 says why).
  - index.html, style.css (part 3): one lasting message on a full device, with the number of waiting changes, "Check now" and "Show"; one early notice with "OK".
    "N changes are held in this page only. Keep this page open." replaces the older wording. "Keep server version" is not offered for a change that only waits for room.
outside the task's file list: storage.js. At the new line the browser itself no longer refuses a write, and that refusal was what removed the spare entry cache.
adapted tests: entry-validation.test.js and notification-reliability.test.js load two new helpers. accounting-storage-durability.spec.js has the new wording. zz-ref-deref.spec.js: the
  copy it compared with is gone from new devices, so both forms are held to 5,000 characters. accounting-superseded-start.spec.js waits for the second read after a load
  (it failed 1 in 5 on the base too). No other assertion changed.
unchanged: entry, rules and sync format, Functions, Worker, rules. Tokens: 20261225-full-storage (governed group), 20261225-task120 (accounting-command.js, style.css).
files: accounting-command.js, index.html, storage.js, style.css, www/ copies, package.json, ci.yml (count 1522, pins), tests, records.

## TASK-120 round 2 · 2026-12-25 · What the independent review asked for (built by Claude)
branch: task-120-full-storage, on 6bfabec with the review (c5d6ed8) and main 7cea182 (tests and records) merged in. TASK-115 is not merged in; it goes first and the combination follows.
  120-1  accounting-command.js, index.html: a new device whose first download does not fit now says that storage is full, how many changes wait and not to clear browser data, also after a
    reload and in a browser without IndexedDB. Its record is small, so the last try to send decides (`lastDrainFull`). The app's own background
    work stands back there too.
  120-2  index.html, accounting-command.js, focus-mode.js, style.css: on a full device a new action that would block every later press is refused before it is kept, in words, and nothing looks
    as if it had started. First the app frees what it can (`makeRoom`). What ends or records time already spent is never refused. DECISIONS #79 has every action.
  120-3  accounting-command.js: the record is read once per look for a first download, not twice for every finished change or refresh. The one-line fix tried in the review was not enough on a
    device with many refreshes in its history (1,372 ms); this is 237 ms.
  120-4  accounting-command.js: a line that cannot be read, or is below 60,000, counts as not decided.
  120-5  DECISIONS #79 has measured numbers instead of "without limit".
  also  index.html: the on-device archive is waited for at most 5 seconds while the account lock is held (nit 2). "Changing time waits for your retained accounting operation" is replaced on a full
    device by the plain words (nit 5); on other devices it is unchanged. The sprint's interval goes back when the sprint is refused.
found while building: `lastDrainFull` read the record again and an unreadable record then hid the "storage full" answer; the older tests caught it, fixed before the commit's push.
adapted tests: tests/full-storage.spec.js: Focus, break, Away and Undo pressed on a full device were expected to be kept, now to be refused (Tech Lead decision); Focus that already runs is still kept to its end.
  full-storage-message.spec.js: the blocked message is shown after the end of Away instead of after a break; the server is waited for instead of read once.
  accounting-storage-durability.spec.js (found by hosted CI on 90a880a, one failure): a page whose last try ended full now shows the full-storage message, which counts the person's changes and not an
    automatic refresh. Two are held as before and the test now names both; the words say 1 change instead of 2.
unchanged: entry, rules and sync format, Functions, Worker, rules, scripts/ci-known-failures.json. Tokens unchanged (never shipped).
files: accounting-command.js, index.html, focus-mode.js, style.css, www/ copies, ci.yml (count 1539, pins), tests, records.

## TASK-120 combined with TASK-115 · 2026-12-25 (Claude, builder)
branch: task-120-full-storage, main 50cf576 (TASK-115 live; it contains the review 3334728) merged into ddbefc4. For the independent recheck; held for the owner.
conflicts:
  index.html (8 places): only the release token on both sides, checked by comparing both sides with the tokens masked. One new token, 20261225-speed-storage, also on accounting-command.js, focus-mode.js and
    style.css. Retired: 20261225-task115 (shipped), 20261225-full-storage and 20261225-task120 (published on this branch).
  package.json: both sides' test files, each once.  ci.yml: count 1502 + 42 = 1544, pins computed on the merged tree.  Records: both kept, main's first; DECISIONS #79 is TASK-120, #80 TASK-115.
  accounting-command.js merged without conflict. Every line that either side added to a runtime file is in the result.
from the TASK-115 review: accounting-idle-read.test.js has a test for each of the two unprotected conditions (slots before the record; only the validated text is remembered), red when the condition is
  broken. tests/accounting-staged-effects.spec.js "O1 recovery expiry" holds the one-second tickers from the answer on, and runs one second on purpose while the question is open.
both tasks together: accounting-room.test.js asks both tabs after every storage write on a full device whether something waits. DECISIONS #79 says why the two do not hide a change from each other.
unsteady tests (the app is unchanged in all three):
  staged-effects "pending-span Switch and Break": the test put another owner into the page while an automatic refresh was being settled; the refresh then held, correctly. Owner and press are now one moment.
  first-start-upgrade "settles and can save time": nothing of the person waits, at once; an automatic refresh settles by itself within 15 seconds, without a push.
  qualification-closure "renderer termination": the page's process is ended directly. 'Page.crash' goes through the crash reporter of the computer, which on a busy Windows PC did not finish in time.
the rollback tests take the live 50cf576 as the previous version.
unchanged: entry, rules and sync format, Functions, Worker, rules, scripts/ci-known-failures.json.

## TASK-120 round 3 · 2026-12-25 · What the recheck of dc6e98b asked for (built by Claude)
branch: task-120-full-storage, on the review a7e2478. For another independent recheck; held for the owner.
  120-6  index.html, daily-command-center.js, household-my-day.js, learning-ui.js: a Stop that waits (full device or offline) is a Stop on every screen. New `shownTimer()` = what a waiting Start or Stop
    leaves, else the confirmed session. All readers of `running` were looked at, not only the four named: My Day card and rows, Start on another task, chips, the start link, Mark done, the big button, the break
    and log dialogs, the "Timer running" panel, the glow, the desktop bar, the leave-page question, learning items, the backup check-in of a hidden page. A row whose time still waits says "Saved, not sent yet". The gaps of untracked
    time stay with the confirmed session, or the waiting time would be offered to be logged a second time. A Stop that only the open page can hold keeps its
    Stop button, as decided in TASK-115, and the card says "Stop not saved yet · keep this page open" instead of "Tracking now".
  120-7  index.html: "Timer was running" takes one answer and closes at once. Without room or offline, "accidental" keeps nothing; "I closed it" is kept as an ordinary Stop at the time of closing, so the next
    Start and Stop follow it. In a session resumed that way offline the check-in ping is not recorded: often due at once, it would wait and refuse the person's Stop. DECISIONS #79 has the corrected rows.
  120-8  focus-mode.js, index.html: Focus from a running session, Away or a break asks for the room of both commands before the first. If an earlier step was done all the same, the words say which one. The other
    action of two steps, "update the others too" after an edit, now says that the edit itself is saved. All other actions are one command.
  120-9  index.html: "almost full, still saved and sent" only while there is room to send. At the line, while nothing waits, other words. OK puts each away by itself.
  120-10 index.html: phone usage tries to send once before it gives up on a device whose last try ended full.
  nits   seven unit tests, one for each uncovered fault. "Start and Stop still work" only while both fit. Waiting for room is no longer called "offline".
  also   household-my-day.css: on a screen up to 640 px high the running card scrolls away while the full-device message is shown. At 320 x 568 and 200% text the two covered "Tracking tools" (an older test found it).
not changed: the reserve of 200,000 characters. A smaller one is not provably safe; DECISIONS #79 has the numbers.
adapted tests: accounting-idle-read.test.js: with a waiting command its Start or Stop decides which row shows Stop, before it was the confirmed session (that was the fault). notification-reliability.test.js: one
  more name in its bench. No other expectation changed.
for the later merges, keep:
  with TASK-116 (My Day): the completion message moves so that the lasting message in the status dock stays readable; keep that, and keep `shownTimer()` in the card and rows of household-my-day.js and
    daily-command-center.js, "Saved, not sent yet", and the last rule of household-my-day.css. tests/full-storage-message.spec.js and full-storage-screens.spec.js must pass on the merged tree.
  with the privacy release (storage.js): keep `releaseSpareEntryCache` and its two helpers, both name lists in entry-validation.test.js and both sides' test files in package.json. One new release token, new count and pins.
unchanged: entry, rules and sync format, Functions, Worker, rules, scripts/ci-known-failures.json, the release token (never shipped).
files: index.html, focus-mode.js, household-my-day.js, household-my-day.css, daily-command-center.js, learning-ui.js, www/ copies, ci.yml (count 1564, pins), tests, records.

## TASK-120 round 4 · 2026-12-25 · What the recheck of 50b6ae1 asked for (built by Claude)
branch: task-120-full-storage, on the review 3d75118. For another independent recheck; held for the owner.
  120-11 index.html, focus-mode.js, timer-command.js, household-my-day.js, daily-command-center.js (DECISIONS #79, decision 5).
    Begin: Away, a break and Focus ask for the room of their end too (32,000 characters), Focus out of something that runs for three changes (48,000).
    End: whatever state the device is in, an end that waits counts at once. The screens show that it is over, the words say that it is saved and when it is sent, a second press keeps nothing and says "has already ended", and
    the next Start and Stop are kept behind it, also after a reload, full or offline. For Away, a break (also one that runs out by itself), Focus with its own waiting rounds, Switch out of Away or a break, a session of another device
    stopped here, and the same behind a log by hand that waits. The time that later reaches the server is that of the presses.
    An end of Away that another device overtook is held for review. Before, also live, it blocked everything for good.
    An end that only the open page holds stays on, and card and message say so.
    Found on the way: leaving Focus within a second after a reload did nothing while its rounds waited; and a press that only the page held was let through a second time when an automatic refresh waited beside it.
    A waiting Start or Stop alone says nothing about Away, a break or Focus: there the confirmed one still counts (the hosted run on dfb62b1 found it, and that a normal end must still ask `timeAckBlocks`).
    The same run: Focus that ran out by itself while the app was closed offers "Start next session" again, now also while its end waits; and leaving Focus answers "not confirmed" when the reply was lost. A refresh that finds no
    connection beside a waiting end no longer replaces its words with "Accounting retained".
  120-12 index.html: "Everything you logged here is sent" and "Your time is still saved and sent" only when nothing waits, is held by the page or is listed for review. Else the notice says that some time is kept here for review, when that
    time is on no server, or leaves the sentence out.
  120-10 index.html: the app was at fault, not the order of the test. The extra send added in round 3 can also apply an automatic refresh; the phone usage request then named that refresh as what it follows, not the change before it. What it
    follows is now noted before that send. The test checks what it did; a second one sets the refresh by hand.
  nits   1 written down (#79, limit 16). 2 and 3 corrected in #79. 4: a second tab redraws when the first keeps, sends or settles something. 5: with a Stop or an end held only by the page the words name it, not "is still running".
adapted tests, because they described the fault: full-storage-message.spec.js and full-storage.spec.js (after Away has ended, or behind a log by hand, new sessions are possible, before "not until there is room");
  full-storage-screens.spec.js (Focus from a session is refused up to 46,000 and begins at 52,000, before 28,000 and 34,000; Focus from a break near the line now changes nothing; the case where the first step was done and the second does not
  fit is kept, set up by another tab that takes the room in between). accounting-idle-read, accounting-wall-observation and entry-validation: new names in their benches.
going back: the released version, online, sends an end that waits, then stops at the press after it and takes no new time until this version is back; then all of it arrives (tested). See #79, limit 15.
for the later merges, keep what round 3 lists, and:
  with TASK-116 (My Day): `shownTimer()` now also answers for Away, a break and Focus (`away`, `pause`, `focus`, `endHeld`); household-my-day.js and daily-command-center.js must ask it, not `awayActive` or `breakActive`.
    full-storage-ends.spec.js must pass on the merged tree.
  with the privacy release: a new kind of end or log by hand goes into `WAITING_ENDS` or `WAITING_LOGS`.
unchanged: the reserve of 200,000, entry, rules and sync format, Functions, Worker, rules, scripts/ci-known-failures.json, the release token (never shipped).
files: index.html, focus-mode.js, timer-command.js, household-my-day.js, daily-command-center.js, www/ copies, ci.yml (counts 907 and 1619, pins), tests, records.
last commit of this round before the merge below: bc58078.

## TASK-120 combined with TASK-116 · 2026-12-25 (Claude, builder)
branch: task-120-full-storage, live main 6ae42cb (TASK-116, the morning in My Day) merged into bc58078 as 9e1fa4a, a normal merge. For the independent recheck; held for the owner.
conflicts:
  household-my-day.js, the one the review named: both lines stay. The redraw key asks `shownTimer().stopHeld`; the empty list says "Nothing planned for today yet."
  index.html: only the release token on both sides. One new token, 20261225-storage-morning. 20261225-task116 (shipped) is now on the list of earlier ones in personal-day-boundary-web-runtime.test.js.
  ci.yml: both sides' notes; counts 907 and 1672, then 1683 with the new checks; pins computed on the merged tree. CHANGELOG, REVIEW, TEST_REPORT: both kept, main's first.
kept from this task: `shownTimer()` in the card and the rows, "Saved, not sent yet", the last rule of household-my-day.css. Kept from TASK-116: the message about a tick in #status-dock. Both rules that send short messages to the top.
  The new parts of TASK-116 read no timer state of their own, so nothing there needed `shownTimer()`.
new: tests/full-storage-morning.spec.js, 10 cases: the card "Not ticked on <weekday>" beside a waiting Stop, on a full device and offline: tick, Undo, "Add to today", a reload, the next session, and the three messages together at 320 and
  390 px, 100% and 200% text. No app code was changed for it.
found by the checks on the merged tree and fixed here (both faults are of round 4 or older, not of the merge):
  focus-mode.js: `restoreFocusSession` read the waiting presses before its own protection, so a storage that could not be read for a moment threw an error instead of pausing and trying again (since bc58078; hosted run 51825615742,
    accounting-focus-authority-v1 "temporary Focus restore readback failure", unchanged).
  index.html, focus-mode.js: with no room at all even an automatic refresh can only be held by the page. That refresh, which is nobody's press, then refused Start, Stop and every end with "waits for your retained accounting operation", and the
    message counted it as "1 change". Now it stands in nobody's way, and the message says that storage is full. New test in full-storage-ends.spec.js, red on c006a71.
adapted tests: full-storage-ends.spec.js "another device ended the same Away" waits until the page has read the other device's entry; until then the list names the whole time (seen in 6 of 6 looks, it corrects itself, and "Log this time" checks
  the server again before it writes). learning-my-day-focus.spec.js calls the existing `holdEvaluates`: Chromium lost the answer of a waiting call, no page was reloaded (60 looks). No expectation changed.
seen, not changed, the same in 6ae42cb:
  offline at 200% text the list of what waits stands between the two lasting messages. Together they are taller than their space: the message about the tick is reached by its button (keyboard, screen reader) or when the list goes. At 100% and
    on a full device at both sizes all three are readable at once.
  with almost no character of storage left (20 in the test) "Add to today" adds nothing and shows the browser's own English error instead of plain words. The tick says it plainly.
for the privacy release: the notes of round 3 and round 4 stay as they are.
unchanged: entry, rules and sync format, Functions, Worker, rules, scripts/ci-known-failures.json.

## TASK-120 round 5 · 2026-12-25 · What the recheck of f4779a4 asked for (built by Claude)
branch: task-120-full-storage, with the review commits e3e5fd3 and e7ff4d5 brought in. For the independent recheck; held for the owner.
120-13, a phone locked itself for good when another device had ended the same session first: index.html `ordinaryProvisionalState`. The press before a waiting one is now also looked for in the queue and the slots. If it is there and not decided, what
  follows it is "not decided" instead of "unreadable"; sending goes on. It still throws when that press is nowhere. The cause was as the review said. The change is wider than its proposal: an undecided press that is not put aside for review counts too.
  Every path was looked at: Stop, Away (also ended by a new task), a break, a check-in, a log by hand, a session resumed after a crash. All had the fault, all are cured by this one place. Focus never locked. Phones locked by f4779a4 or by live get free.
120-14, the way back: a build of its own on branch way-back-task-120, from e83c715. Its own log is there. Here: limit 15 of DECISIONS #79, the new owner page docs/RELEASE_TASK_120_STORAGE.md, and the test in full-storage-ends.spec.js that goes back to it,
  presses there and goes forward again. The old test of going back to the plain earlier version stays as the proof that one must not.
should-fix, "Keep server version": `accountingKeepServerEligible` says no for an end or a log by hand that was never sent. It was worse than reported: pressed on such a change it blocked the device also with nothing behind it.
found, not changed:
  a Focus session that another device took over *and ended*: "Keep server version" cannot close the question, and this device takes nothing new. Live does the same. It follows from #49 and #50; limit 12. It needs its own task.
  a device on which "Keep server version" was already pressed on a waiting end by an earlier version keeps that change undecided; limit 17.
not touched: doPing, handleRecovery and ordinaryCaptureAllowed (TASK-127 works on them). On the way-back branch ordinaryCaptureAllowed did have to change.
unchanged: the reserve of 200,000, entry, rules and sync format, Functions, Worker, rules, scripts/ci-known-failures.json, the token on this branch (never shipped).
files: index.html, www/index.html, tests/full-storage-overtaken.spec.js (new), full-storage-ends.spec.js, full-storage-support.js, ci.yml (counts 907 and 1722, pins), records.

## TASK-120 combined with the privacy release · 2026-12-25 (Claude, builder)
branch: task-120-full-storage, the privacy release e83c715 (TASK-118 and TASK-123) merged into 648fd77, a normal merge and the last step of round 5. If the order of the releases changes, 648fd77 is the last own commit before it.
conflicts: release tokens in index.html (one new token, 20261225-storage-privacy; partner-view.css keeps the common token as in the privacy release), the token test (both sides' lists, both candidate tokens and 20261225-way-back retired), count and pins in ci.yml,
  package.json (both sides' new test files), the harness of entry-validation.test.js (both lists of names), and this log, REVIEW.md and TEST_REPORT.md: both kept, those of the privacy release first.
no code of either side was changed. storage.js merged by itself: settings sync of the one side, the spare entry copy of the other. No function was changed by both.
counts: 907 mandatory, 1,792 wider (1,722 + 70 of the privacy release). Pins recomputed, www/ identical.

## TASK-120, one token for timer-command.js · 2026-12-26 (Claude, builder)
found by the builder of TASK-127: TASK-120 changes timer-command.js since round 4, but index.html still asked for it with the shipped token 20261222-task086r2, so a browser could keep the old file beside the new page.
index.html: it now has the common token 20261225-storage-privacy, as accounting-command.js. The old token is retired. www/ identical, pins recomputed, counts unchanged (npm test is not counted there).
a small test in personal-day-boundary-web-runtime.test.js now compares every script and style the page loads with each shipped version (6ae42cb and e83c715; add every new one to `SHIPPED`). A file that differs must have a token that version did not use for it.
  With the old token put back it fails and names timer-command.js. index.html and sw.js have no token by nature. No other changed file kept a shipped token. Between this branch and the other one (way-back-task-120) no differing file shares a token either.
this commit (d6ce5a0) stands on top of the merge with e83c715. If the releases change order, it goes with 648fd77, the last commit before that merge.
tests/full-storage-ends.spec.js: the full device of the rollback cases is now surely full (`fillPastLine`): the line of 200,000 was set before the storage was filled. While much is free the page drops it, then decides a lower one (60,000) and sends as usual, so nothing waited. Reproduced by removing it at that moment. It is now set after filling, and the preparation checks that the device is full. tests/full-storage-support.js: the way-back build is now 2acd43a.

## TASK-127 · 2026-12-25 · Without a network, a check-in or the "Timer was running" question never blocks Start and Stop (built by Claude)
branch: task-127-offline-checkin, on f4779a46 (TASK-120 with TASK-116). For the independent review; held for the owner. Reasons and limits: DECISIONS #84.
  index.html: when the database connection of the account is down, the 30-minute check-in only sounds (once when due, once per interval) and is made when the connection is back. Live PC time stands back too; the next Stop logs all of it.
    A check-in or an answer that was kept all the same (the connection went in the middle, a network that never answers, an earlier version) no longer refuses Start and Stop: they are kept behind it, with their own times.
    "Timer was running" closes with either button. Both pressed: the first counts, the second is archived with a notice. After "accidental" the session notes at once again that it is open.
    A press within 4 seconds after this page sent its own check-in over a live connection still waits for the answer, as before. New: when none comes it is taken, with the time of the press, instead of refused.
  timer-command.js: an answer to the question is judged like a check-in or an automatic log when another device was first (before, it blocked). A Stop behind an overtaken check-in, which carries no time, is judged by itself.
  release token 20261225-offline-checkin. It is also on timer-command.js, which still had 20261222-task086r2 although TASK-120 round 4 had changed the file: a browser could have kept the old copy.
new tests: tests/offline-checkin.spec.js (33 cases); 3 in timer-command.test.js, 1 in notification-reliability.test.js, 1 in accounting-wall-observation.test.js; 4 in accounting-long-timer.spec.js.
adapted tests: accounting-long-timer.spec.js, four cases "offline with a ping waiting" described the fault (the answer had to wait). They keep every expectation with a change that still blocks, the start of Focus. notification-reliability.test.js: its device
  was online but its bench said "no connection"; it now says online, and has the page's clock. accounting-wall-observation.test.js: one new name in its bench. personal-day-boundary-web-runtime.test.js: the token. No expectation was loosened.
unchanged: stored format, rules, sync format, Functions, Worker, accounting-command.js, storage.js, scripts/ci-known-failures.json.
files: index.html, timer-command.js, www/ copies, ci.yml (counts 911 and 1716, pins), tests, records.

## TASK-127 round 2 · 2026-12-26 · What the review of bb48cda asked for (built by Claude)
branch: task-127-offline-checkin, with the review (836a511) and TASK-120's head a638005 (its cure of 120-13, the privacy release) merged in. For the recheck; held for the owner.
M1 the lock: cured by that merge, no new code. Only release tokens conflicted in index.html. One new token, 20261225-checkin-privacy, for every file of the common group; both sides' tokens are retired. New tests: check-in and Stop (and the next session) kept on a silent
  network, the session already stopped on another device, the screen drawn in every write, then Start, reload, on line. On bb48cda3 4 of 4 end in `ordinary-source-unreadable`; now they pass.
M2 the press in the wait: index.html, `ordinaryCaptureSettles` looks at once when the page is closed or hidden, and `ordinaryCaptureAllowed` does not wait on a hidden page. The reviewer's patch kept one waiter, so a second press would have taken the place of the first; here each press has its own.
  Start after "Yes", and the answer to the long-timer question, wait in the same place and are covered. Switch, Away, break and Focus never wait there.
review list: the time of an overtaken check-in is offered once, on its Stop, with the name of the task (`accountingReviewItems`).
M3 the way back: a build of its own, branch way-back-task-127. DECISIONS #84 and #79 (limit 15), CODEMAP and the release page name only that one.
new tests in offline-checkin.spec.js: 13 (the page closed and locked in the wait, the late answer, pressed twice, the long session, no sound in Focus, a break and Away, the lock, and going back to the way-back build). full-storage-support.js: `WAY_BACK` is the new build.
  accounting-wall-observation.test.js: its bench has the two event functions of a page. No expectation changed.
unchanged: stored format, rules, sync format, Functions, Worker, scripts/ci-known-failures.json.

## TASK-128 · 2026-12-26 · Time started after another device ended the session or the Focus is never lost (built by Claude)
branch: task-128-overtaken-start, on 27ab5f1e (TASK-127 with TASK-120 and the privacy release). For the independent review; held for the owner. Reasons, rule and limits: DECISIONS #85.
  timer-command.js: a Start behind a press that another device overtook goes on with its own start when the server is idle and nobody has any of its time; else it is kept with its known start and end. An overtaken Focus is judged like every other timer command.
    An Away or break that is on elsewhere counts as taken time.
  accounting-command.js: such a Start is asked for itself instead of being put aside unseen. A Focus on which "Keep server version" could never finish is kept for review, and nothing waits behind it.
  index.html: the list to review shows such a session with its start, its end and what nobody else has; after more than four hours up to when it was last seen running, in words. Not the same minutes twice (Start, Resume or check-in in front of the kept Stop).
    A Start behind this device's own kept end of an Away or a break takes over the end that the other device gave it; before that fix the new session was on the server, but this device could not read its own state and waited for good (found by hosted run 51907222696, not live).
  release token 20261226-overtaken-start for every file of the common group.
three unsteady tests of hosted run 51901547427:
  accounting-stale-command.spec.js:242 (a second "kept:" command): the app, not the test. `logAccountingKept` now also counts the entries just heard from the server (DECISIONS #85, 7). The test stays as strict as it was; a new case forces the order.
  full-storage-overtaken.spec.js:114 (a refresh between the end of the Focus and the Start): the app is right. That case is gone with fault 2; two new cases force such a refresh and expect the same exact result.
  full-storage-overtaken.spec.js:138, line 143 ("No" is not stored): the app is right. A page that is still open when the time jumps notes the session at the new time; then the app was not closed for long, asks nothing, and "No" has nothing to answer. The session goes on, no time is lost.
    When the app was really closed, it asks, and asks again after a second reload until it is answered. Four new cases force both orders (full and offline). The old case now really closes the app first.
  The same case, line 148 (the same unlogged time offered twice, 8 of 64 runs on 27ab5f1e): the app. One line per time now (DECISIONS #85, 6); forced by noting the session just before the Stop.
new tests: tests/overtaken-start.spec.js (47 cases, two devices); 7 in timer-command.test.js, 4 in timer-command-coordinator.test.js; 1 in accounting-stale-command.spec.js; 6 in full-storage-overtaken.spec.js (the refresh, the question).
changed tests, tests/full-storage-overtaken.spec.js: (1) two cases expected that a Focus taken over and ended elsewhere blocks what follows. That was the fault; Focus now stands in the common list, with the stricter expectations of the others.
  (2) The unsteady case "resumed after a crash" looked only at lines that end at minute 15 and could see the same time twice. The app now lists it once; the case checks the whole list, and also runs with the page noting the session just before the Stop. The app is now really closed before the time passes there; an open page could note the new time first, and then the question was not asked.
  full-storage-ends.spec.js, "another device ended the same Away": the next session, already stopped, was offered; by the new rule it now arrives by itself, and only the rest of the Away is offered.
  accounting-stale-command.spec.js, MF3 "an offline Start + Stop": expected the same minutes on two lines. Now one line offers them; pressing a stale copy of the other line still logs nothing.
  In the two-device files the other device presses only when nothing of its own is on its way (a check-in that came due); the app refuses such a press with a message. A request on a silent network gives up after 3 s there instead of 60 s.
  accounting-stale-command.spec.js, helper `heldStop`: the interval is set and the session started in one step. The settings of the account could arrive between the two and put 30 minutes back (the same on 27ab5f1e). What it checks is unchanged.
  today-simplification.spec.js: reads HEAD:index.html through git; that file is now just over 1 MiB, the default limit of that call, so the limit is raised.
  personal-day-boundary-web-runtime.test.js: the token.
unchanged: stored format, rules, sync format, Functions, Worker, storage.js, focus-mode.js, scripts/ci-known-failures.json.

## TASK-128 round 2 · 2026-12-26 · The second half of one press is never lost (built by Claude, after the review at b65f37be)
must-fix 128-1. timer-command.js: the end of a break that another device ended first now also looks at the work that goes on here: it goes on with its true start, or is kept with it; it no longer blocks when the other device left the break for something else.
  A kept "No, it was accidental" is offered until now. accounting-command.js: the end of a break is asked for itself, like a Start.
  index.html: `accountingBegan` knows every press and automatic step that begins something while it ends something else (break end, next Focus round, switch, check-in, Away, break, Focus, "No"); each half is offered once, under its own name and kind.
128-2: the offer names the time the app was not open here (more than 2 minutes), or says that the device cannot tell. New small key `ta3-ran-until:<account>`; the accounting record keeps its form.
128-3: "Log this time" on a line that was just archived says that it is no longer in the list. 128-4: DECISIONS #85, point 6, corrected; points 9 and 10 new.
labels: the end of a break was called "Scheduled block" in the list to review; it is "End of break" now.
found with the reviewer's random histories (seeds 24, 29, 33), also before this round: while a check-in or a "No" was kept for review, a Stop pressed within 4 seconds after the next check-in was refused without a word. `accountingCheckWaits` no longer counts what is kept for review.
new tests: tests/overtaken-second-half.spec.js (86 cases); 3 in timer-command.test.js. tests/overtaken-support.js: the helpers of overtaken-start.spec.js, moved, not changed.
changed tests: overtaken-start.spec.js, "the way back, opened offline, with the next session that goes on": the order is forced both ways (a check-in in front of the Stop, or none); one case more (128-6). There the next session begins with the call behind a planned task's Start, because that build's My Day has no "Start timer" until the phone is online.
  overtaken-start.spec.js, "the PC ended the same break before the phone did" (offline and full): Work 20 to 22, done after the break, is now expected as well. The old expectation had not noticed that it was lost (128-1).
  accounting-stale-command.spec.js, TASK-086 "concurrent End: switch": expected that the PC's late end of the break stays unconfirmed for good. Now nothing waits, and the PC says that the break already ended elsewhere. Entries and timer: the same.
  Six new cases go back and forward with the end of a break and with Focus rounds.
  accounting-stale-command.spec.js, helper `heldStop` with `pingFirst`: the page hears of the other device's Stop only after its own check-in, which is the order the case is about (MF6). What it checks is unchanged.
  timer-command.test.js: a Focus that landed must be `applied`, not only "not superseded" (128-5).

## TASK-128 round 3 · 2026-12-26 · What began by itself never goes on by itself (built by Claude, after the review at 381b01ee)
must-fix R2-1. timer-command.js: `byItself`, asked in `startStands` only. A break that ran out on a device nobody touched no longer starts "Work" again after the person stopped on another device; the time is offered. After a press on "End break" the work goes on, as before.
  The same condition also covers a second automatic start, found here: on a phone the app begins "Work" 5 seconds after it is opened. index.html: `_startTimer` and `captureOrdinaryTimer` pass that on; the command gets an `eventKey` "auto-start:..." (an existing field). Behind an overtaken press it went on by itself since round 1.
  The list says: "Work · ... began by itself on this device, not by a press, and is not running now", and "Log it only if you did work then" when the app was open all the time.
found with the random histories: a check-in that was kept for review was offered without a name and would have been logged as "Work block"; it now has the name of the work (also so in TASK-127).
a waiting check-in ("ping") was a line or an offer of its own beside the change that had its minutes (found by TASK-121's builder; the double offer is as old as #49). index.html: `accountingPingTime`, `accountingGapWithout`, `archivePingsWith`, `accountingReviewItems`, `classifyAccountingCommand`. What only a check-in knows is still offered, once, under the name of the work (DECISIONS #85, point 11).
R2-3: "Timer was running" steps aside while another change must be settled first, and comes back after it. R2-5: the end of a Focus pause that was not needed says that no work time is missing. R2-2, R2-6: owner page.
new tests: 17 more in tests/overtaken-second-half.spec.js (103): every automatic step with nobody there, a later press after it, and R2-3, R2-4, R2-5; 4 in tests/overtaken-start.spec.js (back to the way-back build and forward again with what began by itself); 1 more in timer-command.test.js.
50 tests more for the waiting check-in in tests/overtaken-second-half.spec.js (153): every place in the order, one and several, over every kind of kept session.
2026-12-27, test only: the forced cases left the app's own check-in to chance, and one was red in 7 of 40 (hosted run 52156527232). Now it never comes there, and 16 more cases (169) are about the reconnection: in 8 it comes always, by the app's own clock; in the other 8, where the person had ended the work, they check that none comes.
changed tests: the four cases "over by itself" expected that the work goes on (the review of round 1 asked for that); now they expect that nothing runs and the time is offered. The same in one unit test. tests/accounting-stale-command.spec.js, "MF6 ... with a ping held ahead of the Stop", described the double offer; now only the Stop offers that time, and it is still logged once.

## TASK-121 · 2026-12-25 · The app opens without a network, also long after the last visit (built by Claude)
base: 6ae42cb (live). Reasons: DECISIONS.md #83.
  - `sw.js` 1.2.0: network first; if the page does not come (error, 5xx, or no answer in 4 s) the last complete set of app files opens. One cache per version, complete only with its info record. Off switch:
    `OFFLINE_OPENING`. Off inside the Android app. Safety belt of 30 s for faults in the worker's own code.
  - `index.html`: 3 s after a complete online start the page names the files it used. New section "Opening without a network".
  - The font sheet no longer blocks the page (`media="print"`, switched to `all` when it has arrived).
  - Sign-in screen without a network: "No internet connection. You need one to sign in."
  - Nothing is added to local storage. Notifications and sounds are unchanged.
found, not changed: offline, once a check-in (ping) has come due, a later Stop is refused and not kept until the app is online. Same on 6ae42cb. Needs its own task.
release token: 20261225-task116 -> 20261225-task121. No file with a token changed except the page itself.
files: sw.js, index.html, www/ copies, tests/offline-opening.spec.js, tests/offline-lab.mjs, offline-opening.test.js, package.json (the new test), personal-day-boundary-web-runtime.test.js (token), ci.yml (count, pins), records.
unchanged: stored formats, sync, rules, Functions, restore order, heartbeat, display helpers, '__FORCE__'.
for the later merge with the privacy release and TASK-120: both also change the token lines in index.html, PREVIOUS_RELEASES, WIDER_COUNT and the pins. The code itself stands in a section of its own. No message is added to
  `#status-dock`; the new line is on the sign-in screen, which covers the dock.
CLAUDE.md is not changed. Proposed wording for its line about sw.js: "`sw.js` — the only service worker (pings, sounds, and opening the app without a network; registered in the Service Worker section)".
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-121 · 2026-12-25 · Review fixes (built by Claude)
review: REVIEW.md, TASK-121, head 4bb67dc: two must-fix.
  - M2: `sw.js` compares all own files with the stored set, not only those without a version. A set with one old file is replaced at the next complete online start.
  - Forced stop of the worker (a note in the review): built, tried and taken out again; stays a known limit (DECISIONS #83 says why).
  - M1 is accounting code and is repaired in TASK-127. This release goes live only after it. Tests for it: branch `task-121-timer-tests`.
  - Records corrected: owner page, DECISIONS #83, SMOKETEST.md 12.1, CODEMAP.md, TASKS.md.
release token: unchanged (never shipped). index.html is unchanged.
files: sw.js, www/sw.js, tests/offline-opening.spec.js, ci.yml (count, pins), records.
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-121 · 2026-12-26 · Review round 2, M3 (built by Claude)
  - `sw.js`: a page opened from the stored set keeps the old worker at work until 5 s after its last own file is asked for (at most 60 s, when it is closed early). A new sw.js no longer takes over in the middle, so the page cannot get newer files.
  - DECISIONS #83: three sentences corrected. TASKS.md: the merge with TASK-127 must keep the font link.
release token: unchanged (never shipped). index.html is unchanged.
files: sw.js, www/sw.js, offline-opening.test.js, tests/offline-opening.spec.js, ci.yml (count, pins), records.
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-121 · 2026-12-26 · Release candidate `release-offline-opening` (built by Claude)
merged: 550cad7 (TASK-121) + 27ab5f1 (TASK-127 with TASK-120 and the privacy release e83c715) + 75bb214 (timer tests) + 2acf798 (review, approved).
app code: nothing beyond the merge. It is 27ab5f1 plus exactly TASK-121's lines (font link, the sign-in line with two CSS rules, the section "OPENING WITHOUT A NETWORK", sw.js as in 550cad7).
conflicts: the font link line in index.html (TASK-121's kept, with the common token on style.css) and tokens; ci.yml counts and pins (counted and computed again); package.json (both tests); the token test (both lists); records (both sides, #81 to #84 in order).
release token: 20261226-offline-opening on every governed file; the tokens of both candidate branches are retired.
new: one test (the off switch while presses wait), `build` in tests/offline-lab.mjs, the way back (DECISIONS #83, "Going back"; branch `way-back-offline-opening`), the reviewer's note about the 60 seconds in #83.
corrected: the way back of TASK-120/127 said "revert the release, then merge the way-back branch". That fails when this release is merged straight onto the live 6ae42cb. The new branch needs one merge.
→ held for the owner (gate `approved`: accounting, timer state). Nothing merged to main or deployed.

## TASK-121 · 2026-12-26 · Release candidate on the time release (built by Claude)
merged: 45ae951 (task-128-overtaken-start: TASK-120, 127 and 128) into 06e9be3, as 3029d9c.
app code: the time release plus exactly TASK-121's lines, the same 34 changed lines of index.html as on 27ab5f1, and sw.js unchanged. No app code change beyond the merge.
conflicts: index.html, root and www/ (7 blocks each: 6 only tokens, 1 with the font link, TASK-121's kept); ci.yml (count and pins, counted and computed again); the token test (both sides' tokens retired); CHANGELOG, TEST_REPORT, REVIEW, CODEMAP, DECISIONS #79 limit 15 and docs/RELEASE_TASK_120_STORAGE.md (both sides; the way back in the words of the time release, with a pointer to this one).
release token: 20261226-offline-overtaken. 20261226-offline-opening and 20261226-overtaken-start are retired; the time release 45ae951 is in SHIPPED.
the way back changed: `way-back-offline-opening` is now the time release with this sw.js switched off. Before it was way-back-task-127 with it, which would have taken the time release back too (DECISIONS #83).
→ held for the owner (gate `approved`). Nothing merged to main or deployed.

## TASK-121 · 2026-12-27 · Release candidate on the time release's new head (built by Claude)
merged: 6b629aa (TASK-128 round 3) into a6c9970, as 4275c78. App code: 6b629aa plus exactly TASK-121's lines, as before.
conflicts: ci.yml (count and pins, counted and computed again), CHANGELOG and REVIEW (both sides kept). index.html merged without a conflict; its token was set by hand.
release token: 20261227-offline-overtaken; 20261226-offline-overtaken is retired. 6b629aa takes the place of 45ae951 in SHIPPED.
then merged: e6e898c, the approved final head (only words since 6b629aa; conflicts: ci.yml comment and REVIEW, both sides kept).
`way-back-offline-opening` is renewed: e6e898c with this sw.js switched off.
→ held for the owner (gate `approved`). Nothing merged to main or deployed.

2026-12-27, test only (tests/week-names.spec.js): "an emptied plan field still had its old text on the server" (hosted run 52156711220) was a click that missed. The page was still scrolling smoothly after the field was filled: pressed on Save plan, released beside it, so nothing was saved and no message came. The page of this spec now scrolls at once and each press on Save plan is checked. 7 new cases (69): the forced miss, and six orders in which the old text could have come back.

2026-12-27, TASK-121 release: merged the last test-only commit of the time release (7559387, reviewed in 20a79f7), the week-names test fix (d3723b5) and the review record of this task (e2b9ed9). No app file changed. The way back is made again on top of this head. WIDER_COUNT 2105.

2026-12-28, test only (tests/my-day-morning.spec.js): "add: two taps plus typing" was red twice in hosted runs (52156710483, 52177012495) with "handle … was not bound in the connection", after all its checks had passed. The page was closed while the completion server of the test still read from it. Now every closing waits until the open answers are given. Forced: the old file fails with the same error, the new one passes. The checks, the number of cases and the time limits are the same.

2026-12-28, test only: the same fault at closing was possible in six more specs (full-storage-morning, task-completion, pair-accountability, partner-view, partner-view-mobile-navigation, wife-shared-accountability); forced, each fails with "handle … was not bound in the connection". They now close a page only when every answer of their own server has been given (new tests/closing-answers.js). accounting-stale-command and offline-checkin cannot fail this way: no read is open when they close. The checks, the number of cases and the time limits are the same.

## TASK-124, sharing OFF also stops activities, times and priorities · 2026-12-26 (built by Claude)
base: e83c715 (privacy release, approved, not live yet). Decision 87 (85 on its own branch). Owner's page: docs/RELEASE_TASK_124_SHARING_OFF.md.
sender: with anything but a clear ON, `publishSharedAccountability()` sends no day: no activity, time, category, priority or task id. Left: totals of deep and waste, if tomorrow is planned, dates, name, time zone, time of the update.
reader: `validatePartnerViewProjection()` and the `/shared` listener drop a day without the consent mark, so the old form of an older version is not shown.
screens: "Not shared" on the partner's page and in both My Day cards; the lists, the switch's name and the notes in Settings; the sign-in sentence; the partner card asks the server again every minute and replaces an old record once.
old records go at the first start. ON is byte for byte as before (fixtures/partner-record-on-before-task124.json, written by the old code).
changed tests: those that read the day from a record with OFF now turn sharing ON or expect "not shared": partner-view, wife-shared-accountability, planning-numbers (one browser case, one node check), partner-view-model.test.js (3).
  New wording: settings-sync (4 texts), household-my-day, partner-plan-after-midnight, partner-plan-empty-day (one each), partner-sharing-text. New: 10 cases in partner-sharing-text, 2 node tests, 3 checks. The known-failures list is unchanged.
token: 20261226-task124 for the governed files and shared-accountability-model.js; 20261225-morning-privacy is retired.
count: 905 mandatory, 1,635 wider (1,625 + 10). Rules, functions, extension, entries, plans and timer unchanged. Nothing merged to main or deployed.

## Release sharing OFF: TASK-124 on the offline opening · 2026-12-27 (merged by Claude, the builder of TASK-124)
base: 8043407 (offline opening with the time release and the privacy release). Merged: 273bb11 and its review record 5f1dbc7 (approved); f7185a5 (TASK-126, tests/my-day-morning.spec.js only). Owner's page: docs/RELEASE_TASK_124_SHARING_OFF.md.
app code: 8043407 plus the reviewed lines of TASK-124, nothing else but tokens. Compared line by line, file by file, against e83c715..273bb11.
conflicts: index.html (tokens, and the sign-in page, which keeps the "No internet" line of TASK-121 and the new sentence of TASK-124), the token test, ci.yml and the records: both sides.
token: 20261227-sharing-off for all governed files, also shared-accountability-model.js. 20261227-offline-overtaken and 20261226-task124 are retired. sw.js is unchanged: it stores the files the page names.
new: tests/sharing-off-offline.spec.js (4 cases). TASK-124's decision is #87 now (#85 is TASK-128, #86 the planning release). Rules, functions, extension, entries, plans and timer unchanged.

## Release sharing OFF, after its review (d914296: M1, M2, S1, S2) with TASK-132 · 2026-12-28 (built by Claude)
M1, storage.js: `sharingChoiceHeard()`; ON and "never chosen" send nothing before the server's choice was heard for this account in this sign-in, also when no sync runs yet. The check after a connect reads a place that is never written. DECISIONS #87.
TASK-132, index.html `watchPartnerSees()`: when the connection goes, a question under way no longer counts, so the card does not say "Saved" offline.
M2, S1, S2: the three pages say to remove the partner before going back, and to revert the off switch commit first.
tests: new tests/sharing-off-start.spec.js (8 cases, the order is forced) and 1 case in tests/partner-sharing-text.spec.js.
  partner-view (12 cases) and wife-shared-accountability (4) published without a sync. The app starts it in the same step in which it answers a sign-in, so their pages now run the real `startSync()` on the stand-in database (which got `transaction` and `.info/connected`). Every check stays, one is more exact: with a sync the record also holds the planning numbers of TASK-107, so the word "streak" is allowed there and nowhere else.
token: 20261228-sharing-heard; 20261227-sharing-off is retired. WIDER_COUNT 2128. Rules, functions, extension, entries, plans, timer and sw.js unchanged.
test only, after hosted run 52237077924: a case of tests/sharing-off-offline.spec.js read the saved choice once, right after the record was clean. The choice arrives 10 to 76 ms later (8 tries, 4 of them with a forced delay of 1.5 s: always saved). It now waits for it, at most 10 s.

## TASK-124, a write of the day that was never answered · 2026-12-28 (built by Claude; branch task-124-leak-after-reconnect, not integrated)
cause: hosted run 52274743794. The Firebase SDK sends a set() or update() without an answer again after a reconnect, before the app hears anything. With OFF chosen elsewhere the old day was readable again.
storage.js: `sendSharedDay()`; with ON the record goes as a transaction, one at a time, and the own record is followed. OFF unchanged. DECISIONS #87, limit 6 is cured for the day.
tests: new tests/sharing-off-reconnect.spec.js (9 cases, forced on the wire; 5 red on 99c2457, the other 4 say that ON and the ordinary case stay as they were). The spies in partner-sharing-text, planning-numbers and partner-plan-empty-day also see a transaction; no check left out.
token: 20261228-leak-after-reconnect; 20261228-sharing-heard is retired. WIDER_COUNT 2137. Rules, functions, extension, entries, plans, timer and sw.js unchanged.
on `release-sharing-off`: one merge of 63cfd48. Token 20261228-sharing-resend; 20261228-leak-after-reconnect is retired. The owner page says what a device with an older version can still show, also before going back. DECISIONS #87 limit 6 says what is known and what remains.
after its review (8e426a98, approved): two more cases in tests/sharing-off-reconnect.spec.js (S1: the second of two quick changes; a failed send), one more limit in DECISIONS #87 and on the owner page (S2). WIDER_COUNT 2139. No app code changed.

## TASK-111 and TASK-114, planning · 2026-12-26 (Claude, branch task-111-114-planning from e83c715)
TASK-111, plan-authority.js: `placeStaleItem()` numbers a move after the last one known for the task; `rescheduleStaleItem()` stores the new copy before it deletes the old one; `staleMoveDestination()` and "older plans" name only a copy that is in a plan.
  planning-numbers.js `cameBack()`: a carried task put back on the same day after noon still counts as "added during the day" (its move number is now even).
TASK-114, plan-by-deadline-model.js and -repository.js: save time in the id, the takeover record, and a choice overtaken before its start is left out when reading. Decision 86.
tests: new cases in plan-authority-calendar, stale-plan-recovery, planning-numbers, plan-by-deadline-model and -repository, 4 browser cases in unfinished-ux, 1 in planning-numbers. No existing case changed, except the token list in personal-day-boundary-web-runtime.
round 2, after the review (REVIEW.md, last section), commits 62cbc74 and 74ae01c:
  plan-authority.js: the deleted copy keeps its own number and day, a claim after a deleted copy skips one number, so the server's plan reader takes the result. No function changed.
  plan-by-deadline-model.js, -repository.js: a choice that had not started when a later one was saved never counts; an equal start goes 1 ms earlier, not later; new `deadlineSaveTime()`, also used for the start. plan-by-deadline-ui.js: saves in server time when known.
  tests: 4 new cases for TASK-111, 6 for TASK-114, 1 browser case. Changed expectation: the exhaustive case in plan-by-deadline-model.test.js described the old behaviour (a replaced choice still counted on the next day); it now compares with a plain model of the rule.
  Setup only: the browser cases that save a deadline on a faked clock let the server's clock agree with it. Token unchanged (never shipped). Count: 1,631 wider.
round 3, after the approval of a59c636 (review c27e757), commits 30e808a, d60d35a and 90e13c1:
  should-fix 1, plan-by-deadline-repository.js, -sync.js, -ui.js: a choice saved while a clock was ahead no longer holds back a later one from a device that has heard the server's time.
    The reviewer's trial fix was not taken as it was: it trusted a kept server offset, and with a clock that is behind it judged finished days again.
  plan-by-deadline-model.js `withoutOvertaken()`: the condition "starts no later" that round 2 took out is back; it is needed after two saves with different wrong clocks.
  should-fix 2: the owner page names the same task moved on two devices without a connection. should-fix 3: the two unnoticed faults are caught; the cause in TEST_REPORT.md is corrected.
  TASK-129, plan-authority.js: changing the day of a carried task in the plan form stores a move the server's reader accepts; a task already stored wrongly is stored correctly with the person's next change of it. No function or rule changed.
  tests: new cases in plan-by-deadline-repository, plan-by-deadline-sync and plan-authority-calendar, 1 browser case in planning-numbers, 1 in unfinished-ux. Token unchanged (never shipped). Count: 1,633 wider.
round 4, after the review 5d84b0b of TASK-129, commits 27a2656 and 5db992b:
  must-fix 1, plan-authority.js and planning-numbers.js: a corrected copy keeps the time and the odd or even number the planning numbers read from it (`plannedTimeInDay()`), so no finished day changes. The reviewer's one condition was not enough: a made day still became a missed one
    when the task came from a later day and was chosen for that day again.
  must-fix 2 and should-fix 4 and 5: the owner page says only "move it to another day" and "open the app again after you correct a clock"; decision 86 has limits 9, 11, 12 and 13.
  should-fix 3 and 6: tests for the other tasks of a corrected day, a copy from "carry to tomorrow", older personal days, a device that slept and the order of choices that disagree. Tests only in existing files; count unchanged (1,633 wider). Token unchanged (never shipped).
round 5, after the approval of 7d81a52 (review 7e99936b), commit f9aaf2b:
  plan-authority.js, one line in `movesToRepair()`: on two updated devices without a connection, a move of a task stored wrongly before wins over a rename, a tick or a removal also when the highest number was 3 or 5. Test first; count unchanged. Token unchanged (never shipped).
  The owner page (step 4) also names tasks taken along with "Carry to tomorrow"; decision 86: limits 12 and 13 corrected, limit 14 added.
token: `20261226-planning` for the whole governed group (the repo's rule: one token), `20261225-morning-privacy` retired. index.html has token changes only. Rules, functions, stored fields, entries, timer, sw.js, storage.js and extension unchanged. Count: 905 mandatory, 1,630 wider (1,625 + 5).

## Planning release: TASK-111, TASK-114 and TASK-129 on the release with sharing OFF · 2026-12-28 (merged by Claude, their builder)
base: 99c24578 (sharing OFF, review bb035792), which holds the privacy release, the time release and the opening without internet. Merged: 3f8807ac (approved, 5415e1e8), both review records, and c1e86d9b (TASK-126, test only). Branch release-planning. Owner's page: docs/RELEASE_TASK_111_114_PLANNING.md.
app code: the lines that 3f8807ac changes against e83c715, and nothing else but tokens: all 309 changed lines of the scripts compared, equal. storage.js, sw.js, rules, functions, extension, entries and timer are those of 99c24578.
conflicts: index.html and www/index.html (7 each: only version tokens; the list of files is the same on both sides), the token test, ci.yml (counts, pins), CHANGELOG, DECISIONS, REVIEW, TASKS, TEST_REPORT (both kept). storage.js had none: the planning branch does not touch it.
new: 4 cases in tests/partner-sharing-text.spec.js: a missed task is moved twice, renamed, and a new deadline is saved, with sharing OFF, never chosen, ON, and with an old ON on a device without a connection. tests/planning-way-back.spec.js: this release, back to 99c24578, and forward again on one device.
decision 86: limits 13 and 14 name the two rare cases of review 5415e1e8; a part about going back. Numbers did not collide (86 was kept free by 87).
token: 20261228-planning for the governed group; 20261228-sharing-heard, 20261226-planning and 20261228-heard-way-back are retired. Count: 912 mandatory (unchanged), 2,141 wider (2,128 + 8 + 4 + 1). The known-failures list is unchanged. Nothing merged to main or deployed.

## Planning release, with the fix for a write without an answer · 2026-12-28 (merged by Claude, the builder of the planning part)
base: 27143b97. Merged: 68c02915 (sharing OFF with TASK-124's fix, approved in 8e426a98 and e07cd5ca) and the review records e07cd5ca and 64eb4cc3. storage.js is byte for byte that of 68c02915; the other app files are those of 27143b97 apart from the token. TASK-137 is not in it.
conflicts: index.html and www/index.html (7 each, only tokens), the token test, ci.yml (counts, pins), CHANGELOG, TEST_REPORT, REVIEW (both kept).
review 64eb4cc3, both shoulds: the owner page says what your partner can still see with sharing OFF, and not to change the day of a moved task in the form after going back. Tried first: a new task and the old one removed works only instead of that change, not after it. DECISIONS #86, "Going back".
going back: now to 68c02915, on the owner page and in tests/planning-way-back.spec.js.
token: 20261228-resend-planning; 20261228-planning, 20261228-sharing-resend and 20261228-resend-way-back are retired. Count: 912 mandatory (unchanged), 2,152 wider (2,141 + 11). Known-failures list, rules, functions, extension and sw.js unchanged. Nothing merged to main or deployed.

## TASK-133 - 2026-12-27 - Old entries that wait never keep the PC's entries away (built by Claude; round 2 after the review at 8a618e79)
base 75593875 (TASK-128's branch). Token 20261228-stuck-refresh.
accounting-command.js: `readableNow` and `plannedAgain`, one condition for both places in `drainLocked`. First round: a refresh cut off by a reload. S1: a refresh whose last read met an unclear server state. S2: a full device with a press that only the page holds.
index.html `accountingOnlyReads`, storage.js `forceSyncNow` (N4): a refresh that began by itself is not a waiting change. It was a fault in the app, not in the test: the label "accounting pending" stayed with nothing waiting.
M1: the test looked once, too early; now it waits until nothing is left, and checks the server's entries and timer again at the end.
tests/legacy-second-device-sync.spec.js: the "existing envelope" cases now always meet the order in which the phone stood still, and the timeline may be drawn up to 170 ms after the entries (the same on the old version).
new: accounting-stuck-refresh.test.js (5), tests/legacy-phone-stuck-read.spec.js (10, in the mandatory hosted list: 912 -> 922).
tests/accounting-stale-command.spec.js, "mixed builds: a phone shape settled by M2": red in 1 of 8 here, because a refresh of the old build 7e86d4a began between the wait and the look. Now both are one moment.

## TASK-135 - 2026-12-28 - A Stop while old entries wait keeps its time (built by Claude)
base f6333bdf (TASK-133, approved). Token 20261228-stop-waits.
index.html: `accountingOldEntries`, `accountingOldEntriesPass`, `accountingRemoteStopWaits`; the three places that ask whether a press may be kept; the waiting text. No other app file.
new: tests/stop-while-old-entries-wait.spec.js (21, in the mandatory hosted list: 922 -> 943).
docs/RELEASE_TASK_133_PHONE_SHOWS_PC.md: the two sentences that the second review found untrue, and the missing advice to decide soon.

## TASK-135 round 2 - 2026-12-28 - the phone no longer hangs when the PC checks in while its Stop waits (built by Claude)
After review 12ae4dbc. Token 20261228-stop-checkin.
index.html: `project()` (`wentOn` also for a Stop or "Take over" of another device's session), `accountingWaitingBefore` (`stands`), `ordinaryProvisionalState`, `shownTimer` (`choice`), `waitingStartWords`. No other app file.
tests/stop-while-old-entries-wait.spec.js: 21 -> 43 cases (mandatory hosted list 943 -> 965).
docs/RELEASE_TASK_135_STOP_WHILE_OLD_ENTRIES_WAIT.md: what happens to the PC's session, and the first-download limit.

## TASK-130 and TASK-131 · 2026-12-28 · A weekly text stays saved, and "Save plan" is never missed (built by Claude)
TASK-130: `weeklySaveTime()` gives a weekly save a time later than every known time of what it replaces (this device's copy and the server's last known one).
TASK-131: what a save on leaving a review box draws waits until the press is over (`afterPress()`); a press on "Save plan" counts when the page moved and the pointer did not; "Saved" is hidden beside unsaved text and the plan says "Not saved yet" beside its button.
release token: 20261228-weekly-text; 20261227-offline-overtaken is retired and 8043407 is added to SHIPPED.
files: index.html, www/index.html, tests/week-names.spec.js, firebase-rules.test.js, personal-day-boundary-web-runtime.test.js, ci.yml (count, pins), records, docs/RELEASE_TASK_130_131_WEEKLY_TEXT.md. No rules or functions change.
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-130 and TASK-131 · 2026-12-28 · After the review fa2ddf7 (built by Claude)
M1: with the same save time and another text, the server's copy wins on every device (`mergeWeeklyRecord`, storage.js). The many-saves case is a named limit (DECISIONS #78, owner page).
S1: a release beside "Save plan" counts only when the button itself moved and the pointer did not. S2: a press also ends at the window's blur, pointercancel and pagehide.
S3: a save that this device cannot keep changes nothing, says "Not saved" and is never called saved (`keepWeekly()`). S4: the press cases count the writes.
release token: 20261228-weekly-saved; 20261228-weekly-text is retired.
→ status `review`; gate `approved` (held for the owner). Nothing merged or deployed.

## TASK-139, after Tab the notice never covers the Capture field · 2026-12-28 (built by Claude; branch task-139-notice-covers-field, not integrated)
cause: hosted run 52302709101. After Tab the app moves the field clear of the notice. The browser's own smooth scroll to the field, which brings only the line of the caret in view, can end later and undo that: 13 px stayed covered until something moved. The same code is live (6ae42cb).
index.html, status dock script: it looks once more when the page has stopped (`scrollend`). Not after a tap, a wheel or a scroll key, and not after Enter, Space or Escape, because what they press may move the page on purpose.
tests/focus-my-day-controls.spec.js: 6 new cases. The late scroll is forced (PC and phone, with and without reduced motion); a page moved by Enter or Space, and a tapped field, are left alone. No existing case changed.
token: 20261228-notice-field; 20261228-sharing-resend is retired. WIDER_COUNT 2145. Rules, functions, extension, entries, timer, storage.js and sw.js unchanged.

## TASK-137: the menu after leaving Focus, a test fault · 2026-12-28 (Claude)
tests/learning-plan-ui.spec.js, helper openLearningPlans: it waits until one of the two menus is visible before it chooses. Before, it looked once, while the Focus screen was still waiting for the server's confirmation.
App, token, www, pins, counts and the known-failures list unchanged. Not merged, not deployed.

## Integrated release: everything after the time release in one · 2026-12-28 (merged by Claude; branch release-integrated-rest)
base: 7c0f5225 (planning on sharing OFF on the offline opening). Merged, in this order: f76735f4 (TASK-133, TASK-135), 9a77c9f1 (review of the planning release), 49049dcb (TASK-130, TASK-131 with their review), e09f8911 (TASK-139 with its review), cd30dfbe (TASK-137 with its review). f6333bdf (review of TASK-133) is inside f76735f4.
app code: exactly the reviewed lines of these branches; only the token 20261228-integrated-rest is new (never used before). No conflict in app code other than the token lines.
by hand: ci.yml (comments of both sides, counts and pins new), the token test, package.json (accounting-stuck-refresh.test.js added to the list), the records (both sides, one entry per task). TASKS.md: the weakness in TASK-137 described as its review says. docs/RELEASE_TASK_130_131_WEEKLY_TEXT.md: leaving a review box is a save (R1).
tests only, from other branches (review 42b75ca3; TASK-141 itself is NOT in this release): merge of 352e1ba6 (partner-sharing-text waits for her entries, 3 cases); picked from 83707cd0: eb8930c0 (allowlist case at two fixed times, it was red from midnight to noon in Manila), 4307a29f (lost check-in waits for the Start), 22d09a90 (only the reopened page sees that the break is over). WIDER_COUNT 2211, MANDATORY_COUNT 965.
DECISIONS, entry of `partnerView.planning`: `bestAtLeast?` added beside `unknownBefore?` (the code sent it already).
new: tests/integrated-release.spec.js (2 cases), docs/RELEASE_INTEGRATED_REST.md (one owner page for all), DECISIONS #91.
way back: branch way-back-integrated-rest. Rules, functions, extension unchanged. Nothing merged to main or deployed.

## Tests of the integrated release that depended on speed · 2026-12-28 (Claude; tests only, the same on the release and its way back)
- accounting-staged-effects "pending-span break-end": the break is ended at minute 14, not exactly at its deadline, where the app's own ticker ends it too and only the first caller gets true. New beside it: the ticker comes first and the press second (alice, bob). MANDATORY_COUNT 965 -> 967.
- accounting-staged-effects "O1 heartbeat readback": only the page opened next gets the later clock. The same change in 7 more places: 6 in accounting-staged-effects, 1 in accounting-start-stamp (wish of the reviewer, who had them 20 of 20 red with a pause there and 20 of 20 green with the change).
- offline-lab.mjs: `pressTime()` takes the time of a press from the page itself. The specs of the release and of the way back use it, and allow 1 s instead of 2 s.
- records: DECISIONS (19 files without a version; the late "Timer was running"), TASK-143 and two known limits on the owner page.
App files, tokens, pins and the known-failures list unchanged.

## TASK-140 - 2026-12-28 - Two tabs, one instant; and a Stop never ends the next task (built by Claude)
base f76735f4 (TASK-135, approved). Token 20261228-two-tabs. No rules or functions change, nothing new is stored.
Part 1 (DECISIONS #92). index.html: `ordinaryTwins`, `ordinaryTwinCounted`, `ordinaryOrder`, used by `ordinaryProvisionalState`, `ordinaryCaptureAllowed` and `accountingWaitingBefore`; `project()`, `accountingBeganTail`, `stopAndLog` during Focus; `accountingChangedHere`, `accountingHoldWhy` (words).
  timer-command.js: `otherSession` in `classify`; `overtakenFocus` also after an entry conflict, only when this device itself replaced the timer. accounting-command.js: `onConfirmed` in `drainLocked`.
  `project()` `ownSession`: a Stop of the same session is taken over here also when a check-in came between. A Start noted with a running timer is held, not planned for ever.
Part 2 (DECISIONS #93). index.html: `prepareRemoteStop` compares session starts, not names; `accountingStillOn` and its line.
new: tests/two-tabs-same-instant.spec.js (76), tests/stop-while-pc-switches.spec.js (17), both in the mandatory hosted list (965 -> 1058); 4 cases in timer-command.test.js.
changed test: accounting-idle-read.test.js builds functions of index.html from named pieces; the three new pieces were added. No expectation changed. tests/overtaken-support.js `running()` no longer asks for a function that the live version lacks.

## TASK-141 No total for the partner before her entries are here · 2026-12-28 (built by Claude)
base: 352e1ba6 (release-planning 7c0f5225 and the partner-sharing-text fix). Commits 6b226284 (app, tests, decisions) and 5d8f744d (count, pins).
storage.js: `partnerEntriesKnown()` is asked before every total, timeline and task state (`publishPublicStats()`, `publishSharedAccountability()`, `sendSharedDay()`); `partnerEntriesLoaded(link)` and `publishWhatWaited()` send what waited. A reconnect asks again. OFF does not wait: until then an update() that only removes the day.
index.html: `hydrateAccounting()` and `markAccountingConfirmedSync()` tell when a server read was applied, and for which connection.
tests: new tests/partner-totals-wait.spec.js (15). Changed setup: partner-view and wife-shared-accountability (their stand-in has no accounting server), sharing-off-reconnect "still ON" (2 cases: time is really logged instead of put into the page's memory). Changed check: sharing-off-offline waits for the total, which now comes after the day is gone; the expected record is the same. partner-view-freshness: the new writer may only remove.
token: 20261228-totals-wait; 20261228-resend-planning is retired. Count: 912 mandatory (unchanged), 2,167 wider (2,152 + 15). Known-failures list, rules, functions, stored formats, extension and sw.js unchanged. Nothing merged or deployed.
gate: approved, held for the owner; independent review by another account. Limits: DECISIONS #87.

## Three tests that depended on the clock or on speed · 2026-12-28 (built by Claude; tests only)
base: be669285. No app file, token or pin changed; nothing on the known-failures list.
- eb8930c0 wife-shared-accountability "writes only the V1 allowlist": red when run from midnight to noon in Manila (16:00 to 04:00 UTC), on every build since 0eaeccb9. A day is judged from its noon deadline on, so `unknownBefore` and `bestAtLeast` are right only after it. Now two cases at fixed times (09:30 and 15:00) with the exact streak and dates. WIDER_COUNT 2167 -> 2168.
- 4307a29f offline-checkin "the connection drops after the check-in was sent" (both cases): waits until nothing waits on the device before the connection is lost. settle() goes on after 0.7 s without a change, also while a slow Start is still being sent.
- 22d09a90 accounting-staged-effects "Focus timing freezes overdue restore AutoStart": the clock moves to the end of the break only for the reopened page. The page before could end the break first, in its one-second ticker, and start a 1-minute round from its own field; that round was then over at the time the test looks.
found in the app, not changed: after a reload the automatic next Focus round has the 25 minutes of the empty form, not the length the person had chosen (focus-mode.js, endPomodoroBreak()).

## TASK-141 round 2: a pressed OFF always removes the day · 2026-12-28 (built by Claude)
base: be669285; answers the review eb48c1f8. Commits 26b79a17 (app, tests, decisions), then two test commits and one for count and pins.
M1: the removal was left out when this device had sent the same with OFF before. A press on the tick (index.html `setPartnerDailyTaskSharing()`) and ON as the choice (storage.js `publishSharedAccountability()`) both clear what was sent last. The press also covers a device that never heard ON.
S1: storage.js, the listener of the entries: a change makes the entries "not known" until a read that starts after it is applied. An open device does not lower a right total any more.
S2: is in test-clock-and-races 83707cd0. S3: DECISIONS #87, how long the wait lasts and when OFF does not go at once.
tests: 12 new cases in tests/partner-totals-wait.spec.js. entry-validation: the listener is run with the sync state it now uses, one more check. sharing-off-offline: waits until the page has loaded, same checks.
token: 20261228-off-always; 20261228-totals-wait is retired. Count: 912 mandatory (unchanged), 2,179 wider (2,167 + 12). Known-failures list, rules, functions, stored formats, extension and sw.js unchanged. Nothing merged or deployed.
gate: approved, held for the owner; independent recheck by another account.

## TASK-142 After a reload the next Focus round keeps the chosen length · 2026-12-28 (built by Claude)
base: test-clock-and-races 81894f9a. Commits fbec6aab (forced tests), a4d3b38f (app), 28933114 (count, pins); tests only: a64bcdbd, 90fe836c, 4ada2428.
cause: the next rounds read the length fields of the Focus form, and a reload puts those back to 25 and 5. Live 6ae42cb2 does the same.
focus-mode.js: `restoreFocusLengths()` puts the two lengths that the stored Focus record already holds back into the form, only on the device that owns the run; `settleRestoredWork()` does it for Work when it is first needed, because a learning run only borrows its length. learning-ui.js: `isLearning()`. No new stored field; an older version is not affected.
tests: new tests/focus-length-reload.spec.js (9), one new case in learning-my-day-focus. Waits added, no check changed: full-storage-ends (a start has arrived), learning-sync (the plan day is known), focus-my-day-controls (the scroll has ended).
limits: the app has no long break. Another device that shows or takes over the run uses its own form; the shared timer holds only the current part, so that needs a new shared field. After a reload during a learning run the own Work length is not known and is 25, as before.
token: 20261228-focus-length; 20261228-off-always is retired. Count: 912 mandatory (unchanged), 2,190 wider. Known-failures list, rules, functions, stored formats, extension and sw.js unchanged. Nothing merged or deployed.
gate: approved, held for the owner; independent review by another account.

## TASK-142 round 2: a borrowed length never becomes the length of later rounds · 2026-12-29 (built by Claude)
base: 61252c6a; answers the review 346a02e9 (M1). Commit 73fac81f (app, tests, decisions), then count, pins and records.
focus-mode.js: the lengths go back into the form only for a run that this device started itself, shown by its own start command. The Work length only when the run is known to be an ordinary one (`restoredRunKind()`); not known leaves the form as without TASK-142. `takeBackRestoredLengths()` at an account change: 61252c6a left them in the form for the other account (found with the new test).
learning-ui.js: `kindOfRun()` replaces `isLearning()`. plan-authority.js: `storedCopies()`, the copies of a task this device has stored, also before the plan of the day is known.
tests: 21 new cases in tests/focus-length-reload.spec.js, one in learning-ui.test.js. full-storage-support.js only gives the account callback of its stand-in to the test.
limits: an ordinary task that was changed, ticked, moved or deleted during its run, or that a learning session still names, counts as not known: 25 after a reload, as on live. The same after a take-over with a reload.
token: 20261228-lent-length; 20261228-focus-length is retired. Count: 912 mandatory (unchanged), 2,211 wider (2,190 + 21). Known-failures list, rules, functions, stored and shared formats, extension and sw.js unchanged. Nothing merged or deployed.
gate: approved, held for the owner; independent recheck by another account.

## Small fixes release: TASK-140, 141 and 142 together · 2026-12-29 (built by Claude)
base: 55006e1b (live). Merged: 3df08d18 (TASK-140) and 65e44236 (TASK-142, which has 22e5677b of TASK-141 in it). Conflicts: the version token, the counts and pins in ci.yml, the ends of the four record files (both sides kept) and one comment in accounting-staged-effects.spec.js. No app line of any side was lost.
ab697103, review M1 of TASK-140: "Not stopped ... still running" is shown only while the server's timer is still the session for which the Stop was kept.
385ca4d4, S3: a "Take over" that did not count says that the other device had already changed the timer.
cdf318ff, S1: a check-in in one tab behind a quick save in the other is settled (timer-command.js, `block-already-renewed`). A device that 55006e1b had locked this way comes free.
way back: first planned as `git revert -m 1` of the merge; changed after the review (see below), because the tested commit is published by fast-forward (DECISIONS #94). The way back on the page of TASK-140 was wrong and now points to docs/RELEASE_SMALL_FIXES.md.
tests: 6 new in stop-while-pc-switches, 8 in two-tabs-same-instant, 7 in the new small-fixes-release.spec.js, more checks in timer-command.test.js.
found, not changed: TASK-144 (note N1) and TASK-145 (a confirmed Focus round stands at 0:00 when the app was opened without a connection). 55006e1b does the second one too.
token: 20261229-small-fixes. Count: 1,074 mandatory, 2,276 wider, 25 others. Pins recomputed, also for the off switch. sw.js, rules, functions, stored formats and the known-failures list unchanged. Nothing merged to main or deployed.
gate: approved, held for the owner; independent review by another account.

## Small fixes release: two red hosted cases, both faults of the tests · 2026-12-29 (built by Claude)
answers hosted run 52485824381 on 55689bf4, wider shard 4. No app file, token or pin changed.
tests/small-fixes-release.spec.js: the expected partner total is now worked out as the app does it, from the exact times and rounded once. New case for it. Count: 2,277 wider (+ 1).
tests/sharing-off-reconnect.spec.js, `logged()`: the page notes that it is done, and the test looks at the note. The two-tab case in small-fixes-release does the same.

## Small fixes release: the four points of its review · 2026-12-29 (built by Claude)
answers ad1cc406 (approved, subject to a green hosted run). No app file, token, pin or browser count changed.
way back: the release is published by fast-forward, so there is no merge to revert. The branch rollback/20261229-small-fixes is one commit on top of the final head with the whole tree of 55006e1b. The owner page and DECISIONS #94 say so.
owner page and DECISIONS #92: the three pairs that still lock are named; new task TASK-146. The page also says that a Stop during the PC's switch can end the PC's new task on the files of before.
timer-command.test.js: the condition `proven` of the rule for a quick save and a check-in is guarded.

## Small fixes release: a red hosted case that read half a record · 2026-12-29 (built by Claude)
answers hosted run 52498832710 on 77250f44, wider shard 3. No app file, token, pin or count changed.
tests/partner-sharing-text.spec.js, `received()`: the partner can read `public` and `shared` only one by one, and the app wrote both between the two reads. The helper now reads `public` again after `shared` and takes the record only when it is the same. What is compared did not change; all cases of the file use it.
way back: made again on the new head as rollback/20261229b-small-fixes. The branch without the b belongs to 77250f44 and is not to be used.
new task: TASK-147, found on the way; 55006e1b does the same.

## My Day: seconds and one-tap Focus (TASK-148) · 2026-12-31 (built by Claude)
Runtime eab26186 on base c28920a8, token 20261231-my-day-focus. My Day only: `8:24` / `1:02:09` on the running card; Focus beside Stop; idle, Focus beside "Start timer" and on "Do first". Start still only tracks.
Focus itself, the server, the rules and the record are unchanged. New options of existing functions, used only by the running card: `enterFocusMode({ fromCard })`, `stageAccountingChange(…, { ready, room })`.
`fromCard`: the connection and the room for Focus and its own end are asked right before the session ends, also after the question about a long timer and after room was made; if either is missing nothing is changed. It also saves a session under half a minute (counted as 1 minute, with its exact times).
Codex review 1 (ef83fda0): offline during the question, idle Focus while a Stop waits, a ticker behind another day: mended in 67c26d26. Review 2 (16e25e5c): connection lost while room is made, too little room after the question: mended in d89bdbb7. Review 3 (1a9ceb52): a task name of 1,100 characters needs more room than was asked: the room now grows with the record (measured: 7.4 times its size and 3,000 more; asked: 8 times, at least 48,000).
Known, there before, not changed: a negative Work length typed in Focus setup is refused after the session was saved; a plain Stop still drops a session under half a minute.
Review 4 (2e2a1a94): approved with one nit. The measured factor of the room is an estimate, not a proven upper limit: with a name of 730 characters, no IndexedDB and "Save nothing" Focus used 1,124 characters of the reserve for its end, and still started and ended.
The hosted run 52945194482 on e23c6819 was red: while a Start waits, one redraw read the accounting record twice (TASK-115 allows once), because the seconds asked for the start time again. Mended in 45c75c4e: `shownTimer()` gives `startedAt` from the read it already made. Nothing on the screen changes. Review 5 (45c75c4e): approved, no findings that block.

## My Day: press a task to edit it (TASK-150) · 2026-12-31 (built by Claude)
Runtime 7b3a06d1 on base 41e1b153, token 20270101-press-to-edit. In My priorities the name of an own task is a button that opens its edit form in that row. The add and edit form show Regular, Learn and SOP in one row that closes after a press to one label and the picker it needs. The top Focus button is hidden while "Do first" has one (the owner's yes of 2026-12-31).
In the row's form the day, time and description are folded under "Day, time and details", so the form fits a phone.
Nothing changed in the saved data, sync, timer, Focus, rules, functions or server.
Codex review 1 (29f700c9), six findings, mended in 41ad6abe:
1. a change from another device while a task or commitment is edited: untouched fields follow it; a field changed in both places is asked about at the first Save, and a second Save keeps what is in the form;
2. "Move & edit", "Add commitment", "Commitment" and editing a commitment no longer replace a form with typed text, and nothing is moved then;
3. a half-typed new SOP stays through every redraw, for the same account;
4. the second tap of a double tap (same spot, within 350 ms of the press that opened the form) is ignored;
5. after a press on Regular, Learn or SOP, Save and Cancel are scrolled above the bottom bar; keyboard focus too;
6. a folded "Other tasks" opens again to show the unsaved form; Back, reload and closing the tab let the browser ask first.
Codex review 2 (41ad6abe), nine points; eight mended in bbcdf504: an activity given on another device is kept, also when its SOP is not here yet; the question about a repeated hour saves what the form says now; deleting a commitment closes only its own form; Escape, a chosen Tomorrow and a half-typed SOP count as unsaved; Save stays above the bar in the tools form; a refused save keeps the chosen Type (only the date goes back, and the message says so).
The ninth is kept on purpose: a press at the same spot within 350 ms cannot be told from a double tap. Any other press in between ends that guard.
Hosted run 53087344596 on 07294b4b was red: the room for the bottom bar (point 7) also worked on a PC, where the menu is at the side; a press on a field scrolled the page and Save moved away from the pointer. Mended in 4fcc3a23: only below 1200 px.
Codex review 3 (bbcdf504), mended in c870a41a: a new SOP is chosen only in the form in which "Add an SOP" was pressed, never in another task's form; an End without a Start is refused but stays in its field (the released version empties it).
Codex review 4 (326be7fb), mended in 3a16c396: with a day chosen in the form, a redraw moved an overnight task one day further, unseen (the "next day" of its old plan was added again); an SOP picked by hand is not replaced by a draft that is saved later.
Codex review 5 (58bf76b1), mended in 1d474b7c: the day that the edit form shows is the day that Save stores. The form remembers a date typed by hand, a press on Today or Tomorrow, and the saved date it opened with, and no longer guesses from equal dates. Before, Tomorrow and then the first date by hand still moved the task, and another date by hand asked about a change on another device that never was. Two faults of the released version went with it: an overnight task for which Today was pressed went back to the next day at a redraw, and with a My Day that starts at 18:00 Tomorrow showed another date than Save stored.
Codex review 6 (b479558a), mended in 680a6d1b: Start emptied or changed here while another device moves the task to another day is asked about at Save (the released version overwrites it unseen); Today pressed after such a move still counts as unsaved after a redraw.
Codex review 7 (afd47da2) found nothing new against the released version, and one old fault, mended in 42488895: when another device's clock is ahead and its change has just arrived, an edit saved here lost to it unseen. The edit form now stamps its change later than the version it changes, as the recovery actions and the learning screen already did.
Codex review 8 (0d98da71), mended in 7b3a06d1: that later stamp is only for an edit on the same day. A move to another day wins by its own number; stamped in the future it made a later Mark done lose and a timely plan count as late.
Left as it is, also in the released version: Mark done within the seconds or minutes that another device's clock is ahead of this one can lose to that device's last change of the task.
Left as it is, also in the released version: on the night of a daylight-saving change, a time that is missing or double on the plan's own date is refused for its next day too (with a message, nothing is stored).
Left as it is, also in the released version: when the SOP of a task is not on this device yet, choosing Learn can store both links.
tests/my-day-quick-focus.spec.js, the "past four hours" cases: the app's own four-hour question opened over the card, or its check-in held up a press, at a random moment; both are kept out of these cases. No app change.
tests/planning-continuity.spec.js, "a refused explicit future-date Edit ...": expects the chosen Type to stay.

## TASK-152 - 2027-01-01 - two library updates and an input limit in the connector, prepared only (built by Claude)
Worker: `@modelcontextprotocol/server` 2.3.0, `zod` 4.6.6 (with `@modelcontextprotocol/core` 2.3.0), at most 4,096 input elements in one tool call (DECISIONS #97). No app file, rule, Function or live data changed; nothing deployed.

## TASK-151 - 2027-01-01 - a link that starts one planned task in Focus (built by Claude; not released)
New `focus-link.js`: `#start=<plan day id>/<item id>` asks "Start Focus on ...?" and, after one press on Start, starts that task of today's plan in Focus, also when the app is open already (DECISIONS #98). Nothing else new on the screens.
index.html: one script line, token 20270101-focus-link. No change to Focus, timer, sync, rules or saved data.
Codex review 1 (95f65758), mended: Back before the start leaves the link; a name typed in Focus is not replaced without asking; a used link never starts silently again, also on a full device or after a refused start; a prepared session that arrives late still gives the length; the 15 minutes count from the press; a reload while the question is open does not ask twice; a length below zero is refused before anything ends. learning-ui.js: `sessionMissing(item)`.
Codex review 2 (3e8720d5), mended: the link leaves the address at once, so a dropped link cannot come back with Back; the 15 minutes count through a reload; it asks before the place in another learning task is lost; a task finished while the app asks about a long timer does not start; the task and its session each get their own seconds; a full device notes the link once there is room; a refused start left in Focus is asked about and does not lend its length. One version tag for the whole module group. focus-mode.js: option `still`; learning-ui.js: `placeLost(item)`.
Codex review 3 (31131032), mended: a start that is kept and not confirmed yet counts as used; a name waiting in Focus in another tab, and the place in a learning task of an earlier day, are asked about; a task that changed, or whose day ended, while the app asks about a long timer does not start.
Codex review 4 (3dd21136), mended: a start by itself could still replace a name typed in Focus on another device, and one tab told another tab's account such a name. Now every link asks for one press on Start, in the page itself; the list of used links and the messages between tabs are gone.
Codex review 5 (dea89679), mended: while another dialog of the app is open the link waits for it, so its answer is not lost; a long question opens at its beginning; a press on Start after 15 minutes, or after a sign-out in between, does not count.
Left as it is, also in the released version: Escape closes More and also ends a Focus that runs under it (the time is saved).
Left as it is, also in the released version: a start of Focus, pressed by the owner, replaces a name that waits unstarted in Focus on another device or tab; a session length changed while the app asks about a long timer counts from the next start.
Left as it is, also in the released version: when the connection is lost between the end of a running session and the start of Focus, the session is saved and Focus does not follow.

## TASK-153 - 2027-01-01 - the owner's standing approval for releases (documents only)
What the owner asked for may go live once the full check is green, Codex approved it, the Orchestrator chat looked at it and the old version can be put back; the owner is told afterwards. Red-zone work, permissions, server, database, saved data, the partner, money, posting, passwords or private data and real choices about the app still need the owner's yes first (DECISIONS #99, `CLAUDE.md` § Standing approval).

## TASK-154 and TASK-155 - 2027-01-02 - no reminder boxes while all is well; Sleep is not "Do first"
index.html, focus-mode.js: the boxes "Saving…", "Started offline… Provisional only…" and "Confirmed Focus…" are gone in the normal case. What stays unsent for 10 seconds is a few plain words in the running card, or one line for stopped time that no list shows (DECISIONS #100). Messages that need the person are as before; the paused box says "Not in your totals, exports or Undo yet."
index.html: Sleep (whole name only) is never the next task while anything else is left, in "Do first", the plan strip and "Start next".
Display and choice only: nothing changes in what is saved, sent, counted, exported or undone.
Not changed, seen: the task name that Focus shows when none is typed (`intention`, saved and synced) still follows the first undone priority, which can be Sleep.
Review round 1 (Codex, 7 findings, all fixed): unsent time of a completed task and of a manual log is named; phone-usage recovery keeps its button; the 10 seconds no longer follow the device's clock; the Focus line is also true once the server has the start; no endless redraw without a connection; a routine for sleep is not first either.
Review round 2 (5 findings, all fixed): stopped time is always named in the line, not only in a row that can be folded; stored phone use and an unfinished Focus step are not silent without a connection; a manual log is named beside a phone question; "Start next" is as it was and ticks nothing; the end of Away or Break is one line, not two.
Review round 3 (5 findings and 3 small ones, all fixed): a change that the server refuses is said within moments, also when the connection goes after it; the line for a manual log comes by itself beside a phone question; a failed routine step stays when something new is pressed; a Stop on its way reads "Saved"; "Start next" does not start Sleep while a routine is left; time beyond the third stopped task is counted; a plain message instead of "Accounting retained: ..." without a connection.
Review round 4 (3 findings and 1 small one, all fixed): a refusal has its own 2 seconds and stays until the change is settled; no short message with technical words while a change only waits; a routine for later today comes before Sleep too. A Stop without a connection or room reads "Saved, not sent yet" at once.
Review round 5 (2 findings and 2 small ones, all fixed): the notice looks at the answer of a write at once (`_accountingTransport.patch`), so a refusal is said after 2 seconds also when the reading after it is slow; workout routines come before Sleep (`routineAction(group, workouts)`, `routineBeforeSleep()`), with "Open routines".
Review round 6 (1 finding and 1 small one, both fixed): the button of a routine carries its id (`startTodayRoutineAction(shown)`), and a workout routine opens the routines directly (`openRoutineDayDialog()`), in the card and in the tracking tools, where the button now also says "Open routines".
Review round 7 (2 findings, both fixed): the id in the tracking tools' button is escaped for the attribute, so the button works again; `focusTodayAction()` opens Focus when a workout is first, not the routines. tests/focus-my-day-controls.spec.js: the Capture field case puts up a standing notice first.
After round 4 (own find): a redraw of the list to review no longer turns "Confirm log" back into "Log this time" between two presses; the quiet look made such a redraw more likely.

## TASK-156 - 2027-01-02 - start any task from My Day
household-my-day.js: all undone tasks of today stand open with ▶; the fold holds only completed ones.
planning-continuity-ui.js, .css: ▶ on "Not ticked on <weekday>" moves the task to today and starts it (`startEarlierToday`, `undoEarlierMove`), through the existing move and start.
daily-command-center.js: `startRefusal` is its own function, asked before the move; `startTask` answers whether it started. index.html: `showToast` takes an Undo of its own.
Review round 1 (Codex, 11 findings, all fixed): two taps at one place start one task; message and Undo stay with the account; "started" is said only when this task runs here; a task ticked with the keyboard keeps the focus (the fold opens for it); Undo stays on a narrow screen, goes with its message, compares the whole task, can be pressed again after a full device, and waits while a lesson of that task runs; a page left open over midnight moves nothing older; a moved SOP task keeps its checklist.
Review round 2 (4 findings and 2 small ones, all fixed): `startEarlierToday()` reads what Undo compares with before the start; `sopItemKey()` in sop-ui.js and `SopUI.linkedSop()`; `dropOtherAccountToast()` at the change of the account; `restoreFocus()` in household-my-day.js goes by the task's id and brings the control into view.
Review round 3 (2 findings): `sopItemKey()` makes a valid key of every id (time zone with `/`, more than 80 characters); sop-model.js is unchanged, because the Function carries a copy of it. `moveRefusalText()` in planning-continuity-ui.js says in plain words that a task cannot be moved again.
Nothing changes in sync, recovery, timer state, data format, rules or functions.

## TASK-158 - 2027-01-02 - a tick shows at once
task-completion-sync.js: `ticking()`, one mutation at a time, a stale reading is read again, `confirmed` callback of `complete()` and `undo()` at the receipt; `saving()` is over at the receipt.
planning-continuity-ui.js: the row shows the tick and the Undo at the press; the messages come with the receipt.
index.html: `tickWhileTimerStops()`, `withShownTick()`, `planTickShown()`; household-my-day.js and the plan lists draw with them.
Nothing changes in Functions, rules, data format, sync rules, timer state or recovery.
Own find: in yesterday's list at 200% text a ticked top priority with a long name was one line taller than before the tick, and the rows below moved. Undo now goes below the name where the buttons stood there (planning-continuity.css).
After the pictures: the name of a ticked row no longer jumps to the left, and the box "Saving…" comes only when the server has not answered for 10 seconds (the row already shows the tick). What an earlier press said goes away at the next one.
Closed too early: `noteTick()`, `tellLostTicks()` in planning-continuity-ui.js. A tick or Undo that was shown but not yet kept when the app closed is named once at the next start ("Not saved before the app closed: … Tick it again."). New local key per press `ta3-tick-<id>:<room>`; no existing format changes, and nothing is ticked by the app.
After the first review (eleven findings, all fixed): no early tick when it cannot be noted (storage full); a tick that the plan did not take because midnight passed is said; refusals stay beside a newer "saved", with the names;
OK removes only what the message named; all names are listed; "Not known yet" instead of "Not saved" while the server cannot be asked; a waiting tick belongs to one account, day and task (`planTickShown()` is now `planTickWaits()`);
two windows do not tell the same; "Completed (n)" counts only saved ticks; an Undo shows at once in the list "Completed" too; the tick button is marked as not available while the timer stops.

## TASK-160 - 2027-01-02 - the partner is sent only what the app shows
storage.js: `publishPublicStats()` without the deep hours, and the old number is removed at a start; `publishSharedAccountability()` sends the frame, and with sharing on the list and the numbers. The whole record each time.
partner-view-model.js, shared-accountability-model.js: everything for the timeline, totals, top 3 and tomorrow is gone; `sharedRecordKeepingPlanning()`, `holdsOldFields()`, `OLD_PAGE_NOTE_TEXT` are new. household-my-day-model.js: a record without a day counts as not shared.
index.html: the switch says "Share my tasks and planning numbers"; `PARTNER_SEES` names only what is sent, and says so when a device with an older version sent more.
storage.js, own find: when the partner's record arrived before the code that checks it (a slow start), the card said "hasn't shared a day yet" until the next change. `initPartnerSharedListener()` now keeps it as "loading" and reads it as soon as the code is there.
Release token 20270102-send-less.

## TASK-159 - 2027-01-02 - the page of the partner's day is removed
index.html: no "View day", no `#partner-view-screen`, none of its functions; the partner's line is the planning streak and Nudge. `PARTNER_SEES` has `also` and `alsoAlways`: sent, but not shown.
household-my-day.js: the "Not shared" text no longer points to that page. storage.js, focus-mode.js, learning-finish-ui.js: calls and selectors for it are gone. partner-view.css holds only the Settings part.
What is sent and stored for the partner is unchanged.
Two texts, asked for by the Orchestrator chat to finish TASK-156 and TASK-154: the heading "My priorities" is "My tasks", because all tasks stand there; "Accounting is unconfirmed..." is "Not confirmed yet. Your change is kept on this device. Saving and editing wait until it is confirmed." The same box, rule and "Check now".
## TASK-157 - 2027-01-02 - a schedule never logs over something else that was planned
index.html: `templateSlotPlannedOtherwise(tpl, range)`, asked in `autoLogDueTemplates()` before a due block is made; true = another task with a time overlaps it, null = the plan is not known for sure yet; the block is made only on false.
Nothing changes in existing entries, the write step, sync, data format, rules or functions. The owner's yes: 2027-01-02, for after TASK-159.
tests/smoke.spec.js opens the app as a file, where the plan never loads: a test that plans nothing says so itself. tests/cross-device-acceptance.spec.js (C1-2) also waits until the first device has nothing left to send.
Removed: 12 generated files of an old test (`review-artifacts/`), committed by mistake with TASK-154.
