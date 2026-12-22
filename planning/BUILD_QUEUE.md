# Build Queue

> **Approved sprint input.** Claude's planning reads this and converts items into `TASKS.md`.
> Only the human approval gate writes here. Codex must NEVER read this file as an execution source.
> This remains the normal path for planned, backlog and Claude/Tech-Lead-created work. It is no longer
> a mandatory relay for a bounded task the owner explicitly instructs (`source: owner-direct` in
> `TASKS.md`; see CLAUDE.md § Owner-Direct Tasks). Anything the owner did not explicitly request still
> goes through here.

---

### BQ-001 — Owner-direct task governance
- source: explicit owner instruction, 2026-10-06 (the human approval gate; temporary bootstrap item — the old rule requires this relay to change the rule itself) · priority: P1 · approved: 2026-10-06 (owner, direct)
- build: docs-only governance change — an explicit owner instruction may authorize a bounded task directly (`source: owner-direct`) without a BUILD_QUEUE relay; agents still may never self-authorize work.
- detail: scope = CLAUDE.md, AGENTS.md, TASKS.md, planning/BUILD_QUEUE.md, WORKFLOW.md, AI-DEV-OS.md, SYSTEM-OVERVIEW.md, DECISIONS.md. No runtime code, tools/, deploy, push, or Firebase/production change.

### BQ-091 — Narrow what action-kind tokens can read (all kinds)
- source: TASK-088 independent review M1, reclassified to owner judgement (D:/ChronaSenseQualificationEvidence/20261222-review-088/REVIEW_REPORT_FINAL.md) · priority: P3 (low; defence in depth) · approved: 2026-12-22 (owner, "yes, queue the token read hardening task too")
- build: rules-only hardening so each action-kind token reads only the paths its own commands need (→ TASK-091). Live-rules deploy needs owner approval.

### BQ-088 — Learning L2: Action API + MCP learning actions (from the approved learning plan)
- source: learning plan L2 (approved 2026-12-11) · priority: P1 · approved: 2026-12-22 (owner, "l2 with defaults": readiness unchanged from TASK-087; no session archiving yet)
- build: L2a server commands/queries + rules (→ TASK-088), then L2b Worker MCP tools + URL reachability check (→ TASK-089, after 088). Functions/Worker deploys need owner approval.
