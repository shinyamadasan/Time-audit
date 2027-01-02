import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSharedPayload, holdsOldFields, sharedPayloadSignature, validateSharedPayload } from './shared-accountability-model.js';
import { buildPartnerViewProjection } from './partner-view-model.js';

// ── PRIVACY ALLOWLIST (mandatory) ───────────────────────────────────────────

test('the real payload builder emits the frame only, even given a maximal hostile input', () => {
  // As if someone tried to leak everything through this one call: what was sent before TASK-160, and every kind of private field.
  const payload = buildSharedPayload({
    displayName: 'Alyssa', timezone: 'Asia/Manila', dateKey: '2026-09-11', updatedAt: 1_700_000_000_000.5,
    todayItems: [{ title: 'Secret task', status: 'done', minutes: 240 }], tomorrowDateKey: '2026-09-12', tomorrowPrepStatus: 'prepared',
    deepHrsToday: 6, streak: 30, score: 99, wallet: { balance: 500 }, review: 'private', entries: [{ url: 'https://reddit.com' }],
    timeline: ['a', 'b'], notes: 'do not leak me', device: 'laptop-1', mysteryTopLevel: 'unforeseen'
  });
  assert.deepEqual(payload, { schemaVersion: 1, publisher: { timezone: 'Asia/Manila', dateKey: '2026-09-11', updatedAt: 1_700_000_000_000, displayName: 'Alyssa' },
    today: { dateKey: '2026-09-11' } });
});

test('without a name there is no name; without a zone, a day or a time nothing is built', () => {
  const given = { displayName: '  ', timezone: 'UTC', dateKey: '2026-09-11', updatedAt: 1 };
  assert.equal('displayName' in buildSharedPayload(given).publisher, false);
  for (const missing of ['timezone', 'dateKey', 'updatedAt']) assert.throws(() => buildSharedPayload({ ...given, [missing]: undefined }), missing);
});

// ── WRITE DEDUPE ─────────────────────────────────────────────────────────────

test('signature ignores updatedAt so a timestamp alone never forces a rewrite; the day, the name and the zone count', () => {
  const given = { displayName: 'A', timezone: 'UTC', dateKey: '2026-09-11', updatedAt: 1000 }, sign = extra => sharedPayloadSignature(buildSharedPayload({ ...given, ...extra }));
  assert.equal(sign(), sign({ updatedAt: 999999 }));
  for (const extra of [{ displayName: 'B' }, { timezone: 'Asia/Manila' }, { dateKey: '2026-09-12' }]) assert.notEqual(sign(), sign(extra));
});

// ── READ-SIDE VALIDATION (defense in depth against a legacy/malformed remote node) ──

/** What an app from before TASK-160 sends, with a few hostile fields. */
const OLDER = { schemaVersion: 1, publisher: { timezone: 'Asia/Manila', dateKey: '2026-09-11', updatedAt: 5, displayName: 'A', deepHrsToday: 9, streak: 3 },
  today: { dateKey: '2026-09-11', priorities: [{ title: 'X', status: 'done', minutes: 500, url: 'evil.com' }] },
  tomorrow: { dateKey: '2026-09-12', prepStatus: 'prepared', titles: ['secret'] }, score: 100, review: 'leak' };

test('validateSharedPayload: a record of an older app works, and nothing but the frame of it is read', () => {
  const frame = { schemaVersion: 1, publisher: { timezone: 'Asia/Manila', dateKey: '2026-09-11', updatedAt: 5, displayName: 'A' }, today: { dateKey: '2026-09-11' } };
  assert.deepEqual(validateSharedPayload(OLDER), frame);
  assert.deepEqual(validateSharedPayload(frame), frame);
});

test('validateSharedPayload rejects anything not schemaVersion 1 or missing required publisher fields', () => {
  for (const bad of [null, {}, { schemaVersion: 2 }, { ...OLDER, publisher: {} }, { ...OLDER, today: undefined }, { ...OLDER, today: {} },
    { ...OLDER, publisher: { ...OLDER.publisher, updatedAt: '5' } }]) assert.equal(validateSharedPayload(bad), null, JSON.stringify(bad));
  // legacy /public-shaped object (from before this feature existed) must not parse as valid /shared
  assert.equal(validateSharedPayload({ deepHrsToday: 2, name: 'A', avatar: '👤', dateKey: '2026-09-11', updatedAt: 1 }), null);
});

// ── TASK-160: what is not sent any more ──────────────────────────────────────

test('holdsOldFields: every field of an older record is noticed alone, and a record of this version is clean, also as the database returns it', () => {
  const sent = { ...buildSharedPayload({ timezone: 'UTC', dateKey: '2026-09-11', updatedAt: 1 }),
    partnerView: buildPartnerViewProjection({ dateKey: '2026-09-11', dailyTasks: [{ id: 'a', title: 'x' }] }), planUpdate: { tasks: [] } };
  const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value;
  for (const clean of [null, undefined, {}, sent, sorted(sent), buildSharedPayload({ timezone: 'UTC', dateKey: '2026-09-11', updatedAt: 1 })]) assert.equal(holdsOldFields(clean), false, JSON.stringify(clean));
  const today = sent.partnerView.today;
  for (const old of [{ tomorrow: { dateKey: 'x' } }, { today: { dateKey: 'x', priorities: [{ title: 'X' }] } }, { partnerView: { soFar: { deepMin: 0, wasteMin: 0 } } }, { partnerView: { tomorrow: { dateKey: 'x' } } },
    { partnerView: { today: { ...today, soFar: { deepMin: 1, wasteMin: 0 } } } }, { partnerView: { today: { ...today, timeline: [{ kind: 'gap', tsEnd: 1 }] } } },
    { partnerView: { today: { ...today, priorities: [{ title: 'Top task' }] } } }]) assert.equal(holdsOldFields({ ...sent, ...old }), true, JSON.stringify(old));
});
