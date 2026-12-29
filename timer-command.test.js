// TASK-065 (M2): unit tests for the pure stale-command classifier (timer-command.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import './time-ack.js';
import './timer-command.js';

const { TimerCommand: T, TimeAckCore } = globalThis;
const OWNER = 'uid_alice', PHONE = 'phone-device', PC = 'pc-device';
const AT = Date.parse('2026-12-07T04:05:35.422-07:00');
const stamp = (before, after, id) => TimeAckCore.stamp(before, after, id);

// A stopped timer at some revision, as the phone last saw it.
function stoppedTimer(rev = 42) {
  let timer = null;
  for (let i = 1; i <= rev; i++) timer = stamp(timer, { running: false, stopped: true, lastTask: null, ownerRoom: OWNER,
    ownerDeviceId: null, updatedAt: AT - 600000, updatedBy: PC }, `op_seed_${String(i).padStart(4, '0')}`);
  return timer;
}
const running = (before, { device = PC, task = 'Finish Obsidian', start = AT - 226000, id = 'op_pc_start_0001', at = start } = {}) =>
  stamp(before, { running: true, stopped: false, lastTask: task, ownerRoom: OWNER, ownerDeviceId: device, taskStartTime: start,
    trackingStartedAt: null, blockStartTime: start, startedAt: start, updatedAt: at, updatedBy: device, mode: null, intervalSecs: 1800 }, id);
const inactiveAux = (before, id) => stamp(before, { active: false, ownerRoom: OWNER, updatedAt: AT, startedBy: PC }, id);

// The phone's never-sent Start (design §1.1 #1): conflict / ordinary-timer-source-changed, replannable, no proposal.
function phoneStart(timerBefore, aux = { awayState: null, breakState: null }) {
  return { v: 1, owner: OWNER, uid: 'alice', device: PHONE, generation: 0, id: 'op_89c3ff26phone', at: AT, eventKey: null,
    dependsOn: null, phase: 'conflict', reason: 'ordinary-timer-source-changed', replannable: true,
    input: { name: 'start-timer', ordinary: { v: 1, kind: 'start' }, records: [], timer: { running: true, lastTask: 'Work' },
      timerBefore, auxBefore: aux, before: { running: false }, after: { running: true, taskStartTime: AT } } };
}
function stopOp({ start = AT - 1800000, end = AT, timerBefore, id = 'op_stop_phone_01', proposal = null, phase = 'conflict', reason = 'ordinary-timer-source-changed', attempts } = {}) {
  const entry = { id: end, ts: end, tsStart: start, activity: 'Work', energy: 'deep', blockIntervalMin: Math.round((end - start) / 60000) };
  return { v: 1, owner: OWNER, uid: 'alice', device: PHONE, id, at: end, dependsOn: null, phase, reason,
    ...(proposal ? { proposal } : {}), ...(attempts != null ? { attempts } : {}),
    input: { name: 'stop-and-log', ordinary: { v: 1, kind: 'stop', endpoint: end }, timer: { running: false, stopped: true },
      records: [{ store: 'entries', id: end, before: null, after: entry }], timerBefore, auxBefore: { awayState: null, breakState: null } } };
}

test('the phone shape (never-sent Start, PC session since 04:01:48) is superseded with proof N1 and its span covered', () => {
  const basis = stoppedTimer(42);
  const peer = running(running(running(basis, { id: 'op_pc_a_000001' }), { id: 'op_pc_b_000001' }), { id: 'op_pc_c_000001' });
  const op = phoneStart(basis);
  const verdict = T.classify(op, { timer: peer, entries: {} }, { reason: op.reason, observedAt: AT + 17474 });
  assert.equal(verdict.outcome, 'superseded');
  assert.equal(verdict.proof, 'N1');
  assert.deepEqual(verdict.span, [AT, AT + 17474]);
  assert.equal(verdict.uncovered, null, 'the PC session running since before the tap covers all 17.474 s');
  assert.equal(verdict.serverTimer.lastTask, 'Finish Obsidian');
});

test('an offline Start whose span no confirmed session covers is still superseded, and reports the uncovered part', () => {
  const basis = stoppedTimer(3);
  const peer = running(basis, { start: AT + 120000 });
  const verdict = T.classify(phoneStart(basis), { timer: peer }, { reason: 'ordinary-timer-source-changed', observedAt: AT + 130000 });
  assert.equal(verdict.outcome, 'superseded');
  assert.deepEqual(verdict.uncovered, [AT, AT + 120000]);
});

test('a time-neutral Away/Break re-stamp (87be0b4 shape) rebases a never-sent Start', () => {
  const basis = stoppedTimer(5);
  const aux = { awayState: inactiveAux(null, 'op_aux_a_00001'), breakState: null };
  const raw = { timer: basis, awayState: inactiveAux(aux.awayState, 'op_aux_b_00001'), breakState: inactiveAux(null, 'op_aux_c_00001') };
  const verdict = T.classify(phoneStart(basis, aux), raw, { reason: 'ordinary-auxiliary-source-changed' });
  assert.equal(verdict.outcome, 'rebase');
  assert.equal(verdict.proof, 'N1');
});

test('an ACTIVE Away started elsewhere is not time-neutral: the Start is never rebased, and with its timer unchanged it is held', () => {
  const basis = stoppedTimer(5);
  const raw = { timer: basis, awayState: stamp(null, { active: true, ownerRoom: OWNER, startedAt: AT - 1000 }, 'op_away_00001') };
  const verdict = T.classify(phoneStart(basis), raw, { reason: 'ordinary-auxiliary-source-changed' });
  assert.equal(verdict.outcome, 'held'); assert.equal(verdict.reason, 'not-overtaken-by-peer');
});

test('only stale reasons are classified; any other conflict keeps the previous behaviour (null)', () => {
  const basis = stoppedTimer(2);
  for (const reason of ['incoherent-active-state', 'ordinary-end-precedes-start', 'legacy-source-needs-resolution', null]) {
    assert.equal(T.classify(phoneStart(basis), { timer: running(basis) }, { reason }), null, String(reason));
  }
  assert.equal(T.classify({ id: 'op_legacy_00001', input: { name: 'legacy-time-ack' } }, {}, { reason: 'timer-source-changed' }), null);
});

test('landing: exact post-image and the op id on any path are L; a sealed unsent op is N1; a missing created entry is N2; a taken slot is N3', () => {
  const basis = running(stoppedTimer(1), { device: PHONE });
  const patchTimer = stamp(basis, { running: false, stopped: true }, 'op_stop_phone_01');
  const entryPath = `entries/e_${AT}`;
  const patchEntry = stamp(null, { id: AT, ts: AT, tsStart: AT - 1800000, activity: 'Work' }, 'op_stop_phone_01');
  const proposal = { before: { timer: basis, [entryPath]: null }, patch: { timer: patchTimer, [entryPath]: patchEntry } };
  const sealed = { id: 'op_stop_phone_01', phase: 'sealed', attempts: 0, proposal };
  const exact = { timer: patchTimer, entries: { [`e_${AT}`]: patchEntry } };
  assert.deepEqual(T.landing(sealed, exact), { landed: true, proof: 'L-exact' });
  const overwritten = { timer: stamp(patchTimer, { running: true }, 'op_later_000001'), entries: { [`e_${AT}`]: patchEntry } };
  assert.deepEqual(T.landing({ ...sealed, phase: 'unknown', attempts: 1 }, overwritten), { landed: true, proof: 'L-id' });
  assert.deepEqual(T.landing(sealed, { timer: basis }), { landed: false, proof: 'N1' });
  const peerStop = stamp(basis, { running: false, stopped: true }, 'op_peer_stop_001');
  assert.deepEqual(T.landing({ ...sealed, phase: 'unknown', attempts: 1 }, { timer: peerStop, entries: {} }), { landed: false, proof: 'N2' });
  const timerOnly = { before: { timer: basis }, patch: { timer: patchTimer } };
  assert.deepEqual(T.landing({ id: 'op_stop_phone_01', phase: 'unknown', attempts: 1, proposal: timerOnly }, { timer: peerStop }), { landed: false, proof: 'N3' });
  assert.deepEqual(T.landing({ id: 'op_stop_phone_01', phase: 'unknown', attempts: 1, proposal: timerOnly },
    { timer: stamp(peerStop, { running: true }, 'op_peer_next_01') }), { landed: null, proof: 'U' });
  assert.deepEqual(T.landing({ id: 'op_never_sent_1' }, { timer: stamp(null, {}, 'op_never_sent_1') }), { landed: null, proof: 'identity-ambiguous' });
});

