// TASK-120: the accounting record keeps the last room of a full device for presses. Coordinator only, with a storage that counts
// characters like the browser does and really refuses what does not fit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './time-ack.js';
import './accounting-command.js';

const AC = globalThis.AccountingCommand, { BASE, INTAKE, ROOM_SLOT } = AC, { same } = globalThis.TimeAckCore;
const OWNER = 'uid_alice', ROOM = { limit: 100_000, keep: 20_000, minKeep: 6_000, low: 60_000, finish: 3_000 };

function lab({ free = 50_000, room = ROOM, compaction = {}, release = null, grow = 900 } = {}) {
  const values = new Map(), size = () => [...values].reduce((sum, [k, v]) => sum + k.length + v.length, 0);
  const lab = { values, size, writes: [], failWrite: null, failRead: null, reads: 0, afterWrite: null, online: true, server: { entries: {}, fences: {} }, patches: [], released: 0,
    free: () => ROOM.limit - size() };
  const storage = { get length() { return values.size; }, key: i => [...values.keys()][i], getItem: k => { if (lab.failRead?.(k)) throw Error('unreadable key'); if (k === `${BASE}:${OWNER}`) lab.reads++; return values.get(k) ?? null; },
    removeItem: k => { values.delete(k); },
    setItem(k, v) { v = String(v);
      if (lab.failWrite?.(k, v)) throw Object.assign(Error('stopped here'), { name: 'Crash' });
      const old = values.get(k), next = size() + v.length - (old == null ? -k.length : old.length);
      if (next > ROOM.limit) throw Object.assign(Error('real limit'), { name: 'QuotaExceededError' });
      values.set(k, v); lab.writes.push([k, v.length]); lab.afterWrite?.(k, v); } };
  let tail = Promise.resolve(), n = 0;
  lab.identity = { owner: OWNER, uid: 'alice', device: 'd1', generation: 1 };
  // A command writes one entry; its text is what the record keeps, twice, like the app's two forms.
  const stamp = (op, before) => ({ id: op.input.id, text: op.input.text, _csWrite: { v: 1, revision: 1, baseRevision: 0, baseExists: !!before, operationId: op.id } });
  const deps = { storage, identity: () => lab.identity, randomId: () => `command_${++n}`, same, compaction, room, release: release && (owner => release(lab, owner)),
    lock: (_, fn) => { const next = tail.then(fn); tail = next.catch(() => {}); return next; },
    transport: { enforcesAccounting: true, enforcesCancellation: true,
      async inspect() { if (!lab.online) throw Error('offline'); return { entries: structuredClone(lab.server.entries), timeAckCancellations: {} }; },
      async patch(_, patch) { if (!lab.online) throw Error('offline'); lab.patches.push(Object.keys(patch)); lab.onPatch?.();
        for (const [path, value] of Object.entries(patch)) lab.server.entries[path.split('/')[1]] = structuredClone(value);
        return { status: 200, body: patch }; } },
    prepare(op, raw, committed) {
      if (op.input.name === 'hydrate-accounting') return { localOnly: true, projection: { entries: raw.entries, copy: raw.entries }, settledWrites: {} };
      const key = `e_${op.input.id}`, before = raw.entries[key] ?? null;
      return { before: { [`entries/${key}`]: before }, patch: { [`entries/${key}`]: stamp(op, before) }, local: { pad: 'l'.repeat(grow) } };
    },
    project: raw => ({ entries: raw.entries, copy: raw.entries }), apply() {} };
  lab.create = (extra = {}) => AC.createCoordinator({ ...deps, ...extra });
  lab.press = async (c, id, chars = 500) => { try { return await c.submit({ name: 'save-entry', id, text: 't'.repeat(chars) }); } catch (error) { return { error: error.name }; } };
  lab.fill = keep => { values.delete('other'); values.set('other', 'o'.repeat(ROOM.limit - size() - 5 - keep)); };
  lab.record = () => JSON.parse(values.get(`${BASE}:${OWNER}`) || 'null');
  lab.intake = () => [...values.keys()].filter(k => k.startsWith(`${INTAKE}:`));
  lab.waiting = () => lab.intake().length + (lab.record()?.queue.length || 0);
  lab.fill(free);
  return lab;
}
const ids = l => Object.keys(l.server.entries);

