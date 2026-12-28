# Time release with the stuck-phone fix (TASK-120, 127, 128, 133, 135)

One release: commit `f76735f4f10c5f5e6d64e41e55a7315d925843af` on `task-135-stop-while-old-entries-wait`. A plain step forward from
the live privacy release `e83c7159`. It replaces the earlier time release `75593875`. Hosted run 52335824744: 16 of 16 on the second
attempt (the first was red only for the known Tab/notice fault, TASK-126 item 1). Reviews: 20a79f7f (120, 127, 128), f6333bdf (133),
8d32934d (135, approved). This page is the one to read; the pages of 120, 133 and 135 give the details. Status: waits for the owner.

## What gets better
- Start and Stop are kept when the device's storage is full, without internet, and while old entries wait for your decision.
- If another device was first, your next session is not lost. Minutes nobody has are offered with "Log this time".
- A phone no longer gets stuck when you press Stop or "Take over" just as the PC checks in. A phone that is already stuck gets free
  when it opens this version.
- The phone shows what the PC saved, also while old entries wait.

## What to do
Close all ChronaSense tabs on every device and open the app again with internet. Do not clear browser data. If the app asks about old
entries, decide soon ("Keep server version"); until then your other devices do not see what you press on this one.

## What stays open
- Two tabs of ChronaSense on one device can still block it (TASK-140). Use one tab.
- "Take over" on one device while the other device's Stop, switch or quick save is just arriving can still lock the first one, until
  the other device starts something new. As in the live version (TASK-140).
- Stop on the phone just while the PC's switch to another task is arriving: the minutes can be logged under the old task's name. As in
  the live version. Correct the name by hand.
- A "Take over" that did not count is shown only as a line in the list to review.
- While old entries wait you cannot switch tasks, start Away, a break or Focus, log by hand or edit. Use Stop, then Start.
- A full device has room for about 7 to 26 sessions; after that keep the page open. New Away, break, Focus and edits are refused there.
- If you stop the PC's session on the phone and work on at the PC, log that later time yourself.
- Not tested: a real phone, the Android app (it does not get this), Safari, Firefox, real accounts.

## How to go back
Only to the build `way-back-task-128` (08abd2d7), with the steps in `RELEASE_TASK_120_STORAGE.md`. Never to the plain earlier version.
If the PC checked in while a Stop or "Take over" waited on the phone, the phone takes no presses in that build until another device
starts something new, or until this version is back. No time is lost by that.