test('C1-5: the losing simultaneous Start (sealed, sent, slot taken by the winner) is superseded with proof N3', () => {
  const basis = stoppedTimer(7);
  const mine = stamp(basis, { running: true, lastTask: 'phone race', ownerDeviceId: PHONE }, 'op_phone_race_1');
  const winner = running(basis, { id: 'op_pc_race_0001', task: 'pc race' });
  const op = { ...phoneStart(basis), phase: 'unknown', reason: 'original-source-changed', attempts: 1,
    proposal: { before: { timer: basis }, patch: { timer: mine } } };
  const verdict = T.classify(op, { timer: winner }, { reason: 'original-source-changed' });
  assert.equal(verdict.outcome, 'superseded');
  assert.equal(verdict.proof, 'N3');
  assert.equal(T.classify(op, { timer: mine }, { reason: 'original-source-changed' }).outcome, 'applied');
});

test('Stop: pings of the same session rebase; a peer Stop that logged the same session supersedes; anything else is held', () => {
  const start = AT - 1800000;
  const session = running(stoppedTimer(1), { device: PHONE, start, task: 'Work' });
  const pinged = stamp(session, { ...session, _csWrite: undefined, startedAt: AT - 60000, blockStartTime: AT - 60000, updatedAt: AT - 60000 }, 'op_ping_000001');
  const op = stopOp({ start, timerBefore: session });
  assert.equal(T.classify(op, { timer: pinged }, { reason: 'ordinary-timer-source-changed' }).outcome, 'rebase');
  const peerStop = stamp(session, { running: false, stopped: true, updatedBy: PC }, 'op_peer_stop_001');
  const peerEntry = stamp(null, { id: AT + 20000, ts: AT + 20000, tsStart: start, activity: 'Work' }, 'op_peer_stop_001');
  const logged = T.classify(op, { timer: peerStop, entries: { [`e_${AT + 20000}`]: peerEntry } }, { reason: 'ordinary-timer-source-changed', seamToleranceMs: 60000 });
  assert.equal(logged.outcome, 'superseded');
  assert.equal(logged.reason, 'already-logged-by-another-device');
  // A later peer end covers this Stop's whole interval: nothing of it is uncovered, so it is superseded.
  const farEnd = stamp(null, { id: AT + 900000, ts: AT + 900000, tsStart: start, activity: 'Work' }, 'op_peer_stop_001');
  assert.equal(T.classify(op, { timer: peerStop, entries: { [`e_${AT + 900000}`]: farEnd } }, { reason: 'ordinary-timer-source-changed' }).outcome, 'superseded');
  // An EARLIER peer end, even within the old two-minute seam, leaves time uncovered: held with exactly that gap.
  const earlier = stamp(null, { id: AT - 60000, ts: AT - 60000, tsStart: start, activity: 'Work' }, 'op_peer_stop_001');
  const differentEnd = T.classify(op, { timer: peerStop, entries: { [`e_${AT - 60000}`]: earlier } }, { reason: 'ordinary-timer-source-changed', seamToleranceMs: 120000 });
  assert.equal(differentEnd.outcome, 'held');
  assert.deepEqual(differentEnd.span, [start, AT]);
  assert.deepEqual(differentEnd.gaps, [[AT - 60000, AT]]);
  assert.equal(T.classify(op, { timer: peerStop, entries: {} }, { reason: 'ordinary-timer-source-changed' }).outcome, 'held');
  const replaced = running(peerStop, { device: PC, task: 'Other', start: AT + 60000, id: 'op_pc_other_001' });
  assert.equal(T.classify(op, { timer: replaced }, { reason: 'ordinary-timer-source-changed' }).outcome, 'held');
});

test('a chained Stop whose Start did not apply is held with its span (offline Start + Stop is uncovered time, Q2)', () => {
  const basis = stoppedTimer(2);
  const op = { ...stopOp({ start: AT, end: AT + 600000, timerBefore: basis }), dependsOn: 'op_89c3ff26phone' };
  const history = [{ id: 'op_89c3ff26phone', phase: 'fenced-reconciled' }];
  const verdict = T.classify(op, { timer: running(basis) }, { reason: 'ordinary-predecessor-unproven', history });
  assert.equal(verdict.outcome, 'held');
  assert.deepEqual(verdict.span, [AT, AT + 600000]);
});

test('an entry edit planned on a changed record is held (no automatic rule); a timer op with that reason is not', () => {
  const edit = { id: 'op_edit_000001', owner: OWNER, input: { name: 'retro-edit', records: [{ store: 'entries', id: 5, before: {}, after: {} }] } };
  const verdict = T.classify(edit, {}, { reason: 'entry-source-changed' });
  assert.equal(verdict.outcome, 'held');
  assert.deepEqual(verdict.domain, ['entries/5']);
});

test('owner ping/auto-log after a peer Stop: covered -> superseded, otherwise held; still own session -> null', () => {
  const start = AT - 1800000;
  const session = running(stoppedTimer(1), { device: PC, start, task: 'Work' });
  const ping = { id: 'op_ping_owner_1', device: PC, at: AT, owner: OWNER, input: { name: 'ping', observation: { facts: { session: start },
    source: { timer: session } } } };
  const peerStop = stamp(session, { running: false, stopped: true }, 'op_phone_stop_01');
  const covering = stamp(null, { id: AT + 5000, ts: AT + 5000, tsStart: start, activity: 'Work' }, 'op_phone_stop_01');
  assert.equal(T.classify(ping, { timer: peerStop, entries: { a: covering } }, { reason: 'observation-timer-source-changed' }).outcome, 'superseded');
  const short = stamp(null, { id: AT - 5000, ts: AT - 5000, tsStart: start, activity: 'Work' }, 'op_phone_stop_01');
  assert.equal(T.classify(ping, { timer: peerStop, entries: { a: short } }, { reason: 'observation-timer-source-changed' }).outcome, 'held');
  assert.equal(T.classify(ping, { timer: stamp(session, { ...session, _csWrite: undefined }, 'op_own_ping_002') }, { reason: 'observation-timer-source-changed' }), null);
  // TASK-140 review S1: a quick save of this device came first and began a new block of the same session: the check-in carries no time and is settled.
  const saved = more => ({ timer: stamp(session, { ...session, taskStartTime: start + 60000, trackingStartedAt: start, updatedBy: PC, _csWrite: undefined, ...more }, 'op_own_quick_01') });
  const reason = { reason: 'observation-timer-source-changed' }; assert.equal(T.classify(ping, saved(), reason).outcome, 'superseded');
  assert.equal(T.classify(ping, saved({ updatedBy: 'device-phone' }), reason), null);
  assert.equal(T.classify({ ...ping, input: { ...ping.input, name: 'automatic-log' } }, saved(), reason), null);
  // Only when it is proven that the check-in did not reach the server: sent, no answer, and the timer has moved on since. Then nobody can tell, and it is not settled.
  const mine = stamp(session, { ...session, blockStartTime: AT, startedAt: AT, _csWrite: undefined }, ping.id), sent = { ...ping, phase: 'unknown', attempts: 1, proposal: { patch: { timer: mine }, before: { timer: session } } };
  const later = { timer: stamp(mine, { ...saved().timer, _csWrite: undefined }, 'op_own_quick_02') };
  assert.equal(T.landing(sent, later).proof, 'U'); assert.equal(T.classify(sent, later, reason), null);
  assert.equal(T.landing(sent, saved()).proof, 'N3'); assert.equal(T.classify(sent, saved(), reason).outcome, 'superseded'); // another change took its place: proven
});

