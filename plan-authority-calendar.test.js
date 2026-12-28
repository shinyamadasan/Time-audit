// plan-authority-calendar.test.js
//
// Calendar-Native Plan Identity V1 — PlanAuthority over the calendar-native store, with
// PRODUCTION-EQUIVALENT modules: the real Personal Day boundary repository + live wiring,
// the real operational-plan repository, the real calendar-plan repository/sync/live wiring
// and the real Plan-by-deadline repository. Only Firebase (an in-memory database) and the
// clock are fake.
//
// The definitive scenario (§9): Asia/Manila, a LEGACY Personal Day boundary of 18:00, the
// clock at Sunday 2026-09-27 11:00. No waiting until 18:00.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanAuthority } from './plan-authority.js';
import { createPlanByDeadlineRepository } from './plan-by-deadline-repository.js';
import { createPersonalDayBoundaryLiveWiring } from './personal-day-boundary-live.js';
import { createPersonalDayBoundaryRepository } from './personal-day-boundary-repository.js';
import { createOperationalPlanRepository } from './operational-plan-repository.js';
import { createOperationalPlanSyncBridge } from './operational-plan-sync.js';
import { createPersonalDayBoundarySyncBridge } from './personal-day-boundary-sync.js';
import { createCalendarPlanRepository } from './calendar-plan-repository.js';
import { createCalendarPlanSyncBridge } from './calendar-plan-sync.js';
import { createCalendarPlanLiveWiring } from './calendar-plan-live.js';
import { fakeDatabase, memoryStorage } from './calendar-plan-test-support.js';
import { computePlanningNumbers } from './planning-numbers.js';

