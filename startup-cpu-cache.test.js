// startup-cpu-cache.test.js — TASK-064 (startup CPU). Proves the two caches are behaviour-identical:
//
//  1. Intl formatter reuse (personal-day-boundary-model.js, plan-tomorrow-model.js): every exported civil-time
//     function answers EXACTLY what an uncached twin of the same module answers (the twin is the module's own source
//     with the cache bypassed, so only the cache differs), over a sweep of instants including DST transitions in
//     America/New_York, Europe/London, Australia/Lord_Howe (30-minute DST) and Asia/Manila, and invalid zones keep
//     answering false / throwing the same error on every call (a failure is never remembered). resolveLocalWallClock
//     is also checked against a verbatim copy of the c0f1b76 algorithm.
//  2. The calendar-plan envelope memo (calendar-plan-repository.js): a changed raw string (own write, another tab's
//     write) is always re-read; malformed/invalid storage throws exactly as before on every call; and no caller can
//     mutate the remembered envelope through anything a public method returns.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as cached from './personal-day-boundary-model.js';
import * as cachedPlan from './plan-tomorrow-model.js';
import { CALENDAR_AUTHORITY_STORAGE_KEY, CALENDAR_PLAN_STORAGE_KEY, calendarCacheKeyForRoom, createCalendarPlanRepository } from './calendar-plan-repository.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TWIN_DIR = mkdtempSync(path.join(os.tmpdir(), 'task064-twin-'));

/** The module's own current source with the cache bypassed (each edit must apply exactly once). */
async function uncachedTwin(file, edits) {
  let source = readFileSync(path.join(HERE, file), 'utf8');
  for (const [from, to] of edits) {
    assert.equal(source.split(from).length, 2, `${file}: expected exactly one "${from}"`);
    source = source.replace(from, to);
  }
  const out = path.join(TWIN_DIR, file);
  writeFileSync(out, source);
  return import(pathToFileURL(out).href);
}

const uncached = await uncachedTwin('personal-day-boundary-model.js', [
  ['function cachedFormatter(kind, locale, options, timezone) {', 'function cachedFormatter(kind, locale, options, timezone) {\n  return new Intl.DateTimeFormat(locale, { ...options, timeZone: timezone });'],
  ['if (VALID_ZONES.has(value)) return true;', ''],
]);
const uncachedPlan = await uncachedTwin('plan-tomorrow-model.js', [
  ["from './plan-item-relocation.js'", `from ${JSON.stringify(pathToFileURL(path.join(HERE, 'plan-item-relocation.js')).href)}`],
  ['if (planDateFormatters.has(value)) return true;', ''],
  ['planDateFormatters.get(timezone) || ', ''],
]);

// ── verbatim c0f1b76 reference (the algorithm before TASK-064) ─────────────
function refTzOffsetMinutes(instantMs, timezone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(instantMs));
  const get = type => parseInt(parts.find(p => p.type === type).value, 10);
  const asUTC = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return (asUTC - instantMs) / 60000;
}
function refResolveLocalWallClock(dateStr, hhmm, timezone) {
  const [h, m] = hhmm.split(':').map(Number);
  const [y, mo, d] = dateStr.split('-').map(Number);
  const naiveUTC = Date.UTC(y, mo - 1, d, h, m, 0);
  const offsetPrev = refTzOffsetMinutes(naiveUTC - 26 * 3600000, timezone);
  const offsetNext = refTzOffsetMinutes(naiveUTC + 26 * 3600000, timezone);
  if (offsetPrev === offsetNext) return { kind: 'unique', instantMs: naiveUTC - offsetPrev * 60000 };
  const instantA = naiveUTC - offsetPrev * 60000;
  const instantB = naiveUTC - offsetNext * 60000;
  const aVerifies = refTzOffsetMinutes(instantA, timezone) === offsetPrev;
  const bVerifies = refTzOffsetMinutes(instantB, timezone) === offsetNext;
  if (aVerifies && bVerifies) return { kind: 'ambiguous', earlierMs: Math.min(instantA, instantB), laterMs: Math.max(instantA, instantB) };
  if (aVerifies) return { kind: 'unique', instantMs: instantA };
  if (bVerifies) return { kind: 'unique', instantMs: instantB };
  const gapMinutes = offsetNext - offsetPrev;
  return { kind: 'nonexistent', gapMinutes, instantAfterGapMs: instantB + gapMinutes * 60000 };
}

