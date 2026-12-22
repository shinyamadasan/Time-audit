// TASK-084 (DECISIONS #62): the pure learning-sync state. Import keeps every id, a merge converges in any order,
// and the same-field rule is deterministic. No storage, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addLesson, addPhase, addStep, completeStep, createLearningPlan, hydrateLearningPlan, renamePlan, renameStep, reopenStep, reorderSteps } from './learning-plan-model.js';
import { createSop, deleteSop, emptySopState, linkSop, setStepChecked, sopRunView, unlinkSop, upsertSop, validateSopState } from './sop-model.js';
import { decodeState, encodeState, materialize, mergeStates, stampLocal } from './learning-sync-model.js';

const clock = (at = '2026-12-01T10:00:00.000Z') => () => at;
const at = (minute, id) => ({ clock: clock(`2026-12-01T10:${String(minute).padStart(2, '0')}:00.000Z`), idGenerator: () => id });
function plan(id = 'plan-1', steps = ['s1', 's2', 's3']) {
  let p = createLearningPlan({ title: 'Plan', description: 'why' }, at(0, id));
  p = addPhase(p, { title: 'Phase' }, at(0, `${id}/ph`));
  p = addLesson(p, `${id}/ph`, { title: 'Lesson' }, at(0, `${id}/le`));
  for (const s of steps) p = addStep(p, `${id}/le`, { title: `Step ${s}` }, at(0, `${id}/${s}`));
  return p;
}
const stepsOf = p => p.phases[0].lessons[0].steps;
const device = (writer, kind = 'plans') => {
  let state = null, local = null;
  return {
    get local() { return local; }, get state() { return state; },
    edit(fn) { local = fn(local); state = stampLocal(kind, state, local, writer); return this; },
    pull(remote) { state = mergeStates(state, remote); local = materialize(kind, state); return this; },
  };
};
/** Two devices that already share `value`. */
function pair(value, kind = 'plans') {
  const a = device('dev-a', kind).edit(() => value), b = device('dev-b', kind).pull(a.state);
  return { a, b, sync() { const both = mergeStates(a.state, b.state); assert.equal(encodeState(kind, both), encodeState(kind, mergeStates(b.state, a.state)), 'the merge is order-independent'); a.pull(both); b.pull(both); assert.deepEqual(a.local, b.local); return a.local; } };
}

test('import round-trips every plan, phase, lesson and step with its id, order, completion and timestamps unchanged', () => {
  const plans = [completeStep(plan('plan-1'), 'plan-1/s2', at(5)), plan('weird id.$#[]/é|"', ['x']), { ...plan('plan-3', []), description: undefined }].map(p => JSON.parse(JSON.stringify(p)));
  const back = materialize('plans', decodeState('plans', encodeState('plans', stampLocal('plans', null, plans, 'dev-a'))));
  assert.deepEqual(back, plans);
  back.forEach(hydrateLearningPlan);
});

test('ids that name object internals survive (__proto__, constructor, integer-like)', () => {
  const plans = [plan('__proto__', ['constructor', '10', '2'])];
  const state = decodeState('plans', encodeState('plans', stampLocal('plans', null, plans, '__proto__')));
  assert.deepEqual(materialize('plans', mergeStates(state, state)), plans);
});

test('repeated and concurrent import of the same data never duplicates anything', () => {
  const plans = [plan('plan-1'), plan('plan-2')];
  const a = stampLocal('plans', null, plans, 'dev-a'), b = stampLocal('plans', null, plans, 'dev-b');
  const merged = mergeStates(a, mergeStates(b, a));
  assert.deepEqual(materialize('plans', merged), plans);
  assert.equal(encodeState('plans', stampLocal('plans', a, plans, 'dev-a')), encodeState('plans', a), 'nothing changed, nothing stamped');
  assert.deepEqual(materialize('plans', mergeStates(a, stampLocal('plans', null, [plan('plan-9')], 'dev-b'))).map(p => p.id).sort(), ['plan-1', 'plan-2', 'plan-9']);
});

test('a late import cannot undo a later edit, a reopen or a delete made after the first import', () => {
  const original = [completeStep(plan('plan-1'), 'plan-1/s1', at(1)), plan('plan-2')];
  const a = device('dev-a').edit(() => original).edit(([one, two]) => [renamePlan(reopenStep(one, 'plan-1/s1', at(2)), 'Renamed', at(3)), two]).edit(([one]) => [one]);
  const late = stampLocal('plans', null, original, 'zzz-late');
  const out = materialize('plans', mergeStates(a.state, late));
  assert.deepEqual(out.map(p => p.id), ['plan-1']);
  assert.equal(out[0].title, 'Renamed');
  assert.equal(stepsOf(out[0])[0].completed, false);
});

test('a step completed in one copied profile and open in the other imports as completed', () => {
  const open = [plan('plan-1')], done = [completeStep(open[0], 'plan-1/s1', at(1))];
  for (const [x, y] of [['a', 'z'], ['z', 'a']]) {
    const out = materialize('plans', mergeStates(stampLocal('plans', null, open, x), stampLocal('plans', null, done, y)));
    assert.equal(stepsOf(out[0])[0].completed, true);
  }
});

