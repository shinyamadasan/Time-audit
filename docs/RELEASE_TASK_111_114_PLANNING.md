# Two planning fixes, December 26, 2026 (TASK-111, TASK-114)

Status: built, waiting for review and your approval. Not live. Your logged time, timer and finished days are not touched.

## What changes
- **A task you move twice stays in the day you chose last.** Before, a task moved from Unfinished to tomorrow and then to today could be in neither day, while the app said it had worked.
- **The planning deadline you saved last counts.** Before, saving 20:00 and then 07:00 on the same morning gave 07:00 that day and 20:00 on every later day.
  A time you saved by mistake and corrected before it started does not count at all.
- After a task is moved from Unfinished a second time, Claude and your partner's page can still read your plans. Before, that could stop with an error.
  It can still happen after you move such a task to another day in the plan's own edit form. That is a separate fix (TASK-129).
- Saving the same deadline twice no longer gives an error.

## What to do
1. Close all ChronaSense tabs and open the app again with internet, on every device.
2. Look under Unfinished. A task that was lost this way is there. Choose a day for it again.
3. Look at the planning deadline in Settings. If the time is not the one you want, save it once more.

## Good to know
- If the old time comes first today, it still counts today. The new time then starts tomorrow, and Settings says so.
- **Save the deadline on the website.** A deadline saved in the Android app, or on a device that is not updated, can still lose to an older one, as today.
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
