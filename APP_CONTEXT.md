# ChronaSense App Context

Last updated: 2026-09-19 (My Day UX Simplification V1 final form-semantics correction)

This is the current high-signal context for ChronaSense. Use this when starting a new thread,
onboarding a contributor, or recovering from stale chat context.

## What This App Is

ChronaSense is a personal time-audit app built for honest, low-friction tracking of where time
actually goes. The core loop is:

1. A configurable timer runs in the background.
2. The app pings the user at the interval, usually 30 minutes.
3. The user quickly logs what they were doing.
4. Gaps are filled through retroactive logging, Android phone usage, or browser-extension activity.
5. Daily and weekly views turn the record into behavioral feedback.

The product is personal, not managerial. It is not a team surveillance tool, invoicing system, or
generic dashboard.

## North Star

The product priorities, from `docs/PROJECT.md`, are:

1. Make logging frictionless.
2. Capture the truth with no silent gaps.
3. Never lose logged time.
4. Make insight change behavior.
5. Keep the app simple and maintainable.

The most important safety principle is that logged time must not be lost. Sync, storage, deletion,
tombstones, timer recovery, and crash recovery should be treated as high-risk areas.

## Stack And Shape

- Vanilla HTML, CSS, and JavaScript.
- No framework and no build step.
- Firebase Realtime Database and Firebase Auth.
- Capacitor Android app.
- Chrome/Edge browser extension.
- Service worker for offline/PWA behavior.
- Tests run with `npm test`; Playwright smoke tests run with `npm run test:smoke`.

The app is still centered on a large root `index.html`. Do not read it in full. Read `CODEMAP.md`
first, then open only the named section needed for the task.

Extracted root modules:

- `storage.js`: localStorage, Firebase sync, debounced Today rendering, timer/away sync, entries,
  plans, templates, reviews, and sync event helpers.
- `insights.js`: weekly insight computation.
- `focus-mode.js`: Pomodoro/focus mode, focus blocker overlay, focus music, focus suggestions.
- `focus-wallet.js`: pure Focus Wallet scoring rules.
- `sw.js`: service worker and ping scheduling support.
- `browser-extension/`: companion extension for browser activity tracking.
- `www/`: Capacitor web asset mirror.

## Core Product Areas

- Today view: timer, current state, daily plan, quick logging, gaps, timeline, recent entries, daily
  health, routine prompts, Focus Wallet, and side panels on desktop.
- Timer and ping loop: start, stop, reset, task naming, quick-log modal, native/browser ping paths,
  heartbeat recovery, and timer ownership across devices.
- Logging: quick log, retroactive log, same-as-last, sleep shortcut, common activities, voice input,
  editing, deletion, merged display rows, and undo.
- Gap and timeline display: day windows, overlap clipping, display-only merging, untracked-time
  recovery, and day browsing.
- Planning and review: 1-3 item Today Plan, daily review, tomorrow plan picker, weekly planning,
  and Reflect history.
- Focus mode: Pomodoro sessions, blocker overlay, break flow, deep-work progress, lo-fi music, and
  focus session logging.
- Focus Wallet: dormant. The scoring rules (`focus-wallet.js`) and `focusRedemptions` storage
  remain, but every user-facing surface (header menu, Today card, reward overlay, Review "Wallet"
  cell) was removed in `motivation-pressure-cleanup-v1`. No points, rewards, or "focus debt" are shown.
- Away and break tracking: away labels, elapsed timer, break modal, and synced active state.
- Week and Reflect views: energy split, top activities, unlogged hours, week comparison, focus
  heatmap, daily reflections, and weekly review. (The deep-work streak was removed from the Week
  view and the shared partner payload in `motivation-pressure-cleanup-v1`; the 60-day streak
  calendar remains dead desktop-only UI.)

- Day templates: recurring schedule blocks, selected-day editor, auto-log due templates, template
  suppression, and update offers from real entries.
- Settings: timezone, ping interval, deep-work goal, review hour, hourly rate, presets, activity
  cleanup, sync controls, and account state.
- Android tracking: UsageStats sessions are rebuilt from foreground/background events and logged
  when above the minimum duration.
- Browser extension: tracks active tab sessions for supported sites and writes to Firebase under
  the signed-in user's account.

## My Day UX Simplification V1

The `feat/my-day-ux-simplification-v1` review candidate consolidates the normal My Day page into
one planning surface. `UP NEXT` stays first, a universal `+ Add` dispatches to the existing plan
or commitment stores, and the always-visible timeline owns the authoritative My Day interval,
previous/next navigation, and direct calendar jump. The previous standalone My Day summary,
Today/Next switcher, large Upcoming card, separate Top Priorities and Other Tasks blocks, permanent
day-action row, main-page routines checklist, `Entry actions`, and `Accountability` heading are
not part of the normal hierarchy anymore.

`tomorrow-timeline-model.js` now projects existing plan items and commitments into typed display
rows alongside the existing schedule/template and actual-entry projection. Untimed plan items
remain visible in a bounded `ANYTIME` lane; timed plan items are placed at their real time. A
planned row's checkbox changes only the authoritative plan item's `done` state. Editing title,
kind, date, or time keeps the same item id, resolves destination ownership through
`PlanAuthority`, and enforces the existing maximum of three priorities. Planned intent never
becomes evidence, and no completion fabricates elapsed time.

Secondary information is deliberately compact: stale recovery is a counted disclosure that
opens the unchanged recovery actions, So Far remains calendar-day evidence below the timeline,
and partner status plus Planning Streak share one small accountability card. Routine completion
semantics are still calendar-day based and unchanged; the checklist and management workflow
remain reachable from the secondary routines dialog. Full future-day browsing also remains
available from the menu. No planning, commitment, evidence, routine, partner-sharing, or Firebase
schema was replaced.

The FIX FIRST corrections keep that hierarchy and make its mutation contracts explicit.
`PlanAuthority.scheduledDateForTarget()` is an optional presentation inverse: a truncated My Day
may have no local-noon date, in which case it returns no date instead of making the form unusable.
Untouched Add/Edit forms remain anchored to their authoritative My Day. Entering a time searches
the local civil dates overlapping that target and accepts exactly one instant inside its half-open
interval; changing the date explicitly uses the existing date/time or date-only noon contract and
may relocate the item. Direct Add/Edit reject any target whose authoritative interval has ended;
Unfinished recovery remains the only path for historical work. Cross-day edits retain the item id
and carry a monotonic relocation revision on both destination and source tombstone. A relocation
outranks an ordinary stale edit, equal-sequence moves use a stable writer/day tie-break, and a
later explicit move increments the sequence; authority projects at most one active location across
legacy and operational records. Clearing time also clears `durationMinutes` and `endClock`.
So Far is visibly labelled `Calendar today` (its evidence scope did not change), and Inspect
routines opens the existing dialog, expands the relevant details, and focuses its summary.

## Product Boundary (established Phase 11.5)

Between Phase 6 and Phase 11 this repo grew four "Life OS" surfaces (Learning Plans,
Capability/Career, the Life Character Sheet, Cross-Domain Intelligence) plus a shared Life Ledger
and an Obsidian sync pipeline, on top of the original time-audit product. This section is the
product-boundary decision that resulted, so a feature request can be placed correctly without
re-litigating it.

**Canonical loop (ChronaSense):** CAPTURE TRUTH → UNDERSTAND TODAY → INTERRUPT DRIFT → REVIEW
BEHAVIOR → IMPROVE NEXT ACTION. A feature belongs in *core* ChronaSense only if it materially
improves at least one of: (1) frictionless capture, (2) no silent gaps, (3) truthful time
awareness, (4) focus/accountability, (5) behavioral correction from recent activity. Otherwise
it is adjacent, not core — see below.

**Cross-repo architecture principle** (already stated in `docs/LIFE_LEDGER_CONTRACT.md`, reused
here as the north star for the split): *Apps record facts. Life Ledger connects them. Obsidian
remembers them. Claude interprets them.*

- **ChronaSense owns:** time/activity capture, timer/pings, gap recovery, browser/Android
  activity capture, intentions / Today Plan, Focus Mode, the Awareness Signal card (today's
  behavioral read), the calm daily/weekly time-awareness review, and the accountability-partner
  pairing (see "Shared / Accountability access" below — a linked partner sees deep hours only
  today; a bounded `uid_<uid>/shared` node is reserved for planned-priority sharing but is not
  built or deployed). Everything in "Core Product Areas" above. The pressure
  mechanics that used to sit here — Focus Wallet / "focus debt", the deep-work streak, and
  "penalty mode" / "focus lock" escalation — were retired in `motivation-pressure-cleanup-v1`.
