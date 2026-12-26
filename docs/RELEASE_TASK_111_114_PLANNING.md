# Three planning fixes, December 26, 2026 (TASK-111, TASK-114, TASK-129)

Status: built, waiting for review and your approval. Not live. Your logged time, timer and finished days are not touched.

## What changes
- **A task you move twice stays in the day you chose last.** Before, a task moved from Unfinished to tomorrow and then to today could be in neither day, while the app said it had worked.
- **The planning deadline you saved last counts.** Before, saving 20:00 and then 07:00 on the same morning gave 07:00 that day and 20:00 on every later day.
  A time you saved by mistake and corrected before it started does not count at all.
- After a task is moved from Unfinished a second time, Claude and your partner's page can still read your plans. Before, that could stop with an error.
- **The same is true when you change the day of such a task in the plan's own edit form.** Before, that one change could stop Claude and your partner's page from reading any of your plans.
- **One case remains:** you move the same task on two devices while they have no connection to each other. Claude and your partner's page can then not read your plans until you move that task to another day once more. The app itself shows the task in one day.
- Saving the same deadline twice no longer gives an error.

## What to do
1. Close all ChronaSense tabs and open the app again with internet, on every device.
2. Look under Unfinished. A task that was lost this way is there. Choose a day for it again.
3. Look at the planning deadline in Settings. If the time is not the one you want, save it once more.

4. If Claude or your partner's page cannot read your plans now: open a task that you once moved from Unfinished and then to another day, and change it once (move it, rename it or mark it done). That repairs this task. Do the same for other tasks like it.

## What is not repaired by itself
- Plans that were already stored wrongly stay as they are until you change that task yourself, on an updated device that has loaded your plans.
- A task like that in a day that is over, which the app no longer lets you change, cannot be repaired this way. That needs a later change on the server.
- If the task was moved on two devices without a connection, changing its name is not enough. Move it to another day.
- A device or Android app with the old version can still store a wrong move.

## Good to know
- If the old time comes first today, it still counts today. The new time then starts tomorrow, and Settings says so.
- **Save the deadline on the website.** A deadline saved in the Android app, or on a device that is not updated, can still lose to an older one, as today.
- If a device's clock is wrong, the app uses the server's time as soon as it has internet. A deadline saved without internet on a device whose clock is ahead can start too late; save it again with internet.
- If you saved a deadline without internet, it counts from the moment you saved it. When it arrives on your other device, days since then can change there.
- A device that is not updated yet can still lose a moved task. It is then under Unfinished.
- A task moved on another device to a day after tomorrow can show under Unfinished here until you open the app again. This is as before.
- Each saved deadline now also notes when it was saved. Nothing already stored is changed.
- **The phone app (Android) is not included.** It needs its own new version.

## How to go back
This is right for this release alone. If it goes live together with other changes, this part must be worked out again first.

Revert the release merge on `main` and push; the website is back in about two minutes. No data has to be changed: moved tasks stay in their day. A deadline changed twice in one morning on one device also stays right,
except that the day of the change and the day after can use a time you had already replaced. If the two times were saved on two devices that had no connection, the older app can show the wrong one again; save the time once more.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
