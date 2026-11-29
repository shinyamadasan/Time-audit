# ChronaSense — Reminder / Notification Assessment

Date: 2026-11-28 · Read-only research. No tracked file, Firebase, deploy or production touched.
Code inspected: worktree `task-044-durability-integration` @ `d348fe8` (RC). Paths below are relative to it.
Live `main` = `0ff39ec`. Diff check: `sw.js` and `browser-extension/background.js` are byte-identical to `0ff39ec`,
and no `index.html` diff line touches `LocalNotifications|showNotification|swSchedulePing|checkSleepReminder`
→ every finding below applies to live production too.
`android/` is gitignored and absent locally (`.gitignore:2`); CI generates it with `npx cap add android`
(`.github/workflows/*.yml:163-164`). AndroidManifest/permissions therefore **UNVERIFIED**.

## 1. What exists today

**Key fact:** every notification that exists today is a **time-tracking ping**: "your timer block ended, log it".
Nothing notifies about a **task, commitment, deadline, My Day or planning prompt**.

| # | Capability | Trigger / where the schedule lives | (a) phone locked, tab/app closed or killed | (b) phone tab backgrounded | (c) PC, tab closed |
|---|---|---|---|---|---|
| 1 | In-page timer ping (`doPing()`, page JS timers) | Running timer; `timerStartedAt + totalSecs` held in page memory | No | Unreliable: Chrome throttles and freezes background timers | No |
| 2 | Service worker backup ping | `visibilitychange` hidden → `swSchedulePing()` posts `schedule-ping` (`index.html:14866-14874`, `14885-14892`). SW holds a plain `setTimeout` (`sw.js:47-54`) and calls `showNotification` (`sw.js:44`). Snooze is also a SW `setTimeout` (`sw.js:83`) | No. The timer lives only in SW memory. Android Chrome kills an idle SW after about 30 s to a few minutes, and the timer goes with it | Only if the SW is still alive when the timer fires. Usually it is not for a 30-min block. Best effort | No, unless another tab keeps the SW alive. Desktop Chrome also terminates idle SWs |
| 3 | `Notification.requestPermission()` | Asked when a timer starts (`index.html:4484`). No `new Notification()` anywhere; all display goes through #2 | — | — | — |
| 4 | Capacitor LocalNotifications (APK only) | `initNativeNotifications()` (`index.html:14553-14578`) creates channel `chrona_pings`. `scheduleNativePing()` → `LocalNotifications.schedule({schedule:{at}})` (`14581-14612`). Follow-up ping +5 min (`14614-14630`), but it is armed by a **page `setTimeout`** (`14607-14610`) | **Yes in principle** for the main ping: the OS (AlarmManager) holds the schedule. The follow-up needs the WebView alive. No `allowWhileIdle`, so Doze can defer it. On Android 14+ `SCHEDULE_EXACT_ALARM` is denied by default, so the plugin falls back to inexact (minutes late). Permission entries **UNVERIFIED** (no manifest) | Yes | n/a |
| 5 | Sleep reminder | `checkSleepReminder()` (`index.html:11676-11702`) on load +2 s and `setInterval` every 5 min (`14686-14687`). It only un-hides an in-page "Needs you" row (`index.html:163`). **Not a notification** | No | No | No |
| 6 | Partner nudge | `sendNudge()` pushes to `uid_<partner>/nudges` (`index.html:13645-13649`). The listener shows a toast while the app is open (`nudge-listener.test.js`) | No | No (toast only) | No |
| 7 | Extension notifications | `chrome.alarms 'flush'` every 5 min (`browser-extension/background.js:169,214,377`). The only notification is "Untracked site" (`:458-472`). The extension has `alarms`, `notifications` and RTDB host permission plus its own Firebase auth (`manifest.json:6-11`, `background.js:288,570`) | n/a | n/a | **Yes while Chrome/Edge is running** (alarms persist). It never reads plan or commitment data today |
| 8 | n8n → Telegram morning digest | Cron `0 7 * * *` (`n8n-telegram-digest.json`). Reads repo `DIGEST.md` / `CODEX_READY.md` from GitHub. This is a **dev-pipeline** digest, not user tasks. Whether it is deployed and running is **UNVERIFIED** (`STATUS.md:1665`: "Next: wire Telegram") | Yes (server) | Yes | Yes |
| 9 | Server side | Firebase Functions v2 HTTPS `chronasenseActionApi` (`functions/README.md`) plus a Cloudflare Worker MCP bridge (`workers/chronasense-conversational-bridge`). HTTPS request-driven only: **no `onSchedule`, no FCM, no cron** (grep of `functions/src` and `workers/.../src`) | — | — | — |
| 10 | Calendar integration | **None.** No `.ics`, Google Calendar API or template links. `planning-continuity-ui.js:14` says explicitly: "no reminders". A Google Calendar sync proposal was **Parked** (`planning/PROPOSALS.md:272-282`). A previous "Planning Nudge V1" reminder was removed at review (`tests/partner-view-mobile-navigation.spec.js:9-15`) | — | — | — |