- **Life Ledger owns:** the append-first, cross-app factual event history
  (`life-ledger-core.js`, `life-ledger-runtime.js`, `life-ledger-transport.js`,
  `life-ledger-sync-*.js`). ChronaSense is one of three source apps that write into it
  (alongside the sibling Workout and Meal apps) — it is shared infrastructure hosted in this
  repo, not a ChronaSense feature.
- **Obsidian owns:** durable human-readable memory (`obsidian-life-ledger-*.js`,
  `scripts/*obsidian*`) — a one-way, append-only export of Life Ledger facts. Also shared
  infrastructure, not a ChronaSense feature.
- **Claude / intelligence layer owns:** interpretation, recommendations, synthesis, "what
  should I do next." `cross-domain-intelligence-model.js` currently does a deterministic,
  rule-based (non-LLM) version of this job *inside* ChronaSense — see classification below.

**Ambiguous subsystem classification** (A = legitimately ChronaSense, B = shared Personal-OS
module correctly colocated in this repo for now, C = should eventually live elsewhere):

| Subsystem | Class | Why |
|---|---|---|
| Learning Plans (`learning-plan-*.js`) | B | Personal knowledge-development tracking with its own top-level nav tab; writes `plan_step_completed` evidence into Life Ledger and reads Focus outcomes, but browsing/editing plans is not time-audit capture. |
| Capability/Career (`capability-career-*.js`) | B | Explicitly documented (`docs/ARCHITECTURE.md`) as *contextual interpretation* ("this fact demonstrates this capability"), distinct from Life Ledger's *factual history*. Career development, not time tracking. |
| Life Character Sheet (`life-character-sheet-*.js`) | B leaning C | A cross-domain "where am I right now" snapshot with 6 raw domain-coverage fields (`focus`, `time`, `learning`, `capability`, `workout`, `meal`) — 4 of 5 conceptual sections are about domains outside ChronaSense, with `focus` + `time` grouped as one ChronaSense section. |
| Cross-Domain Intelligence (`cross-domain-intelligence-*.js`) | B, strongest C candidate | Does the job the boundary above assigns to "Claude / intelligence layer" (recommendation/synthesis), just without an LLM. Legitimate today because no external intelligence layer exists yet; first candidate to migrate out once one does. |
| Life Feed (`life-feed-*.js`) | B | A read-only unified timeline over Life Ledger events. A viewer for shared infrastructure, not itself time-audit capture. |

No subsystem was moved in Phase 11.5 — this table is the conceptual-ownership decision only,
per the phase's own scope boundary.

**Legacy / consolidation candidates:**
- `ai_studio_code (1) - Copy.html` and `ai_studio_code (1) copy.html` — dead prototype files
  (~250 KB). No longer the only home of `triggerPenaltyMode()` (Phase 11.6 defined it in
  `index.html`). Still dead weight; deletion deferred (Phase 11.7 kept scope to conceptual/UI
  duplication, not repo file hygiene).
- `docs/DECISIONS.md` — **resolved in Phase 11.7.** Was a parallel decision record (D-001 an
  unfilled placeholder; D-002/D-003/D-004 real, substantive — D-003/D-004 are the
  Capability/Career architectural decisions this file relies on above). Root `DECISIONS.md` is now
  the single canonical log; D-002/D-003/D-004 were migrated into it verbatim as entries 23/24/25
  (original ids kept as aliases); `docs/DECISIONS.md` is now a pointer stub, retained only because
  `tools/Verify-Decisions.ps1` / `tools/Check-DocsConsistency.ps1` still read that path.

## Shared / Accountability access (`shared-access-hardening-v1` — LANDED, deployed to production)

Prerequisite security milestone for the Wife/Shared Accountability feature. Landed to
`main` and rolled out to production (rules deployed, client live) 2026-09-11. See
"Wife / Shared Accountability V1" below for the feature this unblocked.

- **Principle:** for any partner-visible state, the **owner writes** their own node and the
  **reciprocally-linked partner reads** it; everyone else is denied. Read authorization keys
  off the *owner's own* `partnerUid` (plus the viewer's), so an attacker cannot self-grant by
  writing their own `partnerUid`.
- **`firebase.rules.json` changes (candidate):**
  - New `uid_<uid>/shared` node — owner-write, reciprocal-partner-read, else deny. No client
    reads/writes it yet; it exists only so the boundary is in place before any payload does.
  - `uid_<uid>/public` (legacy deep-hours payload) read **tightened** from any authed user to
    owner + reciprocal partner. Payload and write rule unchanged; the partner card still works.
  - `uid_<uid>/partnerUid` write **tightened** to owner-only (was any authed user — a pair-hijack
    vector). `uid_<uid>/nudges` write tightened to the linked partner only (was any authed user).
  - `pairs/<code>` read restricted to the two participants (was any authed user — a UID
    directory); write rules make `partner` a one-shot claim and `creator` immutable.
- **Pairing flow reworked** (`storage.js` `watchPairCode` / `acceptPairClaim` /
  `rejectPairClaim` / `cancelPairRequest` / `clearPartnerLink`, `index.html` `connectPartner` /
  `removePair` / `renderPartnerSettings` + a `#partner-pending` panel): each client writes only
  its **own** `partnerUid`, coordinating through the shared `pairs/<code>` record. No client
  writes the other user's relationship field.
  - **F1 — `securePairCode()`:** pair codes come from `crypto.getRandomValues` (rejection
    sampling, unbiased), never `Math.random()`. Format unchanged: 6× `[0-9A-Z]` (~2.18e9 ≈ 31
    bits). Throws rather than falling back if no secure RNG exists.
  - **F2 — explicit creator acceptance:** claiming `pairs/<code>/partner` is only a *request*.
    The creator sees a pending "Accept / Reject" state and **nothing is written to
    `uid_<creator>/partnerUid` until they click Accept**; the joiner shows "waiting for
    approval" and writes its own `partnerUid` only after it sees `pairs/<code>/accepted`
    (a non-authoritative handshake flag — the rules still gate on the two `partnerUid`s).
    Reject burns the code and links no one. Pending state survives reload and never
    auto-accepts. **Rule fix:** the non-creator `pairs/<code>` write clause now also pins
    `accepted`/`createdAt` unchanged (a claimant could otherwise combine "claim partner" with
    "set accepted:true" in one write, forging the flag without ever reaching `/shared` or
    `/public`). Only the creator's own-node clause may set `accepted`. No client change.
- **Proof:** `firebase-rules.test.js` (pure-JS `targaryen` over the real `firebase.rules.json`
  — the Java-based Emulator Suite is unavailable here) + `tests/pair-accountability.spec.js`
  (two-page client handshake: F1 RNG, no-auto-link, Accept convergence with each side writing
  only its own `partnerUid`, reload-stays-pending).
- **Deployment:** LIVE. Independent review verdict on the model was PASS; F1/F2 were the two
  required fixes. Rules are deployed to production; the client is live on GitHub Pages.

## Motivation Layer (current inventory; `motivation-pressure-cleanup-v1` outcomes noted inline)

`motivation-pressure-cleanup-v1` (pre-dogfood, post-onboarding-rewrite) retired the pressure
mechanics that contradicted the new onboarding contract (planning optional, Open Day valid,
unknown allowed, missed days create no backlog). Removal was deletion-only: no data model,
Firebase-rule, or `focusRedemptions` change; historical `entries` and wallet records are intact.

