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
    async retain(owner, record) { log.retained.push(clone(record)); return typeof state.retain === 'function' ? state.retain(record) : state.retain; },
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
  assert.equal(f.log.retained.length, 1);
  assert.deepEqual(f.log.retained[0].evidence, settled.evidence);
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
  const { evidence, resolution, ...archivedOriginal } = f.log.retained.at(-1);
  assert.equal(JSON.stringify(archivedOriginal), JSON.stringify(f.log.retained[0]));
  assert.equal(JSON.stringify(evidence.originalOperation), JSON.stringify(f.log.retained[0]));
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
