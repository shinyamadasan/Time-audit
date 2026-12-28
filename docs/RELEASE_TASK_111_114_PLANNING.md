# Three planning fixes, December 28, 2026 (TASK-111, TASK-114, TASK-129)

**This part is now in one release with the others: read [RELEASE_INTEGRATED_REST.md](RELEASE_INTEGRATED_REST.md) first. "The order" and "How to go back" there replace the ones on this page.**

Status: release candidate on branch `release-planning`, waiting for review and your approval. Not live. Your logged time and timer are not touched. No stored day is rewritten by the update itself.

## The order
1. The privacy release, the time release, the opening without internet, and then "sharing OFF" (68c02915; docs/RELEASE_TASK_124_SHARING_OFF.md, "The order").
2. Then this one: on `main`, `git merge --no-ff origin/release-planning`, check that the web tree is the one pinned in ci.yml, push once. It contains the four before it, exactly as at that commit, and adds only the planning fixes. If one of them changed after that, stop: this branch must get the change first.

**With sharing OFF, an updated device sends nothing of a moved or missed task to your partner.** That is tested together with this release. Your partner can still see it in these cases:
- **A device of yours with an older version, also the Android app, still sends your day**, moved tasks too, although sharing is OFF.
- If you turn sharing off without internet, it counts only once that device is online.
- If another device of yours sends something new in the same moment in which such an OFF goes through, your partner can see your day once more for a moment. If that device loses its connection right then, it is longer: until it is online again.

If your day must not be seen, open Settings › Partner and press Remove partner. More is on the page of "sharing OFF"; the last case is in DECISIONS #87, "Not cured".

## What changes
- **A task you move twice stays in the day you chose last.** Before, a task moved from Unfinished to tomorrow and then to today could be in neither day, while the app said it had worked.
- **The planning deadline you saved last counts.** Before, saving 20:00 and then 07:00 on the same morning gave 07:00 that day and 20:00 on every later day.
  A time you saved by mistake and corrected before it started does not count at all.
- After a task is moved from Unfinished a second time, Claude and your partner's page can still read your plans. Before, that could stop with an error.
- **The same is true when you change the day of such a task in the plan's own edit form.** Before, that one change could stop Claude and your partner's page from reading any of your plans.
- **One case remains: a task moved on two offline devices needs one more move.** You move the same task on two devices while they have no connection to each other. Claude and your partner's page can then not read your plans until you move that task to another day once more. Renaming it or marking it done does not help. The app itself shows the task in one day.
- Saving the same deadline twice no longer gives an error.

## What to do
1. Close all ChronaSense tabs and open the app again with internet, on every device.
2. Look under Unfinished. A task that was lost this way is there. Choose a day for it again.
3. Look at the planning deadline in Settings. If the time is not the one you want, save it once more.
4. If Claude or your partner's page cannot read your plans now: find a task that you moved from Unfinished and then moved again, or that you took along with "Carry to tomorrow" and then moved, and **move it to another day once**. Renaming it or marking it done is not enough. Do the same for other tasks like it. You can move it back afterwards.

## What is not repaired by itself
- **Plans that were already stored wrongly are repaired only when you move that task again**, to another day, on an updated device that has loaded your plans.
- A task like that in a day that is over, which the app no longer lets you change, cannot be repaired this way. That needs a later change on the server.
- A device or Android app with the old version can still store a wrong move.

## Good to know
- If the old time comes first today, it still counts today. The new time then starts tomorrow, and Settings says so.
- **Devices that are not updated, and the Android app, can still lose a deadline.** The one you saved last there can lose to an older one, as today. Save the deadline on the website, on an updated device.
- If a device's clock is wrong, the app uses the server's time as soon as it has internet. **After you correct a clock, close the app and open it again before you save a deadline.** Otherwise the deadline can start days too late. A deadline saved without internet on a device whose clock is ahead can start too late; save it again with internet.
- If you saved a deadline without internet, it counts from the moment you saved it. When it arrives on your other device, days since then can change there.
- A device that is not updated yet can still lose a moved task. It is then under Unfinished.
- A task moved on another device to a day after tomorrow can show under Unfinished here until you open the app again. This is as before.
- If you took a moved task off a day before the deadline and choose it again later, that finished day can change from "missed" to "made" in your streak. The app does this today too. With this update it can also happen in cases where the app now loses the task.
- **A small, lasting addition to your stored data.** Each deadline you save now also notes when it was saved, and sometimes it is stored a second time so that older versions use the right one. This stays, also if you go back. Nothing already stored is changed.
- **The phone app (Android) is not included.** It needs its own new version.
- Leave the app open for about 10 seconds with internet after the update, on every device. Until then the version before opens when there is no internet.

## How to go back
**Going back is safe for your data.** You are then on "sharing OFF" (68c02915). Logged time, plans and moved tasks stay as they are, and sharing OFF keeps sending less. No special build is needed. If something else went live after this release, stop and ask first.

If the off switch for opening without internet was pushed, first `git revert <that commit>` and do not push yet. Without this, git stops with a conflict in ci.yml.
1. On `main`: `git revert -m 1 <the merge of this release>`.
2. Check: `git diff --stat 68c02915` prints nothing. Then push once.
3. After about two minutes open the app again with internet.

To go forward again: `git revert <that commit>` and push once.

**What you get back with the older version:**
- A task you moved more than once can often not be moved from Unfinished any more. The app says it worked, but the task stays under Unfinished. Write it as a new task. After going forward it can be moved again.
- For the day on which you changed the deadline, and the day after, a time you had already replaced can count. So your streak can show something else for those two days. It is right again after going forward. If a wrong time stays longer, save the deadline once more.
- **Do not change the day of a moved task in the plan's edit form.** It nearly always stops Claude and your partner's page from reading any of your plans (272 of 315 tries).
  Instead, write a new task on the day you want and remove the old one. That works.
  If you changed the day already, this does not help any more, and nothing on the older version does. Go forward again and move that task to another day once.

**Going back further** (opening without internet, sharing, the time release): always do the three steps above first, then the page of that release. Never merge `way-back-with-sharing-off` or revert "sharing OFF" while this release is live: git stops with conflicts.

**Only the off switch for opening without internet** (docs/RELEASE_OFFLINE_OPENING.md, step 1) also works with this release live. Use the two pins in the comment in ci.yml that begins with "Planning release with only the off switch changed".

All of this was rehearsed with git, and going back and forward also in a real browser.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