| Mechanism | Behavior it targets | Disposition |
|---|---|---|
| Focus Wallet | Turned deep-work minutes into spendable "points," costs waste/sports time against balance, allowed negative "focus debt." | **USER SURFACE REMOVED (`motivation-pressure-cleanup-v1`).** Header-menu item, Today card, `#focus-wallet-overlay`, and the Review "Full analysis" Wallet cell are gone. `focus-wallet.js` scoring rules + `focusRedemptions` storage/sync stay **dormant** (no migration); `getCurrentFocusWallet()` is retained only for the Phase 6G.2 honesty regression. No replacement mechanic. |
| Identity level (`computeIdentityScore()` / `getIdentityLevelWithEmoji()`) | Labelled the user by deep-work block count ("who you're becoming"), shown in a Today stat tile. | **REMOVED (Phase 11.7).** The tile had been `display:none` since 2026-07-10; its only input was today's deep-block count, identical to the `#s-deep` tile beside it. No unique behavioral value, no persisted data. Awareness Signal covers the honest deep/waste read. |
| Deep-work streak (`computeStreak()`) | Consecutive-day "don't break the chain" pressure. | **REMOVED from every user-facing / shared surface (`motivation-pressure-cleanup-v1`).** No longer on the Week view, no longer in the `publishPublicStats` partner payload, no longer on the partner card. `computeStreak()` / `computeCleanStreak()` still back the dead, CSS-hidden desktop side panel and the `#s-streak` Today tile; those were left as-is (no live pressure). No replacement consistency signal was added — dogfood decides if one is needed. |
| Penalty / escalation (`checkEscalation()` → `triggerPenaltyMode()`) | "The most forceful nudge": 5+ consecutive waste/missed entries silently set a 60-min block and a 60s exit delay + toasted "Penalty mode" / "Focus lock active". | **REMOVED (`motivation-pressure-cleanup-v1`).** Both functions and all three call sites deleted. The app no longer rewrites the user's own `exitDelay` / `intervalMin` or toasts a penalty after undesirable logging. Existing user-chosen values are untouched. |
| Focus score ("Score N" 0–100 pill) | One-number daily grade on Reflect → "Today's summary". | **PILL REMOVED (`motivation-pressure-cleanup-v1`).** The factual split bar, metric tiles, and peak-hour line remain. `focusScore` is still computed and still selects the summary's insight tier (`getDailySummaryInsight`), but no grade is shown. "Brutal Mirror" coach tone is unchanged (opt-in, default `analyst`) — flagged for Wife/Shared V1 to force `analyst` on shared instances. |
| Awareness Signal ("Today's Signal", `renderAwarenessSignal()`) | Real-time honest read of today (deep/waste %, peak focus hour, worst waste activity, time since last deep block). | KEEP — this is Goal #4 ("insight must change behaviour") made concrete. |
| Focus screen progress | Pomodoro dots + "X / Y blocks" deep-progress bar + user-set weekly deep goal. | KEEP — factual, non-punitive, no points/streak/persistence-beyond-the-day. Not touched by the cleanup. |
| Focus Mode | Pomodoro session + full-screen blocker + exit-delay friction. | KEEP — the only mechanism that *intervenes* in the moment rather than reporting after the fact. |

## Review Surfaces (current inventory, Phase 11.5)

| Surface | Covers | KEEP / MERGE-CANDIDATE / LEGACY-CANDIDATE |
|---|---|---|
| Day Review Modal (`openReview()`, `checkReviewPrompt()`) | Daily review + closeout, including missed-closeout graveyard-shift handling (a morning review hour makes the prior calendar day due the next morning). Documented in `CODEMAP.md` as "the daily habit hook the whole plan loop hangs on." | KEEP — this is daily review, closeout, and missed closeout combined already; no separate missed-closeout surface exists to merge. |
| Review Plan Picker (`openReviewPlan()`) | Turns the review's "tomorrow's focus" into the next day's 1–3 item Today Plan; the plan picker. | KEEP — tightly coupled to the Day Review Modal, not a separate concern. |
| Reflect View (`renderReflectView()`) | Weekly review, weekly planning, streak calendar, focus heatmap, daily-reflection history — Week/Month view lives here too (`renderMonthOverview()` is a mode toggle inside the Week tab, not a separate view). | KEEP — already the single consolidated weekly surface; Week/Month is one view, not two. |

Net finding: this inventory is already consolidated. Phase 11.7 re-verified all three surfaces
against live code — daily review / weekly Reflect / missed-closeout each serve a distinct job —
and left them unchanged (KEEP). Phase 11.7 removed identity level; `motivation-pressure-cleanup-v1`
then retired the Focus Wallet surface, the deep-work streak, "penalty mode", and the 0–100 score
pill (table above). Awareness Signal and Focus Mode remain untouched.

## Distraction Signals — Explicitly Scope-Limited (Phase 11.5; built and integrated as Phase 11.8)

Existing infrastructure already covers distraction *detection* (browser tab sessions, Android
UsageStats, distraction heuristics in `insights.js`, Focus Mode intervention). Phase 11.8 built
**derived metrics surfaced on existing screens only** — no new collector, tab, dashboard, score,
daemon, blocker, Firebase subsystem, or Life Ledger coupling:

- `attention-signals.js` — pure, deterministic `deriveAttentionSignals(entries, opts)`. Reads the
  `entries` array only. Classifies each block as focus / neutral / distraction by its own energy
  label or Today Plan membership (never by app/window), so related-tool switching stays one
  coherent stretch. Outputs: longest coherent stretch (min), attention breaks, likely distraction
  (`~N min`, withheld below 15 classified min), recoveries + median recovery time. Hedged
  language throughout — an estimate of attention, not an exact cognitive measure.
- Surface: the existing end-of-day review modal (`openReview()`), in an "Attention today" block
  above the win/waste fields. No other surface.
- Manual calibration: one optional `reviews[dateKey].focusRating` — `'focused' | 'mixed' |
  'distracted'` or `null`. Stored in the existing `reviews` object, synced via the existing
  `rooms/<code>/reviews` path. Never fused into the automatic numbers; Phase 12 may interpret the
  two side by side. Awareness Signal, streaks, Focus Wallet, Focus Mode, and penalty/escalation
  (FREEZE) are untouched. Integrated to main as `bc552ca` (independent-review fix `254ab57`).

## Known Live Bugs (bounded)

- **`triggerPenaltyMode()` / `checkEscalation()` — REMOVED in `motivation-pressure-cleanup-v1`.**
  Phase 11.6 (`f3887db`) had restored `triggerPenaltyMode()` (previously an undefined-in-production
  `ReferenceError`); the whole penalty/escalation mechanic has since been deleted — both functions,
  all three call sites, and the ESLint global — because silently rewriting the user's own
  `exitDelay` / `intervalMin` and toasting "Penalty mode" contradicts the post-onboarding tone.
  No known live bug remains here. (Original audit: `planning/PROPOSALS.md` PROP-007.)

## Fragile Areas

These rules come from `AGENTS.md` and `CODEMAP.md`. Read the relevant implementation before touching
any of them.

- `clipOverlapsForDisplay()` must return shallow copies, not mutate source entries.
- `mergeConsecutiveForDisplay()` must preserve `_mergedIds`.
- `computeGaps()` must anchor to `getWorkDayStartTs()`, not first-entry time.
- `_stopHeartbeat()` must run on clean exits such as `resetTimer()`, `stopAndLog()`, and
  `confirmExitFocus()`.
- `_todayRenderKey` must keep the `'__FORCE__'` sentinel.
- The heartbeat crash-detection IIFE must run once, first, and undeferred.
- `doPing()` must keep the device-owner guard.
- Timer restore must happen before `renderToday()`.
- Entry schema, RTDB sync, tombstone merge/delete behavior, and crash recovery are red-zone areas.

## Documentation Reality

Useful and reasonably current:

- `APP_CONTEXT.md`: this current context snapshot — stable purpose + durable invariants +
  the Phase 11.5 product boundary.
- `README.md`: user-facing overview and feature list (does not cover the Life OS surfaces —
  that gap is intentional; README is onboarding, not volatile project state).
- `docs/PROJECT.md`: product north star and non-goals. Still accurate; changes rarely.
- `CODEMAP.md`: structural map for `index.html` and every extracted module, including the
  Learning Plan / Capability-Career / Life Ledger / Obsidian / Life OS files. This is current
  through Phase 11 and is the single source of truth for "what code exists."
- `CHANGELOG.md`: accurate, append-at-top history through Phase 11 (2026-09-04). Read this,
  not `STATUS.md`, for what actually shipped — see the note below.
- `STATUS.md`: see "Two parallel tracks" below — its own stated role (current working memory)
  had gone stale until the 2026-09-04 entry added during this reconciliation.
- `docs/LIFE_LEDGER_CONTRACT.md`: current; source of the cross-repo architecture principle used
  above.
- `SMOKETEST.md`: manual verification checklist.

Known stale or incomplete (corrected 2026-09-04):

