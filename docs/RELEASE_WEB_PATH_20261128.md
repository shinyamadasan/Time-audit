# Web release path and phone-browser acceptance (QUEUE-20261126 + B)

Status: **prepared, not executed. Nothing merged, pushed or deployed.** Prepared 2026-11-28 by Claude (TASK-057,
owner-direct). Companion to `docs/RELEASE_PACKET_QUEUE_20261126_FINAL.md` ("the packet").

**In one line:** release the qualified candidate to the **web only**. Merge, deploy and rollback stay exactly as in the
packet §5(b)-(d). This document replaces the packet's APK-based §5(a)/§6 for this release with a PC check before the
push and short phone-browser checks after it. No APK is installed. The Android work stays preserved for a later
Android release.

---

## 1. Why this is the smallest safe path

| Question | Answer | Evidence |
|---|---|---|
| Does the web release need any CI or gate change? | **No.** Required hosted CI passed 14/14 on the exact runtime (`5da38db`), including the web and browser gates. The Android build job is also green; a web release simply does not install its APK. Nothing is skipped, weakened or re-pinned. | packet §2.1; run 46071074246 |
| Is the branch still the qualified runtime? | Yes. Every commit after `5da38db` changes `.md` files only, which the packet §5(b)2 guard checks again at merge time. | `git diff --name-only 5da38db HEAD` |
| Is upgrading from the live site safe for existing data? | Yes, from live `0ff39ec`. Upgrading a synthetic profile from `0ff39ec` to the candidate on the same origin carried over unsynced offline time, an offline running session and an online running timer; each logged once. The blocked "legacy recovery" case (D-3) needs a **pre-accounting** build, which the live web app is not; it applies to old Android APK installs only. | `docs/OFFLINE_TIME_LOSS_TRIAGE_20261126.md` (review notes, D-3) |
| Will phones get the new version? | Yes, on reload. `sw.js` caches only audio and deletes the old app-shell cache, so pages come from the network. GitHub Pages may serve a cached copy for up to about 10 minutes after the push. | `sw.js` fetch handler |
| What does the web release change? | Storage headroom (Option A), honest save status when storage is full, repair of an old blocked state. `storage.js`, `sw.js`, Firebase rules and Household files are unchanged. | packet §1.2 |

**Not covered by this release (so don't test for it):** reminders that fire while the phone is locked and the page is
closed. This is being assessed separately (TASK-058) and is not a regression: the live site behaves the same.

**Deliberately not done on phones:** filling storage to the limit. That is covered by CI and the emulator
(packet §2), and must never be done on a real account.

---

## 2. Your steps, in order

Record PASS / FAIL plus the exact on-screen text for any FAIL. Stop at the first **release blocker**:
- an entry that is missing, duplicated or has the wrong start or end time;
- the app saying something was saved or "kept safely" when it was not;
- a "Timer was running" crash-recovery prompt after a clean Stop;
- sign-in failing, or My Day blank or showing an error.

### Stage 0 — decide (1 minute)
0. **Which account for the PC check (stage 2)?** Recommended: a dedicated test account. Its writes go to the
   production database under that account only. If you have no test account, your own account works too; the
   writes are the same ones normal use of the released app would make.

### Stage 1 — sync guard, before anything changes (2 minutes per device)
1. On **every device you and Alyssa use** (PC browsers, phone browsers, and the old Android app if installed), open
   ChronaSense **online** and wait until it shows synced. Check that today's latest entries appear on the PC.
   Then reload the page once on each browser. If any device shows unsynced or pending entries that don't clear,
   **stop** and tell Claude. Don't update an old Android app install in this release.

### Stage 2 — PC, before the push (about 20 minutes)
2. Packet §5(b) steps 1-3: bring local `main` to `0ff39ec`, run the docs-only guard, merge with a merge commit.
3. Packet §5(c) steps 1-3: `sync.bat --check`, `npm test` in the qualified worktree, and `SMOKETEST.md` on
   `http://localhost:8000/` with the stage-0 account.
4. **Two-device check on the PC.** Open `http://localhost:8000/` in a second Chrome profile (a separate profile is a
   separate device to ChronaSense) and sign in with the same account. Start a task in profile A. Within a few
   seconds profile B shows it running and offers **Take over here**. In B press Take over here, then Stop.
   **Pass:** exactly one entry, with A's original start time, in both profiles; A shows stopped; reloading both shows
   no "Timer was running" prompt.
5. **Household on the PC.** Open `http://localhost:8000/?household=1`. Mark one task Done and reload.
   **Pass:** Household My Day shows today's tasks; Done persists after reload; the partner card is read-only (or says
   the partner "isn't sharing their full daily list"). Then open `http://localhost:8000/` without the flag:
   normal My Day.
