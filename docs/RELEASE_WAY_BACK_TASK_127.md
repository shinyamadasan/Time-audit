# The way back from the storage release with the offline check-in (TASK-120 and TASK-127)

Status: prepared on `way-back-task-127`, not live. It is used only if a release that contains TASK-127 has to be taken back. It contains `way-back-task-120`; if only TASK-120 was released, either of the two works. It is the privacy release (e83c715) with a small addition.

## Why not simply the release before
The storage release lets you start and stop work while the end of an Away, a break or Focus still waits on the device, and also while a check-in or an answer to "Timer was running" waits. The release before it does not know such data. It would stop saving on those devices, without a word about lost time.
**So never go back to the plain earlier version. Only to this build.**

## What it does
- It reads what waits, sends everything with its own times, and takes new Starts and Stops meanwhile, with and without internet.
- A phone that had locked itself gets free. So does a device that already ran on the plain earlier version and stopped there.
- Going forward to the storage release again works, also with things still waiting.

## What is lost by going back
The protection for a full device. If the storage is really full, a press may exist only in the open page again; the app then says "Keep this page open".

## How to release it
No data has to be changed.
1. On `main`, revert the merge of the storage release (`git revert -m 1 <that merge>`). The app files are then those of the privacy release. If something else was released in between, stop and ask: this build must first get those changes too.
2. Merge `way-back-task-127`. Check that the web tree is the pinned one (RELEASE_WEB_TREE in ci.yml), then push once, with both commits.
3. The website is on this build about two minutes later. Close all ChronaSense tabs and open the app again.

The same steps with `way-back-task-120` were rehearsed with git on December 25, 2026. If TASK-120 and TASK-127 were merged separately, revert both, the newer one first.
To go forward to the storage release again: revert the merge of step 2 (`git revert -m 1`), then the revert of step 1, and push once.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
