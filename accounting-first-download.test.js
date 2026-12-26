// TASK-120: a device without local time of its own does not keep the first download twice, and a device an earlier version filled
// that way gets the room back. The page's own rule (index.html) with the real coordinator and a storage with a real limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './time-ack.js';
import './accounting-command.js';

const AC = globalThis.AccountingCommand, { BASE, INTAKE } = AC, { same } = globalThis.TimeAckCore, OWNER = 'uid_alice';
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const source = name => { const at = html.indexOf(`\nfunction ${name}(`); assert.ok(at > 0, name); return html.slice(at, html.indexOf('\n}\n', at) + 3); };
const light = Function(`${source('hydrateHasRefs')}${source('accountingSourcesEmpty')}${source('lightFirstDownload')} return lightFirstDownload;`)();

const LIMIT = 100_000, ROOM = { limit: LIMIT, keep: 10_000, minKeep: 3_000, low: 30_000, finish: 1_500 };
const CACHES = ['ta3-entries', 'ta3-focus-redemptions', 'ta3-timer', 'ta3-away-state', 'ta3-break-state', 'ta3-focus-timer', 'ta3-heartbeat-ts'];
const physical = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`e_${i}`, { id: i, text: 'x'.repeat(1_000) }]));
const first = (caches = {}, frame = {}) => ({ name: 'hydrate-accounting', confirmedOnly: false,
  frame: { entries: [], focusRedemptions: [], running: false, currentTask: 'kept', physicalEntries: physical, serverTimer: { a: 1 }, ...frame },
  sourceCaches: { ...Object.fromEntries(CACHES.map(base => [base, null])), ...caches } });

function lab() {
  const values = new Map(), archive = new Map(), size = () => [...values].reduce((sum, [k, v]) => sum + k.length + v.length, 0);
  const lab = { values, archive, size, fail: null, server: { entries: structuredClone(physical), fences: {} }, patches: [], retained: null };
  const storage = { get length() { return values.size; }, key: i => [...values.keys()][i], getItem: k => values.get(k) ?? null, removeItem: k => { values.delete(k); },
    setItem(k, v) { v = String(v); if (lab.fail?.(k, v)) throw Object.assign(Error('stopped here'), { name: 'Crash' });
      const old = values.get(k), next = size() + v.length - (old == null ? -k.length : old.length);
      if (next > LIMIT) throw Object.assign(Error('real limit'), { name: 'QuotaExceededError' }); values.set(k, v); } };
  let tail = Promise.resolve(), n = 0;
  lab.identity = { owner: OWNER, uid: 'alice', device: 'd1', generation: 1 };
  const deps = { storage, identity: () => lab.identity, randomId: () => `command_${++n}`, same,
    lock: (_, fn) => { const next = tail.then(fn); tail = next.catch(() => {}); return next; },
    transport: { enforcesAccounting: true, enforcesCancellation: true, async inspect() { return { entries: structuredClone(lab.server.entries), timeAckCancellations: {} }; },
      async patch(_, patch) { lab.patches.push(Object.keys(patch)); for (const [path, value] of Object.entries(patch)) lab.server.entries[path.split('/')[1]] = structuredClone(value); return { status: 200, body: patch }; } },
    prepare(op, raw, committed) {
      if (op.input.name === 'hydrate-accounting') return committed || op.input.frame ? { localOnly: true, projection: { entries: raw.entries }, settledWrites: {} } : { status: 'conflict', reason: 'no-frame' };
      const key = `e_${op.input.id}`;
      return { before: { [`entries/${key}`]: raw.entries[key] ?? null }, local: {}, patch: { [`entries/${key}`]: { id: op.input.id, text: op.input.text,
        _csWrite: { v: 1, revision: 1, baseRevision: 0, baseExists: false, operationId: op.id } } } };
    },
    project: raw => ({ entries: raw.entries }), apply() {} };
  const retain = async (owner, record, slot) => { if (lab.retained) return lab.retained(record); assert.equal(slot, 'original'); archive.set(record.id, structuredClone(record)); return structuredClone(record); };
  lab.old = () => AC.createCoordinator(deps);
  lab.now = (extra = {}) => AC.createCoordinator({ ...deps, room: ROOM, lightInput: light, retain, ...extra });
  lab.record = () => JSON.parse(values.get(`${BASE}:${OWNER}`) || 'null');
  lab.intake = () => [...values].filter(([k]) => k.startsWith(`${INTAKE}:`)).map(([, v]) => JSON.parse(v));
  lab.fill = keep => { values.delete('other'); values.set('other', 'o'.repeat(LIMIT - size() - 5 - keep)); };
  lab.press = async (c, id) => { try { return await c.submit({ name: 'save-entry', id, text: 't'.repeat(200) }); } catch (error) { return { error: error.name }; } };
  return lab;
}
/** What an earlier version leaves: the first download in its own slot, in the queue, or applied; then the room is used up. */
const places = {
  async slot(l) { l.values.set('other', 'o'.repeat(LIMIT - 52_000)); assert.equal((await l.old().submit(first())).status, 'storage-full'); assert.equal(l.intake().length, 1); return () => l.intake()[0]; },
  async queue(l) {
    const c = l.old(), record = c.capture(first()), slot = `${INTAKE}:${OWNER}:${record.id}`;
    l.values.set(`${BASE}:${OWNER}`, JSON.stringify({ v: 1, owner: OWNER, generation: 0, queue: [record], history: [], committed: null })); l.values.delete(slot);
    l.fill(18_000); return () => l.record().queue.find(op => op.id === record.id);
  },
  async history(l) { assert.equal((await l.old().submit(first())).status, 'drained'); l.fill(5_000); return () => l.record().history[0]; }
};

