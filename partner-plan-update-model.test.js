// TASK-067 — `/shared/planUpdate`: the plan-only refresh the Action API writes after a plan change made outside the
// app. Pure model tests (builder allowlist, privacy belt, validator) and the viewer's household partner card states.
import test from 'node:test';
import assert from 'node:assert/strict';

import './meal-ready-food.js';
import './household-my-day-model.js';
import { buildSharedPayload, validateSharedPayload } from './shared-accountability-model.js';
import { buildPartnerViewProjection, validatePartnerViewProjection } from './partner-view-model.js';
import { foldFencedItems } from './plan-item-origin.js';
import { buildPartnerPlanUpdate, isPlanUpdateCurrent, partnerViewAlreadyShows, planUpdateDateKey, samePlanUpdateContent,
  validatePartnerPlanUpdate, MAX_PLAN_UPDATE_TASKS } from './partner-plan-update-model.js';

const M = globalThis.HouseholdMyDayModel;
const ZONE = 'Asia/Manila';
const NOW_MS = Date.parse('2026-12-07T01:30:00Z'); // 09:30 on 2026-12-07 in Manila
const TODAY = '2026-12-07';
const APP_AT = Date.parse('2026-12-03T12:00:00Z'); // the app last published four days ago
const items = [
  { itemId: 'p1', task: 'Pick up groceries', kind: 'priority', done: false, when: '17:00' },
  { itemId: 'p2', task: 'Finish the presentation', done: true },
  { itemId: 'p3', task: 'Book the vet', kind: 'priority', done: false, when: '10:00', whenTz: ZONE, durationMinutes: 30, startMs: 1 },
  { itemId: 'p4', task: 'Pay rent', done: false },
  { itemId: 'api1_x', task: 'Read a chapter', kind: 'task', done: false },
];
const build = (overrides = {}) => buildPartnerPlanUpdate({ timezone: ZONE, dateKey: TODAY, updatedAt: NOW_MS - 60_000, basedOn: APP_AT,
  dailyTasksShared: true, items, ...overrides });
// What RTDB hands the viewer: JSON round trip (empty arrays dropped), then the storage.js validation.
const wire = value => validatePartnerPlanUpdate(JSON.parse(JSON.stringify(value)));

function appNode({ dateKey = '2026-12-03', updatedAt = APP_AT, dailyTasks = [{ id: 'old1', title: 'Old task', done: false }], planUpdate } = {}) {
  const raw = JSON.parse(JSON.stringify({
    ...buildSharedPayload({ displayName: 'Alyssa', timezone: ZONE, dateKey, updatedAt, todayItems: [] }),
    partnerView: buildPartnerViewProjection({ dateKey, priorities: [], dailyTasks }),
    ...(planUpdate ? { planUpdate } : {}),
  }));
  return { raw, summary: validateSharedPayload(raw), view: validatePartnerViewProjection(raw.partnerView), update: validatePartnerPlanUpdate(raw.planUpdate) };
}
const card = (node, overrides = {}) => M.partner({ linked: true, readState: 'received', nowMs: NOW_MS,
  summary: node.summary, view: node.view, update: node.update, ...overrides });

test('builder: an allowlist of plan facts — id, title, done, HH:MM when; never schedule internals, time or progress', () => {
  const update = build();
  assert.deepEqual(update, { schemaVersion: 1, timezone: ZONE, dateKey: TODAY, updatedAt: NOW_MS - 60_000, basedOn: APP_AT, dailyTasksShared: true,
    tasks: [{ id: 'p1', title: 'Pick up groceries', done: false, when: '17:00' }, { id: 'p2', title: 'Finish the presentation', done: true },
      { id: 'p3', title: 'Book the vet', done: false, when: '10:00' }, { id: 'p4', title: 'Pay rent', done: false },
      { id: 'api1_x', title: 'Read a chapter', done: false }] });
  assert.deepEqual(wire(update), update);
  const hostile = build({ items: [{ id: 'h', title: ' T ', when: '25:99', done: 'yes', statusLabel: 'In progress', note: 'secret', durationMinutes: 9 },
    { id: 'h', title: 'dup' }, { id: '', title: 'no id' }, { id: 'x' }, null, 'str', { id: 'del', title: 'Deleted', deleted: true }] });
  assert.deepEqual(hostile.tasks, [{ id: 'h', title: 'T', done: false }]);
  assert.equal(build({ items: Array.from({ length: 150 }, (_, i) => ({ id: `i${i}`, title: `T${i}` })) }).tasks.length, MAX_PLAN_UPDATE_TASKS);
  for (const bad of [{ timezone: 'Not/AZone' }, { timezone: '' }, { dateKey: '2026-12-7' }, { updatedAt: NaN }, { basedOn: -1 }, { basedOn: undefined }]) {
    assert.equal(build(bad), null, JSON.stringify(bad));
  }
});