test('domain and disjointness: a scheduled block never shares a path with a timer command; unknown shapes never disjoint', () => {
  const start = T.domain(phoneStart(stoppedTimer(1)));
  assert.deepEqual(start, ['awayState', 'breakState', 'timer']);
  const block = { input: { name: 'scheduled-log', observation: { facts: { entry: { id: 'tpllog_t1_2026-12-07' } } } } };
  assert.deepEqual(T.domain(block), ['entries/tpllog_t1_2026-12-07']);
  assert.equal(T.disjoint(start, T.domain(block)), true);
  assert.equal(T.disjoint(T.domain({ input: { name: 'mystery' } }), T.domain(block)), false);
  assert.equal(T.disjoint(['entries/5'], T.domain({ proposal: { patch: { 'entries/e_5': {} } }, input: { name: 'x' } })), false, 'e_ aliases fold');
});

test('sameSession ignores only ping fields; Focus is never the same session', () => {
  const a = running(stoppedTimer(1), { device: PC });
  assert.equal(T.sameSession(a, { ...a, startedAt: 1, blockStartTime: 2, updatedAt: 3, _csWrite: null }), true);
  assert.equal(T.sameSession(a, { ...a, taskStartTime: a.taskStartTime + 1 }), false);
  assert.equal(T.sameSession(a, { ...a, updatedBy: PHONE }), false);
  assert.equal(T.sameSession({ ...a, mode: 'focus' }, { ...a, mode: 'focus' }), false);
});

test('uncoveredIntervals: entries and the running session cover; gaps are returned longest first', () => {
  const raw = { entries: { a: { ts: 200, tsStart: 100 }, b: { ts: 500, tsStart: 400, deleted: true } }, timer: { running: true, taskStartTime: 700 } };
  assert.deepEqual(T.uncoveredIntervals(0, 1000, raw), [[200, 700], [0, 100]]);
  assert.deepEqual(T.uncoveredIntervals(750, 900, raw), []);
  assert.deepEqual(T.uncoveredIntervals(5, 5, raw), []);
});

// I1 property: over generated (op, B, R), only a rebase verdict lets an entry-writing command proceed, and only when R
// is the same session as B (so the timer stop goes in the same CAS plan on the current revision). Every other outcome
// for an entry-writing command writes no entry (superseded) or nothing at all (held).
test('I1 property: an entry-writing command is rebased only onto the same running session; otherwise it never writes', () => {
  let seed = 7;
  const rand = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const start = AT - 1800000;
  for (let i = 0; i < 2000; i++) {
    const basis = running(stoppedTimer(1 + rand(3)), { device: PHONE, start, task: 'Work' });
    const shapes = [
      () => stamp(basis, { ...basis, _csWrite: undefined, startedAt: AT - rand(9) * 1000, blockStartTime: AT - rand(9) * 1000 }, 'op_ping_rand_01'),
      () => stamp(basis, { running: false, stopped: true }, 'op_peer_stop_rand'),
      () => running(basis, { device: PC, start: start + rand(5) * 60000, id: 'op_pc_rand_00001' }),
      () => running(basis, { device: PHONE, start: start + 1 + rand(5), id: 'op_auto_rand_001' }),
      () => basis,
    ];
    const raw = { timer: shapes[rand(shapes.length)](), entries: rand(2) ? { x: stamp(null, { id: 1, ts: AT + rand(3) * 30000, tsStart: start, activity: 'Work' }, 'op_peer_stop_rand') } : {} };
    const sealed = rand(3) === 0;
    const op = stopOp({ start, timerBefore: basis, ...(sealed ? { phase: 'unknown', reason: 'original-source-changed', attempts: 1,
      proposal: { before: { timer: basis }, patch: { timer: stamp(basis, { running: false }, 'op_stop_phone_01') } } } : {}) });
    const verdict = T.classify(op, raw, { reason: op.reason, seamToleranceMs: 60000 });
    if (verdict?.outcome === 'rebase') {
      assert.equal(T.sameSession(raw.timer, basis), true, `case ${i}`);
      assert.equal(raw.timer.taskStartTime, start);
      assert.equal(sealed, false, 'a sent command is never re-planned');
    }
    assert.ok(verdict === null || ['applied', 'rebase', 'superseded', 'held'].includes(verdict.outcome));
  }
});

// ── TASK-065 rework: review must-fix 2 and 6 (each of these returned `superseded`, or null, at c7c78ce) ──────────────
test('must-fix 2: a SENT Start whose ACK was lost and whose timer advanced two revisions (proof U) is held, never archived', () => {
  const basis = stoppedTimer(4);
  const op = { ...phoneStart(basis), phase: 'unknown', reason: 'original-source-changed', attempts: 1,
    proposal: { before: { timer: basis }, patch: { timer: stamp(basis, { running: true, lastTask: 'Work', ownerDeviceId: PHONE, ownerRoom: OWNER }, 'op_89c3ff26phone') } } };
  const peer = running(running(basis, { id: 'op_pc_a_000001' }), { id: 'op_pc_b_000001' });
  const verdict = T.classify(op, { timer: peer, entries: {} }, { reason: 'original-source-changed', observedAt: AT + 5000 });
  assert.equal(verdict.proof, 'U');
  assert.equal(verdict.outcome, 'held'); assert.equal(verdict.reason, 'outcome-unknown');
  assert.deepEqual(verdict.span, [AT, AT + 5000]);
});

test('must-fix 2: a never-sent Start overtaken only by a change THIS device made is held, never archived', () => {
  const basis = stoppedTimer(4);
  const own = running(basis, { device: PHONE, start: AT - 1000, id: 'op_phone_tab2_01' });
  const verdict = T.classify(phoneStart(basis), { timer: own, entries: {} }, { reason: 'ordinary-timer-source-changed', observedAt: AT + 3000 });
  assert.equal(verdict.outcome, 'held'); assert.equal(verdict.reason, 'not-overtaken-by-peer');
  const ownStop = stamp(basis, { running: false, stopped: true, ownerRoom: OWNER, updatedBy: PHONE }, 'op_phone_stop_01');
  assert.equal(T.classify(phoneStart(basis), { timer: ownStop }, { reason: 'ordinary-timer-source-changed' }).outcome, 'held');
});