test('concurrent edits to different steps, a reorder and an add all survive together', () => {
  const p = pair([plan('plan-1')]);
  p.a.edit(([x]) => [completeStep(reorderSteps(x, 'plan-1/le', ['plan-1/s3', 'plan-1/s1', 'plan-1/s2'], at(1)), 'plan-1/s1', at(2))]);
  p.b.edit(([x]) => [addStep(renameStep(x, 'plan-1/s2', 'Two', at(1)), 'plan-1/le', { title: 'New' }, at(2, 'plan-1/new'))]);
  const steps = stepsOf(p.sync()[0]);
  assert.deepEqual(steps.map(s => s.id), ['plan-1/s3', 'plan-1/s1', 'plan-1/s2', 'plan-1/new']);
  assert.deepEqual(steps.map(s => [s.title, s.completed]), [['Step s3', false], ['Step s1', true], ['Two', false], ['New', false]]);
});

test('steps appended one after another keep their order on the other device, whatever their ids', () => {
  const p = pair([plan('plan-1', [])]);
  for (const id of ['z', 'm', 'a']) p.a.edit(([x]) => [addStep(x, 'plan-1/le', { title: id }, at(1, id))]);
  assert.deepEqual(stepsOf(p.sync()[0]).map(s => s.id), ['z', 'm', 'a']);
});

test('same field: the higher edit count wins; on a tie the greater device id; completion and its time move together', () => {
  const tie = pair([plan('plan-1')]);
  tie.a.edit(([x]) => [renameStep(x, 'plan-1/s1', 'From A', at(9))]);
  tie.b.edit(([x]) => [renameStep(x, 'plan-1/s1', 'From B', at(1))]);
  assert.equal(stepsOf(tie.sync()[0])[0].title, 'From B');
  const count = pair([plan('plan-1')]);
  count.a.edit(([x]) => [completeStep(x, 'plan-1/s1', at(1))]).edit(([x]) => [reopenStep(x, 'plan-1/s1', at(2))]).edit(([x]) => [completeStep(x, 'plan-1/s1', at(3))]);
  count.b.edit(([x]) => [completeStep(x, 'plan-1/s1', at(8))]);
  assert.deepEqual(stepsOf(count.sync()[0])[0], { id: 'plan-1/s1', title: 'Step s1', completed: true, completedAt: '2026-12-01T10:03:00.000Z' });
  count.b.edit(([x]) => [reopenStep(x, 'plan-1/s1', at(9))]);
  assert.equal(stepsOf(count.sync()[0])[0].completed, false, 'an edit made after seeing the winner always wins');
});

test('a delete wins over a concurrent edit and stays deleted when stale data comes back', () => {
  const p = pair([plan('plan-1'), plan('plan-2')]);
  const stale = p.b.state;
  p.a.edit(([one, two]) => [{ ...one, phases: [{ ...one.phases[0], lessons: [{ ...one.phases[0].lessons[0], steps: stepsOf(one).slice(1) }] }] }, two].slice(0, 1));
  p.b.edit(([one, two]) => [renameStep(one, 'plan-1/s1', 'Edited', at(1)), renamePlan(two, 'Edited', at(1))]);
  const out = p.sync();
  assert.deepEqual(out.map(x => x.id), ['plan-1']);
  assert.deepEqual(stepsOf(out[0]).map(s => s.id), ['plan-1/s2', 'plan-1/s3']);
  p.a.pull(stale);
  assert.deepEqual(p.a.local, out);
});

test('merge is associative and idempotent over random three-device histories, and every result is valid', () => {
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let round = 0; round < 60; round++) {
    const base = [plan('plan-1'), plan('plan-2')];
    const devices = ['a', 'b', 'c'].map(w => device(w)); devices[0].edit(() => base); devices.slice(1).forEach(d => d.pull(devices[0].state));
    for (let i = 0; i < 12; i++) {
      const d = devices[rnd(3)];
      if (rnd(4) === 0) { d.pull(devices[rnd(3)].state); continue; }
      d.edit(list => {
        if (!list.length) return [plan(`n${round}-${i}`)];
        const k = rnd(list.length), p = list[k], steps = stepsOf(p), s = steps[rnd(Math.max(steps.length, 1))];
        const swap = x => list.map((y, j) => j === k ? x : y);
        switch (rnd(6)) {
          case 0: return s ? swap(completeStep(p, s.id, at(i))) : list;
          case 1: return s ? swap(reopenStep(p, s.id, at(i))) : list;
          case 2: return swap(addStep(p, p.phases[0].lessons[0].id, { title: `t${i}` }, at(i, `new-${round}-${i}`)));
          case 3: return swap(reorderSteps(p, p.phases[0].lessons[0].id, steps.map(x => x.id).reverse(), at(i)));
          case 4: return s ? swap({ ...p, phases: [{ ...p.phases[0], lessons: [{ ...p.phases[0].lessons[0], steps: steps.filter(x => x !== s) }] }] }) : list;
          default: return rnd(3) ? swap(renamePlan(p, `title ${i}`, at(i))) : list.filter(x => x !== p);
        }
      });
    }
    const [a, b, c] = devices.map(d => d.state), enc = s => encodeState('plans', s);
    const all = mergeStates(mergeStates(a, b), c);
    assert.equal(enc(all), enc(mergeStates(a, mergeStates(c, b))));
    assert.equal(enc(all), enc(mergeStates(all, all)));
    const out = materialize('plans', all); out.forEach(hydrateLearningPlan);
    assert.equal(enc(stampLocal('plans', all, out, 'd')), enc(all), 'showing the merged result is not an edit');
  }
});

