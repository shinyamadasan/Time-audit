# The way back from the release of TASK-120, TASK-127 and TASK-128

Status: prepared on `way-back-task-128`, not live. It is the one build to go back to for all three. The app files are those of `way-back-task-127`, unchanged; this branch only corrects this page. It is the privacy release (e83c715) with a small addition.

## Why not simply the release before
The storage release lets you start and stop work while the end of an Away, a break or Focus still waits on the device, and also while a check-in or an answer to "Timer was running" waits. The release before it does not know such data. It would stop saving on those devices, without a word about lost time.
**So never go back to the plain earlier version. Only to this build.**

## What it does
- It reads what waits, sends everything with its own times, and takes new Starts and Stops meanwhile, with and without internet.
- A phone that had locked itself gets free. So does a device that already ran on the plain earlier version and stopped there.
- Going forward to the storage release again works, also with things still waiting.

## What is lost by going back
The protection for a full device. If the storage is really full, a press may exist only in the open page again; the app then says "Keep this page open".

## Known limits there
- After a Stop without internet, My Day keeps showing the old task until the device is online. The live version does this too. The time itself is right.
- A session that still runs behind a press which another device overtook is not shown. It is offered again after going forward.
- A Focus that another device ended can block new presses on this device, as in the live version.

## How to release it
No data has to be changed.
**If anything else went live after the storage release, stop:** this build must first get those changes.
1. On `main`, make one merge that takes exactly the files of this branch:
```
git merge -s ours --no-commit --no-ff origin/way-back-task-128
git read-tree -u --reset origin/way-back-task-128
git commit -m "way back from the storage release"
```
2. Check that the web tree is the pinned one (RELEASE_WEB_TREE in ci.yml), then push once.
3. The website is on this build about two minutes later. Close all ChronaSense tabs and open the app again.

Nothing is reverted first. The earlier steps on this page ("revert the release merge, then merge this branch") give a conflict when the release went live without the privacy release before it, and an ordinary merge without that revert always does.
To go forward to the storage release again: revert that one merge (`git revert -m 1 <that merge>`) and push once.
Rehearsed with git on December 26, 2026, with the privacy release live first (as a merge, and as a plain fast-forward) and without it: every time exactly the files of this build, and exactly the files of the release when going forward.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
