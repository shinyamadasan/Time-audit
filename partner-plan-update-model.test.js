// TASK-067 — `/shared/planUpdate`: the plan-only refresh the Action API writes after a plan change made outside the
// app. Pure model tests (builder allowlist, privacy belt, validator) and the viewer's household partner card states.
import test from 'node:test';
import assert from 'node:assert/strict';

import './meal-ready-food.js';
import './household-my-day-model.js';
import { buildSharedPayload, validateSharedPayload } from './shared-accountability-model.js';
import { buildPartnerViewProjection, validatePartnerViewProjection } from './partner-view-model.js';
import { foldFencedItems } from './plan-item-origin.js';
import { buildPartnerPlanUpdate, isPlanUpdateCurrent, keptPreviousDateKey, partnerViewAlreadyShows, planUpdateDateKey, samePlanUpdateContent,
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

function appNode({ dateKey = '2026-12-03', timezone = ZONE, updatedAt = APP_AT, dailyTasks = [{ id: 'old1', title: 'Old task', done: false }], planUpdate } = {}) {
  const raw = JSON.parse(JSON.stringify({
    ...buildSharedPayload({ displayName: 'Alyssa', timezone, dateKey, updatedAt, todayItems: [] }),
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

test('viewer: viewer on a different day → never current; newer app publish → app view', () => {
  // TASK-104: the next morning (09:30 in Manila) it is the labelled previous day, not today; two days later it is stale.
  assert.equal(card(appNode({ planUpdate: build() }), { nowMs: NOW_MS + 86_400_000 }).state, 'previous');
  assert.equal(card(appNode({ planUpdate: build() }), { nowMs: NOW_MS + 2 * 86_400_000 }).state, 'stale');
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

// ── TASK-104: the previous day's plan stays, labelled, after the publisher's midnight until a new-day plan or noon ──
const YESTERDAY = '2026-12-06';
const at = value => Date.parse(value);
const LATE = at('2026-12-06T15:30:00Z'); // 23:30 on 2026-12-06 in Manila
const yesterdayTasks = [{ id: 'a', title: 'Pick up groceries', done: false, when: '17:00', statusLabel: 'In progress' },
  { id: 'b', title: 'Book the vet', done: true, statusLabel: 'Done' }, { id: 'c', title: 'Read a chapter', done: false, statusLabel: 'Logged' }];
/** The same plan for one day, from each source: the app's own publish, or a plan update beside an older app publish. */
const SOURCES = {
  'app publish': ({ dateKey = YESTERDAY, timezone = ZONE, updatedAt = LATE, tasks = yesterdayTasks } = {}) =>
    appNode({ dateKey, timezone, updatedAt, dailyTasks: tasks }),
  'plan update': ({ dateKey = YESTERDAY, timezone = ZONE, updatedAt = LATE, tasks = yesterdayTasks } = {}) =>
    appNode({ dateKey: '2025-01-01', timezone, updatedAt: APP_AT - 400 * 86_400_000,
      planUpdate: build({ dateKey, timezone, updatedAt, basedOn: APP_AT - 400 * 86_400_000, items: tasks }) }),
};
const noRows = (view, message) => {
  assert.equal(view.items, undefined, message);
  assert.ok(!/groceries|Book the vet|Read a chapter/.test(JSON.stringify(view)), message);
};

for (const [source, plan] of Object.entries(SOURCES)) {
  test(`TASK-104 ${source}: before midnight current, after midnight the previous day, from noon stale (publisher's clock)`, () => {
    const state = now => card(plan(), { nowMs: at(now) }).state;
    assert.equal(state('2026-12-06T15:59:59.999Z'), 'ready', '23:59 in Manila');
    assert.equal(state('2026-12-06T16:00:00Z'), 'previous', '00:00 in Manila');
    assert.equal(state('2026-12-07T03:59:59.999Z'), 'previous', '11:59 in Manila');
    assert.equal(state('2026-12-07T04:00:00Z'), 'stale', '12:00 in Manila');
    assert.equal(state('2026-12-07T15:59:00Z'), 'stale', '23:59 in Manila');
    assert.equal(state('2026-12-07T17:00:00Z'), 'stale', '01:00, two days after the plan');
    noRows(card(plan(), { nowMs: at('2026-12-07T04:00:00Z') }), 'nothing is kept from noon');
  });

  test(`TASK-104 ${source}: the kept plan names its day and today, and its rows say only Done or Planned`, () => {
    const view = card(plan());
    assert.deepEqual([view.state, view.dateKey, view.today, view.name, view.updatedAt], ['previous', YESTERDAY, TODAY, 'Alyssa', LATE]);
    assert.deepEqual(view.items.map(i => `${i.title}|${i.when}|${i.done}|${i.status}`),
      ['Pick up groceries|17:00|false|Planned', 'Book the vet||true|Done', 'Read a chapter||false|Planned']);
  });

  test(`TASK-104 ${source}: only the immediately previous day is kept; an older or a future one shows no rows`, () => {
    for (const dateKey of ['2026-12-05', '2026-12-08', '2025-12-06', '2026-11-30']) {
      const view = card(plan({ dateKey }));
      assert.equal(view.state, 'stale', dateKey); noRows(view, dateKey);
    }
    assert.equal(card(plan({ dateKey: '2026-12-05' })).updatedAt, LATE, 'the message carries the age of the newest plan');
  });

  test(`TASK-104 ${source}: month, year and leap-day edges`, () => {
    for (const [dateKey, now] of [['2026-12-31', '2026-12-31T16:30:00Z'], ['2027-02-28', '2027-02-28T16:30:00Z'],
      ['2028-02-29', '2028-02-29T16:30:00Z'], ['2028-02-28', '2028-02-28T16:30:00Z']]) {
      assert.equal(card(plan({ dateKey, updatedAt: at(now) - 3600_000 }), { nowMs: at(now) }).state, 'previous', dateKey);
    }
  });

  test(`TASK-104 ${source}: noon and midnight follow the publisher's wall clock on daylight-saving days`, () => {
    const cases = [
      // New York, 2027-03-14: 23 h day. Midnight is 05:00Z, noon is 16:00Z (11 h later).
      ['America/New_York', '2027-03-13', '2027-03-14T04:59:00Z', '2027-03-14T05:00:00Z', '2027-03-14T15:59:00Z', '2027-03-14T16:00:00Z'],
      // The night after it: 24 h before 00:30 is still 03-13, so "yesterday" must come from the calendar.
      ['America/New_York', '2027-03-14', '2027-03-15T03:59:00Z', '2027-03-15T04:30:00Z', '2027-03-15T15:59:00Z', '2027-03-15T16:00:00Z'],
      // New York, 2026-11-01: 25 h day. Noon is 13 h after midnight.
      ['America/New_York', '2026-10-31', '2026-11-01T03:59:00Z', '2026-11-01T04:00:00Z', '2026-11-01T16:59:00Z', '2026-11-01T17:00:00Z'],
      // Santiago, 2026-09-06: 00:00 does not exist, the day starts at 01:00.
      ['America/Santiago', '2026-09-05', '2026-09-06T03:59:00Z', '2026-09-06T04:00:00Z', '2026-09-06T14:59:00Z', '2026-09-06T15:00:00Z'],
      ['Asia/Kathmandu', YESTERDAY, '2026-12-06T18:14:00Z', '2026-12-06T18:15:00Z', '2026-12-07T06:14:00Z', '2026-12-07T06:15:00Z'],
    ];
    for (const [timezone, dateKey, before, midnight, late, noon] of cases) {
      const node = plan({ timezone, dateKey, updatedAt: at(before) - 3600_000 });
      assert.deepEqual([before, midnight, late, noon].map(now => card(node, { nowMs: at(now) }).state),
        ['ready', 'previous', 'previous', 'stale'], `${timezone} ${dateKey}`);
    }
  });

  test(`TASK-104 ${source}: the viewer's own timezone changes nothing`, () => {
    const saved = process.env.TZ;
    try {
      for (const zone of ['America/Phoenix', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Europe/London', 'Asia/Manila']) {
        process.env.TZ = zone;
        assert.deepEqual(['2026-12-06T15:59:00Z', '2026-12-06T16:00:00Z', '2026-12-07T03:59:00Z', '2026-12-07T04:00:00Z']
          .map(now => card(plan(), { nowMs: at(now) }).state), ['ready', 'previous', 'previous', 'stale'], zone);
      }
    } finally { if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved; }
  });

  test(`TASK-104 ${source}: a new-day plan replaces it at once, an empty one included, from either source`, () => {
    const now = NOW_MS;
    const appToday = tasks => appNode({ dateKey: TODAY, updatedAt: now - 1000, dailyTasks: tasks });
    assert.deepEqual([card(appToday([])).state, card(appToday([])).items], ['ready', []]);
    assert.deepEqual(card(appToday([{ id: 'n', title: 'New', done: false }])).items.map(i => i.title), ['New']);
    // A plan update for today, bound to the app publish beside it (here: yesterday's).
    for (const [items, titles] of [[[], []], [[{ id: 'n', title: 'New' }], ['New']]]) {
      const view = card(appNode({ dateKey: YESTERDAY, updatedAt: LATE, dailyTasks: yesterdayTasks, planUpdate: build({ basedOn: LATE, items }) }));
      assert.deepEqual([view.state, view.items.map(i => i.title)], ['ready', titles]);
    }
  });

  test(`TASK-104 ${source}: an empty previous-day plan is kept as empty`, () => {
    const view = card(plan({ tasks: [] }));
    assert.deepEqual([view.state, view.items], ['previous', []]);
  });

  test(`TASK-104 ${source}: not linked, loading and refused win over the kept plan and carry no task text`, () => {
    for (const [overrides, state] of [[{ linked: false }, 'not-linked'], [{ readState: 'loading' }, 'loading'], [{ readState: 'denied' }, 'unavailable']]) {
      assert.deepEqual(card(plan(), overrides), { state });
    }
  });

  test(`TASK-104 ${source}: a stamp in the future is refused for the kept plan too`, () => {
    const view = card(plan({ updatedAt: NOW_MS + 6 * 60_000 }));
    assert.notEqual(view.state, 'previous'); noRows(view);
  });
}

test('TASK-104: of two plans for the previous day the newer one wins, an empty one included', () => {
  const both = items => appNode({ dateKey: YESTERDAY, updatedAt: LATE - 3600_000, dailyTasks: yesterdayTasks,
    planUpdate: build({ dateKey: YESTERDAY, updatedAt: LATE, basedOn: LATE - 3600_000, items }) });
  const newer = card(both([{ id: 'z', title: 'Added later', done: false }]));
  assert.deepEqual([newer.state, newer.source, newer.updatedAt, newer.items.map(i => i.title)], ['previous', 'plan-update', LATE, ['Added later']]);
  assert.deepEqual(card(both([])).items, [], 'a plan emptied later never brings the older rows back');
  // Computed before the app publish beside it: the app's own list is the newer one.
  const unbound = card(appNode({ dateKey: YESTERDAY, updatedAt: LATE, dailyTasks: yesterdayTasks,
    planUpdate: build({ dateKey: YESTERDAY, updatedAt: LATE - 60_000, basedOn: LATE - 3600_000, items: [{ id: 'z', title: 'Older' }] }) }));
  assert.deepEqual([unbound.source, unbound.items.map(i => i.title)], [undefined, ['Pick up groceries', 'Book the vet', 'Read a chapter']]);
});

test('TASK-104: sharing off or priorities only keeps nothing, whichever source said it', () => {
  const quiet = dateKey => appNode({ dateKey, updatedAt: LATE, dailyTasks: null });
  assert.equal(card(quiet(TODAY)).state, 'not-shared'); noRows(card(quiet(TODAY)));
  assert.equal(card(quiet(YESTERDAY)).state, 'stale'); noRows(card(quiet(YESTERDAY)));
  // The app publish says "not sharing": a previous-day plan update beside it is not kept either (fails closed).
  for (const dateKey of [YESTERDAY, TODAY]) {
    const view = card(appNode({ dateKey, updatedAt: LATE, dailyTasks: null,
      planUpdate: build({ dateKey: YESTERDAY, updatedAt: LATE, basedOn: LATE, items: yesterdayTasks }) }));
    assert.equal(view.state, dateKey === TODAY ? 'not-shared' : 'stale', dateKey); noRows(view, dateKey);
  }
  const forged = { ...JSON.parse(JSON.stringify(build({ dateKey: YESTERDAY, updatedAt: LATE, items: yesterdayTasks }))), dailyTasksShared: false };
  noRows(card(appNode({ planUpdate: forged })));
});

test('TASK-104: a partner who never opened the app keeps a previous-day plan update, then reads stale with its age', () => {
  const only = { summary: null, view: null, update: wire(build({ dateKey: YESTERDAY, updatedAt: LATE, basedOn: 0, items: yesterdayTasks })) };
  assert.deepEqual([card(only).state, card(only).name], ['previous', null]);
  assert.deepEqual(card(only, { nowMs: at('2026-12-07T04:00:00Z') }), { state: 'stale', name: null, updatedAt: LATE });
});

test('TASK-104: broken previous-day rows are refused, never partly shown', () => {
  const node = SOURCES['app publish']();
  node.view.today.dailyTasks = [{ id: 'a', title: 'x', done: false }, { id: 'a', title: 'dup', done: false }];
  assert.deepEqual(card(node), { state: 'error' });
  node.summary.publisher.timezone = 'Not/AZone';
  assert.deepEqual(card(node), { state: 'error' });
});

// ── TASK-105: an EMPTY new day does not erase the previous day's plan. Each publisher sends that list beside its empty
//    today (`previousDay`); the viewer uses the one from the source that decides today. ──
const NOON = at('2026-12-07T04:00:00Z'); // 12:00 on 2026-12-07 in Manila
const previousDay = { dateKey: YESTERDAY, items: yesterdayTasks };
/** An empty new day, from each source. */
const EMPTY_DAY = {
  'app publish': ({ previous = previousDay, today = [], updatedAt = NOW_MS - 1000 } = {}) => {
    const raw = JSON.parse(JSON.stringify({
      ...buildSharedPayload({ displayName: 'Alyssa', timezone: ZONE, dateKey: TODAY, updatedAt, todayItems: [] }),
      partnerView: buildPartnerViewProjection({ dateKey: TODAY, priorities: [], dailyTasks: today, previousDay: previous }),
    }));
    return { raw, summary: validateSharedPayload(raw), view: validatePartnerViewProjection(raw.partnerView), update: null };
  },
  'plan update': ({ previous = previousDay, today = [], updatedAt = NOW_MS - 1000 } = {}) =>
    appNode({ dateKey: YESTERDAY, updatedAt: LATE, dailyTasks: yesterdayTasks,
      planUpdate: build({ updatedAt, basedOn: LATE, items: today, previousDay: previous }) }),
};

for (const [source, emptyDay] of Object.entries(EMPTY_DAY)) {
  test(`TASK-105 ${source}: an empty new day keeps the previous day's plan, labelled, never as today`, () => {
    const view = card(emptyDay());
    assert.deepEqual([view.state, view.dateKey, view.today, view.name, view.updatedAt], ['previous', YESTERDAY, TODAY, 'Alyssa', NOW_MS - 1000]);
    assert.deepEqual(view.items.map(i => `${i.title}|${i.when}|${i.done}|${i.status}`),
      ['Pick up groceries|17:00|false|Planned', 'Book the vet||true|Done', 'Read a chapter||false|Planned']);
    assert.equal(view.source, source === 'plan update' ? 'plan-update' : undefined);
  });

  test(`TASK-105 ${source}: one new-day task replaces it, and none of the previous list is even sent`, () => {
    const node = emptyDay({ today: [{ id: 'n', title: 'New', done: false }] });
    const view = card(node);
    assert.deepEqual([view.state, view.items.map(i => i.title)], ['ready', ['New']]);
    assert.ok(!JSON.stringify(node.raw.planUpdate ?? node.raw.partnerView).includes('Book the vet'));
  });

  test(`TASK-105 ${source}: from noon, or a day later, a field that is still there is harmless without a new publish`, () => {
    const node = emptyDay();
    assert.equal(card(node, { nowMs: NOON - 1 }).state, 'previous', '11:59');
    const noon = card(node, { nowMs: NOON });
    assert.deepEqual([noon.state, noon.items], ['ready', []], '12:00: her empty day, as before');
    const nextDay = card(node, { nowMs: at('2026-12-07T17:00:00Z') });
    assert.deepEqual([nextDay.state, nextDay.dateKey, nextDay.items], ['previous', TODAY, []], 'only the immediately previous day, which was empty');
  });

  test(`TASK-105 ${source}: only yesterday's date is accepted; no list, an empty list or a broken one is an empty day`, () => {
    for (const previous of [{ ...previousDay, dateKey: '2026-12-05' }, { ...previousDay, dateKey: TODAY }, { ...previousDay, dateKey: 'yesterday' },
      { dateKey: YESTERDAY, items: [] }, { dateKey: YESTERDAY }, {}, null, 'x']) {
      const view = card(emptyDay({ previous }));
      assert.deepEqual([view.state, view.items], ['ready', []], JSON.stringify(previous));
    }
  });

  test(`TASK-105 ${source}: the previous list carries id, title, when and done, nothing more`, () => {
    const node = emptyDay({ previous: { dateKey: YESTERDAY, note: 'secret', items: [
      { id: 'a', title: 'Pick up groceries', when: '17:00', done: false, statusLabel: 'In progress', durationMinutes: 30, note: 'secret' }, { id: 'a', title: 'dup' }, null] } });
    const sent = (node.raw.planUpdate ?? node.raw.partnerView).previousDay;
    assert.deepEqual(sent, { dateKey: YESTERDAY, tasks: [{ id: 'a', title: 'Pick up groceries', done: false, when: '17:00' }] });
  });
}

test('TASK-105: before noon in the publisher\'s zone the previous date may be kept; from noon none (DST days included)', () => {
  assert.equal(keptPreviousDateKey(at('2026-12-06T16:00:00Z'), ZONE), YESTERDAY);
  assert.equal(keptPreviousDateKey(NOON - 1, ZONE), YESTERDAY);
  assert.equal(keptPreviousDateKey(NOON, ZONE), null);
  assert.equal(keptPreviousDateKey(at('2026-12-06T15:59:59Z'), ZONE), null, '23:59');
  // New York: noon is 11 h after midnight on 2027-03-14 and 13 h after it on 2026-11-01.
  assert.deepEqual(['2027-03-14T15:59:00Z', '2027-03-14T16:00:00Z', '2026-11-01T16:59:00Z', '2026-11-01T17:00:00Z'].map(t => keptPreviousDateKey(at(t), 'America/New_York')),
    ['2027-03-13', null, '2026-10-31', null]);
  assert.equal(keptPreviousDateKey(at('2027-03-15T04:30:00Z'), 'America/New_York'), '2027-03-14', '24 h earlier is still 03-13');
  assert.equal(keptPreviousDateKey(at('2027-01-01T01:00:00Z'), 'Europe/London'), '2026-12-31');
  assert.equal(keptPreviousDateKey(NOW_MS, 'Not/AZone'), null);
});

test('TASK-105: the publisher and the viewer end the kept plan at the same instant, in every zone tried', () => {
  for (const timezone of ['Asia/Manila', 'America/New_York', 'America/Santiago', 'Asia/Kathmandu', 'Pacific/Kiritimati', 'Europe/London']) {
    for (let now = at('2026-10-30T00:07:00Z'); now < at('2026-11-03T00:00:00Z'); now += 41 * 60_000) {
      const today = planUpdateDateKey(now, timezone);
      const dayBefore = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
      // TASK-104's own rule, seen from outside: a plan published for the day before is `previous` exactly while it is kept.
      const viewer = card(appNode({ dateKey: dayBefore, timezone, updatedAt: now - 1000, dailyTasks: yesterdayTasks }), { nowMs: now }).state;
      assert.equal(viewer === 'previous', keptPreviousDateKey(now, timezone) === dayBefore, `${timezone} ${new Date(now).toISOString()}`);
    }
  }
});

test('TASK-105: a plan update built from noon on carries no previous list', () => {
  assert.equal(build({ updatedAt: NOON, items: [], previousDay }).previousDay, undefined);
  assert.ok(build({ updatedAt: NOON - 1, items: [], previousDay }).previousDay);
});

test('TASK-105: the source that decides today also decides the previous day', () => {
  const app = EMPTY_DAY['app publish']();
  const withUpdate = previous => ({ ...app, update: wire(build({ updatedAt: NOW_MS - 500, basedOn: NOW_MS - 1000, items: [], previousDay: previous })) });
  // Yesterday's task ticked off by AI after her app published: the row says Done.
  const ticked = card(withUpdate({ dateKey: YESTERDAY, items: yesterdayTasks.map(t => ({ ...t, done: true })) }));
  assert.deepEqual([ticked.state, ticked.source, ticked.items.map(i => i.status)], ['previous', 'plan-update', ['Done', 'Done', 'Done']]);
  // Every one of yesterday's tasks deleted by AI: the app's older list never brings them back.
  const emptied = card(withUpdate({ dateKey: YESTERDAY, items: [] }));
  assert.deepEqual([emptied.state, emptied.items], ['ready', []]);
});

test('TASK-105: sharing off keeps nothing, whichever source carries a previous list', () => {
  assert.equal(build({ items: [], dailyTasksShared: false, previousDay }), null);
  for (const dailyTasks of [undefined, null]) {
    assert.equal(buildPartnerViewProjection({ dateKey: TODAY, priorities: [], dailyTasks, previousDay }).previousDay, undefined);
  }
  // Forged: a list without the consent marker is stripped on the viewer.
  const forged = EMPTY_DAY['app publish']().raw; delete forged.partnerView.today.dailyTasksShared;
  assert.equal(validatePartnerViewProjection(forged.partnerView).previousDay, undefined);
  // An app publish that says "not sharing" beside a plan update with a previous list: fails closed.
  const quiet = card(appNode({ dateKey: TODAY, updatedAt: LATE, dailyTasks: null, planUpdate: build({ basedOn: LATE, items: [], previousDay }) }));
  assert.deepEqual([quiet.state, quiet.items], ['ready', []]);
});

test('TASK-105: old viewers and old publishers: the field is unknown to one and absent from the other, never an error', () => {
  // The release before this one: its validators and card, from git, on nodes that carry the new field.
  const strip = view => { const { previousDay: _new, ...rest } = view; return rest; };
  const node = EMPTY_DAY['app publish']();
  const old = card({ ...node, view: strip(node.view) });
  assert.deepEqual([old.state, old.items], ['ready', []], 'an older viewer shows what it shows today');
  assert.deepEqual(validateSharedPayload(node.raw), validateSharedPayload({ ...node.raw, partnerView: undefined }));
  // An older publisher sends no field: its empty day reads as an empty day, as before.
  assert.equal(card(appNode({ dateKey: TODAY, updatedAt: NOW_MS - 1000, dailyTasks: [] })).state, 'ready');
});

test('TASK-105 server dedupe: a different previous list is a change; the same one, or none to send, is not', () => {
  const update = (items, today = []) => build({ basedOn: LATE, items: today, previousDay: items && { dateKey: YESTERDAY, items } });
  const app = previous => JSON.parse(JSON.stringify(buildPartnerViewProjection({ dateKey: TODAY, priorities: [], dailyTasks: [], previousDay: previous })));
  const done = yesterdayTasks.map(t => ({ ...t, done: true }));
  assert.equal(partnerViewAlreadyShows(update(yesterdayTasks), app(previousDay)), true);
  assert.equal(partnerViewAlreadyShows(update([...yesterdayTasks].reverse()), app(previousDay)), true, 'as a set, like today');
  assert.equal(partnerViewAlreadyShows(update(done), app(previousDay)), false);
  assert.equal(partnerViewAlreadyShows(update([]), app(previousDay)), false, 'the app still shows tasks that are gone');
  assert.equal(partnerViewAlreadyShows(update(yesterdayTasks), app(undefined)), false, 'an older app sent none');
  assert.equal(partnerViewAlreadyShows(update([]), app(undefined)), true);
  assert.equal(partnerViewAlreadyShows(update(undefined), app(previousDay)), true, 'from noon the leftover is harmless: no write for it');
  assert.equal(samePlanUpdateContent(wire(update(yesterdayTasks)), wire(update(yesterdayTasks))), true);
  assert.equal(samePlanUpdateContent(wire(update(yesterdayTasks)), wire(update(done))), false);
  assert.equal(samePlanUpdateContent(wire(update(yesterdayTasks)), wire(update(undefined))), false, 'from noon an older plan update loses its list');
});

test('TASK-105 validators: a malformed previous list is dropped alone; today is still read', () => {
  const update = JSON.parse(JSON.stringify(build({ items: [], previousDay })));
  for (const bad of [null, 'x', [], {}, { dateKey: '2026-12-6', tasks: [] }, { dateKey: YESTERDAY, tasks: { a: 1 } }]) {
    const clean = validatePartnerPlanUpdate({ ...update, previousDay: bad });
    assert.deepEqual([clean.previousDay, clean.tasks], [undefined, []], JSON.stringify(bad));
    const view = { ...EMPTY_DAY['app publish']().raw.partnerView, previousDay: bad };
    assert.equal(validatePartnerViewProjection(view).previousDay, undefined, JSON.stringify(bad));
  }
});