/** The outcome of a call as comparable data: its value, or the class + message it threw. */
function outcome(fn) {
  try { return { value: fn() }; } catch (error) { return { threw: error?.constructor?.name, message: error?.message }; }
}

const ZONES = ['America/New_York', 'Europe/London', 'Australia/Lord_Howe', 'Asia/Manila', 'America/Phoenix', 'Asia/Kolkata', 'Pacific/Chatham', 'UTC'];
// Days around every 2026 transition of the DST zones above, plus ordinary days.
const TRANSITION_DATES = ['2026-03-08', '2026-11-01', '2026-03-29', '2026-10-25', '2026-04-05', '2026-10-04', '2026-09-27', '2026-04-05', '2026-01-15', '2026-07-01', '2026-12-31'];
const DATES = [...new Set(TRANSITION_DATES.flatMap(date => [-1, 0, 1].map(offset => cachedPlan.addCalendarDays(date, offset))))];
const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
const INVALID_ZONES = ['Not/AZone', 'Mars/Olympus', '', '   ', 'UTC:', '+05:30', 'Europe/Londonx', 'America/New York'];
const ODD_VALID_ZONES = ['america/new_york', 'EST5EDT', 'Etc/GMT+5', 'Asia/Calcutta', 'utc'];

test('resolveLocalWallClock / resolveCivilBoundary: cached == uncached twin == c0f1b76 algorithm, every 15 minutes around DST transitions', () => {
  let checked = 0, nonUnique = 0;
  for (const zone of ZONES) for (const date of DATES) for (const time of TIMES) {
    const expected = refResolveLocalWallClock(date, time, zone);
    assert.deepEqual(cached.resolveLocalWallClock(date, time, zone), expected, `${zone} ${date} ${time}`);
    assert.deepEqual(uncached.resolveLocalWallClock(date, time, zone), expected, `${zone} ${date} ${time} (twin)`);
    assert.deepEqual(outcome(() => cached.resolveCivilBoundary(date, time, zone)), outcome(() => uncached.resolveCivilBoundary(date, time, zone)));
    if (expected.kind !== 'unique') nonUnique++;
    checked++;
  }
  assert.ok(checked > 20000);
  assert.ok(nonUnique >= 20, `the sweep must actually cross ambiguous and nonexistent readings (saw ${nonUnique})`);
});

test('the sweep crosses all three civil-time cases in every DST zone, including Lord Howe\'s 30-minute shift', () => {
  const kinds = zone => new Set(DATES.flatMap(date => TIMES.map(time => cached.resolveLocalWallClock(date, time, zone).kind)));
  for (const zone of ['America/New_York', 'Europe/London', 'Australia/Lord_Howe']) assert.deepEqual([...kinds(zone)].sort(), ['ambiguous', 'nonexistent', 'unique'], zone);
  assert.deepEqual([...kinds('Asia/Manila')], ['unique']);
  const gap = cached.resolveLocalWallClock('2026-10-04', '02:15', 'Australia/Lord_Howe');
  assert.deepEqual(gap, refResolveLocalWallClock('2026-10-04', '02:15', 'Australia/Lord_Howe'));
  assert.equal(gap.kind, 'nonexistent');
  assert.equal(gap.gapMinutes, 30);
});

