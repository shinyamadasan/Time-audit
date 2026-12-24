# ChronaSense Action API V1 — reads, Brain Dump create, plan create and plan item mutations

> TASK-009 reads, TASK-010 Brain Dump create and TASK-011 `plan_create` are deployed (see TASKS.md closures). The
> TASK-012 plan item mutations are a local candidate only: nothing here deploys the Function, Worker, OAuth scope or
> rules, or writes production data.

Firebase Functions v2 HTTPS function `chronasenseActionApi` in `asia-southeast1`.
Contract foundation: [`docs/CHRONASENSE_ACTION_API_V1.md`](../docs/CHRONASENSE_ACTION_API_V1.md). TASK-009 uses
five fixed read kinds. TASK-010 adds `brain_dump_add` and TASK-011 adds `plan_create` on a separate signed command
route; unsupported commands and unknown kinds remain `INVALID_INPUT`.

| Kind | Parameters | Result |
|---|---|---|
| `get_brain_dump` | `{}` | Unchanged TASK-005 capture list and revisions. |
| `get_today` | `{}` | Current authoritative plan target plus derived attention and explicit unknowns. |
| `get_plan` | `{}` or `{ "target": { "store": "calendar", "id": "<exact plan ID>" } }` (store may also be `legacy` or `operational`) | Current or exact authoritative plan, stable item IDs, frozen calendar times, record state and revision. |
| `get_item` | `{ "source": "brain_dump", "id": "<capture ID>" }` or `{ "source": "plan", "id": "<item ID>", "target": { "store": "...", "id": "<exact plan ID>" } }` | One capture or plan item; known tombstone/relocation is distinct from `NOT_FOUND`. |
| `get_intelligence` | `{}` | Recomputed Intelligence V1: attention, plan versus actual, recorded actuals, open loops and recent patterns, each with evidence refs. |

The target ID is returned by `get_today` or `get_plan`. No parameter names an account, Firebase path or arbitrary
collection. Missing actual evidence stays unknown. Device-local routine completion and live timer state are
unevaluated by server reads and appear in notes. Derived Intelligence is an interpretation, not persisted truth.

## Request

Reads use `POST /v1/query`, `Content-Type: application/json`, body ≤ 64 KiB:

```json
{ "contractVersion": 1, "requestId": "<uuidv4>", "kind": "get_brain_dump", "parameters": {} }
```

Brain Dump create uses `POST /v1/command` with `actionId`, `kind: "brain_dump_add"`,
`parameters: {"text":"..."}`, `expectedRevision: null` and the exact `ActionProvenanceV1` fields.
The Worker requires one stable UUIDv4 action ID and captured-at UTC time across retries, but signs a new
transport `requestId` on each attempt. Its OAuth grant must include `chronasense:brain-dump.write`.

Plan create (TASK-011, DECISIONS #37) uses the same route with `kind: "plan_create"` and requires
`chronasense:plan.write`. Parameters: `target` `{ "store": "calendar", "id": "cal1:YYYY-MM-DD" }`, `title` (1-200
characters) and, for a timed task, `when` (`HH:MM`) + `whenTz` (canonical IANA) with optional `whenDayOffset` (0|1)
and `durationMinutes` (1-720); an untimed task sends none of those. Shape, wall time, DST gap and the plan's two-date
extent are refused before any receipt (`INVALID_INPUT`, `NONEXISTENT_TIME`, `DOMAIN_LIMIT`); the target is then
resolved through Plan Authority's server read (`NOT_FOUND` when not calendar-authoritative, `PAST_TARGET_IMMUTABLE`
once its plan day has ended). The item `api1_<uuid>` is conditionally created at
`rooms/uid_<uid>/calendarPlanFences/<planId>/api1_<uuid>` with an ID token whose custom claims bind the action, kind
and target (`src/plan-create-action.js`, `src/user-scoped-rtdb.js`); applied only after exact readback of the
attributed child. For a plan that has no canonical origin yet, its origin (createdAt + home timezone) is frozen first,
through `mergeCalendarPlanRecords` under an ETag compare-and-set on `calendarPlans/<planId>` with the ordinary owner
token. REJECTED is recorded only by an action's first attempt; a takeover stays `PENDING_UNKNOWN` until the exact child
proves the outcome. The receipt and result carry IDs, target, schedule and revision, never the title.

