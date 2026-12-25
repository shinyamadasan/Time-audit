# Opening without internet, December 25, 2026 (TASK-121)

Status: ready for review, not live yet. Your logged time, timer, plans and numbers are not touched.

## What is new
- **The app opens without internet**, also a day after your last visit and after restarting the browser. You see your entries and the running timer. Start and Stop pressed without internet are kept and sent when you are online again, with the exact times (one exception, see Known limits).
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
- **A Stop after a check-in is not kept without internet.** If a check-in (the end of a 30-minute block) came due while you were offline, the app does not take the next Stop: the timer runs on and the screen says
  "Accounting is unconfirmed". Press Stop again when you are online and correct the end time. The app already did this before, in a tab that lost its connection. It needs its own repair.
- Signing in needs internet.
- Plan ticks still need internet, as before.
- If the device is almost full, the copy is not kept and the app opens as it did before.
- **The phone app (Android) is not included.** It already has its files on the phone.

## How to go back
1. Best: in `sw.js` and `www/sw.js` change `OFFLINE_OPENING = true` to `false` and push. At the next opening online the copy is deleted and everything works as before.
2. Or revert the release merge on `main`. The effect is gone too, but about 4 MB of unused files stay in the browser.

Either way your data stays as it is.

## Not tested
A real phone, Safari, Firefox, real accounts, and the live website itself.
