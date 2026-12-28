# Opening without internet, December 27, 2026 (TASK-121)

**This part is now in one release with the others: read [RELEASE_INTEGRATED_REST.md](RELEASE_INTEGRATED_REST.md) first. "The order" and "How to go back" there replace the ones on this page.**

Status: release candidate on branch `release-offline-opening`, not live yet. What is already logged is not changed.

## The order
1. First the privacy release.
2. Then the time release (branch `task-128-overtaken-start`: full storage, check-in without internet, second device; docs/RELEASE_TASK_120_STORAGE.md). Without it, this release would show a question that cannot be answered offline.
3. Then this one: on `main`, merge `release-offline-opening`, check that the web tree is the one pinned in ci.yml, push once. It adds only the opening without internet. This branch contains the time release up to 7559387 (its app files are those of the approved e6e898c; the commit after it, 20a79f7, is only its review record). If the time release changed after that, stop: this branch must get the change first.

## What is new
- **The app opens without internet**, also a day after your last visit and after restarting the browser. You see your entries and the running timer. If the app was closed for more than 2 minutes while a timer ran, it asks "Timer was running", as it does online; both answers work.
  Start and Stop pressed without internet are kept and sent when you are online again, with the exact times.
- **On a network that connects but never answers** (hotel, café, train) the app opens after about 35 seconds. Before, it stayed blank.
- **Signed out and without internet**, the sign-in screen says so.

## How it works
Each time you open the app online, the browser keeps one copy of the app's own files, about 4 MB. The internet always comes first: the copy opens only when there is no answer within 4 seconds. Your data and your sign-in are not in the copy.

## What to do
Open the app once with internet and leave it open for about 10 seconds. From then on it opens without internet. The same after each update: until you have done that, the previous version opens offline.

## What stays the same
- Online you always get the newest version.
- Sounds, notifications, and everything you have saved.

## Known limits
- **Changing an old entry needs internet.** Without it the app does not take the change and only says "Checking your confirmed time". Make the change again when you are online.
- If the browser itself crashes, or the device loses power, within about a minute after a Stop without internet, that Stop can be lost. This was so before.
- Signing in needs internet.
- Plan ticks still need internet, as before.
- If the device is almost full, the copy is not kept and the app opens as it did before.
- **The phone app (Android) is not included.** It already has its files on the phone.

## How to go back
Never go back to a version older than the time release: it cannot read a Start or Stop that still waits on a device, and would stop saving time there. In all steps below, logged time stays and what waits is sent. Take the first step that is enough.

**1. The off switch.** In `sw.js` and `www/sw.js` change `OFFLINE_OPENING = true` to `false`, update the two pins in ci.yml (the new values are in the comment above them), push. At the next opening with internet, sometimes the one after it, the copy is deleted and the app opens as it did before this release.
Our tests for opening without internet fail while it is off. That is expected.

**2. Take this release back.** You are then on the time release again. If the off switch (step 1) was pushed, first `git revert <that commit>` and do not push yet; without this, git stops with a conflict in ci.yml.
**Is the release "sharing OFF" (TASK-124) live too? Then use the branch `way-back-with-sharing-off` in place of `way-back-offline-opening`** (docs/RELEASE_TASK_124_SHARING_OFF.md, B). The older branch would send your day to your partner again.
1. On `main`: `git merge --no-ff origin/way-back-offline-opening`. Nothing is reverted first. If git reports a conflict, or something else went live after this release, stop and ask.
2. Check: `git diff --stat origin/way-back-offline-opening` prints nothing. Then push once.
3. After about two minutes open the app again with internet, twice.

The copy on each device is deleted too. A device without internet still opens this release from its own copy until it is online once; what you press there is kept and sent.
To go forward again: `git revert -m 1 <that merge>` and push. The copy is stored again.
If you must go back a second time after that: revert the commit that went forward (`git revert <that commit>`). Merging the branch again would change nothing.

**3. The time release must go back too.** Do step 2 first, then the steps in docs/RELEASE_TASK_120_STORAGE.md (branch `way-back-task-128`).
Is "sharing OFF" (TASK-124) live? Then this build sends your day to your partner again, also with sharing OFF, at its first opening. **Before you go back, open Settings › Partner and press Remove partner** if your day must not be seen; connect again after going forward (docs/RELEASE_TASK_124_SHARING_OFF.md, "How to go back").

All steps were rehearsed with git. Steps 1 and 2 were also tried in a real browser with the copy stored and presses waiting, and so was step 3 for a device that skipped step 2.

## Not tested
A real phone, Safari, Firefox, real accounts, and the live website itself.