test('must-fix 2: a proven peer Start keeps every uncovered part exactly (all gaps, no tolerance)', () => {
  const basis = stoppedTimer(2);
  const peer = running(basis, { start: AT + 120000 });
  const mid = stamp(null, { id: AT + 60000, ts: AT + 60000, tsStart: AT + 30000, activity: 'Peer' }, 'op_peer_entry_01');
  const verdict = T.classify(phoneStart(basis), { timer: peer, entries: { [`e_${AT + 60000}`]: mid } }, { reason: 'ordinary-timer-source-changed', observedAt: AT + 130000 });
  assert.equal(verdict.outcome, 'superseded');
  assert.deepEqual(verdict.gaps, [[AT, AT + 30000], [AT + 60000, AT + 120000]]);
  assert.deepEqual(verdict.uncovered, [AT + 60000, AT + 120000]);
});

test('must-fix 6: a one-press Stop (stop-and-log, not ordinary) whose endpoint id is taken is held, never a Keep-server conflict', () => {
  const start = AT - 1800000, session = running(stoppedTimer(1), { device: PC, start, task: 'Work' });
  const op = stopOp({ start, timerBefore: session, reason: 'physical-source-changed' });
  delete op.input.ordinary;
  op.input.timer.running = false;
  const verdict = T.classify(op, { timer: session, entries: { [`e_${AT}`]: { id: AT, ts: AT, tsStart: AT - 1000 } } }, { reason: 'physical-source-changed' });
  assert.equal(verdict.outcome, 'held'); assert.equal(verdict.reason, 'timer-command-conflict');
  // A Focus command keeps its own recovery (T2 constraint): not classified here.
  const focus = { ...op, input: { ...op.input, name: 'focus-start', focus: { v: 1 } } };
  assert.equal(T.classify(focus, { timer: session }, { reason: 'physical-source-changed' }), null);
});

test('MF6 fallback: classifiable() names exactly the conflicts M2 decides; the reversed-clock automatic log is not one of them', () => {
  const op = phoneStart(stoppedTimer());
  assert.equal(T.classifiable(op), true);                                     // the 4:05 Start: classified, never the fallback
  for (const reason of ['original-source-changed', 'entry-source-changed', 'timer-revision-changed', 'physical-source-changed']) {
    assert.equal(T.classifiable({ ...op, reason }), true, reason);
  }
  for (const reason of ['observation-end-precedes-source', 'captured-time-needs-resolution', 'newer-account-state-needs-resolution', null]) {
    assert.equal(T.classifiable({ ...op, reason }), false, String(reason));
  }
});

test('MF6 fallback: spanOf() is a Start\'s observed time, else the entry the command writes', () => {
  assert.deepEqual(T.spanOf(phoneStart(stoppedTimer()), AT + 17474), [AT, AT + 17474]);
  assert.deepEqual(T.spanOf(phoneStart(stoppedTimer()), null), [AT, AT]);
  const save = { at: AT, input: { name: 'quick-save', timer: {}, records: [{ store: 'entries', id: 9, before: null, after: { id: 9, tsStart: AT - 60000, ts: AT } }] } };
  assert.deepEqual(T.spanOf(save), [AT - 60000, AT]);
  const auto = { at: AT, input: { name: 'automatic-log', observation: { facts: { entry: { tsStart: AT - 120000, ts: AT } } } } };
  assert.deepEqual(T.spanOf(auto), [AT - 120000, AT]);
  assert.equal(T.spanOf({ at: AT, input: { name: 'undo', timer: {}, records: [] } }), null);
});

// ── TASK-066 (owner 2026-12-09): recovery of conflicts the classifier leaves unclassified ──────────────────────────
const MIN66 = 60000;
const autoLog = ({ start = AT, end = AT + 42 * MIN66, activity = 'PC Time', energy = 'shallow', reason = 'observation-end-precedes-source', id = 'op_child_auto_01' } = {}) => ({
  v: 1, owner: OWNER, uid: 'alice', device: PC, id, at: end, dependsOn: 'op_parent_auto_1', phase: 'conflict', reason, replannable: true,
  input: { name: 'automatic-log', observation: { facts: { session: start, entry: { id: end, tsStart: start, ts: end, activity, energy } } } } });
const confirmed = (start, end, { activity = 'PC Time', energy = 'shallow', op = 'op_parent_auto_1' } = {}) =>
  ({ [`e_${end}`]: { id: end, tsStart: start, ts: end, activity, energy, blockIntervalMin: Math.round((end - start) / MIN66), _csWrite: { operationId: op, revision: 1 } } });

test('TASK-066: an unclassified reversed-clock automatic log whose time R holds as the same work is superseded (N1, nothing to log)', () => {
  const op = autoLog();
  assert.equal(T.classify(op, { entries: confirmed(AT, AT + 45 * MIN66) }, { reason: op.reason }), null, 'the classifier does not decide it');
  const verdict = T.recover(op, { entries: confirmed(AT, AT + 45 * MIN66), timer: null }, { reason: op.reason });
  assert.equal(verdict.outcome, 'superseded');
  assert.equal(verdict.reason, 'unclassified-covered');
  assert.equal(verdict.proof, 'N1');
  assert.deepEqual(verdict.gaps, []);
  assert.deepEqual(verdict.span, [AT, AT + 42 * MIN66]);
});

test('TASK-066: coverage must be the SAME activity and energy, complete, and not the command\'s own write', () => {
  const op = autoLog();
  for (const [label, entries] of [
    ['other activity', confirmed(AT, AT + 45 * MIN66, { activity: 'Writing' })],
    ['other energy', confirmed(AT, AT + 45 * MIN66, { energy: 'deep' })],
    ['partial', confirmed(AT + MIN66, AT + 45 * MIN66)],
    ['deleted', { e_x: { ...Object.values(confirmed(AT, AT + 45 * MIN66))[0], deleted: true } }],
  ]) {
    const verdict = T.recover(op, { entries, timer: null }, { reason: op.reason });
    assert.equal(verdict.outcome, 'held', label);                              // the clock reason: preserved, never guessed
    assert.equal(verdict.reason, 'clock-behind', label);
    assert.deepEqual(verdict.span, [AT, AT + 42 * MIN66], label);
  }
  // Its own write on the server (op id named): never recovered (landed / identity-ambiguous: adopted elsewhere).
  assert.equal(T.recover(op, { entries: confirmed(AT, AT + 42 * MIN66, { op: op.id }) }, { reason: op.reason }), null);
});

test('TASK-066: without a clock reason an uncovered command keeps its previous behaviour (null); Focus and non-timer never', () => {
  assert.equal(T.recover(autoLog({ reason: 'cyclic-observation-dependency' }), { entries: {} }, { reason: 'cyclic-observation-dependency' }), null);
  // A covered additive command is superseded whatever the conflict reason: archiving it loses no time.
  assert.equal(T.recover(autoLog({ reason: 'uncommitted-local-accounting' }), { entries: confirmed(AT, AT + 45 * MIN66) },
    { reason: 'uncommitted-local-accounting' }).outcome, 'superseded');
  const focus = { ...autoLog(), input: { name: 'focus-complete', timer: { mode: 'focus' }, records: [] } };
  assert.equal(T.recover(focus, { entries: {} }, { reason: 'observation-end-precedes-source' }), null);
  assert.equal(T.recover({ ...autoLog(), input: { name: 'edit-entry', records: [] } }, { entries: {} }, { reason: 'observation-end-precedes-source' }), null);
  assert.equal(T.recover({ ...autoLog(), input: { name: 'legacy-accounting-caches', timer: {} } }, { entries: {} }, { reason: 'observation-end-precedes-source' }), null);
});

