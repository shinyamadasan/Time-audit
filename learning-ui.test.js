// TASK-095: the pure rules behind the readiness chip, the basic session, the session panel and the activity chooser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addLesson, addPhase, addStep, completeStep, createLearningPlan } from './learning-plan-model.js';
import {
  MATERIAL_CHECK_MAX_AGE_MS, checkIsFresh, chipOf, createLearningUi, defaultTimebox, learnChoices, loggedInPart, materialUrl, phaseClock, phaseElapsedMs,
  readinessReasons, sessionReadiness, sessionView, withoutActivity,
} from './learning-ui.js';

const NOW = Date.UTC(2026, 11, 23, 12), DAY = 86400000;
const guide = { title: 'Guide', url: 'https://example.org/guide', access: 'open', reachable: true, checkedAt: NOW - DAY };
const course = { title: 'Course', url: 'https://example.org/course', access: 'login' };
const lesson = { id: 's1', learningPlanId: 'p', stepId: 'p-1', objectives: ['Explain closures'], exercises: ['Build a counter'], verification: ['It counts'],
  recall: ['What is a closure?'], prerequisites: [], tools: [], expectedOutcome: '', materials: [guide], timebox: { learn: 20, do: 25, verify: 10, teach: 5 } };
const withId = id => ({ idGenerator: () => id, clock: () => '2026-10-01T10:00:00.000Z' });
function planOf(id, steps) {
  let plan = addLesson(addPhase(createLearningPlan({ title: `Plan ${id}` }, withId(id)), { title: 'Ph' }, withId(`${id}-ph`)), `${id}-ph`, { title: 'L' }, withId(`${id}-l`));
  steps.forEach((title, i) => { plan = addStep(plan, `${id}-l`, { title }, withId(`${id}-${i + 1}`)); });
  return plan;
}

for (const [label, checkedAt, fresh] of [
  ['yesterday', NOW - DAY, true], ['exactly seven days', NOW - MATERIAL_CHECK_MAX_AGE_MS, true], ['a millisecond over', NOW - MATERIAL_CHECK_MAX_AGE_MS - 1, false],
  ['ISO text', new Date(NOW - DAY).toISOString(), true], ['old ISO text', new Date(NOW - 8 * DAY).toISOString(), false],
  ['never', null, false], ['unreadable', 'soon', false], ['this device is an hour behind', NOW + 3600000, true], ['far in the future', NOW + 8 * DAY, false],
]) test(`a reachability check counts for 7 days: ${label}`, () => {
  assert.equal(checkIsFresh({ checkedAt }, NOW), fresh);
  assert.equal(sessionReadiness({ ...lesson, materials: [{ ...guide, checkedAt }] }, { now: NOW }).status, fresh ? 'ready' : 'blocked');
});

test('readiness is computed, never taken from prep.status; one fresh material is enough', () => {
  assert.equal(sessionReadiness({ ...lesson, materials: [], prep: { status: 'ready' } }, { now: NOW }).status, 'blocked');
  assert.equal(sessionReadiness({ ...lesson, prep: { status: 'blocked' } }, { now: NOW }).status, 'ready');
  assert.equal(sessionReadiness({ ...lesson, materials: [{ ...guide, checkedAt: NOW - 30 * DAY }, guide] }, { now: NOW }).status, 'ready');
  assert.equal(sessionReadiness({ ...lesson }, { now: NOW, durationMinutes: null }).status, 'ready');
  assert.equal(sessionReadiness(null).status, 'not_prepared');
});

test('the chip names the state in text and the first reason; an old check is told apart from an unreachable one', () => {
  const chip = (changes, durationMinutes) => chipOf(sessionReadiness({ ...lesson, ...changes }, { now: NOW, durationMinutes })).text;
  assert.equal(chip({}), 'Ready');
  assert.equal(chip({ materials: [{ ...guide, reachable: false }] }), 'Blocked: no reachable material');
  assert.equal(chip({ materials: [{ ...guide, checkedAt: NOW - 8 * DAY }] }), 'Blocked: material check too old');
  assert.equal(chip({ objectives: [], materials: [] }), 'Blocked: no reachable material +1');
  assert.equal(chip({}, 30), 'Blocked: longer than planned');
  assert.equal(chipOf(sessionReadiness({ id: 'x', prep: { status: 'ready' } })).text, 'Not prepared');
  assert.deepEqual(readinessReasons({ reasons: ['something_new'] }), [['not ready', 'It is not ready.']]);
});

