# Opening without internet, December 26, 2026 (TASK-121, with TASK-120, TASK-127 and the privacy release)

Status: release candidate on branch `release-offline-opening`, not live yet. What is already logged is not changed.

**It is one release with three others:** the privacy release, the full storage (TASK-120) and the check-in without internet (TASK-127). They go live together. Their part is described in docs/RELEASE_TASK_120_STORAGE.md. This page is about opening the app without internet, and about going back.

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
**Never go back to a plain earlier version.** It cannot read a Start or Stop that still waits on a device behind a check-in or an end, and would stop saving time there. There are two safe steps; take the first that is enough. In both, all logged time stays, and what waits is sent.

**1. Only the opening without internet makes trouble: the off switch.**
In `sw.js` and `www/sw.js` change `OFFLINE_OPENING = true` to `false`, update the two pins in ci.yml (the new values are in the comment above them), push. At the next opening with internet, sometimes the one after it, the copy is deleted. The app then opens as it does today; everything else in the release stays.
Our tests for opening without internet fail while it is off. That is expected.

**2. The time tracking makes trouble too: the prepared way-back build.**
On `main`, merge the branch `way-back-offline-opening` (one merge, nothing to revert), check that the web tree is the one pinned in its ci.yml, push once. Then close all ChronaSense tabs and open the app again with internet. That build is the privacy release plus what is needed to read, show and send what waits. It also deletes the copy.
- A device without internet still opens this release from its own copy until it is online once. What you press there is kept and sent.
- With that build, after a Stop without internet, My Day keeps showing the old task until you are online. The live version does this today.
- To go forward again: revert that merge (`git revert -m 1 <that merge>`) and push. The copy is stored again.
- If something else went live after this release, stop: the way-back build must get those changes first.

Both steps were tried in a real browser with the copy stored and presses waiting, and step 2 with git as well. Details: docs/RELEASE_WAY_BACK_OFFLINE_OPENING.md on that branch.

## Not tested
A real phone, Safari, Firefox, real accounts, and the live website itself.