test('TASK-066: a reversed-clock Stop is held (no span when it logs nothing); an Undo is held without a span; a removing Save is never superseded', () => {
  const stop = stopOp({ start: AT, end: AT - 5 * MIN66, timerBefore: stoppedTimer(1), reason: 'ordinary-end-precedes-start' });
  stop.input.records = [];
  const held = T.recover(stop, { entries: {}, timer: running(stoppedTimer(1), { device: PHONE, start: AT }) }, { reason: stop.reason });
  assert.equal(held.outcome, 'held'); assert.equal(held.reason, 'clock-behind'); assert.equal(held.span, null);
  assert.deepEqual(held.domain, T.domain(stop));
  const undo = { ...autoLog(), input: { name: 'undo', timer: {}, records: [{ store: 'entries', id: 9, before: { id: 9, tsStart: AT, ts: AT + 9 * MIN66 }, after: { id: 9, tsStart: AT, ts: AT + 5 * MIN66 } }] } };
  const undoHeld = T.recover(undo, { entries: {} }, { reason: 'observation-end-precedes-source' });
  assert.equal(undoHeld.outcome, 'held'); assert.equal(undoHeld.span, null);
  const removing = { ...autoLog(), input: { name: 'quick-save', timer: {}, records: [{ store: 'entries', id: 9, before: { id: 9, tsStart: AT, ts: AT + 9 * MIN66, activity: 'PC Time', energy: 'shallow' }, after: { id: 9, deleted: true } }] } };
  assert.notEqual(T.recover(removing, { entries: confirmed(AT, AT + 45 * MIN66) }, { reason: 'observation-end-precedes-source' }).outcome, 'superseded');
});

test('TASK-066 rework 3 (SF-B): a staged command refused only at send time is held as recorded elsewhere, never as this clock; Focus is never recovered', () => {
  const reason = 'recorded-elsewhere-after-press';
  const sw = { ...autoLog({ reason }), input: { name: 'switch-task', timer: {}, records: [] } };
  const held = T.recover(sw, { entries: {}, timer: null }, { reason });
  assert.equal(held.outcome, 'held'); assert.equal(held.reason, 'recorded-elsewhere');
  // Never auto-settled by the clock-behind rule, and still not a reason classify() treats as stale.
  assert.equal(T.recover({ ...sw, hold: held }, { entries: {}, timer: null }, { reason, held: true }), null);
  assert.equal(T.classifiable(sw, reason), false);
  // Focus commands keep their previous recovery (the page no longer applies the send-time check to them).
  const exit = { ...autoLog({ reason }), input: { name: 'focus-exit', timer: { mode: 'focus' }, records: [] } };
  assert.equal(T.isFocus(exit), true);
  assert.equal(T.recover(exit, { entries: {}, timer: null }, { reason }), null);
});

test('TASK-066 rework: the shared page clock guard reasons are held (ping, Break, Away, Switch, Resume), never superseded or re-planned', () => {
  for (const reason of ['clock-behind-recorded-time', 'ordinary-clock-behind']) {
    const ping = { ...autoLog({ reason }), input: { name: 'ping', observation: { facts: { quiet: false, session: AT } } } };
    const held = T.recover(ping, { entries: {}, timer: null }, { reason });
    assert.equal(held.outcome, 'held'); assert.equal(held.reason, 'clock-behind'); assert.equal(held.span, null);
    const sw = { ...autoLog({ reason }), input: { name: 'switch-task', timer: {}, records: [{ store: 'entries', id: 9, before: null,
      after: { id: 9, tsStart: AT + 45 * MIN66, ts: AT + 42 * MIN66, activity: 'Writing', energy: 'deep' } }] } };
    assert.equal(T.recover(sw, { entries: {}, timer: null }, { reason }).outcome, 'held');
    // Covered automatic logs keep their deterministic archive (the covered rule runs first).
    assert.equal(T.recover(autoLog({ reason }), { entries: confirmed(AT, AT + 45 * MIN66), timer: null }, { reason }).outcome, 'superseded');
  }
});

test('TASK-086: only a proven End of this same Break supersedes a competing End', () => {
  const start = AT - 2 * MIN66;
  const timer = stamp(null, { running: false, ownerDeviceId: PHONE, ownerRoom: OWNER, lastTask: 'Writing' }, 'op_start_break');
  const pause = stamp(null, { ownerRoom: OWNER, active: true, startedAt: start, endsAt: AT + MIN66 }, 'op_start_break');
  const op = { owner: OWNER, device: PC, id: 'op_losing_end', reason: 'observation-timer-source-changed',
    input: { name: 'break-end', observation: { facts: { startedAt: start }, source: { timer, breakState: pause } } } };
  const winner = 'op_winning_end';
  const entry = stamp(null, { activity: 'Break', energy: 'recovery', tsStart: start, ts: AT, id: AT }, winner);
  const raw = { timer: running(timer, { task: 'Writing', start: AT, device: PHONE, id: winner }),
    breakState: { ...inactiveAux(pause, winner), startedBy: PHONE }, entries: { [`e_${AT}`]: entry } };
  assert.equal(T.classify(op, raw)?.outcome, 'superseded');
  for (const change of [
    { timer: { ...raw.timer, lastTask: 'Reading' } },
    { timer: stamp(raw.timer, raw.timer, 'op_later_timer') },
    { breakState: { ...inactiveAux(pause, 'op_other_end'), startedBy: PHONE } },
    { entries: {} },
    { entries: { [`e_${AT}`]: { ...entry, deleted: true } } },
    { entries: { [`e_${AT}`]: { ...entry, tsStart: start - 1 } } },
    { entries: { [`e_${AT}`]: stamp(null, entry, 'op_manual_log') } },
  ]) assert.equal(T.classify(op, { ...raw, ...change }), null);
  // A real guard-only write stamps both timer and breakState. The original Break row is unchanged.
  const next = 'op_next_switch';
  const later = { ...raw, timer: running(raw.timer, { task: 'Reading', start: AT + MIN66, id: next }),
    breakState: stamp(raw.breakState, raw.breakState, next) };
  assert.equal(T.classify(op, later)?.outcome, 'superseded');
  for (const invalid of [{ deleted: true }, { missed: true }, { retro: true }, { autoLogged: true },
    { activity: 'Manual' }, { tsStart: start - 1 },
    { ts: AT + 2 * MIN66 }, { _csWrite: null }, { _csWrite: { ...entry._csWrite, revision: 2 } }]) {
    assert.equal(T.classify(op, { ...later, entries: { [`e_${AT}`]: { ...entry, ...invalid } } }), null);
  }
  const directSwitch = { ...raw, timer: { ...raw.timer, lastTask: 'Reading' } };
  const expiry = structuredClone(op);
  expiry.input.observation.facts.automatic = true;
  assert.equal(T.classify(expiry, directSwitch)?.outcome, 'superseded');
  assert.equal(T.classify(op, directSwitch), null);
  assert.equal(T.classify(expiry, { ...directSwitch, entries: {} }), null);

  // Earlier builds could capture the already-resumed timer while the UI still showed this Break.
  const late = structuredClone(op);
  late.input.observation.frame = { breakActive: true, breakStartTs: start, breakEndsAt: pause.endsAt,
    _breakStateOwner: OWNER, currentTask: 'Writing' };
  late.input.observation.source = { timer: raw.timer, breakState: raw.breakState };
  for (const reason of ['observation-session-changed', 'break-source-changed']) {
    late.reason = reason;
    assert.equal(T.classify(late, raw)?.outcome, 'superseded');
    assert.equal(T.classify(late, directSwitch), null);
    assert.equal(T.classify(late, { ...raw, entries: {} }), null);
    assert.equal(T.classify(late, { ...raw, breakState: pause }), null);
    assert.equal(T.classify(late, { ...raw, entries: { [AT]: stamp(entry, entry, 'op_edit') } }), null);
  }
  late.input.observation.source.breakState = pause;
  assert.equal(T.classify(late, raw)?.outcome, 'superseded');
  late.input.observation.frame.breakStartTs++;
  assert.equal(T.classify(late, raw), null);
  late.input.observation.frame.breakStartTs = start;
  const pingAt = AT + 31 * MIN66;
  const pinged = { ...raw, timer: stamp(raw.timer, { ...raw.timer, blockStartTime: pingAt,
    startedAt: pingAt, updatedAt: pingAt }, 'op_ping'), breakState: stamp(raw.breakState, raw.breakState, 'op_ping') };
  late.input.observation.source = { timer: pinged.timer, breakState: pinged.breakState };
  assert.equal(T.classify(late, pinged)?.outcome, 'superseded');
  assert.equal(T.classify(late, { ...pinged, entries: {} }), null);
  assert.equal(T.classify(late, { ...pinged, timer: { ...pinged.timer, taskStartTime: AT + 1 } }), null);
});