test('every instant-derived export answers the same as the uncached twin, across a year and hourly around each transition, for legacy and non-midnight boundaries', () => {
  const start = Date.UTC(2026, 0, 1), end = Date.UTC(2027, 0, 1);
  const instants = [];
  for (let t = start; t < end; t += 5 * 3600000 + 13 * 60000) instants.push(t);
  for (const date of TRANSITION_DATES) for (let h = -48; h <= 48; h++) instants.push(Date.parse(`${date}T00:00:00Z`) + h * 3600000);
  for (const zone of ['America/New_York', 'Europe/London', 'Australia/Lord_Howe', 'Asia/Manila']) {
    const histories = [
      [cached.legacyBoundaryRevision(zone)],
      [cached.legacyBoundaryRevision(zone), { id: 'b4', boundaryTime: '04:00', timezone: zone, effectiveFromInstant: cached.nextBoundaryInstant(Date.UTC(2026, 1, 1), { boundaryTime: '04:00', timezone: zone }) }],
    ];
    for (const revisions of histories) {
      for (const t of instants) {
        assert.deepEqual(outcome(() => cached.currentOperationalDay(t, revisions)), outcome(() => uncached.currentOperationalDay(t, revisions)), `${zone} ${t}`);
        assert.deepEqual(outcome(() => cached.nextBoundaryInstant(t, { boundaryTime: '02:30', timezone: zone })), outcome(() => uncached.nextBoundaryInstant(t, { boundaryTime: '02:30', timezone: zone })));
      }
      const ref = cached.currentOperationalDay(Date.UTC(2026, 2, 8, 12), revisions);
      assert.deepEqual(outcome(() => cached.operationalDayInterval(ref, revisions)), outcome(() => uncached.operationalDayInterval(ref, revisions)));
      assert.deepEqual(outcome(() => cached.overlappingCalendarDates(ref, revisions)), outcome(() => uncached.overlappingCalendarDates(ref, revisions)));
    }
  }
});

test('invalid timezones answer false / throw identically on EVERY call — a failure is never remembered — and do not poison valid zones', () => {
  for (let round = 0; round < 3; round++) {
    for (const zone of [...INVALID_ZONES, ...ODD_VALID_ZONES, ...ZONES, null, undefined, 42, {}]) {
      assert.equal(cached.validOperationalDayTimezone(zone), uncached.validOperationalDayTimezone(zone), `valid? ${String(zone)}`);
      assert.equal(cachedPlan.validPlanTimezone(zone), uncachedPlan.validPlanTimezone(zone), `plan valid? ${String(zone)}`);
      assert.deepEqual(outcome(() => cached.resolveLocalWallClock('2026-03-08', '02:30', zone)), outcome(() => uncached.resolveLocalWallClock('2026-03-08', '02:30', zone)), `resolve ${String(zone)}`);
      assert.deepEqual(outcome(() => cached.canonicalizeOperationalDayTimezone(zone)), outcome(() => uncached.canonicalizeOperationalDayTimezone(zone)));
      assert.deepEqual(outcome(() => cachedPlan.localPlanDate(Date.UTC(2026, 2, 8, 7), zone)), outcome(() => uncachedPlan.localPlanDate(Date.UTC(2026, 2, 8, 7), zone)), `localPlanDate ${String(zone)}`);
    }
  }
  for (const zone of INVALID_ZONES) assert.equal(cached.validOperationalDayTimezone(zone), false, zone);
  assert.throws(() => cached.resolveLocalWallClock('2026-03-08', '02:30', 'Not/AZone'), RangeError);
  assert.throws(() => cached.resolveLocalWallClock('2026-03-08', '02:30', 'Not/AZone'), RangeError, 'still throws the second time');
  assert.throws(() => cachedPlan.localPlanDate(0, 'Not/AZone'), /A valid planning timezone is required\./);
  assert.throws(() => cachedPlan.localPlanDate(0, 'Not/AZone'), /A valid planning timezone is required\./);
  assert.equal(cached.validOperationalDayTimezone('Asia/Manila'), true);
});

