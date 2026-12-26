// planning-numbers.test.js — TASK-107 (DECISIONS #76): the planning streak and the done counts, from existing records only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { computePlanningNumbers, donePercent, handMadeItemTime, planCutoffMs, planningBestText, planningStreakText, planningUnknownText, planningWindowText } from './planning-numbers.js';
import { proposeDeadlineRevision } from './plan-by-deadline-model.js';
import { resolveCivilBoundary, operationalDayId } from './personal-day-boundary-model.js';
import { buildPartnerViewProjection, partnerPlanningSignature, partnerViewSignature, sharedUpdateKeepingPlanning, validatePartnerViewProjection } from './partner-view-model.js';
import { createPlanAuthority } from './plan-authority.js';
import { createPlanByDeadlineRepository } from './plan-by-deadline-repository.js';
import { mergeCalendarPlanRecords } from './calendar-plan-model.js';
import './household-my-day-model.js';

const MANILA = 'Asia/Manila', NEW_YORK = 'America/New_York';
const at = (date, hhmm, zone = MANILA) => resolveCivilBoundary(date, hhmm, zone);
const D = '2026-12-14', NEXT = '2026-12-15', LATER = at('2026-12-16', '13:00');
const cal = date => `cal1:${date}`;
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
/** Made by hand at `ms`. `updatedAt` is always "now", as after any later edit: nothing may depend on it. */
const hand = (ms, extra = {}) => ({ id: `p${ms.toString(36)}${(++n).toString(36).padStart(4, '0')}`, task: 'SECRET hand task', done: false, updatedAt: LATER, ...extra });
const ai = (extra = {}) => { const id = uuid(); return { id: `api1_${id}`, creationActionId: `act1_${id}`, task: 'SECRET ai task', done: false, updatedAt: LATER, ...extra }; };
const done = ms => ({ done: true, doneAt: ms });
const prepared = (date, first, { last = first, ids = [], blank = false, routines = [], zone = MANILA } = {}) => ({ schemaVersion: 1, targetDate: date, timezone: zone,
  firstPreparedAt: first, firstPreparedMode: 'normal', lastPreparedAt: last, lastPreparedMode: 'normal', updatedBy: 'a', intentionalBlank: blank, routineInstanceIds: routines, oneOffItemIds: ids });

/** Runs the module over calendar records by date (or `legacy` ones), filling the empty days between them. */
function run(byDate, { now = LATER, store = 'calendar', zone = MANILA, today, ...rest } = {}) {
  const dates = Object.keys(byDate).sort();
  const last = today || new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(now);
  const days = [];
  for (let date = dates[0] || last; date <= last; date = new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10)) {
    const record = byDate[date] || null;
    days.push({ store, id: store === 'calendar' ? cal(date) : date, dateKey: date, timezone: record?.timezone || zone, record });
  }
  const records = Object.fromEntries(days.filter(day => day.record).map(day => [day.id, day.record]));
  for (const date of dates) records[store === 'calendar' ? cal(date) : date] ||= byDate[date];
  return computePlanningNumbers({ nowMs: now, days, records, ...rest });
}
const counts = ({ planned, done: finished, late, added, addedDone, unknownDays }) => ({ planned, done: finished, late, added, addedDone, unknownDays });
const day = (items, extra = {}) => ({ createdAt: at(D, '09:00'), timezone: MANILA, items, ...extra });
const one = (record, options) => counts(run({ [D]: record }, options).days7);

test('THE TRAP: an AI task planned at 09:00 is planned, ticked at 20:00 or not', () => {
  assert.deepEqual(one(day([ai(done(at(D, '20:00')))])), { planned: 1, done: 1, late: 0, added: 0, addedDone: 0, unknownDays: 0 });
  assert.deepEqual(one(day([ai()])), { planned: 1, done: 0, late: 0, added: 0, addedDone: 0, unknownDays: 0 });
});

test('no result depends on updatedAt', () => {
  const items = [ai(done(at(D, '20:00'))), ai(), hand(at(D, '09:00')), hand(at(D, '15:00'), done(at(D, '16:00')))];
  const early = run({ [D]: day(items.map(item => ({ ...item, updatedAt: 1 }))) });
  assert.deepEqual(run({ [D]: day(items) }), early);
});

test('AI and app plans count the same', () => {
  const byHand = run({ [D]: day([hand(at(D, '09:00'), done(at(D, '20:00'))), hand(at(D, '09:05'))]) });
  const byAi = run({ [D]: day([ai(done(at(D, '20:00'))), ai()]) });
  assert.deepEqual(byAi, byHand);
  assert.equal(byAi.streak.best, 1);
});

test('making a plan: 11:59 counts, 12:00 does not — by hand, by AI and by confirming', () => {
  for (const [time, kept] of [['11:59', 1], ['12:00', 0]]) {
    for (const record of [
      day([hand(at(D, time))]),
      day([ai()], { createdAt: at(D, time) }),
      { items: [], preparation: prepared(D, at(D, time), { routines: ['r1'] }) },
    ]) {
      const result = run({ [D]: record });
      assert.equal(result.streak.best, kept, `${time} ${JSON.stringify(record).slice(0, 60)}`);
      const tasks = record.items.length;
      assert.equal(result.days7.planned, kept * tasks);
      assert.equal(result.days7.added, (1 - kept) * tasks, 'a task added after the cutoff is shown separately');
    }
  }
});

