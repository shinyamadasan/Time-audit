import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanByDeadlineRepository, PLAN_BY_DEADLINE_SCHEMA_VERSION, scopedCacheKeyForRoom } from './plan-by-deadline-repository.js';
import { deadlineInstantForCalendarDate } from './plan-by-deadline-model.js';

const MANILA = 'Asia/Manila';
const memory = () => { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) }; };
let seq = 0;
const seqIds = () => `id-${++seq}`;

function repo(overrides = {}) {
  return createPlanByDeadlineRepository({ storage: memory(), idGenerator: seqIds, ...overrides });
}

// ── absence: unconfigured, not a guessed default ────────────────────────

test('deadlineStatus() reports unconfigured for a never-touched account; readDeadlines() returns [] and never writes', () => {
  const storage = memory();
  const r = createPlanByDeadlineRepository({ storage, idGenerator: seqIds });
  assert.deepEqual(r.deadlineStatus(), { status: 'unconfigured' });
  assert.deepEqual(r.readDeadlines(), []);
  assert.equal(storage.getItem(r.key), null); // read never persists
  assert.deepEqual(r.deadlineStatus(), { status: 'unconfigured' });
});

// ── propose / activation persisted correctly ─────────────────────────────

test('proposeDeadline() on an unconfigured account persists the first-ever revision alone (no anchor)', () => {
  const r = repo();
  const nowMs = Date.parse('2026-09-27T00:00:00Z'); // 08:00 Manila
  const { revision, revisions } = r.proposeDeadline({ deadlineTime: '10:00', timezone: MANILA }, nowMs);
  assert.equal(revisions.length, 1);
  assert.equal(revision.deadlineTime, '10:00');
  assert.equal(revision.effectiveFromInstant, Date.parse('2026-09-27T02:00:00Z')); // 10:00 Manila same day
  const status = r.deadlineStatus();
  assert.equal(status.status, 'configured');
  assert.equal(status.revisions.length, 1);
});

test('proposeDeadline() appends without touching prior revisions', () => {
  const r = repo();
  const first = r.proposeDeadline({ deadlineTime: '10:00', timezone: MANILA }, Date.parse('2026-09-27T00:00:00Z'));
  const second = r.proposeDeadline({ deadlineTime: '07:00', timezone: MANILA }, Date.parse('2026-09-28T00:00:00Z'));
  assert.equal(second.revisions.length, 2);
  const preserved = second.revisions.find(rv => rv.id === first.revision.id);
  assert.deepEqual(preserved, first.revision);
});

test('proposeDeadline() requires an active account', () => {
  const r = createPlanByDeadlineRepository({ storage: memory(), idGenerator: seqIds, getOwner: () => null });
  assert.throws(() => r.proposeDeadline({ deadlineTime: '08:00', timezone: MANILA }, Date.now()), /No account is active/);
});

// ── account/room scoping ──────────────────────────────────────────────────

