# ChronaSense — Project

> North star. What this is and why. Read on first/onboarding sessions. Changes rarely.

## What it is
**ChronaSense is the owner's personal execution system.** It helps decide what matters, remember what was committed
to, take action, and keep improving, while needing as little management as possible. (Owner direction, 2026-11-28.
This is the standard every product and engineering decision is judged against.)

Core workflow: **Capture → Prioritize → Plan → Remind → Execute → Review → Improve.**

Time tracking is useful supporting functionality, not the product's primary purpose.

## The daily experience it must deliver
- At night: help decide tomorrow's most important priorities.
- On waking: show exactly what matters, with no second planning session.
- Remind about scheduled tasks, commitments and deadlines at the right times.
- Make taking action and marking things complete effortless.
- Recover unfinished tasks without unnecessary reorganization.
- Review actual progress and improve the next plan.

## Devices
- **PC:** where the owner primarily works and tracks time.
- **Phone:** viewing My Day, receiving reliable task reminders, quick updates, household coordination.
- Automatic tracking of other phone apps is **not** a priority.

## Success measures (for triage scoring, in order)
1. Important priorities completed.
2. Commitments remembered and fulfilled.
3. Time and effort required to manage ChronaSense (lower is better).

## Engineering principles
- Execution over organization.
- Reliability over feature quantity. **Never lose logged time or a commitment**: a lost record cannot be
  reconstructed (accounting durability, RTDB sync and crash recovery stay red zone; see CLAUDE.md Hard Rules).
- Less user management over more configuration.
- Reuse existing capabilities before building anything new.
- No redundant dashboards, systems or infrastructure.
- Avoid endless polishing and refactoring.
- Challenge requests that don't meaningfully improve productivity.
- Stay simple and maintainable: vanilla JS, no framework, no build step; respect `CODEMAP.md`.

## Non-goals (deliberately not building)
- No framework / no build step — vanilla JS stays.
- **Not a team or manager tool.** This is private, personal time. No surveillance features.
- Not a billing / invoicing / client-hours tracker.

## Stack
Vanilla JS SPA — `index.html` plus extracted modules (`storage.js`, `insights.js`, `focus-mode.js`,
`focus-wallet.js`) · **Firebase Realtime Database** + Auth · Capacitor (Android) · Chrome/Edge browser
extension · service worker (`sw.js`) · tests via `npm test` (`node test.js`) and Playwright.

**Navigation rule:** `index.html` is very large. Always read `CODEMAP.md` first and open only the
section you need — never read `index.html` in full.
