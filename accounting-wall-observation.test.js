// Storage wall (Jomar, 2026-11-22): a provisional Start that could not enter the full envelope stays in its intake
// slot. A later small heartbeat must never write a provisionalObserved marker for it into the envelope, or load()
// rejects the envelope ("Unreadable accounting envelope") on every load and logging stays paused permanently.
import test from 'node:test';
import assert from 'node:assert/strict';
import './accounting-command.js';

const { AccountingCommand } = globalThis;
const OWNER = 'uid_alice', ENVELOPE = `ta3-accounting-state-v1:${OWNER}`;

function fullStorage(envelopeLimit) {
  const data = new Map();
  const quota = () => Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
  return { data,
    get length() { return data.size; }, key: i => [...data.keys()][i] ?? null,
    getItem: k => data.has(k) ? data.get(k) : null, removeItem: k => { data.delete(k); },
    setItem(k, v) { if (k === ENVELOPE && String(v).length > envelopeLimit) throw quota(); data.set(k, String(v)); } };
}

test('a heartbeat for a Start held in intake never writes an orphan provisionalObserved marker', async () => {
  const storage = fullStorage(400); let n = 0;
  const coordinator = AccountingCommand.createCoordinator({ storage, lock: (owner, fn) => fn(), transport: {},
    identity: () => ({ owner: OWNER, uid: 'alice', device: 'device-a', generation: 0 }),
    randomId: () => `op_test_${String(++n).padStart(4, '0')}`, same: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    prepare: () => ({ status: 'wait', reason: 'test' }), project: () => null, reconcile: () => null, apply: () => {} });
  // The ~5K Start op: captured in its own slot, but too large for the envelope.
  const start = coordinator.capture({ name: 'ordinary-start', ordinary: { v: 1, kind: 'start' }, pad: 'x'.repeat(5000) }, { at: 1000 });
  // The small heartbeat for it: the envelope could grow by this much.
  await coordinator.observeProvisional(start.id, 2000);
  const raw = storage.getItem(ENVELOPE);
  if (raw != null) {
    const state = JSON.parse(raw);
    for (const id of Object.keys(state.provisionalObserved || {}))
      assert.ok([...state.queue, ...state.history].some(op => op.id === id), `envelope references ${id}, which it does not hold`);
  }
  assert.doesNotThrow(() => coordinator.snapshot(OWNER), 'the envelope must stay loadable');
  // Nothing is lost: the Start and its observation stay held in intake until the envelope has room.
  assert.ok(storage.getItem(`ta3-accounting-capture-v1:${OWNER}:${start.id}`), 'the Start stays in intake');
  assert.equal([...storage.data.keys()].filter(k => k.startsWith(`ta3-accounting-capture-v1:${OWNER}:`)).length, 2, 'the observation stays in intake too');
});

// TASK-093: drive the shipped Stop path with independent poll and wall clocks.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { isDeepStrictEqual } from 'node:util';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
function shipped(name) {
  const start = html.indexOf(name);
  assert.ok(start >= 0, name);
  return html.slice(start, html.indexOf('\n}', start) + 2);
}
const stopCode = ['function accountingClockEntryEnd(', 'function accountingClockFloor(',
  'async function ordinaryCaptureSettles(', 'function ordinaryPressTarget(', 'async function captureOrdinaryTimer(', 'function longTimerGate(']
  .map(shipped).join('\n') + '\n' + html.match(/^const LONG_TIMER_(LIMIT_MS|STOP_WAITS) = .*$/gm).join('\n'); // TASK-103: the shipped gate and limit