test('a non-string zone (undefined = the host default) is never keyed: it answers what a fresh formatter answers', () => {
  for (const date of DATES.slice(0, 6)) for (const time of ['00:00', '02:30', '12:00']) {
    assert.deepEqual(outcome(() => cached.resolveLocalWallClock(date, time, undefined)), outcome(() => refResolveLocalWallClock(date, time, undefined)));
  }
});

test('localPlanDate / validPlanTimezone: cached == uncached twin over a sweep, Date and number inputs, invalid instants', () => {
  for (const zone of [...ZONES, ...ODD_VALID_ZONES]) {
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 11 * 3600000 + 17 * 60000) {
      assert.equal(cachedPlan.localPlanDate(t, zone), uncachedPlan.localPlanDate(t, zone));
      assert.equal(cachedPlan.localPlanDate(new Date(t), zone), uncachedPlan.localPlanDate(new Date(t), zone));
    }
    assert.deepEqual(outcome(() => cachedPlan.localPlanDate(NaN, zone)), outcome(() => uncachedPlan.localPlanDate(NaN, zone)));
    assert.equal(cachedPlan.planTomorrowTargetDate(Date.UTC(2026, 10, 1, 5), zone), uncachedPlan.planTomorrowTargetDate(Date.UTC(2026, 10, 1, 5), zone));
  }
});

// ── calendar-plan envelope memo ──────────────────────────────────────────────

const ROOM = 'uid_A';
const MANILA = 'Asia/Manila';
const PLANS_KEY = calendarCacheKeyForRoom(ROOM, CALENDAR_PLAN_STORAGE_KEY);
const AUTH_KEY = calendarCacheKeyForRoom(ROOM, CALENDAR_AUTHORITY_STORAGE_KEY);

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, data };
}
function seeded() {
  const storage = memoryStorage();
  let n = 0;
  const repository = createCalendarPlanRepository({ storage, getOwner: () => ROOM, getTimezone: () => MANILA, idGenerator: () => `ca1-t${++n}` });
  repository.activate({ nowMs: Date.UTC(2026, 10, 1, 4), deviceId: 'phone' });
  repository.write('2026-11-02', [{ id: 'a', task: 'Gym', when: '07:00', durationMinutes: 60 }, { id: 'b', task: 'Read' }], { updatedBy: 'phone', now: 1000 });
  repository.write('2026-11-03', [{ id: 'c', task: 'Write', when: '23:30', whenDayOffset: 0 }], { updatedBy: 'phone', now: 2000 });
  return { storage, repository };
}
const stored = (storage, key) => JSON.parse(storage.getItem(key));

test('reads equal a fresh parse of the stored string, and every call returns its own unfrozen object', () => {
  const { storage, repository } = seeded();
  for (let round = 0; round < 3; round++) {
    assert.deepEqual(repository.read('2026-11-02'), stored(storage, PLANS_KEY).plans['cal1:2026-11-02']);
    assert.equal(repository.read('2026-11-04'), null);
    assert.deepEqual(repository.listAllRaw(), stored(storage, PLANS_KEY).plans);
    assert.deepEqual(repository.listAllActivationsRaw(), Object.values(stored(storage, AUTH_KEY).facts));
  }
  const a = repository.read('2026-11-02'), b = repository.read('2026-11-02');
  assert.notEqual(a, b);
  assert.notEqual(a.items, b.items);
  assert.equal(Object.isFrozen(a) || Object.isFrozen(a.items) || Object.isFrozen(a.items[0]), false);
  assert.equal(Object.isFrozen(repository.listAllRaw()['cal1:2026-11-02'].items[0]), false);
  assert.equal(Object.isFrozen(repository.listAllActivationsRaw()[0]), false);
  assert.equal(Object.isFrozen(repository.activation()), false);
  assert.equal(repository.status().status, 'active');
});

