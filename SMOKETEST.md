# SMOKETEST.md — ChronaSense Manual Test Checklist

Run this after any non-trivial change before pushing to GitHub.
Check each item. If something is broken, do not push.

---

## Automated Checks

Run these before pushing code changes:

```bash
npm test
npm run test:smoke
```

`npm test` runs the unit/regression suite. `npm run test:smoke` runs the Playwright browser smoke tests for the daily-driver flows: quick retro log + undo, delete + undo, Focus Wallet spend + undo, and crossing-day entries that should never display as one 28h block.

GitHub Actions runs both commands automatically on pushes and pull requests to `main`.

---

## 1. Page Load

- [ ] Page loads with no console errors (open DevTools → Console)
- [ ] Dark theme renders correctly (correct background, text colors)
- [ ] Bottom nav shows: Today · Week · Reflect · Settings
- [ ] Timer ring is visible and shows correct countdown

---

## 2. Timer — Core Flow

- [ ] Press **Start** → pre-commit modal appears asking for task name
- [ ] Type a task name and confirm → timer starts, ring animates
- [ ] Timer status bar shows "Pinging every X min"
- [ ] Press **Stop** → quick-log modal appears
- [ ] Log the entry → it appears in the Recent Entries list below timeline
- [ ] Timeline shows the logged block with correct color for the energy chosen

---

## 3. Quick-Log / Ping Modal

- [ ] Same-as-last chip appears if a previous entry exists
- [ ] Energy chips (Deep, Shallow, Distraction, Waste, Recovery) are all selectable
- [ ] Changing energy chip updates the modal color accent
- [ ] Save → entry appears in timeline and recent list
- [ ] Dismiss → no entry is saved

---

## 4. Timeline Navigation (Date Browsing)

- [ ] `‹` arrow appears in the timeline header
- [ ] Click `‹` → timeline shows yesterday's data, label changes to "Yesterday's timeline"
- [ ] Click `‹` again → label changes to day-of-week date format
- [ ] `›` arrow appears when viewing a past day
- [ ] Click `›` → navigates forward one day
- [ ] Click `›` when on yesterday → returns to today, `›` arrow hides
- [ ] "Back to Today" button appears when on a past day and hides when on today

---

## 5. Day Bar

- [ ] Color bars across the top reflect energy breakdown of the current day
- [ ] Switching to a past day updates the day bar to that day's entries
- [ ] Empty past day shows an empty (or gray) day bar without crashing

---

## 6. Desktop Side Panels (test in a wide browser window ≥1100px)

- [ ] Left panel is pinned to the left edge (streak calendar visible)
- [ ] Right panel is pinned to the right edge (goal/energy/heatmap visible)
- [ ] Center content is not hidden behind panels (has padding on both sides)
- [ ] Panels do not overlap center content at any viewport width 1100–1920px

---

## 7. Focus Mode

- [ ] Enter focus mode → focus overlay covers the screen
- [ ] Pomodoro countdown ticks down
- [ ] Music controls appear and a lo-fi track plays when selected
- [ ] Attempting to exit shows the focus-block overlay asking to confirm
- [ ] Confirming exit returns to normal timer state

---

## 8. Week View

- [ ] Switching to Week tab renders day columns without error
- [ ] Energy breakdown bars show for each day
- [ ] Clicking a day column shows entries for that day

---

## 9. Reflect View

- [ ] Switching to Reflect tab loads without error
- [ ] On mobile: streak calendar and heatmap render inline in the Reflect tab
- [ ] On desktop (≥1100px): streak calendar is in the left panel, heatmap in the right panel — NOT duplicated in the Reflect tab body

---

## 10. Settings

- [ ] Timezone selector loads the user's timezone
- [ ] Changing ping interval and saving persists on reload (open DevTools → Application → localStorage to verify)
- [ ] Deep goal field accepts a number and saves

---

## 11. Persistence (localStorage)

- [ ] Log an entry, reload the page → entry is still there
- [ ] Timer was running, reload the page → timer resumes from approximately where it left off (or a recovery prompt appears)
- [ ] No `ta3-heartbeat-ts` key left in localStorage after a normal page close (open DevTools → Application → localStorage after closing and reopening)

