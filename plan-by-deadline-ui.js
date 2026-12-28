// plan-by-deadline-ui.js
//
// Calendar Day + Extended My Day V1 — the Plan-by-deadline section of the
// existing Settings page. Mounts into `#plan-by-deadline-settings` (index.html),
// mirroring personal-day-boundary-ui.js's shape: a module that renders into one
// container and exposes a `window.render...` entry point renderSettings() calls.
//
// ── what this file must never do (mirrors personal-day-boundary-ui.js) ────
//  - No day/boundary arithmetic. Activation instants come from
//    PlanByDeadlineSync.repository.proposeDeadline(), which delegates to
//    plan-by-deadline-model.js's own proposeDeadlineRevision/nextBoundaryInstant.
//  - No second timezone source. The deadline always uses the account's existing
//    authoritative timezone; there is deliberately no timezone picker here.
//  - Nothing is persisted by rendering. A draft is pure UI state until the user
//    presses Save, or presses the off-day button.

const CONTAINER_ID = 'plan-by-deadline-settings';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const CONTROL_STYLE = 'background:var(--bg3);border:1px solid var(--border2);color:var(--text);font-family:var(--mono);font-size:11px;padding:5px 7px;border-radius:6px;outline:none;width:auto';

const TODAY_WORDS = { maintained: 'planned in time', pending: 'not planned yet', missed: 'not planned in time', unknown: 'unknown' };

let message = '';

function sync() {
  return typeof window !== 'undefined' ? window.PlanByDeadlineSync : null;
}

function container() {
  return typeof document !== 'undefined' ? document.getElementById(CONTAINER_ID) : null;
}

function accountTimezone() {
  try {
    const context = typeof globalThis.getOperationalPlanAppContext === 'function' ? globalThis.getOperationalPlanAppContext() : null;
    if (context?.timezone) return context.timezone;
  } catch { /* fall through */ }
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Etc/UTC';
}

