# TASK-055: many years of history on one device (plan, round 2, 2026-12-25)

Status: **plan only. Nothing here may be built before the owner says yes.** Red zone: accounting record, crash recovery.
Gate of every task below: `approved`, held for the owner. One page in plain words: `docs/STORAGE_PLAN_OWNER_PAGE.md`.

This replaces the plan of 2026-11-27 (`git show 4ffc581:docs/STORAGE_OPTION_B_PLAN.md`). Section 2 says what of it still holds.

Labels: **M** = measured for this plan, **D** = measured in the diagnosis or a review, **C** = calculated, **E** = estimate.
"Entries" are made-up entries: short names (420 characters), or a mix (half short, a quarter browser, a quarter long with a note; 495 characters). Sizes are the server form.
Evidence, scripts and raw output: `D:/ChronaSenseQualificationEvidence/20261225-task055-plan/`. Review, replays and model: `.../20261225-task055-plan-review/`.

## 1. Recommendation

**The mix.** Settled history moves to IndexedDB. Presses, waiting changes and the running timer stay in local storage. It is reached in steps, and the first step stores each entry once in local storage (the old B2).

- **Why the mix:** it removes the entry limit. A new device loaded 40,000 mixed entries, and the record in local storage was 2,650 characters (M).
- **Why B2 first:** it needs no new store and buys time before the first deadline. It is not thrown away: it is the form the mix uses whenever IndexedDB has no copy yet or does not work.
- **Why not stop at B2:** it is full again between June 2027 and January 2028 (E), and Stop gets slower with every entry.
- **Why not everything in IndexedDB:** the app reads its record synchronously (about 50 `snapshot()` lines in `index.html`, `storage.js` and `focus-mode.js`). All would have to wait for an answer that may never come, also before a Start or Stop. The mix gives the same capacity without that.

**Storage alone does not make Stop fast.** Three separate causes were found (section 4). One is fixed in 055-1; the other two are separate speed work, outside this plan.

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
| Stop, PC, 3,000 entries, until confirmed (M) | 4.0 s | 2.3 to 3.0 s | not built | 1.9 to 2.4 s; 0.8 to 1.4 s if unchanged records are also shared |
| Stop, PC, 9,000 entries (M, one run) | does not fit | 8.2 s | not built | 6.5 s; 2.9 s if also shared |
| Reopen, PC, until entries are there (M) | 1.3 to 1.5 s (with the 055-1 look-ups) | 1.1 to 1.9 s | not built | 0.9 to 2.2 s. No proven difference |
| Risk to logged time | known limits of #79 | low to medium: one write, one store | high: every press waits for a second store | medium: two stores must agree (section 6) |
| Size of the change (E) | - | small: load, save, tests | large: all readers and the start order | medium: load, save, one start step, one new module |
| Way back | - | to its reader release, any size | needs a rewrite of the record first | to its reader release |

Limits of these numbers:
- Other work kept the PC 50 to 100 % busy. Trust the comparison, not the seconds. 3,000 entries: B2 and the mix 3 runs of 2 presses, today 1 run of 2 presses. Other sizes: 1 press.
- The B2, mix and shared-record figures include the two look-up fixes of task 055-1 (one of the three runs only the first of them).
- The mix trial used one block of history in IndexedDB. Writing and reading it back took 0.1 s at 9,000 entries, 0.5 s at 40,000 (M).

## 4. Why Stop is slow: the known explanation is only partly right

"The whole record is rewritten" is true, but writing is the small part. One Stop at 2,500 entries, 4.5 s of page work on the PC (M, one profile):

| Share | What |
|---|---|
| about 1.0 s | copying the whole history in memory, again and again (`clone`, `cloneUndoValue`) |
| about 0.5 s | reading and parsing the record |
| about 0.3 s | comparing whole histories |
| about 0.2 s of their own, 0.6 s with what they call, **growing with the square** | two look-ups that search all entries for each entry (`buildAccountingInput`, and `project` in the coordinator setup, index.html) |
| about 0.1 s | writing the record |

