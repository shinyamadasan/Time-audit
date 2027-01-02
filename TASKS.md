# Tasks

> **Handoff document.** Claude writes tasks; Codex checks them off.
> Tasks must come from an approved item in `planning/BUILD_QUEUE.md` (`source: BQ-<id>`) **or** an
> explicit owner instruction (`source: owner-direct`, which Codex may also record — see CLAUDE.md
> § Owner-Direct Tasks, also for a job passed on by the owner's Orchestrator chat). Never from an agent's own idea.
> One task = one atomic, independently testable unit.

## Status legend

`todo` -> `codex` -> `in-progress` -> `review` -> `approved` / `done`

- `done`     = approved AND reversible -> auto-merged to main (see CLAUDE.md Risk-gated merge)
- `approved` = approved BUT red-zone   -> HELD, human merges after a glance
- a task with `source: owner-direct` goes live only as CLAUDE.md § Standing approval says, whichever of the two it has
- `blocked`  = Codex hit an ambiguity; Claude must resolve before work continues

---

### TASK-001 - Fix silent no-op rework retry + stuck crashed-review state
status: done
review: Claude implemented directly (tools/Dispatch-Commands.ps1, tools/Run-Codex-Build.ps1 -- Codex
  cannot commit under tools/, same reasoning as this file's own Hard Rules). Held at `approved` for
  human `/merge`, not auto-merged -- this touches the AI Dev OS itself, which this project's own
  Risk-gated merge section lists as red-zone. No independent second set of eyes on this specific
  diff (same-session build+review), mitigated by an isolated 9-case fixture harness giving
  independent-of-the-author verification of the actual behavior. Both changed files parse clean.
  Land with `/merge TASK-001` then `/merge TASK-001 yes` when ready.
source: ported directly from the Meal Prep app (sibling project, same tools/Dispatch-Commands.ps1 /
  tools/Run-Codex-Build.ps1 template) after that app hit this bug live and fixed it as its own
  TASK-032/DECISIONS D-051 -- confirmed byte-for-byte identical before this change, so the same bug
  was latent here too
owner: codex
priority: P1
depends-on: none
files: tools/Run-Codex-Build.ps1, tools/Dispatch-Commands.ps1, DECISIONS.md

context:
  A rework retry can flip a task's TASKS.md status from `codex` to `review` without Codex actually
  changing any code (confirmed live on the Meal Prep app: a retry commit changed nothing but
  TASKS.md itself, and a must-fix security patch from a prior review was never applied). Separately,
  when the auto-chained review engine crashes (a known, occasional `claude -p` flakiness), the
  autopilot's classifier had no case for "review engine crashed, not a verdict" -- it fell into the
  generic `else` branch and got marked `blocked` with a note that doesn't match either of its own
  auto-release patterns (`waiting on merge of` / `strike N/3`), so a task could get permanently
  stuck the moment a crash happened, with the note itself claiming otherwise.

acceptance:
  - [x] `Run-Codex-Build.ps1`: before auto-chaining a build that reached `status: review` into
        review, verify it touched `CHANGELOG.md` or `TEST_REPORT.md` (AGENTS.md's own mandated
        evidence steps). If not, mark it `blocked` with a clear "no-op" note and skip the review
        chain entirely.
  - [x] `Dispatch-Commands.ps1`: factor the build/review outcome classification into one shared
        `Resolve-ReviewOutcome` function used by both the build loop and a new pending-review-resume
        step, so the two call sites cannot drift apart.
  - [x] Add a case recognizing the review-engine-crash signal ("Left at status: review for automatic
        retry") that sets `status: review` on main (not `blocked`), with no strike cap.
  - [x] Add a case recognizing the "build NO-OP" signal, reusing the existing `strike N/3`
        bounded-retry idiom REWORK already has.
  - [x] Fix a latent bug found while consolidating the classifier: a red-zone "APPROVED but HELD"
        review message contains the literal word APPROVED, so the old inline classifier would have
        matched it and marked the task `done` on main even though the branch was never actually
        merged. Now checked before the generic APPROVED match and routed to `status: approved`.
  - [x] Add a pending-review-resume step to `Invoke-Autopilot` so a plain `/go` resumes a task stuck
        at `status: review`, taking priority over starting a new build and counting as that
        mission's one action.
  - [x] The `/go` summary says `RETRYING:` (not `NEEDS YOU:`) for a self-healing crash retry.
  - [x] `DECISIONS.md` gains a numbered entry (this project's own plain-number convention, not
        Meal Prep's `D-NNN` style).

constraints:
  - Automation/OS-surface change: solo, never chained.
  - Red-zone surface (per this project's own Risk-gated merge rules) -- held at `approved`, never
    auto-merged.
  - No strike cap on the pure engine-crash retry case (unlike REWORK and the new no-op case, which
    both must stay bounded at 3).

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile` on both changed `.ps1` files: no
        syntax errors.
  - [x] Isolated fixture harness against `Resolve-ReviewOutcome`, extracted from THIS repo's own
        copy of the file (not assumed from the source fix): 5 representative cases / 9 assertions,
        all pass -- real auto-merge -> `done`; APPROVED-but-HELD -> `approved` (not `done`); REWORK
        -> strike incremented from a prior note; crash signal -> `status: review`, no strike; no-op
        signal -> `blocked` with strike recorded.
  - [ ] Live (human-verified): the next real crashed review or real no-op rework retry in this
        project's own production use resolves itself on the next `/go` instead of getting stuck. Not
        safely reproducible without spawning real codex/claude CLI processes against a live branch.

---

### TASK-002 - Fix unbounded digest length + silent 2-hour stale-lock wait
status: done
review: Claude implemented directly (tools/Generate-Digest.ps1, tools/Dispatch-Commands.ps1 -- same
  reasoning as TASK-001, Codex cannot commit under tools/). Held at `approved` for human `/merge`.
  Digest fix verified against the real, live-failing planning/PROPOSALS.md data (12 pending
  proposals): output is 3911 chars, under Telegram's 4096 limit, keeping every Approve/Park item.
  Lock fix verified via an isolated 4-case fixture test of the exact decision branching (dead PID,
  live PID + fresh timestamp, live PID + stale timestamp, live PID + just-under-threshold
  timestamp). Both files parse clean. Land with `/merge TASK-002` then `/merge TASK-002 yes`.
source: found live in the same session as TASK-001, while investigating a real Telegram delivery
  failure ("Bad Request: message is too long") and the automation.lock incident that led to TASK-001
priority: P1
depends-on: none
files: tools/Generate-Digest.ps1, tools/Dispatch-Commands.ps1, DECISIONS.md

context:
  Two separate reliability bugs. (1) `Generate-Digest.ps1` had no cap on the digest's length --
  with enough pending proposals (12, each carrying full reasoning text), the generated message hit
  ~5000 characters and Telegram rejected the send outright with "Bad Request: message is too long."
  The human got NOTHING that morning, not a partial digest, just silence. (2) Separately,
  `Dispatch-Commands.ps1`'s stale-lock check waited a full 2 hours before self-healing, and even
  then cleared silently. Confirmed live: a genuinely hung process (0% CPU, no log output since
  before it started, no working child process) sat holding `automation.lock` for 48+ minutes,
  completely invisible, until a human happened to check Task Manager and killed it by hand -- the
  queued `/merge` commands for TASK-001 sat stuck behind it the whole time.

acceptance:
  - [x] `Generate-Digest.ps1` builds the digest message incrementally and stops adding
        proposal groups/items before a safe character threshold (3700, leaving headroom for the
        fixed footer), appending a "+N more waiting ... see planning/PROPOSALS.md" note when
        truncated, rather than truncating the final joined string (which could cut a Markdown
        entity in half and trade one delivery failure for a different one).
  - [x] `Dispatch-Commands.ps1`'s lock check reads the lock file's recorded PID and checks whether
        that process is still actually running -- if it has already exited, the lock is stale
        regardless of age, no waiting required.
  - [x] If the recorded PID is still running, the staleness wait is lowered from 2 hours to 45
        minutes (comfortably above the ~35-40 min worst-case legitimate run: Run-Codex-Build.ps1
        caps its build step at 20 min, Run-Merge.ps1 caps npm test at 10 min).
  - [x] Clearing a stale lock now sends a Telegram notice through the existing OUTBOX/reply relay
        (`Write-Reply` + `Invoke-CommitPushWithRetry`, same mechanism every other command reply
        uses) instead of clearing silently, so a stuck run and a quiet one no longer look identical
        from Telegram.
  - [x] Does NOT auto-kill the lingering process -- only clears the lock file. The notice mentions
        `/stop` (which already kills the lock-holding process by PID) as the explicit,
        human-triggered way to do that if it keeps happening.
  - [x] `DECISIONS.md` gains a numbered entry.

constraints:
  - Automation/OS-surface change: solo, never chained.
  - Red-zone surface -- held at `approved`, never auto-merged.
  - Digest truncation must stop at item boundaries, never mid-string, to avoid breaking Markdown
    parsing on the Telegram side.
  - The stale-lock fix must not auto-kill any process -- clearing the lock file only; killing stays
    a human's explicit call via `/stop`.

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile` on both changed `.ps1` files: no
        syntax errors.
  - [x] `Generate-Digest.ps1` run against the real (live-failing) `planning/PROPOSALS.md`: output
        3911 chars, all 5 Approve items and both Park items kept, only the lowest-priority Reject
        items truncated with a count note.
  - [x] Isolated fixture harness against the lock decision logic (extracted from this repo's own
        copy): 4 cases / 4 assertions, all pass -- dead PID clears regardless of age; live PID with
        a fresh timestamp stays busy; live PID with a 46-minute-old timestamp clears; live PID with
        a 44-minute-old timestamp (just under the new 45-min threshold) stays busy, confirming no
        false positive right at the boundary.
  - [ ] Live (human-verified): the next real oversized digest sends successfully with a truncation
        note, and the next real hung process self-clears within 45 minutes with a visible Telegram
        notice, instead of requiring manual intervention.

### TASK-003 - Per-task scope note: flag builds that touch files their own task never declared
status: done
review: Claude implemented directly (tools/Run-Codex-Build.ps1, tools/Run-Claude-Review.ps1 -- same
  reasoning as TASK-001/002, Codex cannot commit under tools/). Held at `approved` for human
  `/merge` -- touches the AI Dev OS itself. Deliberately a SOFT gate, not a hard block: an adjacent
  file can be a legitimate dependency, so this only surfaces the mismatch to the reviewer instead
  of silently trusting them to notice it in a raw diff. Ported from the Meal Prep app's TASK-034/
  D-053 -- confirmed via direct diff that both changed files were functionally identical to Meal
  Prep's pre-fix versions before porting (Run-Claude-Review.ps1 byte-identical; Run-Codex-Build.ps1
  differed only in two comment lines). Verified via the same fixture harness re-run against this
  app's own copy of the ported functions (8/8 assertions pass). Both files parse clean. Land with
  `/merge TASK-003` then `/merge TASK-003 yes`.
source: comparison against github.com/cathrynlavery/codex-build (a similar Claude-orchestrates/
  Codex-builds skill) surfaced its `check_scope.py` per-task allowlist enforcer as something
  neither app had -- Run-Codex-Build.ps1's existing `$deniedPatterns` is a repo-wide deny-list
  (blocks the OS/automation surface outright) but never checked whether a build stayed inside the
  specific files ITS OWN task declared. Built in Meal Prep first as TASK-034/D-053, then ported
  here since both apps share the identical template file.
priority: P2
depends-on: none
files: tools/Run-Codex-Build.ps1, tools/Run-Claude-Review.ps1, .gitignore

context:
  The existing commit-scope guard in Run-Codex-Build.ps1 is a repo-wide deny-list: it blocks
  Codex/Claude from ever touching tools/, docs/, CLAUDE.md, etc., regardless of which task is
  running. That's the right tool for "never touch the OS itself," but it says nothing about
  whether a build stayed within the app-code surface its OWN task actually declared in TASKS.md's
  `files:` field -- e.g. a task that says `files: app.js` but also edits `style.css` sails through
  the deny-list untouched (CSS is legitimate app-code surface) with nothing flagging that the
  touch was never requested. The reviewer sees the raw diff, but nothing prompts them to
  cross-check it against the task's own declared scope.

acceptance:
  - [x] New `Get-TaskBlockText`/`Get-TaskDeclaredFiles` helpers parse a task's `files:` field
        (single-line and multi-line-continuation forms), stripping `(new)` annotations, returning
        `@()` (never a false "everything is out of scope") when the field is missing/unparseable.
  - [x] After the existing deny-list guard passes, Run-Codex-Build.ps1 computes the union of
        declared files across every tracked task in this invocation, and flags any changed file
        that is neither declared nor a standard evidence file
        (CHANGELOG.md/TEST_REPORT.md/TASKS.md).
  - [x] This is a SOFT gate: a mismatch never blocks the build or marks it blocked. It only writes
        a task-ID-tagged note to a new gitignored `.scope-note.txt` handoff file when reaching
        `status: review`.
  - [x] Run-Claude-Review.ps1 reads `.scope-note.txt`, uses it ONLY if the task currently under
        review is one of the ID(s) the note names, and always deletes the file after reading
        regardless of match so nothing can leak into a later run.
  - [x] When present, the note is folded into the Claude reviewer's prompt as an explicit item.
        The Codex-as-reviewer fallback path does not receive this signal, consistent with its
        existing documented degraded-capability status.
  - [x] `.scope-note.txt` added to `.gitignore`, matching `.last-phase-result.txt`'s existing
        transient-handoff-file convention.

constraints:
  - Automation/OS-surface change: solo, never chained.
  - Red-zone surface -- held at `approved`, never auto-merged.
  - Must never become a hard block -- false positives (a legitimate adjacent-file touch) are
    expected and must not stall a real fix.

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile` on both changed `.ps1` files:
        no syntax errors.
  - [x] Direct diff against Meal Prep's pre-port versions confirmed both files were functionally
        identical before this change (Run-Claude-Review.ps1 byte-identical; Run-Codex-Build.ps1
        differed only in two comment lines referencing the other app's name).
  - [x] Fixture harness against `Get-TaskBlockText`/`Get-TaskDeclaredFiles`, re-run against this
        app's own copy of the ported functions: 8/8 assertions pass.
  - [ ] Live (human-verified): a real build that touches an undeclared file produces a visible
        scope note in a real REVIEW.md entry, in production.

---

### TASK-004 - Owner-direct task governance (docs-only)
status: done
review: Claude implemented directly (docs-only, Claude-owned files). Independent strict review PASSED
  on 4f5704ed0c8d28428e0992312c5da57d576d96bb (as reported by the owner); owner explicitly approved
  integration. Red-zone (touches the AI Dev OS itself), so held at `approved` for the human-confirmed
  /merge (tools/Run-Merge.ps1), which sets `done`. Until it is merged to main, TASK-005 is recorded
  but not yet actionable.
owner: claude
source: BQ-001
priority: P1
depends-on: none
files: CLAUDE.md, AGENTS.md, TASKS.md, planning/BUILD_QUEUE.md, WORKFLOW.md, AI-DEV-OS.md, SYSTEM-OVERVIEW.md, DECISIONS.md, tools/Task-Gating.ps1 (new), tools/Dispatch-Commands.ps1, tools/Run-Codex-Build.ps1, scripts/task-gating.test.js (new), scripts/firebase-rules-builder.mjs (parity-check line-ending fix only), scripts/firebase-rules-builder.test.js (new), package.json (test wiring only)

context:
  Integration-gate fix: `npm test`'s rules-parity step failed on a Windows (core.autocrlf=true) checkout
  because the builder compared raw strings (CRLF artifact vs LF output). The check now ignores ONLY
  CRLF-vs-LF; firebase.rules.json and the generated rules are unchanged.
  Review follow-up (GOV-001/GOV-002): the strict review found the manual builder skipped dependency
  checks and unattended /go could run owner-direct tasks; fixed by the shared tools/Task-Gating.ps1
  (execution gating only; see DECISIONS #35).
  Today every Codex task must originate from an approved `planning/BUILD_QUEUE.md` item, so an
  explicit, fully specified owner instruction still needs a manual Claude relay before work can
  start. Owner approved removing that bottleneck for owner-direct tasks only, while keeping the
  invariant that agents must not self-authorize work. Implemented directly by Claude (these files
  are Claude-owned; Codex may not edit CLAUDE.md, docs/ or planning/).

acceptance:
  - [x] CLAUDE.md, AGENTS.md, TASKS.md, planning/BUILD_QUEUE.md, WORKFLOW.md, AI-DEV-OS.md and
        SYSTEM-OVERVIEW.md support two valid task sources — approved BUILD_QUEUE item, or explicit
        owner-direct instruction — with no contradiction about who originates, who records, or the
        BUILD_QUEUE role. (DECISIONS #35 records the decision.)
  - [x] An agent cannot label its own idea owner-direct; ambiguous/under-specified requests stop and ask.
  - [x] Preflight, git safety, testing, review, risk-gated merge, deploy and destructive/production
        authorization rules are unchanged.

constraints:
  - Docs plus the bounded GOV-001/GOV-002 execution-gating fix in tools/: no product/runtime code, no
    deploy, no push, no Firebase/production mutation.
  - Red-zone (touches the AI Dev OS itself): held at `approved` for the human merge, never auto-merged.

test steps:
  - [x] `git diff --check`
  - [x] Re-read every modified governance file; confirm no contradiction.

---

### TASK-005 - ChronaSense Action API — Phase A1: backend/auth foundation + read-only `get_brain_dump`
status: done
owner: codex
source: owner-direct
priority: P1
depends-on: TASK-004
files: functions/ (new: Firebase Functions v2 HTTPS backend, its package.json, tests, README), scripts/firebase-rules-builder.mjs, firebase.rules.json (GENERATED via `npm run build:firebase-rules` only), firebase.json (functions entry only), package.json (only to wire new tests into `npm test` per npm-test-wiring.test.js), firebase-rules emulator/test files as needed for private-path denial proofs, CHANGELOG.md, TEST_REPORT.md

context:
  Owner-direct instruction (repository owner, 2026-10-06): establish ChronaSense Action API Phase A1.
  Base: integrated architecture at b936eae87cb92e1e71d2479f8878b9f5b780af97 (design/chronasense-action-api-v1
  == origin/main at the time). Authoritative contracts — follow them exactly, do not reinterpret:
  `docs/CHRONASENSE_ACTION_API_V1.md` (esp. §1–§7, §10 `get_brain_dump`, §12–§15),
  `contracts/CHRONASENSE_ACTION_PROVENANCE_V1.md`, `contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md`
  (semantic authority; a read creates no life evidence and no command receipt). This is Phase A only of
  §14; phases B–E are separate tasks and not authorized here. Goal: a reviewable, locally tested
  backend foundation plus the first read-only vertical slice.

acceptance:
  - [ ] Firebase Functions v2 HTTPS backend foundation in `asia-southeast1` (not deployed).
  - [ ] HMAC-SHA-256 service authentication exactly per §2: canonical signing tuple, key ID,
        service identity `chronasense-plugin-worker-v1`, constant-time compare, body-hash check,
        300-second freshness, canonical-path / duplicate-header / unknown-key / unknown-service
        rejection; all failures reject before any domain read.
  - [ ] Exact owner subject → single configured Firebase UID binding; `roomId = "uid_" + firebaseUid`;
        no caller-supplied subject/UID/room/path/account is ever accepted or influences identity;
        missing/mismatched mapping fails closed.
  - [ ] Private request-nonce infrastructure (`serverRequestNonces/<service-or-owner>/<requestId>`):
        atomic create-if-absent after the freshness check, duplicate fails closed, ~10-minute
        retention/cleanup. Transport replay protection only.
  - [ ] Private receipt infrastructure FOUNDATION (`serverActionReceipts/<firebaseUid>/<actionId>`):
        storage module, canonical request hashing (RFC 8785 JCS, SHA-256) and state-machine types
        sufficient for later phases, claimed only by Admin-only infrastructure access. No command
        execution; reads create no receipt.
  - [ ] User-scoped Firebase domain access: Admin SDK only to validate the configured UID, mint the
        custom token, and manage nonces/receipts; domain reads go through the exchanged short-lived ID
        token via authenticated RTDB REST so existing rules stay enforced. No silent fallback to Admin
        domain access (else STOP — AUTHORITY BOUNDARY VIOLATED). Tokens never leave the backend.
  - [ ] `get_brain_dump` ONLY (scope `chronasense:read`): typed captures + allowed dispositions,
        revisions (`rev1:` opaque, with the documented field projection) and IDs; no claims/fence
        internals, no raw RTDB snapshot or path; typed errors per §12; a timeout/unknown is never
        reported as absent.
  - [ ] Envelope per §5: JSON/UTF-8, 64 KiB cap, unknown fields rejected, `contractVersion: 1`,
        response carries `requestId`, typed `result`, `authority`.
  - [ ] `scripts/firebase-rules-builder.mjs` gains explicit server-private nodes/denies for
        `serverActionReceipts` and `serverRequestNonces` (`.read = false`, `.write = false` for normal
        clients, no broader wildcard granting access); `firebase.rules.json` regenerated by the
        builder (never hand-edited); rules drift check passes; emulator/rules tests prove an
        authenticated owner client cannot read or write either path while the privileged server
        mechanism can.
  - [ ] Tests for every item above, including negative/attack cases (bad signature, replay, stale
        timestamp, body tamper, wrong subject, caller-supplied uid/room/path, Admin-fallback attempt),
        wired into `npm test`; `npm test` passes; documentation (functions README: config/secrets
        names, local run, test instructions, explicit "not deployed") and the CHANGELOG/TEST_REPORT
        evidence entries.

constraints:
  - Scope is EXACTLY the list above. Out of scope and forbidden: deployment of anything (functions or
    rules); any domain WRITE (only server-private nonce/receipt infrastructure writes are allowed);
    any Cloudflare/Worker/MCP/OAuth implementation; any generic/arbitrary Firebase API, tool, or path
    parameter; any other tool (`get_today`, `get_plan`, `get_item`) or any command (`brain_dump_*`,
    `plan_*`); actual-log/evidence writes; browser/app/www/runtime code changes; reading real secrets or
    production data; running anything against production Firebase (emulator/local only).
  - Do not broaden scope or invent tasks. An adjacent improvement you notice is reported in the
    CHANGELOG entry, never built.
  - Secrets never enter code, logs, fixtures or commits; use named config/secret references only.
  - Read CODEMAP.md first; never read index.html in full. Never hand-edit `firebase.rules.json`.
  - Stop (set `status: blocked` with the exact blocker) on any condition in
    `docs/CHRONASENSE_ACTION_API_V1.md` §15, or if a required Firebase operation cannot be expressed
    with user-authenticated RTDB REST semantics, or if satisfying the task seems to need a deploy, a
    domain write, or an Admin domain bypass.
  - Solo task: never chained. Red-zone (auth, security, Firebase rules): when reviewed, held at
    `approved` for the human merge — never auto-merged; deployment (rules first, then anything else)
    is a separate, separately authorized step.

test steps:
  - [ ] `npm test` (includes `node scripts/firebase-rules-builder.mjs` drift check and
        `npm-test-wiring.test.js`)
  - [ ] Emulator proof of owner-client denial on both private paths (`npm run test:rules-emulator` /
        project's existing emulator flow; if the emulator cannot run, say so in TEST_REPORT.md)
  - [ ] Functions package unit tests, run locally (no network to production)
  - [ ] `git diff --check`

---

### TASK-006 - ChronaSense Intelligence V1
status: done
owner: codex
source: owner-direct
priority: P1
depends-on: TASK-004
files: intelligence-read-model.js (new), intelligence-ui.js (new), intelligence-read-model.test.js (new), tests/intelligence.spec.js (new), personal-day-boundary-web-runtime.test.js (release generation only), tests/calendar-native-plan-identity.spec.js (release-token expectation only), scripts/runtime-mirror.mjs (versioned-import physical-path resolution only), scripts/runtime-mirror.test.js (regression for that blocker), index.html (Today read context/rendering and Intelligence mount/module include only), style.css (Intelligence styles only), storage.js (read surface account reset/refresh only if required), package.json (test wiring only), eslint.config.js (new module lint wiring only), CODEMAP.md (new Intelligence section only), www/ (generated runtime mirror only), CHANGELOG.md, TEST_REPORT.md, INTELLIGENCE_V1_HANDOFF.md (new)

context:
  Owner-direct authorization, 2026-10-07: the owner's ChronaSense Intelligence V1 Goal Mode
  instruction and explicit continuation authorize this complete bounded milestone. Current integrated
  base: 2a4863d3781f5fac45ab7bf3c4f98ff8988b237a, containing TASK-004 owner-direct governance.
  Interactive/manual only; no Execution: Chained header. Unattended /go and /build must refuse it.
  Goal: useful deterministic read-only intelligence from existing authoritative life records.
  Authority chain: Source -> Evidence -> Interpretation -> Validation -> Domain Authority ->
  Timeline / Intelligence. Derivations never become canonical life truth or a universal event store.
  Inspect live Plan Authority/calendar identity, Brain Dump, commitments, routines, Focus/timer,
  actual/evidence, existing reporting, account isolation, time helpers and tests before implementing.

acceptance:
  - [ ] Useful Today/Attention shows supported unresolved, overdue or slipping commitments and planned
        items lacking known actual evidence, without invented obligation semantics.
  - [ ] Plan-vs-actual distinguishes plans, explicit completion, known linked actuals, unplanned actuals
        and unknown/gap. Missing actual evidence never proves an item did not happen.
  - [ ] Open loops reflect existing unresolved Brain Dump, commitments and authoritative pending states;
        completed/resolved items are excluded, claim ambiguity remains visible.
  - [ ] At least one useful recent/longitudinal pattern is deterministically supported by actual records,
        with explicit window/thresholds and provenance; no fabricated incompletion or streak.
  - [ ] One small coherent read-only UI fits the existing product and distinguishes facts, derived
        statuses, unknown/gap and patterns where material. No whole-app redesign or second ranker.
  - [ ] Pure recomputable derivation and normalized read inputs are separate from UI handlers; no LLM,
        persistent intelligence truth, input mutation, canonical writes or arrival-order truth selection.
  - [ ] Stable IDs, deterministic ordering, equal-authority ambiguity and malformed/missing inputs fail
        safely. Existing account isolation, authoritative plan targets and timezone semantics are preserved.
  - [ ] Required gates pass; adversarial self-review is recorded; candidate is clean and committed;
        strict-review handoff includes exact base/candidate SHAs, files, contracts, time, checks, limitations
        and review hotspots. Candidate is not integrated automatically.

constraints:
  - Owner-defined stop conditions: genuine owner/product/architecture/authorization invariant requiring
    input; required external credential/service blockage; or session/quota end (leave a clean committed
    resumable checkpoint with exact SHAs, checks, remaining priorities and continuation prompt).
  - No deployment, production mutation, destructive migration, Cloudflare/Phase B, ChatGPT write tools,
    autonomous planning, closed Brain Dump promotion redesign, calendar identity redesign, or authority replacement.
  - Read CODEMAP before code; never read index.html in full. Reuse canonical date/time/account helpers.
  - Preserve all Hard Rules, existing domain writes and the current mechanical/Next recommendation authority.
  - Read-only life record selectors may expose provenance internally; absence is neither deletion nor failure.
  - Update only this owner-direct TASKS entry; no BUILD_QUEUE bootstrap or other governance edits.

verification:
  - [ ] Unit invariants: empty account, plans without actuals, actuals without plans, unresolved/resolved
        captures/commitments, deterministic ordering, duplicates/conflicts, malformed sources, account isolation,
        unknown vs negative fact, pattern thresholds, midnight/date/timezone/DST boundaries where applicable.
  - [ ] Browser checks: fact/derived/unknown/pattern UI, safe escaping, fresh record changes, account switch/signout
        clearing, no source writes from the Intelligence read, mobile layout.
  - [ ] npm test; npm run test:smoke; targeted and full relevant Playwright; npm run lint;
        npm run check:www-parity; npm run check:firebase-rules; npm run test:fence; git diff --check.
  - [ ] SELF_REVIEW.md Code Health and QA.md applicable AI gates; record human device checks as pending.

---

### TASK-007 - Make the Partner View scheduled auto-log smoke fixture day-stable
status: done
owner: codex
source: owner-direct
priority: P1
depends-on: none
files: tests/partner-view.spec.js, TASKS.md, CHANGELOG.md, TEST_REPORT.md

context:
  Owner-direct authorization, 2026-10-08: restore trustworthy hosted CI on current production main
  without changing Partner View semantics. GitHub Actions CI run 37811850639 on base
  8193a90c6eddebf6d9392d5ba2ac27c00315182e failed only
  tests/partner-view.spec.js — the scheduled auto-log Partner View smoke test expected "Scribe shift"
  but the current-day timeline was empty. At the failure time (about 2026-10-08 17:02 UTC), the
  Asia/Manila publisher day had crossed midnight; the fixture used Date.now()-60/120 minutes and
  seeded yesterday's entry. Fix test determinism only unless direct evidence establishes a product
  defect. Do not touch Intelligence V1 absent direct causation evidence.

acceptance:
  - [ ] Record the precise runner timezone, test/assertion, expected/actual, retries, and date-boundary
        root cause from the hosted run; distinguish runner timezone from account timezone.
  - [ ] Make the focused Partner View scheduled auto-log test deterministic under UTC runner settings
        and the reported Manila-midnight boundary using canonical date/time helpers.
  - [ ] Preserve the assertion and Partner View product semantics; do not skip, weaken, retry, or sleep.
  - [ ] Focused Partner View test passes repeatedly and under CI-equivalent timezone/time settings.
  - [ ] Relevant Partner View/unit/browser tests and full Playwright gate pass; no Intelligence V1
        regression; no deployment or backend changes.
  - [ ] Candidate is committed cleanly on task-007 and ready for review/integration.

constraints:
  - Use current origin/main at 8193a90c6eddebf6d9392d5ba2ac27c00315182e; inspect any base delta first.
  - Change test setup only unless evidence proves a smallest product defect; no Intelligence V1 changes
    without direct causal evidence.
  - No test skips, weakened assertions, arbitrary sleeps, retry increases, deployment, backend changes,
    or production mutations.
  - Owner-direct scope is limited to tests/partner-view.spec.js and this task's TASKS.md entry plus
    required CHANGELOG.md and TEST_REPORT.md evidence.

verification:
  - [ ] Re-run the exact focused test repeatedly, including controlled UTC / 00:52 Asia/Manila boundary.
  - [ ] Run the Partner View model and related accountability/browser tests.
  - [ ] Run npm test and npm run test:smoke (full required Playwright gate).
  - [ ] Run relevant additional QA checks and git diff --check; complete SELF_REVIEW.md and QA.md.
  - [ ] Obtain hosted GitHub Actions green on the candidate; if inaccessible, report exact external blocker
        after local CI-equivalent proof.

blocker:
  Resolved 2026-10-08: authenticated run 37811850639 logs confirmed the exact Partner View assertion
  (expected "Scribe shift", actual current-day timeline empty), one failure with no retries, and the
  UTC GitHub-hosted Ubuntu runner versus the account's Asia/Manila publisher day. The previous
  Date.now()-120m fixture started on the prior publisher day and was excluded by canonical tsStart
  day-keying. Candidate PR run 37853241261 passed on 3ad55dadfd91222ec9c8d1672ff1b9aa84d588f2;
  PR #1 merged as ff04347bf772bc67618b55fd2607da8102a99c4b. GitHub Pages deployment and signed-out
  production smoke succeeded; post-merge CI also passed.

---

### TASK-008 - CI stability sweep: pair-claim reload + wife-shared unlink smoke flakes
status: done
owner: codex
source: owner-direct
priority: P1
depends-on: none
files: tests/pair-accountability.spec.js, tests/wife-shared-accountability.spec.js, TASKS.md, CHANGELOG.md, TEST_REPORT.md

context:
  Owner-direct authorization, 2026-10-08/09 ("ChronaSense — CI STABILITY SWEEP", re-confirmed in the
  recovery instruction after an interrupted session): eliminate the two known unrelated hosted smoke
  flakes without changing product semantics, on production main
  e35ed20cc858ab4ccd1ea2ab439181a3661c4a43. Hosted CI run 37863426417 on e35ed20 failed only
  (1) tests/pair-accountability.spec.js:253 "F2 — pending claim survives a creator reload" (30.0s
  test timeout at the post-reload waitForFunction(_pendingPairClaim === 'bob'); it normally passes
  in ~3s), and (2) tests/wife-shared-accountability.spec.js:342 "unlink clears the partner card
  immediately" (partnerShared still held Alice's full payload when read; the same failure also
  occurred in run 36254429147). TASK-007 is done and is not reopened.
  Process note: the task-008 worktree (from origin/main e35ed20) and a temporary, uncommitted
  investigation spec (tests/zz-diag.spec.js) were created during the interrupted session BEFORE this
  entry was recorded; this entry was recorded on resumption. The diagnostic file is investigation-only
  and is removed (or folded into a canonical spec) before commit.

acceptance:
  - [x] Root cause of each flake established: the async/state transition involved, whether product
        behavior is correct, whether test synchronization is wrong, whether a real production race
        exists, and the deterministic completion signal the test should wait for.
  - [x] Each test waits for authoritative observable state, not elapsed time or rendered text that
        does not prove the state transition.
  - [x] Product semantics unchanged unless a real defect is proven (then smallest fix + regression test).
  - [x] Both focused tests pass repeatedly, including under the parallel load that reproduced them.
  - [x] Surrounding Partner View / shared-accountability suites, full Playwright smoke, npm test and the
        Firebase fence/rules gates pass; candidate hosted PR CI passes; clean committed candidate.

constraints:
  - No arbitrary sleeps, timeout increases or retries as the fix, no skips, no weakened assertions.
  - Do not change unlink semantics merely to satisfy the test.
  - No deployment, no production/Firebase mutations, no backend or rules changes.
  - Scope limited to the two spec files above (plus product code only if a real defect is proven),
    this task's TASKS.md entry, and required CHANGELOG.md / TEST_REPORT.md evidence.

verification:
  - [x] Focused tests with --repeat-each under multi-worker load (the reproducing configuration).
  - [x] Partner View / pair / wife-shared specs; npm test; npm run test:smoke; npm run test:fence.
  - [x] git diff --check; hosted GitHub Actions green on the candidate PR.

stop conditions:
  - STOP — PRODUCT DEFECT REQUIRES REVIEW if a real production race/defect is proven that needs more
    than the smallest fix; STOP — INVARIANT DIFFERED if base/governance state differs from the above.

---

### TASK-009 - Conversational Read V1
status: done
owner: codex
source: owner-direct
priority: P1
depends-on: TASK-005, TASK-006
files: functions/src/ (typed read queries and user-scoped collection allowlist), functions/shared/ (generated pure domain modules), functions/test/ (read adversarial tests), functions/README.md (read contract), scripts/functions-shared.mjs, workers/chronasense-conversational-bridge/ (new canonical read-only OAuth/MCP Worker and tests), .github/workflows/ci.yml (Worker test gate), TASKS.md, CHANGELOG.md, TEST_REPORT.md, CONVERSATIONAL_READ_V1_HANDOFF.md (new)

context:
  Owner-direct instruction, 2026-10-09: implement a read-only conversational milestone from live
  origin/main a32dae209d1a95a13d9df832a7177992cfff205a. Preserve TASK-005 authentication,
  identity, replay, response-limit and user-scoped read boundaries and TASK-006 interpretation semantics.
  Prepare the canonical Cloudflare Worker locally; an untracked local spike is reference only.

acceptance:
  - [x] Typed useful get_brain_dump, get_today, get_plan, get_item and get_intelligence read contracts, or a documented smaller coherent set based on actual source authority.
  - [x] Plan/calendar identity, account/time semantics, stable IDs, absence/unknown and provenance remain accurate; Intelligence interpretation is recomputed, never canonical truth.
  - [x] Worker exposes only read-only MCP tools with OAuth, Access subject binding, per-tool scope checks, HMAC to the existing Action API and no Firebase/path passthrough.
  - [x] Adversarial backend and Worker tests cover authentication, scope, replay, malformed and contradictory data, identity, time boundaries, deterministic ordering, Unicode/size and read-only boundaries.
  - [x] Required repo gates and available hosted CI pass; clean committed candidate and strict-review handoff. No integration or production mutation.

constraints:
  - No deployment, production config/secrets, Access mutation, RTDB mutation, write tools or generic data access.
  - CHRONASENSE_OWNER_SUBJECT must come from the real Access JWT sub during deployment; local fixtures only in tests.
  - User instruction controls this owner-direct task's scope; changes stay surgical and preserve existing source authority.

verification:
  - [x] Targeted backend and Worker tests, npm test, npm run test:smoke, npm run lint, npm run check:www-parity, npm run check:firebase-rules, npm run test:fence, git diff --check.
  - [x] SELF_REVIEW.md Code Health and QA.md applicable AI checks; hosted CI if available without production deployment.

---

### TASK-010 - Conversational Actions V1: safe Brain Dump capture
status: done
owner: codex
source: owner-direct
priority: P1
depends-on: TASK-009
files: brain-dump-model.js, brain-dump-model.test.js, firebase-rules-emulator.test.js, personal-day-boundary-web-runtime.test.js, tests/partner-view.spec.js (clock-bound fixture), scripts/firebase-rules-builder.mjs, firebase.rules.json, index.html (Brain Dump import map), www/ (generated mirror), CODEMAP.md, functions/, workers/chronasense-conversational-bridge/, TASKS.md, CHANGELOG.md, TEST_REPORT.md

context:
  Owner-direct instruction, 2026-10-12: build at most two conversational writes from live main
  ac63892d08cd6bf7ccbfd7d0167c300f22d7d56c, on isolated branch task-010. Create one
  Brain Dump capture. Owner narrowed V1 to this single write on 2026-10-12 after discovery that
  plan arrays cannot protect immutable Action API attribution across reorder. No production rollout.

acceptance:
  - [ ] Preserve canonical Brain Dump validation, identity, promotion fence and Firebase rules.
  - [ ] Require distinct write scope, exact owner binding, structured invocation and user-scoped domain writes.
  - [ ] Make capture create idempotent under parallel calls and uncertain response, with authoritative readback and recoverable private receipts.
  - [ ] Expose only the Brain Dump create tool; keep all five TASK-009 read tools unchanged.
  - [ ] Produce a clean committed candidate for strict review without production mutation.

constraints:
  - No delete, completion, edit, move, bulk or generic path/action tools.
  - No Admin domain bypass, invented task entity or plan write.
  - No Function, Worker, OAuth or rules deployment, production data write or secret rotation.

verification:
  - [ ] Auth, idempotency, concurrency, crash recovery, receipt and domain adversarial tests.
  - [ ] Functions and Worker suites; Firebase fence, five-read regression and packaging checks.
  - [ ] npm test, npm run test:smoke, npm run lint, npm run check:www-parity,
        npm run check:firebase-rules, npm run test:fence, git diff --check,
        SELF_REVIEW.md and QA.md applicable checks.

blocker:
  Resolved by owner on 2026-10-12: governed Brain Dump model/rules extension for immutable,
  action-scoped creationActionId is authorized. Plan write is excluded from V1 by owner decision.

closure:
  Closed 2026-10-12 on owner-confirmed production acceptance. Integrated runtime SHA
  e53c6637bf2fdc5452463d06d54bf29a43087e14 (origin/main). Pages, reviewed RTDB rules, the Function
  and the Worker/OAuth write scope are live; first live brain_dump_add applied once, replayed with
  idempotentReplay:true, no duplicate, and marker-aware UI triage/edit preserved creationActionId.
  Five read tools + one write tool (brain_dump_add) only; read-only scope cannot invoke the write.
  Observability limitation (non-blocking, owner-accepted): during the final browser session only
  aggregate before/after fingerprints were retained, so the exact set of unrelated background paths
  written cannot be reconstructed. The canary capture delta is proven exact (status, important,
  urgent, triagedAt, updatedAt, updatedBy). No TASK-010-caused unexpected write is evidenced.
  Follow-up (separate, not scheduled): retain per-path before/after capture for future rollout audits.

---

### TASK-011 - Plan Authority + Conversational Scheduling V1
status: done
owner: claude
source: owner-direct
priority: P1
depends-on: TASK-010
files: plan-item-origin.js, plan-authority.js, planning-continuity-ui.js, scripts/firebase-rules-builder.mjs, firebase.rules.json (GENERATED), firebase-rules-emulator.test.js, firebase-rules-mutation.test.js, plan-item-origin.test.js, plan-authority-fence.test.js, functions/ (plan create command, scoped token claims, read compatibility, tests), functions/shared/ (GENERATED), workers/chronasense-conversational-bridge/ (plan_create tool, plan.write scope), www/ (GENERATED mirror), CODEMAP.md, DECISIONS.md, TASKS.md, CHANGELOG.md, TEST_REPORT.md, TASK_011_HANDOFF.md (new)

context:
  Owner-direct instruction, 2026-10-12 (owner unavailable; build autonomously to REVIEW-READY):
  "Add gym tomorrow at 6 PM" — ChatGPT/MCP adds ONE new item to an explicitly identified,
  authoritative Daily Plan target through the Action Gateway, with structured time, durable
  idempotency, user-scoped authorization, authoritative receipts and no generic path write.
  Base: live origin/main 327e0cbd52bf3cb740cb55c1ed5d4a9944e05819 (TASK-010 closed). TASK-010
  excluded plan writes because plan item arrays cannot protect immutable attribution across
  reorder; this task proves/establishes that authority before enabling the one create tool.

acceptance:
  - [x] Exactly one new write tool (`plan_create`, docs/CHRONASENSE_ACTION_API_V1.md §10) behind
        `chronasense:plan.write`; five read tools and brain_dump_add behaviorally unchanged.
  - [x] Target resolved and validated through existing calendar authority (activation, frozen plan
        zone, past-day immutability); no implicit activation, no legacy fallback, typed refusals.
  - [x] Deterministic `api1_<uuid>` item with immutable, rules-protected `creationActionId`; no lost
        concurrent edit, no duplicate item, no tombstone resurrection, reorder never changes identity.
  - [x] Receipt/idempotency: exact replay, payload conflict, crash/unknown recovery from receipt plus
        authoritative readback; applied only when the attributed item is proven present.
  - [x] Action token can create only its own claimed item; cannot write Brain Dump, settings,
        entries, plans or other owner paths; normal owner writes keep working.
  - [x] Clean, locally committed candidate plus fresh-reviewer handoff. No push, merge or deploy.

constraints:
  - No edit/move/complete/delete/reschedule tools, no generic write, no caller UID/room/path.
  - No storage migration of existing data, no second truth store, no Admin domain bypass.
  - No deploy, production Firebase/Cloudflare/OAuth/IAM/secret mutation, force push or destructive Git.

verification:
  - [x] Targeted model, Function, Worker and real RTDB-emulator rules tests (adversarial).
  - [x] npm test, npm run test:smoke, npm run lint, npm run check:www-parity,
        npm run check:firebase-rules, npm run test:fence, git diff --check,
        SELF_REVIEW.md and QA.md applicable checks.

review:
  Strict independent review: FIX FIRST on a16b6e6564bffa21718c88a599bcda2fb2b1f2e5 (R011-01, R011-02); targeted
  re-review PASS on 6d4185e414cd48c3b5e4ce010f63abdc4c4ff032 (reported by the owner). Red-zone: held at `approved`.

integration:
  Owner-authorized fast-forward of origin/main 327e0cb..6d4185e414cd48c3b5e4ce010f63abdc4c4ff032 on 2026-10-13
  (reviewed runtime SHA, byte-identical tree). Hosted CI run 38424018266 success; pages-build-deployment success.
  Production rollout and acceptance PENDING: no Function, Worker, RTDB rules, OAuth/IAM/secret change, production
  write or live plan_create performed. `done` is reserved for owner-confirmed production acceptance.

closure:
  Closed 2026-10-13 on owner-confirmed production acceptance. Reviewed runtime 6d4185e live: Pages client; RTDB rules
  parsed-JSON SHA-256 bc4cac304396f0559232464461b5011420ec54717e3f9858dacc7047e71cab6e; Function revision
  chronasenseactionapi-00006-xor; Worker version 626afd01-da5d-4634-9879-0256db921b74. Seven tools (five reads,
  brain_dump_add, plan_create); scopes read, brain-dump.write, plan.write. Canary act1_bd46a3e6-4e29-47f3-a3dc-1a6c5a48cad8
  -> api1_bd46a3e6-4e29-47f3-a3dc-1a6c5a48cad8 on previously absent cal1:2026-10-21: first create PASS, exact replay
  idempotent PASS, exactly one final item, plan timezone Asia/Manila.
  Accepted limitation: acceptance evidence is connector-level; the private receipt and raw plan-origin record were not
  read directly. A final get_item failed connector argument validation (non-blocking).
  Follow-ups (separate, not scheduled): Worker plaintext-binding deploy source of truth (a plain wrangler deploy dropped
  five externally managed bindings during this rollout; repaired, see CHANGELOG.md); N1 origin-CAS-exhaustion test;
  N2 owner-token plan primitive tests.

---

### TASK-012 - Expanded Conversational Plan Actions
status: done
owner: claude
source: owner-direct
priority: P1
depends-on: TASK-011
files: functions/src/ (plan mutation command, envelope, user-scoped fence-item primitives, dispatch), functions/test/, firebase-rules-emulator.test.js, workers/chronasense-conversational-bridge/ (mutation tools, deploy binding gate), docs/CHRONASENSE_ACTION_API_V1.md, DECISIONS.md, CODEMAP.md, TASKS.md, CHANGELOG.md, TEST_REPORT.md, TASK_012_HANDOFF.md (new)

context:
  Owner-direct instruction, 2026-10-13 (owner unavailable; build autonomously to REVIEW-READY): safe
  conversational mutation of EXISTING authoritative plan items ("Mark gym done", "mark that incomplete",
  "change gym to 7 PM", "move that to Friday", "rename it", "make it 90 minutes", "delete that task").
  Base: live origin/main 2dfa1df9c0c4a5f8304c64b42f1aa1e7745ed3fa (TASK-011 closed). The controller
  resolves language; ChronaSense owns identity, current truth, revisions, time, tombstones, receipts.

acceptance:
  - [x] Separate semantic plan mutation tools behind `chronasense:plan.write` (no generic patch/path/execute);
        five reads, brain_dump_add and plan_create behaviorally unchanged.
  - [x] Every mutation names a stable item ID + exact calendar target + expectedRevision; a stale revision is
        a typed STALE_REVISION and never overwrites a newer owner edit.
  - [x] Reuses the existing Plan Authority semantics (updateItem done/edit/same-id relocation, in-place
        tombstone, carryover-completion exception); typed refusals where the domain refuses (fenced cross-day move).
  - [x] Receipt idempotency for every action: exact replay, payload conflict, takeover, late writer, APPLIED only
        after authoritative readback, REJECTED only when no earlier attempt can still write.
  - [x] Worker deploy cannot silently drop the required plaintext bindings (bounded local gate).
  - [x] Clean, locally committed candidate plus fresh-reviewer handoff. No push, merge or deploy.

constraints:
  - No caller UID/room/path, no Admin domain bypass, no second truth store, no storage migration.
  - No deploy, production Firebase/Cloudflare/OAuth/IAM/secret mutation, force push or destructive Git.

verification:
  - [x] Targeted Function, Worker and real RTDB-emulator tests (adversarial), mutation anchors.
  - [x] npm test, npm run test:smoke, npm run lint, npm run check:www-parity,
        npm run check:firebase-rules, npm run test:fence, git diff --check.

review:
  Full independent review PASS (reported by the owner). Gap closure (owner-direct, on top of 400c770): api1_ items move
  across days (same id, one atomic relocation; rules change); bdp1| items and a move back onto a day the task left stay
  refused. Codex targeted review of 400c770..55647d0: FIX FIRST, R1 (HIGH, stale api1_ move could overwrite a newer
  same-stamp owner edit). R1 fixed in b8c2f31834f89fb55b2fbc45bf6c533c95e0e72b (server-timed moveLock taken by a PUT
  conditional on the source's ETag; relocation only under that lock); targeted Codex re-review PASS; the moveLock/ETag
  fix is accepted. Red-zone: held at `approved`.
  N1 (LOW, non-blocking, not implemented): the aggregate plan revision hashes raw fences, so it includes transient
  moveLock coordination state while a lock exists; item revisions exclude moveLock and every mutation keys off item
  revisions.

integration:
  Owner-performed fast-forward of origin/main 2dfa1df..b8c2f31834f89fb55b2fbc45bf6c533c95e0e72b on 2026-10-14 (the exact
  reviewed SHA, byte-identical tree). Hosted CI run 38577311312 success (test, Firebase fence / rules integration); pages-build-deployment run 38577310493 success.
  Production rollout and acceptance PENDING: no rules, Function, Worker, OAuth/IAM/secret change, production write or
  canary performed. `done` is reserved for owner-confirmed production acceptance.

rollout gates (owner-authorized, in order):
  1. reviewed RTDB rules first; 2. reviewed Function second; 3. reviewed Worker third, from clean merged source via
  scripts/deploy.mjs; 4. verify the five plaintext Worker bindings; 5. verify /authorize; 6. revoke the existing
  chronasense:plan.write grant; 7. re-grant under the new mutation/delete consent text; 8. controlled production
  mutation canary; 9. exact same-action replay; 10. lifecycle `done` only after production acceptance.

closure:
  Closed 2026-10-14 on owner-authorized production rollout and acceptance. Reviewed runtime b8c2f31 live (main 7472fae
  before closure; runtime byte-identical). RTDB rules parsed-JSON SHA-256
  197cc3beeef451961e6add7615837772ed0ee19f3d195e654b694f0ddc38fa20 (was bc4cac30…cab6e). Function revision
  chronasenseactionapi-00007-mon (was -00006-xor; configuration identical, minInstanceCount absent before and after,
  unauthenticated probes 401 AUTH_REQUIRED). Worker version ebdbbd1c-418a-4123-ae8a-6dbf83a610bc via scripts/deploy.mjs
  (five plaintext bindings + HMAC secret + OAUTH_KV present). Old plan.write grant revoked by the owner's re-authorization
  under the new consent text; new grant read + brain-dump.write + plan.write. 11 tools (5 reads, 6 writes).
  Canary act1_82041c20-2ab4-4fa8-8357-275536ad7d0c moved api1_bd46a3e6-4e29-47f3-a3dc-1a6c5a48cad8 cal1:2026-10-21 ->
  cal1:2026-10-22: first move PASS (rev1:62diejQF… -> rev1:AeDIiqcJ…), exact replay idempotentReplay:true with no second
  mutation, one current item at the destination; raw read-only check: same id and creationActionId, source move
  tombstone, no lock left, destination origin Asia/Manila. N1 accepted (LOW). No other production mutation test.
  Follow-up (separate, not scheduled; pre-existing since TASK-011): ChatGPT rejects the get_item tool's argument schema
  (discriminated union), so the connector used get_plan for the read.


---

### TASK-013 - Daily-Use Reliability Baseline V1
status: done
owner: claude
source: owner-direct
priority: P1
depends-on: TASK-012 (done)
files: tests/daily-use-reliability.spec.js (new), docs/RELIABILITY_BASELINE_V1.md (new), TASK_013_HANDOFF.md (new), TASKS.md, CHANGELOG.md, TEST_REPORT.md

context:
  Owner-direct instruction, 2026-10-14 ("OWNER-DIRECT — TASK-013: Daily-Use Reliability Baseline V1", target
  REVIEW-READY ONLY). Base: origin/main bc71f146a374edeafe141073adb8ce0d46330048 (TASK-012 closed `done`).
  Characterize the critical daily loop (start/resume -> interval ping -> log -> persist -> sync -> recover) with
  deterministic regression tests before any larger reliability change. Test-hardening only; not a redesign.

acceptance:
  - [x] Existing behavior and test coverage mapped (timer, ping/notification, logging, persistence/sync, platforms).
  - [x] Minimal deterministic reliability regression suite added (controlled clock, in-memory room-partitioned
        Firebase stub; no real-time sleeps for the clock under test).
  - [x] Every one of the 10 priority scenarios classified with executed evidence (PASS / CONFIRMED_FAILURE /
        COVERAGE_GAP / PLATFORM_UNVERIFIED / DESIGN_DECISION_NEEDED / KNOWN_ACCEPTED_LIMITATION).
  - [x] Reproduced failures kept explicit (Playwright `test.fail` asserting the existing contract, strict mode
        `T13_STRICT=1` shows the raw failure); never encoded as passing desired behavior.
  - [x] Reliability baseline report + device acceptance matrix (Windows browser, Android Capacitor, macOS
        browser, iOS browser/PWA) + exactly one next-fix recommendation.
  - [x] No production behavior, schema, rules, auth, Worker/Function or infrastructure change.

constraints:
  - CODEMAP-first navigation; never read index.html in full.
  - Do not change production code to make a test green; a needed production seam is reported, not added.
  - No deploy, production write, push, merge, force push or destructive Git. Stop at REVIEW-READY.
  - Builder self-review is not independent review; a fresh reviewer must review before any merge.

verification:
  - [x] npm test, npm run test:smoke, npm run lint, npm run check:www-parity, npm run check:firebase-rules,
        npm run test:fence, git diff --check (NOT_RUN only with a stated environment reason).

review:
  Builder self-review only (SELF_REVIEW.md + QA.md AI checks). NOT independently reviewed. A fresh reviewer must
  review the candidate before any merge. Test-only diff, but it documents red-zone behavior (timer recovery,
  entry identity, sync), so hold at `approved` if accepted; do not auto-merge.
  Findings: see docs/RELIABILITY_BASELINE_V1.md.
  Next recommended task (not scheduled): TASK-014 notification-tap quick log records the completed block (F-5 + D-4/F-4),
  blocked on owner decisions D-2 and D-4 (D-1 informs).
  Independent review of 6d9dbb9: FIX FIRST (R1 expected-failure integrity, R2 stronger assertions, R3 docs). Rework
  applied (owner-authorized R1-R3 only). Targeted independent re-review of d158084: PASS (R1-R3 resolved,
  mutations M2/M3 confirmed, no runtime change). Gate: approved (red-zone behavior documented; test+docs only);
  owner-authorized integration 2026-10-14. F-4 reclassified
  DESIGN_DECISION_NEEDED (D-4); confirmed failures are now F-1, F-2, F-3, F-5, F-6, F-7.

integration:
  Owner-authorized fast-forward of origin/main bc71f14..e12305995e979b3fed8474f175e9f069e83542d5 on 2026-10-14 (reviewed
  candidate d158084 + approval commit e123059, TASKS.md lifecycle only). Pre-push gates at e123059: npm test exit 0, lint
  0 errors, www parity OK, Firebase rules match builder, full Playwright smoke at 2 workers (CI count) 892/892, fence
  137/137, diff check clean. Hosted CI run 38662124556 success (test, Firebase fence / rules integration); Pages run
  38662124031 success.

closure:
  Closed 2026-10-14 on owner authorization after verified integration and hosted CI. Independent review PASS (targeted
  re-review of d158084). Test + docs only: no application runtime, Firebase, Cloudflare, Worker, Function, OAuth or
  secrets change and no production data mutation (runtime files identical to bc71f14). Six-worker load-sensitive
  smoke timeouts in pre-existing tests remain a separate issue. TASK-014 not started (needs owner decisions D-2, D-4).


---

### TASK-014 - Normal Tracking HUD V1
status: done
owner: claude
source: owner-direct
priority: P1
depends-on: TASK-013 (done)
files: windows-hud-bridge.js, index.html (Timer section: getHudTrackingFields/refreshHudTracking + 4 call sites; governed
  release token), storage.js (one read-only call in detachTimerAwayRuntime), windows-hud/ChronaSenseHud.ps1,
  windows-hud/README.md, windows-hud/Test-HudNormalTracking.ps1 (new), windows-hud-bridge.test.js,
  tests/normal-tracking-hud.spec.js (new), personal-day-boundary-web-runtime.test.js + tests/calendar-native-plan-identity.spec.js
  (release token only), www/ mirror, CODEMAP.md, DECISIONS.md (#39), TASK_014_HANDOFF.md (new), TASKS.md, CHANGELOG.md,
  TEST_REPORT.md

context:
  Owner-direct instruction, 2026-10-14 ("OWNER-DIRECT — TASK-014: Normal Tracking HUD V1", target REVIEW-READY ONLY).
  Base: origin/main cbd82fc463d6a48aa9e32949f95264a0a48f3528 (TASK-013 closed `done`). Extend the existing Windows
  Ambient Focus HUD to show normal tracking sessions; passive, read-only, one authoritative timer (ChronaSense).
  ID note: TASK-013's closure text proposed a different, unscheduled "TASK-014" (notification-tap quick log). The owner's
  direct instruction assigns TASK-014 to this HUD work; that proposal still needs owner decisions D-2/D-4 and a new id.

acceptance:
  - [x] Normal tracking owned by this device + signed-in account shows activity, started time and elapsed duration.
  - [x] Existing Focus HUD behavior preserved (Focus fields unchanged; Focus wins while active).
  - [x] Focus <-> normal switching shows the authoritative session; after Focus ends, tracking only if the selector confirms it.
  - [x] Stop clears the HUD immediately; a completed session is never shown as running; nothing invented when idle.
  - [x] Visibility-aware stale indicator, tray, privacy, position and hide behavior preserved (hide wording follows the session kind).
  - [x] Timer ownership and account separation respected (other-device timer not projected; sign-out clears at once).
  - [x] No task mutation or logging action; HUD remains one-way with no command channel.

constraints:
  - Reuse the loopback-only, exact-origin, one-way transport; extend the snapshot schema only as needed.
  - No new timer engine, no Firebase schema/rules, Action API, Worker, OAuth or Function change; no deploy, push or merge.
  - If safe Focus/normal arbitration needs broader timer changes, stop and recommend instead of expanding scope.

verification:
  - [x] npm test, npm run test:smoke (2 workers), npm run lint, npm run check:www-parity, npm run check:firebase-rules,
        npm run test:fence, git diff --check, both windows-hud PowerShell tests (results in TEST_REPORT.md).

review:
  Builder self-review only. NOT independently reviewed. Red-zone adjacent (timer lifecycle call sites, storage.js account
  detach, governed release token), so if accepted hold at `approved`; do not auto-merge. See TASK_014_HANDOFF.md.
  Independent review of 288b4be: PASS (per the owner's integration instruction, 2026-10-15; no REVIEW.md entry was
  written by the reviewer). Gate: approved (red-zone adjacent). Owner-authorized integration 2026-10-15.
  Acceptance hold: not `done` until real Windows desktop acceptance (matching web + companion; normal start/change/stop,
  Focus, Break/Away, sign-out, background, real Chrome/Edge Local Network Access prompt).

integration:
  Owner fast-forwarded origin/main cbd82fc..2411ee483d8eef8ea13e0118dbc19079978091a4 (reviewed 288b4be + approval commit,
  TASKS.md only). Local gates at 2411ee4: npm test exit 0, lint 0 errors / 48 warnings, www parity OK, rules match
  builder, diff check clean, PowerShell 56/56 + 30/30, fence 137/137, Playwright 905/906 at 2 workers (smoke.spec.js:1627
  load flake; passed 3/3 alone and 76/76 file rerun). Hosted CI run 38751677656 success; Pages run 38751676251 success.

acceptance (real Windows desktop, owner-reported 2026-10-15; matching deployed web + companion):
  - VERIFIED by owner: normal tracking shown on the HUD; Switch Activity; Break; Stop; Focus mode.
  - NOT VERIFIED (owner confirmation missing): Away; account sign-out clearing the HUD; backgrounded-tab /
    stale-indicator behavior; the real Chrome/Edge Local Network Access prompt experience.
  - Everything else rests on simulated evidence only (Playwright with stubbed Firebase; AST-extracted companion
    functions with mocked WPF).
  Status stays `approved` until Away and sign-out are confirmed on the real desktop.
  Update (owner-reported 2026-10-15, closure authorization): Away clears the HUD — VERIFIED by owner; sign-out clears the
  HUD and the previous activity information — VERIFIED by owner. Still NOT VERIFIED: backgrounded-tab throttling /
  stale-indicator behavior; the browser's first Local Network Access permission prompt.

closure:
  Closed 2026-10-15 on owner authorization after verified integration (2411ee4), hosted CI 38751677656 and Pages
  38751676251, and owner real-desktop acceptance of every required scenario (normal tracking, Switch Activity, Break,
  Stop, Focus, Away, sign-out). Background throttling and the first LNA prompt remain NOT VERIFIED. The follow-ups below
  (including H-1 and the clock-claim caveat) stay open and unscheduled. Lifecycle commits are TASKS.md only.

follow-ups (non-blocking, recorded at integration; not scheduled):
  - Clock claims: two-tab arbitration trusts one machine clock; a large backwards jump can make the companion drop a
    legitimate new session until the next session change or a companion restart.
  - Test coverage: companion verified with AST-extracted functions and mocked WPF only; no live window, real second tab
    against a running companion, or real LNA prompt. Full Playwright was not re-run after the final dead-guard deletion
    (affected specs 69/69). Bridge-level Focus priority is caught only by unit tests (the selector masks it in-browser).
  - Lint: +1 `no-undef` warning (`refreshHudTracking` in storage.js; cross-script pattern), 48 total, 0 errors.
  - Localhost requests: with a selector present the bridge polls locally every 1 s (no network unless a session
    starts/changes/clears) and POSTs a 4 s heartbeat to 127.0.0.1 while a session is active, in every open tab, whether
    or not a companion runs; with none running, each POST fails fast.
  - H-1 (pre-existing): a Focus break ending inside the overlay turns the Focus timer into a normal running timer
    (Focus echo -> normal ticker -> doPing). Bounded fix proposal in TASK_014_HANDOFF.md; red zone; needs owner approval.

---

### TASK-015 - Unified My Day + Brain Dump V1 (planning tray)
status: approved
owner: codex
source: owner-direct
priority: P1
depends-on: none (runs in parallel with TASK-014; must be reconciled onto origin/main after TASK-014 lands)
files: brain-dump-ui.js, index.html (My Day markup: one new section after #planning-continuity-section;
  refreshAuthoritativePlanSurfaces: one refresh line; Brain Dump import-map/entry release token only),
  CSS for the tray (brain-dump-ui-owned block; no change to existing selectors), tests/brain-dump-plan-tray.spec.js (new),
  www/ mirror (npm run mirror:www), CODEMAP.md, CHANGELOG.md, TEST_REPORT.md, TASK_015_HANDOFF.md (new), TASKS.md (status only)

context:
  Owner-direct instruction, 2026-10-15 ("Authorize TASK-015 — Unified My Day + Brain Dump V1", target REVIEW-READY,
  not integration). Base: origin/main cbd82fc463d6a48aa9e32949f95264a0a48f3528. Design: Unified My Day Planning UX
  feasibility report, Option B-lite, with the owner's approved refinements: (1) an untriaged-item preview and
  (2) explicit verification of the Tomorrow planning workflow. Today the owner must leave My Day to place a
  Brain Dump capture on a day and cannot see the day's plan while doing it. Promotion already exists
  (brain-dump-promotion.js via Plan Authority) and creates a fenced `bdp1|<captureId>` kind:'task' item.

design (binding):
  - New `<section id="bd-plan-tray" hidden>` in #view-today directly after #planning-continuity-section, rendered by
    brain-dump-ui.js itself (NOT a new module: the tray must share the module's pendingPromotionIds / reconciling
    state and promotion path with the Brain Dump view).
  - Hidden with zero layout height when the account has 0 untriaged and 0 triaged captures.
  - Collapsed header (<=56px): "Brain Dump · N to plan" (+ untriaged count). Expanded/collapsed remembered per device
    in localStorage behind try/catch; collapsed by default.
  - Expanded, TRIAGED list: order do-first > schedule > delegate-candidate > archive-candidate, then the model's
    canonical createdAt order; first 5 rows, then "Show all (N)" expands inline (no nested scroll container).
    Row: text (2-line clamp), short quadrant chip, buttons "Today · <date>" and "Tomorrow · <date>".
  - Untriaged preview (owner refinement 1): up to 3 untriaged capture texts, read-only, plus "M to triage" which
    opens the Brain Dump view. No triage controls in the tray.
  - Today = existing doToday() path. Tomorrow = the existing Schedule path (extract a DOM-free
    scheduleTo(id, { dateKey, when, durationMinutes }) from confirmSchedule() so both surfaces share it) with the
    next authoritative day's date; the Tomorrow button is shown ONLY if
    PlanAuthority.dayForScheduledDate(date, '') resolves to exactly next(current()).id, otherwise omitted.
  - Midnight guard: each action button carries the target id it was rendered for; on click, if the current target
    id differs, re-render and notify ("The day just changed — check where this goes.") and write nothing.
  - Pending promotion: a row whose id is in pendingPromotionIds shows "Still confirming…" with no Today/Tomorrow,
    on both surfaces.
  - refreshBrainDumpSurfaces re-renders the tray as well (remote change, rebind/account switch);
    index.html refreshAuthoritativePlanSurfaces calls globalThis.refreshBrainDumpTray?.().
  - Not in the tray: archive, delegate, schedule-with-time, capture input, triage, "add as Top Priority".
  - Single-column layout at all widths. No side panels, no grid/fixed layout change (DECISIONS #3).
  - No duplicate DOM ids between the tray and #bd-root (tray ids use a distinct prefix).

acceptance:
  - [x] F1 Today: with >=1 triaged capture, expand tray + Today = 2 taps, 0 view changes; bdp1|<id> exists in
        PlanAuthority.items(current()) and its row renders in My Day without navigation.
  - [x] F2 Tomorrow (owner refinement 2): 2 taps; bdp1|<id> exists in items(next(current())) and NOT in current();
        the button's date label equals that target's date; navigating the My Day timeline to the next day shows the
        item; the Brain Dump view's Recently handled row shows "Scheduled · <that date>". Also covered: Tomorrow
        button omitted when the round-trip check fails (stubbed authority).
  - [x] F3 No duplicates: double tap, and tray + Brain Dump view in two tabs, yield exactly one bdp1|<id> item.
  - [x] F4 150 captures: <=5 triaged rows + "Show all (N)" and <=3 untriaged preview rows by default; collapsed
        header <=56px tall.
  - [x] F5 0 active captures: tray hidden, zero layout height.
  - [x] F6 Offline / refused claim: existing offline copy shown, no plan item, capture stays triaged.
  - [x] F7 Account A -> B: tray shows none of A's captures after switch.
  - [x] F8 Rendered before midnight, clicked after: never lands on a date other than the label; refuses + re-renders.
  - [x] F9 Pending claim: "Still confirming…" and no Today/Tomorrow in both tray and Brain Dump view.
  - [x] F10 390px: no horizontal scroll; tray buttons >=44px tall. Screenshots at 390px and 1920px attached to handoff.
  - [x] F11 Existing tests pass unchanged: brain-dump-eisenhower, brain-dump-production-ux, planning-continuity,
        planning-continuity-fixes, my-day-timeline specs and npm test.

constraints:
  - Read CODEMAP.md first; never read index.html in full. Hard Rules apply (no timer/heartbeat/_todayRenderKey edits).
  - NO edits to brain-dump-model.js, brain-dump-repository.js, brain-dump-sync.js, brain-dump-promotion.js,
    plan-authority.js, plan-item-origin.js, plan-fence-sync.js, storage.js, firebase.rules.json, functions/, workers/.
  - No schema, rules, Action API or persistence change; no new store; no new task kind.
  - Do not touch the TASK-014 branch/worktree or its files' content beyond the shared index.html regions named above.
  - Bump only the Brain Dump generation token (brain-dump-*.js import map + entry tags); leave the governed token alone.
  - No push, merge or deploy.

verification:
  - [x] npm test; npm run lint; npm run check:www-parity; npm run check:firebase-rules (unchanged output); git diff --check
  - [x] npx playwright test tests/brain-dump-plan-tray.spec.js plus the F11 specs; then npm run test:smoke (2 workers)
  - [x] Results appended to TEST_REPORT.md; changes to CHANGELOG.md; CODEMAP.md updated (new tray functions)

review:
  Gate if accepted: approved (held) — triggers promotion writes into plan stores. Must be reconciled onto origin/main
  after TASK-014 lands and re-tested before independent review.
  Reconciled onto origin/main 2411ee4 then 8abe63b (TASK-014 landed and closed); tokens: governed
  20261014-task014-normal-tracking-hud-v1, Brain Dump 20261015-task015-plan-tray-v1. Independent review PASS WITH NOTES
  (REVIEW.md ca1ab21 + addendum 1bd49fe), no must-fix. Gate: approved (held) — NOT merged, pushed or deployed; needs
  separate owner authorization. Post-rebase: npm test 2190/0/1 skip, lint 0 errors (48 = main baseline), parity/rules/
  diff-check clean, full smoke 921 passed / 0 failed (2 workers), F3 150/150.
  Follow-ups (not scheduled; protected layer, need owner approval): F-A false cross-tab "being added on another
  device" toast; F-B pre-existing stuck claim after a same-browser two-tab race (one item, capture left triaged+claimed,
  reload sweep does not heal); S3 tray in-flight guard. See TASK_015_HANDOFF.md.
  Owner-authorized integration 2026-10-15 (fast-forward of origin/main 8abe63b; reviewed candidate 49ee6a2 + this
  metadata commit only). Acceptance hold: stays `approved`, not `done`, until real daily-use acceptance on the owner's
  devices (tray Today/Tomorrow placement on My Day, Brain Dump view parity, account switch, offline refusal).

follow-ups (recorded at integration; not scheduled; TASK-016 is proposed, not authorized):
  - F-B (P1, propose TASK-016): stuck Brain Dump promotion claim. After a same-browser two-tab race the capture can stay
    `triaged` with an open promotionClaim while exactly one bdp1 plan item exists; a reload's settleAllOutstandingClaims
    sweep does not finalize it; a manual reconcilePromotionClaim does. Reproduces with two plain Brain Dump views and no
    tray (3/240 at 6 workers). Suspected (unproven): whole-record overwrite through shared localStorage. Protected layer
    (brain-dump-sync/-repository/-promotion): needs its own owner-approved task.
  - F-A (investigate with TASK-016): misleading two-tab contention message — the losing tab of a same-intent race can be
    told "This item is already being added to your plan on another device." Pre-existing (two plain views reproduce it).
  - S3 (separate small UI follow-up): no tray in-flight guard; rapid Today-then-Tomorrow before the first claim settles
    shows the F-A message. No duplicate item.
  - Unverified, preserved: real Firebase; Android/Capacitor build; real cross-device race; calendar-native and Personal
    Day accounts in the browser (code-read only); real daily use; whether a re-tap clears an F-B capture.

---

### TASK-017 - Unfinished Task UX Improvement V1
status: approved
owner: codex
source: owner-direct
priority: P1
depends-on: none
files: planning-continuity-ui.js, planning-continuity.css, index.html (release URLs only),
  personal-day-boundary-web-runtime.test.js, tests/calendar-native-plan-identity.spec.js (release assertions only), tests/planning-continuity.spec.js,
  tests/unfinished-ux.spec.js (new), www/ generated mirror, CODEMAP.md,
  TASK_017_HANDOFF.md, TASK_017_COMPLETION_DELETE_DESIGN.md (new), CHANGELOG.md, TEST_REPORT.md, TASKS.md

context:
  Owner-direct instruction in this session, 2026-10-15: TASK-017 Unfinished Task UX Improvement V1.
  Base verified by fresh fetch: origin/main cbbfab625dd143199d74e934e6c2d79aae3ce081.
  Goal: manageable Unfinished UX on My Day, preserving compact/collapsible behavior, Brain Dump tray
  and timeline. Referenced owner screenshot is unavailable in this thread; use written feedback and existing UI.
  Solo interactive task; target REVIEW-READY ONLY. Recording authorized by CLAUDE.md Owner-Direct Task Override.

acceptance:
  - Clear task names/dates, primary Move to today and secondary More actions containing Move & edit,
    Reschedule, Not doing this; explain active-backlog removal with history preserved.
  - Investigate and expose Undo only if existing Plan Authority supports it safely; no authority changes.
  - Bounded progressive disclosure for 20–100+ tasks; mobile readability, truncation and 44px controls.
  - Focused tests: intended dismissal/Undo, preserved history, duplicate/stale actions, account isolation,
    simulated synchronization, large lists, mobile/desktop, existing recovery and Brain Dump integration.
  - Separate minimal Completed/Delete design with exact required changes; distinguish planned date from
    actual completion date, never silently complete a historical day; implementation requires separate authorization.
  - Desktop/mobile evidence, exact changed files, test results, limitations and independent review handoff.

constraints:
  - No new task store, persistence, planning authority, schema/rules changes, protected authority/sync edits,
    live-user task mutation, TASK-016 work, historical completion/deletion semantics, integration, push or deployment.
  - If safe UI work needs protected architectural changes, stop that part and report the blocker.
  - Preserve Brain Dump tray and My Day timeline; reuse existing behavior. Independent review required.

verification:
  - npm test; focused Playwright regressions; lint; www parity; generated rules unchanged; git diff --check.
  - Capture and inspect desktop/mobile screenshots using synthetic data only.
  - SELF_REVIEW.md and applicable QA.md checks; independent read-only review; stop at review-ready.


review:
  PASS WITH NOTES for exact candidate 85fa30c19c027e224ed1f61a2c3e26993f596692 (owner-supplied verdict,
  independently reconfirmed against the clean final candidate in this integration session, 2026-10-15).
  Owner explicitly authorized integration; status stays approved pending real-use acceptance, never done here.

integration:
  Authorized base origin/main: cbbfab625dd143199d74e934e6c2d79aae3ce081, freshly fetched and exact before landing.
  Reviewed scope: 16 files; this lifecycle commit changes TASKS.md only. Candidate ancestry and clean worktree verified.
  Plan Authority, Firebase rules/schema, synchronization/backend contracts and Brain Dump code are unchanged;
  historical Completed/Delete remains design-only. No TASK-016 work or production data mutation.
  Local gates: npm test exit 0 (2190 Node passes + separate 455-case legacy harness, 0 failures, 1 existing opt-in
  skip); Worker 32/32; lint 0 errors / 48 baseline warnings; 92-file www parity, generated rules and diff checks pass.
  Browser evidence (same reviewed SHA, no test/config/assertion/retry changes): first full 938-case attempt had
  930 ordinary passes + 7 expected failures + 1 recurring-editor failure, reproduced on exact base at 1/10.
  Second full attempt had 931 ordinary passes + 6 expected failures + 1 Chromium context-creation setup failure
  before F-3's annotation. Fresh entire reliability file: exit 0, 22 ordinary + 7 expected failures, 0 unexpected.
  Independent gate review accepts complete per-case evidence across full and targeted runs under existing policy
  and TASK-014 precedent. Neither full attempt is claimed exit 0; the seven TASK-013 failures remain unresolved.
  Land only by normal fast-forward push through existing Claude Code permission checks; no force/rebase or bypass.
  Final remote SHA, hosted CI and Pages results are returned in the integration session.
  Acceptance hold: real daily-use acceptance on the owner's devices is still pending; do not mark done.
  Preserved limitations: Undo guards observed local state, not unseen remote edits; historical calendar sources lack
  default live subscriptions; legacy/post-cutover dismissal durability is unverified against production rules;
  no live Firebase, real cross-device/account race, physical phone/Android or real-use acceptance was tested.

---

### TASK-018 - Unfinished Resolution + Compact UX (approved Refined A; implementation safety gate)
status: done
owner: codex
source: owner-direct
priority: P1
depends-on: none
files: design/task-018/ standalone HTML/CSS/mock JS, design documentation and capture scripts;
  playwright-report/task-018-design/ and playwright-report/task-018-refined-a/ screenshots and measurements
  (local evidence); TASKS.md lifecycle/phase record; TASK_018_IMPLEMENTATION_SAFETY_GATE.md;
  CHANGELOG.md and TEST_REPORT.md append-only. Production file manifest requires a passing safety gate first.

closure (2026-10-21, supersedes every prior hold below; owner acceptance received):
  CLOSED. Owner real-use acceptance explicitly PASS: the owner personally tested the shipped build on
  their normal device and confirmed (1) completion with responsive Saving feedback, (2) completed tasks
  still reachable after reload with persistent Undo working, (3) reconnection behaving as expected, and
  (4) existing time logs, plans and history intact. That was the ONLY outstanding gate; automated
  verification had already been review-ready. No owner observation here is inferred from automation.
  Landed: PR #9 "TASK-018: completion responsiveness and honest saving feedback", merged to main as
  squash 57754a3dad6817cc00bcc99fbfcf4b6939b35ce7 (verified: it is the current tip of origin/main).
  Deployed: GitHub Pages deployment 7241148022 (environment github-pages, sha 57754a3, state success,
  https://shinyamadasan.github.io/Time-audit/), Pages build 1304072541, workflow run 39704038172.
  Verified gates on the exact merged SHA, CI run 39704038615: browser smoke 957/957 passed; Firebase
  fence / rules integration 151/151 passed across its four suites; legacy unit runner 455/455. Both
  required jobs concluded success. 12 production canary checks passed (private release evidence).
  Firebase backend unchanged: firebase.rules.json and firebase.json are byte-identical between the
  previous released main ca2c90f and 57754a3; the whole diff is frontend, generated www mirrors, tests
  and docs. No rules deploy, no IAM/schema change, no backend code change.
  No unexpected data loss and no privacy leakage: all four original canary tasks remain done:false with
  unchanged wire content, the owner resolution snapshot is unchanged, and privacy verification found zero
  sensitive-value/key/credential hits across 124 structured events and zero unconfirmed writes.
  HONEST LIMITATION, deliberately not overstated: completion median improved 29% (1344.5 -> 955.1 ms) and
  observed API calls fell 51 -> 40 across ten completion/Undo pairs, with normal checking wording gone
  (20/20 -> 0/20). **Undo latency did NOT measurably improve, and p95 improvement is not established** —
  candidate Undo median/p95 was 1013.7/1594.2 ms against a 924.4/946.2 ms baseline. Undo still requires
  its two calls. This closure does not claim otherwise.
  Accepted limitations carried forward, NOT resolved by this closure: O3 remains deferred; backend
  server-tail/mutation latency (mutate p95 rose 548 -> 1103 ms) is unimproved; uninstrumented server
  subspans and expired-auth timing remain unmeasured; larger-room costs unknown; real-device/APK and
  Android/Capacitor acceptance remain uncovered; permission-cancelled-listener rebind/reload,
  recovered-completion wording/date-binding and Artifact Registry policy limits stay accepted.
  Rollback baseline for any future frontend release remains ca2c90f822dc4f8648157fbc62b35324f73f5cca.
  Evidence retained privately under release-verification/task-018/ (performance/, performance-release-
  d6c4f7b/, MANIFEST-SHA256.txt and the signed zips); sanitized checkpoint is TASK_018_PERFORMANCE_
  REPORT.md on main. Raw private evidence is deliberately NOT committed or published.
  Risk gate: closed as `done` (reversible docs-only closure record). The runtime it records was itself
  already merged and deployed under separate owner authorization, so this entry ships no code.

current-performance-remediation (supersedes prior release/acceptance hold):
  Delivery checkpoint: TASK_018_PERFORMANCE_REPORT.md; draft PR #9. Completion median 1344.5->955.1ms,
  observed request count 51->40 across ten pairs; normal checking copy 20/20->0/20. Undo/tail improvement not
  established. Final exact-head CI/review evidence is archived privately; keep review/performance acceptance hold.
  Owner-direct real-use feedback, 2026-10-21: completion and Undo work but feel slow, especially Checking status.
  Keep TASK-018 open. Dedicated task-018-performance branch from released main ca2c90f.
  Measure synthetic production median/p95 visual/token/inspection/mutation/refresh/recovery timings and request
  counts before focused client improvements. Preserve authoritative receipts, operation IDs, authorization,
  conditional writes, source history, UNKNOWN and account/listener safety. Prefer client changes first.
  Scope: task-completion-sync.js, planning-continuity-ui.js, their focused tests and generated www mirrors;
  performance evidence/report, TASKS phase/status, CHANGELOG and TEST_REPORT. Backend inspection/measurement
  only; no backend/rules/schema/IAM changes or deployment. O3 remains deferred. No merge/deploy or TASK-016.
  Verify completion/Undo/double-click/reload/interruption/offline/reconnect/account-switch/history, relevant
  browser/fence gates, CI and fresh independent review. Return review-ready; owner performance acceptance pending.

current-implementation-authorization (supersedes contract-only gate below):
  Owner-direct attachment 44332b2d-84ff-4e8f-a4f2-80178f0818f9/Pasted text.txt, current session 2026-10-15:
  Implement Reviewed Completion Contract, REVIEW-READY ONLY. Contract df7c279ea730526314c2e97c7f6597674208b518
  and Refined A 26e24b46214cf6ae12828d5bd8389171a5644b28 explicitly approved for bounded local development.
  Dedicated privileged completion boundary approved; no fallback in existing Action API. Preserve prior dirty
  design artifacts. No deployment, Firebase/IAM changes, real account/task writes, secrets, merge/push/release,
  UI redesign, bulk migration or TASK-016 work. Stop at first unresolved safety blocker or final review-ready.
  Exact source scope: new task-completion-model/repository/sync.js; functions/src/completion-api/domain.js;
  functions/index.js; readonly plan-read helper if necessary; plan-authority.js/stale-plan-recovery-model.js
  resolution overlay only; storage.js account seam; planning-continuity-ui.js/.css; index.html wiring;
  scripts/functions-shared.mjs and generated functions/shared; rules builder/generated rules; generated www;
  completion unit/backend/emulator/browser tests and their wiring; CODEMAP.md, handoff, append-only logs and
  this task metadata. No other architectural changes. TASK_018_COMPLETION_DURABILITY_CONTRACT.md is authoritative.
  Acceptance: real today/explicit earlier completion, exact identity/source/revision/receipt protocol and
  confirmed removal, recoverable rejected/unknown states, conditional Undo, all original history preserved,
  approved compact five-preview/search/menu/date UI and 44px targets. Bounded conditional PUT only, sibling
  preservation, streaming size/priority refusals and representative cost/contention observations required.
  Verify full Node/browser/fence/rules/parity gates, read actual summaries, capture real production UI at
  390px/1440px including backlog, independently review exact final SHA/security/concurrency/history/UI/results,
  fix must-fixes. Report all owner-requested fields and limitations; no integration.

current-contract-phase (supersedes execution authorization below; implementation remains blocked):
  Owner-direct "Completion Durability Contract", current session 2026-10-15. MODE CONTRACT DESIGN + OFFLINE PROOF.
  Base bb171a287ac67d76ae27634b5227bc24f66919de; audit 07ae51cf28b0aed41a2b5061fcc50dfd5baeb4d9.
  Allowed additions: TASK_018_COMPLETION_DURABILITY_CONTRACT.md and design/task-018/contract/ isolated proof
  fixtures/tests; append CHANGELOG/TEST_REPORT and record this phase only. Preserve all earlier work/mockups.
  Investigate exact all-store/fenced identity, duplicates/moves/boundary conflicts, independently protected
  resolution-only records versus item annotations, authenticated revision-aware idempotent writes/acks,
  released-client survival, reload/other-device recovery, failure/unknown handling and conditional Undo.
  Prove old replay retention, unchanged cutover freeze, resolution without historical rewrite, concurrency,
  account isolation, reload, no false completion, and malformed/unauthorized refusal with offline fixtures.
  No production implementation, deployed Firebase changes, live tasks, general task store/event framework,
  UI redesign, integration, push or deployment. Independent final technical review required.
  Deliver recommended contract, stable identity/storage/write-ack/compatibility/Undo/rules impact/minimal files,
  proof results/residual risks/review/readiness. STOP at OWNER APPROVAL GATE, not automatic implementation.

contract-delivery:
  TASK_018_COMPLETION_DURABILITY_CONTRACT.md recommends independent resolution-only sibling records plus a
  dedicated authenticated backend room-ETag CAS, retaining original sources and durable per-task op receipts.
  This requires explicit owner approval of a privileged-domain architecture exception, NOT a fallback in the
  existing Action API. Typed original identity; all-store/fence proof; conservative move/duplicate/generation/
  boundary conflicts; conditional Undo; old-client survival; size/priority/contention/unknown limits documented.
  46 isolated checks pass (35 deterministic, 11 real local RTDB emulator/SDK); 99 existing model tests pass.
  No production functionality/rules/sync changes. New proposal remains unapproved; TASK-018 implementation
  stays blocked. Independent review requested for exact local contract checkpoint; stop at owner approval gate.

implementation-phase (supersedes design-only execution restrictions below; historical records retained):
  Owner-direct "TASK-018 - Implement Approved Refined A", current session 2026-10-15.
  Visual direction approved at 26e24b46214cf6ae12828d5bd8389171a5644b28. Fetch and verify current origin/main.
  Goal: real historical completion with the approved compact rows, five-task preview, searchable View all,
  anchored More/Done earlier, temporary feedback, 44px targets, full-title access and keyboard/mobile support.
  Preserve original plan date/outcome separately from reported actual completion date; no fabricated time,
  old-day completion or streak credit; no second task store. Audit Plan Authority, Firebase rules,
  reconciliation, sync and old-client compatibility BEFORE persistence implementation. Require account-bound
  revision-aware writes, confirmed durability, recoverable failures/unknown results and conditional Undo.
  STOP and report a specific blocker if protected data-model changes cannot be proven safe; no decorative check
  or hidden Move-to-today substitute. No live cleanup/deletion, unrelated changes, merge, push or deployment.
  If gate passes: declare exact production files here, implement the complete slice, test today/earlier/Undo/
  conflict/search/titles/account-switch/two-client/failure/unknown/history/old-client and TASK-014/015/017,
  capture actual production 390px/1440px UI including backlog, run repository verification and independent
  review on exact candidate. Target REVIEW-READY ONLY; if blocked, report skipped implementation deliverables.

implementation-safety-gate:
  BLOCKED before production changes. Current and released cf43080 whole-item merges erase a proposed resolution
  when a newer offline pre-resolution edit arrives; ordinary calendar rules accept that overwrite. Ordinary
  plans/operationalPlans history rejects all writes after calendar activation although it remains in Unfinished.
  New-client CAS alone fixes neither gap. Need a reviewed all-store, stable-identity retention/transition and
  post-cutover exception contract, including old-writer policy, before persistence can be proven safe.
  Historical subscriptions and exact acknowledgement/conditional Undo also require protected sync changes.
  See TASK_018_IMPLEMENTATION_SAFETY_GATE.md and design/task-018/audit-completion-safety.mjs (18 offline observations,
  14 released-fixture hashes verified). Existing six-file baseline: 116 tests pass; rules generation/parity pass.
  No production checkbox/completion/Undo was implemented. Full implementation tests/screenshots and production
  independent review are unavailable; independent review of the exact safety-audit checkpoint is requested.

context:
  Owner-direct visual-first design instructions supplied in Pasted text.txt in this session, 2026-10-15,
  supersede the earlier implementation sequence. Base bb171a287ac67d76ae27634b5227bc24f66919de.
  Worktree task-018; preserve prior proposal files and uncommitted edits. TASK-017 failed real-use UX acceptance.
  MODE DESIGN ONLY. Owner now directs refinement of Option A only; production approval remains pending.
  The earlier 64px proposal remains an unapproved exploration, not a constraint.

objective:
  Produce three distinct, polished standalone alternatives for Unfinished in the context of My Day,
  using 22 realistic mock tasks; compare measurable UX and technical feasibility before owner visual selection.

sequence:
  1. Inspect current My Day/full-page screenshots, TASK-017 source, existing proposal/edits, tokens and constraints.
  2. Research Todoist, Things 3 and Linear from actual accessible references; distinguish observations from assumptions.
  3. Create A minimal checkbox list, B efficient grouped manager, C triage inbox; no predetermined row height.
  4. Render all options, measure real footprints, compare UX and assess protected persistence separately.
  5. Deliver visual evidence and a recommendation; stop for owner visual selection, never auto-select or implement.

acceptance:
  - Three meaningfully different interaction/information architectures, cohesive with existing ChronaSense dark UI.
  - Each demonstrates mock completion today/earlier, anchored More open/close, move/reschedule, dismissal,
    feedback/Undo concept, long titles, 22 realistic tasks, empty/error states; no real persistence claim.
  - Readable text/subtle available dates, accessible touch and keyboard controls, no horizontal overflow,
    duplicated titles, repeated oversized actions, full-width More panel or unnecessary instructional paragraphs.
  - Each has 390x844 default/menu/date and 1440x900 default/menu captures, plus surrounding My Day context.
  - One visual comparison page/contact sheet, local paths/opening instructions and measurable criteria:
    five-row/section footprint, taps, finding effort, density, clarity, mobile/desktop, accessibility and complexity.
  - Separate feasibility assessment covers completion truth, Firebase/rules, sync/concurrency, account isolation,
    old clients, Plan Authority, Undo and TASK-016; identify blockers without implementing any of them.

constraints:
  - Local design artifacts/mock JavaScript/documentation/screenshots and design-only commits are authorized.
  - No production UI, Plan Authority/sync, schema/rules changes, real-data mutation, merge, push or deployment.
  - No automatic design selection. Recommendation is not approval. Delete requires separate data-model approval.
  - Preserve existing local work; earlier 64px proposal is unapproved. Do not run complete production regressions for mocks.

verification:
  - Real browser render and inspect every option and required state at requested sizes; focused mock interaction,
    keyboard/touch/overflow checks and measured dimensions, no live network/storage connections.
  - Confirm production files unchanged and prior local proposal bytes preserved. Deliver requested design fields,
    recommendation/tradeoffs, OWNER_APPROVAL PENDING; stop at design delivery.

initial-design-delivery:
  Three standalone alternatives and comparison page delivered in design/task-018/. Owner visual selection pending.
  A is recommended only, not selected/approved. Earlier 64px exploration remains unapproved and preserved byte-for-byte.
  Real browser evidence at 390x844 and 1440x900: all requested default/menu/date and My Day context images,
  empty/error/success/Undo/long-title states, C selection concept and measured footprints. Focused mock checks:
  182 assertions pass, 0 browser exceptions/external requests; comparison loads all 7 visual states without overflow.
  Production completion/Undo remains blocked on a separately reviewed persistence/concurrency/compatibility contract;
  see design/task-018/FEASIBILITY.md. No production UI, Plan Authority, sync, schema/rules, www or live-data changes.
  No full production regression suite (explicit owner instruction), merge, push or deployment.
  Status review is a design-only handoff. Do not resume production implementation without separate owner authorization.

current-refinement:
  Owner-direct "Refine Option A Only" in this session, 2026-10-15, authorizes visual prototype changes only.
  Keep original A/B/C study and prior uncommitted work; create A-refined.html / A-refined.css / A-refined.js,
  capture-A-refined.mjs and A-REFINEMENT.md under design/task-018; link the refinement from comparison/README.
  Replace pagination with five-item preview + View all opening a bounded searchable backlog without permanent
  search/grouping in My Day. Checkbox means Complete today; Done earlier stays in compact anchored More.
  Use a small temporary Undo notice; preserve long-title access and touch targets. Show complete My Day at
  390px/1440px, preview, full backlog, More and date states; measure footprint and interaction counts.
  Mock-only interactions, no production/persistence/Firebase/planning changes; no merge/push/deploy.
  Focused browser design checks only, then stop at design evidence with production approval pending.

refinement-delivery:
  Refined A is available at design/task-018/A-refined.html; complete screenshot gallery and measurements at
  A-refinement-evidence.html / A-REFINEMENT.md. Both requested widths captured in complete mock My Day context.
  Five-task preview + View all; bounded searchable 22-item backlog; More/Done earlier; temporary Undo notification.
  Measured section 367px mobile / 348px desktop; notification 46px; 62 focused mock assertions pass, no browser
  exceptions/external requests/storage writes/overflow. Original A/B/C assets and old uncommitted proposal preserved.
  Design-only handoff. No production/persistence/Firebase/planning changes, merge, push or deployment.
  Production approval remains pending; stop after this visual evidence.

---

### TASK-016 - Brain Dump Promotion and Synchronization Reliability
status: done
owner: claude
source: owner-direct (preparation + planning authorization only, 2026-10-21)
priority: P1
depends-on: TASK-015 (approved), TASK-018 (done)

NOT IMPLEMENTATION AUTHORIZED. This entry is the planned design handoff only. Do not branch, implement,
merge, deploy or touch production data for it. It moves to `codex` only on a separate owner GO.

context:
  TASK-015 shipped the My Day Brain Dump planning tray and documented, in TASK_015_HANDOFF.md, a
  pre-existing stuck-claim defect in the protected sync layer: same-browser two-tab stress sometimes left a
  capture `triaged` with an outstanding `promotionClaim` even though its plan item already existed. Manual
  reconciliation fixed it; ordinary reload did not reliably trigger it. The handoff's suspected cause was a
  cross-tab localStorage lost update, explicitly recorded as a hypothesis, NOT proven.

audit-finding (confirmed on main 57754a3, 2026-10-21):
  The defect REMAINS. Root cause is TRIGGER-SIDE, and the localStorage lost-update hypothesis is NOT the
  cause of the non-recovery. Bisected with a deterministic offline reproduction (2/2):
  1. The finishing logic is healthy. reconcilePromotionClaim(), invoked directly on the exact stuck record,
     returns ok:true, settles the capture to `promoted` and yields exactly one correctly-attributed plan
     item `bdp1|<id>`. Nothing is wrong with reconciliation itself.
  2. Nothing invokes it. brain-dump-repository.js mergeRemote() gates its `changed` flag on
     `JSON.stringify(local) !== JSON.stringify(merged)`, and brain-dump-sync.js fires onRemoteChange ONLY
     when `changed`. Once the stuck record is identical locally and remotely — which is exactly the
     post-reload steady state the handoff observed — the initial listener delivery, a replayed whole-subtree
     snapshot and a reconnect pushAllLocal() ALL produce zero onRemoteChange, so the listener-driven
     reconciler is never called. Measured: 0 onRemoteChange calls across all three.
  3. The only remaining trigger is the single bind-time sweep (settleAllOutstandingClaims), dispatched as
     `globalThis.refreshBrainDumpSurfaces?.()` one microtask after attach(). It fires once per bind with no
     retry, and silently no-ops through that optional chaining if brain-dump-ui.js has not evaluated yet.
     index.html loads storage.js as a classic script (line 1782) ahead of the deferred brain-dump modules
     (1814-1815), and brain-dump-sync.js's own bottom block can call attach() before brain-dump-ui.js
     evaluates. Reload recovery therefore depends on winning a module-evaluation race — precisely
     "ordinary reload did not RELIABLY trigger it". (Mechanism 3 is code-grounded, not separately executed.)

secondary-findings:
  - Tray in-flight guard (TASK-015 reviewer S3) is still effectively absent. trayPlace(), doToday() and
    toggleSchedule() all check `pendingPromotionIds.has(id)`, but that set is only populated in
    reportPromotionOutcome() AFTER the await resolves with reason 'pending' (brain-dump-ui.js:336). During
    the in-flight window the set is empty, so Today-then-Tomorrow before the first claim settles passes
    both guards. No duplicate plan item results (the differing intent is correctly refused), but the user
    is told "This item is already being added to your plan on another device." on their own single device.
  - pendingPromotionIds is a module-level Set, so it is per-tab only; cross-tab taps get no guard at all.
  - Misleading 'already-claimed' copy (brain-dump-ui.js:369 and :558) names "another device" for what is
    frequently the same device or tab.

objective:
  Make a settled promotion always leave Triaged, and an unsettled one always recoverable automatically,
  without adding a second task store, sync engine or backend. Fix the existing triggers.

deliverables (planning phase, all docs-only):
  - [ ] Current-system audit + reproducible root-cause analysis (above; expand into the design doc).
  - [ ] Bounded implementation design naming exact affected files.
  - [ ] Deterministic concurrency + recovery test matrix.
  - [ ] Real Firebase emulator + browser acceptance plan.
  - [ ] Risk and rollback assessment.
  - [ ] Independent-review requirements.
  - [ ] GO / NO-GO recommendation for implementation.

required-solution-properties (acceptance criteria for the eventual implementation):
  - [ ] Captures never silently disappear.
  - [ ] A successful promotion produces exactly one correctly attributed plan item.
  - [ ] A settled promotion never remains indefinitely stuck in Triaged.
  - [ ] An unresolved outcome is never reported as success or failure.
  - [ ] Reconciliation resumes the ORIGINAL authoritative claim and destination, never a competing action.
  - [ ] No duplicate items, historical rewrites, cross-account leaks or lost captures.
  - [ ] Recovery runs on appropriate lifecycle events, with no unbounded polling or listener loop.
  - [ ] In-flight actions cannot be accidentally duplicated.
  - [ ] User-facing status is understandable and actionable.

constraints:
  - Red-zone: Brain Dump sync, promotion claims and Plan Authority persistence. Hard Rule 9 applies —
    never lose logged time or a capture. Any implementation lands at `approved`, never auto-merged.
  - Prefer repairing existing mechanisms over introducing new infrastructure.
  - Read CODEMAP.md first; never read index.html in full.

see: docs/TASK_016_PROMOTION_RELIABILITY_DESIGN.md

### TASK-022 - Fix Firebase nudge permission-denied loop
status: blocked
owner: codex
source: owner-direct
priority: P1
depends-on: none
files: storage.js (startSync incoming nudges and nudge receipt state only), scripts/firebase-rules-builder.mjs (nudges only), firebase.rules.json (generated), nudge-listener.test.js (new), nudge-test-support.js (new), nudge-rules-emulator.test.js (new), firebase-rules.test.js (nudge assertions only), package.json (test wiring only), npm-test-wiring.test.js (emulator registration only), index.html (governed release generation only), personal-day-boundary-web-runtime.test.js (retired generation only), tests/calendar-native-plan-identity.spec.js (release-token expectation only), www/ (generated mirror), TASK_022_HANDOFF.md (new), CHANGELOG.md, TEST_REPORT.md

context:
  Owner's current-session instruction, 2026-10-23 America/Phoenix: "OWNER-DIRECT — ChronaSense P1:
  Fix Firebase nudge permission-denied loop" authorizes local implementation, verification and independent
  review only. Base is recorded origin/main 1f171a29b55819c7b96872234a1b095d1e80d48c; network refresh
  is unavailable in the sandbox. Preserve all existing checkouts and TASK-020 release hold.

objective:
  Stop failed recipient-delete replays and duplicate nudge notifications while preserving delivery,
  account isolation, time logs and planning; prepare an individually scoped recipient-delete rules candidate.

acceptance:
  - Deterministically reproduce denied-delete child_added replay; prove bounded operations after the fix.
  - Deduplicate writes/toasts across listener reattachment and A/B/A account switches; reject stale callbacks.
  - Fresh new nudge IDs continue to notify; stale/malformed nudges do not notify; failures remain observable.
  - Recipient may delete only an individual nudge in their own inbox, never create/modify inbox content.
  - Emulator proves owner/partner/stranger/unauthenticated/action-token, parent/root and multipath boundaries.
  - Existing partner delivery permissions, logs, planning and all unrelated rules remain unchanged.
  - Generated rules/runtime mirror match; repository tests, self-review, QA and independent review recorded.

constraints:
  - Local candidate only. No Firebase deployment, merge, publication, production data access, GitHub security
    changes, AI Dev OS restart, dispatcher/Run-Merge or installed-HUD action.
  - Never weaken parent/root permissions or merely suppress console output; no unrelated refactoring.
  - Stop on an unresolved security/architecture conflict or failed verification; report skipped work.
  - Independent reviewer reports separately; implementer sets review only, never done/approved or self-approval.

verification:
  - Node deterministic listener tests and real Firebase SDK/emulator replay plus authorization matrix.
  - npm test; npm run test:smoke; npm run test:fence; npm run lint.
  - npm run check:firebase-rules; npm run check:www-parity; git diff --check; scope/rules preservation audit.
  - Independent review of exact local code candidate and evidence; stop at reviewed release candidate.

blocker:
  Nudge implementation and authorization checks pass, but mandatory browser QA remains unresolved.
  First full run: 967 expected / 3 unexpected failures (one stale release-token test fixed).
  Three focused repeats: 8/9 pass; the editor keeps endTime 03:00 after a Save click while the
  editor remains open and timeline stays at 01:00. Cause unproven, not confirmed data loss.
  Untouched 1f171a2 baseline passes 10/10 editor repetitions, so baseline flakiness is not established.
  Final full run: 969 expected / 1 unexpected failure, Unfinished 390px boundingBox() null.
  Independent reviewer finds no nudge implementation must-fix but recommends BLOCKED under QA.md.
  No planning/layout repair is authorized by this bounded task. Preserve local uncommitted candidate;
  resolve or explicitly rescope these verification blockers before review-ready/commit/release claims.
  See TASK_022_HANDOFF.md and private release-verification/task-022/ evidence in the original workspace.

### TASK-023 - TASK-022 browser QA unblock
status: review
owner: codex
source: owner-direct
priority: P1
depends-on: none
files: tests/calendar-native-plan-identity.spec.js (editor interaction verification only), tests/unfinished-ux.spec.js (layout sampling verification only), planning-continuity-ui.js (only a proven minimal editor/layout correction if needed), index.html (governed token only if runtime changes), personal-day-boundary-web-runtime.test.js (generation only if required), www/ (generated mirror only if runtime changes), TASK_023_HANDOFF.md (new), CHANGELOG.md, TEST_REPORT.md

carried-forward-inputs: storage.js, www/storage.js, scripts/firebase-rules-builder.mjs, firebase.rules.json, firebase-rules.test.js, nudge-listener.test.js, nudge-test-support.js, nudge-rules-emulator.test.js, package.json, npm-test-wiring.test.js, TASK_022_HANDOFF.md (exact reviewed TASK-022 input bytes; no new edits authorized or made)

context:
  Owner's current-session "OWNER-DIRECT — ChronaSense TASK-022 QA Unblock", 2026-10-23 America/Phoenix,
  authorizes one bounded local investigation/repair and independent review. Preserve the complete original
  uncommitted task-022 worktree/evidence. Its exact 18-file overlay (manifest SHA256
  80aed9542b2f631b3a123d6069bba169232342ebde33340889175c49a8088d94) is copied byte-for-byte onto
  separate task-023 at base 1f171a29b55819c7b96872234a1b095d1e80d48c; no merged-task dependency is claimed.
  Immutable comparison baseline is that same base. Reuse valid TASK-022 tests/traces rather than repeat discovery.
  New test temp/evidence lives at D:/ChronaSense-local-qa/task-023 due C: disk pressure; existing evidence unchanged.

objective:
  Explain and minimally resolve the editor Save and Unfinished 390px browser QA failures without weakening
  assertions or changing planning/time-tracking semantics; determine whether TASK-022 can advance locally.

acceptance:
  - Reproduce both failures independently; compare exact candidate and untouched base under matched environment,
    worker count, trace setting and test conditions. Classify each with evidence, not assumed flakiness.
  - Make only a justified minimal application or test-harness correction, preserving all behavior/assertion intent.
  - Preserve TASK-022 nudge code/rules and original worktree/evidence; record before/after bindings and results.
  - Focused tests, affected regressions, full browser QA, npm test and applicable Firebase fence/parity/lint pass;
    disclose every skip/failure/environment limit. Do not replace unexplained failures with later green runs.
  - Obtain independent review on exact final candidate; report root causes, exact delta, PASS/FAIL/UNVERIFIED,
    and whether TASK-022 may advance to release preparation (not publication authority).

constraints:
  - Stop if repair requires broader architecture/data-integrity changes; no sync/schema/plan persistence redesign.
  - No push, merge, deployment, production Firebase/data, GitHub security or AI Dev OS modifications/actions.
  - No assertion weakening, forced-green retry masking or unrelated cleanup; preserve historical evidence.
  - Original TASK-022 status/worktree remain unchanged; this isolated task records the superseding QA result.

verification:
  - Reuse retained failed traces, instrument only disposable test probes, paired original/candidate reproduction.
  - Before/after focused repeats under the same conditions plus deterministic regression for proven cause.
  - Affected full specs, npm test, full Playwright browser suite, Firebase fence as applicable, lint/parity/scope.
  - SELF_REVIEW.md and QA.md; independent exact-file review; local-only handoff with explicit release hold.

### TASK-024 - TASK-022/023 local release preparation
status: review
owner: codex
source: owner-direct
priority: P1
depends-on: none
files: TASKS.md (TASK-024 entry/status only), TASK_024_HANDOFF.md (new), CHANGELOG.md (append), TEST_REPORT.md (append)
carried-forward-inputs: exact 22-file reviewed combined TASK-022/023 candidate; runtime, rules, tests, package and generated artifacts unchanged

context:
  Owner's current-session "OWNER-DIRECT — ChronaSense TASK-022/023 Local Release Preparation",
  2026-10-24 America/Phoenix, authorizes local verification/preparation and one local commit only.
  Input manifest SHA256 787cc36936a6c8569714f3f96f141b165719f11022527fd60a98ef1b97722186;
  independent assessment SHA256 13c17920a812fcf1c8544e0e7c238c86f4314fbb059b8cb9174a649ab95b100d.
  Fresh GitHub main comparison is identical to reviewed base 1f171a29b55819c7b96872234a1b095d1e80d48c.
  Original task-022/task-023 worktrees and private evidence are preserved inputs, not merged dependencies.
  Prepare on isolated local branch task-024; publication remains held.

objective:
  Prepare one clean local release commit containing the nudge fix and QA corrections, with exact
  reviewed/staged/commit binding, complete test results/limits, rollback baseline and review references.

acceptance:
  - Verify all 22 input hashes and independent assessment, live GitHub main, branch ancestry and scope.
  - Preserve original TASK-022 worktree and all private evidence; stop on unexpected drift/files/content.
  - Generated Firebase rules and runtime mirror match sources; exclude private logs, credentials,
    temporary dependencies, evidence and unrelated changes.
  - Record complete retained tests, fresh validation, limits, rollback baseline and independent review.
  - Verify exact staged diff before one LOCAL commit; verify resulting tree, file list and clean worktree.
  - Report SHA, validation status and remaining blockers; stop after local release preparation.

constraints:
  - No implementation changes, assertions weakened, reconciliation or broader task chaining.
  - No push, PR creation, merge, Pages/Firebase deployment, production data, GitHub permissions or AI Dev OS action.
  - Publication requires separate owner GO; historical runner trust boundary remains unresolved.
  - Original reviewed input/status/history preserved; only new administrative preparation records differ.

verification:
  - Manifest/assessment hashes; original non-junction preservation inventories; live GitHub compare receipts.
  - Fresh rules-generation/runtime-mirror, whitespace, secret and deterministic scope checks.
  - Reuse unchanged-code suites; SELF_REVIEW.md/applicable QA.md; exact staged and committed tree binding.

### TASK-025 - Post-release entry validation reliability
status: review
owner: codex
source: owner-direct
priority: P1
depends-on: none
files: storage.js (validateEntry, local-account load and entry sync only if minimal correction justified), index.html (scoped entry producers only if proven minimal correction, governed generation), entry-validation.test.js (new), tests/entry-validation.spec.js (new), package.json (test wiring), personal-day-boundary-web-runtime.test.js (generation if runtime changes), tests/calendar-native-plan-identity.spec.js (generation if required), www/ (generated mirror only), TASK_025_HANDOFF.md (new), CHANGELOG.md (append), TEST_REPORT.md (append)

context:
  Owner's current-session "ChronaSense — Post-Release Entry Validation Investigation",
  2026-10-24 America/Phoenix, directly authorizes separate local reliability investigation,
  exact isolated reproduction, minimal evidence-based correction, regression tests and independent review.
  Warnings are [validateEntry] blockIntervalMin < 1 and id invalid. Source documents legitimate
  scheduled-template string IDs. Production records have not been supplied or accessed.
  Isolated branch task-025 at current GitHub main e7d8b87bb0059b1c08351a9f9dc24bc5adebb9b8,
  freshly verified identical. TASK-022/023/024 worktrees and private evidence remain preserved.

objective:
  Classify warning causes and affected record types, reproduce repetition and determine whether
  unnecessary sync/writes occur; correct only proven narrow validation/producer/revalidation defects.

acceptance:
  - Trace validateEntry, account-local loading, entry synchronization and all relevant producers.
  - Reproduce exact warnings with isolated synthetic fixtures and count validation, sync and writes.
  - Distinguish false positives/legitimate IDs, malformed history, duration errors and unchanged-record
    repetition; do not claim production record-specific causes without actual evidence.
  - Preserve IDs, durations, historical records, time accuracy, account isolation/cross-device conflict
    resolution and all existing data-integrity hard rules; no silent migration or fabricated duration.
  - Make only justified minimal corrections; never merely mute warnings or weaken malformed-entry checks.
  - Add regression coverage; relevant Node/browser/fence/parity/lint checks, SELF_REVIEW.md/applicable QA;
    independent exact-candidate review and evidence with confirmed causes, results, limits and risks.

constraints:
  - Local only: no production database changes/access/cleanup, GitHub push/merge, Pages deployment,
    Firebase rules/auth/security changes or AI Dev OS merge automation.
  - No unrelated refactor, entry schema redesign, lossy normalization or changes to stored history.
  - Stop for broader architecture/data-integrity changes or unresolved verification failure.
  - Preserve prior candidates/evidence; no protected planning/docs/REVIEW.md edits.

verification:
  - Actual source-block Node VM and isolated mocked browser account/sync/producer fixtures.
  - Before/after warning counts and final byte/state/write equality/convergence checks.
  - npm test; focused and full browser QA; Firebase fence as applicable; lint, generation/mirror and scope.
  - Independent review, explicit unknowns/production acceptance limits; local reviewed handoff only.

### TASK-026 - TASK-025 follow-up: zero-minute entries at their creation source
status: approved
owner: codex
source: owner-direct
priority: P1
depends-on: TASK-025 (reviewed candidate, carried byte-identical as local baseline commit 828b289)
files: index.html (endBreak, saveRetroEntry, quickRetroLog only; governed generation), entry-validation.test.js (invert the two TASK-025 producer-characterization tests only; add regressions), personal-day-boundary-web-runtime.test.js and tests/calendar-native-plan-identity.spec.js (generation token only), www/ (generated mirror only), TASK_026_HANDOFF.md (new), CHANGELOG.md (append), TEST_REPORT.md (append)

context:
  Owner's current-session "ChronaSense — TASK-025 Follow-up: Zero-Minute Entries", 2026-10-24
  America/Phoenix. TASK-025 passed independent review and is preserved unchanged (manifest
  ea1595ae..., all 13 hashes verified before the baseline commit). TASK-025 confirmed endBreak()
  can store a 5.4-second break as blockIntervalMin 0 and quickRetroLog() 23:00-00:00 can store an
  empty next-day fragment. Reuse that evidence; do not repeat the investigation.

objective:
  Establish the entry-duration contract, stop invalid new zero-minute records at their producers
  without discarding legitimate time, and determine whether unchanged-history revalidation is
  producing unnecessary warnings.

acceptance:
  - Contract distinguishes empty records (ts <= tsStart; never created) from legitimate positive
    sub-minute activity (kept, exact timestamps, blockIntervalMin >= 1).
  - endBreak, saveRetroEntry and quickRetroLog never create blockIntervalMin < 1 or empty records;
    a block ending exactly at midnight is one record on its start date.
  - Validator and its warnings unchanged; historical entries, IDs, timestamps, totals and sync
    conflict resolution unchanged; no migration.
  - Repeated-validation determination recorded with evidence; changes only if justified and in scope.
  - Focused regressions; npm test, lint, generation/mirror, full browser QA; independent review.
  - The four owner duration records are reported as attributable or not, never guessed.

constraints:
  - Local only: no production data access/changes, historical migration, push, merge, Firebase
    rules change or deployment.
  - TASK-025 runtime/test content preserved except the two characterization tests that assert the
    defect this task removes.
  - No unrelated refactor; stop for conflict-resolution or other red-zone policy changes.

resolved:
  The blocker was resolved by TASK-027 (test-harness causes). The combined candidate passed full browser QA at 972/972
  with 4 and 2 workers. Red zone: held for the owner's merge.

verification:
  - Before/after actual-source Node VM regressions; npm test; npm run lint; generation/mirror parity;
    full browser QA; scope audit against baseline 828b289; independent exact-candidate review.

### TASK-027 - Browser QA stability for the TASK-026 release gate
status: approved
owner: codex
source: owner-direct
priority: P1
depends-on: TASK-026 (candidate carried byte-identical as local baseline commit a056713)
files: tests/brain-dump-plan-tray.spec.js, tests/normal-tracking-hud.spec.js (test harness only), TASK_027_HANDOFF.md (new), CHANGELOG.md (append), TEST_REPORT.md (append)

context:
  Owner's current-session "OWNER-DIRECT — ChronaSense TASK-027: Browser QA Stability", 2026-10-24
  America/Phoenix. Owner declined release exceptions. brain-dump-plan-tray.spec.js:315 (C8 two-tab
  convergence) and normal-tracking-hud.spec.js:287 (Focus break -> HUD) fail intermittently on the
  TASK-025 baseline and the TASK-026 candidate (TASK-026 A/B evidence in release-verification/task-026).

objective:
  Find each exact race. Correct test synchronization without weakening assertions, or stop and report
  an application defect for separate approval.

acceptance:
  - Original failures reproduced before correction; cause shown with evidence (test sync vs app defect).
  - C8 still asserts both tabs reach the correct authoritative state; HUD assertions are not weakened.
  - No arbitrary sleeps, retries, skips or weaker expectations; HUD functionality unchanged.
  - Focused repeated runs under the previously failing worker configurations; full browser suite;
    other affected gates; independent review of the combined exact candidate.

constraints:
  - Local only: no push, merge, deployment, Firebase change or unattended production action.
  - TASK-025/026 implementation unchanged; no entry, Firebase record, duration or sync-semantics change.
  - Application defect or architectural change needed -> stop and report; do not fix here.
  - TASK-026 is not marked approved until mandatory gates and independent review pass.

verification:
  - Before/after focused repeats (workers 4 and 2); full browser suite; npm test if affected;
    scope audit against a056713; independent review.

### TASK-029 - Two-user authentication for the conversational MCP bridge
status: done
owner: claude (owner explicitly asked Claude to implement)
source: owner-direct
priority: P2
depends-on: none
files: workers/chronasense-conversational-bridge/{src/index.js, src/mcp.js, scripts/deploy.mjs, deploy-vars.example.json, README.md, test/*}, functions/{src/identity.js, src/action-api.js, index.js, README.md, test/*}, CHANGELOG.md (append), TEST_REPORT.md (append)

context:
  Owner's current-session instruction "Implement two-user authentication support for the existing
  ChronaSense conversational MCP bridge", 2026-10-25. Users: the owner and the owner's wife, each with a
  separate ChronaSense account. Today the Worker binds /authorize and every MCP call to one configured
  Access subject, and the backend maps that one subject to one Firebase UID (functions/src/identity.js).
  Cloudflare Managed OAuth stays OFF; the Worker's OAuth server, URLs, scopes and owner integration stay.

objective:
  Replace the single-owner checks with an explicit, fail-closed two-user allowlist (Worker) and an
  explicit allowlisted subject -> Firebase UID map (backend), so each verified identity reaches only its
  own room.

acceptance:
  - Deployed configuration and source alignment verified first, without exposing secrets.
  - Worker: the same verified Access subject is bound through /authorize, the grant (userId + props) and
    every MCP tool call; unknown subjects and token/props subject mismatches are refused.
  - Backend: signed subject -> exact allowlisted UID -> room uid_<uid>; malformed, partial or colliding
    identity config refuses every call.
  - HMAC, Access JWT signature/issuer/audience, resource binding, scopes, expiry and idempotency unchanged.
  - Tests: A->A and B->B allowed; A->B, B->A, unknown subject, mismatched token subject, expired
    credentials and invalid identity config denied; existing owner flows still pass.
  - No credentials, raw tokens, subjects, UIDs or schedule data logged.
  - Independent review; evidence, risks, deployment and rollback plans documented.

constraints:
  - Stage a review-ready branch only: no merge, deploy, production config change, Cloudflare Access
    policy change, or authorization of the second user without explicit owner approval.
  - Never invent identifiers or map users by email alone; stop if the identity mapping cannot be
    verified safely.
  - Red zone (auth): approved gate, held for the human.

verification:
  - npm test in workers/chronasense-conversational-bridge and functions; npm run check:bundle;
    deploy-script plan with fixture vars; independent review.

closure (2026-10-27, owner-directed):
  - Merged f6f18a5. Rolled out by gate: backend chronasenseactionapi-00009-son and Worker
    d1dc8053-1b90-4066-8c5a-0588799a1d57, both with the second-user mapping. Evidence in TEST_REPORT.md
    and TASK_029_HANDOFF.md.
  - G6 acceptance PASS:
    - Her Access identity matches the configured subject; her ChatGPT OAuth connection works; her
      get_brain_dump returns only her captures.
    - The owner's get_today and get_brain_dump are unchanged. No cross-account data was observed.
    - G6.6: exactly 2 OAuth grants (1 owner, 1 second user); both mappings verified; production config
      unchanged.
  - Known issue, NOT resolved here: her get_today (and get_intelligence) returns CONFLICT
    malformed-commitments / malformed-entries. Her stored commitment and time-entry records fail the
    Action API's strict fail-closed validators, which the app's lenient reads tolerate. It is not a
    TASK-029 regression (the read path is unchanged) and is tracked as TASK-032. Her get_today does NOT
    work yet.

### TASK-032 - Second-account read compatibility for get_today
status: done
owner: claude
source: owner-direct
priority: P2
depends-on: TASK-029 (merged f6f18a5)
files: Fix 1 = commitments-model.js (+ generated functions/shared and www copies), commitments-model.test.js,
  functions/test/conversational-read.test.js, DECISIONS.md #40, CHANGELOG.md, TEST_REPORT.md, REVIEW.md. Fix 2 (data) is not
  approved.

context:
  Owner instruction, 2026-10-27: "Create a separate task titled 'Second-account read compatibility for
  get_today'". Since TASK-029, the second user's get_today and get_intelligence fail with 409 CONFLICT,
  reasons malformed-commitments and malformed-entries (functions/src/read-queries.js:17-28 and 56-101;
  validator functions/shared/commitments-model.js:276). The app's own list reads skip invalid records
  (commitments-model.js:417-421), so the records are invisible in the app. The owner's account is
  unaffected.

objective:
  Identify exactly which validator checks her stored commitment and time-entry records fail, then
  propose the smallest safe repair with backup, rollback and verification.

acceptance:
  - A read-only, counts-only diagnostic (owner-approved, subject to the permission prompt) reports
    affected record counts and failing validator names only.
  - Proposal: the smallest safe repair, with backup, rollback and verification steps.

constraints:
  - No personal record content printed, exported or retained. No record modified, deleted, normalized
    or migrated.
  - The strict fail-closed read behaviour is preserved. No elevated access beyond the approved
    diagnostic; stop if broader access is needed or no-content output cannot be guaranteed.
  - Any data repair or code deploy needs separate explicit owner approval.

verification:
  - Diagnostic output reviewed for content leakage (counts and check names only).
  - The proposal is reviewed before any repair approval is requested.

diagnosis (2026-10-27, owner-approved, read-only, counts only; nothing modified, exported or retained):
  - commitments: 2 records, 2 invalid. Both are live date-only commitments whose `time` key is ABSENT
    (Firebase RTDB cannot store null, so `time: null` is pruned on write). normalizeCommitment requires
    `time === null` (commitments-model.js:284 before the fix; :286 after). Both are fully valid once the pruned null is restored. This is
    a code defect, not bad data. The app's remote merge (mergeCommitmentRecords -> normalizeCommitment) drops
    the same records, which survive only through the creating device's local copy.
  - entries: 2032 records (2028 ids), 2 invalid, each a single record with no duplicate and no tombstone:
    1 exactly zero-length (tsStart === ts, blockIntervalMin 0) and 1 negative (tsStart > ts). The 4 duplicate
    numeric/e_ pairs are identical (no conflict).
  - Not diagnosed (outside the approved scope): coarseLifeEvidence and plan authority. Her get_today may expose
    further issues after these are fixed.
fix-1 (2026-10-27, owner approved: "APPROVE implementation of Fix 1: accept missing or null time only for date-only
  commitments. Preserve all other strict validation rules. Add regression tests, run the test suites, and obtain
  independent review. Stop before merge or deployment."):
  - acceptance: date-only with absent/undefined time normalizes to the identical null-time record; every other
    rule is unchanged (any date-only time value including '' refused; timed needs a valid time; startMs
    re-derived); fail-closed reads unchanged; sync LWW and tombstones hold across encodings; three copies identical.
  - result: implemented and independently reviewed (PASS-with-notes, notes addressed). Held (red-zone sync/validator);
    not merged, not deployed.
  - Her get_today STILL FAILS until Fix 2: 2 malformed time entries -> CONFLICT malformed-entries.
  - merged: main f6f18a5..77651c6 (fast-forward, owner-approved M1+M2); CI and Pages green.
  - deployed (Phase 4, owner-approved): chronasenseActionApi source-only from 77651c6 -> chronasenseactionapi-00010-vud
    (was 00009-son). Only the revision changed (env, secret version, service account, IAM, scaling by hash);
    unauthenticated /v1/query and /v1/command 401; 0 error logs. Worker d1dc8053 untouched.
  - owner canary PASS (2026-10-27, owner's ChatGPT connection): get_today (Oct 27 plan) and get_brain_dump (16
    captures), user-scoped, no data modified.
fix-2 (Phase 3, data): counts-only baseline after deploy: commitments 2/2 valid; entries 2 invalid (1 zero-length,
  1 negative), neither duplicated nor tombstoned.
  - repaired 2026-10-27 (second user explicitly approved deleting both, relayed by the owner): admin soft-delete of
    exactly those 2 records using the app's tombstone shape ({...record, deleted: true, newer updatedAt}), each an
    ETag-conditional PUT after re-verifying it against a private backup (outside the repo). Verified: 0 invalid active
    entries; count 2032 unchanged; tombstones otherwise identical to the backup; the other 2030 entries byte-identical;
    commitments 2/2 valid and unchanged. Counts-only diagnostic: 2028 valid, 4 deleted/missed markers, 0 invalid.
closure (2026-10-27):
  - Two-account acceptance PASS (owner-run, read-only): owner get_today (1 planned task) and get_brain_dump (16
    captures); second user get_today (3 planned tasks) and get_brain_dump (5 captures). All user-scoped; no
    cross-account data observed.
  - Final read-only production check PASS: Function 00010-vud with config identical to the post-deploy capture (IAM,
    secret version, env by hash); Worker d1dc8053 with 8 bindings matching the backend mapping; Access unchanged
    (/authorize only, Managed OAuth off, 2 emails); OAuth grants exactly 2 (one per user); unauthenticated calls 401.
  - Repair verification re-run PASS: 0 invalid active entries, 2032 records, other 2030 entries byte-identical,
    commitments 2/2 valid.
  - Not diagnosed and not needed: coarseLifeEvidence and plan authority (both read successfully in acceptance).
status-note: closed. The private backup of the 2 deleted records stays outside the repo.

### TASK-036 - Conversational task completion on legacy plan targets
status: done
owner: claude (owner asked for autonomous investigate/implement/test/review)
source: owner-direct
priority: P2
depends-on: TASK-032 (merged 77651c6, on main)
files: functions/src/{envelope.js, plan-mutation-action.js, plan-read.js, user-scoped-rtdb.js}, functions/test/*,
  workers/chronasense-conversational-bridge/{src/mcp.js, test/*}, docs/CHRONASENSE_ACTION_API_V1.md, DECISIONS.md #41,
  CHANGELOG.md, TEST_REPORT.md, REVIEW.md

context:
  Owner instruction, 2026-10-27 ("GOAL — Fix ChronaSense Task Completion Through ChatGPT"). The second user's ChatGPT
  read two tasks through get_today, but plan_set_completion refused the target get_today returned: her account never
  ran the calendar cutover (DECISIONS #29), so get_today routes her to the `legacy` store, while every TASK-012
  mutation accepts calendar targets only (DECISIONS #38; Worker schema `store: 'calendar'`, envelope
  `plan-store-unsupported`). Nothing was modified. The owner's account is calendar-activated and unaffected.

objective:
  plan_set_completion (only) accepts an exact legacy target { store: 'legacy', id: 'YYYY-MM-DD' } and completes or
  un-completes exactly that one existing item, with the same receipt, revision, idempotency and recovery guarantees
  as the calendar path.

acceptance:
  - Legacy completion and un-completion of an array item and of a legacy-fenced bdp1| item; same item id, date and
    target; every other item, the record's preparation and all other fields byte-identical.
  - Revision guard: a wrong/stale expectedRevision, an absent, deleted or inactive item, and an ended or
    calendar-superseded legacy day are refused; nothing is written.
  - Idempotent replay, crash/takeover recovery and Undo (completed:false) behave exactly as on calendar.
  - Calendar behaviour unchanged; plan_edit/plan_move/plan_delete/plan_create still refuse legacy (DOMAIN_LIMIT);
    operational still refused for every mutation.
  - User isolation unchanged: every read/write pinned to rooms/uid_<bound uid>/plans|planFences.
  - The written record converges in the app's own legacy merge (mergeDatePlans) to the completed item.
  - Regression tests for legacy and current (calendar) formats; functions + worker suites green; independent review.

constraints:
  - No migration, no rules change, no production data access or modification, no merge, no deploy.
  - Red zone (plan sync / mutation): approved gate, held for the human.
  - After deploy + explicit authorization only: the second user completes "Post remaining products" and
    "Make price menu"; "Pay apartment kuryente" stays unchanged.

verification:
  - npm test in functions and workers/chronasense-conversational-bridge; npm run check:bundle; independent review.

closure (2026-10-27, owner-directed documentation reconciliation in TASK-038's PR):
  - Merged cc016c6 (main). Backend chronasenseactionapi-00011-vup (G2) and Worker 4fbc58b6 (G4) deployed; owner
    calendar canary PASS (G3). Evidence in TEST_REPORT.md G2-G4, carried over unchanged from the task-036 branch.
  - Legacy acceptance: the owner stated (2026-10-27, TASK-038 goal) that legacy task completion and Undo were verified
    through ChatGPT. Owner-reported; which tasks and timestamps were not supplied and are not inferred here.
status-note: closed. The task-036 branch holds no other unmerged work and can be retired after this PR merges.

### TASK-038 - Conversational rescheduling on legacy plan targets
status: done
owner: claude (owner asked for autonomous assess/implement/test/review)
source: owner-direct
priority: P2
depends-on: TASK-036 (merged cc016c6, on main)
files: functions/src/{envelope.js, plan-mutation-action.js, user-scoped-rtdb.js}, functions/test/{plan-legacy-move.test.js,
  plan-domain-support.js, plan-legacy-completion.test.js, plan-mutation-anchors.test.js, user-scoped-rtdb.test.js},
  firebase-rules-emulator.test.js, workers/chronasense-conversational-bridge/{src/mcp.js, test/plan-mutation.test.js},
  docs/CHRONASENSE_ACTION_API_V1.md, DECISIONS.md #42, TASKS.md, CHANGELOG.md, TEST_REPORT.md, REVIEW.md

context:
  Owner instruction, 2026-10-27 ("GOAL — ChronaSense Legacy Task Rescheduling"): both users must be able to move
  tasks through ChatGPT; primary use "Move my unfinished tasks from today to tomorrow". Calendar plan_move exists
  (TASK-012); every legacy move was refused (DECISIONS #41 kept plan_move calendar-only).

objective:
  plan_move moves one existing legacy array item legacy -> legacy with the same receipt, revision, idempotency and
  recovery guarantees as the calendar path; several explicitly selected tasks move as one call each.

acceptance:
  - Same id live at the destination, source tombstone naming it, both records in one CAS; task text, time, duration,
    kind, done state and every other field kept; unrelated items, records, preparation byte-identical.
  - Replay idempotent; crash/lost response proven APPLIED, never moved twice; Undo = move back, no duplicate.
  - Stale/ambiguous, ended, cut-over, boundary-owned, mixed-store, retime, Brain Dump and recovered items refused with
    nothing written; Top 3 cap kept.
  - User isolation: every read/write pinned to rooms/uid_<bound uid>/plans; another account cannot read or move.
  - The app converges (mergeDatePlans + relocation projection show each id on one day).
  - Real RTDB emulator tests for cross-date writes, rules, races, cutover and isolation; functions + worker suites green;
    independent review.

constraints:
  - No migration, no rules change, no client change, no production data access, no merge, no deploy.
  - Red zone (plan sync / mutation): approved gate, held for the human.

verification:
  - npm test (root, functions, worker); npm run test:fence; npm run check:bundle; independent review.

release (owner-approved gates):
  - Merged PR #17 -> main ce24092 (2026-10-28). Backend chronasenseactionapi-00012-rug (G2) and Worker f8630fd7 (G3)
    deployed 2026-10-28; evidence in TEST_REPORT.md.
closure (2026-10-29, owner-approved):
  - Owner revised acceptance (2026-10-28): move unfinished tasks today -> tomorrow with no duplicate, missing task or
    sync problem; Undo is optional (kept, not expanded, not exercised for closure).
  - G4 calendar PASS: one ChatGPT task moved cal1:2026-10-28 -> cal1:2026-10-29; one copy in Firebase. The second row the
    app showed was the owner's 48 h Daily View projecting 10-29 into the 10-28 view (owner-confirmed; no defect, no fix).
  - G4 legacy PASS: one new second-account task moved 2026-10-29 -> 2026-10-30; one tombstone, one live copy, content
    and schedule preserved, nothing else written (read-only Firebase check). Carried-over tasks stay non-movable.
  - Production after G4: backend 00012-rug and Worker f8630fd7 unchanged; 2 OAuth grants (owner's re-issued by its
    connector reconnect).
status-note: closed. The task-038 branch holds no other unmerged work and can be retired.

### TASK-039 - Final local release safety closure
status: blocked
owner: codex
source: owner-direct
priority: P1
depends-on: none
files: exact PR20 ce24092..122d383 approved imports, preserving a9e22af main OAuth/current-main paths; CHANGELOG.md/TEST_REPORT.md append-only conflict resolution; this new TASK-039 entry only; release-safety/ local reconciliation/proof scripts and tests; review-artifacts/task-039-final-local-safety/; TASK_039_FINAL_LOCAL_SAFETY.md. Test-only rule variants allowed; canonical generated rules/builder unchanged unless a safe approved-scope guard is proven.

context:
  BLOCKER: source reconciliation succeeds, but unchanged direct-owner RTDB plan replacements do
  not encode edit intent/before-image. Actual current PlanAuthority description revert and an old
  stale freshly stamped merge produce identical uid/path/data/newData. A deterministic rule cannot
  reject one while allowing the other. Preparation-presence subset passes current/old/offline controls
  but admits metadata replacement/day-deletion bypass; description freeze blocks supported edits
  and is bypassed by array reindexing; entry timestamp monotonicity admits freshly stamped stale data.
  Canonical rules remain exact approved PR20. STOP6 honored; no gateway/redesign or further integration.
  Local source candidate retains413 PR20 imports and all a9e22af OAuth. Worker45, bundle dry-run,
  root/www98/shared/rules parity and10 emulator observation cases pass. Observation passes confirm
  incompatibility, not a deployment-ready safety contract. Own handoff/evidence and focused independent
  review record the exact source/stop. Guardian pending/NOT RUN/NOT PASSED; production NO-GO.
  Owner message "ChronaSense PR #20 — Final Local Release Safety Closure", current session
  October28,2026 America/Phoenix. Authorize LOCAL release-only reconciliation against exact
  a9e22afba5370f426c4066c94bf216eac3cced94, preserving all approved PR20 functionality and main
  OAuth offline_access. Resolve only CHANGELOG/TASKS/TEST_REPORT documentation conflicts. PR20
  remains frozen at122d3835f7114503d9be5ea581227b0d95fb9d9d; gateway c224180 frozen/excluded.
  Bounded non-gateway stale-session rules/data-transition investigation and local emulator proof;
  no features, product/runtime redesign, trusted-version assumption or automatic gateway migration.

objective:
  Produce an isolated exact-source candidate and determine whether the smallest Firebase guards
  can prevent destructive stale writes while retaining supported planning/edit/time behavior.

acceptance:
  - Preserve approved UI/planning/Brain Dump/Eisenhower/reminders/accounting/source guards and main
    OAuth; exact runtime/rules/shared parity and Worker OAuth/consent/scope/both-account tests/bundle.
  - Real local emulator/SDK proof: unsafe old write refusal, supported saves/legitimate edits,
    account isolation, historical time/tombstones/protected metadata and offline stale queues.
  - Do not trust version strings, refresh prompts or unverified client identity. Reuse unchanged
    earlier evidence; do not silently weaken a supported operation to pass a proposed safety rule.
  - STOP if no non-gateway protection satisfies safety and functionality; report exact incompatible
    transition and smallest viable alternatives. Obtain focused independent exact-source review.

constraints:
  - No push/PR update/merge/deploy/live rules/production data/phone testing. No gateway changes or
    migration. Preserve prior dirty worktrees/evidence. Guardian pending for final approved combination;
    production NO-GO. Unresolved safety means status blocked, not a release-ready claim.

verification:
  - Worker tests/bundle dry-run; root/www/shared/rules generation checks; source/blob import proof.
  - Bounded local rules variants and real RTDB/SDK deterministic positive/negative/indistinguishability
    controls; retain actual outputs and evidence; SELF_REVIEW/QA and separate focused review.

### TASK-039 - Stale-session revision contract proof
status: review
owner: codex
source: owner-direct
priority: P0
depends-on: none
files: stale-contract/ test-only design/adapters/fixtures; review-artifacts/task-039-stale-contract/; TASK_039_STALE_CONTRACT.md; this entry; CHANGELOG.md and TEST_REPORT.md append only.

context:
  Owner's October 28 2026 session instruction authorizes bounded LOCAL design and real Firebase
  emulator proof from b662d14616e5744807304d0621f6354392d2c2be. Prior release-safety task stays
  blocked; this is the separately authorized protocol investigation, not release implementation.
objective:
  Demonstrate a minimal direct-RTDB revision/before-image contract rejecting stale planning and
  recorded-entry writes while allowing supported intentional edits, including description reverts.
acceptance:
  - [x] Positive and strict negative controls for both accounts, all three plan stores and their fences.
  - [x] Unversioned enrollment, direct legacy writes, old offline queues, transaction retries and deletion bypasses covered.
  - [x] Preserve preparation, descriptions, source metadata, historical time and tombstones; current legitimate edits pass.
  - [x] Return exact evidence, minimal required client/rules changes and release implications.
constraints:
  - Test-only rules and adapters; no canonical runtime/rules changes, PR updates, push, merge,
    deployment, production access, phone testing or gateway changes. Guardian NOT RUN / NOT PASSED;
    production NO-GO. Reuse source-bound earlier evidence; no full-suite rerun.
  - STOP if safety requires a gateway or breaks supported planning; no alternative architecture.
verification:
  - Focused real Firebase emulator/SDK allow/deny tests, source preservation and local self-review/QA.

### TASK-039 - Integrate proven stale-write contract
status: blocked
owner: codex
source: owner-direct
priority: P0
depends-on: none
files: write-contract.js and focused contract tests; storage.js; index.html (runtime loader, legacy plan persistence, bounded recovery status only); calendar-plan/operational-plan repositories, models and sync adapters; plan-fence-sync.js; scripts/firebase-rules-builder.mjs and firebase.rules.json; functions/src/{user-scoped-rtdb,plan-create-action,plan-mutation-action,plan-read}.js and affected tests; scripts/functions-shared.mjs; generated www/functions/shared mirrors; CODEMAP.md; package.json test wiring if needed; this entry; CHANGELOG.md/TEST_REPORT.md append only; TASK_039_STALE_WRITE_INTEGRATION.md and review-artifacts/task-039-stale-write-integration/.
context:
  Owner's October 28 2026 instruction authorizes LOCAL implementation/integration of proven
  c7951add89bd0b4adcee13ebc9287f4c7caed875 on the reconciled b662d14 candidate. PR20 and gateway frozen.
objective:
  Integrate server-verified revision/existence with durable captured before-images and explicit
  legacy/conflict recovery; retain legitimate edits, time and all approved source protections.
blocker:
  Owner STOP condition: actual undoLastAction rewinds and publishes the owned accounting cursor
  before persist/syncEntries and clears lastUndoAction without awaiting the entry result. The real
  emulator accepts this timer rewind while the proposed rules reject a stale entry CAS, leaving
  valid live recorded time behind the rewound cursor. Legacy owner timer writes remain allowed.
  Safe handling requires a guarded Undo/accounting acknowledgement/refusal lifecycle beyond the
  proven record contract. No engine lifecycle change was authorized. Stop proof/evidence only;
  unwired helper prototype removed, no canonical runtime/rules/API changes or integration claim.
acceptance:
  - [ ] Actual planning/entry/fence writers retain original owned bases across retries/reloads/offline work.
  - [ ] Unknown-provenance legacy queues cannot automatically replay; pending work remains recoverable.
  - [ ] Current edits/reverts, preparation, source metadata, time, tombstones and Undo remain supported.
  - [ ] Compatible API writes/moves and semantic receipts use the same rules contract.
  - [ ] Focused then required complete integration gates, both accounts/all stores/cache upgrades/strict time; exact-source independent review.
  - [ ] Exact local commit, compatibility verdict, concrete legacy-session rollout/recovery policy and one next approval.
constraints:
  - No push/PR update/merge/deploy/live rules/production writes/access, gateway work, phone tests,
    unrelated features or redesign. Guardian NOT RUN / NOT PASSED; production NO-GO.
  - STOP if implementation weakens source protection, loses legitimate edits, changes the approved
    time engine or expands into gateway architecture. Rules must never deploy independently.
verification:
  - Focused actual-adapter emulator/SDK and persistence tests first; then required integration
    gates on complete source, mirrors/rules parity and unchanged seven strict time scenarios.
  - Independent exact-source review after implementation; retain failures and any STOP evidence.

### TASK-039 - Bounded time-accounting acknowledgement proof
status: review
owner: codex
source: owner-direct
priority: P0
depends-on: none
files: time-ack-proof/ local-only lifecycle/engine harness/tests; review-artifacts/task-039-time-ack/; TASK_039_TIME_ACK_PROOF.md; this entry; CHANGELOG.md and TEST_REPORT.md append only.
context:
  Owner's October 28 2026 session authorizes LOCAL design/emulator proof from
  cfa2864576d5cac6a7ecfbedbc1d7791e2eb5806 and preserved evidence. Prior integration remains blocked.
objective:
  Prove entry acceptance/refusal coordinates local timer cursor/Undo without changing approved
  time calculations or integrating across the app; model intent/pending/accepted/refused/unknown.
acceptance:
  - [x] Stale rejection preserves local cursor and Undo; acceptance applies local consequences once.
  - [x] Persist operation identity/frozen original state for offline/reload/interrupted acknowledgement.
  - [x] Lost replies, duplicates, concurrent edits, both accounts, device/session guards, original
        timestamps and historical records tested with authoritative emulator outcomes.
  - [x] Reuse evidence, rerun eight original failure observations and focused actual-engine scenarios.
  - [x] Return viability, minimal boundary, exact results, calculation impact and proceed/stop decision.
constraints:
  - Test-only rule/lifecycle variants; no application/UI/algorithm/rules/API/gateway integration,
    PR20 modification, push, merge, deployment, live rules, production access or phone testing.
  - STOP if safety requires a material time-engine rewrite or a new backend architecture.
  - Guardian NOT RUN / NOT PASSED; production NO-GO. Do not infer acceptance from a UI transition.
verification:
  - Focused real Firebase emulator and extracted unchanged engine functions; strict positive and
    negative controls, durable isolated fixtures, exact source/evidence hashes and self-review/QA.

### TASK-039 - Integrate proven time acknowledgement lifecycle
status: approved
owner: claude
source: owner-direct
priority: P0
depends-on: none
files: time-ack.js (new lifecycle + REST transport); index.html (script include, Undo section, accounting-entry barrier guards, status UI); storage.js (timer publication builder, held-path deferral in syncTimerState/syncEntries, connection hook); time-ack.test.js; tests/time-ack-undo.spec.js; existing Undo specs only where Undo became acknowledged; www/ mirror; package.json test wiring; CODEMAP.md; this entry; CHANGELOG.md/TEST_REPORT.md append only; TASK_039_TIME_ACK_INTEGRATION.md; review-artifacts/task-039-time-ack-integration/.
context:
  Owner's October 28 2026 session instruction ("TASK-039 — Integrate Proven Time Acknowledgement
  Lifecycle") authorizes bounded LOCAL integration of 5e665bd6b6526b8121f3eb682d36692ed7b40fac.
  Owner answers in the same session: policy = online-only Undo + accounting barrier (Undo starts
  only while connected; while PENDING/UNKNOWN, Save/Stop/Undo/entry edit/delete are refused before
  local mutation; timer keeps running; survives reload and auto-reconciles; never discarded; Retry
  or Abandon only when the server still shows the before-state). Canonical rules unchanged (gated
  entry+timer variant proven in emulator only). Lifecycle covers Undo only. Claude implements.
  PR20 and gateway frozen.
objective:
  Close the Undo/timer-cursor acknowledgement blocker without changing time calculations.
acceptance:
  - [x] Durable account/device/session-bound operation identity and original state captured before send.
  - [x] Timer cursor rewind and Undo consumption applied only after authoritative acceptance; once.
  - [x] Confirmed refusal keeps Undo and the original cursor; nothing local changes.
  - [x] UNKNOWN persists across offline/reload/interrupted response and reconciles from server state.
  - [x] Barrier refuses conflicting accounting commands; cross-tab duplicate application prevented.
  - [x] Calculations, timestamps, device guards, historical entries, tombstones, source protections unchanged.
  - [x] Visible pending/recovery state; no silent discard; no success claim without confirmation.
  - [x] Strict seven unchanged, original eight reproductions, focused browser/multi-tab, affected gates.
  - [x] Independent exact-source review.
constraints:
  - No push/merge/PR update/deploy/live rules/production data/phone testing; no gateway or PR20 change.
  - STOP if this requires changing accounting math, bypassing ownership, weakening rules or a new backend.
  - Guardian NOT RUN / NOT PASSED; production NO-GO.
blocker-residual:
  Owner decision needed: never-landed request + record changed elsewhere stays UNKNOWN (no exit).
  Rest of stale-write contract integration still blocked; gated rules must not deploy. See TASK_039_TIME_ACK_INTEGRATION.md.
verification:
  - Real RTDB emulator (canonical rules and gated variant) with actual extracted engine functions;
    real-SDK browser tests; strict seven x3; original eight from the unchanged proof checkout.

### TASK-039 - Resolve final UNKNOWN Undo recovery blocker (bounded local proof)
status: blocked
owner: codex
source: owner-direct
priority: P0
depends-on: none
files: unknown-recovery-proof/ (local-only cancellation, reconciliation and tests); tests/time-ack-unknown-hazards.spec.js (local emulator hazard reproductions); TASK_039_UNKNOWN_RECOVERY.md; this entry; CHANGELOG.md and TEST_REPORT.md append only.
context:
  Owner message October 28, 2026: "TASK-039 — Resolve Final UNKNOWN Undo Recovery Blocker".
  Accept 9b0671b as the tested local integration candidate, not release approval. Authorize bounded
  LOCAL implementation/proof. User-confirmed Keep server version requires enforceable proof that
  submitted/delayed original Undo cannot later modify authoritative records. This isolated branch
  is based on that explicit checkpoint rather than main; no earlier task is being resumed.
objective:
  Prove the smallest enforceable cancellation/supersession mechanism with existing Firebase
  transactions/revisions/rules; reconcile authoritative account-owned timer, entries and cursor;
  identify first-read cross-tab and automatic-logging accounting hazards explicitly.
acceptance:
  - Preserve original operation identity, immutable intent, timestamps, time calculations and device guards.
  - Delayed and duplicated original Undo cannot apply after confirmed supersession; timeout alone never retires UNKNOWN.
  - Test delivery beyond 120 seconds, lost responses, concurrent edits, two tabs, reload/offline recovery and both accounts using local fixtures only.
  - Reconcile from authoritative account-owned data; retain UNKNOWN on unsafe reconciliation or absent enforcement.
  - Reproduce and report first-read cross-tab gap and automatic logging hazards; clear PASS/BLOCKED and one next approval.
constraints:
  - STOP if safe cancellation requires changing the approved time engine or a new backend; return smallest alternative.
  - Do not resume broader stale-write integration. No push, PR update, merge, deployment, live data or phone testing.
  - Proof rules stay local and separate from canonical rules; no production UI exit until accounting safety is proven.
  - Guardian NOT RUN / NOT PASSED. Production NO-GO. Solo execution; no delegation.
verification:
  - Real local RTDB emulator using the original lifecycle and canonical rules plus a narrowly scoped cancellation variant.
  - Local browser reproductions against the unchanged app; npm test; inspect original runtime byte parity and git diff --check.
blocker:
  Permanent operation-ID cancellation is enforceable with existing RTDB rules (29 local proof cases pass),
  but unchanged 9b0671b loses recorded time in first-read cross-tab and intentional crash-recovery races
  for both synthetic accounts. Its 120-second abandon also permits a delayed original PATCH afterward.
  No app exit/barrier release is enabled. Smallest next approval: bounded LOCAL shared preparation /
  in-flight-write and automatic/recovery accounting fence, then integrate the proven cancellation and
  authoritative reconciliation path. Broader stale-write integration stays held. See TASK_039_UNKNOWN_RECOVERY.md.

### TASK-039 - Close confirmed accounting hazards (bounded local implementation)
status: blocked
owner: codex
source: owner-direct
priority: P0
depends-on: none
files: time-ack.js; storage.js; index.html (acknowledged Undo and affected accounting entry points); focus-mode.js (only affected accounting entry points); tests/time-ack-*.js; time-ack.test.js; entry-validation.test.js (extract the scheduled producer's publication helper); unknown-recovery-proof/; accounting-hazards/ (local implementation, rules and verification only); CODEMAP.md; governed runtime token assertions and www/ generated mirror; TASK_039_ACCOUNTING_HAZARDS.md; this entry; CHANGELOG.md and TEST_REPORT.md append only.
context:
  Owner message October 28, 2026: "TASK-039 — Close Confirmed Accounting Hazards" explicitly authorizes
  bounded LOCAL implementation and automated verification using 9b0671b and the preserved cancellation proof.
  Independent exact-source review is explicitly required. Earlier proof and loss evidence are retained.
objective:
  Close Undo preparation / ordinary in-flight writer races; preserve automatic/recovery time and original
  timestamps; remove timeout abandonment; integrate permanent cancellation and authoritative reconciliation
  only after the accounting hazards are addressed.
acceptance:
  - Coordinate preparation and ordinary accounting writers, including already submitted writes.
  - Late Undo cannot erase legitimate recovered minutes or their original timestamps.
  - UNKNOWN stays durable until authoritative acceptance/refusal/enforceable cancellation.
  - Integrate the permanent operation-ID cancellation fence with authoritative account-owned reconciliation.
  - Inspect scheduled logging, break expiry and PC Time; fix confirmed hazards within this accounting boundary.
  - Both-account prevention tests cover tabs, delayed requests, reload, offline recovery and process interruption.
  - Time calculations, entries, Undo semantics, guards and tombstones are preserved; independent exact-source review obtained.
constraints:
  - STOP for substantial time-engine redesign, unrelated architecture change or automatic-path scope expansion.
  - Canonical production rules, PR #20 and gateway frozen. Local rule variants only; no broader stale-write integration.
  - No push, merge, deployment, live data access or phone testing. Guardian NOT RUN / NOT PASSED; production NO-GO.
verification:
  - Convert both demonstrated losses into real-SDK/emulator prevention tests for both synthetic accounts.
  - Local lifecycle/cancellation tests; npm test; focused affected browser suites; rules/mirror/source preservation.
  - Independent exact-source review; record exact local commit, remaining hazards and one next approval.
blocker:
  Objective-5 compatibility STOP: actual extension logSession advances its persisted merge cursor before
  an unconditional numeric-key entry PUT, retains no complete refused command, and is incompatible with
  strict accounting gates. Actual app sync creates e_<id> aliases, so an entry-only Undo can leave the
  numeric source live. Both failures are proven for both accounts. Need an explicit original-physical-key /
  proven-identical-alias / contradictory-and-unknown-base retention contract before complete app wiring.
  Actual runtime preparation and unsafe-abandon fixes are verified; connected local journal/cancellation
  prevents the original losses and protects automatic timestamps in its tested command boundaries.
  Adapter remains unwired; preparing/interrupted ordinary drafts are retained and blocked, not auto-resolved.
  No app-wide PASS. See TASK_039_ACCOUNTING_HAZARDS.md for one bounded LOCAL follow-up approval.

### TASK-039 - Physical-key and legacy-writer compatibility closure
status: blocked
owner: codex
source: owner-direct
priority: P0
depends-on: none
files: browser-extension/entry-physical-keys.js (shared pure physical alias resolution); browser-extension/pending-writes.js and background.js (durable account-owned writes); storage.js and time-ack.js (only required accounting integration); accounting-hazards/ (local adapter, rules and verification); tests/time-ack-unknown-hazards.spec.js and affected extension/entry tests; CODEMAP.md; governed token assertions and www/ generated mirror if required; TASK_039_PHYSICAL_WRITER_CLOSURE.md; this entry; CHANGELOG.md and TEST_REPORT.md append only.
context:
  Owner message October 28, 2026: "TASK-039 — Physical-Key and Legacy-Writer Compatibility Closure".
  Explicit bounded LOCAL implementation using 021d1eecb963d75fabd09735095e54c1fa6ff4b7. Complete
  inventory and independent exact-source review required. Prior proof/checkpoints remain references.
objective:
  Preserve authoritative physical entry keys, retain failed extension work, inventory every writer,
  wire only the approved accounting boundary, and prove deterministic recovery or explicit UNKNOWN.
acceptance:
  - Numeric/e_ aliases never create duplicates, overwrite contradictions, resurrect tombstones or lose time.
  - Failed extension writes retain complete immutable intent until acknowledged/safely reconciled.
  - Every entry/timer writer is inventoried and classified; no unexamined production writer remains.
  - Interrupted commands recover deterministically or remain UNKNOWN without consuming Undo/moving cursor.
  - Both synthetic accounts, tabs, offline/reload/delay and real SDK semantics; original strict seven and affected tests.
  - Independent exact-source review; exact local commit, complete inventory, PASS/BLOCKED, unprotected paths and one next decision.
constraints:
  - STOP and report exact boundary for materially broader integration. No backend/gateway expansion.
  - No time-calculation/approved UI change; no source-protection weakening; no unnecessary full suite while unwired.
  - PR20, canonical production rules and gateway frozen; no push/merge/deploy/production access/write/phone testing.
  - Guardian NOT RUN / NOT PASSED. Production NO-GO.
verification:
  - Local emulator/SDK alias and extension prevention regressions; focused affected node/browser tests.
  - Original strict time-integrity scenarios; complete writer inventory with independent completeness audit.
  - Exact-source review, source/mirror/canonical-rule preservation and local checkpoint commit.
blocker:
  App handlers change live cursor/Undo before ACK; async native, delayed-delete, Away/Focus and
  replay/bulk-write paths need an explicit staged-effects/once-only local apply contract. Scope STOP
  reached; adapter remains unwired and canonical rules frozen. Default extension retains UNKNOWN
  because physical-fence enforcement is unproven. Existing affected browser suite 27/28; Bob scheduled
  event absent after resume once, five targeted repeats pass but do not clear failure. See
  TASK_039_PHYSICAL_WRITER_CLOSURE.md and accounting-hazards/WRITER_COMPATIBILITY.md.

### TASK-039 - Final accounting integration scope decision (local design only)
status: review
owner: codex
source: owner-direct
priority: P0
depends-on: none
files: TASK_039_ACCOUNTING_CONTRACT.md; accounting-hazards/scope-decision/ (local diagnostics/evidence only); this entry; CHANGELOG.md and TEST_REPORT.md append only.
context:
  Owner message October 29, 2026: "TASK-039 — Final Accounting Integration Scope Decision".
  Use d50a44f1b2d4b14de99efac76f3ac3793cb0c4a5 and the complete accounting-hazards/WRITER_COMPATIBILITY.md.
  Explicit LOCAL investigation and staged-command contract DESIGN authorization, not implementation.
objective:
  Investigate Bob's scheduled-event failure, define the complete staged-command contract and remaining
  implementation boundary, compare complete integration versus an independently safe smaller release,
  and return one evidence-based release strategy and next owner authorization.
acceptance:
  - Identify the scheduled-event root cause or classify the unresolved risk; isolated passes cannot close it.
  - Cover every inventoried writer, physical aliases, cursor/Undo, delayed/native/Away/Focus/automatic/
    maintenance/reconnect/legacy/extension effects, reuse, mandatory changes and optional improvements.
  - Define dependency order, partial-deployment prevention and explicit no-loss/no-duplication/no-unauthorized-
    writes/no-resurrection/no-silently-discarded-pending-operations acceptance gates.
  - Estimate actual file/module/integration-gate scope; compare both paths and recommend exactly one.
  - Preserve checkpoint, PR20, gateway, canonical rules and production; report verification limits.
constraints:
  - STOP after investigation and complete contract. No application-wide implementation or next task.
  - No push, merge, deploy, production reads/writes, phone tests or unrelated development.
  - Guardian NOT RUN / NOT PASSED. Production NO-GO. Existing blocked entries stay blocked.
verification:
  - Inspect original failure evidence and capture durable event/journal/network states using local-only diagnostics.
  - Trace every inventory row to the proposed contract and implementation gate; verify frozen runtime/rules/gateway.
  - Record diagnostic outcomes and remaining uncertainty; no release-safety claim from passing repeats.

### TASK-039 - Unified accounting integration (one coordinated local project)
status: blocked
owner: codex
source: owner-direct
priority: P0
depends-on: none
files: accounting-command.js; index.html (approved accounting sections/callers only); storage.js; time-ack.js; focus-mode.js; browser-extension/entry-physical-keys.js; browser-extension/pending-writes.js; browser-extension/background.js; browser-extension/manifest.json; scripts/firebase-rules-builder.mjs; generated firebase.rules.json and www/; conditional accounting-result callers in daily-routines-ui.js and learning-plan-ui.js; affected accounting/rules/SDK/browser tests and local interruption/MV3 harnesses; CODEMAP.md; TASK_039_ACCOUNTING_INTEGRATION.md (one consolidated progress/evidence record); this entry; CHANGELOG.md and TEST_REPORT.md append only.
context:
  Owner message October 29, 2026: "TASK-039 — Authorize Unified Accounting Integration" approves
  Path A and TASK_039_ACCOUNTING_CONTRACT.md at73739e9. One coordinated LOCAL implementation;
  routine approved milestones require no further approval. Independent exact-source review required.
  Owner follow-up October 29, 2026: "Authorize Bounded Pending-Span Accounting Correction"
  explicitly permits correction of demonstrated Ping→Switch and Work→Break→Save cursor attribution,
  with unchanged rounding/event instants/IDs/ownership/tombstones/Undo/historical records. Preserve
  the existing working tree/evidence first; reproduce failures, verify both accounts with real SDK/
  emulator plus interruption/retry/reload/pending ACK/Undo, obtain independent exact-source review,
  reevaluate G2/affected G7, then resume the remaining authorized integration milestones.
  Owner message October 30, 2026: "TASK-039 — O1 Contract Amendment Approved" explicitly authorizes
  durable provisional ordinary offline Start/Stop and recovery, revised C5, versioned F1-O1–F3-O1,
  narrow C2 causal continuation and lost-ACK clarification. Confirmed accounting/totals/exports/Undo/
  completion stay separate. Preserve original tests/failures; maintain original IDs/times/formulas/
  ownership; handle capture failures honestly; qualify safety and G1–G9 with independent review.
  The 32 async-extraction failures are separate test maintenance. Existing release prohibitions remain.
  Owner message October 31, 2026: "TASK-039 — Bounded Focus Authority Acceptance Amendment"
  approves Focus authority acceptance V1 in this existing project: restore authoritative sessions;
  restore only identity-proven durable provisional sessions; retain ownerless/ambiguous legacy bytes
  without activation, deletion or relabeling; prevent legacy override of coherent newer state.
  Preserve original tests/failure evidence and add versioned replacements. Resolve six native/Focus
  assertions, diagnose three browser-context errors, repair provisional-panel visibility and investigate
  unreachable _startTimer tail. Focused regressions precede broad qualification; independent exact-source
  review required. Stop for materially broader change; no new project/timer architecture, weaker
  ownership/stale-write/cancellation/accounting, push/merge/deploy/production/rules/phone access.
  Owner message October 31, 2026: "TASK-039 — Qualification and Release Closure" authorizes
  verifying/preserving the approved Focus V1 snapshot in a LOCAL milestone commit, complete G1–G9
  evidence audit, only missing mandatory qualification tests and confirmed in-contract repairs,
  then full regression/packaging on one frozen integrated candidate and independent exact-source
  integrated review. Return PASS/FAIL gates, exact commit, blockers and one next owner decision.
  No push/merge/deploy/production/live rules/phone testing; no new architecture/workstream; STOP
  at material new approval boundaries. Guardian NOT RUN / NOT PASSED; production NO-GO.
  Owner message November 1, 2026: "TASK-039 — Authorize Narrow Intermittent-Failure Diagnostics"
  authorizes one bounded LOCAL diagnostic of the Bob G3 physical-source edit and Alice pending-Break
  rename-save failures at 0a5502f; test-side instrumentation only, frozen runtime unchanged, one
  consolidated classification and one next owner decision. No push/merge/deploy/production/rules/
  phone. G7 stays documented, G8 stays deferred. Guardian NOT RUN / NOT PASSED; production NO-GO.
objective:
  Deliver an actual integrated staged-command accounting candidate meeting C1–C5 and G1–G9,
  with complete writer coverage, retained original facts and honest gate/blocker evidence.
acceptance:
  - Implement the single durable coordinator, seven identified runtime sources and every contract writer.
  - Enforce local rule-source compatibility; preserve mathematics, timestamps, Undo, ownership,
    tombstones, offline recovery and approved UI. No loss/duplication/stale corruption/abandonment.
  - Complete packaging and all authorized local G1–G9 checks; retain explicit unrun external gates.
  - Investigate scheduled-event safety and retain an unresolved blocker if it cannot be established.
  - Obtain independent exact-source review; return exact candidate commit, nine gate results,
    unresolved issues and one next release authorization. Isolated proofs are not completion.
constraints:
  - STOP for new backend architecture, changed approved accounting mathematics, weaker security
    or material expansion beyond the reviewed contract. No automatic unrelated tasks.
    Exception: the two demonstrated pending-span cursor corrections are now explicitly authorized;
    STOP for wholesale time-engine redesign, weakened ownership or historical-record changes.
  - PR20 and gateway frozen. No push/merge/deploy/live rules/production data/manual phone testing.
  - Guardian NOT RUN / NOT PASSED. Production NO-GO. One consolidated progress/evidence record.
verification:
  - Contract G1–G9: capture/interruption, time preservation, physical/tombstones, authorization/
    atomicity, UNKNOWN/cancellation, local apply/listeners, automatic/native/multistore, legacy/MV3,
    behavior/artifact. Reuse valid evidence; run affected checks then required full qualification once.
  - Independent reviewer checks the exact integrated source; no release approval inferred.
remaining:
  - Previous mathematics blocker explicitly resolved by the owner's bounded authorization above.
    Full unified migration and G1–G9 remain mandatory; no integrated release PASS is inferred.
blocker:
  November 1, 2026 qualification handoff checkpoint: frozen exact-source integrated SDK run stalled
  with no reporter output and was interrupted (runner exit1); see
  accounting-hazards/evidence/qualification-closure-20261031/final-integrated-sdk-v2-interrupted.json.
  Independent exact-source review verified manifest 6a04def40dfc08c8b88aacb8e42c7557a89c0cda849f83017bf7bcea329e978a
  but reports overall FAIL while the required full suite remains incomplete. npm test exited0;
  focused current gates and packaging checks are recorded separately. G7 historical Bob scheduled
  uncertainty remains, G8 installed-writer/pending-queue census and cutover are NOT RUN, and G9
  full regression is incomplete with Guardian NOT RUN / NOT PASSED and phone testing unrun.
  This is a local handoff milestone only; no app defect is inferred from the stalled runner.
  Production NO-GO. Next owner decision: authorize a future bounded read-only installed-writer and
  pending-queue census (no activation), or keep G8 blocked pending that evidence.
  October 31, 2026: the Focus authority boundary below is RESOLVED by the owner's approved V1
  amendment. Bounded implementation and independent exact-source review APPROVED; frozen local
  accounting SDK308/308 (including48 FA-V1 and6 O1), npm test PASS. Six native/Focus assertions
  repaired; browser-context diagnostics and remaining inference recorded; provisional UI repaired;
  unreachable _startTimer tail removed. Original Focus tests/failures remain unchanged.
  Overall TASK-039 stays blocked because mandatory full G1–G9 matrices, historical Bob uncertainty
  and installed-writer/cutover qualification remain incomplete. No complete integrated/release PASS
  or new project is inferred. Consolidated evidence: TASK_039_ACCOUNTING_INTEGRATION.md Focus V1
  appendix and accounting-hazards/evidence/focus-authority-v1-20261031/qualification.json.
  Guardian NOT RUN / NOT PASSED; release NO-GO. No new commit/push/merge/deploy/production/phone action.
  Historical superseded acceptance boundary (preserved evidence):
  October 30, 2026 NEW boundary: original Focus acceptance has not been amended by O1. Independent
  source audit identifies twelve legacy authority/reconciliation expectations; the owner-null
  cache/count case expects an active confirmed Focus session without proven ownership. Current C1/C5
  requires retained unproven evidence and coherent confirmed authority. Real-SDK boundary cases
  reproduce both-account count/adoption and corrupt-source-key expectation failures (0/4). Do not
  restore timestamp/raw-payload authority, adopt unknown owners, or silently weaken these assertions.
  Product implementation stopped. Preserve/review O1 and obtain a bounded Focus acceptance decision
  before resuming implementation; see the consolidated integration record. Full G1–G9 remain open.
  The PRIOR ORDINARY offline blocker below is RESOLVED by owner O1 approval; its evidence remains.
  October 30, 2026: G9 acceptance conflict confirmed. Original daily-use F1–F3 require _startTimer()
  to return true and commit running while the server is offline; approved contract C5 forbids
  changing committed running/cursor/Undo before ACK. After current staged fixture integration,
  unchanged F4–F7 pass and F1–F3 fail at that explicit offline-Start precondition. Both-account
  real-SDK proof retains the original offline Start through reload and applies its original T0
  anchor once after connection, with no optimistic committed running state. Do not fake ACK,
  weaken C5, or waive/rewrite required original acceptance without an owner/Claude scope decision.
  See TASK_039_ACCOUNTING_INTEGRATION.md, resumed qualification / acceptance conflict.

### TASK-039 - Shipped web and Android accounting capability (bounded amendment)
status: blocked
owner: claude
source: owner-direct
priority: P0
depends-on: none
files: new accounting-capability.js; time-ack.js (REST helper only); index.html (accounting transport seam, status copy, script tag, governed token); generated www/; firebase rules read only; test fixtures and accounting specs; new release-artifact spec and packaging script; CODEMAP.md; TASK_039_ACCOUNTING_CONTRACT.md appendix; TASK_039_ACCOUNTING_INTEGRATION.md; DECISIONS.md; evidence under accounting-hazards/evidence/; this entry; CHANGELOG.md and TEST_REPORT.md append only.
context:
  Owner message November 1, 2026: "GOAL: Make ChronaSense's Real Web and Android Builds
  Accounting-Capable" authorizes one bounded TASK-039 amendment from checkpoint b729d47: real packaged
  web and Android candidates provide the accounting capability through the existing coordinator and
  security contract, without test-only injection. Claude owns implementation by the owner's explicit
  instruction. Extension excluded. Interactive, solo.
objective:
  Make the packaged candidates actually send, retry, recover and acknowledge accounting commands,
  and fail safe when the capability or backend is missing or incompatible.
acceptance:
  - Packaged web and Android provide the capability with no test-only transport injection.
  - Supported actions, offline O1 Start/Stop, retries, recovery and ACK handling work end to end.
  - Account/device authorization, physical protections, cancellation and stale-write safeguards hold.
  - Incompatible or missing capability fails safe; captured facts are never silently discarded.
  - Browser automatic tracking stays disabled until a compatible extension is separately qualified.
  - Tests load the packaged artifacts; remaining injection is inventoried and justified.
  - Affected regressions and the complete integrated suite pass on the final frozen candidate.
  - Independent exact-source review verifies the capability, packaging and evidence.
constraints:
  - Reuse the coordinator, contract, rules and proven REST transport. No second sync system, unrelated
    features or new backend architecture. Failing release-artifact tests first; preserve evidence.
  - No push/merge/deploy/production access/live rules/client activation/phone testing/extension
    activation or auto-upgrade. Preserve historical and local pending operations.
  - G7's residual-risk decision stays separate. G8 is not declared passed.
  - STOP and report the exact blocker if a safe transport cannot fit the approved architecture.
verification:
  - Red then green release-artifact spec on web and APK-extracted bytes against exact candidate rules.
  - Affected regressions, npm test, fence suites, parity, complete integrated suite, independent review.
  - Guardian NOT RUN / NOT PASSED. Production NO-GO.

### TASK-039 - First-start upgrade fix (post-cutover forward fix)
status: codex
owner: claude
source: owner-direct
priority: P0
depends-on: none (main c8711f73, production rules Stage B)
files: index.html (accounting bootstrap, scheduled auto-log, retained-operation status); accounting-command.js if the
  retry change needs it; generated www/; accounting specs and fixtures; CODEMAP.md if structure moves; CHANGELOG.md and
  TEST_REPORT.md append only; this entry.
context:
  Owner messages November 5, 2026: "approve fix task" for the scope Claude proposed after the failed cutover smoke,
  plus "dont worry about our records too much, just fix it". Claude implements by the owner's instruction.
  Interactive, solo. Incident: G1-G9-LEDGER.md, "Cutover 2026-11-05 UTC".
objective:
  Both accounts can open the released version in a browser that used the old version, and save time.
acceptance:
  - Scheduled auto-logging waits for hydration; a scheduled block already on the server counts as logged, never a
    conflict.
  - Old-version local caches whose entries are all on the server settle automatically; otherwise a working resolve
    option is shown.
  - A retained conflict is re-checked once the data no longer conflicts, instead of staying stuck.
  - New tests reproduce each defect first (old caches + auto-log templates on a fresh start), then pass.
  - npm test and the accounting release-artifact suite pass; independent review approves.
constraints:
  - No rules change, no database write beyond normal app saves, no record deletion, no unrelated features.
  - Deploy is a separate owner approval.
  - STOP if a fix needs any of the above.
verification:
  - Red then green specs; npm test; release-artifact suite; independent review.

### TASK-040 - Claude connector requests plan write on connect
status: approved
owner: claude
source: owner-direct
priority: P0 (release preparation, 2026-12-03)
depends-on: none
files: workers/chronasense-conversational-bridge/src/index.js, workers/chronasense-conversational-bridge/test/oauth.test.js (and other worker tests only if the change breaks them), workers/chronasense-conversational-bridge/README.md (scope note only), TASKS.md (this entry), CHANGELOG.md, TEST_REPORT.md; release preparation adds workers/chronasense-conversational-bridge/test/task-040-release.test.js, TASK_040_RELEASE.md, REVIEW.md
release-context:
  Owner message 2026-12-03 (interactive): prepare TASK-040 for production release so Alyssa's regular Claude app has
  the same supported planning capabilities as the owner's ChatGPT integration. Authorized: preparation, local
  implementation if necessary, testing, independent QA and review. Required: exact live-vs-release diff; review of
  bundled grant handling, required scopes and second-user authorization; CHRONASENSE_SECOND_SUBJECT preserved without
  exposing it; owner ChatGPT compatibility without unnecessary reconnection; tests for account isolation, read-only
  grants, plan-write grants, unauthorized writes, refresh and idempotency; smallest deploy + rollback procedure;
  review of Alyssa's calendar activation (legacy tasks, history, household sharing) with a user guide; post-deploy
  acceptance checklist for both accounts; GO/NO-GO with evidence. Stop conditions: no automatic migration of her
  account, no change to her real tasks, no grant revocation, no weakened authorization, no deploy without the
  owner's explicit approval, no feature-scope expansion.
  Owner message 2026-12-03 (interactive), after rev-9 PASS: "Approve deploy" (owner runs gates G0a-G4 one at a time,
  Claude verifies each output) and approves the narrowly scoped reconnect exception for Alyssa's Claude, subject to
  her consent and the documented grant-retention behavior (runbook section 5). No other scope.
context:
  Owner messages 2026-11-13 (session claude/chronasense-schedule-t2kayk): the owner wants Claude to be able to add
  schedule items ("2-4 pm pickleball"). Claude's connector asks only for the scope the worker's 401 challenge names, which
  is `requiredScopes: [chronasense:read]` (index.js:18), so its consent page offers read only and Claude never steps up on
  `insufficient_scope`. Owner chose, when offered three options, "Require write for everyone": make every connection
  request read + plan write, accepting that no connection can be read-only afterwards.
objective:
  A new Claude connection requests and is offered `chronasense:read` + `chronasense:plan.write` on connect.
acceptance:
  - [ ] `requiredScopes` is `[chronasense:read, chronasense:plan.write]`; the connect-time challenge and protected-resource
        metadata name both. Brain Dump write (`chronasense:brain-dump.write`) is NOT added.
  - [ ] The consent page for a read + plan.write request states the plan-write grant (existing text path).
  - [ ] Worker tests updated for the new default and still pass; the read-only-grant refusal is covered by a test.
  - [ ] Impact documented: existing read-only grants must reconnect.
        (2026-12-03 correction, verified against workers-oauth-provider 1.2.1 and test/task-040-release.test.js:
        existing grants are not invalidated; a read-only grant keeps reading and refreshing and must reconnect only
        to GAIN plan write. A client may still request read only: the server offers plan write, it never forces it.)
constraints:
  - Red-zone (auth/security): held at `approved` for the owner's merge. NO deploy, no Cloudflare change, no secret or
    production data change. Deploy is a separate owner approval via the TASK_040_RELEASE.md runbook
    (release-040.mjs stage/promote), not scripts/deploy.mjs.
  - No new tools, no change to tool behavior, no change to plan write semantics.
  - STOP if the OAuth library cannot express this without a wider change.
verification:
  - [ ] `npm test` in the worker, `npm run check:bundle`, git diff --check.

### TASK-043 - Shared household My Day V1, authenticated integration (local emulators)
status: approved
owner: codex
source: owner-direct
depends-on: none
files: index.html (partner consent control, opt-in daily-list publish, runtime includes); storage.js (partner `/shared` listener read-state only); partner-view-model.js (+ test); daily-command-center.js (startTask hook); household-my-day.js; household-my-day.css; household-my-day-model.js (+ test); household-food-source.js; meal-ready-food.js; tests/household-env.mjs; tests/household-my-day.spec.js; scripts/serve-household-preview.mjs; package.json (test/lint wiring); generated www/; CODEMAP.md; CHANGELOG.md and TEST_REPORT.md append only; this entry.
context:
  Owner instructions in this interactive session, November 25 2026: (1) smallest working household My Day V1
  with synthetic data; (2) "complete the functional integration": own tasks from the authoritative ChronaSense
  source with Start/Stop/completion preserved; partner's FULL daily list via existing reciprocal partner sharing
  through an explicitly authorized projection, read only; food from Meal Prep's authoritative inventory and
  ready-food projection, prepared meals/portions/freshness with pantry ingredients separated, no inventory copy;
  keep three sections with Time tracking, Brain Dump and Plan Tomorrow secondary. Synthetic or authorized staging
  data only; preserve both Firebase projects' auth boundaries; no credential exposure, rules bypass, unauthorized
  production reads, push, merge or deploy without approval. Codex provider unavailable in this environment;
  implemented by Claude per Delegation Policy, independent QA by a separate agent.
objective:
  An authenticated local My Day showing both people's tasks and current food from the appropriate test sources,
  with verified live updates, loading/error states and access controls.
acceptance:
  - Own tasks: all current-day PlanAuthority items; Start/Stop/Mark done call the existing guarded handlers only.
  - Partner tasks: full list only when the partner opted in (settings.partnerShareDailyTasks); read only; read
    through the existing reciprocal-partner `/shared` rules; stale day, not linked, refused, not shared and
    malformed states show no tasks.
  - Food: viewer's own Meal Prep account via Meal Prep Auth (separate named Firebase app), own users/{uid} doc
    only, email bound to the ChronaSense account, signed out on ChronaSense account change; ready meals ranked by
    the Meal Prep projection with portions/freshness; pantry separate; no write-back.
  - No production config shipped: Meal Prep connection reports "not configured" until an approved config exists;
    household view stays behind ?household=1.
  - Integration suite against real ChronaSense RTDB rules and real Meal Prep Firestore rules passes; npm test and
    regression specs show no new failures versus base b0bbc6f.
constraints:
  - Work only in task-043 worktree; TASK-042 worktree untouched. No production data, rules/auth changes, pushes,
    merges or deployment. Red zone (partner sync + storage.js listener): approval gate is `approved`, not `done`.
verification:
  - node --test partner-view-model.test.js household-my-day-model.test.js
  - npx playwright test tests/household-my-day.spec.js tests/partner-view.spec.js --workers=1
  - npm test (compare per-command with base); runtime-mirror --check; git diff --check; eslint on new modules.
ux-pass (owner-direct, November 25 2026, "Final Mobile-First UX Refinement and Release Preparation"):
  scope: presentation only in household-my-day.js/.css (+ spec, cache keys). Up Next task with Start/Stop/Done at
  the top; section links to all three columns on phone/tablet; compact task rows (done toggle, title/meta, start/stop
  icon); meals show portions + freshness badge, pantry as separate chips; tools under the columns; desktop keeps
  three columns. No new features, no task/food/auth/sharing architecture change. Verified at 360/390/820/1366 with
  both synthetic accounts and Meal Prep test data; independent QA; preserved in a local commit (no push/merge/deploy).
owner-correction (November 25 2026): owner approved the V1 mobile design; "Share my full daily list" moves to
  Settings › Partner only, partner section strictly read only with clear sharing-status messages. V1 design and
  features are FROZEN after this correction (no further optional refinements or design cycles).
release-coordination with TASK-042 (read-only check, November 25 2026): TASK-042 branch
  `task-042-release-qualification` (c7c6eb9, runtime b18cc52, status blocked) and `task-043` (5818d53) share base
  b0bbc6f. `git merge-tree` shows no runtime overlap (TASK-042 runtime = accounting-command.js only); conflicts are
  append-only docs and the single `npm test`/`lint` line in package.json (union of both edits). A combined candidate
  changes the runtime closure, so TASK-042's pinned artifact fingerprints, wider CI count and packaged checks must be
  re-run on the combined tree before release. Android (Capacitor `webDir: www`) cannot open `?household=1`, so V1
  household is web-only unless the owner enables it by default.
web-release (owner direction, November 25 2026): controlled web-first release, `?household=1` kept, TASK-042 not
  bundled, Android next. Release candidate = `task-043` on production base b0bbc6f; Meal Prep production connection
  prepared on `task-043-meal-prep-activation` (not activated). Procedure and rollback: docs/RELEASE_TASK_043_WEB.md.
  Status stays `approved` (held): merge/push/deploy and Meal Prep activation need explicit owner approval.
### TASK-041 - Bounded recovery of historical orphan-heartbeat accounting envelopes
status: blocked
owner: codex
source: owner-direct
priority: P0
depends-on: none (owner-selected development baseline b0bbc6f)
files: accounting-command.js; www/accounting-command.js (generated parity mirror);
  accounting-orphan-recovery.test.js (new focused tests); package.json (test wiring only);
  TASK_041_LEGACY_TEST_EXPECTATIONS.md (separate legacy-test evidence, no expectation edits);
  CODEMAP.md only if code structure moves; DECISIONS.md (owner-approved preservation decision);
  CHANGELOG.md and TEST_REPORT.md append only; this entry.
context:
  Owner approval in this session on November 24, 2026: implement the confirmed P0 recovery issue
  from the completed baseline audit, in an isolated branch/worktree based on b0bbc6f, preserving
  evidence and making local Git checkpoints. Owner requires autonomous independent QA, addressing
  scoped blockers, and a maximum of two implementation/review cycles. No merge or deployment.
  November 24 owner decision resumes this task: accepts fact-preserving recovery after the single
  envelope replacement write, no unsafe restoration after unconfirmed readback, and reload/sign-in
  to clear the paused page. Recovery only in the existing locked drain path; no startup repair.
objective:
  Recover only envelopes whose historical provisionalObserved marker references an original
  ordinary Start retained solely in the same account's intake, without losing any original fact.
acceptance:
  - Validate the exact historical pattern and owner/uid/device/id/timestamp relationships;
    preserve original Start bytes, observation timestamps, accounting history and unrelated state.
  - Follow the audited design: durably retain the original observation using the existing intake
    format before replacing the invalid envelope. Before the single replacement write, failures
    preserve original envelope bytes. Afterwards, preserve every original fact in valid envelope
    and durable intake; unconfirmed readback stops safely without restoring the old envelope.
  - All other malformed envelopes remain fail-closed; no accounting schema or validation weakening.
  - Prove crash recovery, quota/readback failures, idempotence, restart and multi-tab safety.
  - Run focused tests red then green, relevant existing accounting regressions and npm test;
    retain exact results, including failures and limitations, in TEST_REPORT.md.
  - Keep root/www runtime parity; perform SELF_REVIEW.md and applicable QA.md checks.
  - Delegate fresh independent verification; address blocking findings within two cycles maximum.
  - Document the five stale staged-effects expectations separately, without changing legacy tests
    or introducing unrelated runtime changes; preserve local checkpoints and report final revision.
constraints:
  - Interactive, solo owner-direct implementation on task-041-orphan-heartbeat-recovery only.
  - Existing coordination, acknowledgment gates and original evidence remain authoritative.
  - No index.html changes or automatic startup repair. Document the accepted reload/sign-in limit
    and revised preservation contract in the existing project decision records.
  - No production access, credentials, real accounts, rules changes, deployment, push, merge,
    rollback adoption, unrelated feature changes or new infrastructure.
  - STOP if repair needs schema changes, weakened validation, unsafe concurrency, or a broader
    architecture/storage contract; report the exact blocker instead of guessing.
  - Stop after two implementation/review cycles if blocking findings remain; owner approves release.
verification:
  - Public coordinator interfaces with synthetic storage, fault injection and independently scheduled
    tabs; original historical corruption fixture; exact preservation and fail-closed assertions.
  - Existing accounting wall/storage/history/growth/capability tests; relevant local emulator/browser
    regressions; npm test; runtime-mirror --check; git diff --check; independent QA.
prior-blocker-resolution:
  Owner explicitly approved the independent cycle 1 review's revised guarantee in this session.
  No schema change or validator weakening authorized. Cycle 2 fresh Claude implementation QA
  completed APPROVE with no blocking findings; maximum two review cycles used.
qualification:
  Scoped implementation complete: locked exact-pattern repair, unchanged validator, root/www
  parity, focused recovery/fault tests and relevant local emulator/browser regressions passed.
  See TEST_REPORT.md TASK-041 owner-decision implementation qualification for exact evidence.
blocker:
  Release qualification remains blocked: full npm test stops at the same three pre-existing
  Obsidian CLI test-vault fixture failures reproduced before runtime edits. Unrelated repairs
  are outside this task. The five separately documented staged-effects expectations also remain
  unchanged and failing on both baselines. No new scoped regression or unresolved QA finding.
  Owner must resolve or explicitly disposition broader baseline test failures and approve release;
  do not merge, push or deploy this local checkpoint. No further review cycle started.

### TASK-042 - Local release qualification and baseline test maintenance
status: blocked
owner: codex
source: owner-direct
priority: P0
depends-on: none (owner explicitly selects local candidate b18cc52; no merge required)
files: test.js (Obsidian test fixtures only, if proven necessary);
  accounting-hazards/staged-effects.test.js (five obsolete quota expectations and safety assertions);
  package.json (existing-suite test wiring only); CHANGELOG.md and TEST_REPORT.md append only;
  tests/accounting-staged-effects.spec.js and tests/zz-perf-profile.spec.js (qualification fixtures only);
  .github/workflows/ci.yml and existing release-check scripts (verified counts/artifact checks only);
  this entry; generated local qualification evidence outside runtime.
context:
  Owner instruction in this session, November 24, 2026: accept TASK-041 checkpoint b18cc52 for
  release qualification, compare three Obsidian failures against clean b0bbc6f in equivalent
  environments, correct only obsolete quota expectations, restore the full run with existing
  tooling/fixtures, execute full tests and required checks, preserve separate local checkpoints.
  Owner continuation in this session: autonomously resolve remaining baseline test failures,
  CI/artifact checks and Android packaging where possible, preserving reviewed runtime; independent
  QA when needed. Existing-tool native project generation is allowed for local packaging only,
  with cached dependencies/toolchains; no installs, remote services or artifact substitution.
  November26 owner amendment supersedes the prior missing-toolchain installation restriction:
  install/download only the necessary local SDK36, Gradle8.14.3 and Android Gradle Plugin build
  dependencies from official trusted sources. Delegate execution and independent verification
  through T3. Complete real APK/package62 qualification, independently verify Stop attribution,
  propose explicit wider-performance disposition without waiver/workload/assertion weakening,
  compare with current main including merged Household My Day, and prepare device/hosted-CI evidence.
  No application runtime, release configuration, Firebase, production or secret changes; no push,
  merge or deploy. Reconciliation is read-only comparison/integration planning, not adoption.
objective:
  Remove verified test/environment blockers without altering reviewed runtime, then report
  evidence-backed release readiness and outstanding packaged/device/owner requirements.
acceptance:
  - Compare original Obsidian failures on clean baseline export and candidate using the same
    Node/platform/temp/dependency environment; distinguish fixture/environment issues from regressions.
  - Correct only obsolete storage-quota throw expectations, asserting exact retained outcomes,
    original identities/bytes/timestamps, no premature callback/publication, exactly-once recovery;
    retain readback-failure rejection checks and all other safety assertions.
  - No skipped/deleted tests, hidden failures, safety bypasses or unrelated runtime changes.
  - Run full npm test and existing required CI/release checks where tooling is available; preserve
    failures/counts and explain every blocked gate. Document real-device acceptance requirements.
  - Keep TASK-041 runtime byte-identical to b18cc52; any newly proven runtime fix requires renewed
    independent QA and a separate explicit scoped contract, not a silent test workaround.
  - Test maintenance stays on its own local branch/checkpoint; final report GO/NO-GO with evidence.
  - Qualify fixture fixes against baseline/candidate without weakening semantic/user-action assertions;
    verify collected CI counts and exact artifact fingerprints, with independent QA before adoption.
    Attempt existing local Android build tools only; report unavailable SDK/cache/device gates precisely.
  - November26 amendment: real debug APK and62 packaged cases with exact source/manifest hashes;
    independently verified attribution and explicit unapplied performance-test disposition;
    read-only current-main/Household comparison, plus honest device and hosted-CI evidence gaps.
    Keep NO-GO until all required gates pass; involve owner only for decisions/devices/boundaries.
constraints:
  - No production, real-account/data/credentials access, Firebase rules edits, push, merge or deploy.
  - No new infrastructure or broad architecture investigation; synthetic loopback emulators only.
    Necessary Android toolchain downloads/installations are locally authorized from official trusted
    sources; no shared existing dependency target, application runtime or release-config changes.
  - STOP on an actual permission/security boundary or a verified gate requiring unavailable
    resources, after completing independent feasible qualification work. Do not weaken checks.
verification:
  - Baseline/candidate original test.js comparison; focused staged-effects red/green with a
    baseline cross-check; complete npm test; lint/parity/rules/functions checks; CI-required
    emulator/browser/worker/artifact checks or exact unavailability evidence; git diff --check.
blockers:
  November26 real APK build and original package62/62 PASS; fresh independent extraction/signature/
  provenance verification and second62/62 PASS. Toolchain blocker resolved with official scoped
  installs; no runtime/release-config change. Required wider capacity gate stays red: original
  GROW35 snapshots show a page-held failed capture, not proof of a durable Stop. Coordinator
  PathB is lost after page loss and device-safe toast misleads; PathA is durable. Pre-existing is
  not waived. Keep original workload40/all waits/default-off compaction and ledger unchanged;
  separate red-zone capacity/durability/truthful-status fix requires owner approval. Main0ff39ec
  includes Household absent from qualified source c7c6eb9; only read-only reconciliation performed,
  no combined candidate qualified or merge/adoption authorized. Device access disabled; physical
  acceptance and candidate-hosted CI remain unperformed. SDK install authority is not release,
  runtime-fix, integration, remote-write or real-data device authority. See Nov26 completion report.
  Runtime remains b18cc52. No merge, push, deploy, production or release-config change authorized.

### QUEUE-20261126 - Owner-authorized TASK-041/042 engineering queue (read this first)
source: owner-direct
context:
  Owner message, November 26 2026 19:06 UTC (thread "ChronaSense Development Status Review"), re-affirmed in
  thread "Recover ChronaSense Engineering Queue" after a provider HTTP 400: standing authorization to run a
  bounded queue for TASK-041/042 including the storage durability issue, in dependency order: (1) smallest
  reliable storage-capacity/durability fix that never falsely reports a capture as durably saved and preserves
  or clearly surfaces unconfirmed captures, with proven failure/recovery; (2) integrate with current Household
  main; (3) independent verification, accounting regression, wider workload, Android packaged tests;
  (4) resolve genuine required CI failures without weakening tests or hiding failures; (5) prepare physical-
  device acceptance and final release evidence. Delegate implementation and independent review through T3;
  advance automatically when dependencies pass; fix in-scope regressions without asking; record unrelated
  issues under `deferred` below.
  Execution order note (Tech Lead): integration (2) is done FIRST as TASK-044 so the durability fix is built
  and qualified once on the combined tree. The owner's required outcomes are unchanged.
working-branch: task-044-durability-integration (worktree .t3/worktrees/Time-audit/task-044-durability-integration),
  based on origin/main 0ff39ec + task-042-release-qualification a5de93e. Local only; never pushed.
evidence-root: D:/ChronaSenseQualificationEvidence/20261126-queue/<task>/
environment (mandatory for every run on this machine):
  - C: is ~100% full (about 1.8 GB free). Put all temp, build and evidence output on D:.
  - Set TMP and TEMP to the long canonical path D:\ChronaSenseQualificationEvidence\20261126-queue\tmp. The
    default 8.3 alias (C:\Users\DEVLAB~1\...) makes 23 Obsidian canonical-path fixtures fail (environmental,
    already documented in TASK-042; not a code regression).
  - node_modules in the worktree is a junction to task-043-household-my-day/node_modules (identical
    package-lock). Android toolchain: D:/ChronaSenseToolchains/task042-20261126.
dependency-rule (owner instruction overrides AGENTS.md startup step 4 for QUEUE-20261126 tasks only):
  The owner forbids merging to main AND instructs automatic advancement when dependencies pass
  (Decision Priority 1: human instructions). Within this queue a `depends-on` task is satisfied when its
  commits are on branch task-044-durability-integration and its entry records passing verification with
  status `approved` (red zone, held for owner merge) or `done-local`. Nothing in this queue is merged to
  main; the owner merges the whole queue once at final release approval. All other gates still apply.
hard-stops (owner-only):
  - No push to main, merge, PR merge, production deploy, release-gate bypass, waiver or allowlist entry.
  - No production data, Firebase/security rules, credentials, secrets, or deployment-config changes.
  - Physical-device participation, security-sensitive decisions, irreversible actions: flag to the owner and
    continue other independent work.
deferred (unrelated issues found during the queue; not in scope):
  - The TASK-043 entry still says status `approved` although PR #27 merged 0ff39ec; closure doc update pending.
  - Local `main` checkout (b0bbc6f) is behind origin/main 0ff39ec; fast-forward is an owner/operator action.
  - HANDOFF.md is stale (2026-07-21); regenerate at the next clean checkpoint.
  - C: drive is full; owner housekeeping recommended (affects every tool on the machine).

### TASK-044 - Integrate TASK-041 runtime and TASK-042 qualification onto Household main
status: approved
owner: claude
source: owner-direct (QUEUE-20261126 item 2)
priority: P0
depends-on: none
files: merge commit only; package.json (union of test wiring); CHANGELOG.md/TEST_REPORT.md append; this entry.
objective:
  One local tree that contains Household My Day (0ff39ec) and the TASK-041 accounting runtime + TASK-042 test
  maintenance, with no behavior lost from either side.
acceptance:
  - Merge 9eb6cf2: accounting-command.js + www mirror byte-identical to b18cc52; every Household file
    byte-identical to 0ff39ec; package.json = main's scripts/lint plus the two accounting test files in `npm test`.
  - runtime-mirror --check passes; full npm test on the combined tree with exact counts recorded; any failure
    classified (pre-existing on 0ff39ec vs new) with evidence.
constraints:
  - No source edits beyond conflict resolution. Pinned artifact fingerprints and wider counts from c7c6eb9 are
    expected to be stale for the combined runtime; refreshing them belongs to TASK-046, not here.
verification:
  - node scripts/runtime-mirror.mjs --check; npm test (long-path TMP); git diff --check; byte comparisons.
result (Nov26): PASS. accounting-command.js + www identical to b18cc52; no Household file differs from 0ff39ec;
  runtime-mirror OK (111 files); npm test exit 0: 2561 node + 455 custom passed, 0 failed, 1 existing opt-in skip
  (3016 vs 3003 on c7c6eb9 = +13 Household tests). Default 8.3 TMP run had 23 Obsidian path failures that also
  reproduce on the qualified c7 worktree (environmental). Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-044/.
  Red-zone runtime: held `approved` (owner merges the queue at release).

### TASK-045 - Capture durability, storage capacity and truthful save status (red zone)
status: approved
owner: codex
source: owner-direct (QUEUE-20261126 item 1)
priority: P0
depends-on: TASK-044
files: accounting-command.js; index.html (accounting status/toast/storage-full sections only, via CODEMAP);
  storage.js only if the diagnosis proves it necessary; www/ mirrors; new focused tests; DECISIONS.md;
  CODEMAP.md if structure moves; CHANGELOG.md/TEST_REPORT.md append; this entry.
context:
  The TASK-042 Nov26 independent Stop review (TEST_REPORT "superseding independent Stop attribution"; raw at
  C:/Users/DevLabs-Test/AppData/Local/Temp/chronasense-task042-qualification-20261126/stop-independent-review/,
  incl. coordinator-quota/quota-paths.review.test.cjs) proved: under the ~5.24M-char localStorage quota,
  ordinary Start/Stop growth (about 23-24K chars per pair at E=2489) hits the wall around GROW 35-38 because
  accounting history is unbounded and all compaction flags are default-off (index.html ~2778). Path A (slot
  durable, import fails) survives page loss. Path B (the capture write itself fails) leaves the operation only in
  the page-memory `failed` Map: it is lost on reload, while the toast still says "1 pending change is kept safely
  on this device" (count defaults to 1, index.html ~3426). The required wider spec tests/zz-perf-profile.spec.js
  (E=2489, PERF_OPS=0,40) has never passed hosted CI.
objective:
  Smallest reliable fix so that ordinary use at owner scale does not hit the storage wall within the required
  workload, a capture is never reported as durably saved unless it is, and an unconfirmed capture is either
  preserved durably or clearly surfaced (and protected against silent loss) until resolved.
acceptance:
  - Diagnosis first: record which bytes dominate growth and the chosen mechanism in DECISIONS.md before coding.
  - Capacity: the ORIGINAL unchanged tests/zz-perf-profile.spec.js (E=2489, PERF_OPS=0,40, all waits, one
    worker) passes on the combined tree. No workload shrink, skip, allowlist, quota bypass or assertion change.
    Any retention/compaction must never drop un-filed logged time or unacknowledged accounting facts; prove it.
  - Truthful status: no UI string claims "kept safely on this device"/durable unless a durable slot exists for
    that exact operation; page-held captures show an honest message with their real count.
  - Page-held (Path B) captures: either made durable through an existing safe mechanism, or the page warns before
    unload/navigation and keeps retrying, with the original id/input/timestamp flushed exactly once when space
    frees. Prove Path A and Path B failure, restart, multi-tab and recovery behavior with fault injection.
  - All existing accounting regressions (storage-full, wall-observation, orphan-recovery, staged-effects,
    capability, history-cut) and full npm test pass; root/www parity; Hard Rules 4/6/7/8/9 untouched.
  - Independent review (separate agent) APPROVE with no blocking findings; at most two fix/review cycles before
    escalating. Gate on approval: `approved` (red zone), never `done`.
constraints:
  - No entry schema, RTDB rules, Firebase config or credential change. No startup auto-repair. No new
    infrastructure or dependency. STOP and record the blocker if the only fix needs a schema/rules change.
verification:
  - Focused tests red then green; npm test; npx playwright test tests/zz-perf-profile.spec.js --workers=1
    unchanged; accounting browser specs; runtime-mirror --check; git diff --check; SELF_REVIEW.md + QA.md.

### TASK-046 - Combined-tree qualification: accounting, wider workload, release artifacts, Android packaged
status: approved
owner: codex (Claude finished implementation/testing Nov26 after Codex quota exhaustion; unavailable until Nov29)
source: owner-direct (QUEUE-20261126 item 3)
priority: P0
depends-on: TASK-045
files: test expectation pins only where the runtime legitimately changed (release-artifact pins, scripts/ci-*
  expected counts), each change justified byte-for-byte; CHANGELOG.md/TEST_REPORT.md append; this entry.
objective:
  Full local qualification of the combined candidate with fresh independent verification.
acceptance:
  - npm test; mandatory accounting suite; full wider browser suite (all shards, incl. zz-perf-profile and the
    household spec) compared with the recorded failure ledger; rules/functions/worker checks.
  - Rebuild release artifacts from the exact candidate commit with the existing script and toolchain; refresh pins
    with justification; packaged suite (62 or the collected count) PASS; independent APK extraction/parity/
    signature check.
  - Mixed-workload headroom (from TASK-045 review MAJOR): with E=2489, drive a realistic mix of Start/Stop,
    heartbeat pings, automatic logs, edits, Focus and break/away commands through the real app (same harness
    style as tests/zz-perf-profile.spec.js, as a scratch/evidence probe, not a required spec) and record stored
    characters per day-equivalent and projected days until the ~5.24M wall. Measurement only; no runtime change.
  - An independent reviewer reruns key gates and APPROVES. No expectation edit that hides a behavior change.
verification:
  - Exact commands, counts, hashes and evidence paths in TEST_REPORT.md.
result (Nov26): ready for review. Pins committed in 0dc2a07 (WIDER_COUNT 1107 and the web/bundle trees; independent
  byte review APPROVE). npm 3016/0, rules/fence/mutation, Worker 55/55, release/APK parity/signature, packaged 62/62,
  perf-profile 1/1, durability 3/3, wider 1107 aggregate classifier PASS (0 outside the ledger), Household 11/11 (HEAD
  and pre-TASK-045). Headroom: about 7 day-equivalents at E=2489 (review F1 wording fixed). OPEN for reviewer: mandatory
  490 is not clean. accounting-staged-effects.spec.js:1474 (Focus terminal Learning frontier, break phase not restored
  after reload within 30s) timed out in 2/5 HEAD shard-2 runs and 0/3 pre-TASK-045 runs, and did not reproduce in
  isolation (0/100 on each tree). It is unattributed and not waived. Reviewer decides between TASK-045 rework and
  TASK-047. Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-046/.

### TASK-047 - Resolve genuine required CI failures for the combined candidate
status: approved
owner: codex (Claude implemented/tested Nov26 while Codex is out of quota until Nov29)
source: owner-direct (QUEUE-20261126 item 4)
priority: P1
depends-on: TASK-046
files: as proven necessary by each failure, within accounting/household/test-fixture scope; this entry.
objective:
  Every required CI job (.github/workflows/ci.yml, scripts/ci-*) green locally on the candidate; each previously
  failing job either fixed at its real cause or documented as an environment limitation with evidence. Hosted CI
  on the candidate requires a push, which is an owner action; prepare the exact command.
known inputs (from TASK-046 review, Nov 26):
  - Required-CI flake: tests/accounting-staged-effects.spec.js:1474 "Focus terminal Learning frontier survives
    interrupted receipt, reload and delayed Stop ACK" fails ~1 in 4 full shard-2 runs on both HEAD and 6029be3.
    Root cause (review/VERDICT in task-046 evidence): route.fetch() runs before the Stop is held, so after reload the
    `break` phase is visible only ~90 ms; the wait on pomodoroPhase==='break' can miss it. Fix the TEST at its root
    (hold the Stop before it reaches the emulator, or assert a stable restored state) without weakening what it
    proves. Proof: the 200 ms-pause variant passes, plus repeated full shard-2 runs (one worker, quiet).
  - TEST_REPORT correction: archive warm-up runs only under the explicit history-cut flag (index.html:2909), not
    by default.
constraints:
  - No skip, retry inflation, allowlist/known-failure additions, timeout padding without root cause, or waiver.
verification:
  - Local reproduction of each required job; independent review of every fix.
result (Nov26): Focus flake FIXED and ready for review. Commit 3d8c9f9 changes only that test: the Stop is held before it
  reaches the emulator, and the test now also asserts that it is resubmitted and held across the reload. The 200 ms-pause
  variant was 8/8 red before the fix and 20/20 green after. Quiet shard 2 passed 5/5 at 264/264, and `required 490` PASS x5.
  The other required jobs reproduce green on 3d8c9f9: rules, packaged pins + 62/62, Worker 55/55 + bundle, wider 1107 with
  0 outside the ledger, and npm test 3016/0 on reruns. Hosted-only steps (Ubuntu setup, npm ci, online Gradle build) are
  documented as environment limitations. The archive warm-up correction is appended in TEST_REPORT. The owner's hosted-CI
  push command is in TEST_REPORT (not run; the branch upstream is origin/main, so never use a bare `git push`).
blocker: the required `unit` job (npm test) is intermittently red, outside TASK-047 file scope.
  `scripts/life-ledger-sync-worker.test.js:340` Finding 3 ("exactly one contender obtains execution authority") fails about
  5/40 whole-file runs on the candidate and 4/40 on origin/main 0ff39ec (pre-existing; worker and test are byte-identical).
  Root cause: a time-of-check/time-of-use race in `acquireLock()` (scripts/life-ledger-sync-worker.mjs:168-201). The
  staleness verdict comes from an earlier read, but the takeover rename moves whatever lock is present, so a late
  contender renames the winner's fresh lock away and both proceed. The fix is Life Ledger worker runtime code, so it needs
  a Tech Lead/owner scoping decision (new task or a TASK-047 scope extension). No skip, retry or ledger entry was made.
  Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-047/ (gates/, lock-probe/).

### TASK-048 - Physical-device acceptance kit and final release evidence
status: approved
owner: claude
source: owner-direct (QUEUE-20261126 item 5)
priority: P1
depends-on: TASK-047
files: release packet under docs/ or the evidence root; STATUS.md; this entry.
objective:
  A release packet the owner can approve in one pass: candidate SHA, artifact hashes, gate table with evidence
  links, rollback target, and a short physical-device checklist (Android debug APK on a dedicated empty
  profile/device; web on a phone browser) covering Start/Stop, storage-full honesty, reload with a page-held
  capture, cross-device Stop and the Household view.
constraints:
  - Device steps need the owner (T3 device access disabled). Never uninstall or wipe a real-data install.
verification:
  - An independent reviewer confirms every gate claim links to raw evidence.
result (Nov26): packet ready for review at docs/RELEASE_PACKET_QUEUE_20261126.md (Claude implementer).
  - Runtime is byte-identical between the artifact build 120dba5 and the candidate da5c4d4. Later commits touch
    only ci.yml pins, docs, one test and the local Life Ledger worker, which is not in www/. The APK sha256
    f99b5a80…8dd6 was re-hashed for the packet.
  - UNVERIFIED items are flagged in the packet:
    - no independent review of the TASK-044 merge step;
    - rollback (downgrade) data compatibility was not tested;
    - native Google sign-in with the debug key;
    - the TASK-047 N3 raw log is missing.
    - "no accounting write failed" in the mixed probe covers only its rolling 400-write error window.
  - Review round 1 (Nov26): changes required (5 docs must-fixes); fixed by Claude (push order, device-profile
    isolation + P0 pre-check, storage copy wording in packet and PROPOSALS, 400-write window, this entry).
  - Not run: hosted CI and physical device. Both are owner actions; see packet §4b and §5.

### TASK-049 - Life Ledger sync worker stale-lock takeover race (unblocks TASK-047 unit job)
status: approved
owner: claude (implementer; Codex out of quota until Nov 29)
source: owner-direct (QUEUE-20261126 item 4 "required CI qualification"; Tech Lead scoping, Nov 26)
priority: P1
depends-on: TASK-047 (blocked on this; evidence in its TEST_REPORT section)
files: scripts/life-ledger-sync-worker.mjs (acquireLock/isLockStale/tryCreateLockFile only);
  scripts/life-ledger-sync-worker.test.js (new regression only; existing tests unchanged); CODEMAP.md lock-hardening
  sentence if the mechanism changes; DECISIONS.md if a non-obvious choice is made; CHANGELOG.md/TEST_REPORT.md; this entry.
context:
  TASK-047 found scripts/life-ledger-sync-worker.test.js:340 ("Finding 3") fails ~5/40 runs (4/40 on origin/main
  0ff39ec, byte-identical code), reaching required CI via `npm test`. acquireLock() (scripts/life-ledger-sync-worker.mjs
  ~168-201) judges staleness from an earlier read, then renames whatever lock exists NOW: a late contender can rename
  a winner's fresh lock away, so two workers proceed. Evidence: task-047 evidence lock-probe/ and gates/.
objective:
  At most one worker holds the lock at any instant, including when several contenders race the same stale lock; a
  live holder's lock is never broken; a crashed holder's lock is still recovered.
acceptance:
  - A deterministic regression test that reproduces the interleaving (fresh lock replaced between the staleness read
    and the takeover) fails on the current code and passes after the fix.
  - The existing test file is unchanged and passes in >=200 consecutive runs of `node --test
    scripts/life-ledger-sync-worker.test.js` (0 failures); the chaos/health/retention/restore/intervention tests pass.
  - No crash-recovery regression: a dead-PID or unparsable aged lock is still taken over; a process that dies
    mid-takeover cannot wedge the lock permanently.
  - Full npm test passes; lint passes.
constraints:
  - Life Ledger worker only (a local scheduled script; not the web/Android runtime, entry schema or RTDB sync).
    No new dependency. No timeout/retry padding or test weakening. Do not run the scheduler installer.
verification:
  - Red->green regression; 200-run loop; npm test (TMP/TEMP=D:/t); independent review APPROVE.

### QUEUE-20261126-B - Owner decision A+B (read this first for TASK-050..055)
source: owner-direct, 2026-11-26 thread message "my decision is A+B": implement Option A before this release;
  queue Option B as the next dedicated storage project; standing approval for local engineering, independent reviews,
  iterative fixes and testing within this scope; push the exact independently verified candidate to a NEW release
  branch for hosted CI with an explicit remote refspec (never the default push destination, never main); complete
  hosted CI and Android verification; prepare the device checklist naming only owner-required steps.
hard-stops (owner-only): merge, deploy, release-gate bypass, production data, Firebase security settings/rules.
dependency-rule: as QUEUE-20261126 (a dependency counts when its work is on this branch and its checks pass).
implementer: Claude (Codex out of quota until Nov 29); every change gets a separate independent reviewer.

### TASK-050 - Option A: bound all settled accounting history (red zone)
status: approved
owner: claude
source: owner-direct (QUEUE-20261126-B item 1)
priority: P0
depends-on: TASK-048
files: accounting-command.js; index.html (accounting history/archive sections only, via CODEMAP); www/ mirrors;
  focused tests; DECISIONS.md (#45 amendment or #47); CODEMAP.md if structure moves; CHANGELOG/TEST_REPORT; this entry.
objective:
  Smallest safe extension of the existing verified IndexedDB archive + locked history cut (DECISIONS #45) so that every
  settled, acknowledged accounting history kind (ping, scheduled/automatic log, save-entry/edit, Focus, break/away,
  undo, and any other kind found by audit) is eligible, leaving growth driven only by new entries themselves.
acceptance:
  - Per-kind audit first (in DECISIONS): for each history kind, what makes it settled; which dependency/source/effect/
    observation/receipt protections apply; which kinds must never be archived (and why). No kind archived while any
    pending op, unacknowledged fact, unfiled time, held evidence or UNKNOWN depends on it.
  - Same safety contract as #45: a record leaves the envelope only after its archive copy is read back and matches;
    IDB failure keeps everything; no schema/rules change; existing envelope/archive formats; no startup auto-repair.
  - Existing records preserved: forward migration from a pre-A state (0ff39ec-written and da5c4d4-written synthetic
    envelopes) loses nothing (prove entry digests, unfiled time and pending ops identical before/after).
  - Capacity: TASK-046 mixed probe rerun (same harness) shows per-day growth after the first cut and a projection in
    day-equivalents at E=2489; report history vs entry contributions. Target >= 30 day-equivalents; if not met, report
    the measured figure and why (that remaining growth belongs to Option B) — never shrink the workload.
  - Red->green focused tests per new kind; existing accounting regressions, npm test, mandatory 490, perf-profile
    unchanged, durability spec pass; root/www parity; Hard Rules 4/6/7/8/9 untouched.
  - Independent review APPROVE; at most two fix/review cycles before escalating. Gate: `approved` (held).
verification:
  - npm test; mandatory 490 (3 shards, one worker, quiet); zz-perf-profile + storage-durability specs; mixed probe;
    runtime-mirror --check; git diff --check.

### TASK-051 - Offline time-loss investigation (known failures F-1..F-5 and similar)
status: approved
owner: claude
source: owner-direct (QUEUE-20261126-B item 4)
priority: P0
depends-on: none (analysis on the TASK-048 tree in a separate scratch checkout; no runtime change)
files: docs/OFFLINE_TIME_LOSS_TRIAGE_20261126.md; this entry. No runtime or test change in this task.
objective:
  For every known-baseline failure in scripts/ci-known-failures.json that is shaped like lost/incorrect logged time
  (daily-use-reliability F-1..F-5 and any other entry), reproduce on the candidate, find the root cause, and classify:
  RELEASE-BLOCKING (this release can lose or corrupt time in ordinary use, including anything TASK-041/045/050 made
  worse or newly reachable) vs DEFERRED (pre-existing on live main, not worsened, with frequency/impact and a proposed
  fix task). Compare against live main 0ff39ec behavior.
acceptance:
  - Each case: repro command, observed vs expected, root cause (file:line), present on 0ff39ec? worsened? user impact,
    classification with rationale, proposed fix scope. Independent reviewer confirms classifications.
  - Any RELEASE-BLOCKING case becomes its own fix task (recorded by Claude) before release.

### TASK-052 - Requalification of the A candidate (capacity, durability, recovery, Household, migration, rollback)
status: approved
owner: claude
source: owner-direct (QUEUE-20261126-B items 2-3)
priority: P0
depends-on: TASK-050 (and any release-blocking fix from TASK-051)
objective:
  Independent full local qualification of the candidate after A, including synthetic forward-migration and rollback.
acceptance:
  - All TASK-046/047 gates on the new candidate (npm test, mandatory 490, wider classifier, household 11, packaged,
    worker, rules) with release artifacts rebuilt from the exact commit, pins refreshed with byte justification,
    independent APK parity/signature.
  - Reload/crash recovery: page-held capture, reload mid-archive-cut, kill during IDB write, multi-tab, at-wall.
  - Migration (synthetic data only, never real records): state written by 0ff39ec -> candidate (forward) and
    candidate -> 0ff39ec (rollback, i.e. archived history absent from envelope): no lost entries/unfiled time/pending
    ops, no crash, no false recovery modal; document any rollback limitation precisely.
  - Independent reviewer reruns key gates and APPROVES.

### TASK-053 - Hosted CI on a new release branch + Android verification
status: approved
progress (Nov27): independently verified candidate 5da38db6a720d16c5ba99a252a0e4d8f8ea544c7 pushed with
  `git push origin 5da38db…:refs/heads/release/queue-20261126-b-rc` (new branch; main untouched at 0ff39ec). Hosted CI run
  46071074246: SUCCESS, all 14 required jobs; hosted online Gradle build trees equal the pins (APK bytes equal; hash differs
  only by runner debug key). Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-053/.
  Android emulator (API 35, WebView 124, never signed in): install/launch/assets/offline-launch/storage facts verified
  (TEST_REPORT 580f033). Four pre-existing Android behaviours (same on 0ff39ec, not release-blocking) recorded in
  planning/PROPOSALS.md "Android durability follow-ups" for owner triage.
owner: claude
source: owner-direct (QUEUE-20261126-B items 5-6)
priority: P0
depends-on: TASK-052
objective:
  Push the exact independently verified candidate SHA with an explicit refspec to a NEW branch
  (`git push origin <SHA>:refs/heads/release/<name>`; never main, never a bare push), monitor hosted CI to completion,
  diagnose any hosted-only failure at root cause (fix via a reviewed task, re-push a new verified SHA to a new branch),
  and complete all Android verification possible without a physical device (hosted APK build vs local parity, packaged
  suite, emulator if available).

### TASK-054 - Physical-device acceptance checklist (owner steps only)
status: approved
owner: claude
source: owner-direct (QUEUE-20261126-B item 7)
priority: P1
depends-on: TASK-053
objective:
  Refresh the release packet and device checklist for the final candidate; list ONLY the steps the owner personally
  must perform, each with action / expected / record; everything else already done with evidence.
result (Nov27): docs/RELEASE_PACKET_QUEUE_20261126_FINAL.md (Claude implementer; old packet marked superseded).
  Candidate 5da38db (hosted CI 46071074246, 14/14); APK 15f0f778...f884 re-hashed, runtime identical to 5da38db
  (cd48824..5da38db touches no runtime path); 5da38db..2abbbf2 docs only. 11 owner-only device steps (§6).
  UNVERIFIED (packet §3.13): native Google sign-in with the debug key; physical-device behaviour; Android commit
  window (emulator only); signed-in launch after WebView cache eviction; TASK-044 merge-step review; TASK-047 N3 log;
  production-installed RTDB rules not re-read; hosted CI not run on the docs-only commits after 5da38db.
  Needs an independent reviewer to confirm every gate claim links to raw evidence. Gate when approved: held (release authority).
review (Nov27, independent): CHANGES REQUIRED, docs only. ~140 claims traced to raw evidence; 9 trivial fixes made in the packet/PROPOSALS (REVIEW.md TASK-054). Must-fix: (1) §5(c) automated/manual smoke steps not executable from $M (no node_modules; test:smoke = full Playwright suite with 297 known failures, no pass rule; no smoke URL); (2) §5(d) rollback guard breaks after any later main commit, and the revert-of-merge re-release consequence is missing. Gate after re-review: approved (held).
re-review (Nov27, independent, 25a458e): all 5be4a21 fixes verified (npm test exit 0 in worktree; www/ tracked; rollback safe). Two docs must-fixes (literal TAB in the §5(c)2 TMP path; §5(d) revert likely conflicts after the TASKS/STATUS done-marking commit, needs `revert --abort` + ask-Claude rule) fixed by Claude in the next commit exactly as specified. Gate: approved (held) - release-procedure doc for red-zone storage release; owner performs the merge.

### TASK-055 - Option B: one stored copy of time entries (next dedicated storage project)
status: todo
result (Nov27): plan written, docs/STORAGE_OPTION_B_PLAN.md (8d8c693): staged B1 (stop writing ta3-entries once a
  confirmed envelope exists) -> B2 (store physical records only, derive the entry list; two releases) -> B3/B4; C
  (IndexedDB) held until ~7,500 entries. Six owner questions in the plan; to be presented with final release approval.
owner: claude
source: owner-direct (QUEUE-20261126-B item 8) - queued, not part of this release
priority: P1 (next project after this release)
depends-on: release of QUEUE-20261126 (owner)
objective:
  Durable fix for duplicate time-entry storage: in steady state each entry is held three times in localStorage
  (envelope committed view, envelope physical records, `ta3-entries` compatibility cache; plus the first hydrate frame
  before the first cut). Plan: docs/STORAGE_OPTION_B_PLAN.md (design options, migration, rollback, verification).
acceptance (for the plan, written in this queue): design alternatives with trade-offs; chosen direction with entry
  schema/RTDB impact (must be none or explicitly owner-approved); forward + rollback migration plan with synthetic
  verification; capacity target; red-zone gate.
plan refresh (owner 2026-12-25 03:46 UTC, "yes to all three", question 3; PLANNING ONLY, no app code): bring docs/STORAGE_OPTION_B_PLAN.md up to date with
  20261224-reliability/DIAGNOSIS.md, TASK-115 and TASK-120 as reviewed. Start when the TASK-120 review is in and a stream is free.
  - [ ] Measured capacity today and after each step, for a device in use and a new one; the date each needs to be live (B2 before mid-February 2027), and whether going straight to IndexedDB is now better.
  - [ ] Proof plan: old and new versions side by side, crash at every write, rollback without losing time, two tabs, account switch. Entry and sync format unchanged, or named as an owner decision.
  - [ ] Atomic build tasks with release order; the six old owner questions reduced to those still open, each with a recommendation.
  - [ ] One page in plain words for the owner. The other Claude account reviews the plan. Nothing is built before the owner says yes.

### TASK-056 - Plan Tomorrow modal height test: sub-layout-unit float noise (wider CI flake)
status: approved
owner: claude (trivial test-only change, coordinator-implemented; independent review in the TASK-052 review)
source: owner-direct (QUEUE-20261126-B item 5-6: hosted CI must pass)
priority: P0
depends-on: TASK-052
files: tests/daily-command-center.spec.js ("Plan Tomorrow uses the approved desktop modal...") only; TEST_REPORT; this entry.
context: TASK-052 found the test failing 10/20 on the candidate and 8/20 on 0ff39ec with box heights like 672.0000267
  against <= 672: boundingBox() float noise from CDP quads; Chromium lays out in 1/64 px units.
change: compare against visualViewport.height - 48 (the value the app uses) with < 1/64 px allowance; also require the
  visual viewport not to exceed the integer viewport. Real overflow of >= 1/64 px still fails.
result (Nov27): first attempt (exact visualViewport comparison, no allowance) 11/20 - noise is in the box, not the
  viewport; final 30/30; mutant (CSS max-height 47.5px margin, i.e. 0.5 px overflow) fails with 672.5000267 vs
  < 672.015625. Evidence: D:/ChronaSenseQualificationEvidence/20261126-queue/task-056/.

### TASK-057 - Web-first release path and phone-browser acceptance (QUEUE-20261126 + B)
status: approved
owner: claude
source: owner-direct
priority: P0
depends-on: TASK-054
files: docs/RELEASE_WEB_PATH_20261128.md (new), docs/PROJECT.md (North Star), TASKS.md, STATUS.md

context:
  Owner message 2026-11-28 ("ChronaSense - Product Direction & Release Execution", section 3): release the qualified
  candidate on release/queue-20261126-b-rc without restarting it; determine the smallest safe WEB release path using
  existing tests and evidence; keep Android preserved but do not assume an APK; no weakened or silently bypassed
  checks, and any web-only gate change needs explicit justification and independent review; concise real-phone browser
  checks for the owner and Alyssa; preserve accounting durability, Household My Day, existing data and rollback safety;
  keep Option B (TASK-055) separate. No merge, deploy, Firebase change or gate bypass without explicit owner approval.
  Docs only (Claude-owned); the runtime stays 5da38db.

acceptance:
  - [x] Web path reuses packet section 5(b)-(d) unchanged; no CI/gate change (stated with evidence)
  - [x] Owner and Alyssa phone-browser checks are short, use the live URL after the push, never fill storage on a real account
  - [x] Pre-push PC checks cover cross-device take-over and Household; sync guard before any change
  - [x] Release blockers and rollback trigger stated
  - [x] Independent review approves (docs-only; gate `approved` held - it governs a red-zone release)

constraints:
  - No runtime change; `git diff --name-only 5da38db HEAD` must stay `.md` only
  - No push, merge, deploy or Firebase change

test steps:
  - [x] Independent review of every factual claim against packet/evidence/code
review (Nov28, independent, c376ddc): one must-fix (M1: live 2-minute timer check missing) fixed by Claude as specified (step 11 waits >= 2 min on the live PC, then reload). Gate: approved (held) - governs a red-zone release.

### TASK-058 - Reminder capability assessment (read-only) and smallest post-release improvement
status: done
owner: claude
source: owner-direct
priority: P1
depends-on: none (read-only); any resulting implementation task depends on the release merge
files: none changed by the assessment; report in D:/ChronaSenseQualificationEvidence/20261128-reminders/, conclusions to planning/PROPOSALS.md

context:
  Owner message 2026-11-28, section 4: read-only assessment of current reminders: what exists, whether it works with
  the phone locked and ChronaSense closed, what is missing, and whether Web Push, native Android notifications or an
  existing reminder service is the simplest dependable option (compare reliability, maintenance and friction; do not
  assume APK or PWA). Do not implement a new reminder system; queue the smallest justified improvement after release.

acceptance:
  - [x] Assessment with file:line evidence and UNVERIFIED marks
  - [x] One recommended smallest improvement queued for owner approval (PROPOSALS), not built
result (Nov28): docs/REMINDER_ASSESSMENT_20261128.md; proposal in planning/PROPOSALS.md "Task reminders". Nothing built.

### TASK-059 - Diagnose retained legacy data blocking second-device sync
status: blocked
owner: codex
source: owner-direct
priority: P0
depends-on: none (read-only comparison of production 0ff39ec and held release 670a5ee)
files: tests/legacy-second-device-sync.spec.js (new synthetic regression); index.html (accounting hydration only if required); storage.js (accounting sync only if required); accounting-command.js only if the proven fix requires it; generated www/ mirrors only if runtime changes; .github/workflows/ci.yml (focused regression registration/count and new runtime artifact pins only); CHANGELOG.md and TEST_REPORT.md append only; this entry.
context:
  Owner message 2026-12-01 in the interactive session explicitly authorizes root-cause investigation,
  synthetic reproduction on 0ff39ec and 670a5ee, smallest necessary local fix if the release does not
  solve it, and independent verification. PC reports synced; phone browser reports retained legacy
  source needing resolution and lacks confirmed PC entries. Release remains held and immutable.
  Owner follow-up in the same session: simplify the incident around the personal-execution North Star.
  First verify Chronasense test in authoritative Firebase under the correct room using read-only access.
  Phone inspection only if necessary AFTER server verification, with minimum interaction explained and
  fresh explicit consent before phone access. Classify remote data, local recovery, or UI projection;
  fix only the demonstrated cause or safely recover, independently verify with a focused regression,
  then resume existing release qualification without expansion. After resolution, assess existing sync/
  recovery mechanisms read-only for necessity versus redundancy/maintenance cost. No refactor,
  deletion, safeguard weakening, architecture rewrite, or deployment without approval. Routine future
  releases must not depend on the owner debugging devices. This follow-up governs all remaining work.
objective:
  Establish the exact warning and blocked-read cause, compare both pinned versions, and provide the
  smallest safe recovery or local correction without sacrificing uncertain phone records.
acceptance:
  - Confirmed server records become visible on the second device, with no missing/duplicate entries.
  - Unresolved phone-only records remain preserved, including reload and reconnect.
  - No false saved/synced status and no bypass or automatic Keep server version.
  - Both pinned versions are tested with synthetic data; existing release is preferred if sufficient.
  - Any necessary correction has independent verification and recorded test evidence.
constraints:
  - No production data writes, deployment, push, merge, clearing storage, or mutation/replacement of 670a5ee.
  - Prefer no code change; any local runtime correction stays within the proven accounting sync defect.
  - Stop and record a blocker for a required schema, security-rule, destructive recovery, or architecture decision.
verification:
  - Deterministic loopback synthetic two-device reproduction against exact Git runtime bytes from both pins.
  - Assert original retained source survives, server entries display once, status remains honest, and reload/reconnect recover.
  - npm test plus targeted regressions and independent verification; record failures without weakening checks.
blocker:
  Proven local quota/projection defect; authoritative Firebase contains the exact December 2 target
  and consented phone capture confirms the correct UID/database and received target, with no committed
  projection. Both immutable production0ff39ec and held release670a5ee reproduce the large-bootstrap
  visibility failure. Original source/intake bytes remain durable, including3217 physical records.
  Separate fix code checkpoint cc012ac4b9af82cd790816c0a56b8c2aa95215ca (based on670a5ee) changes
  ONLY hydrateAccounting and retainUnconfirmedCompatibilityCaches plus the www mirror. Compact
  confirmed refresh and exact durable-source reuse avoid duplicate quota pressure without resolving
  uncertain legacy records. Independent Codex APPROVE: focused6/6 and ownership/retention guards14/14.
  Final local qualification PASS: mandatory496/496, packaged62/62, npm test exit0 with documented
  TMP/TEMP=D:/t; parity111 files, rules/shared checks and static scope checks pass. Prior failed/draft
  evidence is retained. Final build manifest/code commit cc012ac; CI pins match produced artifacts.
  Primary worktree/branch: task-059-legacy-sync-fix. Original task-059-legacy-sync worktree is preserved.
  Read-only maintenance assessment recorded in TEST_REPORT.md; no refactor or next task started.
  Remaining: owner permission to publish this separate branch for hosted CI (standing no-push rule),
  then required hosted gates and separately approved rollout/recovery with actual-phone post-check.
  Phone inspection consent was READ ONLY: no phone reload, recovery choice or app changes performed.
  Actual affected-phone resolution is NOT yet established; uncertain legacy warning may remain valid.
  No push, merge, deployment, production repair write, clearing or modification of670a5ee authorized.

### TASK-060 - Household My Day as the normal home page
status: review
owner: codex
source: owner-direct
priority: P1
depends-on: none (base main394a22c already includes Household My Day and TASK059 fix)
context:
  Owner approved in this interactive session2026-12-02: prepare locally the proposed bounded change
  making Household My Day the default homepage, connecting existing shared tasks and Meal Prep food,
  testing it before a separately approved deployment. Earlier homepage direction: own tasks,wife's
  tasks,availablefood should be the landingpage. Preserve prior work and pausedphonecleanup separately.
objective:
  Normal home URL shows the existing three-section Household view without a special querystring;
  reuse existing read-only partner/food authorities and prepared Meal Prep activation configuration.
files:
  household-my-day.js; household-meal-config.js(new,from existing activation branch); index.html
  (Household script loading only); generatedwww mirrors; tests/household-my-day.spec.js;
  tests/household-env.mjs; household-home.test.js(new); package.json(test/lint registration only);
  tests/accounting-account-successors.spec.js and tests/accounting-qualification-closure.spec.js
  (qualification-only Auth shim multi-listener correction;all assertions/protocol checks unchanged);
  CODEMAP.md(activation description only); .github/workflows/ci.yml(two verified artifact pins only);
  CHANGELOG.md and TEST_REPORT.md append only; this own TASKS.md entry.
  Owner-approved bounded extension (2026-12-02): storage.js (one Household refresh callback in
  existing account-reset path); tests/daily-command-center.spec.js, tests/my-day-daily-workflow.spec.js,
  tests/planning-continuity.spec.js (selector scoping only). No stored-data/sync-rule/assertion changes.
acceptance:
  - Normal landing URL renders own tasks,partner sharing state and available food connection.
  - Existing ?household=1 links still work;timer/timeline and task Start/Stop/Done remain accessible.
  - Partner tasks remain read-only and consent-gated;MealPrep remains separate-auth and read-only.
  - Prepared production MealPrep config included for normal production web home,never local/test hosts.
  - Existing synthetic household tests exercise normal URL;focused default/config tests and npm test pass.
constraints:
  - Owner follow-up authorizes prepared metadata and feature-branch publication/hostedCI only.
  - No main merge,deploy or live account access/data/config changes.
  - No phonecleanup,OptionB,Android/reminder work,architectural rewrite or automaticsharing/sign-in.
  - Stop on a required external permission/security/config decision;record any live integration limits.
verification:
  - Node origin/config regression;real SDK household emulator suite on normal URL;runtime parity/lint.
  - npm test in existing release TMP/TEMP environment;focused accounting regression as relevant.
  - Self-review and QA checks;handoff statusreview with local evidence and separate deployment hold.

result:
  PASS local:Household12/12;targetedaccounting14/14;Nodeconfig/wiring11/11;npmtestexit0;
  lint0errors/172existingwarnings;runtimeparity112files. No storage/protocol/rules changes.
  DefaultURL shows existinghouseholdhome;bookmarks work. Separatefoodsignin/partnerconsent preserved.
  Before publication:independentreview,maintainerCODEMAPactivationnotebookkeeping,newartifactpins,
  fullreleasequalificationandexplicitownerdeploymentapproval. No productionactivation/phonecleanup.
  Full496gate onfc47391:478pass/18fail,allaccountswitching. These twofixtures heldonlyoneAuth
  listener;defaultHousehold addsalegitimatesecondlistener,overwritingtheappAuthcallbackinshims.
  Correctfixtures tosupportmultiplelisteners/unsubscribe,matchingtheSDK;no assertionloosening,
  no productionAuthchanges. Focused18andfull496rerunrequired;newindependentreviewbeforehandoff.
  Evidence:D:/ChronaSenseQualificationEvidence/20261202-household-home/.

qualification:
  Finalruntimeunchangedfromfc47391;twoAuthfixtureobservercorrections independentlyapprovedonboth
  Standards/Specaxes. Finalfull496/496PASS,packaged62/62PASS,focused18/18PASS,0failed/0skipped.
  All112builtwebfiles matchGitblobs;newweb/bundlepinscalculatedandactualbuildverified;rulesunchanged.
  Earlier478/18andD:I/O/zero-countfailuresdisclosedinTEST_REPORT;no assertion/gateweakening.
  Stablefinalproof:C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task060-qualification-r3/.
  publication-metadata.patch there preparesonlyCODEMAPwording+2CIhashpins;NOTappliedbecauseoutside
  originalimplementationfilelist. Owner nowexplicitlyapprovedpreparedmetadata+featurebranchpush
  forhostedCIonlyinthissession. Appliedonlyrevieweddescription+twoverifiedpins;hostedCIpending.
  No merge/deploy orliveaccountaccess authorized. LiveMealPrepAPI/
  AppCheck/referrer/accountsignin+partnerconsentremainpreproductionlimits. Productionmain394a22c.

qualification-correction:
  Owner-approved bounded correction applied; fresh Standards and Spec APPROVE.
  npm test/lint exit0;112file parity PASS;mandatory496/496 and Household12/12 PASS.
  Formerly failing wider134 pass sequentially;sole priority timeout passes unchanged alone24.1s.
  Earlier failures preserved in TEST_REPORT and C: evidence; full hosted classifier still required.
  Independent account-reset hook clears food/partner despite unrelated panel failure with clock paused.
  Fresh artifact build/pins and hosted qualification next; no production approval/merge/deploy.
  Evidence:C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task060-qualification-r3/.

### TASK-061 - Shared household execution homepage
status: review
owner: codex
source: owner-direct
priority: P1
depends-on: none (production base4170c5f includes TASK060)
context:
  Owner instruction in current interactive session2026-12-02 approves revised design plus final
  hierarchy: compact date/planning header and active timer, own priorities and visible incomplete
  partner tasks first; Don't Forget and Quick Capture immediately below. One bounded UI task.
objective:
  Consolidate My Day into one responsive household execution surface using existing authorities/actions.
files:
  household-my-day.js; household-my-day.css; index.html (asset versions and UI-only anchors if needed);
  daily-command-center.js (UI-only wiring if necessary); generated www mirrors of touched runtime;
  tests/household-my-day.spec.js; tests/household-env.mjs (synthetic fixtures only);
  household-home.test.js; CODEMAP.md (UI anchors only); CHANGELOG.md and TEST_REPORT.md append-only; this own TASKS.md entry.
acceptance:
  - Own Do First and up to3 priorities; direct Start/Done; no duplicate hero/task presentation.
  - Partner incomplete shared tasks visible alongside own on desktop, directly below on mobile;
    completed subset expandable, honest shared progress/freshness, consent/read-only/account fencing.
  - Compact existing tomorrow preparation and planning streak near top, no redundant bottom streak.
  - Idle small timer access; active persistent task/elapsed/Stop strip including unplanned work;
    existing Focus/break/away/remote takeover and all tracking tools remain accessible.
  - Separate Don't Forget from existing commitment authorities; existing empty-plan carry/adoption
    controls preserve explicit choice without auto planning. Quick Capture directly below task areas.
  - Food bounded ready meals, no pantry inventory; full inventory stays in Meal Prep.
  - Collapse detailed tracking/timeline/reviews/secondary surfaces; no stacked duplicate dashboard;
    accounting/sync blocking warnings stay visible. Desktop/mobile keyboard/touch practical.
constraints:
  - No push/merge/deploy without separate owner approval. No accounting/storage/auth/rules/data or
    architecture changes; no new recommendation/notification infrastructure or real-account writes.
  - Preserve all existing records, consents, separate Meal Prep authentication and prior evidence.
  - Stop only for genuine functional/safety blocker; no additional design cycle.
verification:
  - Focused real-SDK synthetic Household interaction suite on normal URL: hierarchy, own/partner tasks,
    completion, unplanned/planned timer, empty/overdue states, capture, planning, tools, consent,
    sign-out/account isolation, meal bounds, mobile layout and keyboard; no production requests.
  - npm test, lint, root/www parity and diff check; self-review/QA; independent Standards+Spec review.
  - Record failures honestly; preserve assertions outside intentionally superseded UI expectations.
followup-priority:
  After this UI release: dependable consent-based task-specific nudges. CORE unresolved requirement,
  not implemented here. Existing generic nudge is short-lived encouragement, not dependable delivery.
  Separate future scope/approval required; no new execution task or notification infrastructure now.

result:
  Local UI candidate complete: focusedHousehold19/19,account-switch18/18,npmtestexit0,lint0errors,
  172existingwarnings,112fileparity,diffcheckPASS. Independent Standards/Spec review findings resolved
  and covered by focused mode/idle tests; no separate post-fix reviewer approval claim.
  No accounting/storage/auth/notification/Firebase changes; index only2assetversions; no push/deploy.
  Hosted release qualification/artifact metadata and separate owner deployment approval remain required.
  Evidence:C:/Users/DevLabs-Test/Documents/ChronaSenseIncidentArchive/task061/.

qualification-corrections:
  Owner approved exact0287825 feature push and required hosted qualification in the current session,
  including independent review of necessary corrections. Initial run46988469008 proves actual web
  and APK bundle hashes, but old expected pins prevent packaged62 from running. Wider outsider
  failures include navigation to newly collapsed tools and removed duplicate planning controls.
  Allowed correction scope: .github/workflows/ci.yml (only verified web/bundle pins);
  tests/my-day-tools.mjs (user-visible secondary-tool navigation helper); affected existing wider
  specs (navigation/visible replacement selectors only, preserving behavioral/data assertions,
  baseline keys, counts and gates). No runtime correction without a demonstrated functional defect.
  Preserve0287825 as ancestor and requalify any corrected candidate; no merge/deploy authorized.

qualification-result:
  HOLD exact028782577700ca42fc89e7d8a1720d244f7fc9ad, run46988469008 (all14jobs finished).
  Accounting496/496pass0skip. Wider1111:552pass559fail0skip; unchanged classifier reports
  258outsidebaseline,299known,2history-only,15baseline now passing. Packaged actual build
  succeeded, but old expected web/bundle pins blocked all62packaged specs; no packagedPASS claim.
  Full seven artifacts and14joblogs preserved at task061/hosted-46988469008-summary.md and
  hosted-46988469008-qualification.json under ChronaSenseIncidentArchive. Expected main remains
  4170c5fe35e3a9bb5f9ac91d584ffcc63d6de3f5; remote feature and localHEAD remain exact0287825.
  Local partial qualification corrections are UNCOMMITTED/UNPUSHED: two verified metadata pins,
  test-only helper and13legacy spec navigation updates. No runtime changes. Representative red2/2
  now pass2/2; exploratory82outside-baseline subset gives76pass6fail, not full qualification.
  These partial changes do not resolve all258; remaining failures must not be waived/rebaselined.
  Focus repeated-reopen case also failed3/3 on unchanged production4170 in isolated synthetic
  comparison checkout; eventual-count diagnostic still failed. This does not establish root cause
  or authorize an accounting change. No source fix, baseline edit, reset, merge or deployment.
  STOP: candidate fails required gates; preserve local partial correction evidence for bounded follow-up.
  Independent fresh Standards+Spec review APPROVE partial metadata/navigation patch only (0blockers);
  no release approval. Patch+SHA/review archived in partial-correction-independent-review.json.

qualification-recovery-authorization-2026-12-03:
  Owner explicitly authorizes one bounded recovery of this existing implementation: group all258
  outsiders by proved root cause; distinguish actual interaction/accessibility defects, obsolete
  navigation and unrelated existing problems. Preserve approved single execution surface.
  Finish partial corrections and minimal UI accessibility/interaction corrections where demonstrated;
  allowed files extend to affected existing browser specs/test helpers, UI-only source wiring and
  www mirrors, and build hash metadata. Preserve all behavioral assertions, baseline, counts and gates.
  Run focused regressions, independently review final corrections, then push reviewed corrections to
  existing task-061-household-execution branch solely for full hosted qualification. Iterate routine
  fixes without partial approval requests. Stop for genuinely new scope/security blocker.
  No accounting, Firebase, authentication rules, user data, unrelated architecture, merge or deployment.
  Earlier HOLD/STOP is historical qualification evidence; this explicit owner instruction resumes work.

### TASK-062 - Investigate retained phone Start at 4:05 AM
status: approved
owner: codex
source: owner-direct
priority: P1
depends-on: none
context:
  Owner current-session instruction reports new post-TASK061 phone Accounting unconfirmed,
  paused retained offline Start Work 4:05 AM while PC tracks Finish Obsidian and Grapify setup.
  Treat as distinct incident; TASK061 real-account acceptance remains pending.
objective:
  Establish exact deployed phone bytes, pending operation lineage/receipt and phone-only facts,
  verify PC ownership unaffected; prepare only demonstrated minimal safe correction locally.
files:
  This TASKS entry; append CHANGELOG/TEST_REPORT; evidence-only diagnostics and synthetic regression
  tests. Runtime correction scope to be recorded only after demonstrated cause, within existing
  accounting/ownership/status entry points and matching www mirrors; no broad rewrite.
acceptance:
  - Evidence distinguishes cross-device ownership, offline ACK, storage limits and other causes.
  - Determine Firebase receipt and phone-only time without modifying either or exposing credentials.
  - Preserve all pending/source records; no clearing, discard, Keep server version or timer takeover.
  - Any proven bug gets smallest local correction, focused regression and independent verification
    of Start/Stop, ownership, task visibility and reload/reconnect recovery.
  - Review mobile warning prominence without hiding necessary safety messages or homepage redesign.
constraints:
  No production writes, Firebase/config/rules/auth changes, pushes/merge/deployment, broad accounting
  rewrite, old-history import or unrelated work. Existing diagnostics first; fresh device access
  only with explicit consent and necessity. Stop for new scope/security or irreversible recovery.
verification:
  Read-only account-scoped operation/source snapshots and server receipt comparison if consented;
  synthetic deterministic reproduction on deployed2491; meaningful regression tests and independent
  review before local candidate handoff. No claim of actual-device resolution from synthetic tests.
progress:
  Existing archived phone diagnostics predate this new operation; read-only phone consent requested.
  Await consent before accessing real phone. Source alone shows paused provisional Start can coexist
  with remote timer ownership; this is not yet evidence of the specific cause or receipt.

source-synthetic-checkpoint:
  NinecasesPASSagainstcopieddeployed2491functions; noactualdevicecauseorbugestablished.
  Divergedcommittedpeertimerreproducesremoteowner+pausedprovisionalStart+genericunconfirmed;
  pendingACKaloneleavesprovisionaltrackingrunning. Pauseexceptions/lineagefailurealsopossible.
  Syntheticfacts/PCownershippreserved; selectorreloadsimulationnottransport/reconnectproof.
  Freshphoneconsentstillpending; noactualdevice/Firebaseinspectionorruntimechangeperformed.
  Needexactphoneexecutingversion,raw4:05operationandlineage,page-heldfacts,all-pathserver
  receiptandcurrentPCtimerbeforechoosingfix. Do notinvokeaccountingCoordinator()getter,
  render/retry/recovery/takeoverfunctions duringreadonlyinspection; theycanmutate.
  Evidence task062/source-synthetic/REPORT.md. Noquota/legacy/rootcauseassumption.

remote-first-owner-direction:
  OwnerchallengedUSBnecessity; performserver/syntheticinvestigationfirst, nofreshdeviceaccess.
  ExistingAuthlookupmatchedpreviousverifiedroomUID. RTDBread401Unauthorized; existingCLIrefresh
  rejectedinvalidcredentialsrequiresreauth. Noauthoritativedataobtained; notanabsencereceiptclaim.
  Additionalcurrentproductionruntimeintegratedemulator8/8PASS: peerconflictretention, failedheartbeat
  recovery, lateStartACK/Stop, lostreply/reload. Prior9selectorcasesPASS. Noruntimebugestablished.
  RecommendrestoreexistingFirebaseCLIloginthenfinishscopedservercorrelationbeforedecidingUSB.
  Localunsentoperation/lineage/pageheld/cachedcodecannotbeinferredfromserver; identifyexactessential
  missingfactonlyafterserverreads. Evidence task062/REMOTE-FIRST-REPORT.md andremote-first-findings.json.
  Phone/proddatauntouched; no sourcechanges, recovery, deploymentornewproject.

official-cli-read-checkpoint:
  Ownerapprovedofficialdeveloperauthrestoration. Officialdatabase:getSUCCEEDEDwithoutownerlogin;
  priorcustomreadererrorsdidNOTestablishexpiredcredentialorpermissiondenial; earlierconclusioncorrected.
  ScopedserverreadsconfirmPCrunningreportedtaskstart04:01:48ManilaDec4, update04:16, rev46;
  13entries, two cancellationmarkers, noentrytimestamp04:05. DoesnotproveStartneverlanded.
  BLOCKER exactphonependingoperationID/preimage/dependency/phase/observationsnotavailableonserver;
  cannotdeterminephone-onlyfactsorall-pathreceiptfromcurrenttimeralone. ExistingpreparedUSBcapture
  isonepracticalreadonlytransport; ownerfreshconsentstillrequired. No recovery/fix authorizedbyfacts.
  Security: CLIJSONlistingunexpectedlyemittedtokensintotooloutput; notsavedintoartifacts/notes,
  avoidrepeat, adviseownerinvalidateexposedCLIauthorizationbeforefurtheruse. No credentialfilesread.
  Evidence task062/OFFICIAL-READ-CONCLUSION.md, official-read-conclusion.json andprivatescopedreads.
  Phone/proddatauntouched. No runtimeedits/testsrepeat/deployment; oneconclusionspecificblocker.

final-owner-direction-phases:
  Ownerauthorizesofficialrevocation/replacementofexposeddeveloperCLIcredentials andjustifiednarrow
  readonlyphonecapture; requestphysicalUSBauthorizationonlywhennecessary. Preservependingfacts,
  confirmedPCtimerandhistory; recommendsmallestsaferecovery, no destructiveaction/deployment.
  AfterseparatelyapprovedresolutionverifyrealPCstart/phoneview, guardedphoneactionduringPCownership,
  andoffline/reconnectwithoutloss/duplication/developerrecovery. Real workflow acceptance notsyntheticCI.
  Boundedreadonlycomplexityassessmentofownership/localaccounting/recovery: causesofrecurrence,
  necessaryvsduplicatedsafeguards, minimalimprovementvsredesignrisk. No architecturalimplementation,
  ruleschanges/homepageredesign/unrelatedwork. Bringonlygenuineauthorizationdecisionsandoneevidence
  recommendation. Localdiagnostic/evidenceandthisowncontractupdatesauthorized; no credentialsinnotes.

developer-session-replacement-checkpoint:
  Officialfirebase logoutreportedLoggedout; Windowsprocessabnormalexitaftercompletion.
  Officiallogin:list(text-only,suppressedpayload)subsequentlyexit0reportsnoauthorizedaccounts.
  No credentialfilesread/tokenvalueslogged. Officialrevocationattempted; remotestatusnotindependently
  attested. Officialfirebase login --reauthpreparedremoteOAuthsession; ownersecurecodehandoffrequired.
  Initialsecurecard60secondstimeoutwithoutanswer; offerextendedcard, neveraskcodeinchat.
  Evidence task062/developer-session-replacement-state.json. No phone/proddataaccessorappchange.
  Continuejustifiedreadonlyphonecaptureaftersecurityreplacement; realworkflowtestsafterapproved
  resolution; readonlycomplexityassessmentremainswithinownerfinalthreephases, no implementation.

replacement-verified-awaiting-physical-usb:
  OwnercompletedofficialFirebaseGooglelogin; post-successNodeWindowsassertionwasnotauthentication
  failure. IndependentofficialdatabaseGETexit0success provesreplacementusable, noassertiononread.
  PCtimerstillrunning,sameownerandtaskstartaspriorread. No prodwrite/deviceaccess.
  ADBdeviceenumerationempty: physicalconnectionisnecessaryforjustifiedreadonlypendingcapture.
  Passiveaccount-scopedcapturepreparedandselftested: preservesrawbytes, excludesauth/settings/
  otheraccounts, refuseswrongowner, nevercallsinitializer/render/retry/recovery. Notrunonphone.
  BLOCKER connectpreviouslyauthorizedphonewithChronaSensetabunchanged; authorizeUSBdebugging
  onlyifAndroidrequests. Aftercapturecompareactualoperationreceiptbeforeproposingresolution.
  Phase2realworkflowafterapprovedresolution; Phase3boundedreadonlyassessmentafterward.

actual-phone-evidence-captured:
  Ownerconnectedknownphone; justifiedreadonlycapturecomplete, no refresh/retry/takeover/recovery.
  SixexecutingrelevantJShashesmatchdeployed2491. QueueoneStart4:05:35.422, conflict
  ordinary-timer-source-changed; expectedoldstoppedtimerrev42 vsconfirmedrunningPCtimerrev48.
  No proposal/sealedrequest/entryrecordwrites, captures0/pageheld0/legacyerrornull/pausedflagfalse.
  Provisionalobservationretained17.474seconds, notassumedcontinuousuntilnow. All13confirmedphone
  physicalrecordsexactlymatchfreshFirebase13; PCownerandoriginal4:01:48startunchanged.
  Exactoperationmarkerabsentserver; combinewithpre-sendconflictcodeorder, notabsencealone.
  Two byte-identical JSON-restorablelocalcopiesverified; SHAmanifestphone-archive-verification.json.
  Independentconflict/recoveryreviewrunning via T3; do NOT chooseKeepserver: sourceguardsmayrefuse
  newerPCstateafterwritingfence. Norecoverypathapprovedandexecuted. No productiondatachanges.
  Phase2realworkflowAFTERapprovedresolution; Phase3readonlyassessmentAFTERresolution remainspending.
  Evidence task062/phone-readonly-1796331582507,actual-operation-summary.json andprivate serverreads.

independent-cause-confirmed-recovery-disposition-decision:
  IndependentreviewAPPROVEScauseclassificationexpectedpre-sendownership/sourceconflict, notquota,
  legacyreplayorordinaryACKdelay. BLOCKSexistingKeepserverrecovery: syntheticrealcoordinatorwrites
  cancellationfencethenremainscancelling(unreconciled-local-accounting/newer-account-state guards).
  FourfocusedchecksPASS; guardsvalidationstubnotfullUIproof. No actualrecoveryperformed.
  No supportedexistingnon-destructiveprocedure demonstrated; do not manualsixkeycleanupagain.
  Smallestproposal explicitnarrownever-sealedStartresolution retainsoriginalStartand17.474seconds
  inexistingdurableevidence, followsauthoritativePC/historywithoutoverwriting; allotherguardsremain.
  BLOCKER ownerdispositionofprovisionalphonefacts: retainasarchivedattempt ratherthanconfirmed
  worktime (notautoimport/duplicatePCtime). Mustobtainthisgenuinedatadecisionbeforepreparing
  concrete live recovery. Noarchitecture/prodmutation/deployapproved. Phase2/3pendingresolution.
  Evidence independent-current-conflict-review.md andindependent-current-conflict-synthetic.log.

approved-local-correction-contract:
  Ownercurrentinstructionapproves17.474secondattemptasarchivedUNCONFIRMEDevidence, notconfirmed
  workhistory; explicitlyauthorizesoneboundedlocalcorrectiontoTASK062, no liverecovery/mutation,
  push/merge/deploy. Preserveoriginaloperation/identity/preimage/observationsdurablyandverifiably.
  Objective: explicitpredictableuserrecoveryfornever-sealedstalephoneStart/coherentactivepeer,
  preservePC/history, no storageclear/time duplication; reload/reconnectandfutureequivalentcases.
  Localbranch task-062-phone-start-resolution in existingcleanreleasecheckout based2491b0a.
  Additionalallowedfiles: accounting-command.js (narrowexplicitresolution/lifecycleguard only),
  index.html (existingreconciliation/status/actionareas only), exactwwwmirrors; focusednewregression
  browser/Node tests, existingaccountingtestsifnecessary; appendCHANGELOG/TEST_REPORT andownentry.
  Reuseexistingdurableevidence/history/archiveandlocking. No newstoragearchitecture/schemarewrite,
  no broadguardrelaxation, rules/auth/storagecleanup/homepageredesign/unrelatedfiles.
  Acceptance: alloriginalfactsdurablyreadbackbeforeactionableprojection; retainconfirmedremote
  owner/history; no completedentrycreatedfromattempt; scopeaccount/device/headandrejectambiguous
  sent/sealed/receipted/descendant/intake/pageheld/effect/focus/auxiliarycases. Explicituseraction,
  noauto-retirement. ExistingKeepservernotusedasworkaround. No originalsource rebasing/rewriting.
  Verification: regressionred→greenagainstdeployedbase, realSDKemulatorsyntheticstalephone/activePC,
  archive/readback failure, reload/reconnect/lostreply/accountswitch/concurrency/races, exactentries
  no duplicateconfirmedtime, taskvisibilityandordinaryStartStop; npmtest/lint/parity plusindependent
  Standards+Specandpreservation/ownershipreview. Do notweakentestsorbaselines. Localcandidateonly.
  Stopforgenuineadditionalpolicy/architecture/securitydecision, notroutineengineeringchoices.
qualification-metadata-scope:
  .github/workflows/ci.yml onlyifneededtoaddnewmandatoryregressionfile/countsandpinexpected
  releasebytes; no job/gateweakening orbaselinechange. Actualhostedbuildstillrequiredlater.
implementation-checkpoint-2026-12-03:
  Local candidate on task-062-phone-start-resolution (claude2 continuing Codex/account1 WIP, owner-approved).
  Coordinator archiveSupersededStart + page projectSupersededOrdinaryStart/archiveSupersededOrdinaryStart; status action
  "Archive unconfirmed attempt" for the lone superseded Start only. Corrected inherited WIP: real PC re-stamps inactive
  Away/Break, so exact equality refused the actual incident; now inactive+newer-revision only. Scope stays a RUNNING peer
  timer: a stopped peer is refused (button offered, refusal toast) — owner decision if that case must also be covered.
  Focused 24/24 (red base24/24, prior WIP8/24); mandatory520/520; npm test/lint/parity pass; wider 1 outsider (S1 heartbeat,
  passes isolated/file rerun). CODEMAP function lists not updated (outside allowed files). See CHANGELOG/TEST_REPORT TASK-062.
review-round2-checkpoint-2026-12-03:
  M1 stopped peer accepted only when its Stop is proven by a confirmed entry stamped with the same Stop op (updatedBy another device); M2
  settled-history observation keys no longer block a later occurrence (no pruning); M3 neutral toast "Attempt retained; it can't be archived
  yet. Use Check now and try again."; arm/confirm, device+uid gate, second-tab toast, CODEMAP block. Focused 37/37 x2 (red: base 36/37 failed
  with UI trap, 01501be 11 failed incl. stopped-PC trap); mandatory 533/533; npm test/lint/parity pass; wider 1 outsider (storage-durability
  failed-capture, navigation under load; 10/10 isolated, 21/21 file). Still refused: peer Stop with no logged entry, re-stamped stopped timer,
  non-co-stamping peer (missing a confirmed record written atomically with the Stop naming the session). See CHANGELOG/TEST_REPORT round 2.

### TASK-063 - M1: truthful measured startup + critical cross-device acceptance suite
status: approved
owner: codex
source: owner-direct
priority: P1
depends-on: none (owner removed the TASK-062 acceptance dependency on 2026-12-06; TASK-062 stays open)
context:
  Owner instruction 2026-12-06 (Professional App Quality Goal, M1): "I approve local M1 development ... Make critical
  cross-device acceptance tests part of M1. Start on phone, Stop on PC, save exactly one entry, reconnect, and recover
  competing device actions. Existing known failures for these critical behaviors must not be silently waived as passing
  acceptance ... Build M1 locally with independent review and measured before/after evidence. Then return the reviewed
  candidate and proposed release gate." Not approved: production deployment, live-data recovery, architecture changes.
  Assessment: D:/ChronaSenseResearch/ENGINEERING_ASSESSMENT_20261205.md (F2: #signin-overlay visible by default and
  hidden only in onAuthStateChanged(user), storage.js:1241-1253; owner sees "Continue with Google" on every Android
  reopen, then it disappears without input). Proof scenarios: branch proof-two-client-sync, proofs/two-client-sync/.
objective:
  (A) Measure startup on-device; (B) replace the false sign-in screen during session restore with a truthful loading
  state; (C) a two-device acceptance suite for the critical cross-device contract whose current failures are reported
  as acceptance gaps, never as passes; (D) measured before/after evidence.
files:
  index.html (Sign-in overlay markup/CSS; INIT/startup; Settings > Sync details display), storage.js (onAuthStateChanged
  handler only: marks + overlay state), www/ mirrors, new tests/cross-device-acceptance.spec.js, new
  tests/startup-truthful-signin.spec.js, new scripts/cross-device-acceptance-gaps.json, scripts/ci-test-report.mjs and
  .github/workflows/ci.yml (new job + summary only), new scripts/startup-profile.mjs, CODEMAP.md, CHANGELOG.md,
  TEST_REPORT.md.
acceptance:
  A1 Startup marks via performance.mark/measure: navigation start, Firebase SDK ready, auth resolved (user or null),
     account local state bound, first My Day render after auth, first idle after render. Last 20 launches kept
     device-locally (capped, try/catch, never blocks or alters accounting/storage-wall behaviour, no uid/account
     data, never synced), shown read-only in Settings > Sync details.
  B1 A signed-in user never sees "Continue with Google" while Firebase restores the session: a device-local boolean
     hint (no uid/email) set when a user is reported and cleared on a null report selects "Restoring your session..."
     instead. Sign-in shows only after Firebase reports no user. If restore exceeds 15 s, show the sign-in button
     beneath "Still restoring your session..." so nobody is stuck.
  B2 Auth flow, persistence, providers, account isolation and listener teardown unchanged; no account data rendered
     before auth resolves; sign-out still shows sign-in immediately; first-ever visit (no hint) shows sign-in as today.
  C1 tests/cross-device-acceptance.spec.js on the RTDB emulator, two browser contexts = two devices, same synthetic
     account, real app pages, synthetic data only. Each scenario in both directions (phone->PC and PC->phone) where
     meaningful:
     (1) Start on either device -> the other mirrors the same timer (task, start instant) <= 3 s;
     (2) Stop on either device -> both stopped, exactly one confirmed entry with the original start, still exactly one
         after reloading both;
     (3) record (manual/quick log), edit and delete an entry on one device -> the other reflects it <= 3 s and after
         reload, no resurrection of the deleted entry;
     (4) task create, complete (Done) and update (title/time) on one device -> the other reflects it <= 3 s and after
         reload;
     (5) simultaneous actions: Start on both at once; Stop on both at once -> one timer / exactly one entry;
     (6) offline reconnection: offline Start then reconnect; offline Stop then reconnect -> exactly one entry, nothing
         lost;
     (7) stale operation: phone goes offline, starts, PC starts a different task, phone reconnects -> phone recovers
         with no button press and no developer step, no duplicate, original intent retained and visible.
  C2 Every scenario that passes on current main is a MANDATORY gate immediately (any failure fails CI). Scenarios that
     fail on main are listed in scripts/cross-device-acceptance-gaps.json (scenario, observed failure, owning
     milestone); a listed gap that still fails is printed as "ACCEPTANCE GAP (not met)" in the job summary, never as
     passed; a listed gap that now passes fails the job until it is removed from the list (so it becomes mandatory).
     A failure not in the list fails CI. The job title states acceptance is not met while any gap remains. No
     milestone that changes a gap's behaviour may be released while that gap still fails.
  C3 The CI summary also lists, under "critical cross-device known failures", every entry of
     scripts/ci-known-failures.json in daily-use-reliability, timer-away-account-isolation, time-ack-unknown-hazards,
     focus-reload-recovery and remaining-remote-account-isolation that still fails, labelled as unmet acceptance.
     The baseline itself is not weakened, re-pinned or shrunk except for tests that genuinely pass.
  D1 scripts/startup-profile.mjs: repeatable local profile (390x844, 4x CPU throttle, 9 Mbps/70 ms) for signed-out
     and signed-in synthetic-emulator launches, cold and warm, reporting time to auth resolved, My Day rendered,
     long tasks. Before (0063549) and after numbers recorded in TEST_REPORT.md; the false sign-in exposure time
     (ms a signed-in launch shows "Continue with Google") measured before and after (target 0).
  E1 npm test, lint, parity, mandatory accounting suite (533) and wider suite pass with no new failure outside the
     recorded baseline; existing CI pins updated only for the intended runtime change.
constraints:
  No accounting, timer-command, sync-write, Firebase rules, auth provider/persistence or entry-schema change. No fix of
  the sync trap here (that is M2). No production access, pushes to main, deployment, or real-account data. Read
  CODEMAP.md first; never read index.html in full. Hard Rules 1-11 apply (heartbeat IIFE order, timer restore before
  renderToday). Vanilla JS, no build step. Keep root/www byte parity. If a C1 scenario cannot be expressed without an
  architecture change, record it as a gap with the exact reason rather than changing runtime behaviour.
test steps:
  npm test; mandatory accounting suite; tests/cross-device-acceptance.spec.js and tests/startup-truthful-signin.spec.js
  x3 consecutive; wider suite comparison; scripts/startup-profile.mjs before/after.

### TASK-064 - Startup CPU: remove repeated timezone/plan-envelope work
status: review
owner: codex
source: owner-direct
priority: P1
depends-on: none
context:
  Owner 2026-12-05 Fast Startup goal: "My Day usable within 2 seconds on a typical warm launch". Measured phone profile
  2026-12-06 (owner's Android phone, live c0f1b76): warm reopen 27-38 s, main thread saturated ~47 s; 28 calendar plans,
  150 items, 1 calendar-authority fact, Asia/Manila. CPU profile D:/ChronaSenseQualificationEvidence/20261206-task064/
  phone-cpu-profile-summary.txt: top self time tzOffsetMinutes (new Intl.DateTimeFormat per call), resolveLocalWallClock,
  readPlansEnvelope (JSON.parse + validation of the whole plans slot per read), itemInstants, validateActivationFact via
  readAuthorityEnvelope. Owner-direct instruction relayed 2026-12-06 by the orchestrating Claude thread (builder brief):
  local only, push only release/task-064-startup-cpu.
objective:
  Remove the repeated per-call Intl formatter construction and whole-envelope re-parsing that make startup CPU scale
  with plans x refreshes, behaviour-identical, smallest changes first, measured after each.
files:
  personal-day-boundary-model.js, plan-tomorrow-model.js, calendar-plan-repository.js (+ www/ mirrors), index.html and
  www/index.html (?v= release token only: 20261206-task063-m1 -> 20261206-task064-m1),
  personal-day-boundary-web-runtime.test.js (release token), new startup-cpu-cache.test.js, package.json (test chain),
  scripts/startup-profile.mjs + new scripts/startup-profile-plans.mjs (tooling only), .github/workflows/ci.yml (release
  web/bundle pins only), CODEMAP.md, CHANGELOG.md, TEST_REPORT.md.
acceptance:
  - [x] Harness reproduces the baseline with a realistic plan seed (>= 28 calendar plans, ~150 items incl. timed, Asia/
        Manila, one authority fact, operational plans) under the 4x CPU throttle, with call counts of the hot functions.
  - [x] Intl.DateTimeFormat instances reused per (zone, options); invalid zones answer false / throw exactly as before
        on every call (failures never cached).
  - [x] Parsed+validated calendar envelopes memoized by exact raw string per key; changed string re-parsed; malformed
        or invalid storage throws exactly as before; callers can never mutate the memo (fresh copies returned).
  - [x] Equivalence tests: cached == uncached over DST sweeps (America/New_York, Europe/London, Australia/Lord_Howe,
        Asia/Manila) and invalid zones; envelope invalidation, malformed JSON, mutation safety.
  - [x] npm test, mandatory accounting suite, cross-device acceptance + startup-truthful-signin as CI runs them;
        known-failure baseline not grown; the 5 cross-device acceptance gaps unchanged (NOT MET).
  - [x] Harness target (amended by Claude/Tech Lead 2026-12-07 after review must-fix 2): long-task ms to settled reduced
        >= 80% vs baseline (MET: warm 37.4 s -> 3.3 s) and My Day rendered within 0.5 s of auth resolution with no
        regression (MET: ~410 ms after auth in both builds). The original "My Day <= 2 s warm" cannot be judged in this
        harness: its stubbed auth + SDK load under 4x throttle resolves at ~3.2 s, and this task may not touch auth.
  - [ ] Owner goal "My Day usable within 2 s on a typical warm launch" is judged on the owner's real phone and PC after
        release (app's own marks in Settings > Sync details). Not claimed by this task; if missed, the remaining time is
        reported by step (auth vs post-auth) for the next milestone.
constraints:
  No change to accounting-command.js, time-ack.js, accounting-capability.js, timer state, entry schema, Firebase writes/
  rules, auth, heartbeat, doPing, crash recovery, sync write paths or TASK-063 startup-mark semantics. No UI change. No
  production access, no push to main, no deploy.
test steps:
  npm test; mandatory accounting suite; tests/startup-truthful-signin.spec.js and tests/cross-device-acceptance.spec.js
  judged as CI does; scripts/startup-profile.mjs --plans realistic before (c0f1b76) / after, >= 5 runs.

### TASK-065 - M2: self-recovering timer commands
status: review
owner: codex
source: owner-direct
priority: P1
depends-on: none (TASK-063 M1 and TASK-064 are on main at 7e86d4a)
context:
  Owner instruction 2026-12-06 (relayed by the orchestrating Claude thread "Recover ChronaSense Engineering Queue",
  where the owner gave it): "Once M1 is accepted, proceed to M2 as the top engineering priority: eliminate the general
  stale-command recovery trap, preserve original evidence, and restore reliable phone/PC operation. No unrelated
  features or architectural rewrite." Owner decisions 2026-12-07 (same thread; recorded in
  D:/ChronaSenseResearch/M2_DESIGN_20261207.md "Owner decisions"):
  Q1 a Start/Stop PROVEN overtaken by another device is archived automatically (original copied to the IndexedDB
     archive and read back BEFORE any state change), with a visible notice and no button;
  Q2 offline time no confirmed session covers stays visible with one-tap "Log this time" (exactly one entry even on a
     double tap or two devices); never logged automatically;
  Q3 T3 (one-press Stop from either device) is IN this milestone and ships in the same release as T1/T2;
  Q4 a delayed scheduled block whose slot is already covered by tracked work is archived, not written.
  Design (binding): D:/ChronaSenseResearch/M2_DESIGN_20261207.md (root cause §1, classification §2, held evidence §3,
  phone first load §4, invariants I1-I5 §5, gaps §6, split §7). Red zone: review gate `approved` (held merge).
  Owner decision 2026-12-09 (relayed by the orchestrating Claude thread; recorded verbatim in substance in
  D:/ChronaSenseResearch/M2_DESIGN_20261207.md "Owner decision on MF6 recovery (2026-12-09)"), answering the MF6
  blocker below: Step 1 (this task) = backed-up manual "Keep server version" as an emergency fallback, ONLY for
  timer-command conflicts M2 cannot classify (never for classified/held/overtaken cases or the 4:05 Start); original
  op archived to IndexedDB and verified by byte-exact read-back BEFORE the device continues; dependent queued ops
  handled safely; archived unconfirmed time never shown as confirmed work; explicit confirmation. Step 2 = TASK-066.
objective:
  Replace the permanent stale-command traps (`ordinary-timer-source-changed`, `original-source-changed`) with send-time
  classification against the fresh authoritative read: settle proven outcomes automatically (already applied, rebase
  with the same op id, superseded = archive + fence + follow the server), keep ambiguous ones as durable, visible,
  non-blocking held evidence resolved by "Log this time" / "Archive" (never "Keep server version"), and allow a
  one-press Stop on either device.
files:
  new timer-command.js + timer-command.test.js (wired into npm test); accounting-command.js (classify hook in
  settleOne, settleSuperseded, held-op handling in drainLocked); index.html (prepareOrdinaryAccounting rebase,
  coordinator wiring, scheduled-log coverage re-check, gates that ignore held ops, renderTimeAckStatus notices / Kept
  for review / Saving..., stopAndLog non-owner Stop, script tag + ?v= token); www/ mirrors; scripts/runtime-mirror /
  release closure only if a new runtime file must be listed; new tests/accounting-stale-command.spec.js (phone fixture,
  held evidence, one-press Stop, mixed-build and rollback); tests/accounting-superseded-start.spec.js (only where the
  intended behaviour changes); scripts/cross-device-acceptance-gaps.json (remove only gaps that genuinely pass);
  .github/workflows/ci.yml (mandatory list, counts and release pins only); CODEMAP.md, DECISIONS.md, CHANGELOG.md,
  TEST_REPORT.md.
sub-tasks:
  T1 Classify stale timer commands and auto-settle proven outcomes (design §7 T1).
     acceptance:
     - [x] A fixture with the phone's exact shape (a Start in `conflict` / `ordinary-timer-source-changed`,
           replannable, no proposal, + 2 `scheduled-log` dependents, `provisionalObserved` = at + 17,474 ms; the server
           has a peer session that covers it) settles on the first online drain with no button: the Start is in
           history as `fenced-reconciled` / `archive-unconfirmed-start`, `evidence.originalOperation` byte-equal to the
           fixture, the IndexedDB copy equal and read back BEFORE the fence, the fence true; each block created once,
           receipted, or archived as covered (Q4); queue empty; no "Accounting is unconfirmed" / "Tracking paused"; a
           notice naming "Work" and the Start time; confirmed entries byte-identical.
           (accounting-stale-command.spec.js test 1, first load)
     - [x] C1-5 simultaneous start and both C1-7 stale scenarios pass and are removed from the gaps file (mandatory).
     - [x] Unproven capability, offline, IndexedDB failure, read-back mismatch or fence failure -> no settlement and
           no fence; a kill/reload between steps resumes to exactly one settlement (I2, I3).
           (unit, timer-command-coordinator.test.js: archive refused = read-back mismatch path, capability unproven,
           fence unconfirmed + new coordinator resumes; offline: no fresh read R, so nothing is classified)
     - [x] Superseded writes nothing to timer, Away/Break or entries; rebase writes one CAS PATCH carrying the
           original op id and `at`; a time-neutral Away/Break re-stamp (87be0b4 shape) rebases.
     - [x] "Keep server version" is not offered while the queue head is a timer operation.
  MF6 (owner decision 2026-12-09): backed-up fallback for an UNCLASSIFIED non-Focus timer command.
     acceptance:
     - [x] Offered only for a non-Focus timer command M2 could not classify (Quick Save, Undo, automatic log,
           Start/Stop), never for a classified/held/overtaken/settling command or the 4:05 phone Start, never while
           the command can still be sent as pressed. Eligibility re-checked when pressed and under the lock on a
           fresh read. (unit: refused classified/sendable; browser: MF1 4:05 Start never offered; reversed-clock log)
     - [x] Explicit plain-language confirmation dialog; Cancel changes nothing.
     - [x] The original and every queued dependent are archived to IndexedDB and read back byte-exact BEFORE the
           only server write (the fence); offline, a mismatched or missing copy → nothing changes, the op stays
           durable. A command whose own write is on the server is adopted (applied), never discarded.
     - [x] Dependents are re-planned on their own against R (CAS-guarded); one that needed the discarded command is
           held visibly by its own classification; none dropped or duplicated.
     - [x] Archived time is never shown or counted as confirmed work (entries/totals/timeline/CSV); "Log this time"
           only for gaps no session covers.
     - [x] Unrelated work proceeds after it (one unresolved action never permanently blocks); 7e86d4a reads the
           result (rollback) and M2 reads it back (roll forward).
     - [x] MF6 tests (stale-command spec, coordinator unit, staged-effects, release-artifacts) updated to this
           contract; hosted CI green (run 48294795107 on 966ceb1+docs; see BUILD_EVIDENCE.md "MF6 (2026-12-09)").
  T2 Held evidence that never blocks; resolution without Keep server (design §7 T2).
     acceptance:
     - [x] A held op stays in `queue` (phase `conflict` + `hold`), never re-sent, no fence while held; with it present
           a new Start/Stop, an entry edit, a scheduled block and a ping succeed on the same device.
           (browser: new Start/Stop while held; entry edit / scheduled block: coordinator disjoint-dependent unit test;
           ping: classifier unit test. Not run end-to-end in a browser.)
     - [x] A disjoint dependent of a held op settles; a non-disjoint one is held, never sent on a wrong basis.
     - [x] A held Start next to a new Start never sets `_accountingLegacyLoadError`.
     - [x] "Log this time" creates exactly 1 entry on double tap, two tabs or two devices; the held op then settles
           as superseded with its original bytes. "Archive" settles as superseded. Keep server never offered for
           ordinary or held ops. An in-flight own press reads "Saving..." instead of the generic banner.
           (two devices: notices are per device, so proven with two tabs + entry id = span end; see CHANGELOG)
     - [x] I5: the 7e86d4a build treats held ops as conflicts and loses nothing.
  T3 One-press Stop on either device (design §7 T3).
     acceptance:
     - [x] Both C1-2 Stop-on-the-other-device scenarios pass (both stopped, exactly 1 entry with the original start,
           also after reload) and are removed from the gaps file.
     - [x] An owner ping in flight during a peer Stop settles as superseded (covered) with no queue block.
           (unit only: timer-command.test.js classifier + coordinator superseded path; not run end-to-end)
     - [x] The doPing guard is unchanged; the owner side stops its heartbeat when a peer Stop is applied.
constraints:
  Design §7: no change to firebase.rules.json, auth, entry schema, the doPing guard (Hard Rule 7), heartbeat stop paths
  (Hard Rule 4), the crash-detection IIFE (Hard Rule 6) or the INIT restore order (Hard Rule 8). Same op id, original
  intent and `at` preserved; every automatic path archives the original op bytes to IndexedDB and reads them back
  before changing it; never delete or rewrite confirmed entries; exactly one confirmed entry per completed session.
  Data written by this build must be readable by 7e86d4a (mixed clients, rollback by reverting the merge). Root/www
  byte parity. No production access, no Firebase console/rules/data change, no push to main, no deploy, no real
  account. Stop and set `blocked` if any path could lose logged time or create a duplicate entry and that cannot be
  proven otherwise, if the design is wrong about the code in a way that needs a product decision, or if mixed-client
  compatibility cannot be kept.
test steps:
  node --test timer-command.test.js (tap); npm test; npm run lint; npm run check:www-parity; mandatory accounting
  suite (CI MANDATORY_SPECS + the new spec); tests/cross-device-acceptance.spec.js judged as CI does (gaps removed only
  when passing); CROSS_DEVICE_REF=7e86d4a mixed-build and rollback rehearsal; hosted CI on task-065-m2-self-recovery.
  Evidence: D:/ChronaSenseQualificationEvidence/20261207-task065/BUILD_EVIDENCE.md.
rework:
  2026-12-07 independent review CHANGES REQUIRED (20261207-task065-review/REVIEW_REPORT.md, must-fix 1–7). Fixed in
  0ebfb36 (runtime) with regressions in e1d6040; each must-fix -> commit + test in BUILD_EVIDENCE.md "Rework". Status
  back to review after hosted CI.
  2026-12-07: an MF6 drain hold (20f6ec9) was withdrawn in 9d52bb1 because it let a reversed-clock Quick Save shorten
  a confirmed entry (hosted CI 47935440502). Stop condition applied (product decision + lost-time path).
  2026-12-09: MF6 resolved by the owner decision (context above): backed-up fallback in 6f36e39 (runtime + tests),
  966ceb1 (pins, counts, docs). Ships together with TASK-066 (DECISIONS #49 known limit: Quick Save backward clock).
resolved-blocker (2026-12-09, answered by the owner: option (a) for Step 1, option (b) as TASK-066):
  QUESTION FOR THE OWNER: with "Keep server version" withdrawn for every non-Focus timer command (MF6), what recovery
  should a timer command (Quick Save, Undo, automatic log, Start/Stop) get when it stays in a conflict M2 cannot
  classify? Today it blocks the queue with only "Check now" (nothing lost or written, but logging on that device waits).
  (a) Keep server behind an explicit confirm, original archived first (contradicts MF6 as written);
  (b) an automatic hold, which first needs Quick Save to refuse a reversed clock (separate red-zone task);
  (c) keep the block as is. All other must-fixes are met; see BUILD_EVIDENCE.md "Rework".

### TASK-066 - Quick Save backward clock + automatic recovery of unclassified timer conflicts
status: review
owner: codex
source: owner-direct
priority: P1
depends-on: TASK-065 (stacked: branch task-066-quick-save-clock-auto-recovery starts from the TASK-065 head in review)
context:
  Owner instruction 2026-12-09 (relayed by the orchestrating Claude thread; recorded in
  D:/ChronaSenseResearch/M2_DESIGN_20261207.md "Owner decision on MF6 recovery (2026-12-09)", Step 2): "(a) fix the
  Quick Save backward-clock bug (hosted CI 47935440502: a Save with the clock behind shortened a confirmed 45-minute
  entry to 42), failing test first, check whether production 7e86d4a is affected on its own; a backwards clock must
  never shorten, move or overwrite confirmed time (refuse or hold durably). (b) automatic recovery for conflicts that
  are safely and deterministically resolvable (the withdrawn 20f6ec9 hold, made safe): original archived and
  byte-verified first plus a short notice; ambiguous ops preserved, never guessed; the Step 1 manual fallback remains
  available; plain copy." Invariants: no silent loss of confirmed time or original evidence, no duplicate confirmed
  entries, no permanent blocking, ambiguous ops preserved, Hard Rules intact, no Firebase rules/auth/entry-schema change.
  Production 7e86d4a IS affected on its own (probe: D:/ChronaSenseQualificationEvidence/20261209-task066/
  prod-7e86d4a-quicksave-probe.{spec.js,log}: Save at T+45 -> [0,45]; clock to T+42, Save -> true, entry [0,42]).
  Root cause: _doQuickSave's extend path sets prev.ts = now with no now >= prev.ts check, and the timer anchor
  (taskStartTime) is not checked against now. Red zone: review gate `approved` (held merge). Ships together with
  TASK-065 (DECISIONS #49 known limit).
objective:
  (a) A Save whose clock is behind the timer anchor or the entry it would extend is refused with a plain message;
  nothing is captured, no confirmed time changes. The shared auto-log draft never shortens an entry either.
  (b) A non-Focus timer command whose conflict M2's classifier cannot classify is recovered automatically when that is
  deterministic: superseded (archive + byte read-back + fence, short notice) only when it never landed (N proof) and
  every entry it would write is already held in R by confirmed time of the same activity and energy; held (durable,
  visible, non-blocking; "Log this time" only for time no session covers, "Archive") when it was refused because the
  device clock ran backwards (re-planning can never succeed). Anything else keeps its previous behaviour (re-planned
  on every drain, the TASK-065 backed-up fallback offered), as does a command whose own write may be on the server or
  whose archive copy cannot be verified.
files:
  index.html (Quick Save _doQuickSave, draftAutoLogBlock, coordinator `recover` wiring, ACCOUNTING_HOLD_TEXT, review
  notice text, ?v= tokens); timer-command.js (pure `recover`); accounting-command.js (`recover` option at the three
  unclassified-conflict points of settleOne); www/ mirrors; timer-command.test.js, timer-command-coordinator.test.js;
  tests/accounting-stale-command.spec.js (new TASK-066 cases incl. 7e86d4a rollback), tests/accounting-staged-effects.spec.js
  (O1 reversed-clock Stop and pending-span reversed automatic clock expectations); .github/workflows/ci.yml (counts and
  release pins only); CODEMAP.md, DECISIONS.md, CHANGELOG.md, TEST_REPORT.md.
acceptance:
  - [x] Failing test first: a Save with the clock behind the last Save is refused, entries and timer byte-identical
        (fails on the TASK-065 head and on 7e86d4a; passes after the fix). Extending an entry never moves its end
        earlier; draftAutoLogBlock never shortens an entry.
  - [x] An unclassified, never-landed Save/automatic log whose time R already holds as confirmed time of the same
        activity and energy is archived automatically: original in IndexedDB read back byte-exact BEFORE the fence,
        fence true, no entry or timer write, a short plain notice; no "Log this time" (nothing uncovered).
  - [x] An unclassified non-Focus timer command refused because the clock ran backwards is held (phase conflict +
        hold, queue, never re-sent, no fence) and blocks nothing: a new Start/Stop/Save on the same device works;
        "Archive" settles it; "Log this time" only for time no session covers. Other unclassified conflicts are
        unchanged (re-planned; backed-up fallback).
  - [x] Archive failure -> nothing changes and the TASK-065 backed-up "Keep server version" is still offered.
  - [x] Landed (own write on the server) -> not recovered (adopted by the classifier/fallback as before).
  - [x] Kill switch (`ta3-accounting-flag-no-auto-settle`) -> no automatic recovery (pre-M2 behaviour).
  - [x] 7e86d4a reads what this build wrote (held and archived), sends nothing for a held command, and this build
        resumes after a roll forward.
  - [x] Mandatory suite, cross-device acceptance (five gates), npm test, lint, parity, hosted CI green.
constraints:
  No change to firebase.rules.json, auth, entry schema, the doPing guard, heartbeat stop paths, the crash-detection IIFE
  or the INIT restore order. Every automatic path archives the original op bytes to IndexedDB and reads them back before
  changing it. Never delete or rewrite confirmed entries. No production access, no push to main, no deploy. Stop and set
  `blocked` if any path could lose confirmed time or evidence, or duplicate an entry, and that cannot be proven otherwise.
test steps:
  node --test timer-command.test.js timer-command-coordinator.test.js; npm test; npm run lint; npm run check:www-parity;
  mandatory accounting suite (CI MANDATORY_SPECS); tests/cross-device-acceptance.spec.js judged as CI does;
  M2_RUNTIME_REF=<TASK-065 head> on the new Save test (must fail); hosted CI on task-066-quick-save-clock-auto-recovery.
  Evidence: D:/ChronaSenseQualificationEvidence/20261209-task066/BUILD_EVIDENCE.md.
result:
  2026-12-09: c41a524 (a, test first: red on b4332b1 and 7e86d4a, green after), ff14225 (b), 982e6ad (pins 569/docs),
  62a9501 (merge of TASK-065's SF test race fix). Unit 60/60; npm test 2,676/2,675 pass/0 fail/1 skipped; mandatory
  569/569 and acceptance 18/18 (judges exit 0); phone fixture 50/50 at 4 workers. Hosted CI run ids in BUILD_EVIDENCE.
rework (2026-12-09, independent re-review CHANGES REQUIRED, D:/ChronaSenseQualificationEvidence/20261209-rereview-065-066/):
  - MF-1 8807187: one shared clock guard (`accountingClockRefusal`) for Quick Save, Switch, mid-block Switch, Break
    start/end, Away start/end, legacy staged Stop, ping, automatic log, recovery; ordinary Stop/expired Resume held
    (`ordinary-clock-behind`). 18 phone+PC cases; 16 red on 1a2a05c and 7e86d4a, Undo green everywhere.
  - SF aab62c4: a held clock-behind ping, or Stop whose session ended and whose span is covered, archives itself.
  - SF f516790: plain message when the on-device backup is unavailable; `holdEvaluates` in the flaky specs (20x clean).
  - 82538f1 cache tokens; 1604f5c pins (590)/DECISIONS/CODEMAP/STATUS (ship together); then unit harness fixes.
  - Local: npm test 2,678/2,677 pass/0 fail/1 skipped; mandatory 590/590 and acceptance 18/18 (judges exit 0); phone
    fixture 50/50. TASK-065 code unchanged (e6e9bdd, hosted CI 48303349353 success).
open-question (resolved 2026-12-10, orchestrator decision relayed in the rework-2 brief): REFUSE, against the narrow
  floor of the second re-review §7 (newest end of a timer-written entry, any device, same day, capped at its own write
  time + small grace). Implemented in rework 2.
rework 2 (2026-12-10, second re-review CHANGES REQUIRED, D:/ChronaSenseQualificationEvidence/20261210-rereview-066b/):
  - Tests first 275e3e4: 22 phone+PC cases (F1, F2, F3, F3b, Q1-Q3, SF-1..SF-4); red 20/22 on 6cd22e7, 18/22 on 7e86d4a.
  - 5deda26: MF-A (Focus enter/exit/Skip/next round under the shared guard; exit refused, never discarded; exit during
    the Break allowed), idle Start floor (owner decision), SF-1 (peer-overtaken press not "clock behind"), SF-2
    (timer-written, write-time-capped floor), SF-3 (own hold toast), SF-4 ("Stop without logging"), toasts wrap on
    phones, nits (remote Stop vs last ping; backup line per account).
  - Local: npm test 2,678/2,677 pass/0 fail/1 skipped; mandatory 612/612 and acceptance 18/18 (judges exit 0); phone
    fixture 50/50; lint 0 errors; parity OK; pins web ef1898b2…, bundle 0845aee4…, rules unchanged.
    Evidence: D:/ChronaSenseQualificationEvidence/20261209-task066/BUILD_EVIDENCE.md ("Rework 2").
rework 3 (2026-12-10, third re-review CHANGES REQUIRED on MF-B, D:/ChronaSenseQualificationEvidence/20261211-rereview-066c/):
  - Tests first f6a9be2: 12 phone+PC cases (X4 exit / skip / start / enter, SF-B, SF-A incl. 44 px target) + 1 unit;
    all 12 browser cases red on 03499f3 (M2_RUNTIME_REF), each at the expected assertion.
  - 02e7119 MF-B: the coordinator's send-time clock re-check skips Focus commands (`accountingFocusCommand`); a Focus
    Exit / Skip Break / Focus start overtaken by a peer's entry is sent as pressed (at worst overlaps that entry), never
    a blocking conflict. SF-B: a non-Focus staged command refused only at send time is held as `recorded-elsewhere`
    ("your time changed on another device after it was pressed"). enter-focus (ordinary timer publication) was and
    stays held, non-blocking.
  - ac1fdec SF-A ("Stop without logging" bound to its Break's start), 44 px toast action, focus-mode.js `/* global */`
    (lint back to 173 warnings); ?v=20261210-task066r3 on style.css, focus-mode.js, timer-command.js.
  - Candidate follow-ups reported by the re-review, NOT recorded as tasks here (Claude to triage):
    P1 Away after a ping starts its auto-logged block at the ping (`blockStartTime`), dropping [start, ping];
    P2 "Same as last" after an entry that ends in the future logs a 24-hour entry (`resetRetroBar` clamps the last
    end to now, then `quickLogSameAsLast` treats end <= start as a midnight crossing); same code on 7e86d4a.
  - Evidence: BUILD_EVIDENCE.md ("Rework 3"), D:/ChronaSenseQualificationEvidence/20261209-task066/rework3/.

### TASK-067 - Partner view stays current when plans are written outside the app
status: review
owner: claude
source: owner-direct (2026-12-07 owner: "why cant i see my partners task even if she did plan already"; 2026-12-09
  owner directed continuous engineering of P1 sync issues). Recorded by the implementer sub-agent on 2026-12-10.
priority: P1
depends-on: none
branch: task-067-partner-view-freshness (from origin/main 7e86d4a)
review: 2026-12-10 independent review CHANGES REQUIRED (MF-1 stale planUpdate never cleared; MF-2 order-sensitive
  dedupe) at 6bed1c1, D:/ChronaSenseQualificationEvidence/20261210-review-067/REVIEW_REPORT.md. Reworked on the same
  branch (decisions 5-7 below); evidence: BUILD_EVIDENCE.md "Rework". Back to `review`.
files: partner-plan-update-model.js (new; mirrored to functions/shared), functions/src/partner-plan-update.js (new),
  functions/src/action-api.js, functions/src/user-scoped-rtdb.js, functions/src/plan-read.js, household-my-day-model.js,
  household-my-day.js, storage.js, index.html (+ www/ mirror, release token), scripts/functions-shared.mjs, tests
  (partner-plan-update-model.test.js, partner-plan-update-emulator.test.js, functions/test/partner-plan-update.test.js,
  partner-view-freshness.test.js, tests/household-my-day.spec.js, personal-day-boundary-web-runtime.test.js,
  npm-test-wiring.test.js), package.json, eslint.config.js, .github/workflows/ci.yml, CODEMAP.md, TASKS.md,
  CHANGELOG.md, TEST_REPORT.md

context:
  On My Day the "<Partner>'s daily tasks" card said "<name> has no current-day shared update ... Last update 4 d ago"
  although the partner had planned her day. The viewer can read only the publisher's own `uid_<uid>/shared`
  projection. Its one writer was publishSharedAccountability() (storage.js), which runs only inside the publisher's
  open, signed-in, partner-linked app. Action API / MCP plan writes touched `rooms/uid_<uid>/...` only.
  Round 1 (bf2f445) confirmed the root cause and stopped for a product decision. Evidence and options:
  D:/ChronaSenseQualificationEvidence/20261210-task067/BUILD_EVIDENCE.md.

decisions (2026-12-10, recorded by the orchestrator under the owner's continuous-engineering mandate):
  1. Option D. After an APPLIED Action API plan command (plan_create / plan_edit / plan_move / plan_delete /
     plan_set_completion), the Function writes `uid_<uid>/shared/planUpdate` with ONLY plan data the publisher already
     shares (Settings > Partner): the full current-day list, and ONLY when partnerShareDailyTasks is on (rework
     decision 5 below; the first build also wrote a priorities-only update). It also carries the publisher timezone and
     the current dateKey, computed as the client does. Last night's prepared plan is NOT shown as today's (out of scope).
     Completion API: not wired. chronasenseCompletionApi only resolves unfinished items of ENDED days
     (collectStaleUnfinished requires dayEnd <= now; NOT_UNFINISHED otherwise). It can never change the publisher's
     current-day plan, so it has nothing to refresh. Wiring it would have added a write to the privileged completion
     module for no visible change.
  2. Viewer: household My Day partner card only. It uses planUpdate only when it is for the viewer-computed current
     day in the publisher's timezone AND bound to the app publish beside it (`basedOn` == publisher.updatedAt; 0 when
     there is no app publish). Rows say "Done" or "Planned", never "Not started" or a time/progress claim. The card adds
     "Progress appears when <name> opens ChronaSense." The app's next full publish `.set()`s /shared and removes
     planUpdate.
  3. No Firebase rules change. Re-verified: `$userNode/shared` .write = owner, no action claim, no validation. Exercised
     against the real emulator. The client publisher is unchanged. The Function writes only the caller's own
     /shared, derived from the bound UID.
  4. Old viewers ignore planUpdate (tested). Concurrency: the Function reads /shared WITH its ETag, then the plan, then
     makes one conditional PUT. A concurrent app publish yields 412 and a retry, so it is never overwritten. When the
     app view already shows the plan (compared as a set keyed by id, never by order), no planUpdate is kept: none is
     written, and an existing one is REMOVED by the same conditional PUT, so the app's richer labels are never
     shadowed and an undone/deleted task never stays on the partner's card (rework, review MF-1/MF-2).
  5. (Rework, orchestrator 2026-12-10) Priorities-only publishers get NO planUpdate; any existing one is removed. The
     card then keeps the app's own "not sharing" state, so it never flips between rows and that message, and no item id
     leaves the account. The viewer ignores a planUpdate whose `dailyTasksShared` is not true.
  6. (Rework) Cost: the command and its refresh run in one request token scope (one ordinary owner token per plan
     command); plan reads run in one parallel stage after `/shared` and the consent setting; the whole refresh has one
     2.5 s deadline (`timeout` is logged, the command is unaffected). The plan read still loads every day's plan
     collections: relocation is canonical across days, so a single-day read could show an item the app hides.
  7. (Rework) The viewer rejects a planUpdate whose `updatedAt` is non-finite, <= 0 or > now + 5 min (the card's guard
     for `publisher.updatedAt`) and falls back to the app's own state.

acceptance:
  - [x] Root cause confirmed by a test (round 1); that test updated in the same commit as the fix.
  - [x] MCP plan write -> viewer card shows Planned/Done rows (unit, real-emulator integration, Playwright household).
  - [x] Sharing off -> no planUpdate (none written, an earlier one removed); no task or item id leaves the account.
  - [x] Viewer on a different day -> stale; newer app publish -> app view; app publish supersedes planUpdate.
  - [x] Old viewers ignore planUpdate; concurrent app publish never overwritten; no partial node.
  - [x] (Rework MF-1) Plan returns to what the app published (done -> undone, add -> delete), either sharing mode ->
        the existing planUpdate is removed (unit + real emulator + Playwright).
  - [x] (Rework MF-2) A live app publish in its own id order, already showing the plan -> no planUpdate; the card keeps
        "In progress" and no "Progress appears..." line (unit with foldFencedItems + real plan_create on the emulator).
  - [x] (Rework) One owner token per plan command; plan reads in one parallel stage; 2.5 s deadline -> `timeout`,
        command unaffected. Measured on the emulator (TEST_REPORT "TASK-067 rework").
  - [x] (Rework) Far-future / non-finite planUpdate.updatedAt rejected by the viewer.
  - [x] Account isolation: own node only, ordinary owner token only; unlinked -> no write.
  - [x] No rules change, no client-publisher change, no accounting/timer file touched.
  - Follow-up candidate (not this task): the pre-existing personal-day-boundary "today" issue, recorded in
    planning/PROPOSALS.md for owner triage.
  - [ ] Owner deploy (web first or either order, then the Function by `docs/LEARNING_RELEASE_RUNBOOK.md` sections 2 to 4: gcloud
        source-only update, never the Firebase CLI).

constraints:
  No change to accounting-command.js, timer-command.js, time-ack.js, accounting-capability.js, firebase rules, the
  client publisher's behavior, Timeline helpers. No deploy (web or Functions), no push to main, no production data.

test steps:
  npm test; node --test functions/test/*.test.js; node --test partner-plan-update-emulator.test.js (rules job);
  npm run test:household (MEAL_PREP_TEST_HOSTING); npm run lint; npm run check:www-parity; check:functions-shared.

### TASK-068 - M4 safety-net repair: known failures
status: review
owner: claude
source: owner-direct (owner directive 2026-12-09: continuous engineering, P5 test debt / CI reliability; roadmap M4 "triage known failures: stale expectation -> rewrite test; real bug -> fix or track")
priority: P1
depends-on: none
files: tests/accounting-storage-durability.spec.js, tests/calendar-native-plan-identity.spec.js, tests/smoke.spec.js, tests/time-ack-undo.spec.js,
  tests/plan.spec.js, tests/review-reconciliation.spec.js, tests/plan-linkage-up-next.spec.js, tests/today-simplification.spec.js,
  tests/guided-measurement-loop.spec.js, tests/learning-plan-ui.spec.js, tests/daily-routines-ui.spec.js, tests/coarse-life-evidence.spec.js,
  tests/my-day-timeline.spec.js, new tests/ack-room.js, scripts/ci-known-failures.json, CHANGELOG.md, TEST_REPORT.md.
  Deliberately NOT touched: tests/accounting-stale-command.spec.js, tests/daily-use-reliability.spec.js, tests/zz-takeover-original-device.spec.js
  and every other file the TASK-065/066 branches change; no app, accounting, timer, sync or rules code.
objective:
  Triage the two named known failures and the wider baseline; repair stale expectations and harness flakes; track real bugs.
acceptance:
  - [x] storage-durability:174 and planning-continuity:172 reproduced/classified with root cause; durability fixed with the held-evaluate
        helper (140/140 over 20 repeats at 3 workers); planning-continuity already fixed by d8df843 (30/30).
  - [x] Triage table (test family, failure, classification, action) in the evidence file.
  - [x] Baseline only goes down: 297 -> 227; nothing added; no assertion protecting confirmed time, account isolation or sync weakened.
  - [x] Real-bug candidates recorded, not fixed (C-1..C-3 in the evidence file).
  - [x] Hosted CI green on the branch: run 48598925405 at c135c2f, all 16 jobs success (see TEST_REPORT TASK-068).
  - [x] Rework after independent review (MF-1 plan seeds vs page clock, proven with the runner clock on both sides of 18:00 UTC; MF-2 C-1 test no longer vacuous, test.fail() with a server-only variant, WIDER_COUNT 1112): see BUILD_EVIDENCE section 6; status stays review.
constraints:
  Tests and the baseline file only. Never weaken an assertion that protects confirmed time, account isolation or sync correctness.
evidence: D:/ChronaSenseQualificationEvidence/20261210-task068/BUILD_EVIDENCE.md

### TASK-069 - C-1: scheduled auto-log waits for confirmed hydration
status: review
owner: codex
source: owner-direct
priority: P1 (P0 if the owner also times or Quick Saves the scheduled activity on a second device during an auto-log slot)
depends-on: TASK-066 (stacked: branch task-069-c1-autolog-hydration starts from origin/task-066-quick-save-clock-auto-recovery
  5aae802, itself stacked on TASK-065 e6e9bdd; production 7e86d4a). Ships as one release with TASK-065 + TASK-066.
context:
  Owner continuous-engineering directive (2026-12-09/10: P0/P1 data correctness first), relayed by the orchestrating
  Claude thread on 2026-12-10 with goal, scope, constraints, acceptance and stop conditions. Defect C-1 from the review of
  TASK-068 (D:/ChronaSenseQualificationEvidence/20261211-review-068/REVIEW_REPORT.md); design and root cause with
  file:line in D:/ChronaSenseResearch/C1_AUTOLOG_INVESTIGATION_20261211.md (failing tests 3622a58 on
  c1-autolog-investigation, merged here). At 7e86d4a the scheduled auto-log was captured on the first render, before the
  device loaded its confirmed entries, and the send-time reducer checked only the block's own id: a 10 h block was written
  over 6 h of server-confirmed manual time (over-count, not loss). TASK-065/066 closed the write path only behind the
  auto-settle kill switch, kept a false "Auto-logged" toast and still captured before hydration. Red zone (accounting /
  entry write path): review gate `approved` (held merge).
objective:
  A scheduled block is never written over server-confirmed time, whatever the flags; the producer captures nothing until
  this session has loaded confirmed time; a genuinely uncovered slot is still logged exactly once; "Auto-logged" is shown
  only for a block that is actually in entries.
files:
  index.html (accounting section: prepareAccountingObservation scheduled-log branch, recoverAccountingCommand /
  recoverScheduledLog, hydrateAccounting + markAccountingConfirmedSync / accountingHydratePending / scheduledAutoLogReady /
  scheduledSlotConfirmedCovered; Day Templates: autoLogDueTemplates, applyAutoTemplateEntries); www/index.html mirror;
  tests/c1-scheduled-autolog-coverage.spec.js; entry-validation.test.js; tests/accounting-first-start-upgrade.spec.js
  (fixture replays the first release's early capture explicitly); .github/workflows/ci.yml (mandatory list, count, pins);
  CODEMAP.md, DECISIONS.md (#51), CHANGELOG.md, TEST_REPORT.md. No change to storage.js, rules, auth or entry schema.
  accountingOutcome gains an optional observer (submitted, onOutcome) for the hydrate marker (b819bc7).
acceptance:
  - [x] Send-time guard unconditional: covered -> not written with the kill switch on (retained conflict) or off
        (archived through the superseded protocol, original verified first); check unavailable -> waits, never written.
  - [x] Producer gate `scheduledAutoLogReady()`: all sources seen, no hydrate pending, a hydrate applied in this session;
        a previous session's cache is not enough; heartbeat / post-hydrate retry logs an uncovered slot exactly once.
  - [x] Toast truth: "Auto-logged · …" only for blocks present in entries.
  - [x] Tests: the three C-1 test.fail() cases are ordinary tests; kill switch, fresh-device ordering, toast truth,
        offline -> online (covered and uncovered), two devices both due (one block / none if covered), send-time race,
        check unavailable, uncovered slot once; phone and PC roles; spec mandatory (MANDATORY_COUNT 652; 660 after
        rework 1). Red on 7e86d4a (24/28) and 5aae802 (15/28).
  - [x] Two devices due at once: the device whose block lost the race settles it and never stays jammed; nothing is
        written, never duplicated. Automatically (superseded) when it re-reads the winner's block as it landed; when the
        winner's block was edited or deleted before the re-read (proof `U`), "Keep server version" settles it under
        either flag state (rework 1, review MF-1: original kept and read back first; not offered while the block may
        still be sent). Deterministic forced-race tests. Scope (re-review SF-B): a block the server keeps refusing for
        a non-race reason (e.g. a permanent 403) waits with no "Keep server version" (pre-existing class, DECISIONS #51
        limit 7).
  - [x] Rework 2 (re-review SF-A): a scheduled block fenced by "Keep server version" on 247186f / 5aae802 / 7e86d4a
        whose write never arrived (key absent, slot uncovered) settles on the first drain after the upgrade: original
        archived and read back byte for byte first; not confirmed time (not on the server, not shown, not re-logged);
        later blocks log once; reload and rollback to b81a1e8 change nothing (DECISIONS #51 limit 6).
  - [x] Invariants: no overlap/duplicate of confirmed time; no genuinely uncovered block dropped (except by the user's
        explicit "Keep server version" after its fence, archived on the device first: rework 2); idempotent; no data
        format / rules change; mixed old clients documented (DECISIONS #51: 7e86d4a clients can still over-count);
        rollback = code revert.
constraints:
  - Hard Rules intact (no change to doPing guard, heartbeat stops, crash IIFE, INIT order, rules, auth, entry schema).
  - Never push to main, deploy, change rules, or touch production / real accounts.
verification:
  - npm test, mandatory suite + judge, cross-device acceptance (5 gates), 4:05 phone fixture 20x, lint, www parity,
    release pins; hosted CI via workflow_dispatch. Evidence: D:/ChronaSenseQualificationEvidence/20261211-task069/
    BUILD_EVIDENCE.md.
rework 1 (2026-12-11, review D:/ChronaSenseQualificationEvidence/20261211-review-069/REVIEW_REPORT.md: CHANGES REQUIRED):
  - MF-1: "Keep server version" settles a race-lost scheduled block whose winner moved on (edited / deleted / PATCH
    lost) via `reconcileAccountingServer` -> `scheduledLogOvertaken` / `keepServerForScheduledLog`; withheld while the
    block may still be sent. Red: 5aae802 8/8 fail, 247186f 6/8 fail (the unchanged-winner and SF-1 cases pass there).
  - SF-1: kill-switch head-of-line documented (DECISIONS #51 limit 5 + rollback note), not auto-settled (justified there).
  - SF-2: DECISIONS #51 limit 3 rewritten as a new limit with the trade-off.
  - SF-3: 8 deterministic forced-race cases in tests/c1-scheduled-autolog-coverage.spec.js (MANDATORY_COUNT 660).
  - Nits: unreachable branch removed (N1); confirmed-coverage memo + check before the gate (N2); drain-marker comment (N3).
    N4 (TASK-068 smoke `test.fail()` pair) is for the integrator.
rework 2 (2026-12-11, re-review D:/ChronaSenseQualificationEvidence/20261211-rereview-069/REVIEW_REPORT.md: APPROVE WITH
  NITS; follow-up requested by the orchestrating thread):
  - SF-A: `scheduledLogOvertaken` also true for key absent + slot uncovered (reconcile runs only after the permanent
    fence, so the block can never land); `keepServerForScheduledLog` archives and verifies first. 3 upgrade tests produce
    the stuck state on 5aae802 / 247186f / 7e86d4a (served from git); red on b81a1e8 4/4 (with the updated synthetic
    rule test). DECISIONS #51 limit 6 rewritten; "Never discarded silently" bullet. MANDATORY_COUNT 663.
  - SF-B: documented (DECISIONS #51 limit 7); no code exit (it would need a fence write such a refusal usually blocks).
  - X4 skip (TASK-066 test) made deterministic: reconnect at 52.5, session ended at its planned end 53 before Exit.
    "Mixed builds" (stale-command:500) polls the queue empty before its snapshot. Test-only.
  - b81a1e8 stays the fallback candidate; this work is b9ed67d and later on top of it.

### TASK-070 - Away after a ping drops [start, ping]; "Same as last" logs 24 h after a future-ending entry
status: review
owner: codex
source: reviewer findings (TASK-066 re-reviews: P1 in D:/ChronaSenseQualificationEvidence/20261210-rereview-066b/
  REVIEW_REPORT.md, P2 in 20261211-rereview-066c/REVIEW_REPORT.md; DECISIONS #50 limit 3)
priority: P1 (tracked time lost / a 24 h entry invented)
depends-on: TASK-069 (stacked: branch task-070-away-ping-same-as-last starts from origin/task-069-c1-autolog-hydration
  9633129 = TASK-065 + TASK-066 + TASK-069, the frozen candidate awaiting owner deploy approval; production 7e86d4a).
context:
  Autonomous continuous-engineering P1 defect fix per the owner directive 2026-12-09/10 (P0/P1 data correctness first),
  relayed by the orchestrating Claude thread on 2026-12-11; built by a Claude sub-agent, reviewed by another account.
  Both defects are pre-existing (same code on 7e86d4a). P1: a ping logs nothing and moves only `blockStartTime`;
  `startAway` logged from `blockStartTime`, so Start 0 / ping 30 / Away 50 left only [30,50] (correct clock). P2:
  `resetRetroBar` clamps the last end to now, so start = end; `quickLogSameAsLast` read that as a midnight crossing and
  logged 24 h. Red zone (timer / accounting write path): review gate `approved` (held merge).
objective:
  No tracked time is lost when Away starts after a ping, nothing is counted twice; "Same as last" never creates a zero,
  negative or 24 h entry, and a genuine midnight crossing logs the right (past) window.
files:
  index.html (Away & Status Management: `startAway`; Quick-Log Special Shortcuts: `sameAsLastWindow`,
  `quickLogSameAsLast`); www/index.html mirror; tests/accounting-away-same-as-last.spec.js; .github/workflows/ci.yml
  (mandatory list, MANDATORY_COUNT 691, pins); CODEMAP.md, DECISIONS.md (#52), CHANGELOG.md, TEST_REPORT.md. No change
  to storage.js, timer-command.js, accounting-command.js, rules, auth or entry schema; no ?v= change.
acceptance:
  - [x] P1: Away logs from `taskStartTime || blockStartTime` (like Stop/Switch/Break/Quick Save): Start 0, ping 30,
        Away 50 -> [0,50] once; Away at the ping instant -> [0,30]; Quick Save 20 + ping 30 + Away 50 -> [0,20]+[20,50]
        (no double count); phone and PC roles; offline (captured, lands once); two devices (takeover then Away);
        mixed builds (started and pinged on 7e86d4a, Away on this build).
  - [x] TASK-066 guard: Away behind the ping is still refused and moves nothing; a forward jump (ping at the jumped time,
        Away in the same instant) logs the whole block.
  - [x] P2: an empty window is refused before capture (toast; no entry; no timer): future-ending last entry (stale and
        re-rendered bar), right after a Stop, two devices; ordinary window unchanged; genuine crossing (23:30 -> pressed
        00:15) and typed crossing (22:00-01:00 at 01:30) log last night, never 24 h or in the future; behind-clock still
        refused (empty window or TASK-066 idle floor); forward jump logs up to the new now.
  - [x] Tests red before the fix on 9633129 and 7e86d4a (24 fail, 2 controls pass, 2 mixed-build cases skip there).
  - [x] Mixed old clients documented (DECISIONS #52 limit 1: an Away pressed on an old build still drops the span).
constraints:
  - Hard Rules intact (doPing guard, heartbeat stops, crash IIFE, INIT order, rules, auth, entry schema untouched).
  - Never push to main, deploy, change rules, or touch production / real accounts.
verification:
  - New spec x10, mandatory suite + judge, cross-device acceptance 18/18 0 gaps, 4:05 phone fixture >=20x, C-1 spec x1,
    npm test, lint, www parity, functions/shared, release pins; hosted CI via workflow_dispatch. Evidence:
    D:/ChronaSenseQualificationEvidence/20261212-task070/BUILD_EVIDENCE.md.
noticed, not built (DECISIONS #52 limit 3; reported to the orchestrator, not recorded as tasks): the quick-retro Log
  button reads an empty bar window as 24 h too; the full log form (`saveEntry`) logs from `blockStartTime` without
  advancing `taskStartTime`.

### TASK-071 - Partial logs while a timer runs move the session cursor; quick-retro Log never logs an empty or 24 h window
status: review
owner: codex
source: reviewer findings (TASK-070 review, D:/ChronaSenseQualificationEvidence/20261212-review-070/REVIEW_REPORT.md:
  SF-1a/b, SF-2, N3; probes R1-R6 in review070-probe.spec.js; DECISIONS #52 limit 3)
priority: P1 (confirmed time logged twice / tracked time dropped / a 24 h entry invented)
depends-on: TASK-070 (stacked: branch task-071-partial-log-anchor starts from origin/task-070-away-ping-same-as-last
  01f9a02, reviewed APPROVE WITH NITS, on 9633129 = TASK-065 + 066 + 069; production 7e86d4a).
context:
  Autonomous continuous-engineering P1 fix per the owner directive 2026-12-09/10 (P0/P1 data correctness first), relayed
  by the orchestrating Claude thread on 2026-12-11; built by a Claude sub-agent, reviewed by another account. Both
  defects are pre-existing and reproduced on 01f9a02, 9633129 and 7e86d4a. (1) The full log form (`saveEntry`, PC key
  `l`) logged [blockStartTime, now] and never advanced `taskStartTime`; a common log, Same as last while running and
  retro logs left it alone too; so a later Stop / Away / Switch / Break / Focus re-logged the span (R1 save 20, ping 30,
  Away 50 -> [0,20]+[0,50]; R2 save 20, Stop 50 -> double; R3 ping 30, save 40, Away 50 -> overlap). (2) `quickRetroLog`
  added 24 h when end <= start: "09:30-09:30" right after any Stop logged 24 h ending tomorrow (R5); after a
  future-ending entry it overlapped it (R6). Red zone (timer cursor / entry-creating paths): review gate `approved`.
objective:
  A later Stop, Away, Switch, Break or Focus never re-logs confirmed time and never drops untracked time after any
  partial log while a timer runs; the quick-retro Log button never creates an empty, future-ending-by-accident or 24 h
  entry, and genuine typed midnight crossings still work.
files:
  index.html (Quick Save `_doQuickSave` details; Entry logging `saveEntry`, `undoCursorTarget`; Quick-Retro Bar
  `runningSessionWindow`, `planRunningSessionWindow`, `draftCarveRunningSession`, `rememberWindowUndo`,
  `carvedToastText`, `refuseEmptyRetroWindow`, `quickRetroLog`; `saveRetroEntry` new entries; `logCommonActivity`;
  `quickLogSameAsLast`; `startAway` comment); www/index.html mirror; tests/accounting-partial-log-anchor.spec.js;
  entry-validation.test.js; .github/workflows/ci.yml (mandatory list, MANDATORY_COUNT, pins); CODEMAP.md, DECISIONS.md
  (#52 corrected, #53), CHANGELOG.md, TEST_REPORT.md (TASK-070 red numbers corrected). No change to storage.js,
  timer-command.js, accounting-command.js, rules, auth or entry schema.
acceptance:
  - [x] The full log form logs from `taskStartTime || blockStartTime` and moves the cursor to now (a Quick Save with the
        form's details: owner-only, TASK-066 clock guard, Undo rewinds): R1 -> [0,20]+[20,50]; R2, R4 -> [0,20]+[20,50];
        R3 -> [0,40]+[40,50]; then Switch, Break, Focus, reload (timer restore, no recovery modal), Undo; refused during a
        Break and with the clock behind the ping.
  - [x] An explicit window that reaches past the cursor (quick retro, Log past block new entry, Same as last while
        running, common log) is cut out of the session: the session's task is logged up to the window, the cursor moves
        to its end (a later ping stays), one Undo removes both and rewinds; windows before the cursor are independent;
        a window ending after now, a window inside another device's timer and a cut with the clock behind are refused.
  - [x] Quick-retro Log reads two-time windows with `sameAsLastWindow` and the shared refusal: R5 and R6 refused with
        a toast, nothing written; a typed crossing pressed after midnight splits 30 + 15 last night; typed during the
        day it is read into the past.
  - [x] Two devices: the non-owner is refused inside the session (form and window) and can log time before it; after a
        save on the owner and a takeover, Away logs only the unsaved rest.
  - [x] Docs: DECISIONS #52 claim and the `startAway` comment made accurate; #52 limit 3 "reproduced"; TASK-070 red
        numbers corrected (final spec on 9633129: 22 fail / 4 pass / 2 skip); N3 refusal text accurate while running.
  - [x] Tests red before the fix on 01f9a02 and 7e86d4a.
constraints:
  - Hard Rules intact (doPing guard, heartbeat stops, crash IIFE, INIT order, rules, auth, entry schema untouched).
  - Never push to main, deploy, change rules, or touch production / real accounts.
verification:
  - New spec x10, TASK-070 spec x3, mandatory suite + judge, cross-device acceptance 18/18 0 gaps, 4:05 phone fixture
    >=20x, C-1 spec x1, npm test, lint, www parity, release pins; hosted CI via workflow_dispatch. Evidence:
    D:/ChronaSenseQualificationEvidence/20261212-task071/BUILD_EVIDENCE.md.
noticed, not built (DECISIONS #53 limit 5; reported, not recorded as a task): the Log past block modal reads its own
  window with +24 h when end <= start ("now-now" right after a Stop) while nothing runs.

### TASK-072 - Undo never loses session time; Log past block never logs an empty or 24 h window (TASK-071 review)
status: review
owner: codex
source: reviewer findings (TASK-071 review, D:/ChronaSenseQualificationEvidence/20261212-review-071/REVIEW_REPORT.md:
  SF-1, SF-2, SF-3, N1, N3; probes P1, P1b, P7, P9, P13 in review071-probe.spec.js; DECISIONS #53 limit 5)
priority: P1 (tracked time lost by Undo; a 24 h entry invented)
depends-on: TASK-071 (stacked: branch task-072-undo-cut-log-past starts from origin/task-071-partial-log-anchor 056e4db,
  reviewed APPROVE WITH NITS, gate approved; on 01f9a02 <- 9633129; production 7e86d4a).
context:
  Autonomous continuous-engineering P1 fix per the owner directive 2026-12-09/10 (P0/P1 data correctness first), relayed
  by the orchestrating Claude thread on 2026-12-11; built by a Claude sub-agent (claude1), reviewed by another account.
  (SF-1, introduced by 071 for cut windows; on production for Quick Save) Undo removed the action's entries even when the
  session cursor could not be rewound: a ping since the action (P1: [0,20] lost; P1b Quick Save: [0,20] lost) or a Stop
  in the same minute (P13: [0,30] lost). (SF-2, pre-existing) the plain Log past block form read "now-now" (`l` + Save
  right after a Stop) as 24 h ending tomorrow. (SF-3) a legacy timer with no owning device got the "take over" refusal
  while the takeover says this device owns it. (N1) the cut entry's plan flag differed from Stop. (N3) a reversed typo
  read as up to 23 h. Red zone (Undo of the timer cursor; the accounting coordinator's Undo receipt check): gate
  `approved`.
objective:
  An Undo of a save or a cut window either returns its time to the running session exactly once or changes nothing, in
  every order (before/after a ping, Stop, Switch, Away, reload, another device's takeover); Log past block never creates
  an empty or 24 h entry and reads a typed crossing like the quick-retro bar; the legacy no-owner refusal is truthful.
files:
  index.html (Undo `undoCursorTarget`, `UNDO_SESSION_MOVED`, `undoLastAction`, `requestAcknowledgedUndo`; accounting
  coordinator prepare + `accountingUndoTimerPingedSince`; Quick-Retro Bar `runningSessionWindow`,
  `draftCarveRunningSession`, `refuseEmptyRetroWindow`, `RETRO_CROSSING_MAX_MS`, `refuseLongRetroCrossing`,
  `quickRetroLog`; Quick-Log `sameAsLastWindow`, `quickLogSameAsLast`; Retro Log modal `openRetroLog`,
  `saveRetroEntry`); www/index.html mirror; tests/accounting-undo-cut-log-past.spec.js; entry-validation.test.js;
  tests/accounting-staged-effects.spec.js (3 cases expect the refused Undo / the past-reading crossing);
  .github/workflows/ci.yml (mandatory list, MANDATORY_COUNT, pins); CODEMAP.md, DECISIONS.md (#53 limit 5 + addendum,
  #54), CHANGELOG.md, TEST_REPORT.md. No change to storage.js, timer-command.js, accounting-command.js, rules, auth or
  entry schema.
acceptance:
  - [x] Undo after a ping rewinds the session cursor (block start stays where the ping put it) and the coordinator
        accepts a server timer changed only by pings since the action: P1 cut, ping 60, Undo, Stop 70 -> [0,70];
        P1b Quick Save 20, ping 50, Undo, Stop 60 -> [0,60]; Quick Save extension restored and rewound; Undo before the
        ping and after a reload rewind exactly.
  - [x] Undo after the session moved on is refused before anything is staged, entries kept: P13 common log + Stop in
        the same minute; Quick Save + same-minute Stop; same-minute Switch; same-minute Away; same-minute Stop then
        reload; another device's takeover. Totals exact afterwards.
  - [x] Log past block (plain form): "09:30-09:30" right after a Stop (PC key `l` and the button, both roles) and idle
        with no entries is refused with the form's wording; after a future-ending entry the form opens on now-now and
        gives its reason; a future window while running is refused; 23:30-00:15 at 00:15 splits 30 + 15 last night;
        23:00-01:00 typed at 10:00 is last night; a template prefill stays anchored (23:00 -> 07:00 next day).
  - [x] N3: a reversed window over 16 h is refused in the form, the quick-retro bar and Same as last.
  - [x] SF-3: a running timer with no owning device: the window is refused with "Save or stop the timer first", never
        "take over"; nothing written. N1: the cut entry is on plan, like Stop.
  - [x] Tests red before the fix on 056e4db and 7e86d4a.
constraints:
  - Hard Rules intact (doPing guard, heartbeat stops, crash IIFE, INIT order, rules, auth, entry schema untouched).
  - Never push to main, deploy, change rules, or touch production / real accounts.
verification:
  - New spec x10, TASK-070 + TASK-071 specs x1, mandatory suite + judge (MANDATORY_COUNT 753 = 728 + 25), cross-device
    acceptance 18/18 0 gaps, 4:05 phone fixture >=20x, C-1 spec x1, npm test, lint, www parity, release pins; hosted CI
    via workflow_dispatch. Evidence: D:/ChronaSenseQualificationEvidence/20261212-task072/BUILD_EVIDENCE.md.
noticed, not built (reported, not recorded as tasks): an edit of an existing entry to equal start/end times is still
  read as 24 h (edits are anchored to their day, out of scope); an Undo of a Stop's or Switch's own log still removes
  that block (an explicit undo of a logged block, unchanged on every build).

### TASK-073 - Review follow-ups: an edit to equal times is refused; the take-back Undo is refused cleanly; an abandoned scheduled block's slot is offered once
status: approved
owner: claude2 (built by a Claude sub-agent on account 2; corrected in release-rc2 from `codex`, 20261213-review-073 N-4)
source: orchestrator-planned follow-ups from independent reviews, under the owner's continuous-engineering directive
  (2026-12-09/10, 2026-12-12); neither an approved BUILD_QUEUE item nor an owner-direct instruction (20261213-review-073
  N-4). Findings: TASK-072 review (D:/ChronaSenseQualificationEvidence/20261212-review-072/REVIEW_REPORT.md N-A,
  N-D; BUILD_EVIDENCE "noticed, not built"); TASK-069 rework 2 re-review (D:/ChronaSenseQualificationEvidence/
  20261212-rereview-069c/REVIEW_REPORT.md SF-1, SF-2, N-2; F-069a); owner decision M2 Q2 (uncovered time gets a one-tap
  "Log this time", never logged automatically).
priority: P1/P2 (a 24 h entry invented by an edit; a needless "kept for review" item; uncovered time removed without notice)
depends-on: TASK-072 (stacked: branch task-073-followups starts from origin/task-072-undo-cut-log-past cdac4f7). Next train
  after release-rc1; not in rc1.
context:
  Autonomous continuous engineering per the owner directives 2026-12-09/10 and 2026-12-12 ("continue non-conflicting
  development while awaiting approval"), relayed by the orchestrating Claude thread on 2026-12-12; built by a Claude
  sub-agent (claude2), reviewed by another account. (1) saveRetroEntry refused equal times only for new blocks, so an
  edit to 09:30-09:30 saved 24 h. (2) A cut, a takeover by another device and a take back here left the local cursor
  as it was, so the Undo was sent and the coordinator held it ("kept for review"). (3) On the first drain after an
  upgrade, a scheduled block fenced on an earlier build whose write never arrived settled with no notice, although the
  earlier build had said its captured time was retained; DECISIONS #51 said "never discarded silently". Red zone (Undo
  of the timer cursor; accounting review of settled scheduled blocks): gate `approved`.
objective:
  An edit never saves an empty or 24 h window; an Undo the server would hold after a takeover and take back gets the
  clean refusal before anything is queued; an abandoned scheduled block's uncovered slot is shown once with "Log this
  time" / "Don't log" and never logged automatically; DECISIONS #51 says what the user is actually told.
files:
  index.html (Retro Log modal `saveRetroEntry`; Undo `undoServerTimerMovedOn`, `requestAcknowledgedUndo`; accounting
  review `accountingAbandonedScheduledBlock`, `accountingReviewItems`, `renderAccountingReview`); www/index.html mirror;
  tests/accounting-task073-followups.spec.js (new); tests/c1-scheduled-autolog-coverage.spec.js (+2 cases, 2 control
  asserts); .github/workflows/ci.yml (mandatory list, MANDATORY_COUNT 761, pins); CODEMAP.md, DECISIONS.md (#51
  corrected, #54 pointer, #55), CHANGELOG.md, TEST_REPORT.md. No change to storage.js, timer-command.js,
  accounting-command.js, rules, auth, entry schema, household-my-day.* or any ?v= token.
acceptance:
  - [x] An edit of a single entry, or of a merged block, to equal start and end times is refused ("Not saved: ... is an
        empty time window ..."), nothing changes, the form stays open (both roles); a real edit then saves; a genuine
        overnight edit (22:00-23:00 -> 23:00-01:00) still splits from the entry's own day.
  - [x] Phone cut at 40, PC takeover 41, phone takes back 42, phone Undo: "Undo did not run: your timer has moved on
        ..."; server entries and timer unchanged; no Undo command in the queue or history, no review item; an action
        taken after the take back still undoes exactly; Stop 50 tiles [0,50] once.
  - [x] A block fenced on 7e86d4a whose write never arrived, settled after the upgrade: one review row "Scheduled block ·
        Scribe shift · ... was not logged" with "Log this time" / "Don't log"; not logged by more drains, producer ticks
        or a reload; "Log this time" logs the slot exactly once; "Don't log" keeps it unlogged; not listed again after a
        reload. No row when the occurrence is on the server (edited or deleted there) or the slot is covered.
  - [x] DECISIONS #51 states that the settle is silent by itself, what the earlier build said, that the archived original
        is not visible, and the N-2 nuance; #55 records the choices.
  - [x] New tests red on cdac4f7 (T073_RUNTIME_REF / C1_RUNTIME_REF), green after.
constraints:
  - Hard Rules intact (doPing guard, heartbeat stops, crash IIFE, INIT order, rules, auth, entry schema untouched).
  - Rebase-friendly onto release-rc1: no change to the household-my-day.js ?v= token line, household-my-day.* or the
    release-rc1 CI pins beyond this branch's own re-pin commit.
  - Never push to main, deploy, change rules, or touch production / real accounts.
verification:
  - New tests x10, TASK-069 (C-1) / 070 / 071 / 072 specs x1, mandatory suite + judge (MANDATORY_COUNT 761 = 753 + 8),
    cross-device acceptance 18/18 0 gaps, 4:05 phone fixture >=20x, npm test, lint, www parity, release pins; hosted CI
    via workflow_dispatch. Evidence: D:/ChronaSenseQualificationEvidence/20261212-task073/BUILD_EVIDENCE.md.
review: 20261213-review-073 (claude1) APPROVE WITH NITS, no must-fix; gate `approved` (held, red zone).
release-rc2 (integration on production main 3428f52, built by claude1; reviewed separately before it ships):
  - Rebased: ab50a83, 43eefe4, fd1642f cherry-picked; cdb4ff4 (pins only) dropped and the pins recomputed.
  - SF-1: a same-id entry already on the server counts as coverage in `prepareKeptLog` (unless it is this command's own
    write); a refused simultaneous send is archived by `recoverKeptLog`. Two devices pressing "Log this time" for the
    same slot: logged once, the other settles with "Another device already logged that time", nothing waits.
  - SF-2: "Log this time" for a scheduled block falls back to the block's own energy, not `deep`.
  - rc1 review SF-1: tests/time-ack-undo.spec.js `savedSession` polls the page's cursor (test only).
  - DECISIONS #55 limit 4 (N-2) and the rc2 amendment. Evidence: D:/ChronaSenseQualificationEvidence/20261213-release-rc2/
    BUILD_EVIDENCE.md.

### TASK-079 - RC3 reliability follow-ups: an edited "Log this time" race settles; a re-offered slot logs; #55 limits; validPlanDate never throws
status: review
owner: claude1 (built by a Claude sub-agent on account 1)
source: orchestrator-planned follow-ups from independent reviews, under the owner's continuous-engineering directive
  (2026-12-09/10, 2026-12-12); neither an approved BUILD_QUEUE item nor an owner-direct instruction (same sourcing as
  TASK-073, 20261213-review-073 N-4). Findings: release-rc2 review (D:/ChronaSenseQualificationEvidence/
  20261213-review-rc2/REVIEW_REPORT.md SF-A, SF-B, N-1); TASK-074 review (20261213-review-074) note that
  plan-tomorrow-model.js `validPlanDate` throws on an impossible date.
priority: P2 (saving waits on a pre-existing corner; a button that silently does nothing; docs overstate; a helper throws)
depends-on: none (branch task-079-rc3-followups from origin/main 3d14ece, release-rc2 live).
context:
  Red zone (accounting coordinator recovery of a "Log this time" command; review-list logging): gate `approved`.
  (1) SF-A: both devices press "Log this time" for the same slot; the loser's PATCH is refused and its immediate
  re-read fails (or it was stuck on a pre-rc2 build); the winner then edits its entry (revision 2). The loser's
  landing proof is `U`, so `recoverKeptLog` declines; Keep server version throws `captured-time-needs-resolution`.
  The command stays `unknown`, saving and logging wait. The server holds the slot exactly once. (2) N-1: after "Log
  this time" logged a slot (entry id = the gap's end), trimming that entry below half re-lists the row; "Log this time"
  builds the same id, the local reducer refuses it, and nothing happens, with no toast. (3) SF-B: DECISIONS #55's
  rc2 amendment says "saving never waits" and "a command already stuck that way on release-rc1 settles"; the
  edited-since (SF-A), ordered pre-fix (N-2) and tombstone cases do not. (4) `validPlanDate('2026-13-01')` throws
  RangeError instead of answering false (calendar-plan-model.js guards it locally).
objective:
  A "Log this time" command whose own write provably never landed OR whose landing is unproven (`U`) settles
  automatically, archive-first, when the server now covers its whole span; anything less stays on today's path.
  "Log this time" on a re-listed row logs exactly the uncovered gap, never overlapping existing time, never twice.
  #55 states its real limits. `validPlanDate` answers false for impossible dates.
files:
  index.html (Accounting coordinator wiring `recoverKeptLog`; review list `logAccountingKept`); www/index.html mirror;
  plan-tomorrow-model.js (+ www mirror, functions/shared copy if generated); calendar-plan-model.js comment;
  tests/c1-scheduled-autolog-coverage.spec.js (+ cases); plan-tomorrow.test.js (+ cases); .github/workflows/ci.yml
  (MANDATORY_COUNT, release pins); CODEMAP.md, DECISIONS.md (#55 limits, #59; #56-#58 are held by TASK-074/075/076), CHANGELOG.md,
  TEST_REPORT.md. No change to storage.js, timer-command.js, accounting-command.js, rules, auth or entry schema.
acceptance:
  - [x] SF-A on this build (simultaneous press, the loser's re-read after its refused PATCH fails, the winner edits its
        entry to revision 2, then the loser drains): the loser settles `fenced-reconciled / kept-span-covered`, nothing
        retained, saving/logging not blocked, no Keep server version; server and each device hold the slot exactly
        once with the winner's edited content; the original is archived byte-exact first; same after a reload.
  - [x] SF-A persisted on the pre-fix build b55e870, winner edited, upgrade to this build: same result.
  - [x] Controls stay on today's path: the winner trims its entry so the span is only partly covered, or deletes it
        (tombstone): the loser is not settled automatically (retained), nothing is written by it.
  - [x] N-1: log the slot, trim the entry below half, the row is re-listed; "Log this time" logs exactly the re-opened
        gap once (server and device), never overlapping the trimmed entry, with the "Logged ..." toast; the row then
        goes away and stays away after a reload. An existing entry is never rewritten.
  - [x] Two devices pressing "Log this time" for the same slot still log it once (rc2 SF-1 tests unchanged, green).
  - [x] DECISIONS #55 amendment states the edited-since, ordered pre-fix (N-2) and tombstone limits and what TASK-079
        changes; CODEMAP updated.
  - [x] `validPlanDate` returns false (never throws) for 2026-13-01, 2026-02-30, 2026-00-10; true for real dates.
  - [x] New tests red on 3d14ece (C1_RUNTIME_REF=3d14ece), green after.
constraints:
  - Hard Rules intact (doPing guard, heartbeat stops, crash IIFE, INIT order, rules, auth, entry schema untouched).
  - Never lose, duplicate or resize time; never discard uncertain work: when not provably safe, today's path stays.
  - Never push to main, deploy, change rules, or touch production / real accounts. Test data only.
verification:
  - New tests x5, mandatory suite + judge (MANDATORY_COUNT updated), npm test, lint, wider suite vs known-failure
    baseline, cross-device acceptance (5 gates, 0 gaps), owner matrix for affected paths (3d14ece entries read back
    identical), www parity, release pins; hosted CI. Evidence: D:/ChronaSenseQualificationEvidence/20261213-task079/
    BUILD_EVIDENCE.md.
built: 19bdf44 (fix + tests + docs), 62b1307 (pins), docs commit after; DECISIONS entry numbered #59 (#56-#58 held by the
  TASK-074/075/076 branches). Also "Keep server version" releases a wholly covered "Log this time" (a press before the
  next drain on this build, or a command left `cancelling` by 3d14ece). Hosted CI 49059980842 success 16/16.
noticed, not built: calendar-plan-model.js keeps its local guard and a now-stale comment saying the shared helper throws
  (governed ?v= group; change with the next token move). The "Another device already logged that time" toast wording
  (rc2 review N-3) is unchanged.
### TASK-074 - Execution Review Log P0: the pure shared model (schema v1)
status: review
owner: claude2 (built 01e4b89/b7b969b, orchestrator override of the codex default); Rework 1 by claude1 (the reviewer of
  b7b969b implements its own findings, orchestrator instruction 2026-12-13), so claude2 reviews Rework 1
source: owner-direct (owner message 2026-12-13 Asia/Manila, "ChronaSense - Durable Execution and Continuous Improvement
  System", in the orchestrating thread; relayed by the orchestrating Claude thread and verified against the owner's own
  message before recording)
priority: P0 (the owner's next objective after RC1)
depends-on: none (base origin/main 3428f52 = production RC1)
context:
  Spec: D:/ChronaSenseResearch/EXECUTION_REVIEW_LOG_AUDIT_20261213.md (Phase 1 audit, sec. 3-sec. 4, sec. 11). The owner's message
  gives the goal (durable, structured, MCP-retrievable daily execution reviews), the scope (P0 log + MCP capabilities;
  experiments / cumulative reviews / goals designed for, not built), constraints (no startup cost, bounded reads, no
  new UI, no change to timer/focus/planning/sync, facts vs AI separate, never infer unchecked = missed, isolated test
  data only), acceptance tests and stop conditions (no production deploy without explicit approval; RC batch approval
  does not cover this feature). Orchestrator defaults adopted (owner may override; built to be easy to change):
  D1 write scope `chronasense:review.write`, reads reuse `chronasense:read`; D3 correction = whole-day replace with a
  required correction note + expectedRevision; D4 no MCP deletion, revisions immutable; D5 the app Day Review
  (`rooms/uid_<uid>/reviews/<date>`) untouched, echoed read-only later; D6 day D records the wake that started it and
  the bedtime that ended it (even after midnight), unknown until corrected; D7 optional `seriesKey`; task key =
  `carriedFromId || itemId`; occurrence = plan day + itemId on a waking-day date; data at top-level
  `uid_<uid>/executionReviews/` (not inside rooms/), owner-only.
objective:
  One pure, dependency-free module (root authority + generated functions/shared/ copy) that every later P0 layer uses:
  input validation + normalization, canonical hashing, revision tokens, task / occurrence / series keys, the head
  record and its summary / task-index / series-index projections, the one multi-path patch, computed review state and
  coverage, save / correction decisions, range + history read shaping, waking-day date rules, size bounds and the
  RTDB wire form with its exact inverse. No Firebase, no app wiring, no index.html change, no startup cost.
files:
  execution-review-model.js (new), functions/shared/execution-review-model.js (generated), execution-review-model.test.js
  (new), scripts/functions-shared.mjs (SHARED_FILES), package.json (test chain + lint list), eslint.config.js (module
  block), npm-test-wiring.test.js; CODEMAP.md, DECISIONS.md (#56), CHANGELOG.md, TEST_REPORT.md. No served file, rules,
  Functions source, Worker or storage change.
acceptance:
  - [x] validateReviewInput: explicit waking-day date (required, never "today", not future in the account zone, <= 400
        days old); facts vs ai separation (AI-only keys in facts, fact keys in ai and server keys in input each refused
        with their own reason); statuses completed/partial/missed/intentionally_deferred/canceled/unknown; root causes
        v1 (owner's list + other_unknown with otherLabel), multi-valued, optional; user text verbatim (refused, never
        rewritten or truncated); unplanned accomplishments; approval approvedByUser === true; explicit null for every
        unreported field, [] = explicitly none; canonical ordering.
  - [x] Waking-day windows for any IANA zone: wake on D; bedtime in [D 12:00, D+2 00:00) so 01:20 on D+1 belongs to D;
        bedtime after wake; instants ISO-8601 with an offset; no future instants; DST zone covered.
  - [x] Coverage: an unreviewed plan item is listed in coverage.unreviewedItemIds, never counted as missed; reviewState
        computed (missing / incomplete / complete), never accepted from input.
  - [x] canonicalReviewHash (RFC 8785, identical to functions/src/canonical-json.js), revision tokens `err1:<n>:<hash>`,
        task key `tk1_<sha256(carriedFromId || itemId)>` (moves, ocarry1 and nested legacy carry ids), occurrence key,
        normalizeSeriesKey.
  - [x] buildReviewHead (snapshot copy, NOT_FOUND for a missing occurrence, duplicate task key refused, revision
        chaining + correction note), projections, buildReviewPatch (one multi-path write under executionReviews only,
        nulls for dropped tasks/series), decideSave / decideCorrection (unchanged / CONFLICT review-exists /
        STALE_REVISION / NOT_FOUND / revision cap), summarizeRange (<= 31 days, missing named, never failure),
        taskHistoryPage (newest first, cursor, cap 30).
  - [x] Wire form: headToWire / normalizeWire round-trip exactly (hash verifies after readback), RTDB object-form arrays
        accepted, future vocabulary tolerated, malformed records refused with a typed result.
  - [x] Size bounds: submitted review <= 30 KiB canonical (a 30-task batch stays under the backend's 64 KiB body), head
        <= 48 KiB; refused whole with DOMAIN_LIMIT, never truncated.
  - [x] Typed errors: ExecutionReviewError with Action API codes (INVALID_INPUT, DOMAIN_LIMIT, NOT_FOUND, CONFLICT,
        STALE_REVISION), kebab-case reason, details.field; messages never contain user text.
  - [x] Rework 1 (claude1 review D:/ChronaSenseQualificationEvidence/20261213-review-074/REVIEW_REPORT.md):
        M1 an operational target id with an impossible month/day (2026-13-01, -00-10, -12-32) is INVALID_INPUT
        target-id for tasks[].occurrence and mainPriority.ref, never an untyped RangeError; S1 carry unwrapping to a
        fixed point (one task key over a 15-hop legacy chain), carry ids up to 1024 chars with the root <= 200; S2 with a
        known wake the bedtime is at most 24 h after it (orchestrator default); S3 optional facts.unknownItemIds (<= 120,
        unique, active in the plan, disjoint from detailed tasks) counted as reviewed-unknown, never missed, so a day
        with more than 30 items can be complete (orchestrator default); S4 unknown keys echoed truncated (64 chars +
        length); N1/N2 date and timezone in the content hash; N5 rootCauseVocabularyVersion stored per head.
constraints:
  - Pure: no Date.now(), no I/O, no Firebase, no DOM; imports only packaged shared models.
  - No served-file, rules, Functions-source, Worker, storage or index.html change (web pin, bundle pin, rules pin
    unchanged).
  - Owner-direct: interactive only, never Execution: Chained or run by the dispatcher.
verification:
  - node --test execution-review-model.test.js; npm test; npm run lint; functions-shared parity; www parity; release
    pins (D:/t/pins.mjs) equal to main's; mandatory suite + judge; hosted CI via workflow_dispatch.
    Evidence: D:/ChronaSenseQualificationEvidence/20261213-task074/BUILD_EVIDENCE.md.
gate: `done`-eligible on its own (an unused pure module), but held as `approved` with TASK-075/076 per the audit.

### TASK-075 - Execution Review Log P0: rules for uid_<uid>/executionReviews
status: review
owner: codex
source: owner-direct (same owner message 2026-12-13; audit sec. 4.3, sec. 4.7, sec. 11 TASK-075)
priority: P0
depends-on: TASK-074 merged into main
context:
  An owner-read, action-token-write node with rules-enforced atomic revisions (REST PATCH has no If-Match; the rules
  are the CAS). Partner and shared/public paths unaffected. Stop condition (audit sec. 12): if the linked-revision
  predicate cannot be expressed on the emulator, stop and propose the ETag fallback to the Architect.
objective:
  New `$userNode` child `executionReviews` with named predicates reviewOwnerRead, reviewActionKind, reviewDateKey,
  reviewRevisionNext, reviewRevisionLinked, reviewRevisionCreateOnly, reviewSummaryLinked, reviewIndexLinked,
  reviewNoDelete (+ seriesIndex linkage), writes only by an ID token with chronasenseActionKind == 'execution_review'.
files:
  scripts/firebase-rules-builder.mjs, generated firebase.rules.json, firebase-rules.test.js,
  firebase-rules-emulator.test.js, firebase-rules-mutation.test.js, fence-rules-fixtures.js.
acceptance:
  - [x] AT11 (owner read OK; partner read denied; ordinary owner token write denied; other user denied; second
        allowlisted user isolated) and the AT5 concurrency half (two concurrent n+1 writes: exactly one commits).
  - [x] Every new named predicate is killed by its mutation; the rules diff is limited to the new node + PREDICATES.
constraints:
  - Additive only; no existing rule changes. Serialize rules merges with L0 (rebase + regenerate).
verification:
  - npm run check:firebase-rules; npm run test:fence (Java).
built: 99485fb (rules + tests), f00a41b (accounting-capability.js rulesSha256 re-paired, root + www/), 9230f48 (CI pins),
  92a981d (shapes without per-field regexes: emulator heap, see DECISIONS #57), 9b896f2 (pin), ed30dcd (CI pins),
  721dabf (Rework 1 fields: rootCauseVocabularyVersion, facts.unknownItemIds <= 120, item ids <= 1024), 11a3ecf (pin),
  7473a7e (CI pins); stacked on TASK-074 73d29f2 (Rework 1; first built on b7b969b). 17 named predicates (DECISIONS #57): reviewOwnerRead, reviewOwnerWrite, reviewActionKind,
  reviewTargetBinding, reviewActionIdBinding, reviewDateKey, reviewRevisionNext, reviewRevisionLinked, reviewRevisionBinding,
  reviewRevisionCreateOnly, reviewSummaryLinked, reviewSummaryBinding, reviewIndexLinked, reviewSeriesLinked, reviewNoDelete,
  reviewClosedShape, reviewSizeBound. Token for TASK-076: { chronasenseActionId, chronasenseActionKind: 'execution_review',
  chronasenseActionTarget: <date> }, provenance.actionId = chronasenseActionId. Rules without the node = 93f0a774... (additive).
  ARCHITECT NOTE: the rules hash is pinned inside a served file (accounting-capability.js), so the rules change moves the web
  and bundle pins (36374911... / 31f25898...; rules 10c7f21f...). The audit assumed no served-file change (AT15); the only
  served byte is that never-compared constant. Rules deploy needs owner approval; deploy the rules from the same commit as the
  web build that carries the matching accounting-capability.js rules pin (DECISIONS #57; corrected in TASK-078, re-review NIT-2).
  Evidence: D:/ChronaSenseQualificationEvidence/20261213-task075/BUILD_EVIDENCE.md.
rework 1 (review 2026-12-13 claude1, CHANGES REQUIRED; D:/ChronaSenseQualificationEvidence/20261213-review-075/):
  - [x] MF-1: the revision copy is validated with the full regex-free head shape (closed, LIMITS-bounded); copy-only
        tamper mutants prove reviewClosedShape and reviewSizeBound on the copy; comment and DECISIONS #57 corrected.
  - [x] MF-2: new predicate reviewOneRevisionPerAction (when a head exists, its provenance.actionId !== the token's
        action id), killed by its own mutant; revision-cap emulator case uses one action id per revision. TASK-076
        contract checked: it never needs one token to advance a head twice.
  - [x] SF-2: DECISIONS #57 deploy wording = rules from the same commit as the web build carrying the matching
        accounting-capability.js rules pin. N1: 02-29 only in leap years. N2 declined (model has no monotonic clock),
        N3/N4 recorded as known limits.
  - OWNER ACCEPTANCE ITEM (SF-1, before the held merge): merging changes the served accounting-capability.js
    (rulesSha256 constant, root + www/; no runtime effect), which moves the web/bundle pins. Audit sec. 12 named any
    served-file change a stop-and-escalate condition; the owner must accept it explicitly. Pins now: web 4286eb7e...,
    bundle f0d9998e..., rules c06c20ce....
  built (rework): 5b5d275 (rules, tests, capability pin, DECISIONS #57), 1abe45c (CI pins).
  Evidence: D:/ChronaSenseQualificationEvidence/20261213-task075-rework/BUILD_EVIDENCE.md.
gate: `approved` (red zone: rules/security).

### TASK-076 - Execution Review Log P0: Functions commands and queries
status: review
owner: codex
source: owner-direct (same owner message 2026-12-13; audit sec. 4.4, sec. 4.6, sec. 11 TASK-076)
priority: P0
depends-on: TASK-074 merged into main (integrates against TASK-075 rules on the emulator)
context:
  Two command kinds (execution_review_save, execution_review_correct) and three query kinds (get_execution_review,
  get_execution_reviews, get_task_review_history) through the existing Action API pipeline, reusing receipts,
  identity binding, scopes, nonces, the plan read model for snapshots, and the TASK-074 model for every decision.
objective:
  Receipt claim/replay, plan snapshot via plan-read (present/tombstoned/relocated accepted, NOT_FOUND refused), one
  atomic PATCH, verified readback, unknown-outcome recovery; bounded key-range reads; app Day Review echoed read-only.
files:
  functions/src/envelope.js, functions/src/service-auth.js (KNOWN_SCOPES + chronasense:review.write),
  functions/src/action-api.js, functions/src/user-scoped-rtdb.js, new functions/src/execution-review-action.js, new
  functions/src/execution-review-query.js, functions/test/execution-review-*.test.js (+ two-user-identity,
  response-limit, authority-boundary extensions), root execution-review-emulator.test.js.
acceptance:
  - [x] AT1-AT9, AT12-AT14, AT16 (Functions side), including the get_execution_review response arithmetic under 64 KiB
        (48 KiB head + unknownFields + revision list + app Day Review echo: bound or omit the echo when it does not fit).
        Evidence: functions/test/execution-review-action.test.js (24), execution-review-query.test.js (12), +6 in
        user-scoped-rtdb / authority-boundary / two-user-identity / response-limit; root execution-review-emulator.test.js
        (13, owner ATs end to end + rules CAS + re-review nits + latency). Response rule: DECISIONS #58; API: functions/README.md.
constraints:
  - No plan writer imported; no rooms/ write; logs carry codes only; no change to existing kinds.
verification:
  - cd functions && npm test; the emulator suite.
  - Stacked on TASK-075 (origin/task-075-execution-review-rules 1782aee, rebased onto 73d29f2): the emulator suite
    runs against this branch's own generated rules (13/13; it would skip "PENDING TASK-075" only on rules without the
    uid_<uid>/executionReviews node). Merge order 074 -> 075 -> 076.
  - TASK-074 re-review nits applied at the Functions boundary: N-a (canonical account zone, never a request value)
    and N-c (clear NOT_FOUND for a kept bulk-unknown id that was deleted or moved, at the caller's index).
gate: `approved` (red zone: Functions/auth/data).

### TASK-077 - Execution Review Log P0: Worker MCP tools and scope
status: review
owner: codex (implemented by claude2 2026-12-13 while Codex was unavailable; branch task-077-execution-review-worker on 076 2432477)
source: owner-direct (same owner message 2026-12-13; audit sec. 4.6, sec. 11 TASK-077)
priority: P0
depends-on: TASK-074 merged into main (built against TASK-076's contract with fakes)
context:
  Five MCP tools following the existing conventions; the Worker's 8 KiB request cap (mcp.js maxRequestBodySize) must
  rise so a one-batch review (<= 30 KiB canonical, TASK-074 LIMITS.inputBytes) fits within the backend's 64 KiB.
objective:
  zod schemas and descriptions (approval, overnight and never-infer-missed rules), REVIEW_WRITE_SCOPE, consent wording,
  raised body cap, unknown-write retry shape.
files:
  workers/chronasense-conversational-bridge/src/mcp.js, src/action-client.js, src/index.js,
  test/execution-review.test.js.
acceptance:
  - [ ] AT17, AT16 (Worker side), scope challenge behaviour, unknown-write retry shape; existing tools byte-for-byte
        unchanged in behaviour.
verification:
  - Worker npm test, npm run check:bundle.
gate: `approved` (red zone: MCP/auth).

### TASK-078 - Execution Review Log P0: acceptance, docs and release runbook
status: review
owner: codex (implemented by claude2 2026-12-13 while Codex was unavailable; branch task-078-execution-review-acceptance)
source: owner-direct (same owner message 2026-12-13; audit sec. 6, sec. 8, sec. 11 TASK-078)
priority: P0
depends-on: TASK-075, TASK-076, TASK-077 merged into main
deviation (recorded 2026-12-13): merging to main is the production web release and awaits the owner's explicit
  feature approval, so this task is built STACKED like 075-077: branch task-078-execution-review-acceptance from
  origin/task-077-execution-review-worker 97c92b2 (chain 074 -> 075 a228091 -> 076 2432477 -> 077 97c92b2, each
  independently approved and held). Merge order 074 -> 075 -> 076 -> 077 -> 078.
objective:
  End-to-end proof (AT1-AT17 mapped to evidence) and operating docs: docs/CHRONASENSE_ACTION_API_V1.md review section,
  docs/EXECUTION_REVIEW_CONVERSATION_PROTOCOL.md, release runbook (rules -> Functions -> Worker, reconnect, read-only
  production check, rollback), DECISIONS/CODEMAP updates.
acceptance:
  - [x] Every AT has passing evidence under D:/ChronaSenseQualificationEvidence/<date>-TASK-07x/; AT15 (rework 1,
        rebase-proof): against the base main the only served change is the accounting-capability.js rulesSha256
        constant (root + www/), recomputed pins = ci.yml (= --expect-pins). scripts/execution-review-acceptance.mjs maps AT1-AT17 to named tests (model, Functions, rules static /
        emulator / mutation, both e2e suites, Worker) + recomputed pins; evidence 20261213-TASK-078/AT_MAP.md.
  - [x] New end-to-end conversational test execution-review-conversation-emulator.test.js: Worker MCP tool -> signed
        Action API -> Functions -> RTDB emulator under the real rules -> readback (save, lost answer + same-id retry,
        whole-day correction with note, get date / range / task history, overnight attribution, unplanned
        accomplishment, unchecked != missed, 20 max-size revisions read whole by a retry under the 1 MiB cap).
  - [x] Docs: docs/CHRONASENSE_ACTION_API_V1.md section 16; DECISIONS #57/#58 extended, #60 new (#59 left to
        TASK-079); CODEMAP TASK-077 + TASK-078 sections; docs/EXECUTION_REVIEW_CONVERSATION_PROTOCOL.md; Worker README
        (review tools, review.write step-up); release runbook docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md (+ copy in
        D:/ChronaSenseResearch).
  - [x] Reviewer nits folded in: 075 NIT-1 ("a token cannot write two consecutive revisions" + #57 known limit 6) and
        NIT-2 (TASK-075 deploy line); 076 N5 implemented (a retry against a head whose revision list is
        missing/empty/malformed/lacks the required r<n> copy answers PENDING_UNKNOWN; 3 tests, mutant-killed), N6 / N1
        (measured: 650,396 B of 1 MiB) / N2 documented (#58 known limits 4-6); 077 nit 1 (CI count 50, addendum in
        077 evidence + TEST_REPORT), nit 2 (README), nit 3 (strictObject output coupling, #60 / API doc / README),
        nit 4 (timezone wording "the account timezone (the owner's is Asia/Manila)" in the review tool descriptions).
constraints:
  - The production deploy is a separate owner action needing explicit approval (not covered by RC batch approval).
  - Only served-file-neutral changes: the one Functions change (N5) and the Worker description wording ship with the
    held chain; this task changes no served byte (the chain's only served change stays the capability constant).
rework 1 (2026-12-13, claude2, review-078 REQUEST CHANGES):
  - [x] MF-1: acceptance script pins parameterised (--expect-pins / ci.yml at the commit; no hard-coded TASK-075
        values); AT15 restated as the served-delta invariant against --base (merge-base; --require-rebased); runbook
        sec. 2 rebase -> re-pin -> hosted CI -> acceptance with new pins -> range-diff re-review -> production; P2/P4/P6
        cite the rebased pins/SHAs; DECISIONS #60 AT15 wording. The chain rebase itself is the orchestrator's single
        step after RC3 (not done here).
  - [x] MF-2: runbook sec. 7/9/9.1 + P9 and DECISIONS #60: a Worker rollback after the reconnect refuses every tool
        until an owner reconnect without review.write; forward-fix Worker documented as the preferred option (not built).
  - [x] Nits N-1 (isRevisionList moved above resultFor's docblock), N-2 (REST rules read needs separate credential
        authorization; console default), N-3 (check:www-parity before push), N-4 (`outcome: unknown` wording in API
        sec. 16), N-5 (AT_MAP startup-counts note); review sec. 6 owner decisions folded into runbook sec. 10.
gate: `approved`.

### TASK-080 - CI attempt-1 wider-shard races: settle two racy specs, hold long evaluates, upload blocking-failure traces
status: review
owner: claude1 (built by a Claude sub-agent on account 1); rebased onto 4bdc9e7 by claude2
source: orchestrator-planned follow-up from independent reviews, under the owner's continuous-engineering directive
  (2026-12-09/10, 2026-12-12); neither an approved BUILD_QUEUE item nor an owner-direct instruction (same sourcing as
  TASK-073 and TASK-079, 20261213-review-073 N-4). Findings: TASK-077 review (D:/ChronaSenseQualificationEvidence/
  20261213-review-077/REVIEW_REPORT.md §8, "track the recurring attempt-1 wider-shard cascade") and its diagnosis
  (D:/ChronaSenseQualificationEvidence/20261213-ci-cascade/DIAGNOSIS.md).
priority: P2 (hosted CI attempt 1 fails often enough that every release needs a rerun; no product impact)
depends-on: none (built on branch ci-shard-cascade-fix from origin/main 3d14ece; rebased without conflicts as
  task-080-ci-race-fixes onto origin/main 4bdc9e7, release-rc3 live).
context:
  Not red zone: tests and CI only, no served or browser-loaded file, no accounting logic: gate `done`.
  The diagnosis found no cascade. The ~45-50 failures per failed wider shard are the recorded known-failure baseline
  (scripts/ci-known-failures.json), present on green runs too. Each failed attempt 1 was blocked by exactly one test
  outside the baseline, a different one each time, each an independent race in the test:
  (1) task-completion.spec.js:245 opens "More actions" while the Undo is in flight (row `aria-busy`); the settlement
  re-renders the row and discards the menu, so "Done earlier" never appears (reproduced 1/30 at 6 workers).
  (2) daily-routines-ui.spec.js:337 neither awaits the staged Focus start nor the `takeOverSyncedFocusTimer()` result.
  (3) accounting-extension-mv3.spec.js:155 and zz-overnight-integration.spec.js "storage full": "Execution context
  was destroyed" on a long `page.evaluate`, the Chromium CDP "Promise was collected" artefact (trace: no navigation),
  already handled elsewhere by `holdEvaluates(test)` (TASK-068). CI uploaded no trace for wider-suite failures.
objective:
  The four racy tests wait for what they assert on, so attempt 1 of the wider shards stops failing on them; any future
  blocking wider failure arrives with its trace and error context.
files:
  tests/task-completion.spec.js, tests/daily-routines-ui.spec.js, tests/accounting-extension-mv3.spec.js,
  tests/zz-overnight-integration.spec.js, scripts/ci-test-report.mjs (+ scripts/ci-test-report.test.js),
  scripts/ci-run-wider.mjs, .github/workflows/ci.yml (evidence upload step only), .gitignore, TASKS.md, CHANGELOG.md,
  TEST_REPORT.md. No served file, index.html, www/, storage.js, accounting, rules, auth or entry schema change.
acceptance:
  - [x] task-completion:245 waits until the row is no longer `aria-busy` and the completion is `unfinished` before
        opening the row menu; assertions unchanged.
  - [x] daily-routines-ui:337 waits for `focusStartTime`, asserts `takeOverSyncedFocusTimer()` resolves true and awaits
        `confirmExitFocus()`, as every other spec does.
  - [x] The MV3 and zz-overnight specs use the existing `holdEvaluates(test)` helper; assertions unchanged.
  - [x] `ci-test-report.mjs legacy` with `CI_BLOCKING_EVIDENCE_DIR` copies the trace and error context of each failure
        outside the baseline (deduplicated by path) into `<dir>/<n>-<test>/`, and creates nothing when there is none
        (2 new tests, red before, green after); `ci-run-wider.mjs` sets it to `wider-<shard>-evidence`.
  - [x] CI uploads `evidence-wider-<shard>-attempt-<n>` (14 days) only on failure; the name never matches the
        regression-report job's `wider-*` download pattern.
  - [x] Release pins equal main's (web fc2ba97c..., bundle 26f3d6b4..., rules 93f0a774...): no served file changed.
  - [x] Hosted CI attempt 1 green on the rebased head (runs in BUILD_EVIDENCE).
constraints:
  - Test and CI changes only. No served file, no accounting logic, no assertion weakened, no baseline entry added.
  - Never push to main, deploy, change rules, or touch production / real accounts.
verification:
  - npm test, lint, `node --test scripts/ci-test-report.test.js`, www parity, release pins (D:/t/pins.mjs); the four
    touched tests with --repeat-each >= 10; one pass of the four whole specs against the baseline; hosted CI
    (workflow_dispatch) twice. Evidence: D:/ChronaSenseQualificationEvidence/20261213-task080/BUILD_EVIDENCE.md.
built: fcad0aa (two racy specs + blocking-failure evidence upload), 40a0f7c (holdEvaluates in MV3 and overnight specs);
  originally 3cc18ba / c5f3282 on ci-shard-cascade-fix, rebased onto 4bdc9e7 with no conflict (range-diff identical).
not done (recommendations in the diagnosis): `holdEvaluates` applied suite-wide (for example from a shared fixture);
  shrinking the 227-test known-failure list, which masks real "app never initialises" failures; a single retry for
  `playwright install --with-deps` / gradle downloads on runner-infrastructure failures.

### TASK-081 - F-066x: Focus Exit pressed right after the device wakes past the planned work end credits the sleep
status: review
owner: claude2 (implementation sub-agent on account 2)
source: orchestrator-planned follow-up from independent reviews, under the owner's continuous-engineering directive
  (2026-12-09/10, 2026-12-12); neither an approved BUILD_QUEUE item nor an owner-direct instruction (same sourcing as
  TASK-073/079/080). Finding: TASK-069 re-review (D:/ChronaSenseQualificationEvidence/20261211-rereview-069/
  REVIEW_REPORT.md §5 "side observation") and 20261212-rereview-069c N-1, logged as F-066x ("X4 Exit race after resume").
priority: P1 (time mis-sized: a 25-minute session logged as 40 minutes, a night's sleep logged as 10 hours of Focus work)
depends-on: none (branch task-081-exit-race from origin/main 4bdc9e7, RC3 live).
context:
  Red zone (Focus timer accounting, entry duration): gate `approved`. The Focus producer counts its phase down one second
  per `setInterval` tick (`tickFocusProducer`), and a suspended device (lid closed, phone asleep, throttled tab) does not
  tick and is not re-synced to the clock on waking. `endWorkSession` and the reload restore always end a work session at
  its planned end (`focusStartTime + pomodoroWorkMin`), but `confirmExitFocus` logged the work entry up to the press. So
  Exit on waking past the planned end logged `[start, press]`: reproduced on 4bdc9e7, both roles, `[50,90]` for a
  25-minute session started at 50 and Exit at 90; `[50,650]` (a 10-hour entry) for Exit at 650. A reload at the same
  moment logs `[50,75]`, so the same history gave two different durations.
objective:
  Focus Exit during a work phase logs the work entry ending at the earlier of the press and the planned end, the same
  entry `endWorkSession` writes. Exit before the planned end is unchanged.
files:
  focus-mode.js `confirmExitFocus` (+ www mirror); index.html `?v=` token for focus-mode.js (+ www mirror);
  tests/accounting-stale-command.spec.js (+1 case x2 roles); .github/workflows/ci.yml (MANDATORY_COUNT, release pins);
  CHANGELOG.md, TEST_REPORT.md. No change to storage.js, timer-command.js, accounting-command.js, rules, auth or entry
  schema. No DECISIONS entry unless review asks (#61 is the next free number; #56-#58, #60 held by release-er1).
acceptance:
  - [x] Exit pressed right after waking past the planned work end (25-minute session started at 50, Exit at 90) logs
        exactly `[50,75]`, server and device, once; the timer stops; nothing blocks.
  - [x] Overnight: a session started at 100, Exit at 700, logs exactly `[100,125]`.
  - [x] Exit before the planned end still logs up to the press (`[710,720]`); heartbeat key cleared (Hard Rule 4).
  - [x] X4 exit/skip/start/enter unchanged and green, both roles.
  - [x] New test red on 4bdc9e7 (M2_RUNTIME_REF=4bdc9e7), green after.
constraints:
  - Hard Rules intact: `_stopHeartbeat` on every clean exit incl. `confirmExitFocus` (4), `doPing` device guard (7),
    INIT restore order (8); entries written by 4bdc9e7 are read unchanged.
  - Never lose, duplicate or resize logged time other than the defect; never discard uncertain work.
  - Never push to main, deploy, change rules, or touch production / real accounts. Test data only.
verification:
  - npm test, lint, mandatory suite + judge (MANDATORY_COUNT 773 -> 775), cross-device acceptance (5 gates, 0 gaps),
    truthful startup, wider suite vs baseline, owner matrix for affected paths, www parity, release pins; hosted CI.
    Evidence: D:/ChronaSenseQualificationEvidence/20261213-task081/BUILD_EVIDENCE.md.

built: 8ffbd8b (fix + test), pins + docs commit after. No DECISIONS entry (the fix aligns Exit with the existing
  planned-end rule; #61 stays free). Matrix 14/14, mandatory 775/775, wider = TASK-079 failure set.
noticed, not built: the producer countdown (alert, automatic break) still runs late after a suspend or an intensively
  throttled hidden tab; it is not re-synced to the clock on waking. Accounting is unaffected now that Exit is capped.
  Product note for review: minutes worked past the planned end are no longer credited by a late Exit, matching every
  other end path.

### TASK-082 - Test-only: the two port-51739 wider specs no longer depend on the host's loopback port
status: review
owner: claude2 (built by a Claude sub-agent on account 2)
source: orchestrator-planned follow-up under the owner's continuous-engineering directive (same sourcing as
  TASK-073/079/080); neither an approved BUILD_QUEUE item nor an owner-direct instruction. Findings: release-rc2 build
  and review, RC3 and TASK-079 TEST_REPORT entries ("the 2 outside are the known port-51739 specs").
priority: P3 (local verification noise only; CI unaffected)
depends-on: none (branch task-082-port-isolation from origin/main 4bdc9e7).
context:
  Tests only, no served file: gate `done`. On this PC 127.0.0.1:51739 (windows-hud-bridge.js HUD_BRIDGE_PORT) is held
  by an HTTP.sys listener (PID 4). Its CORS refusal is logged as a console error that the specs' "no console errors"
  check does not filter; on CI nothing listens, so the only message is "Failed to load resource", which is filtered.
  The affected specs, per the cited reports, are tests/my-day-daily-workflow.spec.js "a whole day…" and
  tests/stabilization-nav-focus.spec.js "Focus with unresolved accounting: Exit is refused…". The orchestrator brief
  named tests/focus-reload-recovery.spec.js and tests/normal-tracking-hud.spec.js (the files that mention 51739); those
  already stub the HUD fetch in-page, fail identically with the port refused in the test (startPomodoro is async and the
  spec reads the phase without awaiting it, etc.), and all 38 failures are in scripts/ci-known-failures.json. They are
  not changed here.
objective:
  Both specs give the same result whatever is (or is not) listening on 127.0.0.1:51739, the same result CI gets.
files:
  tests/my-day-daily-workflow.spec.js, tests/stabilization-nav-focus.spec.js (boot: route HUD_BRIDGE_URL, imported from
  windows-hud-bridge.js, to abort('connectionrefused')); TASKS.md, CHANGELOG.md, TEST_REPORT.md. No served file.
acceptance:
  - [x] With 51739 still held, both specs pass x10 at 1 worker.
  - [x] No assertion changed: the console-error filter and every behaviour check are as on main.
  - [x] Served files unchanged: web and bundle pins equal main's.
constraints:
  - No change to windows-hud-bridge.js or any served file; never push to main or deploy.
verification:
  - Both spec files x10; npm test; lint; www parity; pins; hosted CI. Evidence:
    D:/ChronaSenseQualificationEvidence/20261213-task082/BUILD_EVIDENCE.md.
noticed, not built: the brief's two named specs (focus-reload-recovery, normal-tracking-hud) are stale against async
  Focus/tracking starts and remain on the known-failure baseline.

### TASK-080–082 retrospective owner ratification — 2026-12-14
Owner current-session message explicitly ratifies all three documented scopes and authorizes temporary Codex orchestration for this batch only. Original source fields above are retained as historical provenance, not relabeled owner-direct retroactively.
Authorized integration: documentation nit correction; one isolated candidate from main 4bdc9e7 containing frozen 080 e07ae23, 081 87fd14a and 082 33bbd04; recompute pins/counts; full combined regression qualification; fresh independent Codex review; one consolidated report. All three remain status review pending combined independent review.
Owner confirms planned-session-end capping. Actual additional work must remain separately recordable without double counting; verify through the existing logging flow without changing accounting policy.
Safety/stop conditions: preserve history, safety gates and accounting invariants; no main merge, push, deploy, production changes, baseline weakening or permanent role/governance amendments. Stop for material product/safety/scope blockers or unavailable independent review. Hosted CI remains pending until push approval.

  qualification-progress (2026-12-14, delegated local batch):
    Final frozen mandatory777/777 strict PASS; wider1112 ran,886 pass,224 known +2 history-only
    failures,0 outsiders/skips, unchanged strict judge PASS. Node2726/0 fail/1 existing skip;
    startup7/7; acceptance18/18 with0 gaps; matrix14/14; actual extracted APK/web62/62;
    reporter19/19; functions307/307; affected080/082 repetitions pass.
    Additional actual work proved separately recordable through the existing manual form:25+15
    minutes, exact server/device totals, adjoining intervals and reload once; account-zone formatter
    portability proved. Preserved MF2 failure: due ping + Stop; only captured-Stop locator scoped,
    original assertions intact. Exact retained-state replay proves one credit in either order,
    byte-identical originals and existing Archive cleanup of the other nonblocking retained hold.
    Qualification adds no runtime/policy/baseline change; candidate runtime equals frozen081.
    Original entries/provenance and status review unchanged. Final head/tree/pins, failed evidence,
    commands and final-head package recheck: D:/ChronaSenseQualificationEvidence/20261214-batch080-082/BUILD_EVIDENCE.md.
    Hosted CI on combined SHA PENDING by no-push instruction; native/real devices NOT RUN;
    fresh independent review pending. No approval, merge, push, deploy or governance change.

### TASK-083 - Absolute-time Focus and Break timers: overslept Break capped, no late countdown, no unattended round
status: done
owner: codex (implementer); independent review by Claude (a session that did not build it)
source: owner-direct
context:
  Owner message 2026-12-22 (this session), answering the three decisions in
  D:/ChronaSenseQualificationEvidence/20261222-late-timers-after-sleep/DIAGNOSIS.md: "Yes, yes, later. Approved to
  build and test, but not deploy." plus the owner's requirement list (recorded verbatim in substance below).
  Diagnosis at d2e498b: `endBreak()` (index.html ~6116-6130) ends the Break entry at wake time, so a 5-min Break
  slept through for 8 h logs 481 min (P0, existing behaviour). The Focus producer (focus-mode.js ~358/370/372/548/939)
  counts down one per tick, so after a suspend the countdown, planned-end alert and automatic break run late by
  the sleep length. Focus work entries are already capped (TASK-081). Prototype (not code to merge):
  20261222-late-timers-after-sleep/prototype.diff. Red zone (timer state, entry duration): gate `approved`.
priority: P0 (incorrect logged durations)
depends-on: none (branch task-083-timer-absolute-time from origin/main d2e498b).
objective:
  Focus and Break timers use absolute timestamps as the source of truth. An automatically completed Break is logged
  at most its scheduled duration; unattended time after that stays untracked; no unattended Focus round starts after
  a long absence.
owner decisions (2026-12-22):
  D1 yes: time between a Break's scheduled end and the user's return stays UNTRACKED (a visible gap), never
     auto-classified as sleep or any other activity.
  D2 yes: after a long absence no Focus round auto-starts unattended.
  D3 later: background/push notifications are a separate future feature, NOT in this task.
files:
  focus-mode.js (+ www mirror); index.html Break start/end/restore/ticker sections via CODEMAP (+ www mirror, `?v=`
  tokens); tests (new spec(s) + adjust the four TASK-039 one-second-per-tick expectations, e.g.
  tests/accounting-staged-effects.spec.js, only where the new rule replaces them); .github/workflows/ci.yml
  (MANDATORY_COUNT, release pins); DECISIONS.md (next free number); CODEMAP.md if functions move; CHANGELOG.md,
  TEST_REPORT.md. No change to rules, Functions, Worker, auth or the entry schema shape.
acceptance:
  - [ ] Absolute time: Focus phase end, countdown display, planned-end alert, automatic break start/end and Break
        end are derived from stored absolute timestamps (start + duration), never from counted ticks.
  - [ ] Break auto-completion: a Break whose scheduled end passed while the device slept / tab was hidden / app was
        closed is logged exactly [breakStart, breakScheduledEnd], once, on server and device.
  - [ ] Manual end: a Break ended by the user before its scheduled end keeps its actual duration [start, press].
        (Define and test the case "user presses End after the scheduled end": logged up to the scheduled end, per D1.)
  - [ ] Unattended time after the scheduled end is untracked: no entry, no auto-classification; it appears as an
        ordinary gap (computeGaps unchanged, Hard Rule 3).
  - [ ] Long-absence threshold: defined as a named constant, documented in DECISIONS.md with its rationale (must
        exceed browser background-timer throttling, ~1 min; recommended 2 min after the phase's scheduled end). If the
        app observes a phase end later than the threshold, no Focus round auto-starts; the user sees the normal idle/
        resume choice. Within the threshold the existing auto-start behaviour is unchanged.
  - [ ] Focus after sleep: on wake, countdown shows the true remaining time; if the work phase ended during the sleep,
        the planned-end alert plays at most once and the break is placed at its true time (not restarted full-length).
  - [ ] Consistent across: device sleep (suspended timers), hidden/background tab, page refresh, app close + reopen
        (restore path), and two devices (owner device ends the Break; the other device never writes a second entry).
  - [ ] No duplicate entries, no duplicate alerts, no overlapping entries in any of the above (assert on server+device).
  - [ ] Manual timer behaviour unchanged (Start/Stop/Switch/Quick Save/Away/manual Break end before scheduled end);
        clock-change protections unchanged (accountingClockBehindAt refusal paths still fire, both roles).
  - [ ] New tests red on d2e498b, green after.
constraints:
  - Hard Rules intact: _stopHeartbeat on every clean exit (4), heartbeat IIFE (6), doPing device guard (7), INIT
    restore order (8), never lose logged time (9). Entries already stored are read unchanged; NO migration or
    rewrite of historical entries.
  - Never push to main, deploy, change rules, or touch production / real accounts. Test data only.
  - No background notifications (D3). Keep separate from the pending Execution Review Functions/Worker deploy.
  - Stop and report (do not guess) on any product/safety question not settled above.
verification:
  npm test; lint; mandatory suite + judge (MANDATORY_COUNT updated); cross-device acceptance (0 gaps); truthful
  startup; wider suite vs recorded baseline (0 outside baseline); owner matrix for affected paths; www parity; release
  pins; hosted CI. Evidence: D:/ChronaSenseQualificationEvidence/20261222-task083/BUILD_EVIDENCE.md.
  Then independent review (non-builder Claude session) → REVIEW.md; owner sees test results + historical Break audit
  before any production deploy approval is requested.
### TASK-085 - Brain Dump actions survive a device clock that is behind (P1 backlog: clock skew silently drops actions)
status: done
owner: codex (implementer); independent review by a Claude session that did not build it
source: planning/ROADMAP.md Approved Backlog P1 "Brain Dump cross-device clock skew silently drops actions"
  (owner-directed backlog item 2026-10-24). Scheduled by the owner's 2026-12-22 instruction to continue the existing
  roadmap autonomously (build + test only; no merge/deploy without approval).
priority: P1 (captures are the input to Plan; a false "ok"/"already-claimed" silently loses triage or plan adds)
depends-on: none (branch task-085-brain-dump-clock-skew from origin/main d2e498b)
context:
  `normalizeCapture()` (brain-dump-model.js ~626) rejects `updatedAt < createdAt`; every Brain Dump action stamps
  raw Date.now(). A device whose clock is even 1 ms behind the creating device (1) triages: ok:true is reported but
  the record is invalid and the next merge reverts it to untriaged; (2) adds to a plan: the claim commits as a no-op
  and the user sees a false "already-claimed". Red zone (sync/record semantics): gate `approved`.
files:
  brain-dump-model.js (action time stamping / normalizeCapture) and, only if the stamp is applied there, the Brain Dump
  action call sites in brain-dump-ui.js; generated/mirrored copies of these (www/ mirrors, functions/shared copies kept
  in parity by the existing parity check) and their import-map / ?v= cache tokens; tests: new brain-dump clock-skew
  spec/test files plus existing Brain Dump tests only where needed; .github/workflows/ci.yml (MANDATORY_COUNT, release
  pins) and any pinned generation constant the parity/pin checks require; DECISIONS.md #63; CHANGELOG.md,
  TEST_REPORT.md, TASKS.md (this entry status only). NOT: firebase.rules.json / rules builder (unless strictly
  required — then stop and report first), timer/entries/accounting, Functions action handlers, Worker.
objective:
  A Brain Dump action taken on a device whose clock is behind the record's timestamps is applied and stays applied
  on every device; the user is never told an action succeeded when it did not.
acceptance:
  - [ ] Root-cause tests red on d2e498b: triage and add-to-plan from a device 1 ms, 1 min and 1 h behind.
  - [ ] Fix stamps each action time monotonically (e.g. max(now, createdAt, updatedAt[, +1]) or the RTDB server
        offset — choose, record in DECISIONS.md #63 with reason); records written by older builds read unchanged.
  - [ ] Triage persists across merge/reload on both devices; add-to-plan claims exactly once, no false
        "already-claimed", no duplicate plan item; Action API (`brain_dump_add`) records unaffected.
  - [ ] Generated rules unchanged unless strictly required (if required, rules tests + pins updated and explained).
constraints:
  - Hard Rules intact; no change to timer/entries/accounting.
  - Never push to main, deploy, or touch production / real accounts. Test data only.
verification:
  npm test; lint; brain-dump suites incl. fence/emulator where relevant; mandatory suite + judge; wider vs baseline
  (0 outside); www parity; release pins; hosted CI. Evidence: D:/ChronaSenseQualificationEvidence/20261222-task085/
  BUILD_EVIDENCE.md
### TASK-084 - L0: Learning Plans and SOPs sync across devices (RTDB), keeping IDs
status: done
owner: codex (implementer); independent review by a Claude session that did not build it
source: approved learning-workflow plan — owner "approve learning plan" 2026-12-11 (D:/ChronaSenseResearch/
  LEARNING_WORKFLOW_AUDIT_20261210.md §4 L0, with the owner-accepted answers: SOPs sync with Learning Plans in L0,
  Capability later). Dependencies met: TASK-065/066 live, TASK-067 merged. Scheduled by the owner's 2026-12-22
  instruction to continue the existing roadmap autonomously (build + test only; no merge/deploy without approval).
priority: P1 (Plan → Do → Teach: learning data is invisible to the other device and to ChatGPT; every later
  learning milestone L1–L5 depends on it)
depends-on: none open (branch task-084-learning-sync from origin/main d2e498b)
context:
  Learning Plans (`learning-plan-model.js`, `learning-plan-repository.js`, localStorage `ta3-learning-plans-v1`) and
  SOPs (`sop-model.js`, `sop-repository.js`, `ta3-sops-v1`) are local-only, so phone and PC show different data.
  Red zone (sync + rules): gate `approved`. Rules are GENERATED by scripts/firebase-rules-builder.mjs; the rules hash
  is pinned in ci.yml and in accounting-capability.js `CAPABILITY.rulesSha256` (changing it is expected, record it).
files:
  learning-plan-repository.js, sop-repository.js (+ learning-plan-model.js / sop-model.js only for sync metadata);
  a new learning-sync module if cleaner (e.g. learning-sync.js) and its wiring in the existing init/sync path
  (storage.js only for hooking the new path, via CODEMAP); learning-plan-ui.js / sop UI only where load/save must
  go through the synced repository; focus-mode.js only if needed for exactly-once step-completion events;
  scripts/firebase-rules-builder.mjs + generated firebase.rules.json + rules tests (firebase-rules*.test.js,
  emulator/mutation); accounting-capability.js CAPABILITY.rulesSha256; www/ mirrors and ?v= / import-map tokens;
  new tests (unit, emulator, Playwright two-device); .github/workflows/ci.yml (counts, release pins);
  DECISIONS.md #62; CODEMAP.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only).
  NOT: timer/entries/accounting, Execution Review, Functions, Worker, Capability data.
objective:
  The same Learning Plans and SOPs appear on every signed-in device of the same account, edits sync both ways, and
  nothing a user already has locally is lost or renumbered.
acceptance:
  - [ ] Storage path chosen and recorded in DECISIONS.md (#62): user-scoped (follow the Execution Review precedent,
        top-level `uid_<uid>/...`, unless a documented reason says otherwise); owner-only read/write; generated rules +
        rules tests (emulator, mutation) incl. a cross-account isolation test (account B cannot read/write A).
  - [ ] One-time import: existing local plans/SOPs upload once with their IDs unchanged; repeated or concurrent
        import from two devices never duplicates a plan, phase, lesson, step or SOP; local data stays until upload is
        confirmed (never deleted on an unconfirmed write).
  - [ ] Two-device sync: create/edit/complete a step, reorder, delete (tombstone or equivalent) on device A appears
        on device B, both directions; offline edit then reconnect converges; concurrent edits to different steps
        both survive; a documented, deterministic rule for the same field edited on both devices.
  - [ ] Step completion from Focus (Done/Continue, focus-mode.js learning outcome) and Life Ledger events still
        fire exactly once per completion (no double plan_step_completed after sync echo).
  - [ ] Signed-out / offline use keeps working on local data as today.
  - [ ] Existing learning/SOP UI behaviour unchanged apart from data now syncing; Capability data stays local.
constraints:
  - Never lose or renumber user learning data; never delete local data before a confirmed remote copy.
  - Hard Rules intact; no change to timer, entries, accounting, Execution Review, Functions or Worker.
  - Never push to main, deploy, change live rules, or touch production / real accounts. Test data only.
  - Stop and report on any product question not settled here.
verification:
  npm test; lint; rules builder check + emulator/mutation suites (Java); mandatory suite + judge (counts updated);
  cross-device acceptance; truthful startup; wider suite vs baseline (0 outside); www parity; release pins (rules
  hash change documented); hosted CI. Evidence: D:/ChronaSenseQualificationEvidence/20261222-task084/BUILD_EVIDENCE.md

### TASK-086 - "End early" on the device that did not start the Break must not block logging there
status: done
owner: codex (implementer); independent review by a Claude session that did not build it
source: owner approval 2026-12-22 ("yes, build TASK-086 too") of the bug found in the TASK-083 independent review
  (D:/ChronaSenseQualificationEvidence/20261222-review-083/REVIEW_REPORT.md "Found, but not caused by this task";
  repro A13 in zz-review083.spec.js there). Recorded in planning/BUILD_QUEUE.md BQ-086. Build + test only; no merge or
  deploy without owner approval.
priority: P1 (audit reliability: a device silently stops logging until the user notices and recovers it)
depends-on: TASK-083 (merged, live). Branch task-086-end-early-other-device from origin/main ce7deb3.
context:
  Device A (phone) starts a Break; device B (pc) follows it. Pressing End early on B leaves a `break-end` accounting
  conflict (`observation-timer-source-changed`) retained on B. B then refuses every further log/timer action with
  "waits for your retained accounting operation". Entries on the server stay correct; live production and the
  pre-083 build behave the same (not a regression). Red zone (timer state, accounting): gate `approved`.
files:
  index.html (Break end / End early path and the accounting-operation retain/clear path only — navigate via
  CODEMAP.md; DECISIONS #61 for the Break cap), the accounting module(s) that own retained operations and the
  `observation-timer-source-changed` outcome (locate via CODEMAP.md), focus-mode.js only if End early routes through
  it; www/ mirrors, ?v= / import-map tokens and release pins as the existing tooling requires; new/updated tests
  (unit + Playwright two-device, built from repro A13); .github/workflows/ci.yml (counts, pins); DECISIONS.md #65 only
  if a non-obvious choice is made; CODEMAP.md if structure moves; CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry
  status only).
  NOT: rules, Functions, Worker, entry schema, learning code (TASK-087 is building in parallel), Hard Rules 1-8 code.
objective:
  Ending a Break early from either device ends it once, logs it once with its real length, and leaves both devices
  able to log and start timers normally afterwards, with no retained-operation block and no recovery step.
acceptance:
  - [ ] Red first: a Playwright two-device test reproducing A13 (Break started on A, End early on B) fails on
        ce7deb3 for the reason above, then passes.
  - [ ] After End early on B: exactly one Break entry on the server, [start, end-early time] (capped per #61 if past
        the scheduled end); A shows the Break ended without logging a second entry; no retained accounting operation
        on either device; both A and B can then log manually and start Focus/Break.
  - [ ] Symmetric paths stay correct (test each): End early on the starting device; End early on B while A is
        offline/asleep then A wakes; both devices press End within the same second; B ends after the scheduled end
        (cap); page refresh on B right after End early; an old-build peer (if the existing mixed-build harness covers
        it).
  - [ ] A genuine conflict (the timer really changed source, e.g. A switched task before B's End arrived) is still
        detected and still never double-logs or loses time; only the false conflict from B's own End is removed.
        Document the distinguishing rule.
  - [ ] Hard Rules intact (#4 heartbeat stop on every clean exit, #7 doPing device guard, #8 restore order).
constraints:
  - Never lose or duplicate logged time; never weaken an existing accounting/stale-command test.
  - No change to rules, Functions, Worker, entry schema or learning files.
  - Never push to main, deploy, or touch production / real accounts. Test data only.
  - Stop and report on any product question not settled here.
verification:
  npm test; lint; full stale-command spec; mandatory suite + judge (counts updated); cross-device acceptance;
  truthful startup; wider suite vs baseline (0 outside); www parity; release pins; hosted CI.
  Evidence: D:/ChronaSenseQualificationEvidence/20261222-task086/BUILD_EVIDENCE.md

### TASK-087 - L1: Learning Session model, plan-item activity type, and readiness check
status: done
owner: codex (implementer); independent review by a Claude session that did not build it
source: approved learning-workflow plan — owner "approve learning plan" 2026-12-11 (D:/ChronaSenseResearch/
  LEARNING_WORKFLOW_AUDIT_20261210.md §3 design + §4 L1). Dependency L0 (TASK-084) merged and live at ce7deb3
  (owner approved 2026-12-22). Scheduled by the owner's 2026-12-22 instruction "continue the non blocker things".
  Build + test only; no merge, deploy or live-rules change without owner approval.
priority: P1 (Plan → Do → Teach: gives a learning task a prepared session and an honest "ready / blocked" status;
  L2 MCP actions and L3 Focus session panel build on it)
depends-on: TASK-084 (merged). Branch task-087-learning-session-model from origin/main ce7deb3.
context:
  Audit §3 defines the shapes. Plan items (`plan-tomorrow-model.js`) carry only `kind: 'priority'|'task'`; Learning
  Plans/SOPs now sync at `uid_<uid>/learning/{plans,sops}` via `learning-sync.js` / `learning-sync-model.js`
  (DECISIONS #62). No Learning Session entity and no readiness rule exist. Red zone (plan schema, sync, rules):
  gate `approved`. Rules are GENERATED by scripts/firebase-rules-builder.mjs; rules hash pinned in ci.yml and
  accounting-capability.js `CAPABILITY.rulesSha256` (a change is expected if sessions sync; record it).
files:
  NEW learning-session-model.js (pure: normalize, create, readiness) + tests; NEW learning-session-repository.js
  (local store, per room, same pattern as learning-plan-repository.js) + tests; learning-sync.js /
  learning-sync-model.js to add a `sessions` collection under the L0 mechanism; plan-tomorrow-model.js (optional
  plan-item fields only) + its tests; any plan-item normalizer/sync path that would otherwise DROP unknown fields
  (fix only to preserve the new fields; locate via CODEMAP.md); scripts/firebase-rules-builder.mjs + generated
  firebase.rules.json + rules tests (unit, emulator, mutation) for `learning/sessions`; accounting-capability.js
  CAPABILITY.rulesSha256; import map / ?v= tokens / generated functions/shared and www/ mirrors and release pins as
  the existing tooling requires; .github/workflows/ci.yml (counts, pins); DECISIONS.md #64; CODEMAP.md;
  CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only).
  NOT: any UI (activity chooser, readiness chip, Focus session panel are L3), Worker/MCP/Functions (L2),
  timer/entries/accounting, Execution Review, Capability data, Life Ledger event contract.
objective:
  A plan item can be marked Regular / Learn / Execute SOP and point to a Learning Session or SOP; a Learning
  Session can be stored and synced like Learning Plans; and one pure function says, with a reason, whether a
  session is ready — so later steps (MCP, Focus) never have to trust an AI's claim that a session is ready.
acceptance:
  - [ ] Plan item: optional `activity: 'task'|'learn'|'sop'` plus `learningSessionId` (learn) or `sopId` (sop).
        Absent `activity` means `task`; every existing item stays valid and unchanged. Unknown/invalid values
        normalize to `task` without throwing. The new fields survive save, reload, RTDB sync round-trip and
        move/carry-over between days (test each path that rewrites items). `kind` behaviour unchanged.
  - [ ] Learning Session model per audit §3: `{id, planItemRef, learningPlanId, stepId, objectives[],
        materials[{title,url,kind,access:'open'|'login'|'offline',checkedAt,reachable}], prerequisites[], tools[],
        timebox{learn,do,verify,teach} (minutes), exercises[], verification[], recall[], expectedOutcome,
        prep{status,reason,preparedBy,preparedAt}, progress{phase,resumeAt}, outcome?}` with a normalizer that
        bounds sizes/lengths and drops malformed parts without losing valid ones. IDs immutable.
  - [ ] Pure readiness function (e.g. `computeLearningSessionReadiness(session, {durationMinutes})`) returns
        `{status: 'ready'|'blocked'|'not_prepared', reasons[]}`. `ready` requires ≥1 objective, ≥1 exercise,
        ≥1 verification criterion, a timebox whose total is > 0 and ≤ the item's duration (when given), and ≥1
        material that is `reachable === true`, or is `access: 'login'|'offline'` AND a reachable alternative material
        exists. Otherwise `blocked` with every failing reason (stable reason codes). An empty session is
        `not_prepared`. A stored `prep.status` never overrides the computed result. Table-driven unit tests cover
        each rule and its boundary (timebox exactly = duration; login-only with and without fallback).
  - [ ] Sessions sync per account at `uid_<uid>/learning/sessions` through the L0 mechanism (same merge, tombstone,
        size bound and owner-only token rules as plans/sops); rules + rules tests incl. cross-account isolation;
        two-device unit/emulator test that a session made on A appears on B and edits converge. If adding the
        collection would require a design change to L0, STOP and report instead.
  - [ ] Deleting a plan item does not delete its session (no cascade in L1); a session whose plan item is gone
        stays readable. Documented in #64.
  - [ ] No visible UI change; existing Learning Plan, SOP, Focus and My Day behaviour unchanged.
constraints:
  - Never lose or rewrite existing plan items, Learning Plans or SOPs; additive schema only.
  - Hard Rules intact; no change to timer, entries, accounting, Execution Review, Functions, Worker or Life Ledger.
  - Never push to main, deploy, change live rules, or touch production / real accounts. Test data only.
  - Stop and report on any product question not settled here.
verification:
  npm test; lint; rules builder check + emulator/mutation suites (Java); mandatory suite + judge (counts updated);
  wider suite vs baseline (0 outside); www parity; release pins (rules hash change documented); hosted CI.
  Evidence: D:/ChronaSenseQualificationEvidence/20261222-task087/BUILD_EVIDENCE.md

### TASK-088 - L2a: Action API learning commands and queries (Functions + rules)
status: done
owner: claudeAgent (implementer, Claude account 1 — allocated by availability: Codex is on TASK-086 rework and
  near its usage limit); independent review by a different account/session (Codex or claudeAccount2 fresh)
source: approved learning-workflow plan — owner "approve learning plan" 2026-12-11 (D:/ChronaSenseResearch/
  LEARNING_WORKFLOW_AUDIT_20261210.md §3 + §4 L2). Dependency L1 (TASK-087) live at ded5f80 (owner approved
  2026-12-22). Owner 2026-12-22 "l2 with defaults": readiness stays as TASK-087 (offline/login material alone =
  blocked; DECISIONS #64), no session archiving in L2. L2 is split: L2a (this, Functions + rules) then L2b
  (TASK-089, Worker MCP tools + URL reachability). Build + test only; no merge, deploy, live-rules or Functions
  deploy without owner approval.
priority: P1 (Plan → Do → Teach: lets ChatGPT/Claude read learning progress and prepare tomorrow's session without
  manual entry)
depends-on: TASK-087 (merged). Branch task-088-learning-action-api from origin/main ded5f80.
context:
  Precedent: Execution Review Log (TASK-074..078, DECISIONS #56-#60): action-kind custom tokens, rules as the
  write gate, receipts + idempotency + revision checks in functions/src (action-api.js, execution-review-action.js,
  execution-review-query.js, receipts.js, user-scoped-rtdb.js). Learning data lives at
  uid_<uid>/learning/{plans,sops,sessions} as versioned mergeable register strings written by the app in a
  transaction (learning-sync.js / learning-sync-model.js, DECISIONS #62/#64); today only the owner's ordinary token
  may write there. Red zone (auth, rules, sync, Functions): gate `approved`. Rules are GENERATED
  (scripts/firebase-rules-builder.mjs); rules hash pinned in ci.yml and accounting-capability.js.
files:
  functions/src: new learning-action.js + learning-query.js (or the closest precedent names), wiring in
  action-api.js / read-queries.js, receipts/identity only where the new kinds must be registered; functions/shared
  generated mirrors of learning-sync-model.js / learning-session-model.js / learning-plan-model.js as the existing
  generator requires; functions/test + functions tests; scripts/firebase-rules-builder.mjs + generated
  firebase.rules.json + rules tests (unit, emulator, mutation) ONLY for a learning action-token write path;
  accounting-capability.js rulesSha256; ci.yml (counts, pins); DECISIONS.md #66; CODEMAP.md; CHANGELOG.md;
  TEST_REPORT.md; TASKS.md (this entry status only); docs for the command contract if the precedent has one.
  NOT: Worker / MCP (TASK-089), any app UI (L3), timer/entries/accounting, Execution Review behaviour, Life Ledger
  events (L4), Capability data.
objective:
  Server-side commands and queries let an authorised assistant read learning progress, extend a plan, prepare and
  attach a session to a plan item, read its readiness, and record a session outcome — with the same receipts,
  idempotency, revision and owner-isolation guarantees as the existing Action API, and with readiness always
  computed by the server, never accepted from the caller.
acceptance:
  - [ ] Queries: `get_learning` (active plans, next unfinished step per plan via the shared next-step logic, recent
        session outcomes incl. carried-over `gaps[]`) and `get_learning_session` (session + server-computed readiness
        + linked plan item if any). Owner-scoped; bounded output size.
  - [ ] Commands: `learning_plan_upsert` (create a plan or append phases/lessons/steps; never deletes or renumbers
        existing steps or ids), `learning_session_prepare` (create/update a session for a plan step and optionally
        attach it to a plan item by setting `activity: 'learn'` + `learningSessionId`; stores caller materials but
        `prep.status` is the server's `computeLearningSessionReadiness` result), `learning_session_record_outcome`
        (stores outcome incl. `gaps[]`; does NOT complete the plan step and writes NO Life Ledger event — that is L4).
  - [ ] Server writes merge into the existing register format exactly as the app does (no lost concurrent app edit,
        app's tombstones respected); a two-writer test (app transaction vs command) converges with nothing lost.
  - [ ] Receipts, idempotent replay (same action id → same result, no second write), stale-revision refusal, input
        validation with stable error codes, size bounds — matching the Execution Review precedent.
  - [ ] Rules: a learning action-kind token may write only its owner's learning node, only the paths its command
        needs; partner and other-account tokens refused; ordinary-token app behaviour unchanged; cross-account
        isolation test. If server writes are better done another way than an action-kind token, record why in #66.
  - [ ] Calling the attach path on a plan item preserves all other plan-item fields and fence/claim semantics.
  - [ ] Emulator end-to-end: prepare → get_learning_session shows `ready` only when the readiness rules hold, else
        `blocked` with reasons; record_outcome → next get_learning returns the gaps and the next step.
constraints:
  - Never lose or renumber learning data or plan items; additive only.
  - Hard Rules intact; no change to timer, entries, accounting or Execution Review behaviour.
  - Never push to main, deploy (Functions, rules, Worker), or touch production / real accounts. Emulator only.
  - Stop and report on any product question not settled here; if the scope is too large for one reviewable change,
    propose a split before building.
verification:
  npm test; functions tests; lint; rules builder check + emulator/mutation suites; mandatory suite + judge;
  wider suite vs baseline (0 outside); www parity; release pins (document rules hash change); hosted CI.
  Evidence: D:/ChronaSenseQualificationEvidence/20261222-task088/BUILD_EVIDENCE.md

### TASK-090 - Intermittent failures in the accounting and startup browser suites
status: done
owner: implementer allocated at dispatch (Codex or a Claude account not reviewing it); independent review by a
  different account/session
source: BQ-090 (owner approved 2026-12-22, "yes, queue the flaky test task"). Queued; start when a builder is free.
priority: P2 (release-gate reliability: a flaky mandatory case blocks or confuses every red-zone release)
depends-on: none (branch task-090-flaky-accounting-tests from origin/main 083613c; merge main again before review if it
  moved)
context:
  Evidence of intermittent cases (counts = failures seen across local A/B runs of base ded5f80 and TASK-088 heads,
  D:/ChronaSenseQualificationEvidence/20261222-task088/ab/ and browser/; and main CI 51131337237):
  - tests/startup-truthful-signin.spec.js:174 "restore longer than 15 s …" (14)
  - tests/accounting-staged-effects.spec.js:1552 "Focus SDK takeover fences the original device and preserves the
    phase endpoint" (alice 12, bob 6)
  - tests/accounting-staged-effects.spec.js:2096 "pending-span reversed automatic clock retains the child …" (9)
  - tests/accounting-stale-command.spec.js:789 "MF6: Keep server version is re-checked when the user acts …" (4)
  - tests/accounting-account-successors.spec.js:184 "bob: G4-CV1 foreign-device Break expiry cannot double-log …" (4)
  - tests/accounting-staged-effects.spec.js:1824 "Focus integration keeps the original full-phase endpoint through
    delayed observation and Break" (4 local; failed main CI 51131337237 shard 1/3)
  - tests/accounting-staged-effects.spec.js:1448 "Focus capture failure quota pauses and retries …" (4)
  - tests/today-simplification.spec.js:259 "repeat logging stays intentional and separate from Away" (1)
  Local runs are under CPU load (Windows, TMP on D:); hosted CI mostly passes. TASK-086 (Codex) is touching timer /
  Break code in parallel: avoid editing the same app sections; if a case is a real app race in timer/Break code,
  report it instead of fixing it here.
files:
  the listed spec files and their shared test helpers; playwright config only if a per-suite setting is the cause;
  app files ONLY for a proven real race outside TASK-086's area (then the gate becomes red zone); CHANGELOG.md;
  TEST_REPORT.md; TASKS.md (this entry status only); DECISIONS.md only if a non-obvious test-harness rule is set.
objective:
  Each listed case either passes reliably or has a proven, reported app defect; the mandatory suite stops failing
  on timing alone.
acceptance:
  - [ ] For each case: a diagnosis (fixed sleep / race on listener order / CPU-bound timeout / real app race), with
        the evidence (trace or log) in BUILD_EVIDENCE.md.
  - [ ] Test-timing causes fixed by waiting on the actual condition (state, event, readback), never by deleting,
        skipping, loosening an assertion, raising retries, or only lengthening timeouts. The asserted behaviour and
        MANDATORY_COUNT are unchanged.
  - [ ] Repeat evidence: each fixed case ≥30 consecutive local passes under the same CPU load (e.g. --repeat-each
        with the usual worker count) where it failed before, plus hosted CI 16/16.
  - [ ] A real app race is written up (file:line, repro, impact on logged time) and stops the task for planning;
        no app change without that report reviewed.
constraints:
  - Never weaken tests or conceal failures. No `test.skip`, `fixme`, retries or quarantine.
  - Hard Rules intact. No change to timer/Break code owned by in-flight TASK-086.
  - No merge to main, deploy or production access.
verification:
  the affected specs with --repeat-each (counts per case); mandatory suite + judge; startup suite; npm test;
  hosted CI 16/16. Evidence: D:/ChronaSenseQualificationEvidence/2026XXXX-task090/BUILD_EVIDENCE.md

### TASK-089 - L2b: Worker MCP learning tools + Worker-side URL reachability check
status: done
owner: implementer allocated at dispatch (Codex or Claude account 1); independent review by a different
  account/session that did not build it (claudeAccount2 fresh preferred for the security parts)
source: BQ-088 (learning plan L2, approved 2026-12-11; owner "l2 with defaults" 2026-12-22). Plan decision
  approved 2026-12-11: the server may fetch material URLs to check reachability (URL only, no user data).
  Build + test only; no merge, Worker/Functions deploy or live-rules change without owner approval.
priority: P1 (Plan → Do → Teach: ChatGPT/Claude can prepare tomorrow's learning session end-to-end)
depends-on: TASK-088 (merged to main 083613c 2026-12-22; its rules 3969b946 are live; its Functions deploy is HELD
  by the owner, bundled with the pending Execution Review release). Branch task-089-learning-mcp-tools from
  origin/main 083613c.
context:
  TASK-088 added Action API kinds get_learning, get_learning_session, learning_plan_upsert,
  learning_session_prepare, learning_session_record_outcome (functions/src/learning-action.js,
  learning-query.js; DECISIONS #66). DECISIONS #66 item 1: `reachable: true` is accepted only from the signed
  Worker with a url and a check time; the Worker must set it from its own probe and never offer it to the model
  as a parameter. Worker precedent: workers/chronasense-conversational-bridge/src/mcp.js (scopes, tool specs,
  zod output schemas, retry texts, execution_review_* tools) + action-client.js; tests in
  workers/chronasense-conversational-bridge/test (execution-review.test.js, plan-mutation.test.js,
  grant-coexistence.test.js). Review inputs for tool texts (all binding):
  D:/ChronaSenseQualificationEvidence/20261222-recheck-088/REVIEW_REPORT.md "Notes for TASK-089" 1–6 and
  D:/ChronaSenseQualificationEvidence/20261222-recheck2-088/REVIEW_REPORT.md notes 7–9 + nits N4/N5.
files:
  workers/chronasense-conversational-bridge/src/mcp.js; a new reachability module in the same src folder;
  action-client.js only if the new kinds need wiring; Worker tests (new learning test file + updates to scope /
  grant-coexistence / deploy tests where the scope list is asserted); docs/CHRONASENSE_ACTION_API_V1.md (or the
  closest MCP tool doc) for the learning tools; DECISIONS.md #67; CODEMAP.md if structure moves; CHANGELOG.md;
  TEST_REPORT.md; TASKS.md (this entry status only).
  NOT: functions/ (TASK-088 contract is frozen; report any needed server change instead of making it), RTDB rules,
  app UI (L3), timer/entries/accounting, Execution Review behaviour, Life Ledger (L4).
objective:
  An authorised MCP client (ChatGPT/Claude) can read learning progress, extend a plan, prepare and attach a
  session, read readiness and record an outcome through the Worker, with material reachability set only by the
  Worker's own probe, and with tool texts that make every uncertain result (PENDING_UNKNOWN, unproven CONFLICT,
  superseded/deleted, not attached, readiness unknown) impossible to misread as success or failure.
acceptance:
  - [ ] Tools get_learning, get_learning_session (read scope) and learning_plan_upsert, learning_session_prepare,
        learning_session_record_outcome (a new narrow write scope `chronasense:learning.write`, added to
        KNOWN_SCOPES; a write tool requires read + exactly that scope, as the precedent). Existing tools, scopes and
        grants unchanged (grant-coexistence test extended).
  - [ ] Input schemas mirror the TASK-088 command contract and never include `reachable`, `checkedAt` or readiness;
        a call that passes them is refused before any probe or API call.
  - [ ] Reachability: on every learning_session_prepare the Worker probes each material URL itself and sets
        `reachable` + `checkedAt` (now) before calling the API; no cache. Probe limits: https only; no userinfo
        in URL; host must not be an IP literal, localhost, or a private/link-local/loopback/metadata address; at
        most 3 redirects, each hop re-validated by the same rules; HEAD, falling back to a ranged GET only if HEAD
        is refused, reading at most a few KB; per-URL timeout ≈5 s and an overall budget; at most a small fixed
        number of materials probed per call (state the limit; the rest are sent unprobed = not reachable); no
        cookies, auth or user data sent; fixed generic User-Agent. 2xx/3xx final = reachable; anything else,
        timeout or limit = not reachable, with a short reason surfaced in the tool result. `login`/`offline`
        materials are probed the same way (readiness rules stay server-side, DECISIONS #64).
  - [ ] Tool texts and output schemas implement review notes 1–9: superseded/deleted shown as "saved, but changed
        since — read again"; `revision` from a superseded result never presented as read; `unproven` CONFLICT has
        its own text and tells the model to read get_learning / get_learning_session and look for the change
        BEFORE any new actionId, never auto-redo (incl. link-only actions, N4); PENDING_UNKNOWN retries keep the
        same actionId + parameters with a new requestId, bounded, then "not known yet, try later"; `applied` ≠
        attached (show attachment.state, code, reason); `not_attached` with `deleted: true` ≠ item free — read the
        item first (N5); `readiness: null` = "unknown", not "not ready".
  - [ ] Worker tests: each tool happy path; scope refusal; reachable/checkedAt injection refused; probe rules
        (http, IP literal, private/metadata host, redirect to private host, redirect loop/limit, timeout, oversize,
        HEAD refused → GET) with a stubbed fetch; every result class of notes 1–9 rendered with the right text.
constraints:
  - No outbound request except the reachability probe to the material URL itself; never forward tokens, cookies,
    user data or the session to it. Treat probe responses as untrusted (never echo bodies).
  - No change to functions/, rules, app files or existing tool behaviour. Hard Rules intact.
  - Never push to main, deploy the Worker or Functions, or touch production / real accounts.
  - Stop and report any product question not settled here (e.g. a server-side maximum age for reachability is
    out of scope: the Worker always probes fresh; record it as an open item in #67).
verification:
  Worker tests; npm test (TMP/TEMP on D:); lint; www parity unchanged; hosted CI 16/16.
  Evidence: D:/ChronaSenseQualificationEvidence/20261222-task089/BUILD_EVIDENCE.md

### TASK-091 - Action-kind tokens read only what their own commands need (all kinds)
status: done
owner: implementer allocated at dispatch; independent security review by a different account/session (Claude
  preferred; Codex reviews of security work have hit its content filter)
source: BQ-091 (owner approved 2026-12-22, "yes, queue the token read hardening task too"). Queued, low priority;
  start when a builder is free and no other branch is changing the rules (TASK-089/090 do not touch rules).
priority: P3 (defence in depth: today a backend-minted action token is also an owner identity for reads)
depends-on: TASK-088 (merged, rules 3969b946 live). Branch task-091-action-token-read-hardening from origin/main
  083613c; merge main again before review if it moved.
context:
  TASK-088 review M1 (final/emu-probes.log in D:/ChronaSenseQualificationEvidence/20261222-review-088/): on the
  base rules, plan_create, execution_review and learning action tokens all get 200 reads on the owner's room,
  executionReviews, pairCode and the linked partner's shared node. Recorded decisions behind this: the Brain Dump
  action-token boundary (before DECISIONS #37: the token "remains an owner identity for reads") and #57 (review read
  for "either token type"). #66 found that a conditional (ETag) write needs read access to its own path, so a
  blanket read exclusion breaks live commands. Tokens are minted in Functions, used in one pinned RTDB request, never
  returned or logged. Rules are GENERATED (scripts/firebase-rules-builder.mjs); hash pinned in ci.yml and
  accounting-capability.js CAPABILITY.rulesSha256.
files:
  scripts/firebase-rules-builder.mjs + generated firebase.rules.json; rules tests (unit, emulator, mutation);
  accounting-capability.js rulesSha256; ci.yml pins/counts; DECISIONS.md new entry (amending the read-boundary
  decisions); CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only). functions/ ONLY if a command's
  read must move to the ordinary owner token to keep working (state why).
  NOT: app files, Worker, timer/entries/accounting behaviour.
objective:
  Each action-kind token can read exactly the paths its own commands read or conditionally write, and nothing else
  of the owner's or the partner's data; the ordinary owner token and every app path are unchanged.
acceptance:
  - [ ] An inventory table (in BUILD_EVIDENCE.md and the DECISIONS entry): for each action kind (brain dump,
        plan_create / plan mutations, execution_review, learning, any other), the paths its commands read or
        ETag-write, from the code, and the paths the current rules let it read.
  - [ ] Rules narrowed to that inventory. Emulator matrix: every action kind × every owner/partner top-level path →
        expected allow/deny; cross-account and partner tokens still refused.
  - [ ] Every existing command/query still works end to end on the emulator (functions + emulator suites green),
        including conditional writes and retries/receipts.
  - [ ] Ordinary-token app behaviour unchanged (rules mutation suite, mandatory suite, cross-device).
  - [ ] Rules hash change documented and pinned; release note states rules-only deploy and the rollback (previous
        live rules file).
constraints:
  - Never lose or block a live command: if narrowing a path would break one, keep it readable and record why.
  - No merge to main, no rules/Functions deploy, no production access. Emulator only.
  - Do not weaken tests.
verification:
  npm test; functions tests; rules builder check + emulator + mutation suites; mandatory suite + judge;
  cross-device; hosted CI 16/16. Evidence: D:/ChronaSenseQualificationEvidence/2026XXXX-task091/BUILD_EVIDENCE.md

### TASK-092 - TASK-089 pre-release fixes: request hash, prepare consent, probe nits
status: done
owner: implementer allocated at dispatch; independent review by a different account/session (Claude for security)
source: BQ-092 (owner approved 2026-12-22, follow-up "TASK-089 pre-release fixes"). Must land before the first
  Functions + Worker deploy of the learning tools.
priority: P1 (release blocker for L2 going live)
depends-on: TASK-088, TASK-089 (both merged 2026-12-22). Branch task-092-learning-prerelease-fixes from origin/main.
context:
  TASK-089 review (D:/ChronaSenseQualificationEvidence/20261222-review-089/REVIEW_REPORT.md): open question 1 and nits
  N1–N3. Today a retry of an unknown learning_session_prepare with checked links is refused as a different command,
  because the Worker's fresh `reachable`/`checkedAt` change the server request hash (702/750 in the fault model). No
  learning receipts exist in production yet (Functions not deployed), so no migration is needed.
files:
  functions/src/learning-action.js (request-hash input only) + functions tests; workers/chronasense-conversational-
  bridge/src/mcp.js, src/reachability.js + Worker tests; DECISIONS.md #66/#67 amendment; CHANGELOG.md;
  TEST_REPORT.md; TASKS.md (this entry status only).
objective:
  A retried prepare with re-probed links is recognised as the same command; prepare asks for the user's agreement;
  the probe and its documentation are exact.
acceptance:
  - [ ] Server request hash excludes materials' `reachable` and `checkedAt`; same actionId + same other parameters with
        new probe results replays the original result; any other parameter change is still refused. The Worker
        never shows new probe results beside a replayed answer.
  - [ ] N1: learning_session_prepare description asks to show the user the session, its links and the plan item and
        get agreement first, and never to put personal data in a link; description stays under 2,048 characters (N4).
  - [ ] N2: `metadata.goog` (and equivalents) refused by the name filter, with a test.
  - [ ] N3: reachability.js comment and DECISIONS #67 cite Cloudflare's always-on private-address block, not
        `global_fetch_strictly_public`.
  - [ ] Tests fail before and pass after for each item; no existing test weakened.
constraints:
  - No rules change; no app files; no other contract change. No merge, deploy or production access.
verification:
  npm test (TMP/TEMP on D:); functions tests; Worker tests; lint; hosted CI 16/16.
  Evidence: D:/ChronaSenseQualificationEvidence/2026XXXX-task092/BUILD_EVIDENCE.md

### TASK-093 - Press waits are bounded by elapsed time, not the wall clock
status: done
owner: implementer allocated at dispatch; independent review by a different account/session
source: BQ-093 (owner approved 2026-12-22, follow-up "Press-wait clock fix"), from the TASK-090 review.
priority: P2 (time accuracy: a Stop can be recorded late; no lost time observed)
depends-on: TASK-086 (merged 2026-12-22). Branch task-093-press-wait-monotonic from origin/main.
context:
  TASK-090 review (D:/ChronaSenseQualificationEvidence/20261222-review-090/REVIEW_REPORT.md, nit 1) and build note 1:
  index.html ~4662–4664 (find via CODEMAP: the accounting press-wait guard) uses Date.now() for the 5 s wait budget
  while this device's own ping is in flight; a clock moved back or frozen during the wait extends it, and the endpoint
  is sampled after the wait (~4691) and used at ~4716. Red zone (timer, accounting).
files:
  index.html (that section only) + www/index.html parity; .github/workflows/ci.yml RELEASE_WEB_TREE /
  RELEASE_BUNDLE_TREE re-pin (Tech Lead scope amendment 2026-12-23: every served-byte change re-pins; rules pin unchanged); focused unit/browser tests; CODEMAP.md only if structure
  moves; CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only); DECISIONS.md if press-time semantics change.
objective:
  A press waits at most its 5 s budget measured with a monotonic clock, whatever the wall clock does, and its
  recorded time follows an explicit, tested rule.
acceptance:
  - [ ] Wait deadline uses performance.now() (or equivalent monotonic elapsed time); tests: late refusal after 5 s
        elapsed with the wall clock moved back, frozen, or forward; prompt settlement; account/session identity change.
  - [ ] Press-time semantics stated and tested (press instant vs settlement instant) with overlap and ping-ordering
        checks; if changing semantics is needed, stop and report it as a product decision.
  - [ ] Hard Rules intact (heartbeat, doPing guard, restore order); never lose or double-log time.
constraints:
  - Touch only the press-wait guard; no other timer behaviour. No merge, deploy or production access. Don't weaken tests.
verification:
  npm test; mandatory suite + judge; cross-device; startup; packaged release; hosted CI 16/16.
  Evidence: D:/ChronaSenseQualificationEvidence/2026XXXX-task093/BUILD_EVIDENCE.md

### TASK-094 - Remaining clock-then-act test races and known-failure cleanup
status: done
owner: implementer allocated at dispatch; independent review by a different account/session
source: BQ-094 (owner approved 2026-12-22, follow-up "More flaky-test cleanup"), from the TASK-090 build and review.
priority: P3 (release-gate reliability)
depends-on: TASK-090 (merged 2026-12-22). Branch task-094-flaky-cleanup from origin/main.
context:
  Same pattern TASK-090 fixed (advance clock in one evaluation, act in the next; the app's 1 s ticker can win):
  tests/accounting-focus-authority-v1.spec.js:128, accounting-qualification-closure.spec.js:249,
  accounting-timeout-diagnostics.spec.js:117, accounting-release-artifacts.spec.js:167,
  accounting-staged-effects.spec.js:1792–1797 (failed 1/40 in the TASK-090 review). The "repeat logging" entry in
  scripts/ci-known-failures.json (~line 259) is fixed by TASK-090 and now masks regressions. Also: cover the
  ping-first MF6 outcome deterministically (refusal without cancellation or duplicate time). Helper:
  tests/accounting-retained-action.js retainedAccountingResult(page, name, at).
files:
  the listed specs and helpers; scripts/ci-known-failures.json (remove only the fixed entry); CHANGELOG.md;
  TEST_REPORT.md; TASKS.md (this entry status only). No app files.
objective:
  The listed cases act in the same evaluation as their clock change, the fixed case is off the known-failure list,
  and MF6 ping-first has its own deterministic test.
acceptance:
  - [ ] Each listed case uses the combined clock/action evaluation; asserted behaviour unchanged; ≥30 consecutive
        local passes per case.
  - [ ] Known-failure entry removed; the wider gate fails if that case regresses (show it).
  - [ ] MF6 ping-first test asserts refusal without cancellation or duplicate time.
constraints:
  - Never weaken tests (no skip/fixme/retries/timeout-only changes; MANDATORY_COUNT unchanged unless a new mandatory
    case is deliberately added and documented). No app change; a real app race → report and stop.
verification:
  affected specs with --repeat-each; mandatory suite + judge; wider suite vs baseline; npm test; hosted CI 16/16.
  Evidence: D:/ChronaSenseQualificationEvidence/2026XXXX-task094/BUILD_EVIDENCE.md

### TASK-096 - Learning-sync emulator 'Error disconnect' flake
status: done
owner: implementer allocated at dispatch; independent review by a different account/session
source: BQ-096 (owner approved 2026-12-23, "queue the learning-sync flaky test task").
priority: P3 (release-gate reliability)
depends-on: none. Branch task-096-learning-sync-flake from origin/main.
context:
  learning-sync-emulator.test.js:121 'session from A reaches B; concurrent offline edits converge and an explicit
  session delete propagates' intermittently fails at :134 (deepStrictEqual on the per-device warning lists): device A
  logs '[learning-sync] sessions: Error disconnect'. Seen in TASK-093 CI 51271089885 attempt 1 (job 'Required /
  Firebase rules, fence and verifier'); A/B main 2/10 vs TASK-093 head 0/10, so pre-existing. Likely the test's
  disconnect/goOffline (or teardown) races an in-flight sessions listener/write and the sync module reports the
  cancelled operation as a warning. Area: TASK-087 learning sync (learning sync module + sessions listener).
files:
  learning-sync-emulator.test.js (and its helpers); the learning sync module ONLY if the root cause is that a
  deliberate local disconnect is wrongly reported as an error; CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry
  status only). If app code changes, run the ci.yml pin re-compute (web/bundle tree) and keep rules unchanged.
objective:
  Find the root cause with evidence, then make the test deterministic without hiding real sync errors.
acceptance:
  - [ ] Root cause shown (repro with injected timing, or log/trace evidence), stated in CHANGELOG.
  - [ ] Fix: the test waits for the operation it races, or the app stops reporting a self-caused disconnect —
        a genuine remote/permission error must still appear in the warning list (prove with a negative test).
  - [ ] ≥50 consecutive local passes of the emulator file (or the case repeated) with the fix; the race repro fails
        without it.
  - [ ] npm test green; hosted CI 16/16 (dispatch: gh workflow run CI --ref task-096-learning-sync-flake).
constraints:
  - Never weaken tests: no skip/retry/timeout-only changes, no filtering 'Error disconnect' out of the assertion
    unless proven it is the test's own deliberate disconnect and a real error still fails the case.
  - Never lose logged time; no rules change; no deploy. A real app sync bug beyond warning reporting → report and stop.
verification:
  repro + repeated runs; npm test; hosted CI. Evidence: D:/ChronaSenseQualificationEvidence/2026XXXX-task096/BUILD_EVIDENCE.md

### TASK-095 - L3: My Day + Focus run a prepared learning session
status: done
owner: implementer allocated at dispatch; independent review by a different account/session, with rendered UI QA
source: BQ-095 (learning plan L3, approved 2026-12-11; unblocked by TASK-086 merged 2026-12-23).
priority: P1 (Plan → Do → Teach: a prepared lesson is one tap from My Day)
depends-on: TASK-087 (model, merged), TASK-086 (merged). Works with the local/synced Learning Session store from
  L0/L1; does NOT need the L2 server (Functions/Worker still held). Branch task-095-learning-my-day-focus from
  origin/main.
context:
  Plan §3/§4 L3: activity chooser on create (skipped if already set); readiness chip on the item; Start opens Focus
  with the session panel (phases Learn–Do–Verify–Teach, resources, timers); pause/resume via existing Focus
  persistence; AI-unavailable fallback = "Not prepared — basic session" built from findNextLearningPlanStep() with a
  default Learn–Do–Verify–Teach split; course unavailable = Blocked with reason + fallback materials. Reuse:
  learning-session-model.js / learning-sync*.js (TASK-087, DECISIONS #64), Learning Plans, findNextLearningPlanStep,
  focus-mode.js, the SOP-linked execution UI pattern (docs/MY_DAY_LEARNING_EXECUTION_CANDIDATE.md, sop-ui.js).
  Review inputs: TASK-088 review — L3 must let the owner unlink a session from a plan item (no server detach exists);
  TASK-089 review — a reachability result can go stale: treat `checkedAt` older than 7 days as not reachable for
  the chip (default; record in DECISIONS, owner may change). Readiness is computed by the shared readiness function,
  never trusted from stored `prep.status` alone.
files:
  index.html (My Day plan-row and create sections, Focus entry — via CODEMAP only) or a new learning-ui.js module
  (preferred, like sop-ui.js) + www/ mirror; focus-mode.js only for the session panel hook; learning model files only
  if a pure helper is missing; tests (node + Playwright, PC and phone 360px, 200% text); CODEMAP.md; DECISIONS.md;
  CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only); ci.yml release pins.
  NOT: timer/accounting/heartbeat code paths, entry schema, rules, functions/, Worker, Life Ledger (L4), outcome
  recording/reflection (L4).
objective:
  From My Day the owner can mark an item as a learning activity, see whether its session is ready (and why not),
  start it into Focus with the session's phases, materials and timers, pause/resume it, and unlink it — with the
  existing timer, Focus and logging behaviour unchanged.
acceptance:
  - [ ] Create/edit: activity chooser (task/learn/sop) only when not already set; learn links to a session (existing or
        a new basic one from the plan's next step); old items without `activity` behave as task.
  - [ ] Readiness chip on the row: Ready / Blocked (reason) / Not prepared, from the shared readiness function, with
        `checkedAt` > 7 days treated as not reachable; accessible label; fits phone 360px and 200% text.
  - [ ] Start opens Focus with the session panel (phases with their timebox, materials as links, exercises,
        verification); a not-prepared item opens the basic session; a blocked one shows reason + fallbacks and still
        lets the owner start.
  - [ ] Pause/resume and reload restore the session panel via existing Focus persistence; logged time identical to a
        normal Focus run of the same length (test).
  - [ ] Unlink control removes `activity`/`learningSessionId` from the plan item without deleting the session; plan
        item otherwise unchanged; survives sync/reload.
  - [ ] ui-design skill applied (tier stated) with rendered screenshots PC + phone in evidence; SMOKETEST items for the
        new UI listed.
constraints:
  - Hard Rules intact (heartbeat stop on clean exits, doPing guard, restore order, _todayRenderKey, timeline helpers).
    Never lose or double-log time; Focus/timer semantics unchanged.
  - If the scope is too large for one reviewable change, propose an L3a/L3b split before building.
  - No merge, deploy or production access. Don't weaken tests.
verification:
  npm test; new Playwright specs (PC + phone); mandatory suite + judge; cross-device; startup; packaged release; www
  parity; hosted CI 16/16. Evidence: D:/ChronaSenseQualificationEvidence/2026XXXX-task095/BUILD_EVIDENCE.md

### TASK-098 - Focus opens at the top for every new run
status: done
owner: implementer allocated at dispatch; independent review by a different account/session (Claude), with rendered UI QA
source: BQ-098 (owner approved 2026-12-23, "As long as there are no fragile parts. Go ahead").
priority: P3 (usability)
depends-on: TASK-095 (merged 2026-12-23, main 33646c7). Branch task-098-focus-scroll-reset from origin/main.
context:
  Focus keeps its old scroll position: scroll down, Exit, and the next session (learning or regular) opens there with
  the clock out of view, on PC and phone. Reviewer probes zz-scroll S1/S2 reproduce it. Fix: reset the Focus
  container's scroll to the top when a new run begins (not on Hide/resume of the same run, which should keep place).
files:
  the Focus overlay code (focus-mode.js and/or learning-ui.js — whichever owns run start; navigate via CODEMAP), root
  and www/ copies; a focused browser test; ci.yml web/bundle pins re-computed (D:/t/pins.mjs, from Git Bash);
  CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only).
objective:
  Every new Focus run opens with the clock in view; resuming a hidden run keeps its place.
second item (added at review, 2026-12-23; built in 6c76a3b):
  When a background save makes the status notice taller, the control the keyboard is on in a learning Focus run moves clear of it. File: the status
  dock script in index.html (+ www/). My Day and regular runs are outside this task.
rework (REVIEW.md "TASK-098 review", 2026-12-23):
  - [x] Must-fix: the notice script acts only on keyboard focus (`:focus-visible`). A tapped heading never moves the page when a save shows.
  - [x] Tests: the two notice cases reach the row with the Tab key; a new case taps a heading above the notice and expects no movement.
  - [x] Tests: `openCard()` makes sure the card stayed open before a button in it is pressed. No assertion is weakened.
  - [x] CHANGELOG: "Start next session" after a Break opens at the top. Pins and WIDER_COUNT recomputed; npm test; hosted CI 16/16.
acceptance:
  - [x] New run (regular and learning, first start and after Exit) opens scrolled to top, PC and 360px, 100% and 200% text.
  - [x] Hide → reopen of the same run keeps its scroll position.
  - [x] Browser test fails before the fix and passes after; screenshots before/after (ui-design Tier 1).
  - [x] No timer, accounting, heartbeat, doPing, restore-order, schema or rules change; logged time unchanged.
  - [x] npm test green; pins match; hosted CI 16/16 (gh workflow run CI --ref task-098-focus-scroll-reset).
constraints:
  - Smallest change; no layout redesign. Don't weaken tests.
verification:
  repro test; screenshots; npm test; hosted CI. Evidence: D:/ChronaSenseQualificationEvidence/2026XXXX-task098/BUILD_EVIDENCE.md

### TASK-097 - MV3 extension "actual stop and upgrade" test is reliable under load
status: done
review: round 2 APPROVE WITH NITS 2026-12-23 (claude2, head 5274016), held for the owner to merge. REVIEW.md "Review TASK-097 round 2".
rework: (done in round 2) Claude review 2026-12-23, CHANGES REQUIRED. Must-fix items 1-5 in REVIEW.md "Review TASK-097". CI is no longer a blocker: run 51377309149 passed 16/16 on
  attempt 2; attempt 1 failed only on learning-my-day-focus.spec.js:214, handled in TASK-098.
owner: implementer allocated at dispatch; independent review by a different account/session (Claude)
source: BQ-097 (owner approved 2026-12-23, "As long as there are no fragile parts. Go ahead").
priority: P3 (release-gate reliability)
depends-on: none. Branch task-097-mv3-flake from origin/main (33646c7).
context:
  tests/accounting-extension-mv3.spec.js "actual MV3 stop and upgrade" fails under CPU load at the same steps
  (outbox still empty after 5 s, or the 60 s limit): main 19/32 with four copies in parallel; quiet 10/10. Hosted
  first attempts failed in TASK-074 and TASK-078. Cause inside the test not yet investigated.
files:
  tests/accounting-extension-mv3.spec.js and its helpers; the extension (extension/ or equivalent) ONLY if the root
  cause is a real extension bug — then report and stop before changing it (red zone: accounting/stop path);
  CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only).
objective:
  Find the root cause with evidence, then make the case deterministic under load without weakening what it proves.
acceptance:
  - [ ] Root cause shown (trace, injected delay or load repro), stated in CHANGELOG.
  - [ ] The case waits on real conditions (outbox write, service-worker state, upgrade event), not longer sleeps.
  - [ ] Under the same load (4 parallel copies), ≥30/30 pass with the fix; the load repro fails without it.
  - [ ] Its assertions are unchanged or stronger; MANDATORY_COUNT / WIDER_COUNT unchanged unless deliberately documented.
  - [ ] npm test green; hosted CI 16/16 (gh workflow run CI --ref task-097-mv3-flake).
constraints:
  - Never weaken tests: no skip/fixme/retries, no timeout-only change, no known-failure list entry.
  - No app/extension change without stopping to report first. No deploy, no rules change.
verification:
  load repro + repeated runs; npm test; hosted CI. Evidence: D:/ChronaSenseQualificationEvidence/2026XXXX-task097/BUILD_EVIDENCE.md

### TASK-099 - Learning-only Worker variant and safe deploy instructions
status: done
owner: implementer allocated at dispatch; independent security-minded review by a different account/session (Claude)
source: BQ-099 (owner approved 2026-12-23, "queue TASK-099 and keep Execution Review off").
priority: P1 (unblocks the learning tools release)
depends-on: TASK-088/089/092 (merged). Branch task-099-learning-only-worker from origin/main (33646c7).
context:
  The Worker has two variants (src/mcp.js FULL_WORKER, 21 tools; REVIEW_TOOLS_HIDDEN / src/forward-fix.js, 11 tools).
  The owner wants learning on and Execution Review off: `{ reviewTools: false, learningTools: true }`, 16 tools. Today
  a bare `npm run deploy -- --confirm` deploys the full Worker, which would turn Execution Review on. A missing
  CHRONASENSE_SECOND_SUBJECT deploys without an error and removes the second user's access. The Execution Review
  runbook (docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md lines ~101 and ~148) says `firebase deploy` for the Function; it
  prompts for seven settings and can blank live ones. Past releases used a gcloud source-only update (CHANGELOG
  TASK-011/012/029/032/038; TASK_029_HANDOFF.md). Read the readiness report in full first.
files:
  workers/chronasense-conversational-bridge/: src/mcp.js (variant constant only), new src/learning-only.js,
  scripts/deploy.mjs, tests, README.md; docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md; one new or existing docs page for the
  learning release runbook; DECISIONS.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only).
objective:
  The learning tools can be released with Execution Review off, by one unambiguous command, and no written
  instruction leads to a deploy that wipes settings.
acceptance:
  - [ ] Learning-only variant: tools/list is exactly the 16 expected names (list them in the test); each of the five
        review tools answers as an unknown tool in tools/call; no review tool call gets the 60 KiB body cap. The three
        learning writes keep it: one session may be 40 KiB (TASK-089). (Corrected in review, 2026-12-23.)
  - [ ] Scopes unchanged: chronasense:review.write stays known and accepted, so existing grants keep working.
  - [ ] `--learning-only` selects src/learning-only.js. Combined with --forward-fix it is refused.
  - [ ] `--confirm` or `--dry-run` with no variant is refused with a message naming the choices; the full Worker needs
        an explicit `--full`. Typos and npm-swallowed flags are still refused.
  - [ ] Deploying any variant without CHRONASENSE_SECOND_SUBJECT is refused with a clear message (no value printed).
  - [ ] FULL_WORKER and forward-fix keep their tool lists (21 and 11) and behaviour.
  - [ ] Docs: every Functions deploy and rollback step uses the gcloud source-only method, with a check that the live
        settings are identical before and after; the six Worker settings are listed by name only; rollback is the old
        Worker version before the ChatGPT reconnect and --forward-fix after it; existing commands updated for `--full`.
  - [ ] DECISIONS entry: Execution Review off by owner decision 2026-12-23; how to turn it on later.
  - [ ] functions and Worker tests, npm test and hosted CI green (gh workflow run CI --ref task-099-learning-only-worker).
constraints:
  - No deploy, wrangler/gcloud/firebase write command, or --confirm run. Never read .deploy-vars.json, .env* or
    secrets; use fake values in tests. No functions/ code, rules, app or auth change. Don't weaken tests.
verification:
  Worker + functions tests; plan-only runs of deploy.mjs with fake vars; npm test; hosted CI 16/16.
  Evidence: D:/ChronaSenseQualificationEvidence/2026XXXX-task099/BUILD_EVIDENCE.md
rework (review 2026-12-23, REVIEW.md "TASK-099 review"; runbook text only, the code passed):
  - [x] M1 docs/LEARNING_RELEASE_RUNBOOK.md section 3: new folders each time, every step chained, full SHA checked and on
        origin/main, no deploy unless all passed. Section 5: check commit and clean state; `--confirm` in its own block after the plan.
        Same check on the command lines of docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md.
  - [x] M1 proof: paste the new blocks with a fake gcloud: second use, new window, mistyped commit, failed functions-shared.
        Wrong or old source is never deployed. Cases and a tested version: D:/ChronaSenseQualificationEvidence/20261223-review-099/
        (stale.sh, fixed.sh).
  - [x] M2 section 5 step 4: the second user also asks for today's plan before anyone reconnects; if it fails, roll back.
  - [x] Recommended: nits 1, 2, 4 and 5 (refuse `--dry-run --confirm`; refuse `replace-with-` values; `--dry-run` step in the
        runbook; pointer in TASK_029_HANDOFF.md). Any script change needs tests and a new hosted CI run.
  Recheck 2026-12-23 (2ea2e44): approved with nits, held for the owner; the merge only. Each deploy needs separate owner approval.
  - [x] Follow-up before the release (runbook text): recheck nits 1 to 6 in REVIEW.md "TASK-099 recheck (round 2)".
  Recheck 2026-12-23 (3100119): approved, all six fixed; held for the owner, the merge only. Each deploy needs separate owner approval.

### TASK-102 - Finish a learning session: reflection, evidence and Done or Continue (L4a)
status: done
owner: implementer allocated at dispatch; independent review by a different account/session, with rendered UI QA
source: BQ-102, milestone L4 of the learning plan the owner approved 2026-12-11. The four defaults below are the
  orchestrator's proposals; the owner confirms or changes them before the merge.
priority: P1 (Plan, Do, Teach)
depends-on: TASK-095 and TASK-098 (on main 1f325a1). Branch task-102-learning-finish. TASK-101 edits the status dock and the
  Focus overlay at the same time: keep this work in learning-ui.js / a new module and touch focus-mode.js and index.html minimally.
context:
  A learning run ends today without asking anything: no outcome, no evidence, no plan step (DECISIONS 69, known limit 4).
  The session already has an `outcome` field, and the Action API already writes it (learning_session_record_outcome). There
  a recorded outcome is final: the same one again is a no-op, a different one is refused.
defaults (owner may change):
  1. The sheet opens after the last part ends, or from "Finish session" on the row. Never on a plain Exit.
  2. It can be skipped. The row then shows "Reflection waiting" and the plan step stays open.
  3. Done also writes the existing `plan_step_completed` event, as a tick in Learning Plans does, so Life and the daily learning routine agree
     (changed after the review; one switch). No reflection text goes to the Life Ledger or Obsidian in this task (that is L4b).
  4. The existing voice input can fill the text boxes; the owner edits before saving. No audio is stored.
objective:
  The owner closes a session in about a minute, with proof per objective, and the next session starts from the gaps.
acceptance:
  - [ ] The time entry is logged first by today's code. A sheet that fails, closes or is skipped never touches logged time.
  - [ ] An objective counts as achieved only with evidence text or a link; otherwise it is saved as not shown yet.
  - [ ] Done uses the existing completeStep(); Continue leaves the step open; nothing ticks a step by itself. Existing Learning
        Plan Done/Continue keeps working and no step or history event is recorded twice.
  - [ ] The app and the Action API write one outcome shape, with the same limits and the same final-once rule, across two devices.
  - [ ] Typed text survives Hide, reload, crash and a failed save, stays on this account only, and is removed once saved.
  - [ ] The next session for the same plan shows the previous gaps. Ready is still computed, never claimed.
  - [ ] PC and 360 px, 100% and 200% text, keyboard and screen-reader names. ui-design skill used; screenshots.
  - [ ] No entry schema, timer, rules, functions or Worker change. Tests; npm test; pins match; hosted CI 16/16.
constraints:
  - Red zone (synced learning data): gate `approved`, owner merge. Record the decision in DECISIONS.md and update CODEMAP.md.
rework (review 2026-12-23, REVIEW.md "TASK-102 review"):
  - [x] Must fix 1: text this device could not keep is never called kept, and is never closed over without asking, also while
        sending and after a refusal. Tests: no room + offline; no room + refused by the account.
  - [x] Must fix 2: the sheet does not open over the app's own open overlays (`.overlay.open`), as DECISIONS 71 says. Test with a real one.
  - [x] DECISIONS 71, default 3: also name the effect on daily learning routines (nit 1).
  - [x] Default 3 is on now: nit 2, with a test of both positions.
  - [x] Nits 3 to 7.
rework 2 (review 2026-12-23, REVIEW.md "TASK-102 review, round 2"):
  - [x] Must fix: with no room to keep the text, a second Escape never closes the sheet after the owner answers Cancel. Test it in the form
        and while sending.
  - [x] Nit 1: test added. Nit 2: honest wording, and known limit 6. Nit 3: known limit 7 (DECISIONS 71).
default 3 (Done also writes the step to Life history): confirmed by the owner on 2026-12-24 (UTC). This is not a merge approval. Defaults 1, 2 and 4: confirmed by the owner on 2026-12-24 (UTC), as proposed.
  Recheck 2026-12-24 UTC (84597f0): approved with two nits (REVIEW.md, round 3); held for the owner, who merges.

### TASK-103 - An ordinary timer left running asks before it logs a very long block
status: done
owner: implementer allocated at dispatch; independent review by a different account/session, with rendered UI QA
source: BQ-103 (owner report and approval 2026-12-23; limit 4 hours).
priority: P0 (wrong logged durations)
depends-on: TASK-098 (on main 1f325a1). Branch task-103-forgotten-timer. TASK-101 and TASK-102 also touch index.html: small edits.
context:
  The ordinary timer has no limit. A tab left open counts for days: the hero showed 116 h 25 min, and Stop saves it as one
  entry dated on the stop day (6985 min). TASK-081/083 capped Focus and Break only; 083 required the ordinary timer unchanged.
  The recovery prompt appears only on a reload with a heartbeat gap over 2 minutes, so an open tab or a sleeping PC never asks.
  Repro: D:/ChronaSenseQualificationEvidence/20261223-long-timer/repro.spec.js (Stop, Undo and Edit results).
files:
  index.html timer, recovery and hero sections and the remote Stop path (via CODEMAP); storage.js only if needed; www/ copies; tests;
  ci.yml pins and counts; DECISIONS.md; CODEMAP.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only).
objective:
  A forgotten ordinary timer never becomes a very long entry without the owner choosing its real end.
acceptance:
  - [ ] One named limit, 4 hours, measured from the start of the unlogged part, not from the whole session.
  - [ ] Back after the limit (tab shown, PC woken, app reopened, regular check-in): one calm prompt, "Are you still working on
        this?" Yes keeps the timer and asks again only after another full limit. No asks when the work ended.
  - [ ] Stop, Switch, Break, Away, Start Focus, Mark done and Stop from another device: past the limit, each asks for the real
        end before anything is saved. The choices include "it is right as it is" and "save nothing".
  - [ ] The app never guesses, trims or deletes time. A last-active time is offered only when there is evidence, and is named as such.
        Until the owner answers, nothing is logged and the start is never lost, also after a reload, a crash or offline.
  - [ ] The chosen end logs [start, end] once, on the right day or days, on both devices. Later time stays untracked.
  - [ ] Entries already logged inside the span are shown, and no overlap is created without the owner being told.
  - [ ] Under the limit every path is exactly as today. Focus, Break, sleep logs and real overnight work keep working.
  - [ ] Two devices never both log it; the doPing guard, heartbeat exits, restore order and clock checks (Hard Rules) hold.
  - [ ] PC and 360 px, keyboard, 200% text, screenshots; tests fail before and pass after; npm test; pins; hosted CI 16/16.
constraints:
  - Red zone (timer state): gate `approved`, owner merge. No entry schema, rules, functions, Worker or extension change. No past record changed.

### TASK-104 - A partner's last plan stays visible after midnight until the next one
status: done
owner: implementer allocated at dispatch; independent review by a different account/session, with rendered UI QA
source: BQ-104 (owner approved 2026-12-23).
priority: P1
depends-on: TASK-067 viewer code (on main). Branch task-104-partner-plan-after-midnight. Web only; no Function change.
context:
  The partner card shows shared tasks only while their dateKey is the publisher's current calendar day. Both people are awake at
  night and plan around 05:00-11:00, so the card empties at midnight, in the middle of their waking day, until the next plan.
files:
  household-my-day-model.js; household-my-day.js; partner-plan-update-model.js only if needed (then its functions/shared mirror and
  parity test); www/ copies; tests; ci.yml pins and counts; DECISIONS.md; CODEMAP.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md (status).
objective:
  After midnight the card keeps showing the partner's previous-day plan, clearly labelled, until a plan for the new day arrives.
acceptance:
  - [ ] Both sources behave the same: the app's own publish and the AI plan update (planUpdate). The newest valid one wins.
  - [ ] Only the immediately previous day in the publisher's timezone is kept, and only until noon of the new day. Older shows
        today's "no update" message with its age. The label names the day, for example "Wednesday's plan"; it never reads as today's.
  - [ ] A new-day plan replaces it at once, an empty new-day plan included. Rows keep Done or Planned and claim no progress.
  - [ ] Sharing turned off, partner unlinked, or priorities only: nothing is kept and no task text shows.
  - [ ] No other card, total, recommendation or household decision treats the old plan as the partner's current one.
  - [ ] It changes by itself at midnight and noon on an open page; different viewer and publisher timezones, and DST, tested.
  - [ ] PC and 360 px, 200% text, screenshots; tests fail before and pass after; npm test; pins; hosted CI 16/16.
constraints:
  - Privacy: no new data is published, stored or cached on the viewer's device. No rules, Function or Worker change.
  - Gate `approved`, owner merge.

### TASK-105 - An empty new day does not erase the partner's plan from the night before
status: done
owner: implementer allocated at dispatch; independent review by a different account/session, with rendered UI QA
source: BQ-105 (owner approved 2026-12-24 UTC). Building is approved; merge and Function deploy are not.
priority: P1
depends-on: TASK-104 (must be on main before the build starts)
context:
  TASK-104 keeps last night's plan on the partner card until a new-day plan arrives or noon. Its review showed the plan is usually
  lost sooner. After the publisher's midnight, with nothing planned yet, these replace it with an empty day:
  1. publishSharedAccountability() (storage.js) .set()s the whole `/shared` node on app open, reload, reconnect or a logged-time change;
  2. any AI plan command: functions/src/partner-plan-update.js writes an empty planUpdate for the new day over the old one.
  This changes one TASK-104 rule on the owner's decision: an EMPTY new-day plan no longer replaces the kept plan.
files:
  storage.js and index.html (publisher, see CODEMAP); partner-view-model.js; household-my-day-model.js; household-my-day.js;
  partner-plan-update-model.js and its functions/shared mirror; functions/src/partner-plan-update.js; www/ copies; tests; ci.yml pins
  and counts; DECISIONS.md; CODEMAP.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md (status).
objective:
  Until noon, the card keeps last night's labelled plan until the new day has at least one task, whatever the publisher's app or AI does.
approach (confirm before building; report a better one instead of widening scope):
  The publisher sends the previous day's list beside today's, read from its own authoritative plan, never copied back from `/shared`.
  The app and the Function each add it as a separate, clearly named optional field. The viewer uses it only when today's list is empty.
acceptance:
  - [ ] After the publisher's midnight with an empty new day, each of these keeps the kept plan: app open, reload, reconnect, a
        logged-time change, an AI edit, and ticking off yesterday's task in the app (the row then shows Done; AI cannot change a day that has ended).
  - [ ] The first new-day task, from the app or AI, replaces it at once. The day being empty again before noon brings it back.
  - [ ] Only the immediately previous day, only until noon in the publisher's timezone. It is never `ready` and never reads as today's.
        The wording stays true when the publisher has opened the app and planned nothing.
  - [ ] The previous list is sent only while daily task sharing is on, and only before noon. Turning sharing off or unlinking removes it
        at the next publish and hides it on the viewer. It carries the same fields as today's list (id, title, when, done), nothing more.
  - [ ] Works in every mix: old or new publisher app, old or new viewer, Function deployed or not. An older viewer shows what it shows
        today, with no error. Without the new Function, the app cases still work.
  - [ ] Personal-day boundaries, moved and deleted items, DST and different timezones follow the same plan reads the app uses today.
  - [ ] No extra write loops: the publish stays deduplicated, no timer publishes, and the Function stays inside its time budget.
  - [ ] No other card, total, recommendation or household decision reads the previous list.
  - [ ] PC and 360 px, 200% text, screenshots; tests fail before and pass after; npm test; functions/shared parity; pins; CI 16/16.
constraints:
  - No Firebase rules change expected. If one is needed, stop and report. No Worker change. No deploy.
  - No change to entries, plans or timer state: only the shared projection.
  - Small extra: empty the hidden partner card after sign-out or withdrawn sharing (TASK-104 review nit 1), with a test.
  - Record the changed rule as a new DECISIONS entry that supersedes that part of the TASK-104 one.
  - Gate `approved`, owner merge. The Function part goes live only with a separately approved Function deploy.

### TASK-101 - Focus and My Day controls stay visible and reachable by keyboard
status: done
owner: implementer allocated at dispatch; independent review by a different account/session, with rendered UI QA
source: BQ-101 (owner approved 2026-12-23, "yes to all"; started early the same day when the owner asked for non-blocking work).
priority: P2 (usability, accessibility)
depends-on: TASK-098 (merged 2026-12-23, main 1f325a1). Branch task-101-focus-myday-controls. No file overlap with TASK-100.
context:
  Found in the TASK-098 review, all on main: (1) in a regular Focus run at 360 px the status notice covers Hide and Exit
  and part of Skip break for the whole run; (2) on My Day it covers the control the keyboard is on (20 px PC, 32 px phone);
  (3) after Start, keyboard focus stays in My Day behind Focus: 54-57 Tab presses, past hidden controls such as Delete.
files:
  the status dock script and Focus overlay in index.html; focus-mode.js; their www/ copies; a focused browser test; ci.yml
  pins and counts; CODEMAP.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only).
objective:
  No status notice hides a Focus control or the control the keyboard is on, and Focus holds the keyboard while it is open.
acceptance:
  - [ ] Regular and learning runs, work and break, 360 px and PC, 100% and 200% text: Hide, Exit and Skip break are fully visible.
  - [ ] My Day: a control reached with Tab is clear of the notice; a tap, click or background save never moves the page.
  - [ ] Opening Focus moves keyboard focus into it; Tab and Shift+Tab stay in it; screen readers do not reach My Day behind
        it. Hide or Exit returns focus to a sensible visible control. Dialogs opened from Focus still work.
  - [ ] The notice stays readable and its own buttons usable. No status or warning is removed or delayed.
  - [ ] No timer, accounting, heartbeat, doPing, restore-order, schema, sync or rules change; logged time unchanged.
  - [ ] Tests fail before and pass after; screenshots; npm test; pins match; hosted CI 16/16.
constraints:
  - Smallest change; no redesign. Don't weaken tests. Gate `approved`, owner merge.

### TASK-100 - Extension keeps tracking after a tab change and after a failed storage read at startup
status: done
owner: implementer allocated at dispatch; independent review by a different account/session
source: BQ-100 (owner approved 2026-12-23, "yes to all", to "Fix the extension tracking bug (TASK-100)?").
priority: P0 (logged time can be missed)
depends-on: TASK-097 (merged 2026-12-23, main 1f325a1). Branch task-100-extension-tracking-pause.
context:
  (a) browser-extension/background.js:417 compares JSON text after a chrome.storage round trip. Chrome returns keys sorted,
  so the text always differs, recordStart throws, trackingFault stays set and every later tab event is refused until the
  worker restarts. On main since 2188764 (2026-11-03, version 1.1). Reproduced twice on the unmodified extension,
  Chromium 149. (b) A storage error on the first read in init (line 113) sets trackingFault the same way.
files:
  browser-extension/background.js; browser-extension/manifest.json (version 1.2); a real-Chromium test for tab changes
  (tests/, extension spec) and a unit test; CHANGELOG.md; TEST_REPORT.md; TASKS.md (this entry status only).
objective:
  Ordinary tab changes never pause tracking, and a short storage failure at startup recovers by itself.
acceptance:
  - [ ] The readback compares values field by field; a value that is really missing or different still pauses as today.
  - [ ] Only the first storage read in init is retried: bounded count and time, before any state changes. A lasting
        failure still pauses and shows the reason. trackingFault is never simply cleared.
  - [ ] Real Chromium: several tab changes in a row, each tracked site logged once with the right start and end; no
        duplicate, no overlap, none missing; also across a worker restart and across idle.
  - [ ] Every other readback in the extension checked for the same key-order mistake, and the result recorded.
  - [ ] Tests fail on main's background.js and pass after. A mock that keeps key order is not enough.
  - [ ] No entry schema, sync, rules, app or outbox change. No past record is changed or back-filled.
  - [ ] npm test; hosted CI 16/16.
constraints:
  - Red zone (logged time): gate `approved`, owner merge. The owner must reload or update the installed extension after it.
rework (review 2026-12-23, claude2, REVIEW.md "TASK-100 review"):
  - [x] 1. No stay starts, continues or renews the heartbeat while the user is idle (background.js:458, from onTabUpdated :442): an iframe refresh logged 48 of 60 idle minutes.
  - [x] 2. The `active` event applies the 5-minute gap rule before it renews the heartbeat (background.js:268-270): 8 h of sleep were logged.
  - [x] 3. A test for each, failing on d875b3a; item 1 in real Chromium.
  Built in round 2 (CHANGELOG.md "TASK-100 round 2"); ticks are the builder's, not an approval.
  Then an independent recheck. Gate after that: `approved`, owner merge.
  Recheck 2026-12-23 (732c0d5, claude2): approved, items 1-3 closed; two optional nits in REVIEW.md "TASK-100 recheck (round 2)". Held for the owner's merge.
### TASK-108 - Brain Dump looks organised: a clear inbox, one-tap sorting, groups
status: done
owner: implementer allocated at dispatch (claude2); independent review by the other Claude account, with rendered UI QA
source: BQ-108 (owner 2026-12-24: "i want the brain dump part of the app polished like right now its so chaotic there. Like i want you to make it
  look organised. Probably change the look or something. Continue working until the app looks professionally made.")
priority: P2
depends-on: none (separate files from TASK-105/106/107 except the version tokens in index.html)
files: brain-dump-ui.js, a new brain-dump.css (or brain-dump-tray.css), index.html (#view-braindump, the Brain Dump version tokens), sw.js if it
  lists files, www/ mirrors by the existing script, the three tests/brain-dump-*.spec.js, docs
context (rendered at 390 px with 12 sample items):
  - 49 buttons, all under 44 px high. Each new item shows Yes/No twice plus "Save classification": three taps to sort one thing.
  - All sections look the same; the main actions of unsorted items look disabled; "Triaged", "Delegate candidate" and
    "Save classification" are jargon. The text field is a white browser default on a dark app.
design brief (drawing: planning/mockups/task-108-brain-dump.html and task-108-now-and-proposed.png; a guide, not pixel law):
  - Goal: get a thought out of my head fast, then see what to do with it. Primary action: the capture field with Add.
  - Title "Brain Dump", one short line under it, capture field in the app's own style with a visible or programmatic label.
  - "New" with a count. The first new item is open with four choices, each one tap: Do first (important and urgent), Plan it (important, can
    wait), Hand off (urgent, not important), Maybe later (neither). One tap stores the same two answers and saves, as Save classification did.
    Other new items show one Sort button that opens them. After a tap the next new item opens, and keyboard focus follows it.
  - Sorted items sit in four groups in that order, with name, colour dot and count; empty groups are not shown.
  - Each row has its text, ONE main action (Do today / Pick a day / Hand off / Archive), and a More button with the other actions,
    including moving it to another group if the model allows it. If it does not, leave that out and report it.
  - "Handled" is one closed row with a count; it opens to today's list with Edit, Reopen and Open in plan.
  - States: first use, nothing new, everything handled, waiting for confirmation, expired-claim note, offline, 200 items, 1000-character text.
  - Use existing tokens from style.css; no new colours or fonts. Styles go in CSS classes, not inline.
  - The My Day tray uses the same four names, so the two places speak the same language. Its layout stays.
acceptance:
  - [x] Every action possible today is still possible, with the same stored result. No stored field, sync, claim, rules or server change.
  - [x] No text is lost: typed capture text, an open edit, an open day picker, focus and scroll survive a sync update that redraws the list.
  - [x] While an action is unconfirmed, a second Do today or Pick a day is still withheld.
  - [x] All touch targets at least 44 px; text contrast at least 4.5:1; works by keyboard; screen readers hear names, groups and open/closed.
  - [x] 320, 360, 390, 768 and 1280 px, 200% text, reduced motion: no sideways scroll, nothing hidden under the bottom bar.
  - [x] Existing Brain Dump tests keep every behaviour they check; only selectors and wording that this design changes are updated, each listed.
  - [x] New tests for one-tap sorting, More, Handled, and a redraw during typing. npm test; pins and counts; hosted CI 16/16; screenshots before and after.
constraints:
  - Brain Dump screen only (plus the four names in the tray). Vanilla JS, no library. Escape all captured text as now.
  - brain-dump-model/-repository/-promotion/-sync.js stay unchanged; stop and report if the design needs them.
  - Gate `approved`: held for the owner's merge. No deploy, no production data.
review: 2026-12-24 (claude1, f941b5f): back to `codex`. Must-fix 1 and 2, should-fix 3 to 5, in REVIEW.md "TASK-108 review". Then an independent recheck.
rework: 2026-12-24 (claude2, code 1f2bc23): items 1 to 5 and the nits done, see CHANGELOG.md "TASK-108 round 2". Ready for the recheck.
recheck: 2026-12-24 (claude1, 06a6b41): `approved`, held for the owner's merge. Items 1 to 5 closed; one small should-fix and four nits in REVIEW.md "TASK-108 recheck (round 2)".

### TASK-106 - Small known bugs from the reviews of TASK-100 to 103
status: done
owner: implementer allocated at dispatch; independent review by a different account/session, with rendered UI QA
source: BQ-106 (owner decision 2026-12-24 UTC: after the release only bug fixes; known small bugs may be fixed and reviewed, then held).
priority: P2
depends-on: TASK-100, 101, 102, 103 on main
context:
  Every item is a nit from an approved review in REVIEW.md (entries TASK-100 round 2, TASK-101 round 2, TASK-102 round 3, TASK-103). Read
  the entry before each fix; it has the file, line and reproduction. Line numbers have moved since.
files:
  index.html; focus-mode.js; learning-finish-ui.js; browser-extension/background.js; www/ copies; tests; .github/workflows/ci.yml;
  CODEMAP.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md (status).
acceptance (ticks are the builder's, for the reviewer to check; the last one stays open here, its result is in the evidence file):
  - [x] 103-1: offline with a ping waiting, the long-timer check-in does not reopen by itself while a Stop would be refused.
  - [x] 103-2: a test fails when a command that logs the running block is not covered by the 4-hour question.
  - [x] 103-3: the check-in never opens over the recovery prompt, the sleep reminder or the sleep setup; it opens when they close.
  - [x] 103-5: when clocks go back, "Use <time>" saves the exact moment it offers, not the first of the two equal clock times.
  - [x] 103-6: in PC Time, "No, it ended earlier" says that the time already saved is corrected by editing the entry.
  - [x] 103 display: after a quick log or past block with an earlier end, the main timer total no longer shows the whole old span.
  - [x] 102-1: Escapes in the moment before the sheet reopens never reach the page behind it.
  - [x] 101-1: the Break clock is visible without scrolling at 568x320, with Skip break, Hide and Exit still clear of the notice.
  - [x] 101-2: the short "Accounting retained" message does not cover the notice's buttons in a regular Focus run.
  - [x] 101-4: no sideways scroll at 320 px.
  - [x] 100-1: an idle-state answer that does not come within a few seconds counts as "not there" and cannot stop the queue.
  - [x] 103-7 (added 2026-12-24 with the build order): with a ping waiting offline, a refused Stop past 4 h keeps the chosen end and says what to do;
        the "offline: the chosen end" case is steady and no weaker.
  - [x] 101-5 (added): when Focus ends elsewhere while the reflection sheet is open, the focused task button comes into view, for keyboard users only.
  - [x] 101-6 (added): the learning cases that measure the Break close the reflection sheet first.
  - [x] Focus music (added): when no music file loads, Focus pauses before it looks again.
  - [x] CI keeps the Gradle log when the Android build fails.
  - [ ] Each fix has a test that fails before it; npm test; pins and counts; hosted CI 16/16; screenshots for the visible ones.
constraints:
  - Fixes only: no new option, wording beyond the items above, or refactoring. An item that needs a larger change is left out and reported.
  - Timer state, entry schema, sync and Hard Rules 4 to 9 keep their behaviour. Extension sending stays off. No rules, Function or Worker change.
  - Gate `approved`, held for the owner.

### TASK-107 - Planning streak and action percentage for both people
status: done
owner: implementer allocated at dispatch; independent review by a different account/session, with rendered UI QA
source: BQ-107 (owner 2026-12-24 05:03 UTC: "i want to know our planning streak and also our action percentage. Meaning how many percent do we
  action on what we plan"). The one exception to "bug fixes only". Build after TASK-105 and TASK-106 are done; then HOLD.
priority: P2
depends-on: TASK-105, TASK-106 (both must be on main before the code starts)
context (checked in the code at 3f0160b):
  - A streak exists (planningStreak, PlanAuthority.streak, and a deadline variant), shown in My Day for the signed-in person only.
  - It counts a day only when its plan was confirmed in the app BEFORE that calendar date (`preparation.firstPreparedAt`).
    Both people plan at 05:00-11:00 before sleeping, for that same date, so by this rule their planning is "late"
    and earns nothing, unless that person set a personal day boundary or a planning deadline (not checked in their accounts).
  - Plans made with AI (plan_create) write tasks but never `preparation`. So a day planned only with AI counts as not planned.
    A person who plans by AI every day therefore has no streak today. A percentage built on `preparation` would miss that person too.
    Owner rule (2026-12-24): "The planning streak should still count even if the ai plans the day." Past AI-planned days count too when the
    stored creation time proves when the plan was made; this is worked out when shown, and stored data is never rewritten.
  - classifyOneOffActual gives done, done early, removed, worked on or not done, but only against a confirmed preparation.
  - Nothing about the streak or results is shared with the partner.
objective:
  Each person sees, for both people: the planning streak, and how much of what was planned got done, over the last 7 and 30 days.
confirmed definition (owner, relayed by the Orchestrator chat 2026-12-24, "Yes go ahead"):
  - Action percentage = tasks done / tasks planned before the day started, for the last 7 and 30 days, for each person.
  - Tasks added during the day are shown separately. Removed tasks still count as planned.
    Changed by the owner, 2026-12-24 ("deleted tasks don't count", answering "Should a task you delete before your deadline count as planned?"; relayed by the
    Orchestrator): a task removed BEFORE that day's cutoff does not count, and a day whose only tasks were all removed by then has no plan. Removed after the cutoff,
    it still counts. No removal time stored: the day is unknown. Moves keep rule 4.
confirmed rules (owner, 2026-12-24 10:16 UTC, "Yes to both" to these six rules in the Orchestrator chat; read at the source):
  1. A plan made by noon of its date counts for that day, by hand or by AI.
     Owner, 2026-12-24, in the ChronaSense engineering chat: "the deadline can be around 12nn but i would want it as adjustable". So the cutoff is the
     person's own Plan-by deadline (Settings, plan-by-deadline-*.js); noon where none was set.
  2. Every planned task counts, not only the top priorities.
  3. A task finished a day late shows as "done late", not done.
  4. A task moved to another day counts only on its new day.
  5. Routines are left out of the first version.
  6. The partner sees numbers only, and only while daily task sharing is on.
data facts (checked in the code at 9b61183):
  - A hand-made item id is 'p' + base36 creation time + 4 random characters, so its creation time survives every later edit.
  - An AI item (`api1_<uuid>`) has NO own creation time. Its `updatedAt` equals it only until the first edit or tick; plan_set_completion
    overwrites it. The receipt keeps the time, but the app cannot read it. `carry:` and `bdp1|` ids carry no time either.
  - TRAP: judging AI items by `updatedAt` keeps the unfinished ones and loses the finished ones, so the percentage would fall towards 0%.
    Never decide by `updatedAt` whether an item was planned.
  - A calendar plan record has `createdAt` + `timezone`, frozen at the earliest writer. An AI create freezes it too, before its item exists,
    so a record with no item is not proof of a plan.
  - A move leaves a source tombstone (`deleted`, `movedToDayId`) and `relocationRevision` (toDayId, updatedAt) on the live copy.
  - `/uid_<uid>/shared` has read and write rules but no `.validate`, so a new allowlisted field needs no rules deploy. storage.js writes the
    whole node with one `.set()`; the publisher's app must run for the numbers to refresh (AI changes alone do not refresh them).
Tech Lead defaults (report to the owner with the result; not owner decisions):
  - Time an item was planned, first match: its relocation to this day; the time in a hand-made id; `firstPreparedAt` or `lastPreparedAt` when
    the preparation lists it (the earliest that proves noon). Otherwise the DAY decides, the same for done and not done items: if the day's
    plan was made by noon, the item counts as planned. So an AI task added in the afternoon to a day already planned counts as planned.
    Show this limit in the help text. If the day has no proof either, the item is unknown and the day is left out of the percentage.
  - The day runs noon to noon, in the plan's own timezone: done before the next noon is done, later is "done late" (both people are awake
    past midnight). Done early counts as done.
  - The counts stand next to the percentage ("14 of 20"). Left out: today until the next noon, days without a plan, Open Days.
    An Open Day set by noon keeps the streak. Unknown shows as unknown, never 0%.
  - Reuse the existing deadline, never a second setting. planningDeadlineStreak() already counts by it, but qualifyingPreparedAtMs() reads
    only `preparation`, so an AI-made plan reads as missed: that is the gap to close. Each date uses the deadline revision that governed it;
    dates before the first revision use noon. "Noon" in every rule here means this cutoff. A deadline conflict still shows as paused.
  - Settings suggests 08:00 when no deadline is set; suggest 12:00 instead, and say that noon applies until one is saved.
  - One planning streak on every screen (My Day, Settings, partner card). planningStreak() and PlanAuthority.streak() stay as functions.
acceptance:
  - [x] Plans made with AI and in the app count the same, from existing records. What cannot be known for old days shows as unknown.
  - [x] Test for the trap: an AI item planned at 09:00 and ticked at 20:00 is planned and done; the same item unticked is planned and not done.
  - [x] Tests at 11:59 and 12:00 for making a plan and for finishing; moved, removed, carried, Brain Dump, legacy and empty-record items.
  - [x] Same result on every device, and after DST, a timezone change, a moved item and an offline edit.
  - [x] The partner's numbers follow the sharing setting, disappear when it is off, never contain task text, and say when they were updated.
        An old partner app ignores the new field; malformed or impossible numbers are refused on read.
  - [x] Tasks added during the day are shown separately. Tasks removed after the cutoff still count as planned; removed before it, they do not.
  - [x] Changing the deadline changes the cutoff from then on and never re-judges earlier days.
  - [x] No stored plan, entry or total changes. No new write for logged time.
  - [x] PC and 360 px, 200% text, screenshots; tests; npm test; pins; CI 16/16.
constraints:
  - Derive from existing data first. A new stored or shared field needs a DECISIONS entry. No rules, Function or Worker deploy without separate approval.
  - Gate `approved`, held for the owner.

### TASK-109 - One professional look for Week, Trends, Life, Learning and Career
status: done
owner: implementer allocated at dispatch (claude2); independent review by the other Claude account, with rendered UI QA
source: BQ-109 (owner 2026-12-24, after seeing the new Brain Dump (TASK-108): "This is good for now. Also look at other tabs look and improve and polish it")
priority: P2
depends-on: none (TASK-108 is the visual reference, not a code dependency)
files: index.html (#view-week, #view-reflect, #view-life, #view-learning, #view-career and their render functions), style.css, learning-ui.css,
  capability-career.css, a new shared stylesheet if useful, the render code of these five tabs, DESIGN.md (new), www/ mirrors, tests, docs
context (audit at 390 and 1280 px, D:/ChronaSenseQualificationEvidence/20261224-tabs-audit):
  - My Day and Brain Dump have the newer look. These five tabs still have the older one: titles in tiny grey monospace, headings fainter than
    their content, most text under 12 px. Texts under 4.5:1 contrast: Week 36 of 56, Trends 24 of 25, Life 15 of 22, Career 12 of 35. Most controls are
    under 44 px. Week scrolls 5 px sideways at 390 px.
  - BUG: the Week title and range read "Dec 21 - 2026 (day: 27)" when both ends are in one month (getRangeLabel()).
  - Week with no data shows a column of empty cards, "$0" in red and 24.0h unlogged per day. Career repeats its add buttons as a list of bare
    nouns under two blue main buttons. Learning says twice that there are no plans.
design brief:
  - Same visual language as TASK-108 (branch task-108-brain-dump-polish: brain-dump.css and its after/ screenshots): clear page title with one short
    line, calm cards, readable headings, one main button per screen, secondary actions quieter, 44 px controls.
  - Write DESIGN.md: the tokens the app already uses, the type sizes, spacing, card, button, chip, form and empty-state patterns. Reuse them in all
    five tabs. No new colours or fonts, no library.
  - Week: the range and its arrows in one clear row; Share and Export quiet; the key numbers first, then the chart, then details.
  - Trends: what the week says first; the weekly review and next week's plan as clearly separate forms.
  - Life, Learning, Career: grouped, plain words ("LOW CONFIDENCE" and similar need plain wording or a short explanation), one obvious next step.
  - Empty states: one friendly line and the action that fills it, instead of rows of zeros and dashes. A real zero still shows as zero;
    unknown stays unknown.
acceptance:
  - [x] The date range reads correctly within a month, across months and across years, in every place that uses it.
  - [x] Every number, action, filter, export and saved field works as before. Same calculations, same stored data. No sync, rules or server change.
  - [x] Text at least 12 px and 4.5:1 contrast; controls at least 44 px; keyboard and screen-reader names; charts do not rely on colour alone.
  - [x] 320, 360, 390, 768, 1280 px and 200% text: no sideways scroll, nothing cut off or hidden under the bottom bar.
  - [x] Checked with a full week of data, an empty account, one entry, long activity names, and saved reviews and plans.
  - [x] Captured and saved text is escaped as before; text being typed survives a redraw at least as well as now.
  - [x] Other tabs, dialogs and My Day look the same as before (screenshots compared). Tests for the date fix and for changed structure; edited
        tests listed; npm test; pins and counts; hosted CI 16/16.
constraints:
  - Look, layout and wording only, plus the date fix. Not in this task: My Day, Brain Dump, Settings, the timer, Focus, dialogs.
  - Hard Rules stand. Do not touch timer state, entries, planning streak code (TASK-107 is changing it) or Life Ledger data.
  - Gate `approved`: held for the owner's merge. No deploy, no production data.
recheck: 2026-12-24 (claude1, b49f8ae): `approved`, held for the owner's merge. 109-1 to 109-3 and the nits closed; two small nits in REVIEW.md "TASK-109 recheck (round 2)".

### TASK-110 - Settings in clear groups, and a calmer tools area in My Day
status: todo
owner: allocated at dispatch; independent review by the other Claude account
source: BQ-109 (same owner message)
priority: P2
depends-on: TASK-107, TASK-109 (same files and the DESIGN.md patterns)
context: Settings is one 5,300 px page with 434 controls; the older "Personal day" settings sit between everyday ones. In My Day, the opened "Timeline,
  tracking, planning and other tools" area holds an unstyled "New SOP" form and a long evidence list in technical words.
acceptance: written before dispatch, after TASK-107 and TASK-109 are on main.

### TASK-112 - Saved text in My Day's "yesterday" banner is shown as text, never run as code
status: done
owner: Claude account allocated at dispatch; independent review by the other Claude account
source: BQ-112 (old bug on main 9b61183, confirmed in the TASK-109 review; bug fixes are allowed in the freeze; held for merge approval)
priority: P1
depends-on: none
files: index.html (renderYesterdayPromise), www/, tests, records
context: renderYesterdayPromise puts yesterday's saved waste and avoid text, and the activity names of yesterday's waste entries, into innerHTML
  without escaping. Not traced yet: whether a plan title from the partner or an AI action can reach it when the owner times that task as waste.
acceptance:
  - [x] Hostile text in waste, avoid and an activity name adds no element and runs nothing; ordinary text, including & < > and quotes, reads as typed.
  - [x] The untraced route is traced and written down. My Day is searched for the same mistake; any other place found is fixed if it is the same
        one-line kind, otherwise reported.
  - [x] Failing test first; the banner looks the same for ordinary text; npm test, pins, CI 16/16 (hosted result: evidence folder CI.txt).
rework: 2026-12-24 (claude1): must-fix items done, see CHANGELOG.md "TASK-113 and TASK-112 round 2" (hosted result: evidence folder CI-round2.txt). Ready for the recheck.
constraints: display only; no stored text is changed. Gate `approved`, held for the owner.

### TASK-113 - The week around New Year keeps one name, so its plan and review do not disappear
status: done
owner: Claude account allocated at dispatch; independent review by the other Claude account
source: BQ-113 (old bug on main 9b61183, found in the TASK-109 review and reproduced; bug fixes are allowed in the freeze; held for merge approval)
priority: P1, time-sensitive (starts 2026-12-25)
depends-on: none
files: storage.js (getWeekKey and week helpers), index.html (weekly review and plan reads, formatWeekLabel), www/, tests, records
context: getWeekKey uses the calendar year instead of the ISO week year. Mon Dec 28 2026 to Thu Dec 31 is 2026-W53, but Fri Jan 1 to Sun Jan 3 is
  2027-W00. A plan saved by Dec 24 for that week is hidden Dec 25-27, back Dec 28-31 and hidden again Jan 1-3; one saved Dec 25-27 is hidden Dec 28-31.
  Last year Dec 29-31 2025 was 2025-W53 and Jan 1-4 2026 was 2026-W01, one week under two names. Nothing is deleted.
acceptance:
  - [x] Every day of one Monday-to-Sunday week gives one key, the ISO one, for every date 2020-2040 and in any account timezone; other weeks keep their key.
  - [x] Plans and reviews already saved under an old name (such as 2027-W00 or 2025-W53) are still shown, once, under the right week. No stored record is
        rewritten, moved or deleted; if both names hold something, neither text is hidden without a sign, and the rule is written down.
  - [x] Saving, reloading and a second device, including one still on the old version, lose nothing. Totals, last-week comparison and history count each
        day once; labels show the right dates.
  - [x] Every other user of a week key is checked (focus wallet scores and redemptions included) and none changes a stored value or counts twice.
  - [x] Failing test first with a fixed clock on Dec 24, 25, 28, 31, Jan 1, 3 and 4; npm test, pins, CI 16/16 (hosted result: evidence folder CI.txt).
rework: 2026-12-24 (claude1): must-fix items done, see CHANGELOG.md "TASK-113 and TASK-112 round 2" (hosted result: evidence folder CI-round2.txt).
  Round 3 (2026-12-24, claude1): the must-fix of the recheck of afe21ca is done, see CHANGELOG.md "TASK-113 round 3" (hosted result: evidence folder CI-round3.txt).
  Ready for the recheck.
constraints: red zone (stored keys and sync): read old names, never migrate. No rules or server change. Gate `approved`, held for the owner.

### TASK-122 - Three tests that fail now and then become reliable, without checking less
status: done
owner: this Claude account; independent review by another account
source: BQ-122 (unreliable tests that block releases; bug fix)
priority: P1
depends-on: none
files: tests/focus-my-day-controls.spec.js, tests/brain-dump-organised.spec.js, tests/learning-my-day-focus.spec.js, records
context: on live main b9aba54, (1) focus-my-day-controls "the run ends elsewhere while the reflection sheet is open" (keyboard and mouse) fails from about 23:00 UTC to
  midnight; (2) brain-dump-organised "after midnight an open day picker offers the new day" sometimes adds nothing; (3) learning-my-day-focus "the keyboard
  position is never under the Hide / Exit bar" (PC, 100% text) failed attempt 1 of CI run 51674041587.
acceptance:
  - [x] The cause of each is shown, not guessed. Each fails before in a forced condition and passes at least 20 times in a row after, in the same condition.
  - [x] The same midnight mistake is looked for in the rest of the file and in the other specs that move the clock.
  - [x] Each still fails when the app fault it was written for is put back (throwaway copies).
  - [x] No added retry, skip, softened assertion or longer timeout; nothing added to scripts/ci-known-failures.json; no app code.
  - [x] npm test, the three spec files in full, CI 16/16 on the final commit (hosted result: CI run of the branch head).
found, not fixed (needs its own task): a real press in Brain Dump can be lost. See TEST_REPORT.md "TASK-122", "App fault found".
constraints: test files and records only. Suggested gate `done` (only tests change).

### TASK-111 - A task moved to tomorrow and then back to today disappears from both days
status: approved
owner: Claude (implementer, branch task-111-114-planning); independent review by the other Claude account
source: BQ-111 (bug found in the TASK-107 review, confirmed on main 9b61183; bug fixes are allowed in the freeze; held for merge approval)
priority: P1
depends-on: TASK-107 (same file, plan-authority.js)
context: rescheduleStaleItem: move an unfinished task to tomorrow, then change it to today. The app reports success, but the task is in neither
  day and returns to Unfinished. Nothing is lost. Probe: D:/ChronaSenseQualificationEvidence/20261224-review-107/.
  Built 2026-12-26 (Claude): cause and fix in CHANGELOG.md and DECISIONS.md section 86; tasks already lost stay in Unfinished and can be moved again.
  Review round 1: changes required (must-fix 3); answered the same day, see CHANGELOG.md.
  Review round 2: approved at a59c636 (c27e757). Round 3 changed the deadline part (TASK-114) and the plan form (TASK-129), not this one.
  Integrated 2026-12-28 on the release with sharing OFF (68c02915), branch release-planning, reviewed (9a77c9f1); then on branch release-integrated-rest (docs/RELEASE_INTEGRATED_REST.md), which needs its own review.
  Integrated 2026-12-28 on branch release-integrated-rest, one release with TASK-111, 114, 121, 124, 129, 130, 131, 133, 135, 137 and 139 (docs/RELEASE_INTEGRATED_REST.md); that merge needs its own review.
acceptance:
  - [x] The task ends in the day chosen last, once, on this device and on a second one; success is shown only when that is true.
  - [x] Failing test first; concurrent moves on two devices still converge; no stored history is rewritten; npm test, pins, CI 16/16.
constraints: relocation order rules in plan-item-relocation.js and the server's move rules stay compatible. Gate `approved`, held for the owner.

### TASK-114 - A new planning deadline can lose to an older one that has not started yet
status: approved
owner: Claude (implementer, branch task-111-114-planning); independent review by the other Claude account
source: BQ-114 (old bug found in the TASK-107 recheck, also on main; bug fixes are allowed in the freeze; held for merge approval)
priority: P2
depends-on: TASK-107 (planCutoffMs and the Settings text read the same deadline records)
context: plan-by-deadline-model.js, proposeDeadlineRevision and deadlineInstantForCalendarDate. A deadline saved before the previous choice has started
  can lose to that older choice. Example: save 20:00 at 05:00, then 07:00 at 06:00 on the same day. That day uses 07:00, every later day 20:00.
  The person sees a deadline they did not choose last. Probe: D:/ChronaSenseQualificationEvidence/20261224-review-107-r2/probes/oldbug.mjs.
  Built 2026-12-26 (Claude): cause and fix in CHANGELOG.md and DECISIONS.md section 86. For the reviewer: the save time is carried in the record id, no field is added.
  Review round 1: changes required (must-fix 1 and 2, and a clock that is behind); answered the same day, see CHANGELOG.md.
  Review round 2: approved at a59c636 (c27e757). Round 3 changed what a wrong clock does (should-fix 1, A.1 of the brief): that part was rechecked and approved (5d84b0b).
  Integrated 2026-12-28 on the release with sharing OFF (68c02915), branch release-planning, reviewed (9a77c9f1); then on branch release-integrated-rest (docs/RELEASE_INTEGRATED_REST.md), which needs its own review.
  Integrated 2026-12-28 on branch release-integrated-rest, one release with TASK-111, 114, 121, 124, 129, 130, 131, 133, 135, 137 and 139 (docs/RELEASE_INTEGRATED_REST.md); that merge needs its own review.
acceptance:
  - [x] The choice saved last wins from its start day on, on both devices, in Settings, in the streak and in the percentage.
  - [x] Finished days are not judged again.
  - [x] Failing test first, with the example above and with the two choices saved on two devices; npm test, pins, CI 16/16.
constraints: no stored history is rewritten or deleted; records of older app versions stay readable. Gate `approved`, held for the owner.

### TASK-115 - The app opens faster and stops freezing: three small fixes
status: review
owner: Claude (implementer, branch task-115-speed-build); independent review by the other Claude account
source: BQ-115 (owner 2026-12-24: "continue improvements with chronasense like polishing ui wise and speed wise")
priority: P1
depends-on: the pending releases (the version of e5b8378) are on main
files: household-my-day.js, accounting-command.js, index.html (ordinaryProvisionalState, renderSettings), calendar-plan-sync.js, www/, tests, records
context: measured 2026-12-24 with made-up data, main b9aba54 and e5b8378 side by side (they do not differ beyond noise, and the version of Dec 7 is as
  slow). 2,500 entries, 60 plan days. Report, raw numbers and what-if copies: D:/ChronaSenseQualificationEvidence/20261224-speed/REPORT.md.
  Today -> with these three fixes tried in a served copy: reopen until My Day answers a tap, PC 2.5 -> 1.5 s, slowed phone 12.6 -> 9.1 s; longest
  freeze, PC 1.7 -> 0.7 s, phone 9.6 -> 6.3 s; mark a task done, phone 4.4 -> 1.8 s; first sign-in on a new device, longest freeze on PC 21-47 s -> about 1 s.
  Line numbers are those of e5b8378.
  A. The whole accounting record (2.5 million characters) is read and parsed once per planned task on every My Day refresh, also every 2 seconds:
     household-my-day.js:278 -> timerRunsForPlanItem (index.html:8783) -> ordinaryProvisionalState (index.html:4562) -> load (accounting-command.js:155).
     30 % of the busy time of a reopen. Fix: ask once per refresh which plan item runs; answer "nothing waits" without parsing while the stored text
     is identical to one already found to have an empty queue (the rule validatedRaw already uses).
  B. Settings, although hidden, goes through all entries again for every day of history (index.html:13139). 12 % of a reopen and most of the wait
     when Settings opens. Fix: count the entries per day in one pass.
  C. On a new device each downloaded plan day redraws every surface (calendar-plan-sync.js hydrateAll -> announce -> onRemoteChange:488). Fix: merge
     all days of one download first, then call onRemoteChange once, in the same turn.
acceptance:
  - [x] Same run, main and branch interleaved, 7 runs, computer below 60 % busy (scripts/speed-profile.mjs, size m6): `launch` reopen median usable at
        least 35 % lower on PC and 20 % lower on phone; longest freeze at least 50 % lower on PC and 25 % lower on phone.
  - [x] `use --done-only`, phone: marking a task done at most half of main's median. Settings opens in at most 150 ms on PC (main about 550 ms).
  - [x] `first`, PC: longest freeze after sign-in at most 1.5 s (main 21 s or more). Counts of one reopen (`trace`): accounting `load` at most 80
        (main 190-231), `getDateInTZ` at most 150,000 (main about 540,000).
  - [x] A: the row of a running task still shows Stop, and Mark done still stops it: online, with an offline Start, after a reload, with a page-held
        capture, in Focus, Away and Break, and after an account switch. An unreadable record still fails closed. Failing test first: one refresh with
        ten tasks parses the record at most once, and a queued Start written by another tab is seen at the next refresh.
  - [x] B: the list "clear a day" has the same days, order, labels and counts as before, with deleted entries and across midnight in Asia/Manila.
  - [x] C: after one download every day holds the same stored bytes as before, internal subscribers still hear every day, the app-level redraw runs
        once, an unreadable day or a redraw that throws never blocks the rest, an account switch in between writes nothing to the other account, and
        a single day that changes later still redraws at once.
  - [x] npm test, SMOKETEST.md, pins, version tokens and www/ mirror, CI 16/16. The startup marks keep their meaning.
result: 2026-12-25 (claude): built and measured, see CHANGELOG.md and TEST_REPORT.md "TASK-115" (hosted result: evidence folder CI.txt). Every speed target is met.
constraints: red zone (accounting reads, plan sync). Reads and redraws only: no stored format, sync write, restore order (Hard Rule 8), heartbeat or
  '__FORCE__' change. Hidden tabs are still drawn at sign-in: skipping them could leave another account's text behind. No new cache of entries, no
  framework, no build step. The three parts are separate commits so one can be reverted alone. Not in this task: saving, starting and stopping (2 to 4 s
  on PC), the storage limit of a new device, offline opening. Gate `approved`, held for the owner.

### TASK-116 - My Day in the morning: add a task and tick yesterday's tasks without searching
status: review
owner: allocated at dispatch; independent review by the other Claude account, with rendered UI QA
source: BQ-116 (owner 2026-12-24: "continue improvements with chronasense like polishing ui wise and speed wise."; details confirmed by the owner 2026-12-25: "yes to all three")
priority: P2
depends-on: TASK-107 and TASK-109 (both on main first)
files: household-my-day.js (mount, priorities card, toolbar), household-my-day.css, planning-continuity-ui.js (render, completionRowHtml, completeHistorical,
  showCompletionNotice), planning-continuity.css, daily-command-center.js (refreshUnfinished), index.html (My Day / Timeline section, see CODEMAP), www/ mirrors, tests, CODEMAP.md
context (measured at 390 px on e5b8378; AUDIT.md and pictures: D:/ChronaSenseQualificationEvidence/20261224-daily-polish, before and proposed side by side in pair-116.png):
  - Adding a task for today is 3 taps and about 2,900 px of scrolling: "+ Add" is inside the closed "Timeline, tracking, planning and other tools". The form opens half
    under the bottom bar. After Add there is no message, and the new task is about 2,060 px higher up. An empty morning says "Use Plan Tomorrow or + Add" with no + Add in sight.
  - Yesterday: the date picker opens an almost blank page. Its rows have a greyed-out "Mark done" with no reason. The way that works, Unfinished, is about 2,900 px down inside
    the closed tools. My Day itself showed 1 of 5 unticked tasks (priorities only).
  - Log past time, Review day and Timeline & tracking are about 2,100 px down.
design brief:
  - Goal: in the morning, see what is left from yesterday, tick it, and add today's tasks, all near the top of My Day.
  - My priorities gets "+ Add a task for today". It is the main button only while today is empty and no timer runs; otherwise it is quiet. It opens the existing form.
  - Under it, a card "Not ticked on <weekday>" with a count. Same tick, menu and Undo as Unfinished today. "Add to today" stays for priorities, "Move to today" stays in the
    menu: they do different things. Last row: "N older unfinished tasks", which opens the full Unfinished list. No card when nothing is left.
  - The four buttons (Log past time, Review day, Timeline & tracking, Brain Dump) move up under that card. The tools fold stays, with everything in it.
  - A past day opens with its timeline and tasks visible.
  - States: empty, loading (no "0" before the data is there), saving, save failed, offline, long task names, more than 5 tasks. Existing tokens and parts only (DESIGN.md).
acceptance:
  - [x] At 390 x 844 with today empty and with 3 priorities, "+ Add a task for today" is visible or reachable with at most one screen of scrolling; the task is added with
        2 taps plus typing. The whole form, with its Add button, is above the bottom bar at 320, 360 and 390 px.
  - [x] After Add: "Added to today" with the task's name, focus stays at a sensible place, and a second task can be added right away. A failed or refused add keeps the typed text and says so.
  - [x] Yesterday's unticked tasks (all of them, not only priorities) each take one tap to tick from My Day, with no fold to open. Undo works as it does in Unfinished. The count matches the full list.
  - [x] Before noon a tick counts for yesterday's plan exactly as now. Streak, percentage and stored records are the same as when the same task is ticked in Unfinished (test compares both).
  - [x] A past day shows its timeline without opening a fold. No control there is greyed out without a reason beside it and a way that works.
  - [x] Every tool, button and stored text reachable before is still reachable, with the same or fewer taps (list checked in the test). Links and shortcuts that open the tools still work.
  - [x] "1 task left", not "1 tasks left". No jargon in new text.
  - [x] New and moved controls at least 44 px, text at least 12 px in rem, 4.5:1; keyboard order and screen-reader names; no sideways scroll at 320, 360, 390, 768 and 1280 px, and at
        200% text none caused by the new parts (the old causes are in TASK-119).
  - [x] No jump of a control under the finger when partner, timer or task data arrives (layout shift while loading not higher than before; measure both).
constraints:
  - Place, look and wording only. No stored data, number, sync, rules or server change. One list of rules for "unfinished": reuse the existing one, do not write a second.
  - Hard Rules 1, 2, 3 (display helpers are read-only copies, gaps start at the work day), 5 (setViewDate writes '__FORCE__') and 8 (timer restored before renderToday) stand.
  - Night shift: "yesterday" and "today" follow the app's own work day and the noon rule, never a new date calculation.
  - Not in this task: Settings, dialogs, Brain Dump, the SOP form and "Intelligence" list (TASK-110). Gate `approved`: held for the owner's merge.
test steps:
  - [x] Test first: add from an empty My Day; tick yesterday's tasks at 08:00 and 13:00 Manila; Undo; past day opens with its timeline; reachability list
  - [x] npm test; household-my-day, daily-command-center, planning-continuity, unfinished-ux, partner-plan specs; pins and counts; hosted CI
  - [x] Rendered check against the brief at 320, 360, 390, 768, 1280 px and 200% text, before and after; SMOKETEST.md items for My Day
result: 2026-12-25 (claude): built and measured, see CHANGELOG.md and TEST_REPORT.md "TASK-116" (hosted result: evidence folder CI.txt).
  Review round 1 (REVIEW.md, one must-fix): the must-fix and the four should-fixes are done, see "TASK-116, review fixes" in both files. Recheck: approved (7559f22); its should-fix (plain words for an offline tick) is done too.

### TASK-117 - Messages stay long enough to read, and no save passes in silence
status: todo
owner: allocated at dispatch; independent review by the other Claude account, with rendered UI QA
source: BQ-117 (owner 2026-12-24: "continue improvements with chronasense like polishing ui wise and speed wise."; proposal, the owner has not confirmed its details yet)
priority: P2
depends-on: TASK-107 and TASK-109 (both on main first); build after TASK-116 (same My Day files)
files: index.html (CODEMAP: toast element, showToast, showActionToast, saveReview, saveWeeklyReview, saveWeeklyPlan, setPartnerDailyTaskSharing, the three "Pick an energy type" texts,
  the offline start texts, the sleep reminder text), style.css (.toast), www/ mirrors, tests, DESIGN.md (message pattern)
context (measured on e5b8378; pictures: pair-117.png in the same folder):
  - Every message without Undo is gone after 2.2 s, whatever its length. Of 165 fixed messages 56 are longer than 40 characters and 13 longer than 80.
  - "Not saved: another device changed this too..." (118 characters) was replaced by "Plan saved" after 11 ms, when the conflict was in a weekly review box and the next tap was Save plan.
  - BUG: type in Weekly review, then tap Save plan: leaving the box shows a "Saved" badge, the button moves 44 px down and the tap misses. The plan is not saved and nothing says so.
  - No message at all after Save reflection and after changing the sharing tick. "Pick an energy type" asks for something labelled "Category", and covers the category buttons.
  - Message text is 13 px and stays 13 px when the reader's text is 200%. The message has no role, so a screen reader is not told.
  - A timer started offline shows two stacked boxes, one saying "Provisional only. Excluded from confirmed totals, exports and Undo."
design brief:
  - One message at a time at the bottom, above the bar, never over the control it speaks about. Two kinds: done (quiet, goes away) and not done (amber edge, stays until closed).
  - Words: what happened, then what to do. Plain words, no system terms.
acceptance:
  - [ ] A message stays at least 4 s, and longer with its length (118 characters: at least 8 s). Messages with Undo keep at least today's time. The time stops while it is touched, hovered or focused.
  - [ ] "Not saved" and other failures stay until closed or solved. A later "saved" message does not replace or cover them; two failures are both readable. Close button 44 px, works by keyboard.
  - [ ] Typing in a weekly review box and tapping Save plan once saves both. The button does not move under the finger. Test first, on the real screen.
  - [ ] Save reflection, the sharing tick and every weekly save say so, only after the save was accepted; a failed save says that it failed.
  - [ ] The missing-category message says "category", stands beside the category buttons and does not cover them.
  - [ ] Offline start shows one message in plain words. Its promise matches what the code does, including the case where the server later refuses the start (read accounting docs first).
  - [ ] Text in rem, at least 14 px at normal size; at 200% text and 320 px the whole message is readable. role=status for done, role=alert for not done, each read once.
  - [ ] All existing Undo messages and actions work as before; the list of messages with changed words is in CHANGELOG.md. Captured text in messages is escaped as before.
constraints:
  - Messages only. Do not touch timer, accounting, sync or conflict decisions: only how and how long their result is shown, and its words.
  - No stored data change. Hard Rules 4, 7 and 9 stand. Gate `approved`: held for the owner's merge.
test steps:
  - [ ] Fake-clock tests for times, replace order, pause and close; first-tap test for Save plan; conflict followed by a save
  - [ ] npm test; specs that read toast text (list them); pins and counts; hosted CI
  - [ ] Rendered check at 320, 390, 1280 px and 200% text, with the bottom bar and with a dialog open

### TASK-118 - Settings says truthfully what your partner can see
status: review
owner: Claude (built by the owner's decision, to save Codex); independent review by the other Claude account, with rendered UI QA
source: BQ-118 (owner 2026-12-24: "continue improvements with chronasense like polishing ui wise and speed wise."; proposal, the owner has not confirmed its details yet)
priority: P1 (it is a privacy statement and it is false; smallest of the four, may go first)
depends-on: TASK-107 and TASK-109 (both on main first)
files: index.html (Settings, Accountability Partner card: the sentence and the tick text; setPartnerDailyTaskSharing), household-my-day.js (partner card message),
  www/ mirrors, tests. Read only: storage.js publishSharedAccountability, buildPartnerViewProjectionForPublish, partner-view-model.js, shared-accountability-model.js
context (checked in the publishing code and by reading the partner's copy on the test database; pictures: pair-118.png):
  - Settings says "Only your deep hours today are shared, no task names, no categories" and "Off shares only my top 3 priorities". Both are false.
  - Sharing OFF still sends: today's timeline with activity names, times and categories, including automatically recorded items; deep and waste minutes; the top 3 priorities
    of today and tomorrow; whether tomorrow is planned; name, time zone, time of the last update. The partner page shows the timeline.
  - Sharing ON adds: the full task list (name, time, done; before noon yesterday's list if today is empty), the planning streak and the planned and done counts.
  - My Day tells the partner "only their top 3 priorities", also wrong.
design brief: under the tick, a list "What <partner> can see now" that changes with the tick, one plain line each, then what is not shared. No new switch.
result: branch task-118-true-sharing, built 2026-12-25; see CHANGELOG.md, TEST_REPORT.md and DECISIONS.md #81 (was #80 on its branch). Merged with TASK-123 for release/20261225c-privacy. Gate stays `approved` (privacy, held for the owner).
  Review 2026-12-25 (REVIEW.md, head e078a52): changes required, 4 must-fix and 2 low points. Round 2 answers all six; status `review` again. The owner decided that OFF will also stop activities, times
  and priorities: that is TASK-124, after this task and TASK-123, and not part of it.
acceptance:
  - [x] The list for OFF and for ON names everything the partner receives. A test compares it with the published record, field by field, so a new shared field without a line fails the test.
  - [x] "Not shared" names only things a test proves are absent from the published record.
  - [x] The tick changes the list at once only when the change was accepted; offline or refused shows the real state. Without a partner the card says what would be shared before the invitation is accepted.
  - [x] The My Day partner message for a partner with sharing OFF is true and does not suggest that nothing else is shared.
  - [x] What is sent is byte for byte the same as before, for ON and for OFF.
  - [x] Text at least 12 px in rem, 4.5:1; the tick row at least 44 px; 320, 360, 390, 1280 px and 200% text without sideways scroll in this card; read correctly by keyboard and screen-reader names.
constraints:
  - Words only. No change to what is shared, to the default, to rules or to the server.
  - Open question for the owner, not part of this task: should OFF also stop sending activity names and times? That changes behaviour and needs its own decision and task.
  - Gate `approved`: held for the owner's merge (privacy).
test steps:
  - [x] Two test people on the emulator with real rules: OFF, ON, OFF again; compare the payload with the list; npm test; partner-view and household specs; pins; hosted CI

### TASK-119 - Log past time, Edit and End of day are easy to read and tap, also with large text
status: todo
owner: allocated at dispatch; independent review by the other Claude account, with rendered UI QA
source: BQ-119 (owner 2026-12-24: "continue improvements with chronasense like polishing ui wise and speed wise."; proposal, the owner has not confirmed its details yet)
priority: P3
depends-on: TASK-107 and TASK-109 (both on main first); build after TASK-116 (My Day) and TASK-117 (messages in these dialogs)
files: index.html (CODEMAP: Log past block, Edit entry and End of day dialogs, header and bottom bar markup), style.css, household-my-day.css, brain-dump-ui.js (followEdit, parked), brain-dump.css
  (.bd-heading:focus), www/ mirrors, tests
context (measured on e5b8378; pictures: pair-119.png):
  - Log past time and Edit: 8 to 13 controls under 44 px, 26 to 30 texts under 4.5:1 (lowest 2.2:1), 10 px labels in capitals. At 200% text the End time is cut off.
  - End of day: 14 to 20 small controls, 15 to 16 weak texts. Yesterday's review asks "How did today feel?" and says "Prepare tomorrow (2026-12-25, relative to today)".
  - 200% text: My Day with tools open is 418 px wide on a 390 px screen; closed it is 330 px on a 320 px screen. Causes: logo, bottom bar, "Nudge" button, End time field.
  - Most My Day text is in px, so it does not follow a reader who sets larger text in the browser.
  - Brain Dump, open follow-ups from REVIEW.md "TASK-108 recheck (round 2)", read in the code, not rendered again: focus falls to the page when the other text changes again while focus
    is on "Keep mine" or "Use the other one"; the conflict note pushes the field 134 px down; a focused group heading shows no focus mark; after a click on empty space that heading still swallows `l`.
  - Brain Dump, found by TASK-122: the double-tap guard (brain-dump-ui.js, near line 502) drops a real press at the spot of the last press when the list was redrawn less than 350 ms earlier,
    even if that last press was seconds ago. Reproduced 5 of 5 (D:/ChronaSenseQualificationEvidence/20261225-task122/lost-press-reproduction.spec.js). Nothing is stored wrongly; the person must press again.
design brief: same dialogs, same fields and order. Sentence-case labels, two columns of categories on a phone, DESIGN.md sizes. One main button per dialog.
acceptance:
  - [ ] In the three dialogs: controls at least 44 px, text at least 12 px in rem, contrast at least 4.5:1, a visible label for each field.
  - [ ] All 9 categories, recent activities, project or client, optional details, full analysis and Prepare tomorrow are still there and work as before. What Save stores is identical for the same input.
  - [ ] Save and Cancel are reachable with the phone keyboard open at 320, 360 and 390 px. Exactly one category looks selected (Edit once showed two; find out if that is real first).
  - [ ] A review of a past day names that day and uses normal dates.
  - [ ] No sideways scroll and nothing cut off at 320 and 390 px with 200% text in My Day (tools closed and open), the bottom bar and the three dialogs. My Day text follows a larger browser text size.
  - [ ] A real press in Brain Dump is never dropped because another device changed the list; a true double tap still acts once.
  - [ ] The four Brain Dump follow-ups are fixed or shown to be no longer real, each with a test.
  - [ ] Other tabs look the same as before at normal size (pictures compared).
constraints:
  - Look and wording only. Do not touch stopAndLog, resetTimer, confirmExitFocus, entry fields, categories, defaults, gap or overlap logic (Hard Rules 1 to 4, 8 and 9).
  - Settings stays in TASK-110. Gate `approved`: held for the owner's merge.
test steps:
  - [ ] Save the same past block, edit and reflection before and after, compare the stored records; npm test; dialog, tabs-look, brain-dump and accounting specs; pins; hosted CI
  - [ ] Rendered check at 320, 360, 390, 768, 1280 px and 200% text; SMOKETEST.md items for logging and editing

### TASK-123 - Settings always reach your other devices and your partner, whatever an activity is called
status: review
owner: allocated at dispatch; independent review by the other Claude account
source: BQ-123 (bug found while building TASK-118, cause read in the live code by the Tech Lead; bug fixes are allowed in the freeze; held for the owner's merge)
priority: P1 (privacy: turning sharing OFF can fail to be sent)
depends-on: none for the code; merge order with TASK-118 and TASK-120 (both touch storage.js or the partner card) is decided at release
files: storage.js (pushSettings, syncSettings, syncTemplates, applyRemoteSettings), index.html (setPartnerDailyTaskSharing, getActivityColor and learnWastePattern only if needed), www/, tests, records
context:
  - settings.activityColors and settings.learnedEnergy use activity names as keys. Firebase refuses keys with . # $ / [ ] and update() throws at once. A colour is made for almost every
    name that is shown, so one name such as "Email / admin" or a website name stops ALL settings of that account from being sent: sharing choice, Plan-by deadline, time zone, budgets, templates.
  - pushSettings() has no catch and nobody is told. In setPartnerDailyTaskSharing the throw also skips publishSharedAccountability, so the partner keeps the full list until a reload.
  - Measured on d22adf7 (TASK-118 evidence): 6 s after OFF the partner still had the full list; after a reload not, but the stored choice was still ON.
acceptance:
  - [x] With names containing each of . # $ / [ ] and control characters, an empty key, a very long name and names in other scripts, every settings change reaches the database and a second device, with the same names there.
  - [x] Sharing OFF: the partner's copy loses the full list at once, also when the settings write fails for any other reason. A write that fails is never silent and is sent again later.
  - [x] First sync after the update: devices of one account that drifted apart end in a stated, tested way. A choice of sharing OFF is never turned ON by an old copy; no template, preset or deadline is lost silently.
  - [x] Old and new app versions side by side: neither breaks the other, no loop of writes, colours stay the same for the same name.
  - [x] Same check for every other write that uses a free text as a key (search all update/set calls); list what was found.
result (builder, 2026-12-25; the reviewer decides): Decision 82, CHANGELOG.md, TEST_REPORT.md. Two corrections to the context above, from the code:
  - The Plan-by deadline is not in the settings. It has its own records (planByDeadlineRevisions), was never blocked by a name, and is not touched.
  - Other free-text key: only the partner code. connectPartner writes pairs/<code> with what was typed; "ABC.12" throws and nothing is shown. Reported, not changed.
  For the owner: two devices whose copies from before the update disagree about sharing end with sharing OFF, also when ON was the later wish.
  Merged with TASK-118 for release/20261225c-privacy; round 2 has no independent review yet.
  Round 2 (2026-12-25, after CHANGES REQUIRED): both must-fix and all should-fix points of REVIEW.md, see CHANGELOG.md and Decision 82. For the owner as well: update every device, the Android app
  included. A device on the old version can turn sharing ON again after an OFF, until a device with the new version is opened. An ON pressed without a connection may not hold; the app says so.
  From the TASK-118 review: after an OFF, neither another device nor the server's refresh after a plan change gives the list back (four cases). An OFF made before the update
  counts from the first start of that device with the new version.
constraints:
  - No rules or server change, no live data change, no migration job. Entries, timer and the time record are not touched (Hard Rule 9).
  - Gate `approved`: held for the owner's merge (privacy, sync).
test steps:
  - [x] Failing test first on the emulator with real rules: two devices and a partner; npm test; partner, settings, templates and planning-streak specs; pins; hosted CI (result: CI.txt in the evidence folder)

### TASK-124 - Sharing OFF also stops activities, times and priorities
status: review
owner: Claude (built 2026-12-26, branch task-124-off-sends-less); independent review by the other Claude account, with rendered UI QA
source: BQ-124 (owner 2026-12-25: "yes to all three", to "When task sharing is off, should your partner also stop seeing your activities, times and top priorities?")
priority: P1 (privacy)
depends-on: TASK-118 (sharing text) and TASK-123 (settings sync): build on both approved heads combined
files: storage.js (publishSharedAccountability), index.html (buildPartnerViewProjectionForPublish, PARTNER_SEES and its texts), partner-view-model.js, shared-accountability-model.js,
  household-my-day.js (partner card), www/, tests, CODEMAP.md, DECISIONS.md, records. Read only: functions/src/partner-plan-update.js (it already sends nothing with OFF).
decided by the owner: with OFF the partner no longer receives activity names, their times and categories (also automatically recorded items), or the priorities of today and tomorrow.
not decided, so unchanged: deep and waste minutes as totals, whether tomorrow is planned, name, time zone, time of the last update. Report these to the owner by name before release.
  Integrated 2026-12-28 on branch release-integrated-rest, one release with TASK-111, 114, 121, 124, 129, 130, 131, 133, 135, 137 and 139 (docs/RELEASE_INTEGRATED_REST.md); that merge needs its own review.
acceptance:
  - [x] Failing test first, real rules, read as the partner: with OFF the whole published record holds no activity name, start or end time, category, priority or task id, in any field.
  - [x] ON sends byte for byte the same as before.
  - [x] ON to OFF removes the data from the partner's copy at once; offline, it is removed on reconnect, and the screen says it is not done yet (TASK-118, TASK-123).
  - [x] First start after the update with OFF already chosen cleans the old record without a tap. A missing choice counts as OFF; a new device that does not know the choice yet sends nothing.
  - [x] An older app version on another device of the same person can still send the old form: a new partner app does not show it while the choice is OFF, there is no loop of writes, and
        what remains visible to an old partner app is stated in the report.
  - [x] The partner's page and My Day card have a clear, neutral empty state: "not shared", never "nothing done". No false zero, no broken old viewer.
  - [x] The lists in Settings are true again for OFF and ON; the field-by-field test of TASK-118 stays green with the new lines.
  - [x] The sign-in page says "Your data is private to your Google account. No one else can see it." That is not true with a linked partner: true words, still short.
  - [x] While the partner card is visible it asks the server again about once a minute (S1 of the TASK-118 recheck, 778fe95).
  - [x] 320, 360, 390, 1280 px and 200% text without sideways scroll in the changed cards.
constraints:
  - No rules, server or live data change. The own time record, plans and entries are not touched (Hard Rule 9). No new switch.
  - Gate `approved`: held for the owner's merge (privacy).
test steps:
  - [x] Two people on the emulator with real rules: OFF, ON, OFF, reload, offline, old and new versions; npm test; partner-view, partner-sharing-text and household specs; pins; hosted CI (run in the evidence folder, CI.txt)

### TASK-120 - A full device never loses a press, and a new device loads a large history
status: approved
owner: allocated at dispatch; independent review by the other Claude account
source: BQ-120 (bug found in TASK-115's measurement, reproduced 2026-12-24 on e5b8378 and on main b9aba54; bug fixes are allowed in the freeze; held for merge approval)
priority: P1 (north star 3: never lose logged time)
depends-on: TASK-107, TASK-109
files: accounting-command.js, index.html (accountingCompactionFlags, hydrateAccounting, showAccountingStorageFull, renderTimeAckStatus), www/, tests, records
context: report, runs and harness: D:/ChronaSenseQualificationEvidence/20261224-reliability/DIAGNOSIS.md. Line numbers are those of e5b8378.
  A browser gives the app 5,242,880 characters of local storage. The accounting record holds every entry twice (view and server form), and on a new
  device a third time (the first download, kept in history[0].input.frame). A new device holds 4,190 short entries, 3,530 browser entries or 2,740
  long ones with notes, and fails at 4,250, 3,580 and 2,790. A device in use reached 6,295 short entries with nothing else stored.
  A. Loss: when the record is almost full, a Start or Stop no longer fits beside it and exists only in the open page (capture, accounting-command.js:278).
     After a reload the Stop was gone and the session still ran on the server. The app warns, but every later press goes the same way.
  B. A device whose history jumps past the limit keeps new sessions but sends nothing. They arrived exactly once there was room.
  C. A new device over the limit shows no entries, and stays stuck after a restart.
  Tried without changing the app: 200,000 characters kept free: 3 of 3 sessions kept through a reload and sent later, exact. The switches
  ref-first-hydrate and strip-first-hydrate (both exist, off): 6,000 entries load, and a stuck device recovered and sent its waiting session.
change:
  1. Keep room for presses: a write of the accounting record that would leave less than 200,000 characters free counts as "storage full" (the existing
     path: nothing deleted, the change waits, retried). Captured presses may use that room.
  2. A first download is not stored a second time when the device has no older local time of its own (all source caches empty). Otherwise the full form
     stays as evidence (Decision 44). The rule also cures a device that is already stuck.
  3. One lasting message while the device is full: how many changes wait on this device, that they are not sent yet, and not to clear browser data.
     An early notice when less than 600,000 characters are free. Final words with the ui-design skill.
acceptance:
  - [x] Failing test first: an almost full device, three sessions, a reload after each press: every press is in storage after the reload (today a Stop
        is lost); with room again all three are on the server once, start and end within 1 s.
  - [x] The same with Focus, a break, Away and Undo, with two tabs, offline, and after an account switch (nothing crosses accounts).
        Changed in round 2 by Tech Lead decision (120-2, option a): on a full device a new Focus, break, Away, Switch, Undo, edit or delete is refused in words
        before it is kept, so Start and Stop go on. What ends or records time already spent is kept as before (table in DECISIONS #79).
  - [x] A new device loads 5,800 short entries with nothing else stored and shows all of them; then 80 sessions can be logged at 4,190 entries.
  - [x] A device stuck by the current version (fixture: 5,200 entries, one waiting session) shows all entries after the update and sends the session once.
  - [x] A device with older local time keeps its full evidence, byte for byte.
  - [x] When the 200,000 are used up too, the page-held path of Decision 45 still works, and the message says so.
  - [x] The full-device message is there after a reload, on phone width and at 200% text, and disappears when nothing waits.
  - [ ] The previous version still opens a record written by this one. npm test, SMOKETEST.md, a DECISIONS entry, pins, version tokens, www/ mirror, CI 16/16.
        (open: SMOKETEST.md by hand; the rest is done, CI in the evidence folder)
  proof: tests/full-storage.spec.js (first two points), full-storage-history.spec.js (next three, and the previous version), full-storage-message.spec.js (page-held and message),
    TEST_REPORT.md and DECISIONS #79. The owner's look at the pictures is open.
round 2: review c5d6ed8 (CHANGES REQUIRED, core sound), 120-1 to 120-5 done, also the unsteady test and nits 2 and 5. Nits 1, 3, 4 and 6: nothing changed; 1, 3 and 6 are known limits
  in DECISIONS #79, 4 (the page-held message at 320 px and 200% text needs scrolling) stays as it is.
combined with TASK-115 (live, main 50cf576) on 2026-12-25, one token 20261225-speed-storage; its review's two should-fix points are done here too. For the independent recheck of the whole.
round 4: review 3d75118 (CHANGES REQUIRED), 120-10, 120-11, 120-12 and nits 2 to 5 done, nit 1 written down (DECISIONS #79, decision 5 and limits 11 to 16). For the independent recheck.
merge: live main 6ae42cb (TASK-116) merged in as 9e1fa4a on 2026-12-25; the last own commit before it is bc58078. New checks: tests/full-storage-morning.spec.js.
round 5: review e3e5fd3 and e7ff4d5 (CHANGES REQUIRED), 120-13 and "Keep server version" done here (DECISIONS #79, decision 6, limits 12, 15 and 17); 120-14, the way back, is a build of its own on branch way-back-task-120
  (docs/RELEASE_TASK_120_STORAGE.md, "How to go back"). Then the privacy release e83c715 merged in. For the independent recheck.
constraints: red zone (accounting record, never lose time). No entry, rules or sync format change. Nothing on the device is deleted without a verified copy.
  This does not raise the limit of a device in use: that is TASK-055 step B2 (one stored copy), needed on main before mid-February 2027. TASK-055's step B1
  adds no entries, because the spare copy is already removed when storage is full. Gate `approved`, held for the owner.

### TASK-121 - The app opens without a network, also long after the last visit
status: review
owner: allocated at dispatch; independent review by the other Claude account
source: BQ-121 (bug found in TASK-115's measurement, reproduced 2026-12-24; bug fixes are allowed in the freeze; held for merge approval)
priority: P2
depends-on: TASK-107, TASK-109; goes live only after the time release TASK-120/127/128 (review M1)
files: sw.js, index.html (worker messages, font sheet link), www/, tests, records
release candidate: branch release-offline-opening = 550cad7 + 75bb214 (timer tests) + 2acf798 (review) + the time release 7559387 (TASK-120, 127, 128 and the privacy release; app files as in e6e898c). Live after the time release. Held for the owner. Way back: branch way-back-offline-opening = the time release with this sw.js switched off.
  The font link of TASK-121 in index.html (`media="print" onload="this.media='all'"`), root and www/, was kept in that merge. offline-opening.test.js fails without it.
context: report, runs and trial worker: D:/ChronaSenseQualificationEvidence/20261224-reliability/DIAGNOSIS.md. Line numbers are those of e5b8378.
  sw.js answers only sound files (sw.js:111). Everything else depends on the browser cache, which GitHub Pages limits to 10 minutes. With no network the
  app does not open 11 minutes, 1 hour or 1 day after the last visit. On a network that never answers it stays blank. Once open, time is safe: a
  running timer and sessions stopped and started offline arrived once and exact. An older offline copy was removed on Jul 8 (bdb479c) because it was stale.
  The trial worker opened the app after 11 minutes and 1 day in 0.7 s with no network, and in 35 s on a network that never answers (30 s of that is
  Firebase asking about the sign-in; not part of this task). Android app, by its code: opens with no network, but the font sheet (index.html:154) can
  block it on a network that never answers.
change:
  1. Network first, as today. Only when opening the page fails, or gets no answer in 4 seconds, the worker opens the last complete set of app files.
  2. After a complete online start the page names the files it used, with the Firebase scripts and the font sheet. The worker stores them as a new set and
     makes it current only when every file is there. One set per version, never mixed. A page that came from the network is not touched by the worker.
  3. The font sheet no longer blocks the page.
  4. An off switch: a released sw.js with one constant changed deletes all sets and returns to today's behaviour.
  Integrated 2026-12-28 on branch release-integrated-rest, one release with TASK-111, 114, 121, 124, 129, 130, 131, 133, 135, 137 and 139 (docs/RELEASE_INTEGRATED_REST.md); that merge needs its own review.
acceptance:
  - [ ] Failing test first, real sw.js and header max-age=600: a repeat visit after 11 minutes, 1 hour and 1 day, and after a browser restart, opens in at
        most 3 s with no network and at most 36 s on a network that never answers, with all stored entries and the running timer.
  - [ ] Online, the newest version always opens: after a release the first normal reload shows it. Requests and time of an online start as before (within 5%).
  - [ ] A release between two visits, a download cut in the middle, and two tabs with different versions: offline opens one complete set, never a mix.
  - [ ] Start online, close, open offline, stop, start, close, open offline, go online, stop: every session once, start and end within 1 s.
  - [ ] Signed out and offline shows the sign-in screen with an honest line, and no other account's data. Sounds and notifications work as before.
  - [ ] The off switch is tested. Only the current set and one being stored exist. Nothing is added to local storage.
  - [ ] npm test, SMOKETEST.md, a DECISIONS entry (why an offline copy returns), pins, version tokens, www/ mirror, CI 16/16. The worker's effect
        inside the Android app is checked, or it is off there.
constraints: vanilla JS, no build step, no library. Only app files are stored, never answers from the database or the sign-in service. Restore order (Hard
  Rule 8) and the heartbeat are not touched. Correct CLAUDE.md's outdated note about `swCode`. Gate `approved`, held for the owner.

### TASK-127 - Without a network, a check-in or the "Timer was running" question never blocks Start and Stop
status: approved
owner: allocated at dispatch; independent review by the other Claude account
source: bug found by TASK-121's builder and confirmed on live 6ae42cb by its reviewer, 2026-12-25 (bug fixes are allowed in the freeze; held for merge approval)
priority: P1 (the moment of a Stop is lost and too much time is logged)
depends-on: TASK-120 (same code; built on its branch); TASK-121 may not go live before this
files: index.html (doPing, ordinaryCaptureAllowed, handleRecovery), accounting-command.js only if needed, www/, tests, records
context: REVIEW.md at 3d1ce673 (branch review/task-121), M1 and "Check-in fault"; evidence D:/ChronaSenseQualificationEvidence/20261225-task121-review/.
  1. A 30-minute check-in that comes due offline is queued; every Start and Stop is then refused until the server answers. A Stop at 31 min was logged as 51.
  2. Opened offline more than 2 min after closing with a running timer, "Timer was running" cannot be closed by "Yes" or "No". "Yes" then "No" leaves the account blocked online too.
acceptance:
  - [ ] Failing tests first, with real clicks, for both faults, in an open tab and after close and reopen.
  - [ ] Offline, or on a network that never answers: Stop and Start are taken at once with the exact moment, kept over a reload, and arrive once each when online.
  - [ ] "Yes" and "No" both close the question offline, in either order and pressed twice; nothing stays blocked online; the entry is right.
  - [ ] The check-in reminder still comes, without repeating every second; doPing's device guard and the exactly-once rules are kept; two devices; a full device (TASK-120).
  - [ ] Online behaviour unchanged. Devices already stuck from the old version get free without losing anything.
  - [ ] npm test, CI 16/16, DECISIONS entry, pins, token, www/ mirror.
constraints: Hard Rules 4, 6, 7, 8, 9. Do not merely loosen ordinaryCaptureAllowed (tried: the device stays unconfirmed). Gate `approved`, held for the owner.

### TASK-128 - Time started after another device ended the session or the Focus is never lost
status: approved
owner: allocated at dispatch; independent review by the other Claude account
source: faults found in TASK-120's rounds 4 and 5, the same on live 6ae42cb, 2026-12-25 (bug fixes are allowed in the freeze; held for merge approval)
priority: P1 (Hard Rule 9: logged time is lost)
depends-on: TASK-120 and TASK-127 (same code; build on TASK-127's approved head)
context: REVIEW.md at 2b28944a (branch review/task-120), 120-15 and point 7; evidence D:/ChronaSenseQualificationEvidence/20261225-task120-recheck5/.
  1. Phone offline or full: stop "Work", start "Next". The PC stops "Work". When the phone sends again, "Next" still running is dropped: "time not known", only "Archive".
  2. Focus taken over and ended on another device: the first device refuses every new Start, "Keep server version" does not settle it, and a session started after it is never sent and not offered.
acceptance:
  - [x] Failing tests first with two devices, for 1 and 2. A running session goes on with its true start, or is offered with its known start; nothing is dropped silently.
  - [x] The device takes new time in every case; nothing doubled; devices already stuck get free. Decisions 49 and 50 are kept, or a change of them is written down first.
  - [x] npm test, CI 16/16, DECISIONS, pins, tokens, www/ mirror, and a way back that knows the new data.
constraints: stop and report if a stored format, database rules or the server must change. Gate `approved`, held for the owner.

**Why the time is dropped, and the rule (written before building, 2026-12-26)**
- *Fault 1.* A press waits behind the one before it. When that one is overtaken by another device, everything behind it is put aside unseen
  (accounting-command.js `drainLocked`, "held-predecessor"; timer-command.js, "predecessor-not-applied"). A Stop put aside carries its own entry and is
  offered. A Start carries no end, so the list says "time not known" and offers nothing.
- *Fault 2.* `classify()` returns nothing for Focus (#49 leaves Focus as it was before M2). The end of the Focus then stays the first in line for good, and
  nothing behind it is sent. "Keep server version" compares the timer with the one at the press; another device changed it, so it can never finish.
- *What #49 and #50 protect.* A press is never sent again on a basis that is gone, confirmed time is never changed or doubled, nothing is given up
  without a verified copy, and what is not certain is kept and shown. A clock that ran backwards never moves confirmed time.
- *Rule 1.* A Start behind such a press goes on with its true start only when the server proves that it takes nothing from anybody: never sent, no session,
  Away, break or Focus on the server, and no logged time after its start. Only the comparison basis moves, as in the existing rebase.
- *Rule 2.* Otherwise it is kept for review as before, now with its known start, and as its end the Stop, or the moment it was put aside. Only what
  no other session covers is offered. An Away or break that is on elsewhere counts as covered, so its minutes cannot be logged twice.
- *Behind an Away or a break (added 2026-12-26).* The same two rules. The end that the other device gave it is taken over with that Start.
- *Release.* TASK-120, 127 and 128 are one release. The one build to go back to, for the data of all three: `way-back-task-128` (the app files of `way-back-task-127`, web tree 30e7efd0; steps in docs/RELEASE_TASK_120_STORAGE.md).
- *Rule 3.* A Focus command that another device overtook is kept for review like every other timer command (#49 "Held"), and no longer blocks.
- *Round 2 (review b65f37be, 128-1 to 128-6).* Work after a break, and every other press or automatic step that ends one thing and begins another, follows rules 1 and 2 as well (DECISIONS #85, 9). Round 3 (review 381b01ee, R2-1): only what a person pressed goes on. Status `review`.
- *#49 and #50.* Kept, not reversed. Rule 3 narrows one sentence of #49 (Focus keeps its previous recovery): that recovery stays wherever it can finish, that is
  while the timer is unchanged. No stored format, database rule or server change is needed.

### TASK-129 - A carried task whose day is changed in the plan form never makes the server refuse the whole account
status: approved
owner: Claude (implementer, branch task-111-114-planning); independent review by the other Claude account
source: bug found in the TASK-111 review, 914555c8, on live too, 2026-12-26 (bug fixes are allowed in the freeze; held for merge approval)
priority: P1 (ChatGPT can then read no plan of that account)
depends-on: TASK-111 (same code)
context: carry a task from Unfinished, then change its day in the plan's own form: functions/src/plan-read.js:98 answers CONFLICT for the whole account. Evidence D:/ChronaSenseQualificationEvidence/20261226-task111-review/.
  Built 2026-12-26 (Claude): cause, fix, what happens to plans already stored wrongly and a proposal for the server are in DECISIONS.md section 86; plain words in docs/RELEASE_TASK_111_114_PLANNING.md.
  Review round 1 (5d84b0b): changes required (two must-fix); answered the same day, see CHANGELOG.md.
  Review round 2 (7e99936b): approved at 7d81a52; limit 13 of decision 86 ships as it is. Its four should-fixes are closed after that, see CHANGELOG.md round 5: plan-authority.js, one line, needs a short recheck with race.mjs.
  Integrated 2026-12-28 on the release with sharing OFF (68c02915), branch release-planning, reviewed (9a77c9f1); then on branch release-integrated-rest (docs/RELEASE_INTEGRATED_REST.md), which needs its own review.
acceptance:
  - [x] Failing test first with the real function code. After the change the server reads the plan, and the task is in the chosen day once, on both devices.
  - [x] It is written down what happens to accounts already in this state, and how they get free.
  - [ ] npm test, pins, CI 16/16. (npm test and pins: TEST_REPORT.md. CI runs on the head that holds this entry; its result is in the evidence folder, r5/CI.txt.)
constraints: fix on the app side. If a function change is needed, stop and report: a Functions deploy needs its own owner approval. Gate `approved`, held for the owner.

### TASK-133 - A phone with old unresolved entries always shows what the PC saved
status: review
owner: claude (builder); independent review by the other Claude account
source: hosted run red once in tests/legacy-second-device-sync.spec.js:283, 2026-12-27; live main 6ae42cb2 has the fault too
priority: P1 (the phone shows old data and records no scheduled block until the person decides)
depends-on: the storage release (TASK-120, 127, 128): built on its head 75593875
files: accounting-command.js, storage.js, index.html, www/ copies; accounting-stuck-refresh.test.js, tests/legacy-phone-stuck-read.spec.js, tests/legacy-second-device-sync.spec.js
context: DECISIONS #89; REVIEW.md "TASK-133"; evidence D:/ChronaSenseQualificationEvidence/20261228-task133/ (round2/ for the second round).
  Integrated 2026-12-28 on branch release-integrated-rest, one release with TASK-111, 114, 121, 124, 129, 130, 131, 133, 135, 137 and 139 (docs/RELEASE_INTEGRATED_REST.md); that merge needs its own review.
acceptance:
  - [x] The order is forced; red on the old versions, green now; the original case does not depend on chance.
  - [x] Review M1, S1, S2 and N4, each red first.
  - [x] Nothing lost, doubled or invented in random histories; a refresh with time of this device, or that depends on a change, still waits; stuck phones get free at the first opening.
  - [ ] Second review; hosted run green (see TEST_REPORT.md).
constraints: no stored format, rules or server change. Gate `approved`, held for the owner.

### TASK-135 - Stop, Start and logging work, or lose no minute, while old entries wait for a decision
status: review
owner: claude
source: found 2026-12-28 by the second review of TASK-133 (f6333bdf, histories 23307 and 23301, and an own case online without a second device)
priority: P1
depends-on: none (trace first); builds on TASK-133 (928737fc)
files: index.html and www/index.html; tests/stop-while-old-entries-wait.spec.js

context:
  While old unresolved entries wait for the owner's decision, Stop is refused ("Changing time waits for your retained accounting operation"). Online with one device: Stop at 10 refused, after the decision Stop at 20 logs 0-20, 10 minutes too many. With another device (23307): minutes 24-26 are neither logged nor offered. The same on 75593875; not yet compared with live.

  Integrated 2026-12-28 on branch release-integrated-rest, one release with TASK-111, 114, 121, 124, 129, 130, 131, 133, 135, 137 and 139 (docs/RELEASE_INTEGRATED_REST.md); that merge needs its own review.
acceptance:
  - [x] cause and extent known, compared with live 6ae42cb2 and every waiting release
  - [x] a refused or waiting Stop never loses, doubles or invents minutes: the moment of the press is kept or offered after the decision, also after a reload
  - [x] forced cases red on 928737fc and green after; the TASK-133 and accounting suites stay green

constraints: Hard Rule 9. The old entries stay untouched until the owner decides. No wider redesign. Gate `approved`, held for the owner. Independent review.
result: DECISIONS #90; TEST_REPORT.md. Live and every waiting release have the same fault.

### TASK-130 - A weekly text saved after a device with a fast clock is never replaced by the older text
status: review
owner: claude
source: found 2026-12-27 by the TASK-121 builder while tracing hosted run 52156711220 (storage durability scope); live main 6ae42cb2 has it too
priority: P2
depends-on: the offline opening release (TASK-121) live or its head final; same functions in index.html as nothing else in the queue
files: index.html and www/index.html (saveWeeklyReview, saveWeeklyPlan; CODEMAP: weekly review), tests/week-names.spec.js

context:
  Device B's clock is ahead and it saves a weekly text. Device A then empties or changes it; A's save carries A's own, earlier time. B ignores it and writes its old text back with its next save of that week. The review and the plan are both affected.
  Failing test, 4 cases, app unchanged: branch task-113-save-behind-fast-clock 39d4263f. Trial of the smallest fix: D:/ChronaSenseQualificationEvidence/20261227-week-names/trial-fix.diff (a save time later than the record it replaces, as settings do); 66 of 66 with it.

  Integrated 2026-12-28 on branch release-integrated-rest, one release with TASK-111, 114, 121, 124, 129, 130, 131, 133, 135, 137 and 139 (docs/RELEASE_INTEGRATED_REST.md); that merge needs its own review.
acceptance:
  - [ ] the 4 cases of 39d4263f pass; the whole week-names spec passes
  - [ ] a clock far ahead (a day, a year) does not make later saves on any device fail or be ignored; the server rules accept the time
  - [ ] a text newer on the server than the one on the screen is still held with the message (DECISIONS #78)
  - [ ] a device on the older version still takes the new text

constraints: do not merge 39d4263f without the fix. New version token, pins, count. Gate `approved`, held for the owner. Independent review.

### TASK-131 - A press on "Save plan" or "Save review" is never missed because the page moved
status: review
owner: claude
source: found 2026-12-27 by the independent review of TASK-121 (REVIEW.md on review/task-121, e2b9ed96, should-fix 3); live main 6ae42cb2 has it too
priority: P2
depends-on: same release as TASK-130 (same form in index.html)
files: index.html and www/index.html (weekly review and plan form; CODEMAP: weekly review), tests/week-names.spec.js

context:
  With no saved week yet and the page scrolled to its end: type a plan, type in a review box, press "Save plan" straight away. Leaving the box makes the page shorter, the button moves 43 px away under the press, and no click arrives. Nothing is saved, no message shows, and a reload loses the text. It happened every time, on live and on the release. An older "Saved" label can still be on screen then.
  Evidence: D:/ChronaSenseQualificationEvidence/20261227-task121-integration-review/ (week-names-person.spec.js and its logs).

  Integrated 2026-12-28 on branch release-integrated-rest, one release with TASK-111, 114, 121, 124, 129, 130, 131, 133, 135, 137 and 139 (docs/RELEASE_INTEGRATED_REST.md); that merge needs its own review.
acceptance:
  - [ ] the repro above saves the plan, on phone and PC widths and with 200% text; the same for "Save review"
  - [ ] a press while the page still scrolls smoothly is not missed without the person seeing it
  - [ ] an older "Saved" label never stands beside text that is not saved
  - [ ] a text newer on the server is still held with the message (DECISIONS #78)

constraints: smallest change; no redesign. Gate `approved`, held for the owner. Independent review.

### TASK-139 - After Tab the notice at the bottom never covers the Capture field
status: review
owner: claude
source: TASK-126 item 1; hosted red again 2026-12-28 (run 52302709101, focus-my-day-controls.spec.js:350, 13 px)
priority: P3
depends-on: none; the same on live 6ae42cb2
files: index.html (the move that keeps the focused control clear of the notice), tests/focus-my-day-controls.spec.js

context:
  The browser's smooth scroll undoes the app's own move, so the notice covers the field by 13 px until something moves.

  Integrated 2026-12-28 on branch release-integrated-rest, one release with TASK-111, 114, 121, 124, 129, 130, 131, 133, 135, 137 and 139 (docs/RELEASE_INTEGRATED_REST.md); that merge needs its own review.
acceptance:
  - [x] forced order red before, green after, phone and desktop width, also with reduced motion
  - [x] someone who scrolled on is not pulled back; a tap does not move the page

constraints: no softer test, nothing on the known-failures list. Gate `approved`, held for the owner. Independent review.

### TASK-137 - After leaving a Focus session of a Learning Plan the menu is always there again (trace first)
status: review
owner: Claude (branch task-137-menu-after-focus); independent review by another account
source: found 2026-12-28 by the review of the planning integration (64eb4cc3): learning-plan-ui.spec.js:1619 red 12 of 12 on the PC on 99c24578 and 27143b97, green hosted
priority: P2
depends-on: none
files: tests/learning-plan-ui.spec.js (the helper openLearningPlans); no app file
context: test fault, not an app fault. Exit closes the Focus screen when the server has confirmed it (22 to 89 ms with the test server). The helper looked once, inside that time, saw no menu, and then waited for "More", which does not exist at desktop width. Recording traces slows each step enough to hide it.
  Seen, not changed (corrected after the review, cd30dfbe): when the server does not answer, one Exit leaves the Focus screen open and its clock counting. A message at the bottom says at once "Saving… Saved on this device — awaiting sync … Focus ended". A second Exit, or a request that fails, closes the screen; Hide works.
  Live 6ae42cb2 is different: there the message says "Saving… Confirmed Focus — restored from authoritative accounting." and a second Exit is refused. A session of at least a minute is logged once; a shorter one is not logged, which is meant.
  Integrated 2026-12-28 on branch release-integrated-rest, one release with TASK-111, 114, 121, 124, 129, 130, 131, 133, 135, 137 and 139 (docs/RELEASE_INTEGRATED_REST.md); that merge needs its own review.
acceptance:
  - [x] cause proven by forcing it, compared with live 6ae42cb2
  - [ ] the same result here and hosted (no hosted run of this branch yet)
  - [x] test corrected without checking less: red when the Focus screen never closes
constraints: Hard Rule 4 (_stopHeartbeat on every exit). Gate `approved`, held for the owner. Independent review.

### TASK-143 - "Timer was running" is not asked when Stop was pressed before it opened
status: todo
owner: not assigned; independent review by another account
source: found 2026-12-28 by the review of the integrated release (fd9e2e28 on review/integrated-rest). f76735f4 has it too
priority: P2
depends-on: none
files: index.html (the recovery question: `setTimeout(() => showRecoveryModal(recovery), 600)` and `showRecoveryModal`), www/index.html, tests
context: the app decides while loading that the question is needed, and opens it 0.6 s later without looking again. If Stop was pressed in between, the question is about a session that has ended. "No, it was accidental" says "Timer resumed", but the Stop counts. Offline, "Yes, I closed it" does nothing and the question stays. No time is lost: 8 of 8 tries saved the session once, with the right time.
acceptance:
  - [ ] forced (Stop within 0.6 s after loading), online and offline: red before, green after
  - [ ] after such a Stop the question does not open, and the session is saved once with the time of the press
  - [ ] without a Stop the question comes as before, and both answers work as before
  - [ ] no message says that the timer goes on when it does not
constraints: Hard Rules 4, 6, 8 and 9: the crash check stays where it is and runs once. Gate `approved`, held for the owner.
test steps: open the app with a running session that was closed more than 2 minutes ago, press Stop at once, with and without internet; then the accounting suite and npm test.

### TASK-140 - Stop pressed in two tabs in the same instant never locks the device
status: review
owner: claude
source: found in TASK-135 round 2 (2026-12-28); two older faults added by the reviewer of f76735f4 (8d32934d)
priority: P1 (rare, but offline it is permanent)
depends-on: TASK-135 (same code area)
files: index.html, accounting-command.js, timer-command.js, www mirrors, tests

acceptance:
  - [ ] cause traced; forced order red before and green after, online and offline, 0/2/5 ms, also with a reload
  - [ ] one Stop is kept and sent once; the session is logged once with the first press's time
  - [ ] a device that an older version locked works again
  - [ ] "Take over" while the PC's Stop, switch or quick save is still being read never locks the phone
  - [ ] a Stop ends only the session that the screen showed; nothing is logged under a wrong name; the phone says what still runs

constraints: Hard Rules 4, 7 and 9. Gate `approved`, held for the owner. Independent review. Emulator and made-up data only.
result: DECISIONS #92 and #93; TEST_REPORT.md.

### TASK-141 - A device that has not loaded the entries never sends the partner a total of 0
status: review
owner: claude (builder); review by another account
source: review of release-planning 7c0f5225 (9a77c9f1) and the builder's forced case, 2026-12-28; the same on live 6ae42cb2
priority: P2 (only the partner's copy is wrong; logged time is not affected)
depends-on: release-planning 7c0f5225
files: storage.js (publishSharedAccountability, sendSharedDay, publishPublicStats), index.html (hydrateAccounting, markAccountingConfirmedSync), www mirror, tests

context:
  publishSharedAccountability() waits for the sharing choice, not for the entries. A new device writes 75 -> 0 -> 75 for
  0.1-0.7 s (10 of 10, sharing ON and OFF). Closed in that window, 0 stays until a device with the entries sends again.
  With sharing ON the timeline shrinks too. From the code only: an older stored copy could send an older, lower total.
  Evidence: D:/ChronaSenseQualificationEvidence/20261228-partner-text-376/

acceptance:
  - [ ] no totals or timeline are sent before this session has the entries from the server; the stored right total stays
  - [ ] the older-stored-copy case is forced and answered, and fixed if real
  - [ ] a truly empty day still sends 0; a deleted entry still lowers the total; offline use and a later reconnect still send
  - [ ] turning sharing OFF is never delayed by this wait: the shared day is removed as fast as before
  - [ ] forced tests red before, green after, sharing ON and OFF

also open, no cause known: in 2 runs of about 100 the page stayed on "Sign in to plan" (30 s) or "Loading your plan..."
  (2 min). Test setup or app: not proven. Keep the page state if it is seen again.

constraints: Hard Rule 9; the leak fix sendSharedDay() keeps its guarantees. Gate `approved`, held. Independent review.

### TASK-142 - After a reload the next automatic Focus round keeps the chosen length
status: review
owner: claude (builder); review by another account
source: found while tracing accounting-staged-effects on test-clock-and-races 83707cd0, 2026-12-28 (16 of 16 traced runs)
priority: P3 (logged time was right in all runs)
depends-on: test-clock-and-races 83707cd0
files: focus-mode.js, learning-ui.js, www mirrors, tests

context:
  After a reload during a break, the automatic next round lasts 25 minutes instead of the chosen length: the length is
  read from the form field, which is back at its default. Live 6ae42cb2 reads the same field; run there: 8 of 9 forced cases red.

acceptance:
  - [x] shown on live 6ae42cb2 (8 of 9 forced cases red)
  - [x] after a reload in Focus or in a break, next round and break keep the chosen lengths (the app has no long break)
  - [x] a length the person changes afterwards wins; without a stored length the default stays
  - [x] forced tests red before, green after; logged time unchanged

constraints: Hard Rules 4, 6, 8 and 9. No redesign. Gate `approved`, held for the owner. Independent review.

### TASK-144 - "Take over" writes the right start of the session after a quick save and a switch on the other device
status: todo
owner: not assigned; independent review by another account
source: note N1 of the review of TASK-140 (REVIEW.md on review/task-140, 2026-12-29). 6ae42cb2 and f76735f4 do the same
priority: P3 (the logged minutes were right in all runs)
depends-on: none
files: index.html (where a confirmed timer of the other device becomes the screen: `trackingStartedAt || base.trackingStartedAt`; `takeOverActiveTimer`), www/index.html, tests

context: after a quick save and then a switch on the PC, the phone keeps the start of the session before (0 instead of 31). "Take over" on the phone then writes that start to the server as `trackingStartedAt`.

acceptance:
  - [ ] forced: quick save at 20, switch at 31, take over at 45: red before, `trackingStartedAt` is 31 after
  - [ ] a quick save without a switch keeps the start of the session
  - [ ] logged minutes and the question "Timer was running" are unchanged

constraints: Hard Rules 7, 8 and 9. Gate `approved`, held for the owner. Independent review.

### TASK-145 - A Focus round that ends without a connection goes on to its break, also when the app was opened from its stored copy
status: todo
owner: not assigned; independent review by another account
source: found 2026-12-29 by tests/small-fixes-release.spec.js; live 55006e1b does exactly the same (one run each)
priority: P3 (no time was lost: the round was logged with its exact 12 minutes once online)
depends-on: none
files: focus-mode.js (`tickFocusProducer`, `restoreFocusProducer`), index.html, www mirrors, tests

context: Focus was started and confirmed, the app closed and opened again without a connection. `_focusProducer` is empty then, so nothing ends the round: the clock stands at 0:00, without a word, until the connection is back. A round whose start still waits on the device does go on.

acceptance:
  - [ ] shown first what happens over several rounds without a connection, and whether any time is missing afterwards
  - [ ] the round ends at its own time and the break follows, or the screen says plainly what it waits for
  - [ ] each round is logged once with its own time after the connection is back, also when another device had ended that Focus

constraints: Hard Rules 4, 6, 8 and 9. Gate `approved`, held for the owner. Independent review.

### TASK-146 - Three more pairs in two tabs in the same instant never lock the device
status: todo
owner: not assigned; independent review by another account
source: review of the small fixes release (ad1cc406 on review/release-small-fixes, should-fix 2), 2026-12-29. 55006e1b does the same, each compared
priority: P3 (rare; no minute was lost, "Keep server version" freed the device in all three)
depends-on: TASK-140
files: timer-command.js (`classifyStale`), index.html, www mirrors, tests/two-tabs-same-instant.spec.js

context: pressed or logged in the same instant in two tabs, online: (a) Undo of a quick save and a check-in; (b) a quick save and an automatic block of PC time; (c) a check-in and an automatic block. The app then refuses every press until "Keep server version". The rule for a quick save and a check-in (`block-already-renewed`) does not cover these: an automatic block carries time, and an Undo moves the unlogged start back.

acceptance:
  - [ ] each pair forced in both orders, online and offline: red before, green after
  - [ ] every minute is logged once or offered; an automatic block is never dropped without a word
  - [ ] a device that an older version locked this way works again

constraints: Hard Rules 7 and 9. Never settle something that carries time without proof. Gate `approved`, held for the owner. Independent review.

### TASK-147 - The partner's name shows in Settings also before anything was logged
status: todo
owner: not assigned; independent review by another account
source: found 2026-12-29 with the red case of hosted run 52498832710; 55006e1b does exactly the same (compared)
priority: P3 (only a name in one place; nothing wrong is shared)
depends-on: none
files: index.html (`renderPartnerSettings`), www/index.html, tests

context: an account that never logged anything sends the partner its shared day but not the small older record (`/public`), because that one goes only with a change of the entries. In Settings the partner then reads "Partner" as the name at "Accountability Partner", until the first entry. Every other place shows the right name: it falls back to the name in the shared day, as `renderPartnerSees` does.

acceptance:
  - [ ] an account without entries, linked: Settings shows the partner's name; red before, green after
  - [ ] with neither record there it still says "Partner"

constraints: no change of what is stored or shared. Gate `approved`, held for the owner. Independent review.

### TASK-152 - Get the learning release ready (prepare only)
status: approved
owner: claude (at the owner's request); independent walk-through by Codex
source: owner-direct (passed on by the Orchestrator, thread 8544d97b-3751-4e3d-a478-b73763621991; the owner's own messages read there)
priority: P1
depends-on: none
context: 2026-12-31, the same two messages of the owner as TASK-151. Details: D:/ChronaSenseResearch/20261231-start-link/BRIEF.md, job 2
files: docs/LEARNING_RELEASE_RUNBOOK.md, TASKS.md, DECISIONS.md (#96), the Worker's src/index.js and tests; outside the repository D:/ChronaSenseResearch/20261231-start-link/OWNER-STEPS.md

added 2026-12-31: the owner's own yes ("Yes to all.", chat "My Day quick Focus controls") to offering the learning permission when Claude connects. Prepared only; switching it on needs a separate yes.

goal: one short, tested list the owner can follow in one sitting, so that afterwards the Orchestrator can add a Learning Plan, a session and its task.
scope: read, check and write only.
acceptance:
  - [x] what is live compared with main, in plain words, also for the second user and the partner's card
  - [x] the runbook matches current main; everything testable without production is tested
  - [x] the tools of the connector cover the whole flow, or what is missing is named
  - [x] OWNER-STEPS.md exists; an agent that did not write them has walked through both
constraints: no deploy, no rules or live-data change, no gcloud, wrangler or firebase command that writes; no secrets read.
stop and ask: the release would change something the owner has not decided, or a step cannot be undone.
checked: Worker 146 of 146 (an old connection without the new permission keeps every tool and its refresh), Function 425 of 425 on c7a203eb (unchanged), both Worker variants compile. Not checked: what today's Claude asks for; the live Function revision.
added 2027-01-01: the owner's own yes ("yes, to all", Orchestrator chat) to preparing two library updates before learning is switched on. Worker: `@modelcontextprotocol/server` 2.2.0 to 2.3.0, `zod` 4.6.5 to 4.6.6, and at most 4,096 input elements in one call. The largest allowed plan change (made-up data: 300 steps in 300 existing lessons) has 2,405 and is saved. Worker 149 of 149, all three variants compile. `main` d7767d0a merged in. Prepared only. Codex review: 02b3584d APPROVED (2027-01-01); its three small corrections to words and a test fixture are made after it.
reviewed: Codex, three rounds. Permission change approved on a8da199f; its last small findings (wording of one refusal, two runbook lines) are corrected after that, with a test. Nothing is deployed; the release needs the owner's own yes.

### TASK-150 - My Day: press a task to edit it, with a visible Regular / Learn / SOP choice
status: done
owner: claude (at the owner's request); independent review by Codex
source: owner-direct (passed on by the Orchestrator, thread 8544d97b-3751-4e3d-a478-b73763621991; the owner's own messages read there)
priority: P1
depends-on: TASK-148 (same files; must be on main first)
context: 2026-12-31, the owner's messages a1578d8f-c48d-4a19-89ba-ac1791647f74 ("now for the regular/learn/follow an sop i want this to be visible but i dont want it to be lingering after i press it. i dont want to oversaturate the app") and 667f0699-2199-477e-be4a-0722dbd41789 ("so the tasks here should be clickable, i dont want to scroll and look for that timeline and tracking"). Details: D:/ChronaSenseResearch/20261231-activity-choice/BRIEF.md
files: household-my-day.js/.css, planning-continuity-ui.js, learning-ui.js, www mirrors, tests, CODEMAP.md, ci.yml pins and count

added 2026-12-31, the owner's own yes ("Yes to all."): hide the top Focus button when "Do first" has one.

goal: the owner changes a planned task with one press on it in My Day; the choice is seen when adding a task, picked once, and gone.
scope: the task rows in My priorities and the add and edit task form, nothing else.
acceptance:
  - [x] one press on a task's name opens its edit form there, on phone and PC, by touch, mouse and keyboard, idle and while a task runs; the circle and start/stop do only what they do now
  - [x] Regular, Learn, SOP is one small row under the task name, Regular chosen; after a press it closes to one small label and the one picker it needs; it replaces the Activity menu
  - [x] with no Learning Plan or SOP it says so in one line and offers the way to add one; typed text is kept
  - [x] editing the running task changes no tracked time; tasks save exactly as now
  - [x] 360 px, PC, 200% text and screen reader names checked on rendered screens; tests; npm test; reviewed
constraints: no new screen, setting, card or text on My Day. No change to saved data, sync, timer, Focus, rules, functions or server. Gate `approved`, held: no merge or release without the owner's yes for it.
stop and ask: saved tasks, sessions, SOP links or tracked time could be lost or changed, or it needs more than the rows and the form.
review: Codex, independent, nine rounds; round 9 APPROVED d7767d0a (app code 7b3a06d1).
released 2027-01-01 (d7767d0a) on the owner's own yes ("yes, to all", Orchestrator chat); hosted run 53117037085 green, 16 of 16, attempt 2, before it; 125 of 125 live files match.

### TASK-160 - Send the partner only what the app shows
status: review
owner: claude (at the owner's request); independent review by Codex
source: owner-direct (the owner's own message read in the Orchestrator chat, thread 8544d97b-3751-4e3d-a478-b73763621991)
priority: P2
depends-on: TASK-157, TASK-159
context: 2027-01-02, message 251c0f2b-aaed-44f9-b00c-7889f02aabc9. Limits and checks filled in by the Orchestrator chat.
files: storage.js, index.html, partner-view-model.js, shared-accountability-model.js, household-my-day-model.js, household-my-day.js, partner-view.css, www mirrors, tests

goal: what no screen of the app shows any more is not sent either, in both directions.
acceptance:
  - [x] not sent: the timeline of the day (computer time, apps and websites were in it), top 3 of today and tomorrow, deep and waste totals, whether tomorrow is planned
  - [x] sent and shown as before: today's list, before noon yesterday's list while today is empty, the planning numbers, name, avatar, time zone, last update; Nudge is the same
  - [x] sharing off: only name, avatar, time zone, day and time of the last update
  - [x] what was sent before is taken out of the shared copy at the next normal update of each person's app; nothing in anyone's entries, plans or settings changes
  - [x] Settings says what is true, also while an old device still sends the old form
  - [x] an older version on the other side shows something honest and no error; this version works with an older sender; the Function's plan update works
constraints: app side only. No change to Functions or rules.
stop and ask: it needs one of those.

### TASK-159 - No page of the partner's day
status: review
owner: claude (at the owner's request); independent review by Codex
source: owner-direct (the owner's own messages read in the Orchestrator chat, thread 8544d97b-3751-4e3d-a478-b73763621991)
priority: P2
depends-on: TASK-158
context: 2027-01-02, message a5884e64-60af-4f17-a6af-421a34fba576 about the button "View day", and a2820e98-07a7-4d83-a931-8e87347a8433: "yes, remove it, ...".
files: index.html, household-my-day.js and .css, partner-view.css, storage.js, focus-mode.js, learning-finish-ui.js, shared-accountability-model.js, style.css, www mirrors, tests

goal: the button "View day" and the page it opens are gone, on PC and phone.
acceptance:
  - [x] nothing can open the page: no button, no element, no function; also after a reload
  - [x] the partner's line on My Day holds the planning streak and Nudge (20 hours between two, as before), not "name - Not planned"
  - [x] no text sends anyone to "View day"; Settings says which data is sent and no longer shown
  - [x] the partner's card at the top is otherwise the same; what is sent, the sharing switch, Functions and rules are the same
  - [x] what the page's tests protected about the sent record is still tested, on the record itself
constraints: display only. What is sent or stored for the partner does not change.
stop and ask: it needs such a change.

### TASK-158 - A tick shows at once
### TASK-157 - A recurring schedule never logs over something else that was planned
status: review
owner: claude (at the owner's request); independent review by Codex
source: owner-direct (the owner's own message read in the Orchestrator chat, thread 8544d97b-3751-4e3d-a478-b73763621991)
priority: P1
depends-on: TASK-156
context: 2027-01-02, message e79d64bf-2aec-47f9-b7be-d7ab7d848184: "also when i tick task done, its still too slow to save. lets make that faster without comprimising anything".
files: index.html, household-my-day.js, planning-continuity-ui.js, task-completion-sync.js, www mirrors, tests

goal: a tick, and an Undo of it, shows at the press in every list; saving and checking go on behind it.
acceptance:
  - [x] the tick shows within 100 ms in today's lists (also while the timer of that task is being stopped) and in yesterday's; others can be ticked meanwhile
  - [x] the same receipts, operation ids, checks and order; nothing counts, exports or shares a tick before it is confirmed
  - [x] refused: the tick goes back with a plain message; no answer: "Check again"
  - [x] the timer cannot be stopped, or the person cancels: the tick goes back with today's message
  - [x] close and open again, offline, double press, quick ticks, account change: nothing twice, nothing lost
  - [x] "Completion saved" and "undone" come with the server's receipt, not after the lists are read again
  - [x] a tick that was shown is never lost silently by closing or reloading, a full storage or midnight: it is kept, or the person is told once which task to tick again
constraints: app side only. No change to Functions, rules, data format, sync rules, timer state or recovery.
stop and ask: it needs one of those.
context: 2027-01-02, message a2820e98-07a7-4d83-a931-8e87347a8433: "...i didnt work yesterday, so maybe that is from my template, the template should not work automatically now also if i planned during that time."
files: index.html (templateSlotPlannedOtherwise, autoLogDueTemplates), www mirror, tests

goal: a due block of a recurring schedule is not logged by itself when another task was planned, with a time, inside it.
acceptance:
  - [x] any overlap counts, also a short one; done or not counts; a deleted or moved-away task does not
  - [x] the shift itself in the plan (same activity) does not keep it out; with nothing else planned it is logged as before
  - [x] a shift across midnight looks at the plans of both days
  - [x] the plan is not loaded for sure: wait, never guess; asked again every minute
  - [x] kept out = no entry, no message, no box; logging by hand still works; a second device decides the same
constraints: no change to existing entries, rules, functions, data format or the write step (DECISIONS #51); a task without a time (such as "NO WORK") is not interpreted.
stop and ask: a block that one device has prepared but not sent yet is not looked at again. That would need a change at the write step: the owner decides.
release: NOT before the owner's own yes.

### TASK-156 - Start any task from My Day
status: review
owner: claude (at the owner's request); independent review by Codex
source: owner-direct (the owner's own messages read in the Orchestrator chat, thread 8544d97b-3751-4e3d-a478-b73763621991)
priority: P1
depends-on: TASK-154, TASK-155
context: 2027-01-02, message 7c31376e-5ea6-402e-bc3e-0fbfe5138311: "also the task here is not clickable, say what if i want to start a different task first?"; then "yes to both" (31636f00-d027-4551-92f0-6ae60fd0bfaf) to: all of today's undone tasks open with ▶, and ▶ on yesterday's list that moves the task to today and starts it.
files: household-my-day.js, planning-continuity-ui.js, planning-continuity.css, daily-command-center.js, index.html (showToast), www mirrors, tests

goal: any undone task of today, or of the list "Not ticked on <weekday>", can be started with one press.
acceptance:
  - [x] all undone tasks of today stand open with ▶; only completed ones are folded ("Completed (n)")
  - [x] ▶ on yesterday's task moves it to today and starts it, once, also on a double press; the move has an Undo; no tracked time is lost
  - [x] today has a task of that name already: that one starts, no second one, yesterday's row stays; a done one starts nothing and says so
  - [x] a move that fails starts nothing and says so; while something else runs the answer is the one of ▶ on today's rows, and nothing is moved
  - [x] pressing a name starts nothing; the tick and the "..." menu are as before; the older backlog is not part
constraints: existing move and start paths only. No change to sync, recovery, timer state, data format, rules or functions.
stop and ask: it needs one of those, or one of the promises cannot be kept.

### TASK-154 - No reminder boxes while all is well
status: review
owner: claude (at the owner's request); independent review by Codex
source: owner-direct (the owner's own messages read in the Orchestrator chat, thread 8544d97b-3751-4e3d-a478-b73763621991)
priority: P1
depends-on: TASK-153
context: 2027-01-02, message 889d08fd-149a-4278-91ca-abcfadd7e67f, with two pictures: "the link is good, i just dont want this reminder to appear, and the provision reminder i also dont want that to appear. professional apps dont have that."
files: index.html (status line, running card), focus-mode.js (renderFocusRecoveryStatus), www mirrors, tests

goal: a normal start, stop, switch or Focus session shows no message about sending or saving.
scope: what is shown, nothing else. What needs the person stays: paused, conflict, no room, old entries, unproven Focus data, failed storage or backup, "Check now", "Keep server version".
acceptance:
  - [x] no notice on PC and phone during start, switch, stop, Focus and its end, with a server that takes 2 seconds and over reloads
  - [x] what stays unsent for 10 seconds: a few plain words in the running card; stopped time that no list shows: one line; no technical words
  - [x] the messages that need the person still show; nothing changes in what is saved, sent, counted, exported or undone
constraints: display only. No change to timer state, sync, recovery, rules, functions or data.
stop and ask: it needs one of those, or a warning that protects time would be lost.

### TASK-155 - Sleep is not "Do first"
status: review
owner: claude (at the owner's request); independent review by Codex
source: owner-direct (same chat)
priority: P1
depends-on: TASK-154 (one release)
context: 2027-01-02, message 994dafd3-1213-4195-97b4-0bc077ea7719: "its alwayss rediculous that the first task is sleep, when im in my computer, its very obvious that i already slept."
files: index.html (isSleepTask, dueTimedPlanItem, getNextPlanItem, todayGuidedAction), www mirror, tests/quiet-status.spec.js

goal: the next task is a real one; Sleep stays in the list and comes first only when nothing else is left.
acceptance:
  - [x] the same answer in My Day, the plan strip and "Start next"; a running Sleep still shows as running
  - [x] only a whole name counts: Sleep, Sleeping, Sleep time, Night sleep, Go to sleep, Go to bed, Bedtime
  - [x] Sleep is not marked done and no time is logged for it
constraints: choice and display only. No change to saved data, sync, timer state, rules or functions.
stop and ask: it needs more than that.

### TASK-153 - Write down the owner's standing approval for releases
status: done
released: 2027-01-01, main 0bfc7b08 (documents only; main's check 53200613180 16 of 16)
owner: claude (at the owner's request); independent review by Codex
source: owner-direct (the owner's own messages read in the Orchestrator chat, thread 8544d97b-3751-4e3d-a478-b73763621991)
priority: P2
depends-on: none
merge-order: after TASK-151, because this branch builds on that one
context: 2027-01-01 19:53 UTC, the owner's message 51640ef9-ae38-41f9-b563-a7e008e9a1b1 "yes, use the new rule", an answer to the Orchestrator's table of 18:29 UTC
files: CLAUDE.md, AGENTS.md, AI-DEV-OS.md, SYSTEM-OVERVIEW.md, OPERATOR.md, WORKFLOW.md, DECISIONS.md (#99; notes at #35 and #95), TASKS.md, CHANGELOG.md

goal: the project's own rules say which changes go live without another question, and which still need the owner's yes.
acceptance:
  - [x] the text is no wider than the table the owner said yes to; the table stands in DECISIONS #99 word for word
  - [x] every place that says each release needs its own yes points to it
  - [x] Codex has checked the text (APPROVED 0bfc7b08)
constraints: documents only. No app code, tool, workflow or protection setting. The global instruction files are not touched.
stop and ask: a case that the table does not settle.

### TASK-151 - A link that opens ChronaSense and starts one planned task in Focus
status: done
released: 2027-01-01 20:00 UTC, main 23e68929 (126 of 126 live files match), under the standing approval of DECISIONS #99
owner: claude (at the owner's request); independent review by Codex, with a security look
source: owner-direct (passed on by the Orchestrator, thread 8544d97b-3751-4e3d-a478-b73763621991; the owner's own messages read there)
priority: P1
depends-on: TASK-150
context: 2026-12-31, the owner's messages 9a590bbd-182c-46a7-a1ef-90ba73e38a90 ("why not also give you the permission to start it. so that its like all in one. like after telling you, i can start right away without distractions") and 5ffbd04b-99ec-45f8-9db9-f456aa9ac189 ("yes, both", to the start link and to preparing the learning release). Details: D:/ChronaSenseResearch/20261231-start-link/BRIEF.md, job 1
files: focus-link.js (new), learning-ui.js (two questions: is the session here, whose place would be lost), focus-mode.js (option `still`), index.html (one script line), www mirrors, tests/focus-link.spec.js, tests/focus-link-devices.spec.js, package.json (lint), ci.yml pins and count

goal: a link opens the app and ends in Focus on that task, with the time running. Since Codex review 4: after one press on Start (brief, point 7; DECISIONS #98).
scope: a link with the item id and plan day of one planned task; nothing new on the screens.
acceptance:
  - [x] works on phone and PC, app closed or open; starts once, also after a reload, Back, a second tab or the same link again
  - [x] only an open task of the signed-in account's plan; anything else starts nothing and says so in one line; only ids in the address, removed after use
  - [x] a running timer, Focus, break or away, here or on another device, is never ended by itself: it asks first
  - [x] what a stranger's page can do with such a link is worked out and written down; at worst a task of the own plan starts and can be stopped, else one press on Start is asked
  - [x] the entry has the right task link and is recorded once; tests; npm test; reviewed; the link format described (Codex review 6: APPROVED 6c7bb8b1)
constraints: no change to how time is recorded, Focus lengths, saved data, rules, functions or server. Gate `approved`, held. Since 2027-01-01 the standing approval (DECISIONS #99) decides about its release.
stop and ask: tracked time could be lost or counted twice, the link would need a secret, or it needs a server change.

### TASK-148 - My Day: the running time shows seconds, and Focus starts in one tap
status: done
owner: claude (builder, at the owner's request); independent review by Codex
source: owner-direct (2026-12-31, the owner's own message in the chat "My Day quick Focus controls")
priority: P2
depends-on: none
files: household-my-day.js, household-my-day.css, focus-mode.js (`enterFocusMode`), learning-ui.js (`startFocus`), index.html (`stageAccountingChange` options `ready` and `room`, release token), www mirrors, tests/my-day-quick-focus.spec.js

context: the owner could not find Focus, and the card of the running task shows whole minutes only. Focus mode is inside the closed tools, behind "⋯", and hidden while a timer runs.
goal: "I can start Focus from My Day in one tap, and I can see my running time change every second."

scope (My Day only):
  1. The running task card shows the time with seconds.
  2. A Focus button beside Stop starts Focus on the same task.
  3. When nothing is running: a Focus button beside Start timer and one on the "Do first" task.

acceptance:
  - [x] works on phone (360 px) and computer; the time changes every second, `8:24`, and `1:02:09` after an hour, from the same start as the minutes today
  - [x] tracked time is saved exactly once when Focus starts from a running timer, also under one minute; the plan item link (and the learning session) stays
  - [x] a learning item whose Start already opens Focus has no second button for the same
  - [x] unchanged: running on another device (no Focus button), Away, break, a Start or Stop that still waits, a full device, a double tap; offline nothing is stopped
  - [x] no screen reader announcement every second, no redraw of My Day every second
  - [x] the project's tests pass; an agent that did not build it has reviewed it

constraints: Start still only tracks time. Focus itself stays the same. No server, database rule or live data changes. Hard Rules 4, 7, 9 and 10. Gate `approved`, held for the owner: no merge, release or push to main.
stop and ask: when tracked time or task links could be lost, or when it needs a bigger change than this.

design brief: the card answers "how long, on what"; Stop stays its one main button, Focus is a plain button beside it. On "Do first" Start stays the main button. Existing `.btn` parts and tokens only. Check 320, 360, 390, 768 and 1280 px, 200% text, a long task name.

test steps:
  - [x] npm test, lint, www parity
  - [x] tests/my-day-quick-focus.spec.js and the browser suites that touch the card, Focus and Learning
review: Codex, independent, 2026-12-31, four rounds. Rounds 1 to 3 CHANGES NEEDED, all mended; round 4 (2e2a1a94, runtime eab26186) APPROVED WITH NITS, no change of the app needed. Round 5 (45c75c4e, one record read per redraw after the red hosted run 52945194482) APPROVED.
released 2026-12-31 (41e1b153) on the owner's own yes; hosted run 52959568145 green, 16 of 16, before it; 125 of 125 live files match.

### TASK-149 - The owner's request may come through the Orchestrator chat
status: done
owner: claude (at the owner's request); independent review by Codex
source: owner-direct (2026-12-31, the owner's own message in the chat "My Day quick Focus controls", thread 7642e023-0b53-4aed-b523-4cd25f2745e1)
priority: P2
depends-on: none
context: 2026-12-31, the owner's message 76b3e26d-18a5-40f5-944b-de1a843ad4d2 in that chat, asking for the rule described below
files: CLAUDE.md, AGENTS.md, AI-DEV-OS.md, SYSTEM-OVERVIEW.md, WORKFLOW.md, planning/BUILD_QUEUE.md, TASKS.md, DECISIONS.md (#95, a note in #35)

goal: the owner asks in the Orchestrator chat and any ChronaSense chat can start, without the owner repeating it.
scope: only the "Owner-Direct Tasks" rule, the other files that repeat it, and a DECISIONS.md entry.

acceptance:
  - [x] a job passed on counts only if the agent reads the Orchestrator chat itself and finds the owner's own message, marked as sent by the user
  - [x] the Orchestrator may fill in constraints, checks and stop conditions, never widen what the owner asked
  - [x] a yes to a release counts the same way, only if it names that release
  - [x] a new Orchestrator chat counts only if the owner started it
  - [x] the files agree; the review passes

constraints: everything else in the rule stays. No app code. The owner allowed the push to main after the review, following PRODUCTION.md, if only these documents change and every app file stays the same.
stop and ask: when it needs any other rule or a protection setting changed.
test steps:
  - [x] `git diff --name-only` lists these files only; `node --test scripts/task-gating.test.js`; www parity
review: Codex, independent, 2026-12-31. Round 1 (9d8ffb8b) CHANGES NEEDED: inherited messages, mandatory ids, no context field. Round 2 (3289d512) APPROVED, no findings.
checked: task-gating test 28 of 28; the web and bundle fingerprints are those of c28920a8 (live), so no app file changed.

### Release of TASK-140, 141 and 142 (branch release-small-fixes)
status: review
owner: claude (builder); review by another account
base: 55006e1b (live). Merged: 3df08d18, 22e5677b (inside 65e44236), 65e44236. Token 20261229-small-fixes
added: TASK-140 review M1, S1 and S3 mended; way back worked out again (DECISIONS #94, branch rollback/20261229b-small-fixes); tests/small-fixes-release.spec.js
owner page: docs/RELEASE_SMALL_FIXES.md
constraints: Gate `approved`, held. No merge to main and no deploy without the owner's own OK.

<!-- Paste new tasks above this line. -->

<!-- TASK TEMPLATE -- copy and fill:

### TASK-001 - <short title>
status: codex
owner: codex
source: BQ-<id>   (or `owner-direct` for an explicit owner instruction; see CLAUDE.md)
priority: P2
depends-on: none
files: index.html (CODEMAP section: <name>), storage.js

context:
  <what exists today, which CODEMAP section, why this change>

acceptance:
  - [ ] criterion 1
  - [ ] criterion 2

constraints:
  - Read CODEMAP.md first; never read index.html in full
  - <hard-rule constraints that apply>

test steps:
  - [ ] npm test
  - [ ] SMOKETEST.md items touched by this change

-->