const MANILA = 'Asia/Manila';
const LA = 'America/Los_Angeles';
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+08:00`);
const SUN = '2026-09-27';
const MON = '2026-09-28';
const TUE = '2026-09-29';
const SUN_ID = `cal1:${SUN}`;
const MON_ID = `cal1:${MON}`;

function legacyStore(seed = {}, tzRef = { tz: MANILA }) {
  const plans = JSON.parse(JSON.stringify(seed));
  return {
    plans,
    record: dateKey => plans[dateKey] || null,
    rawItems: dateKey => (plans[dateKey]?.items || []).map(i => ({ ...i })),
    saveItems(dateKey, items) { plans[dateKey] = { ...(plans[dateKey] || {}), items }; },
    confirm(input) {
      const preparation = {
        schemaVersion: 1, targetDate: input.targetDate, timezone: tzRef.tz,
        firstPreparedAt: input.now || 1000, firstPreparedBy: 'device-a', firstPreparedMode: 'normal',
        lastPreparedAt: input.now || 1000, lastPreparedMode: 'normal', updatedBy: 'device-a',
        intentionalBlank: input.intentionalBlank === true,
        routineInstanceIds: input.routineInstanceIds || [], oneOffItemIds: input.items.filter(i => !i.deleted).map(i => i.id),
      };
      plans[input.targetDate] = { ...(plans[input.targetDate] || {}), items: input.items, preparation };
      return { localSaved: true, syncPromise: Promise.resolve(false) };
    },
    allPlans: () => plans,
    earliestPlanDate() { const keys = Object.keys(plans).sort(); return keys.length ? keys[0] : null; },
  };
}

let seq = 0;
/** One device of one account. `db` is shared between devices of the same account; `owner.room`
 *  is what the app has joined (every repository is scoped to it). */
function makeApp({ nowMs, boundary = '18:00', db = fakeDatabase(), owner = { room: 'uid_A' }, tz = { tz: MANILA }, deviceId = 'phone', legacySeed = {}, online = true } = {}) {
  const clock = { now: nowMs };
  const state = { online };
  const room = () => owner.room;
  const boundaryRepository = createPersonalDayBoundaryRepository({ storage: memoryStorage(), idGenerator: () => `rev-${++seq}`, getOwner: room });
  if (boundary) boundaryRepository.propose({ boundaryTime: boundary, timezone: MANILA }, at('2026-01-01', '00:00'));
  const planRepository = createOperationalPlanRepository({ storage: memoryStorage(), getOwner: room });
  const planSync = createOperationalPlanSyncBridge({ repository: planRepository, getRoomRef: () => null, getRoomId: room });
  const boundarySync = createPersonalDayBoundarySyncBridge({ repository: boundaryRepository, getRoomRef: () => null, getRoomId: room });
  const legacy = legacyStore(legacySeed, tz);
  const live = createPersonalDayBoundaryLiveWiring({
    boundaryRepository, planRepository, planSync, boundarySync,
    legacyPlans: { readItems: k => legacy.rawItems(k), saveItems: (k, i) => legacy.saveItems(k, i) },
    now: () => clock.now, deviceId: () => deviceId, fallbackTimezone: () => tz.tz,
  });
  const calendarRepository = createCalendarPlanRepository({ storage: memoryStorage(), getOwner: room, getTimezone: () => tz.tz, idGenerator: () => `ca1-${deviceId}-${++seq}` });
  const calendarSync = createCalendarPlanSyncBridge({
    repository: calendarRepository,
    getRoomRef: () => (state.online && owner.room ? db.ref(`rooms/${owner.room}`) : null),
    getRoomId: room,
  });
  const calendar = createCalendarPlanLiveWiring({ repository: calendarRepository, sync: calendarSync, now: () => clock.now, deviceId: () => deviceId, timezone: () => tz.tz });
  calendar.attachLive();
  const planByDeadline = createPlanByDeadlineRepository({ storage: memoryStorage(), idGenerator: () => `pbd-${++seq}`, getOwner: room });
  const authority = createPlanAuthority({ live, legacy, calendar, now: () => clock.now, accountTimezone: () => tz.tz, planByDeadline });
  return { authority, calendar, live, legacy, planByDeadline, calendarRepository, planRepository, boundaryRepository, db, owner, tz, clock, state, setNow: v => { clock.now = v; } };
}

const raw = app => JSON.stringify({ ops: app.planRepository.listAllRaw(), legacy: app.legacy.plans });
const stampFrom = app => item => ({ ...item, updatedAt: app.clock.now, updatedBy: 'test' });
const item = (id, when = '', extra = {}) => ({ id, task: `task ${id}`, when, done: false, doneAt: null, updatedAt: 1, updatedBy: 'test', ...extra });
const prepareAs = (app, target, items) => app.authority.confirmPreparation(target, { items, mode: 'normal', intentionalBlank: false, routineInstanceIds: [] });

// ═══════════════════════════════════════════════════════════════════════════
// §9 — the literal Sunday-11:00 / 18:00-legacy-boundary acceptance test
// ═══════════════════════════════════════════════════════════════════════════

test('BEFORE the cutover nothing changed: at Sunday 11:00 an 18:00 boundary still names Saturday\'s personal day', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  const current = app.authority.current();
  assert.equal(current.store, 'operational');
  assert.equal(current.ref.boundaryStartDate, '2026-09-26'); // the very defect being completed
  assert.equal(app.authority.calendarActive(), false);
  assert.equal(app.authority.enabled(), true);
});

test('delayed authority hydration fails closed on the real legacy write path, then switches to CALENDAR', () => {
  const db = fakeDatabase();
  const fact = {
    schemaVersion: 1, id: 'ca1-remote', activatedAtMs: at(SUN, '09:00'), timezone: MANILA,
    activationDate: SUN, deviceId: 'device-a',
  };
  const base = db.ref('rooms/uid_A');
  let deliver = null;
  const delayedRoomRef = {
    child(name) {
      const child = base.child(name);
      if (name !== 'calendarPlanAuthority') return child;
      return {
        ...child,
        on(event, callback) { deliver = () => callback({ val: () => ({ [fact.id]: fact }) }); return callback; },
      };
    },
  };
  const owner = { room: 'uid_A' };
  const legacy = legacyStore();
  const boundaryRepository = createPersonalDayBoundaryRepository({ storage: memoryStorage(), idGenerator: () => `rev-${++seq}`, getOwner: () => owner.room });
  boundaryRepository.propose({ boundaryTime: '18:00', timezone: MANILA }, at('2026-01-01', '00:00'));
  const planRepository = createOperationalPlanRepository({ storage: memoryStorage(), getOwner: () => owner.room });
  const live = createPersonalDayBoundaryLiveWiring({
    boundaryRepository, planRepository,
    legacyPlans: { readItems: key => legacy.rawItems(key), saveItems: (key, items) => legacy.saveItems(key, items) },
    now: () => at(SUN, '11:00'), fallbackTimezone: () => MANILA,
  });
  const calendarRepository = createCalendarPlanRepository({ storage: memoryStorage(), getOwner: () => owner.room, getTimezone: () => MANILA, idGenerator: () => 'local-fact' });
  const calendarSync = createCalendarPlanSyncBridge({ repository: calendarRepository, getRoomRef: () => delayedRoomRef, getRoomId: () => owner.room });
  const calendar = createCalendarPlanLiveWiring({ repository: calendarRepository, sync: calendarSync, now: () => at(SUN, '11:00'), deviceId: () => 'device-b', timezone: () => MANILA });
  const authority = createPlanAuthority({ live, legacy, calendar, now: () => at(SUN, '11:00'), accountTimezone: () => MANILA });

  calendar.attachLive();
  assert.equal(authority.authorityState(), 'unknown');
  assert.equal(authority.current(), null);
  assert.throws(() => authority.saveItems(authority.legacyTarget(SUN), [item('must-not-write')]), /authority.*sync/i);
  assert.deepEqual(legacy.plans, {}, 'ZERO authoritative legacy write before the snapshot');

  deliver();
  assert.equal(authority.authorityState(), 'calendar');
  assert.equal(authority.current().id, SUN_ID);
  authority.saveItems(authority.current(), [item('calendar-write')]);
  assert.equal(calendarRepository.read(SUN).items[0].id, 'calendar-write');
});

test('Sunday 11:00 @ 18:00: after the owner activates, the current plan IS Sunday\'s, the next IS Monday\'s', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  app.authority.activateCalendar();
  assert.equal(app.authority.calendarActive(), true);
  const today = app.authority.current();
  const tomorrow = app.authority.upcoming();
  assert.deepEqual([today.store, today.id, today.dateKey], ['calendar', SUN_ID, SUN]);
  assert.deepEqual([tomorrow.store, tomorrow.id, tomorrow.dateKey], ['calendar', MON_ID, MON]);
  assert.equal(today.startMs, at(SUN, '00:00'));
  assert.equal(today.endMs, at(MON, '00:00'));
  assert.equal(app.authority.enabled(), false, 'operational personal-day mode is no longer in force');
  assert.equal(app.authority.boundaryEnabled(), true, 'the legacy boundary history is still there, untouched');
});

test('Sunday 11:00: preparing writes SUNDAY\'s calendar plan, the first item is Sunday 11:00, and the legacy Saturday plan receives ZERO writes', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  // A legacy Saturday-window plan exists before the cutover (the user's real situation).
  const saturday = app.authority.current();
  app.authority.saveItems(saturday, [item('sat-legacy', '10:00')]);
  const before = raw(app);
  app.authority.activateCalendar();

  const today = app.authority.current();
  prepareAs(app, today, [item('first', '11:00'), item('second', '18:00')]);

  assert.equal(raw(app), before, 'no operational or legacy record was written by any of it');
  const record = app.calendarRepository.read(SUN);
  assert.deepEqual(record.items.map(i => [i.id, i.when, i.whenTz]), [['first', '11:00', MANILA], ['second', '18:00', MANILA]]);
  assert.equal(app.authority.itemStartInstant(today, '11:00', record.items[0]), at(SUN, '11:00'));
  assert.equal(app.authority.preparation(today).targetDate, SUN);
  assert.equal(app.authority.items(today).length, 2);
  assert.equal(app.authority.items(saturday).length, 1, 'and the Saturday plan still holds exactly what it held');
});

test('Sunday 11:00: the Plan-by deadline evaluates THIS SAME Sunday plan (no operational-day indirection, no waiting until 18:00)', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  app.authority.activateCalendar();
  app.planByDeadline.proposeDeadline({ deadlineTime: '12:00', timezone: MANILA }, at('2026-01-01', '00:00'));
  prepareAs(app, app.authority.current(), [item('first', '11:30')]);
  const streak = app.authority.planningDeadlineStreak();
  assert.equal(streak.status, 'configured');
  assert.equal(streak.today.status, 'maintained');
  assert.equal(streak.today.deadlineInstantMs, at(SUN, '12:00'));
  assert.equal(streak.current, 1);
  // The deadline for Sunday belongs to Sunday: 08:00 under an 18:00 boundary is not bumped to Monday.
  assert.equal(app.authority.deadlineDateKeyForTarget(app.authority.current()), SUN);
});

test('an early Plan-by deadline (08:00) under the 18:00 legacy boundary still belongs to the plan\'s own date', () => {
  const app = makeApp({ nowMs: at(SUN, '07:00') });
  app.authority.activateCalendar();
  app.planByDeadline.proposeDeadline({ deadlineTime: '08:00', timezone: MANILA }, at('2026-01-01', '00:00'));
  assert.equal(app.authority.planningDeadlineStreak().today.status, 'pending');
  prepareAs(app, app.authority.current(), [item('early', '09:00')]);
  const result = app.authority.planningDeadlineStreak();
  assert.equal(result.today.status, 'maintained');
  assert.equal(result.today.deadlineInstantMs, at(SUN, '08:00'));
});

test('past the deadline with nothing prepared: missed on the calendar date, and the off-day toggle keys under that same date', () => {
  const app = makeApp({ nowMs: at(SUN, '13:00') });
  app.authority.activateCalendar();
  app.planByDeadline.proposeDeadline({ deadlineTime: '12:00', timezone: MANILA }, at('2026-01-01', '00:00'));
  assert.equal(app.authority.planningDeadlineStreak().today.status, 'missed');
  app.planByDeadline.declareOffDay(app.authority.deadlineDateKeyForTarget(app.authority.current()), at(SUN, '09:00'));
  assert.equal(app.authority.planningDeadlineStreak().today.status, 'maintained');
});

// ═══════════════════════════════════════════════════════════════════════════
// §10 — Plan Tomorrow is a calendar identity, not a boundary one
// ═══════════════════════════════════════════════════════════════════════════

test('Plan Tomorrow: 11:00 -> Sunday/Monday, 23:00 -> Sunday/Monday, Monday 02:00 -> Monday/Tuesday (never derived from 18:00)', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  app.authority.activateCalendar();
  const ids = () => [app.authority.current().dateKey, app.authority.upcoming().dateKey];
  assert.deepEqual(ids(), [SUN, MON]);
  app.setNow(at(SUN, '17:59')); assert.deepEqual(ids(), [SUN, MON]);
  app.setNow(at(SUN, '18:00')); assert.deepEqual(ids(), [SUN, MON], 'the old boundary instant changes nothing');
  app.setNow(at(SUN, '23:00')); assert.deepEqual(ids(), [SUN, MON]);
  app.setNow(at(MON, '02:00')); assert.deepEqual(ids(), [MON, TUE]);
  assert.equal(app.authority.dayAhead(2).dateKey, '2026-09-30');
  assert.deepEqual(app.authority.upcomingDays(3).map(t => t.dateKey), [MON, TUE, '2026-09-30']);
});

test('routing helpers name a date\'s own plan: containing(instant), dayForCalendarDate, dayForScheduledDate, targetById, daysOverlapping', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  app.authority.activateCalendar();
  assert.equal(app.authority.containing(at(SUN, '05:00')).id, SUN_ID, 'Sunday 05:00 is Sunday\'s, not the old Saturday window\'s');
  assert.equal(app.authority.containing(at(SUN, '23:59')).id, SUN_ID);
  assert.equal(app.authority.containing(at(MON, '00:00')).id, MON_ID);
  assert.equal(app.authority.dayForCalendarDate(MON).id, MON_ID);
  assert.equal(app.authority.dayForScheduledDate(MON, '09:00').target.id, MON_ID);
  assert.equal(app.authority.targetById(SUN_ID).dateKey, SUN);
  assert.deepEqual(app.authority.daysOverlappingCalendarDate(SUN).map(t => t.id), [SUN_ID]);
  assert.equal(app.authority.scheduledDateForTarget(app.authority.targetById(MON_ID)), MON);
});

test('history before the cutover date is still legacy-routed (the cutover is not retroactive)', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  app.authority.activateCalendar();
  assert.equal(app.authority.isCalendarAuthoritative('2026-09-26'), false);
  assert.equal(app.authority.isCalendarAuthoritative(SUN), true);
  assert.equal(app.authority.containing(at('2026-09-26', '12:00')).store, 'operational');
  assert.equal(app.authority.previous(app.authority.current()).store, 'operational', 'the chain hands over to the legacy day in force just before Sunday began');
  assert.equal(app.authority.previous(app.authority.current()).ref.boundaryStartDate, '2026-09-26', 'Saturday 23:59 belongs to the personal day that began Saturday 18:00');
});

// ═══════════════════════════════════════════════════════════════════════════
// §3 / §11 / §12 — cross-midnight representation, carryover, completion
// ═══════════════════════════════════════════════════════════════════════════

function sundayWithOvernight() {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  app.authority.activateCalendar();
  const sunday = app.authority.current();
  prepareAs(app, sunday, [
    item('a', '11:00'), item('b', '18:00', { kind: 'task' }), item('c', '23:00', { kind: 'task' }),
    item('d', '01:00', { whenDayOffset: 1, kind: 'task' }), item('e', '04:00', { whenDayOffset: 1, kind: 'task' }), item('f', '09:00', { whenDayOffset: 1, kind: 'task' }),
  ]);
  return { app, sunday };
}

test('ONE Sunday plan represents Sunday 11:00/18:00/23:00 and Monday 01:00/04:00/09:00 — each with its true instant, none cloned', () => {
  const { app, sunday } = sundayWithOvernight();
  const instants = Object.fromEntries(app.authority.items(sunday).map(i => [i.id, app.authority.itemInstants(sunday, i).startMs]));
  assert.deepEqual(instants, {
    a: at(SUN, '11:00'), b: at(SUN, '18:00'), c: at(SUN, '23:00'),
    d: at(MON, '01:00'), e: at(MON, '04:00'), f: at(MON, '09:00'),
  });
  assert.equal(app.calendarRepository.read(MON), null, 'no Monday plan exists');
  assert.deepEqual(Object.keys(app.calendarRepository.listAllRaw()), [SUN_ID]);
  assert.equal(app.authority.items(app.authority.upcoming()).length, 0);
});

test('Monday 02:00 while still working through Sunday\'s plan: today is Monday, and Sunday\'s Monday-dated items are its carryover', () => {
  const { app } = sundayWithOvernight();
  app.setNow(at(MON, '02:00'));
  assert.equal(app.authority.current().id, MON_ID);
  assert.equal(app.authority.upcoming().id, `cal1:${TUE}`);
  const carryover = app.authority.calendarCarryoverFor(MON);
  assert.equal(carryover.target.id, SUN_ID, 'the carryover items remain owned by Sunday\'s calendar plan');
  assert.deepEqual(carryover.items.map(i => i.id).sort(), ['d', 'e', 'f']);
  assert.equal(app.authority.calendarCarryoverFor(TUE).items.length, 0);
  assert.equal(app.authority.calendarCarryoverFor('2026-09-26'), null, 'no calendar carryover source before the cutover date');
});

test('completing a carryover item updates SUNDAY\'s plan only — no Monday clone — and undo uses the same authority', () => {
  const { app } = sundayWithOvernight();
  app.setNow(at(MON, '02:00'));
  const sunday = app.authority.targetById(SUN_ID);
  const done = app.authority.completeCarryoverItem({ target: sunday, itemId: 'd', stamp: stampFrom(app) });
  assert.equal(done.item.done, true);
  assert.equal(done.item.doneAt, at(MON, '02:00'));
  assert.equal(app.calendarRepository.read(SUN).items.find(i => i.id === 'd').done, true);
  assert.equal(app.calendarRepository.read(MON), null, 'nothing was written under Monday');
  assert.equal(Object.keys(app.calendarRepository.listAllRaw()).length, 1);
  app.setNow(at(MON, '02:01')); // a later instant: two writes at one identical updatedAt would (correctly) tie-break, not toggle
  const undone = app.authority.completeCarryoverItem({ target: sunday, itemId: 'd', stamp: stampFrom(app) });
  assert.equal(undone.item.done, false);
  assert.equal(app.calendarRepository.read(SUN).items.find(i => i.id === 'd').done, false);
});

test('only an item that really lands today is completable from history; every other historical edit stays refused', () => {
  const { app } = sundayWithOvernight();
  app.setNow(at(MON, '02:00'));
  const sunday = app.authority.targetById(SUN_ID);
  assert.equal(app.authority.completeCarryoverItem({ target: sunday, itemId: 'a', stamp: stampFrom(app) }), null, 'Sunday 11:00 is not live on Monday');
  assert.equal(app.authority.completeCarryoverItem({ target: sunday, itemId: 'missing', stamp: stampFrom(app) }), null);
  assert.throws(() => app.authority.updateItem({ sourceTarget: sunday, itemId: 'a', changes: { task: 'rewritten' }, stamp: stampFrom(app) }), /history/);
  assert.throws(() => app.authority.addItem({ destination: sunday, item: item('late', '09:00') }), /history/);
  assert.equal(app.calendarRepository.read(SUN).items.find(i => i.id === 'a').task, 'task a');
});

test('after-midnight completion in the same minute the plan\'s own date ends is still Sunday\'s record', () => {
  const { app } = sundayWithOvernight();
  app.setNow(at(MON, '00:00'));
  const result = app.authority.completeCarryoverItem({ target: app.authority.targetById(SUN_ID), itemId: 'e', stamp: stampFrom(app) });
  assert.equal(result.item.id, 'e');
  assert.equal(app.calendarRepository.read(SUN).items.find(i => i.id === 'e').done, true);
});

test('a Sunday-plan item at Monday 09:00 is NOT "unfinished from a previous day" at Monday 02:00 — only once its own span is over', () => {
  const { app } = sundayWithOvernight();
  app.setNow(at(MON, '02:00'));
  const staleIds = () => app.authority.staleUnfinished().items.filter(row => row.target.id === SUN_ID).map(row => row.item.id).sort();
  assert.deepEqual(staleIds(), ['a', 'b', 'c', 'd'], 'a/b/c and the 01:00 item are over; 04:00 and 09:00 are still ahead');
  app.setNow(at(MON, '10:00'));
  assert.deepEqual(staleIds(), ['a', 'b', 'c', 'd', 'e', 'f']);
});

test('an invalid time is refused by the authority: a range may not run past the end of the plan\'s second date', () => {
  const { app, sunday } = sundayWithOvernight();
  assert.equal(app.authority.validateItem(sunday, item('x', '23:00', { whenDayOffset: 1, durationMinutes: 120 })).reason, 'outside-plan-extent');
  assert.equal(app.authority.validateItem(sunday, item('x', '23:00', { durationMinutes: 120 })).ok, true, 'a Sunday 23:00 -> Monday 01:00 range is fine');
  assert.throws(() => app.authority.addItem({ destination: sunday, item: item('x', '23:00', { whenDayOffset: 1, durationMinutes: 120 }) }), /not valid/);
});

// ═══════════════════════════════════════════════════════════════════════════
// §16 / §22 — historical timezone truth; the old boundary decides nothing new
// ═══════════════════════════════════════════════════════════════════════════

test('changing the account timezone later does not move a scheduled Sunday instant', () => {
  const { app, sunday } = sundayWithOvernight();
  const snapshot = () => Object.fromEntries(app.authority.items(sunday).map(i => [i.id, app.authority.itemInstants(sunday, i).startMs]));
  const before = snapshot();
  app.tz.tz = LA; // the account moves
  app.authority.saveItems(sunday, app.authority.rawItems(sunday).map(i => (i.id === 'a' ? { ...i, done: true } : i))); // an unrelated later edit
  assert.deepEqual(snapshot(), before);
  assert.equal(app.calendarRepository.read(SUN).items.find(i => i.id === 'a').whenTz, MANILA);
  assert.equal(app.authority.targetById(SUN_ID).timezone, MANILA, 'the plan keeps the zone it was created in');
  assert.equal(app.authority.targetById(SUN_ID).startMs, at(SUN, '00:00'));
});

test('changing the legacy Personal Day boundary after a calendar plan exists changes nothing about it', () => {
  const { app } = sundayWithOvernight();
  const before = JSON.stringify(app.calendarRepository.read(SUN));
  app.live.proposeBoundary({ boundaryTime: '20:00', timezone: MANILA }, at(SUN, '11:30'));
  app.setNow(at(SUN, '21:00'));
  assert.equal(app.authority.current().id, SUN_ID);
  assert.equal(app.authority.upcoming().id, MON_ID);
  assert.equal(JSON.stringify(app.calendarRepository.read(SUN)), before);
  assert.equal(app.authority.boundaryChangeImpact({ boundaryTime: '06:00', timezone: MANILA }).orphaned.length, 0, 'a boundary change can strand nothing');
});

// ═══════════════════════════════════════════════════════════════════════════
// §7 / §18 — legacy compatibility, cutover, stale legacy writes
// ═══════════════════════════════════════════════════════════════════════════

test('legacy data does not disappear: the pre-cutover personal day stays readable and its unfinished work moves into Sunday\'s plan through the ordinary flow', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  const saturday = app.authority.current();
  prepareAs(app, saturday, [item('legacy-1', '10:00', { activity: 'learn', learningSessionId: 's' }), item('legacy-2', '14:00'), item('legacy-3', '', { done: true, doneAt: at(SUN, '09:00') })]);
  const legacyBefore = raw(app);
  app.authority.activateCalendar();

  const superseded = app.authority.supersededPlans();
  assert.equal(superseded.length, 1);
  assert.equal(superseded[0].store, 'operational');
  assert.deepEqual(superseded[0].items.map(i => i.id).sort(), ['legacy-1', 'legacy-2', 'legacy-3']);
  assert.ok(superseded[0].preparation, 'its preparation is still there');

  // The superseded day is "ended" as of the cutover: read-only, and its unfinished tasks are recoverable.
  const sourceTarget = app.authority.targetById(saturday.id);
  assert.throws(() => app.authority.assertDirectSchedulingTarget(sourceTarget), /history/);
  assert.deepEqual(app.authority.staleUnfinished().items.map(row => row.item.id).sort(), ['legacy-1', 'legacy-2']);

  const today = app.authority.current();
  const moved = app.authority.moveStaleItem({ sourceTarget, itemId: 'legacy-1', destination: today, stamp: stampFrom(app) });
  assert.equal(moved.moved, true);
  assert.equal(moved.destination.id, SUN_ID);
  assert.equal(app.authority.items(today).length, 1);
  assert.equal(app.authority.items(today)[0].carriedFromId, 'legacy-1');
  assert.equal(moved.item.activity, 'learn');
  assert.equal(moved.item.learningSessionId, 's');
  assert.equal(raw(app), legacyBefore, 'the legacy records were not rewritten by any of it');
  // The older plan says where the task went, so it does not read as still open there.
  assert.equal(app.authority.supersededPlans()[0].items.find(i => i.id === 'legacy-1').movedTo, SUN_ID);
  assert.equal(app.authority.supersededPlans()[0].items.find(i => i.id === 'legacy-2').movedTo, null);
  // Idempotent: the same task is never offered or moved twice.
  assert.equal(app.authority.moveStaleItem({ sourceTarget, itemId: 'legacy-1', destination: today, stamp: stampFrom(app) }).moved, false);
  assert.deepEqual(app.authority.staleUnfinished().items.map(row => row.item.id), ['legacy-2']);
});

test('concurrent same-source recovery to different dates converges to one authoritative live item in either delivery order', async () => {
  for (const reverse of [false, true]) {
    const db = fakeDatabase();
    const legacySeed = { '2026-09-26': { items: [item('source', '')], updatedAt: 1 } };
    const a = makeApp({ nowMs: at(SUN, '11:00'), boundary: null, db, deviceId: 'a', legacySeed, online: false });
    const b = makeApp({ nowMs: at(SUN, '11:00'), boundary: null, db, deviceId: 'b', legacySeed, online: false });
    a.authority.activateCalendar(); b.authority.activateCalendar();
    const claimA = a.authority.moveStaleItem({ sourceTarget: a.authority.targetById('2026-09-26'), itemId: 'source', destination: a.authority.current(), stamp: value => ({ ...value, updatedAt: 10, updatedBy: 'a' }) });
    const claimB = b.authority.moveStaleItem({ sourceTarget: b.authority.targetById('2026-09-26'), itemId: 'source', destination: b.authority.upcoming(), stamp: value => ({ ...value, updatedAt: 11, updatedBy: 'b' }) });
    assert.equal(claimA.carryId, claimB.carryId, 'identity is source-owned, not destination-owned');
    assert.deepEqual(claimA.item.relocationRevision, {
      schemaVersion: 1, sequence: 1, fromDayId: '2026-09-26', toDayId: `cal1:${SUN}`, updatedAt: 10, updatedBy: 'a',
    }, 'the materialized item carries its account-owned destination claim');
    assert.equal(claimB.item.relocationRevision.toDayId, `cal1:${MON}`);

    for (const device of reverse ? [b, a] : [a, b]) {
      device.state.online = true;
      device.calendar.attachLive();
      device.calendar.pushAllLocal();
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    for (const device of [a, b]) {
      device.calendar.attachLive();
      await new Promise(resolve => setTimeout(resolve, 0));
      device.authority.invalidate();
      const liveRecovered = [device.authority.current(), device.authority.upcoming()]
        .flatMap(target => device.authority.items(target))
        .filter(candidate => candidate.carriedFromId === 'source');
      assert.equal(liveRecovered.length, 1, `reverse=${reverse}: never two authoritative recovered copies`);
      assert.equal(device.authority.staleUnfinished().items.some(row => row.item.id === 'source'), false);
    }
  }
});

test('concurrent same-source recovery to the same date is one idempotent item', async () => {
  const db = fakeDatabase();
  const legacySeed = { '2026-09-26': { items: [item('source', '')], updatedAt: 1 } };
  const a = makeApp({ nowMs: at(SUN, '11:00'), boundary: null, db, deviceId: 'a', legacySeed, online: false });
  const b = makeApp({ nowMs: at(SUN, '11:00'), boundary: null, db, deviceId: 'b', legacySeed, online: false });
  a.authority.activateCalendar(); b.authority.activateCalendar();
  for (const device of [a, b]) device.authority.moveStaleItem({ sourceTarget: device.authority.targetById('2026-09-26'), itemId: 'source', destination: device.authority.current(), stamp: stampFrom(device) });
  for (const device of [a, b]) {
    device.state.online = true;
    device.calendar.attachLive();
    device.calendar.pushAllLocal();
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  assert.equal(a.authority.items(a.authority.current()).filter(candidate => candidate.carriedFromId === 'source').length, 1);
  assert.equal(b.authority.items(b.authority.current()).filter(candidate => candidate.carriedFromId === 'source').length, 1);
  assert.equal(a.authority.moveStaleItem({ sourceTarget: a.authority.targetById('2026-09-26'), itemId: 'source', destination: a.authority.current(), stamp: stampFrom(a) }).moved, false);
});

test('divergent recovery edits become an explicit order-independent conflict and resolve idempotently', async () => {
  let expectedConflict = null;
  for (const reverse of [false, true]) {
    const db = fakeDatabase();
    const legacySeed = { '2026-09-26': { items: [item('source', '')], updatedAt: 1 } };
    const a = makeApp({ nowMs: at(SUN, '11:00'), boundary: null, db, deviceId: 'a', legacySeed, online: false });
    const b = makeApp({ nowMs: at(SUN, '11:00'), boundary: null, db, deviceId: 'b', legacySeed, online: false });
    a.authority.activateCalendar(); b.authority.activateCalendar();
    const sourceA = a.authority.targetById('2026-09-26');
    const sourceB = b.authority.targetById('2026-09-26');
    const movedA = a.authority.moveStaleItem({ sourceTarget: sourceA, itemId: 'source', destination: a.authority.current(), stamp: value => ({ ...value, updatedAt: 10, updatedBy: 'a' }) });
    const movedB = b.authority.moveStaleItem({ sourceTarget: sourceB, itemId: 'source', destination: b.authority.upcoming(), stamp: value => ({ ...value, updatedAt: 11, updatedBy: 'b' }) });
    a.authority.updateItem({ sourceTarget: a.authority.current(), itemId: movedA.item.id, changes: { task: 'edited on A' }, stamp: value => ({ ...value, updatedAt: 20, updatedBy: 'a' }) });
    b.authority.updateItem({ sourceTarget: b.authority.upcoming(), itemId: movedB.item.id, changes: { task: 'edited on B' }, stamp: value => ({ ...value, updatedAt: 21, updatedBy: 'b' }) });

    for (const device of reverse ? [b, a] : [a, b]) {
      device.state.online = true;
      device.calendar.attachLive();
      device.calendar.pushAllLocal();
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    for (const device of [a, b]) {
      device.calendar.attachLive();
      await new Promise(resolve => setTimeout(resolve, 0));
      device.authority.invalidate();
    }

    const describe = conflict => ({
      source: [conflict.sourceDayId, conflict.sourceItemId],
      candidates: conflict.candidates.map(candidate => [candidate.dayId, candidate.item.task, candidate.relocation.updatedBy]),
    });
    const conflictA = a.authority.recoveryConflicts()[0];
    const conflictB = b.authority.recoveryConflicts()[0];
    assert.ok(conflictA && conflictB, 'the losing edited payload must be user-visible/recoverable');
    assert.deepEqual(describe(conflictA), describe(conflictB));
    if (expectedConflict) assert.deepEqual(describe(conflictA), expectedConflict, 'reverse delivery derives the identical conflict');
    expectedConflict = describe(conflictA);
    assert.deepEqual(conflictA.candidates.map(candidate => candidate.item.task), ['edited on B', 'edited on A']);
    const otherAccount = makeApp({
      nowMs: at(SUN, '11:00'), boundary: null, db, deviceId: 'other',
      owner: { room: 'uid_B' }, legacySeed,
    });
    assert.deepEqual(otherAccount.authority.recoveryConflicts(), [], 'account A recovery conflicts are inert and invisible to account B');
    const live = [a.authority.current(), a.authority.upcoming()]
      .flatMap(target => a.authority.items(target))
      .filter(candidate => candidate.carriedFromId === 'source');
    assert.equal(live.length, 1, 'a conflict never creates two simultaneous live authoritative tasks');

    const chosen = conflictA.candidates.find(candidate => candidate.item.task === 'edited on A');
    const resolved = a.authority.resolveRecoveryConflict({
      sourceDayId: conflictA.sourceDayId,
      sourceItemId: conflictA.sourceItemId,
      candidateDayId: chosen.dayId,
      stamp: value => ({ ...value, updatedAt: 30, updatedBy: 'resolver' }),
    });
    assert.equal(resolved.resolved, true);
    assert.equal(a.authority.recoveryConflicts().length, 0);
    assert.equal(a.authority.resolveRecoveryConflict({
      sourceDayId: conflictA.sourceDayId,
      sourceItemId: conflictA.sourceItemId,
      candidateDayId: chosen.dayId,
      stamp: value => ({ ...value, updatedAt: 31, updatedBy: 'resolver' }),
    }).resolved, false, 'replaying the same resolution is idempotent');
    a.calendar.pushAllLocal();
    a.calendar.pushAllLocal();
    await new Promise(resolve => setTimeout(resolve, 0));
    b.authority.invalidate();
    assert.equal(b.authority.recoveryConflicts().length, 0, 'the higher resolution revision converges');
    const resolvedLive = [b.authority.current(), b.authority.upcoming()]
      .flatMap(target => b.authority.items(target))
      .filter(candidate => candidate.carriedFromId === 'source');
    assert.deepEqual(resolvedLive.map(candidate => candidate.task), ['edited on A']);
    const rawLosing = b.calendarRepository.read(MON).items.find(candidate => candidate.carriedFromId === 'source');
    assert.equal(rawLosing.task, 'edited on B', 'losing provenance remains in raw history for audit/recovery');
  }
});

test('a legacy plans[dateKey] plan for a date on/after the cutover is never the calendar plan\'s twin: calendar wins deterministically, legacy stays discoverable', () => {
  const legacySeed = { [MON]: { items: [{ id: 'old-mon', task: 'Prepared before the cutover', when: '', done: false, updatedAt: 5, updatedBy: 'old' }], updatedAt: 5 } };
  const app = makeApp({ nowMs: at(SUN, '11:00'), boundary: null, legacySeed });
  app.authority.activateCalendar();
  const tomorrow = app.authority.upcoming();
  assert.equal(tomorrow.store, 'calendar');
  assert.equal(app.authority.items(tomorrow).length, 0, 'the calendar plan does not silently inherit the legacy one');
  assert.deepEqual(app.authority.supersededPlans().map(p => [p.store, p.dateKey, p.items[0].id]), [['legacy', MON, 'old-mon']]);
  assert.equal(app.legacy.plans[MON].items.length, 1);
  // Adopting is an explicit, non-destructive move.
  const target = app.authority.targetById(MON);
  const moved = app.authority.moveStaleItem({ sourceTarget: target, itemId: 'old-mon', destination: tomorrow, stamp: stampFrom(app) });
  assert.equal(moved.moved, true);
  assert.equal(app.authority.items(tomorrow)[0].task, 'Prepared before the cutover');
});

test('a never-enabled account (no Personal Day at all) cuts over the same way: today and tomorrow become calendar plans', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00'), boundary: null });
  assert.equal(app.authority.current().store, 'legacy');
  app.authority.activateCalendar();
  assert.deepEqual([app.authority.current().id, app.authority.upcoming().id], [SUN_ID, MON_ID]);
});

test('an account that never activates is untouched by any of this', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00'), boundary: null });
  const today = app.authority.current();
  app.authority.saveItems(today, [item('legacy', '09:00')]);
  assert.equal(app.authority.current().store, 'legacy');
  assert.equal(app.calendarRepository.listAllActivationsRaw().length, 0);
  assert.deepEqual(app.calendarRepository.listAllRaw(), {});
  assert.equal(app.legacy.plans[SUN].items[0].id, 'legacy');
});

test('writing to a calendar plan before the account has activated is refused by construction (no split-brain writer)', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  assert.throws(() => app.authority.saveItems(app.authority.calendarTarget(SUN), [item('x')]), /not active/);
  assert.equal(app.calendarRepository.read(SUN), null);
});

// ═══════════════════════════════════════════════════════════════════════════
// §17 — account isolation
// ═══════════════════════════════════════════════════════════════════════════

test('a direct A -> B switch: no A plan, deadline, cutover or carryover reaches B, and B -> A restores A', () => {
  const { app } = sundayWithOvernight();
  app.planByDeadline.proposeDeadline({ deadlineTime: '12:00', timezone: MANILA }, at('2026-01-01', '00:00'));
  app.setNow(at(MON, '02:00'));
  assert.equal(app.authority.calendarCarryoverFor(MON).items.length, 3);

  app.owner.room = 'uid_B';
  app.authority.invalidate();
  assert.equal(app.authority.authorityState(), 'unknown', 'B is not inferred legacy from A state or absent cache');
  assert.equal(app.authority.calendarActive(), false, 'B has its own (absent) cutover');
  assert.equal(app.authority.current(), null, 'writes fail closed while B hydrates');
  app.calendar.attachLive();
  assert.equal(app.authority.authorityState(), 'legacy', 'B becomes legacy only after B\'s snapshot');
  assert.equal(app.authority.current().store, 'legacy', 'B has no Personal Day of its own: plain legacy routing');
  assert.equal(app.authority.calendarCarryoverFor(MON), null);
  assert.deepEqual(app.authority.supersededPlans(), []);
  assert.deepEqual(app.calendarRepository.listAllRaw(), {});
  assert.deepEqual(app.planByDeadline.readDeadlines(), []);
  assert.equal(app.authority.planningDeadlineStreak().status, 'unenforced');
  assert.throws(() => app.calendar.writePlanItems(SUN, [item('leak')]), /not active/);

  app.owner.room = 'uid_A';
  app.authority.invalidate();
  assert.equal(app.authority.authorityState(), 'calendar', 'A cached cutover restores A independently');
  assert.equal(app.authority.calendarActive(), true);
  assert.equal(app.authority.calendarCarryoverFor(MON).items.length, 3);
  assert.equal(app.calendarRepository.read(SUN).items.length, 6);
});

test('sign-out empties the calendar state: no active cutover, no plans, no writes', () => {
  const { app } = sundayWithOvernight();
  app.owner.room = null;
  app.authority.invalidate();
  assert.equal(app.authority.calendarActive(), false);
  assert.deepEqual(app.calendarRepository.listAllRaw(), {});
  assert.throws(() => app.calendar.activate(), /No account is active/);
});

test('the same item id in two accounts never collides', () => {
  const dbA = fakeDatabase();
  const a = makeApp({ nowMs: at(SUN, '11:00'), db: dbA, owner: { room: 'uid_A' } });
  const b = makeApp({ nowMs: at(SUN, '11:00'), db: dbA, owner: { room: 'uid_B' } });
  a.authority.activateCalendar(); b.authority.activateCalendar();
  a.authority.saveItems(a.authority.current(), [item('same', '10:00')]);
  b.authority.saveItems(b.authority.current(), [item('same', '15:00')]);
  assert.equal(a.calendarRepository.read(SUN).items[0].when, '10:00');
  assert.equal(b.calendarRepository.read(SUN).items[0].when, '15:00');
});

// ═══════════════════════════════════════════════════════════════════════════
// §8 / §18 — cross-device cutover, offline, stale devices
// ═══════════════════════════════════════════════════════════════════════════

test('device A adopts calendar authority and prepares Sunday; stale device B (offline on the old model) reconnects and follows — it never writes a competing legacy Sunday plan', async () => {
  const db = fakeDatabase();
  const phone = makeApp({ nowMs: at(SUN, '11:00'), db, deviceId: 'phone' });
  const mac = makeApp({ nowMs: at(SUN, '11:00'), db, deviceId: 'mac', online: false });
  // Work written by the already-installed old version before this new startup remains recoverable.
  const oldMacDay = mac.live.planningDays().current;
  mac.live.writePlanItems(oldMacDay, [item('mac-offline-legacy', '13:00')], mac.live.revisions());

  phone.calendar.attachLive();
  phone.authority.activateCalendar();
  prepareAs(phone, phone.authority.current(), [item('from-phone', '11:00')]);
  await new Promise(resolve => setTimeout(resolve, 0));

  // The Mac has not heard: absence of a cache is UNKNOWN, not permission to create new legacy truth.
  assert.equal(mac.authority.authorityState(), 'unknown');
  assert.equal(mac.authority.current(), null);
  assert.throws(() => mac.authority.saveItems(mac.authority.legacyTarget(SUN), [item('must-not-write')]), /authority.*sync/i);

  // Reconnect: it learns the cutover from the account.
  mac.state.online = true;
  mac.calendar.attachLive();
  mac.calendar.pushAllLocal();
  await new Promise(resolve => setTimeout(resolve, 0));
  mac.authority.invalidate();

  assert.equal(mac.authority.calendarActive(), true);
  assert.equal(mac.authority.calendarActivation().deviceId, 'phone');
  const macToday = mac.authority.current();
  assert.equal(macToday.store, 'calendar');
  assert.deepEqual(mac.authority.items(macToday).map(i => i.id), ['from-phone'], 'the Mac reads the phone\'s Sunday plan');
  // The phone prepared with NO routines (an empty array the database drops): the Mac still reads it as prepared.
  assert.ok(mac.authority.preparation(macToday), 'preparation survived the cloud round trip');
  assert.equal(mac.authority.readyNow(macToday), true);

  // Its offline legacy work was NOT discarded and did NOT become a second current plan: it is surfaced.
  assert.deepEqual(mac.authority.supersededPlans().map(p => p.items.map(i => i.id)), [['mac-offline-legacy']]);
  const moved = mac.authority.moveStaleItem({ sourceTarget: mac.authority.targetById(mac.authority.supersededPlans()[0].id), itemId: 'mac-offline-legacy', destination: macToday, stamp: stampFrom(mac) });
  assert.equal(moved.moved, true);
  assert.deepEqual(mac.authority.items(macToday).map(i => i.id).sort(), [moved.carryId, 'from-phone'].sort());
});

test('two devices that each activated while offline converge on the SAME (earliest) cutover, in either delivery order', async () => {
  for (const flip of [false, true]) {
    const db = fakeDatabase();
    const phone = makeApp({ nowMs: at(SUN, '11:00'), db, deviceId: 'phone', online: false });
    const mac = makeApp({ nowMs: at(SUN, '15:00'), db, deviceId: 'mac', online: false });
    phone.authority.activateCalendar();
    mac.authority.activateCalendar();
    const order = flip ? [mac, phone] : [phone, mac];
    for (const device of order) { device.state.online = true; device.calendar.attachLive(); device.calendar.pushAllLocal(); await new Promise(resolve => setTimeout(resolve, 0)); }
    for (const device of [phone, mac]) device.calendar.attachLive();
    await new Promise(resolve => setTimeout(resolve, 0));
    for (const device of [phone, mac]) {
      device.authority.invalidate();
      assert.equal(device.authority.calendarActivation().deviceId, 'phone', `flip=${flip}: the earliest activation wins on ${device === phone ? 'phone' : 'mac'}`);
      assert.equal(device.authority.calendarActivation().activationDate, SUN);
    }
  }
});

test('two devices\' offline edits to the same calendar plan merge per item; neither overwrites the other', async () => {
  const db = fakeDatabase();
  const phone = makeApp({ nowMs: at(SUN, '11:00'), db, deviceId: 'phone' });
  const mac = makeApp({ nowMs: at(SUN, '11:00'), db, deviceId: 'mac' });
  phone.calendar.attachLive(); mac.calendar.attachLive();
  phone.authority.activateCalendar();
  await new Promise(resolve => setTimeout(resolve, 0));
  mac.authority.invalidate();
  phone.state.online = false; mac.state.online = false;
  phone.authority.saveItems(phone.authority.current(), [item('from-phone', '11:00')]);
  mac.authority.saveItems(mac.authority.current(), [item('from-mac', '12:00')]);
  phone.state.online = true; mac.state.online = true;
  phone.calendar.pushAllLocal(); mac.calendar.pushAllLocal();
  await new Promise(resolve => setTimeout(resolve, 0));
  phone.calendar.attachLive(); mac.calendar.attachLive();
  for (const device of [phone, mac]) assert.deepEqual(device.calendarRepository.read(SUN).items.map(i => i.id).sort(), ['from-mac', 'from-phone']);
});

// ═══════════════════════════════════════════════════════════════════════════
// §1 — streaks across the cutover
// ═══════════════════════════════════════════════════════════════════════════

test('the planning streak carries across the cutover: legacy days keep their credit, calendar days extend it', () => {
  const prepared = (dateKey, firstPreparedAt) => ({ items: [{ id: `p-${dateKey}`, task: 'x', when: '', done: false }], updatedAt: 1, preparation: { schemaVersion: 1, targetDate: dateKey, timezone: MANILA, firstPreparedAt, firstPreparedBy: 'd', firstPreparedMode: 'normal', lastPreparedAt: firstPreparedAt, lastPreparedMode: 'normal', updatedBy: 'd', intentionalBlank: false, routineInstanceIds: [], oneOffItemIds: [`p-${dateKey}`] } });
  const legacySeed = {
    '2026-09-25': prepared('2026-09-25', at('2026-09-24', '20:00')),
    '2026-09-26': prepared('2026-09-26', at('2026-09-25', '20:00')),
    [SUN]: prepared(SUN, at('2026-09-26', '20:00')),
  };
  const app = makeApp({ nowMs: at(SUN, '11:00'), boundary: null, legacySeed });
  const before = app.authority.streak();
  app.authority.activateCalendar();
  const tomorrow = app.authority.upcoming();
  prepareAs(app, tomorrow, [item('mon-priority')]);
  const after = app.authority.streak();
  assert.equal(after.todayEarned, true, 'Monday\'s calendar plan was prepared before Monday began');
  assert.ok(after.current >= before.current, 'the cutover did not reset the streak');
  assert.ok(after.current >= 3, `streak ${after.current} should count the two legacy days + Saturday (judged by its legacy successor) + today`);
});

test('the Plan-by streak counts calendar days back to the cutover date and stops there (no invented history)', () => {
  const app = makeApp({ nowMs: at(SUN, '09:00'), boundary: null });
  app.authority.activateCalendar();
  app.planByDeadline.proposeDeadline({ deadlineTime: '08:00', timezone: MANILA }, at(SUN, '08:30'));
  prepareAs(app, app.authority.current(), [item('sun-priority', '10:00')]);
  const streak = app.authority.planningDeadlineStreak(at(SUN, '09:00'));
  assert.equal(streak.status, 'configured');
  // TASK-107 (owner rule 2026-12-24): a date before the first saved deadline is judged by noon. It used to be left out (0).
  assert.equal(streak.current, 1, 'the 08:00 deadline starts on Monday, so noon governs Sunday: planned at 09:00 counts');
  assert.equal(streak.today.deadlineInstantMs, at(SUN, '12:00'));
  app.setNow(at(TUE, '07:00'));
  assert.equal(app.authority.planningDeadlineStreak().status, 'configured');
});

// ═══════════════════════════════════════════════════════════════════════════
// §20 — Review compatibility
// ═══════════════════════════════════════════════════════════════════════════

test('Review: Sunday\'s plan context includes its Monday 02:00 item and the actual keeps its factual Monday timestamp (no duplication)', () => {
  const { app, sunday } = sundayWithOvernight();
  app.setNow(at(MON, '12:00'));
  const window = app.authority.evidenceWindow(sunday);
  assert.equal(window.startMs, at(SUN, '00:00'));
  assert.equal(window.endMs, at(MON, '00:00'), 'the home window is the calendar date; nothing about the plan is copied into Monday');
  const overnight = app.authority.items(sunday).find(i => i.id === 'd');
  assert.equal(app.authority.itemInstants(sunday, overnight).startMs, at(MON, '01:00'));
  assert.equal(app.authority.classifyItemActual(sunday, { ...overnight, done: true, doneAt: at(MON, '01:30') }, {}), 'done');
  assert.equal(app.authority.classifyItemActual(sunday, { ...overnight, done: true, doneAt: at(SUN, '20:00') }, {}), 'done', 'done during the plan\'s own date is not "early"');
  assert.equal(app.authority.classifyItemActual(sunday, { ...overnight, done: true, doneAt: at('2026-09-26', '20:00') }, {}), 'done-early');
});

test('Review extent is frozen to the calendar plan home timezone and item-owned instants after the account timezone changes', () => {
  const { app, sunday } = sundayWithOvernight();
  const overnight = app.authority.items(sunday).find(candidate => candidate.id === 'd');
  const itemBefore = app.authority.itemInstants(sunday, overnight);
  const before = app.authority.reviewEvidenceWindow(sunday);
  app.tz.tz = LA;
  const historical = app.authority.calendarTarget(SUN);
  const itemAfter = app.authority.itemInstants(historical, app.authority.items(historical).find(candidate => candidate.id === 'd'));
  assert.deepEqual(app.authority.reviewEvidenceWindow(historical), before);
  assert.deepEqual(itemAfter, itemBefore);
});

test('activity and reference survive ordinary edits and cross-day moves', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00') });
  app.authority.activateCalendar();
  const sourceTarget = app.authority.current(), destination = app.authority.upcoming();
  const task = item('p', '', { activity: 'sop', sopId: 'guide', kind: 'task' });
  app.authority.saveItems(sourceTarget, [task]);
  app.authority.updateItem({ sourceTarget, itemId: 'p', changes: { task: 'edited' }, stamp: stampFrom(app) });
  app.authority.updateItem({ sourceTarget, itemId: 'p', destination, stamp: stampFrom(app) });
  const [saved] = app.calendarRepository.read(MON).items;
  assert.deepEqual([saved.task, saved.kind, saved.activity, saved.sopId], ['edited', 'task', 'sop', 'guide']);
});

// ═══════════════════════════════════════════════════════════════════════════
// TASK-111 — an unfinished task moved more than once ends in the day chosen last, once, on every device
// ═══════════════════════════════════════════════════════════════════════════

const SOURCE_DAY = '2026-09-26';
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
/** Two devices of one account. `z` sorts after `a`, so both sides of the writer tie are covered. */
function movers({ online = true, source = {} } = {}) {
  const db = fakeDatabase();
  const legacySeed = { [SOURCE_DAY]: { items: [item('source', '', source)], updatedAt: 1 } };
  const [a, z] = ['a', 'z'].map(deviceId => makeApp({ nowMs: at(SUN, '11:00'), boundary: null, db, deviceId, legacySeed, online }));
  a.authority.activateCalendar(); z.authority.activateCalendar();
  return { a, z };
}
let moveClock = at(SUN, '11:00');
const by = name => value => ({ ...value, updatedAt: ++moveClock, updatedBy: name });
const move = (app, name, day, method = 'rescheduleStaleItem') => app.authority[method]({
  sourceTarget: app.authority.targetById(SOURCE_DAY), itemId: 'source', destination: app.authority.targetById(`cal1:${day}`), stamp: by(name) });
/** The user's Remove: the copy stays as a deleted record. */
function removeCopy(app, name, day) {
  const target = app.authority.targetById(`cal1:${day}`);
  app.authority.saveItems(target, app.authority.rawItems(target).map(entry => (entry.carriedFromId === 'source' ? by(name)({ ...entry, deleted: true }) : entry)));
}
const placed = app => [SUN, MON, TUE].filter(day => app.authority.items(app.authority.targetById(`cal1:${day}`)).some(entry => entry.carriedFromId === 'source'));
const unfinished = app => app.authority.staleUnfinished().items.map(row => row.item.id);
/** Both devices online, each after a reconnect: a device only hears a NEW plan further ahead than tomorrow when it reads all plans again. */
async function sync(...apps) {
  for (let round = 0; round < 2; round++) for (const app of apps) {
    app.calendar.detach();
    app.state.online = true; app.calendar.attachLive(); app.calendar.pushAllLocal(); await settle(); app.authority.invalidate();
  }
}

test('TASK-111: moved to tomorrow and then back to today, the task is in today, once, on both devices', async () => {
  for (const writer of ['a', 'z']) {
    const { a, z } = movers();
    assert.equal(move(a, writer, MON).moved, true);
    assert.deepEqual(placed(a), [MON]);
    assert.equal(move(a, writer, SUN).moved, true);
    assert.deepEqual(placed(a), [SUN]);
    assert.deepEqual(unfinished(a), []);
    await sync(a, z);
    for (const app of [a, z]) { assert.deepEqual(placed(app), [SUN]); assert.deepEqual(unfinished(app), []); }
  }
});

test('TASK-111: moved many times, also between two devices, the last chosen day wins every time', async () => {
  const { a, z } = movers();
  const path = [[a, 'a', MON], [z, 'z', SUN], [a, 'a', TUE], [a, 'a', SUN], [z, 'z', TUE], [a, 'a', MON], [a, 'a', SUN]];
  for (const [app, name, day] of path) {
    assert.equal(move(app, name, day).moved, true);
    await sync(a, z);
    for (const device of [a, z]) { assert.deepEqual(placed(device), [day]); assert.deepEqual(unfinished(device), []); }
  }
});

test('TASK-111: removed from tomorrow, back in Unfinished, then moved to today or to the same day again: it is there', async () => {
  for (const again of [SUN, MON]) for (const [first, second] of [['a', 'z'], ['z', 'a']]) {
    const { a, z } = movers();
    move(a, first, MON, 'moveStaleItem'); removeCopy(a, first, MON);
    await sync(a, z);
    assert.deepEqual(unfinished(z), ['source']);
    assert.equal(move(z, second, again, 'moveStaleItem').moved, true);
    await sync(a, z);
    for (const app of [a, z]) { assert.deepEqual(placed(app), [again]); assert.deepEqual(unfinished(app), []); }
  }
});

test('TASK-111: moves made on two devices without a connection converge to one day, in either order of arrival', async () => {
  for (const reverse of [false, true]) {
    const { a, z } = movers({ online: false });
    move(a, 'a', MON); move(a, 'a', SUN); // chosen last on a: today, after two moves
    move(z, 'z', TUE);
    await sync(...(reverse ? [z, a] : [a, z]));
    assert.deepEqual(placed(a), [SUN]);
    assert.deepEqual(placed(z), [SUN]);
    // Both devices move on from the same place at once: still one day, the same on both, never none.
    a.state.online = z.state.online = false;
    move(a, 'a', TUE); move(z, 'z', MON);
    await sync(...(reverse ? [z, a] : [a, z]));
    assert.equal(placed(a).length, 1);
    assert.deepEqual(placed(z), placed(a));
    for (const app of [a, z]) assert.deepEqual(unfinished(app), []);
  }
});

test('TASK-111: a device that has not heard of the new day yet still wins with a later choice', async () => {
  const { a, z } = movers();
  move(z, 'z', SUN); await settle(); a.authority.invalidate();
  assert.deepEqual(placed(a), [SUN]);
  move(z, 'z', TUE); await settle(); a.authority.invalidate();
  assert.deepEqual(placed(a), [], 'a plan further ahead than tomorrow is not heard live (as before)');
  assert.equal(move(a, 'a', MON).moved, true);
  await sync(a, z);
  for (const app of [a, z]) { assert.deepEqual(placed(app), [MON]); assert.deepEqual(unfinished(app), []); }
});

/** What the version before this fix stored: a deleted copy in tomorrow and a live one in today, with the same move number. */
function leftByTheBug(app) {
  const claim = (day, extra) => ({ ...item(`ocarry1|${SOURCE_DAY}|source`, '', { updatedBy: 'a', updatedAt: 10 }), carriedFromId: 'source', carriedFromDayId: SOURCE_DAY, ...extra,
    relocationRevision: { schemaVersion: 1, sequence: 1, fromDayId: SOURCE_DAY, toDayId: `cal1:${day}`, updatedAt: 10, updatedBy: 'a' } });
  for (const [day, extra] of [[MON, { deleted: true }], [SUN, {}]]) app.calendar.writePlanItems(day, [claim(day, extra)]);
  app.authority.invalidate();
}

test('TASK-111: a task already lost this way is in Unfinished, and every day can be chosen for it again', async () => {
  for (const day of [SUN, MON, TUE]) for (const method of ['moveStaleItem', 'rescheduleStaleItem']) {
    const { a, z } = movers();
    leftByTheBug(a);
    assert.deepEqual(placed(a), []);
    assert.deepEqual(unfinished(a), ['source']);
    assert.equal(a.authority.staleMoveDestination('source', SOURCE_DAY), null, 'a copy that is in no plan is no destination');
    assert.equal(move(a, 'a', day, method).moved, true);
    await sync(a, z);
    for (const app of [a, z]) { assert.deepEqual(placed(app), [day]); assert.deepEqual(unfinished(app), []); }
  }
});

test('TASK-111: a refused change of day leaves the task where it was', () => {
  const { a } = movers();
  move(a, 'a', MON);
  const seed = a.legacy.plans[SOURCE_DAY].items;
  a.legacy.plans[SOURCE_DAY].items = [{ ...seed[0], done: true }];
  a.authority.invalidate();
  assert.throws(() => move(a, 'a', SUN), /already done/);
  assert.deepEqual(placed(a), [MON]);
  a.legacy.plans[SOURCE_DAY].items = seed;
  const monday = a.authority.targetById(MON_ID);
  a.authority.saveItems(monday, a.authority.rawItems(monday).map(entry => ({ ...entry, done: true, doneAt: 5 })));
  assert.throws(() => move(a, 'a', SUN), /already done/, 'finished where it was moved to: the tick is not thrown away');
  assert.deepEqual(placed(a), [MON]);
});

test('TASK-111: the original day is not rewritten, and the task keeps one id, so its logged time stays with it', () => {
  const { a } = movers();
  const before = raw(a);
  const first = move(a, 'a', MON), second = move(a, 'a', SUN);
  assert.equal(second.carryId, first.carryId);
  assert.equal(raw(a), before);
});

/** What the server's own plan reader says about everything this account has stored. */
async function serverReads(app, day = SUN) {
  const { createPlanRead } = await import('./functions/src/plan-read.js');
  await sync(app);
  const room = { ...structuredClone(app.db.getAt('rooms/uid_A') || {}), settings: { timezone: MANILA }, plans: structuredClone(app.legacy.plans) };
  const read = await createPlanRead({ roomId: 'uid_A' }, { domain: { readRoomCollection: async (_identity, name) => structuredClone(room[name] ?? null) }, nowMs: app.clock.now });
  return (await read.read({ store: 'calendar', id: `cal1:${day}` })).items.map(entry => entry.itemId);
}

test('TASK-111: after every kind of move the server can still read the account\'s plans, and finds the task in the chosen day', async () => {
  const id = `ocarry1|${SOURCE_DAY}|source`;
  const flows = {
    'moved once': [['move', MON]],
    'day changed': [['move', MON], ['move', SUN]],
    'day changed many times': [['move', MON], ['move', SUN], ['move', TUE], ['move', MON], ['move', SUN]],
    'removed, then moved': [['move', MON], ['remove', MON], ['move', SUN]],
    'day changed, removed, moved to the first day again': [['move', MON], ['move', SUN], ['remove', SUN], ['move', MON]],
  };
  for (const [name, steps] of Object.entries(flows)) for (const writer of ['a', 'z']) {
    const { a } = movers();
    for (const [step, day] of steps) if (step === 'move') move(a, writer, day); else removeCopy(a, writer, day);
    for (const day of [SUN, MON, TUE]) assert.deepEqual(await serverReads(a, day), day === steps.at(-1)[1] ? [id] : [], `${name}, ${day}`);
  }
  const { a } = movers();
  leftByTheBug(a);
  move(a, 'a', TUE);
  assert.deepEqual(await serverReads(a, TUE), [id], 'a task lost before this change, moved again');
});

test('TASK-111: a copy from before the calendar plans has another id: the new day still counts as the later choice, also when the old copy could not be deleted', () => {
  const app = makeApp({ nowMs: at(SUN, '11:00'), boundary: null, legacySeed: { [SOURCE_DAY]: { items: [item('source')], updatedAt: 1 } } });
  const go = (day, method) => app.authority[method]({ sourceTarget: app.authority.targetById(SOURCE_DAY), itemId: 'source', destination: app.authority.targetById(day), stamp: by('a') });
  const old = go(SUN, 'moveStaleItem');
  app.authority.activateCalendar();
  const saveItems = app.legacy.saveItems;
  app.legacy.saveItems = () => { throw new Error('storage is full'); };
  assert.throws(() => go(MON_ID, 'rescheduleStaleItem'), /storage is full/);
  app.legacy.saveItems = saveItems;
  app.authority.invalidate();
  const found = app.authority.staleMoveDestination('source', SOURCE_DAY);
  assert.equal(found?.dayId, MON_ID);
  assert.notEqual(found.itemId, old.carryId);
  assert.deepEqual(app.authority.recoveryConflicts(), []);
});

test('TASK-111: a day that does not take the task is an error, never "moved", and the task stays where it was', () => {
  for (const moved of [false, true]) {
    const { a } = movers();
    if (moved) move(a, 'a', MON);
    const write = a.calendar.writePlanItems;
    a.calendar.writePlanItems = () => {}; // the store says nothing and keeps nothing
    assert.throws(() => move(a, 'a', SUN), /could not be placed/);
    a.calendar.writePlanItems = write;
    a.authority.invalidate();
    assert.deepEqual(placed(a), moved ? [MON] : []);
    assert.deepEqual(unfinished(a), moved ? [] : ['source']);
  }
});

test('TASK-111: the server\'s copy of the move rules sees the task in the same day', async () => {
  const shared = await import('./functions/shared/plan-item-relocation.js');
  const { a } = movers();
  move(a, 'a', MON); move(a, 'a', SUN);
  const records = a.calendarRepository.listAllRaw();
  const canonical = shared.canonicalPlanItemRelocations(records);
  assert.deepEqual(Object.entries(records).filter(([id, record]) => record.items.some(entry => shared.planItemIsActiveInDay(entry, id, canonical))).map(([id]) => id), [SUN_ID]);
});

// ═══════════════════════════════════════════════════════════════════════════
// TASK-129 — a carried task whose day is changed in the plan's own form never makes the server refuse the account's plans
// ═══════════════════════════════════════════════════════════════════════════

const CARRY_ID = `ocarry1|${SOURCE_DAY}|source`, WED = '2026-09-30', FORM_DAYS = [SUN, MON, TUE, WED];
const dayOf = (app, day) => app.authority.targetById(`cal1:${day}`);
const heldBy = (app, id = CARRY_ID) => FORM_DAYS.filter(day => app.authority.items(dayOf(app, day)).some(entry => entry.id === id));
/** What the plan's own form does: change the day, or only the content when `day` is the day it is in. */
const form = (app, name, day, changes = {}, id = CARRY_ID) => app.authority.updateItem({ sourceTarget: dayOf(app, heldBy(app, id)[0]), itemId: id, destination: dayOf(app, day), changes, stamp: by(name) });
const removeIt = (app, name, id = CARRY_ID) => {
  const target = dayOf(app, heldBy(app, id)[0]);
  app.authority.saveItems(target, app.authority.rawItems(target).map(entry => (entry.id === id ? by(name)({ ...entry, deleted: true }) : entry)));
};
async function serverHas(app, id = CARRY_ID) {
  const days = [];
  for (const day of FORM_DAYS) if ((await serverReads(app, day)).includes(id)) days.push(day);
  return days;
}

test('TASK-129: every way to change the day in the form keeps the plans readable for the server, and the task is in the chosen day once, on both devices', async () => {
  const flows = {
    forward: [[MON], [TUE]], back: [[TUE], [MON]], 'there and back': [[MON], [TUE], [MON]], 'to today': [[MON], [SUN]],
    'many times': [[MON], [TUE], [SUN], [WED], [MON], [TUE], [MON]],
  };
  for (const [name, [[first], ...rest]] of Object.entries(flows)) for (const writers of ['aa', 'zz', 'az', 'za']) {
    const { a, z } = movers(), apps = { a, z };
    move(a, 'a', first); await sync(a, z);
    for (const [step, [day]] of rest.entries()) {
      const writer = writers[step % 2];
      assert.equal(form(apps[writer], writer, day).moved, true);
      await sync(a, z);
      for (const app of [a, z]) { assert.deepEqual(heldBy(app), [day], name); assert.deepEqual(unfinished(app), [], name); }
      assert.deepEqual(await serverHas(a), [day], `${name} ${writers}`);
    }
  }
});

test('TASK-129: after a change of day the task can be edited, finished, deleted, moved from Unfinished again and moved once more', async () => {
  const { a, z } = movers();
  move(a, 'a', MON); form(a, 'a', TUE, { task: 'new name', when: '09:30' });
  await sync(a, z);
  form(z, 'z', TUE, { task: 'newer name' }); await sync(a, z);
  assert.equal(a.authority.items(dayOf(a, TUE))[0].task, 'newer name');
  assert.equal(a.authority.items(dayOf(a, TUE))[0].when, '09:30');
  assert.deepEqual(await serverHas(a), [TUE]);
  move(a, 'a', WED); await sync(a, z); // "Reschedule again" in Unfinished
  assert.deepEqual(await serverHas(a), [WED]);
  form(a, 'a', MON); await sync(a, z);
  form(z, 'z', MON, { done: true, doneAt: 5 }); await sync(a, z);
  assert.equal(a.authority.items(dayOf(a, MON))[0].done, true);
  assert.deepEqual(await serverHas(a), [MON]);
  form(a, 'a', MON, { done: false, doneAt: null }); removeIt(a, 'a'); await sync(a, z);
  for (const app of [a, z]) { assert.deepEqual(heldBy(app), []); assert.deepEqual(unfinished(app), ['source']); }
  assert.deepEqual(await serverHas(a), []);
  move(z, 'z', TUE); await sync(a, z);
  assert.deepEqual(await serverHas(a), [TUE]);
  assert.deepEqual(heldBy(z), [TUE]);
});

test('TASK-129: the id, the content, the original day and what the other copies say stay as they are', () => {
  const { a } = movers({ source: { description: 'a note', kind: 'task' } });
  const before = raw(a);
  move(a, 'a', MON);
  const copy = a.authority.items(dayOf(a, MON))[0];
  form(a, 'a', TUE);
  const [moved] = a.authority.items(dayOf(a, TUE)), [left] = a.authority.rawItems(dayOf(a, MON));
  const content = ({ relocationRevision, updatedAt, updatedBy, deleted, ...rest }) => rest;
  assert.deepEqual(content(moved), content(copy));
  assert.equal(moved.id, CARRY_ID);
  assert.deepEqual([moved.relocationRevision.sequence, moved.relocationRevision.fromDayId, moved.relocationRevision.toDayId], [2, SOURCE_DAY, `cal1:${TUE}`], 'stored right at once, not corrected afterwards');
  assert.deepEqual(content(left), content(copy));
  assert.equal(left.deleted, true);
  assert.deepEqual(left.relocationRevision, copy.relocationRevision);
  assert.equal(raw(a), before);
});

/** What the version before this change stored when the day was changed in the form. */
function formAsBefore(app, name, day, id = CARRY_ID) {
  const from = heldBy(app, id)[0], source = dayOf(app, from), current = app.authority.items(source).find(entry => entry.id === id);
  const next = by(name)({ ...current });
  const relocationRevision = { schemaVersion: 1, sequence: (current.relocationRevision?.sequence || 0) + 1, fromDayId: source.id, toDayId: `cal1:${day}`, updatedBy: name, updatedAt: next.updatedAt };
  const { movedToDayId, ...live } = { ...next, relocationRevision };
  const put = (target, value) => app.calendar.writePlanItems(target.dateKey, [...app.authority.rawItems(target).filter(entry => entry.id !== id), value]);
  put(dayOf(app, day), live); put(source, { ...current, deleted: true, movedToDayId: `cal1:${day}`, relocationRevision, updatedAt: next.updatedAt, updatedBy: name });
  app.authority.invalidate();
}

test('TASK-129: plans already stored the wrong way: nothing is rewritten by itself, and the next own change of that task makes them readable', async () => {
  const changes = {
    'day changed in the form': app => form(app, 'z', WED), 'day changed back': app => form(app, 'z', MON), renamed: app => form(app, 'z', TUE, { task: 'other' }),
    finished: app => form(app, 'z', TUE, { done: true, doneAt: 5 }), deleted: app => removeIt(app, 'z'), 'moved from Unfinished again': app => move(app, 'z', SUN),
    'made a small task': app => app.authority.setItemKind({ target: dayOf(app, TUE), itemId: CARRY_ID, kind: 'task', stamp: by('z') }),
  };
  const expected = { 'day changed in the form': [WED], 'day changed back': [MON], deleted: [], 'moved from Unfinished again': [SUN] };
  for (const hops of [[TUE], [WED, TUE], [SUN, WED, TUE]]) for (const [name, change] of Object.entries(changes)) {
    const { a, z } = movers();
    move(a, 'a', MON);
    for (const day of hops) formAsBefore(a, 'a', day);
    await sync(a, z);
    await assert.rejects(serverReads(a), /incompatible data/);
    const copies = () => JSON.stringify(Object.values(a.db.getAt('rooms/uid_A/calendarPlans')).map(record => record.items.filter(entry => entry.id === CARRY_ID)));
    const stored = copies();
    for (const day of [MON, TUE]) a.authority.addItem({ destination: dayOf(a, day), item: by('a')(item(`another-${day}`)) }); // a change of another task corrects nothing
    await sync(a, z);
    assert.equal(copies(), stored);
    await assert.rejects(serverReads(a), /incompatible data/);
    change(z); await sync(a, z);
    const where = expected[name] || [TUE];
    for (const app of [a, z]) { assert.deepEqual(heldBy(app), where, `${name} after ${hops}`); assert.deepEqual(unfinished(app), name === 'deleted' ? ['source'] : []); }
    assert.deepEqual(await serverHas(a), where, `${name} after ${hops}`);
    const all = Object.values(a.db.getAt('rooms/uid_A/calendarPlans')).flatMap(record => record.items).filter(entry => entry.id === CARRY_ID);
    assert.ok(all.every(entry => entry.carriedFromId === 'source' && entry.carriedFromDayId === SOURCE_DAY));
  }
});

test('TASK-129: correcting stored moves changes no number of a finished day', () => {
  for (const hhmm of ['11:00', '13:00']) { // before and after noon, the cutoff of that day
    const { a } = movers();
    a.setNow(at(SUN, hhmm)); moveClock = at(SUN, hhmm);
    a.authority.addItem({ destination: dayOf(a, SUN), item: by('a')(item('p1', '', { done: true, doneAt: at(SUN, '15:00') })) });
    move(a, 'a', SUN); formAsBefore(a, 'a', WED);
    a.setNow(at(MON, '10:00')); moveClock = at(MON, '10:00'); a.authority.invalidate();
    const numbers = JSON.stringify(a.authority.planningNumbers());
    form(a, 'a', WED, { task: 'other' });
    assert.equal(a.authority.rawItems(dayOf(a, SUN)).find(entry => entry.id === CARRY_ID).movedToDayId, undefined, 'corrected');
    assert.equal(JSON.stringify(a.authority.planningNumbers()), numbers);
  }
});

test('TASK-129: a finished day whose plan was confirmed keeps its place in the streak when the copy that left it is corrected', () => {
  const { a } = movers(), hour = hhmm => { a.setNow(at(SUN, hhmm)); moveClock = at(SUN, hhmm); a.authority.invalidate(); };
  hour('09:00');
  a.authority.addItem({ destination: dayOf(a, SUN), item: by('a')(item('p1')) }); move(a, 'a', SUN);
  a.authority.confirmPreparation(dayOf(a, SUN), { items: a.authority.rawItems(dayOf(a, SUN)), mode: 'normal', intentionalBlank: false, routineInstanceIds: [] });
  hour('10:00'); removeIt(a, 'a', 'p1');
  hour('13:00'); formAsBefore(a, 'a', WED);
  a.setNow(at(MON, '10:00')); a.authority.invalidate();
  const before = a.authority.planningNumbers();
  assert.equal(before.streak.current, 1);
  form(a, 'a', WED, { task: 'other' });
  assert.deepEqual(a.authority.planningNumbers(), before);
});

/** What each finished day counts for, one by one: made / missed / unknown, and its counts. */
function finishedDays(records, today, legacyOnly) {
  const day = (id, store, dateKey) => ({ id, store, dateKey, timezone: MANILA, record: records[id] || null });
  return Object.fromEntries([SOURCE_DAY, ...FORM_DAYS].filter(date => date < today).map(date => {
    const own = legacyOnly || date === SOURCE_DAY ? day(date, 'legacy', date) : day(`cal1:${date}`, 'calendar', date), nowMs = at(today, '13:00');
    const { streak } = computePlanningNumbers({ nowMs, days: [own, day('none', 'calendar', '2026-12-01')], records, revisions: [] });
    const counts = computePlanningNumbers({ nowMs, days: [own], records, revisions: [] }).days7;
    return [date, `${streak.best === 1 ? 'made' : streak.bestAtLeast ? 'unknown' : 'missed'} ${JSON.stringify(counts)}`];
  }));
}

test('TASK-129: no finished day counts differently because a stored move was corrected, with and without calendar plans', () => {
  const EVE = [SUN, '21:00'], LATE = [SUN, '21:30'], MORNING = [MON, '09:00'], AFTERNOON = [MON, '13:00'], TUESDAY = [TUE, '09:00'], THU = '2026-10-01';
  const histories = { // the day chosen under Unfinished, then every change of day in the old form: [day, when it was done]
    'came by a third day, after the cutoff': [[WED, EVE], [TUE, EVE], [MON, AFTERNOON]], 'came by a third day, in time': [[WED, EVE], [TUE, EVE], [MON, LATE]],
    'came from the next day, after the cutoff': [[TUE, EVE], [MON, AFTERNOON]], 'came from the next day, in time': [[TUE, EVE], [MON, LATE]],
    'there and back': [[MON, EVE], [TUE, MORNING], [MON, AFTERNOON]], 'there and back in time': [[MON, EVE], [TUE, LATE], [MON, MORNING]],
    'left in time': [[MON, EVE], [WED, MORNING]], 'left after the cutoff': [[MON, EVE], [WED, AFTERNOON]],
    'came from a later day, after the cutoff': [[WED, EVE], [MON, AFTERNOON]], 'came from a later day, in time': [[WED, EVE], [MON, LATE]],
    'came and left': [[WED, EVE], [MON, LATE], [WED, AFTERNOON]], 'came late and left': [[WED, EVE], [MON, AFTERNOON], [WED, TUESDAY]],
  };
  let corrected = 0;
  for (const legacyOnly of [false, true]) for (const [name, hops] of Object.entries(histories)) for (const other of [null, 'removed in time', 'kept'])
    for (const removed of [true, false]) for (const change of ['choose again', 'choose today', 'rename', 'finish', 'change the day', 'remove']) {
      const app = makeApp({ nowMs: at(SUN, '11:00'), boundary: null, legacySeed: { [SOURCE_DAY]: { items: [item('source')], updatedAt: 1 } } });
      if (!legacyOnly) app.authority.activateCalendar();
      const { authority } = app, id = legacyOnly ? `carry:${SOURCE_DAY}:source` : CARRY_ID, dayId = day => (legacyOnly ? day : `cal1:${day}`), target = day => authority.targetById(dayId(day));
      const clock = (day, hhmm) => { app.setNow(at(day, hhmm)); authority.invalidate(); };
      const stamp = value => ({ ...value, updatedAt: app.clock.now, updatedBy: 'a' }), put = (day, items) => { if (legacyOnly) app.legacy.saveItems(day, items); else app.calendar.writePlanItems(day, items); authority.invalidate(); };
      const records = () => structuredClone({ ...app.legacy.plans, ...app.calendarRepository.listAllRaw() });
      const where = () => [...FORM_DAYS, THU].find(day => authority.items(target(day)).some(entry => entry.id === id));
      const choose = day => authority.rescheduleStaleItem({ sourceTarget: authority.targetById(SOURCE_DAY), itemId: 'source', destination: target(day), stamp });
      if (other) { clock(SUN, '20:00'); authority.addItem({ destination: target(MON), item: stamp(item('x')) }); }
      if (other === 'removed in time') { clock(SUN, '20:30'); put(MON, authority.rawItems(target(MON)).map(entry => stamp({ ...entry, deleted: true }))); }
      const [[first, firstAt], ...rest] = hops;
      clock(...firstAt); choose(first);
      for (const [day, when] of rest) { // stored as the version before this change did
        clock(...when);
        const from = where(), current = authority.items(target(from)).find(entry => entry.id === id);
        const relocationRevision = { schemaVersion: 1, sequence: current.relocationRevision.sequence + 1, fromDayId: dayId(from), toDayId: dayId(day), updatedBy: 'a', updatedAt: app.clock.now };
        put(day, [...authority.rawItems(target(day)).filter(entry => entry.id !== id), stamp({ ...current, relocationRevision })]);
        put(from, authority.rawItems(target(from)).map(entry => (entry.id === id ? stamp({ ...entry, deleted: true, movedToDayId: dayId(day), relocationRevision }) : entry)));
      }
      if (removed) { clock(where() === MON ? MON : TUE, '14:00'); const day = where(); put(day, authority.rawItems(target(day)).map(entry => (entry.id === id ? stamp({ ...entry, deleted: true }) : entry))); }
      clock(WED, '13:00');
      const day = where(), live = day && day >= WED;
      if (!change.startsWith('choose') && !live) continue;
      const before = records(), others = () => JSON.stringify(Object.entries(records()).map(([key, record]) => [key, record.items.filter(entry => entry.id !== id)]).filter(([, items]) => items.length));
      const kept = others();
      if (change.startsWith('choose')) choose(change === 'choose today' ? WED : THU);
      else if (change === 'remove') authority.saveItems(target(day), authority.rawItems(target(day)).map(entry => (entry.id === id ? stamp({ ...entry, deleted: true }) : entry)));
      else authority.updateItem({ sourceTarget: target(day), itemId: id, destination: target(change === 'change the day' ? THU : day), changes: change === 'rename' ? { task: 'other' } : change === 'finish' ? { done: true, doneAt: app.clock.now } : {}, stamp });
      const after = records(), uncorrected = { ...after };
      for (const finished of [SUN, MON, TUE].map(dayId)) if (before[finished]) uncorrected[finished] = before[finished];
      if (JSON.stringify(uncorrected) !== JSON.stringify(after)) corrected++;
      const what = `${name}, ${legacyOnly ? 'no calendar plans' : 'calendar plans'}, other task: ${other}, removed: ${removed}, then ${change}`;
      const [now, asItWas] = [finishedDays(after, WED, legacyOnly), finishedDays(uncorrected, WED, legacyOnly)];
      if (change === 'remove') delete now[SOURCE_DAY], delete asItWas[SOURCE_DAY]; // the original counts there again, as for a task that was stored right (decision 76)
      assert.deepEqual(now, asItWas, what);
      assert.equal(others(), kept, `${what}: the other tasks of every day stay, in order`);
    }
  assert.ok(corrected > 100, `${corrected} corrections`);
});

test('TASK-129: other tasks in a corrected day stay, in order', () => {
  const { a } = movers();
  for (const id of ['before-1', 'before-2']) a.authority.addItem({ destination: dayOf(a, MON), item: by('a')(item(id, '', { kind: 'task' })) });
  move(a, 'a', MON);
  a.authority.addItem({ destination: dayOf(a, MON), item: by('a')(item('behind', '', { kind: 'task' })) });
  formAsBefore(a, 'a', TUE);
  const others = () => a.authority.rawItems(dayOf(a, MON)).filter(entry => entry.id !== CARRY_ID), kept = others();
  form(a, 'a', TUE, { task: 'other' });
  assert.equal(a.authority.rawItems(dayOf(a, MON)).find(entry => entry.id === CARRY_ID).movedToDayId, undefined, 'corrected');
  assert.equal(kept.length, 3);
  assert.deepEqual(others(), kept);
});

test('TASK-129: a copy from "carry to tomorrow" that the version before this change moved on is stored right with the next own change', async () => {
  const id = `ocarry1|${SUN_ID}|p1`, { a, z } = movers();
  a.authority.addItem({ destination: dayOf(a, SUN), item: by('a')(item('p1')) });
  a.authority.addItem({ destination: dayOf(a, MON), item: by('a')({ ...item(id), carriedFromId: 'p1' }) });
  formAsBefore(a, 'a', TUE, id); await sync(a, z);
  await assert.rejects(serverReads(a), /incompatible data/);
  form(z, 'z', TUE, { task: 'other' }, id); await sync(a, z);
  assert.deepEqual(await serverHas(a, id), [TUE]);
  for (const app of [a, z]) assert.deepEqual(heldBy(app, id), [TUE]);
});

test('TASK-129: a copy that went back to its original day in the old version keeps the time it came there when it is corrected', async () => {
  const { plannedTimeInDay } = await import('./planning-numbers.js');
  const id = `ocarry1|${SUN_ID}|p1`, start = () => {
    const { a } = movers();
    a.authority.addItem({ destination: dayOf(a, SUN), item: by('a')(item('p1')) });
    a.authority.addItem({ destination: dayOf(a, MON), item: by('a')({ ...item(id), carriedFromId: 'p1' }) });
    formAsBefore(a, 'a', SUN, id);
    return a;
  };
  const cameAt = (app, day) => plannedTimeInDay(app.authority.rawItems(dayOf(app, day)).find(entry => entry.id === id), `cal1:${day}`, app.calendarRepository.listAllRaw(), app.clock.now);
  const a = start(), came = cameAt(a, SUN);
  assert.ok(came > 0);
  await assert.rejects(serverReads(a), /incompatible data/);
  form(a, 'a', SUN, { task: 'other' }, id);
  assert.deepEqual(await serverHas(a, id), [SUN]);
  assert.equal(cameAt(a, SUN), came);
  const b = start(); // now a move, of a copy whose own new move is right: only the copy left behind is corrected
  form(b, 'a', MON, {}, id);
  assert.deepEqual(await serverHas(b, id), [MON]);
  assert.equal(b.authority.items(dayOf(b, MON)).find(entry => entry.id === id).relocationRevision.sequence % 2, 0, 'away and back: an even number, as without the correction');
});

test('TASK-129: a wrong copy in an older personal day is corrected too, after calendar days were switched on', async () => {
  const app = makeApp({ nowMs: at(SUN, '11:00'), legacySeed: { [SOURCE_DAY]: { items: [item('source')], updatedAt: 1 } } });
  const [old, next] = [app.authority.current(), app.authority.upcoming()], stamp = stampFrom(app);
  assert.equal(old.store, 'operational');
  const copy = (fromDayId, toDayId, sequence, extra) => stamp({ ...item(CARRY_ID), carriedFromId: 'source', carriedFromDayId: SOURCE_DAY, relocationRevision: { schemaVersion: 1, sequence, fromDayId, toDayId, updatedBy: 'test', updatedAt: app.clock.now }, ...extra });
  app.live.writePlanItems(old, [copy(old.id, next.id, 2, { deleted: true, movedToDayId: next.id })], app.live.revisions());
  app.live.writePlanItems(next, [copy(old.id, next.id, 2)], app.live.revisions());
  app.authority.invalidate(); app.authority.activateCalendar();
  app.setNow(at(TUE, '19:00')); app.authority.invalidate();
  app.authority.rescheduleStaleItem({ sourceTarget: app.authority.targetById(SOURCE_DAY), itemId: 'source', destination: app.authority.targetById(`cal1:${WED}`), stamp });
  const stored = app.planRepository.listAllRaw();
  for (const day of [old, next]) {
    const [entry] = stored[day.id].items;
    assert.deepEqual([entry.movedToDayId, entry.relocationRevision.fromDayId, entry.relocationRevision.toDayId], [undefined, SOURCE_DAY, day.id]);
  }
});

test('TASK-129: moved twice from Unfinished by the version before this change: only a move to another day ends it, not a rename or a tick', async () => {
  const changes = { rename: [app => form(app, 'a', TUE, { task: 'other' }), null], finish: [app => form(app, 'a', TUE, { done: true, doneAt: 5 }), null], 'another day': [app => form(app, 'a', WED), WED] };
  for (const [name, [change, day]] of Object.entries(changes)) {
    const { a } = movers();
    move(a, 'a', MON);
    const [copy] = a.authority.items(dayOf(a, MON)); // both copies get number 1
    a.calendar.writePlanItems(MON, [by('a')({ ...copy, deleted: true })]);
    a.calendar.writePlanItems(TUE, [by('a')({ ...copy, relocationRevision: { ...copy.relocationRevision, toDayId: `cal1:${TUE}` } })]);
    a.authority.invalidate();
    assert.deepEqual(heldBy(a), [TUE]);
    await assert.rejects(serverReads(a), /incompatible data/);
    change(a);
    if (day) assert.deepEqual(await serverHas(a), [day]); else await assert.rejects(serverReads(a), /incompatible data/, name);
  }
});

test('TASK-129: stored wrongly before, changed on two updated devices without a connection: the move wins over a rename, a tick or a removal', async () => {
  const others = { rename: app => form(app, 'a', heldBy(app)[0], { task: 'other' }), tick: app => form(app, 'a', heldBy(app)[0], { done: true, doneAt: 5 }), remove: app => removeIt(app, 'a') };
  const moves = { form: (app, name, day) => form(app, name, day), unfinished: (app, name, day) => move(app, name, day) };
  const lost = [];
  for (let number = 1; number <= 6; number++) for (const [other, change] of Object.entries(others)) for (const [how, go] of Object.entries(moves))
    for (const day of number === 3 || number === 5 ? [WED, TUE] : [WED]) for (const first of ['mover', 'other']) { // TUE still holds an old copy
      const mover = (number > 3) === (first === 'mover') ? 'a' : 'z';
      const apps = movers(), moving = apps[mover], staying = apps[mover === 'a' ? 'z' : 'a'];
      move(apps.a, 'a', MON);
      for (let hop = 1; hop < number; hop++) formAsBefore(apps.a, 'a', hop % 2 ? TUE : MON);
      await sync(apps.a, apps.z);
      moving.state.online = staying.state.online = false;
      change(staying); go(moving, mover, day);
      if (first === 'mover') await sync(moving, staying); else await sync(staying, moving);
      const what = `${other}, moved by ${how} to ${day}, highest number ${number}, mover ${mover}, ${first} syncs first`;
      if (heldBy(moving).join() !== day || heldBy(staying).join() !== day) lost.push(what);
      else assert.ok((await serverReads(staying, day)).includes(CARRY_ID), what);
    }
  assert.deepEqual(lost, []);
});

test('TASK-129: a repair that cannot be stored does not undo the change it comes with', async () => {
  const { a } = movers();
  move(a, 'a', MON); formAsBefore(a, 'a', TUE);
  const write = a.calendar.writePlanItems;
  a.calendar.writePlanItems = (day, items) => { if (day === MON) throw new Error('storage is full'); return write(day, items); };
  form(a, 'a', TUE, { task: 'other' });
  a.calendar.writePlanItems = write;
  assert.equal(a.authority.items(dayOf(a, TUE))[0].task, 'other');
  form(a, 'a', TUE, { task: 'again' }); // the next one tries again
  assert.deepEqual(await serverHas(a), [TUE]);
});

test('TASK-129: carried from today to tomorrow (no original day in the copy): forward, back, and back to the original day', async () => {
  for (const path of [[TUE], [TUE, MON], [SUN], [TUE, SUN], [SUN, TUE], [TUE, SUN, MON]]) {
    const { a, z } = movers();
    const id = `ocarry1|${SUN_ID}|p1`;
    a.authority.addItem({ destination: dayOf(a, SUN), item: by('a')(item('p1')) });
    a.authority.addItem({ destination: dayOf(a, MON), item: by('a')({ ...item(id), carriedFromId: 'p1' }) }); // what "carry to tomorrow" stores
    await sync(a, z);
    assert.deepEqual(await serverHas(a, id), [MON]);
    for (const [step, day] of path.entries()) {
      form(step % 2 ? z : a, step % 2 ? 'z' : 'a', day, {}, id); await sync(a, z);
      for (const app of [a, z]) assert.deepEqual(heldBy(app, id), [day], path.join());
      assert.deepEqual(await serverHas(a, id), [day], path.join());
      assert.equal(a.authority.items(dayOf(a, day)).find(entry => entry.id === id).relocationRevision.sequence, step + 1, 'nothing had to be corrected');
      assert.ok((await serverReads(a, SUN)).includes('p1'), 'the original stays');
    }
  }
});

test('TASK-129: an ordinary task that was never carried is moved exactly as before', async () => {
  const { a } = movers();
  a.authority.addItem({ destination: dayOf(a, SUN), item: by('a')(item('p1')) });
  form(a, 'a', MON, {}, 'p1');
  const [left] = a.authority.rawItems(dayOf(a, SUN)), [moved] = a.authority.items(dayOf(a, MON));
  assert.equal(left.movedToDayId, MON_ID);
  assert.deepEqual(left.relocationRevision, moved.relocationRevision);
  assert.deepEqual([moved.relocationRevision.sequence, moved.relocationRevision.fromDayId, moved.relocationRevision.toDayId], [1, SUN_ID, MON_ID]);
  assert.deepEqual(await serverHas(a, 'p1'), [MON]);
});