1. **The two look-ups** decide everything at large sizes. One copy in local storage with 11,500 entries: Stop took 28.7 s with an 18 s freeze. Today at 4,800 entries, both fixes: 7.2 to 4.8 s (M, one run each). Without this fix more capacity is useless.
2. **The copying** needs unchanged entries to be shared instead of copied (separate work).
3. **Every Start and every Stop downloads the complete room four times** (M). At 3,000 mixed entries that is about 6 million characters, over 5 s at 9 Mbit/s if not compressed (C).
   On the slowed phone profile no option made Stop clearly faster: 20 to 25 s for all four, one run each, four runs at once. Compare only within that row; TASK-115 measured 11 s on a calmer PC. This is separate work too.

## 5. When each step must be live

Assumptions (E): 3,000 to 3,350 entries today, 15 to 25 new ones a day (diagnosis), 600,000 characters of other data. The owner's real count was asked and is not known yet. The two entry sizes are equally likely: the larger one is the only size measured on November's test data.

| Device reaches the line | Mixed entries, 973 characters for two copies | Larger entries, 1,151 |
|---|---|---|
| Today's form, with TASK-120 | at 4,560: Feb 11 to Apr 8, 2027 | at 3,860: **Jan 14** to Feb 20, 2027 |
| One copy (after R3) | at 8,970: Aug 6, 2027 to Jan 27, 2028 | at 7,650: **Jun 15** to Oct 31, 2027 |

At the line nothing is lost, provided TASK-120 is live: presses wait on the device and are not sent.

Releases keep the names used in the review. **The order is R1, R3, R2, R4, R5, R7.**

| Release | Low number | High number, or number still unknown on Jan 8 |
|---|---|---|
| TASK-115, then TASK-120 | Jan 8, latest Jan 13 | the same |
| R1: reader for one copy, look-ups | latest Jan 24 | **Jan 15**, the release right after TASK-120 |
| R3: one copy, after 7 days of R1 | latest **Feb 1, 2027** | **Jan 22, 2027** |
| R2: safety copy of presses | after R3 and investigation 055-2a; no date | the same |
| R4: reader for IndexedDB history | Mar 31, latest Apr 30 | the same |
| R5: history in IndexedDB, after 14 days of R4 | Apr 20, latest **May 15, 2027** | the same |
| R7: leftovers | end of 2027, latest mid-2028 | the same |

**What is low and what is high (C, 25 new entries a day, counted from Dec 25):**
- **Low: up to 2,650 entries.** Even with larger entries the line is not reached before Feb 11, 10 days after Feb 1.
- **High: more than 2,650.** With larger entries Feb 1 may be too late. Jan 22 is in time up to 3,160 larger or 3,860 mixed entries. Above that the device may be full first: with 3,350 larger entries on Jan 14, so presses wait 8 days (18 days with Feb 1).
- The estimate of 3,000 to 3,350 is already "high". So prepare for January 22 unless the number says otherwise.
- R5 by May 15 is in time up to 3,860 larger entries today (line on May 25). Recalculate it when the number is known.

**The early notice of TASK-120** (less than 600,000 characters free) can appear as soon as that release is live: with larger entries from about Dec 31, with mixed ones from about Jan 26. Tell the owner before the release.

**R5 lasts about two more years.** Local storage still grows (E): about 1.3 million characters a year of `droppedIds`/`droppedEventKeys` (3,500 a day, Decision 47) and about 0.8 million of plans, thoughts and reviews. Without R7 it is full again about mid-2029. R7 removes the first part; the room then lasts about 5 years from R5. The other data then needs its own plan.

## 6. Design

### Versions of the record

| Version | Form | Written by |
|---|---|---|
| 1 | today's: view and server form | everything up to R1 |
| 2 | form 1: server form only | R3; R1 only when the record it finds is already version 2 |
| 3 | form 2: base in IndexedDB, changes beside it | R5; R4 only when the record it finds is already version 3 |

**Only the record changes its version.** Waiting changes, history, sources and captured presses keep `v: 1`.
A version a release does not know pauses logging and stays unchanged. So R1, R3 and R2 pause on version 3 and never read `{base, changed, removed}` as entries.

Everything that reads the version (code of TASK-120 round 2, 90a880a, and TASK-115, 5036b29):

