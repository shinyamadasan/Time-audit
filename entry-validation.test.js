import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const storage = readFileSync(new URL('./storage.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const index = readFileSync(new URL('./index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// Historical listener/source-write assertions retain their original expectations on pinned source.
// Current coordinator/SDK behavior is qualified separately in accounting-staged-effects.spec.js.
const historicalListener = readFileSync(new URL('./accounting-hazards/baseline-entry-validation-listener.js.txt', import.meta.url), 'utf8');
const historicalSync = readFileSync(new URL('./accounting-hazards/baseline-storage-sync-entries.js.txt', import.meta.url), 'utf8');
const NOW = Date.parse('2026-10-24T12:00:00Z');
const clone = value => JSON.parse(JSON.stringify(value));

function fn(source, name) {
  const start = source.indexOf('function ' + name + '(');
  const end = source.indexOf('\n}', start);
  assert.ok(start >= 0 && end > start, 'source function missing: ' + name);
  return source.slice(source.slice(start - 6, start) === 'async ' ? start - 6 : start, end + 2);
}

function entry(extra = {}) {
  return { id: NOW, ts: NOW, tsStart: NOW - 60_000, updatedAt: NOW,
    blockIntervalMin: 1, date: '2026-10-24', activity: 'Synthetic task', energy: 'deep',
    category: 'deep', originalLabel: 'deep', ...extra };
}

function harness() {
  let now = NOW;
  const values = new Map();
  const warnings = [];
  const writes = [];
  const callbacks = [];
  const elements = new Map();
  const noop = () => {};
  const context = vm.createContext({
    crypto: webcrypto,
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    },
    console: { warn: (...args) => warnings.push({ message: args.slice(0, 2).join(' '), entry: clone(args[2]) }) },
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) },
    entries: [], settings: { intervalMin: 30, timezone: 'UTC', templates: [] },
    _settingsDefaults: { intervalMin: 30, timezone: 'UTC', templates: [] }, _localStateOwner: null,
    _syncGeneration: 0, roomCode: '', pendingPlanRemoteByDate: new Map(), pendingFenceRemoteByDate: new Map(),
    lastUndoAction: null, DEFAULT_PRESETS: [], AWAY_BUCKETS: {}, ensureTemplateSyncStamp: noop,
    detachTimerAwayRuntime: noop, restoreTimerAwayState: noop,
    getBucket: e => e.energy, plans: {}, reviews: {}, weeklyReviews: {}, focusRedemptions: [],
    intention: '', dailyCommitment: 0, snoozesUsedToday: 0, running: false, timerStartedAt: null,
    _timerStateOwner: null, _awayStateOwner: null, _breakStateOwner: null, awayActive: false,
    breakActive: false, breakStartTs: null, breakEndsAt: null, _breakStartedBy: 'fixture-device',
    TIMER_STORAGE_KEY: 'ta3-timer', AWAY_STORAGE_KEY: 'ta3-away-state', BREAK_STORAGE_KEY: 'ta3-break-state',
    timerStateOwnedByCurrentAccount: () => false,
    toDateKey: d => d.toISOString().slice(0, 10), scheduleRenderToday: noop, renderWeek: noop,
    publishSharedAccountability: noop, publishPublicStats: noop,
    ownedRoomRef: () => context.roomCode ? { update: changes => { writes.push({ room: context.roomCode, changes: clone(changes) }); return Promise.resolve(); } } : null,
    fbDb: { ref: () => ({ on: (_event, callback) => callbacks.push(callback) }) },
    document: { getElementById: id => {
      if (!elements.has(id)) elements.set(id, { value: '', dataset: {}, style: {},
        classList: { add: noop, remove: noop, contains: () => false }, focus: noop });
      return elements.get(id);
    } },
    getDateInTZ: ts => new Date(ts).toISOString().slice(0, 10),
    tzParseTime: (date, hhmm) => Date.parse(date + 'T' + hhmm + ':00Z'),
    tzDow: ts => new Date(ts).getUTCDay(),
    _dateKeyPlusDays: (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10),
    activityGroupKey: text => text.toLowerCase(), canonicalizeActivityInput: text => text,
    getActivityColor: noop, getEntriesOverlappingRange: () => [],
    taskStartTime: null, trackingStartedAt: null, _restoredTimerSync: null,
    rememberCreatedUndo: noop, showUndoToast: noop, fmtDur: String,
    COMMON_LOG_OPTIONS: [], getViewingDateKey: () => '2026-10-24',
    learnWastePattern: noop, resetRetroBar: noop, checkBudget: noop, showToast: noop,
    breakStateOwnerRoom: () => context.roomCode, timerStateOwnerRoom: () => context.roomCode,
    breakStateOwnedByCurrentAccount: () => true, clearInterval: noop, setInterval: () => 1, clearTimeout: noop, _settingsRetry: null, _templatesKnown: null, _templatesKnownBy: {}, templateSyncStamp: () => 0,
    updateRing: noop, doPing: noop, syncTimerState: noop, syncBreakState: noop,
    breakTicker: null, ticker: null, currentTask: 'Synthetic task', lastTaskForRepeat: '',
    releaseBreakStateOwnership: noop, playAlert: noop, syncedDeviceId: 'fixture-device',
  });
  context.window = context;
  context.accountingPendingStop = () => false;
  context.shownTimer = () => ({ waits: false, pause: context.breakActive, away: context.awayActive, running: context.running }); // nothing waits here
  context.timeAckBlocks = () => false;
  context._startHeartbeat = noop;
  context.cloneUndoValue = clone;
  // This domain fixture acknowledges produced facts. It does not qualify transport or rules.
  context.stageAccountingChange = async (_name, reduce) => {
    const draft = { entries: clone(context.entries), focusRedemptions: [], lastUndoAction: context.lastUndoAction };
    if (reduce(draft, now) === false) return false;
    const previous = context.entries;
    Object.assign(context, draft);
    const changed = draft.entries.filter(row => !previous.some(old => JSON.stringify(old) === JSON.stringify(row)));
    if (changed.length) writes.push({ room: context.roomCode, changes: Object.fromEntries(changed.map(row => ['entries/e_' + row.id, clone(row)])) });
    context.persist(); return true;
  };
  context.stageAccountingObservation = async (name, facts) => {
    const row = facts.entry;
    if (row && !context.entries.some(item => item.id === row.id)) {
      context.entries.push(clone(row)); writes.push({ room: context.roomCode, changes: { ['entries/e_' + row.id]: clone(row) } });
    }
    if (name === 'break-end') { context.breakActive = false; context.running = true; }
    context.persist(); return true;
  };
  const begin = storage.indexOf('// ── Entry schema validation');
  const end = storage.indexOf('// ── Goal helpers', begin);
  assert.ok(begin >= 0 && end > begin);
  vm.runInContext(storage.slice(begin, end), context);
  vm.runInContext(storage.slice(storage.indexOf('const NAMED_SETTINGS ='), storage.indexOf('// Differences in these alone')).replace('const ', 'var '), context); // TASK-123
  for (const name of ['settingsFromWire', 'accountLocalKey', 'setAccountLocal', 'removeAccountLocal', 'bindAccountLocalState', 'spareEntryCacheFits', 'persist', 'resolveEntrySync', 'syncEntries']) {
    vm.runInContext(fn(storage, name), context);
  }
  // TASK-066 rework: endBreak runs the real shared clock guard against the fixture's frame.
  context.captureAccountingFrame = () => clone({ running: context.running, taskStartTime: context.taskStartTime,
    blockStartTime: context.blockStartTime ?? null, trackingStartedAt: context.trackingStartedAt,
    awayActive: false, breakActive: context.breakActive, breakStartTs: context.breakStartTs });
  // TASK-066 rework 2: the guard's state and its timer-written entry rule come from index.html as they are.
  vm.runInContext(index.match(/^const ACCOUNTING_CLOCK_GRACE_MS = .*$/m)[0].replace('const ', 'var '), context);
  // TASK-072 (N3): the longest end-before-start window still read as a midnight crossing.
  vm.runInContext(index.match(/^const RETRO_CROSSING_MAX_MS = .*$/m)[0].replace('const ', 'var '), context);
  vm.runInContext('var _accountingClockRefusalDetail = null, _accountingClockRefusals = 0;', context);
  context.localTime = ts => new Date(ts).toISOString().slice(11, 16);
  context.showActionToast = (text, actions) => { context.toastActions = actions; context.showToast(text); };
  // TASK-069: the producer's confirmed-hydration gate and confirmed-coverage check (exercised in the browser spec).
  context.scheduledAutoLogReady = () => context.autoLogReady !== false;
  context.scheduledSlotConfirmedCovered = () => context.autoLogCovered === true;
  context.templateSlotPlannedOtherwise = () => context.autoLogPlanned ?? false; // TASK-157, exercised in the browser spec
  for (const name of ['autoTemplateEntryId', 'templateSkippedOnDate', 'templateCoverageDuration', 'templateSlotCovered', 'autoLogDueTemplates', 'applyAutoTemplateEntries', 'accountingClockEntryEnd', 'accountingClockFloor', 'accountingClockBehindAt', 'showAccountingClockBehind', 'endBreak', 'quickRetroLog',
    // TASK-071: the quick-retro window and the running-session cut it now shares with Same as last.
    'sameAsLastWindow', 'refuseEmptyRetroWindow', 'runningSessionWindow', 'planRunningSessionWindow', 'longTimerShowFrom',
    'draftCarveRunningSession', 'rememberWindowUndo', 'carvedToastText', 'accountingIdleClockFloor',
    // TASK-072 (N3): a reversed window over 16 h is refused.
    'refuseLongRetroCrossing']) {
    vm.runInContext(fn(index, name), context);
  }
  return {
    context, warnings, writes, values,
    setNow(value) { now = value; },
    rows() { return clone(context.entries); },
    bind(room, rows) {
      context.roomCode = room;
      if (rows) values.set('ta3-entries:' + room, JSON.stringify(rows));
      context.bindAccountLocalState(room);
    },
    listen({ current = false } = {}) {
      const generation = context._syncGeneration;
      const room = context.roomCode;
      context.isCurrentSync = () => context.roomCode === room && context._syncGeneration === generation;
      const start = storage.indexOf('  fbDb.ref(`rooms/${roomCode}/entries`)');
      const end = storage.indexOf('  fbDb.ref(`rooms/${roomCode}/intention`', start);
      assert.ok(start >= 0 && end > start);
      vm.runInContext('(function(isCurrentSync) {' + (current ? storage.slice(start, end) : historicalListener) + '})(isCurrentSync);', context);
      const callback = callbacks.at(-1);
      return value => callback({ val: () => clone(value) });
    },
  };
}

