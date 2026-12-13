# Execution Review — conversation protocol (ChatGPT / Claude via the ChronaSense connector)

Status: TASK-078 local candidate (2026-12-13). Nothing is deployed. The tools exist only after the release runbook
(`docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md`) has run with the owner's explicit approval.

This is how an assistant holds a daily execution review with the user and stores it in ChronaSense. The MCP tool
descriptions carry the same rules (Worker `src/mcp.js`, `REVIEW_*_RULES`); this page is the human-readable version.
Contract: `docs/CHRONASENSE_ACTION_API_V1.md` §16, `functions/README.md` "Execution Review Log", DECISIONS #56–#58 and #60.

## The tools

| Tool | Scope | What it does |
|---|---|---|
| `get_execution_review` | `chronasense:read` | One waking day: the stored review (`state` `missing` / `incomplete` / `complete`), explicit unknowns, optional revision list, and the app's own Day Review echoed read-only. |
| `get_execution_reviews` | `chronasense:read` | Up to 31 days: every date named; days without a review are `missing`, never "failed". |
| `get_task_review_history` | `chronasense:read` | One task's reviewed occurrences across reschedules, carry-overs and deletions (by `taskKey`, `itemId`, or a user-approved `seriesKey`). |
| `execution_review_save` | `chronasense:read` + `chronasense:review.write` | Store the first approved review of a day: ONE call for the whole day. |
| `execution_review_correct` | `chronasense:read` + `chronasense:review.write` | Replace the whole day with a corrected version, with a note; earlier revisions stay. |

There is no delete. The tools never change a plan: rescheduling a task is a separate, separately approved `plan_move`.

## 1. Pick the waking day explicitly

- The date is always explicit (`YYYY-MM-DD`); nothing defaults to "today".
- The day is a **waking day** in the account timezone (the owner's is Asia/Manila). Waking day D runs from the wake-up
  that starts D to the bedtime that ends it, even after midnight.
  - A 01:20 bedtime on D+1 belongs to D. A review written at 00:30 or 02:00 on D+1 for D is normal and valid.
  - If the user has not slept yet, the waking day is still the previous calendar date.
  - A date after the account's local today is refused (`INVALID_INPUT future-date`); more than 400 days back is
    `DOMAIN_LIMIT`.
- Instants carry an explicit offset (`2026-12-12T07:05:00+08:00`).

## 2. Prepare (read before asking)

1. `get_execution_review { date }`. If a review exists, this is a correction conversation (step 6), not a save.
   `appDayReview`, if present, is what the user already wrote in the app: show it, do not re-ask it, never merge it.
2. `get_plan` for that day's target. Every task you review must name its occurrence exactly as `get_plan` returned
   it: `{ store, targetId, itemId, planDate = date }`. Occurrences are narrowed to that day's authoritative plan; an
   item from another day or store is `NOT_FOUND`.
3. Ask, task by task, what happened. Record the user's words.

## 3. Never infer "missed"

- A checkbox is not a review. An unchecked task is not "missed" and a checked one is not "completed" until the user
  says so. ChronaSense shows the difference as `coverage.planDisagreements` (plan vs review) and changes neither.
- When the user does not know or does not say: status `unknown`, or list the item in `facts.unknownItemIds`.
- Tasks not mentioned at all stay **unreviewed**: they appear in `coverage.unreviewedItemIds`, the day stays
  `incomplete`, and they are never counted as missed.
- `reviewState` is computed, never asserted: `complete` only when the user declared the review complete **and** no
  plan item is unreviewed.
- Unplanned accomplishments go in `facts.unplanned` (client id `u1_<uuid>`, title, minutes). They do not touch the plan.

## 4. Facts vs interpretation

- `facts` holds only what the user stated or confirmed: statuses, `userReason` **verbatim** (never paraphrased),
  root causes the user confirmed (vocabulary v1: `sleep_recovery, distraction, competing_priorities, interruption,
  unrealistic_planning, unclear_next_action, missing_dependency, procrastination_avoidance, illness, other_unknown`),
  obstacles, corrective actions, reflection, sleep and wake times.
- `ai` holds your summary, suggested causes and recommendations. The schema refuses AI fields inside `facts` and fact
  fields inside `ai`.

## 5. Get explicit approval, then save in ONE batch

1. Show the user the whole day as it will be stored (facts and your interpretation, clearly separated).
2. Ask for explicit approval. Only an explicit yes counts; `approval: { approvedByUser: true, approvedVia:
   "conversation" }` records it. Without it, do not call a write tool.
3. Mint one `actionId` (`act1_<uuid>`) and one `capturedAt` for this approved version.
4. Call `execution_review_save { actionId, capturedAt, date, review: { facts, ai }, approval }` **once** for the whole
   day (up to 30 detailed tasks, 20 unplanned items, 120 bulk-unknown ids; the request fits the Worker's raised cap).
5. Report the result in plain words: revision, `reviewState`, and any `unreviewedItemIds` / `planDisagreements`.

`CONFLICT review-exists` means a different review is already stored: read it and switch to a correction. Identical
content already stored answers `changed: false` with the current token: that is the same review, not an error.

## 6. Verify by readback

After every write, call `get_execution_review { date }` and confirm `review.revisionToken` equals the write's
`revisionToken`. The answer of a write is itself built from a server readback, never from the request; the extra read
is what the user sees confirmed.

## 7. Unknown outcome: retry with the SAME action id

A write may answer `outcome: unknown` (`PENDING_UNKNOWN` or `RETRYABLE_TRANSPORT`, `mayHaveCommitted: true`). The save
may already be stored.

- Retry with the **same** `actionId`, the same `capturedAt` (and `expectedRevision` for a correction) and identical
  parameters. Never a new `actionId`: the result says `newActionIdAllowed: false`.
- The retry proves the outcome from what is stored: `idempotentReplay: true` if it was applied (with `supersededBy`
  if another session has corrected the day since), or it applies now, exactly once.
- Then verify by readback (step 6). If the retry is still unknown, wait and retry again with the same id; tell the
  user the save is being confirmed, not that it failed.
- A definite refusal (`CONFLICT`, `STALE_REVISION`, `INVALID_INPUT`, `DOMAIN_LIMIT`, `NOT_FOUND`,
  `IDEMPOTENCY_CONFLICT`) wrote nothing. Fix the cause; a new attempt after a fresh read uses a new `actionId`.

## 8. Correct the whole day, with a note

- A correction replaces the **whole** day. Read the current review, change what the user corrected, show the user
  the difference, get explicit approval, then call `execution_review_correct` with the full corrected review, a
  `correctionNote` in the user's terms ("Woke at 06:05, not 07:05") and `expectedRevision` = the current
  `revisionToken`.
- The previous revision stays, immutable; counts and task history follow the new head only (never double counted).
- `STALE_REVISION` means the day changed since you read it: read again, show the user, and correct from the new
  token. At most 20 revisions per day.

## 9. History questions

- "How did this task go over time?" → `get_task_review_history { itemId }` (or the `taskKey` a write returned).
  Moves, edits, deletions and carry-overs keep one history; each entry keeps the title as it was that day.
- Recurring habits planned as new items each day group under a user-approved `seriesKey`.
- "How was my week?" → `get_execution_reviews { fromDate, toDate }`; name missing days as not reviewed, never as
  failed days.

## 10. Privacy

Review text never appears in logs, receipts or error messages (Functions log codes only; the Worker logs no tool
argument). Only the owner's account reads its reviews; the partner view never does.