Plan item mutations (TASK-012, DECISIONS #38) use the same route and scope: `plan_set_completion` (`completed`),
`plan_edit` (`title`, `time` `{ when, whenTz, whenDayOffset? }`, `durationMinutes`, or `clearSchedule: true`; absence
means unchanged), `plan_move` (`destination` calendar plan, optional `time`/`durationMinutes`) and `plan_delete`. Each
names `target` (calendar), `itemId` and `expectedRevision` (the item revision a read returned; `STALE_REVISION` when it
changed, with `details.currentRevision`). `src/plan-mutation-action.js` reruns Plan Authority's own semantics
server-side; writes are ordinary-owner-token compare-and-sets pinned in `src/user-scoped-rtdb.js`
(`readPlanFenceItemWithEtag`/`putPlanFenceItemIfMatch` for an `api1_`/`bdp1|` child, the plan record for array items,
`readCalendarPlansWithEtag`/`putCalendarPlansIfMatch` for an array move's one atomic write; for an `api1_` move,
`lockActionPlanItemForMove` (PUT conditional on the source's exact content, server-timed lock) then
`relocateActionPlanItem` (one atomic multi-path update under that lock, `plan_move` token)). `bdp1|` items, recovered carry items and an
`api1_` item returning to a day it left are not moved (`DOMAIN_LIMIT`). The receipt records a deterministic intent (stamp + planned revisions,
writer = actionId) before the first write; APPLIED only after a re-read shows it, REJECTED only when no write of the
action can still land.

Partner plan refresh (TASK-067): after any plan command returns (APPLIED or replay), `src/partner-plan-update.js`
best-effort refreshes the caller's OWN `uid_<uid>/shared/planUpdate` (`partner-plan-update-model.js`), so a linked
partner's household card shows a plan made through Claude/MCP before the publisher next opens the app. It exists only
while the publisher shares the full daily list (`settings.partnerShareDailyTasks === true`) and carries that current-day
list (id, title, done, when), the account timezone, today's dateKey and `basedOn` (the app publish's
`publisher.updatedAt`). A priorities-only publisher gets none. Order: read own `/shared` with its ETag, read the consent
setting and the plan, then one conditional PUT. A concurrent app publish yields 412 and a retry (max 3), so it is never
overwritten. When the app view already shows the plan (compared as a set keyed by id) or sharing is off, an existing
planUpdate is REMOVED by the same conditional PUT (a node that held only a planUpdate becomes absent); otherwise nothing
is written. While the current day is empty, and only before noon in the account timezone, it also carries the previous
day's list as `previousDay` (TASK-105, DECISIONS #74), from the same loaded records: no extra read.
Ordinary owner token, through the unchanged rules. No linked partner (`uid_<uid>/partnerUid`) means no write.
Cost: the command and its refresh run in one request token scope (`withRequestTokenScope`, AsyncLocalStorage), so the
ordinary owner token is minted once per plan command (claim-bearing tokens are never cached; read queries unchanged). Plan reads run in one parallel stage. The whole
refresh has one 2.5 s deadline (`REFRESH_BUDGET_MS`); past it nothing more is written and the outcome `timeout` is
logged. A refresh failure is logged (`partner-plan-update-failed`, codes only). Neither ever changes the command
response. The completion API never refreshes: it only resolves items of ENDED days.

Signed headers (each exactly once; any other `x-chronasense-*` header is refused):

| Header | Value |
|---|---|
| `x-chronasense-service` | `chronasense-plugin-worker-v1` |
| `x-chronasense-key-id` | key ID present in `CHRONASENSE_WORKER_HMAC_KEYS` |
| `x-chronasense-request-id` | lowercase UUIDv4, equal to the body `requestId`, unique per HTTP attempt |
| `x-chronasense-timestamp` | integer UTC seconds, within ±300 s of backend time |
| `x-chronasense-subject` | the Worker-verified Access `sub` |
| `x-chronasense-scopes` | granted scopes, comma-joined, lexically sorted, unique (may be empty) |
| `x-chronasense-signature` | lowercase hex HMAC-SHA-256 over the §2 tuple |

The §2 doc lists the signed values but not which carry subject and scopes; with unknown envelope fields refused,
the subject and scopes travel in these two signed headers (an interpretation recorded for review).

Check order: method/path → headers → service → key → freshness → HMAC over the raw body bytes → strict envelope
(duplicate keys, unknown fields, `contractVersion`, `requestId` match, known kind) → owner binding → scope
`chronasense:read`, or the command kind's own write scope (`chronasense:brain-dump.write` / `chronasense:plan.write`)
→ replay nonce → user-scoped domain operation.
No domain data is accessed until authentication, envelope, owner binding, scope and nonce checks pass.

## Execution Review Log (TASK-076)

> Local candidate only (TASK-076, red zone, `approved` gate). Nothing here deploys the Function, the Worker tools
> (TASK-077), the OAuth scope or the TASK-075 rules. The writes need the TASK-075 rules node
> `uid_<uid>/executionReviews` to be installed; without it every write is refused by the database.

One approved review per **waking day**, stored outside the room at `uid_<uid>/executionReviews`
(`days/<date>` head, `summaries/<date>`, immutable `revisions/<date>/r<n>`, `taskIndex/<taskKey>/<date>`,
`seriesIndex/<seriesKey>/<date>/<taskKey>`). Every data decision is the shared TASK-074 model's
(`shared/execution-review-model.js`); DECISIONS #56 (model), #57 (rules), #58 (this API).

**Dates.** Every command and query names its date explicitly; nothing defaults to "today". A review's date is a
waking day in the account's timezone (`rooms/uid_<uid>/settings/timezone`, spelled canonically; never a request
value), not after the local today and at most
400 days old, so a review saved at 02:00 on D+1 for D is valid and a 01:20 bedtime is D's.