test('actual scheduled auto-log producer keeps its deterministic ID and does not falsely warn or repeat writes', async () => {
  const h = harness();
  h.bind('uid_A', []);
  h.context.settings.templates = [{ id: 'schedule/fixture', activity: 'Synthetic scheduled work', energy: 'deep',
    enabled: true, autoLog: true, days: [6] }];
  h.context.templateSlotRange = (_tpl, day) => ({ tsStart: Date.parse(day + 'T01:00:00Z'), tsEnd: Date.parse(day + 'T11:00:00Z') });
  assert.equal(await h.context.autoLogDueTemplates({ notify: false }), true);
  const [row] = h.rows();
  assert.equal(row.id, 'tpllog_schedule_fixture_2026-10-24');
  assert.equal(row.blockIntervalMin, 600);
  assert.equal(h.warnings.length, 0);
  assert.equal(h.writes.length, 1);
  assert.equal(await h.context.autoLogDueTemplates({ notify: false }), false);
  assert.equal(h.writes.length, 1);
  assert.equal(h.rows().length, 1);
});

test('TASK-069: the scheduled auto-log producer captures nothing until confirmed time is loaded, or when it is covered', async () => {
  const h = harness();
  h.bind('uid_A', []);
  h.context.settings.templates = [{ id: 'schedule/fixture', activity: 'Synthetic scheduled work', energy: 'deep',
    enabled: true, autoLog: true, days: [6] }];
  h.context.templateSlotRange = (_tpl, day) => ({ tsStart: Date.parse(day + 'T01:00:00Z'), tsEnd: Date.parse(day + 'T11:00:00Z') });
  h.context.autoLogReady = false;
  assert.equal(await h.context.autoLogDueTemplates({ notify: false }), false);
  h.context.autoLogReady = true; h.context.autoLogCovered = true;
  assert.equal(await h.context.autoLogDueTemplates({ notify: false }), false);
  assert.equal(h.writes.length, 0);
  assert.equal(h.rows().length, 0);
  h.context.autoLogCovered = false;
  assert.equal(await h.context.autoLogDueTemplates({ notify: false }), true);
  assert.equal(h.rows().length, 1);
});

