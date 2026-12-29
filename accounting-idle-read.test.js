// TASK-115 A: My Day asks on every refresh whether a timer started offline runs. While nothing waits on this device the large
// accounting record is parsed once per text, not once per question. ordinaryProvisionalState() (index.html) and the real
// coordinator run here; every answer is compared with the one that parses the record on every question, as before TASK-115.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './time-ack.js';
import './accounting-command.js';

const { AccountingCommand, TimeAckCore } = globalThis;
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8').replace(/\r/g, '');
const slice = name => { const at = html.indexOf(`\nfunction ${name}(`); return at < 0 ? '' : html.slice(at, html.indexOf('\n}\n', at) + 3); };
const T0 = Date.parse('2026-12-24T14:00:00Z'); // 22:00 in Manila
const recordSlot = owner => `${AccountingCommand.BASE}:${owner}`, intakeSlot = (owner, id) => `${AccountingCommand.INTAKE}:${owner}:${id}`;

/** One browser: storage shared by its tabs, and tabs with their own coordinator and signed-in account. */
function browser() {
  const values = new Map(), faults = { read: null, full: false }; let sequence = 0;
  const storage = { get length() { return values.size; }, key: i => [...values.keys()][i] ?? null, removeItem: k => { values.delete(k); },
    getItem(k) { if (faults.read === k) throw Error('storage read failed'); return values.has(k) ? String(values.get(k)) : null; },
    setItem(k, v) { if (faults.full) throw Object.assign(Error('quota'), { name: 'QuotaExceededError' }); values.set(k, String(v)); } };
  function tab(uid = 'alice') {
    const identity = { owner: `uid_${uid}`, uid, device: 'pc', generation: 0 };
    const coordinator = AccountingCommand.createCoordinator({ storage, identity: () => identity.uid && { ...identity }, lock: async (_, work) => work(),
      transport: {}, randomId: () => `idle_test_${String(++sequence).padStart(5, '0')}`, same: TimeAckCore.same, prepare: () => ({ status: 'wait' }), project: () => null, reconcile: () => null, apply: () => {} });
    const app = { TimeAckCore, _accountingCoordinator: coordinator, accountingIdentity: () => identity.uid && { ...identity }, AccountingCommand, cloneUndoValue: structuredClone,
      validateOrdinaryAccounting() {}, focusModeOn: false, awayActive: false, breakActive: false, running: false, currentTask: null, currentTaskPlanItemId: null, settings: { intervalMin: 30 },
      roomCode: `uid_${uid}`, _shownTimer: null, queueMicrotask: work => work() }; // every question here is a drawing of its own
    // TASK-120 round 4: what an end or a log by hand leaves is part of the answer, with its own three lists of names.
    // TASK-135: and what counts as old entries that wait for a decision.
    const names = html.match(/\nconst WAITING_ENDS = [\s\S]*?\nconst WAITING_FOCUS = .*/)[0] + html.match(/\nconst accountingOldEntries = .*/)[0] + '\n';
    const source = names + slice('accountingFollowable') + slice('draftBreakResumed') + slice('accountingLeftBehind') + slice('accountingWaitingBefore')
      + slice('accountingHeld') + slice('ordinaryTwins') + slice('ordinaryTwinCounted') + slice('ordinaryOrder') + slice('ordinaryProvisionalState') + slice('shownTimer') + slice('timerRunsForPlanItem') + slice('runningPlanItemId');
    const run = src => new Function('app', `with (app) { ${src}; return { view: ordinaryProvisionalState, row: timerRunsForPlanItem, item: typeof runningPlanItemId === 'function' ? runningPlanItemId : null }; }`)(app);
    const now = run(source);
    // The same function, but the record is parsed on every question.
    const always = run(source.replace('coordinator.waitingSnapshot(context.owner)', 'coordinator.snapshot(context.owner)'));
    return { coordinator, identity, app, ...now, always: always.view,
      signIn(next) { Object.assign(identity, { uid: next, owner: next && `uid_${next}`, generation: identity.generation + 1 }); } };
  }
  return { values, faults, storage, tab };
}
let nextId = 0;
function start(uid, { at = T0, item = 'plan-item-1', device = 'pc', ...extra } = {}) {
  const after = { running: true, currentTask: 'Pay the bill', currentTaskPlanItemId: item, taskStartTime: at, timerOwnerDeviceId: device };
  return { v: 1, owner: `uid_${uid}`, uid, device, generation: 0, id: `start_op_${String(++nextId).padStart(5, '0')}`, at, eventKey: null, dependsOn: null, local: null,
    input: { name: 'start-timer', ordinary: { v: 1, kind: 'start' }, timerBefore: null, records: [], before: { running: false }, after }, phase: 'captured', ...extra };
}
const record = (uid, queue = [], generation = 1) => {
  const settled = { ...start(uid), id: `settled_${uid}_${generation}`, phase: 'local-applied', appliedGeneration: generation, proposal: { patch: { timer: null } } };
  return JSON.stringify({ v: 1, owner: `uid_${uid}`, generation, committed: { operationId: settled.id, generation, value: { serverTimer: null, entries: ['x'.repeat(2000)] } }, queue, history: [settled] });
};
function parses(uid, work) {
  const parse = JSON.parse; let count = 0;
  JSON.parse = (text, ...rest) => { if (String(text).startsWith(`{"v":1,"owner":"uid_${uid}","generation"`) && text.length > 2000) count++; return parse(text, ...rest); };
  try { work(); } finally { JSON.parse = parse; }
  return count;
}