### Commands (`/v1/command`, scope `chronasense:review.write`)

| Kind | Parameters (exactly these keys) | `expectedRevision` |
|---|---|---|
| `execution_review_save` | `{ date, review: { facts, ai? }, approval: { approvedByUser: true, approvedVia } }` | `null` |
| `execution_review_correct` | the same + `correctionNote` (required, non-empty) | the current `revisionToken` (`err1:<n>:<hash>`) |

`review.facts` holds the user's facts (sleep, main priority, tasks with status / verbatim `userReason` /
root causes, unplanned work, `unknownItemIds`, completeness, reflection); `review.ai` holds AI interpretation and is
never counted as fact. Each task names its occurrence `{ store, targetId, itemId, planDate }` in **that day's**
authoritative plan (from `get_plan`).

Write path: validate (before any receipt) → receipt claim `serverActionReceipts/<uid>/<actionId>` → read the head →
model decision → plan snapshots from the authoritative plan read model (present, tombstoned and relocated items
are all accepted and snapshotted with their `planState`; an item absent from that day's plan is `NOT_FOUND`) →
**one** multi-path PATCH (head, summary, `r<n>`, task/series index changes incl. removals) with an action token whose
claims bind the action ID and the date → readback. The rules are the compare-and-set: the head revision must be
exactly the previous + 1, so of two concurrent writes from the same revision exactly one commits.

Result: `{ actionId, date, revision, revisionToken, reviewState, changed, previousRevision, coverage: { planItemCount,
reviewedCount, unreviewedItemIds, planDisagreements }, taskKeys: [{ itemId, taskKey }] }`, plus `supersededBy: { revision,
revisionToken }` only when this action's revision was applied and a later revision has since replaced it (read that one
before correcting again).

