# TASK-125: ChatGPT manages existing Brain Dump captures (audit and plan)

Audit only: no app code changed, nothing deployed, production not contacted. Line numbers are at live main `6ae42cb`.
"Worker" is the MCP connector (`workers/chronasense-conversational-bridge`). "Function" is the Action API (`functions/`).

## Result

- ChatGPT can **read** all captures and **add** one. It cannot change one: the Function has a single capture command,
  `brain_dump_add` (`functions/src/envelope.js:17`, `functions/src/action-api.js:47`).
- Almost everything needed exists: model, promotion fence, database rules, receipts, revisions.
- Missing: three commands, three tools, one permission, a small text-edit function, and a read that keeps working as captures grow.
- **No database rules, website or Android change is needed.** Deploy the Function, then the Worker, then reconnect once.
- One limit cannot be fixed on the server: a change made on an **offline** phone, not yet synced, can lose to a ChatGPT
  archive, delegate, reopen or promotion (section 3.4).

## 1. What exists today

### 1.1 App model (`brain-dump-model.js`; identical copy in `functions/shared/`)

| Capability | Function | Behaviour |
|---|---|---|
| Classify | `triageCapture` 271 | `important` and `urgent` set together. The quadrant is derived, never stored |
| Archive / delegate | `archiveCapture` 480, `delegateCapture` 487 | Refused if already handled or while a promotion is outstanding. `delegatedTo` is a note (max 200); nobody is messaged |
| Reopen | `reopenCapture` 575 | Archived or delegated only. Keeps the classification, clears `delegatedTo`, raises `reopenCount`. Promoted is refused |
| Edit text | `editHandledCapture` 547 | **Archived or delegated only.** Nothing in the model, repository or UI edits an active capture |
| Promote | `claimPromotion` 352, `finalizePromotion` 451 | Claim, create the task, finalize |
| Expired promotion | `revokeExpiredClaim` 401, `recoverExpiredClaim` 420 | For a claim whose day has ended |

- **Versions:** schema 1 and 2; claims and reopens write 2. `normalizeCapture` 623 reads both.
- **History:** none. An edit overwrites the text. Only `createdAt`, `reopenCount`, `claimEpoch` and disposal facts remain.
- **Merge** (`mergeCaptureRecords` 788, `pickCaptureWinner` 816): whole records. Higher `reopenCount` or claim generation
  first, then rank (promoted 3, claimed 2, archived/delegated 1, active 0), then the later `updatedAt`.

### 1.2 Function, rules and reads

| Area | Today | Evidence |
|---|---|---|
| Write | Create only, id `bdc1_<uuid>` | `functions/src/brain-dump-action.js:33-99` |
| Rules, action token | May create and read only its own `bdc1_` capture | `scripts/firebase-rules-builder.mjs:109-112` |
| Rules, ordinary owner token | May make every legal capture change; may create `bdp1\|<id>` only under a matching claim or promotion | same file 190-217, 321-363 |
| List | `get_brain_dump` returns every capture in every status, with quadrant, status, `delegatedTo`, promotion target, `rev1:` revision and allowed dispositions | `functions/src/brain-dump-query.js:31-98` |
| By id | `get_item` works for a capture but reads the whole collection first | `functions/src/read-queries.js:173-180` |
| Limits | A response over 64 KiB is refused whole; collection read capped at 1 MiB; one malformed capture fails the list | `action-api.js:38,110`; `user-scoped-rtdb.js:29`; `brain-dump-query.js:84` |

**The list will stop working.** Captures are never deleted. With synthetic classified captures, the list passes 64 KiB after
about 131 (40-character texts), 113 (120) or 86 (300). The owner's real count was not checked. Reviewing everything depends on this fix.

## 2. Gaps

