// node --test week-names.test.js
//
// TASK-113 — one Monday-to-Sunday week has one name, the ISO one. The old getWeekKey took the year from the
// calendar date, so the week around New Year had two names. Loads the real storage.js / focus-wallet.js.

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = file => readFileSync(new URL(file, import.meta.url), 'utf8');

function loadStorage(timezone = 'UTC', now = null) {
  const RealDate = Date;
  const sandbox = {
    settings: { timezone }, entries: [], weeklyReviews: {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {}, clear() {} },
    Date: now == null ? Date : class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
  };
  vm.createContext(sandbox);
  vm.runInContext(source('./storage.js'), sandbox);
  vm.runInContext(source('./index.html').match(/^function _dateKeyPlusDays\([\s\S]*?^}/m)[0], sandbox);
  return sandbox;
}
const noon = dateKey => new Date(`${dateKey}T12:00:00Z`);
const plain = value => JSON.parse(JSON.stringify(value));

/** The function live on main 9b61183, kept as the source of the old names. */
function oldWeekKey(d) {
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  start.setUTCDate(4 - ((start.getUTCDay() + 6) % 7));
  return `${d.getUTCFullYear()}-W${String(Math.floor((d - start) / 604800000) + 1).padStart(2, '0')}`;
}
/** ISO 8601 by its definition, written differently from the app: count Mondays from the week that holds Jan 4. */
function* isoDays(fromYear, toYear) {
  let t = Date.UTC(fromYear, 0, 4, 12); t -= ((new Date(t).getUTCDay() + 6) % 7) * 864e5;
  for (let year = fromYear; year <= toYear; year++) {
    let next = Date.UTC(year + 1, 0, 4, 12); next -= ((new Date(next).getUTCDay() + 6) % 7) * 864e5;
    for (let week = 1; t < next; week++) for (let day = 0; day < 7; day++, t += 864e5) yield [new Date(t), `${year}-W${String(week).padStart(2, '0')}`];
  }
}

test('every day from 2019 to 2041 has the ISO week name, and only the days around New Year changed', () => {
  const { getWeekKey } = loadStorage();
  let days = 0, changed = 0;
  for (const [d, iso] of isoDays(2019, 2041)) {
    days++;
    assert.equal(getWeekKey(d), iso, d.toISOString());
    if (oldWeekKey(d) !== iso) { changed++; assert.match(oldWeekKey(d), /-W(00|53)$/, `${d.toISOString()} had another kind of old name`); }
  }
  assert.ok(days > 8300 && changed > 20, `${days} days, ${changed} renamed`);
});

test('"this week" and "next week" on the reported dates', () => {
  const at = (iso, offset) => loadStorage('Asia/Manila', Date.parse(iso)).weekKeyOffsetFromToday(offset);
  const next = { 24: '2026-W53', 25: '2026-W53', 27: '2026-W53' };
  for (const [day, key] of Object.entries(next)) assert.equal(at(`2026-12-${day}T20:00:00+08:00`, 1), key, `next week on Dec ${day}`);
  for (const day of ['2026-12-28', '2026-12-31', '2027-01-01', '2027-01-03']) assert.equal(at(`${day}T00:30:00+08:00`, 0), '2026-W53', day);
  assert.equal(at('2027-01-04T00:30:00+08:00', 0), '2027-W01');
  assert.equal(at('2027-01-04T00:30:00+08:00', -1), '2026-W53');
  assert.equal(at('2026-01-02T12:00:00+08:00', 0), '2026-W01');
  assert.equal(at('2025-12-30T12:00:00+08:00', 0), '2026-W01');
});

test('the week follows the account timezone from UTC-12 to UTC+14', () => {
  for (const tz of ['Etc/GMT+12', 'America/Phoenix', 'UTC', 'Asia/Kolkata', 'Pacific/Auckland', 'Pacific/Kiritimati']) {
    const s = loadStorage(tz);
    for (const [day, key] of [['2026-12-27', '2026-W52'], ['2026-12-28', '2026-W53'], ['2027-01-03', '2026-W53'], ['2027-01-04', '2027-W01']]) {
      for (const time of ['00:00', '12:00', '23:59']) {
        s.entries.length = 0;
        s.entries.push({ id: 'e', ts: s.tzParseTime(day, time) });
        assert.equal(s.getEntriesForWeekKey(key).length, 1, `${tz} ${day} ${time}`);
      }
    }
  }
});