test('without the room option nothing changes: the record is written up to the real limit', async () => {
  const l = lab({ free: 4_000, room: null }), c = l.create();
  assert.equal((await l.press(c, 1)).status, 'drained');
  assert.ok(l.free() < ROOM.minKeep);
  assert.equal(l.values.has(ROOM_SLOT), false);
  assert.equal(c.recordRoom(), null);
});

test('a write that would leave less than the kept room waits; the press is stored, survives a restart and is sent once', async () => {
  const l = lab({ free: 26_000 }); let c = l.create();
  let i = 0, result;
  do result = await l.press(c, ++i); while (result.status === 'drained' && i < 50);
  assert.equal(result.status, 'storage-full');
  assert.ok(i > 1, 'it worked before the line');
  assert.ok(l.free() >= ROOM.keep - ROOM.finish - 2_000, `free ${l.free()}`);
  assert.equal(l.values.get(ROOM_SLOT), String(ROOM.keep));
  for (let more = 0; more < 5; more++) assert.equal((await l.press(c, ++i)).status, 'storage-full');
  assert.equal(c.failedCaptureCount(OWNER), 0);
  c = l.create(); // the page is closed and opened again
  assert.equal((await c.drain()).status, 'storage-full');
  const sent = ids(l).length;
  assert.equal(sent + l.waiting(), i, 'every press is on the server or on this device');
  l.fill(80_000);
  assert.equal((await c.drain()).status, 'drained');
  assert.equal(ids(l).length, i);
  assert.equal(l.patches.length, i, 'each was written once');
  assert.deepEqual(l.intake(), []);
  assert.equal(l.values.has(ROOM_SLOT), false, 'with ample room the line is decided anew');
});

test('a device already past the line keeps working with what is left, and still keeps half of it for presses', async () => {
  const l = lab({ free: 16_000 }), c = l.create();
  assert.equal((await l.press(c, 1)).status, 'drained');
  assert.equal((await l.press(c, 2)).status, 'drained');
  const keep = Number(l.values.get(ROOM_SLOT));
  assert.ok(keep >= ROOM.minKeep && keep <= 8_000, String(keep));
  let i = 2, result;
  do result = await l.press(c, ++i); while (result.status === 'drained' && i < 50);
  assert.equal(result.status, 'storage-full');
  assert.ok(l.free() >= keep - keep / 2 - 700, `free ${l.free()}`);
  assert.equal(c.failedCaptureCount(OWNER), 0);
  assert.equal(Number(l.values.get(ROOM_SLOT)), keep, 'the line does not creep');
});

test('a device with less than the smallest room keeps presses instead of sending them', async () => {
  const l = lab({ free: 5_000 }), c = l.create();
  assert.equal((await l.press(c, 1)).status, 'storage-full');
  assert.equal(l.intake().length, 1);
  assert.equal(l.free() > 3_500, true);
});

test('other data growing into the kept room never moves the line, and a smaller record write is never refused', async () => {
  const l = lab({ free: 24_000 }), c = l.create();
  let i = 0;
  while ((await l.press(c, ++i)).status === 'drained' && i < 50);
  l.values.set('ta3-plans', 'p'.repeat(4_000)); // plans, thoughts, settings write as before
  assert.equal((await l.press(c, ++i)).status, 'storage-full');
  assert.equal(l.values.get(ROOM_SLOT), String(ROOM.keep));
  const record = l.record(); record.history[0].note = undefined;
  l.values.delete('ta3-plans');
  l.fill(80_000);
  assert.equal((await c.drain()).status, 'drained');
});

