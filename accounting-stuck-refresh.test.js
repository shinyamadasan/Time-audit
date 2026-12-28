// TASK-133: a refresh that was captured before anything waited, and then came to stand behind a blocked command.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './time-ack.js';
import './accounting-command.js';

const { createCoordinator, BASE } = globalThis.AccountingCommand, { same } = globalThis.TimeAckCore, OWNER = 'uid_alice';
const op = (id, input, extra = {}) => ({ v: 1, owner: OWNER, uid: 'alice', device: 'a', generation: 1, id, at: 100, eventKey: null,
  dependsOn: null, input, local: null, phase: 'captured', ...extra });
const refresh = (input = {}, extra = {}) => op('refresh_0001', { name: 'hydrate-accounting', confirmedOnly: false, frame: null, sourceCaches: null, ...input }, extra);
const blocked = op('blocked_0001', { name: 'legacy-accounting-caches', source: { a: 'old entries' } }, { phase: 'conflict', reason: 'legacy-source-needs-resolution', replannable: true });

async function drained(waiting, { committed = true, prepared = null, heldPress = false } = {}) {
  const values = new Map(), planned = [], sent = [];
  const first = op('settled_0001', { name: 'hydrate-accounting' }, { phase: 'local-applied', appliedGeneration: 1 });
  values.set(`${BASE}:${OWNER}`, JSON.stringify({ v: 1, owner: OWNER, generation: committed ? 1 : 0, queue: [blocked].concat(waiting),
    history: committed ? [first] : [], committed: committed ? { generation: 1, operationId: first.id, value: { entries: ['old'] } } : null }));
  const storage = { get length() { return values.size; }, key: i => [...values.keys()][i], getItem: k => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  const coordinator = createCoordinator({ storage, lock: async (_, work) => work(), identity: () => ({ owner: OWNER, uid: 'alice', device: 'a', generation: 1 }),
    randomId: () => 'unused_00001', same, project: () => null, apply() {},
    transport: { enforcesAccounting: true, async inspect() { return { entries: ['new'] }; }, async patch(...args) { sent.push(args); return { status: 200 }; } },
    prepare(operation, raw) {
      if (operation.input.name !== 'hydrate-accounting') return { status: 'conflict', reason: 'legacy-source-needs-resolution' };
      planned.push(operation.input.confirmedOnly);
      if (prepared) return prepared;
      return { localOnly: true, projection: { entries: raw.entries }, settledWrites: {} };
    } });
  if (heldPress) { // no room for a press: only the page holds it
    const set = storage.setItem;
    storage.setItem = (k, v) => { if (v.includes('a press')) throw Object.assign(Error('quota'), { name: 'QuotaExceededError' }); set(k, v); };
    assert.throws(() => coordinator.capture({ name: 'save-entry', text: 'a press' }));
  }
  const result = await coordinator.drain();
  return { result, planned, sent, held: coordinator.failedCaptures(OWNER).length, state: JSON.parse(values.get(`${BASE}:${OWNER}`)) };
}

test('it is read as a confirmed read; the blocked command stays as it is and nothing is sent', async () => {
  const { result, planned, sent, state } = await drained(refresh());
  assert.deepEqual(planned, [true], 'own writes that are not settled are kept out of the view');
  assert.deepEqual(state.committed.value.entries, ['new']);
  assert.deepEqual(state.queue, [blocked]);
  assert.equal(result.status, 'conflict');
  assert.deepEqual(state.history.at(-1).input, refresh().input, 'its record keeps the input as captured');
  assert.deepEqual(sent, []);
});

test('it still waits when it holds local time, depends on a command, or the account has no confirmed record', async () => {
  for (const [name, waiting, options] of [['frame', refresh({ frame: { entries: [1] } })], ['caches', refresh({ sourceCaches: { 'ta3-entries': '[1]' } })],
    ['dependency', refresh({}, { dependsOn: blocked.id })], ['no record yet', refresh(), { committed: false }]]) {
    const { planned, state } = await drained(waiting, options);
    assert.deepEqual(planned, [], name);
    assert.deepEqual(state.queue.map(item => item.id), [blocked.id, waiting.id], name);
  }
});

const conflicted = (extra = {}) => refresh({}, { phase: 'conflict', reason: 'incoherent-account-state', replannable: true, ...extra });
test('one that ended in a conflict is read again behind the blocked command, as it is at the head of the queue', async () => {
  for (const [name, waiting] of [['confirmedOnly false', conflicted()], ['confirmedOnly true', { ...conflicted(), input: { ...refresh().input, confirmedOnly: true } }],
    ['stored by the first release', conflicted({ replannable: undefined })]]) {
    const { planned, sent, state } = await drained(waiting);
    assert.deepEqual(planned, [true], name);
    assert.deepEqual([state.queue, state.committed.value.entries, sent], [[blocked], ['new'], []], name);
  }
  const again = await drained(conflicted(), { prepared: { status: 'conflict', reason: 'still-unclear' } });
  assert.deepEqual(again.state.queue.map(item => [item.id, item.phase, item.reason]), [[blocked.id, 'conflict', blocked.reason], ['refresh_0001', 'conflict', 'still-unclear']]);
  assert.deepEqual(again.state.committed.value.entries, ['old']);
});

test('one of another device, or one that is final, is not read; nor does it stand in the way of a readable one', async () => {
  for (const waiting of [conflicted({ reason: 'captured-owner-device', replannable: undefined }), conflicted({ replannable: false })]) {
    assert.deepEqual((await drained(waiting)).planned, []);
    const both = await drained([waiting, { ...refresh(), id: 'refresh_0002' }]);
    assert.deepEqual([both.planned, both.state.queue.map(item => item.id)], [[true], [blocked.id, waiting.id]]);
  }
});

test('beside a press that only the page holds it is read too; the press stays held and nothing is sent', async () => {
  for (const waiting of [refresh(), conflicted()]) {
    const { result, planned, sent, held, state } = await drained(waiting, { heldPress: true });
    assert.deepEqual([result.status, planned, sent, held], ['capture-unconfirmed', [true], [], 1]);
    assert.deepEqual([state.queue, state.committed.value.entries], [[blocked], ['new']]);
  }
  for (const waiting of [refresh({ frame: { entries: [1] } }), refresh({}, { dependsOn: blocked.id })]) {
    const { result, planned, sent, held, state } = await drained(waiting, { heldPress: true });
    assert.deepEqual([result.status, planned, sent, held, state.queue.map(item => item.id)], ['storage-full', [], [], 1, [blocked.id, waiting.id]]);
  }
});