async function waitingStop({ elapsed = 100, wall = 121000, change, overlap = false, check = null } = {}) {
  const identity = { owner: 'a', device: 'pc' };
  const frame = { running: true, currentTask: 'Work', taskStartTime: 1000, blockStartTime: 1000,
    timerOwnerDeviceId: 'pc', _timerStateOwner: 'a' };
  let now = 120000, ticks = 0, settled = false;
  const submitted = [], entries = [];
  const coordinator = {
    failedCaptures: () => [], captures: () => [], snapshot: () => ({ queue: [{ device: 'pc' }] }),
    submit(input) { submitted.push(input); return { status: 'pending' }; }
  };
  const noop = () => {};
  class Wall extends Date { static now() { return now; } }
  await runInNewContext(stopCode + '\ncaptureOrdinaryTimer("stop")', {
    Date: Wall, performance: { now: () => ticks }, window: {}, roomCode: 'a', syncedDeviceId: 'pc',
    clearTimeout: noop, setTimeout(resolve) {
      ticks += elapsed;
      now = wall;
      frame.blockStartTime = check ?? 120500; // ping committed after the press
      if (overlap) entries.push({ tsStart: 110000, ts: 122000 });
      if (change === 'session') frame.taskStartTime++;
      if (change === 'account') identity.owner = frame._timerStateOwner = 'b';
      settled = true;
      resolve();
    },
    ordinaryCaptureAllowed: () => settled, timeAckOpenOperation: noop, accountingHeld: noop,
    accountingCoordinator: () => coordinator, accountingIdentity: () => identity,
    ordinaryProvisionalState: noop, accountingWaitingBefore: noop, accountingCheckWaits: () => check, captureAccountingFrame: () => ({ ...frame }), cloneUndoValue: structuredClone,
    TimeAckCore: { same: (a, b) => isDeepStrictEqual(structuredClone(a), structuredClone(b)) },
    timeAckBlocks: noop, entries, focusRedemptions: [], _accountingRawEntries: {}, _accountingRawTimer: null,
    document: { addEventListener: noop, removeEventListener: noop, getElementById: () => ({ value: '30' }) }, canonicalizeActivityInput: x => x,
    toDateKey: noop, getBucket: noop, validateEntry: noop, draftStoppedTimer: noop,
    buildAccountingInput: (kind, before, after, options) => ({ after, at: options.at }),
    renderOrdinaryProvisional: noop, renderTimeAckStatus: noop,
    longTimerSession: () => ({ start: frame.taskStartTime }),
    askLongTimerEnd: () => { throw Error('asked under the limit'); }
  });
  return submitted;
}

for (const wall of [90000, 120000, 240000]) {
  test('Stop refuses a throttled poll after 5s with wall time ' + wall, async () => {
    assert.equal((await waitingStop({ elapsed: 5100, wall })).length, 0);
  });
}
for (const change of ['account', 'session']) {
  test('Stop refuses changed ' + change, async () => {
    assert.equal((await waitingStop({ change })).length, 0);
  });
}
test('Stop uses settlement time after the ping, within both deadlines', async () => {
  for (const wall of [121000, 124999]) {
    const commands = await waitingStop({ wall });
    assert.equal(commands.length, 1);
    const [command] = commands;
    assert.equal(command.conflict, undefined);
    assert.equal(command.at, wall);
    assert.equal(command.ordinary.endpoint, wall);
    assert.deepEqual(command.after.entries.map(e => [e.tsStart, e.ts]), [[1000, wall]]);
  }
  assert.equal((await waitingStop({ elapsed: 5000 })).length, 0);
});
test('TASK-127: when the check-in is still not answered after the wait, Stop keeps the time of the press', async () => {
  const [command] = await waitingStop({ wall: 124500, check: 119000 });
  assert.equal(command.conflict, undefined);
  assert.equal(command.at, 120000);
  assert.deepEqual(command.after.entries.map(e => [e.tsStart, e.ts]), [[1000, 120000]]);
  const [later] = await waitingStop({ wall: 124500, check: 121000 }); // the check-in came during the wait: never before it
  assert.equal(later.conflict, undefined);
  assert.equal(later.at, 121000);
  assert.equal((await waitingStop({ wall: 120000 + 8 * 3600000, check: 119000 })).length, 0);
});
test('Stop refuses a forward wall jump at or past five seconds even when the poll is prompt', async () => {
  for (const wall of [125000, 240000, 120000 + 8 * 3600000]) {
    assert.equal((await waitingStop({ wall })).length, 0);
  }
});
test('Stop flags settlement behind the ping or an overlapping confirmed entry', async () => {
  for (const options of [{ wall: 120200 }, { overlap: true }]) {
    const [command] = await waitingStop(options);
    assert.equal(command.conflict, 'ordinary-clock-behind');
  }
});

