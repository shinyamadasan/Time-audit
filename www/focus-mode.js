/* global _accountingClockRefusals, accountingClockFloor */
// ══════════════════════════════════════════════════════
// FOCUS MODE — pomodoro, music, blocker, suggestions
// Depends on globals from index.html:
//   entries, settings, reviews, running, ticker, blockStartTime,
//   currentTask, intention, lastTaskForRepeat, timerStartedAt,
//   totalSecs, remaining, dailyCommitment,
//   persist(), syncEntries(), showToast(), resetTimer(),
//   getTodayEntries(), getActivityColor(), toDateKey(), fmtDur(),
//   getBucket(), renderToday(), updateRing(), doPing(),
//   buildHeroSuggestions(), buildSugItem(), syncTimerState(),
//   canonicalizeActivityInput(), _startHeartbeat(), _stopHeartbeat()
// ══════════════════════════════════════════════════════

// ── State ──
let focusModeOn = false;
let focusBlockCountdown = null;

// ── Pomodoro state ──
let pomodoroPhase = 'idle'; // 'idle' | 'work' | 'break'
let pomodoroTimer = null;
let pomodoroRemaining = 0;
let pomodoroWorkMin = 25;
let pomodoroBreakMin = 5;
let pomodoroCount = 0;
let focusStartTime = null;
let pomodoroPhaseStartedAt = null;
let pomodoroWasPaused = false;
let activeFocusLearningPlan = null;
let activeFocusContext = '';
let activeFocusPlanItemId = null; // Plan Linkage V1 — mirrors activeFocusLearningPlan's lifecycle
let activeFocusDailyRoutine = null;
let pendingFocusLearningPlan = null;
let pendingFocusContext = '';
let pendingFocusPlanItemId = null;
let _pomodoroAutoStart = localStorage.getItem('ta3-pomo-auto') === '1';
let _lastFocusSyncAt = 0;
const FOCUS_SYNC_REFRESH_MS = 15000;
// Allow a throttled background tab (roughly one callback/minute) to observe a normal handoff.
const FOCUS_AUTO_START_GRACE_MS = 2 * 60000;
let _hudFocusLinkType = 'none'; // Phase 6B.1: 'daily-routine' | 'learning-plan' | 'none' — truthful source, never fabricated
let _focusProducer = null;
let _focusProducerTicker = null;
const _focusCaptureFailures = new Map();

// ── Music state ──
let _focusMusicVolume = parseFloat(localStorage.getItem('ta3-focus-vol') || '0.3');
let _lofiTrackIdx = 0;
let _shuffleMode = localStorage.getItem('ta3-focus-shuffle') === '1';
let _shuffleQueue = [];
let _inBreakMode = false;
let _outroActive = false;

function canonicalFocusActivity(task) {
  const fn = globalThis.canonicalizeActivityInput;
  return typeof fn === 'function' ? fn(task) : String(task || '').trim();
}

function cloneFocusLearningPlanMetadata(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const required = ['planId', 'phaseId', 'lessonId', 'stepId'];
  if (required.some(key => typeof value[key] !== 'string' || !value[key].trim())) return null;
  return {
    planId: value.planId,
    phaseId: value.phaseId,
    lessonId: value.lessonId,
    stepId: value.stepId,
    planTitle: String(value.planTitle || ''),
    phaseTitle: String(value.phaseTitle || ''),
    lessonTitle: String(value.lessonTitle || ''),
    stepTitle: String(value.stepTitle || '')
  };
}

function getFocusLearningPlanMetadata() {
  return cloneFocusLearningPlanMetadata(activeFocusLearningPlan);
}

function clearFocusLearningPlanContext() {
  activeFocusLearningPlan = null;
  activeFocusContext = '';
  activeFocusPlanItemId = null;
  activeFocusDailyRoutine = null;
  pendingFocusLearningPlan = null;
  pendingFocusContext = '';
  pendingFocusPlanItemId = null;
  _hudFocusLinkType = 'none';
}

function isFocusSessionRunning() {
  return pomodoroPhase !== 'idle' && !focusEndWaits();
}

/** The confirmed Focus session was ended here and that end waits on this device (no room, or offline; DECISIONS #79): it is over. */
function focusEndWaits() {
  return pomodoroPhase !== 'idle' && typeof shownTimer === 'function' && !shownTimer().focus;
}

/** Focus is over on this device while its end waits: what materializeFocusAccountingFrame() does once it is sent. */
function closeEndedFocus() {
  stopFocusProducer(); clearInterval(pomodoroTimer); pomodoroTimer = null;
  _stopHeartbeat(); pushHudFocusEnded(); stopFocusMusic();
  focusModeOn = false; focusOverlayHidden = false;
  document.getElementById('focus-overlay')?.classList.remove('open');
  renderFocusLearningPanel();
  if (typeof showWaitingEnd === 'function') showWaitingEnd();
}

// ══════════════════════════════════════════════════════
// RELOAD RECOVERY — persist/restore the active Focus session across a
// browser reload. storage.js's persist()/load() already restore a generic
// "ta3-timer" (the away/ping block timer, gated on the `running` flag),
// but Focus/Pomodoro state never sets `running` and was never written
// anywhere — so a reload silently dropped it. This mirrors that same
// pattern, scoped to Focus. Elapsed/remaining is always re-derived from the
// stored absolute pomodoroPhaseStartedAt vs the current wall clock on
// restore — never a second timer.
// ══════════════════════════════════════════════════════
const FOCUS_TIMER_STORAGE_KEY = 'ta3-focus-timer';
const _retainedUnprovenFocusCaches = new Map();
function retainUnprovenFocusCache(raw) {
  _retainedUnprovenFocusCaches.set(accountingIdentity().owner, raw);
}
/** Answers whether it says that Focus is not synced yet. */
function renderFocusRecoveryStatus() {
  const panel = document.getElementById('focus-recovery-status'), context = accountingIdentity();
  if (!panel) return;
  const retained = context && _retainedUnprovenFocusCaches.has(context.owner);
  // TASK-154: a session that runs says nothing here, sent or not. A start that stays unsent does: this screen still looks as if it had not begun.
  const waits = context && !isFocusSessionRunning() && _focusProducer?.frame.focus && TimeAckCore.same(_focusProducer.context, context) && !accountingOnItsWay();
  panel.hidden = !retained && !waits;
  panel.textContent = [waits ? 'Not synced yet. Your Focus session is saved on this device and shows here once it is synced.' : '',
    retained ? 'Retained-unproven Focus data remains unchanged. It has not been activated.' : ''].filter(Boolean).join(' ');
  return !!waits;
}


// Theoretical max pomodoros achievable in a single day even at the Focus
// settings UI's own minimum work(1min)+break(1min) cycle — index.html
// #pomo-work-min/#pomo-break-min both have min="1". Defensive clamp only:
// no legitimate session ever approaches this; it exists to stop a corrupted
// persisted count from making renderPomoDots() build an unbounded DOM list.
const FOCUS_MAX_POMODORO_COUNT = 720;

// Clock-skew tolerance for a restored pomodoroPhaseStartedAt: a legitimate
// value is never meaningfully in the future, but minor cross-device clock
// drift is real. Anything further ahead than this is treated as corrupt.
const FOCUS_MAX_FUTURE_SKEW_MS = 10 * 60 * 1000;

// Set by restoreFocusSession() only; in-memory only, NEVER persisted to
// localStorage (must not survive a reload itself). While true, storage.js's
// applyRemoteTimerState() treats this device's restored ownership claim as
// provisional for exactly one incoming remote timer snapshot instead of
// letting it permanently outrank a takeover that legitimately completed
// while this device was away. A freshly-started (non-restored) Focus
// session never sets this, so its ownership behavior is completely
// unchanged. See applyRemoteTimerState() in storage.js.
let restoredFocusAwaitingSyncReconciliation = false;
// The local timer-sync recency stamp (storage.js's TIMER_SYNC_STAMP_KEY) as
// it stood immediately before restoreFocusSession() made its own outbound
// syncFocusTimerState() push — captured so the one-time reconciliation
// check isn't comparing a remote snapshot against a stamp that restore's
// own push just bumped to "now".
let restoredFocusBaselineSyncStamp = 0;

function captureFocusAccountingFrame() {
  return pomodoroPhase === 'idle' ? null : cloneUndoValue({ v: 1, pomodoroPhase, pomodoroPhaseStartedAt,
    pomodoroWorkMin, pomodoroBreakMin, pomodoroCount, focusStartTime, activeFocusLearningPlan,
    activeFocusContext, activeFocusPlanItemId, activeFocusDailyRoutine, hudFocusLinkType: _hudFocusLinkType });
}

function validateFocusAccountingFrame(focus) {
  if (focus == null) return;
  if (focus.v !== 1 || !['work', 'break'].includes(focus.pomodoroPhase)
    || !Number.isFinite(focus.pomodoroPhaseStartedAt) || focus.pomodoroPhaseStartedAt <= 0
    || !Number.isFinite(focus.pomodoroWorkMin) || focus.pomodoroWorkMin <= 0
    || !Number.isFinite(focus.pomodoroBreakMin) || focus.pomodoroBreakMin <= 0
    || !Number.isSafeInteger(focus.pomodoroCount) || focus.pomodoroCount < 0 || focus.pomodoroCount > FOCUS_MAX_POMODORO_COUNT
    || focus.focusStartTime !== (focus.pomodoroPhase === 'work' ? focus.pomodoroPhaseStartedAt : null)
    || typeof focus.activeFocusContext !== 'string' || !['none', 'daily-routine', 'learning-plan'].includes(focus.hudFocusLinkType)) {
    throw Error('Unreadable Focus accounting checkpoint');
  }
}

function focusPhaseEnd(focus) {
  const minutes = focus.pomodoroPhase === 'break' ? focus.pomodoroBreakMin : focus.pomodoroWorkMin;
  return focus.pomodoroPhaseStartedAt + minutes * 60000;
}

function focusSecondsLeft(focus, at = Date.now()) {
  // A clock correction before the start cannot add time to a phase.
  const now = Math.max(focus.pomodoroPhaseStartedAt, at);
  return Math.max(0, Math.ceil((focusPhaseEnd(focus) - now) / 1000));
}

function applyFocusAccountingFrame(focus) {
  validateFocusAccountingFrame(focus);
  if (!focus) {
    const wasActive = pomodoroPhase !== 'idle';
    pomodoroPhase = 'idle'; pomodoroPhaseStartedAt = null; focusStartTime = null; pomodoroRemaining = 0;
    if (wasActive) clearFocusLearningPlanContext();
    return;
  }
  ({ pomodoroPhase, pomodoroPhaseStartedAt, pomodoroWorkMin, pomodoroBreakMin, pomodoroCount,
    focusStartTime, activeFocusLearningPlan, activeFocusContext, activeFocusPlanItemId, activeFocusDailyRoutine } = cloneUndoValue(focus));
  _hudFocusLinkType = focus.hudFocusLinkType;
  pomodoroRemaining = focusSecondsLeft(focus);
}