test('scheduled IDs survive history edits without needing current templates, markers or matching dates', async () => {
  const h = harness();
  const row = entry({ id: 'tpllog_old_template_2026-10-23', date: '2026-10-24' });
  h.context.validateEntry(row);
  assert.equal(h.warnings.length, 0);
  assert.deepEqual(row, entry({ id: 'tpllog_old_template_2026-10-23', date: '2026-10-24' }));
});

for (const id of [0, -1, NaN, Infinity, null, {}, '', '123', 'tpl_hint_2026-10-24', 'unknown',
  'tpllog_a.b_2026-10-24', 'tpllog_a_2026-10-24\n', 'tpllog_a_2026-10-24/other']) {
  test('malformed or unsupported ID remains diagnostic: ' + String(id), async () => {
    const h = harness();
    h.context.validateEntry(entry({ id }));
    assert.match(h.warnings[0]?.message || '', /id invalid/);
    assert.equal(h.writes.length, 0);
  });
}

test('other malformed fields remain diagnostic even with a legitimate scheduled ID', async () => {
  const h = harness();
  h.context.validateEntry(entry({ id: 'tpllog_fixture_2026-10-24', ts: 0, blockIntervalMin: 0, activity: '', energy: 'unknown', date: 'invalid' }));
  assert.match(h.warnings[0].message, /ts invalid; blockIntervalMin < 1; activity missing; energy "unknown" not recognised; date "invalid" not YYYY-MM-DD/);
  assert.doesNotMatch(h.warnings[0].message, /id invalid/);
});