// TASK-127: a check-in, or an answer to "Timer was running", that an earlier version kept offline.
const observed = (name, facts, { timer, dependsOn = null, at = AT, phase = 'conflict', id = `op_${name}_phone01` }) => ({ v: 1, owner: OWNER, uid: 'alice', device: PHONE, id, at,
  dependsOn, phase, reason: 'observation-session-changed', input: { name, observation: { facts, frame: {}, source: { timer, awayState: null, breakState: null } } } });
test('TASK-127: "I closed it" and then "accidental": the second answer is archived, the first one stands', () => {
  const start = AT - 3600000, closed = AT - 1200000, basis = running(null, { device: PHONE, start });
  const stopped = stamp(basis, { ...stoppedTimer(1), _csWrite: undefined, updatedBy: PHONE, updatedAt: AT - 60000 }, 'op_recovery_yes01');
  const entry = { id: closed, ts: closed, tsStart: start, activity: 'Work', energy: 'deep' }, raw = { timer: stopped, entries: { [`e_${closed}`]: entry } };
  const yes = { ...observed('recovery', { entry, intentional: true, session: start }, { timer: basis, id: 'op_recovery_yes01' }), phase: 'local-applied', reason: null };
  const no = observed('recovery', { entry: null, intentional: false, session: start }, { timer: basis, dependsOn: yes.id, id: 'op_recovery_no001' });
  const classify = history => T.classify(no, raw, { reason: no.reason, history });
  assert.deepEqual([classify([yes]).outcome, classify([yes]).reason, classify([yes]).span], ['superseded', 'answered-before', null]);
  // Without proof that this device's own first answer ended it, nothing is dropped: the time after it stays for the person to decide.
  for (const other of [[], [{ ...yes, device: PC }], [{ ...yes, phase: 'conflict' }], [{ ...yes, input: { ...yes.input, observation: { facts: { ...yes.input.observation.facts, session: start - 1 } } } }]]) {
    const kept = classify(other); assert.equal(kept.outcome, 'held'); assert.deepEqual(kept.gaps, [[closed, AT]]);
  }
});
test('TASK-127: an answer kept offline is held or archived when another device ended the session, never a blocking conflict', () => {
  const start = AT - 3600000, closed = AT - 1200000, basis = running(null, { device: PHONE, start });
  const facts = { entry: { id: closed, ts: closed, tsStart: start, activity: 'Work', energy: 'deep' }, intentional: true, session: start };
  const ended = end => ({ timer: stamp(basis, { running: false, stopped: true, ownerRoom: OWNER, updatedBy: PC, updatedAt: end }, 'op_pc_stop_0001'),
    entries: { [`e_${end}`]: { id: end, ts: end, tsStart: start, activity: 'Work', energy: 'deep' } } });
  const yes = observed('recovery', facts, { timer: basis }), at = end => T.classify(yes, ended(end), { reason: yes.reason, history: [] });
  assert.equal(at(AT).outcome, 'superseded'); assert.equal(at(closed - 600000).outcome, 'held'); assert.deepEqual(at(closed - 600000).gaps, [[closed - 600000, closed]]);
});
test('TASK-127: a Stop behind an overtaken check-in is judged by itself; behind anything else that did not apply it is held as before', () => {
  const start = AT - 1800000, basis = running(null, { device: PHONE, start }), end = AT + 600000;
  const raw = { timer: stamp(basis, { running: false, stopped: true, ownerRoom: OWNER, updatedBy: PC, updatedAt: end }, 'op_pc_stop_0002'),
    entries: { [`e_${end}`]: { id: end, ts: end, tsStart: start, activity: 'Work', energy: 'deep' } } };
  const ping = { ...observed('ping', { session: start }, { timer: basis }), phase: 'fenced-reconciled' };
  const stop = { ...stopOp({ start, timerBefore: basis }), dependsOn: ping.id }, reason = history => T.classify(stop, raw, { reason: stop.reason, history }).reason;
  assert.equal(reason([ping]), 'already-logged-by-another-device');
  assert.equal(reason([]), 'predecessor-not-applied');
  assert.equal(reason([{ ...ping, device: PC }]), 'predecessor-not-applied');
  assert.equal(reason([{ ...ping, input: { name: 'end-away', timer: {} } }]), 'predecessor-not-applied');
});