test('an old name reads as the week it was written in; every other name reads as itself', () => {
  const { canonicalWeekKey } = loadStorage();
  for (const [d, iso] of isoDays(2019, 2041)) {
    assert.equal(canonicalWeekKey(oldWeekKey(d)), iso, `${oldWeekKey(d)} written on ${d.toISOString()}`);
    assert.equal(canonicalWeekKey(iso), iso);
  }
  for (const other of ['', 'x', '2026-W54', '2026-W99', '__proto__']) assert.equal(canonicalWeekKey(other), other);
});

test('one week, two names: the right name is in effect, the other text is kept as another version, nothing is changed', () => {
  const s = loadStorage();
  const p = (p1, savedAt) => ({ p1, p2: '', p3: '', deepgoal: '', avoid: '', savedAt });
  const versions = (records, part, week = '2026-W53') => {
    s.weeklyReviews = records;
    const before = JSON.stringify(records), got = plain(s.weeklyVersions(week, part)).map(v => v.p1 ?? v.overall);
    assert.equal(JSON.stringify(records), before, 'reading changed a stored record');
    return got;
  };
  assert.deepEqual(versions({ '2027-W00': { plan: p('old', 9) } }, 'plan'), ['old']);
  assert.deepEqual(versions({ '2027-W00': { plan: p('old', 9) }, '2026-W53': { plan: p('right', 1) } }, 'plan'), ['right', 'old']);
  assert.deepEqual(versions({ '2027-W00': { plan: p('same', 9) }, '2026-W53': { plan: p('same ', 1) } }, 'plan'), ['same ']);
  assert.deepEqual(versions({ '2027-W00': { plan: p('old', 1) }, '2026-W53': { plan: p('', 9) } }, 'plan'), ['old'], 'an empty copy hides nothing');
  assert.deepEqual(versions({ '2027-W00': { plan: p('', 9) }, '2026-W53': { plan: p('', 1) } }, 'plan'), ['']);
  assert.deepEqual(versions({ '2027-W00': { plan: p('old plan', 9) }, '2026-W53': { overall: 'right review', savedAt: 1 } }, 'plan'), ['old plan']);
  assert.deepEqual(versions({ '2025-W53': { overall: 'Dec 30', savedAt: 1 }, '2026-W01': { overall: 'Jan 2', savedAt: 2 } }, 'review', '2026-W01'), ['Jan 2', 'Dec 30']);
  assert.deepEqual(versions({}, 'plan'), []);
});

test('sync keeps the newest review and the newest plan of a week, each on its own', () => {
  const { mergeWeeklyRecord } = loadStorage();
  const merge = (a, b) => plain(mergeWeeklyRecord(a, b));
  const review = (overall, t) => ({ overall, savedAt: t, _savedAt: t }), plan = (p1, t) => ({ plan: { p1, savedAt: t } });
  // An old version wrote its review with the plan it still remembered: the newer plan here stays.
  const both = merge({ ...review('mine', 1), ...plan('edited', 5) }, { ...review('theirs', 7), ...plan('first', 2) });
  assert.equal(both.overall, 'theirs'); assert.equal(both.plan.p1, 'edited');
  // The plan save of the old version sets no _savedAt; its plan still arrives.
  assert.equal(merge(plan('first', 1), plan('second', 2)).plan.p1, 'second');
  // A record without a review never removes the one here.
  assert.equal(merge(review('mine', 1), { ...plan('p', 9), _savedAt: 9 }).overall, 'mine');
  assert.equal(merge(undefined, review('theirs', 1)).overall, 'theirs');
  const local = { ...review('mine', 5), ...plan('p', 5) };
  assert.equal(mergeWeeklyRecord(local, { ...review('older', 1), ...plan('older', 1) }), local, 'nothing newer: the same record');
  assert.equal(merge(review('mine', 5), { plan: { p1: 'no save time' } }).plan.p1, 'no save time', 'a plan without a save time still arrives where there is none');
});