| Capability | Reuse as is | Missing |
|---|---|---|
| Read | Projection, revision | Filter, limit, cursor; single-capture read; promotion time and duration |
| Classify | `triageCapture` | Command, tool, permission, tests |
| Edit active text | Limits, normalizer | About 15 lines in the Function, plus the same |
| Edit handled text | `editHandledCapture` | Command, tool, permission, tests |
| Archive, reopen, delegate | Model functions; `allowedDispositions` is already reported | Command, tool, permission, tests |
| Promote | Claim, fence, item id, rules, `ensurePlanOrigin` | Command that runs the protocol on the server; create-if-absent for a `bdp1\|` child |
| All writes | Receipts, revisions, ETag compare-and-set, intent before write (`plan-mutation-action.js:289-543`) | Capture read with ETag and conditional PUT; `captureUrl` accepts only `bdc1_` ids (`user-scoped-rtdb.js:198-207`), but app ids look like `b<base36>…` |
| Rules | All | Nothing |

The API contract already sketches `brain_dump_triage`, `_promote` and `_disposition` (`docs/CHRONASENSE_ACTION_API_V1.md:96-98,139-148`),
never built. It leaves active text editing to a later reviewed decision; this task is that decision.

## 3. Design

### 3.1 Three tools, one capture per call

| Tool / command | Parameters (all need `actionId`, `captureId`, `expectedRevision`) | Why separate |
|---|---|---|
| `brain_dump_update` | Any of: `text`; `important` with `urgent`; `delegatedTo` (delegated only) | One intention on one record, one atomic write. Replaces the unbuilt `brain_dump_triage` |
| `brain_dump_disposition` | `archive`, `delegate` (optional `delegatedTo`) or `reopen` | Changes state, not content |
| `brain_dump_promote` | Exact `cal1:` target; optional `when` and `durationMinutes` | The only one that touches two records; also needs `plan.write` |

One tool per action would give six near-identical tools. One tool for everything would mix a harmless label with an operation that cannot be reversed.

Text over 1,000 characters is **refused**. The shared model silently cuts it, which would lose the owner's words.

**Reads.** `get_brain_dump` gains optional `status`, `limit` and `cursor`. New top-level fields (`total`, `nextCursor`) are sent
only when a parameter is used, because the old Worker refuses unknown ones (`mcp.js:44`). `get_item` reads the single child.

### 3.2 Write sequence

1. Claim or replay the receipt for `actionId`.
2. Read the capture with its ETag and compare its revision with `expectedRevision`.
3. Apply the shared model function and store the intent in the receipt.
4. PUT conditionally on that ETag, with the ordinary owner token and `updatedBy = actionId`.
5. Read back, settle the receipt, and return the updated capture, new revision and **previous values**.

The previous values make an edit reversible by another edit. The receipt already stores capture text for `brain_dump_add`
(`brain-dump-action.js:22-25`), so this adds no new kind of private storage.

### 3.3 Outcomes

| Outcome | When | ChatGPT should |
|---|---|---|
| Applied | Read-back shows the change | Report the returned capture |
| Applied, replay | Same `actionId`, same body | Treat as done; nothing is written again |
| `IDEMPOTENCY_CONFLICT` | Same `actionId`, different body | Use a new `actionId` |
| `STALE_REVISION` | The capture changed since it was read | Read again, then ask or retry with a new `actionId` |
| `NOT_FOUND` | No such capture in this account | Say so |
| `CONFLICT` | Promoted, already handled, or promotion outstanding | Explain the reason |
| `PAST_TARGET_IMMUTABLE`, `DOMAIN_LIMIT` | Day ended; or not a calendar plan | Offer another day |
| `PENDING_UNKNOWN` | Outcome not proven, for example a lost response | Retry with the **same** `actionId` |

If the write was acknowledged and a newer change followed, report "applied, then changed", as the learning commands do
(`functions/src/learning-action.js`), not an endless unknown. Every operation is verified by `get_item` or `get_brain_dump`; promotion also by `get_plan`.

### 3.4 Simultaneous and offline changes

Revision plus ETag means a change that **has reached the server** is never overwritten. An offline change is unknown to the server until it syncs.
A node probe with the real merge code gave the same result in both merge orders:

