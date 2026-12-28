# Release: Stop keeps its time while old entries wait (TASK-135)

Status: candidate on `task-135-stop-while-old-entries-wait`, not live. Built on TASK-133. Your entries are not changed.

## What was wrong
If the app still had old entries that need your decision, it refused Start and Stop. If you pressed Stop at 9:10, decided later and pressed Stop again at 9:20, 20 minutes were logged instead of 10. The live version does this too.

## What changes
- Start, Stop, and the end of Away, a break or Focus are kept with their own time, also if you close the app.
- After your decision they are sent. 9:10 stays 9:10.
- If another device ended the session first, minutes that no device has are offered with "Log this time".
- The app says "waiting for your choice".
- A second fault is cured, with or without old entries: if you pressed Stop or "Take over" on the phone just when the PC checked in, the phone could refuse every further press. A phone that is stuck like that now works again when it opens this version.

## What to do
Decide soon: press "Keep server version". The old entries that are not online are then not used; nothing online is changed. Until you decide, your other devices do not see what you press here.

## If you stop the PC's session on the phone
The PC does not know it until you decide, and goes on counting. After your decision the session ends at the moment you pressed Stop on the phone. What the PC counted after that is not logged and not offered. If you did work on at the PC, log that time yourself.

## Known limits
- While old entries wait you still cannot switch tasks, start Away, a break or Focus, log by hand or edit. The app says so, and the running session goes on. Use Stop, then Start.
- If the old entries turn up the very first time the app loads your time on a device, Start and Stop are still refused until you decide.
- Not tested on a real phone. The Android app does not have this until it gets its own new version.

## How to go back
Nothing new is stored. The steps in [RELEASE_TASK_120_STORAGE.md](RELEASE_TASK_120_STORAGE.md) stay the same. A Stop that still waits is sent there after your decision, with the right time.