test('the default split adds up exactly and gives every part time', () => {
  assert.deepEqual(defaultTimebox(60), { learn: 24, do: 24, verify: 6, teach: 6 });
  assert.deepEqual(defaultTimebox(25), { learn: 11, do: 10, verify: 2, teach: 2 });
  for (const total of [4, 5, 15, 25, 47, 240]) {
    const split = Object.values(defaultTimebox(total));
    assert.equal(split.reduce((a, b) => a + b), total);
    assert.ok(split.every(minutes => minutes >= 1));
  }
  assert.equal(Object.values(defaultTimebox(720)).reduce((a, b) => a + b), 240, 'Focus takes at most 240 minutes');
  assert.equal(Object.values(defaultTimebox(undefined)).reduce((a, b) => a + b), 25);
});

test('an empty session becomes the basic one from the plan step; a missing session uses the task title', () => {
  const view = sessionView({ session: { id: 's', learningPlanId: 'p', stepId: 'p-1' }, item: { task: 'Study', durationMinutes: 60 }, plans: [planOf('p', ['Closures'])], now: NOW });
  assert.equal(view.basic, true);
  assert.equal(view.title, 'Closures');
  assert.deepEqual(view.phases.map(phase => [phase.id, phase.minutes]), [['learn', 24], ['do', 24], ['verify', 6], ['teach', 6]]);
  assert.equal(view.minutesLeft, 60);
  assert.equal(sessionView({ session: null, item: { task: 'Study' }, now: NOW }).title, 'Study');
});

test('a prepared session shows its own content; resuming runs only what is left', () => {
  const view = sessionView({ session: lesson, now: NOW });
  assert.deepEqual([view.basic, view.minutesLeft, view.resumed, view.reasons.length, view.fallback], [false, 60, false, 0, null]);
  assert.deepEqual(view.phases[1].lists, [['Exercises', ['Build a counter']]]);
  const resumed = sessionView({ session: { ...lesson, progress: { phase: 'verify', resumeAt: 1 } }, now: NOW });
  assert.deepEqual([resumed.at, resumed.resumed, resumed.minutesLeft], [2, true, 15]);
});

test('time already logged on the task since its part began is taken off; other time is not', () => {
  const start = NOW - 60 * 60000, run = (from, minutes, more) => ({ planItemId: 'i', tsStart: start + from * 60000, ts: start + (from + minutes) * 60000, ...more });
  const spent = (entries, item = { id: 'i' }) => loggedInPart(entries, item, start) / 60000;
  assert.equal(spent([run(0, 8), run(20, 5)]), 13);
  assert.equal(spent([run(-10, 14)]), 4, 'only the time after the part began');
  assert.equal(spent([run(0, 8, { deleted: true }), run(0, 8, { planItemId: 'other' }), run(0, 8, { planItemId: undefined }), run(-20, 8), run(0, 8, { away: true })]), 0);
  assert.equal(spent([run(0, 8)], { id: 'carry:2026-12-24:carry:2026-12-23:i' }), 8, 'a carried task');
  assert.equal(spent([run(0, 8, { planItemId: 'carry:2026-12-23:i' })], { id: 'ocarry1|2026-12-23|carry:2026-12-23:i' }), 8);
  assert.equal(loggedInPart([run(0, 8)], { id: 'i' }, null), 0);
  const left = (phase, entries, session = lesson) => { const view = sessionView({ session: { ...session, progress: { phase, resumeAt: start } }, item: { id: 'i' }, now: NOW, entries }); return [view.resumed, view.minutesLeft]; };
  assert.deepEqual(left('learn', []), [true, 60], 'left at once: still a resume');
  assert.deepEqual(left('learn', [run(0, 8)]), [true, 52]);
  assert.deepEqual(left('learn', [run(0, 8.5)]), [true, 52], 'a started minute counts as left');
  assert.deepEqual(left('do', [run(0, 40)]), [true, 15], 'a used-up part leaves the parts after it');
  assert.deepEqual(left('teach', [run(0, 40)]), [true, 5], 'all used up: the last part again');
});

test('an error in the session panel stays in the panel', () => {
  const warn = console.warn, seen = []; console.warn = (...args) => seen.push(args);
  try {
    for (const panel of [() => { throw new Error('no panel'); }, () => ({ closest() { throw new Error('broken'); } })]) createLearningUi({ sessions: {}, plans: {}, panel, getRun: () => null }).renderFocusPanel();
  } finally { console.warn = warn; }
  assert.equal(seen.length, 2);
});

