# Release: never lose time on a full, an offline or a second device (TASK-120, TASK-127 and TASK-128)

Status: candidate on `task-128-overtaken-start`, which contains all three, not live. They go live together, as one release. The privacy release goes live before it. Your entries are not changed.

## What changes
- **A full device keeps your Start and Stop.** Before, a press could be lost when the browser's storage was full. Now the app keeps room for them, also through a reload, and sends them when there is room.
- **A new device can load a much longer history.** Before, it showed nothing above about 4,200 short entries.
- **Away, a break or Focus that ends without internet or on a full device ends at once on the screen.** You can start the next task straight away.
- **A check-in without internet no longer blocks Start and Stop.** Offline, it is only a sound. The question "Timer was running" can be answered offline too, with "Yes" or "No".
- **If another device was first, your next session is not lost.** Example: the phone has no internet, you stop "Work" and start "Next", and the PC stops "Work" too. "Next" now goes on with its true start. If the other device already has some of that time, "Next" stops and the app offers the rest with "Log this time". Nothing is counted twice. Only what you pressed on this device goes on. What began by itself, such as work after a break that ran out while nobody was there, does not run on: the app says "began by itself on this device, not by a press, and is not running now", and offers the time. One exception: if your own later presses on this device went through, the "Work" that a phone begins when you open the app keeps running, as today. The same offer holds for work that goes on after a break, a switch, a check-in, an Away or break begun from work, and Focus rounds that follow each other.
- **An offer says when the app was closed.** The end that is offered is the moment the device was online again. If the app was closed in between, the line names that time, so check it before you press "Log this time". Nothing is logged by itself.
- **A Focus that another device took over and ended no longer blocks this device.** What nobody else has is listed under "to review".
- **"Log this time" says what is true** when the time was logged a moment before in another tab. It was never logged twice.
- The app says in plain words when storage is full, how many changes wait, and when a page must stay open.

## What to do
1. Close all ChronaSense tabs and open the app again with internet.
2. If a phone was stuck, just open the app. It gets free by itself. Do not clear browser data: what waits is only on that phone.

## Known limits
- The room holds about 7 to 26 sessions, depending on how full the device already is. After that, keep the page open; the app says so.
- On a full device a new Away, break, Focus, edit or delete is refused with a message. Start and Stop go on.
- A session that stops because another device has some of its time must be started again by you.
- If another device ended a break first, the rest of that break on this device is not offered. The work after it is.
- A Focus round never goes on by itself after another device ended that Focus; its time is offered.
- If you do nothing on this device after another device ended the session, the session just ends here too, also when a break runs out on it.
- If you did work on after a break that ran out by itself, and another device had already stopped, press "Log this time" for it and Start for new work.
- If the internet is connected but nothing answers, the Focus screen can stay open for two or three minutes after you leave Focus. The end is saved at once with the right time.
- If two devices end the same Focus in the very same moment, one of them can ask you to press "Keep server version" once.
- On a full device, a new session can be saved without being shown as running until there is room again.
- The Android app does not have any of this until it gets its own new version.

## How to go back
**There is one build to go back to, for all three: branch `way-back-task-128` (the app files of `way-back-task-127`, web tree `30e7efd0`). Never go back to the plain earlier version, and not to `way-back-task-120`.** With those, a device where something still waits would stop saving time.
If something else went live after this release, stop: the way-back build must get those changes first. The one exception is the opening without internet (TASK-121): take that back first (docs/RELEASE_WAY_BACK_WITH_SHARING_OFF.md; if you read this on `main` after that step, it is done), then go on here.

**Is "sharing OFF" (TASK-124) live? Then this build sends your day to your partner again, also with sharing OFF, at its first opening. Before you go back, open Settings › Partner and press Remove partner if your day must not be seen; connect again after going forward (docs/RELEASE_TASK_124_SHARING_OFF.md, "How to go back").**

1. On `main`, make one merge that takes exactly the files of that branch. Nothing is reverted first:
```
git merge -s ours --no-commit --no-ff origin/way-back-task-128
git read-tree -u --reset origin/way-back-task-128
git commit -m "way back from the storage release"
```
2. Check that the web tree is the one pinned in its ci.yml, then push once.
3. Close all ChronaSense tabs and open the app again. No data has to be changed.

To go forward again, revert that one merge (`git revert -m 1 <that merge>`) and push once. If you go back a second time, git makes an ordinary commit instead of a merge: use `git revert <that commit>`, without `-m 1`. Both ways were rehearsed with git, with the privacy release live first and without it: they give exactly the tested files.

That build was tested with waiting data of all three parts. It sends what waits and takes new presses. A running session that waits behind a press of another device ("Next" above) is not shown there; it is offered again as soon as this version is back. This does not hold for a break, see below. A Focus that another device ended can block new presses there, as in the live version. It does not have the extra room, so when storage is really full, keep the page open. Going forward to this version again works.
- There, My Day keeps showing the old task after a Stop without internet, until the device is online. It has no "Start timer" button in that time; the Start of a planned task works. The live version does this too.
- The end of a break that was not sent yet when you go back: work after that break is not offered again later. Let every device send what waits before you go back, or write that time down. The live version loses it too.
- The end of a break that is already in the list to review is offered there as "Break", though it was work. Do not log it there; log it after going forward, when it has the right name again.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