function focusCompatibilityCache(frame) {
  const f = frame.focus;
  return f ? { pomodoroPhase: f.pomodoroPhase, pomodoroPhaseStartedAt: f.pomodoroPhaseStartedAt,
    pomodoroWorkMin: f.pomodoroWorkMin, pomodoroBreakMin: f.pomodoroBreakMin, pomodoroCount: f.pomodoroCount,
    task: frame.currentTask, learningPlan: f.activeFocusLearningPlan, context: f.activeFocusContext,
    planItemId: f.activeFocusPlanItemId, dailyRoutine: f.activeFocusDailyRoutine,
    hudFocusLinkType: f.hudFocusLinkType, ownerDeviceId: frame.timerOwnerDeviceId || null } : null;
}

function hydrateFocusAccountingFrame(raw, frame, owner) {
  const timer = raw.timer, phase = timer.focusPhase;
  if (!['work', 'break'].includes(phase) || !Number.isFinite(timer.startedAt) || timer.startedAt <= 0
    || !Number.isFinite(timer.intervalSecs) || timer.intervalSecs <= 0 || !timer.ownerDeviceId
    || timer.taskStartTime !== timer.startedAt || timer.blockStartTime !== timer.startedAt) throw Error('focus-source-unproven');
  const known = frame.focus?.pomodoroPhase === phase && frame.focus.pomodoroPhaseStartedAt === timer.startedAt
    && frame.currentTask === timer.lastTask ? frame.focus : null;
  const focus = known || { v: 1, pomodoroPhase: phase, pomodoroPhaseStartedAt: timer.startedAt,
    pomodoroWorkMin: 25, pomodoroBreakMin: 5, pomodoroCount: 0, focusStartTime: phase === 'work' ? timer.startedAt : null,
    activeFocusLearningPlan: null, activeFocusContext: '', activeFocusPlanItemId: null, activeFocusDailyRoutine: null, hudFocusLinkType: 'none' };
  focus[phase === 'work' ? 'pomodoroWorkMin' : 'pomodoroBreakMin'] = timer.intervalSecs / 60;
  frame.focus = focus; frame.running = false; frame._timerStateOwner = owner;
  frame.timerOwnerDeviceId = timer.ownerDeviceId; frame.currentTask = timer.lastTask || 'Focus session';
  frame.lastTaskForRepeat = frame.currentTask; frame.taskStartTime = timer.startedAt; frame.blockStartTime = timer.startedAt;
  frame.timerStartedAt = timer.startedAt; frame.trackingStartedAt = null;
  frame.awayActive = false; frame._awayStateOwner = null; frame.breakActive = false; frame._breakStateOwner = null;
  frame.physicalEntries = cloneUndoValue(raw.entries || {}); frame.serverTimer = cloneUndoValue(timer);
  frame.serverAway = cloneUndoValue(raw.awayState || null); frame.serverBreak = cloneUndoValue(raw.breakState || null);
  return frame;
}

function draftFocusStart(draft, facts, at) {
  draftStoppedTimer(draft, draft.intervalMin);
  draft._timerStateOwner = facts.owner; draft.timerOwnerDeviceId = facts.device;
  draft.currentTask = facts.task; draft.lastTaskForRepeat = facts.task;
  draft.taskStartTime = at; draft.blockStartTime = at; draft.timerStartedAt = at;
  draft.focus = { v: 1, pomodoroPhase: 'work', pomodoroPhaseStartedAt: at, focusStartTime: at,
    pomodoroWorkMin: facts.workMin, pomodoroBreakMin: facts.breakMin, pomodoroCount: facts.count,
    activeFocusLearningPlan: facts.learningPlan || null, activeFocusContext: facts.context || '',
    activeFocusPlanItemId: facts.planItemId || null, activeFocusDailyRoutine: facts.dailyRoutine || null,
    hudFocusLinkType: facts.dailyRoutine ? 'daily-routine' : facts.learningPlan ? 'learning-plan' : 'none' };
}

function focusEntry(tsStart, tsEnd, frame = captureAccountingFrame()) {
  const dur = Math.round((tsEnd - tsStart) / 60000);
  if (dur < 1) return null;
  const entry = { id: tsEnd, ts: tsEnd, tsStart, blockIntervalMin: dur, date: toDateKey(new Date(tsEnd)),
    activity: canonicalFocusActivity(frame.currentTask || 'Deep work'), energy: 'deep', onPlan: true, retro: false };
  if (frame.focus?.activeFocusPlanItemId) entry.planItemId = frame.focus.activeFocusPlanItemId;
  entry.category = getBucket(entry); entry.originalLabel = entry.energy;
  return entry;
}

function draftFocusEntry(draft, entry) {
  if (!entry) return;
  const existing = draft.entries.find(item => item.id === entry.id);
  if (existing && !TimeAckCore.same(EntryPhysicalKeys.content(existing), entry)) throw Error('focus-entry-conflict');
  if (!existing) draft.entries.unshift(cloneUndoValue(entry));
  draft.lastTaskForRepeat = entry.activity;
}

function focusCompletionEffects(focus, entry, full) {
  if (!entry) return [];
  const effects = [];
  if (full && focus.activeFocusDailyRoutine) effects.push({ kind: 'focus-completed', link: focus.activeFocusDailyRoutine, entry });
  const outcome = learningPlanFocusSessionOutcome(focus.activeFocusLearningPlan, entry, entry.tsStart, entry.ts);
  if (outcome) effects.push({ kind: 'focus-learning-outcome', outcome, phaseStartedAt: entry.ts });
  return effects;
}

function draftFocusWorkEnd(after, facts) {
  draftFocusEntry(after, facts.entry);
  after.focus.pomodoroCount++; after.focus.pomodoroPhase = 'break'; after.focus.pomodoroPhaseStartedAt = facts.endedAt;
  after.focus.focusStartTime = null; after.focus.activeFocusLearningPlan = null;
  after.focus.activeFocusContext = ''; after.focus.activeFocusPlanItemId = null; after.focus.activeFocusDailyRoutine = null;
  after.focus.hudFocusLinkType = 'none'; after.taskStartTime = facts.endedAt; after.blockStartTime = facts.endedAt; after.timerStartedAt = facts.endedAt;
}

function focusPhaseKey(frame) {
  return frame.focus ? `${frame.currentTask}:${frame.focus.pomodoroPhase}:${frame.focus.pomodoroPhaseStartedAt}` : null;
}

function stopFocusProducer() {
  clearInterval(_focusProducerTicker);
  _focusProducerTicker = null; _focusProducer = null;
}

function focusCaptureKey(context = accountingIdentity()) {
  return context ? `${context.owner}:${context.device}` : null;
}

function focusCaptureIsPaused() {
  return _focusCaptureFailures.has(focusCaptureKey());
}

function sendFocusCapture(job) {
  const current = accountingIdentity();
  if (!current || !['owner', 'uid', 'device'].every(field => current[field] === job.context[field])) return Promise.resolve(false);
  const pause = error => {
    job.failed = true; job.error = error.message; _focusCaptureFailures.set(focusCaptureKey(job.context), job);
    if (_focusProducer?.context.owner === job.context.owner) {
      _focusProducer.capturePaused = true;
      clearInterval(_focusProducerTicker); _focusProducerTicker = null;
    }
  };
  return stageAccountingObservation(job.name, job.facts, { ...job.options, onCaptureFailure: pause,
    onCaptured(operation, receipt = {}) {
      if (operation.owner !== job.context.owner || operation.device !== job.context.device || job.failed && (operation.at !== job.options.at
        || !TimeAckCore.same(operation.input.observation?.facts, job.facts))) {
        pause(Error('Original Focus event needs resolution')); return;
      }
      job.options.onCaptured?.(operation);
      _focusCaptureFailures.delete(focusCaptureKey(job.context));
      if (receipt.settled) {
        const committed = accountingCoordinator().snapshot().committed;
        if (committed && focusPhaseKey(committed.value) !== focusPhaseKey(_focusProducer?.frame || {})) {
          adoptFocusProducer(committed.value, { restoreAt: Date.now(), parentId: committed.operationId });
        }
      }
    } });
}

function captureFocusObservation(name, facts, options) {
  if (focusCaptureIsPaused()) return Promise.resolve(false);
  return sendFocusCapture({ name, facts: cloneUndoValue(facts), context: cloneUndoValue(accountingIdentity()),
    options: { ...options, producerFrame: cloneUndoValue(options.producerFrame) } });
}

function retryFocusCapture() {
  const job = _focusCaptureFailures.get(focusCaptureKey());
  return job ? sendFocusCapture(job) : Promise.resolve(false);
}

// A captured intent can continue producing only while the confirmed timer is still one of
// its original causal images. A foreign Stop/takeover is evidence to retain, never a new lease.
function focusSourceLease(parentId, frame) {
  const coordinator = accountingCoordinator(), state = coordinator?.snapshot();
  if (!state?.committed) return true;
  const current = state.committed.value;
  if (!parentId || parentId === state.committed.operationId) return !!current.focus
    && current.timerOwnerDeviceId === syncedDeviceId && TimeAckCore.same(frame.focus, current.focus);
  const operations = [...state.queue, ...state.history, ...coordinator.captures(roomCode).map(item => item.captured),
    ...coordinator.failedCaptures(roomCode)];
  const seen = new Set(), images = [];
  while (parentId) {
    if (seen.has(parentId)) return false;
    seen.add(parentId);
    const operation = operations.find(item => item.id === parentId);
    if (!operation || operation.uid !== currentUser.uid || operation.device !== syncedDeviceId) return false;
    if (operation.aliasOf) { parentId = operation.aliasOf; continue; }
    if (operation.input.name !== 'hydrate-accounting' && operation.phase !== 'fenced-reconciled') {
      if (Object.hasOwn(operation.input, 'timerBefore')) images.push(operation.input.timerBefore);
      if (operation.input.observation?.source) images.push(operation.input.observation.source.timer);
      const post = operation.proposal?.patch?.timer;
      if (post?.mode === 'focus' && post.running === true && post.ownerRoom === operation.owner
        && post.ownerDeviceId === operation.device) images.push(post);
    }
    parentId = operation.dependsOn;
  }
  return images.some(timer => TimeAckCore.same(current.serverTimer || null, timer || null));
}

// This private source cursor captures phase transitions; it never projects a phase, entry or cache.
// A continuation is installed only after its predecessor fact's synchronous durable readback.
function adoptFocusProducer(frame, { restoreAt = Date.now(), continuation = false, parentId = null } = {}) {
  const context = accountingIdentity();
  try { validateAccountingFrame(frame, context?.owner); }
  catch { stopFocusProducer(); return; }
  if (!frame.focus || frame.timerOwnerDeviceId !== syncedDeviceId || !accountingIdentity()
    || !focusSourceLease(parentId, frame)) { stopFocusProducer(); return; }
  const phases = continuation && _focusProducer ? new Set(_focusProducer.phases) : new Set();
  phases.add(focusPhaseKey(frame));
  _focusProducer = { context: cloneUndoValue(accountingIdentity()), frame: cloneUndoValue(frame), phases,
    remaining: focusSecondsLeft(frame.focus, restoreAt), waitingLearning: false, parentId };
  if (!_focusProducerTicker) {
    _focusProducerTicker = setInterval(tickPomodoro, 1000);
  }
}