---

## 12. Firebase Sync (if signed in)

- [ ] Sign in → entries from other devices/sessions appear
- [ ] Log an entry → it appears on a second browser tab within a few seconds
- [ ] Sign out → app continues to work offline with local data

---

## 12.1 Opening without a network (TASK-121)

TASK-127 is in the time release before this one; without it this step fails.

- [ ] Open the app online, start a timer, wait 20 seconds, close it. Airplane mode, wait 5 minutes (not seconds) → open it: the app opens with your entries, and "Timer was running" asks. "No" closes the question and the timer runs on
- [ ] The same again with "Yes": the question closes and the timer is stopped
- [ ] Stop and start a timer there, close the app, switch the network on, open it → every session is there once, with the right times
- [ ] After a release: a normal reload shows the new version
- [ ] Signed out and in airplane mode → the sign-in screen says "No internet connection. You need one to sign in."; back online the line goes away

---

## 12a. My Day in the morning (TASK-116)

- [ ] Empty day: "+ Add a task for today" is on the first screen → type, Add → "Added to today · <name>", and the button is ready for the next one
- [ ] "Not ticked on <weekday>": one tap ticks a task, the row stays with Undo, the other rows do not move; Undo brings it back
- [ ] "N older unfinished tasks" opens the full Unfinished list
- [ ] Open yesterday from the date → its timeline is there at once; an open task has a working "Mark done" with a line that says why the date is today's
- [ ] Airplane mode, tick one → "Not saved. You are offline. Tick it again when you are connected.", its box is open again, the rows below do not move; back online, tick it again → saved once
- [ ] Only if the connection drops while a tick is being saved: "Check again" stands under its name; press it when you are back online → saved once
- [ ] Tick one and add a task at once → you can read "Added to today · <name>" at the top and "Completion saved" at the bottom

## 12aa. Sharing with a partner (TASK-124), two accounts, all devices on this version

- [ ] Settings › Partner, untick "Share my tasks, activities and planning numbers" → the list has three lines (totals, if tomorrow is planned, name and update) and says "Saved. This list is up to date."
- [ ] Partner's phone: "View day" says "Not shared" and shows only deep and waste time; the My Day card also says "Not shared", never "nothing done"
- [ ] Airplane mode, untick → the card says the choice is not online yet; back online → "Saved", and the partner's page changes by itself
- [ ] Tick it again → the partner sees tasks, timeline, priorities and numbers as before

---

## 12a. Seconds and Focus on My Day (TASK-148)

- [ ] Start a task → the card at the top counts every second
- [ ] Focus beside Stop → Focus opens on the same task; the time before it is one entry of its own
- [ ] Nothing running: Focus at the top, and Focus on "Do first", each start Focus in one tap; Start only tracks

## 12aa. Press a task to edit it (TASK-150)

- [ ] Press a task's name on My Day → its form opens right there; Save and Cancel come back to it; the circle and ▶ do only their own thing
- [ ] The same while a task runs: the running time goes on and the entry is saved once
- [ ] "+ Add a task for today" shows Regular, Learn, SOP; after a press only that word, "Change" and its picker are left

## 12b. Learning sessions in My Day and Focus (TASK-095)

- [ ] Add a task, Activity: Learn → it shows ○ Not prepared on the My Day home and in the timeline
- [ ] Start session → Focus opens with Learn, Do, Verify and Teach, and the length of the session
- [ ] Next: Do, then reload → Focus and the same part come back; Hide → Open focus also does
- [ ] Exit during Learn → one entry with the time you spent; the task now says Resume session and runs only the time left
- [ ] After a learning run, Start Focus on a regular task has your own Work length
- [ ] Tab through the Focus screen → the highlighted control is never under Hide / Exit or the status notice above it
- [ ] A session with a material checked over 7 days ago says Blocked and why, and still starts
- [ ] Unlink session → a regular task, on your other device too; Edit can link it again
- [ ] On a phone and with large system text: nothing is cut off, and Hide / Exit stay on screen
- [ ] A regular task still says Start Focus and Start, with no session panel

