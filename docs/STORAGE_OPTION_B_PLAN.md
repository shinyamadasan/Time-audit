# TASK-055: many years of history on one device (plan, refreshed 2026-12-25)

Status: **plan only. Nothing here may be built before the owner says yes.** Red zone: accounting record, crash recovery.
Gate of every task below: `approved`, held for the owner. One page in plain words: `docs/STORAGE_PLAN_OWNER_PAGE.md`.

This replaces the plan of 2026-11-27 (`git show 4ffc581:docs/STORAGE_OPTION_B_PLAN.md`). Section 2 says what of it still holds.

Labels: **M** = measured for this plan, **D** = measured in the diagnosis or a review, **C** = calculated, **E** = estimate.
"Entries" are made-up entries: short names (420 characters), or a mix (half short, a quarter browser, a quarter long with a note; 495 characters). Sizes are the server form.
Evidence, scripts and raw output: `D:/ChronaSenseQualificationEvidence/20261225-task055-plan/`.

## 1. Recommendation

**The mix.** Settled history moves to IndexedDB. Presses, waiting changes and the running timer stay in local storage. It is reached in steps, and the first step stores each entry once in local storage (the old B2).

- **Why the mix:** it removes the entry limit. A new device loaded 40,000 mixed entries, and the record in local storage was 2,650 characters (M).
- **Why B2 first:** it needs no new store and buys time before the first deadline. It is not thrown away: it is the form the mix uses whenever IndexedDB has no copy yet or does not work.
- **Why not stop at B2:** it is full again between June 2027 and January 2028 (E), and Stop gets slower with every entry.
- **Why not everything in IndexedDB:** the app reads its record synchronously (about 50 `snapshot()` lines in `index.html`, `storage.js` and `focus-mode.js`). All would have to wait for an answer that may never come, also before a Start or Stop. The mix gives the same capacity without that.

**Storage alone does not make Stop fast.** Three separate causes were found (section 4). Two of them need their own small tasks.

## 2. What still holds from November