| Where | Today | Needed in R1 |
|---|---|---|
| accounting-command.js, `load` and `validateEnvelope` | refuse anything but `VERSION` | accept 1 and 2 for the record only |
| accounting-command.js, `captures`, and the check of queue, history and sources | the same constant | stay at 1 |
| accounting-command.js, five places that write `v: VERSION` | record and presses share it | only the record gets the new constant |
| accounting-capability.js, `compatible` | compares `AccountingCommand.VERSION` with `coordinatorVersion: 1` | **`VERSION` must stay 1**, or the app stops sending. The record gets its own constant |
| index.html, `accountingHasPending()` (11 calls in index.html and storage.js) | any version but 1 means "something waits" | accept the record versions this release reads |
| index.html, `storage` event handler | any version but 1: keeps the complete old **and** new record as a waiting change and pauses | read known versions; pause on a higher one **without** keeping copies |
| accounting-command.js, `waitingSnapshot` (TASK-115) | compares the stored text | works on any form; its test `accounting-idle-read.test.js` runs on versions 1, 2 and later 3 |

The `storage` event handler also matters for a tab from before R1 that is still open when R3 writes its first record (read in the code, not run). It may store both records in local storage. 055-3 must test this before release.

### Form 1 (R3), version 2, in local storage

`committed.value.entries` is not stored. It is derived from `physicalEntries` in one fixed order. If the derived view does not equal the original entry by entry, the complete form (version 1) is written instead. The spare copy is no longer written.

### Form 2 (R5), version 3

`physicalEntries` becomes: the id and checksum of a base, the records changed since, and the removed keys. The base is one immutable block in its own IndexedDB database, per account.
- **Only what the server confirmed goes into a base.** Waiting changes, presses, the queue and the timer never do.
- **Order of writes:** without the lock, write the base, read it back in a new transaction and compare. Then take the lock, **compare the base with the record as it is now**, and only if they still agree write the record that names it and read that back. Otherwise start again. A base is never written or awaited while the lock is held.
- **A tab writes only with the base the current record names.** If it has another one, it lets the lock go, loads the right base and starts again.
  In the reviewer's model a confirmed session vanished from the record in 16,103 of 60,000 runs without the first rule and in 2,579 without the second; with both, in none.
- **A new device writes the base before the first record.** In the other order 20,000 entries did not load (M).
- **A new base** when more than 500 records changed, at most once a day.
- **An old base stays for 7 days, counted from when it was replaced.** After a killed browser, local storage can return to an older state that names it. Counted from when it was written, the model once left a record without its base; counted from the replacement, never.
- **Start:** the base is read after the sign-in answer and before the account is bound (`onAuthStateChanged`, storage.js). The heartbeat check (Hard Rule 6) and the order timer first, then `renderToday()` (Hard Rule 8) stay. At most 2 seconds; then the app goes on without the base.
- **Without a usable base** the app must not pause. It shows the timer, takes Start and Stop, says that history is loading, saves no record that lacks history, and builds a new base from the next server read. If IndexedDB does not work, it writes form 1 if that fits.
  - In a trial that simply threw an error, logging stopped (M). A better trial healed itself online and the next session arrived once (M). Offline it still refused Start (M), so this part must be built and tested, not assumed.

### Old versions beside new ones (M)

A version before R1 opens the new record, says "Stored time on this device could not be confirmed. Its original data is retained; logging is paused", refuses Start, and does not change the record. The new version then continues normally. No new build has read a real version 2 record yet; 055-1 does that first.

### Safety copy of presses (R2)

**The risk, already true today.** Chromium writes local storage to disk late: first after 5 seconds, then at most 60 times and 10,485,760 bytes an hour (Chromium source, read in the review). If the browser process dies in between, everything since the last write is gone from local storage.

| Record | Time a press is at risk (C) |
|---|---|
| Today's, 2.9 million characters | about 17 minutes |
| 2.5 million | about 14 minutes |
| One copy (R3), 1.5 million | about 9 minutes |
| Form 2 (R5), small | about 1 minute |

Twice as long if the text holds any character outside Latin-1, such as an emoji.
Measured with 2.5 million characters: killed 10 minutes after the last press, 3 of 8 presses found; after 18 minutes 8 of 8 (one run each). Normal Chrome loses them too: 3 of 8 after 7 seconds. IndexedDB had all 8 in every run that could be read. Closing the tab writes to disk; a reload does not. A press already on the server is safe. So R3 and R5 also make this risk smaller.