// TASK-130 must change nothing while every clock is right. The two rules as they were before it (c1e86d9b):
function mergeBefore({ weeklyPartTime }, local, remote) {
  if (!local || !remote) return local || remote;
  const [newReview, newPlan] = ['review', 'plan'].map(part => weeklyPartTime(remote, part) > weeklyPartTime(local, part));
  if (!newReview && !newPlan) return local;
  const merged = { ...(newReview ? remote : local), _savedAt: Math.max(local._savedAt || 0, remote._savedAt || 0) };
  delete merged.plan;
  const plan = newPlan ? remote.plan : local.plan;
  return plan ? { ...merged, plan } : merged;
}
test('right clocks: save times and merges are exactly those of before; only equal real times differ, and there the server wins', () => {
  const NOW = Date.parse('2026-12-24T12:00:00Z'), box = loadStorage('UTC', NOW), { mergeWeeklyRecord } = box;
  vm.runInContext(source('./index.html').match(/^function weeklySaveTime\([\s\S]*?^}/m)[0], box);
  const record = (text, r, p) => ({ ...(r != null && { overall: text, savedAt: r, _savedAt: Math.max(r, p ?? 0) }), ...(p != null && { plan: { p1: text, ...(p && { savedAt: p }) } }) });
  const times = [null, 0, 1000, NOW - 5000, NOW - 1];
  let ties = 0;
  for (const lr of times) for (const lp of times) for (const rr of times) for (const rp of times) {
    const local = record('here', lr, lp), remote = record('server', rr, rp);
    const got = plain(mergeWeeklyRecord(plain(local), plain(remote))), before = plain(mergeBefore(box, plain(local), plain(remote)));
    const [tieReview, tiePlan] = ['review', 'plan'].map(part => { const t = box.weeklyPartTime(local, part); return t > 1 && t === box.weeklyPartTime(remote, part); });
    if (tieReview || tiePlan) {
      ties++;
      if (tieReview) assert.equal(got.overall, 'server');
      if (tiePlan) assert.equal(got.plan.p1, 'server');
    } else assert.deepEqual(got, before);
    vm.runInContext(`weeklyReviews = ${JSON.stringify({ w: local })}; weeklyOnServer = ${JSON.stringify({ w: remote })};`, box);
    for (const part of ['review', 'plan']) assert.equal(box.weeklySaveTime('w', part), NOW, 'this device\'s own time');
  }
  assert.ok(ties > 0);
  const same = record('same', 1000, 1000);
  assert.equal(mergeWeeklyRecord(same, plain(same)), same, 'the same text at the same time: nothing to take');
});

test('focus wallet: a redemption stored under an old name counts once, in its own week, and is not rewritten', () => {
  const g = {}; vm.createContext(g); g.globalThis = g; vm.runInContext(source('./focus-wallet.js'), g);
  for (const [d, iso] of isoDays(2019, 2041)) assert.equal(g.getFocusWalletWeekKey(d), iso, d.toISOString());
  const redemption = { id: 'r', weekKey: '2027-W00', points: 10, label: 'Movie' };
  const wallet = week => plain(g.computeFocusWallet([], [redemption], {}, week));
  assert.deepEqual([wallet('2026-W53').redeemed, wallet('2026-W53').carriedDebt], [10, 0]);
  assert.deepEqual([wallet('2027-W01').redeemed, wallet('2027-W01').carriedDebt], [0, -10]);
  assert.deepEqual([wallet('2026-W52').redeemed, wallet('2026-W52').carriedDebt], [0, 0]);
  assert.equal(redemption.weekKey, '2027-W00');
  const entry = { id: 'e', weekKey: '2025-W53', ts: Date.parse('2025-12-30T12:00:00Z'), blockIntervalMin: 60, energy: 'deep', energySource: 'manual' };
  assert.ok(g.computeFocusWallet([entry], [], {}, '2026-W01').earned > 0);
});