// TASK-106 (103-2): the 4-hour question is asked by name (LONG_TIMER_CHANGES), so a new command that logs the running block
// would save it unasked. Every command name the app stages must be decided here: asked, or listed with the reason it is not.
const LONG_TIMER_NOT_ASKED = {
  // A window is cut out of the session: its callers ask themselves (checked below).
  'common-log': 'window', 'quick-retro-log': 'window', 'retro-log': 'window', 'same-as-last-log': 'window',
  // Confirmed entries only; the running block is not logged.
  'activity-cleanup': 'entries', 'clear-selected-entries': 'entries', 'delete-entry': 'entries', repairDataDoctorDuplicates: 'entries',
  repairDataDoctorFlaggedEntries: 'entries', repairDataDoctorMetadata: 'entries', 'retro-bulk-category': 'entries', 'retro-edit': 'entries',
  'sleep-log': 'entries', undo: 'entries',
  // The timer changes hands or is dropped; nothing is logged.
  'reset-timer': 'no entry', 'takeover-timer': 'no entry',
  // Away and Focus have their own clocks; the ordinary block was logged (and asked about) when they began.
  'end-away': 'other clock', 'focus-exit': 'other clock', 'focus-skip-break': 'other clock', 'focus-start': 'other clock',
  'focus-takeover': 'other clock', 'start-sprint': 'other clock'
};
const LONG_TIMER_OBSERVATIONS = {
  'automatic-log': 'PC Time stops at the limit (longTimerHoldsPcTime)', recovery: 'handleRecovery asks past the limit', ping: 'logs nothing',
  'break-end': 'logs the Break', 'scheduled-log': 'logs a scheduled window', 'focus-learning-finish': 'Focus',
  'not a plain name: job.name': 'a retained Focus job sent again (focus-mode.js); Focus has its own clock'
};
test('every command that is staged is covered by the 4-hour question or listed as not needing it', async () => {
  const { readdirSync } = await import('node:fs');
  const asked = new Set([...html.match(/^const LONG_TIMER_CHANGES = new Set\(\[(.*?)\]\)/m)[1].matchAll(/'([^']+)'/g)].map(m => m[1]));
  const files = readdirSync(new URL('.', import.meta.url)).filter(name => name === 'index.html' || name.endsWith('.js') && !name.includes('.test.'));
  const app = files.map(name => readFileSync(new URL('./' + name, import.meta.url), 'utf8')).join('\n');
  const named = call => [...app.matchAll(new RegExp(`(?<!function )\\b${call}\\(\\s*('([^']+)'|[^,)]*)`, 'g'))].map(m => m[2] || `not a plain name: ${m[1]}`);
  const changes = named('stageAccountingChange').filter(name => name !== 'not a plain name: name'); // its own retry with the answer
  assert.ok(changes.length > 25);
  assert.deepEqual([...new Set(changes)].filter(name => !asked.has(name) && !Object.hasOwn(LONG_TIMER_NOT_ASKED, name)), [],
    'a new command: add it to LONG_TIMER_CHANGES if it logs the running block, otherwise list it here with the reason');
  assert.deepEqual([...asked, ...Object.keys(LONG_TIMER_NOT_ASKED)].filter(name => !changes.includes(name)), [], 'a listed command is gone');
  assert.deepEqual([...asked].filter(name => Object.hasOwn(LONG_TIMER_NOT_ASKED, name)), []);
  assert.deepEqual([...new Set(named('stageAccountingObservation'))].sort(), Object.keys(LONG_TIMER_OBSERVATIONS).sort());
  // Nothing reaches the coordinator past those two, except the ordinary Start/Stop (asks itself) and the hydrate.
  assert.equal([...app.matchAll(/\bcoordinator\.submit\(/g)].length, 4);
  // Every caller that cuts a window out of the session asks first.
  const cuts = app.split(/\n(?=(?:async )?function )/).filter(part => part.includes('= draftCarveRunningSession('));
  assert.equal(cuts.length, 4);
  for (const part of cuts) assert.match(part, /longTimerGate\('window', tsStart\)/);
});
