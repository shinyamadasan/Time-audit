# Release: three small fixes

Status: candidate on branch `release-small-fixes`, reviewed, waiting for a green test run and your approval. Not live. It goes on top of the release of December 29 (55006e1b). Your logged time, plans and texts are not changed.

This page is enough. The older page of the first part (RELEASE_TASK_140) no longer counts for "How to go back".

## What gets better
- **The app in two tabs.** Two presses in the same instant, or a quick save in one tab and a check-in in the other, no longer lock the app (three rarer pairs still do, see Known limits). The first press counts. The other one is kept for review, and minutes that nobody has are offered with "Log this time". A device that was locked like this works again when it opens this version.
- **Stop ends only the task that your screen showed.** If the PC had just gone on with something else, the phone says: "Not stopped: PC went on with ..., and it is still running. Press Stop again to end it." The line goes when that task ends, or when you archive it.
- **Your partner no longer sees a total that is too low for a moment**, for example 0 after you open the app on a new device. Turning sharing OFF still removes the day at once.
- **Focus keeps your lengths.** After the app is closed or reloaded, the next round and its break last as long as you chose, not 25 and 5 minutes.

## What to do
Close all ChronaSense tabs and open the app once with internet, on every device. Leave it open for about 10 seconds.

## Known limits
- **Three rare pairs can still lock the app**, when they fall in the same instant in two tabs: Undo of a quick save and a check-in; a quick save and a block that the app logs by itself from PC time; a check-in and such a block. The app then refuses new presses. No minute is lost: press "Keep server version" and go on. Today's version does the same, and it has its own task.
- If two presses fall in the same thousandth of a second, chance decides which one counts. It is the same one everywhere.
- A tab that still has the older version can refuse presses until you close or reload it.
- Focus lengths after a reload: on another device, after "Take over", and when the app cannot tell whether the round was a learning session, the form shows 25 and 5 as before. Check the length before you start.
- If a device cannot read your entries from the server, your partner keeps seeing the last total until it can.
- After a quick save and a switch on the PC, "Take over" on the phone can keep an older start of the session in the background. The minutes that are logged are right. This is not new and has its own task.
- If you open the app without internet during Focus, the clock can stand at 0:00 when the round is over. The round is logged with its right time once you are online, and the break starts then. This is not new and has its own task.
- **The Android app gets none of this** until it has its own new version.
- If someone never logged anything, their partner reads "Partner" in Settings, not the name. This is not new and has its own task.

## How to go back
Nothing new is stored, so your time, plans and texts stay. Going back gives the release of December 29. If something else went live after this release, stop and ask first.

1. If you can: open the app with internet on each device until nothing says "waiting" or "saving", and close the other tabs.
2. The way back is ready as a branch, `rollback/20261229b-small-fixes`: one commit on top of this release, with all files as they were on December 29.
   `git fetch origin`
   Check: `git diff --stat 55006e1b origin/rollback/20261229b-small-fixes` prints nothing.
   `git push origin origin/rollback/20261229b-small-fixes:refs/heads/main`
3. If git refuses the push, something else is on `main`. Do not force it. Stop and ask.
4. After about two minutes open the app again with internet, twice.

To go forward again: on an up-to-date `main`, `git revert` the one commit of that branch (the newest one on `main`) and push once. To go back a second time: `git revert` the commit that went forward.

- A normal Stop or Start that still waits is sent there with its right time. Sharing OFF stays OFF there, also when you had just pressed it.
- Two presses of the same instant that still wait on a device make it refuse new presses there. They are not lost: going forward again sends them. A Stop pressed on the phone just when the PC switched does more harm there: it can **end the PC's new task** and log its time under the old name. That is why step 1 comes first.
- The old faults come back: the lock with two tabs, the total that is too low for a moment, and the 25 minutes.

**Never go straight to the time release (f76735f4) or older, and never use `way-back-task-128`.** With sharing OFF they send your day to your partner again. To go back further, first do the steps above, then follow [RELEASE_INTEGRATED_REST.md](RELEASE_INTEGRATED_REST.md). Its off switch for opening without internet works with this release too, with the two pins in ci.yml under "Small fixes release with only the off switch changed". After that switch was pushed, the push in step 2 is refused: stop and ask.

## Not tested
A real phone, the Android app, Safari, Firefox, real accounts and the live database.