- `docs/ARCHITECTURE.md`: **no longer a pure placeholder** — it now documents Capability/Career
  V1 in real detail (entry points, storage, evidence semantics). It just doesn't cover any other
  subsystem yet. Treat it as "real but partial," not "placeholder."
- `docs/DATA_MODEL.md`: still a placeholder (`TODO.` only, 4 lines).
- `docs/FEATURES.md`: still a placeholder (`TODO.` only, 5 lines).
- `docs/DECISIONS.md`: **resolved in Phase 11.7** — now a pointer stub. Root `DECISIONS.md` is the
  single canonical decision log; D-002/D-003/D-004 were migrated into it (entries 23/24/25).
- `planning/ROADMAP.md`, `planning/PROPOSALS.md`, `planning/BUILD_QUEUE.md`, `TASKS.md`,
  `HANDOFF.md`: structurally fine but describe a pipeline (captures → triage → PROPOSALS →
  human-approves → ROADMAP → BUILD_QUEUE → TASKS → Codex) that has been stalled since
  2026-07-20 and was not how Phase 6 through 11 actually got built — see "Two parallel tracks."

## Two Parallel Tracks (the core Phase 11.5 finding)

This repo has been running two disconnected workflows since late July:

1. **The gated pipeline** (`captures/` → `planning/PROPOSALS.md` → human approval →
   `planning/ROADMAP.md` → `planning/BUILD_QUEUE.md` → `TASKS.md` → Codex). `STATUS.md` shows
   15+ consecutive automated triage runs (2026-08-14 through 2026-08-17) reporting the same
   stuck state: 13 proposals enriched and scored, zero approved, because the human step
   ("set the Current Objective") never happened. `planning/ROADMAP.md`'s "Current Objective"
   and "Approved Backlog" are still literally empty as of this update.
2. **An ad-hoc Phase-branch track** that bypassed the pipeline entirely: Phase 6 (Unified Life
   Feed) through Phase 11 (production hardening) were each built and merged to `main` directly,
   tracked only via `CHANGELOG.md` `## Phase N` headers and branch names
   (`feat/<name>-v1`) — never touched `planning/PROPOSALS.md`, `ROADMAP.md`, `BUILD_QUEUE.md`,
   `TASKS.md`, or `HANDOFF.md`. This is where essentially all real feature work since
   2026-09-01 lives.

Practical effect: reading `STATUS.md`, `HANDOFF.md`, or `TASKS.md` alone gives a *false* picture
that the app has been frozen since 2026-07-21. Reading `CHANGELOG.md` gives the true picture.
This split itself was a Phase 11.7 candidate (either retire the unused gated-pipeline docs, or
resume feeding them). **Phase 11.7 verdict: DEFER.** The dormant layers (`PLAN.md`,
`planning/BUILD_QUEUE.md`, `planning/DONE.md`, `planning/CODEX_READY.md`, `planning/DIGEST.md`,
`HANDOFF.md`, `TASKS.md`) are wired into six `tools/*.ps1` scripts; retiring them safely is an
AI-Dev-OS (`tools/` red-zone) task on its own, out of scope for a phase that must stop for
independent review. `planning/PROPOSALS.md` (13 real enriched proposals) and `planning/ROADMAP.md`
stay as the live idea/backlog record. See `planning/ROADMAP.md` "Deferred (Phase 11.7)".

## Current Repo State As Of This Update

**STALE SNAPSHOT (frozen at Phase 11.5, 2026-09-04).** This section is a point-in-time
record and has not been updated since. For actual current state, read `STATUS.md`'s
top entry instead -- as of 2026-09-16 it is far more current than this section
(`main` has moved through Phase 12.0A plus ~47 further commits since the HEAD below).
The rest of this file's product-boundary/subsystem/motivation-inventory content
above is not time-sensitive in the same way and was left as-is.

- Branch: `main`, HEAD `1fe439af9e47c74d1100eba6e6b551eda7d4001a`, tracking `origin/main`.
- Working tree: exactly `M README.md` (a small, already-sensible "Start Here" pointer to this
  file and `CODEMAP.md`, uncommitted) + `?? APP_CONTEXT.md` (this file, uncommitted) — both
  verified live and hash-matched against the values Phase 11.5 was briefed with.
- Phase 11 (production hardening + its review-fix pass) is the latest work in `CHANGELOG.md`,
  both logged as "(built, NOT integrated)" / "(built, NOT activated)" — accurate descriptions of
  what the Builder pass itself did (real scheduler/config/outbox/vault never touched during the
  build). **What those entries do not capture: a human has since installed the real Windows
  Scheduled Task for real.** Verified live on 2026-09-04: task `ChronaSense Life Ledger Sync` is
  `Enabled`/`Ready`, 15-minute cadence, last run succeeded (`Last Result: 0`) at 11:47 AM, next
  run 12:02 PM. Production background sync is genuinely live — this is a real gap between
  "what the CHANGELOG says as of the commit" and "what is true today," caused by the activation
  step being an intentionally-separate, out-of-band human action (`setup-life-ledger-sync-
  scheduler.ps1 -Action Install -Apply`, not a Codex/Claude build task) that nothing writes back
  into `CHANGELOG.md` for. Treat the Task Scheduler state, not the CHANGELOG wording, as the
  source of truth for "is it live."
- `triggerPenaltyMode()` bug: confirmed still live — see Known Live Bugs above.
- `TASKS.md`: TASK-001 through TASK-003 are `done`/`approved`; no active `status: codex` task.
  Irrelevant to how Phase 6-11 actually shipped — see "Two parallel tracks."

## How To Resume Work

For development tasks:

1. Read `CODEMAP.md` (current through Phase 11 — includes every Life OS module).
2. Read `CHANGELOG.md`'s top entry for the actual latest work — not `HANDOFF.md`/`TASKS.md`,
   which track a separate, currently-stalled pipeline (see "Two parallel tracks").
3. Read only the relevant `index.html` section named in `CODEMAP.md`.
4. Run the requested verification, usually `npm test`.

For product/context work:

1. Start with this file — it now carries the product boundary, subsystem ownership, motivation
   and review-surface inventories, and the scope-limited distraction direction (Phase 11.5).
2. Use `README.md` for the core ChronaSense feature inventory (Life OS surfaces intentionally
   excluded there).
3. Use `docs/PROJECT.md` for north-star decisions.
4. Use `planning/ROADMAP.md` for the forward-looking phase sequence.

## Phase 6 — Daily Operating Loop V1 (review candidate, 2026-09-07)

Today now derives reusable routines with exact, window, context, and anytime cues. Intentions never auto-log facts. Local routine state reuses existing Learning, Focus, and Ledger completion boundaries. Workout requires an explicit stable routine link and a unique fact with agreeing source/start date; otherwise use existing Manual completion. Learning binds only Next Step, never a completed fact; streaks require current scheduled occurrences. No live ingestion was added. [Model, limits, friction audit, and chaos evidence](docs/DAILY_OPERATING_LOOP_V1.md). Not merged or deployed.

## Time Truth V1 (review candidate, 2026-09-11)

**Canonical rule:** `absolute instant + account timezone → ChronaSense dateKey`. Device
OS timezone is provenance only — it never decides Today, Timeline, Plan Tomorrow,
Review, daily totals, gap reconciliation, passive-evidence dateKeys, or Life Ledger
date assignment. A work PC on `America/Phoenix` and a phone on `Asia/Manila` must
produce the same day assignment for the same instant, based on the account's
`settings.timezone` (already-existing, IANA string, synced across devices via
`localStorage['ta3-tz']` + `rooms/<roomCode>/settings.timezone`).

Rediscovery found this architecture largely already correct: `storage.js`'s
`getDateInTZ(ts, tz)`/`toDateKey(d)` were already the canonical, `settings.timezone`-
aware dateKey derivation, consistently used by Today/Timeline/Review/Plan Tomorrow/
phone-usage import, and `sumEntryMinutes()`/`clipEntryToDateForDisplay()` already
correctly clip cross-midnight intervals at the account-timezone day boundary. Plan item
`when` was already interpreted in the account timezone via `tzParseTime()`, never
device-local. This milestone closed the real remaining gaps:

- **`getWeekKey()`** used raw device-local `Date` getters — fixed to use UTC getters
  plus a new `weekKeyOffsetFromToday(n)` helper that resolves "today" via the account
  timezone first (`storage.js`). Reflect/Weekly-Review week selection now matches
  Today/Timeline's account-timezone authority.