// ── SOPs ─────────────────────────────────────────────────────────────────────
const T = 1_800_000_000_000;
const sop = (id, steps = ['one', 'two', 'three']) => { let n = 0; return createSop(`SOP ${id}`, steps, { now: T, randomId: () => (n++ ? `${id}s${n - 1}` : id) }); };
const linked = () => setStepChecked(linkSop(upsertSop(upsertSop(emptySopState(), sop('A')), sop('B')), 'pTask', 'A', T), 'pTask', 'As1', true, T + 1);

test('SOPs, links and run ticks round-trip with their ids', () => {
  const state = linked();
  assert.deepEqual(materialize('sops', decodeState('sops', encodeState('sops', stampLocal('sops', null, state, 'dev-a')))), state);
});

test('ticks made on two devices both survive; untick syncs; a different task keeps its own run', () => {
  const p = pair(linked(), 'sops');
  p.a.edit(s => setStepChecked(s, 'pTask', 'As2', true, T + 2));
  p.b.edit(s => linkSop(setStepChecked(s, 'pTask', 'As3', true, T + 3), 'pOther', 'A', T + 3));
  assert.equal(sopRunView(p.sync(), 'pTask').complete, true);
  assert.equal(sopRunView(p.a.local, 'pOther').done, 0);
  p.b.edit(s => setStepChecked(s, 'pTask', 'As1', false));
  assert.equal(sopRunView(p.sync(), 'pTask').done, 2);
});

test('unlink then link again starts a fresh run on both devices; ticks for an earlier SOP are ignored', () => {
  const p = pair(linked(), 'sops');
  p.a.edit(s => unlinkSop(s, 'pTask'));
  assert.equal(sopRunView(p.sync(), 'pTask'), null);
  p.a.edit(s => linkSop(s, 'pTask', 'A', T + 5));
  assert.equal(sopRunView(p.sync(), 'pTask').done, 0);
  p.a.edit(s => linkSop(s, 'pTask', 'B', T + 6));
  p.b.edit(s => setStepChecked(s, 'pTask', 'As1', true, T + 7));
  assert.deepEqual([sopRunView(p.sync(), 'pTask').sopId, sopRunView(p.a.local, 'pTask').done], ['B', 0]);
});

test('deleting an SOP hides its links everywhere, and never beats a concurrent link to another SOP', () => {
  for (const [deleter, other] of [['a', 'b'], ['b', 'a']]) {
    const p = pair(linked(), 'sops');
    p[deleter].edit(s => deleteSop(s, 'A'));
    p[other].edit(s => linkSop(s, 'pTask', 'B', T + 5)).edit(s => linkSop(s, 'pLate', 'A', T + 6));
    const out = validateSopState(p.sync());
    assert.deepEqual(out.sops.map(s => s.id), ['B']);
    assert.deepEqual(Object.keys(out.links), ['pTask']);
    assert.equal(out.links.pTask.sopId, 'B');
  }
});

test('two devices removing different SOP steps can never leave an invalid SOP behind', () => {
  const p = pair(upsertSop(emptySopState(), sop('A', ['one', 'two'])), 'sops');
  const drop = id => s => upsertSop(s, { ...s.sops[0], steps: s.sops[0].steps.filter(x => x.id !== id), updatedAt: T + 1 });
  p.a.edit(drop('As1')); p.b.edit(drop('As2'));
  validateSopState(p.sync());
});

test('decode refuses malformed, foreign and newer documents instead of guessing', () => {
  const good = encodeState('plans', stampLocal('plans', null, [plan()], 'a'));
  assert.equal(decodeState('plans', null), null);
  for (const bad of [42, {}, '', '{', '[]', good.replace('"v":1', '"v":2'), good.replace('"c":"plans"', '"c":"sops"'), '{"v":1,"c":"plans","s":{"k":[]}}', '{"v":1,"c":"plans","s":{"f":{"x":[1,-1,"a"]}}}', '{"v":1,"c":"plans","s":{"zz":1}}']) {
    assert.throws(() => decodeState('plans', bad), err => ['malformed', 'unsupported-version'].includes(err.code), String(bad).slice(0, 40));
  }
});