test('sharing off: NO planUpdate at all (rework decision) — no rows, no item id leaves the account', () => {
  for (const dailyTasksShared of [false, undefined, 'true', 1]) assert.equal(build({ dailyTasksShared }), null, String(dailyTasksShared));
  // A priorities-only node written by the first build (or forged) is ignored by every viewer, never cut down and shown.
  const forged = JSON.parse(JSON.stringify(build()));
  forged.dailyTasksShared = false;
  assert.equal(validatePartnerPlanUpdate(forged), null);
  assert.equal(card(appNode({ planUpdate: forged })).state, 'stale', 'the card keeps the app\'s own state');
  const quietApp = appNode({ dateKey: TODAY, updatedAt: NOW_MS - 1000, dailyTasks: null, planUpdate: forged });
  assert.equal(card(quietApp).state, 'not-shared', 'never flips between priority rows and the not-sharing message');
});

test('validator: missing, wrong schema, bad zone/date/stamps or tasks shape → null; empty list survives RTDB as []', () => {
  for (const bad of [null, undefined, 'x', [], { ...build(), schemaVersion: 2 }, { ...build(), timezone: 'Mars/Base' }, { ...build(), dateKey: 'today' },
    { ...build(), updatedAt: '1' }, { ...build(), updatedAt: 0 }, { ...build(), updatedAt: Infinity }, { ...build(), basedOn: null },
    { ...build(), dailyTasksShared: 1 }, { ...build(), dailyTasksShared: false }, { ...build(), tasks: { a: 1 } }]) {
    assert.equal(validatePartnerPlanUpdate(bad), null, JSON.stringify(bad));
  }
  assert.deepEqual(wire(build({ items: [] })).tasks, []);
});

test('currency: current only for the VIEWER-computed publisher day AND bound to the app publish beside it', () => {
  const update = wire(build());
  assert.equal(planUpdateDateKey(NOW_MS, ZONE), TODAY);
  assert.ok(isPlanUpdateCurrent(update, { summaryUpdatedAt: APP_AT, nowMs: NOW_MS }));
  // The viewer's clock is on the publisher's NEXT day (a day later, or simply past Manila midnight): stale.
  assert.ok(!isPlanUpdateCurrent(update, { summaryUpdatedAt: APP_AT, nowMs: NOW_MS + 86_400_000 }));
  assert.ok(!isPlanUpdateCurrent(update, { summaryUpdatedAt: APP_AT, nowMs: Date.parse('2026-12-07T16:01:00Z') }));
  // A newer app publish beside it (bound to a different publish): the app projection wins.
  assert.ok(!isPlanUpdateCurrent(update, { summaryUpdatedAt: APP_AT + 1, nowMs: NOW_MS }));
  // No app publish at all: only an update bound to "never published" (0) counts.
  assert.ok(!isPlanUpdateCurrent(update, { summaryUpdatedAt: null, nowMs: NOW_MS }));
  assert.ok(isPlanUpdateCurrent(wire(build({ basedOn: 0 })), { summaryUpdatedAt: null, nowMs: NOW_MS }));
});

