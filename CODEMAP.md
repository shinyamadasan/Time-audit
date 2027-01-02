# ChronaSense — CODEMAP
> index.html structural reference. Generated 2026-05-07. Update when adding/moving sections.

## TASK-043 / TASK-060 / TASK-061 Household execution home

- `household-my-day.js` mounts `#household-dashboard` above the original tracking tools on normal My Day.
  `mount()` moves the original capture form, explicit unfinished carry controls, and secondary tools;
  it never clones handlers or creates a task store. `planningAndTimer()` displays the existing tomorrow
  preparation, planning streak and guarded active tracking strip; `captureAccount()` fences page-only
  unsent drafts by account. `ownTasks()` uses `PlanAuthority`, `todayGuidedAction()` and the existing
  Start/Stop/Done handlers. `partnerTasks()` shows consent-gated incomplete shared tasks and shared
  completion progress, with completed rows expandable. `remember()` formats existing CommitmentsModel
  projections through the bound CommitmentsRepository. `food()` bounds prepared meals to three and links
  to Meal Prep; it never renders pantry inventory. `#household-secondary` retains tracking/timeline,
  planning, routines, reviews and other original tools. Root `household-my-day.css` defines this layout.
- `household-my-day-model.js` validates food and partner state; stale/denied/mismatched state carries no
  usable records. `partnerSharedReadState` in storage.js fences the current partner listener.
- `household-food-source.js` is the existing separate-auth, read-only Meal Prep adapter;
  `household-meal-config.js` configures it only on https://shinyamadasan.github.io.
  `meal-ready-food.js` supplies the existing prepared-meal ranking. Sign-in and sharing remain explicit.
- `partner-view-model.js` projects full tasks only with `settings.partnerShareDailyTasks`; Settings ›
  Partner retains `setPartnerDailyTaskSharing()`. TASK-118 (DECISIONS #81): beside it in index.html, `PARTNER_SEES` (one line per
  thing that is sent), `renderPartnerSees()` (`#partner-sees`), `askWhatPartnerSees()` (what the server really has: partner, record,
  saved tick), `watchPartnerSees()` (listens only while the card is on the screen). Look:
  `.partner-settings`, `.partner-share-daily`, `.partner-sees*` in `partner-view.css`. **Whoever adds a field to `/shared` or
  `/public` adds its line there**; `tests/partner-sharing-text.spec.js` fails otherwise (hosted CI, no Meal Prep). Generic `sendNudge()` is short-lived in-app
  encouragement, not dependable task delivery; task-specific nudges remain separately scoped.
- TASK-124 (DECISIONS #87) and TASK-160 (#105): `publishSharedAccountability()` (storage.js) sends the frame of `buildSharedPayload()` (who, which day, when) and, only with sharing ON, `buildPartnerViewProjection()` (list, previous day,
  planning numbers). Sharing OFF is the frame alone. The whole record is written each time, so what an older version put there goes. `sharedRecordKeepingPlanning()` keeps the last good numbers while they are not known.
  `validatePartnerViewProjection()` gives null without the consent mark. `OLD_PAGE_NOTE_TEXT`: a fixed line for versions that still have "View day". `_sharedDayMark` (storage.js): logged time moves the time of the last update, never sent itself.
  `sharingChoiceHeard()`: the server's choice is known, for this account, since the last connect. `sendSharedDay()`: the only sender of the day, a transaction, because the SDK repeats a set() after a reconnect. `partnerEntriesKnown()` (TASK-141): her
  entries are here from the server, so the state of a task may go; `partnerEntriesLoaded(link)` is called by `markAccountingConfirmedSync()` (index.html) and publishes then. index.html: `sharesDay()` (is any of the day in the record), `removeOldDay()` (the
  Settings card replaces an old form, once per record), `holdsOldFields()` (shared-accountability-model.js) tells an old form; `watchPartnerSees()` asks every minute. Tests with the version before: `tests/partner-older-version.spec.js`.
- Tests: `tests/household-my-day.spec.js` with `tests/household-env.mjs` uses synthetic identities and
  real RTDB/Meal Prep emulators; Node model/config suites remain registered in npm test.