| November | Now |
|---|---|
| Entries are kept in several copies; server form is the truth, the view is derived | Holds |
| B1: stop writing the spare copy `ta3-entries` | Adds no entries (it is already removed when storage is full). Folded into task 055-3; it saves one large write per change |
| B2: one copy, view derived, reader release before writer release | Holds. New: the new form gets record version 2 (section 6) |
| B3: first download without a second copy | Done by TASK-120 (DECISIONS #79), once it is on `main` |
| B4: bound `droppedIds` / `droppedEventKeys` | Needed later (section 5) |
| C: IndexedDB only at about 7,500 entries | **Changed.** It is the goal, and it is due in spring 2027 |
| Headroom of 400 day-equivalents for B1+B2 | **Replaced** by section 5. It assumed 9 entries a day and did not keep room for presses |

## 3. The options compared

Builds: the reviewed branches of TASK-115 and TASK-120 merged in a throwaway copy, then changed there. Synthetic data, database emulator with the real rules, Chromium.
In every run that reached the final comparison (3,000 to 11,500 entries), all entries on the device equalled the server and each session arrived once (M). The 20,000 and 40,000 entry runs, the phone runs and the runs of today's form at 3,000 and 4,800 were timed only. "Full" means the record may not grow, because 200,000 characters stay free for presses.

| | Today, with TASK-120 | B2: one copy, local storage | Everything in IndexedDB | **Mix** |
|---|---|---|---|---|
| Fits, mixed entries, with 600,000 characters of other data (C) | 4,560 | 8,970 | no entry limit in practice | no entry limit in practice; 40,000 loaded (M) |
| Fits, short entries, nothing else stored (C) | 6,060 | 11,870; 11,500 loaded (M) | same | same |
| New device or device in use | same limits, since TASK-120 | same | same | same |
| Record at 3,000 mixed entries (M) | 2,921,615 | 1,488,370 | not built | 2,650, plus about 24,000 per session until history is archived |
| Stop, PC, 3,000 entries, until confirmed (M) | 4.0 s | 2.3 to 3.0 s | not built | 1.9 to 2.4 s; **0.8 to 1.4 s** with 055-6 |
| Stop, PC, 9,000 entries (M, one run) | does not fit | 8.2 s | not built | 6.5 s; **2.9 s** with 055-6 |
| Reopen, PC, until entries are there (M) | 1.3 to 1.5 s (with the 055-1 look-ups) | 1.1 to 1.9 s | not built | 0.9 to 2.2 s. No proven difference |
| Risk to logged time | known limits of #79 | low to medium: one write, one store | high: every press waits for a second store | medium: two stores must agree (section 6) |
| Size of the change (E) | - | small: load, save, tests | large: all readers and the start order | medium: load, save, one start step, one new module |
| Way back | - | to the reader release | needs a rewrite of the record first | to its reader release |

Limits of these numbers:
- Other work kept the PC 50 to 100 % busy. Trust the comparison, not the seconds. 3,000 entries: B2 and the mix 3 runs of 2 presses, today 1 run of 2 presses. Other sizes: 1 press.
- The B2, mix and 055-6 figures include the two look-up fixes of task 055-1 (one of the three runs only the first of them).
- The mix trial used one block of history in IndexedDB. Writing and reading it back took 0.1 s at 9,000 entries, 0.5 s at 40,000 (M).

## 4. Why Stop is slow: the known explanation is only partly right

"The whole record is rewritten" is true, but writing is the small part. One Stop at 2,500 entries, 4.5 s of page work on the PC (M, one profile):

| Share | What |
|---|---|
| about 1.0 s | copying the whole history in memory, again and again (`clone`, `cloneUndoValue`) |
| about 0.5 s | reading and parsing the record |
| about 0.3 s | comparing whole histories |
| about 0.2 s at 2,500, **growing with the square** | two look-ups that search all entries for each entry (`buildAccountingInput`, and `project` in the coordinator setup, index.html) |
| about 0.1 s | writing the record |

1. **The two look-ups** decide everything at large sizes. One copy in local storage with 11,500 entries: Stop took 28.7 s with an 18 s freeze. In another trial with 10,000 entries, fixing one of them took Stop from 13.2 to 3.5 s. Today at 4,800 entries, both fixes: 7.2 to 4.8 s (M, one run each). Without this fix more capacity is useless.
2. **The copying** needs unchanged entries to be shared instead of copied (055-6).
3. **Every Start and every Stop downloads the complete room four times** (M). At 3,000 mixed entries that is about 6 million characters, over 5 s at 9 Mbit/s if not compressed (C).
   On the slowed phone profile no option made Stop clearly faster: 20 to 25 s for all four, one run each, four runs at once. Compare only within that row; TASK-115 measured 11 s on a calmer PC. Task 055-8 is about this.

## 5. When each step must be live

Assumptions (E): 3,000 to 3,350 entries today, 15 to 25 new ones a day (diagnosis), 600,000 characters of other data. The owner's real count was not looked at.

| Device reaches the line | Mixed entries, 973 characters for two copies | Larger entries, 1,151 (November's test data) |
|---|---|---|
| Today's form, with TASK-120 | **Feb 11** to Apr 8, 2027 | **Jan 14** to Feb 20, 2027 |
| One copy (after 055-3) | Aug 6, 2027 to Jan 27, 2028 | **Jun 15** to Oct 31, 2027 |

These dates are a little earlier than the diagnosis, because TASK-120 keeps 200,000 characters free. At the line nothing is lost, provided TASK-120 is live: presses wait on the device and are not sent.

| Release | Target | Latest | Margin |
|---|---|---|---|
| TASK-115, then TASK-120 | Jan 8 | Jan 13 | 1 day before the worst case |
| R1: reader for one copy, look-ups | Jan 15 | Jan 24 | 7 days of use before R3 |
| R2: safety copy of presses | Jan 20 | - | no size deadline |
| R3: one copy | Jan 25 | **Feb 1, 2027** | 10 days before Feb 11. In the worst case (Jan 14) the device waits for up to 18 days without loss |
| R4: reader for IndexedDB history | Mar 31 | Apr 30 | 14 days of use before R5 |
| R5: history in IndexedDB | Apr 20 | **May 15, 2027** | 31 days before Jun 15 |
| R6: shared records | May 31 | - | speed only |
| R7: leftovers | end of 2027 | mid-2028 | see below |

**After R5 local storage still grows** (E): about 1.3 million characters a year of `droppedIds`/`droppedEventKeys` (3,500 a day, Decision 47) and about 0.8 million of plans, thoughts and reviews. It would be full again after about 2 years. R7 takes the first part away and gives about 5 years. The other data then needs its own plan.

## 6. Design

**Form 1 (R3), record version 2, still in local storage.** `committed.value.entries` is not stored. It is derived from `physicalEntries` with one fixed order. If the derived view does not equal the original entry by entry, the old complete form is written instead. The spare copy is no longer written.

**Form 2 (R5).** `physicalEntries` becomes: the id and checksum of a base, the records changed since, and the removed keys. The base is one immutable block in its own IndexedDB database, per account.
- **Only what the server confirmed goes into a base.** Waiting changes, presses, the queue and the timer never do.
- **Order of writes:** write the base, read it back in a new transaction, compare the text, then write the record that names it, then read that back.
- **A new device writes the base before the first record.** In the other order 20,000 entries did not load, because they had to fit in local storage once (M).
- **A new base** when more than 500 records changed, at most once a day.
- **Old bases stay** until a newer one has been named by the record at two later browser starts and for 7 days. Reason: after a killed browser, local storage can return to an older state (below).
- **Start:** the base is read after the sign-in answer and before the account is bound (`onAuthStateChanged`, storage.js). The heartbeat check (Hard Rule 6) and the order timer first, then `renderToday()` (Hard Rule 8) stay. At most 2 seconds; then the app goes on without the base.
- **Without a usable base** the app must not pause. It shows the timer, takes Start and Stop, says that history is loading, saves no record that lacks history, and builds a new base from the next server read.
  - In a trial that simply threw an error, logging stopped (M). With a better trial the device healed itself online and the next session arrived once (M). Offline, that trial still refused Start (M), so this part must be built and tested, not assumed.
- **Another tab** that names a base this tab does not have: the tab loads it under the account lock. Until then it behaves as without a base.

**Old versions beside new ones (M).** A version before R1 opens the new record, says "Stored time on this device could not be confirmed. Its original data is retained; logging is paused", refuses Start, and does not change the record. The new version then continues normally. With record version 2 this is clean; with version 1 the old page also threw errors. So version 2.

**Safety copy of presses (R2).** Found on the way, already true today. When the browser process is killed, Chromium loses recent local storage writes:

| Killed after the last of 8 presses, 2 s apart (M) | Found again in local storage | In IndexedDB |
|---|---|---|
| Small record, 2 to 22 s | 3 of 8 in 4 of 5 runs, 8 of 8 in one | 8 of 8 |
| Small record, 42 s | 3 of 8 (1 run) | 8 of 8 |
| Small record, 60 s and more | 8 of 8 (5 runs) | 8 of 8 |
| Record of 2.5 million characters, 2 to 182 s | 3 of 8 in 7 runs, 0 of 8 in one | 8 of 8 |

- Some IndexedDB reads failed because old browser processes were still ending. Every read that worked found all 8. The first round of this test, with an incomplete kill, is not counted.
- This is a killed browser process in the test browser, not a reload or a closed tab. Real Chrome and Android were not tested. A press already on the server is safe.
- The safety copy stores each press also in IndexedDB. At the next start a press missing from the record is put back **with the same id**, so the server can recognise it.
- A smaller record also shortens this window, which is one more reason for the mix.

**Browser facts from the documentation:**
- Eviction removes all data of a site at once, so IndexedDB is not at more risk than local storage. Chromium allows a site up to 60 % of the disk. Asking for lasting storage shows a question in Firefox, none in Chrome, Edge and Safari. Safari may delete data after 7 days of browser use without a visit. Private windows usually delete everything at the end. ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria))
- Bases are written with `durability: 'strict'`; Chrome's default is weaker since version 121. ([Chrome](https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed))