test('a day whose planning time cannot be proven stays unknown, also when it was confirmed after the cutoff', () => {
  // First store and personal day: AI tasks keep no time and the record keeps none either. Confirming at 14:00 proves only 14:00.
  const early = '2026-12-12', before = '2026-12-13';
  const tasks = [ai(done(at(D, '18:00'))), ai()];
  const plans = first => ({ [early]: { items: [hand(at(early, '09:00'))] }, [before]: { items: [hand(at(before, '09:00'))] },
    [D]: { items: tasks, ...(first ? { preparation: prepared(D, at(D, first), { ids: tasks.map(item => item.id) }) } : {}) },
    [NEXT]: { items: [hand(at(NEXT, '09:00'))] } });
  for (const first of [null, '14:00', '12:00']) {
    const result = run(plans(first), { store: 'legacy', now: at('2026-12-16', '11:00') });
    assert.deepEqual(result.streak, { current: 1, best: 2, unknownBefore: D, bestAtLeast: true }, String(first));
    assert.deepEqual(counts(result.days7), { planned: 2, done: 0, late: 0, added: 0, addedDone: 0, unknownDays: 1 }, 'left out and named, nothing "added"');
    assert.equal(planningStreakText(result), 'At least 1-day planning streak');
    assert.equal(planningBestText(result), 'Best at least 2');
    assert.equal(planningUnknownText(result), `${D}: not known if the plan was made in time. The streak counts from the day after.`);
  }
  const proven = run(plans('11:59'), { store: 'legacy', now: at('2026-12-16', '11:00') });
  assert.deepEqual(proven.streak, { current: 4, best: 4 });
  assert.equal(planningUnknownText(proven), '');
  assert.equal(planningBestText(proven), '');

  const id = operationalDayId({ boundaryStartDate: D, boundaryRevisionId: 'rev-1', timezone: MANILA }), task = ai();
  const personal = computePlanningNumbers({ nowMs: at('2026-12-16', '13:00'), records: {}, days: [
    { store: 'operational', id, dateKey: D, startMs: at(D, '05:00'), timezone: MANILA, record: { items: [task], preparation: { ...prepared(D, at(D, '14:00'), { ids: [task.id] }), targetOperationalDayId: id } } },
    { store: 'operational', id: 'later', dateKey: '2026-12-16', startMs: at('2026-12-16', '05:00'), timezone: MANILA, record: null }] });
  assert.equal(personal.days7.unknownDays, 1);
  assert.equal(personal.days7.added, 0);
});

test('today unknown after the cutoff is unknown at once, not first tomorrow; a known miss still ends the streak', () => {
  const past = { '2026-12-13': { items: [hand(at('2026-12-13', '09:00'))] } };
  const state = (now, items) => run({ ...past, [D]: { items } }, { store: 'legacy', now });
  assert.equal(planningStreakText(state(at(D, '11:00'), [ai()])), '1-day planning streak');
  const afternoon = state(at(D, '13:00'), [ai()]);
  assert.equal(afternoon.today.status, 'unknown');
  assert.equal(planningStreakText(afternoon), 'Planning streak unknown');
  assert.equal(planningStreakText(state(at(NEXT, '08:00'), [ai()])), 'Planning streak unknown');
  assert.equal(planningUnknownText(afternoon), `${D}: not known if the plan was made in time. The streak starts again with the next plan made in time.`);
  assert.equal(planningStreakText(state(at(D, '13:00'), [hand(at(D, '12:30'))])), '0-day planning streak');
});

test('finishing: 11:59 the next day is done, 12:00 is done late', () => {
  for (const item of [hand(at(D, '09:00')), ai()]) {
    assert.deepEqual(one(day([{ ...item, ...done(at(NEXT, '11:59')) }])), { planned: 1, done: 1, late: 0, added: 0, addedDone: 0, unknownDays: 0 });
    assert.deepEqual(one(day([{ ...item, ...done(at(NEXT, '12:00')) }])), { planned: 1, done: 0, late: 1, added: 0, addedDone: 0, unknownDays: 0 });
  }
  assert.equal(one(day([ai(done(at('2026-12-13', '22:00')))])).done, 1, 'done early counts as done');
  assert.equal(one(day([ai({ done: true, doneAt: null })])).done, 1, 'done without a time counts as done');
});

test('a task finished through the later "complete yesterday\'s task" button counts by its day or its press', () => {
  const record = day([ai()]);
  const settle = value => one(record, { completionOf: () => value });
  assert.equal(settle({ date: NEXT, recordedAt: at(NEXT, '08:00') }).done, 1);
  assert.equal(settle({ date: NEXT, recordedAt: at(NEXT, '12:00') }).late, 1);
  assert.equal(settle({ date: D, recordedAt: at('2026-12-16', '09:00') }).done, 1, 'recorded later, but for the day itself');
  assert.equal(settle(null).done, 0);
});

test('tasks removed after the cutoff still count as planned; a removed late addition is not shown', () => {
  assert.deepEqual(one(day([ai({ deleted: true }), hand(at(D, '09:00'), { deleted: true }), ai({ deleted: true, ...done(at(D, '18:00')) }), hand(at(D, '15:00'), { deleted: true })])),
    { planned: 3, done: 1, late: 0, added: 0, addedDone: 0, unknownDays: 0 });
});

// Owner, 2026-12-24: "deleted tasks don't count" — when they were removed before the cutoff.
const removed = (item, when, date = D) => ({ ...item, deleted: true, updatedAt: at(date, when) });
const NONE = { planned: 0, done: 0, late: 0, added: 0, addedDone: 0, unknownDays: 0 };

test('removed before the cutoff: not planned; exactly at it or later: still planned; by hand and by AI', () => {
  for (const make of [() => hand(at(D, '09:00')), ai]) {
    const planned = when => one(day([ai(), removed(make(), when)])).planned;
    assert.deepEqual(['09:30', '11:59', '12:00', '20:00'].map(planned), [1, 1, 2, 2]);
    assert.equal(one(day([ai(), removed({ ...make(), ...done(at(D, '10:00')) }, '11:00')])).done, 0, 'also when it was ticked first');
  }
});

