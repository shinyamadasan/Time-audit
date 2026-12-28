# Review

> **Claude writes; Codex reads.** One entry per review cycle.
> After writing: set the task status in TASKS.md to `done` (reversible -> auto-merge),
> `approved` (red-zone -> held for human merge), or back to `codex` (rework).

---

## Review TASK-038 - PASS WITH NOTES, HOLD AT APPROVED (conversational rescheduling on legacy plan targets)

Independent read-only reviewer (fresh context) on the uncommitted task-038 diff; reran functions 282/282, worker 44/44,
emulator subset 7/7, plus its own probe. Verdict: APPROVE-WITH-NOTES, no blockers.
- No path to two live copies or a lost task found (CAS, intent/takeover, Undo, A->B->C->A chains vs validateRelocations).
- In-place construction, day/cutover/boundary routing, isolation and envelope refusals: sound.
Should-fix (addressed):
1. A rules refusal of the whole-collection PUT surfaced as "access refused" -> now CONFLICT `legacy-history-unwritable`
   saying nothing moved (tests: unit + emulator). Still open: whether the second user's real history triggers the known
   limit needs a read-only, owner-approved production check (not run).
2. Docs/tool text said Brain Dump tasks never move; pre-fence `bdp1|` array items do (as in the app) -> wording fixed,
   behaviour pinned by a test.
Notes: overstated emulator "race" title corrected (mid-call interleaving is proven against the fake and the anchor); a
legacy target with a missing/malformed destination answers DOMAIN_LIMIT where INVALID_INPUT would fit (left as is).
Gate: `approved` (red zone: plan mutation / RTDB sync). Not merged, not deployed; the human merges.

## Review TASK-036 - PASS WITH NOTES, HOLD AT APPROVED (conversational completion on legacy plan targets)

Reviewer: independent general-purpose reviewer (fresh context), two rounds. Branch `task-036`, base `0e04ebb`.

**Round 1 - FIX FIRST.** M1 (must-fix, verified by probe): a legacy target was accepted for a date a Personal Day
boundary now owns; completion reported APPLIED into a `plans/<date>` record the app no longer shows (reachable only
with a legacy target get_today did not return). S1: real-rules acceptance of the new write shapes untested. S2: the
legacy end-of-day was computed in the settings zone, not Plan Authority's stored day-start zone. N1: legacy result
schedule is zoned while get_plan gives null instants. N2: unknown-store completion error named calendar only. N3:
non-integer `pre.updatedAt` ignored by the stamp (calendar path identical; theoretical).
Checked with no defect found: wrong item/date/store/user (envelope, pinned URLs, api1_ on legacy -> NOT_FOUND,
duplicates refused); calendar path unchanged; revision/intent/recovery; `inPlaceRecord` shapes and app convergence;
Worker schema. Deliberate code breaks turned tests red (cutover guard, by-index replace, store in the revision).

**Fixes.** M1+S2: `plan-read.js` `legacyDay(date)` routes the date as Plan Authority does (00:00 anchor ->
`operationalDayContaining` -> `resolvePlanAuthority`); the mutation refuses a non-legacy-owned date (NOT_FOUND) and
uses that interval as the day's end. S1: targaryen test of the legacy write shapes in firebase-rules.test.js. N2 fixed.
Regression tests for M1 and S2 both go red without the fix (verified).

**Round 2 - PASS WITH NOTES.** M1 probe now 404/0 writes; legacyDay agrees with get_today for a plain account (writable
until local midnight), a production-shaped anchor, a future boundary, an LA-stored anchor, and midnight-DST zones.
Notes carried, not blocking: N-b reads (get_plan/get_item) still use the settings zone in the zone-mismatch case (reads
deliberately unchanged); N-c a retry after a boundary is created over an already-completed date ends PENDING_UNKNOWN
(fails safe, same ordering as calendar); N-d rules proof is targaryen, not the RTDB emulator; N1 and N3 unchanged.

**Gate: `approved` (held).** Red zone: plan mutation / RTDB sync of plan items (Hard Rule 9). Not merged, not deployed.

---

## Review TASK-018 - CLOSED, status `done` (owner real-use acceptance received)
branch: closure recorded on `docs/task-018-closure-task-016-plan`; the runtime it closes is origin/main
  `57754a3dad6817cc00bcc99fbfcf4b6939b35ce7` (PR #9 squash), already merged and deployed under separate
  owner authorization.
verdict: done (the closure record is docs-only and reversible; the runtime is already live)
reviewer: Claude (reviewer role), verifying the owner-named evidence against GitHub and retained artifacts

What was verified, and how:
  - PR #9 MERGED with merge commit 57754a3, and 57754a3 IS the current tip of origin/main. Verified via
    the GitHub API, not from the report text.
  - CI 39704038615 on that exact SHA: both required jobs success; 957/957 browser; 151/151 fence across
    four suites; 455/455 legacy unit. Counts read out of the CI log itself.
  - Pages deployment 7241148022 -> sha 57754a3, environment github-pages, state success; and
    `pages/builds/latest` is 57754a3, so production serves the accepted build.
  - Firebase backend unchanged: the ca2c90f..57754a3 diff for firebase.rules.json and firebase.json is
    empty; the change is frontend + generated mirrors + tests + docs only.
  - No unexpected data loss or privacy leakage, from the retained canary/privacy evidence.
  - Owner real-use acceptance PASS, stated directly by the owner. This was the only outstanding gate.

One correction to the owner's evidence list, for the record: the Pages identifier 7241148022 is a Pages
**deployment** id, not an Actions run id. The corresponding Actions run is 39704038172 and the Pages build
is 1304072541. The deployment id is correct; only its label needed pinning down.

Honest limitation, preserved and not smoothed over: completion median improved 29% (1344.5 -> 955.1 ms)
and request count fell 51 -> 40, but **Undo latency did not measurably improve and p95 improvement is not
established** (candidate Undo 1013.7/1594.2 ms vs baseline 924.4/946.2 ms). Backend mutate p95 rose
548 -> 1103 ms. O3, server-tail latency, uninstrumented subspans, expired-auth timing, larger-room costs
and real-device/APK acceptance all remain open and are carried forward in the TASKS.md closure block.

Risk gate: `done` rather than `approved`. The gate applies to what this entry SHIPS, and it ships only
documentation — the red-zone runtime was merged and deployed earlier under its own owner authorization,
and nothing here can alter it. No runtime file, www mirror, rule or Firebase config is touched.

## Review TASK-016 - PLANNING ACCEPTED, status `todo` (NOT implementation authorized)
branch: docs/task-018-closure-task-016-plan (docs only)
verdict: todo — ready for an owner GO/NO-GO decision; no implementation performed or authorized
reviewer: Claude (planning role)

The TASK-015 defect was confirmed to still exist on current main, and its root cause was established by
deterministic reproduction rather than inherited assumption. The owner's instruction not to assume the
localStorage overwrite was correct to give: that hypothesis is NOT the cause of the non-recovery, which
reproduces with a single client and no competing writer. The cause is trigger-side — `mergeRemote()`'s
deep-equality `changed` gate suppresses the only listener-driven reconciliation trigger once local and
remote agree, and the one remaining trigger (the bind-time sweep) fires once, early, and can silently
no-op on a module-evaluation race.

Recommendation: **GO** for the bounded three-part client-side fix in
docs/TASK_016_PROMOTION_RELIABILITY_DESIGN.md §3. It repairs existing mechanisms, adds no task store,
sync engine or backend, touches no Firebase rules or schema, and preserves the UNKNOWN/offline contract.
Any implementation is red-zone (Hard Rule 9) and must land at `approved`, held for human merge.

## Review TASK-015 - PASS WITH NOTES, HOLD AT APPROVED (Unified My Day + Brain Dump V1 planning tray)
branch: task-015 @ 5c5957e (rebased onto origin/main 2411ee4; pre-rebase builder SHA cabb793, tag task-015-prereconcile)
verdict: approved (red-zone, held for human merge), once the lead's post-rebase smoke run is green
reviewer: independent Claude reviewer (did not build this task)

### What was checked
Read the TASK-015 contract (TASKS.md), TASK_015_HANDOFF.md, the CODEMAP Brain Dump entry, the full
`git diff origin/main..HEAD`, brain-dump-promotion.js in full, and the changed and surrounding parts of
brain-dump-ui.js. I checked `dayForScheduledDate` / `scheduledDateForTarget` / `next` / `current` / `onWrite` in
plan-authority.js. I ran `npm test` (exit 0, every suite fail 0), `npm run lint` (0 errors; no warnings in
brain-dump files), `check:www-parity` (OK, 92-file closure, byte-identical), `check:firebase-rules` (matches builder)
and `git diff --check` (clean). I compared the commits with `git range-diff cbd82fc..task-015-prereconcile
2411ee4..HEAD`. Playwright was NOT run by me: the lead's smoke run owns the port and output dirs.

### Findings (verified)
1. **Constraints hold.** `git diff origin/main..HEAD` is empty for brain-dump-model/-repository/-sync/-promotion.js,
   plan-authority.js, plan-item-origin.js, plan-fence-sync.js, storage.js, firebase.rules.json, functions/ and
   workers/. The governed token `20261014-task014-normal-tracking-hud-v1` is untouched (index.html:8,16,1741-1770,
   1779-1810). Only the Brain Dump token moved, in 7 URLs (index.html:1771-1775 import map, 1811-1812 entry tags),
   plus the new CSS link at index.html:24. The test pin and the retired list moved together
   (personal-day-boundary-web-runtime.test.js:275,279). The old token appears nowhere else in runtime files.
   www/ is byte-identical for index.html, brain-dump-ui.js and brain-dump-tray.css.
2. **Extracting scheduleTo is behaviour-preserving.** confirmSchedule (brain-dump-ui.js:395-407) still has the
   pending guard, the "Pick a date first." validation, the same `when`/`durationMinutes` derivation, the
   `openScheduleId = null` reset on ok only, and the same `reportPromotionOutcome(..., 'Added to your plan.')`.
   scheduleTo (412-425) passes exactly the same promoteCaptureToPlan arguments; the `when = ''` default never
   applies because confirmSchedule always passes a string. Today uses the existing doToday (376-386) unchanged.
   The tray lives in the same module, so pendingPromotionIds, reconciling and the reconciler are shared.
3. **The Tomorrow round trip is correct and fails closed.** trayDays (brain-dump-ui.js:620-633) offers Tomorrow only
   when `dayForScheduledDate(date,'').target.id === next(current()).id`. promoteCaptureToPlan resolves the schedule
   target with exactly that call (brain-dump-promotion.js:137), so the label date and the written day are one
   resolution.
   - Calendar: `next` → `calendarTarget(D+1)`, and `dayForScheduledDate` returns the same id (plan-authority.js:401,
     467-472).
   - Legacy without a boundary: `scheduledDateForTarget` returns `dateKey`, and `dayForCalendarDate` →
     `legacyTarget` (plan-authority.js:522-525, 459-460).
   - Personal Day: the noon anchor is checked against `next.id`. The fallback label (start date) is still verified.
   - Legacy→calendar cutover eve: the ids differ, so Tomorrow is omitted. Never a wrong day.
   - Because the check demands `next.id`, Tomorrow can never land on today.
4. **The midnight guard is sound.** trayPlace (brain-dump-ui.js:703-720) recomputes trayDays and compares today id,
   target id and date for both kinds before any write. The guard and the promotion's target resolution run in the
   same synchronous segment: doToday and scheduleTo reach `planAuthority.current()` / `dayForScheduledDate` before
   their first `await` (brain-dump-promotion.js:121-140). The only write-side await is the claim, which is after
   resolution. A claim that straddles midnight is handled by the existing expired-claim reconciler (pre-existing
   behaviour, unchanged).
5. **Pending state and account switch.** A pending id shows "Still confirming…" with no buttons
   (brain-dump-ui.js:641-651). render() calls renderTray first (265-267), so every outcome path refreshes the tray.
   refreshBrainDumpSurfaces renders the tray on both the id and no-id paths, either via render() or the new `else`
   branch (732-737). The module also renders once at load (738). The tray has no element ids at all (only data-*),
   so it cannot collide with #bd-root.
6. **No XSS.** Capture text, chip, id, target id and date are all escapeHtml'd into double-quoted attributes or text
   (brain-dump-ui.js:635-651, 661-700). The inline onclicks pass `this` or constants, never a capture id. This is
   safer than the existing view's `'${id}'` inline handlers.
7. **Layout bounds hold.** The section is `hidden` and its innerHTML emptied with 0/0 captures (668-671), plus
   `#bd-plan-tray[hidden]{display:none}` (brain-dump-tray.css:7). It is collapsed by default, and the localStorage
   read/write is wrapped in try/catch (586-597). Rows are limited by TRAY_ROWS=5 and TRAY_PREVIEW=3, with an inline
   "Show all (N)" and no scroller. CSS is scoped to `#bd-plan-tray` / `.bdt-*` only.
8. **No loop in refreshAuthoritativePlanSurfaces.** The new line is index.html:7311. renderTray only reads Plan
   Authority. onWrite fires only from write paths (plan-authority.js:681,686,777,811), so there is no recursion. The
   addItem → onWrite → renderTray re-entry during createAndFinalize is synchronous, and the final render() corrects
   it.
9. **The rebase is clean.** The range-diff shows the TASK-015 patches as identical except for context lines (TASK-014
   tokens and the TASKS.md anchor). The only `-` lines in `git diff origin/main..HEAD` are the confirmSchedule
   extraction, the BrainDumpUI export line and the 7 Brain Dump token lines (x2 for www) plus the test pin. No
   TASK-014 hunk was lost, and both TASKS.md entries are present.
10. **Hard Rules are untouched.** The index.html diff contains no timer, heartbeat, `_todayRenderKey` or INIT-order
    change.

### Must-fix
- None.

### Should-fix (non-blocking)
- [ ] **S1. Handoff and evidence docs are stale after the rebase.** TASK_015_HANDOFF.md still says "base cbd82fc …
  Not reconciled onto main after TASK-014. That has NOT been done here". CHANGELOG.md and TEST_REPORT.md cite the
  pre-rebase base and pre-rebase results (lint "47 warnings"; it is 48 now, and the new one is from the base, not
  this task). Update them with the post-rebase smoke results before merge. The contract also requires a re-test
  after reconciliation.
- [ ] **S2. The F3 "double tap" test may not exercise two in-flight promotions.** `dblclick()`
  (tests/brain-dump-plan-tray.spec.js:300) can land its second click after the first promotion has already
  re-rendered or hidden the tray, and the follow-up stale tap (303-308) runs after settlement. The two-tab case and
  the deterministic plan-item id still cover the duplicate invariant. A stronger test would `__bdHold` the
  capture, call trayPlace twice, then release.
- [ ] **S3. The tray has no in-flight guard.** During a normal (non-pending) claim round trip, the row still shows
  Today and Tomorrow. Tapping Today then Tomorrow quickly gives the second attempt `already-claimed` → "…already
  being added to your plan on another device." That message is false, though nothing is duplicated. The Brain Dump
  view has the same pre-existing behaviour (Do today then Schedule). A tray-local in-flight Set in trayPlace would
  fix it. This does not block.

### Nits
- **F9 wording differs by surface.** The view says "Still confirming a previous action…" and the tray says "Still
  confirming…". Both hide the actions. This is acceptable because F11 pins the existing copy.
- **F6 covers transport refusal only.** Arbitration refusals (`already-claimed`/`already-disposed`) go through the
  same reportPromotionOutcome path and its existing copy. This is acceptable.
- **No "show less"** (not in the contract). Collapsing resets Show all. This is acceptable.
- **The tray date labels can go stale overnight** until any refresh. The guard turns a stale tap into a refusal, not
  a misplacement. The guard is conservative: a pre-midnight Tomorrow tap made just after midnight is refused even
  though its date is still valid. That matches the contract.
- **The Today label uses trayDateHint**, which for a truncated Personal Day can show the start date. It is
  presentation only, since Today always writes to `current()`.
- **Browser tests cover only the legacy store.** Calendar and Personal Day tray paths are verified here by reading
  the code, not by tests.

### Builder's mutation claims
I judged these plausible but did not re-run them. Without the guard, F8 would promote to Oct 2 and the
`plans === before` and status checks would fail. Without the round-trip check, the stubbed-authority test would
still render Tomorrow. Without the pending branch, F9's row assertion fails.

### Verdict
PASS WITH NOTES. No must-fix items. The approval is conditional on the lead's in-progress post-rebase smoke run
being green (I could not run Playwright here).

### Risk-gate
Gate picked: `approved` (red-zone, held). The tray writes plan items (`bdp1|<id>`) into authoritative plan stores
through the remote claim transaction and Plan Authority's addItem. That is RTDB sync plus plan data, where a
misplaced or lost item is not easily reconstructed (Hard Rule 9). It also changes the shared refresh path in
index.html. It must not auto-merge. TASKS.md status is left for the lead to set after the smoke run.

### Addendum — 2026-10-15 (post-rebase F3 rewrite, stuck-claim finding)
Reviewed at HEAD c305c02 (base origin/main 8abe63b; 2411ee4..8abe63b touches only TASKS.md). Since 5c5957e no
runtime file has changed (`git diff 5c5957e..HEAD` covers no .js/.html/.css/www file except the spec). The only
code change is test-only commit 601113e. I did not run Playwright; the results below are the lead's and builder's.

**The F3 rewrite (601113e) is not vacuous, and nothing was weakened except the cross-tab toast.**
- *Same-tab double tap.* Both `trayPlace(button,'today')` calls start synchronously under `__bdHold`, and
  `__bdHeldCount === 2` proves both claim transactions are queued and unsettled before the release. That is a real
  concurrent double tap, so my S2 is resolved. It keeps every assertion: `promoted`, exactly one `bdp1|<id>`, the
  stale re-tap still one item, and no false-conflict toast. The toast assertion is now stronger, because it holds
  under true concurrency.
- *Two tabs, tray + view.* Each tab holds its own queue, and the stub's `held` map is per window. Before any release
  the test proves both claims are in flight (count 1 per tab) and that nothing is written (`triaged`, 0 items). It
  runs both settle orders. It asserts `promoted` in both tabs' local stores, exactly one item, and one item after a
  stale re-tap. Starting from captured handles (`trayPlace(captured button)` and `doToday(id)`) skips only the
  inline onclick wiring, which F1, F2, F8 and F9 cover with real clicks. This is acceptable.
- *Dropped cross-tab no-false-conflict assertion.* This is justified. The lead reproduced the copy with two plain
  Brain Dump views, so it comes from the protected promotion/sync layer and not from the tray. Writing that copy
  is not a TASK-015 regression. It is a real defect, though ("another device" said to a winner of the same
  intent), and it must be tracked: see follow-up F-A.
- *Settle window.* The `promoted` poll now allows 20s. That gives tolerance under load, and a stuck claim would
  still fail it. It is not a weakening.

**S1 (stale docs) is mostly resolved.** TASK_015_HANDOFF.md, TEST_REPORT.md and CHANGELOG.md now describe the
rebased state. They label pre-rebase evidence as superseded and record the lead's results, the F3 rewrite, the
stuck-claim investigation and S3 as open. Three NITs remain:
- they cite base `2411ee4`, but the branch is now on `8abe63b` (a TASKS.md-only move);
- they cite the F3 commit as `2d712ed`, but it is now `601113e`;
- they cite this review as `602805b`, but after the rebase it is `ca1ab21`.
Fix these at merge time; they do not block.

**The stuck-claim finding does not change the verdict or the gate.** Reasons:
1. *It is pre-existing and outside TASK-015's diff.* It reproduces with two plain Brain Dump views and no tray
   (3/240 at 6 workers). Its mechanism lies in brain-dump-sync/-repository and the reconciler trigger, which this
   task is barred from editing.
2. *The tray adds no new writer.* renderTray and trayDays only read. trayPlace writes only through the pre-existing
   doToday / promoteCaptureToPlan path (brain-dump-ui.js:703-720). The suspected lost update (two tabs
   read-merge-writing the shared localStorage envelope) involves only the repository and sync writers, which are
   unchanged. 7/240 (tray + view) against 3/240 (plain views) is not a meaningful difference at these counts.
3. *Exposure is about the same as before.* The race needs two tabs in the same browser, both tapping one capture
   within a few hundred ms. The tray only adds a second place to tap from. That was already possible with two
   Brain Dump tabs, and a single tab cannot race itself cross-tab.
4. *The damage is bounded.* No duplicate item appeared in any run (480 + 180 + 150), and exactly one plan item
   exists. No logged time is involved. The inconsistency is that the capture stays `triaged` with its claim while
   the task is already on My Day. A manual `reconcilePromotionClaim` heals it. It does not violate Hard Rule 9.
The gate stays `approved` (held), for the reasons in the original Risk-gate. The verdict stays PASS WITH NOTES.

**New follow-ups.** These need owner approval and belong in the protected layer, so they are not TASK-015 work.
Record them in planning/ROADMAP.md Known Issues:
- [ ] **F-A.** A cross-tab or cross-device winner of the same intent can be told "…already being added to your plan
  on another device." even though the item was added.
- [ ] **F-B.** A same-browser two-tab race can leave a stuck claim (`triaged` + `promotionClaim`, one item) that
  neither the listener nor the bind-time sweep finalizes, even after a reload. The hypothesis is a localStorage
  whole-envelope lost update, not proven. Also determine why the rebind sweep (settleAllOutstandingClaims) did not
  heal it after the reload. That reconciler is the designed recovery path, so a gap there matters beyond this race.
- [ ] **S3** (unchanged, tray-local, non-blocking): an in-flight guard in trayPlace would cut both the tray's
  Today-then-Tomorrow false-conflict path and the same-tab re-tap window.

**Addendum verdict:** PASS WITH NOTES. Gate: `approved` (held). There is still no must-fix. Approval rests on the
reported green full smoke (921 passed / 0 failed), F3 150/150 over 50 repeats, and the new spec 15/15. I did not
re-run any of them.

---

## Review TASK-003 - APPROVED, HELD (per-task scope note, soft gate, ported from the Meal Prep app)
branch: task-003
verdict: approved (red-zone, held for human `/merge`)

### Context
Prompted by comparing the shared AI Dev OS template against `github.com/cathrynlavery/codex-build`,
a similar Claude-orchestrates/Codex-builds skill. Its `check_scope.py` mechanically fails a run if a
task touches a file outside its own declared allowlist -- something neither this app nor Meal Prep
had. Both apps already have `Run-Codex-Build.ps1`'s `$deniedPatterns` deny-list, but that's a
repo-wide "never touch the OS itself" guard, not a per-task check -- a task declaring
`files: app.js` that also edits `style.css` passes the deny-list untouched (CSS is legitimate
app-code surface) with nothing flagging the extra touch was never requested. Built in Meal Prep
first (its TASK-034/D-053), then ported here since both apps share the identical template file.

### Findings
**1. Confirmed identical before porting, not assumed.** Direct diff against Meal Prep's pre-fix
versions: `Run-Claude-Review.ps1` byte-identical; `Run-Codex-Build.ps1` differed only in two
comment lines referencing the other app's name/path, no logic differences. Same standard this
app's own TASK-001/TASK-002 ports already held themselves to.

**2. Soft-gate design carried over correctly.** A mismatch never blocks the build, never marks a
task blocked, never touches the build's own exit code -- only writes an advisory note, consumed
once by the review step. This was an explicit, deliberate choice in the source app (the user
specifically flagged that a hard-block version would trade silent scope creep for false-positive
blocks needing manual intervention) and the port preserves that shape exactly, not a
stricter/looser reinterpretation.

**3. Cross-task-ID leak prevention ported correctly.** The handoff file is prefixed with the task
ID(s) it applies to; `Run-Claude-Review.ps1` only uses it if the task currently under review is
named there, and unconditionally deletes the file after reading either way. This logic is
character-for-character identical to Meal Prep's already-tested version (6/6 fixture assertions
there covering exactly this) -- not re-derived, verified via the same direct-diff standard as
finding 1.

**4. Verification.** Both files parse clean. Fixture harness against the file/scope-parsing
helpers, re-run against this app's own copy: 8/8 assertions pass. No live end-to-end run in
either app -- a real build that genuinely touches an undeclared file, verified to surface in a
real REVIEW.md entry, remains outstanding; honestly disclosed in TEST_REPORT.md rather than
claimed.

### Risk-gate
Automation/OS-surface: solo, never chained. Touches `tools/Run-Codex-Build.ps1` and
`tools/Run-Claude-Review.ps1` directly -- the AI Dev OS's own automation. Held at `approved`,
`main` NOT changed. Same disclosed same-session caveat as TASK-001/TASK-002 (Claude both built and
reviewed this diff) -- mitigated by the fixture harness plus the direct-diff-against-tested-source
standard, not just a second read of the same code.

→ TASK-003 status set to `approved` in TASKS.md. Land with `/merge TASK-003` then
`/merge TASK-003 yes`.

## Review TASK-001 - APPROVED, HELD (ported automation fix from the Meal Prep app)
branch: task-001
verdict: approved (red-zone, held for human `/merge`)

### Context
This app and the Meal Prep app (a sibling project, same developer, same AI Dev OS template) share an
identical `tools/Dispatch-Commands.ps1` / `tools/Run-Codex-Build.ps1` -- confirmed byte-for-byte via
direct comparison before this change. The Meal Prep app hit a real incident: a rework retry silently
left a security fix unapplied, and a crashed re-review then left the task permanently stuck in a way
its own status message claimed was self-healing. That app fixed it as TASK-032/DECISIONS D-051. Since
the underlying code here was identical, the same bug was latent in this project too, just not yet
triggered.

### Findings
**1. No-op-build guard — correct.** `Run-Codex-Build.ps1`'s new `$hasEvidence` check requires
`CHANGELOG.md` or `TEST_REPORT.md` to appear in `$changed` before a build reaching `status: review` is
allowed to auto-chain into review — a general enforcement of AGENTS.md's own mandated evidence steps,
not special-cased to rework retries.

**2. Shared classifier — correct, including the HELD-vs-APPROVED fix.** Consolidating the inline
APPROVED/REWORK/else classification into `Resolve-ReviewOutcome` carries over the fix for a real,
previously-undetected bug: the old inline check would have matched the literal word "APPROVED" inside
a red-zone "APPROVED but HELD" message and incorrectly marked that task `done` on `main` even though
`main NOT changed` is explicit in that same message. Now checked and routed to `status: approved`
first.

**3. Crashed-review handling — correct.** Matches Run-Claude-Review.ps1's own documented intent (a
bare engine failure "stays `status: review`... a valid 'try me again' state") by mirroring that state
onto `main` instead of overwriting it to `blocked` with an unmatched note, with no strike cap since
this is transient infra flakiness, not a task defect.

**4. Pending-review-resume step — correct placement and gating.** Added before "plan once"/"idle
audit", with the build loop gated on `-not $built` so it never double-spends the one-mission-per-`/go`
budget.

**5. Verification — independent, not just copied.** Both files parse clean. `Resolve-ReviewOutcome`
verified via a fixture harness built against THIS repo's own extracted copy of the function (not
assumed correct from the source fix) — 5 cases / 9 assertions, all pass, including the two hardest
(HELD-not-done, strike-increment-from-existing-note). No live end-to-end run (would require a real
crashed `claude -p`/`codex exec` process) — honestly disclosed as unverified in TEST_REPORT.md.

### Verdict
Gate picked: `approved` (red-zone: touches `tools/Dispatch-Commands.ps1` and
`tools/Run-Codex-Build.ps1` directly — the AI Dev OS itself, explicitly listed as red-zone in this
project's own Risk-gated merge rules). Same disclosed same-session caveat as the Meal Prep app's
TASK-014/016/031/032 precedent (Claude both built and reviewed this specific diff) — mitigated by the
independent fixture verification rather than a second read of the same code.

→ TASK-001 status set to `approved` in TASKS.md. Land with `/merge TASK-001` then
`/merge TASK-001 yes`.

## Review TASK-002 - APPROVED, HELD (digest length cap + stale-lock visibility fix)
branch: task-002
verdict: approved (red-zone, held for human `/merge`)

### Context
Found live in the same session as TASK-001. While waiting for TASK-001's `/merge` commands to
process, a real Telegram delivery failure surfaced ("Bad Request: message is too long") on this
project's morning digest. Investigating why the queued `/merge` commands themselves hadn't been
picked up led to a second discovery: `automation.lock` had been held by a genuinely hung process for
48+ minutes with zero CPU activity, zero log output, and no working child process -- a human had to
notice this by hand (Task Manager, `Get-Process` CPU/child-process checks) and kill it before the
queue could move again.

### Findings
**1. Digest length cap — correct, verified against real failing data, not a synthetic case.**
`Generate-Digest.ps1` now tracks cumulative length while adding proposal groups/items and stops
before a 3700-char content threshold (leaving room for the fixed footer), appending a "+N more...see
planning/PROPOSALS.md" note rather than truncating the final joined string. Run against the actual
`planning/PROPOSALS.md` that produced the live failure (12 proposals): output is 3911 chars, safely
under Telegram's 4096 cap, and every higher-priority item (5 Approve, 2 Park) survives intact -- only
the lowest-priority Reject items get trimmed.

**2. Stale-lock fix — correct, and appropriately conservative.** The new check verifies the lock
file's recorded PID is actually still running before treating a fresh-looking lock as busy -- a
crashed process that never cleaned up now clears immediately regardless of age, no arbitrary wait.
For a PID that's still running, the wait is lowered from 2 hours to 45 minutes, a figure explicitly
derived from this project's own documented ceilings (Run-Codex-Build.ps1's 20-min build cap,
Run-Merge.ps1's 10-min npm-test cap), not picked arbitrarily. Verified via 4 fixture cases including
the boundary (44 min stays busy, 46 min clears) -- no off-by-one false positive.

**3. Deliberately does not auto-kill.** The fix clears only the lock file, never the lingering
process itself, and surfaces `/stop` (this project's own pre-existing, human-triggered kill path) in
the notice text as the explicit way to actually terminate a repeat offender. This is the right
conservative line: auto-clearing a lock file is reversible and low-stakes; auto-killing an unknown
process based on a time heuristic alone is not, and this project already has a deliberate,
human-invoked mechanism for that specific action.

**4. Visibility fix genuinely closes the gap that motivated this task.** The notice routes through
the exact same `Write-Reply` + `Invoke-CommitPushWithRetry` mechanism every other command reply
already uses, so a cleared stale lock now produces a real Telegram message instead of vanishing into
`Write-Host` output nobody watching a scheduled task ever sees.

**5. Verification is real, not assumed.** Both files parse clean. The digest fix was tested against
the actual data that caused the live failure, not a contrived example. The lock fix was tested via
constructed lock files exercising real `Get-Process` calls, not mocked assertions.

### Verdict
Gate picked: `approved` (red-zone: touches `tools/Generate-Digest.ps1` and
`tools/Dispatch-Commands.ps1` directly — the AI Dev OS itself). Same disclosed same-session caveat as
TASK-001 (Claude both built and reviewed this diff) — mitigated by testing against real failing data
and an independent fixture harness rather than a second read of the same code.

→ TASK-002 status set to `approved` in TASKS.md. Land with `/merge TASK-002` then
`/merge TASK-002 yes`.

## Review TASK-029 - APPROVED, HELD (two-user authentication for the MCP bridge)
branch: task-029 (base origin/main 8057e2e; staged, uncommitted)
verdict: approved, held for the owner

### Findings
Independent adversarial review (fresh read-only security agent): PASS-with-notes, no must-fix.
- Cross-user isolation: no path found. The Worker takes the subject only from the grant's userId. That userId
  must equal props.ownerSubject and be allowlisted on every call. The backend maps the HMAC-signed subject to
  its own configured UID and room. Receipts are per UID, and actor provenance is bound to the signed subject.
  RTDB rules independently confine a token to `uid_<auth.uid>`.
- Fail-closed configuration: verified for a half-set pair, equal subjects or UIDs, malformed values, and a
  Worker/backend allowlist mismatch in either direction.
- Existing protections unchanged: Access JWT checks, resource binding, scopes/step-up, expiry/nbf, HMAC,
  idempotency. Existing owner grants keep validating (same userId and props key).
- SHOULD-FIX 1 (applied): the consent page now names the signed-in person (the Access email, escaped, display
  only) and says whose account is being granted. This guards a shared-browser Access session.
- SHOULD-FIX 2 (applied as docs): removing the second subject rejects that user's tokens at /mcp but does not
  delete the grant in OAUTH_KV. README and rollback steps now require deleting those KV records.
- Not applied (noted): a hidden-field GET/POST subject binding. The POST already re-verifies the Access JWT,
  and the label covers the shared-session case.
- Notes for the owner: each person needs their own ChatGPT account; the second UID is trusted configuration
  and must be verified in Firebase before deploy; the Access policy must name exactly the two people.

### Verdict
Gate picked: `approved` (red-zone: authentication and cross-account data access).
Nothing merged or deployed. Production config, Access policy and second-user enablement need explicit owner
approval.

### Re-review (2026-10-25, pre-commit)
A second fresh independent adversarial review covered the staged diff, TASK_029_HANDOFF.md and the isolated real-OAuth
harness, and re-ran the harness (all checks passed): PASS-with-notes, no blocking finding. Each non-blocking note was
resolved in the handoff or the harness (see TEST_REPORT.md "TASK-029 continuation"). Gate unchanged: `approved` (held).

## Review TASK-032 Fix 1 - APPROVED, HELD (date-only commitment time: absent == null)
branch: task-032 (on task-029-rollout)
verdict: approved, held for the owner

### Findings
Independent adversarial review: PASS-with-notes, no blocking finding.
- Scope is exact. The change is reachable only for precision 'date'. Timed validation, '' refusal, startMs
  re-derivation and the fail-closed server reads are unchanged. The output is identical to the null-time record, so
  the merge tie-break cannot flip.
- Downstream it is a correctness improvement. A stale local copy can no longer beat a newer pruned remote edit or
  tombstone in the sync push transaction. update and delete work on pruned records. No rules change is needed.
- Notes addressed: tombstone and LWW tests added; task contract recorded; DECISIONS #40; evidence logged.

### Verdict
Gate picked: `approved` (red-zone: commitment sync and validator shared by the app and the Action API). Browser
specs were not run (declined by the owner).

<!-- REVIEW TEMPLATE -- copy and fill:

## Review TASK-<id> - <APPROVED | REWORK>
branch: task-<id>
verdict: approved | changes requested

### Findings

### Verdict
Gate picked: `done` (reversible) | `approved` (red-zone: <why>)

### Must-fix (Codex must address before approval)
- [ ] item

### Nits (optional)
- item

-->

## TASK-039 · Integrate proven time acknowledgement lifecycle · 2026-10-28
reviewer: independent Claude subagent on exact source (7d1ed10 REJECT -> 0d5dc14 APPROVE WITH FIXES -> f422f96 APPROVE).
findings resolved: B1 permanent barrier after commit (operation-stamp proof); S1/M1 unguarded clear/Data Doctor/break/Focus commands; S2 abandon quiet period; S3 hold from Undo press + cursor republish; S4 accepted re-check; S5/S5' cross-tab flush without stale timer; N1 token deadline; N2 parse cache.
accepted residuals: never-landed + changed-elsewhere stays UNKNOWN (owner decision); per-tab preparing hold; no watch on retired abandoned ops; automatic paths unbarred (superseded, not lost).
gate: **approved (held)** — red-zone (timer state, entry schema metadata, RTDB sync). Human merges; no auto-merge or deploy.

### TASK-039 - Shipped web and Android capability (November 2, 2026)
verdict: APPROVE WITH CONDITIONS for exact commit 456acec, local candidate only. Independent delta review; prior reviews of 788a6a1, 5e6f6c2 and 60c0bde recorded alongside it. Not Guardian.
conditions: owner decides F1 (refused Undo removes the only Undo button); cutover runbook and installed-rules verifier; synthetic CORS preflight; real-room timing; phone test.
risk gate: red-zone. Nothing is merged. Task held as blocked on owner decisions, not approved for merge.
evidence: accounting-hazards/evidence/shipped-capability-20261101/independent-review-final.md

### TASK-039 - F1 correction (November 2, 2026)
verdict: APPROVE WITH NOTES for exact commit 6abc40d (independent same-provider subagent; c925e7d and 7bb0928 each APPROVE WITH NOTES with a MEDIUM copy finding, both fixed). Not Guardian.
notes: two rare persistent states (predecessor-unconfirmed capture, intake rejected by importCaptures) still get retry copy; retry refuses safely. Button lives 5.2s per toast. Effects-only blocks get neutral copy.
risk gate: red-zone (Undo/accounting gate). Local checkpoint only; not merged.
evidence: accounting-hazards/evidence/f1-undo-refusal-20261102/F1-CORRECTION.md

### TASK-039 - Pending-sync panel pass-through (November 2, 2026)
verdict: APPROVE WITH NOTES for c556671 (independent same-provider subagent, not Guardian). Notes: :has() unsupported before Chromium 105 falls back to old behaviour; long panel text no longer scrollable; text not selectable. No protective role lost (gates are in JS).
risk gate: CSS only, but held with the red-zone task; nothing merged.

### TASK-043 - Household My Day V1 authenticated integration (November 25, 2026)
verdict: APPROVE WITH NOTES for the uncommitted task-043 worktree (independent same-provider QA subagent, not Guardian). Round 1: 1 major (Start refused for own tasks the timeline does not render) and 6 minor (focus lost on re-render; saved Meal Prep sign-in not resumed after reload; offline provisional Start not reflected; another device's timer offered Start; "verified" email comment overclaimed; interim docs). All fixed with regression tests (household spec 9/9 twice); no blocker. Allowlist, consent revoke, cross-account isolation, Meal Prep account binding and sign-out verified by the reviewer against the emulators.
notes: partner list freshness is by publisher day, not by age (publishing is event driven). Food shows only the viewer's own Meal Prep account; a household-wide food view needs a Meal Prep rules change (owner decision). meal-ready-food.js is a copied extraction of Meal Prep's ranking and can drift from it.
risk gate: red-zone (partner sync projection + storage.js listener) → approved, held. Not committed, merged or deployed; production enablement needs the owner approvals listed in STATUS/handoff.

## TASK-043 mobile-first UX pass — APPROVE (held with TASK-043)
Presentation-only change in household-my-day.js/.css; Start/Stop/Done reuse the same handlers and guard
(`invoke` → `DailyCommandCenter.startTask` / `stopAndLog` / `toggleTimelinePlanDone`); partner card still has no
buttons; no data, rules or auth path touched. QA findings fixed with regression tests. Gate: remains `approved`
(the TASK-043 branch as a whole touches partner sync and storage.js), held for owner merge.

## TASK-045 · Capture durability, storage capacity and truthful save status · 2026-11-26
reviewer: independent Claude review subagent (did not write the code). Range 6029be3..c2b6f95 (21daca4 docs + c2b6f95 runtime), worktree task-044-durability-integration.
verdict: **APPROVE WITH NOTES**. No blocker. One MAJOR finding is a scope and residual-risk note to track before release. It does not fail any TASK-045 acceptance criterion.

### Verified
- Move safety: a record leaves the envelope only when this page holds an IndexedDB copy that was read back and still equals the live record at cut time (`archivedCopyMatches`, accounting-command.js). If IndexedDB fails, is unavailable or is full, `store()` catches the error and nothing becomes droppable. The cut and the save are one synchronous step at accounting-command.js:626. A reload after the archive write but before the cut leaves only harmless duplicate copies. Multi-tab safety comes from the per-record equality check under the account lock. Committed data, legacy-*, resolution and pinned records, and queue/capture/failed/source dependencies are never eligible. In automatic mode only `local-applied` ordinary Start/Stop and coherent hydrates without evidence are offered (index.html:2788). Ordinary Start/Stop reach `local-applied` only after the server ACK, readback and projection.
- Readers: I checked every `.history` and envelope reader in index.html, storage.js and focus-mode.js. time-ack.js has its own envelope. sw.js, workers and the extension do not read the envelope. The ordinary-provisional walk, ping-origin walk, event dedupe (`droppedEventKeys`), `accountingCapturedCommands` (`droppedIds`), focus lease and restore, and legacy capture dedupe never need an archived Start/Stop/hydrate, or they already resolve dropped ids. `AccountingHistoryArchive.read` has no app caller, so the archive is write-only and nothing silently reads less.
- Truthful copy: no "kept safely" or durable claim remains on the page-held or storage-full paths. Page-held status and toasts show the real count from `failedCaptureCount(roomCode)`. "Keep server version" is hidden while captures are page-held.
- beforeunload: it fires only when `failedCaptureCount() > 0` (all owners) and does not return early, so the existing heartbeat-on-unload block still runs. There is no `onJsBeforeUnload` override under android/, so Android WebView and Capacitor proceed without a dialog. It neither blocks nor breaks, and it gives no protection there.
- Path B: the existing `flushFailedCaptures` rewrites the original raw bytes under the original id after readback, deletes the failed copy once, and accepts an identical existing slot. Spec test 2 proves the id, input and `at` are preserved, the receipt appears exactly once after Stop, and the peer tab never sees the page-held fact.
- Hard Rules 4/6/7/8/9: none of the hunks touch `_stopHeartbeat` callers, the heartbeat IIFE, the `doPing` guard or the INIT restore order. There is no schema, rules or config change.

### Findings
- **MAJOR (non-blocking; must be tracked before release, TASK-046/048): capacity is bounded only for the required workload.** Automatic eligibility (index.html:2788) excludes ping, automatic-log, save-entry, retro-*, focus-*, break/away, undo and the other kinds. Those records, plus committed entries, physical records and the separate entry cache, still grow without bound. The perf spec uses only Start → 25 min → Stop with a 30-min interval, so it never exercises pings. My reviewer probe ran the real coordinator over 200 mixed records: 65 Start/Stop/hydrate records were dropped and all 115 non-eligible records stayed. At 80 operations the measured total was about 4.65M of about 5.24M characters. Under real daily use with pings, edits and Focus, the wall is still reachable, just later than before. Decision 45 does not state this explicitly. Action: add the residual to DECISIONS 45 and STATUS, then measure a realistic operation mix in TASK-046.
- MINOR: at persistent real quota, archiving cannot free room for a page-held capture. The cut runs only inside `commitProjection` (accounting-command.js:626). Drain runs `flushFailedCaptures` first (accounting-command.js:801), which throws quota, so nothing commits. Recovery therefore needs space freed outside accounting. Decision 45 acknowledges this only in general terms.
- MINOR: the page-held toast has no throttle (index.html:3446). With a page-held hydrate, `timeAckReconcile` → `hydrateAccounting` → `accountingOutcome(drain)` returns storage-full every 30 s and shows the toast each time. The copy is truthful; this is noise only.
- MINOR: test gaps. The committed tests never exercise the automatic `eligible` predicate or the `minEnvelopeChars` gate. The browser fixture contains only hydrates, and legacy is excluded by the pre-existing base filter. My scratch probe confirms both behave correctly. Spec test 1 (Path A) already passes on 6029be3, so it is a regression guard rather than red/green proof. Test 2 is red only on the count copy.
- MINOR: `retainUnconfirmedCompatibilityCaches` uses history images to recognise stale `ta3-entries` caches. A cache stale past an archived record could be classified as unknown and captured as a legacy record. That is fail-safe (retained, logging paused for review), but it would be a false recovery prompt. It is improbable because the committed value holds current versions.
- NIT: `verifiedByOwner` (index.html:2836) keeps copies of every archived record in page memory after they are dropped. In automatic mode the archive is not warmed (index.html:2909), so each reload re-puts the first batch. Every commit with more than 75 history records reads the full stored envelope for the threshold check (accounting-command.js:544).

### Commands (TMP/TEMP=D:/t; evidence D:/t/rev045/)
- `git diff --quiet 6029be3 HEAD -- tests/zz-perf-profile.spec.js` → identical (blob 8de432f1…). `node scripts/runtime-mirror.mjs --check` → OK (111 files). `git diff --check 6029be3..HEAD` → clean.
- `npx playwright test tests/zz-perf-profile.spec.js --workers=1` → 1 passed (4.4 min).
- Red: scratch worktree at HEAD with accounting-command.js, index.html and their www mirrors restored from 6029be3. `npx playwright test tests/accounting-storage-durability.spec.js --workers=1` → 1 passed, 2 failed: test 2 on the "2 accounting changes are held" copy, and test 3 on `dropped.length` 0. Green on HEAD → 3/3 passed (41.3 s). Scratch worktree removed.
- Accounting browser specs, all `tests/accounting-*.spec.js` except release-artifacts (TASK-046 pins) and the durability spec: 490 passed, 8 failed. All ten mandatory specs passed. 4 failures are in accounting-focus-acceptance-boundary.spec.js, which is the recorded 0/4 boundary ledger (TEST_REPORT TASK-039). The other 4 are in accounting-extension-mv3.spec.js and are environmental. After re-creating `test-results/`, 2/4 passed and the other 2 fail because historical commit 73739e9 is absent from this clone (`git show` fails).
- Accounting node regressions (orphan-recovery, wall-observation, history-cut, storage-full, capability, staged-effects, storage-growth, current-gates, native-projection) → 195/195. `npm test` → exit 0, node 2561 pass / 0 fail / 1 existing skip.
- Reviewer probe D:/t/rev045/probe/eligible.probe.cjs → 2/2: non-eligible kinds are never dropped, and nothing is cut below 3 Mi.
- Review-environment incident (no repo effect): removing the scratch worktree followed its node_modules junction and emptied the shared `task-043-household-my-day/node_modules`. The task-044 and meal-prep worktrees link to it. I restored it with `npm ci --offline --legacy-peer-deps` from the local npm cache (602 packages, lockfile identical, no network). Under the allow-scripts policy the install scripts for protobufjs and sharp did not run. All tests above except the perf, red and green runs were run after the restore.

gate: **approved (held)**. This is red zone: accounting history retention, capture durability and storage-full behaviour. The human merges. There is no auto-merge, push or deploy.

## TASK-046 · Combined-tree qualification (TASK-044 + TASK-045) · 2026-11-26
reviewer: independent Claude review subagent (did not run TASK-046). HEAD fc29b2c (pins 0dc2a07, runtime 120dba5); pre-TASK-045 baseline 6029be3. Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-046/ (my outputs under `review/`, prefixed `rerun-`/`probe-`). The earlier release-bytes, pins and packaged-62 review (`review/VERDICT.md`) is not repeated here.
verdict: **APPROVE**. No blocking finding. The open mandatory intermittent is **PRE-EXISTING** and was reproduced deterministically on the pre-TASK-045 tree. It is a race in the test's reload sync point, not a TASK-045 effect. TASK-045 is **not** sent back for rework. The flake is routed to TASK-047 as a genuine required-CI failure to fix at its root.

### Part A — gate claims checked against raw evidence
- Wider aggregate: I reran `node scripts/ci-test-report.mjs legacy 1107 claude-wider-1.json wider-2.json claude-wider-3.json wider-4.json`. It exited 0: ran 1107, passed 808, 297 known, 2 history-only, **0 outside**, 17 baseline now passing. The output is byte-identical (sorted) to `claude-wider-aggregate-1107.log` (`review/rerun-wider-aggregate-1107.log`). Shards 2 and 4 are Codex's concurrent runs, but they are classifier-clean.
- Household: I reran it on HEAD (`emulators:exec … household-my-day.spec.js --workers=1`, ports 9099/8080 checked free first) and got **11/11 in 44.2 s**, exit 0 (`review/rerun-household-head.{log,json,exit}`). The recorded `claude-household-{head,pre045}.json` stats show 11 expected, 0 unexpected, 0 skipped and 0 flaky each.
- Worker: `claude-worker-test-worktree.log` shows tests 55, pass 55, fail 0, and the exit file shows 0.
- Owner-stall: both `claude-owner-stall-*.json` show 1/1. The two reports differ only in the random stuck-capture op id and the tree path, which supports the environmental (trace-teardown under load) classification.
- Mandatory classification: `mandatory-recheck-1` is 186/0 and `mandatory-3` is 40/0. O1 failed with the same `toMatchObject` assertion in loaded `mandatory-o1-pre-task045` (pre-TASK-045) and `mandatory-2-diagnostic` (HEAD), and passed 12/12 quiet on each tree. Both 490 classifier combinations reproduce as reported: FAIL 489/1 with `claude-mandatory-2`, and PASS 490/490 with `claude-mandatory-2-head-r2`.
- Doc correction (non-blocking; fix in the next TEST_REPORT append): the TASK-046 text says TASK-045 "warms the history archive on coordinator creation by default". That is wrong. index.html:2909 warms only when `historyCut.minEnvelopeChars == null`, which happens only under the explicit `ta3-accounting-flag-history-cut` flag. The default policy sets `minEnvelopeChars` (index.html:2785-2788), so there is no warm-up by default. The TASK-045 review already says this.

### Part B — `accounting-staged-effects.spec.js:1474` Focus terminal Learning frontier (reload → wait for `pomodoroPhase === 'break'`)
- Code analysis of the TASK-045 hunks on this path. None of them can delay or block the restore:
  - beforeunload (index.html:5208-5212) acts only when `failedCaptureCount() > 0`. This test's fault throws on the **envelope** save (`AccountingCommand.BASE` with `effectReceipts`). Only `capture()` intake failures populate `failed` (accounting-command.js:264-270), so the count is 0. The trace has no dialog, and the reload completed normally.
  - Archive warm-up does not run by default (see above).
  - `cutHistory` (accounting-command.js:538-544) now runs on every commit, but it returns at `plain.length <= keep + batch` (50 + 25). That is far above this fresh world's history, so there is no IndexedDB access and no lock.
  - The `hydrateAccounting` change (index.html:3270-3271) adds work only when the page holds captures. `renderTimeAckStatus` adds an O(n) count only.
  - Nothing new awaits on the account lock before `restoreFocusSession`.
- Trace of the failing quiet run (`claude-focus-terminal-trace/`):
  - Reload returned at +427 ms, and the waitForFunction was issued about 46 ms later.
  - The screencast at about +92 ms after load shows the BREAK overlay ("take a breather · 5 min").
  - By +179 ms Focus had ended: the Learning Plans "FOCUS COMPLETE — Did you finish this step?" was showing while the Stop ACK was still held.
  - The page then made only a few `GET rooms/uid_alice.json` reads and stayed idle until the timeout.
- Mechanism (instrumented probe; scratch copies of both trees outside the repo, with only this test patched — `review/probe-patch.py`):
  - The probe logs `pomodoroPhase`, `readyState` and the coordinator's queue/effects/committed-focus on every 1 ms tick and every requestAnimationFrame.
  - On both trees the sequence is the same: `readyState complete` → about 20 ms later `break` → about 90 ms later committed focus `none`, while the `focus-learning-finish` op is still queued (`1/1/break` → `1/1/none` → `0/0/none`). The phase never returns to `break`.
  - **Break window: HEAD median ≈89 ms (81–230, n=20); pre-TASK-045 median ≈88 ms (55–253, n=20).** All 40 probe runs caught the window, about 35 ms after `reload()` returned (`review/probe-phase-{head,pre}.log`).
  - Why the window closes before the ACK: the test's route handler calls `route.fetch()` **before** awaiting `held`. The old page's Stop PATCH therefore reaches the emulator, and only the HTTP response is delayed. The reloaded page reads the authoritative room state through unheld GETs and settles the finish. The test's 'break' wait therefore races that read by tens of milliseconds. The race is lost only when the Node→CDP round trip after `reload()` takes longer than the remaining window, which is plausible late in a 264-test single-worker shard or under load. That fits the history: failures only in full shards (one under load), 0/100 isolated.
  - Deterministic reproduction: the same test with a 200 ms pause between `reload()` and the unchanged waitForFunction **failed 4/4 on HEAD and 4/4 on pre-TASK-045**, with the identical `page.waitForFunction: Test timeout of 30000ms exceeded` (`review/probe-delay200-{head,pre}.log`).
  - The full-shard counts (HEAD 2/5 vs pre-TASK-045 0/3) are not significantly different (hypergeometric P≈0.36). No extra shard runs were needed after the deterministic reproduction.
- Classification: **PRE-EXISTING** test-timing race on a transient UI state. It is not caused by TASK-045, and TASK-045 does not measurably widen it.
- Product note: the app's behavior here is not a time-loss defect. The server already holds the Stop, and the test's later assertions (one entry, timer stopped, original id in history) still apply.

### Carry-forward to TASK-047 (not TASK-046 must-fix)
1. This mandatory test is a real required-CI flake, observed in about 1 of 4 full shard-2 runs. Fix the test's sync point at its root. Either hold the PATCH before it reaches the emulator, so "delayed Stop ACK" is actually delayed server-side (verify the rest of the test still means what it says), or replace the transient `pomodoroPhase === 'break'` wait with a stable restored-state condition. A timeout pad, retry or skip is not acceptable (TASK-047 constraints). Prove it with the 200 ms-pause variant passing and repeated full shard-2 runs.
2. Correct the archive warm-up wording in TEST_REPORT (above).

Scratch trees D:/t/rev/{head,pre} were removed after their node_modules junctions were deleted first. The shared node_modules is intact (404 entries). No repo file changed except this entry and TASK-046's status. Nothing was committed, pushed or deployed.

gate: **approved (held)**. This is red zone: the combined candidate carries TASK-045 accounting retention and capture-durability runtime and refreshed release pins. The human merges, and there is no auto-merge.

---

## TASK-049 review · 2026-11-26 · Life Ledger worker stale-lock takeover race

reviewer: independent Claude review subagent (did not write TASK-049). Range b227889..806854c (fix 015c298, docs 806854c). Scratch trees: D:/t/rev049/{old,new} (`git archive`, no worktree, no node_modules link). My outputs: D:/ChronaSenseQualificationEvidence/20261126-queue/task-049/review/.
verdict: **CHANGES REQUIRED**. The fix closes the TASK-047 interleaving, and every gate reruns green. But the invariant it claims ("at most one holder, even when several contenders race the same stale lock") is still breakable, deterministically, through an empty lock generation. TASK-049 goes back to `status: codex`.

### Must-fix
1. **Byte identity is not generation identity for an empty (or not-yet-written) lock, so two workers can hold the lock at once.** Locations: `scripts/life-ledger-sync-worker.mjs:197-217` (`judgeLockFile`), `:238-245` (byte-only re-check under the claim) and `:183-192` (`tryCreateLockFile`: the file exists, empty, between `open('wx')` and `writeFile`). DECISIONS #46 argues that "every lock and claim payload carries a random nonce, so two generations never share bytes or a claim name". That holds only once the payload is written. Every empty generation has bytes `""` and the same claim `<lock>.claim-<sha256("")>`.
   - Scenario: L is empty and its mtime is at least 30 min old. That happens when a worker was killed or crashed between `wx` and the write, or when the write failed. `tryCreateLockFile` leaves the empty file behind on a write error.
     1. D reads `""`, stats it as aged, and judges it stale. D then stalls after its `stat`.
     2. B breaks L, runs and releases.
     3. X opens a new L with `wx`. The file is still empty because X has not written yet.
     4. D takes the now-free claim, re-reads L, finds `"" === judged.raw`, and renames X's live lock to a tombstone. D creates its own lock and proceeds.
     5. X writes into its now-unlinked handle and also proceeds.
     6. Both are inside the lock. X's later `releaseLock` also deletes D's lock.
   - The same ABA works one level up on an aged empty claim file.
   - Reproduced: `review/probe-empty-generation-aba.mjs` (test-side fs wrapping only, gates on D's first `stat`) against 806854c printed **5/5 "VIOLATION: two holders at once"** (`review/probe-empty-generation-aba.log`). Pausing D after its `readFile` instead happens to be saved, because the later `stat` reads X's fresh mtime. That is luck of ordering, not design: `judgeLockFile` judges bytes from one file and mtime from whatever file is there later.
   - Production likelihood is low: the scheduler uses `IgnoreNew`, and the race needs three runs plus a crashed empty lock. But it is exactly the class of race the task's objective rules out, and the DECISIONS #46 proof is wrong as written.
   - Required: bind the judged generation to the file, not only its bytes. Choose one of the two approaches below, or another one that closes the race:
     - (a) Read bytes and identity from **one open handle** (`fh.stat()` + `fh.readFile()`; ino + birthtimeMs + size). Under the claim, re-open, then require the same identity and the same bytes, and re-judge staleness before the rename.
     - (b) Make a lock appear only with its full payload. Write a unique tmp, `fs.link(tmp, lock)` (EEXIST if held), then rm the tmp. A live generation is then never empty or partial, so it can never equal a crashed one's bytes.
   - Add a deterministic regression for this interleaving. It must be red on 806854c and green after the fix, with test-side injection only. Correct the DECISIONS #46 argument to match. Keep everything else.

### Checked and fine (non-blocking notes)
- **Interleavings, 2-3 contenders (non-empty generations).** Each case below behaves correctly:
  - Fresh lock with a live pid: never claimed.
  - Dead-pid lock: exactly one claimant removes it. A late claimant re-reads and gets ENOENT or different bytes, and backs off. This is the TASK-047 case, now covered by the red-to-green regression.
  - Claimant crashes before the removal: its claim is judged dead and broken through `claim.claim-*`.
  - Claimant crashes after the removal: L is created directly. The orphan claim is never consulted again.
  - Nested dead claims: recovered (new test 2).
  - Release racing a takeover: not reachable, because a live holder's lock is never stale.
  - Windows: rename of a file open with FILE_SHARE_DELETE is allowed, and the tombstone frees the name. A non-ENOENT read, rename or rm error (AV handle, delete-pending) now throws before any lock is held: the process exits non-zero, leaves nothing behind, and the next cycle retries. That is not a wedge. Direct `rm` in `releaseLock` is pre-existing.
- **Recursion** grows a level only per dead breaker. The filename component grows by 23 chars per level, so it hits ENAMETOOLONG at about 10 nested dead breakers. That would throw, not wedge, and is theoretical.
- **30-minute mtime ageing (behavior change).** A legitimate just-created lock is never misjudged by mtime: it would need a clock skew of 30 min or more inside a microsecond window. A crashed empty lock now costs about 2 skipped cycles (scheduler 15 min, `IgnoreNew`, 5-min limit). Skipped runs return at `:415-417` before writing any run log or outbox status, so the UI shows the last status. That is acceptable. Optional: have `tryCreateLockFile` remove its own file when the write fails. Approach (b) above makes this moot.
- **Leftovers.**
  - Orphan `.claim-*` files are inert, except the shared empty-generation claim name (must-fix 1).
  - Retention never prunes them, but neither retention nor tmp-cleanup can delete a live lock or claim: tmp-cleanup touches only its two fixed `.tmp` names, and `LOCK_TOMBSTONE_RE` matches only `.stale-*`.
  - Claim tombstones use the lock prefix, so retention prunes them.
  - `isBackupsRootLockLive()` (`:266-275`) calls an unparsable lock not live, while the worker holds it for 30 min. The only effect is that tmp-cleanup may delete its two fixed `.tmp` names while a lock is empty or corrupt. No live writer can be writing them then. That is harmless, and it was out of scope.
- PID reuse and cross-host pid checks are pre-existing and outside this task.

### Reruns (mine)
- Red/green: the new test file against b227889's worker ran **18 pass / 3 fail**. The regression failed with `a late contender with a stale verdict must back off, not also proceed` (false !== true). Against 806854c it ran **21/21**.
- Existing tests unchanged: the numstat is +155/-0. The b227889 blob is a byte-identical prefix of the 806854c blob (26,561 bytes, LF; the 27,126 in CHANGELOG is the CRLF checkout). The worker has no test hooks: the injection wraps `fs.readFile` on the shared `node:fs/promises` object, test-side only.
- Loop: **150/150** consecutive `node --test scripts/life-ledger-sync-worker.test.js` runs, 21/21 each, 0 failures (`review/rerun-loop-150.log`). The implementer's `loop-200.log` shows 0/200.
- Siblings: chaos 11, health 13, intervention-latch-recovery 5, restore 15, retention 13, tmp-cleanup 7, worker 21, all exit 0 (`review/rerun-siblings.summary`).
- `npm test` (TMP=TEMP=D:/t): exit 0. Node runner 2,564 passed, 0 failed. Custom 455/455 (`review/rerun-npm-test.{log,exit}`).
- `npm run lint`: exit 0, 0 errors, 172 warnings (baseline).
- Scope: only the seven files TASK-049 lists changed.

No code or test changed. Nothing was committed, pushed, merged or deployed. The scheduler installer and `--apply` were not run. D:/t/rev047 was not touched.

gate: **codex (rework)**. When it is approved, it lands as `approved` (held): this queue disallows `done`.

### TASK-047 - Focus terminal Stop test fix 3d8c9f9 + required-CI reproduction (November 26, 2026)
verdict: APPROVE WITH NOTES (independent same-provider reviewer, scratch worktree at 3d8c9f9; not Guardian).
verified: original assertions unchanged, 4 added (tests/accounting-staged-effects.spec.js:1506-1512); old test was vacuous
  (page already idle in 8/8 instrumented pre-fix runs), fixed test holds `break` 16/16; exactly one Stop reaches the server
  before and after the fix (no hidden duplicate delivery; app uses no keepalive/sendBeacon). No timeout/retry/skip/config or
  runtime change in 8e8ece9..c18bb2a. Reruns: 200 ms-pause variant 16/16; full spec 260/260; mandatory shard 2 264/264 x2,
  0 flaky. TASK-047 quiet/ evidence set uncontaminated; unit/lock-race/packaged/worker/wider numbers match raw logs.
notes (non-blocking): N1 no focus-learning-finish case for "server applied Stop, reply lost across reload" (same path covered
  at :1735/:1198/:2223; optional follow-up). N2 original/reloaded split uses a `reloaded` flag, not request origin
  (theoretical). N3 TEST_REPORT "4/4 without the pause" has no raw log (covered by reruns). N4 hosted CI not run; unit job
  blocked on TASK-049 lock race.
evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-047/review/VERDICT.md
risk gate: test-only but accounting/Focus coverage → `approved` (held with the candidate), once TASK-049 lands and the unit
  job is re-run.

---

## TASK-049 review round 2 · 2026-11-26 · lock/claim published by hard link; removal checks file identity

reviewer: independent Claude review subagent (did not write TASK-049). Range cd2032f..50d909b (fix 14aeefc, docs 50d909b). Scratch: D:/t/rev049b/{old,new} (`git archive 50d909b`; old = 806854c worker; no node_modules link; removed afterwards). My outputs: D:/ChronaSenseQualificationEvidence/20261126-queue/task-049/review2/.
verdict: **APPROVE**. Must-fix 1 from round 1 is closed, including the claim-level variant and the mixed-file bytes/mtime problem. I found no two-holder interleaving.

### Round-1 must-fix: closed
- **Rule 1, publication** (`scripts/life-ledger-sync-worker.mjs:207-227`). The payload goes to a unique `.stale-*` temp, then `fs.link()` makes the name appear. EEXIST means the name is held. A lock or claim this worker creates is therefore never empty or partial, and every one carries a nonce. The round-1 attack needs a live generation whose bytes equal a crashed one's, and that can no longer happen.
- **Rule 2, judgment** (`:233-265`). Bytes, mtime and `dev:ino:birthtimeNs` come from one handle, using bigint stats. If a read by name disagrees with the handle read, the file is treated as live.
- **Rule 3, removal** (`:277-288`). Under the claim, the file is re-read through a handle. It is renamed only if the identity and the bytes are the same as what was judged and it is still stale.
- Both round-2 regressions reproduce my round-1 interleavings with test-only gates. They are red on the 806854c worker and green on 50d909b (below).

### Interleavings checked (2-3 contenders), all exclusive
- **Name lifetime.** Only two things remove L: its holder's release, and the holder of claim(sha(bytes of L)). An inode occupies L for one continuous interval, because L is only ever filled by `link()` of a fresh temp. So once a claimant has re-checked L under its claim, L cannot change before its rename.
- **Different-generation claimants** (C(G1) and C(G2) held at once). Each re-reads L, and only the one whose generation is actually at L removes it.
- **Legacy or foreign empty files.** They share bytes and a claim name, and identity separates them.
- **Crash points:**
  - Temp written, no link yet: temp left behind; retention prunes it after its age threshold.
  - Linked, temp not yet removed: an extra link to a dead holder's inode. Retention unlinks only that name, and the identity of L is unchanged.
  - Renamed to a tombstone, not yet removed: the tombstone is pruned.
  - Removed, before the new publish: an inert orphan claim.
  - Holding a claim before the removal: the claim's pid is dead, so the claim is broken through `claim.claim-*`.
- **Release racing a takeover.** A live holder's lock is never judged stale. If L vanishes or changes during judgment, the contender only skips.
- **Nested claims.** A replaced claim fails the identity check, and the late contender backs off.
- **The claim's own `finally` removal.** It removes by name, but only the live claimant ever holds that name.
- **Retention timing.** Retention prunes `.stale-*` only once it is older than `staleLockMinutes` (`life-ledger-sync-retention.mjs:220-233`). It cannot delete an in-flight temp.

### Windows / filesystem facts (probed on this machine, Node v24.19.0; `review2/linkprobe.mjs`, `review2/delpend.mjs`)
- `fs.link` works on D: (NTFS), C:, and inside C:\Users\…\OneDrive. A second link gives EEXIST. After link and temp removal, the identity at L equals the temp's identity.
- When a deleted name is re-created at once, NTFS reuses the same MFT record and bumps the sequence (ino Δ = 2^48), and tunneling gives the new file **the same birthtime**. Identity therefore rests on the sequence-bearing `ino`, not on birthtime.
- On D:, `ino` is above 2^53 (`Number.isSafeInteger` = false without bigint), so `stat({ bigint: true })` is necessary, and the code uses it.
- The holder's `rm(L)`, while a contender has L open, frees the name immediately (POSIX delete semantics), and a following `link()` succeeds. A delete-pending EPERM therefore does not get mislabelled as `lock_unsupported_filesystem` here.
- Wedge and recursion: an identity mismatch only makes a contender back off, and the identity of a given file is stable. Recursion grows only per dead breaker, as in round 1. Re-judging staleness under the claim is correct.

### Non-blocking notes
1. **Owner-facing: `lock_unsupported_filesystem`.**
   - The scheduler has never been registered (docs/PHASE10), so no existing setup breaks.
   - The default and example `backupsRoot` (`Desktop\Second-Brain-Backups\life-ledger-sync`) is NTFS here. A OneDrive-redirected Desktop also works, as probed.
   - The risk applies only if the owner puts `backupsRoot` on exFAT/FAT (USB) or on a NAS/SMB share without link support. In that case every cycle exits 1 before taking the lock and writes no status. Task Scheduler's LastTaskResult shows the failure, as for other lock errors.
   - `EPERM` is mapped to "unsupported", so a genuine ACL denial on `link()` would get a misleading message. That is unlikely, because the temp write in the same directory has already succeeded.
2. **DECISIONS #46 wording.**
   - Birthtime adds nothing on NTFS, because of tunneling. NTFS uniqueness comes from the `ino` sequence number.
   - "POSIX reuse would need an identical birthtime" does not hold on filesystems with no btime. This matters only for legacy or foreign empty files.
3. **CODEMAP lock sentence.** It still says "an unparsable one (including a lock still being written)". After rule 1 no lock is ever being written, so the phrase is stale.
4. **Known residue (unchanged).** Orphan `.claim-*` files are not pruned, and `isBackupsRootLockLive()` is out of scope.

### Reruns (mine)
- Red/green: the 50d909b test file with the 806854c worker gives **21 pass / 3 fail**: "two workers were inside the lock at once (D skipped:false, X skipped:false)", "D removed X's live claim", and the no-hard-links test. With the 50d909b worker it gives **24/24** (`red-on-806854c-worker.log`, `green-50d909b.log`).
- Existing tests unchanged: the cd2032f blob (35,499 bytes) is a byte-identical prefix of the 50d909b blob, numstat +216/-0. The worker has no test hooks; the injection wraps `node:fs/promises` test-side only.
- Loop: **150/150** consecutive `node --test scripts/life-ledger-sync-worker.test.js` runs, 24/24 each, 0 failures (`rerun-loop-150.log`).
- Siblings: chaos 11, health 13, intervention-latch-recovery 5, restore 15, retention 13, tmp-cleanup 7, worker 24, all exit 0 (`rerun-siblings.summary`).
- `npm test` (TMP=TEMP=D:/t): exit 0. Node runner 2,567 passed, 0 failed, 1 existing skip. Custom 455/455.
- `npm run lint`: exit 0, 0 errors, 172 warnings (baseline).
- Scope: only the seven TASK-049 files changed.

No code or test changed. Nothing was committed, pushed, merged or deployed. The scheduler installer and `--apply` were not run. The scratch tree has been removed, and it never held a node_modules link.

gate: **approved (held)**. The queue disallows `done`, and this is the lock that guards vault writes. The human merges it with the candidate.

---

## TASK-048 review · 2026-11-26 · Release packet docs/RELEASE_PACKET_QUEUE_20261126.md (HEAD e79f540)

reviewer: independent Claude review subagent (did not write the packet). Read-only except the trivial packet fixes listed below, this entry and TASK-048's status. Evidence root `D:/ChronaSenseQualificationEvidence/20261126-queue/`. Nothing was committed, pushed, merged or deployed; the §4b push was **not** run.
verdict: **CHANGES REQUIRED** (small, docs-only). Every numeric gate and verdict claim traced to raw evidence and held, apart from the trivial errors I fixed. Five items must change before the owner can approve in one pass: the push sequence, device-profile safety, a contradiction in the storage option B, an evidence caveat that was left out, and a stale UNVERIFIED line in TASKS.

### Checked against raw evidence (52 claims; all confirmed unless listed under Fixed / Must-fix)
- **Artifacts.** I re-hashed both files with `sha256sum`. APK = `f99b5a80…8dd6`, 5,967,177 bytes. `release-manifest.json` = `74ade476…505b`. Manifest fields: commit 120dba5, web tree `bf81c9e5…` with 111 files, bundle tree `6c73eb28…`, rules `93f0a774…`, apkSha256/apkBytes match. The rules sha256 from `git show 0ff39ec:firebase.rules.json` equals `93f0a774…`, so the rules are unchanged from main. `packaged-pins-r2.log` shows web, android and rules OK. Signer: v2 only, 1 signer, CN=Android Debug, SHA-1 `d2458c8b…1913` (in both `apk-signature.log` and `review/apksigner.log`). Badging: `com.timeaudit.app`, sdk 24, target/compile 36.
- **Gate 1.** In `unit-rerun-9db0bf5`, `head.txt` = 9db0bf5. Exits are 0,0,0. The summed `ℹ` lines give 2,567 pass / 0 fail / 1 skip in each run; custom is 455/455 ×3.
- **Gate 1a.** mirror, lint, rules-builder and functions-shared all exit 0. Lint: 0 errors, 172 warnings. **Gate 15:** mirror OK with 111 files.
- **Gate 1b.** `gates.meta` HEAD = 3d8c9f9. `npm-test` exit 1 on the `Finding 3` assertion at life-ledger-sync-worker.test.js:340 (actual 2 vs expected 1). r2 and r3 exit 0.
- **Gate 2.** The quiet `mandatory-required-490-r1..r5` runs are all "ran 490, passed 490", exit 0. Shard JSON: 186, 264 ×5 and 40 expected; 0 unexpected, 0 flaky, 0 skipped. `run.meta` HEAD = 3d8c9f9 with the quiet checks.
- **Gate 2a.** `claude-mandatory-required-490.log` shows 489/1 on the Focus terminal Learning frontier test. The r2 run is 490/490.
- **Gate 3.** `wider-aggregate` exit 0: 1107 run, 808 passed, 297 known, 2 history-only, 0 outside the baseline, 17 now passing. Each shard used `--workers=1`. `zz-perf-profile` passed in shard 4.
- **Gate 4.** Household 11/11 at 45.2 s (head), 42.3 s (pre-TASK-045) and 44.2 s (reviewer rerun), all exit 0.
- **Gates 5 and 5a.** 62 passed; JSON 62 expected / 0 unexpected; 31 web + 31 android titles; classifier PASS. The reviewer rerun is 62/62. The release dir is release-02 (from `run-gates.sh:6,44`; `packaged.command.txt` omits the env var).
- **Gate 6.** Standalone 1/1 in 8.2 min. E=2489. The `PERF_OPS` default is `0,40`, which gives checkpoints opsBefore 0 and 80. Blob `8de432f1` is identical at 0ff39ec, 120dba5 and HEAD. TASK-045 perf: 1 passed (5.4 min). Reviewer: 1 passed (4.4 min), in `rev045/perf.log`.
- **Gate 7.** red: 2 failed / 1 passed. green 3/3, final 3/3, TASK-046 3/3, reviewer 3/3. c2b6f95→120dba5 changes only DECISIONS, REVIEW and TASKS.
- **Gate 8.** `accounting-unit.log`: 195/195.
- **Gate 9.** `mixed-projection.json`: 122,276 chars/day from day 2; 6.926 and 7.033 days; peak 5,144,900; `ta3-entries` errors 9 on day 0 and 29 on day 1, none afterwards. `diagnosis.log`: entries 1,421,345, physicalEntries 1,443,811, failed `ta3-entries` writes of 1,421,345.
- **Gate 10.** rules-suites 142/142, fences 23/23, mutation 43/43. Tombstone required 3/3 with 4 superseded; reliability with 5 superseded. All exits 0.
- **Gate 11.** `loop-200.log`: 200 runs of 24/24, 0 failed. Reviewer 150/150. Red on the 806854c worker: 21/3 (both copies). Green on 50d909b: 24/0. Siblings all rc 0. Round-1 probe: 5× VIOLATION.
- **Gate 12.** worker 55/55; wrangler dry-run bundle exits clean.
- **Gates 13 and 14.** `independent-apk-raw-blobs` exit 0. `indep-bytes.json`: web disk = blobs = manifest, 111 files, `apkDiffFromBlobs` [], 2 extra cordova files, `serverUrl` null, bundle tree reproduced.
- **§2.1 verdicts.** These match REVIEW.md, the TASK-046 and TASK-047 `VERDICT.md` files, `review2/` and TEST_REPORT:3315-3340 (TASK-041 cycle-2 APPROVE, "not release authorization"). The TASK-041 `probe.log` and TASK-044 `mirror.log` / `npm-test-longtmp.log` exist. `npm-test.log` has 23 node failures on the short TMP; `longtmp` has 0.
- **Candidate integrity.** `git diff --name-only 120dba5 HEAD` lists ci.yml, 8 root `.md` docs, docs/ and planning/ `.md` files, `scripts/life-ledger-sync-worker{.mjs,.test.js}` and `tests/accounting-staged-effects.spec.js`. It touches no www/, root runtime JS/HTML/CSS, capacitor.config.json, firebase.json, firebase.rules.json, functions/ or workers/. The built APK and web bundle therefore represent HEAD's runtime. `git log 0ff39ec..HEAD` has 29 commits: the packet's 27 (identical, in order) plus ff51ad3 and e79f540. `da5c4d4..HEAD` touches only STATUS.md, TASKS.md, the packet and planning/PROPOSALS.md, which all pass the packet's docs-only guard. merge-base = 0ff39ec. `git ls-remote` (read-only): main = 0ff39ec, and no `release/queue-20261126-rc` exists.
- **Push safety.** `branch.task-044-durability-integration.{remote=origin, merge=refs/heads/main}` is confirmed, so the warning against a bare push is correct. Both push commands use explicit refspecs to the new `refs/heads/release/queue-20261126-rc`, never main. ci.yml runs on `release/**` and has no deploy or secret step (the Worker job uses `--dry-run`).
- **Deploy and rollback mechanics.** `sync.bat --check` wraps `runtime-mirror.mjs --check`. `deploy-release.ps1` refuses main and needs `-Confirm`. Hosted CI uses Node 22 on ubuntu-latest (ci.yml:46-52). The wider job uses Playwright's default worker count (`ci-run-wider.mjs` passes no `--workers`). TEST_REPORT:3456 cites the 0ff39ec hosted runs 45722193000 and 45118304375 failing the required profile.
- **§1.2 strings and DECISIONS.** The §5 UI strings exist in index.html and household-my-day.js. DECISIONS #44 (paused until reload or sign-in) and #45 (forced close loses page-held; known limit) match the packet.

### Fixed in the packet (trivial factual errors)
1. §1.2: TASK-041 `accounting-command.js` "+58 lines" → **+56/−2** (git numstat for b18cc52).
2. §1.2: TASK-045 "+12 lines" / index.html "+75/−48" → **+10/−2** / **+53/−22** (numstat for c2b6f95; also the 0ff39ec..HEAD index.html total).
3. §2 preamble: "Every gate below ran on 3d8c9f9 or 9db0bf5" was false, because the table's own Tree column includes c2b6f95, 120dba5, fc29b2c and 50d909b. It now lists every tree and states that each one has the da5c4d4 runtime, which I verified.
4. Gate 6 evidence path: `preserved-scratch/rev045/perf-out` holds only `.last-run.json`, so it now points to `rev045/perf.log` (1 passed, 4.4 min).
5. Gate 5 evidence: added `$E/task-047/run-gates.sh`, which binds `CHRONASENSE_RELEASE_DIR` to release-02.
6. §4(d)7: "W1/W5" pointed to a nonexistent W5. It now reads W1–W3.
7. §5.3 S2: "one of two outcomes" introduced three bullets. It now says three.
8. §3.9: "the archive has no app reader" was attributed to DECISIONS #45. The finding comes from the TASK-045 review, so the attribution now says so.

### Must-fix (docs only; then re-review)
1. **§4(b) push order.** The code block runs `rev-parse` and then pushes the branch ref. The diff guard comes only afterwards, in the bullets. Copying the block therefore pushes before the guard has run, and it pushes whatever the ref points to at that moment, not the SHA that was checked. Required order: (1) `rev-parse` and note the SHA; (2) run `git diff --name-only da5c4d4… <SHA>`, which must list only `.md` files under the root, docs/ or planning/, and stop otherwise; (3) `git push origin <SHA>:refs/heads/release/queue-20261126-rc`. Keep the exact-`da5c4d4` alternative.
2. **§5.0 and P1: a separate Android user profile is not isolation.** `adb install` installs for all users by default, and APK code is shared across profiles. A real-data `com.timeaudit.app` in any profile is either updated in place (same key) or blocks the install (different key). Required changes:
   - Change "on that device or user" to "in **any** user profile on that device".
   - Add an explicit pre-check before P1: `adb shell pm list users`, then `adb shell pm list packages --user <id> com.timeaudit.app` for each user. The expected result is empty. Otherwise STOP.
   - Either drop the profile option or require `adb install --user <testUserId>` and only when no other profile has the package.
3. **§3.1 contradicts itself on the copies.** The "Entries are stored three times" bullet names committed + physical + the `ta3-entries` cache. Option (B) instead says three copies *in the envelope* (committed + physical + the first hydrate frame), with `ta3-entries` as a fourth copy that "already fails at quota". `mixed-projection.json` supports only the first reading in steady state. The 1.44M hydrate group is gone from the envelope at the day-2 cut (envelope 4,541,238 → 3,208,659; groups `{}`), and the ~1.43M `ta3-entries` cache then fits (non-envelope 4.7K → 1.43M, no errors). The hydrate frame is the third envelope copy and the cache fails only before the first cut. Make (B) consistent with that bullet and with §4(a) B. PROPOSALS "Storage headroom after TASK-045" has the same sentence and needs the same correction. This matters because it is the text the owner decides on.
4. **§3.1 "No accounting write failed" is overstated.** The error counts come from a rolling window of the last 400 writes, so `{}` on days 2–6 means none *in that window*. The TASK-046 VERDICT lists this as a required limitation, and TEST_REPORT:3604 carries it. Add it.
5. **TASKS.md TASK-048 `result` is stale.** It still lists "option B of the storage decision is not recorded in repo docs" as UNVERIFIED, but e79f540 recorded A and B in PROPOSALS. Update it.

### Non-blocking (recommend adding one line each)
- The 297 known-baseline wider failures are pre-existing and also failing on main. They include time-loss-shaped scenarios, for example daily-use-reliability F-1, F-2 and F-3 ("in an OFFLINE session … must not lose the session"). This release neither fixes nor worsens them. Given north-star #3, the owner should see that in §3.
- Every local gate after the TASK-045 review ran on a shared node_modules restored with `npm ci --offline`, with the protobufjs and sharp install scripts skipped (REVIEW TASK-045 incident). Hosted `npm ci` (§3.5) is the check for this. Name it there.
- §5 cleanup: also unregister the localhost:8000 service worker and clear that origin's site data on the phone.
- §2.1 TASK-046: its VERDICT.md carried a blocking documentation finding, F1, which was later resolved in TEST_REPORT. Mention it for completeness.

### Risks section and UNVERIFIED list
§3 is otherwise unsoftened and accurate on every point I checked:
- about 7 day-equivalents of headroom, NOT storage-safe;
- the remaining unbounded kinds;
- loss of page-held captures on forced close;
- no APK unload dialog;
- the at-wall MINOR;
- `lock_unsupported_filesystem` and the EPERM caveat;
- hosted CI not run, Node 24 vs 22, one worker vs the default;
- the rollback target is worse;
- downgrade UNVERIFIED;
- native Google sign-in UNVERIFIED;
- TASK-047 N1–N4;
- the TASK-045 MAJOR, 4 MINOR and NIT.

Of the TASK-041 reviewer notes, only the equal-time sort note is not carried, and it was closed with a test. The UNVERIFIED list is complete apart from must-fix 4.

gate: **codex (rework)**. Must-fixes 1–5 are docs-only. When fixed and re-reviewed, this packet lands as `approved` (held), not `done`: it carries release authority over red-zone runtime and the push/merge/deploy steps, so the human acts.

---

## TASK-048 review round 2 · 2026-11-26 · Release packet docs/RELEASE_PACKET_QUEUE_20261126.md (HEAD ca723fa)

reviewer: independent Claude re-review subagent. I did not write the packet or the ca723fa fixes. I changed only the three trivial wording fixes listed below, this entry and TASK-048's `status:`. Nothing was committed, pushed, merged or deployed, and the §4b push was **not** run.
verdict: **APPROVE**. All 5 round-1 must-fixes and all 4 non-blocking additions are in, and each one checks out against git or raw evidence. I found no regression in the rest of the packet.

### Round-1 must-fixes
1. **§4(b) push order: fixed.** There are three numbered steps: `rev-parse` of the branch, then the docs-only guard (the output must list only `.md` files, otherwise stop), then `push origin <printed SHA>:refs/heads/release/queue-20261126-rc`. The push uses the SHA, not the branch name. The exact-`da5c4d4` alternative is kept. No bare `git push` appears anywhere; the only other pushes are the §4(d)/(e) `git push origin main` steps, which are the intended deploy and rollback. **I ran the guard myself:** `git diff --name-only da5c4d493af5908cd2c7e27547eba0519b3e149f HEAD` at ca723fa lists only `REVIEW.md`, `STATUS.md`, `TASKS.md`, `docs/RELEASE_PACKET_QUEUE_20261126.md` and `planning/PROPOSALS.md`, so it is `.md` only. `git show --stat ca723fa` touches only REVIEW.md, TASKS.md, the packet and PROPOSALS. The untracked `review-artifacts/` folder is not committed and does not reach the push.
2. **§5.0 / P0 / P1 device isolation: fixed.** A separate Android user profile is now explicitly *not* isolation, with the reasons (install for all users, shared code, update in place or key block). The rule is now: STOP if the package is installed in any profile. The new P0 runs `pm list users` and then `pm list packages --user <id> com.timeaudit.app` for every user, expects every listing to be empty, and says to STOP on any hit. The profile option was dropped, which round 1 allowed as one of its two alternatives.
3. **Storage-copy description: fixed and consistent.** I checked it against `task-046/mixed-projection.json`:
   - Day 0 envelope is 4,307,364 characters, and the `hydrate-accounting` group holds 1,443,950 (the first hydrate frame, ~1.44M ✓).
   - Day 1 envelope is **4,541,238** and day 2 is **3,208,659** ✓. On day 2, hydrate-accounting drops from 1,493,964 to 48,579.
   - Non-envelope storage (`chars` − `envelopeChars`) goes from 4,300 / 4,727 to 1,431,870 on day 2, and is 1,446,210 by day 6. So the cache fits only after the cut ✓.
   - `ta3-entries:uid_X` errors are 9 and then 29, with `{}` from day 2 ✓.
   - §3.1, §3.1 "Owner decision" and §4(a) B all describe the steady state as envelope committed + envelope physical + the `ta3-entries` cache, with the hydrate frame as an extra envelope copy before the first cut.
   - The PROPOSALS source paragraph matches. **Its Option B bullet did not:** it still said "three full copies … in the localStorage envelope (e.g. move committed/physical views or the initial hydrate frame …)". I fixed it as trivial fix 3 below.
4. **400-write window: fixed.** §3.1 now says no accounting write failure appeared *in the probe's error window*, and that the window covers only the last 400 writes. This matches TASK-046 `VERDICT.md`:91 and TEST_REPORT:3604. TASKS.md also lists it as a scoped claim.
5. **TASKS.md TASK-048 result: fixed.** The "option B … not recorded" line is removed. The 400-write scope and a round-1 note were added.

### Non-blocking additions
All four are present:
- the 297 known failures, including the OFFLINE F-1/F-2/F-3 scenarios in §3.1. The F-1 quote matches the title in the wider log: "…in an OFFLINE session -> "accidental" must not lose the session";
- the `npm ci --offline` note in §3.5;
- phone cleanup in §5.5a: SW, site data, `adb reverse --remove`, stop the server, and uninstall only on the dedicated device;
- TASK-046 F1 in §2.1.

### The rest of the ca723fa diff
I re-checked the other new facts:
- **Line counts.** `git show --numstat`: b18cc52 is 56/2, c2b6f95 is 10/2 and 53/22. The 0ff39ec..da5c4d4 totals are 66/4 and 53/22 ✓.
- **Gate trees.** c2b6f95→120dba5 changes only DECISIONS, REVIEW and TASKS. 120dba5→fc29b2c changes only ci.yml and docs. fc29b2c→3d8c9f9 changes a test spec plus docs. 3d8c9f9→50d909b changes the worker and its test plus docs. 50d909b→9db0bf5 and 9db0bf5→da5c4d4 change docs only. So "same runtime as da5c4d4" and "only non-doc changes after 3d8c9f9 are the Life Ledger worker and its test" are true.
- **Evidence paths.** `preserved-scratch/rev045/perf.log` exists. `task-047/run-gates.sh:6` has `REL=…/task-046/release-02`.
- **Step references.** W1–W3 exist in §5. S2 lists three outcomes.

### Trivial fixes I made (uncommitted, docs only)
1. **§2.1 TASK-046.** The packet described F1 as "on the capacity wording". F1 (`VERDICT.md`:82) is actually about the unreported day 0–1 `ta3-entries` write failures. Reworded to say that.
2. **§3.1 known failures citation.** It now cites both the `$E/task-046` and `$E/task-047/wider` classifiers. It also cites "unchanged on prior production main b0bbc6f per TEST_REPORT TASK-043", which is the evidence for "also fail on live main" (b0bbc6f is an ancestor of 0ff39ec).
3. **`planning/PROPOSALS.md` Option B.** Changed to "three full copies of entries in localStorage (steady state: envelope committed + envelope physical + the `ta3-entries` cache; …)", which matches the packet's §4(a) B.

After these fixes the guard still lists only `.md` files.

### Remaining non-blocking notes (no action required)
- §3.1 gives the cache as "~1.42-1.43M". In the probe the non-envelope storage grows from 1.43M to 1.45M by day 6. That is approximate and fine.
- P0 does not catch a package that was uninstalled with `-k` (data kept, which `pm list packages -u` would show). This is an unlikely edge case on a dedicated device.

gate: **approved (held)**. The packet carries release authority over red-zone runtime (entry storage, accounting, crash recovery) and the push, merge and deploy steps. Only the owner acts: hosted CI (§4b), the storage decision (§4a), the device kit (§5), then the merge and deploy (§4d). The trivial fixes above still need to be committed before step 1 of §4(b).

## TASK-050 · Option A: archive every settled accounting history kind · 2026-11-27

reviewer: independent Claude review subagent. I did not write TASK-050. Reviewed runtime 70986e0, docs 681870b, coordinator section 0744ea2 and implementer addendum 934a8ed; base 98b32b4. HEAD at review: 8d8c693 (the Option B plan is docs only). My reruns and logs are in `D:/ChronaSenseQualificationEvidence/20261126-queue/task-050-review/` (`run.meta`, `run-review.sh`). I changed only this entry and TASK-050's `status:`. Nothing was committed, pushed, merged or deployed.
verdict: **APPROVE**. Nothing blocks approval. I found no case where archiving removes a record that a pending, unknown, held or unfiled op, a cache witness, Undo, Focus, crash recovery or the legacy path still needs, and the at-wall cut drops only verified copies. The ≥30 day-equivalent target is met by the estimator that does not depend on sawtooth phase (see Capacity). The da5c4d4-shape stall is pre-existing and is not made worse; it is not reachable from live 0ff39ec as dumped, but the candidate itself can reach the same stall (see Migration).

### 1. Per-kind audit (Decision 47)
- **Kinds checked against the code.** These are all the history kinds the code creates:
  - 30 names from `stageAccountingChange` and 6 from `stageAccountingObservation`;
  - `focus-end-work` and `focus-end-break`, from `captureFocusObservation`;
  - the ordinary `start-timer`, `stop-and-log` and `recovery` (a resume);
  - `ordinary-heartbeat` (intake only; it becomes `provisionalObserved` and never a history record);
  - `native-usage`, `hydrate-accounting`, `legacy-time-ack`, `legacy-accounting-caches` and `checkpoint`.

  Decision 47's table and exclusions cover every one. No kind is missing, and none is wrongly marked settled. Settled means `local-applied`, or `coalesced` with an `aliasOf`, and no `evidence`. Conflict, unknown, captured and `inspection-unconfirmed` records are never offered.
- **Readers checked against the protections:**

  | Reader | What protects its records | Result |
  |---|---|---|
  | `ordinaryProvisionalState` and `prepareOrdinaryAccounting` (the latter has no `resolveDropped`) | Direct pin plus whole-chain closure | The expired-resume lineage case shows the closure is needed (mutant M1 fails it). |
  | `materializeNativeAccountingPing` | Rule 2 | |
  | `focusSourceLease` and `restoreFocusProducer` | Their parent is the timer writer (a coordinator pin plus the rule 1 root) or a pending op | |
  | The `waitingLearning` receipt lookup | Receipt pin | |
  | `phoneUsageSources` | Newest-per-device pin | |
  | `accountingExistingEvent` | Settled history is checked before dropped keys, so rule 3 is harmless | Unchanged behaviour |
  | `retainUnconfirmedCompatibilityCaches` | Rule 4, which uses the same helper and compares against the actual cache at cut time | |
  | Legacy dedupe and the storage.js cache-preservation check | `legacy-*` is excluded | |
  | Undo | `accountingAcceptedUndo` is self-contained | |
  | Crash recovery | Reads the committed frame; `transferOrdinaryRecovery` needs the newest op | Hard Rules 4, 6, 7 and 8 are not in the diff. |
- **Another tab's live Focus chain (residual R1).** Decision 47 relies on the direct-dependency pin for this. I judge that safe in practice. While Focus runs, the producer's `parentId` is the op that last wrote the timer, either `focus-start` or a phase end (both rewrite the session clock). That op is pinned in every tab, and rule 1 walks its whole chain from `serverTimer._csWrite`. A non-timer parent would have to be older than the newest 50 records. Hydrates dominate history at about 20–40 records a day, so that means one Focus phase lasting more than a day. The failure is fail-closed: `focusSourceLease` returns false, the producer stops and the Focus session stays visible. It is not a silent loss.

### 2. Safety contract and interleavings
- **Removal.** A record is removed only if `archivedCopyMatches`, meaning `same()` holds between the IndexedDB read-back or warm copy and the live record at cut time. The relief path calls the same `cutHistory`. With no IndexedDB, nothing in the verified Map, or a protect hook that throws or returns something other than a Set, the cut returns 0. Relief catches load, cut and save failures. A quota failure on save leaves the bytes unchanged, because `setItem` either replaces the whole envelope or nothing.
- **Relief bounds.** Relief runs only under the account lock, only for a real quota result (`storage-full`, or `capture-unconfirmed` with `quota`), only while attached, and at most once per drain. Unit test 3 shows a non-quota error never triggers it.
- **Multi-tab.** The cut and relief run under the same Web Lock. `load()` re-validates a raw envelope it has not validated before. IndexedDB copies are never deleted. Reload during a cut is safe: the envelope is a single `setItem`, and the archive is written before any drop.
- **Checkpoint ids.** `freshId` checks history, queue, source and dropped ids. Unit test 5 fails "Unreadable accounting envelope" without it (mutant). The sink exclusion stops ids being pointed at a sink that is folded away in the same cut (unit test 6). After either cut, `validateEnvelope` still holds, including the target, live-id and receipt/effect/provisional checks.

### 3. Migration: classification of the two cases
- **0ff39ec → candidate (`legacy-accounting-caches` conflict, `legacy-source-needs-resolution`): NOT caused by TASK-050; pre-existing and by design; does not block release.**
  - The generator injects a device-only entry, 990001, into the 0ff39ec entry cache (`generate-pre-a.spec.mjs:141-145`). 0ff39ec itself captures it: the pre-A dump's queue already holds `legacy-accounting-caches captured`.
  - The 0ff39ec→0ff39ec control releases identically: the same conflict, the offline session filed once, 2,508 server entries, `unfiledSent` 0 and `unfiledHeld` true.
  - For a real 0ff39ec user, the conflict arises only if the cache holds an entry that no record explains (in practice pre-accounting data, the TASK-051 D-3 path). Their own logged time is held, not sent and not lost.
  - This agrees with the TASK-051 reviewer: a real 0ff39ec→candidate upgrade with no such entry carried over and logged once. The no-unfiled control here also files normally.
  - da5c4d4 shows the same conflict mechanism, not the same outcome: its dump hits the page-held stall below instead.
- **da5c4d4-shape stall (the 1.4M legacy capture page-held): pre-existing, not worsened, not release-blocking for TASK-050; an owner residual for Option B.**
  - *Who.* da5c4d4 was never deployed (live main is 0ff39ec). A 0ff39ec device cannot produce this dump shape: it has no page-held state, and its legacy capture is already durable in the queue. On 0ff39ec dumps the candidate frees about 1.7M (4.80M → 3.11M), so A gives more room, not less.
  - *Same shape on the candidate.* It can arise on the candidate for a device that has an entry no record explains together with about 2,500 entries. The legacy capture copies the ~1.4M cache, which cannot fit next to the cache itself.
  - *Time lost?* No. The offline Start and Stop stay durable in the queue, and the unfiled entry stays in the cache (`unfiledHeld`). The page-held copy is captured again from the cache after a close or reload, and nothing is sent twice. Logging stays paused and visible (`accounting-recovery-unconfirmed`) until room exists. That makes it a usability and tracking risk, not a loss of recorded time.
  - *Worse than before?* No. The da5c4d4 control is identical, and the candidate also frees 17 records.

### 4. Red → green (rerun by me)
- **Unit tests:** `accounting-archive-settled.test.cjs` gives 1 pass and 5 fail on 98b32b4, and 6/6 on HEAD. The 1 base pass is the non-quota guard, as expected.
- **Browser tests:** I ran `tests/accounting-storage-durability.spec.js` from 681870b against the 98b32b4 runtime in a scratch worktree (`D:/t/r050`, since removed). Cases 1–3 passed and the 4 new cases (4–7) failed (`red-base-browser.log`); all 7 pass on HEAD.
- **Mutants:** the implementer's M1–M5 logs are consistent. M1 fails case 4 and the expired-resume lineage case; the non-expired variant passes, because rule 2 covers it.

### 5. Quiet reruns on HEAD 934a8ed
Each run used one worker with TMP/TEMP=D:/t, and a process check before each run found no other Playwright, Chromium or emulator process.

| Run | Result |
|---|---|
| `npm test` | Exit 0. Node runner 2,574 tests: 2,573 passed, 0 failed, 1 existing skip. Custom runners 455/455. Matches 934a8ed. |
| `accounting-storage-durability.spec.js` | **7/7 passed** (51 s). Matches the addendum's 7/7 correction. |
| Mandatory shard 2/3 (includes `accounting-staged-effects`) | **264 passed**, 0 failed (12.5 min). |
| `runtime-mirror --check` | OK; the 111-file closure is byte-identical. |
| `git diff --check 98b32b4 HEAD` | Clean. Root and `www/` copies of `index.html` and `accounting-command.js` are byte-identical. |

### 6. Capacity (mixed probe, unchanged harness, sha 3fdfcf16… = the TASK-046 spec)
- **My rerun.** Day-end totals were 4,311,664 / 4,545,926 / 4,565,618 / 4,611,511 / 4,640,379 / 4,572,980 / 4,603,682. A cut landed before the day-5 sample, so the script's day-end estimator gives **9.5K/day and 73 day-equivalents**. On the implementer's run the same estimator gave 27.4K/day and 26.5. The day-end estimator only shows where in the sawtooth the sample fell, and should not be used for the target.
- **Phase-independent figures.** Daily per-action minima rise 16.5K/day and maxima 14.2K/day (days 1→5). The peak was 4,680,041. That projects **≈45 day-equivalents** at E=2489; the implementer's run gave about 50. Both are ≥30, so the target is met. History stays a bounded sawtooth of 53–77 records. Queue, page-held and intake were empty at every day end.
- **The ~13–16K/day that remains** is the new entry in the committed and physical views plus the cache, the drop maps and checkpoints. That is Option B's scope, as Decision 47 says.

### Findings (none blocking)
1. **LOW, pre-existing and widened by #47 (cross-tab).** A cut sees only this tab's page-held captures (`failed`, `accounting-command.js:552-553`) and this tab's Focus producer and ordinary recovery roots (`index.html:2825-2827`). Scenario: tab B holds a page-held Stop whose settled dependency is older than the newest 50 (about 2 days of records), and tab A archives that dependency. When B flushes, `prepareOrdinaryAccounting` (`index.html:3692`) finds no parent and holds the Stop as `ordinary-predecessor-unproven`. The Stop is visible and held, not lost. #45 already had this for Start and Stop. I recommend one line in the Decision 47 residuals.
2. **LOW (limitation).** Relief is triggered only by a page-held capture or by a full drain ending in `storage-full`. Intake stuck at import (`importCaptures`, `accounting-command.js:325-336`) behind a held queue head, for example while offline, returns the head's status, so relief waits until the queue moves. The intake is durable, so nothing is lost.
3. **NOTE, pre-existing.** Folding an old checkpoint into a new one (`accounting-command.js:618-619`) re-points every id the old checkpoint covered, including ids on a sibling branch. If two kept records depend on the same dropped parent, the folded ancestry can include the other branch's writes. In practice `dependsOn` is set from the latest pending command, which makes this branching rare, and rule 1 keeps pending chains out of new folds. I am not asking for a change; it belongs to TASK-052 qualification.
4. **Doc nit.** In Decision 47 and the addendum, "≈50 day-equivalents" should become "≈45–50" and the day-end estimator should be called phase-dependent (26.5 on one run, 73 on mine). CODEMAP says the protect hook runs "about once per 25 commits"; it actually runs on every commit once the cut is eligible and the threshold is met. The cost is small: the entry cache is parsed only when stale images exist.

### Scope
- The runtime and test change is only `accounting-command.js`, `index.html` (accounting archive/cache-helper section), their `www/` mirrors, `accounting-archive-settled.test.cjs`, the durability spec and the `package.json` test wiring.
- Docs: DECISIONS, CODEMAP, CHANGELOG, TEST_REPORT and TASKS.
- No rules, schema or `storage.js` change. Hard Rules 4/6/7/8/9 are not in the diff, and the moved cache-image helper's text is unchanged.

gate: **approved (held)**. This is red zone (accounting history, envelope writes at the storage wall, "never lose logged time"), so `main` is not merged. TASK-052 requalification, hosted CI and the owner's merge decision remain.

## TASK-052 + TASK-056 · Requalification of the Option A candidate; Plan Tomorrow float-noise test · 2026-11-27

reviewer: independent Claude review subagent, continuing a reviewer run that stopped on a usage limit. I implemented neither task. Reviewed HEAD `8c22798` (1d216ff ci.yml, 35aa9cd docs/evidence, 8c22798 test). Artifacts are built from `cd48824`. Reruns and logs: `D:/ChronaSenseQualificationEvidence/20261126-queue/task-052-review/` (`run.meta` = first reviewer, `run2.meta`/`run3.meta` = mine; scripts `run-review{,2,3}.sh`). I changed only this entry and the two `status:` lines. Nothing was committed, pushed, merged or deployed.

### Verdict
- **TASK-052: APPROVE.** Every gate claim matches raw evidence, and the key gates reproduce under quiet reruns at HEAD. Rejected runs are excluded and labelled, and the one real outside-baseline failure is reported honestly, not hidden.
- **TASK-056: APPROVE.** The allowance is legitimate precision. One claim is overstated (finding 1, non-blocking).

### 1. Gate claims vs raw evidence (implementer runs at 1d216ff)
- Every `run-*.meta` records HEAD 1d216ff, a quiet-check before each browser run and an after-check after it. Exits and counts match the TEST_REPORT table: npm test 2,574/2,573/0/1 skip + 455/455; mandatory 186+264+40 = 490 with required-490 PASS; household 11/11; packaged r3 62/62 with required-62 PASS; perf 1/1; durability 7/7; fault r2 6/6; rollback r2 4/4.
- **Exclusions are correct, not cherry-picked.**
  - Packaged run A: a foreign Meal-Prep Playwright appears right after it (`REFUSED mandatory-1`).
  - Packaged r2: the pin parse produced empty env vars, so all three pins read MISMATCH. It also overlapped a Meal-Prep run.
  - Wider shard 4 r1: contaminated by Meal-Prep at its end.
  - All three are kept and labelled. The report does not use the r1 aggregate PASS. It reports the clean r2 aggregate as **exit 1** (the Plan Tomorrow flake outside the baseline), which is what led to TASK-056.
- **Fault r1 F2 and rollback r1 R2 failures are not hidden.**
  - F2 r1 failed in the harness (`cut completed before the reload window`, `fault-recovery-r1.log:14`). The runtime had already cut correctly; the harness lost the race to the window.
  - R2 r1 failed `pendingIdentical` because of the page-held legacy capture. r2 adds the R2C same-version control, which shows identical behaviour.
  - Both r1 sources and logs are kept.

### 2. Pins, WIDER_COUNT, byte identity (independent)
- `git show --stat 1d216ff`: only `.github/workflows/ci.yml` (4 lines). `git diff --name-only cd48824 HEAD`: ci.yml, CHANGELOG, TASKS, TEST_REPORT and `tests/daily-command-center.spec.js`. So `www/`, root runtime and rules are byte-identical between the build commit and HEAD.
- APK re-hash: `15f0f7787510cfb0b1c51ea7e1adc2bc4fb3aa4085d39beba9280af10054f884`, 5,970,217 bytes. Matches.
- I wrote my own script (`task-052-review/apkcheck.py`, not the implementer's `verify-apk-raw-blobs.py`):
  - The APK's `assets/public` has 113 entries. 111 are byte-equal to `git cat-file blob HEAD:www/<p>` and to the root blobs. The only extras are `cordova.js` and `cordova_plugins.js`, both 0 bytes. No www file is missing.
  - Web tree from git blobs = `2cec5b19…6f2c`. Bundle tree from the APK = `f8b9fc78…afa5`. Rules = `93f0a774…be00`. All equal the ci.yml pins.
  - The same derivation from `120dba5` blobs reproduces the old pins (`bf81c9e5…1dfe`, `6c73eb28…188c275`). The only runtime files that differ between 120dba5 and cd48824 are `accounting-command.js` and `index.html` (root and www).
  - `capacitor.config.json` in the APK has `server: {androidScheme: https}` and **no `server.url`**.
- `apksigner verify --verbose --print-certs` (build-tools 35.0.0): exit 0, **Verifies**, v2, 1 signer, Android Debug cert SHA-256 `dc0b164f…05cb`.
- `playwright test <75 wider files> --list` gives **1111 tests in 74 files** (household collects 0, as in CI, which sets no `MEAL_PREP_TEST_HOSTING`). That equals `WIDER_COUNT`. `--list` on the 10 mandatory files gives 490.

### 3. Fault injection and migration/rollback: do the harnesses test what they claim?
- **F2 r2.** The only change from r1 is `AccountingHistoryArchive.verified = () => null` in the old page, with the real set still observed through `__realVerified`. The archive write and read-back still complete (`verified` ≥ 25, `preArchived` 25), while no commit can drop anything.
  - That persisted state (IndexedDB written and read back, envelope uncut) is exactly the reload window. The envelope is a single `setItem` and the verified set lives only in memory. The reload loads fresh, unpatched code.
  - The first reviewer's F2 rerun passed (quiet): window at step 59, 0 dropped at reload, no modal, entries and pending equal, the new page cuts 26 with 0 missing and integrity zero, the Stop files once (server 2,491).
- **F3** holds a real IndexedDB transaction open (25 puts, uncommitted) and closes the persistent context. **F4** uses two real tabs under the Web Lock. **F5** fills real localStorage to 5,242,758 chars. F1a, F1b and F5 run at E=300, not owner scale; the report does not claim owner scale for them. All reports show no page errors and no modal.
- **F1b** (held Start lost on reload) is the documented #45 forced-close limit. It is pre-existing and warned by beforeunload. The test shows no phantom entry, no false claim and no running timer.
- **Forward migration.** Generator and `verify-forward.spec.mjs` are byte-identical to task-050 (sha `310d8020…`, `febe7d05…`; the config differs only in `testDir`).
  - Report: entries and physical keys identical (2,507), pending preserved, offline session filed once (2,508), `unfiledSent` 0, history 116→58.
  - The 0ff39ec→0ff39ec control gives the same release outcome.
  - Nit: TEST_REPORT says "67 archived". The report has 67 dropped and 68 archive rows.
- **Rollback.** The first reviewer reran rules, R1 and R2 (quiet, 3/3) with one **added** assertion: on roll-forward the unfiled cache is byte-identical and still contains the device-only entry. It passed. R2C was not rerun; I accept the implementer's r2 R2C (quiet, exit 0).
- **Unfiled time and the page-memory-only copy: no recorded time at risk.**
  - The page-held object is the `legacy-accounting-caches` *capture*, a derived copy of the `ta3-entries` cache. The source cache stays durable and byte-identical across candidate→0ff39ec, through writes returning on 0ff39ec, and on roll-forward (`unfiledCacheIdentical: true` in R2 rollback, final and roll-forward).
  - After every reload the capture is re-derived under a new id.
  - The offline Start and Stop stay durable in the queue (`durablePendingIdentical: true`). They are never filed twice.
  - The residual is usability, not loss: at E≈2,500 with an unexplained cache entry, logging stays paused (`accounting-recovery-unconfirmed`) and the offline session stays queued on **both** versions, identical to the R2C control and to the da5c4d4 finding in the TASK-050 review. It belongs to Option B (TASK-055). The owner should know before release that such a device pauses logging until it is resolved.

### 4. TASK-056
- **Diff.** `toBeLessThanOrEqual(viewport.height-48)` becomes `expect(visible).toBeLessThanOrEqual(viewport.height)` plus `toBeLessThan(visible-48+1/64)`. `visible` is the value the app feeds into `--pt-visible-height`, so the bound is at least as tight as before. Nothing is skipped and nothing is allow-listed.
- **Measured (instrumented, then restored).**
  - Unmutated box: 672.0000095 (DOM rect 672, CSS max-height 672px).
  - CDP noise is about ±4e-5 px, which is three orders of magnitude below the 1/64 allowance.
- **Reruns.** Prior x15 15/15 (quiet). My unmutated x10 10/10 (quiet).
- **Invalid first-reviewer mutant (excluded).** Its `sed '2s/ - 48px)/…/'` hit the **width** rule `calc(100vw - 48px)` first, which is a no-op at 1280 px, so its "pass" proves nothing.
- **My correctly targeted max-height mutants (quiet):**

| Overflow | max-height margin | Result |
|---|---|---|
| 0.5 px | 47.5px | 1/1 fail (672.5000267 vs < 672.015625) |
| 1/64 px | 47.984375px | **7/10 fail, 3/10 pass** (boxes 672.0156269–672.0156460; negative noise lands below the bound) |
| 2/64 px | 47.96875px | 10/10 fail |

### Findings (none blocking)
1. **LOW, TASK-056 claim overstated.** The test comment and the TASKS/TEST_REPORT text say "any real overflow is at least 1/64px and still fails". An overflow of exactly one layout unit is caught only about 70% of the time; 2/64 px or more is caught deterministically.
   - Visually this is irrelevant, so the change is still a legitimate precision fix and not a weakening.
   - Optional tightening: compare against `visible-48+1/128` (half a layout unit). That still tolerates the about 4e-5 noise with a margin of about 200x, and makes a 1/64 overflow fail every time.
   - Otherwise correct the wording. Left to the coordinator; it should not hold hosted CI.
2. **Process note.** The first reviewer's TASK-056 mutant is invalid (wrong rule), as described in section 4. It is superseded by `t056-mutant2-*` and `t056-mutant3-*`.
3. **Doc nit.** "67 archived" in the forward-migration paragraph should read 67 dropped / 68 archive rows.

### Reruns used (all quiet: one worker, TMP/TEMP=D:/t, two process checks 30 s apart before and an after-check, owner idle PIDs excluded)
| Run | HEAD | Result |
|---|---|---|
| npm test (first reviewer) | 8c22798 | exit 0; 2,574/2,573/0/1 skip; custom 455/455 |
| mandatory shard 2/3 (first reviewer) | 8c22798 | 264 passed |
| wider shard 4/4 + classifier (first reviewer) | 8c22798 | ran 215, 160 passed, 55 failed, **0 outside baseline**; Plan Tomorrow passes |
| wider aggregate (mine): implementer shards 1–3 + reviewer shard 4, `legacy 1111` | — | **exit 0**: ran 1111, 812 passed, 299 failed, 0 outside baseline, 297 known, 2 history-only, 17 now passing |
| household (first reviewer; ports 9099/8080/5000 free) | 8c22798 | 11/11 |
| fault F2; rollback rules+R1+R2 (first reviewer) | 8c22798 | 1/1; 3/3 |
| TASK-056 x15 (first reviewer); x10 + mutants (mine) | 8c22798 | 15/15; 10/10; see section 4 |

Shards 1–3 and mandatory shards 1 and 3 come from the implementer at 1d216ff. The only change from 1d216ff to 8c22798 is docs plus one test body in a shard-4 file, so they remain valid. After my runs the worktree is clean (`?? review-artifacts/` only); `plan-tomorrow.css` and the spec are byte-identical to their pre-run copies. No stray root JSON outputs. The first reviewer's outputs are already in `task-052-review/root-outputs/`.

gate: **approved (held)** for both. TASK-052 qualifies a red-zone candidate (accounting history archive, envelope at the storage wall, migration and rollback of logged time). TASK-056 is a reversible test-only change, but it rides on the same held branch. Next: TASK-053 pushes 8c22798 (or a successor, if finding 1 is taken up) to a new release branch for hosted CI. The owner's merge decision remains.

## TASK-054 review · 2026-11-27 · Final release packet docs/RELEASE_PACKET_QUEUE_20261126_FINAL.md (HEAD ad59a63)

reviewer: independent Claude review subagent. I did not write the packet. Read-only except the trivial fixes listed below, this entry and TASK-054's `status:`. Nothing was committed, pushed, merged or deployed; no §5 command was run.
verdict: **CHANGES REQUIRED** (docs only, small). Every numeric and verdict claim I traced (about 140) matches raw evidence or git, apart from the trivial errors fixed below. The candidate identity, hosted CI, APK hash, runtime identity and the device-safety rules are correct. Two procedure gaps in §5 must be closed before the owner can execute the packet in one pass.

### Checked against git, gh and raw evidence
- **Candidate and CI.** `gh run view 46071074246`: conclusion success, headSha `5da38db6a720d16c5ba99a252a0e4d8f8ea544c7`, branch `release/queue-20261126-b-rc`, **14 jobs, all "Required / …", all success**. `git ls-remote`: main `0ff39ec…`, release branch `5da38db…`. `merge-base --is-ancestor 0ff39ec 5da38db` exit 0; `rev-list --count` 43; the §1.3 list equals `git log --reverse 0ff39ec..5da38db` line for line. Branch upstream is `origin/main` (bare-push warning correct). Local `main` in `$M` is `b0bbc6f`, an ancestor of `0ff39ec`; `$M` is clean and shares the worktree's repository (`--git-common-dir`).
- **Docs-only after the candidate.** `git diff --name-only 5da38db HEAD` (and with my edits): DECISIONS, STATUS, TASKS, TEST_REPORT, both packets, PROPOSALS (+ REVIEW after this entry): `.md` only. `5da38db..2abbbf2` = TASKS, TEST_REPORT, PROPOSALS as stated. `git diff --quiet 5da38db HEAD -- www` exit 0.
- **Runtime identity.** `cd48824..5da38db` = ci.yml, CHANGELOG, REVIEW, TASKS, TEST_REPORT, `tests/daily-command-center.spec.js`; restricted to www/`*.html`/`*.js`/`*.css` minus tests: empty. `0ff39ec..5da38db` app runtime = `accounting-command.js`, `index.html` + www copies (other non-doc changes are tests, package.json test wiring, ci.yml and the Life Ledger worker, all named in §1.2).
- **APK.** Re-hashed: `15f0f7787510cfb0b1c51ea7e1adc2bc4fb3aa4085d39beba9280af10054f884`, 5,970,217 bytes. `packaged-pins-r3.log`: web `2cec5b19…6f2c`, android `f8b9fc78…afa5`, rules `93f0a774…be00` OK. `apk-signature.log`: Verifies, v2, 1 signer, SHA-1 `d2458c8b…1913`, SHA-256 `dc0b164f…05cb`. Badging `com.timeaudit.app` 1/1.0, sdk 24, target 36. Hosted `packaged-job.log`: same trees, apkBytes 5,970,217, hash `15aa0837…3609`, "debug-signed on this runner" present, 62 passed.
- **§2.2 gates 1–20.** All exits 0 in `task-052/gates/*.exit`. Lint 0 errors/172 warnings. npm test 2,574/2,573/0/1 skip + 455/455 (implementer and reviewer). Rules 142/142, fences 23/23, mutation 43/43, tombstone required 3/3, reliability required 1/1, worker 55/55. Mandatory 186+264+40, "expected exactly 490 passing tests: PASS"; reviewer shard 2 = 264. Wider: implementer r2 aggregate ran 1111 / 1 outside baseline (exit 1); reviewer aggregate ran 1111, 812 pass, 299 fail, 0 outside, 297 known, 2 history-only, 17 now passing (exit 0); flake 10/20 candidate, 8/20 on 0ff39ec. TASK-056 v3: 20 run logs all pass, 10 mutant64 logs all fail. Household 11/11 both runs. Packaged r3 62/62. Perf 1/1, durability 7/7. Forward migration report: entries/physical identical (2,507), pending 3 preserved, missingRecords [], after 58 history / 67 dropped / 68 archive, server 2,508, unfiledSent 0. Fault r2 6/6, rollback r2 4/4, reviewer F2 1/1 and R1/R2 3/3. Life Ledger 200/200 (24/24) and 150/150. TASK-051 VERDICT AGREE; probes present.
- **Capacity.** `task-052/mixed/minmax-projection.json`: slopes 13,010/13,158, minima 57.62, maxima = conservative 49.10, peak 4,675,745; history 52–78. `task-050-review/mixed/minmax-projection.json`: 40.21 / 45.54. Day-end estimator 26.5 / 73.2 / 96.4. 19 actions and +9 entries per day. 40–58 range holds. Note: the reviewer JSON has no generator script beside it, and its "minima" (40.2) is the minima slope projected from the last daily **max**; with TASK-052's script the same data gives 46.3. The range's endpoints are unaffected.
- **Android emulator (task-053).** WebView 124.0.6367.219, API 35; wall 5,242,877; `persisted: false`; no `server.url` in the APK config; Household nodes []; no recovery overlay after swipe/kill/force-stop (signed out, no timer); Back fires visibilitychange+pagehide only, swipe/kill/force-stop no beforeunload; `firebase is not defined` at `storage.js:1224` on first offline launch (logcat), `fb: object` after going online; renderer kill kills the app ("wasn't handed by all associated webviews"). Write-then-kill: see fix 5.
- **Risks §3** checked against REVIEW TASK-045/048/050/052, TEST_REPORT TASK-053, the TASK-051 triage (D-3 P4 and the sync-first guard, D-4 ≤ 15 s, D-6 1–3 s), PROPOSALS and DECISIONS #44/45/47. Unsoftened and complete: storage 40–58 and **not solved**, three copies (~1.7K/entry), 2× does not fit (8.6M), paused-logging residual, page-held loss with no Android warning, ~0.9 s localStorage window, no final heartbeat on Android, CDN Firebase SDK, onLine always true, D-3/D-4/D-6, 297 known failures, rollback consequences, `lock_unsupported_filesystem`. Code refs hold: `beforeunload` at index.html:5305, `navigator.onLine` at task-completion-sync.js:151/182, "kept safely" toast present in 0ff39ec:index.html:3432 and absent from the candidate runtime; all §6 UI strings exist. UNVERIFIED list accurate.
- **Owner decisions.** §4.2 Q1–Q6 match `docs/STORAGE_OPTION_B_PLAN.md` §7 and its §3 model (~150 B1, ~404 B1+B2, C at ~7,500 entries). §4.3 matches PROPOSALS and states the recommendation (1, 2, 4 before B2; 3 low).
- **Device checklist.** Owner-only steps only; step 1 go-ahead gates production writes to a test account; D-3 sync-old-app-first on the everyday phone with no install there; P0 over every user with STOP; install only after hash check; online first launch; DEVELOPER_ERROR stops; storage fill only on the test install; "Take over here" then Stop (matches the app); uninstall only on the dedicated test phone; no step clears or uninstalls a real-data install. `deploy-release.ps1` refuses main and needs `-Confirm`; `sync.bat --check` is check-only; ci.yml runs on push to main.

### Fixed in the packet (trivial factual errors; uncommitted)
1. §1 "Commits": the branch head has **6** docs-only commits after the candidate at review, not 4; the "Branch head" row now names `ad59a63` (DECISIONS.md) and the review's own `.md` edits. §1.3 post-candidate list adds `7a89fd9` and `ad59a63`.
2. §2.2 "How capacity is measured": the slopes run from **day 2** (after the first cut) to day 6, not day 1, and the projection is 6 + (wall − that series' day-6 level) ÷ slope, not (wall − last max) ÷ slope; the conservative figure is stated.
3. §2.2 #14: the TASK-050 reviewer's 40.2 is the conservative estimator (labelled "minima" in its JSON); explained.
4. §3.12 (stale after `ad59a63`): TASK-050 #1's DECISIONS #47 residual **has** been added; TASK-050 #4's DECISIONS wording is fixed, and the "about once per 25 commits" text is an `index.html:2817` code comment, not CODEMAP.
5. §3.4 and `planning/PROPOSALS.md` item 1: localStorage lost in **14 of 15** trials killed ≤ 0.8 s, not 15 of 16 (`10-write-then-kill.txt`: 0.2 s ×1, 0 s ×3, 0.3/0.5/0.7 s ×3 each lost; 0.8 s 1 of 2). TEST_REPORT.md:4019 has the same arithmetic error (its own breakdown sums to 14/15); append-only, so it needs an erratum line from the coordinator, not an edit.
6. §2.3 and §4.4: TASK-041 and TASK-042 still say `blocked` in TASKS.md; the packet now says so (stale; blockers closed by the queue) instead of "—".
7. §6 step 8: "no crash-recovery modal" was wrong. With the timer running and storage full, the heartbeat cannot be written, so a reopen after more than 2 minutes legitimately shows "Timer was running" (`restoreHeartbeatRecoveryForAccount`, 2-minute threshold). It is now "may appear, not a failure; choose 'No, it was accidental'". The release-blocker rule ("after a clean exit") was already right.
8. §6 step 3: `adb devices` must list exactly one device, the test phone.
9. §5(c)5: "repeat §6 step 6 on the production URL" now says how in a desktop browser (reload instead of swipe).

### Must-fix (docs only; then re-review)
1. **§5(c) steps 2–3 are not executable as written, and step 2 has no expected result.**
   - `$M` has **no `node_modules`** (only the worktree has the junction), so `npm test` and `npm run test:smoke` fail there before testing anything; `npm ci` on C: (≈1.8 GB free) is not a good instruction either.
   - `test:smoke` is `npx playwright test`: the **whole un-sharded Playwright suite**, not a smoke subset (SMOKETEST.md's description is stale). It fails by design on the 297 known-baseline tests and has no classifier, so the owner gets a red result with no rule for go/stop.
   - Required: state exactly what to run, where, and the pass rule. For example: since (b)3 proves the merge tree equals the branch head (`TREE-IDENTICAL`), run `npm test` in `$W` (expected exit 0; 2,573 pass / 0 fail / 1 skip + 455/455) and rely on hosted run 46071074246 for the browser suites, or give the classifier command and its pass line. Say explicitly not to run plain `test:smoke`, or what its expected failure profile is.
   - (c)3: the manual SMOKETEST has no URL. Name the server (for example the §6 step 9 `http.server` on 127.0.0.1:8000 over `$M/www` after the merge, with the same `git diff --quiet` guard).
2. **§5(d) rollback is incomplete.**
   - `diff --quiet 0ff39ec HEAD && echo AT-0ff39ec` fails as soon as any commit lands on `main` after the merge, and (c)5 itself invites one (Claude marking TASK-044..056 `done`). Give the rule for that case (for example `git diff --name-only 0ff39ec HEAD` must list only `.md` files) so the owner knows whether to push.
   - Missing consequence: after `git revert -m 1` of the merge, merging the same branch again does **not** bring the changes back. A later re-release needs a revert of the revert (or a fresh merge commit prepared by Claude). State it in the consequences.

### Non-blocking
- The TASK-050 reviewer's `minmax-projection.json` has no generator script next to it (provenance of the 40.2 figure is only the JSON). Recompute with `task-052/mixed/minmax-projection.py` if the floor is ever quoted alone.
- `docs/STORAGE_OPTION_B_PLAN.md` §3 still quotes post-A "measured 26–50"; the packet's 40–58 is the current figure. Owner-facing only through §4.2, which does not repeat it.
- §5(b)1 lists `status --short` in the same block as `checkout`/`merge --ff-only`; harmless (local, ff-only), but "run `status` first" would match the guard-before-action rule used elsewhere.
- This review's edits (packet, PROPOSALS, REVIEW, TASKS) are uncommitted; they must be committed before §5(b)2 records the branch SHA, or the merge will not contain them.

gate: **codex (rework)**. Must-fixes 1–2 are docs only. When fixed and re-reviewed, TASK-054 lands as `approved` (held), not `done`: it carries release authority over red-zone runtime and the merge, deploy and rollback steps, so only the owner acts.

## TASK-054 re-review (2026-11-27, fix commit 5be4a21)

Verdict: **changes required (docs only, two small edits)**.

### Verified resolved
- **§5(c) must-fix 1.** Step 2 now runs in the worktree, which has the `node_modules` junction; `npm test` there is the
  unit suite (`node --test …`, no Playwright). Ran it on 5be4a21 with TMP/TEMP=`D:\t`: exit 0, worktree still clean
  afterwards (the generator steps in `npm test` write nothing tracked). `git -C $M diff --quiet <SHA> main` compares the
  two commits' trees as intended; `if ($LASTEXITCODE -eq 0)` is correct PowerShell. `rev-parse HEAD` + empty
  `status --porcelain` tie the tested tree to the merged one. `test:smoke` (`npx playwright test`) is correctly excluded,
  with a stated reason. Step 3: `www/` is tracked (111 files), so it exists in `$M` after the merge, and (c)1
  `sync.bat --check` (`runtime-mirror.mjs --check`, no writes) proves it matches the root runtime; serving `$M/www` with
  `python -m http.server` on 127.0.0.1:8000 is the same method §6 step 9 uses. Pass rule and the
  `auth/unauthorized-domain` stop are stated.
- **§5(d) must-fix 2.** The `diff --name-only 0ff39ec HEAD` rule handles later docs commits; it uses only revert + push,
  never reset or force-push, and routes any non-`.md` difference to Claude. The revert-of-revert note is accurate (a
  reverted merge's commits stay ancestors of `main`, so re-merging is a no-op).
- **Commit-before-record.** All review edits are in 5be4a21; `git status --short` was empty before this entry.
- **TEST_REPORT erratum** appended (append-only) and matches the packet's "14 of 15". Other packet edits (§1, §2.2,
  §2.3, §3.4, §3.12, §4.4, §6 steps 3 and 8) read correctly and break nothing else.

### Must-fix (docs only)
1. **§5(c)2 line 413 contains a literal TAB, not `\t`.** The file has `$env:TMP='D:<TAB>'` (shown by `cat -A` as
   `'D:^I'`), so a copy-paste sets TMP/TEMP to `D:` followed by a tab, an invalid path. Replace both with a real path,
   e.g. `'D:\t'` typed as backslash-t (the folder exists) or the earlier
   `D:\ChronaSenseQualificationEvidence\20261126-queue\tmp` (also exists). Check with `grep -nP '\t' ` on the packet.
2. **§5(d) revert will almost certainly conflict in exactly the case the new text says it handles.** The branch adds
   ~534 lines to `TASKS.md` and 57 to `STATUS.md`; the post-merge docs commit (c)5 invites (marking TASK-044..056
   `done`) edits those same lines, so `git revert -m 1 <merge>` stops with conflicts and leaves `$M` mid-revert with no
   instruction. Add: "If the revert reports conflicts, run `git -C $M revert --abort`, do not push, and ask Claude for a
   restore-to-tree commit" (or tell the owner that conflicts only in `.md` files may be resolved by taking the
   pre-merge version, `git checkout <merge>^1 -- <file>`, then `git revert --continue`). Also drop "This works even if
   docs commits … landed" or qualify it.

### Non-blocking
- (c)2 runs `cd` into the worktree; the owner's later (c)4 commands use `git -C`, so the changed cwd is harmless.

gate: **codex (rework)**. Both fixes are one-line docs edits; after them TASK-054 lands as `approved` (held), as the
first review stated.

### TASK-054 — must-fix closure (Claude, 2026-11-27)
Both re-review must-fixes were applied as specified: (1) §5(c)2 now reads `$env:TMP='D:\t'; $env:TEMP='D:\t'` (no TAB character left anywhere in the packet; verified with grep); (2) §5(d) drops the "works even if docs commits landed" claim and adds: if the revert reports conflicts, `git revert --abort`, do not push, ask Claude for a restore-to-tree commit. No other content changed. The re-reviewer verified everything else in 5be4a21 and directed the landing state.
**Verdict: approved. Gate: `approved` (held)** — this packet governs the merge and rollback of a red-zone storage/accounting release, so the human performs the merge.

---

## TASK-057 review — web-first release path (docs/RELEASE_WEB_PATH_20261128.md, PROJECT.md, TASKS.md) — 2026-11-28

Reviewer: independent Claude sub-agent. Commit under review: `89c208a` (docs only). Read-only on runtime; nothing pushed,
merged or deployed; no Firebase access.

**Verdict: CHANGES REQUIRED (one must-fix, M1).** Everything else checks out; small wording fixes made in this commit.

### Verified
- **No CI/gate change.** `.github/workflows/ci.yml` runs on `push` to `main` (and `release/**`, PRs). No job is
  conditional on Android vs web; the release pins (`RELEASE_WEB_TREE`, `RELEASE_BUNDLE_TREE`, `RELEASE_RULES_SHA256`)
  are unchanged by the docs-only commits. 14/14 = unit 1 + accounting 3+1 + wider 4+1 + packaged 1 + Conversational
  Read Worker 1 + rules 1 + release gate 1 (packet §2.1). The doc does not claim Pages is gated by CI; it isn't (no Pages
  workflow; Pages serves the branch). Added a sentence: Pages publishes regardless, check the push's CI run.
- **Runtime identity.** `origin/release/queue-20261126-b-rc` = `5da38db`; `git diff --name-only 5da38db HEAD` is `.md` only.
  Runtime diff `0ff39ec..5da38db` touches `accounting-command.js`, `index.html` (+ `www/` copies), tests, CI, Life Ledger
  worker; `storage.js`, `sw.js`, `firebase.rules.json`, `household-*` unchanged — matches §1 row 5 and packet §1.2.
- **Upgrade from 0ff39ec / D-3.** Triage §4.3 and the independent-review section state D-3 is reachable only from a
  pre-accounting build and the reviewer served 0ff39ec then the candidate on one origin (offline time, offline running
  session, online running timer: each logged once). `accounting-command.js` has been on `main` since `2188764`
  (2026-11-03), so live web has been post-accounting for 25 days.
- **Stale page on a phone.** `sw.js` fetch handler intercepts only `/Sounds/*.mp3`; `activate` deletes `ta3-sw` (app shell
  retired `bdb479c`, 2026-07-08); `skipWaiting` + `clients.claim`. The only way a phone runs a pre-accounting page is a
  tab not reloaded since ~Nov 3; stage 1 (open online, sync) covers it. Added "then reload once" to stage 1.
- **UI strings/flows.** "Take over here" (`index.html:108`), "Timer was running" (`index.html:1698`), Household partner
  column strictly read-only with "isn't sharing their full daily list…" and an "unavailable … connected on both sides"
  state (`household-my-day.js:223-250`), Brain Dump is a top-level nav button (`index.html:1117`). Device id is
  `localStorage['ta3-device-id']` (`storage.js:25`), per origin per browser profile, so a second Chrome profile is a
  separate device; a second tab is not (the doc correctly says profile).
- **Rollback** text matches packet §5(d) and §3.10 (revert merge, docs-only check, `sync.bat --check`, push; old version
  reads and keeps new writes; page-held change lost by reload).
- **localhost sign-in:** UNVERIFIED here (cannot read Firebase authorized domains). Sign-in is `signInWithPopup`
  (`storage.js:1294`); the packet §5(c)3 stop rule for `auth/unauthorized-domain` is inherited by reference.

### Must-fix
- **M1 — steps 11–12 drop the packet §5(c)5 post-push production check and the 2-minute test cannot exercise the
  recovery prompt.** The heartbeat recovery check fires only on the device whose heartbeat is ≥ 2 min old
  (`index.html:14459-14470`); in step 11 the PC owns the timer and Stop is immediate, and in step 12 the phone never
  held a heartbeat, so "no Timer was running prompt" cannot fail there. The packet's desktop production step (Start,
  wait ≥ 2 min, Stop, reload on the live URL) is silently gone, contrary to "don't weaken required checks". Fix: in
  step 11 say the PC is on the **live URL** (reload first), wait **at least 2 minutes** before Stop, and check after a PC
  reload: one entry with the right times, no "Timer was running" prompt. Keep step 12 as a phone reload check or drop it.

### Fixed in this review (wording)
- Stage 1: reload once after sync (stale-page guard).
- Step 6: clear `localhost:8000` site data in both profiles (as packet §6 step 11).
- Stage 3: Pages is not gated by CI; check the push's CI run, red required job = blocker.
- Steps 13/16: a "not sharing"/unavailable partner card is a sharing setting, not a failure; Alyssa changes nothing.
  (Avoids a false FAIL and a prompt to change her sharing.)

### Non-blocking notes
- **PROJECT.md** reads faithfully to the direction as relayed (execution system, workflow, PC vs phone, phone
  auto-tracking not a priority, success measures). The owner's original message is not in the repo, so the engineering
  principle bullets ("Avoid endless polishing", "Challenge requests…") could not be checked word for word. Red-zone
  wording and the Hard Rules pointer are intact. **But** `CLAUDE.md:238` and `AGENTS.md:253` cite "north-star goal #3"
  for lost time, and old PROPOSALS cite Goals #1–#5; in the new PROJECT.md "#3" is management effort. Repoint those two
  references to "PROJECT.md engineering principles" in a follow-up OS-doc commit (AGENTS.md is an OS doc).
- Stage 0 "your own account works too": SMOKETEST creates test entries in real history. Acceptable as the owner's
  choice; the doc says so implicitly.
- TASK-057 `files:` lists STATUS.md, which `89c208a` did not change.
- Alyssa's data: the release changes only local storage handling on whatever device she uses (archive to IndexedDB);
  no schema/rules change, so her RTDB data is untouched. Stage 1 already includes her devices.

**Gate:** docs-only, but it governs a red-zone release → `approved` (held) once M1 is fixed; never `done`/auto-merge.

### TASK-057 — must-fix closure (Claude, 2026-11-28)
M1 applied as specified: step 11 now runs the timer on the **live** PC page, waits at least 2 minutes, stops, reloads
the PC, and passes only with one entry, correct times on both devices and no "Timer was running" prompt; step 12 is a
plain phone reload. Non-blocking note fixed: `CLAUDE.md` and `AGENTS.md` no longer cite "north-star goal #3"; they
point to the `docs/PROJECT.md` reliability principle (same red-zone rule, wording only).
**Verdict: approved. Gate: `approved` (held)** — the doc governs a red-zone release; the owner merges.

## TASK-040 release review · 2026-12-03 · branch task-040-release (Claude, Reviewer)
scope: release of origin/main's Worker (requiredScopes read + plan.write) replacing live f7f96ac1; QA tests 16436e3
(Codex); release package TASK_040_RELEASE.md and untracked gate helper release-040.mjs (Claude).
code verdict: APPROVE. One-line runtime diff vs 7e019e7 (`src/index.js:18`); bundle diff = that line. In
workers-oauth-provider 1.2.1 requiredScopes only shapes the challenge and protected-resource metadata; stored grant
scopes govern every token (no invalidation, no widening; per-tool scope checks unchanged). Grant coexistence and
second-user binding unchanged and covered. 62/62 worker tests; mutation (revert scope) caught by 2 tests.
independent reviews (Codex, fresh context each):
  - rev 1 REJECT: optional live-module check; second subject optional at --confirm; reconnect vs no-revocation;
    checklist created a receipt pre-activation. -> rev 2.
  - rev 2 REJECT: module check not version-tied; rebuild at deploy; helper output/cleanup gaps; grant-count tool
    unreliable. -> rev 3 (stage -> verify -> promote via wrangler versions; no grant reads; owner decision).
  - rev 3 REJECT: approval written before verification (real bug); name/account pinning; HMAC inheritance source;
    uncertain promote; argv exposure; reconnect wording. -> rev 4: approval record written atomically only after all
    checks; voided at stage start; account and name pinned; latest uploaded must be f7f96ac1 and staged = next number;
    uncertain-promote reporting; forced log sanitization; independent cleanup; reconnect BLOCKED pending a separate owner
    exception with full impact. Accepted residuals (argv on owner PC, same as approved deploy.mjs; module bytes not
    fetchable per version) documented in TASK_040_RELEASE.md §3.
follow-up (pre-existing, not in this release): consent GET displays the Access subject verified at GET while the POST
grants the subject verified at POST without comparing them; a token still acts only as its own subject. Proposal:
reject approval when the subject changed and restart consent. Route through planning; not built here.
gate: pending the rev-9 independent re-check; on PASS `approved` (held, red-zone auth). Deployment, the reconnect exception and Alyssa's activation are owner decisions.
  - rev 4 REJECT: inherited API-origin overrides and config account_id precedence; unknown traffic state when the
    post-deploy readback fails. -> rev 5: API-origin/credential overrides stripped, verified config passed explicitly
    (refused with account_id/env), pinned PowerShell rollback fallback; every non-confirmed promote/rollback outcome
    STOPs with TRAFFIC STATE UNKNOWN or the actual state plus reconciliation; G4 adds Alyssa's existing-connection
    read; PowerShell function renamed (H collides with Get-History alias); pruning wording aligned.
  - rev 5 REJECT: Wrangler auto-loads .env/.env.local into process.env (can restore stripped overrides); other
    destination variables (compliance region, OAuth token URL/auth domain); fallback rollback unpinned. -> rev 6:
    allow-list child environment (OS profile/temp/login variables only), explicit empty --env-file, refusal while
    .env/.env.local/.dev.vars exist, pinned Wrangler 4.149.0, manual fallback replaced by the dashboard rollback;
    module token account must equal the pinned account; reconciliation commands printed with full arguments.
  - rev 6 REJECT: Worker runtime configuration (compatibility date/flags) not verified; a changed wrangler.jsonc
    could drop global_fetch_strictly_public (CIMD) with an identical index.js. Concurrency claim overstated; rollback
    reconciliation lacked `live old` and dashboard confirmation. -> rev 7: wrangler.jsonc pinned by sha256; runtimeExact
    (2026-10-09, [global_fetch_strictly_public]) in every version check (live preflight PASS includes it); concurrency
    text states the actual re-checks and a serial-run rule; rollback reconciliation includes `live old` and dashboard
    confirmation. Negative test: one-byte config change -> STOP sha256 mismatch.
  - rev 7 REJECT: G0b script-scoped fetch did not prove f7f96ac1's code; token typed on the PowerShell command line;
    promote/rollback let Wrangler PATCH live observability settings unverified. -> rev 8: G0b fetches by version id
    (?include=modules), requires result.id = f7f96ac1, one index.js module and f7f96ac1 at 100% before/after; token via
    masked Read-Host in try/finally; promote/rollback use a pinned traffic-only config (no observability/logpush/tail
    settings -> Wrangler 4.149.0 maybePatchSettings skips the PATCH), proven loadable by a preflight --dry-run (deployment
    list unchanged before/after: 10, d501ef4a). SHOULD-FIX: stage-failure recovery (do not re-stage; stop) documented and
    printed; Worker README links the TASK-040 runbook.
  - rev 8 REJECT: live Version URLs (if enabled) would expose the unverified upload at once; upload rewrites
    cf:service=/cf:environment= tags. -> rev 9: stage reads subdomain.previews_enabled (must be exactly false) and the
    script tags (no cf:service=/cf:environment=) via the read-only token immediately before uploading and refuses
    otherwise (nothing uploaded); G0b reports both in advance; token never reaches Wrangler (allow-list env). SHOULD-FIX:
    every failure after the upload begins prints the same do-not-re-stage instruction; promote's missing-approval text no
    longer says to re-run stage. Verified: stage without a token refuses before upload (versions list unchanged: 10,
    latest f7f96ac1).
  - rev 9 review (2026-12-03): **PASS**. Independent reviewer: fresh Claude instance, model `claude-opus-5-5`
    (effort xhigh), separate T3 conversation with no inherited builder context, read-only. Run on Claude Account 2 under
    a one-time owner-approved exception (main account out of usage; Codex unavailable until 2026-12-10). An earlier
    Claude rev-9 attempt on the main account stopped at its usage limit without a verdict and is not counted.
    Evidence: worktree HEAD ca69fa9, clean; helper sha256 1a2201ed...2d71 and wrangler.jsonc sha256 c2fd08ff...e56a match
    the runbook; `npm test` 62/62; `preflight` PASS (fingerprint b2eda994b4d8f524, runtimeExact true,
    trafficOnlyDeployDryRunOk true); `live old` PASS (scope chronasense:read); versions list 10, newest #14 f7f96ac1,
    deployment d501ef4a f7f96ac1 at 100%, unchanged after the dry-run. All eight earlier REJECT findings verified
    resolved with helper line evidence. Rev-8 fixes traced against Wrangler 4.149.0 (getWorkerSubdomain 164630-164644,
    preUploadApiChecks 180431-180436, applyServiceAndEnvironmentTags 169606-169626, tag PATCH only on change
    181457-181466); no other live-affecting side effect of `versions upload` for this config; `--var` values with
    colons survive (219859-219865). Release bundle differs from 7e019e7 only by the requiredScopes line;
    requiredScopes feeds only the metadata/401 challenge; per-tool scope checks (src/mcp.js:154-170), subject allowlist,
    per-subject signing unchanged; release revokes no grants. MUST-FIX: none.
    SHOULD-FIX (non-blocking, accepted for this release): (1) uploadSafety tag check treats a missing
    default_environment.script as "no tags" and api() does not check success === true; not exploitable because
    Wrangler's own destructuring throws on that shape before any upload; left unchanged so the reviewed helper hash
    stays valid. (2) TASKS.md TASK-040 constraint named scripts/deploy.mjs; aligned to the runbook in this commit.
    Gate: `approved` (red-zone: auth/OAuth scopes). Held for the owner's merge and explicit deploy approval.

## TASK-062 review · 2026-12-03 · explicit archive of a superseded never-sent phone Start (branch task-062-phone-start-resolution, 2491b0a..01501be)

Independent reviewer (claude2, review only; this account was used on owner approval relayed by the orchestrating thread).
Scope: Standards + Spec + data preservation/ownership, plus the owner's added direction (stopped-PC case, S1, recurrence).
Read: the TASK-062 contract (approved-local-correction-contract, qualification-metadata-scope), the full runtime diff
(`accounting-command.js` `archiveSupersededStart`; `index.html` `projectSupersededOrdinaryStart`,
`archiveSupersededOrdinaryStart` and the `renderTimeAckStatus` branch), the 24-case spec, ci.yml, CHANGELOG/TEST_REPORT.
I checked the incident capture for field names and revisions only. No contents were copied.

### Verdict: CHANGES REQUIRED. TASKS.md status should go back to `codex`; I left that to the coordinating thread. The gate stays `approved` (held, red zone) once the must-fixes pass.

The running-PC path is sound. It preserves data, stays inside ownership and is narrow. Three defects block approval. The
stopped-PC case is still a trap. A second future conflict on the same phone is refused for ever. The refusal message
tells the user to start a PC timer. The owner has rejected all three outcomes.

### What I ran (scratch copies under D:/t/rev062, nothing in the repo)
- **New spec:** 24/24 pass at 01501be. Served with the 2491b0a runtime it fails 24/24, but only with
  `ReferenceError: archiveSupersededOrdinaryStart is not defined`. That red proves the function is missing, not that
  the trap exists. The earlier independent review covers the Keep-server failure.
- **Mandatory suite** (`$MANDATORY_SPECS`, 1 worker): 520 passed, 0 failed (22.2 min).
- **Checks:** `npm test` exit 0, `npm run lint` exit 0, `check:www-parity` OK (112 files). The root and www mirrors are
  byte-identical.
- **Pins recomputed independently:** `build-release-artifacts.mjs --skip-android` gives web tree `e3f64b8e…` at 2491b0a
  (equal to the old pin) and `0287f07a…` at 01501be (equal to the new pin). For the bundle tree I took the
  `git -c core.autocrlf=false archive <c> www` export plus the two empty Capacitor files. That method reproduces the old
  pin `ffa26b71…` at 2491b0a and gives `031c1809…` at 01501be (equal to the new pin). The rules SHA is unchanged.
  ci.yml changes only the spec list, the 496→520 count and the two pins. No gate, job or baseline changed, and
  `ci-known-failures.json` and `firebase.rules.json` are untouched.
- **Incident shape:** the real head passes every coordinator predicate: lone head, `phase: conflict`,
  `ordinary-timer-source-changed`, `replannable: true`, `start-timer` with `ordinary {v:1, kind:'start'}`, 0 records and
  0 effects, no proposal/attempts/dependsOn/authority/source, no history references, and only its own
  `provisionalObserved` key (+17,474 ms). The peer is a running, non-focus timer at rev 48 > base rev 42, owned by
  another device in the same room. Away was re-stamped inactive 46→52 with `ownerRoom`, and Break inactive 42→48 without
  `ownerRoom`. Both pass the relaxed check. The phone's committed frame already follows the PC timer.

### Data preservation and ownership (running PC): verified
- **Order:** a pure dry-run projection runs first. Then the original operation and observation are written to the
  IndexedDB archive and read back by exact equality. The local state is rechecked. A durable
  `resolution: archive-unconfirmed-start` marker is saved with the evidence and `replannable: false`, so drain never
  resends it. Then the existing permanent fence is written, read back authoritatively with an unchanged peer timer, the
  state is rechecked, and one `commitProjection` (`fenced-reconciled`, `deliverEffects:false`, `settledWrites:{}`) runs.
- **Failure handling:** every failure before the marker leaves the envelope byte-identical, which the spec asserts for 15
  faults. Failures after the marker resume only from identical evidence. The original operation is never rebased, and
  nothing in storage is cleared.
- **History cut:** `cutHistory` never drops the record, because `op.resolution` is excluded and its id is pinned through
  `provisionalObserved`.
- **What the phone writes:** only `timeAckCancellations/<id>`. The tests assert that the PC timer, Away/Break and entries
  are unchanged, and that the entry count is exactly 0/1/2.
- **Account and device scoping:** the account is re-attached after every await. The page compares identity before any
  toast or render. Lock and two-tab behaviour settle exactly once.
- **Never landed:** the operation was never sealed (no proposal, no attempts). `namesOperation(raw)` rules out a receipt,
  and the permanent fence prevents any later landing.
- **Hard Rules:** no heartbeat, `doPing`, restore-order, `_todayRenderKey` or crash-IIFE code was touched. The projection
  is applied through the existing `commitProjection` → `apply` path.

### Away/Break relaxation: acceptable as written
It accepts only `same(now, before)`, or: `now` inactive, `before` inactive, `ownerRoom` null or this account, and a
strictly higher revision. These are refused:
- an active Away/Break
- a deleted state (`now == null`)
- a revision rollback or an equal revision with different bytes (the `aux-rewound` case)
- another account's room

An inactive state carries no time (`accountingConfirmedFrame` derives `awayActive` only from `active === true`). Any
Away time the PC logged would be an entry, and entries must match the server exactly. The phone writes no aux state, and
the second projection after the fence re-checks aux, so an Away that turns active mid-flow is refused. It cannot accept
a genuinely different live peer state.

### Must-fix
**M1 — the stopped-PC case is a permanent trap. Add one narrow branch, because the evidence is sufficient.**
A real Stop (`storage.js` `buildTimerPublication` with `stopped:true`) writes `timer = {running:false, stopped:true,
ownerDeviceId:null (absent in RTDB), lastTask:null, updatedBy:<stopping device>, ownerRoom, _csWrite{revision,
operationId:S}}`. Stop-and-log and intentional recovery write the logged entry in the same staged patch, so the entry
carries `_csWrite.operationId === S` (`validProposal` stamps every patch record with the operation id).

Scratch probe at 01501be with that realistic shape: the phone hydrates the stopped timer and the PC entry, still offers
"Archive unconfirmed attempt", and every press throws `peer-start-resolution-unproven`. The head stays in conflict, drain
keeps it, and the only offers are a button that always fails and a toast saying to start a PC timer.

The evidence proves what the owner asked:
- (a) **Superseded:** the timer revision is higher than the Start's `timerBefore` revision (existing check), and
  `updatedBy` is not this device.
- (b) **Stopped and its session confirmed:** the server holds `stopped:true`, and a confirmed entry carries the same
  operationId `S`. This proves the stop and its logged session were one atomic peer command. It does not prove the
  stopping device was the session's owner, because a stopped record has no owner field. That proof is not needed: the
  phone writes nothing but its fence.
- (c) **Never landed:** same proof as the running case.

Required change (`projectSupersededOrdinaryStart` only; the coordinator is unchanged):
```js
const timer = raw.timer || {}, stopId = timer._csWrite?.operationId;
const peerRunning = timer.running === true && timer.mode !== 'focus'
  && typeof timer.ownerDeviceId === 'string' && timer.ownerDeviceId !== operation.device;
const peerStopped = timer.running === false && timer.stopped === true && timer.ownerDeviceId == null && timer.mode == null
  && typeof timer.updatedBy === 'string' && !!timer.updatedBy && timer.updatedBy !== operation.device
  && typeof stopId === 'string' && stopId !== operation.id
  && Object.values(raw.entries || {}).some(e => e?._csWrite?.operationId === stopId && Number.isFinite(e.tsStart) && e.ts > e.tsStart);
// replace `!raw.timer?.running || raw.timer.mode === 'focus' || raw.timer.ownerDeviceId === operation.device`
// with `!(peerRunning || peerStopped)`; keep the ownerRoom, revision, aux, namesOperation and live-equality checks.
```
I applied this in a scratch copy. A stop with the entry archives (fence true, 1 entry, phone stopped). A stop without the
entry is still refused, and the 24 existing cases still pass.

Tests to add:
- a realistic stop (shape above) with an entry stamped S → archived, exact entries, timer and aux unchanged (compare
  with RTDB nulls stripped), fence true, survives a reload
- the same stop with no entry → refused, envelope byte-identical, no fence
- `updatedBy` equal to this device → refused
- an entry stamped with a different op → refused
- the stop arriving between the first inspect and the post-fence read → marker kept, and a retry completes

Replace the current `stopped peer` case, whose `{...peer, running:false}` shape no real client writes.

Still not provable, so it stays refused (I propose no weakening):
- a stop that logs no entry (a session under 1 minute, or discard/reset)
- a later re-stamp of the stopped timer by another operation
- a peer on a version that does not co-stamp
In these cases the server holds only "another device wrote a newer stopped timer". No confirmed artifact proves a peer
session or its stop. **Missing evidence:** a confirmed record, written atomically with the stop, that names the stopped
session. Covering it would need a data-model addition (for example a stop receipt). That is outside this task and is an
owner decision.

**M2 — after one archive, every later superseded Start on that phone is refused for ever.**
Eligibility requires `Object.keys(state.provisionalObserved).every(key => key === id)`. Nothing removes
`provisionalObserved` keys of settled operations (`commitProjection` keeps them, and `cutHistory` pins them).

Scratch probe: archive one Start, let the peer stop, then make a second stale Start against a new peer timer. Before the
second press, `provisionalObserved` holds both ids, and the press refuses (queue stays at 1). By code reading (not probed), any phone that ever had an
observed offline Start that later landed normally is in the same position. The incident phone (one key) is unaffected
today, but would be trapped by the next equivalent conflict.

Fix the eligibility check. Do not prune storage:
- allow other keys only when each belongs to a `state.history` operation in `local-applied` or `fenced-reconciled`
- keep refusing keys that belong to queue, intake or source operations

Test: two sequential occurrences on one page and after a reload, and a lingering key of a settled normal Start.

**M3 — the copy must not steer recovery to "start a PC timer".**
Both refusal toasts say "archive needs a confirmed running timer on the other device". Replace them with a neutral
retained message, for example "Attempt retained; the other device's confirmed state is not proven yet. Use Check now,
then try again." After M1, the stopped case resolves in the same click. If you need a separate message for the refused
no-entry stop, name what is missing and do not tell the user to act on the PC.

### Should-fix (non-blocking)
- **Missing refusal tests:**
  - a server record stamped with the Start's operation id (`namesOperation`, the "receipted" case in the contract)
  - Focus active or `raw.timer.mode === 'focus'`
  - a history record that names the id
  - a real uid switch (the current case only bumps the generation)
- **UI gate:** gate the status branch on `head.device === syncedDeviceId` and the head's uid. Today a lone head from an
  old device id shows the archive button, which always refuses, and hides the generic recovery.
- **Confirmation:** the fence is irreversible. A two-step confirm, matching Keep server's arm/confirm, would be
  consistent.
- **Second-tab toast:** when another tab has already archived the head, the second tab shows the refusal toast. Show
  nothing, or "already archived", instead.
- **CODEMAP:** CODEMAP.md does not list the three new functions. Claude owns CODEMAP.md and will add them after the
  rework settles the line ranges.

### Wider-suite outlier: daily-use-reliability S1 ("expired-timer recovery reopened ONLINE clears the heartbeat")
**Conclusion: this is a test race that already exists on base. The diff does not cause it. The baseline is unchanged.**
- **Mechanism:** `handleRecovery` is async. It awaits `stageAccountingObservation` → `coordinator.submit` → `drain`,
  which takes the account Web Lock (`TimeAckCore.webLock`, which goes through the browser process). Only then does it
  call `_stopHeartbeat`. The test reads `localStorage` right after `click()` with a non-retrying `toBeNull()`. The value
  CI received, `1791939900003`, is exactly the heartbeat written at T0+5 min, so the handler had not finished yet.
- **Reproduction:** with Web Lock grants delayed by 50 ms or 300 ms, S1 fails 6/6 on base and 6/6 on head, with the
  same received value. With no injected delay at 4 workers it failed 1/6 on **base** and 0/6 on head.
- **Load runs:** at 8 workers × 40 repeats × 2 rounds it passed 80/80 on base and 80/80 on head.
- **CPU throttling does not reproduce it** (20× throttling: 0 premature reads on either). The cause is latency in the
  browser-process lock, not renderer CPU.
- **Relation to the diff:** the diff adds only synchronous work (one snapshot read) inside `renderTimeAckStatus`, which
  this path calls. No await, no lock and no heartbeat code changed. Click→clear medians at cpu=1 and cpu=6 match within
  noise.
- **Recommended test fix** (separate task, not done here): `await expect.poll(() => state(page).then(s => s.heartbeat)).toBeNull()`.
  F-2 and F-3 share the pattern.

### Owner questions
- **Case 1, PC timer running when the user presses:** correct and safe as built. The attempt is archived, the phone
  follows the PC, and nothing is written except the fence.
- **Case 2, PC timer already stopped:** a trap at 01501be. M1 adds a safe recovery for every stop that logged its
  session. A stop with no entry stays refused, for the missing evidence stated in M1.
- **Recurrence:** after M1–M3, the correction covers future lone never-sent Start conflicts against a running peer or a
  logged peer stop, repeated occurrences, and reloads (a marked head resumes). It does not prevent the conflict, which
  cannot be prevented offline. These cases still trap the phone, outside this contract:
  - an offline Start **plus** a later offline Stop or other child (a queue of 2; descendants are excluded by contract).
    This is the most likely real recurrence and needs its own owner-approved task.
  - a peer in Focus, or Away/Break active (refused until it ends)
  - a peer stop with no entry (M1)
- **Stopped-PC open risk recommendation:** this is a must-fix, not acceptable. The workaround (start a PC timer) adds
  artificial data and is rejected by the owner, and the evidence for a safe branch exists.

### Reviewer changes
None to code, tests or CI. Only this REVIEW.md entry. All scratch probes stayed in D:/t/rev062 (outside the repo).

**Gate when the must-fixes pass:** `approved` (held). This is red zone: accounting command lifecycle, a permanent
server fence, the entry/timer projection, and the AI Dev OS release pins. Never `done` or auto-merge.

## TASK-062 re-review (round 2) · 2026-12-03 · branch task-062-phone-start-resolution, a74ac51..c9c85ae (overall 2491b0a..c9c85ae)

Independent reviewer (claude2, review only; this account was used on owner approval relayed by the orchestrating thread).
Read: the TASK-062 contract, the round-1 must-fixes M1–M3 and should-fixes, the round-2 runtime diff (`accounting-command.js`
eligibility; `index.html` `projectSupersededOrdinaryStart`, `archiveSupersededOrdinaryStart`, the `renderTimeAckStatus`
branch), the 37-case spec, ci.yml, CODEMAP block, CHANGELOG/TEST_REPORT round 2. Incident files: field shapes only.
Scratch work stayed in D:/t/rev062r2. Two temporary scratch specs were run in the worktree and deleted (the worktree is clean).

### Verdict: APPROVED. Gate `approved` (held, red zone). TASKS.md TASK-062 status is set to `approved`. No must-fixes.

M1–M3 are fixed as specified. Both owner cases are safe with the PC on the **live** build. Nothing else is written.

### Live PC (2491b0a) Stop stamp: YES, verified by code and by a mixed-build emulator run
- **Code at 2491b0a:** the Stop button calls `stopAndLog()` (index.html:307 and :7503). An ordinary running timer goes
  to `captureOrdinaryTimer('stop')` (index.html:4634–4636). That function drafts the logged entry and the stopped timer
  into ONE input (index.html:3863–3884, `extra:{stopped:true, lastTask:null, ownerRoom}`). The coordinator's
  `validProposal` refuses any patch record not stamped with the operation id (accounting-command.js:459–462). So the
  stopped timer and the entry it logs carry the same `_csWrite.operationId`.
- **Mixed run:** the PC page was served the exported 2491b0a tree and the phone was served c9c85ae, against one RTDB
  emulator. The PC pressed the real Stop (`stopAndLog()`) after 10 minutes. On the server:
  - `timer {running:false, stopped:true, updatedBy:'peer-device', no owner/mode, rev 2, op S}`
  - `entries/e_<ts> {_csWrite.operationId: S, rev 1, tsStart < ts}`
  On the phone: status offered `Check now` and `Archive unconfirmed attempt`; arm → confirm gave "Attempt archived as
  unconfirmed; following the other device"; queue empty; IndexedDB archive present; fence true; server timer and
  entries byte-equal to what the PC wrote.
  - The same result holds after the PC reloads (no re-stamp of the stopped timer or entry).
  - PC still running: archived, and the phone follows the PC.
- **Conclusion:** case 2 is NOT refused on the real devices. It resolves whenever the PC Stop logged its session and
  that entry has not been edited since.

### M1 stopped-peer branch: verified, including attempts to break it
The predicate is exactly the round-1 evidence: running false, `stopped:true`, no owner or mode, `updatedBy` another
device, Stop op ≠ the Start's id, and a confirmed entry with that same op id, a finite `tsStart` and `ts > tsStart`. The
ownerRoom, revision, aux, `namesOperation` and post-fence live-equality checks are kept.

Every refusal below left the envelope unchanged, wrote no fence, and showed the neutral toast.

| Attempt | How it was checked | Result |
|---|---|---|
| Entry from an unrelated op | spec | refused |
| Stop by this same device | spec | refused |
| Stop with no entry | spec, and a live-build PC stop under 1 minute | refused |
| Discard/reset on the live PC (`resetTimer`: stopped timer, no entry) | mixed run | refused |
| Logged entry later **edited** on the live PC (entry re-stamped by the edit op) | mixed run | refused |
| Logged entry later **deleted** on the live PC (entry re-stamped by the edit op) | mixed run | refused |
| Stopped timer re-stamped by a later op | probe | refused |
| Foreign `ownerRoom` | probe | refused; the phone also never commits that timer |
| Revision rollback | revision check kept; round-1 `aux-rewound` case | still refused |
| Account switch | spec | refused |
| Stop landing between the first read and the post-fence read | spec | marker kept; the retry completes |

### M2: verified
- **Code:** other `provisionalObserved` keys pass only when a `state.history` record with that id is `local-applied`
  or `fenced-reconciled`. Queued, intake and source work is still refused by the unchanged guards
  (`queue.length === 1`, no captures, no failed captures, no sources, no effects). Any other key (an orphan, or an
  operation in another phase) still blocks. Nothing is pruned or deleted: the diff changes only the predicate.
- **Spec:** two sequential conflicts on one page both archive. Both evidence records read back from the envelope and
  from IndexedDB, both fences are true, and the result is the same after a reload. A lingering key of a normally
  landed Start does not block.

### M3 and should-fixes: verified
- **Copy:** the refusal toast is neutral ("Attempt retained; it can't be archived yet. Use Check now and try again.").
  No copy points to the other device.
- **Two-press confirm:** the first press only arms the action (no fence). The second press passes the rendered head id.
- **UI gate:** the branch requires `head.device === me.device && head.uid === me.uid`. A head from an old device id
  keeps Keep server version.
- **Second tab:** gets "Attempt already archived as unconfirmed".
- **Safety messages:** they still win, because `safetyHeld` is unchanged.
- **Refusal tests:** the four added refusals (receipted, Focus peer, history naming the id, uid switch) pass. CODEMAP
  now has the TASK-062 block.

### Data preservation, ownership, isolation, entry counts: re-checked after round 2
- **What the phone writes:** only `timeAckCancellations/<id>`, in every spec case and every mixed run. Timer, entries
  and Away/Break are byte-equal to the peer's.
- **No confirmed entry from the attempt.** Entry counts are exact: 0/1 in the spec cases, and 1 then 2 in the owner
  scenario, where a later phone Start/Stop logs exactly one new entry.
- **Evidence kept:** the original operation and the 17.474 s observation are kept in the history record and in
  IndexedDB.
- **Ownership checks are not weakened:** the running branch is unchanged, and the stopped branch requires another
  device, this room and a newer revision.

### ci.yml: verified
Only these changed:
- the mandatory spec list and count, 520 → 533 (`--list`: 533 tests in 12 files)
- the comment
- the two pins

I recomputed the pins with my own script: `git archive <c> index.html www`, `computeClosure` + `sw.js` (web), and
`www` + two empty Capacitor files (bundle).

| Commit | Web tree | Bundle tree |
|---|---|---|
| 2491b0a | `e3f64b8e…` | `ffa26b71…` |
| 01501be | `0287f07a…` | `031c1809…` |
| c9c85ae | `031fcf0e…ebdb` | `f273c113…d328` |

- The c9c85ae pins match ci.yml. The 2491b0a and 01501be values match the earlier pins, which validates the method.
- The rules SHA `93f0a774…` is unchanged.
- Jobs, gates, `WIDER_COUNT 1111`, `scripts/` and `firebase.rules.json` are unchanged.
- The bundle pin is a proxy for the APK-extracted tree. Hosted CI must confirm it.

### Runs (logs in D:/t/rev062r2)
- **New spec at c9c85ae:** 37/37 and 37/37 (1.3 min each).
- **Red at 2491b0a:** 36 failed / 1 passed. Most fail with a missing function, but both owner scenarios show the real
  trap through the UI: `pending ["start:conflict"]`, offered `["Check now","Keep server version"]`, the generic
  unconfirmed status, fence null, nothing archived.
- **Red at 01501be:** 11 failed / 26 passed. The stopped-and-logged owner scenario shows the stopped-PC trap: Archive is
  offered, the Start stays in conflict, the fence is null and the next Start/Stop returns false. The other failures are
  the new copy, UI, M2 and gate cases.
- **Mandatory suite:** 533 passed / 0 failed (23.5 min, 1 worker, run concurrently with other probes).
- **`npm test`:** exit 0, 0 failures, 1 existing skip.
- **Lint:** exit 0 (0 errors, 172 existing warnings).
- **Parity:** 112 files byte-identical. The root and www runtime files are identical.
- **Mixed-build runs:** 9 cases, all as described above.

### Wider-suite outlier: `accounting-storage-durability` "failed capture shows the actual count…"
**Conclusion: this is a test-harness race in the Chrome DevTools Protocol and Playwright that already exists on base.
The app does not navigate and the Stop completes correctly. The diff cannot affect it. The baseline is unchanged.**

**Reproduced on both, under the same load.** Base and head ran at the same time, each with `-g` on this test,
6 workers, repeat-each:
- 12 each: base 1/12 and head 1/12 failed, with the identical error at line 174
  (`page.evaluate(() => stopAndLog())`).
- Location-neutral, with both trees exported to D:, 30 each: base 1/30 and head 1/30.
- Head served from C: failed somewhat more often (8/90 against 2/90 on D:). That is not significant (Fisher p≈0.1),
  and it disappears when both run from the same disk.

**Mechanism:**
1. **The raw protocol error is not a navigation.** I ran with `DEBUG=pw:protocol`. The `Runtime.callFunctionOn
   (awaitPromise:true)` for that evaluate returned `{"code":-32000,"message":"Promise was collected"}`.
   Playwright 1.61's `rewriteError` (playwright-core coreBundle.js:35101–35102) turns every non-JS, non-session-closed
   protocol error into "Execution context was destroyed, most likely because of a navigation."
2. **No navigation happened.**
   - The Playwright trace has no new document request and no frame event.
   - After the error, the page still had a window marker set just before the call, with the same `timeOrigin` and URL.
   - The after-failure snapshot is the same URL.
3. **The app finished the Stop.** I watched the chain with weak-only instrumentation (FinalizationRegistry, which does
   not change reachability). In all 4 instrumented failures (3 head, 1 base):
   - `stopAndLog`, `captureOrdinaryTimer`, `coordinator.submit`/`drain`, every Web Lock request and every fetch
     **resolved**.
   - The Stop promise resolved `ok` about 470 ms after the call. V8 collected it only afterwards.
   - `running` is false, and the account heartbeat key is gone, so `_stopHeartbeat` ran (Hard Rule 4 holds).

   The protocol reported the awaited promise as collected even though the page settled it. This is a garbage-collection
   race between the inspector's weak handle and delivery of the result, under the memory pressure of about 12 parallel
   browsers. The Stop evaluate is the longest and most allocation-heavy await in this test, so it is the one that loses.
4. **Why the diff cannot affect it.** The diff does not touch `stopAndLog`, `captureOrdinaryTimer`,
   `ordinaryCaptureSettles`, `submit`/`drain`/`lock` or the transport. The only diff code on this path is the
   synchronous superseded-head check in `renderTimeAckStatus`. That check is false here, because the head is a
   page-held Start and not a conflict. It adds only one small `accountingIdentity()` clone; `snapshot()` was already
   called at base.

**Recommended test fix (separate task, not done here):** do not return the long Stop promise from `page.evaluate`.
Start it, store its result on `window`, and use `expect.poll` to wait for the result.

### Sub-cases that remain refused (correctly), with the missing evidence
In all of them the phone keeps the Start, writes nothing and shows the neutral retained toast.

| Sub-case | Missing evidence |
|---|---|
| A PC Stop that logged no entry: session under 1 minute, or Discard/reset (both verified with the live build) | A confirmed record, written atomically with the Stop, that names the stopped session |
| A PC Stop whose logged entry was later edited or deleted on the PC (verified with the live build: the edit re-stamps the entry) | Any confirmed record that still carries the Stop's operation id. Only the Stop's own co-stamped record proves it, and it was overwritten |
| A stopped timer re-stamped by a later operation | The Stop op id on the timer, matched by a co-stamped confirmed entry |
| A stopped timer of another account room | Same-account ownership |
| A stop written by this same device | A peer session (none exists) |
| A peer in Focus, or Away/Break active | A settled inactive peer state; refused until it ends |
| An offline Start **plus** a later offline child (a queue of 2) | Outside this contract; needs its own owner-approved task (the most likely real recurrence) |

### Should-fix (non-blocking; owner decision)
- **Refusal copy for permanent cases.** The same toast says "try again" even where a retry can never succeed: the
  no-entry stop, an edited or deleted entry, a re-stamped timer. The owner asked that unsafe sub-cases stay refused
  with the precise missing evidence. That evidence is recorded here and in TASKS.md, but the phone does not show it. A
  distinct neutral message would avoid a pointless retry loop, for example: "Attempt retained; the other device's stop
  has no logged session to confirm it." It must not suggest acting on the PC.
- **Regression for the live-PC case.** Add a mixed-build owner scenario (PC served the 2491b0a runtime) to the spec,
  so the live-PC Stop stamp is checked in CI and not only in this review. The PC may still be on the old cached build
  when the recovery is run.
- **Real-incident note.** The 4:05 AM case is case 1 (the PC was last confirmed running), which resolves. If the owner
  stops the PC first, the archive also resolves, as long as the logged entry is not edited before the phone archives.

### Reviewer changes
This REVIEW.md entry, and TASK-062 `status: review` → `approved` in TASKS.md. No code, test or CI changes.

**Gate: `approved` (held).** This is red zone: the accounting command lifecycle, a permanent server fence, the
entry/timer projection, and the release pins. Not `done`, no auto-merge. The human merges after hosted CI (APK bundle
tree) and the real phone/PC workflow (TASK-062 Phase 2). No push, merge, deploy or production access was done in this
review.

## TASK-063 review · 2026-12-06 · M1 truthful startup + cross-device acceptance (branch task-063-m1-startup-acceptance, 0063549..7df5b43)

Reviewer: Claude (independent; did not build it). Evidence: `D:/ChronaSenseQualificationEvidence/20261206-task063-review/`.
Every number below was re-run by the reviewer, with TMP/TEMP=D:/t. No production access, real account, push or merge.

**Verdict: CHANGES REQUIRED.** The runtime part (A1/B1/B2/D1) is correct and I would approve it as it stands. The
must-fix items are all in the test harness. The C2 gap judge accepts any failure in a listed gap scenario, not the
recorded one, so a new failure inside a gap scenario would be waived silently.

### What I verified

**B1/B2 truthful sign-in: correct.**
- `index.html:9-146` is the head script. It reads one boolean key, `ta3-auth-session-hint`. It holds no uid or email.
  The startup spec asserts that the hint and the stored profiles contain no uid, email or display name.
- `storage.js:1243` sets the hint on a user report and removes it on a null report. A null report always selects
  `signin`. Sign-out and first visit show the button immediately (spec cases 2, 3 and 5).
- With a hint, the button appears after 15 s under "Still restoring your session...".
- A signed-out user can't be left on the spinner:
  - auth reports null → button;
  - auth never reports (SDK fails to load, or INIT throws before `initAutoSync`) → button at 15 s. Today that case
    shows a button that cannot work anyway.
  - `authResolved` cannot throw: every storage call inside it is wrapped in try/catch.
- Account binding, `teardownRoomListeners()`, `rebindAccountLocalState()`, the overlay show/hide lines, the provider and
  persistence are untouched. The diff only adds three optional calls (`storage.js:1243/1254/1275`).
- The overlay still covers the app until the existing handler hides it, after the account is bound, so another
  account's state cannot flash.
- An account switch (A → null → B, or A → B) behaves as before. The hint is not tied to an account.
- No code enumerates `ta3-` keys in a way that could sync or scope the hint. I checked the only two
  `localStorage.key()` loops (`index.html:9606`, `personal-day-boundary-diagnostics.js:82`).

**A1 profile store (IndexedDB): cannot affect accounting.**
- It opens IndexedDB only at first idle, after My Day renders, as one capped record. It never uses localStorage, so the
  storage-wall quota is untouched.
- Every call is in try/catch. Spec case 7 breaks `indexedDB.open` and refuses the hint write; sign-in still works.
- Hard Rule 6: the heartbeat crash-detection IIFE is unchanged and still runs before any app init. The head script
  runs earlier but reads only the hint and sets an attribute; it touches no heartbeat, timer or entry key.
- Hard Rule 8: the `renderToday` wrap (`index.html:14578`) only reassigns the function, before `initAutoSync()`. It
  makes no call, so the timer-restore → `renderToday()` order is unchanged.
- Rollback: 0063549 ignores the hint key and the IndexedDB database. Nothing account-scoped or synced is written.

**D1 startup cost: not meaningful.**
- `scripts/startup-profile.mjs`, 2 interleaved rounds of `--runs 3` per ref: 6 launches per configuration.
- Medians in ms, 0063549 → 7df5b43:

| configuration | auth | ready | first idle | long tasks | long-task ms | false sign-in ms |
|---|---|---|---|---|---|---|
| signed-in warm | 3237 → 3263 | 3331 → 3341 | 3396 → 3406 | 3 → 4 | 287 → 327 | 2650–2721 → **0** (6/6) |
| signed-in cold | 3299 → 3328 | 3436 → 3469 | 3543 → 3579 | 5 → 5 | 1235 → 1236 | 2759–2922 → **0** (6/6) |

- Signed-in warm is within +10 ms on ready and idle. Signed-out cold/warm is ±50 ms in both directions between rounds.
- The only consistent change is about one extra long task on a warm signed-in launch (+40 ms in total). That is
  within noise, but worth checking on a real device.

**C1/C2 harness: real, but the judge is too loose.**
- The 11 mandatory scenarios genuinely assert the contract:
  - two real app pages in two contexts, on one synthetic uid against the real RTDB emulator and rules;
  - exact entry lists by `tsStart` on both devices and on the server;
  - reloads of both devices;
  - a deleted entry is absent after reload on both devices and on the server;
  - tasks checked by id, title, time and done.
- `tests/cross-device-acceptance.spec.js` 3× at HEAD: 16 ran, 11 passed and the same 5 gaps failed each time. The judge
  exited 0 in all 3 runs. The ACCEPTANCE GAP sections are byte-identical across my runs. Failing assertions:
  C1-2 ×2 "stops the timer on both devices (Stop returned false)" (everything still running); C1-5 "both devices
  show the same single running timer" (loser shows its own task); C1-7 ×2 "shows the running task confirmed by …"
  (stale device shows its own offline intent and start).
- Judge negative checks, mutating a real report: a listed gap that passes, a mandatory failure, a mandatory flaky, a
  dropped mandatory, a dropped gap, a skipped gap, count 15 and count 17 all exit 1. A failure can't be turned into a
  pass.
- **Classification of "Stop on the non-owning device is refused".** This is real behaviour of the app's intended
  ownership design, and the test bypasses the intended Take over path.
  - On the non-owning device the UI offers no Stop at all. The primary action is "Take over" (`takeOverActiveTimer()`),
    and the banner says "View only until you take over". The test calls `stopAndLog()` directly.
  - The reviewer ran a probe that was not committed: Take over → Stop on the other device, both directions. Each time
    both devices stopped, exactly one server entry was written with the original `tsStart`, and still exactly one on
    both devices after reload.
  - So this is a real gap against the owner's contract ("Start on phone, Stop on PC" in one action), but there is no
    data loss: today's path is two presses.
- The other 3 gaps are real product failures, correctly classified as M2:
  - C1-5: the devices still disagree after 10 s, and the loser's queue holds `unknown`/`original-source-changed`.
  - C1-7: the stale device stays on its paused provisional intent with `conflict`, until the TASK-062 archive button.

**C3/E1 CI: correct.**
- Baseline not weakened. The pins reproduce exactly with the builder's method (`build-release-artifacts.mjs
  --skip-android --commit`; bundle = `git archive www` plus the two cordova files from an earlier artifact):
  - web 0063549 = 031fcf0e… (old pin) and 7df5b43 = b4425ca9… (new pin);
  - bundle 0063549 = f273c113… (old) and 7df5b43 = f99ea40d… (new);
  - between them the web trees differ only in `index.html` and `storage.js`. Rules SHA unchanged.
- `acceptance-gaps` and `acceptance` are both in `release-gate.needs`. ACCEPTANCE_SPECS are excluded from the wider
  shards, so WIDER_COUNT stays 1111. MANDATORY_COUNT stays 533.
- npm test exit 0 (node:test 2580 pass, 0 fail, 1 skipped). Lint: 0 errors, 172 existing warnings. Parity OK
  (112 files).
- Mandatory accounting suite: 533/533, `required 533` exit 0.
- `tests/startup-truthful-signin.spec.js` 3×: 7/7 each run, `required 7` exit 0.
- Wider suite once at 7df5b43 (`ci-run-wider.mjs 1 1`, `legacy 1111`):
  - 1111 ran, 812 passed, 299 failed: 297 known, 2 history-only, **0 outside the baseline**.
  - 103 "UNMET ACCEPTANCE" lines.
  - The known intermittent `accounting-storage-durability` "failed capture shows the actual count…" (assertion at
    line 174) **passed in this run**. It did not recur; it is reported, not hidden.
- **Reviewer change to the baseline.** The 17 "baseline tests now passing" passed in the wider run and in 3 further
  repeats (`--repeat-each=3 --workers=3`), 4/4 each. I removed them from `scripts/ci-known-failures.json` (314 → 297
  recorded), so they are now required. 4 of them are critical cross-device tests in `daily-use-reliability`.
- Re-judging my wider report against the new baseline: exit 0, 0 outside, 0 now-passing.
- The TASK-063 CHANGELOG line "ci-known-failures.json is unchanged" is superseded by this reviewer change.

### Must-fix (status → codex)
1. **Pin each gap to its recorded failure** (`scripts/ci-test-report.mjs:79-80`, `scripts/cross-device-acceptance-gaps.json`).
   - Today any failure of a listed test counts as "the gap". Proof: at 9dfc597 the C1-5 `observed` text said "Both
     devices converge on the same running timer", which was false. The judge still passed it (`acc-base-*.summary.md`
     against my runs); the text was only corrected by hand in ebd0ab5.
   - Fix: add the expected failing assertion message to each gap (for example `"failing": "phone shows the running task
     confirmed by pc"`). The judge must treat a listed test that fails with any other first error as a blocking
     unlisted failure.
   - Add a negative check for that case, next to the existing judge checks.
2. **Gate the safety invariants that still hold inside the gap scenarios, before the gap assertion.** They now run
   after it, so they are never evaluated while the gap fails. Use hard expects, so that under item 1 a violation is a
   different, blocking failure:
   - C1-2 non-owner Stop (`tests/cross-device-acceptance.spec.js:255`): the refused Stop writes no entry anywhere, and
     the server timer keeps running with the original start. Nothing is lost.
   - C1-5 simultaneous start (`:359`): no entry is created (`:363` moved first), and the server holds exactly one
     running timer.
   - C1-7 (`:448`): the server keeps the winner's timer with 0 entries (`:451`), and the original intent is retained
     (`:458`). Both move before the "recovers" assertion.
3. **Correct the C1-2 gap text.** Record that the non-owning device's UI offers no Stop, only "Take over", and that the
   test presses `stopAndLog()` directly. Also record that the intended Take over → Stop path yields exactly one entry
   with the original start (reviewer-verified above). The owner can then see that the gap is "one-press Stop on
   another device", not "Stop loses time".

Re-run after the fix: the acceptance spec 3× plus the judge negative checks (gap with a different failure, plus the
existing ones). No runtime change is expected, so the pins, mandatory and wider results above stay valid as long as
`index.html` and `storage.js` are byte-identical.

### Should-fix (non-blocking)
- Add a mandatory scenario "Take over then Stop on the other device → exactly one entry, also after reload", in both
  directions. It passes today, and it is the only way to stop from the other device until M2.
- The "phone" context uses a desktop user agent: a phone-owned timer shows as "💻 Desktop is active" on the PC. Give the
  phone context a mobile UA with `isMobile`/`hasTouch`, so mobile code paths are exercised.
- Upload the acceptance JSON and the per-scenario evidence as CI artifacts.
- `storage.js:1243`: wrap the `authResolved` call in try/catch at the call site. It cannot throw today, but measurement
  code should never be able to block the auth handler. The long-task observer is never disconnected (nit).
- DECISIONS.md: add an entry for "startup profile in IndexedDB, not localStorage (storage-wall quota)". Claude owns
  this; it is not done in this review.

### Not verified
Hosted CI (the new jobs have never run on GitHub), the packaged release spec and APK, a real Android or PC device,
the real Firebase Auth restore timing and its event order (the stub reports once; a null-then-user sequence on
Android would show sign-in for that launch and clear the hint), and mixed-build two-device runs (M1 writes nothing
synced, so none is expected).

### Reviewer changes
This entry; TASK-063 `status: review` → `codex`; and `scripts/ci-known-failures.json` (17 genuinely passing tests
removed). No runtime, test or CI workflow change. Gate when re-approved: **`approved` (held)**. This is red zone:
auth UI at startup, the `onAuthStateChanged` handler and the release CI gates. It is not `done` and does not auto-merge.

## TASK-063 re-review (round 2) · 2026-12-06 · branch task-063-m1-startup-acceptance, 1da0817..5d1536b (overall 0063549..5d1536b)

Reviewer: Claude (independent; did not build it). Evidence: `D:/ChronaSenseQualificationEvidence/20261206-task063-review/round2/`
(`chain.sh`, `chain.log`). I re-ran every number below myself, with TMP/TEMP=D:/t. No production access, real account,
push or merge. No runtime, test or CI file was changed. The scratch probe specs were generated, run and deleted, and
their generators are in the evidence folder.

**Verdict: CHANGES REQUIRED (one must-fix).** Round-1 must-fix 1–3 and every should-fix are done correctly. But the new
mandatory scenario "C1-2 takeover pc->phone" is flaky: it failed in 2 of my 3 full acceptance runs, so the release gate
would fail intermittently.

### Round-1 items: verified
**Must-fix 1, gap judge pinned: done.**
- `scripts/ci-test-report.mjs` waives a listed gap only when the test is `unexpected` and every attempt's first error
  line equals the gap's `failing` text. ANSI colours and the "Error: " prefix are stripped before comparing.
- A gap list with no `failing`, or a blank one, is itself blocking.
- The self-test `scripts/ci-test-report.test.js` passes 14/14.
- My own negative reports were mutations of the builder's real `acc-head-1.json`
  (`reviewer-judge-negatives.mjs`, `judge-neg/`). The unmodified report exits 0. Each of these exits 1:
  - the gap text with changed letter case;
  - a C1-7 gap failing at its retention invariant;
  - a thrown TypeError inside a gap;
  - a gap with no recorded error;
  - a gap with an empty results array;
  - Stop returning `"pending"` instead of `false` (the recorded text embeds the return value);
  - a mandatory scenario failing with exactly a gap's recorded text;
  - a gap list missing `failing` on one gap;
  - a gap list whose `failing` is whitespace only.
- My real runs also exercised the judge: runs 2 and 3 correctly exited 1 on the unlisted mandatory failure (below).
- Nit: the judge reads only `errors[0]` of each attempt. If an attempt fails at the recorded line and also has a
  second error (for example a failing afterEach evidence write), that second error is waived with the gap. Reported
  only; the spec uses no `expect.soft`.
- The `package.json` change is acceptable scope. It is one appended `&& node --test scripts/ci-test-report.test.js`,
  and `npm-test-wiring.test.js` requires every `scripts/*.test.js` to be in the npm test chain. The change is also
  declared as a deviation in the CHANGELOG.

**Must-fix 2, invariants before the gap assertion: done, and they are meaningful.**
- C1-2 (refused Stop, `:265-273`):
  - the invariant runs only when Stop returned `false`, which is the recorded case. Any other return value changes the
    gap message, and that blocks;
  - there is no entry on the server or on either device;
  - the server timer is running with the original task and `taskStartTime`.
- C1-5 (`:418-421`): no entry on the server or on either device, and the server timer is running for one of the two
  pressed tasks.
- C1-7 (`:513-523`):
  - the server keeps the winner's task, its start and 0 entries;
  - no invented entry appears on the stale device;
  - the original intent is retained in the queue, history or archive, and is visible in the page text.
- I broke two invariants in a scratch copy: an invented server entry in C1-5, and a lost intent in C1-7. The judge
  exited 1, with both listed under "failing somewhere other than their recorded assertion (blocking): 2" and attempt 1
  showing the invariant's message (`invariant-break.*`).

**Must-fix 3, C1-2 gap text: accurate.**
- `index.html:261/263/8268` holds "View only until you take over." and "Take over here".
- `stopAndLog()` is pressed directly and returns `false`; nothing is written. The text names the mandatory Take over
  scenario.

**Should-fix items: done.**
- New mandatory "C1-2 takeover" in both directions. It asserts:
  - Take over accepted and ownership moved, with the same task and original start;
  - Stop accepted, and both devices and the server stopped;
  - empty queues;
  - exactly one entry with the original `tsStart` on the server and both devices, again after reloading both.
- Phone identity:
  - the trace shows the context running the Pixel 7 Android UA with `isMobile: true`;
  - server timers record `deviceName` "phone" and "PC" (8/8 each in run 1).
- CI artifact upload added; the judge step no longer pipes its exit code.
- try/catch at the call site (`storage.js:1243/1255/1276`, www parity).
- DECISIONS 48 is accurate: database `chronasense-startup-profile`, store `launches` (`index.html:21`), hint key
  boolean only.
- The CHANGELOG correction (314 → 297) is present.

**Runtime and pins: verified.**
- Since my round-1 review (7df5b43), the only runtime change is f60154e: `storage.js` and `www/storage.js`. `index.html`
  is byte-identical.
- Web tree, from `build-release-artifacts.mjs --skip-android --commit`: 7df5b43 = b4425ca9… (old pin), and f60154e and
  HEAD both = `112923f3…9b49ace`, which matches ci.yml.
- Bundle tree, derived independently with shell tools only (git archive www + the TASK-060 cordova files, sha256 list):
  0063549 = f273c113… and 7df5b43 = f99ea40d… (both old pins); HEAD = `f539603c…a461a37`, which matches ci.yml.
- Rules unchanged since 0063549, sha `93f0a774…`.
- ci.yml parsed with a YAML library:
  - `release-gate.needs` includes `acceptance-gaps` and `acceptance`;
  - the acceptance job runs, in order: the judge self-test, startup (`required 7`), the scenarios with `if: always()`,
    the judge (`acceptance 18`, exit code preserved) and `upload-artifact@v4` with `if: always()`;
  - `ACCEPTANCE_COUNT` is 18.

### Numbers (reviewer runs at 5d1536b)
- Cross-device acceptance ×3 (`acceptance 18`):
  - run 1: 13 passed, 5 gaps, judge exit 0;
  - runs 2 and 3: 12 passed, 5 gaps, 1 failure outside the list, judge **exit 1**.
  - The 5 gaps failed at their recorded assertions with every invariant holding in all 3 runs. The ACCEPTANCE GAP
    sections are byte-identical across my 3 runs and the builder's `acc-head-1` (md5 3e01a45d…).
- `tests/startup-truthful-signin.spec.js`: 7/7, `required 7` exit 0.
- `npm test`: exit 0, including the judge self-test 14/14. Lint: 0 errors, 172 existing warnings. Parity OK (112
  files).
- Mandatory accounting suite: 533/533, `required 533` exit 0.
- Not re-run: the wider suite and the startup profile. The runtime delta is three try/catch wrappers, and the
  builder's round-2 wider run (0 outside the baseline) stands as reported.

### Must-fix (status → codex)
1. **Make the new mandatory "C1-2 takeover pc->phone" deterministic before it gates releases.**
   (`tests/cross-device-acceptance.spec.js:313`)
   - **Observed.** `press(to, 'stop')` on the phone failed with `page.evaluate: Execution context was destroyed, most
     likely because of a navigation.`
     - Full runs: it failed in runs 2 and 3 and passed in run 1.
     - `--repeat-each=5` of both takeover tests (`takeover-repeat.*`): 1 failure in 5 for pc->phone; phone->pc passed
       5/5.
     - A probe with `--repeat-each=10` (`takeover-probe.*`): 1 failure in 10.
     - In total, pc->phone failed 4 times in 18 of my executions. The builder's 4 runs all passed.
   - **The app outcome is correct.** In the probed failure (`takeover-probe-failure.json`):
     - no main-frame `framenavigated` fired until the test's own reload, and the page did not crash;
     - 12 s later both devices and the server were stopped, with empty queues;
     - there was exactly one entry with the original start on the server and both devices, also after reloading both.
     So this is a harness failure in the press, not lost time.
   - **Unexplained observation, to resolve too.** The last screencast frame of the first failure
     (`takeover-failure-phone-last-frame.jpeg`) shows the phone with "Accounting is unconfirmed. Your original pending
     operation is retained … Check now / Keep server version" just after the Stop. In that run the "after Take over"
     view still had `hydrate-accounting` in phase `captured` when Stop was pressed (~30 ms later).
   - **Fix:**
     - Root-cause why the phone's evaluation context is replaced without a navigation.
     - Make the press robust without weakening the scenario. Two acceptable approaches:
       - fire the Stop without awaiting it inside the evaluate, then poll its settled result from the page;
       - wait for an empty queue after Take over before pressing Stop, if the cause is the pending hydrate.
     - Do **not** retry the Stop press, which could hide a double Stop.
     - Keep every existing assertion: Stop accepted, both stopped, empty queues, exactly one entry with the original
       start, also after reload.
     - If the "Accounting is unconfirmed" banner after a fast Take over → Stop is real product behaviour, record it as
       an observation in TEST_REPORT (owning milestone M2), not hide it.
   - **Re-run evidence:** both takeover scenarios with `--repeat-each=20`, with no failure; then the acceptance spec ×3
     with the judge (exit 0 each). No runtime change is expected; if there is one, re-derive the pins.

### Not verified
- Hosted CI: the new steps and the artifact upload have never run on GitHub.
- The packaged release spec and APK.
- A real Android or PC device.
- Real Firebase Auth restore timing.
- The root cause of the destroyed context (left to must-fix 1).

### Reviewer changes
This entry, and TASK-063 `status: review` → `codex`. No runtime, test or CI change. Gate when re-approved: **`approved`
(held)**, because this is red zone: auth UI at startup, the `onAuthStateChanged` handler and the release CI gates.
It is not `done` and does not auto-merge.

## TASK-063 re-review (round 3) · 2026-12-06 · branch task-063-m1-startup-acceptance, 0e7df12..df8eca2 (overall 0063549..df8eca2)

Reviewer: Claude (independent; did not build it). Evidence: `D:/ChronaSenseQualificationEvidence/20261206-task063-review/round3/`
(`chain.sh`/`chain.log`, `mandatory.sh`, `make-reviewer-negatives.cjs`/`run-negatives.sh`, `judge-negatives.mjs`, `judge-neg/`,
`negative-evidence/`). I re-ran every number below myself, with TMP/TEMP=D:/t. No production access, real account, push or merge.
No runtime, test or CI file changed. The scratch specs were generated, run and deleted (`git status` afterwards shows only the
pre-existing untracked `review-artifacts/`). Round 3 is the single commit df8eca2. There are no follow-up commits.

**Verdict: APPROVED.** Round-2 must-fix 1 (flaky mandatory "C1-2 takeover pc->phone") is fixed and the root cause is
established. The round-2 nit (the judge read only the first error) is fixed. No assertion was weakened. There is no runtime change.

### Must-fix 1 (deterministic Take over → Stop): verified
**Root cause: proven to the level that matters. It is a harness/CDP artefact, not a navigation and not an app fault.**
- `node_modules/playwright-core` is 1.61.0. In `lib/coreBundle.js:35093-35104`, `rewriteError` (crExecutionContext) throws
  "Execution context was destroyed, most likely because of a navigation." for every protocol error that is neither a JS
  evaluation error nor session-closed. A CDP `-32000 "Promise was collected"` is therefore relabelled exactly as observed.
- I checked the builder's `probe-protocol-errors.log` myself:
  - It contains exactly 5 `{"code":-32000,"message":"Promise was collected"}`, one per failure in 5/20, and 0
    `executionContextDestroyed`.
  - Each failing session shows only 2 `executionContextsCleared` (its two initial page loads) before the error. Each
    passing test shows 4 (loads plus `reloadBoth`). 5×2 + 15×4 = 70, which matches the 70 in the log. No context was cleared at
    the press.
- I tabulated all 20 per-run probe files (`takeover-probe-evidence/`). In all 5 failures:
  - a window marker and `performance.timeOrigin` were unchanged (same document);
  - the dedicated CDP session saw no navigation, destroyed, cleared, crash or detach event;
  - `stopAndLog()` settled `true`;
  - `running` was false.
- Not established: why V8 collected the awaited promise. The fix removes the mechanism entirely: no app promise is awaited
  over the protocol in this spec any more. So this does not block.

**Harness change: no weakening. It is stricter.**
- Assertions before and after:
  - "Stop after Take over was accepted" was `press(to,'stop') === true`. It is now: exactly one new `stop-and-log`
    operation in `to`'s history, in phase `local-applied`, and the stopped server timer's `_csWrite.operationId`,
    `updatedBy` and the single server entry's `_csWrite.operationId` are that same operation id.
  - The `within` accept condition additionally requires an empty `to` queue and a new Stop op.
  - "both stopped", "no device left with a pending press" and `expectExactlyOneEntry` (server and both devices, also after
    reloading both) are unchanged.
  - Every other test still uses `press()` with identical return values (`true`/`false`/`'threw: …'`/`'pending'`).
  - The ACCEPTANCE GAP section is byte-identical across my 3 runs, the builder's run and my round-2 run (md5 `7a6d3e17…` by
    the same extraction).
- The click is real. `household-my-day.js:141-143` renders the "Active tracking" Stop, which calls `stopAndLog()`, the app's
  only Stop path. Exactly one click is made, and it is never retried. If the button is absent, the click times out after
  SETTLE_MS and the test fails loudly.
- `ready()` drain and the C1-7 retention read go through the same `settle()`. The results are equivalent: a drain that is not
  `true` throws, and anything other than `true` fails the retention check.
- Polling is bounded by the same window and returns `'pending'`. If the page were replaced mid-poll,
  `window.__xdPresses[id]` would throw.
- My scratch negatives (pc->phone; `negative-n*.log`, `negative-evidence/`):
  - **N1, refused Stop.** The app's own refusal state (`_accountingLegacyLoadError`, so `stopAndLog()` returns false through
    `timeAckBlocks`) was set right before the click. It fails at "phone: Stop after Take over was accepted" with
    `stops: []`. This is not a silent pass.
  - **N2, a press that never settles.** `takeOverActiveTimer` never resolves. It fails after the bounded window at "Take
    over was accepted" with `"pending"`.
  - **N3, an extra `stopAndLog()` right after the click.** It passes legitimately: the app made the second call a no-op.
    There was one Stop op, `local-applied`, and one entry written by that op. So the exactly-one-op assertion could not be
    exercised with a real second op without a runtime change. Its `toEqual(['local-applied'])` would reject two.
  - The builder's offline negative (`stops []`) is consistent with N1.

### Nit (judge reads only the first error): fixed
- `ci-test-report.mjs:97-98` waives a gap only when the test is `unexpected` and every attempt has at least one error with
  every error's first line equal to `failing`. Only acceptance mode uses `failures`. For `required` mode, the old and new
  judge produce byte-identical output on the builder's mandatory report.
- Self-test: 16/16. The new self-test run against the round-2 judge (`git show 0e7df12`) gives 15/16, failing exactly the
  hook case.
- My negatives, mutations of the builder's real `acc-1.json` (`judge-neg/`):
  - unmodified: exit 0;
  - a gap at its recorded line plus an afterEach ENOENT second error: **exit 1**, listed under "failing somewhere other than
    their recorded assertion: 1";
  - a C1-7 retry attempt with an extra TypeError: exit 1;
  - empty `errors` with a different `error`: exit 1;
  - the recorded error duplicated: exit 0, which is acceptable because it is the same assertion.

### M2 observation entry: accurate in substance, does not hide an M1 defect
- The banner is the generic `renderTimeAckStatus` text, shown whenever `accountingHasPending()` (`index.html:2912`, `:4456`).
  That is accounting status UX. M1's constraints forbid accounting changes and its `index.html` scope is the sign-in, INIT
  and Settings areas. No time is lost, and "Keep server version" needs two clicks (arm, then confirm). So M2 is the right owner.
- The hydrate correlation claim holds: `hydrate-accounting` was queued after Take over in r1, r17, r19 (pass) and r4 (fail).
- Small inaccuracy, should-fix for whoever next edits the entry (not blocking): "sometimes followed by a second short flash".
  In the builder's own 20 probe runs the second flash occurs **20/20**: first showing 113–140 ms, second 35–69 ms.
- Not measured: whether other presses (Start, edit) show the same banner. Recommend Claude records the observation in
  `planning/ROADMAP.md` Known Issues for M2.
- Related (reported, not built): `tests/accounting-storage-durability.spec.js:174` awaits `stopAndLog()` inside
  `page.evaluate`, which has the same artefact (builder: 2/24). It needs its own task, through normal planning.

### Numbers (reviewer runs at df8eca2)
- Both C1-2 takeover scenarios with `--repeat-each=20`: **40/40 passed** (pc->phone 20/20, phone->pc 20/20), 0 retries,
  0 flaky (`takeover-x20.*`). Round 2 had 4 failures in 18 runs.
- Full acceptance spec ×3 (`acceptance 18`): each run had 18 ran, 13 passed, 5 gaps at their recorded assertions, 0 outside
  the list, 0 gaps failing elsewhere; **judge exit 0 in all 3**.
- Runtime: `git diff 0e7df12..HEAD` (and against the working tree) is empty for `index.html`, `storage.js`,
  `accounting-command.js`, `www/`, `firebase.rules.json`, `.github/` and `package.json`. The pins are unchanged by
  construction.
- `npm test` exit 0. Lint 0 errors, 172 existing warnings. Parity OK (112 files).
- Mandatory accounting suite (run because `scripts/` changed): **533/533**, `required 533` exit 0 (24.0 min).
- Not re-run: the startup spec, wider suite and startup profile. No runtime or startup-spec change; my round-2 numbers stand.

### Not verified
- Hosted CI: the acceptance job and artifact upload have never run on GitHub.
- The packaged release spec and APK.
- A real Android or PC device.
- Real Firebase Auth restore timing.
- The V8-level reason the promise was collected (moot for this spec).

### Reviewer changes
This entry, and TASK-063 `status: review` → `approved`. **Gate: `approved` (held), not `done`.** This is red zone:
- the startup auth UI and the `onAuthStateChanged` handler (`storage.js`);
- the release CI gates (`ci.yml` acceptance and release-gate jobs, `ci-test-report.mjs`).

`main` is not merged. The owner reviews the branch and merges it by hand.

## TASK-063 re-review (round 4) · 2026-12-06 · branch task-063-m1-startup-acceptance, 3754460..cd1d3b1 (overall 0063549..cd1d3b1)
Reviewer: claude2 (independent). Scope: 07d1bf0 (compatibility and rollback evidence, TEST_REPORT only) and cd1d3b1 (storage.js
cache-token bump). Verdict: **APPROVED**. Evidence: D:/ChronaSenseQualificationEvidence/20261206-task063/review-r4/.

### 07d1bf0: TEST_REPORT only, claims backed by evidence
- `git diff --stat 3754460 07d1bf0`: TEST_REPORT.md only (+102).
- Persisted data: my own grep of `git diff 0063549 HEAD -- storage.js index.html` for storage, IndexedDB, cookie, caches and
  Firebase write calls finds only the `ta3-auth-session-hint` get/set/remove and the `chronasense-startup-profile` IndexedDB. This
  matches static-persistence-diff.txt.
- Upgrade and rollback: compat-1 and compat-2 each 17/17 passed, `required 17` exit 0. The titles are 1 inventory, 6 upgrade
  (3 states, each with a 0063549->0063549 control), 6 rollback and 4 mixed-generation, as the report states.
- Mixed old/new clients: 6 runs (all-new, all-old, 2 per mixed direction), judge exit 0 on all, each 18 ran / 13 passed / 5 gaps /
  0 outside. The gap sections hash identically across all 6 (md5 7a6d3e17…), as claimed.
- Mixed generation: googleAfterMs 15088 / 15092 (new index + old storage.js, signed out) and 640 / 651 (old index), as claimed.
- git rollback: git-rollback.log is the valid run. I checked its scratch objects in the object store:
  - merge af12ce0 has parents 0063549 and 3754460, tree 0d6660b8 = the 3754460 tree;
  - revert fc9c528 and range revert 22cfc8e both have tree e7cc0caa = `0063549^{tree}`.
  git-rollback-attempt1-INVALID.log shows the merge aborting on a dirty CRLF checkout. The report excludes it explicitly and
  relies on no claim from it.
  - Note: local `main` is 394a22c (stale). origin/main is 0063549, the live base used throughout. HEAD is 20 commits ahead and
    fast-forwardable.

### cd1d3b1: token-only, justified, minimal
- `git diff --stat 07d1bf0 cd1d3b1` touches 7 files: ci.yml, CHANGELOG.md, TASKS.md (approved -> review),
  personal-day-boundary-web-runtime.test.js, TEST_REPORT.md, index.html and www/index.html.
- index.html (3754460 vs HEAD) is token-only:
  - replacing `20261206-task063-m1` with `20261120-storage-recovery-v2` in the HEAD file makes `diff` against the 3754460 file empty;
  - a generic `20YYMMDD-*` token strip is also empty;
  - 51 lines out, 51 in.
- Root/www parity: HEAD root and www are byte-identical, and the worktree equals HEAD.
- The group move is required. `personal-day-boundary-web-runtime.test.js:211` asserts that storage.js and the 11 governed entry
  tags carry the same token as the map and the meta, so storage.js cannot move alone.
  - New token: storage.js, the 11 entry tags, 36 import-map entries, the diagnostics import, the pdb-release meta and the map comment.
  - Old token: only the 15 non-governed files listed in CHANGELOG. The web manifests show no byte change since 0063549 in any of
    them, so a cached copy is the current bytes and nothing was bumped needlessly.
- No stale reference: `storage.js?v=` appears only in index.html and www/index.html, both on the new token. git grep finds the old
  token outside index.html only in the test comment.
- Convention deviation, accepted: the old token is not appended to PREVIOUS_RELEASES. It is still live on the unchanged non-governed
  files, and the test asserts `!html.includes(old)`. The line-211 test still prevents any governed URL from regressing to it.
  - Follow-up for the next generation that touches those 15 files: bump them, then retire the token.
- Token-cache evidence is valid:
  - the snapshot eddea30 has the same index.html and storage.js blobs as cd1d3b1 (only ci.yml differs);
  - the valid run serves `storage.js?v=20261206-task063-m1` as a miss, with sign-in after 1479 ms, against the control's 15086 ms;
  - the INVALID harness-bug run is excluded.

### Pins re-derived (repo method: build-release-artifacts.mjs --skip-android --commit; bundle-tree.mjs + TASK-060 cordova files)
| commit | web tree | bundle tree |
|---|---|---|
| 0063549 | 031fcf0e… | f273c113… (old pin reproduced) |
| 07d1bf0 | 112923f3… | f539603c… (old pin reproduced) |
| cd1d3b1 | **2db8a4b706b93fd6dad550cb4d41c7fd515f413f5a27f325ac9e46c84312e57e** | **577b72f850ea02b7849946e310279d4c6ec9eec910eec8a959ddb65fa1f25894** |
- Both HEAD values equal ci.yml.
- Rules SHA 93f0a77424e7… is unchanged at all three commits, with 112 web files.
- Web manifest diff: 07d1bf0->cd1d3b1 = [index.html]; 0063549->cd1d3b1 = [index.html, storage.js].

### Numbers (reviewer runs at cd1d3b1, TMP/TEMP=D:/t)
- `npm test` exit 0: 2597 tests, 2596 pass, 0 fail, 1 skipped (personal-day-boundary-web-runtime included).
- Parity OK: 112 files, www byte-identical.
- Judge self-test (scripts/ci-test-report.test.js): 16/16.
- tests/startup-truthful-signin.spec.js x1: 7/7, `required 7` exit 0.
- tests/cross-device-acceptance.spec.js x1: 18 ran, 13 passed, the 5 listed gaps failed. `acceptance 18` exit 0, with 0 failures
  outside the list and 0 gaps failing elsewhere. Playwright exit 1 is expected for the gaps.
- Mandatory accounting suite: **533/533** (23.3 min), `required 533` exit 0.
- The worktree is unchanged by the runs; only the pre-existing untracked review-artifacts/ is present.

### Not verified
- Hosted CI: the acceptance and release-gate jobs.
- The packaged release spec, the APK, and the bundle pin against a real `cap add android` build (the bundle was re-derived with the
  TASK-060 cordova files, as the builder did).
- Real GitHub Pages HTTP cache (emulated), real devices, real Firebase Auth restore.

### Reviewer changes
This entry, and TASK-063 `status: review` → `approved`. **Gate: `approved` (held), not `done`.** It is still red zone:
- the startup auth UI and the `onAuthStateChanged` path in storage.js;
- the release pins and acceptance gates in ci.yml;
- the governed module cache generation.

`main` is not merged. The owner reviews the branch and merges it by hand.

## TASK-086 review — CHANGES REQUIRED (2026-12-22, head e9261c6)

Reviewer: independent Claude session (claudeAccount2, fresh; did not build). Full report:
D:/ChronaSenseQualificationEvidence/20261222-review-086/REVIEW_REPORT.md; M1 repro tests:
D:/ChronaSenseQualificationEvidence/20261222-review-086/zz-review086.spec.js. Final CI 51084921632 success 16/16
(MANDATORY_COUNT 812/812). A13 red on ce7deb3 → green; 8/9 new cases red on base; G4-CV1 not weakened.

### Must-fix

- **M1 — the false conflict moves to the starting device.** Phone starts a Break and is offline/asleep at its
  scheduled end; PC presses End early, then does anything else (routine ping, switch, stop, new Break, Focus). The
  phone returns after the deadline with a retained `break-end` conflict and refuses to log, even after reload
  (4/4 when offline at the deadline; a race on wake/reopen). Regression vs ce7deb3 for the ping case. Reverse
  direction (PC ended offline, phone then pings/switches) also blocks the PC. No time lost or doubled.
  Cause: `timer-command.js:225-232` retires the losing End only while the server timer is exactly one revision
  past the captured one. **Required:** once the server proves this Break was already ended and logged (the inactive
  Break record and its Break entry carrying the winning operation — stable under pings), retire a losing Break end
  regardless of later timer writes; an automatic expiry (no user intent) is retired whenever its Break is closed and
  logged. Keep `concurrent End: switch` behaviour. Update DECISIONS #65 accordingly. **Tests to add:** phone returns
  after the deadline following a PC ping, switch, stop, new Break and Focus; reverse direction with ping and switch
  (use the reviewer's zz-review086.spec.js cases as the red tests).

### Owner judgement (reviewer recommends accepting O1–O3; O4 is a release note)
O1 genuine conflict (switch/Away/reset before End) still needs "Keep server version"; O2 the ending device owns the
timer afterwards; O3 a Break whose starter never returns stays open until someone presses End, then logs once,
capped; O4 refresh both devices soon after release (old-build phone can still be blocked).

Gate after recheck: `approved` (red zone: timer/accounting) — held for the owner.

## TASK-086 re-review — CHANGES REQUIRED (2026-12-22, head f7ec977)

Reviewer: independent Claude session (claudeAccount2, fresh; did not build). Report:
D:/ChronaSenseQualificationEvidence/20261222-rereview-086/REVIEW_REPORT.md; repro
D:/ChronaSenseQualificationEvidence/20261222-rereview-086/zz-window086.spec.js (check the folder for the exact path).
CI 51140157376 success 16/16 (mandatory 819/819) but does not cover the must-fix. Offline M1 cases fixed; builder's 7
new cases red on e9261c6 → green; nothing loosened; forged/altered Break cases never retire wrongly.

### Must-fix

- **M1 (remaining) — wake/reopen race.** The timer listener stores the new server timer at once
  (`_accountingRawTimer`) but `breakActive` clears only after the REST refresh. A Break tick or press in between
  captures an End whose source is already the new state (timer running, Break closed); `breakEndConfirmed`
  (`timer-command.js:213-221`) cannot match it and the conflict stays (`observation-session-changed` /
  `break-source-changed`). Blocked 5/18 on wake/reopen, 4/4 with the REST refresh held, survives reload. Also
  both-online near-simultaneous End. **Required:** an End pressed or fired after this device already received the
  peer's End must not leave a retained conflict — either do not capture it when the received timer/Break is already
  past the Break on screen, or retire it from the Break's start plus its logged entry. `break-source-changed` is not
  in `STALE_REASONS`. Cover the case where only the timer listener has arrived. Clear operations retained by an
  earlier build too, if cheap. Genuine-conflict detection, no double log, no lost time unchanged.
  **Tests to add:** the four zz-window086 cases with the REST refresh held (wake past deadline; same after PC ping;
  phone End just after PC End; PC End just after phone End), plus the timer-only-arrived case.

### Owner judgement
O1–O4 as before; O5 (new): if the Break entry is renamed/extended/deleted/re-logged/undone before the phone returns,
the phone still blocks (recoverable via "Keep server version") — reviewer recommends accept.

Integration: the branch conflicts with main ded5f80 in 7 files; the rework merges origin/main so the recheck covers
the code that ships. Gate after recheck: `approved` (red zone) — held for the owner.

## TASK-086 re-review 3 — CHANGES REQUIRED (2026-12-22, head 9b7c23e)

Reviewer: independent Claude session (claudeAccount2, fresh; did not build). Report and specs:
D:/ChronaSenseQualificationEvidence/20261222-rereview3-086/REVIEW_REPORT.md. CI 51158067985 16/16 but does not cover
the must-fix. Round 1 M1 and the running-timer wake/reopen race are fixed (0/80 blocked across held/free refresh,
20 runs each); round 1/2 reviewer specs 20/20 and 21/21; npm 2912/0 (+1 skip); stale-command 154/154; cross-device
18/18; no lost or doubled time found; merge of ded5f80 preserves TASK-087 and all three release hashes recompute;
Hard Rules intact; no test weakened.

### Must-fix

- **M1 (remaining variant) — `index.html:4805-4807`.** The stale-End skip only fires when the received timer is
  `running`. If the PC ends the Break and then Stops, starts a new Break, goes Away, or Resets (by press or by
  automatic expiry), the received timer is not running and, until `breakState` arrives, the old Break still looks
  active, so a waking phone captures and keeps a conflicting End and refuses to log, surviving reload. 8/24 natural
  wakes blocked (2,500-entry account); timer-only forced repro blocks all 8 cases. No time lost or doubled; "Keep
  server version" clears it. **Required:** also treat the End as stale when the received timer and the displayed
  Break carry different `_csWrite.operationId` values (reviewer prototype: 16/16 timer-only, 15/15 natural wakes,
  18/18 other checks). Do **not** compare `taskStartTime` with the Break start — that refused genuine Ends.
  **Tests to add:** the 8 timer-only cases (Stop / new Break / Away / Reset × press / automatic expiry) plus
  natural-wake repeats; genuine-conflict and genuine-End cases stay green.

### Owner judgement
O1–O5 carried forward unchanged (O5 re-verified: offline-captured End on an edited Break still blocks; "Keep server
version" recovered 5/5 — recommend accept).

Gate after recheck: `approved` (red zone) — held for the owner.


## TASK-088 review — CHANGES REQUIRED (2026-12-22, head 251a1f0)

Reviewers: a Codex session (independent; terminated by its provider's content filter part-way — partial report
REVIEW_REPORT.md) and a fresh claudeAccount2 session that verified its leads and finished the review
(D:/ChronaSenseQualificationEvidence/20261222-review-088/REVIEW_REPORT_FINAL.md; prototype
final/prototype-ack-fix.diff). Neither built the change. Merge logic, rules, account isolation, readiness and attach
are sound; no probe lost, duplicated or revived data. npm test 2942/0, functions 391/391, worker 91/91, rules
emulator 191/191, mutation 87/87, CI 16/16 on 6d64e7d.

### Must-fix

- **M2 — an acknowledged write can answer `PENDING_UNKNOWN` (503) forever.** When the app deletes the record or a
  later edit replaces everything the action wrote, session updates and outcomes (and plan appends on deletion) retry
  into permanent PENDING_UNKNOWN; an action that never wrote can get stuck the same way. Contradicts DECISIONS #66
  and the Execution Review precedent. **Required:** (1) once the database acknowledged the write, always answer
  `applied` (marked `deleted`/superseded where true); (2) persist that acknowledgement on the receipt so a retry after
  a failed later step still answers `applied`; (3) never write again or revive deleted data (keep under test);
  (4) lost reply with no remaining proof: claim neither — a final "cannot be proven, read again" answer, or at minimum
  correct #66/README and return a detail that the record changed; (5) tests for append, update and outcome × deleted
  and superseded × acknowledged / acknowledged-then-failed-re-read / lost.

### Owner judgement (not blocking)
- M1 (partial report): learning action tokens inherit broad owner reads (room, executionReviews, pairCode, partner
  shared). Not new — plan_create and execution_review tokens already have them under base rules. Recommended: a
  separate low-priority hardening task for all action kinds.
- Reachability check age: a year-old check still counts as ready → set a maximum age in TASK-089.

### Open questions (reviewer recommendations, adopted)
Outcome final / differing second → CONFLICT: accept. No detach command: accept for L2; L3 must add an unlink control.
Prepare on a completed step: accept. `reachable` trusted only from the signed Worker: accept; TASK-089 sets it from
its own probe and never as a tool parameter.

Gate after recheck: `approved` (red zone: rules, auth, sync, Functions) — held for the owner.

## TASK-088 recheck — CHANGES REQUIRED (2026-12-22, head 05163e2 / code 1889679)

Reviewer: independent Claude session (claudeAccount2, fresh; did not build). Report and probes:
D:/ChronaSenseQualificationEvidence/20261222-recheck-088/REVIEW_REPORT.md. CI 51158806621 16/16 on 1889679. Original
M2 fixed: 36,902 fault-injection scenarios, 0 stuck / written twice / revived / falsely `applied`. npm 2951/0 (+1 skip);
functions 400/400; Worker 91/91; emulator 192/192; mutation 87/87; rules hash 3969b946 matches ci.yml and capability
files; the 9 new tests fail on 251a1f0; nothing weakened. Local 799/803 flakes confirmed pre-existing on base.
The landed-before-`landed`-stored gap is **accepted** (record ids, stale-revision checks and final outcome prevent
duplicates).

### Must-fix

- **M3 (Medium) — a refused read (`FORBIDDEN`) is treated as a fact about the data.** `functions/src/learning-action.js`
  :54 (`DEFINITIVE_REFUSALS`), :346 (`failed`), :379 (`landed && definitive(error)`), :212 (`attachItem`); the transport
  maps any 401/403 and any token-exchange 4xx incl. 429 to `FORBIDDEN` (`functions/src/user-scoped-rtdb.js:147`).
  (a) New in this rework: write lands, reply lost, one read refused → final `CONFLICT {outcome:'unproven'}` 8/8
  (create plan, append, create session, outcome); a redo under a new id stores the phase twice. (b) One 403 on the
  read-back after acknowledged prepare+attach → `applied` with false `superseded: true`, `revision: null`, item never
  attached, wrong reason. (c) Pre-existing: `attachItem` answers final `not_attached` for an attached item after one
  refused plan read. **Required:** once a write of this action may have landed (earlier intent, lost reply or landed),
  a `FORBIDDEN` from a read answers `PENDING_UNKNOWN` and the retry decides; same for reads in `attachItem`. Keep: a
  refused first read with no intent is `rejected`; malformed/newer-version data stays terminal; a refused PUT keeps its
  second look. Reviewer prototype for (a)+(b): probes/prototype-access-refusal.diff (does not fix (c)).
  **Tests:** the 8 cases of (a), plus (b) and (c).

### Nits (fix if cheap)
N1 test that the stored `landed` mark survives a crash (record replaced → retry `applied`); N2 assert `superseded:
false` on a retry when nothing changed; N3 `currentRevision` on unrelated refusal after intent (optional).

### Owner judgement
Nothing new (action-token read hardening as a separate task; reachability max age in TASK-089).

Gate after recheck: `approved` (red zone) — held for the owner.

## TASK-088 recheck 2 — APPROVED WITH NITS (2026-12-22, head 1872b31 / code 15e57a8)

Reviewer: independent Claude session (claudeAccount2, fresh; did not build). Report:
D:/ChronaSenseQualificationEvidence/20261222-recheck2-088/REVIEW_REPORT.md. CI 51182074450 16/16 on 15e57a8
(1872b31 is records only). M3 fixed: (a) 8/8, (b) and (c) answer `PENDING_UNKNOWN` then `applied`/`attached` on
retry; no duplicate on same-`actionId` retry; after 20 refused retries the first readable retry answers `applied`;
genuine refusals (no intent, malformed/newer data, stale revision, refused PUT) unchanged; link-only intent consistent
with DECISIONS #56–#60, #62, #64, #66. Fault model 150,294 single-fault (no defect from this change), 40,023 random
multi-fault and 580 overlap runs, 0 violations. npm 2965/0 (+1 skip); functions 414/414; Worker 91/91; emulator
193/193; mutation 87/87; 11/14 new command tests and the new emulator test fail on 1889679; 19/19 breakages caught;
rules hash 3969b946 and pins match; no existing assertion changed.

### Nits (not blocking; carry into TASK-089 tool texts)
- N4 `functions/src/learning-action.js:347` — a link-only action can end `unproven` while the item still carries its
  link (process dies after linking, owner then edits/deletes the session). A redo writes nothing twice.
- N5 `functions/src/learning-action.js:447` (pre-existing) — session deleted after linking answers `not_attached` but the
  item still names the deleted session, so a new attach is refused.
- N3 (optional, open) — unrelated refusal after an earlier intent can answer `unproven`.

### Owner judgement
Nothing new. Open: read hardening for all action-kind tokens (separate task, owner to decide); reachability max age
(TASK-089).

### TASK-089 inputs
Notes 1–6 in D:/ChronaSenseQualificationEvidence/20261222-recheck-088/REVIEW_REPORT.md and 7–9 in the recheck2
report: show `superseded`/`deleted`; distinct `unproven` text, read before any new `actionId`, never auto-redo;
`PENDING_UNKNOWN` retries keep `actionId`, bounded; `applied` ≠ attached; `reachable`/`checkedAt` only from the Worker's
own probe; `readiness: null` = unknown; `not_attached`+`deleted` ≠ item free (read first).

**Gate: `approved` (red zone — Functions, RTDB rules, auth-scoped writes).** Held for the owner: merge, then deploy
rules → Functions → Worker, each with owner approval.

## TASK-090 review — APPROVED WITH NITS (2026-12-22, head 334d387 / test commit eefe087)

Reviewer: independent Codex session (did not build; built by claudeAccount2). Report:
D:/ChronaSenseQualificationEvidence/20261222-review-090/REVIEW_REPORT.md. CI 51205720735 16/16 on eefe087 (334d387 docs
only). Tests + docs only; no app file, Playwright config, timeout, MANDATORY_COUNT or known-failure change. The eight
cases 260/260 independently (MF6 20/20); no weakened assertion; widened-window evidence shows the unfixed cases fail
(old Break and takeover 2/2, startup 1/2). npm 2965/0 (+1 skip). The combined clock/action evaluation
(accounting-retained-action.js:65) models an action winning the event loop before the next ticker and keeps real
command processing and outcome checks.

### Nits / planning (not blocking)
1. Timer accuracy task recommended: index.html:4662–4664 uses wall time for the 5 s press-wait budget; a clock moved
   back or frozen during a held ping extends the wait, and the endpoint is sampled after the wait (4691/4716). Use a
   monotonic deadline; decide press-time semantics separately. No time loss seen in the eight cases.
2. Same clock-then-act pattern in four other specs plus accounting-staged-effects.spec.js:1792–1797 (failed once in
   40 for bob in this review).
3. Remove the "repeat logging" entry at scripts/ci-known-failures.json:259 in a scoped baseline update after merge.
4. Cover the ping-first MF6 outcome deterministically (refusal without cancellation or duplicate time).

**Gate: `approved`** (tests of the red-zone accounting release gate; held for the owner — no unapproved merge).
Expect a small conflict with TASK-086 at tests/accounting-account-successors.spec.js:190-191.

## TASK-086 re-review 4 — APPROVED WITH NITS (2026-12-22, head 707301a)

Reviewer: independent Claude session (claudeAccount2, fresh; did not build). Report:
D:/ChronaSenseQualificationEvidence/20261222-rereview4-086/REVIEW_REPORT.md. CI 51205115322 16/16 on this head. Round 3
M1 fixed: timer-only matrix 32/32 (8/8 prior failures clean); natural wakes 32/32 and reopens 16/16 (9b7c23e blocked
2/16); wake/reopen races held+free 80/80; round 1/2 specs 41/41; window/upgrade 8/8; 33/33 new attempts to skip or
duplicate a genuine End failed (legacy/missing `_csWrite`, offline End, near-simultaneous End, edited/deleted Break,
duplicate retained commands, older build). No lost or double-logged time. npm 2966/0 (+1 skip); stale-command +
account-successors 162/162; cross-device 18/18; startup 7/7. Merge of 083613c clean: rules check passes, three release
hashes recompute, TASK-087/088 code unchanged. Hard Rules intact; tests not weakened.

### Nits (not blocking)
- A skipped End press shows no message.
- TASK-086 acceptance boxes in TASKS.md unticked.
- End is a silent no-op if only one of timer/Break carries a write stamp (rules refuse writes creating that state).

### Owner judgement (recommend accept all)
O1 a genuine offline conflict still needs "Keep server version"; O2 the device that ends the Break owns the timer;
O3 if the starting device never returns, the Break stays open until End is pressed; O4 mixed versions — a device on
the live build keeps the original bug, so refresh both devices soon after release; O5 an edited/deleted Break still
blocks an offline-captured End ("Keep server version" recovers, entries untouched).

**Gate: `approved` (red zone — timer state, accounting, RTDB sync).** Held for the owner. Not covered: physical phone
sleep, Android build.

## TASK-089 review — APPROVED WITH NITS (2026-12-22, head d48fd14 / code 74941fd)

Reviewer: independent Claude session (claudeAccount2, fresh; did not build). Report and probes:
D:/ChronaSenseQualificationEvidence/20261222-review-089/REVIEW_REPORT.md. CI 51195812430 16/16 on 74941fd (d48fd14 is
records only); no functions/, rules or index.html change. Worker 124/124; npm 2965/0 (+1 skip); functions 414/414;
lint, www parity, rules builder, functions-shared pass. SSRF: 86 hostile addresses direct and via redirect, no IP,
private, loopback or own host requested; private-resolution gap acceptable (Cloudflare blocks Worker fetches to
hostnames resolving to private addresses — documented, not tested on a deployed Worker). Auto-retry: 2,340 fault
scenarios, 0 double writes / false results. Injection of reachable/checkedAt/readiness: 11/11 refused before any
probe or API call. Reviewer mutations 20/21 caught (the missed one unreachable by schema). Notes 1–9, N4, N5 met.

### Nits (fix before the Worker deploy — N1–N3; others optional)
- N1 `workers/chronasense-conversational-bridge/src/mcp.js:393` — `learning_session_prepare` never asks for the
  user's agreement (the other learning writes do). Add: show the session, its links and the plan item first and get
  agreement; never put personal data in a link.
- N2 `src/reachability.js:26` — `metadata.goog` passes the name filter; add it.
- N3 `src/reachability.js:12-14` + DECISIONS #67 — the DNS protection is credited to `global_fetch_strictly_public`;
  Cloudflare's private-address block always applies. Cite the right section.
- N4 prepare description is 2,325 chars (older Claude Code clients cut at 2,048); keep it from growing.
- N5 `wrangler.jsonc` 5% trace sampling records full fetch URLs (Cloudflare account only).

### Owner judgement / follow-ups
- Request hash: omit `reachable`/`checkedAt` from the server request hash (small Functions change before the FIRST
  Functions deploy; no learning receipts exist yet, so no migration). Today a retry of an unknown prepare with checked
  links is refused as a different command (702/750 in the fault model; the tool says so honestly).
- CF-Worker header on probes (reveals the workers.dev zone, no user data): accept; keep probing in the Worker.
- Forward-fix Worker stays at 11 tools.
- Reachability maximum age: decide with L3 (suggest 7 days).
- Links as an exfiltration channel (model writes the URL): acceptable with N1.
- Release order: after merge, a Worker deploy from main lists 21 tools; deploy TASK-088 Functions first.

**Gate: `approved` (red zone — auth scopes, outbound fetch, Worker).** Held for the owner. No deploy implied.

## TASK-091 security review — APPROVED WITH NITS (2026-12-22, head effad88 / code e1904a5)

Reviewer: independent Claude session (claudeAccount2, fresh; built by Claude account 1). Report:
D:/ChronaSenseQualificationEvidence/20261222-review-091/REVIEW_REPORT.md. CI 51205154653 16/16 on e1904a5 (effad88
records only); rules-only (3969b946 → 14031b8f), no functions/, workers/ or index.html change.
- Inventory: action tokens are minted in six places, all writes (all 17 versions of user-scoped-rtdb.js on main). 15
  command cases through the real handler with real token claims, a fault at every domain request plus two same-id
  retries: 710 fault points, base vs new rules never differed; 464 PENDING_UNKNOWN all applied on the first retry.
  Removing the two new child grants makes the harness fail (it would catch a missed path).
- Narrowing real: room, executionReviews, pairCode and the partner's shared node are 401 for every action kind;
  each token reads only its own child; execution_review reads nothing. 21,238 checks (child paths, queries,
  shallow/orderBy, path tricks, streams, other accounts), 0 failures.
- Ordinary token unchanged: 8 read clauses changed, 2 added; 1,204 owner/partner/stranger/signed-out comparisons
  identical. AT11 reversal justified (stricter); no other test weakened.
- npm 2967/0 (+1 skip); emulator 196/196; mutation 104/104; fence + planner SDK 23/23; builder --check and pins match.

### Nits
1. Rules `precheck` fails on a Windows CRLF checkout — precheck and deploy the LF copy.
2. Release note: add the item-create check; a FORBIDDEN receipt is final (resend as a new command after rollback).
3. `.github/workflows/ci.yml:182` cites a local-only script (`D:/t/pins.mjs`).

### Owner judgement
- Production check after the rules deploy (recommended): via the assistant create one item, move it, save one real
  review; any FORBIDDEN → restore rules 3969b946 and resend as a new command.
- Merge TASK-090 first if both are ready (preferred, not required; docs-only conflict).

**Gate: `approved` (red zone — RTDB rules, auth).** Held for the owner: merge + rules deploy.

## TASK-092 review — APPROVED WITH NITS (2026-12-23, head 530445a / code dec6324)

Reviewer: independent Claude session (claudeAccount2, fresh; built by Claude account 1). Report:
D:/ChronaSenseQualificationEvidence/20261223-review-092/REVIEW_REPORT.md. CI 51266329656 16/16 on dec6324. Hash change:
one action id reused 471 times — all 457 real differences refused (URL, order, count, title, kind, access, attach);
only the 4 link-result-only changes replayed. `reachable` still only from the signed Worker. 2,880 database-level
scenarios (lost, delayed, never-sent writes, changed link results): 0 double writes. Builder's 750/750 confirmed.
ssrf.mjs / inject.mjs 0 bad; N2 list sensible; N3 citation matches Cloudflare's page. npm 2972/0 (+1 skip);
functions 418/418; Worker 127/127; lint 0; reviewer mutations 18/18; TASK-089 mutations 20/21 (known unreachable).
The changed TASK-089 test is a legitimate contract change; nothing weakened.

Builder open questions: (1) API docs — fixed by Claude (docs owner) in a docs-only commit on this branch:
docs/CHRONASENSE_ACTION_API_V1.md §5 hash note and §17 replay/earlier_attempt rows, Worker README `linkChecks: null`
on replay, functions/README "Same `actionId`" rows. (2) false `superseded` in the rare race — acceptable, no follow-up.

Owner judgement: after the Worker's own automatic retry the user no longer sees why a link failed (`linkChecks: null`)
— contract-conformant, recommend accept.

Nits: "stored answer of an earlier attempt" text can appear when this retry wrote; Functions could answer "unchanged"
in one case today's Worker cannot trigger.

**Gate: `approved` (red zone — server action idempotency, Worker).** Held for the owner. No deploy implied.

## TASK-093 review — CHANGES REQUIRED (2026-12-23, head 205c331 / code 6cd77d9)

Reviewer: independent Claude session (claudeAccount2, fresh; built by Codex). Report:
D:/ChronaSenseQualificationEvidence/20261223-review-093/REVIEW_REPORT.md. The original fault is fixed (a frozen or
moved-back wall clock no longer extends the wait). Focused 8/8 on head; 3 of 7 new tests fail on main; npm 2975/0
(+1 skip); stale-command 150/150; cross-device 18/18; startup 7/7; pins recompute; Hard Rules intact; nothing weakened.

### Must-fix
- **M1 — a Stop can be logged hours late (regression).** `index.html:4665` and `:4667` (same in `www/index.html`). The
  wait now checks only `performance.now()`, but the Stop is stamped with `Date.now()` afterwards; if the wall clock
  jumps forward past 5 s during the wait, main refused the press and the head accepts it with no upper bound.
  Reproduced in the real app: a simulated 8 h jump logged a 20-minute session as 8 h 20 min after a 0.6 s wait (main
  refused and left the timer running). Plausible triggers: clock correction on reconnect; device sleep right after
  Stop (`performance.now()` pauses during sleep outside Windows). The new test "even across a forward wall jump"
  asserts this behaviour and must change. **Required:** refuse when EITHER clock passes 5 s (reviewer prototype
  handled all nine clock cases; only that assertion failed). Tests for forward jump refusal plus the existing
  back/frozen cases; re-pin; hosted CI 16/16.

### Owner judgement
- Press-instant vs settlement-time for Stop (with a normal clock a Stop can land up to 5 s late, same as main) —
  ask the owner; not required for this task.

Gate after recheck: `approved` (red zone — timer, accounting).

## TASK-093 recheck — APPROVE WITH NITS (2026-12-23, head 647d5c8 / code 14724b8)

Reviewer: independent Claude session (claude1, fresh; built by Codex, round 1 by another session). Evidence:
D:/ChronaSenseQualificationEvidence/20261223-recheck-093/REVIEW_EVIDENCE.md.

**M1 closed.** The wait refuses when either clock reaches 5 s. Real app, phone and PC, own ping in flight, 16 clock cases:
32/32. Forward 5 s, 2 min and 8 h are refused, the timer keeps running, and the later Stop logs 20 minutes once (round 1
logged 22 and 500). Frozen, moved-back and stalled-monotonic clocks are refused at about 5 s when the ping never settles.
Prompt settlement, stamp and messages are as on main; a prompt Stop with the clock moved back is still held for review.

- Tests: the new browser step fails on round-1 code (phone and PC, 490 minutes); eight altered guards all fail the unit file.
- npm test commands 2976 passed, 0 failed, 1 skipped. Changed browser test 40/40, own-ping test 20/20, unit file 20/20,
  whole stale-command spec 150/150 (once).
- Web, bundle and rules pins recompute and match. Hard Rules untouched. CI 51285961169 at 14724b8: 16/16 on attempt 2;
  attempt 1 was an emulator-startup hook timeout in an unrelated spec.

### Nits (not blocking)
Duplicate "pin" comment at index.html:4686-4688; mid-file imports in accounting-wall-observation.test.js; settlement-time
rule not in DECISIONS.md; no committed test for a stalled monotonic clock or a ping that never settles over many polls.

### Merge notes
- main moved to ff0250d (TASK-092): docs conflicts only.
- TASK-094: docs conflicts only; MANDATORY_COUNT 833 is right after both; pins unaffected.
- TASK-095: ci.yml pins conflict. The second to merge recomputes web and bundle pins on the merged tree, keeps
  WIDER_COUNT 1140, and reruns the packaged suite and full CI.

Unverified: physical-device sleep. Open owner question: stamp Stop at the press or at settlement (up to 5 s later, as on main).

**Gate: `approved` (red zone — timer, accounting).** Held for the owner to merge.

## TASK-094 review — APPROVED WITH NITS (2026-12-23, head 68d13c1 / code 2f0c8d2)

Reviewer: independent Claude session (claude1; built by claude2). Evidence:
D:/ChronaSenseQualificationEvidence/20261223-review-094/REVIEW_EVIDENCE.md. Hosted CI 16/16, first attempt, on both 2f0c8d2
(51268607219) and 68d13c1 (51288833465). Tests, one CI count, one CI list and docs only; no app file, rule or pin changed.
- Races: with the reviewer's own 1.6 s gap after each clock change, main's versions of the five cases fail 32/32 at the listed
  action and the branch passes 32/32. With only the listed line fixed, closure still fails 4/4 at the later Skip Break.
- No app race is hidden: 12/12 probes with the ticker first, the press first and both together end each phase once, with
  correct entries. No assertion removed or loosened; no skip, retry or config change.
- Known-failure list: only "repeat logging" removed (226 -> 225), judge unchanged. With that button unplugged the old list
  passes and the new list fails.
- MF6 ping-first asserts that Keep server version is refused for the Stop (not the head) and for the head ping (held). It
  catches a cancel that skips either check, and a double log once both of the app's coverage checks are off.
- Under load: changed cases 272/272, mandatory 833/833 first run, npm test 2968/0 (+1 skip). Wider suite: hosted only.
- accounting-extension-mv3 failures predate this branch: everything it loads is identical, and main alone fails 19/32 under
  heavy load. It passes 10/10 on a quiet PC.

### Nits / planning (not blocking)
1. accounting-extension-mv3 "actual MV3 stop and upgrade" can still block CI at random; it needs its own task. It also writes
   to a fixed test-results/ folder, so two runs in one checkout can break each other.
2. accounting-staged-effects "keeps an unrelated prior Undo" now waits up to 30 s for its result (was 5 s) through the shared
   helper. The asserted result is the same.

### Merge
TASK-093 adds no mandatory test: keep MANDATORY_COUNT 833 and take TASK-093's pins. Only CHANGELOG.md and TEST_REPORT.md conflict
(keep both sides). On the merged TASK-093 + TASK-094 tree the stale-command spec passes 151/151.

**Gate: `approved`** (tests of the red-zone accounting release gate). Held for the owner to merge.

## TASK-096 review — APPROVED WITH NITS (2026-12-23, head 9cbfe50 / code aab2194)

Reviewer: independent Claude session (claude1; built by claude2). Report:
D:/ChronaSenseQualificationEvidence/20261223-review-096/REVIEW_EVIDENCE.md. CI 51291203654 16/16 on aab2194, first
attempt (9cbfe50 changes records only). Scope: only learning-sync-emulator.test.js; no app file, rule, pin or timeout.
- Root cause confirmed: a test race, not a sync bug. The ORIGINAL case with only A's replies delayed 250 ms fails 4/4
  with '[learning-sync] sessions: Error disconnect'. In the SDK, going offline ends sent, unanswered transactions.
- No lost edit: 7 reviewer probes x 3 runs, all pass (upload never reached the server; applied but answer lost, with a
  newer edit from B; app closed and reopened; killed mid-upload; real socket drop with the app's reconnect hook).
- The wait is a real condition (no unanswered transaction) and offline follows it at once. An upload that is never
  answered fails with "timed out: uploads answered" after 10 s; it does not hang.
- Mutations: wait removed 10/10 fail; no-warnings assertion removed, app silent on disconnect, app silent on all
  errors, and app dropping the edit on disconnect are each caught.
- Repeats: whole file 44/44 pass, 0 skipped. npm test 114/114 commands, 2,968 pass, 0 fail, 1 skipped.

### Nits (not blocking)
1. learning-sync-emulator.test.js, 'a connection lost while an upload is unanswered…': the last step does not prove the
   retry. With every app retry removed it still passes (5/5), because the upload had already reached the server. Hold
   A's uplink before cutting (as in the reviewer's probe.test.js.txt, which does fail without the retry).
2. Merging with main (ff0250d) conflicts in CHANGELOG.md, REVIEW.md and TEST_REPORT.md, all appended entries: keep both.

**Gate: `approved` (held — these tests gate red-zone sync).** The owner merges. No deploy implied.

## TASK-095 review — CHANGES REQUIRED (2026-12-23, head b403a2f)

Reviewer: independent Claude session (claude2, fresh; built by claude1), with its own rendered QA. Report, probes and
screenshots: D:/ChronaSenseQualificationEvidence/20261223-review-095/REVIEW_EVIDENCE.md. CI 51289255007 16/16 on b403a2f.
Logged time, security, sync and pins are sound. Three small fixes in learning-ui.js / learning-ui.css are needed.

### Must fix
1. **Exit during the first part does not offer Resume.** `progress` is saved only by `goTo()`, and `resumed` is `at > 0`. Start a
   session, Exit after 8 minutes of Learn: the time is logged, but row and home say "Start session" and the next run has the full
   length. DECISIONS #69 and SMOKETEST 12b promise "Resume session". Save the position when the session starts, call it resumed
   when a position is saved, and test an Exit in Learn (row and home; also a session that is not on this device).
2. **A refused start changes the length of later regular Focus runs.** `startFocus()` restores the Work field only when
   `started === true`. Reproduced with a real refusal (device clock behind the last entry): the field stays at 60, and the next
   regular "Start Focus" runs 60 minutes instead of 25. The refused screen's own Start must still run the session's length, and
   the owner's value must come back after that start and after Exit. Test both.
3. **Keyboard focus goes behind the new sticky Hide/Exit bar** (WCAG 2.2 AA, 2.4.11). At 360 px, Tab puts focus on "Do" entirely
   under the bar; at 200% text also "Next: Do". `scroll-padding-bottom` on `.focus-overlay.has-learning` cleared every case at
   360 and 1280 px, at 100% and 200% text (9rem tried). Add a check.

### Should fix (same round)
4. `focus-mode.js` calls `renderFocusPanel()` unguarded inside accounting delivery. With an injected error, Exit left Focus running
   and logged nothing. No real input that throws was found (damaged session, Learning Plan and My Day plan stores were tried), but
   a display-only call must not be able to do this: catch inside `renderFocusPanel()`, as `learningBadgeHtml()` already does.

### Notes (not blocking)
- The form offers a session that another open task already uses, without saying so; both tasks then share one position.
- Existing before this change: 4.42:1 and 3.78:1 grey text and 27 px music buttons in Focus, the form's 21 px close button,
  "Mark done" clipped on PC cards, and the "Confirmed Focus" toast over the panel. A Daily Routine start also leaves its length in
  the Work field.
- After a keyboard Start or Unlink, focus is on the page body (Mark done does the same).

### Checked, no defect found
- **Logged time:** early exit, reload and full run equal a regular Focus run (builder's test, 10 of 10). My own probes: a natural end by
  the app's ticker logs one 25-minute entry, still one after Exit and a reload, and no recovery prompt; closed past the planned end
  and reopened logs 25 minutes; both equal a regular run. The diff leaves storage.js, timer, accounting, the entry schema, rules,
  functions/, the heartbeat, the doPing guard and the restore order unchanged.
- **Unlink:** changes only the link fields and the edit stamp, keeps the session, leaves a running Focus running, survives a reload and
  reaches the other device (emulator, 10 of 10). Linking again works. Hide and reload bring the panel back.
- **Readiness:** Ready, Blocked with its reason and fallbacks, and Not prepared, all still start. The 7-day limit is as recorded.
- **Unsafe content:** markup in titles and lists stays text. javascript:, data:, vbscript:, file: and relative links are not links;
  the rest open with rel="noopener noreferrer".
- **Changed assertion** in daily-command-center.spec.js is legitimate: the seeded item is a learning item, and a "Start Focus" check
  for a regular item was added. That spec: 24 passed, 3 failed, all three on the recorded baseline list.
- **Rendered** at 360x740, 740x360 and 1280x900, and at 200% text on PC and phone: no sideways scroll; new controls at least 44 px and
  new text at least 4.5:1 at normal text size.
- **Tests:** npm test 2,989: 2,988 passed, 1 skipped, 0 failed. learning-my-day-focus.spec.js 200/200 (10 each), the two-device case
  10/10, learning-sync.spec.js 8/8, learning-ui.test.js 10 runs of 20/20. ESLint on the changed files: 0 errors.
- **Not verified:** physical phones, screen readers, production, a real account, the mandatory and wider suites locally (hosted only).

### Merge
Pins recomputed at b403a2f and equal to ci.yml; the fixes change served bytes, so pin again. main is now ff0250d (TASK-092):
CHANGELOG and TEST_REPORT conflict. TASK-093 conflicts in ci.yml, CHANGELOG and TEST_REPORT; index.html merges by itself.
Whichever lands second recomputes the pins on the merged tree.

### Owner questions, recommendations
(1) Keep 7 days, and look again once re-checking is live: until then every session turns Blocked after a week, though it still
starts. (2) Yes, home Start opens the session in Focus. (3) Accept the clock-only mirror for now. (4) Yes, leave ticking the step
to L4; a finished timer is not proof that the step is done.

**Gate: `codex` (rework).** After the fixes: `approved`, held (focus-mode.js and learning sync hooks).

## TASK-095 re-review (round 2) — APPROVED WITH NITS (2026-12-23, head b379576, code 919d57e)

Reviewer: independent Claude session (claude2; built by claude1), with its own rendered QA. Report, probes and screenshots:
D:/ChronaSenseQualificationEvidence/20261223-recheck-095/REVIEW_EVIDENCE.md. CI 51305197520: 16/16 on 919d57e; later commits are docs only.

### Round-1 items: all fixed
1. **Resume:** Exit after 8 minutes of Learn gives "Resume session" on home and row, and the next run is 52 minutes. A chain of 8, then 5 + 4 minutes
   across Next and two reloads, ran 60, 52 and 36 minutes and logged 8, 9 and 2, on PC and 360 px, at 100% and 200% text. Two devices: 10/10.
2. **Refused start:** the owner's Work length (25, and 45 in my probe) comes back after Exit, Hide and reload, on PC and phone. The five refusal
   paths pass 5 times each. The refused screen's own Start still runs the session's length.
3. **Keyboard focus:** nine points of every focused control were hit-tested, with Tab and Shift+Tab, Ready and Blocked, in Learn and Do. None is
   covered on PC or 360 px at 100% or 200% text, nor in landscape 740x360.
4. **Panel errors:** the injected errors stay in the panel; Focus starts, exits and logs once. The same holds when the browser refuses to store the place.
5. **Form:** a session in use is last, with its task's name; first save, reload and reopen are right at both sizes and text sizes.

### Also checked
- **The test change after run 51300859556 is legitimate.** The guard clears unfocused name fields 800 ms after a load and is older than this task. With
  it forced to fire right after a quick Start, the run keeps its name, 60 minutes and its one entry. Only a refused screen loses its name; it then asks
  for one and logs nothing wrong. A regular task does the same.
- **Wider suite:** 1,140 -> 1,158 is 17 new cases in learning-my-day-focus.spec.js and one in learning-sync.spec.js, all passing, as ci.yml records. The
  226 failures are the same tests by name in both runs, and scripts/ci-known-failures.json is identical to main.
- **Red zone:** storage.js, timer, accounting, time-ack, rules, functions/ and workers/ have no diff. focus-mode.js gains only the guarded panel call at
  three places; the heartbeat, `_stopHeartbeat`, the doPing guard and the restore order are unchanged.
- **Own runs:** npm test 2,996: 2,995 passed, 1 skipped, 0 failed. New spec 185/185 (5 each). Round-1 probes 23 of 24; R1b times out on its own faked
  clock, as in round 1, and P1 covers it. New probes 34/34. www/ parity OK, lint 0 errors. Pins recomputed at 919d57e equal ci.yml.

### Nits (follow-up, not blocking)
1. Focus keeps its old scroll position. Scroll down, Exit, and the next session opens there with the clock out of view (PC and phone). Set
   `scrollTop = 0` when a new run begins.
2. A full 60-minute run without pressing Next leaves "Resume session" for 40 more minutes, with Learn at "40:00 over": time over in one part is not
   taken off the next ones. It follows DECISIONS #69; the owner may prefer otherwise.

### Not verified
Physical phones, screen readers, production, a real account. Mandatory and wider suites ran hosted only.

### Merge, after release-20261223 (7b6b2f4)
- Conflicts: ci.yml, CHANGELOG, REVIEW, TASKS and TEST_REPORT. index.html and www/index.html merge by themselves.
- ci.yml: keep MANDATORY_COUNT 833 from the release; WIDER_COUNT is 1158 (its 1119 + 39). Take the release's known-failures file (one entry fewer; that
  test passes here).
- Recompute the web and bundle pins on the merged tree: neither side's values are right. Rules stay 14031b8f. Then run a full hosted CI on it.

**Gate: `approved`, held for the owner** (focus-mode.js and the learning sync hooks). Not merged or deployed.

## TASK-098 review — CHANGES REQUIRED (2026-12-23, head 780c932)

Reviewer: independent Claude session (claude1; built by claude2), with its own rendered QA on PC, 360 px and a sideways phone, at 100% and 200% text.
Report, probes, logs and screenshots: D:/ChronaSenseQualificationEvidence/20261223-review-098/REVIEW_EVIDENCE.md. CI 51384663667: 16/16 on this head.

### Must-fix
1. **The page jumps while someone is reading** (index.html, status dock script; new on this branch). The script moves `document.activeElement`, which a tap
   also sets. Tap a part heading on a phone and read on with it just above the notice: the next background save moves the page by itself, 50 px at 100%
   text and 103 px at 200%. Shown with a real save, about 13 s after the last touch; main does not move. A run saves about every 15 to 30 s.
   Fix: act only on `:focus-visible` (tried: tap 0 px, Tab key still clears). The two notice tests must then reach the row with the Tab key, and one more
   case must show that a tapped heading does not move the page. Recompute the pins, root and www/.

### Fix in the same round
2. `openCard()` in tests/learning-my-day-focus.spec.js can lose the card to a render in the same moment, and the test then waits 30 s for a hidden button:
   13 of 264 branch runs under load, 6 of them in the new four-case test. The race is the same on main and is not an app fault. Open the card and check
   that it stayed open before pressing.
3. CHANGELOG says the round after a Break keeps its place. "Skip break" and auto-start do; "Start next session" opens at the top (only a sideways phone
   can tell). The behaviour is fine; correct the sentence.

### Verified
- **Scroll reset:** main opens the next run 293 to 1,087 px down with the clock hidden; the branch opens at 0 with the clock in view, learning and regular,
  first start and after Exit, PC and 360 px, 100% and 200% text. Hide, then Open focus, keeps the place. Minutes are logged once and unchanged.
- **Break:** Hide, Skip break and auto-start keep the place on a sideways phone. Elsewhere a Break has nothing to scroll.
- **Notice:** with a real save held open, main covers the focused row by 43 px and the branch clears it. No control stays covered with a short or long text;
  no focus loss, no creep, and nothing moves when the notice shrinks or when nothing near it has focus.
- **New tests:** 7 of 7 fail on main. The :214 case passed 90 of 90 on main and 30 of 30 here, so the intermittent failure itself was not reproduced; its
  cause was, every time.
- **npm test:** 3,004 tests, 3,003 passed, 1 skipped, 0 failed. Pins recomputed at 780c932 equal ci.yml. www/ parity OK, lint 0 errors.
- **Red zone:** focus-mode.js gains 12 display lines and loses none. Heartbeat, `_stopHeartbeat`, the doPing guard, restore order, accounting, storage,
  schema and rules are unchanged.

### Follow-ups, all on main today (not for this task)
- **My Day:** confirmed. The same notice covers the focused control there, by 20 px on PC and 32 px on a phone, with real Tab presses and a real save.
- **Regular Focus run on a 360 px phone:** the notice hides Hide and Exit for the whole run, and most of Skip break. Taps still reach them. Worth its own task.

### Not verified
Safari, Firefox, physical phones, screen readers, production, a real account. Mandatory and wider suites ran hosted only.

**Gate: `codex` (rework).** After the fixes: `approved`, held (focus-mode.js).

## TASK-098 recheck (round 2) — APPROVED WITH ONE NIT (2026-12-23, head eddc9d2, code d4d7ebf)

Reviewer: independent Claude session (claude1; built by claude2), with its own rendered QA. Report: "Round 2" in
D:/ChronaSenseQualificationEvidence/20261223-review-098/REVIEW_EVIDENCE.md. CI 51403544530: 16/16 on this head.

### Round-1 items: all fixed
1. **Page jump while reading:** 0 px after a touch tap or a mouse click, at 100% and 200% text (round 1: 52 to 121 px), also when the panel is drawn again, on
   the slider, and when "Next" moves the focus by script after a tap. Nine real background saves moved nothing. With the Tab key the row still moves clear, on
   PC and phone. No text field is shown in a learning run, so typing cannot move the page.
2. **Tests:** the two tap cases fail on the round-1 code; the notice cases use real Tab presses. `openCard()` keeps the card through forced redraws, where the
   old one loses it. Under my round-1 load the new spec passed 276 of 276; the old helper stalled 2 times in 264. No assertion or timeout was loosened.
3. **CHANGELOG:** corrected, and true.

### Also checked
npm test 3,004 tests: 3,003 passed, 1 skipped, 0 failed. Pins and WIDER_COUNT 1167 are right, www/ identical. The app change is one line in the status dock
script; focus-mode.js is as in round 1, and timer, accounting, storage, schema and rules have no diff from main.

### Nit (not blocking)
On PC, click a heading and then press an arrow key or Shift: the browser then counts it as keyboard focus, and the next save can move the page 52 px once.

### Follow-ups, all on main today (not for this task)
- After Start, the keyboard is still in My Day behind the Focus screen: 54 to 57 Tab presses to reach Focus, passing "Delete planned task". Worth its own task.
- From round 1: the notice covers the focused control on My Day, and hides Hide and Exit in a regular run on a 360 px phone.

### Not verified
Safari, Firefox, physical phones, on-screen keyboards, screen readers, production, a real account. Mandatory and wider suites ran hosted only.

**Gate: `approved`, held for the owner** (focus-mode.js). Not merged or deployed. Recompute the pins if main moves before the merge.

## Review TASK-097 - CHANGES REQUIRED (MV3 "actual stop and upgrade" test under load)

Reviewer: claude1, independent of the builder (Codex). Head ae3d37e, tested code 1f52fd5, main 33646c7.
Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-097/REVIEW_EVIDENCE.md

The first cause is right and fixed: with a delayed offline reply, main's test fails 8/8 and the new one passes. The test is also stronger: it catches an
extension that does not replay after a crash, which main's test misses. But it still hangs after the simulated crash: **31/32** for the unmodified spec
under load, and 76/80 for an instrumented copy with the same waits. Passing runs take about 35 s or less; the failure used all 120 s.

### Must fix
1. **Wait for the killed browser to be gone.** "disconnected" fires while 4 to 6 of its child processes still run. Relaunching then can leave the worker
   never started. Before relaunching, wait, with a limit, until every process id already returned by getProcessInfo has exited (0 of 184 runs with this wait
   had that failure; 3 of 80 without it did).
2. **Find the cause of the storage error, and stop if it is the extension.** Even with that wait, 9 of 184 runs hung: the extension gets
   `LOCK: Access denied` from its storage at startup and stays paused, because `trackingFault` in background.js is never cleared. Find out who holds the
   lock. If only an extension change can fix it, set this task `blocked` and report; do not retry around it in the test.
3. **Remove the blank tab and its comment.** Extra tabs woke none of the stuck workers, so "crash restore can leave the worker dormant" is not the cause.
4. **Give each new wait a limit and a named error.** The replies and the disconnect are bare promises, so a failure prints only "Test timeout" with no
   line. That hid this problem.
5. **Correct the CHANGELOG cause, and prove it with at least 100 runs under load, 0 failures.** At a 2 to 5% failure rate, 32 runs often pass by luck.

### Checked
- No assertion removed; no skips, retries or known-failure entries; MANDATORY_COUNT 833 and WIDER_COUNT 1158 unchanged; no app or extension change.
- All 8 breakages that change behaviour were caught. npm test: 3003 passed, 0 failed, 1 skipped. Hosted CI 51377309149: 16/16 on attempt 2.

### For the owner (not part of this fix)
If the browser crashes and is reopened at once, the extension may stay off or paused until a later restart; time in that period would not be recorded. Time
already saved is kept. Seen only in automated browsers under heavy load (7 of 193 immediate restarts), never in a normal Chrome window, which was not
tested. Recommend a separate task so the extension retries after a storage error at startup.

### Not verified
Who holds the lock; a normal desktop Chrome or Edge; the storage error on Linux CI.

**Gate: back to `codex`.** Not merged or deployed.

## Review TASK-097 round 2 - APPROVE WITH NITS (MV3 "actual stop and upgrade" test under load)

Reviewer: claude2, built neither round. Head 5274016, tested code 47fb1af (the later commit is records only), main 33646c7.
Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-097-r2/REVIEW_EVIDENCE.md

All five round 1 must-fix items are done. **120/120** passed under load (four workers, no retries, slowest 32.8 s). An earlier start of that run failed 120/120
through my own setup error, before any browser started; it says nothing about the test.

### Must fix
None.

### Checked
- **Cause.** Supported. In the builder's 200 control cases, the 3 failures are the 3 in which the killed browser held the lock longest after the new worker was
  found. Planting the same lock in the real test makes it fail: 0.4 s passes, 3 s gives `LOCK: Access denied`, 8 s and 15 s give another storage error.
- **The wait.** Holds real handles, opened before the kill. It matched none of five look-alike profiles, covered children started after the scan, and left no
  helper process behind. It never kills anything; the only kill is this test's own browser PID, as on main.
- **Product faults still fail the test.** 13 breakages caught, including a wiped outbox, a duplicate entry, a write accepted on a 503 and a storage error after
  the crash. The two that change nothing pass.
- **Assertions.** None removed. No skips, retries, relaunch loops or known-failure entries; .github, scripts and browser-extension have no diff.
- npm test: 3003 passed, 0 failed, 1 skipped. Hosted CI 51414355916: 16/16 on the first attempt, both cases passed on Linux.

### Nits (optional, none block the merge)
1. CHANGELOG.md:7628: add that only one of the three failures showed the LOCK text, as TEST_REPORT.md says; for the other two the lock is likely, not proven.
2. tests/accounting-extension-mv3.spec.js:75: on Linux and macOS a failing `ps` is read as "all exited", so the wait is skipped silently. Reject on error.
3. Same file, line 59: after a parent has exited, its start time is missing and the age check always passes. An unrelated Chrome process whose dead parent had
   the same id could then be waited on. Very unlikely; the worst result is a named timeout.
4. CHANGELOG.md:7635 "none removed or loosened": the badge check (line 270) now polls for up to 5 s instead of checking once. Reasonable, but say so.

### For the owner (extension, not part of this task; both are already on main)
1. **Tracking pauses after ordinary tab changes.** background.js:417 compares saved and re-read text, but Chrome returns the keys in a different order, so the
   check always fails and tracking pauses until Chrome restarts the extension's worker. Reproduced on the unmodified extension with one tab, in Playwright's
   Chromium 149. Not checked in an installed Chrome or Edge. Recommend a separate, urgent task: compare the values, not the text.
2. **After a crash and quick reopen, tracking can stay paused.** Right as the builder described. A storage error at startup stays in `trackingFault`
   (lines 23-30) and every tab event is ignored. It ends only when Chrome stops the worker, normally after about 30 s without events, and another event starts it.
   Someone switching tabs often can stay paused. If the last heartbeat is over 5 minutes old, the gap is not recorded. If it is newer, the gap is added to
   the site open before the crash. Saved entries are kept.
   A retry is sound if it repeats only the first storage read in `init` (line 113), with a limit, before anything is changed: a prototype recovered in about 6 s
   with one write. Do not just clear `trackingFault`. Other errors set it on purpose, and carrying on without `init` could overwrite the saved open session or
   log time against the wrong start.

### Not verified
The lock error on Linux or macOS; a normal desktop Chrome or Edge; teardown longer than 60 s (fails with a named error); why round 1's worker sometimes never
started (not seen again).

**Gate: `approved`, held for the owner.** The change is test-only, but main is live production and only the owner merges. Not merged or deployed.

## TASK-099 review — CHANGES REQUIRED (2026-12-23, head 74b7702)

Reviewer: independent Claude session (built by claude2). Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-099/.
**The Worker code and the deploy script pass. Both must-fix items are in docs/LEARNING_RELEASE_RUNBOOK.md; no code change is required.**

### Must-fix
- **M1 — pasting the runbook can deploy the wrong code, and its checks still pass.** `docs/LEARNING_RELEASE_RUNBOOK.md:82-86` (section 3).
  The lines do not depend on each other, so a failed step does not stop `gcloud functions deploy`. Reproduced by pasting the block with a fake
  gcloud (`stale.sh`, `runbook-stale-source.txt`):
  - **Second use** (section 7 says to repeat it for a corrected source): `~/ta` and `~/fn` still exist, because the Cloud Shell home is kept.
    `mkdir` fails and the **old, faulty** source is deployed, in the same window and in a new one.
  - **Mistyped commit:** the checkout fails and whatever is on `main` is deployed. A failed `functions-shared` check does not stop it either.

  `SAME SETTINGS`, the 401 and "today's plan" all pass with the wrong source. The note about `mkdir` (line 91) comes after the deploy.
  Section 5 has the same fault (`:117-119`): one block holds the tests, the plan and `--confirm`, so a paste deploys the Worker even if a test
  fails, and before anyone reads the plan. **Required:** new folders each time; every step chained; the full SHA compared with
  `git rev-parse HEAD` and proven to be on `origin/main`; the deploy impossible unless all of that passed; `--confirm` in its own block after the plan
  check; the Worker folder's commit and clean state checked. `fixed.sh` holds a version of section 3 that passed six cases. The Execution Review
  runbook uses these sections, so it gets the fix too; check its own command lines for the same fault.
- **M2 — nothing checks the second user after the Worker deploy.** `docs/LEARNING_RELEASE_RUNBOOK.md:128-133` (section 5, "Verify"). The script refuses a
  missing, blank or owner-equal second subject, but it cannot recognise a wrong one: a typo, or `replace-with-second-sub`, deploys. The dashboard then
  still shows 8 bindings, and the second user is cut off unnoticed. Sections 4 and 7 check both users; this one checks one. **Required:** in step 4
  the second user also asks for today's plan from their own account, before anyone reconnects; if it fails, roll back.

### Nits (recommended in the same round, not blocking)
1. `scripts/deploy.mjs:158`: `--dry-run --confirm` together deploy. It needs a named variant, but contradictory flags should be refused.
2. `scripts/deploy.mjs`: refuse a value that starts with `replace-with-`, the placeholder of `deploy-vars.example.json`.
3. A bare `npx wrangler deploy` still takes `src/index.js` (full Worker) from `wrangler.jsonc:4` and removes all six settings. It fails closed: no user
   is allowed, so Execution Review is not usable, but both users are cut off. Already so before this task, and the file was out of scope. Follow-up:
   point `main` at the learning-only entry.
4. CI does not bundle `src/learning-only.js`. Follow-up, not a release blocker: it bundles here, and its imports are the ones CI bundles for the other
   two. Until then, run `npm run deploy -- --learning-only --dry-run` before `--confirm`; the runbook should say so.
5. `TASK_029_HANDOFF.md:165` (disable the second user) and `TASK_012_HANDOFF.md:62` give commands the script now refuses. That is safe. The README names the
   other ways to remove a user; a pointer in the first file would help in a hurry.

### Checked, no defect
- **Tools:** learning-only lists exactly the 16 names. The review tools are not listed, and calling one answers like an unknown tool, before the backend.
  No learning-only tool text or server text contains the word "review". `tools/list` of the full (21) and forward-fix (11) Workers is byte-identical to main.
- **deploy.mjs:** 27 argument lists, 19 settings files and 5 npm cases against a fake wrangler (`defeat-deploy.txt`). Only `--full` runs the full Worker, no run
  lacks the second subject, and no setting value was printed. `npm run deploy -- ...` also works from PowerShell.
- **Request size (builder's question 1): the build is right and the entry was wrong.** A learning session may be 40 KiB, so the three learning writes need
  the 60 KiB limit; without it three tests fail. No review tool gets it. The acceptance line in TASKS.md is corrected.
- **gcloud:** every flag exists in the current reference. The source of gcloud 596.0.1 shows that an update sends only what a flag names, so a source-only
  update keeps the env vars, secret, service account, memory, CPU, timeout, instance limits, concurrency, ingress, entry point and runtime, and leaves public
  access alone. Pinned traffic stays pinned for later deploys, as section 7 says. The settings check caught a changed, blank and unread setting and
  showed no value.
- **Order and rollback:** Function, Worker, reconnect, test is right. So are the old version before the reconnect and `--forward-fix` after it.
- **Mutations:** 13 guards broken one at a time; tests fail for each. **Own runs:** Worker 137/137, Functions 418/418, npm test 3,004: 3,003 passed,
  1 skipped, 0 failed; lint and www/ parity pass. CI 51398215343: 16/16 on this head.
- **Records:** CODEMAP, CHANGELOG, TEST_REPORT and DECISIONS #70 are accurate. No secret or account identifier was added.

### Not verified
Any real gcloud, Cloudflare or ChatGPT step; live settings, revision and Worker version; whether the live connection already holds a new permission.

**Gate after recheck: `approved`, held for the owner** (it decides what production turns on, and holds the deploy instructions). An approval covers the merge
only. **The Function and Worker deploys each need separate owner approval.** Nothing was merged or deployed.

## TASK-099 recheck (round 2) — APPROVED WITH NITS (2026-12-23, head 2ea2e44)

Reviewer: the round 1 reviewer (independent Claude session; built by claude2). Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-099/round2/.
Hosted CI 51408349711: 16/16 on this head. **No must-fix is open.**

### Round 1 items: both fixed
- **M1, wrong source.** I pasted the runbook's literal blocks with my own fakes, ignoring every `STOP` (`r2.sh`, 27 cases). Second use in the same and in a new
  window, mistyped commit, failed clone, failed `npm ci` and tests, a setting lost before or changed by the deploy, wrong order, every block twice, and a new Cloud
  Shell or Git Bash window halfway: wrong or old source was never uploaded, no Worker went out untested, and the window stayed open. Three further
  probes are nits 1, 3 and 4.
- **M2, second user.** Section 5.6 has both users read their own plan before anyone reconnects, with an immediate rollback if one fails. The Execution Review
  runbook has it too.
- **Script guards:** `--dry-run --confirm` and a `replace-with-` second subject are refused; with a guard removed, a test fails (3 of 3).

### `live` against Google's documentation and gcloud's own code
- The field names are right: `serviceConfig.revision`, `buildConfig.source.storageSource.bucket` and `.object`. gcloud 596.0.1's own format code prints them
  as the runbook expects. Its own zip code, run on the real `functions/` folder, gives an archive that `live` finds identical, and adds no `.gcloudignore`.
- **Access:** reading the archive needs `storage.objects.get`. Google documents that a project Owner has it by default on the project's buckets, but it can be removed.
- **A false stop cannot cause harm.** `NOT READ` says only to wait with the Worker: the new Function stays live and works with the old Worker. `WRONG SOURCE` or a settings
  stop leads to Block C, which returns traffic to the revision that served before. At that point the Worker is still the old one, so nothing breaks.
- **Privacy:** no setting value was printed or left on disk in any case. The downloaded source is this repository's own. The real wrangler shows the six
  values as "(hidden)" in the compile step.

### Also checked
- `worker_prepare` with the real repository, npm, tests and wrangler (compile only, fake settings, a folder name with a space): `PREPARED`, clean folder, right plan.
  `prepare` works for this head and for `ce24092`.
- **Execution Review runbook:** its `--full` lines deploy only the full Worker prepared for them. Its rules line, run literally with a fake firebase, deploys only from the
  right commit, unchanged, with rules that match the pin.
- **Own runs:** Worker 139/139, Functions 418/418, npm test 3,004: 3,003 passed, 1 skipped, 0 failed; lint and www/ parity pass.
- **Ease of use:** two helper pastes, then one short line at a time, each ending in one word to look for. The helpers are long but never edited. Only nit 2 is
  heavier than the safety needs.

### Nits (runbook text; best done before the release, not blocking the merge)
1. **An unfilled commit reuses the last one.** Pasting `prepare <release commit>` as it stands, in a window that has prepared before, gives a bash error, and the
   next line then uploads the **earlier** approved commit. `READY` and `LIVE` do name that commit. Write the placeholder in quotes,
   `prepare "<release commit>"`: it then prints `STOP` and clears the old one. The same for `worker_prepare`.
2. **Block A is slow in a new window.** It first needs a clone, an install, all tests and a valid settings file, while a user may be cut off. A rollback needs none of that. Add:
   `npx wrangler rollback <old version> --name chronasense-conversational-bridge` from any Worker folder with wrangler installed.
3. **`record` pasted again after a deploy** overwrites the rollback point, so Block C "returns" to the new revision. Section 7 warns, and the owner wrote the old one down.
   Better: let `record` keep the earlier notes under another name.
4. **`record` forgotten in a later release:** `ready` accepts the notes of the release before, so Block C goes back one revision too far. Let `ready` also compare
   `serving` with `~/old-revision.txt`.
5. **Say what to do on `NOT READ` and on a gcloud error.** Try `live` again; if it still fails, the account cannot read the source bucket: leave the Function, do not start the
   Worker, ask. If gcloud itself printed `ERROR`, the old revision still serves; `live` may then say `NOT SERVING` although nothing is pinned. Trying the download on the
   current live source before the release would show a missing permission early.
6. `TASK_029_HANDOFF.md:165-171` says that the settings check "differs by exactly these two names" after the second user is removed. It prints
   `STOP: CHRONASENSE_SECOND_SUBJECT is missing or empty` instead. Say that this is expected there and is no reason to roll back.
7. Follow-ups from round 1 stay open: CI does not bundle `src/learning-only.js`, and `wrangler.jsonc` still names the full Worker.

### Not verified
Real gcloud, Cloud Shell, Cloudflare and ChatGPT; live settings; that the owner's account can read the source bucket; the exact form of the live revision name (a longer form
would give a false `NOT SERVING`, not a wrong deploy).

### Merge
TASK-098 (6c471e0) conflicts in CHANGELOG, REVIEW, TASKS, TEST_REPORT and planning/BUILD_QUEUE.md, one place each, all added entries: keep both. BUILD_QUEUE.md is the only one beyond the usual
records. CODEMAP merges by itself. Run hosted CI on the merged tree. `<release commit>` in the runbook is then the full SHA on `main`, given to the owner with the deploy approval.

**Gate: `approved`, held for the owner.** It decides what production turns on. This covers the merge only. **The Function and Worker deploys each need separate
owner approval.** Nothing was merged or deployed.

## TASK-099 recheck (round 3, text only) — APPROVED (2026-12-23, head 3100119)

Reviewer: the round 1 and 2 reviewer (independent Claude session; built by claude2). Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-099/round3/
(`r3.sh`, `r3-results.txt`, `ci-a1-*.log`). **No must-fix is open.**

**Scope confirmed.** `c440ea5..3100119` changes docs/ (two runbooks), TASK_029_HANDOFF.md, CHANGELOG, TEST_REPORT and one TASKS status line. Worker, functions, scripts,
tests, package.json and CI are identical to the approved 2ea2e44, so I did not repeat the suites or the code review.

### Paste cases: 28 of 28 as expected
The runbook's literal blocks with my own fake gcloud, npm and wrangler, real git, node and deploy.mjs, every `STOP` ignored; three cases in an interactive shell.
My first run marked those three as failed: my window check counted the echoed input twice. Fixed in the harness, then all were run again.

- **Nit 1, fixed.** An unfilled commit on second use, Function and Worker: `STOP`, the earlier commit is cleared, nothing is uploaded.
- **Nit 2, fixed.** Block A works alone in a new window. The text allows it only before the ChatGPT reconnect, in both runbooks; if unsure, the "after" row applies.
- **Nit 3, fixed.** `record` again, in the same or a new window, is refused; Block C still goes to the revision from before the release.
- **Nit 4, fixed.** `record` forgotten: `ready` stops. After doing what its message says, a rollback goes back exactly one release. The deploy line pasted twice deploys once.
- **Nit 5, fixed.** A source that cannot be read stops at `record`, before any deploy. `NOT READ` after a deploy: `live` works when run again. After a gcloud `ERROR`,
  `serving` shows the old revision.
- **Nit 6, fixed.** The TASK_029 text matches what the helper prints.
- **Round 2 cases again, no regression:** mistyped commit, failed clone, failed tests, lost second-user setting, changed secret version, wrong order, every Function block twice, new
  windows halfway, the wrong Worker variant, shared files that differ, split traffic.

### Ignoring `allTrafficOnLatestRevision` hides nothing that matters
It is where the traffic goes, not a setting, and `live` checks that directly. Pinned after `record`, and pinned by an earlier release's rollback: `same` says
`SAME SETTINGS`, and `live` stops with `NOT SERVING: <new> has the right source, but <old> serves`. It never said `LIVE` while old code served.
So `same` alone is no proof that a deploy serves; the runbook asks for `live` first. Without this change, a corrected deploy after a rollback would always have
stopped with a false settings difference.

### Setting the old rollback point aside
- `record` failing after the set-aside: nothing is deployed and the old point is still in `older-revision.txt`. The line pasted twice does not lose it.
- **Only deliberate misuse loses it from the files:** set aside and `record`, both twice, within one release after a faulty deploy, against the message "Keep it for this
  release". The owner has then still written the revision down (section 2), and Cloud Run keeps it. Not a must-fix; see nit 1.

### Nits (optional, not blocking)
1. A set-aside name with the date (`~/old-revision-$(date +%F-%H%M%S).txt`) could never overwrite an earlier one.
2. Section 7, corrected Function, step 2: add that `<new revision>` must be neither the old nor the faulty one. After a gcloud `ERROR`, section 3 already says to stop and ask.
3. Still open from round 1: CI does not bundle `src/learning-only.js`, and `wrangler.jsonc` still names the full Worker.

### Hosted CI
Run 51418691782 on this head: 16/16 on attempt 2. Attempt 1's report names one failure outside the baseline, `learning-my-day-focus.spec.js:214` (PC, 100% text: "Do 25 min"
was under the bar). This branch changes no app, test or CI file, so it is not caused here. It is an intermittent layout failure that already exists on `main`, worth its own look.

### Not verified
Real gcloud, Cloud Shell, Cloudflare and ChatGPT; live settings; that the owner's account can read the source bucket (`record` now tests this before anything changes);
the exact form of the live revision name (another form gives a false stop, not a wrong deploy).

**Gate: `approved`, held for the owner.** It decides what production turns on. This covers the merge only. **The Function and Worker deploys each need separate
owner approval.** Nothing was merged or deployed. Merge notes for TASK-098: see round 2.

## TASK-102 review — CHANGES REQUIRED (2026-12-23, head 1e4de14)

Reviewer: independent Claude session (claude2; built by claude1). Base `main` 1f325a1. Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-102/ (`shots/`, `probes/`, logs).
The design is sound and logged time is safe. Two small faults break promises this change makes itself. Both are in `learning-finish-ui.js`.

### Must fix
1. **Text is lost while the sheet says it is kept** (`learning-finish-ui.js:293-298`, `:290`, `:138`, `:302`, `:131`). When the device has no room, the form says "Save it before you
   close." Pressing Done ignores that `keep()` failed and leaves the form. Without a connection the sheet then says "Your reflection is kept on this device and recorded when you are
   back online". Close asks nothing, because the question exists only for the form. After a reload the text is gone and nothing was sent.
   Reproduced in the app (probe P1, `shots/P1-unkept-offline.png`): nothing stored, no question asked, empty box after the reload. The contract says typed text survives a failed save.
   By code, a refused outcome (`:131`) has the same gap: its `put` is not checked, and Close then drops the second person's text.
   Fix: carry "not kept" into the sending and refused states, say so there instead of "kept", and ask before closing. Test: no room + offline, no room + refused by the account.
2. **The sheet covers the app's own dialogs** (`learning-finish-ui.js:356`). DECISIONS #71 says it does not open while another dialog is open. The check only finds native
   `dialog[open]`, but "Log past block", the log form and the others are `.overlay.open`. With "Log past block" open and the keyboard on a button, the sheet opened over it (probe
   P2b, `shots/P2b-retro.png`). Nothing typed was lost, but it interrupts another entry. The existing test uses only the native "More" dialog.
   Fix: include the app's open overlays, and test one real one.

### Nits
1. DECISIONS #71, default 3, names only the missing Life entry. It also has a second effect: a daily learning routine counts as done only from `plan_step_completed`
   (`daily-routines-model.js:81`), so a step finished in the sheet leaves that day's routine open. Say so, whatever the owner chooses.
2. If default 3 is switched on, `finishStep()` returns at `:92` before the event when the step is already done. If saving the event fails once, "Try again" never writes it. Record the
   event for a completed step too (it has a fixed key, so it cannot double), and test the switch in both positions.
3. On a phone "Not now" scrolls away with the heading (`shots/U1-phone-end.png`), and a phone has no Esc key. Keep the heading in view.
4. Voice (`index.html:16044`): a refused microphone says "Voice error — try again", which cannot help; say that access is blocked. Pressing Done while it listens replaces "Saving…"
   with that same message (seen with a simulated microphone).
5. Forty or more long objectives in a non-Latin script exceed 14 KB with nothing typed, so such a session can never be finished ("Shorten the text"). Rare. Shorten the labels further then.
6. Offline save, then switching to another account and back before the connection returns: the reflection stays "waiting" until the next connection or reload. It is not lost.
7. Test gaps: three mutants survive. The account check inside the transaction (`learning-sync.js:140`), the exclusion of Learning Plans runs (`learning-ui.js:264`; the test's run has no plan
   item) and the wait for the entry. The code is right in all three: a Learning Plans run with a plan item asked once, there only.

### Checked
- **Logged time first.** Every index.html hunk is explained: the release token, two import-map names, and `startVoiceLog(sink)`, unchanged when called without a sink. With the token
  normalised, nothing else differs. No timer, heartbeat, `doPing`, restore-order, Focus or accounting line changed; `focus-mode.js` is not in the diff. The entry exists when the
  sheet opens, and is the same with the sheet working, skipped, unable to open, throwing, or unable to read its store. That the run ends while offline was not tried.
- **One shape.** An outcome made in the app (": " inside an objective, emoji, two equal objectives, several lines) was read by the real server code: the same one is a no-op, a different one is
  409, and the reverse is final in the app. `<objective>: <proof>` is safe: nothing splits it again, it is only shown. It cannot be split reliably later, so L4b must not try.
- **Evidence rule.** Empty or blank proof always becomes "Not shown yet". Of two equal objectives, one can be shown and one open.
- **Plan step.** Ticked only after the outcome is recorded, once; Continue never does. An already done step is left alone; so is a deleted one (by code).
- **Two devices.** The first outcome stays, the second text is kept beside it, a queued one is sent once. A device that only watches the run never opens the sheet.
- **Sync.** `recordOutcome()` adds a compare-and-set on the same document with the same merge. The outcome is its own field and the format is unchanged, so a device on the old version neither
  loses nor reverts it (by code; no old build was run). `storage.js` adds one name to the account-change list, which sign-out also uses.
- **Security.** Session and outcome text is escaped; links go through the safe-link check; the app stores no audio.
- **UI** (PC, 360 px, 100% and 200% text; screenshots looked at): focus in and back, Esc, Tab order, names, contrast and target sizes pass, and the save error is in view. Two objectives take
  about a minute. The Break is a good moment. With auto-start the next round begins under the open sheet, and typed text and both entries stay right. Exit never opens it.
- **415775e** (here 20adec2): only pins the start of one case to noon. Correct, no assertion changed. The other edited tests are not weaker; the changed full run now also closes the sheet.

### Tests
`npm test` 3,031: 3,030 passed, 1 skipped, 0 failed. Lint has no errors. learning-finish 22/22, learning-sync 12/12, learning-my-day-focus 46/46. www/, rules and shared copies match; web, bundle and
rules pins reproduced. Hosted CI 51446566163: 16/16 on this head. Mutants: 15 of 18 killed.

### The four defaults (owner's decision; my recommendation)
1. Opens at the end of the run, never on Exit: **keep**, with must-fix 2.
2. Can be skipped: **keep**. Forced reflection would get empty answers, and "Reflection waiting" is a clear reminder.
3. No history event: **change it. Done should write the same `plan_step_completed` event as Learning Plans.** Otherwise the same action gives different results by button: Life misses the step
   and the daily learning routine stays open. The proof, hard and unclear text should still wait for L4b. Needs nit 2.
4. Voice: **keep**. The browser or phone turns speech into text and may use its own online service for that; the app keeps no audio.

### Merge with TASK-101 (tried with 2007852, nothing written)
Conflicts: `.github/workflows/ci.yml` (count and pins), CHANGELOG, TASKS and TEST_REPORT: keep both entries. The combined count is 1167 + 25 + 34 = 1226 (list it to confirm), and the web and bundle
pins must be computed again. index.html, CODEMAP and the edited test merge by themselves. By reading, the two keyboard rules fit together: TASK-101 leaves an open dialog alone.
Run both test files on the merged tree.

### Not verified
A real phone and its back button, a screen reader, real speech, the live account, an old build next to this one, and the merged tree with TASK-101. The wider suite ran only in hosted CI.

**Gate: status `codex`.** When fixed, the gate is `approved` (synced learning data; the owner merges). Nothing was merged or deployed.

## TASK-102 review, round 2 — CHANGES REQUIRED (2026-12-23, head b54c585)

Reviewer: independent Claude session (claude2; built by claude1). Diff 181901e..b54c585. Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-102/round2/.
Must-fix 2, default 3 and the nits are done. Must-fix 1 is done for every way out except one: Escape pressed twice.

### Must fix
1. **A second Escape closes the sheet and loses the text, although the owner answered "Cancel"** (`learning-finish-ui.js:303`, `:348-360`). Only when this device has no room to keep the text.
   Chrome lets a page stop Escape once; the next Escape without a click or key in the page arrives as a `cancel` event that cannot be stopped. The app still asks "Close and lose it?", but the
   browser closes the sheet whatever the answer is. Reproduced (probe F1): the first Escape asks and stays open; the second asks, Cancel is chosen, and the sheet closes. Nothing is stored, and
   opening it again shows an empty form. With a key typed after each Cancel it closed on the third. The sending and refused states close the same way (probe E1). With room, Escape keeps the text.
   Fix: on the dialog's `close` event, open it again if `shown` is still set (`closeNow()` and `reset()` clear it first). I tried that one line locally and then removed it: after five Escapes, each
   answered Cancel, the sheet was open with its text. Test: no room, Escape twice with Cancel, in the form and while sending.

### Nits
1. The test for a crash between the tick and its event does not cover the line that stores `tickedAt` first (`finishStep`): with that line removed, all unit tests still pass. The code is right.
2. If the device has no room even for the small "history" record, the retry lives in memory only (by code). After a reload the event is never written, although the message says "The app tries again
   by itself". Rare; say "leave the app open" there, or name it as a known limit.
3. Both devices pressing Done at the same moment with the same content (for example nothing typed) each write the event, in their own device's history. The key is the same, so each device
   has one. With different text only the first device writes it.

### Checked
- **Kept means kept** (full storage, with and without a connection): typing, Done, Not now, Close, a refused save and a text refused by the other device all say that there is no room, and ask before
  closing. Cancel keeps the text for the buttons; for Escape see must-fix 1. With room, the text survives Escape, Not now and a reload. A reload without room loses it, after the sheet said to leave it
  open. An account change without room also drops it (known limit 4 in DECISIONS 71): acceptable, because the open sheet covers the app's own sign-out.
- **Overlays**: 21 overlays and dialogs, each forced open in turn: the sheet waited, then opened exactly once. The 22nd, the Focus block screen, opens with another class (`show`) than my probe used,
  so it was checked by code only. With "Log past block" half filled in, its text and keyboard focus were untouched, and the sheet opened once after Cancel.
- **Default 3**: one event after a double tap, a reload, a failed save followed by two restarts, and offline then online with reconnects and a reload; none on the other device. None on Not now
  or Continue. Type, key and fields are those of a tick in Learning Plans; unticking and ticking there afterwards still leaves one. The off position has a passing test.
- **Phone and microphone**: "Not now" can be reached at the end of the form at 360 px and on PC, at 100% and 200% text. A blocked microphone now says what to do. The ordinary log form uses the same new
  message (by code).
- **Nothing else moved**: `focus-mode.js`, `storage.js`, `learning-sync.js` and `learning-ui.js` are not in the diff. The only index.html change is that microphone message. The logged entry stayed the same.
- **Tests are not weaker**: `learning-sync.test.js` only adds an assertion. `tests/learning-sync.spec.js` changes one expectation because default 3 is on, and adds a case.
- **UI**: PC, 360 px, a phone on its side, and 1280x720 with 200% text: nothing is cut off, contrast passes, and the fixed heading leaves room to type.

### Tests
`npm test` 3,042: 3,041 passed, 1 skipped, 0 failed. Lint has no errors. learning-finish 32/32, learning-sync 13/13, learning-my-day-focus 46/46. www/, rules and shared copies match; web, bundle and rules
pins reproduced. Hosted CI 51456956107: 16/16 on this head, first attempt. On the app files of 1e4de14 the updated tests fail as they should: 11 of 77 unit tests and 16 of 32 browser cases.
Mutants: 9 of 10 killed (nit 1).

### Before the merge
- **Owner confirmation: default 3.** Done now writes `plan_step_completed` to Life history and closes the daily learning routine. It follows my round 1 recommendation. The owner has been told but has
  not confirmed it. One switch turns it off (`recordsStepHistory`).
- **TASK-101** (tried with a6fce01, nothing written): conflicts in `.github/workflows/ci.yml`, CHANGELOG, REVIEW, TASKS and TEST_REPORT; no app file. Keep both entries. The combined count is
  1167 + 34 + 36 = 1237 (list it to confirm). Compute the web and bundle pins again and run both test files on the merged tree.

### Not verified
A real phone and its Back button (Chrome on Android may treat it like Escape), a screen reader, real speech, the live account, an old build next to this one, and the merged tree with TASK-101.
The wider suite ran only in hosted CI.

**Gate: status `codex`.** When fixed, the gate is `approved` (synced learning data; the owner merges). Nothing was merged or deployed.

## TASK-102 review, round 3 — APPROVED WITH NITS (2026-12-24 UTC, head 84597f0)

Reviewer: independent Claude session (claude2; built by claude1). Diff 20425c1..84597f0 only. Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-102/round3/.
The must-fix of round 2 is fixed: after "Cancel", repeated Escapes no longer lose anything. Nothing is left to fix before the merge.

### Nits
1. **Escapes can reach the page behind in the moment before the sheet is back** (`learning-finish-ui.js:473`). The guard that keeps keys inside the sheet looks at `dialog.open`, which is false in that
   moment. A machine-made burst of 25 queued Escapes ended the Focus break behind the sheet; its entry was already logged. At human speeds it did not happen: 40 Escapes in a row without a pause, held
   at 33 ms, and every 120 ms let no key through. It is no step back: before this fix every key after the unwanted close reached the page. Fix: `if (dialog?.open || shown)`. Tried
   locally and removed again: the burst then let no key through either.
2. Defaults 1, 2 and 4 are still marked as not confirmed in DECISIONS 71. The owner can confirm them with the merge.

### Checked
- **Escape with full storage**, in the installed Chrome (headless), at PC size and 360 px, in the form, while sending, while waiting for a connection, after a refusal by the account and in the result
  with refused text: 7 slow Escapes and then about 30 fast ones. The sheet stayed open with the same text, caret, focused control and scroll position, and nothing was sent again.
- **It still closes**: after Escapes, OK closes it for good, the keyboard returns to "Finish session", Tab moves on, and later Escapes do not bring it back. Done, Continue, Not now and an account
  change close it once (the builder's tests, passed here). An account change in the very moment between close and reopen also leaves it closed and empty.
- **Around it**: a dialog opened on top takes its own Escape and leaves the sheet alone. The sheet also kept its text after a change of view and after midnight. No reopen loop. Sign-out was checked by code only:
  it takes the same `reset()` as an account change.
- **Normal storage is unchanged**: one Escape closes without a question, the text is there again, and the keyboard goes back to the button.
- **Known limit 8 is acceptable**: in every run not one drawn frame showed the sheet closed, so nothing flickers. Only a screen reader may announce it again. Limits 6 and 7 say what the code does.
- **Round 2 nits**: the new unit test catches the mutant that survived then. "Leave the app open" appears only when the device cannot even keep the note.
- **Records**: DECISIONS 71 and TASKS give the owner's confirmation of default 3 (2026-12-24 UTC); TASKS says that it is not a merge approval.

### Tests
learning-finish 42/42 and the four learning unit test files 78/78, run here. www/, rules and shared copies match; web, bundle and rules pins reproduced. The count 1213 is 1203 plus the ten new cases. On the
app file of b54c585, 8 of the 10 new browser cases fail because the sheet closed, and so does the changed wording test. The other two browser cases and the tick-time test guard behaviour that was
already right. No assertion was weakened. Mutants: 6 of 6 killed.
Hosted CI 51490091370: 16/16 on this head, attempt 2. Attempt 1 failed in "Build the web and debug APK release bytes" and the gate that depends on it. Nothing in the diff explains it: apart from tests, texts
and the CI count and pins, only `learning-finish-ui.js` changed, no Gradle or Android file did, and the same commit then passed. The cause stays unknown.

### Merge with TASK-101 (tried with 013743b, nothing written)
Conflicts in `.github/workflows/ci.yml`, CHANGELOG, REVIEW, TASKS and TEST_REPORT; no app file. TASK-101 now counts 1243, so the combined count should be 1243 + 46 = 1289 (list it to confirm).
Compute the web and bundle pins again and run both test files on the merged tree.

### Not verified
A real phone and its Back button, a screen reader, real speech, the live account, and the merged tree with TASK-101. The full `npm test`, learning-sync and the wider suite ran for this head only in hosted CI.

**Gate: `approved`, held for the owner** (synced learning data). The owner merges. The confirmation of default 3 is not a merge approval. Nothing was merged or deployed.

## TASK-103 review — APPROVE WITH NITS (2026-12-23, head f14355b)

Independent review by Claude (claude2); the builder was claude1. Base `main` 1f325a1. Own worktree, own runs, own rendered checks.
Evidence: `D:/ChronaSenseQualificationEvidence/20261223-review-103/` (probe results in `probe-notes.txt`, my probe specs in `probe-specs/`, screenshots). **No must-fix.**

### Runs
- `npm test`: 3003 pass, 0 fail, 1 skipped. Web, bundle and rules pins recomputed and equal; 891 mandatory cases listed; root and `www/` index.html identical.
- New spec: 58 of 58 here; on 1f325a1 55 fail and 3 pass (239 min, 240 min and the ordinary recovery prompt, which must not change).
- `accounting-stale-command` 151 of 151; T3 and "mixed builds and rollback" 8 more times each, 16 of 16. `accounting-partial-log-anchor` 37, `accounting-undo-cut-log-past` 25, the changed learning case 1: all pass.
- Hosted CI 51458436403, 16/16 on this head: checked by the orchestrator, not again by me.

### Paths
I listed every `stageAccountingChange`, `stageAccountingObservation` and `captureOrdinaryTimer` call. Every one that logs the running block asks past 4 h. I found no missed path.
Ping, Break end, scheduled log, sleep log and Reset do not log the running block. The PC Time ticker stops at 4 h. At or under 4 h the gate returns null and nothing is awaited.

### My probes (real emulator)
- One entry or none, never two, and the start is kept: double tap; both devices answering at once with different ends; takeover while the prompt is open; account switch; crash with the prompt open, reopened the next day.
- Offline "Save nothing", also for a timer started offline and after a reload: no entry, timer stopped, nothing left in the queue.
- Undo gives the time back to the timer after a quick log or a cut past block. After Stop or Switch it removes the entry, as on `main`.
- A chosen end or "Save nothing" when the log extends an older entry: that entry keeps its own time.
- 12 h of real overnight work: asked twice, then saved whole with one press.
- **Hard Rules 4, 6, 7, 8, 9 hold.** The heartbeat is off after an answer, and the next open shows no recovery prompt. The crash-detection block, `doPing` guard and restore order are unchanged.

### "Save nothing" from another device, read by an older build (tested, not only read)
Queued offline on this build, then loaded in 1f325a1: held as `remote-stop-unreadable`. The timer kept running, nothing was logged, nothing was lost. See nit 4.
A chosen end queued the same way is sent correctly by 1f325a1, as one entry [0, 180 min].

### The single T3 failure
Not reproduced. Under 4 h the change builds the same command: no wait, no `entryId`, `v: 1`, and `prepareRemoteStop` returns the same input. The diff adds no capture, refresh or reload.
I see no way for it to leave a queued item. The builder's explanation (the app's own refresh still queued when the test looks) fits, but is not proven. Same for "mixed builds": it failed before any changed code ran.

### Tests
accounting-wall-observation.test.js changed only its harness: it extracts the real gate and throws if it asks under the limit. No assertion was weakened. learning-my-day-focus.spec.js differs only by 415775e.

### Rendered UI (ui-design, tier 2)
1366x900, 360x740 and 360x560, 100% and 200% text, long task name: no sideways scroll, all targets at least 44 px, focus visible, keyboard order logical, dialog scrolls. The wording is
clear, says what will be saved before it is saved, and pushes nobody towards the long block.

### Nits (none can save, lose or double time without a press)
1. **Offline with a ping waiting, an answer is refused and the check-in returns** (index.html:6972). Repro: go offline, let one ping fall due, pass 4 h, answer "No, it ended earlier" and save.
   After about 5 s: "Changing time waits for your retained accounting operation", then the check-in opens again. The refusal is the same on `main`; the repeated question is new. "Ask me later"
   gets out of it, and it works after reconnecting. DESIGN.md's "captured like any offline Stop" is too broad. Fix this one first: do not open the check-in while a Stop would be refused.
2. **A future logging command that is not in `LONG_TIMER_CHANGES` saves past 4 h unasked, and no test catches it** (index.html:6847). Shown with a made-up command: 10 h saved, no prompt.
   Every command shipped today is covered. Better: check every name and list the exceptions, or add a test that fails on an unlisted name.
3. **The check-in can open over a prompt that is already open** (index.html:6952). `recovery-overlay`, `sleep-reminder-overlay` and `sleep-setup-overlay` are shown by `style.display`, so the
   `.open` test misses them. Shown for the first two. Only one is visible, and every answer also closes the recovery prompt correctly.
4. After a rollback, a held "Save nothing" can offer "Log this time" for time the person chose not to save, once the timer has stopped. It is never logged by itself. It stays after going back to this build.
5. When clocks go back, "Use 1:30 AM" for the second 1:30 saves the first one, 60 min early (index.html:7098, 7120). The button should pass its exact time. When clocks go forward, 3:30 AM reads as
   4:30 AM; the preview shows it. Zones without clock changes are not affected.
6. PC Time: after 4 h is saved, "No, it ended earlier" accepts only times after that point. Say that the saved part can be corrected by editing the entry.
7. "Save nothing" sent late from another device also drops time worked after the press, with no notice on the owning device. `main` drops the same later time with a normal remote Stop.

### Default choices
I found no numbered list of five, so these are the choices in DESIGN.md and DECISIONS #72.
- Saving asks again after "Yes": **keep.** "Yes" does not confirm a length.
- "Ask me later" is 30 min, and a reload asks again: **keep.** Owner may change the number.
- Only the owning device checks in, and "Yes" stays on it: **keep.** Sharing it needs a schema change.
- PC Time stops growing at 4 h until answered: **owner should know**, because unattended PC Time past 4 h is no longer logged by itself. It fits the rule, so I would keep it.
- From another device an end that overlaps logged time is refused: **keep.** The prompt says what to do.
- The main timer total after a quick log, a past block or a mid-block switch with an earlier end still shows the whole span ("10h"): **should be changed, not blocking.** Display only: the next save starts
  at the right time (checked). Break already restarts its total, so the two differ.

### Not tested
A real phone, the Android app, a real PC sleep, a screen reader, production data. I did not rerun the wider suite locally; hosted CI did.

**Gate: `approved`, held for the owner's merge.** It changes timer state, the remote Stop command and what is written to logged time (Hard Rule 9), which cannot be reconstructed if wrong.
Nothing was merged or deployed.

## TASK-104 review — APPROVED WITH NITS (2026-12-23, head f1147c1, code 1f14bdd)

Reviewer: independent Claude session (claude2; built by claude1). Base main 1f325a1. Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-104/.
**No must-fix.** Emulators and fake accounts only.

### Runs (Windows, f1147c1)
- `npm test`: 3,028 tests, 3,027 passed, 1 skipped, 0 failed. Lint 0 errors. www/ parity, rules builder and functions/shared match.
- Pins recomputed: web 24da6b1f, bundle 92d19503, rules 14031b8f, equal to ci.yml. Hosted run 51484505902: 16/16, attempt 1, on this head.
- New browser spec: 12/12 here, 0/12 with 1f325a1's two product files. Model tests on the old model: 16 new cases and the 4 changed ones fail.
- household-my-day with the Meal Prep emulators 21/21; learning-my-day-focus 46/46; partner-view, its phone spec and wife-shared 25/25; plan-update emulator 10/10.
- Six deliberate faults in the model (noon, day before, sharing check, newest wins, timezone, `ready` for `previous`): the new tests catch each one.

### Checked against behaviour
- **Both sources, newest wins:** 60,000 random cases in 11 timezones over three years, against rules I wrote from the task text: 0 differences.
- **Bad data:** missing, empty or invalid timezone, impossible or junk dates, future stamps and two-day-old plans never show an old plan as current or show a partial list.
- **Privacy on an open page:** sign-out, direct account switch, viewer or partner relinked to someone else, unlinked, priorities only, node deleted: no task text in
  the document (attributes included) or in browser storage. One exception, on main too, is nit 1.
- **Clock:** midnight and noon on an untouched page. A tab asleep since 23:50 that wakes at 03:00 shows the labelled plan; at 12:30, or two days later, "no update".
- **Nobody else reads it:** `HouseholdMyDayModel.partner` has one caller, the partner card. Nothing in publishing, storage, rules, Functions or the Worker changed.
- **Rendered:** PC, 360 and 320 px, 360x480, 640x360, 200% text, a 69-character name, 40 rows, unbroken words, all done, empty: nothing cut off, no sideways scroll,
  contrast at least 7:1. The one control is reached by Tab with a visible outline and stays open across refreshes. The app has one theme. It never reads as today's plan.
- **The four changed assertions** follow the new requirement. Each still requires "not ready", and three also gained the later "stale" case or a check that no task leaks.

### The builder's points
- a. Agreed: a separate state is the safe choice. b. Agreed: both dates come from the same instant and timezone, so only the day question is removed; binding and stamp checks still run.
- c. Agreed: it fails closed, and needs two devices that disagree about sharing. d. Agreed. e. Confirmed out of scope.

### Known limit: confirmed, and likely in normal use
`publishSharedAccountability()` replaces the whole `/shared` node (storage.js:1945). Tested from the partner's own app after her midnight, with nothing planned for the new day:

| Her app | Kept plan |
|---|---|
| Left open and untouched, hidden then shown while still connected, Plan Tomorrow opened, Quick capture used | stays |
| Opened or reloaded; connection drops and returns, as when a phone resumes; logged time changes; a plan item is added | replaced at once |

There is no timer trigger. For logged time I called the publish that a changed entry list triggers (index.html:2671), not a full Stop.
**Also by AI:** any plan command after midnight, even ticking off yesterday's task, writes an empty plan for the new day, which replaces the kept one
(functions/src/partner-plan-update.js; shown with the real function over in-memory data).
So the plan survives the night only if she does not open ChronaSense or change a plan by AI before planning. If both use the app at night, the card will often still
read "Nothing planned for their current day." Keeping it through that needs a change to what is published: a new task and an owner decision.

### Nits (optional, not blocking)
1. household-my-day.js, `refresh()`: while the viewer has a past day open, the card is hidden and not updated. After sign-out or withdrawn sharing its task text stays in
   the hidden page until they return to today or reload; it is never visible. Same on main. Worth a small follow-up: empty the partner card when the dashboard is hidden.
2. DECISIONS #72, known limit 1, should name the AI case above.
3. "This is not today’s plan" uses the partner's day. A viewer far to the west, for whom it is still Wednesday, may find it odd. "Not Thursday’s plan" would be exact.
4. A plan update with a future or impossible date hides a valid plan from yesterday (shows "no update"). Our Function cannot write an impossible date. It fails closed.

### Not verified
Real phones, real accounts, production data, Safari, Firefox, a screen reader. The other wider and accounting specs ran only in hosted CI.

**Gate: `approved`, held for the owner** (partner-shared data, and the task asks for it). The owner should read the known limit first. Nothing was merged or deployed.

## TASK-101 review — CHANGES REQUIRED (2026-12-23, head 2007852)

Independent review by claude2 (builder: claude1). Base main 1f325a1. Own worktree, own runs and renders; local, synthetic data only.
Most of the change is sound and the approach is right. Two acceptance criteria fail in ordinary use, and in both cases part of it is worse than on `main`.

### Must fix
**1. On short screens the notice covers Hide and Exit, for the whole Break and not only for a moment.** `index.html:1577-1578`.
Criterion 1 says "fully visible" at 360 px, work and break. Pixels covered on arrival (not scrolled), with the app's own notices and no test line; Hide and Exit are 34 px high:

| Screen | State | main: Hide and Exit / Skip break | branch: Hide and Exit / Skip break |
|---|---|---|---|
| 360x560 (a 360x640 phone with the browser's bars) | Break, no save running | 0 / 0 | **27** / 6 |
| 360x560 | Break, "Saving…" | 0 / 0 (test line) | **27 / 45 of 45** |
| 360x616 | Break, no save running | 0 / 22 | **6** / 0 |
| 360x640 | Break, "Saving…" (test line) | 0 / 34 | **29** / 0 |
| 360x640 | save not confirmed ("Accounting is unconfirmed…"), stays | 8 / - | **22** / - |
| 1280x600 (small laptop) | Break, no save running | 0 / 14 | **6** / 0 |
| 640x450 (1280x900 at 200% browser zoom) | Break, no save running | 0 / 0 | **26** / 0 |

- At 27 px, and in the unconfirmed case, no part of the two labels can be seen, and nothing suggests scrolling (`shots/real-branch-360x560-steady.png`,
  `shots/unconfirmed-branch-360x640-held.png`; main: `shots/real-main-360x560-steady.png`). The unconfirmed case is when the app itself tells people to use Hide.
- The disclosed limit ("a Saving… line, briefly, below about 690 px") therefore **does not meet the criterion**, and is wider than disclosed: it needs no "Saving…" at 616 px and below.
- Reproduce: 360x560, start Focus on a task, let the work part end. Hide and Exit are not on the screen for the whole Break.
- Scrolled to the end, or reached with Tab, they are clear. The fixed 1280x900 and 360x740 cases are clear in every state measured, so the approach works where the content fits.
- Suggested, not tested: keep the Hide/Exit row in view the way a learning run does (`learning-ui.css:46`, sticky), above the notice; or make the content smaller on short screens.
- Tests: the first group of the new spec runs only at 1280x900 and 360x740. Add 360x640 and 360x560 (work, Break, one line more, unconfirmed) and one short PC height.

**2. After Focus closes, the keyboard can stay inside the closed, invisible Focus screen.** `focus-mode.js:1430` (`usable`) and `1439-1449` (`leave`).
Criterion 3 says Hide or Exit returns focus to a sensible visible control.
- Cause: a control inside a closed `<details>` still has client rects and computed `visible`, so `usable()` accepts it (`checkVisibility()` is `false`). `focus()` on it does nothing, and
  `leave()` stops there and never tries the next candidate. The agenda on My Day is closed by default.
- Reproduce (a): start a planned task, reload the page, Exit. Same without a reload if the agenda is closed again. 4 of 4, keyboard and mouse. The keyboard stays on the invisible
  Exit button: **Enter asks "Are you sure you want to be distracted?" with no Focus screen open.**
- Reproduce (b): reload during a run, and the run ends without a press on Exit. The keyboard is on the closed `#focus-overlay`; Tab goes through the invisible Shuffle, Off, volume, Hide
  and Exit. **On main the keyboard is on the page and Tab reaches My Day.**
- Reproduce (c): open Plan tomorrow or a dialog over Focus, let the run end, then close it. It hands the keyboard back to the closed Focus screen, after the last `leave()` at 1 s.
- Suggested, not tested: accept a candidate only if it is really shown (`checkVisibility()`, or check that it took the focus and go on to the next), and make the closed Focus screen
  unreachable (`visibility: hidden` without `open`), which also covers (c) and removes its Tab stops behind My Day.
- Tests: Exit after a reload with the agenda closed; the end of a run after a reload; a dialog closed after the run ended.

### Acceptance
| Criterion | Result |
|---|---|
| Hide, Exit, Skip break fully visible | **Fail** on short screens (must-fix 1). Pass at 360x690, 360x740, 412x915, 1280x900 |
| My Day: Tab clear of the notice; tap, click, save never move the page | Pass |
| Focus takes and holds the keyboard; My Day out of reach; focus returns; dialogs work | Holding, hiding and dialogs pass. **Return fails** (must-fix 2) |
| Notice readable, its buttons usable, nothing removed or delayed | Pass |
| No timer, accounting, heartbeat, doPing, restore, schema, sync or rules change | Pass |
| Tests, screenshots, npm test, pins, CI | Pass, with the two gaps above |

### Checked, no defect found
- **My Day always comes back.** The hiding is CSS on the `open` class; nothing is stored, no `inert`. Hide, Exit no and yes, Escape, idle Exit, Hide and Exit in the Break, reload, a run started
  and ended on another device, sign-out and sign-in again, and Plan tomorrow / log past / dialog / partner view open while the run ends: no hidden or inert part left, the navigation takes the click.
  The hidden `.review-overlay` group is drawn below Focus (z-index 110 against 200), so hiding it loses nothing. Plan tomorrow is the exception and is given back.
- **No stolen focus, no moved page.** Typing in Capture right after Exit and in a hidden run through the start of its Break; typing in a field above Focus while saves arrive and the Start button
  changes; Hide and Exit by tap and by mouse, then reading further down through the redraws (0 px).
- **Hard rules.** The served diff has no line that touches the heartbeat, `doPing`, `_todayRenderKey`, storage, entries or sync. `learning-my-day-focus.spec.js` 46/46, with its logged-time case.
- **Tests.** New spec: 34/34 on the branch; with main's `index.html` and `focus-mode.js`, 16 fail and 18 pass, as claimed. The 1 px tolerance is justified (a fraction of a pixel from rounding, and the
  notice check uses the same). No test weakened, known-failure list unchanged. The midnight fix fe87d5a is identical to 415775e and correct: noon plus about 3 hours stays in one UTC day.
- `npm test` in four parallel parts: 3,004 tests, 3,003 passed, 1 skipped, 0 failed. Lint 0 errors. `www/` parity OK. `integration-clean.json` absent. CODEMAP updated.
  Nine neighbouring specs, 245 cases: 162 passed, 83 failed, all in `scripts/ci-known-failures.json` (unchanged). Hosted CI 51449834997: 16/16, checked by the orchestrator, not by me.

### Nits (optional)
1. The cut "Open focus" ring (disclosed limit 2) **meets the criterion**: the button is whole (top at 0.1 px) and three sides of the ring show. `scroll-margin` on the target would show the fourth.
2. The 200% text cases change only `html{font-size}`. A regular Focus screen is sized in px, so they measure the same layout as 100%. A 640x450 window is the real 200% case on a PC.
3. TEST_REPORT.md and the evidence file understate the short-screen limit; correct them with the fix.

UI verification: Focus and My Day @ 2007852. Tool: Playwright, headless Chromium. Viewports 360x560/616/640/690/740, 412x915, 640x450, 1280x600, 1280x900, 1366x641; the app has only a dark theme.
Not verified: Safari, Firefox, real phones and on-screen keyboards, screen readers, Android text scaling, contrast (colours unchanged), production, a real account.
Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-101/ (geo-table.txt, real-*.txt, unconfirmed-*.txt, exit-*.txt, behaviour.txt, shots/, probes/).

**Gate: status `codex`.** After the fix the gate stays `approved`, held for the owner: `focus-mode.js` and the Focus screen are red zone and `main` is production. Nothing was merged or deployed.

## TASK-101 recheck (round 2) — APPROVED WITH NITS (2026-12-23, head cf12deb)

Reviewer claude2, builder claude1. Scope: the diff a6fce01..cf12deb and what it can affect. Own runs and renders, local synthetic data only.
**Both must-fixes are fixed. No must-fix is open.**

### Must-fix 1, notice over Hide and Exit: fixed
Measured again on this head and on main 1f325a1, as the screen opens and not scrolled, as the part of each control that can be seen and tapped.
- Hide, Exit and Skip break are clear of the notice everywhere: 360x560, 360x616, 360x640, 1280x600, 640x450, 568x320, 320x480, 320x568; plain and learning runs; work, Break, with a
  "Saving…" line, and with a save that is not confirmed. With really doubled text also, except the 320 px case below. Main covers at least one of the three in many of these states.
- Nothing became unreachable. The rest scrolls, and with Tab every field and button of the idle screen at 360x560 came clear. With 300 px left above an on-screen keyboard, the task field stays in view.

| Admitted case | Judgement |
|---|---|
| 568x320, Break clock behind Skip break | Accepted, but it is **wholly** hidden (clock 92-150, button 93-138), not "partly", and nothing suggests scrolling. The same at 740x300; at 740x360 its lower half is hidden; at 844x390 it is clear. Main shows the clock but none of the three controls at 568x320. The criterion is about the controls, a short scroll shows the clock, and the installed app is portrait only. Nit 1 |
| 320 px, doubled text, Hide/Exit row 10 px under Skip break | Accepted. The top strip of Hide (9 of 100 points) and Exit (6) presses Skip break, but that strip shows Skip break, so a tap does what is seen there. The labels are clear. On main all three are covered here |

### Must-fix 2, keyboard left in the closed Focus screen: fixed
- My round 1 probes, 24 of 24. Exit after a reload, Exit with the agenda closed, and a run that ends after a reload land on the My Day tab; before, on the invisible Exit. Also right: Hide, Escape, idle Exit,
  Hide and Exit in the Break, a run ended on another device, sign-out and in, and Plan tomorrow, a dialog, log past and the partner view closed after the run ended. Crash recovery: the new spec.
- **A repeated Enter, Enter, Space does nothing harmful.** Started from the agenda (one or two tasks, learning), the My Day card (learning), the Focus mode button and Learning plans, then Exit or Hide: no run started, stopped or
  logged, no question asked. After Hide, Enter opens Focus again and the next presses do nothing. A run of another device is not taken over.
- **No stolen focus, no endless retry.** Typing in log past while the run ended and the page changed every 40 ms: no `focus()` call; one after it closed, none in the next 3 s. Typing in Capture is left alone, and the page does not move.

### Closed Focus hidden at once: no defect
The rule depends only on the `open` class, which every open screen has. Hiding and reopening 20 times at 0 to 400 ms: controls visible and tappable, My Day hidden, keyboard inside, every time.
After Hide, "Open focus" is there each time, also after a reload.

### Hard Rules 4 to 9
`focus-mode.js` changed only inside the KEYBOARD POSITION block: `shown`, `above`, `adrift`, `leave`, `closing`, `follow`. **Nothing in it goes beyond display and keyboard focus.** `index.html` changed only in the TASK-101
style block. Heartbeat, `doPing`, restore order, `_todayRenderKey`, entries, storage and sync are untouched. No heartbeat was left after any exit tried.

### Tests
- New spec: 76 of 76. With round 1's `index.html` and `focus-mode.js`: 41 fail, 35 pass, inside the claimed 40 to 42. Reasons are right: controls under the notice, closed Focus controls that take the keyboard, the wrong landing, the cut ring.
- The relabelled cases run the same steps and checks; only the title changed. No check was loosened. `holdEvaluates` is an existing helper and does not repeat an action. `expectControls` looks twice, two frames apart: acceptable,
  because a control that stays covered still fails.
- `npm test` in three parallel parts: 3,004 tests, 3,003 passed, 1 skipped, 0 failed. Lint 0 errors. `www/` parity OK. Web, bundle and rules pins recomputed: all match. Wider count 1167 + 76 = 1243.
- `learning-my-day-focus.spec.js` 46 of 46, with its logged-time case. Eleven other neighbouring specs, 332 cases: 217 passed, 115 failed, all in `scripts/ci-known-failures.json` (list unchanged).
- Hosted CI 51497823754 on this head: success (read by me).

### "Accounting retained" over the notice's buttons
**New here:** 23 of 34 px at 360x640 and 32 of 34 at 1280x900 for 2.2 s; on main 0, because the notice sits higher there. **It does not matter for approval:** taps go through the message to the buttons (checked), and it goes away by itself. Nit 2.

### Nits (optional, not blocking)
1. Below about 380 px high, keep the Break clock visible: at 568x320 about 80 px between Hide and the notice stay empty while the clock is hidden. Correct "partly" in TEST_REPORT.md.
   With doubled text at 360 px wide the Break clock is also partly behind Skip break until scrolled; main shows more of it, but there Hide and Exit cannot be reached.
2. Show the short message above the notice while a regular Focus run is open.
3. At 360x560 and 1280x600 the music row in the Break is behind Skip break until scrolled; on main it is visible without a "Saving…" line. Secondary controls, and reachable.
4. At 320 px wide the screen can scroll 2 px sideways.

Not verified: Safari, Firefox, real phones and their keyboards, Android's own text size, screen readers, contrast (colours unchanged), production, a real account.
Evidence: D:/ChronaSenseQualificationEvidence/20261223-review-101/round2/ (geo2-*.txt, enter-*.txt, sideways.txt, misc.txt, exit-branch.txt, round1-probes.txt, shots/, probes/).

**Gate: `approved`, held for the owner.** `focus-mode.js` and the Focus screen are red zone and `main` is production. This covers the merge only. Nothing was merged or deployed.

## TASK-100 review — CHANGES REQUIRED (2026-12-23, head d875b3a, code 667c106)
Independent review by claude2; claude1 built it. My own rig in real Chromium with the unpacked extension, plus the builder's tests. Evidence:
`D:/ChronaSenseQualificationEvidence/20261223-review-100/` (`tools/`, `logs/`). "Minimal fix" below means main with only line 417 corrected.

**The reported bug is fixed.** Tab changes no longer pause tracking, and a short storage failure at startup recovers. One area blocks approval: time while the user
is away is logged as use.

### Must fix
1. **`browser-extension/background.js:458` (`switchTab`), called from `onTabUpdated` (:442): a page that loads by itself starts or extends a stay while the user is idle.**
   The idle event closes the stay once. The next page load then opens a new one and renews the heartbeat, without asking whether the user is active. An advert
   iframe that refreshes is enough: Chrome reports it as `status: complete`.
   Reproduction: `node acct.mjs head idleIframeHour`. Open github.com, go idle for 60 minutes, let only an iframe reload every 45 s.

   | Self-reload while idle for about 60 min | Minimal fix | This branch |
   |---|---|---|
   | iframe every 45 s | 0 min logged | **48 min, 15 entries** |
   | whole page every 45 s | 0 min | **49 min** |
   | whole page every 90 s | 58 min | 37 min |

   Under a minute this is new here: each load used to be dropped as too short, and now they are one stay. From a minute up, the design on main had it already. It fails
   the acceptance criterion "also across idle", and the case is common on sites with adverts. Expected: nothing starts, continues or renews the heartbeat unless
   `chrome.idle.queryState` says `active`; the `active` event then starts the new stay.
2. **`browser-extension/background.js:268-270` (`active` handler): it renews the heartbeat before the 5-minute gap rule is applied.** With a stay still open, the whole gap is
   then counted. Reproduction: `node acct.mjs head idleReloadSleep`. Idle, one page reload, 8 h of sleep, Chrome reports `idle` to `active`: **one GitHub entry of 8 h**. The
   minimal fix does the same, so this is not new, but the task claims this rule for a running worker. Expected: `closeIfUnobserved(Date.now())` before `markHeartbeat()`.
3. **A test for each**, in real Chromium for item 1, failing on d875b3a. The present idle and sleep cases pass only because no page loads while the user is away.

Both fixes are small. With one guard line in each place (rig only, variant `guard`), item 1 logs 0 minutes, item 2 logs only the time after waking, and the ordinary
idle and tab-change cases stay right.

### Nits (not blocking)
1. A return to the same site within 10 minutes still joins the stays over time in another program, on an unlogged site or signed out: 5 minutes away were counted each
   time. Main does the same (`MERGE_WINDOW_MS`). But the spec case "leaving the browser ends the site, and nothing is recorded until..." holds only because it also sends an idle
   event. Say this in CHANGELOG, with the other known over- and undercounts, which are not in the repository now.
2. The alarm case of the new spec failed once in my first run, on a PC at 97% CPU: the alarm came 12.6 s late, more than the one minute (10 s at that speed) it has.
   It passed alone and 6 of 6 times later. The extension did what its rule says. A slower scale would give more room.
3. SETUP.md:45 says usage "logs to their own Chronasense account automatically". It does not while sending is off.
4. Storage figures: I measured 782 bytes per update and room for 13,408, not about 813 and 12,900.

### Checked and accepted
- **Comparison:** 29 cases on the real line. Only key order, and a field that is `undefined` and so not stored, pass. Missing, stale, extra, null, NaN and wrong-type values pause. Nested
  objects and arrays would pause even when equal; no field is one. Titles with half an emoji, NUL or 200,000 characters do not pause.
- **Second race:** 12 forced worker stops, each with navigation and a tab change at once: no pause. The unit test fails on main.
- **Startup retry:** reads failing for 4 s and 12 s with two tab changes meanwhile: three stays, back to back, none lost or doubled. A lasting failure pauses and shows the reason.
  Main pauses at once.
- **Scope:** the 4-minute alarm is needed; at 5 minutes it meets the 5-minute gap rule and a long stay is lost. It costs up to 25% more updates. Not joining across idle
  or another logged site is needed too: the minimal fix gave GitHub and YouTube 5.7 minutes of overlap in one tab-change run, this branch none. The other fixes serve the same criteria.
- **Time:** tab changes, same-site pages, title changes, lock, sleep with a running worker, worker restart, midnight (one entry, dated by its start, as on main), clock set
  back, sign-out and account switch: no overlap.
- **Update 1.1 to 1.2 in place**, from the paused state with an active session: same ID and device, waiting entry kept, nothing invented. The pause is only in memory, so
  1.1 leaves no stored `trackingFault`. The time of the stay open during the pause cannot be proved and is not logged. SETUP.md's steps are safe.
  I replaced the files and restarted the browser; the refresh icon itself I did not see working in my rig, so for that I rely on the builder's log.
- **Tests:** unit 18/18, and 7 of the 8 new ones fail on main. New spec 60/60 (6 times, 4 workers, no retries); on main's extension 9 fail, 1 passes. Idle and locked cases another
  20/20: I could not reproduce the builder's unexplained failure. `npm test`: 114 commands, 3,011 passed, 1 skipped, 0 failed. The mock change only answers `alarms.get`. The count
  1177 is right (+10). CI 51453309487: 16/16, attempt 1.
- **`learning-my-day-focus.spec.js`** differs only by 415775e (same patch id). At 23:30 UTC main's version fails. The branch's version failed once in 13 for another reason ("Execution
  context was destroyed" at :499), cause unknown. This branch changes no app file.

### The extension sends nothing (owner decision, not part of this task)
Confirmed, with two additions.
- **Nothing is sent.** `pending-writes.js:148` stops each entry as `physical-fence-unproven`, because the shipped code never sets the capability. Test: 13 waiting, 0 writes.
- **Waiting entries are never removed**, and storage fills at 13,408 updates of this size. After that every stay is refused and tracking pauses, also after a restart. The
  waiting entries stay intact.
- **Addition 1: sending does not free space.** `accept()` moves an entry to `history`, which is never trimmed, and a sent entry takes about 2,220 bytes, nearly three times as much. By
  calculation, storage then fills after about 4,700 sent updates, so a longer waiting list could not be sent completely.
- **Addition 2: switching sending on later sends everything that is waiting**, with the original times. Tested: each account's entries went only to that account, when it was signed in,
  with one entry per stay. Time the user has also logged by hand is not recognised, so it is there twice. From the code: one entry that cannot be confirmed blocks all
  entries behind it, and each update first downloads all entries of the account.

### Not tested
Desktop Chrome or Edge, the installed extension, macOS, a real sign-in, real idle, lock or sleep (simulated signals), and whether Windows reports a browser window as focused while locked.

**Gate: `codex` (rework).** After the fix, `approved` with an owner merge, not `done`: this is logged time. Nothing was merged, deployed or changed in the code.

## TASK-100 recheck (round 2) — APPROVED WITH NITS (2026-12-23, head 732c0d5)
Independent recheck by claude2; claude1 built it. Scope: the diff 6e5b694..732c0d5 and what it can affect. Evidence:
`D:/ChronaSenseQualificationEvidence/20261223-review-100/round2/`. **No must-fix is open.**

### Must-fix items: closed, on my own rig in real Chromium
| Case | d875b3a | 732c0d5 |
|---|---|---|
| idle 60 min, advert iframe every 45 s | 48 min logged | **0** |
| idle 60 min, whole page every 45 s / every 90 s | 49 / 37 min (round 1) | **0 / 0** |
| idle, one reload, 8 h of sleep, only `active` | 481 min | **1.2 min, all after waking** |

Item 3: all 8 new unit tests and all 3 new browser cases fail on d875b3a, because a stay starts or goes on without the user; everything older passes there.

### The `queryState` question inside the event queue
- **An answer that never comes does stop tracking, without a notice, until the worker restarts. Not a must-fix.** Real clock, no debugger: the queue hung, Chrome stopped the worker
  in the next quiet period, and the next tab change was tracked. While tab changes came every 12 s nothing was tracked; it recovered at the first change after a pause, 125 s after the hang. That time went to the site that was
  open before; the 5-minute gap rule limits this. It is not blocking because Chrome computes this answer at once in the browser process (`IdleQueryStateFunction::Run` ends in
  `RespondNow`). 400 real calls on a busy PC: median 0.2 ms, longest 22 ms. Main already awaited the same call in the same queue, in the alarm. See nit 1.
- **Late answers:** 3 and 7 minutes late, with tab changes behind them: every start and end was right. Random delays up to 1.5 s over 40 fast tab changes, and 12 forced worker stops with
  delayed answers: order kept, no overlap, no pause.
- **No under-counting for an active user:** 20 tab changes, twice: 43.30 of 43.30 minutes logged and 44.65 of 44.64. Twelve minutes in another program and back: the two stays
  are right. If one answer says "idle" just before Chrome reports it, the alarm restarts the stay, at most 4 minutes later. CHANGELOG says so.

### The alarm with no stay open
Nothing started in two alarm periods each: window minimised, window reported as not focused, another window in front, signed out. The extension cannot see a private window
(`isAllowedIncognitoAccess` is false; it got neither the window nor its tab). A normal window behind it is excluded by `focused`, which is `IsActive()` in Chrome's source; headless
Chromium reports every window as focused, so I could not show that part live.

### The reading that ended 3.3 minutes early
Very likely the rig read too early; no time was lost. In 10 runs of that case, a read right after the last change showed an old end 7 times, and 0.7 s and 4.7 s later all 10 were right, within
0.02 min. With the last answer delayed by 2.5 s, a read 1 s later still showed the old end, and the right one followed. I did not reproduce the 3.3 minutes themselves.

### Tests and records
- Unit 26/26. Browser spec 39/39 (3 times, 3 workers, no retries). The other test files that use the extension pass. CI 51499597396: 16/16, attempt 1.
- **The slower alarm case is not weaker.** Its checks are unchanged, and it still fails when a worker start restarts the alarm and when the gap rule drops the stay.
- Ordinary cases again right: tab changes, midnight, sleep, restart, clock set back, odd titles, sign-out, startup reads failing for 4 s and for good.
- Count 1180 is right (+3). Leaving the pins alone is right: no packaged file changed, and the `www/` parity check passes.
- `pending-writes.js` is untouched and nothing outside tests sets the sending switch. CHANGELOG's limits, SETUP.md and the storage figures match what I measured.
- **The local `npm test` failure** is "Finding 3" in `scripts/life-ledger-sync-worker.test.js`. This branch changes nothing in `scripts/`. Here it passed 25 of 25 alone, and the whole file 3 of 3. I did
  not see the race myself.

### Nits (optional, not blocking)
1. Give the `queryState` answer a time limit, for example 5 s, and treat no answer as "not there", as the comment in `userIsActive` already promises for a failed one.
2. `scripts/life-ledger-sync-worker.test.js` fails 9 of 24 when TEMP is a short `DEVLAB~1` path. Not from this branch; worth its own small task.

### Not tested
Desktop Chrome or Edge, the installed extension, macOS, real idle, lock, sleep and sign-in, a private window in front on a real desktop. I did not repeat the full `npm test`; CI ran it.

**Gate: `approved`, held for the owner.** Logged time is red zone. After the merge the installed extension must be updated as SETUP.md describes. Sending stays off; what to do about
waiting entries is still an owner decision (round 1). Nothing was merged or deployed.

## TASK-105 review — APPROVED WITH NITS (2026-12-23, head c719fae, code 2d59e5a)

Reviewer: independent Claude session (claude2; built by claude1). Base main 3f0160b. Evidence: D:/ChronaSenseQualificationEvidence/20261224-review-105/.
**No must-fix.** Emulators and fake accounts only.

### What works when
- **After the web release alone:** last night's plan stays on the card when she opens, reloads or reconnects her app or logs time after midnight with nothing planned. Her first task
  replaces it, an emptied day brings it back until noon. Her app must have loaded the new version for it to send the list, and the viewer's app must have it to show the list.
- **Only after a separately approved Function deploy:** the same protection when AI changes a plan while her app is closed. Production has no such Function today, so there AI commands do not touch the
  shared data: they neither erase the kept plan nor show a plan made by AI until her app publishes.
- **Not at all, also after that deploy:** ticking off yesterday's task by AI. See nit 1.

### Runs (Windows, c719fae)
- `npm test` commands: 3,110 tests, 3,109 passed, 1 skipped, 0 failed. Lint 0 errors. www/, functions/shared and rules checks match. Pins recomputed: all three equal ci.yml. Hosted CI 51522064465 is 16/16 (orchestrator).
- New browser spec 11/11 here, 0/11 with the product files of 3f0160b. Unit files on the old code: 2 fail, one file does not load (missing export), 5 of the 7 Function cases fail.
- Neighbours: after-midnight and wife-shared 18/18; partner-view, its phone spec and pair-accountability 23/23; household-my-day with the Meal Prep emulators 21/21; plan-update, nudge and rules emulator tests 111/111.
- No old assertion changed: the only removed test line is an import. 13 deliberate faults: 11 caught; the other two do not change what the code does in any state it can reach.

### Checked against behaviour
- **Whole night, two accounts, real Action API with signed commands:** evening plan with a moved, a deleted, a finished and an AI-made (fenced) task; midnight; logged time; AI edit with her app open and closed; first
  task by AI, then deleted; app reopened. At each step the card equalled what her own app holds for Wednesday. The Function agreed with her app and wrote nothing.
- **Every version mix:** about 90,000 random cases (old and new app, viewer and Function, no Function, 11 timezones, three years) against rules I wrote from the task: 0 differences. Real old and new pages
  side by side: no page error, and the old viewer still says "Nothing planned for their current day". The old Function beside the new app writes nothing.
- **Privacy:** sharing off, she relinks to someone else, viewer unlinks, relinks, signs out or switches account, node deleted; each with the viewer on today and on a past day: no task text in the document (attributes included),
  localStorage, sessionStorage or IndexedDB. Wrong dates, wrong types, HTML in a title, extra fields and 400 rows: refused, shown as text, dropped, and cut to 100.
- **Publishing:** 8 rounds of forced renders and Function refreshes: no write. Function: still 9 reads and one conditional write; about 1 ms more with two years of plans.
- **Days:** `dayAtNoon()` equals the app's rule in 6,000 random cases (boundaries 03:00 to 22:00, changed boundaries, calendar cut-over, 7 timezones). Editing plan-read.js outside the file list is justified:
  `dayTarget()` returns nothing for a boundary after noon. New York's 23-hour day with the viewer in Manila, a tab asleep over midnight, noon on an open page, and the days after: right.
- **Nobody else reads it:** one reader, the partner card. The other surfaces do not change.
- **Rendered:** PC, 360x740, 360x480, 640x360, each at 100% and 200% text: nothing cut off, no sideways scroll. The one control works by keyboard with a visible outline and is 44 px high.
- **Script order:** right. A page that can build the partner view already has the plan-update model.

### The builder's points
- Sent only beside an empty day: agreed, it shares less. Yesterday unreadable: agreed, today must not wait for it; it needs a damaged record, and her next app publish repairs the card.
- After unlinking, the old content stays in the shared data and only the rules block it: same as today's list before this task. Accepted here.
- "Hasn't shared a plan for Thursday yet" after a removed first task: acceptable. "Has no plan for Thursday yet" would be exact.

### Nits (optional, not blocking)
1. **AI cannot tick off yesterday's task.** The real Action API refuses it (409 `PAST_TARGET_IMMUTABLE`), as on main; also edit and delete. The spec shows it by writing "done" into the database. The code is right if that record
   changes another way, but that acceptance line does not happen in real use. The TASK-104 review said the opposite, from in-memory data. Correct DECISIONS #74 and the task text.
2. **Turning sharing on in the morning also shares yesterday's list**, written while sharing was off, if today is still empty and it is before noon. A newly linked partner can see it too. The task allows it and the
   setting says "full daily task list", but the owner should know. A sentence in Settings would be enough.
3. DECISIONS #74 says a day with a task never carries the list. When AI adds the first task, the Function writes the app's part back as read, so the earlier list stays in the data, not shown, until her app publishes.

### Not verified
Real phones, real accounts, production data, the deployed Function and its timing, Safari, Firefox, a screen reader. Logged time was a retro entry, not a full Stop. The other wider specs ran only in hosted CI.

**Gate: `approved`, held for the owner** (partner-shared data). The Function deploy needs its own approval. Nothing was merged or deployed.

## TASK-106 review — APPROVED WITH NITS (2026-12-24 UTC, head b620d70)
Independent review by claude1; claude2 built it. Base main 3f0160b. Own worktree, runs, probes and renders; emulators and fake accounts only.
Evidence: `D:/ChronaSenseQualificationEvidence/20261224-review-106/`. **No must-fix.**

### Runs on b620d70
- `npm test`, the whole chain in four parallel parts: 3,086 tests, 3,085 passed, 1 skipped, 0 failed. Lint 0 errors. www/ parity, rules builder and functions/shared match.
- Long timer 72/72; Focus controls and learning-finish 133/133; partial-log-anchor and undo-cut-log-past 62/62. `normal-tracking-hud` fails 14 of 14 here and on 3f0160b (all in the known-failure list),
  so it says nothing about the changed HUD start; I read that value directly instead.
- "offline: the chosen end" and the Esc/Cancel case: 10 times each, 20/20. Counts 905 and 1329 listed; web, bundle and rules pins recomputed and equal. Hosted CI 51521182200: 16/16, attempt 1, on this head.
- On 3f0160b the new cases fail for the right reason: 14 long-timer (one control passes) and 14 Focus and learning (one control passes), plus the Gradle and idle unit tests. The command-list test passes
  there, as it should; it caught all 4 of my mutants. Two idle mutants were caught too. No existing check was weakened.

### Logged time
- **At or under 4 hours nothing changes**: `longTimerGate` returns null, the check-in returns before the new conditions, and a refused Stop at exactly 240 min gives the same message as on main.
- My 15 probes, one entry or none each time and never a wrong start: reconnect with the prompt open and 12 fast presses; time edited during the wait; takeover, other task, other start and other account while
  a choice is kept (prompt closes, nothing saved); reload with a kept choice (nothing saved, start kept, asked again); reopened after a crash with a change still waiting; clock set back; clocks forward and
  back, also after the prompt redraws for a synced entry.
- **The kept end cannot reach another block**: it lives only in the open prompt, which is bound to account, both devices, task, session and start, and is checked again after the wait.
- **Display only**: two readers use the new start, the total with its "Started" line and the Windows HUD. After a shortened log, a ping, a reload and a Stop, the entries were right and the
  server record kept its real start. Save, ping, recovery, Undo and the remote copy still read `trackingStartedAt`.
- **A deferred check-in comes back**: it is looked at every 5 s and nothing is marked as asked. While a change never settles it stays away, but then a Stop is refused too, nothing is saved, and PC Time stays held.

### Other items
- 102-1: keys return to the page after every way of closing; `shown` is cleared before each close of our own. No trapped keyboard and no lost text found.
- 100-1: a late answer changes nothing, and three hung questions cost one wait, not three. After a timeout the stay ends at the last confirmed moment and starts again at the next tab change or alarm (under 5 minutes).
- Rendered at 320x480, 320x568, 360x560, 360x740, 568x320, 740x360, 1280x600 and 1280x900, Break and work: at 100% text the clock is whole, and Hide, Exit and Skip break are clear of each other and of the notice.
- Scope: fixes only. pending-writes.js, rules, Functions and Worker are untouched. CODEMAP is right.

### Nits (optional, none saves, loses or doubles time)
1. **Very low, narrow screen with doubled text: Skip break covers part of Hide** (index.html, the `max-height: 380px` rule). The builder's suspicion is right, and it is new: on main Hide is clear there. Share
   of Hide that presses Skip break: 45% at 480x320, 20% at 540x320, 10% at 568x320 (20% with the app's own fonts); none at 600 px and wider, and about 5% at 480x320 with 150% text. What is covered shows Skip break, so a tap does
   what is seen, but at 480x320 the word "Hide" is gone. Not blocking: such a screen is very rare, and the installed app is portrait. Fix: use the one-row layout only from about 38em, or let Hide give way.
2. **Large text on a phone: the last clock digit can no longer be swiped into view** (`.focus-overlay { overflow-x: hidden; }`). At 360x740 with the app's fonts, 74% of the first and last digit shows at 130% text,
   43% at 150% and none at 200%. That is the same on main at rest, but there a sideways swipe shows the last digits. Fix: a smaller clock where it does not fit, or keep the sideways scroll for a regular run.
3. **After Undo, "It is right as it is" can show too short a total** (`longTimerShowFrom`, index.html:6951). Repro: quick log at 10 h with an earlier end, Undo, quick log again at 10 h 05 with "It is right as it
   is": the total shows 5m, not 10h 5m. The entry is right (0 to 605 min). Fix: clear `shownFrom` when the whole block is saved after an Undo.
4. **During the short wait (up to 5 s) the prompt shows nothing and ignores a second answer** (`answerStop`). Press "Save until this time" and then "It is right as it is": the first one is saved. An edited time or
   "Save nothing" does stop the first one. Say "Saving…" and disable the buttons.

### The builder's points
- Another device still shows the whole span: accept. A shared start needs a schema change.
- Only Stop on the same device keeps the choice: accept. The other actions save nothing when refused, as before.
- The check-in after a cancelled Stop: it came 2.2 s later. Mildly annoying, but it is the same on main, and one "Yes" silences it for 4 hours. A small follow-up: count Cancel as "Ask me later".
- The short message over the task title for about 2 s on very low screens: accept. It covers no control and not the clock.
- Extension version stays 1.2: accept, but then the version does not show whether an installed copy has this fix. Update it as SETUP.md describes.

### Not verified
A real phone, Android's own text size, the Android app, Safari, Firefox, a screen reader, real idle in installed Chrome, a real failed Android build, real accounts. Account and owner changes during a kept choice were made in the page, not
with a second signed-in browser. The other wider specs ran only in hosted CI.

**Gate: `approved`, held for the owner.** Timer state and the Stop path are red zone (Hard Rule 9), and `main` is production. Nothing was merged or deployed.

---

## TASK-109 review — CHANGES REQUIRED (2026-12-24, head 4e3650d, code 799e0df)
Independent review by claude1; claude2 built it. Base main 9b61183. Own worktree, probes and renders; stubbed Firebase and made-up data only.
Evidence and probe scripts: `D:/ChronaSenseQualificationEvidence/20261224-review-109/`.

**Verdict: the look is good and no stored data, save, filter or export changed. Two new displays show a number that disagrees with another number on the same page. Both are small
fixes. They are must-fix because the task promises "same numbers as before".**

### Must-fix
- **109-1. The new totals under the Week chart are too low when a block crosses midnight** (index.html:12795, shown at 12806; new in this task, main has no totals there).
  Repro: one Deep work entry, Tue 22:30 to Wed 01:00. Headline "2.5h Deep work", Time split "Deep work 2.5h", legend "Deep work 1.5h". The legend adds up the day bars. A bar counts only its own day, and the
  part after midnight is in no bar (the bars are the same on main). Seen in the page: `probe/legend.mjs`, `two-deep-totals-390.png`. Without a midnight crossing, and with overlapping entries, the totals agree.
  Fix: take the legend totals from the same week entries as the Time split, or show no totals in the legend. Add a test with a block over midnight.
- **109-2. Trends shows the same time as 1.1h and 1.2h** (index.html:14255 and 14256, through `tabHours`, 12278).
  Repro: 69 minutes of YouTube as waste. The sentence says "1.1h lost to distractions" (insights.js still uses `(m/60).toFixed(1)`); below it, "Lost to waste 1.2h" and "Top activity YouTube 1.2h".
  Main shows 1.1h in all three places. The two ways of rounding differ for 156 of the 2,340 minute values I tried (69, 87, 99, 117, 123...).
  Fix: format these two values as main did. Add a test with 69 minutes.

### Should-fix
- **109-3. The keyboard loses its place after opening or leaving a day** (index.html:12294-12305). Press Enter on a day in the chart (12800) or on "Whole week" (12921): the pressed control is gone after the
  redraw, no match is found, and focus falls to the page body, so the next Tab starts again at the top. "See this day" (12963) and a day in the month use the same code; I did not press those two by keyboard.
  DESIGN.md:68 (rule 5) promises the opposite. Not worse than main, where the bars could not be reached by keyboard at all. Fix: when there is no match, focus the pressed day in the day row, or the page title.

### Nits
1. A day's "Distraction time" now reads 1.9h where main read 115m (12926). It is right but less exact, and CHANGELOG does not list it.
2. A type filter now stays on when you go to another week; main cleared it. The filter shows it, but CHANGELOG does not say so.
3. Words a normal person may not understand: Career "Evidence", "Execution", "Shipping" and "Low confidence"; "Tracked capabilities" in Life (life-character-sheet-ui.js:226) for what Career calls "Skills";
   "Life Ledger evidence links unavailable" (capability-career-ui.js:312).
4. TEST_REPORT.md:6535 says the review dialogs are the same pixel by pixel, but the builder's own before and after pictures `full-review-dialog-390.png` differ. In my run that dialog is identical, so the page is fine.

### Checked, and how
- **Numbers**: main and branch side by side, 3,227 values, nine cases (year change, New York, Auckland, Manila and Kolkata accounts, both clock changes, one entry, empty), eight weeks back, each day, three months,
  every filter, share text, CSV and Trends. The data had sleep, breaks, deleted, missed, overlapping and past-midnight entries. No difference beyond the intended ones and those listed here. 109-1 needed its own probe, because main has no such total.
- **Dates**: right within a month, across months and across years, also in the share text. **Stored data**: the same presses store the same weekly review, plan, learning plans and career profile. Typed text survives as on main.
- **cross-domain-intelligence-model.js**: seven display sentences changed; no value, id or rule. **Month day**: opens the right day for New York, London and Manila (393 days). See old bug 3 for Auckland.
- **Escaping**: hostile text in every saved field, 0 scripts and 0 added nodes in all five tabs. Main ran such scripts in Week, day and Trends, so this branch closes real holes. Edit and Delete find the right entry, also with quotes in the id.
- **Other screens** at 390 and 1280: My Day, Brain Dump, Settings, log, edit, review, full review and the Focus overlay (opened, not running) match main, apart from 9 stray pixels at the edge of the page behind the edit dialog. The share dialog differs only in the date.
- **Rendered**: 280 screens (full, one entry, empty, long names; 320, 360, 390, 768, 1280 px, and 200% text at 320 and 390). No sideways scroll, nothing clipped, no control under 44 px, no text under 12 px, no contrast under 4.5:1,
  no control without a name. Every keyboard stop has a visible ring. With reduced motion on, nothing broke.
- **Judgement**: it looks professional and calm, and matches the new Brain Dump. The key numbers, goal and chart stay on the first phone screen. Two things now need a tap: the hours per day of each top activity, and
  the entries of older days. That is acceptable, but the owner should know. Pages are a little longer at 390 px (Week 4.2 screens, was 3.8; Trends 3.7, was 3.1).
- **Speed**, 5,212 entries: Week 200 ms (main 198), entries 61 (62), month 227 (225), Trends 118 (114).
- **Edited tests**: only wording and places changed; no check was weakened. **Hard Rules**: no protected code is in the diff. `www/` matches.
- **Specs**: the 12 spec files for these tabs and their neighbours, 307 tests: 256 passed, 51 failed. All 51 are in `scripts/ci-known-failures.json`, which this branch does not change, so they say nothing either way;
  they are mostly Focus, timer and Learning completion cases. Model and unit tests: 134 passed, 0 failed.

### Not verified
A real phone, the Android app, a screen reader, Safari, Firefox, real accounts, the app's own web fonts (blocked in my run), a running Focus session. I did not rerun the full `npm test` or hosted CI (51584833976, reported 16/16).

### Old bugs, also on main, not part of this task
1. **The "yesterday" banner in My Day runs saved text as code** (index.html:13797 and 13803). Confirmed with a harmless marker. It also happens through the **activity name** of yesterday's waste entries (13791), which the builder did not
   mention. By the database rules, only the owner's own sign-in can write reviews and entries: not the partner, and not an AI action. The browser extension writes entries for the owner, named after their own site labels. Not traced: a plan title
   from an AI action or the partner that the owner then times and logs as waste. Worth its own small task soon.
2. **A plan for next week seems to disappear on Dec 25** (`getWeekKey`, storage.js:703-713). Saved on Dec 24 it is stored as 2026-W53; from Dec 25 the app looks for 2027-W00, so the form is empty for the same week. The text is not
   deleted. Time-sensitive.
3. With an Auckland account in summer time, 23 of 154 month days (the Mondays) open the wrong week (`getWeekDays`, storage.js:683).
4. In "All entries", Edit does nothing and Delete says "Entry not found" on the split parts of PC time (index.html:12962).
5. The month's "Distraction cost" counts only the old `distraction` type, so it shows $0 (index.html:12412). The builder reported this one.

**Gate: back to `codex`** for 109-1 and 109-2; 109-3 is advised in the same round. The recheck is small: these fixes, their tests and CI. After that `approved`, held for the owner's merge. Nothing was pushed, merged or deployed.

## TASK-108 review — BACK TO `codex`: two must-fix (2026-12-24, head f941b5f, code c17b944)
Independent review by claude1; another account built it. Base main 9b61183. Own worktree, runs, probes and renders; stubbed Firebase and fake accounts only.
Evidence: `D:/ChronaSenseQualificationEvidence/20261224-review-108/` (shots, contact sheets, probes; main was served beside it for comparison).
**The look is right: it is organised and professional. Two data-safety faults that main does not have must be fixed first. Both fixes are small.**

### Must-fix
1. **Saving an edit silently undoes what another device changed in the field you did not touch** (brain-dump-ui.js:882-886, `saveHandledEdit`). The open form is now kept through a sync, but Save sends every field, also the old ones.
   - Repro: item "Call contractor", handed off to Alex. Open Edit here. The phone changes the text to "Call contractor: new number 555-0199, ask for Rey". Change only the name here to Sam and Save.
   - Result: the text is "Call contractor" again, here and on the server, with no message. On main the phone's text is kept. The other way round is the same: change only the text, and the phone's new name goes back to "Alex".
   - The row above the form does show the new text, but nothing says that Save will replace it. An unsaved edit can also stay open under a closed Handled for a long time.
   - Fix: send only fields whose value differs from the value the form opened with (`editHandled` already accepts a missing field). Better still, let an untouched field follow the update. Test both directions.
2. **When the item you are typing in leaves the list, your next keys act on a different item** (brain-dump-ui.js:547-549, `rememberFocus`). After a sync redraw, focus jumps to the first button of the neighbouring row, which is its main action.
   - Repro: open Hand off, type "Ann"; another device archives the item; keep typing " Lee" and Enter. The space presses the neighbour's button. In Do first the neighbour is added to today's plan; in Maybe later it is
     archived; in Hand off it is handed off to "Lee". Seen in all three groups. The typed name is gone without a message.
   - Also with the day picker: another device adds the item to the plan while you are in the Minutes field, and focus lands on "Do first" of a new thought, so Enter sorts that one.
   - The same happens without a form: with focus on "Archive: Mine", a remote archive moves focus to "Archive: NEIGHBOUR", so the Enter meant for the first hits the second.
   - Fix: after a remote redraw (`anchored`), if the focused row is gone, focus something that does nothing (the section heading or the title) and say that the item changed on another device. Moving to the next row
     after the user's own action is good; keep it. Test with a field and with a button.

### Should-fix
3. **After midnight the open day picker still offers yesterday** (brain-dump-ui.js:219-223). Open Pick a day at 23:58, return at 09:00, press Add to plan: "This item is already being added to your plan", then "that day had already
   ended". Nothing is lost, but the form keeps the old day, so a second try fails too. On main the redraw offers the new day and the item is added. Fix: on redraw move `min`, and an untouched date, to the new today.
4. **"Hand off" twice in More is not clear enough** (brain-dump-ui.js:166 and 196-200). The answer to the orchestrator's question is no. The top one finishes the item and sends it to Handled; the one under "Move to" only changes its
   group. They look alike except for a small dot, and screen readers hear "Hand off: Book a dentist check-up" and "Hand off". Fix: name the action by what it does, for example "Give to someone", on the row, in More and on the
   form's button; keep "Hand off" for the group. Give the Move buttons names such as "Move to Hand off: ...".
5. **On a slow phone with a long list the double-tap guard ends before the screen changes** (brain-dump-ui.js:395-407). With 200 items and the processor slowed 6 times, a sort took 0.6 to 1.2 s to show. A second, impatient tap after
   450 ms sorted the next thought, which had not been shown yet. With 12 to 60 items the screen changed in about 0.1 s and this does not happen. Fix: count the 350 ms from the end of the redraw, not from the first tap.

### Nits
6. The tray still says "2 to triage" (brain-dump-ui.js:1030, 1041), a word this task removes from the screen. "2 new to sort" fits. Its layout and CSS are unchanged, as asked.
7. Enter saves in Hand off and, in Chromium, in the day picker, but does nothing in an edit of a handed-off item (two text fields and no submit button). Make the main button `type="submit"`.
8. "Do today" and the More button are 4 px apart (brain-dump.css:79); the checklist asks for 8.
9. After sign-out the typed draft stays in the page behind the opaque sign-in screen until someone signs in. Another account never sees it and it is never saved there: a submit in the next task after a switch saved nothing.
   `submitCapture` could call `resetForAccount` first, so that this does not rest on timing alone.
10. `sortInto` (brain-dump-ui.js:615) called for an item that is already in the plan changes its two answers and says "Moved to Do first." The screen no longer offers that button, so only a stale tab could do it. Refuse handled items.
11. ci.yml has a stray blank line between the TASK-108 and TASK-105 count comments.

### The double-tap guard
- 5 taps on the same spot: at 380 ms and slower all 5 sort. At 250 to 340 ms 3 of 5 sort, and at 150 ms 2 of 5; the others are ignored without a word. Accept: each tap shows a new thought that has to be read first.
- Keyboard and script clicks (detail 0) are never ignored: two in a row both sort. A held Enter sorts one. A tap elsewhere, or on the same button, is not affected.

### Changed tests
- All edits in the four existing files compared with main. **No behaviour check was lost or weakened.** Labels became "the item is in its group", a slightly stronger check; the stored fields, claims, plan items and messages are checked as before.
- The 400 ms wait is fair: it stands for the time a person needs, and the new spec tests the double tap itself. The test without a browser prompt is fair too: it fills the new field and still checks status and name.
- Missing: must-fix 1 and 2 are not covered. The new "open edit" case changes the text on both sides but never saves, and no case removes the focused row.

### Verified
- **Untouched**: model, repository, promotion and sync files equal main. The merge is clean: no line of the TASK-105/106 code or records is changed or lost. www/ equals the root files. All seven Brain Dump import-map and script entries and both
  stylesheets carry `20261224-task108-brain-dump-v1`; the old token is only in the list of retired ones.
- **Runs**: the four Brain Dump specs, 76 passed and 1 failed; the failure (old stuck claim) is in the known-failure list and fails on 9b61183 too. Version-token test 16/16. ESLint clean.
- **Data safety that held**: typing, caret and an open Hand off survive a text change; a picker held back while pending keeps its time; second Do today, Pick a day and move are refused while pending; a claimed item refuses move,
  archive and hand off and is unchanged; an item promoted elsewhere closes its form, and stale calls do not put it back; direct account switch and sign-out; HTML and quotes in text and names stay text.
- **Rendered and looked at**: 12 states at 320, 360, 390, 768 and 1280 px, and at 320 and 390 px with 200% text; the tray at six sizes. No sideways scroll, no control under 44 px, lowest contrast 6.39, no cut text, no console or page errors.
- **Keyboard and motion**: the order is logical, focus is visible, 18 Tab stops never end under the bottom bar, an open form fits a 360x640 screen, and no transitions run with reduced motion.
- **Speed, 200 items**: a redraw takes about 20 ms (main about 45), and 6 times slowed about 300 ms (main about 570).

### Look
Clear order, one accent colour, one main action per row, calm empty states. A normal person can follow it without help, apart from "Hand off" (item 4). The floating "Saving…" bar in my pictures is the app's own time status, also on main;
the builder's pictures hide it.

### Not verified
Real phones and their keyboards, Android's own text size (the tray and the bottom bar do not grow with the test's 200%), Safari, Firefox, a screen reader by ear, real accounts, real server rules for a move (read, not run). The pins in ci.yml
were not recomputed; full `npm test` and hosted CI are the orchestrator's.

**Gate: back to `codex`** for items 1 and 2; 3 to 5 are small and belong in the same round. After an approved recheck the gate is `approved`, held for the owner. Nothing was pushed, merged or deployed.

## TASK-108 recheck (round 2) — `approved`, held for the owner's merge (2026-12-24, head 06a6b41, code 1f2bc23)
Independent recheck by claude1; claude2 built it. Own worktree and own probes; stubbed Firebase and fake accounts only.
Evidence: `D:/ChronaSenseQualificationEvidence/20261224-review-108/round2/` (probes, logs, shots).
**Both data faults and the three should-fix items are closed. No must-fix is left. One small should-fix and four nits remain; none can store a wrong value.**

### Items from round 1
1. **Closed: Save no longer undoes the other device's change.** 22 cases, checked in the local store and on the stub server.
   - Name here and text there, and the other way round: both changes are kept, with Save and with Enter. A change that arrives before typing is followed.
   - Same field on both sides, text and name: Save and Enter store nothing until a choice is made. "Keep mine" then stores mine, "Use the other one" leaves theirs.
   - A third change before or after the choice asks again with the newest text. A change that was stored without a redraw is caught at Save.
   - Reopened or added to the plan elsewhere: nothing is saved over it, the typed text stays readable with a note. Record gone: the form closes and stale calls store nothing.
   - Also right: name cleared here, archived there, given to someone there, same new text on both sides, two-line text, Handled closed and opened again.
2. **Closed: keys never reach another item.** 112 cases, 0 bad: 12 controls (main button, More, a button and a move under More, every field and button of both forms) in all four groups, with neighbours and
   alone; the four choices and Sort; Edit, Reopen and every control of the edit form. Then real `l`, Space, Enter, Escape and letters: no other item changed, no window opened, and Tab goes on from there.
   - Typing without a pause while the item leaves: neighbour unchanged in all four groups, and the message names the lost name.
   - Item moved or reworded elsewhere while a name is typed: the form, the text and the caret stay, and it saves.
   - Slow Add to plan: keys pressed while waiting do nothing. If it fails, the form, its values and the focus come back. If the user moved on, focus is not taken.
3. **Closed: day picker after midnight.** The day moves to the new today and the first Add to plan stores it. An emptied date stays empty and is asked for.
4. **Closed: "Give to someone"** on the row, under More and in the form. "Hand off" is only the group; the move is read as "Move to Hand off: ...".
5. **Closed: slow phone.** 200 items, processor slowed 6 times: a second tap after 500 ms sorts nothing, a later one works.
Round 1 nits 6 to 8, 10 and 11 are done. Nit 9: an Add around an account switch stores nothing; the draft that stays is judged below.

### Risks of the new code
- **Swallowed keys are not a trap.** Tab, Shift+Tab, Escape, arrows, Page Down, Home, F6 and Ctrl shortcuts pass. Typing in the capture field works at once. After a click elsewhere or in another view `l` opens Log again.
- **The tap guard never stays closed.** Taps 600 ms apart all count, also by touch, offline, with reduced motion and after leaving the view. With painting stopped for 3 s, taps on that spot wait and work again 350 ms after painting resumes.
- **Sign-out and account switch.** Rows, forms and names leave the open screen at sign-out; only the capture draft stays behind the sign-in screen. The same person finds it again. For another account it is gone when Brain Dump opens, and
  nothing was saved there, also by an Add on the hidden form and by stale edit calls. If the first person signed out from My Day, old rows and the draft stay in the hidden page until Brain Dump is opened. Main does the same; it is never shown.

### Should-fix (small, not blocking)
1. **Keyboard focus is lost if the other text changes again while focus is on "Keep mine" or "Use the other one"** (brain-dump-ui.js:384 and 390, `followEdit`). The two buttons are replaced after the focus was put back, so focus falls to the page.
   Repro: conflict in Text, Tab to "Keep mine", the other device changes the text again. Enter does nothing and `l` opens the Log window. It also happens when the other device takes the same text. Nothing is stored.
   Fix: if the focus was inside the note, put it on that field.

### Nits
2. With a conflict in both fields, the choice opens above the field being typed in and pushes it down 134 px at 390 px width, so it can end under the bottom notice (`followEdit` runs after `keepPlace`, brain-dump-ui.js:636 and 646). Call it before.
3. A heading that holds the focus after an item left has no visible focus mark (brain-dump.css:26). The message explains it, but a keyboard user cannot see where they are.
4. `parked` is not cleared by a click on empty space (brain-dump-ui.js:478). A later click on that same heading still swallows `l`.
5. While another device's changes arrive every 200 ms, some taps on the same spot are ignored without a word (3 of 7 worked). It ends with the burst.

### Verified
- Model, repository, promotion and sync files are identical to main; no stored-data change. www/ equals the root files. ESLint and `git diff --check` clean.
- **Test edits in round 2: no check was weakened.** Changed: the new names, the form's button found by its form, and a wait that counts from the paint. The More test is stricter (accessible names). 11 cases are new.
- Runs: the four Brain Dump specs, 87 passed and 1 failed. The failure (old stuck claim) is in scripts/ci-known-failures.json and failed on main 9b61183 too in round 1. Hosted CI 51578328199 read back: 16/16 on 06a6b41.
- Rendered and looked at, 320, 390 and 1280 px and 320 and 390 px with 200% text: the choice for text, name, both and a long text; "can't hold a name"; reopened elsewhere; the message after an item left; More; Give to someone; Handled.
  Clear and in the app's style. No sideways scroll, no control under 44 px, lowest contrast 6.39, no page errors.

### Not verified
Real phones and their keyboards, Safari, Firefox, a screen reader by ear, a real background tab (painting was stopped by a stub), real accounts and server rules. Full `npm test` was not run again here. The pins in ci.yml were not recomputed by hand; the CI job for them is green.

**Gate: `approved`**, held for the owner's merge as TASKS.md asks. The should-fix and the nits can go into a later small-fix task. Nothing was pushed, merged or deployed.

---

## TASK-109 recheck (round 2) — `approved`, held for the owner's merge (2026-12-24, head b49f8ae, code 4878be6, main a5634ee merged in 5fe68bb)
Independent recheck by claude1; claude2 built it. Own worktree, stubbed Firebase and made-up data only. Evidence and probes: `D:/ChronaSenseQualificationEvidence/20261224-review-109-r2/`.

**Verdict: 109-1, 109-2, 109-3 and the four nits of round 1 are closed. No must-fix. Round 2 broke nothing I could find, and the merge kept all of main.**

### The round 1 items
- **109-1 closed.** The totals under the Week chart equal the Time split in every case tried: 19,488 checks, 853 of them on a type and week with a block over midnight; start and end of the week, overlapping entries,
  seven accounts in six timezones with clock changes, every type filter, eight weeks back. The headline agrees too, apart from the old rounding below. The day bars still leave out the part after midnight, as on main; CHANGELOG says so.
- **109-2 closed.** Every minute value from 0 to 2,340, as deep work and as waste, through each time display of Week, the day page, Month and Trends: 146,752 checks, no difference from main, and one time reads the same in
  every place in Trends. Life's only time display uses the same code as on main; Learning and Career show no logged time.
- **109-3 closed.** Real key presses, Enter and Space, on a chart day, "Whole week", "See this day", days in the month, the day row, the arrows and Week/Month at 390, 1280 and 320 px with 200% text, also with reduced motion:
  the focus lands on a named control with a visible ring, and the next Tab goes on from there. A sync redraw does not move the page.
- **Nits closed.** Distraction time is in exact minutes again. CHANGELOG now lists it, the filters that stay on and the corrected import line. In the three model files only texts changed, plus three lines that show a stall's plain name
  or write "medium" in small letters. The same presses store the same profile, plans, sync record and reviews as on main. None of the old words is left in Career or Life with data in all five kinds.

### Nits (may wait)
1. At 320x640 px with 200% text, Enter on today in the month leaves the focused day half under the bottom bar (`openMonthDay` scrolls to the top after the focus is set, index.html:12477). Every other size is fine.
2. The headline can say 1.1h of deep work while the chart total and the Time split say 1.2h (152 of the values from 60 up, such as 69, 87, 99). Main has the same two numbers and the builder reported it. The new chart total puts them closer together.

### What else was checked
- **Numbers against main a5634ee**: 3,227 values, nine accounts, every filter, share text, CSV and Trends: no difference.
- **Hostile text** in every saved field: 0 scripts, 0 added nodes in all five tabs (main still runs such text in Week, day and Trends).
- **Renders**: 280 screens at 320, 360, 390, 768 and 1280 px, and 200% text at 320 and 390: no sideways scroll, nothing cut off, no control under 44 px, no text under 12 px, no contrast under 4.5:1, no page errors.
- **Other screens** at 390 and 1280: My Day, Brain Dump, Settings, log, review and the Focus overlay are identical to main. Behind the open edit dialog 9 dimmed pixels differ, as in round 1; the dialog itself is the same. The share dialog differs only in the date.
- **Merge 5fe68bb**: every line main added since 9b61183 is there except the three pins and counts it had to recompute, and nothing main removed came back. The Brain Dump files, their tests and `ci-known-failures.json` equal main. All changed `www/` copies match.
- **Tests**: `npm test` 114 commands, 3,113 tests, 3,112 passed, 1 skipped, 0 failed; lint 0 errors. The five specs of these tabs: 116 passed, 25 failed, all 25 on the known list. The new cases for these fixes fail on the round 1 code (the 45-minute control
  passes, as the builder says). Edited tests: wording only, no check removed.
- **Hosted CI 51597136296**: 16 of 16 on b49f8ae, including the release pins and WIDER_COUNT 1401.

### Not verified
A real phone, the Android app, a screen reader, Safari, Firefox, real accounts, the app's own web fonts (blocked in my run). The wider browser specs outside these tabs ran only in hosted CI.

### Old bugs, also on main, not part of this task
1. **New finding: time on a clock-change day is lost from the totals in New York.** On 2026-03-08 blocks from midnight on count as 0 minutes in Week, and a block from 23:00 the evening before loses its part after midnight; on 2026-11-01 only blocks from 22:00
   lose time. The entries themselves are safe. Same result on main. Likely cause: `tzParseTime(day, '00:00')` (storage.js:619) used by `sumEntryMinutes` (index.html:8133). London, Auckland and Manila lost nothing in the same test.
2. Still open from round 1: the "yesterday" banner in My Day runs saved text as code; Auckland Mondays open the wrong week from the month; Edit and Delete do nothing on split PC time. The week name around New Year is TASK-113, the banner TASK-112.

**Gate: `approved`**, held for the owner's merge: the task asks for it and `main` is production. If main moves before the merge, the pins and counts must be recomputed. Nothing was pushed, merged or deployed.


## TASK-113 — back to `codex`, two must-fix · TASK-112 — back to `codex`, one must-fix (2026-12-24, head eb968d7)
Independent review by one Claude account; the other built it. Own worktree and probes. Two-device checks: real pages of this branch and of live main a5634ee, real Firebase SDK 10.12.2, the real rules, local emulator.
Evidence: `D:/ChronaSenseQualificationEvidence/20261224-review-113/` (harness.mjs, p1 to p5 with results, shots/).
**The New Year names are right, and nothing stored under an old name is rewritten, moved or deleted. All three must-fix items are small.** Live main hides text on those dates but deletes nothing, so there is no reason to skip the fix round.

### TASK-113 must-fix
1. **A plan saved without signal can stay on that phone for good. Worse than main.** `storeWeekly`, index.html:14526.
   - Repro (p1 S1): Dec 23, phone offline, type a plan, Save plan, close the app. Open it online. Dec 29: write the weekly review on that phone. Main: the server and the PC get the review and the plan. Here: only the review. The PC never shows
     the plan and nothing says so; the only copy is on the phone. It can happen in any week, not only at New Year.
   - Cause: main's review save sent the whole record. Now only a new save of the same part sends it. DECISIONS #78, limit 2 describes the reverse order (review first, then a plan for the same week), which cannot normally happen: a week's plan is written the week before.
   - Fix: when saving one part, also send the other part if the server has none or an older one. Do not simply re-send at every connect: a device whose clock is ahead would then overwrite newer edits. Correct limit 2.
2. **The "held once" save of the weekly review does not hold.** `weeklySaveUnseen`, index.html:14512; the three fields save on blur, index.html:763, 767, 771.
   - Repro (p1 S2): PC and phone show the review. The PC types in "Biggest win". The phone fills "Biggest waste" and saves. PC: Tab gives "Not saved … Save again to replace it". A second Tab saves: "Biggest waste" is now empty on the server, on the phone and in History,
     although the PC never touched that field. There is no Save button for the review, so leaving the next field counts as "save again". Main loses the same text without the message; the task's own criterion ("a second device loses nothing") is not met.
   - Same cause in the plan form (p2 T10), after a deliberate second press: A types only in priority 2, B had changed priority 1 to P3; A's second save puts the old P2 back.
   - Fix: on a hold, take the other device's text into every field not typed in here, so a save changes only typed fields. If both typed in the same field, keep holding until the user changes the text again or chooses. Test it with two Tabs in a row, and in the plan form.

### TASK-112 must-fix
1. **Hostile text still runs at every normal app start, with My Day on screen.** p4b X1: 11 runs (main: 48). My Day itself is clean, but `renderReflectView` also runs when the account is loaded (storage.js:483), so the hidden Reflect page puts the same text into the page unescaped:
   yesterday's win, waste, avoid and tomorrow (index.html:14474), top waste name (14195, 14412), top activity (14415), project name (14370). The AI title route described in the CHANGELOG therefore still ends in running code. The builder reported most of these as "outside My Day"; the project list was missed.
   - Fix: escape these five, and with them the saved snippet in the reflections history (13539) and the preset label in Settings (13258, also drawn at start; a quote in it already breaks out of the field). Test by starting the app with stored data and not opening Reflect.

### The builder's "Known limits", judged
1. Old phone writes an older plan over a newer one: no worse than main (there the newer plan disappears everywhere). The new device keeps it; server and other devices show the old one. Must-fix 1 would heal it at that device's next save.
2. See must-fix 1. 3. Clearing text under the right name brings the old-name text back: acceptable, nothing is lost. The saved line then shows the old date, which is a little confusing. 4 and 5: acceptable.
The sync change is inside the task: "a second device loses nothing" needs it. Part-by-part merging and part-only saves are right and close real losses on main.

### Nits (not blocking)
- storage.js:752: a plan without `savedAt` is dropped when this device has a record without a plan (p2 T4; main keeps it). The app always wrote `savedAt`, so only damaged data is affected. Take the remote plan when there is no local one.
- An empty review with a stats line under the old name is not shown when the right name holds only a plan (p2 T11). No text is hidden.
- Form left open over Sunday midnight: the "held" message would blame another device.
- At 320 px with 200% text the saved line touches the "Weekly review" title.
- `#yesterday-promise` is hidden by style.css:1652 (`display:none !important`), on main too. The banner is never seen, yet its text was still run.

### Old bugs, also on main
- A review form left open over Sunday midnight saves last week's text as this week's review when a field is left (p2 T13).
- A stale offline phone where a field is only tapped and left writes its old text over newer text (p2 T9). Both offline on the same text: the save that arrives last wins on the server, even if older (p1 S5).
- An old version's offline plan save can remove a newer review from the server; the new version keeps its own copy (p2 T1).
- A device whose clock is ahead never shows later edits from other devices (p2 T3).

### Verified
- **Names:** every day 2020 to 2040 against my own ISO calculation, 7 account timezones (Phoenix, Manila, Auckland, Kiritimati, Lord Howe, Santiago, UTC-12) on 3 device timezones. Only W00/W53 names change, each old name means one week, all labels right.
  "This week", last and next week around 7 New Years, including Dec 24 to Jan 4 and Dec 29 2025 to Jan 4 2026, at 7 times of day. Every entry falls in exactly one week.
- **Both names:** different, identical, empty, plan only, review only, malformed records and keys: right week, no page error, stored data byte-identical after viewing.
- **Two devices:** offline plan and offline review of one week, all version pairs, both reconnect orders: with two new devices both survive. Typing while the other device changes every 80 ms: typed words stay. Idle: no writes. One save is one write and no echo.
  Sign-out empties the forms; stale save calls are refused; nothing crosses accounts.
- **Rules:** unchanged; every partial write used here was accepted by the real rules. No field the old version reads is removed.
- **Wallet:** a redemption under 2026-W53, 2027-W00 or without a week counts once; inputs unchanged. No other user of week names found.
- **TASK-112 on My Day:** timeline, day bar, suggestions, log, review, edit, switch and recovery windows, hints, yesterday view: no element added, nothing run; ordinary text reads as typed, not double-escaped. Picking and hiding a suggestion and opening a row act on the right item with quotes and backslashes.
  Partner: the rules give a partner no write to plans, entries or reviews. The AI title is only trimmed and capped at 200 characters.
- **Failing first:** on main's code 16 of the 17 new browser cases fail; the one that passes is the one the builder named. No existing test was weakened, no known failure added.
- **Runs:** npm test 3,119 passed, 1 skipped, 0 failed. New specs 17 of 17. device-local-account-isolation and analytics-truth 41 passed, 3 failed, all three already in ci-known-failures.json. ESLint 0 errors.
  Hosted CI 51596256457 read back: 16/16 on eb968d7. Pins recomputed and equal; counts 1392 and 905; www/ equal; Brain Dump files and token equal main; Hard Rules code untouched.
- **Looked at:** weekly forms, "another version" card and banner (forced visible) at 320, 390 and 1280 px, 100% and 200% text: readable, no sideways scroll.

### Not verified
Real accounts and live data, real phones, the installed Android app, Safari, Firefox, screen readers, the AI route through the real Action API (read in code). The full browser suite was not rerun here; that is the CI run.

**Gate after an approved recheck: `approved` for both, held for the owner's merge.** Nothing was pushed, merged or deployed.

## TASK-113 round 2 — back to `codex`, one must-fix · TASK-112 round 2 — `approved`, held (2026-12-24, head afe21ca)
Independent recheck by one Claude account; the other built it. `git diff 7643020 afe21ca`, own worktree. Two-device checks: real pages of this branch and of live main a5634ee, real Firebase SDK, real rules, local emulator.
Evidence: `D:/ChronaSenseQualificationEvidence/20261224-review-113-r2/` (r1 to r4, p1, p2, p4b with results, fix-try/).
**The three round 1 items are fixed as they were reported. The new "typed words are kept" behaviour opens one new way to overwrite the other device's plan without a message.**

### TASK-113 must-fix
1. **A held plan field is released by typing on, before anyone was told it is held.** `syncWeeklyForm`, index.html:14522-14525; called from `fillWeeklyForm`, 14501, when Trends opens.
   - Repro (r3-return.mjs, "no plan yet"): no plan for next week. PC: type "Finish" in priority 1, do not save, open My Day. Phone: save priority 1 "Finish the tax form, call Ana first". PC: open Trends again, type " report" after "Finish", Save plan.
     Result: "Plan saved", and the phone's text is gone from the server, from both devices and from History. No message was shown, only the small "not all saved" beside the save time. The same with an old-version phone, and when the week already had a plan.
   - Main: opening Trends shows the phone's text in the field, so typing adds to it and nothing of it is lost. (Main drops the PC's unsaved word instead. Where the week already had a plan, main overwrites the server too, but the phone keeps its text.)
   - Cause: opening Trends marks the field held without the message, and the first key press removes the mark.
   - Fix: let typing release a field only after the message was shown for the current other text. Test it through My Day and back, not only with Save.
   - Do in the same place (r2-form.mjs R2): after the message, the user gives way by removing their own words, so the field is again what it was before they typed. The form then treats it as not typed in, but saves that old or empty value over the other device's text, which is lost everywhere.
     By DECISIONS #78 such a field should take in the other text. A purposely emptied field that had text before may stay a replacement, as the message says.
   - A trial of both (six changed lines, fix-try/patch.txt, not in this branch) corrects every repro, and week-names.spec.js stays 27 of 27.

### Should-fix (not blocking)
- The second send waits for the server's answer. If the app is closed before that, the unsent plan stays on the phone until its next save for that week. Main sends both in one message (r1-send.mjs C, answer delayed 1.5 s). Nothing is lost from the phone. Add it to DECISIONS #78 limit 2.
- DECISIONS #78 says a save changes only fields typed in here. Without signal this is not so: the save writes the whole review or plan, so a field filled elsewhere meanwhile is emptied when the phone reconnects (r2 R7). Main does the same. Write it under the limits.
- `stats.deepHrs` and `stats.deepPct` in the History card are not escaped (index.html:14631). A marker there runs 4 times at start. The app computes these numbers and nobody types them, so it does not block TASK-112. Escape them while the file is open.

### Nits
- Equal save time with different text: the server keeps its plan and the phone shows its own (r1 Q), until one is saved again.
- The message says "Not saved" also when the other typed fields were saved.
- Round 1 nits that the CHANGELOG lists as open are still open.

### Old bugs, also on main
- A phone whose clock is ahead sends its older plan over a later edit with its next review (r1 K, same result on main). Connecting alone still sends nothing.
- Same field changed on two offline devices: the save that arrives last wins.

### Verified
- **Second send:** plan then review and review then plan, after a restart; server copy not loaded yet, with none and with a newer plan; save never confirmed; server older, newer, equal, without a save time; old and right week name; old-version device before, between and after; sign-out, account switch, and switch and back before the answer.
  No newer text overwritten (by save time), nothing sent to another account, no page error. Nothing is written on opening. Three devices after their saves: 2, 2 and 0 writes, the same after 3 s idle.
- **Forms:** Tab after Tab, click away, both fields changed, other device changes twice, typing the same text, reload while held, emptying on purpose, plan Save three times, week change with the form open (last week's words are no longer saved as this week's). A held user is never stuck. Typed words never appear for another account or after sign-out.
- **TASK-112:** the round 1 probe that ran 11 times runs 0 times (main 48). A wider one, also with names of devices, presets and templates (partner records were stored too, but not confirmed on screen): 0 at start, in every tab, the Week pages, the reflections list and with a timer running, apart from the two numbers above (main 76 at start). Quotes add nothing. Ordinary text with & < > and quotes reads as typed, not double-escaped, in My Day, Week, Trends and Settings.
- **Tests:** the six zz-*.spec.js files are identical to main. No test file of main is deleted; only the version pin in personal-day-boundary-web-runtime.test.js differs. On the round 1 code 14 of the 29 cases in week-names and start-saved-text fail, as the builder reported. The one changed step (a second Tab) follows the new rule.
- **Runs:** npm test 3,119 passed, 1 skipped, 0 failed. New specs 35 of 35. device-local-account-isolation and analytics-truth 41 passed, 3 failed, all three already in ci-known-failures.json, which is unchanged. ESLint 0 errors.
  Pins recomputed and equal; count 1410 = 1392 + 18; www/ equal; rules, functions and workers equal main. Hosted CI 51627780278 read back: 16/16 on afe21ca, attempt 2.
- **CI attempt 1, accounting-stale-command.spec.js:419:** not caused by this branch. It stopped at line 462, the second click of "Keep server version", while the page ran the pinned build 7e86d4a. That build forgets the first click whenever it redraws the button (its index.html, `armed`), so a redraw between the two clicks is the likely reason; the trace was not opened.
  Repeated here: 8 of 8 on this branch and 8 of 8 with main's runtime.

### Not verified
Real accounts and live data, real phones, the installed Android app, Safari, Firefox, screen readers. The full browser suite was not rerun here; that is the CI run.

**Gate:** both tasks are on one branch, so nothing is merged until TASK-113 passes its recheck; then `approved` for both, held for the owner's merge. The recheck needs only this must-fix and a regression run. Nothing was pushed, merged or deployed.

## TASK-107 short recheck, round 3 — `approved`, HELD FOR THE OWNER (2026-12-24, head ac57694)
Reviewer: a different Claude account than the builder. Reviewed: `git diff 8b342f4 ac57694`. Evidence and probe scripts: `D:/ChronaSenseQualificationEvidence/20261224-review-107-r3/`. Synthetic data only.

The must-fix of round 2 is closed, no wrong number was sent in any case I tried, and local and server data are as safe as on main. No must-fix.

### The must-fix (storage really full, branch and main a5634ee side by side: `probes/full3.mjs`, `full3s.mjs`, `full4.mjs`)
- Daily list never chosen: the day is shared, the same as main. Daily list on: the list and the numbers are sent.
- New device with full storage, reconnect after changes elsewhere, storage freed later, signing out and in: what the partner gets is the same as on main, or better. A direct change of account sent nothing about the first person to the second one's node.
- Better than main: sharing turned off on another device. This full device now removes the list at once; main kept it until the app was opened again. Turned on again elsewhere: the list comes back at once; main did not send it.

### Numbers
- One change at a time that cannot be saved: an older plan, a deadline, an off-day, a day boundary, an activation fact; each while the app is open and after opening it again (`probes/full5.mjs`; for a plan while the app is open, today's plan in `full4.mjs B`).
  Every time the partner kept the last good numbers with their own time, and the day was still sent. With space and the app opened again, the right numbers came: the same as on a new device for deadline, off-day, boundary and activation.
- Older plans in memory only are counted. A mark "could not be saved" of one account does not hold back another (`probes/switch.mjs`).
- Repeated read: once a minute for each plan store, also when it is refused for 20 minutes; none while signed out; it stops after the first answer; no second read while one is open; late answers of another account are ignored. Main already did this for calendar plans.
- 20 idle minutes with full storage: 0 writes and 0 reads.

### Local data
- What is in memory after a failed save is the same as on main; only the steps after it are new. Older plans and settings, full storage, then an offline start from the old copy with space, then online: no task lost, nothing older or empty on the server, the same as main step by step (`full4.mjs E`).
- A task added while storage is full is still refused with an error, as on main. The held-accounting message still shows.

### "Loading your plans" on a new device with full storage: acceptable
The sentence is true ("The numbers appear when all of them are on this device"), no wrong number is shown, and the app says below it that it waits for storage. It does not say that full storage is the reason; see nit 1.

### Nits (no change required)
1. The own card could say that storage is full, instead of "Loading your plans", which sounds as if waiting helps.
2. On a device that held all plans before, the own card keeps showing numbers without the plan that could not be saved, and does not say so (storage.js:1993-1996 answers `cached`). The partner is not affected.
3. Only the settings part shares after a drawing error. When a changed plan arrives and `renderToday()` fails, the publish after it is skipped (storage.js:1539-1546; the same at 2452-2457). Main does the same, and the next change sends it. Read in the code, not run.
4. An older day's plan changed on another device while this app stays open is not heard until the app is opened again (only today and later have a listener), so this device can send numbers without that change. Not from this round and not about storage.

### Verified
- `npm test` chain: 3,163 tests, 3,162 passed, 0 failed, 1 skipped. Lint 0 errors. www parity, functions/shared and rules checks pass. Web, bundle and rules pins recomputed: equal to ci.yml. Hosted CI 51616140105 is for ac57694: 16 of 16.
- Browser: 323 cases in 18 planning, sharing, storage and account files: 295 passed (all 21 in planning-numbers.spec.js), 28 failed. The 28 are 18 in remaining-remote-account-isolation, 8 in plan-linkage-up-next and 2 in plan.spec.js.
  The linkage and plan cases fail the same on main (run again here), the isolation cases are the same 18 as in the round 2 run of main, and all 28 are on the known-failures list.
- The new tests on the round 2 code: 5 new unit cases for full storage and the one for the repeated read fail, and so do 4 of the 6 new browser cases. The other two pass there, as the builder reported: the screen error, and the plan that cannot be kept (that one guards against half of the fix).
- No test is weakened (only additions), and the list of known failures is the same as on main.
- The new export in personal-day-boundary-repository.js is safe after an update: its address has the new version tag, so an old cached copy is not used with it.
- TASK-114 is only recorded. No rules, Functions or Worker change.

### Old, also on main (needs its own task)
TASK-114: a new deadline can lose to an older one that has not started yet.

### Not verified
A real phone, the Android app, other browsers' storage limits, real accounts, the real completion service, a completely full device that never opened the app before (I left 900 characters free), tests/household-my-day.spec.js (Meal Prep emulators), and linking a partner for the first time while storage is full.

**Gate: `approved`, held for the owner**, because sync and storage.js are red zone. Nothing was pushed, merged or deployed.

## TASK-107 review — BACK TO `codex`, 3 MUST-FIX (2026-12-24, head fb94764, code c20bdde)
Reviewer: a different Claude account than the builder. Probes and screenshots: `D:/ChronaSenseQualificationEvidence/20261224-review-107/` (scripts in `probes/`). Synthetic data only.

The normal case is right, the card is clear, and sharing off, sign-out and old partner apps behave. Three cases give false numbers or needless writes.

### Must-fix
1. **The first saved deadline judges finished days again** (`planCutoffMs`, planning-numbers.js:40). A date whose noon has already passed takes the new, later time, because the default noon is not treated as a deadline that has already fired.
   - Seen (`probes/p1.mjs`, case D, real authority and repositories): no deadline saved. A task of the 14th is finished on the 15th at 12:30, and nothing is planned for the 15th by noon. At 13:00 the app shows streak 0 and "1 done late".
     The owner saves 20:00 at 13:05 and plans at 13:06. At 20:30 the app shows streak 2, and the same task is "done", not late.
   - The same steps with a saved 12:00 deadline changed to 20:00 keep streak 0 and "done late", which is right.
   - Breaks "never re-judges earlier days". It happens the first time either person uses the setting in an afternoon.
   - Fix idea: when noon of a date comes before the first revision's `effectiveFromInstant`, noon governs that date. Test the 14th and the 15th.
2. **A new device sends the partner false numbers, one write per stored day** (`partnerPlanningNumbers`, index.html:14768, used at 14763; one announcement per record, calendar-plan-sync.js:217).
   While the calendar records load, each one changes the numbers, so each one rewrites the whole `/shared` node.
   - Seen (`probes/writes.mjs`, 120 past days and today): 121 writes, against 2 on main. All but the first and the last said streak 1; the true streak is 121. With 30 days the numbers grew the same way (`probes/pub.mjs`).
   - If the app closes or goes offline during the load, the wrong numbers stay. That happened in my first screenshot run: the partner column said "1-day planning streak, Best 29", and the truth was 31.
   - A reload on the same device writes once, so this concerns a new phone, a new browser or cleared storage.
   - Fix: send no `planning` field, and show "loading" in the own column, until the first full read of the plans is done. Then send once. Test the number of writes with many stored days.
3. **A day that cannot be known is shown as not planned in time** (`unprovable`, planning-numbers.js:120). `!prepared` makes any confirmation count as knowledge, also one made after the cutoff.
   - Seen (`probes/p1.mjs`, case E): a day in the first store with two AI tasks. Without a confirmation it is "unknown", which is right. Confirmed in the app at 14:00, it becomes "2 added during the day, 1 done", and the day ends the streak
     without "At least". The AI may have planned it at 09:00.
   - Breaks "What cannot be known for old days shows as unknown" and DECISIONS #76. Calendar days are not affected, because their `createdAt` is known.
   - Fix idea: drop `!prepared` there. A confirmation before the cutoff already sets `madeBeforeCutoff`. Test the first store and a personal day.

### Should-fix
1. **A task moved away and back the same day leaves the percentage** (`ownPlannedTime`, planning-numbers.js:88). Planned at 09:00, moved to tomorrow at 13:00 and back at 14:00, not done: "0 of 1" becomes "1 added during the day".
   The code follows the recorded default (the move's time comes first), so this needs a decision. My advice: on a task's first day, use the time in its id.
2. **A finished task can be sent as not done each time the app opens** (task-completion-sync.js `settled()`, index.html:14768). Tasks completed after their day are known only after a server check, but the first send does not wait for it. Known limit 4 names
   this for the own screen only. Solve it together with must-fix 2. Read in the code, not run.
3. **A long name runs out of the new card** (household-my-day.css:44): `.household-numbers-name` has no `overflow-wrap:anywhere`. Seen at 320 px, and at 320 px with 200% text (`long-name-320*.png`). The page itself also gets
   wider than the screen with that name, but by the same amount on main (335 px at 320).

### Nits
1. A day whose only task was moved away before the cutoff still counts for the streak (`probes/p1.mjs`, case C). It fits known limit 2, but the help text does not say it.
2. When today is unknown after noon, the text is still "3-day planning streak". The next morning it is "Planning streak unknown" (planning-numbers.js:189).
3. A task carried to tomorrow and then un-carried counts on tomorrow as a removed task, not on its own day. The 30-day total stays the same.
4. After sign-out or a direct account change, the old streak stays as hidden text in the plan strip. It is not visible, and main does the same.

### Points I was asked to decide
- **The expected streak 0 → 1 in plan-authority-calendar.test.js is required by the rules.** The first 08:00 deadline starts on Monday, so noon governs Sunday, and the plan was made at 09:00.
- **No edited test is weakened.** The two "nothing else changes" tests leave out only the partner's new column, and a new check proves that it holds no task title. The other edits are new words, the release token and a helper.
- **The storage.js line is right.** It clears the partner's view in the same place as the partner's summary, and the listener fills it again.
- **CI claim confirmed.** I compared the result files of both runs: the same 225 cases fail (1,347 and 1,340 ran), none only on one side, and all new cases pass. Six of them show another message in a different step; all six are in daily-command-center
  and time-ack-unknown-hazards, which this task does not touch.

### Verified
- Numbers: one week worked out by hand, and 260 random 12-day histories through the real authority against a separate ledger (AI, by hand, ticked, unticked, removed, moved, finished later, exactly at the cutoff, four cutoffs): no difference.
  Moved twice, a stale task moved twice, personal day at 18:00, account timezone change, and a New York partner seen from Manila: right. DST, Brain Dump, Open Days and window edges: the builder's tests, read and passed.
- Privacy: numbers go when sharing is off, also when the field is left in the database; a name with markup shows as text; main's reader drops the field and keeps the rest the same.
- Writes: 0 from either app while both ran from 11:50 to 12:06, across noon. No change to stored plans, rules, Functions or Worker.
- Speed with 5,000 entries and 180 days of plans, branch / main: My Day refresh 36 / 44 ms, full render 114 / 114 ms, publish 26 / 12 ms. A full year takes 48 ms at most once a minute (outside the browser).
- UI verification (Playwright; 320, 360, 390, 768, 1280 px and 200% text): the lines are easy to understand, and the own streak is the same in the header, the plan strip, the card and Settings. Contrast 7.0 or better, help control 44 px.
  One failure: the long name above.
- Local: the 7 new browser cases, 227 focused tests, lint (0 errors), www parity.

### Separate from this task: the tie in rescheduleStaleItem is real, and it is on main
`rescheduleStaleItem` (main plan-authority.js:1763) gives both copies of a moved task sequence 1, so the later date always wins. Seen on main (`probes/tie.mjs`): move an unfinished task to tomorrow, then change it to today. The app reports
that it moved, but the task is in neither day and returns to Unfinished. Nothing is lost. From today to tomorrow works. It needs its own task.

### Not verified
A real phone, the Android app, a screen reader, real accounts, a real completion service, a browser run with a full year of plans (it did not finish in my time limit on either version), tests/household-my-day.spec.js (Meal Prep emulators).

**Gate: back to `codex`.** After the fixes the gate is `approved`, held for the owner: sync and storage.js are red zone. Nothing was pushed, merged or deployed.

## TASK-107 recheck, round 2 — BACK TO `codex`, 1 MUST-FIX (2026-12-24, head fd0898d)
Reviewer: a different Claude account than the builder. Evidence and probe scripts: `D:/ChronaSenseQualificationEvidence/20261224-review-107-r2/`. Synthetic data only.

All round 1 must-fix and should-fix items are fixed, the delete rule is right, and the merge is clean. One case is left in which ordinary sharing, which works on main, stops without a message.

### Must-fix
1. **On a device with full storage, nothing is shared with the partner any more** (storage.js:1467-1468, gate at 2030).
   When the account's settings arrive, `applyRemoteSettings()` saves them on the device (storage.js:1090). When storage is full, that save throws, so the next line never notes that the settings have arrived.
   The new gate then returns on every publish.
   - Steps (`probes/full3.mjs`, storage really filled; the daily-list choice was never made, which is the default): use the app once, fill the device's storage, change a setting on another device, open the app again.
   - Branch: no write to `/shared`, also not on the next publish. Main, same steps: the day is shared. The app gives no message, and it happens at every start until there is space.
   - With the daily list on (`probes/full3s.mjs`), the list is still sent, but the planning numbers never are.
   - Fix idea: a failed save must not hide that the settings arrived: catch the error of that save, note `settings` and publish as usual. I tried this on a throwaway copy, and both cases then share the same as main, with the numbers
     (`full3-fixtry.txt`). Add a test that fails on fd0898d. Look at the other sources too: a failed save of `plans` (storage.js:1506-1535) skips its note in the same way, which holds back only the numbers.

### Nits (no change required)
1. If the first full read of the plans fails, it is not repeated on reconnect. The own column then says "Loading your plans" until the app is started again, and the partner keeps the old numbers. Ordinary sharing goes on (`probes/stuck.mjs`, case 14).
   Main also reads only once.
2. A phone that still has an old app version writes the whole shared node, so the numbers disappear until the new app sends again. Read in the code, not run. Update both apps in the same period.
3. While two devices disagree about the deadline, the partner reads "No numbers yet. They appear after ChronaSense is opened". The real reason is the conflict on the other side.

### The two effects the builder raised: both acceptable
- **(a) All morning tasks deleted, then an AI task in the afternoon: the day still counts as planned.** It can raise a streak by accident, but it needs every task deleted before the cutoff, nothing new before it, and AI or Brain Dump afterwards. A task typed
  by hand does not do it. The records cannot tell this apart from a normal day, "unknown" would hit every AI day with one deletion, and the help text and DECISIONS #76 name the limit.
- **(b) Moved to another day and deleted there before its cutoff: counts nowhere.** This is what rules 4 and 7 say together. It gives no more than moving the task does, and the first day keeps its place in the streak.

### Can ordinary sharing get stuck? (branch and main side by side, `probes/stuck.mjs`)
- Same result as main: an account without settings, sharing never chosen, a start without a connection, a connection lost with a task added, the completion server down, a failed plan read. Signing out and in, and slow settings, work on the branch.
- With slow settings the branch is better: main first sends "not shared" and removes the list.
- Refused read of the settings alone, on a new device with no choice made: nothing is sent, main sends the top 3. The rules allow or refuse the whole room, so this does not happen by itself.
- Turning sharing off: the partner's column changed after 0.2 s, no numbers were left in the database, and the person's other open device did not put them back.

### Verified
- Round 1 cases again: first deadline saved in the afternoon, late confirmation of an old day, moved away and back, carried and taken back: all right. New device: the builder's test passed (120 days, numbers sent once), and in my runs with 60 and 180 days too.
- Delete rule: 39 cases through the real authority (before, exactly at and after noon, 08:00 and 20:00; by hand and AI; restored, typed again, done, moved, carried, planned for tomorrow, first store without a removal time, personal day): no difference.
  750 random 12-day histories with deletions, moves and first and later deadline saves against a separate ledger: no difference. Clock changes in New York and an account timezone change: right.
- Two devices and the partner, live: deleted on one, both show the same and the partner's numbers follow. 30 minutes idle over noon: 0 writes. Past midnight: 0 writes, no loop.
- Speed, 180 days, 36 old unfinished tasks, 5,000 entries: the sharing check takes about 17 ms, a repeated publish 23 ms (main 4 ms), a publish after a change 59 ms (main 14 ms), a My Day refresh 42 ms (main 46 ms). With 537 old unfinished tasks the check
  takes 30 ms. Acceptable, since it runs on changes and not on a timer.
- Merge f72d40a: every change of main survives (compared file by file without release tokens; only counts and pins in ci.yml differ), Brain Dump and its tests are identical to main, `www/` matches. Changed tests: none is weakened.
- `npm test` chain: 3,157 tests, 3,156 passed, 0 failed, 1 skipped. Lint: 0 errors.
- 348 browser cases in 18 files: 329 passed, 19 failed. 18 are the remaining-remote-account-isolation cases, and the same 18 fail on main (run again here). The other, focus-my-day-controls:709, failed once while the computer was busy and then passed 3 of 3.
- Hosted CI 51594613211 is for fd0898d: 16 of 16 jobs succeeded, including the release pins.
- UI verification (Playwright, 320, 390, 1280 px, and 320 and 1280 px with 200% text): "known", "At least N" with unknown days and "not shared" are readable and honest, and nothing is cut off.

### Old bug, also on main (needs its own task)
When a new deadline replaces one that has not started yet, the older choice can win. Saved 20:00 at 05:00, then 07:00 at 06:00: that day uses 07:00, and every later day uses 20:00 (`probes/oldbug.mjs`, plan-by-deadline-model.js, not changed here).
The new numbers use these times, so the wrong choice now also affects the percentage.

### Not verified
A real phone, the Android app, a screen reader, real accounts, the real completion service, a full year of plans in a browser, tests/household-my-day.spec.js (Meal Prep emulators), and round 1 nit 4 (hidden old text after signing out).

**Gate: back to `codex`.** After the fix a short recheck of storage.js is enough. Then the gate is `approved`, held for the owner: sync and storage.js are red zone. Nothing was pushed, merged or deployed.

## TASK-107 combined with the five tabs (TASK-109, 112, 113) — `approved`, HELD FOR THE OWNER (2026-12-24, head e5b8378)
Reviewer: a different Claude account than the one that made the merge. Reviewed: the combination only, against both parents (6fcd830 and ed77f71). Evidence, probes and output: `D:/ChronaSenseQualificationEvidence/20261224-review-streak-combined/`. Synthetic data only.
Left out on purpose: tabs.css:116 (Month view at 768 px, 200% text), found in fc208d2 and fixed separately. **That fix must be in before a release.**

No must-fix. The combination keeps both parts whole.

### The merge
- storage.js merged without a conflict and without a hand edit. Its change against each parent is, line for line, the other side's own change. The same holds for index.html, apart from the release token.
- Every other code file that only one side changed is byte-equal to that side, except household-my-day.css. The hand-made choices are the token (one new token, both old candidate tokens retired), the unit test list (the full union, 116 commands), and the CI count and pins.
- Read in storage.js: `_planningSync` is set before anything can answer; `weeklyOnServer = null` stands before the listeners that use it; settings are noted as arrived before the screen is drawn; no listener waits for another. No line of the DO-NOT-TOUCH sections, the timer or the entry code differs from 6fcd830.
- 117027c is needed and harmless. Without it the heading of the streak card stays at 16 px when the reader enlarges the text. At normal size every text size and the card's height equal ed77f71 at 320, 390, 768 and 1280 px.

### Behaviour, in the real app with the real rules (emulator)
- Partner sharing: storage full (from the first start, while open, after reopening), slow or refused settings, offline start, reconnect, sign-out and in, change of account, sharing off and on elsewhere. The same results as the approved TASK-107 record. Numbers reached the partner's node in 9 of 9 timed starts.
- Old-version partner (live main b9aba54): it shows the new node without an error; its own node shows here as "No numbers yet". With sharing off, list and numbers are gone in both.
- Dec 26 to Jan 4 in one account: a task deleted before, exactly at and after the cutoff, the first deadline, a late completion, an unknown day ("At least 5-day planning streak"). A known device, a new device and the partner's node all equal the numbers counted by hand, also after a weekly review and plan were saved. Weeks read 2026-W53 and 2027-W01.
- Weekly forms: all TASK-113 round 3 probes give the same results as 6fcd830 or the recorded run, apart from times and counts of random steps; the random walks have 0 violations.
- Two devices and the partner's app together: 0 database writes in 30 idle minutes; after a reconnect exactly the writes of 6fcd830. One typed weekly text is one write; one added task is one plan write, its fence and one shared write.
- A marker in every saved field and in the partner's data, also in the fields the spec leaves out (previous day, plan update, ids, times): ran 0 times, added nothing. The control ran.

### Rendered at 320, 390, 768 and 1280 px, 100% and 200% text
- Week, Month, Trends, Life, Learning, Career and Brain Dump: 56 of 56 full-page pictures, layouts and texts are identical to 6fcd830.
- My Day with the streak card, the partner card and Settings: the card never sticks out. Where a page is wider than the screen (My Day at 200%: 28 px at 390, 98 px at 320; Settings), it is so by the same amount without TASK-107; for My Day at 320 px live main was measured too.

### Tests
- npm test: 3,170 tests, 3,169 passed, 0 failed, 1 skipped. Lint 0 errors; www/ mirrors, rules and shared copies in order. Pins recomputed here: equal. Counts 905 and 1,489. Known-failures file unchanged. No test dropped; the only test edited beyond the two parents is start-saved-text.spec.js, which got stricter.
- Browser specs of TASK-107, 109, 112, 113, partner sharing, plans, Brain Dump and completion: 255 of 259 passed in the first run. The other 4 were among the first to start on a fully loaded PC and hit the 30 s limit; alone they passed 3 of 3 (18 of 18).
- Hosted CI 51658196358: 16 of 16 on e5b8378.

### Nits (none new in this merge, none blocks)
1. A weekly text typed while this device's storage is full is not sent and is gone after reopening (`probes/weekfull.mjs`). The weekly code is 6fcd830's.
2. Settings › Partner still says "Only your deep hours today are shared — no task names, no categories", directly above the switch that shares the task list and now the numbers. Also on main, but more misleading now.
3. After every reconnect each stored plan day is checked with two transactions (42 for 21 days). The same on 6fcd830.

### Not verified
A real phone, the Android app, other browsers, a screen reader, real accounts, the live database, the real completion server; household-my-day.spec.js (needs the Meal Prep emulators); the combination with the coming tabs.css fix.
A trial merge with live main b9aba54 conflicts only in REVIEW.md and changes no code.

Gate: `approved`, held. It touches sync and what the partner sees.

## TASK-113 round 3 — `approved`, held · TASK-112 round 3 — `approved`, held (2026-12-24, head bb1432e)
Independent recheck by one Claude account; the other built it. `git diff a121d7d bb1432e`, own worktree. Two-device checks: real pages of this branch, of round 2 (a121d7d) and of live main a5634ee, real Firebase SDK, real rules, local emulator.
Evidence: `D:/ChronaSenseQualificationEvidence/20261224-review-113-r3/` (f1, r1 to r7, p1, p2, p4b with results, specs-*, static, npm-test).
**No must-fix. The must-fix of round 2 is corrected: a text saved on another device is not replaced before the message was given, in any case tried.**

### Should-fix (not blocking, for a later small task)
- **The message can pass unseen.** It stays 2.2 seconds and counts as shown even when nobody can see it. `weeklyFormToSave`, index.html:14554.
  - Leaving a review field by locking the phone or opening another app shows it at that moment. Back in the app, typing on replaces the other text (r5 K; the browser's hidden state was simulated).
  - Going from a held review field straight to "Save plan": "Plan saved" takes its place at once (r5 L).
  - Until the user types on, "not all saved" stays beside the save time, and the other text is in History. Round 2 did the same. Main replaces the text at once, with no message at all (r5 K-main), so this is better than main.
  - Idea: count it as shown only while the page is visible, and do not let "Plan saved" cover it.

### Nits
- The other device empties the field while this one is held: the message still says its text is in History, and the user has to change a letter before the own text is saved (r5 D). Nothing is lost.
- The week changes at midnight while a field is held and the form is open: the first save in the new week says "Not saved", although nothing is in the way (r5 J). Last week's text of the other device stays.
- Emptying a field after the message and opening Trends again puts the other text in, with the cursor at its end; letters typed next are added to it (r5 G). Nothing is lost, and the form is not redrawn while someone types: only opening Trends or an account change draws it.
- Nits of rounds 1 and 2 that the CHANGELOG lists as open are still open.

### Old limit, also on main
- Both devices change the same field and one has no signal: the save that reaches the server last wins, also over a newer text (r5 C).
- Words typed before Sunday midnight and saved after it, with the form still open, go to the new week (r5 J; round 1 listed the same for main, T13).

### Verified
- **States, random:** 6,000 random walks (about 63,000 saves) through the real form code, both forms, all 8 fields, two week names, texts and deletes from another device, with an own judge that does not read the builder's states: 0 texts replaced before they were shown or without typing afterwards,
  0 typed words taken away, 0 users stuck, old-name records never changed. The same walks find the fault in the round 2 code in all four set-ups. Empty right-name records that bring back the old-name text are known limit 3 and were left out of the judgement.
- **States, two real devices:** the round 2 repros (now all correct, also with an old-version phone); a newer text between message and save, twice; typing without signal, then reconnect; two fields held at once; other text emptied, or the whole week deleted; slow server answer with a change in between;
  account switch while held, told and typed; week change with the form open; old-version phone writing under 2027-W00. No page error, nothing crosses accounts.
- **Giving way:** own words removed or put back bring the other text into the field, and no old or empty value is saved over it. Emptying or replacing on purpose afterwards works.
- **Earlier probes repeated:** p1, p4b and r1 give the results of round 2 (clock values aside), p2 too (one loop counter differs), r2 differs only in the five corrected cases, r4 only in the numbers of the History card.
  One click case in p4b (apostrophe and backslash) stops on an error of the probe itself, as it did in round 2, so it proves nothing.
- **TASK-112:** marker in all three numbers, and in the older `distMin`: 0 runs at start and in every tab and window (main 83 at start). Escaped once; ordinary text is not double-escaped.
- **DECISIONS #78:** the save rule and limits 6 and 7 match what was measured (r1 C, r2 R7).
- **Tests:** npm test 3,119 passed, 1 skipped, 0 failed. New specs 67 of 67. On the round 2 code 29 of the new cases fail and the 2 the builder named pass (the 2 reload cases were not rerun there). device-local-account-isolation and analytics-truth 41 passed, 3 failed, all three in ci-known-failures.json, which equals main.
  One test line changed: the marker now also fills the three numbers. Nothing weakened.
- **Release data:** pins recomputed and equal; count 1442 = 1410 + 32; www/ equal; rules, functions and workers equal main; lint 0 errors. Hosted CI 51643358760 read back: 16/16 on bb1432e.

### Not verified
Real accounts and live data, real phones (including what a phone does with the message when it is locked), the installed Android app, Safari, Firefox, screen readers. The full browser suite was not rerun here; that is the CI run.

**Gate: `approved` for both (red zone: stored keys and sync), held for the owner's merge.** Main is still a5634ee. Live main starts hiding the texts on 2026-12-25. Nothing was pushed, merged or deployed.

## TASK-122 — APPROVED, gate `done` (2026-12-25, head cd7744b, base b9aba54)
Independent review by one Claude account; the other built it. Own worktree, own forcing script (`rforce.cjs`) and own app faults. All counts below are this review's runs, except the CI run.
Evidence: `D:/ChronaSenseQualificationEvidence/20261225-task122-review/` (scripts, logs, npm.txt, ci-legacy.txt).
**No must-fix. No check is weaker in a way that matters. The three causes are right.**

### Should-fix (records only, not blocking; correct it when the record conflicts are resolved)
- **The time window is wrong.** CHANGELOG.md:8078 says the reflection-sheet test failed "after about 23:35 UTC", TASKS.md:5924 "from about 23:35 UTC to midnight". The run in that test is 60 minutes long,
  so it fails from about 23:00 UTC. The old test failed 4 of 4 at 23:05 and passed 2 of 2 at 22:50. The fix itself covers the whole hour.

### Notes
- tests/learning-my-day-focus.spec.js:181 (one-moment read): it looks once, in the first settled frame after each Tab. The old second step also looked a few milliseconds later, by chance. With an app that moves
  the covered row clear 300 ms late, and a save forced just after the keyboard lands, the old test failed 8 of 8 and the new one 6 of 8. The cases made for exactly that fault ("moves clear when a background save…", :765)
  fail 4 of 4, so the fault is still caught. An overlap that is there when the page has settled is always seen.
- tests/learning-my-day-focus.spec.js:592 "an error in place of the panel…" failed once in the full run here ("Execution context was destroyed", in `drain`), with the PC at about 99% load. It passed 5 of 5 again, 15 of 15 with its two
  siblings. TEST_REPORT.md:6417 records the same lost reply in this file before this task. The branch did not cause it and does not cure it.
- The fault in the app that the builder reports (a real press in Brain Dump can be lost) is real: 3 of 3 lost with a change from another device, 3 of 3 taken without. It needs its own task.

### Verified
| test | forced condition | base b9aba54 | cd7744b |
|---|---|---|---|
| reflection sheet, keyboard and mouse | 23:40 UTC | 6 of 6 failed | 30 of 30 passed |
| Brain Dump day picker | frames 250 ms late | 6 of 6 failed ("Added to your plan.") | 15 of 15 passed |
| keyboard position, PC, 100% | a save line exactly between "settled" and "measure" | 5 of 6 failed ("Do25 min", as in CI) | 15 of 15 passed |
| the same | the builder's random save | not run | 15 of 15 passed |
| Resume after an Exit (PC, phone) | 23:50 UTC | 4 of 4 failed | 10 of 10 passed |
| refused start, clock behind | 23:50 UTC | 2 of 2 failed | 5 of 5 passed (all five variants: 25 of 25) |
| four "status notice taller" cases | the app's save confirmed late | 1 of 40 failed | 40 of 40 passed |
- **Fixed noon hides no fault found.** The clock runs at normal speed, survives a reload and gives way to `page.clock`. A probe took a learning run over midnight (23:42 to 00:42): all 60 minutes were logged once, and after the sheet closed
  the keyboard was on My Day, in view, by keyboard and by mouse. My Day shows the new day, so the old test looked for a button that is rightly not there. No test in these files is about midnight.
- **"Pick a day" by a press covers more, not less.** Every later check is unchanged. The button is far from both "Add to plan" presses, which are at the very same spot, so the guard cannot swallow the second one. With the button broken the new
  test fails 3 of 3; the old one can pass.
- **Faults the builder did not use, all caught:** the page scrolls to the button after a click too (mouse case 3 of 3 failed); the button ends up partly above the screen (keyboard case 3 of 3); a chosen later day is replaced by today (3 of 3);
  the earliest day does not follow midnight (3 of 3); too little room kept for the Hide / Exit bar (3 of the 4 keyboard-position cases); Resume gives 4 minutes too many (PC and phone).
- **Nothing softened:** no assertion removed, no retry, skip, longer timeout or wider tolerance; same number of tests (35, 90, 46); `scripts/` and `.github/` unchanged. `quiet` stops only the app's own "Saving…" line, in the cases that add their own.
- **Full runs:** the three files 170 of 171, the one failure explained above. npm test 3,120: 3,119 passed, 1 skipped, 0 failed.
- **CI 51700043063:** attempt 1, exact commit cd7744b, 16 of 16 jobs. Reports read back: mandatory 905 of 905, wider suite 1,442, nothing outside the recorded baseline, the three files without a failure.
- **Merge into origin/main 5288b29:** conflicts only in CHANGELOG.md, TASKS.md, TEST_REPORT.md and planning/BUILD_QUEUE.md. On the merged code the three files pass, 171 of 171 (35, 90, 46).

### Not verified
The builder's near-midnight runs of the other specs, and the builder's own fault injections, were read but not repeated. A real wait until midnight, a real phone, Safari, Firefox. No CI run exists for the merged result.

**Gate: `done`.** Only tests and records change; no app code, nothing in the red zone, and it can be taken back in a minute. TASKS.md is left at `review` for whoever merges. Nothing was merged or deployed.

## TASK-109 with TASK-112 and TASK-113, combined — changes required, one small must-fix (2026-12-24, head 6fcd830)
Independent review of the merge by one Claude account; the other made it. Only the combination was reviewed: 945c95e (TASK-109) with bb1432e (TASK-113, TASK-112).
Evidence: `D:/ChronaSenseQualificationEvidence/20261224-review-tabs-combined/` (devices/, numbers/, specs-*, sheet-*).
**The merge itself is sound: nothing from either part was lost, and saving behaves as in the approved round 3. The must-fix comes from TASK-109 alone, was missed in its two reviews, and is worse than live main.**

### Must-fix
1. **Month view at 768 px with 200% text scrolls sideways, and "Later month" is off the screen.** tabs.css:116 (`.tb-when` puts Week/Month and the range side by side from 700 px, with a fixed 15rem first column).
   - Steps: browser font size 32 px (or root 200%), window 768 px, Week, Month. December 2026 is 46 px too wide, September 58 px. Without scrolling sideways the arrow cannot be reached.
   - Also 80 to 92 px at 700, 20 to 32 px at 820, and 10 px at 700 with 175%. No overflow at 900 and up, or at 150% and below. The Week view fits.
   - Main (b9aba54) fits in every one of these cases. 945c95e measures the same as the merge at 200%, so the merge did not cause it.
   - TASK-109 acceptance: "320, 360, 390, 768, 1280 px and 200% text: no sideways scroll, nothing cut off". The earlier review tried 200% only at 320 and 390 px.
   - Tried in a scratch page: `display: flex; flex-wrap: wrap`, with 20rem and 16rem as flex bases. No overflow in any size measured. Add 768 px with 200% text to the Month test. (`numbers/month-range.mjs`, `month-768-200.png`)

### Should-fix (does not block; same round if convenient)
- **A saved week the user opened and closed before stays shut when a message sends them there.** `tabRestoreFolds` (index.html:12558) puts the remembered state back over the `open` rule (index.html:14468).
  - Steps: open and close "This week" under Saved reviews and plans, type in a review field while another device saves the same field, leave the field. "Not saved ... Its text is below, in Saved reviews and plans", but the week is shut. The same for the plan, and for "another version is below".
  - The message, the note and the week's row are visible, one press opens it, and reloading the app forgets it. So nothing is hidden without a sign, but DECISIONS #78 says such a week is drawn open. No test covers it.
  - Idea: forget the remembered state of a week when it starts to hold another text.

### Nits
- Leaving a held review field with a press on another, lower saved week: that press is lost. "This week" opens above it during the press and moves it down (index.html:14468, c1-folds E). A second press works. Caused by the combination; TASK-109 alone keeps such a press.
- Comments still say "History" for that list (storage.js:737). No text the user sees does.
- At 320 px with 200% text the message stays small, because the toast does not follow the text size. Old, also on main.
- The nits and should-fix of the TASK-109 and TASK-113 reviews are still open.

### Verified
- **Both parents:** the automatic merge was made again and every hand resolution read. App code differs from it only in the release token, `formatWeekLabel` (TASK-109's format on TASK-113's week name), the dates above the forms, the wording, the saved weeks in folds and one style line. storage.js, insights.js and focus-wallet.js equal bb1432e. Every escape of TASK-112 is there or is done by TASK-109's code.
- **Weekly forms, two real devices** (real SDK and rules, emulator): r1, r2, r3, r5, r6, p1 and p2 save and hold the same as round 3, also beside a device on the old main. Two counters differ only because of timing. 16,000 random walks: 0 texts replaced unseen, 0 users stuck.
- **Open rule:** a week with two versions or a held text opens by itself, for review and plan, also when Trends is opened again; it folds when settled. Leaving a held field with one press on Save plan works.
- **Numbers:** 3,227 values against a5634ee: only the New Year week differs, as intended. 146,752 time displays equal. 60 views of the five tabs have the same HTML as 945c95e. Stored data equals main, except the plan's `_savedAt` that TASK-113 added.
- **Saved text as code:** 0 runs at start, in every tab and window (a5634ee: 79 at start). Nothing double-escaped.
- **Rendered:** Trends normal, with two versions and with a held message; the other four tabs with four kinds of accounts; 320, 390, 768 and 1280 px, each at 100% and 200%. The must-fix is the only fault measured.
- **Other screens** against b9aba54 at 390 and 1280: My Day, Brain Dump, Settings, log, review and Focus are pixel-equal. The edit dialog differs in 9 dimmed pixels behind it and the share text in its date, both known from TASK-109.
- **Keyboard:** same landings and visible ring as 945c95e once the page is still.
- **Tests:** npm test 3,119 passed, 1 skipped, 0 failed. Specs: 224 passed, 28 failed, all 28 on the known list, which equals main. In the adaptation only week-names.spec.js changed: new card selectors, date format and wording, plus added visibility checks and more sizes. Nothing dropped or weakened.
- **Release data:** pins recomputed and equal; WIDER_COUNT 1468 = 1375 + 26 + 67; one token; www/ equal; rules, functions and workers equal main; lint 0 errors. Hosted CI 51650385615 read back: 16/16 on 6fcd830.

### Not verified
Real accounts and live data, real phones and tablets, the installed Android app, Safari, Firefox, screen readers, the app's own web fonts (blocked here). The full browser suite was not rerun here; that is the CI run. The later candidate e5b8378 (with TASK-107) was not reviewed; its tabs.css still has the same rule.

**Gate:** not ready to release. After the fix: new pins, CI, and a recheck of this item only; then `approved`, held for the owner's merge (red zone: stored keys and sync). Nothing was pushed, merged or deployed.

---

## TASK-109 with TASK-112 and TASK-113, combined, recheck — `approved`, held for the owner's merge (2026-12-24, head 2850683, main b9aba54 merged in)
Independent recheck by one Claude account; the other made the change. Reviewed: `git diff fc208d2 2850683` only. Made-up data, stubbed Firebase or the local emulator.
Evidence and probes: `D:/ChronaSenseQualificationEvidence/20261224-review-tabs-combined-r2/`.

**Verdict: the must-fix and the should-fix are closed. No new must-fix. Nothing that is saved changed.**

### The items
- **Must-fix closed (tabs.css:116).** 12 months and 53 weeks at 320, 360, 390, 699, 700, 701, 768, 820, 900, 1024 and 1280 px, each with 100, 150, 175 and 200% text, by page size and by the browser's own font setting: no sideways
  scroll, both arrows on screen, uncovered and at least 44 px, order Week, Month, earlier, later. The same probe finds the old fault on 6fcd830 at 700 to 820 px. At large text the range has its own row.
- **100% text: nothing moved.** 364 full-page pictures of the five tabs (full and empty account, seven widths, 12 months, 4 weeks) against 6fcd830. All equal except two of the Career project form, where the page was still scrolling;
  taken again after it stopped, all 42 Learning, Career and form pictures are equal. A pair was retried until equal, because 6fcd830 against itself also differs now and then for a moment.
- **Should-fix closed (index.html:12564, 14395, 14409).** A closed week opens with the "Not saved" message (review and plan) and when the note first says that something is not saved or another version exists. Closed again, it stayed closed through
  saving the plan, leaving and opening Trends, 20 redraws and an unrelated change from another device; the next message opens it. While typing: focus, caret and scroll position stay. Mouse or touch press on that closed week while leaving
  the held field: it ends open with the other text visible, and a second press closes it. Keyboard only works too.
- **Saving is untouched.** The same random walk on 6fcd830 and 2850683, with presses on saved weeks mixed in: 2,800 walks each, 64,804 steps, the same stored text, form, note and message at every step; 0 texts replaced unseen, 0 users stuck.
  Two-device probes (real SDK and rules, emulator) p1, p2, p4b, r1 to r7: the same results as last round apart from clock times and counters. One old-version timing case differed once and not in three repeats; two cases failed once because the
  emulator stopped answering, and passed when run again.

### Nits (may wait)
1. As before and noted by the builder: a press on another, lower saved week is lost while the held week opens above it. This now also happens when the held week had been closed; before this fix that press worked. A second press works.
2. A week with two versions that the user closed opens once more after a held text in it is settled, because the note then says "another version is below" again.
3. The older open nits of the three tasks stay open.

### Hosted CI
51674041587 read back: 16/16 on 2850683, attempt 2. Attempt 1 failed only `learning-my-day-focus.spec.js:227` (PC, 100% text): "Do 25 min" was under the status notice or the Hide / Exit bar. **This branch is very unlikely to be the cause.**
- Against b9aba54 it adds no key or focus listener and does not touch focus-mode.js, learning-ui.css or the status notice; tabs.css is limited to the five tabs. All 103 elements of the Focus screen and the notice have the same size, place and
  styles in both builds, except the name of the randomly chosen music track.
- The test passed 20 of 20 on each build, and 7 of 7 on each with the browser slowed 4 times. At 8 times, 2 of 6 runs here and 0 of 6 on main hit the 30-second test limit, not this check. I could not reproduce the CI failure on either build.
- TEST_REPORT "TASK-098" already records this test as load-sensitive (2 of 20 on older code).

### Also checked
- npm test: 3,120 tests, 3,119 passed, 1 skipped, 0 failed. tabs-look, week-names, start-saved-text, my-day-saved-text: 101 of 101. Lint 0 errors.
- The diff holds only the fixes, tests, pins and records; storage.js is one comment. Pins recomputed and equal; WIDER_COUNT 1476 = 1468 + 8 new cases; www/ equal; one token; scripts (known failures), rules, functions and workers equal main. The
  test files only gained cases.

### Not verified
Real accounts and live data, real phones and tablets, the installed Android app, Safari, Firefox, screen readers, the app's own web fonts (blocked here; with a much wider test font "November 2026" is cut slightly at 320 px and 200%, a size this fix
does not touch). The full browser suite was not rerun here; that is the CI run. The later release candidate with other tasks was not reviewed.

**Gate: `approved`**, held for the owner's merge (red zone: stored keys and sync; `main` is production). TASKS.md already says so, with all boxes ticked. If main moves, recompute pins and counts. Nothing was pushed, merged or deployed.

## TASK-107 with the five tabs, second merge — `approved`, HELD FOR THE OWNER (2026-12-24, head 4608249; same code as release candidate 5288b29)
Reviewer: a different Claude account than the one that made the merge. Reviewed: the merge of e5b8378 and 2850683 only; both were approved before. Evidence, probes and output: `D:/ChronaSenseQualificationEvidence/20261224-review-streak-combined-r2/`. Synthetic data only.

No must-fix. Nothing from either side was lost or added.

### The merge
- App files: e5b8378..4608249 equals 6fcd830..2850683 line for line, and 2850683..4608249 equals 6fcd830..e5b8378 apart from CI counts, pins and their comments. No conflict in app code.
- Web tree, bundle tree and rules pins recomputed: equal. Count 1,497 = 1,489 + 8, and CI ran 1,497. One token, 20261224-tabs-streak. www/ mirrors, rules and shared copies in order. The known-failures file equals b9aba54.
- No test dropped or weakened: each test file equals the side that changed it last.
- 5288b29 contains 4608249 and main b3c8cf0. Against 4608249 it changes only REVIEW.md and TASKS.md (TASK-107 and TASK-109 to `done`).

### Tests
- npm test: 3,170 tests, 3,169 passed, 0 failed, 1 skipped. Lint 0 errors.
- Browser specs of TASK-107, 109, 112, 113 and the partner, plan, Learning and Career specs: 347 cases, 322 passed. The 25 failures are all in learning-plan-ui.spec.js and all in the known-failures list. planning-numbers 21, tabs-look 31, week-names 62, my-day-saved-text 6 and start-saved-text 2: all passed.
- Hosted CI 51682374676: 16 of 16 on 4608249 on attempt 2. In attempt 1 exactly three cases failed outside the known list: focus-my-day-controls.spec.js:709 (two) and brain-dump-organised.spec.js:634 (one).
- focus-my-day-controls.spec.js:709 passes 4 of 4 here and 4 of 4 on b9aba54 at 01:14 UTC. The failure before midnight UTC was not repeated here.

### Behaviour and pictures, repeated on this code
- Full-storage sharing probes, new device, account switch, loops, weekly text with full storage, and the marker test: the same results as the approved e5b8378 record, apart from clock times, line numbers, which key hit the full storage first, and one number that was still empty in the older run. The marker ran 0 times; the control ran.
- Two-device weekly probes p1, p2, p4b, r1 to r7 and the random walks: the same results as the record; 0 violations in 16,000 walks. One step of p4b (X3) stops on an error in the probe itself, as in both earlier rounds.
- My Day with the streak card, partner card and Settings at 390, 768 and 1280 px, 100% and 200% text: the streak card never sticks out. Where My Day (28 px) or Settings (182 px) is wider than the screen at 390 px and 200%, it is so by the same amount without TASK-107.
- Week, Month, Trends, Life, Learning, Career and Brain Dump: 42 of 42 pictures, layouts and texts identical to 2850683.
- Month and Week range, 12 months and 53 weeks, 11 widths, 4 text sizes: no fault with normal fonts. The same probe finds the old fault on e5b8378 (6 cases).

### brain-dump-organised.spec.js:634
- As unreliable on both: 6 of 10 failed here, 6 of 10 on b9aba54, run side by side. The Brain Dump code is the same.
- Cause, traced: the double-tap guard (brain-dump-ui.js:502). The test presses "Add to plan" where it pressed for the previous item, less than 350 ms after the list was redrawn. Ignored at 265 ms, counted at 360 ms; with a 600 ms pause it counts.
- **A real press can be ignored too**, on live main as well. All of this must be true: mouse or touch; within 24 px of the last press that counted; now on a different button; and less than 350 ms after something in the list visibly changed. The last press never expires, so a change from another device or a finished save can start those 350 ms much later.
  Reproduced on both builds: "Do today" on One, 3 s pause, another device changes the text of Three, a press on Two at the same spot 20 or 150 ms later is ignored without a message. At 500 ms it counts.
- Harm: small. Nothing is lost or saved wrongly, and a second press works. The keyboard is not affected. The exact steps of the test do not happen by mouse, because opening the second day picker needs a press elsewhere.

### Nits (all older than this merge, none blocks)
1. The guard above: let the last press expire, or say that the press was ignored.
2. Two unreliable tests need a test-only fix: :634 (wait for `settle` before the last press) and focus-my-day-controls.spec.js:709 (fixed clock). Until then CI can fail again without a fault in the app.
3. The nits of the e5b8378 and 2850683 reviews stay open.

### Not verified
A real phone, the Android app, other browsers, a screen reader, real accounts, the live database, the real completion server; household-my-day.spec.js (needs the Meal Prep emulators). The full browser suite was not rerun here; that is the CI run. Hosted CI of 5288b29 was not read.

Gate: `approved`, held. It touches sync and what the partner sees. Nothing was pushed, merged or deployed.

## TASK-115, the app opens faster and stops freezing — `approved`, HELD FOR THE OWNER (2026-12-25, head 5036b29, base 4e8662b)
Reviewer: a different agent than the builder. Synthetic data and the emulator only. Evidence, probes and output: `D:/ChronaSenseQualificationEvidence/20261225-task115-review/`.

No must-fix. Nothing found that loses, doubles or hides logged time.

### Should-fix (none blocks)
1. `tests/accounting-staged-effects.spec.js:103` ("O1 recovery expiry ...; ACK before choice true") depends on speed. On this busy computer it failed 8 of 8 on the branch and 4 of 8 on the base.
   Cause: the test moves the clock past the 30-minute ping while the 1-second ticker (index.html:2772) runs. If one tick comes before the test stops the ticker, a ping that is due is sent. That code is unchanged. With the ticker held, both builds
   keep the block start (2 of 2 each); with the ticker let run, both ping (2 of 2 each). Hosted CI passed it. The faster build seems to hit it more often, so CI can fail on it without a fault in the app. Hold the ticker in the test.
2. `accounting-idle-read.test.js`: two protections of A have no test. Both mistakes survived the unit tests:
   - accounting-command.js:1493-1494, slots looked at before the record (DECISIONS #80 calls this order essential): swapping the lines. In my probe that doubles the questions that miss a Stop, 6 to 12 of 400.
   - accounting-command.js:1498, only the text that load() accepted is remembered: `idleRaw.set(owner, raw)`.
   Both need another tab to write between two reads of one question. The code itself is right.

### Nits
1. DECISIONS #80 is also used by TASK-118. Give one of them another number (also in CODEMAP.md).
2. index.html:4565 needs the new accounting-command.js. `coordinator.waitingSnapshot ? ... : coordinator.snapshot()` would keep logging working with an old cached file. See A below for what happens now.

### A, accounting reads
- Commands wait in three places: page-held captures, intake slots, the queue. All three are asked on every call; the memory is per account and compares the whole text. No other place found. Hard Rules 4 to 8: the code they protect is not in the diff.
- Probe: after every storage write of the existing accounting tests, the page itself and a second page asked, and each answer was compared with a full read. Unit tests 15,360 answers, 0 wrong. Real pages (452 pages: two tabs, reloads, offline, full storage,
  account switches, long timer, held commands, rollback) 139,052 answers, 0 wrong. The trial merge with TASK-120: 19,844 answers, 0 wrong.
- Another tab writing between two reads of one question (400 cases): branch and base each miss the Stop in 6, and both are right at the next question. The branch refuses to answer in 12, the base in 8. Artificial; I did not see it in a real browser.
- The mixed-build specs with older version 7e86d4a pass.
- **Old cached accounting-command.js beside the new page**: Start and Stop are refused with "Stored time needs recovery. Its original data is retained; logging is paused". After the right file loaded, the 20-minute session was logged once with 20 minutes, for a timer
  started online and one started offline. No time lost, but no logging until then. The new token on that file makes this unlikely.

### B, "clear a day"
The real renderSettings() and getDateInTZ() of both builds, random entries around midnight, two clock changes and year end, 8 time zones: 320 lists, 0 different. 867 options: each count is exactly what Clear deletes. The deleting code is unchanged.
The list goes by calendar day, before and now; the work-day boundary plays no part in it.

### C, first plan download
3,000 random downloads, old against new (bad records, full storage, failing subscribers and redraws, account switch, a change during the download): stored text, what subscribers hear, results and history flags are the same in all.
Redraws 19,722 to 5,504; the last redraw always saw the final state. Only `kind` is used by the app's redraw. The partner's data is published from that same redraw, once instead of per day. Planning-numbers and partner specs pass.

### My deliberate mistakes
21 in A, B and C: 16 caught, 5 survived. Two are should-fix 2. The other three change nothing the app can show.

### Speed
Computer 100 % busy during all runs, so only direction and rough size count. Builds alternating.
- Reopen, PC, 4 runs each: usable 5,427 to 3,129 ms (-42 %), longest freeze 3,357 to 1,453 ms (-57 %). The ranges do not overlap.
- Mark done, slowed phone: 6,636 (1 run; in the other 2 the click was not answered within 8 s) to 1,770 ms (3 runs, 615 to 3,421). Direction only.
- Calls in one reopen: getDateInTZ 548,338 to 85,340.
- This supports the builder's claims in direction and size. The exact milliseconds, Settings opening and the first sign-in were not measured again.

### Tests
- npm test: 3,186 tests, 3,185 passed, 0 failed, 1 skipped. Lint 0 errors; www, functions/shared and rules checks pass.
- Hosted CI 51730687010 on 5036b29: 16 of 16, checked with gh. It also checks the web and bundle pins and the counts 905 and 1,502.
- Browser, accounting, My Day, calendar-plan, partner, planning and smoke specs, 1,124 cases: 1,086 passed, 38 failed. 32 of these are in the known-failures list. The other 6:
  - extension-mv3 "actual MV3 stop" (2): a missing test-results folder here; 2 of 2 pass with it.
  - "O1 recovery expiry" (1): should-fix 1.
  - stale-command "already inside the confirmed parent" and my-day-timeline "selected Sep 25" (2): each passed when repeated alone, once.
  - undo-refusal-retry "while a Ping is in flight" (1): the 30-second limit on a busy computer; side by side 2 of 10 fail here, 7 of 10 on the base.
- The probe copy had 303 passed and 11 failed. One is the test that counts parses (the probe parses too). Of the rest, 5 stale-command cases were repeated on the branch itself and pass, and so does the account-successors case; the other 4 passed in the run above.
- Known-failures list unchanged. No test weakened or removed. One token, 20261225-task115; the shipped one is retired. www/ mirrors equal.

### Trial merges (git merge-tree only)
- origin/main 7cea182: clean.
- TASK-118 786d157, TASK-123 d3248d4, TASK-120 6bf62bd: conflicts in ci.yml, CHANGELOG, DECISIONS, TEST_REPORT, index.html and its www/ copy; with 123 and 120 also package.json and personal-day-boundary-web-runtime.test.js. In index.html every conflict is only the release token.
  package.json: keep the added tests of both sides. Token, counts and pins must be made new.
- TASK-120 in accounting-command.js: merges without conflict, and no logic conflict found. It adds no new place where a command waits. On the merged tree the accounting unit tests gave 220 of 223; the 3 failures read an old commit with git, which that copy does not have.

### Not verified
tests/household-my-day.spec.js (needs the Meal Prep emulators), a real phone, the Android app, other browsers, real accounts, the live database, exact speed on a calm computer.

Gate: `approved`, held for the owner, because it touches accounting reads and plan sync. Nothing was merged or deployed.

## TASK-116, My Day in the morning — CHANGES REQUIRED, one must-fix (2026-12-25, head 18c5fa9, base fae0a7f / live 50cf576)

Independent review by Claude (not the builder), with rendered UI QA. Made-up data and emulators only. No app code changed.

The record is right and nothing is lost or shown to another account. The screen matches the approved picture. One message covers another in the exact morning flow this task is for.

### Must-fix
1. **After a tick, "Added to today · <name>" cannot be read.** `planning-continuity.css:205` (`.pc-completion-toast`, z-index 1200, bottom 84px) stands on the place of `.toast` (`style.css:523`, z-index 999).
   This change moved the completion message out of the closed tools (`noticeHost()`, `planning-continuity-ui.js:94`), so the two now meet on My Day.
   - Online: tick one of yesterday's tasks, then add a task (or press "Add to today") within 8 seconds. "Completion saved · Undo" lies over the middle of the new message.
   - Offline: "Still checking completion" stays until the server answers, also after a reopen. It covers every short message on My Day for that whole time, not only this one.
   - Measured at 390 px: short message 713 to 768, completion message 714 to 760. Pictures: r-390-added.png, r-320-added.png, offline-tick-then-add.png.
   - It breaks the acceptance point "After Add: 'Added to today' with the task's name".
   - Fix: the two messages never share a place, at 320 to 1280 px and with 200% text. Test: tick, add at once, read the whole message; the same offline. TASK-120 has a third message at the bottom (see Trial merges).

### Should-fix
1. **My Day goes blank for 3 seconds on every return while the plans are not loaded.** `household-my-day.css:63`: the 3 seconds start again each time the tab is shown. Store that never answers, Week and back, twice: 3,043 and 3,012 ms.
   Log past time and Quick capture are gone meanwhile; on live they are there at once. Hold back once per start.
2. **Four safeguards work but no test guards them.** Each was removed in a copy and all 27 new cases still passed:
   - the 3-second reveal (without it My Day stays hidden for good). `tests/my-day-morning.spec.js:403` sets the class by hand, so the test does not prove the reveal. Hold back `calendarPlanAuthority` instead, as probe H1 does.
   - clearing the open form on an account change, `planning-continuity-ui.js` `render()`. Without it the text account A typed shows for account B (probe H2).
   - a running timer that stays visible while the cards are held back (Hard Rule 8).
   - a priority whose time runs past midnight, in `refreshUnfinished()` of `daily-command-center.js`.
3. **A form left open over midnight refuses the add.** `planning-continuity-ui.js:1321` keeps the old day. The heading says "Add a task for today", the day is folded away, and the answer is "Past My Days are history. Reschedule unfinished work from Unfinished instead."
   The text is kept, but pressing Add again is refused again. Opened from here, it should follow today. The older form has the same rule, but shows its date.
4. **Offline, a ticked row grows and the rows below move 37 px** (886 to 923 at 390 px), under the finger that ticks the next one. Only the saved case was fixed.

### Nits
- Escape does not close the add form (as on live). Cancel and ✕ do, and focus returns to the button.
- With 200% text at 320 x 640 the Add button is below the bottom bar until you scroll. The acceptance point is for normal text.
- At 1280 px "Brain Dump" stands alone on a second row of the toolbar.

### Checked and good
- Rendered at 320, 360, 390, 768 and 1280 px, and at 320 and 390 px with 200% text: no control under 44 px, no text under 12 px, contrast at least 4.5:1, nothing cut, no sideways scroll in the new parts. Phone sizes by touch, wide sizes by mouse.
- Keyboard: order is add, then per row tick, name, "Add to today", menu. Adding, ticking and Undo work by keyboard.
- Add is 2 taps plus typing. The whole form is above the bar at 320, 360 and 390 px. Typed text and the caret survive a redraw every 60 ms.
- Hold-back: nothing is hidden for good and no wrong "0" shows. With a database that is silent on reopen, the cards and the running timer were there in the first sample. Completion server silent: all tasks are shown.
- Account A to B, back, and signed out: no text of A was seen in any frame after the switch.
- Dates: 23:58 to 00:03, before and after noon, Los Angeles and Auckland time, and a work day that starts at 18:00 (02:00, 18:30, New Year). The card always used the app's own previous day.
- Record: the same tick in the card and in Unfinished on live 50cf576 gave equal records, streak and percentages at 08:00 and 13:00 (random ids and their hash left out). Double tap and two devices at once: one record, one operation. Card and Unfinished follow each other, also for Undo.
- Work per plan redraw against live: 18 JSON reads and 11,808 bytes in both; small storage lookups 1,036 against 996; changed page parts 84 against 96. No extra full read.
- Layout shift while loading, live to here: phone 0.23-0.52 to 0.23; 1280 px 0.11-0.28 to 0.10-0.11.
- Reachability: every tool is where it was or nearer. The partner card is unchanged.

### Tests
- npm test: 116 commands, 3,186 tests, 3,185 passed, 0 failed, 1 skipped (run in three groups).
- my-day-morning, daily-command-center, planning-continuity (2 files), unfinished-ux: 124 cases, 121 passed. The 3 failures are on the known list.
- partner-plan (2), my-day (5), planning-numbers, task-completion, focus-my-day-controls, calendar-day-extended: 199 cases, 198 passed. One ran out of its 30 seconds on a full computer; alone it passes 3 of 3.
- household-my-day with the Meal Prep emulators: 21 of 21. A first run stopped in its 30-second preparation, on a full computer.
- The three adapted cases are not weaker: they check the same tasks in the new card. No case was removed.
- 16 own mutants: 9 caught, 7 not. Four are should-fix 2. One changes nothing, and two are second lines of defence.
- Web and bundle pins recomputed and equal. www/ is identical. One token, the shipped one is retired. Lint clean. The count 1,529 was not recounted by itself; hosted CI 51774047283 checks it (result taken from CI.txt).

### Trial merges (git merge-tree only)
- 1a4d2bf (privacy) and dc6e98b (full storage), the same for both: conflicts in ci.yml, CHANGELOG, TEST_REPORT, index.html, its www/ copy and personal-day-boundary-web-runtime.test.js. In index.html only the release token.
  Token, counts and pins must be made new. The retired tokens of both sides must be kept.
- With the conflicts taken from this side, the 27 cases of my-day-morning pass on both merged trees. The specs of the other branches were not run there.
- Logic, privacy: none found. Its new sentence points to the closed tools "below", which is still true.
- Logic, full storage: its lasting message also stands at the bottom, and it moves only `.toast` away. The completion message can meet it: solve it with the must-fix. On a full device the plans can stay "loading", so should-fix 1 shows more often there. Both read from the code, not run.

### Not verified
A real phone, the Android app, a screen reader, other browsers, real accounts, the real completion server, exact speed on a calm computer.

Evidence: D:/ChronaSenseQualificationEvidence/20261225-task116-review/ (pictures, probes.spec.js, logs/).
Gate once the must-fix is in: `approved`, held for the owner. Nothing was merged or deployed.

## TASK-116, My Day in the morning, round 2 — APPROVED (2026-12-25, head 1d6f153, round 1 18c5fa9, live 50cf576)

Independent recheck by Claude (not the builder), in the rendered app. Made-up data and local emulators only. No app code changed.

The must-fix and the four should-fixes are done. Records and numbers are the same as on live. One should-fix is left: it is old behaviour, but the new smoke test describes it wrongly.

### Must-fix
None.

### Should-fix
1. **In real airplane mode a tick says "Not saved · SOURCE_UNAVAILABLE", not "Check again".** `planning-continuity-ui.js:728`, from `task-completion-sync.js` `complete()`.
   When the phone knows it is offline, the tick is refused at once. "Check again" comes only when the request was sent and no answer came. Nothing is lost: the box is open again and no record is written.
   - Live 50cf576 says the same words, but there they came from the closed tools. This task puts them in plain sight on My Day.
   - `SMOKETEST.md` 12a ("Airplane mode, tick one → "Check again" …") cannot pass as written. The new tests only break the request; none sets the browser offline.
   - Repro: 390 px, `context.setOffline(true)`, tick "Buy groceries". Picture: round2/airplane-new.png.
   - Fix: plain words, for example "Not saved: you are offline. Tick it again when you are connected.", a test with `setOffline`, and the smoke line. Do it before the owner walks through the smoke test.

### Nits
- "Still checking" does not go by itself when the connection is back. It goes 8 seconds after a press on "Check again" or "Check status" is answered. Same logic as live. Those two buttons do the same thing under two names.
- 320 x 640: with "Saving…" and "Still checking" both at the bottom, most of the Add button is behind them (button 410 to 454, messages from 423). It scrolls free, and Enter adds. With one of the two messages it is free.
- After a time zone change with the plan still in the old zone, the day can count as over. The form then says "press Add again", and that is refused again. Live refuses it too; only the promise is new (`planning-continuity-ui.js:435`).
- Log past time opened over a lasting message: the message lies over part of three category tiles. Each can still be tapped. Better than live, where it covers more of them.
- On other tabs at 320 px a short message overlaps the top 8 px of the bottom bar. The same on live.

### The eight points
1. Messages: at 320, 390 and 1280 px, and 320 and 390 px with 200% text, online and offline. Plain, with Undo, with two actions, two in a row, and with the saving and offline notices also shown: no two messages meet, none leaves the screen.
   At 1280 px, 200% text was checked by the builder's test only, which passes here. Undo stays 48 x 44 px and can be pressed. Focus, learning Focus, the row menu and the full Unfinished list are good.
   With the lasting offline message, every control of My Day (34, and 71 with the tools open) can be scrolled free at 320, 390 and 1280 px and at 320 px with 200% text. By Tab, 30 stops at each size: none was behind it.
2. Hold-back: once per start. Plans after 1.5 s show at once; plans that never come show the cards after 3 s with "Loading your plan…" and no "0". Week and back, and another account, hide nothing again. The running timer stays visible (test and mutant).
3. Safeguards: each of the four was removed in a copy and 8 matching cases were run: only its own test failed. Four more mutants (hold on every return, the two midnight rules, the place of the short message) were caught too.
4. Midnight: typed text, typed time, a chosen date, Today and Tomorrow, the older "+ Add", three presses at once with and without a redraw, and a work day that starts at 18:00 (17:50, 18:05, 00:05). Always one task, on the day the form shows.
5. Offline tick (request lost): rows do not move. "Check again" is 47 px high or more. It saved one record with one operation. The two changed expectations are right: the first looks for the new words in the card, and the message is still checked for "Still checking".
6. "Done <date>" is only on the finished row in the card. The Completed list still says "Completed", and its tests pass. Same date, not less clear.
7. Records: two ticks and an Undo at 08:00 and 13:00, on live and here: stored records and plans equal (random ids and their hash left out). Numbers, streak and percentages are equal once they have settled, about 1 to 1.6 s after a tick on both sides.
8. Release records: web, bundle and rules pins recomputed and equal. www/ identical. One token, never shipped. No addition to the known-failures list, no weakened test. my-day-morning lists 49 cases (27 + 22 = the step from 1,529 to 1,551).

### Tests
- npm test: 116 commands, 3,186 tests, 3,185 passed, 0 failed, 1 skipped.
- my-day-morning, planning-continuity (2 files), daily-command-center, unfinished-ux: 146 cases, 143 passed. The 3 failures are in daily-command-center, are on the known list, and fail the same way alone here and alone on 50cf576.
- my-day (5 files), partner-plan (2), planning-numbers, task-completion, focus-my-day-controls, learning-my-day-focus, calendar-day-extended, tabs-look, accounting-status-passthrough: 282 of 282.
- household-my-day with the Meal Prep emulators: 21 of 21. A first start was refused because another run held the port.
- ESLint on the changed files: clean. Hosted CI 51788866482, 16 of 16: taken from the coordinator, not checked here.

### Not verified
A real phone, the Android app, a screen reader, other browsers, real accounts, the real completion server, the merges with TASK-118 and TASK-120 after this round.

Evidence: D:/ChronaSenseQualificationEvidence/20261225-task116-review/round2/ (probes, pictures, logs/).
Gate: `approved`, held for the owner, because it touches plan and completion screens. Nothing was merged to main or deployed.

## TASK-118 - Settings says truthfully what your partner can see — CHANGES REQUIRED (2026-12-25, head e078a52)
Reviewer: a different Claude account than the builder. Base d22adf7 (app files as on main 5288b29). Evidence, probes, output and pictures: `D:/ChronaSenseQualificationEvidence/20261225-task118-review/`. Synthetic people, RTDB emulator, real rules.

The list itself is right, and what is sent did not change. But in four situations the card says less is shared than the partner can really read. For a privacy text that is a blocker. No data is lost and nothing extra is sent.

### Must fix
1. **HIGH: "Nothing is shared until then" while the partner still reads everything** (index.html:15629, 15636). "Not connected" is read only from this device (`ta3-partner-uid`), not from the server. Seen twice, with the full task list
   readable by the partner's account each time:
   - Remove pressed while offline (p-offline.txt A1, shots/A1-remove-offline.png). True again once the device is online; if the app is closed before that, the removal is lost.
   - A new device whose server answer has not come (B1). It also lists 7 lines instead of 10 and says "Not shared: the rest of your task list".
   Smallest fix: say it only after the server has confirmed that the own `partnerUid` is empty, asked the same way as `/shared` (cancel, then get). Until then: "Checking. If you have a partner, they may still see your day." Do not say "Not shared: the rest of your task list" then.
2. **HIGH: an old OFF answer is shown as "now"** (index.html:15618, 15630). Once `_partnerSees` is known it stays known. Device A saw OFF and went offline; device B turned ON; Settings opened on A shows the OFF list without any note, also after
   7 s, while the partner has the full list (C3).
   Smallest fix: when the question gets no answer, or the device is offline, treat a remembered OFF as not known, so the existing "Checking. … may also see …" appears. A remembered ON may stay: it says too much, never too little.
3. **HIGH: "Saved. This list is up to date." when the choice is not saved and the list is old** (index.html:15621-15622, 15639). "Saved" looks only at `/shared`, not at the saved setting, and the question stops after the first matching answer.
   With an activity called "Email / admin" (the older bug below) on two devices: A turns OFF; the next change on A sends the OFF record; A says "Saved." although the setting online is still ON. Then B changes a task and the partner has the full list again,
   while A, still open, says "Saved. This list is up to date." with the OFF list (N2, N3, shots/N3-saved-but-full-list.png). After a reload of A the same happens without the word "Saved" (N5, N6). Opening Settings again shows the truth (N4).
   One device is enough too: the real server refresh that follows a plan change by the assistant (functions/src/partner-plan-update.js) reads the saved setting and sent the full list again; 7 s later the open card still said "Saved." (p-server.txt).
   Without the name bug I could not produce this: a second device that still had ON in memory did not send the list again (p-stale.txt).
   Smallest fix: (a) say "Saved" only if `rooms/<own>/settings/partnerShareDailyTasks` online equals the tick, otherwise "Your choice is not saved online yet. Your full list may be shared again."; (b) while the card is on the screen, listen to the own
   `/shared` and ask again when it changes.
4. **MEDIUM: "Not shared" is too absolute** (index.html:15647).
   - OFF: "the rest of your task list" is not shared, but as soon as time is logged on such a task its name is in the timeline the partner reads (p-private.txt P1).
   - ON: "your Brain Dump" is not shared, but after "Do today" the text of the note is in the shared task list (p-dump.txt). With OFF it is not sent, unless it becomes a priority or time is logged on it.
   Smallest fix, one sentence after the list: "A task you log time on, or a Brain Dump note you turn into a task, can show up above."
   Each of the four needs a test that compares the card with what the partner's account reads.

### Low, no need to wait
5. Length: 623 px with OFF and 797 px with ON at 390 px wide, 894 px with ON at 320 px. Readable, in plain words, but ON fills a phone screen. Shorter and still true: one timeline line ("Today's timeline: what you did and when, its category, recorded
   computer time, apps and websites, template blocks and empty times") and one priority line ("Your top 3 priorities today and tomorrow, with times; if today's are started or finished; and if tomorrow is planned"). That gives 4 lines with OFF and 7 with ON.
6. "Remove" has no object in its accessible name; "Remove partner" is clearer (older than this task).

### The questions of the brief
- **What the partner can read.** Rules: only `/public` and `/shared` of a partner linked on both sides, and the pair record (two account ids, accepted, time). Nothing else, and no path from older versions. Every field in `/public` and `/shared` has a true line,
  OFF and ON. After OFF the full list, yesterday's list, the numbers and `planUpdate` are gone from the record. Notes, project, client, rate and reflections were never in it.
- **Text that names more than is visible** (planning numbers on a new device; connected on one side only): acceptable. It errs on the safe side and corrects itself.
- **Technical data without a line** (task ids that can hold a creation time, and `bdp1|` ids that show the task came from Brain Dump; account ids; format number): acceptable. No screen shows them, they hold no private text, and naming them would make the card
  harder to understand. DECISIONS #80 lists them; add the `bdp1|` ids there.
- **Sent data.** Read from the WebSocket on both trees, OFF, ON, OFF, ON, OFF, afternoon and empty morning, with and without planning numbers: 20 of 20 steps identical byte for byte, settings writes included. New traffic: one read and one cancel that changes nothing.
  storage.js, the models, the rules and the functions are unchanged.
- **Guard test.** Fails for a new top-level field in `/shared`, a new field in `/public`, a new field in a timeline row, a new planning number, a removed OFF line and a removed ON line. The unchanged copy passes.
- **Other states.** Right: invitation pending, accepted here only, both sides, partner name missing, tick changed offline, change on another device while online (0.2 s), signed out (card hidden). Account switch while offline: names too much, never too little; the harness keeps the
  first person's token, so the end state is not proven. Refused writes: covered by the builder's spec, which passes here.
- **Rendered UI**, 320, 360, 390, 768, 1280 px at 100% and 200%, OFF and ON: nothing sticks out of the card, lowest contrast 5.99:1, smallest text 13 px, smallest target 44 px, clear focus mark, Tab and Space work, names and status are right. Dark only. At 320 px Settings
  scrolls sideways by 25 px; the same on base, from other buttons.
- **Merge** (`git merge-tree`). main 7cea182 (moved during this review, TASK-122: tests and records only): no conflict. task-115-speed-build 3594ac5: ci.yml, DECISIONS.md, index.html, www/index.html. task-120-full-storage 6bfabec: the same four, CHANGELOG.md and TEST_REPORT.md. Recompute pins and counts then.

### Older bug, confirmed on base d22adf7 (TASK-123, not fixed here)
Cause: `settings.activityColors` (index.html:8264, 8270) uses the activity name as a database key, and `pushSettings()` (storage.js:1098) sends the whole settings object. Firebase refuses keys with `.` `#` `$` `/` `[` `]` and throws. Names with each of them were tried on base (p-base-names.txt); one such name on the timeline is enough.
- The settings save of that device then fails every time. Hit: the sharing tick, everything saved with the Settings form (interval, time zone, goals and so on), and sleep setup, where the window also stays open (read, not run). `syncSettings()` (storage.js:1061) fails at each start without a message.
  `settings.learnedEnergy` (index.html:6592) has the same fault for waste names (read). Day templates have their own path and are not hit.
- The card is true directly after the failed tick ("Your choice is not online yet", full list). It is not true in the cases of must-fix 3.

### Tests
- npm test: 3,170 tests, 3,169 passed, 1 skipped, 0 failed. Lint 0 errors. www/ copies equal.
- partner-sharing-text 9 of 9. partner-plan-after-midnight, partner-plan-empty-day and planning-numbers 44 of 44. household-my-day 21 of 21 (Meal Prep emulators). partner-view, mobile navigation,
  pairing, shared accountability and start-saved-text 31 of 31. A first run of those last five failed at page start because I started it from the wrong folder; it is no result.
- Hosted CI 51713740475: 16 of 16 on e078a52. scripts/ci-known-failures.json unchanged.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader by ear, real accounts, the live database, the real assistant server. Pins were not recomputed here; the CI job that checks them passed.

Gate after the fixes: `approved` = held for the owner (privacy). TASKS.md is not changed here: set TASK-118 back to `status: codex`, or to its builder. Nothing was merged or deployed.

## TASK-118 round 2 - Settings says truthfully what your partner can see — APPROVED (2026-12-25, head 786d157)
Reviewer: a different Claude account than the builder. Diff e078a52..786d157. Evidence, probes, output and pictures: `D:/ChronaSenseQualificationEvidence/20261225-task118-review/round2/`. Synthetic people, RTDB emulator, real rules.

All six points of round 1 are fixed. I found one state in which the card can still say less than the partner reads: the stated limit (S1). It is narrow, recorded in DECISIONS #80 (known limit 4), and acceptable.
**Gate: `approved`, held for the owner** (privacy). Nothing was merged or deployed.

### Must fix
None.

### Should fix (not needed before the merge)
- **S1. The stated limit has no upper time** (index.html:15601-15635, 15641). When the connection dies without any sign and the card stays open, nothing asks again. Repro, q-silent.mjs: card open with OFF, all messages swallowed both ways, second device turns ON:
  the card still showed the OFF list after 240 s of page time, while the partner had the full list. In real use the system usually ends such a connection, but the app sets no limit of its own.
  It needs all of these at once: a silent loss, the card left open, and the same person turning ON on another device. An ordinary loss shows "Checking" after 21 ms (q-loss.mjs); opening Settings again or returning to the app shows it at once.
  Fix when convenient: ask again about once a minute while the card is visible. That is one small question per minute, only on this screen, and it bounds the limit to about 65 s.

### Nits
- N1. DECISIONS.md #80, known limit 4: add that there is no upper time (unless S1 is done). There is also an empty line between points 3 and 4 of that list.
- N2. index.html:15593, "can show up above": right, but with OFF a Brain Dump note made into a task shows up only if it is a priority or has logged time. It errs on the safe side; no change needed.

### Round 1 points, repeated
| Point | Result now |
|---|---|
| 1 Remove offline; new device before the answer | "Checking. If you have a partner, they may still see your day, ..."; "the rest of your task list" is not called "not shared" (p-offline A1, B1). "Nothing is shared until then" came only when the partner's account was refused (A2, S6) |
| 2 Old OFF answer | "Checking. ... may also see your full task list and planning numbers" (C3). A remembered ON stays |
| 3 "Saved" | With "Email / admin": "Your choice is not saved online yet. Your full list may be shared again." The open card follows device B and the real server refresh by itself (p-names N2-N6, p-server) |
| 4 "Not shared" too absolute | The extra sentence is there, OFF and ON (p-private, p-dump) |
| 5 Length | 4 lines OFF, 7 ON. At 390 px 587 and 743 px high (were 623 and 797) |
| 6 "Remove partner" | Done |

### My own checks
- **Random steps** (q-fuzz.mjs): two devices of one account, tick, offline/online, leave and re-open, reload, remove, link again, publish. 3 seeds, 232 steps, 464 comparisons of the card with what the partner reads about half a second after each step: 0 say less, 0 page errors.
- **Quick ticks** (q-race.mjs): 250 samples right after turning ON: 0 say less. 21 changes in one go end in the true state.
- **Listeners** (q-listen.mjs, counted on the wire): one listener on the own `/shared` while the card is open; the connection and the saved choice add no server listener. Drawing 20 times or leaving and coming back 10 times adds none.
  Gone after leaving, silent afterwards. Open for 8 s: no traffic, so no loop. No write from the card; the only extra message is the `onDisconnect` cancel, which changes nothing. When reads are refused it asks every 5 s, only while on the screen.
- **Refused** listener on the connection, the record or the choice, by error and by exception: "Checking", and the rest of Settings is drawn.
- **Accounts.** The other person on the same device, with a real token of their own: the card asks only for that person's partner, record and choice, and shows their own state. Signed out: card hidden.
- **Every field has a true line.** The guard fails for a new top-level field, timeline field, planning number and `/public` field, and for a removed OFF line and ON line: 6 of 6. The unchanged copy passes.
- **Sent data.** WebSocket writes and the partner's record against base d22adf7, OFF, ON, OFF, ON, OFF, afternoon and empty morning: 10 of 10 steps byte for byte the same. storage.js, models, rules and functions unchanged since d22adf7.
- **Rendered**, 320, 360, 390, 768, 1280 px at 100% and 200%, OFF and ON: nothing sticks out of the card, lowest contrast 5.99:1, smallest text 13 px, smallest target 44 px, keyboard and names right. At 320 px Settings scrolls sideways by 25 px, as in round 1, where base had the same.
  Picture for the owner: `shots/pair-before-after-phone.png` (today's main beside this branch, ON and OFF).
- **Tests not weakened.** The changed expectations follow review points 2, 4, 5 and 6. "Cannot save" now checks with a connection first and "Checking" when offline, which is stricter. scripts/ci-known-failures.json unchanged.

### Tests
- npm test: 3,170 tests, 3,169 passed, 1 skipped, 0 failed (116 commands, 7 at a time). A first run stopped in obsidian-life-ledger-sync.test.js, because my shell had a short `DEVLAB~1` temp path; with the normal path it passes.
- partner-sharing-text 15 of 15. partner-plan-after-midnight, partner-plan-empty-day and planning-numbers 44 of 44. household-my-day 21 of 21 (Meal Prep emulators).
- partner-view, mobile navigation, pairing, shared accountability, start-saved-text: 30 of 31 while much else ran; the one timeout (320px and 390px) passed 3 of 3 with little load. household-my-day also first hit its 30 s start limit under that load; the 21 of 21 is the repeat.
- Hosted CI 51731043499: 16 of 16 on 786d157, from the builder's record.

### Merge, trial only (`git merge-tree`)
- origin/main 7cea182: no conflict.
- task-115-speed-build 5036b29: ci.yml, CHANGELOG.md, DECISIONS.md, TEST_REPORT.md, index.html, www/index.html. In index.html only version tokens. No logic conflict found by reading.
- task-123-settings-sync d3248d4: the same six files. In index.html tokens and **`setPartnerDailyTaskSharing`, a logic conflict**. The merged function needs all of:
  `_partnerShareChoice` and `_partnerSeesChanged`; `pushSettings()` and the publish also when `persist()` throws (TASK-123); `renderPartnerSettings()` last, also after a throw (TASK-118). Taking either side whole loses one of them.
  Tried in a scratch copy on 0e0586b (merge123.cjs): random steps 72, 0 say less; partner-sharing-text 14 of 15. The one failure is "this device cannot save the change" (tests/partner-sharing-text.spec.js:283): TASK-123 sends the choice although the device cannot store it,
  so "Saved. This list is up to date." is what TASK-123 intends. **Change that expectation in the merge.** Recompute pins, counts and tokens, and run both tasks' specs on the merged tree.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader by ear, real accounts, the live database, the real assistant server. A direct change of account without a reload, with a connection: the test database keeps the first person's token, so the card stays at "Checking" there. Pins were not recomputed here.

## TASK-123 - Settings always reach your other devices and your partner, whatever an activity is called — CHANGES REQUIRED (2026-12-25, head d3248d4)
Reviewer: a different Claude session than the builder. Base: main 7cea182. Evidence, probes and output: `D:/ChronaSenseQualificationEvidence/20261225-task123-review/`. Synthetic people, RTDB emulator, real rules. Main was run beside it.

The reported bug is fixed: refused names no longer stop anything, OFF reaches the partner at once, and with right clocks an OFF is never turned back by an updated device. Two things must change first. Both are cases in which today's main does better.

### Must fix
1. **HIGH, data, worse than main: one press on a preset, a budget or the avatar can put the whole account back to old settings, time zone included** (index.html:13153-13154, 13197, 13267-13268, 15346; storage.js:1226, 1136-1141).
   These presses now call `pushSettings()`, which gives the device's whole copy the newest save time. The merge then takes all of it, also when this device had not heard the newest settings yet. p-whole.mjs, both trees:
   - Device B offline. On A the time zone is changed to Tokyo and the goal to 40. On B only the avatar (or a budget) is pressed, then B goes online. Here the account and A go back to Manila and 33. On main they stay Tokyo and 40.
   - New device, first answer slow, avatar pressed. Here the account gets this browser's time zone (New York), goal 20, sleep 23:00, rate 250 and the default presets; the person's own presets are gone. On main nothing changes.
   A wrong time zone moves logged days. Known limit 2 does not cover this: it speaks of two devices that both changed a goal or a time, and here one only pressed an avatar.
   Smallest fix (not tried): tell `pushSettings()` which settings were pressed. If the server's copy is newer than the last one this device had heard, the transaction keeps the server's copy and puts only those on top.
   Tests: both cases above, for preset, budget and avatar.
2. **HIGH, privacy: with a wrong device clock an old ON beats a later OFF, also one the server had accepted** (storage.js:1127, 1233-1235; index.html:15561). p-clock.mjs, A's clock 2 hours ahead:
   - A offline: OFF, then ON again. Later B: OFF, accepted, the partner's list is gone. A comes online: sharing is ON everywhere and the partner has the full list. (Main does this too, even with right clocks.)
   - B offline still shows ON. A: OFF, then ON. Later B: OFF, then online. The OFF is dropped, the partner keeps the list, B is told nothing. **On main this OFF holds.**
   4,000 random histories per row (q-fuzz.mjs): right clocks 0 wrong. Clocks off by up to 1 hour: 292 of the 2,055 that ended with a press on OFF end ON, 63 of them after the server had accepted the OFF. Off by up to 2 years: 334 of 1,974.
   It needs a wrong clock, a device that was offline, and the switch pressed twice there, so it is rare. But Decision 82 says ON holds "only if it was certainly chosen after the last OFF", and that is not so.
   Smallest fix: stamp the choice with server time (`Date.now()` plus Firebase's `.info/serverTimeOffset`, last value kept on the device). Simulated with 2 s left-over error: 1 and 0 wrong instead of 292 and 334, and ON can still always be set. The save time could use the same clock.

### Should fix
3. **The rule that protects the partner's list has no test** (storage.js:2241, 1587). Without the line that waits for the server, a device that comes back from offline sends the full list after an OFF, 3 of 3 (p-gate-removed.txt); with it, 0 of 3. The code is right, but
   settings-sync.spec.js still passes when the line is removed, because it calls `publishPublicStats()`, which does not send that record. Let the offline device change something the partner sees. The same for the publish after "live". The mutants below show six more lines without a test.
4. **"Add back" can be gone before it is read** (storage.js:1255-1266). Any other message within the 30 seconds replaces it, and a hidden tab shows it to nobody. The block is then nowhere: not on the device, not on the server, not offered again (p-once.txt, 2).
   The brief says no template is lost silently. Keep the blocks in this account's storage until "Add back" or a dismissal.
5. **A refused day template is sent in a loop**: 225 writes in 12 seconds (p-traffic.txt), because every refusal wakes the settings listener, which calls `syncSettings()` again (storage.js:1290). Main has the same (238), and the rules refuse this only in unusual cases. But point 6 of Decision 82 says
   30 s, then less often. While `_settingsRetry` waits, line 1290 should not send. A refused goal is right: 1 write.
6. **Known limit 1 says too little about old versions** (DECISIONS.md, 82). It says an old version "can turn sharing OFF but not ON". Seen (p-old.txt, 2): OFF accepted, updated devices closed, then a device on main with a later save starts: the server says ON and the partner has the full list,
   until an updated device opens. New code cannot prevent that; the record and the owner's release note must say it.

### Nits
- storage.js:1257: a block without a start time reads "No time undefined". Many blocks make a tall message (16 blocks: 300 px high at 390 px); name three and "and 13 more". Plainer: "Missing from your newest schedule: Choir 19:00."
- storage.js:1067: with equal save times, a held-up device whose only difference is the time zone neither sends nor takes it (p-rule.txt, C1). It settles with the next change of any setting. Write it down as a limit.
- storage.js:1120: an old version that turned ON and then OFF, offline, keeps the older time of the earlier OFF, so an ON in between wins (p-rule.txt, B1). Very rare.
- Older than this task (the first two run on main as well, the last two by reading): two tabs, OFF pressed offline in one which is then closed, the other tab saves: the OFF is lost (p-switch.txt, p-tabs-main.txt). A silent loss of connection with a publish under way: the partner gets the list back for about 20 ms (p-misc.txt).
  Deleting the last day template on a device that has not heard the server brings it back (p-rule.txt, E1). A direct change of account stops with a page error in `startSync` (`deviceRef`, storage.js:1589).

### Is it wider than needed?
| Part | Verdict |
|---|---|
| Names as text, one merge rule, transaction, own rule for sharing, wait for the server, partner's copy apart from the settings write, message and retry | Needed for the acceptance points |
| Equal save times, joining presets, budgets and hidden suggestions once (`_joined`) | Needed for "first sync after the update" |
| Presets, budgets and avatar sent at once | Fits "every settings change", but was not part of the bug, and causes must-fix 1. Either fix 1 or take it out; taking it out is the smaller change |
| "Add back" | Needed only for "no template is lost silently"; as built it does not guarantee that (4) |

### Tried, and right
- **Orders** (clocks right): OFF and ON on 2 to 4 devices, offline, app closed after the press, reload: the last OFF always holds, the devices always agree, ON can always be set. An OFF pressed offline and an app that was closed: sent at the next start, and the partner never gets the list in between.
- **Accounts**: change of account in the same moment as a send, after an offline send, and with "Add back" open: the other account's settings on the server are the same byte for byte, and the first account's change waits on the device. Sign-out while a retry waits: nothing is sent, and the change arrives when that person is back.
- **Names**: refused characters, empty, 900 characters, other scripts, control characters, `__proto__`, `constructor`: the builder's cases pass. 5,000 refused names of 900 characters: 4.6 million characters, 145 ms. Damaged or odd values in the text field do no harm.
- **Traffic**: idle 0 writes, 60 new colours with 10 redraws 0, one budget 1, one template 3 (main 1).
- **Once**: a removed preset or budget does not come back after a restart; the mark is stored at the first start.
- **Rollback to 7cea182**: opens with all settings, colours and presets; changes made there arrive after the next update. As before, main cannot send with such a name.
- **Untouched**: entries, timer, time record, rules, functions and the extension. The assistant's refresh reads the stored choice, checked by the builder's four cases, which pass here.
- **Message** at 390 and 320 px: readable, button inside and pressable; it adds each block once, and only the named ones. It does not grow with 200% text set on the page, as with all messages of the app; real phone text sizes were not tried.
- **Records**: web, bundle and rules pins recomputed, equal. 1,512 = 1,497 + 15. www/ copies equal. One token, the old one retired. scripts/ci-known-failures.json unchanged. No test weakened: the two changed smoke cases check more than before.

### Tests
- npm test: 3,180 tests, 3,179 passed, 1 skipped, 0 failed. Lint 0 errors; www, shared and rules checks pass.
- settings-sync 15 of 15. partner-plan-after-midnight, partner-plan-empty-day, partner-view 38 of 38. planning-numbers and smoke 72 of 98; partner-view-mobile-navigation, pairing, shared accountability and account isolation 35 of 53. All 44 failures are on the known-failures list.
  Nine of them are the account-isolation cases for settings, so these say nothing about this change; the account probes above do.
- household-my-day 21 of 21 (Meal Prep emulators). A first run stopped at case 17 (household-my-day.spec.js:498): the test read two countdowns on either side of a second, 04:58 and 04:59.
- Hosted CI 51738255450: 16 of 16 on d3248d4, read from GitHub.
- My mutants (mutants-0.txt, mutants-1.txt), 14 faults, each run against settings-sync.test.js and the matching browser cases, not the whole suite:
  6 caught: full device stops the rest; refusal not announced; no retry; held up for ever; budget not sent; an old OFF counted as time 0.
  **8 not caught:** ON sent without waiting for the server; no publish after "live"; choice time and save time that ignore what was heard; the account check inside the transaction; a cancelled send not repeated; a template save that moves the settings time; "Add back" without looking for the same block.
  The first two do harm (point 3; the second read, not run). The two times matter for must-fix 2 and belong in its tests. For the account check I could not produce a fault without it (p-guard.mjs); the others were not taken further.

### Merge with task-118-true-sharing 786d157, trial only (`git merge-tree`)
Conflicts: ci.yml, CHANGELOG.md, DECISIONS.md, TEST_REPORT.md, index.html, www/index.html. In index.html three places: two are tokens, one is `setPartnerDailyTaskSharing`. **Neither side may be taken whole.** After `settings._savedAt = Date.now();` it must read:
```js
  _partnerSeesChanged = currentUser?.uid;
  try {
    persist();
  } finally { // TASK-123: also when this device could not save it, the choice reaches the partner and the server
    try {
      pushSettings();
      if (typeof publishSharedAccountability === 'function') publishSharedAccountability();
    } finally { renderPartnerSettings(); } // TASK-118: the text shows what the server has
  }
  globalThis.HouseholdMyDay?.refresh();
```
The line `settings._partnerShareChoice = ...` above it stays. In tests/partner-sharing-text.spec.js the case at line 283 ("this device cannot save the change") needs **three** changes, not one, because the choice now does reach the server:
- line 293: expect `Saved. This list is up to date.`; line 294: `linesFor(true)`;
- line 298, offline: expect an empty note instead of `CHECKING`, with the lines of `linesFor(true)`, because a remembered ON stays.

Tried in a scratch copy (merge/): both specs together 29 of 30; the last one ("the card listens only while it is on the screen") timed out under load and passes alone. Then take a new token, recompute the pins, set the count to both sides' new cases, copy index.html to www/, and run both specs again.
If must-fix 2 changes `sharingChoiceTime()`, nothing here changes.

### For the owner, before a release
- After the update sharing is OFF if any device says OFF, also if ON was the later wish. The switch turns it on again.
- An OFF pressed before the update counts only once that device has been opened with the new version. Until then the partner may still get the full list.
- **Update every device, the Android app too.** A device on the old version can still turn the list on again after an OFF (point 6).
- At the first start the device that saved last decides the time zone, goals and reminder times. Check the time zone in Settings on each device.
- The partner code bug ("ABC.12" fails without a message) is confirmed by reading (index.html:15651) and not part of this task.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the real assistant server, a really full device (only a failing save), more than two devices in the browser (four only in the simulation). The fix for must-fix 1 was not tried.

Gate after the fixes: `approved` = held for the owner (privacy, sync). TASKS.md is not changed here: set TASK-123 back to `status: codex`, or to its builder. Nothing was merged or deployed.

## Privacy release - TASK-118 with TASK-123, and TASK-123 round 2 — CHANGES REQUIRED (2026-12-25, head 1a4d2bf)
Reviewer: a different Claude session than the builder and the coordinator. TASK-123 round 1 was built by this same account in an earlier session; the code round 2 touches was read again from the start.
Base: live 50cf576. Read: e5baa83..9381510, 50cf576..1a4d2bf, 6e7d6b5. Evidence, probes, output, pictures: `D:/ChronaSenseQualificationEvidence/20261225-release-privacy-review/`. Synthetic people, RTDB emulator, real rules; live was run beside it.

The core holds. With updated devices no OFF the server had accepted was turned back, and no OFF was dropped without a message, except on a full device (S3, as on live). Both must-fix points of round 1 are fixed.
Two things must change: a message about sharing that can be false, and a deleted day template that comes back. Both fixes are small; I tried them in a scratch copy (`probes/fix.mjs`).

### Must fix
1. **HIGH, privacy, false sentence: a kept message about sharing is shown although it is no longer true** (storage.js:1330-1347; nothing in `applyRemoteSettings`, 1374, looks at it again). p1-notice.mjs, 4 of 4:
   - B: ON pressed offline does not hold, the message is kept. Later A: ON; server ON, the partner has the full list. B (still open, or started again) says for up to 30 s: **"Sharing with your partner stays off. Another device turned it off."**
     The card on the same screen says ON with 7 lines, and "Saved. This list is up to date." if B was still open. Picture: `probes/p1-on-restart.png`.
   - The other way round: "Your partner can see your daily list ..." with "Turn off" and "Keep on", while sharing is OFF everywhere. Also after the partner was removed (p8-roll.txt, 3).
   Only a press on that same device, or an answer, clears the message. The message and the card contradict each other, and the first form says less than the partner can read.
   Fix, tried: after each copy that arrives, drop `sharing` from the notice, and from the screen, when the choice is no longer the one it speaks of. Also show "off" only with a partner (not tried).
   Tests: both directions, open and after a restart. Mutant 12 below shows that not even the clearing by a press has a test.
2. **MEDIUM, data, worse than live: the only day template, deleted just after a change in Settings, comes back** (storage.js:1303 with 1162). p2-lastblock.mjs, p4-slow.mjs:
   - Offline: change a goal in Settings, delete the only block, go online. Here the block is back on the device, in the settings and in the second copy. On live it stays deleted.
   - Online with a slow connection (400 ms each way): the same when the delete comes 150 ms after the change. On live it stays deleted.
   Cause: `syncTemplates()` now waits for a settings write under way. Until then the server's copy still has the block, and an empty list never wins against a list. A block with automatic logging then logs time again by itself.
   Deleting one of two blocks, and editing, are right. Without a waiting settings write it is as on live.
   Fix, tried: while a template write waits for its turn, the list here holds, also when it is empty (`_templatesWaiting` in `keepMine`; reset at a change of account). p2 and p4 then equal live, settings-sync.test.js 20 of 20. Tests: offline, and slow online.

### Should fix
- **S1. The owner's note leaves out half of what the old Android app does** (docs/RELEASE_20261225c_PRIVACY.md, "What to do" 2). It says the old app can turn sharing ON again. It does not say that **an OFF pressed there may reach nobody**: with a name such as "Email / admin" the app shows OFF, says nothing,
  and the partner keeps the full list (p8-roll.txt, 1). The old, wrong text about what is shared also stays in that app, and its settings still may not be sent. So "Sharing OFF now stays OFF" and "Your settings reach your other devices again" are not true for it yet.
  Add, for example: "Do not use the Android app to turn sharing off: it may not be sent, and the app does not tell you. Use the website. The app also still shows the old, wrong text about what your partner sees."
- **S2. Equal save times: a change in Settings can stay on one device for good, without a word** (storage.js:1184, 1188, 1249). When the account's save time is ahead (a device with a fast clock saved once), two devices that did not hear each other both save at "last time + 1".
  The second neither sends nor takes. p5-equal.mjs: server and A have Manila and 41, B keeps Tokyo and 52, also after a restart. On live all end with the last sender. It needs a fast clock and two unheard changes, so it is rare; known limit 8 names only held-up devices with another time zone.
  In my random histories: 0 of 40,000 with right clocks, 19 of 20,000 with clocks off by up to an hour. Fix: with equal times and different content, let one rule on the content decide for both, or send with + 1.
- **S3. A full device: an OFF pressed offline is gone after a restart** (p3-full.txt). The person sees only a message about storage, nothing about sharing. The card says "Checking" at the time, which is true. Live is the same, but acceptance says "never silent". Say that the choice was not kept.
- **S4. Lines without a test** (mutants 11, 12, 14, 15; read, their harm was not run): the heard save time is set again at a change of account (storage.js:416), a new press clears the kept message (1279), new blocks
  are added to the waiting ones and do not replace them (1379), and a message of one account is not shown to the next one on the same device (1335). The last one guards names of day template blocks between two people.

### Nits
- storage.js:1122-1126: a new device that hears an ON from an old version, beside a note of an OFF, takes the ON; a device that knew the OFF does not. The copy holds the evidence for "in doubt OFF". It settles when a device that knew the OFF opens.
- "Another device turned sharing on **after** you turned it off here" can be wrong with a moved clock (known limit 6). "Another device turned sharing on" is enough.
- Known limit 6 says that none of these OFFs had been accepted by the server. That holds only if the app is not closed in the moment between the server's answer and the time of arrival. Seen only in my first model, which left that moment open.
- Older, as on live: a publish that was sent but not answered when the connection broke is sent again by Firebase. The partner gets the list for 11 to 65 ms (live 9 to 11). In the ordinary offline case this version sends it never, live for 8 to 42 ms (p9).
- Messages use 12 px and do not grow with larger text, as all messages of the app.
- Mutants 4 and 16 (storage.js:1142, 1139) survive. In 40,000 and 20,000 histories they did no harm to an OFF. Say in one line what they are for.

### The "more than a minute later" rule, and the first moment without a server time
Both are right. Every loss I could make errs to OFF. The minute is needed: without it 8 unit cases fail. Before the first server time an OFF is later than any ON, gets its real time when it arrives, and one press with a connection sets ON again.
My own histories (h-fuzz2.mjs: slow and cut-off writes, crash before storing, old copies, 2 to 4 devices, 20,000 each):

| Clocks | Last press OFF, ends ON | of these accepted by the server | without a message | ON cannot be set |
|---|---|---|---|---|
| right | 0 of 10,035 | 0 | 0 | 0 |
| right, app closed in the middle of a write | 0 of 10,037 | 0 | 0 | 0 |
| off by up to 1 h | 0 of 10,010 | 0 | 0 | 0 |
| off, and moved while offline | 109 of 9,920 | 0 | 0 | 0 |

A simpler first model (h-fuzz.mjs) without the immediate time of arrival showed 5 accepted OFFs undone with moved clocks; the trace shows it was that missing step. Its rows with full devices (162 without a message, S3) and with old versions (156 of 9,972; with moved clocks 463 of 9,959, 2 of them accepted) are known limit 1 and S3.

### Tried, and right
- **Settings against live**: avatar, preset, budget, sleep times, one day template and the sharing switch, by the builder's cases, which pass here. The only new cases worse than live are must-fix 2 and S2.
- **Card**: random steps on two devices, 2 new seeds, 91 steps, 182 comparisons with what the partner reads: 0 say less, 0 page errors; 250 quick samples 0. Refused listeners, loss, another account: right. "Saved" after an overruled press is gone (mutant 2 is caught).
- **Combination**: all of 118, 123 and 115 is in `setPartnerDailyTaskSharing`, `startSync` and the publish. The redraw cases of TASK-115 pass. Idle 0 writes, a refused goal or template 1 write in 12 s. A change of account leaves the other account's settings as they were.
- **"Add back"**: kept through another message and a restart, added once, then gone from the storage. A removed day template of the newest list is never added by itself.
- **Other names as keys**: only the partner code ("ABC.12"), as reported.
- **Rollback** to 50cf576 opens with all settings; changes made there arrive after going forward.
- **Rendered**, 320 and 390 px, 100% and 200% text: card ON and OFF and three messages, nothing outside, smallest target 44 px, smallest card text 13 px.
- **Records**: pins recomputed on 1a4d2bf (web 8c0e527f, bundle fb63a9d7, rules 14031b8f), equal to ci.yml. www/ equal. 1,548 = 1,502 + 15 + 31. No old token left. Known-failures list unchanged. No test weakened: the three changed expectations in partner-sharing-text and the budget case follow the reviews.
- The rest of the owner's note is true and plain.

### Tests
- npm test: 3,206 tests, 3,205 passed, 1 skipped, 0 failed (117 commands). Lint 0 errors; www, shared and rules checks pass. Hosted CI 51769960673: 16 of 16 on 1a4d2bf, read from GitHub.
- settings-sync 31 of 31. partner-sharing-text 15 of 15. partner-view, the two partner-plan specs, phone navigation, pairing, shared accountability 52 of 52. Planning and plan specs 164 of 164. household-my-day 21 of 21 (Meal Prep emulators).
- smoke 51 of 77 and the account specs 59 of 98: all 65 failures are on the known-failures list.
- My Day, routines and Focus specs 143 of 150. Three failures are on the list. Four are not (daily-routines-ui:358, focus-my-day-controls:390, my-day-daily-workflow:483, my-day-timeline:336). The PC was at 100% with other agents' suites. Repeated on their own, all four pass;
  the last one only with a longer limit (36 s here, 29 s on live beside it, limit 30 s). All four pass in hosted CI.
- My mutants (mutants-*.txt), 17 faults on the new rules, unit file and then the whole settings-sync spec: 11 caught. Not caught: 4, 11, 12, 14, 15, 16 (S4 and nits). The unchanged copy passes 31 of 31.

### Trial merge with task-120-full-storage dc6e98b (`git merge-tree`, result unpacked in a scratch folder)
Text conflicts: ci.yml, CHANGELOG, REVIEW, TEST_REPORT, package.json, entry-validation.test.js, personal-day-boundary-web-runtime.test.js, index.html and its www/ copy. **storage.js merges without a conflict**, and index.html conflicts only in tokens.
- index.html: a new token; keep `partner-view.css` on the new one, 120 has the old one there. entry-validation.test.js: the function list needs both `settingsFromWire` and `spareEntryCacheFits`, and the line with `NAMED_SETTINGS`. package.json: 120's first command (two more files) and `settings-sync.test.js`.
- Logic, full device: OFF online reaches the server and the partner as here. OFF offline is lost at a restart as here (S3). 120's text "Your change is saved here and is sent when there is room" must not be used for settings: they are not saved then.
- Run on the unpacked result: 118 of 118 unit cases (settings, entry validation, day boundary, 120's accounting files); settings-sync 31, partner-sharing-text 15, full-storage and its messages 34: 80 of 80. Two of the 34 first failed because the scratch folder had no git history to read the old version from.
- Must-fix 1 and 2 change storage.js only; 120's storage.js change is elsewhere (`persist()`), so the merge stays free of conflicts there.

### For the owner, before a release
- Not ready yet: two small fixes, then a short recheck.
- Until the Android app has its own update, turn sharing on and off on the website only, and check the partner tick there after the phone app was used.
- After the first start: sharing is OFF if any device had it OFF. Look at the tick, the time zone and the goals once.

### Not verified
A real phone, the Android app itself (the live website code stood in for it), Safari, Firefox, a screen reader, real accounts, the live database, the real assistant server, a really full browser storage (a failing save stood in). The draft fixes passed the probes named above, not the whole suite.

Gate after the fixes: `approved` = held for the owner (privacy, sync). TASKS.md is not changed here. Nothing was merged or deployed, and no app code was changed.

## Privacy release, recheck of the fixes — CHANGES REQUIRED (2026-12-25, head 2678410)
Reviewer: a Claude session that built none of this. Scope: 1a4d2bf..2678410 and what it reaches. Evidence, probes, output, pictures: `D:/ChronaSenseQualificationEvidence/20261225-release-privacy-review/round2/`. Synthetic people, RTDB emulator, real rules, live 50cf576 beside it.

The privacy core holds: no OFF that the server had accepted was turned back by updated devices, and the kept sharing message now goes and comes as it should. S1, S2 and S4 are fixed.
Four small things must change: one false message, two faults with the last day template, one sentence on the owner's page. I tried the three code fixes together in a scratch copy (`probes/fix-tried.patch`, storage.js and index.html).

### Must fix
1. **False sentence, every time: a full device that is online says "sharing may stay on" while the server already has OFF** (index.html:15583). q1-full.mjs:
   - The message is started by a timer 1.5 s after the press, whatever the server has answered. In both directions it came at 1.5 s, when the server and the partner's record were already right, and it was still there when sampling stopped at 6 s (it is set for 30 s).
     In 35 of 47 samples the message ("It could not save that you turned sharing off, so sharing may stay on. Keep the app open ... until Settings says "Saved"") stood beside the card's "Saved. This list is up to date."
   - Pressed offline it is true, but it stays after the connection is back and the card says "Saved".
   Fix, tried: show it only if the press is still not on the server and the same account is signed in, and take it from the screen where the card clears `full`. Then: online no message, offline the message, gone with "Saved".
   The online case at tests/settings-sync.spec.js:829 demands the false message. It has to expect none; the offline cases stay.
2. **Data, worse than live: the deleted only block comes back on the device when another account was signed in in between, and it stays** (storage.js:1396, reached from the listener on `templates`, 1812). q8-account.mjs, 3 of 3 cases with a settings change:
   - Change a goal, delete the only block, sign in as the other account (connection back before or after that), return to the first account. The device has the block, the settings and the second copy on the server are empty, also after a restart. Live: empty everywhere, 3 of 3.
   - Cause: the old list arrives, then its time is read separately, and by then it is already the time of the new, empty list. With equal times the empty list does not hold. After that both sides have the same time, so nothing is ever sent or corrected. A block with automatic logging logs time again.
   Fix, tried: in `applyRemoteTemplates`, an empty list here with the same time (not 0) as the arriving one holds. 4 of 4 as live. The builder's case for another account goes online only after returning, so it does not see this.
3. **Data of another device, worse than live: a new block is deleted without a word when that device's clock is behind** (storage.js:1168, 1396). q3-blocks.mjs, clocks 20 s and 120 s behind, 2 of 2:
   - A deletes the only block. B hears it, and 1.5 s later the person adds a new block on B. A still holds its empty list, because `_templatesEmptied` lasts as long as the app is open, and sends it again. The new block is gone on B, A and the server. Live keeps it everywhere, 2 of 2.
   - It needs a clock that is further behind than the time between the two actions. It is the loss the emptied mark must not cause.
   Fix, tried: the mark ends when the server has confirmed the empty list (`syncTemplates`, after the update). It is only needed while the deletion waits, as Decision 82 says.
4. **Owner's page, one sentence is not true** (docs/RELEASE_20261225c_PRIVACY.md, "What may look different"): "ON pressed without internet may not hold, if another device had turned it OFF. The website tells you."
   q9-on2.mjs: A turns OFF offline, B turns ON offline and connects, so ON is saved. Then A connects: OFF everywhere, which is the right side, but B is told nothing. In my histories 216 to 267 of about 10,000 last ONs end so. "Nearly always tells you", as before, was right. Better: "The website usually tells you. Look at the tick."

With the tried fixes: q1, q3, q8, p2 and p4 as wanted or as live, settings-sync.test.js passes, settings-sync.spec.js 43 of 44 (the one is the online case of point 1). Not run on the whole suite.

### Should fix
- Tests for points 1 to 3: online and full, no message; offline and full, message gone with "Saved"; the other account while the connection returns; a block added on a device with a slow clock.

### Nits
- A block deleted and another one added on two devices in the same millisecond: one device keeps the list, the other and the server are empty (q5-moment.mjs). Also at 1a4d2bf, not seen on live. A window of 1 ms.
- A lost OFF is not said to a person who had no partner, started the app again, and only then links one. The card and the tick show ON. It is the later choice of the other device, so it is not against a choice.

### Checked, and right
- **Must-fix 1 of the last review**: p1 4 of 4, no false message, open and after a restart, both directions. A needed message is still there: open, after a restart, and when the partner link is not on the device yet at the start. It goes when the partner is removed, after two changes elsewhere, and after "Keep on".
  With another account signed in: nothing shown in 4.5 s and nothing in that account's storage; back again, it is shown.
- **Must-fix 2 of the last review, without another account**: p2 (offline, closed early) and p4 (slow) equal live in every line. A block that B added after A's deletion survives; one that A did not know of when it deleted later is lost, as on live.
- **`_savedId`**: 4 new devices saving at equal times for 32 s, 1 new with 1 live, 2 new with 1 live: all end the same, 0 settings writes in 12 s idle, no page errors, real rules accept it. A live version copies a stale id and changes the time: no harm.
  Rollback to 50cf576 and forward: settings kept, goals saved by live arrive, sharing stays OFF, 0 writes idle.
- **Random histories**, new seeds, 20,000 each. "Accepted" = the server had that OFF.

| Histories | Last press OFF, ends ON | accepted by the server | without a message | devices differ |
|---|---|---|---|---|
| right clocks | 0 of 10,115 | 0 | 0 | 0 |
| right clocks, writes cut off | 0 of 9,819 | 0 | 0 | 0 |
| clocks off by up to 1 h | 0 of 10,140 | 0 | 0 | see below |
| off, and moved while offline | 113 of 10,053 | 0 | 0 | see below |
| the same, cut off | 129 of 9,977 | 0 | 0 | see below |
| with day templates, settings and sleep times mixed in: right | 0 of 10,014 | 0 | 0 | 0 |
| the same, cut off | 0 of 10,017 | 0 | 0 | 0 |
| the same, 1 h off, moved, cut off | 109 of 9,956 | 0 | 0 | 0 |
| the same, 2 s off | 0 of 9,922 | 0 | 0 | 0 |

  The 109 to 129 are known limit 6. In the first five rows my older model gives saves no id, so 20 to 46 differ with moved clocks; with ids it is 0. With old versions among them 385 of 10,039 end ON and 901 times an accepted OFF was undone for a time, the same numbers as at 1a4d2bf (known limit 1).
  Full devices: 173 of 9,875, not said in the model; the app now says it at the press. My model has no second copy of the templates, so it cannot show point 2.
- **Card**: a new seed, 75 steps, 150 comparisons with what the partner reads: 0 say less, 0 page errors; 250 quick samples 0; refused listeners and connection loss as before.
- **Faults planted by me**: 10 of 10 caught, among them the four lines of S4 (`mut-0.txt`, `mut-1.txt`).
- **Records**: pins recomputed (web 631430d8, bundle ecb63318, rules 14031b8f), equal to ci.yml. www/ equal. 1,561 = 1,548 + 13. No old token. Known-failures list unchanged. No test weakened.
- **Owner's page**: the rest is true and plain, and the part about the old Android app is now complete (p8 confirms both sentences on OFF and ON).

### Tests
- npm test: 3,209 tests, 3,208 passed, 1 skipped, 0 failed (117 commands). Lint 0 errors. Hosted CI 51794090292: success, 16 of 16, on 2678410, read from GitHub.
- settings-sync and partner-sharing-text 59 of 59. Partner specs 52 of 52. household-my-day 21 of 21 (Meal Prep emulators).
- Planning and plan specs 162 of 164, My Day, routines and Focus 147 of 150, account specs 59 of 98, smoke 51 of 77. All failures are on the known-failures list.

### Not verified
A real phone, the Android app itself (live website code stood in for it), Safari, Firefox, a screen reader, real accounts, the live database, a really full browser storage (failing saves stood in). Clocks were moved in the page, not on the PC.

### For the owner
- Not ready yet: three small code fixes and one sentence, then a short recheck of these points.
- Sharing itself is safe in this version: what went wrong here is a message that says too much is shared, and the list of day templates.
- As before: turn sharing on and off on the website only, until the Android app has its own update.

Gate after the fixes: `approved` = held for the owner (privacy, sync). TASKS.md is not changed here. Nothing was merged or deployed, and no app code was changed.

## Privacy release, third recheck, with TASK-116 merged — CHANGES REQUIRED, one must-fix (2026-12-25, head 4f0118e)
Reviewer: a Claude session that built none of this. Scope: 2678410..afffd44 and the merge with live 6ae42cb. Evidence, probes, output, pictures: `D:/ChronaSenseQualificationEvidence/20261225-release-privacy-review/round3/`. Synthetic people, RTDB emulator, real rules, live 6ae42cb beside it.

The four must-fixes of d97c304 are fixed on every path I tried, the privacy core holds and the merge is right. One fault is left, in the day templates. It was already in 2678410 and my last review did not find it.

### Must fix
1. **Data of another device, worse than live: a device is left with an old list of day templates, and its next change deletes the newer block on all devices** (storage.js:1406, reached from the listener at 1827).
   - Three open devices, clocks right. C changes the list offline. A or B then changes it online. C comes back. Expected: the later list everywhere.
     The server ends right. In 17 of 70 rounds on this head, A or B is left with C's older list, although it has the time of the newer one (r2-apart.mjs, r4-next.mjs). At 2678410 7 of 16. **Live: 0 of 76.** With two devices I did not see it (0 of 22).
   - It says nothing and does not correct itself: 6 s later the same. A restart heals it (r3-after.mjs, 1 of 1). Without a restart the next block added on that device sends the old list with a new time: the newer block is gone on all three devices, in the settings
     and in the second copy, 2 of 2 (r4.txt).
   - Cause: `templates` arrives with C's list and its time is read after that. Meanwhile this device sends its own list again, so the time that comes back is its own. `localStamp > incomingStamp` is false for equal times, so the old list is taken. It is must-fix 2 of the
     last review again, for a list that is not empty. The line is the same on live, but here the device sends its list again later (`syncSettings()`, then `syncTemplates()`), and that fits my measurements; I did not trace the messages one by one.
   - Fix, tried in a scratch copy: `>=` in place of `>` in `if (localTemplates.length && localStamp > incomingStamp) return false;`. Then 0 of 48. settings-sync.spec.js 51 of 51 and settings-sync.test.js pass; smoke "sync now": 2 of 3, the one that fails is on the known list.
     It also cures two histories in which live itself drifts apart (705 and 712 below). Add a test with three devices, or one that hands an old list with the time of the newer one to `applyRemoteTemplates`.

### Should fix
- None.

### Nits
- Decision 82, limit 13: with a waiting settings write, a deletion is undone when another device changed the list and this device had not heard it (table 41, 125, 209, 293: the deleted block comes back together with the new one; live deletes both). It is the stated rule "a block too many can be deleted again", and it saves
  the new block. Limit 13 speaks only of the case without a waiting write. One sentence more would make it complete.
- "Both online, the same moment" (q3): one device kept the list, the other and the server were empty. It is the known case of one millisecond in limit 13; live empties all.

### Checked, and right
- **Point 1 of d97c304, full device** (q1, n1, n2, both directions): online no message. Offline the message and the card's sentence, both gone with "Saved". Back online before the message is due: never shown. Pressed again while it is on the screen: the old one goes, one for the new press comes.
  Another device's choice arrives first: it goes, and a lost ON is told. Another message that took its place stays. Refused by the server: said; allowed again: gone. Another account: shown nothing; back again, the choice still arrives.
  No "Saved" while the server had something else.
- **Point 2** (q8): empty everywhere in 4 of 4, also after a restart. **Point 3** (q3): the new block is kept with a clock 20 and 120 s behind. **Point 4**: the sentence is right.
- **The new rule for day templates**
  - The builder's table: 44 of 294 combinations repeated by me on this head and on live. All 44 give the builder's result on both sides: 24 as live, 20 better, 0 worse.
  - Not in the table: random histories with three devices, one or two blocks, skip a date, update from an entry, form, restart, another account, clocks off by up to 1 h. 40 on both versions: 34 end as on live (3 of them drift apart on both), 5 better, 1 worse (700, the must-fix).
    A first run of 16 on an overloaded PC was cut off after 13, 11 of them complete: 7 as live, 2 better, 507 drifts apart on both, 511 here only (not in 4 repeats).
  - No list wandered: 0 writes at rest in every complete history. Only in memory: which versions are known, and the mark of an emptied list. After a restart an unsent deletion of the last block comes back, as on live (limit 10).
  - "Add back" uses the same function; it is covered by the builder's spec, not by a probe of mine.
- **Privacy core**, new seeds, 20,000 histories each, model brought up to the new rule. "Accepted" = the server had that OFF.

| Histories | Last press OFF, ends ON | accepted by the server | without a message | devices differ |
|---|---|---|---|---|
| right clocks | 0 of 10,024 | 0 | 0 | 0 |
| right clocks, cut off | 0 of 9,963 | 0 | 0 | 0 |
| 2 s off | 0 of 10,036 | 0 | 0 | 0 |
| 1 h off | 0 of 9,917 | 0 | 0 | 0 |
| 1 h off, moved, cut off | 95 of 9,993 | 0 | 0 | 0 |
| 1 h off, with old versions | 393 of 10,038 | 0 | 0 | 3 |
| full devices | 178 of 9,951 | 0 | 178 (not in the model; the app says it at the press) | 0 |

  95 is known limit 6. With old versions an accepted OFF was undone for a time in 861 histories, known limit 1. The model has no second copy of the templates, so it cannot show the must-fix.
  Card, new seed: 70 steps, 140 comparisons with what the partner reads, 0 say less, 0 page errors.
- **Merge**: every code line and test line of 50cf576..6ae42cb is in the merge once; apart from the token index.html differs only in the order of one line. My Day files, my-day-morning.spec.js and docs/RELEASE_20261225d_MORNING.md are the same. One token, 20261225-morning-privacy; the older names stand in comments and in the retired list.
  Pins recomputed: web 6df2e699, bundle 4cfb0d88, rules 14031b8f, equal to ci.yml. Count 1,621 = 1,502 + 53 + 66. www/ equal. Known-failures list unchanged. No test weakened.
  Messages together at 390, 320 and 320 with 200% text: "Not saved. You are offline" below and the sharing or full message at the top stand apart, all buttons can be pressed, no sideways scroll (`probes/notice/`).
- **Rollback** to 6ae42cb and forward: settings kept, sharing stays OFF, goals saved by live arrive, 0 writes in 8 s idle, no page errors. storage.js at 6ae42cb is byte for byte that of 50cf576, so the sentence on the owner's page is true.
- **Owner's page**: every sentence true and plain. It says nothing about the must-fix, and needs nothing when that is fixed.
- **Faults planted by me**: 6 of 6 caught (`mut-0.txt` to `mut-3.txt`). In mut-0 the line "SURVIVED" for fault 2 is a run that my own time limit cut off; repeated to the end it is caught.
- **focus-my-day-controls:350**: the builder says it can fail now and then, on live as well. It passes 10 of 10 here and 10 of 10 on live 6ae42cb, so I did not see it fail on live. But it failed in the builder's CI and once in the evidence of TASK-120, a branch without this release
  (the field was 13 px under the notice, line 363). So it is an unsteady case that this release does not cause. It is worth a look of its own, not here.

### Tests
- npm test: 3,210 tests, 3,209 passed, 1 skipped, 0 failed (117 commands). Lint 0 errors. Hosted CI 51832994817: 16 of 16 on this head, as checked by the coordinator; an earlier run on this head, 51826566136, ended red after two attempts; the first had case 350.
- settings-sync, partner-sharing-text and my-day-morning 119 of 119. Partner specs 52 of 52. household-my-day 21 of 21 (Meal Prep emulators).
- Planning and plan specs 164 of 164, My Day, routines and Focus 147 of 150, account specs 59 of 98, smoke 51 of 77. All failures are on the known-failures list.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, a really full browser storage (failing saves stood in). Clocks were moved in the page. The PC was very busy; the rate of the must-fix depends on timing.

### For the owner
- Not ready yet: one small fix in one line of code, a test, new pins, then a short recheck of that point.
- Sharing itself is safe in this version. The fault is about the list of day templates when three devices or tabs are open.
- As before: turn sharing on and off on the website only, until the Android app has its own update.

Gate after the fix: `approved` = held for the owner (privacy, sync). TASKS.md is not changed here. Nothing was merged or deployed, and no app code was changed.


## TASK-120 review — CHANGES REQUIRED (2026-12-24, head 6bfabec, base 4e8662b, live app 5288b29)
Independent review; the reviewer built none of it. Own worktree, own probes and faults, database emulator and made-up data only.
Evidence, probes and pictures: `D:/ChronaSenseQualificationEvidence/20261225-task120-review/`. Suggested fixes for 120-1, 120-3 and 120-4: `proposed-small-fixes.patch` there (not applied on any branch).

**Verdict: the core is sound. No press that the screen accepted was lost, sent twice or changed in any test, and a device an earlier version left stuck is cured without a moment lacking a complete copy.
One must-fix: a new device whose history is too big gets no full-device message at all, and that is the person most likely to clear the browser. Two small should-fixes, one text error, and one limit that
needs a fix or the owner's written yes.**

### Must-fix
- **120-1. A new device over the limit does not say that it is full** (index.html:4380, `accountingFullState`).
  Repro: new device, 7,200 short entries (also 1,000 entries with 700,000 characters free), Start, Stop, reload. The app shows no entries, two changes wait, and the message is "Accounting is unconfirmed.
  Your original pending operation is retained; saving and editing wait for confirmation", with "Check now" and "Keep server version". The older card below it does say "Saved on this device — awaiting sync" with the session. Nothing says that the device is full, why the history is missing, or not to clear browser data.
  The same on a stuck device where IndexedDB does not work. Pictures: `over-limit-new.png`, `far-over-limit-as-built.png`.
  Why: the first download waits in its slot, the record itself is small, so `accountingHasRoom()` is true and nothing counts as stuck. The function then says "not full", though the last drain ended `storage-full`.
  Harm: an empty app without a reason invites clearing the data or reinstalling, and that deletes the waiting sessions. Change 3 of the task asks for exactly this message.
  Fix: the coordinator remembers whether its last drain ended full; `accountingFullState` uses it. Tried in the browser: "Storage on this device is full. 2 changes are saved here but not sent yet.
  Don't clear your browser data.", also after a reload, and "Keep server version" is gone. Add a test with a first download that does not fit even once, before and after a reload.

### Should-fix
- **120-2. On a full device one Break, Switch, Focus, Undo or edit stops all logging until there is room** (index.html:4758 `ordinaryCaptureAllowed`, with the new line in accounting-command.js:246).
  Repro: 199,000 characters free, line at 200,000. Break, Stop, Start, Stop. The live version sends all of it. The new version keeps the Break and refuses every later Start and Stop, also after reloads: 0 of 3
  later sessions taken. With only Start and Stop it is 3 of 3.
  Judgment on the "blocked Stop" limit: **should-fix, not a blocker.** The refusal is shown, the running session goes on with its start, and nothing accepted is lost. The live version has the same rule offline. But
  offline ends by itself and a full device does not. It also starts about 200,000 characters (roughly 240 entries) earlier than the live version's own wall. At that wall the live version loses the presses, so there the new one is better.
  Fix, one of two: (a) while the record has no room, refuse these actions before they are kept, in plain words, so that Start and Stop go on working; this changes acceptance point 2, where they are kept.
  Or (b) let such a change use the kept room down to 60,000 when it is the first one waiting. Not tried. Otherwise the owner accepts the limit in writing.
- **120-3. A full device freezes at every press and at every 30-second check** (accounting-command.js:1340, `lightenFirstDownload`).
  4,000 entries, 78 finished changes in the record, busy PC, live to new: one send attempt 37 to 1,726 ms, the 30-second check 1,684 to 4,620 ms (longest freeze 2.4 s), Start 2,040 to 3,761 ms, Stop 1,242 to 3,507 ms.
  Why: `alone(op.id)` reads and parses the whole record again for every finished change, before asking whether it is a first download at all.
  Fix, one line before it: `if (op.input.name !== 'hydrate-accounting' || op.input.compacted) continue;`. Tried: 1,630-2,020 ms becomes 451-583 ms. A phone will be slower than this PC (not measured).
- **120-4. The fault CI found is still there for the new key itself** (accounting-command.js:235, `keptRoom`).
  If `ta3-accounting-room-v1` cannot be read, `keptRoom()` throws, and every submit throws with it. The press stays in its slot, but nothing is sent, on a normal device too. Any other unreadable key is fine now.
  Fix: read it in a try/catch and treat it as "not decided". Also refuse a value below 60,000: today "0" is accepted and keeps no room. Tried: sent normally; 118 of 118 accounting unit tests pass.
- **120-5. DECISIONS #79, known limit 2, is wrong: "Start and Stop can follow each other without limit".** Each press takes 3,400 to 4,800 characters. From 230,000 free, 28 sessions were stored; then a press
  existed only in the page. At the smallest line (60,000) it is about 7 sessions (calculated). After that a reload loses the press, as before the task, and nothing in the app makes room: a delete waits too.
  The live version stored 3 sessions in the same setup. Fix: write the real numbers. The page-held message is right.

### Nits
1. A device with less than 60,000 free stops sending at once, where the live version still sent at 40,000. #79 says so.
2. The archive step waits for IndexedDB without a time limit while it holds the account lock. If the open never answers, sending stops until the next visit. Presses are still kept, and the next visit heals.
3. The line is not decided anew when an older version used up the room in between. The new version then sends nothing until there is room. Rare.
4. At 320 px and 200% text the page-held message fills up to 60% of the height and needs scrolling. The buttons are reachable.
5. The refusal of a blocked press still reads "Changing time waits for your retained accounting operation" (older text).
6. The "applied" and "waiting" cures work only while the same account is signed in; a second account's stuck download waits for that person.

### The ten questions
1. **Loss.** Nothing lost, doubled or moved. Coordinator walk: 780 runs, about 11,850 presses, about 5,030 crashes at any storage write or just after a server write, room at, one below and one above each limit and at zero.
   Browser: Start, Stop, check-in, Focus, Break, Away, Switch, Undo, edit, delete; reloads, two tabs, an old tab beside a new one, offline, account A to B and back.
2. **Cure.** 14 cases (waiting or applied; IndexedDB missing, never answering, failing, full, returning a changed copy, losing the row, healthy): a complete copy existed at every moment, and the session arrived once.
   8 page kills and three tabs at once: the same. The archived copy put back by hand opens in the live version. All kills fell before the archive write; the moment between archive and replacement is covered by the lost-row case and the builder's unit tests.
3. **Limits.** Honest about the blocked Stop, wrong about "without limit": 120-2 and 120-5.
4. **Normal device.** Same behaviour. 2,000 entries, back to back, middle of 6: Start 3,835 to 3,362 ms, Stop 4,153 to 3,647 ms, memory 40 and 40 MB, stored 3,457,693 to 2,619,803 characters. Measuring the used space costs
   under 0.1 ms. At 4,190 entries the live version reached its wall after the first sessions, so there is no fair before; new: Start 6,680, Stop 7,048 ms, no freeze between. The PC was fully loaded, so only the comparison counts.
5. **Rollback.** True in both directions, with waiting Start and Stop, Undo, Break, Switch and Focus: the previous version sends each once. The stated revert order (3, 2, the key fix, 1) has no conflict, and the unit tests pass at each step.
6. **Unreadable keys.** One left: 120-4.
7. **storage.js.** Needed: the new line comes before the browser's own refusal, which used to remove the spare copy. Minimal. By reading, no path removes a copy that is not proven to be in the confirmed log.
8. **Adapted tests.** None is weaker. entry-validation: loads the new helper. notification-reliability: a stand-in for the new function. accounting-storage-durability: only the wording.
   accounting-superseded-start: waits for an empty queue, then the same checks; a stuck queue fails it. zz-ref-deref: a fixed limit of 5,000 for both forms instead of a ratio, which is stricter.
9. **Message.** Rendered at 320, 360 and 390 px, 100% and 200% text (24 pictures): no cut words, no sideways scrolling, buttons at least 44 px, gone when nothing waits. Wrong only in the state of 120-1.
   "Keep server version" pressed three times on a device over the limit lost nothing.
10. **With TASK-115** (ef559e1). No conflict in logic. Conflicts only in version tokens, the test chain in package.json, the DECISIONS end, CURRENT_RELEASE and the CI count and pins. On the trial merge: npm test 3,211 tests, 3,210 passed, 0 failed, 1 skipped; full-storage, message, history and My Day specs 35 of 36;
    three accounting specs and zz-ref-deref 57 of 59. The three failures come from the loaded PC and passed when repeated (details under Tests).
    **TASK-115 first, if it is ready**, because TASK-120 goes back once more. The second one then needs one new common version token (accounting-command.js too), both test files in the chain, both old tokens retired, the new wider count
    (1,527 before main's own changes) and new pins; rerun the accounting, full-storage, accounting-idle-read and My Day specs and CI. origin/main has since moved to 7cea182 (TASK-122: tests and records only); 6bfabec merges into it without conflict.

### Tests
- CI 51712789135 is on 6bfabec: 16 of 16 jobs. Accounting 905 of 905 (323, 415, 167). Wider suite 1,522: 1,296 passed, 226 failed, none outside `scripts/ci-known-failures.json`. That file is unchanged. The counts 905 and 1,522 (+25) are right.
- npm test here: 3,195 tests, 3,194 passed, 0 failed, 1 skipped.
- 80 sessions on a new device with 4,190 entries, on 6bfabec: passed (16.4 min on a loaded PC).
- Accounting suite here, on a PC at 100% load from other work: 901 of 905. Storage, message, focus, account-switch and break specs: 137 of 183; 45 of the 46 failures are in the known list. The other failures, each looked at:
  - accounting-staged-effects:103 (3 times): the test jumps the clock 45 minutes, and the normal check-in, which runs every second, fires before the test stops it. The block start moves, the session start stays right. Then 68 of 68 on this branch and 68 of 68 on the base.
  - accounting-qualification-closure:294: the browser does not report the forced page crash in time. The same on the base: 8 of 16 fail there, 10 of 16 here.
  - accounting-qualification-closure:513, accounting-undo-refusal-retry:159 (page closed), focus-my-day-controls:473: passed when repeated. For 513 the cause was not looked into further.
  - On the trial merge: accounting-superseded-start:146 ran out of its 30 seconds (6 of 6 with 90 seconds), accounting-account-successors:129 (6 of 6 when repeated), and full-storage-message:77.
- **full-storage-message.spec.js:91 (new test) can fail on a slow computer.** It reads the server once, right after Stop. In the failed run the Stop was still in the send queue, so nothing was lost; 5 of 5 on both trees when repeated. Let it wait for the server (`expect.poll`), or CI will fail one day without a fault.

### Not verified
A real phone, the Android app, Safari and Firefox, a screen reader, real accounts, the live database. SMOKETEST.md by hand. household-my-day.spec.js (needs the Meal Prep emulators). Phone usage and scheduled blocks on a full device
over several days. Speed on a quiet PC. A page kill exactly between the archive write and the replacement.

Gate for the next round: `approved`, held for the owner. It touches the accounting record and what is sent. Set the task back to `codex` with 120-1 to 120-5. For the recheck: the new test for 120-1, the drain time on a full device,
the unreadable line key, and the owner's decision on 120-2. Nothing was merged, deployed or pushed except this review branch.

---

## TASK-120 round 2, with TASK-115 — CHANGES REQUIRED (2026-12-25, head dc6e98b, live 50cf576)

Independent reviewer, did not build it. No app code changed. Synthetic data and emulators only. Evidence: `D:/ChronaSenseQualificationEvidence/20261225-task120-review/round2/`.

The store underneath is sound: no accepted press was lost, doubled or moved. The fault is in the screens above it. On a full device they say "Start and Stop still work" where that is not true, and work time then goes unrecorded or gets a wrong end.
Hard Rule 9 comes first, so this goes back once more.

### Must-fix
- **120-6. After a waiting Stop, My Day has no working Start** (daily-command-center.js:38; household-my-day.js:134-160 and its list; index.html `runningPlanItemId` 8984, `stopTimerForCompletedPlanItem` 8990, `startPlanItem` 12201, `useChip` 12242).
  Repro, real clicks at 390 and 1280 px: start a planned task with room, let the server confirm it, let the device become full, press Stop. The Stop is kept (0-20 is right later). The card still says "Tracking now" with Stop.
  Start on another task answers "A session is already active. Use its current controls before starting another task." No other Start is reachable, also not after a reload. 30 minutes of the next task were recorded nowhere.
  "Mark done" on the stopped task answers "The timer could not be stopped … Stop it, then mark it done", without end. A second Stop does nothing and says nothing; it does no harm. Picture: `card-new-full-start-other.png`.
  Why: these screens read the confirmed `running`; the waiting Stop exists only in the provisional frame. A device that was idle when it became full works: three sessions by real clicks, all right on the server.
  **This is the state in owner-2-storage-full.png. Fix it in this task, not separately.** The live version has the same fault offline and with 5,000 characters free. But offline ends by itself and a full device does not, and with 30,000 or 199,000 free the live version still sends and works.
  Fix: these screens and guards use `ordinaryProvisionalState()?.frame.running` when there is a provisional state. Test with real clicks: Stop, Start other, Stop, reload in between, Mark done; full and offline.
- **120-7. The "Timer was running" question never closes on a full device, and one answer leads to a wrong end** (index.html:7039-7067, `handleRecovery`).
  Repro: confirmed session running, device full, close, reopen. Either answer is stored as `recovery`, but the question stays and covers the whole app until a reload. A second, different answer is stored too; with room again one of them stays behind as "couldn't be matched".
  After "No, it was accidental" and a reload, Stop at 60 minutes is refused: "Storage is full, so this can't be saved yet. Your session is still running. New changes are not possible until there is room." With room at 180 minutes the entry became **0-180**.
  DECISIONS #79 keeps this action because "it records time already spent". That is true of "Yes, I closed it intentionally". "Accidental" records nothing and blocks everything. Live has the open question too, offline and at 5,000 free; at 30,000 free it works.
  Fix: without room, "accidental" closes the question and keeps no command; "intentional" is kept and closes the question at once; no second answer. Correct the row in #79. Test both answers, then Start and Stop.
- **120-8. Focus from a running session near the line ends the session, then says "Nothing was changed"** (focus-mode.js:1191-1193 and 914).
  Repro: running session, 300 entries, 17,000 to 24,000 characters above the line. There is room for `enter-focus` (session logged and stopped), then `focus-start` is refused: "Storage is full, so a Focus session can't be saved. Nothing was changed." At 28,000 it fits. Picture: `focus-two-steps-22000.png`.
  The logged time is right, but the person believes the session still runs. Fix: ask for the room of both commands before the first, or do both in one.

### Should-fix
- **120-9. "Storage on this device is almost full. Your time is still saved and sent." is also shown when there is no room any more** (index.html:5865). Then the next press is not sent. It stands beside "Storage is full…". Dismissed (7 days), nothing is said at the line until a press waits. Show it only while `accountingHasRoom()`.
- **120-10. accounting-staged-effects:1355 now depends on timing.** This branch failed 9 of 18 runs alone, live 0 of 18. After one refused write `lastDrainFull` stays true until the next send attempt, so `syncPhoneUsage` returns false (index.html:3073, 17428). The Focus session still arrived every time looked at.
  The phone usage is asked for again at the next check, 15 minutes later (by reading). No time is lost, but CI will fail one day. Fix: send once before giving up, as index.html:4475 already does for a person's press, or let the test wait for that.

### Nits
1. Seven of my 18 deliberate faults in accounting-command.js are not caught by the unit tests: `lastDrainFull` for any account; no second read after the archive (record, and slot); `makeRoom` ignoring an account change; refusing a write that makes the record smaller; finishing with all the room; not looking at the room again after an import. The code is right in each place.
2. "Start and Stop still work" is also said when less than one press (about 4,200 characters) is free. By reading.
3. "Show" says "Started offline — awaiting sync" on a full device that is online (index.html:4870).

### The eight checks
1. **Round 1.** 120-1, 120-4 and 120-5 are done; 120-4 with eight unreadable or odd values. 120-3: the change is there, the builder's times were not measured again. 120-2 is done in the functions, but 120-6 and 120-7 bring the same harm back.
2. **Action table.** Refused with nothing changed on screen, in storage or on the server, typed text kept: clear a day, rename, Away, Switch, sprint, Undo, bulk update, and the builder's rows. Kept, still there after a reload, sent once with the right times: quick save, same as last, common, form and sleep log, leaving Focus, Focus work end, Focus during Away, Away during a Break, break without logging, Stop.
   Wrong: recovery (120-7) and Focus from a running session (120-8). The quick-retro row was not finished.
3. **TASK-115 beside it.** Every deliberate fault in its slot copy, page-held presses, order, length comparison and queue is caught. Random runs with two tabs: 880 runs, about 13,300 presses, 5,100 crashes, 66,000 answers compared with a full read: nothing lost, doubled, changed or hidden.
4. **Owner picture:** 120-6, before release.
5. **Nearly full device.** It stops sending about 200,000 characters earlier than live: about 240 short or 155 long entries. A device already past its line sends nothing more, though live would still send for a while, and nothing in the app makes room until TASK-055 B2. For the early notice see 120-9.
6. **Changed tests.** None checks less. accounting-storage-durability now names both held changes and the text; the steadied tests check as much or more. The builder's three load-dependent tests pass alone on this branch and on live, so they are not new faults.
7. **Suites:** see Tests. Pins (web, bundle, rules), the counts (2,474 = 905 + 25 + 1,544), the tokens and the `www/` mirror were worked out again and are right. Messages at 320 and 390 px and 200% text: readable, not cut, buttons reachable.
8. **Trial merge** with release/20261225c-privacy (1a4d2bf): conflicts in ci.yml, CHANGELOG, REVIEW, TEST_REPORT, package.json, two test files, index.html and its mirror. In index.html only version tokens. entry-validation.test.js needs both lists of names. No conflict in logic by reading. The merged tree was not run; it needs one new token, new counts and pins, and all suites again.

### Tests
- CI 51769695030 on dc6e98b: 16 of 16 jobs.
- npm test: 3,221 tests, 3,219 passed, 1 skipped, 1 failed (partner-view-freshness, busy PC; 3 of 3 alone).
- full-storage, -history, -message, accounting-storage-durability: 49 of 49. household-my-day: 21 of 21 on the third try; the first two failed while opening the page (time limit, then a refused connection to the test server).
- Accounting: 901 of 905, on a PC at 100% load from other work. The four failures: staged-effects:1355 is 120-10. superseded-start:146 runs out of its 30 seconds (3 of 3 on both versions with 120).
  undo-refusal-retry:159 passed 8 of 8 alone (live 2 of 4). stale-command:1848 waited 30 seconds for its result in vain; 8 of 8 alone on both versions, cause not looked into further.
- Focus and My Day: 190 of 225. 34 of the 35 failures are in `scripts/ci-known-failures.json`; my-day-timeline:336 passed 2 of 2 alone on both versions.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database. The merged tree. The drain times of 120-3. SMOKETEST.md by hand, except its full-device item, whose line "Stop and Start still work" fails by 120-6.

### For the owner
- A nearly full device stops sending earlier than today (about 240 short entries). What is logged stays on the device, but the app offers no way to make room yet. TASK-055 B2 is needed soon.
- Today's live version also has 120-6 and 120-7, offline and when almost no storage is left.

Gate for the next round: `approved`, held for the owner (accounting record, sending). Back to `codex` with 120-6 to 120-10. Recheck: the three must-fixes by real clicks, full and offline, and all suites after the merge. Not merged, not deployed.

## TASK-120 round 3 — CHANGES REQUIRED (2026-12-25, head 50b6ae1, diff dc6e98b..50b6ae1, live 50cf576)

Independent reviewer, did not build it. No app code changed. Synthetic data and emulators only. Evidence: `D:/ChronaSenseQualificationEvidence/20261225-task120-review/round3/`.

120-6 to 120-9 are fixed for Start and Stop, with the right times on the server. Two small things remain. The first is the harm of 120-6 again, this time for Away, Break and Focus.

### Must-fix
- **120-11. Near the line the app lets Away, a Break or Focus begin, but then cannot end it on screen, and nothing can be started any more** (index.html:4711 `stageAccountingChange`, 4454 `accountingRoomRefusable`, 4468 the words; focus-mode.js:1192).
  Repro, real clicks at 390 px, no other change in between: running session, 16,500 characters above the line, Away "Lunch" is accepted. After 10 minutes press "Back to work". The end is kept (10-20 is right later), but it no longer fits to be sent.
  The card goes on: "Lunch · Away · 15:00 · Back to work", also after a reload. A second press answers "Storage is full, so this can't be saved yet. **Away is still on.**" That is false, its end is stored. Start on another task answers "A session is already active. Use its current controls".
  The next 30 minutes of work were recorded nowhere. Live, same clicks and same free space: Lunch 10-20 and the next task 25-55 are on the server. Picture: `pictures/away-near-line-new-1.png`.
  Measured: Away and a Break are stuck when begun at 16,500 and free at 19,000. Focus from idle is stuck at 16,200 and at 18,000. The same happens at any distance if other data fills the device during the Away.
  DECISIONS #79 accepts that such an end "blocks all", and rounds 1 and 2 let that pass. But here the app itself allows the start a moment before, and it need not.
  Fix: ask for the room of the start AND its end: 32,000 for `start-away`, `start-break` and `focus-start`, and three commands for Focus from a running session. Tried in a copy (`suggested-120-11.patch`, without the Focus part): no start that was allowed got stuck.
  Also, while an end waits, do not say "Away is still on" or "Your break is still running"; say that the end is saved and waits. Test with real clicks: start just above the line, end, Start other.
- **120-12. "Everything you logged here is sent" can be false** (index.html:5909-5910, `roomNoticeWanted` 4419).
  Repro: a change of this device was not applied because another device logged meanwhile, and is kept for review. Then the device reaches the line. The notice says "Everything you logged here is sent", directly above "Stop · Phone B · 9:50 → 10:00 (10m) — not applied … Kept for review". Those 10 minutes are on no server. The "almost full" notice says "Your time is still saved and sent" in the same state.
  Whoever believes it may clear the browser data. Pictures: `pictures/held-full.png`, `held-low.png`. Fix: leave that sentence out while anything is kept for review. Live has no such notice.

### Should-fix
- **120-10 is not finished: accounting-staged-effects:1355 still depends on timing.** As it stands it failed 5 of 42 runs here, on a busy PC, and 0 of 20 on live beside it.
  The cause is new: the extra send lets an automatic refresh in first, so the phone usage depends on that refresh and not on the Focus change (line 1381). It does no harm: with that one line relaxed, 24 of 24 passed, 1 of them with the refresh first, and all times were right. But CI will fail one day. Fix the test (accept a refresh that follows the Focus change), or take the dependency before the extra send. No endless sending: one extra try per check.

### Nits
1. The "one question, one answer" guard (`_recoveryAnswered`) can be taken out without a test failing. Closing the question already stops the second press, also online. Harmless.
2. DECISIONS #79 says 11 sessions fit at 120,000 characters. Measured here: 26 at 230,000, 15 at 120,000, 7 at 60,000. The conclusion stays.
3. #79 says the gaps do not offer waiting time. That holds for a session the server already had. A session started and stopped while everything waits is offered as untracked. Logging it is refused, so nothing is doubled. Offline live does the same.
4. The status line of a second tab can say "1 change" while 2 wait, until it is drawn again.
5. With a Stop held only in the page, a second Stop says "Your session is still running" beside "Stop not saved yet".

### The ten checks
1. **120-6: fixed for Stop and Start.** Two tabs, full and offline: the second tab knows of the Stop at once, starts the next task, and the first tab stops it: 0-20 and 25-35 on the server. Neither tab can start over the other. `shownTimer` was compared with a fresh answer at every call in all 20 screen cases, and while the account changed in one open page (4 cases): never stale.
   Another device logs meanwhile: what waited is kept for review with "Log this time", the same as live offline. Heartbeat, pings and the crash question were right in every run. A partner sees the server's state, so an old session shows as running until there is room (by reading; the same offline).
2. **Page-held Stop:** words and button are true. Closing the page warns, and the session then runs on.
3. **120-7: fixed.** Both answers, full and offline, also for a session whose own Start waits, a second question, and a check-in that was due: right times, no loss when the ping is not recorded.
4. **120-8: fixed.** 11 amounts of room from -20,000 to 45,000, each from running and from idle: never half done, "Nothing was changed" only when true. Quick retro right.
5. **120-9** fixed, except 120-12. **120-10** see above.
6. **Changed tests:** the new expectation in accounting-idle-read is right, because the old one described the fault. The stub in notification-reliability only adds a name. 14 fixes undone one by one: 13 turn a test red, the other is nit 1. Known-failures list unchanged.
   stale-command 516 and 768: 12 of 12 alone here and 12 of 12 on live, and both passed in the full run. Load, not this branch.
7. **Sending line:** keeping 200,000 is right, and the numbers are plausible apart from nit 2. The text about it is true and plain, but should also say what 120-11 is about.
8. **TASK-115's gains are there.** Idle: the same number of storage reads and draws. While a timer runs, the waiting state is asked for about 2.5 times as often (40 against 16 in 15 s). That costs 1.7 ms against 1.3 ms with a 2.5 to 3.7 million character record: not noticeable.
9. **Pins, counts (2,494 = 905 + 25 + 1,564), token and `www/`** were worked out again and are right. Messages at 320 and 390 px with 200% text: whole, not cut, every button reachable by scrolling.
10. **Trial merges, not committed.**
    TASK-116 (6ae42cb): conflicts in ci.yml, CHANGELOG, REVIEW, TEST_REPORT, household-my-day.js, index.html (8 places, only version tokens), personal-day-boundary-web-runtime.test.js, and the two `www/` copies. In household-my-day.js keep both: `!!shownTimer().stopHeld` in the redraw key, and the new empty-day line. On the merged files: my-day-morning 53 of 53, full-storage-message and -screens 39 of 39, six unit files 83 of 83.
    Privacy release (2678410): conflicts in ci.yml, the three records, entry-validation.test.js (both name lists), package.json (both test lists), personal-day-boundary-web-runtime.test.js, index.html (8 places, only tokens) and its copy. storage.js merges by itself and keeps both sides. No conflict in logic by reading; not run.

### Tests
- CI 51795729099: 16 of 16 (checked by the coordinator).
- npm test: 3,229 tests, 3,228 passed, 1 skipped. Lint 0 errors.
- full-storage files and accounting-storage-durability: 69 of 69. household-my-day with emulators: 21 of 21.
- Accounting with the two related files: 913 of 920. Six failures are in the known list, the seventh is staged-effects:1355.
- Focus and My Day: 210 of 244. All 34 failures are in the known list.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the partner's screen itself, all other suites on the merged trees. SMOKETEST.md was not walked by hand. The PC was at full load all the time.

### For the owner
- A device that is nearly full stops sending about 240 short entries earlier than today. Start and Stop go on being saved there, about 26 sessions, but the app offers no way to make room yet. TASK-055 B2 is needed soon.
- If the phone is full and time is also logged on the PC, the phone's sessions come back later as "Kept for review", each to be added with "Log this time". That is so today without a connection, but a full phone stays that way for longer.

Gate for the next round: `approved`, held for the owner (accounting record, sending). Back to `codex` with 120-11, 120-12 and the test of 120-10. The next recheck can be short: these three, the full-storage files, npm test and pins. Not merged, not deployed.

## TASK-120 round 4, with TASK-116 — CHANGES REQUIRED (2026-12-25, head f4779a46, diff 50b6ae1..f4779a46, live 6ae42cb)

Independent reviewer, did not build it. No app code changed. Synthetic data and emulators only. Evidence: `D:/ChronaSenseQualificationEvidence/20261225-task120-recheck4/` (probes, logs, pictures, two suggested fixes).

The builder's points 1 to 5 hold in what I ran, and 48 random mixed histories came out right to the minute. Two things stop the release: a phone that can lock itself for good, and a way back that loses time. Both have a small fix that I tried in a copy.

### Must-fix
- **120-13. A full phone can lock itself for good when another device ends the same session** (index.html:4897 `throw Error('Missing provisional source')`; the error is kept at 5040, and then nothing is taken or sent).
  Repro: phone, session running, storage full. Stop it (or end Away or a break), Start "Next". On the PC, end the same session and log something. On the phone, Stop "Next". Then make room.
  The phone says "Stored time on this device could not be confirmed. Its original data is retained; logging is paused." It stays so after Check now, after reloads and with all storage free. No Start works any more. "Next" is not on the server, and the list offers no "Log this time" for it.
  Seen in 18 of 18 runs with the phone's Stop after the PC's (a plain Stop, Away and a break). With the Stop before it: Away and a break lock too, a plain Stop does not.
  Live, the same clicks and the same free space: everything is sent, nothing locks. 50b6ae1 locks as well; round 3 did not find it.
  Cause: an automatic refresh waits between that Start and that Stop. It is applied when the Start is already kept for review and the Stop is not yet. The drawing then looks for the Start, does not find it and throws.
  The line itself is old. Live can reach it too, but only offline, with a reload or refresh between Start and Stop (reproduced on 6ae42cb). On a full device it is now the normal course.
  Fix: one line before 4896, "if what it follows is kept for review, stop here" (`suggested-lockout-fix.diff`). With it 6 of 6 runs stay open and offer the time that is on no server. It also freed 8 of 8 phones that were already locked. I did not run the other suites on it. Test it with the refresh in between, full and offline.
- **120-14. There is no safe way back yet.** See "Going back" below. Needed before the release: a way-back build, tested and ready, and #79 limit 15 corrected.

### Going back to live 6ae42cb
**Plain rollback is not safe.** Reproduced with data written by f4779a46: 13 histories stopped logging, 9 others went on.
- *What happens:* online, live sends the end (or the log by hand). It then refuses the press after it (`ordinary-predecessor-unproven`) and keeps that and all that follows.
- *What the person sees:* "Accounting is unconfirmed. Your original pending operation is retained; saving and editing wait for confirmation." Check now changes nothing. Every Start answers "Changing time waits for your retained accounting operation". In some cases the card shows a session that cannot be stopped.
- *Is time lost?* What was pressed before is kept and arrives, with the right times, when this version is back (all cases). **What the person does while live is back is recorded nowhere.**
- *Who is hit:* any device, also with plenty of storage. It is enough to have ended Away, a break or Focus, or logged by hand, offline or on a full device, and then pressed Start or Stop before that was sent. Seen offline and full for Away, a break, Focus and a log by hand, and full for a switch out of Away.
- *Who is not hit:* a device with nothing waiting, with only Starts and Stops waiting, or with an end and nothing after it.
- *Cause:* live index.html:4650 accepts only a Start or Stop as what a press follows. This version keeps presses behind an end. A phone locked by 120-13 stays locked on live too.
- *The safe way back:* not 6ae42cb, but 6ae42cb with a small forward fix in index.html (about 25 lines, `suggested-way-back.diff`): `prepareOrdinaryAccounting` as in this version, with `accountingLeftBehind` and the two lists of names, and the line of 120-13. Tried on the same data: nothing blocked, all times right, new sessions recorded, locked phones freed. It also frees a device that plain live had already stopped. It needs its own release token, the `www/` copy, pins and a test run.
- *Why must-fix:* a rollback is done in a hurry, for everybody at once, and it would stop logging without a word about lost time.
- The builder's rollback test uses 50cf576, not live (tests/full-storage-support.js `PREVIOUS`), only offline data, and does not press anything on the old version. Change all three.

### Should-fix
- **"Keep server version" on an end with presses behind it.** Offline, after Away or Focus was ended and the next task logged, the line offers it. After "Confirm keep server" the device takes nothing any more, also online and after a reload (`captured-time-needs-resolution`), and the next task stays behind it. Live blocks the same way for Focus, but could not have later presses behind it. Do not offer the button while something waits behind that end. Nothing is deleted.

### Nits
1. Offline, the line says "saving and editing wait for confirmation" while Start and Stop work. Live says the same behind a waiting Start.
2. At 200% text the notes "… has ended" and "… has already ended" stay small; the refusals grow.
3. With two accounts on one browser, the second one reads "Everything you logged here is sent" while time of the first still waits there. True for that account, but not a reason to clear the browser.

### The builder's points
1. **120-11: fixed.** Begins only with room for the end; a waiting end counts at once; a second press changes nothing; the next task starts, also after a reload. Refused on an ordinary device: never seen.
2. **120-12: fixed** (nit 3).
3. **120-10: fixed.** staged-effects "failed Focus fact": 40 of 40, both accounts, with and without the refresh first. The app was at fault, the test was not weakened.
4. **Merge with TASK-116:** both sides kept. my-day-morning 53 of 53, full-storage-morning all passed.
5. **Later faults:** fixed; their tests pass. The change of the refresh is sound for what it touches; 120-13 is another place where a refresh gets in between.

### Other checks
- **Random histories:** 48 of 48. Each 16 steps of Start, Stop, switch, Away, break, Focus, reload, page closed right after a press, full at four amounts of room, offline and back. The server had exactly what the screen had shown, nothing doubled, nothing left waiting. The first 8 used a wrong Focus length and a wrong rule for Stop in a break in my own model (2 differences, explained, both right in the app).
- **Another account on the same full browser:** neither sees or sends the other's time; both right at the end.
- **Two devices, offline:** right, the same as live. A Start still running when the other device overtook it has no "Log this time"; live does the same.
- **Changed tests:** none weakened. The new expectations describe the fault of 120-11 as fixed; learning-my-day-focus only got the existing helper for lost answers; the three unit tests got names for their benches.
- **Pins** worked out again: equal. `www/` identical. Token new, no old token left in index.html. Known-failures list unchanged.
- **Messages** at 320 and 390 px, 200% text: whole, no sideways scrolling. A short note can lie over the lasting message for some seconds.

### Tests I ran
- npm test: 3,229 tests, 3,228 passed, 1 skipped. Lint 0 errors.
- full-storage, -history, -message, -screens, -morning: 73 of 73. full-storage-ends: 55 of 55 (in two overlapping parts). my-day-morning: 53 of 53.
- Some of my own probe runs show "failed": a helper of mine called a function that live does not have. The cases were run again, except "Keep server version" on live for a break.

### Only read, or not verified
- Hosted CI 51842134667, 16 of 16: read in the builder's record, not run again. The accounting and wider suites were not run here.
- The two suggested fixes were tried only with the histories above.
- Focus taken over by another device while its end waits here: my probe did not complete the take-over.
- A real phone, the Android app (a way back there needs its own build), Safari, Firefox, a screen reader, real accounts, the live database.

### For the owner, before release
- Do not go back to today's version after this release. Use the prepared way-back build.
- Today's live version can also lock a phone: offline, Stop, Start, reload, Stop, while the PC ended the same session. The line of 120-13 fixes that too, so it is worth releasing soon.
- As before: a full phone keeps saving, but the app offers no way to make room yet (TASK-055 B2). If time was logged on the PC meanwhile, the phone's sessions come back as "Kept for review".

Gate for the next round: `approved`, held for the owner (accounting record, sending). Back to `codex` with 120-13 and 120-14. The next recheck can be short: those two, the full-storage files, npm test and pins. Not merged, not deployed.

## TASK-127, offline check-in and "Timer was running" — CHANGES REQUIRED (2026-12-25, head bb48cda, base f4779a4, live 6ae42cb)
Reviewer: Claude (independent, did not build it). "Ran" means I ran it: real app files, real database SDK and rules in the emulator, made-up data. "Read" means code only.
"Merged tree" = this branch with TASK-120's current head d6ce5a0 (its round 5 and the privacy release), made in a temporary folder. In index.html only version tokens conflicted.

The main fault is fixed: offline and on a silent network Start and Stop are kept with their times and arrive once. No entry was doubled in any run. Two faults in the app and one release condition are left.

### Must fix
**M1. After a check-in and a Stop on a silent network, the phone can lock itself for good if another device stopped the same session earlier.** index.html:4910 (`throw Error('Missing provisional source')`).
- Ran, without any trick: A runs, network goes silent, check-in is sent at 34, Stop at 35. The PC stopped A at 20. Phone online again: 5 of 8 runs ended with `ordinary-source-unreadable`. No Start is taken; a reload does not help. Saved data stays.
- With a screen redraw forced in the middle of a write: 2 of 2. It depends on the moment, so the builder's own case (offline-checkin.spec.js:194, PC stops at 20) can pass.
- On the base f4779a4 the same steps do not lock (2 of 2): the Stop is refused there. So this change newly opens the way. The cause is TASK-120's 120-13, already fixed there (ad622b9).
- Fix: merge TASK-120's current head; no new code. On the merged tree: 6 of 6 free, four of them with the forced redraw, and the times are offered with "Log this time". Add a test: check-in kept, Stop, PC stopped earlier, forced redraw.
  **This branch may not go live without that fix.**

**M2. On a silent network a Stop pressed within 4 seconds after the check-in is dropped when the page is closed or the phone is locked in that wait.** index.html:5128-5146, 5159-5169.
- Ran: Stop, page closed 1 s later, opened after 1 minute: the timer runs on, no word, no question. Stop, phone locked 0.5 s later, looked at after 3 minutes: the timer runs on; the message is only "Changing time waits for your retained accounting operation".
- During the wait the screen shows nothing. Pressing Stop at the check-in sound and putting the phone away is a normal thing to do.
- Opened after more than 2 minutes, the question offers the time of closing, which is right to within those seconds.
- Live does the same, so it is not a new loss. But it is the loss this task is for, and acceptance point 2 ("at once", "kept over a reload") does not hold there.
- Smallest fix, tried on a copy: when the page becomes hidden, end the wait at once and keep the press behind the check-in (patches/wait-ends-when-hidden.patch, 3 lines). Both cases then gave one entry, 0 to 31. Add both as tests, and correct
  DECISIONS #84 ("the press is taken instead of refused").

**M3. Release condition: the way-back build does not know this data.** See "Going back".

### Going back
Tested with way-back-task-120 at 6a9e627, five kinds of data written by this version: check-in + Stop; + next session ended; + next session running; "Yes" + next session; "No" + Stop + next session.
- **It handles none of the five.** Offline it refuses every press ("Checking your confirmed time"). Online it sends the check-in or the answer, then stops at the press behind it (`ordinary-predecessor-unproven`) and takes nothing more.
  Nothing is lost: when this version is back, everything arrives with its own times (5 of 5). A check-in alone, or presses made while the app knew that it was offline, are handled.
- What it lacks (patches/way-back-needs.patch): 1. `WAITING_CHECKS` (`ping`, `recovery`) in `accountingFollowable`; 2. its branch and `without` in `accountingWaitingBefore`; 3. the same list in `follows` of `prepareOrdinaryAccounting`;
  4. `seen` in `ordinaryProvisionalState`; 5. the three TASK-127 rules in timer-command.js.
- Tried: with exactly these, 5 of 5 were read, took new presses offline and online, sent all with exact times, and went forward again. Overtaken by another device was not tried there.
- Its test must name the new build (`NEWER`), and #84 must say "go back only to that build", as #79 does.

### The eight points
1. **Exact, once (ran).** 30 random histories on one device (Start, Stop, check-in due, close with Yes/No or both, reload, offline, silent, full, reconnect): 30 right. 18 on the merged tree: 16 right; the other two came from my script, which closed the page before the
   app's one-second tick; with the tick both are right. The wait: M2. A second press in the wait does no harm, but shows a refusal although the first one was taken.
2. **No reply, press taken (ran).** Answers 2.5 to 9 s late, presses 0.3 to 4.5 s after sending: one entry each, exact. Check-in written but answer lost, and the PC took over and stopped later: only the PC's entry; the phone's copy is archived with a notice.
3. **Refused or overtaken (ran).** 34 random histories with two devices on the merged tree: no minute twice, every minute the phone kept is logged or offered, or runs on the PC; the next Start and Stop worked. A next session behind an overtaken Stop is
   kept for review with "Log this time", not logged by itself. The same on the base.
4. **"Timer was running" (ran).** Both answers, both orders, twice, offline, silent, online; no false question after a clean exit in any history. Rules 4, 7 and 8: read, the guard and the restore order are untouched. A device that only follows makes no check-in.
5. **Sound (ran).** Work: none at 24 minutes, one when due, two after the next interval, no extra one when back online; offline and silent. Focus, break and Away: none, and nothing is left waiting. The base made no sound offline. After a reload offline an overdue check-in sounds once more.
6. **Old stuck devices (ran).** Free at once, except one blocked online by "Yes" then "No" and first opened offline: "Checking your confirmed time — nothing was changed", free at the first online start. Note: true, rare, documented.
   Break, Away and Switch refused while a check-in waits: note. The session runs on and can be stopped, so the person can still end it at the right time. "Starting Away waits for your retained accounting operation" is true but not plain.
   An Away begun offline still blocks the next Stop until online (#79, as before).
7. See "Going back".
8. **Tests and records.** Not weakened. The four long-timer cases keep every expectation with a change that still blocks, and four new ones show the new behaviour. notification-reliability said "no connection" for a device that was meant to be online. wall-observation got one name.
   `www/` equal, pins worked out again and equal, known-failures unchanged, token new in history, every script and style file changed since live has a new one.

### Should fix
- After an overtaken check-in the review lists the same time twice: "Ping · 9:00 → 9:34" and "Stop · Session A". Pressing "Log this time" on the first logs it as "Work block", without the name of the task. No time is doubled (ran, both orders). Offer it only on the Stop.
- No test covers Focus, break and Away sounds, or a page closed in the wait.

### Tests
- npm test: 3,234 tests, 3,233 passed, 0 failed, 1 skipped.
- offline-checkin, accounting-long-timer and all full-storage files: 236 of 237. The failure, full-storage-ends:203 "full: Away is ended although a log by hand waits", passed 5 of 5 alone; an Away was still being sent when the test looked, and this PC was fully loaded.
- offline-checkin on the merged tree, without the cases that need the released version: 20 of 20.
- Hosted CI 51867915791, 16 of 16: from the coordinator, not checked here.

### Not verified
A real phone and a real lock screen (simulated by the page's hidden event and clock), the Android app, Safari, Firefox, a screen reader, real accounts, the live database, all other suites on the merged tree, SMOKETEST.md by hand, ESLint.

Evidence: D:/ChronaSenseQualificationEvidence/20261225-task127-review/ (harness/, raw/, logs/, patches/).
Gate when fixed: `approved`, held for the owner (accounting and timer state). The recheck can be short: M1 and M2 on the tree with TASK-120, the way-back build with the five kinds of data, pins. Nothing was merged, pushed or deployed; the candidate's app code was not changed.

## TASK-128, and TASK-120 + 127 + 128 as one release — CHANGES REQUIRED (2026-12-26, head 0bca80d, base 27ab5f1, live next e83c715)

**TASK-128: CHANGES REQUIRED (one must-fix). Combined release: CHANGES REQUIRED, for the same point only. Way back (way-back-task-128 at 08abd2d7): APPROVED as it stands, with 128-6 as a note; it is used only together with a release, so run its cases again after the fix of 128-1.**

The rule itself is right. Where it applies, no minute was lost, doubled or logged by itself, in my own random histories too. But it does not cover every way in which a session begins on the phone.

### Must fix
**128-1. Work that goes on after a break is lost without a word when another device ended that break and stopped.** timer-command.js:283 (`break-already-ended`, `span: null`), index.html:5823 (`accountingBegan` knows only a Start, a switch and two Focus commands).
- Case (ran, offline and full): "Work" with a break. The phone loses the internet; the break ends there at 20 (by hand, or by itself when its time is up). "Work" goes on. The PC had ended the break at 15 and stopped at 17. Phone online at 55.
  Server: Work 0-5, Break 5-15, Work 15-17. The phone is idle, offers nothing, and says only "This Break already ended on another device. No time was added twice." **Work 20-55 is nowhere.**
- Before that the phone says "Work · Running · saved here, waiting to sync". Live and 27ab5f1 lose the same time offline (ran), but live shows "Break, remaining 00:00" and never promised it. With full storage live kept it in my run: the end of the break was sent and Work ran on from 20. So this release makes a promise that it does not keep.
- If the person had pressed Stop, that Stop is offered (ran). Only the session that still runs is lost.
- Also found by the random histories: seeds 56, 57, 93 and 102. Every loss of worked time in them is this one.
- **The same with Focus rounds that follow each other by themselves** (`focus-end-break` with a next round; accounting-command.js:1478, index.html:5823). Phone offline, round 1 to 25, round 2 from 30, the other device ended round 1 at 16, phone online at 45: Deep 30-45 is listed as
  "Focus · time not known", with "Archive" only. That is the words and the fault of TASK-128's own description. Not run on live; by the description of TASK-128 such a Focus blocks there.
- Wanted: both follow the rule of #85: go on if nobody has any of the time, else be offered with the known start. Test both, with the break ended by hand and by itself.
- docs/RELEASE_TASK_120_STORAGE.md says "your next session is not lost" and "What nobody else has is listed". Not true until this is fixed.

### Should fix
- **128-2. The end that is offered can be hours after the app was closed.** index.html:5842. "Next" from 25, last seen at 40, app closed, opened at 205, PC stopped "Work" at 35: the phone offers Next 35-205 in one tap and does not say that it was closed. It knows the 40: past four hours it does say
  "last seen running at". A closed app asks "Timer was running" after 2 minutes everywhere else. Say it here too, or offer up to the last seen moment. Nothing is logged without a press. Live offers nothing here. The owner page should name it.
- **128-3. The message "already covered by tracked work" is not true when the line was archived a moment before** (index.html:6048, `current` is null). Ran: Next 35-55 archived, then pressed on an old copy of the line: "That time is already covered", and it is not. Live has the same path (read, not run). Rare.
- **128-4. DECISIONS #85, point 6, is not what the app does:** "If the Stop is archived without logging, the line of the Start offers the time again". When the Start is kept for review it does not (ran: Next 30-40 is offered nowhere after "Archive"). The person chose that, so correct the text.
- **128-5. Planted faults that no test noticed:** the Focus limit in `accountingBeganTail` (index.html:5841), the start after a saved check-in (:5840), the time of a kept Stop instead of "now" (:5837), the search in the history in `inStop`, the time in the Focus notice, and the proof that a Focus landed (timer-command.js).
  The code is right in what I ran. The first three decide which minutes are offered, so they deserve a test. The other three (an "I closed it" kept as a recovery, and two that only change whether the timer is shown as paused) matter little.
- **128-6. A test of the way back is unsteady, and it shows an old display fault.** "the way back, opened offline, with the next session that goes on" (overtaken-start.spec.js:271) failed 3 of 13 times here ("Start timer" never comes). Cause, from the recording of the first failure and a direct test: on the way-back build, **and on live e83c715**, a plain Stop pressed offline
  is kept right, but My Day keeps the strip "Next - Tracking now - 0m - provisional" with "Stop", also after a reload, until the phone is online. It looks right only when a check-in waits in front of that Stop, and that depends on timing. Ran on three builds: the Stop is exact on all (Next 25-40 on the server),
  a second press adds nothing, and **this release shows it correctly**. So no data fault and not worse than live. Make the test force the order (or press Start in the other panel), and say in the way-back page that this display returns.
- Note: the rest of a break that another device ended first (17-24 in seed 58) is not offered; the rest of an Away is. Live the same. Name it as a limit.

### The ten points
1. **Two and three devices (ran).** About 98 different random histories (one phone, one or two others; Start, Stop, break, Away, take-over; offline, silent, full) against my own count of the minutes: no minute twice, every worked minute logged, offered or running, except 128-1 (seeds 56, 57, 93, 102). Seed 58 is the break in the note below; seed 11 needed one more "Check now" after a silent network. My count does find faults: on 27ab5f1 it reports lost work in seeds 14 and 18, which are right on this version. Also right: a third device that starts in the same moment as the phone sends (4 of 4, two of them with the phone's request held back 1.5 s: the server refuses the second one, the time is offered); two phones that were both offline, in both orders;
   six hours offline, then it goes on; the clock 15 minutes forward (kept as pressed) or back (Start is not taken, as before); an account switch while it waits and while it is kept (nothing crosses). A server that only looks idle cannot be overwritten: every write carries the revision it was planned on.
2. **"Log this time" (ran).** Same time sent twice from an old list, on this version, 27ab5f1 and e83c715: always one entry on the server. The two earlier ones keep a second command, one millisecond lower, and the server check settles it. The builder's account is right. For the message see 128-3.
   Two different devices do not offer the same press. Two entries written in the same instant by two devices are detected afterwards, not prevented; unchanged.
3. **One line per time.** Hiding needs a kept Stop that covers the whole span, so time that exists only on the hidden line stays visible. No loss found, except by "Archive" (128-4).
4. **Changed tests.** Correct readings, not weakened: full-storage-overtaken (Focus now has the stricter expectations of the others), full-storage-ends Away (the session arrives by itself), MF3 (one line; the old copy logs nothing), heldStop (setting and Start in one step),
   the file limit (index.html is 1,049,394 bytes, over 1 MiB). The forced refresh and the "No" question: right in both orders, 160 of 160.
5. **Unsteady.** The three formerly unsteady cases: "Log this time" 30 of 30, refresh and resumed session 20 times each, all variants 160 of 160. **MF6 is the test, not the app:** 30 of 30 here. I forced the order (check-in 1.5 s later): 2 of 2 fail in the builder's way, and the app is right: one kept Stop,
   15 minutes offered once, nothing waits. The page has then already heard that the session ended, so there is nothing to check in. A person sees nothing odd. Make the test force its order.
6. **Focus on a network that never answers (ran, real 60 s limits).** Screen open for 180 s. Live: still open after 240 s, so not worse. Closed 1 s after the press and opened again: Focus 0-20, once, on both.
7. **Planted faults.** Command files, unit tests: 17 of 19 caught. App with the matching browser tests: 9 of 18 caught (one of them a unit fault that got through). Nine were not noticed by the groups I ran (not every group for every fault): see 128-5.
8. **Way back.** See below.
9. **Owner page.** Plain. Not true in 128-1, not complete in 128-2. The rest agrees with what I saw.
10. **Mechanics (checked).** `www/` equal; every changed script and style file has the new token, which never existed before; service worker, rules, Functions and known-failures list unchanged; hosted run 51921377519 is 16 of 16 on 32bc76a, after it only TASKS.md and TEST_REPORT.md changed.
    Hard rules: the merge, gap, view-date and heartbeat code is not in the diff; the device guard of the check-in is kept and one condition stricter; no build step or framework.

### Way back
- 08abd2d7 has the app files of 52428f6 byte for byte; one test helper and the records differ.
- **The coordinator's judgement is right: a gap in the test, not in the app.** I had the same red run and cause before I read the message; 1 of 4 failed here on 55b10fc. On that build a check-in comes due offline and on a silent network: it is kept once, Stop and Start behind it are taken,
  and the server gets Work 0-40 and Next 45-60, exact, also after going forward (4 of 4 runs). With a sprint in front the Stop is refused in words and the session runs on, as documented. That comes from the sprint, not from the check-in.
- The test still catches a real fault: I let a Stop through behind a sprint, and all 3 answer cases went red. It no longer notices a check-in that is kept many times; that is not its subject, and it was kept once in my runs.
- **Git, by the page's steps:** e83c715 (and plain live 6ae42cb) on main, this release, way back, forward: the tree is exact each time, every step a normal push. A second way back and forward works too.
- Data: the cases with a next session that goes on, one kept for review, and a Focus with a next session, opened online and offline, and one not sent yet: nothing blocks, new time is taken, nothing doubles, and going forward offers all of it again. All right, apart from the unsteady case 128-6, where the Stop was kept as well (seen in the recording). A Stop pressed at twelve different moments around a due check-in: 12 of 12 exact.
- Accept 128-6 or fix the display there; it is live today.
- 128-1 will probably change the app files. The way back drops such a session as it does today, so it should not need new files; run its seven cases again with a break and a Focus round.

### Tests
- npm test: 3,270 tests, 3,269 passed, 0 failed, 1 skipped.
- overtaken-start.spec.js in full: 46 of 47; the one is 128-6. "The PC started a Focus that still runs" 20 of 20.
- ESLint: 0 errors. `www/` check OK. Web pins worked out again: equal for 0bca80d and 08abd2d.
- Hosted: way back 51941082054 on 08abd2d is green; 51935640783 on 55b10fc was red as described.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, SMOKETEST.md by hand, and the pin of the Android bundle (the hosted run builds it). The other full-storage, offline-checkin and long-timer files were not run again here on the release; they are in the hosted run.

Evidence: D:/ChronaSenseQualificationEvidence/20261226-task128-review/ (logs, my test files in harness/, git-rehearsal.txt).
Gate when fixed: `approved`, held for the owner (timer state and accounting). The recheck can be short: 128-1 in both forms, the random histories, the way back. Nothing was merged, pushed or deployed; the app code was not changed.

## TASK-128 round 2, and TASK-120 + 127 + 128 as one release: final check — CHANGES REQUIRED (2026-12-26, head 45ae951, live next e83c715)

**TASK-128: CHANGES REQUIRED (one must-fix, one condition in one line). Combined release: CHANGES REQUIRED, for the same point only. Way back (way-back-task-128 at 08abd2d7): APPROVED, no new build needed; two sentences are missing on the owner page (R2-2).**

128-1 is fixed: in no run did work vanish. But the fix goes one step too far: it starts work again that the person had stopped, when nobody pressed anything here.

### Must fix
**R2-1. A break that runs out by itself on a device nobody touches starts "Work" again, although the person ended that break and stopped "Work" on another device.** timer-command.js:290 (`startStands` is asked for an automatic end as well), with :286.
- Case (ran): Work from 0, a 10 minute break from 5 on the laptop. The laptop loses the internet. On the other device the person ends the break at 12 and stops at 13. On the laptop the break runs out by itself; nobody presses anything. Internet back at 55.
  Server: `Work` **running since 16**. My Day shows "Work · Tracking now · 55m" and says nothing about it. Stop at 60 writes **Work 16-60: 44 minutes nobody worked.** Every device of the account gets that running session.
- Also when the app was closed, is opened at 40 without internet, and the internet comes at 55: Work runs since 40, Stop at 60 writes Work 40-60.
- Right already: opened with internet, or the internet back within a minute (nothing starts).
- **Live (e83c715) and 27ab5f1: right in all four cases** (idle, "This Break already ended on another device"). So this is new in this round, and worse than live.
- It contradicts the release page ("If you do nothing on this device after another device ended the session, the session just ends here too"), DECISIONS #85 limit 6, and the comment at timer-command.js:224 ("A ticker carries no user intent"). The next Focus round that begins by itself is, rightly, only offered.
- The review of round 1 asked for this ("go on if nobody has any of the time ... ended by hand and by itself"). For "by itself" that was wrong; the builder did what it said.
- Wanted: work after an *automatic* end does not go on by itself; it is offered from its known start. After a press of "End break" it goes on, as now.
  Tried on a copy, `op.input.observation?.facts?.automatic !== true &&` in line 290: nothing runs, and "Work 16-55" is offered with "check before you log it". Nothing is lost for a person who did work on. That is an idea that was tried on these four cases only, not a tested fix.
- Then: the four "over by itself" cases (overtaken-second-half.spec.js:50-52) expect the offer; add the two cases above; one line on the release page and in #85, point 9.

### Should fix
- **R2-2. The release page is not right for a break on the way back** (ran, back and forward).
  (a) An end of a break that is still *unsent* when you go back: that build settles it as "already ended", and the work after it (20-45) is **not** offered again after going forward. Live does the same today. The page says "it is offered again as soon as this version is back"; that holds for "Next", for Focus rounds and for "No", not for this.
  (b) An end of a break that is already *kept for review* is offered there as "Break 30-45", though it was Work. Logged there, it is counted as a break. After going forward it is right again. Say: log these after going forward.
- **R2-3. "Timer was running" can stay on the screen with two buttons that do nothing.** index.html:7482 (returns when `view.conflict`). Seen 4 of 5 times in the case "both devices end one Focus in the same millisecond": the question covers the page, so "Keep server version" cannot be reached.
  Opening the app again removes it, then "Keep server version" and "Confirm keep server" work, and "Next" goes on from 25. So nobody is locked in, and the case is close to impossible by hand. Close the question when a conflict comes, or say on the page: open the app again first.
- **R2-4. Tests for minutes that are offered.** Not noticed: the end of a next Focus round (index.html:5839), the 15 second note (`setInterval(noteAccountingRan)`: every test calls it by hand; I checked that it runs), and in the unit tests "this end of a break did reach the server" (`NOT_LANDED` at timer-command.js:288). The code is right in all three. One line each is enough.
- R2-5. When Focus rounds do not follow by themselves, the end of the pause is still listed as "Focus · time not known", with only "Archive". No time is missing; the line says nothing useful.
- R2-6. A second way back is an ordinary commit, so for going forward after it `git revert -m 1` is refused. Without `-m 1` it works, and the files are exact. Add that to the page.

### The eight points
1. **128-1 is closed, apart from R2-1.** By hand: Work goes on from 20 and arrives as Work 20-60 (ran). Not seen in any history: work lost, doubled, or logged by itself. Covered: end of a break by hand and by itself, Focus rounds, switch, switch in the middle, Away, break, check-in, "No"; offline, full and silent; app closed in between.
   The answers to the long-timer question (past four hours) were not in my own runs; they are in the hosted run.
2. **The two statements are true.** *Rest of a break:* not offered (17 to 20 in the example). It is break time, never work; the work after it is always there. The app itself does not say it, only the release page does: enough. *Focus round:* the app says "Deep · 9:30 AM → 9:45 AM is no longer running", why, and that it is not logged yet, with "Log this time". Plain, and no work time is lost.
3. **Random histories, my own:** 123 fresh seeds with a new oracle and new kinds of steps (breaks and rounds that end by themselves, check-ins, switches, Away and break begun here, app really closed, waiting time, the right *name* for every offered minute). No loss, no doubling, nothing blocked, new time always taken.
   Five seeds were first reported (2004, 2017, 2044, 2048, 2061). All five were my oracle: it counted a Focus round on after its 25 minutes, or took the screen ("Work") for true after Away was pressed offline. Corrected, all five pass. My histories cannot see R2-1, because they count what the phone shows as worked; the direct cases found it.
   *84 and 123:* explanation right. The script counts Focus on because the screen is still open after the press. The builder's proof by time is not reliable, though: here 84 passed with 7 seconds and failed with 22, 123 passed with both. The server has Focus 0-31 from the other device, and nothing real is missing. My own histories wait for the screen.
   *11:* explanation right. Forced with my own case: same millisecond, the phone waits, "Check now" does not help, "Keep server version" does. One second apart, and rounds that end by themselves on both devices, block nothing. **Live blocks in all four cases**, so this is better than live.
4. **The Stop after a check-in: right, and it was never live.** With a real check-in that came due: here the Stop is taken ("Later" 70-101); on 27ab5f1 it is refused with "Not applied: another device changed this first" and the session runs on. e83c715 does not have this code (it came with TASK-127); there the same story is stuck earlier. A check-in that really is under way is still waited for.
5. **Changed tests: right readings, none weakened.** Work 20-22 was worked and had been lost. "Concurrent End: switch": the PC's end came a quarter of a second later, the phone's "Reading" has all of the time, so nothing is left to wait for; entries and timer are still checked. Way-back case: that build shows no "Start timer" there, which the test now checks before it uses the call behind Start; live is the same.
6. **128-2 to 128-6 and MF6 are closed.** Planted faults: unit tests 7 of 11 caught, browser tests of the new file 9 of 16. The two that the builder calls harmless are: without the limit of a round, the app still records the end itself; a second line for "No" would only show the same minutes twice, and logging one empties the other. Mine that were not noticed are the three in R2-4 and backups: in the browser tests the end of a break behind a kept change (it is then offered instead of going on), the conflict display on a full device, one about "No", one about a session that is only changed; in the unit tests the missing proof of another device, the check against other logged time (the offer checks it again) and the same for "No".
   The two paths without a test are low risk: `inStop` without the history search lists one time twice, but it can be logged only once; the time in the Focus notice is only text.
7. **Way back: approved.** Own cases with an end of a break (goes on, and kept), Focus rounds and "No", each unsent and kept: nothing blocks, new time is taken, nothing doubles, forward offers it again, except R2-2 (a). The note `ta3-ran-until` is ignored there. Git: with e83c715 first and with plain live 6ae42cb first, the trees are exact at every step, all normal pushes, twice back and forward.
   After R2-1 is fixed the way back needs no new build; run its break cases once more.
8. **Owner page:** plain. Not true in R2-1 and R2-2; the rest agrees with what I saw. **Mechanics:** `www/` equal; web pins worked out again and equal (1ec8e45b, way back 30e7efd0); every changed script and style file has the token 20261226-overtaken-start, which is not live; rules, Functions, service worker and known-failures list unchanged; ESLint 0 errors. Hard Rules: the merge, gap, view-date and heartbeat code is not in this round's diff; the device guard of the check-in stands; no build step. #9 (time) is R2-1.

### Tests
- npm test: 3,273 tests, 3,272 passed, 0 failed, 1 skipped. Hosted 51957791009 (45ae951) and 51941082054 (08abd2d7): 16 of 16 each, commit checked.
- The PC was fully loaded by other work during all browser runs; nothing failed for that reason.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, SMOKETEST.md by hand, the pin of the Android bundle (the hosted run builds it). The full suites of TASK-120 and 127 were not run again here; they are in the hosted run. The condition in R2-1 was not run against the whole suite.

Evidence: D:/ChronaSenseQualificationEvidence/20261226-task128-recheck/ (logs, shots/, harness/, git-rehearsal.txt).
Gate when fixed: `approved`, held for the owner (timer state and accounting). The next check can be short: R2-1 in its four cases, the break cases of the way back, pins. Nothing was merged, pushed or deployed; the app code was not changed.

## TASK-128 round 3, and TASK-120 + 127 + 128 as one release with its way back: final verdict — APPROVED (2026-12-27, head 6b629aa, diff 381b01e..6b629aa, live next e83c715)

**TASK-128: APPROVED. No must-fix.**
**Combined release TASK-120 + 127 + 128, with the way back way-back-task-128 at 08abd2d7: APPROVED. No must-fix.**
Gate: `approved`, held for the owner (timer state and accounting). Nothing was merged, pushed or deployed; the app code was not changed.

R2-1 is closed: a break that runs out on a device nobody touches starts nothing any more. No run lost, doubled or logged time without a press.

### Must fix
None.

### Should fix (none blocks the release)
- **R3-1. "Never runs on" is not true for the "Work" that the app begins by itself when a phone opens it, if the presses before it did go through.** timer-command.js:326-333 asks `startStands` only when the change before it was not applied.
  - Case (ran, offline): Work from 0; Stop 20, Start "Next" 22, Stop 30, all by hand; the app begins "Work" itself at 35. The PC had stopped the first Work at 17. Back at 55: "Next" 22-30 is logged, and **Work runs since 35** without a press. Same after a break that was ended by hand (offline, closed, full, silent).
  - Not a must-fix: it is what the app does on every opening. With nothing on the PC, live also has Work running since 35. Opening the app is the last thing the person did on any device.
    The harm of R2-1 is not there: if the PC worked and stopped after that (38-40), nothing runs and the time is only offered.
  - e83c715 has no running session in this case, but it neither shows nor offers 35-55. 45ae951 runs it too.
  - Wanted: say it on the release page and in DECISIONS #85 (both say "never"), or ask `byItself` there too. That is the owner's choice.
- **R3-2. A useless line "Resume · Next · time not known", with only "Archive".** It appears when the answer "No, it was accidental" is kept behind a session that is kept too (seeds 7188 and 7217, and a direct case). The minutes offered beside it are right. Same kind as R2-5.
- **R3-3. Release page: git does not refuse `-m 1` the second time** (git 2.51). Both commands give the exact files, so the steps on the page work. The mistake came from my own review (R2-6).
- **R3-4. Tests.** "The person puts it away" clicks Archive until the list is empty, so it does not notice when `archivePingsWith` does nothing. Three more planted faults were not noticed, see point 7.
- R3-5. ci.yml:167 explains 2009, the number is 2059. The number is right (the hosted run checks it).

### What was checked
1. **R2-1: closed.** The four cases of the last review: nothing runs; Work 16-55 or 40-55 is offered, or nothing when there is nothing to offer.
   Own cases: 11 stories, each offline, closed and reopened, full, and silent, plus 4 with "Timer was running" (48). An automatic end was never taken for a press: not with a check-in, a switch or a late "End break" after it, nor with up to four more changes waiting. A press was never taken for automatic: "End break" pressed one minute late, before the clock saw it, goes on. A Start by hand behind an automatic end goes on, and the time before it is offered.
   12 of the 48 were first red. In 8 my expectation was wrong: a check-in or a switch is not taken while an end waits, so the work is offered as one piece. The other 4 are R3-1.
2. **Waiting check-ins: cause and fix are right.** The reported test: 60 of 60 under load (14 of 56 were red before). Time known only through a check-in is offered once, under its name (17-31 in my case); 27ab5f1 and 45ae951 offer it without a name.
   With nothing on the PC, five orders of check-ins, answer and Stop: nothing stays stuck, all time arrives.
3. **The seven red cases: it was the tests.** Four counted exactly three check-ins, and the app had made one itself. In the three with a Stop, a forced check-in with a new key restarted the wait, so the Stop was refused; the test read the message too early.
   *In real life:* no. During the wait the app tries again every second, always with the same key, so there is one check-in and the wait is not restarted. A Stop right after a real check-in, and right after "No" with a check-in overdue, is taken after 3 to 8 seconds.
   *What a person can see:* if the PC has already stopped the session and requests get no answer, a Stop pressed right after a check-in is refused after 5 seconds ("Changing time waits for your retained accounting operation") and the session stays on the screen. Later 17-31 is offered once. Not logged twice. 27ab5f1 and 45ae951 do the same. The same case on live could not be compared (my script does not fit that build).
   Changing the interval by force in that moment does block the device, here and on live; the app has no way to do that while a session runs.
   *plan-linkage-up-next:194* is on the known-failures list (line 159) and did not make that run red. All seven blocking failures are the silent cases; those and the one beside them pass here (8 of 8).
4. **Random histories: 120 fresh seeds (7100-7219)** with my own oracle; in 54 the person leaves at a known minute. 85 check-ins were forced in 42 histories, and in 24 some were kept for review. **0 lost, 0 doubled, 0 invented, no minute offered twice.**
   Three were reported: 7133 is my script (a Focus round that begins by itself may be offered); 7188 and 7217 are the line in R3-2, the time is right.
   *The builder's three seeds:* the explanation holds. 3026 and 3087 fail with a check-in forced in Focus and pass without it; I checked separately that the app makes none in Focus. 3041 passes when repeated.
   My check-in "right after the change was put aside" rarely hit its moment; that order rests on the builder's forced tests.
5. **R2-2 to R2-6.** R2-2, R2-3 and R2-5 closed. R2-4 closed (the tests are there). R2-6 is on the page, see R3-3. The new sentences are plain, and true except for R3-1 and R3-3.
6. **Way back: approved.** 14 cases, unsent and kept, there and forward again, with three new ones for a break that ran out by itself: nothing blocks, new time is taken, nothing doubles. The two limits for breaks are exactly as the page says. Git: exact files at every step, with e83c715 and with 6ae42cb live first, twice back and forward. Hosted 51941082054 on 08abd2d7 is green.
7. **Mechanics.** `www/` equal. Web pins worked out again and equal (6c47033a, way back 30e7efd0). Every changed script and style file has the token 20261226-overtaken-start, which is in no live version. Rules, Functions, service worker and known-failures list unchanged. Hard Rules: the merge, gap, view-date and heartbeat code is not in this diff; the device guard of the check-in stands; no build step.
   Planted faults: unit 5 of 6 noticed, browser 5 of 9. Not noticed: the one-minute rule for automatic ends, `archivePingsWith` (R3-4), settling an empty check-in, the name from the check-in alone, and leaving out minutes of a change that still waits.

### Tests
npm test: 3,274 tests, 3,273 passed, 0 failed, 1 skipped. Hosted 51989452971 on 6b629aa: 16 of 16, first attempt, commit checked. The PC was fully loaded during the browser runs.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, SMOKETEST.md by hand, the pin of the Android bundle (the hosted run builds it). The full suites of TASK-120 and 127 were not run again here; they are in the hosted run.

Evidence: D:/ChronaSenseQualificationEvidence/20261227-task128-recheck2/ (logs, harness/, git-rehearsal.txt, mechanics.txt).

## TASK-121, the app opens without a network — CHANGES REQUIRED, two must-fix (2026-12-25, head 4bb67dc, live 6ae42cb)
Reviewer: Claude (independent, did not build it). "Ran" means I ran it against the real sw.js and app files, in Chromium 149 with the database emulator and made-up data. "Read" means code only.

The worker is sound: network first, whole sets, always removable. It could not be made to keep the app closed. But the main use, opening offline with a running timer, ends at a dialog that cannot be closed,
and the stored set can stay mixed after the browser has repaired itself.

### Must fix
**M1. Opened offline with a running timer, more than 2 minutes after closing, the app cannot be used.** (Older fault in the app; this release turns it from rare into the normal case.)
- Ran, real clicks: closed for 1 minute, Stop works. Closed for 20 minutes, "Timer was running" covers the whole screen. Neither "Yes" nor "No" closes it. Stop and Start cannot be reached until the app is online.
- Same on live 6ae42cb (closed 5 and 20 minutes), but live opens offline only within 10 minutes of the last visit. Acceptance point 4 (open offline, stop, start) therefore holds only within 2 minutes. The builder's tests reopen
  within 2 minutes and call the functions directly, so they did not see it.
- Time: the answer is kept and sent. "Yes" after 25 minutes of work gave one entry, 0 to 25, exact. The moment of a Stop that could not be pressed is not recorded.
- Pressing "Yes" and then "No", likely when nothing seems to happen, leaves the account blocked ALSO ONLINE (`observation-session-changed`): a new Start is refused, "Check now" does not help. "Keep server version", then "Back up and use
  saved version" clears it. The entry was right. "No" and then "Yes" came out well. Both orders gave the same on live.
- Cause: index.html:6864-6872. For a timer that was started online, handleRecovery() queues an observation and closes the dialog only when the server has accepted it. A timer started offline takes the other path (6848-6853) and works (ran).
- Smallest fix: see "Check-in fault" below; it is the same cause, so one accounting task for both (red zone, owner's gate). TASK-121 should not go live before it. If the owner wants it live earlier, that is the owner's choice, and
  then the owner page must say it first.
- In TASK-121 itself: correct docs/RELEASE_OFFLINE_OPENING.md ("Start and Stop pressed without internet are kept ... one exception"), DECISIONS #83 (Known limits), SMOKETEST 12.1 (close for 5 minutes, not seconds), and add a test that
  reopens after more than 2 minutes and clicks the visible buttons.

**M2. A stored set can stay mixed until the next release.** sw.js:222-229 and 239.
- Ran (harness/t4-lag.mjs): the new page arrives with one versioned file still old, as when a release is still spreading. The set takes the file from the browser's cache and is marked complete. The browser repairs its own copy after
  10 minutes; three later complete online starts ran the right file. The set was not repaired: offline still opened the new page with the old storage.js. The check for "same set" compares only the 19 files without a version.
- It can happen: GitHub's servers ignore `?v=`. A made-up `storage.js?v=<random>` was answered from their cache (x-cache HIT, age 1). So the token does not guarantee the new file. How often a release is half spread was not measured.
- storage.js is the file that saves time, and the task says "never a mix". Live repairs itself after 10 minutes; this does not.
- Smallest fix, tried on a served copy: in line 223 compare all own files, `wanted.filter(isOwnFile)`. It reads the browser's cache only (`force-cache`), no request. The set was then repaired at the next start. Add this case to the spec.

### The nine points
1. **Mixing.** Release during a visit, cut download, two tabs: builder's tests pass here (ran). A new sw.js during a slow opening, 4 tries: no mix. Worker stopped by force while opening from the set (files 11 minutes old): a mix in 4 of 4,
   the old page with the new storage.js, plan-authority.js and life-feed-model.js. With no network: not usable in 3 of 3, and a reload repaired it every time. The browser does not stop a worker that is answering, so this needs a forced
   stop. Live has the same kind of mix when a release lands during a start. Note, not must-fix. The builder's text says "was not seen"; it should now say what happens. Cheap protection: also keep the client id in the set's cache.
2. **Staleness.** No way found to stay on an old version while online. 404, 403, redirect and a hotel page with 200 pass through as on live and are never stored; 502 opens the set. Query, hash, index.html and the installed start address
   work offline and keep their address. On a line that needs 6 s per page answer, the new version came at the second opening; one later opening was old again. Only a line that always needs more than 20 s stays old.
   Older version after newer data: this release changes no stored format (read), so nothing can happen now. A later release that changes one must expect the previous version to open offline. Add that sentence to DECISIONS #83.
3. **Broken worker.** Eight faults released on purpose: syntax, error at the top, error in the handler, never answers, wrong page, not a page, stored files hang, stored files throw. Then the off switch or the real 6ae42cb sw.js. The app was
   back at the first or second opening every time. Worst: a worker that never answers costs 30 s twice; one that answers with a wrong page shows it once more. Entries intact. Rollback to 6ae42cb works; 4.3 MB stay, as documented.
4. **Hard Rule 9.** Offline Stop, close, reopen: kept. Two devices, the second stops the same session first: one entry, not two. The offline Stop (at 10 minutes) then gave way to the second device's later end (60 minutes), without
   a message in the status line; accounting rules, not changed here. Restore order and heartbeat code are untouched (read). Two accounts and signed out: builder's test passes here; no other account's data.
   Crash of the whole browser seconds after an offline Stop: that Stop was gone, on live too, because the browser writes local storage late. After 75 s it survived. An edit of an old entry is refused offline ("Checking your confirmed time").
   The page does not say so; add it to Known limits.
5. **Storage.** A write really refused by the browser (6 MB limit): old set whole, Start and Stop work, local storage and IndexedDB unchanged. **The 50 MB check never works in this browser:** Chromium always reports 10 GiB free. With a real limit of
   30 MB a second set was stored. Harmless, because a refused write is handled, but DECISIONS #83 claims more than it does. The files are not in the 5 MB that hold the person's time. Whether a phone short of space deletes
   everything of a site was not tested; the app already used the same kind of storage for sounds.
6. **Unchanged parts.** Pings, notification and sound code identical (read, and its tests pass). www/ identical. Of the index.html lines, all but the font link, the sign-in line with its two style rules and the new section are the token. ci.yml: count and
   pins only. No test weakened; one constant moved to the new token.
7. **Reopening within 10 minutes: the reason is right. Accept the cost.** I replaced `no-cache` by the browser's normal rule: after a release with one file cut, the offline app opened the new page without plan-authority.js. As built, it opened the whole
   old set. The cost is one round trip. A cheaper way exists (use the browser's copy when it equals the stored page, and then open the set), but it hides a release for up to 10 minutes and adds a path. Not worth it.
8. **Check-in fault: confirmed, the same on both.** See below.
9. **Owner page.** Plain, but not true on its main promise (M1). Also missing: edits are refused offline. "Leave it open for about 10 seconds" is right.

### Check-in fault (own task, not fixed here)
- What the person sees: "Saving…" when the check-in is due. After Stop, about 5 s nothing, then "Accounting is unconfirmed. Your original pending operation is retained; saving and editing wait for confirmation." The timer runs on.
- Ran on both versions, tab open, and closed and reopened offline: the same. The Stop is not kept anywhere. Online the timer still runs; the next Stop ends it at that later moment (stop pressed at 31 min, entry 51 min).
  So no entry and no start is lost, but **the moment of the Stop is lost** and too much time is logged until the person corrects it. A Start in that state is refused too.
- TASK-121 adds no new kind of loss, but the state can now be reached at any time instead of within 10 minutes. A timer started offline is not affected (ran).
- Cause: doPing() (index.html:6340-6351) queues the check-in as an observation; ordinaryCaptureAllowed() (4683-4686) then refuses every Start and Stop until the server has answered.
- Do NOT just loosen 4684: tried, the entry arrived right, but the device stayed at "unconfirmed" with a running timer.
- Smallest fix that worked in my trial: without a connection, doPing() queues nothing (a check-in writes no entry, it only moves the block clock); in handleRecovery() "Yes" goes through captureOrdinaryTimer('stop', null, null, recovery) and "No"
  closes the dialog and restarts the heartbeat. Result: Stop kept, exact, one entry (31 min; and 49.2 after "No"). My trial used navigator.onLine; the real fix needs the app's own connection state (`_timeAckOnline`, 2648), because of networks that
  never answer. It also has to keep the check-in sound without repeating it every second.

### Tests
Ran: offline-opening.spec.js 15 of 15; 83 unit tests of the touched areas, 0 failed; own probes (harness/, raw/). Not repeated: the full npm test and hosted CI 51842880172 (16 of 16, from the coordinator); pins not recomputed.

### Not verified
A real phone, the Android app, Safari, Firefox, real accounts, GitHub Pages with this worker, a really full device, how long a release is half spread on GitHub's servers.

Evidence: D:/ChronaSenseQualificationEvidence/20261225-task121-review/
Gate when fixed: `approved`, held for the owner (it decides which version of the app opens, and M1 is accounting). Nothing was merged, pushed or deployed; the candidate's code was not changed.

## TASK-121, the app opens without a network, round 2 — CHANGES REQUIRED, one must-fix (2026-12-25, head c647f8f1, round 1 4bb67dcf)
Reviewer: Claude (independent, did not build it). Same setup as round 1: real sw.js and app files, Chromium, database emulator, made-up data. "Slowed" means the processor slowed six times, about a slow phone.

M1 and M2 are done. The new worker rule of the builder is true and safe, but the same event opens one path that the records deny: a page from the stored set can be mixed by a healthy new sw.js. It is rare, one line stops it.

### Must fix
**M3. A page opened from the set takes the rest of its files from the network when a new, healthy sw.js takes over while it is loading.** sw.js, `openedFromSet` (memory of the old worker only) and `skipWaiting` + `clients.claim`.
- When: the page answer is slow (over 4 s) or 5xx, sw.js itself gets through, and the release changed sw.js. The off switch and a rollback are such releases.
- Ran, new sw.js asked for at once (`update()`), slowed: mixed in 9 of the 12 openings with a slow page answer and 4 of 4 with a 503. The old page ran with the new plan-authority.js and life-feed-model.js; up to 66 files came from the network,
  among them the day, plan and life-ledger sync files. storage.js, accounting-command.js and timer-command.js came from the set each time. Not slowed: 0 of 5.
- Ran, nothing forced: 1 of 37 rounds (13 files from the network), among them 10 with a second tab or an impatient reload. So it is rare. Round 1 (4 tries, not slowed) did not see it.
- Time: no loss seen. One real mix, this page with 45 script files of the TASK-127 build: Start, 12 minutes, Stop gave one entry of 12.03 minutes. What a mix does depends on the later release, so this proves nothing for the next one.
- Why must-fix: the task says "never a mix", and DECISIONS #83 says "A page from the set gets its files only from that set", "A healthy release does not do this" (measured only on pages from the network) and "this needs a forced stop".
- Smallest fix, tried (round2/trial-hold.patch): in openApp(), before `return found.page`, `event.waitUntil(new Promise(done => setTimeout(done, 20000)));`. The browser keeps the next worker waiting while the old one has work. Result: 0 of 13 mixed under
  the same forcing. The off switch still took over by itself, 20 s after the page opened, page left open or closed early. offline-opening.spec.js with the line: 16 of 16. It is in the old worker, so it also protects the off switch and a rollback.
- Also: a spec case (page from the set, slowed, `update()` at once: only files of the set), and correct the sentences above. Owner page: "sometimes the one after it" stays true.

### The six points
1. **M2: fixed.** My round 1 case (harness t4-lag) now opens offline with the right storage.js. The set was right after the first complete start. The spec case checks every 15 ms that a whole set exists; read and passes. Requests: the same as round 1,
   125 (11 minutes later, as live) and 2 (within 10 minutes; live 1, accepted in round 1). Start on this exact head, 100 ms per answer, 6 rounds, median: 11 minutes later 921 ms (live 956, round 1 928); within 10 minutes 783 ms (live 616, round 1 800).
2. **Takeover at the second opening: true.** Seen in 1 of 8 openings after an offline one (rollback): still waiting after 40 s with the page open, taken at the next opening. Meanwhile the page is the newest one, from the network, and works.
   Nothing stays unusable: hanging worker, then the off switch, 7 devices: open after 30 s, on 2 of them 30 s twice, then normal. Scripts missing after a hanging worker: not seen in these runs; the builder saw it.
   I removed one script at a time instead: without storage.js or accounting-command.js, Start is refused and nothing false is written; without timer-command.js, plan-authority.js or life-ledger-runtime.js, 12 minutes were saved exactly.
   A reload repaired it every time. The only mixing path left is M3.
3. **Changed tests: right, not weakened.** Off switch, rollback and "no room" still ask for the same end state; newWorker() fails after the second opening, which is the documented behaviour. The off switch still demands more than 25 s at the first opening, so the
   belt is really tested. "No room" now checks the full device apart from the release, which is cleaner. The fourth only waits for late modules and still asks for the exact same files.
4. **Forced stop as a documented limit: agree.** The browser does not stop a worker that is answering, a reload repairs it, and the protection puts the worker into ordinary online starts. The line of M3 does not bring that back.
5. **M1 tests: right.** Real clicks on the visible buttons, 5 minutes after closing (and a check-in due after 31), entries read from the server with their minutes. 3 of 3 pass in my own local merge of 3b24ba87 with the newest TASK-127 (1672872f). The builder
   showed that they fail without it. That merge has conflicts (index.html tokens and font link, package.json, count, pins); I kept the TASK-127 side for the test only. The real merge must keep the font link of TASK-121.
6. **Records.** Owner page, SMOKETEST 12.1: plain, true, with the TASK-127 dependency first. DECISIONS #83: true except the sentences in M3. www/ identical; pins recomputed, all three equal ci.yml; token 82 times in both index.html files.

### Tests
npm test: 116 commands, 3,190 tests, 3,189 passed, 0 failed, 1 skipped. A first run failed 23 cases of the vault tests, because this shell's TEMP was a short path (DEVLAB~1); with the long path all pass. offline-opening.spec.js 16 of 16.

### Not verified
A real phone, Android, Safari, Firefox, real accounts, GitHub Pages with this worker, how often a release day meets a slow line. Hosted CI 51874211640 is checked by the coordinator. TASK-127's code is reviewed elsewhere.

Evidence: D:/ChronaSenseQualificationEvidence/20261225-task121-review/round2/
Gate when fixed: `approved`, held for the owner, and only live after TASK-127. Nothing was pushed or deployed; the candidate's code was not changed.

## TASK-121, the app opens without a network, round 3 (short recheck of M3) — APPROVED (2026-12-25, head 550cad75, round 2 c647f8f1)
Reviewer: Claude (independent, did not build it). Real sw.js and app files, Chromium, database emulator, made-up data, a PC under full load. No must-fix.

**M3 is fixed.** My round 2 forcing on this head (page from the set, new sw.js asked for at once): 0 of 20 mixed, no file from the network.
Slowed 6 times: slow answer 6, 503 6. Normal processor: 4 and 4. The same script with the sw.js of c647f8f1 as control: 4 of 4 mixed.

### The five checks
1. **No blank or hanging opening without a debugger.** Own Chromium with no debugging port and no Playwright; a plain page opens the tabs, the app page reports itself. 391 openings and 69 quick reloads around changes of worker: next release,
   off switch, rollback to 6ae42cb, a worker that never answers and then the off switch; the page answered normally, after 6.5 s or with 503; up to four tabs at once, some closed after 0 to 1.5 s, more tabs opened while the next worker waited.
   0 blank, 0 unusable, 0 mixed (123 pages checked file by file, 90 of them from the set). Longest: 31 s, with the worker that never answers (the documented safety belt). With healthy workers one opening took 4.1 s, and pages answered after 6.5 s
   took up to 19 s when several tabs asked for the page at once. The builder's statement about the debugger agrees with what I saw.
2. **Not repeated by the builder after the 5 s, now run on this head.** Off switch and rollback take over by themselves, at the latest 63 s after the first opening of a round. During the hold a ping is shown (2.1 s for a 2 s ping) and a sound is answered. Closed early,
   reloaded, several tabs: see 1. A page that never asks for its last file (one name added to its list): whole and usable, the next worker follows after the limit.
3. **The new cases without the takeover time: right, but one thing is now tested less.** The three cases fail without the fix (builder's logs, my control). The unit test proves that the work ends. But `newWorker()` now restarts the browser between its two openings, so the spec
   can no longer notice a worker that waits for ever in a running browser. Reason is sound (Playwright's debugger); check 1 covers it for this release. Whoever changes the hold later must repeat that check (round3/fuzz3.mjs).
4. **DECISIONS #83: true, one sentence is incomplete (note, not must-fix).** "The new one waits up to 60 seconds" counts from the last page opened from the set. Every page closed early starts its own 60 s, also when it is reloaded. With such a tab opened every 3 s the next worker
   had not come after 110 s. The app opens all the time, whole; pages from the network do not extend it (read). It only delays an off switch while the server is not answering. Please add the sentence.
5. **TASK-127 merge.** 75bb2144 with a3ac2bde in a throwaway local merge: the 3 timer cases and the 19 offline cases pass (22 of 22), offline-opening.test.js 5 of 5 with the font link of TASK-121 kept. Conflicts in index.html (root and www/), package.json,
   personal-day-boundary-web-runtime.test.js, ci.yml and records; I took the TASK-127 side for the test only. That side of package.json lacks offline-opening.test.js: the real merge must keep it, or the font link is not guarded.

### Tests
npm test: 116 commands, 3,191 tests, 3,190 passed, 0 failed, 1 skipped. offline-opening.spec.js 19 of 19. www/sw.js identical. Pins recomputed: web, bundle and rules equal ci.yml.
My first off-switch runs showed "blank" openings: a fault of my script (a worker without a set shows the server's own 503 page, which did not report). Kept in round3/harness-fault/, repaired, run again.

### Not verified
A real phone, Android, Safari, Firefox, real accounts, GitHub Pages with this worker. Slowed processors only with a debugger on the page. The builder's rare lost last file was not provoked. Hosted CI 51894481241 is checked by the coordinator. TASK-127's code is reviewed elsewhere.

Evidence: D:/ChronaSenseQualificationEvidence/20261225-task121-review/round3/
Gate: `approved`, held for the owner (it decides which version of the app opens). Live only after TASK-127. Nothing was pushed, merged into main or deployed; the candidate's code was not changed.

## TASK-128, test-only commit 7559387 (parent e6e898c): the app's own check-in in the forced cases — APPROVED (2026-12-27)

**APPROVED. No must-fix.** The approval of the app (d61dd6c4, app bytes at 6b629aa4) stands: no app byte changed since. Gate stays `approved`, held for the owner.

### Must fix
None.

### Should fix (words only; does not block)
- **T-1. Of the 16 new cases, 8 have the check-in come and 8 check that none comes.** CHANGELOG.md says all 16 "have it come always". The 8 without one are those where the person ended the work here (Stop, Stop and next session, Away or break taken). The test itself is right about this; only the sentence is not.

### Facts
1. **Scope.** Three files: ci.yml, CHANGELOG.md, tests/overtaken-second-half.spec.js. From 6b629aa4 to 7559387 no app file, no `www/` file and not the known-failures list changed; no release hash pin changed in this commit. Mirror check: `www/` is byte-identical (125 files). `playwright --list` on the wider selection: 2075 tests, so WIDER_COUNT is right; 169 in this file, 16 of them new.
2. **The cause is right.** The old spec, the red test, 16 repeats with a print of every check-in: 2 red, 14 green. In both red runs, and in no green one, the app had made its own check-in at 55. Offered 17-55 with it, 17-19 without. The server had only Work 0-17 each time.
3. **It is not a hidden app fault.** The break pressed at 20 was refused, with a message, because a check-in was waiting. So Work ran on, on that screen, until the phone heard of the PC's Stop at 17. Offline the due check-in only sounds and is made as soon as the connection is back (DECISIONS #84, point 1). `accountingPingFits` allows it at the next one-second tick, unless the PC's Stop arrives first. `accountingPingTime` then offers the time from the last press to that check-in, less all confirmed time and all other offers (#85, point 11).
   - Nothing invented: the session did show as running here until 55, and nothing is logged without a press.
   - Nothing doubled: the two check-ins give one offer, 17-55, not 17-19 and 17-55.
   - Nothing logged is lost in either order.
4. **The tests still catch faults.** One fault at a time in index.html, 16 cases each, undone afterwards:

   | Planted fault | Red |
   |---|---|
   | Double offer: a check-in ignores minutes already offered | 8 of 16 |
   | Lost time: only the oldest check-in is offered | 4 of 16, **all four in the new cases** |
   | Wrong end: until now, not until the check-in | 6 of 16, 5 of them in the old cases |
   | Wrong end: the check-in is stamped when it was due (30) | 10 of 16 |

   The commit conceals nothing: the outcome it takes out of the old cases is now demanded in the new ones, and the lost-time fault above is noticed only there. `waited` is also stricter for a refused press (exact, was "at least").
5. **The new cases do force the check-in.** With the app never making one by itself, 8 of the 16 new cases are red, each because the expected check-in (minute 55, connection up, Work on the screen) did not come: answered "Work" (2), switch (2), nothing but the check-in (2), Away and break refused (1 each). The other 8 demand that none comes, for 2.5 seconds of a one-second clock.

### Notes
- **What a person can notice (known, not new):** whether 19-55 is offered depends on what reaches the phone first, the check-in or the PC's Stop. Without the check-in only 17-19 is offered, and the app says nothing about the rest. #85 point 11 implies this ("known only through the check-in"), but no numbered limit says it. Worth one sentence there.
- The new cases hold back requests and the screen refresh so that the order is fixed. They prove the result of that order, not how often it happens.
- "With a check-in by the app itself at the reconnection" is tested offline only, not for a network that never answers.
- The spec file now ends in a blank line without a newline. Cosmetic.

### Tests
The 65 forced check-in cases on 7559387: 65 passed, 0 failed. At most 2 workers, emulator and made-up data only.

### Not verified
The rest of the wider suite, npm test and the accounting suites were not run here; no app file changed. Hosted run 52171005950 was still going when this was written and is not part of this verdict: the release still needs it green. No real phone, real account or live database.

Evidence: D:/ChronaSenseQualificationEvidence/20261227-task128-testfix-review/ (list.txt, run1.log, old-repeat.log, mut-*.log, harness/). Nothing was merged to main or deployed.

## TASK-121 on the time release, and its way back: INTEGRATION REVIEW — both APPROVED, no must-fix (2026-12-27)
Reviewer: Claude (independent, did not build it). "Ran" = real sw.js and app files, Chromium, database emulator, made-up data. "Read" = code or git only.

- **release-offline-opening 3fbe739c: APPROVED.**
- **way-back-offline-opening 035ac30b: APPROVED**, for this release exactly. If the release gets one more commit, S1 must be done first.

### Must fix
None.

### Should fix
**S1. Every later merge must go into BOTH branches, with the way back made again on top of the new release.** The planned test-only commits 75593875 and d3723b59 are such merges.
- Repro (git, throwaway clone): 75593875 into the release only, then merge 035ac30b: `git diff --stat origin/way-back-offline-opening` prints CHANGELOG.md and tests/overtaken-second-half.spec.js. The owner page says it "prints nothing", so the owner would stop in an emergency.
- Both commits conflict in ci.yml on both heads, the second also in CHANGELOG.md. No app file changes. Expected WIDER_COUNT (arithmetic, confirm with playwright --list): release 2,105, way back 2,088. Pins stay.
- Owner page, order, step 3 says "If the time release changed after e6e898c, stop". It has changed. Name the new commit there.

**S2. The way-back build has the old sentence in docs/RELEASE_TASK_120_STORAGE.md.** After step 2 that file on main says "If something else went live after this release, stop", without the exception for TASK-121. Step 3 sends the owner to that page. Use the release's wording in the way back too.

**S3. Older fault, own task, does not hold this release: one press on "Save plan" can be missed without any message** (found while judging d3723b59). The same on live 6ae42cb2.
- Repro: Trends, no saved week yet, page scrolled to its end. Type a plan, type in a review box, then press "Save plan" straight away. Failed 4 of 4 on live and 6 of 6 on 3fbe739c, at 1280 and 390 px wide.
- Leaving the review box saves the review. "Nothing saved yet" (102 px) becomes a list of 58 px, the page gets shorter, and the button moves 43 px away under the press. No click, no message, plan not on the server. The text stays in the field and a second press saves it; after a reload it is gone.
- With one saved week already there: 0 px, saved. So it is a first-use case.

### The five questions
1. **Merge: clean.**
   - index.html is that of e6e898c3 plus only the reviewed lines (font link, sign-in line with two style rules, the new section) and the token. sw.js is byte for byte that of 2acf798e.
   - e83c7159 and e6e898c3 are ancestors of both heads. Way back: only sw.js and www/sw.js differ from e6e898c3, and only in the off switch from the release's.
   - www/ parity passes. Token 20261227-offline-overtaken is new; the test against shipped versions passes. The known-failures list and package-lock.json are unchanged.
   - Pins recomputed for both builds and for the off switch: all equal ci.yml. Counts: 3,019 - 912 - 18 - 7 = 2,082 and 3,002 - 937 = 2,065. Right.
2. **Together: nothing lost, doubled or invented** (ran, probe.mjs; every opening without a network came from the stored copy). Work runs, the phone loses the network, Stop and the next Start each after a new opening, the PC ends Work at minute 17.
   - Ordinary device, full device (30,000 characters free), and a silent network with a check-in waiting. Each time: PC's Work 0 to 17 once, the next session with its own times, the rest of Work offered once.
   - The same three with the way back in between and then forward again: the same result.
   - On the full device nothing was sent for 40 s online, until there was room. That is the time release's own code.
   - Mixed versions: after 9 changes of build no page had a file with another build's token.
3. **Way back: works** (ran).
   - One device through live, time release, release, way back, release, way back, release, with a session running across every change: 7 sessions, all exact. The new page came at the first opening each time. The copy and old worker were gone after 1 or 2 openings, as the page says.
   - A page of live left open with a waiting Stop, then release, and then way back: sent, exact, new build after reload.
   - A device offline for two days while the site changed three times: it opened each time from its copy; online, all 4 sessions exact and the copy gone.
   - Git, repeated: exact trees at each step, also back a second time, forward again, and the time release back too. Old main is an ancestor, so no force push. `git revert -m 1` is right.
4. **Owner page: true, plain and complete,** apart from S1. Both off-switch pins it points to are right.
5. **First attempts of the hosted runs: not from this integration.** Each had exactly one failure outside the known list.
   - week-names:451 failed on 035ac30b. Its index.html and all scripts are those of the time release; only the switched-off sw.js differs. This integration does not touch that path.
   - my-day-morning:194 failed on 3fbe739c with an error inside Playwright. Its code is unchanged here; 12 of 12 passed. The cause itself was not found.
   - overtaken-second-half:320 failed in the builder's local run, not in these hosted runs. That spec blocks service workers, and the builder's log shows it failing 3 of 40 on the time release alone.

### d3723b59 (test only): claim sound, change right
- **Seen in the hosted trace:** "element is not stable" twice, the page at 877, 790 and 812 around that click, and no "Plan saved" afterwards; the click before it did show it. **Inferred:** that the release landed beside the button. The distance fits (22 px off the centre of a 44 px button). No other cause fits as well.
- "Nothing was lost" is true for the test. For a person the typed text stays in the field, but is not saved.
- **Does it hide a real fault? No.** The new check fails when a press is missed. Ran: 8 of 8 with it; without the scroll line the forced case fails, as it should.
- **Can a person miss it without noticing? Yes, in two ways.** S3 is one; this commit does not cover it, because its case leaves the review box before the press. The other is a page still scrolling under the press (forced here): no message, and "✓ Saved" from the earlier save stays beside the heading. Ordinary presses held 20, 120 and 400 ms and a phone tap were saved.

### Tests
- npm test: release 3,279, 3,278 passed; way back 3,274, 3,273 passed. 0 failed, 1 skipped each. ESLint 0 errors on sw.js and the offline specs.
- offline-opening 20 and timer 3: 23 of 23. Way back: 6 of 6. Own probes: 9 of 9. Earlier probe runs failed through faults of my script; they are kept in probe-fault/.

### Not verified
A real phone, Android, Safari, Firefox, real accounts, GitHub Pages itself, the heads after the coming merges. The full browser suite was not repeated; the second attempts (16 of 16) were read from GitHub. The time release's accounting code was not reviewed again.

Evidence: D:/ChronaSenseQualificationEvidence/20261227-task121-integration-review/
Gate: `approved`, held for the owner (it decides which version opens, and sits on accounting code). Nothing was merged or deployed.

## TASK-124, sharing OFF also stops activities, times and priorities · 2026-12-26 · independent review (Claude, not the builder)

**Verdict: APPROVED. No must-fix.** Candidate 273bb11c, base e83c715. Gate: `approved`, held for the owner (privacy, red zone). Not merged, not deployed, no app code changed.
Evidence: D:/ChronaSenseQualificationEvidence/20261226-task124-review/ (`review-probes.spec.js` holds my cases; they run from `tests/`).

### Run by me (emulator, real rules, synthetic people; the partner's account streams every state of the raw record)
- **OFF record, whole:** dates, name, time zone, update time, `prepStatus`, `partnerView.soFar` with two totals. `/public`: name, avatar, deep hours, date, update time. No activity, time, category, priority or task id.
- **Histories, no state with a day while OFF was saved:** OFF, ON, OFF; reload; offline and back; OFF pressed offline and the page reloaded; a closed device with an old ON while the server says OFF; a new device; a missing choice;
  one device offline with ON while the other turns OFF (4 of 4 returns clean); OFF, partner removed, connected again (190 reads: refused, then clean). Entries, plans, reviews and Brain Dump were equal before and after.
- **ON against the real old files:** the same record except for three moments in time (two update times and the end of the empty time that runs until now).
- **Old beside new:** no loop. Two new devices with the card open and one old: 5 changes, each ended clean, then 0 writes in 6 s. No card open: the old form was last 2 of 6 times. The builder's 12 of 16 agrees with the builder's log (6 of 8, twice).
- **The request each minute:** 5 in 5 minutes when visible, 0 hidden, 0 offline, 0 after leaving, still 5 after ten reopenings.
- **Rendered:** Settings (OFF, ON, not yet saved), partner page, My Day card at 320, 360, 390, 1280 px and 200% text (360 px only at 100%), sign-in page. I took 56 pictures and opened 8. The app has only a dark look. Words are true; the Settings list equals the record.
  Settings is 25 px too wide at 320 px, from buttons in another section; the same on the base.
- **Suites:** npm test complete, 0 failed, 1 skipped. partner-sharing-text 25 of 25; settings-sync, partner-view, wife-shared 76 of 76; household-my-day and the two partner-plan specs 44 of 44.
  partner-view-mobile-navigation: 4 of 4 timed out in my run started from the Meal Prep folder, and pass 4 of 4 from the repo on base and candidate. I did not find the cause of the timeouts.
- **Pins** recomputed, equal to ci.yml (web d052fae4, bundle 18a93448, rules 14031b8f). www/, functions/shared and rules checks pass. Known-failures list unchanged. Hosted CI 51904392702: success on this head.

### Only read
Changed tests: they turn ON where they need a day, or expect "not shared"; none weakened. The server refresh writes tasks only when the saved choice is ON, and its conditional write fails when the record changed meanwhile. Rules, functions and extension are unchanged.

### Trial merge with 27ab5f1e (TASK-120 + 127), thrown away
Conflicts: ci.yml, CHANGELOG.md, DECISIONS.md, TEST_REPORT.md, index.html, www/index.html, personal-day-boundary-web-runtime.test.js. storage.js and household-my-day.js merge by themselves. In index.html only tokens conflict.
With TASK-124's side taken there, partner-sharing-text passes 25 of 25 and 137 model, storage and timer checks pass. For the real merge:
1. One new token on both sides' files. Taking TASK-124's side puts timer-command.js back on `20261222-task086r2`, which was shipped with other bytes, and leaves one `20261225-checkin-privacy` behind.
2. Retire both sides' tokens in the runtime test. Recompute pins and count (1,838 + 10 = 1,848 by arithmetic; confirm with --list).
3. The way-back builds of TASK-120 and 127 were made without TASK-124: going back to one sends the day with OFF again. The release page must say so.

### Low, no fix needed for this release
- **L1** household-my-day-model.js:40-46: a server `planUpdate` beside an OFF record is still shown as tasks (`planupdate-off.mjs`; the same on the base). The server writes one only while the saved choice is ON, so it needs an OFF that is not saved yet; the card then says
  "Your day may be shared again". But Decision 85 says that the reader treats everything without the mark as not shared, and for this field it does not.
- **L2** partner-view-model.js:155: ON pressed after OFF while the planning numbers are not known leaves the old `partnerView.soFar` in the record until the next full write. Only old totals, never shown; ON is then not byte for byte as before.
- **L3** docs/RELEASE_TASK_124_SHARING_OFF.md, "it can come back": the tries say it often does (12 of 16). "Often comes back" is more exact.

### For the owner
- With OFF the partner still gets: deep and waste totals, if tomorrow is planned, name, avatar, time zone, time of the last update. The update time moves when the day changes, so they can see that something changed, not what.
- Every device of both people needs this version, the Android app too. An old one still sends the day with OFF, and an old partner app shows it.
- "Waste" leaves out sites the browser only observed: 35 such minutes read as "0m". As before, but with OFF there is no timeline beside it that explains it.
- The switch is hidden while no partner is connected, as before: a choice of ON goes to the next partner at once.
- Going back to an earlier version sends activities, times and priorities again with OFF.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the real server function beside the app, a really full device (only the repo's own cases with failing saves), sign-out as a history of its own (only the repo's cases).

## Release "sharing OFF" (TASK-124 on the offline opening) and its way back · 2026-12-28 · independent review of the integration (Claude, not the builder)

**Verdict: `release-sharing-off` 40a7442f: CHANGES NEEDED. `way-back-with-sharing-off` 59d71daa: CHANGES NEEDED.** The merge itself is right. M1 is a gap in the code that is older than TASK-124 and is in both builds; M2 is text. f7185a57 (test only): APPROVED.
Gate after the fixes: `approved`, held for the owner (privacy). Nothing merged or deployed, no app code changed.
Evidence: D:/ChronaSenseQualificationEvidence/20261228-release-sharing-off-review/ (`zz-*.spec.js` run from `tests/`).

### Must fix
- **M1. A device with an old ON can send the whole day although OFF is saved on the server** (both builds; storage.js:2417 and 2414, index.html:2749).
  - Path: the sign-in handler runs `rebindAccountLocalState()` → `restoreUnifiedAccounting()` → `applyAccountingFrame()` → `publishPublicStats()` → `publishSharedAccountability()`, before `startSync()` has made `_planningSync`.
    The check is `sharing === true && _planningSync && ...`, so without `_planningSync` it is skipped and the old local ON is sent.
  - When: the plain copy of the entries differs from the saved time record at the start. I saw it only with a full device (saving fails), or with that copy missing as well. Ordinary device, OFF chosen on another one: 0 of 29.
  - Repro: device with ON; let `localStorage.setItem` fail for 0.3 s, remove `ta3-entries*`, close; turn OFF elsewhere; open again. `zz-leave.spec.js`: sent in 3 of 8 (release) and 6 of 8 (way back). It depends on whether the sharing modules are loaded before the sign-in is answered.
    Also without removing anything: full device, OFF pressed there, reloaded at once: the partner could read the day in 2 of 7 (`zz-fast.spec.js`, `zz-rv.spec.js`).
  - Effect: activities, times, priorities and tasks can be read for about 0.1 s here, longer on a slow network. If the app is closed in that moment they **stay** in the record: 1 of 3 on the release, 1 of 6 on the way back.
    That record has the ON mark, so the partner's new version shows it too. It goes at the next start.
  - Also in 273bb11c, and by its code in e83c7159 (the guard is from TASK-123). My review of the feature did not find it.
  - Fix: no list and no day before the server's choice was heard, also when there is no `_planningSync` yet. Tried: `!_planningSync?.heard.has(...)` in both lines: 0 of 3.
    But 11 cases of partner-view.spec.js then fail, because they publish without a running sync. So either those cases get a running sync, or the publish during the restore is left out (`startSync()` publishes afterwards; not proven by me). Add a test that forces the order.
- **M2. The undo steps protect the person too late** (docs/RELEASE_TASK_124_SHARING_OFF.md, "After A or C you can also remove the partner").
  The old build sends the day at its first opening, before anybody can reach Settings. Tried for A and for C: removed after, the partner's account could read the day; removed **before** the undo, it was refused all the time, the old build sent nothing, and after going forward and connecting again every state was clean.
  Text: "Before A or C: if your day must not be seen, first open Settings › Partner on this version and press Remove partner. Connect again after going forward." Put it above A and C, and for C in the way-back page too.

### Should fix (text)
- **S1. The page with the commands for C does not warn.** docs/RELEASE_TASK_120_STORAGE.md, "How to go back", and docs/RELEASE_OFFLINE_OPENING.md, step 3, lead to `way-back-task-128` without saying that OFF then sends the day again. The pages of TASK-124 and of the way back do say it, plainly and in the right words. One sentence with a link in both; also in 59d71daa.
- **S2. B does not work as written after its own first step.** Off switch pushed, then `git merge --no-ff origin/way-back-with-sharing-off`: conflict in ci.yml (the pins). The same for A after the off switch. So "all steps were rehearsed" is not true for this order. Nothing is lost, git stops.
  Rehearsed and right: first `git revert <the off switch commit>` (do not push), then the merge: exactly the tree of the branch. The older pair (offline opening, `way-back-offline-opening`) has the same gap.

### Notes
- After A, B cannot be merged (7 conflicts). Then `way-back-offline-opening` is the right branch and gives exactly its tree; the page that is back on `main` after A says so.
- Using the old way back on the live release by mistake gives conflicts, not a silent leak. Good.
- Planted fault 3 (the signature does not know OFF) was not caught: ON always has the list mark, so the two differ anyway. It is a second belt, no gap that I found.
- The page says that an old version still open sends the day. Seen: clean, day again after a change in the old tab, clean when Settings › Partner was opened here.

### 1. What is in the builds
- Every changed line of the seven app files, tokens aside, is a reviewed line of e83c7159..273bb11c, for both builds (compared by script). One new token each: `20261227-sharing-off`, `20261227-sharing-way-back`; the older ones are retired in the token test. sw.js, rules, functions, extension, workers and scripts unchanged; sw.js of the way back is byte for byte that of 475997f9.
- www/ equal (parity check, 125 files). Pins recomputed: release web 14a2fb48, bundle 9d35dcaf; way back f55e3a09, bb5af738; off switch 538ca4b9, b022091f; rules 14031b8f. All equal to ci.yml.
- WIDER_COUNT 2119 and 2099: the lists hold 3,056 and 3,036 cases, each 912 + 25 more than the count, and 2119 = 2105 + 10 + 4, 2099 = 2088 + 10 + 1. Known-failures list unchanged. Decisions: 84, 85, 87, with 86 kept for planning; 83 is in the release only.
- Tests changed as in the reviewed feature, only the token test differs. Hosted, read from GitHub: 52205786811 16 of 16, first attempt; 52206471447 16 of 16, second attempt.
- **f7185a57:** a page is closed only when the test's completion server has given its answers. No check, count or time limit is weaker; 18 cases before and after. Green here. I did not force the old failure myself.

### 2. Privacy, read as the partner through the real rules every 0.1 s
- Clean in every state: midnight with the app open; another account on the same device; the off switch; a choice made on a second device (also with a real second device); OFF pressed offline, and the app opened from its stored copy (the 4 new cases). A full device: M1.
- ON: the same record as before except for moments in time (the repo's own comparison with the old code).
- Faults planted: 7 of 8 caught (a missing choice counts as ON; priorities kept; the card does not clean; a new device sends too early; OFF record with the day; one file with the old address; the reader ignores the mark). The eighth is in the notes. All undone; only a throwaway clone was touched.

### 3. Update, old copy to new version
Never a mix: offline the old version opens as a whole, the first opening online is this release, all stored scripts and styles are byte for byte its own, and the record is cleaned. A file left on the old address turns the test red.

### 4. Ways back, rehearsed in a clone
From live 6ae42cb2 with the four releases: A, B and C, forward again, and back a second time give exactly the named trees. Exceptions: S2 and the first note. The off switch with TASK-124 was opened in a browser: the stored files go, OFF stays clean.

### 5. TASK-132 and TASK-133
- **132:** not caused by TASK-124; the lines are in e83c7159. The question that TASK-124 asks each minute is one more moment in which the connection can drop, so slightly more chances, with the same effect. Offline it asks nothing, so it does not correct the note either. Only the note is wrong, not what is sent.
- **133:** TASK-124 does not touch the time record, its download or its commands. Its 13 changed lines in storage.js are about the shared record and one message. Not traced.

### Tests run here
Release: sharing-off-offline, partner-sharing-text, offline-opening 48 of 48; my-day-morning, partner-view, wife-shared, partner-plan (2 specs) 97 of 97. Way back: offline-opening-way-back, partner-sharing-text, partner-view 47 of 47. Node: the token, partner, shared and planning tests 117 and 112, 0 failed.

### Not checked
The whole npm test chain and the other browser specs (hosted only), settings-sync and household-my-day locally, a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, GitHub Pages. A really full browser storage: failing saves stood in. How often M1 happens on real devices is not known.

## TASK-111 and TASK-114, planning - CHANGES REQUIRED for both (2026-12-26, head cd17726e)
Reviewer: Claude, independent of the builder. Range e83c7159..cd17726e. Evidence: D:/ChronaSenseQualificationEvidence/20261226-task111-review/. "Ran" and "read" are kept apart below.

**TASK-114: changes required (must-fix 1 and 2). TASK-111: changes required (must-fix 3, small).** The main examples of both tasks are fixed and no task was lost or doubled in any run.

### Must fix
**1. TASK-114: a time saved, changed and saved again leaves the next day without the person's deadline. New: live does not do this.**
`plan-by-deadline-model.js:221` (`while (starts.includes(start)) start++`).
- Deadline 08:00 for days. In the evening: 05:00 (18:30), 20:00 (18:31), 05:00 again (18:32). "Saved." The new record starts 1 ms AFTER 05:00, so 05:00 of the next day is not covered by it, and the first 05:00 is left out as overtaken.
- Result for the next day: no deadline at all, so noon counts. Settings, next morning: "Today still counts until 12:00. 05:00 applies from the next day." Live refuses the third save with an error, and the next day has 05:00.
- Ran: `repro.mjs` case B, and in the real page with the emulator and the real rules (`settings-browser.txt`).

**2. TASK-114: a mistake corrected before it started still decides the next day.**
`plan-by-deadline-model.js:101-105` (`withoutOvertaken` drops a waiting choice only when the later one starts first).
- Deadline 08:00. In the evening 05:00 is saved by mistake (21:00), then 08:00 again (21:01). The next day uses 05:00. That evening Settings shows 08:00 without any hint; the next morning at 06:30 it says "Today still counts until 05:00" and "not planned in time". The streak is lost.
- This is the acceptance point "the choice saved last wins from its start day on": the start day of the last 08:00 is that next day. Live has the same fault, so it is not new, but it is this task's fault. Decision 86 and the model test at `plan-by-deadline-model.test.js:338`
  (`before < start ? before : ...`) write it down as intended by pointing to section 76, limit 6. That limit is about a cutoff that is already in force, and it says "Settings says so"; here nothing in force is touched and Settings says nothing.
- Ran: `repro.mjs` case A and the real page. Against a plain model (one choice in force, at most one waiting, a new save replaces the waiting one; `oracle.mjs`, one device, 9,000 saves): today or tomorrow was wrong after 3,653 saves here and after 0 with the trial fix. Later dates were never wrong here; on live they were after 2,303 of 7,570 saves. (The moments are chosen to be hard, so this is no estimate of how often a person meets it.)

Trial fix for 1 and 2, in a scratch copy, 2 lines: leave out a waiting choice also when a later one was SAVED before it started (`|| saved[j] < r.effectiveFromInstant`), and on an equal start go 1 ms earlier, not later (`start--`). Then 0 wrong (`trial-fix.diff`); the repository, sync and streak tests pass; only the expectation of the model test at line 338 must change.
Both lines are needed together. No date that already had its cutoff changed in the 3,000 random histories. Older versions still see the wrong time for that one day.

**3. TASK-111: after "Reschedule again" the server refuses to read any plan of the account.**
`plan-authority.js:1721`: the deleted copy in the old day gets the new move's `relocationRevision`, so it names a day that is neither its own nor the original one. `functions/src/plan-read.js:98-103` (`validateRelocations`) calls that incompatible data and answers CONFLICT.
- `createPlanRead()` stands before every plan read and change by the connector, the late completions, the learning and review functions and the partner's refresh. The deleted copy stays, so it stays broken until the task is moved to that old day again.
- Ran: `server-read.mjs`, the real `createPlanRead` on what the app stored. "Moved, removed, moved to today": live CONFLICT, here readable (a real gain). "Rescheduled while the copy is still there": CONFLICT on live and here.
- How often: seldom. A person reaches it when another device moved the task while the day was being chosen here (the builder's browser case "Reschedule again"). But the task's constraint is that the server's move rules stay compatible, and decision 86 says that the server decides the same way. The builder's server test imports only the shared rules, not the reader.
- Trial fix: leave the deleted copy's own number and day as they are, and let a new claim count one further when the last known copy is a deleted one. Then readable, all 47 cases of plan-authority-calendar.test.js pass, also "a device that has not heard of the new day yet". Random moves, 150 runs that end with such a reschedule: refused in 144 here, in 6 with the trial fix (real ties made offline).
  Please add a test with the real `createPlanRead`.

### Should fix
- `plan-by-deadline-repository.js:237`: the id treats a known choice as earlier, but the START still comes from the device's clock. With a clock 10 days behind, one save judged finished days again (16 and 17 December: 10:00 became 09:00); live changes only the days up to the next choice. Taking the later of the clock and the last known save as "now" cures it (tried, `clock-proto.txt`).
  Also, no test notices when "a known choice is always earlier" is taken out (`mutants.txt`).
- Owner page: see point 6.

### Point 1: the save time in the id
**Sound, and I would ship it.** With must-fix 1 and 2 done; the faults above are in the rules around it, not in the id.
- Who reads the id (read, whole repo): only the model, the repository and the sync of the deadlines. No server function, connector, extension, export or import names these records. The app checks 1 to 200 characters without ":"; the longest id was 48. Rules (ran, emulator): the owner's write is allowed for the id, the takeover id and also for a `savedAt` field; the rules have no check on this node.
- Old ids: a UUID has only 0-9 and a-f, so "-s" cannot appear by chance. Old app versions take the ids as they are (ran).
- Two devices that save different times without knowing of each other, less than 1.6 s apart: a named conflict that a new save ends (6 of 21 cases, all at 0 to 500 ms). Same result on both devices in 21 of 21.
- A `savedAt` field would also work: the rules allow it, and live takes such a record and keeps the field when it sends all again (ran). It is easier to read, but gives the person nothing more. So "the rules or old versions forbid it" would be no reason; the builder does not claim that.
- **Is it a change of the stored format? Yes, a small one that only adds.** The four fields and the schema version stay and no stored record is rewritten. But from now on the end of an id has a meaning that every later version must keep, and one save can store two records. It needs no migration. The owner should be told in one sentence and approve it with the release.

### Point 2: the second record
- At most 2 records for a save; 200 saves in one morning gave 399 records, 57 KB. No concern.
- Finished days, streak and percentage: 0 changes in 30,000 random saves on two connected devices with right clocks. The old version reads the new records right from the day after the save (ran by me for the pairs above; the 12,116 of 12,800 is the builder's number).
- The offline exception is fair and named: live does the same, because the start was always the moment of saving. The owner page says it.
- **Not said to the owner:** a time saved on a device with the old version, so also the Android app, has no save time. 20:00 saved on the website and then 07:00 on the phone still gives 07:00 once and 20:00 afterwards (ran).

### Point 3: moves
- Ran: random moves on two devices, 4 days, removals, offline, new names, a page closed between the two writes: 750 runs new with new (300 of them also with a change of day in the plan's own form) and 300 with live on the second device. 0 lost, 0 doubled, 0 different, 0 not in the day chosen last. New with new, also 0 false "moved" and 0 ticked tasks revived. Live with live, 150 runs: 124 wrong at the end.
  With live on the second device, that device still says "moved" wrongly and can bring a ticked task back, as today.
- Sources (ran): ordinary, learning, guide and connector tasks move and stay in the day chosen last; done and removed ones are refused. The original item keeps its content. Read: the copy keeps one id, so logged time stays linked, and the diff touches no entry or timer code.
- Personal day from 18:00 and past midnight: the builder's test, which I ran. The server's own move refuses carried copies, so the higher numbers do not reach it (read).
- A dismissed task is not offered; the function itself would move it, as on live.

### Point 4
The same on live (read, `buildMovedItem` is unchanged): the copy is always built from the original. A note, limit 4 of decision 86. That a ticked copy is no longer moved is better than live.

### Point 5
- index.html: 83 lines, all of them only the token (ran). www/ equal, pins recomputed and equal to ci.yml (web 9450131b, bundle b51857d8, rules 14031b8f), known-failures list unchanged. No existing case weakened; the token list is the only old test that changed.
- npm test: 3,233 tests, 3,232 passed, 1 skipped, 0 failed. In my first runs 70 Obsidian and sync tests failed only because my shell had a short temp path (`DEVLAB~1`); with a normal one they pass. Lint 0 errors.
- Browser: planning, plan, My Day, Focus with learning, week, tomorrow, calendar, partner plan, completion and unfinished specs 513 of 513, among them the 5 new cases. household-my-day 21 of 21 (Meal Prep emulators).
- Faults planted by me: 10 of 13 caught. Not caught: the known-earlier rule (above), the fallback `|| replaces?.item`, and the last look before success. The last two are belts for cases I could not reach either.

### Point 6: owner page
Plain and short. To change:
- "The planning deadline you saved last counts" is not true yet (must-fix 1 and 2).
- "A deadline that has already passed today still counts for today": also one that has NOT passed yet. 07:00 in force and 20:00 saved at 06:30: today stays 07:00. Better: "If the old time comes first today, it still counts today."
- Add: a deadline saved in the Android app or on a device that is not updated can still lose, as today. Save it on the website.
- Rollback: right for this release alone. Live reads the moved tasks in the same day (ran). Together with TASK-120 and 127 the way back is another one, so this paragraph must then be replaced.

### Point 7: merge with 27ab5f1e
Tried with `git merge-tree`, nothing committed. Conflicts in 7 files: ci.yml (counts and pins), CHANGELOG.md, DECISIONS.md (86 beside 84), TEST_REPORT.md, index.html and www/index.html (7 places, tokens only), personal-day-boundary-web-runtime.test.js (token and retired list). No conflict in app code. Needs one new token, new pins and a new count. I did not run the merged tree.

### Found on the way, not from this change
- **On live now: a task carried from Unfinished whose day is then changed in the plan's own form also makes the server refuse all plan reads** (`server-read-edit.txt`; `plan-read.js:101`). An ordinary use. It needs its own task, best in the function.
- A task lost by the TASK-111 fault does the same on live until it is moved again (ran: readable after any new move). If its original was ticked meanwhile, it cannot be moved and stays refused. If the connector answers "incompatible data", these are the first two things to look for.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the deployed functions, the merged tree. CI run 51916054219 was checked by the coordinator, not by me.

Gate after the fixes: `approved` = held for the owner (planning records, sync). TASKS.md is not changed here. Nothing was merged, pushed or deployed, and no app code was changed.

## TASK-111 and TASK-114, planning, recheck round 2 - APPROVED for both, held for the owner (2026-12-26, head a59c636e)
Reviewer: Claude, independent of the builder. Range 914555c8..a59c636e. Evidence: D:/ChronaSenseQualificationEvidence/20261226-task111-review-r2/. "Ran" and "read" are kept apart below.

**The three must-fix points of round 1 are fixed. No must-fix is left.** Should-fix 1 is a new, rare fault that live does not have. I do not hold the release for it, for the reasons given there. Should-fix 2 (words) belongs in this release.

### Must fix
None.

### Should fix
**1. TASK-114: after one save on a device whose clock was days ahead, no later deadline counts until that date, on any updated device. New in round 2; live does not do this.**
`plan-by-deadline-repository.js:238-240`: the start is counted from `savedAt`, which is never earlier than the latest save time known, also when that time lies in the future.
- Case, ran in the real page with the emulator: device one has heard the server's time and is open; its clock is set 10 days ahead, 10:00 is saved, the clock is put right. Device two, right clock, server time known, saves 07:00. Settings: "Saved. 07:00 applies from the next day."
  In fact noon counts for the next ten days, then 07:00. Saving again does not help. On the version before this task 07:00 counts from the next day (`zz-cand.txt`, `zz-live.txt`, `clocks.txt`).
- Limit 8 of decision 86 says "a device that never heard the server's time". That is too narrow: the kept offset is only renewed on a new connection (`storage.js:1284-1293`, `:1725`), so a clock that is moved after that is not noticed. The other way round, a clock put right after the offset was heard
  gives a wrong server time until the next connection (read).
- Why not must-fix: a deadline must be saved in just that window; 5 hours ahead showed no harm in my case; nothing logged or planned is touched; and once this is repaired, the next save cures the account. The rule came from my own round 1 advice.
- Trial fix, 2 lines (`trial-fix.diff`): when the server's time is known, count the start from it and keep the later number only in the id. 07:00 then counts from the same morning (`clocks-proto.txt`), and the four deadline test files pass. A small follow-up task, or part of this release if it is opened again. Correct limit 8 with it.

**2. Owner page, line 10-11: one more way the reading can stop is missing.** "It can still happen after you move such a task ... in the plan's own edit form" is not the only case left. Add: "or when the same task was moved on two devices without internet. Move it to another day once, then it works again."
This is true today and is limit 9 of decision 86; only the owner's page leaves it out.

**3. Small:** the test report says the two plan.spec.js cases fail "when run at the same hour". They fail now and then at any hour (see claim 6). Two of my planted faults are not noticed (claim 5).

### The builder's claims
**1. 05:00, 20:00, 05:00 in one evening: true** (ran, tests and oracle).

**2. A replaced choice that never started does not count: the changed test is a correct reading, not a weakened one.** The acceptance says "the choice saved last wins from its start day on". The start day of the corrected 08:00 is the next day, so 05:00 has no claim to it. The old expectation (`before < start ? before`) described what the code did, not
that sentence. The new test is stricter: it covers three times and moments against a separate model, and what WAS in force still keeps its date.
My own oracle (`oracle2.mjs`, by date, not by record): 8,400 saves on one device and 8,400 on two connected ones: 0 wrong dates, 0 finished days changed, 0 differences, Settings always shows the last time. The same oracle finds thousands of wrong dates on the version before.

**3. The server can read again after "Reschedule again": true.** The same random steps on both versions, real `createPlanRead`, 500 pairs with much offline work (`paired1.txt`, `paired2.txt`):

| | before this task on both | new on both | new + old |
|---|---|---|---|
| refused after the last sync | 370 | 49 | 145 |
| refused here, but readable before this task | - | 0 | 0 |
| still refused after one more move to another day | 471 | 0 | 0 |

- So it is no worse than live in any of the 500, and there is now a way out, which live mostly does not have.
- **Live stores the same thing, proof:** two devices offline, one moves the task to Monday, the other to Tuesday. Both versions store exactly the same two copies, both number 1, and the reader refuses both (last lines of `paired1.txt`).
- **Ship it and follow up.** The app shows the task in one day. The right cure is in the reader: on equal numbers use the shared rule that the app uses, instead of refusing (`functions/src/plan-read.js:111-115`). That is a Functions change with its own approval.

**4. Clocks.** Ran, before and after, 10 days ahead, 10 days behind, 5 hours ahead, in all four pairs of old and new:
- Right clocks, 2,500 random runs, offline and connected: last choice lost 930 times old with old, 0 new with new, 422 and 442 mixed. Never worse than old with old; 0 finished days changed on connected devices.
- Clock behind: finished days are safe back to the last save made with a NEW version. Older records have no save time, so on a device that never heard the server, days since the wrong date are judged again, as on live. With server time known this does not happen.
- Clock ahead: should-fix 1. With an old version as the first device it does not happen, because its records have no save time.
- Never heard: this device's clock, as on live (ran, unit test and planted fault). Offset changing by moments between saves: the later save stays the later one (read).
- Server time in Settings is a good addition. It is in the spirit of the task and I would keep it.

**5. Planted faults:** the three of round 1 are caught (ran by me). 13 of my 15 are caught. Not noticed: a known choice counted as equal instead of earlier (`plan-by-deadline-model.js:91`; the takeover hides it), and save times of conflicting records left out (`plan-by-deadline-repository.js:238`, `stored`).

**6. The two known failures** (plan.spec.js "today action strip ..." and "start next launches ..."): not this change. They fail now and then on this head, on round 1 and on the code before this task, in three time zones (`tz2.txt`): the summary "Other actions" lies over the Start button while the page settles. Both are on the known list, which has not grown.

**7. Owner page:** plain and short; the save time and the devices that are not updated, Android included, are named. Rollback text is right. Only should-fix 2 is missing.

### Also checked
- npm test: 3,243 tests, 3,242 passed, 1 skipped, 0 failed (ran). Browser, 6 planning files: 106 of 106 (ran). CI 51925623749 was checked by the coordinator.
- Pins recomputed: web 2ac5a9ba, bundle f15e552d, rules 14031b8f, equal to ci.yml. www/ equal for the changed files. Token 20261226-planning is only on this branch, never shipped. No change to functions, rules or the known-failures list in this branch.
- Both sides: move and move back, removed and moved, first and later save, change and change back, first and second device: in the runs above.

### TASK-129
An app-side fix is right for new moves: `updateItem` (`plan-authority.js:1582-1597`) should let a carried copy keep naming its original day, and let the old copy keep its own number and day. A throwaway version of that made all six flows readable (`t129.mjs`).
It does not by itself free plans already stored that way: both stored copies are wrong, and one more move leaves one of them. In the test they became readable only after a move through Unfinished back to the first day and then to the second.
So the task needs either a careful one-time repair of those two copies by the app, or a reader that accepts them. The second is a Functions change and needs the owner.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the deployed functions, the merged tree. household-my-day (Meal Prep emulators) and the rest of the browser suite: not run again by me.

Gate: `approved` = held for the owner (planning records, sync). TASKS.md is not changed here. Nothing was merged, pushed or deployed, and no app code was changed.

## TASK-129, follow-ups of TASK-114, and the planning release as one - CHANGES REQUIRED, two small points (2026-12-26, head dc4c35b2)
Reviewer: Claude, independent of the builder. Range a59c636e..dc4c35b2. Evidence: D:/ChronaSenseQualificationEvidence/20261226-task129-review/. "Ran" and "read" are kept apart.

| Part | Verdict |
|---|---|
| A. TASK-111/114 follow-ups (deadline, clocks) | **APPROVED** |
| B. TASK-129 (day of a carried task changed in the form) | **CHANGES REQUIRED** (must-fix 1 and 2) |
| The planning release as one | **CHANGES REQUIRED**, only for those two |

New moves are right in every path I tried. Both must-fix points are about plans that were already stored wrongly by the live version. One is one condition in the code, the other is words.

### Must fix
**1. TASK-129: the correction of a stored copy can change a finished day in the streak. Live does not do this.**
`plan-authority.js:730-731` removes the time of every deleted copy, because "a deleted copy never had a time of its own in that day". That is not true for a copy that was moved TO that day and removed there later. That time says when the task came into that day.
- Case, ran (`finished-day-3hops.mjs`), all on the live version: a task from Saturday goes to Wednesday, in the form to Tuesday, and on Monday at 13:00 to Monday; there it is deleted. The only other task of Monday was removed on Sunday. Monday is missed: nothing was planned before noon.
  On Wednesday, with the new version, the task is chosen again under Unfinished. **Monday becomes "made".** With the live version the same step leaves Monday missed.
- The other way round, in an account without calendar plans (`finished-day-legacy-3hops.mjs`): Monday was planned in time on Sunday with only this task. The same step turns Monday from "made" into "unknown", and the streak stops there. Live keeps "made".
- It is rare: it needs several moves, and that day must have no other task that settles it. In 2,067 random changes it did not come up. It is a must-fix because decision 86 and the owner page both promise that finished days stay, and it is one condition.
- Trial fix, ran: remove the time only if the copy named another day, `copy.deleted && copy.relocationRevision.toDayId !== dayId` (`trial-fix.diff`). Both cases then keep the made/missed/unknown answer of live, and the 133 tests of the three plan test files pass. The builder's tests do not notice the difference, so a case is needed.

**2. Owner page, line 18 (step 4) and the line about two devices: "rename it or mark it done ... repairs this task" is not true for the most ordinary case.**
- Case, ran (`single.mjs`, part A), ONE device, live version: move a task from Unfinished to Monday, then "Reschedule again" to Tuesday. The server refuses the plans. With the new version, rename it or mark it done: the server still refuses. Move it to another day: the server reads again.
- Cause: both copies have number 1. `moveIsRefused()` (`plan-authority.js:689`) looks at one copy at a time and does not see equal numbers. The page and limit 9 of decision 86 name this only for two devices.
- Enough: the page says "move it to another day once" and nothing about renaming, and limit 9 says that one device with an older version makes this state too. Or let the correction also raise the number when two copies share the highest one; then the page is true as it is.
- Live has the same stored state and no way out by renaming; only the promise is new.

### Should fix
**3. A planted fault that deletes the other tasks of a day is not noticed.** With `[copy]` in place of the whole list at `plan-authority.js:740`, the correction throws away every other task in the other day, and ten plan test files still pass (`mutants.txt`). The code is right (my runs: 0 other tasks changed in 2,067). Add one check: other tasks in the corrected day stay, in order.

**4. Owner page, line 29: a clock that is put right while the app is open.** The clock is 10 days behind, the page has heard the server, the person puts the clock right and saves 07:00 with internet: it starts 10 days later (`clock-put-right.mjs`). Live starts it the same day.
Limit 8 names it, the page says the opposite ("uses the server's time as soon as it has internet"). Add: "If you correct the clock, open the app again before you save a deadline."

**5. One more limit for decision 86.** A task stored wrongly before; the updated device renames it while a device with the old version moves it, without knowing of each other: the rename wins and the move is lost, in both orders (`old-move.mjs`). On live the move wins. Nothing disappears, the task stays in its day, and it can happen once for each such task. With both devices updated the move wins.

### A. Deadlines and clocks
- **The builder was right not to use the earlier trial fix.** The time heard on this page is never behind the real time when the clock is put back, and that is what protects finished days.
- **Ran, my own oracle by date** (`clock-oracle.mjs`, `clock-paired.mjs`), through the real sync code with a made-up clock, two and three devices, offline. The same steps on each pair of versions, 1,800 runs a cell, "wrong" = the last choice does not count or a named conflict:

| | live + live | new + new | new + old, either order |
|---|---|---|---|
| right clocks | 789 | **0** | 389 and 326 |
| wrong clocks, always connected | 1,310 | **0** | 607 and 693 |
| clocks changed after the server was heard | 1,290 | 261 | 893 and 877 |
| server never heard | 1,298 | 861 | 963 and 1,062 |

- Finished days: 0 changed wherever the server's time was heard, also when the clock changed after that. Never heard and a clock that is behind: they can change, as limit 8 of round 2 said and as on live by reading (my oracle does not count it for old versions).
- **The remainder is acceptable.** With right clocks a pair of new and old was wrong where live was right in 16 of 3,600 of my runs. The builder counted 4 of 4,800; the number depends on the mix. In 1,800 runs with right clocks and a constant connection: 0. In total the pair is wrong less than half as often as live. The page says that a device that is not updated can still lose a deadline, and to save it on the website. That is plain enough.
- With wrong or changed clocks a pair can also be worse than live in single runs (new + new: 49 of 1,800 after a changed clock, 8 of 1,800 never heard). That is limit 8; see point 4.
- **What is sent and stored:** the same four fields and the id; the server's time is not stored. The rule for `planByDeadlineRevisions` checks only the owner. A real page saved one against the emulator with the real rules, and the second page received it (ran, planning-numbers.spec.js).
- The new listener is taken off with its own function, so it does not stop the one in storage.js; leaving the account stops both (read, and a planted fault is caught).

### B. TASK-129
- **New moves, ran:** forward, back, back to the first day, several times, also for a task carried with "carry to tomorrow" and one that was carried twice: the real `createPlanRead` read the plans after every step, in the chosen day, once. Live refused in most steps (`single.mjs`, part B).
- Back in its first day, that day shows the original and the copy. Live does the same.
- **Ran, my own random test** (`states.mjs`): 244 histories over several real days, one to three devices, live, new and mixed, offline. From each state every possible next change of every carried task, on a copy of the state, by live and by new: 2,067 changes.
  - Task in two days: 0. In another day than chosen: 0 (live 613). Server refuses where live is readable: 0. Another task or its order changed: 0. Different on a second device with an older copy: 0.
  - Name, time, done and ids of the task: no difference that comes from this change.
  - 15 differences in a finished day, all after deleting a task: the unfinished original counts again in its own day. That is the rule of decision 76, and it is what live does for a task that was stored correctly.
- **Nothing is rewritten by itself:** the correction runs only inside `saveItems()`, for an item that changed. All callers are actions of the person (read). Loading, syncing and changes of other tasks correct nothing (ran).
- **A finished day:** only the deleted copy of the same task in it is written. Must-fix 1 is the one exception to "its numbers stay".
- Other readers: the partner page, the connector and My Day read through the same two functions that I tested; planning numbers were compared day by day; the browser files for the partner page, My Day and carrying are below.

### C. Planted faults
The two that round 2 found unnoticed are caught (ran by me). Of 18 faults of my own, 11 were caught. Not noticed: point 3; the clock of a device that slept (`plan-by-deadline-sync.js:228`, wall clock left out); the id counted without conflicting records; the server's from-day check left out; the flag that lets an old legacy day be corrected. "Strict smaller start" and "also for tasks never carried" make no difference that I could find.

### D. Release
- Pins recomputed from the commit: web 01b3edf8, bundle 6bf0305e, rules 14031b8f, all equal to ci.yml. www/ equals the root for every changed file. All six changed modules carry 20261226-planning, which is not on origin/main. No change to rules, functions or the known-failures list.
- CI 51934902922: this head, attempt 2, 16 of 16 (checked). Attempt 1 failed on focus-my-day-controls.spec.js:350. I did not look into that case; TASK-126, where it is recorded, is not in the TASKS.md of this branch.
- npm test: 3,257 tests, 3,256 passed, 1 skipped, 0 failed (ran).
- Browser, 15 files (planning, unfinished, plan, carrying, My Day, partner page, learning plan), one worker each, three at a time: 341 of 374 passed (ran). All 33 failures are on the unchanged known-failures list: 8 in plan-linkage-up-next.spec.js, 25 in the third group (`browser-3.txt`). Both new cases pass.
- The way back and the names of the devices that are not included are right.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the deployed functions, the merged tree. household-my-day (Meal Prep emulators) was not run by me. The corrected copies were not written against the real rules in a run; the rules check nothing they change (read).

Gate after the fixes: `approved` = held for the owner (planning records, sync). A recheck of points 1 and 2 is enough. TASKS.md is not changed here. Nothing was merged, pushed or deployed, and no app code was changed.

## TASK-129 round 2, and the planning release (TASK-111, TASK-114, TASK-129) as one - APPROVED, held for the owner (2026-12-26, head 7d81a521)
Reviewer: Claude, independent of the builder. Range 5d84b0b0..7d81a521. Evidence: D:/ChronaSenseQualificationEvidence/20261226-task129-review2/. "Ran" and "read" are kept apart.

| Part | Verdict |
|---|---|
| Must-fix 1 of the last review (a correction changed a finished day) | **Fixed** |
| Must-fix 2 (owner page: renaming does not repair) | **Fixed** |
| Planning release as one | **APPROVED**, gate `approved` (planning records, sync) |

### Must fix
None.

### Should fix (none of them holds up the release)
**1. New in this round: with BOTH devices updated, a rename can beat a move. Limit 12 of decision 86 says the opposite ("With both devices updated the move wins").**
- Where: `plan-authority.js:737`, `number + 2 - (own.sequence % 2 ? 0 : 1)`.
- Case, ran (`race.mjs`): the live version stored a task wrongly and its highest number is odd, 3 or more (chosen under Unfinished, then its day changed twice in the form). Two updated devices have no connection. One renames it, ticks it or removes it, the other moves it. After the sync the move is lost.
  With number 3 or 5: 12 of 12 combinations. With 1, 2, 4 or 6: the move wins in all 24. On dc4c35b2 the move won in all 36, so this comes from the new odd/even rule.
- Cause: the moved task has number 4 and gets 6; the renamed one has number 3 and gets 7.
- What the person sees: the task stays in its old day; after a removal it is under Unfinished again. The server reads the plans and both devices agree. It can happen once for each such task. That is the same harm as limit 12, which was accepted, so it is no must-fix.
- Trial fix, ran: `+ (own.sequence % 2 ? 0 : 1)` in place of `- (...)`. The move wins in all 36, the three plan test files pass, and in 271 random histories the correction changed no finished day. Until it is built, limit 12 must name this case. Add a test with number 3.

**2. Owner page, step 4 names only tasks "moved from Unfinished and then moved again".** A task taken along with the button "Carry to tomorrow" and then moved in the form is stored wrongly in the same way (the builder's own test shows it). Add: "or that you carried to tomorrow and then moved".

**3. Decision 86, limit 13, "from missed (3 times from unknown) to made, never the other way".** My runs also had unknown to missed, 4 times, with the same answer on live each time. Leave out "never the other way".

**4. One more limit for decision 86.** Only in an account without calendar plans, and only for a task stored wrongly before: a finished day that is "unknown" stays "unknown" when the task leaves it later, where the uncorrected copy would turn it into "made" (`pairs.mjs`, part B).
  The correction does not change that day; it keeps the answer the day had. No code change needed.

### 1. A correction never changes a finished day
- **Ran, my own generator** (`gen.mjs`, `gen2.mjs`): the histories are written by live, new and mixed devices, one or two, with and without calendar plans, three deadlines, tasks from two earlier days, "carry to tomorrow", removed and finished tasks. Then up to three further changes, some of them days later, the same steps on live (e83c7159), dc4c35b2, the one-condition fix, the new code, and the new code with the correction switched off.

| 1,064 histories, 9,576 changes, 2,384 with a different stored result because of the correction | |
|---|---|
| the correction changed a finished day (made / missed / unknown, or a count) | **0** |
| the same on dc4c35b2, in the 5 of 11 runs that had it (434 histories) | 130 |
| the same with the one-condition fix, same 5 runs | 4 |
| a finished day differs from live where live has the task in the same day | 0 |
| another task changed / task in another day than chosen | 0 / 0 (live 1,981) |
| the server refuses where it reads live | 0 |
| two devices that change it without knowing of each other: not the same afterwards, or in two days | 0 / 0 of 1,064 |

- In 16 changes a day differed from the uncorrected one. I looked at each kind: it is always should-fix 4, the day itself did not change.
- The builder is right that the one condition was not enough.
- Accounts without calendar plans on two devices, which the builder could not test: 347 histories, part of them with two devices joined by the app's own merge function. No difference. That is the merge, not the real sync of `storage.js`.
- **Server and rules, ran** (`rules.mjs`): 60 cases against the emulator with the real rules, records before and after the correction. 336 of 336 writes allowed. The real `createPlanRead`, reading back from the emulator, refused 48 of 60 before and 0 after.

### 2. Owner page and limit 9
- Ran: 602 refused accounts. Moving each such task once made 584 of 584 readable, and moving it back afterwards kept 584 of 584 readable. In the other 18 my script could not move every task. Renaming was enough in only 83 of 160.
- Read, sentence by sentence against the code and the runs: true and plain, apart from should-fix 2.

### 3. Limit 13: the builder's claim is right, ship it as it is
A concrete pair (`pairs.mjs`), the same with and without calendar plans, Monday before: "missed":

| written by live, task chosen again on Wednesday | live | new, correction off | new |
|---|---|---|---|
| Unfinished to Monday, removed Monday 09:00 | task arrives, Monday **made** | made | made |
| to Monday, to Tuesday, back to Monday, removed Monday 09:00 | task in no day, Monday missed | arrives, **made** | arrives, **made** |

- The first row has nothing to correct and live gives the same answer, so it is the rule of decision 76. The second row differs only because live loses the task. The correction has no part in either.
- I agree with shipping it. Another counting rule would judge days again that are finished now, and losing a task is worse. The page says it.

### 4. Tests
- Planted by me: 14 faults, 14 noticed (`mutants.mjs`), among them the two the last review found unnoticed in this code (other tasks lost, older days not writable). The control passes. The tests do not notice should-fix 1.
- The device that slept and the order of choices that disagree now have a check (read; the builder's mutants cover them).

### 5. Release mechanics, whole range e83c7159..7d81a521
- Pins: web 6f1568b9 built again by me and equal; rules 14031b8f equal; bundle a3e7ded1 checked in the CI log only, not built here.
- www/ equals the root (125 files). Token 20261226-planning is not in the history of origin/main. No change to rules, functions, storage.js, sw.js, scripts or the known-failures list. Counts 905 and 1,633.
- origin/main is 6ae42cb, the merge base of this branch, so there is nothing newer to merge with.
- CI 51948832313: this head, attempt 1, 16 of 16 (checked).
- npm test, all 117 steps, in four parts side by side: 3,263 tests, 3,262 passed, 1 skipped, 0 failed. In the first run 70 Life Ledger tests in 6 files failed because my shell gave a short temp path (`DEVLAB~1`); with the full path all 148 tests of those files pass.
- Browser: planning-numbers and unfinished-ux, 46 of 46.

### Not verified
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database, the deployed functions; two devices without calendar plans through the real sync; older personal days in my generator (one test of the builder covers them). The other browser files only hosted. Deadlines (TASK-114) were approved in the last review; their code did not change in this range (read).

Nothing was merged, pushed or deployed, and no app code was changed. TASKS.md is not changed here. If should-fix 1 is built before the release, the pins change and a short recheck of that line with `race.mjs` is enough.

## TASK-129, recheck of the one line, and the planning release as one - APPROVED, held for the owner (2026-12-26, head 3f8807ac)
Reviewer: Claude, independent of the builder. Range 7e99936b..3f8807ac. Evidence: D:/ChronaSenseQualificationEvidence/20261226-task129-review3/. "Ran" and "read" are kept apart.

**Must fix: none.** Should-fixes 1 to 4 of 7e99936b are closed, apart from the text below.

### Should fix (text only, no new recheck needed)
**Decision 86, limits 13 and 14 do not name two rare changes of a finished day.** Neither comes from the new line, and neither is new in this round.
- Limit 14: a "missed" day can also become "unknown" where the uncorrected copy makes it "made". Once in 494 histories (`w502.txt`, "MISSED CASE"), without calendar plans: the removal of the task was corrected earlier and stored no time, and the task was chosen again later. "The correction keeps the answer the day had" is true for the moment of the correction, not for this later step.
- Limit 13: "made" can also become "missed". Once in 494 histories (`w502.txt`, "MADE CASE"): the task came back to that day in the evening and left it later. The same with the correction off and on live.

### Checked
- **The move wins, ran** (`race2.mjs`): highest number 1 to 8, both kinds of carried task, rename / tick / removal, moved in the form or under Unfinished, every other day including the task's first day and days with an old copy, either device, both sync orders: 1,152 of 1,152. Both devices agree and the real server reader takes every result. The old line loses 96 of the 288 I ran it on. `race.mjs` itself: 36 of 36 kinds.
- **The number:** in all 1,152 runs the moved copy is above every number stored before and is the only one with it, and never equal to the number of the other device. Where something is corrected, a move rises by 5 or 6 and any other change by 3 or 4, as limit 12 says. By reading the formula I come to the same limits for any higher number.
- **Finished days, ran** (3 new seeds): 494 histories, 4,446 changes, 1,120 with a different stored result. The step that corrects changed a finished day 0 times; 0 differences from live where live has the task in the same day; 0 other tasks changed; the server never refused where it reads live.
- **Repo test:** fails with the old line, and only that test; with the new line 140 of 140 in the three plan test files.
- **Limit 12:** true. With one older device the move is still lost, as it says. **Limits 13 and 14:** true as far as they go, see above.
- **Owner page, step 4:** true. My histories include tasks carried to tomorrow; one move made 260 of 260 refused accounts readable, and moving back kept them so.
- **Release:** web pin 38c758d9 built again and equal; rules 14031b8f equal; bundle 6127ad94 checked in the CI log only. www/ equals the root. Token 20261226-planning is not on origin/main (still 6ae42cb). No change to rules, functions, scripts, storage.js or sw.js since e83c7159. CI 51956232552: this head, attempt 1, 16 of 16.

### Not run again
The whole npm test and the browser files (hosted on this head). The rest of "Not verified" in 7e99936b still holds. Nothing was pushed or deployed, and no app code was changed.

## Release "sharing OFF" and its way back, recheck after d914296a · 2026-12-28 · independent review (Claude, not the builder)

**Verdict: `release-sharing-off` 99c24578: APPROVED. `way-back-with-sharing-off` dd05070d: APPROVED.** No must-fix, no should-fix. Gate: `approved`, held for the owner (privacy).
Condition: hosted runs 52250714555 and 52250719555 were not finished when this was written (13 of 14 started jobs green each, wider shard 2/4 still running). They must end green on exactly these heads.
Nothing merged or deployed, no app code changed. Evidence: D:/ChronaSenseQualificationEvidence/20261228-release-sharing-off-review/round2/.

### 1. M1 is closed
- **My old probe** (old ON, OFF on the server, saving fails, plain copy missing), same set-up: the day was sent in 0 of 8 on each head. Before: 3 of 8 and 6 of 8. OFF on a full device and reloaded at once: clean on both. Account change and midnight: clean on both.
- **Order forced** (tests/sharing-off-start.spec.js, `startSync()` held back): start, reload, full device, account change, partner change, stored copy offline and then online. 8 of 8 on the release, 7 of 7 on the way back, which has no stored copy.
- **Other paths:** there is one writer of the day, `publishSharedAccountability()`, and the check now stands in it, before both of its writes. The `/public` record holds no more than before. The server's plan update follows the choice saved on the server; not changed.
- **The new place that is read after a connect** (`rooms/<room>/answered`): the owner may read it, the rules let nobody write it, no listener covers the whole room. So its answer comes from the server. The old place could be answered by the device itself; planted again, the test goes red.
- **ON goes on** (`zz-on.spec.js`, release): offline twice, a line that drops six times in a few seconds, a line that never answers, opened offline from the stored copy, another account and back. Each new activity reached the partner, 5 to 1,100 ms after the line was back or after it was added. Not one read without the day, so no flicker.
- **Known limit 6** (a change under way when a connection dies without a sign is sent again) is stated honestly. I did not try it either.

### 2. Changed tests: right
partner-view.spec.js and wife-shared-accountability.spec.js now call the real `startSync()` on their stand-in database and wait until the saved choice and the check have answered. The real app does the same: the sign-in handler calls it in the same step. The stand-in got `transaction` and `.info/connected`, which the real database has. No check is gone.
The word "streak" is now allowed at one place only, the planning numbers that ON has shared since TASK-107, and their fields are compared exactly. The ON and OFF states without a sync are covered by the new spec, so nothing is hidden by this.

### 3. TASK-132: right
When the connection goes, a question under way is dropped, and it is asked again when the connection is back. The test forces the late answer; with the line taken out it goes red.

### 4. Ways back: M2, S1, S2 are fixed
- In a clone, from live 6ae42cb2 with the four releases, both without the off switch and with it pushed and then reverted first: A, B, C, forward, and A and B a second time each give exactly the named tree. Without that revert git stops at ci.yml, as the pages say.
- In a browser: partner removed before A or C: refused all the time, and clean after going forward and connecting again. Removed after: the day could be read. The pages now say "before", in all four places that lead there, and that the old build sends the day at its first opening.

### 5. The red case of run 52237077924: a timing slip, nothing hidden
It failed on 59837d0e in sharing-off-offline.spec.js:35. The device sends the smaller record first and the choice just after. The test waited for the record and then read the choice once. I measured 16 ms between them, with the choice saved and no day in between. The test now waits at most 10 s for the same value, so a choice that is never saved still fails.

### 6. Scope and records
- App code against 40a7442f and 59d71daa: `sharingChoiceHeard()`, its two uses and the place that is read (storage.js), one line in index.html, tokens. storage.js is the same in both heads. sw.js, rules, functions, extension, workers, scripts and the known-failures list are unchanged. After the last app commit only tests and records changed.
- One new token each, `20261228-sharing-heard` and `20261228-heard-way-back`, never used before; the old ones are retired. www/ equal.
- Pins recomputed and equal to ci.yml: release 5ab7e65a / 17677668, way back d15a2fd4 / b6f0a6d6, off switch d84bec67 / 48678a38, rules 14031b8f.
- Counts: the lists hold 3,065 and 3,044 cases = 2,128 and 2,107 + 912 + 25. Decisions 83, 84, 85, 87 (86 kept for planning; 83 only in the release).
- Faults planted: 4 of 4 caught (no sync counts as heard; the old place; the late answer; ON never sent). All undone, in a throwaway clone.

### Note
- After A, the right branch for the offline opening is `way-back-offline-opening`; the page on `main` says so then. The TASK-124 page, gone from `main` by then, says never to use it. Only confusing for someone who reads the old page; no action.

### Tests run here
Release 158 of 158: start and offline 12, sharing text, partner-view and wife-shared 47, settings-sync, planning numbers and the two partner-plan specs 99. Way back 61 of 61: start, sharing text, partner-view and wife-shared 54, way back 7. My probes: 21 of 21 on the release, 12 of 12 on the way back. Node: 136 on each, 0 failed.

### Not checked
The whole npm test chain, household-my-day, pairing and the other browser specs (builder and hosted only); a connection that dies without a sign; a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and its installed rules, GitHub Pages; a really full browser storage (failing saves stood in).

## Planning release on "sharing OFF" (TASK-111, TASK-114, TASK-129), the integration - APPROVED ON CONDITION, held for the owner (2026-12-28, head 27143b97)
Reviewer: Claude, independent of the builder. Range 99c24578..27143b97. Evidence: D:/ChronaSenseQualificationEvidence/20261228-release-planning-review/. "Ran" and "read" are kept apart.

**Condition.** The red case partner-sharing-text.spec.js:772 (hosted run 52274743794: the day could be read in 43 of 4,113 reads after a reconnect, with sharing OFF chosen elsewhere) must be fixed and merged here, with a new token, pins and a hosted run without a failure outside the known list. Until then this head must not go live. That difference needs its own recheck. I did not look for its cause.

**Must fix in this integration: none.**

### Should fix (text only; can go with the merge of that fix)
1. **Owner page: "With sharing OFF nothing of a moved or missed task goes to your partner" is too absolute.** Three things are missing: the case above, until it is fixed; a device or Android app that still has an older version sends the day also with OFF (known limit of the TASK-124 page); and a choice for OFF made without internet counts only once that device is online.
   For example: "With sharing OFF, an updated device sends nothing of a moved or missed task. A device or Android app with an older version still can."
2. **Owner page and decision 86, going back: a change of day in the plan's edit form stops Claude and the partner's page nearly always, not "can".** The builder's own runs say 272 of 315 such changes on data of this version (way-back-plans-1 and -2, `form`, `serverNewlyRefuses`); the records do not give the number. It cannot be repaired on the older version.
   Say so, and give the way out: do not change the day there; write a new task and remove the old one.

### 1. Integration: complete
- **App code, ran** (`integration.py`): the six planning scripts are byte for byte those of 3f8807ac apart from tokens, with the same 309 changed lines. index.html: 86 lines out, 86 in, only the token. storage.js equals 99c24578. No change to sw.js, rules, functions, extension, scripts or the known-failures list. www/ equals the root.
- **Merges, ran:** every line that 5415e1e8, bb035792, c1e86d9b and 99c24578 added was looked up in this head. The missing ones are all replaced on purpose: pins, counts, retired tokens, older sentences of the two owner pages, one CODEMAP line, four lines that TASK-126 changed. No record and no test is lost.
- **Token:** 20261228-planning first appears in e517aa0a and is not on origin/main (6ae42cb2).
- **Pins, computed again:** web 9f33b48d, bundle 25754a4c, rules 14031b8f; off switch ad6a128a and 0cc62f6a. All equal to ci.yml.
- **Counts:** the list holds 3,078 cases = 912 mandatory + 2,141 wider + 25 in the two specs with their own jobs.

### 2. Sharing OFF with moved, missed and renamed tasks
- **The four new cases, ran:** green. Five faults planted in storage.js, each noticed: the timeline and lists sent with OFF; only the priorities sent; "never chosen" taken as ON; the old ON not checked with the server; only a moved task's name sent (seen in the reads of all three OFF cases).
  With traces on, case :772 can also stop on a damaged trace file. That happened to the builder (red-1) and to me, so that red proves nothing. The reds of red-2 and mine without traces are for the right reason.
- **Own probes, ran, 5 of 5 clean:** partner accepted after the moves; ten more moves with two reloads; another account on the same browser with ON and back; ON to OFF with moves straight after; moves without a connection. Read all the time as the partner: 0 of 2,349 reads held anything of the day. The other account's record held nothing of the first person's.

### 3. Going back: right, and no separate build is needed
- **Git, ran in a clone from the live commit:** back, forward, and back a second time give exactly the named trees. So do off switch first, `way-back-with-sharing-off` after the three steps, and reverting sharing OFF after this. The two warnings are true: both wrong orders stop with conflicts.
- **Data, ran:** two devices, each changing new, old, new at a random moment with its own stored copy, also unsent changes (`switch.mjs`): 169 histories, 676 changes of version, 1,051 moves. No task gone, none twice, no other task changed, both devices agree, and at the end the new version placed the task every time.
- **Browser, ran with both builds:** four missed tasks moved, one of them and a Start without a connection, then back, moves on the old version, a Stop there, and forward. All plans and the 12 entries stayed equal. A 20-minute session started offline on this version was logged whole on the older one, the same as without going back. (A session under a minute is not logged, on either version.)
- **Deadlines, ran:** saves over several days, not only on one: the older version differs on the day of a save and the day after and on no other (11,684 of 243,960 day checks). Going forward changes nothing stored, and the next save counted every time. A save made on the older version can lose there exactly as often as on its own data (7,399 of 16,264 both).
- **Decision:** the older version reads everything this one stores, and what comes back are faults that are live today. A separate build would carry its own risk for no data saved. Right, with should-fix 2.

### 4. Records
Decision 86, limits 13 and 14 now name the two rare cases of 5415e1e8. TASKS, CHANGELOG, CODEMAP, SMOKETEST and the note on the TASK-124 page are right. TASK-128: 20 rounds of 267 = 5,340, none red, and hosted run 52171005950 is on 75593875 with 16 of 16, as the report says.

### 5. The reds
- The builder's 20 local reds: all on the unchanged known list, compared by title.
- Hosted run 52274743794: one failure outside the list, the case above, in shard 3; the other three shards have none.
- **Here, one red outside the list:** learning-plan-ui.spec.js:1619 (Start Focus after leaving a session; the menu button is not visible). On this PC it fails 11 of 12 on this head and 12 of 12 on 99c24578, and it is green in the hosted run. So it does not come from this release. The cause is not traced; it deserves its own look, because it could be a real fault in leaving a focus session.

### Notes
- The script behind way-back-deadlines.txt is not in the builder's evidence folder. My own run gives the same answer.
- Decision 86 gives the deadline numbers for three saves on one day; the statement also holds over several days.

### Tests run here
npm test: 3,335 tests, 3,334 passed, 0 failed, 1 skipped. Lint 0 errors. Browser: sharing text, start with sharing OFF, planning numbers, unfinished and way back 85 of 85; the plan, partner, tomorrow, calendar, completion, today and review specs 517 of 563, 45 of the 46 reds on the known list and the one above. household-my-day with the Meal Prep emulators 21 of 21.

### Not checked
The cause and the fix of the red case; the accounting, full-storage, overtaken, offline-opening and settings-sync specs (builder and hosted only); a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and its installed rules, the deployed functions, GitHub Pages. No app code was changed, nothing merged or deployed.

## TASK-124, a write of the day that was never answered · 2026-12-28 · independent review of `task-124-leak-after-reconnect` (Claude, not the builder)

**Verdict: 63cfd488 (base 99c24578): APPROVED.** No must-fix, two should-fix (one test file, one paragraph; no app code). Gate: `approved`, held for the owner (privacy).
My approval of 99c24578 had listed "a connection that dies without a sign" as not checked. That was this leak, and I should have forced it then. The hosted runs that approval waited for, 52250714555 and 52250719555, ended green on exactly those heads.
Nothing merged or deployed, no app code changed. Evidence: D:/ChronaSenseQualificationEvidence/20261228-leak-after-reconnect-review/.

### Should
- **S1. Two lines of the fix have no test.** With `if (sending.again) publishSharedAccountability()` taken out, all 9 new cases stay green, but with ON and online the second of two quick changes never reaches the partner until something else changes. With the reset of the signature after a failed send taken out, also 9 green, but the same day is not sent again after a failure. The code is right in both; my cases p13 and p14 (rvp-f.spec.js) pass on it and each goes red without its line. Add them; WIDER_COUNT then goes up by 2.
- **S2. One more limit for DECISIONS #87, "Not cured".** The compare looks at the record, not at the choice. If the smaller record is stored a moment before OFF itself, and a day arrives between the two, the server refuses it, but this device has not heard OFF yet and sends the day again. Forced with 0.26 s between the two: readable for 0.11 s, then this device cleans it. If its line ends exactly then, the day stays until it is back (forced, 4 s, clean afterwards). Pressed online, the choice goes out first (8 of 8 presses), so this needs an OFF that was pressed without internet, or a choice that had to be sent twice. Not new: the version before does the same. The text "is refused, and the choice is looked at again" sounds safer than it is.

### 1. Cause and fix
- **SDK:** read in 10.12.2, and the same lines are in the minified file the app loads. At a disconnect it drops only writes that have a compare value **and** were sent. Everything else is sent again before `.info/connected` is reported.
- **So a transaction made while there is no connection is kept and sent at the reconnect.** Forced directly on the SDK: with a changed record the server refuses it; with the same record it is accepted. The compare alone is not enough. What closes this is that the app starts none in that state: "live" is removed in the same step in which the SDK drops its writes, and only one send runs at a time, so none waits behind another.
- **Forced in the app, no day readable in any:** a change in the same step as goOffline; changes while the socket is gone; a line dead without a sign, then closed; the same line alive again with its messages arriving after OFF. 99c24578 sends the day again in the last two.
- **First call:** the own copy, or null when it is not there yet. Null is refused by the server if a record exists, and the function is asked again with the real one. A repeat sends the record as it was built at the first try, so it can be older by the time of one answer; the newest goes right after.
- **Choice first, record later:** a day that was on its way can be readable until this device's own clean record arrives (0.6 s with a line of 0.6 s). DECISIONS says so. Same as before.
- With the look at the choice inside the transaction taken out, all 9 cases stay green too: when OFF is heard, the smaller record is sent in the same step and ends the transaction. It is a second lock, not the one that holds. Keep it.

### 2. Permission
Yes, a transaction needs to read the place. The rules file lets the owner read and write the own `shared`, with or without a partner, so linking and unlinking do not matter. The file is the same as on `main` (14031b8f). **Which rules are installed on the live database was not checked.** If the owner could not read there, the partner would get no new day with ON; nothing would leak. Look at it before the release.
Another account while a send waits: the next account's record is sent, nothing of the first in it, and back again works.

### 3. ON
- Two devices changing in turn, 12 changes on a slow line: 12 messages, none in the 8 s after, 600 reads and none without the day.
- Conflicts without end: 25 tries, then "maxretry", then quiet; the next change goes. Refused: 2 tries for 2 changes, no loop.
- One message per change, also with 15 kB and with an emoji cut in half. The first send after a start needs two, so closing the app at once can lose that one until the next start.
- While the answer never comes: another save took 3 ms, and OFF goes at once. Only a newer day waits. Entries, plans, timer: no line changed.
- Partner: one change on the server per send, as before, so no flicker. My old probe for ON (offline, dropping line, stored copy, other account) passes.

### 4. OFF and "never chosen"
As before. OFF pressed while a day is on its way, and ON/OFF four times quickly: clean each time. "OFF, then ON elsewhere: the day is missing until this device hears ON": **accept.** It shows less, for a moment, and corrects itself.

### 5. Other writes that can be repeated
`public` (deep work today, name, avatar), `partnerUid`, `pairCode`, `pairs`, nudges: none holds anything that OFF hides. A repeated OFF record is the smaller one. The room itself is readable by the owner only. The server's plan update compares too and reads the choice after the record. No other writer of the day.

### 6. Tests
- On 99c24578 **5 of the 9 are red, not 9**, each because the day was readable or sent again. The other 4 say that ON and the ordinary case stay as they were, and are green on both; CHANGELOG says it right.
- The changed older tests check no less: they now also count or compare transactions, and the writer check also names the only caller.
- remaining-remote-account-isolation: the same 18 of 27 fail on 63cfd488 and 99c24578, and all 18 are on the known list.
- Faults planted: 3 of 6 caught (`set()` again; several at a time; own record not followed). The other 3: S1 and the last point of 1. All undone, in a throwaway clone.

### 7. Texts and records
Owner page: now true ("Until it knows, it sends nothing of the day"), no change needed. DECISIONS: true except S2. The off-switch pins in ci.yml are marked as not recomputed; do that at the integration.
Pins recomputed and equal: web 741fa062, bundle 84190daa, rules 14031b8f. List 3,074 = 2,137 + 912 + 25. www/ equal. One new token, the old one retired.

### Tests run here
New spec 9 of 9. Sharing text, partner-view, wife-shared 47; settings-sync, planning numbers, previous-day list 87; start and offline 12: all passed. My older probes 21 of 21. New probes: all orders above. `npm test`: exit 0, 3,280 passed, 1 skipped, 0 failed.

### Not checked
A hosted run of 63cfd488 (none exists); the live database and its installed rules; a real phone that sleeps, the Android app, Safari, Firefox, real accounts, GitHub Pages; the merge into `release-sharing-off` and `way-back-with-sharing-off`.

## Release "sharing OFF" and its way back, with the fix for a write without an answer · 2026-12-28 · independent review of the merges (Claude, not the builder)

**Verdict: `release-sharing-off` 68c029155de36e81255f362fc36718cf28d02047: APPROVED. `way-back-with-sharing-off` d4fdbf91c99f565932fe08ea507a843e92e9fdc7: APPROVED.** No must-fix, no should-fix. Gate: `approved`, held for the owner (privacy).
Condition, per head: its hosted run ends green on exactly this commit, 52302709101 for the release and 52302735313 for the way back. Both were still running when this was written (7 jobs green each, none red).
Record only: this entry is not to be merged into these heads. Nothing merged or deployed, no app code changed. Evidence: D:/ChronaSenseQualificationEvidence/20261228-resend-merges-review/.

### 1. Only the approved fix
- storage.js is byte for byte that of 63cfd488 in both heads. index.html differs from 63cfd488 (release) and from dd05070d (way back) only by the token, 86 places. No other app file, rule, function, script or sw.js changed. www/ equals the root.
- Tokens `20261228-sharing-resend` and `20261228-resend-way-back`: not on `main`, and in no commit before the merges that made them. The old ones are retired in the test list.
- The release head is a parent of the way back's head. The way back differs from it in app files only by index.html and the switched-off sw.js, as before.

### 2. S1 and S2 are done
- p13 and p14 are in both heads and pass. Without its line each goes red, and only that one, on both heads.
- Lists: 3,076 = 2,139 + 912 + 25 and 3,055 = 2,118 + 912 + 25.
- DECISIONS #87 has the limit, true and complete. Both owner pages say it in plain words, and say first that every device with an older version, also the live one and the Android app, can show the day again; what to do (update every device, or Remove partner); and to do that **before** going back. I found no promise that is too big.

### 3. Pins
Built again from the commits, all equal to ci.yml: release 24b56ffc / b10722ad, way back ac093e7b / a7f77918, release with only the off switch changed 7dc7766b / b15b03c0, rules 14031b8f. "Unchanged" after the last commits is right: since the pins were set, only tests and texts changed.

### 4. Going back
In a throwaway clone, from live 6ae42cb2 with the releases merged in order: A, B and C, forward, and each a second time and (A, B) forward again, both without the off switch and with it pushed and then reverted. 26 of 26 steps give exactly the named tree. With the switch pushed and not reverted, A and B stop with a conflict in ci.yml only, as the pages say.

### 5. Tests run here
| | Release | Way back |
|---|---|---|
| reconnect | 11 | 11 |
| sharing text, partner-view, wife-shared, start (release also offline) | 59 | 54 |
| planning numbers, previous-day list, after midnight | 44 | 44 |
| way back spec | - | 7 |

All passed; the two node files on the writer and the tokens too.
My own round trip, with sharing ON and with OFF: the release writes, the way back opens over it, then the release again. Entries, plans, settings and partner are the same after each opening, a new session is saved in each build, and the partner's record keeps to the choice. 2 of 2.

### Notes, no action
- DECISIONS says "with OFF nobody does" about following the own record. A device that had ON in this session goes on following until it is reloaded or signs out. It only reads its own record.
- The live rules: the coordinator's records show 14031b8f deployed and read back on December 23, 2026, and it is the file in both heads. I did not check the live database myself. The coordinator checks it again, read only, before the release.

### Not checked
The end of the two hosted runs; the whole npm test chain, household-my-day, pairing and settings-sync on these heads (builder and hosted only; settings-sync and npm test passed here on 63cfd488, same storage.js); a real phone, the Android app, Safari, Firefox, real accounts, the live database, GitHub Pages.

## TASK-133, a phone with old unresolved records shows newer entries of the PC - CHANGES NEEDED (2026-12-27, commit 5b6e8f9, base 7559387)

**The app change itself is right and safe. No time was lost, doubled, invented or overwritten.** What must change is one new test, which is red by chance. Two more ways into the same kind of stuck state stay open.
Gate when fixed: `approved`, held for the owner (accounting). Nothing was merged or deployed; no app code was changed by this review.

### Must fix
- **M1. The new test "nothing pressed on the phone changes the server" is red by chance: 7 of 9 runs here.** tests/legacy-phone-stuck-read.spec.js:179 reads the queue once, right after "Keep server version". An ordinary refresh is often still on its way then. Wait for the empty queue (`expect.poll`): 10 of 10 pass. The app is not at fault.

### Should fix (both are older than this change; live 6ae42cb has both)
- **S1. A refresh that itself ended in a conflict stays stuck behind the old entries, also with this fix.** This is the same picture for the person: the PC's entries never appear, live or after a reload, until they decide about the old entries.
  - Repro (P1 in zz-rv-probes.spec.js): old entries block; for a moment the server has a break and an Away both active; the refresh becomes `conflict: incoherent-account-state`. The server is put right and the PC saves: not shown, also not after a reload. Without old entries the phone recovers by itself (P1b).
  - Cause: accounting-command.js:1500 takes only `phase === 'captured'`. At the head of the queue such a conflict is planned again, behind a blocked item never. From the code, no scheduled block is kept meanwhile either (`accountingHydratePending`).
  - Rare: it needs a server state that is unclear for a moment. But it does not end by itself, and the task promises "always".
- **S2. Full device and a press that only the open page holds: the same stuck state does happen** (the builder's open point). Repro (P2): a refresh with confirmedOnly false waits in its slot, a Start then finds no room. The view stays old, also after "Check now". With confirmedOnly true it is shown. It ends when there is room; the Start was then sent. No time is lost by it.
- A small patch for S1 and S2 is in the evidence folder (suggested.patch: one shared condition for both places). With it P1 and P2 are shown, and 300 random histories are clean. It has not had the full test run.
- **S3. Before this goes into a release:** a new `?v=` token for accounting-command.js if 20261226-overtaken-start has shipped by then, the pins and the test count in ci.yml, and the new spec in a hosted list (it is not in MANDATORY_SPECS). CODEMAP, DECISIONS, CHANGELOG and TEST_REPORT have nothing about TASK-133 yet.

### Notes
- N1. Each drain frees one stuck refresh. With nine planted, the entries appear at once, but 4 to 6 refreshes were left for a while and no scheduled block is kept until the last is gone. The app itself makes at most one per tab, so this is theory.
- N2. A refresh that carries a frame still waits (P5), as the unit test wants. With a confirmed record the frame is not used, so it could pass too. I found only a two-tab first load within milliseconds as a way there; not reproduced.
- N3. From the code: a refresh also does not pass when the drain stops earlier, because the press before the waiting one is not in the queue (`predecessor-unconfirmed`, for example still in its slot on a full device). Older than this change, not run.
- N4. tests/legacy-second-device-sync.spec.js "existing envelope stale" is red by chance on this PC ("fully confirmed cache can report synced"): 3 of 8 here, 7 of 12 on the base. Not from this change, but it is a mandatory hosted test.

### Answers
1. **Cause right, fix small and right.** Forced on 6ae42cb, e83c715 and 7559387: stuck each time, free with the fix. Reading it as a confirmed read is needed: without that, own writes that are not settled are shown as confirmed (planted fault, noticed). For S1 the condition is too narrow.
2. **Time is safe.** After the fix the old refresh does exactly what an ordinary confirmed read does at that place.
   - 2,000 random histories at the real coordinator (16,336 stuck refreshes; two tabs, two accounts with a switch in the middle of a read, lost answers, refused writes, offline, clock back and a day ahead, reloads): the result was the same each time as on the base with ordinary confirmed reads. 0 lost, 0 doubled, 0 invented. Two histories ended with refreshes still left (N1), on the base too.
   - 20 random histories in the browser (offline, full, silent; timer, Away, break, Focus; check-ins; another device ends or takes over) with 2 to 8 planted refreshes each: all pass, none left.
   - With old entries planted as well: 5 of 7 pass (4 seeds of the main run, 3 of a first try that my own time limit cut off). In the other two (1002, 9102) my model objects to minutes that are only offered; the base with ordinary confirmed reads gives the identical result. Nothing lost or doubled.
   - Timer, Away, break and Focus running here, old entries and a stuck refresh, ended on another device: shown as ended, each entry once, nothing offered twice, new time is taken after "Keep server version".
3. **Yes, it can happen there:** S2.
4. **Yes.** Any blocked item can be in front, and the fix covers all of those. Not covered: S1, S2, and N2 and N3 in theory.
5. **Stuck phones get free by themselves** on the first opening, from all three versions; the old entries are kept byte for byte. On 08abd2d7 a phone that is still stuck stays stuck, as on live, and loses nothing. A phone already freed works there. "Keep server version" and a new Start work.
6. **Scheduled blocks: none missing in the forced case** (all four days). The look-back is a separate fault: a healthy phone, closed for four days, records only yesterday and today (P8; `candidateKeys` in `autoLogDueTemplates`). It needs its own task, and the owner should say how far back it may log.
7. **Planted faults: 7 of 9 noticed by the new unit test.** Not noticed: the old rule for confirmedOnly true taken out, and "captured" taken out; accounting-room and accounting-orphan-recovery do not notice them either; the rest of the suite was not run on them. `www/` identical, known-failures list unchanged.

### Tests
npm test: 3,276 tests, 3,275 passed, 0 failed, 1 skipped. Lint and mirror check pass. The builder's spec and the second-device spec: 10 of 12, the two red ones are M1 and N4.

### Not verified
A real phone, the Android app, other browsers, real accounts, a hosted run, SMOKETEST.md by hand, the whole accounting browser suite (the builder's log says 484 passed; not repeated). Two tabs and a change of account were checked in the browser only with two tabs; the account change ran at the coordinator only. No check-in was forced directly beside old entries, only in the random histories.

Evidence: D:/ChronaSenseQualificationEvidence/20261228-task133-review/ (logs, harness, suggested.patch).

## TASK-133 round 2, a phone with old unresolved entries shows the PC's entries - APPROVED (2026-12-28, head 928737f, app code 9e4f7c0, base 7559387)

**No must-fix. The app code is right and safe: no time was lost, doubled or invented.**
Gate: `approved`, held for the owner (accounting). Nothing was merged or deployed; no app code was changed by this review.
**R2-1 below is to be done before the owner reads the page.** It is words only and needs no new review.

### Should fix
- **R2-1. Two sentences on the owner page are not true, and one thing is missing** (docs/RELEASE_TASK_133_PHONE_SHOWS_PC.md).
  - "This also works when the phone's storage is full": no. On a full phone the PC's entry did not appear (own case; the app itself says "Time from your other devices may be missing"). That is limit 4 of DECISIONS #79. What was cured is narrower: a press that found no room no longer keeps the PC's entries away.
  - "Scheduled blocks are recorded again while old entries wait": they are kept on the phone and drawn in its timeline, but sent only after the decision about the old entries. Until then the PC does not have them (own case: 2 kept, 0 on the server; after "Keep server version" 2).
  - Missing: while old entries wait, the phone takes no Start, Stop or log (see 23307). "You can still decide later" sounds as if waiting costs nothing. Say: decide soon.
- **R2-2. When this is put on the sharing-off release:** a trial merge with 0eaeccb conflicts in index.html (also www/), package.json, personal-day-boundary-web-runtime.test.js and TEST_REPORT.md. The merged files need a new token (20261228-stuck-refresh is already published with other bytes), new pins and new counts. The branch base-20261225 already holds a TASK-133 entry with status `todo` in TASKS.md; keep one.

### Findings of round 1
- **M1 closed.** It waits for the empty queue and then checks entries and timer again, so it asks for more than before.
- **S1, S2 closed.** Forced cases red on 5b6e8f9 for the right reason (the PC's entry is missing), green now. My own repros P1 and P2 too.
- **S3 closed** for this branch: token, records, count 922, new spec in the mandatory list. Both pins worked out again and equal.
- **N4 closed**; it was a fault in the app. Red on 7559387 and 5b6e8f9.
- N1, N2, N3 stay as they are: theory, written down or older.

### Answers
1. **No test is weakened.** The forced second-device case: "uncertain" is red on 7559387 because the PC's entries are missing, "stale" because of "Sync now" (N4). On 5b6e8f9 the new spec has 3 red (S1, S2, Sync now). On the new code all 24 runs are green. "Mixed builds" asks the same, in one moment (4 of 4).
2. **`readableNow` never let anything pass that holds local time or a dependency.** 2,000 own histories at the coordinator: 12,711 presses, 7,703 refreshes, 1,280 times the app died in the middle of a storage write, 1,371 presses during the read of a refresh, two tabs, reloads, a device full by real size, unclear server moments, presses that follow each other. 0 lost, 0 doubled, 0 invented, no refresh left that could be read. 1,524 of the refreshes carried local time or a dependency; none that must wait passed anything. The base left a readable one in 160 of 300 histories, 5b6e8f9 in 51 of 300.
   Not counted as lost: presses that only the open page held when that page closed (1,113). That is the known limit of a full device.
3. **"Sync now" does not say "synced" while a real change waits.** A late Start, a kept log, a phone-usage request, old entries, and a Start only the page holds, each beside a refresh in the last moment: "accounting pending" each time. Only a refresh: "synced". A change put aside for review does not count, as before.
4. **The four histories end exactly the same on the base and here** (entries, open session, offers, queue).
   - **13311: known limit, no task.** The PC had stopped the session at 23; the last check-in here was at 32. 23-25 is offered; what the phone showed after that is not known time (#85, limit 6).
   - **23301: a refused Stop. Real, medium; same task as 23307.** Old entries and a check-in wait, Stop at 40 is refused. Offered up to 39; the session went on showing until 56.
   - **23303: time offered after the person had left. Real, small; own small task.** The break ran out by itself, and Work 20-26 and 28-43 is offered although nobody was there. Nothing is logged without a press, but one press would log time that was not worked.
   - **23307: a refused Stop. Real, the most serious of the four; own task, P1.** Old entries wait, Stop at 29 and 38 is refused with "Changing time waits for your retained accounting operation". Nothing is kept: 24-26 is neither logged nor offered.
     It also happens **online with no other device** (own case, same on the base): Stop at 10 is refused, after the decision Stop at 20 logs 0-20, 10 minutes too many. Until it is cured the owner should decide about old entries soon.
5. **No tracked file is missing.** Against the base: 17 changed, 3 new, none deleted or renamed; the six tests/zz-* files are equal to the base. Those 20 are the intended ones. www/ identical. index.html differs only by the token and `accountingOnlyReads`. Known-failures list, rules, Functions and service worker unchanged.
6. **Owner page:** plain, but see R2-1. The rest is true, also the way back (tried again from all three versions, there and forward).

### Hosted run 52243759399
Read from the logs, commit checked. Exactly two failures outside the known list: guided-measurement-loop "planned routine activity" (Chromium: "Received signal 11 SEGV_MAPERR") and partner-sharing-text "this device cannot save the change" (the note says "Saved. This list is up to date." while offline). The second is TASK-132; its cure is in 0eaeccb. The mandatory jobs are green.
**I agree: no second hosted run here,** as long as the integrated release gets a full green one. That run decides, not this one.

### Older faults found on the way (not from this change, not to be fixed here)
- Focus ended offline here and on another device in exactly the same instant: the end stays a conflict (`physical-source-changed`), and everything pressed after it waits. The same on the base with nothing planted (41000). One second apart it does not happen, so in real life almost never. Worth a line in the list of known faults.
- The scheduled look-back of two days, as in round 1.

### Tests
npm test: 3,279 tests, 3,278 passed, 0 failed, 1 skipped. Lint 0 errors, 210 warnings. My 12 probes of round 1 pass. 7 new random histories in the browser: 5 pass; 41000 and 41006 are red on the base in the same way, also with nothing planted (41006 only by the words "Work block", "Ping" or "time not known" in a review line, R3-2 of TASK-128).

### Not verified
A real phone, the Android app, other browsers, real accounts, SMOKETEST.md by hand, the merged release. The whole accounting browser suite was not repeated here (the hosted mandatory jobs ran it). Refused Stop online was compared with the base only, not with live.

Evidence: D:/ChronaSenseQualificationEvidence/20261228-task133-review/r2/.

## TASK-135, a Stop while old entries wait keeps its time - CHANGES NEEDED (2026-12-28, head 631be24, base f6333bd)

**One must-fix. The main fix is right: on one device, Start, Stop and the ends keep their own time.** But stopping another device's session from here can lock this device, and time pressed after it is then lost.
Gate: `approved` when it passes, held for the owner (accounting). Nothing was merged or deployed; no app code was changed by this review.

### Must fix
- **M1. After a kept Stop of the PC's session, the phone hangs as soon as the PC checks in once before the decision.** The PC does that by itself every 30 minutes; nobody has to press anything there.
  - Forced case: PC work from 0, old entries on the phone from 8, Stop on the phone at 10, the PC stays open until 31, decision at 40. The server is right (PC work 0-10, timer stopped). The phone goes on showing the session as running and refuses every further press ("... waits for your retained accounting operation").
  - "Check now" and a reload do not help. "Keep server version", which the app offers there, answers "Nothing was changed". Only a new timer change on another device frees it.
  - **Time is lost (Hard Rule 9).** Stop at 10, Start "Phone next" at 12: after the decision that Start stays behind the stuck Stop and is not sent, and its Stop at 50 is refused. When the PC then works 100-110, "Phone next" is put aside as "kept as unconfirmed" with no time offered. Minutes 12-50 are nowhere.
  - The base refuses the Stop and does not hang. Offline without old entries it did not happen either (2 cases).
  - Cause: `project()` in index.html. The refresh takes in the PC's new `blockStartTime` while the Stop waits, so the screen no longer equals the state noted at the press, and the accepted Stop is never applied here (`local-projection-unconfirmed`).
  - A cure that worked in my trial: let what is confirmed be replaced for this Stop too, `const wentOn = (resumed !== undefined || !!operation.input.remoteStop) && !!committed`. With it six of my cases that hang or could hang end right, also the kept Start after it. Only a trial: the whole suite was not run on it.
  - Wanted: a test with a check-in of the PC between press and decision, with a Start after the Stop, and with a phone already stuck by this build.

### Should fix
- **S1. The top line of My Day is not true.** It says "Started offline — waiting to sync" although the phone is online and waits for the person (index.html:10169). It is the first line one sees; the right text stands further down. Use the same words there, also for "Running · saved here, waiting to sync".
- **S2. The owner page must say what happens to the PC's session.** "Your other devices do not see what you press here" is true but leaves out the result: if you stop the PC's session on the phone, the PC goes on. After the decision it ends at the moment of your Stop, and what the PC counted after that is neither logged nor offered (own case: PC open until 65, logged 0-10). That is the same offline and is right if you did stop; but someone who worked on at the PC must know it.

### Notes
- N1. If the PC logs in between (0-15) and goes on, the kept Stop at 10 is put aside with "this device's clock is behind the session's start". Nothing is lost, but the reason is wrong. Older text, seen more often now.
- N2. **Older fault, own task:** Stop in two tabs in exactly the same moment leaves "ordinary-source-unreadable"; the timer goes on and neither Stop is sent, also after a reload. The same on the base, offline and without old entries. 150 ms apart it is right.
- N3. Old entries that come out of the very first download (`dependsOn`) still refuse every press, by the code. Safe, but the owner page reads as if every case were cured. Not forced here.
- N4. On a device with no room at all the Stop is held in the open page only, and the session goes on showing as running. The app says so; the press is gone if the page closes. Known limit.

### Answers
1. **Hard Rule 9: yes for a session of this device, no for M1.** Right in my cases: decision after days, over midnight; old entries lying over the running session; Stop, Start, Stop; old entries arriving after the kept Stop; the PC taking over (put aside, the session goes on there) or ending it; two tabs; the decision in the same moment as the Stop; change of account; the app killed right after the first write; clock set back (refused with a message, or put aside); check-ins; both answers to "Timer was running"; old entries that settle by themselves.
   There is no second answer: only "Keep server version" exists, and it is given on the device that has the old entries. Another device cannot give it; another tab can (right).
2. **"Never sent, change no session" is true.** The decision changes neither the server nor the session. What does change while a press waits is the confirmed state, by refreshes; that was not thought of, and is M1.
3. **The words** are right below and after a reload, and fit at 390 and 320 wide; not in the top line (S1). Refused presses (Away, break, Focus, switch, quick save, reset) each give a message and leave the kept Stop as it was; a Start after them works.
4. **The changed tests are right.** The phone test still proves that the server is unchanged before the decision, and now also the right time after it. The harness test only gets the new named piece. No protection is gone.
5. **My own case:** base 0-20, now 0-10. 23301 and 23307: red on the base, right now; 23303 right too. 20 new histories with old entries: 17 right. 61002 and 62004 end the same on the base (time after the last check-in, known limit). 62003 hung in 1 of 5 runs here and 1 of 4 on the base (a check-in without an answer), so it is older; worth looking at on its own. These histories do not stop another device's session, so they cannot find M1.
6. **Way back:** to live 6ae42cb and to way-back-task-128 (08abd2d) and forward again: Stop, Stop-Start and the Stop of the PC's session arrive with the right time. With a check-in of the PC the same hang as M1 is there after coming forward, and on the way-back build too.
7. **Records right:** count 943 (listed), both pins worked out again and equal, `www/` identical, new token everywhere, known-failures list unchanged, no file missing. Hosted run 52290040930: success, 16 of 16, on this commit. Page 133 now says what R2-1 asked for. Page 135 is plain; see S2 and N3.

### Tests
npm test: 3,279 tests, 3,278 passed, 0 failed, 1 skipped. Lint 0 errors, 210 warnings. The builder's new spec and the changed phone spec: 31 of 31. Planted faults: 3 of 3 noticed (confirmed session, Stop of another device, waiting text).

### Not verified
A real phone, the Android app, other browsers, real accounts, SMOKETEST.md by hand. The whole accounting browser suite was not repeated (the hosted run did it). M1 was not looked for on live or the other releases; there the Stop is refused while old entries wait.

Evidence: D:/ChronaSenseQualificationEvidence/20261228-task135-review/ (logs, harness, suggested.patch).

## Planning release, the difference 27143b97..7c0f5225 · 2026-12-28 · independent review of `release-planning` (Claude, not the builder)

**Verdict: 7c0f5225: APPROVED, on one condition.** No must-fix, one should-fix (one line of a test file; no app code). Gate: `approved`, held for the owner (privacy, planning data).
**Condition:** hosted run 52317094057 (this head) ends with no red outside `scripts/ci-known-failures.json`, except the two named here: focus-my-day-controls.spec.js:350 (13 px, TASK-126 item 1, TASK-139) and partner-sharing-text.spec.js:376 (S1). The run was still going when this was written. Any other red cancels the approval until its cause is known.
Only the difference was reviewed; the rest is in the entry on 27143b97. Nothing merged or deployed, no app code changed. Evidence: D:/ChronaSenseQualificationEvidence/20261228-release-planning-review-2/.

### Should
- **S1. partner-sharing-text.spec.js:376 is a race in the test, and it is old.** Red once in my batch; alone 10 of 12 red here and 9 of 12 red on 27143b97. The test waits until her record has any totals, then closes her app. The first record can still say 0 minutes, because her entries have not arrived. The partner's page then rightly shows 0m, not 1h 15m. Measured: 10 of 12 first records had 0 minutes, and 10 of 12 were red; with a wait for `deepMin === 75`, 12 of 12 green although 11 first records had 0. Change that one wait. In the app it means: a device without her entries can send 0 minutes first, and closing it at once leaves that until the next record. Not from this difference.

### 1. The merge
- storage.js and its copy in www are byte-equal to 68c02915. index.html: 86 lines out, 86 in, only the token; equal to both parents without tokens. No other app file, no rules, function, extension, script or known-failures change. www equals the root.
- No record or test lost from either parent. Every line that e07cd5ca (30) and 64eb4cc3 (38) added to REVIEW.md is here.
- Token 20261228-resend-planning is new and was never on `main`.
- Pins recomputed: web abb83b6d, bundle 400e7a04, rules 14031b8f; with the off switch 3371484b and e876bf79. All equal ci.yml. Counts from `--list`: 912 + 2,152 + 25 = 3,089.
- Rehearsal in a throwaway clone, from `main` 6ae42cb2: sharing-off, then this release; back gives the files of 68c02915, forward this release, back a second time too; also with the off switch used first, and then on to way-back-with-sharing-off.

### 2. The tests
No check weakened. The spies now also count `transaction`; "ON sends exactly" compares what the transaction writes with the same fixture. Faults planted in storage.js, each red: numbers sent before the plans are known (6 of 24), `set` in place of the transaction (6 of 7), one extra field with ON (2 of 2), a timer that publishes (red in partner-plan-empty-day). With the look at the choice inside the transaction taken out, all 11 cases stay green. That is the second lock already described in the review of 63cfd488, not a new gap.

### 3. The leak
partner-sharing-text:772 with a change just before the line dies and its answer dropped: 6 of 6 green here, no day in 181 to 241 reads each; 6 of 6 red on 27143b97. My own forcing, not the builder's.

### 4. My earlier findings
Both text findings of 64eb4cc3 are closed: the owner page says what an updated device sends, with its exceptions, and what to do with a task's day after going back.

### 5. After going back
Own script, three seeds, 428 histories with the task alive, the real reader of the server:
- Day changed in the form: 428 of 428 refused. A new task and the old one removed **instead**, in either order: 0 of 428 refused, nothing lost.
- Day already changed: add and remove, form back, another day, rename, done, move from Unfinished: 428 of 428 stay refused.
- Forward again and one move: 428 of 428 repaired, on the right day.

The builder's 272 of 315 and 267 of 298 count other histories; the statement is the same. The owner page and DECISIONS #86 say it plainly and correctly.

### Tests run here
npm test: 3,335 tests, 3,334 passed, 0 failed, 1 skipped. Lint 0 errors. Browser, 11 files on sharing, numbers, unfinished, way back and partner: 143 of 144, the red one is S1. household-my-day with the Meal Prep emulators 21 of 21.

### Not checked
The result of the hosted run; the accounting, full-storage, offline-opening, settings-sync and other browser files (hosted only); a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and its installed rules, the deployed functions, GitHub Pages.

## TASK-130 and TASK-131, weekly text and "Save plan" — CHANGES NEEDED, one must-fix (2026-12-27, head e1fd89a0, base c1e86d9b)

Independent review by Claude, who did not build this. Emulated browser and made-up data only.

### Must-fix
**M1. After a text from a fast clock, a truly newer text of another device can be lost without a message (TASK-130).** The base does not lose it in this case, so the fix moves the fault.
- Cause: `weeklySaveTime()` gives "known time + 1". Two devices that both know the fast text and have not heard each other get the same time. `mergeWeeklyRecord()` (storage.js) takes only a later time, so each keeps its own text.
- Repro, review and plan: a text has a time one day ahead. Device A saves "A old 1". One hour later C, which has not heard A, saves "C newer". Both times are +86400001. The server holds C's text. A hears it, still shows "A old 1" with "✓ Saved", and A's next save of another box puts "A old 1" on the server. C then shows it too. No held message appears, against DECISIONS #78.
- On the base the same steps end with "C newer" everywhere. Without a fast clock both versions are right.
- Tried fix: with equal known times and a different text, `mergeWeeklyRecord` takes the server's copy (compare `.plan` for the plan). Then "C newer" stays, for review and plan. Add the case to the spec, also with typed text on A (must be held).
- Not solved by it: if A saved three times and C once, A has the later time and wins although C's text is newer. Either solve it or name it on the owner page and in DECISIONS #78.

### Should-fix
**S1. Sliding a little off "Save plan" saves.** Press 3 px inside the edge, slide 8 px, release 5 px outside: saved, and the button had not moved. The base does not save. The code checks only that the pointer moved less than 10 px, not that the page moved. Tried fix: also require that the button's place changed since the press.
**S2. A press whose release the page never hears leaves wrong labels.** Simulated: mouse down, window blur, no mouseup, then typing and Enter on "Save plan". The plan is saved and the toast says so, but "Not saved yet" stays, "Saved" is hidden and the saved weeks are not drawn until the next mouse release. Tried fix: end the press on the window's own `blur` too (`event.target === window`; a capture listener also hears each box's blur, and without that check the TASK-131 cases fail).
**S3. "Saved" can be false when this device's storage is full.** Save plan fails: "Not saved yet" is right, but no message. When Trends is drawn again it shows "✓ Saved" with the new time, while server and device both hold the old text. The base has this fault too, but the owner page now promises that "Saved" is only shown when true. Fix it or name it as a limit.
**S4. No test notices that one normal press saves twice.** With the `save.contains` check removed, one press writes the plan twice and the 7 chosen press and label cases stay green. Count the writes in a normal press case.

The tried fixes for M1, S1 and S2 passed their probes; the S1 and S2 versions also passed the 12 press and label cases run on them. The whole suite was not run on the trial.

### Notes
- Times: 1 ms steps were right for a day ahead and for the year 2286. At the largest date JavaScript knows, the save still wins but the label says "Invalid Date at invalid date". At 1e300, or a time stored as text, the save cannot win. No real clock gives those. The rules put no limit on the time, and the app does not compare weekly times with the server's.
- Two devices saving in turn, six times: 2 writes per save, none by the listener, times +1 to +6. No endless race.
- "Not saved yet" has role=status but is not tied to the button. What a screen reader says was not tested.

### Answers
1. Save time: the known times of the week's own name are all used (this device and the server's last copy, part and record). Old-name records keep their DECISIONS #78 rule. A save before the other text is heard can still lose. M1 is open.
2. DECISIONS #78 holds when the server's text has a later time (its cases pass). It does not hold for equal times (M1).
3. The save happens at the press, not at the release: it was there before a reload under the press. Right click, dragging text, touch scroll and a long touch leave nothing waiting, and the last two save nothing. A saved week pressed after a review edit opens once and stays open. Keyboard use draws at once. Open: S1, S2.
4. Labels: screenshots at 1280, 390, 360 and 320 px, 100% and 200% text where run (six sets; five images viewed). No sideways scroll, button 44 px or higher, contrast about 7:1. At 390 and 320 px with 200% text the note takes its own line above the button. After an account change no label or text of the first account stays. Open: S2, S3.
5. The 7 cases (6 scrolling, 1 sliding off) all fail on the base. Of 13 faults, 12 went red: now-only time, no server time, no record time, no +1, no holding, draw at once, no own click, slide counts, "Saved" stays, no note, no input listener, never drawn. The 13th is S4. The faults were made in copies; the app in this branch was never changed.
6. Scope: apart from the release token, index.html changes only the weekly form. index.html and www/index.html are identical. The token is on no other pushed branch and not on main. Known-failures list, rules and functions unchanged. week-names 69 -> 103 cases = +34, as 2105 -> 2139. The hosted run 52213987681 is on this head, 16 of 16; the pins and the full count were checked by that run, not recomputed here.
7. Owner page: plain, but not yet true in three places: "Your newest text wins" (M1), "Sliding off the button still cancels it" (S1), "Saved is only shown when it is true" (S2, S3). The limits must also name the many-saves case of M1. The way back is right as written; it was read, not run.

### Test-only commit c1e86d9b — APPROVED
It hides nothing that I found. No assertion was removed. A failed answer still fails its caller, closing waits for open answers, and later ones are refused (checked on the helper alone). An answer that never ends would show as a timeout. The six specs: 58 of 58. The builder's forced failure of the old files was not repeated.

### Runs
week-names on this head 103 of 103. Rules, runtime and week-name unit tests 62 of 62. ESLint 0 errors on the changed files checked.

### Not verified
A real phone, Android, Safari, Firefox, a screen reader, real accounts, the real server, a real lost mouse release (S2 is simulated). npm test and the full browser suite were not repeated here. The older app versions as the other device were not run again.

Evidence: D:/ChronaSenseQualificationEvidence/20261227-task130-131-review/
Gate after the fixes: `approved`, held for the owner (saved text and sync). Nothing was merged or deployed.

## TASK-130 and TASK-131, weekly text and "Save plan", round 2 — APPROVED, no must-fix (2026-12-28, head 213f21ac, round 1 e1fd89a0)

Recheck by Claude, who did not build this. Emulated browser, local database emulator, made-up data only.

### Round 1 findings
- **M1 solved** for review and plan. My repro now ends with "C newer" on A, on C and on the server, also after a reload. Text typed on A but not saved is held with the message.
- **S1 solved.** Sliding 8 px, 5 px outside, saves nothing. A page that moved away still counts as a press, once.
- **S2 solved** (simulated). After the window's blur the saved plan, its label and the saved weeks are right without another click.
- **S3 solved.** With full storage: "Not saved: this device's storage is full ...", no "Saved" after a redraw, the text stays in the box, and it saves when there is room. A box held for another device's text stays held through this. When only another part of the storage fails, the weekly text is saved and rightly called saved.
- **S4 solved.** The fault that saves twice now fails 6 of 7 chosen cases.

### The new rule: same time, different text, the server's copy wins
- **Right clocks: never worse than the base in what I ran.** Real Firebase SDK and emulator, two offline devices, A writes at 10:00 and C at 11:00, both orders of coming back, review and plan: base and new give the same texts on both devices and on the server, before and after the next save. The base already has the same weakness: when A's older text arrives last, it ends everywhere after A's next save. 200,000 random merges: no difference without an equal time. An equal real time needs two saves in the same millisecond.
- **After a fast text it can be worse than the base in one step.** When the older text of A arrives last, C's newer text goes from C at once, without a message. On the base C still shows it, until A's next save removes it there too. DECISIONS #78 (limit 3) and the owner page name this. Acceptable.
- Live version 6ae42cb as the other device, plan: with right clocks the same results as the base. After a fast text the new device can keep its older text over the live version's newer one. This is the named limit for old versions.

### The limit "several saves count more than a later one"
Acceptable as a named limit. It needs a fast text for that week, two devices that did not hear each other, and lasts only until the real time has caught up. The base fails in the more common case, where the fast text itself pushes out the newer one. The owner page says it plainly, with what to do.

### Should-fix, not blocking
**R1. The owner page should say that leaving a review box is a save, also when nothing was typed.** Repro: after a fast text A saves once and then only steps through the three review boxes. Its time is +4 ms, C's later single save +1 ms, and A's older text stays. So "saved several times" happens more easily than it reads. One added sentence is enough. Not saving an untouched box would make the limit smaller, but that is a separate change.

### Notes
- Faults: 20 of 21 go red. Removing only the "button moved" check stays green, because the "still on its old place" check catches the same cases. It matters only if something covers the button under the press.
- My first run of week-names gave 118 of 119. The one failure was "browser has been closed" after 6 ms, before the page opened. That case then passed 5 of 5.
- An impossible date still shows "Invalid Date", as in round 1.

### Scope
Only the weekly form, `mergeWeeklyRecord`, tests, pins and records changed. www/ is identical (parity check). The token 20261228-weekly-saved is on no other pushed branch and the earlier one is retired. Web and bundle pins recomputed: both match. Known-failures list, rules, functions, scripts and sw.js unchanged. week-names 103 -> 119 = +16, as 2139 -> 2155; the full list is 3,092 = 3,076 + 16. Hosted run 52233837905 is on this head, 16 of 16.
Unit tests of the week names, rules, runtime and settings sync: 87 of 87. Project lint: 0 errors.

### Not verified
A real phone, Android, Safari, Firefox, a screen reader, real accounts, the real server, a real lost mouse release, a really full disk. The SDK check used the real storage.js functions with the page's listener and save copied into a script, not the whole page. Versions older than 6ae42cb, the way back, npm test and the full browser suite were not run here.

Evidence: D:/ChronaSenseQualificationEvidence/20261227-task130-131-review/round2/
Gate: `approved`, held for the owner (saved text and sync). Nothing was merged or deployed.

## TASK-139, after Tab the notice never covers the Capture field · 2026-12-28 · independent review of `task-139-notice-covers-field` (Claude, not the builder)

**Verdict: 25283e14111d8022f087239f51a5376a7184abc3 (base 68c02915): APPROVED.** No must-fix, no should-fix. Gate: `approved`, held for the owner, as the task says. A hosted run has not been made; it must end green before this goes further.
Nothing merged or deployed, no app code changed. Evidence: D:/ChronaSenseQualificationEvidence/20261228-notice-covers-field-review/.

### 1. Cause and fix
- Forced order: red 4 of 4 on 68c02915 and on live 6ae42cb2 (13 px stay covered), green 4 of 4 on 25283e14. PC and phone, with and without reduced motion.
- That the browser's own scroll came last in the hosted run is a good reading of its positions, not a proof. The builder says so. The fix does not depend on it: it looks at where the page stopped, whoever moved it.

### 2. Nobody is pulled back
After Tab to the field, then moving the page, on the fix and on the base side by side. The page ended at the same place on both:
- wheel, also right after Tab while the page still moved; a finger on the touch screen; dragging the scrollbar and a click in its track (both count as a pointer press); PageUp, PageDown, arrows, Home, End, Ctrl+Home; a tapped field (builder's case).
- Focus gone from the field, notice hidden, dialog open: no move.
- Loop: 60 Tabs back and forth, then 2.5 s of quiet: no further correction, no further scroll end. In 270 forced late moves never more than one correction each. One listener, added once at the start.

### 3. Other controls
Every control on My Day reached with Tab and then with Shift+Tab, with a late move forced on each; PC and phone, text normal and twice as large (270 stops). Base: 184 stay covered. Fix: 4, all the same thing, the date field behind the calendar button, 4 px high and not visible; the same before.

### 4. Limits: true, and no worse than before
Without `scrollend`: 13 px as before. Space or Escape before the page stops: the same place as on the base. Enter: the field even came clear here.

### 5. Tests and records
- No line of an existing test was removed. The 4 late-move cases go red without the new line. The Enter/Space case goes red without its guard.
- The tap case stays green with the check in the new line taken out, because `keepClear()` itself looks for a tap and a scroll too. It goes red only with both out, as the builder did. That is enough.
- Token `20261228-notice-field` is in no commit before this one; www/ equals the root. App change: 4 lines and the token. storage.js, sw.js, rules, scripts and the known-failures list are unchanged.
- Pins built again and equal: web 96116f85, bundle 0c7d03d1, only the off switch changed a1d5501e / 461eb446, rules 14031b8f. List 3,082 = 2,145 + 912 + 25.

### 6. The four local reds
On the known list, all four by name, and red on the base 68c02915 too, with the same messages.

### Note, no action
The check stays armed until the next tap, wheel, scroll key, Enter, Space or Escape. So if the app itself scrolled the page with none of these, someone on a control would be brought back to it (forced: yes, on the base no). I looked at every place that scrolls the page and found none that does it on its own. Whoever adds one has to think of this.

### Tests run here
- focus-my-day-controls 95 of 96, the 8 neighbour specs 241 of 246 (4 known). The two others were not failed checks: the test browser ended by itself while several suites ran at once ("Test ended", "browser has been closed"). Repeated alone: 2 of 2 and 5 of 5 green on the fix.
- `npm test`: exit 0, 3,280 passed, 1 skipped, 0 failed.

### Not checked
Hosted CI; a real phone, the Android app, Safari, Firefox, a screen reader; the browser's own search in the page (Ctrl+F) while a control has the keyboard; the late scroll happening by itself, without being forced.

## TASK-137, the menu after leaving Focus - APPROVED, a test fault; one description to correct (2026-12-28, head 50eea264)
Reviewer: Claude, independent of the builder. Range 27143b97..50eea264, test fix 4c4d53bd. Evidence: D:/ChronaSenseQualificationEvidence/20261228-task137-review/. No app file changed (tests/learning-plan-ui.spec.js and records only).

**Must fix: none. The test fix can be merged.**

### Should fix (text only, no recheck needed)
1. **TASKS.md, "Seen, not changed": the weakness is not described correctly.** It says that Exit leaves the Focus screen open "with no message until it answers", "the same on live 6ae42cb2". What I saw with a server that does not answer, at 1280 and 390 px:
   - **There is a message**, within 0.3 s, at the bottom of the Focus screen (silent-1280-1700.png, silent-390-1700.png): "Saving… Saved on this device — awaiting sync … Focus ended · 2:09 PM … 7 min pending". The builder read only the text of the Focus screen; this message is in the status dock, outside it.
   - **A second Exit closes the screen** at once, and the menu is back. So does the first request that fails: tried with requests that fail after 3 s; the app's own limit for a request is 60 s (index.html:3609, read).
   - **Live is different, not the same:** there the dock says "Saving… Confirmed Focus — restored from authoritative accounting." and a second Exit is refused with "Focus can't end until your time is confirmed. Use Hide …".
   What remains true: after one Exit the big clock keeps counting and the screen stays, next to a message that says Focus has ended. Hide works, and the time is logged once.
2. **"Each session is logged once" needs "of at least a minute".** A session that rounds to 0 minutes is not logged (`focusEntry()`, `dur < 1`; ran with 20 s: menu back, no entry). That is meant, and case :1619 itself expects no entry.

### Checked
- **`--trace off`: yes.** My wide run and the 12 repeats for 64eb4cc3 all had `--trace=off`. The builder's guess was right.
- **Cause, by force, ran.** Old helper: `--trace off` 5 of 6 red, with the project's traces 4 of 4 green, Exit awaited and `--trace off` 4 of 4 green. New helper: `--trace off` 12 of 12 green, Exit started 1.5 s late 4 of 4 green. Only the moment of looking decides.
- **The helper checks no less.** It adds one condition and keeps every line after it. A Focus screen held open for ever: 3 of 3 red, in the new line, after 5 s and not 30. The one thing it now lets pass is a menu that comes back within 5 s, which the traces let pass before too.
  Whole file with `--trace off`: 53 of 78; the 25 reds are exactly this file's 25 entries on the unchanged known list. No other spec has this look-once pattern for these two menus.
- **Ways out, ran, not in the builder's list:** Escape; Exit called three times with a slow server; Exit, then reload with a silent server; Exit, then Hide; Exit, Exit; requests that fail; 65 s of silence. Menu back and 7 minutes logged once every time, no heartbeat ticker left. The builder's own list I read, not ran.
  After 65 s of silence with one Exit the screen was still open; it closed when the server was back.

### Note
- For a later task, if wanted: after Exit show the ended state on the Focus screen itself, or close it as the second Exit does. No reason to hold anything.

### Not checked
Focus taken over by another device and a change of account during Focus (read in the code only: both close the screen); npm test (no app file changed; builder only); hosted; a real phone, Android, Safari, Firefox, the real server.

## TASK-135 round 2, and f76735f as the second release (TASK-120 + 127 + 128 + 133 + 135) - APPROVED (2026-12-28, head f76735f, base 631be24, live next e83c715)

**No must-fix. M1, S1 and S2 of round 1 are closed, and f76735f can take the place of 7559387 as the second release.**
Gate: `approved`, held for the owner (accounting). Nothing was merged or deployed; no app code was changed by this review.
The condition "hosted run green" is met: run 52335824744, second attempt, 16 of 16 on this commit. The first attempt had one blocking red (N3).
**S1 to S3 are words and records only.** They are to be done before the owner reads the pages and need no new app review.

### Should fix
- **S1. The three owner pages do not describe one release.** Page 120 says "candidate on `task-128-overtaken-start`", page 133 says it "goes live after" the storage release, page 135 names its own branch. For this role they must say: one release, all five tasks, from this branch, after the privacy release. The review record of 7559387 (20a79f7) is not on this branch either; bring it along.
- **S2. The way back is right, but the page leaves out one thing.** If the PC checked in while a Stop or "Take over" waited, the phone takes no new presses in the way-back build until another device starts something new or this version is back. Nothing is lost and the time is right. Say it on page 135 and in the way-back steps of page 120.
- **S3. Page 135 should name what is still open for "Take over"** (N1), because it says that this kind of hang is cured. For a check-in it is; not when the PC did something else in that moment.

### Notes: older faults, the same in live, each for its own task
- **N1. "Take over" while the news of a Stop, a switch or a quick save of the PC is still being read locks the phone** (`timer-source-changed`). 6 of 6 cases here; the Stop and switch cases are the same on live and 7559387. "Check now" and a reload do not free it, "Keep server version" is not offered, new presses are refused with a message. A new session on the PC frees it. No time already logged is lost or wrong. It can be done together with TASK-140.
- **N2. Stop while the news of a switch on the PC is still being read stops the new task and logs it under the old name.** PC work 0-31, PC two from 31, Stop on the phone at 45: 31-45 is logged as "PC work". The same on live and 7559387; there the phone hangs as well, here it does not. The minutes are right, the name is not.
- **N3. The red of the first hosted attempt is a flaky test, not this change:** focus-my-day-controls "real Tab presses with smooth scrolling", 13 px instead of 1. The same number came once in 15 runs on f6333bd, and in 0 of 15 here. No focus or layout code changed.

### Answers
1. **M1, S1, S2 closed.** Stop and "Take over" with a check-in: slow line, dropped line, silent line, reload, with old entries: no hang. Switch, Away, break, Focus and quick save are not kept; Reset frees with "Keep server version" (read in the builder's cases, which ran green in the hosted run; not repeated by me). The first line of My Day says "waiting for your choice". Page 135 says what happens to the PC's session.
2. **Cases A, A+, B, same waits and same number of tries: 0 hangs in 34** (A 12, A+ 12, B 6, dead line 4). Live had 3, 6, 6 and 0. In A+ the running session on the phone was logged in 6 of 6 (12-72), the finished one in 6 of 6 (12-20). None was put aside.
3. **The `stands` rule holds: 33 forced cases,** each with nothing, a running session, or a finished session behind the Stop at 10. The PC stopped, switched, reset, stopped and began the same or another task, logged and went on, went Away, took a break, began Focus, checked in, checked in and stopped; and twice a third device took over.
   No minute was logged twice and no worked minute vanished without being logged by another device or offered. When the server refuses the Stop, the phone already shows the PC's session, or nothing running, before the decision.
   One thing stays as in TASK-128: if the PC stopped at 15, a session begun here at 12 is shown as running until the decision. Then it ends and 15-60 is offered.
4. **A phone that hangs is freed:** live, privacy, 7559387 and the way-back build, each with Stop and "Take over", and with nothing, a Start, or a Start and a Stop pressed after it: 24 of 24. Times right, nothing twice. Only 7559387 and the way-back build accepted those later presses, and only after a Stop (4 cases): that session was logged right. In the other 12 cases with a later press the old build had refused it with a message, so there was nothing to keep.
5. **As a release over e83c715:**
   - It contains 7559387 exactly, the approved TASK-128 round 3 (the app files are the same as 6b629aa) and f6333bd. Rules, Functions and the known-failures list are unchanged.
   - **The way back stays way-back-task-128 (08abd2d); no build of its own is needed.** 9 of 9 there and forward again, and 9 of 9 through live: kept Stop, with a session after it, with and without a check-in, offline, and "Take over". One more there and forward again without deciding there. For the hang there see S2.
   - "Take over" offline and then a check-in of the PC: the take over does not count, on live, here and in the way-back build alike. The list to review says "Take over ... kept as unconfirmed; another device was tracking PC work". There is no message of its own.
   - Token, both pins (worked out again), count 965 (listed) and `www/` are right.
   - The offline, sharing-off and planning releases are built on 7559387. Each needs a merge of this one, with its own token, pins, counts and hosted run, before it can follow. Their way-back builds must be looked at again then.

**Two tabs, check-in in one and Stop in the other, online:** not worse than live. Hangs: live 4 of 8, 7559387 3 of 8, here 4 of 8, only up to 40 ms apart. A Start accepted afterwards and put aside without an offer happens in live too (2 cases; here 1, 7559387 1). The sample shows no difference, but is too small to exclude a small one.

### Tests
`npm test` in full on f76735f: 117 commands, 3,279 tests, 3,278 passed, 1 skipped, 0 failed. An earlier run had two failures, both from my own doing: a fault I had planted in the same folder (runtime mirror), and a speed limit on the loaded PC (life-ledger feed, 2,052 ms). Both passed alone and in the clean run.
Lint 0 errors, 210 warnings. Planted faults: 3 of 3 noticed (the rule for Stop, for "Take over", `stands`).

### Not verified
A real phone, the Android app, other browsers, real accounts, SMOKETEST.md by hand. The PC's Focus taken over here while it changes was not forced. The merged later releases do not exist yet.

Evidence: D:/ChronaSenseQualificationEvidence/20261228-task135-r2-review/ (logs, harness; builds/ has the comparison of the builds).

## Release "everything after the time release" and its way back · 2026-12-28 · independent review of the combination (Claude, not the builder)

**Verdict: the app in `release-integrated-rest` ca5a3e09ccc48d499001c5aedea9ded5bae5047c: APPROVED. The app in `way-back-integrated-rest` a179a23f28b20c1f7fb1db025ebce915c5486b82: APPROVED.** No must-fix in the app. Gate: `approved`, held for the owner (time and privacy).
Conditions:
1. The hosted runs 52373292675 and 52373389895 end green. When this was written only wider shard 2/4 was still running in each; all other jobs were green.
2. The last push has only the changes under "For the last push": tests, texts, the count. No app file, the same pins. I look at that push again, and its two heads need their own green hosted runs. The owner gets those heads, not these.
Record only: this entry is not to be merged into the heads. Nothing merged or deployed, no app code changed. Evidence: D:/ChronaSenseQualificationEvidence/20261228-integrated-release-review/.

### 1. Merges
- All parents are contained. Every merge of index.html that brought app changes, done again with the tokens made equal: 4 of 4 without a conflict and equal to the commit. The other app files came from git's own merge. Resolved by hand were only records, ci.yml, package.json, one list of old tokens, and the tokens in index.html.
- No test file of a parent is missing in `npm test`. The list of known failures was not extended. www/ equals the root, 125 files each.
- Pins built again, all equal to ci.yml: release 48951495 / 7d9a493d, way back 8ead36df / 3d822032, off switch only 74ab9b7f / 68b24cad, rules 14031b8f.
- Lists: 3,201 = 2,211 + 965 + 25 and 3,111 = 2,121 + 965 + 25. Both tokens are first used in the merges that made them.

### 2. Where the parts meet
Real files, sw.js, rules and emulator; all from the stored copy without internet, with and without old entries waiting:
- a task moved three times, the deadline, a weekly text, sharing OFF, Stop and Start; closed, opened again, still all there. Online: the partner's copy of the day gone after 0.2 to 0.6 s, plan and deadline right, both sessions once with their times, no error.
- TASK-139 with the tall offline notice: about 60 Tab stops, 390 and 1280 px wide, nothing covered.
- A weekly text saved offline is sent by itself only if the app stays open. Closed before that, it waits for the next save. This is how it was built; see S1.

### 3. Time and sharing
- Cases A, A+ and B, both heads: 20 of 20, nothing stuck, lost, put aside or logged twice.
- sharing-off-reconnect and integrated-release 13 of 13; partner-sharing-text:772 5 of 5.

### 4. Going back
- In a throwaway clone from f76735f4: release, way back, forward, back, forward, and the off switch reverted first and then the way back: each exactly the named tree. With the off switch not reverted git stops, conflict in ci.yml only.
- A plain revert to f76735f4 is not safe: with OFF the day is sent again, and the stored copy stays. Seen here.
- integrated-way-back 2 of 2.

### 5. The open reds
- "pending-span break-end": the builder is right. Forced here on ca5a3e09 and on live, both accounts, slow and cut line, app first and press first: one write, Writing 0-10, Break 10-15, timer on from 15. The person loses nothing. In this release the button goes and the notice says that the break has ended; live goes on showing "End break".
- The builder's test change is as strict as before. The same race is in seven more places, see T2.
- accounting-extension-mv3:249 (both accounts), full-storage-history:107, overtaken-second-half:86 (both), my-day-timeline:336, full-storage-screens:139: 3 of 3 each, alone. They were red from load.
- offline-opening :20, :65, :174: 12 of 12 on ca5a3e09, 9 of 9 on 80434079, alone. ":65" expects that a file without a version was fetched again during a download that is cut; on a slow PC it may not have been.

### 6. An old module in a new page
It can happen. 19 files are loaded without a version. In the first 10 minutes after a visit the first opening of a new release takes them from the browser's own copy. If the app stays open for a few seconds the next opening is right; closed earlier, it can last up to 10 minutes. Nothing in the app checks this. **In this release it does no harm:** all 19 are the same in live, f76735f4, this release and the way back. None of them saves logged time.

### 7. Household with the Meal Prep emulators
21 of 21, 120 s per case, on ca5a3e09.

### For the last push
Tests:
- T1. The builder's change as it is.
- T2. The same change as for "O1 heartbeat readback" in accounting-staged-effects lines 120, 173, 295, 378, 469, 485 and accounting-start-stamp line 167. With a pause before the reload 20 of 20 red, with the change 20 of 20 green.
- T3. MANDATORY_COUNT 967 in both; lists 3,203 and 3,113.

Texts (should-fix):
- S1. Owner page, limits: a weekly text saved without internet stays on that device if the app is closed before it is online; save it once more when online.
- S2. Owner page, limits: "Timer was running" can still appear after an early Stop; then press "No, it was accidental". The Stop counts, although the app says "Timer resumed".
- S3. DECISIONS: point 6 above, and that a later release that changes one of the 19 files must give it a version.
- S4. DECISIONS: the fault under S2, for a later task. The question comes 0.6 s after loading, also when Stop was pressed before. Offline "Yes, I closed it" then does nothing and the question stays. f76735f4 does the same. 8 of 8 tries saved the session once with the right time.

Otherwise the owner page is true, plain and complete, and its steps work as written.

### Not checked
The end of the two hosted runs; accounting-release-artifacts:192 with a forced pause (needs an Android build); the full suites here (hosted only); a real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and its rules, GitHub Pages.

### Recheck of the last push · 2026-12-28 (Claude, not the builder)
**`release-integrated-rest` 55006e1b5921ef1f0bd6f4c1f9ba995fd28dbd10: APPROVED. `way-back-integrated-rest` dd9da0ef3c25f4dbe4bd83fef49e717dcd809eab: APPROVED.** No must-fix, no should-fix. Gate: `approved`, held for the owner.
Condition, per head: its own hosted run ends green on exactly this commit. Neither had started when this was written. These two heads replace ca5a3e09 and a179a23f, whose app files they have unchanged. Of the old runs the one of the way back (52373389895) is green; the one of the release (52373292675) was still running, no job red.

1. **Only tests, records, texts and the count.** No app file, www/, token, script, rule or known-failures entry changed. Pins built again from both commits: the same as before and as in ci.yml.
2. **My list is done.** T1; T2 in all seven places; T3: 967 in both, lists 3,203 and 3,113. S1 to S4 say it rightly and plainly, the late question is TASK-143. No assertion was lost, nothing is retried or skipped.
3. **Beyond my list: the time of a press taken in the page, 1 s instead of 2 s. Stricter, and it holds.**
   - `pressTime` counts only a real key or click and fails when none arrives.
   - Without a fault the saved times differ by 1 to 4 ms: 11 of 11 cases of the three specs, with the PC under load.
   - With a deliberate fault (Stop saved 1.5 s late) all three specs go red. The old integrated-release spec stays green with it. One minute late: red as well.
   - Not seen by it: a press that waits because the page is busy. The app takes its time in the same moment. No test here was made for that.
4. **Going back:** from f76735f4 with the new heads: release, way back, forward, back, forward, and the off switch reverted first and then the way back: each exactly the named tree. The switch not reverted: conflict in ci.yml only.

Not run again: the builder's 54 changed cases (forced here before with the same change, 20 of 20), npm test, the full suites. Evidence: D:/ChronaSenseQualificationEvidence/20261228-integrated-release-review/last-push/.
