# Release: the phone always shows what the PC saved (TASK-133)

Status: candidate on `task-133-legacy-phone-shows-pc`, not live. It is built on the storage release (TASK-120, 127 and 128) and goes live after it. Your entries are not changed.

## What was wrong
If the phone still had old entries that need your decision, it could stop showing new entries from the PC. Opening the app again did not help. Scheduled blocks were not recorded on the phone meanwhile. No saved entry was lost: the PC and the server had everything. The live version has this fault too.

## What changes
- The phone shows new entries from the PC, also while old entries wait for you.
- Scheduled blocks are kept on the phone again while old entries wait. The PC gets them after your decision.
- This also works after the server's data was unclear for a moment, and when a press found no room on a full phone. On a full phone itself, new entries from the PC can still be missing until there is room.
- "Sync now" no longer says "accounting pending" when nothing of yours waits.

## What to do
Open the app with internet. A phone that was stuck gets free by itself. Do not clear browser data. Decide about the old entries soon ("Keep server version"): until then nothing new from this phone reaches the PC.

## Known limits
- If the app was closed for several days, only the scheduled blocks of yesterday and today are recorded. That is an older fault and needs its own task.
- Not tested on a real phone. The Android app does not have this until it gets its own new version.

## How to go back
Nothing new is stored, so the steps in [RELEASE_TASK_120_STORAGE.md](RELEASE_TASK_120_STORAGE.md) stay the same, with the same way-back build. There, a phone that was stuck before and has not been opened with this release stays stuck; it loses nothing. If something else went live after this release, the way-back build must get those changes first.