test('only a device with no older local time gets the light form, and it lacks nothing but the copy of the server entries', () => {
  const input = first(), result = light({ input }, []);
  assert.deepEqual(result, { ...input, frame: { ...input.frame, physicalEntries: {} } });
  assert.deepEqual(input.frame.physicalEntries, physical, 'the original is not touched');
  assert.ok(light({ input: first({ 'ta3-entries': '[]', 'ta3-focus-redemptions': '[]' }) }, []));
  for (const base of CACHES) assert.equal(light({ input: first({ [base]: '{"x":1}' }) }, []), null, base);
  for (const base of CACHES.slice(2)) assert.equal(light({ input: first({ [base]: '[]' }) }, []), null, base);
  assert.equal(light({ input: first({}, { entries: [{ id: 1 }] }) }, []), null);
  assert.equal(light({ input: first({}, { focusRedemptions: [{ id: 1 }] }) }, []), null);
  assert.equal(light({ input: first() }, [{ input: { name: 'legacy-accounting-caches' } }]), null);
  assert.deepEqual(light({ input: first() }, [{ input: { name: 'x' }, proposal: { patch: { 'entries/e_3': {}, timer: {} } } }]).frame.physicalEntries, { e_3: physical.e_3 }, 'what a planned command writes stays');
  assert.equal(light({ input: result }, []), null, 'nothing left to remove');
  assert.equal(light({ input: first({}, { physicalEntries: { $hydrateRef: 1 } }) }, []), null);
  assert.equal(light({ input: { name: 'hydrate-accounting', confirmedOnly: false, frame: null, sourceCaches: null } }, []), null);
});

for (const [place, arrange] of Object.entries(places)) {
  test(`${place}: the copy is given back after a verified archive, and waiting presses are sent once`, async () => {
    const l = lab(), at = await arrange(l), before = at();
    const c = l.now(); await l.press(c, 100); await l.press(c, 101);
    assert.equal((await c.drain()).status, 'drained');
    assert.deepEqual(l.patches, [['entries/e_100'], ['entries/e_101']]);
    assert.equal(JSON.stringify(l.archive.get(before.id)), JSON.stringify(before), 'the complete original, byte for byte');
    const kept = l.record().history.find(op => op.id === before.id);
    assert.ok(JSON.stringify(kept.input).length < 2_000);
    assert.equal(kept.input.compacted, place === 'history' ? 1 : undefined);
    // The previous version reads the record and goes on.
    const old = l.old(); l.fill(40_000);
    assert.equal((await old.submit({ name: 'hydrate-accounting', confirmedOnly: false, frame: null, sourceCaches: null })).status, 'drained');
    assert.equal((await l.press(old, 102)).status, 'drained');
    assert.equal(l.patches.length, 3);
  });

  test(`${place}: without a verified copy, or with older local time, not one character changes`, async () => {
    for (const [name, retained, extra] of [['no archive', () => { throw Error('blocked'); }], ['another copy', record => ({ ...record, at: 1 })], ['nothing read back', () => null], ['older time', null, { lightInput: () => null }]]) {
      const l = lab(), at = await arrange(l), before = JSON.stringify(at());
      l.retained = retained;
      const result = await l.now({ room: null, ...extra }).drain();
      assert.equal(JSON.stringify(at()), before, name);
      if (place === 'slot') assert.equal(result.status, 'storage-full', name);
      assert.equal(l.archive.size, 0);
    }
  });

  test(`${place}: stopped at any write, the next start finds either the complete or the light form`, async () => {
    for (let stop = 1; stop <= 12; stop++) {
      const l = lab(), at = await arrange(l), id = at().id; let writes = 0;
      l.fail = () => ++writes === stop;
      const c = l.now(); await l.press(c, 100); await c.drain().catch(() => {});
      l.fail = null;
      const next = l.now(); // the page is opened again; the browser kept what was written
      if (!l.record()?.history.some(op => op.input.id === 100) && !l.record()?.queue.some(op => op.input.id === 100) && !l.intake().some(op => op.input.id === 100)) {
        assert.equal(stop, 1, 'only a press whose own capture was stopped is missing'); await l.press(next, 100);
      }
      assert.equal((await next.drain()).status, 'drained', `stop ${stop}`);
      assert.deepEqual(l.patches, [['entries/e_100']], `stop ${stop}`);
      const kept = l.record().history.find(op => op.id === id);
      assert.ok(kept, `stop ${stop}`);
      if (JSON.stringify(kept.input).length < 2_000) assert.ok(l.archive.has(id), `stop ${stop}: archived first`);
    }
  });
}