test('when the kept room is used up too, a press is held in the page, is announced as such, and is stored as soon as it fits', async () => {
  const l = lab({ free: 5_000 }), c = l.create();
  let i = 0;
  while (!c.failedCaptureCount(OWNER) && i < 50) await l.press(c, ++i);
  assert.ok(i > 3);
  assert.equal(l.waiting(), i - 1);
  l.fill(80_000 - 5_000);
  assert.equal((await c.drain()).status, 'drained');
  assert.equal(c.failedCaptureCount(OWNER), 0);
  assert.equal(ids(l).length, i);
});

test('a stop between any two storage writes loses nothing and sends nothing twice', async () => {
  // First count the writes of one press, then stop after each of them in turn and start again.
  const count = (() => { const l = lab({ free: 50_000 }); return l.press(l.create(), 1).then(() => l.writes.length); })();
  for (let stop = 0; stop <= await count; stop++) {
    const l = lab({ free: 50_000 }); let writes = 0;
    l.failWrite = () => writes++ >= stop;
    await l.press(l.create(), 1).catch(() => {});
    l.failWrite = null;
    const stored = l.intake().length + (l.record()?.queue.length || 0) + (l.record()?.history.length || 0);
    if (!stored) { assert.equal(stop, 0, 'only a stop before the first write leaves nothing'); assert.deepEqual(ids(l), []); continue; }
    const result = await l.create().drain();
    assert.equal(result.status, 'drained', `stopped after write ${stop}`);
    assert.deepEqual(ids(l), ['e_1']);
    assert.equal(l.server.entries.e_1._csWrite.revision, 1);
    assert.deepEqual(l.intake(), []);
  }
});

test('a command that reached the server is finished on this device although the line is reached', async () => {
  const l = lab({ free: 40_000, grow: 300 }), c = l.create();
  // Other data arrives while the write is on its way: exactly at the line when the answer comes.
  l.onPatch = () => { l.onPatch = null; l.values.set('ta3-plans', 'p'.repeat(l.free() - ROOM.keep + 200)); };
  const result = await l.press(c, 1);
  assert.equal(result.ownApplied, true);
  assert.equal(l.record().queue.length, 0);
  assert.equal(l.values.get(ROOM_SLOT), String(ROOM.keep), 'finishing it does not lower the line');
  assert.equal((await l.press(c, 2)).status, 'storage-full');
  assert.deepEqual(ids(l), ['e_1']);
});

test('two tabs: another tab uses the kept room during a write; both keep their presses and nothing is sent twice', async () => {
  const l = lab({ free: 27_000 }), a = l.create(), b = l.create({ randomId: (() => { let n = 0; return () => `second_tab_${++n}`; })() });
  await Promise.all(Array.from({ length: 12 }, (_, i) => l.press(i % 2 ? a : b, i + 1)));
  assert.equal(a.failedCaptureCount(OWNER) + b.failedCaptureCount(OWNER), 0);
  assert.equal(ids(l).length + l.waiting(), 12);
  l.fill(80_000);
  await Promise.all([a.drain(), b.drain()]);
  assert.equal(ids(l).length, 12);
  assert.equal(l.patches.length, 12);
});

test('heartbeats of a waiting Start never use up the kept room: only the newest stays', async () => {
  const l = lab({ free: 5_000 }), c = l.create();
  const start = await c.submit({ name: 'start-timer', id: 1, text: '', ordinary: { v: 1, kind: 'start' } }, { at: 1_000 });
  assert.equal(start.status, 'storage-full');
  const free = l.free();
  for (let i = 1; i <= 200; i++) await c.observeProvisional(start.capturedId, 1_000 + i);
  assert.equal(l.intake().length, 2);
  assert.ok(free - l.free() < 600);
  assert.equal(c.captures(OWNER).find(item => item.captured.phase === 'provisional-observation').captured.at, 1_200);
  l.fill(80_000); await c.drain();
  assert.equal(l.record().provisionalObserved[start.capturedId], 1_200);
  assert.equal(l.intake().length, 0);
});

