# One release with everything that was waiting, December 28, 2026

Status: release candidate on branch `release-integrated-rest`, waiting for review, a full test run and your approval. Not live. Your logged time, your plans and your saved texts are not changed by the update.

This page is enough. The older pages of the single parts give more detail, but **their steps for "The order" and "How to go back" no longer count.**

## The order
1. The privacy release (e83c7159): live since December 28.
2. The time release with its two fixes (f76735f4): approved. Its page is docs/RELEASE_20261228_TIME_AND_STUCK_PHONE.md. Its way back counts only until this release is live.
3. This one, once: on `main`, `git merge --no-ff origin/release-integrated-rest`, check that the web tree is the one pinned in ci.yml, push once. If step 2 changed after f76735f4, stop: this branch must get the change first.

## What changes
- **The app opens without internet**, also a day after your last visit. Start and Stop work there and keep their exact time.
- **With sharing OFF your partner no longer gets your day:** no activities, times, categories or priorities. They read "Not shared". What they still see: today's totals of deep work and waste, whether tomorrow is planned, your name, avatar and time zone, and when your app last updated. With sharing ON nothing changes.
- **A task you move twice stays in the day you chose last**, and Claude and your partner's page can still read your plans afterwards.
- **The planning deadline you saved last counts.**
- **A weekly text is not pushed out by an old one from a device with a wrong clock.** "Save plan" also works when the page moves under your finger. The app says "Not saved" when the device is full.
- With the keyboard: the notice at the bottom no longer covers the Capture field after Tab.

## What to do
1. Close all ChronaSense tabs and open the app again with internet, on **every** device, both of you.
2. Leave it open for about 10 seconds. From then on it opens without internet.
3. Open Settings › Partner and check the list of what your partner sees.
4. Look under Unfinished: a task that was lost by moving it twice is there. Choose a day for it again.
5. Look at the planning deadline in Settings. If it is not the one you want, save it once more.
6. If the app asks about older time ("waiting for your choice"), press "Keep server version" soon. Until then nothing new from that device reaches the others.

**A device that was not updated, also the Android app, still sends your day, even with sharing OFF.** If your day must not be seen before all devices are updated, open Settings › Partner and press Remove partner.

## Known limits
- If you turn sharing off without internet, it counts only once that device is online. If another device of yours sends something new in that same moment, your partner can see your day once more, and for longer if that device loses its connection right then.
- What your partner already saw cannot be called back.
- Changing an old entry and ticking a planned task need internet. Signing in does too.
- If Claude or your partner's page cannot read your plans: find a task that you moved from Unfinished and moved again, and move it to another day once. The same after moving one task on two offline devices. Renaming it or marking it done does not help. A task like that in a day that is over cannot be repaired this way.
- Weekly texts, only after a device with a clock that was ahead: if two devices save without having heard each other, the text that reaches the server last stays, and several saves can win over a later single one. Leaving a review box counts as a save, even when you typed nothing. Look at the text once when both are online.
- A weekly text that you save without internet stays on that device if you close the app before it is online. Save it once more when you are online.
- If you press Stop right after opening the app, "Timer was running" can still appear. Press "No, it was accidental". Your Stop counts, although the app then says "Timer resumed".
- After you correct a clock, close the app and open it again before you save a deadline.
- **The Android app gets none of this** until it has its own new version.

## How to go back
Your time, plans and texts stay, and presses that wait are sent, in every step below. If something else went live after this release, stop and ask first.

**Never just revert this release, and never go back to the time release or something older.** With sharing OFF that version sends your day to your partner again at its first opening, and the copy of the app stays on your devices.

**1. Only the opening without internet makes trouble: the off switch.** In `sw.js` and `www/sw.js` change `OFFLINE_OPENING = true` to `false`, put the two pins from the comment in ci.yml that begins with "Integrated release with only the off switch changed", push once. Everything else stays.

**2. Everything else: the way-back build**, branch `way-back-integrated-rest`. It is the time release with its two fixes, and sharing OFF keeps sending less.
1. If the off switch was pushed: first `git revert <that commit>`, do not push yet.
2. On `main`: `git merge --no-ff origin/way-back-integrated-rest`. If git reports a conflict, stop and ask.
3. Check: `git diff --stat origin/way-back-integrated-rest` prints nothing. Then push once.
4. After about two minutes open the app again with internet, twice.

To go forward again: `git revert -m 1 <that merge>` and push once. To go back a second time: `git revert <the commit that went forward>`. Merging the branch again would change nothing.

**On the way-back build:**
- The app opens only with internet again. A device without internet still opens this release from its own copy until it is online once.
- **Do not change the day of a moved task in the plan's edit form.** It nearly always stops Claude and your partner's page from reading any of your plans. Write a new task on the day you want and remove the old one. If it happened already: go forward again and move that task to another day once.
- A task you moved more than once can often not be moved from Unfinished. The app says it worked, but the task stays. After going forward it can be moved again.
- For the day on which you changed the deadline and the day after, a time you had already replaced can count, so your streak can look different for those two days. It is right again after going forward.
- The old faults of the weekly text and of the notice come back.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