### Time data already in the model (reminder-ready)
- **Commitments (appointments):** each one stores an absolute instant: `startMs`, `timezone`, `durationMinutes` and `title`
  (`commitments-model.js:3-33,190-195`). Their UI lives in `planning-continuity-ui.js` (`refreshCommitmentSurfaces`, `:1130`).
- **Calendar-plan items:** `when` (HH:MM), `whenTz`, `whenDayOffset` and `durationMinutes`. They resolve to `startMs`/`endMs`
  through `stampCalendarItemTimes` (`calendar-plan-model.js:22-32,133-152`). Untimed items have no instant.
- **Plan-by deadline:** `deadlineTime` + `timezone` revisions (`plan-by-deadline-model.js:8-12,82`). This is the daily
  "plan by HH:MM" obligation, which is effectively the evening-planning deadline. It has no notification.
- **Sleep:** `wakeTime`, `sleepReminderMin` (`index.html:11691-11698`).

### Native-path concern (likely defect, **UNVERIFIED on device**)
`initNativeNotifications()` loads the plugin with
`import('https://cdn.jsdelivr.net/npm/@capacitor/local-notifications/dist/esm/index.js')` (`index.html:14556`).
That raw dist file imports the bare specifier `@capacitor/core`. The page import map (`index.html:1782+`) maps only
local modules, not `@capacitor/core`. The browser should therefore reject the import, `.catch(()=>null)` swallows the
error, and **native pings would silently never schedule**. The Capacitor bridge object
`window.Capacitor.Plugins.LocalNotifications` is never used as a fallback. Playwright tests stub this URL
(`tests/daily-use-reliability.spec.js:209`, `tests/accounting-staged-effects.spec.js:554`), so CI cannot catch it.
Physical APK is "NOT VERIFIED" (`STATUS.md:117`); APK checks are emulator-only (`STATUS.md:12`).
→ Even the existing native ping may not work on the phone today. It needs one on-device check before anyone relies on option B.

## 2. Missing for the North Star (Remind step)

| Need | Status |
|---|---|
| Task-at-time reminder (timed plan item, "at 14:00 do X") | **Missing.** The data exists (`when`/`whenTz`); there is no scheduler and no delivery |
| Commitment/appointment reminder ("Dentist 09:30", lead time) | **Missing.** The instant exists (`startMs`) |
| Deadline reminder (plan-by deadline, task due) | **Missing.** Plan-by `deadlineTime` exists; tasks have no due-date field beyond the plan day |
| Morning My Day nudge | **Missing** for the user. The n8n 07:00 cron exists, but for dev digests |
| Evening planning prompt | **Missing.** Only the streak/deadline model and in-app UI exist |
| Delivery to a locked phone with the app closed | **Missing for all of the above.** Only #4 could do it, and only for timer pings, and it is possibly broken |

## 3. Options compared (locked-phone reliability first)

**(A) Web Push (FCM web).** New infrastructure needed:
1. a sender: a scheduled Cloud Function (`onSchedule` → Cloud Scheduler job), or an RTDB-triggered function plus a
   per-reminder scheduling queue (Cloud Tasks);
2. a VAPID key and `firebase-messaging` in the SW, which changes `sw.js`;
3. FCM token storage in RTDB, which means a **rules change (red zone)**;
4. server reads of plans and commitments that re-derive times server-side (the Functions already do this for `get_today`, so it is partly reusable);
5. token refresh/expiry handling and per-device dedupe.