// TASK-128 (DECISIONS #85): a Start whose predecessor another device overtook, and a Focus another device ended.
const MIN128 = 60000, stoppedBy = (basis, end, id = 'op_pc_stop_0128') => stamp(basis, { running: false, stopped: true, ownerRoom: OWNER, updatedBy: PC, updatedAt: end }, id);
const logged128 = (start, end, activity = 'Work', extra = {}) => ({ [`e_${end}`]: { id: end, ts: end, tsStart: start, activity, energy: 'deep', ...extra } });
/** The phone: Work until AT - 5 min, its Stop overtaken and kept for review, and now a Start at AT behind it. */
function behindOvertaken() {
  const basis = running(null, { device: PHONE, start: AT - 30 * MIN128, id: 'op_phone_start_01' });
  const parent = { ...stopOp({ start: AT - 30 * MIN128, end: AT - 5 * MIN128, timerBefore: basis }), hold: { reason: 'session-ended-elsewhere' } };
  const op = { ...phoneStart(basis), id: 'op_next_phone_01', dependsOn: parent.id };
  const ask = (raw, extra = {}, change = {}) => T.classify({ ...op, ...change }, raw, { reason: op.reason, history: [], began: [AT, AT + 30 * MIN128], ...extra });
  return { basis, op, ask };
}
test('TASK-128: a never-sent Start behind an overtaken press goes on with its own start when nobody else has any of its time', () => {
  const { basis, ask } = behindOvertaken(), raw = { timer: stoppedBy(basis, AT - 10 * MIN128), entries: logged128(AT - 30 * MIN128, AT - 10 * MIN128) };
  assert.deepEqual([ask(raw).outcome, ask(raw).reason, ask(raw).proof], ['rebase', 'server-idle', 'N1']);
  assert.equal(ask({ ...raw, awayState: { active: false, startedAt: AT }, breakState: { active: false, startedAt: AT } }).outcome, 'rebase');
  // Time logged after the Start that does not count any more takes nothing: a deleted entry, and one that ends exactly at the Start.
  assert.equal(ask({ ...raw, entries: { ...raw.entries, ...logged128(AT, AT + MIN128, 'Gone', { deleted: true }) } }).outcome, 'rebase');
  assert.equal(ask({ ...raw, entries: logged128(AT - 30 * MIN128, AT) }).outcome, 'rebase');
});
test('TASK-128: the same Start is kept with its known start and end as soon as anybody else has some of its time', () => {
  const { basis, ask } = behindOvertaken(), idle = stoppedBy(basis, AT - 10 * MIN128), held = (raw, gaps, extra, change) => {
    const verdict = ask(raw, extra, change); assert.equal(verdict.outcome, 'held'); assert.deepEqual(verdict.span, [AT, AT + 30 * MIN128]); assert.deepEqual(verdict.gaps, gaps); };
  const at = minute => AT + minute * MIN128;
  held({ timer: stoppedBy(basis, at(10)), entries: logged128(AT - 30 * MIN128, at(10)) }, [[at(10), at(30)]]);
  held({ timer: running(idle, { task: 'PC work', start: at(20) }), entries: {} }, [[AT, at(20)]]);
  held({ timer: running(idle, { task: 'PC work', start: AT - MIN128 }), entries: {} }, []);
  held({ timer: idle, awayState: { active: true, startedAt: at(12) }, entries: {} }, [[AT, at(12)]]);
  held({ timer: idle, breakState: { active: true, startedAt: at(12) }, entries: {} }, [[AT, at(12)]]);
  held({ timer: idle, entries: logged128(at(5), at(6), 'By hand') }, [[AT, at(5)], [at(6), at(30)]]);
  // It may have been sent: then it is never moved to another basis (#49), whatever the server shows.
  held({ timer: idle, entries: {} }, [[AT, at(30)]], {}, { attempts: 1, proposal: { patch: { timer: stamp(basis, { running: true }, 'op_next_phone_01') } } });
  // Another account's timer is nobody's "idle".
  held({ timer: { ...idle, ownerRoom: 'uid_bob' }, entries: {} }, [[AT, at(30)]]);
});
test('TASK-128: without a word from the page the end is when this session was last seen running, never now', () => {
  const { basis, ask } = behindOvertaken(), raw = { timer: running(stoppedBy(basis, AT), { start: AT + 20 * MIN128 }), entries: {} };
  assert.deepEqual(ask(raw, { began: undefined, observedAt: AT + 3 * MIN128 }).span, [AT, AT + 3 * MIN128]);
  assert.deepEqual(ask(raw, { began: undefined }).span, [AT, AT]);
});
test('TASK-128: only a Start goes on; a Stop, a switch or an Away behind an overtaken press is kept as before', () => {
  const { basis } = behindOvertaken(), raw = { timer: stoppedBy(basis, AT - 10 * MIN128), entries: {} };
  const stop = { ...stopOp({ start: AT - 4 * MIN128, end: AT, timerBefore: basis, id: 'op_stop_phone_02' }), dependsOn: 'op_stop_phone_01' };
  const verdict = T.classify(stop, raw, { reason: stop.reason, history: [] });
  assert.deepEqual([verdict.outcome, verdict.reason, verdict.span], ['held', 'predecessor-not-applied', [AT - 4 * MIN128, AT]]);
  assert.equal(T.startStands(stop, raw), false);
});
/** The phone ends its Focus at AT; another device took it over and changed it. */
function focusExit(change = {}) {
  const basis = { ...running(null, { device: PHONE, start: AT - 20 * MIN128, id: 'op_focus_start_01' }), mode: 'focus' };
  const entry = { id: AT, ts: AT, tsStart: AT - 20 * MIN128, activity: 'Deep reading', energy: 'deep' };
  const op = { v: 1, owner: OWNER, uid: 'alice', device: PHONE, id: 'op_focus_exit_01', at: AT, dependsOn: null, phase: 'conflict', reason: 'focus-timer-source-changed',
    input: { name: 'focus-exit', focus: { v: 1 }, timer: { running: false, stopped: true }, timerBefore: basis, records: [{ store: 'entries', id: AT, before: null, after: entry }] }, ...change };
  return { basis, op, ask: (raw, reason = op.reason) => T.classify(op, raw, { reason, history: [] }) };
}
test('TASK-128: a Focus another device ended is settled when all of it is logged, else kept with exactly what is missing', () => {
  const { basis, ask } = focusExit(), start = AT - 20 * MIN128, all = { timer: stoppedBy(basis, AT + 15 * MIN128), entries: logged128(start, AT + 15 * MIN128, 'Deep reading') };
  assert.equal(ask(all).outcome, 'superseded');
  assert.equal(ask(all, 'focus-session-changed').outcome, 'superseded');
  const part = ask({ timer: stoppedBy(basis, AT - 4 * MIN128), entries: logged128(start, AT - 4 * MIN128, 'Deep reading') });
  assert.equal(part.outcome, 'held'); assert.deepEqual(part.gaps, [[AT - 4 * MIN128, AT]]);
  const still = ask({ timer: { ...running(basis, { start }), mode: 'focus' }, entries: {} });
  assert.equal(still.outcome, 'held'); assert.deepEqual(still.gaps, [], 'it runs there: nothing to log twice');
});
test('TASK-128: a Focus is never given up without proof, and a clock conflict of a Focus keeps its earlier recovery', () => {
  const { basis, op, ask } = focusExit(), all = { timer: stoppedBy(basis, AT), entries: logged128(AT - 20 * MIN128, AT, 'Deep reading') };
  for (const reason of ['observation-clock-regressed', 'ordinary-clock-regressed', 'operation-rejected']) assert.equal(ask(all, reason), null, reason);
  const own = { ...all, timer: { ...all.timer, updatedBy: PHONE } }; assert.equal(T.classify(op, own, { reason: op.reason, history: [] }).outcome, 'held');
  const sent = { ...op, attempts: 1, proposal: { patch: { timer: stamp(basis, { running: false }, op.id) } } };
  const landed = T.classify(sent, { timer: stamp(basis, { running: false }, op.id), entries: {} }, { reason: op.reason, history: [] });
  assert.deepEqual([landed.outcome, landed.reason], ['applied', 'operation-on-server'], 'its own write is on the server');
});
test('TASK-128: an Away or a break that is on counts as taken time from its start', () => {
  assert.deepEqual(T.uncoveredIntervals(AT, AT + 10, { awayState: { active: true, startedAt: AT + 4 } }), [[AT, AT + 4]]);
  assert.deepEqual(T.uncoveredIntervals(AT, AT + 10, { breakState: { active: true, startedAt: AT } }), []);
  assert.deepEqual(T.uncoveredIntervals(AT, AT + 10, { breakState: { active: false, startedAt: AT } }), [[AT, AT + 10]]);
});
/** A break here from AT - 20, on the server at `basis`; it ends here at AT and the work goes on until AT + 30. */
function breakEnd({ automatic = false, ran = 30, ...change } = {}) {
  const basis = stoppedBy(null, AT - 20 * MIN128, PHONE), pause = { ownerRoom: OWNER, active: true, startedAt: AT - 20 * MIN128, endsAt: AT, updatedAt: AT - 20 * MIN128, startedBy: PHONE, _csWrite: { revision: 1, operationId: 'op_break_start_01' } };
  const op = { v: 1, owner: OWNER, uid: 'alice', device: PHONE, id: 'op_break_end_0001', at: AT, dependsOn: null, phase: 'conflict', reason: 'observation-timer-source-changed',
    input: { name: 'break-end', observation: { facts: { startedAt: pause.startedAt, automatic, session: AT - 40 * MIN128, intervalMin: 30, entry: { id: AT, ts: AT, tsStart: pause.startedAt, activity: 'Break', energy: 'recovery' } },
      frame: { currentTask: 'Work' }, source: { timer: basis, breakState: pause } } }, ...change };
  return { basis, op, ask: (raw, extra = {}) => T.classify(op, { breakState: { ...pause, active: false }, ...raw }, { reason: op.reason, history: [], began: [AT, AT + ran * MIN128], ...extra }) };
}
test('TASK-128: work that goes on after a break which another device ended first goes on with its own start, or is kept with it', () => {
  const at = minute => AT + minute * MIN128;
  for (const automatic of [false, true]) {
    const { basis, ask } = breakEnd({ automatic }), idle = stoppedBy(basis, at(-3));
    const on = ask({ timer: idle, entries: logged128(at(-5), at(-3)) });
    if (!automatic) assert.deepEqual([on.outcome, on.reason, on.proof], ['rebase', 'server-idle', 'N1']);
    else assert.deepEqual([on.outcome, on.reason, on.gaps], ['held', 'session-ended-elsewhere', [[AT, at(30)]]], 'over by itself: nobody pressed anything, so nothing goes on (review R2-1)');
    const part = ask({ timer: stoppedBy(basis, at(10)), entries: logged128(at(-5), at(10), 'PC work') });
    assert.deepEqual([part.outcome, part.span, part.gaps], ['held', [AT, at(30)], [[at(10), at(30)]]]);
    const none = ask({ timer: running(idle, { task: 'PC work', start: at(-5) }), entries: {} }); assert.deepEqual([none.outcome, none.span], ['superseded', null], 'the PC has all of it: settled, and nothing waits for it');
  }
});
test('TASK-128: a break that two devices see end at the same moment starts nothing again, and a write that may have landed is not moved', () => {
  const { basis, ask } = breakEnd({ automatic: true, ran: 0.5 }), idle = { timer: stoppedBy(basis, AT), entries: {} };
  assert.notEqual(ask(idle)?.outcome, 'rebase'); assert.notEqual(ask(idle, { began: undefined })?.outcome, 'rebase');
  const sent = breakEnd({ attempts: 1, proposal: { patch: { timer: stamp(basis, { running: true }, 'op_break_end_0001') } } });
  assert.notEqual(sent.ask(idle)?.outcome, 'rebase');
  // It did reach the server, or may have: nothing is put aside or offered a second time (review R2-4).
  for (const automatic of [false, true]) {
    const landed = breakEnd({ automatic, attempts: 1, proposal: { patch: { timer: stamp(basis, { running: true }, 'op_break_end_0001') } } });
    assert.equal(landed.ask({ timer: stamp(basis, { ...running(basis, { device: PHONE, start: AT }), _csWrite: undefined }, 'op_break_end_0001'), entries: {} }), null);
    assert.equal(landed.ask({ timer: stoppedBy(stoppedBy(basis, AT), AT + 5 * MIN128), entries: {} }), null);
  }
});
test('TASK-128: only what a person pressed goes on; a Start that the app made by itself does not (review R2-1)', () => {
  const { basis, op, ask } = behindOvertaken(), idle = { timer: stoppedBy(basis, AT - 10 * MIN128), entries: {} }, own = { ...op, eventKey: `auto-start:${PHONE}:${AT}` };
  assert.equal(ask(idle).outcome, 'rebase'); assert.deepEqual([T.byItself(op), T.byItself(own)], [false, true]); assert.equal(T.startStands(own, idle), false);
  assert.equal(ask(idle, {}, { eventKey: own.eventKey }).outcome, 'held');
});
test('TASK-128: "accidental" kept for review says up to when the work ran on, and nothing is kept when another device has all of it', () => {
  const start = AT - 3600000, closed = AT - 1200000, later = AT + 1500000, basis = running(null, { device: PHONE, start });
  const no = observed('recovery', { entry: null, intentional: false, session: start }, { timer: basis });
  const ask = (end, began) => T.classify(no, { timer: stamp(basis, { running: false, stopped: true, ownerRoom: OWNER, updatedBy: PC, updatedAt: end }, 'op_pc_stop_0003'),
    entries: { [`e_${end}`]: { id: end, ts: end, tsStart: start, activity: 'Work', energy: 'deep' } } }, { reason: no.reason, history: [], began });
  assert.deepEqual([ask(closed).span, ask(closed).gaps], [[start, AT], [[closed, AT]]]);
  assert.deepEqual([ask(closed, [start, later]).span, ask(closed, [start, later]).gaps], [[start, later], [[closed, later]]]);
  assert.equal(ask(AT, [start, AT]).outcome, 'superseded');
});