- **Browser extension timezone bootstrap**: `signIn()` now `await`s
  `fetchUserTimezone()` before `startTracking()` (previously fired-and-forgotten,
  racing the first flush); `init()` now best-effort re-fetches on every service-worker
  wake so a later timezone change in the web app eventually reaches the extension
  without requiring re-sign-in. A `userTimezoneConfirmed` flag and per-entry
  `tzConfirmed` marker distinguish "fetched from the account" from "device/cached
  fallback" as honest provenance (`browser-extension/background.js`).
- **Browser extension idle/sleep**: added `chrome.idle` (5-minute threshold — see
  `IDLE_THRESHOLD_SECONDS`), a `lastHeartbeat` cap, and gap detection on
  service-worker restart. Idle/locked state, an idle periodic-alarm check, and a long
  unobserved gap all close the session at the last confirmed-active heartbeat instead
  of bridging it forward as continuous browsing.
- **Native "PC Time" ticker**: no longer inherits `lastEntry?.energy || 'deep'` — uses
  a fixed `'shallow'` value, never claiming confirmed deep work or waste
  (`startPCTimeLive()` in `index.html`). It was already excluded from confirmed
  analytics (`isComputerSessionEntry()`); this milestone additionally excludes
  unverified-presence entries (passive browser/phone observation OR PC-Time context —
  see `isUnverifiedPresenceEntry()` in `evidence-interpretation.js`) from **gap-closing**
  (`computeGaps()`) and the unlogged-hours widget (`renderUnloggedHours()`), so a period
  covered only by unconfirmed evidence still reads as an honest gap rather than "fully
  accounted for." Raw duration totals still count them, unchanged.
- **Downstream containment**: `chronasense-life-ledger-adapter.js` now tags native
  PC-Time/Screen-Time context as `captureMethod: 'computer_session'` (previously
  indistinguishable from a real manual `quick_log`); `capability-career-analytics.js`'s
  `currentEvidenceScope()` now excludes `browser_usage`/`phone_usage`/
  `computer_session` captureMethods from confirmed capability/career evidence, not just
  `scheduled_template`.
- **Timeline presentation**: passive/computer-session rows carry a small label so an
  uncertain block doesn't read as identical to a confirmed one — but the two are not
  the same claim: genuine device/site telemetry (`isPassiveObservationEntry`) shows
  "OBSERVED"; the native PC-Time ticker (`isComputerSessionEntry`, no idle/lock/
  activity signal at all) shows "TIMER" instead, never "observed" (fix-first, per
  independent review).
- **`clearTodayOnly()`** now derives "today" from `getDateInTZ(e.tsStart || e.ts, tz)`,
  the same account-timezone-safe pattern `clearSelectedDay()` already used, instead of
  trusting the raw stored `e.date` field (fix-first, per independent review — a
  destructive action that could otherwise skip or wrongly delete entries whose stored
  `.date` disagreed with their true account-timezone day).
- **Planning UX**: `planTimezoneHintHTML()` shows "Times use `<Zone>` time (this
  device is on `<OtherZone>`)" near the plan-add input, only when device timezone
  differs from the account timezone.

No custom life-day boundary (still midnight in the account timezone). No historical
data rewritten — new semantics apply prospectively only. Firebase security rules,
Shared Access architecture, and Wife/Shared were not touched. See
`time-truth-timezone.test.js`, `time-truth-pc-time.test.js`, and
`browser-extension/time-truth-idle.test.js` for the new focused coverage. Branch
`feat/time-truth-v1`, uncommitted, unpushed, pending independent review.

## Timeline Truth Follow-up V1 (review candidate, 2026-09-11)

Bounded follow-up fixing three dogfood truth/semantics gaps a production audit found
exposed (not caused) by Time Truth V1 — all pre-dated it and are byte-unchanged in its
own diff. `index.html` only.

- **Today "So Far"**: `computeTodayHealth()` now filters through
  `hasConfirmedEnergyClassification()` before summing deep/waste minutes, the same
  evidence-boundary rule `computeCloseoutSummary()` already used — passive browser/phone
  observation no longer inflates the Today stat cards.
- **Gap label**: a Timeline gap row now reads "No confirmed activity" instead of
  "Untracked" — `computeGaps()` deliberately excludes unverified-presence entries from
  closing a gap, so a gap can legitimately span a period that still has visible OBSERVED
  rows elsewhere; "Untracked" overstated absence of evidence. Gap math itself is
  unchanged.
- **Browser sub-activity nesting**: `assembleTodayTimeline()` now only lets a genuine
  `isComputerSessionEntry()` container (native "PC Time"/"Screen Time") absorb an
  overlapping browser observation as a nested sub-row. An ordinary manual task that
  happens to time-overlap a browser observation no longer gets mislabeled "PC time ·
  `<site>`".
- **Provenance on edit**: `saveRetroEntry()`'s single-entry edit path now preserves an
  existing entry's `autoLogged`/`quickLogged` markers (independent of the pre-existing
  `scheduledAutoLog` case) when editing through the normal retro/edit UI — previously a
  real auto-generated PC-Time entry silently lost its `TIMER` identity after a plain
  label/time edit. This also covers the midnight-split branch (fix-first, per
  independent review): when the edit retimes the block to cross midnight, BOTH the
  pre- and post-midnight halves keep the provenance, not just the first one. Text
  identity alone still never manufactures provenance: an ordinary manual entry named
  "PC Time" stays a non-computer-session entry after editing, on either side of a
  midnight split. The pre-existing `scheduledAutoLog` split path has a similar
  firstPart-only asymmetry but is untouched — out of this follow-up's bounded scope,
  documented as safe-to-defer.

New focused coverage added to `tests/analytics-truth.spec.js`. No redesign of PC-Time
duration accumulation, browser idle architecture, raw Logged totals, the Evidence
Contract, account timezone architecture, room-code extension architecture, or Week
analytics. Firebase rules, Shared Access, and the browser extension were not touched.
Branch `feat/timeline-truth-followup-v1`, uncommitted, unpushed, pending independent
review.

## Wife / Shared Accountability V1 (review candidate, 2026-09-11)

The feature `shared-access-hardening-v1` unblocked (see above). Built on top of the
deployed `/shared` security boundary — **no Firebase rule changed** by this milestone.

**Product contract:** a securely-linked partner can see, for a linked account, *"what
did they intend to do today, and how is it going — and did they prepare tomorrow"* —
nothing more. No surveillance, no scoring, no comparison, no raw evidence.