**Unchanged:** entry format, sync format, database rules, and the extension (it has its own storage and sends to the server).

## 7. Failure and proof plan

After every case: the same entries by content, the same waiting changes, nothing sent twice, no false recovery question, and a complete verified copy at every moment (server, base or record).

| Case | What must happen | Release |
|---|---|---|
| Crash before and after every single write (page and whole browser) | Old or new state, both complete. A walk over all write points, as in the TASK-120 review | R2, R3, R5 |
| Local storage back at an older state after a kill | The older base is still there; missing presses come from the safety copy | R2, R5 |
| Two tabs, same and different versions; both write a new base | One record wins under the lock; the losing base stays unused and is removed later | R3, R5 |
| Version before R1 beside R3 or R5 | It pauses and says so; record unchanged | R3, R5 |
| Back to the previous release after new entries, waiting presses, Undo, Break, Focus | Everything there, each sent once | all |
| Account A to B and back, also during a base write | Nothing crosses accounts | R2, R4, R5 |
| Offline for days, also across an update | Start and Stop kept, sent once later | all |
| IndexedDB missing, blocked, failing, full, returning a changed copy | Form 1 stays in use | R4, R5 |
| IndexedDB never answers | The app opens after 2 s and takes presses; no lock is held longer than 5 s | R2, R4, R5 |
| Base deleted by the browser, online and offline | Online: loaded again. Offline: timer works, history says it is missing | R4, R5 |
| Everything deleted, private window | As a new device today; a clear line about private windows is not added | R5 |
| Storage full in both stores | Behaviour of #79 | R3, R5 |
| Android app on a real phone: app swiped away, low memory, update from the old app | As above | R2, R3, R5 |
| Extension writes while the app has a base | Entry arrives once, numeric keys kept | R3, R5 |