test('deadline cache is room-scoped: A and B never see each other\'s deadline', () => {
  const storage = memory();
  let currentRoom = 'room-A';
  const r = createPlanByDeadlineRepository({ storage, idGenerator: seqIds, getOwner: () => currentRoom });
  r.proposeDeadline({ deadlineTime: '08:00', timezone: MANILA }, Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(r.deadlineStatus().status, 'configured');

  currentRoom = 'room-B';
  assert.deepEqual(r.deadlineStatus(), { status: 'unconfigured' }); // B has nothing

  currentRoom = 'room-A';
  assert.equal(r.deadlineStatus().status, 'configured'); // A's data is untouched
  assert.equal(storage.getItem(scopedCacheKeyForRoom('room-A', r.key)) !== null, true);
  assert.equal(storage.getItem(scopedCacheKeyForRoom('room-B', r.key)), null);
});

// ── merge (remote sync) ────────────────────────────────────────────────────

test('mergeRemoteDeadlines: a remote id local does not have is adopted', () => {
  const r = repo();
  const remote = { id: 'remote-1', deadlineTime: '08:00', timezone: MANILA, effectiveFromInstant: 1000 };
  const result = r.mergeRemoteDeadlines({ 'remote-1': remote });
  assert.equal(result.changed, true);
  assert.deepEqual(r.readDeadlines(), [remote]);
});

test('mergeRemoteDeadlines: a genuine conflicting duplicate id is rejected, not silently overwritten', () => {
  const r = repo();
  r.proposeDeadline({ deadlineTime: '08:00', timezone: MANILA }, Date.parse('2026-01-01T00:00:00Z'));
  const localId = r.readDeadlines()[0].id;
  const conflicting = { id: localId, deadlineTime: '09:00', timezone: MANILA, effectiveFromInstant: 999999999 };
  const result = r.mergeRemoteDeadlines({ [localId]: conflicting });
  assert.equal(result.changed, false);
  assert.deepEqual(result.rejectedIds, [localId]);
});

test('mergeRemoteDeadlines: semantic duplicates converge on the canonical (lexicographically smaller) id', () => {
  const r = repo();
  r.proposeDeadline({ deadlineTime: '08:00', timezone: MANILA }, Date.parse('2026-01-01T00:00:00Z'));
  const localRevision = r.readDeadlines()[0];
  const remoteSemanticDup = { id: `aaa-${localRevision.id}`, deadlineTime: localRevision.deadlineTime, timezone: localRevision.timezone, effectiveFromInstant: localRevision.effectiveFromInstant };
  const result = r.mergeRemoteDeadlines({ [remoteSemanticDup.id]: remoteSemanticDup });
  const idsNow = r.readDeadlines().map(rv => rv.id);
  assert.equal(idsNow.length, 1);
  assert.equal(idsNow[0], [localRevision.id, remoteSemanticDup.id].sort()[0]);
});

// ── FIX FIRST §14/§15: equal-authority contradictory revisions ────────────

test('mergeRemoteDeadlines: an equal-authority CONTRADICTION (same effectiveFromInstant, different facts, different ids) is WRITTEN, not rejected — both facts preserved', () => {
  const r = repo();
  const local = { id: 'x', deadlineTime: '08:00', timezone: MANILA, effectiveFromInstant: 1000 };
  const remote = { id: 'y', deadlineTime: '09:00', timezone: MANILA, effectiveFromInstant: 1000 };
  // Seed local directly via a remote-merge (simplest way to seed an arbitrary raw revision in a test).
  r.mergeRemoteDeadlines({ x: local });
  const result = r.mergeRemoteDeadlines({ y: remote });
  assert.equal(result.changed, true);
  assert.ok(result.conflict, 'the merge result reports the conflict explicitly');
  const raw = r.listAllDeadlinesRaw();
  assert.equal(raw.length, 2);
  assert.ok(raw.some(rv => rv.id === 'x') && raw.some(rv => rv.id === 'y'), 'both contradicting facts are preserved in storage');
});

test('a stored equal-authority conflict is reported by deadlineConflict()/deadlineStatus(), and readDeadlines() safely excludes it rather than throwing', () => {
  const r = repo();
  r.mergeRemoteDeadlines({ x: { id: 'x', deadlineTime: '08:00', timezone: MANILA, effectiveFromInstant: 1000 } });
  r.mergeRemoteDeadlines({ y: { id: 'y', deadlineTime: '09:00', timezone: MANILA, effectiveFromInstant: 1000 } });
  assert.equal(r.deadlineConflict().length, 1);
  assert.equal(r.deadlineStatus().status, 'conflict');
  assert.doesNotThrow(() => r.readDeadlines());
  assert.deepEqual(r.readDeadlines(), []); // the only revisions on record are the conflicting pair — safely unconfigured, never a crash or a guessed winner
});

test('reversed arrival order (y merged before x) converges on the IDENTICAL stored conflict state', () => {
  const rForward = repo();
  rForward.mergeRemoteDeadlines({ x: { id: 'x', deadlineTime: '08:00', timezone: MANILA, effectiveFromInstant: 1000 } });
  rForward.mergeRemoteDeadlines({ y: { id: 'y', deadlineTime: '09:00', timezone: MANILA, effectiveFromInstant: 1000 } });

  const rReversed = repo();
  rReversed.mergeRemoteDeadlines({ y: { id: 'y', deadlineTime: '09:00', timezone: MANILA, effectiveFromInstant: 1000 } });
  rReversed.mergeRemoteDeadlines({ x: { id: 'x', deadlineTime: '08:00', timezone: MANILA, effectiveFromInstant: 1000 } });

  const sortById = list => [...list].sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(sortById(rForward.listAllDeadlinesRaw()), sortById(rReversed.listAllDeadlinesRaw()));
  assert.equal(rForward.deadlineStatus().status, 'conflict');
  assert.equal(rReversed.deadlineStatus().status, 'conflict');
});

test('the owner resolves a conflict by proposing a new revision — proposeDeadline works despite the stored conflict, and the old conflict is preserved (not deleted)', () => {
  const r = repo();
  r.mergeRemoteDeadlines({ x: { id: 'x', deadlineTime: '08:00', timezone: MANILA, effectiveFromInstant: 1000 } });
  r.mergeRemoteDeadlines({ y: { id: 'y', deadlineTime: '09:00', timezone: MANILA, effectiveFromInstant: 1000 } });
  assert.equal(r.deadlineStatus().status, 'conflict');

  const { revision } = r.proposeDeadline({ deadlineTime: '07:00', timezone: MANILA }, Date.parse('2026-09-27T00:00:00Z'));
  assert.ok(revision.effectiveFromInstant > 1000);
  assert.equal(r.deadlineStatus().status, 'configured'); // resolved going forward
  assert.deepEqual(r.readDeadlines().map(rv => rv.id), [revision.id]); // only the new, clean revision is usable
  assert.equal(r.deadlineConflict().length, 0); // no longer ACTIVE...
  const raw = r.listAllDeadlinesRaw();
  assert.ok(raw.some(rv => rv.id === 'x') && raw.some(rv => rv.id === 'y'), '...but the old conflict is still preserved as raw history, never deleted');
});

// ── intentional off-day ────────────────────────────────────────────────────

test('declareOffDay() creates a record; readOffDay() reflects it; second declare is idempotent', () => {
  const r = repo();
  const rec1 = r.declareOffDay('2026-09-27', 1000);
  assert.deepEqual(rec1, { dateKey: '2026-09-27', declaredAtMs: 1000, revokedAtMs: null });
  const rec2 = r.declareOffDay('2026-09-27', 2000); // already declared -> no-op, keeps original timestamp
  assert.deepEqual(rec2, rec1);
  assert.deepEqual(r.readOffDay('2026-09-27'), rec1);
});

test('revokeOffDay() is reversible before the deadline (§11) and idempotent once revoked', () => {
  const r = repo();
  r.declareOffDay('2026-09-27', 1000);
  const revoked = r.revokeOffDay('2026-09-27', 5000);
  assert.equal(revoked.revokedAtMs, 5000);
  const revokedAgain = r.revokeOffDay('2026-09-27', 9999); // already revoked -> unchanged
  assert.equal(revokedAgain.revokedAtMs, 5000);
});

test('revokeOffDay() on a date with no declaration returns null and writes nothing', () => {
  const r = repo();
  assert.equal(r.revokeOffDay('2026-09-27', 1000), null);
  assert.equal(r.readOffDay('2026-09-27'), null);
});

test('off-day cache is room-scoped, same as the deadline cache', () => {
  const storage = memory();
  let currentRoom = 'room-A';
  const r = createPlanByDeadlineRepository({ storage, idGenerator: seqIds, getOwner: () => currentRoom });
  r.declareOffDay('2026-09-27', 1000);
  currentRoom = 'room-B';
  assert.equal(r.readOffDay('2026-09-27'), null);
  currentRoom = 'room-A';
  assert.ok(r.readOffDay('2026-09-27'));
});

test('mergeRemoteOffDays: earliest declaredAtMs wins; a revoke on either side sticks (never un-merged)', () => {
  const r = repo();
  r.declareOffDay('2026-09-27', 5000);
  const remoteEarlierButRevoked = { dateKey: '2026-09-27', declaredAtMs: 1000, revokedAtMs: 2000 };
  const result = r.mergeRemoteOffDays({ '2026-09-27': remoteEarlierButRevoked });
  assert.equal(result.changed, true);
  const merged = r.readOffDay('2026-09-27');
  assert.equal(merged.declaredAtMs, 1000); // earliest wins
  assert.equal(merged.revokedAtMs, 2000); // remote's revoke sticks even though local had none
});

test('mergeRemoteOffDays: a malformed remote record is rejected, never adopted', () => {
  const r = repo();
  const result = r.mergeRemoteOffDays({ '2026-09-27': { dateKey: 'wrong-key', declaredAtMs: 1000 } });
  assert.equal(result.changed, false);
  assert.deepEqual(result.rejectedDateKeys, ['2026-09-27']);
});

// ── invalid persisted data is never silently reinterpreted (§18) ──────────

test('a malformed persisted deadline envelope reports invalid, not unconfigured', () => {
  const storage = memory();
  storage.setItem(scopedCacheKeyForRoom('room-A', 'ta3-plan-by-deadline-revisions-v1'), 'not json');
  const r = createPlanByDeadlineRepository({ storage, idGenerator: seqIds, getOwner: () => 'room-A' });
  const status = r.deadlineStatus();
  assert.equal(status.status, 'invalid');
  assert.throws(() => r.readDeadlines(), /malformed JSON/);
});

// ── TASK-114: the choice saved last wins, on both devices ─────────────────

const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+08:00`);
const TEN = '2026-12-10', LATER_DAYS = ['2026-12-11', '2026-12-12'];
const save = (device, time, date, hhmm) => device.proposeDeadline({ deadlineTime: time, timezone: MANILA }, at(date, hhmm));
const rawById = device => Object.fromEntries(device.listAllDeadlinesRaw().map(revision => [revision.id, revision]));
/** Both devices send what they have, the server keeps all of it, and both read it. */
function syncBoth(a, b, reverse = false) {
  const server = { ...rawById(a), ...rawById(b) };
  const sent = reverse ? Object.fromEntries(Object.entries(server).reverse()) : server;
  for (const device of reverse ? [b, a] : [a, b]) device.mergeRemoteDeadlines(sent);
  return server;
}
const cutoff = (device, date) => { const ms = deadlineInstantForCalendarDate(date, device.readDeadlines()); return ms === null ? null : new Date(ms + 8 * 3600e3).toISOString().slice(11, 16); };
const shown = device => device.readDeadlines().at(-1).deadlineTime; // what Settings has in the field

test('TASK-114: two choices saved on two devices that did not know of each other: the later one wins on both', () => {
  for (const reverse of [false, true]) {
    const a = repo(), b = repo();
    save(a, '20:00', TEN, '05:00');
    save(b, '07:00', TEN, '06:00');
    syncBoth(a, b, reverse);
    for (const device of [a, b]) {
      assert.deepEqual([TEN, ...LATER_DAYS].map(date => cutoff(device, date)), ['07:00', '07:00', '07:00']);
      assert.equal(shown(device), '07:00');
      assert.equal(device.deadlineStatus().status, 'configured');
    }
    assert.equal(a.listAllDeadlinesRaw().length, 2, 'the choice that lost is kept');
  }
});

test('TASK-114: the same with the later time saved last, and with a choice both devices already had', () => {
  for (const [first, second] of [['07:00', '20:00'], ['06:30', '07:00'], ['07:00', '06:30'], ['07:00', '07:00']]) for (const reverse of [false, true]) {
    const a = repo(), b = repo();
    save(a, '21:00', TEN, '04:00');
    syncBoth(a, b);
    save(a, first, TEN, '05:00');
    save(b, second, TEN, '06:00');
    syncBoth(a, b, reverse);
    for (const device of [a, b]) {
      assert.deepEqual(LATER_DAYS.map(date => cutoff(device, date)), [second, second], `${first} then ${second}`);
      assert.equal(shown(device), second);
      assert.deepEqual(device.deadlineConflict(), [], 'no made-up conflict');
    }
    assert.deepEqual(a.readDeadlines().map(revision => revision.id), b.readDeadlines().map(revision => revision.id));
  }
});

test('TASK-114: the same time saved on both devices, with another choice between: the last one still counts as last', () => {
  const a = repo(), b = repo();
  save(a, '07:00', TEN, '05:00'); save(a, '20:00', TEN, '05:30');
  save(b, '07:00', TEN, '06:00');
  syncBoth(a, b);
  for (const device of [a, b]) assert.deepEqual(LATER_DAYS.map(date => cutoff(device, date)), ['07:00', '07:00']);
});

test('TASK-114: choices stored by the version before this one keep their meaning, and a new choice wins over a waiting one', () => {
  const device = repo();
  const old = [['x', '20:00'], ['y', '07:00']].map(([id, time]) => [id, { id, deadlineTime: time, timezone: MANILA, effectiveFromInstant: at(TEN, time) }]);
  device.mergeRemoteDeadlines(Object.fromEntries(old));
  assert.deepEqual([TEN, ...LATER_DAYS].map(date => cutoff(device, date)), ['07:00', '20:00', '20:00'], 'when they were saved is not known: nothing is judged again');
  save(device, '06:30', TEN, '06:00');
  assert.deepEqual([TEN, ...LATER_DAYS].map(date => cutoff(device, date)), ['06:30', '06:30', '06:30']);
  for (const [id, revision] of old) assert.deepEqual(rawById(device)[id], revision, 'nothing stored is rewritten');
});

test('TASK-114: a new choice also ends a conflict that has not started yet', () => {
  for (const [time, dates] of [['07:00', [TEN, ...LATER_DAYS]], ['20:00', LATER_DAYS], ['22:00', LATER_DAYS]]) {
    const device = repo();
    device.mergeRemoteDeadlines({
      x: { id: 'x', deadlineTime: '20:00', timezone: MANILA, effectiveFromInstant: at(TEN, '20:00') },
      y: { id: 'y', deadlineTime: '21:00', timezone: 'Asia/Tokyo', effectiveFromInstant: at(TEN, '20:00') },
    });
    assert.equal(device.deadlineStatus().status, 'conflict');
    save(device, time, TEN, '06:00');
    assert.equal(device.deadlineStatus().status, 'configured');
    assert.deepEqual(dates.map(date => cutoff(device, date)), dates.map(() => time));
  }
});

test('TASK-114: 05:00, then 20:00, then 05:00 again in one evening: the next day has its deadline', () => {
  const device = repo();
  save(device, '08:00', '2026-12-01', '07:00');
  save(device, '05:00', TEN, '18:30'); save(device, '20:00', TEN, '18:31'); save(device, '05:00', TEN, '18:32');
  assert.deepEqual([TEN, ...LATER_DAYS].map(date => cutoff(device, date)), ['08:00', '05:00', '05:00']);
});

test('TASK-114: changed and changed back on two connected devices: the last choice counts on both, and a corrected mistake on neither', () => {
  for (const [first, second, third, expected] of [['05:00', '20:00', '05:00', '05:00'], ['05:00', '08:00', '08:00', '08:00'], ['20:00', '05:00', '20:00', '20:00']]) for (const hour of ['18', '20']) for (const reverse of [false, true]) {
    const a = repo(), b = repo();
    save(a, '08:00', '2026-12-01', '07:00'); syncBoth(a, b, reverse);
    save(a, first, TEN, `${hour}:30`); syncBoth(a, b, reverse);
    save(b, second, TEN, `${hour}:31`); syncBoth(a, b, reverse);
    save(a, third, TEN, `${hour}:32`); syncBoth(a, b, reverse);
    for (const device of [a, b]) {
      const next = expected === '20:00' && hour === '20' ? '08:00' : expected; // 20:00 saved after 20:00 starts tomorrow evening
      assert.deepEqual([TEN, ...LATER_DAYS].map(date => cutoff(device, date)), ['08:00', next, expected], `${first} ${second} ${third} from ${hour}:30`);
      assert.equal(shown(device), expected);
    }
  }
});

test('TASK-114: a device whose clock is days behind saves a time: no finished day is judged again', () => {
  const a = repo(), b = repo();
  save(a, '08:00', '2026-12-01', '05:00'); save(a, '10:00', '2026-12-15', '05:00'); save(a, '07:00', '2026-12-18', '05:00');
  syncBoth(a, b);
  const finished = ['2026-12-10', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
  const before = finished.map(date => cutoff(a, date));
  save(b, '09:00', '2026-12-13', '05:00'); // really December 23
  syncBoth(a, b);
  for (const device of [a, b]) {
    assert.deepEqual(finished.map(date => cutoff(device, date)), before);
    assert.deepEqual(['2026-12-24', '2026-12-25'].map(date => cutoff(device, date)), ['09:00', '09:00']);
  }
});

test('TASK-114: a choice made after hearing of another one counts as the later one, also when the other device\'s clock is ahead', () => {
  const a = repo(), b = repo();
  save(a, '20:00', TEN, '06:30'); // really 05:59
  syncBoth(a, b);
  save(b, '07:00', TEN, '06:00');
  syncBoth(a, b);
  for (const device of [a, b]) {
    assert.deepEqual([TEN, ...LATER_DAYS].map(date => cutoff(device, date)), ['07:00', '07:00', '07:00']);
    assert.equal(shown(device), '07:00');
  }
});

test('TASK-114: one save with a clock days ahead does not hold back a later save from a device that knows the server\'s time', () => {
  for (const reverse of [false, true]) {
    const a = repo(), b = repo(), days = [TEN, ...LATER_DAYS, '2026-12-19', '2026-12-25'];
    save(a, '08:00', '2026-12-01', '05:00'); syncBoth(a, b, reverse);
    save(a, '10:00', '2026-12-20', '05:00'); // really December 10
    syncBoth(a, b, reverse);
    b.proposeDeadline({ deadlineTime: '07:00', timezone: MANILA }, at(TEN, '21:00'), { sure: true });
    syncBoth(a, b, reverse);
    for (const device of [a, b]) {
      assert.deepEqual(days.map(date => cutoff(device, date)), ['08:00', '07:00', '07:00', '07:00', '07:00']);
      assert.equal(shown(device), '07:00');
    }
    // Saved again meanwhile, on the other device too: the last one still wins.
    a.proposeDeadline({ deadlineTime: '09:00', timezone: MANILA }, at('2026-12-12', '21:00'), { sure: true }); syncBoth(a, b, reverse);
    b.proposeDeadline({ deadlineTime: '06:00', timezone: MANILA }, at('2026-12-14', '21:00'), { sure: true }); syncBoth(a, b, reverse);
    for (const device of [a, b]) {
      assert.deepEqual(['2026-12-12', '2026-12-14', '2026-12-15', '2026-12-25'].map(date => cutoff(device, date)), ['07:00', '09:00', '06:00', '06:00']);
      assert.equal(shown(device), '06:00');
    }
  }
});

test('TASK-114: two saves with clocks days ahead, by different amounts: no old choice comes back in between', () => {
  const a = repo();
  save(a, '08:00', '2026-12-01', '05:00');
  save(a, '23:00', '2026-12-16', '20:30'); save(a, '12:00', '2026-12-16', '20:31'); // really December 6
  save(a, '20:00', '2026-12-19', '18:32'); // really December 9
  a.proposeDeadline({ deadlineTime: '05:00', timezone: MANILA }, at(TEN, '14:30'), { sure: true });
  assert.deepEqual([...LATER_DAYS, '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-24'].map(date => cutoff(a, date)), Array(8).fill('05:00'));
});

test('TASK-114: two saves in the same moment: the second one is the later one', () => {
  const a = repo(), b = repo();
  save(a, '08:00', '2026-12-01', '05:00');
  save(a, '05:00', TEN, '21:00'); syncBoth(a, b);
  save(b, '08:00', TEN, '21:00'); syncBoth(a, b);
  for (const device of [a, b]) assert.deepEqual([TEN, ...LATER_DAYS].map(date => cutoff(device, date)), ['08:00', '08:00', '08:00']);
});

test('TASK-114: the save times of choices that disagree are known too: a clock that is behind does not start a new one before them', () => {
  const device = repo(), savedAt = at('2026-12-18', '05:00').toString(36);
  save(device, '08:00', '2026-12-01', '05:00');
  const pair = [['x', '20:00'], ['y', '21:00']].map(([id, deadlineTime]) => ({ id: `${id}-s${savedAt}`, deadlineTime, timezone: MANILA, effectiveFromInstant: at('2026-12-18', '20:00') }));
  device.mergeRemoteDeadlines(Object.fromEntries(pair.map(revision => [revision.id, revision])));
  const { revision } = save(device, '07:00', '2026-12-13', '05:00');
  assert.ok(revision.effectiveFromInstant >= at('2026-12-18', '05:00'));
  assert.deepEqual(['2026-12-13', '2026-12-17'].map(date => cutoff(device, date)), ['08:00', '08:00']);
  assert.ok(parseInt(revision.id.split('-s').pop(), 36) > at('2026-12-18', '05:00'), 'and it counts as the later one');
});

test('TASK-114: Settings saves with the server\'s time when it is known, so a wrong clock on one device does not hold up the others', async () => {
  const kept = { window: globalThis.window, document: globalThis.document, serverTimeNow: globalThis.serverTimeNow };
  const saved = [];
  try {
    globalThis.window = { PlanByDeadlineSync: { repository: { proposeDeadline: (_candidate, nowMs, options) => saved.push([nowMs, options.sure]), readDeadlines: () => [], readOffDay: () => null }, pushAllDeadlines() {} } };
    const element = { querySelector: () => ({ value: '07:00' }), innerHTML: '' };
    globalThis.document = { getElementById: () => element };
    await import('./plan-by-deadline-ui.js');
    globalThis.window.PlanByDeadlineSync.serverTimeNow = () => 7654321; // heard on this connection
    globalThis.window.savePlanByDeadline();
    assert.deepEqual(saved.pop(), [7654321, true]);
    globalThis.window.PlanByDeadlineSync.serverTimeNow = () => null;
    globalThis.serverTimeNow = () => 1234567; // kept from an earlier time: used, but not sure
    globalThis.window.savePlanByDeadline();
    globalThis.serverTimeNow = () => null;
    const before = Date.now();
    globalThis.window.savePlanByDeadline();
    assert.deepEqual(saved[0], [1234567, false]);
    assert.ok(saved[1][0] >= before && saved[1][0] <= Date.now() && saved[1][1] === false, 'never heard: this device\'s clock');
  } finally {
    for (const [name, value] of Object.entries(kept)) if (value === undefined) delete globalThis[name]; else globalThis[name] = value;
  }
});

test('TASK-114: records keep the same four fields, so every version of the app can read them', () => {
  const device = repo();
  save(device, '20:00', TEN, '05:00'); save(device, '07:00', TEN, '06:00');
  for (const revision of device.listAllDeadlinesRaw()) {
    assert.deepEqual(Object.keys(revision).sort(), ['deadlineTime', 'effectiveFromInstant', 'id', 'timezone']);
    assert.match(revision.id, /^[\w-]{1,200}$/, 'a valid database key');
  }
});
