# Privacy release, December 25, 2026 (TASK-118 and TASK-123)

Status: candidate on `release/20261225c-privacy`, built on the live version 6ae42cb (the morning in My Day). Not live yet. Your logged time, timer and plans are not touched.

## What changes
- **Settings now says exactly what your partner can see.** The old text was wrong: with sharing OFF your partner also saw your timeline and more. What is sent does not change; the text is now true.
  It says "Saved" only when the server has your choice.
- **Once the server has your sharing OFF, it stays OFF, if all your devices use this version.** Before, a name such as "Email / admin" could stop all your settings from being sent, and another device could turn sharing ON again without telling you.
- **Settings changed on the website reach your other devices again**, whatever an activity is called. If something could not be sent, the website says so and tries again by itself.
- All of this is for the website. **The Android app does not have it yet** (see below).

## What to do
1. **Every computer and browser:** close all ChronaSense tabs, open the app again with internet, and wait until it says connected.
2. **Android app:** it does not update with the website. It needs a new app version (a separate step). Until then:
   - **Turn sharing on and off only on the website.** An OFF pressed in the old app may reach nobody: the app shows OFF and says nothing, and your partner still sees your full list.
   - **The old app can turn sharing ON again**, until an updated device opens. If sharing must stay OFF, do not open the old app.
   - The old app still shows the old, wrong text about what your partner sees, and other settings changed there may not be sent.
3. When all devices are updated: open Settings, look at the partner card and set the tick the way you want it. Do this with internet.

## What may look different after the first start
- **Sharing may be OFF.** If any device had it OFF, it is OFF everywhere, even if you wanted ON. Tick it again if you want it.
- Goals, reminders and other settings come from the device that changed them last. Check your time zone and goals once.
- A removed preset or budget may come back once. Remove it again.
- "Missing from your newest schedule: ..." names blocks that only one device had. Press "Add back" or "Dismiss".
- ON pressed without internet may not hold, if another device had turned it OFF. The website usually tells you. Look at the tick.
- If a device is full and your sharing choice has not reached the server, it says so. Keep it open and online until Settings says "Saved".

## How to go back
Revert the release merge on `main` and push; the website is back in about two minutes. Do not change any data. Tested with 50cf576, which saves settings with the same code as the live version: it opens with all settings, and going forward again works.
After going back, the old faults are back too: check the partner tick on every device.

## Not tested
A real phone, the Android app, Safari, Firefox, a screen reader, real accounts and the live database.