test('a day whose only tasks were all removed before the cutoff has no plan', () => {
  for (const make of [() => hand(at(D, '09:00')), ai]) {
    const streak = (when, extra) => run({ [D]: day([removed(make(), '10:00'), removed(make(), when)], extra) }).streak.best;
    assert.deepEqual(['11:59', '12:00'].map(when => streak(when)), [0, 1]);
    const [a, b] = [removed(make(), '10:00'), removed(make(), '11:00')], ids = [a.id, b.id];
    assert.equal(run({ [D]: day([a, b], { preparation: prepared(D, at(D, '09:30'), { ids }) }) }).streak.best, 0, 'confirmed first: the confirmed tasks are gone');
    assert.equal(run({ [D]: day([a, b], { preparation: prepared(D, at(D, '09:30'), { ids, routines: ['r1'] }) }) }).streak.best, 1, 'the routines were still planned');
    assert.equal(run({ [D]: day([a, b], { preparation: prepared(D, at(D, '09:30'), { last: at(D, '11:30'), blank: true }) }) }).streak.best, 1, 'an Open Day is a plan');
    assert.deepEqual(counts(run({ [D]: day([a, b]) }).days7), NONE);
  }
  assert.equal(run({ [D]: day([removed(ai(), '10:00')]) }, { now: at(D, '10:30') }).today.status, 'pending', 'there is still time to plan');
});

test('removed, then added again: the new task counts by its own time', () => {
  const again = when => run({ [D]: day([removed(hand(at(D, '09:00')), '10:00'), hand(at(D, when), done(at(D, '20:00')))]) });
  assert.deepEqual(counts(again('10:30').days7), { ...NONE, planned: 1, done: 1 });
  assert.deepEqual(counts(again('13:00').days7), { ...NONE, added: 1, addedDone: 1 });
  assert.deepEqual([again('10:30').streak.best, again('13:00').streak.best], [1, 0], 'at noon there was no plan');
  // Confirmed at 09:30 with the first task, and again at 13:00 with the second: the first confirmation proves nothing about it.
  const second = hand(at(D, '13:00')), first = removed(hand(at(D, '09:00')), '10:00');
  assert.equal(run({ [D]: day([first, second], { preparation: prepared(D, at(D, '09:30'), { last: at(D, '13:00'), ids: [second.id] }) }) }).streak.best, 0);
});

test('KNOWN LIMIT: an AI task keeps no time, so after a removed task the day\'s record still proves its plan', () => {
  const result = run({ [D]: day([removed(ai(), '10:00'), ai()]) });
  assert.deepEqual([result.days7.planned, result.streak.best], [1, 1], 'the second task may have been there at 09:00, or come at 15:00');
});

test('the cutoff of that day decides about a removal, also after the deadline was changed', () => {
  const eight = proposeDeadlineRevision([], { id: 'a', deadlineTime: '08:00', timezone: MANILA }, at('2026-12-01', '00:00')).revisions;
  const ten = proposeDeadlineRevision(eight, { id: 'b', deadlineTime: '10:00', timezone: MANILA }, at(D, '09:00')).revisions;
  const planned = (date, when, revisions) => {
    const task = removed({ ...hand(at(date, '07:00')) }, when, date);
    return counts(run({ [date]: { createdAt: at(date, '07:00'), timezone: MANILA, items: [task] } }, { revisions, now: at('2026-12-17', '13:00') }).days7).planned;
  };
  assert.deepEqual([planned(D, '07:59', eight), planned(D, '08:00', eight), planned(D, '09:00', eight)], [0, 1, 1]);
  assert.equal(planned(D, '09:00', ten), 1, 'changed later the same day: 08:00 still decides');
  assert.deepEqual([planned(NEXT, '09:59', ten), planned(NEXT, '10:00', ten)], [0, 1], 'the next day follows the new time');
});

test('removed on the other device: the same answer whichever record arrives first', () => {
  const merged = (a, b) => [mergeCalendarPlanRecords(a, b, cal(D)), mergeCalendarPlanRecords(b, a, cal(D))].map(record => one(record).planned);
  for (const task of [{ ...hand(at(D, '09:00')), updatedAt: at(D, '09:00') }, { ...ai(), updatedAt: at(D, '09:00') }]) {
    const here = day([task, { ...ai(), updatedAt: at(D, '09:00') }]);
    assert.deepEqual(merged(here, day([removed(task, '10:00')])), [1, 1], 'removed there before noon');
    assert.deepEqual(merged(here, day([removed(task, '13:00')])), [2, 2], 'removed there after noon');
  }
});

test('a removal without a time is unknown, never guessed; it does not matter when the task was a late addition anyway', () => {
  const { updatedAt, ...noTime } = { ...hand(at(D, '09:00')), deleted: true };
  assert.deepEqual(counts(run({ [D]: day([noTime]) }).days7), { ...NONE, unknownDays: 1 });
  assert.deepEqual([run({ [D]: day([noTime]) }).streak.best, run({ [D]: day([noTime]) }).streak.bestAtLeast], [0, true]);
  assert.equal(run({ [D]: day([noTime, hand(at(D, '10:00'))]) }).streak.best, 1, 'another task proves the plan');
  assert.equal(run({ [D]: day([noTime, hand(at(D, '10:00'))]) }).days7.unknownDays, 1, 'but the counts of that day stay out');
  const { updatedAt: _, ...late } = { ...hand(at(D, '15:00')), deleted: true };
  assert.deepEqual(one(day([ai(), late])), { ...NONE, planned: 1 });
});