- **Shared payload (`uid_<uid>/shared`), allowlist-built field by field, never by
  spreading an internal object** — `shared-accountability-model.js` (`buildSharedPayload`):
  ```
  {
    schemaVersion: 1,
    publisher: { displayName?, timezone, dateKey, updatedAt },
    today:      { dateKey, priorities: [{ title, status }] },   // status: planned | worked-on | done
    tomorrow:   { dateKey, prepStatus }                          // prepStatus: prepared | open-day | not-prepared
  }
  ```
  Capped at 3 priorities (mirrors the app's own `PLAN_MAX`). Tomorrow carries **only**
  the prep status — never task titles, times, or notes. Nothing else is ever present:
  no minutes, no deep/waste/focus split, no streak/score/wallet, no review text, no
  Timeline/browser/PC-Time/app data, no plan notes, no exact durations, no device IDs.
- **Status semantics** (`deriveTodayItemStatus`) reuse the app's canonical plan→actual
  linkage (`planTrackedMin(task, dateKey, item.id)` — ID-first, legacy exact-text
  fallback only where the app already treats that fallback as safe): `done` only when
  the plan item's own `done` flag is set; `worked-on` when not done but linked tracked
  minutes exist; `planned` otherwise. **Minutes never imply Done** — a plan item worked
  for hours but not explicitly checked off stays `worked-on`.
- **Tomorrow prep semantics** (`deriveTomorrowPrepStatus`) read the existing
  `PlanTomorrowModel` preparation record for tomorrow's account-timezone date:
  `not-prepared` when no preparation record exists, `open-day` when
  `preparation.intentionalBlank === true`, otherwise `prepared`. A day is never
  inferred "prepared" merely because it happens to contain a task.
- **Publisher timezone is authoritative** (Time Truth V1 semantics): `today`/`tomorrow`
  dateKeys and freshness are computed from the *publisher's* `settings.timezone`, never
  the viewer's device or account timezone. The read side (`isSharedTodayFresh`)
  independently recomputes "what day is it for the publisher right now" from the
  viewer's real clock + the publisher's declared timezone, and shows "No current
  update" instead of yesterday's priorities when they disagree.
- **Read side never reads partner entries/plans/settings/Timeline/review/Ledger** —
  only the partner's own `uid_<partnerUid>/shared` projection
  (`initPartnerSharedListener`), and the received value is re-validated
  (`validateSharedPayload`) before render — a legacy/malformed node is stripped to the
  allowlist rather than trusted. The legacy `uid_<uid>/public` node (`deepHrsToday` etc.,
  written by `publishPublicStats()`) is **left in place, untouched** — nothing else
  required removing it — but the partner card no longer reads it for anything.
- **Publishing is event-driven, deduped on content** (`publishSharedAccountability()`
  in `storage.js`): triggered by plan add/edit/delete/done-toggle
  (`writeDatePlanLocal()`), a newly-synced actual entry (`publishPublicStats()`'s call
  site, and the remote `entries` listener), a timezone edit (`saveSettings()`, and the
  remote `settings` listener), a cross-device plan sync, and the partner link becoming
  active (`acceptPairClaim()` / the joiner-accept branch of `watchPairCode()`). Never
  wired to a timer tick. `sharedPayloadSignature()` excludes `updatedAt`, so identical
  content is never rewritten — a timestamp alone cannot force a repeat write. Publishing
  is gated on `localStorage['ta3-partner-uid']` existing at all (data minimization); the
  rules are the hard boundary regardless.
- **Unlink** (`removePair()` → `clearPartnerLink()` / `teardownPartnerLink()`) clears
  `partnerShared`, tears down `_partnerSharedListener`, and `renderPartnerCard()` now
  clears `card.innerHTML` (not just `display:none`) so no stale partner content lingers
  in the DOM after disconnect.
- **UI**: the existing Accountability `#partner-card` surface only — no new tab, no
  dashboard, no comparison screen. Read-only (no partner-task edit/reorder/start/delete
  control exists). Nudge is unchanged (existing 20h-cooldown generic ping). Empty states
  are calm: "No current update" / "No priorities shared today" / "Not prepared yet" /
  "Open day" — never "missed" / "behind" / "failed".
- **Tests**: `shared-accountability-model.test.js` (pure allowlist builder — status
  derivation, tomorrow derivation, publisher-timezone freshness math, a maximal-hostile-
  input privacy allowlist test asserting the serialized payload never contains any of
  `deep/waste/minute/focus/streak/score/wallet/review/url/domain/timeline/notes/device`,
  read-side `validateSharedPayload` stripping) and
  `tests/wife-shared-accountability.spec.js` (real two-page linked-partner client
  integration: allowlist-only write from a maximal fake internal state, read-only
  card rendering of all three statuses + tomorrow prep, unlink clears the partner card,
  stale cross-timezone payload never shown as current, 60 no-op publish calls produce
  zero additional writes). `firebase-rules.test.js` / `tests/pair-accountability.spec.js`
  re-run clean as regression — unmodified.

No Firebase rule change. No production data migration. No new tab, chat, shared
calendar, or partner Timeline. No gamification (no streaks/points/percentages/rankings
added to the shared surface). Branch `feat/wife-shared-v1`, uncommitted, unpushed, not
deployed, pending independent review.

## Scheduled Auto-Log Reliability V1 (review candidate, 2026-09-12)

Bounded reliability + coverage-truth fix, `index.html` only, prompted by a confirmed
incident: a 22:00→08:00 recurring "Scribe shift" template's occurrence existed
(`tpllog_moyqhkhg_2026-09-11`) but didn't render until a hard refresh — the sweep
(`autoLogDueTemplates()`) had no dedicated due-time check and only ever ran as a
side effect of something else re-rendering Today. Device timezone precedence was
confirmed correct for the incident and is **not** touched by this milestone.

- **Due-check heartbeat**: a new `autoLogHeartbeatTick()` runs from the existing 60s
  Today interval, unconditionally — not gated on `running`/`breakActive` like the
  neighboring date-rollover check, since `autoLogDueTemplates()` already has its own
  per-occurrence guard against a currently-running session overlapping that specific
  slot. A due occurrence is now evaluated within a minute of its end time even with the
  app merely left open and idle (no tab switch, no other entry mutation). No second
  polling loop — this is the interval that already existed. When nothing is due it's a
  cheap `settings.templates` scan (no mutation/persist/sync/render); when something is
  created it force-renders Today/Timeline immediately.
- **Cross-midnight coverage fix**: `templateSlotCovered` and `generateTemplateEntries`
  used to check coverage via `getEntriesForDateWindow(dateKey)`, clipped to one
  calendar day — for a 22:00→08:00 slot anchored on Day A, only the first 2 of 10
  hours were ever visible to the check, so post-midnight evidence (e.g. a PC-Time
  entry from 01:00-07:00) structurally couldn't reach the ≥50% coverage threshold from
  that side. Both now check against the template's actual `[tsStart, tsEnd)` interval
  via a new `getEntriesOverlappingRange()`, and share one `templateCoverageDuration()`
  formula (previously two independently-drifting copies of the same math).
- **Coverage-truth tightened**: `entryCoversTemplateSlot` previously counted *any*
  non-deleted, non-missed entry toward a scheduled block's coverage, regardless of
  activity or provenance — a passive browser-extension OBSERVED entry or an unrelated
  generic "PC Time" block could silently suppress a real scheduled auto-log. Template
  ≠ actual: `entry.browserUsage` and `isPcTimeEntry()` entries no longer count, ever,
  no matter how much of the slot they cover. A live (non-deleted) entry now only
  counts when it matches the template's canonical activity or `templateId` — no fuzzy
  matching. The deterministic `tpllog_<templateId>_<dateKey>` occurrence ID remains the
  primary idempotency guard, checked against the full entries list before any coverage
  math runs, independent of provenance or deletion state.
- **Tests**: 9 new cases in `tests/smoke.spec.js` against the real production
  functions — same-day and cross-midnight due-check creation, a manual same-activity
  entry suppressing a duplicate, OBSERVED and generic PC-Time overlap *not*
  suppressing, deterministic-ID dedupe, a no-op heartbeat doing zero renders/writes,
  and idempotent repeated heartbeat ticks. Full existing suite re-runs clean (473
  Playwright specs, 453 `npm test` cases). `www/` runtime mirror re-synced.

No timezone-precedence change (device-pinned `ta3-tz` vs. synced settings is a
separate, deliberately deferred product decision). No browser-extension change. No
Firebase rules change. No production data touched — the specific missed historical
shift, if any, still needs a manual retro-log; this milestone only prevents future
recurrences. Branch `feat/scheduled-autolog-reliability-v1`, uncommitted, unpushed, not
deployed, pending independent review.

## Partner View V1 (review candidate, 2026-09-12)

**Corrected product requirement.** Wife/Shared Accountability V1's narrow allowlist
("quick glance" — 3 priority titles/statuses + tomorrow prep status only) is **no
longer the maximum allowed partner visibility**. The user clarified: two securely-
linked partners want to see each other's *whole user-facing Today* — plan, actual
Timeline, So Far, waste — to notice when the other failed to plan, or wasted time,
and help correct each other. The existing `#partner-card` summary is now explicitly a
**quick-glance entry point**, not the ceiling; **Partner View** is the ceiling.

**Rule for what's eligible:** if the owner can see it as normal Today product
information, it's eligible for Partner View. If it exists only to run the app
(auth/tokens/pairing codes/device IDs/sync metadata/raw URLs), it is not — regardless
of this milestone's broadened scope. No Firebase rule changed.

- **Architecture — publisher-generated read model, not viewer-side reconstruction.**
  The owner's own canonical Today calculations (`assembleTodayTimeline`,
  `computeTodayHealth`, `getPlanItems`/`getPlanItemStatus`, `generateTemplateEntries`,
  all pre-existing and untouched) are classified into a display-ready, allowlisted
  shape and published; the partner only ever validates and renders that shape. The
  partner's browser never reconstructs Today from raw partner entries/plans/settings,
  so the two sides can never disagree about what the evidence means.