test('blocked by its material: says why and offers what needs no fresh check', () => {
  const view = sessionView({ session: { ...lesson, materials: [{ ...guide, checkedAt: NOW - 9 * DAY }, course, { title: 'Printed notes', access: 'offline' }] }, now: NOW });
  assert.deepEqual(view.reasons, ['The materials were last checked more than 7 days ago.']);
  assert.deepEqual(view.fallback.map(item => [item.title, item.note]), [['Course', 'needs a login'], ['Printed notes', 'offline']]);
  assert.deepEqual(sessionView({ session: { ...lesson, materials: [] }, now: NOW }).fallback, []);
  assert.equal(sessionView({ session: { ...lesson, exercises: [] }, now: NOW }).fallback, null, 'other reasons have nothing to use instead');
  assert.deepEqual(sessionView({ session: { ...lesson, timebox: {} }, now: NOW }).minutesLeft, 25, 'no split: the default one, so it can still start');
});

test('only http(s) addresses become links', () => {
  assert.equal(materialUrl('https://example.org/a b'), 'https://example.org/a%20b');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', 'notes page 3', '', null]) assert.equal(materialUrl(bad), null, String(bad));
});

test('the part clock counts this run only, and says when it is over', () => {
  assert.equal(phaseElapsedMs({ startedAt: 1000, resumeAt: null, now: 61000 }), 60000);
  assert.equal(phaseElapsedMs({ startedAt: 1000, resumeAt: 31000, now: 61000 }), 30000);
  assert.equal(phaseElapsedMs({ startedAt: 50000, resumeAt: 100, now: 61000 }), 11000, 'an earlier run does not count');
  assert.equal(phaseElapsedMs({ startedAt: 1000, resumeAt: 99000, now: 61000 }), 0, 'a part chosen by a device whose clock is ahead has just begun');
  assert.deepEqual([phaseClock(10, 0), phaseClock(10, 61000), phaseClock(1, 75000), phaseClock(0, 5)], ['10:00 left', '8:59 left', '0:15 over', '']);
});

test('the chooser offers open sessions for the next step first, then a new one per unfinished plan', () => {
  const plans = [planOf('p', ['One', 'Two']), completeStep(planOf('q', ['Done']), 'q-1', { clock: () => '2026-10-02T10:00:00.000Z' })];
  const choices = learnChoices({ now: NOW, plans, sessions: [{ id: 'other', learningPlanId: 'p', stepId: 'p-2' }, { ...lesson, id: 'mine' }, { ...lesson, id: 'finished', outcome: { gaps: [] } }] });
  assert.deepEqual(choices, [
    { value: 'session:mine', label: 'One (Ready)' }, { value: 'session:other', label: 'Two (Not prepared)' }, { value: 'new:p', label: 'New basic session: One (Plan p)' }]);
});

test('a session another open task has is offered last and names that task', () => {
  const plans = [planOf('p', ['One'])], sessions = [{ ...lesson, id: 'taken' }, { ...lesson, id: 'free' }];
  assert.deepEqual(learnChoices({ now: NOW, plans, sessions, usedBy: session => (session.id === 'taken' ? 'Read "A"' : null) }), [
    { value: 'session:free', label: 'One (Ready)' }, { value: 'new:p', label: 'New basic session: One (Plan p)' }, { value: 'session:taken', label: 'One (Ready, already on “Read "A"”)' }]);
});

test('unlinking removes the activity fields and nothing else', () => {
  const item = { id: 'i', task: 'Study', kind: 'task', when: '09:00', carriedFromId: 'x' };
  assert.deepEqual(withoutActivity({ ...item, activity: 'learn', learningSessionId: 's' }), item);
  assert.deepEqual(withoutActivity({ ...item, activity: 'sop', sopId: 's' }), item);
});