test('while nothing waits, the record is parsed once per text, however often My Day asks', () => {
  const pc = browser(), tab = pc.tab(); pc.values.set(recordSlot('uid_alice'), record('alice'));
  assert.equal(parses('alice', () => { for (let i = 0; i < 10; i++) assert.equal(tab.view(), null); }), 1);
  assert.equal(parses('alice', () => { for (let i = 0; i < 10; i++) tab.view(); }), 0);
  pc.values.set(recordSlot('uid_alice'), record('alice', [], 2)); // a saved entry, a ping: another text
  assert.equal(parses('alice', () => { for (let i = 0; i < 10; i++) tab.view(); }), 1);
});

test('a list of ten tasks parses the record at most once, also while a Start waits', () => {
  for (const queue of [[], [start('alice', { item: 'plan-item-7' })]]) {
    const pc = browser(), tab = pc.tab(); pc.values.set(recordSlot('uid_alice'), record('alice', queue));
    const rows = Array.from({ length: 10 }, (_, i) => `plan-item-${i}`); let shown;
    assert.equal(parses('alice', () => { const id = tab.item(); shown = rows.filter(row => row === id); }), 1);
    assert.deepEqual(shown, queue.length ? ['plan-item-7'] : []);
  }
});

test('a Start of another tab is seen at the next question, in its own slot and after it entered the queue', () => {
  const pc = browser(), tab = pc.tab(), idle = record('alice'), waiting = start('alice');
  pc.values.set(recordSlot('uid_alice'), idle); assert.equal(tab.view(), null);
  pc.values.set(intakeSlot('uid_alice', waiting.id), JSON.stringify(waiting)); // the record itself is unchanged
  assert.equal(tab.item(), 'plan-item-1');
  pc.values.set(recordSlot('uid_alice'), record('alice', [waiting])); pc.values.delete(intakeSlot('uid_alice', waiting.id));
  assert.equal(tab.item(), 'plan-item-1');
  assert.equal(tab.row('plan-item-1'), true); assert.equal(tab.row('plan-item-2'), false);
  pc.values.set(recordSlot('uid_alice'), idle); // settled: the remembered text comes back
  assert.equal(tab.item(), null);
});

test('a Start of this page is seen at once, and after a reload', () => {
  const pc = browser(), tab = pc.tab(); pc.values.set(recordSlot('uid_alice'), record('alice')); assert.equal(tab.view(), null);
  tab.coordinator.capture(start('alice').input, { at: T0 });
  assert.equal(tab.item(), 'plan-item-1');
  assert.equal(pc.tab().item(), 'plan-item-1', 'a new page of the same browser');
});