test('repeated account loads report real zero-minute history without changing its ID, interval or duration or syncing it', async () => {
  const h = harness();
  const row = entry({ tsStart: NOW - 5400, blockIntervalMin: 0, energy: 'recovery', category: 'recovery', originalLabel: 'recovery' });
  h.bind('uid_A', [row]);
  h.bind('uid_B', [entry({ id: NOW + 1 })]);
  h.bind('uid_A');
  assert.equal(h.warnings.length, 2);
  assert.ok(h.warnings.every(w => w.message === '[validateEntry] blockIntervalMin < 1'));
  assert.deepEqual(h.rows(), [row]);
  assert.equal(h.writes.length, 0);
});

test('historical listener (73739e9): stable remote replay converges without revalidating unchanged rows or causing entry writes', async () => {
  const h = harness();
  h.bind('uid_A', []);
  const deliver = h.listen();
  const row = entry({ tsStart: NOW - 5400, blockIntervalMin: 0 });
  deliver({ bare_alias: row, prefixed_alias: row });
  for (let n = 0; n < 20; n++) deliver({ bare_alias: row, prefixed_alias: row });
  assert.equal(h.warnings.length, 1);
  assert.deepEqual(h.rows(), [row]);
  assert.equal(h.writes.length, 0);
  deliver({ prefixed_alias: { ...row, updatedAt: NOW + 1 } });
  assert.equal(h.warnings.length, 2, 'a genuinely newer malformed record is still diagnosed');
  assert.equal(h.rows()[0].blockIntervalMin, 0);
  h.bind('uid_B', [entry({ id: NOW + 2 })]);
  deliver({ stale: row });
  assert.equal(h.warnings.length, 2, 'detached account callback remains inert');
  assert.equal(h.rows()[0].id, NOW + 2);
});

test('historical listener (73739e9): unchanged malformed remote rows missing both timestamps can revalidate via the existing version fallback, without writing Firebase', async () => {
  const h = harness();
  h.bind('uid_A', []);
  const deliver = h.listen();
  const row = entry({ ts: 0, updatedAt: 0, blockIntervalMin: 0 });
  for (let n = 0; n < 3; n++) { h.setNow(NOW + n * 1000); deliver({ row }); }
  assert.equal(h.warnings.length, 3);
  assert.equal(h.writes.length, 0);
  assert.equal(h.rows()[0].id, row.id);
  assert.equal(h.rows()[0].blockIntervalMin, 0);
});

test('historical listener (73739e9): explicit sync sends existing rows unchanged; its echo and validation do not schedule another sync', async () => {
  const h = harness();
  const rows = [entry({ id: 'tpllog_fixture_2026-10-24' }), entry({ id: NOW + 1, blockIntervalMin: 0 })];
  h.bind('uid_A', rows);
  const deliver = h.listen();
  vm.runInContext(historicalSync, h.context); // exact021d1ee legacy writer; not current staged publication
  await h.context.syncEntries();
  assert.equal(h.writes.length, 1);
  assert.deepEqual(Object.values(h.writes[0].changes), h.rows());
  deliver(Object.fromEntries(h.rows().map(row => ['e_' + row.id, row])));
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.rows(), rows);
});