test('the page frees its spare copy before anything waits', async () => {
  const l = lab({ free: 21_000, release: lab => { if (!lab.values.delete('ta3-entries')) return false; lab.released++; return true; } }), c = l.create();
  l.values.delete('other'); l.values.set('ta3-entries', 's'.repeat(30_000)); l.values.set('other', 'o'.repeat(ROOM.limit - l.size() - 5 - 20_500));
  assert.equal((await l.press(c, 1)).status, 'drained');
  assert.equal(l.released, 1);
  assert.notEqual(l.values.get(ROOM_SLOT), String(ROOM.minKeep));
});

test('many waiting presses cost one look each, not one rewrite of the record each', async () => {
  const l = lab({ free: 24_000 }), c = l.create();
  let i = 0;
  while ((await l.press(c, ++i)).status === 'drained' && i < 50);
  for (let more = 0; more < 12; more++) await l.press(c, ++i);
  const stringify = JSON.stringify; let records = 0;
  JSON.stringify = (...args) => { if (args[0]?.history && args[0]?.queue) records++; return stringify(...args); };
  try { await c.drain(); } finally { JSON.stringify = stringify; }
  assert.ok(records <= 4, `${records} rewrites`);
});

test('a key of another feature that cannot be read never stops the accounting record', async () => {
  const l = lab(), c = l.create((() => { const values = l.values;
    return { storage: { get length() { return values.size; }, key: i => [...values.keys()][i], removeItem: k => { values.delete(k); },
      setItem: (k, v) => { values.set(k, String(v)); },
      getItem: k => { if (k === 'ta3-broken') throw Error('injected'); return values.get(k) ?? null; } } }; })());
  l.values.set('ta3-broken', 'x'.repeat(100));
  assert.equal((await l.press(c, 1)).status, 'drained');
  assert.deepEqual(ids(l), ['e_1']);
  assert.ok(Number.isFinite(c.recordRoom()));
});

for (const free of [50_000, 12_000]) test(`the line itself cannot be read (${free} free): it counts as not decided and presses are still sent`, async () => {
  const l = lab({ free: 50_000 }), c = l.create();
  assert.equal((await l.press(c, 1)).status, 'drained');
  l.values.set(ROOM_SLOT, '6000'); l.fill(free); l.failRead = k => k === ROOM_SLOT;
  const result = await l.press(c, 2);
  // Below the strict line it waits, stored; it is never thrown away or sent half.
  assert.deepEqual([result.status, l.waiting()], free === 50_000 ? ['drained', 0] : ['storage-full', 1]);
  l.failRead = null;
  assert.equal((await c.drain()).status, 'drained');
  assert.deepEqual(ids(l), ['e_1', 'e_2']);
});

test('a line below the smallest room, or no number at all, is not taken over: presses keep their room', async () => {
  for (const value of ['0', '5999', '-1', 'x', '20001', '99999999999']) {
    const l = lab({ free: 12_000 }), c = l.create();
    l.values.set(ROOM_SLOT, value);
    await l.press(c, 1);
    const line = Number(l.values.get(ROOM_SLOT));
    assert.ok(line >= ROOM.minKeep && line <= ROOM.keep, `${value} became ${line}`);
    assert.ok(l.free() >= ROOM.minKeep, `${value}: ${l.free()} free`);
  }
});

test('a drain says when it ended full, for that account only, and no longer once there is room', async () => {
  const l = lab({ free: 26_000 }), c = l.create();
  assert.equal(c.lastDrainFull(), false);
  let i = 0; while ((await l.press(c, ++i)).status === 'drained' && i < 50);
  assert.equal(c.lastDrainFull(), true);
  assert.equal(c.lastDrainFull('uid_bob'), false);
  const again = l.create(); assert.equal(again.lastDrainFull(), false);
  await again.drain(); assert.equal(again.lastDrainFull(), true);
  l.fill(50_000); await c.drain();
  assert.equal(c.lastDrainFull(), false);
});

