# Two planning fixes, December 26, 2026 (TASK-111, TASK-114)

Status: built, waiting for review and your approval. Not live. Your logged time, timer and finished days are not touched.

## What changes
- **A task you move twice stays in the day you chose last.** Before, a task moved from Unfinished to tomorrow and then to today could be in neither day, while the app said it had worked.
- **The planning deadline you saved last counts.** Before, saving 20:00 and then 07:00 on the same morning gave 07:00 that day and 20:00 on every later day.
- Saving the same deadline twice no longer gives an error.

## What to do
1. Close all ChronaSense tabs and open the app again with internet, on every device.
2. Look under Unfinished. A task that was lost this way is there. Choose a day for it again.
3. Look at the planning deadline in Settings. If the time is not the one you want, save it once more.

## Good to know
- A deadline that has already passed today still counts for today. The new time then starts tomorrow, and Settings says so.
- If you saved a deadline without internet, it counts from the moment you saved it. When it arrives on your other device, days since then can change there.
- A device that is not updated yet can still lose a moved task. It is then under Unfinished.
- A task moved on another device to a day after tomorrow can show under Unfinished here until you open the app again. This is as before.
- **The phone app (Android) is not included.** It needs its own new version.

## How to go back
Revert the release merge on `main` and push; the website is back in about two minutes. No data has to be changed: moved tasks stay in their day. A deadline changed twice in one morning on one device also stays right,
except that one day can use the time from before. If the two times were saved on two devices that had no connection, the older app can show the wrong one again; save the time once more.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