test('actual early-break producer keeps the owner sample 5.4-second interval as a valid one-minute record (TASK-026)', async () => {
  const h = harness();
  h.bind('uid_A', []);
  h.context.breakActive = true;
  h.context.breakStartTs = NOW - 5400;
  assert.equal(await h.context.endBreak('uid_A'), true);
  const [row] = h.rows();
  assert.equal(row.ts - row.tsStart, 5400);
  assert.equal(row.blockIntervalMin, 1);
  assert.equal(row.retro, undefined);
  assert.equal(row.autoLogged, undefined);
  h.context.validateEntry(row);
  assert.equal(h.warnings.length, 0);
  assert.equal(h.writes.length, 1, 'one explicit producer sync, not a validation loop');
});

test('actual quick-retro 23:00-00:00 no longer creates an empty second fragment (TASK-026)', async () => {
  const h = harness();
  h.bind('uid_A', []);
  h.context.document.getElementById('retro-task').value = 'Synthetic past work';
  h.context.document.getElementById('retro-qstart').value = '23:00';
  h.context.document.getElementById('retro-qend').value = '00:00';
  await h.context.quickRetroLog();
  assert.deepEqual(h.rows().map(row => row.blockIntervalMin), [60]);
  assert.ok(h.rows().every(row => row.ts > row.tsStart));
  assert.equal(h.warnings.length, 0);
  assert.equal(h.writes.length, 1);
});

// TASK-026: duration contract at the producers. Exact timestamps are the tracked time; a
// positive interval is legitimate (at least one minute) and an empty interval is never stored.
function retroHarness() {
  const h = harness();
  Object.assign(h.context, { retroEnergy: 'deep', editingEntryId: null, editingMergedIds: null,
    editingEntryBase: null, _lastLoggedEntryId: null, sameEntryId: (a, b) => String(a) === String(b),
    cloneUndoValue: clone, maybeOfferTemplateUpdate: () => false, closeModal: () => {},
    formatEnergyLabel: String, confirm: () => false });
  vm.runInContext(fn(index, 'saveRetroEntry'), h.context);
  return h;
}

function fillRetroModal(h, start, end) {
  h.context.document.getElementById('retro-activity').value = 'Synthetic past work';
  h.context.document.getElementById('retro-start').value = start;
  h.context.document.getElementById('retro-end').value = end;
}

test('TASK-026 a normal break keeps its rounded duration and exact interval', async () => {
  const h = harness();
  h.bind('uid_A', []);
  h.context.breakActive = true;
  h.context.breakStartTs = NOW - 25 * 60_000;
  assert.equal(await h.context.endBreak('uid_A'), true);
  const [row] = h.rows();
  assert.equal(row.blockIntervalMin, 25);
  assert.equal(row.ts - row.tsStart, 25 * 60_000);
  assert.equal(h.warnings.length, 0);
});

// TASK-066 rework (re-review MF-1) supersedes TASK-026's "resume anyway": a Break end earlier than the Break start is
// refused by the shared clock guard. Nothing is stored, the Break stays active, and it ends normally once the clock is
// right (DECISIONS #50).
test('TASK-026/TASK-066 a clock-skewed break end is refused: no entry, the break stays active, and it ends once the clock is right', async () => {
  const h = harness();
  const toasts = [];
  h.context.showToast = text => toasts.push(text);
  h.bind('uid_A', []);
  h.context.running = true;
  h.context.breakActive = true;
  h.context.breakStartTs = NOW + 2000;
  assert.equal(await h.context.endBreak('uid_A'), false);
  assert.deepEqual(h.rows(), []);
  assert.equal(h.context.breakActive, true);
  assert.equal(h.writes.length, 0);
  assert.match(toasts.join('\n'), /clock is behind/);
  // Rework 2 (re-review SF-4): the refusal offers the Reset that writes no time.
  assert.equal(JSON.stringify(h.context.toastActions.map(action => action.label)), '["Stop without logging"]');
  h.setNow(NOW + 2000);
  assert.equal(await h.context.endBreak('uid_A'), true);
  assert.deepEqual(h.rows(), []);
  assert.equal(h.context.breakActive, false);
  assert.equal(h.context.running, true);
  assert.equal(h.warnings.length, 0);
});