| ChatGPT did | Unsynced change on the phone | Winner |
|---|---|---|
| Edit or classify, stamped with the current time | Earlier sort | ChatGPT; the person's change is lost |
| Edit or classify, stamped `previous updatedAt + 1` | Same | **The person** |
| Edit or classify | Archive | The person |
| Archive (delegate has the same rank) | Sort | ChatGPT |
| Reopen | Later edit of the archived capture | ChatGPT |
| Promotion claim | Sort or archive | ChatGPT |

**Decision:** stamp ChatGPT's changes with `previous updatedAt + 1`. Real times stay in `triagedAt` and `disposedAt`. For edits and
classification a person's change then wins. Because whole records merge, that also discards ChatGPT's change to other fields of the capture.

**Remaining limit:** "never silently undoes a person's change" holds for synced changes, but **not** for the last three rows.
The owner's own two devices already behave this way. Fixing it needs a new merge model on website and Android; not proposed here.

## 4. Promotion

1. **Check the target:** calendar plan, today or later. A plan not yet created is allowed: `ensurePlanOrigin`
   (`plan-create-action.js:94`) creates its origin first. An ended day, or a legacy or operational plan, is refused.
2. **Claim:** conditional PUT with `claimedBy = actionId`, on the ETag of the checked revision.
3. **Create** `calendarPlanFences/<day>/bdp1|<captureId>` only if absent.
4. **Read the item back** (`fencedPresence`, `functions/shared/plan-item-origin.js:238`).
5. **Finalize** the capture conditionally, then read it back.

| Threat | Protection |
|---|---|
| Retry, or two chats | One claim wins. The item id comes from the capture id, so a second copy has nowhere to go |
| App and ChatGPT together | Same claim and item id. The app refuses a claim over a different one (`brain-dump-model.js:853-876`); the rules enforce it |
| Crash after the claim | A retry of the same action finishes it, or a new promote with the same day and time, or any open app (`settleOutstandingClaim`, `brain-dump-promotion.js:307`) |
| Half-done, different day requested | `CONFLICT`; never two tasks |
| Half-done, then the day ends | An app revokes the claim, checks whether the task exists, then finalizes or frees the capture. If no app opens, it stays outstanding until one does |

- **Time:** a claim holds `when` and duration but no timezone or next-day offset. V1 accepts a time only in the plan's own
  timezone, on the plan's own date. The Function must set `whenTz` as the app does (`calendar-plan-model.js:173`).
- **After promotion:** the capture **cannot be reopened** and its task **cannot move to another day**
  (`BRAIN_DUMP_MOVE_REFUSED`, `plan-item-origin.js:84`). Undo means deleting the task and adding a new capture. The tool must say this and ask for the day.
- **Reopened before promotion:** works normally; the fence uses the current claim generation.
- **Partner:** a promoted task shows to the partner if task sharing is on, as today. Add the command to `PLAN_REFRESH_KINDS` (`partner-plan-update.js:60`).

## 5. Security