test('takeActivity saves the session before the item and takes it back when the item is refused', () => {
  const store = new Map([['s1', lesson]]);
  const ui = createLearningUi({
    sessions: { getSession: id => store.get(id) ?? null, listSessions: () => [...store.values()], saveSession: s => { store.set(s.id, s); return s; }, removeSession: id => store.delete(id) },
    plans: { listPlans: () => [planOf('p', ['One'])] }, sops: () => ({ list: () => [{ id: 'sop1', title: 'S' }], link: () => true, linkedTitle: () => null }),
  });
  const data = fields => new Map(Object.entries(fields));
  const at = { itemId: 'i', target: { store: 'calendar', id: 'day' } };
  assert.deepEqual(ui.takeActivity(data({ activity: 'task' }), at).fields, {}, 'a regular task keeps its exact stored shape');
  assert.deepEqual(ui.takeActivity(data({}), at).fields, {});
  const fresh = ui.takeActivity(data({ activity: 'learn', learningSession: 'new:p' }), at);
  const saved = store.get(fresh.fields.learningSessionId);
  assert.deepEqual([fresh.fields.activity, saved.stepId, saved.planItemRef, sessionReadiness(saved).status], ['learn', 'p-1', { store: 'calendar', targetId: 'day', itemId: 'i' }, 'not_prepared']);
  fresh.undo();
  assert.deepEqual([...store.keys()], ['s1']);
  const linked = ui.takeActivity(data({ activity: 'learn', learningSession: 'session:s1' }), at);
  assert.equal(store.get('s1').planItemRef.itemId, 'i');
  linked.undo();
  assert.equal(store.get('s1'), lesson);
  assert.deepEqual(ui.takeActivity(data({ activity: 'sop', activitySop: 'sop1' }), at).fields, { activity: 'sop', sopId: 'sop1' });
  assert.throws(() => ui.takeActivity(data({ activity: 'learn', learningSession: 'session:gone' }), at), /no longer exists/);
  assert.throws(() => ui.takeActivity(data({ activity: 'sop', activitySop: 'gone' }), at), /no longer exists/);
  assert.deepEqual(ui.takeActivity(data({ activity: 'task' }), { ...at, item: { id: 'i', activity: 'learn', learningSessionId: 's1' } }).fields, {}, 'an activity already set is not replaced');
});

test('TASK-142: what a restored run was is said only when this device can know it', () => {
  const plain = { id: 'i', updatedAt: 100 }, learn = { ...plain, activity: 'learn', learningSessionId: 's1' };
  const kind = (copies, { sessions = [], place = null, startedAt = 100 } = {}) => createLearningUi({ authority: () => ({ storedCopies: () => copies }), position: { get: () => place },
    sessions: { listSessions: () => sessions }, plans: { listPlans: () => [] } }).kindOfRun('i', startedAt);
  assert.equal(kind([plain]), 'ordinary');
  assert.equal(kind([learn]), 'learning');
  assert.equal(kind([{ ...learn, deleted: true }, plain]), 'learning', 'any copy that is a learning one');
  assert.equal(kind([]), null, 'the task is not on this device');
  assert.equal(kind([{ ...plain, updatedAt: 101 }]), null, 'changed since the run began');
  assert.equal(kind([{ id: 'i' }]), null, 'no time of change');
  assert.equal(kind([{ ...plain, deleted: true }]), null);
  assert.equal(kind([plain], { sessions: [{ id: 's1', planItemRef: { itemId: 'i' } }] }), null, 'a session still names it');
  assert.equal(kind([plain], { place: { itemId: 'i', phase: 'learn' } }), null, 'it has a place in a session');
  assert.throws(() => createLearningUi({ authority: () => ({ storedCopies: () => [plain] }), position: { get: () => null }, sessions: { listSessions() { throw Error('unreadable'); } }, plans: {} }).kindOfRun('i', 100), /unreadable/, 'focus-mode.js takes an error for "not known"');
});

test('TASK-102: the finish sheet is told of a run only once its entry is logged, and never of a run that Learning Plans started', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const item = { id: 'i', activity: 'learn', learningSessionId: 's1' }, day = { store: 'calendar', id: 'day' };
  const scene = asks => {
    const d = { told: [], entries: [], run: { itemId: 'i', startedAt: NOW } };
    const ui = createLearningUi({ sessions: { getSession: () => lesson, listSessions: () => [lesson] }, plans: { listPlans: () => [planOf('p', ['One'])] }, now: () => NOW,
      authority: () => ({ current: () => day, previous: () => null, next: () => null, items: () => [item] }), panel: () => null,
      getRun: () => d.run, onBreak: () => true, asksItself: () => asks, timedItem: () => null, getEntries: () => d.entries, createFinish: () => ({ runEnded: id => d.told.push(id), stateOf: () => null }) });
    ui.renderFocusPanel(); d.run = null; ui.renderFocusPanel();
    return d;
  };
  const logged = { id: 'e', planItemId: 'i', tsStart: NOW, ts: NOW + 60000 };
  const own = scene(false);
  t.mock.timers.tick(500); assert.deepEqual(own.told, [], 'not logged yet');
  own.entries.push({ ...logged, id: 'old', tsStart: NOW - 9000, ts: NOW - 1000 }); t.mock.timers.tick(500); assert.deepEqual(own.told, [], 'an earlier entry is not this run\'s');
  own.entries.push(logged); t.mock.timers.tick(500); assert.deepEqual(own.told, ['s1']);
  const other = scene(true); other.entries.push(logged); t.mock.timers.tick(20000);
  assert.deepEqual(other.told, []);
});