Fixtures: records written by today's `main`, by TASK-120 and by each release; browser keys, equal start times, deleted entries, an upgraded device with an old spare copy, 3,000 / 9,000 / 20,000 entries.

**The way back**

| From | To | Result |
|---|---|---|
| R1, R2 | any earlier version that can read today's record | safe, record format unchanged; the safety copy is ignored |
| R3 | R1 or R2 | safe |
| R3 | before R1 | that version pauses and loses nothing. Not allowed as a rollback |
| R5 | R4 | safe |
| R5 | R3 | not allowed: R3 cannot read a base |

An off switch in R3 and R5 writes the previous form again if it fits. If it does not fit, the current form stays.

## 8. Build tasks (drafts, not in TASKS.md)

All: source BQ-055 after the owner's yes; independent review by the other Claude account; `npm test`, SMOKETEST.md, DECISIONS entry, CODEMAP, pins, `www/` mirror, CI 16/16; gate `approved`, held. No change to entries, rules or sync. Failing test first.

**055-1 (R1). Read the one-copy record; two look-ups by index.** After TASK-115 and TASK-120. Files: accounting-command.js (load, save, validate), index.html (`buildAccountingInput`, `project`).
- [ ] Reads versions 1 and 2; writes exactly today's bytes (compared over the accounting suite).
- [ ] A version 2 record with a wrong checksum pauses and stays unchanged.
- [ ] Both look-ups give the same result as before for 1,000 random histories, with double ids.
- [ ] Stop at 4,800 mixed entries on the PC: at least 25 % faster than `main`, 7 interleaved runs. Separate commits.