test('a move is not a removal, and a carried copy that is taken back gives the task back to its first day', () => {
  const now = at('2026-12-17', '13:00'), task = hand(at(D, '09:00'));
  const moved = { ...task, deleted: true, updatedAt: at(D, '10:00'), movedToDayId: cal(NEXT), relocationRevision: relocation(D, NEXT, at(D, '10:00')) };
  const arrived = { ...task, relocationRevision: relocation(D, NEXT, at(D, '10:00')) };
  const result = run({ [D]: day([moved]), [NEXT]: day([arrived], { createdAt: at(D, '10:00') }) }, { now });
  assert.deepEqual([result.days7.planned, result.streak.best], [1, 2], 'moved in the morning: the first day keeps its place in the streak');
  assert.equal(run({ [D]: day([moved]), [NEXT]: day([removed(arrived, '10:00', NEXT)], { createdAt: at(D, '10:00') }) }, { now }).days7.planned, 0, 'removed on its new day before the cutoff');
  const copy = { id: `carry:${NEXT}:${task.id}`, carriedFromId: task.id, task: 'x', done: false };
  const carried = (when, date) => run({ [D]: day([task]), [NEXT]: day([removed(copy, when, date)], { createdAt: at(D, '23:00') }) }, { now });
  assert.deepEqual([carried('23:30', D).days7.planned, carried('23:30', D).streak.current, carried('23:30', D).streak.best], [1, 0, 1], 'taken back: planned on the first day, no plan on the next');
  assert.equal(carried('13:00', NEXT).days7.planned, 1, 'removed after the cutoff: planned on the next day only');
  assert.equal(carried('13:00', NEXT).streak.best, 2);
  const tonight = run({ [D]: day([task]), [NEXT]: day([removed(copy, '23:30')], { createdAt: at(D, '23:00') }) }, { now: at(D, '23:45'), today: D });
  assert.equal(tonight.streak.current, 1);
});

const relocation = (from, to, updatedAt, sequence = 1) => ({ schemaVersion: 1, sequence, fromDayId: cal(from), toDayId: cal(to), updatedBy: 'a', updatedAt });

test('a moved task counts only on its new day, by the time it was moved there', () => {
  const task = hand(at(D, '09:00')), moved = when => ({
    [D]: day([{ ...task, deleted: true, movedToDayId: cal(NEXT), relocationRevision: relocation(D, NEXT, when) }]),
    [NEXT]: day([{ ...task, relocationRevision: relocation(D, NEXT, when), ...done(at(NEXT, '18:00')) }], { createdAt: when }),
  });
  const now = at('2026-12-17', '13:00');
  assert.deepEqual(counts(run(moved(at(D, '21:00')), { now }).days7), { planned: 1, done: 1, late: 0, added: 0, addedDone: 0, unknownDays: 0 });
  assert.deepEqual(counts(run(moved(at(NEXT, '14:00')), { now }).days7), { planned: 0, done: 0, late: 0, added: 1, addedDone: 1, unknownDays: 0 });
  assert.equal(run(moved(at(D, '21:00')), { now }).streak.best, 2, 'the plan of the first day was still made in time');
});

test('moved away and back after the cutoff: the first planning time counts when the records prove that the task started here', () => {
  const now = at('2026-12-17', '13:00'), THIRD = '2026-12-16';
  const live = (item, from, when, sequence) => ({ ...item, relocationRevision: relocation(from, D, at(D, when), sequence) });
  const left = (item, from, to, when, sequence, withMove = true) => ({ ...item, deleted: true, movedToDayId: cal(to), ...(withMove ? { relocationRevision: relocation(from, to, at(D, when), sequence) } : {}) });
  const result = plans => counts(run(plans, { now }).days7);
  const planned = { planned: 1, done: 0, late: 0, added: 0, addedDone: 0, unknownDays: 0 }, added = { ...planned, planned: 0, added: 1 };
  for (const task of [hand(at(D, '09:00')), ai()]) {
    assert.deepEqual(result({ [D]: day([live(task, NEXT, '14:00', 2)]), [NEXT]: day([left(task, NEXT, D, '14:00', 2)]) }), planned, 'away 13:00, back 14:00');
    assert.deepEqual(result({ [D]: day([live(task, NEXT, '16:00', 4)]), [NEXT]: day([left(task, NEXT, D, '16:00', 4)]) }), planned, 'twice');
    // Made on tomorrow's plan and moved to today after the cutoff: added during the day.
    assert.deepEqual(result({ [D]: day([live(task, NEXT, '14:00', 1)]), [NEXT]: day([left(task, NEXT, D, '14:00', 1)]) }), added);
    assert.deepEqual(result({ [D]: day([live(task, NEXT, '16:00', 3)]), [NEXT]: day([left(task, NEXT, D, '16:00', 3)]) }), added, 'and back and forth once more');
    // It started on a third day: that day still has a record of it, with or without the move data.
    for (const withMove of [true, false]) {
      assert.deepEqual(result({ [D]: day([live(task, NEXT, '14:00', 2)]), [NEXT]: day([left(task, NEXT, D, '14:00', 2)]), [THIRD]: day([left(task, THIRD, NEXT, '13:00', 1, withMove)], { createdAt: at(D, '10:00') }) }), added);
    }
  }
  const late = hand(at(D, '12:30'));
  assert.deepEqual(result({ [D]: day([live(late, NEXT, '14:00', 2)]), [NEXT]: day([left(late, NEXT, D, '14:00', 2)]) }), added, 'its first time was after the cutoff too');
});