test('no caller can change what later reads see by mutating anything a public method returned', () => {
  const { storage, repository } = seeded();
  const before = { plans: storage.getItem(PLANS_KEY), auth: storage.getItem(AUTH_KEY), one: JSON.stringify(repository.read('2026-11-02')), all: JSON.stringify(repository.listAllRaw()), facts: JSON.stringify(repository.listAllActivationsRaw()), activation: JSON.stringify(repository.activation()), status: JSON.stringify(repository.status()) };
  const one = repository.read('2026-11-02');
  one.items[0].task = 'MUTATED'; one.items.push({ id: 'z' }); delete one.timezone; one.extra = 1;
  const all = repository.listAllRaw();
  all['cal1:2026-11-03'].items[0].when = '01:00'; delete all['cal1:2026-11-02']; all['cal1:2026-12-01'] = {};
  const facts = repository.listAllActivationsRaw();
  facts[0].timezone = 'UTC'; facts.push({});
  const activation = repository.activation();
  activation.activationDate = '1999-01-01';
  const status = repository.status();
  status.activation.id = 'other';
  assert.equal(JSON.stringify(repository.read('2026-11-02')), before.one);
  assert.equal(JSON.stringify(repository.listAllRaw()), before.all);
  assert.equal(JSON.stringify(repository.listAllActivationsRaw()), before.facts);
  assert.equal(JSON.stringify(repository.activation()), before.activation);
  assert.equal(JSON.stringify(repository.status()), before.status);
  assert.equal(storage.getItem(PLANS_KEY), before.plans);
  assert.equal(storage.getItem(AUTH_KEY), before.auth);
});

test('write paths still return mutable records, and mutating them never reaches the remembered envelope', () => {
  const { repository } = seeded();
  repository.read('2026-11-02'); // remember the envelope first
  const written = repository.write('2026-11-02', [{ id: 'a', task: 'Gym', when: '08:00' }], { updatedBy: 'phone', now: 3000 });
  assert.equal(Object.isFrozen(written.items[0]), false);
  written.items[0].task = 'MUTATED';
  assert.equal(repository.read('2026-11-02').items[0].task, 'Gym');
  const merged = repository.mergeRemote('cal1:2026-11-03', { items: [{ id: 'c', task: 'Write', when: '23:30', whenTz: MANILA, updatedAt: 9000 }], updatedAt: 9000 });
  assert.equal(merged.changed, true);
  assert.equal(Object.isFrozen(merged.record) || Object.isFrozen(merged.record.items), false);
  merged.record.items.push({ id: 'zz' });
  assert.deepEqual(repository.read('2026-11-03').items.map(item => item.id), ['c']);
});

test('a changed stored string is always re-read: own writes, another tab\'s write, a removed slot', () => {
  const { storage, repository } = seeded();
  assert.equal(repository.read('2026-11-02').items[0].task, 'Gym');
  repository.write('2026-11-02', [{ id: 'a', task: 'Swim', when: '07:00', durationMinutes: 60 }], { updatedBy: 'phone', now: 5000 });
  assert.equal(repository.read('2026-11-02').items[0].task, 'Swim');
  // Another tab writes the slot directly.
  const other = stored(storage, PLANS_KEY);
  other.plans['cal1:2026-11-02'].items[0].task = 'Run';
  other.plans['cal1:2026-11-05'] = { items: [], updatedAt: 1, updatedBy: 'laptop' };
  storage.setItem(PLANS_KEY, JSON.stringify(other));
  assert.equal(repository.read('2026-11-02').items[0].task, 'Run');
  assert.deepEqual(Object.keys(repository.listAllRaw()).sort(), ['cal1:2026-11-02', 'cal1:2026-11-03', 'cal1:2026-11-05']);
  // Another tab adds an authority fact.
  const facts = stored(storage, AUTH_KEY);
  const earlier = { ...Object.values(facts.facts)[0], id: 'ca1-earlier', activatedAtMs: Date.UTC(2026, 9, 1, 4), activationDate: '2026-10-01' };
  facts.facts[earlier.id] = earlier;
  storage.setItem(AUTH_KEY, JSON.stringify(facts));
  assert.equal(repository.listAllActivationsRaw().length, 2);
  assert.equal(repository.activation().authorityActivationDate, '2026-10-01');
  // The slot removed: reads are empty, exactly as with nothing stored.
  storage.data.delete(PLANS_KEY);
  assert.equal(repository.read('2026-11-02'), null);
  assert.deepEqual(repository.listAllRaw(), {});
});

