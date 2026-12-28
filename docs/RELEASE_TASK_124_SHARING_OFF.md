# Sharing OFF really stops your day, December 27, 2026 (TASK-124)

**This part is now in one release with the others: read [RELEASE_INTEGRATED_REST.md](RELEASE_INTEGRATED_REST.md) first. "The order" and "How to go back" there replace the ones on this page.**

Status: release candidate on branch `release-sharing-off`, not live yet. TASK-124 itself is approved (273bb11, review 5f1dbc7); the review of this release found one gap (d914296, M1) and a test run found another (63cfd48); both are closed here. Your logged time, timer and plans are not touched; this changes only what your partner gets.

## The order
1. The privacy release (e83c715).
2. The time release (7559387; docs/RELEASE_TASK_120_STORAGE.md).
3. The opening without internet (8043407; docs/RELEASE_OFFLINE_OPENING.md).
4. Then this one: on `main`, merge `release-sharing-off`, check that the web tree is the one pinned in ci.yml, push once. It contains the three before it, exactly as at these commits, and adds only TASK-124. If one of them changed after that, stop: this branch must get the change first.
5. The planning release comes after this one (docs/RELEASE_TASK_111_114_PLANNING.md). **Once it is live, take it back first** (its page, "How to go back") before any step of "How to go back" below, except the off switch.

## What changes
- **With sharing OFF your partner no longer gets** the names of your activities, their times and categories (also what the computer and browser recorded), or your priorities for today and tomorrow.
- **An old ON on one of your devices does not send your day any more.** If you turned sharing OFF on another device, this one first asks the server. Until it knows, it sends nothing of the day. The versions before could send it for a moment at the start, or when the device was back online.
- **It works by itself.** If sharing is already OFF, or you never chose, the old data is removed from your partner's copy the first time you open the new version with internet.
- **Your partner reads "Not shared"** on your page and on their My Day card, not "nothing done".
- **With sharing ON nothing changes.**
- Settings › Partner lists exactly what your partner can see, for OFF and for ON. The switch is now called "Share my tasks, activities and planning numbers".
- The sign-in page now says: "Your data is private to your Google account. Only a partner you connect can see part of it."

## What your partner still sees with OFF
You have not decided on these yet, so they are as before:
- your deep work and waste time today, only as totals
- if tomorrow is planned
- your name, avatar and time zone, and when your app last updated

## What to do
**First: a device that was not updated can show your day again.** This is true for every device of yours with an older version, also the one that is live today and the Android app.
If that device was offline while you turned sharing off on another one, your partner can see your day again for a moment when it is back online. If its connection drops again right then, your partner can see it for longer: until that device is online again.
So update or open **every** device with internet. If your day must not be seen and you cannot do that, open Settings › Partner and press Remove partner.

1. Close all ChronaSense tabs and open the app again with internet, on **every** device, both of you.
2. Leave it open for about 10 seconds, so that this version also opens without internet.
3. Open Settings › Partner and check the list.

## Known limits
- **A device of yours that still has an older version, also the Android app, sends the old data even with OFF.** Your partner's new version does not show it, but an older version on their side does.
  It is removed at your next change, start, or look at Settings › Partner on an updated device. With both open side by side it often comes back.
- If you turn sharing off on one device without internet and then on again on another one, your partner can miss your day for a moment when the first device is back online. It comes back by itself.
- A partner on an older version reads "No current update" and "Your partner hasn't shared a day yet", and no totals.
- Turned off without internet: your partner keeps seeing the day until you open the app with internet. The app says so. This also works when the app was opened from its stored copy.
- If you turn sharing off without internet, and another device of yours sends something new in the same moment in which this goes through, your partner can see your day once more for a moment. If that device loses its connection right then, it is longer: until it is online again.
- A device without internet still opens the version before from its own copy until it is online once.
- What your partner already saw, or has open on a phone without internet, can not be called back.

## How to go back
Never revert the older releases one by one, and never go back to a version older than the time release: it cannot read a Start or Stop that still waits on a device. In all cases logged time stays. If something else went live after this release, stop and ask first. Take the case that fits.

**Before you go back, in every case: the same warning as under "What to do".** A device with an older version can show your day again after it was offline, for a moment, or for longer if its connection drops again, although you turned sharing off on another device. After A or C all your devices have an older version again. If your day must not be seen, remove the partner first.

**Before A or C.** **First, if your day must not be seen: open Settings › Partner on the version that is live now and press Remove partner.** The build that you go back to sends your day again with sharing OFF, at its first opening, before you can reach Settings. Connect again after going forward.

**Before A or B, if the off switch was pushed before** (step 1 of docs/RELEASE_OFFLINE_OPENING.md): first `git revert <the off switch commit>`, do not push yet, then go on with the step. Without this, git stops with a conflict in ci.yml.

**A. Only this release (sharing).** `git revert -m 1 <the merge of this release>` on `main`, check that `git diff --stat origin/release-offline-opening` prints nothing, push once. Opening without internet stays.
**Your partner gets activities, times and priorities again with OFF**, from the next time you open the app: do "Before A or C" first. To go forward again, revert that revert.

**B. The opening without internet.** Sharing OFF keeps sending less.
- First try the off switch (docs/RELEASE_OFFLINE_OPENING.md, step 1). Use the two pins in the comment in ci.yml that begins with "TASK-124 with only the off switch changed".
- If that is not enough: revert the off switch commit first (above), then `git merge --no-ff origin/way-back-with-sharing-off` on `main`. Nothing else is reverted. Check that `git diff --stat origin/way-back-with-sharing-off` prints nothing, push once, and open the app with internet twice.
  To go forward again: `git revert -m 1 <that merge>`.
- **Do not use `way-back-offline-opening` any more once this is live.** It was made without this release: sharing OFF would send your day again.

**C. The time release (storage, check-in, second device).** Do "Before A or C" first, then B with the branch. The build that undoes the time release is `way-back-task-128` (08abd2d; steps in docs/RELEASE_TASK_120_STORAGE.md). **It was made without this release, so with OFF your partner gets your day again.**
A version of it that keeps sharing OFF does not exist yet. Ask for it first if you can wait.

All steps of A, B and C were rehearsed with git, A and B also after the off switch; each gives exactly the files named.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
