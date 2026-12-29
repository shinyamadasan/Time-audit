# Release: two tabs in the same instant, and Stop during a switch (TASK-140)

Status: candidate on `task-140-two-tabs`, not live. Built on TASK-135. Your entries are not changed.

## What was wrong
- With the app open in two tabs, two presses in the same instant (for example Stop in both) could lock the app: every later press was refused. Offline it stayed locked. The live version does this too.
- "Take over" on the phone, just when the PC stopped or switched, could lock the phone until the PC started something new.
- Stop on the phone, just when the PC switched to another task, ended the new task and logged its time under the old name.

## What changes
- Of two presses in the same instant the first one counts, in every tab. The other one is kept for review, and minutes that nobody has are offered with "Log this time".
- A device that was locked like this works again when it opens this version.
- Stop ends only the task that your screen showed. If the PC had already gone on, the phone says: "Not stopped: PC went on with ..., and it is still running. Press Stop again to end it." The line stays until you archive it or that task ends.

## Known limits
- If both presses fall in the same thousandth of a second, chance decides which one counts. It is the same one everywhere.
- A tab that still has the older version refuses presses while such a pair waits. Close or reload it.
- Not tested on a real phone. The Android app does not have this until it gets its own new version.

## How to go back
Nothing new is stored. The steps in [RELEASE_TASK_120_STORAGE.md](RELEASE_TASK_120_STORAGE.md) stay the same. The older version refuses presses while a pair waits and loses nothing. Send everything before you go back: a Stop that still waits is handled there in the old way.