test('a carried task counts on its new day only, unless the original was finished', () => {
  const source = hand(at(D, '09:00'));
  const copy = { id: `carry:${NEXT}:${source.id}`, carriedFromId: source.id, task: 'x', done: false };
  const plan = first => ({ [D]: day([first]), [NEXT]: day([copy], { createdAt: at(D, '23:00') }) });
  const now = at('2026-12-17', '13:00');
  assert.deepEqual(counts(run(plan(source), { now }).days7), { planned: 1, done: 0, late: 0, added: 0, addedDone: 0, unknownDays: 0 });
  assert.equal(run(plan({ ...source, ...done(at(D, '20:00')) }), { now }).days7.planned, 2);
  const other = { ...copy, carriedFromDayId: cal('2026-12-01') };
  assert.equal(run({ [D]: day([source]), [NEXT]: day([other], { createdAt: at(D, '23:00') }) }, { now }).days7.planned, 2, 'a copy of another day\'s task takes nothing away');
});

test('Brain Dump and legacy tasks without a time are decided by their day; without any proof the day is unknown, never 0%', () => {
  const dump = { id: 'bdp1|abc', task: 'x', done: true, doneAt: at(D, '19:00') };
  assert.deepEqual(one(day([dump, hand(at(D, '10:00'))])), { planned: 2, done: 1, late: 0, added: 0, addedDone: 0, unknownDays: 0 });
  assert.equal(one({ items: [dump], preparation: prepared(D, at(D, '10:00'), { ids: [dump.id] }) }, { store: 'legacy' }).planned, 1);
  for (const items of [[dump], [dump, hand(at(D, '15:00'))]]) {
    const result = run({ '2026-12-13': { items: [hand(at('2026-12-13', '09:00'))] }, [D]: { items }, [NEXT]: { items: [hand(at(NEXT, '09:00'))] } }, { store: 'legacy', now: at('2026-12-16', '11:00') });
    assert.equal(result.days7.unknownDays, 1);
    assert.equal(result.days7.planned, 1, 'only the known day that is over');
    assert.equal(result.streak.unknownBefore, D);
    assert.equal(result.streak.current, 1);
    assert.equal(planningStreakText(result), 'At least 1-day planning streak');
  }
  const nothingElse = run({ [D]: { items: [dump] } }, { store: 'legacy', now: at(NEXT, '12:30') });
  assert.equal(planningWindowText(nothingElse.days7).main, 'Unknown');
  assert.equal(planningWindowText(nothingElse.days7).percent, null);
});

test('a record without a task proves no plan (AI creates the record first)', () => {
  const result = run({ [D]: day([]) });
  assert.equal(result.streak.best, 0);
  assert.deepEqual(counts(result.days7), { planned: 0, done: 0, late: 0, added: 0, addedDone: 0, unknownDays: 0 });
  assert.equal(planningWindowText(result.days7).main, 'No planned tasks yet');
});

test('preparation: the earliest time that proves noon decides a listed task', () => {
  const x = { id: 'x1', task: 'x' }, y = { id: 'y1', task: 'y' };
  const record = { items: [x, y], preparation: prepared(D, at(D, '10:00'), { last: at(D, '16:00'), ids: ['x1'] }) };
  assert.equal(one(record, { store: 'legacy' }).planned, 2);
  assert.equal(run({ [D]: { items: [], preparation: prepared(D, at(D, '10:00'), { routines: ['r1'] }) } }, { store: 'legacy' }).streak.best, 1, 'a routines-only plan keeps the streak');
});

test('an Open Day set by noon keeps the streak and stays out of the counts; set later it changes nothing', () => {
  const open = first => ({ items: [], preparation: prepared(D, first, { blank: true }) });
  assert.equal(run({ [D]: open(at(D, '11:59')) }).streak.best, 1);
  assert.equal(run({ [D]: open(at(D, '12:00')) }).streak.best, 0);
  const plan = day([ai(), ai(done(at(D, '20:00')))]);
  assert.equal(one({ ...plan, preparation: prepared(D, at(D, '10:00'), { last: at(D, '15:00'), blank: true }) }).planned, 2, 'cleared in the afternoon: still planned');
  const off = declaredAtMs => ({ offDays: { [D]: { dateKey: D, declaredAtMs, revokedAtMs: null } } });
  assert.deepEqual([run({ [D]: plan }, off(at(D, '08:00')))].map(r => [r.streak.best, r.days7.planned]), [[1, 0]]);
  assert.equal(run({ [D]: plan }, off(at(D, '13:00'))).days7.planned, 2);
  assert.equal(run({ [D]: null }, { offDays: { [D]: { dateKey: D, declaredAtMs: at(D, '08:00'), revokedAtMs: at(D, '09:00') } } }).streak.best, 0, 'revoked in time');
});

test('the person\'s own deadline is the cutoff from then on; earlier days are never judged again', () => {
  const plans = { [D]: day([hand(at(D, '10:00'))]), [NEXT]: day([hand(at(NEXT, '10:00'))], { createdAt: at(NEXT, '10:00') }) };
  const now = at('2026-12-16', '13:00');
  assert.equal(run(plans, { now }).streak.best, 2);
  const { revisions } = proposeDeadlineRevision([], { id: 'r1', deadlineTime: '08:00', timezone: MANILA }, at(D, '20:00'));
  const strict = run(plans, { now, revisions });
  assert.equal(strict.days7.planned, 1, 'the 14th keeps noon; the 15th uses 08:00');
  assert.equal(strict.streak.best, 1);
  assert.equal(planCutoffMs(D, revisions, MANILA), at(D, '12:00'));
  assert.equal(planCutoffMs(NEXT, revisions, MANILA), at(NEXT, '08:00'));
});