test('a command that only this page holds is never skipped over', () => {
  const pc = browser(), tab = pc.tab(); pc.values.set(recordSlot('uid_alice'), record('alice')); tab.view();
  pc.faults.full = true; assert.throws(() => tab.coordinator.capture(start('alice').input, { at: T0 }), /quota/);
  assert.notEqual(tab.coordinator.waitingSnapshot('uid_alice'), null);
  assert.deepEqual(tab.view(), tab.always());
  assert.equal(tab.coordinator.waitingSnapshot('uid_bob'), null, 'nothing of the other account waits');
});

test('after an account switch only the record of that account answers', () => {
  const pc = browser(), tab = pc.tab();
  pc.values.set(recordSlot('uid_alice'), record('alice')); pc.values.set(recordSlot('uid_bob'), record('bob', [start('bob', { item: 'plan-of-bob' })]));
  assert.equal(tab.item(), null);
  tab.signIn('bob'); assert.equal(tab.item(), 'plan-of-bob');
  tab.signIn(null); assert.equal(tab.item(), null);
  pc.values.set(recordSlot('uid_alice'), record('alice', [start('alice')]));
  tab.signIn('alice'); assert.equal(tab.item(), 'plan-item-1');
});

test('an unreadable record or command still throws on every question; the row then shows no Stop, as before', () => {
  const pc = browser(), tab = pc.tab(), slot = recordSlot('uid_alice'), idle = record('alice');
  for (const damaged of ['{', 'null', '{}', idle.replace('"queue":[]', '"queue":null'), idle.replace('uid_alice', 'uid_bob'), idle.slice(0, -1)]) {
    pc.values.set(slot, idle); assert.equal(tab.view(), null);
    pc.values.set(slot, damaged);
    for (let i = 0; i < 2; i++) { assert.throws(() => tab.view(), undefined, damaged.slice(0, 40)); assert.equal(tab.row('plan-item-1'), false); }
  }
  pc.values.set(slot, idle); assert.equal(tab.view(), null);
  pc.faults.read = slot; assert.throws(() => tab.view(), /storage read failed/); pc.faults.read = null;
  pc.values.set(intakeSlot('uid_alice', 'damaged_slot'), '{"v":1}'); assert.throws(() => tab.view(), /Unreadable accounting capture/);
  pc.values.delete(intakeSlot('uid_alice', 'damaged_slot'));
  // The record goes away and another one with a waiting Start takes its place.
  pc.values.delete(slot); assert.equal(tab.view(), null);
  pc.values.set(slot, record('alice', [start('alice')])); assert.equal(tab.item(), 'plan-item-1');
});

/** Lets `change` (another tab) happen inside one question, right after its first read of a key that `at` accepts. */
function between(pc, at, change) {
  const read = pc.storage.getItem; let done = false;
  pc.storage.getItem = key => { const value = read(key); if (!done && at(key)) { done = true; change(); } return value; };
  return () => { pc.storage.getItem = read; return done; };
}

test('a Start that another tab moves from its slot into the record during one question is found in one of the two', () => {
  const pc = browser(), tab = pc.tab(), slot = recordSlot('uid_alice'), waiting = start('alice'), intake = intakeSlot('uid_alice', waiting.id);
  pc.values.set(slot, record('alice')); assert.equal(tab.view(), null); // this text is remembered as "nothing waits"
  pc.values.set(intake, JSON.stringify(waiting));
  // As an import does it: the record first, then the slot. It happens after whichever of the two is read first.
  const end = between(pc, key => key === slot || key === intake, () => { pc.values.set(slot, record('alice', [waiting])); pc.values.delete(intake); });
  const found = tab.coordinator.waitingSnapshot('uid_alice');
  assert.equal(end(), true, 'the other tab did write in between');
  assert.deepEqual(found?.queue.map(op => op.id), [waiting.id]);
});

test('only the text that was read, validated and found idle is remembered, not one that another tab replaced during the question', () => {
  const slot = recordSlot('uid_alice'), idle = record('alice'), busy = record('alice', [start('alice')]);
  for (const first of [busy, '{', idle.replace('uid_alice', 'uid_bob')]) {
    const pc = browser(), tab = pc.tab(); pc.values.set(slot, first);
    const end = between(pc, key => key === slot, () => pc.values.set(slot, idle));
    assert.equal(tab.view(), null, 'the record is idle by the time it is parsed');
    assert.equal(end(), true, 'the other tab did write in between');
    pc.values.set(slot, first); // the first text comes back (a restored copy, or the older tab): it is parsed again
    if (first === busy) { assert.equal(tab.item(), 'plan-item-1'); assert.notEqual(tab.coordinator.waitingSnapshot('uid_alice'), null); }
    else assert.throws(() => tab.view(), undefined, first.slice(0, 40));
  }
});