| Outcome | Response |
|---|---|
| Same `actionId` + same command, applied | the stored result, `idempotentReplay: true` |
| New `actionId`, identical content already stored (a retry of an applied save or correction) | `changed: false`, the **current** token; no new revision |
| Same `actionId`, different command (for `learning_session_prepare`, new material `reachable`/`checkedAt` alone are the same command) | `IDEMPOTENCY_CONFLICT` (`action-id-reuse`) |
| Save when a different review exists | `CONFLICT` (`review-review-exists`, `details.revisionToken`) — use correct |
| Correct with a token that is not current | `STALE_REVISION` (`review-stale-revision`, `details.revisionToken`) |
| Correct with no review for the date | `NOT_FOUND` (`review-review-missing`) |
| A kept `unknownItemIds` entry deleted or moved since (or never in that day's plan) | `NOT_FOUND`, message says what happened and to remove it or review it as a detailed task; `details: { field, itemId, planState }` (caller's index) |
| 21st revision / over-size input or head / range > 31 days / history limit > 30 | `DOMAIN_LIMIT` (`review-revision-limit`, `review-text-too-long`, …) |
| Invalid input (future date, unknown field, AI field in facts, bad occurrence, …) | `INVALID_INPUT` (`review-<reason>`, `details.field`) — before any receipt |
| Write denied by the rules | `FORBIDDEN` (terminal) |
| Outcome unknown (transport failure, unreadable readback) | `PENDING_UNKNOWN` (`review-outcome-unknown`): retry with the same `actionId` and parameters and a new `requestId`; the retry proves the outcome by readback (the head, or its immutable `r<n>` copy if it has moved on) and never writes twice |
| Retry of an action that was applied, then superseded by another session's revision | applied (`idempotentReplay: true`), the result of **its** revision plus `supersededBy` — never `CONFLICT` / `STALE_REVISION`; if the revision list cannot be read, or is missing, empty, malformed or lacks the `r<n>` copy the rules require for the stored head (TASK-078, re-review N5), `PENDING_UNKNOWN` again |
| A stored head that fails its own content hash | `CONFLICT` (`malformed-review-head`); never overwritten |

Model refusals keep the model's code; their `reason` is `review-<model reason>` and `details.reason` the bare one.
Logs, receipts and errors carry codes, IDs and counts only — never review text.

### Queries (`/v1/query`, scope `chronasense:read`; no receipt, no write)

| Kind | Parameters | Result | Reads |
|---|---|---|---|
| `get_execution_review` | `{ date, includeRevisions?: "none" \| "list" }` | `{ date, state, review, unknownFields, revisions?, appDayReview }`; `state` is `missing`, `incomplete` or `complete` (computed: a declared-complete day with an unreviewed plan item is `incomplete`) | head + app Day Review (+ revisions) |
| `get_execution_reviews` | `{ fromDate, toDate }` (inclusive, ≤ 31 days) | `{ days[], missingDates, incompleteDates, completeDates, unreadableDates }` — every date named; a day without a review is `missing`, never failed | one `summaries` key-range read |
| `get_task_review_history` | exactly one of `{ taskKey }`, `{ itemId, target? }` (carry wrappers unwrapped; with `target` the stored item's `carriedFromId` is used), `{ seriesKey }`; plus `limit?` (1–30, default 30), `beforeDate?` (exclusive cursor) | `{ taskKey \| seriesKey, entries[] newest first, nextBeforeDate }` — occurrences survive reschedules and deletions. A page holds at most `limit` entries; a series page holds whole dates only, so its one exception is a first date that alone holds more than `limit` (returned whole, still ≤ 30) | one index key-range read (`limitToLast: limit + 1`) |

`appDayReview` is the app's own Day Review (`rooms/uid_<uid>/reviews/<date>`) echoed **read-only** (`state`
`present` / `absent` / `unreadable` / `unavailable` / `omitted`); it is never merged into or counted as the execution
review. **Response rule:** the review and its revision list are never cut. If the whole body would exceed 64 KiB the
echo is replaced by `{ state: "omitted", reason: "response-size" }`, and an echo text field over 4,000 characters
omits the echo (`field-too-large`); if the review plus the requested revision list alone would not fit, the read is
refused whole with `DOMAIN_LIMIT` (`review-response-too-large`) and is retried with `includeRevisions: "none"` (a
head is capped at 48 KiB, so a review alone always fits). Query errors: `INVALID_INPUT` (`review-date`,
`review-history-selector`, …), `DOMAIN_LIMIT`, `NOT_FOUND` (`plan-item-absent`, history by `itemId` + `target`),
`CONFLICT` (`malformed-review-*`).

## Authority split