test('the FIRST saved deadline does not touch a day whose noon has passed, nor the end of the day before it', () => {
  // Nothing planned for the 15th by noon. The task of the 14th is finished at 12:30 on the 15th. At 13:05 the first deadline, 20:00, is saved.
  const saved = time => proposeDeadlineRevision([], { id: 'r1', deadlineTime: time, timezone: MANILA }, at(NEXT, '13:05')).revisions;
  const plans = { [D]: day([hand(at(D, '09:00'), done(at(NEXT, '12:30')))]), [NEXT]: day([hand(at(NEXT, '13:06'))], { createdAt: at(NEXT, '13:06') }) };
  const now = at(NEXT, '20:30'), without = run(plans, { now });
  assert.equal(without.today.status, 'missed');
  assert.equal(without.days7.late, 1);
  for (const time of ['20:00', '13:30', '12:00', '08:00']) {
    const revisions = saved(time), after = run(plans, { now, revisions });
    assert.deepEqual({ ...after, days7: counts(after.days7) }, { ...without, days7: counts(without.days7) }, time);
    assert.equal(planCutoffMs(NEXT, revisions, MANILA), at(NEXT, '12:00'));
    assert.equal(planCutoffMs('2026-12-16', revisions, MANILA), at('2026-12-16', time), 'from the next day on');
  }
  // The same steps with a saved 12:00 that is changed to 20:00 give the same answer.
  const first = proposeDeadlineRevision([], { id: 'r0', deadlineTime: '12:00', timezone: MANILA }, at('2026-12-10', '08:00')).revisions;
  const changed = proposeDeadlineRevision(first, { id: 'r1', deadlineTime: '20:00', timezone: MANILA }, at(NEXT, '13:05')).revisions;
  assert.equal(planCutoffMs(NEXT, changed, MANILA), at(NEXT, '12:00'));
});

test('today: pending before the cutoff, kept once planned, missed after it; it joins the counts at the next noon', () => {
  const past = { [D]: day([hand(at(D, '09:00'))]) };
  const state = (now, record) => { const r = run({ ...past, ...(record ? { [NEXT]: record } : {}) }, { now }); return [r.today.status, r.streak.current, r.days7.planned, r.through]; };
  const plan = day([hand(at(NEXT, '09:00'))], { createdAt: at(NEXT, '09:00') });
  assert.deepEqual(state(at(NEXT, '08:00')), ['pending', 1, 0, '2026-12-13']);
  assert.deepEqual(state(at(NEXT, '11:59'), plan), ['maintained', 2, 0, '2026-12-13']);
  assert.deepEqual(state(at(NEXT, '12:00')), ['missed', 0, 1, D]);
  assert.deepEqual(state(at(NEXT, '12:00'), plan), ['maintained', 2, 1, D]);
});

test('noon follows the plan\'s own timezone and daylight saving; the account timezone changes nothing', () => {
  // New York leaves daylight saving on 2026-11-01: noon is 16:00Z the day before and 17:00Z on the day.
  const sunday = '2026-11-01', record = minutes => ({ timezone: NEW_YORK, createdAt: at(sunday, '12:00', NEW_YORK) + minutes * 60_000, items: [ai(done(at('2026-11-02', '11:59', NEW_YORK)))] });
  assert.equal(at(sunday, '12:00', NEW_YORK), Date.parse('2026-11-01T17:00:00Z'));
  const now = at('2026-11-05', '12:30', NEW_YORK);
  for (const zone of [NEW_YORK, MANILA]) {
    assert.equal(run({ [sunday]: record(-1) }, { now, zone, today: '2026-11-05' }).days7.done, 1, zone);
    assert.equal(run({ [sunday]: record(0) }, { now, zone, today: '2026-11-05' }).days7.planned, 0, zone);
  }
});

test('the windows hold 7 and 30 finished dates, and the order of tasks and records does not matter', () => {
  const plans = {};
  for (let i = 1; i <= 40; i++) {
    const date = new Date(Date.parse('2026-12-15') - i * 86_400_000).toISOString().slice(0, 10);
    plans[date] = { createdAt: at(date, '09:00'), timezone: MANILA, items: [ai(done(at(date, '20:00'))), hand(at(date, '09:00'))] };
  }
  const result = run(plans, { now: at('2026-12-15', '12:00') });
  assert.deepEqual([result.days7.days, result.days7.planned, result.days7.done], [7, 14, 7]);
  assert.deepEqual([result.days30.days, result.days30.planned, result.days30.done], [30, 60, 30]);
  assert.equal(result.streak.best, 40);
  const shuffled = Object.fromEntries(Object.entries(plans).reverse().map(([date, record]) => [date, { ...record, items: [...record.items].reverse() }]));
  assert.deepEqual(run(shuffled, { now: at('2026-12-15', '12:00') }), result);
});

test('a personal day is judged by its own cutoff: one that starts at 18:00 uses the next date\'s noon', () => {
  const ref = { boundaryStartDate: D, boundaryRevisionId: 'rev-1', timezone: MANILA };
  const id = operationalDayId(ref), item = { ...ai(), task: 'x' };
  const compute = first => computePlanningNumbers({ nowMs: at('2026-12-16', '13:00'), records: {}, days: [
    { store: 'operational', id, dateKey: D, startMs: at(D, '18:00'), timezone: MANILA, record: { items: [item], preparation: { ...prepared(D, first, { ids: [item.id] }), targetOperationalDayId: id } } },
    { store: 'operational', id: 'later', dateKey: NEXT, startMs: at(NEXT, '18:00'), timezone: MANILA, record: null }] });
  assert.equal(compute(at(NEXT, '11:59')).streak.best, 1);
  assert.equal(compute(at(NEXT, '12:00')).streak.best, 0);
});

test('percent: never 100 with something open, never 0 with something done, nothing without a plan', () => {
  assert.equal(donePercent(14, 20), 70);
  assert.equal(donePercent(999, 1000), 99);
  assert.equal(donePercent(1, 1000), 1);
  assert.equal(donePercent(0, 5), 0);
  assert.equal(donePercent(0, 0), null);
  assert.deepEqual(planningWindowText({ planned: 20, done: 14, late: 2, added: 3, addedDone: 1, days: 6, unknownDays: 1 }),
    { percent: 70, main: '14 of 20 planned tasks done', notes: ['2 done late', '3 added during the day, 1 done', '1 day unknown, not counted'] });
});