const clockTime = ms => new Intl.DateTimeFormat('en-GB', { timeZone: accountTimezone(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);

/** The SAME origin date planningDeadlineStreak() uses for "today" — the
 *  current() target's own origin date, never an independently-derived
 *  calendar date (FIX FIRST §2: the off-day toggle must target the exact
 *  date the streak looks up, or "mark today off" could silently apply to a
 *  date the streak never even asks about under an active boundary). Falls
 *  back to a plain calendar date only if PlanAuthority is unavailable. */
function todayDateKey() {
  try {
    const target = window.PlanAuthority?.current?.();
    if (target && typeof window.PlanAuthority.deadlineDateKeyForTarget === 'function') {
      return window.PlanAuthority.deadlineDateKeyForTarget(target);
    }
  } catch { /* fall through */ }
  const tz = accountTimezone();
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
}

function saveDeadline() {
  const bridge = sync();
  const input = container()?.querySelector('#plan-by-deadline-time');
  const value = input?.value;
  if (!bridge || !value) return;
  try {
    const heard = bridge.serverTimeNow?.() ?? null; // this device's clock can be wrong, and so can a time kept from before
    bridge.repository.proposeDeadline({ deadlineTime: value, timezone: accountTimezone() }, heard ?? globalThis.serverTimeNow?.() ?? Date.now(), { sure: heard !== null });
    bridge.pushAllDeadlines();
    message = 'Saved.';
    if (window.PlanAuthority) window.PlanAuthority.invalidate();
  } catch (err) {
    message = err.message || 'Could not save that time.';
  }
  render();
  globalThis.renderToday?.();
}

function toggleOffDay() {
  const bridge = sync();
  if (!bridge) return;
  const dateKey = todayDateKey();
  const existing = bridge.repository.readOffDay(dateKey);
  const alreadyDeclared = existing && !Number.isFinite(existing.revokedAtMs);
  if (alreadyDeclared) bridge.repository.revokeOffDay(dateKey, Date.now());
  else bridge.repository.declareOffDay(dateKey, Date.now());
  bridge.pushAllOffDays();
  if (window.PlanAuthority) window.PlanAuthority.invalidate();
  render();
  globalThis.renderToday?.();
}

window.savePlanByDeadline = saveDeadline;
window.togglePlanByDeadlineOffDay = toggleOffDay;

function render() {
  const el = container();
  if (!el) return;
  const bridge = sync();
  if (!bridge) { el.innerHTML = ''; return; }

  const revisions = bridge.repository.readDeadlines();
  const configured = revisions.length > 0;
  const shownTime = (configured ? revisions[revisions.length - 1].deadlineTime : '') || '12:00';

  const dateKey = todayDateKey();
  const offDayRecord = bridge.repository.readOffDay(dateKey);
  const offDayActive = !!offDayRecord && !Number.isFinite(offDayRecord.revokedAtMs);

  // FIX FIRST §14/§15: two devices independently set conflicting settings at the
  // same activation instant — paused-safe (never a guessed winner), resolved only
  // by explicitly saving a new time below (Save always works: proposeDeadline
  // builds from the conflict-free set and never rejects because of it).
  const hasConflict = typeof bridge.repository.deadlineConflict === 'function' && bridge.repository.deadlineConflict().length > 0;
  const numbers = (() => {
    try { return window.PlanAuthority?.planningNumbers?.(); } catch { return null; }
  })();
  // On a new device a saved time may still be on its way: no claim about it before the account's plans are here (TASK-107).
  const loading = numbers?.status === 'loading';
  const explain = hasConflict
    ? 'Two devices set conflicting planning deadlines at the same time. Planning streak tracking is paused until you save a time below to resolve it.'
    : configured || loading
    ? 'Plan your day before this time to maintain your planning streak.'
    : 'Noon (12:00) applies until you save a time. Plan your day before it to keep your planning streak.';

  const words = globalThis.PlanningNumbers, text = words?.planningStreakText(numbers);
  // A saved time never changes a day that already had a cutoff before the new time starts (DECISIONS #76), so say which one today has.
  const todayCutoff = numbers?.status === 'ready' ? clockTime(numbers.today.deadlineInstantMs) : shownTime;
  const startsLater = configured && !hasConflict && todayCutoff !== shownTime
    ? `<div class="settings-hint" style="margin-top:4px">Today still counts until ${escape(todayCutoff)}. ${escape(shownTime)} applies from the next day.</div>` : '';
  const streakLine = numbers?.status === 'ready'
    ? `<div class="settings-hint" style="margin-top:6px">Today: ${TODAY_WORDS[numbers.today.status]} · <span data-planning-streak>${escape(text)}</span>${escape(numbers.streak.best > numbers.streak.current ? ` · ${words.planningBestText(numbers)}` : ` · Best ${numbers.streak.best}`)}</div>`
    : numbers?.status === 'paused'
    ? '<div class="settings-hint" style="margin-top:6px">Planning streak paused: your devices saved different deadlines.</div>'
    : loading ? '<div class="settings-hint" style="margin-top:6px">Loading your plans…</div>' : '';

  el.innerHTML = `
    <div class="settings-hint">${escape(explain)}</div>
    <div style="display:flex;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap">
      <label style="font-size:11px;color:var(--muted)">Plan-by deadline
        <input id="plan-by-deadline-time" type="time" value="${escape(shownTime)}" style="${CONTROL_STYLE};margin-left:6px">
      </label>
      <button class="btn sm" onclick="savePlanByDeadline()">Save</button>
    </div>
    ${message ? `<div class="settings-hint" style="margin-top:4px">${escape(message)}</div>` : ''}
    ${startsLater}
    ${streakLine}
    <div style="margin-top:10px">
      <button class="btn sm ghost" onclick="togglePlanByDeadlineOffDay()">${offDayActive ? 'Undo intentional off-day for today' : 'Mark today as an intentional off-day'}</button>
    </div>
  `;
}

window.renderPlanByDeadlineSettings = render;