test('2,000 random changes by two tabs, reloads, switches, damage and full storage: always the answer of a full read', () => {
  let seed = 115; const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const pc = browser(); let tabs = [pc.tab(), pc.tab()]; const texts = { alice: [], bob: [] }, seen = { stop: 0, idle: 0, throws: 0 };
  const answer = view => { try { return { view: view() }; } catch { return { throws: true }; } };
  for (let step = 0; step < 2000; step++) {
    const uid = ['alice', 'bob'][random(2)], owner = `uid_${uid}`, slot = recordSlot(owner), tab = tabs[random(2)];
    const slots = [...pc.values.keys()].filter(k => k.startsWith(`${AccountingCommand.INTAKE}:${owner}:`));
    [() => { const text = record(uid, [], 1 + random(5)); texts[uid].push(text); pc.values.set(slot, text); },
      () => { const text = record(uid, [start(uid, random(3) ? {} : { hold: { proof: 'x' }, phase: 'held' })], 1 + random(5)); texts[uid].push(text); pc.values.set(slot, text); },
      () => { if (texts[uid].length) pc.values.set(slot, texts[uid][random(texts[uid].length)]); },
      () => { const op = start(uid); if (!slots.length) pc.values.set(intakeSlot(owner, op.id), JSON.stringify(op)); },
      () => { slots.forEach(k => pc.values.delete(k)); }, () => { slots.forEach(k => pc.values.delete(k)); },
      () => { pc.values.set(slot, ['{', '{}', String(pc.values.get(slot)).slice(0, -2)][random(3)]); },
      () => { pc.values.delete(slot); }, () => { tab.signIn([null, 'alice', 'bob'][random(3)]); }, () => { tab.signIn(uid); },
      () => { tabs[random(2)] = pc.tab(uid); },
      () => { pc.faults.full = true; try { tab.coordinator.capture(start(uid).input, { at: T0 }); } catch { /* held by the page */ } pc.faults.full = false; },
      () => { pc.faults.read = pc.faults.read ? null : slot; }][random(13)]();
    for (const each of tabs) for (let i = 0; i < 2; i++) {
      const now = answer(each.view); assert.deepEqual(now, answer(each.always), `step ${step}`);
      seen[now.throws ? 'throws' : now.view?.frame.running ? 'stop' : 'idle']++;
    }
  }
  assert.ok(Object.values(seen).every(n => n > 300), JSON.stringify(seen));
});

test('Focus, Away, Break, a running timer and a waiting Start or Stop: which row shows Stop', () => {
  const pc = browser(), tab = pc.tab(), slot = recordSlot('uid_alice');
  for (const text of [record('alice'), record('alice', [start('alice')]), record('alice', [start('alice', { item: null })]), '{']) for (let bits = 0; bits < 16; bits++) for (const current of ['plan-item-1', 'plan-item-2', null, undefined]) {
    pc.values.set(slot, text);
    const state = { focusModeOn: !!(bits & 1), awayActive: !!(bits & 2), breakActive: !!(bits & 4), running: !!(bits & 8), currentTaskPlanItemId: current };
    Object.assign(tab.app, state);
    for (const id of ['plan-item-1', 'plan-item-2', null, undefined, '']) {
      const before = (() => {
        if (!id || state.focusModeOn || state.awayActive || state.breakActive) return false;
        // TASK-120 (120-6): what waits here (a Stop, or a Stop and the next Start) counts before the confirmed session, for days if need be.
        let frame = null; try { frame = tab.always()?.frame; } catch { /* unreadable: the confirmed session counts */ }
        if (frame) return !!frame.running && frame.currentTaskPlanItemId === id;
        return state.running && current === id;
      })();
      assert.equal(tab.row(id), before, JSON.stringify({ state, id }));
    }
  }
});