function tickFocusProducer(at = Date.now()) {
  const producer = _focusProducer;
  if (!producer || !TimeAckCore.same(producer.context, accountingIdentity())
    || !focusSourceLease(producer.parentId, producer.frame)) { stopFocusProducer(); return; }
  if (window._accountingLegacyLoadError || focusCaptureIsPaused() || producer.waitingLearning || accountingPendingStop()) return;
  producer.remaining = focusSecondsLeft(producer.frame.focus, at);
  if (producer.remaining > 0) return;
  if (producer.frame.focus.pomodoroPhase === 'work') endWorkSession({ producer, at });
  // A durable work-end capture can synchronously install an already elapsed break.
  // Observe both at the same instant, even if the first ACK arrives much later.
  const next = _focusProducer;
  if (next?.frame.focus.pomodoroPhase === 'break' && !next.waitingLearning && !focusCaptureIsPaused()
    && focusSecondsLeft(next.frame.focus, at) === 0) {
    endPomodoroBreak({ producer: next, at }).then(sent => {
      if (sent || !focusModeOn || !focusEndWaits()) return;
      // Over by itself while its end waits here: the same choice as once it is sent, not a break that stands at 0:00.
      stopFocusProducer(); clearInterval(pomodoroTimer); pomodoroTimer = null; _stopHeartbeat(); showFocusBreakDone();
    });
  }
}

function capturedFocusFrame(operation, base) {
  const input = operation.input, result = cloneUndoValue(base);
  if (input.name.startsWith('focus-') && input.after) return focusSourceLease(operation.id, { ...result, ...input.after })
    ? { ...result, ...cloneUndoValue(input.after) } : result;
  const facts = input.observation?.facts;
  if (!facts || !result.focus || result.focus.pomodoroPhase !== facts.phase
    || result.focus.pomodoroPhaseStartedAt !== facts.phaseStartedAt) return result;
  if (input.name === 'focus-end-work') draftFocusWorkEnd(result, facts);
  else if (input.name === 'focus-end-break' && facts.next) draftFocusStart(result, facts.next, operation.at);
  else if (['focus-end-break', 'focus-learning-finish'].includes(input.name)) { result.focus = null; draftStoppedTimer(result, result.intervalMin); }
  return result;
}

/** TASK-142: every next round and its break take their lengths from the form, and a reload puts that back at 25 and 5. The running Focus
 *  has both lengths with it, so they go back into the form; what is typed there later still wins. Only for a run that this device started
 *  itself: after a take-over the record holds neither both lengths nor the task. A learning session only borrows the Work length, so that
 *  goes back only for a run that is known to be an ordinary one. Not known: the form stays as the reload left it. */
let _restoredWork = null; // { planItemId, startedAt, minutes } while the kind of run is not known
let _restoredFields = []; // what was put into the form for this account: { id, own, given }
function restoreFocusLengths(frame, operations) {
  const focus = frame.focus;
  _restoredWork = null;
  if (!focus || frame.timerOwnerDeviceId !== syncedDeviceId) return;
  // In the break, the round before it says when it began.
  const startedAt = focus.pomodoroPhase === 'work' ? focus.pomodoroPhaseStartedAt
    : frame.entries?.find(entry => entry.ts === focus.pomodoroPhaseStartedAt)?.tsStart;
  const start = operations.find(operation => operation.at === startedAt && operation.uid === currentUser.uid && operation.device === syncedDeviceId
    && (['focus-start', 'focus-skip-break'].includes(operation.input.name) ? operation.input.after?.focus?.pomodoroPhaseStartedAt === startedAt
      : operation.input.name === 'focus-end-break' && !!operation.input.observation?.facts.next));
  if (!start) return;
  putFocusLength('pomo-break-min', focus.pomodoroBreakMin);
  _restoredWork = { planItemId: start.input.after?.focus.activeFocusPlanItemId, startedAt, minutes: focus.pomodoroWorkMin };
  if (restoredRunKind()) settleRestoredWork();
}
function putFocusLength(id, minutes) {
  const field = document.getElementById(id);
  if (!field || !Number.isInteger(minutes) || minutes <= 0) return;
  _restoredFields = [..._restoredFields.filter(item => item.id !== id), { id, own: _restoredFields.find(item => item.id === id)?.own ?? field.value, given: String(minutes) }];
  field.value = minutes;
}
/** 'ordinary', 'learning', or null: not known. A round that began by itself has no task and took its length from the form. */
function restoredRunKind() {
  if (!_restoredWork.planItemId) return 'ordinary';
  try { return globalThis.LearningUI?.kindOfRun(_restoredWork.planItemId, _restoredWork.startedAt) ?? null; } catch { return null; }
}
/** Before the Work field is read or shown: the last moment at which the kind of run can be known. */
function settleRestoredWork() {
  if (_restoredWork && restoredRunKind() === 'ordinary') putFocusLength('pomo-work-min', _restoredWork.minutes);
  _restoredWork = null;
}
/** Another account does not get the lengths of this one. What the person typed stays, as always. */
function takeBackRestoredLengths() {
  for (const { id, own, given } of _restoredFields) { const field = document.getElementById(id); if (field?.value === given) field.value = own; }
  _restoredFields = []; _restoredWork = null;
}

function restoreFocusProducer(state, coordinator, at) {
  let frame = cloneUndoValue(state.committed.value);
  let parentId = state.committed.operationId;
  // TASK-065: a held command (kept for review, never re-sent) is not part of the Focus producer's pending lineage.
  const operations = [...state.queue, ...coordinator.captures(roomCode).map(item => item.captured)]
    .filter(operation => operation.input.name !== 'hydrate-accounting' && !(typeof accountingHeld === 'function' && accountingHeld(operation)));
  const resolved = new Set(state.history.map(operation => operation.id)), pending = [...operations];
  const passed = frame.focus ? [focusPhaseKey(frame)] : [];
  while (pending.length) {
    const index = pending.findIndex(operation => !operation.dependsOn || resolved.has(operation.dependsOn));
    if (index < 0) { stopFocusProducer(); return; }
    const operation = pending.splice(index, 1)[0];
    if (operation.uid !== currentUser.uid || operation.device !== syncedDeviceId || operation.phase === 'cancelling') { stopFocusProducer(); return; }
    frame = capturedFocusFrame(operation, frame); resolved.add(operation.id); parentId = operation.id;
    if (frame.focus) passed.push(focusPhaseKey(frame));
  }
  restoreFocusLengths(frame, [...state.history, ...operations]); // before the end of a break below, which can start the next round
  adoptFocusProducer(frame, { restoreAt: at, parentId });
  const producer = _focusProducer;
  // The confirmed phase lies behind this one, so drawing it does not set the session back for a second: an Exit just then ended nothing.
  if (producer) for (const key of passed) producer.phases.add(key);
  if (producer && state.effects?.some(effect => effect.kind === 'focus-learning-outcome'
    && effect.phaseStartedAt === producer.frame.focus.pomodoroPhaseStartedAt)) producer.waitingLearning = true;
  if (producer?.remaining === 0) tickFocusProducer(at);
}

function prepareFocusAccountingObservation(operation, raw, before) {
  const facts = operation.input.observation.facts, focus = before.focus;
  if (!focus || raw.timer?.ownerDeviceId !== operation.device || raw.timer?.ownerRoom !== operation.owner
    || focus.pomodoroPhase !== facts.phase || focus.pomodoroPhaseStartedAt !== facts.phaseStartedAt) {
    return { status: 'conflict', reason: 'focus-session-changed' };
  }
  const after = cloneUndoValue(before);
  let effects = [];
  if (operation.input.name === 'focus-end-work') {
    effects = focusCompletionEffects(focus, facts.entry, !facts.early); // early: ended by the person, before its time
    draftFocusWorkEnd(after, facts);
  } else if (operation.input.name === 'focus-end-break' && facts.next) draftFocusStart(after, facts.next, operation.at);
  else if (['focus-end-break', 'focus-learning-finish'].includes(operation.input.name)) {
    after.focus = null; draftStoppedTimer(after, after.intervalMin);
  } else return { status: 'conflict', reason: 'unsupported-focus-observation' };
  return buildAccountingInput(operation.input.name, before, after, { timer: true, at: operation.at, effects,
    extra: after.focus ? {} : { stopped: true, mode: 'focus', lastTask: null } });
}

let _focusEffectDelivery = null;
function runFocusAccountingEffects() {
  if (_focusEffectDelivery) return _focusEffectDelivery;
  const coordinator = accountingCoordinator();
  if (!coordinator || !coordinator.snapshot().effects?.length) return Promise.resolve(true);
  const source = cloneUndoValue(accountingIdentity());
  _focusEffectDelivery = coordinator.runEffects((effect, committed) => {
    if (effect.kind === 'focus-started') {
      if (committed.focus?.pomodoroPhaseStartedAt !== effect.startedAt) return { superseded: true };
      if (typeof globalThis.onDailyRoutineFocusStarted !== 'function') return false;
      return globalThis.onDailyRoutineFocusStarted(effect.link, effect.startedAt);
    }
    if (effect.kind === 'focus-completed') {
      if (typeof globalThis.onDailyRoutineFocusCompleted !== 'function') return false;
      return globalThis.onDailyRoutineFocusCompleted(effect.entry, effect.entry.tsStart, effect.entry.ts, effect.link);
    }
    if (effect.kind === 'focus-learning-outcome') {
      if (typeof globalThis.onLearningPlanFocusSessionEnded !== 'function') return false;
      const handled = globalThis.onLearningPlanFocusSessionEnded(effect.outcome) !== false;
      if (!TimeAckCore.same(source, accountingIdentity())) return false;
      if (handled && !accountingPendingStop() && committed.focus?.pomodoroPhase === 'break'
        && committed.focus.pomodoroPhaseStartedAt === effect.phaseStartedAt) {
        // Capture synchronously while delivering the effect; do not await the account lock recursively.
        const eventKey = `focus-learning-finish:${effect.operationId}`;
        let captured = [...coordinator.snapshot().history, ...coordinator.snapshot().queue, ...coordinator.captures(source.owner).map(item => item.captured)]
          .some(operation => operation.eventKey === eventKey);
        stageAccountingObservation('focus-learning-finish', { phase: 'break', phaseStartedAt: effect.phaseStartedAt,
          completionEffect: effect.id, handled: true }, { at: effect.at, eventKey, predecessor: effect.operationId,
          onCaptured() { captured = true; stopFocusProducer(); } });
        if (!captured) return false;
      }
      return { handled };
    }
    return false;
  }).then(result => {
    if (!TimeAckCore.same(source, accountingIdentity())) return false;
    const state = coordinator.snapshot(), producer = _focusProducer;
    if (producer?.waitingLearning) {
      const receipt = Object.values(state.effectReceipts || {}).find(item => item.outcome?.handled === false
        && state.history.find(operation => operation.id === item.operationId)?.proposal?.effects?.some(effect =>
          effect.kind === 'focus-learning-outcome' && effect.phaseStartedAt === producer.frame.focus.pomodoroPhaseStartedAt));
      if (receipt) {
        producer.waitingLearning = false;
        tickFocusProducer();
      }
    }
    if (!result.retained) requestAccountingRefresh();
    return !result.retained;
  }).catch(error => {
    console.warn('[accounting] Focus effect retained', error.message); return false;
  }).finally(() => { _focusEffectDelivery = null; renderTimeAckStatus(); });
  return _focusEffectDelivery;
}

