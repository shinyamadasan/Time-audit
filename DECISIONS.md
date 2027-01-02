# DECISIONS.md — ChronaSense Architectural Decisions

Non-obvious choices baked into the code. Read before refactoring.

**This is the canonical decision log.** Numbered entries are architecture/code rationale. The
`D-0NN` entries at the end were migrated here from `docs/DECISIONS.md` in Phase 11.7 (the two
files had drifted into a parallel decision record); their original `D-0NN` ids are retained as
aliases. Record new decisions here — `docs/DECISIONS.md` is now a pointer stub, kept only because
some `tools/*.ps1` automation still reads that path.

---

## 1. Single-file SPA — no build step

**Decision:** The entire app lives in `index.html` (+ extracted `.js` siblings). No bundler, no npm build, no compilation.

**Why:** The app is deployed as a static GitHub Pages site and loaded directly into a Capacitor Android WebView. Both targets need exactly one file to serve. A build step would require configuring output paths, asset hashing, and a CI pipeline — all complexity that buys nothing for a solo-maintained app.

**What NOT to do:** Do not add a bundler (Webpack, Vite, Rollup) unless you also set up deployment to handle hashed filenames. The current `sync.bat` simply copies `index.html` and `*.js` into `www/` — that breaks the moment filenames become dynamic.

---

## 2. Classic `<script>` tags, not ES modules

**Decision:** All scripts use classic `<script>` (no `type="module"`). Variables declared at top level with `let` or `var` are global and shared across script tags.

**Why:** ES modules are scoped — a `let` in one `<script type="module">` is invisible to another. Since `focus-mode.js` and `insights.js` read dozens of variables from `index.html`'s main script (timers, settings, entries, etc.), modules would require explicit exports/imports — a large refactor. Classic scripts share a single global lexical environment, so the split into multiple files is purely organizational.

**What NOT to do:** Do not add `type="module"` to any script tag without also converting all cross-file variable access to proper imports/exports. Mixing module and classic scripts silently breaks the global sharing.

---

## 3. `position:fixed` side panels, not CSS Grid

**Decision:** Desktop side panels use `position:fixed; left:0` / `right:0` with `body{padding-left:232px; padding-right:232px}`.

**Why:** CSS Grid (`grid-template-columns: 200px 1fr 200px`) was tried first. The panels rendered below the content instead of beside it — likely because `display:flex!important` on the panels conflicted with the grid item placement. `position:sticky` also failed: it requires the panel's scrollable ancestor to scroll, but the panels are in the outer layout context. `position:fixed` pins to the viewport unconditionally, bypasses all layout context issues, and the body padding reserves the center space.

**What NOT to do:** Do not try to replace `position:fixed` with Grid or Flex layout for panels without testing on the actual device. The failure mode is panels silently collapsing to the bottom of the page.

---

## 4. Two goal systems: `dailyCommitment` vs `settings.deepGoal`

**Decision:** There are two separate "goal" values:
- `settings.deepGoal` — stored in localStorage as **hours per week** (divided by 5 to get daily hours). Persistent across sessions. Used in Reflect/weekly views.
- `dailyCommitment` — a `let` variable, **session-only**, defaults to `0`. Set by the user at the start of each day via the commitment prompt. Used for the day's progress ring.

**Why:** `deepGoal` is a long-term target ("I want to do 20h of deep work per week"). `dailyCommitment` is "today I'm committing to X hours" — it resets because some days you plan 2h, others 6h. Combining them into one field would require storing the commitment date alongside the value and adding migration logic.

**What NOT to do:** Do not replace `dailyCommitment` with a persistent field without adding logic to reset it daily. If persistent, the prior day's commitment silently carries over.

**Note on `deepGoal` units:** `settings.deepGoal` is stored in hours per **week**. The daily value is `deepGoal / 5`. This is non-obvious — always divide by 5 before comparing to daily totals.

---

## 5. `missed` flag — auto-generated placeholder entries

**Decision:** The app creates synthetic `{missed: true}` entries to fill untracked gaps in the timeline. These entries are never logged by the user.

**Why:** The timeline must show continuous time. Gaps appear as "Untracked" blocks so the user can see exactly where time was lost. But the gap entries must be excluded from all analytics, streak calculations, and edit operations — hence the `missed` flag as a universal filter.

**What NOT to do:** Do not include `missed` entries in any calculation of deep hours, block counts, or streaks. Every analytical filter must include `.filter(e => !e.missed)`. Forgetting this inflates totals.

---

## 6. `retro: true` — retroactively added entries vs live-logged

**Decision:** Entries logged via the "Add past block" UI have `retro: true`. Entries logged by the running timer or quick-log have `retro: false`.

**Why:** The distinction matters for streak calculation and coaching. A streak day is only valid if at least some entries were live-logged — a user who retroactively fills in a whole day shouldn't get the same streak credit as one who actually tracked in real time.

**What NOT to do:** Do not remove `retro` or default all entries to `retro: false`. The streak and coach logic depends on it.

---

## 7. `onPlan` defaults differ by entry type

**Decision:**
- Timer-logged entries: `onPlan: true` unconditionally (user explicitly started a timer, so it's planned).
- Quick-log and retro entries: `onPlan: energy !== 'distraction' && energy !== 'waste'` (distraction/waste is never "on plan").

**Why:** When using the timer, the act of starting it implies the block was intentional. Quick-log entries might capture distractions the user is logging after the fact, so the energy level determines the default.

**What NOT to do:** Do not change the timer path to also exclude distraction energy from `onPlan`. Users sometimes run the timer through a distraction period intentionally (e.g., a necessary but low-quality meeting) and it should still count as planned.

---

## 8. `blockIntervalMin` stored explicitly, not calculated

**Decision:** Every entry stores `blockIntervalMin` — the duration in minutes. It is computed at logging time and stored, not re-derived from `ts - tsStart`.

**Why:** `tsStart` is sometimes absent on older entries. The interval is also used for fallback rendering when `tsStart` is missing: `tsS = entry.ts - entry.blockIntervalMin * 60000`. Storing it explicitly means the rendered width is stable even if timestamps are edited.

**What NOT to do:** Do not delete `blockIntervalMin` when editing an entry's timestamps without also recomputing it. The rendering code uses `blockIntervalMin || settings.intervalMin` as a fallback — a stale value causes wrong bar widths.

---

## 9. 5-minute merge threshold in `mergeConsecutiveForDisplay`

**Decision:** Consecutive entries of the same activity/energy are merged into one display block if the gap between them is ≤ 5 minutes (`MAX_GAP_MS = 5 * 60000`).

**Why:** The timer pings every 25–30 minutes by default. Back-to-back blocks of the same activity would show as two bars when they're really one continuous stretch. The 5-minute window absorbs clock drift and brief pause time without merging truly separate sessions.

**What NOT to do:** Do not increase this threshold beyond ~10 minutes. At 30 minutes it would merge separate blocks of the same activity type that happened in different parts of the day.

**Critical:** Merged blocks carry a `_mergedIds` array. The edit dialog (`openEditMergedEntry`) requires this array to apply edits to all constituent entries. Never strip `_mergedIds` from display objects.

---

## 10. 5-minute minimum gap in `computeGaps`

**Decision:** `computeGaps` only shows a gap block if the unlogged span is ≥ 5 minutes (`MIN_GAP_MIN = 5`).

**Why:** Sub-5-minute gaps are noise — clock skew, network lag on sync, or the timer firing 30 seconds late. Showing them as "Untracked" would be misleading and visually cluttered.

**What NOT to do:** Do not lower this threshold without testing on a real logging session. At 1 minute, normal timer jitter produces phantom gap blocks.

---

## 11. Gap detection anchored to work-day start, not first entry

**Decision:** `computeGaps` uses `getWorkDayStartTs()` as the anchor, not the timestamp of the first entry.

**Why:** If anchored to the first entry, the timeline would never show a gap at the start of the day — even if the user started logging 3 hours after work began. Anchoring to the configured work-day start makes the "untracked from 9am" gap visible.

**What NOT to do:** Do not change the anchor to "first entry start time." This silently hides morning untracked time, which is one of the most common patterns the app is designed to surface.

---

## 12. `viewingDateKey = null` means today

**Decision:** `viewingDateKey` is `null` when viewing the current day, and a `"YYYY-MM-DD"` string when browsing a past day.

**Why:** Using `null` for "now" means no date string needs to be kept in sync as midnight rolls over. Any code path that needs today's key calls `getDateInTZ(Date.now(), tz)` fresh. If the user is on the app at 11:59pm and midnight passes, the next render automatically gets tomorrow's date because `null` resolves dynamically.

**What NOT to do:** Do not cache today's date string in `viewingDateKey`. The dynamic resolution via `null` is the entire point.

---

## 13. `__FORCE__` sentinel in `_todayRenderKey`

**Decision:** `_todayRenderKey` caches the render key to skip unnecessary re-renders. `setViewDate()` sets it to the string `'__FORCE__'` to force a re-render on the next call, even if the day's entries are empty (which would otherwise produce the same render key as the previous empty state).

**Why:** Past days with no entries would never re-render after navigation because empty arrays hash to the same key. The sentinel bypasses the cache exactly once, then the next render replaces it with the real key.

**What NOT to do:** Do not change `'__FORCE__'` to `null` or `''` — both of those are valid cached states (null = uninitialized, '' = empty string key). The sentinel must be a value that can never appear as a real render key.

---

## 14. `settings.deepGoal` divided by 5 for daily target

**Decision:** The weekly deep-work goal is stored as `settings.deepGoal` (hours/week). The daily equivalent is always `deepGoal / 5`.

**Why:** Users think in weekly terms ("I want to do 20 hours of deep work this week") but the daily view shows daily progress. Storing weekly avoids needing a separate "days per week" setting.

**What NOT to do:** Do not treat `settings.deepGoal` as a daily hours value. All rendering code must divide by 5. Search for `deepGoal` and verify the `/ 5` before adding any new display that references the goal.

---

## 15. Streak and heatmap in side panels, not the Reflect tab

**Decision:** On desktop, the streak calendar and focus heatmap render in `#left-panel` and `#side-panel` respectively. On mobile, they render inline in the Reflect tab.

**Why:** The Reflect tab felt data-heavy when it included both summary charts and the detailed streak/heatmap visualizations. On desktop the side panels are always visible, so moving the at-a-glance visualizations there reduces tab-switching friction.

**What NOT to do:** Do not remove the inline Reflect tab rendering for mobile — the side panels are hidden on mobile (`display:none` by default, only shown via the `@media(min-width:1100px)` rule).

---

## 16. Timer state stored in `localStorage` for cross-reload persistence

**Decision:** Timer state (`blockStartTime`, `taskStartTime`, active task, etc.) is written to `localStorage` and restored on page load.

**Why:** Mobile browsers aggressively background-kill tabs. Without persistence, a phone lock during a timer session would lose the active block. The restore logic on page load reconstructs the timer state and resumes the heartbeat.

**What NOT to do:** Do not add `sessionStorage` as a fallback — it doesn't survive tab kills on mobile. Do not remove the `ta3-heartbeat-ts` cleanup on clean exit; a stale heartbeat key causes the next load to think a crash occurred and triggers a recovery prompt incorrectly.

---

## 18. `www/` is auto-generated — do not edit directly

**Decision:** The `www/` folder is a build artifact copied from the project root by `sync.bat` (Windows) or `sync.sh` (Linux/Mac). It exists solely for Capacitor's Android build and mirrors the root files exactly.

**Why:** Capacitor requires a `webDir` folder (`www/`) as the source for the Android WebView. Rather than maintaining two copies, `sync.bat`/`sync.sh` copies root → `www/` before each Android build. All editing happens at the root.

**What NOT to do:** Do not edit files inside `www/` directly — they will be overwritten on the next sync. Do not commit `www/` changes manually; always run `sync.sh` (or `sync.bat` on Windows) to regenerate it, then commit the result.

---

## 17. `timerOwnerDeviceId` guard in `doPing()`

**Decision:** Each device generates a random `deviceId` stored in `localStorage`. The running timer also stores `timerOwnerDeviceId` — the device that started it. `doPing()` checks `timerOwnerDeviceId === deviceId` before logging a ping.

**Why:** ChronaSense has a shared-room Firebase feature where multiple devices see the same data. Without the guard, all connected devices would each log a ping on the same interval, inflating the entry count by N× the number of connected devices.

**What NOT to do:** Do not remove this guard even if you think only one device will be used. It also protects against re-opened tabs in the same browser logging double entries.

---

## 18. `www/` is auto-generated — do not edit directly

**Decision:** The `www/` folder is a build artifact copied from the project root by `sync.bat` (Windows) or `sync.sh` (Linux/Mac). It exists solely for Capacitor's Android build and mirrors the root files exactly.

**Why:** Capacitor requires a `webDir` folder (`www/`) as the source for the Android WebView. Rather than maintaining two copies, `sync.bat`/`sync.sh` copies root → `www/` before each Android build. All editing happens at the root.

---

## 19. `tools/Dispatch-Commands.ps1` / `tools/Run-Codex-Build.ps1` fixed to match the Meal Prep app's D-051 (ported, not independently discovered)

**Decision:** Two automation bugs, found and fixed in the sibling Meal Prep app first, ported here directly: (1) `Run-Codex-Build.ps1` now refuses to auto-chain a build into review unless it actually touched `CHANGELOG.md` or `TEST_REPORT.md` — a rework retry that only flips a status field, changing nothing else, is now caught as a "no-op" before it ever reaches review. (2) `Dispatch-Commands.ps1`'s `Invoke-Autopilot` classification was factored into a shared `Resolve-ReviewOutcome` function, gaining a case for a crashed review engine (mirrors `status: review` onto `main` with no strike cap — transient infra flakiness, not a task defect) and a case for the new "build NO-OP" signal (bounded `strike N/3`, same idiom REWORK already uses). A third bug was caught while consolidating: the old inline classifier matched the bare word "APPROVED" against a red-zone "APPROVED but HELD" message and would have marked that task `done` on `main` even though it was never merged — now checked and excluded first. `Invoke-Autopilot` also gained a pending-review-resume step so a plain `/go` (not just an explicit `/review`) resumes a task stuck at `status: review`.

**Why:** This project and the Meal Prep app share the exact same `tools/Dispatch-Commands.ps1` / `tools/Run-Codex-Build.ps1` template (confirmed byte-for-byte identical before this change) — a bug found in one is latent in the other, whether or not it has actually fired here yet. Since the developer runs both projects the same way and wants their AI Dev OS setups kept in parity, porting the fix immediately (rather than waiting for this project to independently hit the same incident) closes the gap before it causes a real stuck task here.

**What NOT to do:** Do not assume this port is fully verified the same way a live incident would be — it's confirmed via parse-checks and an isolated fixture harness against this repo's own copy of the code (9/9 assertions pass), not a real crashed `claude -p`/`codex exec` run. Held at `status: approved` (not auto-merged) for the same reason the Meal Prep app holds this class of change — it touches the AI Dev OS itself.

---

## 20. Digest length capped at ~4000 chars; stale automation.lock wait cut from 2 hours to 45 minutes with a visible notice

**Decision:** Two fixes to the same class of problem (an automation failure that was silent until a human happened to notice). (1) `Generate-Digest.ps1` now builds the Telegram digest incrementally and stops adding proposal items once the message would approach Telegram's 4096-character hard limit, appending a "+N more waiting, see planning/PROPOSALS.md" note instead of letting the raw message grow unbounded. (2) `Dispatch-Commands.ps1`'s `automation.lock` staleness check now verifies whether the lock's recorded PID is actually still running (a crashed process clears the lock immediately, no waiting), and for a PID that's genuinely still alive, the wait before treating it as stuck was cut from 2 hours to 45 minutes — with a Telegram notice sent through the existing reply relay the moment a stale lock is cleared, instead of clearing silently.

**Why:** Both bugs were found live in the same session, back to back. A 12-proposal digest hit ~5000 characters and Telegram rejected the send outright — the human got nothing that morning, not even a partial digest, and had no way to know delivery had failed at all. Separately, a genuinely hung process (confirmed by hand: 0% CPU, no log output since before the run even started, no working child process) held `automation.lock` for 48+ minutes with two `/merge` commands queued uselessly behind it, and the only way anyone found out was a human happening to open Task Manager. Two hours was never a considered number — it was inherited from "this repo's Task Scheduler execution-time limit," a completely different constraint from "how long could a legitimate run plausibly take," which this codebase's own numbers already answer: 20 minutes (`Run-Codex-Build.ps1`'s build cap) plus 10 minutes (`Run-Merge.ps1`'s npm-test cap), with room to spare at 45.

**What NOT to do:** Do not have the stale-lock check also kill the lingering process automatically. Clearing a lock file is reversible and low-stakes; killing a process based on a time heuristic alone is not, and this project already has a deliberate, human-triggered way to do that (`/stop`) rather than needing an unattended one. Do not truncate the digest by cutting the final joined string at a character count — build it up incrementally and stop at an item boundary instead, or a truncation can land mid-Markdown-entity and turn one delivery failure into a different one ("can't parse entities").

---

## 21. Cross-Domain Intelligence (Phase 8) is a pure rule-based engine that CONSUMES the Character Sheet + analyzer — it is not a new analyzer, not a truth store, and not an LLM

**Decision:** `cross-domain-intelligence-model.js` answers "what deserves attention next / what is the highest-leverage next action" with a deterministic, rule-based `buildCrossDomainIntelligence({ characterSheet, ledgerEvents, learningPlans, capabilityProfile })`. It keeps four layers separate — FACT → SIGNAL → CANDIDATE → RECOMMENDATION — and produces at most one `recommendedAction` plus up to two `alternatives`, or abstains (`recommendedAction: null`). It calls `analyzeCapabilityCareer()` with the Character Sheet's own `generatedAt` + the same `ledgerEvents`, and reuses the Character Sheet's `learning.activePlan.nextStep` verbatim. It never calls `Date.now()` (only the injected Character Sheet clock), never mutates an input, and is order-independent. There is no LLM call anywhere in the path.

**Why:** Phase 8's value is *auditable, offline-capable, stable* attention triage. An LLM router would introduce silent failure modes that are hard to debug (global CLAUDE.md §5). A second career analyzer would drift from the first. Recomputing factual metrics would let the "Next" view contradict the Character Sheet. Consuming the two established derivations makes parity a property of construction: the recommended step *is* the sheet's next step; the stalls *are* the analyzer's stalls; the driving stall behind a capability action *is* the one `chooseNextAction()` acted on (re-derived with the identical priority order + id tie-break). Determinism (same facts, any array order → identical output) is what makes the engine testable at all — so every list that comes from a possibly-unordered source (`analysis.stalls`, `profile.skills`) is sorted by stable id before use, and ranking ends in a `candidateId` tie-break. Ranking is four discrete tiers, not a score: (1) resolve a stall with a concrete target-linked project, (2) advance target-aligned committed work, (3) resolve a bare stall, (4) advance the plan.

**What NOT to do:** Do not add an LLM to pick or phrase the recommendation in V1 (AI interpretation is a later layer). Do not let the engine write capability evidence, complete a plan step, start a focus session, or change a career target — the only UI control is a plain `showView()` navigation. Do not turn absence of data into a signal: Workout / Meal / free-form activity are `not evaluated` (their sources are not live), never inactive / healthy / unhealthy / behind, and an old imported workout never becomes "you haven't worked out". Do not infer a goal from events — a workout does not mean fitness is a priority, a focus session does not mean "work more". Do not fabricate a task to fill the UI: when a stall exists but no concrete action does (e.g. a shipping stall with no explicit project), surface the stall as an attention SIGNAL and let the engine abstain or recommend the learning step instead. Do not claim a learning plan is "aligned" to a career target without the explicit id chain (plan step → Ledger event → capability evidence → target skill → target) — no keyword matching. Do not use fake confidence percentages — only HIGH / MEDIUM / LOW / INSUFFICIENT with documented meaning.

**Post-review honesty tightening (2026-09-02):** Two failure modes were closed. (1) The Character Sheet's active-plan pick can fall back to "most recently updated" — a heuristic a metadata-only `updatedAt` edit can flip. A plan that is neither target-aligned nor **actively tracked** (≥ 1 current-truth `plan_step_completed` maps to it) is therefore NOT a candidate at all: the `learning-plan-incomplete` attention signal still states the plan, progress and next step, but the engine abstains rather than escalating the guess into "Recommended next: Complete Step X". Do not resurrect a bare LOW learning candidate. (2) A plan→target capability link only counts as **current** alignment (HIGH / tier 2) when a linking evidence record is within `CAPABILITY_CAREER_ANALYTICS_RULES.recentDays` of `generatedAt` — the same window `analytics.recentEvidence()` uses. An old historical link falls through to non-aligned logic (MEDIUM when the plan is actively tracked). Do not introduce a separate recency constant; import the analyzer's.

---

## 22. The Character Sheet's learning section now exposes stable ids (additive) so Phase 8 can reuse its picks instead of re-deriving them

**Decision:** `life-character-sheet-model.js` `buildLearning()` now also returns `activePlan.id`, `activePlan.nextStep.{stepId, lessonId, phaseId}`, and `latestCompletedStep.planId`. These are additive — no existing field changed, no existing test touched a whole-object shape.

**Why:** Phase 8 needs the active plan / next step *that the Character Sheet already selected* (via the private `pickActivePlan()` + `findNextLearningPlanStep()`), both to build stable candidate provenance (`learning-plan-step::<planId>::<stepId>` — never derived from mutable display text) and to guarantee "learning parity" (Phase 8 must not run its own plan traversal). Exposing the ids the sheet already computed is a smaller, safer surface change than exporting internal helpers or duplicating the selection logic, and an id is itself a fact — squarely within the Character Sheet's "facts only" mandate.

**What NOT to do:** Do not let Phase 8 (or anything downstream) re-implement "which plan is active" or "what is the next step" — always read `characterSheet.learning.activePlan`. Do not add interpretation, scores, or recommendations to the Character Sheet model to serve Phase 8 — the boundary is: Character Sheet states facts, Cross-Domain Intelligence interprets them.

---

# Migrated from docs/DECISIONS.md (Phase 11.7)

These three entries were the only substantive content in the parallel `docs/DECISIONS.md` record
(its `D-001` was never filled in — see entry 1 above for the real "no framework, no build step"
decision). They are reproduced verbatim here; original `D-0NN` ids kept as aliases.

## 23. (alias D-002) — Per-task scope note: soft-gate builds that touch files their own task never declared (ported from Meal Prep)

**Context:** Prompted by comparing the shared AI Dev OS template against
`github.com/cathrynlavery/codex-build`, a similar Claude-orchestrates/Codex-builds skill, at the
user's request. `Run-Codex-Build.ps1` already has `$deniedPatterns`, a repo-wide deny-list that
blocks Codex/Claude from ever touching `tools/`, `docs/`, `CLAUDE.md`, and the rest of the OS
surface, regardless of which task is running. `codex-build` does something narrower and
complementary: `check_scope.py` mechanically fails a run if a task touches a file outside an
allowlist declared for THAT specific task. This app had no equivalent — a task declaring
`files: app.js` that also edited `style.css` would pass the deny-list untouched (CSS is legitimate
app-code surface), with nothing prompting the reviewer to notice the extra file was never
requested.

**Decision:** Added `Get-TaskBlockText`/`Get-TaskDeclaredFiles` to `Run-Codex-Build.ps1`, parsing a
task's `files:` field into a flat path list, stripping `(new)` annotations. After the existing
deny-list guard passes, the script computes the union of declared files across every tracked task
in the invocation and flags any changed file that's neither declared nor a standard evidence file
(`CHANGELOG.md`/`TEST_REPORT.md`/`TASKS.md`). Deliberately a **soft gate**: a mismatch never blocks
the build or marks anything blocked — it only writes a note to a new gitignored
`.scope-note.txt`, prefixed with the covered task ID(s), when the tracked set reaches
`status: review`. `Run-Claude-Review.ps1` reads that file, uses it only if the task currently under
review is one of the named IDs (always deleting it after reading either way, so a stale note from
an unrelated run can never attach to the wrong task), and folds it into the Claude reviewer's
prompt as an explicit item: state in `REVIEW.md` whether the extra file is a legitimate dependency
or unrequested scope creep. This is a direct port of the Meal Prep app's TASK-034/D-053 — both
apps share the identical template file, confirmed via direct diff before porting (only two
comment-line differences, no logic differences).

**Why:** The soft-gate choice was explicit and deliberate, not a compromise — when asked, the user
specifically flagged that a hard-block version of `codex-build`'s allowlist enforcer would
"occasionally block a legitimate small necessary touch outside the declared scope... and trade
silent scope creep for false-positive blocks that need you to intervene." That's the same class of
problem this app's own TASK-001 already fixed elsewhere on this codebase (a no-op rework retry and
a crashed review both existed because automation was *silently* wrong, not because it was too
permissive) — recreating that shape as a rigid hard gate here, on a purely heuristic signal, would
have been a step backward dressed as a safety improvement.

**Trade-off:** Purely heuristic — a task with an out-of-date or incompletely-declared `files:`
field will generate false-positive notes the reviewer has to dismiss, and a task with no `files:`
field at all skips the check entirely rather than defaulting to "flag everything." The
Codex-as-reviewer fallback path does not receive this signal — only the Claude reviewer's inline
prompt was wired up, consistent with that path's existing degraded-capability status (no Guardian
Gauntlet either). Verified via a fixture harness re-run against this app's own copy of the ported
functions (8/8 assertions pass) plus a direct diff confirming the note round-trip logic is
character-for-character identical to Meal Prep's already-tested version; no live end-to-end run in
either app, disclosed as unverified-live in `TEST_REPORT.md` rather than claimed. Same
same-session build+review caveat as TASK-001/TASK-002: held at `approved`, not auto-merged, for a
human `/merge`.

**Supersedes:** nothing directly; extends the existing deny-list scope guard with a narrower,
task-specific, advisory-only companion check.

## 24. (alias D-003) — Capability/Career evidence is explicit interpretation, not Life Ledger history

**Context:** Capability/Career V1 needs to answer career questions such as what skills are developing,
what proof exists, and what should happen next. The existing Life Ledger contract already owns durable
facts and event identity, and it must not become a generic profile database.

**Decision:** Capability/Career data lives in a separate local-only repository at
`ta3-capability-career-v1`. It stores skills, knowledge areas, tools, career targets, projects,
portfolio artifacts, and evidence mappings. Evidence mappings can reference a Life Ledger `eventId`
and logical key, but they never copy the event into a pseudo-event, mutate the source event, infer
meaning from the event title, or write Career metadata back to Life Ledger.

**Why:** The product needs both factual history and user-owned interpretation. Keeping them separate
preserves Life Ledger's "this happened" semantics while letting Capability/Career say "this fact
demonstrates this capability in this dimension."

**Trade-off:** V1 relies on explicit user selection and can feel less automatic than keyword tagging.
That is intentional: conservative empty/insufficient states are better than fabricated career
intelligence.

## 25. (alias D-004) — Career intelligence V1 uses deterministic rules and visible dimensions

**Context:** Momentum, stalls, and next action recommendations can easily look more precise than they
are. The feature must distinguish learning from practice, execution, shipping, and portfolio proof.

**Decision:** `capability-career-analytics.js` centralizes thresholds and returns explainable,
deterministic classifications: momentum (`no-evidence`, `active`, `growing`, `stale`), neutral stall
signals, dimension counts, and one primary next action. Business logic takes an injected `now` for
tests and does not call an LLM.

**Why:** Deterministic rules are inspectable, testable, and safer for local private career context.
Separate dimensions prevent a pile of learning notes from masquerading as execution or portfolio
readiness.

**Trade-off:** Recommendations are useful but deliberately conservative. When context is thin, the
system recommends setup/evidence capture instead of pretending to know the highest-leverage career
move.

---

## 26. Personal Intelligence exposes exactly ONE primary next action, or an explicit INSUFFICIENT_DATA state

**Decision:** The Phase 12 Personal Intelligence Brief returns exactly one
`nextAction`, OR abstains with `abstained: true` / `nextAction: null` /
`confidence: "insufficient_data"` and a plain `abstentionReason`. Supporting
alternatives are capped at two (`supporting[]`), rendered visually subordinate — a
"then / also" hint, never a second call-to-action. On the Today surface the existing
`renderTodayActionStrip()` mechanical cascade stays the single visible primary
action; the Personal Intelligence teaser only annotates a chosen soft branch ("Why
this? →"), never a second "Next action" title or button. When two candidates are
genuinely indistinguishable and no evidence can justify a winner, prefer abstention
or a low-confidence current-intent fallback over presenting a coin-flip as
confidence. See `docs/PHASE12_PERSONAL_INTELLIGENCE.md` (design; not built).

**Why:** The product's value is cutting through overwhelm. A list of recommendations
is just another dashboard and pushes the prioritisation decision back onto the user.
One action is falsifiable — it was done or it wasn't — which makes the next review
meaningful, and it forces the engine to actually make the precedence call. This
mirrors the shapes already shipped: Cross-Domain Intelligence produces "at most one
`recommendedAction`", Capability/Career returns "one primary next action", and both
abstain rather than invent (`DECISIONS.md` #21).

**What NOT to do:** Do not render two primary recommendations, a ranked backlog, or
"5 insights". Do not let `supporting[]` grow past two or gain its own button. Do not
fill an empty screen with a fabricated action — say what data is missing instead. Do
not add a second "Next" surface on Today that competes with the mechanical strip.

---

## 27. Phase 12 extends Cross-Domain Intelligence as the single recommendation engine; deterministic v1 ships before any LLM; Claude is phrase-only; the feature is read-only advisory

**Decision:** Personal Intelligence v1 extends
`cross-domain-intelligence-model.js`'s `buildCrossDomainIntelligence()` — widening
its inputs (Today's Plan, timer `entries`, `deriveAttentionSignals` output, daily/
weekly reviews, all read from the native `ta3-*` stores) and adding `today-plan-item`
/ `resume-unfinished` candidate sources plus a deterministic constraint classifier.
It is **not** a new engine and there is **no** second ranker. CDI's existing
`FACT → SIGNAL → CANDIDATE → RECOMMENDATION` firewall, its
`HIGH/MEDIUM/LOW/INSUFFICIENT` vocabulary, its coverage-aware "not evaluated"
discipline, its abstention behaviour, and its 59 model tests are preserved as
regression fences — a Phase 12 change that breaks an existing CDI assertion is a
design signal, not a test to update; new tiers/inputs get additive test files.

The deterministic engine is implemented, independently reviewed, and integrated as a
real shipped feature (slices 12.2–12.4) **before** any Claude/LLM layer. The Claude
layer (slice 12.5, its own review and integration) is **phrase-only**: deterministic
code owns candidate generation, ranking, the chosen action, the constraint, all
facts and derived facts, confidence, and abstention; Claude receives the already-
chosen candidate + resolved evidence ids and returns only bounded language
(`whatMatters` / `whyLines` / `constraintSentence`), citing only existing ids, never
authoring a number, an evidence id, a raised confidence, or an alternative candidate,
with a deterministic fallback on any invalid field.

The feature is **read-only advisory**. The only persistent artifact is a disposable
local brief cache (`ta3-personal-intelligence-v1`, never Firebase-synced). There is
no durable user-override state — disagreement is expressed by real behaviour, which
the next build re-reads. Every recommendation and inference is traceable to evidence
ids that resolve at build time; an unresolved id is dropped and confidence
recomputed. See `docs/PHASE12_PERSONAL_INTELLIGENCE.md`.

**Why:** CDI already does exactly this job deterministically and is documented
(#21/#22) as the component to migrate into the intelligence layer once one exists. A
parallel engine would drift from it and create two competing "what next?" answers —
the failure mode the boundary work was done to prevent. Shipping the deterministic
engine on its own review makes "deterministic v1" a real, observed artifact rather
than a way-station, honouring #21 ("AI interpretation is a later layer"). Phrase-only
keeps the LLM out of every path where a silent, hard-to-debug wrong answer could
enter (global `CLAUDE.md` §5) and keeps the Life Ledger contract's ban on
LLM-computed facts/statistics/confidence intact. Read-only advisory keeps the whole
feature reversible and cheap to be wrong.

**What NOT to do:** Do not add a second scoring function or a second
`recommendedAction` producer. Do not let Claude choose among candidates, invent an
action, raise confidence, or author a number or evidence id. Do not bundle the Claude
slice into the deterministic-v1 integration. Do not persist an override key, sync the
brief cache to Firebase, or write back to any store (plan, learning, capability,
ledger, Obsidian). Do not route the intention/behaviour axis through the Life Ledger
— its live store only carries learning-plan events. Do not reuse
`attention-signals.js`'s `distractionSupportMin` (a display floor) as the
sufficiency-to-recommend threshold; Phase 12 owns its own sufficiency rule.

## 28. Phase 6 routines are local intentions with source-owned completion

Use the existing local Learning/Ledger persistence pattern, not auto-log day templates. Stable routine/date identity derives daily instances; manual assertions and Focus linkage remain scheduler-owned. Pin and display one timezone for all scheduler calculations. Times/windows are soft cues until day end, with no overdue rollover. Only exact linked source completions count; ambiguous Workout/Learning matches abstain. Notifications and cross-device/timezone migration are deferred. See [Phase 6 semantics and review limits](docs/DAILY_OPERATING_LOOP_V1.md).

---

## 29. Calendar-Native Plan Identity V1: the calendar date is the identity of a NEW plan; the cutover is explicit, account-owned and one-way

**Decision:** A new plan's identity is `cal1:<YYYY-MM-DD>` (a third store, `calendarPlans`, behind PlanAuthority's
existing target abstraction). Items carry `when` + `whenDayOffset` (0|1) + an item-owned `whenTz`, so an item's
instant is a pure function of the record: never of the account's current timezone, the Personal Day boundary or
"today". A plan spans its own date and the next. Which store is authoritative for a date is decided ONLY by the
account's activation facts (a grow-only set). The earliest `(activatedAtMs, id)` is the canonical provenance
fact, while the minimum valid `activationDate` is the routing boundary; this makes convergence monotonic even
when independent activations were created in different timezones. Legacy data is superseded and never migrated.

Authority hydration is an explicit per-account state machine: `UNKNOWN`, `LEGACY`, or `CALENDAR`. A valid cached
fact proves CALENDAR; otherwise only the room's remote snapshot proves LEGACY or CALENDAR. UNKNOWN is read-only,
including every legacy write path, and detach/account switch clears the proof. The server contract reinforces
this: authority facts are owner-created and immutable, and the legacy `plans`/`operationalPlans` stores reject all
writes once any fact exists. The rules change must be deployed separately; activation copy tells users to update
all devices because an old client will then receive permission errors.

Explicit stale-item recovery uses one source-owned logical id, `ocarry1|<source-day>|<source-item>`, regardless of
destination. Deterministic relocation revisions and the shared comparator select one live destination under
concurrent different-destination moves, independent of arrival order; losing copies remain stored provenance but
are not live. Review uses the plan's frozen home timezone and item-owned instants for its evidence extent, never
the account's current timezone.

**Final activation-safety amendment (2026-09-28; supersedes the preceding recovery projection where content
diverges):** activation-fact sync may act only after a trustworthy remote snapshot, computes the immutable
local-minus-remote id difference, and creates each missing child separately. It never rewrites an existing fact;
same-id/different-content is a surfaced conflict. Firebase validates the exact six-child envelope and every stable
structural/range constraint it can express, while supported-IANA, leap-date, and date-in-zone agreement remain
runtime checks. Concurrent recovery candidates with equivalent content still converge to one deterministic live
destination. Divergent edited content instead derives an explicit, order-independent Recovery conflict: both
task payloads and their user-facing destination/date/time and actor are visible, only one task is live, and the
owner's keep-version choice writes a later relocation revision without deleting losing history or its full
internal relocation provenance. These rules remain local-only in this candidate; release
order is rules, runtime, device updates, then owner activation.

**Why:** the previous phase proved no operational-day ref can represent "Sunday" as its own plan identity while
holding a real Sunday-11:00 timestamp under an 18:00 boundary; labels and streak remapping would have papered over
it. A separate versioned store also keeps an old-model device from mis-reading a next-day item as an earlier one.

**What NOT to do:** do not dual-write a calendar plan into a legacy store; do not let the boundary decide new-plan
identity, "tomorrow" or the streak day; do not infer authority from which store holds data or from load order; do
not clone carryover into the next day's plan (it is a projection over the plan that owns it); do not restamp an
item's `whenTz` unless its own reading changed; do not activate by reading. Do not make activation automatic
without re-baselining the ~130 browser tests that encode the legacy model and deciding what becomes of today's
plan, which lives in a legacy record at that moment. Do not interpret missing local cache as LEGACY; do not let
ordinary reconnect logic re-push preserved legacy records after cutover; do not key recovery identity by the
chosen destination; and do not compute a historical Review window from current account settings.

---

## 30. Configurable Daily View V1: a calendar-day timeline is `selected date 00:00 + Daily View Length`, never content-driven

**Decision:** For a calendar-authoritative date, the Today timeline covers the half-open window
`[selected date 00:00, +N civil hours)` in the selected plan's home zone, N an integer 24–48 (default 36;
anything missing, malformed or out of range reads as 36 — never clamped, never inferred from content).
A positioned planned row (plan item, timed commitment, schedule occurrence) is shown when its own interval
intersects the window; a start-only row is placed by its start. Rows from neighbouring dates keep their
owner's target id and item id, so every action writes the owner's one record, gated by the owner's own
editability (the existing live-today carryover completion is the only path into an ended owner). Only the
plans of D-1, D and D+1 are read, because a calendar plan reaches at most its next date. This retires
Extended My Day's content-driven extension (`extendedMyDayEnd`, "+30 min after the last overnight item")
and, for calendar dates, the separate "Carryover from <day>" section: one deterministic window, one rule.

**Why device-local for the preference:** it changes what is shown, never any record. The only existing
display-only Today preference (`ta3-today-details-open`) is a plain device-local key, while the synced
`settings` object carries behavioural/coaching configuration. So `ta3-daily-view-hours` is device-local,
reversible, and never written to Firebase.

**Scope boundary:** logged evidence entries, gaps and the So Far stats stay calendar-date evidence (Hard
Rules 1–3 untouched). Legacy and Personal Day (operational) views keep their own windows.

**Do not:** copy, mirror or re-date a neighbouring record into the viewed day; let the view date stand in
for an item's owner; or add a second, content-derived extent beside this window.

---

## 31. Brain Dump handled items: archived/delegated are editable and reopenable; promoted is not; a reopen is a new generation

**Decision:** An archived or delegated capture can have its text (and, if delegated, `delegatedTo`)
corrected in place without changing status. It can also be explicitly reopened. Reopen keeps the same id
and Important/Urgent, returns status to `triaged` (or `untriaged` if never classified), and clears
`disposedAt` and `delegatedTo`. `delegatedTo` describes the current disposition, and no second history
store is kept. A promoted capture is neither editable nor reopenable in Brain Dump: its plan item is live,
it is edited through Plan Authority, and the Brain Dump row offers "Open in plan" instead.

**Why a generation counter:** the authority-rank merge ranks archived/delegated (1) above active (0), so a
stale delegated snapshot would otherwise beat a newer reopen and silently re-delegate it. Each reopen bumps
`reopenCount` (absent = 0, so no schema bump). Among records below claim rank, the higher `reopenCount`
wins outright. A claim (2) or a promotion (3) still beats any `reopenCount`, so a reopen can never erase an
authoritative promotion claim. Reopen is an optimistic local write like archive. Pushed against a remote
claim, it loses the merge and converges to the promotion.

**Also:** a foreground promotion treats "already promoted with exactly my intent" as its own success.
Real Firebase raises the listener event before the transaction resolves, so the listener-driven reconciler
routinely finishes a fresh claim first. Suppressing the reconciler instead would leave a timed-out
(`pending`) claim with nobody to finish it. "Exactly my intent" (`samePromotionIntent`) means type,
store, targetId, planItemId, `when` and `durationMinutes` all match. The deterministic planItemId alone is
shared by Do Today and any same-day Schedule. A finalized `promotion` now records `when` and
`durationMinutes` so the comparison still works after finalize.

**Rolling deployment (FIX FIRST):** a client from before reopen existed drops `reopenCount` and ranks
archived/delegated above active, so a stale one would push its old disposition back over a reopen. So a
reopen upgrades that one record to `schemaVersion: 2`. The generation is monotonic: the merge keeps the
higher of the two, and `firebase.rules.json` refuses any write that lowers a capture's `schemaVersion`.
An old client ignores a generation-2 record and cannot write over it. Records that were never reopened
stay generation 1 and fully usable by old clients. There is no bulk migration. **The rules must be
deployed before the client:** an old client cannot even read a generation-2 record, so without the rule
it would overwrite one blindly, including a promoted one.

**Wire contract (FIX FIRST #2):** Firebase RTDB removes every null-valued key, recursively. So a capture
read off the wire lacks every field that was null, and `normalizeCapture` reads an optional nullable field
that is absent exactly as null. Those fields are important, urgent, triagedAt, disposedAt, promotionClaim,
promotion and delegatedTo; inside a claim, when (absent = '') and durationMinutes (absent = null);
reopenCount (absent = 0). Required fields stay required: schemaVersion, id, text, status, createdAt,
updatedAt, updatedBy, a terminal record's disposedAt, a promoted record's promotion, and every
claim/promotion identity field. A missing capture node is absence, never an empty record. Requiring
literal nulls rejected every non-terminal record production ever read back. That, not only the
listener-first race, is what produced "Already being promoted elsewhere", left no plan item, and left the
remote holding a stuck claim.

**Promotion provenance:** a finalized promotion carries `intentRecorded: true` with its when/durationMinutes.
The marker is needed because a pruned `durationMinutes: null` is indistinguishable from "never recorded".
A promotion without the marker (finalized before this existed) has UNKNOWN timing, and it is never provably
equivalent to a new request. The one exception is Do Today, which every shipped path builds untimed.
Unknown is never normalized into "untimed".

**Expired claims (locked product decision):** a claim whose target day has ended, and whose deterministic
plan item provably does not exist, returns the capture to the active list (same id, text and
classification) so the owner decides again. HOW absence is proven is DECISIONS #32 (the promotion fence).
It supersedes the earlier `planWriteStarted` marker, which could leave a crashed new-client claim claimed
forever. `expiredClaim` keeps the attempt (intent, target, claimedAt/By, expiredAt/By) as compact
provenance, and recovery bumps `claimEpoch`.

**Do not:** reopen or unpromote a promoted capture from Brain Dump; let `reopenCount` outvote a claim or a
promotion; edit plan-item text by mutating the capture; ship a client that writes generation 2 before the
monotonic rule is live; treat two promotions as equivalent on planItemId alone; require a literal null
for any field a record can legitimately leave null; test Brain Dump sync against a fake that keeps
null keys; or retarget, archive or delete an expired capture on the owner's behalf.

---

## 32. Brain Dump promotion fence: a Brain Dump plan item exists only while its capture authorizes it (server-enforced)

> **Superseded in representation by #33.** The protocol below (revoke, authoritative read, promoted-or-recovered, never on uncertainty) stands.
> The server rule over `items/$i` (an unaddressable, re-sorted array) and the `{ v: 1, targetId }` origin do not: a fenced item now lives at a
> stable keyed child and carries `{ v: 2, store, targetKey }`.

**Problem:** plan writes are local-first (every store writes localStorage, then syncs, re-pushing on
reconnect), so a device that wrote a promotion's item may push it arbitrarily late. Nothing tied a plan
item to the Brain Dump claim, so a crashed claim on an ended day could neither be safely released nor ever
resolved.

**Decision (architecture fix #5): server-side fence + client queue guard.**
- **Contract (governed, plan-item):** every item a Brain Dump promotion creates (id `bdp1|<captureId>`)
  carries `brainDumpOrigin { v: 1, claimEpoch, type, targetId }`, immutable for the item's life. The capture
  id is the item id. `targetId` is the ORIGINAL destination (the item may later be moved by ordinary Plan
  Authority edits). `when`/`durationMinutes` stay ordinary editable fields. Non-Brain-Dump items are untouched.
- **Server (the correctness authority):** `firebase.rules.json` validates every `items/$i` of
  `calendarPlans`, `operationalPlans` and legacy `plans`. A `bdp1|` item is accepted only if
  `rooms/<room>/brainDump/<captureId>` has the same claimEpoch (absent = 0) AND either an outstanding,
  UNREVOKED claim with the same targetId and type, or `status: promoted` with the same promotion targetId
  and type. The capture record itself is fenced too: claimEpoch never decreases, a revoke is never undone,
  and schemaVersion never drops. RTDB validates every node of a whole-record write, so an item that is no
  longer authorized blocks every later write of that day. That is why the client guard exists, and why
  resolution goes through a revoke first.
- **Resolving an ended claim:** (1) REVOKE it (a remote transaction; from then on the server refuses its
  item, so the destination is frozen); (2) read the destination's AUTHORITATIVE remote record (Plan
  Authority `remoteItemPresence`, never the local cache): present → finalize promoted (which authorizes
  the item again); absent → recover to triage (claimEpoch + 1); unknown → stay revoked and retry on the
  next observation. Never permanent, never on uncertainty.
- **Client queue guard (optimization only):** before pushing, each plan sync bridge withholds and purges
  from its own cache any `bdp1|` item its device's Brain Dump cache PROVES superseded. It never withholds
  on "unknown". The server refuses regardless.
- **Generation:** a newer claimEpoch beats every older-generation record, a "promoted" one included. Under
  the fence an authoritative promotion and a recovery can never coexist (recovery requires a post-revoke
  read showing absence, and nothing can land after the revoke), so an older-generation promoted record can
  only be a stale local finalize whose item never landed.

**Compatibility:** no `bdp1|` plan item exists in production (the only Brain Dump build ever deployed,
7557562 ≡ cf43080, never reached the plan write), and old clients never create one. So the rules can be
deployed before the client without rejecting any existing write. Old clients keep items verbatim through
merges (the same merge code), so a promoted item they re-push stays authorized. A local `bdp1|` item WITHOUT
an origin (only possible from undeployed candidates) is unpushable, and the guard purges it.

**Deployment order (mandatory):** rules first (backward compatible: they constrain only `bdp1|` items and
generation-2 capture fields, neither of which exists before this client), verify live, then this exact
client.

**Do not:** write a Brain Dump plan item without its origin; let any client decide absence from its local
plan cache; release a claim without revoking it first; let the queue guard drop an item on "unknown"; or
broaden plan-store write authority for non-Brain-Dump items.

---

## 33. Location-bound Brain Dump promotion fence: a fenced plan item has ONE physical location and ONE server-addressable key

**Status:** supersedes the *representation* of #32 (the array-indexed server rule). #32's protocol (revoke, authoritative read,
promoted-or-recovered, never on uncertainty) is unchanged and now actually enforceable.

**Problem (strict architecture review of #32):** plan records serialize `items` as an id-sorted array, so Firebase's numeric child
positions move whenever any item is inserted. A rule cannot name "this exact item" there, so the #32 rules allowed authorized-item
replay into another target or store, origin/capture swapping, `bdp1|` -> ordinary-id conversion, origin stripping, revoked-claim
replacement, and parent overwrites. Adding predicates to an unaddressable array could not fix that.

**Decision: a fenced item lives at a stable keyed child OUTSIDE the plan record.**

| store | fenced item path (`rooms/<room>/…`) |
|---|---|
| calendar | `calendarPlanFences/<planId>/bdp1|<captureId>` |
| operational | `operationalPlanFences/<base64url(operationalDayId)>/bdp1|<captureId>` |
| legacy | `planFences/<dateKey>/bdp1|<captureId>` |

- The path IS the authorization identity (store, target, item id). The child holds the whole plan item. There is no duplicate
  `items` entry, no second PlanAuthority store, no global registry: one fenced item has exactly one authoritative remote copy.
- The local app is unchanged: PlanAuthority still sees ONE array per plan. The sync boundary (`plan-fence-sync.js`, the calendar and
  operational bridges, and `storage.js` for the legacy store) splits fenced items out on push (one create-or-merge transaction each)
  and folds them back in on listener/hydrate (`mergeRemoteFenced`, `applyRemoteFencedLegacyItems`).
- `brainDumpOrigin` is `{ v: 2, claimEpoch, type, store, targetKey }`; the capture id is the item id's suffix. A claim and a
  promotion carry `targetKey` (`physicalTargetKey(target.store, target.id)`: the plan's own Firebase child key; for operational the
  base64url the sync bridge already uses). Ordinary fields (title, when, whenDayOffset, duration, done, kind, ...) never decide authorization.

**Invariants (the rules enforce all of these; `firebase-rules-emulator.test.js` proves each on the real emulator, all three stores):**
1. *Location binding.* A fenced item is authorized only at the path its capture's claim/promotion names (`store`, `targetKey`),
   and its stored origin must equal that path. A calendar Monday authorization never authorizes Tuesday, legacy, operational, or another room.
2. *Id <-> capture binding.* The key must match `bdp1|<captureId>` (suffix grammar), the capture must exist with `id == its key`,
   the item body's `id` equals the key, and the claim/promotion `planItemId` equals the key.
3. *Immutable origin.* On update the rules judge the item by its STORED origin and require the new origin to be identical
   (v, claimEpoch, type, store, targetKey). No stripping, rewriting, fenced -> ordinary, or ordinary -> fenced except by a valid CREATE.
4. *Capture state machine* (`brainDump/$captureId`, no `.write` grant on the collection, so no parent overwrite and no capture deletion):
   live claim -> the SAME claim + an immutable `revokedAt`; revoked claim -> promoted (same generation, and the exact destination
   must exist) OR recovered at `claimEpoch + 1` (the exact destination must be ABSENT); a claim can only be removed by those two
   transitions; epoch is an integer that never decreases, is never omitted and moves only through recovery; a promoted capture is terminal.
5. *Generation = (captureId, claimEpoch).* Epoch >= 0 integer, one claim per epoch (replacement denied), recovery is exactly +1, a
   stale generation can never regain authorization (no nonce was needed).
6. *Monotonic tombstone.* `deleted: true` can never be cleared, the child can never be removed, a stale create cannot resurrect it,
   and a tombstone counts as present. The capture stays promoted after its item is deleted.
7. *Revoke freeze.* A revoked claim authorizes no create AND no edit, so the exact-child read that follows a revoke is final.
8. *Exact remote presence.* `fencedPresence()`: present = the child exists and is exactly this generation/store/target/type/id;
   absent = the child does not exist; anything else is `unknown`. Never inferred from an array, never from a local cache.

**Two-connection ordering (preserved as a permanent test):** `brain-dump-fence-sdk.test.js` uses two real Firebase JS SDK 10.12.2
connections against RTDB emulator 4.11.2. Both serializations are forced (write-first: the read sees the destination; revoke-first:
the late stale writer is denied and the read is absent), then 70 real races (one-shot reads and a live listener on the child) assert
that an acknowledged revoke followed by an absent read is never followed by the old item appearing.

**Old-client compatibility (the design gate).** A cf43080 client does whole-RECORD transactions built from the fields it knows. Any
fenced data inside the record would be erased or reordered by that write, so fenced items are outside it. Verified with the REAL
cf43080 modules (`fixtures/cf43080-client`, byte-identical, hash-pinned): after a new client created a fenced item, the old client
loaded the plan, edited and toggled ordinary items, re-pushed everything and wrote its whole-plan transaction in all three stores; the
fenced child survived byte-for-byte and the old client's operations all succeeded (its record never contained the fenced item).
Impact: a stale cf43080 client does not display Brain Dump items created by a new client until it refreshes (it neither reads the
fence collections nor can it read a generation-2 capture). That is a visibility gap, not corruption, and not a blocked edit.

**Pre-fence (legacy) Brain Dump items.** A claim or promotion WITHOUT `targetKey` was made before the fence. Policy: grandfathered,
never migrated, never fabricated. Its `bdp1|` item stays an ordinary array item with no origin; the rules authorize it by capture
state alone (an unrevoked pre-fence claim, or a pre-fence promotion, naming that item), and refuse any `bdp1|` array item whose
capture is fenced or unknown, any array item carrying an origin, and any malformed `bdp1|` id. It is deliberately NOT
location-bound (an ordinary edit may legitimately have moved it) and its tombstone is not server-monotonic. Pre-fence stuck claims are
resolved by the unchanged protocol (revoke; the destination's array is read only after the revoke froze it). No production
inventory is needed for safety; note the only Brain Dump build ever deployed (cf43080) cannot read its own null-pruned wire records
back, so it never reaches the plan write and such items are not expected to exist at all.

**V1 refusals.** (a) Cross-target / cross-store moves of a fenced item are refused at three levels: Plan Authority `updateItem`
(before any write), the `saveItems` funnel (a fenced item may only be written to the plan its origin names), the task editor (date
shown, not offered, with "Brain Dump tasks can't be moved to another day yet.") and the server (no destination, no
`relocationRevision`/`movedToDayId`). Relocation will need an explicit protocol. (b) Cross-midnight is NOT relocation: a later End or
`whenDayOffset` keeps the same `targetKey`; the plan's date is the factual owner.

**Client queue guard** (`partitionOutboundItems`) is a convergence optimisation only: it withholds and purges, from the writer's own
cache, an item it can PROVE superseded (newer epoch; or an un-fenced item whose capture is fenced or recovered). Purging is cache
cleanup, never a tombstone or deletion. Disabling it never permits corruption (`fence-source-mutation.test.js`).

**Rules are built, not hand-edited.** `scripts/firebase-rules-builder.mjs` expands named predicates into `firebase.rules.json`
(`npm run check:firebase-rules`, part of `npm test`). `firebase-rules-mutation.test.js` rebuilds the rules with each predicate
removed and attacks the real emulator: all 15 named-predicate mutants (and a legacy-array authorization mutant) are accepted by the server while the real rules refuse the same attack.

**Deployment order (mandatory):** rules first (backward compatible with cf43080: ordinary plan operations, pre-fence Brain Dump
records and claims, archive/delegate, account sync all verified), verify live, then this exact client. No client-first release.

**Known limits (stated, not hidden):** the operational `targetKey` is base64url, so the rules compare it to the claim's `targetKey`
(path == claim == origin) but cannot decode it against the plaintext `targetId`; a malicious room owner can forge anything inside
their own room, so the fence guards stale and buggy writers, not the owner's own credentials. A capture transaction's first run needs
a primed cache (the whole-subtree listener `attach()` provides it; otherwise it aborts and the next observer retries).

**Do not:** write a fenced item into a plan record's `items`; scan an array (or a cache) to decide absence for a fenced claim;
store a second copy of a fenced item; edit `firebase.rules.json` by hand; add a grant above `$itemId` / `$captureId`; let a client
relocate a fenced item; give a pre-fence item a fabricated origin; or run a tombstone through last-writer-wins.

## 34. ChronaSense Action API V1: Functions owns domain boundary; Worker stays transport-only

**Status:** proposed for strict review; documentation only.

**Decision:** add a ChronaSense-owned Firebase Functions v2 HTTPS API in `asia-southeast1`. The private Cloudflare Worker remains OAuth/MCP/scope/transport and forwards typed requests. Verified Cloudflare Access `sub` maps server-side to one configured Firebase UID; room identity is derived as `uid_<FirebaseUID>`. No caller supplies UID, room, path, or account parameters.

The Worker authenticates to the backend with a dedicated HMAC service credential and signed body hash/freshness envelope. Domain RTDB access uses a custom-token exchange for a short-lived Firebase ID token, then user-scoped REST operations so existing rules remain enforced. Admin SDK is limited to token minting and server-only receipt/nonce infrastructure. Action receipts and API revision tokens are metadata; neither replaces domain authority. Brain Dump promotion continues through its existing claim/fence/finalize/reconcile state machine. Action intent and plan intent are not life evidence; see `contracts/CHRONASENSE_ACTION_PROVENANCE_V1.md` and `contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md`.

**Do not:** implement an Admin bypass, caller-selected account/path, arbitrary write tool, second Brain Dump promotion state, or actual-log command without a separate authority model. See `docs/CHRONASENSE_ACTION_API_V1.md` for wire contracts, failure semantics and implementation stop conditions.

---

## 35. Owner-direct tasks: an explicit owner instruction may authorize a bounded task without a BUILD_QUEUE relay; agents still never self-authorize

**Status:** accepted by the owner (2026-10-06); governance/docs only. "In the current session" is extended by #95 (2026-12-31); which releases need a new yes is in #99 (2027-01-01).

**Decision:** `TASKS.md` entries have two valid sources: an approved `planning/BUILD_QUEUE.md` item (normal path for planned, backlog and Claude/Tech-Lead-created work) or an explicit owner-direct instruction (`source: owner-direct`). Previously every task had to originate from `BUILD_QUEUE.md`, so even a fully specified owner instruction waited on a manual Claude relay. Owner-direct requires the owner's own message in the current session containing goal, allowed scope, constraints, acceptance/verification and stop conditions; Claude or Codex may then record the entry (`status: codex`), must re-read `TASKS.md` to verify it matches, and may not widen it. Missing/ambiguous instructions or an undecided product/architecture/security question: record nothing, stop and ask. Contract: `CLAUDE.md` § Owner-Direct Tasks.

**Unchanged:** the invariant that agents must not self-authorize work; preflight, Git safety, tests, review, risk-gated merge, deploy, and destructive/production/external-write authorization; repo stop conditions. Owner-direct tasks are solo (never chained) and never created by unattended automation.

**Enforcement (review fixes GOV-001/GOV-002):** `tools/Task-Gating.ps1` is the single shared definition, dot-sourced by `Dispatch-Commands.ps1` and `Run-Codex-Build.ps1`. (1) A task starts only if every `depends-on` task's branch `task-<n>` is merged into `main` — the rule `/go` always used, now also enforced before the manual builder launches Codex (it stops with the blocker ids/status and never skips to another task). (2) `/go` and `/build` (dispatcher-launched, `-Unattended`) never execute a task whose parsed `source:` field is `owner-direct`; `TASKS.md` is not edited to dodge it. Because Codex self-selects the first `status: codex` task, an owner-direct task at the front of the list pauses unattended builds until it is run manually. Tests: `scripts/task-gating.test.js`. `tools/` planning (`BQ-<id>` sources, `run-claude.ps1`) is unchanged and ignores owner-direct entries.

---

## 36. TASK-010 action attribution rollout and scoped token boundary

**Status:** targeted strict-review candidate (2026-10-12); no production rollout.

**Decision:** `creationActionId` identifies a Brain Dump capture created by one Action API command. Current web and Android clients must preserve it through normalization, edits, triage, promotion and sync before an action-created capture can appear. A stale client that drops the field receives a server denial; the authoritative capture stays intact, and an updated client can sync again. The Brain Dump capture has no delete/tombstone transition; reopen and promotion keep the marker. Existing model normalization intentionally strips unknown fields, so this known immutable field is explicit.

**Release order for this extension:** (1) current web client carrying the marker, (2) updated Android client/build where applicable, with any separate Android production release requiring owner authorization, (3) reviewed RTDB rules, (4) Function, (5) Worker write scope and tool. This client-first order applies to the new immutable marker; it does not revise the earlier promotion-fence rollout recorded in decision 33. A previously installed stale client can still be denied an edit to a newly action-created capture until it updates, but cannot erase server truth. No step is deployed by TASK-010.

**Action-token boundary:** a claim-bearing owner ID token may create only `rooms/uid_<uid>/brainDump/bdc1_<claim UUID>` with exactly matching immutable `creationActionId`. It cannot update a capture or write settings, entries, plans, fence items, pair/share nodes or any other owner-writable path. A normal owner token without the claim retains existing writes. The token remains an owner identity for reads permitted by existing rules if it escaped the backend (**superseded by #68**: it now reads only the capture it creates); the backend pins its write URL, keeps tokens private, and has no Admin domain fallback. The real RTDB emulator tests the write restriction; a local Auth-emulator/Admin-SDK custom-token exchange proved claim propagation to an ID token and RTDB rules. The Auth emulator does not validate custom-token signatures or production IAM, so those are deployment controls, not claims made by this local proof.

---

## 37. TASK-011 conversational plan create: an Action API plan item is a location-bound keyed item, not an array entry

**Status:** review-ready candidate (2026-10-12); no production rollout.

**Problem:** `plan_create` needs an immutable, rules-protected `creationActionId` (Action API §6). A calendar plan
serializes `items` as an id-sorted array, so rules cannot address one item (the reason TASK-010 excluded plan writes,
and the reason #33 moved fenced Brain Dump items out of the array). Writing into the array would also need a token
that may rewrite the whole plan record, which no action token may hold.

**Decision:** an Action API plan item `api1_<uuid of actionId>` carrying `creationActionId` lives at
`rooms/<room>/calendarPlanFences/<cal1:YYYY-MM-DD>/api1_<uuid>`: the representation #33 already established for a
location-bound item. It is the item's ONE authoritative copy (never mirrored into the array, no second store, no
migration of existing data). `plan-item-origin.js` treats it as fenced, so the existing split/fold/merge boundary carries
it; the owner sees and edits it as an ordinary task (title, time, done, kind, tombstone delete).
- **Create** only with the backend's action token whose claims are `{ chronasenseActionId, chronasenseActionKind:
  'plan_create', chronasenseActionTarget: <planId> }`: item id, marker and path must all derive from those claims, the
  child must not exist, and the account must already hold a calendar activation fact (never created by this call).
  Date routing (date >= activation date), frozen home zone and past-day immutability are Plan Authority's, checked by
  the Function through the same server read as `get_plan`.
- **Update** only with an ordinary owner token; the path-bound id must keep deriving from the marker (so it cannot be
  stripped or rewritten), the tombstone is monotonic, no relocation fields, no delete, no parent overwrite.
- Plan arrays reserve `api1_` ids and refuse `creationActionId`; a plan-kind action token cannot create a Brain Dump
  capture. Each predicate is named in the rules builder and mutation-proven on the real emulator.
- **Concurrency:** the item create touches one keyed child with `if-match: null_etag`; the item never enters the
  plan record's array, so reorder or a second action can never misidentify it.
- **Plan origin (review fix R011-02):** before the first item of a plan that has no canonical origin, the Function
  establishes the EXISTING origin (`createdAt` + home `timezone`, the zone the target was judged in) exactly as a
  client's first plan write does: `mergeCalendarPlanRecords` (earliest origin wins; items and preparation kept) under a
  whole-record ETag compare-and-set with the ordinary owner token (never the action token), retried on a concurrent
  write and never applied over an existing origin. If another device's origin wins in a different zone, the target is
  judged again in that zone. Without this, reads kept deriving the zone from current settings, so a later account zone
  change could move the plan interval and reopen an ended day.
- **Idempotency/recovery (review fix R011-01):** receipt claim -> exact-child read (marker = proof) -> Plan Authority
  checks -> origin -> conditional create -> exact readback. APPLIED only when the attributed child is present.
  REJECTED only on the action's FIRST attempt (fresh claim; it has written nothing and nothing earlier exists). A
  takeover never rejects: a paused earlier attempt can still commit however much time has passed (a request timeout
  is not a writer fence), so the outcome stays PENDING_UNKNOWN until the exact child proves it; only the same action
  may retry. (The candidate's elapsed-time rule was removed.)

**V1 limits (stated):** calendar store only (an unactivated/legacy account gets a typed `DOMAIN_LIMIT`/`NOT_FOUND`);
always an "Other task" (`kind: 'task'`), so the Top 3 cap is not at stake; like a Brain Dump task, an action-created task
cannot be moved to another day yet (Plan Authority, task editor and rules refuse; stale recovery still copies it as an
ordinary `ocarry1|` item); a stale client predating this change does not display action items until it updates
(a visibility gap, not corruption: it never reads or writes the fence children).

**Release order:** web client (and any Android build, owner-authorized) and the reviewed rules first (the rules are
backward compatible: no existing item carries `api1_`/`creationActionId`), then the Function, then the Worker scope/tool.

**Do not:** write an action item into a plan record's `items`; give the action token any path beyond its one claimed
child; infer success from title/time; report a create applied without the attributed child; or reuse an action ID after
an unknown outcome to escape it; or treat elapsed time or a request timeout as proof that an earlier attempt
cannot still commit.

---

## 38. TASK-012 conversational plan mutations: four semantic commands that replay the client's own Plan Authority operations, guarded by item revision and one atomic write

**Status:** review-ready candidate (2026-10-13); no production rollout.

**Problem:** TASK-011 could only add a task, and #37 refused moving a ChatGPT-created task to another day. "Mark gym done", "change it to 7 PM", "move that to Friday", "delete that
test task" mutate EXISTING plan truth, which a conversation reads at one moment and acts on later. The owner may edit in
between, an attempt may die mid-flight, and a move touches two plan records.

**Decision:**
- **Four commands, not a patch:** `plan_set_completion` (`completed: true|false`), `plan_edit` (title / explicit
  `time {when, whenTz, whenDayOffset}` / `durationMinutes` / `clearSchedule: true`; absence means unchanged, nothing is
  cleared by omission), `plan_move` (another calendar plan, optional new time/duration), `plan_delete`. Each is the
  server twin of the owner client's own operation: `updateItem({done, doneAt})` (plus `completeCarryoverItem`'s
  "starts today" exception on an ended plan), `updateItem` same target, `updateItem` cross-day (SAME id goes live at
  the destination with the next `relocationRevision`; the source copy becomes a tombstone naming `movedToDayId`), and the
  in-place stamped tombstone. No third identity model. Calendar store only (`DOMAIN_LIMIT` otherwise), all under the
  existing `chronasense:plan.write` scope (no new scope: no destructive operation here is irreversible beyond what
  the owner's own client already does with the same rules).
- **Identity:** the caller names `target` (exact `cal1:` plan) + stable `itemId` + `expectedRevision` (the `rev1:` item
  revision `get_plan`/`get_item` return). Never an index, title or time. The physical location follows the item's own
  identity: `api1_` / `bdp1|` live at their keyed calendar fence child, everything else in the plan record's array.
- **Lost-update protection:** the revision is compared with the item's authoritative physical copy read WITH its ETag,
  and the write is conditional on that ETag; a newer owner edit changes both, so it is never overwritten
  (`STALE_REVISION` carries the current revision). Array writes go through `mergeCalendarPlanRecords` exactly like a
  client push (other items, preparation and origin survive; an absent origin is frozen in the same write).
- **A move is ONE atomic write:** source tombstone + destination copy are one `if-match` PUT of the owner's
  `calendarPlans` collection. Two separate writes (the client's order) were tried and failed review-by-test: an owner
  delete landing between the source read and the destination write was silently undone by the destination's relocation.
  The collection is already read whole (and capped at 1 MiB) by every Action API plan read, so no new limit is added;
  any concurrent plan write anywhere just retries the CAS (bounded).
- **An Action API item (`api1_`) moves with the SAME relocation contract (supersedes #37's V1 move refusal):** the same
  id becomes live at the destination plan's keyed fence child with the next `relocationRevision`, and its source child
  becomes a move tombstone (`deleted`, `movedToDayId`, same relocation) — no successor identity, no second store, the
  creation marker unchanged on both ends. Both ends are written by ONE atomic multi-path update (PATCH of
  `calendarPlanFences`, proven on the emulator to be evaluated per path with each path's rule seeing the other's new
  state), with a backend-held `plan_move` token whose claims bind action, item, source plan and destination plan.
  **Commit-time pre-image guard (R1 fix):** a multi-path PATCH cannot be conditional (RTDB REST answers `if-match` on
  PATCH with 400, emulator-verified), and a writer stamp (`updatedAt` + `updatedBy`) is NOT a revision: the client can
  produce different accepted content under the same stamp, which the strict review reproduced as a lost update. So the
  move first takes a **move lock** on the source child: a PUT whose `if-match` is that child's ETag (a hash of its exact
  content) adding `moveLock { actionId, destination, at }`, `at` being the server timestamp of the write. It lands only
  if the source is still byte-for-byte the content the Function read, checked its revision against and built the move
  from; while it is active (server time < `at` + 60 s) the rules refuse every ordinary write to that child
  (`actionMoveLockRespected`), another move's lock (`actionMoveLockExclusive`) and any client-supplied lock time
  (`actionMoveLockServerTime`). The relocation PATCH is accepted only under this action's active lock
  (`actionMoveLocked`), so the locked pre-image is provably still current when it commits. A lock expires by itself
  (a crashed move never freezes the item; an expired own lock is re-taken from the same pre-image, once). The lock is
  coordination, not item content: revisions exclude it (`plan-read.js` `itemRevision`; for every unlocked item the
  revision is unchanged), and the tombstone and destination never carry it. While another move holds an active lock,
  any change to that item answers `CONFLICT` (`item-move-in-progress`). The rules also accept the pair only if the
  destination child is absent (no revival), the relocation is the source's next sequence from source to destination,
  and each end matches the other. A second move of the same source is refused (already tombstoned), so concurrent
  moves cannot produce two destinations, and no crash can leave half a move. A refused lock is re-observed once so a
  racing edit reports `STALE_REVISION`. An ordinary owner write keeps an item's
  relocation exactly (`actionRelocationImmutable`): clients can edit the moved task but never fabricate or strip a move.
  The unchanged client folds, shows and edits the moved item correctly (proven against the compiled rules); its own
  editor still does not move ChatGPT tasks (only `plan_move` does).
- **Still refused (`DOMAIN_LIMIT`):** a fenced Brain Dump item (`bdp1|`): its capture's claim/promotion names its one
  location (#33), so moving it would have to move Brain Dump's promotion, which is not this command's authority. A
  ChatGPT task returning to a day it already left: its old move tombstone holds that child and a fence tombstone is
  never revived (reviving needs a client merge-law change: follow-up). A stale-recovery copy (`carriedFromId` /
  `carriedFromDayId`): re-moving it is the Unfinished flow's job.
- **Rules:** every other write uses the ordinary owner token at a URL pinned by `user-scoped-rtdb.js`
  (`readPlanFenceItemWithEtag`/`putPlanFenceItemIfMatch`: one existing `api1_`/`bdp1|` child, never a create or delete;
  `readCalendarPlansWithEtag`/`putCalendarPlansIfMatch`: the collection, calendar keys only, existing ETag only;
  TASK-011's `readCalendarPlanWithEtag`/`putCalendarPlanIfMatch`; `relocateActionPlanItem`: the one atomic api1_ move).
  The rules change only for `api1_` fence children: the `moveIn`/`moveOut` branches above (predicates `actionMoveBinding`,
  `actionMoveSourceLive`, `actionMoveLinked`, `actionMoveSequence`, `actionRelocationImmutable`, `actionMoveLocked`,
  `actionMoveLockExclusive`, `actionMoveLockServerTime`, `actionMoveLockRespected`; the lock branch `lockCreate`;
  `actionRelocationRefused` now keeps a plan_create token from creating a pre-moved item), each mutation-proven on the
  emulator. Marker pinning, tombstone monotonicity, no parent overwrite, no delete and no `api1_`/marker in any array are
  unchanged. A `plan_move` token can write nothing but that pair.
- **Idempotency and recovery:** same receipt store and claim/replay/takeover as TASK-011. The post-state is
  deterministic and action-specific (`stamp = max(receipt.createdAt, pre.updatedAt + 1)`, `updatedBy = actionId`, in RTDB
  wire form), so a planned revision can only be produced by this action, never by an identical intent from another one.
  Before its first write to the ITEM (the move lock included) an attempt records an **intent** (stamp + planned
  resulting revisions) by a receipt compare-and-set; a takeover's receipt CAS therefore fences every older attempt that
  had not yet recorded one: such an attempt can no longer write or mutate the item. (It may still have frozen a plan's
  canonical origin through `ensurePlanOrigin`, which is not the item and never changes an existing origin.) Then:
  planned revision observed -> APPLIED (after an authoritative re-read only); pre-state -> (re)apply the identical
  post-state; anything else -> PENDING_UNKNOWN if an earlier intent exists or one of this attempt's writes landed or
  had an unknown result, else a definite `STALE_REVISION`. REJECTED is written only when no write of this action to
  the item can ever land, which (unlike TASK-011's "first attempt only") also holds for a takeover that finds no recorded intent.
  Already-in-state completion and an unchanged edit are APPLIED no-ops (`changed: false`).

**Known limits (stated):** an action whose earlier attempt recorded an intent and whose item was then edited stays
PENDING_UNKNOWN indefinitely (whether it applied before the edit cannot be proven); the controller must not re-send that
intent under a new action ID, but may start a new action from a fresh read. ETag CAS is content-addressed: a byte-exact
restoration of the pre-image could re-admit a paused earlier write of the identical planned post-state. Array-item
tombstones remain last-writer-wins on clients (as before); fence tombstones are server-monotonic. A concurrent owner move
of the same item on another device with an equal relocation sequence remains the existing recovery-conflict case.

**Release order:** no client change. Rules FIRST (backward compatible: no existing `api1_` child carries relocation
fields, and every existing client/Function write is still accepted), then the Function (new commands are unreachable
until the Worker exposes them), then the Worker via `scripts/deploy.mjs` (all five plaintext bindings passed
explicitly; never `--keep-vars`).

**Do not:** add a generic patch/update tool; accept an index, title or path as identity; write a move as two separate
record writes; move an `api1_` item by anything but the one atomic relocation (never tombstone + recreate, never two
separate child writes); move a `bdp1|` item; report APPLIED without an authoritative re-read;
report REJECTED while an earlier attempt's intent exists or one of its own writes may have landed; or deploy the Worker with a plain `wrangler deploy`.

---

## 39. TASK-014 Windows HUD normal tracking: one projected session, derived from a read-only selector, arbitrated by claim stamp

**Status:** review candidate (2026-10-14), owner-direct TASK-014. Not yet independently reviewed.

**Decision:** the existing one-way HUD bridge also projects ordinary tracking, without a second timer or new hooks in
every timer path. `getHudTrackingFields()` (index.html) is the only judge: it returns `{title, startedAt}` only for a
running, this-device-owned (`timerOwnerDeviceId === syncedDeviceId`), signed-in-account-owned, non-Focus/break/Away
timer, and writes nothing. The bridge projects Focus first, then that selector, else nothing; it re-derives on
explicit `refreshHudTracking()` calls after start, reset (Stop / remote stop), break, Away and account detach, and on
a 1 s local poll for every other path. Each snapshot carries a title-free `sessionKey` and a per-tab `claimedAt`; the
companion accepts a heartbeat for the shown session, a new session not older than the newest accepted claim, or an
end naming the shown session, and drops the rest. This keeps a second, not-yet-synced tab from re-showing a stopped
session.

**Rejected:** (1) hooking every one of the ~10 places that mutate `running`/`currentTask` (red-zone timer code, easy
to miss one — the poll covers them instead, with explicit hooks only where a lingering "still running" display is
not acceptable); (2) using `currentTimerSyncStamp()` as the arbitration stamp (it reads shared localStorage, so a
stale tab would carry the fresh stamp); (3) fixing, inside TASK-014, the pre-existing Focus-echo behavior that turns a
finished Focus break into a normal running timer (finding H-1, TASK_014_HANDOFF.md) — a red-zone timer change; the HUD
mirrors whatever ChronaSense reports and never projects it while Focus is active.

**Do not:** let the HUD or bridge create, stop, edit or persist any activity; read anything back from the companion;
carry titles in `sessionKey`; or project a timer this device/account does not own.

---

## 40. TASK-032 date-only commitment time: absent and null are the same fact

**Context:** Date-only commitments are built with `time: null`. Realtime Database never stores null, so the key reads
back ABSENT. `normalizeCommitment()` required `time === null`, so every date-only commitment that went through RTDB was
refused. The fail-closed Action API read (`get_today`/`get_intelligence`) returned CONFLICT malformed-commitments, and
the app's sync merge dropped the record on other devices. In the push transaction, a stale local copy could also beat a
newer remote edit or tombstone.

**Decision:** For `precision: 'date'` only, an absent/undefined `time` normalizes exactly like `time: null`; the output
record is identical. Every other rule is unchanged: a date-only record carrying ANY time value (including `''`) is
refused; a timed record needs a valid time; startMs is still re-derived and must match. Fail-closed reads still refuse
any record the validator rejects.

**Do not:** widen this to other fields or precisions, or treat `''`/`0`/`false` as "no time".

---

## 41. TASK-036 conversational completion on legacy plan targets: completion only, one item replaced in place

**Decision:** `plan_set_completion` (and no other mutation) accepts the exact legacy target `{ store: 'legacy', id:
'YYYY-MM-DD' }` that `get_today`/`get_plan` return for an account that never ran the calendar cutover (#29). It uses
the TASK-012 receipt, item-revision, intent and recovery machinery unchanged (#38); the revision already carries the
store, so a calendar revision can never authorize a legacy write or vice versa. An array item is written by ONE
ordinary-owner compare-and-set of `plans/<date>` in which only that item is replaced (and the record's
`updatedAt`/`updatedBy` stamped); a legacy-fenced `bdp1|` item by a compare-and-set of its `planFences/<date>/<id>`
child. A legacy target is writable only while Plan Authority still routes that date to the legacy record (a date a
Personal Day boundary owns is NOT_FOUND), and the day ends where Plan Authority ends it (its 00:00 anchor's zone, or
earlier where a boundary revision began); once any activation fact exists it is
ended outright (`PAST_TARGET_IMMUTABLE`); the rules refuse legacy writes after cutover anyway. No carryover exception,
no rules change, no migration.

**Why:** the second account's `get_today` returned a legacy target that every mutation refused, so ChatGPT could read
tasks it could not complete. Activating the cutover instead would make that day's legacy plan read-only and move its
tasks to new carry ids, which changes the tasks the owner asked to preserve. Replacing the one item in place, rather
than rebuilding the record with `mergeDatePlans`, is deliberate: the legacy merge does not restore RTDB-pruned fields,
so a merged rewrite could silently drop a pruned `preparation`. The app's own legacy merge still converges on the
completed item (newer `updatedAt`).

**Do not:** widen this to `plan_edit`/`plan_move`/`plan_delete`/`plan_create` or to operational targets without their
own review; do not route legacy writes through `mergeDatePlans`; do not add a legacy carryover exception; do not
treat a legacy target as writable after activation.

---

## 42. TASK-038 conversational move on legacy plan targets: legacy -> legacy only, one collection compare-and-set, each record changed in place

**Decision:** `plan_move` also accepts a legacy pair (`target` and `destination` both `{ store: 'legacy', id:
'YYYY-MM-DD' }`) for an account that never cut over (#29), so "move my unfinished tasks to tomorrow" works for it. It is
the server twin of the app's own legacy `updateItem` cross-day move: the SAME item id goes live at the destination with
the next `relocationRevision` and the source copy becomes a tombstone naming `movedToDayId`. Both records commit in ONE
ordinary-owner `if-match` PUT of `rooms/<uid>/plans` (as #38's calendar collection CAS); within it each record is changed
in place (#41: never rebuilt with `mergeDatePlans`), the destination's earlier copy of the same id (an Undo) is replaced
rather than duplicated, and an absent destination is created as the app creates one (`{ items, updatedAt, updatedBy }`).
Both days must be ones Plan Authority still routes to the legacy record (`legacyDay`) and not ended; once any activation
fact exists the source is ended and the rules refuse the write anyway. Same receipts, revisions, intent and recovery as
#38. A legacy move keeps the item's own time and length: `time`/`durationMinutes` and a mixed calendar/legacy pair are
`DOMAIN_LIMIT` before any receipt. The item is not re-judged (no field changes and a legacy wall time/duration do not
depend on the date): an emulator run showed the stored "duration without a start time" shape would otherwise be refused.
Fenced Brain Dump items (a `planFences` child bound by its origin) and recovered carry items are refused exactly as on calendar; a
pre-fence `bdp1|` array item (no origin) moves, as the app's own updateItem moves it. The Top 3 cap applies.
Several tasks move as one call per explicitly approved task (each atomic and idempotent; a refusal leaves that task where
it is); Undo is a move back. No rules change, no migration, no client change.

**Why:** the second account reads legacy targets, so every move was refused. Two separate record writes were already
rejected in #38 (a concurrent delete could be undone by the landed destination copy). A batch command was not needed:
per-task atomic moves already give no-duplicate/no-loss semantics and a per-task report.

**Known limit:** a whole-collection PUT makes the rules re-validate EVERY stored legacy item (emulator-verified), so a
historical item the rules would no longer accept (e.g. a pre-fence `bdp1|` array item whose capture is gone) makes every
legacy move refused (reported as CONFLICT `legacy-history-unwritable`, not as an access failure). That refusal writes
nothing; the task stays where it is and can be moved in the app. Before enabling it for the second account, a read-only,
owner-approved check of her stored legacy history against that rule would tell whether she is affected.

**Do not:** move legacy <-> calendar; retime on a legacy move; write a legacy move as two record writes or through
`mergeDatePlans`; move a fenced Brain Dump item; treat a legacy day as writable after activation.

---

## 43. Shipped accounting capability is a pinned descriptor plus a behavioural server proof (November 2, 2026, TASK-039)

**Decision:** the coordinator stays unchanged. `accounting-capability.js` pairs a descriptor with one exact `firebase.rules.json` and puts the existing REST transport behind a proof. It reads and sends only while the proof is current. Proof is per page and account, lasts 5 minutes, and is dropped on a refused write.

**Why:** a database marker could activate old clients, and a client cannot hash installed rules. Behaviour is the only thing the client can observe. Until the rules are installed, upgraded clients hold facts and send nothing.

**Known limit:** the proof samples the gates. A ruleset with the sink and both denials but no timer gate would prove. `rulesSha256` is pinned by a test and never compared at runtime, so cutover needs release tooling that verifies the installed hash. Installing the exact rules IS activation.

**Do not:** add a test seam to shipped runtime; treat `proven` as proof of the whole ruleset; install Stage B before writers are quiesced.

---

## 44. Historical orphan-heartbeat recovery preserves facts across one locked replacement (November 24, 2026, TASK-041)

**Owner decision:** recover only the historical case where an envelope observation references an ordinary Start retained solely in the same owner's intake. Use the existing account Web Lock before normal drain loading, the unchanged envelope validator, and deterministic existing-schema observation intake with write/readback verification. Never edit or synthesize the captured Start, timestamps or accounting history.

**Preservation boundary:** before the single envelope replacement write, any failure leaves original envelope bytes unchanged. Afterwards, all original accounting facts remain in the valid envelope and durable intake. If replacement readback is unconfirmed, stop and do not restore the old bytes: unlocked writers can consume freed quota, and restoration can fail or overwrite newer evidence. The next locked drain/load determines the stored state.

**Accepted limitation:** the affected page may remain paused until reload or sign-in even after a successful locked recovery. At persistent full storage it remains paused until the observation intake fits. No index.html change, automatic startup repair, new storage schema, weakened validator or acknowledgment bypass is approved. The prior evidence-only checkpoint remains historical, not a release candidate.

**Release gate:** focused crash/quota/readback/idempotence/concurrency and fail-closed regressions, fresh independent implementation QA, then owner approval before merge or deployment. No production access or rules change is part of this decision.

---

## 45. Archive settled ordinary accounting history before it fills local storage (November 26, 2026, TASK-045)

The combined-tree loopback probe at 2,489 entries measured 4,384,114 stored characters after growth cycle 1. The accounting envelope accounted for 4,379,467 characters. Its committed entries and physical records accounted for 1,421,345 and 1,443,811 characters respectively. Hydrate inputs accounted for 1,443,271 frame characters, almost all from the first hydrate. The separate entry cache attempted a 1,421,345-character write and hit quota. From cycles 1 to 4, the envelope added about 24,260 characters per pair. About 19,635 were Start and Stop history, 3,865 were hydrate history, and the remainder was mostly the new entry in the two committed views. Prior probes bracketed the origin limit at 5,241,910 to 5,242,939 characters.

The app uses the existing verified IndexedDB archive and locked history cut on ordinary app commits once an account envelope reaches 3 Mi characters. The cut keeps the newest 50 records and runs in batches of at least 25 verified records to leave room before quota. In this automatic mode, offer only locally applied ordinary Start and Stop records and coherent read-only hydrate receipts without held evidence. The explicit history-cut setting retains its original scope. A record can leave the envelope only after the full archive copy is read back and matches the live one. The existing dependency, source, effect, observation and receipt protections still apply. Committed entry and physical-record data, unfiled records, and unacknowledged operations stay in their existing stores. This uses the existing envelope and archive formats and runs during normal commits.

A failed import leaves the original read-backed intake in storage. A failed capture write leaves the original operation in the page. The app shows the page-held count, warns before leaving, and uses the existing reconciliation interval and account lock to retry the original bytes. A full-store message makes no durability claim from an aggregate or stale count. Account detach cannot move a page-held operation into another owner's partition.

If IndexedDB or archive verification fails, the live history remains intact. At persistent full storage, the page can warn and retry while open. A forced close or process termination can still lose a page-held operation. Device-level browser quota and unload behavior need physical-device verification.

Known limit (independent review, Nov 26): automatic archiving covers only Start, Stop and hydrate records. Pings, automatic logs, edits, Focus, break/away and undo history, and the committed entries themselves, still grow without bound, so real daily use can still reach the quota, later than before. At that point the page-held path above keeps the loss visible rather than silent, but archiving cannot free space while a page-held capture blocks commits. TASK-046 measures headroom under a realistic mixed workload; widening archive eligibility is a follow-up decision, not part of this one. *Amended Nov 27 by Decision 47 (TASK-050): every settled kind is now eligible, and the verified cut can run once at the wall to free room for a page-held capture.*

---

## 46. The Life Ledger worker breaks a stale lock only through a per-generation claim (November 26, 2026, TASK-049)

The worker used to break a stale lock by renaming whatever file sat at the lock path. A contender holding an old "stale" verdict could therefore rename away a winner's fresh lock, and both would run (TASK-047 measured about 1 failure in 10 runs of the Finding 3 test).

Round 1 (015c298) removed a stale lock only by the holder of `<lock>.claim-<first 16 hex of sha256(judged bytes)>`, and only if the lock's bytes still equalled the bytes it judged. Its proof said "every payload carries a random nonce, so two generations never share bytes or a claim name". The independent review showed that was false (REVIEW.md, TASK-049 round 1): a lock created with `open('wx')` is empty until its payload is written, and every empty file has the same bytes `""` and the same claim name. A contender holding an old verdict on a crashed empty lock could take the claim later, read `""` from a NEW live lock that was still empty, and rename it away. Two workers then ran at once (reviewer probe 5/5; the same attack works one level up on an empty claim). The old judgment could also combine one file's bytes with a later file's mtime.

Round 2 (TASK-049) closes it with three rules:

1. **Publication.** A lock or claim name only ever appears already holding its full payload. The worker writes the nonced payload to a unique temp file (named like a `.stale-*` tombstone, so the retention tool prunes one a crash leaves behind), then `link()`s it to the name and removes the temp. `link()` creates the name in one atomic step and fails with EEXIST if it exists, on NTFS and POSIX alike. So there is never an empty or partial lock or claim, and no two generations the worker creates share bytes. A filesystem without hard links (FAT/exFAT, some network shares) gets a clear `lock_unsupported_filesystem` error. There is no fallback to `open('wx')`, because that would bring back the empty window.
2. **Judgment.** Bytes, mtime and identity (`dev:ino:birthtimeNs`, bigint stat) are read through one open handle, so a verdict describes one file. A read of the name just before must also return the same bytes, or the name is treated as live.
3. **Removal.** Under the claim, the lock is re-read the same way. It is removed only if it is the very file judged, with the same identity and the same bytes, and is still stale. Then a new lock is published by rule 1.

Why this is exclusive: only two things ever remove a lock, its holder's release and the holder of that generation's claim, and the claim shuts out every other remover. A stale lock's holder is dead. A live generation created after a verdict was published by rule 1, so its bytes differ from anything judged before it existed. That alone rules out the round-1 attack for every generation this worker creates, on any filesystem that has hard links. Files the worker did not publish (an empty or partial lock or claim left by an older worker version, or a hand-made file) can share bytes and a claim name with each other. For those, rule 3's identity check is what separates them, and it rests on `ino`: NTFS file IDs carry a sequence number that changes when a record is reused (read with bigint stats, since IDs exceed 2^53). Birthtime adds nothing on NTFS, where name tunneling can give a re-created file its predecessor's birthtime, and some POSIX filesystems do not record it; on POSIX the residual case is immediate inode reuse for a foreign file of identical bytes (round-2 review, Nov 26). So no live holder's lock is ever removed, and while one exists no `link()` can create the name.

Rejected alternatives: rename the lock to a tombstone, compare, and rename it back if it was the wrong one (between the two renames the name is empty and a third contender can create a lock while the original holder still runs). A single fixed breaker file (breaking a crashed breaker brings back the same race one level up). Identity alone without rule 1 (inode reuse on POSIX makes it a probabilistic argument for the worker's own generations, where rule 1 makes it unconditional). Rule 1 alone without identity (foreign or legacy empty files would still share bytes).

With one claim per generation, a claim abandoned by a dead process is judged by the same liveness and age rules and broken through its own claim. Each extra level exists only because a process died at that point, so no crash can wedge the lock permanently. A lock that does not parse (now only a legacy or foreign file) is aged by its mtime against the same 30-minute ceiling. Every removal renames the file to a unique `<lock>.stale-<pid>-<ms>-<hex>` tombstone first, which frees the name at once even if another process has it open on Windows. The retention tool prunes tombstones and stray publication temps older than its stale-lock age.

Proof: round-2 regressions in `scripts/life-ledger-sync-worker.test.js` (the reviewer's empty-lock interleaving, and the empty-claim variant) fail on the round-1 worker and pass now. They still pass with rule 1 reverted to `open('wx')`+write, so rule 3 closes the race on its own. They also still pass with rule 3's identity comparison removed, so rule 1 closes it on its own. Under the claim, a generation newer than the verdict is rejected for its bytes (rule 1), its identity, or its fresh mtime. A third regression shows that a filesystem without hard links gets the clear error and keeps no lock (evidence: `task-049/round2/`).

Known residue: a process that dies holding a claim after its target is gone leaves a small `.claim-*` file that nothing reads again. The retention tool does not prune it. `isBackupsRootLockLive()`, used by tmp-cleanup, still treats an unparsable lock as not live. That function is outside TASK-049 scope and is unchanged.

---

## 47. Archive every settled accounting history kind, and let the verified cut run at the wall (November 27, 2026, TASK-050)

Decision 45 archived only ordinary Start, Stop and hydrate records. This decision widens the automatic policy to every settled kind. The safety contract from #45 is unchanged:
- A record leaves the envelope only after its full IndexedDB copy is read back and still equals the live record.
- If IndexedDB is missing, fails or is full, every record stays.
- There is no change to the schema, the rules, the envelope format or the archive format, and there is no startup repair.
- The cut still runs only inside a locked commit, plus the single at-wall case described below.

**Per-kind audit.** A record is *settled* in one of two cases:
- It has phase `local-applied`: its facts are in the committed value and nothing about it is still being sent.
- It has phase `coalesced` with an `aliasOf`: it is a duplicate that resolved to an earlier record.

A record that carries held `evidence` is never offered. Every other phase is unsettled and stays live: queued, captured, sent, `unknown`, `inspection-unconfirmed`, refused-but-retained, or page-held.

| Kind (`input.name`) | What still reads it after it settles | What keeps it while it is needed |
|---|---|---|
| `ping` | `materializeNativeAccountingPing` follows the timer's `_csWrite` chain back to the latest ping. | The timer write chain (rule 2). The coordinator pins the serverTimer writer. |
| `start-timer`, `stop-and-log`, ordinary start/stop/resume, `reset-timer`, `switch-task`, `switch-mid-block`, `takeover-timer`, `start-sprint` | `ordinaryProvisionalState` walks the lineage back to the Start. The offline display and Stop resolve through it (TASK-051 triage). | The whole-chain closure from every pending item's `dependsOn`/`aliasOf`/`requestDependency`/`sourceId` and from `_ordinaryProvisionalRecovery` (rule 1). The timer write chain (rule 2). |
| `automatic-log`, `scheduled-log`, `save-entry`, `quick-save`, `retro-edit`, `retro-log`, `quick-retro-log`, `retro-bulk-category`, `same-as-last-log`, `common-log`, `sleep-log`, `delete-entry`, `clear-selected-entries`, `activity-cleanup`, `repairDataDoctor*` | `retainUnconfirmedCompatibilityCaches` recognises a stale `ta3-entries` or `ta3-focus-redemptions` cache only through history images. `accountingExistingEvent` treats a dropped eventKey as settled. | Cache witnesses (rule 4). A candidate whose eventKey is still pending elsewhere (rule 3). |
| `start-break`, `break-end`, `start-away`, `end-away` | History frames explain the timer, away and break caches. | Cache witnesses (rule 4). The timer write chain (rule 2). |
| `enter-focus`, `focus-start`, `focus-end-work`, `focus-end-break`, `focus-exit`, `focus-skip-break`, `focus-takeover`, `focus-learning-finish` | `focusSourceLease` walks the full `dependsOn` chain without resolving checkpoints. | Closure from this page's live `_focusProducer.parentId`, when the owner matches (rule 1). The coordinator's effect and receipt pins. Focus cache witnesses (rule 4). |
| `undo` | Nothing walks history: the Undo receipt is self-contained in `lastUndoAction`. | The coordinator's receipt and effect pins. |
| `native-usage` | — | The coordinator keeps the newest record per device. |
| `recovery`, `hydrate-accounting` | Observations settle through `resolveDropped` and checkpoints. | The coordinator's observation and provisional-owner pins. |
| coalesced aliases | — | Kept while the original is unsettled and not yet dropped (rule 3). |

These are never archived:
- `legacy-*` capture records, which are the only copy of pre-accounting device data.
- Records with a resolution.
- Checkpoints.
- Unsettled phases.
- Records with held evidence.
- The committed record and the current timer writer.
- Owners of effects, receipts and provisional observations.
- The direct dependencies of pending items.
- Everything that `accountingArchiveProtected()` keeps.

No pending op, unacknowledged fact, unfiled record, held evidence or UNKNOWN outcome loses a record it depends on.

**Page protections.** `accountingArchiveProtected(state, candidates, pending)` is the read-only `historyCut.protect` hook. If it throws, or returns something other than a Set, the cut keeps every record. It keeps four groups of records:

1. **Whole causal chains.** It follows the whole chain through `dependsOn`, `aliasOf` and `requestDependency`, resolved through checkpoints, behind:
   - the committed record;
   - the timer writer;
   - every pending item;
   - this page's live Focus producer and ordinary recovery.

   The TASK-045 cut kept only a pending op's *direct* dependency, but readers of pending ops walk all the way to the root. An expired offline resume whose Start had been archived therefore lost its Start. The lineage regression in the durability spec shows this. Its expired-resume variant fails with rule 1 removed, and the test as a whole fails with rules 1 and 2 removed.
2. **The timer write chain** back to its ping, using `materializeNativeAccountingPing`'s own stop rules.
3. **Candidates whose eventKey is still pending,** and aliases of unsettled originals.
4. **Sole witnesses of a stale compatibility cache value** that the committed value does not explain. If the entry cache cannot be read, every stale candidate is kept.

**At-wall relief (the #45 MINOR).** Before this change, a page-held capture blocked commits, and the cut runs only in commits. So archiving could never free room at the wall.

Now, when `drainOnce` gets a real quota failure, it runs `relieveHistory(owner)` once under the same account lock. Relief runs the same verified cut with batch 1 and no threshold, and saves only if something was dropped. If it saved, the drain is retried once. A non-quota error never triggers relief. If relief or the save fails, the envelope stays byte-identical.

Limits of the relief:
- It frees at most the verified records beyond the newest 50.
- The first attempt may only *offer* records to IndexedDB. The next reconciliation tick, at the existing interval, finds them verified.
- A capture larger than what relief can free stays page-held and visible, exactly as in #45.

**Two pre-existing cut bugs fixed:**
- A quota cut at the same generation as a commit cut reused `ckpt-<gen>-<n>`, which produced duplicate ids and an unreadable envelope. Checkpoint and sink ids are now fresh against every live, queued, source and dropped id.
- A walk that passed through an existing sink could fold that sink into itself. The sink is now excluded from the walk's own lookup.

**Capacity.** This is the TASK-046 mixed probe, with the same harness and workload, at E=2489. History is now a bounded sawtooth of 53–77 records. The peak total fell from 5,144,900 to 4,681,650 characters. The two estimators disagree:
- The unchanged script's day-end estimator measures 27,389.75 characters per day from day 2. That projects 26.49 day-equivalents, against about 7 before. Day-end samples climb the sawtooth phase, which inflates this linear rate.
- The daily per-action peaks and minima both grow by about 12.7–13.4K per day on the implementer's run. Across the implementer, TASK-050 review and TASK-052 runs, minima/maxima projections range 40–58 day-equivalents at E=2489 (the day-end estimator is phase-dependent and not used).

The remaining growth of about 13K per day breaks down as:
- about 3.6K in the compatibility entry cache;
- about 10.7K in the envelope outside history: the new entry in the committed and physical views, the `droppedIds`/`droppedEventKeys` residue (about 3–4K per day), and checkpoints.

This growth comes from new entries and the drop maps, not from settled history, so it belongs to Option B (TASK-055). The peak estimator meets the ≥30 target and the day-end estimator misses it; both numbers are reported.

**Forward migration.** Envelopes written by the pre-A builds 0ff39ec and da5c4d4 were opened under the candidate. Every entry digest, physical record, pending op and legacy record was identical. Every pre-A record was either live or in the verified archive.

- **0ff39ec dump:** the candidate archived 66 records. Every pre-A copy of the device-only (unfiled) entry is still held byte for byte, in the legacy record the pre-A page captured. Releasing the network filed the offline session exactly once and never sent the unfiled entry.
- **da5c4d4 dump:** it was written while a 1.4M legacy capture was page-held, which the pre-A page could not store. That capture is absent from the dump, so the reload reports `accounting-recovery-unconfirmed`. A pre-A control run of the same dump on da5c4d4 itself behaves identically: one page-held capture, the offline Start and Stop still pending with identical facts and visibly paused, and nothing filed or sent twice. The candidate additionally freed 17 records through at-wall relief. That is not enough room for the 1.4M capture next to the about 1.4M entry cache. This stall is pre-existing and not caused by TASK-050. Entry and cache duplication is Option B's problem.
- **Control without the unfiled entry:** the offline session files normally.

Evidence is in `task-050/migration/`.

**Residuals:**
- The Focus producer root is page-local, so another tab's live Focus chain is covered only by the coordinator's direct-dependency pin.
- The drop maps grow by one key per archived record.
- A forced close while a capture is page-held can still lose it, as in #45.
- The da5c4d4-shape stall above.
- The cut sees only this tab's page-held captures and Focus/recovery roots. A Stop page-held in another tab whose dependency is older than the newest 50 records can lose that dependency to this tab's cut; the Stop then stays visible and held as `ordinary-predecessor-unproven`, not lost (TASK-050 review LOW 1).

---

## 48. The startup profile is kept device-locally in IndexedDB, never in localStorage (December 6, 2026, TASK-063)

TASK-063 A1 keeps the last 20 measured launches (performance marks, long-task counts, outcome and false-sign-in time) so that startup can be compared on a real device. They are stored as one capped record in the IndexedDB database `chronasense-startup-profile`, object store `launches`, and shown read-only in Settings > Sync details.

**Why IndexedDB, not localStorage.** localStorage is where the accounting envelope lives, and its origin quota is the storage wall that Decisions 45 and 47 manage, where a page-held capture must stay visible and retryable. Measurement data written to localStorage would compete with accounting for that quota and could bring the wall closer on exactly the devices being measured. In IndexedDB it cannot take localStorage quota from accounting.

**Boundaries:**
- The record holds no account data: no uid, email, display name, entry or task. It is the same for every account on the device and is not part of the account-scoped local state.
- It is never synced: nothing about it is written to RTDB or any other remote store.
- It is opened only at first idle after My Day has rendered. Every call is in try/catch and fire-and-forget, so a missing, blocked or failing IndexedDB loses only the profile and never delays, alters or blocks startup, auth handling or accounting. The calls inside the auth handler are wrapped at the call site too.
- The only startup value kept in localStorage is the boolean session hint `ta3-auth-session-hint` ('1' or absent, no uid or email). It selects the truthful "Restoring your session..." state before Firebase reports, because it must be readable synchronously by the head script before any stylesheet.

**Rollback:** builds without TASK-063 ignore both the database and the hint key. Nothing account-scoped or synced is written, so no migration is needed either way.

---

## 49. A stale timer command is classified against the server when it is sent, never re-run against its tap-time basis (December 7, 2026, TASK-065)

The sync trap (M2 design §1): an ordinary timer command froze its compare-and-set basis at tap time, so after any other device's change its conflict could never clear, and every dependent waited behind it. M2 re-reads the server (R) and classifies the command once, by what R proves (`timer-command.js` `classify`):

- **Applied** — its own write is on the server (L-exact, or its op id on a patched path; an RTDB multi-path PATCH is atomic). Settled as applied, never re-sent.
- **Rebase** — never sent (N1) and the change was time-neutral, or the same session changed only by pings. Re-planned on R with the same op id, `at` and intent; only the CAS basis moves.
- **Superseded** — proven overtaken (a never-sent Start, a Stop of a session another device already logged, a scheduled block whose slot R already covers, Q4). Archived to IndexedDB and read back, marked, fenced, settled `fenced-reconciled` with `settledWrites:{}` and a visible notice; it writes nothing else.
- **Held** — anything ambiguous. Archived first, then kept in the queue with `hold` (a conflict the previous build never re-sends), shown in the review list, skipped by drain, dependency chaining (unless the dependent's paths are disjoint) and UI gates. Resolved by "Log this time" (Q2, one retro entry for the part no confirmed session covers) or "Archive".

**Why classification at send time.** Every rule above needs R; the tap-time view is exactly what went stale. Every "not landed" proof is independent of clocks (N1/N2/N3), and every clock-dependent case defaults to Held, which is visible and loses nothing.

**Boundaries** (Focus: narrowed by #85)**:** confirmed entries are never deleted or rewritten by M2; time is never converted into an entry automatically; "Keep server version" is not offered while the head is an ordinary timer command; Focus, recovery and legacy commands keep their previous behaviour. Kill switch: `ta3-accounting-flag-no-auto-settle=1`.

**Rollback:** 7e86d4a reads every M2 envelope (it ignores `hold`, `resolution` and `evidence`; held commands are `replannable:false` conflicts it never re-sends). On 7e86d4a a held command is back in the pre-M2 trap (visible, nothing lost; its Keep server keeps a Stop with captured time for resolution), and rolling forward resolves it.

**Rework after independent review (same day).** The review found automatic paths that could settle on weaker proof than stated. The rules are now:

- **Archive proof is byte-exact.** Before any automatic change (settle, hold, rebase, adopt-as-applied) the exact original command is written to its own IndexedDB slot and the copy read back must deep-equal it (JSON bytes: no missing, extra or changed field). A mismatch, an error or no network changes nothing; the command stays byte-identical.
- **Q1 means proven by ANOTHER device.** Archived only if the outcome is proven not landed (N1/N2/N3, never U) and the server timer has a newer revision, another op id and another device as writer. A lost reply (U) or a change made by this device is held. Coverage has no seam tolerance: every uncovered gap stays loggable, on the held command or on the archived record, which is never compacted and never ages out of the review list while a gap remains.
- **"Log this time" is re-checked at send time** against R under the account lock (`prepareKeptLog`): any overlap archives the log and writes nothing. A held command is marked `logged-by-user` only when a fresh read shows its whole span covered.
- **One-press Stop is planned at send time** (`prepareRemoteStop`): the entry runs from the session's current start to the pressed endpoint and is in the same CAS PATCH as the timer stop. A clock behind the start is refused at press time; an anchor past the endpoint, a changed session, an endpoint id already used or overlapping logged time is held. The timer is never stopped without its entry.
- **Q4 is measured against tracked work.** A delayed scheduled block is archived when confirmed non-scheduled work covers its whole slot, or when entries counting for the template cover at least half (as a union); otherwise it is written.
- **"Keep server version" is offered only for Focus and non-timer commands** (Focus keeps its pre-M2 recovery, T2 constraint; narrowed by #85: only while nobody else changed its timer) and re-checked when pressed; the coordinator refuses held, settling and non-eligible heads under its lock. With the kill switch on, the pre-M2 recovery returns for everything except held or settling commands, which stay non-blocking and resolvable with Archive / Log this time. (Superseded for unclassified timer commands by the owner decision of 2026-12-09 below.) Holding such a head automatically was tried and withdrawn: it unblocked a reversed-clock Quick Save that shortened the confirmed entry (lost time; hosted CI 47935440502).

**Owner decision 2026-12-09 — the backed-up fallback for a timer command M2 cannot classify (TASK-065 MF6).** A non-Focus timer command (Quick Save, Undo, automatic log, Start/Stop) that stays in a conflict no M2 rule classifies is offered "Keep server version" again, as an emergency fallback with a backup. The rules:

- **Only when unclassified.** Offered only if the command's last classification in this page found no verdict (`verdictOf(id) === null`) or, before any drain, its reason is not one M2 classifies (`TimerCommand.classifiable`). Never for a classified, held, overtaken or settling command (including the 4:05 phone Start), never while it can simply be sent as pressed (a lost reply with an unchanged server), never for a transient reason. Focus and non-timer commands keep the pre-M2 recovery.
- **Explicit confirmation**, in plain language ("Use the saved version?"; "Back up and use saved version" / "Cancel"). Eligibility is re-checked when pressed and again under the account lock on a fresh read (`keepServerBackedUp`): offline, classified now, sendable or a failed archive refuses and changes nothing.
- **Backup before anything changes.** The exact original and every queued command that depends on it (transitively) are written to IndexedDB and read back byte-exact first; then the command settles through the superseded protocol (marker, fence, re-read, the confirmed projection of R) as `superseded-command` / `archive-unconfirmed-start` with `evidence.disposition: 'kept-server-by-user'`, `automatic: false`. A command whose own write is on the server is adopted (applied), never discarded, and gets no fence.
- **Dependents** are planned again on their own against R with their own CAS; one whose basis was the discarded command's result conflicts and is classified by its own row (held, visible), never sent on that basis. Nothing is dropped or duplicated.
- **Never counted.** The discarded command's time is never an entry: totals, the timeline and CSV read `entries`, which follow R. If some of its span is covered by no session (same coverage rule, plus entries of its own activity), the review list offers "Log this time" / "Don't log".
- **Rollback:** the record is an ordinary M2 superseded record; 7e86d4a reads it as settled history and sends nothing for it (unit and browser rollback tests).

Known limit of Step 1 alone: once the fallback unblocks a device whose clock runs backwards, a Quick Save there could still shorten the confirmed entry it extends. That Quick Save bug is TASK-066's first fix; ship TASK-065 only together with TASK-066 (or later).

**Known limits, accepted.** (1) A peer's *manual* entry written in the sub-second window between this device's read and its PATCH cannot be prevented without a timer guard that would also refuse the owner's pings; it is detected on the post-write read (`audit`) and shown ("another device logged overlapping time at the same moment"). (2) Gaps shorter than 1 s are kept as evidence but not offered as "Log this time". (3) Sub-minute entries keep the TASK-026 contract: exact `tsStart`/`ts`, `blockIntervalMin: 1`. Outputs that count whole minutes show such an entry as 1 minute (60 s): the weekly insight's per-hour, per-activity and waste maps (`insights.js`, which sum `blockIntervalMin`), `focus-wallet.js` minutes (rounded up to at least 1), and the `blockIntervalMin` fallbacks in `insights.js` / `storage.js` when `sumEntryMinutes` is absent. The entry itself, and anything that reads `tsStart`/`ts`, keeps the exact length. The entry schema is unchanged.

---

## 50. A backwards clock never moves confirmed time, and an unclassified timer conflict is recovered only when it is deterministic (December 9, 2026, TASK-066)

**Context.** Hosted CI 47935440502 showed a Quick Save, taken after the device clock moved back 3 minutes, shortening a confirmed 45-minute entry to 42. Production 7e86d4a does the same on its own: `_doQuickSave` extended the previous entry with `prev.ts = now` and never compared `now` with the block start or with the saved end. The owner (2026-12-09) asked for (a) that fix, with a failing test first, and (b) automatic recovery for conflicts M2's classifier cannot classify, where that is safe and deterministic. The original is archived and byte-verified first, ambiguous commands are preserved, and the TASK-065 manual fallback stays available.

**Decision (a).** A backwards clock is refused, never applied.
- A Save whose clock is behind the block start (`now < taskStartTime`) is refused before anything is captured.
- So is a Save that would extend an entry to an end earlier than its saved end.
- The user sees a plain toast: "This device's clock is behind your last save, so nothing was logged…". No entry or timer changes.
- `draftAutoLogBlock` never shortens an entry either: that time is already in it.

**Decision (b).** `TimerCommand.recover` runs only where `classify()` returned no verdict. It has three outcomes:
- **Archived automatically** (`unclassified-covered`) when the command is a Save or an automatic log that only adds time, is proven never landed (N1/N2/N3), and every entry it would write is already fully held in R by confirmed entries of the same activity and energy. Archiving it therefore loses no time. It goes through the superseded protocol: the original is in IndexedDB and read back byte-exact before the fence, no entry or timer is written, and a short notice appears ("was already logged, so this copy was backed up … and not logged again").
- **Held** (`clock-behind`) when the command was refused because the clock ran backwards (`observation-end-precedes-source`, `ordinary-end-precedes-start`). Planning it again can never succeed, and its time is not known to be held elsewhere. The command stays durable and visible, is never re-sent, gets no fence and blocks nothing. "Log this time" is offered only for time no session covers, plus "Archive". An Undo is held without a span.
- **Unchanged** (`null`) for everything else: other unclassified reasons, which re-planning may still clear; a command whose own write is or may be on the server (landed or identity-ambiguous); Focus, legacy and compacted commands; and the kill switch. These keep re-planning, and the MF6 backed-up "Keep server version" stays offered.

If the archive copy cannot be verified, nothing changes and `verdictOf` is reset to null, so the fallback is offered.

**Why so narrow.** The withdrawn hold (20f6ec9) held every unclassified command, which unblocked the very Save that shortened time. With (a) in place, a hold is safe for the clock case. A broader hold would freeze conflicts that a later re-plan might clear, so other reasons are not held.

**Rollback.** Both outcomes are ordinary M2 records: a superseded history record, or a `hold` on a `replannable:false` conflict. 7e86d4a reads them and sends nothing for them (unit tests and browser rollback tests). The Quick Save fix is local to the page. On 7e86d4a the Quick Save bug returns.

**Rework after the independent re-review (same day): one clock guard for every path.** The review found that only Quick Save and the automatic-log draft were guarded. Switch, mid-block Switch, Break, Away (start and end) and a late ping still wrote inverted entries, moved the block start back, or let a later Away duplicate confirmed time, on this build and on 7e86d4a. The rule is now one function, `accountingClockRefusal`, for every change that ends, starts or moves a block, Away, Break or the ping clock:

- **The floor.** The block start (`taskStartTime`/`blockStartTime`), the Away/Break start, and the end of the newest confirmed entry of the running session (an entry that starts inside the session, before the current anchor, and ends after it).
- **Refused when** the change's time is behind the floor, it sets an anchor behind the floor (or moves the ping clock back), it writes an entry ending at or before its start, or it pulls an entry's end earlier.
- **Where.** At the press (`stageAccountingChange`, `doPing`, `endBreak`, Quick Save): nothing is captured and a plain toast says "This device's clock is behind this session's last recorded time, so nothing was changed/logged…". A ping is skipped silently. When the command is planned against the server (observations, and staged commands whose own earlier commands landed since the press), it becomes a `clock-behind-recorded-time` conflict, which `TimerCommand.recover` holds. The ordinary Stop and an expired Resume are held the same way (`ordinary-clock-behind`).
- **Not clock paths:** Undo (user intent; it restores a recorded cursor), retro and manual edits, Take over, and the TASK-065 one-press Stop, which keeps its own guard.
- **Reducers** never write a zero-length or inverted entry (Switch, Start Away, End Away).
- **Supersedes TASK-026's skewed Break end.** TASK-026 ended a Break whose end was behind its start with no entry and resumed the timer. A Break end behind the Break start is now refused like every other clock path: nothing is stored, the Break stays active, and it ends normally once the clock passes its start (entry-validation.test.js).

**Held clock-behind commands settle themselves when that is deterministic** (re-review should-fix). On the read-only re-check of held commands, a clock-behind hold that is proven never landed is archived through the superseded protocol (exact original read back before the fence) when it is a ping (it carries no time), or a Stop whose session the server shows over and whose own span, if any, is already held as confirmed time of the same activity and energy. Anything else stays held for "Archive" / "Log this time".

**The on-device backup.** When the browser cannot keep the backup every automatic change needs first (IndexedDB unavailable, or the copy does not read back), nothing changes, as before. The status line now says why in plain language, and the backed-up "Keep server version" is not offered, because it needs the same backup.

**Known limits, accepted.**
1. *A device whose clock was ahead.* Its anchors, and a peer's after Take over, are in the future for a correct clock, so that device is refused (or its Stop is held) until its clock passes them. Nothing is lost. Reset stays available because it writes no time.
2. *Idle starts.* A Start, or an Away started with no session running, is not compared with an entry the previous session already confirmed. Guarding it needs either a per-device clock high-water mark or "behind the newest entry anywhere". The second would refuse a correct device after a peer with a fast clock, or because of a manual entry for later today. That is a product decision (owner question in TASKS.md TASK-066).
3. *Away after a ping.* Away starts its auto-logged block at `blockStartTime`, which a ping moves to the ping time. This is pre-existing behaviour, independent of the clock, and is reported separately.

**Release.** TASK-065 and TASK-066 ship together, and STATUS.md records it. A rollback to 7e86d4a brings back the Quick Save 45→42 bug and every backwards-clock path above. 7e86d4a reads the new records (held, superseded `held-session-ended` / `held-clock-ping`) as before and sends nothing for them.

**Rework 2 after the second independent re-review (December 10, 2026).** The review (D:/ChronaSenseQualificationEvidence/20261210-rereview-066b) found that the Focus transitions still bypassed the guard, and the owner answered the open question (refuse).

- **Focus is under the same guard (MF-A).**
  - `enter-focus`, `focus-exit` and `focus-skip-break` are clock changes.
  - The floor of a Focus frame is its phase start (`pomodoroPhaseStartedAt` / `focusStartTime`), plus any timer-written entry that runs past it; the server's view (`accountingClockFrameOf`) carries the same Focus anchors.
  - Entering Focus behind the running block's floor is refused at the press, like Switch. Leaving Focus in a work phase behind its start is refused with the plain toast instead of being discarded (the "Focus can't end until your time is confirmed" toast no longer replaces it). The work phase still ends on its own.
  - Leaving Focus during its Break writes no time and sets no anchor, like Reset, so it is not refused (no trap).
  - The automatic next round at the end of a Focus Break is not started when the clock is behind the Break start or the newest Focus entry: the Break ends (no time), no round starts, and a plain toast says so. Skip Break behind it is refused.
- **Idle Start behind the last entry is refused (owner decision 2026-12-10, re-review §7).** A Start with nothing running (Start, Switch or "Same as last" that starts the timer, Away, Focus start) is refused at the press when the device clock is behind the *idle floor*: the newest end of an entry a timer path wrote (not `retro`, not `scheduledAutoLog`, not browser usage), from any device, on the same day as the press, each end capped at its own write time (`updatedAt`) plus 60 s. Entries this device captured but the server has not confirmed (not held) count too, so an offline Start after an offline Stop is covered. Nothing is captured; the toast names both times ("This device shows 4:42, but your last entry ends at 4:45"). It works once the clock passes the floor. Staged idle starts are checked again at send time against R; the ordinary Start is checked at the press only (its send-time CAS basis is this device's own lineage).
- **The in-session floor uses the same entry rule (SF-2).** A typed entry for later today (retro), or a record whose end is past its own write time, no longer makes a correct clock look behind.
- **Send-time check only when no other device overtook (SF-1).** For a staged command, the send-time clock check runs only when the server timer was not written by another device since the command's basis (`TimerCommand.peerOvertook`), unless the command is being rebased and will be sent. Otherwise the existing classification applies ("the timer changed on another device").
- **Messages (SF-3, SF-4).** This device's own Stop held as clock-behind says so. A refused Break end offers "Stop without logging" (Reset, which writes no time); the Break UI has no Stop.
- **Nits.** The one-press remote Stop is also refused at the press behind the owner's last ping (`blockStartTime`); the backup-unavailable line is per account.

**Known limits, updated.** Limit 2 above (idle starts) is closed by the idle floor. Its costs, accepted: a peer whose clock ran fast blocks a correct device's idle Start until its entry end (bounded by the skew, as limit 1); a timer-written entry without `updatedAt` counts at its own end; the floor is per local date, so a clock behind across midnight compares with that earlier date only; an ordinary Start pressed offline is not re-checked against a peer's entry that arrives before it is sent. P1 (Away after a ping uses `blockStartTime`) is still outside this task.

**Rework 3 after the third independent re-review (December 10, 2026).** The review (D:/ChronaSenseQualificationEvidence/20261211-rereview-066c) found that rework 2 could lock a device out (MF-B).

- **The send-time clock check skips Focus commands.** A Focus Exit, Skip Break or Focus start pressed with a correct clock, offline or in the send window, could be refused at send time when another device's timer-written entry raised the server floor past the press. `TimerCommand.recover` never holds Focus, so this was a permanent head-of-queue conflict, and the Focus Keep server version refuses to drop an Exit's captured time.
  - *Chosen: skip, not hold.* The press check already measured this device's clock against its own frame, including its pending commands. At send time the record CAS still refuses any change to the timer or to an entry the command writes. So a higher server floor can only come from another device's entry. Sending is at worst an overlap with that entry, which itself overlapped this device's confirmed session (Exit, Skip) or ends after the press (Start, the accepted idle-Start limit). It is never a loss or a duplicate.
  - *Rejected: hold Focus clock conflicts.* It would extend M2's holding to Focus, whose recovery stays pre-M2 by design (#49), and would need a new escape for an Exit's captured time.
  - `enter-focus` publishes the ordinary timer (`TimerCommand.isFocus` is false), so it was already held, never blocking; it stays so.
- **A floor raised elsewhere is named as such (SF-B).** For other staged commands a send-time refusal means the server has an entry this command never saw. It is held as before (non-blocking, Archive / Log this time), as `recorded-elsewhere`: "your time changed on another device after it was pressed", not "this device's clock was behind". It is not auto-settled by the clock-behind rule. A device whose own cache was stale at the press would also see this wording (rare, accepted).
- **"Stop without logging" acts only on the Break it was offered for (SF-A).** It is a no-op once that Break has ended or been replaced.
- **Rollback.** `recorded-elsewhere` is an ordinary hold on a `replannable:false` conflict; 7e86d4a reads it and sends nothing for it. Focus commands send as they did before rework 2.

---

## 51. Confirmed time wins at the write boundary regardless of flags; the scheduled auto-log is an estimate that waits for confirmed time (December 11, 2026, TASK-069)

**Context.** The review of TASK-068 (C-1) and the investigation D:/ChronaSenseResearch/C1_AUTOLOG_INVESTIGATION_20261211.md showed production 7e86d4a writing a 10 h scheduled auto-log block on top of 6 h of server-confirmed manual time of the same activity. The producer (`autoLogDueTemplates`) ran on the first render, before the device had loaded its confirmed entries (a new device, an upgraded device, or a warm restart whose cache missed another device's entry), and the send-time `scheduled-log` reducer checked only the block's own id. TASK-065/066 added a send-time coverage check, but only behind the auto-settle kill switch (`ta3-accounting-flag-no-auto-settle`), with a false "Auto-logged" toast and with capture still happening before hydration.

**Decision.**
- **The send-time check is unconditional.** `prepareAccountingObservation` (`scheduled-log`) applies `scheduledSlotCoveredIn` to R whatever the kill switch says. With auto-settle on, a covered block is archived through the superseded protocol (TASK-065). With the kill switch on, the coordinator keeps it as a retained, replannable conflict ("Keep server version" applies: the server copy is the record); it is never written. If the check cannot run (`TimerCommand` missing) the block waits (`scheduled-coverage-unavailable`), never written blindly.
- **The producer waits for confirmed time loaded in this session.** `scheduledAutoLogReady()`: an account is attached, all four server sources were seen, no `hydrate-accounting` is queued or captured, and a hydrate was applied in the current sync generation (`window._accountingConfirmedSync = owner:generation`, set by `hydrateAccounting` through `markAccountingConfirmedSync`, which only records the fact; the pending-read check runs in the gate). A committed projection from a previous session is not enough: that is the stale cache. The marker carries `_syncGeneration`, which every bind and attach increments, so no reset in storage.js is needed (and storage.js keeps its release token). When the gate is closed the producer does nothing; the hydrate's own completion and the 60 s heartbeat retry it.
- **The producer applies the same rule as the write boundary.** After the gate, `scheduledSlotConfirmedCovered(entry)` runs `scheduledSlotCoveredIn` on this session's confirmed server view (`_accountingRawEntries`, `_accountingRawTimer`), so a slot fully covered by other tracked work is not even captured (this also keeps the kill-switch path free of avoidable retained conflicts).
- **Toast truth.** "Auto-logged · …" is shown only for blocks that are in `entries` after the outcome.
- **Two devices due at once.** Both may seal the same occurrence; the second PATCH loses the race (its key is no longer absent) and used to stay a blocking `original-source-changed` (also at 7e86d4a and TASK-066). Two cases (rework 1, review MF-1):
  - *Automatic.* `recoverAccountingCommand` falls back to `recoverScheduledLog`: a scheduled block that provably never landed (N1/N2/N3) whose occurrence R already holds under another writer (`already-logged-by-another-device`) is settled through the superseded protocol (original read back before the fence, nothing written). This is the common race: the loser re-reads at once after the refused PATCH.
  - *Keep server version.* When the winner's record moved on before the loser re-read it (the user edited or deleted the block on the other device; likely on a flaky phone whose PATCH failed outright, so no inline re-read), landing is `U`, which this release does not settle automatically. The device shows the usual recovery with "Keep server version", and that now settles it under either flag state: `reconcileAccountingServer` treats a sent `scheduled-log` whose own patch is not on R (its fence is confirmed, so it can never land) like a never-sent one **when R holds the occurrence (any record, live, edited or deleted; entries are never removed) or R covers the slot**, and since rework 2 also when the occurrence's key is absent and the slot uncovered (see *Never discarded silently*): the server copy is the record (P4; a scheduled block is an estimate). First the exact original is kept on this device in its own IndexedDB slot and read back byte for byte (`keepServerForScheduledLog`); if that copy cannot be verified nothing is discarded and the command stays `cancelling` (retried on the next drain or reload; the backup-unavailable notice explains it). The block is never written and never duplicated.
  - *Never fenced while it may still land.* "Keep server version" is not offered for a scheduled block that may still be sent (`sealed`, `pending`, or `unknown/write-unconfirmed`); the next drain re-reads it and either sends it or (lost race) offers the button. Under the kill switch `recover` is off, so even the common race waits for "Keep server version" (see limit 5).
  - *Never discarded silently (rework 2, re-review SF-A; supersedes rework 1's "reconcile refuses").* A sent block whose key is absent on R and whose slot R does not cover reaches reconcile only after the user explicitly pressed "Keep server version" and its permanent fence was read back, so it can never land. Rework 1 refused it (`captured-fact-needs-resolution`) and kept it at the queue head forever (limit 6 below). Now it is settled like the cases above: the exact original is archived on this device and read back byte for byte first (if that fails nothing is settled and it is retried), then the server version, which never had the block, is the record. The block is **not confirmed time**: it is not on the server, not in this device's entries or totals, and this device does not re-log it automatically (its event key `scheduled:<id>` stays settled in history). Owner rule: one unresolved action never blocks unrelated work permanently. Only an unresolved key (an alias conflict, `unknown`) still refuses.
    - *What the user is told (corrected in TASK-073, re-review 069c SF-1/SF-2).* The settle itself happens on the first drain after the upgrade **with no toast or status message**. On the earlier build the user's last message was "Your original operation and captured time are retained; this resolution is still unconfirmed", and the status said the original pending operation was retained. The archived original is bytes on this device only: the UI can neither show nor restore it, so "never lost silently" was true of the bytes, not of what the user knew. Through TASK-072 the slot then disappeared without a word. Since TASK-073 (owner decision M2 Q2: uncovered time gets a one-tap "Log this time", never logged automatically), while the server holds no record of that occurrence and the slot is not covered by the C-1 rule (`scheduledSlotConfirmedCovered`), the existing review list shows one row, "Scheduled block · <activity> · <slot> was not logged: you kept the saved version…", with "Log this time" / "Don't log" (`accountingAbandonedScheduledBlock`, decision 55). A slot that is covered, or an occurrence that is on the server (landed, edited or deleted there), shows nothing, as before.

**Invariants.** I1 a block is never written when the send-time read shows its slot covered, independent of any flag. I2 a genuinely uncovered slot is still logged: the gate only defers, within the existing today+yesterday window (the one exception is a block the user explicitly settled with "Keep server version" after its fence; its original is archived on the device, rework 2). I3 idempotent: deterministic id `tpllog_<tpl>_<date>`, event key `scheduled:<id>`, `found` keeps the existing block. I4 existing entries are never edited or deleted; over-counts already on the server are not repaired automatically. No data-format or rules change.

**Known limits, accepted.**
1. *Mixed clients.* A device still on 7e86d4a (an old cached tab, an APK that has not updated) still writes over-counts; a fixed client then keeps that block (its id is `found`). The fix protects only the writes it makes.
2. *Concurrent race.* A manual entry written by another device between the send-time read and the PATCH is not fenced (the PATCH is conditional only on the block's own key); TASK-065's post-write audit records it as `concurrent-coverage`. Same class as two concurrent manual logs.
3. *Blocked hydrate (new with this release; corrected in rework 1, review SF-2).* While a hydrate cannot apply in this session (offline at load, behind a retained non-held conflict, a device that stays offline), no scheduled block is captured. Before TASK-069 such a device captured the due block at first render, kept it queued and sent it later; now it captures nothing until it is online and hydrated. The producer only looks at today and yesterday, so **a slot that no device sees online and hydrated before the end of the next day is never auto-logged** (before, it would have been queued and sent eventually). Accepted trade-off: capturing before the confirmed read is exactly how C-1 over-counted; a missed estimate can be logged by hand ("Log this time" / retro entry), an over-count silently inflated confirmed time. A follow-up could surface "a scheduled slot was not auto-logged" to the user.
4. *Tombstone parity (R6, P3).* The local ≥50 % rule counts a deleted same-activity entry as covering; the server rule does not. With the gate both run on a hydrated view, so they agree in practice.
5. *Kill switch: head of line (review SF-1).* With `ta3-accounting-flag-no-auto-settle=1`, a block found covered at send time (or one that lost a race) is a retained conflict at the queue head: later accounting writes (another auto-log, a manual save) wait behind it and the status reads "saving and editing wait" until the user presses "Keep server version", which settles it (server copy is the record; never written), after which the later writes go. Not settled automatically on purpose: the switch exists to turn every automatic settlement off, and an exception for one command kind would make it an incomplete off switch. Acceptable for an emergency flag; the rollback note says so.
6. *A block fenced on an earlier build (rework 2, re-review SF-A; rewritten).* 247186f, 5aae802 and production 7e86d4a offered "Keep server version" for a scheduled block whose write never reached the server (key absent, slot uncovered; 7e86d4a offers it for any queued head). Pressing it there fenced the command, and reconcile then refused it, so it stayed `cancelling / captured-fact-needs-resolution` at the queue head **permanently** on that device: every later accounting write waited (saving and logging blocked, the next scheduled block never sent), the button stayed visible and did nothing, and only covering the slot from another device cleared it. Production devices may already be in this state. On this build that command settles on the first drain after the upgrade (archive first, as above). Cost, accepted: that block's time is not logged automatically; the user explicitly chose the server version, a scheduled block is an estimate (P4), and the exact original stays in the on-device archive. If the time was really worked, the user logs it with the review row's "Log this time" (TASK-073; before that release there was no notice and it had to be logged by hand). Another device still due for the same slot may log it with its own producer, as before; the row then disappears because the slot is covered. N-2 (re-review 069c): 7e86d4a's button cancels `queue[0]` at the second tap without naming the head, so in a narrow window (the head changes between the two taps without a re-render) the fenced command may not be the one the user saw; on this build such a fenced scheduled block also settles as abandoned (and gets the review row if its slot is uncovered) instead of staying jammed. A never-sent scheduled block (no proposal) was already discarded by an explicit Keep server version on every build and gets no row. Test: `c1-scheduled-autolog-coverage.spec.js` "TASK-069 rework 2 (SF-A)", producing the stuck state on 5aae802, 247186f and 7e86d4a.
7. *A block the server keeps refusing for a non-race reason (re-review SF-B).* If the server refuses a scheduled block's write every time for a reason other than a lost race (for example a permanent 403), the command stays `unknown/write-unconfirmed`, "Keep server version" is hidden (it may still land) and saving waits indefinitely. Same dead end as earlier builds, not worse: there the button was offered but led to the limit-6 dead end. Pre-existing class (any command the server refuses forever); no rule in `firebase.rules.json` refuses a valid scheduled block for its content, so the realistic causes are auth or account problems where nothing else saves either. Not changed here: a cheap exit would itself need a fence write, which such a refusal usually blocks too.

**Rollback.** Code only (index.html). Rolling back to TASK-066 keeps a flag-gated send-time check and early capture; rolling back to 7e86d4a brings C-1 back. Until this ships, do not set the kill switch on a build with TASK-065/066. Setting the kill switch on this build keeps C-1 fixed (the send-time check is unconditional) but turns off automatic settlement: a covered or race-lost scheduled block then holds later writes until the user presses "Keep server version" (limit 5); tell users that before flipping it. A rollback to 247186f (pre-rework) brings back the MF-1 jam (a race-lost block overtaken by an edit or delete, which "Keep server version" cannot settle). A rollback to b81a1e8 (rework 1) brings back the limit-6 dead end for a device that carries a block fenced on an earlier build; a block this build already settled stays settled (it is history, and its archived original is kept).

---

## 52. Away logs from the unlogged task start; "Same as last" refuses an empty window and reads a midnight crossing into the past (December 11, 2026, TASK-070)

**Context.** Two pre-existing defects (also on production 7e86d4a) reported by the TASK-066 re-reviews (D:/ChronaSenseQualificationEvidence/20261210-rereview-066b and 20261211-rereview-066c, "P1"/"P2"; #50 limit 3).
- *P1.* A ping logs nothing: it confirms presence and moves `blockStartTime` (and the ping clock) to the ping; `taskStartTime` stays at the start of the unlogged part of the task. Stop, Switch, Break and Quick Save log from `taskStartTime || blockStartTime`. `startAway` logged from `blockStartTime`, so Start 0, ping 30, Away 50 left only `[30,50]` on the server: `[0,30]` was lost with a correct clock (an Away at the ping instant logged nothing at all). Not a double-count risk: nothing else had logged `[0,30]`.
- *P2.* `resetRetroBar` (run on every render) fills the quick-retro bar with the last entry's end clamped to now, and now. When the newest entry ends later than now (a retro "Meeting 04:55–05:35" typed at 04:51), or right after any log ending now, start = end. `quickLogSameAsLast` read end <= start as a midnight crossing and added 24 h ("Logged · Standup · 24h"). The same reading put a genuine crossing pressed after midnight (last entry 23:30, pressed 00:15) into the future: tonight 23:30 to tomorrow 00:15.

**Decision.**
- **Away logs from `draft.taskStartTime || draft.blockStartTime`**, the same anchor as every other path that ends a running block. *Corrected by the TASK-070 review (SF-2):* this is the same anchor as Stop; partial logs that did not advance the cursor (the full log form, a common log, Same as last and retro logs while running) overlapped Away exactly as they overlapped Stop. TASK-071 (#53) makes every path that logs part of the running session advance `taskStartTime`, so the Away block never repeats logged time. The TASK-066 guard is unchanged: Away is still refused when the clock is behind the block start, the ping or the newest entry of the session; it never writes an entry ending at or before its start.
- **"Same as last" refuses an empty window**: no entry, no timer start, and a toast that says why ("your last entry ends at 5:35 AM, so there is no time before now to log", or "HH:MM–HH:MM is an empty time window"). When the window is empty because this device's clock is behind the last timer entry (the running floor or the TASK-066 idle floor, which counts timer-written entries only), the TASK-066 clock refusal and its message apply instead: the cause is the clock, not the entry. Alternatives rejected: starting the timer at the future entry's end (a timer cannot start in the future); starting the timer now without logging (with a future-ending entry, that later double-counts the overlap); logging the default last 30 minutes (it invents time the user did not choose).
- **A crossing (end before start) is read so the window does not end later than now when it can**: the end moves to the next day only if that is not in the future (an earlier day's view), otherwise the start moves to the previous day (pressed after midnight, the window is last night). The button is shown only on today's view and promises "log last … + start", so a past window is the intended reading. Length is always above 0 and below 24 h. The window is computed by a pure function (`sameAsLastWindow`) before anything is captured, so it behaves the same offline.

**Known limits.**
1. *Mixed clients (P1).* The device that presses Away decides. An Away pressed on a build without this change (7e86d4a, or the TASK-065/066/069 candidate 9633129) still drops `[task start, ping]`. An Away pressed on this build is correct whichever build started or pinged the session (both builds write `taskStartTime` into the timer state; tested with 7e86d4a). No data format, rules or schema change.
2. *Same as last with a typed window that ends after now* still logged it as typed and started the timer, so the two could overlap. Fixed by TASK-071 (#53): refused.
3. *Not fixed here; reproduced by the TASK-070 review (R1–R6) on 01f9a02, 9633129 and 7e86d4a; fixed by TASK-071 (#53).* The quick-retro **Log** button (`quickRetroLog`) read an empty bar window the same way: right after any Stop ("09:30–09:30") it logged 24 h ending tomorrow (R5), and after a future-ending entry 24 h over that entry (R6). The full log form (`saveEntry`) logged `[blockStartTime, now]` without advancing `taskStartTime`, so a later Stop, Switch, Break or Away logged that span again (R2, R4: a double count on every build). This change made one sequence worse: save, ping, then Away went from a 10-minute **loss** to a 20-minute **double count** (R1: `[0,20]` + `[0,50]`), because Away now uses the anchor Stop uses. A duplicate can be corrected and lost time cannot, so 070 shipped with TASK-071 as its follow-up.

**Rollback.** Code only (index.html, root and www/). A rollback brings both defects back; entries already written stay as they are.

---

## 53. Every partial log while a timer runs moves the session's cursor; an explicit window is cut out of the running session; the quick-retro Log button reads its window like Same as last (December 11, 2026, TASK-071)

**Context.** The TASK-070 review (D:/ChronaSenseQualificationEvidence/20261212-review-070, SF-1, item 3) reproduced two pre-existing defects on 01f9a02, 9633129 and 7e86d4a.
- *Partial logs.* A running session has one cursor, `taskStartTime`: the start of its unlogged time. Stop, Away (after 070), Switch, Break and entering Focus log `[taskStartTime || blockStartTime, now]`. Quick Save, Switch, Break and the automatic log advance it. The full log form (`saveEntry`, PC key `l`) logged `[blockStartTime, now]` and left the cursor alone; a common log, "Same as last" while running and the retro logs left it alone too. So a later session log repeated confirmed time (R2 save 20, Stop 50 gave `[0,20]` + `[0,50]`), and a ping before the form save dropped `[task start, ping]` from the form's own entry (R3).
- *Quick-retro Log.* `quickRetroLog` added 24 h whenever end <= start. Right after any Stop the bar reads "now–now", so one tap logged 24 h ending tomorrow (R5); after an entry ending in the future it logged 24 h over it (R6).

**Decision.**
- **What counts as part of the running session.** A log whose window is implicitly "the running block up to now" is part of the session: the full log form. An explicit window (typed or chosen: quick retro, Log past block, Same as last, a common log of the last N minutes) is part of the session exactly when it reaches past the cursor (`tsEnd > taskStartTime`). A window that ends at or before the cursor is independent (time before the session, or already saved by it) and is logged as before; the cursor does not move.
- **The full log form is a Quick Save with the form's details** (`_doQuickSave(activity, energy, details)`): it logs from `taskStartTime || blockStartTime` and moves `taskStartTime` and `blockStartTime` to now in the same command, with Quick Save's guards (this device must own the timer; a clock behind the session's recorded time is refused before anything is captured), its conflict handling and its Undo (the cursor is rewound). It never extends the previous entry (that would drop its note). During a Break it logs nothing and says so (it used to log over the Break); the old `switchingTask` branch is dead code and kept as it was.
- **An explicit window that reaches past the cursor is cut out of the session** (`draftCarveRunningSession`), in the same command as the window's entry: the session's task is logged for `[cursor, window start]` when the window starts after the cursor (an exact interval with the activity and energy Stop would have used), and the cursor moves to the window's end; `blockStartTime` moves only forward (a later ping stays), and the ping schedule is unchanged. The session's next log then starts after the window: nothing is logged twice and nothing is dropped. One Undo removes the window's entry and the cut entry and rewinds the cursor (`timerCursor.blockThrough`; an older build that reads it simply does not rewind, as for any cursor it cannot prove).
- **Refused, nothing captured**, when such a window ends after now (the session would log that time again later; that includes a window entirely in the future while a timer runs), when another device runs the timer (only the owner moves the cursor: take over first, as for Quick Save, Switch and Away), and when this device's clock is behind the session's recorded time (TASK-066). Same as last with nothing running refuses a window that ends after now too, because the timer it starts now would cover it (#52 limit 2).
- **The quick-retro Log button reads a two-time window with `sameAsLastWindow`**: equal times are an empty window and log nothing, with the Same as last refusal and its TASK-066 clock check (`refuseEmptyRetroWindow`); a crossing is read so that it does not end later than now when it can (pressed after midnight it is last night; typed during the day, "23:00–01:00" is last night, not tonight into tomorrow). Genuine crossings still split at midnight. The start-only and blank cases are unchanged.
- **Messages.** With a timer already running, the empty-window refusal says "Nothing logged: …" (it said "…and no timer started", review N3), and a successful Same as last no longer says "timer started". A cut adds "· <task> logged until HH:MM" to the log toast.

**Alternatives rejected.** Advancing the cursor to the window's end without logging `[cursor, window start]` (drops that time). Leaving the cursor and relying on the timeline's display clipping (totals and exports still count both). Letting a non-owner device move the cursor through the server (the owner may have commands in flight on the old cursor; Quick Save already requires a takeover). Clipping a future-ending window to now (silently changes what the user typed).

**Known limits.**
1. *An edit of an existing entry* (Log past block in edit mode, a merged edit) changes confirmed time deliberately and is not cut: moving an entry into the running session's unlogged time can still overlap the session's next log.
2. *Away, Break and Focus spans* have their own anchors (`awayStartTime`, `breakStartTs`, the Focus phase start). A retro window typed into a running Away, Break or Focus phase is not cut (as before).
3. *Minute precision.* The bar holds minutes, so a window typed up to "now" can end up to 59 s before the instant it was pressed; the cursor is the window's end, so those seconds stay with the session (nothing is lost).
4. *Mixed clients.* The device that logs decides: the form or a window used on 01f9a02 or earlier still repeats or drops time as before. No data format, rules or schema change; the timer fields written are the ones Quick Save writes.
5. *The Log past block modal* still reads its own window with `+24 h` when end <= start (typed or right after a Stop, "now–now"), the same defect class as R5 for that modal. While a timer runs such a window ends after now and is refused; with nothing running it is not fixed here (reported, not recorded as a task). **Fixed by TASK-072 (#54).**

*Addendum (TASK-072, #54).* "One Undo removes the window's entry and the cut entry and rewinds the cursor" holds only while the cursor can be rewound. The TASK-071 review (SF-1) found that when it could not (a ping since, or a Stop in the same minute), the Undo still removed the cut entry and that time was lost. #54 makes the Undo rewind past a ping and refuses it otherwise.

**Rollback.** Code only (index.html, root and www/). A rollback brings both defects back; entries already written stay as they are.

---

## 54. An Undo of a save or a cut window returns its time to the session or is refused; Log past block reads its window like the quick-retro bar (December 12, 2026, TASK-072)

**Context.** The TASK-071 review (D:/ChronaSenseQualificationEvidence/20261212-review-071) found:
- *SF-1.* An Undo of a cut window, or of a Quick Save (production 7e86d4a too), removed its entries even when the session's cursor could not be rewound. `undoCursorTarget` required the block start to be the one the action set, so a ping since the action (it moves only `blockStartTime`) made the rewind impossible: P1 lost `[0,20]`, and Quick Save lost `[0,20]` (P1b). A Stop in the same minute logs no entry, so the Undo slot still held the action: P13 lost `[0,30]`. The slot survives a reload, and the toast's 5.2 s is not the only way to reach it, so a later ping is a realistic order.
- *SF-2.* The plain Log past block form added 24 h when end <= start. It opens on the last end → now, so `l` + Save right after a Stop logged 24 h ending tomorrow (#53 limit 5).
- *SF-3.* A running timer with no owning device got the "another device, take over" refusal, but the takeover answers that this device already owns the timer.
- *N1, N3.* The cut entry's plan flag depended on its energy, while Stop always writes on plan. A reversed typo ("11:00–09:00" at 10:00) was read as 22 h.

**Decision.**
- **Undo returns the action's time to the session, or does nothing.** An action that moved the session cursor records `timerCursor` (Quick Save, the log form, a cut window).
  - *Rewind.* The Undo rewinds `taskStartTime` when the same session still runs on this device from the cursor the action set: running, owned by this account and device, same task and session, `taskStartTime` unchanged. The block start may have moved forward since. Only a ping does that while the cursor, task and session stay (every other writer of `blockStartTime` also moves `taskStartTime`, stops the timer or changes the owner). A ping logs nothing, so the block start stays where the ping put it, and the session's next log covers the action's time again: exactly once.
  - *Server side.* The coordinator's Undo receipt check accepted only an identical server timer. It now also accepts one changed only by pings since the action: `TimerCommand.sameSession` (owner, device, task, session and task start equal; only ping fields differ), with the block start and the revision forward (`accountingUndoTimerPingedSince`). Without the timer module it stays exact. The send-time `timerBefore` check is unchanged.
  - *Refuse.* Otherwise the session has moved on: a Stop (even one that logged nothing), Switch, Away, Break, Focus, a takeover, or another session. Removing the entries would lose that time, so the Undo is refused before anything is staged ("Undo did not run: your timer has moved on since this was logged…"). The entries stay; the user can still edit or delete them deliberately. An Undo that moved no cursor (an independent window, a delete) is unchanged.
- **Log past block (a new block in the plain form, today) reads its window with `sameAsLastWindow`**, like the quick-retro bar and Same as last:
  - equal times log nothing (`refuseEmptyRetroWindow`, with the form's own wording);
  - a crossing is read so that it does not end later than now when it can;
  - the form opens on now → now when the last entry ends later than now, so it gets that refusal's reason.
  - A new block prefilled from a gap or a template slot, and every edit, stays anchored to its start day (`+24 h` when end < start). A template's overnight slot is tonight, not last night. Equal times are refused there too, for new blocks, and since TASK-073 for edits (decision 55).
- **A reversed window over 16 h is refused** (`RETRO_CROSSING_MAX_MS`, `refuseLongRetroCrossing`) in the form, the bar and Same as last. End before start is a crossing or a typo; real overnight blocks (sleep, a night shift) stay well under 16 h, while a typo with the end shortly before the start reads as 16–24 h. A genuine longer stretch is logged in two parts.
- **A running timer with no owning device** is not cut. Accounting never proves such a timer (`timer-source-unproven`, `validateAccountingFrame`), and every start, takeover and resume records an owner. The refusal now says "Save or stop the timer first, then log this time": Save and Stop treat it as this device's timer, and nothing is written. Accepting it as this device's timer, as Quick Save's guard does, would move a cursor whose owner is unproven.
- **The cut entry is on plan**, like the Stop it stands in for.

**Alternatives rejected.**
- Keeping the cut entry and removing only the window: Quick Save has no cut entry, and the window's span would still drop out of a session that tracked it.
- Re-creating a session entry over the action's span when the cursor cannot be rewound: Undo would then invent a relabel nobody asked for.
- Refusing every Undo after a ping: safe, but it blocks the common "ping landed, then Undo" order for no accounting reason.
- Relaxing the receipt check to any same-owner timer: not proven time-neutral.

**Known limits.**
1. An Undo of a Stop's or Switch's own log still removes that block, as on every build. That is an explicit undo of a logged block whose session has ended; it is unchanged here.
2. The 16 h threshold is a heuristic, and a reversed typo shorter than 16 h is still read as a crossing.
3. Mixed clients: an older client still undoes the old way until it updates. No data format, rules or schema change.

**Rollback.** Code only (index.html, root and www/). A rollback brings back the Undo loss and the modal's 24 h reading. Entries already written stay as they are.

## 55. An edit never reads equal times as 24 h; an Undo the server would hold is refused on the device first; an abandoned scheduled block's uncovered slot is offered once (December 12, 2026, TASK-073)

**Context.** Follow-ups from the independent reviews of TASK-072 (20261212-review-072 N-A, N-D) and TASK-069 rework 2 (20261212-rereview-069c SF-1, SF-2):
- *Edit to equal times.* `saveRetroEntry` refused equal times only for new blocks (decision 54). An edit to, say, 09:30–09:30 kept the edit's `+24 h` midnight reading and saved a 24 h block ending the next day.
- *Takeover, take back, Undo.* The phone cuts a window, the PC takes the timer over, the phone takes it back, the phone presses Undo. Owner, task, session and cursor are all back, so `undoCursorTarget` passed and the Undo was sent. The server timer carried the two takeovers, so the coordinator held it ("Not applied: another device changed this first. It is kept for review."). Nothing was lost, but the user was left with a review item instead of the clean refusal.
- *Abandoned scheduled block.* See decision 51, *What the user is told*.

**Decision.**
- **Edits refuse equal start and end times** (single entry, merged block, an untracked block opened as a fresh log): "Not saved: 09:30–09:30 is an empty time window. Set a start and an end time, or delete the entry instead." Nothing is changed and the form stays open. End before start is still a midnight crossing from the entry's own day, so a genuine overnight edit works as before.
- **An Undo is refused on the device when the server would hold it.** `requestAcknowledgedUndo` runs the coordinator's own Undo receipt check (`accountingUndoTimerPingedSince`: identical, or the same session changed only by pings) against the server timer this device last heard (`_accountingRawTimer`) before it stages anything (`undoServerTimerMovedOn`). If that check would fail, the Undo gets the decision 54 refusal ("Undo did not run: your timer has moved on…"): no queue item, nothing written, the entries stay. The send-time checks are unchanged; this only moves a certain conflict forward to the press. An action taken after the take back has its own receipt, so its Undo is exact.
- **An abandoned scheduled block's uncovered slot gets the review row.** Chosen option: the review list row, not a toast. It is index.html only and read only: `accountingReviewItems` reads the settled history record (`scheduled-log`, `fenced-reconciled`, resolution `keep-server`, authority `permanent-operation-fence`); no coordinator, envelope or history field changes. "Log this time" is the existing `logAccountingKept` path, which logs only the gaps no session covers and is re-checked against the server at send time (`prepareKeptLog`). "Don't log" is the existing per-account dismissal. The row is listed while the server holds no record of the occurrence and the slot is not covered under the C-1 rule (the same `scheduledSlotCoveredIn` the producer uses): logging the time covers it, and another device logging the slot covers it too. A record with a resolution is never cut by the history archive, so the row survives a reload until the owner acts.

**Alternatives rejected.**
- A one-time toast at settle time: it is shown once, may be missed (the settle runs in the background drain after the upgrade), and offers no one-tap log, while M2 Q2 asks for one.
- A receipt or evidence field on the keep-server history record: it would change the coordinator and the envelope (red zone) for information the page can already derive from the record and the server copy.
- Logging the slot automatically: against M2 Q2 and P4 (a scheduled block is an estimate; the user explicitly kept the server version).
- Recording a takeover marker or the revision in `timerCursor`: the receipt already carries the action's exact server timer, and running the coordinator's own check keeps the two decisions identical.

**Known limits.**
1. The device check uses the server timer this device last heard. If another device changed the timer and this device has not heard it yet, the Undo is still sent and the coordinator holds it, as before. Nothing is lost either way.
2. The row offers the slot's uncovered gaps, not the block as scheduled: time another session covers is not offered again (no double count).
3. A never-sent scheduled block discarded by Keep server version on an earlier build gets no row (decision 51 limit 6).
4. The row can also appear **later** for a block that was settled because its slot was *covered*, not only for one fenced on an earlier build. `scheduledLogOvertaken` settles a sent block with Keep server version whenever its occurrence key is absent on the server, covered or not, so the record is the same `fenced-reconciled` / `keep-server` / `permanent-operation-fence` the row reads. If the covering entry is deleted afterwards, the slot is uncovered and the occurrence is still absent, so the row is listed then (20261213-review-073 N-2, confirmed by reading `scheduledLogOvertaken` against `accountingAbandonedScheduledBlock`). This follows the stated rule (no server record, slot uncovered now) and the row's text stays true.

**release-rc2 amendment (20261213-review-073 SF-1, SF-2).**
- *Two devices press "Log this time" for the same slot.* Both build the same entry id (the gap's end). `prepareKeptLog` used to leave every entry with that id out of the send-time coverage, so the second device sent anyway, its record CAS was refused, and it stayed `unknown / original-source-changed` ("saving and editing wait") until Keep server version. Now an entry under that id counts as coverage unless its `_csWrite` names this command (its own write). The second device settles through the superseded protocol with "Another device already logged that time; nothing was logged twice." When both commands were sealed before either landed, the refused one is recovered the same way (`recoverKeptLog` in the coordinator's `recover`: its own write provably never landed, N1/N2/N3, and the server now covers its time). Nothing is written twice and nothing is lost. *Corrected by TASK-079 (20261213-review-rc2 SF-B):* the original wording said "saving never waits" and that every command already stuck this way settles after the upgrade. That holds only for the shapes above (the second device's send-time check, or a refused send whose own write provably never landed while the winner's entry is unchanged). It did not hold for:
  - *the winner edited its entry before this device re-read* (landing proof `U`, not N3): the command stayed `unknown`, saving waited, and Keep server version threw `captured-time-needs-resolution` (SF-A, identical on production 3428f52). TASK-079 settles it when the server covers its whole span (decision 59);
  - *the ordered shape held on the pre-fix build* (`conflict / edit-source-changed` with a hold): rc2 does not clear it; it stays one review row ("not applied: the entry changed on another device"), which does not block saving (20261213-review-rc2 N-2);
  - *the winner's entry was deleted* (a same-id tombstone): not coverage, so the command is not settled automatically and stays on the manual path (also after TASK-079);
  - *on release-rc1 itself* the scheduled row does not exist, so an rc1-era stuck command can only come from MF6 kept rows with the same gap.
- *Energy.* "Log this time" for a scheduled block still uses the last entry of the same activity when there is one. With none, it uses the block's own (template) energy instead of `deep`.

**Rollback.** Code only (index.html, root and www/). A rollback brings back the 24 h edit reading, the held Undo after a take back, and the silent settle. No data format, rules or schema change.

## 56. Execution Review Log data model: one approved review per waking day, outside the room, facts apart from AI, history by stable task key (December 13, 2026, TASK-074)

**Context.** The owner's 2026-12-13 objective ("Durable Execution and Continuous Improvement System") needs approved daily execution reviews that ChatGPT or Claude can save and read back across devices, AI accounts and conversations. The Phase 1 audit (D:/ChronaSenseResearch/EXECUTION_REVIEW_LOG_AUDIT_20261213.md) found no such store:
- the app Day Review (`rooms/uid_<uid>/reviews/<date>`) is free text, last-writer-wins, downloaded whole at every app start, and not readable by MCP;
- task identity survives a move (same itemId), but a carry-over makes a new id that points back with `carriedFromId`;
- the server's "today" is already D+1 at 00:30 Manila.

TASK-074 fixes the data model in one pure, shared module (`execution-review-model.js`, mirrored to `functions/shared/`). TASK-075 to TASK-078 build the rules, Functions, Worker and acceptance on top of it.

**Decision.**
- **Placement.** The data lives at top-level `uid_<uid>/executionReviews/`, never inside `rooms/uid_<uid>`. Three reasons:
  - the completion Function reads and PUTs the whole room;
  - the app attaches whole-collection room listeners at startup;
  - so keeping the data outside the room keeps both costs at zero by construction.

  The node holds `days/<date>` (head), `summaries/<date>`, immutable `revisions/<date>/r<n>`, `taskIndex/<taskKey>/<date>` and `seriesIndex/<seriesKey>/<date>/<taskKey>`. One multi-path PATCH (`buildReviewPatch`) writes all of them, including null for a task or series that a correction dropped.
- **Keyed by waking day.** The date is always explicit and is never defaulted to "today". It must not be in the future in the account zone, and at most 400 days old. Day D runs from the wake that starts it to the sleep that ends it:
  - wake on D;
  - bedtime in [D 12:00, D+2 00:00), so 01:20 on D+1 belongs to D, and, when the wake is known, after it and at most 24 h after it (Rework 1, orchestrator default; the owner may override). A bedtime on the evening of D+1 is the next waking day's, so it is refused with `bedtime-too-long-after-wake`. Without a wake, only the window applies;
  - instants are ISO-8601 with an offset, and are checked in any IANA zone.
- **Facts apart from AI.** `facts` holds only what the user approved:
  - statuses;
  - verbatim reasons, which are refused rather than rewritten or truncated;
  - user-confirmed root causes, actions and the reflection.

  `ai` holds the summary, the per-task interpretations with suggested causes, and the recommendations. A key from the wrong side is refused with its own reason, as are server fields sent as input.
- **Vocabularies.**
  - Status: `completed | partial | missed | intentionally_deferred | canceled | unknown`.
  - Root causes v1: the owner's list plus `other_unknown` with an optional label. Causes are multi-valued and optional.

  Writers validate against the version they know; readers tolerate future values.
- **Never infer missed.**
  - An unreviewed plan item is listed only in `coverage.unreviewedItemIds`.
  - **Bulk unknown (Rework 1, orchestrator default; the owner may override).** At most 30 tasks are detailed, but a day can hold more active plan items. The optional `facts.unknownItemIds` lets the user mark the remaining items "unknown" in one compact list:
    - at most 120 ids, unique, none also detailed;
    - each must be an active item of that plan day (`NOT_FOUND unknown-item-not-active` otherwise);
    - each counts as reviewed with status unknown for coverage and in the summary's `counts.unknown`, so a day with more than 30 items can be `complete`. It is never counted as missed, and never disagrees with the plan's checkbox;
    - the list is user content, so it is hashed and round-trips the wire ([] survives through `emptyLists`);
    - a main priority marked unknown this way must say `unknown`.

    Bulk-unknown items have no snapshot and no task key, so they make no task-history entry. The byte caps still bound the whole review.
  - `reviewState` is computed, never accepted from input: `complete` needs the user's `completeness:"complete"` **and** no unreviewed item; otherwise the state is `incomplete`. No record means `missing`.
  - A range read names missing days and never gives them zero counts.
- **Explicit unknown.** Every unreported field is null, and [] means "explicitly none". RTDB prunes both, so the wire form stores `emptyLists` and `normalizeWire` restores the exact record. The content hash verifies after readback.
- **Identity.**
  - Task key: `tk1_<sha256(root)>`, where root is `carriedFromId || itemId` with every carry wrapper removed. `ocarry1|…|<id>` and nested legacy `carry:<date>:<id>` ids resolve themselves.
  - **Rework 1.** Every app carry path sets `carriedFromId` to the *immediate* source id, so a legacy chain nests one `carry:<date>:` (17 characters) per hop. Unwrapping therefore runs to a fixed point. There is no depth cap that could split one task into two keys. It terminates because each step strictly shortens the string, and it is linear.
  - **Rework 1.** A carry id may be up to `LIMITS.chainedItemId` = 1024 characters. That is at least 48 hops with a 200-character root, and about 58 with the app's ids. Its root, and any non-carry id, stays at most `LIMITS.itemId` = 200. Past that, the occurrence is refused typed (`item-id`); it is never re-keyed.
  - Occurrence: plan store + target + itemId on its plan day, which must be the review date.
  - Optional user-approved `seriesKey` slug for a habit that is planned as a fresh item each day.
  - The plan item is copied into the review as a snapshot, so later edits, moves and deletes never change the review.
- **Revisions and idempotency.**
  - Token: `err1:<n>:<sha256 of the canonical approved content>`, RFC 8785, the backend's canonicalizer.
  - **Rework 1.** The hashed content includes the waking-day `date` and the account `timezone` alongside facts, ai and approval:
    - the date binds a token to its day, so identical content on two days never shares a token;
    - the zone fixes what the date and the derived local times mean, so a resend under another zone is a different review (CONFLICT, or a correction), not a silent `unchanged` that keeps the old zone.
  - **Rework 1.** Each head stores `rootCauseVocabularyVersion` (server field), so a later reader knows which vocabulary a record was validated against.
  - Save: refused with CONFLICT `review-exists` when a different head exists; returns `unchanged` when the content is identical.
  - Correction: a whole-day replacement fenced by `expectedRevision`, with a required correction note.
  - Identical content returns `unchanged`, even when the token is stale (a retried correction that already applied).
  - At most 20 revisions a day. Only the head counts.
- **Bounds.** Refused whole with DOMAIN_LIMIT, never truncated:
  - submitted review ≤ 30 KiB canonical, so a 30-task batch fits the backend's 64 KiB body;
  - head ≤ 48 KiB;
  - 30 tasks, 20 unplanned items, 31-day ranges, 30 history entries.
- **Errors.** `ExecutionReviewError` uses Action API codes (INVALID_INPUT, DOMAIN_LIMIT, NOT_FOUND, CONFLICT, STALE_REVISION), a kebab-case `reason` and `details.field`. The message never contains user text. A caller-supplied unknown key is echoed into `details.field` as at most 64 characters plus its length (Rework 1), so an error never carries unbounded user text.

**Alternatives rejected.**
- Extending the app Day Review: it is last-writer-wins, inside the room (so it costs startup and completion traffic), and holds no task outcomes.
- Storing reviews in Obsidian or Life Ledger: that duplicates raw records, against the owner's source-of-truth division.
- Keying task history by itemId alone: a carry-over would split one task's history.
- Inferring "missed" for unchecked items: the owner forbids it, and Intelligence V1 already treats elapsed time as unknown.
- Truncating over-long text: it would silently change what the user approved.

**Known limits.**
1. A head can still be refused for size after the plan snapshots are added, at the extreme: 30 tasks, a near-cap review, and 300-character app titles.
2. The task index keeps `rootCauses` [] and null alike, because it is a projection. The day head keeps them exact.
3. The owner asked for a "scheduled outcome" per task, but plan items have no such field. It is a user-confirmed fact (`facts.tasks[].scheduledOutcome`), not part of the snapshot.
4. `plan-tomorrow-model.js` `validPlanDate` throws for an impossible month (2026-13-01). So does `personal-day-boundary-model.js` `parseOperationalDayId` for an impossible month or day (`odv1:…:2026-13-01`, `-00-10`, `-12-32`). The model guards both locally, so each is a typed `target-id` / `date` refusal. The shared helpers are unchanged, and this is reported.
5. Without a known wake, a bedtime on the evening of D+1 still fits D's window. A planned bedtime with `dayOffset: 1` is not bounded against the wake either.

**Rollback.** Code only. The module is unused until TASK-076, ships in no served file, and changes no rules or stored data.

## 57. Execution Review Log rules: owner-only read, writes only by the date-bound execution_review token, the rules are the revision compare-and-set (December 13, 2026, TASK-075)

**Context.** TASK-074 (#56) fixed the record and the ONE multi-path PATCH (`buildReviewPatch`) that writes a revision under top-level `uid_<uid>/executionReviews/`. The backend writes over REST, and a REST PATCH has no If-Match, so nothing else stops two writers that both computed revision n+1 from both landing, or a writer from rewriting history in place. The audit (§4.3, §4.7, §12) asks the rules to be that guard, or the builder to stop and propose an ETag fallback if they cannot express it.

**Decision.** A new `$userNode` child `executionReviews`, generated by `scripts/firebase-rules-builder.mjs` from 18 named predicates, each killed by its own mutant on the emulator (`firebase-rules-mutation.test.js`). The linked-revision predicate IS expressible: RTDB judges every path of a multi-path update against the merged new state, so the stop condition did not trigger and no ETag fallback is needed.
- **Read** (`reviewOwnerRead`): `auth != null && $userNode === 'uid_' + auth.uid`, either token type (**amended by #68**: the ordinary token only). No partner or household branch; no other read grant anywhere below.
- **Write authority** on every record: `reviewOwnerWrite` (the owner's node only), `reviewActionKind` (`chronasenseActionId != null` and `chronasenseActionKind === 'execution_review'`), `reviewTargetBinding` (`$date === chronasenseActionTarget`: one token, one waking day, like plan_create's target), `reviewActionIdBinding` (the head's and copy's `provenance.actionId` = the token's action id, so stored history names the receipt-backed action that wrote it), `reviewOneRevisionPerAction` (when a head exists, its stored `provenance.actionId` must differ from the token's: a token cannot write two consecutive revisions, so a replayed or leaked token cannot burn a day's remaining revisions back to back; TASK-075 rework MF-2; wording corrected in TASK-078 per re-review NIT-1, see known limit 6). The app's ordinary token reads but never writes. The review token writes nothing else: every other path already requires an ordinary token or another kind.
- **Revision CAS.**
  - `reviewRevisionNext`: head `revision === (data.exists() ? data.revision + 1 : 1)`, `createdAt` kept, and the correction names exactly the previous revision and token (absent at r1).
  - `reviewRevisionLinked`: the head cannot advance without `revisions/<d>/r<n>` in the same update with the same revision token and content hash. `reviewRevisionBinding`: a copy is only ever the new head's own revision (key `r<n>`). `reviewRevisionCreateOnly`: a copy is never overwritten.
  - `reviewSummaryLinked` / `reviewSummaryBinding`: head and summary carry the same revision token, and a summary is written only in the update that advances the head.
  - `reviewIndexLinked` / `reviewSeriesLinked`: a task or series index entry (or its null) is written only in the update that advances the head, at the head's new revision.
  - `reviewNoDelete`: nothing under days, summaries or revisions is ever deleted (D4: no erasure in P0). Index entries may be nulled, only with a head advance.
  - `reviewDateKey`: `$date` is a real calendar date (02-29 only in a Gregorian leap year) and equals the record's `date`.
  No `.write` on the node or on any collection, so a parent overwrite is never granted and each path is judged at its own record.
- **Shapes** (`reviewClosedShape`, `reviewSizeBound`): the head and its immutable revision copy have the same shape (TASK-075 rework MF-1: the copy is the durable history, so it must not hold a key or a size the model could not produce). Every object of the head and the copy is a closed key set with the model's required fields and types; text lengths and list counts are the model's LIMITS (lists are bounded through the "0".."n-1" index keys RTDB stores arrays under: digits only, no leading zero, below the cap). Where the model has no count cap (coverage id lists) the rules cap at 1,000; root-cause lists at 20 (the vocabulary is additive). The head's revision token must be exactly `err1:<revision>:<contentHash>`, revision ≤ 20, `reviewState` ∈ incomplete/complete, and it carries `rootCauseVocabularyVersion` (integer ≥ 1). `facts.unknownItemIds` holds at most 120 ids; every plan item id is bounded at the model's `LIMITS.chainedItemId` (1024), because a legacy carry chain nests one prefix per hop (TASK-074 Rework 1).
- **Formats without regexes.** Regexes stay only on the record keys: the head's `$date` (a real calendar date), `taskIndex/$taskKey` (`tk1_` + 43 base64url) and `seriesIndex/$seriesKey` (the slug). Field formats are prefix + exact length (`tk1_` task key 47, `act1_` action id 41, `u1_` unplanned id 39, content hash 43), a lower-case slug without spaces or doubled/edge hyphens, a 5-character time between 00:00 and 23:59, or bounded text. A summary, revision copy or index entry is accepted only beside a head for the same `$date`, so their date keys need no regex of their own. The revision copy is validated with the head's full regex-free shape (the earlier light copy, nested content only as objects, left the permanent history open and unbounded; review 2026-12-13 MF-1).
  Why: the RTDB emulator compiles and keeps every rule per namespace, ~260 KB per `.matches()` regex against ~3 KB per plain predicate, and the browser suites create one namespace per test. With a regex per field (39) and a doubled deep shape the rules cost 23.3 MB per namespace (8.5 MB before), and hosted accounting shard 2/3 (~264 tests) exhausted the ~4 GB emulator heap at test ~167 (run 49034159803, twice). Now 10.0 MB per namespace without the copy's deep shape, about 10.4 MB with it (the deep shape costs only ~0.35 MB once it has no regexes). The model still validates every format exactly before it builds the update, and only the backend holds a review token.
- **Additive only.** Without the new node the generated rules are byte-identical to the released rules 93f0a774… (asserted in firebase-rules.test.js).

**Consequences.**
- TASK-076 must mint the review token with exactly `{ chronasenseActionId: <actionId>, chronasenseActionKind: 'execution_review', chronasenseActionTarget: <date> }` and write `provenance.actionId` = that actionId. A rules denial of the PATCH is the "someone else committed n+1" signal: read back and map to STALE_REVISION (correct) or CONFLICT / unchanged (save).
- The rules hash changes (93f0a774… → 10c7f21f… after the rebase onto TASK-074 Rework 1 → c06c20ce… after the TASK-075 rework). The shipped accounting capability (`accounting-capability.js`, root and www/) pins the exact rules it is paired with (accounting-capability.test.js, the cutover verifier precheck, the packaged release spec), so that constant moves with it. It is never compared at runtime, but it is a served byte: the web and bundle tree pins move too. The audit (§5, §7, AT15) assumed P0 changes no served file; that premise does not hold for the rules task, and this is reported to the Architect. No ?v= cache-token change: the constant has no runtime effect to deliver.
- TASK-076 must never need one token to advance a head twice: it mints one token per actionId and retries an actionId only when its write was not applied (then the head still names the previous action).
- Rules deploy needs explicit owner approval (§6). Deploy the rules from the same commit as the web build carrying the matching `accounting-capability.js` rules pin: `verify-installed-rules precheck`/`verify` read the local checkout's capability, not the live site, and the constant is never compared at runtime, so there is no web-before-rules ordering; the audit's order (rules → Functions → Worker) stands.

**Alternatives rejected.**
- ETag fallback (one `days/<d>` node with embedded revisions): unnecessary, since the linked predicate works; it would also make every head read carry all revisions.
- Ordinary owner-token writes with the same predicates (audit's "not recommended" fallback): lets any app client write history outside the audited, receipt-backed path.
- An unbound review token (no date target): one leaked token could write every day.
- Raising the emulator heap in CI instead of slimming the rules: every later namespace-heavy suite would pay for format checks the model already makes, and local runs would still fail where the heap is smaller.
- Leaving the capability pin unchanged: npm test (accounting-capability.test.js), the verifier precheck and the packaged spec would fail or lie about the pairing.

**Known limits.**
1. Rules cannot prove a revision copy or index entry is byte-equal to the head: they compare revision, token and hash, and hold the copy to the head's closed, bounded shape; the content hash is the model's, recomputed by the backend on readback. Likewise a head advance sent as deep paths (`days/<d>/revision`, `…/contentHash`, … plus a valid copy and summary) can leave earlier content in the head under the new hash; TASK-076's readback must compare content, not only revision and hash, to detect it.
2. Rules cannot check that an index entry's task is in the head's task list (no array search); the backend's one-patch write is the producer.
3. A day with more than 1,000 active plan items would produce a head the rules refuse (coverage list cap); the model has no such cap. Practically unreachable; noted for TASK-076.
4. The rules do not enforce the model's whole-head cap (`LIMITS.headBytes`, 48 KiB): the per-field caps bound a head (and its copy) at roughly 2 MB. Bounded, so accepted.
5. `updatedAt` is checked only as `>= createdAt`, not against the previous revision's `updatedAt`: the model stamps the backend's clock and does not require monotonic time, so a rules check would refuse valid saves under clock skew.
6. `reviewOneRevisionPerAction` compares the token with the CURRENT head only. The rules alone therefore stop one token from writing two consecutive revisions, not from writing r<n> and, after another action's r<n+1>, r<n+2>. The backend closes that gap (TASK-076: a retried action whose revision is not the head is answered from its r<n> copy, or refused by `decideSave`/`decideCorrection`, and never writes again), so one action ID never writes two revisions through the API. A complete rules-side fix (a `chronasenseActionRevision` claim bound to the new revision) would change TASK-076's mint contract and is not warranted for P0 (TASK-075 re-review NIT-1).

**Rollback.** Revert the TASK-075 commits and redeploy the previous rules (the node is inert without a writer); data under the node is retained.

## 58. Execution Review Log API: two commands and three bounded queries on the existing Action API pipeline; the database is the compare-and-set; the app Day Review is echoed read-only (December 13, 2026, TASK-076)

**Context.** TASK-074 (#56) fixed the review model and TASK-075 (#57) the rules for `uid_<uid>/executionReviews`. ChatGPT and Claude need to save, correct and read reviews through the Action API with the same guarantees as `plan_create`: one identity, user-scoped access under the rules, receipts, idempotency and a provable outcome after any failure.

**Decision.**
- **Kinds.** Commands `execution_review_save` and `execution_review_correct` on `/v1/command` under a new scope `chronasense:review.write`. Queries `get_execution_review`, `get_execution_reviews` and `get_task_review_history` on `/v1/query` under `chronasense:read`. The parameter keys are exact. Existing kinds are unchanged. The review commands do not refresh the partner plan snapshot (they change no plan).
- **Order of a write.**
  1. Validate everything the model can check (input, correction note, date in the account zone, content hash) **before** the receipt, so a refused input leaves no receipt.
  2. Claim the receipt `serverActionReceipts/<uid>/<actionId>` with the canonical request hash (planned record `days/<date>`).
  3. Read the head and let the model decide: create, unchanged, correct, or a typed refusal.
  4. Snapshot every reviewed occurrence from the authoritative plan read model. The day's target is resolved from the date alone (calendar after activation, otherwise the legacy or operational day whose boundary starts on that date). Present, tombstoned and relocated items are accepted with their `planState`. An occurrence outside that day's stored plan is `NOT_FOUND`.
  5. Send ONE multi-path PATCH relative to `uid_<uid>/executionReviews` with an ID token whose claims bind `chronasenseActionKind: execution_review`, the action ID and the date. Before sending, the transport checks every path against an allowlist for that date (`days`, `summaries`, `revisions/r1..r20`, `taskIndex`, `seriesIndex`) and checks that the head's provenance names this action.
  6. Read back and verify with `headMatches`.
- **The database is the compare-and-set.** REST PATCH has no ETag precondition. The rules (#57) admit a head only at exactly the previous revision + 1 and only from the action named in its provenance. Of two concurrent writes from the same revision, exactly one commits. The other is refused and reported from the readback: `STALE_REVISION` for a correction, `CONFLICT review-exists` for a save, or `changed: false` if the winner stored identical content.
- **Outcome proof.** A lost response, a transport failure or an unreadable readback is `PENDING_UNKNOWN` (`review-outcome-unknown`). The same action ID retried with a new request ID proves the outcome. If the head is ours, the outcome is applied. If the head has moved on past our revision, the immutable copy `revisions/<date>/r<n>` proves our write. That holds on a retry too: an action whose revision was applied and then superseded by another session before the retry is answered applied, with `supersededBy` naming the current head, never `CONFLICT` / `STALE_REVISION` (TASK-076 review M1); if the revision list cannot be read, the answer stays `PENDING_UNKNOWN`. The retry never writes twice: the backend never re-sends an action whose revision is not the head, and the rules stop a token from writing two consecutive revisions (#57, known limit 6). A retry trusts the revision list only when it is an object holding the `r<n>` copy the rules require for the stored head (or for this action's revision number when a later head exists); a missing, empty, malformed or incomplete list is `PENDING_UNKNOWN`, never a definite refusal (TASK-078, TASK-076 re-review N5).
- **Definitive vs unknown refusals.** A refusal is recorded as a terminal `rejected` receipt only when it is certain: the receipt was claimed in this attempt, or the error is one of NOT_FOUND / CONFLICT / STALE_REVISION / FORBIDDEN / DOMAIN_LIMIT / INVALID_INPUT from the model or the rules. Anything else stays `pending_unknown` so a retry can prove it.
- **A stored head is verified.** A head (or revision copy) is served or built on only after it normalizes and hashes to its own `contentHash`. Anything else is `CONFLICT malformed-review-head` and is never overwritten.
- **Bounded reads.** Every query is one or two requests:
  - an exact child;
  - or a REST key range (`orderBy="$key"`, `startAt`/`endAt`, `limitToLast` ≤ 32).

  Nothing scans a collection, and nothing runs at app startup.
  - Range reads are at most 31 days and name every date. A day without a review is `missing`, never failed.
  - History pages are at most `limit` (≤ 30) entries, newest first, with a `nextBeforeDate` cursor. Series pages are cut at whole dates: a date that would overflow `limit` starts the next page. The one exception is a page's first date when it alone holds more than `limit` entries; it is returned whole so the cursor advances, and it is still at most 30 (one entry per reviewed task).
  - History by `itemId` unwraps carry wrappers. With an exact `target`, it also uses the stored item's `carriedFromId`.
- **Response rule (64 KiB).** The review and its revision list are never cut.
  - If the whole `get_execution_review` body would not fit, the app Day Review echo is replaced by `{state:"omitted", reason:"response-size"}`.
  - If the review plus the requested revision list would not fit, the read is refused whole (`DOMAIN_LIMIT review-response-too-large`) and is retried without the list.
  - A head is capped at 48 KiB, so a review alone always fits. The measured worst case is a capped head with 317 unknown fields, which reads back at about 58.7 KiB.
- **App Day Review (D5).** `rooms/uid_<uid>/reviews/<date>` is echoed read-only with its known fields.
  - It is never merged into the review, never counted and never written.
  - An echo field over 4,000 characters omits the echo rather than cutting it.
  - A failed echo read reports `unavailable` and never fails the review read.
- **Privacy.** Logs, receipts and error details carry codes, IDs, counts and tokens only, never review text.
- **Zone (TASK-074 re-review N-a).** The review's zone is the account record's (`rooms/uid_<uid>/settings/timezone`), never a request value, and is spelled canonically (`Intl.DateTimeFormat().resolvedOptions().timeZone`) before the model stores and hashes it. So `asia/manila` and `Asia/Manila` are the same review: a retry is `unchanged`, never CONFLICT. Aliases that ICU does not merge (`Asia/Calcutta` / `Asia/Kolkata`) stay distinct; sourcing the zone server-side keeps them stable.
- **A kept inactive bulk-unknown id (N-c).** A bulk-unknown id must be an active item of the day's plan (#56). A save or correction that keeps one deleted or moved since is `NOT_FOUND` with a message that says what happened and what to do: remove it from `unknownItemIds`, or review it as a detailed task, which keeps its snapshot. `details` carry `field` at the caller's own index (not the model's sorted one), `itemId` and `planState`. A retry of identical content is still `unchanged`, since nothing would be written.

**Alternatives rejected.**
- Admin-credential writes: they would bypass the rules that are the compare-and-set and the owner-only boundary.
- A transaction (read-modify-write retry) instead of a rules CAS: the REST transport has no transaction, and a precondition on the head alone would not cover the index paths of the same update.
- Truncating an over-size response: it would silently drop what the user approved.
- Defaulting the date to the server's today: the server's today is already D+1 at 00:30 Manila.

**Known limits.**
1. A head refused for size after snapshots (#56, known limit 1) is `DOMAIN_LIMIT` at write time. The input still fits the request.
2. The emulator e2e needs the TASK-075 rules node; TASK-076 is stacked on TASK-075, so it runs in this branch. On rules without the node it skips with an explicit `PENDING TASK-075` reason, never silently.
3. History by `itemId` without `target` cannot see a `carriedFromId` stored only on the plan item. Pass the target, or use the `taskKey` returned by the write.
4. A retry stops scanning the revision list at the first copy that does not normalize. If another action's malformed copy is met before this action's intact one, the answer is `PENDING_UNKNOWN` instead of applied. Fail-safe (never a refusal); malformed copies are unreachable under the rules (TASK-076 re-review N6).
5. The retry that proves an earlier attempt reads the whole revision list in one request. Worst case measured on the emulator through the full conversational path (TASK-078): 20 maximal revisions of a 30 KiB-canonical review are 650,396 bytes against the transport's 1 MiB cap (heads of about 32.5 KiB each); the 48 KiB head cap bounds the theoretical list at about 983 KB, still under the cap. If it were ever exceeded the read fails and the answer is `PENDING_UNKNOWN`, never a wrong refusal (re-review N1).
6. Occurrence refs are narrowed to the day's authoritative plan: an occurrence names a stored item of the plan the date resolves to (calendar after activation, otherwise the legacy or operational day starting on that date). A ref to another store's target, or to an item that never was in that day's plan, is `NOT_FOUND`, even if the model alone would accept the shape (re-review N2).

**Rollback.** Code only. Removing the five kinds restores the previous API. Stored reviews stay readable by the model and are guarded by the rules. Nothing is deployed by this task.

## 59. A "Log this time" command whose landing is unproven settles only when the server covers its whole span; a re-listed slot is logged under the nearest free id (December 13, 2026, TASK-079)

**Context.** Follow-ups from the release-rc2 review (20261213-review-rc2 SF-A, N-1):
- *SF-A.* Two devices press "Log this time" for the same slot. The loser's record CAS is refused and its immediate re-read fails (or it was stuck on a pre-rc2 build). Before it re-reads, the winner edits its entry (revision 2). `TimerCommand.landing` then answers `U` (unproven), not N3, so `recoverKeptLog` declined: the command stayed `unknown / original-source-changed`, saving and logging waited, and Keep server version threw `captured-time-needs-resolution`. The server held the slot exactly once.
- *N-1.* "Log this time" names its entry after the gap's end. After it logged a slot, trimming that entry below half (or deleting it) re-lists the row (decision 55 limit 4). Pressing "Log this time" built the same id; the local reducer refused it and nothing happened, without a word. After a delete, the same gap also rebuilt the same event key, so the press was treated as a repeat of the first one.

**Decision.**
- **`U` is accepted for a "Log this time" command when R covers the whole span of every entry it would create** (`keptLogWhollyCovered`: confirmed coverage, the same `accountingCoverageRaw` rule as everywhere else). Such a command only creates entries. Whether or not its own write once landed, the server's copy is the record and none of the command's time is left to log, so it is archived through the existing superseded protocol: exact original archived and read back before the fence, the fence, a re-read that still adopts a late landing of its own write as applied. Nothing is written by it. Its `kept-span-covered` record is the same one the N1/N2/N3 path writes.
- **"Keep server version" releases the same command.** `reconcileAccountingServer` runs only after the command's permanent fence was read back, so its write can never land later. For a "Log this time" command whose whole span the server covers, it returns the server frame instead of throwing `captured-time-needs-resolution`. This covers a press on this build before the next drain, and a command left `cancelling / keep-server` by an earlier build, which settles on its first drain after the upgrade.
- **Anything less stays on today's path.** A partly covered span (the winner trimmed its entry) or a deleted entry (tombstone, not coverage) is not settled automatically under `U`; the command stays retained as before. N1/N2/N3 keep their rc2 rule (any overlap settles, the remainder stays loggable from the review list).
- **"Log this time" picks a free id.** The id is still the gap's end, so two devices logging the same gap build the same id and the server's CAS lets only one land (decision 55 amendment). When that id is already held, in this device's entries or on the server it last heard (the slot's earlier entry, since trimmed or deleted), the nearest free id just below it is used (at most one minute below; otherwise nothing is logged and a toast says so). Every device with the same view picks the same id. When the id moved, the event key names it, so the press is a new one, not a repeat of the first. The new entry covers only the re-opened gap, so it never overlaps the kept entry, and no existing entry is rewritten.

**Alternatives rejected.**
- *Settle on any overlap under `U`, like N1/N2/N3.* That is safe for time on the server, but `U` cannot say whether this device's write once landed and was then cut by an edit. The task rule is "if it is not provably safe, keep today's path", and whole coverage is the clean proof.
- *Stop listing the row once "Log this time" was used.* That changes decision 55's stated rule (listed while the slot is uncovered) and hides time the owner may want back. It is a product judgement this task does not make.
- *Derive the id from the gap and the review item's id* (the review's suggestion). Each device's item is its own history record with its own id, so two devices would build different ids for the same gap and both could land (double count).

**Known limits.**
1. A partly covered or tombstoned `U` command still waits, and Keep server version still cannot release it (pre-existing, unchanged; nothing is discarded).
2. The free id is chosen from this device's view. A device that has not yet heard of an entry holding the chosen id would build the same id; its send is then refused and handled as any refused "Log this time" (nothing written twice).
3. A device on rc2 (or older) pressing "Log this time" on a re-listed row still does nothing there. That is harmless, since it writes nothing.

**Rollback.** Code only (index.html, root and www/). A rollback brings back the stuck `U` loser and the silent no-op press. A command settled by this build is history on the older one and is never re-sent, and an entry logged under a moved id is an ordinary entry there. No data format, rules or schema change.

## 60. Execution Review Log as a whole: outside the room, action-kind write gating, the rules as the revision compare-and-set, facts apart from AI; released rules → Functions → Worker behind one reconnect (December 13, 2026, TASK-078)

(#59 is reserved for the parallel TASK-079 branch.)

**Context.** TASK-074 to TASK-077 built the Execution Review Log in four held, stacked branches (model #56, rules #57,
Functions #58, Worker tools). TASK-078 proves the owner's acceptance tests AT1–AT17 end to end and records the
cross-cutting choices in one place, so a later change to any layer can see what the others rely on.

**Decision.**
- **Placement outside the room.** Reviews live at `uid_<uid>/executionReviews/`, a `$userNode` child next to `shared`
  and `public`, never under `rooms/uid_<uid>/`. The completion API GETs and If-Match-PUTs the whole room (16 MiB cap)
  and the app attaches whole-collection listeners on room children at startup; history kept in the room would grow
  every completion and every startup. Outside it, no served file names the node (asserted in
  `execution-review-model.test.js`) and the app pays nothing. AT15 invariant (survives a rebase onto a newer main):
  against its base main, the merged head's only served change is the `rulesSha256` constant in
  `accounting-capability.js` (root + `www/`), the rules pin equals that constant and `firebase.rules.json`'s hash, and
  ci.yml carries the recomputed pins. The web and bundle pin VALUES are not fixed: they move with every rebase.
- **Action-kind write gating.** Only an ID token minted by the backend for one action, with
  `chronasenseActionKind: 'execution_review'`, its action id and the date as target, may write, and only the owner's
  node (#57). The app's ordinary token reads but never writes; partners and other users neither read nor write. So
  every stored revision was written through the signed, scoped, receipt-backed Action API path and names its action
  (`provenance.actionId`). Rejected: ordinary owner-token writes with the same predicates (any app client could write
  history outside the audited path).
- **The rules are the revision compare-and-set.** REST PATCH has no If-Match. The rules admit a head only as exactly
  the previous revision + 1, linked in the same multi-path update to its immutable `r<n>` copy, its summary and its
  index changes, and never delete days, summaries or revisions. A rules denial is the "someone else committed first"
  signal; the backend reads back and answers `STALE_REVISION` / `CONFLICT` / `changed: false`. Every answer is built
  from a readback; an unprovable outcome is `PENDING_UNKNOWN` and only the same action id may retry it (#58).
  Rejected: an ETag-fenced single node with embedded revisions (every head read would carry all revisions; the linked
  predicate proved expressible on the emulator, so the audit's stop condition never triggered).
- **Facts apart from AI.** `facts` hold only what the user stated or confirmed (verbatim reasons, confirmed causes);
  `ai` holds interpretation. The model refuses each kind of field in the other, the tool descriptions say so, and the
  conversation protocol requires explicit approval of the whole day before ONE write. `unknown` is a statement;
  silence is "unreviewed"; the day's state is computed. Nothing ever infers "missed" from a checkbox.
- **Conversation contract.** `docs/EXECUTION_REVIEW_CONVERSATION_PROTOCOL.md`: explicit waking day (the account
  timezone, the owner's is Asia/Manila), prepare from `get_plan`, explicit approval, one batch, verify by readback,
  retry an unknown with the same action id, correct the whole day with a note.
- **Release order.** Merge the held chain 074→078 to main (no force) → verify the served Pages bytes → deploy the rules
  from that same commit (the served `accounting-capability.js` carries their pin; owner acceptance SF-1) → Functions
  (after the pending TASK-067 Functions deploy, so this deploy changes only P0) → Worker last, so tools appear only when
  everything behind them is live → one explicit ChatGPT reconnect for `chronasense:review.write` → read-only checks.
  Before any of it (review-078 MF-1): main has moved past the chain's base, so the chain is rebased onto current main
  in one step, ci.yml's release pins are recomputed and committed, hosted CI and the acceptance script (with the new
  expected pins, `--require-rebased`) pass, and the rebased range is re-reviewed.
  Runbook: `docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md` (copy in D:/ChronaSenseResearch). Production is a separate owner
  approval, not covered by any batch release approval.
- **Worker output schemas are strict.** The review tools' success output schemas are `strictObject`: an additive
  backend result field would make the Worker answer `outcome: unknown` for a committed write. Safe (the same-id retry
  replays), but backend result changes must ship with the matching Worker schema change.

**Evidence.** `scripts/execution-review-acceptance.mjs` maps AT1–AT17 to named passing tests across the model,
Functions, rules (static, emulator, mutation), the two end-to-end suites and the Worker, plus the release pins
(D:/ChronaSenseQualificationEvidence/20261213-TASK-078/). The new `execution-review-conversation-emulator.test.js`
drives the whole conversational path (Worker MCP tool → signed Action API → Functions → RTDB emulator under the real
rules → readback).

**Known limits.**
1. The conversational e2e routes the Worker's fetch to the Functions handler in-process; the Cloudflare and Cloud
   Functions HTTP hops are covered only by the read-only production checks after the release.
2. The acceptance map matches test titles; renaming a mapped test without updating the map fails the script (by
   design), it never passes silently.

**Rollback.** Worker first, then the Function from the prior commit; the rules may stay (the node is inert without a
writer) or be reverted with the web pin pairing kept consistent. Stored reviews are retained. Details per layer in the
runbook. The Worker rollback depends on the reconnect (review-078 MF-2):
- *Before the ChatGPT reconnect,* rolling the Worker back to the previous version only removes the review tools.
- *After it,* the grant holds `chronasense:review.write`, which the previous Worker does not know: its `requireContext`
  refuses every call whose grant holds an unknown scope, and its `/authorize` refuses a request naming it. So a rollback
  to the previous version takes **every** connector tool down until the owner reconnects without that scope (the
  rolled-back metadata no longer advertises it, so a fresh authorization asks only for known scopes). The refresh token
  keeps the old scope set; the stale grant stays in `OAUTH_KV` until deleted per the Worker README.
- *Preferred for a review-only defect:* a forward-fix Worker that hides the review tools but keeps `review.write` in
  its known scopes, so existing grants keep working with no reconnect. Not built in TASK-078; the runbook (sec. 9.1,
  P9) has it prepared and tested before the deploy, or the owner accepts the reconnect cost (owner decision R1).

## 61. Focus and Break use scheduled ends across suspension (TASK-083, December 22, 2026)

The owner chose to leave unattended time untracked and prevent automatic rounds after long absences. Background notifications are deferred. No historical entry, pending fact, schema or rule changes.

- Focus work and its following break use the stored phase start plus duration. A delayed callback observes the elapsed phases once, with the same observation time for both. A wake during the break shows only its remaining time. After both deadlines the obsolete work alert is skipped. The TASK-081 Exit cap still applies if Exit wins the race on wake.
- An automatic next round starts at the observation time only through **two minutes inclusive after the scheduled Focus break end** (`FOCUS_AUTO_START_GRACE_MS`). This allows for roughly one-minute background callback intervals. Beyond that grace the normal next-session choice remains available. This is a lateness rule, not a presence detector. A backwards clock cannot display more than a full phase, and the existing accounting clock floor still guards writes and automatic starts.
- An ordinary Break ends at the earlier of the press and the scheduled end, including when Switch or Away beats the ticker. Its entry date and duration follow that end. Work resumes at the observation or press. The intervening time remains available to ordinary gap detection and manual logging. The existing event key protects the entry, and one pending caller handles completion feedback.

**TASK-039 test changes.** The callback-counting assumption is superseded. The durable capture and acknowledgment rules remain in force.

1. One live callback after ten minutes of a 25-minute session leaves 15 minutes.
2. A Start acknowledged at minute 35 shows 20 minutes remaining on the round captured at minute 30. Its start and predecessor are unchanged.
3. Learning still holds the continuation until a durable outcome. A release at minute 12 observes the expired minute 5–10 break immediately.
4. Quota and readback faults are injected for the single observation at the break deadline. The old loop kept calling through a failed readback. Retry still proves the original time, configuration and identity.
## 63. Brain Dump action times advance per capture (TASK-085, December 22, 2026)

When a second device is behind, a valid action can produce an invalid capture with `updatedAt < createdAt`.
The next read then discards the triage or a claim transaction keeps the original record. Even copying the
previous timestamp can lose a second classification to the deterministic tie-break.

**Decision.** Validate the supplied clock as before. For mutations of a normalized capture, use the later of
the device clock and one millisecond after the previous update. Normalization already guarantees that update
is at least the creation time. A revoke records its own time on the claim, so include it in the lower bound
for the following action. Leave claim identity and the original writer intact on revocation.

This works offline without a server offset and orders successive edits to the same observed record. A fast
device can leave logical times ahead of wall time until clocks catch up. Concurrent devices editing the same
version still use the existing conflict rules. Creation, validation of old records, Action API attribution,
claim arbitration, plan destinations, Firebase rules and logged time are unchanged.

**The lengths after a reload (TASK-142; December 28, 2026).** The next round and its break are read from the form, and a reload puts that back at 25 and 5; so after a reload in Focus or in the break they were 25 and 5 again, also on live 6ae42cb2. The running Focus already stores both lengths, so nothing new is stored: `restoreFocusLengths()` puts them back into the form, and a length changed there later wins.
- Only the device that started this run does it, and it proves that with its own start command (`focus-start`, `focus-skip-break`, or a break's end that began the round). After a take-over the record has only the length of the current phase and not the task, so that device uses its own form for the next round, as before. Curing that needs a new field in the shared timer.
- A learning run only borrows the Work length (#69), so that length must not go into the form. `LearningUI.kindOfRun()` answers 'ordinary', 'learning' or null from the copies of the task that this device has stored, not from the plan of the day, which is not known yet right after opening. **Not known is not ordinary:** then the Work field stays at 25, as without this change. Not known are a task that is not on this device, was changed, moved, deleted or ticked since the run began, or is still named by a learning session. (The first version counted "not known" as ordinary; the review showed the borrowed length coming back into every later round.)
- Another account does not get these lengths: `takeBackRestoredLengths()` at an account change, unless the person typed something else.
- After a reload during a learning run the owner's own Work length is not known, so the next round has 25 minutes, as before. A length typed without starting Focus is not stored either.
- There is one break length; the app has no long break.

## 62. Learning Plans and SOPs sync per account as mergeable field registers at `uid_<uid>/learning/{plans,sops}`; local storage stays the app's source (December 21, 2026, TASK-084)

(#61 is reserved for TASK-083 and #63 for TASK-085, on their own branches.)

**Context.** Learning Plans (`ta3-learning-plans-v1:<room>`) and SOPs (`ta3-sops-v1:<room>`) lived only on the device that made them, so the phone and the PC showed different data. They must now follow the account, keep every existing id, lose nothing made offline, and write no extra Life Ledger event when a completion comes back from the server.

**Decision.**
- **Path.** Two strings under top-level `uid_<uid>/learning/`: `plans` and `sops`. Outside `rooms/uid_<uid>` for the reasons in #56 and #57: nothing that writes, clears or reads the whole room (partner reads included) can touch or see it.
- **Access.** Generated rules, six named predicates each killed by its own mutant: only the owner reads and writes (`learningOwnerRead`, `learningOwnerWrite`), only with an ordinary sign-in token, not an Action API token (`learningNormalToken`), never a delete (`learningNoDelete`), only a version-1 document of the right collection (`learningShape`), at most 2,000,000 characters (`learningSizeBound`). There is no partner grant.
- **Form.** Each document is `{"v":1,"c":"plans|sops","s":…}`: a tree of entities keyed by their existing ids, whose fields are registers `[value, edits, writer]`. A string, because RTDB drops empty containers and nulls and forbids some characters in keys, and because one string is replaced by one transaction.
- **Same field changed on both devices:** the change with the higher edit count wins; on a tie the greater device id, then the greater JSON value. Every device reaches the same answer in any order. Clocks are never compared, so a wrong clock cannot win. Changes to *different* fields, steps, lessons or plans always both survive. A step's completion and its time are one field.
- **Deletes** are permanent tombstones and always win, so an old device or a late import cannot bring a plan back. A change made to something another device deleted is lost with it.
- **Order.** New items carry the position they were added at; only a real reorder writes an order. So adding on one device never undoes a reorder on the other.
- **Import** has no code path of its own. A device with no checkpoint records what it has at edit count 0 and merges. The same plan on two devices has the same ids, so it merges instead of duplicating, and any later edit beats an imported value. An imported completion counts as one edit, so a step finished on one copy stays finished.
- **Local first.** The repositories keep their format and remain what the app reads. Beside them, `ta3-learning-sync-v1:<room>:<kind>` holds the state this device last showed, plus its own changes not yet uploaded. An edit is recorded there before upload; an incoming merge is written to the repository first and the checkpoint second. Being interrupted between the two repeats a harmless write; it can never look like a delete. A *missing* local collection is restored from the account, never taken as "delete everything".
- **Refusals.** Remote data that is malformed, from a newer version, or that the app's own validators would refuse is neither applied nor overwritten.
- **Life Ledger.** `learning-sync.js` never completes a step, never calls the Focus outcome code and never writes the ledger. A completion made elsewhere arrives as data. Only the device where the user pressed Done, Continue or the checkbox records history.

**Consequences.**
- Rules hash c06c20ce… → 35cd2b25…, re-paired in `accounting-capability.js` (root and `www/`) as in #57. The rules are additive: without the `learning` node they equal the previous ones.
- **Release order: rules before (or with) the web build.** With the old rules live, the listener and the upload are refused, the app stays exactly as local as before, and it retries on the next connection. Tested on the emulator with the old rules.
- Offline work converges because a transaction re-reads this device's current state each time it runs, and `.info/connected` starts one again.

**Alternatives rejected.**
- Last save wins per plan or per collection: two offline devices would silently lose each other's work.
- `updatedAt` as the tie-break: device clocks differ, and one wrong clock would win every conflict.
- A keyed RTDB tree with one node per field: legal ids are arbitrary strings, empty lists disappear, and a reorder or delete would span several paths.
- Storing it in the room: partner-readable, and in reach of whole-room writes.

**Known limits.**
1. Every change uploads the whole collection. Fine at the size of hand-written plans.
2. The checkpoint roughly doubles these two stores on the device. Tombstones are kept for ever.
3. Above the size cap the collection stays local and is only reported in the console.
4. If both devices complete the same step while both are offline, each records its own local ledger event, under the same logical key.
5. SOP links name plan item ids, so an SOP run shows on another device once that plan item is there.
6. Daily Routines and Capability/Career stay local-only.

**Rollback.** Revert the web build: earlier builds read the same, unchanged local stores and ignore the checkpoint. After a later upgrade, plan and SOP changes made on the earlier build upload as ordinary local edits. The rules may stay (the node is inert without a writer) or be reverted with the capability pin. Server data is retained either way.

## 64. Learning Sessions follow the account independently of plan items (TASK-087, December 22, 2026)

A Learning Session holds one prepared lesson. The session id stays fixed. A plan item's optional
`activity` is independent of its priority `kind`. Learn links by `learningSessionId` and Execute SOP by
`sopId`. Absent, unknown or incomplete links behave as regular tasks. No migration runs. A move or carry
keeps the link even when the carried item gets a new id. **Deleting a plan item never deletes its session.**
A session remains readable by id even if its original `planItemRef` no longer resolves.

The local store is `ta3-learning-sessions-v1:<room>`. Decision 62's bridge adds one collection at
`uid_<uid>/learning/sessions`. Each session is keyed by id. Each top-level field gets its own register,
so parallel changes to progress and exercises survive. Lists and structured fields are replaced as units.
Only explicit session removal stamps a permanent tombstone. The same owner, ordinary-token, version,
no-delete and 2,000,000-character rules apply. Removing that child reproduces the previous rules hash
35cd2b2580dad0e309c2e834c2f8041324569190ae7eb9fc11e6babd49f81250. The candidate hash is
dd1408efed7701e33e1e4f02847686b3f5739ae10f0216076e3fe3579f1b6e90.

`computeLearningSessionReadiness` ignores prep claims. An empty lesson is `not_prepared`. Otherwise
all missing requirements are reported together. At least one objective, exercise, verification criterion
and named reachable open material are required, and positive total minutes must fit the supplied duration.
A reachable login page or offline resource still requires a reachable alternative (workflow audit §3).
L1 consumes checked facts only. It makes no network probe and emits no Focus or Life Ledger event.

## 65. End early from a second device (TASK-086, December 22, 2026)

The distinction is intent. The End early controls call `endBreak()` with no argument, including when a press arrives after the deadline. The automatic ticker supplies its captured room to `endBreak(ownerRoom)`. Only the starting device can expire a Break automatically. A follower's expiry returns before capturing an accounting operation.

The paused timer belongs to the starting device until the End commits. For a Break end, `prepareAccountingObservation` checks that captured owner against the server. The account, session, timer and active Break checks still apply. The device that ends the Break takes ownership of the resumed timer. Other observations still require the observing device to own the timer.

When two Ends compete, the first committed End sets the interval under #61. Only an End proven never to have landed goes through the existing archive, fence and confirmed reread. The losing device follows the current timer without writing a second entry.

- **Immediate result.** The next timer and Break revisions must share a winning operation that closed this Break. Its live Break entry must cover the exact start through the earlier of the close and deadline (no entry for zero elapsed time). For a user press the same task must resume. A direct Switch to a different task remains a conflict. A Switch to the same task has the same observable result as an End. The ticker already checks ownership. Recording its automatic origin locally lets an obsolete expiry follow a proven closure even if another task started. Older observations without that flag use the user-press check.
- **After other activity (review M1).** A ping re-stamps even the unchanged Break record. Stop can replace its timestamp, and another Break replaces the record. Requiring the original winning operation on the current timer stranded a returning device. When both records have advanced together, require a single live, unedited Break entry with its own creation stamp, the exact captured start and a positive interval within the deadline. A manual retro log, automatic work log, deleted or ambiguous entry cannot serve as that proof. The later timer and Break share a different write, with the Break closed or a newer one started at or after the logged end. If only the timer advanced, the closure and entry must still share the winning stamp and the timer must be newer. Missing proof preserves the conflict.

**Wake or reopen during refresh (M1 recheck).** The timer and Break listeners can arrive separately, before the confirmed room read changes the screen. `stageAccountingObservation` skips the End if the latest timer is running or the latest Break is closed or has another start. A peer can end the Break and then Stop, start another Break, go Away or Reset before the timer listener fires. Even a stopped timer is stale for this End if its write ID differs from the Break's. The same write stamps both records. Task start time cannot identify that write and comparing it to Break start would refuse valid Ends. A restored ticker waits for both sources and can retry on its next tick. The confirmed refresh owns the display. This check never writes or takes over the timer. An End already submitted against the paused timer still follows the rules above. A direct Switch remains distinguishable while its result is current. A later write can leave only proof that the Break was logged.

For an earlier build's retained End with an already-running source, the displayed Break must belong to the account and agree with the captured start. Require the exact received timer revision and operation on the server, the same resumed task and owner, and the matching inactive closure and original capped entry. A ping can re-stamp the closure if the same task began at closure and the later ping advanced its block. The non-landing proof and fence still apply. Only Break ends also consider `break-source-changed` here. An edited, deleted or ambiguous entry still requires recovery.

## 66. Learning commands on the Action API write the app's own sync document: read, stamp with the app's code, conditional PUT, under a token bound to one collection (TASK-088, December 22, 2026)

**Context.** ChatGPT and Claude should read learning progress and prepare a session without manual entry (workflow audit §3, L2). Plans and sessions are one string per collection (#62, #64), which the app changes in an SDK transaction. The backend writes over REST.

**Decision.**
- **The server merges the way a device does.** GET the string with its ETag, decode it, change the value the app would show, and let the app's own `stampLocal` record exactly that difference as registers whose writer is the action id. Then PUT with `if-match`. An SDK transaction is also a compare-and-set, so whichever commits second is refused, re-reads and merges. A device that was offline merges later as it does with any other device. On the same field with equal edit counts, #62's rule applies: the greater writer id wins, and a `device_…` id is greater than `act1_…`. Deletes stay permanent.
- **A landed write always answers "applied" (corrected after review, M2).** There are two proofs, and one is enough:
  - *The database acknowledged it.* The receipt gets `landed` right after the write and before anything else can fail, so a retry answers "applied" even if the read-back or the attachment failed first.
  - *The document shows it.* New plans, nodes and sessions have ids derived from the action id (`lp1_<uuid>`, `lp1_<uuid>_<n>`, `ls1_<uuid>`), and their tombstones count too. A change leaves registers written by the action id.
  The answer describes the record as it is now: `deleted: true`, or `superseded: true` when it changed again since this action wrote it. The receipt's intent holds the revision the action writes, so this is a comparison, not a guess. Nothing is written twice and nothing deleted is revived.
- **A lost reply without proof claims neither.** If the reply was lost and the record was then deleted, or every register the action wrote was replaced, nobody can tell whether the write landed. The first version answered `PENDING_UNKNOWN` forever. Now it is a final `CONFLICT` with `details: { outcome: 'unproven', record, currentRevision? }`: read again, then decide. It is final because the write was conditioned on content that cannot come back (edit counts only grow). While a write sent in this attempt could still arrive, the answer stays `PENDING_UNKNOWN`, and the next attempt settles it.
- **A refused read is not a fact about the data (recheck, M3).** `FORBIDDEN` on a read means a 401 or 403, or any 4xx while its token was minted, a 429 included. The first rework took it for a definite answer and could end a landed, provable action as unproven. Now, once a write of the action may have landed, and for every read after the learning write is decided (attachment, readiness), a refused read is as unknown as a timeout: `PENDING_UNKNOWN`, and a retry that can read decides. This is enforced in one place around all domain reads. A first read refused before any write is still a refusal, a refused write still gets its second look, and malformed or newer data stays final. While access stays refused, so does `PENDING_UNKNOWN`, as in Execution Review and the plan mutations. An action that only links the item stores its intent before that write too.
- **The request hash leaves out what a link check found (TASK-092).** For `learning_session_prepare` it covers everything except `reachable` and `checkedAt` of each material. The Worker checks the links again on every call, so with them in the hash a retry of an unknown preparation was refused as a different command. Now the same action id with new check results is the same command. If the first attempt was saved, the stored result is returned and nothing is written. If it was not, the retry writes the session once, with the results it brought. If the first write was only delayed and arrives while the retry writes, the first one is kept and the answer says `superseded`, although nobody else changed the session; reading it again is the right step there too. Any other difference is still `IDEMPOTENCY_CONFLICT`. No learning receipt existed in production, so nothing had to be migrated.
- **An action whose every write was refused is not in doubt.** The intent leaves the receipt again, so a retry gets the exact refusal.
- **Revision `lrn1:`** is a hash of the stored registers, edit counts included. A change back to an earlier value still gives a new token. Creating takes `expectedRevision: null`; changing takes the token that was read.
- **Rules.** `learning/plans` and `learning/sessions` accept, beside the ordinary owner token, a token with `chronasenseActionKind: 'learning'` and the collection as its target. Only the owner's node, only that collection, never a delete. The new document must contain the action id and the old one must not, so one token cannot write again while anything of its action is there. Known limit, as in #57: once every register of the action has been replaced, the rules would accept that token again until it expires. The backend never does this (revision check and receipt). `sops` has no action path. Six new predicates, each with its own mutant.
- **That token may also read its one collection.** The database refuses a conditional write by a token that cannot read the path, because a refused condition returns the current value. The emulator showed this; the in-memory double could not. All other learning reads use the ordinary owner token.
- **Readiness is the server's verdict.** `prep.status` is what `computeLearningSessionReadiness` returned for the stored content and the linked item's length. No parameter can claim it. Queries compute it again and never return the stored status as readiness. A `checkedAt` in the future is refused (5 minutes of clock skew allowed); a maximum age belongs to the probe (TASK-089).
- **An outcome is a record, not a completion.** It stores `gaps[]` and leaves the plan step open. No Life Ledger event is written.
- **Prepare and attach are two writes, session first.** They live in different trees, and an item must never name a session that does not exist. The item is checked before the session is written. If it changes in between, the session stays and the result says `attachment.state: 'not_attached'` with the reason. The item write is the existing conditional plan writer (#38), changes only `activity`, `learningSessionId` and the edit stamp, and needs `chronasense:plan.write` as well.
- **Scope.** Commands need the new `chronasense:learning.write`; queries use `chronasense:read`.
- **Bounds.** A caller's text is stored whole or refused, because the model shortens silently. A session (40 KiB) with its outcome (14 KiB) always fits the 64 KiB response. Query output that does not fit is counted in an `…Omitted` field.

**Consequences.**
- Rules hash dd1408ef… → 3969b946…, re-paired in `accounting-capability.js` (root and `www/`) as in #57. Without the new clauses the rules are byte-identical to the released ones.
- **Release order: rules, then Functions, then the Worker (TASK-089).** With the old rules a command is refused and writes nothing (tested). The app needs no new build.
- `functions/shared` now carries the learning and SOP models, because the sync model imports them.

**Alternatives rejected.**
- The ordinary owner token with unchanged rules: it works, but such a token may also write the rest of the room. The bound token limits one command to one write of one collection.
- A separate server-written node that the app merges: a second source of truth, and it needs an app release.
- Creating the session and linking the item in one multi-path update: REST has no ETag for it, so a concurrent edit of either could be overwritten.

**Open for the owner or TASK-089.**
1. `reachable: true` is accepted from the signed Worker with a url and a check time. The Worker must set it from its own probe and not offer it to the model as a parameter.
2. A recorded outcome is final: a different second outcome, or a change to that session, is `CONFLICT`. A correction command would be new scope.
3. There is no detach command, and no app screen edits the link yet: the app only copies it when an item is carried. Until L3 adds an unlink control, the way out is deleting the item.
4. A session may be prepared for a step that is already completed (repetition).

**Rollback.** Revert Functions first, then the rules with the capability pin. Plans and sessions already written are ordinary app data and stay valid.

## 67. Learning tools: the Worker checks the links, and an uncertain write never sounds certain (TASK-089, December 22, 2026)

**Context.** TASK-088 (#66) gave the Action API learning commands and queries. The MCP tools must (a) supply `reachable` and
`checkedAt` without letting the model claim them, (b) request addresses a model names without becoming a way into private
networks, and (c) word every result so that a model neither reports a false success or failure nor repeats a write.

**Decision.**
- **The caller has no parameter for reachability or readiness.** The schemas are strict, so such a call fails before any request.
- **Every hop is judged before it is requested**, by one function: https, port 443, no user info, no IP address, no single-label, private, local or metadata name, and not our own hosts. The URL parser has already normalized odd IPv4 spellings. Names that exist only to resolve to a written address or to 127.0.0.1 (`nip.io`, `vcap.me` and similar) are listed, and so are metadata services with a public-looking name (`metadata.goog`, `metadata.tencentyun.com`; TASK-092).
- **Limits:** 5 links a call, 3 redirects, 5 s a link, 8 s in all, a `GET` of 1 KiB only after 403, 405 or 501. That is at most 40 requests, under the 50 a Worker request may make on every plan. Links over the limit are stored as not reachable and reported as `link_limit`. Bodies are cancelled unread, and only the status is reported.
- **No cache.** Each prepare checks again.
- **The Worker retries an unknown answer itself**, at most twice (after 1 s and 3 s, none later than 15 s after the first), with the identical command and a new request id. A later retry by the model brings a new check, which the server's request hash leaves out (#66, TASK-092), so it settles the same action. An answer marked `idempotentReplay` never carries link results of the current call: `linkChecks` is null and the message points to the stored session, because that may hold an earlier attempt's results. This includes the Worker's own retries, since it cannot tell which attempt was stored. `IDEMPOTENCY_CONFLICT` on a prepare now means other parameters. It keeps its own answer, `earlier_attempt`: it says nothing about whether the first attempt was saved, and points to the session id, which follows from the action id.
- **A preparation asks first (TASK-092).** The tool text says to show the user the session, its links and the plan item and get their agreement, and never to put personal data in a link, because the Worker requests the address without a click. The text stays under 2,048 characters, where some clients cut it.
- **The unread revision is withheld** when a result is superseded, unproven or stale. A model could otherwise build on a version it never read.
- **`attach` needs `chronasense:plan.write` too**, because it writes a plan item. Only that command is signed with both scopes.
- **`chronasense:learning.write` is a step-up scope**, not asked for at connect (changed by #96: offered at connect). Existing grants keep exactly what they had.
- **The forward-fix Worker hides the learning tools too**, so it stays the 11 tools it was approved with.
- **Learning writes share the 60 KiB request cap** of the review writes: a session may be 40 KiB.

**Known limits.**
- A public name that resolves to a private address cannot be seen, because a Worker has no resolver. What protects here is Cloudflare (corrected by TASK-092): a deployed Worker's `fetch()` to a name that resolves to a private, loopback, link-local or broadcast address is answered with 530, to internal Cloudflare addresses with 409, and an IP literal with 403. All three are "not reachable" here. This [always applies](https://developers.cloudflare.com/workers/runtime-apis/fetch/#outbound-fetch-ip-protections). The flag `global_fetch_strictly_public` controls same-zone routing, not address blocking. Read in the documentation, not tested on a deployed Worker.
- Cloudflare adds its own headers to a Worker's requests, among them `CF-Worker`, which names the zone that owns the Worker. The Worker cannot remove it. A site that is checked can therefore see which zone asked, but no user data.
- Some sites refuse automated requests. Their links are then "not reachable" although a browser opens them.
- A session changed without `materials` keeps its earlier check results; nothing sets a maximum age yet.

**Alternatives rejected.**
- Caching check results per action so that a retry stays identical: the task rules out a cache, and it would need storage.
- Leaving `checkedAt` out to keep the hash stable: the server requires it for a reachable link.
- Passing `IDEMPOTENCY_CONFLICT` on as it is: a model reads it as "not saved" and creates a second session.

**Open for the owner.**
1. Decided (owner, December 22, 2026; TASK-092): the server leaves `reachable` and `checkedAt` out of the request hash.
2. Is the `CF-Worker` header acceptable? The alternative is to check links from the Functions.
3. Should the forward-fix Worker offer the learning tools once they are released?

**Release order.** Rules, Functions, then this Worker. Connected clients must reconnect to be offered the new scope.
**Rollback.** Deploy the previous Worker version. Stored plans and sessions are ordinary app data and stay valid.

## 68. An action token reads only the one child it conditionally writes (TASK-091, December 22, 2026)

(#67 is TASK-089's entry, on its own branch.)

**Context.** An action token is minted for one write, but the rules also treated it as the owner for reads. #36 recorded that for Brain Dump ("remains an owner identity for reads"), #57 granted the review node to "either token type", and #66 left it open for every kind (TASK-088 review M1). So a token that escaped the backend could read the owner's whole room, `pairCode`, reviews and the linked partner's shared node. This entry replaces those read grants. Every write rule is unchanged.

**What the code needs.** `functions/src/user-scoped-rtdb.js` mints an action token in six places, all writes, and so did every earlier version of the file. Every read, first look, readback and retry uses the ordinary owner token. The database needs read access for one thing only: an `if-match` write, because a refused condition returns the stored value (#66). Without it the emulator answers 401 even when the condition holds. A multi-path PATCH has no condition and commits without read access.

| Action kind | Its writes | Reads it needs | Could read before | Reads now |
|---|---|---|---|---|
| `brain_dump_add` (token has no kind) | PUT `if-match: null_etag` on `brainDump/bdc1_<uuid>` | that child | everything listed below | that child |
| `plan_create` | PUT `if-match: null_etag` on `calendarPlanFences/<plan>/api1_<uuid>` | that child | same | that child |
| `plan_move` | lock: PUT `if-match` on `calendarPlanFences/<source>/<item>`; then a PATCH of both ends | the source child | same | the source child |
| `execution_review` | PATCH on `executionReviews` | none | same | nothing |
| `learning` | PUT `if-match` on `learning/<plans or sessions>` | that collection | same, plus that collection | that collection (unchanged) |

"Everything": the owner's whole room, `public`, `shared`, `partnerUid`, `pairCode`, `nudges`, `executionReviews`, their `pairs` records, and the linked partner's `public` and `shared`.
`plan_edit`, `plan_set_completion`, `plan_delete`, moves of array items, the partner refresh and all queries use the ordinary token only. Task completion uses its own Admin credential, which bypasses rules.

**Decision.**
- **Every broad read grant is for the ordinary token.** The eight grants above gain `chronasenseActionId == null`, the clause the writes already use. A grant cascades down in RTDB, so the room grant had to close before a child could be bound.
- **Two bound grants open what `if-match` needs:** the capture named by the action id, and the plan item named by kind, plan and item. `learning` already had its own (#66).
- **An unknown kind reads nothing.** A new command that needs a read must add it here, and fails in its own emulator test until it does.
- **17 new predicates**, each with its own mutant. A static test requires every read grant in the rules to be closed to action tokens or on the list of bound ones, so a new node cannot forget it.

**Consequences.**
- Rules hash 3969b946… → 14031b8f…, re-paired in `accounting-capability.js` (root and `www/`). Without the new clauses the rules are byte-identical to 3969b946….
- The app, partner view and ordinary-token queries are unchanged: owner, linked partner, stranger and signed-out get the same status on every path of the matrix as under the previous rules.
- **Release: rules only.** No Functions, Worker or app release is needed, in any order: every released Functions version works with both rule sets. Rollback: deploy the previous live rules file (3969b946…) again.

**Alternatives rejected.**
- Leave it: the tokens are never returned or logged, but the same backend log or proxy mistake would then expose everything instead of one item.
- Close the reads completely and drop `if-match` from the creates: that gives up the conditional create that makes retries safe.
- Keep the review node readable by its token "in case": nothing uses it.

**Known limits.**
1. That a PATCH needs no read access is proven on the emulator, not on production. If production differed, `execution_review_save` / `_correct` and moves of Action API items would answer FORBIDDEN and write nothing. Check one of each right after the deploy, and roll back the rules if refused.
2. The backend can still mint an ordinary token, which reads everything the owner can. This limits what one leaked action token shows, not what a compromised backend could do.

## 69. My Day and Focus run a prepared session without a new Focus state (TASK-095, December 23, 2026)

**Context.** #64 gave plan items an activity and a Learning Session. This is the first screen that uses them. Focus and its accounting must not change, and an entry must not learn about sessions (L4).

**Decision.**
- **A material check is good for 7 days.** A material whose `checkedAt` is missing, unreadable, or more than 7 days away counts as not reachable, so the session shows as Blocked until it is checked again. #64 left the age open. **The owner may change it:** one constant, `MATERIAL_CHECK_MAX_AGE_MS` in `learning-ui.js`. The shared readiness function is unchanged, and the server does not apply this rule.
- **Blocked never stops a Start.** The row says why and lists what needs no fresh check (login or offline materials).
- **The panel is derived, not stored.** Focus already saves which plan item it runs. The panel is drawn from that id, so hide, reload and crash recovery bring it back with no new Focus or timer field.
- **A session decides the length of its Focus run**, through the existing `workMinutes` option. The owner's own Work length is put back when the run has started or the Focus screen is closed, so also after a refused or failed start. A refused screen keeps the session's length for its own Start. Time is logged by the same code as any other Focus run.
- **Pause is Focus's own.** Hide keeps it running. Exit logs the time so far; the row then says Resume session and continues at the saved part, for the time that is left. The saved position is `progress {phase, resumeAt}` on the session.
- **The place is saved as soon as a run has begun**, so an Exit during the first part is a resume too. The time left is the length of the parts, less what the entries of this task already log since the current part began. It is read from the entries, not stored: that keeps it right after a reload, on another device, and after a time correction. `resumeAt` is when the current part began.
- **A session that is not on this device** keeps its place in `ta3-learning-position:<room>` (one per account, this device only).
- **The panel can fail alone.** It catches its own errors, and Focus calls it guarded, so starting, ending and logging never depend on it.
- **A session another open task has can still be chosen**, last in the list and with that task's name: both tasks share one place in it.
- **A new session is stored empty.** Its basic content (the plan step, split 40/40/10/10) is made on screen, so it honestly stays Not prepared until someone prepares it.
- **Order of writes.** The session is saved before the item that names it, and taken back if the item is refused.
- **Unlink asks nothing.** It is reversible: the session is kept and Edit can link it again.
- **On the My Day home, Start on a learning item opens Focus.** On every other item it still starts the timer.

**Known limits.**
1. Another device that mirrors the run shows the clock without the session panel: the mirrored state has no plan item id.
2. The panel is hidden during the Focus break. Time tracked on the task with the ordinary timer after a part began counts for that part. When every part is used up, Resume offers the current part again.
3. A session longer than 240 minutes gets a 240-minute Focus run.
4. Finishing a run does not tick the Learning Plan step or record an outcome (L4).

## 70. Execution Review stays off; the learning tools ship in their own Worker variant, and no deploy has a default (TASK-099, December 23, 2026)

**Context.** The learning tools and the Execution Review tools are on `main` together. The Worker had two variants: everything on (21 tools), or both off (11). A bare `--confirm` deployed the first. **Owner decision, 2026-12-23: release learning, keep Execution Review off.** Two ways of losing live settings were also found: a Function deploy with the Firebase CLI asks for every setting again and can blank them, and a Worker deploy without `CHRONASENSE_SECOND_SUBJECT` succeeds and removes the second user's access.

**Decision.**
- **A third variant, `LEARNING_ONLY`** (`src/learning-only.js`, 16 tools). It uses the existing switch; no tool, scope or OAuth code changed. `chronasense:review.write` stays known, so no grant breaks. The permission page may mention it, without effect.
- **Every Worker deploy names its variant:** `--learning-only`, `--forward-fix` or `--full`. None is the default, and two together are refused. A bare run only checks the settings file.
- **No variant deploys without the second subject.** The plan is refused too, so it shows before the deploy. The Worker code still treats the subject as optional. Removing that user on purpose now needs a reviewed change to the script.
- **The Function is deployed only by a gcloud source-only update,** with the live settings compared by hash before and after (`docs/LEARNING_RELEASE_RUNBOOK.md`). Its Execution Review code goes live unused: only a request signed by the Worker reaches it, and no released Worker sends one.
- **Worker rollback depends on the reconnect:** the old version before it, `--forward-fix` after it. An old Worker refuses every call of a grant with a scope it does not know (#60).

**How to turn Execution Review on later.** A new, explicit owner decision, recorded here. Then `docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md`: its preconditions, `npm run deploy -- --full --confirm`, and a reconnect if the connection does not hold `chronasense:review.write` yet. Off again, keeping learning: `npm run deploy -- --learning-only --confirm`. Saved reviews are permanent either way.

**Alternatives rejected.**
- Removing the review code from the Function: it means editing reviewed security code to take out something nothing can reach.
- Hiding `chronasense:review.write` in this variant: a grant that holds it would then fail on every tool.
- Making learning-only the default: a default is what made the old command ambiguous.

## 71. Finishing a session: one outcome per account, written with a compare-and-set; the plan step follows it (TASK-102, L4a, December 23, 2026)

**Context.** A learning run ended without a question (#69, known limit 4). The session already has an `outcome`, and the Action API already
writes it: once, final, `{ gaps, difficulties?, evidence?, summary?, recordedAt, recordedBy }`.

**Decision.**
- **One outcome shape, no functions change.** Nested objects do not survive the session model, so proof per objective is one evidence line,
  `<objective>: <proof>`. An objective without proof is a gap, `Not shown yet: <objective>`. The Action API's carried gaps and the app's next
  session both show it. `learning-outcome.test.js` runs the app's outcome through the real Action API code.
- **An outcome is never saved locally first.** The sync merge (#62) keeps one of two writers, so a local save could replace the first device's
  outcome later. `LearningSync.recordOutcome()` writes it in a transaction on the same document, with the same format and merge, and stops if
  the account already has one. The same facts again are a no-op. This is the Action API's rule.
- **The plan step changes only after the outcome is recorded.** Done uses `completeStep()`. The device that comes second changes no step.
- **What is typed stays on this device, in this account's slot** (`ta3-learning-finish:<room>`, at most 20 sessions), saved while typing. It goes away once the
  outcome is recorded. Written offline, it is sent on the next connection, also after a reload. If another device was first, both texts are
  shown and this one stays until the owner discards it.
- **Time first.** The sheet opens after Focus went from work to break and the run's entry exists. It writes no entry, timer, plan item or
  accounting operation, and Focus calls it guarded.
- **Never asked twice.** A run started in Learning Plans or a learning routine keeps its own Done / Continue, and the sheet stays closed.
- **It does not interrupt.** While a form, dialog or prompt of the app is on screen, the sheet waits and opens when that is closed. If the owner is typing on the
  page itself, it does not open; the row says "Reflection waiting".
- **"Kept" is said only of text that was read back from this device's storage.** When there is no room, the sheet says so, stays open with the text, and asks before it is closed:
  in the form, while it is being sent, and after a refusal.
- **Many long objectives.** If their labels alone pass the 14 KB limit (non-Latin text), the labels are shortened further. What the owner typed never is.

**Four defaults** (proposed by the orchestrator; default 3 changed after the review). The owner confirmed all four on 2026-12-24 (UTC). Each is one switch in `LEARNING_FINISH_DEFAULTS` (`learning-finish-ui.js`):
1. `opensAfterRun: true`: the sheet opens when the run reaches its end, or from "Finish session" on the row. Never on Exit.
2. `canSkip: true`: "Not now" and Esc close it. The row says "Reflection waiting" and the step stays open.
3. `recordsStepHistory: true`: Done also writes the existing `plan_step_completed` event, the one a tick in Learning Plans writes: same fields, same key, so it exists once
   whoever writes it. It holds nothing of the reflection (that is L4b). The step then shows in Life and in the Obsidian export, and the daily learning routine for that step
   closes, because routines count only this event. No minutes are given, as for a tick, so the routine is complete whatever its target. Continue writes nothing.
   If the event cannot be saved, the step stays done and the event is tried again on every connection and start, or from "See what you recorded". The time of the tick is
   kept first, so an event is written only for this device's own tick, never for one made elsewhere.
   With `false`, Done only ticks the step: no Life entry, and the daily learning routine stays open that day.
4. `voice: true`: a microphone at each box uses the app's voice input. The owner edits before saving; no audio is stored.

**Known limits.**
1. Offline, the outcome and the step change only on the next connection of the device it was written on.
2. "Reflection waiting" after a skip shows only on the device where it was skipped. Other devices show it once the session's time is used up.
3. The run's end opens the sheet even if an earlier part is still marked as current.
4. Clearing the browser data deletes text that is not recorded yet. So does an account change while the device has no room to keep it.
5. The event has the time of the tick. A reflection written offline and recorded the next day closes that day's routine, not the earlier one.
6. If the device has no room even for the small note that the event is still to be written, that note is only in memory. The message then says to leave the app open;
   a reload loses it. The step stays done, but Life history never gets the event.
7. If both devices press Done at the same moment with the same content (for example nothing typed), each writes the event in its own Life history. The key is the same,
   so each device has it once. With different text only the first device writes it.
8. With no room to keep the text, repeated Escapes make the sheet close and come back at once after "Cancel": a browser lets a page stop Escape only once or twice in a row.
   Text, caret and scroll position stay; a screen reader may announce the sheet again.

## 72. Past 4 hours of unlogged time the ordinary timer asks before it saves (TASK-103, December 23, 2026)

Number 71 belongs to TASK-102.

**Context.** The ordinary timer has no limit. A "Work" timer left in an open tab reached 116 h 25 min, and Stop saved it as one entry. The recovery prompt only appears after a reload. The PC Time ticker logs with nobody present and could write a block of any length after a sleep. **Owner decision, 2026-12-23: the limit is 4 hours.**

**Decision.**
- **One limit, `LONG_TIMER_LIMIT_MS`,** from the session cursor (`taskStartTime`) to now. Exactly 4 h is not past it. Under it every path behaves as before, with nothing awaited.
- **Every action that logs the running block asks for its real end** (`longTimerGate`). `stageAccountingChange` has a backstop for the staged changes named in `LONG_TIMER_CHANGES`; Focus and Away are asked there, so focus-mode.js is unchanged. A new command that logs the running block must be added to that list or call the gate.
- **The check-in is separate.** "Yes" pauses it for another 4 h, but never lets a later save skip the question. "It is right as it is" is one press.
- **A path with nobody present never writes past the limit.** The PC Time ticker stops there, both for one stretch and for the entry it keeps extending. The start stays.
- **Evidence is named for what it is.** The heartbeat only proves that the page was running. A gap of 15 min or more is offered as "ChronaSense stopped running here then", and only fills in the field.
- **The answer is part of the existing command,** so entry and timer change are still one atomic write. The time is taken after the answer. The clock floor is checked against the press; the chosen end may lie before the last ping.
- **"Save nothing" from another device is `remoteStop` v 2.** A build that does not know it holds it for review instead of logging the span.

**Limits.** "Yes" is kept on the device that owns the timer, because sharing it needs a schema change. From another device a chosen end cannot overlap time already logged, because the coordinator holds such a Stop (#46 onwards). A block over several days stays one entry; day views clip it by its timestamps.

**Alternatives rejected.**
- Cutting the block at 4 h or at the last heartbeat: that guesses, and drops real work.
- Reusing recovery's `shutdownTs`: it marks the entry as automatic, may extend an older entry, and skips the clock check.
- Asking by time of day: the people using the app work at night.

## 73. A partner's last plan stays after midnight, as its own state, until noon or the next plan (TASK-104, December 23, 2026)

**Context.** The partner card showed tasks only while their date was the publisher's current day. Both people are awake at night and plan around 05:00 to 11:00, so the card emptied in the middle of their waking day. **Owner decision, 2026-12-23:** keep the previous day's plan, labelled with its day. (#71 is used by TASK-102.)

**Decision.**
- **A separate state, `previous`, never `ready`.** A reader of today's plan cannot take the old one for it by mistake. Only the partner card reads this state.
- **The publisher's clock decides.** Kept from their midnight until their wall clock says 12:00. "The day before" is calendar arithmetic, so 23 and 25 hour days are right. The viewer's timezone is not used.
- **The newest valid plan decides, from either source.** A plan update is newer than the app publish it is bound to (TASK-067, `basedOn`). An empty plan counts: for the new day it replaces the old one, and for the previous day it never lets older rows back.
- **Sharing fails closed.** If the app publish beside a plan update does not share the list, the previous day is not kept.
- **Rows say Done or Planned, and there is no completion count.** What was "In progress" yesterday is not progress now.
- **Derived on every read, stored nowhere.** The card already re-checks every two seconds, so midnight and noon need no timer.
- **The update's own gate is reused, not copied.** `isPlanUpdateCurrent` is asked with the day question taken out, so `partner-plan-update-model.js` and its Functions mirror did not change.

**Known limits.**
1. When the partner opens or uses their app after midnight, it publishes the new day, usually with an empty list. That replaces the kept plan at once, as the task asks. `/shared` holds one app publish, so the viewer has nothing older to show.
2. Someone who plans after noon sees "no current-day shared update" from noon until then.

**Alternatives rejected.**
- Return `ready` with a flag: any reader that ignores the flag would show yesterday as today.
- Keep a copy on the viewer's device: it would outlive a withdrawn permission.
- Keep it for a fixed 12 hours: wrong on daylight-saving days.

## 74. An empty new day no longer erases the partner's plan from the night before (TASK-105, December 23, 2026)

**Supersedes one part of #73:** "An empty plan counts: for the new day it replaces the old one", and its known limit 1. Everything else in #73 stands. **Owner decision, 2026-12-24 UTC:** an EMPTY new-day plan does not replace the kept plan.

**Context.** `/shared` holds one app publish. Opening the app after midnight, a reload, a reconnect, a logged-time change or any AI plan command wrote an empty new day over last night's list, so the plan was usually gone before anyone had planned.

**Decision.**
- **Each publisher sends the previous day's list itself, as `previousDay` ({dateKey, tasks})**: the app in `partnerView`, the Function in `planUpdate`. It is read from the publisher's own plan records, never copied back from `/shared`, so ticks, moves and deletes made in the app are right. Fields: id, title, when, done. No progress labels.
- **Sent only when it can be shown:** daily sharing on, today's list empty, before noon in the publisher's timezone (`keptPreviousDateKey`). This is narrower than sending it beside every list: less private text is stored. After a first task made by AI, the app's older list stays in the shared data, not shown, until the app next publishes.
- **The source that decides today also decides the previous day.** A plan update that knows yesterday is empty is not overruled by an older app list.
- **The viewer applies day and noon again on every read** (#73's `notCurrent`), so a field left after noon is harmless. No timer publishes; the next ordinary publish drops it.
- **"The previous day" is the day that contains yesterday's local noon** (`PlanAuthority.dayForCalendarDate`; `dayAtNoon` in the Function), unless it is still running. So a personal day that starts at 05:00 or at 18:00 gets the right label.
- **Optional field, same schema versions.** Older viewers drop it and show the empty day as before. An older publisher sends none and is shown as before.

**Known limits.**
1. The AI part works only after a separately approved Function deploy. Until then AI commands do not touch `/shared` at all.
2. If yesterday's record alone cannot be read, the Function still refreshes today, without the previous list.
3. The card says the partner "hasn't shared a plan for Thursday yet", also when a first task was shared and then removed.
4. After unlinking, nothing is published, so the node keeps its last content, as today's list always has. The rules refuse the former partner's read.
5. AI cannot tick a task of a day that has ended: the Action API refuses it (409 `PAST_TARGET_IMMUTABLE`), with or without the Function deploy.
6. Turning daily sharing on in the morning also shares last night's list while the new day is empty.

**Alternatives rejected.**
- Not publishing an empty new day: logged time and priorities would go stale, and an emptied day could not be told from an unopened app.
- Copying the old list from `/shared`: it would keep tasks that were since deleted, and outlive a withdrawn permission.
- Keeping a copy on the viewer's device: rejected in #73.

## 75. The Brain Dump screen is built once and patched row by row; one tap sorts (TASK-108, December 24, 2026)

**Context.** Sync can redraw the Brain Dump screen at any moment. The old view replaced its whole HTML each time and then tried to put typed text back. Sorting one thought took three taps (two Yes/No answers and "Save classification"). (#74 is used on another branch.)

**Decision.**
- **The frame is built once and rows are keyed by capture id.** A redraw changes only the parts of a row that differ, and never replaces an open form. Typed text, the day picker, focus, caret and reading position survive because their elements survive.
- **One tap stores both answers.** Do first, Plan it, Hand off and Maybe later are the four combinations of important and urgent. They go through the same `triageCapture` as before. No stored field or rule changed.
- **A sorted item can be moved.** The model and the rules already accept new answers for a triaged capture that has no claim. The move is withheld while an action is unconfirmed or a claim is outstanding, so a claimed item never changes under its promotion.
- **A second tap at the same spot is ignored if a different control has moved there, until 350 ms after that change was painted.** Counting from the first tap ended too early on a slow phone (round 2). After a tap the next item opens in the same place, so a double tap would sort a thought nobody has read. A held Enter is ignored for the same reason.
- **The hand-off action asks for a name in the row, not in a browser prompt.** Cancel now cancels. Cancelling the old prompt still handed the item off. The action is called "Give to someone"; "Hand off" is only the group's name (round 2).
- **An edit saves only the fields that were changed here (round 2).** A form that stays open through a sync can hold old values, so sending all fields undid another device's change. A field nobody touched follows the update. If both devices changed the same field, both texts are shown and Save waits for a choice.
- **When an item leaves the list by itself, focus never goes to another item's control (round 2).** The next keys were meant for the old one. Focus waits on the group's heading, and letters, Space and Enter do nothing there; the app opens its Log on a plain "l". Focus moves on to the next row only after the user's own Archive, Give to someone or sort. After Do today and Add to plan it does not, because the answer comes later.

**Known limits.** An edit whose capture was reopened on another device cannot be saved, because it is no longer handled. It stays visible with a note, so the text can be copied. If this device has not yet heard of the other device's change when Save is pressed, the newer whole record wins, as before this task: sync compares records, not fields.

**Alternatives rejected.**
- Keep replacing the HTML and restore values: every new field needs its own restore code, and an open native date picker closes anyway.
- Skip redraws while something is focused: the list would show old state, and withheld actions could stay available.
- An Undo after each sort: moving the item does the same with no new state.

## 76. One planning streak and "planned and done", derived from the plan records, with one cutoff per date (TASK-107, December 24, 2026)

**Context.** The old streak counted a day only when its plan was confirmed in the app before midnight. Both people plan between 05:00 and 11:00 for the same date, and plans made with AI never write `preparation`, so neither earned a day. **Owner decisions, 2026-12-24:** plan by noon of its date, by hand or by AI, adjustable; every planned task counts; a day late is "done late"; a moved task counts only on its new day; no routines; the partner sees numbers only, while daily sharing is on. (#75 is reserved for TASK-108.)

**Decision.**
- **One cutoff per date.** The person's own Plan-by deadline revision that governed the date, else noon in the plan's own timezone. It decides three things: was a plan made (streak), was a task planned or added, and, taken from the NEXT date, was it done or done late. A later deadline never re-judges an earlier date. Dates before the first revision use noon; until now they were left out. The FIRST saved deadline follows the same rule: when noon of a date came before it was saved, noon governs that date, and so also the end of the day before. Stored deadline records are not changed.
- **Never `updatedAt` of a live task.** A tick overwrites it, so finished tasks would drop out and the percentage would fall towards 0%. A task's planning time comes from facts no later edit changes: its move to this day, the time in a hand-made id, or the preparation that lists it. A task without such a time (AI, Brain Dump, older carried tasks) follows its DAY, the same for done and not done.
- **The day's plan** was made at the earliest of those times, the first confirmation, or a calendar record's `createdAt`. `createdAt` counts only when the record holds a task, because AI creates the record first.
- **Unknown stays unknown.** A day without any proof is left out of the counts and named, also when its plan was confirmed after the cutoff. An unknown day adds nothing to the streak and does not break it silently: the count stops there, shows "At least N" and names the day. When unknown days could make the best streak longer, it shows "at least" too. Today is unknown as soon as its cutoff has passed without proof.
- **Moved away and back after the cutoff.** The first planning time counts only when the records prove that the task started on this day: this day and the day it came back from are the only ones that hold a record of it. In every other case the time of the last move counts, so a task made on tomorrow's plan and moved to today in the afternoon is "added during the day".
- **Removed tasks (owner, 2026-12-24: "deleted tasks don't count").** A task removed BEFORE its day's cutoff was never part of the plan: it is not counted, and a day whose only tasks were all removed by then has no plan, also when it had been confirmed. Removed at the cutoff or later, it counts as planned. `removedBeforeCutoff()` in `planning-numbers.js` is the only place that decides it. It reads the removed record's `updatedAt`: nothing edits a removed task, so there, and only there, that is the time of the removal. A removal without a time makes the day unknown, like other old data without proof. A move's leftover copy is not a removal. A carried copy that is taken back before its day's cutoff gives the task back to its first day.
- **Sent only when known (review, round 2).** `publishSharedAccountability()` sends the numbers only when every plan store, the deadlines, the settings and the server check for late completions have answered for the signed-in account since the last connect. An empty answer is an answer. Until then all other shared data is sent at once with an `update()` that leaves `partnerView/planning` as it is. So a new device never replaces good numbers with half-counted ones, and 120 stored days cost 2 or 3 writes, not 121.
- **Full storage (review, round 3).** Settings and plans that arrive but cannot be saved on this device still count: they are in memory, and the server sends them again at the next start (`keepRemoteCopy()`). So a full device keeps sharing the day. Calendar plans, personal-day plans, deadlines, off-days and day boundaries are read back from storage. If one of those cannot be saved, the numbers would be wrong, so they are not sent (`historyLoaded()`, `historyKept()`) while everything else is.
- **Tasks finished after their day** go through the TASK-018 completion record and never change the item. The numbers read the last confirmed receipt. Without this, everything finished between midnight and noon would count as not done.
- **Pure module `planning-numbers.js`**, clock and timezone passed in. `PlanAuthority.planningNumbers()` collects the days once a minute at most, and at once after a plan, deadline, off-day, completion or account change. `planningStreak()` and `PlanAuthority.streak()` stay as functions, but no screen shows them.
- **New shared field `partnerView.planning`:** `{streak: {current, best, unknownBefore?, bestAtLeast?}, days7, days30, through}`; each window has `planned, done, late, added, addedDone, days, unknownDays`. Whole numbers and dates, no text. `updatedAt` says when the numbers were known to be right. The partner's card reads its age from that and not from the rest of the node. It is not part of the comparison that decides a write, so time alone writes nothing; unchanged numbers are confirmed with the next write or once a day. Sent only beside a shared daily list. The same check runs when it is sent and when it is read, and an impossible set is refused whole. Same schema version: an old app drops the field.
- **A deadline conflict pauses everything,** streak and counts, on every screen.

**Known limits.**
1. An AI or Brain Dump task added in the afternoon to a day that already had a plan counts as planned. The help text says so.
2. The same blind spot after a removal: when every task of the morning was removed before the cutoff and an AI task was added in the afternoon, the day still counts as planned. Marking such days unknown would hit every day on which someone deletes one task from an AI plan. Two devices that both remove a task keep only the later time.
3. The partner's numbers change only when their app publishes. AI changes alone do not refresh them. Old numbers are marked.
4. Late completions are read from the server after the app opens. Until then, and offline, those tasks count as not done on the person's OWN screen, as they also show under Unfinished. The partner is not sent such numbers: they wait, and a failed check repeats itself after 30 seconds, then slower, up to every 10 minutes.
5. A legacy plan that was never confirmed keeps no timezone, so the account's current one is used.
6. A first deadline saved in the morning for later the same day (09:00 for 20:00) starts the next day, as a changed deadline does. Settings says so.
7. A task moved to another day and removed there before that day's cutoff counts nowhere: it left its first day by the rule for moves, and the new day by the rule for removals.

8. After a plan record could not be saved, the numbers wait until the app is opened again with free space. Trying every minute would download the whole plan history each time. On a new device with full storage the own card keeps saying that plans are loading.

**Alternatives rejected.**
- Reading the AI receipts for exact times: needs new rules or a Function.
- Writing a planning time into items: past days would stay unknown, and stored plans would change.
- Showing 0% for unknown days: a false statement about the person.
- Removing the partner's numbers while a new device loads: good numbers would vanish for no reason that the partner can see.

## 77. The five tabs get their look from one scoped layer, not from the shared classes (TASK-109, December 24, 2026)

**Context.** `.card`, `.btn`, `.page-title` and `.page-header` in `style.css` are also used by My Day, Settings and the dialogs, which had to stay as they are.

**Decision.** `tabs.css` loads after `style.css`. Every rule starts at `.tb-view` (a class only Week, Trends, Life, Learning and Career carry), at a `tb-` class, or at one of those views' ids.
`DESIGN.md` describes the tokens and the parts. A later tab (TASK-110) joins by taking the class.

**Consequences.**
- The older rules for these views in `style.css` stay, unused or overridden. Remove them when no other view needs them.
- Week and Trends take calendar dates (`YYYY-MM-DD`) and format them in UTC (`formatDateRange`), so a device in another timezone cannot show another day.
- Shown words changed; stored values, ids, handlers and the sums behind the numbers did not.

**Rejected.** Changing the shared classes (it would restyle My Day, Settings and the dialogs in the same step), and a separate stylesheet per tab (five copies of the same parts).


## 78. One week has one name; an old name is translated when read and never rewritten (TASK-113, December 24, 2026)

(#76 and #77 are used by TASK-107 and TASK-109.)

**Context.** `getWeekKey` took the year from the calendar date. The week of Dec 28, 2026 to Jan 3, 2027 was `2026-W53` until Dec 31 and `2027-W00` from Jan 1; the week of Dec 29, 2025 was `2025-W53` and then `2026-W01`. A plan or review saved under one name was missing while the app looked for the other. Records under both kinds of name exist, and a device on the old version keeps writing them for a while.

**Decision.**
- **The ISO name.** The year is the year of the week's Thursday. Only days around New Year change name.
- **An old name means exactly one week.** `Y-W00` is the last week of the year before. `Y-W53`, in a year without 53 weeks, is `W01` of the next. `canonicalWeekKey` translates on every read. No stored record is rewritten, moved or deleted, and new saves use only the right name.
- **When both names hold a review (or a plan), each part is decided on its own:**
  1. The copy under the right name is in effect: it fills the form and gives the "this week" suggestions. An empty copy never hides text, so then the old-name text is in effect.
  2. A different text under the old name stays in History, in the same week card, as "another version, saved <date>". The form's saved line says so.
  3. The same text under both names is shown once.
- **Not "the newest wins".** The old version shows an empty form when it looks under its other name, and leaving a field there saves that empty or partial text with a newer time. It would hide the full text. Also, a save writes the right name, so if the form showed the old-name copy instead, saving it would destroy the right-name copy.
- **A save writes its own part** (the review fields, or `plan`) **and then what the server lacks.** When the server has confirmed the save, its copy is compared with this device's: a part the server has not, or has with an older save time, is sent too (`sendUnsentWeekly`). This covers a plan saved without signal before the app was closed. An unknown server copy is never taken as empty, and equal times send nothing. Connecting alone sends nothing: a device whose clock is ahead would overwrite newer edits. A record under an old name is only completed, never replaced. Incoming records are merged part by part, newest save time first. Writing the whole record replaced the other part with whatever this device remembered.
- **A plan save also moves the record's `_savedAt`.** The old version compares only that field. Without it the old version keeps its earlier copy of an edited plan, and writes that copy back with its next review.
- **A save changes only fields typed in on this device** (round 2; before, a changed form was held once and the next save replaced everything, and leaving the next field counted as that save). Every other field first takes in the text saved elsewhere. A field typed in here whose saved text another device changed meanwhile is held: the other text stays saved and in History, a message and "not all saved" say so, and pressing Tab or Save again changes nothing. Typing releases it only after that message was shown for the text that is saved now (round 3): opening Trends again holds a field without a message, and a newer text must be announced too. After the message, a changed text replaces the other one. A field put back to what it was, or emptied after the message, gives way: the other text comes into the field and nothing is saved over it. Emptying the field once more, now that the text was seen, saves it empty. The other fields are saved meanwhile. The same rule holds for the review and the plan.

**With the look of TASK-109 (#77).** "History" above is the list "Saved reviews and plans", whose weeks are folded shut. A week that holds another version, or a text that holds back a save, is drawn open, because the messages send the reader there. This also holds for a week the user closed before; closed again after the message, it stays closed until the next one.

**What a device on the old version sees.** From Dec 25 to 27 its "next week" form, and from Jan 1 to 3 its "this week" review and suggestions, are empty when the text is under `2026-W53`. Its History shows the text with the right dates all the time. From Dec 28 to 31, and from Jan 4, both versions use the same name. What it saves under `2027-W00` is read here as above.

**Known limits.**
1. An old version that was offline can still write its whole record over a newer plan on the server. A device on this version keeps the newer plan and sends it with its next save for that week.
2. A part saved offline and then lost from the send queue by a reload stays on that device until the next save for that week there, of either part. (Corrected in round 2: the first text here described only a review followed by a plan. The usual order is the reverse, because a week's plan is written the week before.) If a save from another device arrives first, a device on the old version replaces its unsent part, as before.
3. In a week with two names, text cleared under the right name comes back from the old name.
4. A stats line stored under an old name covers only the days of that name. It stays as it was saved.
5. History shows the newest 12 weeks, as before.
6. The part the server lacks is sent only after the server has confirmed the save. If the app is closed between the two sends, that part stays on this device until its next save for that week (as in limit 2). Nothing is lost from the device.
7. "A save changes only fields typed in" holds for what this device knows. Every save writes the whole review or the whole plan, so a save made without signal carries the other fields as this device last saw them. A field filled on another device in the meantime is replaced by that older text, or emptied, when this device reconnects. Main does the same.

**Added 2026-12-28 (TASK-130, TASK-131).**
- **A save gets a time later than every time known for what it replaces** (`weeklySaveTime`): this device's clock, or 1 ms after the latest time of that review or plan and of the record's `_savedAt`, here and in the server's last known copy. Before, a text saved after one from a device with a fast clock had an earlier time, so that device ignored it and later sent its old text back. The server's `_savedAt` counts too, because `sendUnsentWeekly` can move it past the one kept here, and the first versions compare only that. The holding rule above does not look at this: a newer text that arrived is still held.
- The date in "Saved ..." is this time. After a text from a clock that was a day ahead it shows that later date, until the real date has passed it. Correcting the time instead would make the other device ignore the save.
- **With the same time and another text, the server's copy wins on every device** (`mergeWeeklyRecord`, review of e1fd89a0, M1). Two devices that know the same fast text and have not heard each other both save with "1 ms later". Now all end with the copy that reached the server last, also after a reload. Text typed but not saved is held against it as against any newer text. A record without a usable time keeps its old rule. While every clock is right, save times and merges are exactly as before (`week-names.test.js` compares them with the old rule).
- Limits, all only after a text from a clock that was ahead, until the real time has passed it:
  1. A save made before this device has heard of the text with the later time still loses against it; so does a save made on a device on an older version. An older version also keeps its own text at the same time.
  2. **Several saves count more than a later one.** A device that saved three times has a time 3 ms later, one that saved once, afterwards and without hearing the first, 1 ms later. The first one's text stays or comes back, without a message.
  3. At the same time the last copy to reach the server wins, not the last one written: a save made without internet can replace one that was written later.
- Rejected for limit 2: "when both times are ahead of this clock, the server's copy wins". A device on an older version that writes the old fast text back would then win over the new text, which is the fault of TASK-130 again. Also rejected: storing the real save time or the shift in the record. It needs a new stored field, and devices on older versions would neither write nor read it.
- **What the save on leaving a review box draws waits until the press that left the box is over** (`afterPress`). The list below got shorter, or the "Saved" line above needed a new line, and "Save plan" moved away under the press. The save itself does not wait.
- **A press on "Save plan" counts when the page moved and the pointer did not** (less than 10 px, and still where the button was). When the button itself did not move, sliding off it cancels, as everywhere. A press also ends when the window loses focus, the browser cancels it or the page is hidden.
- **"Saved" is hidden while the form holds unsaved text**, and the plan says "Not saved yet" beside its button. "not all saved" stays visible. A save that this device cannot keep (storage full) changes nothing, is not sent, and says so; the text stays in the box. Before, the page called it saved after the next redraw. "Saved" means kept on this device; without internet the server gets it later.

**Alternatives rejected.**
- Copying old records to the right name: a second device on the old version would write the old one again, and red-zone data would be rewritten.
- Looking under both names only around New Year: more special cases, and last year's records would stay split.

## 79. A full device keeps its last room for presses, and the first download is stored once (TASK-120, December 25, 2026)

**Context.** Chromium gives the app 5,242,880 characters of local storage. The accounting record could fill all of it. A Start or Stop then existed only in the open page, and a reload lost it. A new device stored every entry a third time (its first download, kept as evidence) and showed nothing above about 4,200 short entries.

**Decision 1: the record may not use the last 200,000 characters.**
- A record write that grows and would leave less counts as "storage full": nothing changes, the change waits, and it is tried again. Presses have their own small slots and may use that room. They do not count against it, so they never move the line.
- A write that does not grow is never refused. A write that finishes a change the server already has may use up to 30,000 of the room, because planning and sending needed full room before.
- **A device already past the line when it updates** keeps half of what is left, at least 60,000. What it could send yesterday it can send today. The line is stored in `ta3-accounting-room-v1` while less than 600,000 are free, and decided anew after that. Below 60,000 it only keeps presses. A stored line that cannot be read, or is below 60,000, counts as not decided.
- Before anything waits, the record is made smaller, one step at a time: the copy of the first download, the spare entry cache (`releaseSpareEntryCache`, only when the confirmed log is proven to hold it), the verified history cut of Decision 47.
- The app's own background work (check-in ping, live PC time, scheduled blocks, phone usage) stands back while the record has no room. Waiting, it would make the app refuse the person's Stop. Nothing is lost: the running session keeps its start. Offline the check-in ping stands back too (#84). Phone usage first tries to send once, because "full" may be over by then.
- Heartbeats of a waiting Start are reduced to the newest, so a long session cannot use up the room.

**Decision 2: a device with no older local time stores the first download once.**
- The rule: every source cache was empty, the frame held no entry or redemption, and no record of an older version's caches is kept beside it. Then the first download is captured without its copy of the server's entries. Otherwise the full form stays as evidence, byte for byte (Decision 44).
- **A device an earlier version filled or left stuck** gives that copy back when its record is full: waiting in its slot, waiting in the queue, or applied. The complete original is first written to the on-device archive and read back byte for byte. If that fails, nothing changes.
- **The two existing switches stay off.** `ref-first-hydrate` keeps only a fingerprint of the server's entries. If another device writes one between the download and its use, the fingerprint no longer matches and the first load is refused for good. `strip-first-hydrate` drops the copy without an archive, and also on devices with older local time. The rule above gives the same room without either.

**Decision 3: one lasting message** in the status dock, made from what is stored, so a reload does not hide it. A new device whose first download does not fit has a small record that looks as if it had room; there the last try to send decides (`lastDrainFull`). It counts what the person did; an automatic refresh that waits beside it is held just the same but not counted. The list of waiting changes opens on request. One early notice below 600,000 free characters, "almost full, still saved and sent", only while there is room to send. At the line, while nothing waits yet, it says instead that new time is saved but not sent until there is room. OK puts each of the two away for a week. The spare entry cache counts as free there, because the app removes it by itself. "Keep server version" is not offered for a change that only waits for room.

**Decision 4 (round 2, Tech Lead decision): on a full device a new action that would block later presses is refused before it is kept.** The app takes a Start or Stop behind a waiting Start or Stop, and since round 4 behind a waiting end or log by hand (decision 5), but behind anything else that waits it takes nothing. On a full device that wait has no end, so one Break cost every later session. Now such an action first frees what a send would free (`makeRoom`). If there is still no room, nothing is kept or changed, and the app says so: "Storage is full, so a break can't be saved. Your session is still running. Start and Stop still work." The rule: refuse only what the person can simply do again later. Never refuse what ends or records time already spent.

| Action | Before round 2 | Now |
|---|---|---|
| Start, Stop (also "Resume" and "Stop" after a crash, for a session that itself still waits) | kept; later Start and Stop go on | the same |
| Break, Away chosen by hand | kept, then blocks all | **refused**; the session runs on. Near the line too: it begins only when there is room for its end as well (round 4) |
| Switch, Start on another task while one runs | kept, then blocks all | **refused**; the session runs on |
| Focus: start, or from a running session | kept, then blocks all | **refused**; the Focus screen does not open. From a running session, Away or a break it takes three changes (that one's end, Focus, and the end of Focus), so the room of all three is asked before the first; from nothing, of two (round 4) |
| 25-minute sprint in a running session | kept, then blocks all | **refused**; the interval goes back |
| Take over a session or Focus from another device | kept, then blocks all | **refused**; it runs on there. Focus is taken over only with room for its end too |
| Undo | kept, then blocks all | **refused**; the Undo button stays |
| Edit an entry, "update the others too" | kept, then blocks all | **refused**; the form stays open with the text. When the edit fits and the others do not, the edit is saved and the words say so |
| Delete, clear a day or all, rename an activity, repair entries | kept, then blocks all | **refused** |
| End of Away, a Break or Focus work; leave Focus; end a Focus break | kept, then blocks all | kept: it ends time already spent. Since round 4 it counts at once, and later Start and Stop go on |
| Switch pressed during Away or a Break | kept, then blocks all | kept, for it ends that Away or Break too; later Start and Stop go on (round 4) |
| Focus or Away pressed during Away or a Break | kept, then blocks all | **refused** without room for the new one's end (round 4). The Away or Break can be ended by itself |
| Stop pressed for a session on another device; Stop of a Break without logging | kept, then blocks all | kept: it ends a session; later Start and Stop go on (round 4) |
| Log by hand: check-in answer, full form, past block, quick log, same as last, sleep, scheduled block | kept, then blocks all | kept: it records time already spent; Start, Stop and the ends go on behind it (round 4) |
| "Log this time" on a change kept for review | kept, then blocks all | the same: it records time already spent |
| "Timer was running", answer "I closed it", for a session the server has (also offline) | kept, then blocks all; the question stayed open | kept as an ordinary Stop at the time of closing, so Start and Stop go on; the question closes at once |
| The same question, answer "accidental" (also offline) | kept, then blocks all; the question stayed open | **nothing is kept**, because it records no time; the question closes and the session runs on |
| A finished learning step | kept, then blocks all | the same: it records time already spent |
| Check-in ping, automatic log, live PC time, scheduled blocks, phone usage | stands back, found again later | the same |

**Decision 5 (round 4, review 120-11): an end that waits counts at once.** Decision 4 let an end be kept and then block everything. The card went on with "Away" for days, a second press got "Away is still on", and the next task could not be started.
- *A begin needs room for its end.* The app asks for 32,000 characters for Away, a break and Focus, and 48,000 for Focus out of something that runs. That alone is not enough: other data can fill the device in the middle, the released version may have begun it, and offline the end always waits.
- *So the app works out what a waiting end leaves.* `accountingWaitingBefore()` goes through what waits, oldest first, with the same functions that later write it to the server, and gives the state after it: nothing runs, or the work that a break interrupted. Screens and guards ask `shownTimer()`, as for a waiting Stop. The next Start or Stop names the end as what it follows and is sent after it.
- It does so only for this device's own ends and logs by hand. The list is `WAITING_ENDS` and `WAITING_LOGS`; a new kind of end belongs there. A waiting begin (Away, a break or Focus begun offline), an edit, an undo or a delete still blocks, as before.
- *What the person reads:* "Away has ended. That is saved on this device and is sent when there is room" (or "when you are online again"). A second press: "has already ended", and nothing is kept a second time.
- *Focus and its own phases.* On a full device or offline the end of a work round and of its break wait too. Leave then ends the round that runs, behind those, with its own time. After a reload the session goes on in the round it was in.
- *An end only the open page holds* (not even its own characters fit) is lost if the page closes, so that state stays on, as with a Stop. Card and message say "is not saved yet, keep this page open".
- *When the server says something else.* If another device ended the same Away or break, what was pressed here is kept for review with "Log this time". For Away this is new: the stale end used to block for good, also in the released version.
- *Rejected:* refusing the end (that loses time already spent), and showing the end but still blocking the next Start (the 30 minutes of the review would still be missing).

**Decision 6 (round 5, review 120-13): a change that is not decided yet never makes the page unreadable.** The page works out what waiting presses leave (`ordinaryProvisionalState`). It followed a press back to the one before it and looked for that one only among those still in line and those already sent. When another device had ended the same session first, the first Stop here was neither: it had just been put aside for review, with the next Start and Stop still behind it. The page then counted the whole record as unreadable. Nothing was sent or taken any more, and "Check now", a reload or free storage did not help.
- *Now:* such a press is also looked for in the queue and in the slots. If it is there, what follows it is "not decided": the screen asks, nothing is guessed, and sending goes on and puts the later ones aside too, with their own times and "Log this time". Only a press that is nowhere on the device still counts as unreadable.
- A phone that is already locked is free as soon as it opens this version. Nothing it holds was damaged.
- *Every path has the same cause and the same cure:* Stop, Away (also ended by a new task), a break, a check-in, a log by hand, a session resumed after a crash. Tested on a full device and offline, pressed before and after the other device's end. Focus never locked (see limit 12).
- *"Keep server version" is not offered for an end or a log by hand that can still be sent.* It is meant for a press the server contradicts. Pressed on one that was simply waiting, it had nothing to compare with: the press was neither sent nor given up, and everything behind it stood still. Nothing is lost by leaving it out: the end is sent by itself.

**What the screens go by (review round 2).** A Stop can wait for days on a full device, and all that time the confirmed session still runs. `shownTimer()` answers what the person did: what a waiting Start or Stop leaves, else the confirmed session. Every screen and every guard for a new Start asks it (My Day card and rows, Start on another task, chips, Mark done, links, the big button, routines, learning). Three things still go by the confirmed `running`: writing a change, taking over a server state, and the gaps of untracked time, which would otherwise offer the waiting session's time to be logged again. A Stop that only the open page holds is different: closing the page loses it, so the session still counts as running and keeps its Stop (#80), and the card says "Stop not saved yet". If the server says something else (a conflict), the confirmed session counts until the person decides.

**The words.** "Start and Stop still work" is said only while one Start and one Stop still fit (8,400 characters). "Nothing was changed" is not said when an earlier step of the same press did change something.

One that needs more than the 16,000 characters of a normal change (very many entries at once) is measured by its own size: about 1.5 times that, measured with 10, 100 and 400 entries. So a very large delete is refused also where a small one still fits. Before, it existed only in the page and blocked everything.

**With the skipped readings of #80 (TASK-115).** The two do not hide anything from each other.
- A command still waits in the same three places: held by the page, an intake slot, the queue of the record. This decision adds none. A refused action is in none of them, because it was never kept. So `waitingSnapshot()` needs no new place.
- #80 remembers one thing: this exact text was read, validated and had an empty queue. Everything here that changes the record (`lighten`, the history cut, a send) writes another text, and a waiting command is in the queue or in a slot at every moment of it. So the next question reads again, in every tab.
- "The record is read once per look" (`lightenFirstDownload`) never uses that memory. It reads the record itself, and again after every step that waited for something, before it replaces anything.
- `lastDrainFull` compares the record's generation, not a remembered answer.
- Tests: `accounting-room.test.js` ("with TASK-115") asks both tabs after every storage write on a full device; `accounting-idle-read.test.js` lets another tab write between the two reads of one question.

**Why 200,000, and why not less (asked in review round 2).** The room is for presses that wait, and it is the only thing between a full device and lost time.
- One waiting session takes 7,400 to 7,900 characters. Measured from the line: 26 sessions at 230,000, 15 at 120,000, 7 at 60,000 (review round 3; the 11 written here before was wrong). Seven sessions are one or two days of work.
- A smaller line gives little. On a long-used device, where old evidence is trimmed, a sent session costs 830 to 1,290 characters, so 140,000 less reserve is 110 to 170 more sent sessions, once. After that the same device has room for 7 waiting sessions instead of 26.
- Sending into the room is not safe as it is. Where nothing can be trimmed yet (fewer than about 50 finished changes, or no IndexedDB) a sent session costs 8,700 to 25,500 characters, more than the 7,900 it frees. A send may also bring in entries of other devices, edits and refreshes, which free nothing.
- So the line stays. A safe version would let only a waiting Start or Stop be sent into the room, only where the trimmed record is proven to end smaller than before, and hold back refreshes in the same queue. That is a task of its own. TASK-055 step B2 removes the cause.
- The cost: the device stops sending about 240 short or 155 long entries earlier than the previous version. One already past its line sends nothing more, though the previous version still would for a while. Nothing is lost; it is not on the other devices.

**What the previous version sees.** The record's format is unchanged. The light first download is an ordinary one, and the digest form is known since storage-growth A1. It ignores the new small keys (`ta3-accounting-room-v1`, `ta3-room-notice`, `ta3-room-notice-full`). It does not keep the room, so the old loss is possible again there, also in an old tab beside a new one.

**Known limits.**
1. This does not raise the limit of a device in use (TASK-055 step B2 does).
2. Start and Stop go on only as long as the kept room lasts. A press takes 2,800 to 4,200 characters. Measured: 230,000 free holds 26 sessions, 120,000 free 15, and 60,000 free (the smallest line) 7. After that a press exists only in the open page, as before this task, and a reload loses it. Nothing in the app makes room then, because a delete needs room too. The message says that the page must stay open.
3. After a change that waited before the device became full and is no end and no log by hand (an edit, an undo, a begin), after "Log this time", and while a press exists only in the page, the app takes no new change until there is room, not even Stop. That is the rule for offline use too. The message says so, and the running session goes on.
4. At the line, new entries from other devices may not show on this device. The message says so when nothing else waits.
5. 5,242,880 is Chromium's number. A browser with less behaves as before: its own refusal comes first.
6. Without a working IndexedDB (some private windows) a stuck device stays stuck, unchanged. One that never answers counts as not working after 5 seconds, until the next try; the account lock is held no longer than that.
7. A device with less than 60,000 free stops sending at once, where the live version still sent at 40,000. It keeps the presses instead.
8. The line is not decided anew when an older version used up the room in between: the new version then keeps presses and sends nothing until there is room. The cures work only for the account that is signed in.
9. A new device that is offline right after a reload does not know yet that its download did not fit; it shows the older text until it has tried once.
10. The old version's phone-usage requests carry a copy of all entries on Android phones with usage access. That lowers their limit and is not changed here.

11. Away, a break or Focus begun *offline* still waits and blocks as in the released version: the screen shows it only after the server has it. On a full device it is refused instead.
12. *Settled by TASK-128 (#85).* Leaving a Focus session that another device had taken over stayed an open conflict, everything pressed after it waited behind it, and "Keep server version" could not close it. The live version 6ae42cb does the same.
13. The gaps offer no time of a session the server already knows. A session started *and* stopped while everything waits is offered as untracked (review round 3). Logging it is refused, so nothing is doubled. The released version does the same offline.
14. The desktop companion shows only what is confirmed, so an ended Away stays there until it is sent.
15. **Never go back to the plain earlier version (review 120-14). Go back only to the build on branch `way-back-task-120`; with TASK-127 (#84) in the release, only to `way-back-task-127`, which contains it. TASK-120, 127 and 128 go live as one release, so there is one build to go back to: `way-back-task-128`, with the same app files (#85). When the offline opening (#83) is live too, go back to `way-back-offline-opening` first.** The versions before this one do not know a press that follows a waiting end. They send the end, stop at the press behind it and then take no new time. The way-back build is the privacy release (e83c715) plus what is needed to read, show and send such data; it takes new presses meanwhile, and going forward again works. Tested with real presses on it, on a full, an offline and an ordinary device. It has no reserve of storage: when a device is really full a press may again exist only in the open page. A device that did run on a plain earlier version gets free with either build. Steps: docs/RELEASE_WAY_BACK_TASK_120.md on that branch.
16. "Timer was running" takes one answer by a flag and by closing at once. Either alone is enough, so no test turns red when the flag is taken out.
17. "Keep server version" that was already pressed on a waiting end or log by hand with an earlier version leaves that change undecided: it stays on the device with its own time, readable, but it is not sent and offers no "Log this time", and what was pressed after it waits. No device is known to be in this state. A way out needs its own rule for giving up such a press.

**Rejected.** A dummy "ballast" key that is deleted when room is needed (two tabs can both delete it, and a crash between delete and write leaves none). Counting waiting presses as used room (each press would then move the line). Refusing at once on a device past the line (it would stop what works today).

## 80. When the accounting record is not parsed again, and one redraw per download (TASK-115, December 25, 2026)

(#79 is taken by TASK-120.)

**Context.** My Day asked for each planned task, every 2 seconds, whether a timer started offline runs. Each question read and parsed the whole accounting record (2.5 million characters with six months of data), 30 % of the page's busy time after opening. A new device redrew every plan surface once per downloaded plan day.

**Decision.**
- **One question per refresh.** `runningPlanItemId()` names the running plan item. A list compares its rows with that answer.
- **"Nothing waits" may be answered without parsing, and only that.** All of these must hold, checked on every question:
  1. The page holds no failed capture of this account.
  2. No intake slot of this account exists. A Start by another tab, or by this page a moment ago, is there before it reaches the record.
  3. The stored text is, character for character, the one that was already read, passed the full validation and had an empty queue.
- **The slots are looked at before the record.** An import saves the record first and removes the slot after, so a command that moves in between is found in one of the two.
- **No result is remembered while something waits.** Then the record is parsed, once per question, as before. The Stop of a running task never comes from a remembered answer.
- **The text decides, not an event or this page's bookkeeping.** Storage events do not reach the page that wrote, and can be late. A damaged record is another text, so it is parsed and throws, as before. The memory is per account and belongs to the page: a reload starts without it.
- **The spare text is the string the validation already keeps.** No second copy of the record and no cache of entries.
- **Plan download:** all days are merged first, each on its own as before, then the app redraws once before the call returns. Only plan days wait for that redraw. A cutover heard in between is announced at once, because its callback also starts sending older offline work.

**Known limits.**
- While a command waits (offline, or held for a decision) every refresh still parses the record once.
- Comparing the text still reads it from storage on every question; in the measured reopen on a PC that took about 1 ms in total (cpu-branch-m6-pc.cpuprofile).
- `accounting-command.js` got a new release token. With the old file from a browser cache the page would call a function that is not there, and logging would pause.

**Alternatives rejected.** Remembering the parsed record (a caller could change it, and it is large); a changed-counter in storage (every writer, also an old app version in another tab, would have to keep it); skipping hidden tabs at sign-in (another account's text could stay behind).

## 81. The sharing text is held to the published record, and shows what the server has (TASK-118, December 25, 2026)

(#80 is TASK-115. This one was #80 on its own branch, and is called that in its two reviews.)

**Problem.** Settings said "Only your deep hours today are shared" and "Off shares only my top 3 priorities". Both were false. The text and the data had no connection, so each new shared field made the text more wrong.

**Decision.** Words only; nothing that is sent changes.
- `PARTNER_SEES` in index.html holds one line for each thing that is sent. `tests/partner-sharing-text.spec.js` reads the record as the partner, through the real rules, and maps every field to a line. A field without a line fails, and so does a line without a field.
- "Not shared" names only things the test finds missing from the record: with OFF the rest of the task list and the planning numbers; always Brain Dump, reflections and the notes in the time log.
- **The list shows what the server has, not what the tick says.** After a change it is redrawn when the server has answered. Not known yet: the text says the partner may see more, never less.
- **An answer has an age (review, round 2).** An answer that says "more is shared" may be kept. An answer that says "less" counts only while it is known to be true now: the card is open, there is a connection, and the server has answered since both began. Otherwise the text is "Checking. ...". This holds for "the full list is off" and for "there is no partner".
- **Three things are asked, not one:** the own `partnerUid`, the own `/shared`, and the saved tick `rooms/uid_<own>/settings/partnerShareDailyTasks`. "Nothing is shared until then" needs the first to be empty on the server. "Saved" needs the third to equal the tick; if it does not, another device or the assistant's server may send the full list again, and the text says so.
- **The card listens while it is on the screen** (connection, own `/shared`, saved tick) and asks again after each change, because another device or the server can write the record. It stops when the card leaves the screen (`ResizeObserver`: hidden means no size), at sign-out and at a change of account (both redraw Settings). Back on the screen after the phone slept, it asks again. If the server refuses to let it listen, nothing counts as true now.
- "Not shared" is followed by one sentence, because an activity name or a title can carry something over: a task with logged time is in the timeline, and a Brain Dump note made into a task is a task.
- The question to the server is `onDisconnect().cancel()` on the own `/shared` (there is none, so it changes nothing), then `get()`. `get()` alone is wrong here: while a complete record waits to be sent, SDK 10.12.2 answers with the device's own unsent copy. The server answers in order, so after the first answer nothing older is waiting. A publish that starts in between is noticed by `_lastSharedPayloadSignature`, and the question is asked again.

**Known limits.**
1. With ON, the planning numbers are named also in the short time in which a new device does not know them yet.
2. If only one side is connected, the text says what the partner can see, although the rules still refuse them.
3. Internal fields have no line of their own: the task ids (an id made in the app contains the time it was made; an id that starts with `bdp1|` shows that the task came from the Brain Dump) and the format number. The pair record holds the two account ids and the time of the code. A nudge carries the sender's name.
4. While the card is open, a connection that died without a sign counts as alive until the SDK notices it or a question stays without an answer for 5 seconds.
   While nothing was asked, this had no upper time. Since TASK-124 it is about a minute.
5. An activity name no longer stops the choice from being saved (TASK-123). When the server refuses it for another reason, the card says so, the app says "Sync failed" and tries again by itself; the card follows.

**With TASK-123 (privacy release).** The choice of another device can hold over the one pressed here. Then a message says so, and the card shows the list without "Saved": that word is only for the choice that was pressed here (`_partnerSeesChanged: {uid, on}`).

**TASK-124 (#87)** made OFF send less and moved the lines. Known limit 4 has an upper time since then: the card asks again every minute.

**Alternatives rejected.**
- Ask the server every few seconds: traffic without an end, and still late.
- Show nothing until the answer is there: the card would be empty exactly when the reader is offline.
- Return the write's promise from `publishSharedAccountability()`: storage.js is the publishing code and stays untouched, and the promise says nothing about a change made before a reload.
- Make the list from the record on the screen: a new field would appear by its technical name, or not at all.
- Turn the tick back when the server refuses: the choice is saved on this device and is sent later, so an unticked box would be false.

## 82. Settings merge by one rule in both directions; refused names travel as text; in doubt sharing is OFF (TASK-123, December 25, 2026)

(#79 to #81 are used by, or kept free for, TASK-120, 118 and 115.)

**Context.** `settings.activityColors` and `settings.learnedEnergy` have activity names as keys. Firebase refuses `. # $ / [ ]`, control characters and the empty name, and `update()` then throws before it sends
anything. One name such as "Email / admin" stopped every settings change of that account, without a word ("Email / Slack" is one of the app's own default presets). Turning sharing OFF could stay unsent, and the throw also skipped
the partner's update. Such devices drifted apart for weeks: each holds changes, with its own save times, that no other device ever saw.

**Decision.**
1. **Names.** Entries whose name cannot be a key go into one text, `settings/_otherNames` (JSON: map, name, value). All other names stay ordinary keys. So nothing is encoded, nothing can be encoded twice, no two names can collide,
   and an older version reads what it can use and ignores the text. Also in the text: `__proto__`, half characters, and names over 128 characters (the path limit is 768 bytes). Names in memory and on the device are unchanged.
2. **One rule for both directions** (`mergeSettings`). A copy that arrives and a copy that is sent are merged the same way, and every send is a transaction on `rooms/<room>/settings`. The server's newest copy therefore counts at the
   moment of writing, also for a change made offline. The newest save time wins, as before. Each save has an id of its own (`_savedId`): when the account's time is ahead, two devices that did not hear each other both save at
   "the newest time known + 1". Equal times with another id mean that this save never arrived. It is sent with a later time, so all devices end with the last sender. Colours of all names are kept, the newest copy's first. Day templates go by their own time, as before.
3. **Sharing has its own rule: in doubt OFF.** The switch notes its choice (`_partnerShareChoice: {on, at, over}`): `at` in the server's time, `over` the OFFs this device knew at that moment (the last 12). ON holds over an OFF only if it knew
   that OFF, or is more than a minute later. Every OFF is later than the choice it replaces, and has a time that no OFF known here has: otherwise an ON in between would seem to know it. Two copies from before this version that disagree: OFF. An older version changes the value but not the note, so its OFF counts as
   made at its save time, or just after the ON in its note, whichever is later; its ON has no time and does not beat an OFF.
   *The server's time* is this device's clock plus Firebase's `.info/serverTimeOffset`; the last value is kept per device (`ta3-server-time-offset`). A clock can be moved while a device is offline, so that kept value is used in the safe direction only:
   an ON pressed without a connection gets no time and holds only over the OFFs it knew; an OFF pressed without a connection uses it, and gets the time of its arrival once the server has it. Before the first value is known, an OFF is later than any ON.
   A choice made here that does not hold is said, with a button to turn sharing off again, and the message waits in the account's storage until it is answered.
   It goes, from the storage and from the screen, as soon as it is not true any more: the choice changes, here or on another device, or the partner is removed. Without a partner it is not shown.
   A device that is full and could not keep a choice says so, as a message and in the partner card, but only while the server does not have it.
4. **A device with ON does not send the list before it has heard the server** (the settings, and everything changed while it was offline). Before, it sent its old choice to the partner at every start.
5. **A device that was held up shares what only it had, once.** Held up: it has such a name and has not yet shared its settings with this version. Its extra presets, budgets and hidden suggestions are added to the newest copy.
   Its extra day templates are not, because a deleted block could come back and log time by itself: a message names them, with "Add back" and "Dismiss". They stay in this account's storage
   (`ta3-settings-notice`) and are named at every start until one of the two is pressed. On equal save times it sends what differs, because the old version moved the server's time
   together with the templates only. `syncTemplates` no longer does that.
6. **Never silent.** A throw, a refusal and a lost connection all end in `settingsNotSent`: the message "Sync failed, saved locally", again after 30 s (then 1, 2, ... up to 10 minutes) and at every connection. While a send waits for its turn nothing else
   repeats it, except a new change made here or a new connection. Once a change gets through, what waited is sent too. Sync now says "sync retry needed". The partner's update does not wait for any of it, nor for this device's own storage.
7. **What each press sends.** One press must not move another setting back on a device that has not heard the newest copy (offline, or new with a slow first answer).
   - The form in Settings and the sharing switch send the whole copy with a new save time, as before (limit 2).
   - The sleep times of the set-up window go alone (`pushSettings(keys)`, kept in `_pressed` until the server has them): on top of the newest copy, unless that one was saved later than the press. Before, they were sent with the old save time, so other devices ignored them.
   - Presets, budgets and the avatar are kept on the device and sent with its next change of the form, the switch or the sleep times, as before this task. If a newer copy arrives first, that copy holds, as before.
   - Day templates go alone, with their own time. They no longer move the save time of the device's other settings. They wait for a settings write that is under way: an update of two paths inside `settings` during a transaction there
     makes Firebase (10.12.2) forget the transaction, and the change then stayed on the device without a word. 
     Every change made here gets a time later than the version it replaces (`templatesChanged()`), whatever the device's clock says: so a device that heard a list and then changes it always comes after it.
     An empty list normally never wins, because it can be a missing copy. One whose last block was deleted by hand (`_templatesEmptied`) wins until the server has it, and only against versions this device had or heard (`_templatesKnown`,
     in memory, for each account). It also holds against a list with the same time: the time is read after the list, so an old list can come with the time of the empty one that replaced it. Any other empty list still takes the blocks.
     The second copy of the list and its time are two places in the database and are read one after the other. So a list counts only if no other list arrived before its time was read (`_templatesHeard`); the later list then brings its own time. With really equal times
     the list the server got last holds on all devices.
     A list it has never seen is kept, whatever its time: a block too many can be deleted again, a lost one is lost.

**The first start after the update, for devices that drifted apart.** In any order: sharing is OFF if any of them says OFF; reminder times, goals and the like come from the device that changed them last; presets, budgets and hidden
suggestions of all are kept; the newest day templates hold and the others are named. `settings-sync.test.js` runs 400 random histories of 2 to 4 devices; all end equal, stop writing, and never turn an OFF into ON.
The Plan-by deadline is not in these settings: each change is its own record (`planByDeadlineRevisions`), was never blocked by a name, and is not touched.

**Known limits.**
1. For the owner: if one device had sharing ON and another one an older OFF from before this version, it is OFF on both after the update, also when ON was the later wish. The old copies do not say which was later. The switch turns it on again.
   **A device still on the old version (an Android app not yet updated) can turn sharing ON again after an OFF.** It sends its whole copy without looking. If it was offline during the OFF, or has a later save time, the server says ON and the partner gets the
   full list until a device with this version opens or is open; that one turns it OFF again. New code cannot prevent it, so every device has to be updated. An ON pressed on the old version after an OFF does not hold, and an OFF pressed there can lose to a newer copy.
2. Of two devices that both changed something in the Settings form, the later save wins as a whole, as before. The form and the sharing switch send the whole copy, so on a device that has not heard the newest settings they can still move
   other settings back, the time zone included. This is the same as before the task.
3. If the old version had already replaced a device's settings by older ones from the server, those are gone.
4. A preset or budget that was removed on one held-up device while another still had it comes back once.
5. Learned waste names and new colours travel with the next settings change, as before. Removing the last budget does not reach other devices, as before.
6. An OFF pressed offline on a device whose clock was moved after its last connection can lose to an ON on another device, if by that clock it was made more than a minute before it. Random histories: 29 of 2,010 (clocks off by up to an hour) and
   38 of 2,010 (up to 2 years) that ended with a press on OFF. Each was said on that device, and none had been accepted by the server
   (if the app was not closed in the moment between the server's answer and the time of arrival). With an old-version device among them as well, 1 accepted OFF of 2,031 ended ON.
7. An ON pressed without a connection does not hold if there was an OFF this device did not know, also if that OFF was earlier. This is also said. Pressing ON with a connection sets it; beside an old version with a wrong clock it can take a second press.
8. With equal save times, a held-up device whose only difference is the time zone neither sends nor takes it. It settles with the next change of any setting.
9. A new device that hears an ON from an old version beside the note of an OFF takes the ON; a device that knew the OFF does not. It settles, on OFF, when a device that knew the OFF opens.
10. The only day template, deleted without a connection, comes back if the app is closed before the deletion was sent. This is the same as before the task.
11. On a full device, an OFF pressed without a connection is lost if the app is closed before it was sent. The device says so when it is pressed. If not even a few bytes are free, Firebase cannot connect again and nothing is sent, as before the task.
12. A publish to the partner that was sent, but not answered when the connection broke, is sent again by Firebase: after an OFF the partner can have the list for 11 to 65 ms. Older than this task.
13. The day templates of two devices changed at the same moment, or while one is offline: without a waiting settings write the last sender wins, as before the task; a block added on the other device can then be lost,
    when it was added before the deletion, or when that device's clock is behind.
    With a waiting settings write it is the other way round: a deletion is undone when another device changed the list and this device had not heard of it. The deleted block comes back together with the new one ("a block too many can be deleted again").
    A block deleted and another one added on two devices in the same millisecond, also when both are online: one device can keep the list while the other and the server are empty, until the next change.
14. A lost OFF is not said to a person who had no partner, started the app again and only then links one. The card and the tick show ON.
15. Messages use 12 px and do not grow with larger text, like all messages of the app.

**Alternatives rejected.**
- Encoding every key (`%2F`): an old version would show the encoded names as activities and send them back, and names that contain `%` become ambiguous.
- Not sending colours at all: they depend on the order in which names were first seen, so every device would show other ones.
- Newest wins for sharing too: a reminder changed later on a device with the old choice would turn sharing ON again.
- A save time per setting: safer for limit 2, but a larger change than this bug needs.

## 83. The app opens from one stored set when the network does not answer (TASK-121, December 25, 2026)

(#79 is taken by TASK-120, #81 and #82 by the privacy release.)

**Context.** An offline copy was removed on July 8 (bdb479c). That worker kept every answer of every request in one cache, one file at a time, so a person could get an old or mixed version. Since then the app
opened without a network only while the browser's own copy was fresh: GitHub Pages allows 10 minutes. A person in the metro could not press Start or Stop.

**Decision.** The copy returns with other rules, all in `sw.js`:
- **Network first.** The stored set opens only when the page request fails, the server answers 5xx, or nothing arrives in 4 seconds. Online the server's answer goes straight to the page; nothing in the worker is waited for.
- **The page is always checked with the server** (`no-cache`, normally a 304). Without that the browser hands out a page of the last 10 minutes with no network at all, also one of a release whose files never
  finished downloading. So a release shows at the first opening. Cost: one small request when the app is opened again within 10 minutes (1,448 -> 1,653 ms on a line
  with 100 ms delay). A later visit asks for the page anyway and is unchanged.
- **One set is one cache, written after a complete start.** The page names its files 3 s after all its scripts have run; the worker stores them, the page last but one, and an info record last. Without the record a set does not count. If a file
  fails (only the font sheet may), or the page on the server changed meanwhile, everything of that attempt is deleted and the old set stays.
- **No mix.** A page from the set gets its files only from that set; a file that is not in it fails instead of coming from the network. A page from the network gets nothing from the set. Files with a version come from the
  browser's cache, the 19 without one are checked with the server. A tab opened earlier never replaces the set of a later one.
- **A new `sw.js` waits until such a page has all its files.** Only the worker that opened the page knows that it came from the set. If a new one took over while the page was loading, the rest came from the network: a mix (review M3). A browser does not
  replace a worker that has work, so `openApp()` keeps one open piece of work until 5 seconds after the last own file of the page has been asked for (ended at once, the new worker sometimes cut off that last file, and the page lacked it). The files come from the device, so this depends on the processor, not on the line: 0.5 s here, 4 s on a processor slowed
  6 times, 17 to 21 s slowed 20 times. If the page is closed before that, the work ends after 60 seconds (`HOLD_MS`). It is in the old worker, so it also protects the release of the off switch and a rollback. Pings and sounds go on meanwhile.
  Rejected: a fixed 20 seconds (too close for a very slow device, and longer than needed for all others) and a message from the page (more code; the worker sees every request anyway).
- **A set repairs itself.** GitHub's servers ignore `?v=`, so while a release spreads a new address can bring the old file. At every complete online start all own files are compared with the browser's copies (from its cache, no request). If one
  differs, a new set is written beside the old one, which stays until the new one is complete. The browser replaces its own copy after 10 minutes, so the set is right after the next complete start after that.
- **Only app files.** Scripts, styles and fonts of the app's own folder, and files of other sites only if the page itself names them in a tag (the Firebase scripts, the font sheet). Data and sign-in requests are never looked at.
- **A slow line does not stay on an old version.** If the answer came, but too late, the next opening waits up to 20 seconds, once.
- **It can always be removed.** `OFFLINE_OPENING = false` deletes every set. If the worker's own code fails or hangs, a safety belt gives the page to the plain network after 30 seconds, and the browser then takes the next `sw.js`.
- **Off in the Android app** (`https://localhost`): its files are bundled.
- **Storage.** 4.3 million bytes (129 items), for a moment twice that while a new set is stored. It is in Cache Storage, not in the 5 MB local storage that holds the person's data. Files are read with CORS, so they count with
  their real size (browsers count an unreadable copy of another site's file as several MB). When a write is refused, nothing is stored and the last set stays; that is
  the real protection. The check for 50 MB of free space never triggers in Chromium, which always reports 10 GiB free. It is only a help for browsers that report the real number.

**Known limits.**
- **Not without TASK-127 (#84), which is in the time release before this one.** Older than this task, same on 6ae42cb: offline, the question "Timer was running" (closed for more than 2 minutes with a timer that was started online) covers the app and no answer closes it; and once a check-in
  has come due, a later Stop is refused and its moment lost. Live opens offline for 10 minutes only, so it is rare there; without TASK-127 it would be the normal case here. `tests/offline-opening-timer.spec.js` guards it.
- **Older code after newer data.** Until a complete online start the previous version opens offline. This release changes no stored format. A later release that changes one must expect the previous version to read and write that data offline.
- An edit of an old entry is refused offline ("Checking your confirmed time"), as before.
- Without a network a crash of the whole browser soon after a Stop can lose that Stop, on 6ae42cb too: the browser writes local storage late. After 75 seconds it survived.
- While a release spreads, a set can hold one old file until the repair above; the page that runs online has the same file.
- After a release the first start must be complete (about 5 seconds) before the new version opens offline. Until then the previous one opens.
- A released `sw.js` normally takes over about 3 seconds after an opening, as before. After an opening without a network it sometimes takes over only at the next opening (3 of 18 local runs; the worker had no work left, the browser just waits).
  When a page from the set was closed while it was loading, the new one waits up to 60 seconds. **The 60 seconds start again with every page that is opened from the set and closed early, also when it is reloaded.** With such a tab opened every 3 seconds the next worker had not come after 110 seconds (review round 3).
  The app opened every time, whole. Pages from the network do not extend the wait, so it only delays an off switch while the server is not answering. Whoever changes this hold must repeat the measurement without a debugger on the worker (round3/fuzz3.mjs in the evidence of TASK-121).
  Measured in Chromium with no debugger on the worker, right after a page from the set: 165 of 170 took over as soon as the work ended, 5 after about 30 more seconds (the browser's idle time) by themselves, and without the hold 3 of 63; in another run two pages were opened during each of 90 such waits, and all started. With a
  debugger on the worker, as in Playwright, the wait does not end and the next opening can stay blank (over 90 seconds; a second one works). Seen with and without the hold, never without a debugger.
  The page is the newest one all the same. For the off switch and a rollback it means: the effect may need a second opening.
- A released worker that hangs costs 30 seconds, sometimes at two openings. When the next `sw.js` then replaces it in the middle of a page load, scripts can be missing until a reload (2 openings in local runs under load, one of 12 in the
  direct measurement). For a page from the network a healthy release does not do this: 0 of 120 openings, most with the change of worker during the load, as on 6ae42cb. A page from the set is protected by the
  rule above.
- On a network that never answers the app needs about 35 seconds: 4 here, 30 in Firebase, which asks about the sign-in.
- **A forced stop of the worker in the middle of an opening from the set mixes versions** (4 of 4 forced tries: the old page with newer files; with no network the page is not usable). A reload repairs it. A browser does not stop a worker
  that is answering or has open work, so this needs a stop by force (developer tools, or a system that ends the process). Protection was built and taken out again: keeping the page's id in the set works, but a worker that was started again or has just been released then has to answer the scripts of ordinary online
  pages too, because it cannot know at once which page is which. That puts the worker into the path of the first opening after every release, a larger risk than the one it removes.
- Rolling `sw.js` back to 6ae42cb removes the effect, but leaves the stored files (4.3 MB) unused on the device. The off switch deletes them.

**Going back.** This release goes live after the time release (TASK-120, 127 and 128), as its own release. Never to a version older than the time release: those cannot read the presses that wait (#79 limit 15, #84, #85).
1. The off switch (`false` in `sw.js` and `www/sw.js`) is enough for anything wrong with the opening itself.
2. All of this release: merge the branch `way-back-offline-opening`. Its app files are those of the time release (e6e898c, the same at 7559387), and only `sw.js` differs: it is this one, switched off, so the stored files are deleted too. The plain `sw.js` of the time release would leave them on the device.
   The branch has this release as its parent, so one ordinary merge gives exactly its files. A device without a network still opens this release from its own files until it is online once, also a day later; what it takes meanwhile is sent.
3. The time release has to go back as well: step 2 first, then the steps for `way-back-task-128` (#85). A device that skipped step 2 loses nothing; only the stored files stay on it, unused.
Until December 26 the way-back branch was the older `way-back-task-127` with the switched-off `sw.js`. That was right while everything was one release. Now it would take the time release away too.

**Alternatives rejected.** A list of files with checksums inside `sw.js` (a generated step in every release, and every merge conflicts there); storing files as they pass (the July fault); answering from the set first and
updating behind it (an old version while online); trusting `navigator.onLine` (it is true on networks that never answer).

## 84. Offline, a check-in is only a sound, and Start and Stop follow a check-in or an answer that was kept (TASK-127, December 25, 2026)

(#81 to #83 are used on other branches.)

**Context.** A 30-minute check-in that came due offline was kept as a command that waits for the server. So was an answer to "Timer was running". Start and Stop waited for it: they were refused, and the moment of a Stop was lost (pressed at 31 minutes, logged at 51). The answers "Yes" and then "No" left a command that could never be applied, so the account was blocked online too. TASK-120 (#79) had already made both answers close at once and keep nothing that blocks when the app knows that it is offline.

**Decision.**
1. **Known to be offline: nothing is kept.** A check-in logs no time, it only moves the block clock. It sounds once when it is due and once per interval after that, and is made as soon as the connection is back. Live PC time stands back in the same way; the running session keeps its start, so the next Stop logs all of it. "Offline" is what the database connection says (`accountingOnline()`), not `navigator.onLine`. Until the connection of this account is known to be up it counts as offline.
2. **Kept all the same** (the connection went in the middle, a network that never answers, an earlier version): Start and Stop follow it, as they follow a waiting end since #79 decision 5. This device made it, so it knows what it leaves: a check-in moves the block clock, "I closed it" stops the session, "accidental" changes nothing or is a check-in. The list is `WAITING_CHECKS`.
3. **Both buttons pressed on an earlier version:** the first answer counts, as since #79. "Yes", then "No": the second one is archived with a notice, and nothing follows it. Only when this device's own first answer is proven to have ended that session; else it is held for review.
4. **Another device ended the session meanwhile:** an answer is judged like a check-in or an automatic log. Archived when the time is already logged, else held for review with "Log this time". Before, it blocked. A Stop behind a check-in that was archived this way is judged by itself, because the check-in carried no time.
5. After "accidental" the session notes at once again that it is open, not when the server has answered. Otherwise a second close would be asked about from the first one.

**Online nothing changes.** A press within 4 seconds after this page sent its own check-in, or answer, over a live connection still waits for the reply, and is refused when the clock jumps meanwhile (TASK-093). New is only what happens when no reply comes: after those 4 seconds, counted on a clock that nobody can set, the press is taken instead of refused, with the time of the press. A network that never answers looks like a slow one, so this wait cannot be avoided there; it happens once per check-in. **If the page is closed or hidden during that wait** (phone locked, another app), the press is kept at once behind the check-in: there may be no later moment (round 2). This goes for Start, Stop and the answer to the long-timer question, the only presses that wait. Switch and the begin of Away, a break or Focus are refused at once, in words, and their ends need no such wait, because no check-in is made in them.

**Rejected.** Only allowing the press in `ordinaryCaptureAllowed()`: the Stop is then planned on the clock before the check-in, and the device stays at "unconfirmed". Taking a waiting check-in back: it may already be on the server.

**Never go back to a plain earlier version. Go back only to the build on branch `way-back-task-127`, or, when the offline opening (#83) was released with it, to `way-back-offline-opening`, which contains it.** The earlier versions, and also `way-back-task-120`, do not know a press that follows a check-in or an answer. Offline they refuse every press. Online they send the check-in, stop at the press behind it and take no new time until this version is back; nothing is lost then, but new work is not logged meanwhile. The way-back build reads, sends and goes on with the data of TASK-120 and of this task, takes every press with its own time, and going forward again works. Tested with real presses on it, offline, on a silent network and online, also when another device was first. The stored format is unchanged. Steps: docs/RELEASE_WAY_BACK_TASK_127.md on that branch.

**Known limits.**
1. A device that an earlier version already blocked *online* ("Yes", then "No") needs one start of this version online before Start and Stop work. Opened offline before that, it stays refused.
2. Live PC time that an earlier version kept offline still blocks until it is sent, as before.
3. Break, Away, Switch and edits are still refused while something waits offline (#79).
4. While the check-in only sounds, the ring stays at zero.
5. After another device was first, the time is offered once, on the Stop, not also on the check-in in front of it. If the person archives that Stop, the check-in then offers the time, without the name of the task.

## 85. A session begun behind a press that another device overtook goes on, or is offered with its known start; an overtaken Focus blocks nothing (TASK-128, December 26, 2026)

**Context.** Two faults, both also in the live version. (1) A phone that could not send had stopped "Work" and started "Next"; another device stopped "Work" as well. The phone's Stop was kept for review (#49), and everything behind it was put aside unseen. A Stop put aside has its entry and is offered; a Start has no end, so the list said "time not known" and the running session was dropped. (2) A Focus command was never classified (#49 left Focus as it was before). When another device had changed that timer, the command stayed first in line for good: "Keep server version" compares with the timer of the press, which is gone. The device took no new time, and what was pressed after it was neither sent nor offered.

**What #49 and #50 protect, and still do.** A press is never sent again on a basis that is gone. Confirmed time is never changed or doubled. Nothing is given up without a verified copy. What is not certain is kept and shown. A clock that ran backwards never moves confirmed time.

**The rule in one sentence (owner side, after review R2-1).** After a press that another device overtook, a session goes on only when a person's own press on this device began it; what began by itself never goes on by itself, it is kept with its known start and only its free time is offered. (The rule is asked only when the change right before was not taken. If a person's own later presses here did go through, the "Work" that a phone begins 5 seconds after opening is an ordinary Start and runs, as before; review R3-1.)
   One condition in one place: `byItself` in `startStands`. By itself means: a break that ran out (`facts.automatic`), and the "Work" that the app begins 5 seconds after it is opened on a phone (its `eventKey` begins with `auto-start:`, an existing field of the record, so the format is the same and an earlier version reads it). A Focus round that follows by itself, a check-in, a timer brought back after reopening and an answer kept for review never went through `startStands` and never go on. A later press here counts for itself: "Next" goes on, a Stop offers the time until then.

**Decision.**
1. **It goes on** with its true start only when a person pressed it here and the server proves that this takes nothing from anybody: the Start was never sent, there is no session, Away, break or Focus on the server, and no logged time that ends after its start (`startStands`). Only the basis of the comparison moves (`rebase`, `server-idle`), as #49 already does for changes that touch no time.
2. **Else it is kept for review** as before, now with its known start. Its end is its own Stop, or the moment it was put aside. After more than four hours, where the app asks about every session, the end is when the session was last seen running, and the line says so. Offered is only what nobody else has, with "Log this time" as always; nothing is logged by itself.
3. **An Away or a break that is on counts as taken time** from its start. It becomes an entry when it ends, so offering its minutes would double them.
4. **A Focus command that another device overtook** is kept for review like every other timer command, or settled when the server has all of its time. Nothing waits behind it. This narrows one sentence of #49: Focus keeps its earlier recovery only while nobody else changed its timer, which is where that recovery can finish. A clock conflict of a Focus is still not held (#50, rework 3).
5. **Devices already stuck** get free by themselves on the first start on line: a dropped session is offered, a blocked Focus is classified, also after "Keep server version" was pressed.
6. **One line per time.** A Start, Resume or check-in in front of the kept Stop of the same session does not offer the same minutes a second time. Before, both were offered and logging one emptied the other, so nothing was doubled, but it read like twice the time. If the person archives that Stop without logging, the time was given up on purpose: a Start that is kept for review does not offer it again.
7. **"Log this time" counts what the page has just heard from the server**, also when its list is not drawn from it yet. A second tab pressed in that moment used to send the same time under the id one millisecond below. The check at the server read refused that, always, so an entry was never doubled; but the person could be told that another device had been first. Now nothing is sent and the message is that the time is already covered; for a line that was archived a moment before, that it is no longer in the list. A log that the server check refuses is named in the list for what it is ("was already logged, so it was not logged again").
8. **An Away or a break that another device ended ends here too.** When a Start goes on behind this device's own kept end of it, the end from the server is taken over with that Start. Without this the server had the new session, but this device still had its Away as on beside it, could not read that state, and waited for good.
9. **One press, or one automatic step, that ends one thing and begins another: the second half follows the same rule** (review 128-1). `accountingBegan` names what a change began, from what time, and until when it can run; the end of an earlier one is the beginning of the next, so no minute is offered twice.
   - *Work that goes on after a break ended by hand* is treated like a Start (after a break that ran out by itself it is only offered, see the rule above; nobody may have been there): it goes on with its true start where nobody has any of its time (point 1), else it is offered from there. No second break entry is written. Before, only the end of the break was looked at ("already ended on another device"), and the work was lost without a word; when the other device had left the break for an Away or another task, that end also stayed first in line and blocked the device.
   - *An automatic end within a minute* of the moment it is judged starts nothing: two devices that see the same break run out together are not a person going on with work.
   - *The next Focus round that began by itself* is offered from its known start until its round is over. It does not go on by itself: a round has its own clock, breaks and learning plan, which would have to be made up.
   - *A switch, a check-in answered while the session runs, an Away or a break begun from work, a Focus begun:* both halves are offered, each under its own name.
   - *"No, it was accidental"* that was kept says that the session still ran after the other device had ended it, so its time is offered until now, with its name.
   - Leaving Work for Focus takes two commands. Without a connection the first is kept, Focus does not open, and the screen shows that nothing runs. There is no second half.
10. **The offer names the time the app was closed** (review 128-2), when that was more than two minutes: the end that is offered is only the moment the device could send again. A Start has its note in the record (#50); for everything else a small note beside the record is kept every 15 seconds (`ta3-ran-until:<account>`). An earlier version could not read such a note inside the record and would have refused the whole of it. Without the note (no room) the offer says that the device cannot tell.
11. **A check-in that came due by itself is no line and no offer of its own while its minutes belong to something else** (found by TASK-121's builder). It logs nothing, so when it is put aside it only says that the session still ran then. A check-in that comes due while the device gets its connection back can be put aside behind the change before it ("Ping · time not known"), or for itself, with everything since the start of the session, and then the same minutes stood in the list twice, once without a name. Now its time counts only from the last press or automatic step of this device before it (`accountingPingTime`; nothing at all behind a Stop, an Away or a break, unless that end never counted: a clock that was behind, "Keep server version"), and only where no other change of this device, kept or still waiting, has it. What is left is known only through the check-in: it is offered once, under the name of the work. So whether 19 to 55 is offered after a Stop on the PC at 17 and a break refused here at 20 depends on what reaches the phone first, its own check-in or the PC's Stop: without the check-in only 17 to 19 is offered, and the app says nothing about the rest. Several check-ins of one session are one offer. Putting a line away takes the check-ins with it whose minutes it had. A check-in with nothing left settles by itself.
    The double offer is older than this task (since #49 for a Stop with a check-in; a test described it). It never became a double entry: "Log this time" counts the free time again at each press. But behind a Stop the line without a name also offered the minutes after that Stop, when nobody worked, and pressing it logged them as "Work block".

The stored format, database rules and server are unchanged; the note of point 10 is a separate key that nothing depends on. The kill switch of #49 brings back the earlier behaviour.

**Rejected.** *Always letting the session go on:* the other device may be timing or have logged the same minutes; that is doubling, or ending its session. *Logging the time by itself:* the person must decide, because the end is only the moment the phone could send again. *Making "Keep server version" work for a changed Focus:* it would drop the time of the Focus without offering it.

**The way back is `way-back-task-128`**: the app files of `way-back-task-127` unchanged (web tree 30e7efd0), with corrected steps. It is one build for the data of TASK-120, 127 and 128, which are released together. It reads, shows and keeps what this version left, takes new presses, doubles nothing, and going forward again offers the same time. The steps are now one merge that takes the files of that branch, without a revert first; the earlier steps conflict when the privacy release was not on `main` before. Tested with real presses, on line and offline. A session that this version had not sent yet is dropped there as before (fault 1); going forward again offers it. A Focus that blocks an earlier version blocks that build too (fault 2). So no new app files were needed.

**Known limits.**
1. A Start pressed with nothing before it that failed (the phone was idle), and overtaken by another device, is archived as since #49 (Q1) and offered up to when the page last noted it. Unchanged.
2. A session that is kept for review does not run any more. The person starts it again; its time up to then is in the list.
3. On a connection that stands but never answers, leaving Focus is stored at once, but the Focus screen closes only after two or three requests have run out (60 s each). TASK-127's build does the same. Nothing is lost; opening the app again without that connection is quicker.
4. A break or Away begun offline cannot follow a waiting press (#79). On a full device they are refused at the press.
5. The rest of a break that another device ended first is not offered (its end here is no entry of its own any more); the rest of an Away is. Live does the same.
6. A session that another device ended, with nothing pressed here after that, just stops here, also when this device could not hear it for a while. That is what a Stop on another device means.
7. Two devices that end the same Focus by hand in exactly the same millisecond want the same entry. The later one then stays unconfirmed until "Keep server version" is pressed ("Timer was running" steps aside for it); after that the next session goes on. A round that runs out by itself on both devices does not have this. Found with seed 11 of the random histories, whose two devices share one clock.
8. On a full device that already heard the other device's Stop, a new Start is saved but not shown as running until there is room. TASK-127's build does the same. It arrives with its true start.
9. A break that ran out by itself within the last minute before the device is back is settled as "already ended" and starts nothing, also for a person who sat there and worked on; that person presses Start.
10. A Start that the app made by itself before this version carries no mark and is treated like a press.

## 86. A move counts on from the last one known; a deadline's id says when it was saved (TASK-111, TASK-114 and TASK-129, December 26, 2026)

**Moves (TASK-111).** A task taken from Unfinished keeps one id in every day it is put in. Every new claim on a day was numbered 1. After "tomorrow, then today" the deleted copy in tomorrow and the
live one in today both had number 1, the tie went to tomorrow by name, and the task was in no plan.
- A new claim takes the number after the highest one known for that id, deleted copies included. `fromDayId` stays the original day.
- Changing the day writes the new copy first and deletes the old one after it. The deleted copy keeps its own number and day: the server's plan reader (`validateRelocations` in functions/src/plan-read.js)
  refuses every plan of the account when a copy names neither its own day nor the original one. A new claim after a deleted copy skips one number instead, because a device may not have received the day that copy was moved on to.
  The deleted copy carries no `movedToDayId`: for the numbers (section 76) it stays a copy that was taken back.
- "Where was it moved to" follows the same rule as the plans: a live copy that lost to a later move is no destination. Success is returned only after the copy is found in the chosen day's plan.
- `plan-item-relocation.js`, `stale-plan-recovery-model.js` and the merge are unchanged, so the server's copies and older apps decide the same way.
- **Tasks already lost this way are not put back by themselves.** They are in Unfinished and every day can be chosen again; before, the app refused some. Letting a live copy win over a deleted one of the same number when reading would
  bring them back in the day chosen then. Rejected: it changes shared rules (so server functions), it changes finished days, and a task that was dismissed or finished meanwhile would return.

**The day of a carried task changed in the plan form (TASK-129).** `updateItem()` wrote the day the copy left as `fromDayId`, and put `movedToDayId` on the copy left behind. The server accepts neither for a carried copy and refused every plan of the account.
- The new move names the original day (`originDayOf()`), as a move from Unfinished does. The copy left behind is deleted with its own number and day, without `movedToDayId`, after the new copy is stored.
- Back in its original day, the task has no carry link any more; its id still names where it came from. That day then holds the original and the copy, as before.
- An ordinary task that was never carried is stored as before. Ids, history and logged time stay.
- **Plans already stored wrongly are not rewritten by themselves.** When the person changes such a task (move, edit, done, delete), `movesToRepair()` stores the move data of its known copies correctly with that change.
  Only the move data changes. The planning numbers read from that data when a task came to a day, so each corrected copy says exactly the time they read from it before, or none (`plannedTimeInDay()` in planning-numbers.js), and its number is odd,
  because an even one can mean "away and back" there. So the correction changes no finished day. Taking the time off every deleted copy (the first version) turned a missed day into a made one; keeping it wherever the copy names its own day still turned a made day into a missed one.
  If a write to another day fails, the person's change stays saved and the next change tries again.
- **Proposal for a later Functions release** (not built; it needs its own approval). To read what the app cannot repair, `validateRelocations` in functions/src/plan-read.js would have to:
  (a) when two copies have the same highest number, choose with the shared rule in plan-item-relocation.js, as the app does, and not refuse; (b) for a carried copy, accept a move whose `fromDayId` is not `carriedFromDayId`;
  (c) accept a deleted copy whose `movedToDayId` differs from the `toDayId` of its own move; (d) accept a from-day that holds the item's own id and not `carriedFromId`.

**Deadlines (TASK-114).** A record says when a choice starts, not when it was saved. 07:00 saved after 20:00 on one morning starts earlier, so 20:00 took over from it that evening.
- The id of a new choice ends in the moment of saving (`-s` + base36 milliseconds; a choice already known on the device always counts as earlier). A choice that had not started when a later one was saved never counts, also when the later one starts after it.
  A new choice whose start is taken already starts 1 ms earlier, never later: that day's cutoff must still be in it.
- The start is counted from that same moment, not from the bare device clock: a clock that is days behind would otherwise start the choice in finished days. Settings saves in server time when the device has ever heard it (`serverTimeNow()`).
- A start in the future because of a clock that was ahead must not hold back a later choice. So when the page heard the server's time itself (`PlanByDeadlineSync.serverTimeNow()`, carried on by a clock that does not jump), the start is counted from that real time (`sure`).
  Otherwise it is counted from after the last known save, as before. The offset storage.js keeps is not enough for this: it can be from before the clock was changed, and a start too early would judge finished days again.
- When another choice is still waiting to start, the new one is stored a second time, within the minute after that start (the takeover). An older version, or the app after going back, then uses the right time from the day after at the latest.
- The four stored fields, the schema version, the rules and every stored record stay as they are. Without a save time in the ids of both records, reading is exactly as before, so days judged from old records do not change.
- What is in force keeps a date whose cutoff comes before the new time starts, as before (section 76, limit 6). Saving the same time twice is no error any more.
- Rejected: a new field `savedAt` (a stored format change); only the takeover (cannot order two devices that did not know of each other); only the save time (older versions would keep the wrong time for good).

**Known limits.**
1. A device with an older version can still lose a task that is moved there and back. It is then in Unfinished on every device.
2. A plan further ahead than tomorrow that was created on another device is heard only after a reconnect or restart, as before. Until then a task moved there shows under Unfinished on this device. A later choice made here still wins.
3. Two moves made at the same time on two devices: one wins, the same one on both, not necessarily the later one by the clock (as before).
4. Changing the day rebuilds the copy from the original task, as before: a new name or time given to the copy in between is not taken along. A copy that is already ticked is not moved.
5. A choice saved offline counts from the moment it was saved, so days since then can get that cutoff on the other device when it arrives.
6. A deadline saved by an older version less than a day before the update, and not started yet, can still decide one day, the day after the next save.
7. An older version can differ on the day of the save and the day after: there it still uses a waiting choice that was replaced. A deadline saved on an older version has no save time and can still lose.
   In a rare case it loses where two old versions would have kept it (4 of 4,800 random runs): saved without a connection on the old version, and the same time as a choice the updated device had already replaced. Old versions keep it only because they never drop the replaced choice.
8. A device whose clock is ahead and that has not heard the server's time since the page was opened, or whose clock was changed after that, can save a choice in the future. A later choice on a device that has heard the server starts from the real time and wins.
   A later choice on a device that has not heard it still starts after that moment. In that state a corrected mistake can count for one day, and two devices that save at the same time can get an error about two choices, which a new save ends.
9. Two moves made at the same time on two devices can get the same number. The app shows the task in one day, but the server refuses the plans until the task is moved to another day, as before.
   **One device with the version before this change makes the same state:** moved from Unfinished to a day, then "Reschedule again" to another day; both copies have number 1. The correction does not see it, because it looks at one copy at a time.
   Renaming the task or marking it done does not end it, on any version. Only a move to another day does.
10. Two older choices that disagree since before this change stay as they are until a time is saved again.
11. Plans stored wrongly before TASK-129 are repaired only by the person's own change of that task on an updated device that has loaded the plans. A copy that can no longer be changed is not repaired, and an older version can store a wrong move again.
   A rename or a tick is enough only for what the plan form stored wrongly, not for limit 9. The owner page therefore says only: move it to another day.
12. A task that was stored wrongly is renamed on an updated device, while a device with an older version moves it and neither has heard of the other: the correction has the higher number, so the rename wins and the move is lost. Before this change the move won.
    The task stays in its day; it can happen once for each such task. With both devices updated the move wins over a rename, a tick and a removal, whatever the highest number was: a corrected copy that was moved gets a number at least five higher, any other change at most four.
13. A carried task that was taken off a day before that day's cutoff, and is chosen again later: the finished day changes from "missed" to "made", because the numbers take every copy whose task is now elsewhere for a move, not for a removal (section 76). A task removed after the cutoff leaves that day's count in the same way.
    The live version does the same whenever the task really arrives in the new day (simple-live.mjs). Since TASK-111 it always arrives, so it also happens where live loses the task: 56 of 2,298 random changes, from missed (3 times from unknown) to made. In the runs of the review unknown also became missed, 4 times, with the same answer on live each time. The correction of TASK-129 has no part in it.
    The other way is possible too: "made" can become "missed" when the task came back to that day in the evening and left it later. Once in 494 random histories (review 5415e1e8), the same without the correction and on live.
    Not changed: another counting rule would judge days again that are finished now. It ships as it is (review 7e99936b).
14. Only in an account without calendar plans, and only for a task stored wrongly before: a finished day that is "unknown" stays "unknown" when the task leaves it later, where the copy without the correction would turn it into "made". The correction keeps the answer the day had.
    In such an account a "missed" day can also become "unknown", where the copy without the correction would make it "made": when the removal of the task was corrected earlier and stored no time, and the task is chosen again later. Once in 494 random histories (review 5415e1e8).

**Going back (December 28, 2026).** Reverting the merge of this release leaves the release before it, 68c02915 (sharing OFF), byte for byte (its planning code is that of 99c24578, on which the runs below were made). Its planning code is the code that is live today (6ae42cb). No own way-back build is needed:
- It reads the moves stored by this version the same way: 250 random histories (177 with calendar plans), the same day for the task, the same lists, the same Unfinished, and 0 of 795 finished days with another answer (way-back-plans.mjs).
- Its old faults return. It numbers a new move from Unfinished 1 again, so a task that was moved more than once and then taken off its day can often not be placed any more: the app says it worked and the task stays under Unfinished. That was 90 of 496 presses on data of this version, and 227 of 744 on data of the old version itself, so no worse than live. Nothing is lost, and after going forward the same press worked in 109 of 109 cases (way-back-press.mjs).
  **A change of day in the plan form makes the server refuse all plans again nearly always** (TASK-129): 272 of 315 such changes on data of this version, and 267 of 298 in a second run.
  The way out is a new task and the old one removed, instead of that change: 0 of 298 refused. After such a change it is too late for that (267 of 267 stay refused); going forward and moving the task once repairs it (593 of 593). way-out.mjs in 20261228-release-planning-resend.
- **It can use a deadline that was already replaced, on the day of the change and the day after.** Finished days are judged with that time too, so the streak can differ there until this version is back (1,378 of 12,800 day checks with three saves in one day, none on another day).
- Tried in a browser with the real files of both builds: tests/planning-way-back.spec.js.

**Do not:** give the deleted copy the new move's number; number a claim from the item at hand instead of from all known copies; delete the old copy before the new one is stored; order deadlines by the save time alone; count a start from the kept server offset or the device clock without the last known save; repair stored moves without a change by the person; correct a move without keeping the time and the odd or even number the planning numbers read.

## 87. With sharing OFF the record holds no day at all, and the reader drops one it still gets (TASK-124, December 26, 2026)

(This one was #85 on its own branch, and is called that in its review and in the comments of its first commits. #85 is TASK-128, #86 the planning release, which goes live after this one.)

**Problem.** OFF still sent the timeline (activity names, times, categories, also what the computer and the browser recorded) and the top 3 priorities of today and tomorrow. The owner decided on December 25, 2026 that OFF stops these.

**Decision.**
- **Both sides hold the rule.** The sender leaves the day out (`sharedPayloadWithoutDay()`, `partnerViewWithoutDay()`; used in `publishSharedAccountability()`). The reader treats everything without the mark `partnerView.today.dailyTasksShared === true` as not shared
  (`validatePartnerViewProjection()` gives only the totals, the listener empties the priorities). So the old form, sent by an old version, stops at one place and no screen has to know about it.
- **What OFF still sends:** name, avatar, time zone, time of the last update, the date of today and tomorrow, whether tomorrow is planned, and deep and waste minutes of today as totals. The owner has not decided on these; they are as before.
- **The totals moved** from `partnerView.today.soFar` to `partnerView.soFar`. An old partner app that finds a `today` with empty lists says "No time recorded yet" and "No priorities set", which is false. Without `today` it says "No current update" and "Your partner hasn't shared a day yet".
- **ON is byte for byte the record of before.** `fixtures/partner-record-on-before-task124.json` was written by the old code.
- **The signature is made from the whole day also with OFF** (with `off|` before it). The record is written as often as before, so "Updated ..." keeps its meaning. The other side of this: the partner can see that something changed, not what.
- **The old record goes without a tap.** The first publish of every start is always written, and it replaces the whole node. A missing choice is OFF; a device that has not heard the choice yet sends nothing (TASK-123).
- **The Settings card cleans too.** If it finds a day in the record while the choice is OFF here and on the server, it publishes once for that record (`removeOldDay()`, `_partnerSeesCleaned`). Once per record, so a refusal can not make a loop. The old version does not listen to `/shared`, so two versions do not answer each other.
- **The card asks the server again every minute** while it is on the screen (S1 of the TASK-118 recheck).

**Known limits.**
1. **A device of yours on an older version still sends the day with OFF.** A partner on this version does not see it on any screen, but it is in the record their account may read, and a partner on an older version sees it as before: activities, times, categories, priorities.
   It goes at the next change, the next start, or a look at Settings, Partner on a device with this version. While an old and a new version are open side by side, both write after each change, and chance decides which is last (16 tries: the old one 12 times, so it often comes back). Every device has to be updated.
2. A partner on an older version sees no deep and waste totals with OFF, because they are in a new place.
3. `/public` still has deep hours and the date, as before.
4. What a partner's device received earlier is not called back: an app that is offline shows its last copy until it connects.
5. After going back to the version before, the next publish with OFF sends activities, times and priorities again. This also holds for the way-back builds made without TASK-124: `way-back-offline-opening` and `way-back-task-128`.

6. **What a lost connection can still do.** Known and forced: the SDK sends a `set()` or `update()` without an answer again right after a reconnect, before the app hears anything. For the day this is cured from this version on (see "A write that was never answered"). What remains:
   - An older version on any device, also the one that was live before this release and the Android app, still does it. With OFF chosen elsewhere, the partner can read the day again until that device has heard OFF and sent the record without it. If its connection ends again first, that is at its next connection, without an upper limit. Only updating that device ends this, or removing the partner.
   - The other way round, OFF here and then ON on another device: the OFF record still goes with `set()`, so one without an answer is sent again after the reconnect. The partner misses the day until this device has heard ON and sends it. Nothing private is shown, and it ends by itself; if the connection ends again first, at the next one. Tried on December 28, 2026, twice each: the day was missing in one read of about 145, and with a second cut for the whole time until the next connection; the ON held on both sides.

**Nothing that OFF hides goes out before the choice was heard (review of the release, M1; December 28, 2026).** Restoring the time record at a sign-in publishes when the plain copy of the entries differs from it, and that is before `startSync()`. The check of TASK-123 was skipped without a sync, so an old ON sent the whole day.
- `sharingChoiceHeard()` is now asked: a sync must run, for the signed-in account, its room and the state in memory, and the settings and the check after the last connect must have answered. Without that, ON sends nothing and "never chosen" sends nothing. OFF sends the smaller record at once, as before.
- ON does not get lost: `startSync()` always follows in the same step of the sign-in, and publishes when both have answered.
- The check after a connect read `templatesSavedAt`. With a changed day template still waiting to be sent, Firebase answers that from this device's own copy, before the server says anything. It now reads `rooms/<room>/answered`, where nothing is ever written. **Never write there.**
- Rejected: leaving out the publish in the restore. Every other caller before the sync (a partner is accepted, a plan changes) would keep the gap.

**A write that was never answered (hosted run 52274743794; December 28, 2026).** The SDK keeps every `set()` and `update()` until the server has answered. After a reconnect it sends them again by itself (`restoreState_`), about 5 ms after the connection is there and before the app hears anything, so no check in the app can stop it. With OFF chosen elsewhere in the meantime, the old day was in the record again: until this device had heard the choice and answered it, and if the connection ended again first, until its next connection.
- With ON the record is now sent with a **transaction** (`sendSharedDay()`). The SDK never repeats one that was sent; it fails at the disconnect. The day is sent again only when `sharingChoiceHeard()` says so, as ON always did after a reconnect. **Never send the day with `set()` or `update()`.**
- The server takes a transaction only if the record is still the one it was made for. So a day that was still on its way when another device stored the record without it is refused, and the choice is looked at again. That look only helps if this device has heard OFF by then; see "Not cured".
- One send at a time; the newest day goes when the one before is answered. So none can wait in the SDK behind another one, where it would be sent after the reconnect.
- The own record is followed while the day is shared. With it known, a send is one message, as before. The first one after a start needs two.
- OFF still uses `set()`: it holds nothing of the day, it goes at once, and it ends a send of the day that waits. Repeated after ON was chosen elsewhere, it takes the day out until this device hears ON; as before.
- Rejected: dropping the SDK's waiting writes (no public way), and a check at the reconnect (too late).
- Not cured: an app version before this one that is still open on another device; and the way from the moment OFF is stored until the other device's clean record is there.
- Not cured either (found by the review): the compare looks at the record, not at the choice. If the smaller record is stored just before OFF itself and a day arrives between the two, the server refuses that day, but the device has not heard OFF yet and sends it again. Forced with 0.26 s between the two: readable for 0.11 s, then that device cleans it. If its line ends right then, the day stays until it is back. This needs an OFF that was pressed without internet, or a choice that had to be sent twice; pressed online, the choice goes first (8 of 8 presses). 99c24578 has the same limit.

**No total before her entries are here (TASK-141; December 28, 2026).** The publish waited for the choice, not for the entries. A new device sent 75 -> 0 -> 75, and closed in between the 0 stayed. A device with an older copy of the entries sent its older, lower total (115 -> 75 -> 115), at an opening and after a reconnect, with ON and OFF, also as `deepHrsToday` in `/public`.
- `partnerEntriesKnown()` (storage.js) is asked before every total, timeline and task state, also in `sendSharedDay()` and `publishPublicStats()`. It is true when a read of the server was applied on this connection (`hydrateAccounting()` -> `partnerEntriesLoaded(link)`). What waited is sent then. A reconnect asks again, and so does every change of the entries that the server reports: until that change is read here, this device sends no total (review S1; 115 -> 75 -> 115 on an open device when a plan changed right after another device logged time).
- A device with a full storage cannot keep such a read. If it shows exactly the entries the server's listener sent, it sends as before; with an older copy it sends nothing.
- **OFF never waits, and a press always sends.** The removal is left out only when this device sent the same with OFF before and has neither heard ON nor had a press on the tick since. Both clear `_lastSharedPayloadSignature`: ON in `publishSharedAccountability()`, a press in `setPartnerDailyTaskSharing()`. The press covers a device that never heard ON (no connection, or a line that only looks alive); ON covers an OFF that is heard, not pressed (review M1). Before her entries are here it sends an `update()` that only removes the places of the day. If that record was made with ON, the total was inside the day and goes with it; it is missing (not 0) until the entries are read. An `update()` without an answer is sent again after a reconnect, like the `set()` of OFF.
- Rejected: reading the record first to keep that total (OFF would need one more answer of the server); the marker of the automatic log (`_accountingConfirmedSync`), which lives on through a lost connection on purpose.
- **How long the wait can be.** Normally one read. A read that failed is tried again at the next change from the server, at a reconnect, or at the check every 2 minutes; a read without an answer ends after 60 s. So up to about 2 minutes after reads work again, and only while the app is open. Closed before that, the partner keeps the old record until one of the devices opens.
- When OFF does not go at once: only without a connection; then it goes when the app is online again. Nothing else holds it.
- Limit: while the entries cannot be read, the partner keeps the last record with its own time, and new plans or ticks wait too. A `set()` that was already on its way when the line broke is still sent again by the SDK.

**Going back, after the offline opening (#83).** Only TASK-124: revert its merge. Only the offline opening: the branch `way-back-with-sharing-off`, which is `way-back-offline-opening` with TASK-124. It has the release as its parent, so one ordinary merge gives exactly its files.
The time release: `way-back-task-128`, without TASK-124; a build with it does not exist yet.

**Alternatives rejected.**
- Empty lists instead of no lists: a false "nothing done", see above.
- A rule on the server that refuses the day with OFF: closes limit 1, but rules were not part of this task, and an old version would then fail with every publish, so its totals and its ON would stop too.
- A permanent listener on the own record, to replace an old form at once: one more connection for everybody, for the short time in which one person has two versions. (Since the fix of December 28 a device with ON follows its own record, but only to send in one message; with OFF nobody does.)

## 89. A refresh never has to wait for a change that cannot settle; and a refresh is not a waiting change (TASK-133, December 27, 2026)

(#86 to #88 are used, or kept free, for branches that are not merged yet.)

**Problem.** A phone with old entries that need a decision could stop showing what the PC saved, live and after every reload, until the person decided. A refresh that was made while nothing waited (`confirmedOnly: false`) and cut off by a reload can be ordered behind those old entries, when the clock gives both the same time or was set back. Only refreshes marked as confirmed reads could pass, and while one refresh waits no new one is made. Meanwhile no scheduled block was recorded either.

**Decision.**
1. One condition, `readableNow`, says which refresh may be read although something before it cannot settle: it waits for no other change, and it is a confirmed read, or it holds no time of this device and the account has a confirmed record. It is then read as a confirmed read, so an own change that is not settled is not shown as confirmed. Its record keeps what was captured.
2. This also holds for a refresh whose last read met an unclear server state (a conflict that is looked at again anyway when it is first in line). A final conflict and one of another device are not read, and do not stand in front of one that can be.
3. The same condition is used when a press finds no room and only the open page holds it. The press stays held, and nothing is sent.
4. "Sync now" does not count a refresh that began by itself in the meantime as waiting work (`accountingOnlyReads`). Before, it could say "accounting pending" with nothing of this person waiting, and the label stayed. Any change, held press, unread old entries or paused Focus still counts.

**Not changed.** A refresh that holds time of this device, or depends on another change, still waits. The old entries stay byte for byte until the person decides. No stored format, rule or server change; a phone that is already stuck gets free at the first opening.

**Rejected.** *Ordering refreshes first:* the order is what keeps changes after the ones they depend on. *Marking every refresh as a confirmed read when it is made:* the first download needs the other kind, and refreshes already stored would stay stuck.

**Known limits.** Each pass reads one waiting refresh; the app makes at most one per tab. After several closed days scheduled blocks are recorded for yesterday and today only: older, a separate fault (`autoLogDueTemplates`), not touched here.

## 90. A Start, a Stop or an end is kept behind old entries that wait for a decision (TASK-135, December 28, 2026)

**Problem.** While old entries of an earlier version waited for the person, every press was refused with "Changing time waits for your retained accounting operation". A Stop at 10 was not kept, not even after a reload; the Stop after the decision then logged 0 to 20. With another device, minutes nobody had were not offered. The same on live 6ae42cb2 and on every waiting release.

**Why the refusal was there.** A press is only kept when the app can tell what the changes before it leave behind; for a change that ended in a conflict it cannot. Old entries are such a conflict, but an empty one: they are evidence, are never sent and change no session. The one choice is "Keep server version"; "Check now" settles them only when the server already has all of them. Neither changes the time of a new press.

**Decision.**
1. Start, Stop, and the end of Away, a break or Focus are kept behind old entries, with their own time, as they are kept offline (#79, #84). After the decision they are sent; where another device was first, the free minutes are offered (#85). No new machinery and no new stored form.
2. Only when the session on the screen is the confirmed one. Old local time that is still on the screen has no proven start, so there the press is refused as before.
3. A press does not wait for the answer to a check-in there: none can come before the decision.
4. The one-press Stop of another device's session is kept too. When it is sent it is checked against the server's session, as always.
5. The app says "Saved on this device, waiting for your choice about older time", not "awaiting sync".

6. **Round 2: that device goes on, and its check-ins change its session here while the press waits.** An accepted Stop, or a "Take over", of another device's session is applied here also when the session on the screen is no longer the one noted at the press, as long as the screen shows only what is confirmed (`project()`, the rule of TASK-128). It is applied only when the server's timer is exactly what the press wrote: a newer session there is shown, never ended or hidden. Without this the device refused every further press until another device began something new. That fault is older than this task and needs no old entries: a press while the news of a check-in is still being read, or on a line that gives no answer, is enough (also on live 6ae42cb2).
7. The kept Stop also stays on the screen after such a check-in: asked is what will be asked when it is sent (`prepareRemoteStop`), not whether the timer is unchanged.

**Considered, not done: offering what the other device counted after the Stop.** The Stop is the person's own word that the session ended then. The other device checks in by itself every 30 minutes, so its later check-ins do not say that somebody worked. The offer would follow every Stop that is sent late, also plain offline ones, and mostly for time that nobody worked. It would also need a new kind of offer: the list holds changes that were not applied, and this Stop was. The owner page says it instead.

**Not changed.** The old entries stay byte for byte. Unreadable stored time, an open Undo, or any other conflict still refuses a press.

**Known limits.**
1. What is pressed stays on this device until the person decides. Until then the other devices show the session as still running, and the room of #79 is used up slowly.
2. Switching tasks, starting Away, a break or Focus from here, logging by hand, editing and taking over are still refused with a message. The running session goes on. Stop and Start work instead of a switch.
3. Old entries that come out of the very first download on a device (`dependsOn`) still refuse every press.
4. Sending presses past the old entries at once would remove the first two limits. It changes the order of the queue for every kind of change, so it is a separate decision.

**The way back.** A kept Stop is the ordinary form: the way-back build and live 6ae42cb2 send it after the decision with the same time (tested, and forward again). If the other device checked in before, those versions hang as described in 6; this version frees the phone when it opens, also one that hangs since live 6ae42cb2 (tested).

## 91. One release for all that waited, and one way back that is not a revert (December 28, 2026)

**Problem.** The releases waited as a chain: time, opening offline, sharing OFF, planning, then weekly text and the notice. All links above the time release were made without TASK-133/135. On a phone that is stuck by the known fault they can accept a Start and later put it aside without offering its minutes; live 6ae42cb2 refuses it with a message.

**Decision.** The time release goes live with TASK-133/135 (f76735f4). Everything else goes live once, as `release-integrated-rest`, made of ordinary merges. No app line was written for the merge: only the version token, tests, counts, pins and records are new.

**Where TASK-135 meets the others.**
1. *Sharing OFF (#87).* A press kept behind old entries is not sent and is not in `entries`, so it is in no record for the partner, with ON or OFF. When it is applied, publishing goes through the same guard as always (`sharingChoiceHeard`, `sendSharedDay`).
2. *Session overtaken elsewhere (#85).* `project()` keeps both rules: a Start that went on (TASK-128), and a Stop or "Take over" of another device's session (TASK-135). Both only replace what is confirmed. The code is the one of f76735f4, unchanged.
3. *Opening offline (#83).* A page from the stored copy knows only what was confirmed last. Start and Stop are kept there behind old entries by the rule of #90, point 2.

**The way back is a build, not a revert: `way-back-integrated-rest`.** It is `way-back-with-sharing-off` (d4fdbf91) with f76735f4 merged in. A revert would give f76735f4 itself, and that is not safe after this release: it sends the day again with sharing OFF, and its `sw.js` leaves the stored copy of the app on each device.

**Why the planning fixes are not in the way back.** It should undo as much as it safely can, also a fault in the planning part. What the release stored for plans and deadlines is read there as it was, the server reads it too, and it is unchanged after going forward (tested on one device). The two weaknesses that come back (changing the day of a moved task in the form, moving a task twice) are those of f76735f4 and of live; the owner page says what to do.

**19 files have no version in their address.** They are imported by other modules without `?v=`: daily-routines-model, life-ledger-runtime, life-ledger-core, learning-plan-model, learning-plan-next-action, plan-item-relocation, tomorrow-view-model, tomorrow-timeline-model, learning-plan-import, life-ledger-sync-bridge, life-ledger-transport, capability-career-model, capability-career-import, capability-career-analytics, capability-career-date, life-feed-model, life-character-sheet-model, cross-domain-intelligence-model, coarse-life-evidence-model (all `.js`). In the first 10 minutes after a visit, the first opening of a new release takes them from the browser's own copy. If the app stays open for a few seconds, the next opening is right; closed earlier, it can last up to 10 minutes. Nothing in the app checks this. It does no harm here: all 19 are the same in live e83c7159, f76735f4, this release and the way back, and none of them saves logged time. **A later release that changes one of them must give it a version**, in every file that imports it.

**Known fault, for a later task (TASK-143): "Timer was running" can come after an early Stop.** The question opens 0.6 s after loading, also when Stop was pressed before that. "No, it was accidental" then says "Timer resumed", but the Stop counts. Offline, "Yes, I closed it" does nothing then and the question stays. f76735f4 does the same. No time is lost: 8 of 8 tries saved the session once, with the right time.

**Rejected.** *Going back one part after the other:* each step is a build nobody has tested with the others. *The planning fixes in the way back:* then it differs from the release only by the opening offline, and the off switch does that already.

## 92. Of two presses in the same instant the first one counts (TASK-140, December 28, 2026)

(Number 91 is the integrated release.)

**Problem.** With the app open in two tabs, both can keep a press within a few milliseconds, before either sees the other. Both then follow the same earlier command. `ordinaryProvisionalState()` accepts one line only, so it threw, and the device refused every press; offline nothing was ever sent and nothing freed it. The same on live 6ae42cb2.

**Decision.**
1. Nothing stored changes, and nothing is removed. Only the reader changes: it takes the presses in the order in which they are sent (the record first, then the slots by time and name). That order is the same in every tab and after a reload.
2. The first press counts. The other one, and what was pressed after it, counts only where it still changes something: a Stop while its own session runs, a Start while nothing runs. The server decides the same when it is sent; what does not count is kept for review, and minutes that nobody has are offered.
3. Only for presses that are intact, of the same device, account and room, on the same timer and after the same known command (`ordinaryTwins`). Anything else refuses, as before.
4. The same holds behind a Switch, Away, the end of Focus or a reset that the other tab did not know of. Before, the screen could say that nothing runs while the server ended with the new task.
5. A check-in in one tab and Stop in the other: the accepted Stop is applied here although the check-in changed the session, by the rule of #90 point 6, and only for the same session (`TimerCommand.sameSession`). The Stop may already hold the timer from after the check-in and still the screen from before it.
6. The end of Focus in both tabs: the second is kept for review like every other timer command, when the timer was replaced as well; before, it asked for a decision and blocked. Only when this device itself replaced the timer (`updatedBy`): two devices that end one Focus in the same millisecond keep #85, limit 7. `stopAndLog()` during Focus ends Focus with its time; before, it wrote a reset that no device can read. No screen offers Stop during Focus.
7. A second Start that did not count never ran, so no time is offered for it.
8. The second press may already carry the timer that the first one wrote: its basis then has the first one's own operation id. That counts as the same basis; another id, device, account or room does not.
9. A press made while newer timer news was still being read here has the new timer beside the old screen. It could never be planned again, yet it asked for that forever and blocked the device (also "Take over" while the Stop, switch or quick save of the other device was being read). It is now kept for review (`otherSession` in timer-command.js). A check-in that only moved the block start does not count as another session, so planning again stays possible there. A Start noted with a timer that already runs is the same case.
10. A Start or Switch that the screen showed running and that is then kept for review offers its minutes. A Switch behind such a Start, which rests on its own proven timer, is sent by itself.
11. The text says "the timer had already changed on this device" when no other device was involved. For a "Take over" that did not count because the other device had stopped or switched, it says that the other device had already changed the timer.
12. A quick save in one tab and a check-in in the other: when the quick save came first, the check-in is settled. It carries no time, and the quick save already began a new block of the same session. Only for a check-in, only when this device wrote the timer, and only when the unlogged start moved forward (`classifyStale` in timer-command.js). Before, nothing settled it and the device refused every press; live does the same.

**Known limits.**
1. At the same millisecond the order is by the random name of the slot. It is the same everywhere, but it need not be the tab that was touched first.
2. A tab that still has an older version refuses every press while such a pair waits. This version sends both, and then that tab goes on.
3. Point 6 looks at the last writer of the timer. If another device changes the timer between the two ends of Focus, the second end can still ask for "Keep server version", as before.
4. A Focus reset that an older version kept (point 6) stays as it is; stored data is not repaired.
5. Three rarer pairs in the same instant still lock the device: Undo of a quick save and a check-in; a quick save and an automatic block of PC time; a check-in and an automatic block. 55006e1b does the same. No minute is lost, and "Keep server version" frees it (review of the small fixes release, ad1cc406). TASK-146.

**The way back.** See #94. The way-back build 08abd2d7 and every release before this one refuse every press while such a pair waits, and lose nothing. A pair that is sent before going back is no longer there. This version frees such a device when it opens (tested).

## 93. Stop ends only the task that the screen showed (TASK-140, December 28, 2026)

**Problem.** Stop on the phone while the switch on the PC was still being read: the Stop carried the new session of the PC, and the old name and start of the screen. It ended the new task and logged its time under the old name.

**Decision.**
1. `prepareRemoteStop()` compares sessions, not names. The Stop holds the start of the unlogged time that the screen showed. That is never before the start of its own session, and always before the start of a later one. If the timer's session (`trackingStartedAt`, or `taskStartTime` when that is empty) began later, the Stop is kept for review and nothing is logged. This also covers a Stop that already waited, and a new session with the same name.
2. The same session under another name is stopped at the pressed moment and logged under the name it has now, without the plan link of the old name. The app has no way to rename a running task today: every press that names a task starts a session, and "clean up activity names" changes entries only. So this is for a later version or another writer.
3. The review line says that the other device went on with the new task and that it is still running, until the person archives the line or that task no longer runs. The server's timer decides that: its session (`trackingStartedAt`, or `taskStartTime` when that is empty) must not be later than the session for which the Stop was kept (`hold.serverTimer`). A third task, or the same name begun again, is nothing the Stop had to do with, so the line is gone. A quick save there moves only the unlogged start, so the line stays. The screen is not asked: it can lag behind or keep an older start.
4. The line is made from the kept Stop (`accountingStillOn`), not from a separate note. So nothing new is stored, it is per account like the Stop, it survives a restart also on a full device, and older versions ignore it.

**Known limit.** A renamed session whose unlogged time also moved (a quick save) before the phone read either is not proven to be the same, so that Stop is kept and the line is shown. No press in the app makes this today.

**The way back.** An older version shows the kept Stop with its usual text. A Stop that still waits is handled there as before, so it can log under the old name.

## 94. Three small fixes in one release, and its way back is one commit with the files of before (December 29, 2026)

**Decision.** TASK-140, 141 and 142 go live together, on top of the integrated release (55006e1b, #91). The tested commit itself is published, by fast-forward, so there is no merge commit to revert. The way back is the branch `rollback/20261229b-small-fixes`: one commit on top of the release whose whole tree is that of 55006e1b. It goes to main by fast-forward as well, and git refuses that when something else is on main.

**Why the files of before are safe here, although they were not in #91.** 55006e1b already has the rule of #87 (sharing OFF sends no day) and the same `sw.js`, so neither the partner's copy nor the stored copy of the app is left in a state it cannot handle. The three parts store nothing new: the order of two presses is worked out when it is read, "what the partner may get now" lives in memory, and the Focus lengths come from the record that was there before.

**What the older files do with what waits.** An ordinary Stop, Start or sharing choice that waits is sent there. A pair of the same instant (#92) waits there and blocks until this release is back. A Stop pressed during the switch of the other device can end the new task there and log its time under the old name (#93). So the owner page says: send everything first.

**Going further back** goes through 55006e1b and the way-back build of #91, never straight to f76735f4 or older.

**Rejected.** *A build of its own as the way back:* it would hold the same files. *Reverting one part alone:* TASK-140 and 142 both change index.html and the version token, and nobody has tested such a mix.

## 95. The owner's request may come through their Orchestrator chat (December 31, 2026)

**Status:** asked for by the owner (2026-12-31, their own message in the chat "My Day quick Focus controls"); governance/docs only. Extends #35. Which releases still need a yes: #99 (2027-01-01).

**Decision.** The owner asks for work in one place, the Orchestrator chat (now T3 thread `8544d97b-3751-4e3d-a478-b73763621991`), and a ChronaSense chat can start without the owner repeating it. A job passed on this way is owner-direct only if the receiving agent reads that chat itself and finds the owner's own message, marked as sent by the user, asking for it. The Orchestrator may fill in constraints, checks and stop conditions, never widen the goal or the scope. A yes to a release counts the same way, only if it names that release. Contract: `CLAUDE.md` § Owner-Direct Tasks.

**Why the source and not the message that was passed on.** On December 31 a job passed on by the Orchestrator was refused, rightly, because #35 did not count another agent's message. That stays so: the proof is the owner's message, not what an agent says about it. T3 shows messages from agents and scheduled tasks as `user_message` too, so the type proves nothing; `createdBy: user` without a `senderThreadId` does. The message must also have been sent in that chat (`visibility: local`, `sourceThreadId` equal to it): a fork can show the owner's older messages from another thread, and those are not a request, a yes or a new Orchestrator there.

**A new Orchestrator chat** counts only if the owner started it. The thread id in the rule is where it is now, not a permission for whatever claims to be the Orchestrator.

**Limit.** These are instructions, not a technical lock: the marks are as reliable as T3 records them.

**Unchanged:** everything else in #35, with its gating (`tools/Task-Gating.ps1`), review, the risk-gated merge and the stop conditions. No app code, tool or protection setting changed.

**Rejected.** *Trust the Orchestrator's message:* then an agent could authorize work. *The owner pastes each job again:* that is what this ends.

## 96. ChronaSense offers the learning permission when an AI app connects (TASK-152, January 1, 2027)

**Context.** #67 made `chronasense:learning.write` a step-up permission. In an earlier test (TASK-040) Claude asked only for what is offered at
connect, so it would probably never get it, also after a reconnect. That today's Claude does the same is expected, not proven.

**Decision (the owner's yes, December 31, 2026).** The Worker variants with learning tools offer read, plan write and learning write at connect.
The forward-fix Worker has no learning tools and still offers the first two. `chronasense:review.write` and the Brain Dump permission stay step-up.

**Why it is safe.** The OAuth provider names these scopes in its metadata and in the 401 challenge; it does not demand them. A connection made before
keeps every tool it had and its refresh, and is refused only the learning writes. The person still approves the permission page, which names learning plans.
The account on that page is stored with the consent on the server; if Cloudflare Access is signed in as the other person at Approve, nothing is granted.
A page made by this Worker is refused by an older one, which does not make that comparison, so a page left open during a rollback is harmless too.
The page always says that the app stays connected for up to 14 days, because a refresh token is issued with or without `offline_access`.
Replaces the step-up rule of #67 for this one permission.

## 97. A limit on the number of input elements of a connector call (TASK-152, January 1, 2027)

**Context.** Two public notices: one request with very many list entries or keys could use up the server's memory while it is validated
(GHSA-46jr-4wx8-v453, `@modelcontextprotocol/server` up to 2.2.0; GHSA-mrhx-c7xc-m3w5, `zod` up to 4.6.5). Every caller is signed in and a request is at
most 8 KiB, 60 KiB for the learning and review writes, so the risk was limited; the learning release opens the larger size. Updating the library alone changes nothing: its limit is off by default.

**Decision (the owner's yes, January 1, 2027).** `@modelcontextprotocol/server` 2.3.0, `zod` 4.6.6 and `MAX_TOOL_INPUT_ELEMENTS = 4096` for every tool and variant, counted before the tool's schema is checked.
The largest call the contract allows is a plan change with 300 steps, each in another existing lesson of another existing phase: 2,405 elements. The widest session and review are smaller. Whoever raises
`LEARNING_LIMITS.newNodes` or a review limit checks this number too; the Worker's test/learning.test.js sends these largest calls.

**Not changed:** the size limits, the tools, the permissions, the Function. 2.3.0 and not a later version: the smallest step that has the limit.

**Notices that remain (`npm audit`, January 1, 2027).** None for the packages that run in the Worker (`npm audit --omit=dev`: 0). Five for the publishing and test tool only, marked dev in the lockfile: `wrangler` 4.149.0, `miniflare`, `undici` 7.29.1, `ws` 8.21.0
(3 high), `semver` (2 moderate with `wrangler`). `wrangler` carries its own copies of `undici`, `ws` and `semver`, so only a newer `wrangler` removes them. They do not go into the Worker.
For publishing: no reason to wait, in the builder's view. The notices need a hostile server at the other end, or a use that the deploy does not make (an own certificate check passed as `tls`, a shared cache behind redirects, a WebSocket connection, a version range written by a stranger).
The deploy talks to Cloudflare over HTTPS with the owner's login. What is left is a crash of the command, which the steps after each deploy would show. Do not run `wrangler dev` on untrusted input. Updating `wrangler` is a separate step with its own yes: it is the tool that publishes, so its steps would be checked again.

## 98. A link opens one planned task in Focus after one press on Start (TASK-151, January 1, 2027)

**Context.** The owner wants to go from the chat straight into the work: one press on a link, and Focus runs. Anyone can write such a link, and any page can open it.

**Format.** `https://shinyamadasan.github.io/Time-audit/#start=<plan day id>/<item id>`, each part through `encodeURIComponent()`. The connector's plan tools return both: `target.id` and `itemId`.
It stands behind `#`, so no server sees it, and it leaves the address at once. While it waits, only this tab keeps it (`sessionStorage`, for a reload), with the time of the press. Only ids, no title, name or token.

**Decision: it asks for one press on Start, every time.** The first version started by itself and asked only where something would be lost or ended. The brief allowed that as long as a stranger's page could do no more than
"a task from my own plan starts and I can stop it". Codex review 4 showed that it can do more: a start replaces a name that was typed in Focus and not started, on every other device and tab of the account, and no device can know in time what another one holds.
My Day's own Focus buttons replace it in the same way, but there the owner presses. With one press on Start, every start is the owner's own again. The press also tells the browser that the person is there, so it may play sound.

**What a stranger's page can do now.** Open the app with such a link, and, if it has the id of an open task in today's plan of the person who is signed in, show the question with that task's name on the owner's own screen. Nothing starts, ends or is saved without the press.
- Such an id cannot be guessed in practice, but it is not a secret: when the owner shares the daily list, the partner's account receives the ids of today's tasks (`dailyTasks`, `planUpdate`).
- It gets nothing back: the page that opened it cannot read the app, and the answer is the same line for an unknown, deleted or foreign task.
- Not in a frame of another page, and not in a tab that nobody looks at. A press in the first half second does not count, so a second tap meant for another page is no answer; Enter and Space count only on a button the person went to.

**The question** is a dialog in the page (the look of the long-timer question), not `window.confirm`, which some in-app browsers refuse without a word. It names what the start would end or replace on this screen: a timer, Away, a break, a name waiting in Focus, the place in another learning task that only this device keeps.
After the press everything is looked at again; if the answer no longer fits, it asks anew. It goes away with Back, another link, another account, and after 15 minutes. A reload asks again. While another dialog of the app is open (its own questions, More, a form), the link waits for that one first.

**It starts once per press.** So no list of used links is kept, and tabs need not talk to each other. When the task's Focus already runs, the link only shows it. A session that runs on another device is never touched.

**It believes the server, not this device's memory.** It waits until plan and running session have arrived (`planStoresLoaded()`, the four accounting sources), at most 30 seconds while the person looks. A task that is still missing then gets 5 seconds more, and so does its prepared session. That it is still the same open task of the same day is asked once more right before the change is kept (`still`, through the `ready` of `stageAccountingChange`). Without a connection it starts nothing and says so; My Day still works offline.

**Not changed:** how time is recorded, Focus lengths, saved data, rules, server. The start is the one of the Focus button (`enterFocusMode` / `LearningUI.startFocus` with `fromCard`).

**Limits.** When another device's clock is behind, its Done can lose to this device's older change of the task (an existing merge rule); then the link still sees the task as open. The installed Android app does not open such links: the phone's browser does. Today's plan only.

## 99. What the owner asked for may go live without a second question (January 1, 2027)

**Status:** the owner's yes of 2027-01-01, 19:53 UTC, in the Orchestrator chat (thread `8544d97b-3751-4e3d-a478-b73763621991`, message `51640ef9-ae38-41f9-b563-a7e008e9a1b1`): "yes, use the new rule". It answers the table the Orchestrator had proposed there at 18:29 UTC, after the owner asked "Why do i need to approve this if the option is already obvious". For ChronaSense only; documents only.

**The table the owner said yes to, word for word** ("I" is the Orchestrator, "you" the owner):

| I go ahead and tell you afterwards | I still ask you first |
|---|---|
| App changes you already asked for, once the full check passes, Codex approves, I've looked at it, and the old version can be put back | New permissions, or changes to the server or database |
| Small fixes and updates needed to finish a job you asked for | Anything that could change or delete your saved data |
| | Anything that changes what your partner can do or see |
| | Spending money, posting, or using passwords or private data |
| | A real choice about how the app looks or works |

**Decision.** That table, as a rule in `CLAUDE.md` § Standing approval. Before this, every release needed the owner's own yes naming it (#95).

**How it is read, always to the careful side.** The conditions of the first row also hold for the small fixes of the second. Each condition is for the exact commit. One reason to ask outweighs all others, and doubt is a reason to ask. Database includes its rules; server includes the Functions, the Worker and anything else that runs there. What the risk gate holds as red-zone (Hard Rules, timer state, entry schema, sync, crash recovery, auth, security, the AI Dev OS with these rules) can touch saved data or permissions, so it always waits for the owner's yes. The start link (TASK-151) qualifies because it leaves all of that as it was. The Orchestrator's look is one more condition, not an authority: it cannot stand in for the owner's request.

**What goes with it.** The owner sees some changes only when they are live; if they don't like one, the old version is put back. So the way back must be ready before, and the owner is told right after.

**Not covered by it:** switching on the learning tools (its own yes of 2027-01-01, and a sitting with the owner and the partner), and work nobody asked for.

**Unchanged:** where a request may come from (#35, #95), review by an agent that did not build it, the release steps, the gate of the unattended runs, the stop conditions. No app code, tool or protection setting changed. These are instructions, not a technical lock.

## 100. The screen speaks about sending only when something stays unsent (TASK-154, January 2, 2027)

**Problem.** Every start showed "Saving…" and "Started offline — awaiting sync. Provisional only…", online too, and every Focus session "Confirmed Focus — restored from authoritative accounting." The owner: "professional apps dont have that."

**Decision.**
- A press of this device that only waits to be sent says nothing for 10 seconds (`accountingOnItsWay`). The same holds for what a page finds waiting when it opens, for its first 10 seconds.
- After that the running card says "Tracking now · not synced yet". Without a connection that is all. Stopped time is one line with its name and length, also when a row says "Saved, not sent yet": that row can be folded away or already say "Done" (review rounds 1 and 2).
- Online and still no answer after 10 seconds: the notice with "Check now", as before.
- Focus: nothing while it runs. A start of Focus that stays unsent is named, because its screen still looks idle.
- The app's own reading of the account can disagree for a moment while the page opens (about 130 ms, measured). It gets 2 seconds, on the clock that no one can set, before it counts as a conflict.

- Review round 1. The 10 seconds are counted from when this page first saw the change, on the clock that no one can set. Without a connection the notice is silent only for what the screen says elsewhere (`accountingUnsentIsShown`); anything else that waits, such as time logged by hand, is one line, "Not synced yet. Your changes are saved on this device and sync when the connection is back." Stored phone use is such a change too. An unfinished step that follows from confirmed time (a routine of Focus) keeps "Check now". A phone-usage question keeps its "Check now" when something new is pressed.
- A routine for sleep comes after other routines and planned tasks, like Sleep in the plan (TASK-155) in what My Day shows first. "Start next" starts a planned task and never ticks a routine.
- Review round 3. A refusal (4xx, not 408 or 429) is a problem and gets 2 seconds, not 10: enough for a change that another device was first with, which is refused too, read again and settled. A request without any answer cannot be told from a slow one, so it keeps the 10 seconds; the notice then comes by itself. What was already said about a failed step does not go away for a new press. A Stop on its way reads "Saved"; without a connection or room it reads "Saved, not sent yet" at once, because that is certain. "Start next" with only Sleep planned and a routine left names the routine and starts nothing.
- Review round 4. Once refused, a change counts as refused until it is settled, whatever a later try answers. Sleep comes after every routine that is left today, also one for later (`routineBeforeSleep`).
- Review round 5. The 2 seconds start at the answer itself, also when the reading of the account after it is slow. A workout routine that is left comes before Sleep too, after the other routines: its import ticks it, so its button opens the routines ("Skip today" is there).
- Review round 6. A button for a routine stands for the routine it shows. "Open routines" only ever opens the routines, and "Done" ticks only the routine on the button: a page left open over midnight says that the routine changed, and ticks nothing.
- Review round 7. Focus always opens Focus. When a workout is first, it opens without a task, and starts neither the workout nor the Sleep after it.

**Not quiet, at once as before:** everything `accountingOnlyUnsent` does not know as a plain wait: a conflict, a hold, no room, old entries, a record that cannot be read, a capture that only the page holds, a refused transport, and another account's or device's command.

**Unchanged:** what is saved, sent, counted, exported and undone. Unsent time is still in no total.

## 101. Every undone task stands open and can be started; yesterday's are moved first (TASK-156, January 2, 2027)

**Problem.** My Day showed "Do first" and up to three priorities; other tasks were folded away, and yesterday's undone tasks had no way to start them in one press. The owner: "what if i want to start a different task first?"

**Decision** (the owner's "yes to both"; replaces the limit of three priorities of TASK-061, December 2, 2026).
- All undone tasks of today are in the open list with their ▶. Only completed ones are folded.
- ▶ on a row of "Not ticked on <weekday>" is the menu's own move to today, followed by the same start as on today's rows. What cannot start is asked first, so a refused start moves nothing.
- Today has a task of the same name: that one starts and nothing is moved. Same means the whole name, capitals and spaces aside. "Dinner" and "Dinner with Ana" are two tasks. If today's is done already, nothing happens and a message says so.
- Undo (10 seconds) takes back the move only. The timer keeps running, and its time is kept under the task's name; the message says to press Stop. Undo is refused when the task changed in the meantime.
- Undo compares the whole task, not only its time of change. While a lesson of that task runs it waits for Stop, because the lesson finds its page by the task.
- A moved SOP task is linked to its checklist again, for its new id. Ticks made yesterday stay with yesterday's. The menu's own move does not do this yet: an older gap, not part.
- Review round 2. The key of that link is the id with `|` for every character the SOP store refuses, and shortened when it is longer than 80 (`sopItemKey` in sop-ui.js): the id of a moved task has colons, and in a Personal Day a time zone, and an app of an older version would refuse the whole store if it found one. A link made in the SOP panel goes along too. If it cannot be linked, the message says so.
- Review round 3. Some tasks cannot be moved a second time: one that was moved before into a calendar or Personal Day plan, and some from Brain Dump (`plan-authority.js` takes no such id). That is older than this task, and a change there would change what is saved and sent to other devices. So ▶ says it in plain words and what to do: add it as a new task for today.
- Undo compares with the task as it was moved, read before the start: an edit made while the start is on its way is never taken out.
- The keyboard goes with the task, by its id, between "Do first", the list and the completed ones. When the task is nowhere, the focus goes to a name, never to ✓ or ▶ of another task. A message on the screen goes with the account.
- A task ticked with the keyboard opens the fold of completed tasks and keeps the focus; a mouse or a finger leaves it closed.

**Not part:** the older backlog ("... older"), which keeps its menu.

## 103. A tick shows at the press; only the screen knows it before the receipt (TASK-158, January 2, 2027)

Measured before: a tick on yesterday's list showed after about 1.2 s, its Undo after 1.3 s (400 ms for each answer of the server), and a tick of today whose
timer runs after the timer was stopped (0.9 s at 700 ms). The screen waited for the whole round trip.

- **Shown, not counted.** `TaskCompletions.ticking(entry)` and `withShownTick(item, dayId)` (one per account, day and task) say what was pressed and is on its way. Only rows read them. The plan, `settled()`,
  the counts, exports and the partner go by the receipt, as before.
- **Back again.** A refusal, a timer that cannot be stopped and "cancel" bring the open row back with the message there was. No answer: "Check again", as before.
- **Quick ticks are sent one after another.** The server saves a tick against the whole room and gives up after three collisions: of five ticks at the same moment one or two
  were lost. Each request is kept on the device before it waits its turn. A check of an uncertain one does not wait for that turn.
- **A reading that became old is read again.** The receipt of one tick makes the reading of the next old; that tick was refused. Now it is read again, at most 8 times.
- **A double press while the timer stops** ticked and unticked the task: the second press ticked it, and the end of the first one turned it round. After a stop it is now only ticked, never unticked.
- **The message comes with the receipt.** The lists are read again after it, and that no longer holds up "Completion saved" and its Undo.
- **Closed too early: told, not repeated.** A press is shown before its request is kept (the list may have to be read first, or a timer must stop). Until then a small note
  `ta3-tick-<id>:<room>` keeps it: task, day, name. It goes when the press is kept, or a second after its refusal was on the visible screen (a page that is closing refuses too, and nobody sees
  that). At the next start a note whose page is gone (Web Lock with the same name; without locks: older than 60 s) is told once: "Not saved before the app closed: … Tick it again."
  Silent when the request was kept ("Check status" has it) or the task already is as wanted. A tick is never repeated by the app: the task may have changed meanwhile. Same for Undo.
- **No note, no early tick** (first review). When the note cannot be written (storage full), the row says "Saving…" and shows the tick only when it is saved.
- **Every refusal is said.** Refused tasks have their own line in the message, with their names, beside a newer "Completion saved". The timer stopped but the plan did not take the tick
  (midnight passed): also said, and the time is kept.
- **"Not saved" only when it is known.** Until the plan and the server's answer are here the app says "Not known yet if this change was saved", and takes that back when the answer comes. All names are
  listed, OK removes only what the message named, and of several open windows one tells it (Web Lock `ta3-lost-ticks:<room>`).

Not done: fewer calls. The reading after a receipt (one call) stays, because it is the check. A faster answer of the server itself would need a change of the Function.

## 104. The page of the partner's day is removed; what is sent stays as it is (TASK-159, January 2, 2027)

The owner does not use "View day". The button, its page and the line "name - Not planned" are gone.

- **Only shown there:** the partner's activity timeline, their deep work and waste totals, their top 3 of tomorrow and whether tomorrow is planned. The tasks of today and the planning numbers are on My Day.
- **Still sent.** Stopping it changes what one person gives another, so it is the owner's decision. Settings now lists it apart: "Also sent, but not shown in the app".
- **To stop the timeline** (not done): leave `today.timeline` out of the record in `buildPartnerViewProjectionForPublish()` and its line out of `PARTNER_SEES`. Each update replaces the whole
  record, so the old timeline goes with the next one. `firebase.rules.json` and the Functions stay. The totals, tomorrow and the top 3 can go the same way; an app version that still has the page would show them as empty.
- `formatFreshness()` had no other reader and is removed.

## 102. A schedule is a guess; a plan for that time is not (TASK-157, January 2, 2027)

A recurring schedule logs a block by itself once it is over. On a day when the person had planned something else for that time, it logged work that
never happened. From now on a due block is logged only if no other task with a time overlaps it.

- Any overlap counts, also five minutes: the schedule then no longer knows how the time was spent, and a missing block can be logged by hand, while
  a false one has to be noticed first. The same activity in the plan is the shift itself and keeps nothing out.
- Done or not makes no difference: planned is enough. A task without a length counts at its start. One without a time says nothing about a time.
- The plan is not loaded for sure: the block waits and is asked again every minute. Nothing is guessed.
- It is checked where a block is made (`autoLogDueTemplates`), on every device. Not at the write step (#51): a block that one device prepared and could
  not send yet is not looked at again, also when a plan for that time is made in the meantime. That gap is small and closing it is red-zone work.
- If the task is deleted or moved away later on the same day, the block is logged then, like any block that is due.

## 105. The partner is sent only what the app shows (TASK-160, January 2, 2027)

The owner's decision, after #104 left the data going while the page that showed it was gone.

- **Not sent any more:** the timeline, the top 3 of today and tomorrow, the deep and waste totals, the deep hours beside the name, and whether tomorrow is planned.
- **How old data goes.** No clean-up job: `/shared` is always written whole, so the next normal update replaces the old record. `/public/deepHrsToday` is removed once at each start,
  and that one number only. Nothing outside these two shared copies is touched. An own device that still runs an older version can put the old form back; the Settings card says so and its
  existing button, or the next update, takes it out again.
- **While the planning numbers are not known,** the last good ones are copied from the stored record into the new one. Nothing else of the old record is kept.
- **`today.dateKey` stays** in the frame: the Function that adds plan updates binds to it. So nothing on the server changes.
- **Note for older versions** (`OLD_PAGE_NOTE_TEXT`). Their page "View day" would say that there are no priorities, which can be untrue. So the record holds one fixed line in the old place:
  "This page gets no data any more...". The totals and the timeline below it still look empty there; that cannot be changed from the sender. The line can go when nobody has such a version.
- **The last update** still moves when time is logged: `_sharedDayMark` (today's entries as text) stays on the device and only makes the record be written again with a new time.