- TASK-067 partner plan refresh: `partner-plan-update-model.js` (ES module, `globalThis.PartnerPlanUpdateModel`;
  mirrored to `functions/shared/`) owns `/shared/planUpdate`: `buildPartnerPlanUpdate`, `validatePartnerPlanUpdate`,
  `isPlanUpdateCurrent` (viewer-day + `basedOn` binding), `partnerViewAlreadyShows`, `samePlanUpdateContent`.
  `functions/src/partner-plan-update.js` `refreshPartnerPlanUpdate()` runs after every Action API plan command
  (`action-api.js` step 7, best-effort, `PLAN_REFRESH_KINDS`, via `refreshPartnerPlanUpdateWithin()` under
  `REFRESH_BUDGET_MS`): read own `/shared` + ETag → settings (consent; daily list only) → `createPlanRead().read(undefined,
  {recordOrder:true})` (reads prefetched in parallel) → one conditional PUT that adds planUpdate, or REMOVES it when the
  app view already shows the plan (set keyed by id) or sharing is off. `user-scoped-rtdb.js` `readOwnPartnerLink`/
  `readOwnSharedWithEtag`/`putOwnSharedIfMatch`/`removeOwnPlanUpdateIfMatch` (`ownPartnerNodeUrl`: `uid_<bound
  uid>/partnerUid|shared` only) and `withRequestTokenScope()` (one ordinary owner token per plan command). storage.js
  `initPartnerSharedListener` sets `partnerPlanUpdateShared`; `HouseholdMyDayModel.partner({update})` →
  `fromPlanUpdate()` (`source:'plan-update'`, Planned/Done rows); `household-my-day.js` `partnerTasks()` renders it.
  TASK-104 (DECISIONS #73): from the publisher's midnight to their noon `HouseholdMyDayModel.partner()` returns the immediately
  previous day's plan as its own state `previous` ({dateKey, today, items}; Done/Planned rows), never `ready`: `notCurrent()`,
  `dayBefore()`, `hourIn()`, `planRows()`, `validItems()`. `partnerTasks()` names the day (`weekday()`). Only that card reads
  the model. Browser tests: `tests/partner-plan-after-midnight.spec.js` (household env with `meals: false`, runs in hosted CI).
  TASK-105 (DECISIONS #74): beside an EMPTY current day and before noon each publisher also sends `previousDay` ({dateKey, tasks}):
  index.html `partnerPreviousDay()` → `PartnerViewModel.buildPartnerViewProjection({previousDay})` (`partnerView.previousDay`);
  the Function's `previousDayFor()` with `plan-read.js` `dayAtNoon()` → `planUpdate.previousDay`. One send rule: `keptPreviousDateKey()`
  in `partner-plan-update-model.js`. Viewer: `previousDayOf()` in `HouseholdMyDayModel`. While My Day shows a past day,
  `household-my-day.js` `refresh()` still updates the hidden partner card. Tests: `tests/partner-plan-empty-day.spec.js` (her real app).
  The app's `.set()` removes planUpdate. Tests: `partner-plan-update-model.test.js`,
  `functions/test/partner-plan-update.test.js`, `partner-plan-update-emulator.test.js`, household spec TASK-067 case.
- TASK-107 planning numbers (DECISIONS #76): **`planning-numbers.js`** (pure ES module, `globalThis.PlanningNumbers`):
  `computePlanningNumbers()`, `planCutoffMs()` (Plan-by deadline, else noon), `planningDateOf()`, `handMadeItemTime()`, `donePercent()`, and the
  words `planningStreakText()` / `planningBestText()` / `planningUnknownText()` / `planningWindowText()`; `removedBeforeCutoff()` alone decides about removed tasks. `PlanAuthority.planningNumbers()` (→ `planningDays()`, `planningCache`) feeds every screen:
  index.html `planningStreakForDisplay()` (plan strip, `renderPartnerCard()`, My Day header; elements marked `data-planning-streak` are kept in step
  by `household-my-day.js` `planningAndTimer()`), Settings (`plan-by-deadline-ui.js`) and the My Day card `#household-numbers` (`planningCard()`,
  `planningNumbers()`, `numbersColumn()`). Shared as `partnerView.planning`: index.html `partnerPlanningNumbers()` →
  `PartnerViewModel.buildPartnerPlanning()` (send and read) → `HouseholdMyDayModel.partnerNumbers()`. Late completions:
  `TaskCompletions.settled()` / `settledVersion()` / `checked()` (repeats a failed check itself). **When they may be sent:** storage.js `planStoresLoaded()`,
  `planningMayBeSent()`, `planningHistoryState()` (own card: loaded / cached / loading), `planningSourcesChanged()` (called by the settings/plans/planFences
  listeners and by `historyLoaded()` of the calendar, operational and deadline sync bridges). Full storage: `keepRemoteCopy()` (storage.js), `isStorageFull()`
  (personal-day-boundary-repository.js), `historyKept()` (calendar and boundary bridges); until then `PartnerViewModel.sharedUpdateKeepingPlanning()`. Tests: `planning-numbers.test.js`, `tests/planning-numbers.spec.js` (runs in hosted CI; `watchDatabase()` there lists every write to `/shared` and can hold back the plans).

- TASK-116 My Day in the morning (place, look and wording only; no stored value, rule or number of its own):
  - `household-my-day.js` `mount()`: `.household-column` = `#household-mine` (with `#household-add`: `#household-add-button`, `#household-add-form`), `#household-yesterday`, the toolbar.
    `ownTasks()` makes "+ Add a task for today" the main button only while the day is empty and nothing runs. `placeTimeline()` moves `#timeline-details` in front of the closed tools on a
    day that is not today, and back. `HouseholdMyDay.openTools(id)` opens a tool in the fold.
  - `planning-continuity-ui.js` fills both places. `addForToday()` opens the one task form with `state.itemForm.host = 'today'` (short: `.pc-more-fields` holds day, time and details).
    `yesterdayHtml()` = "Not ticked on <weekday>", from the same `rawStaleUnfinished()` / `staleUnfinished()` as Unfinished, for `PlanAuthority.previous()`; a row ticked while the card is shown
    keeps its place with Undo. `fillLateTicks()` fills the `.command-late` slots that `daily-command-center.js` `enhanceRow()` puts where a past day had a greyed-out "Mark done".
    `paint()` / `paintRows()` write only changed HTML and keep typed text, focus and (for a ticked row) height. `noticeHost()` puts the "Completion saved" message in `#status-dock`
    (seen on My Day only; planning-continuity.css sends `.toast` to the top meanwhile). `followToday()` moves an open add form to the new day and says so. `closeEmptyForm()`: Escape. `refusalText()`: plain words for a refused tick or Undo; the code stays in `data-reason`.
  - While the account or its plans load, `refresh()` → `holdBack()` sets `#household-dashboard.is-loading`, once for each start and 3 s at most; household-my-day.css hides the cards, so none jumps when the data arrives.
    The timer strip is never hidden (Hard Rule 8).
  - TASK-156 (DECISIONS #101): `planning-continuity-ui.js` `startEarlierToday()` / `undoEarlierMove()` (▶ on yesterday's rows, `completionRowHtml(..., {start})`); `daily-command-center.js` `startRefusal()`; `sopItemKey()` in sop-ui.js, `dropOtherAccountToast()` in index.html (called by `rebindAccountLocalState()`).
    `household-my-day.js` lists every undone task, `#household-rest` only completed ones. Tests: `tests/start-any-task.spec.js`.
  - `daily-command-center.js`: `#unfinished-carry` now lists only priorities whose own time still runs past midnight; the card offers all others (`unfinishedFromYesterday`, `addUnfinishedToToday`).
  - Tests: `tests/my-day-morning.spec.js`.

- TASK-115 speed, three parts, one commit each (DECISIONS #80):
  - A, accounting reads: `accounting-command.js` `waitingSnapshot(owner)` = `snapshot()`, or null while no command of that owner waits on this device. It looks at the
    page-held captures and the intake slots on every call, and parses the record only if its text is not the one last found with an empty queue (`idleRaw`). Any new place
    where a command can wait must be added there. index.html `ordinaryProvisionalState()` starts with it. `runningPlanItemId()` (index.html, beside
    `timerRunsForPlanItem()`) names the plan item of the running ordinary timer; a list asks once per refresh (`household-my-day.js` `ownTasks()`), not once per row.
    Tests: `accounting-idle-read.test.js`, TASK-115 cases in `tests/my-day-daily-workflow.spec.js`.
  - B, Settings: `renderSettings()` counts the entries per day in one pass for "Clear a day". Test: `settings-day-counts.test.js` (runs the function itself).
  - C, plan sync: `calendar-plan-sync.js` `mergeDownload()` merges all days of one download, then calls `onRemoteChange` once in the same turn. Internal subscribers (`onRemote`) still
    hear every day; an activation is never held back. Test: `calendar-plan-sync.test.js`.

## TASK-074 Execution Review Log (P0) — shared model

Spec: `D:/ChronaSenseResearch/EXECUTION_REVIEW_LOG_AUDIT_20261213.md`; DECISIONS #56. NOT loaded by the app (no served
file references it; zero startup cost). Data path (written by TASK-076 only): top-level `uid_<uid>/executionReviews/`
(`days/<date>`, `summaries/<date>`, `revisions/<date>/r<n>`, `taskIndex/<taskKey>/<date>`,
`seriesIndex/<seriesKey>/<date>/<taskKey>`), never inside `rooms/`.
- **`execution-review-model.js` (NEW, pure ES module, no Firebase/DOM/clock; mirrored to `functions/shared/` by
  `scripts/functions-shared.mjs`; imports `plan-tomorrow-model.js`, `plan-item-origin.js`,
  `personal-day-boundary-model.js`)**:
  - Validation: `validateReviewInput` (facts / ai / approval; explicit nulls; canonical order; byte cap),
    `validateReviewDate`, `validateDateRange`, `validateCorrectionNote`, `parseOffsetInstant`, `localDateTimeOf`,
    `normalizeSeriesKey`, `normalizeHistoryLimit`.
  - Identity + hashing: `canonicalJson` (RFC 8785 = `functions/src/canonical-json.js`), `canonicalByteLength`,
    `canonicalReviewContent`, `canonicalReviewHash`, `revisionToken`, `parseRevisionToken`, `rootItemIdOf`,
    `taskKeyFor`, `occurrenceKey`.
  - Record: `normalizeTaskSnapshot`, `computeCoverage`, `deriveReviewState`, `buildReviewHead`, `projectSummary`,
    `projectTaskIndex`, `projectSeriesIndex`, `buildReviewPatch`, `headMatches`.
  - Wire: `pruneForWire`, `headToWire`, `normalizeWire`, `unknownFactFields`, `normalizeSummaryWire`.
  - Decisions + reads: `decideSave`, `decideCorrection`, `summarizeRange`, `taskHistoryPage`.
  - Errors: `ExecutionReviewError`, `isExecutionReviewError`, `EXECUTION_REVIEW_ERROR_CODES`. Constants:
    `TASK_STATUSES`, `ROOT_CAUSES` (v1), `DISPOSITION_KINDS`, `COMPLETENESS_VALUES`, `PLAN_STATES`, `REVIEW_STATES`,
    `LIMITS`, `SERIES_KEY_RE`, `TASK_KEY_RE`, `REVISION_TOKEN_RE`, `UNPLANNED_ID_RE`, `EXECUTION_REVIEW_ROOT`,
    `DEFAULT_REVIEW_TIMEZONE`.
- Tests: `execution-review-model.test.js` (npm test); `npm-test-wiring.test.js` TASK-074 case.
- **Rules (TASK-075, DECISIONS #57)**: `scripts/firebase-rules-builder.mjs` `executionReviewRules()` generates
  `rules.$userNode.executionReviews` in `firebase.rules.json` (owner-only `.read`; record-level `.write` only for the
  date-bound `execution_review` action token; revision CAS + linkage; closed, LIMITS-bounded shapes on the head and its revision copy alike; a token cannot write two consecutive revisions (#57 known limit 6); regexes only on record keys, see #57 on emulator heap) from 18 `review*`
  named predicates in `PREDICATES`. Fixtures: `fence-rules-fixtures.js` `reviewToken`, `reviewWrite` (real model patch),
  `sampleReview`, `reviewsAt`. Tests: `firebase-rules-emulator.test.js` / `firebase-rules-mutation.test.js` /
  `firebase-rules.test.js` TASK-075 cases. The rules hash is also pinned in `accounting-capability.js` `CAPABILITY.rulesSha256`.

### TASK-088 Learning commands and queries — Functions (DECISIONS #66; API in functions/README.md)
- `functions/src/learning-action.js` (NEW): `learningAction` (`learning_plan_upsert`, `learning_session_prepare`,
  `learning_session_record_outcome`): receipt (`intent` before, `landed` after the write), observe → `stampLocal` → conditional PUT; `withDoubtfulReads` (a refused read is
  unknown once a write may have landed); `attachItem` links the plan item;
  `learningPlanIdFor`, `learningSessionIdFor`, `replayLearningResult`, `SESSION_MAX_BYTES`, `OUTCOME_MAX_BYTES`.
- `functions/src/learning-query.js` (NEW): `getLearning`, `getLearningSession`, and the shared `readLearning`, `openLearning`,
  `learningRevision` (`lrn1:`), `readinessOf`, `stepOf`, `findStep`, `pickLinkedItem`.
- `functions/src/user-scoped-rtdb.js`: `readLearningWithEtag`, `putLearningIfMatch`, `learning` token claims,
  `MAX_LEARNING_BODY_BYTES`. `plan-read.js`: `itemsLinkedToSession`. `plan-mutation-action.js`: `readPhysical`, `writePhysical`,
  `withoutLock` are now exported. `envelope.js`: `learningParameters`, `LEARNING_LIMITS`. `service-auth.js`: the new scope.
- Rules: `scripts/firebase-rules-builder.mjs` `learningRules()` `actionWrite` / `actionRead` (six `learningAction*` predicates).
- Tests: `functions/test/learning-{action,query}.test.js`, `learning-support.js`; root `learning-action-emulator.test.js`
  (real rules, REST and SDK; the app's sync bridge is the second writer).

### TASK-076 Execution Review Log — Functions commands and queries (DECISIONS #58; API in functions/README.md)
- `functions/src/execution-review-action.js` (NEW): `executionReviewAction` (the `execution_review_save` /
  `execution_review_correct` handler: validate → receipt claim/replay → hash-verified head → `decideSave` /
  `decideCorrection` → `daySnapshots` via plan-read → one `patchExecutionReview` → readback proof), `replayResult`,
  `isRevisionList` (TASK-078 / re-review N5: a revision list is trusted only when it holds the required `r<n>` copy).
- `functions/src/execution-review-query.js` (NEW): `getExecutionReview`, `getExecutionReviews`,
  `getTaskReviewHistory`, `readHeadRecord`, `appDayReviewEcho`, `revisionList`, `seriesHistoryPage`,
  `reviewApiError`, `malformedReview`, `REVIEW_RESPONSE_BUDGET`, `APP_REVIEW_TEXT_MAX`, `REVIEW_HISTORY_MAX`.
- `functions/src/user-scoped-rtdb.js`: `readExecutionReviewHead`, `readExecutionReviewRevisions`,
  `readExecutionReviewSummaries`, `readTaskReviewIndex`, `readSeriesReviewIndex`, `patchExecutionReview`
  (path allowlist `reviewPatchPathOk`), `readAppDayReview`; `execution_review` token claims.
  `functions/src/plan-read.js`: `dayTarget`, `itemsWithState`. `envelope.js`: `COMMAND_KINDS` / `QUERY_KINDS` entries,
  `reviewParameters`, `REVIEW_REVISION`. `service-auth.js`: `chronasense:review.write`.
- Tests: `functions/test/execution-review-{action,query}.test.js`, `execution-review-support.js`; root
  `execution-review-emulator.test.js` (in `test:rules-emulator`; skips until the TASK-075 rules node exists).

### TASK-077 Execution Review Log — Worker MCP tools (workers/chronasense-conversational-bridge)
- `src/mcp.js`: `REVIEW_READ_TOOLS` (`get_execution_review`, `get_execution_reviews`, `get_task_review_history`),
  `REVIEW_WRITE_TOOLS` (`execution_review_save`, `execution_review_correct`), `REVIEW_WRITE_SCOPE`
  (`chronasense:review.write`), description rule strings `REVIEW_DATE_RULES` / `REVIEW_FACT_RULES` /
  `REVIEW_RETRY_RULES`, `REVIEW_MAX_REQUEST_BODY_BYTES` (60 KiB, review writes only; `MCP_MAX_REQUEST_BODY_BYTES`
  8 KiB for every other tool). Input and success-output schemas are `strictObject` (output coupling: DECISIONS #60).
- `src/action-client.js`: `COMMAND_SCOPES` / `KNOWN_SCOPES` entries for the review kinds. `src/index.js`:
  `scopesSupported` + consent wording for review.write (not in the connect-time required scopes).
- Tests: `test/execution-review.test.js` (Worker npm test).

### TASK-089 Learning — Worker MCP tools (workers/chronasense-conversational-bridge; DECISIONS #67)
- `src/reachability.js` (NEW): `checkMaterials`, `PROBE_LIMITS`, `PROBE_USER_AGENT`; `refusal` is the one address rule, applied to every hop.
- `src/mcp.js`: `LEARNING_READ_TOOLS`, `LEARNING_WRITE_TOOLS`, `LEARNING_WRITE_SCOPE`, `registerLearningWrite`, `learningAnswer` (success
  text), `learningFailure` (unknown / unproven / earlier_attempt), `retryUnknown`, `ownHosts`. `commandFor` is shared with `registerWrite`.
- `src/action-client.js`: the three kinds in `COMMAND_SCOPES`, the scope in `KNOWN_SCOPES`. `src/index.js`: consent wording.
- Tests: `test/learning.test.js` (over the TASK-088 store double), `test/reachability.test.js`.

### Execution Review forward-fix Worker (runbook sec. 9.1, owner decision R1; workers/chronasense-conversational-bridge)
- `src/mcp.js`: variants `FULL_WORKER` (default) / `REVIEW_TOOLS_HIDDEN`, the optional last argument of
  `createReadServer`, `requestBodyLimit` and `handleMcpRequest` (hidden: no review or learning tool registered, 8 KiB cap always).
  Scopes are not part of the variant. `src/index.js`: `createWorker(variant)` (default export = `createWorker()`),
  `createOAuthWorker(OAuthProvider, variant)`. `src/forward-fix.js` (NEW): entry = `createWorker(REVIEW_TOOLS_HIDDEN)`.
- TASK-099 (DECISIONS #70): `src/mcp.js` `LEARNING_ONLY` + `src/learning-only.js` (NEW entry) = learning on, review off, 16 tools.
  `scripts/deploy.mjs`: `VARIANT_FLAGS` (`--learning-only` / `--forward-fix` / `--full`, no default), `LEARNING_ONLY_ENTRY`,
  `LEARNING_ONLY_MESSAGE`, `secondSubjectProblem`, `deployPlan` (all checks before anything runs). Release and rollback:
  `docs/LEARNING_RELEASE_RUNBOOK.md`.
- `scripts/deploy.mjs`: `--forward-fix` → `FORWARD_FIX_ENTRY` + `FORWARD_FIX_MESSAGE` in `wranglerArgs`;
  `npm run check:bundle:forward-fix`. `argvProblem` (review N1): only `ACCEPTED_FLAGS`; unknown args and npm-swallowed
  flags (`NPM_SWALLOWED_ENV`) exit 2 before vars/wrangler; `main` exported. Tests: `test/forward-fix.test.js`,
  `test/deploy-argv.test.js`.

### TASK-078 Execution Review Log — acceptance, docs, release runbook (DECISIONS #60)
- `scripts/execution-review-acceptance.mjs` (NEW): `AT_MAP` (AT1–AT17 → suite + test-title prefix), `SUITES`,
  `parseTap`, `judge`, `CAPABILITY_FILES`, `parseExpectPins`, `ciPinsFrom`, `judgePins`, `judgeServedDelta`; runs the
  suites sequentially, then AT15 (rework 1, rebase-proof): recomputed pins = the commit's ci.yml (= `--expect-pins`),
  rules pin = the capability constant, and against `--base` (default origin/main, from the merge-base;
  `--require-rebased`) the only served change is the `rulesSha256` constant in `accounting-capability.js` (root +
  `www/`); writes `AT_MAP.md` / `at-map.json` (default `.acceptance/execution-review/`, gitignored). Unit test:
  `scripts/execution-review-acceptance.test.js` (npm test).
- `execution-review-conversation-emulator.test.js` (NEW, root, `test:rules-emulator`): Worker MCP handler → signed
  Action API → Functions → RTDB emulator under the real rules → readback (save, lost answer + same-id retry,
  whole-day correction, range, history, overnight, unplanned, unreviewed ≠ missed, 20 max-size revisions).
  Needs the Worker's node_modules (CI rules job installs them).
- Docs: `docs/CHRONASENSE_ACTION_API_V1.md` §16, `docs/EXECUTION_REVIEW_CONVERSATION_PROTOCOL.md`,
  `docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md` (on hold, DECISIONS #70; the copy in D:/ChronaSenseResearch is outdated),
  Worker README (review tools, review.write step-up).

## TASK-065 self-recovering timer commands (M2)

Design: `D:/ChronaSenseResearch/M2_DESIGN_20261207.md` (owner Q1–Q4). Kill switch: localStorage
`ta3-accounting-flag-no-auto-settle=1` restores the pre-M2 behaviour (no classifier; Keep server as before).
- **`timer-command.js` (NEW, classic script after `accounting-command.js`, attaches `globalThis.TimerCommand`)**: pure,
  no I/O. `kind(op)` (start/stop/resume/takeover/ping/automatic-log), `domain(op)` / `disjoint(a,b)` (paths a command
  writes), `landing(op, R)` (L-exact / L-id / N1 never sent / N2 created entry absent / N3 revision slot taken / U),
  `sameSession`, `auxNeutral`, `timeNeutral`, `basisOf`, `uncoveredIntervals(start, end, R)`, and
  `classify(op, R, ctx)` → `{outcome: applied|rebase|superseded|held, reason, proof, span?, uncovered?, serverTimer}`
  or `null` (not a stale timer command: previous behaviour). `breakEndConfirmed` checks the original Break
  entry and successor revisions when an offline End returns (TASK-086, DECISIONS #65). Unit tests: `timer-command.test.js`.
- **`accounting-command.js` `createCoordinator`** gains options `classify`, `domain`, `retain`, `settleProjection`.
  In `settleOne`: a stale conflict / refused send / sealed-basis change goes through `verdictFor` → rebase (re-plan
  with `op.replan`), `settleStale` → `settleSuperseded` (archive + read back, durable marker
  `resolution: archive-unconfirmed-start|superseded-command` + `evidence`, fence, re-read, `fenced-reconciled` with
  `settledWrites:{}`; resumes from the marker) or `holdOperation` (archive first, then `hold` + `replannable:false`,
  stays in `queue`; `heldOriginal` reconstructs the exact pre-hold record). `reclassifyHeld` (≤1/min). `drainLocked`
  skips held commands; a dependent of a held command proceeds only when `disjointDomains`, else it is held
  (`held-predecessor`). New public `resolveHeld(id, 'archived-by-user'|'logged-by-user')`. `submit` reports
  `status: held|superseded` for the caller's own command. `HOLD_FIELDS`. Tests: `timer-command-coordinator.test.js`
  (incl. 7e86d4a's coordinator over an M2 envelope).
- **index.html, accounting section (~2916–3215)**: `accountingHeld`, `accountingAutoSettle` (kill switch);
  `AccountingHistoryArchive.readOne`; `retainAccountingOriginal`, `projectSettledAccounting`,
  `classifyAccountingCommand`, `accountingRebaseProven`, `rebaseAccountingInput`, `scheduledSlotCoveredIn` (Q4);
  coordinator wiring; gates (`accountingHasPending`, `accountingPendingStop`, `ordinaryCaptureAllowed`,
  `ordinaryCaptureSettles`, `ordinaryProvisionalState`, `timeAckBlocks`, `accountingCommandDependency`) ignore held
  commands; scheduled-log prepare returns `superseded` when the slot is covered in R.
- **index.html, status (~4556–4760, before `renderTimeAckStatus`)**: `accountingOnlyUnsent`, `accountingUnsentIsShown`, `accountingOnItsWay` (when the notice stays quiet, DECISIONS #100), `accountingWriteRefused` (the 2 seconds of a refusal; `accountingCoordinator()` wraps the transport's `patch` so that the notice looks at the answer at once),
  `accountingKeepServerOffered`, `accountingCommandActivity` / `accountingCommandEntry` / `accountingCommandLabel`,
  `accountingReviewItems`, `renderAccountingReview` (`#accounting-review`, created after `#time-ack-status` in
  `#status-dock`), `accountingReviewButton`, `dismissAccountingNotice` (`ta3-accounting-dismissed:<owner>`),
  `resolveAccountingHeld`, `logAccountingKept` (Q2: one retro entry, id = span end, event key `kept:<id>`).
  `renderOrdinaryProvisional` clears its stale status line once the provisional command settled.
- **T3 one-press Stop**: `todayGuidedAction` (remote branch, `remoteStop`) and `renderTodayActionStrip` show
  `#today-action-stop` ("Stop") beside "Take over" for a running non-Focus session owned by another device (the
  active-device banner stays hidden by CSS); `stopAndLog` (~5175) then takes the generic staged `stop-and-log` path
  (logs from the confirmed start, CAS on the server timer) instead of refusing.
- `focus-mode.js` `restoreFocusProducer`: held commands are not part of the producer lineage.
- **Rework after independent review (must-fix 1–7)**:
  - `timer-command.js`: `peerOvertook(op, R, basis)` (Q1 proof: newer timer revision, another op id, written by another
    device), `gapsIn(span, R)` (every gap, no tolerance), `isFocus`; `classify` returns `gaps` (all) + `uncovered`
    (longest). Start/Resume/Takeover: archived only if N1/N2/N3 AND `peerOvertook`; otherwise held
    (`outcome-unknown`, `not-overtaken-by-peer`). A server-source conflict of a non-Focus timer command is held
    (`timer-command-conflict`), never a Keep-server conflict.
  - `accounting-command.js` `createCoordinator` options `uncovered(span, R)`, `audit(R, op)`, `cancellable(op)`;
    `retain(owner, record, slot)` returns the copy READ BACK and `archived()` compares it byte for byte (`exactCopy`).
    The exact original goes to its own slot (`'original'`) before any automatic change (settle, hold, rebase,
    applied-adopt). `resolveLogged` (held command → `logged-by-user` only when its span is covered on a fresh read;
    resumes after a crash via `keptEvent`), post-fence coverage `recheck`, post-ACK `audit`; `cancel` refuses held,
    settling and non-`cancellable` heads.
  - index.html accounting section (~3086–3336): `AccountingHistoryArchive.putOriginal/readOriginal` (key
    `<owner>\u0000original\u0000<id>`, owner index `<owner>\u0000original`); `accountingUnionWithin`,
    `accountingCoverageRaw` (the one coverage rule), `scheduledSlotCoveredIn` (Q4: full tracked-work coverage, else
    template union ≥ 50 %), `prepareKeptLog`, `prepareRemoteStop` (one-press Stop planned from R at send time),
    `auditAccountingWrite`.
  - index.html status (~4722–4960): `accountingKeepServerEligible` (Focus or non-timer only; re-checked in
    `timeAckUserAction(kind, headId)`), `accountingLocalCoverage`, `accountingGapsNow` (`ACCOUNTING_KEPT_MIN_MS`),
    `accountingReviewItems` (held, audit, automatic notices; loggable items never age out), `logAccountingKept`
    (one entry per current gap, `inputExtra.keptLog`).
  - index.html `stopAndLog` (~5384) → `stopRemoteSession` (~5433) for a session owned by another device
    (`inputExtra.remoteStop`).
  - `household-my-day.js` timer card: `#household-timer-stop` ("Stop") beside "Take over" for a remote non-Focus
    session (`guided.remoteStop`); `household-my-day.css` 44 px card buttons.
  - Same card, own running session (TASK-148): `clockText`, `tickRunning`, `showRunningSince` write the time with seconds in
    `#household-timer-elapsed` (start from `longTimerShownStart()`, or from the Start that waits); `focusOnRunning` is its Focus button
    (`enterFocusMode({ fromCard })`, or `LearningUI.startFocus(id, options)`). `fromCard` uses the options `ready` and `room` of `stageAccountingChange`. The top Focus button calls `focusTodayAction()`, the one
    on "Do first" `DailyCommandCenter.startTask(…, true)`. Tests: `tests/my-day-quick-focus.spec.js`.
  - Press a task to edit it (TASK-150): `taskCopy(…, edit)` makes name and meta one button; `editHost` (`#household-edit-form`) is the one place of the
    form and is kept in the row of its task by `ownTasks()` (around `drawTasks()`), which also hides the top Focus button while "Do first" has one. `focusTask(id)`
    gives the keyboard back. In `planning-continuity-ui.js`: `editInRow`, `editedInRow`, `refreshForm` (from `showView`), `openHost`, `unsaved`/`keepUnsaved`
    (one form, typed text is never replaced), `closeForm`/`leaveForm`, `editsStored`/`freshForm` (changes from another device), `ignoreSecondTap`. Tests: `tests/my-day-press-to-edit.spec.js`.
  - Start link (TASK-151, DECISIONS #98): `focus-link.js`, the last deferred script. `read` (address), `look` (waits), `judge` (refuse, wait, show or go on), `costs` (what the question names), `ask` (the question, `#focus-link-dialog`), `start`; `enterFocusMode({ still })`, `LearningUI.sessionMissing`, `LearningUI.placeLost`.
    Tests: `tests/focus-link.spec.js`, `tests/focus-link-devices.spec.js`.
- **MF6 backed-up fallback (owner decision 2026-12-09)**:
  - `accounting-command.js` `createCoordinator`: option `spanOf(op, observedAt)`; `verdicts` map + public
    `verdictOf(id)` (in memory: null = M2 found no verdict); `originalId`, `spanFor`; `dependentsOf(state, id)`;
    `keepServerBackedUp(state, op, context)` (fresh read under the lock → refuse `inspection-unconfirmed` /
    `classified` / `sendable` / `archive-unconfirmed` with nothing changed; archive the original + every dependent
    `'original'` slot byte-exact; landed → adopt as applied; else `settleSuperseded` with disposition
    `kept-server-by-user`). `cancel` takes it when `cancellable(op) === 'backed-up'`. A superseded marker resumes in
    `settleOne` and the drain even on a `cancelling` command; an `accepted` command ignores a later fence.
  - `timer-command.js`: `classifiable(op, reason)`, `spanOf(op, observedAt)`, `isFocus` exported.
  - index.html status (~4720–4960): `ACCOUNTING_TRANSIENT_REASONS`, `accountingKeepServerEligible` (returns
    `'backed-up'`), `accountingKeepServerFallback`, `accountingKeepServerToast`, `confirmAccountingKeepServer`
    (`#keep-server-dialog`, "Use the saved version?"); `renderTimeAckStatus` opens it for a backed-up head;
    `accountingCoverFor` (coverage + entries of the command's own activity); `accountingReviewItems` lists a
    `kept-server` record only while it has uncovered gaps; `accountingCommandLabel` names Save / Undo.
- **TASK-066 (owner 2026-12-09)**:
  - (a) Quick Save backwards clock: `_doQuickSave` (Quick Log section) refuses before capture when now < the block
    start and its reducer refuses an extension that would end earlier (`clockBehind` toast); `draftAutoLogBlock`
    returns null instead of shortening an entry.
  - (b) `timer-command.js` `recover(op, R, ctx)` (pure; `ADDITIVE`, `CLOCK_REASONS`, `addedEntries`, `sameWork`):
    superseded `unclassified-covered` / held `clock-behind` / null. `accounting-command.js`: option `recover`,
    `recoverStale(state, op, context, raw, reason)` called only where `verdictFor` returned null (planning conflict,
    sealed `original-source-changed`, refused PATCH); an unverified archive resets `verdictOf` to null (fallback
    stays). index.html: `recoverAccountingCommand` (next to `classifyAccountingCommand`), coordinator wiring,
    `ACCOUNTING_HOLD_TEXT['clock-behind']`, notice text for `unclassified-covered` in `renderAccountingReview`.
  - (rework after the independent re-review, 2026-12-09) ONE clock guard, index.html just above
    `stageAccountingChange` (~4085–4158): `ACCOUNTING_CLOCK_CHANGES`, `ACCOUNTING_CLOCK_ANCHORS`,
    `accountingClockFloor(frame)` (block start, Away/Break start, newest confirmed entry of the running session),
    `accountingClockFrameOf(raw)` (the server's view), `accountingEntryChanges`, `accountingClockRefusal(name, before,
    after, at, changes, previous)`, `accountingClockBehindAt(at)`, `showAccountingClockBehind(verb)`. Called by
    `stageAccountingChange` (refuse at the press), `prepareAccountingObservation` and the coordinator's page `prepare`
    for staged commands (conflict `clock-behind-recorded-time`), `captureOrdinaryTimer` (Stop / expired Resume:
    `ordinary-clock-behind`), `_doQuickSave`, `doPing` (silent skip), `endBreak`. Reducers `switchToTask`,
    `startAway`, `draftAwayEnd` never write an entry ending at or before its start.
  - `timer-command.js`: `CLOCK_REASONS` adds both reasons; `settleHeld(op, R, land)` via `recover(op, R, { held: true })`
    archives a held clock-behind ping, or Stop whose session ended and whose span R already holds
    (`held-session-ended` / `held-clock-ping`); `accounting-command.js` `reclassifyHeld` calls it.
  - index.html `retainAccountingOriginal` (~3186) records `_accountingBackupFailure` (per account since rework 2:
    `accountingBackupFailed()`); `renderTimeAckStatus` shows `ACCOUNTING_BACKUP_UNAVAILABLE_TEXT` and withholds the
    backed-up Keep server version while it is set.
  - (rework 2, 2026-12-10) same block (~4091–4235): `ACCOUNTING_CLOCK_CHANGES` adds `enter-focus`, `focus-exit` (work
    phase only), `focus-skip-break`; `ACCOUNTING_IDLE_STARTS`, `ACCOUNTING_CLOCK_GRACE_MS`,
    `accountingClockEntryEnd(entry)` (timer-written entries only, capped at `updatedAt` + grace),
    `accountingIdleClockFloor(lists, at)`, `accountingClockIdle`, `accountingClockStarts`, `accountingPendingEntries`,
    `_accountingClockRefusalDetail` / `_accountingClockRefusals` (message times; Focus exit toast);
    `accountingClockFloor` and `accountingClockFrameOf` know Focus anchors; `showAccountingClockBehind(verb, detail,
    actions)`. `accountingPeerOvertook(operation, raw, history)` (next to `rebaseAccountingInput`) gates the
    send-time check in the coordinator's `prepare`. `captureOrdinaryTimer('start')` refuses an idle Start;
    `endBreak` offers "Stop without logging"; `stopRemoteSession` also refuses behind `blockStartTime`.
    (rework 3) `accountingFocusCommand(operation)` (next to `accountingPeerOvertook`) excludes Focus commands from that
    send-time check; a non-Focus staged refusal there is `recorded-elsewhere-after-press`, which `TimerCommand.recover`
    holds as `recorded-elsewhere` (`ACCOUNTING_HOLD_TEXT`). `endBreak`'s action is bound to the Break's `breakStartTs`.
    focus-mode.js: `endPomodoroBreak` drops the automatic next round behind the floor; `exitFocusConfirm` keeps the
    clock toast.
- Tests: `tests/accounting-stale-command.spec.js` (phone-shape first load, Log this time, held Stop, mixed builds and
  rollback against 7e86d4a served from git; `MF1`–`MF6` and `SF` rework regressions, `M2_RUNTIME_REF=<ref>` serves
  another ref's runtime to prove they fail there); `tests/accounting-superseded-start.spec.js` runs with the kill switch.
- **TASK-069 (C-1, owner-direct 2026-12-10)**: the scheduled auto-log waits for confirmed hydration; the send-time
  coverage check is unconditional (DECISIONS #51).
  - index.html accounting section: `recoverAccountingCommand` falls back to `recoverScheduledLog(operation, raw)` (next
    to it) for a never-landed `scheduled-log` whose occurrence is already on R under another writer
    (`already-logged-by-another-device`): superseded verdict, settled by the coordinator's superseded protocol.
  - (rework 1, MF-1) after `reconcileAccountingServer` (~4085): `scheduledLogOvertaken(raw, operation)` (a sent
    scheduled block whose own patch is not on R and whose occurrence key resolves: R holds it, or (rework 2, SF-A) it is
    absent, covered or not; reconcile runs only after the fence, so it can never land) and
    `keepServerForScheduledLog(raw, operation)` (original kept in IndexedDB and read back byte for byte, then the server
    copy is the record); `reconcileAccountingServer` calls them for "Keep server version". `accountingKeepServerEligible`
    withholds the button for a scheduled block that may still be sent.
  - index.html, after `hydrateAccounting` (~3860-3895): `markAccountingConfirmedSync(context)` (sets
    `window._accountingConfirmedSync = owner:generation` when a hydrate applied in this sync generation, then runs
    `autoLogHeartbeatTick`; on the submit path it is passed to `accountingOutcome(submitted, onOutcome)` as an observer of
    the raw outcome, no extra promise hop), `accountingHydratePending(coordinator, owner)` (used by the gate only), `scheduledAutoLogReady()` (the producer
    gate), `scheduledSlotConfirmedCovered(entry)` (`scheduledSlotCoveredIn` on `_accountingRawEntries`/`_accountingRawTimer`,
    memoized in `_scheduledCoverageMemo` per confirmed view).
  - `prepareAccountingObservation` (`scheduled-log`): coverage check regardless of `accountingAutoSettle()`; `wait`
    `scheduled-coverage-unavailable` without `TimerCommand`.
  - Day Templates: `autoLogDueTemplates` runs the confirmed-coverage check, then the gate (non-`captureOnly`);
  - TASK-157 (DECISIONS #102): `templateSlotPlannedOtherwise()` is asked there first: another task with a time inside the block keeps it out; null = plan not loaded, wait.
    `applyAutoTemplateEntries` toasts only blocks present in `entries`.
  - Tests: `tests/c1-scheduled-autolog-coverage.spec.js` (mandatory; phone and PC roles, two-device cases, and the
    deterministic forced-race cases of rework 1);
    `entry-validation.test.js` (producer gate unit case).
- **TASK-070 (P1/P2 from the TASK-066 re-reviews, 2026-12-11)** (DECISIONS #52):
  - Away & Status Management: `startAway` logs the running block from `taskStartTime || blockStartTime` (a ping moves
    only `blockStartTime` and logs nothing), like Stop, Switch, Break and Quick Save.
  - Quick-Log Special Shortcuts: `sameAsLastWindow(dateKey, startVal, endVal, now, intervalMin)` (pure, next to
    `quickLogSameAsLast`): null for an empty window (start = end), a midnight crossing read so it does not end later than
    now; `quickLogSameAsLast` refuses null with a toast (nothing logged, no timer started).
  - Tests: `tests/accounting-away-same-as-last.spec.js` (mandatory; phone and PC roles, two-device cases, mixed builds
    with 7e86d4a; `T070_RUNTIME_REF=<sha>` serves another ref's runtime for red baselines).
- **TASK-071 (partial logs move the session cursor; quick-retro Log window, 2026-12-11)** (DECISIONS #53):
  - Quick Save: `_doQuickSave(activity, energy, details)`; `saveEntry` (Entry logging, the full log form) calls it with
    the form's fields (logs from `taskStartTime || blockStartTime`, moves the cursor, refuses during a Break).
  - Quick-Retro Bar (before `quickRetroLog`): `runningSessionWindow(tsStart, tsEnd, at, { startsTimer })` /
    `planRunningSessionWindow(...)` (press-time: null independent, false refused, `{ carve }`), `draftCarveRunningSession(draft,
    tsStart, tsEnd, at)` (in the command: logs the session's task up to the window, moves the cursor to its end),
    `rememberWindowUndo()`, `carvedToastText()`, `refuseEmptyRetroWindow()` (shared with `quickLogSameAsLast`). Callers:
    `quickRetroLog` (two-time window via `sameAsLastWindow`), `quickLogSameAsLast`, `logCommonActivity`, `saveRetroEntry`
    (new entries only).
  - Undo: `undoCursorTarget` accepts `timerCursor.blockThrough` (the block start a cut left).
  - Tests: `tests/accounting-partial-log-anchor.spec.js` (mandatory; phone and PC roles, two-device case;
    `T071_RUNTIME_REF=<sha>` for red baselines); `entry-validation.test.js` (quick-retro window unit cases).
- **TASK-072 (Undo never loses session time; Log past block window, 2026-12-12)** (DECISIONS #54):
  - Undo: `undoCursorTarget` rewinds the session cursor past a ping (the block start stays where the ping put it);
    `UNDO_SESSION_MOVED` (const after it): `undoLastAction` / `requestAcknowledgedUndo` refuse an action with a
    `timerCursor` that can no longer be rewound. Accounting coordinator prepare (Undo receipt check):
    `accountingUndoTimerPingedSince(receiptTimer, rawTimer)` (next to `rebaseAccountingInput`; `TimerCommand.sameSession`).
  - Quick-Retro Bar: `runningSessionWindow` refuses a timer with no owning device with its own text (SF-3);
    `draftCarveRunningSession` writes `onPlan: true`; `RETRO_CROSSING_MAX_MS` + `refuseLongRetroCrossing()` (after
    `refuseEmptyRetroWindow`, which takes `{ modal }`). `sameAsLastWindow` flags a crossing over 16 h (`long: true`).
  - Retro Log modal: `saveRetroEntry` new blocks in the plain form read their window with `sameAsLastWindow`; equal
    times refused for every new block; `openRetroLog` starts at now when the last entry ends later than now.
  - Tests: `tests/accounting-undo-cut-log-past.spec.js` (mandatory; phone and PC roles, two-device case;
    `T072_RUNTIME_REF=<sha>` for red baselines); `entry-validation.test.js` (TASK-072 unit cases).
- **TASK-073 (follow-ups from the 072 and 069c reviews, 2026-12-12)** (DECISIONS #55, #51 corrected):
  - Undo: `undoServerTimerMovedOn(action)` (after `undoCursorTarget`): the coordinator's Undo receipt check
    (`accountingUndoTimerPingedSince`) run on `_accountingRawTimer`; `requestAcknowledgedUndo` refuses with
    `UNDO_SESSION_MOVED` before staging when it fails (takeover, then take back).
  - Retro Log modal: `saveRetroEntry` refuses equal start and end times in an edit (single, merged, untracked).
  - Accounting review: `accountingAbandonedScheduledBlock(operation)` (before `accountingGapsText`): a `scheduled-log`
    settled `fenced-reconciled` / `keep-server` whose occurrence is absent on the server and whose slot is not
    covered (`scheduledSlotConfirmedCovered`); `accountingReviewItems` lists it as `kept-server` with reason
    `scheduled-not-logged` ("Log this time" / "Don't log"); `renderAccountingReview` has its text.
  - Tests: `tests/accounting-task073-followups.spec.js` (mandatory; items 1 and 2; `T073_RUNTIME_REF=<sha>`);
    `tests/c1-scheduled-autolog-coverage.spec.js` "TASK-073 (F-069a)" (item 3; `C1_RUNTIME_REF=<sha>`).
  - release-rc2 (073 review SF-1/SF-2, DECISIONS #55 amendment): `prepareKeptLog` counts a same-id server entry as
    coverage unless its `_csWrite` names this command; `recoverKeptLog(operation, raw)` (after
    `recoverAccountingCommand`, which now routes `keptLog` commands to it) archives a "Log this time" whose record CAS was
    refused because another device's entry now covers it. `accountingReviewItems` gives the `scheduled-not-logged` row
    the block's `energy`, which `logAccountingKept` uses when no earlier entry of the activity has one. Tests:
    c1-scheduled-autolog-coverage "release-rc2 (073 review SF-1)" (3 two-device cases) and "(… SF-2)" (2).
  - TASK-079 (rc2 review SF-A, N-1; DECISIONS #59): `keptLogWhollyCovered(operation, raw)` (before
    `recoverScheduledLog`): every record of a "Log this time" command is a create whose whole span R covers.
    `recoverKeptLog` also settles a `U` landing when it holds; `reconcileAccountingServer` ("Keep server version")
    returns the server frame for such a command instead of throwing. `logAccountingKept` uses the gap's end as the id,
    or the nearest free id below it when that id is already held (local entries or `_accountingRawEntries`); a moved id
    is appended to the event key (`kept:<id>:<gaps>@<ids>`). Tests: c1-scheduled-autolog-coverage "TASK-079 (rc2
    review SF-A)" (3 settle cases, 2 controls) and "(… N-1)" (trim, delete).

## TASK-063 truthful startup + cross-device acceptance (M1)

- `index.html` `<head>`: the **STARTUP TRUTH & PROFILE** script (right after the meta tags, before the main stylesheet)
  and an inline `<style>` (sign-in overlay states). The script defines `window.ChronaStartup`: `mark()`, `authResolved(signedIn)`, `accountBound()`, `observeRender(render)`,
  `readLaunches(done)`, `renderSettings()`; internal `setState()`, `withStore()`, `save()`, `idle()`. It runs before
  the body, reads only the device-local boolean `ta3-auth-session-hint` and sets `<html data-signin-state>`:
  `restoring` (hint present: "Restoring your session..."), `signin` (no hint / Firebase reported no user), `slow`
  (15 s without an auth report: "Still restoring your session..." with the Google button beneath). The overlay itself
  (`#signin-overlay`, now with `#signin-restoring`) still covers the app until auth resolves.
- Marks (`performance.mark('chronasense:<name>')`): navigation-start, firebase-sdk-ready (inline script after the
  Firebase SDK tags), auth-resolved, account-bound, my-day-rendered (first `renderToday` completed after `accountBound()`; `renderToday`
  wrapped by `observeRender` right after `installPerfInstrumentation()`), first-idle. The last 20 launches (marks, long tasks, `falseSigninMs`, outcome; no
  uid/email) are kept in IndexedDB `chronasense-startup-profile` (never localStorage, never synced) and listed
  read-only in Settings › Account & Sync › `#startup-profile` (rendered on open).
- `storage.js` `onAuthStateChanged`: calls `ChronaStartup.authResolved(!!user)` first and `accountBound()` after
  each `rebindAccountLocalState()`, each in its own try/catch (measurement can never break auth handling); nothing else
  in auth/sync changed.
- Tests/tooling: `tests/startup-truthful-signin.spec.js`; `tests/cross-device-acceptance.spec.js` (two contexts =
  phone + PC, same synthetic account, RTDB emulator; `CROSS_DEVICE_REF=<commit>` serves that commit) judged by
  `scripts/ci-test-report.mjs acceptance` against `scripts/cross-device-acceptance-gaps.json` (each gap pinned to its
  `failing` assertion line; any other failure blocks; self-test `scripts/ci-test-report.test.js`, in npm test);
  `scripts/startup-profile.mjs` (D1 profile, `--ref`). CI job `acceptance` in `.github/workflows/ci.yml`.
  TASK-064: `scripts/startup-profile.mjs --plans realistic` seeds the owner-shaped plan data built by
  `scripts/startup-profile-plans.mjs` (`realisticPlanSeed`; `--count-calls` uses its `instrumentSource` to count hot
  calls in the SERVED source only) and reports the "settled" point (3 s without a long task).

## TASK-045 accounting storage capacity and capture durability

- `accountingCompactionFlags()` configures verified history archiving on normal commits.
  Since TASK-050 (Decision 47) the default policy offers every settled kind
  (`local-applied`, or `coalesced` with `aliasOf`) without held evidence. `cutHistory(state, { atQuota })`
  keeps the committed frame and pending evidence intact, asks the optional `historyCut.protect(state,
  candidates, pending)` hook which ids to keep (a throw or non-Set keeps everything), and gives
  each checkpoint/sink a fresh id. `relieveHistory(owner)` runs one at-quota cut (batch 1, no
  threshold) under the account lock when `drainOnce()` hits a real quota failure, then retries the drain once.
- `index.html` `accountingArchiveProtected()` (the `protect` hook) keeps whole dependency chains
  behind the committed record, the timer, pending items, the live Focus producer and ordinary
  recovery; the timer write chain to its ping; candidates sharing a pending eventKey; aliases
  of unsettled originals; and `accountingCacheWitnesses()` (sole witnesses of a stale
  compatibility cache value). Shared helpers with `retainUnconfirmedCompatibilityCaches()`:
  `accountingRecordCacheImages()`, `accountingCompatibilityCacheImage()`, `accountingCacheFrameKnown()`.
- `failedCaptureCount()`, `pageHeldAccountingText()`, and `showAccountingStorageFull()`
  distinguish page-held changes from storage-full imports. The existing accounting recheck
  retries page-held bytes under the account lock. The page warns before unload while any
  capture is page-held.
- Loopback fault injection is in `tests/accounting-storage-durability.spec.js`; coordinator cut
  units in `accounting-archive-settled.test.cjs`. Decision 45 records the quota measurements and
  archive policy; Decision 47 the per-kind audit.

## TASK-120 a full device (DECISIONS #79)

- `accounting-command.js`: `ROOM`, `ROOM_SLOT`, `storageUse(storage)` (all exported). In the coordinator: `keptRoom`, `freeNow`,
  `setKeptRoom`, `guardRoom` (called by `save(state, finish)`), `settleKeptRoom`, `recordRoom()` (room left for the record above the line;
  negative at the line), `makeRoom(chars)` (asked before a change that would block is kept), `lastDrainFull(owner)` (a first download that does not
  fit leaves a small record, so only the last drain knows). `importCaptures` skips a press that cannot fit; `importOne` keeps only the newest heartbeat of a waiting Start.
  `relief` lists what `drainOnce` tries when the record is full, in order: `lightenFirstDownload`, the page's `release`, `relieveHistory`, `settleKeptRoom`.
  Options from the page: `room`, `release(owner)`, `lightInput(op, others)`.
- `index.html`: `accountingHasRoom(chars)` (before `accountingTransportRefused`) is asked by `scheduledAutoLogReady`, `accountingPingFits` (`doPing`),
  `autoLogBlock` and `syncPhoneUsage`. `lightFirstDownload` and `accountingSourcesEmpty` stand before `hydrateAccounting`.
  The message, after `pageHeldAccountingText`: `accountingFullState`, `accountingFullShown`, `accountingFullText`, `accountingRoomLow`,
  `roomNoticeWanted` ('low', 'full' or null), `dismissRoomNotice(kind)`, `accountingPressesFit`; drawn by `renderTimeAckStatus` with the class `is-room` (style.css).
  The refusal of a new action on a full device, just after: `ACCOUNTING_FULL_WORDS`, `ACCOUNTING_ROOM_REFUSED` (which kinds), `accountingRoomRefusable`,
  `accountingFullRefusalText`, `showAccountingFullRefusal`, `accountingMakesRoom`; asked by `stageAccountingChange`, `enterFocusMode` (focus-mode.js) and `timeAckBlocks`.
  A new kind of user change goes into that list only if the person can simply do it again later (table in DECISIONS #79).
- Offline (TASK-127, DECISIONS #84), `index.html`, before `doPing`: `accountingOnline()` (the live connection of this account), `soundPing(dueAt, quiet)` (the only place the check-in sounds: once per interval), `accountingPingFits`.
  Asked too by `autoLogBlock` and `answerRecovery`. `timer-command.js` `kind()` counts an answer (`recovery`) as an automatic log or a ping.
- `storage.js`, before `persist`: `compatibilityCacheProven`, `releaseSpareEntryCache`, `spareEntryCacheFits`.
- What the person did, while it still waits (review round 2, DECISIONS #79): `index.html` `shownTimer()`, after `ordinaryProvisionalState`, = `{ waits, ended, stopHeld, endHeld, away, pause, focus, running, task, planItemId, pending }`. Every screen and
  every guard for a new Start asks it, never `running`: `runningPlanItemId`, `todayGuidedAction`, `renderTodayActionStrip`, `toggleTimer`, `openLog`, `openBreakModal`, `isPlanTaskActive`, `getPlanItemStatus`,
  `getIntelligenceAppContext`, `startOrSwitchTask` (`startPlanItem`, `useChip`, the start link), daily-command-center.js, household-my-day.js (card), learning-ui.js `itemBeingTimed`. `computeGaps` and
  everything that writes stay with `running`. `waitingStartWords` (before `renderTodayActionStrip`) names a Start that waits.
- An end that waits counts at once (round 4, decision 5 in DECISIONS #79), `index.html`, after `stageAccountingChange`: `WAITING_ENDS`, `WAITING_LOGS`, `WAITING_FOCUS` (a new kind of end or log by hand belongs there), `WAITING_CHECKS` (a check-in or an answer to "Timer was running", TASK-127),
  `accountingFollowable`, `accountingLeftBehind`, `accountingWaitingBefore(known)` (goes through what waits and gives the state after it), `accountingEndFollows`, `accountingEndBlocks` (= `timeAckBlocks` for an end),
  `showWaitingEnd` (redraws). `draftBreakResumed` is shared with `prepareAccountingObservation`. `accountingOutcome(submitted, onOutcome, ends)` and `accountingEndedText` say it. `ACCOUNTING_BEGINS`: what needs the room of its end too.
  `redrawWaitingSoon`: another tab changed what waits. `focus-mode.js`: `focusEndWaits`, `closeEndedFocus`, `focusWaitsForItself`, `showFocusBreakDone`, `leaveWaitingFocus` (Exit behind Focus' own waiting phases); `restoreFocusProducer` remembers the phases it passed.
  `timer-command.js` `holdClass`: an end of Away that another device overtook is held for review.
- What follows a press that is not decided yet (round 5, decision 6 in DECISIONS #79): `ordinaryProvisionalState` looks for the press before it also in the queue and the slots and then answers `conflict`; it throws only when that press is nowhere.
  `accountingKeepServerEligible`: not for an end or a log by hand that was never sent. The builds to go back to: #79 limit 15, #83 "Going back", #84, #85.
- The words of the notices: `accountingAllSent()`, `accountingSentText()` ("Everything you logged here is sent" only when that is so).
- "Timer was running": `handleRecovery` takes one answer, `answerRecovery` does the work and closes the question when the answer is kept.
- Another device was first (TASK-128, DECISIONS #85): `timer-command.js` `startStands` (a Start behind an overtaken press goes on, only when a person pressed it: `byItself`), `overtakenFocus`; `trackedIntervals` counts an active Away or break. `accounting-command.js`: `drainLocked` asks for
- What waits never keeps the view old (TASK-133, DECISIONS #89): `accounting-command.js` `readableNow` (a refresh that may be read behind a change that cannot settle; used by `drainLocked` for a blocked first change and for a press only the page holds) and `plannedAgain` (which conflicts are looked at again).
  `index.html` `accountingOnlyReads`, beside `accountingHasPending`: only refreshes wait, so `forceSyncNow` (`storage.js`) may say "synced". Tests: `accounting-stuck-refresh.test.js`, `tests/legacy-phone-stuck-read.spec.js`.
- Two tabs press in the same instant (TASK-140, DECISIONS #92), `index.html` before `ordinaryProvisionalState`: `ordinaryTwins` (are these two such a pair), `ordinaryTwinCounted`, `ordinaryOrder` (the order in which
  they are sent, and which count). `timer-command.js` `classify`: `otherSession` (a press noted with a new timer over an old screen is held, not planned again), `overtakenFocus`. `accounting-command.js` `drainLocked`: `onConfirmed`. `project()`: `ownSession`.
  A check-in behind a quick save of another tab is settled at the end of `classifyStale` (`block-already-renewed`). Words: `accountingChangedHere`, `accountingHoldWhy`. Tests: `tests/two-tabs-same-instant.spec.js`.
- Stop while the other device's switch is still being read (TASK-140, DECISIONS #93): `prepareRemoteStop` compares session starts, not names; `accountingStillOn` makes the line "Not stopped: ..." from the kept Stop, only while the server's timer (`_accountingRawTimer`) is still that session.
  Tests: `tests/stop-while-pc-switches.spec.js`.
- Old entries wait for a decision (TASK-135, DECISIONS #90), `index.html` before `accountingFollowable`: `accountingOldEntries`, `accountingOldEntriesPass` (only with the confirmed session on the screen), `accountingRemoteStopWaits` (its answer for the words: `choice` in `shownTimer()`). A check-in of the other device while its Stop or "Take over" waits here: `wentOn` in `project()`, `stands` in `accountingWaitingBefore`. Used by `ordinaryCaptureAllowed`, `accountingWaitingBefore`, `accountingEndFollows`, `stopAndLog`, `stopRemoteSession`, `renderOrdinaryProvisional`. Tests: `tests/stop-while-old-entries-wait.spec.js`.
  such a Start itself (`alone`), `settleCancellation` keeps an overtaken Focus for review. `index.html`, before `accountingReviewItems`: `accountingRecords`, `accountingNotApplied`, `accountingBegan` (what a press or an automatic step itself began: a session, the work after a break, the next Focus round, an Away, a break),
  `accountingBeganTail` (how long it ran here, and when the app was not open), `accountingBeganBefore`, `accountingRanUntil` and `noteAccountingRan` (key `ta3-ran-until:<account>`, every 15 s), `accountingBeganSpan`; `accountingStands` beside `accountingWaitingBefore`; rows with `began` carry `names` beside `gaps`; `inStop` (a Start, Resume or check-in and its kept Stop: one line per time). A kept check-in: `accountingPingTime` (what only it can tell), `accountingGapWithout`, `archivePingsWith` (before a line is put away); `classifyAccountingCommand` settles one with nothing left. Tests: `tests/overtaken-start.spec.js`, `tests/overtaken-second-half.spec.js` (helpers `tests/overtaken-support.js`).
- Keys: `ta3-accounting-room-v1` (this device's line), `ta3-room-notice` and `ta3-room-notice-full` (when each notice was put away). None is synced.
- Tests: `accounting-room.test.js`, `accounting-first-download.test.js`; `tests/full-storage.spec.js`, `full-storage-history.spec.js`,
  `full-storage-message.spec.js`, `full-storage-screens.spec.js` (My Day after a waiting Stop, the recovery question, Focus near the line), `full-storage-ends.spec.js` (every state that begins and ends),
  `full-storage-overtaken.spec.js` (another device ended the same thing first; asks after every write of the record whether the page can still read it), `full-storage-morning.spec.js` (the card "Not ticked on", three messages at once) with `full-storage-support.js` (serves any earlier build from git beside this one).

## TASK-041 historical orphan-heartbeat recovery - November 24 local only

`accounting-command.js`: `validateEnvelope` contains the unchanged strict envelope checks;
`load` remains a synchronous read-only validator. `recoverOrphanObservations` runs only from
`drainLocked` under the existing account Web Lock before normal loading. It retains exact orphan
timestamps as deterministic existing-schema observation intake before one envelope replacement.
Failed replacement readback stops without restoring stale bytes (DECISIONS.md decision 44).
Original Start intake is never edited by the repair; normal import retains its existing gates.
Affected pages may remain paused until reload/sign-in. No automatic startup repair.
Tests: `accounting-orphan-recovery.test.js`; legacy expectation drift is documented separately
in `TASK_041_LEGACY_TEST_EXPECTATIONS.md`. Root/www parity required; owner release approval pending.

## TASK-039 shipped accounting capability — November 2 local only

New runtime file `accounting-capability.js`: `AccountingCapability.createTransport({ rest, coordinator, now })`
returns `{ enforcesAccounting, enforcesCancellation, state, inspect, patch, cancel }`; `check(server, owner)`
is the behavioural proof (decision 43). States: proven, unverified, incompatible, missing.
`time-ack.js` adds REST `put`. In `index.html` (accounting section, about line 2717):
`accountingTransportState`, `accountingTransportRefused`, `accountingFieldUnchanged`, and `_accountingTransport`.
`scripts/build-release-artifacts.mjs` builds web and Android artifacts and `release-manifest.json`.
Tests: `tests/accounting-release-artifacts.spec.js` (needs `CHRONASENSE_RELEASE_DIR`), `accounting-capability.test.js`.
Harness: `tests/accounting-retained-action.js` (`holdEvaluates`, `retainedAccountingResult`, `acknowledgedUndo`).
Ledger: `accounting-hazards/evidence/shipped-capability-20261101/G1-G9-LEDGER.md`. Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 qualification closure candidate — October31 local only

`restoreUnifiedAccounting` now captures no-envelope legacy cache sources before clearing their
confirmed projection; `accountingBootstrapCacheHeld` protects original keys until the canonical
receipt. `setAccountLocal`/`removeAccountLocal` and heartbeat detach honor that bootstrap hold.
Read/schema failures leave confirmed entries/redemptions blank. Ordinary compatibility repair
follows canonical receipt; FocusV1 raw-key retention remains separate. No legacy fallback activation.
`accounting-command.js` `load` refuses operation/effect identity collisions, mismatched canonical
receipt generations/history and active effects already receipted; original bytes stay unchanged.
Tests: `tests/accounting-qualification-closure.spec.js`, coordinator integrity regressions and
`accounting-hazards/current-accounting-gates.test.js`. Exact G1–G9 scenarios and original-suite
classifications live in the consolidated integration record and qualification-closure evidence.
Governed generation `20261031-task039-qualified-accounting-v1`; full candidate qualification pending.
No production capability activation. Guardian NOT RUN / NOT PASSED; production NO-GO.

## TASK-039 Focus authority acceptance V1 — local amendment, October 31

Owner-approved contract appendix: `TASK_039_ACCOUNTING_CONTRACT.md` Focus authority acceptance V1.
`retainUnconfirmedCompatibilityCaches` preserves exact raw Focus payloads (including malformed JSON
and primitives) while allowing coherent hydration; `retainUnprovenFocusCache` protects their original
key from `persistFocusSession`. `adoptFocusProducer` validates account, Focus schema and session anchors
in addition to its existing device/causal/cancellation lease. `renderFocusRecoveryStatus` names an unsent
Focus start and retained-unproven data in `#focus-recovery-status`; a running session says nothing (TASK-154). Accounting status and provisional
facts stack in one opaque bounded container. `_startTimer` routes inactive starts and active switches;
its unreachable pre-O1 detached-start tail is removed. Coordinator `readStored` marks temporary storage
read exceptions; invalid data still blocks, while successful readback can recover native/Focus producers.
Versioned tests: `tests/accounting-focus-authority-v1.spec.js`; originals and failure evidence unchanged.
Governed generation `20261031-task039-focus-authority-v1`. This supersedes the acceptance STOP below
only for this bounded amendment; full G1–G9/release remain incomplete. Guardian NOT RUN / NOT PASSED.

## TASK-062 superseded never-sent phone Start — explicit archive

- `accounting-command.js` `archiveSupersededStart(id, { projectPeer, retain })` (coordinator, under the
  account Web Lock): lone never-sealed `start-timer` head in `ordinary-timer-source-changed` conflict →
  retain original operation + provisional observation (read back) → durable `archive-unconfirmed-start`
  marker → permanent fence → authoritative re-read → one `fenced-reconciled` projection. Observation keys
  of settled (`local-applied`/`fenced-reconciled`) history operations do not block a later occurrence.
- index.html (near `accountingConfirmedFrame`, ~3438–3510): `projectSupersededOrdinaryStart()` proves the
  peer superseded the Start — a running non-Focus peer timer, or a peer Stop whose confirmed entry carries
  the same Stop operation id — then projects the confirmed frame; `archiveSupersededOrdinaryStart(headId)`
  is the page action (arm/confirm button in `renderTimeAckStatus()`, gated on this device and account).
  Tests: `tests/accounting-superseded-start.spec.js`.

## TASK-039 unified accounting — local O1 checkpoint, blocked Focus acceptance

October 30: the owner approved O1, resolving the prior ordinary offline acceptance conflict.
`ordinaryProvisionalState`, `captureOrdinaryTimer`, `prepareOrdinaryAccounting` and their adjacent
render/recovery helpers in index.html derive a separate ordinary Start/Stop/recovery display from
immutable original captures. Confirmed globals/caches, totals, exports, Undo and completion stay
ACK-gated. `AccountingCommand.observeProvisional` durably captures local heartbeat observations;
the same account envelope imports them. Restore includes unimported durable observations, freezes
expiry at the original recovery decision and transfers recovery before native effects. No timer
formula or backend node changed. Unsupported source versions retain bytes and pause publication.
Original Focus legacy authority/reconciliation acceptance now needs an explicit decision; O1 does
not authorize adopting ownerless cached sessions. Implementation is stopped at that boundary.
Full G1–G9 and release remain unapproved; see the consolidated integration record.
`materializeNativeAccountingPing` now projects only the canonical committed timer, before the Focus
early return and after recovery invalidation. `queueNativePingEffect` serializes native cancel,
schedule and follow-up; original endpoint, quiet lineage, owner/attachment and provider-ready repair
are preserved. Complete historical `_csWrite` stamps remain recognized; malformed original provenance
is refused by the resolver, TimeAck and coordinator. Extension status includes generic device-held
unbound facts without ownership adoption. Shared resolver packaging has one exact-path exception;
the other extension files remain excluded. Local `www/` parity: 101 files; governed generation
`20261030-task039-o1-provisional-v1`, extension version 1.2 (TASK-100). Capability remains disabled by default.
These newer facts supersede the corresponding earlier checkpoint counts/packaging notes below.

- `accounting-command.js` is a new classic-script coordinator after `time-ack.js`. Immutable
  intake precedes the account Web Lock; one envelope holds queue, committed projection and apply
  receipts. Retained native source reservations/results share this envelope without blocking
  unrelated commands during a query. Exact sealed retry and all-path readback precede atomic local apply. Its production
  capability defaults to refusal; only the loopback test harness supplies the verified transport.
- index.html `captureAccountingFrame`, `accountingCoordinator`, `buildAccountingInput`,
  `stageAccountingChange`, `stageAccountingObservation`, `prepareAccountingObservation` and
  `applyAccountingFrame` bridge staged entry/timer/Undo/Break writers to that coordinator.
  `draftPing`, `draftAutoLogBlock` and timer reducers operate on detached state. This is incomplete:
  full writer qualification and packaging remain outstanding. Native request/result
  capture, account/device continuation and ACK-gated watermark are now bounded reviewed integration.
- focus-mode.js now uses detached phase/entry reducers and the same coordinator. A private producer
  continuation retains phase facts behind pending ACKs. TASK-083: `focusPhaseEnd` and `focusSecondsLeft`
  derive live and restored countdowns from the same timestamp. `tickFocusProducer` captures overdue
  facts at the original invocation. Failed capture freezes its event/configuration per owner/device;
  terminal queued decisions fence restore. Routine/Learning callbacks have durable versioned effects
  and receipts, with conditional callers awaiting acceptance. This bounded source is independently
  reviewed; full Focus/G7 and legacy storage caller qualification remain incomplete.
- storage.js captures raw physical timer/entry/Away/Break sources and restores the canonical
  envelope before compatibility caches. Accounting compatibility, bootstrap and reconnect paths now
  request coherent hydration; unsupported legacy intents are retained without fallback SDK publication.
  Read-only refreshes can observe peer state beside retained commands without ACKing their own partial
  postimages. Failed capture retains original page-held facts until the same intake passes readback.
  Focus source leases fence stale producer continuation; native request/result causal frontiers survive
  intervening hydration. Bounded storage/source SDK matrix188/188 passes; full G1–G9 still incomplete.
- Local `scripts/firebase-rules-builder.mjs` / generated `firebase.rules.json` contain staged protocol,
  revision, cancellation, physical-alias and permanent-marker predicates. They are NOT deployed and
  cannot be activated separately from the unfinished writer migration.
- Extension `pending-writes.js` captures immutable intake before async outbox import, retains original
  owner/device/generation and causal order, validates sealed entry-only commands and retries exact
  conditional PUT/alias PATCH bytes. `background.js` exposes retained operations through existing
  badge/status and fences credential refresh/cache commits without blocking the producer on itself.
  Bounded independent review PASS; affected65/65 and actual MV3 process-kill/profile-version plus
  app SDK Delete/Undo2/2 pass. Historical-code upgrade, full kill points and all gates remain incomplete.
- Extension `background.js` sessions (TASK-100): `readAtStartup` retries only the first storage read of `init`; `saveActiveTab` writes and
  reads back the current session by value (Chrome returns stored keys sorted, never compare JSON text); `whenFocused` / `trackFocusedTab`
  use only the focused window's tab; `ensureFlushAlarm` keeps a running 4-minute alarm (below the 5-minute gap rule); `closeIfUnobserved`
  applies that rule in a running worker too; `userIsActive` asks `chrome.idle.queryState`, and without "active" no tab event, alarm or
  `active` event may start or continue a stay or renew the heartbeat (a failed query counts as not active); `reachedMinimum` is the one-minute minimum for the whole stay. `mergeFloor` (device storage)
  stops an entry from being extended across idle. Tests: `tests/extension-tab-tracking.spec.js`, `browser-extension/time-truth-idle.test.js`.
- `tests/accounting-staged-effects.spec.js` uses actual runtime sources, SDK and a loopback emulator.
  G2 boundary regressions cover the authorized Switch/Break cursor corrections. Detailed status, all nine
  incomplete gates and independent boundary review: `TASK_039_ACCOUNTING_INTEGRATION.md`.
  Generated `www/` is not packaged until the coordinated integration is complete. This section supersedes older
  unwired descriptions only for the partial local working source; no release safety is implied.

## TASK-039 acknowledged Undo (time acknowledgement lifecycle)

- `time-ack.js` (classic script after storage.js, attaches `TimeAckCore`): durable account-scoped
  record `ta3-time-ack:<room>` (read back before the first agreement read), phases preparing/intent/pending/accepted/refused/
  unknown, `begin()`/`recover()`/`retry()`/`abandon()`/`finalize()` under a Web Lock per account,
  `_csWrite` revision stamps with operation id, and the ID-token REST transport (one multi-path PATCH,
  authoritative per-path GETs). `abandon()` now fails closed: elapsed time is not cancellation.
  A recorded keep-server resolution cannot be retried or applied as the original Undo. No time arithmetic.
- index.html [Undo — Last Action]: signed-in `undoLastAction()` -> `requestAcknowledgedUndo()`; the
  unchanged helpers run on copies; `applyAcknowledgedUndo()` applies once (original or already-accepted
  frame, else superseded); `timeAckBlocks()` barrier on deliberate Save/Stop/Switch/edit/delete/log/
  Away/cleanup/sleep; `#time-ack-status` pending/unconfirmed UI with Check now / Retry Undo.
- storage.js: `buildTimerPublication()` (extracted unchanged from `syncTimerState()`); `syncTimerState`/
  `syncEntries`/`syncFocusRedemptions` defer paths held by an unresolved Undo; `.info/connected` ->
  `timeAckOnConnection()`. Canonical rules unchanged; gated entry+timer variant is test-only.
- Tests: `time-ack.test.js` (emulator, in `test:rules-emulator`), `tests/time-ack-undo.spec.js`
  (real SDK + emulator), `tests/time-ack-test-server.js` (stub acknowledging room for stub specs).
- LOCAL ONLY, not loaded by index.html: `accounting-hazards/command-journal.js` and `browser-adapter.js`
  demonstrate durable atomic ordinary commands, frozen automatic events and permanent cancellation/readback
  against `accounting-hazards/rules.js`. The app's broader writers are NOT migrated. Physical extension
  numeric keys versus app `e_` aliases are an explicit integration blocker. See `TASK_039_ACCOUNTING_HAZARDS.md`.
- `autoLogDueTemplates({captureOnly:true})` captures the original calculated occurrence without mutation;
  `applyAutoTemplateEntries()` contains its unchanged publication tail. Used by the local adapter only.
- Physical-writer LOCAL candidate: `browser-extension/entry-physical-keys.js` resolves typed IDs to
  their existing raw physical keys, refusing contradictory aliases; `pending-writes.js` retains
  immutable captured entries, original conditional commands and receipts per owner. The background
  producer captures before advancing its cache and reconstructs interrupted captures on restart.
  Default transport has no proven physical-fence capability and retains UNKNOWN without sending.
  `accounting-hazards/physicalWriterRules()` (in rules.js), physical-writer/interruption tests and
  `WRITER_COMPATIBILITY.md` cover the isolated candidate. App/Undo physical routing stays unwired.
  See `TASK_039_PHYSICAL_WRITER_CLOSURE.md`; broader staging boundaries remain blocked.

## TASK-037 bounded online release repair

- Persisted `normalizePreparation()` accepts RTDB-omitted empty ID arrays without relaxing
  confirmation inputs, invalid-list validation, source-change comparisons or plan authority.
- Notification-only `doPing()` captures the completed due instant before advancing its interval.
  `swPingSessionKey`, `swPostPing` and `swDeliverPing` send owned, keyed due events; `swSchedulePing`
  retains the next backup. A page epoch fences deferred posts; `cancelNativePing` also cancels web
  reminders. Visibility cancellation is nonterminal, Stop/account detach retires the cached session.
- `sw.js` shares `deliverPing` between the worker backup and page due event. Bounded recent-session
  receipts deduplicate intervals and reject ended-session deliveries/clicks. Existing unkeyed client
  messages remain supported. Worker-process lifetime guarantees and snooze/periodic-tick interference
  remain existing limitations, not new delivery architecture or timing contracts.
- Strict tests: `notification-reliability.test.js`, `online-planner-sdk.test.js` and existing planner
  model/UI suites. Governed generation: `20261027-task037-online-release-repair-v1`.

## TASK-035 bounded release reliability closure

- `restoreTimerAwayState` restores valid expired ordinary sessions with their owned accounting
  anchors; `invalidateTimerRecovery` / `isCurrentTimerRecovery` bind delayed recovery to the
  active account/device/session. Pending recovery holds its ticker and preserves the original heartbeat.
- `syncTimerState` conditionally publishes a restored ordinary timer against its saved pre-restore
  stamp. Newer server Stop/takeover wins; a changed local cursor catches up through the same conditional
  boundary. Exact submitted echoes cannot rewind it. Existing Focus reconciliation stays separate.
- `_doQuickSave` records the pending span through Save, advances existing task/block accounting
  cursors and gives entry Undo a guarded cursor receipt. Optional `trackingStartedAt` on the same
  timer preserves hero/HUD presentation origin; it has no recorded-time authority.
- `newEntryId` (storage.js) supplies positive safe-integer identities for new quick-retro records,
  independent of event timestamps. Existing records retain their IDs; chronology remains `tsStart`/`ts`.
- Tests: original seven assertions plus bounded lifecycle/Undo/browser checks in
  `tests/daily-use-reliability.spec.js`; two-client local SDK proof in `entry-reliability-sdk.test.js`
  runs through the existing fence SDK gate. Generation: `20261027-task035-release-reliability-v1`;
  Brain Dump remains unchanged. Release evidence: `TASK_035_RELIABILITY_CLOSURE.md`.

## TASK-033 owner visual refinement (isolated from protected ff3d426)

- Existing Up Next actions disclose through `.execution-alternatives`; the current action and Next stay visible.
  `renderTodayActionStrip` closes alternatives on a state transition and leaves free-form controls available.
- Existing eight destinations remain unchanged. At phone/tablet widths four stay in the bar plus More;
  `#nav-more-dialog` invokes the original secondary buttons, using native dialog focus/Escape behavior.
- `.pt-source-jump` opens/focuses the existing read-only Q1/Q2 list. No promotion path is connected.
  Planner headings say Plan your next day; explicit future days retain their authoritative named date.
- Visual evidence and pending owner approval: `TASK_033_VISUAL_REVIEW.md`.
  Governed generation: `20261027-task033-visual-refinement-v1`; Brain Dump generation unchanged.

## TASK-033 product quality candidate (from protected TASK-031 d7e01d0)

- Existing My Day/Plan Tomorrow adapters keep their domain actions. Scoped styles use locally bundled
  Inter, compact preparation cards and consistent controls. `render` puts recommendations after priorities
  in DOM order before restoring disclosures; desktop grid and phone order share that reading order.
- `scripts/runtime-mirror.mjs` includes local CSS `url()` assets, so the same font ships in `www/`.
- Direct edited promotion is NOT connected. Its failed second gate and unconnected prototype are retained
  only in `TASK_033_PROMOTION_CONTRACT.md` / `review-artifacts/task-033-product-quality/`.
- Owner review package: `TASK_033_REVIEW.md`. Governed generation: `20261026-task033-product-quality-v1`;
  Brain Dump retains TASK-031's source-guard generation and unchanged production contracts.

## TASK-031 safe planner candidate (from protected TASK-028)

- `plan-tomorrow-ui.js`: existing preparation renderer and actions now sit in the approved desktop modal/mobile
  sheet. `considerationHtml` projects at most two explicit Q1 and two Q2 captures from the owned repository,
  read-only, with existing Brain Dump navigation. No candidate insertion/promotion call is added.
- Planner draft lifecycle: account/target-scoped bounded session checkpoint, draft-instance-bound input capture,
  explicit keep/discard, owner/source/day/timezone guards, and exact submitted-signature/local/sync feedback.
  Existing `confirmPreparation`, Top 3, scheduling and routine semantics remain authoritative. No new task store.
- `brain-dump-model.js` `arbitratePromotionClaim`: fresh semantic source mismatch aborts; matching claims preserve
  remote source/provenance. `brain-dump-sync.js` / `brain-dump-ui.js` surface `source-changed` and retain retryability.
  Existing rules builder predicate `claimSourcePreserved` restricts new claims to unchanged source text/answers/status,
  protecting against the demonstrated pre-fix-client write too. No wire/schema/claim identity change.
- Actual evidence, release-order hold and deferred direct candidate insertion: `TASK_031_RELEASE_HANDOFF.md`.
- Tests extend existing promotion/model/sync/rules/emulator/mutation and real-app planning suites. Runtime/shared
  copies are generated. Governed generation: `20261026-task031-safe-planner-v1`; Brain Dump: `20261026-task031-source-guard-v1`.

## Daily Command Center V1 (TASK-028 local candidate)

- `daily-command-center.js` is a classic presentation adapter over existing My Day timeline rows. `refresh`
  upgrades source-rendered rows to native single-open detail cards, retaining original edit/completion controls,
  recorded-group edit identity and evidence labels. `editableSource`, `execute` and `deletePlanned` re-read the
  exact Plan Authority target/item and account scope; deletion tombstones only the planned item.
- `daily-command-center.css` owns the My Day-only desktop dashboard/sidebar, mobile order, compact cards and
  vertical time indicator. Existing Brain Dump/Eisenhower UI remains unchanged. `refreshOverview` reads current
  priorities and preparation; it introduces no AI status, domain store or scheduler.
- `planning-continuity-ui.js` task editor exposes optional bounded plain-text `description` on the existing item.
  Existing item-wide merge and plan write paths retain it. No entry fields, sync/rules or backend changes.
- Plan Tomorrow keeps its existing draft/authority/confirmation flow, presented full-screen by `plan-tomorrow.css`;
  `plan-tomorrow-ui.js` puts priorities before routine/reconciliation context.
- Index hooks: `renderTodayActionStrip` and the composed timeline part of `renderToday` call the optional adapter.
  Tests: `daily-command-center.test.js`, `tests/daily-command-center.spec.js`; generated `www/` parity only.

## Historical task resolution (TASK-018, approved Refined A)

- `task-completion-model.js`: typed original identity, resolution validation, canonical hashes and conservative
  Firebase wire comparison. `task-completion-repository.js` stores account-bound pending commands only.
- `task-completion-sync.js`: authenticated inspection/commands, exact receipt recovery, revision-aware Undo,
  source/context listeners and account-generation guards. No optimistic durable completion or task cache.
  TASK-158 (DECISIONS #103): `ticking(entry)` = pressed here and on its way, for rows only; mutations go one after another; index.html `tickWhileTimerStops()`, `planTickWaits()`, `withShownTick()` for today's rows; planning-continuity-ui.js `noteTick()`, `tellLostTicks()` for a press that was not kept when the app closed, `showRefusal()` for refused ticks (also `tellTickRefused` from index.html).
  `accountTimezone()` exposes the account zone (`rooms/<uid>/settings/timezone`) from the latest fresh inspection;
  `complete()` chooses date/zone after its own refresh, never the device-locked `ta3-tz`. UI: `completionZone()`/`completionToday()`
  (planning-continuity-ui.js) only size the Done-earlier picker.
- `functions/src/completion-api.js`: dedicated Firebase-session authentication, immutable snapshot validation,
  bounded room CAS and authoritative receipt readback. `completion-domain.js`: the explicitly owner-approved
  privileged exception; owner-derived paths, streaming bounds, mandatory ETag and independent resolution-only
  write lens. Existing user-scoped Action API cannot import this exception. `functions/index.js` exports the
  separate completion function with a required dedicated-service-account parameter; no deployment performed.
- `functions/src/completion-telemetry.js` (`meterTransport`, `completionEvent`, `emitSafely`): one sanitized
  structured event per completion request (op/outcome/allowlisted reason/CAS attempts+412 conflicts/reads/
  per-request total room-read bytes bucket (`readBytes` = sum over all room reads in that request; an 8 MiB mutate reads twice ⇒ `gt16MiB`; NOT room size — oversize rooms are `reason=ROOM_TOO_LARGE`/`sizeRefusal`), response byte bucket/latency/size-refusal/unconfirmedWrite/severity). Fixed vocabularies and counts only — never UID, path, task,
  identity, dates, zone, operation IDs, ETags or tokens. Wired via `createCompletionHandler({ log })`.
- Rules builder/generated rules deny all direct resolution writes; owner reads inherit existing isolation.
  `functions/shared/task-completion-model.js` is generated from the root source.
- `plan-authority.js`: `rawStaleUnfinished` preserves original history; `staleUnfinished` adds only a confirmed,
  source-matching completion overlay. `storage.js` supplies authenticated context and account/teardown resets.
- `planning-continuity-ui.js` / `.css`: five-row preview, searchable bounded backlog, anchored More/Done earlier,
  separate title access, actual pending/error/unknown recovery and conditional temporary Undo. Existing timeline
  check styling matches Unfinished; timeline completion semantics and Brain Dump behavior stay unchanged.
- Tests: `task-completion*.test.js`, `functions/test/completion-boundary.test.js`, `tests/task-completion.spec.js`,
  retained `tests/unfinished-ux.spec.js`; generated `www/` parity. Governed token
  `20261015-task018-completion-v1`; Brain Dump retains `20261015-task015-plan-tray-v1`.
- Contract: `TASK_018_COMPLETION_DURABILITY_CONTRACT.md`; current evidence/limitations:
  `TASK_018_IMPLEMENTATION_HANDOFF.md`. TASK-017's design-only completion restriction below is historical;
  owner-authorized TASK-018 implements separate resolution facts, never old-day completion or deletion.

## Unfinished UX V1 (TASK-017 review candidate, 2026-10-15)

- `planning-continuity-ui.js`: `staleHtml` renders five ordinary backlog rows per page; native More actions
  holds Move & edit / Reschedule / Not doing this, with source plan and history explanation. `staleAction`
  rechecks recoverability; `undoStaleDismissal` uses the existing authority undismissal API, exact session/
  account/source receipt and `sameOnWire` comparison. `stampStaleMutation` advances both mutation revisions.
  `render` clears receipts on account change and preserves recovery focus/disclosure across refreshes.
- `planning-continuity.css`: `.pc-stale-*` hierarchy, two-line titles, 44px controls and responsive paging.
- Tests: `tests/unfinished-ux.spec.js`; generated root/www parity. Governed token
  `20261015-task017-unfinished-ux-v1`; Brain Dump retains `20261015-task015-plan-tray-v1`.
- Completion/Delete is design-only in `TASK_017_COMPLETION_DELETE_DESIGN.md`; current history semantics unchanged.

## Intelligence V1 (TASK-006 review candidate)

- `intelligence-read-model.js`: `buildIntelligence()` consumes account-proven authoritative snapshots;
  pure, deterministic and read-only. `unambiguousRecords()` excludes same-identity contradictions.
  Current plans/explicit completion, exact linked recorded work, unknown actuals, separate unlinked
  records, approximate day evidence, unresolved captures, existing unfinished-plan recovery and routines.
  Appointments have no completion authority: elapsed time is an unknown outcome, never a missed fact.
  Seven canonical calendar windows and a three-distinct-date threshold derive repeated recorded labels.
- `intelligence-ui.js`: `collectIntelligenceInput()` only READS PlanAuthority and scoped Brain Dump,
  appointments, broad-evidence and routine repositories. Uses existing manual/Focus routine completion;
  external Ledger completion is explicitly unevaluated because its cache has no account ownership proof.
  `renderIntelligence()` mounts in `#intelligence-panel` / `#intelligence-root` on My Day, with fact,
  derived, unknown and pattern labels. Toggle, explicit refresh and visible 30s tick recompute snapshots.
  `resetIntelligenceForAccount()` clears hidden DOM at the account rebind seam in storage.js.
- `getIntelligenceAppContext()` in index.html supplies owner proof, canonical calendar bounds,
  `entryTimeRange()` and `hasConfirmedEnergyClassification()` projections, raw routine evidence and
  live timer/Away/Break state. No domain writes or persistent Intelligence cache.
- Tests: `intelligence-read-model.test.js` and `tests/intelligence.spec.js`. Governed runtime token
  `20261007-intelligence-v1`; Brain Dump retains its independent generation. Mirrors generated only.

## Action API V1 architecture, TASK-010 Brain Dump create, TASK-011 plan create and TASK-012 plan item mutations

`docs/CHRONASENSE_ACTION_API_V1.md` defines Firebase Functions v2 HTTPS backend, Worker service authentication, user-scoped RTDB authority, typed query/command contracts, receipts, idempotency, revisions, time handling, scopes, errors, security, phases and stop conditions. `contracts/CHRONASENSE_ACTION_PROVENANCE_V1.md` defines controller-action provenance and its boundary from the evidence semantics in `contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md`. TASK-010 adds only `brain_dump_add`: `functions/src/command-identity.js` defines action/capture IDs; `functions/src/brain-dump-action.js` owns deterministic create/reconcile and receipt transitions; `functions/src/user-scoped-rtdb.js` performs conditional user-scoped capture create/readback; `functions/src/infra-rtdb.js` limits ETag receipt updates to private paths; `workers/chronasense-conversational-bridge/src/mcp.js` exposes the scoped MCP tool and typed unknown retry result. `creationActionId` is preserved by `brain-dump-model.js` and protected by generated rules; claim-bearing tokens are restricted to marked capture create. `functions/proof/auth-action-claim.mjs` proves the local Admin custom-token → Auth exchange → RTDB claim path. Decision 36 records rollout order and residual read capability. The Brain Dump import-map generation is `20261012-brain-dump-action-attribution-v1`.

TASK-011 (DECISIONS #37) adds only `plan_create`: an Action API plan item `api1_<uuid>` with immutable `creationActionId` is a location-bound keyed item at `calendarPlanFences/<planId>/api1_<uuid>` (never in the plan's `items` array). `plan-item-origin.js` owns `isActionPlanItem`, `actionPlanItemIdFor`, `fencedMoveRefusal` and `ACTION_PLAN_ITEM_MOVE_REFUSED` and counts action items as fenced (split/fold/merge); `plan-authority.js` `updateItem` refuses their cross-day move and the `saveItems` funnel never introduces one into a plan; `planning-continuity-ui.js` pins their date. `functions/src/envelope.js` (`COMMAND_KINDS`, `planItemTime`) validates the structured intent before any receipt; `functions/src/plan-create-action.js` owns receipt claim/replay/takeover (REJECTED only on a first attempt), exact-child attribution, Plan Authority target checks (via `plan-read.js`), `ensurePlanOrigin` (freezes an absent plan's canonical origin) and conditional create/readback; `functions/src/user-scoped-rtdb.js` `createPlanItemIfAbsent`/`readPlanItem` pin the one child, `readCalendarPlanWithEtag`/`putCalendarPlanIfMatch` the one plan record (owner token, ETag CAS) and mint the plan-scoped token (`chronasenseActionKind`, `chronasenseActionTarget`); `plan-read.js` reads action items at their calendar fence child. `scripts/firebase-rules-builder.mjs` `actionPlanItemRules` + ten mutation-proven predicates. Worker: `plan_create` tool and `chronasense:plan.write` scope (`mcp.js`, `index.js`, `action-client.js`). Tests: `plan-action-item.test.js`, `functions/test/plan-create-action.test.js`, `workers/.../test/plan-create.test.js`, emulator/mutation suites. The governed import-map generation moved to `20261012-task011-plan-action-items-v1`.

TASK-012 (DECISIONS #38) adds `plan_set_completion`, `plan_edit`, `plan_move`, `plan_delete` (no client change; rules change only for `api1_` relocation: `scripts/firebase-rules-builder.mjs` `actionPlanItemRules` `moveIn`/`moveOut` + `actionRelocationImmutable`). `user-scoped-rtdb.js` `lockActionPlanItemForMove` + `relocateActionPlanItem` + `plan_move` token claims (R1: move lock, `lockCreate` and four lock predicates in the rules builder; `plan-read.js` `itemRevision` excludes the lock); `fence-rules-fixtures.js` `moveToken`/`movePatch`; client proof in `plan-action-item.test.js`. `functions/src/envelope.js` `COMMAND_KINDS` (`mutation: true`) + `planMutationParameters` validate the structured intent and require `expectedRevision`; `functions/src/plan-mutation-action.js` owns `mutatePlanAction` (receipt claim/replay/takeover, intent, observe → proof → precondition → decide → origin → one conditional write), the pure `planMutation` (server twin of `updateItem`/`completeCarryoverItem`/tombstone) and `wireForm`; it reuses `ensurePlanOrigin`/`hasOrigin` exported from `plan-create-action.js`. `functions/src/user-scoped-rtdb.js` adds `readPlanFenceItemWithEtag`/`putPlanFenceItemIfMatch` and `readCalendarPlansWithEtag`/`putCalendarPlansIfMatch` (owner token, pinned, ETag only). Worker: four tools in `mcp.js` (`mutationTool`, `REVISION_RULES`), scopes in `action-client.js`, consent wording in `index.js`; `scripts/deploy.mjs` is the deploy gate for the five plaintext bindings. Tests: `functions/test/plan-mutation-action.test.js`, `plan-mutation-anchors.test.js` (source-mutation anchors), `plan-domain-support.js` (RTDB-shaped fake), N1/N2 in `plan-create-action.test.js`/`user-scoped-rtdb.test.js`, TASK-012 cases in `firebase-rules-emulator.test.js`, Worker `plan-mutation.test.js` and `deploy-bindings.test.js`.

## Brain Dump screen (TASK-108, 2026-12-24) — current view, read this first

Only the VIEW changed: `brain-dump-model/-repository/-promotion/-sync.js` are untouched, and everything below about claims,
sync and rules still holds. Brain Dump generation: `20261224-task108-brain-dump-v1` (import map, script tags, both stylesheets).

- `brain-dump.css` (new, `.bd-*`, rem sizes): all styles of the screen. `--bd-quiet` replaces `--muted`, which fails 4.5:1.
- `brain-dump-ui.js` view: `GROUPS` (Do first, Plan it, Hand off, Maybe later = do-first, schedule, delegate-candidate, archive-candidate;
  the My Day tray uses the same names). State: `openNewId`, `openPanel {id, kind}`, `handledOpen`, `expandedSections`.
  - Built once by `mountShell()`, then patched: `render()` -> `patchList()` -> `rowNode()` / `patchRow()`. Row nodes live in `rowNodes`;
    a form that is open is never replaced (DECISIONS #75). `rememberFocus()` / `rememberPlace()` keep focus, caret and reading position.
  - `render({ next: true })` only after the user's own finished action: focus goes to the next row. In every other redraw a control that is gone
    leaves the focus on the same item's More, or parked on a heading that does nothing (`park()`; the keydown handler in `mountShell()` swallows keys
    typed there). `shownAs`, `describeChange()` and `unsavedWords()` say what happened.
  - Open forms follow the stored item: `followEdit()` (untouched fields take the new value, a field changed on both sides shows `.bd-conflict` until
    `settleConflict()`; `saveHandledEdit()` sends only changed fields) and `followDay()` (the day picker after midnight).
  - Rows: `newRow()`, `sortedRow()`, `handledRow()`; forms: `scheduleFormHtml()`, `handoffFormHtml()`, `handledEditFormHtml()`.
  - Actions: `sortInto(id, group)` (one tap = both answers through `triageCapture`; also moves a sorted item), `openNew()`, `toggleMore()`,
    `toggleHandoff()`, `toggleSchedule()`, `toggleHandled()`, `showAll()` (10 rows a section, 20 in Handled). `guardDoubleTap()` ignores a
    second tap on a different control at the same spot until 350 ms after the last change was painted (`quietAfterPaint()`).
- Removed: `setTriageAnswer()`, `saveTriage()`, `QUADRANT_LABEL`, `TRAY_CHIP`.
- Tests: `tests/brain-dump-organised.spec.js` (new), plus the three older `tests/brain-dump-*.spec.js`.

## Brain Dump + Eisenhower V1 (candidate, 2026-10-01; FIX FIRST rounds 1-3, 2026-10-02; Production UX Correction V1, 2026-10-03)

TASK-016 promotion reliability: `handleRemoteRecord()` emits a separate `onOutstandingClaim` state
observation for active claims even on unchanged merges; `attach()` emits `onHydrated` once after the
first owned snapshot. Both use the existing `refreshBrainDumpSurfaces` / `maybeReconcile` path.
The UI also sweeps at initialization, `online`, and visible `visibilitychange`, with no polling.
`promoteFromUi()` holds `inFlightPromotionIds` through the foreground await and clears it in `finally`;
`promotionPending()` combines that guard with the separate UNKNOWN `pendingPromotionIds` lifetime.
The two surfaces share this guard and cause-neutral feedback. Core claim, destination, expiry and
account protocols are unchanged. Current Brain Dump generation: `20261021-task016-promotion-reliability-v1`
(supersedes historical tokens below). Regressions: `brain-dump-sync.test.js`,
`tests/brain-dump-plan-tray.spec.js` (C1–C14 matrix evidence in TEST_REPORT.md).

Production UX Correction V1: `promotedTo()` (model) lets a foreground promotion recognize its own claim
already finished by the listener-driven reconciler. `editHandledCapture()`/`reopenCapture()` +
`reopenCount` (model), `editHandled()`/`reopen()` (repository), and Recently handled Edit / Reopen / Open in
plan (UI). See DECISIONS #31. FIX FIRST: `samePromotionIntent()` (exact intent), the reopen-aware
record generation `schemaVersion: 2` with a monotonic merge plus a `firebase.rules.json` anti-downgrade
`.validate`, and `promotionDestination()` (promotion.js). FIX FIRST #2: `normalizeCapture` accepts the
Firebase-pruned wire form (absent optional nullable fields = null), and promotions carry `intentRecorded`.
Test fakes use `brain-dump-test-support.js`'s `pruneLikeFirebase`/`wireCopy`, pinned to the real-SDK
recording in `fixtures/brain-dump-rtdb-wire-capture.json`. Claims carry `revokedAt`; records carry
`claimEpoch` + `expiredClaim`. `settleOutstandingClaim()` (promotion.js) drives each claim: an open day
writes the item and finalizes; an ended day revokes it (`revokeClaimRemote`), reads Plan Authority's
`remoteItemPresence`, then finalizes or recovers (`resolveExpiredClaimRemote`, sync.js). ARCHITECTURE FIX
#5, the promotion fence (DECISIONS #33, which supersedes #32's representation): a FENCED item
(`bdp1|<captureId>` + `brainDumpOrigin { v: 2, claimEpoch, type, store, targetKey }`) lives at a stable keyed child
OUTSIDE the plan record (`calendarPlanFences/`, `operationalPlanFences/`, `planFences/`), bound to one physical location for
life. `plan-item-origin.js` (governed, pure) holds the origin contract, `physicalTargetKey`, the fenced-item merge laws
(newer epoch wins, tombstone monotonic), exact-presence and the per-bridge queue guard; `plan-fence-sync.js` (governed, new)
is the Firebase boundary (one create-or-merge transaction per fenced item, one exact-child read), shared by the calendar and
operational bridges and, through `globalThis.PlanFenceSync`, by `storage.js` (legacy). Plan Authority keeps ONE local array:
`mergeRemoteFenced` / `applyRemoteFencedLegacyItems` fold fenced items in, `splitFencedItems` takes them out on push.
`remoteItemPresence(target, itemId, { expected })` reads the exact child. A fenced task cannot change plan (`updateItem`, the
`saveItems` funnel, the task editor in planning-continuity-ui.js, and the server all refuse). `firebase.rules.json` is
GENERATED by `scripts/firebase-rules-builder.mjs` (`npm run check:firebase-rules`). brain-dump-ui.js runs it from
maybeReconcile and from a bind-time sweep. Tests: `firebase-rules-emulator.test.js`, `brain-dump-fence-sdk.test.js`,
`firebase-rules-mutation.test.js` (need Java: `npm run test:fence`), `plan-item-origin.test.js`, `plan-fence-sync.test.js`,
`legacy-fence-sync.test.js`, `plan-authority-fence.test.js`, `fence-source-mutation.test.js`; the real cf43080 client lives in
`fixtures/cf43080-client/` (hash-pinned).

TASK-015 My Day planning tray (review candidate, 2026-10-15): `<section id="bd-plan-tray" hidden>` in `#view-today`,
directly after `#planning-continuity-section`, rendered by `brain-dump-ui.js` itself (shares `pendingPromotionIds`,
the reconciler and the promotion path with `#bd-root`). Functions: `renderTray()` (exported; hidden + emptied with 0
untriaged and 0 triaged), `trayDays()` (Today = `current()`; Tomorrow = `next(current())` only when
`dayForScheduledDate(date, '')` resolves to that same id), `trayDateHint()` (mirrors planning-continuity-ui.js
`taskDateHint`), `trayRowHtml()`/`trayButtonHtml()`/`trayOrder()` (do-first > schedule > delegate > archive, then
createdAt), `toggleTray()` (device-local `ta3-bd-tray-open`), `showAllTray()`, and `trayPlace(button, kind)` (midnight
guard via the button's `data-bdt-today`/`data-bdt-target`/`data-bdt-date`, then `doToday()` or `scheduleTo()`).
`scheduleTo(id, { dateKey, when, durationMinutes })` is the DOM-free Schedule promotion now shared by `confirmSchedule()`.
`render()` also calls `renderTray()`; `refreshBrainDumpSurfaces` re-renders the tray when the Brain Dump view is not
active; `globalThis.refreshBrainDumpTray` is called from index.html `refreshAuthoritativePlanSurfaces()`. Styles:
`brain-dump-tray.css` (`.bdt-*` only, own `?v=20261015-task015-plan-tray-v1`). The tray has no element ids. Brain Dump
generation token is now `20261015-task015-plan-tray-v1`. Tests: `tests/brain-dump-plan-tray.spec.js`.

New nav entry `#nav-braindump` / view `#view-braindump` (mounted between My Day and Week), rendered
entirely by `brain-dump-ui.js` into `#bd-root` via `showView('braindump')`. Independently versioned as its
OWN generation inside the shared import map: all five `brain-dump-*.js` modules map to
`?v=20261005-brain-dump-location-bound-fence-v1`, the token the `brain-dump-sync.js` / `brain-dump-ui.js` entry
tags carry. They are not part of the governed Personal Day / plan token, since nothing in that group
imports them. (Until FIX FIRST the internal imports were bare, which let a fresh entry link against a stale
cached model.) `storage.js` itself (wiring `BrainDumpSync.attach()`/`pushAllLocal()`/
`detach()` into `startSync()`/`.info/connected`/`teardownRoomListeners()`) IS in the governed group — its
FIX FIRST (round 1) change moved the whole group to `20261003-brain-dump-promotion-fence-v1`; the location-bound
fence (DECISIONS #33) moved it again to `20261005-location-bound-fence-v1` (`plan-fence-sync.js` joined the group).

Firebase: `rooms/$roomId/brainDump/$captureId` is owner-only and governed by the capture state machine
(DECISIONS #33): id === its key, a claim is only ever the same claim plus `revokedAt`, then promoted or recovered at
`claimEpoch + 1`; there is NO `.write` grant on `brainDump` itself (no parent overwrite, no capture deletion).
`.read` is inherited from the room-level rule. Covered by `firebase-rules.test.js` and the real emulator suites.

- `brain-dump-model.js` (pure): capture schema (`untriaged -> triaged -> [claimed] ->
  {promoted|archived|delegated}`, terminal/idempotent), atomic `triageCapture` (both important+urgent
  together), deterministic plan-item id `brainDumpPlanItemId()` -> `bdp1|<captureId>`, the
  `promotionClaim` field (now also carrying `when`/`durationMinutes`, round 3 — see
  `reconcilePromotionClaim` below) + `claimPromotion()`/`finalizePromotion()` (the pure two-phase
  promotion functions), an AUTHORITY-RANK merge (`mergeCaptureRecords`: promoted(3) > claimed(2) >
  archived/delegated(1) > active(0) — protects an ALREADY-ESTABLISHED claim/promotion from a stale
  archive/delegate's own later push), and `arbitratePromotionClaim()` — the STRICTER gate a BRAND NEW
  claim must pass against authoritative REMOTE truth: refuses outright (no write at all) if remote is
  already a settled terminal state, never merely out-ranked. See the file's own banner for why these are
  two different rules.
- `brain-dump-repository.js`: room-scoped (`ta3-brain-dump-v1:<roomId>`), mirrors
  `commitments-repository.js`'s envelope/validate-before-write/`mergeRemote` seam. `claimPromotion()` is
  LOCAL-ONLY (superseded as the production path by `claimPromotionRemote` below); it remains as a
  building block and pure-local test seam. `finalizePromotion()` is still the production phase-3 path.
- `brain-dump-sync.js`: `rooms/<room>/brainDump/<captureId>`, one whole-subtree listener + per-record
  transaction push, same owner-mismatch/offline-queue/stale-token discipline as `commitments-sync.js`.
  Wired into `storage.js`'s `startSync()` / `.info/connected` reconnect / `teardownRoomListeners()`.
  `claimPromotionRemote(id, promotion)`: the production phase-1 promotion entry point — a real
  `.transaction()` against the AUTHORITATIVE REMOTE record using `arbitratePromotionClaim()` as its
  update function. Round 3: the transaction (`attempt`) is NEVER abandoned merely because the foreground
  caller's bounded wait (`withTimeout`, default 8s) expired — `finishClaimAttempt()` always processes its
  real eventual result, re-checking room ownership AT SETTLEMENT TIME, and fires the ordinary
  `onRemoteChange` hook either way. A timeout now resolves `{ok:false, reason:'pending'}` (outcome
  UNKNOWN) — `'offline'` is reserved for a transaction that never started or a definite transport
  rejection, never a timeout.
- `brain-dump-promotion.js`: Do Today / Schedule — `promoteCaptureToPlan()` is `async`. Three phases:
  CLAIM via the injected `claimPromotionRemote` (authoritative-remote-first), CREATE via
  `PlanAuthority.addItem()` using the deterministic id, FINALIZE via `repository.finalizePromotion()`
  (local-first — safe by this point, reads the destination off the capture's OWN claim). Archive and
  Delegate never touch Plan Authority and fail closed (`reason: 'promotion-claimed'`) the instant a claim
  is outstanding LOCALLY — handled directly in `brain-dump-ui.js` via
  `repository.archive()`/`repository.delegate()`; during a 'pending' window (no local claim written yet)
  they remain available on purpose, per round 3 — the authoritative remote ordering, not which local toast
  appeared first, is what decides that race. Round 3 adds `reconcilePromotionClaim()`: resumes an
  ALREADY-WON claim purely from its own persisted provenance (`targetById(claim.targetId)` rebuilds the
  ORIGINAL destination, never a freshly re-derived one) — succeeds from any session that observes the
  claim, including one that never made the original call (the abandoned-claim / "ghost claim" fix). Wired
  into `brain-dump-ui.js`'s `refreshBrainDumpSurfaces` (the sync bridge's `onRemoteChange` hook), so it
  runs automatically on late settlement, an ordinary listener update, reconnect, or fresh hydration — with
  an in-memory in-flight guard (`reconciling`) against redundant concurrent attempts for one capture.

## Calendar-Native Plan Identity V1 (candidate, 2026-09-27)

- `calendar-plan-model.js` (pure): identity `cal1:<date>`, item time truth (`when` + `whenDayOffset` + item-owned
  `whenTz` -> `calendarItemInstants`), `stampCalendarItemTimes` (the ONLY place a zone is frozen), record merge
  (`mergeCalendarPlanRecords`, `restorePrunedPlanRecord` for Realtime Database pruning), activation facts
  (`effectiveActivation`: earliest `(activatedAtMs, id)` provenance plus minimum `activationDate` routing
  bound), `calendarAuthorityForDate`.
- `calendar-plan-repository.js`: room-scoped plans + activation facts, owner-guarded, validating (an invalid
  item throws before anything is written), no fallback to any legacy store. TASK-064: read paths go through
  `viewPlansEnvelope`/`viewAuthorityEnvelope` (memo keyed by storage key + exact raw string, deep-frozen, never
  returned: `read`/`listAllRaw`/`listAllActivationsRaw`/`status` hand out `cloneStored` copies); write paths keep the
  fresh `readPlansEnvelope`/`readAuthorityEnvelope` (= `parse*Envelope(storage.getItem(key))`).
  `personal-day-boundary-model.js` / `plan-tomorrow-model.js` reuse one Intl formatter per zone string
  (`cachedFormatter`; `planDateFormatters`) and remember only zones that resolved (TASK-064).
- `calendar-plan-sync.js`: `rooms/<room>/calendarPlans/<id>` (per-record transaction, per-item merge) and
  `rooms/<room>/calendarPlanAuthority/<factId>`; listener generation/room guards, explicit per-room authority
  hydration proof, account-switch reset, hydrate, foreign-room teardown. Authority facts hydrate before
  local-minus-remote set difference; only missing children are create-if-absent transactions. Same facts
  are no-ops and same-id contradictions surface conflict without overwrite.
- `calendar-plan-live.js`: `window.CalendarPlanLive` — `activate()`, listener lifecycle (`attachLive`,
  `refreshLive`, `tick`, `detach`), `pushAllLocal()` (every calendar plan), and tri-state authority
  (`UNKNOWN`/`LEGACY`/`CALENDAR`). UNKNOWN is read-only; a valid cached fact establishes CALENDAR.
- `calendar-plan-ui.js`: Settings "Plan day" (`#calendar-plan-settings`), the Today switch card and read-only
  "Older plans" (`#calendar-plan-section`).
- `plan-authority.js`: third store `calendar` behind the same targets. Public chain (`current`, `upcoming`,
  `containing`, `next`, `previous`, `dayAhead`, ...) is calendar-first for calendar-authoritative dates and
  delegates to the untouched `legacy*` functions otherwise. New: `calendarActive/Activation`, `activateCalendar`,
  `boundaryEnabled` (the legacy boundary exists) vs `enabled()` (operational personal-day mode is IN FORCE: boundary
  and no cutover), `isCalendarAuthoritative`, `calendarCarryoverFor`, `supersededPlans`, `itemInstants`,
  `calendarStreak`, `authorityState`, `reviewEvidenceWindow`. Legacy mutations fail while authority is UNKNOWN;
  Review evidence derives from the frozen target zone and item instants. Legacy days carry `supersededAtMs`.
- `stale-plan-recovery-model.js`: honours `supersededAtMs` and an optional per-item end (`itemEndMs`); relocation
  claims choose one canonical destination for the source-owned `ocarry1|<day>|<item>` recovery identity.
  Equal-content claims converge; divergent highest-revision content derives an order-independent recovery
  conflict whose candidates remain visible. `plan-authority.js` resolves an explicit choice with a later
  revision, and `planning-continuity-ui.js` exposes both tasks plus destination/date/time and actor in the
  existing Unfinished surface; full relocation provenance remains internal.
- `plan-tomorrow-model.js`: `planItemEndTime(when, minutes, wrap)` / `formatPlanItemSchedule` allow a calendar
  item to cross midnight and label a next-day item; every legacy caller is unchanged (`wrap` defaults false).
- `storage.js`: attaches/re-pushes/detaches `CalendarPlanLive` and `PlanByDeadlineSync` with the rest of the room;
  legacy date-plan re-push occurs only after trustworthy LEGACY authority.
- `personal-day-boundary-live.js`: preserves local operational-plan recovery data but gates ordinary remote
  operational-plan writes/re-pushes on trustworthy LEGACY authority.
- `firebase.rules.json`: owner-only immutable activation-fact creation, exact required/no-extra child validation,
  stable structural date/timezone validation, numeric instant bounds, and the server-side post-cutover write
  barrier for `plans`/`operationalPlans`. Full IANA/date-in-zone/leap semantics stay runtime-validated. Rules are
  local-only here; deployment is a separate release action before runtime/device updates and owner activation.
- Tests: `calendar-plan-{model,repository,sync,live}.test.js`, `plan-authority-calendar.test.js` (production-
  equivalent modules), `npm-test-wiring.test.js` (the wiring itself), `tests/calendar-native-plan-identity.spec.js`.

## Configurable 24–48 Hour Daily View V1 (2026-10-02 review candidate)

- `daily-view-window.js` (new, pure, own entry tag): `normalizeDailyViewHours()` (24–48, default 36),
  `dailyViewWindow(dateKey, hours, timezone)` → `{startMs, endMs, factualDateSegments, sourceDateKeys}`,
  `intersectsDailyViewWindow()` (half-open), `deriveDailyViewPlannedRows({dateKey, hours, authority,
  commitments, commitmentsBetween})` — reads only D-1/D/D+1 calendar plans through PlanAuthority and keeps
  each row's owner `dayId`/`itemId`. Exposed as `globalThis.DailyViewWindow`.
- `index.html`: `dailyViewHours()` / `saveDailyViewHours()` / `renderDailyViewHoursSetting()` (Settings →
  Daily view, device-local `ta3-daily-view-hours`), `dailyViewTemplateEntries()`, `civilWeekday()`;
  `renderToday()` uses the window for calendar targets; `assembleTodayTimeline()` accepts a
  `templateEntries` override; `renderPlannedTimelineRow()` adds owner / carry-in labels and
  `data-plan-day-id`; `renderDateBreakRow()` adds `· NEXT DAY`.
- `tomorrow-timeline-model.js`: `extendedMyDayEnd` / `MY_DAY_EXTENSION_PADDING_MINUTES` removed.
- Tests: `daily-view-window.test.js`; browser acceptance in `tests/calendar-native-plan-identity.spec.js`.

## My Day UX Simplification V1 (2026-09-19 review candidate)

- `index.html`: the My Day view's visible order is quiet date header, `UP NEXT`, universal
  `+ Add`, one always-open timeline, compact unfinished recovery, compact partner/streak, then
  calendar-day So Far. The timeline header owns the authoritative interval plus previous/next and
  calendar navigation. Redundant legacy planning containers remain hidden only where their
  internal rendering is still needed for compatibility; they are not parallel user-facing truth.
- `tomorrow-timeline-model.js`: `deriveMyDayPlannedRows()` is the pure typed projection for plan
  items and commitments. It preserves canonical ids/source type, separates untimed `ANYTIME`
  rows from timed rows, and supplies deterministic same-time ordering before the existing
  actual/template/gap rows are composed.
- `plan-authority.js`: `previous()`, calendar-date ownership, and identity-preserving
  `updateItem()` support timeline navigation and edit/reschedule.
  `scheduledDateForTarget()` is a non-throwing optional date hint, while
  `civilDateForTimeInTarget()` resolves an entered clock time inside a selected target's half-open
  interval without guessing DST ambiguity. Explicit date edits retain the approved local-noon or
  exact date/time ownership contract; `addItem()` and direct edits reject ended targets by interval
  end. Priority-cap checks stay authoritative.
- `plan-authority.js` recovery (TASK-111, DECISIONS #86): `placeStaleItem()` is the one writer behind `moveStaleItem()` and `rescheduleStaleItem()`;
  `visibleDays()` is every known day without the copies that lost to a later move. Deadlines (TASK-114): `deadlineSaveTime()`, `deadlineIdSavedAt()`,
  `pickDeadlineRevisionId()`, `withoutOvertaken()` in `plan-by-deadline-model.js`. `PlanByDeadlineSync.serverTimeNow()` is the server's time heard on this page or null;
  `plan-by-deadline-ui.js` passes it to `proposeDeadline(candidate, nowMs, { sure })`. Going back to the release before: `tests/planning-way-back.spec.js`.
- `plan-authority.js` stored moves (TASK-129, DECISIONS #86): `originDayOf()` gives the day a carried task came from. `saveItems()` = `movesToRepair()` (with `moveIsRefused()`, the server's own conditions, and `plannedTimeInDay()` of planning-numbers.js, so that finished days count as before) + `writeItems()`.
- `plan-item-relocation.js`: pure relocation-revision normalization, deterministic comparison,
  next-sequence construction, and canonical active-location projection across both plan stores.
  Legacy and operational merge functions consult the same comparator, so ordinary stale source
  edits cannot erase a known move and later explicit moves remain possible.
- `planning-continuity-ui.js` / `.css`: universal Add, target-anchored versus explicitly dated
  item-centric date/time/kind editing,
  typed planned-row controls, bounded Anytime expansion, compact stale recovery, responsive
  layout, and accessible touch targets. Full stale and future-day tools remain secondary.
- `daily-routines-ui.js` / `index.html`: routine checklist/configuration opens in the secondary
  routines dialog; the Needs You action opens that dialog and focuses its expanded details.
  Routine ids and calendar-day completion semantics are unchanged. So Far is visibly labelled
  `Calendar today`; it remains calendar-day evidence.
- `operational-plan-ui.js`: the former standalone My Day summary renders only the exceptional
  orphan-preparation recovery state, not the normal page.
- `tomorrow-view-ui.js`: the retained secondary planner defaults to Today internally and cannot
  restore the removed Today/Next switcher on the primary My Day page.
- `www/`: runtime mirror of all changed production assets; keep exact parity with root files.
- Tests: pure projection/authority coverage is in `tomorrow-timeline-model.test.js` and
  `plan-authority.test.js`; end-to-end user journeys and chaos cases are principally in
  `tests/planning-continuity.spec.js`, with retained-domain regressions across My Day, planning,
  commitments, routines, partner/accountability, persistence, evidence, and boundary specs.

**Coverage note (updated 2026-09-19):** the My Day modules changed by this candidate are
summarized above. The older per-module catalog below still documents structure only through
roughly Phase 11.8/12.0A and does not fully catalog every module added later — including detailed
entries for `partner-view-*`, Personal Day repositories/sync, operational-plan repositories/sync,
`shared-accountability-model.js`, and Daily Reconciliation additions. Do not assume a module is
absent because it has no detailed entry below; check the file listing, `git log`, and
`CHANGELOG.md` first.

---

## Evidence semantics

[Canonical evidence contract V1](contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md) defines
accounting day, gap versus unknown, resolution, provenance, measured versus estimated,
question-specific fitness, quarantined semantics, current deviations and the next Focus
truth fix. `capability-career-analytics.js:currentEvidenceScope()` excludes explicit
Ledger schedule assumptions from current capability proof; source records remain intact.
`coarse-life-evidence-model.js`/`-repository.js`/`-ui.js` (Phase 6H, see below) implement the
contract's "duration without placement" positive evidence form as a small local-only store,
independent of `entries[]`. Phase 6I/J (see below) adds the optional whole-day Review
reconciliation prompt (`reviews[k].reconciliation`) and removes the generic Today timeline-gap
interruption while keeping `computeGaps()` and every raw-gap diagnostic intact. Coarse Life
Evidence Durability V1 (see below) makes that store durable across devices/browser-data loss via
account-scoped Firebase sync, `coarse-life-evidence-sync.js` — the pre-dogfood durability gate is
now satisfied. Learning Plans and SOPs sync too (`learning-sync.js`, TASK-084, DECISIONS #62);
local-only remains true for Daily Routines and Capability/Career.

## FILE OVERVIEW

| Block | Lines | Notes |
|-------|-------|-------|
| `<style>` CSS | 1–1018 | All styles inline |
| HTML structure | 1019–2128 | Views, overlays, panels, nav |
| Main `<script>` | 2129–7612 | All app logic |
| Second `<script>` | 7740–7895 | Onboarding init + phone-usage tracking |

**External files loaded (in order):**
- `firebase-app-compat.js` / `firebase-database-compat.js` / `firebase-auth-compat.js` — CDN, line 1296–1298
- `storage.js` — line 1299 → **EXTRACTED** (see below)
- `insights.js` — line 1300 → **EXTRACTED** (see below)
- `focus-wallet.js` — line 1301 → **EXTRACTED** (see below)
- `attention-signals.js` — module script include → **EXTRACTED** (see below; pure Phase 11.8 attention-signal derivation, attaches to `globalThis`)
- `daily-routines-ui.js` — module script include → **EXTRACTED** (see Daily Operating Loop V1)
- `plan-tomorrow-ui.js` — module script include → **EXTRACTED** (imports the pure Plan Tomorrow model, Daily Routines, Learning Next Action, and Life Ledger runtime)
- `learning-plan-ui.js` — module script include → **EXTRACTED** (see below; imports `learning-plan-import.js`, `learning-plan-next-action.js`, `life-ledger-runtime.js`)
- `learning-sync.js` — module script include → **EXTRACTED** (see below; TASK-084/087 account sync of Learning Plans, SOPs and sessions; imports `learning-sync-model.js` and their repositories)
- `capability-career-ui.js` — module script include → **EXTRACTED** (see below; imports Capability/Career model, repository, import, analytics, and reads Life Ledger runtime)
- `life-ledger-export-ui.js` — module script include → **EXTRACTED** (see below; imports `life-ledger-transport.js`)
- `life-feed-model.js` — module → **EXTRACTED** (see below; pure Unified Life Feed projection over Life Ledger events)
- `life-feed-ui.js` — module script include → **EXTRACTED** (see below; imports `life-feed-model.js`, `life-ledger-runtime.js`)
- `life-character-sheet-model.js` — module → **EXTRACTED** (see below; pure Life Character Sheet projection — Phase 7)
- `cross-domain-intelligence-model.js` — module → **EXTRACTED** (see below; pure rule-based "what deserves attention next" engine — Phase 8; consumes the Character Sheet + analyzer, no LLM)
- `cross-domain-intelligence-ui.js` — module script include → **EXTRACTED** (see below; Life view "Next" sub-view — Phase 8; imports the Character Sheet model, the intelligence model, and the three Life stores)
- `life-character-sheet-ui.js` — module script include → **EXTRACTED** (see below; Life view Character Sheet + the three-way sub-nav; imports `life-character-sheet-model.js`, `life-ledger-runtime.js`, `learning-plan-repository.js`, `capability-career-repository.js`)
- `focus-mode.js` — line 7562 → **EXTRACTED** (see below)

---

## EXTRACTED FILES

### storage.js
Lines: external file
Purpose: All localStorage/Firebase persistence, data loading, debounced Today rendering, and cross-device sync helpers with throttled sync-failure feedback, timer sync visibility, and periodic timer/away reconciliation.
Week names and weekly records (TASK-113, DECISIONS #78): `getWeekKey()` (ISO), `currentWeekKey()`, `weekKeyOffsetFromToday()`, `weekKeyMonday()`, `canonicalWeekKey()`, `weeklyText()`, `weeklyVersions(weekKey, part)`, `weeklyPartTime()`, `mergeWeeklyRecord()`, `sendUnsentWeekly()`; constant `WEEKLY_TEXT_FIELDS`; variable `weeklyOnServer`.
Settings between devices (TASK-123, DECISIONS #82; **privacy: read it before changing**): `pushSettings()` after a change of the form or the sharing switch (whole copy), `pushSettings(keys)` for settings that go alone (sleep set-up); presets, budgets and
the avatar are only kept here and go with the next one. `syncSettings()` compares with the server; `sendSettings()` is the only writer (transaction); `mergeSettings(local, raw)` is the one rule for arriving and leaving copies.
Sharing choice: `newSharingChoice(on)` (call it before the value changes), `sharingChoice()`, `newestSharingChoice()`, `arrivedSharingChoice()`, in `serverTimeNow()` / `keepServerTimeOffset()`. Names Firebase refuses: `settingsToWire()` / `settingsFromWire()` /
`settingsKeyFits()` (`_otherNames`). `settingsNotSent()` says it and retries. Messages that wait for an answer (blocks to add back, a choice that did not hold): `settingsNotice()`, `keepSettingsNotice()`, `showSettingsNotice()`, `hideSettingsNotice()`, `dropSharingNotice()` (the sharing choice or the partner changed); key `ta3-settings-notice`.
Day templates: call `templatesChanged()` after every change made here (never set `_templatesSavedAt` by hand). The second copy and its time are read apart: use a pair only if `_templatesHeard` did not change in between. `sharingChoiceSaved()` in index.html ends what a full device said about a sharing choice.
Tests: `settings-sync.test.js`, `tests/settings-sync.spec.js`.
Functions: `persist()`, `normalizeTemplates()`, `templateSyncStamp()`, `ensureTemplateSyncStamp()`, `syncSettings()`, `syncTemplates()`, `applyRemoteTemplates()`, `applyRemoteSettings()`, `scheduleRenderToday()`, `numberFromStorage()`, `rememberTimerSyncStamp()`, `currentTimerSyncStamp()`, `remoteTimerSyncStamp()`, `isStaleRemoteTimerState()`, `rememberAwaySyncStamp()`, `currentAwaySyncStamp()`, `remoteAwaySyncStamp()`, `isStaleRemoteAwayState()`, `loadSyncEventLog()`, `syncEventWriterId()`, `syncEventCloudAt()`, `recordSyncEvent()`, `syncEventEscape()`, `renderSyncEventLog()`, `forceSyncNow()`, `reconcileRemoteActiveState()`, `syncDeviceLabel()`, `syncAgeLabel()`, `updateTimerSyncDetail()`, `renderTimerSyncDetail()`, `startSyncDetailAgeTicker()`, `stopSyncDetailAgeTicker()`, `startSyncReconcileTicker()`, `stopSyncReconcileTicker()`, `isLocalFocusTimerActive()`, `syncLocalActiveTimerState()`, `buildTimerPublication()`, `applyRemoteTimerState()`, `applyRemoteAwayState()`, `notifySyncWriteFailed()`, `resolveEntrySync()`, `syncEntries()`, `syncFocusRedemptions()`, `syncPlans()`, `normalizePlanItems()`, `getEntriesForDate()`, `_buildEntriesByDate()`, `getDateInTZ()`, `toDateKey()`, `getWeekKey()`, `tzDow()`, `tzHour()`, `tzParseTime()`
Variables: `_renderTodayPending`, `_lastSyncErrorToastAt`, `_lastTimerSyncDetail`, `_syncDetailAgeTicker`, `_syncReconcileTicker`, `_syncReconcileInFlight`, `_syncEventLog`, `TIMER_SYNC_STAMP_KEY`, `AWAY_SYNC_STAMP_KEY`, `SYNC_EVENT_LOG_KEY`, `SYNC_EVENT_LOG_LIMIT`, `SYNC_RECONCILE_MS`
Depends on: Firebase SDK globals, `focusRedemptions` global, `sumEnergyMinutes()`

### evidence-interpretation.js
Lines: external file (Phase 6G.2 — new interpretation-layer module)
Purpose: The one shared, bounded decision every behavioural-claim consumer needs —
"does this entry's `energy` reflect a confirmed classification (user assertion or
timer + chosen label), or only a passive default / schedule assumption / computer-session
default?" Reads existing markers only (`browserUsage`, `phoneUsage`, `source`,
`scheduledAutoLog`, `captureMethod`, "PC Time"/"Screen time" + `autoLogged`/`quickLogged`);
adds no schema, no confidence score, no new persisted field. See
`contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md` "Deterministic Analytics Truth Fixes".
Functions: `isPassiveObservationEntry(entry)`, `isScheduledAssumptionEntry(entry)`,
`isComputerSessionEntry(entry)`, `hasConfirmedEnergyClassification(entry)`
Variables: none
Depends on: no app globals; classic IIFE attaches all four to `globalThis` (same pattern as
`focus-wallet.js`)
Tests: `evidence-interpretation.test.js`
Consumers: `computeDailySummary()`, `computeCloseoutSummary()`, `computeStreak()` (`#s-streak` /
Streaks widget / Week view), `renderToday()` `deepCount` (`#s-deep`), `buildWeekShareSummary()`
(index.html); `insights.js` `_insightMinutes()`/`_insightEnergyMinutes()` (feeds
`analyzeBehavior`, `renderAwarenessSignal`, `computeInsights`, `checkEscalation`); `focus-
wallet.js` `computeFocusWallet()`. The `computeStreak()`/`deepCount`/`buildWeekShareSummary()`
consumers were added in the targeted independent-review fix pass — the first Phase 6G.2 pass
missed them. `attention-signals.js` inlines the same marker set instead of importing this (stays
dependency-free) — see its Phase 6G.2 note below.

### insights.js
Lines: external file
Purpose: Per-entry feedback flash, escalation check, Awareness Signal ("Today's Signal"), daily
pulse summary, weekly insight computation, and the Phase 11.8 review "Attention today" block.
Functions: `analyzeBehavior()`, `renderFeedbackFlash()`, `dismissFeedbackFlash()`,
`checkEscalation()`, `generateInsights()`, `renderAwarenessSignal()`, `getDailySummaryInsight()`,
`buildDailySummaryHTML()`, `_insightText()` (escapes quoted names, TASK-112), `computeInsights(weekKey)`, `renderReviewAttention(dateKey, selfRating)`
Variables: (managed internally)
Depends on: `entries` / `settings` / `reviews` globals, `storage.js` helpers, `sumEntryMinutes()`,
`sumEnergyMinutes()`, `getEntriesForDateWindow()`, `getPlanItems()`, `deriveAttentionSignals()`,
`attentionSignalLines()`, `hasConfirmedEnergyClassification()`
Source-truth (Phase 6G.2): totals/percentages count only entries where
`hasConfirmedEnergyClassification()` is true — passive site/app observations, schedule
assumptions and "PC Time" context are excluded from deep/waste claims, not deleted.

### attention-signals.js
Lines: external file (Phase 11.8 — new computation module)
Purpose: Pure deterministic derivation of the "minimal distraction signals" attention-awareness
layer from the existing `entries` array — longest coherent focus stretch, meaningful attention
breaks, likely distraction (`~N min`), recoveries + median recovery time. Blocks are classified
focus / neutral / distraction by their own energy label or Today Plan membership, never by
app/site/window, so related-tool switching stays one coherent stretch. No DOM, no `Date.now()`,
no mutation, no network, no ML/AI. Thresholds + exact semantics in the module header.
Functions: `deriveAttentionSignals(entries, options)`, `attentionSignalLines(signals)`
Variables: `ATTENTION_SIGNALS_VERSION` (2 as of Phase 6G.2), `ATTENTION_SIGNALS_CONFIG` (frozen defaults)
Depends on: no app globals; ESM exports + attaches `deriveAttentionSignals` /
`attentionSignalLines` / `ATTENTION_SIGNALS_CONFIG` to `globalThis`
Tests: `attention-signals.test.js` (34 synthetic-timeline cases)
Source-truth (Phase 6G.2): a passive observation (`browserUsage`/`phoneUsage`/`source`), a
scheduled-template entry (`scheduledAutoLog`/`captureMethod`), or a computer-session "PC Time"/
"Screen Time" block (`autoLogged`/`quickLogged` + that activity name) classifies as `'neutral'`,
never focus or distraction, from energy alone — full parity with `evidence-interpretation.js`'s
three predicates (markers inlined here to stay dependency-free; the PC-Time/Screen-Time check
was added in the targeted independent-review fix pass, having been missed in the first Phase
6G.2 pass). The recovery line reads "Refocused after a break", not "Recovered from drift" — an
idle gap is unlogged time, not established drift.

### focus-wallet.js
Lines: external file
Purpose: Pure Focus Wallet scoring rules: compute weekly earned points, waste/sports costs, reward redemption spend, carried negative debt, and current balance.
Functions: `getFocusWalletSettings()`, `getFocusWalletWeekKey()`, `readStoredWeekKey()` (old New Year names, read only), `getFocusWalletEntryDurationMin()`, `isFocusWalletSportsEntry()`, `computeFocusWallet()`
Variables: `DEFAULT_FOCUS_WALLET_SETTINGS`
Depends on: no app globals; attaches helpers to `globalThis`; reads
`hasConfirmedEnergyClassification()` from `globalThis` when present (falls back to
"confirmed" if the helper isn't loaded)
Source-truth (Phase 6G.2): deep-work points and waste costs are only computed for entries
where `hasConfirmedEnergyClassification()` is true — passive observations, schedule
assumptions and "PC Time" context neither earn nor cost points.

### focus-mode.js
Lines: external file
Lengths after a reload (TASK-142): `restoreFocusLengths()` (called by `restoreFocusProducer()`), `putFocusLength()`, `settleRestoredWork()`, which every reader of `#pomo-work-min` calls first, `restoredRunKind()`, and `takeBackRestoredLengths()` at an account change; `LearningUI.kindOfRun(id, startedAt)` says if the length was only borrowed, from `PlanAuthority.storedCopies(id)`.
Purpose: All Pomodoro timer, lo-fi music, focus blocker overlay, and focus task suggestions.
Functions: `canonicalFocusActivity()`, `enterFocusMode()`, `tryExitFocusMode()`, `exitFocusConfirm()`, `confirmExitFocus()`, `syncFocusTimerState()`, `refreshFocusTimerSync()`, `isSyncedFocusMirrorActive()`, `renderSyncedFocusOverlay()`, `syncFocusOverlayFromRemote()`, `clearSyncedFocusOverlay()`, `takeOverSyncedFocusTimer()`, `startPomodoro()`, `getFocusTaskLabel()`, `logFocusSession()`, `saveActiveFocusSession()`, `tickPomodoro()`, `endWorkSession()`, `endPomodoroBreak()`, `skipBreak()`, `playAlertSound()`, `setPomodoroCountdown()`, `renderPomoDots()`, `updateFocusDeepBar()`, `togglePomodoroAutoStart()`, `startFocusMusic()`, `stopFocusMusic()`, `setFocusMusicVolume()`, `toggleFocusPlaylist()`, `selectFocusMusicOff()`, `resumeFocusMusic()`, `_nextTrackIdx()`, `_updateTrackLabel()`, `_startWorkOutro()`, `_enterBreakMusic()`, `_exitBreakMusic()`, `_skipBreakMusic()`, `_effectiveVolume()`, `showFocusBlocker()`, `requestExitFocus()`, `returnToFocus()`, `scrollFocusToTop()` (TASK-098: a new run opens at the top; the same run keeps its place), `showFocusSuggestions()`, `hideFocusSuggestions()`, `selectFocusSuggestion()`, `handleFocusKey()`
Variables: `focusModeOn`, `focusBlockCountdown`, `pomodoroPhase`, `pomodoroTimer`, `pomodoroRemaining`, `pomodoroWorkMin`, `pomodoroBreakMin`, `pomodoroCount`, `focusStartTime`, `pomodoroPhaseStartedAt`, `pomodoroWasPaused`, `_lastFocusSyncAt`, `_pomodoroAutoStart`, `_focusMusicVolume`, `_lofiTrackIdx`, `_shuffleMode`, `_shuffleQueue`, `_inBreakMode`, `_outroActive`, `_focusSugIndex`, `_LOFI_TRACKS`, `_BREAK_TRANSITION`, `_BREAK_LOOP`, `_OUTRO_LEAD_SEC`, `FOCUS_SYNC_REFRESH_MS`, `focusShownPhaseStart`
Depends on: `entries`, `settings`, `running`, `ticker`, `blockStartTime`, `currentTask`, `intention`, `lastTaskForRepeat`, `timerStartedAt`, `totalSecs`, `remaining`, `dailyCommitment`, `persist()`, `syncEntries()`, `syncTimerState()`, `showToast()`, `resetTimer()`, `getTodayEntries()`, `getActivityColor()`, `toDateKey()`, `fmtDur()`, `getBucket()`, `renderToday()`, `updateRing()`, `doPing()`, `buildHeroSuggestions()`, `buildSugItem()`, `canonicalizeActivityInput()`, `_startHeartbeat()`, `_stopHeartbeat()`
Source-truth (Phase 6G.1): `endWorkSession()` ends a completed work phase at its **planned endpoint** (phase start + configured work minutes), never `Date.now()` — a delayed `restoreFocusSession()` cannot inflate a short session to hours. `logFocusSession()` collapses a duplicate completion (same deterministic `id`/`tsStart`/`energy: deep`). Manual early exit (`saveActiveFocusSession()`) still uses real elapsed time. See `contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md` "Expired Focus".

### Focus: what it covers, the notice and the keyboard (TASK-101)
Three small display-only pieces; none touches the timer or accounting:
- the `<style>` just before `#focus-overlay` (index.html): while Focus has `open`, `#desktop-layout`, `.nav` and closed overlays are
  `visibility: hidden`, so the Tab key and screen readers skip them. Not `inert`: the partner view, week share, the Undo notice and dialogs are
  inside My Day but drawn above Focus, and take visibility back. **Anything new inside `#desktop-layout` that must show above Focus belongs in
  that second rule** (an open `<dialog>` already is). A run without a session panel keeps a fixed room for the notice, at the bottom edge. The room is
  the screen's bottom border; Skip break and the Hide/Exit row are `sticky` above it, with offsets in `em` so they follow the text size. The closed
  Focus screen is `visibility: hidden` too. What is hidden has no transitions, because `transition: all` would keep it reachable for a moment;
- the status dock script (index.html): `keepClear()` moves a control reached with the keyboard clear of the notice, never after a tap or click.
  It looks once more when the page stops scrolling (`scrollend`, TASK-139), until the person scrolls, taps or presses Enter, Space or Escape.
  Measure the notice only in its ResizeObserver;
- "KEYBOARD POSITION" at the end of `focus-mode.js`: follows the `open` class, `enter()` moves the focus in and `leave()` moves it back, to the
  first control that really takes it. While something is above Focus (`above()`) it waits, and `closing` tries again when that goes.
Tests: `tests/focus-my-day-controls.spec.js`.

### windows-hud-bridge.js
Lines: external file (ES module; Phase 6B.1, extended by TASK-014)
Purpose: One-way loopback projection of the ONE authoritative session (Focus first, else this device's normal tracking, else nothing) to the optional Windows HUD companion (`windows-hud/ChronaSenseHud.ps1`, documented in `windows-hud/README.md`). Owns no timer state; never reads a response.
Functions: `buildActiveSnapshot()`, `buildEndedSnapshot()`, `buildTrackingSnapshot()`, `hudSessionKey()`, `createHudBridge()` (→ `pushActive()`, `pushEnded()`, `refresh()`, `notifyVisibilityChange()`, `isConnected()`), `getSharedHudBridge()`
Variables: `HUD_BRIDGE_PORT`, `HUD_BRIDGE_URL`, `HUD_HEARTBEAT_MS`, `HUD_TRACKING_POLL_MS`; exposes `window.chronaSenseHudBridge`
Depends on: `getHudTrackingFields()` (index.html, read-only selector; polled every 1 s), focus-mode.js `pushHudFocusState()` / `pushHudFocusEnded()`, `refreshHudTracking()` call sites (`_startTimer()`, `resetTimer()`, `startBreak()`, `startAway()`, storage.js `detachTimerAwayRuntime()`)


### chronasense-life-ledger-adapter.js: date-scoped read

`readChronaSenseLifeLedgerForDate(date, options)` is a synchronous read-only projection.
Inject `storage.js:getEntriesForDate` and supply an explicit `sourceTimezone` plus adapter
observation context. The wrapper validates that timezone, then passes the same value to
`getEntriesForDate(date, { sourceTimezone })` and normalization. Explicit timezone overrides
storage settings for this read; there is no implicit device/host fallback in the export.
Legacy one-argument storage calls keep their configured/device fallback. For example:

```js
const { readChronaSenseLifeLedgerForDate } =
  await import('./chronasense-life-ledger-adapter.js');
const result = readChronaSenseLifeLedgerForDate('2026-09-06', {
  getEntriesForDate,
  sourceTimezone: 'America/Phoenix', // explicit selection and normalization authority
  observedAt: '2026-09-07T12:00:00.000Z' // caller-supplied observation time
});
```

This export selects whole stored source records: exclude `deleted` rows; use the explicit
timezone's calendar date of `tsStart || ts`; ignore stored `entry.date`. An unsplit
23:55–00:10 record belongs wholly to its start date, without clipping. If `tsStart` is
absent/falsy, selection uses `ts` even when normalization infers an earlier interval start. `occurredAt` remains the source end
instant, which can fall on a different calendar day. The query date never enters event identity
or replaces an occurrence timestamp.

This source-record ownership is distinct from UI daily accounting: `getEntriesForDateWindow()`
can clip intervals into each viewed calendar day. Retro/quick-log paths may instead create
physical source splits at midnight. Those records are selected independently: a 23:55–00:00
record belongs to day 1 and a 00:00–00:10 record belongs to day 2. This export neither splits
records nor rewrites canonical timestamps to imitate clipped UI totals.

Output is the existing `normalizeChronaSenseEntries()` result, `{ drafts, rejected }`.
Each emitted draft passes `validateLifeLedgerEventDraft()`; logical-key ordering, duplicate
collapse/conflict rejection, source IDs, and fingerprint semantics are inherited unchanged.
Use existing `serializeLifeLedgerFacts(draft)` / `fingerprintLifeLedgerEvent(draft)` for
canonical factual bytes/fingerprints. `JSON.stringify(result)` is repeatable for unchanged
input order and identical context; changing observation time changes operational provenance
but not canonical facts. Valid draft output is also invariant under source permutation;
rejection indexes intentionally refer to positions in the selected input, as in the adapter.
A changing `clock` is supported by the existing adapter context but is not byte-replayable.

Invalid query dates throw `RangeError` before reading. A missing reader throws `TypeError`.
Missing/invalid `sourceTimezone` throws `RangeError` before reading, including empty days.
Validation reuses the existing adapter timezone predicate: a valid IANA name containing `/`
is required (`UTC` aliases remain unsupported; `Etc/UTC` is accepted). No `timezone` alias
or device fallback substitutes for this required export argument.
The injected reader must be synchronous, read-only, and honor its second argument
`{ sourceTimezone }`; pass the updated storage reader directly, not a one-argument closure
that discards options. Arbitrary callbacks are trusted to honor this contract.
Read failures propagate (including upstream records whose date cannot be read); selected
malformed records and remaining observation context retain the existing normalizer's policy.
With valid timezone context, empty dates return `{ drafts: [], rejected: [] }`.
No source/store loading is performed here.

This is a draft read API, not a stored-event snapshot. The existing transport requires
Ledger-owned UUIDs/revisions, so it is deliberately not used and no IDs are minted. No new
event schema, store, source contract, UI/download binding, or persistence path is added.
The adapter remains outside the root app's loaded runtime closure. The bounded storage
reader signature change is mirrored byte-for-byte in `www/storage.js`.
Tests: `chronasense-life-ledger-date.test.js` (also in `npm test`).

### workout-life-ledger-adapter.js
Lines: external file
Purpose: Pure openGym backup adapter and explicit import boundary for Life Ledger
`workout_completed` events. Reads only the supplied `workouts` collection, preserves stable workout
IDs and bounded (length- and control-character-checked) workout facts, requires an observation clock
and asserted IANA timezone, and treats an optional weight-unit assertion as importer context. Global
`_ts` is non-causal snapshot metadata; the mutable global unit is not used. Exact retries deduplicate,
changed same-ID facts become explicit immutable-source conflicts, every physical input record gets an
explicit per-record outcome (`accepted` / `duplicate` / `conflict` / `invalid` / `failed`), the
top-level `importWorkoutBackup()` status reflects any ledger-level upsert rejection (never reports
`ok` when a record failed), a fatal batch/context rejection still returns one `invalid` outcome per
physical record once the record count is known, and snapshot absence never implies deletion or
restore. "Same workout" comparisons (within-batch duplicate/conflict grouping, and the
against-existing-stored-record immutable-conflict check) compare the canonical factual serialization
directly rather than trusting 32-bit fingerprint equality, which can collide for genuinely different
facts. Deep `workout_completed` payload-shape validation — a fully allowlisted schema including the
full time/interval contract (required valid startedAt/endedAt, positive-or-omitted duration,
occurredAt/endedAt agreement), not just type-checking (unrecognized keys anywhere in the payload,
including `program`/top-level `sets` and nested `payload.source`/context objects, are rejected;
`recordOrigin`/`completionBasis` are enum-locked to the values this adapter actually produces) — is
enforced in `life-ledger-core.js`'s shared validators and mirrored field-for-field, independently, in
`obsidian-life-ledger-renderer.js`, so malformed payloads are rejected even for callers that bypass
this adapter. `test.js`'s `WORKOUT_PARITY_FIXTURES` matrix guards the two independent copies against
drifting apart.
Functions: `normalizeWorkoutCompleted()`, `normalizeWorkoutBackup()`, `importWorkoutBackup()`
Variables: `WORKOUT_LIFE_LEDGER_ADAPTER_VERSION`, `WORKOUT_LIFE_LEDGER_RECORD_KIND`,
`WORKOUT_LIFE_LEDGER_CAPABILITIES`
Depends on: `life-ledger-core.js`; an injected Life Ledger store for imports

Source contract:
- Native finish writes a stable ID, local date, start/end epochs, name/routine/body weight, exercise
  blocks with set completion, target and topW, PR IDs, volume, and optional later rating/note. Backup
  transport does not retain a durable marker proving that record used this path.
- CSV history writes an `iw`-prefixed ID, local date, converted numeric loads with row units removed,
  completed exercise sets/topW, volume, and `end === start` when duration was absent. The `iw` prefix
  only means the ID/shape is compatible with openGym's CSV import path (`recordCategory:
  'csv_import_path_compatible'`) — the backup cannot independently prove arbitrary matching JSON
  actually took that path, so this is never claimed as definitive history.
- Backup restore/replacement copies supplied state wholesale and restamps global `_ts`; no record-level
  version, origin, deletion, or restore evidence is added. Structurally valid records are therefore
  labeled as validated supplied-backup facts with record origin indeterminate.
- Malformed/ambiguous records are rejected individually with an explicit `invalid` outcome; identical
  duplicate and conflicting-duplicate physical rows within one batch each get their own explicit
  `duplicate`/`conflict` outcome rather than being silently dropped. Active state is outside this
  adapter boundary.

### learning-plan-import.js
Lines: external file
Purpose: Pure deterministic Markdown-style outline parser for Learning Plan Quick Import. Supports `# Phase`, `## Lesson`, and `-` / `*` steps; returns a preview draft plus counts or line-level parse errors without generating durable IDs.
Functions: `parseLearningPlanOutline()`
Variables: —
Depends on: no app globals

### learning-plan-next-action.js
Lines: external file
Purpose: Pure deterministic Next Action derivation for the selected Learning Plan. Traverses phases, lessons, and steps in stored array order, returning the first unfinished step's immutable IDs and display context, or `null` when no actionable unfinished step exists.
Functions: `findNextLearningPlanStep()`
Variables: `LEARNING_PLAN_NEXT_ACTION_V1`
Depends on: no app globals

### tabs.css
Lines: external file
Purpose: the shared look of Week, Trends, Life, Learning and Career (TASK-109), scoped by `.tb-view` (only those five views carry it) and the view ids. Tokens and parts: `DESIGN.md`. The rules `style.css` still has for these views are older and overridden.
Depends on: `style.css` tokens

### learning-plan-ui.js
Lines: external file
Purpose: Learning Plans browser UI, including repository load/error handling, the compact "How this works" guide, selected-plan Next Action card/open-step behavior, manual plan creation/editing, progress rendering, Quick Import preview/import flow, and local Life Ledger writes for Focus outcomes and step completion/reopen.
Functions: `renderLearningPlans()`, `refreshLearningPlansFromSync()` (TASK-084: redraw after another device's change, keeping an open title editor) plus internal handlers for create, rename, add phase/lesson/step, complete/reopen step, delete, preview import, import plan, Focus outcome Done/Continue, and Life Ledger retry.
Variables: `repository`, `learningPlans`, `selectedPlanId`, `initialized`, `busy`, `learningPlansAvailable`, `importPreview`, `importPreviewFingerprint`, `learningGuideOpen`, `expandedPhaseIds`, `expandedLessonIds`, `pendingFocusOutcome`, `pendingLedgerRetries`
Depends on: `learning-plan-model.js`, `learning-plan-repository.js`, `learning-plan-import.js`, `learning-plan-next-action.js`, `life-ledger-runtime.js`, DOM globals

### learning-session-model.js and learning-session-repository.js

TASK-087 (decision 64). Pure `createLearningSession()`, `normalizeLearningSession()` and
`computeLearningSessionReadiness()`. The repository uses `appRoomOwner` and `learningSessionKeyForRoom()`.
`createLearningSessionRepository()` exposes listSessions, getSession, saveSession, removeSession and
sync-only readStored / replaceStored. Deleting a plan item leaves its session readable.
`plan-tomorrow-model.js` exposes `planItemActivity()` and `planItemActivityFields()`. The latter carries
links through `toggleCarry`, `addUnfinishedToToday` and `buildMovedItem`. Priority kind stays independent.
Tests in `learning-session-model.test.js`, the learning-sync suites and the planning suites.

### learning-sync-model.js
Lines: external file
Purpose: Pure merge model for the synced form of Learning Plans, SOPs and sessions (TASK-084/087, DECISIONS #62 and #64): a tree of `[value, edits, writer]` registers with permanent tombstones. Merging gives the same result in any order. No storage, DOM or network.
Functions: `encodeState()`, `decodeState()`, `mergeStates()`, `materialize()` (state → repository envelope), `validateLocal()`, `stampLocal()` (records local changes against the last state), `isEmptyState()`
Variables: `LEARNING_SYNC_VERSION`, `LEARNING_SYNC_MAX_CHARS` (also `learningSizeBound` in the rules), `LearningSyncStateError`
Depends on: `learning-plan-model.js`, `learning-session-model.js`, `sop-model.js`

### learning-ui.js and learning-ui.css
Learning sessions in My Day and Focus (TASK-095, DECISIONS #69). ES module, instance `globalThis.LearningUI`.
Pure exports (tested in `learning-ui.test.js`): `MATERIAL_CHECK_MAX_AGE_MS` (7 days), `checkIsFresh`, `sessionReadiness` (the shared
`computeLearningSessionReadiness` with old checks counted as not reachable), `chipOf`, `defaultTimebox`, `materialUrl`, `sessionView`,
`loggedInPart` (time an earlier run spent in the current part, from the entries), `phaseElapsedMs`, `phaseClock`, `withoutActivity`, `learnChoices`. `createLearningUi(deps)` returns:
- `showActivity`, `onActivity`, `sopAdded(id)` (from `sop-ui.js`; its `startNew()` opens the form): the row Regular, Learn, SOP that closes to one label (TASK-150)
- `formHtml(item)` / `takeActivity(data, …)`: the Activity chooser in the My Day task form (`planning-continuity-ui.js` `submitTaskForm`)
- `chipHtml(item)` / `badgeHtml(row, editable)`: readiness chip and session block. Used by `learningBadgeHtml()` in `index.html` (timed and
  Anytime rows), by the agenda card of `daily-command-center.js`, and by the Next card and task list of `household-my-day.js`
- `startLabel(item)` / `startFocus(itemOrId)`: null for every other item; else the ordinary `enterFocusMode()` as long as the session
- `renderFocusPanel()`: `#focus-learning-panel`, derived from Focus's own `activeFocusPlanItemId`; called by `focus-mode.js` `renderFocusLearningPanel()` (guarded), display only; saves the place of a new run in a microtask
- `clearSop(itemId, dayId)` (from `sop-ui.js` Unlink), `refreshFromSync()` (from `learning-sync.js`), `attach()`
- `finish`: the finish sheet below. This module notices the end of a session run (work → break, and the run's entry is logged), draws the "Finish session" button, its chips and the gaps of the plan's last session
Tests: `learning-ui.test.js`, `tests/learning-my-day-focus.spec.js`, the TASK-095 case in `tests/learning-sync.spec.js`.

### learning-outcome.js and learning-finish-ui.js
Finishing a session (TASK-102, DECISIONS #71). ES modules; instance `globalThis.LearningFinish`, created by `learning-ui.js`. Styles in `learning-ui.css`.
`learning-outcome.js` (pure): `OUTCOME_LIMITS`, `FIELD_LIMITS`, `NOT_SHOWN`, `buildOutcome`, `outcomeProblem`, `sameOutcome`, `previousGaps`. Same shape and limits as `functions/src/envelope.js`.
`learning-finish-ui.js`: `LEARNING_FINISH_DEFAULTS` (**the four product defaults**), `FINISH_KEY`, `MAX_KEPT`, `hasText`, `createFinishStore(storage)`, `createLearningFinish(deps)` returns:
- `open(sessionId)`, `runEnded(sessionId)`: the `<dialog id="learning-finish">`, after a run (it waits until every other dialog and `*-overlay` is closed) or from the row
- `stateOf(sessionId)`: what the row shows; `refreshFromSync()`, `sendWaiting()` (from `learning-sync.js`), `reset()` (from the account change in `storage.js`)
**Never writes an entry, a timer, a plan item or an accounting operation.** Done also writes the step's `plan_step_completed` event (`recordLearningPlanStepCompleted()`, default 3). Text not recorded yet: `ta3-learning-finish:<room>`.
Tests: `learning-outcome.test.js`, `learning-finish-ui.test.js`, `tests/learning-finish.spec.js`, the TASK-102 cases in `tests/learning-sync.spec.js`.

### learning-sync.js
Lines: external file
Purpose: Keeps one account's Learning Plans, SOPs and sessions the same on every device through `uid_<uid>/learning/{plans,sops,sessions}` (one RTDB transaction per collection). The repositories stay the app's source; the checkpoint is `ta3-learning-sync-v1:<room>:<kind>`. **Never completes a step, calls Focus outcome code or writes the Life Ledger.**
Functions: `createLearningSyncBridge()` → `attach()`, `detach()`, `pushAllLocal()`, `notifyLocalChange(kind)`, `recordOutcome(sessionId, outcome)` (once per account, never over another outcome; #71); `learningSyncKeyForRoom()`. App instance: `window.LearningSync`
Wiring: `storage.js` calls `attach()` in `startSync()`, `pushAllLocal()` when `.info/connected` comes online and `detach()` in `teardownRoomListeners()`. `learning-plan-repository.js` / `sop-repository.js` call `notifyLocalChange()` after a save. A remote change calls `refreshLearningPlansFromSync()` (learning-plan-ui.js) or `SopUI.refreshFromSync()`; both keep a title or SOP being typed.
Rules: `learningRules()` in `scripts/firebase-rules-builder.mjs`
Tests: `learning-sync-model.test.js`, `learning-sync.test.js`, `learning-sync-emulator.test.js`, `tests/learning-sync.spec.js` (two devices in the app)
Depends on: `learning-sync-model.js`, `learning-plan-repository.js`, `learning-session-repository.js`, `sop-repository.js`, `personal-day-boundary-repository.js` (`appRoomOwner`)

### life-ledger-runtime.js
Lines: external file
Purpose: Local runtime Life Ledger persistence and ChronaSense Learning Plan/Focus event bridge. Stores a versioned `ta3-life-ledger-v1` localStorage envelope, validates persisted records, delegates identity/revision/tombstone/restore rules to `life-ledger-core.js`, and builds contract-valid `focus_session_completed` / `plan_step_completed` drafts.
Functions: `createLocalLifeLedgerStore()`, `learningPlanStepSourceEntityId()`, `buildLearningPlanFocusSessionCompletedDraft()`, `buildLearningPlanStepCompletedDraft()`, `buildLearningPlanStepReopenedDraft()`, `recordLearningPlanFocusSessionCompleted()`, `recordLearningPlanStepCompleted()`, `recordLearningPlanStepReopened()`
Variables: `LIFE_LEDGER_RUNTIME_SCHEMA_VERSION`, `LIFE_LEDGER_RUNTIME_KEY`, `LIFE_LEDGER_RUNTIME_ADAPTER_VERSION`
Depends on: `life-ledger-core.js`, `localStorage` or injected storage

### life-ledger-transport.js
Lines: external file
Purpose: Browser/Node-safe Life Ledger snapshot transport. Reads through the reviewed runtime store, validates stored events with `life-ledger-core.js`, preserves tombstones/revisions/event IDs, and serializes deterministic `chronasense-life-ledger` JSON snapshots for explicit download or CLI import.
Functions: `exportLifeLedgerSnapshot()`, `exportLifeLedgerSnapshotJson()`, `createLifeLedgerSnapshotFromStore()`, `createLifeLedgerSnapshotFromEvents()`, `validateLifeLedgerSnapshot()`, `parseLifeLedgerSnapshotJson()`, `serializeLifeLedgerSnapshot()`, `snapshotHasOnlyLedgerEnvelope()`
Variables: `LIFE_LEDGER_TRANSPORT_SCHEMA_VERSION`, `LIFE_LEDGER_TRANSPORT_KIND`, `LIFE_LEDGER_EXPORT_FILENAME`
Depends on: `life-ledger-core.js`, `life-ledger-runtime.js`

### life-ledger-export-ui.js
Lines: external file
Purpose: Browser-only Settings export action for Life Ledger transport. Builds a validated snapshot from the local runtime store, downloads `chronasense-life-ledger-v1.json` via Blob/object URL, revokes the URL immediately, and never accesses vault files.
Functions: `downloadLifeLedgerSnapshot()`
Variables: —
Depends on: `life-ledger-transport.js`, DOM globals

### life-feed-model.js
Lines: external file
Purpose: Unified Life Feed V1 canonical model. A read-only projection over stored Life Ledger events (`createLocalLifeLedgerStore().listEvents()`): maps the six event types to stable user-facing domains (Time / Learning / Workout / Meal), derives per-type human titles/details without fabricating missing facts, groups events into source-local calendar days with Today/Yesterday labels, and orders them deterministically (occurredAt / occurredDate anchor, then recordedAt only for date-only ties, then type + eventId) — fact-parity with `obsidian-life-ledger-renderer.js`. Excludes tombstoned events; skips unsupported/unreadable events into a `skipped[]` list rather than throwing. Never mutates a source event.
Functions: `buildLifeFeed()`, `filterLifeFeed()`, `compareFeedItems()`
Variables: `LIFE_FEED_DOMAINS`, `LIFE_FEED_FILTERS`, `LIFE_FEED_DOMAIN_LABELS`
Depends on: `Intl` (formatter caches), no other modules

### life-feed-ui.js
Lines: external file
Purpose: Browser UI for the Life tab (`#view-life`). Reads the runtime Life Ledger store once, builds the feed via `life-feed-model.js` with a cheap event-signature cache, renders date-grouped scannable rows with domain filter chips (All / Time / Learning / Workout / Meal), domain-aware empty states, and an unrecognized-event footnote. Read-only: never writes to the ledger, Meal, or Workout.
Functions: `renderLifeFeed()`
Variables: module-local UI state (`activeDomain`, `cachedFeed`, `cachedSignature`)
Depends on: `life-feed-model.js`, `life-ledger-runtime.js`, DOM globals

### life-character-sheet-model.js
Lines: external file
Purpose: Life Character Sheet V1 canonical projection (Phase 7). Pure, read-only "where am I right now?" snapshot. `buildLifeCharacterSheet({ ledgerEvents, learningPlans, capabilityProfile, now, referenceTimeZone, liveIngestedTypes })` → `{ generatedAt, referenceTimeZone, todayKey, focus, time, learning, capability, workout, meal, coverage, skippedLedgerEvents }`. Ledger-derived facts (focus / workout / meal / learning completions) are read off `buildLifeFeed()`'s accepted item set — same tombstone / revision / day-bucketing rules — then joined to the raw event only for a numeric payload value; Capability comes straight from `analyzeCapabilityCareer()`; learning progress + next step from `getLearningPlanProgress()` / `findNextLearningPlanStep()`. Zero-vs-unknown: `liveIngestedTypes` (default `focus_session_completed` + `plan_step_completed`) decides when a domain may state a literal 0; everything else reports `not-connected` / `loaded-not-live`. Never mutates inputs, never persisted as a new store. Phase 8: the `learning` section also carries stable ids — `activePlan.id`, `activePlan.nextStep.{stepId,lessonId,phaseId}`, `latestCompletedStep.planId` — so Cross-Domain Intelligence can reuse the sheet's exact picks.
Functions: `buildLifeCharacterSheet()`
Variables: `LIFE_CHARACTER_SHEET_LIVE_INGESTED_TYPES`, `LIFE_CHARACTER_SHEET_MODEL_V1`
Depends on: `life-feed-model.js`, `capability-career-analytics.js`, `learning-plan-next-action.js`, `learning-plan-model.js`

### cross-domain-intelligence-model.js
Lines: external file
Purpose: Cross-Domain Intelligence V1 engine (Phase 8). Pure, deterministic, rule-based (no LLM) — answers "what deserves my attention next, and what is the single highest-leverage next action I can actually take?". `buildCrossDomainIntelligence({ characterSheet, ledgerEvents, learningPlans, capabilityProfile })` → `{ generatedAt, referenceTimeZone, todayKey, coverage, capability, signals[], candidates[], recommendedAction, alternatives[], blockedDomains[], abstained, abstentionReason, explanation }`. Keeps FACT → SIGNAL → CANDIDATE → RECOMMENDATION separate. CONSUMES the Character Sheet + a parity call to `analyzeCapabilityCareer()` (same `generatedAt` + `ledgerEvents`) + a parity call to `buildLifeFeed()` for the current-truth event set — it is not a second analyzer and not a truth store. Candidate sources: `learning-plan-step` (the sheet's active-plan next step, reused verbatim — emitted ONLY when the plan is target-aligned OR actively tracked, i.e. ≥ 1 current-truth `plan_step_completed` maps to it; a plan the sheet picked only by `updatedAt` recency is a signal, never a candidate) and `capability-next-action` (the analyzer's own `nextAction`, only when stall-driven and — for ship/portfolio kinds — anchored to an explicit target-linked project). Alignment → HIGH only when a plan→target capability link is within `CAPABILITY_CAREER_ANALYTICS_RULES.recentDays` of `generatedAt` (same window as `analytics.recentEvidence()`); an old link falls through to MEDIUM. Coverage-aware: only `active` / `no-events-yet` domains participate; Workout / Meal / free-form activity land in `blockedDomains` as "not evaluated". Ranking = 4 discrete tiers → HIGH/MEDIUM/LOW strength → stable `candidateId` tie-break. Abstains (`recommendedAction: null`) rather than inventing a task. Never mutates inputs, never calls `Date.now()`, order-independent.
Functions: `buildCrossDomainIntelligence()`, `rankCandidates()`, `dedupeCandidates()`
Variables: `CDI_MODEL_V1`, `CDI_EVIDENCE_STRENGTH`, `CDI_PRIORITY_CLASS`
Depends on: `life-feed-model.js`, `capability-career-analytics.js` (and consumes `life-character-sheet-model.js` output passed in)

### cross-domain-intelligence-ui.js
Lines: external file
Purpose: Browser UI for the Life tab's "Next" sub-view (`#cross-domain-intelligence-root`). Reads the Life Ledger runtime store, Learning Plan repository, and Capability profile ONCE per render, builds `buildLifeCharacterSheet()`, hands it to `buildCrossDomainIntelligence()`, and paints: recommendation (headline + "why this" + evidence + textual strength tag) → other valid options → what's driving attention (signals) → data not evaluated. The only interactive control is a `[data-cdi-open]` button that calls the app's existing `window.showView('learning'|'career')` — no plan-step completion, no focus start, no writes to any store. Semantic headings, escaped rendering, `aria-live="polite"`. Resolves the reference timezone the same way the other two Life surfaces do.
Functions: `renderCrossDomainIntelligence()` (window-exposed; called by `life-character-sheet-ui.js`'s sub-nav)
Variables: module-local (`initialized`)
Depends on: `life-character-sheet-model.js`, `cross-domain-intelligence-model.js`, `life-ledger-runtime.js`, `learning-plan-repository.js`, `capability-career-repository.js`, `window.showView`, DOM globals

### life-character-sheet-ui.js
Lines: external file
Purpose: Browser UI for the Life tab's Character Sheet sub-view (`#life-character-sheet-root`) and the `#view-life` three-way sub-navigation (Character Sheet · Timeline · Next; opens on Character Sheet, remembers the last choice in `ta3-life-subview` — now also accepts `next`). Reads the Life Ledger runtime store, Learning Plan repository, and Capability profile ONCE per render, hands them to `buildLifeCharacterSheet()`, and paints factual sections + honest coverage lines. `<progress>` for bounded plan progress; semantic headings; no scores, no advice. Read-only: never writes to any store. Also resolves the reference timezone the same way `life-feed-ui.js` now does. `showLifeSubview('next')` calls `window.renderCrossDomainIntelligence()`.
Functions: `renderLifeView()` (entry point for `showView('life')`), `renderLifeCharacterSheet()` (window-exposed re-render)
Variables: module-local (`initialized`, `LIFE_SUBVIEWS`, `LIFE_SUBVIEW_SUBTITLES`)
Depends on: `life-character-sheet-model.js`, `life-ledger-runtime.js`, `learning-plan-repository.js`, `capability-career-repository.js`, `life-feed-ui.js` (`window.renderLifeFeed`), `cross-domain-intelligence-ui.js` (`window.renderCrossDomainIntelligence`), DOM globals

### capability-career-model.js
Lines: external file
Purpose: Pure Capability/Career V1 data model for skills, knowledge areas, tools, career targets, projects, portfolio artifacts, and explicit evidence mappings. Validates stable IDs, JSON-safe state, timestamps, references, archive-safe links, and duplicate Life Ledger evidence mappings.
Functions: `createEmptyCapabilityProfile()`, `createCapabilitySkill()`, `createCapabilityKnowledgeArea()`, `createCapabilityTool()`, `createCareerTarget()`, `createCapabilityProject()`, `createPortfolioArtifact()`, `createCapabilityEvidence()`, `validateCapabilityProfile()`, `hydrateCapabilityProfile()`, `addSkill()`, `addKnowledgeArea()`, `addTool()`, `addCareerTarget()`, `addProject()`, `addPortfolioArtifact()`, `addEvidence()`, `archiveSkill()`, `updateProjectPortfolioStatus()`
Variables: `CAPABILITY_PROFILE_SCHEMA_VERSION`, `CAPABILITY_EVIDENCE_DIMENSIONS`, `CAPABILITY_SKILL_STATUSES`, `CAPABILITY_PROJECT_STATUSES`, `CAPABILITY_PORTFOLIO_STATUSES`, `CAPABILITY_TARGET_STATUSES`, `CAPABILITY_ARTIFACT_TYPES`, `CAPABILITY_EVIDENCE_SOURCES`
Depends on: no app globals

### capability-career-repository.js
Lines: external file
Purpose: Local-only versioned Capability/Career repository around `ta3-capability-career-v1`, with injected storage for tests, corruption/write-failure errors, and full profile validation before persistence.
Functions: `createCapabilityCareerRepository()`
Variables: `CAPABILITY_CAREER_REPOSITORY_KEY`, `CAPABILITY_CAREER_REPOSITORY_SCHEMA_VERSION`, `CapabilityCareerRepositoryError`
Depends on: `capability-career-model.js`, `localStorage` or injected storage

### capability-career-import.js
Lines: external file
Purpose: Strict JSON import preview/build path for initial Capability/Career setup. Rejects user-supplied durable IDs, duplicate names/titles, malformed references, and invalid evidence dimensions before any persistence.
Functions: `parseCapabilityCareerImportJson()`, `buildCapabilityProfileFromImportDraft()`, `importPreviewSummary()`
Variables: —
Depends on: `capability-career-model.js`

### capability-career-analytics.js
Lines: external file
Purpose: Deterministic Capability/Career intelligence: dimension counts, skill momentum, conservative stall detection, project portfolio signals, career alignment checks, and one explainable next action with injected clock.
Functions: `analyzeCapabilityCareer()`
Variables: `CAPABILITY_CAREER_ANALYTICS_RULES`
Depends on: `capability-career-model.js`

### capability-career-ui.js
Lines: external file
Purpose: Browser UI for the Career tab: dashboard-first Capability/Career overview, setup/import/manual forms, explicit manual/project/Life Ledger evidence entry, read-only recent Life Ledger event picker, portfolio artifact entry, and local-only persistence.
Functions: `renderCapabilityCareer()`; opening a panel focuses its first field, Cancel gives the keyboard back to the opener (`openPanelFrom()`, `closePanel()`)
Variables: module-local UI state (`repository`, `profile`, panel selection, import preview, selected evidence targets)
Depends on: Capability/Career modules, `life-ledger-runtime.js`, DOM globals

### obsidian-life-ledger-renderer.js
Lines: external file
Purpose: Pure deterministic Life Ledger V1 to Obsidian Markdown renderer. Builds generated `Life Ledger/System/README.md` and current-state `Life Ledger/Daily/YYYY-MM-DD.md` export plans for supported `focus_session_completed`, `plan_step_completed`, and `workout_completed` events without touching disk. Before rendering a `workout_completed` event it runs a self-contained payload-shape guard (mirroring, not importing, the equivalent check in `life-ledger-core.js`) and throws an explicit error on a malformed payload instead of emitting a fabricated/plausible-looking Workout line.
Functions: `buildObsidianLifeLedgerExport()`
Variables: `OBSIDIAN_LIFE_LEDGER_SENTINEL`, `OBSIDIAN_LIFE_LEDGER_DAILY_DIR`, `OBSIDIAN_LIFE_LEDGER_SYSTEM_README`
Depends on: no app globals

### obsidian-life-ledger-writer.js
Lines: external file
Purpose: Node-only safe writer for Obsidian Life Ledger export plans. Enforces denied vault roots, managed subtree containment, symlink/junction parent checks, generated-file conflict protection, idempotent writes, and constrained stale generated Daily cleanup. Test-vault-only by design — its denylist unconditionally blocks both real vaults. Phase 9 added additive `export` keywords to its denylist-agnostic containment primitives so `obsidian-life-ledger-sync.js` can reuse them; no behavior change.
Functions: `resolveObsidianLifeLedgerPath()`, `writeObsidianLifeLedgerExport()`, and (reused by the sync planner) `assertRelativePath()`, `assertNoLinkEscape()`, `assertSafeExistingLeaf()`, `pathEqualsOrContains()`, `isLinkStats()`, `realPathOrResolved()`, `readTextIfExists()`, `writeFileAtomically()`, `defaultFsAdapter()`
Variables: `OBSIDIAN_LIFE_LEDGER_MANAGED_DIR`, `OBSIDIAN_LIFE_LEDGER_DENIED_VAULT_ROOTS`
Depends on: Node `fs/promises`, Node `path`, `obsidian-life-ledger-renderer.js`

### obsidian-life-ledger-sync.js
Lines: external file
Purpose: Phase 9 production-capable Obsidian sync planner/applier (hardened after independent review). Target model `{ vaultPath, managedRoot, mode: test|production, allowApply }`; multi-signal read-only vault identity check; a schema-v2 ownership sentinel (`Life Ledger/System/MANAGED-BY-CHRONASENSE.md`) that carries `manifestSha256` cryptographically binding it to the exact bytes of the deterministic manifest (`Life Ledger/System/manifest.json`). PRIMARY INVARIANT: no file is overwritten without a proven previous-content baseline — a marker comment, a bare sentinel, or an unbound manifest are each insufficient, and any gap fails closed (`missing_manifest_baseline`, `manifest_integrity_mismatch`, `sentinel_content_mismatch`, `legacy_sentinel_migration_required`). Immutable `planObsidianSync()` → `applyObsidianSync(plan, authorization)` split with a `planFingerprint`, a preflight that re-hashes EVERY operation (UNCHANGED/STALE included) for TOCTOU, per-write re-resolution + link/leaf re-check + content-hash assertion, and an explicit content→manifest→sentinel(LAST) apply order. Manifest is treated as untrusted disk input: Windows-canonical key identity, normalized-duplicate rejection, generated-path allowlist, reserved-name / colon / trailing-dot rejection. STALE-not-delete (no deletion by absence). Partial-apply failures report what was written and force the next plan to fail closed on the incomplete ownership chain. Real rollback-artifact API (`prepareObsidianRollbackArtifact` / `verifyObsidianRollbackReceipt`) — first-run pre-state receipt (must bind `backup === null`; any payload is rejected) or managed-subtree-only backup copy, bound to canonical vault + plan fingerprint + on-disk receipt SHA-256. Per-mode denylist (test denies both real vaults; production denies stale Desktop + test vault, needs exact canonical-path match). Production apply requires `OBSIDIAN_PRODUCTION_SYNC_ENABLED === true` (flipped on in Phase 9B, after independent review) PLUS the full runtime authorization chain — mode/allowApply/apply, exact expected-vault match, a verified rollback receipt, and (first run only) an explicit first-run acknowledgement; the code-level switch alone never causes a write. `evaluateProductionAuthorization()` is the testable second layer.
Functions: `createObsidianSyncTarget()`, `verifyObsidianVaultIdentity()`, `planObsidianSync()`, `applyObsidianSync()`, `evaluateProductionAuthorization()`, `prepareObsidianRollbackArtifact()`, `verifyObsidianRollbackReceipt()`, `formatObsidianSyncPreview()`
Variables: `OBSIDIAN_SYNC_SCHEMA_VERSION` (2), `OBSIDIAN_SYNC_OWNER`, `OBSIDIAN_PRODUCTION_SYNC_ENABLED` (true, as of Phase 9B), `OBSIDIAN_SYNC_OPERATIONS`, `OBSIDIAN_SENTINEL_RELATIVE_PATH`, `OBSIDIAN_MANIFEST_RELATIVE_PATH`, `OBSIDIAN_SYSTEM_README_RELATIVE_PATH`
Depends on: Node `fs/promises`, Node `path`, Node `crypto`, `obsidian-life-ledger-writer.js`, `obsidian-life-ledger-renderer.js`

### scripts/export-life-ledger-to-obsidian.mjs
Lines: external file
Purpose: Node CLI transport from downloaded Life Ledger snapshot JSON to the reviewed Obsidian renderer/writer. Defaults to dry-run, validates untrusted snapshots before rendering, and requires `TEST-VAULT.md` at the vault root for apply mode. Unchanged in Phase 9 — the legacy test-vault-only path.
Functions: `runLifeLedgerObsidianExport()`
Variables: —
Depends on: Node `fs/promises`, Node `path`, `life-ledger-transport.js`, `obsidian-life-ledger-renderer.js`, `obsidian-life-ledger-writer.js`

### scripts/sync-life-ledger-to-obsidian.mjs
Lines: external file
Purpose: Phase 9 production-capable CLI over `obsidian-life-ledger-sync.js`. Requires an explicit `--mode test|production` (no default), always plans + prints a preview first, writes only with `--apply`. Production apply additionally needs `--expected-vault` (exact canonical match), `--first-run-ack` (first run only), and `--rollback-receipt <path>` (a JSON receipt from `prepareObsidianRollbackArtifact`) — every gate is still independently enforced even though the code-level `OBSIDIAN_PRODUCTION_SYNC_ENABLED` switch is on. `--rollback-receipt` is loaded by `loadRollbackReceiptFromDisk()`: resolve the path, read the exact disk bytes, `JSON.parse`, attach runtime-only `receiptPath` + `receiptSha256` (SHA-256 of the live bytes, never caller-supplied) to the in-memory object only — the receipt JSON is never rewritten; fails closed on missing / unreadable / invalid-JSON / non-object. This CLI remains the manual, human-operated path — Phase 10's background worker (below) does not invoke it and does not replace it.
Functions: `runLifeLedgerObsidianSync()`, `loadRollbackReceiptFromDisk()`
Variables: —
Depends on: Node `fs/promises`, Node `path`, Node `crypto`, `life-ledger-transport.js`, `obsidian-life-ledger-sync.js`

### life-ledger-sync-cycle.js
Lines: external file
Purpose: Phase 10 — the "existing-root safe sync transaction". Pure orchestration composing the already-reviewed `obsidian-life-ledger-sync.js` primitives into one full worker cycle: parse an outbox snapshot → plan → classify (no source / unchanged / would-sync / conflict / synced / intervention-required / error) → for safe changes, prepare a FRESH existing-root rollback artifact → verify it → apply → verify the resulting state. Never creates a managed root and never supplies a first-run acknowledgement on a human's behalf (`plan.isFirstRun` is always treated as `intervention_required`). Distinguishes before-write failures (safe to retry later, zero writes) from after-write-started failures (`partial_apply_failure` — reported precisely via `written`/`failedRelativePath`, never blindly retried). `summarizeCycleResultForOutbox()` trims a result to the small, path-free subset safe to write back into the browser-writable outbox folder.
Functions: `runLifeLedgerSyncCycle()`, `summarizeCycleResultForOutbox()`
Variables: `LIFE_LEDGER_SYNC_CYCLE_SCHEMA_VERSION`, `LIFE_LEDGER_SYNC_OUTCOMES`
Depends on: Node `crypto`, `obsidian-life-ledger-sync.js`, `obsidian-life-ledger-writer.js` (`defaultFsAdapter`), `life-ledger-transport.js`

### scripts/life-ledger-sync-worker.mjs
Lines: external file
Purpose: Phase 10 — the one-shot background worker CLI, meant to be invoked repeatedly by an external scheduler (see `setup-life-ledger-sync-scheduler.ps1`), never run as a long-lived daemon. Resolves config (CLI flags override `scripts/life-ledger-sync-worker.config.json`, gitignored), acquires a single-instance lock file, reads the browser-written outbox snapshot, calls `runLifeLedgerSyncCycle()` (dry-run unless `--apply` is passed), writes a full run log + `status.json` under `backupsRoot`, and writes a small truthful status file back into the outbox folder for the Settings UI to read. Review-fix hardening: (1) **intervention latch** — a real (`--apply`) cycle result of `outcome === 'intervention_required'` persists `<backupsRoot>/intervention-required.json`; every later `--apply` invocation is refused before the cycle is ever called (zero rollback-artifact prep, zero managed writes, zero receipt-directory churn) until `--clear-intervention` explicitly removes the latch (idempotent; touches nothing else). Dry runs may still observe/report state while latched but never create or clear it. (2) **lock hardening** — liveness (PID alive/dead) is authoritative over age; a PID-less lock falls back to a 30-minute age ceiling on its `startedAt`, and an unparsable one (e.g. an empty or partial lock left by an older worker version) on its file mtime. Every lock and claim appears only with its full nonced payload: it is written to a unique `.stale-*`-named temp and hard-linked into place (`tryCreateLockFile()`; EEXIST = held; no hard links = `lock_unsupported_filesystem` error). A stale lock is broken only by the holder of a per-generation claim file `<lock>.claim-<sha256(judged bytes)>`, which re-reads the lock through one open handle and removes it (rename to a `.stale-*` tombstone, then rm) only if it is the very file judged: same identity (dev/ino/birthtime) and same bytes, still stale (`acquireExclusiveFile()` + `readLockGeneration()` + `isGenerationStale()` + `isLockStale()`). A contender acting on an outdated verdict backs off, and a claim left by a crashed breaker is broken the same way through its own claim (DECISIONS #46, TASK-049).
Functions: `runLifeLedgerSyncWorker()`
Variables: `LIFE_LEDGER_SYNC_WORKER_OUTBOX_FILENAME`, `LIFE_LEDGER_SYNC_WORKER_STATUS_FILENAME`, `LIFE_LEDGER_SYNC_INTERVENTION_LATCH_FILENAME`, `LIFE_LEDGER_SYNC_INTERVENTION_LATCH_SCHEMA_VERSION`
Depends on: Node `fs/promises`, Node `path`, Node `crypto`, `life-ledger-sync-cycle.js`

### life-ledger-sync-bridge.js
Lines: external file
Purpose: Phase 10 — the browser-side durable transport. Wraps the File System Access API (a user-granted, persisted local folder handle stored in IndexedDB) so every successful Life Ledger write can be mirrored, without a manual export click, into a local outbox file using the exact same deterministic `exportLifeLedgerSnapshotJson()` envelope the manual export already produces. Reads the worker's status file back from the same folder. Fully dependency-injected (`handleStore` / `pickDirectory` / `digestHex` / `exportSnapshotJson`) so the whole enable/resume/disable/status/write lifecycle is unit-testable with an in-memory fake handle — no real browser required. Never throws; a write failure is reported, not raised, so it can never break the caller's primary localStorage write. Review-fix hardening: all mirror writes are serialized through one strict FIFO promise queue (`enqueueWrite()`) — a snapshot is captured only when its task actually starts executing, so a slower older write can never land on disk after a logically-newer one, and one failed write never blocks later calls. `getStatus()` also does a best-effort self-healing refresh (queued, never awaited, never a retry loop) whenever the current canonical hash differs from what this bridge instance last successfully wrote.
Functions: `createLifeLedgerSyncBridge()`, `isLifeLedgerBackgroundSyncSupported()`
Variables: `LIFE_LEDGER_SYNC_OUTBOX_FILENAME`, `LIFE_LEDGER_SYNC_STATUS_FILENAME`, `lifeLedgerSyncBridge` (real singleton)
Depends on: `life-ledger-transport.js`, browser File System Access API + IndexedDB (real singleton only; injectable for tests)

### life-ledger-sync-status-ui.js
Lines: external file
Purpose: Phase 10 — Settings UI wiring for Background Sync (`#life-ledger-sync-enable-btn` / `#life-ledger-sync-status` in `index.html`). `describeLifeLedgerSyncStatus()` is a pure, DOM-free function (unit-testable) that renders truthful status text — it only ever claims "Life Ledger synced." when the worker's own status file reports success AND its recorded outbox hash matches the CURRENT local snapshot's hash; local persistence alone is never treated as proof of sync. A `worker.outcome === 'intervention_required'` with `category === 'latched'` gets distinct "paused pending manual review — clear the intervention latch" wording, still tone `error`, never rendered as the generic transient "will retry automatically" case.
Functions: `describeLifeLedgerSyncStatus()`
Variables: —
Depends on: `life-ledger-sync-bridge.js`

### setup-life-ledger-sync-scheduler.ps1
Lines: external file
Purpose: Phase 10 — install/start/stop/diagnostic interface for the background worker's Windows Task Scheduler registration. `-Action Install [-IntervalMinutes N] [-Apply]` registers a repeating task (MultipleInstances=IgnoreNew, a 10-year finite `-RepetitionDuration` — not `[TimeSpan]::MaxValue`) that runs `scripts/life-ledger-sync-worker.mjs`, as the current user only while logged on and with no elevation (no `-Principal` supplied); without `-Apply` every scheduled run stays a dry run regardless of what the task does. `-Action Status` / `-Action Uninstall` / `-Action RunOnce` cover the rest of the lifecycle; `-Action Status` also surfaces whether the intervention latch is set. `-Action ClearIntervention` forwards to the worker's `--clear-intervention`. Mirrors the existing `setup-task-scheduler.ps1` registration pattern. NOT run with `-Action Install` during Phase 10's Builder phase — real activation is a separate, post-review step.
Depends on: Windows Task Scheduler cmdlets, `scripts/life-ledger-sync-worker.mjs`, Node on PATH

---

## CSS SECTIONS

## [CSS — Base & Layout]
Lines: 1–46
Purpose: CSS custom properties (color tokens, spacing), body reset, scrollbar.
Functions: —
Variables: `--deep`, `--bg`, `--bg2`–`--bg4`, `--border`, `--border2`, `--muted`, `--muted2`, `--text`, `--head`, `--mono`, `--r`, `--safe-bottom`, `--ring-sz`, `--distraction`, `--waste`, `--recovery`, `--exercise`, `--errands`
Depends on: —

## [CSS — Component Styles]
Lines: 47–983
Purpose: All visual styling for nav, timer ring, entry rows, modals, overlays, hero states, week view, reflect view, settings, focus overlay, onboarding.
Functions: —
Variables: (animations) `shake`, `tickAnim`, `slideInEntry`, `lpPulse`
Depends on: CSS base variables

## [CSS — Desktop Panels]
Lines: 985–1014
Purpose: Side panel cards (`#left-panel`, `#side-panel`) and the `@media(min-width:1100px)` grid that activates them.
Functions: —
Variables: `.sp-card`, `.sp-label`
Depends on: —

---

## HTML SECTIONS

## [HTML — Today View]
Lines: 1020–1332
Purpose: All markup for the Today tab: header with date picker, status banner, day bar, hero section (idle/active/away states), Today Plan strip with generated morning startup state, contextual next-action strip, Today Health strip, Gap Recovery inbox, Routine Prompt card, Daily Basics quick logs, Focus Wallet card, same-as-last CTA, sleep pill, quick-retro bar, awareness signal, timeline, stat cards, recent entries list.
Functions: —
Key IDs: `view-today`, `today-date`, `date-picker-dropdown`, `today-details-toggle`, `status-banner`, `active-device-banner`, `active-device-title`, `active-device-detail`, `active-device-takeover-btn`, `day-bar`, `activity-hero`, `hero-idle`, `hero-active`, `hero-away`, `plan-strip`, `morning-startup`, `plan-task`, `today-action-strip`, `today-action-title`, `today-action-primary`, `today-health`, `gap-recovery`, `routine-prompt`, `daily-basics`, `daily-basics-grid`, `missed-closeout-card`, `closeout-card`, `focus-wallet-card`, `same-as-last-btn`, `sleep-pill-btn`, `quick-retro-bar`, `awareness-signal`, `timeline-section`, `timeline-blocks`, `timeline-date-label`, `timeline-summary`, `recent-entries-section`, `recent-list`
Depends on: —

## [HTML — Week / Reflect / Settings Views]
Lines: Week 683–718, Trends (`view-reflect`) 719–797, Settings from 900
Purpose: Markup for the Week tab (day tabs, energy split, top activities), Reflect tab (honest summary, week comparison, reflections, weekly review), and Settings tab (timezone, intervals, presets, data management, performance readout).
Functions: —
Key IDs: `view-week`, `week-range`, `week-status`, `view-reflect`, `weekly-review-range`, `weekly-plan-range`, `view-settings`, `reflect-streak-cal` (streak cal mount), `reflect-heatmap` (heatmap mount), `sync-now-btn`, `sync-event-log`, `data-doctor-results`, `perf-debug-results`, `app-build-label`
Depends on: —

## [HTML — Learning Plans View]
Lines: 816–885
Purpose: Learning Plans tab markup: compact "How this works" guide, primary Quick Import form (plan title, outline textarea, preview/import actions, preview mount), secondary manual plan creation form, and list/detail shell.
Functions: —
Key IDs: `view-learning`, `learning-plan-guide`, `learning-plan-error`, `learning-plan-import-form`, `learning-plan-import-title-input`, `learning-plan-import-outline`, `learning-plan-import-preview`, `learning-plan-create-form`, `learning-plan-title-input`, `learning-plan-list`, `learning-plan-main`
Depends on: `learning-plan-ui.js`

## [HTML — Capability / Career View]
Lines: 886–899
Purpose: Career tab markup mount for Capability/Career dashboard and progressive setup panels.
Functions: —
Key IDs: `view-career`, `cap-career-error`, `cap-career-dashboard`, `cap-career-setup`, `nav-career`
Depends on: `capability-career-ui.js`, `capability-career.css`, `tabs.css`

## [HTML — Life View (Character Sheet · Timeline · Next)]
Lines: after the Reflect view, before Learning Plans
Purpose: Life tab markup: page header + `#life-view-subtitle`, a `.life-subnav` (Character Sheet / Timeline / Next buttons), the `#life-character-sheet-root` mount, the `#life-feed-root` mount, and the `#cross-domain-intelligence-root` mount (all `aria-live="polite"`; `#life-feed-root` and `#cross-domain-intelligence-root` start `hidden`). Nav button `#nav-life` calls `showView('life')`, which calls `window.renderLifeView()` (falls back to `window.renderLifeFeed()`). The sub-nav opens on the Character Sheet. Still 7 bottom-nav items — no 8th.
Functions: —
Key IDs: `view-life`, `life-view-subtitle`, `life-subnav-sheet`, `life-subnav-timeline`, `life-subnav-next`, `life-character-sheet-root`, `life-feed-root`, `cross-domain-intelligence-root`, `nav-life`
Depends on: `life-character-sheet-ui.js` (owns the sub-nav), `life-feed-ui.js`, `cross-domain-intelligence-ui.js`; CSS `.life-feed-*` / `.life-subnav` / `.lcs-*` / `.cdi-*` in `style.css`, restyled in `tabs.css` (TASK-109). Shown names: Overview / Timeline / Next step

## [HTML — Desktop Side Panels]
Lines: 1579–1613
Purpose: Left panel (60-day streak calendar) and right panel (plan progress, energy breakdown, week bars, streaks, heatmap) shown only on ≥1100px screens.
Functions: —
Key IDs: `left-panel`, `side-panel`, `sp-status-content`, `sp-day-bar`, `sp-energy-bars`, `sp-week-bars`, `sp-streak-content`
Depends on: —

## [HTML — Overlays & Modals]
Lines: 1616–1812
Purpose: Sign-in overlay, bottom nav, quick-log ping modal, pre-commit modal (task naming before starting timer), Focus Wallet reward-log modal.
Functions: —
Key IDs: `signin-overlay`, `nav`, `quicklog-overlay`, `precommit-overlay`, `focus-wallet-overlay`
Depends on: —

## [HTML — Focus Mode Overlays]
Lines: 1813–1900
Purpose: Focus block overlay (shows when user leaves focus mode) and focus overlay (Pomodoro timer UI, music controls, task input).
Functions: —
Key IDs: `focus-block-overlay`, `focus-overlay`, `focus-learning-panel` (filled by `learning-ui.js`), `status-dock` and its script (`--status-dock-h`, `keepClear()`; TASK-098, TASK-101), `focus-task-input`, `focus-suggestions`, `focus-countdown`, `focus-pomo-dots`, `focus-music` (audio element)
Depends on: focus-mode.js

## [HTML — Review, Sleep, Away, Break, Sync Modals]
Lines: 46–1346
Purpose: Review/reflections/sleep overlay HTML plus related header/away controls and the install/recovery prompts.
Functions: —
Key IDs: `review-overlay`, `rv-closeout-summary`, `rv-unlogged-decision`, `sleep-reminder-overlay`, `away-picker`, `break-modal`, `hdr-menu`, `reflections-history-overlay`
Depends on: —

---

## JAVASCRIPT SECTIONS

## [State — Global Variables]
Lines: 1353–1423
Purpose: All top-level mutable state and one-time constants shared across the entire app.
Functions: —
Variables: `APP_BUILD`, `currentTask`, `viewingDateKey`, `entries`, `settings`, `reviews`, `weeklyReviews`, `focusRedemptions`, `intention`, `running`, `ticker`, `pcTimeLiveTicker`, `totalSecs`, `remaining`, `distractionDebt`, `pingCount`, `sortKey`, `sortDir`, `selectedEnergy`, `selectedOnPlan`, `QUICK_ACTIVITY_OPTIONS`, `COMMON_LOG_OPTIONS`, `blockStartTime`, `lastStateChange`, `currentState`, `blockSegments`, `focusExitTimer`, `fbApp`, `fbDb`, `fbRoomRef`, `roomCode`, `fbTimerReceived`, `currentUser`, `timerStartedAt`, `snoozesUsedToday`, `snoozeTimer`, `quickLogBusy`, `switchingTask`, `dailyCommitment`, `lastTaskForRepeat`, `breakActive`, `breakEndsAt`, `breakTicker`, `breakStartTs`, `timerOwnerDeviceId`, `syncedFocusTimer`, `awayActive`, `awayStartTime`, `awayLabel`, `continueBannerTimer`, `continueBannerCountdown`, `recentChipTasks`, `taskStartTime`, `awayElapsedTicker`, `lastUndoAction`, `CIRCUM`
Depends on: —

## [Undo — Last Action]
Lines: ~1447–1549
Purpose: One-slot in-memory undo for deliberate daily actions. Created entries/redemptions are tombstoned; deleted/extended entries are restored from snapshots with newer sync stamps.
Functions: `cloneUndoValue()`, `sameUndoId()`, `rememberUndoAction()`, `rememberCreatedUndo()`, `rememberRestoreEntriesUndo()`, `tombstoneUndoEntries()`, `restoreUndoEntries()`, `tombstoneUndoRedemptions()`, `undoCursorTarget()`, `undoServerTimerMovedOn()`, `undoLastAction()`, `showUndoToast()`, `timeAckEngine()`, `timeAckOpenOperation()`, `timeAckHeldPaths()`, `timeAckDefer()`, `timeAckFlushDeferred()`, `timeAckBlocks()`, `timeAckOnConnection()`, `timeAckAttached()`, `timeAckLiveRecord()`, `timeAckCursorFrame()`, `requestAcknowledgedUndo()`, `applyAcknowledgedUndo()`, `timeAckFinalize()`, `timeAckReconcile()`, `timeAckUserAction()`, `renderTimeAckStatus()`
Acknowledged Undo (TASK-039): named section following Undo — Last Action (see the block at the top).
Variables: `lastUndoAction`, `_timeAckOnline`, `_timeAckBusy`, `_timeAckRecheck`, `_timeAckDeferred`
Depends on: `entries`, `focusRedemptions`, `persist()`, `scheduleRenderToday()`, `renderWeek()`, `renderWeekTable()`, `syncEntries()`, `syncFocusRedemptions()`, `showToast()`, `TimeAckCore` (time-ack.js), `buildTimerPublication()`, `rememberTimerSyncStamp()`

## [Timer — Core Interval Tracking]
Lines: 2197–2476
Purpose: Start/stop/reset the 30-min countdown ring, pre-commit modal for naming tasks, state switching, coverage-context display annotation, heartbeat, and the `beforeunload` guard.
Functions: `fmt()`, `normalizeActivity()`, `activityBaseName()`, `activityGroupKey()`, `activityDisplayLabel()`, `preferActivityLabel()`, `canonicalActivityBase()`, `canonicalizeActivityInput()`, `expandPCTimeEntries()`, `isPcTimeEntry()`, `overlapMs()`, `displayEntryIds()`, `exactDisplayDuplicateKey()`, `collapseExactDuplicatesForDisplay()`, `entryMatchesScheduleTemplate()`, `entryMatchesPlanItem()`, `isScheduleOrPlanBlock()`, `isRecurringCoverageBlock()`, `isLegacyJobCoverageBlock()`, `isCoverageContextBlock()`, `annotateCoverageContextForDisplay()`, `squashTinyPCTimeFragments()`, `fmtDur()`, `updateRing()`, `toggleTimer()`, `continueLastTask()`, `switchToNewTask()`, `confirmPreCommit()`, `updateTimerTaskLabel()`, `getHudTrackingFields()`, `refreshHudTracking()`, `_startTimer()`, `switchState()`, `playAlert()`, `resetTimer()`, `stopAndLog()`, `switchTaskMidBlock()`
Variables: `CIRCUM` (314.2 SVG circumference)
Depends on: State globals, `persist()`, `syncEntries()`, `showToast()`, `renderToday()`, Firebase sync section

## [Break Tracking]
Lines: 2553–2760
Purpose: Break modal, custom/preset break durations, countdown display, early break end.
Functions: `openBreakModal()`, `startBreakCustom()`, `startBreak()`, `_updateBreakDisplay()`, `endBreak()`
Variables: `breakActive`, `breakEndsAt`, `breakTicker`, `breakStartTs`
Depends on: Timer section (`resetTimer`, `running`), `renderToday()`

## [Ping & Quick-Log Modal]
Lines: 2761–2957
Purpose: Ping delivery (sound + modal), PC Time live tracking, quick-log UI (same-as-last, energy chips, full form), snooze, behavioral feedback flash.
Functions: `stopAlertLoop()`, `showPingBanner()`, `hidePingBanner()`, `doPing()`, `startPCTimeLive()`, `stopPCTimeLive()`, `autoLogBlock()`, `openQuickLog()`, `setQlEnergy()`, `populateQlChips()`, `showQuickForm()`, `quickSaveLast()`, `renderQuickLogPlan()`, `quickSaveFromPlan()`, `saveQuickEntry()`, `learnWastePattern()`, `_doQuickSave()`, `dismissQuickLog()`, `snoozeLog()`, `showLogFeedback()`, `fireBehavioralFeedback()`

⚠ The ping only fires **mid-block** (`openQuickLog()` returns early unless `running || blockStartTime`),
so the plan chips here mean "was this block one of your planned items?" — not "go start your plan".
Logging through a chip writes the **exact** planned label, which is what makes `planTrackedMin()`
match reliably instead of missing a hand-typed variant. `quickSaveFromPlan()` asks for a category
rather than guessing when the task has no logging history (`inferPlanEnergy()` returns null).
Variables: `alertLoop`, `qlEnergy`, `quickLogBusy`, `snoozesUsedToday`, `snoozeTimer`, `_feedbackTimer`
Depends on: Timer section, State globals, `persist()`, `syncEntries()`, `entries`, `renderToday()`, `showToast()`, Native notifications section

## [Today Plan]
Lines: ~5050–5190
Purpose: The 1–3 daily intentions that drive execution — the single daily target. Renders the
plan strip (which replaced the old commit-bar), enforces the 3-item WIP cap, wires one-tap start,
and derives evidence of "done" from actually-tracked entries rather than a self-reported checkbox.
Functions: `planTodayKey()`, `normalizePlanTask()`, `getPlanItems()`, `getPlanItemsRaw()`,
`createPlanItem()`, `syncCommitmentFromPlan()`, `syncIntentionFromPlan()`, `inferPlanEnergy()`, `savePlanItems()`,
`planTrackedMin()`, `fmtPlanMin()`, `isPlanTaskActive()`, `getPlanItemStatus()`,
`getActivePlanItem()`, `getNextPlanItem()`, `isSleepTask()` (TASK-155: never first while anything else is left), `renderMorningStartup()`, `setMorningPlan()`, `routineBeforeSleep()` (with `getTodayRoutineAction(group, workouts)` of daily-routines-ui.js),
`renderTodayPlan()`, `addPlanItem()`, `removePlanItem()`, `togglePlanDone()`,
`startPlanItem()`, `startNextPlanItem()`
Variables: `PLAN_MAX` (3), `MORNING_PLAN_PRESETS`, `plans` (state global)
Depends on: `getEntriesForDateWindow()`, `entryDurationMinutes()`, `getViewingDateKey()`,
`isViewingToday()`, `getDateInTZ()`, `_startTimer()`, `switchToTask()`, `persist()`,
`showToast()`, `renderTodayActionStrip()`, `syncPlans()` + `normalizePlanItems()` (storage.js)

⚠ `renderTodayPlan()` is called **directly** by every mutation — never routed through
`renderToday()`, whose `_todayRenderKey` cache only tracks entries and would silently swallow
plan edits.

⚠ Removed items are **tombstoned** (`deleted:true`), not spliced — a hard delete gets resurrected
by the per-item sync merge on the next inbound snapshot.

⚠ `dailyCommitment` is now **derived** (= today's plan item count), not user-set; the daily
commitment modal was retired (the plan is the target). `focus-mode.js:110` still reads
`dailyCommitment` for the focus deep bar, so the global must keep existing.

## [Focus Wallet]
Lines: 2173–2353
Purpose: Weekly Focus Wallet UI bridge: compute current balance from entries/redemptions, render the Today card and reward modal, create linked time entries + wallet redemptions, and allow negative focus debt.
Functions: `getCurrentFocusWallet()`, `formatFocusPoints()`, `focusWalletEscape()`, `renderFocusWallet()`, `openFocusWallet()`, `selectFocusRewardPreset()`, `getFocusRewardEndTs()`, `renderFocusRewardPreview()`, `logFocusReward()`
Variables: `focusRedemptions`
Depends on: `computeFocusWallet()`, `getDateInTZ()`, `getWeekKey()`, `tzHHMM()`, `tzParseTime()`, `normalizeActivity()`, `getBucket()`, `validateEntry()`, `persist()`, `syncEntries()`, `syncFocusRedemptions()`, `showToast()`

## [Heartbeat / Session Persistence]
Lines: 3000–3068
Purpose: Write a heartbeat timestamp every 15 s so unexpected-close can be detected on next open; `beforeunload` guard warning.
Functions: `_startHeartbeat()`, `_stopHeartbeat()`
Variables: `_heartbeatTicker`
Depends on: `running`, localStorage

## [Long Timer] (TASK-103, DECISIONS #72)
Lines: after the `beforeunload` guard, before View Management
Purpose: Past `LONG_TIMER_LIMIT_MS` (4 h) of unlogged time the ordinary timer asks before it saves. One `<dialog>` with two steps: the check-in ("Are you still working on this?") and the real end.
Functions: `longTimerSession()`, `longTimerStore()`, `saveLongTimerStore()`, `longTimerYes()`, `rememberLongTimerPause()`, `longTimerPauses()`, `longTimerLogged()`, `longTimerPcRun()`, `longTimerHoldsPcTime()`, `longTimerGate(kind, through)` (null under the limit), `askLongTimerEnd()`, `longTimerCheckin()`, `answerLongTimerCheckin()`, `longTimerBlock()`, `longTimerWritten()`, `applyLongTimerAnswer()`, `longTimerShowFrom()`, `longTimerShownStart()` (display only: the total after a save with an earlier end; read by `updateRing` and `getHudTrackingFields`), `openLongTimerPrompt()`
Variables: `LONG_TIMER_LIMIT_MS`, `LONG_TIMER_WAITS`, `LONG_TIMER_STOP_WAITS`, `LONG_TIMER_CHANGES`, `LONG_TIMER_KEY` (`ta3-long-timer:<room>`, device-local), `_longTimerPrompt`, `_longTimerLater`, `_longTimerCancelled`, `_longTimerMemory`
Callers: `stageAccountingChange` (backstop; Away and Focus), `captureOrdinaryTimer` (5th argument `answer`), `stopRemoteSession` + `prepareRemoteStop` (`entryId`, v 2 `discard`), `switchToTask`, `switchTaskMidBlock`, `startBreak`, `_doQuickSave`, the four `planRunningSessionWindow` callers (`draftCarveRunningSession` takes `answer`), `startPCTimeLive`, `writeAccountingHeartbeat`, `showRecoveryModal`, `handleRecovery`, `restoreOrdinaryProvisional`, the `visibilitychange` listener, `stopTimerForCompletedPlanItem`
Tests: `tests/accounting-long-timer.spec.js` (mandatory; `T103_RUNTIME_REF=<sha>` for red baselines, `T103_SHOTS=<folder>` for screenshots)

## [View Management]
Lines: 3070–3087
Purpose: Tab switching — activate the correct view div, highlight the nav button, trigger view-specific renders.
Functions: `showView()`
Variables: —
Depends on: `renderToday()`, `renderWeek()`, `renderLearningPlans()`, `renderCapabilityCareer()`, `renderSettings()`

## [Utility — Formatting & Quick Actions]
Lines: 3084–3160
Purpose: Recent-log helpers, quick-action grid rendering, entry-time aggregation, energy label formatting.
Functions: `getRecentLogOptions()`, `formatEnergyLabel()`, `renderQuickActionGrid()`, `renderRecentTaskGrid()`, `saveLogChoice()`, `getTimeByActivity()`
Variables: `QUICK_ACTIVITY_OPTIONS`
Depends on: `entries`, `persist()`

## [Entry Logging & Editing]
Lines: 3088–3521
Purpose: Full retro log modal — open, energy selection, time-range inputs, save new entry, edit existing entry, delete entry with immediate active-view refresh, merge-edit multiple entries.
Functions: `openLog()`, `saveLastEntry()`, `showLogForm()`, `entryIdJsArg()`, `sameEntryId()`, `populateRetroChips()`, `openRetroLog()`, `setRetroEnergy()`, `saveRetroEntry()`, `dismissLog()`, `setEnergy()`, `setOnPlan()`, `toggleDetail()`, `saveEntry()`, `isSameDeletionTarget()`, `isViewActive()`, `refreshAfterEntryDelete()`, `persistEntryDeleteAfterPaint()`, `deleteEntry()`, `openRetroLogPrefilled()`, `openEditEntry()`, `openEditMergedEntry()`, `cancelRetroEdit()`, `renderEntryRow()`, `renderGapRow()`, `renderTimelineCombined()`, `toggleTlBucket()`
Variables: `retroEnergy`, `editingEntryId`, `editingMergedIds`, `editingEntryBase`, `logIsPing`, `tlExpandedBuckets`
Depends on: `entries`, `persist()`, `syncEntries()`, `showToast()`, `renderToday()`, `getActivityColor()`, `toDateKey()`, `getBucket()`

## [Date Picker & Navigation]
Lines: 3547–3613
Purpose: Browse past days in the Today view — get/set viewing date, navigate by delta, build the 14-day dropdown list.
Functions: `getViewingDateKey()`, `getViewingEntries()`, `clipEntryToDateForDisplay()`, `getEntriesForDateWindow()`, `isViewingToday()`, `dayEndTs()`, `setViewDate()`, `navigateDateBy()`, `toggleDatePicker()`
Variables: `viewingDateKey`
Depends on: `entries`, `getDateInTZ()`, `entryTimeRange()`, `tzParseTime()`, `_dateKeyPlusDays()`, `renderToday()`

## [Statistics & Scoring]
Lines: 3025–3124
Purpose: Per-array metrics: deep score %, overlap-safe duration/deep-hour helpers, consecutive-day streaks.
Functions: `computeDeepScore()`, `_dateKeyPlusDays()`, `entryDurationMinutes()`, `entryTimeRange()`, `sumEntryMinutes()`, `sumEnergyMinutes()`, `computeDeepHrs()`, `computeStreak()`, `computeCleanStreak()`
Variables: —
Depends on: `entries`, `getDateInTZ()`, `toDateKey()`

## [Activity Color Management]
Lines: 3663–3705
Purpose: Assign and retrieve a stable hex color per custom activity name; persist color map.
Functions: `getActivityColor()`
Variables: `ACTIVITY_PALETTE`, `eLabel`
Depends on: `settings`, `persist()`

## [Timeline Helpers]
Lines: 3706–3853
Purpose: Work-day start detection, timeline display preprocessing — overlap clipping, consecutive-entry merging, gap computation, scroll-to.
Functions: `getWorkDayStartTs()`, `clipOverlapsForDisplay()`, `displayEntryIds()`, `exactDisplayDuplicateKey()`, `collapseExactDuplicatesForDisplay()`, `mergeConsecutiveForDisplay()`, `displayLoggedBlockCount()`, `computeGaps()`, `scrollToTimeline()`, `scrollToFirstEnergy()`, `localTime()`
Variables: —
Depends on: `entries`, `settings` (timezone)

## [Today View — Rendering]
Lines: 3901–4945
Purpose: Main `renderToday()` and all its sub-renders: day bar, status banner, Today Health strip, Focus Wallet card, timeline (blocks + gaps), stat cards, recent entries list, contextual-visibility rules, hero state machine, same-as-last CTA, awareness signal, side-panel refresh trigger, render performance checkpoints.
Functions: `renderToday()`, `isTodayDetailsOpen()`, `setTodayDetailsOpen()`, `applyTodayDetailsMode()`, `toggleTodayDetails()`, `shouldRenderOnDateTick()`, `renderTodayOnDateChange()`, `getCloseoutGaps()`, `computeCloseoutSummary()`, `closeoutSummaryParts()`, `closeoutTimeValue()`, `closeoutTimeMinutes()`, `closeoutCutoffTs()`, `isCloseoutDue()`, `nextUnreviewedCloseoutDateKey()`, `openCloseoutReview()`, `missedCloseoutDateKey()`, `getMissedCloseout()`, `openMissedCloseoutReview()`, `renderMissedCloseoutCta()`, `renderCloseoutCta()`, `computeTodayHealth()`, `renderTodayHealth()`, `getGapRecoveryCandidate()`, `renderGapRecoveryInbox()`, `renderRoutinePrompt()` (Phase 6I/J UX pass: now a stub that hides `#routine-prompt`), `focusTodayPlanInput()`, `renderTodayActionStrip()`, `renderReviewCloseoutSummary()`, `renderReviewUnloggedDecision()`, `markReviewUnloggedIntentional()`, `markReviewReconciliationOk()`, `resetReviewReconciliation()`, `openReviewFirstGap()`, `renderDayBar()`, `renderStatusBanner()`, `getActiveTimerOwnerSnapshot()`, `renderActiveDeviceBanner()`, `takeOverActiveTimer()`, `applyContextualVisibility()`, `showHeroState()`, `getContextualPrompt()`, `updateHeroPrompt()`, `setStatVal()`, `renderRecentChips()`, `useChip()`, `renderDailyBasics()`, `quickLogCommon()`, `logCommonActivity()`, `renderSidePanel()`, `renderLeftPanel()`
Variables: `_todayRenderKey`, `_lastTodayDateKey`, `_lastLoggedEntryId`
Depends on: Timeline helpers, Statistics (including `sumEntryMinutes()` / `sumEnergyMinutes()`), Entry logging, Date picker, Focus Wallet, `persist()`

## [Hero Prompt & Task Suggestions]
Lines: 4950–5046
Purpose: "Name your task" hero input — start timer from hero, suggestion dropdown (recent + presets), keyboard navigation, dismiss individual suggestions.
Functions: `startFromHero()`, `buildHeroSuggestions()`, `buildSugItem()`, `hideActivitySuggestion()`, `showHeroSuggestions()`, `hideHeroSuggestions()`, `selectHeroSuggestion()`, `handleHeroKey()`
Variables: `_heroSugIndex`
Depends on: Timer section (`_startTimer`), `settings`, `entries`

## [Retro Log Suggestions]
Lines: 4886–4943
Purpose: Suggestion dropdown for the retroactive log modal's activity input, with auto-energy inference from past usage.
Functions: `showRetroSuggestions()`, `hideRetroSuggestions()`, `selectRetroSuggestion()`, `handleRetroKey()`
Variables: `_retroSugIndex`
Depends on: `buildHeroSuggestions()`, `buildSugItem()`, Entry logging section

## [Quick-Retro Bar]
Lines: 4944–5162
Purpose: The inline "log a past block" bar on the Today tab — text + time inputs, suggestion dropdown with waste-pattern hints, save handler.
Functions: `showQuickRetroSuggestions()`, `hideQuickRetroSuggestions()`, `selectQuickRetroSuggestion()`, `handleQuickRetroKey()`, `runningSessionWindow()`, `planRunningSessionWindow()`, `draftCarveRunningSession()`, `rememberWindowUndo()`, `carvedToastText()`, `refuseEmptyRetroWindow()` (TASK-071), `refuseLongRetroCrossing()` (TASK-072), `quickRetroLog()`
Variables: `_quickRetroSugIndex`
Depends on: `buildHeroSuggestions()`, `buildSugItem()`, `entries`, `persist()`, `syncEntries()`, `renderToday()`

## [Task Switching Panel]
Lines: 5023–5092
Purpose: In-hero switch-task panel (filter list of recent tasks, confirm switch mid-block).
Functions: `openSwitchPanel()`, `renderSwitchList()`, `fillSwitch()`, `filterSwitchList()`, `confirmSwitch()`, `switchToTask()`
Variables: `_switchTasks`
Depends on: Timer section (`switchTaskMidBlock`), `entries`

## [Quick-Log Special Shortcuts]
Lines: 5162–5266
Purpose: One-tap shortcuts on the Today tab — "log same as last" button and the sleep quick-log pill.
Functions: `sameAsLastWindow()` (TASK-070), `quickLogSameAsLast()`, `getQuickSleepWindow()`, `quickLogSleep()`
Variables: —
Depends on: `entries`, `persist()`, `syncEntries()`, `renderToday()`, `showToast()`

## [Away & Status Management]
Lines: 5267–5415
Purpose: Header menu toggle, idle away-picker dropdown, toggle away on/off, start named away session (Sleep, Eat, Walk, etc.) with elapsed ticker.
Functions: `toggleHdrMenu()`, `toggleIdleAwayPicker()`, `toggleAway()`, `startAway()`, `showContinueBanner()`, `hideContinueBanner()`, `doContinueBlock()`, `doSwitchFromBanner()`
Variables: `awayActive`, `awayStartTime`, `awayLabel`, `awayElapsedTicker`, `continueBannerTimer`, `continueBannerCountdown`
Depends on: `persist()`, `syncEntries()`, `renderToday()`, `entries`

## [Week View]
Lines: ~12267–13040
Purpose: Week and month overview — day tab navigation, energy split chart, top-activities list, untracked-hours summary, sortable entries table, single-day detail drilldown, and shareable weekly accountability summary.
Shared with Trends (TASK-109, just before `getRangeLabel()`): `tabEsc()`, `tabIcon()`, `tabHours()`, `formatDateRange()` and `formatDateKey()` (calendar dates, UTC), `redrawKeepingFocus()`, `tabRestoreFolds()`. Look: `tabs.css`.
Functions: `getRangeLabel()`, `weekRelativeLabel()`, `renderWeek()` → `drawWeek()` (when the pressed control is gone, the focus goes to that day in the day row or to `#week-view-title`; `_weekDrawnDay`), `weekNumbersHTML()`, `weekSection()`, `weekRowsHTML()`, `weekOpenDayJs()`, `openMonthDay()` (a month day opens its own week), `weekEntryRowHTML()`, `weekWorkByDayHTML()`, `setWeekMode()`, `shiftRange()`, `selectWeekDay()`, `renderMonthOverview()`, `entryMins()`, `renderEnergySplit()`, `renderTopActivities()`, `renderUnloggedHours()`, `weekShareDuration()`, `weekShareRangeLabel()`, `weekShareAppUrl()`, `weekShareUnloggedMinutes()`, `weekShareTopActivities()`, `weekShareSignal()`, `buildWeekShareSummary()`, `getCurrentWeekShareSummary()`, `openWeekShare()`, `copyWeekShareText()`, `copyWeekShare()`, `nativeShareWeek()`, `renderEntryList()`, `renderWeekOverview()`, `renderDayDetail()`, `renderWeekTable()`, `sortBy()`
Variables: `weekSelectedDay`, `weekRangeOffset`, `_weekShareText`, `sortKey`, `sortDir`
Depends on: `entries`, Statistics section, `getDateInTZ()`, `toDateKey()`, `computeInsights()`

## [Sleep Tracking]
Lines: 6083–6211
Purpose: Sleep reminder logic, sleep-setup modal, sleep entry logging, duration formatting.
Functions: `makeDateAtTime()`, `prevDateKey()`, `getSleepDefaults()`, `fmtSleepDur()`, `logSleepEntry()`, `checkSleepSetup()`, `saveSleepSetup()`, `skipSleepSetup()`, `checkSleepReminder()`, `openSleepReminder()`, `confirmSleepLog()`, `snoozeSleepReminder()`
Variables: —
Depends on: `entries`, `settings`, `persist()`, `renderToday()`

## [Day Review Modal]
Lines: ~6665–7335
Purpose: Open and save the end-of-day reflection for any date; render yesterday's waste-trap
accountability banner; format week labels and save timestamps. `checkReviewPrompt()` refreshes
passive CTAs using `settings.reviewTime`; it never opens Review automatically.
Functions: `openReview()`, `saveReview()`, `setReviewFocusRating()`, `renderYesterdayPromise()`, `formatWeekLabel()` (UTC; reads old names too), `formatSavedAt()`, `computeDailySummary()`, `renderDailySummary()`, `checkReviewPrompt()`
Variables: `_reviewDateKey`, `_reviewUnloggedOk`, `_reviewFocusRating`
Depends on: `reviews`, `plans`, `entries`, `persist()`, `renderToday()`, Plan Tomorrow link, Statistics section, `renderReviewAttention()` (insights.js)

Phase 11.8: the modal hosts an **"Attention today"** block (`#rv-attention`, rendered by
`renderReviewAttention()` in `insights.js`) showing the derived attention signals, plus one
optional `reviews[dateKey].focusRating` (`focused` / `mixed` / `distracted` / `null`) set by
`setReviewFocusRating()`. The rating is stored in `reviews` and synced like every other review
field; it never feeds the automatic numbers.

⚠ `applyPromiseAsIntention()` and the banner's "Set focus" row were **retired** — the Today Plan
strip owns "what you said you'd do today". The banner now renders only yesterday's waste traps and
avoid strategy. `saveReview()` preserves existing `reviews[k].tomorrow` text without editing plans.

## [Review preparation link and actual comparison]
Purpose: Save reflection independently, link to the canonical Plan Tomorrow editor, and display
neutral planned outcomes plus unplanned tracked activity. Routine and linked Learning labels are
included in the planned-label comparison; matching remains label-based, not inferred identity.
Functions: `renderReviewTomorrowStatus()`, `prepareTomorrowFromReview()`, `renderReviewPlanVsActual()`
Depends on: existing date plans, entries, Plan Tomorrow projections, date-window accounting.

## [Reflect View]
Lines: ~14020–14425
Purpose: Reflect tab render — honest summary card, week-over-week comparison, streak calendar (60-day heatmap), focus heatmap (hour×day), daily reflection cards, reflections history modal.
Functions: `renderReflectView()`, `renderHonestSummary()`, `renderWeekComparison()`, `renderStreakCalendar()`, `renderFocusHeatmap()`, `renderDailyReflections()`, `openReflectionsHistory()`, `renderProjectBreakdown()`, `savedAnswersHTML()`, `renderReflectHistory()` (replaces only the saved weeks whose text changed), `readWeeklyForm()`, `fillWeeklyForm()` (also the dates above the form), `syncWeeklyForm()`, `heldWeeklyFields()`, `openSavedWeek()` (beside `tabRestoreFolds()`: a message opens a saved week the user closed), `showWeeklySaved()`, `weeklyFormToSave()`, `keepWeekly()` (false when this device has no room), `storeWeekly()`, `drawWeeklySaved()` (TASK-113, DECISIONS #78), `showWeeklyUnsaved()` ("Saved" only beside saved text), `weeklySaveTime()` (TASK-130), `afterPress()` with its mouse listeners beside `_weeklyFormShown` (TASK-131: nothing is drawn under a press), `saveWeeklyReview()`, `saveWeeklyPlan()`
Variables: —
Depends on: `entries`, `reviews`, `weeklyReviews`, Statistics section, `computeInsights()`, `getDateInTZ()`, `tzDow()`, `tzHour()`

## [Day Templates]
Lines: 6729–6910
Purpose: Recurring block templates, selected-day Settings skeleton editor, modal task/day add form, content-sized hourly weekly calendar, 30-minute blank-slot calendar creation, Today-row template actions, optional auto-log after scheduled end, and template suppression against real/deleted entries.
Functions: `generateTemplateEntries()`, `findTemplateById()`, `openTemplateLog()`, `templateSlotRange()`, `hhmmToMinutes()`, `minutesToHHMM()`, `addMinutesHHMM()`, `normalizeTemplateDays()`, `sameTemplateDays()`, `dayTemplateLabel()`, `dayTemplateFullLabel()`, `selectedDayTemplateDay()`, `templateEnergyColor()`, `templateTaskChoice()`, `templatesForDay()`, `templateItemsForDay()`, `renderDayTemplatePanel()`, `resetTemplateForm()`, `selectTemplateTaskChoice()`, `applyTemplateTaskChoice()`, `showTemplateForm()`, `hideTemplateForm()`, `cancelTemplateEdit()`, `startTemplateBlockForDay()`, `startTemplateBlockAt()`, `startTemplateBlockForSelectedDay()`, `templateDuplicateKey()`, `findDuplicateTemplate()`, `templateSkippedOnDate()`, `skipTemplateOnDate()`, `autoTemplateEntryId()`, `templateSlotCovered()`, `autoLogDueTemplates()`, `applyAutoTemplateEntries()`, `entryCoversTemplateSlot()`, `scheduleTemplateDiffersFromEntry()`, `updateTemplateFromEntry()`, `maybeOfferTemplateUpdate()`, `renderTemplateList()`, `toggleTplDay()`, `persistTemplatesAfterPaint()`, `addTemplate()`, `editTemplate()`, `removeTemplate()`
Variables: `_editingTplIdx`
Depends on: `settings`, Date Picker, `entries`, `persist()`, `renderToday()`, Firebase sync

## [Settings View]
Lines: 6010–6092
Purpose: Render settings form (timezone, ping interval, deep-work goal, presets, coach tone, exit delay, review hour, sleep times, sync, account, activity cleanup); save handler; add/remove presets.
Functions: `activityOutputSuffix()`, `activityWithCanonicalLabel()`, `chooseActivityCleanupCanonical()`, `getActivityCleanupGroups()`, `renderActivityCleanup()`, `setActivityCleanupCanonical()`, `applyActivityCleanup()`, `renderSettings()`, `saveSettings()`, `addPreset()`, `removePreset()`, `renderTonePreview()`
Variables: `TONE_PREVIEWS`
Depends on: `settings`, `persist()`, `syncEntries()`, Firebase auth section

## [Sync & Firebase UI]
Lines: 7086–7105
Purpose: Sync connect button, instructions toggle, live cost display update.
Functions: `toggleSyncInstructions()`, `connectSync()`, `updateLiveCost()`
Variables: —
Depends on: `fbDb`, `fbRoomRef`, storage.js sync helpers

## [Overlay, Toast & Modal Utilities]
Lines: 7106–7181
Purpose: Generic close-modal helper, background-click close, and toast notification (with optional undo action).
Functions: `closeModal()`, `overlayClose()`, `toastBorderColor()`, `showToast()`, `showActionToast()`
Variables: `_toastTimer`
Depends on: Undo section (`lastUndoAction`, `undoLastAction()`)

## [Export & Data Management]
Lines: 7138–7657
Purpose: Data Doctor scan/repair for duplicate and suspicious records, CSV export, clear-all entries (with confirm), clear a single selected day, and in-memory performance timing for expensive renders.
Functions: `dataDoctorEscape()`, `dataDoctorIssueEntry()`, `dataDoctorDuplicateKey()`, `dataDoctorAddDayMinutes()`, `dataDoctorAddDayInterval()`, `dataDoctorKeepScore()`, `dataDoctorChooseOverlapLoser()`, `dataDoctorFindOverflowOverlaps()`, `scanDataDoctorEntries()`, `dataDoctorEntryLine()`, `dataDoctorList()`, `getDataDoctorExactDuplicateIndexes()`, `getDataDoctorDuplicateIdExtraIndexes()`, `getDataDoctorFlaggedIndexes()`, `renderDataDoctorResults()`, `runDataDoctor()`, `repairDataDoctorMetadata()`, `repairDataDoctorDuplicates()`, `repairDataDoctorFlaggedEntries()`, `exportCSV()`, `clearAll()`, `clearSelectedDay()`, `clearTodayOnly()`, `perfNow()`, `shouldRenderPerfDebug()`, `recordPerfSample()`, `recordPerfStage()`, `renderPerfDebug()`, `perfWrap()`, `installPerfInstrumentation()`
Variables: `PERF_SLOW_LIMITS`, `PERF_LABELS`, `PERF_GROUPS`, `perfStats`, `perfSlowEvents`
Depends on: `entries`, `persist()`, `syncEntries()`, `renderToday()`, `renderWeek()`, `scanDataDoctorEntries()`

## [PWA Installation]
Lines: 7202–7228
Purpose: Service Worker registration, PWA install-prompt banner, iOS install hint, `beforeinstallprompt` capture.
Functions: `showInstallBanner()`, `installUiBlocked()`, `refreshInstallBanner()`, `installApp()`, `dismissInstall()`
Variables: `isIOS`, `isStandalone`, `installDismissed`, `deferredPrompt`, `pendingInstallPlatform`, `_swReg`
Depends on: Service Worker scheduler section and existing authentication/recovery/execution/onboarding surfaces.
Install eligibility is retained while blocked. A scoped attribute observer refreshes banner visibility
when those existing surfaces change; the gate also prevents invoking the native prompt while blocked.

## [Voice Input]
Lines: 7229–7270
Purpose: Voice-recognition entry logging (Web Speech API → parse activity + energy keywords).
Functions: `startVoiceLog(sink = null)` (a sink `{ button, say, text }` gets the words instead of the log; used by `learning-finish-ui.js`)
Variables: `VOICE_ENERGY_KEYWORDS`
Depends on: Entry logging section, `saveRetroEntry()`

## [Heartbeat Crash Detection]
Lines: 7309–7346
Purpose: On app load, check for unclean shutdown (heartbeat timestamp in localStorage without proper reset) and offer to log the lost time.
Functions: (IIFE — runs once on load)
Variables: —
Depends on: `entries`, `persist()`, `renderToday()`

## [Native Notifications (Capacitor)]
Lines: 7347–7495
Purpose: Capacitor `LocalNotifications` setup, schedule/cancel ping notifications, schedule follow-up notification after task start.
Functions: `initNativeNotifications()`, `scheduleNativePing()`, `scheduleFollowUpPing()`, `cancelNativePing()`
Variables: `isNative`, `LocalNotifications`, `PING_NOTIF_ID`, `PING_FOLLOWUP_ID`, `followupNotifTimer`
Depends on: Capacitor plugin globals

## [URL Scheme / Deep Link Handler]
Lines: 7496–7546
Purpose: Handle `chronasense://` URLs opened from notifications or other apps (start timer, open quick log, set task).
Functions: `handleDeepLink()`, `initUrlSchemeHandler()`
Variables: `isMobileBrowser`
Depends on: Timer section, Ping section, Capacitor `App` plugin

## [Opening without a network]
Lines: right before the Service Worker section (search "OPENING WITHOUT A NETWORK")
Purpose: TASK-121, DECISIONS #83. An unnamed function that (1) sets `<html data-no-internet>` for the line `#signin-offline` on the sign-in screen and (2) 3 s after `DOMContentLoaded` posts `store-app-files` ({html, urls, openedAt}) to sw.js.
It does nothing on a page that came from the set (`<html data-app-files="stored">`, written by sw.js) or in the Android app.
`sw.js` side: `OFFLINE_OPENING` (off switch), `APP_FILES_ON`, `openAppSafely()` → `openApp()` (network first, 4 s), `fileOfSet()` (its last own file ends the hold on the old worker, `HOLD_MS`), `storeAppFiles()` → `writeSet()`, `currentSet()`, `setPatient()`, `dropSets()`.
Caches: `chrona-app-files-<time>` (one set; complete only with its `__app-files-set` record), `chrona-audio-v1` (sounds).
There is one service worker, `sw.js`. The inline worker `swCode` that CLAUDE.md still names was removed on July 8, 2026 (bdb479c).
Tests with a running timer, and the off switch while presses wait (need TASK-127): `tests/offline-opening-timer.spec.js`. Going back: branch `way-back-offline-opening` (the time release with this `sw.js` switched off), `tests/offline-opening-way-back.spec.js` there.
The small release after it (TASK-140, 141 and 142; DECISIONS #94), where its parts meet, and its way back to 55006e1b: `tests/small-fixes-release.spec.js`.
The whole integrated release at once (opening offline, sharing OFF, presses behind old entries; DECISIONS #91): `tests/integrated-release.spec.js`. Its way back: branch `way-back-integrated-rest`, `tests/integrated-way-back.spec.js` there; it replaces the way back above.
Tests: `tests/offline-opening.spec.js` with `tests/offline-lab.mjs` (real sw.js, a connection that can be cut or hang, releases, `build`: the files of another commit), `offline-opening.test.js`.

## [Service Worker Ping Scheduler]
Lines: 7547–7587
Purpose: Post messages to the Service Worker to schedule or cancel the next ping alarm.
Functions: `swSchedulePing()`, `swCancelPing()`
Variables: `_swReg`
Depends on: PWA Installation section

## [Onboarding]
Lines: 7588–7726 (first script) + HTML between scripts + second script init
Purpose: 5-step onboarding overlay shown on first visit — step navigation, step rendering, completion handler.
Functions: `openOnboarding()`, `closeOnboarding()`, `obNext()`, `_renderObStep()`
Variables: `_obStep`, `OB_STEPS`
Depends on: `persist()`, `showView()`

## [Phone Usage Tracking (Android)]
Lines: 7727–7895
Purpose: Request Android UsageStats permission, poll app-usage events, reconstruct sessions from FOREGROUND/BACKGROUND events, auto-log sessions above minimum duration.
Functions: `initPhoneUsageTracking()`, `getUsageStatsPlugin()`, `showPhoneUsageBanner()`, `requestPhoneUsagePermission()`, `syncPhoneUsage()`, `buildSessions()`
Variables: `TRACKED_APPS`, `PHONE_USAGE_KEY`, `MIN_SESSION_MS`
Depends on: `autoLogBlock()`, `entries`, `persist()`, Capacitor plugin globals

---

## QUICK LOOKUP TABLE

| I want to change… | Read section | Lines |
|---|---|---|
| Timer ring / countdown display | Timer — Core Interval Tracking | 2197–2476 |
| Pre-commit modal (name task before starting) | Timer — Core Interval Tracking | 2197–2476 |
| Break timer (5/15/30 min breaks) | Break Tracking | 2477–2554 |
| Ping sound / ping modal (same-as-last, quick chips) | Ping & Quick-Log Modal | 2555–2960 |
| Behavioral feedback flash after logging | Ping & Quick-Log Modal | 2555–2960 |
| Today's 1–3 plan / plan strip / WIP cap | Today Plan | ~5050–5190 |
| Daily target (now = plan item count) | Today Plan → `syncCommitmentFromPlan()` | ~5080 |
| Plan-vs-actual tracked minutes | Today Plan → `planTrackedMin()` | ~5095 |
| Focus Wallet points / weekend rewards | Focus Wallet + focus-wallet.js | 2173–2353 + EXTRACTED |
| Crash/heartbeat recovery on reopen | Heartbeat / Session Persistence | 2985–3065 |
| Tab switching (Today / Week / Reflect / Settings) | View Management | 3066–3083 |
| Quick-action preset buttons | Utility — Formatting & Quick Actions | 3084–3160 |
| Retro log modal (energy, time range, save, edit, delete) | Entry Logging & Editing | 3088–3521 |
| Timeline gap detection / overlap clipping | Timeline Helpers | 3706–3853 |
| Browse yesterday / past days | Date Picker & Navigation | 3547–3613 |
| Streak count / deep hours % / identity score | Statistics & Scoring | 3025–3124 |
| Custom activity colors | Activity Color Management | 3663–3705 |
| Today view full re-render | Today View — Rendering | 3923–4292 |
| Day bar (colored hour-by-hour bar) | Today View — Rendering | 3923–4292 |
| Status banner (deep today / time left / plan progress) | Today View — Rendering | 3923–4292 |
| Desktop right panel (plan progress, energy, week bars) | Today View — Rendering → `renderSidePanel()` | ~4468 |
| Desktop left panel (streak calendar) | Today View — Rendering → `renderLeftPanel()` | ~4417 |
| Hero task input / start-from-hero | Hero Prompt & Task Suggestions | 4777–4895 |
| Task suggestion dropdown (hero) | Hero Prompt & Task Suggestions | 4777–4895 |
| Retro modal suggestion dropdown | Retro Log Suggestions | 4886–4943 |
| Quick-retro bar (inline past-block logger) | Quick-Retro Bar | 4944–5162 |
| Task switch panel (mid-block) | Task Switching Panel | 5023–5092 |
| "Log same as last" CTA / sleep pill shortcut | Quick-Log Special Shortcuts | 5162–5266 |
| Away mode (Sleep, Eat, Walk…) | Away & Status Management | 5267–5415 |
| Learning Plans manual/create/edit/import | HTML — Learning Plans View + learning-plan-ui.js + learning-plan-import.js | 536–613 + EXTRACTED |
| Learning Plans Next Action / How this works guide | learning-plan-next-action.js + learning-plan-ui.js | EXTRACTED |
| Capability/Career profile, evidence, momentum, stalls, next action | HTML — Capability / Career View + capability-career-*.js | EXTRACTED |
| Week view (energy split, top activities, table) | Week View | 5427–6009 |
| Month overview | Week View → `renderMonthOverview()` | ~5490 |
| Sleep reminder / sleep entry logging | Sleep Tracking | 6083–6211 |
| Yesterday's waste traps / day review modal | Day Review Modal | ~6090–6480 |
| Approximate life activity (duration without placement) | Coarse Life Evidence V1 (Phase 6H) + `coarse-life-evidence-*.js` | EXTRACTED |
| Daily preparation | Plan Tomorrow overlay (`plan-tomorrow-ui.js`) | EXTRACTED |
| Plan-vs-actual in the review | `renderReviewPlanVsActual()` | Day Review Modal |
| Plan chips inside the ping modal | Ping & Quick-Log → `renderQuickLogPlan()` | ~2160 |
| Honest summary card (Reflect tab) | Reflect View | 6465–7085 |
| Week comparison (this vs last week) | Reflect View → `renderWeekComparison()` | 6805 |
| 60-day streak calendar | Reflect View → `renderStreakCalendar()` | ~6700 |
| Focus heatmap (hour × day grid) | Reflect View → `renderFocusHeatmap()` | ~6750 |
| Daily reflection cards | Reflect View → `renderDailyReflections()` | ~6928 |
| Weekly review form (wins, waste, change) | Reflect View → `saveWeeklyReview()` | ~6982 |
| Recurring schedule templates | Day Templates | ~6729 |
| Settings form (timezone, interval, presets…) | Settings View | 6010–6092 |
| Toast notifications | Overlay, Toast & Modal Utilities | 7106–7181 |
| Data Doctor / CSV export / clear data / Life Ledger snapshot export | Export & Data Management | ~7123 |
| PWA install banner / Service Worker setup | PWA Installation | 7202–7228 |
| Voice logging | Voice Input | 7229–7270 |
| Push notifications (Capacitor) | Native Notifications (Capacitor) | 7347–7495 |
| `chronasense://` deep links | URL Scheme / Deep Link Handler | 7496–7546 |
| SW ping scheduling | Service Worker Ping Scheduler | 7547–7587 |
| Onboarding flow | Onboarding | 7588–7726 |
| Android app-usage auto-logging | Phone Usage Tracking (Android) | 7727–7895 |
| Pomodoro timer / session control | focus-mode.js | EXTRACTED |
| Focus Wallet scoring rules | focus-wallet.js | EXTRACTED |
| Lo-fi music / playlist | focus-mode.js | EXTRACTED |
| Focus mode blocker overlay | focus-mode.js | EXTRACTED |
| Persistence / Firebase sync | storage.js | EXTRACTED |
| Weekly insight computation | insights.js | EXTRACTED |
| Color tokens / dark theme variables | CSS — Base & Layout | 1–46 |
| Desktop side panel layout / breakpoint | CSS — Desktop Panels | 985–1014 |

## Daily Operating Loop V1 (Phase 6)

`daily-routines-model.js` derives stable routine/date intentions, time-aware states, completion matching, streak and score. `daily-routines-repository.js` validates local `ta3-daily-routines-v1` state. `daily-routines-ui.js` renders `daily-routines`, edits via `daily-routine-dialog`, reads Learning/Ledger sources, and bridges scheduled Focus start/full completion. `daily-routines.css` supplies scoped styling and compact landscape rules. `getDailyRoutineAppContext()` exposes read context from Today; Focus uses optional `onDailyRoutineFocusStarted` / `onDailyRoutineFocusCompleted` hooks. Runtime mirrors are managed by the existing mirror script. See [Phase 6](docs/DAILY_OPERATING_LOOP_V1.md).

## Plan Tomorrow V1 (Phase 6B)

`plan-tomorrow-model.js` owns zoned target-date calculation, validated preparation metadata,
commutative/associative item and preparation merge using per-mutation writer provenance plus canonical
fallback ordering, readiness, planning consistency, and neutral
actual-status classification. `plan-tomorrow-ui.js` owns the standalone normal/rescue preparation
overlay, live routine preview, Learning likely-next text, and date skip/unskip. The classic Today
script exposes `getPlanTomorrowAppContext()` and one `confirmPreparedDatePlan()` local-first mutation
used by the canonical Plan Tomorrow overlay. Review saves independently. `storage.js:syncPlans()` transactionally merges each date node in
Firebase and persists the committed canonical snapshot locally; sync-result wording follows that
resolved transaction result. Routine snapshots are identity/audit references only; execution always
regenerates live occurrences. Runtime mirrors are managed by the existing mirror script.


## Guided Measurement Loop V1 (Phase 6C)

`todayGuidedAction()` owns Today’s deterministic execution cascade: remote/local execution,
due routines, unfinished priorities, anytime routines, then ordinary work. `focusTodayAction()`
hands the selected label to Focus; scheduled Learning/Focus uses the existing routine controls
and source linkage. `getTodayRoutineAction()` projects eligible occurrence model state;
`startTodayRoutineAction()` revalidates through the shared routine action handler. Definitions live in the
`routine-manager` dialog; occurrences retain completion, skip, and correction actions on Today.

`renderTodayPlan()` calls the existing plan/preparation readers and displays Priorities;
the former Morning Startup ceremony/presets and duplicate Review plan picker are removed.
`renderReviewTomorrowStatus()` / `prepareTomorrowFromReview()` link to Plan Tomorrow.
`closePreparation()` returns to a preserved Review draft when opened from Review.
`saveReview()` never writes preparation; `renderReviewPlanVsActual()` also displays unplanned
tracked activity from existing date-window entries. No capability inference is applied.

`checkReviewPrompt()` only refreshes passive CTAs. `checkSleepReminder()` only updates the
Today sleep CTA; `checkSleepSetup()` is a Settings action. Learning Done/Continue returns
to Today after the existing semantic and Ledger writes. Focus logging stays factual and
no longer prompts generic work to become Learning work. No data contracts or HUD controls change.
Tests: `tests/guided-measurement-loop.spec.js` plus existing plan, routine, Learning, Focus,
recovery, and smoke suites. Runtime mirrors remain managed by `scripts/runtime-mirror.mjs`.


## Today Surface Simplification V1 (Phase 6D)

`initializeTodaySurfaces()` mounts the existing activity hero inside `up-next` and moves
retrospective controls into `log-time-details`, timeline/corrections into `timeline-details`,
and passive buddy information into `accountability-details`. `todayGuidedAction()` remains
the execution authority. `renderTodayActionStrip()` chooses the existing state controls
within that single shell; a presentation observer keeps it current after timer UI changes.

`renderTodayPlan()` retains all plan operations behind intentional Edit. Daily routines
show two relevant compact rows and an expandable full list. `routineAction()` derives
eligible Now/Anytime actions from the existing model; `performRoutineAction()` is the shared
identity-checked path for both Up Next and routine controls, independent of rendered cards.

`renderNeedsYou()` combines the configured sleep reminder, ambiguous routine evidence, and
routine source/write errors. (As of Phase 6J the generic timeline-gap item is gone —
`renderGapRecoveryInbox()` only hides `#gap-recovery`.) Empty attention is hidden. Review save
and sleep resolution refresh attention immediately. `renderTodayHealth()` also projects the
existing deep/waste semantics into the quiet `so-far-summary`.

The legacy Details preference API remains, without revealing unrelated default surfaces.
Primary navigation, timer/Focus internals, repositories, and measurement contracts are unchanged.
Tests: `tests/today-simplification.spec.js` and affected guided-loop, routine, priority,
preparation, Focus recovery, Learning, smoke, and install-interruption suites.


## Review Simplification V1 (Phase 6E)

`openReview(dateKey, fullAnalysis)` initializes the existing Review record into two default
optional inputs: feeling (`renderReviewFeeling`) and win. `renderReviewCloseoutSummary`
uses the existing date-window union duration helper for recorded time and the unchanged
closeout Plan population for done-or-worked-on counts. The former Reality Score and its
verdict are removed from active Review; no score replaces them.

`rv-optional-details` holds waste, avoid, and editable existing legacy tomorrow text.
`rv-full-analysis` holds metric tiles, `renderReviewAttention` (analytics and caveat only),
unchanged plan-v-actual/unplanned rows, and raw unlogged intervals. `refreshReviewAnalysis`
refreshes those factual surfaces without initializing the reflection inputs. Today So Far
Details opens Review with analysis expanded. Timeline remains the existing Today destination.

`openReviewFirstGap` sets a bounded in-memory return flag after dismissing Review. Closing
that retro editor through `closeModal` refreshes evidence and reopens the same Review DOM;
unsaved fields and subjective state remain intact. Plan Tomorrow retains its existing DOM
return behavior. Ordinary Close/backdrop is no-save dismissal; reopening starts from saved
values. No reload-persistent draft is introduced. Historical preparation retains tomorrow
relative to now, with its actual target date stated in the link.

`saveReview` retains unknown existing record properties and untouched multiline legacy
text. Date-wide `unloggedOk`, nullable `focusRating`, `_savedAt`, local persistence, Firebase
review update, and dependent refresh contracts remain in place. Tests:
`tests/review-simplification.spec.js` and affected plan/guided-loop/preparation suites.


## Coarse Life Evidence V1 (Phase 6H)

The first storage/capture implementation of the [Evidence Contract](contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md)'s
"duration without placement" positive evidence form — a day-scoped ESTIMATED activity duration
with no start/end time (e.g. "Cooking / eating — about 1h 20m today").

`coarse-life-evidence-model.js` (pure, no storage/DOM) — record shape, deterministic
`(date, normalized label)` identity via `coarseEvidenceId()`, validation
(`validateCoarseEvidenceRecord()` rejects malformed duration, empty label, and any
`tsStart`/`tsEnd`/`start`/`end` placement field), and the day read model
`getCoarseEvidenceForDate(records, date)` (§27 of the milestone spec — the one function 6I's
Review reconciliation is meant to reuse without redesigning storage).
`coarse-life-evidence-repository.js` — local-only versioned repository
(`ta3-coarse-life-evidence-v1`), following the same local-storage-envelope pattern as
`daily-routines-repository.js` / `capability-career-repository.js`. `save()` is a
deterministic replace-not-append upsert: the same identity saved again — unchanged, or with a
different duration — updates that one record, never an additive duplicate; a label-changing
edit (`previousId`) merges into the new identity and removes the stale row.
`coarse-life-evidence-ui.js` (module script) — the reusable capture/edit modal
(`#coarse-evidence-overlay`, hours+minutes input, free-text activity label with a small
suggested-label datalist) and the read-only list mounted inside Review's existing
`#rv-optional-details` (`#rv-coarse-evidence`, rendered by `renderCoarseEvidenceList()`, called
from `openReview()`) — the one small, optional Review access point this milestone adds. Never
renders a timeline block; shows "~`X` · Approx." separately from recorded intervals.

Deliberately NOT touched: `entries[]`/ordinary interval storage, the timeline/gap engine
(`computeGaps`), `insights.js`, `attention-signals.js`, `focus-wallet.js`,
`evidence-interpretation.js`, Life Ledger (`life-ledger-core.js` et al. — projection deferred,
documented in the contract), Firebase sync, CSV/Life Ledger export, the generic Today gap
prompt. Tests: `coarse-life-evidence.test.js` (model + repository, `node:test`),
`tests/coarse-life-evidence.spec.js` (7 Playwright end-to-end cases). Runtime mirror updated
via `scripts/runtime-mirror.mjs --write`.


## Coarse Life Evidence Durability V1

Closes the pre-dogfood durability gate 6H/6I/J left open: coarse life evidence was local-only
(`ta3-coarse-life-evidence-v1`), so another browser/device never saw it and clearing browser
storage destroyed it. This adds an account-scoped durable remote copy, reusing the SAME
record-level `updatedAt`-last-write-wins + tombstone pattern `storage.js` already runs live for
`entries`/`reviews`/`plans` (`resolveEntrySync`, `syncEntries()`, `saveReview()`) — not a new
sync architecture. No sharing, no export/import, no new daily user action, no Life Ledger
projection. Local storage stays the fast/offline cache and immediate source of truth.

`coarse-life-evidence-model.js` adds `resolveCoarseEvidenceSync(local, remote, nowTs)` (pure) —
the deterministic conflict rule: last-write-wins by `updatedAt`, except a local tombstone
(`deleted: true`) can never be resurrected by a merely-newer non-deleted remote value unless
that value carries an explicit `undoRestoredAt` marker newer than the tombstone (mirrors
`resolveEntrySync`'s identical guard for `entries[]`). Also adds
`COARSE_LIFE_EVIDENCE_REMOTE_PATH = 'coarseLifeEvidence'` and tolerates the optional
`deleted`/`undoRestoredAt` sync markers in `validateCoarseEvidenceRecord()` (rejecting malformed
values rather than silently accepting them).

`coarse-life-evidence-repository.js`: `remove()` now tombstones (`deleted: true`, `updatedAt`
bumped) instead of erasing the row — a physical delete would let a stale remote/device echo
resurrect it once a remote copy exists. Ordinary reads (`list()`, `listForDate()`, `get()`)
filter tombstones out — to the app, a removed activity still simply does not exist. `getRaw(id)`
and `listAllRaw()` are sync-only accessors that see tombstones. `save()`'s rename/date-move
collision guard now treats a tombstoned identity as free (a plain Add or a rename may land on
it), and a rename tombstones the OLD identity's row instead of deleting it outright, so a
durable remote copy of the old id learns the rename instead of orphaning it. New
`mergeRemoteSnapshot(remoteRecordsById, nowTs)` merges a remote snapshot in record-by-record via
`resolveCoarseEvidenceSync` — never a collection replace, so a local-only or remote-only record
is never dropped; a malformed remote entry is rejected (not thrown) without touching valid local
data.

`coarse-life-evidence-sync.js` (new module) — `createCoarseEvidenceSyncBridge(deps)`, dependency
injected and unit-testable against an in-memory fake Firebase room ref (no real network/project
required). `attach()` subscribes to `rooms/<roomCode>/coarseLifeEvidence` (same private
per-user room `entries`/`reviews` already use — `firebase.rules.json`'s existing
`rooms/$roomId` wildcard rule already covers this child path; no rules change). On the first
snapshot after `attach()`, it merges remote into local, then does one bootstrap
`pushAllLocal()` — this is what makes a pre-durability install's existing local records durable
automatically, no user action, no "export/import". After that, `save()`/`remove()` in
`coarse-life-evidence-ui.js` push just the one changed record (and, on a rename, the
old-identity tombstone too) immediately and best-effort (never blocks the UI, never throws on
failure — offline just means "saved locally, syncs later," identical to `saveReview()`).
`detach()` unsubscribes (wired to sign-out and `teardownRoomListeners()`).

Wiring: `storage.js` exposes a one-line `globalThis.getChronaSenseRoomRef = () => fbRoomRef`
accessor (this module is an ES module and cannot see that classic script's top-level `let
fbRoomRef` otherwise — mirrors the existing reverse-direction bridge,
`globalThis.PlanTomorrowModel`), and calls `CoarseLifeEvidenceSync.attach()`/`.detach()` at the
same points it manages every other room listener (`startSync()`, sign-out,
`teardownRoomListeners()`). `coarse-life-evidence-ui.js` exports
`refreshCoarseEvidenceListIfMounted()`, called by the sync bridge's `onRemoteChange` so an open
Review reflects another device's edit; it is a no-op whenever Review isn't open.

Deliberately NOT built: sharing/Wife-Shared (separate private room path from any future shared
state), export/import (redundant with real sync), Life Ledger projection, a sync-status widget,
a "Sync now" action, or any change to Review/Today/Plan Tomorrow UI. Tests:
`coarse-life-evidence.test.js` (extended — `resolveCoarseEvidenceSync`, tombstone/rekey
semantics, `mergeRemoteSnapshot` bootstrap/union/idempotence/malformed-input cases, `node:test`),
`coarse-life-evidence-sync.test.js` (new — bridge lifecycle, offline safety, a two-client chaos
simulation covering concurrent creates/edits, and the key resurrection test: a client that goes
offline before a delete and reconnects later must not resurrect it). `tests/coarse-life-evidence.spec.js`'s
two `remove()` assertions updated for the tombstone contract (still asserts "gone" from every
ordinary read; the raw envelope now retains one tombstoned row instead of zero). Runtime mirror
updated via `scripts/runtime-mirror.mjs --write`.


## Review Reconciliation + Today Gap Replacement V1 (Phase 6I/J)

`renderReviewUnloggedDecision()` (still on `#rv-unlogged-decision`, still called from
`refreshReviewAnalysis()`) is the whole-day reconciliation prompt. It no longer hides when
`unloggedMin < 30`: it renders "Anything important missing?" with helper text on a **calm
neutral surface** (`.rv-gap-check`, retoned off the old amber alarm). One primary exit —
**Looks about right** (`markReviewReconciliationOk()`, `.btn.primary`); **Add broad activity**
(`openCoarseEvidenceEditor(dateKey)` — the 6H editor) and **Leave unknown**
(`markReviewUnloggedIntentional()` — also sets legacy `_reviewUnloggedOk`) as equal ghost
buttons; **Log time** (`openReviewFirstGap()`, only when a >=30m diagnostic gap exists) as a
small demoted `.rv-gap-link` text link. Once `_reviewReconciliation` is set it collapses to
one quiet line — `✓ Looks about right` / `✓ Left unknown` — with two small links,
**Add activity** and **Change** (`resetReviewReconciliation()`); no box, no sentence, no
primary button (§4 of the day-to-day UX pass).

State: `_reviewReconciliation` (`null` | `'reviewed_ok'` | `'left_unknown'`), loaded in
`openReview()` from `reviews[k].reconciliation`, falling back to `'left_unknown'` for a
pre-6I record that only has `unloggedOk: true`. `saveReview()` persists
`reconciliation: _reviewReconciliation || null` through the existing durable Review path;
`unloggedOk` keeps its exact prior meaning and `unloggedMin >= 30` save gate. Reconciliation
state is review-workflow only — never read by analytics.

`renderGapRecoveryInbox()` now only hides `#gap-recovery` — the generic Today "first gap
>= 30m → Needs You" interruption is removed (Phase 6J). `GAP_RECOVERY_OPTIONS`,
`currentGapRecoveryRange()`, `fillGapRecovery()`, `openGapRecoveryOther()`,
`logGapRecoveryActivity()` were removed as orphans. `getGapRecoveryCandidate()` stays as a
pure diagnostic (no production UI consumer). `computeGaps()` / `getCloseoutGaps()` and every
raw-gap surface (Review factual summary, Full analysis "Unlogged intervals", Week-view
unlogged bar) are unchanged. `renderCloseoutCta()` dropped its "Fill or mark missing time"
sub-copy branch. Concrete Needs You signals (sleep, routine due/error, Focus reload recovery)
are untouched.

**Day-to-day UX correction pass:** the `#th-unlogged` "Xh Ym unlogged" Today Health stat was
removed (`computeTodayHealth` no longer computes `unloggedMin`; element + `.warn` CSS gone).
The four generic meal/chore check-ins (`ROUTINE_PROMPTS` + `getRoutinePromptCandidate` /
`routinePromptWindow` / `routinePromptAlreadyLogged` / `getDismissedRoutinePrompts` /
`markRoutinePromptDismissed` / `routinePromptStorageKey` / `quickLogRoutinePrompt` /
`dismissRoutinePrompt`) were deleted; `renderRoutinePrompt()` reduced to "hide
`#routine-prompt`"; the `.routine-prompt`/`.routine-chip`/… CSS block removed. The passive
**Daily basics** quick-log grid (`COMMON_LOG_OPTIONS` / `quickLogCommon` / `logCommonActivity`)
and explicit user routines are untouched. `renderCloseoutCta()` copy: "name the leak" →
"then prepare tomorrow". Nav tab + `#view-reflect` page title: "Reflect" → "Trends" (labels
only; `showView('reflect')`, view id, function names unchanged).

Tests: `tests/review-reconciliation.spec.js` (24 Playwright cases); updated
`tests/smoke.spec.js`, `tests/today-simplification.spec.js`, `tests/plan.spec.js`,
`tests/review-simplification.spec.js`. Runtime mirror updated via
`scripts/runtime-mirror.mjs --write`.