// Hide keeps the session running with the Focus screen closed. Accounting frames are re-applied on every sync
// projection, so the screen must not reopen on its own: only "Open focus" or the session ending clears this.
let focusOverlayHidden = false;

// A new run opens at the top, with the clock in view (TASK-098). The browser keeps the old scroll position of a closed
// screen, and brings it back when the session panel makes the screen scroll again. Hide, a sync projection and a restore
// of the same run keep the place: only a run that was not on this screen before starts at the top.
let focusShownPhaseStart = null;
function scrollFocusToTop() {
  const screen = document.getElementById('focus-overlay');
  if (screen) screen.scrollTop = 0;
}

/** The learning session panel (learning-ui.js, TASK-095). Display only: whatever goes wrong in it, Focus still starts, exits and logs. */
function renderFocusLearningPanel() {
  try { globalThis.LearningUI?.renderFocusPanel(); } catch (error) { console.warn('[focus] learning panel', error); }
}

/** The Focus screen after a break that ran out and no next round: the person chooses what comes next. */
function showFocusBreakDone() {
  settleRestoredWork();
  document.getElementById('focus-phase-label').textContent = 'BREAK DONE';
  document.getElementById('focus-phase-sub').textContent = 'ready for the next one?';
  document.getElementById('focus-settings-row').style.display = 'flex';
  document.getElementById('focus-task-input').style.display = 'block';
  document.getElementById('focus-intention-text').style.display = 'none';
  const button = document.getElementById('focus-start-btn');
  button.textContent = 'Start next session'; button.onclick = startPomodoro; button.style.display = 'block';
  setPomodoroCountdown(pomodoroWorkMin * 60);
}

function materializeFocusAccountingFrame(focus, previous, receipt) {
  if (!focus) {
    focusOverlayHidden = false;
    if (_focusProducer && !focusSourceLease(_focusProducer.parentId, _focusProducer.frame)) stopFocusProducer();
    if (previous) {
      stopFocusProducer(); clearInterval(pomodoroTimer); pomodoroTimer = null;
      _stopHeartbeat(); pushHudFocusEnded();
      if (receipt?.effectName === 'focus-end-break' && focusModeOn) { // not after an Exit that waited here
        _exitBreakMusic(); playAlertSound(); showFocusBreakDone();
      } else {
        stopFocusMusic(); focusModeOn = false;
        document.getElementById('focus-overlay')?.classList.remove('open');
      }
    }
    persistFocusSession(); queueMicrotask(runFocusAccountingEffects); renderFocusLearningPanel(); return false;
  }
  const frame = captureAccountingFrame();
  if (timerOwnerDeviceId === syncedDeviceId) {
    if (accountingPendingStop()) stopFocusProducer();
    else if (!_focusProducer || !TimeAckCore.same(_focusProducer.context, accountingIdentity()) || !_focusProducer.phases.has(focusPhaseKey(frame))) {
      adoptFocusProducer(frame, { restoreAt: Date.now() });
    }
  } else {
    stopFocusProducer();
    pomodoroRemaining = focusSecondsLeft(focus);
  }
  focusModeOn = true;
  if (!focusOverlayHidden) document.getElementById('focus-overlay')?.classList.add('open');
  const input = document.getElementById('focus-task-input'); input.value = currentTask; input.style.display = 'none';
  const intentionEl = document.getElementById('focus-intention-text'); intentionEl.textContent = currentTask; intentionEl.style.display = 'block';
  document.getElementById('focus-settings-row').style.display = 'none';
  document.getElementById('focus-phase-label').textContent = focus.pomodoroPhase === 'work' ? 'FOCUS' : 'BREAK ☕';
  document.getElementById('focus-phase-sub').textContent = focus.pomodoroPhase === 'work'
    ? focusPhaseSubText(pomodoroWorkMin) : `take a breather · ${pomodoroBreakMin} min`;
  const button = document.getElementById('focus-start-btn');
  button.textContent = 'Skip break'; button.onclick = skipBreak;
  button.style.display = focus.pomodoroPhase === 'break' && timerOwnerDeviceId === syncedDeviceId ? 'block' : 'none';
  // On a wake past both deadlines only the break-completion alert is relevant.
  if (receipt?.effectName === 'focus-end-work' && focusSecondsLeft(focus) > 0) {
    _enterBreakMusic(); playAlertSound();
  }
  renderPomoDots(); updateFocusDeepBar(); setPomodoroCountdown(pomodoroRemaining); pushHudFocusState();
  persistFocusSession(); queueMicrotask(runFocusAccountingEffects);
  clearInterval(pomodoroTimer); pomodoroTimer = setInterval(renderFocusCountdown, 1000);
  renderFocusLearningPanel();
  if (!previous && focus.pomodoroPhaseStartedAt !== focusShownPhaseStart) scrollFocusToTop();
  focusShownPhaseStart = focus.pomodoroPhaseStartedAt;
  return true;
}

function persistFocusSession() {
  if (window._accountingLegacyLoadError || !accountingIdentity()) return false;
  const frame = accountingCoordinator()?.snapshot().committed?.value;
  if (!frame || !TimeAckCore.same(frame.focus, captureFocusAccountingFrame())) return false;
  if (_retainedUnprovenFocusCaches.has(accountingIdentity().owner)) return false;
  const saved = focusCompatibilityCache(frame);
  if (saved) setAccountLocal(FOCUS_TIMER_STORAGE_KEY, JSON.stringify(saved));
  else removeAccountLocal(FOCUS_TIMER_STORAGE_KEY);
  return true;
}

function clearPersistedFocusSession() {
  if (!persistFocusSession()) return false;
  restoredFocusAwaitingSyncReconciliation = false;
  restoredFocusBaselineSyncStamp = 0;
  return true;
}

/** Account detach changes runtime only; the original owner's envelope/cache remains intact. */

function detachFocusSessionForAccountSwitch() {
  stopFocusProducer(); takeBackRestoredLengths();
  if (pomodoroPhase === 'idle' && !focusModeOn) return;
  clearInterval(pomodoroTimer);
  pomodoroTimer = null;
  pomodoroPhase = 'idle';
  pomodoroPhaseStartedAt = null;
  pomodoroRemaining = 0;
  pomodoroWasPaused = false;
  restoredFocusAwaitingSyncReconciliation = false;
  restoredFocusBaselineSyncStamp = 0;
  stopFocusMusic();
  focusModeOn = false;
  document.getElementById('focus-overlay')?.classList.remove('open');
  clearFocusLearningPlanContext();
  renderFocusLearningPanel();
  pushHudFocusEnded();
}

// Reconstructs an active Focus session from persisted state after a reload.
// Never fabricates a session: a missing/corrupt/incomplete record, or a
// session already active in memory, leaves Focus untouched — it restores
// identity, it never starts a new one. When the persisted phase's planned
// duration already elapsed while the app was closed, it calls the exact
// same endWorkSession()/endPomodoroBreak() the running tab would have
// called, once, instead of inventing a parallel recovery path.
function restoreFocusSession() {
  const at = Date.now();
  const coordinator = accountingCoordinator(), committed = coordinator?.snapshot().committed;
  if (committed) {
    let waited = 0;
    try { waited = coordinator.captures(roomCode).length; retainUnconfirmedCompatibilityCaches(coordinator); validateFocusAccountingFrame(committed.value.focus); }
    catch (error) {
      stopFocusProducer();
      if (!error.accountingStorageRead) window._accountingLegacyLoadError = 'focus-cache-unreadable';
      console.warn('[accounting] Focus cache retained', error.message); return false;
    }
    applyFocusAccountingFrame(committed.value.focus);
    restoreFocusProducer(coordinator.snapshot(), coordinator, at);
    // Ended here before: it stays closed. If it ran out while the app was closed, that was only noted just now: tickFocusProducer() goes on.
    let ended = false;
    try { ended = coordinator.captures(roomCode).length === waited && focusEndWaits(); } catch { /* not readable for a moment: the confirmed Focus is shown, the next look closes it */ }
    if (ended) { closeEndedFocus(); requestAccountingRefresh(); return false; }
    materializeFocusAccountingFrame(committed.value.focus, null, { ...committed, effectName: 'focus-restored' });
    requestAccountingRefresh();
    return !!committed.value.focus;
  }
  // A legacy per-key Focus cache is evidence, not independent publication authority.
  requestAccountingRefresh();
  return false;
}

function focusContextText(metadata) {
  return [metadata?.planTitle, metadata?.phaseTitle, metadata?.lessonTitle]
    .map(value => String(value || '').trim())
    .filter(Boolean)
    .join(' · ');
}

function focusPhaseSubText(workMin) {
  return activeFocusContext
    ? `${activeFocusContext} · ${workMin} min`
    : `work session · ${workMin} min`;
}

function learningPlanFocusSessionOutcome(metadata, entry, tsStart, tsEnd) {
  if (!metadata || !entry) return null;
  return {
    ...cloneFocusLearningPlanMetadata(metadata),
    focusEntryId: entry.id,
    focusActivity: entry.activity,
    focusStartedAt: tsStart,
    focusEndedAt: tsEnd,
    focusDurationMin: entry.blockIntervalMin
  };
}

function notifyLearningPlanFocusSessionEnded(entry, tsStart, tsEnd) {
  const metadata = cloneFocusLearningPlanMetadata(activeFocusLearningPlan);
  const outcome = learningPlanFocusSessionOutcome(metadata, entry, tsStart, tsEnd);
  if (!outcome || typeof globalThis.onLearningPlanFocusSessionEnded !== 'function') return false;
  try {
    return globalThis.onLearningPlanFocusSessionEnded(outcome) !== false;
  } catch (err) {
    showToast(`Learning Plan outcome unavailable: ${err.message || err}`);
    return false;
  }
}

function finishLearningPlanFocusSession() {
  if (pomodoroPhase !== 'break' || timerOwnerDeviceId !== syncedDeviceId) return Promise.resolve(false);
  return stageAccountingObservation('focus-learning-finish', { phase: 'break', phaseStartedAt: pomodoroPhaseStartedAt },
    { eventKey: `focus-learning-finish:${timerStateOwnerRoom()}:${pomodoroPhaseStartedAt}`, onCaptured: stopFocusProducer });
}

// Audio served from GitHub Pages — not bundled in APK (keeps APK ~12MB)
const _AUDIO_BASE = 'https://shinyamadasan.github.io/Time-audit/Sounds/';
const _BREAK_TRANSITION = _AUDIO_BASE + 'natureseye-trapped-introoutro-144328.mp3';
const _BREAK_LOOP       = _AUDIO_BASE + 'nickpanekaiassets-atom-bomb-jig-energetic-big-band-swing-instrumental-318351.mp3';
const _OUTRO_LEAD_SEC   = 19;

// ── Suggestions state ──
let _focusSugIndex = -1;