// TASK-071: quick retro reads its window like Same as last (sameAsLastWindow): a crossing is read so that it does not
// end later than now when it can. These TASK-026 cases are pressed just after midnight, as a real crossing is.
const AFTER_MIDNIGHT = Date.parse('2026-10-25T00:30:00Z');
function afterMidnight(h) { h.setNow(AFTER_MIDNIGHT); h.context.getViewingDateKey = () => '2026-10-25'; }

test('TASK-026 quick retro ending exactly at midnight is one start-day record, not an empty fragment', async () => {
  const h = harness();
  h.bind('uid_A', []);
  afterMidnight(h);
  h.context.document.getElementById('retro-task').value = 'Synthetic past work';
  h.context.document.getElementById('retro-qstart').value = '23:00';
  h.context.document.getElementById('retro-qend').value = '00:00';
  await h.context.quickRetroLog();
  const rows = h.rows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].blockIntervalMin, 60);
  assert.equal(rows[0].date, '2026-10-24');
  assert.equal(rows[0].tsStart, Date.parse('2026-10-24T23:00:00Z'));
  assert.equal(rows[0].ts, Date.parse('2026-10-25T00:00:00Z'));
  assert.equal(h.warnings.length, 0);
});

test('TASK-026 quick retro that genuinely crosses midnight still splits by date', async () => {
  const h = harness();
  h.bind('uid_A', []);
  afterMidnight(h);
  h.context.document.getElementById('retro-task').value = 'Synthetic past work';
  h.context.document.getElementById('retro-qstart').value = '23:30';
  h.context.document.getElementById('retro-qend').value = '00:15';
  await h.context.quickRetroLog();
  const rows = h.rows().sort((a, b) => a.tsStart - b.tsStart);
  assert.deepEqual(rows.map(row => [row.date, row.blockIntervalMin]), [['2026-10-24', 30], ['2026-10-25', 15]]);
  assert.equal(rows[0].ts, rows[1].tsStart);
  assert.equal(h.warnings.length, 0);
});

test('TASK-071 quick retro with an empty window (the bar right after a Stop) logs nothing, never 24 h', async () => {
  const h = harness();
  const toasts = [];
  h.context.showToast = text => toasts.push(text);
  h.context.accountingPendingEntries = () => [];
  h.bind('uid_A', []);
  h.context.document.getElementById('retro-task').value = 'Synthetic past work';
  h.context.document.getElementById('retro-qstart').value = '12:00';
  h.context.document.getElementById('retro-qend').value = '12:00';
  assert.equal(await h.context.quickRetroLog(), false);
  assert.deepEqual(h.rows(), []);
  assert.equal(h.writes.length, 0);
  assert.match(toasts.join(' | '), /^Nothing logged: 12:00–12:00 is an empty time window\./);
});

test('TASK-071 quick retro reads a typed crossing pressed during the day into the past, not into tomorrow', async () => {
  const h = harness();
  h.bind('uid_A', []);
  h.context.document.getElementById('retro-task').value = 'Synthetic past work';
  h.context.document.getElementById('retro-qstart').value = '23:00';
  h.context.document.getElementById('retro-qend').value = '01:00';
  assert.equal(await h.context.quickRetroLog(), true);
  const rows = h.rows().sort((a, b) => a.tsStart - b.tsStart);
  assert.deepEqual(rows.map(row => [row.date, row.blockIntervalMin]), [['2026-10-23', 60], ['2026-10-24', 60]]);
  assert.equal(rows[0].tsStart, Date.parse('2026-10-23T23:00:00Z'));
  assert.equal(rows[1].ts, Date.parse('2026-10-24T01:00:00Z'));
  assert.ok(rows.every(row => row.ts <= NOW));
});

