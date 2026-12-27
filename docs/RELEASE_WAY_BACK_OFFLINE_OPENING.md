# The way back from the opening without internet (TASK-121)

Status: prepared on `way-back-offline-opening`, not live. Use it only when `release-offline-opening` is live and has to be taken back. If the off switch is enough, use that (docs/RELEASE_OFFLINE_OPENING.md in the release, step 1).

## What it is
The time release (TASK-120, 127 and 128, at 7559387; its app files are those of the approved e6e898c), with one other file: `sw.js` of the opening without internet, switched off (`OFFLINE_OPENING = false`). It deletes the copy of the app (about 4 MB) on each device. The `sw.js` of the time release itself would leave it there.

## How to release it
No data has to be changed. Nothing is reverted first.
1. On `main`: `git merge --no-ff origin/way-back-offline-opening`. If git reports a conflict, or something else went live after the release, stop and ask.
2. Check: `git diff --stat origin/way-back-offline-opening` prints nothing. Then push once.
3. After about two minutes open the app again with internet, twice.

To go forward again: `git revert -m 1 <that merge>` and push once.
If you must go back a second time after that: revert the commit that went forward (`git revert <that commit>`). Merging the branch again would change nothing.
If the time release must go back too: do the steps above first, then those in docs/RELEASE_TASK_120_STORAGE.md (branch `way-back-task-128`).

## What people notice
- The app opens only with internet again, or within about 10 minutes of the last visit.
- A page that is open goes on, and is on this build after its next reload.
- A device without internet still opens the release from its own copy until it is online once, also a day later. What is pressed there is kept and sent with its own time.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and GitHub Pages itself.