test('clock guard (rework #5): a planUpdate stamped far in the future is rejected like the app\'s publisher.updatedAt', () => {
  const ahead = ms => wire(build({ updatedAt: NOW_MS + ms }));
  assert.ok(isPlanUpdateCurrent(ahead(5 * 60_000), { summaryUpdatedAt: APP_AT, nowMs: NOW_MS }), 'within the same 5-minute allowance');
  assert.ok(!isPlanUpdateCurrent(ahead(5 * 60_000 + 1), { summaryUpdatedAt: APP_AT, nowMs: NOW_MS }));
  assert.ok(!isPlanUpdateCurrent(ahead(3 * 86_400_000), { summaryUpdatedAt: APP_AT, nowMs: NOW_MS }));
  assert.ok(!isPlanUpdateCurrent({ ...wire(build()), updatedAt: NaN }, { summaryUpdatedAt: APP_AT, nowMs: NOW_MS }), 'non-finite, even unvalidated');
  // The card falls back to the app's own state; it never says "Plan updated: in 3 days".
  const skewed = appNode({ planUpdate: build({ updatedAt: NOW_MS + 3 * 86_400_000 }) });
  assert.equal(card(skewed).state, 'stale');
  assert.equal(card(skewed).source, undefined);
});

test('viewer: an MCP plan over a 4-day-old app publish shows Planned/Done rows and no time or progress claim', () => {
  const stale = appNode();
  assert.equal(card(stale).state, 'stale', 'before: the owner report');
  const view = card(appNode({ planUpdate: build() }));
  assert.equal(view.state, 'ready');
  assert.equal(view.source, 'plan-update');
  assert.equal(view.name, 'Alyssa');
  assert.equal(view.updatedAt, NOW_MS - 60_000);
  assert.deepEqual(view.items.map(i => `${i.title}|${i.when}|${i.status}`), ['Pick up groceries|17:00|Planned', 'Finish the presentation||Done',
    'Book the vet|10:00|Planned', 'Pay rent||Planned', 'Read a chapter||Planned']);
  assert.ok(view.items.every(i => !['Not started', 'In progress', 'Logged'].includes(i.status)));
  assert.ok(!view.items.some(i => i.title === 'Old task'), 'the previous list is never shown');
});

test('viewer: viewer on a different day → stale; newer app publish → app view', () => {
  assert.equal(card(appNode({ planUpdate: build() }), { nowMs: NOW_MS + 86_400_000 }).state, 'stale');
  // The app published after the Function computed this update: the app's own projection is shown, not planUpdate.
  const newer = appNode({ dateKey: TODAY, updatedAt: NOW_MS - 1000, dailyTasks: [{ id: 'p1', title: 'Pick up groceries', done: false, statusLabel: 'In progress' }],
    planUpdate: build() });
  const shown = card(newer);
  assert.equal(shown.source, undefined);
  assert.deepEqual(shown.items.map(i => i.status), ['In progress']);
  // Linking, loading and denial still win over any planUpdate.
  for (const [overrides, state] of [[{ linked: false }, 'not-linked'], [{ readState: 'loading' }, 'loading'], [{ readState: 'denied' }, 'unavailable']]) {
    assert.equal(card(appNode({ planUpdate: build() }), overrides).state, state);
  }
});

test('viewer: a never-published partner with a bound planUpdate shows rows with no name; an unbound one does not', () => {
  const only = { summary: null, view: null, update: wire(build({ basedOn: 0 })) };
  const view = card(only);
  assert.equal(view.state, 'ready');
  assert.equal(view.name, null);
  assert.equal(card({ ...only, update: wire(build()) }).state, 'not-published');
});

test('old viewers ignore planUpdate: the shipped validators and card produce exactly what they did without it', () => {
  const without = appNode();
  const withUpdate = appNode({ planUpdate: build() });
  assert.deepEqual(validateSharedPayload(withUpdate.raw), validateSharedPayload(without.raw));
  assert.deepEqual(validatePartnerViewProjection(withUpdate.raw.partnerView), validatePartnerViewProjection(without.raw.partnerView));
  // An old storage.js never sets `update`; the card then behaves exactly as before.
  assert.deepEqual(card(withUpdate, { update: undefined }), card(without, { update: undefined }));
  assert.equal(card(withUpdate, { update: undefined }).state, 'stale');
  // An old viewer's model (no PartnerPlanUpdateModel loaded) ignores even a validated update.
  const saved = globalThis.PartnerPlanUpdateModel;
  try { delete globalThis.PartnerPlanUpdateModel; assert.equal(card(withUpdate).state, 'stale'); }
  finally { globalThis.PartnerPlanUpdateModel = saved; }
});

