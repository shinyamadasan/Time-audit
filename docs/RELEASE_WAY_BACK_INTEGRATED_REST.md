# The way back from the one release with everything that was waiting

Status: prepared on `way-back-integrated-rest`, not live. Use it only when `release-integrated-rest` is live and has to be taken back. If only the opening without internet makes trouble, use the off switch instead (docs/RELEASE_INTEGRATED_REST.md in the release, "How to go back", step 1).
It replaces `way-back-with-sharing-off` and `way-back-offline-opening`. Do not use those two after that release.

## What it is
The time release with its two fixes (f76735f4: TASK-120, 127, 128, 133 and 135), sharing OFF with its fixes (TASK-124), and the `sw.js` of the opening without internet, switched off. That `sw.js` deletes the copy of the app (about 4 MB) on each device.
Not in it: opening without internet, the planning fixes, the weekly text, and the notice that covers the Capture field.

## Why not just revert the release
A revert gives the time release itself. With sharing OFF it sends your day to your partner again, and the copy of the app stays on your devices.

## Before you go back
**A device that was not updated can show your day again**, also the Android app. If your day must not be seen and you cannot open every device with internet first, open Settings › Partner and press Remove partner.

## How to release it
No data has to be changed.
1. If the off switch was pushed: first `git revert <that commit>`, do not push yet.
2. On `main`: `git merge --no-ff origin/way-back-integrated-rest`. If git reports a conflict, or something else went live after the release, stop and ask.
3. Check: `git diff --stat origin/way-back-integrated-rest` prints nothing. Then push once.
4. After about two minutes open the app again with internet, twice.

To go forward again: `git revert -m 1 <that merge>` and push once.
To go back a second time: `git revert <the commit that went forward>`. Merging the branch again would change nothing.

## What people notice
- Logged time, plans, deadlines and weekly texts stay as they are. What waits is kept, also behind older time that waits for your choice, and is sent with its own time.
- Sharing OFF keeps sending only the totals.
- The app opens only with internet again, or within about 10 minutes of the last visit. A device without internet still opens the release from its own copy until it is online once.
- **Do not change the day of a moved task in the plan's edit form.** It nearly always stops Claude and your partner's page from reading any of your plans. Write a new task on the day you want and remove the old one. If it happened already: go forward again and move that task to another day once.
- A task you moved more than once can often not be moved from Unfinished. The app says it worked, but the task stays. After going forward it can be moved again.
- For the day on which you changed the deadline and the day after, a time you had already replaced can count, so your streak can look different for those two days. It is right again after going forward.
- A weekly text from a device with a wrong clock can push out a newer one again, and "Save plan" can miss a press when the page moves.

If the time release must go back too, ask first: a build for that which keeps sharing OFF does not exist.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts, the live database and GitHub Pages itself.