**Rule:**
1. Each press is also written to IndexedDB, with its account. The press does not wait for it.
2. The copy is deleted **as soon as the server has confirmed the press**.
3. Put back only unconfirmed presses that are missing here: after the first server read, in their order, with the same id, only into the same account, and only while nothing else waits.
4. Before that, each press is checked against the server. An id that is not found does **not** prove that the press was never sent: a later Undo, edit or delete replaces the stamp that carries it. So the server's timer and entry must also still be in the state the press started from (same revision).
5. In every other case nothing is put back and the copy stays. The device is then no worse off than today.

Putting back confirmed presses, as the first plan said, **paused logging** in all four replayed cases where the server already had both. Confirmed presses carry no link to each other, and the app refuses two waiting presses without an order.

**Open, no proven answer:**
- **Start confirmed, Stop lost, record older than both.** Putting back both pauses logging. Putting back only the Stop saves the session correctly on the server, but this device stays blocked (`local-projection-unconfirmed`).
- **A new press before the old ones are put back**, offline or in the first seconds. Two presses without an order would wait again.
- **Rule 4** is a design from reading the code. It has not run.

These go to investigation 055-2a. Candidates for the lost Stop: (a) put the confirmed Start into the record from the server first, then the Stop; (b) offer the recovery question that exists for a running session, with the saved Stop time; (c) keep the copy and do nothing.

### Browser facts from the documentation

- Eviction removes all data of a site at once, so IndexedDB is not at more risk than local storage. Chromium allows a site up to 60 % of the disk. Asking for lasting storage shows a question in Firefox, none in Chrome, Edge and Safari. Safari may delete data after 7 days of browser use without a visit. Private windows usually delete everything at the end. ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria))
- Bases are written with `durability: 'strict'`; Chrome's default is weaker since version 121. ([Chrome](https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed))

**Entry and sync format unchanged**, also the database rules and the extension (it has its own storage and sends to the server).

## 7. Failure and proof plan

After every case: the same entries by content, the same waiting changes, nothing sent twice, no false recovery question, and a complete verified copy at every moment (server, base or record).

| Case | What must happen | Release |
|---|---|---|
| Crash before and after every single write (page and whole browser) | Old or new state, both complete. A walk over all write points, as in the TASK-120 review | R3, R2, R5 |
| Local storage back at an older state after a kill | The replaced base is still there; logging is not paused | R3, R2, R5 |
| Two tabs, same and different versions; both write a new base | One record wins under the lock; no confirmed session leaves the record | R3, R5 |
| Tab from before R1 still open when R3 writes; R1 to R2 open when R5 writes | It pauses and says so; record unchanged; the new version goes on | R3, R5 |
| Back to the previous release after new entries, waiting presses, Undo, Break, Focus; below and above the limits in the next table | As the next table says; nothing lost, each sent once | all |
| Account A to B and back, sign-out, also during a base write | Nothing crosses accounts | R2, R4, R5 |
| Offline for days, also across an update | Start and Stop kept, sent once later | all |
| IndexedDB missing, blocked, failing, full, returning a changed copy | Form 1 stays in use. A new device with more than 8,970 mixed entries shows the full-device message | R4, R5 |
| IndexedDB never answers | The app opens after 2 s and takes presses; the lock is not held for a base | R2, R4, R5 |
| Base deleted by the browser, online and offline | Online: loaded again. Offline: timer works, history says it is missing | R4, R5 |
| Everything deleted, private window | As a new device today | R5 |
| Storage full in both stores | Behaviour of #79 | R3, R5 |
| Android app on a real phone: app swiped away, low memory, update from the old app | As above | R3, R2, R5 |
| Extension writes while the app has a base | Entry arrives once, numeric keys kept | R3, R5 |

Fixtures: records written by today's `main`, by TASK-120 and by each release; browser keys, equal start times, deleted entries, an upgraded device with an old spare copy, 3,000 / 9,000 / 20,000 entries.

**The way back.** Limits are for mixed entries, in brackets for larger ones, with 600,000 characters of other data. All are calculated; the tests go above them.