| Concern | Mechanism | Module |
|---|---|---|
| Identity binding (TASK-029) | signed subject == `CHRONASENSE_OWNER_SUBJECT` → `CHRONASENSE_OWNER_FIREBASE_UID`, or == `CHRONASENSE_SECOND_SUBJECT` → `CHRONASENSE_SECOND_FIREBASE_UID` → room `uid_<uid>`; anything else `FORBIDDEN` | `src/identity.js` |
| UID validation + custom token | Admin SDK `getUser` / `createCustomToken` | `src/user-scoped-rtdb.js` |
| Domain reads | custom token → `accounts:signInWithCustomToken` → ID token → RTDB REST `?auth=`; existing rules enforce `auth.uid` | `src/user-scoped-rtdb.js` |
| Brain Dump create | action-scoped custom claim → owner ID token → conditional REST create at `bdc1_<uuid>` → exact user-scoped readback; rules require immutable `creationActionId` | `src/user-scoped-rtdb.js`, `src/brain-dump-action.js` |
| Partner plan refresh (TASK-067) | ordinary owner ID token (one per plan command) → conditional REST PUT of the caller's own `uid_<uid>/shared` (ETag) adding or removing `planUpdate` only, read of own `partnerUid` | `src/user-scoped-rtdb.js`, `src/partner-plan-update.js` |
| Nonces / receipts | Admin credential access token → RTDB REST, allowlisted to `serverRequestNonces/` and `serverActionReceipts/` only | `src/infra-rtdb.js` |

No module falls back from user-scoped to privileged domain access (`STOP — AUTHORITY BOUNDARY VIOLATED`);
`test/authority-boundary.test.js` guards this statically and at runtime. Tokens never leave the backend; the
refresh token is discarded unread.

Replay nonce: `serverRequestNonces/chronasense-plugin-worker-v1/<requestId>`, created with an RTDB conditional
`PUT` (`if-match: null_etag`), kept 660 s (the 600 s worst-case replay window + 60 s skew margin) and removed by a
bounded sweep (≤ 50 per request, indexed on `expiresAt`). Brain Dump creates claim
`serverActionReceipts/<uid>/<actionId>` before any domain write. Same ID with a different canonical hash is
`IDEMPOTENCY_CONFLICT`; uncertain outcomes stay `pending_unknown` until the guarded deterministic create and
attributed readback prove the result. ETag compare-and-set protects receipt transitions. Reads create no receipt.

## Configuration (names only — values never enter the repository)

| Name | Kind | Meaning |
|---|---|---|
| `CHRONASENSE_WORKER_HMAC_KEYS` | Secret Manager secret | JSON `{"<keyId>":"<lowercase hex, 32–128 random bytes>"}`; two entries only during rotation |
| `CHRONASENSE_OWNER_SUBJECT` | param | the one allowed Cloudflare Access `sub` |
| `CHRONASENSE_OWNER_FIREBASE_UID` | param | the owner's Firebase UID |
| `CHRONASENSE_SECOND_SUBJECT` | param (default empty) | TASK-029: the second allowed Access `sub`; must equal the Worker's `CHRONASENSE_SECOND_SUBJECT` |
| `CHRONASENSE_SECOND_FIREBASE_UID` | param (default empty) | the second user's own Firebase UID |
| `CHRONASENSE_RTDB_URL` | param | `https://<db>.firebaseio.com` or `https://<db>.<region>.firebasedatabase.app` |
| `CHRONASENSE_FIREBASE_WEB_API_KEY` | param | the project's public Web API key (for the token exchange) |

Any missing or malformed value fails closed (every call refused). Both second-user params empty means owner only.
Exactly one set, either equal to its owner counterpart, or a malformed value refuses every call, the owner's included.

## Tests (local only, no network to production)

```
npm test                                  # from the repo root: includes functions/test/*.test.js
node --test functions/test/*.test.js      # just this package (needs no functions/node_modules)
cd workers/chronasense-conversational-bridge && npm ci && npm test  # thin OAuth/MCP Worker
npm run test:rules-emulator               # real RTDB emulator: private paths, protected capture attribution,
                                          # conditional create, receipt ETags, user-scoped reads;
                                          # includes execution-review-emulator.test.js (TASK-076 end to end),
                                          # which SKIPS with "PENDING TASK-075" only if firebase.rules.json lacks the
                                          # uid_<uid>/executionReviews node. To integrate against an unmerged rules
                                          # build: EXECUTION_REVIEW_RULES=<path to its firebase.rules.json>
```

`functions/node_modules` is only needed to load `index.js` (the Firebase entry); `src/` and its tests depend on
Node built-ins and the packaged shared domain model only.