test('"ended full" belongs to the account that was full, also when the other account has as many finished changes', async () => {
  const l = lab({ free: 26_000 }), c = l.create();
  let i = 0; while ((await l.press(c, ++i)).status === 'drained' && i < 50);
  assert.equal(c.lastDrainFull(), true);
  // The other account's record on this device stands at the same count.
  l.values.delete('other'); l.identity = { owner: 'uid_bob', uid: 'bob', device: 'd1', generation: 2 };
  while (c.snapshot('uid_bob').generation < l.record().generation && i < 90) await l.press(c, ++i);
  assert.equal(c.snapshot('uid_bob').generation, l.record().generation);
  assert.equal(c.lastDrainFull('uid_bob'), false);
  assert.equal(c.lastDrainFull(OWNER), true);
});

test('a change too large for a device whose record is small: still known as full after an offline try, and over once something is stored', async () => {
  const l = lab({ free: 45_000, grow: 30_000 }), c = l.create();
  assert.equal((await l.press(c, 1)).status, 'storage-full');
  assert.ok(c.recordRoom() > 16_000); assert.deepEqual(c.stuckCaptures(), []); assert.equal(c.lastDrainFull(), true);
  l.online = false; assert.notEqual((await c.drain()).status, 'storage-full'); // no answer: that says nothing about the room
  assert.equal(c.lastDrainFull(), true);
  l.online = true; l.fill(70_000); assert.equal((await l.create().drain()).status, 'drained'); // another tab stores it
  assert.equal(c.lastDrainFull(), false);
});

test('room for a change is asked before it is kept: what can be freed is freed, nothing is captured or sent', async () => {
  const l = lab({ free: 50_000 }), c = l.create();
  await l.press(c, 1); const before = l.values.get(`${BASE}:${OWNER}`);
  assert.equal(await c.makeRoom(16_000), true);
  l.fill(21_000); assert.equal(await c.makeRoom(16_000), false); // the line is 20,000: only 1,000 are left
  assert.equal(l.values.get(`${BASE}:${OWNER}`), before); assert.equal(l.waiting(), 0);
  // Not decided yet: the same half as a waiting press would get. Then a spare copy.
  const late = lab({ free: 12_000 }), d = late.create();
  assert.equal(await d.makeRoom(5_000), true); assert.equal(late.values.get(ROOM_SLOT), '6000');
  const spare = lab({ free: 50_000, release: l => { const had = l.values.has('spare'); l.values.delete('spare'); l.released += had; return had; } }), s = spare.create();
  spare.values.set('spare', 's'.repeat(30_000)); spare.fill(21_000);
  assert.equal(await s.makeRoom(16_000), true); assert.equal(spare.released, 1);
  assert.equal(await lab({ free: 100, room: null }).create().makeRoom(16_000), true);
});

test('room is not freed for an account that was left while it was being freed', async () => {
  const seen = [], l = lab({ free: 21_000, release: (lab, owner) => { seen.push(owner); return false; }, room: ROOM });
  const c = l.create({ lightInput: () => null, retain: async (_, record) => record });
  const asked = c.makeRoom(16_000); // the question waits for the lock; then the person signs in to another account
  l.identity = { owner: 'uid_bob', uid: 'bob', device: 'd1', generation: 2 };
  assert.equal(await asked, false);
  assert.deepEqual(seen, []); assert.equal(l.values.get(ROOM_SLOT), undefined, 'no line is decided either');
});