test('TASK-072 (N3) quick retro refuses a reversed window that would be over 16 h (a likely typo), and keeps a 9 h night', async () => {
  const h = harness();
  const toasts = [];
  h.context.showToast = text => toasts.push(text);
  h.bind('uid_A', []);
  const minutesOf = (start, end) => { const span = h.context.sameAsLastWindow('2026-10-24', start, end, NOW, 30); return span && [(span.tsEnd - span.tsStart) / 60000, !!span.long]; };
  assert.deepEqual(minutesOf('22:00', '07:00'), [540, false]);
  assert.deepEqual(minutesOf('11:00', '03:00'), [960, false]);
  assert.deepEqual(minutesOf('11:00', '03:01'), [961, true]);
  assert.deepEqual(minutesOf('11:01', '03:00'), [959, false]);
  h.context.document.getElementById('retro-task').value = 'Synthetic past work';
  h.context.document.getElementById('retro-qstart').value = '11:00';
  h.context.document.getElementById('retro-qend').value = '09:00';
  assert.equal(await h.context.quickRetroLog(), false);
  assert.deepEqual(h.rows(), []);
  assert.equal(h.writes.length, 0);
  assert.match(toasts.join(' | '), /^Nothing logged: 11:00–09:00 ends before it starts, which would be 1320 across midnight\./);
});

test('TASK-026 a positive sub-minute midnight fragment is kept with exact timestamps and one minute', async () => {
  const h = harness();
  h.bind('uid_A', []);
  h.setNow(Date.parse('2026-10-25T00:00:10Z'));
  h.context.document.getElementById('retro-task').value = 'Synthetic past work';
  await h.context.quickRetroLog();
  const rows = h.rows().sort((a, b) => a.tsStart - b.tsStart);
  assert.deepEqual(rows.map(row => [row.date, row.blockIntervalMin]), [['2026-10-24', 30], ['2026-10-25', 1]]);
  assert.equal(rows[1].ts - rows[1].tsStart, 10_000);
  assert.equal(rows[1].tsStart - rows[0].tsStart, 29 * 60_000 + 50_000);
  assert.equal(h.warnings.length, 0);
});

// TASK-072 (SF-2): the plain Log past block form reads its window like the quick-retro bar, so this case is also pressed
// just after midnight, as a real crossing is (typed at noon it is now read into last night, not into tomorrow).
test('TASK-026 retro modal ending exactly at midnight is one record, still splits a real crossing', async () => {
  const h = retroHarness();
  h.bind('uid_A', []);
  afterMidnight(h);
  fillRetroModal(h, '23:00', '00:00');
  await h.context.saveRetroEntry();
  assert.deepEqual(h.rows().map(row => [row.date, row.blockIntervalMin]), [['2026-10-24', 60]]);
  fillRetroModal(h, '23:45', '00:30');
  await h.context.saveRetroEntry();
  assert.deepEqual(h.rows().map(row => row.blockIntervalMin).sort((a, b) => a - b), [15, 30, 60]);
  assert.ok(h.rows().every(row => row.ts > row.tsStart));
  assert.equal(h.warnings.length, 0);
});

test('TASK-072 (SF-2) Log past block: equal times log nothing (never 24 h); typed at noon a crossing is last night', async () => {
  const h = retroHarness();
  const toasts = [];
  h.context.showToast = text => toasts.push(text);
  h.context.accountingPendingEntries = () => [];
  h.bind('uid_A', []);
  fillRetroModal(h, '12:00', '12:00');
  assert.equal(await h.context.saveRetroEntry(), false);
  assert.deepEqual(h.rows(), []);
  assert.equal(h.writes.length, 0);
  assert.match(toasts.join(' | '), /^Nothing logged: 12:00–12:00 is an empty time window\. Set a start and an end time\.$/);
  fillRetroModal(h, '23:00', '01:00');
  await h.context.saveRetroEntry();
  const rows = h.rows().sort((a, b) => a.tsStart - b.tsStart);
  assert.deepEqual(rows.map(row => [row.date, row.blockIntervalMin]), [['2026-10-23', 60], ['2026-10-24', 60]]);
  assert.ok(rows.every(row => row.ts <= NOW));
  fillRetroModal(h, '11:00', '09:00');
  assert.equal(await h.context.saveRetroEntry(), false);
  assert.equal(h.rows().length, 2);
  assert.match(toasts.at(-1), /^Nothing logged: 11:00–09:00 ends before it starts/);
});