6. Clean up: in both profiles, sign out and clear the `localhost:8000` site data; stop `http.server` (Ctrl+C).

### Stage 3 — deploy (2 minutes)
7. Packet §5(c) step 4: `git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit push origin main`. Then wait about
   10 minutes for GitHub Pages. Pages publishes whether or not CI passes: also check that the CI run for this push is
   green (GitHub → Actions). A failed required job is a release blocker; tell Claude.

### Stage 4 — phones, on the live site with your real accounts (about 10 minutes each)
Open `https://shinyamadasan.github.io/Time-audit/` in the phone's browser and reload once (pull down to refresh).

**You (owner phone):**
8. My Day loads and shows the same tasks as the PC.
9. Mark one task Done on the phone. **Pass:** it shows Done on the PC within a few seconds, and stays Done after
   reloading the phone.
10. Add one quick capture on the phone (Brain Dump). **Pass:** it appears on the PC.
11. **Live timer check (PC + phone).** On the PC open the live URL and reload it. Start a timer on the **PC**.
    **Pass:** within a few seconds the phone shows it running (view-only, with Take over here). Wait **at least 2
    minutes**, then Stop on the PC and reload the PC. **Pass:** exactly one entry with the right start and end, on
    both devices; the phone shows stopped; the PC shows no "Timer was running" prompt after the reload.
12. Reload the phone. **Pass:** no prompt, no duplicate, no error.
13. Open `https://shinyamadasan.github.io/Time-audit/?household=1`. **Pass:** Household My Day shows; Alyssa's card is
    read-only. It shows what she shares, or says she "isn't sharing" or that sharing is unavailable; those are her
    Settings › Partner choices, unchanged by this release, not a failure.

**Alyssa (her phone, her own account):**
14. Sign in. My Day loads, and her existing tasks and entries are still there.
15. Mark one task Done. **Pass:** stays Done after a reload, and shows Done on any other device she uses.
16. Open the `?household=1` link. **Pass:** Household My Day shows, and your card is read-only (as in step 13, a "not sharing"/unavailable
    message is not a failure). She does not need to change any setting.

### If anything fails after the push
Stop using the app for new entries on that device, write down the exact text, and tell Claude. If it is a release
blocker, roll back with packet §5(d) (revert the merge commit, docs-only check, `sync.bat --check`, push). The old version
reads everything the new one wrote and keeps it (packet §3.10); a change still held in a page is lost by the rollback
reload, as by any reload.

### When it passes
Send Claude the merge commit SHA and your PASS list. Claude marks TASK-044..057 `done` in a docs-only commit and
records the evidence.

---

## 3. What stays separate
- **Android APK release:** packet §5(c)6 and §6, unchanged and not part of this release. Before any future APK
  install on a phone with real data, do the stage-1 sync guard and resolve D-3/D-4 first.
- **Option B (TASK-055):** storage-duplication fix, queued after this release (packet §4.2).
- **Reminders (TASK-058):** read-only assessment; the smallest justified improvement is queued after this release.