test('two accounts and two storages never share a remembered envelope', () => {
  const one = seeded(), two = seeded();
  two.repository.write('2026-11-02', [{ id: 'a', task: 'Other device', when: '07:00' }], { updatedBy: 'laptop', now: 7000 });
  assert.equal(one.repository.read('2026-11-02').items[0].task, 'Gym');
  assert.equal(two.repository.read('2026-11-02').items[0].task, 'Other device');
  assert.equal(one.repository.read('2026-11-02').items[0].task, 'Gym');
  let room = ROOM;
  const shared = createCalendarPlanRepository({ storage: one.storage, getOwner: () => room, getTimezone: () => MANILA });
  assert.equal(shared.read('2026-11-02').items[0].task, 'Gym');
  room = 'uid_B';
  assert.equal(shared.read('2026-11-02'), null);
  room = null;
  assert.equal(shared.read('2026-11-02'), null);
});

test('malformed or invalid storage throws exactly as before, on every call, and recovers when the string is fixed', () => {
  const { storage, repository } = seeded();
  const good = storage.getItem(PLANS_KEY);
  repository.read('2026-11-02');
  const cases = [
    ['{not json', `Calendar plan storage key ${PLANS_KEY} contains malformed JSON.`],
    [JSON.stringify({ schemaVersion: 2, plans: {} }), 'Calendar plan storage has an unsupported format or schema version.'],
    [JSON.stringify({ schemaVersion: 1, plans: [] }), 'Calendar plan storage has an unsupported format or schema version.'],
    [JSON.stringify({ schemaVersion: 1, plans: { '2026-11-02': {} } }), 'Calendar plan storage has an invalid plan id key: 2026-11-02'],
  ];
  for (const [raw, message] of cases) {
    storage.setItem(PLANS_KEY, raw);
    for (let i = 0; i < 3; i++) {
      assert.throws(() => repository.read('2026-11-02'), { message });
      assert.throws(() => repository.listAllRaw(), { message });
    }
  }
  storage.setItem(PLANS_KEY, good);
  assert.equal(repository.read('2026-11-02').items[0].task, 'Gym');

  const goodAuth = storage.getItem(AUTH_KEY);
  const broken = stored(storage, AUTH_KEY);
  Object.values(broken.facts)[0].activationDate = '2026-01-01'; // disagrees with its own instant
  for (const raw of ['{x', JSON.stringify(broken), JSON.stringify({ schemaVersion: 1, facts: [] })]) {
    storage.setItem(AUTH_KEY, raw);
    for (let i = 0; i < 3; i++) {
      assert.throws(() => repository.listAllActivationsRaw(), /Calendar authority storage/);
      assert.equal(repository.activation(), null);
      assert.equal(repository.status().status, 'invalid');
    }
  }
  storage.setItem(AUTH_KEY, goodAuth);
  assert.equal(repository.status().status, 'active');
});

// TASK-064 review must-fix 1: reads must equal a fresh JSON.parse of the same raw bytes for EVERY value the JSON
// parser accepts — a deep nesting the old path read fine, -0, and 1e400 (parsed as Infinity) — through every
// public read, on the first (memo-filling) call and on later (memo-hit) calls, with and without structuredClone.
function deepNest(depth) { let v = 'leaf'; for (let i = 0; i < depth; i++) v = [v]; return v; }
function withRawPlans(mutate) {
  const { storage, repository } = seeded();
  const raw = storage.getItem(PLANS_KEY);
  const env = JSON.parse(raw);
  mutate(env.plans['cal1:2026-11-02'].items);
  let text = JSON.stringify(env);
  text = text.replace('"__NEGZERO__"', '-0').replace('"__HUGE__"', '1e400');
  storage.setItem(PLANS_KEY, text);
  return { storage, repository, text };
}
const sameAsFreshParse = (actual, expected) => assert.ok(Object.is(JSON.stringify(actual), JSON.stringify(expected)) && deepIs(actual, expected));
function deepIs(a, b) {
  const stack = [[a, b]];
  while (stack.length) {
    const [x, y] = stack.pop();
    if (typeof x !== 'object' || x === null || typeof y !== 'object' || y === null) { if (!Object.is(x, y)) return false; continue; }
    if (Array.isArray(x) !== Array.isArray(y)) return false;
    const kx = Object.keys(x), ky = Object.keys(y);
    if (kx.length !== ky.length || kx.some((k, i) => k !== ky[i])) return false;
    for (const k of kx) stack.push([x[k], y[k]]);
  }
  return true;
}