// TASK-140: pressed while the screen still showed an older session than the server timer it was noted with.
const guardOf = (timer, change = {}) => ({ ownerRoom: OWNER, ownerDeviceId: timer.ownerDeviceId, running: !!timer.running, taskStartTime: timer.taskStartTime ?? null, blockStartTime: timer.blockStartTime ?? null, ...change });
const over = (name, timer, guard, input = {}) => ({ v: 1, owner: OWNER, uid: 'alice', device: PHONE, id: 'op_over_new_01', at: AT, dependsOn: null, phase: 'conflict', reason: 'timer-source-changed',
  input: { name, timer: { running: name !== 'stop-and-log' }, records: [], timerBefore: timer, timerGuard: guard, auxBefore: { awayState: null, breakState: null }, ...input } });

test('TASK-140: "Take over" noted with a new timer over an old screen is kept for review, not planned again for ever', () => {
  const old = running(null, { start: AT - 600000 }), stopped = stamp(old, { ...stoppedTimer(1), _csWrite: undefined }, 'op_pc_stop_0001'), next = running(stopped, { start: AT - 1000, task: 'Next', id: 'op_pc_next_0001' });
  for (const now of [stopped, next]) {
    const op = over('takeover-timer', now, guardOf(old)), verdict = T.classify(op, { timer: now, entries: {} }, { reason: op.reason });
    assert.equal(verdict.outcome, 'held', JSON.stringify(verdict)); assert.equal(verdict.reason, 'not-overtaken-by-peer');
  }
});

test('TASK-140: a Start noted with a timer that already runs is kept for review with its time, not planned again for ever', () => {
  const now = running(stoppedTimer(2), { start: AT + 1000 }), op = { ...phoneStart(now), reason: 'active-timer-unproven' };
  const verdict = T.classify(op, { timer: now, entries: {} }, { reason: op.reason, observedAt: AT + 60000 });
  assert.equal(verdict.outcome, 'held'); assert.deepEqual(verdict.span, [AT, AT + 60000]);
});

test('TASK-140: a check-in that moved only the block start is planned again, as before', () => {
  const now = running(null, { start: AT - 600000 }), op = over('takeover-timer', now, guardOf(now, { blockStartTime: AT - 900000 }));
  assert.equal(T.classify(op, { timer: now, entries: {} }, { reason: op.reason }).outcome, 'rebase');
});

test('TASK-140: Focus ended in two tabs: the second end is kept for review when the timer was replaced, and keeps its own decision when it was not', () => {
  const { basis, op } = focusExit({ reason: 'physical-source-changed' }), entries = logged128(AT - 20 * MIN128, AT, 'Deep reading');
  const replaced = stamp(basis, { ...basis, running: false, stopped: true, updatedBy: PHONE }, 'op_focus_exit_00');
  assert.equal(T.classify(op, { timer: replaced, entries }, { reason: op.reason }).outcome, 'held');
  // Two devices in the same millisecond keep the decision they had (#85, limit 7): the rule is for two tabs of one device.
  assert.equal(T.classify(op, { timer: { ...replaced, updatedBy: PC }, entries }, { reason: op.reason }), null);
  assert.equal(T.classify(op, { timer: basis, entries }, { reason: op.reason }), null);
});