test('server dedupe helpers: an app view already showing the plan, and an identical bound update', () => {
  const update = build();
  const sameView = buildPartnerViewProjection({ dateKey: TODAY, priorities: [], dailyTasks: update.tasks.map(t => ({ ...t, statusLabel: 'Logged' })) });
  assert.ok(partnerViewAlreadyShows(update, JSON.parse(JSON.stringify(sameView))));
  assert.ok(!partnerViewAlreadyShows(update, buildPartnerViewProjection({ dateKey: '2026-12-06', priorities: [], dailyTasks: update.tasks })));
  assert.ok(!partnerViewAlreadyShows(update, buildPartnerViewProjection({ dateKey: TODAY, priorities: [], dailyTasks: update.tasks.slice(1) })));
  assert.ok(!partnerViewAlreadyShows(update, buildPartnerViewProjection({ dateKey: TODAY, priorities: [] })), 'not shared there, shared here');
  assert.ok(!partnerViewAlreadyShows(update, null));
  assert.ok(partnerViewAlreadyShows(build({ items: [] }), JSON.parse(JSON.stringify(buildPartnerViewProjection({ dateKey: TODAY, priorities: [], dailyTasks: [] })))),
    'an empty list the app also shows as empty is already shown (RTDB drops the empty array)');
  // A changed field on one item is a difference: done, title and when are each compared.
  for (const change of [{ done: true }, { title: 'Pick up milk' }, { when: '18:00' }]) {
    const tasks = update.tasks.map((t, i) => (i === 0 ? { ...t, ...change } : t));
    assert.ok(!partnerViewAlreadyShows(update, buildPartnerViewProjection({ dateKey: TODAY, priorities: [], dailyTasks: tasks })), JSON.stringify(change));
  }
  assert.ok(samePlanUpdateContent(wire(build()), wire(build({ updatedAt: NOW_MS }))), 'updatedAt alone is not a change');
  assert.ok(!samePlanUpdateContent(wire(build()), wire(build({ basedOn: APP_AT + 1 }))));
});

test('MF-2: "already shown" is a set keyed by id, not an order — the app folds Claude/MCP items in sorted by id', () => {
  // The server reads record order (app items, then fenced items appended); the open app folds the fence in and sorts
  // every item by id (plan-item-origin.js foldFencedItems), so an Action API item (api1_…) comes FIRST there.
  const record = [{ id: 'p1', task: 'Pick up groceries', done: false, kind: 'priority' }, { id: 't1', task: 'Read a chapter', done: false, kind: 'task' }];
  const fence = { id: 'api1_e2e0a1b2-0000-4000-8000-000000000001', task: 'Groceries run', done: false,
    actionOrigin: { version: 1 } };
  const serverOrder = [...record, fence];
  const clientOrder = foldFencedItems(record, [fence], (a) => a).items;
  assert.notDeepEqual(clientOrder.map(i => i.id), serverOrder.map(i => i.id), 'the two orders really differ');
  const update = build({ items: serverOrder });
  const appView = JSON.parse(JSON.stringify(buildPartnerViewProjection({ dateKey: TODAY, priorities: [],
    dailyTasks: clientOrder.map(i => ({ id: i.id, title: i.task, done: i.done === true, statusLabel: i.id === 'p1' ? 'In progress' : 'Not started' })) })));
  assert.ok(partnerViewAlreadyShows(update, appView), 'the live app already shows exactly this plan: no planUpdate');
  // The card therefore keeps the app's "In progress" and no "Progress appears…" line (the app view is used).
  const live = appNode({ dateKey: TODAY, updatedAt: NOW_MS - 1000,
    dailyTasks: clientOrder.map(i => ({ id: i.id, title: i.task, done: false, statusLabel: i.id === 'p1' ? 'In progress' : 'Not started' })) });
  const view = card(live);
  assert.equal(view.source, undefined);
  assert.equal(view.items.find(i => i.id === 'p1').status, 'In progress');
});