test('only a real hand-made id carries a time', () => {
  const now = at(D, '12:00');
  assert.equal(handMadeItemTime(`p${now.toString(36)}abcd`, now), now);
  for (const id of ['p1', 'priority-1', 'planned-item', 'pzzzzzzzzabcd', `p${(now + 3 * 86_400_000).toString(36)}abcd`, `carry:${D}:p${now.toString(36)}abcd`, null]) assert.equal(handMadeItemTime(id, now), null, String(id));
});

// ── through the plan authority ──────────────────────────────────────────────

function authorityFor(plans, { now = LATER, owner = { room: 'uid_a' } } = {}) {
  const memory = new Map(), clock = { now }, reads = { count: 0 };
  const deadlines = createPlanByDeadlineRepository({ storage: { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) }, idGenerator: () => `d${++n}`, getOwner: () => owner.room });
  const store = () => plans[owner.room] || {};
  const authority = createPlanAuthority({
    live: { enabled: () => false, planRepository: { ownerRoomId: () => owner.room, listAllRaw: () => ({}) } },
    legacy: { record: date => store()[date] || null, rawItems: date => store()[date]?.items || [], saveItems() { throw new Error('read only'); }, confirm() { throw new Error('read only'); },
      allPlans: () => { reads.count++; return store(); }, earliestPlanDate: () => Object.keys(store()).sort()[0] || null },
    now: () => clock.now, accountTimezone: () => MANILA, planByDeadline: deadlines });
  return { authority, deadlines, clock, owner, reads, memory };
}

test('the authority walks the history once a minute, drops it on a plan, deadline or account change, and writes nothing', () => {
  const plans = { uid_a: { [D]: { items: [hand(at(D, '10:00'))] } }, uid_b: {} };
  const before = JSON.stringify(plans), app = authorityFor(plans);
  const first = app.authority.planningNumbers();
  assert.equal(first.days7.planned, 1);
  for (let i = 0; i < 20; i++) app.authority.planningNumbers();
  assert.equal(app.reads.count, 1);
  app.owner.room = 'uid_b';
  assert.equal(app.authority.planningNumbers().days7.planned, 0, 'the other account never sees these numbers');
  app.owner.room = 'uid_a';
  assert.equal(app.authority.planningNumbers().days7.planned, 1);
  assert.equal(JSON.stringify(plans), before);
  assert.equal(app.memory.size, 0);
  plans.uid_a[D] = { items: [hand(at(D, '10:00')), hand(at(D, '10:01'))] };
  app.authority.invalidate();
  assert.equal(app.authority.planningNumbers().days7.planned, 2);
  app.deadlines.proposeDeadline({ deadlineTime: '08:00', timezone: MANILA }, at('2026-12-01', '00:00'));
  assert.equal(app.authority.planningNumbers().days7.planned, 0, 'no invalidate needed for the deadline');
});

test('two devices that saved different deadlines: streak and counts are paused, no other number is shown', () => {
  const app = authorityFor({ uid_a: { [D]: { items: [hand(at(D, '10:00'))] } } });
  const same = { timezone: MANILA, effectiveFromInstant: at('2026-12-01', '08:00') };
  app.deadlines.mergeRemoteDeadlines({ x: { id: 'x', deadlineTime: '08:00', ...same } });
  app.deadlines.mergeRemoteDeadlines({ y: { id: 'y', deadlineTime: '09:00', ...same } });
  assert.equal(app.authority.planningNumbers().status, 'paused');
  assert.equal(planningStreakText(app.authority.planningNumbers()), 'Planning streak paused');
});

// ── what the partner gets ───────────────────────────────────────────────────

const SENT = at('2026-12-16', '14:00');
const window = (extra = {}) => ({ planned: 20, done: 14, late: 2, added: 3, addedDone: 1, days: 6, unknownDays: 1, ...extra });
const shareable = (extra = {}) => ({ streak: { current: 5, best: 9 }, days7: window(), days30: window({ planned: 80, done: 50, days: 25 }), through: NEXT, updatedAt: SENT, ...extra });
const project = (planning, dailyTasks = []) => buildPartnerViewProjection({ dateKey: '2026-12-16', dailyTasks, planning });

test('partner field: numbers and dates only, only beside a shared list, same signature without a change', () => {
  const app = authorityFor({ uid_a: { [D]: { items: [hand(at(D, '10:00'), done(at(D, '20:00'))), hand(at(D, '10:01'))] } } });
  const stamped = () => { const numbers = app.authority.planningNumbers(); return { ...numbers, updatedAt: app.clock.now }; };
  const sent = project(stamped());
  assert.equal(sent.planning.days7.planned, 2);
  assert.ok(!JSON.stringify(sent.planning).includes('SECRET'));
  assert.ok(!partnerPlanningSignature(sent.planning).includes(String(LATER).slice(0, 6)), 'the time is not part of what decides a write');
  assert.deepEqual(validatePartnerViewProjection(JSON.parse(JSON.stringify(sent))).planning, sent.planning);
  app.clock.now += 30 * 60_000;
  assert.notEqual(project(stamped()).planning.updatedAt, sent.planning.updatedAt);
  assert.equal(partnerViewSignature(project(stamped())), partnerViewSignature(sent), 'time alone causes no write');
  assert.equal(partnerPlanningSignature(project(stamped()).planning), partnerPlanningSignature(sent.planning));
  assert.notEqual(partnerPlanningSignature(shareable()), partnerPlanningSignature(sent.planning));
  assert.equal(project(stamped(), null).planning, undefined);
  assert.equal(validatePartnerViewProjection({ today: { dateKey: '2026-12-16' }, planning: sent.planning }).planning, undefined, 'without the consent marker nothing is read');
  assert.equal(project({ status: 'paused' }).planning, undefined);
  assert.deepEqual(project(shareable({ note: 'SECRET', days7: window({ title: 'SECRET' }) })).planning, shareable());
});

