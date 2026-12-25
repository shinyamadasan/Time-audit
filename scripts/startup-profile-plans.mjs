// scripts/startup-profile-plans.mjs — TASK-064. Test tooling only (never shipped).
//
// Builds a REALISTIC plan shape for scripts/startup-profile.mjs, through the app's own repositories (so every
// record is exactly what the real app stores): 28 calendar plans (20 days back .. 7 ahead) holding ~150 items, about
// two thirds timed (when + durationMinutes, whenTz frozen to Asia/Manila), some done; one calendar-authority fact
// activated before the oldest calendar plan; a few legacy-era operational plans before the cutover; and a Plan-by-
// Deadline revision configured --deadline-days ago (the owner's profile shows planningDeadlineStreak and
// validateDeadlineRevision, so the account has one; its real age is unknown — 60 days is an assumption). Mirrors the
// owner's measured phone shape (28 plans, 150 items, 1 fact, Asia/Manila).
//
// Returns the localStorage slots (raw strings, keyed exactly as the app keys them) and the remote room children
// (calendarPlans/<planId>, calendarPlanAuthority/<factId>, operationalPlans/<safeKey>) for the emulator seed.
import { createCalendarPlanRepository } from '../calendar-plan-repository.js';
import { createOperationalPlanRepository } from '../operational-plan-repository.js';
import { createPlanByDeadlineRepository } from '../plan-by-deadline-repository.js';
import { toFirebaseSafeKey } from '../operational-plan-sync.js';
import { addCalendarDays, localPlanDate } from '../plan-tomorrow-model.js';
import { legacyBoundaryRevision, operationalDayId, operationalDayStartingOn } from '../personal-day-boundary-model.js';

const TZ = 'Asia/Manila';
const TASKS = ['Deep work: report', 'Email triage', 'Gym', 'Read 30 pages', 'Plan tomorrow', 'Client call', 'Review PRs',
  'Groceries', 'Write journal', 'Study Spanish', 'Walk', 'Budget review'];

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, data };
}

/** @param {{uid:string, nowMs:number, plans?:number, items?:number}} options */
export function realisticPlanSeed({ uid, nowMs, plans = 28, items = 150, deadlineDays = 60, priorities = Infinity }) {
  const room = `uid_${uid}`;
  const storage = memoryStorage();
  const today = localPlanDate(nowMs, TZ);
  const firstDate = addCalendarDays(today, -(plans - 8)); // 20 back .. 7 ahead for 28 plans
  const calendar = createCalendarPlanRepository({ storage, getOwner: () => room, getTimezone: () => TZ, idGenerator: () => 'ca1-startup-profile-fact' });
  // The cutover happened the day before the oldest calendar plan.
  calendar.activate({ nowMs: nowMs - (plans - 7) * 86400000, deviceId: 'synthetic-profile-phone', timezone: TZ });
  let made = 0;
  for (let p = 0; p < plans; p++) {
    const date = addCalendarDays(firstDate, p);
    const count = Math.round(((p + 1) * items) / plans) - made;
    const list = [];
    for (let i = 0; i < count; i++) {
      const n = made + i;
      const item = { id: `pi-${date}-${i}`, task: `${TASKS[n % TASKS.length]}`, done: date < today && n % 3 !== 0, updatedAt: nowMs - (plans - p) * 3600000, updatedBy: 'synthetic-profile-phone' };
      if (n % 3 !== 2) { // two thirds timed
        const hour = 7 + ((i * 2) % 14);
        item.when = `${String(hour).padStart(2, '0')}:${n % 2 ? '30' : '00'}`;
        item.durationMinutes = [30, 45, 60, 90][n % 4];
      }
      if (n % 5 === 0 || list.filter(x => x.kind !== 'task').length >= priorities) item.kind = 'task';
      list.push(item);
    }
    made += count;
    calendar.write(date, list, { updatedBy: 'synthetic-profile-phone', now: nowMs - (plans - p) * 3600000 });
  }
  // A few legacy-era operational plans (before the cutover), untimed, as the legacy store held them.
  const operational = createOperationalPlanRepository({ storage, getOwner: () => room });
  const revisions = [legacyBoundaryRevision(TZ)];
  for (let d = 3; d >= 1; d--) {
    const ref = operationalDayStartingOn(addCalendarDays(firstDate, -1 - d), revisions[0]);
    operational.write(operationalDayId(ref), [{ id: `op-${d}-a`, task: 'Legacy task A', done: true }, { id: `op-${d}-b`, task: 'Legacy task B', done: false }],
      { updatedBy: 'synthetic-profile-phone', now: nowMs - (plans + d) * 86400000, ref, revisions });
  }
  if (deadlineDays > 0) {
    const deadlines = createPlanByDeadlineRepository({ storage, getOwner: () => room, idGenerator: () => 'dl-startup-profile' });
    deadlines.proposeDeadline({ deadlineTime: '21:00', timezone: TZ }, nowMs - deadlineDays * 86400000);
  }
  const local = Object.fromEntries(storage.data);
  const remote = { calendarPlans: {}, calendarPlanAuthority: {}, operationalPlans: {}, planByDeadlineRevisions: {} };
  for (const [key, raw] of storage.data) {
    const parsed = JSON.parse(raw);
    if (key.startsWith('ta3-calendar-plans-v1:')) Object.assign(remote.calendarPlans, parsed.plans);
    else if (key.startsWith('ta3-calendar-plan-authority-v1:')) Object.assign(remote.calendarPlanAuthority, parsed.facts);
    else if (key.startsWith('ta3-plan-by-deadline-revisions-v1:')) Object.assign(remote.planByDeadlineRevisions, parsed.revisions);
    else if (key.startsWith('ta3-operational-plans-v1:')) for (const [id, plan] of Object.entries(parsed.plans)) remote.operationalPlans[toFirebaseSafeKey(id)] = plan;
  }
  return { local, remote, timezone: TZ, planCount: Object.keys(remote.calendarPlans).length, itemCount: made };
}

// Harness-only call counting: rewrites SERVED source text (never the files on disk) so each named function bumps a
// counter on entry. The same names are instrumented on every build, so before/after counts are comparable.
export const COUNTED = {
  'personal-day-boundary-model.js': ['tzOffsetMinutes', 'resolveLocalWallClock', 'validOperationalDayTimezone'],
  'calendar-plan-repository.js': ['readPlansEnvelope', 'readAuthorityEnvelope', 'parsePlansEnvelope', 'parseAuthorityEnvelope'],
  'calendar-plan-model.js': ['validateActivationFact'],
  'plan-tomorrow-model.js': ['validPlanTimezone', 'localPlanDate'],
  'plan-authority.js': ['itemInstants', 'reviewEvidenceWindow', 'planningDeadlineStreak'],
  'daily-command-center.js': ['refresh', 'refreshOverview'],
  'household-my-day.js': ['refresh', 'planningAndTimer', 'ownTasks'],
  'index.html': ['renderToday', 'renderTodayActionStrip', 'planTrackedMinFor', 'planningStreakForDisplay', 'refreshAuthoritativePlanSurfaces', 'renderTodayPlan'],
};

export function instrumentSource(file, text) {
  const names = COUNTED[file];
  if (!names) return text;
  const label = file.replace(/\.(js|html)$/, '');
  let out = text;
  for (const name of names) {
    const re = new RegExp(`(function ${name}\\((?:[^()]|\\([^()]*\\))*\\)\\s*\\{)`, 'g');
    out = out.replace(re, `$1(globalThis.__calls||(globalThis.__calls={}))['${label}:${name}']=((globalThis.__calls['${label}:${name}'])||0)+1;`);
  }
  return out;
}
