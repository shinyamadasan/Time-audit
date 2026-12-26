// TASK-065 (M2): the coordinator's settlement protocol for stale timer commands (design §2.4 / §3), with the classifier
// stubbed so each verdict is exercised directly, plus the mixed-build proof against 7e86d4a's accounting-command.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import './time-ack.js';
import './accounting-command.js';

const { clone, createCoordinator, BASE } = globalThis.AccountingCommand;
const { same, stamp } = globalThis.TimeAckCore;
const BASE_BUILD = '7e86d4a';

function fixture({ verdict = null, retain = true, fence = true, capability = true } = {}) {
  const values = new Map();
  const storage = { get length() { return values.size; }, key: i => [...values.keys()][i],
    getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  const context = { owner: 'uid_alice', uid: 'alice', device: 'a', generation: 1 };
  let raw = { entries: {}, timer: { ownerRoom: 'uid_alice', cursor: 0 } }, count = 0, tail = Promise.resolve();
  const log = { sends: 0, cancels: 0, retained: [], classified: 0, applied: null };
  const state = { verdict, retain, fence, conflict: true };
  const lock = (owner, fn) => { const next = tail.then(fn); tail = next.catch(() => {}); return next; };
  const transport = {
    enforcesAccounting: true, enforcesCancellation: capability,
    async inspect() { return clone(raw); },
    async patch(owner, patch) {
      log.sends++;
      for (const [path, record] of Object.entries(patch)) {
        if (raw.timeAckCancellations?.[record._csWrite.operationId] === true) return { status: 401 };
        const old = path.split('/').reduce((node, part) => node?.[part], raw);
        if ((old?._csWrite?.revision || 0) !== record._csWrite.baseRevision) return { status: 401 };
      }
      for (const [path, record] of Object.entries(patch)) {
        const parts = path.split('/'), child = parts.pop();
        let parent = raw; for (const part of parts) parent = parent[part] ||= {};
        parent[child] = clone(record);
      }
      return { status: 200, body: clone(patch) };
    },
    async cancel(owner, id) { log.cancels++; if (state.fence) (raw.timeAckCancellations ||= {})[id] = true; },
  };
  const deps = { storage, lock, transport, identity: () => context, randomId: () => `command_${++count}`, same,
    prepare(op, original, committed, history, pending, maps = {}) {
      // Timer commands are stale while `state.conflict`; other ops (entries only) plan normally.
      if (op.input.timerCommand && state.conflict && !op.replan) return { status: 'conflict', reason: 'ordinary-timer-source-changed' };
      const before = Object.fromEntries(Object.keys(op.input.records).map(path => [path, path.split('/').reduce((node, part) => node?.[part], original) ?? null]));
      return { before, patch: Object.fromEntries(Object.entries(op.input.records).map(([path, value]) => [path, stamp(before[path], value, op.id)])),
        local: { cursor: op.input.cursor, held: maps.held || [] } };
    },
    project(current, op) { return { raw: current, ...op.proposal.local }; },
    apply(value) { log.applied = value; },
    classify(op) { log.classified++; return typeof state.verdict === 'function' ? state.verdict(op) : clone(state.verdict); },
    domain: op => op.input.domain || ['*'],
    // The page's IndexedDB slot: returns the copy READ BACK (the coordinator compares it byte for byte), or null.
    async retain(owner, record, slot) { log.retained.push({ ...clone(record), __slot: slot });
      const result = typeof state.retain === 'function' ? state.retain(record, slot) : state.retain;
      return result === true ? clone(record) : result === false ? null : result; },
    settleProjection(current) { return { raw: current, settled: true }; },
  };
  return { storage, values, deps, transport, log, state, create: () => createCoordinator(deps),
    get raw() { return raw; }, set raw(value) { raw = value; },
    envelope: () => JSON.parse(values.get(`${BASE}:uid_alice`)) };
}
const startInput = (extra = {}) => ({ name: 'start-timer', timerCommand: true, domain: ['timer'],
  records: { timer: { ownerRoom: 'uid_alice', cursor: 5 } }, cursor: 5, ...extra });
const entryInput = (id, extra = {}) => ({ name: 'scheduled-log', domain: [`entries/${id}`],
  records: { [`entries/${id}`]: { id, ts: 10, tsStart: 0 } }, cursor: 1, ...extra });
const SUPERSEDED = { v: 1, outcome: 'superseded', reason: 'start-overtaken', proof: 'N1', span: [1, 2], uncovered: null };
const HELD = { v: 1, outcome: 'held', reason: 'session-ended-elsewhere', proof: 'N1', domain: ['timer', 'entries/e_9'], span: [1, 2], uncovered: [1, 2] };

test('superseded: archived and read back first, then marker, fence and fenced-reconciled with no timer or entry write', async () => {
  const f = fixture({ verdict: SUPERSEDED }), c = f.create();
  await c.submit(startInput(), { at: 100 });
  const state = f.envelope();
  assert.deepEqual(state.queue, []);
  const settled = state.history.at(-1);
  assert.equal(settled.phase, 'fenced-reconciled'); assert.equal(settled.resolution, 'superseded-command'); // not an ordinary Start
  assert.deepEqual(settled.settledWrites, {});
  assert.equal(f.log.sends, 0); assert.equal(f.log.cancels, 1);
  assert.equal(f.raw.timeAckCancellations[settled.id], true);
  assert.deepEqual(f.raw.timer, { ownerRoom: 'uid_alice', cursor: 0 });
  // The exact original in its own slot first, then the record carrying it with its evidence.
  assert.deepEqual(f.log.retained.map(item => item.__slot), ['original', 'evidence']);
  assert.equal(JSON.stringify(settled.evidence.originalOperation), JSON.stringify((({ __slot, ...rest }) => rest)(f.log.retained[0])));
  assert.deepEqual(f.log.retained[1].evidence, settled.evidence);
  assert.equal(settled.evidence.originalOperation.id, settled.id);
  assert.equal(settled.evidence.automatic, true);
  assert.deepEqual(settled.evidence.classification.reason, 'start-overtaken');
});

for (const fault of ['archive-refused', 'capability-unproven']) {
  test(`${fault}: nothing changes beyond today's conflict (no evidence, no fence, no send)`, async () => {
    const f = fixture({ verdict: SUPERSEDED, retain: fault !== 'archive-refused', capability: fault !== 'capability-unproven' }), c = f.create();
    await c.submit(startInput(), { at: 100 });
    const op = f.envelope().queue[0];
    assert.equal(op.phase, 'conflict'); assert.equal(op.reason, 'ordinary-timer-source-changed');
    assert.equal(op.resolution, undefined); assert.equal(op.evidence, undefined); assert.equal(op.hold, undefined);
    assert.equal(f.log.sends, 0); assert.equal(f.log.cancels, 0);
    assert.equal(f.raw.timeAckCancellations, undefined);
    assert.equal(f.envelope().history.length, 0);
  });
}

test('fence unconfirmed: the durable marker is kept and a NEW coordinator (reload) resumes to exactly one settlement', async () => {
  const f = fixture({ verdict: SUPERSEDED, fence: false }), c = f.create();
  await c.submit(startInput(), { at: 100 });
  const marked = f.envelope().queue[0];
  assert.equal(marked.resolution, 'superseded-command');
  assert.equal(marked.replannable, false);
  const evidence = clone(marked.evidence);
  f.state.fence = true; f.state.verdict = () => { throw Error('a resumed settlement must not re-classify'); };
  const reloaded = f.create();
  await reloaded.drain(); await reloaded.drain();
  const state = f.envelope();
  assert.deepEqual(state.queue, []);
  assert.equal(state.history.filter(op => op.id === marked.id).length, 1);
  assert.deepEqual(state.history.at(-1).evidence, evidence);
  assert.equal(f.log.sends, 0);
});

test('held: archived first, kept in the queue (never sent), skipped by drain; a disjoint dependent settles, an overlapping one is held', async () => {
  const f = fixture({ verdict: HELD }), c = f.create();
  await c.submit(startInput(), { at: 100 });
  const held = f.envelope().queue[0];
  assert.equal(held.phase, 'conflict'); assert.equal(held.replannable, false);
  assert.deepEqual({ reason: held.hold.reason, domain: held.hold.domain, uncovered: held.hold.uncovered },
    { reason: 'session-ended-elsewhere', domain: ['timer', 'entries/e_9'], uncovered: [1, 2] });
  assert.equal(f.log.retained.length, 1); assert.equal(f.log.retained[0].hold, undefined); // the ORIGINAL bytes
  assert.equal(f.log.sends, 0); assert.equal(f.log.cancels, 0);
  // A dependent touching other paths proceeds; one touching the held domain is held, not sent.
  f.state.verdict = null;
  await c.submit(entryInput('e_1'), { at: 101, dependsOn: held.id });
  await c.submit(entryInput('e_9', { domain: ['entries/e_9'] }), { at: 102, dependsOn: held.id });
  await c.drain();
  const state = f.envelope();
  assert.ok(state.history.some(op => op.input.records['entries/e_1'] && op.phase === 'local-applied'));
  assert.deepEqual(Object.keys(f.raw.entries), ['e_1']);
  const blocked = state.queue.find(op => op.input.records?.['entries/e_9']);
  assert.equal(blocked.hold.reason, 'held-predecessor');
  assert.equal(state.queue.find(op => op.id === held.id).hold.reason, 'session-ended-elsewhere');
  // Drain is not stuck behind it: everything left is held, and a new independent command still settles.
  assert.ok(f.envelope().queue.every(op => op.hold));
  await c.submit(entryInput('e_2'), { at: 103 });
  assert.ok(Object.hasOwn(f.raw.entries, 'e_2'));
});

test('held with archive refused: the command is left exactly as it was (no hold field)', async () => {
  const f = fixture({ verdict: HELD, retain: false }), c = f.create();
  await c.submit(startInput(), { at: 100 });
  const op = f.envelope().queue[0];
  assert.equal(op.hold, undefined); assert.equal(op.phase, 'conflict');
});

test('resolveHeld: Archive settles through the fence with the user disposition; Logged needs its kept:<id> log first', async () => {
  const f = fixture({ verdict: HELD }), c = f.create();
  await c.submit(startInput(), { at: 100 });
  const id = f.envelope().queue[0].id;
  assert.deepEqual(await c.resolveHeld(id, 'logged-by-user'), { status: 'resolution-unavailable', reason: 'logged-time-unconfirmed', retained: true });
  assert.equal((await c.resolveHeld(id, 'delete')).status, 'resolution-unavailable');
  const result = await c.resolveHeld(id, 'archived-by-user');
  assert.equal(result.status, 'fenced-reconciled');
  const settled = f.envelope().history.find(op => op.id === id);
  assert.deepEqual({ disposition: settled.evidence.disposition, automatic: settled.evidence.automatic }, { disposition: 'archived-by-user', automatic: false });
  assert.equal(f.raw.timeAckCancellations[id], true);
  // The archived copy is the ORIGINAL (pre-hold) record, byte for byte, plus its evidence.
  const strip = ({ __slot, ...rest }) => rest;
  const { evidence, resolution, ...archivedOriginal } = strip(f.log.retained.at(-1));
  assert.equal(JSON.stringify(archivedOriginal), JSON.stringify(strip(f.log.retained[0])));
  assert.equal(JSON.stringify(evidence.originalOperation), JSON.stringify(strip(f.log.retained[0])));
  assert.equal(resolution, 'superseded-command');
  assert.deepEqual(f.envelope().queue, []);
});

test('the kill switch (no classify) keeps the pre-M2 behaviour: a conflict stays a conflict', async () => {
  const f = fixture({ verdict: SUPERSEDED });
  f.deps.classify = null;
  const c = f.create();
  await c.submit(startInput(), { at: 100 });
  const op = f.envelope().queue[0];
  assert.equal(op.phase, 'conflict'); assert.equal(op.evidence, undefined);
  assert.equal(f.log.retained.length, 0); assert.equal(f.log.cancels, 0);
});

// ---- Mixed builds: 7e86d4a's coordinator over storage this build wrote. -----------------------------------------------
function baseBuildCoordinatorModule() {
  execFileSync('git', ['cat-file', '-e', `${BASE_BUILD}^{commit}`]); // fail loudly when the base commit is missing
  const sandbox = vm.createContext({ setTimeout, clearTimeout, AbortController, URL, crypto: globalThis.crypto, console, structuredClone });
  for (const file of ['time-ack.js', 'accounting-command.js']) {
    vm.runInContext(execFileSync('git', ['show', `${BASE_BUILD}:${file}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }), sandbox, { filename: `${BASE_BUILD}:${file}` });
  }
  return sandbox.AccountingCommand;
}

test('7e86d4a reads an envelope holding M2 superseded history and a held command, and never sends the held command', async () => {
  const f = fixture({ verdict: SUPERSEDED }), c = f.create();
  await c.submit(startInput(), { at: 100 });                              // archived automatically (history)
  f.state.verdict = HELD;
  await c.submit(startInput({ cursor: 6, records: { timer: { ownerRoom: 'uid_alice', cursor: 6 } } }), { at: 200 }); // held (queue)
  const written = f.values.get(`${BASE}:uid_alice`);
  const heldId = f.envelope().queue[0].id;
  const Old = baseBuildCoordinatorModule();
  assert.equal(Old.BASE, BASE);
  let oldSends = 0, oldCancels = 0, oldPrepares = 0;
  const old = Old.createCoordinator({ ...f.deps, classify: undefined, domain: undefined, retain: undefined, settleProjection: undefined,
    transport: { ...f.transport, async patch(...args) { oldSends++; return f.transport.patch(...args); }, async cancel(...args) { oldCancels++; return f.transport.cancel(...args); } },
    prepare(...args) { oldPrepares++; return f.deps.prepare(...args); } });
  const snapshot = old.snapshot('uid_alice');
  assert.equal(JSON.stringify(snapshot), JSON.stringify(JSON.parse(written)));
  await old.drain(); await old.drain();
  assert.equal(oldSends, 0); assert.equal(oldCancels, 0);
  assert.equal(f.raw.timeAckCancellations?.[heldId], undefined);
  assert.deepEqual(f.raw.timer, { ownerRoom: 'uid_alice', cursor: 0 });
  // Nothing the old build wrote is lost to M2: the held command is still held, its history intact.
  const back = f.create();
  await back.drain();
  const state = f.envelope();
  assert.equal(state.queue.find(op => op.id === heldId).hold.reason, 'session-ended-elsewhere');
  assert.ok(state.history.some(op => op.evidence?.automatic));
  assert.equal(oldPrepares, 0); // the old build never re-plans a conflict that is not replannable
});

// ── TASK-065 rework: review must-fix 1 (byte-exact read-back on EVERY automatic path) and must-fix 3/6 ──────────────
const dropNull = record => { const copy = clone(record); delete copy.dependsOn; return copy; }; // the reviewer's fault
const shiftAt = record => ({ ...clone(record), at: record.at + 1 });
for (const [fault, mutate] of [['structural (explicit dependsOn:null dropped)', dropNull], ['field value (at changed)', shiftAt]]) {
  for (const [path, verdict] of [['superseded', SUPERSEDED], ['held', HELD]]) {
    test(`must-fix 1: ${path} with a ${fault} read-back changes nothing and writes no fence`, async () => {
      const f = fixture({ verdict, retain: record => mutate(record) }), c = f.create();
      await c.submit(startInput(), { at: 100 });
      const op = f.envelope().queue[0];
      assert.equal(op.phase, 'conflict'); assert.equal(op.reason, 'ordinary-timer-source-changed');
      assert.equal(op.hold, undefined); assert.equal(op.evidence, undefined); assert.equal(op.resolution, undefined);
      assert.equal(f.log.cancels, 0); assert.equal(f.raw.timeAckCancellations, undefined); assert.equal(f.log.sends, 0);
    });
  }
  test(`must-fix 1: rebase with a ${fault} read-back is not planned or sent`, async () => {
    const f = fixture({ verdict: { v: 1, outcome: 'rebase', reason: 'time-neutral-change', proof: 'N1' }, retain: record => mutate(record) }), c = f.create();
    await c.submit(startInput(), { at: 100 });
    const op = f.envelope().queue[0];
    assert.equal(op.phase, 'conflict'); assert.equal(op.proposal, undefined); assert.equal(f.log.sends, 0);
    f.state.retain = true; // a good archive: the same intent is now planned on R and sent once
    await c.drain();
    assert.equal(f.log.sends, 1); assert.deepEqual(f.envelope().queue, []);
    assert.equal(f.log.retained.find(item => item.__slot === 'original').id, op.id);
  });
  test(`must-fix 1: an op found applied on the server is not adopted with a ${fault} read-back`, async () => {
    const f = fixture({ verdict: { v: 1, outcome: 'applied', reason: 'operation-on-server', proof: 'L-id' }, retain: record => mutate(record) });
    f.state.conflict = false;
    const c = f.create(), realPatch = f.transport.patch;
    f.transport.patch = async () => { throw Error('reply lost'); };
    await c.submit(startInput(), { at: 100 });
    const op = f.envelope().queue[0];
    assert.equal(op.phase, 'unknown');
    // The write landed, then a peer re-stamped: the server now differs from both the before and the patch.
    f.raw = { ...f.raw, timer: stamp(stamp(f.raw.timer, { ownerRoom: 'uid_alice', cursor: 5 }, op.id), { ownerRoom: 'uid_alice', cursor: 6 }, 'op_peer_000001') };
    f.transport.patch = realPatch;
    const before = JSON.stringify(f.envelope().queue[0]);
    await c.drain();
    assert.equal(JSON.stringify(f.envelope().queue[0]), before, 'unchanged without an exact archive copy');
    f.state.retain = true;
    await c.drain();
    assert.deepEqual(f.envelope().queue, []);
    assert.equal(f.envelope().history.find(item => item.id === op.id).authority, 'operation-landed');
  });
}

test('must-fix 1: an offline drain leaves a retained stale command byte-identical (reason not rewritten)', async () => {
  const f = fixture({ verdict: null }), c = f.create();
  await c.submit(startInput(), { at: 100 });
  const before = JSON.stringify(f.envelope().queue[0]);
  f.transport.inspect = async () => { throw Error('offline'); };
  const result = await c.drain();
  assert.equal(result.reason, 'inspection-unconfirmed');
  assert.equal(JSON.stringify(f.envelope().queue[0]), before);
});

test('must-fix 3: "logged-by-user" resolves a held command only when a fresh read shows its whole span covered', async () => {
  const f = fixture({ verdict: HELD });
  let gaps = [[1, 2]];
  f.deps.uncovered = () => clone(gaps);
  const c = f.create();
  await c.submit(startInput(), { at: 100 });
  const id = f.envelope().queue[0].id;
  // A local-applied kept:<id> log exists (as "Log this time" leaves it), but the span is not yet covered on the server.
  const state = f.envelope();
  state.history.push({ ...clone(state.queue[0]), id: 'command_kept_1', eventKey: `kept:${id}:1-2`, phase: 'local-applied', hold: undefined });
  f.values.set(`${BASE}:uid_alice`, JSON.stringify(state));
  assert.equal((await c.resolveHeld(id, 'logged-by-user')).reason, 'span-not-covered');
  assert.equal(f.envelope().queue[0].id, id);
  gaps = [];
  assert.equal((await c.resolveHeld(id, 'logged-by-user')).status, 'fenced-reconciled');
  assert.equal(f.envelope().history.find(op => op.id === id).evidence.disposition, 'logged-by-user');
});

test('must-fix 3: a crash between the confirmed log and the fence resumes on the next drain (reload)', async () => {
  const f = fixture({ verdict: HELD });
  f.deps.uncovered = () => [];
  let c = f.create();
  await c.submit(startInput(), { at: 100 });
  const id = f.envelope().queue[0].id, state = f.envelope();
  state.history.push({ ...clone(state.queue[0]), id: 'command_kept_1', eventKey: `kept:${id}:1-2`, phase: 'local-applied', hold: undefined });
  f.values.set(`${BASE}:uid_alice`, JSON.stringify(state));
  c = f.create(); // reload: a new coordinator, no explicit resolution call
  await c.drain();
  assert.deepEqual(f.envelope().queue, []);
  assert.equal(f.envelope().history.find(op => op.id === id).evidence.disposition, 'logged-by-user');
});

test('must-fix 6: Keep server version is refused under the lock for a held head and for a command the page declares ineligible', async () => {
  const f = fixture({ verdict: null });
  f.deps.cancellable = op => !op.input.timerCommand;
  const c = f.create();
  await c.submit(startInput(), { at: 100 });
  const id = f.envelope().queue[0].id;
  assert.equal((await c.cancel(id)).reason, 'keep-server-not-offered');
  assert.equal(f.log.cancels, 0); assert.equal(f.envelope().queue[0].phase, 'conflict');
  const g = fixture({ verdict: HELD }), d = g.create();
  await d.submit(startInput(), { at: 100 });
  assert.equal((await d.cancel(g.envelope().queue[0].id)).reason, 'held-command');
  assert.equal(g.log.cancels, 0);
});

test('must-fix 4: a sealed, never-sent command whose basis moved is re-planned (same op id) instead of trapped', async () => {
  const f = fixture({ verdict: { v: 1, outcome: 'rebase', reason: 'same-session', proof: 'N1' } });
  f.state.conflict = false;
  const c = f.create();
  // Capture and seal, but lose the send (crash between seal and PATCH): attempts stays 0.
  const realPatch = f.transport.patch;
  f.transport.patch = async () => { throw Error('crash before send'); };
  await c.submit(startInput(), { at: 100 });
  const state = f.envelope(), op = state.queue[0];
  assert.equal(op.phase, 'unknown');
  op.phase = 'sealed'; op.attempts = 0; f.values.set(`${BASE}:uid_alice`, JSON.stringify(state));
  f.raw = { ...f.raw, timer: stamp(f.raw.timer, { ownerRoom: 'uid_alice', cursor: 1 }, 'op_ping_owner') }; // a ping moved the basis
  f.transport.patch = realPatch;
  await f.create().drain();
  assert.deepEqual(f.envelope().queue, []);
  assert.equal(f.raw.timer._csWrite.operationId, op.id);
  assert.equal(f.log.retained.find(item => item.__slot === 'original').id, op.id);
});

// ── MF6 owner decision (2026-12-09): the backed-up "Keep server version" for an UNCLASSIFIED timer command ───────────────
const BACKED_UP = op => op.input.timerCommand ? 'backed-up' : true;
async function unclassifiedWithDependents() {
  const f = fixture({ verdict: null });
  f.deps.cancellable = BACKED_UP;
  f.deps.spanOf = op => op.input.span || null;
  f.deps.uncovered = span => [span];
  const c = f.create();
  await c.submit(startInput({ span: [100, 160] }), { at: 100 });
  const id = f.envelope().queue[0].id;
  await c.submit(entryInput('e_1'), { at: 101, dependsOn: id });                                     // disjoint paths
  await c.submit(startInput({ cursor: 7, records: { timer: { ownerRoom: 'uid_alice', cursor: 7 } } }), { at: 102, dependsOn: id }); // same paths
  return { f, c, id };
}

test('MF6 fallback: originals (command + every dependent) are archived byte-exact BEFORE the fence; the device follows the server', async () => {
  const { f, c, id } = await unclassifiedWithDependents();
  assert.equal(c.verdictOf(id), null, 'M2 could not classify it');
  const before = f.envelope(), originals = before.queue.map(op => JSON.stringify(op));
  assert.equal(before.queue.length, 3);
  let retainedAtFence = null;
  const fence = f.transport.cancel;
  f.transport.cancel = async (...args) => { retainedAtFence ??= f.log.retained.filter(item => item.__slot === 'original').map(item => item.id); return fence(...args); };
  const result = await c.cancel(id);
  assert.equal(result.status, 'fenced-reconciled');
  // Every original (the command, then each dependent) stored before the only server write; the settlement re-stores
  // the command's own original once more, as every automatic settlement does.
  assert.deepEqual(retainedAtFence, [...before.queue.map(op => op.id), id], 'every original stored before the only server write');
  for (const original of originals) {
    const copy = f.log.retained.find(item => item.__slot === 'original' && item.id === JSON.parse(original).id);
    assert.equal(JSON.stringify((({ __slot, ...rest }) => rest)(copy)), original);
  }
  const settled = f.envelope().history.find(op => op.id === id);
  assert.equal(settled.phase, 'fenced-reconciled'); assert.deepEqual(settled.settledWrites, {});
  assert.equal(settled.evidence.disposition, 'kept-server-by-user'); assert.equal(settled.evidence.automatic, false);
  assert.equal(JSON.stringify(settled.evidence.originalOperation), originals[0]);
  assert.deepEqual(settled.evidence.classification.dependents, before.queue.slice(1).map(op => op.id));
  assert.deepEqual(settled.evidence.classification.span, [100, 160]);
  assert.equal(f.raw.timeAckCancellations[id], true);
  assert.deepEqual(f.raw.timer, { ownerRoom: 'uid_alice', cursor: 0 }, 'nothing of the discarded command written');
  assert.equal(f.log.sends, 0);
  // Dependents are planned again on their own against R. One that does not need the discarded command lands once. One
  // whose basis was that command's result conflicts and is classified by its own row (here: held), never sent on it.
  f.state.verdict = op => op.input.records?.timer?.cursor === 7 ? HELD : null;
  await c.drain();
  const state = f.envelope();
  assert.deepEqual(Object.keys(f.raw.entries), ['e_1']); assert.equal(f.log.sends, 1);
  const held = state.queue.find(op => op.id === before.queue[2].id);
  assert.equal(held.hold.reason, HELD.reason);
  assert.deepEqual(f.raw.timer, { ownerRoom: 'uid_alice', cursor: 0 });
  await c.drain();
  assert.equal(f.log.sends, 1, 'a held dependent is never re-sent');
});

for (const [fault, arrange, reason] of [
  ['offline (the fresh read fails)', f => { f.transport.inspect = async () => { throw Error('offline'); }; }, 'inspection-unconfirmed'],
  ['a dependent\'s archive copy differs', (f, ids) => { f.state.retain = (record, slot) => slot === 'original' && record.id === ids[2] ? { ...clone(record), at: 0 } : clone(record); }, 'archive-unconfirmed'],
  ['IndexedDB unavailable', f => { f.state.retain = false; }, 'archive-unconfirmed'],
  ['M2 classifies it now', f => { f.state.verdict = SUPERSEDED; }, 'classified'],
]) {
  test(`MF6 fallback refused when ${fault}: the envelope is byte-identical and no fence is written`, async () => {
    const { f, c, id } = await unclassifiedWithDependents();
    const ids = f.envelope().queue.map(op => op.id), before = f.values.get(`${BASE}:uid_alice`);
    arrange(f, ids);
    const result = await c.cancel(id);
    assert.equal(result.status, 'resolution-unavailable'); assert.equal(result.reason, reason);
    assert.equal(f.values.get(`${BASE}:uid_alice`), before);
    assert.equal(f.log.cancels, 0); assert.equal(f.raw.timeAckCancellations, undefined); assert.equal(f.log.sends, 0);
  });
}

test('MF6 fallback is refused for a command that can simply be sent as pressed (lost reply, unchanged server)', async () => {
  const f = fixture({ verdict: null }); f.state.conflict = false; f.deps.cancellable = BACKED_UP;
  const c = f.create(), realPatch = f.transport.patch;
  f.transport.patch = async () => { throw Error('offline'); };
  await c.submit(startInput(), { at: 100 });
  const op = f.envelope().queue[0], before = f.values.get(`${BASE}:uid_alice`);
  assert.equal(op.reason, 'write-unconfirmed');
  f.transport.patch = realPatch;
  assert.equal((await c.cancel(op.id)).reason, 'sendable');
  assert.equal(f.values.get(`${BASE}:uid_alice`), before); assert.equal(f.log.cancels, 0);
});

test('MF6 fallback adopts a command whose own write is on the server (applied), never discards it, and writes no fence', async () => {
  const f = fixture({ verdict: null }); f.state.conflict = false; f.deps.cancellable = BACKED_UP;
  const c = f.create(), realPatch = f.transport.patch;
  f.transport.patch = async (...args) => { await realPatch(...args); throw Error('reply lost'); };
  await c.submit(startInput(), { at: 100 });
  const op = f.envelope().queue[0];
  f.transport.patch = realPatch;
  const result = await c.cancel(op.id);
  assert.equal(result.status, 'applied');
  assert.equal(f.envelope().history.find(item => item.id === op.id).phase, 'local-applied');
  assert.equal(f.log.cancels, 0); assert.equal(f.raw.timer._csWrite.operationId, op.id);
  assert.equal(f.log.retained.filter(item => item.__slot === 'original')[0].id, op.id);
});

test('MF6 fallback: 7e86d4a reads the envelope it leaves (kept-server history + held dependent) and sends nothing for them', async () => {
  const { f, c, id } = await unclassifiedWithDependents();
  await c.cancel(id);
  f.state.verdict = op => op.input.records?.timer?.cursor === 7 ? HELD : null;
  await c.drain();
  const heldId = f.envelope().queue.find(op => op.hold)?.id;
  assert.ok(heldId);
  const written = f.values.get(`${BASE}:uid_alice`), sendsBefore = f.log.sends;
  const Old = baseBuildCoordinatorModule();
  let oldSends = 0;
  const old = Old.createCoordinator({ ...f.deps, classify: undefined, domain: undefined, retain: undefined, settleProjection: undefined,
    cancellable: undefined, spanOf: undefined, uncovered: undefined,
    transport: { ...f.transport, async patch(...args) { oldSends++; return f.transport.patch(...args); } } });
  assert.equal(JSON.stringify(old.snapshot('uid_alice')), JSON.stringify(JSON.parse(written)));
  await old.drain(); await old.drain();
  assert.equal(oldSends, 0); assert.equal(f.log.sends, sendsBefore);
  assert.equal(f.raw.timeAckCancellations?.[heldId], undefined);
  assert.equal(f.envelope().history.find(op => op.id === id).evidence.disposition, 'kept-server-by-user');
});

// ── TASK-066 (owner 2026-12-09): automatic recovery of conflicts the classifier leaves unclassified ──────────────────
const COVERED = { v: 1, outcome: 'superseded', reason: 'unclassified-covered', proof: 'N1', span: [100, 160], gaps: [], uncovered: null };
const CLOCK = { v: 1, outcome: 'held', reason: 'clock-behind', proof: 'N1', domain: ['timer'], span: [100, 160] };
function recovering(result, options = {}) {
  const f = fixture({ verdict: null, ...options }), calls = [];
  f.deps.cancellable = BACKED_UP;
  f.deps.spanOf = op => op.input.span || null;
  f.deps.recover = (op, raw, ctx) => { calls.push({ id: op.id, ctx: clone(ctx) }); return typeof result === 'function' ? result(op) : clone(result); };
  return { f, calls };
}

test('TASK-066: an unclassified conflict proven covered is archived byte-exact BEFORE the fence and settled automatically (no send)', async () => {
  const { f, calls } = recovering(COVERED), c = f.create();
  const cancel = f.transport.cancel, retainedAtFence = [];
  f.transport.cancel = async (...args) => { retainedAtFence.push(f.log.retained.length); return cancel(...args); };
  const captured = [];
  await c.submit(startInput({ span: [100, 160] }), { at: 100, onCaptured: op => captured.push(op) });
  const id = captured[0].id;
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].ctx, { reason: 'ordinary-timer-source-changed', span: [100, 160], observedAt: null });
  const settled = f.envelope().history.find(op => op.id === id);
  assert.equal(settled.phase, 'fenced-reconciled');
  assert.deepEqual({ reason: settled.evidence.classification.reason, automatic: settled.evidence.automatic, disposition: settled.evidence.disposition },
    { reason: 'unclassified-covered', automatic: true, disposition: 'archived-unconfirmed-attempt' });
  assert.deepEqual(settled.settledWrites, {});
  assert.ok(retainedAtFence[0] >= 1, 'the original copy was read back before the fence');
  assert.equal(f.log.retained[0].__slot, 'original');
  const { __slot, ...firstCopy } = f.log.retained[0];
  assert.equal(JSON.stringify(firstCopy), JSON.stringify(settled.evidence.originalOperation));
  assert.equal(f.raw.timeAckCancellations[id], true);
  assert.equal(f.log.sends, 0);
  assert.deepEqual(f.raw.timer, { ownerRoom: 'uid_alice', cursor: 0 });
  assert.deepEqual(f.envelope().queue, []);
  assert.equal(c.verdictOf(id), 'superseded');
});

test('TASK-066: a reversed-clock conflict is held (archived first, queue, no fence) and blocks nothing after it', async () => {
  const { f } = recovering(CLOCK), c = f.create();
  await c.submit(startInput({ span: [100, 160] }), { at: 100 });
  const held = f.envelope().queue[0];
  assert.equal(held.hold.reason, 'clock-behind');
  assert.equal(held.phase, 'conflict'); assert.equal(held.replannable, false);
  assert.equal(f.log.retained[0].__slot, 'original');
  assert.equal(f.log.cancels, 0); assert.equal(f.raw.timeAckCancellations, undefined);
  // Unrelated work afterwards (no dependency on the held command) lands.
  const result = await c.submit(entryInput('e_1'), { at: 101 });
  assert.equal(result.ownApplied, true);
  assert.equal(f.log.sends, 1);
  // Held: never "Keep server version" (it has Archive), refused under the lock with no fence.
  assert.notEqual((await c.cancel(held.id)).status, 'fenced-reconciled');
  assert.equal(f.raw.timeAckCancellations?.[held.id], undefined);
  // Archive settles it through the fence; nothing else is written.
  assert.equal((await c.resolveHeld(held.id, 'archived-by-user')).status, 'fenced-reconciled');
  assert.deepEqual(f.envelope().queue, []);
});

test('TASK-066: an archive that cannot be verified changes nothing and leaves the backed-up fallback available', async () => {
  const { f } = recovering(COVERED, { retain: false }), c = f.create();
  await c.submit(startInput({ span: [100, 160] }), { at: 100 });
  const op = f.envelope().queue[0];
  assert.equal(op.phase, 'conflict'); assert.equal(op.reason, 'ordinary-timer-source-changed');
  assert.equal(op.evidence, undefined); assert.equal(op.hold, undefined);
  assert.equal(f.log.cancels, 0);
  assert.equal(c.verdictOf(op.id), null, 'still unclassified for the page: "Keep server version" (backed up) is offered');
  const held = recovering(CLOCK, { retain: false }), c2 = held.f.create();
  await c2.submit(startInput(), { at: 100 });
  assert.equal(held.f.envelope().queue[0].hold, undefined);
  assert.equal(c2.verdictOf(held.f.envelope().queue[0].id), null);
});

test('TASK-066: recover returning null, or the kill switch, keeps the previous behaviour exactly', async () => {
  const { f, calls } = recovering(null), c = f.create();
  await c.submit(startInput(), { at: 100 });
  assert.equal(calls.length, 1);
  const op = f.envelope().queue[0];
  assert.deepEqual([op.phase, op.reason, op.hold, op.evidence], ['conflict', 'ordinary-timer-source-changed', undefined, undefined]);
  assert.equal(f.log.retained.length, 0);
  const off = recovering(COVERED);
  off.f.deps.classify = null;                                   // ta3-accounting-flag-no-auto-settle
  const c2 = off.f.create();
  await c2.submit(startInput(), { at: 100 });
  assert.equal(off.calls.length, 0);
  assert.equal(off.f.envelope().queue[0].phase, 'conflict');
  assert.equal(off.f.log.retained.length, 0);
});

test('TASK-066: 7e86d4a reads an envelope holding an automatically recovered command and a clock hold, and sends nothing for them', async () => {
  const { f } = recovering(op => op.input.cursor === 5 ? COVERED : CLOCK), c = f.create();
  await c.submit(startInput({ span: [100, 160] }), { at: 100 });
  await c.submit(startInput({ cursor: 6, records: { timer: { ownerRoom: 'uid_alice', cursor: 6 } } }), { at: 200 });
  const written = f.values.get(`${BASE}:uid_alice`), heldId = f.envelope().queue[0].id;
  assert.equal(f.envelope().queue[0].hold.reason, 'clock-behind');
  const Old = baseBuildCoordinatorModule();
  let oldSends = 0, oldCancels = 0;
  const old = Old.createCoordinator({ ...f.deps, classify: undefined, domain: undefined, retain: undefined, settleProjection: undefined, recover: undefined,
    transport: { ...f.transport, async patch(...args) { oldSends++; return f.transport.patch(...args); }, async cancel(...args) { oldCancels++; return f.transport.cancel(...args); } } });
  assert.equal(JSON.stringify(old.snapshot('uid_alice')), JSON.stringify(JSON.parse(written)));
  await old.drain(); await old.drain();
  assert.equal(oldSends, 0); assert.equal(oldCancels, 0);
  assert.deepEqual(f.raw.timer, { ownerRoom: 'uid_alice', cursor: 0 });
  const back = f.create(); await back.drain();
  assert.equal(f.envelope().queue.find(op => op.id === heldId).hold.reason, 'clock-behind');
  assert.ok(f.envelope().history.some(op => op.evidence?.classification?.reason === 'unclassified-covered'));
});

// TASK-128 (DECISIONS #85): what waits behind a press another device overtook, and a Focus another device changed.
const ordinary128 = (kind, cursor) => startInput({ cursor, ordinary: { v: 1, kind }, records: { timer: { ownerRoom: 'uid_alice', cursor } } });
test('TASK-128: a Start behind a held press is asked for itself (sent, or held with its own span); a Stop there is held unseen as before', async () => {
  const f = fixture({ verdict: HELD }), c = f.create();
  await c.submit(ordinary128('stop', 1), { at: 100 });
  const first = f.envelope().queue[0]; assert.equal(first.hold.reason, 'session-ended-elsewhere');
  const own = { ...HELD, reason: 'predecessor-not-applied', span: [200, 300], uncovered: [250, 300] }; f.state.verdict = own;
  await c.submit(ordinary128('start', 2), { at: 200, dependsOn: first.id }); await c.drain();
  const start = f.envelope().queue.find(op => op.at === 200);
  assert.deepEqual([start.hold.reason, start.hold.span, start.hold.uncovered], ['predecessor-not-applied', [200, 300], [250, 300]]);
  await c.submit(ordinary128('stop', 3), { at: 300, dependsOn: start.id }); await c.drain();
  assert.equal(f.envelope().queue.find(op => op.at === 300).hold.reason, 'held-predecessor');
  assert.equal(f.log.sends, 0);
  // Nothing in its way any more: the Start behind a held press is sent, once, and the held one stays for review.
  f.state.conflict = false; await c.submit(ordinary128('start', 4), { at: 400, dependsOn: first.id }); await c.drain();
  assert.equal(f.log.sends, 1); assert.equal(f.raw.timer.cursor, 4);
  assert.ok(f.envelope().queue.find(op => op.id === first.id).hold);
});
test('TASK-128: without classify (the kill switch) a Start behind a held press is still held unseen', async () => {
  const f = fixture({ verdict: HELD }), c = f.create();
  await c.submit(ordinary128('stop', 1), { at: 100 }); const first = f.envelope().queue[0];
  delete f.deps.classify; const off = f.create();
  await off.submit(ordinary128('start', 2), { at: 200, dependsOn: first.id }); await off.drain();
  const start = f.envelope().queue.find(op => op.at === 200);
  assert.equal(start.hold?.reason, 'held-predecessor'); assert.equal(f.log.sends, 0);
});
for (const name of ['focus-exit', 'end-away']) test(`TASK-128: "Keep server version" on a ${name} whose timer another device changed ${name === 'focus-exit' ? 'keeps it for review and blocks nothing' : 'stays as it was'}`, async () => {
  const f = fixture({ verdict: null }); f.deps.reconcile = () => { throw Error('focus-session-changed'); }; const c = f.create();
  await c.submit(startInput({ name }), { at: 100 }); const id = f.envelope().queue[0].id;
  await c.cancel(id); assert.equal(f.envelope().queue[0].phase, 'cancelling');
  f.state.verdict = HELD; await c.drain(); const kept = f.envelope().queue.find(op => op.id === id);
  assert.equal(!!kept.hold, name === 'focus-exit'); assert.deepEqual(f.raw.timer, { ownerRoom: 'uid_alice', cursor: 0 });
  await c.submit(entryInput('e_7'), { at: 200 }); assert.equal(!!f.raw.entries.e_7, name === 'focus-exit');
});
