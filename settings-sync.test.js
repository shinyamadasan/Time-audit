// TASK-123 — the rules by which two copies of one account's settings become one (storage.js, DECISIONS #82).
// The functions run as they are in storage.js. The way over the real database is in tests/settings-sync.spec.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const storage = readFileSync(new URL('./storage.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const part = (from, to) => { const start = storage.indexOf(from), end = storage.indexOf(to, start); assert.ok(start >= 0 && end > start, from); return storage.slice(start, end); };
const M = vm.runInNewContext(`${part('function normalizeTemplates(', 'function ensureTemplateSyncStamp(')}
const DEFAULT_PRESETS = [{label: 'Email / Slack', energy: 'shallow'}, {label: 'Deep work', energy: 'deep'}]; let settings = {};
${part('const NAMED_SETTINGS', '/** Compares with the server')}
({ fits: settingsKeyFits, toWire: settingsToWire, fromWire: settingsFromWire, merge: mergeSettings, missing: settingsMissing, text: settingsText })`);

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
const note = (on, at) => ({ partnerShareDailyTasks: on, _partnerShareChoice: { on, at } });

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
    [note(true, 9000), note(false, 8000), true, 'ON after OFF'],
    [note(false, 9000), note(true, 8000), false, 'OFF after ON'],
    [note(true, 8000), note(false, 8000), false, 'the same moment'],
    [note(true, 9000), { partnerShareDailyTasks: false }, true, 'ON after everything in a copy with an old OFF'],
    [note(true, 900), { partnerShareDailyTasks: false }, false, 'an OFF by an older version, perhaps later'],
    [note(false, 900), { partnerShareDailyTasks: true, _partnerShareChoice: { on: false, at: 900 } }, false, 'an ON by an older version has no time'],
    [note(true, 900), { partnerShareDailyTasks: false, _partnerShareChoice: { on: true, at: 900 } }, false, 'an OFF by an older version over a noted ON'],
  ];
  for (const [here, there, want, why] of cases) for (const [localAt, remoteAt] of [[1000, 2000], [2000, 1000], [2000, 2000]]) for (const [a, b] of [[here, there], [there, here]]) {
    const result = merge({ ...a, _savedAt: localAt }, wire({ ...b, _savedAt: remoteAt }));
    assert.equal(result.settings.partnerShareDailyTasks, want, `${why}, ${localAt}/${remoteAt}`);
    if (b.partnerShareDailyTasks !== want) { assert.ok(result.send, why); assert.ok(result.settings._savedAt > remoteAt || localAt > remoteAt, 'an older version takes it over too'); }
  }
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

test('removing the last budget arrives; nothing on the server, or only templates, counts as missing', () => {
  assert.deepEqual(merge({ budgets: { deep: 5 }, _savedAt: 1 }, wire({ budgets: {}, _savedAt: 2 })).settings.budgets, {});
  assert.deepEqual(merge({ budgets: { deep: 5 }, _savedAt: 1 }, { _savedAt: 2 }).settings.budgets, { deep: 5 }); // an older version may not know budgets
  assert.deepEqual([null, {}, { templates: [], _templatesSavedAt: 1, _savedAt: 1 }, { deepGoal: 1 }].map(M.missing), [true, true, true, false]);
});

test('colours: the names of both copies stay, in both directions, and the newest copy decides about the same name', () => {
  const older = { _savedAt: 5, activityColors: { Reading: '#1', 'Email / admin': '#2', Both: '#3' } }, newer = { _savedAt: 9, activityColors: { Cooking: '#4', Both: '#5' } };
  const all = { Reading: '#1', 'Email / admin': '#2', Cooking: '#4', Both: '#5' };
  assert.deepEqual(merge(older, wire(newer)).settings.activityColors, all);
  assert.deepEqual(merge(newer, wire(older)).settings.activityColors, all);
});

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
      else { const on = random(2) === 1; Object.assign(device, note(on, Math.max(at, (device._partnerShareChoice?.at || 0) + 1))); if (!lastChoice || device._partnerShareChoice.at >= lastChoice.at) lastChoice = device._partnerShareChoice; }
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
