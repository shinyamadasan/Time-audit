# The way back from the opening without internet (TASK-121), when sharing OFF (TASK-124) is live

**Replaced by [RELEASE_WAY_BACK_INTEGRATED_REST.md](RELEASE_WAY_BACK_INTEGRATED_REST.md) once the one release with everything is live.**

Status: prepared on `way-back-with-sharing-off`, not live. Use it only when `release-sharing-off` is live and the opening without internet has to be taken back. Before that release is live, use `way-back-offline-opening`. If the off switch is enough, use that (docs/RELEASE_OFFLINE_OPENING.md in the release, step 1, with the pins that are named for TASK-124).

## What it is
The time release (TASK-120, 127 and 128, at 7559387; its app files are those of the approved e6e898c), with TASK-124 (273bb11: sharing OFF sends no day; also with the fixes after the review of the release and for a device that comes back online) and one other file: `sw.js` of the opening without internet, switched off (`OFFLINE_OPENING = false`). It deletes the copy of the app (about 4 MB) on each device. The `sw.js` of the time release itself would leave it there.

## Before you go back
**A device that was not updated can show your day again.** This is true for every device of yours with a version older than the sharing release, also the one that was live before it and the Android app.
If that device was offline while you turned sharing off on another one, your partner can see your day again for a moment when it is back online. If its connection drops again right then, your partner can see it for longer: until that device is online again.
This build itself does not send your day again in this way (one rare case remains, see "What people notice"). So update or open **every** device with internet. If your day must not be seen and you cannot do that, open Settings › Partner and press Remove partner before you go back.

## How to release it
No data has to be changed. **If the off switch was pushed before, first `git revert <the off switch commit>` and do not push yet**; without this, git stops with a conflict in ci.yml. Nothing else is reverted.
1. On `main`: `git merge --no-ff origin/way-back-with-sharing-off`. If git reports a conflict, or something else went live after the release, stop and ask.
2. Check: `git diff --stat origin/way-back-with-sharing-off` prints nothing. Then push once.
3. After about two minutes open the app again with internet, twice.

To go forward again: `git revert -m 1 <that merge>` and push once.
If you must go back a second time after that: revert the commit that went forward (`git revert <that commit>`). Merging the branch again would change nothing.
If the time release must go back too: that build (`way-back-task-128`) was made without TASK-124, so with sharing OFF your partner gets your day again, at its first opening, before you can reach Settings, and also when a device was offline for a while. **If your day must not be seen, first open Settings › Partner on the version that is live now and press Remove partner.** Connect again after going forward. Then do the steps above, then those in docs/RELEASE_TASK_120_STORAGE.md.

## What people notice
- Sharing OFF keeps sending only the totals.
- If sharing is turned off without internet, and another device of the same person sends something new in the same moment in which this goes through, the partner can see the day once more for a moment. If that device loses its connection right then, it is longer: until it is online again.
- If sharing is turned off on one device without internet and then on again on another one, the partner can miss the day for a moment when the first device is back online. It comes back by itself.
- The app opens only with internet again, or within about 10 minutes of the last visit.
- A page that is open goes on, and is on this build after its next reload.
- A device without internet still opens the release from its own copy until it is online once, also a day later. What is pressed there is kept and sent with its own time.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and GitHub Pages itself.