- **New pure module `partner-view-model.js`** (sibling to, and independent of,
  `shared-accountability-model.js`, which is **unmodified** by this milestone) owns
  the `/shared/partnerView` allowlist:
  ```
  partnerView: {
    today:    { dateKey, priorities: [{title, plannedTime?, done, statusLabel}],
                soFar: {deepMin, wasteMin},
                timeline: [{kind, activity?, energy?, evidenceLabel?, tsStart?, tsEnd, autoLog?}] },
    tomorrow: { dateKey, priorities: [{title, plannedTime?, done, statusLabel}] }
  }
  ```
  `kind` ∈ `actual | observed | template | gap` — mirrors the owner's own Timeline
  distinctions exactly (gap carries no `energy`/`activity` at all — gap ≠ waste;
  `evidenceLabel` ∈ `TIMER | OBSERVED`, never set on a `template` row — template hint
  ≠ actual/observed). Priorities capped at 3 (mirrors `PLAN_MAX`); Timeline capped at
  **150 rows** (documented bound — a pathological day is truncated, an ordinary one
  never is). `buildPartnerViewProjection`/`validatePartnerViewProjection` are both
  allowlist-constructed field by field, never by spreading an internal object —
  proven against a maximal-hostile-input test in `partner-view-model.test.js`.
- **One write, one schema, no wipe risk.** `partnerView` is published as a **sibling
  key on the exact same payload object** `publishSharedAccountability()` already
  builds and writes with a single `.set()` — a summary-only or partnerView-only
  content change can never overwrite the other half of `/shared`. The write-dedupe
  signature now covers both halves (`sharedPayloadSignature() + partnerViewSignature()`),
  so a Timeline-only change (no priority/prep change) still triggers exactly one
  bounded republish — the pre-milestone signature would have missed it.
- **Classification lives in `index.html`** (`classifyPartnerViewTimelineItems`,
  `buildPartnerViewPriorityInputs`, `buildPartnerViewProjectionForPublish` — new,
  additive), reusing the SAME evidence-truth helpers Today already uses
  (`isComputerSessionEntry`/`isPassiveObservationEntry` from `evidence-interpretation.js`,
  `getPlanItemStatus`), including the PC-Time `_subActivities` expansion so a nested
  browser observation still surfaces as its own OBSERVED row. Built for the publisher's
  actual current day regardless of what date the owner's own UI happens to be browsing
  (`viewingDateKey` is saved/forced/restored around the build) — Partner View is always
  "today," never a Review/history page the owner happens to have open.
- **Firebase rules unchanged and sufficient.** The deployed `/shared` rule
  (`.read`/`.write` on the `shared` node itself, no nested per-child rule) already
  covers any new descendant, `partnerView` included — reciprocal-partner-read,
  owner-write, verified via `firebase-rules.test.js` (unmodified, still 14/14).