test('TASK-026 editing a block to end exactly at midnight keeps its ID and creates no fragment', async () => {
  const h = retroHarness();
  const original = entry({ id: 1_700_000_000_000, tsStart: Date.parse('2026-10-24T22:00:00Z'),
    ts: Date.parse('2026-10-24T22:30:00Z'), blockIntervalMin: 30, retro: true });
  h.bind('uid_A', [original]);
  h.context.editingEntryId = original.id;
  h.context.editingEntryBase = { startDate: new Date(original.tsStart), crossesMidnight: false };
  fillRetroModal(h, '23:00', '00:00');
  await h.context.saveRetroEntry();
  const rows = h.rows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, original.id);
  assert.equal(rows[0].blockIntervalMin, 60);
  assert.equal(h.warnings.length, 0);
});

test('TASK-026 merged-block edit ending exactly at midnight replaces its sub-entries with one record', async () => {
  const h = retroHarness();
  const a = entry({ id: 1_700_000_000_001, tsStart: Date.parse('2026-10-24T22:00:00Z'), ts: Date.parse('2026-10-24T22:30:00Z'), blockIntervalMin: 30 });
  const b = entry({ id: 1_700_000_000_002, tsStart: Date.parse('2026-10-24T22:30:00Z'), ts: Date.parse('2026-10-24T23:00:00Z'), blockIntervalMin: 30 });
  h.bind('uid_A', [a, b]);
  h.context.editingEntryId = a.id;
  h.context.editingMergedIds = [a.id, b.id];
  h.context.editingEntryBase = { startDate: new Date(a.tsStart), crossesMidnight: false };
  fillRetroModal(h, '22:00', '00:00');
  await h.context.saveRetroEntry();
  assert.deepEqual(h.rows().map(row => [row.id, row.blockIntervalMin]), [[a.id, 120]]);
  assert.equal(h.warnings.length, 0);
});

test('TASK-026 editing a scheduled auto-log to end exactly at midnight keeps its tpllog ID and markers', async () => {
  const h = retroHarness();
  const original = entry({ id: 'tpllog_fixture_2026-10-24', tsStart: Date.parse('2026-10-24T22:00:00Z'),
    ts: Date.parse('2026-10-24T23:00:00Z'), blockIntervalMin: 60, autoLogged: true,
    scheduledAutoLog: true, templateId: 'fixture' });
  h.bind('uid_A', [original]);
  h.context.editingEntryId = original.id;
  h.context.editingEntryBase = { startDate: new Date(original.tsStart), crossesMidnight: false };
  fillRetroModal(h, '22:00', '00:00');
  await h.context.saveRetroEntry();
  const rows = h.rows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, original.id);
  assert.equal(rows[0].blockIntervalMin, 120);
  assert.deepEqual([rows[0].autoLogged, rows[0].scheduledAutoLog, rows[0].templateId], [true, true, 'fixture']);
  assert.equal(h.warnings.length, 0);
});

test('TASK-026 a break with no positive interval offers no undo for a record that does not exist', async () => {
  const h = harness();
  const calls = [];
  Object.assign(h.context, { rememberCreatedUndo: (...args) => calls.push(['undo', ...args]),
    showUndoToast: (...args) => calls.push(['undoToast', ...args]), showToast: text => calls.push(['toast', text]) });
  h.bind('uid_A', []);
  h.context.breakActive = true;
  h.context.breakStartTs = NOW;
  assert.equal(await h.context.endBreak('uid_A'), true);
  assert.deepEqual(h.rows(), []);
  assert.deepEqual(calls, [['toast', 'Break over']]);
});
test('current staged listener retains raw source and requests coherent accounting without publishing compatibility entries', async () => {
  const h = harness(); h.bind('uid_A', []);
  const raw = { e_sample: entry() }; let reads = 0;
  h.context._accountingRawEntries = {};
  const link = {}, sync = h.context._planningSync = { heard: new Set(['live', 'entries']), link };
  h.context.requestAccountingRefresh = () => { reads++; assert.notEqual(sync.link, link); return Promise.resolve(false); };
  h.context.syncAccountingCompatibility = name => { assert.equal(name, 'syncEntries'); return Promise.resolve(false); };
  h.listen({ current: true })(raw);
  assert.deepEqual(clone(h.context._accountingRawEntries), raw);
  assert.equal(reads, 1); assert.equal(h.context._accountingSourcesSeen.has('entries'), true);
  assert.deepEqual([...sync.heard], ['live']); // TASK-141: what is here is old until the read that starts now
  assert.deepEqual(h.rows(), []); assert.equal(await h.context.syncEntries(), false);
  assert.equal(h.writes.length, 0);
});
