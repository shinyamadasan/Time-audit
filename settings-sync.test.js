// TASK-123 — the rules by which two copies of one account's settings become one (storage.js, DECISIONS #82).
// The functions run as they are in storage.js. The way over the real database is in tests/settings-sync.spec.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const storage = readFileSync(new URL('./storage.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const part = (from, to) => { const start = storage.indexOf(from), end = storage.indexOf(to, start); assert.ok(start >= 0 && end > start, from); return storage.slice(start, end); };
const M = vm.runInNewContext(`let clock = 0, _planningSync = null; const Date = { now: () => clock }, localStorage = { getItem: () => null, setItem() {} }, dropSharingNotice = () => {};
${part('function normalizeTemplates(', 'function ensureTemplateSyncStamp(')}
const DEFAULT_PRESETS = [{label: 'Email / Slack', energy: 'shallow'}, {label: 'Deep work', energy: 'deep'}]; let settings = {};
${part('const NAMED_SETTINGS', '/** Compares with the server')}
${part("/** The server's time, or null", 'function syncTemplates(')}
/** A press of the switch at \`at\` (this device's clock). offset: the server's time minus that clock, null: never heard. */
const press = (copy, on, at, offset, live) => { settings = copy; clock = at; _serverTimeOffset = offset; _planningSync = { heard: new Set(live ? ['live'] : []) }; return newSharingChoice(on); };
({ press, arrived: arrivedSharingChoice, fits: settingsKeyFits, toWire: settingsToWire, fromWire: settingsFromWire, merge: mergeSettings, missing: settingsMissing, text: settingsText, emptied: (at, upTo, ...also) => { _templatesEmptied = { at, sent: false }; _templatesKnown = { upTo, also: new Set(also) }; } })`);