Reliability: good on Android Chrome with the browser closed (high-priority FCM). On iOS it needs an installed PWA.
Burden: highest. It adds a new always-on scheduled component, its monitoring, and Blaze billing for the scheduler.
**Violates "no new infrastructure".**

**(B) Native local notifications via the existing Capacitor app.** It reuses the plugin, channel and permission
flow (#4). Schedule up to N upcoming timed items and commitments whenever the app opens, the plan changes or a
remote change arrives. Reliability: good once scheduled. The OS fires it with the app killed. Caveats:
- only things known at the last app open get scheduled; edits made on the PC don't reach the phone until the app runs;
- Doze needs `allowWhileIdle`;
- exact timing on Android 12+/14 needs `SCHEDULE_EXACT_ALARM`/`USE_EXACT_ALARM` (Play policy is not relevant for sideloading);
- OEM battery killers can drop alarms;
- reboot rescheduling depends on the plugin's boot receiver (**UNVERIFIED**).

Burden: the owner must install and update a sideloaded, debug-signed APK. Today the APK is built only in CI
(`scripts/build-release-artifacts.mjs:6`) and physical install is unverified. The likely import defect above must be fixed
first. Touches `index.html` native section, next to the accounting ping projection (`materializeNativeAccountingPing`,
red-zone neighbour; a separate ID range avoids interference).

**(C) Existing reminder service: Google Calendar / phone calendar.**
- *C1. Client-side "Add to calendar" per commitment or timed task:* either a Google Calendar template URL
  (`calendar.google.com/calendar/render?action=TEMPLATE&text=…&dates=…Z/…Z&details=…`) or a downloaded `.ics`
  with `VALARM`. No auth, no server, no RTDB write. Reliability: **highest of all options**. The phone's calendar
  app fires the reminder with ChronaSense closed and survives Doze and reboot, because the OS calendar does this
  for a living. It also appears on the PC (Google Calendar web/desktop notifications).
  Costs: **one-way, one-shot**. Editing or deleting in ChronaSense does not update the calendar event, so it can go
  stale or duplicate if pressed twice. The template URL uses the calendar's default reminder (VALARM is honoured on
  `.ics` import but **UNVERIFIED** on Google's mobile import path). Friction: one tap plus "Save" per item. Fine for
  commitments (few, stable). Poor for many fluid daily tasks.
- *C2. Calendar API sync (OAuth `calendar.events`):* real create/update/delete with stored event IDs. This needs a
  sensitive-scope OAuth client. An unverified "testing" OAuth app has **7-day refresh-token expiry**, so the owner
  would re-consent weekly unless the app goes through Google verification. It also needs a new RTDB field for event
  IDs (red zone) and a sync owner (client or server). This is the Parked proposal. **Too big.**
- *C3. Subscribed `.ics` feed URL:* needs a new public capability-URL endpoint that exposes personal data (new
  security surface). Google refreshes subscribed feeds every 8–24 h+ and does not support per-event alarms well for
  subscriptions (**UNVERIFIED**). Same-day tasks would arrive too late. **Rejected.**
- *C0. Zero code:* the owner creates two recurring Google Calendar events: "Open My Day" at 07:00 and "Plan
  tomorrow" at the plan-by time minus 30 min, each with a link to `https://shinyamadasan.github.io/Time-audit/`. This
  covers the morning and evening nudges today, reliably, at zero cost. Its only weakness: it does not know whether you already planned.

**(D) In-app only.** Zero cost. It fails the core requirement: nothing reaches a locked phone with the app closed (#1, #2, #5).

| | Locked-phone reliability | Maintenance | Friction | New infra | Red zone |
|---|---|---|---|---|---|
| A Web Push | High (Android), PWA-only iOS | High | Low after setup | **Yes** (scheduler, FCM, tokens) | Yes (rules, `sw.js`) |
| B Native local | Medium-high once scheduled; stale between app opens | Medium-high (APK lifecycle, plus possible import defect) | APK install/updates | No | Adjacent (native ping code) |
| C1 Add-to-calendar | **Highest** | **Lowest** | 1 tap per item; no auto-update | No | No |
| C0 Recurring calendar events | Highest | None | One-time setup | No | No |
| D In-app | None | None | — | No | No |

## 4. Recommendation: the smallest justified post-release improvement

Do **C0 now (owner action, zero code)** and build **C1 for commitments only** as one small task:

**"Add to Google Calendar" link on each future commitment (appointment).**

- **Why this one.** Commitments are the reminders that hurt most when missed. They are one-off, rarely edited, and
  already store an absolute instant (`startMs`, `timezone`, `durationMinutes`). Handing them to the calendar the owner
  already carries gives the most reliable locked-phone delivery available, with no server, no APK, no OAuth and
  no schema or rules change.
- **Scope / files.** Add a pure helper (new `calendar-link.js`, or inside `commitments-model.js` as an exported
  function) `googleCalendarTemplateUrl(commitment)`. It builds `action=TEMPLATE`, `text=title`,
  `dates=YYYYMMDDTHHMMSSZ/…Z` from `startMs` and `startMs + durationMinutes` (default 30 min), and
  `details="From ChronaSense"`. Render it as an `<a target="_blank" rel="noopener">` "Add to calendar" control on
  future, non-deleted commitments in `planning-continuity-ui.js`. Add a unit test file wired into `npm test` and
  mirror to `www/` via the existing parity script. Update `CODEMAP.md` if a new module is added.
- **Acceptance criteria.**
  1. The URL encodes the exact UTC instant from `startMs`. A test checks a known commitment, including
     Asia/Manila and a DST-zone fixture.
  2. The link does not appear for past or deleted commitments, or for date-only precision (alternatively, those use
     an all-day `dates=YYYYMMDD/YYYYMMDD+1`; state which).
  3. The title is URL-encoded and the length is capped.
  4. Tapping on Android opens the Google Calendar app or web prefilled. The owner saves it, and the default reminder
     fires with the phone locked and ChronaSense closed. This is a manual device check recorded in `TEST_REPORT.md`.
  5. No RTDB write, no new permission, no change to `sw.js`, the timer or the accounting code. `npm test` stays green.
- **Risks.** Stale or duplicate events after edits, because the sync is one-way. Mitigation: label the control "Add
  to calendar (copy)" and do not try to track it. Google's template URL format is undocumented-stable (it has been
  public for many years) and could change. **Red zone: none.** Read-only use of an existing record, a UI addition
  only, so the gate would be `done`. When torn, the reviewer may still choose `approved`.
- **Explicitly does NOT:**
  - sync, update or delete calendar events;
  - store event IDs;
  - request Google Calendar OAuth;
  - add Web Push, FCM, Cloud Scheduler or any server;
  - touch the APK, LocalNotifications or `sw.js`;
  - add reminders for every plan task, morning or evening nudges, or plan-by deadline alerts.

**Separately recommended (cheap, non-feature):** a 10-minute on-device check of whether native timer pings work in the
installed APK (`index.html:14556` import concern). If broken, file it as a Known Issue. Do not rely on option B until it is verified.

### Owner must decide
1. Is Google Calendar (or the phone's calendar) the accepted reminder engine? This is the "reuse an existing
   service" principle. If yes, C0 plus C1 is the path. If you want ChronaSense itself to be the reminder engine, the
   real choice is between B (commit to installing and maintaining the APK) and A (accept new server infrastructure).
2. Are you willing to install and keep updated a sideloaded APK on the phone? This decides whether B is ever viable.
3. Scope of "reliable reminders": commitments only (recommended first), or also timed plan tasks? Timed tasks change
   often, and one-way copies would go stale. That would argue for B later, not C1.
4. Whether the morning and evening nudges are satisfied by C0 recurring calendar events, or must be conditional
   ("only if not yet planned"). Conditional nudges require A or B.
5. Approve routing this through triage → `PROPOSALS.md` → `BUILD_QUEUE.md` (not owner-direct unless you give all five
   owner-direct elements).

## Unverified items
- AndroidManifest permissions (exact alarm, POST_NOTIFICATIONS, boot receiver): `android/` is not tracked.
- Whether the CDN plugin import actually fails inside the Capacitor WebView (strong static evidence; not run).
- Whether the n8n Telegram workflows are deployed and running.
- Google mobile handling of `.ics` VALARM, and alarms on subscribed feeds.
- Whether the owner's phone currently has the APK installed.
