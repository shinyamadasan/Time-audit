import test from 'node:test';
import assert from 'node:assert/strict';
import { OLD_PAGE_NOTE_TEXT, buildPartnerViewProjection, partnerViewSignature, sharedRecordKeepingPlanning, validatePartnerViewProjection } from './partner-view-model.js';

const wire = value => JSON.parse(JSON.stringify(value));
/** What an app from before TASK-160 sends of a shared day. */
const OLDER = { today: { dateKey: '2026-09-12', dailyTasksShared: true, dailyTasks: [{ id: 'a', title: 'Shown', done: false, statusLabel: 'In progress' }],
  priorities: [{ title: 'TOP', done: true, secret: 1 }], soFar: { deepMin: 5, wasteMin: 1, streak: 9 }, timeline: [{ kind: 'actual', activity: 'SITE', tsStart: 1, tsEnd: 2 }] },
tomorrow: { dateKey: '2026-09-13', priorities: [{ title: 'NEXT' }] }, soFar: { deepMin: 5, wasteMin: 1 }, score: 100, review: 'LEAK' };

// ── THE ALLOWLIST ────────────────────────────────────────────────────────────
test('the builder sends the list and the one fixed line for old pages, nothing else, even given everything that was sent before', () => {
  const projection = buildPartnerViewProjection({
    dateKey: '2026-09-12', dailyTasks: [{ id: 't', title: 'Shown', when: '09:30', done: false, statusLabel: 'Logged', url: 'SECRET', minutes: 5 }],
    priorities: [{ title: 'SECRET' }], soFar: { deepMin: 90, wasteMin: 45 }, timelineItems: [{ kind: 'actual', activity: 'SECRET', energy: 'nine5', tsStart: 1, tsEnd: 2 }],
    tomorrowDateKey: '2026-09-13', tomorrowPriorities: [{ title: 'SECRET' }], score: 100, wallet: { balance: 500 }, entries: [{ url: 'SECRET' }], notes: 'SECRET'
  });
  assert.deepEqual(projection, { today: { dateKey: '2026-09-12', dailyTasksShared: true, dailyTasks: [{ id: 't', title: 'Shown', when: '09:30', done: false, statusLabel: 'Logged' }],
    priorities: [{ title: OLD_PAGE_NOTE_TEXT, done: false, statusLabel: 'Not started' }] } });
});

test('without a day, or without a list, nothing is built: no half-formed projection, and no list means not shared', () => {
  for (const given of [{}, { dailyTasks: [] }, { dateKey: '', dailyTasks: [] }, { dateKey: '2026-11-25' }, { dateKey: '2026-11-25', dailyTasks: null }]) assert.equal(buildPartnerViewProjection(given), null);
});

test('signature: the same for the same content, another one when a state changes', () => {
  const sign = statusLabel => partnerViewSignature(buildPartnerViewProjection({ dateKey: '2026-09-12', dailyTasks: [{ id: 'a', title: 'A', statusLabel }] }));
  assert.equal(sign('Logged'), sign('Logged'));
  assert.notEqual(sign('Logged'), sign('In progress'));
});

// ── READ-SIDE VALIDATION ─────────────────────────────────────────────────────
test('the record of an older app works: its list is read, and its top 3, totals, timeline and tomorrow stop here', () => {
  const clean = validatePartnerViewProjection(wire(OLDER));
  assert.deepEqual(clean, { today: { dateKey: '2026-09-12', dailyTasksShared: true, dailyTasks: OLDER.today.dailyTasks } });
});

test('fails closed to null on a missing or malformed shape', () => {
  for (const bad of [null, {}, { today: {} }, { today: { dailyTasksShared: true } }, { today: { dateKey: '', dailyTasksShared: true } }]) assert.equal(validatePartnerViewProjection(bad), null);
});

test('not shared (TASK-124): without the exact marker nothing is read, whatever an older app sends with OFF', () => {
  for (const marker of [undefined, false, 'true', 1, null]) assert.equal(validatePartnerViewProjection({ ...OLDER, today: { ...OLDER.today, dailyTasksShared: marker } }), null);
  assert.equal(validatePartnerViewProjection({ soFar: { deepMin: 75, wasteMin: 0 } }), null);
});

// ── THE LIST ─────────────────────────────────────────────────────────────────
test('full daily list keeps more than three tasks, allowlists fields, dedupes ids and bounds length', () => {
  const tasks = Array.from({ length: 130 }, (_, i) => ({ id: `t${i}`, title: `Task ${i}`, done: i === 1, when: i === 0 ? '09:30' : 'bad', statusLabel: 'In progress', secret: 'x', description: 'private' }));
  tasks.splice(5, 0, { id: 't0', title: 'Duplicate' });
  const p = buildPartnerViewProjection({ dateKey: '2026-11-25', dailyTasks: tasks });
  assert.equal(p.today.dailyTasksShared, true);
  assert.equal(p.today.dailyTasks.length, 100);
  assert.deepEqual(p.today.dailyTasks[0], { id: 't0', title: 'Task 0', done: false, when: '09:30', statusLabel: 'In progress' });
  assert.deepEqual(p.today.dailyTasks[1], { id: 't1', title: 'Task 1', done: true, statusLabel: 'Done' });
  assert.ok(!p.today.dailyTasks.some(t => t.title === 'Duplicate'));
});