The standalone `npm run test:auth-claim-proof` gate (from `functions/`) requires the local Firebase Auth emulator
on `127.0.0.1:9099` with project `demo-chronasense-task010`, started using
`test/auth-emulator.firebase.json` and `firebase emulators:start --only auth --project demo-chronasense-task010 --config test/auth-emulator.firebase.json`.
Set `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` for the proof process. It uses an ephemeral local RSA key,
the real Admin SDK `createCustomToken` and Auth emulator exchange, verifies the resulting ID-token claim,
then presents that ID token to the real RTDB emulator rules. It asserts marked create, missing/wrong claim denial,
and the action-token unrelated-path denial. It prints no tokens and contacts no production project. The Auth emulator
does not verify custom-token signatures, so this is claim-propagation and rule-observation proof, not production IAM proof.

## Packaging the shared domain model

A deploy uploads only `functions/`. The backend needs the Brain Dump, plan, calendar and Intelligence domain models,
whose ONLY authority is the corresponding repository-root modules. `functions/shared/` holds
byte-identical GENERATED copies — never edit them; edit the root file, then regenerate:

```
npm run build:functions-shared            # (root) copy the authoritative files into functions/shared/
npm run check:functions-shared            # (root) parity check; also run by npm test, by `npm test` in
                                          # functions/, and by the firebase.json functions predeploy hook
```

The check fails on any drift: a copy differing from its root source (only CRLF vs LF is tolerated), a missing
copy, an unexpected/stale file in `functions/shared/`, or an authoritative module importing a file that is not
packaged. `test/packaging.test.js` also proves a clean copy of `functions/` (no `node_modules`, no tests, no
repository root) resolves and runs.

The local Firebase predeploy hook checks root-to-package parity before upload. Cloud Build then runs the
package-local `npm run build` syntax check, which does not depend on repository-root files outside `functions/`.

## Response size

Each user-scoped RTDB collection response is also limited to 1 MiB of UTF-8 source bytes, measured while
streaming and before JSON parsing. This fixed read model needs complete collections to resolve plan and
recovery authority; a larger collection fails whole with `DOMAIN_LIMIT` (`reason: source-too-large`,
`details.limitBytes: 1048576`). The source cap bounds one fetch independently of the API response cap and
can be revised if the read model changes. No collection is truncated.

§5's 64 KiB maximum applies to responses as well as requests, inclusively (65,536 bytes allowed). It is measured in
UTF-8 bytes of the exact JSON payload `index.js` sends. A complete result that does not fit is refused whole with
`DOMAIN_LIMIT` (HTTP 422, `details.limitBytes: 65536`, not retryable) — never truncated into a partial list.

## Known open items

- **Invoker / rate limits / concurrency:** §13 per-principal and per-action rate limits and bounded concurrency
  are not implemented; the Cloud Run invoker policy is left at the platform default. Both are deploy-time
  decisions.
- **Large Brain Dumps:** a Brain Dump whose complete projection exceeds 64 KiB is currently unreadable through
  the API (`DOMAIN_LIMIT`); pagination/filtering would be a separate contract change.
- **Command route on the deployed URL:** `/v1/command` is tested locally and signed by the Worker. Verify the
  deployed Function URL forwards that exact path before enabling the write tool in production.

## Learning Plans and sessions (TASK-088)

> Local candidate only (red zone, `approved` gate). Nothing here deploys the Function, the Worker tools (TASK-089), the
> OAuth scope or the rules. Without the TASK-088 rules every learning command is refused by the database.

The data are the app's own sync documents, `uid_<uid>/learning/{plans,sessions}` (DECISIONS #62, #64). How a server write
merges with the app, and why, is DECISIONS #66.

### Commands (`/v1/command`, scope `chronasense:learning.write`)

| Kind | Parameters | `expectedRevision` |
|---|---|---|
| `learning_plan_upsert` | new: `{ title, description?, phases?: [{ title, lessons?: [{ title, steps?: [{ title }] }] }] }` | `null` |
| | append: `{ planId, phases: [{ phaseId \| title, lessons: [{ lessonId \| title, steps: [{ title }] }] }] }`. An existing phase or lesson is named by its id alone and must receive something new | the plan's `lrn1:` |
| `learning_session_prepare` | new: `{ planId, stepId, …content, attach? }` | `null` |
| | change: `{ sessionId, …content, attach? }`; an absent field is unchanged | the session's `lrn1:` |
| `learning_session_record_outcome` | `{ sessionId, outcome: { gaps, summary?, difficulties?, evidence? } }`; `gaps` is required and may be `[]` | the session's `lrn1:` |