- **New permission `chronasense:brain-dump.manage`.** The existing consent text promises brain-dump.write "cannot edit, delete or
  schedule items" (Worker `src/index.js:304`). Widening it silently would break that promise. Promote also requires
  `plan.write`, whose text says it "cannot touch Brain Dump" (305) and needs a small correction. Counter-precedent:
  plan editing reused its permission (DECISIONS #38), but no written promise excluded it.
- **Two users:** account and room come only from the signed identity (`functions/src/identity.js:49-63`), never from a parameter.
  A partner's capture id gives `NOT_FOUND`. Each person consents separately.
- **Token:** the ordinary owner token, as plan edit, complete and delete use (DECISIONS #38, #68). It is wider than one capture,
  so the Function code is the narrow gate. New URL methods accept only a valid capture id.
- **Harmful text in a capture:** treat as data, and say so in the tool descriptions. Damage is limited by one capture per call,
  no delete tool, revision checks, returned previous values and exact targets. This reduces the risk; it does not remove it.
- **Existing gap:** no per-user rate limit (`functions/README.md:278`), so a misled chat could change many captures one by one.

## 6. Deployment (not approved; for later)

| Order | Part | Change | Rollback |
|---|---|---|---|
| 1 | Function | New commands, reads, permission | Traffic back to the old revision, after the Worker |
| 2 | Worker | Tools, permission, consent text | **Before** the reconnect: old version. **After:** a variant that knows the new permission |
| 3 | ChatGPT | Owner reconnects once | |

- Rules, website and Android: no change. Old apps already read every record written here, as the format is the same.
- The Function goes first because it refuses unknown permissions (`functions/src/service-auth.js:84`).
- The old Worker refuses **every** call from a connection holding a permission it does not know (DECISIONS #60, #70). So the
  forward-fix variant must learn the new permission **before** the reconnect, while still showing its 11 tools.
- Merging to `main` republishes the website, but no file it serves changes.

## 7. Build plan

| Step | Files | Tests | Rough size (code + tests) |
|---|---|---|---|
| 1. Reads, update, disposition | `functions/src/`: `envelope.js`, `action-api.js`, `service-auth.js`, `user-scoped-rtdb.js`, `brain-dump-query.js`, `read-queries.js`, new `brain-dump-manage-action.js` | Every outcome; schema 1 and 2; app and connector ids; two users; lost response; over 150 captures | 450 + 600 |
| 2. Promote | New `brain-dump-promote-action.js`, `user-scoped-rtdb.js`, `partner-plan-update.js` | Crash after each step; two actions; app against ChatGPT; day end; plan not created; timezone | 300 + 500 |
| 3. Worker | `mcp.js`, `index.js`, variants | Tool lists, consent text, forward-fix stays at 11 tools, old and new Function | 250 + 300 |
| 4. Proof and docs | New emulator test, `package.json`, `ci.yml`, contract, runbook, DECISIONS, CODEMAP | Rules emulator with the real app merge and promotion code; synthetic data only | 0 + 400 |

- **Parallel:** step 3 can start once step 1 fixes the parameters. Step 2 follows step 1 (shared files).
- **Red zone:** entry schema is untouched, but sync and permissions are involved. Needs independent review and an owner-held merge.
- **Existing tests to update:** `forward-fix.test.js:261,369-423`, `read.test.js:60-61`, `deploy-argv.test.js:184`, `functions/test/action-api.test.js:138`.

| Other work | Conflict |
|---|---|
| `task-120-full-storage`, `release/20261225c-privacy` | None in `functions/`, `workers/` or `brain-dump-*`. Possible in `package.json`, `ci.yml` and shared record files |
| TASK-119 | Changes Brain Dump UI only; compatible while `brain-dump-model.js` stays unchanged |
| TASK-117, 121, 124 | None in code expected. TASK-124 should not edit `partner-plan-update.js` during step 2 |

## 8. Risks, questions, unverified

**Risks:** the offline limit (3.4); promotion cannot be reversed (4); a Worker rollback after the reconnect needs the prepared variant (6).

**Owner questions**

1. Add a new permission, with one reconnect? **Recommend yes.** The current one promises it cannot edit.
2. May ChatGPT rewrite the text of an active capture? **Recommend yes**, with the old text returned and kept in the action receipt.
3. Should ChatGPT confirm the day with you before each promotion? **Recommend yes.** Other changes are reversible and need no extra question from us.

**ChatGPT's own prompts:** OpenAI says write actions need confirmation by default, and an approval can be remembered only for that
conversation ([developer mode guide](https://developers.openai.com/api/docs/guides/developer-mode.md)). ChronaSense cannot switch this off,
so "without manually managing each entry" may still mean some approval clicks. This comes from search results, not a test on the owner's account.

**Not verified**

- Which Function, Worker and rules versions are live, and which permissions the current connection holds.
- The owner's real capture count, and whether both accounts use calendar plans.
- That the rules accept the exact server sequence, including the `+1` stamp. This is from reading the rules; step 4 must prove it.
- Sizes in section 7 are estimates.

**Checks run:** the merge and size probe above, and five existing test files. Four passed. `brain-dump-promotion-fence.test.js` could not start
because this worktree has no installed packages (`targaryen` missing). No emulator, browser or full suite was run.