const plain = value => JSON.parse(JSON.stringify(value));
/** What the database keeps: no empty objects, no nulls, sorted keys. It refuses what the Firebase SDK refuses. */
function stored(value) {
  if (value === null || typeof value !== 'object') { assert.ok(value !== undefined && !Number.isNaN(value), 'undefined or NaN'); return value; }
  const out = Array.isArray(value) ? [] : {};
  for (const key of Object.keys(value).sort()) {
    assert.ok(key !== '' && !/[[\].#$/\u0000-\u001f\u007f]/.test(key) && Buffer.byteLength(key) <= 500, `refused key ${JSON.stringify(key.slice(0, 40))}`);
    const child = stored(value[key]);
    if (child !== null && (typeof child !== 'object' || Object.keys(child).length)) out[key] = child;
  }
  return out;
}
const wire = source => plain(stored(plain(M.toWire(source))));
const merge = (local, raw) => plain(M.merge(local, raw));
const BAD = { activityColors: { 'Email / admin': '#1' } };
const note = (on, at, ...over) => ({ partnerShareDailyTasks: on, _partnerShareChoice: { on, at, over } });

test('names the database refuses, and names that would not come back, travel as text and return unchanged', () => {
  const names = ['', '.', '#', '$', '/', '[', ']', 'a.b', 'Email / admin', '\u0000', '\t', '\n', '\u001f', '\u007f', '.sv', '.value', '.priority', '__proto__', '\ud800', 'x\udfff', 'x'.repeat(129), '日'.repeat(400),
    'constructor', 'toString', '100%2F', '%', 'Café', '日本語', '👩‍👩‍👧', '0', '12', ' ', 'x'.repeat(128), '日'.repeat(128), 'Plain'];
  assert.equal(names.filter(M.fits).length, 13);
  const maps = { activityColors: Object.fromEntries(names.map((name, i) => [name, `#${i}`])), learnedEnergy: Object.fromEntries(names.map(name => [name, 'waste'])) };
  let copy = wire({ _savedAt: 1, _joined: true, gone: undefined, none: NaN, ...maps });
  assert.equal(copy._joined, undefined);
  for (let round = 0; round < 3; round++) { // read and written again: nothing is changed twice
    const back = M.fromWire(copy);
    for (const map of ['activityColors', 'learnedEnergy']) assert.deepEqual(Object.entries(back[map]).sort(), Object.entries(maps[map]).sort());
    copy = wire(back);
  }
  assert.deepEqual(Object.keys(copy.activityColors).filter(name => !M.fits(name)), []);
});

test('a damaged text or a list instead of a map costs colours at most', () => {
  for (const _otherNames of ['{', '7', 'null', '[1,null,["activityColors"],["activityColors",3,"#1"],["other","a/b","#1"]]']) assert.deepEqual(plain(M.fromWire({ _otherNames, deepGoal: 3 }).deepGoal), 3);
  assert.deepEqual(plain(M.fromWire({ activityColors: [null, '#1', null, '#3'] }).activityColors), { 1: '#1', 3: '#3' }); // only numbers as names
});

test('sharing: ON only if it was certainly chosen after the last OFF, whichever copy is newer', () => {
  const cases = [ // here, there -> result
    [{ partnerShareDailyTasks: false }, { partnerShareDailyTasks: true }, false, 'both from before the fix'],
    [{ partnerShareDailyTasks: true }, { partnerShareDailyTasks: false }, false, 'the same, the other way'],
    [{}, { partnerShareDailyTasks: true }, true, 'never chosen here'],
    [note(true, 9000, 8000), note(false, 8000), true, 'ON over this very OFF'],
    [note(true, 0, 8000), note(false, 8000), true, 'the same, pressed without a connection'],
    [note(true, 90000), note(false, 8000), true, 'ON clearly later than the OFF'],
    [note(true, 9000), note(false, 8000), false, 'ON a second later, and it did not know the OFF: the clocks do not agree to the second'],
    [note(true, 0, 7000), note(false, 8000), false, 'pressed without a connection, and it knew only an older OFF'],
    [note(false, 9000), note(true, 8000), false, 'OFF after ON'],
    [note(true, 8000), note(false, 8000), false, 'the same moment'],
    [note(true, 90000), { partnerShareDailyTasks: false }, true, 'ON after everything in a copy with an old OFF'],
    [note(true, 900), { partnerShareDailyTasks: false }, false, 'an OFF by an older version, perhaps later'],
    [note(false, 900), { partnerShareDailyTasks: true, _partnerShareChoice: { on: false, at: 900 } }, false, 'an ON by an older version has no time'],
    [note(true, 900), { partnerShareDailyTasks: false, _partnerShareChoice: { on: true, at: 900 } }, false, 'an OFF by an older version over a noted ON'],
    [note(true, 90000), { partnerShareDailyTasks: false, _partnerShareChoice: { on: true, at: 90000 } }, false, 'the same, on a device whose clock is behind'],
  ];
  for (const [here, there, want, why] of cases) for (const [localAt, remoteAt] of [[1000, 2000], [2000, 1000], [2000, 2000]]) for (const [a, b] of [[here, there], [there, here]]) {
    const result = merge({ ...a, _savedAt: localAt }, wire({ ...b, _savedAt: remoteAt }));
    assert.equal(result.settings.partnerShareDailyTasks, want, `${why}, ${localAt}/${remoteAt}`);
    if (b.partnerShareDailyTasks !== want) { assert.ok(result.send, why); assert.ok(result.settings._savedAt > remoteAt || localAt > remoteAt, 'an older version takes it over too'); }
  }
  assert.equal(merge({ ...note(true, 9e5), _savedAt: 1 }, { partnerShareDailyTasks: false, _savedAt: 2e6 }).settings.partnerShareDailyTasks, false); // an older version's OFF is as late as its copy
  assert.equal('partnerShareDailyTasks' in merge({ _savedAt: 1 }, { _savedAt: 2 }).settings, false);
});

test('the newest copy wins, and equal copies send nothing', () => {
  assert.equal(merge({ deepGoal: 1, _savedAt: 1 }, { deepGoal: 2, _savedAt: 2 }).settings.deepGoal, 2);
  assert.equal(merge({ deepGoal: 1, _savedAt: 3 }, { deepGoal: 2, _savedAt: 2 }).settings.deepGoal, 1);
  for (const local of [{ deepGoal: 1, _savedAt: 5, ...BAD }, { deepGoal: 1, _savedAt: 5, avatar: 'x', budgets: {}, templates: [], ...note(true, 4), ...BAD }]) {
    const same = merge(local, wire(local));
    assert.deepEqual([same.send, same.sendTemplates, same.changed, same.leftOut], [false, false, false, []]);
  }
});

test('a device that was held up adds what only it had, once; any other device never brings back what was removed', () => {
  const mine = { _savedAt: 1, presets: [{ label: 'Mine', energy: 'deep' }, { label: 'Deep work', energy: 'deep' }], budgets: { deep: 60 }, hiddenSuggestions: ['a'] };
  const server = { _savedAt: 2, presets: [{ label: 'Theirs', energy: 'deep' }], budgets: { waste: 5 }, hiddenSuggestions: ['b'] };
  const held = merge({ ...mine, ...BAD }, server).settings;
  assert.deepEqual(held.presets.map(p => p.label), ['Theirs', 'Mine']); // not a default one that was removed elsewhere
  assert.deepEqual([held.budgets, held.hiddenSuggestions], [{ waste: 5, deep: 60 }, ['b', 'a']]);
  for (const local of [mine, { ...mine, ...BAD, _joined: true }]) assert.deepEqual(merge(local, server).settings.presets, server.presets);
  // Newer here, and the server still has the copy from before: what was removed here stays removed.
  assert.deepEqual(merge({ ...mine, ...BAD, _savedAt: 3 }, server).settings.presets, mine.presets);
  assert.deepEqual(merge({ ...mine, ...BAD, _savedAt: 3 }, wire(server)).settings.presets.map(p => p.label), ['Mine', 'Deep work', 'Theirs']);
});

test('equal times: a held-up device sends what differs; another device, and one without a save time, does not', () => {
  const held = merge({ deepGoal: 7, _savedAt: 5, ...BAD }, { deepGoal: 1, _savedAt: 5 });
  assert.deepEqual([held.send, held.settings.deepGoal, held.settings._savedAt], [true, 7, 6]);
  const other = merge({ deepGoal: 7, _savedAt: 5 }, { deepGoal: 1, _savedAt: 5 });
  assert.deepEqual([other.send, other.changed], [false, false]);
  assert.deepEqual(merge({ deepGoal: 7, ...BAD }, { deepGoal: 1 }).settings.deepGoal, 1); // never saved here: the account's own copy holds
  assert.equal(merge({ intervalMin: 5, avatar: 'x', _savedAt: 5, ...BAD }, { intervalMin: 25, _savedAt: 5 }).send, false); // no reason to send
});

test('day templates: the newest list; blocks that only the other had are reported by a held-up device', () => {
  const list = (...ids) => ids.map(id => ({ id, activity: id, days: [1] }));
  const one = merge({ templates: list('a', 'b'), _templatesSavedAt: 1, _savedAt: 1, ...BAD }, { templates: list('a'), _templatesSavedAt: 2, _savedAt: 1 });
  assert.deepEqual([one.settings.templates.map(t => t.id), one.leftOut.map(t => t.id), one.sendTemplates], [['a'], ['b'], false]);
  const two = merge({ templates: list('a'), _templatesSavedAt: 3, _savedAt: 1 }, { templates: list('a', 'b'), _templatesSavedAt: 2, _savedAt: 9 });
  assert.deepEqual([two.settings.templates.map(t => t.id), two.leftOut, two.sendTemplates], [['a'], [], true]);
  assert.equal(merge({ templates: [], _templatesSavedAt: 9 }, { templates: list('a'), _templatesSavedAt: 2 }).settings.templates.length, 1);
});

test('the last block, deleted here, stays deleted in every merge until a newer list comes; an empty list that nobody made here never wins', () => {
  const list = [{ id: 'a', activity: 'Gym', days: [1] }], empty = { templates: [], _templatesSavedAt: 9, _savedAt: 1 }, server = { templates: list, _templatesSavedAt: 2, _savedAt: 5 };
  try {
    M.emptied(9, 0, 2);
    const gone = merge(empty, server);
    assert.deepEqual([gone.settings.templates, gone.settings._templatesSavedAt, gone.sendTemplates], [[], 9, true]);
    assert.equal(merge(empty, { ...server, _templatesSavedAt: 10 }).settings.templates.length, 1); // changed elsewhere after it
    assert.equal(merge(empty, { ...server, _templatesSavedAt: 5 }).settings.templates.length, 1); // never seen here, from a device whose clock is behind
    M.emptied(9, 5); // this device started with the list of 5, before the server was heard
    assert.equal(merge(empty, server).settings.templates.length, 0);
    M.emptied(8, 0, 2); // another list, or another account
    assert.equal(merge(empty, server).settings.templates.length, 1);
  } finally { M.emptied(0, 0); }
});

test('an emptied list holds until the server has it; then an old list counts again, but not one that was read with the time of the empty one', async () => {
  const run = vm.runInNewContext(`${part('function normalizeTemplates(', '/** Compares with the server')} ${part('function syncTemplates(', '// ── What the owner must not miss')} ${part('function applyRemoteTemplates(', 'function applyRemoteSettings(')}
const DEFAULT_PRESETS = [], setAccountLocal = () => {}, old = [{ id: 'a', activity: 'Gym', days: [1] }]; let settings = { templates: old, _templatesSavedAt: 2, _savedAt: 5 }, answer;
const room = { update: () => new Promise(resolve => { answer = resolve; }) }, ownedRoomRef = () => room;
_templatesKnown.also.add(2); settings.templates = []; templatesChanged(); const time = settings._templatesSavedAt, sent = syncTemplates();
(async () => { await null; const waiting = applyRemoteTemplates(old, 2); answer(); await sent; const together = applyRemoteTemplates(old, time), later = applyRemoteTemplates(old, 2); return { waiting, together, later, left: settings.templates.length }; })()`);
  assert.deepEqual(plain(await run), { waiting: false, together: false, later: true, left: 1 });
});

test('two saves with the same time: the one that comes last goes on top, for a whole copy and for settings on their own; then it is quiet', () => {
  const a = { deepGoal: 41, timezone: 'Asia/Manila', _savedAt: 7, _savedId: 'a' }, b = { deepGoal: 52, timezone: 'Asia/Tokyo', _savedAt: 7, _savedId: 'b' };
  const second = merge(b, wire(a)), sent = wire(second.settings);
  assert.deepEqual([second.send, second.changed, sent.deepGoal, sent.timezone, sent._savedAt, sent._savedId], [true, false, 52, 'Asia/Tokyo', 8, 'b']);
  for (const local of [a, b, second.settings]) {
    const heard = merge(local, sent);
    assert.deepEqual([heard.settings.deepGoal, heard.settings._savedAt, heard.settings._savedId, heard.send], [52, 8, 'b', false]);
  }
  assert.deepEqual([merge(a, wire(a)).send, merge({ ...a, budgets: { deep: 1 } }, wire(a)).settings.budgets], [false, { deep: 1 }]); // the same save: what waits here is kept
  // An OFF that overrules a newer copy makes a copy that is nobody's save: a real save with that time goes over it, not the other way round.
  const mixed = merge({ ...note(false, 9e6), deepGoal: 1, _savedAt: 3, _savedId: 'c' }, wire({ ...b, ...note(true, 5) })).settings;
  assert.deepEqual([mixed._savedAt, '_savedId' in mixed, mixed.partnerShareDailyTasks], [8, false, false]);
  const real = { ...b, ...note(true, 5), deepGoal: 60, _savedAt: 8, _savedId: 'd' };
  assert.deepEqual([merge(mixed, wire(real)).settings.deepGoal, merge(mixed, wire(real)).settings.partnerShareDailyTasks, merge(real, wire(mixed)).settings.deepGoal], [60, false, 60]);
  // Sleep times, each pressed on another device at the same time: both arrive.
  const p1 = { sleepTime: '21:00', wakeTime: '7', _savedAt: 5, _savedId: 'x', _pressed: { at: 7, id: 'p1', keys: ['sleepTime'] } }, p2 = { sleepTime: '23:00', wakeTime: '5', _savedAt: 5, _savedId: 'x', _pressed: { at: 7, id: 'p2', keys: ['wakeTime'] } };
  const one = wire(merge(p1, { sleepTime: '23:00', wakeTime: '7', _savedAt: 5, _savedId: 'x' }).settings), both = wire(merge(p2, one).settings);
  assert.deepEqual([one._savedAt, one._savedId, both._savedAt, both.sleepTime, both.wakeTime], [7, 'p1', 8, '21:00', '5']);
  assert.deepEqual([merge(p1, one).send, '_pressed' in merge(p1, one).settings, merge(p2, both).send, merge(p1, both).send], [false, false, false, false]);
});

// The clock of one device was once two hours ahead, so all saves get "the newest known time + 1".
test('random saves on 2 to 4 devices with the account\u2019s time ahead: all end the same, the last sender wins, and the writing stops', () => {
  let seed = 11, ties = 0;
  const random = n => { seed = (seed * 48271 + 1) % 2147483647; return Math.floor(seed / 2147483648 * n); };
  for (let run = 0; run < 1000; run++) {
    let server = wire({ deepGoal: 0, _savedAt: 1000, _savedId: 's', ...note(true, 1) }), count = 0, lastSent = 0, writes = 0, off = false;
    const devices = Array.from({ length: 2 + random(3) }, () => ({ s: plain(server), online: true, unsent: false }));
    const store = d => { const m = merge(d.s, server); if (m.send) { if (m.settings._savedAt === server._savedAt) assert.fail('two writes with one time'); if (d.s._savedAt === server._savedAt) ties++; server = wire(m.settings); writes++; if (d.unsent) lastSent = server.deepGoal; } d.unsent = false; };
    const hear = d => { if (!d.online) return; const m = merge(d.s, server); if (m.send) store(d); const again = merge(d.s, server); if (again.changed) d.s = again.settings; };
    for (let step = 0; step < 12; step++) {
      const d = devices[random(devices.length)], what = random(6);
      if (what === 0) { d.online = !d.online; hear(d); }
      else if (what === 1) hear(d);
      else {
        if (what === 5 && random(4) === 0) { d.s = { ...d.s, ...note(false, 5000 + step, 1) }; off = true; }
        d.s.deepGoal = ++count; d.s._savedAt++; d.s._savedId = `id${count}`; d.unsent = true;
        if (d.online) hear(d);
      }
    }
    for (const d of devices) { d.online = true; hear(d); }
    for (let round = 0; round < 3; round++) devices.forEach(hear);
    const before = writes; devices.forEach(hear);
    assert.equal(writes, before, `run ${run}: quiet`);
    assert.equal(new Set([server, ...devices.map(d => d.s)].map(copy => [copy.deepGoal, copy._savedAt, copy._savedId, copy.partnerShareDailyTasks].join())).size, 1, `run ${run}: all the same`);
    assert.equal(server.deepGoal, lastSent || 0, `run ${run}: the last sender`);
    if (off) assert.equal(server.partnerShareDailyTasks, false, `run ${run}: OFF holds`);
  }
  assert.ok(ties > 50, `${ties} saves with the same time`);
});

test('a budget that waits here is not wiped by a copy without budgets; nothing on the server, or only templates, counts as missing', () => {
  for (const copy of [{ _savedAt: 2 }, wire({ budgets: {}, _savedAt: 2 })]) assert.deepEqual(merge({ budgets: { deep: 5 }, _savedAt: 1 }, copy).settings.budgets, { deep: 5 });
  assert.deepEqual([null, {}, { templates: [], _templatesSavedAt: 1, _savedAt: 1 }, { deepGoal: 1 }].map(M.missing), [true, true, true, false]);
});

test('colours: the names of both copies stay, in both directions, and the newest copy decides about the same name', () => {
  const older = { _savedAt: 5, activityColors: { Reading: '#1', 'Email / admin': '#2', Both: '#3' } }, newer = { _savedAt: 9, activityColors: { Cooking: '#4', Both: '#5' } };
  const all = { Reading: '#1', 'Email / admin': '#2', Cooking: '#4', Both: '#5' };
  assert.deepEqual(merge(older, wire(newer)).settings.activityColors, all);
  assert.deepEqual(merge(newer, wire(older)).settings.activityColors, all);
});

test('settings pressed on their own go on top of a newer copy; a later change elsewhere wins; what is about this device stays here', () => {
  const mine = { deepGoal: 1, timezone: 'Asia/Manila', sleepTime: '21:15', _savedAt: 10, _pressed: { at: 30, keys: ['sleepTime'] } }, server = { deepGoal: 2, timezone: 'Asia/Tokyo', sleepTime: '23:00', _savedAt: 20 };
  const top = merge(mine, server), sent = wire(top.settings);
  assert.deepEqual([top.send, sent.deepGoal, sent.timezone, sent.sleepTime, sent._savedAt, '_pressed' in sent], [true, 2, 'Asia/Tokyo', '21:15', 30, false]);
  const echo = merge(top.settings, sent);
  assert.deepEqual([echo.send, '_pressed' in echo.settings, echo.settings.sleepTime], [false, false, '21:15']);
  const late = merge(mine, { ...server, _savedAt: 40 });
  assert.deepEqual([late.send, late.settings.sleepTime, '_pressed' in late.settings], [false, '23:00', false]);
  assert.deepEqual(wire(merge(mine, { ...server, _savedAt: 10 }).settings)._savedAt, 30); // equal copies: the press is still news
  assert.equal('_pressed' in M.fromWire({ _pressed: { at: 1, keys: ['x'] } }), false); // sent along by an older version after a rollback
  assert.equal('here' in wire({ partnerShareDailyTasks: true, _partnerShareChoice: { on: true, at: 1, here: true } })._partnerShareChoice, false);
});

test('the note of a press: server time, later than what is known, no time for an ON without a connection', () => {
  const HOUR = 3600e3, known = note(false, 500, 100);
  assert.deepEqual(plain(M.press({}, true, 2 * HOUR, -HOUR, true)), { on: true, here: true, at: HOUR, over: [] });
  assert.deepEqual(plain(M.press(known, true, 2 * HOUR, -HOUR, false)), { on: true, here: true, at: 0, over: [100, 500] });
  assert.deepEqual(plain(M.press(note(true, 9000, 500), false, 1000, 0, false)), { on: false, here: true, at: 9001, over: [500] }); // the clock was set back
  assert.ok(M.press({}, false, 1000, null, false).at > 8e15); // before the server's time was ever heard: later than any ON
  // An OFF from offline gets the time of its arrival, unless it was right to the minute.
  const mine = { on: false, at: 1000, here: true, over: [] }, taken = { on: false, at: 1000, over: [7] };
  assert.deepEqual(plain(M.arrived(mine, taken, HOUR)), { on: false, here: true, at: HOUR, over: [7, 1000] });
  for (const [before, after, now] of [[mine, taken, 2000], [taken, taken, HOUR], [mine, mine, HOUR], [mine, { on: true, at: 9 }, HOUR], [mine, taken, null]]) assert.equal(M.arrived(before, after, now), after);
  assert.equal(merge({ ...note(false, 1000), _partnerShareChoice: mine, _savedAt: 1 }, wire({ ...note(true, 90000), _savedAt: 2 })).lost, 'off');
  assert.equal(merge({ ...note(true, 0), _partnerShareChoice: { on: true, at: 0, here: true }, _savedAt: 1 }, wire({ ...note(false, 5), _savedAt: 2 })).lost, 'on');
});

test('a send that runs again after a change of account writes nothing into the first account', async () => {
  const run = vm.runInNewContext(`${part('function normalizeTemplates(', 'function ensureTemplateSyncStamp(')} const DEFAULT_PRESETS = []; let settings = { deepGoal: 1, _savedAt: 5 }, asked, answer;
${part('const NAMED_SETTINGS', '/** Compares with the server')} ${part('/** Writes the settings to the joined room', '/** Says it, and tries again')}
const room = { child: () => ({ transaction: change => { asked = change; return new Promise(resolve => { answer = resolve; }); } }) }; let owned = room; const ownedRoomRef = () => owned;
const result = sendSettings(); ({ result, first: asked({ deepGoal: 9, _savedAt: 1 }), again: (owned = {}, settings = { deepGoal: 77, _savedAt: 9 }, asked({ deepGoal: 9, _savedAt: 1 })), done: answer(), after: settings })`);
  assert.equal(run.first.deepGoal, 1);
  assert.equal(run.again, undefined);
  assert.equal(await run.result, false);
  assert.equal('_joined' in run.after, false);
});

// The rule of the switch, checked against real time: 2 to 4 devices, each with its own clock, offline, sends that are cut off.
for (const [label, skew, moves, old] of [['right clocks', 0], ['clocks off by up to an hour', 3600], ['clocks off by up to 2 years', 63e6], ['the same, and moved while offline', 63e6, true], ['beside the version before', 0, false, true], ['beside the version before, clocks off by up to 2 years', 63e6, false, true]]) {
  test(`random presses of the sharing switch, ${label}: an OFF the server accepted holds, an OFF never goes without a message, ON can be set`, () => {
    let seed = 7, dropped = 0, checked = 0;
    const random = n => { seed = (seed * 48271 + 1) % 2147483647; return Math.floor(seed / 2147483648 * n); }, clock = () => skew ? (random(2 * skew) - skew) * 1000 : 0;
    for (let run = 0; run < 700; run++) {
      let real = 1e12, count = 0, server = wire({ ...note(true, real - 1e6), _savedAt: real - 1e6 }), last = null;
      const accepted = new Set(), pressed = new Map(); // the time in the note -> which press
      const store = copy => { server = plain(copy); const id = pressed.get(server._partnerShareChoice?.at); if (server.partnerShareDailyTasks === false && id) accepted.add(id); };
      const devices = Array.from({ length: 2 + random(3) }, (_, i) => { const off = clock(), fresh = random(10) === 0; // fresh: opened for the first time without a connection
        return { old: old && i > 0 && random(2) === 1, off, offset: fresh ? null : random(4000) - 2000 - off, online: !fresh, told: new Set(), s: { ...plain(server), _joined: true } }; });
      const hear = d => {
        if (!d.online) return;
        if (d.old) { if (server._savedAt > d.s._savedAt) d.s = { ...d.s, ...plain(server) }; else if (d.s._savedAt > server._savedAt) store(d.s); return; }
        const heard = merge(d.s, server), had = d.s._partnerShareChoice, now = real + d.off + d.offset, got = plain(M.arrived(had, heard.settings._partnerShareChoice, now));
        if (heard.lost) d.told.add(d.press);
        if (heard.changed) d.s = heard.settings;
        if (got.at !== heard.settings._partnerShareChoice.at) pressed.set(got.at, pressed.get(had.at));
        d.s._partnerShareChoice = got;
        if (heard.send || got.here) { const send = merge(d.s, server); if (send.send) store(wire(send.settings)); }
      };
      const settle = () => { for (let round = 0; round < 4; round++) devices.forEach(hear); };
      const press = (d, on, cut) => {
        last = { on, d, id: ++count }; d.press = count;
        if (!d.old) { d.s._partnerShareChoice = plain(M.press(d.s, on, real + d.off, d.offset, d.online)); pressed.set(d.s._partnerShareChoice.at, count); }
        d.s.partnerShareDailyTasks = on; d.s._savedAt = Math.max(real + d.off, d.old ? 0 : d.s._savedAt + 1);
        if (d.online && !cut) { if (d.old) store(d.s); else { const send = merge(d.s, server); if (send.send) store(wire(send.settings)); hear(d); } }
      };
      for (let step = 0; step < 16; step++) {
        real += 1000 + random(random(3) ? 600e3 : 20e3);
        const d = devices[random(devices.length)], what = random(10);
        if (what < 2) hear(d);
        else if (what < 4) { d.online = !d.online; if (!d.online && moves && random(3) === 0) d.off = clock(); if (d.online) { d.offset = random(4000) - 2000 - d.off; hear(d); } }
        else if (what < 9) { if (d.online && random(3)) hear(d); press(d, random(2) === 1, random(10) === 0); }
        else { d.s._savedAt = Math.max(real + d.off, d.old ? 0 : d.s._savedAt + 1); hear(d); }
      }
      for (const d of devices) { real += 1000; if (!d.online) { d.online = true; d.offset = -d.off; } hear(d); }
      settle();
      if (last && !last.on && !last.d.old) {
        checked++;
        if (server.partnerShareDailyTasks) { dropped++; assert.ok(!accepted.has(last.id), `run ${run}: the server had accepted this OFF`); assert.ok(last.d.told.has(last.id), `run ${run}: no message`); }
      }
      if (!old) assert.equal(new Set([server, ...devices.map(d => d.s)].map(copy => copy.partnerShareDailyTasks)).size, 1, `run ${run}: all the same`);
      for (const on of old ? [false, true, true] : [false, true]) { real += 1000; press(devices[0], on); settle(); } // beside an old version with a wrong clock, sometimes a second press
      assert.equal(server.partnerShareDailyTasks, true, `run ${run}: ON can be set`);
    }
    assert.ok(checked > 200);
    if (moves) assert.ok(dropped > 0 && dropped < checked / 30, `${dropped} of ${checked}`); else assert.equal(dropped, 0);
  });
}

test('any number of drifted devices, in any order and with changes in between, end the same and stop writing', () => {
  let seed = 20261225;
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  for (let run = 0; run < 400; run++) {
    let clock = 1000, server = stored({ _savedAt: 1 + random(500), partnerShareDailyTasks: random(2) === 1, deepGoal: random(9) }), writes = 0, lastChoice = null;
    const devices = Array.from({ length: 2 + random(3) }, () => ({ _savedAt: random(900), deepGoal: random(9), ...(random(3) ? { partnerShareDailyTasks: random(2) === 1 } : {}),
      presets: [{ label: `P${random(4)}`, energy: 'deep' }], ...(random(2) ? BAD : {}), activityColors: { [`Name.${random(3)}`]: `#${random(9)}`, Plain: `#${random(9)}` } }));
    const anyOff = [server, ...devices].some(copy => copy.partnerShareDailyTasks === false);
    const hear = i => { // the listener, then the transaction
      const heard = merge(devices[i], server);
      if (heard.changed) devices[i] = heard.settings;
      if (heard.send) { const send = merge(devices[i], server); if (send.send) { server = wire(send.settings); writes++; } }
      devices[i]._joined = true;
    };
    for (let step = 0; step < 12; step++) {
      const i = random(devices.length);
      if (random(3)) { hear(i); continue; }
      clock += 1 + random(50); // a change by hand, perhaps offline
      const device = devices[i], at = Math.max(clock, device._savedAt + 1);
      if (random(2)) device.deepGoal = random(99);
      else { const on = random(2) === 1; Object.assign(device, { _partnerShareChoice: plain(M.press(device, on, clock, 0, false)), partnerShareDailyTasks: on }); lastChoice = { on, at: clock }; }
      device._savedAt = at;
    }
    writes = 0;
    for (let round = 0; round < 4; round++) devices.forEach((_, i) => hear(i));
    assert.ok(writes <= devices.length * 2, `run ${run}: ${writes} writes`);
    const settled = writes; devices.forEach((_, i) => hear(i)); assert.equal(writes, settled, `run ${run} comes to rest`);
    for (const key of ['deepGoal', 'partnerShareDailyTasks', '_savedAt']) assert.equal(new Set([server, ...devices].map(copy => copy[key])).size, 1, `run ${run}: ${key}`);
    if (lastChoice?.on === false || (!lastChoice && anyOff)) assert.equal(server.partnerShareDailyTasks, false, `run ${run}: OFF holds`);
  }
});

test('every OFF has a time of its own, also when the clock stands still: an ON in between does not count as knowing the next OFF', () => {
  const copy = { partnerShareDailyTasks: false, _savedAt: 1000 };
  let server = copy;
  for (const on of [true, false, true, false, true, false]) {
    const next = { ...server, partnerShareDailyTasks: on, _savedAt: server._savedAt + 1, _partnerShareChoice: M.press(server, on, 5000, 0, true) };
    server = M.merge(next, M.toWire(server)).settings;
    assert.equal(server.partnerShareDailyTasks, on);
  }
});
