# Build Queue

> **Approved sprint input.** Claude's planning reads this and converts items into `TASKS.md`.
> Only the human approval gate writes here. Codex must NEVER read this file as an execution source.
> This remains the normal path for planned, backlog and Claude/Tech-Lead-created work. It is no longer
> a mandatory relay for a bounded task the owner explicitly instructs, directly or through their
> Orchestrator chat (`source: owner-direct` in `TASKS.md`; see CLAUDE.md § Owner-Direct Tasks). Anything the owner did not explicitly request still
> goes through here.

---

### BQ-001 — Owner-direct task governance
- source: explicit owner instruction, 2026-10-06 (the human approval gate; temporary bootstrap item — the old rule requires this relay to change the rule itself) · priority: P1 · approved: 2026-10-06 (owner, direct)
- build: docs-only governance change — an explicit owner instruction may authorize a bounded task directly (`source: owner-direct`) without a BUILD_QUEUE relay; agents still may never self-authorize work.
- detail: scope = CLAUDE.md, AGENTS.md, TASKS.md, planning/BUILD_QUEUE.md, WORKFLOW.md, AI-DEV-OS.md, SYSTEM-OVERVIEW.md, DECISIONS.md. No runtime code, tools/, deploy, push, or Firebase/production change.

### BQ-116 — My Day in the morning: add a task and tick yesterday's tasks without searching
- source: owner 2026-12-24 ("continue improvements with chronasense like polishing ui wise and speed wise."); proposal confirmed by the owner 2026-12-25 03:46 UTC ("yes to all three"); held for merge approval
- build: → TASK-116

### BQ-117 — Messages stay long enough to read, and no save passes in silence
- source: same owner message ("continue improvements with chronasense like polishing ui wise and speed wise."); proposal confirmed by the owner 2026-12-25 03:46 UTC ("yes to all three"); held for merge approval
- build: → TASK-117

### BQ-118 — Settings says truthfully what your partner can see
- source: same owner message ("continue improvements with chronasense like polishing ui wise and speed wise."); proposal confirmed by the owner 2026-12-25 03:46 UTC ("yes to all three"); held for merge approval
- build: → TASK-118 (words only; OFF sends less in TASK-124)

### BQ-119 — Log past time, Edit and End of day are easy to read and tap, also with large text
- source: same owner message ("continue improvements with chronasense like polishing ui wise and speed wise."); proposal confirmed by the owner 2026-12-25 03:46 UTC ("yes to all three"); held for merge approval
- build: → TASK-119

### BQ-109 — The other tabs get the same professional look as Brain Dump
- source: owner 2026-12-24 ("Also look at other tabs look and improve and polish it"); look only; held for merge approval
- build: → TASK-109 (Week, Trends, Life, Learning, Career), then TASK-110 (Settings, My Day tools)

### BQ-108 — Brain Dump looks organised and professional
- source: owner 2026-12-24 ("i want the brain dump part of the app polished"); an owner-requested exception to bug fixes only; held for merge approval
- build: → TASK-108

### BQ-095 — Learning L3: My Day + Focus learning session (from the approved learning plan)
- source: learning plan L3 (D:/ChronaSenseResearch/LEARNING_WORKFLOW_AUDIT_20261210.md §4; owner "approve learning plan" 2026-12-11) · priority: P1 · approved: 2026-12-11 (plan); unblocked 2026-12-23 when TASK-086 (Focus/timer overlap) merged
- build: → TASK-095. Includes the TASK-088 review requirement (an unlink control) and the TASK-089 review suggestion (reachability maximum age, default 7 days, owner may change).

### BQ-090 — Intermittent browser-test failures in the accounting/startup suites
- source: orchestrator proposal after the TASK-088 release (main CI 51131337237 on ded5f80 failed 802/803 on a case that passed on its branch; several cases fail on base as well) · priority: P2 · approved: 2026-12-22 (owner, "yes, queue the flaky test task")
- build: find and remove the cause of each intermittent case (test timing or a real app race) without weakening any assertion (→ TASK-090).

### BQ-086 — "End early" from the non-starting device blocks further logging there
- source: TASK-083 independent review finding (2026-12-22) · priority: P1 · approved: 2026-12-22 (owner, "yes, build TASK-086 too")
- build: fix the false `break-end` accounting conflict so ending a Break early from either device logs once and leaves both devices able to log. → TASK-086.