test('a leftover slot of the same command beside its record is left alone, so replaying it still matches', async () => {
  const l = lab(); await l.old().submit(first());
  const op = l.record().history[0], captured = { ...op, phase: 'captured' };
  for (const field of ['authority', 'settledWrites', 'appliedGeneration', 'evidence']) delete captured[field];
  l.values.set(`${INTAKE}:${OWNER}:${op.id}`, JSON.stringify(captured)); l.fill(5_000);
  const c = l.now(); await l.press(c, 100);
  assert.equal((await c.drain()).status, 'drained');
  assert.deepEqual(l.patches, [['entries/e_100']]);
  assert.deepEqual(l.intake(), []);
});

test('slot: another tab takes the first download over while its copy is being archived: its slot is not written again', async () => {
  const l = lab(), at = await places.slot(l), before = at(), slot = `${INTAKE}:${OWNER}:${before.id}`, written = [];
  l.retained = record => { l.values.delete(slot); l.values.set(`${BASE}:${OWNER}`, JSON.stringify({ v: 1, owner: OWNER, generation: 0, queue: [before], history: [], committed: null })); return structuredClone(record); };
  l.fail = key => { written.push(key); };
  await l.now().makeRoom(90_000);
  assert.equal(written.includes(slot), false); assert.deepEqual(l.intake(), []);
});

test('history: a change of another tab arrives while the copy is being archived: the record stays as that tab wrote it', async () => {
  const l = lab(), at = await places.history(l), op = at(); let theirs;
  l.retained = record => { // that change still builds on the first download
    const state = l.record(); state.queue.push({ ...op, id: 'command_other', input: { name: 'save-entry', id: 7, text: 't' }, phase: 'captured', dependsOn: op.id });
    for (const field of ['proposal', 'authority', 'settledWrites', 'appliedGeneration', 'evidence']) delete state.queue[0][field];
    theirs = JSON.stringify(state); l.values.set(`${BASE}:${OWNER}`, theirs); return structuredClone(record);
  };
  await l.now().makeRoom(16_000);
  assert.ok(theirs); assert.equal(l.values.get(`${BASE}:${OWNER}`), theirs);
});

test('a write that makes the record smaller is never refused, although the device stays under its line', async () => {
  const l = lab(), at = await places.history(l), c = l.now({ room: { ...ROOM, keep: 45_000, low: 60_000 } });
  l.values.set('ta3-accounting-room-v1', '45000');
  assert.equal(await c.makeRoom(1_000), false); // some 30,000 characters are given back; the line is at 45,000
  assert.equal(at().input.compacted, 1);
});

test('an account switch while the copy is being archived changes nothing', async () => {
  const l = lab(), at = await places.history(l), before = JSON.stringify(at());
  l.retained = record => { l.identity = { owner: 'uid_bob', uid: 'bob', device: 'd1', generation: 2 }; return structuredClone(record); };
  const c = l.now(); await l.press(c, 100).catch(() => {});
  assert.equal(JSON.stringify(at()), before);
  assert.deepEqual(l.patches, []);
});

test('finished changes and later refreshes cost no extra reading of the record on a full device', async () => {
  const run = async count => {
    const l = lab(), c = l.now();
    assert.equal((await l.old().submit(first())).status, 'drained');
    for (let i = 0; i < count; i++) assert.equal((await l.press(c, 100 + i)).status, 'drained');
    const record = l.record(); // the first download was lightened long ago
    record.history[0].input = { compacted: 1, digestV: 1, name: 'hydrate-accounting', digest: 'a'.repeat(64) };
    // Refreshes from the server have the same name as a first download, and a used device has dozens of them.
    const { proposal, ...last } = record.history.at(-1);
    for (let i = 0; i < count; i++) record.history.push({ ...last, id: `refresh_${i}`, input: { name: 'hydrate-accounting', confirmedOnly: true, frame: { entries: [], running: false } } });
    l.values.set(`${BASE}:${OWNER}`, JSON.stringify(record));
    l.fill(3_100); l.values.set('ta3-accounting-room-v1', '3000');
    const parse = JSON.parse; let reads = 0;
    JSON.parse = (...args) => { const value = parse(...args); if (value?.history && value?.queue) reads++; return value; };
    try { assert.equal((await l.press(c, 900)).status, 'storage-full'); } finally { JSON.parse = parse; }
    return reads;
  };
  const few = await run(2), many = await run(14);
  assert.ok(many <= few, `${few} reads with 2 finished changes, ${many} with 14`);
});