// ── Lo-fi track list ──
const _LOFI_TRACKS = [
  'focus.mp3',
  'pulsebox-lofi-melody-522894.mp3',
  'pulsebox-lofi-production-522875.mp3',
  'the_mountain-lofi-lofi-music-496553.mp3',
  'pulsebox-lofi-vlog-522887.mp3',
  'pulsebox-lofi-slow-522877.mp3',
  'pulsebox-lofi-drums-522891.mp3',
  'watermello-lofi-lofi-girl-lofi-chill-484610.mp3',
  'pulsebox-lofi-blog-522886.mp3',
  'pulsebox-lofi-cinematic-522892.mp3',
  'watermello-lofi-chill-lofi-girl-lofi-488388.mp3',
  'mondamusic-lofi-lofi-girl-lofi-chill-512853.mp3',
  'pulsebox-lofi-study-522878.mp3',
  'pulsebox-lofi-night-522890.mp3',
  'pulsebox-lofi-smooth-522876.mp3',
  'pulsebox-lofi-retro-522893.mp3',
  'fassounds-lofi-study-calm-peaceful-chill-hop-112191.mp3',
  'fassounds-good-night-lofi-cozy-chill-music-160166.mp3',
  'pulsebox-lofi-ambient-522898.mp3',
  'pulsebox-lofi-video-522883.mp3',
  'pulsebox-lofi-chill-522885.mp3',
  'lemonmusiclab-lofi-lofi-music-499264.mp3',
  'leberch-lofi-hip-hop-519408.mp3',
  'pulsebox-lofi-mellow-522897.mp3',
  'pulsebox-lofi-vinyl-522882.mp3',
  'pulsebox-lofi-instrumental-522889.mp3',
  'monume-lofi-lofi-girl-lofi-chill-509453.mp3',
  'mondamusic-lofi-beats-499181.mp3',
  'monume-lofi-lofi-girl-lofi-chill-519232.mp3',
  'leberch-lofi-516620.mp3',
  'pulsebox-lofi-atmosphere-522881.mp3',
  'pulsebox-lofi-cozy-522874.mp3',
  'pulsebox-lofi-walking-522873.mp3',
  'pulsebox-lofi-hip-hop-522884.mp3',
  'pulsebox-lofi-calm-522888.mp3',
  'atlasaudio-sad-lofi-516966.mp3',
  'mondamusic-lofi-chill-lofi-girl-491690.mp3',
  'freemusicforvideo-lofi-chill-music-495628.mp3',
  'bfcmusic-lofi-lo-fi-511230.mp3',
  'playstarz_music-lofi-chill-lofi-girl-lofi-490880.mp3',
  'solarflex-lofi-lofi-girl-lofi-chill-515513.mp3',
  'mondamusic-lofi-chill-491719.mp3',
  'vibehorn-lofi-beat-lo-fi-music-512500.mp3',
  'vibehorn-lofi-chill-music-496931.mp3',
  'mondamusic-lofi-chill-chill-512854.mp3',
  'lofi_music_library-lofi-girl-chill-lofi-beats-lofi-ambient-461871.mp3',
  'paulyudin-lofi-lofi-chill-lofi-girl-482399.mp3',
  'sonican-lo-fi-music-loop-sentimental-jazzy-love-473154.mp3',
  'monume-lofi-chill-chill-509496.mp3',
  'mondamusic-lofi-chill-487321.mp3',
  'lofi_music_library-coffee-lofi-chill-lofi-ambient-458901.mp3',
  'lofi_music_library-coffee-lofi-lofi-music-chill-ambient-458900.mp3',
  'delosound-lofi-lofi-chill-lofi-girl-466467.mp3',
  'aventure-lofi-chill-nostalgic-469629.mp3',
].map(f => _AUDIO_BASE + f);

// ══════════════════════════════════════════════════════
// POMODORO CORE
// ══════════════════════════════════════════════════════

function updateFocusDeepBar() {
  const todayE = getTodayEntries().filter(e => !e.missed);
  const deepBlocks = todayE.filter(e => e.energy === 'deep').length;
  const goal = dailyCommitment || settings.deepGoal || 8;
  const pct = Math.min(100, Math.round((deepBlocks / goal) * 100));
  document.getElementById('focus-deep-label').textContent = `${deepBlocks} / ${goal} blocks`;
  document.getElementById('focus-deep-bar').style.width = pct + '%';
}

function renderPomoDots() {
  const container = document.getElementById('focus-pomo-dots');
  const total = Math.max(4, pomodoroCount + (4 - pomodoroCount % 4 === 4 ? 0 : 4 - pomodoroCount % 4));
  container.innerHTML = '';
  for (let i = 0; i < total; i++) {
    const d = document.createElement('div');
    d.style.cssText = `width:9px;height:9px;border-radius:50%;background:${i < pomodoroCount ? 'var(--deep)' : 'var(--bg3)'};transition:background 0.3s`;
    container.appendChild(d);
  }
}