## 12c. Finishing a learning session (TASK-102)

- [ ] Let a learning run reach its end → the time is in the timeline, then "Finish session" opens. Exit during a run does not open it
- [ ] Write proof for one objective and leave the other empty → "Achieved" and "Not shown yet"
- [ ] Not now → the row says "Reflection waiting"; reload → Finish session still has your text
- [ ] Done → the plan step is done in Learning Plans, once in Life, and today's learning routine for that step is complete. Continue → none of these
- [ ] Open Log past block during a run and let the run end → nothing covers it; close it → "Finish session" opens
- [ ] Prepare or add another session for the same plan → it shows "Still open from your last session"
- [ ] Airplane mode, then Done → it says it is kept; back online → "Session finished" on both devices
- [ ] Microphone at a box (real phone) → the words land in that box and nothing is logged

## 12d. A full device (TASK-120, test profile only)

- [ ] In a test account, fill local storage from the console until 30,000 characters are free, then Start and Stop → "Storage on this device is full" with the number of changes
- [ ] After that Stop: My Day no longer says that a session runs; Start another task, Stop it, mark the first one done → each works, also after a reload
- [ ] Close the page while a session runs on that device, open it again → "Timer was running" closes with either answer, and Stop works after it
- [ ] While a session runs on that full device, press Break, Switch and Focus, and edit an entry → each says why it can't be saved, nothing starts, the edit stays open; Stop and Start still work
- [ ] Begin Away, fill the storage, press "Back to work" → the card is gone at once, also after a reload; pressing it again on another open tab says it has already ended; Start another task and Stop it. The same with a break (the work goes on) and Focus, and once with the network off instead
- [ ] Reload → the message and the number are the same; Show lists the sessions; a small phone and large text cut nothing off
- [ ] Remove the filler, Check now → the message goes, and each session is in the timeline once with its own times

## 12e. Offline while a session runs (TASK-127)

- [ ] Start a session online, network off, wait until the 30-minute check-in is due → one sound, not every second; Stop → the card goes at once; Start and Stop another task; network on → both are in the timeline with the times of the presses
- [ ] Start a session online, close the app, network off, open it after more than 2 minutes → "Timer was running" closes with either answer; after "accidental" Stop works; network on → one entry, nothing asks for "Check now"

## 12f. Another device was first (TASK-128, test profile, two devices)

- [ ] Phone: start "Work", network off, Stop, start "Next". PC: stop "Work". Phone: network on → "Next" still runs with its own start; Stop → one entry
- [ ] The same, but the PC stops "Work" some minutes after "Next" began → "Next" no longer runs; the list offers it from the PC's Stop on; "Log this time" → one entry, no overlap
- [ ] Phone: Focus, network off, exit, start "Next". PC: take the Focus over and end it. Phone: network on → "Next" is offered, and Start works at once
- [ ] Phone: start "Work", take a break, network off, end the break. PC: end the break earlier and stop. Phone: network on → "Work" still runs from the end of the break on the phone
- [ ] The same with a short break that runs out by itself on the phone, nobody presses anything there → nothing runs; the list offers "Work" and says it began by itself
- [ ] Close the app for a while before the network is back → the offer names the time the app was closed
- [ ] In every list above: no line "Ping", and no minute stands in two lines

---

## 12c. Planning: changed twice (TASK-111, TASK-114)

- [ ] Unfinished: Reschedule a task to tomorrow, remove it there, then "Move to today". It is in today once, not in tomorrow and not under Unfinished, also on a second device
- [ ] Settings, in the morning: save 20:00 as planning deadline, then an earlier time that is still to come. The field keeps the last time, here and on a second device, today and tomorrow

---

## 13. Console — Final Check

- [ ] Open DevTools → Console, scroll through — zero red errors
- [ ] No "Cannot read properties of undefined" or "null is not an object" warnings for the sections you changed

---

## After Passing All Checks

Run `sync.bat` to:
1. Copy files to `www/` for Android
2. Run `npx cap sync android`
3. Push to GitHub (web app)