- **UI** (removed January 2, 2027, TASK-159; the record is still sent): `#partner-card` gains a **"View day"** button (the quick-glance card is
  otherwise unchanged). Opens a new full-screen, read-only `#partner-view-screen`
  (own module CSS, `partner-view.css`) — a banner reading `Viewing <name>` / `Read
  only` + `Back to my day`, then Today's priorities, So Far, Timeline, and Tomorrow,
  rendered from the validated projection only. **No new top-level tab.** Read-only is
  enforced structurally — the render functions never emit a single mutation `onclick`
  (no Start/Stop/Log/Done/edit/delete/reorder/Prepare-tomorrow control exists anywhere
  in this screen's HTML), not CSS-disabled controls with a live handler underneath.
  "Up Next" is **deliberately omitted from V1** — it depends on volatile live timer
  state, and mirroring it would mean either per-second sync or a stale identity-only
  stub; calmer to ship without it and revisit only if requested.
- **Lifecycle**: unlink (`clearPartnerLink`/`teardownPartnerLink`) and sign-out (the
  `onAuthStateChanged(null)` branch) both now clear `partnerViewShared` and close
  `#partner-view-screen` immediately, in addition to the pre-existing summary-card
  teardown — no stale partner Today can linger into a new session or a new partner.
- **Tests**: `partner-view-model.test.js` (15 cases — allowlist/hostile-input,
  gap-never-carries-energy, template-never-carries-evidenceLabel, cap enforcement,
  signature dedupe, read-side validation) and `tests/partner-view.spec.js` (12 real
  two-page linked-partner cases covering the full required list: open/read-only
  banner + priority-status parity + So-Far parity + tomorrow detail, no-plan state,
  actual/OBSERVED/gap/template-hint Timeline distinctions, scheduled-auto-log block
  as ordinary actual evidence, publisher-timezone authority against a Phoenix-zoned
  viewer, stale prior-day payload, zero mutation controls, hostile/malformed
  `partnerView` node, unlink, a **real** second `onAuthStateChanged(null)` sign-out
  transition, write-dedupe + timer-tick-no-write + exactly-one-write-on-real-change,
  and the 150-row Timeline cap under a proven-oversized input). `tests/wife-shared-
  accountability.spec.js`'s one allowlist assertion was updated (not loosened) to
  reflect the corrected requirement — the summary card's own narrow allowlist and its
  never-leaks-Deep/waste/streak/score/wallet check are otherwise unchanged and still
  pass; 9/9 summary-card + pairing-handshake tests re-run clean as regression.

No Week/Trends/Life/Learning/Career sharing. No chat, comments, or notifications. No
scoring/streak-comparison/ranking added anywhere. No browser-extension change. No
auto-log architecture change (only the minimal new publish-trigger integration point
in `buildPartnerViewProjectionForPublish`, itself additive). Branch
`feat/partner-view-v1`, uncommitted, unpushed, not deployed, pending independent
review.


## Planning Continuity V1 + My Day (INTEGRATED to main @ e838321, 2026-09-19)

Integrated to `main` at `e838321` by pure fast-forward from `795ce08`; branch
`feat/future-planning-capacity-v1` preserved at the same SHA. Also delivers PROP-012 (in-app appointment planning, parked 2026-07-20) in its
narrow form: one-off commitments only. No recurrence, reminders or external calendar sync.

**Rule: "3" is a PRIORITIZATION limit, not a PLANNING limit.** A personal day holds:
- **Top Priorities**: at most 3, the "what makes today successful" items;
- **Other planned tasks**: no cap;
- **Scheduled commitments**: not plan items at all, so never counted toward the Top 3;
- routines and templates: unchanged.

**Plan item extension.** One optional field, `kind?: 'priority' | 'task'`, and absent means
`'priority'`. Only `'task'` is ever written, so every stored item keeps its exact bytes and id,
with no migration. Array order is never used, because both plan merges sort by id. Helpers live
in `plan-tomorrow-model.js` (`planItemKind`, `activePriorityPlanItems`, `withPlanItemKind`). The
cap is enforced in the UI, in `plan-authority.confirmPreparation`, in `setItemKind` (promotion)
and in stale-task moves (see below). The number 3 is still declared once, as `PLAN_MAX` in
index.html, and passed in as `priorityMax`.

**Make task / Make priority.** `PlanAuthority.setItemKind` reclassifies one item through the
ordinary save path. Only `kind` changes; id, text, time, duration, done state and tracked-entry
linkage are kept. Promotion into a full Top 3 is refused with a message, never swapped. Buttons
are on Today's strip (edit mode) and in the Prepare Tomorrow draft. Readiness reads each
prepared item's current kind, so a demoted priority stops keeping the day ready; the stored
preparation itself is not rewritten.

**Readiness and streak cannot be inflated.** `preparation.oneOffItemIds` now holds the Top
Priorities only. `readyNow()` and the Planning Streak both read stored preparation, so both
narrow automatically. For existing data nothing changes, because every stored item is a
priority. `dailyCommitment` (the focus deep-work goal), the focus intention, and the priority
lists published to Partner View and shared accountability all count priorities only. Review's
Plan vs Actual adds secondary tasks back in, so they can still be reconciled. Consequence: a day
with secondary tasks but no priority still needs a priority or "Open day" to count as prepared.

**Scheduled commitments.** Files: `commitments-model.js` (pure), `commitments-repository.js`
(storage key `ta3-commitments-v1`, keyed only by commitment id) and `commitments-sync.js`
(`rooms/<room>/commitments/<id>`).
- **Owns an instant, not a day.** Commitments are not stored as (operationalDayId, "HH:MM").
  A boundary change creates new day ids, so storing that way would need a migration that could
  move a real appointment. Each record stores its authored date, optional time, an explicit
  timezone and the resolved `startMs`.
- **Day is worked out when read.** `projectCommitment(record, PlanAuthority.containing)` finds
  the personal day. One instant falls in exactly one half-open day, so a boundary change can move
  the projection but never the appointment, and a commitment can never show in two days.
- **Timezone is captured once.** It is never re-read from settings and never borrowed from the
  boundary.
- **Date-only commitments** use the Decision A noon anchor to pick their day. They are shown as a
  date with no time; midnight is never used.
- **DST.** A time that does not exist is refused. A time that happens twice is refused until the
  owner picks one, and the pick is saved in `dstChoice`.
- **Validation.** `normalizeCommitment` recomputes `startMs` from the civil fields, so a record
  whose instant disagrees with its own date and time is rejected.
- **Merging and deletion.** Records merge one at a time, newest `updatedAt` winning, with a fixed
  tie-break. Deletion is a tombstone.
- **Sync.** One listener covers the whole `commitments` subtree, with no date horizon. Writes
  made offline are queued and pushed on reconnect by storage.js's own `.info/connected` handler.
  The production bridge reads the room through `getChronaSenseRoomRef()`; index.html's
  `fbRoomRef` is a top-level `let` and is never on `window` (the FIX FIRST B1 defect). This is
  proven by a browser test against the real signed-in path (`tests/commitments-sync-wiring.spec.js`).
  **No Firebase rules change:** `rooms/$roomId` is already owner-only. Commitments are **not**
  published to Partner View in V1.
- **Editing optional fields.** In an update, a missing duration/note means "unchanged" and an
  explicit `null` means "clear". The form sends `null` for a blank field. Its duration input
  takes 5-minute steps from 5 to 720; the model accepts any whole minute from 1 to 720.

**Arbitrary future personal days.** `PlanAuthority.dayAhead(n)`, `upcomingDays(n)` and
`dayForCalendarDate(date)` work only through existing targets, by chaining `next()`. There is no
new day store and no calendar-date identity. `DAY_AHEAD_GUARD` (730) is a safety stop on
iteration, not a planning horizon. A calendar date that overlaps two personal days still returns
both. Three durability gaps opened by planning weeks ahead are closed:
- **G1:** `liveDayIds()` now covers future days this device holds a record for, so edits from
  another device show up.
- **G2:** `pushAllLocal()` retries every stored operational record. Before, an offline write to
  a future day was never pushed.
- **G3:** `boundaryChangeImpact()` scans every future stored day, so a change that strands a day
  three weeks out names it first.

Note: re-proposing the *same* boundary time is still a new revision and re-identifies later
days. The G3 warning reports this honestly.

**Unfinished from previous days.** `stale-plan-recovery-model.js` (pure) plus
`PlanAuthority.staleUnfinished()`, which reads **both** plan stores. Days before the boundary
change are legacy-governed, so reading only the operational store would lose those tasks. The
cause of the original bug was five access paths, not item identity:
- edits gated on `isViewingToday()`;
- read-only history;
- carry only offered from `current()`;
- Prepared Plans operational-only with no actions;
- date navigation capped at today.

What counts as stale:
- the task's day has ended;
- it is not deleted, not done, not dismissed, and not already moved;
- there is no lookback limit;
- a day whose dates can't be resolved is still listed, marked as unresolvable.

Actions: Move to today, Move & edit, Reschedule… (opens the day browser) and Not doing this.
- **Moving** reuses the existing fixed carry id, so it happens once even across devices. The
  original stays on its own day, planned and not done, and the copy records `carriedFromId`
  plus `carriedFromDayId`.
- **Top 3 applies to moves.** A stale priority moved into a day whose Top 3 is full lands as an
  Other planned task, and the surface says "Moved to Other planned tasks because your Top 3 is
  already full." A stale task always stays a task.
- **Reschedule…** in the UI applies to tasks that have not been moved yet. The model also
  supports re-targeting an already-moved task (`rescheduleStaleItem`, which removes the old copy
  first), but the UI has **no** control for that: a moved task leaves this list.
- **No "Mark done" on this list**, because that would falsely record an old day as done.
  "Not doing this" sets `dismissedAt`. The model can undo a dismissal (`undismissStaleItem`), but
  the UI has **no** undo control in V1.
- Nothing is carried forward automatically.

**My Day (Today timeline).** With a Personal Day boundary active, "My Day" is the
authoritative planning window from Plan Authority: half-open `[startMs, endMs)` in the
account's own timezone. For 18:00 Asia/Manila that is Fri Sep 18 6:00 PM → Sat Sep 19 6:00 PM.
Real timestamps are never shifted; the boundary only changes grouping, and no second timezone
system exists.
- **Today's timeline rows** cover My Day when viewing today. The entries are clipped to the
  window, and schedule blocks come from `PlanAuthority.templatesForTarget`, which selects each
  occurrence by its start instant, so a block crossing midnight shows once. The exact start is
  included and the exact end belongs to the next My Day.
- **Label:** "My Day · Fri Sep 18, 6:00 PM → Sat Sep 19, 6:00 PM". The status heading is also
  "My Day".
- **Rollover:** midnight does not rotate the timeline; the boundary does, including within a
  session.
- **Planning Streak and readiness** already key on My Day identity. They were audited, not
  rewritten.
- **Deliberately still calendar-day:**
  - legacy accounts (unchanged "Today's timeline");
  - browsing a past date (factual history);
  - So far, deep-block counts, closeout and reviews (evidence);
  - the **Routines checklist**, whose completion identity is `[routineId, calendarDate]`.
    Moving the checklist to My Day is an open owner decision.

**UX.** `planning-continuity-ui.js` and `.css` mount `#planning-continuity-section` under Today
with three blocks: Upcoming (with the commitment form), Plan another day (days listed by their
real hours), and Unfinished from previous days. Preparing a future day reuses the one
preparation surface: `openPlanTomorrow({ target })`. Its title names the actual day, and Daily
Reconciliation is left out for it. Today's strip and Prepare Tomorrow each have a Top priorities
block and an uncapped "Other planned tasks" block. The secondary block uses its own class names
and a "Plan task" button, so existing selectors stay unambiguous.

**Deferred / not built:** reminders and notifications; recurrence; external calendar sync;
sharing commitments to Partner View; Personal Day Boundary Turn Off; showing commitments inside
the *evidence* timeline (`assembleTodayTimeline`), since that would mix plans with evidence;
a UI to undo a dismissal or to re-target an already-moved stale task (both are model-only);
a jump-to-date control; item-specific accessible labels on stale-row buttons.

**Known limits (recorded from strict review, not fixed):**
- A far-future day that exists only on another device is not listened to here until that day
  becomes current/upcoming or this device writes to it.
- Two devices moving the same stale task offline to *different* destinations can each create a
  copy. Moves to the *same* destination converge to one.


## Calendar-Native Plan Identity V1 (candidate, 2026-09-27)

Full architecture: [docs/CALENDAR_NATIVE_PLAN_IDENTITY_V1.md](docs/CALENDAR_NATIVE_PLAN_IDENTITY_V1.md).

- **NEW / LEGACY.** Calendar-native plan identity is authoritative for new planning once an account has cut over;
  Personal Day / operational plans and `plans[dateKey]` are compatibility inputs. Legacy data is NOT migrated.
- **A plan is its calendar date.** `cal1:2026-09-27` is Sunday's plan; its items may sit on Sunday or on Monday
  (`whenDayOffset`), each with an item-owned `whenTz`, so instants never move when the account's timezone or the
  Personal Day boundary later changes. A plan spans two dates; carryover is a projection over the plan that owns
  the item (completing it writes that plan only — never a clone).
- **The cutover is explicit, account-owned, one-way.** Facts are immutable and grow-only; the earliest
  `(activatedAtMs, id)` is effective on every device. A calendar plan cannot be written before activation; a stale
  device follows when it hears the cutover; its legacy work is surfaced as "Older plans" and recovered through the
  ordinary Unfinished flow.
- **Do not**: dual-write into a legacy store; let the boundary decide new-plan identity, "tomorrow" or the streak
  day; clone carryover; restamp `whenTz` unless the item's own reading changed; activate by reading.
- **Wire format:** Realtime Database drops empty arrays; calendar records are passed through
  `restorePrunedPlanRecord` at the merge choke point. (The legacy/operational stores do not do this — see the
  CHANGELOG note.)