function setPomodoroCountdown(secs) {
  const m = Math.floor(secs / 60), s = secs % 60;
  document.getElementById('focus-countdown').textContent =
    `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

function syncFocusTimerState() {
  // Shared timer publication belongs to the phase command; refresh only reads confirmed state.
  return requestAccountingRefresh();
}

function refreshFocusTimerSync(force = false) {
  if (!force && Date.now() - _lastFocusSyncAt < FOCUS_SYNC_REFRESH_MS) return false;
  _lastFocusSyncAt = Date.now();
  requestAccountingRefresh(); runFocusAccountingEffects();
  return true;
}

// Phase 6B.1 — Windows Ambient Focus HUD projection. Purely additive: reflects
// whatever focus-mode.js already decided, creates no state of its own. A
// no-op if windows-hud-bridge.js hasn't loaded or no companion is running.
function pushHudFocusState(startedAtOverride) {
  const bridge = globalThis.chronaSenseHudBridge;
  if (!bridge || typeof bridge.pushActive !== 'function') return;
  const startedAt = startedAtOverride || pomodoroPhaseStartedAt || focusStartTime || Date.now();
  const intervalSecs = (pomodoroPhase === 'break' ? pomodoroBreakMin : pomodoroWorkMin) * 60;
  bridge.pushActive({
    title: getFocusTaskLabel(),
    phase: pomodoroPhase,
    startedAt,
    plannedEndAt: startedAt + intervalSecs * 1000,
    linkType: _hudFocusLinkType,
    deviceOwned: timerOwnerDeviceId === syncedDeviceId
  });
}

function pushHudFocusEnded() {
  const bridge = globalThis.chronaSenseHudBridge;
  if (bridge && typeof bridge.pushEnded === 'function') bridge.pushEnded();
}

function isSyncedFocusMirrorActive() {
  return !!(syncedFocusTimer
    && syncedFocusTimer.running
    && syncedFocusTimer.ownerDeviceId
    && syncedFocusTimer.ownerDeviceId !== syncedDeviceId);
}

function renderSyncedFocusOverlay() {
  if (!isSyncedFocusMirrorActive()) return false;
  const phase = syncedFocusTimer.focusPhase === 'break' ? 'break' : 'work';
  const intervalSecs = Math.max(1, Number(syncedFocusTimer.intervalSecs || totalSecs || 1500));
  const elapsed = Math.max(0, Math.floor((Date.now() - syncedFocusTimer.startedAt) / 1000));
  const remainingSecs = Math.max(0, intervalSecs - elapsed);

  pomodoroPhase = phase;
  pomodoroPhaseStartedAt = syncedFocusTimer.startedAt;
  pomodoroRemaining = remainingSecs;
  if (phase === 'break') pomodoroBreakMin = Math.max(1, Math.round(intervalSecs / 60));
  else pomodoroWorkMin = Math.max(1, Math.round(intervalSecs / 60));

  const taskInput = document.getElementById('focus-task-input');
  if (taskInput) taskInput.style.display = 'none';
  const intentionEl = document.getElementById('focus-intention-text');
  if (intentionEl) {
    intentionEl.textContent = syncedFocusTimer.task || currentTask || 'Focus session';
    intentionEl.style.display = 'block';
  }
  const labelEl = document.getElementById('focus-phase-label');
  if (labelEl) labelEl.textContent = phase === 'break' ? 'BREAK' : 'FOCUS';
  const subEl = document.getElementById('focus-phase-sub');
  if (subEl) subEl.textContent = `${syncedFocusTimer.deviceName || 'other device'} synced · ${phase} session`;
  const settingsRow = document.getElementById('focus-settings-row');
  if (settingsRow) settingsRow.style.display = 'none';
  const startBtn = document.getElementById('focus-start-btn');
  if (startBtn) startBtn.style.display = 'none';
  setPomodoroCountdown(remainingSecs);
  renderPomoDots();
  updateFocusDeepBar();
  return true;
}

function syncFocusOverlayFromRemote() {
  if (!renderSyncedFocusOverlay()) return false;
  if (document.getElementById('focus-overlay')?.classList.contains('open')) {
    clearInterval(pomodoroTimer);
    pomodoroTimer = setInterval(renderSyncedFocusOverlay, 1000);
  }
  return true;
}

function clearSyncedFocusOverlay() {
  if (!document.getElementById('focus-overlay')?.classList.contains('open')) return false;
  if (isSyncedFocusMirrorActive()) return false;
  settleRestoredWork();
  clearInterval(pomodoroTimer);
  pomodoroTimer = null;
  pomodoroPhase = 'idle';
  pomodoroPhaseStartedAt = null;
  const taskInput = document.getElementById('focus-task-input');
  if (taskInput) {
    taskInput.value = '';
    taskInput.style.display = 'block';
  }
  document.getElementById('focus-intention-text').style.display = 'none';
  document.getElementById('focus-phase-label').textContent = 'POMODORO';
  document.getElementById('focus-phase-sub').textContent = 'set your timer and go';
  document.getElementById('focus-settings-row').style.display = 'flex';
  const startBtn = document.getElementById('focus-start-btn');
  startBtn.textContent = 'Start';
  startBtn.onclick = startPomodoro;
  startBtn.style.display = 'block';
  setPomodoroCountdown(pomodoroWorkMin * 60);
  return true;
}

async function takeOverSyncedFocusTimer() {
  if (!captureFocusAccountingFrame() || timeAckBlocks('Taking over Focus')) return false;
  return stageAccountingChange('focus-takeover', draft => {
    draft.timerOwnerDeviceId = syncedDeviceId;
  }, { timer: true, extra: { takeover: true }, onCaptured(operation) {
    adoptFocusProducer({ ...captureAccountingFrame(), ...operation.input.after }, { restoreAt: operation.at, parentId: operation.id });
  } });
}

async function startPomodoro(options = {}) {
  if (pomodoroPhase !== 'idle' || timeAckBlocks('Starting Focus')) return false;
  const owner = accountingIdentity();
  if (!owner) { showToast('Sign in before starting Focus'); return false; }
  const taskInput = document.getElementById('focus-task-input');
  const task = canonicalFocusActivity(options.task || taskInput.value.trim());
  if (!task) {
    taskInput.classList.add('focus-task-error'); taskInput.placeholder = 'Name your focus session first'; taskInput.focus();
    setTimeout(() => { taskInput.classList.remove('focus-task-error'); taskInput.placeholder = 'What are you focusing on?'; }, 2000);
    return false;
  }
  settleRestoredWork();
  const learningPlan = cloneFocusLearningPlanMetadata(options.learningPlan || pendingFocusLearningPlan);
  const facts = { owner: owner.owner, device: owner.device, task, count: pomodoroCount,
    workMin: parseInt(document.getElementById('pomo-work-min').value) || 25,
    breakMin: parseInt(document.getElementById('pomo-break-min').value) || 5,
    learningPlan, context: String(options.context || pendingFocusContext || focusContextText(learningPlan) || '').trim(),
    planItemId: options.planItemId || pendingFocusPlanItemId || null, dailyRoutine: cloneUndoValue(options.dailyRoutine || null) };
  if (facts.workMin <= 0 || facts.breakMin <= 0) return false;
  const at = Date.now(), effects = facts.dailyRoutine ? [{ kind: 'focus-started', link: facts.dailyRoutine, startedAt: at }] : [];
  const accepted = await stageAccountingChange('focus-start', draft => {
    if (draft.running || draft.awayActive || draft.breakActive || draft.focus) return false;
    draftFocusStart(draft, facts, at);
  }, { timer: true, at, effects, done: options.done, ready: options.still, onCaptured(operation) { adoptFocusProducer({ ...captureAccountingFrame(), ...operation.input.after }, { parentId: operation.id }); } });
  if (!accepted) return false;
  pendingFocusLearningPlan = null; pendingFocusContext = ''; pendingFocusPlanItemId = null;
  await runFocusAccountingEffects();
  return true;
}

function getFocusTaskLabel() {
  const label = document.getElementById('focus-intention-text')?.textContent?.trim();
  return (label && label !== '—') ? label : (currentTask || intention || 'Deep work');
}

function tickPomodoro() {
  tickFocusProducer();
  renderFocusCountdown();
}

function renderFocusCountdown() {
  if (pomodoroPhase === 'idle') return;
  pomodoroRemaining = focusSecondsLeft({ pomodoroPhase, pomodoroPhaseStartedAt, pomodoroWorkMin, pomodoroBreakMin });
  setPomodoroCountdown(pomodoroRemaining); refreshFocusTimerSync();
  if (timerOwnerDeviceId === syncedDeviceId && pomodoroPhase === 'work' && pomodoroRemaining > 0 && pomodoroRemaining <= _OUTRO_LEAD_SEC) _startWorkOutro();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && _focusProducer) tickPomodoro();
});

/** `early`: the person ends it at `at`, before its time. */
function endWorkSession({ producer = _focusProducer, at = Date.now(), early = false } = {}) {
  const frame = producer?.frame || captureAccountingFrame(), focus = frame.focus;
  if (!focus || focus.pomodoroPhase !== 'work' || frame.timerOwnerDeviceId !== syncedDeviceId || accountingPendingStop()) return Promise.resolve(false);
  const tsStart = Number.isFinite(focus.focusStartTime) ? focus.focusStartTime : focus.pomodoroPhaseStartedAt;
  const endedAt = early ? at : tsStart + focus.pomodoroWorkMin * 60000, entry = focusEntry(tsStart, endedAt, frame);
  const facts = { phase: 'work', phaseStartedAt: focus.pomodoroPhaseStartedAt, endedAt, entry, ...(early ? { early: true } : {}) };
  return captureFocusObservation('focus-end-work', facts, { at, producerFrame: frame, predecessor: producer?.parentId,
    eventKey: `focus-end-work:${frame._timerStateOwner}:${focus.pomodoroPhaseStartedAt}:${endedAt}`,
    onCaptured(operation) {
      const original = operation.input.observation;
      const next = { ...captureAccountingFrame(), ...cloneUndoValue(original.frame) };
      draftFocusWorkEnd(next, original.facts);
      adoptFocusProducer(next, { continuation: true, restoreAt: at, parentId: operation.id });
      // Learning's existing completion hook chooses whether a Break exists. Keep that branch held.
      if (original.facts.entry && original.frame.focus.activeFocusLearningPlan && _focusProducer) _focusProducer.waitingLearning = true;
    } });
}

/** `leave`: the person ends Focus here, so no next round starts. */
function endPomodoroBreak({ producer = _focusProducer, at = Date.now(), leave = false } = {}) {
  const frame = producer?.frame || captureAccountingFrame(), focus = frame.focus;
  if (!focus || focus.pomodoroPhase !== 'break' || frame.timerOwnerDeviceId !== syncedDeviceId || accountingPendingStop()
    || producer?.waitingLearning && !leave) return Promise.resolve(false);
  const timely = !leave && at - focusPhaseEnd(focus) <= FOCUS_AUTO_START_GRACE_MS;
  settleRestoredWork();
  let next = _pomodoroAutoStart && timely ? { owner: frame._timerStateOwner, device: syncedDeviceId, task: frame.currentTask,
    workMin: parseInt(document.getElementById('pomo-work-min').value) || 25,
    breakMin: parseInt(document.getElementById('pomo-break-min').value) || 5, count: focus.pomodoroCount } : null;
  // TASK-066 rework 2 (re-review MF-A): the automatic next round starts at this device's clock, so it may not start
  // behind the Break's start or the newest Focus entry of the session. Then the Break still ends (that writes no time)
  // and no round is started; the user starts one once the clock is right.
  if (next && typeof accountingClockFloor === 'function') {
    const floor = accountingClockFloor({ ...frame, entries: typeof entries !== 'undefined' ? entries : [] });
    if (floor != null && at < floor) {
      next = null;
      showToast("This device's clock is behind this Focus session, so the next round was not started. Check the clock, then start Focus again.");
    }
  }
  return captureFocusObservation('focus-end-break', { phase: 'break', phaseStartedAt: focus.pomodoroPhaseStartedAt, next },
    { at, producerFrame: frame, predecessor: producer?.parentId, eventKey: `focus-end-break:${frame._timerStateOwner}:${focus.pomodoroPhaseStartedAt}`,
      onCaptured(operation) {
        const original = operation.input.observation;
        if (original.facts.next) {
          const after = { ...captureAccountingFrame(), ...cloneUndoValue(original.frame) };
          draftFocusStart(after, original.facts.next, operation.at);
          adoptFocusProducer(after, { continuation: true, parentId: operation.id });
        }
        else stopFocusProducer();
      } });
}

async function skipBreak() {
  if (pomodoroPhase !== 'break' || timerOwnerDeviceId !== syncedDeviceId || timeAckBlocks('Skipping Focus break')) return false;
  settleRestoredWork();
  const facts = { owner: timerStateOwnerRoom(), device: syncedDeviceId, task: currentTask, count: pomodoroCount,
    workMin: parseInt(document.getElementById('pomo-work-min').value) || 25,
    breakMin: parseInt(document.getElementById('pomo-break-min').value) || 5 };
  return stageAccountingChange('focus-skip-break', (draft, at) => draftFocusStart(draft, facts, at), { timer: true,
    onCaptured(operation) { adoptFocusProducer({ ...captureAccountingFrame(), ...operation.input.after }, { parentId: operation.id }); } });
}

function playAlertSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 150, 300].forEach(delay => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.frequency.value = 880; g.gain.value = 0.3;
      o.start(ctx.currentTime + delay/1000);
      o.stop(ctx.currentTime + delay/1000 + 0.15);
    });
  } catch(e) {}
}

function togglePomodoroAutoStart() {
  _pomodoroAutoStart = !_pomodoroAutoStart;
  localStorage.setItem('ta3-pomo-auto', _pomodoroAutoStart ? '1' : '0');
  document.getElementById('pomo-autostart-btn')?.classList.toggle('active', _pomodoroAutoStart);
}

// ══════════════════════════════════════════════════════
// FOCUS MUSIC
// ══════════════════════════════════════════════════════

function _nextTrackIdx() {
  if (_LOFI_TRACKS.length === 1) return 0;
  if (_shuffleMode) {
    if (!_shuffleQueue.length) {
      _shuffleQueue = [...Array(_LOFI_TRACKS.length).keys()].filter(i => i !== _lofiTrackIdx);
      for (let i = _shuffleQueue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [_shuffleQueue[i], _shuffleQueue[j]] = [_shuffleQueue[j], _shuffleQueue[i]];
      }
    }
    return _shuffleQueue.pop();
  }
  return (_lofiTrackIdx + 1) % _LOFI_TRACKS.length;
}

function _updateTrackLabel() {
  const el = document.getElementById('focus-playlist-label');
  if (!el) return;
  if (_LOFI_TRACKS.length <= 1) { el.textContent = _inBreakMode ? 'break ☕' : ''; return; }
  const mode = _inBreakMode ? 'break ☕' : (_shuffleMode ? 'shuffle' : 'order');
  el.textContent = `track ${_lofiTrackIdx + 1} / ${_LOFI_TRACKS.length} · ${mode}`;
}

function _startWorkOutro() {
  if (_outroActive) return;
  _outroActive = true;
  const mp3 = document.getElementById('focus-music');
  mp3.onended = null;
  mp3.loop = false;
  mp3.src = _BREAK_TRANSITION;
  mp3.volume = _focusMusicVolume;
  mp3.play().catch(() => {});
  _updateTrackLabel();
}

function _enterBreakMusic() {
  _inBreakMode = true;
  _outroActive = false;
  const mp3 = document.getElementById('focus-music');
  mp3.onended = null;
  mp3.loop = false;
  mp3.src = _BREAK_LOOP;
  mp3.volume = _focusMusicVolume;
  mp3.loop = true;
  mp3.play().catch(() => {});
  _updateTrackLabel();
}

function _exitBreakMusic() {
  _inBreakMode = false;
  _outroActive = false;
  const mp3 = document.getElementById('focus-music');
  mp3.onended = null;
  mp3.loop = false;
  mp3.src = _BREAK_TRANSITION;
  mp3.volume = _focusMusicVolume;
  mp3.onended = () => {
    _lofiTrackIdx = _nextTrackIdx();
    startFocusMusic();
  };
  mp3.play().catch(() => {});
  _updateTrackLabel();
}

function _skipBreakMusic() {
  _inBreakMode = false;
  _outroActive = false;
  const mp3 = document.getElementById('focus-music');
  mp3.onended = null;
  mp3.loop = false;
  _lofiTrackIdx = _nextTrackIdx();
  startFocusMusic();
}

function _effectiveVolume() {
  return _focusMusicVolume;
}

// `failed`: how many files in a row did not load. When none loads (offline), look again after a pause instead of at once (TASK-106).
const _MUSIC_RETRY_MS = 30000;
function startFocusMusic(failed = 0) {
  const mp3 = document.getElementById('focus-music');
  mp3.onended = null;
  mp3.onerror = null;
  mp3.loop = false;
  mp3.src = _LOFI_TRACKS[_lofiTrackIdx];
  mp3.volume = _effectiveVolume();
  const next = count => { _lofiTrackIdx = _nextTrackIdx(); startFocusMusic(count); };
  const failedHere = mp3.onerror = () => {
    if (failed + 1 < _LOFI_TRACKS.length) { next(failed + 1); return; }
    // Off, the end of a run and a new start take or replace `onerror`; the Break and the last minutes have their own files.
    setTimeout(() => { if (mp3.onerror === failedHere && !_inBreakMode && !_outroActive) next(0); }, _MUSIC_RETRY_MS);
  };
  mp3.onended = () => {
    // If < 3 min left in session, loop current track until outro takes over
    if (pomodoroPhase === 'work' && pomodoroRemaining > 0 && pomodoroRemaining < 3 * 60) {
      mp3.currentTime = 0;
      mp3.play().catch(() => {});
      return;
    }
    _lofiTrackIdx = _nextTrackIdx();
    startFocusMusic();
  };
  mp3.play().catch(() => {});
  _updateTrackLabel();
}

function stopFocusMusic() {
  _inBreakMode = false;
  _outroActive = false;
  const mp3 = document.getElementById('focus-music');
  mp3.onended = null;
  mp3.onerror = null;
  mp3.loop = false;
  mp3.pause();
  mp3.currentTime = 0;
}

function setFocusMusicVolume(val) {
  _focusMusicVolume = parseFloat(val);
  localStorage.setItem('ta3-focus-vol', val);
  document.getElementById('focus-music').volume = _effectiveVolume();
}

function toggleFocusPlaylist() {
  _shuffleMode = !_shuffleMode;
  _shuffleQueue = [];
  localStorage.setItem('ta3-focus-shuffle', _shuffleMode ? '1' : '0');
  const btn = document.getElementById('focus-playlist-btn');
  if (btn) btn.classList.toggle('active', _shuffleMode);
  document.getElementById('focus-music-off-btn')?.classList.remove('active');
  const mp3 = document.getElementById('focus-music');
  if (mp3.paused) startFocusMusic();
  _updateTrackLabel();
}

function selectFocusMusicOff() {
  stopFocusMusic();
  const btn = document.getElementById('focus-music-off-btn');
  document.getElementById('focus-playlist-btn').classList.remove('active');
  if (btn) btn.classList.add('active');
}

function resumeFocusMusic() {
  const offBtn = document.getElementById('focus-music-off-btn');
  if (offBtn) offBtn.classList.remove('active');
  startFocusMusic();
}

// ══════════════════════════════════════════════════════
// ENTER / EXIT
// ══════════════════════════════════════════════════════

async function enterFocusMode(options = {}) {
  const launch = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  if (isFocusSessionRunning()) {
    focusModeOn = true; focusOverlayHidden = false;
    document.getElementById('focus-overlay')?.classList.add('open');
    return false;
  }
  if (timeAckBlocks('Starting Focus')) return false;
  if ((running || breakActive) && timerOwnerDeviceId && timerOwnerDeviceId !== syncedDeviceId) {
    showToast('Take over the active timer before starting Focus'); return false;
  }
  // TASK-120 round 2: on a full device the start would be refused; then this screen does not open as if Focus had begun.
  // From a running session it takes two commands (that session's end, then Focus): both must fit before the first, or neither is done.
  // One more for the end of Focus itself (review round 3, 120-11): begun without it, it could not have been ended.
  const steps = running || awayActive || breakActive ? 2 : 1, room = (steps + 1) * ACCOUNTING_COMMAND_ROOM;
  if (accountingRoomRefusable('enter-focus') && !accountingHasRoom(room) && !await accountingMakesRoom('enter-focus', room)) return false;
  const ended = awayActive ? 'Away has ended.' : breakActive ? 'Your break has ended.' : running ? 'Your session was stopped and saved.' : null;
  if (steps === 2) {
    // TASK-148, `fromCard` (the Focus button on the running card): without a connection, or without room for Focus and its own end, the
    // session would end and no Focus could follow, so nothing is changed. Both are asked right before the change is kept.
    // Measured with task names of 10 to 20,000 characters: this end, the start of Focus and its end take 7.4 times this record and 3,000 more.
    // `still` (the start link): is the task still open? Asked at the same moments.
    const follows = launch.fromCard ? { room: size => Math.max(room, size * 8), ready: () => {
      if (launch.still && !launch.still()) return false;
      if (!accountingOnline()) showToast('Focus needs a connection to start. Your timer keeps running.');
      return accountingOnline();
    } } : {};
    const accepted = await stageAccountingChange('enter-focus', (draft, at) => {
      if (draft.awayActive) draftAwayEnd(draft, at);
      if (draft.breakActive) draftBreakEndEntry(draft, at);
      const start = draft.taskStartTime || draft.blockStartTime;
      if (draft.running && start) {
        const duration = Math.round((at - start) / 60000);
        // It also keeps a session under half a minute, the way the one-press Stop from another device does.
        if (duration >= 1 || launch.fromCard && at > start) {
          const entry = { id: at, ts: at, tsStart: start, blockIntervalMin: Math.max(1, duration), date: toDateKey(new Date(at)),
            activity: canonicalFocusActivity(draft.currentTask || intention || 'Work block'),
            energy: draft.entries.find(e => !e.missed && !e.break && !e.away)?.energy || 'deep', onPlan: true, retro: false };
          if (draft.currentTaskPlanItemId) entry.planItemId = draft.currentTaskPlanItemId;
          entry.category = getBucket(entry); entry.originalLabel = entry.energy || null;
          draft.entries.unshift(entry); draft.lastTaskForRepeat = entry.activity;
        }
      }
      draftStoppedTimer(draft, draft.intervalMin);
    }, { timer: true, extra: { stopped: true, lastTask: null }, ...follows });
    if (!accepted) return false;
    _stopHeartbeat();
  }

  _focusMusicVolume = parseFloat(localStorage.getItem('ta3-focus-vol') || '0.3');
  _shuffleMode = localStorage.getItem('ta3-focus-shuffle') === '1';
  const volSlider = document.getElementById('focus-vol-slider');
  if (volSlider) volSlider.value = _focusMusicVolume;
  const pb = document.getElementById('focus-playlist-btn');
  if (pb) pb.classList.toggle('active', _shuffleMode);
  document.getElementById('focus-music-off-btn')?.classList.remove('active');
  _lofiTrackIdx = Math.floor(Math.random() * _LOFI_TRACKS.length);
  startFocusMusic();
  focusModeOn = true;
  clearInterval(pomodoroTimer);
  pomodoroTimer = null;
  pomodoroCount = 0;
  pomodoroPhase = 'idle';
  settleRestoredWork();
  pomodoroWorkMin = parseInt(document.getElementById('pomo-work-min')?.value) || 25;
  pomodoroBreakMin = parseInt(document.getElementById('pomo-break-min')?.value) || 5;

  const taskInput = document.getElementById('focus-task-input');
  const launchTask = String(launch.task || '').trim();
  clearFocusLearningPlanContext();
  pendingFocusLearningPlan = cloneFocusLearningPlanMetadata(launch.learningPlan);
  pendingFocusContext = String(launch.context || focusContextText(pendingFocusLearningPlan) || '').trim();
  pendingFocusPlanItemId = typeof launch.planItemId === 'string' && launch.planItemId ? launch.planItemId : null;
  taskInput.value = launchTask;
  taskInput.style.display = 'block';
  if (!launch.autoStart) setTimeout(() => taskInput.focus(), 300);
  document.getElementById('focus-intention-text').style.display = 'none';

  document.getElementById('pomo-autostart-btn')?.classList.toggle('active', _pomodoroAutoStart);
  document.getElementById('focus-overlay').classList.add('open');
  document.getElementById('focus-phase-label').textContent = 'POMODORO';
  document.getElementById('focus-phase-sub').textContent = 'set your timer and go';
  document.getElementById('focus-settings-row').style.display = 'flex';
  document.getElementById('focus-start-btn').textContent = 'Start';
  document.getElementById('focus-start-btn').onclick = startPomodoro;
  document.getElementById('focus-start-btn').style.display = 'block';
  if (Number.isInteger(launch.workMinutes) && launch.workMinutes >= 1 && launch.workMinutes <= 240) {
    pomodoroWorkMin = launch.workMinutes;
    document.getElementById('pomo-work-min').value = launch.workMinutes;
  }
  setPomodoroCountdown(pomodoroWorkMin * 60);
  renderPomoDots();
  updateFocusDeepBar();
  scrollFocusToTop();
  syncFocusOverlayFromRemote();
  if (launch.autoStart) return startPomodoro({
    done: ended,
    still: steps === 1 ? launch.still : undefined, // once a session has ended for it, Focus follows
    dailyRoutine: launch.dailyRoutine,
    task: launchTask,
    planItemId: pendingFocusPlanItemId,
    learningPlan: pendingFocusLearningPlan,
    context: pendingFocusContext
  });
  return true;
}

function tryExitFocusMode() {
  confirmExitFocus();
}

async function exitFocusConfirm() {
  if (!confirm('Are you sure you want to be distracted?')) return;
  const refusals = typeof _accountingClockRefusals === 'number' ? _accountingClockRefusals : 0;
  const left = await confirmExitFocus();
  // Ending the session can be refused while accounting is unresolved (that protects logged time);
  // moving around the app never is: point at Hide, which leaves the session untouched.
  // TASK-066 rework 2: a refusal because this device's clock is behind keeps its own message.
  const clockRefused = typeof _accountingClockRefusals === 'number' && _accountingClockRefusals !== refusals;
  if (left === false && !clockRefused && document.getElementById('focus-overlay')?.classList.contains('open')) {
    showToast("Focus can't end until your time is confirmed. Use Hide to keep it running and move around");
  }
}

// Hide closes the Focus screen without ending anything: no timer stop, no accounting operation.
// The way back is "Open focus" on My Day (or the Focus mode button), which reopens this overlay.
function hideFocusOverlay() {
  if (!isFocusSessionRunning()) return confirmExitFocus();
  hideFocusSuggestions(); focusOverlayHidden = true;
  document.getElementById('focus-overlay')?.classList.remove('open');
  if (typeof showView === 'function') showView('today');
  return true;
}

/** Focus' own phases wait here (its work ended, a break or the next round began), and nothing else: this device knows where it stands. */
function focusWaitsForItself() {
  if (!_focusProducer || !TimeAckCore.same(_focusProducer.context, accountingIdentity()) || timerOwnerDeviceId && timerOwnerDeviceId !== syncedDeviceId
    || window._accountingLegacyLoadError || focusCaptureIsPaused()) return false;
  const coordinator = accountingCoordinator();
  if (!coordinator || coordinator.failedCaptures(roomCode).some(item => item.input.name !== 'hydrate-accounting') || accountingTransportRefused() || timeAckOpenOperation()) return false;
  const waits = [...coordinator.snapshot().queue.filter(item => !accountingHeld(item)), ...coordinator.captures(roomCode).map(item => item.captured)]
    .filter(item => item.input.name !== 'hydrate-accounting' && item.phase !== 'provisional-observation');
  return waits.some(item => item.input.name.startsWith('focus-')) && waits.every(item => accountingFollowable(item)
    && (item.input.name.startsWith('focus-') || WAITING_LOGS.has(item.input.name) && !item.input.timer));
}
/** Exit behind those: the running phase ends now, by the same two facts that end it on time, so each can follow what waits. */
async function leaveWaitingFocus(at = Date.now()) {
  const { focus } = _focusProducer.frame, started = focus.pomodoroPhaseStartedAt;
  if (at < started) { showAccountingClockBehind('changed'); return false; }
  const plannedEnd = started + focus.pomodoroWorkMin * 60000;
  const work = focus.pomodoroPhase === 'work' ? endWorkSession({ at, early: at < plannedEnd }) : null;
  const left = endPomodoroBreak({ at, leave: true });
  if (focusEndWaits()) closeEndedFocus();
  await work; await left;
  if (pomodoroPhase !== 'idle' && !focusEndWaits()) return false;
  if (focusModeOn) closeEndedFocus();
  await runFocusAccountingEffects();
  return pomodoroPhase === 'idle';
}

async function confirmExitFocus() {
  if (focusEndWaits()) { closeEndedFocus(); return false; } // ended here already; the answer is whether that is confirmed
  if (focusWaitsForItself()) return leaveWaitingFocus();
  if (accountingEndBlocks('Leaving Focus')) return false;
  if (timerOwnerDeviceId && timerOwnerDeviceId !== syncedDeviceId) {
    stopFocusMusic(); focusModeOn = false; document.getElementById('focus-overlay').classList.remove('open');
    return true;
  }
  const frame = captureAccountingFrame();
  if (!frame.focus) {
    stopFocusMusic(); focusModeOn = false; document.getElementById('focus-overlay').classList.remove('open'); return true;
  }
  // TASK-081 (F-066x): a work session ends at its planned end on every path (ticker, endWorkSession, reload restore).
  // Exit can race the first callback after a device slept past that end. An Exit pressed on
  // waking must not credit the sleep as Focus work. Capped, the entry is the one endWorkSession would write.
  const at = Date.now(), focus = frame.focus;
  const plannedEnd = focus.focusStartTime + focus.pomodoroWorkMin * 60000;
  const entry = focus.pomodoroPhase === 'work' && focus.focusStartTime
    ? focusEntry(focus.focusStartTime, Number.isFinite(plannedEnd) ? Math.min(at, plannedEnd) : at, frame) : null;
  const effects = focusCompletionEffects(frame.focus, entry, false);
  const accepted = await stageAccountingChange('focus-exit', draft => {
    draftFocusEntry(draft, entry); draft.focus = null; draftStoppedTimer(draft, draft.intervalMin);
  }, { timer: true, at, effects, follows: true, extra: { stopped: true, lastTask: null, mode: 'focus' }, onCaptured: stopFocusProducer });
  if (!accepted && focusEndWaits()) closeEndedFocus();
  if (!accepted) return false;
  _stopHeartbeat(); await runFocusAccountingEffects();
  return true;
}

// Focus blocker and suggestions remain UI projections.

function showFocusBlocker(reason) {
  const fbo = document.getElementById('focus-block-overlay');
  document.getElementById('fbo-title').textContent = reason || "You left focus mode";
  document.getElementById('fbo-sub').textContent = "Stay on task. Your timer is still running.";
  document.getElementById('fbo-countdown').style.display = 'none';
  document.getElementById('fbo-cd-label').style.display = 'none';
  document.getElementById('fbo-progress-wrap').style.display = 'none';
  const cancelBtn = document.getElementById('fbo-cancel-btn');
  cancelBtn.disabled = true; cancelBtn.textContent = 'Exit focus';
  fbo.classList.add('show');
}

function requestExitFocus() {
  const delay = settings.exitDelay || 10;
  let cd = delay;
  const cancelBtn = document.getElementById('fbo-cancel-btn');
  const cdEl = document.getElementById('fbo-countdown');
  const cdLabel = document.getElementById('fbo-cd-label');
  const progressFill = document.getElementById('fbo-progress-fill');
  const progressWrap = document.getElementById('fbo-progress-wrap');
  cancelBtn.disabled = true;
  cdEl.style.display = 'block'; cdLabel.style.display = 'block'; progressWrap.style.display = 'block';
  cdEl.textContent = cd;
  progressFill.style.width = '100%';
  progressFill.style.transition = 'none';
  setTimeout(() => { progressFill.style.transition = `width ${delay}s linear`; progressFill.style.width = '0%'; }, 50);
  focusBlockCountdown = setInterval(() => {
    cd--;
    cdEl.textContent = cd;
    if (cd <= 0) {
      clearInterval(focusBlockCountdown);
      document.getElementById('focus-block-overlay').classList.remove('show');
      confirmExitFocus();
    }
  }, 1000);
}

function returnToFocus() {
  clearInterval(focusBlockCountdown);
  document.getElementById('focus-block-overlay').classList.remove('show');
}

// ══════════════════════════════════════════════════════
// FOCUS TASK SUGGESTIONS
// ══════════════════════════════════════════════════════

function showFocusSuggestions(filter) {
  const el = document.getElementById('focus-suggestions');
  if (!el) return;
  const { recent, presets } = buildHeroSuggestions(filter);
  if (!recent.length && !presets.length) { el.style.display = 'none'; return; }
  _focusSugIndex = -1;
  let html = '';
  if (recent.length) {
    if (!filter) html += `<div class="hero-sug-label">Recent</div>`;
    html += recent.map(t => buildSugItem(t, `selectFocusSuggestion(event,'${t.replace(/\\/g,'\\\\').replace(/'/g,"\\'")}')`) ).join('');
  }
  if (presets.length) {
    html += `<div class="hero-sug-label">Presets</div>`;
    html += presets.map(t => buildSugItem(t, `selectFocusSuggestion(event,'${t.replace(/\\/g,'\\\\').replace(/'/g,"\\'")}')`) ).join('');
  }
  el.innerHTML = html;
  el.style.display = 'block';
}