test('a state that is not known becomes a safe one, and a row without a name is no row', () => {
  const rows = [{ id: 'a', title: 'A', done: true, statusLabel: 'CRUSHING_IT' }, { id: 'b', title: 'B', statusLabel: 'CRUSHING_IT' }, { id: 'c', title: '  ' }, null];
  assert.deepEqual(buildPartnerViewProjection({ dateKey: '2026-11-25', dailyTasks: rows }).today.dailyTasks.map(row => row.statusLabel), ['Done', 'Not started']);
});

test('shared but empty survives RTDB dropping the empty array', () => {
  const p = buildPartnerViewProjection({ dateKey: '2026-11-25', dailyTasks: [] });
  assert.deepEqual([p.today.dailyTasksShared, p.today.dailyTasks], [true, undefined]);
  const v = validatePartnerViewProjection(wire(p));
  assert.deepEqual([v.today.dailyTasksShared, v.today.dailyTasks], [true, []]);
});

test('read side: malformed rows are dropped', () => {
  const v = validatePartnerViewProjection({ today: { dateKey: '2026-11-25', dailyTasksShared: true,
    dailyTasks: [{ id: 'a', title: 'Ok', done: 'yes' }, { title: 'no id' }, null, { id: 'b', title: '' }] } });
  assert.deepEqual(v.today.dailyTasks, [{ id: 'a', title: 'Ok', done: false, statusLabel: 'Not started' }]);
});

// ── TASK-105: the previous day's list, beside an EMPTY shared day only ──────
const previousDay = { dateKey: '2026-11-24', items: [{ id: 'y1', title: 'Yesterday', when: '08:00', done: true, statusLabel: 'Done', secret: 'x' }] };

test('previous day: sent only beside an empty today; allowlisted; a change makes a new signature', () => {
  const build = overrides => buildPartnerViewProjection({ dateKey: '2026-11-25', dailyTasks: [], previousDay, ...overrides });
  assert.deepEqual(build().previousDay, { dateKey: '2026-11-24', tasks: [{ id: 'y1', title: 'Yesterday', done: true, when: '08:00' }] });
  assert.deepEqual(validatePartnerViewProjection(wire(build())).previousDay, build().previousDay);
  for (const overrides of [{ dailyTasks: [{ id: 't', title: 'Today' }] }, { previousDay: undefined },
    { previousDay: { ...previousDay, dateKey: '2026-11-23' } }, { previousDay: { ...previousDay, items: [] } }]) {
    assert.equal('previousDay' in build(overrides), false, JSON.stringify(overrides));
  }
  assert.equal(partnerViewSignature(build()), partnerViewSignature(build()));
  assert.notEqual(partnerViewSignature(build()), partnerViewSignature(build({ previousDay: undefined })), 'gone at the first publish from noon on');
});

test('previous day: bounded like today, and month and year edges are calendar days', () => {
  const items = Array.from({ length: 130 }, (_, i) => ({ id: `y${i}`, title: `Y${i}` }));
  for (const [dateKey, before] of [['2027-01-01', '2026-12-31'], ['2028-03-01', '2028-02-29'], ['2027-03-14', '2027-03-13']]) {
    assert.equal(buildPartnerViewProjection({ dateKey, dailyTasks: [], previousDay: { dateKey: before, items } }).previousDay.tasks.length, 100);
  }
});

// ── TASK-160: what was stored before goes with the next write ───────────────
test('while the planning numbers are not known, only the last good numbers of the stored record stay', () => {
  const record = { schemaVersion: 1, publisher: {}, today: { dateKey: '2026-09-12' }, partnerView: buildPartnerViewProjection({ dateKey: '2026-09-12', dailyTasks: [] }) };
  const stored = { ...record, tomorrow: { dateKey: 'x' }, planUpdate: { basedOn: 1 }, partnerView: { ...OLDER, previousDay: {}, planning: { through: 'x' } } };
  assert.deepEqual(sharedRecordKeepingPlanning(record, stored), { ...record, partnerView: { ...record.partnerView, planning: { through: 'x' } } });
  for (const nothing of [null, undefined, {}, { partnerView: OLDER }]) assert.deepEqual(sharedRecordKeepingPlanning(record, nothing), record);
});