for (const withStructuredClone of [true, false]) {
  test(`edge values read identically to a fresh parse (structuredClone ${withStructuredClone ? 'available' : 'unavailable'})`, () => {
    const saved = globalThis.structuredClone;
    if (!withStructuredClone) globalThis.structuredClone = undefined;
    try {
      const { storage, repository, text } = withRawPlans(items => { items[0].extra = { neg: '__NEGZERO__', huge: '__HUGE__' }; items[1].deep = deepNest(1500); });
      assert.ok(text.includes('-0') && text.includes('1e400'));
      for (let call = 0; call < 3; call++) {
        const fresh = JSON.parse(storage.getItem(PLANS_KEY));
        const one = repository.read('2026-11-02');
        sameAsFreshParse(one, fresh.plans['cal1:2026-11-02']);
        assert.ok(Object.is(one.items[0].extra.neg, -0));
        assert.equal(one.items[0].extra.huge, Infinity);
        sameAsFreshParse(repository.listAllRaw(), fresh.plans);
        assert.equal(Object.isFrozen(one), false);
      }
    } finally { globalThis.structuredClone = saved; }
  });
}

test('a structuredClone refusal falls back to a lossless re-parse of the same bytes, on every call', () => {
  const saved = globalThis.structuredClone;
  globalThis.structuredClone = () => { throw new RangeError('Maximum call stack size exceeded'); };
  try {
    const { storage, repository } = withRawPlans(items => { items[1].deep = deepNest(3000); items[0].extra = { neg: '__NEGZERO__' }; });
    for (let call = 0; call < 3; call++) {
      const fresh = JSON.parse(storage.getItem(PLANS_KEY));
      sameAsFreshParse(repository.read('2026-11-02'), fresh.plans['cal1:2026-11-02']);
      sameAsFreshParse(repository.listAllRaw(), fresh.plans);
      sameAsFreshParse(repository.listAllActivationsRaw(), Object.values(fresh.facts || JSON.parse(storage.getItem(AUTH_KEY)).facts));
      assert.equal(repository.status().status, 'active');
    }
  } finally { globalThis.structuredClone = saved; }
});

// Expected statuses verified against c0f1b76 (the pre-TASK-064 repository) on the same stored bytes:
// a deep extra field on the ENVELOPE is ignored (active); one on a FACT fails fact validation (invalid).
for (const [where, expected] of [['envelope', 'active'], ['fact', 'invalid']]) {
  test(`an authority slot with a deeply nested extra field on the ${where} keeps its baseline status (${expected}) on every call`, () => {
    const { storage, repository } = seeded();
    const env = JSON.parse(storage.getItem(AUTH_KEY));
    if (where === 'envelope') env.extra = deepNest(1500); else env.facts[Object.keys(env.facts)[0]].extra = deepNest(1500);
    storage.setItem(AUTH_KEY, JSON.stringify(env));
    for (let call = 0; call < 3; call++) {
      assert.equal(repository.status().status, expected);
      if (expected === 'active') sameAsFreshParse(repository.listAllActivationsRaw(), Object.values(JSON.parse(storage.getItem(AUTH_KEY)).facts));
    }
  });
}
