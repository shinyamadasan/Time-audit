# The way back from the release with the opening without internet (TASK-121, with TASK-120 and TASK-127)

Status: prepared on `way-back-offline-opening`, not live. It is used only if the release `release-offline-opening` is live and its time tracking has to be taken back. If only the opening without internet makes trouble, use the off switch instead (docs/RELEASE_OFFLINE_OPENING.md in the release).

## What it is
The build `way-back-task-127`, unchanged, with the release's `sw.js` switched off (`OFFLINE_OPENING = false`). The switched-off file deletes the copy of the app (about 4 MB) that the release stored on each device. Everything else about the build is in docs/RELEASE_WAY_BACK_TASK_127.md, except the steps: use the ones below.

## How to release it
No data has to be changed. **Do not revert the release first.**
1. On `main`, merge `way-back-offline-opening`. If git reports a conflict, or something else went live after the release, stop and ask.
2. Check that the web tree is the pinned one (RELEASE_WEB_TREE in ci.yml), then push once.
3. The website is on this build about two minutes later. Close all ChronaSense tabs and open the app again with internet, twice.

To go forward again: revert that merge (`git revert -m 1 <that merge>`) and push once.

Why one merge: the release is the parent of this branch, so the merge gives exactly this build, whichever version was live before the release. The older steps (revert the release, then merge) work only if the privacy release had its own merge on `main` before. If the release was merged straight onto 6ae42cb, they take the privacy release away too and end in conflicts.

## What people notice
- The app opens only with internet again, or within 10 minutes of the last visit.
- A device without internet still opens the release from its own copy until it is online once. What is pressed there is kept and sent with its own time.
- After a Stop without internet, My Day keeps showing the old task, without a Start button, until the device is online. The live version (6ae42cb) and the privacy release do the same.
- The protection for a full device is gone (see the other page).

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and GitHub Pages itself.