| From | To | Device is full afterwards above | What happens and what the person sees |
|---|---|---|---|
| R1 | TASK-120 | no new limit | As before R1. Allowed only while R3 has never run on the device |
| R3 | R1 | no new limit | R1 keeps version 2 |
| R3 | before R1 | does not apply | **Not allowed.** Logging pauses: "Stored time on this device could not be confirmed ..." |
| R2 | R3 | no new limit | Copies are ignored; after the next update rules 3 to 5 apply to them |
| R4 | R2 | no new limit | Record is still version 2 |
| R5 | R4 | no new limit while the base is readable | R4 keeps the base and writes changes beside it. Without a readable base: 8,970 (7,650), then the message below |
| R5 | R2, R3 or R1 | does not apply | **Not allowed.** Logging pauses as above; record unchanged |
| R3, off switch | version 1 | 4,560 (3,860) | Above it the switch does nothing: version 2 stays, not full |
| R5, off switch | version 2 | 8,970 (7,650) | Above it the switch does nothing: version 3 stays, not full |
| R5, IndexedDB stops working | version 2 | 8,970 (7,650) | Message below. A device in use takes Start and Stop; history may be missing |

On a full device the person sees TASK-120's message: "Storage on this device is full. 2 changes are saved here but not sent yet. Don't clear your browser data." Start and Stop are kept until the last room is used.

A reader that keeps the form it finds has a price: R1 already holds the code that writes version 2. So going back to R1 cures a fault in R3's change of form, not a fault in version 2 itself. For that there is the off switch, up to its limit; above it only a repaired release helps.

## 8. Build tasks (drafts, not in TASKS.md)

All: source BQ-055 after the owner's yes; independent review by the other Claude account; `npm test`, SMOKETEST.md, DECISIONS entry, CODEMAP, pins, `www/` mirror, CI 16/16; gate `approved`, held. No change to entries, rules or sync. Failing test first. Listed in release order.

**055-1 (R1). Read the one-copy record; two look-ups by index.** After TASK-115 and TASK-120, on the round 2 code of TASK-120. Files: accounting-command.js, index.html (`accountingHasPending`, `storage` event, `buildAccountingInput`, `project`).
- [ ] Every row of the version table in section 6 has a test. `VERSION` stays 1 and the app still sends.
- [ ] A version 1 record is written with exactly today's bytes (compared over the accounting suite). A version 2 record stays version 2, also with 6,000 mixed entries, and new sessions are sent.
- [ ] Version 3, or a wrong checksum: logging pauses, record unchanged, no copies kept.
- [ ] TASK-115's idle read still skips parsing on both versions (`accounting-idle-read.test.js`).
- [ ] Both look-ups give the same result as before for 1,000 random histories, with double ids.
- [ ] Stop at 4,800 mixed entries on the PC: at least 25 % faster than `main`, 7 interleaved runs. Separate commits.

**055-3 (R3). Write one copy.** After R1 has been live for 7 days. Files: accounting-command.js (save), storage.js (spare copy).
- [ ] The record at 3,000 mixed entries is at most 55 % of today's; 8,500 mixed entries load on a new device with 600,000 characters of other data.
- [ ] If the view cannot be derived exactly, the complete form is written.
- [ ] The spare copy is removed only with the existing proof.
- [ ] A tab from before R1, open during the first new write, causes no loss and leaves nothing that blocks the new version. If it does, R3 is not released.
- [ ] Way back to R1 with 3,000 and 6,000 entries; off switch below and above 4,560. Section 7, R3. Version 3 pauses.

**055-2a (investigation, no release). Can lost presses be put back safely?** After 055-3 is reviewed. Throwaway build only.
- [ ] Runs the acceptance list of 055-2b with real kills, 3 runs per row, and the three open points of section 6.
- [ ] Result: a proven rule for each open point, or "keep the copy, put nothing back". Reviewed. **055-2b does not start before that.**