function hideFocusSuggestions() {
  const el = document.getElementById('focus-suggestions');
  if (el) el.style.display = 'none';
  _focusSugIndex = -1;
}

function selectFocusSuggestion(e, task) {
  e.preventDefault();
  document.getElementById('focus-task-input').value = task;
  hideFocusSuggestions();
}

function handleFocusKey(e) {
  const el = document.getElementById('focus-suggestions');
  const items = el ? el.querySelectorAll('.hero-sug-item') : [];
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    _focusSugIndex = Math.min(_focusSugIndex + 1, items.length - 1);
    items.forEach((it, i) => it.style.background = i === _focusSugIndex ? 'var(--deep-dim)' : '');
    if (items[_focusSugIndex]) document.getElementById('focus-task-input').value = items[_focusSugIndex].querySelector('span')?.textContent||items[_focusSugIndex].textContent;
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    _focusSugIndex = Math.max(_focusSugIndex - 1, -1);
    items.forEach((it, i) => it.style.background = i === _focusSugIndex ? 'var(--deep-dim)' : '');
    if (_focusSugIndex >= 0 && items[_focusSugIndex]) document.getElementById('focus-task-input').value = items[_focusSugIndex].querySelector('span')?.textContent||items[_focusSugIndex].textContent;
  } else if (e.key === 'Escape') {
    hideFocusSuggestions();
  } else if (e.key === 'Enter') {
    hideFocusSuggestions();
    startPomodoro();
  }
}