### BQ-092 — TASK-089 pre-release fixes (request hash, prepare consent, probe nits)
- source: TASK-089 independent review · priority: P1 · approved: 2026-12-22 (owner, follow-up selection)
- build: → TASK-092, before the first Functions + Worker deploy of the learning tools.

### BQ-093 — Press-wait bounded by monotonic elapsed time
- source: TASK-090 review nit 1 · priority: P2 · approved: 2026-12-22 (owner, follow-up selection)
- build: → TASK-093.

### BQ-098 — Focus opens at the top for every new run
- source: TASK-095 recheck nit 1 (D:/ChronaSenseQualificationEvidence/20261223-recheck-095/REVIEW_EVIDENCE.md, H1 sev 2) · priority: P3 (usability) · approved: 2026-12-23 (owner, "go ahead" on recommendations)
- build: → TASK-098.

### BQ-097 — accounting-extension-mv3 "actual MV3 stop and upgrade" load flake
- source: TASK-094 review (D:/ChronaSenseQualificationEvidence/20261223-review-094/REVIEW_EVIDENCE.md: main 19/32 failed under load; hosted first-attempt failures in TASK-074/078) · priority: P3 (release-gate reliability) · approved: 2026-12-23 (owner, "go ahead" on recommendations)
- build: → TASK-097.

### BQ-099 — Learning-only Worker variant + safe Functions/Worker deploy instructions
- source: D:/ChronaSenseResearch/DEPLOY_READINESS_FUNCTIONS_WORKER_20261223.md (conditions C3, C5; risks 1–3, 9) · priority: P1 (unblocks the learning tools release) · approved: 2026-12-23 (owner, "queue TASK-099 and keep Execution Review off")
- build: → TASK-099. Owner decision: Execution Review tools stay off until the owner says otherwise.

### BQ-105 — An empty new day does not erase the partner's plan from the night before
- source: TASK-104 review, known limit; approved 2026-12-24 UTC (owner, "yes to both"; build only, no merge or deploy)
- build: → TASK-105, after TASK-104 is on main

### BQ-106 — Small known bugs from the reviews of TASK-100 to 103
- source: approved reviews of 2026-12-23; approved 2026-12-24 UTC (owner, bug fixes only after the release; held for merge approval)
- build: → TASK-106

### BQ-112 — My Day's "yesterday" banner runs saved text as code
- source: TASK-109 review 2026-12-24, confirmed on main; a bug fix, allowed by the owner's "bug fixes only"; held for merge approval
- build: → TASK-112

### BQ-113 — The week around New Year has two names, so its plan and review disappear for some days
- source: TASK-109 review 2026-12-24, reproduced on main; a bug fix, allowed by the owner's "bug fixes only"; held for merge approval
- build: → TASK-113

### BQ-122 — Unreliable tests that block releases
- source: release checks of 2026-12-24 (CI run 51674041587 attempt 1; the Focus and Brain Dump specs also fail now and then on live main b9aba54); a bug fix in tests,
  allowed by the owner's "bug fixes only". No app code.
- build: → TASK-122

### BQ-111 — A task moved to tomorrow and back to today disappears from both days
- source: TASK-107 review 2026-12-24, confirmed on main; a bug fix, allowed by the owner's "bug fixes only"; held for merge approval
- build: → TASK-111

### BQ-115 — The app opens slowly and freezes, on phone and PC
- source: owner 2026-12-24, "continue improvements with chronasense like polishing ui wise and speed wise"; measured the same day (D:/ChronaSenseQualificationEvidence/20261224-speed/REPORT.md); held for merge approval
- build: → TASK-115 (three small fixes, no storage change). Code starts only after the pending releases are on main

### BQ-114 — A new planning deadline can lose to an older one that has not started yet
- source: TASK-107 recheck 2026-12-24, an old bug, also on main; a bug fix, allowed by the owner's "bug fixes only"; held for merge approval
- build: → TASK-114

### BQ-123 — Settings always sync, whatever an activity is called (→ TASK-123)
- source: bug found 2026-12-25 while building TASK-118; bug fixes are allowed in the freeze · priority: P1
- build: activity names with . # $ / [ ] no longer block the sending of settings, and turning sharing off always takes effect. Held for the owner's merge.

### BQ-124 — Sharing OFF also stops activities, times and priorities (→ TASK-124)
- source: owner 2026-12-25 03:46 UTC ("yes to all three", question 2) · priority: P1 (privacy) · held for the owner's merge
- build: → TASK-124, after TASK-118 and TASK-123

