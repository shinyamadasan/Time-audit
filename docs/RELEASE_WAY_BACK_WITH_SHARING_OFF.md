# The way back from the opening without internet (TASK-121), when sharing OFF (TASK-124) is live

Status: prepared on `way-back-with-sharing-off`, not live. Use it only when `release-sharing-off` is live and the opening without internet has to be taken back. Before that release is live, use `way-back-offline-opening`. If the off switch is enough, use that (docs/RELEASE_OFFLINE_OPENING.md in the release, step 1, with the pins that are named for TASK-124).

## What it is
The time release (TASK-120, 127 and 128, at 7559387; its app files are those of the approved e6e898c), with TASK-124 (273bb11: sharing OFF sends no day) and one other file: `sw.js` of the opening without internet, switched off (`OFFLINE_OPENING = false`). It deletes the copy of the app (about 4 MB) on each device. The `sw.js` of the time release itself would leave it there.

## How to release it
No data has to be changed. Nothing is reverted first.
1. On `main`: `git merge --no-ff origin/way-back-with-sharing-off`. If git reports a conflict, or something else went live after the release, stop and ask.
2. Check: `git diff --stat origin/way-back-with-sharing-off` prints nothing. Then push once.
3. After about two minutes open the app again with internet, twice.

To go forward again: `git revert -m 1 <that merge>` and push once.
If you must go back a second time after that: revert the commit that went forward (`git revert <that commit>`). Merging the branch again would change nothing.
If the time release must go back too: do the steps above first, then those in docs/RELEASE_TASK_120_STORAGE.md (branch `way-back-task-128`). That build was made without TASK-124: with sharing OFF your partner gets your day again.

## What people notice
- Sharing OFF keeps sending only the totals.
- The app opens only with internet again, or within about 10 minutes of the last visit.
- A page that is open goes on, and is on this build after its next reload.
- A device without internet still opens the release from its own copy until it is online once, also a day later. What is pressed there is kept and sent with its own time.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and GitHub Pages itself.
