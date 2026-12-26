# Storage release (TASK-120)

Status: candidate on `task-120-full-storage`, not live. The privacy release goes live before it. Your entries are not changed.

## What changes
- **A full device keeps your Start and Stop.** Before, a press could be lost when the browser's storage was full. Now the app keeps room for them, also through a reload, and sends them when there is room.
- **A new device can load a much longer history.** Before, it showed nothing above about 4,200 short entries.
- **Away, a break or Focus that ends without internet or on a full device ends at once on the screen.** You can start the next task straight away.
- **If two devices end the same session, the slower one no longer stops working.** Its next session is kept with its own times. If it cannot be sent by itself, the app offers "Log this time". If that next session is still running when the device can send again, it is not kept: log it by hand.
- The app says in plain words when storage is full, how many changes wait, and when a page must stay open.

## What to do
1. Close all ChronaSense tabs and open the app again with internet.
2. If a phone was stuck, just open the app. It gets free by itself (except the Focus case under Known limits). Do not clear browser data: what waits is only on that phone.

## Known limits
- The room holds about 7 to 26 sessions, depending on how full the device already is. After that, keep the page open; the app says so.
- On a full device a new Away, break, Focus, edit or delete is refused with a message. Start and Stop go on.
- If you leave a Focus session that another device has already taken over and ended, this device asks you to decide, and "Keep server version" does not settle it. This device then takes no new time. Log it on another device. The live version does the same.
- The Android app does not have any of this until it gets its own new version.

## How to go back
**Never go back to the plain earlier version. This release also contains TASK-127 (check-in offline) and the opening without internet (TASK-121), so go back only to the build on branch `way-back-offline-opening`, not to `way-back-task-127` or `way-back-task-120`.** With the earlier version, a device where an Away, a break, Focus or a log by hand still waits would stop saving time.
1. On `main`, merge `way-back-offline-opening`. Do not revert anything first.
2. Check that the web tree is the one pinned in its ci.yml, then push once.
3. Close all ChronaSense tabs and open the app again. No data has to be changed.

These steps were rehearsed with git: they give exactly the tested files of that build. To go forward again, revert that merge (`git revert -m 1`) and push once. See also docs/RELEASE_OFFLINE_OPENING.md.

That build sends everything that waits and takes new presses. It does not have the extra room, so when storage is really full, keep the page open. Going forward to this version again works.
If something else went live after this release, stop: the way-back build must get those changes first.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