`content`: `objectives`, `prerequisites`, `tools`, `exercises`, `verification`, `recall` (lists of text),
`materials` (`{ title, url?, kind?, access?: open \| login \| offline, checkedAt?, reachable? }`; `reachable: true` needs `url` and
`checkedAt`), `timebox` (`{ learn?, do?, verify?, teach? }` minutes), `expectedOutcome`.
`attach`: `{ target: { store: calendar \| legacy, id }, itemId, itemRevision }`; it also needs `chronasense:plan.write`.

Limits: titles 300 characters, other text 2,048, lists 64 (outcome lists 20), 300 new nodes per upsert, 720 minutes, 40 KiB per
session, 14 KiB per outcome.

Results (ids, counts and tokens only, never learning text), all with `{ actionId, changed, deleted, superseded, revision,
previousRevision, idempotentReplay }`. `deleted: true`: the change was saved and the record was deleted since (`revision: null`).
`superseded: true`: the change was saved and the record changed again since, so read it before building on `revision`
(`null` if the stored data can no longer be read here).
- upsert: `planId`, `created`, `added: { phases, lessons, steps }`, `nextStepId`.
- prepare: `sessionId`, `created`, `readiness: { status, reasons }` (`null` if the session or a linked plan cannot be read any more), `attachment` (`null`, or `{ state: attached \| not_attached,
  target, itemId, itemRevision, code, reason }`).
- outcome: `sessionId`, `gapCount`.

| Outcome | Response |
|---|---|
| Same `actionId` + same command, applied | the stored result, `idempotentReplay: true` |
| Same `actionId`, different command (for `learning_session_prepare`, new material `reachable`/`checkedAt` alone are the same command) | `IDEMPOTENCY_CONFLICT` |
| Plan, phase, lesson, step, session or item missing or deleted | `NOT_FOUND` (`learning-<what>-absent` / `-deleted`, `plan-item-absent`) |
| Changed since it was read | `STALE_REVISION`, `details.currentRevision` |
| Session already has an outcome | `CONFLICT` (`learning-session-finished`, `learning-outcome-exists`); the identical outcome is `changed: false` |
| Item linked to another session or SOP, or the session to another item | `CONFLICT` (`plan-item-linked`, `learning-session-attached`), nothing written |
| Item changed after the session was stored | applied, `attachment.state: 'not_attached'` with `code` and `reason`. The session keeps a `planItemRef` that reads ignore |
| Item's day has ended | `PAST_TARGET_IMMUTABLE` |
| Stored data malformed or from a newer version | `CONFLICT`; never overwritten |
| Too long, too many, too large | `DOMAIN_LIMIT`, `details` with the limit |
| Saved, then deleted or changed by the owner, on the first call or any retry | applied, with `deleted` or `superseded` |
| Reply lost, and nothing left that proves the write | final `CONFLICT`, `details: { outcome: 'unproven', record: present \| deleted \| absent \| unreadable, currentRevision? }`: neither saved nor not saved is claimed. Read again; if the change is still wanted, use a new `actionId` |
| Outcome not known yet, also because a read was refused (401, 403 or a token refusal) after a write may have landed | `PENDING_UNKNOWN`: retry with the same `actionId` and parameters and a new `requestId` |

Receipt states: `started` → `applied`, `rejected` (nothing was written), `conflict` (unproven), or `pending_unknown`, which a retry
settles. `intent: { at, revision }` is stored before the action's first write, to the learning data or the plan item; `landed: { at }` right after the database acknowledged it or the
document proved it. A receipt with `landed` can only end as `applied`.

### Queries (`/v1/query`, scope `chronasense:read`; no receipt, no write)

| Kind | Parameters | Result |
|---|---|---|
| `get_learning` | none | `plans[]` not yet finished (`revision`, step counts, `nextStep`, `nextStepSessionId`, `carriedGaps` of the plan's latest outcome), `recentOutcomes[]` (10 newest), `finishedPlans[]`, and an `…Omitted` count for each |
| | `{ planId, phaseId? }` | `plan` with every phase, lesson and step id; `sessions[]` (20 newest). A phase that does not fit has `lessonsOmitted`: ask for it by `phaseId` |
| `get_learning_session` | `{ sessionId }` | `session`, `revision`, `readiness` computed now, `step`, `planItem` (found by its link, so a moved or carried item resolves) |