// Account-scoped restore is initiated by storage.js only after auth binds the owning room and all
// deferred modules have initialized their Focus completion/HUD hooks.

// ══════════════════════════════════════════════════════
// KEYBOARD POSITION (TASK-101)
// ══════════════════════════════════════════════════════
// Display only. The keyboard goes into the Focus screen when it opens and back to My Day when it closes. It listens to the
// screen's "open" class, so it covers every way in and out (Start, reopen, reload, another device; Hide, Exit, the end of a run)
// without touching any of them. What the screen covers is hidden from the keyboard by the style next to #focus-overlay.
(() => {
  const screen = document.getElementById('focus-overlay');
  if (!screen || typeof MutationObserver !== 'function') return;
  const isOpen = () => screen.classList.contains('open');
  let wasOpen = false, opener = null, itemId = null;
  const shown = el => el.getClientRects().length > 0 && (!el.checkVisibility || el.checkVisibility({ checkOpacity: !isOpen(), checkVisibilityCSS: true })); // a closed panel is only transparent
  const above = () => !!document.querySelector('[class*="overlay"].open, .focus-block-overlay.show, dialog[open]') ||
    ['recovery-overlay', 'signin-overlay', 'partner-view-screen'].some(id => document.getElementById(id)?.getClientRects().length > 0);
  // Nowhere, on a control that is gone, or behind the screen. Anything else (a dialog, a prompt above Focus) keeps the keyboard.
  const adrift = () => {
    const at = document.activeElement;
    return !at || at === document.body || !shown(at) || (isOpen()
      ? !!at.closest('#desktop-layout, .nav') && !at.closest('dialog, #partner-view-screen, #week-share-overlay, .pc-completion-toast')
      : screen.contains(at));
  };
  const enter = () => { if (isOpen() && adrift()) screen.focus({ preventScroll: true }); };
  const leave = () => {
    if (isOpen() || above()) return; // what is above keeps the keyboard; `closing` tries again when it goes
    if (!adrift()) { if (document.activeElement.closest('#desktop-layout, .nav')) closing.disconnect(); return; }
    const row = itemId && document.querySelector(`[data-plan-item-id="${CSS.escape(itemId)}"]`);
    // A control in a closed section has a size but cannot take the keyboard, so the first one that really takes it counts.
    // Not "Start" of the next task: a second Enter after Exit would start a run. The My Day tab is safe to press.
    const target = [...(isFocusSessionRunning() ? document.querySelectorAll('#household-timer button, #today-action-primary') : []),
      opener, ...(row ? row.querySelectorAll('.btn.primary, summary') : []),
      ...['.nav-btn.active', '.nav-btn, #desktop-layout button'].flatMap(choice => [...document.querySelectorAll(choice)])].find(el => {
      if (!el?.isConnected || !shown(el)) return false;
      el.focus({ preventScroll: true });
      return document.activeElement === el;
    });
    if (!target) return;
    closing.disconnect();
    if (target.matches(':focus-visible')) target.scrollIntoView({ block: 'nearest' }); // never after a tap or a click
  };
  // A dialog or panel that was above Focus when it closed: some fade out, so look again a moment later too.
  const closing = new MutationObserver(() => { for (const wait of [50, 400]) setTimeout(leave, wait); });
  const follow = () => {
    if (isOpen() === wasOpen) return;
    wasOpen = isOpen();
    closing.disconnect();
    if (!wasOpen) {
      screen.removeAttribute('role');
      // My Day draws itself again as the end of a run is saved, which can take the control away once more.
      // The first try waits a few frames: a control that fades in is not there yet when the class changes.
      for (const wait of [50, 300, 1000]) setTimeout(leave, wait);
      if (above()) closing.observe(document.body, { subtree: true, childList: true, attributeFilter: ['class', 'open', 'hidden', 'style'] });
      return;
    }
    screen.setAttribute('role', 'dialog');
    opener = document.activeElement === document.body ? null : document.activeElement;
    itemId = opener?.closest('[data-plan-item-id]')?.dataset.planItemId || activeFocusPlanItemId || null;
    enter();
  };
  new MutationObserver(follow).observe(screen, { attributeFilter: ['class'] });
  // Start and Skip break go away when they are pressed.
  new MutationObserver(enter).observe(document.getElementById('focus-start-btn'), { attributeFilter: ['style'] });
  follow();
})();