test('malformed or impossible partner numbers are refused whole', () => {
  const read = planning => validatePartnerViewProjection({ today: { dateKey: '2026-12-16', dailyTasksShared: true }, planning }).planning;
  assert.deepEqual(read(shareable()), shareable());
  const bad = [null, 'x', [], {}, shareable({ streak: { current: 6, best: 5 } }), shareable({ streak: { current: -1, best: 5 } }), shareable({ streak: { current: 1.5, best: 5 } }), shareable({ streak: { current: '5', best: 9 } }),
    shareable({ through: '2026-13-40' }), shareable({ through: '2026-12-17' }), shareable({ through: undefined }), shareable({ streak: { current: 1, best: 1, unknownBefore: 'soon' } }),
    shareable({ updatedAt: undefined }), shareable({ updatedAt: 0 }), shareable({ updatedAt: '5' }), shareable({ updatedAt: Infinity }), shareable({ streak: { current: 1, best: 1, bestAtLeast: 'yes' } }),
    shareable({ days7: undefined }), shareable({ days7: window({ done: 19 }) }), shareable({ days7: window({ addedDone: 4 }) }), shareable({ days7: window({ days: 7 }) }), shareable({ days7: window({ days: 0 }) }),
    shareable({ days7: window({ planned: 5, done: 1, late: 0 }) }), shareable({ days7: window({ late: undefined }) }), shareable({ days7: window({ planned: Infinity }) }), shareable({ days30: window({ planned: 19, done: 14 }) })];
  for (const value of bad) assert.equal(read(value), undefined, JSON.stringify(value));
});

test('while the numbers are not known, an update leaves the last good ones and replaces everything else', () => {
  const planUpdate = { basedOn: 1 }, before = { schemaVersion: 1, publisher: { updatedAt: 1 }, today: { dateKey: NEXT }, tomorrow: {}, planUpdate, partnerView: { ...project(shareable()), previousDay: { dateKey: D } } };
  const partnerView = project(undefined, [{ id: 'a', title: 'x' }]);
  const payload = { schemaVersion: 1, publisher: { updatedAt: 2 }, today: { dateKey: '2026-12-16' }, tomorrow: { dateKey: '2026-12-17' }, partnerView };
  const after = structuredClone(before);
  for (const [path, value] of Object.entries(sharedUpdateKeepingPlanning(payload))) {
    const keys = path.split('/'), last = keys.pop(), node = keys.reduce((at, key) => at[key], after);
    if (value === null) delete node[last]; else node[last] = value;
  }
  assert.deepEqual(after, { ...payload, partnerView: { ...partnerView, planning: shareable() } });
});

test('partner states: hidden when sharing is off, marked when old, never a guess', () => {
  const nowMs = at('2026-12-16', '15:00');
  const summary = { publisher: { timezone: MANILA, updatedAt: nowMs - 60_000, displayName: 'Alyssa' } };
  const view = (planning, extra = {}) => validatePartnerViewProjection({ today: { dateKey: '2026-12-16', dailyTasksShared: true, ...extra }, planning });
  const state = input => globalThis.HouseholdMyDayModel.partnerNumbers({ linked: true, readState: 'received', summary, view: view(shareable()), nowMs, ...input });
  assert.deepEqual(state({}), { state: 'ready', name: 'Alyssa', updatedAt: SENT, old: false, planning: shareable() }, 'the time of the numbers, not of the task list beside them');
  const yesterday = shareable({ updatedAt: at(NEXT, '14:00') });
  assert.deepEqual(state({ view: view(yesterday) }), { state: 'ready', name: 'Alyssa', updatedAt: yesterday.updatedAt, old: true, planning: yesterday }, 'a fresh task list does not make old numbers look fresh');
  assert.equal(state({ view: view(shareable({ updatedAt: nowMs + 3_600_000 })) }).state, 'error');
  assert.equal(state({ nowMs: nowMs + 24 * 3_600_000 }).old, true);
  assert.deepEqual(state({ view: view(shareable(), { dailyTasksShared: false }) }), { state: 'not-shared', name: 'Alyssa' });
  assert.deepEqual(state({ view: view({ streak: 'x' }) }), { state: 'none', name: 'Alyssa' });
  assert.equal(state({ linked: false }).state, 'not-linked');
  assert.equal(state({ readState: 'loading' }).state, 'loading');
  assert.equal(state({ readState: 'denied' }).state, 'unavailable');
  assert.equal(state({ summary: null }).state, 'not-published');
  assert.equal(state({ summary: { publisher: { ...summary.publisher, updatedAt: nowMs + 3_600_000 } } }).state, 'error');
});

test('TASK-111: a carried task put back on the same day in the afternoon is still "added during the day"', () => {
  const again = { id: 'ocarry1|x|y', task: 'SECRET', done: false, updatedAt: LATER, carriedFromId: 'y', carriedFromDayId: cal('2026-12-13'),
    relocationRevision: { schemaVersion: 1, sequence: 2, fromDayId: cal('2026-12-13'), toDayId: cal(D), updatedAt: at(D, '15:00'), updatedBy: 'a' } };
  assert.deepEqual(one(day([hand(at(D, '09:00')), again])), { planned: 1, done: 0, late: 0, added: 1, addedDone: 0, unknownDays: 0 });
});