**055-2b (R2). Safety copy of presses.** After R3 is live and 055-2a is accepted. Files: new accounting-press-copy.js, accounting-command.js (capture, confirm, start). After each row: logging is not paused, also after a reload, and nothing is doubled or brought back.
- [ ] Record before Start; Start and Stop confirmed: nothing is put back, the session is there.
- [ ] The same, then Undo; then deleted here or on another device; then a newer session running: nothing is put back, nothing returns.
- [ ] The same, with the browser killed between the server's answer and the deletion of the copy.
- [ ] Record before Start; neither was sent: both once, exact times.
- [ ] Record just after the confirmed Start; Stop never sent: Stop once, exact time.
- [ ] Record before Start; Start confirmed, Stop never sent: as 055-2a decided.
- [ ] A new press before the copies return, online and offline: as 055-2a decided.
- [ ] Account A to B and back; sign-out; restore of a backup; erase of data: no press reaches another account or returns after an erase.
- [ ] The device id was lost because the browser was killed in the first seconds: its presses are not treated as another device's.
- [ ] Killed 1, 10 and 60 s after an offline Start, Stop, Break and Undo, record of 2.5 million characters.
- [ ] The press is not delayed. Without IndexedDB, or with a silent one, everything works as today.

**055-4 (R4). Read a base from IndexedDB.** After R3. Files: new accounting-entry-base.js, storage.js (sign-in), accounting-command.js (load, save).
- [ ] Never makes a base. Keeps one it finds, writes changes beside it, and works with 9,500 mixed entries after a way back from R5.
- [ ] A tab writes only with the base the current record names; tested with two tabs.
- [ ] Start and Stop work online and offline with a missing, broken or silent IndexedDB, also with a running timer.
- [ ] The app is usable at most 2 s later when IndexedDB is silent, and at most 0.1 s later normally.
- [ ] `accountingHasPending()`, the `storage` event and the idle read know version 3. Hard Rules 4 to 8 have regression tests.

**055-5 (R5). Settled history in IndexedDB.** After R4 has been live for 14 days. Files: accounting-entry-base.js, accounting-command.js (save, first download).
- [ ] Under the lock the base is compared with the current record before it is named; the reviewer's two-tab model is repeated on the real code.
- [ ] No base is written or awaited under the lock. A replaced base is deleted 7 days after its replacement, never one the record names.
- [ ] 40,000 mixed entries load on a new device; the record stays below 1 million characters after 80 sessions.
- [ ] New device, IndexedDB fails, more than 8,970 mixed entries: the full-device message is shown.
- [ ] The archive of settled changes starts at a lower size (today only at 3 million characters, which a small record reaches late).
- [ ] Section 7, R5, all green on two runs. Asks for lasting storage once, if the owner agrees.

**055-7 (R7). Leftovers.** Needed: without it the device is full again about two years after R5. Design first: move old `droppedIds`/`droppedEventKeys` to IndexedDB with a verified copy.
- [ ] Growth at most 500 characters a day in the mixed probe; a repeated old command is still recognised, also without IndexedDB.

**Moved out of this plan** (speed only, no effect on capacity): 055-6, sharing unchanged records, and 055-8, fewer complete downloads per press. Section 4 has their measurements.

**Separate releases:** every release above ships alone. Each writer needs its reader in use before it, and a fault must point to one change. TASK-121 is independent. TASK-116 to 119 may go between releases, not inside them. The room line of #79 stays and counts the new forms.

## 9. Open questions for the owner

1. **Build it in this order?** Recommended: yes. One copy first, then the safety copy once its investigation is accepted, then IndexedDB, then the leftovers.
2. **No way back to versions from before R1 once R3 is live.** Recommended: yes, after R1 has run for 7 days.
3. **May the app ask the browser to protect its data (R5)?** Chrome, Edge and Safari do not show a question; Firefox does. Recommended: yes.
4. **How many entries does your account hold?** Already asked, not known yet. Up to 2,650: one copy by Feb 1. More, or unknown on Jan 8: Jan 22.

## 10. Not verified

- A real phone, the Android app, Edge, Safari, Firefox, the extension beside a base, real accounts. Normal Chrome only for the kill test, by the reviewer.
- A new build on a real version 2 or 3 record, and every way back above the limits: calculated or read in the code.
- Rules 3 to 5 of the safety copy. The reviewer's replays set local storage back by script, one run per case.
- Two tabs and old bases: a model of the rules, not app code. Account switch, a silent IndexedDB, a crash between base and record: not run.
- Everything in IndexedDB: not built, judged from the code.
- The owner's number and size of entries. All dates depend on them.