**055-2 (R2). Safety copy of presses.** After R1. Files: new accounting-press-copy.js, accounting-command.js (capture, start).
- [ ] Browser process killed 1, 10 and 60 s after an offline Start, Stop, Break and Undo, record of 2.5 million characters: all present after the restart, each on the server once.
- [ ] A press that was already sent and is missing locally is not logged twice.
- [ ] The press itself is not delayed. Without IndexedDB everything works as today.
- [ ] A copy is deleted only when its change is settled in a record seen at a later browser start.

**055-3 (R3). Write one copy.** After R1 has been live for 7 days. Files: accounting-command.js (save), storage.js (spare copy).
- [ ] The record at 3,000 mixed entries is at most 55 % of today's; 8,500 mixed entries load on a new device with 600,000 characters of other data.
- [ ] If the view cannot be derived exactly, the complete form is written.
- [ ] The spare copy is removed only with the existing proof.
- [ ] Section 7, column R3. The off switch is tested.

**055-4 (R4). Read a base from IndexedDB.** After R3. Files: new accounting-entry-base.js, storage.js (sign-in), accounting-command.js (load).
- [ ] Reads form 2 and writes none.
- [ ] Start and Stop work online and offline with a missing, broken or silent IndexedDB, also with a running timer.
- [ ] The app is usable at most 2 s later when IndexedDB is silent, and at most 0.1 s later normally.
- [ ] Hard Rules 4 to 8 have regression tests.

**055-5 (R5). Settled history in IndexedDB.** After R4 has been live for 14 days. Files: accounting-entry-base.js, accounting-command.js (save, first download).
- [ ] 40,000 mixed entries load on a new device; the record stays below 1 million characters after 80 sessions.
- [ ] The archive of settled changes starts at a lower size (today only at 3 million characters, which a small record reaches late).
- [ ] Section 7, column R5, all green on two runs. Asks for lasting storage once, if the owner agrees.

**055-6 (R6). Share unchanged records.** After R5. Files: accounting-command.js, index.html (`cloneUndoValue` users), time-ack.js.
- [ ] Stop on the PC at 3,000 entries: at most half of R5's median, 7 interleaved runs.
- [ ] Shared records are frozen; a test proves that no code changes one.

**055-7 (R7). Leftovers.** Design first: move old `droppedIds`/`droppedEventKeys` to IndexedDB with a verified copy.
- [ ] Growth at most 500 characters a day in the mixed probe; a repeated old command is still recognised, also without IndexedDB.

**055-8 (not scheduled). Fewer complete downloads per press.** Needs its own design, because each command proves its result with a complete read. Purpose: a fast Stop on a phone.

**Separate releases:** R1, R3, R4 and R5 never share a release. R2 has its own. Reason: each writer needs its reader in use before it, and a fault must point to one change.

**With TASK-115 and TASK-120:** both first, in the order the TASK-120 review gives (115, then 120), after its must-fix. 055-1 builds on both. The room line of #79 stays and counts the new form. TASK-121 is independent. TASK-116 to 119 may go between releases, not inside them.

## 9. Open questions for the owner

1. **Build it in this order?** Recommended: yes, R1 to R5 now, R6 and R7 after them.
2. **No way back to very old versions after R3.** The app could return only to R1 or later. Recommended: yes, after R1 has run for 7 days.
3. **May the app ask the browser to protect its data (R5)?** Chrome, Edge and Safari do not show a question; Firefox does. Recommended: yes.
4. **How many entries does your account hold?** Only the number. It decides whether January or February is the real date. Recommended: tell us the number, no other data needed.

Settled here: capacity target (many years, 40,000 entries tested), fits on a new device (yes), old evidence of upgraded devices (stays where it is), `ta3-focus-redemptions` (unchanged), soak times (7 and 14 days).

## 10. Not verified

- A real phone, the Android app, normal Chrome or Edge, Safari, Firefox, the extension beside a base, real accounts.
- Two tabs, account switch, a silent IndexedDB, and a crash between base and record: planned in section 7, not tried.
- Everything in IndexedDB was not built; its row is a judgment from the code.
- The owner's number and size of entries. All dates depend on them.