### BQ-055P — Plan for the larger storage change (→ TASK-055)
- source: owner 2026-12-25 03:46 UTC ("yes to all three", question 3): PLANNING ONLY. The owner sees the plan before anything is built.
- build: → TASK-055, plan refresh only

### BQ-120 — A full device can lose a Stop, and a new device cannot load a very large history
- source: TASK-115 measurement 2026-12-24, reproduced the same day, also on main (D:/ChronaSenseQualificationEvidence/20261224-reliability/DIAGNOSIS.md); a bug fix, allowed by the owner's "bug fixes only"; held for merge approval
- build: → TASK-120 (small first step). The lasting fix for devices in use is TASK-055 step B2, needed before mid-February 2027

### BQ-121 — The app does not open offline more than 10 minutes after the last visit
- source: TASK-115 measurement 2026-12-24, reproduced the same day (same report); a bug fix, allowed by the owner's "bug fixes only"; held for merge approval
- build: → TASK-121

### BQ-107 — Planning streak and action percentage for both people
- source: owner 2026-12-24 05:03 UTC; the one new feature allowed during the bug-fix-only period; build after TASK-105 and 106, then hold
- build: → TASK-107

### BQ-102 — Finish a learning session: reflection, evidence, Done or Continue (L4a)
- source: learning plan milestone L4, approved 2026-12-11 (owner). Split: L4a app (this item), L4b Life Ledger event (later, evidence contract). Four defaults await the owner's confirmation before merge.
- build: → TASK-102

### BQ-103 — An ordinary timer left running asks before it logs a very long block
- source: owner report 2026-12-23 ("why did we track this long? i thought we fixed this already?", timer at 116 h 25 min); approved 2026-12-23 (owner, "yes to 2 quiestions"; limit 4 hours)
- build: → TASK-103

### BQ-104 — A partner's last plan stays visible after midnight until the next one
- source: owner 2026-12-23 ("on alyssas task, icant see them anymore"; both plan around 05:00-11:00 before sleeping); approved 2026-12-23 (owner, "yes to both")
- build: → TASK-104

### BQ-100 — Extension keeps tracking after a tab change and after a failed storage read at startup
status: approved (owner, 2026-12-23: "yes to all", to the question "Fix the extension tracking bug (TASK-100)?")
why: goal #3, never lose logged time. A false check in background.js:417 pauses tracking on ordinary tab changes. Task: TASK-100.

### BQ-101 — Focus and My Day controls stay visible and reachable by keyboard
status: approved (owner, 2026-12-23: "yes to all"); starts after TASK-100
why: the status notice covers controls on My Day, and Hide and Exit in a regular Focus run at 360 px; after Start, keyboard focus stays in My Day behind Focus (54-57 Tab presses, past hidden controls). Both found in the TASK-098 review.

### BQ-096 — Learning-sync emulator 'Error disconnect' flake
- source: TASK-093 CI 51271089885 (learning-sync-emulator.test.js test 127; main 2/10, TASK-093 head 0/10) · priority: P3 (release-gate reliability) · approved: 2026-12-23 (owner, "queue the learning-sync flaky test task")
- build: → TASK-096.

### BQ-094 — Remaining clock-then-act test races and known-failure cleanup
- source: TASK-090 build notes + review · priority: P3 · approved: 2026-12-22 (owner, follow-up selection)
- build: → TASK-094.

### BQ-091 — Narrow what action-kind tokens can read (all kinds)
- source: TASK-088 independent review M1, reclassified to owner judgement (D:/ChronaSenseQualificationEvidence/20261222-review-088/REVIEW_REPORT_FINAL.md) · priority: P3 (low; defence in depth) · approved: 2026-12-22 (owner, "yes, queue the token read hardening task too")
- build: rules-only hardening so each action-kind token reads only the paths its own commands need (→ TASK-091). Live-rules deploy needs owner approval.

### BQ-088 — Learning L2: Action API + MCP learning actions (from the approved learning plan)
- source: learning plan L2 (approved 2026-12-11) · priority: P1 · approved: 2026-12-22 (owner, "l2 with defaults": readiness unchanged from TASK-087; no session archiving yet)
- build: L2a server commands/queries + rules (→ TASK-088), then L2b Worker MCP tools + URL reachability check (→ TASK-089, after 088). Functions/Worker deploys need owner approval.
