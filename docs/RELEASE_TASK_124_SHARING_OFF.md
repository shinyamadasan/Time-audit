# Sharing OFF really stops your day, December 26, 2026 (TASK-124)

Status: built, waits for review and your merge. It goes live after the privacy release. Your logged time, timer and plans are not touched; this changes only what your partner gets.

## What changes
- **With sharing OFF your partner no longer gets** the names of your activities, their times and categories (also what the computer and browser recorded), or your priorities for today and tomorrow.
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
1. Close all ChronaSense tabs and open the app again with internet, on **every** device, both of you.
2. Open Settings › Partner and check the list.

## Known limits
- **A device of yours that still has an older version, also the Android app, sends the old data even with OFF.** Your partner's new version does not show it, but an older version on their side does.
  It is removed at your next change, start, or look at Settings › Partner on an updated device. With both open side by side it can come back.
- A partner on an older version reads "No current update" and "Your partner hasn't shared a day yet", and no totals.
- Turned off without internet: your partner keeps seeing the day until you are back online. The app says so.
- What your partner already saw, or has open on a phone without internet, can not be called back.

## How to go back
Revert the merge on `main` and push; the website is back in about two minutes. No data has to be changed. **After going back, OFF sends activities, times and priorities to your partner again**, from the next time you open the app.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