test('finishing what was sent uses a small part of the kept room, never all of it', async () => {
  for (const [under, status] of [[1_000, 'drained'], [9_000, 'storage-full']]) {
    const l = lab({ free: 50_000 }), c = l.create();
    assert.equal((await l.press(c, 1)).status, 'drained');
    // While the change is on its way, other data of the app uses up part of the kept room.
    l.values.set(ROOM_SLOT, String(ROOM.keep)); l.fill(ROOM.keep + 8_000); l.onPatch = () => { l.fill(ROOM.keep - under); };
    assert.equal((await l.press(c, 2)).status, status, `${under} under the line`);
    assert.ok(l.free() >= ROOM.keep - under - ROOM.finish, `${l.free()} free`);
    l.onPatch = null; l.fill(80_000); assert.equal((await c.drain()).status, 'drained');
    assert.deepEqual([ids(l), l.patches.length], [['e_1', 'e_2'], 2], 'finished later without being sent again');
  }
});

test('several waiting changes are taken over one by one, each against the room that is left after the one before', async () => {
  const l = lab({ free: 50_000 }), c = l.create();
  await l.press(c, 0);
  l.online = false; l.failWrite = k => k === `${BASE}:${OWNER}`; // the record cannot be written: they stay in their own slots
  for (let i = 1; i <= 6; i++) await l.press(c, i, 2_000);
  assert.equal(l.intake().length, 6); l.failWrite = null; l.online = true;
  const slot = l.values.get(l.intake()[0]).length;
  l.values.set(ROOM_SLOT, String(ROOM.keep)); l.fill(ROOM.keep); l.fill(ROOM.keep + 2 * slot + 1_000 - c.recordRoom()); // presses do not count
  assert.equal(c.recordRoom(), 2 * slot + 1_000);
  let tried = 0; const stringify = JSON.stringify;
  JSON.stringify = (...args) => { if (args[0]?.history && args[0]?.queue) tried++; return stringify(...args); };
  try { l.online = false; await c.drain(); } finally { JSON.stringify = stringify; l.online = true; }
  assert.equal(l.record().queue.length, 2); assert.ok(tried <= 3, `${tried} rewrites: what cannot fit any more is not tried`);
  assert.equal(c.stuckCaptures().length, 4);
});

test('with TASK-115: at every storage write on a full device, both tabs are told about every waiting change, also when the record was idle before', async () => {
  const l = lab({ free: 40_000 }), a = l.create(), b = l.create(); let asked = 0, waited = 0, idle = 0;
  // What a full read finds: the queue, the slots, and what this page alone holds.
  const waits = c => !!((l.record()?.queue.length || 0) + l.intake().length + c.failedCaptureCount(OWNER));
  const check = () => { for (const c of [a, b]) { const now = c.waitingSnapshot(OWNER), expected = waits(c); asked++; expected ? waited++ : idle++;
    assert.equal(!!now, expected, `after ${l.writes.length} writes`); if (now) assert.deepEqual(now, c.snapshot(OWNER)); } };
  l.afterWrite = check;
  const remove = l.values.delete.bind(l.values); l.values.delete = key => { const had = remove(key); if (key.startsWith(INTAKE)) check(); return had; };
  let i = 0;
  while ((await l.press(i % 2 ? a : b, ++i)).status === 'drained' && i < 50) check();
  assert.ok(i > 2, 'some were sent before the line'); check();
  assert.equal(await b.makeRoom(16_000), false); check(); // a refusal keeps nothing and hides nothing
  assert.equal(l.waiting(), 1);
  for (let more = 0; more < 3; more++) await l.press(a, ++i);
  l.fill(200); await l.press(a, ++i); // other data used up the kept room too
  assert.ok(a.failedCaptureCount(OWNER) > 0); check();
  l.values.delete('other'); check(); // room again
  for (const c of [a, b]) assert.equal((await c.drain()).status, 'drained');
  check(); assert.equal(waits(a) || waits(b), false);
  assert.equal(ids(l).length, i);
  assert.ok(asked > 100 && waited > 50 && idle > 5, JSON.stringify({ asked, waited, idle }));
});
