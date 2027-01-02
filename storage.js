/* global trackingStartedAt, invalidateTimerRecovery, crypto */
// ══════════════════════════════════════════════════════
// storage.js — persistence, Firebase sync, and data queries
//
// Depends on globals defined in index.html:
//   entries, settings, reviews, weeklyReviews, focusRedemptions, intention,
//   dailyCommitment, snoozesUsedToday, running, timerStartedAt,
//   totalSecs, remaining, lastTaskForRepeat, currentTaskPlanItemId,
//   fbApp, fbDb, fbRoomRef, roomCode, timerOwnerDeviceId,
//   ticker, taskStartTime, currentTask, breakActive, breakEndsAt,
//   breakTicker, breakStartTs,
//   renderToday(), renderWeek(), showToast(), showHeroState(), updateRing(),
//   updateLiveCost(), doPing(), _updateBreakDisplay(), endBreak(), _dateKeyPlusDays()
// ══════════════════════════════════════════════════════

// ── App config ──
const firebaseConfig = {
  apiKey: "AIzaSyDQeoZ1o1uz7adi1fLQiC6VKFCJ-6q8kgA",
  authDomain: "time-audit-3c3da.firebaseapp.com",
  databaseURL: "https://time-audit-3c3da-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "time-audit-3c3da"
};
const GOOGLE_CLIENT_ID = '548433155531-r93hucpo6pa8darnjm5tioj1rgg4vn6s.apps.googleusercontent.com';

let syncedDeviceId = localStorage.getItem('ta3-device-id') || ('device_' + Math.random().toString(36).slice(2,8));
localStorage.setItem('ta3-device-id', syncedDeviceId);
let connectedDevices = {};
let _lastTimerSyncDetail = null;
let _syncDetailAgeTicker = null;
let _syncReconcileTicker = null;
let _syncReconcileInFlight = false;
const pendingPlanRemoteByDate = new Map();
// Fenced Brain Dump items (plan-item-origin.js) that arrived before the modules that fold them in had loaded.
const pendingFenceRemoteByDate = new Map();
// TASK-107: which plan sources have answered for the room that is joined now; null without a running sync.
let _planningSync = null;
const PLANNING_HISTORY_KEY = 'ta3-planning-history'; // ":<room>": this device has held all plans of that account once
const TIMER_SYNC_STAMP_KEY = 'ta3-timer-updated-at';
const AWAY_SYNC_STAMP_KEY = 'ta3-away-updated-at';
const TIMER_STORAGE_KEY = 'ta3-timer';
const AWAY_STORAGE_KEY = 'ta3-away-state';
const BREAK_STORAGE_KEY = 'ta3-break-state';
const SYNC_EVENT_LOG_KEY = 'ta3-sync-event-log';
const SYNC_EVENT_LOG_LIMIT = 6;
const SYNC_RECONCILE_MS = 2 * 60 * 1000;
let _syncEventLog = loadSyncEventLog();

// Durability V1 — a tiny read-only accessor exposed for coarse-life-evidence-sync.js (an ES
// module, so it cannot see this classic script's top-level `let fbRoomRef`). Mirrors the
// existing globalThis-bridge pattern this app already uses in the other direction (a module
// exposing itself via `globalThis.PlanTomorrowModel` for this classic script to read).
globalThis.getChronaSenseRoomRef = () => fbRoomRef;
// The joined room's identity (`uid_<uid>`), or '' when none is joined. The Personal Day Boundary cache
// is stored per room, so its modules need to know WHOSE cache is active — independent of whether the
// room's ref is reachable. May throw while this script is still parsing; callers guard it.
globalThis.getChronaSenseRoomCode = () => roomCode;

// ── Account-scoped local state (Remaining Remote Cross-Account Isolation V1;
//    focusRedemptions added in Focus Redemption Account Isolation V1;
//    reviews / weeklyReviews added in Device-Local Account Isolation V1) ──
// `entries`, `settings` (templates and the timezone pin included), the legacy `plans` and
// `focusRedemptions` are local copies of ONE account's rooms/<room>/{entries,settings,templates,
// plans,focusRedemptions}. They used to live in one unowned slot per device, so a direct A -> B
// switch pushed A's entries, settings, plan tasks and focus redemptions into B's room. Like the
// Personal Day / operational-plan / commitments caches, they are now stored per room —
// `ta3-entries:uid_A` — with the owner taken from this file's roomCode (the source
// appRoomOwner() reads), never a second identity system. The metadata that decides whether
// local entries are pushed (`ta3-lv` local version, `ta3-last-sync`) is scoped with them, so
// A's markers can neither cause nor suppress a push for B.
//
// With no room joined there is NO active slot: memory holds an empty/default state and
// nothing is persisted for these stores. The pre-scoping keys (`ta3-entries`, `ta3-settings`,
// `ta3-plans`, `ta3-tz`, `ta3-lv`, `ta3-last-sync`, `ta3-focus-redemptions`, `ta3-reviews`,
// `ta3-weekly-reviews`, no suffix) carry no owner and are quarantined: never read, merged, pushed,
// rewritten or deleted. What an account already holds in its own room hydrates back into its
// scoped slot through the normal listeners.
//
// Daily reviews and weekly reviews used to be one unowned map each, merged with whatever room was
// joined: after a direct A -> B switch B saw A's reflections, and B's own save of the same date /
// week spread A's fields into rooms/<B>/reviews (reproduced in Device-Local Account Isolation V1).
// They are now bound here with the other per-room stores. The device-local Learning Plan,
// Capability/Career and Daily Routine stores (ES modules) scope themselves through appRoomOwner();
// rebindAccountLocalState() tells their UIs to drop the previous account's in-memory state.
let _localStateOwner = null;  // the room whose entries/settings/plans are in memory, or null
let _settingsDefaults = null; // pristine settings, captured at first load() — the base for every bind
let _fbRoomRefRoom = '';      // the room fbRoomRef points at
let _syncGeneration = 0;      // bumped on every bind/startSync; older listeners and callbacks go inert
let _timerStateOwner = null;  // account whose ordinary/Focus timer is currently attached to the runtime
let _restoredTimerSync = null; // first ordinary restore publication must not replace a newer server decision
let _awayStateOwner = null;   // account whose Away state is currently attached to the runtime
let _breakStateOwner = null;  // account whose Break is attached; it must always match the Timer owner
let _breakStartedBy = null;   // device allowed to auto-complete/log the attached Break

/** The storage slot for one room's copy of `base`, or null when no room owns local state. */
function accountLocalKey(base, room = _localStateOwner) {
  return room ? `${base}:${room}` : null;
}

/** Writes the active account's slot. Refused (false) when no account owns local state. */
function setAccountLocal(base, value) {
  const key = _localStateOwner && _localStateOwner === roomCode ? accountLocalKey(base) : null;
  if (!key || typeof accountingBootstrapCacheHeld === 'function' && accountingBootstrapCacheHeld(base, _localStateOwner)) return false;
  localStorage.setItem(key, value);
  return true;
}

/** Keeps a local copy of what the server just sent. When that is not possible (this device's storage is full) the values still
 *  count: they are in memory, and the server sends them again at the next start. So this never throws (TASK-107). */
function keepRemoteCopy(base, value) {
  try { return setAccountLocal(base, value); }
  catch (error) { console.warn(`Received, but not saved on this device: ${base}`, error); return false; }
}

/** Removes only the active account's scoped slot. Unowned pre-scoping keys remain quarantined. */
function removeAccountLocal(base) {
  const key = _localStateOwner && _localStateOwner === roomCode ? accountLocalKey(base) : null;
  if (!key || typeof accountingBootstrapCacheHeld === 'function' && accountingBootstrapCacheHeld(base, _localStateOwner)) return false;
  localStorage.removeItem(key);
  return true;
}

function timerStateOwnerRoom() { return _timerStateOwner; }
function awayStateOwnerRoom() { return _awayStateOwner; }
function breakStateOwnerRoom() { return _breakStateOwner; }
function claimTimerStateOwnership(room = _localStateOwner) {
  if (!room || room !== _localStateOwner || room !== roomCode) return false;
  _timerStateOwner = room;
  return true;
}
function claimAwayStateOwnership(room = _localStateOwner) {
  if (!room || room !== _localStateOwner || room !== roomCode) return false;
  _awayStateOwner = room;
  return true;
}
function claimBreakStateOwnership(room = _timerStateOwner, startedBy = syncedDeviceId) {
  if (!room || room !== _timerStateOwner || room !== _localStateOwner || room !== roomCode) return false;
  _breakStateOwner = room;
  _breakStartedBy = startedBy || null;
  return true;
}
function timerStateOwnedByCurrentAccount() {
  return !!_timerStateOwner && _timerStateOwner === _localStateOwner && _timerStateOwner === roomCode;
}
function awayStateOwnedByCurrentAccount() {
  return !!_awayStateOwner && _awayStateOwner === _localStateOwner && _awayStateOwner === roomCode;
}
function breakStateOwnedByCurrentAccount() {
  return !!_breakStateOwner
    && _breakStateOwner === _timerStateOwner
    && _breakStateOwner === _localStateOwner
    && _breakStateOwner === roomCode;
}
function releaseTimerStateOwnership(room = _timerStateOwner) {
  if (_timerStateOwner === room) _timerStateOwner = null;
}
function releaseAwayStateOwnership(room = _awayStateOwner) {
  if (_awayStateOwner === room) _awayStateOwner = null;
}
function releaseBreakStateOwnership(room = _breakStateOwner) {
  if (_breakStateOwner !== room) return;
  _breakStateOwner = null;
  _breakStartedBy = null;
}

function showBreakRuntime(statusText) {
  if (typeof _updateBreakDisplay === 'function') _updateBreakDisplay();
  const row = document.getElementById('break-active-row');
  if (row) row.classList.add('show');
  const active = document.getElementById('hero-active');
  if (active) active.style.display = 'none';
  const breakBtn = document.getElementById('break-btn');
  if (breakBtn) breakBtn.style.display = 'none';
  const switchBtn = document.getElementById('switch-btn');
  if (switchBtn) switchBtn.style.display = 'none';
  const mainBtn = document.getElementById('main-btn');
  if (mainBtn) { mainBtn.textContent = 'On Break'; mainBtn.disabled = true; }
  const status = document.getElementById('timer-status');
  if (status && statusText) status.textContent = statusText;
}

function startBreakRuntimeTicker(ownerRoom) {
  clearInterval(breakTicker);
  breakTicker = setInterval(() => {
    if (!breakStateOwnedByCurrentAccount() || _breakStateOwner !== ownerRoom) {
      clearInterval(breakTicker);
      breakTicker = null;
      return;
    }
    if (typeof _updateBreakDisplay === 'function') _updateBreakDisplay();
    if (Date.now() < breakEndsAt) return;
    if (_breakStartedBy === syncedDeviceId && typeof endBreak === 'function') endBreak(ownerRoom);
    else { clearInterval(breakTicker); breakTicker = null; }
  }, 1000);
}

function clearBreakRuntime(ownerRoom = _breakStateOwner, { removeScoped = false, release = true } = {}) {
  if (_breakStateOwner && ownerRoom !== _breakStateOwner) return false;
  const hadBreak = breakActive || !!_breakStateOwner;
  clearInterval(breakTicker);
  breakTicker = null;
  breakActive = false;
  breakEndsAt = null;
  breakStartTs = null;
  const row = document.getElementById('break-active-row');
  if (row) row.classList.remove('show');
  const active = document.getElementById('hero-active');
  if (active) active.style.display = 'block';
  const mainBtn = document.getElementById('main-btn');
  if (mainBtn) mainBtn.disabled = false;
  if (removeScoped && ownerRoom && ownerRoom === roomCode && ownerRoom === _localStateOwner) {
    removeAccountLocal(BREAK_STORAGE_KEY);
  }
  if (release) releaseBreakStateOwnership(ownerRoom);
  return hadBreak;
}

/** fbRoomRef, but only while it points at the joined room AND the local state in memory is
 *  that room's. Every push of entries/settings/templates/plans goes through this. A Firebase
 *  Reference's own `key` is its room, so a ref re-pointed elsewhere is refused too. */
function ownedRoomRef() {
  const room = roomCode;
  if (!fbRoomRef || !room || _fbRoomRefRoom !== room || _localStateOwner !== room) return null;
  if (fbRoomRef.key != null && fbRoomRef.key !== room) return null;
  return fbRoomRef;
}

globalThis.getTaskCompletionAppContext = () => {
  const user = currentUser, ref = ownedRoomRef();
  const projectId = fbApp?.options?.projectId;
  if (!user?.uid || roomCode !== `uid_${user.uid}` || !ref) return null;
  return { uid: user.uid, roomRef: ref, timezone: settings.timezone,
    endpoint: projectId ? `https://asia-southeast1-${projectId}.cloudfunctions.net/chronasenseCompletionApi` : null,
    getIdToken: typeof user.getIdToken === 'function' ? () => user.getIdToken() : null };
};

/** Detaches the previous account's active state without stopping/logging it. Its scoped local record and
 *  Firebase room remain authoritative, so returning to that account restores/reconciles the same state. */
function detachTimerAwayRuntime(previousOwner) {
  if (!previousOwner) return;
  if (typeof invalidateTimerRecovery === 'function') invalidateTimerRecovery();
  _restoredTimerSync = null;
  if (typeof detachFocusSessionForAccountSwitch === 'function') detachFocusSessionForAccountSwitch(previousOwner);
  clearInterval(ticker); ticker = null;
  clearInterval(awayElapsedTicker); awayElapsedTicker = null;
  clearBreakRuntime(_breakStateOwner || previousOwner, { release: true });
  if (typeof _stopHeartbeatForAccount === 'function') _stopHeartbeatForAccount(previousOwner);
  if (typeof cancelNativePing === 'function') cancelNativePing();
  running = false;
  timerStartedAt = null;
  taskStartTime = null;
  trackingStartedAt = null;
  blockStartTime = null;
  timerOwnerDeviceId = null;
  syncedFocusTimer = null;
  currentTask = '';
  currentTaskPlanItemId = null;
  totalSecs = settings.intervalMin * 60;
  remaining = totalSecs;
  awayActive = false;
  awayStartTime = null;
  awayLabel = 'Away';
  _timerStateOwner = null;
  _awayStateOwner = null;
  fbTimerReceived = false;
  const mainBtn = document.getElementById('main-btn');
  if (mainBtn) { mainBtn.textContent = 'Start'; mainBtn.disabled = false; }
  const switchBtn = document.getElementById('switch-btn');
  if (switchBtn) switchBtn.style.display = 'none';
  const breakBtn = document.getElementById('break-btn');
  if (breakBtn) breakBtn.style.display = 'none';
  const status = document.getElementById('timer-status');
  if (status) status.textContent = 'Ready';
  const awayBtn = document.getElementById('away-btn');
  if (awayBtn) {
    awayBtn.textContent = '⊙ Away';
    awayBtn.style.borderColor = 'var(--away)';
    awayBtn.style.color = 'var(--away)';
  }
  if (typeof updateTimerTaskLabel === 'function') updateTimerTaskLabel();
  if (typeof showHeroState === 'function') showHeroState('idle');
  if (typeof updateRing === 'function') updateRing();
  // TASK-014: the previous account's activity must leave the Windows HUD at once (read-only re-projection).
  if (typeof refreshHudTracking === 'function') refreshHudTracking();
}

function restoreTimerAwayState(room) {
  if (!room || room !== _localStateOwner || room !== roomCode) return false;
  let restored = false;
  try {
    const saved = JSON.parse(localStorage.getItem(accountLocalKey(TIMER_STORAGE_KEY, room)) || 'null');
    if (saved && saved.running && Number.isFinite(saved.timerStartedAt) && saved.timerStartedAt > 0
      && Number.isFinite(saved.totalSecs) && saved.totalSecs > 0) {
      const elapsed = Math.floor((Date.now() - saved.timerStartedAt) / 1000);
      _timerStateOwner = room;
      timerStartedAt = saved.timerStartedAt;
      totalSecs = saved.totalSecs;
      remaining = Math.max(0, totalSecs - elapsed);
      running = true;
      lastTaskForRepeat = saved.lastTask || '';
      currentTask = saved.currentTask || saved.lastTask || '';
      taskStartTime = saved.taskStartTime || saved.timerStartedAt;
      trackingStartedAt = saved.trackingStartedAt || null;
      blockStartTime = saved.blockStartTime || saved.timerStartedAt;
      if (saved.timerUpdatedAt) rememberTimerSyncStamp(saved.timerUpdatedAt);
      _restoredTimerSync = { ownerRoom: room, baseline: saved.timerUpdatedAt || saved.timerStartedAt,
        sessionStart: trackingStartedAt || taskStartTime, inFlight: false };
      timerOwnerDeviceId = saved.ownerDeviceId || null;
      currentTaskPlanItemId = typeof saved.planItemId === 'string' && saved.planItemId ? saved.planItemId : null;
      const mainBtn = document.getElementById('main-btn');
      if (mainBtn) mainBtn.textContent = 'Break';
      const status = document.getElementById('timer-status');
      if (status) status.textContent = `Pinging every ${settings.intervalMin} min (restored)`;
      const taskName = document.getElementById('hero-task-name');
      if (taskName) taskName.textContent = currentTask;
      if (typeof showHeroState === 'function') showHeroState('active');
      if (typeof updateTimerTaskLabel === 'function') updateTimerTaskLabel();
      clearInterval(ticker);
      ticker = setInterval(() => {
        if (!timerStateOwnedByCurrentAccount() || window._timerRecoveryState) return;
        remaining = Math.max(0, totalSecs - Math.floor((Date.now() - timerStartedAt) / 1000));
        remaining <= 0 ? doPing() : updateRing();
      }, 1000);
      restored = true;
    }
  } catch {}
  try {
    const savedBreak = JSON.parse(localStorage.getItem(accountLocalKey(BREAK_STORAGE_KEY, room)) || 'null');
    if (savedBreak && savedBreak.active && savedBreak.startedAt && savedBreak.endsAt) {
      _timerStateOwner = room;
      timerOwnerDeviceId = savedBreak.timerOwnerDeviceId || savedBreak.startedBy || null;
      currentTask = savedBreak.currentTask || savedBreak.lastTask || '';
      lastTaskForRepeat = savedBreak.lastTask || savedBreak.currentTask || '';
      currentTaskPlanItemId = savedBreak.planItemId || null;
      totalSecs = savedBreak.totalSecs || settings.intervalMin * 60;
      remaining = savedBreak.remaining == null ? totalSecs : savedBreak.remaining;
      running = false;
      breakStartTs = savedBreak.startedAt;
      breakEndsAt = savedBreak.endsAt;
      breakActive = true;
      if (claimBreakStateOwnership(room, savedBreak.startedBy)) {
        showBreakRuntime(`${savedBreak.durationMin || '?'}-min break · restored`);
        startBreakRuntimeTicker(room);
        restored = true;
      }
    }
  } catch {}
  try {
    const savedAway = JSON.parse(localStorage.getItem(accountLocalKey(AWAY_STORAGE_KEY, room)) || 'null');
    if (!running && !breakActive && savedAway && savedAway.active && savedAway.startedAt && savedAway.label) {
      _awayStateOwner = room;
      awayActive = true;
      awayStartTime = savedAway.startedAt;
      awayLabel = savedAway.label;
      if (savedAway.updatedAt) rememberAwaySyncStamp(savedAway.updatedAt);
      if (typeof showHeroState === 'function') showHeroState('away');
      const label = document.getElementById('hero-away-label');
      if (label) label.textContent = awayLabel;
      const status = document.getElementById('timer-status');
      if (status) status.textContent = `Away · ${awayLabel}`;
      const renderElapsed = () => {
        if (!awayStateOwnedByCurrentAccount()) return;
        const seconds = Math.floor((Date.now() - awayStartTime) / 1000);
        const el = document.getElementById('hero-away-elapsed');
        if (el) el.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      };
      renderElapsed();
      awayElapsedTicker = setInterval(renderElapsed, 1000);
      restored = true;
    }
  } catch {}
  if (typeof restoreHeartbeatRecoveryForAccount === 'function') restoreHeartbeatRecoveryForAccount();
  if (running && !window._timerRecoveryState && typeof _startHeartbeat === 'function') _startHeartbeat();
  const restoreBoundFocus = () => {
    if (room === roomCode && room === _localStateOwner && typeof restoreFocusSession === 'function') {
      restoreFocusSession();
    }
  };
  if (document.readyState === 'complete') restoreBoundFocus();
  else window.addEventListener('load', restoreBoundFocus, { once: true });
  return restored;
}

/** Loads `room`'s entries, settings, legacy plans and focus redemptions into memory (room null ->
 *  empty/default, nothing persisted) and drops every in-memory cache that belongs to the
 *  previous owner. */
function bindAccountLocalState(room) {
  if (typeof detachOrdinaryProvisional === 'function') detachOrdinaryProvisional();
  if (typeof invalidateTimerRecovery === 'function') invalidateTimerRecovery();
  const previousOwner = _localStateOwner;
  if (previousOwner && previousOwner !== (room || null)) detachTimerAwayRuntime(previousOwner);
  _localStateOwner = room || null;
  _syncGeneration++;
  window._accountingLegacyLoadError = null;
  window._accountingSourcesSeen = new Set();
  if (typeof _accountingRawTimer !== 'undefined') {
    _accountingRawTimer = null; _accountingRawEntries = {}; _accountingRawAway = null; _accountingRawBreak = null;
    if (room) _accountingAppliedGenerations.delete(room);
  }
  const read = base => {
    const key = accountLocalKey(base);
    return key ? localStorage.getItem(key) : null;
  };
  try {
    const raw = JSON.parse(read('ta3-entries') || '[]');
    if (!raw || typeof raw !== 'object') throw Error('Unreadable entry cache');
    entries = Array.isArray(raw) ? raw : Object.values(raw);
    if (entries.some(entry => !entry || entry.id == null)) throw Error('Unreadable entry cache');
  } catch(e) { entries = []; window._accountingLegacyLoadError = 'entries-cache-unreadable'; }
  // Historical records retain their exact fields. Repair is an explicit staged command.
  // Always sort by actual start time, newest first
  entries.sort((a, b) => (b.tsStart || b.ts) - (a.tsStart || a.ts));
  // Validate schema — warns to console for any malformed entries without crashing
  entries.forEach(e => { if (!e.missed && !e.deleted) validateEntry(e); });
  settings = JSON.parse(JSON.stringify(_settingsDefaults));
  try { const s = JSON.parse(read('ta3-settings')); if(s) settings={...settings,...settingsFromWire(s),...(s._joined&&{_joined:true}),...(s._pressed&&{_pressed:s._pressed})}; } catch(e){}
  _settingsHeard = Number(settings._savedAt || 0);
  clearTimeout(_settingsRetry); _settingsRetry = null; _settingsRetryMs = 30000; _settingsSending = null; // those were for the account before
  ensureTemplateSyncStamp();
  _templatesKnown = _templatesKnownBy[room || ''] ||= { upTo: templateSyncStamp(settings), also: new Set() };
  // Dedicated timezone key wins over everything (Firebase can't overwrite it)
  const savedTz = read('ta3-tz');
  if (savedTz) {
    settings.timezone = savedTz;
  } else {
    // First load with new system — auto-detect from browser and lock it in
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    settings.timezone = browserTz;
    if (_localStateOwner) localStorage.setItem(accountLocalKey('ta3-tz'), browserTz);
  }
  if (!settings.presets?.length) settings.presets = DEFAULT_PRESETS.map(preset => ({ ...preset })); // a copy: edits must not change the defaults
  try { plans = JSON.parse(read('ta3-plans') || '{}'); } catch { plans={}; }
  if (!plans || typeof plans !== 'object' || Array.isArray(plans)) plans = {};
  try {
    const raw = JSON.parse(read('ta3-focus-redemptions') || '[]');
    if (!Array.isArray(raw)) throw Error('Unreadable redemption cache');
    focusRedemptions = raw;
  } catch { focusRedemptions = []; window._accountingLegacyLoadError = 'redemption-cache-unreadable'; }
  for (const base of [TIMER_STORAGE_KEY, AWAY_STORAGE_KEY, BREAK_STORAGE_KEY]) {
    try {
      const raw = read(base), value = raw == null ? null : JSON.parse(raw);
      if (raw != null && (!value || typeof value !== 'object' || Array.isArray(value))) throw Error('Unreadable timer cache');
    }
    catch { window._accountingLegacyLoadError = 'timer-cache-unreadable'; }
  }
  const heartbeat = read('ta3-heartbeat-ts');
  if (heartbeat != null && (!Number.isSafeInteger(Number(heartbeat)) || Number(heartbeat) <= 0)) window._accountingLegacyLoadError = 'heartbeat-cache-unreadable';
  const readMap = base => { try { const raw = JSON.parse(read(base) || '{}'); return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}; } catch { return {}; } };
  reviews = readMap('ta3-reviews');
  weeklyReviews = readMap('ta3-weekly-reviews');
  // Previous owner's in-memory caches: a deferred remote plan candidate, and an undo snapshot
  // that would otherwise restore/tombstone that account's entries into this one.
  pendingPlanRemoteByDate.clear();
  pendingFenceRemoteByDate.clear();
  if (typeof lastUndoAction !== 'undefined') lastUndoAction = null;
  // An acknowledged Undo record is per account: the status shows only the bound account's own.
  if (typeof globalThis.renderTimeAckStatus === 'function') globalThis.renderTimeAckStatus();
  let unified = false;
  if (room && typeof restoreUnifiedAccounting === 'function') {
    try { unified = restoreUnifiedAccounting(); }
    catch (error) { console.warn('[accounting] retained unreadable account state', error.message); }
  }
  if (!unified && !window._accountingLegacyLoadError) restoreTimerAwayState(_localStateOwner);
  else if (unified) {
    restoreHeartbeatRecoveryForAccount();
    if (running && !window._timerRecoveryState && !accountingPendingStop()) _startHeartbeat();
    const restoreBoundFocus = () => {
      if (room === roomCode && room === _localStateOwner && typeof restoreFocusSession === 'function') restoreFocusSession();
    };
    if (document.readyState === 'complete') restoreBoundFocus();
    else window.addEventListener('load', restoreBoundFocus, { once: true });
  }
}

/** A live account change (sign-in as another account, sign-out): rebind, then recompute
 *  everything on screen that derives from the per-account stores. */
function rebindAccountLocalState() {
  hideSettingsNotice(); // it speaks of the account before
  bindAccountLocalState(roomCode || null);
  if (typeof dropOtherAccountToast === 'function') dropOtherAccountToast();
  // The Review modal was filled/rendered from the previous account: it closes and is emptied, so neither
  // a save nor its hidden analysis DOM can carry that account's review, entries or plans into this one.
  if (typeof resetReviewModalForAccount === 'function') resetReviewModalForAccount();
  globalThis.resetIntelligenceForAccount?.();
  globalThis.resetTaskCompletionsForAccount?.();
  globalThis.PlanAuthority?.invalidate();
  if (typeof syncCommitmentFromPlan === 'function') syncCommitmentFromPlan();
  if (typeof _todayRenderKey !== 'undefined') _todayRenderKey = '__FORCE__';
  const intervalInput = document.getElementById('interval-input');
  if (intervalInput) intervalInput.value = settings.intervalMin;
  if (!running) { totalSecs = settings.intervalMin * 60; remaining = totalSecs; }
  // The device-local module stores (Learning Plans, Capability/Career, Daily Routines) drop the previous
  // account's in-memory state and editors, and Reflect's weekly forms and the Life view re-render from the
  // new owner. This covers the five account-scoped stores' own UI (and the Review modal above) only — it is
  // NOT an app-wide DOM guarantee: e.g. the Life view still renders the device-global Life Ledger.
  [globalThis.HouseholdMyDay?.refresh, renderToday, typeof renderWeek === 'function' && document.getElementById('view-week')?.classList.contains('active') && renderWeek,
   typeof renderSettings === 'function' && renderSettings, globalThis.refreshTomorrowView,
   globalThis.resetLearningPlansForAccount, globalThis.LearningFinish?.reset, globalThis.resetCapabilityCareerForAccount, globalThis.resetDailyRoutinesForAccount,
   typeof renderReflectView === 'function' && renderReflectView, globalThis.renderLifeView]
    .forEach(fn => { if (typeof fn === 'function') { try { fn(); } catch (err) { console.warn('Account rebind render failed', err); } } });
}

// ── Shared constants ──
const DAY = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

// Time constants
const SEAM_TOLERANCE_MS  = 2 * 60 * 1000;  // max gap between same-activity blocks to extend rather than create new
const MAX_GAP_MS         = 5 * 60 * 1000;  // max gap between consecutive same-activity blocks to merge for display
const MIN_GAP_MIN        = 5;               // minimum untracked gap (minutes) before showing a gap block
const NUDGE_MAX_AGE_MS   = 30 * 1000;      // ignore incoming nudges older than this

// Goal constants
const WORK_DAYS_PER_WEEK = 5;              // divisor for converting settings.deepGoal (weekly hrs) to daily hrs

const AWAY_BUCKETS = {
  'Sleep':      'recovery',   // Maintenance
  'Eat':        'recovery',   // Maintenance
  'Lunch':      'recovery',   // Maintenance
  'Dinner':     'recovery',   // Maintenance
  'Breakfast':  'recovery',   // Maintenance
  'Rest':       'recovery',   // Maintenance
  'Nap':        'recovery',   // Maintenance
  'Grooming':   'recovery',   // Maintenance
  'Shower':     'recovery',   // Maintenance
  'Cooking':    'recovery',   // Maintenance
  'Walk':       'exercise',
  'Exercise':   'exercise',
  'Gym':        'exercise',
  'Run':        'exercise',
  'Yoga':       'exercise',
  'Commute':    'errands',
  'Shopping':   'errands',
  'Errand':     'errands',
  'Appointment':'errands',
  'Personal':   'social',
  'Family':     'social',
  'Friends':    'social',
};

const DEFAULT_PRESETS = [
  {label:'Email / Slack',energy:'shallow'},
  {label:'Deep work',energy:'deep'},
  {label:'Meeting',energy:'shallow'},
  {label:'Job shift',energy:'nine5'},
  {label:'Social media',energy:'waste'},
  {label:'Lunch',energy:'recovery'},
  {label:'Content creation',energy:'deep'},
  {label:'Exercise',energy:'exercise'},
];

// ══════════════════════════════════════════════════════
// BUCKET CLASSIFICATION
// ══════════════════════════════════════════════════════
/** @param {{energy:string, activity:string}} entry @returns {string|null} bucket category string */
/** @param {{energy:string,activity:string}} entry @returns {string|null} */
function getBucket(entry) {
  if (!entry) return null;
  switch (entry.energy) {
    case 'nine5':    return 'nine5';
    case 'deep':     return 'deep_work';
    case 'shallow':  return 'shallow_work';
    case 'errands':  return 'errands';
    case 'learning': return 'learning';
    case 'exercise': return 'exercise';
    case 'social':   return 'social';
    case 'recovery': return 'recovery';
    case 'waste':    return 'waste';
    // Legacy fallbacks
    case 'admin':       return 'nine5';
    case 'distraction': return 'waste';
    case 'break':       return 'recovery';
    case 'away':        return AWAY_BUCKETS[entry.activity] || 'recovery';
    default: return null;
  }
}

// ══════════════════════════════════════════════════════
// DATE & QUERY UTILS
// ══════════════════════════════════════════════════════
/** @param {Date} d @returns {string} YYYY-MM-DD in user timezone */
function toDateKey(d) {
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  return new Intl.DateTimeFormat('en-CA', {timeZone: tz}).format(d);
}

// ── Timezone-aware display/parse helpers ──────────────────────────────────
// All functions read settings.timezone (set once, syncs to all devices).
// Never use Date.getHours() / .getDay() / .getMonth() directly — those
// return device-local values and break multi-device, multi-timezone setups.

// Perf (owner scale): building an Intl.DateTimeFormat costs far more than formatting with one, and summary views
// call these helpers for every entry. Formatters are cached per (timezone, options), like getDateInTZ below;
// output is unchanged.
const _tzFmtCache = new Map();
function _tzFmt(locale, tz, options) {
  const key = `${locale}|${tz}|${JSON.stringify(options)}`;
  let fmt = _tzFmtCache.get(key);
  if (!fmt) { fmt = new Intl.DateTimeFormat(locale, { timeZone: tz, ...options }); _tzFmtCache.set(key, fmt); }
  return fmt;
}

/** @param {number} ts UTC ms @returns {string} "9:30 AM" in user timezone */
function tzTime(ts) {
  // "9:30 AM" in user's timezone, for display
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  return _tzFmt('en-US', tz, { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(ts));
}

function tzHHMM(ts) {
  // "HH:MM" (24-hour) for <input type="time"> prefill
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const parts = _tzFmt('en-US', tz, { hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ts));
  const h = (parts.find(p => p.type === 'hour')?.value || '00').replace(/^24$/, '00');
  const m =  parts.find(p => p.type === 'minute')?.value || '00';
  return `${h.padStart(2,'0')}:${m.padStart(2,'0')}`;
}

function tzHour(ts) {
  // Hour 0–23 in user's timezone
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const parts = _tzFmt('en-US', tz, { hour: 'numeric', hour12: false }).formatToParts(new Date(ts));
  return parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10) % 24;
}

function tzDow(ts) {
  // Day-of-week 0=Sun…6=Sat in user's timezone
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  return DAYS.indexOf(
    _tzFmt('en-US', tz, { weekday: 'short' }).format(new Date(ts))
  );
}

/** @param {string} dateKey YYYY-MM-DD @param {string} hhmm "HH:MM" wall-clock @returns {number} UTC ms */
function tzParseTime(dateKey, hhmm) {
  // Convert a wall-clock "HH:MM" time on dateKey (YYYY-MM-DD, in user's timezone)
  // to a UTC timestamp. Iterates to self-correct for timezone offset.
  const [h, m] = hhmm.split(':').map(Number);
  const [y, mo, d] = dateKey.split('-').map(Number);
  let ts = Date.UTC(y, mo - 1, d, h, m, 0); // start with naive UTC guess
  for (let i = 0; i < 3; i++) {
    const [ah, am] = tzHHMM(ts).split(':').map(Number);
    const diff = ((h * 60 + m) - (ah * 60 + am)) * 60000;
    ts += diff;
    if (diff === 0) break;
  }
  // For UTC+ timezones the naive guess can converge to the right wall-clock time
  // but on the wrong calendar date (one day ahead). Detect and correct.
  const landed = getDateInTZ(ts);
  if (landed !== dateKey) {
    ts += (landed < dateKey ? 1 : -1) * 24 * 60 * 60 * 1000;
  }
  return ts;
}

const _dateInTZFmtCache = new Map();
/** @param {number} ts UTC ms @param {string} [tz] @returns {string} YYYY-MM-DD */
function getDateInTZ(ts, tz) {
  // Canonical "what calendar date is this UTC timestamp on?" in the user's timezone.
  // Always derive from the UTC timestamp — never trust the stored e.date field, which
  // may have been written with a different (or absent) timezone setting.
  tz = tz || settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  let fmt = _dateInTZFmtCache.get(tz);
  if (!fmt) { fmt = new Intl.DateTimeFormat('en-CA', {timeZone: tz}); _dateInTZFmtCache.set(tz, fmt); }
  return fmt.format(new Date(ts));
}

/** @returns {Array} entries for today in user timezone, newest first */
function getTodayEntries() {
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const todayKey = getDateInTZ(Date.now(), tz);
  return entries.filter(e => {
    if (e.deleted) return false;
    // Derive the entry's date from its UTC timestamp, not the stored e.date field.
    // e.tsStart is when the block began; e.ts is when it ended. Use start if available.
    return getDateInTZ(e.tsStart || e.ts, tz) === todayKey;
  });
}

/** @param {string} dateKey YYYY-MM-DD @param {{sourceTimezone?: string}} [options] @returns {Array} */
function getEntriesForDate(dateKey, { sourceTimezone } = {}) {
  const tz = sourceTimezone ?? (settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone);
  return entries.filter(e => {
    if (e.deleted) return false;
    return getDateInTZ(e.tsStart || e.ts, tz) === dateKey;
  });
}

function getWeekEntries(offset=0) {
  const days = getWeekDays(offset);
  const keys = new Set(days.map(d => d.key));
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  return entries.filter(e => {
    if (e.deleted) return false;
    return keys.has(getDateInTZ(e.tsStart || e.ts, tz));
  });
}

function getWeekDays(offset=0) {
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const todayKey = toDateKey(new Date());
  const [ty, tm, td] = todayKey.split('-').map(Number);
  const dow = tzDow(Date.now()); // day-of-week in user's timezone
  const mondayDiff = (dow === 0 ? -6 : 1 - dow) + offset * 7;
  const days = [];
  for (let i = 0; i < 7; i++) {
    // Use noon UTC so the date survives any DST boundary or large TZ offset
    const dt = new Date(Date.UTC(ty, tm - 1, td + mondayDiff + i, 12, 0, 0));
    const key = toDateKey(dt);
    const isToday = key === todayKey;
    const isFuture = key > todayKey;
    const dayE = entries.filter(e => !e.missed && !e.deleted && getDateInTZ(e.tsStart || e.ts, tz) === key);
    const label = new Intl.DateTimeFormat('en-US', {timeZone: tz, weekday: 'short'}).format(dt);
    days.push({key, label, isToday, isFuture, hasData: dayE.length > 0, entries: dayE, date: dt});
  }
  return days;
}

function getWeekKey(d) {
  // Returns the ISO week, e.g. "2026-W15". Uses UTC getters, never device-local ones — callers
  // are expected to pass a noon-UTC Date built from an account-timezone dateKey
  // (see currentWeekKey()/getEntriesForWeekKey()), so device OS timezone can never
  // shift which calendar day (and therefore which week) this resolves to.
  // The week belongs to the year of its Thursday, so Dec 28 - Jan 3 has one name (TASK-113).
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 3 - (d.getUTCDay() + 6) % 7));
  const weekNum = Math.floor((thursday - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 604800000) + 1;
  return `${thursday.getUTCFullYear()}-W${String(weekNum).padStart(2,'0')}`;
}

/** @returns {Date|null} noon UTC on the Monday of a named week; also right for the old names W00 and W53 */
function weekKeyMonday(weekKey) {
  const m = /^(\d{4})-W(\d{2})$/.exec(weekKey);
  if (!m) return null;
  const jan4 = new Date(Date.UTC(Number(m[1]), 0, 4, 12));
  return new Date(jan4.getTime() + ((Number(m[2]) - 1) * 7 - (jan4.getUTCDay() + 6) % 7) * 86400000);
}

/** Before TASK-113 the days around New Year were saved as "2027-W00" or "2025-W53". Each such name means exactly
 *  one week. Stored names are translated when read and never rewritten (DECISIONS #78). */
function canonicalWeekKey(weekKey) {
  return /^\d{4}-W(00|53)$/.test(weekKey) ? getWeekKey(weekKeyMonday(weekKey)) : weekKey;
}

const WEEKLY_TEXT_FIELDS = { review: ['overall', 'priorities', 'drain', 'nextweek'], plan: ['p1', 'p2', 'p3', 'deepgoal', 'avoid'] };

/** The typed text of a saved review or plan as one comparable string; '' when nothing was typed. */
function weeklyText(saved, part) {
  const texts = WEEKLY_TEXT_FIELDS[part].map(field => String(saved?.[field] ?? '').trim());
  return texts.some(Boolean) ? JSON.stringify(texts) : '';
}

/** Every different saved review (or plan) of one week. [0] is in effect: the right name first, then an old name
 *  (DECISIONS #78). The others must stay visible in Saved reviews and plans. */
function weeklyVersions(weekKey, part) {
  const saved = Object.keys(weeklyReviews).filter(name => canonicalWeekKey(name) === weekKey)
    .sort((a, b) => Number(b === weekKey) - Number(a === weekKey))
    .map(name => part === 'plan' ? weeklyReviews[name]?.plan : weeklyReviews[name]).filter(Boolean);
  const texts = saved.map(version => weeklyText(version, part));
  const typed = saved.filter((_, i) => texts[i] && texts.indexOf(texts[i]) === i);
  return typed.length ? typed : saved.slice(0, 1);
}

/** When a record's review or plan was saved: 0 = it has none, 1 = it has one without a usable time. */
function weeklyPartTime(record, part) {
  if (part === 'plan') return record?.plan ? record.plan.savedAt || 1 : 0;
  return record?.savedAt || (weeklyText(record, 'review') ? record._savedAt || 1 : 0);
}

/** The newest review and the newest plan, each by its own save time: a device that saves one of them may carry an
 *  older copy of the other. With the same time and another text the server's copy (`remote`) wins on every device, so all
 *  end with one text: after a text from a fast clock two devices can save with the same time (TASK-130). Returns `local`
 *  itself when `remote` has nothing to take. */
function mergeWeeklyRecord(local, remote) {
  if (!local || !remote) return local || remote;
  const [newReview, newPlan] = ['review', 'plan'].map(part => {
    const here = weeklyPartTime(local, part), there = weeklyPartTime(remote, part), text = record => weeklyText(part === 'plan' ? record.plan : record, part);
    return there > here || (there === here && there > 1 && text(remote) !== text(local)); // 0 and 1 are no times
  });
  if (!newReview && !newPlan) return local;
  const merged = { ...(newReview ? remote : local), _savedAt: Math.max(local._savedAt || 0, remote._savedAt || 0) };
  delete merged.plan;
  const plan = newPlan ? remote.plan : local.plan;
  return plan ? { ...merged, plan } : merged;
}

let weeklyOnServer = null; // the joined room's weeklyReviews as last reported by Firebase; null = not known yet

/** Second half of a save, run when the server has confirmed it: sends what else this device holds for that week when
 *  the server has none or an older one, for example a plan saved without signal before the app was closed. Firebase
 *  answers in order, so by then weeklyOnServer is the server's current copy, also after a time without signal.
 *  Only a save leads here: connecting alone sends nothing (a device whose clock is ahead would overwrite newer edits).
 *  A record under an old name is only completed, never replaced (DECISIONS #78). */
function sendUnsentWeekly(weekKey) {
  const update = {};
  if (!weeklyOnServer) return;
  Object.keys(weeklyReviews).filter(name => canonicalWeekKey(name) === weekKey).forEach(name => {
    const { plan, ...review } = weeklyReviews[name], server = weeklyOnServer[name];
    const lacks = part => weeklyPartTime(weeklyReviews[name], part) > weeklyPartTime(server, part) && (name === weekKey || !weeklyPartTime(server, part));
    const fields = { ...(lacks('review') && { overall: null, priorities: null, drain: null, nextweek: null, stats: null, ...review }), ...(lacks('plan') && { plan }) };
    if (!Object.keys(fields).length) return;
    // An older version takes a record only when this field moved.
    fields._savedAt = server ? Math.max(review._savedAt || 0, server._savedAt || 0) + 1 : review._savedAt ?? null;
    Object.entries(fields).forEach(([field, value]) => { update[`weeklyReviews/${name}/${field}`] = value; });
  });
  if (Object.keys(update).length) ownedRoomRef()?.update(update);
}

/** @returns {string} the ISO week key ("2026-W15") for "today" in the account timezone */
function currentWeekKey() {
  return weekKeyOffsetFromToday(0);
}

/**
 * ISO week key for "today plus N weeks" (negative for past weeks), resolved in the
 * account timezone. Never uses raw ±7-day arithmetic on a device-local `Date` — that
 * silently re-adopts device-local day boundaries, the exact bug this helper replaces.
 * @param {number} weeksOffset
 * @returns {string}
 */
function weekKeyOffsetFromToday(weeksOffset) {
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const todayKey = getDateInTZ(Date.now(), tz);
  const shiftedKey = _dateKeyPlusDays(todayKey, weeksOffset * 7);
  return getWeekKey(new Date(shiftedKey + 'T12:00:00Z'));
}

function getEntriesForWeekKey(weekKey) {
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  return entries.filter(e => {
    if (!e.ts || e.deleted) return false;
    // Derive date from UTC timestamp, then build a noon-UTC date for getWeekKey()
    const dateKey = getDateInTZ(e.tsStart || e.ts, tz);
    const d = new Date(dateKey + 'T12:00:00Z');
    return getWeekKey(d) === weekKey;
  });
}

function getMonthEntries(offset=0) {
  // Target month using user's timezone date key prefix (e.g. "2026-04")
  const [y, mo] = toDateKey(new Date()).split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1 + offset, 15, 12, 0, 0)); // 15th avoids month edge issues
  const targetPrefix = toDateKey(dt).slice(0, 7);
  return entries.filter(e => {
    if (e.missed || e.away || e.deleted || !e.ts) return false;
    return getDateInTZ(e.tsStart || e.ts, settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone).startsWith(targetPrefix);
  });
}

// ══════════════════════════════════════════════════════
// DEBOUNCED RENDER
// ══════════════════════════════════════════════════════
let _renderTodayPending = false;
function scheduleRenderToday() {
  if (_renderTodayPending) return;
  _renderTodayPending = true;
  requestAnimationFrame(() => { _renderTodayPending = false; renderToday(); });
}

function numberFromStorage(key) {
  const n = parseInt(localStorage.getItem(key) || '0', 10);
  return Number.isFinite(n) ? n : 0;
}

function rememberTimerSyncStamp(ts = Date.now()) {
  const stamp = Number(ts) || Date.now();
  setAccountLocal(TIMER_SYNC_STAMP_KEY, String(stamp));
  return stamp;
}

function currentTimerSyncStamp() {
  const key = accountLocalKey(TIMER_SYNC_STAMP_KEY);
  const saved = key ? numberFromStorage(key) : 0;
  const activeAnchor = running && timerStateOwnedByCurrentAccount()
    ? Math.max(timerStartedAt || 0, taskStartTime || 0, blockStartTime || 0) : 0;
  return Math.max(saved, activeAnchor);
}

function remoteTimerSyncStamp(data) {
  if (!data) return 0;
  return Number(data.updatedAt || data.startedAt || data.taskStartTime || data.blockStartTime || 0) || 0;
}

function isStaleRemoteTimerState(data) {
  const remoteStamp = remoteTimerSyncStamp(data);
  const localStamp = _restoredTimerSync && !isLocalFocusTimerActive()
    ? _restoredTimerSync.baseline : currentTimerSyncStamp();
  return !!(remoteStamp && localStamp && remoteStamp < localStamp);
}

function rememberAwaySyncStamp(ts = Date.now()) {
  const stamp = Number(ts) || Date.now();
  setAccountLocal(AWAY_SYNC_STAMP_KEY, String(stamp));
  return stamp;
}

function currentAwaySyncStamp() {
  const key = accountLocalKey(AWAY_SYNC_STAMP_KEY);
  return Math.max(key ? numberFromStorage(key) : 0,
    awayActive && awayStateOwnedByCurrentAccount() ? (awayStartTime || 0) : 0);
}

function remoteAwaySyncStamp(data) {
  if (!data) return 0;
  return Number(data.updatedAt || data.startedAt || 0) || 0;
}

function isStaleRemoteAwayState(data) {
  const remoteStamp = remoteAwaySyncStamp(data);
  const localStamp = currentAwaySyncStamp();
  return !!(remoteStamp && localStamp && remoteStamp < localStamp);
}

function loadSyncEventLog() {
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC_EVENT_LOG_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(Boolean).slice(0, SYNC_EVENT_LOG_LIMIT) : [];
  } catch {
    return [];
  }
}

function syncEventWriterId(data) {
  return data && (data.updatedBy || data.startedBy || data.ownerDeviceId || '');
}

function syncEventCloudAt(data) {
  return data && (data.updatedAt || data.startedAt || data.taskStartTime || data.blockStartTime || 0);
}

function recordSyncEvent(kind, data, stateLabel) {
  const event = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    stateLabel,
    writerId: syncEventWriterId(data),
    ownerDeviceId: data && data.ownerDeviceId || '',
    deviceName: data && data.deviceName || '',
    cloudAt: syncEventCloudAt(data),
    seenAt: Date.now()
  };
  _syncEventLog = [event, ..._syncEventLog]
    .filter((item, idx, arr) => idx === arr.findIndex(other =>
      other.kind === item.kind &&
      other.stateLabel === item.stateLabel &&
      other.writerId === item.writerId &&
      other.cloudAt === item.cloudAt
    ))
    .slice(0, SYNC_EVENT_LOG_LIMIT);
  localStorage.setItem(SYNC_EVENT_LOG_KEY, JSON.stringify(_syncEventLog));
  renderSyncEventLog();
}

function syncEventEscape(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

function renderSyncEventLog() {
  const el = document.getElementById('sync-event-log');
  if (!el) return false;
  if (!_syncEventLog.length) {
    el.style.display = 'none';
    el.innerHTML = '';
    return false;
  }

  el.style.display = 'block';
  el.innerHTML = `<div class="sync-event-head">Recent timer / away sync</div>` +
    _syncEventLog.map(event => {
      const device = syncDeviceLabel(event.writerId, event.deviceName);
      const cloudAge = event.cloudAt ? syncAgeLabel(event.cloudAt) : 'no cloud time';
      const seenAge = syncAgeLabel(event.seenAt);
      return `<div class="sync-event-row">
        <span class="sync-event-kind">${syncEventEscape(event.kind)}</span>
        <span class="sync-event-main">${syncEventEscape(event.stateLabel)}</span>
        <span class="sync-event-meta">${syncEventEscape(device)} / cloud ${syncEventEscape(cloudAge)} / seen ${syncEventEscape(seenAge)}</span>
      </div>`;
    }).join('');
  return true;
}

function templateSyncDoctorSummary(label, templates, stamp) {
  const list = normalizeTemplates(templates);
  const names = list.map(tpl =>
    `${tpl.activity || '(blank)'} [${normalizeTemplateDays(tpl.days).map(dayTemplateLabel).join(',') || 'no days'} ${tpl.startTime || '?'}-${tpl.endTime || '?'}]`
  );
  return [
    `${label}.count: ${list.length}`,
    `${label}.stamp: ${stamp || 0}`,
    `${label}.items: ${names.length ? names.join(' | ') : '(none)'}`
  ];
}

async function runTemplateSyncDoctor() {
  const el = document.getElementById('template-sync-doctor-results');
  const btn = document.getElementById('template-sync-doctor-btn');
  if (!el) return false;
  el.style.display = 'block';
  el.textContent = 'Checking template sync...';
  if (btn) btn.disabled = true;
  try {
    const localLines = templateSyncDoctorSummary('local', settings.templates, settings._templatesSavedAt);
    const base = [
      `build: ${typeof APP_BUILD !== 'undefined' ? APP_BUILD : '(unknown)'}`,
      `room: ${roomCode || '(none)'}`,
      `user: ${currentUser?.uid || '(signed out)'}`,
      `device: ${syncedDeviceId || '(unknown)'}`,
      ...localLines
    ];
    if (!fbRoomRef) {
      el.textContent = [...base, 'remote: not connected'].join('\n');
      return false;
    }
    const [settingsSnap, templatesSnap, templatesStampSnap] = await Promise.all([
      fbRoomRef.child('settings').once('value'),
      fbRoomRef.child('templates').once('value'),
      fbRoomRef.child('templatesSavedAt').once('value')
    ]);
    const remoteSettings = settingsSnap.val() || {};
    const remoteLines = [
      ...templateSyncDoctorSummary('remote.settings', remoteSettings.templates, remoteSettings._templatesSavedAt),
      ...templateSyncDoctorSummary('remote.top', templatesSnap.val(), templatesStampSnap.val())
    ];
    el.textContent = [...base, ...remoteLines].join('\n');
    return true;
  } catch (err) {
    el.textContent = `Template sync doctor failed: ${err?.message || err}`;
    return false;
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ══════════════════════════════════════════════════════
// PERSIST / LOAD
// ══════════════════════════════════════════════════════
function normalizeTemplates(templates) {
  const list = Array.isArray(templates)
    ? templates
    : (templates && typeof templates === 'object' ? Object.values(templates) : []);
  return list
    .filter(tpl => tpl && typeof tpl === 'object')
    .map(tpl => {
      const days = Array.isArray(tpl.days)
        ? tpl.days
        : (tpl.days && typeof tpl.days === 'object' ? Object.values(tpl.days) : []);
      const skipDates = Array.isArray(tpl.skipDates)
        ? tpl.skipDates
        : (tpl.skipDates && typeof tpl.skipDates === 'object' ? Object.values(tpl.skipDates) : []);
      return {
        ...tpl,
        days: [...new Set(days.map(day => parseInt(day, 10)).filter(day => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b),
        skipDates: skipDates.filter(Boolean),
        enabled: tpl.enabled !== false
      };
    });
}

function templateSyncStamp(source = settings) {
  const stamp = Number(source?._templatesSavedAt || 0);
  if (Number.isFinite(stamp) && stamp > 0) return stamp;
  const templates = normalizeTemplates(source?.templates);
  return templates.length ? Number(source?._savedAt || 0) || 0 : 0;
}

function ensureTemplateSyncStamp() {
  settings.templates = normalizeTemplates(settings.templates);
  if (settings.templates.length && !settings._templatesSavedAt) {
    settings._templatesSavedAt = Number(settings._savedAt || 0) || Date.now();
  }
}

// ── Settings between devices (TASK-123, DECISIONS #82) ──
// `activityColors` and `learnedEnergy` have activity names as keys. Firebase refuses some names as a key and then throws before
// it sends anything. Those entries travel as one text (`_otherNames`); all other names stay ordinary keys, as every version reads.
const NAMED_SETTINGS = ['activityColors', 'learnedEnergy'];
// Differences in these alone are no reason to send: each device works them out, or they have their own rule below.
const SETTINGS_NOT_COMPARED = new Set([...NAMED_SETTINGS, 'templates', '_templatesSavedAt', '_savedAt', '_joined', '_otherNames',
  '_partnerShareChoice', '_pressed', '_savedId', 'intervalMin', 'timezone', 'avatar', '_lastNudgeSent']);
let _settingsHeard = 0;      // the newest save time this device has seen for the joined account
let _settingsRetry = null;   // set while a refused send waits for its next turn
let _settingsRetryMs = 30000;
let _settingsSending = null; // the settings writes under way
let _templatesEmptied = { at: 0, sent: true }; // the last list whose last block was deleted here: its time, and if the server has it. A choice, not a missing copy
const _templatesKnownBy = {}; // one for each account that was signed in since the start
let _templatesKnown = { upTo: 0, also: new Set() }; // the versions of the list (their times) that this device had or heard; upTo: before the server is heard, all up to the stored one
const templatesKnown = stamp => stamp <= _templatesKnown.upTo || _templatesKnown.also.has(stamp);
let _templatesHeard = null; // the newest second copy of the list that arrived. Its time is read after it; if another list arrived meanwhile, that time is not this list's
/** Call after every change to the day templates made here. Later than the version it replaces, whatever this device's clock says. */
function templatesChanged() {
  settings._templatesSavedAt = Math.max(Date.now(), templateSyncStamp(settings) + 1);
  if (!settings.templates.length) _templatesEmptied = { at: settings._templatesSavedAt, sent: false };
}
const SHARING_SURE_MS = 60000; // two devices' ideas of the server's time differ by less than this
let _serverTimeOffset = null;  // the server's time minus this device's clock; the last value is kept on the device

/** Can this name be a Firebase key? 128 characters are at most 384 bytes, well inside the 768 for the whole path. `__proto__` and
 *  half characters are legal there, but do not come back as they were. */
function settingsKeyFits(name) {
  return name !== '' && name !== '__proto__' && name.length <= 128 && !/[.#$/[\]\u0000-\u001f\u007f\ud800-\udfff]/u.test(name);
}

/** The settings as they are stored in the database. */
function settingsToWire(source) {
  const wire = JSON.parse(JSON.stringify(source)), other = []; // JSON: no undefined and no NaN, which Firebase refuses too
  if (wire._pressed?.at > Number(wire._savedAt || 0)) { wire._savedAt = wire._pressed.at; wire._savedId = wire._pressed.id; } // the time of this new copy
  delete wire._joined; delete wire._pressed; delete wire._partnerShareChoice?.here; // these are about this device only
  for (const map of NAMED_SETTINGS) {
    const names = Object.entries(wire[map] || {});
    wire[map] = Object.fromEntries(names.filter(([name]) => settingsKeyFits(name)));
    for (const [name, value] of names) if (!settingsKeyFits(name)) other.push([map, name, value]);
  }
  wire._otherNames = JSON.stringify(other); // always there: it also says that this version wrote the copy
  return wire;
}

/** The settings as the app uses them, from the database or from this device. */
function settingsFromWire(raw) {
  const { _otherNames, _joined, _pressed, ...source } = raw;
  let other = [];
  try { other = JSON.parse(_otherNames || '[]'); } catch { /* unreadable: only these colours are chosen again */ }
  for (const map of NAMED_SETTINGS) {
    const names = (Array.isArray(other) ? other : []).filter(item => Array.isArray(item) && item[0] === map && typeof item[1] === 'string');
    if (!raw[map] && !names.length) continue;
    source[map] = Object.fromEntries([...names.map(([, name, value]) => [name, value]), ...Object.entries(raw[map] || {}).filter(([, value]) => value != null)]);
  }
  return source;
}

/** Same content, same text: the database sorts keys and leaves out what is empty. */
function settingsText(value) {
  if (value === null || typeof value !== 'object') return value == null ? '' : JSON.stringify(value);
  const parts = Object.entries(value).map(([key, child]) => [key, settingsText(child)]).filter(([, text]) => text).sort(([a], [b]) => (a < b ? -1 : 1));
  return parts.length ? JSON.stringify(parts) : '';
}
const comparedSettings = source => settingsText(Object.fromEntries(Object.entries(source).filter(([key]) => !SETTINGS_NOT_COMPARED.has(key))));

/** The sharing choice of a copy, or null: never chosen. `at`: when, in the server's time. `over`: the times of the OFFs that were
 *  known when it was made. An older version changes the value but not this note. So its ON has no time, and its OFF was made at its
 *  save time at the latest, and after the ON in the note. */
function sharingChoice(source) {
  const on = source.partnerShareDailyTasks, note = source._partnerShareChoice || {}, at = Number(note.at) || 0;
  if (typeof on !== 'boolean') return null;
  const over = Object.values(note.over || {}).map(Number);
  if (note.on === on) return { on, at, over, ...(note.here && { here: true }) };
  return { on, at: on ? 0 : Math.max(Number(source._savedAt || 0), at + 1), over };
}
/** Privacy: ON counts only if it was certainly chosen after the last OFF: that OFF was known, or it is clearly older. In doubt OFF.
 *  The result knows every OFF that either of the two knew. */
function newestSharingChoice(a, b) {
  if (!a || !b) return a || b;
  const knew = (one, other) => !other.on && one.over.includes(other.at);
  let first;
  if (a.on !== b.on) {
    const [on, off] = a.on ? [a, b] : [b, a];
    first = knew(on, off) || on.at > off.at + SHARING_SURE_MS ? on : off;
  } else if (knew(a, b) !== knew(b, a)) first = knew(a, b) ? a : b; // two OFFs: the one that knew the other was pressed later
  // A second OFF, pressed here and not known there: a new one, whatever this device's clock said. An older ON must not end it.
  else if (!a.on && a.here && a.at !== b.at) first = { ...a, at: Math.max(a.at, b.at + 1) };
  else first = a.at > b.at || (a.at === b.at && a.over.some(at => !b.over.includes(at))) ? a : b;
  const second = first === b ? a : b, over = new Set([...a.over, ...b.over, ...(second.on ? [] : [second.at])]);
  if (!first.on) over.delete(first.at); // an OFF never lists itself: an ON that takes over this list has to have known it
  return { ...first, over: [...over].slice(-12) };
}

/**
 * Two copies of one account's settings -> the one that holds. Used for every copy that arrives and for every copy that is sent, so
 * all devices end the same whichever starts first. The newest copy wins, except: names are never lost, templates go by their own
 * time, and sharing by newestSharingChoice(). `held`: this device has such a name and did not yet share its settings with the fixed
 * version, so changes made on it may never have left it. Its presets, budgets and hidden suggestions are then added, once.
 * `_pressed`: settings changed here on their own (pushSettings). They go on top of a copy that is older than that press.
 * `_savedId`: which save a copy comes from. Two devices that did not hear each other can save at the same time (both one later than the
 * newest they know). The server never has two saves with one time, so equal times with another id mean: this one never arrived.
 * It is sent with a later time, so the last sender wins on all devices.
 */
function mergeSettings(local, raw) {
  const remote = settingsFromWire(raw), localAt = Number(local._savedAt || 0), remoteAt = Number(remote._savedAt || 0);
  const held = !local._joined && NAMED_SETTINGS.some(map => Object.keys(local[map] || {}).some(name => !settingsKeyFits(name)));
  const sameTime = remoteAt === localAt && localAt > 0 && local._savedId !== remote._savedId, unsent = sameTime && !!local._savedId;
  const remoteNewer = remoteAt > localAt || (held && remoteAt === localAt && !localAt) || (sameTime && !unsent);
  const [older, newer] = remoteNewer ? [local, remote] : [remote, local];
  const merged = { ...older, ...newer, activityColors: { ...older.activityColors, ...newer.activityColors } };

  const mine = normalizeTemplates(local.templates), theirs = normalizeTemplates(remote.templates);
  const myStamp = templateSyncStamp({ ...local, templates: mine }), theirStamp = templateSyncStamp({ ...remote, templates: theirs });
  const keepMine = myStamp > theirStamp ? mine.length > 0 || !theirs.length || (myStamp === _templatesEmptied.at && !_templatesEmptied.sent && templatesKnown(theirStamp)) : myStamp === theirStamp && mine.length > 0 && (!theirs.length || !remoteNewer);
  const tookTemplates = !keepMine && (theirStamp > myStamp || (theirs.length > 0 && !mine.length));
  merged.templates = keepMine ? mine : theirs;
  merged._templatesSavedAt = (keepMine ? myStamp : theirStamp) || (merged.templates.length ? Date.now() : 0);

  if (held && (remoteNewer || raw._otherNames !== undefined)) {
    const list = value => Object.values(value || {}).filter(Boolean), known = [...list(newer.presets), ...DEFAULT_PRESETS];
    merged.presets = [...list(newer.presets), ...list(older.presets).filter(preset => !known.some(have => have.label === preset.label && have.energy === preset.energy))];
    merged.hiddenSuggestions = [...new Set([...list(newer.hiddenSuggestions), ...list(older.hiddenSuggestions)])];
    for (const map of ['budgets', 'learnedEnergy']) merged[map] = { ...older[map], ...newer[map] };
  }

  const pressedNow = local._pressed?.at === remoteAt && local._pressed.id !== remote._savedId; // the same time by chance, as above
  const pressed = local._pressed?.at > remoteAt || pressedNow ? local._pressed : null;
  delete merged._pressed;
  if (pressed) { merged._pressed = pressed; for (const key of pressed.keys) merged[key] = local[key]; }

  const here = sharingChoice(local), there = sharingChoice(remote), choice = newestSharingChoice(here, there);
  delete merged._partnerShareChoice;
  if (choice) { merged.partnerShareDailyTasks = choice.on; merged._partnerShareChoice = choice; }

  // The version before the fix could move the server's time without its settings (syncTemplates), so equal times prove nothing there.
  const news = unsent || pressedNow || choice?.on !== there?.on || !!choice?.here || (held && comparedSettings(merged) !== comparedSettings(remote));
  merged._savedAt = localAt > remoteAt ? localAt : remoteAt + (news ? 1 : 0);
  merged._savedId = localAt > remoteAt || unsent ? local._savedId : news ? undefined : remote._savedId; // undefined: put together here, nobody's save
  if (!merged._savedId) delete merged._savedId;
  return {
    settings: merged, held,
    changed: remoteNewer || tookTemplates || choice?.on !== here?.on || (held && comparedSettings(merged) !== comparedSettings(local)),
    send: localAt > remoteAt || news || !!pressed,
    lost: here?.here && choice.on !== here.on ? (here.on ? 'on' : 'off') : null, // a choice made here that does not hold
    sendTemplates: keepMine && myStamp > theirStamp,
    leftOut: held ? (keepMine ? theirs : mine).filter(block => !merged.templates.some(have => String(have.id) === String(block.id))) : []
  };
}

/** Nothing there yet, or only the templates (they are also written on their own). */
const settingsMissing = raw => !raw || Object.keys(raw).every(key => ['templates', '_templatesSavedAt', '_savedAt'].includes(key));

/** Compares with the server and sends what it does not have yet. False if something could not be sent. */
function syncSettings() {
  const room = roomCode;
  const ref = ownedRoomRef();
  if (!ref || !fbDb) return Promise.resolve(false);
  ensureTemplateSyncStamp();
  clearTimeout(_settingsRetry); _settingsRetry = null; // this is that next turn
  return Promise.resolve(fbDb.ref(`rooms/${room}/settings`).once('value')).then(snap => {
    // The read answered for `room`: if another account's state is in memory now, stop.
    if (ownedRoomRef() !== ref) return false;
    const raw = snap.val(), merge = mergeSettings(settings, raw || {}), sent = [];
    if (raw && merge.sendTemplates) sent.push(syncTemplates());
    if (merge.send || settingsMissing(raw)) sent.push(sendSettings());
    else settings._joined = true;
    return Promise.all(sent).then(results => !results.includes(false));
  }).catch(err => settingsNotSent(ref, err));
}

/** Writes the settings to the joined room, only when they are that room's. A transaction: the server's newest copy is taken into
 *  account at the moment of writing, also when this was asked without a connection. Never throws. */
function sendSettings() {
  const ref = ownedRoomRef();
  if (!ref) return Promise.resolve(false);
  const sending = new Promise(resolve => resolve(ref.child('settings').transaction(raw => {
    if (ownedRoomRef() !== ref) return undefined;
    const merge = mergeSettings(settings, raw || {});
    return merge.send || settingsMissing(raw) ? settingsToWire(merge.settings) : undefined;
  }, undefined, false))).then(() => {
    if (ownedRoomRef() !== ref) return false;
    settings._joined = true;
    if (!_settingsRetry) _settingsRetryMs = 30000;
    return true;
  }).catch(err => settingsNotSent(ref, err));
  const all = Promise.all([_settingsSending, sending]).then(() => { if (_settingsSending === all) _settingsSending = null; });
  _settingsSending = all;
  return sending;
}

/** Says it, and tries again later (also at the next connection). A send that already waits keeps its turn. */
function settingsNotSent(ref, err) {
  if (ownedRoomRef() !== ref) return false;
  notifySyncWriteFailed(err);
  if (_settingsRetry) return false;
  _settingsRetry = setTimeout(() => { _settingsRetry = null; if (ownedRoomRef() === ref) syncSettings(); }, _settingsRetryMs);
  _settingsRetryMs = Math.min(_settingsRetryMs * 2, 600000);
  return false;
}

/** Call after a change to the settings made here: keeps it and sends it. Without `keys` the whole copy gets a time later than any
 *  seen so far. With `keys`, only these were changed: they go on top of the newest copy, also one this device has not heard yet.
 *  False if this device could not keep it (full). It is sent all the same. */
function pushSettings(keys) {
  const at = Math.max(Date.now(), Number(settings._savedAt || 0) + (keys ? 1 : 0), _settingsHeard + 1);
  const id = Math.random().toString(36).slice(2, 12);
  let kept = true;
  if (keys) settings._pressed = { at, id, keys: [...new Set([...(settings._pressed?.keys || []), ...keys])] };
  else { settings._savedAt = _settingsHeard = at; settings._savedId = id; delete settings._pressed; }
  try { setAccountLocal('ta3-settings', JSON.stringify(settings)); } catch (err) { kept = false; console.warn('Settings not saved on this device', err); }
  sendSettings().then(sent => {
    if (!sent || !_settingsRetry) return;
    syncSettings(); // it works again: send what still waits, also the second copy of the templates
    if (settings._templatesSavedAt) syncTemplates();
  });
  return kept;
}

/** The server's time, or null before this device has ever heard it. */
function serverTimeNow() {
  if (_serverTimeOffset === null) {
    try { const kept = localStorage.getItem('ta3-server-time-offset'); if (kept !== null && Number.isFinite(Number(kept))) _serverTimeOffset = Number(kept); } catch { /* not known */ }
  }
  return _serverTimeOffset === null ? null : Date.now() + _serverTimeOffset;
}
function keepServerTimeOffset(value) {
  if (!Number.isFinite(value)) return; // nothing heard yet
  _serverTimeOffset = value;
  try { localStorage.setItem('ta3-server-time-offset', String(Math.round(value))); } catch { /* full: it stays in memory */ }
}

/** The note of a sharing choice made now. Call it before the value itself is changed. In server time, because this device's clock
 *  can be wrong. ON has a time only while connected; without a connection it holds over the OFFs known here alone, because the clock
 *  may have been moved since. OFF is later than the choice known here; before the server's time was ever heard, later than any ON. */
function newSharingChoice(on) {
  const was = sharingChoice(settings), now = serverTimeNow();
  const over = was ? [...new Set([...was.over, ...(was.on ? [] : [was.at])])].slice(-12) : [];
  dropSharingNotice(); // it speaks of the choice before
  if (!on) {
    let at = now === null ? 8e15 + Date.now() : Math.max(now, (was?.at || 0) + 1);
    while (over.includes(at)) at++; // a time of its own: an ON that knew an earlier OFF must not seem to know this one
    return { on, here: true, at, over };
  }
  return { on, here: true, at: now !== null && _planningSync?.heard.has('live') ? now : 0, over };
}

/** An OFF made without a connection was dated by this device's clock, which may have been moved since. Once the server has it, it gets
 *  the time of its arrival, so that no ON from before then can end it. */
function arrivedSharingChoice(before, after, now = serverTimeNow()) {
  if (!before?.here || !after || after.here || after.on || now === null || Math.abs(now - after.at) <= SHARING_SURE_MS) return after;
  return { on: false, here: true, at: now, over: [...(after.over || []), after.at].slice(-12) };
}

function syncTemplates() {
  const ref = ownedRoomRef();
  if (!ref) return Promise.resolve(false);
  ensureTemplateSyncStamp();
  const stamp = templateSyncStamp(settings) || Date.now();
  settings._templatesSavedAt = stamp;
  _templatesKnown.also.add(stamp);
  // An update of two paths inside `settings` during a transaction there makes Firebase (10.12.2) forget the transaction: it never
  // ends, and its value stays in the way of every later one. So this waits for it.
  if (_settingsSending) return _settingsSending.then(() => (ownedRoomRef() === ref ? syncTemplates() : false));
  // Not `settings/_savedAt`: that would say that the rest of the settings was sent too.
  return new Promise(resolve => resolve(ref.update({
    'settings/templates': settings.templates,
    'settings/_templatesSavedAt': stamp,
    'templates': settings.templates,
    'templatesSavedAt': stamp
  })))
    .then(() => { if (_templatesEmptied.at === stamp) _templatesEmptied.sent = true; return true; }) // from now on another device's list counts again
    .catch(err => settingsNotSent(ref, err));
}

// ── What the owner must not miss: kept in this account's storage until it is answered, and shown again at every start ──
let _settingsNoticeTimer = null, _settingsNoticeText = null; // its text while it is on the screen
let _sharingNotice = null; // the sharing message that waits for its turn or was shown, also when this device is full and could not keep it
function settingsNotice() {
  try { return JSON.parse(localStorage.getItem(accountLocalKey('ta3-settings-notice'))) || {}; } catch { return {}; }
}
/** `sharing`: 'on' or 'off', a choice made here that did not hold. `blocks`: day-template blocks that only the older schedule had.
 *  They may be deleted ones, so they do not come back by themselves. */
function keepSettingsNotice(change) {
  const kept = { ...settingsNotice(), ...change };
  try {
    if (kept.sharing || kept.blocks?.length) setAccountLocal('ta3-settings-notice', JSON.stringify(kept));
    else removeAccountLocal('ta3-settings-notice');
  } catch (err) { console.warn('Notice not saved on this device', err); }
  return kept;
}
function hideSettingsNotice() { // only this message, not another one that took its place
  if (_settingsNoticeText?.isConnected) document.getElementById('toast').classList.remove('show');
  _settingsNoticeText = null;
}
/** What the sharing message says is over (another choice, or no partner): it goes from the storage and from the screen. */
function dropSharingNotice() {
  if (!_sharingNotice && !settingsNotice().sharing) return;
  const kept = keepSettingsNotice({ sharing: null });
  if (_sharingNotice) hideSettingsNotice();
  showSettingsNotice(kept); // the blocks still wait
}
function showSettingsNotice(kept = settingsNotice(), wait = 3000) { // after the messages of the start
  const room = _localStateOwner;
  _sharingNotice = kept.sharing || null;
  clearTimeout(_settingsNoticeTimer);
  if (!kept.sharing && !kept.blocks?.length) return;
  _settingsNoticeTimer = setTimeout(() => {
    if (room !== _localStateOwner) return;
    const say = (text, actions) => { showActionToast(text, actions, undefined, 30000); _settingsNoticeText = document.querySelector('#toast span'); };
    const sharing = localStorage.getItem('ta3-partner-uid') ? kept.sharing : null; // both speak of a partner
    const answer = (label, change, run) => ({ label, onClick: () => {
      if (room !== _localStateOwner) return;
      run?.();
      showSettingsNotice(keepSettingsNotice(change), 300);
    } });
    if (sharing === 'off') {
      return say('Your partner can see your tasks and activities. Another device turned sharing on.',
        [answer('Turn off', { sharing: null }, () => setPartnerDailyTaskSharing(false)), answer('Keep on', { sharing: null })]);
    }
    if (sharing === 'on') {
      return say('Sharing with your partner stays off. Another device turned it off.', [answer('OK', { sharing: null })]);
    }
    if (!kept.blocks?.length) return;
    const names = kept.blocks.slice(0, 3).map(block => [String(block.activity || 'Block').slice(0, 40), block.startTime].filter(Boolean).join(' '));
    const more = kept.blocks.length - names.length;
    say(`Missing from your newest schedule: ${names.join(', ')}${more ? ` and ${more} more` : ''}.`, [answer('Add back', { blocks: null }, () => {
      const have = normalizeTemplates(settings.templates);
      settings.templates = [...have, ...kept.blocks.filter(block => !have.some(own => String(own.id) === String(block.id)))];
      templatesChanged();
      persist();
      syncTemplates();
      renderSettings();
    }), answer('Dismiss', { blocks: null })]);
  }, wait);
}

function applyRemoteTemplates(remoteTemplates, remoteStamp = 0) {
  const incoming = normalizeTemplates(remoteTemplates);
  if (!incoming.length) return false;
  const localTemplates = normalizeTemplates(settings.templates);
  const localStamp = templateSyncStamp({ ...settings, templates: localTemplates });
  const incomingStamp = Number(remoteStamp || 0), known = templatesKnown(incomingStamp);
  _templatesKnown.also.add(incomingStamp);
  if (localTemplates.length && localStamp > incomingStamp) return false;
  // Emptied here. The same time: the time is read after the list, so an old list can come with the time of the empty one that replaced it.
  if (!localTemplates.length && localStamp && localStamp === _templatesEmptied.at && (localStamp === incomingStamp || (known && !_templatesEmptied.sent))) return false;
  settings.templates = incoming;
  settings._templatesSavedAt = incomingStamp || Number(settings._templatesSavedAt || 0) || Date.now();
  setAccountLocal('ta3-settings', JSON.stringify(settings));
  return true;
}

function applyRemoteSettings(remoteSettings) {
  if (!remoteSettings) return false;
  const merge = mergeSettings(settings, remoteSettings);
  _settingsHeard = Math.max(_settingsHeard, Number(remoteSettings._savedAt || 0));
  _templatesKnown.upTo = 0; _templatesKnown.also.add(templateSyncStamp(remoteSettings));
  if (merge.leftOut.length || merge.lost) { // first, so that nothing is lost in between
    const had = settingsNotice().blocks || [], blocks = [...had, ...merge.leftOut.filter(block => !had.some(own => String(own.id) === String(block.id)))];
    showSettingsNotice(keepSettingsNotice({ ...(blocks.length && { blocks }), ...(merge.lost && { sharing: merge.lost }) }));
  }
  const choice = arrivedSharingChoice(settings._partnerShareChoice, merge.settings._partnerShareChoice);
  if (merge.changed) settings = merge.settings;
  if (choice) settings._partnerShareChoice = choice;
  if (choice && !choice.here && typeof sharingChoiceSaved === 'function') sharingChoiceSaved(); // the server has one
  const told = _sharingNotice || settingsNotice().sharing;
  if (told && (told === 'on') === (settings.partnerShareDailyTasks === true)) dropSharingNotice();
  if (merge.changed) {
    keepRemoteCopy('ta3-settings', JSON.stringify(settings));
    if (settings.timezone) keepRemoteCopy('ta3-tz', settings.timezone);
  }
  // A refusal also ends here (the server's copy is shown again), just before it is reported. While a send waits, it is not sent again.
  if (merge.send || merge.sendTemplates || choice?.here) setTimeout(() => { if (!_settingsRetry) syncSettings(); });
  else settings._joined = true;
  return merge.changed;
}

/** Proof at the removal boundary (not every persist() caller ran retention first): the stored copy must be fully known to the
 *  confirmed log, or its exact bytes must now be held by a captured operation. Retention captures unknown bytes; if it cannot
 *  (storage full, unreadable copy), the answer is false and nothing may be removed. */
function compatibilityCacheProven(base) {
  const key = accountLocalKey(base), raw = key ? localStorage.getItem(key) : null;
  if (raw == null) return true;
  try {
    if (typeof retainUnconfirmedCompatibilityCaches !== 'function') return false;
    const coordinator = accountingCoordinator(), unknown = retainUnconfirmedCompatibilityCaches(coordinator);
    if (!unknown || typeof unknown !== 'object') return false;
    if (Object.prototype.hasOwnProperty.call(unknown, base)) {
      const state = coordinator.snapshot();
      if (![...state.queue, ...state.history, ...coordinator.captures(roomCode).map(item => item.captured)]
        .some(operation => operation?.input?.name === 'legacy-accounting-caches' && operation.input.source?.[base] === raw)) return false;
    }
  } catch (_) { return false; }
  return localStorage.getItem(key) === raw;
}

/** TASK-120: the coordinator's `release`. The accounting record needs room: the spare copy of the entries goes first, with the
 *  same proof as when storage is really full. True only if a copy was removed. */
function releaseSpareEntryCache(owner) {
  if (owner !== roomCode || _accountingRestoring || window._accountingLegacyLoadError) return false;
  const key = accountLocalKey('ta3-entries');
  if (!key || localStorage.getItem(key) == null || !accountingCoordinator()?.snapshot()?.committed) return false;
  if (!compatibilityCacheProven('ta3-entries')) return false;
  removeAccountLocal('ta3-entries');
  return true;
}
/** Once removed, the spare copy returns only when it leaves plenty of room, so it never competes with the record. */
function spareEntryCacheFits(value) {
  const room = globalThis.AccountingCommand?.ROOM, key = accountLocalKey('ta3-entries');
  if (!room || !key || localStorage.getItem(key) != null || value.length < 10_000) return true;
  if (room.limit - AccountingCommand.storageUse(localStorage).used - value.length >= room.low) return true;
  // Without a confirmed log this copy may be the only evidence: written wherever it still fits, as before.
  try { return !_accountingAppliedGenerations.has(roomCode) && !accountingCoordinator()?.snapshot()?.committed; } catch (_) { return true; }
}

/** Saves entries, settings, and commitment to localStorage then schedules a render. */
function persist() {
  // The entry and focus-redemption caches are copies of the confirmed accounting log once one exists. When local
  // storage is full, failing to rewrite such a copy must not abort persist() (settings, plans and the timer cache follow)
  // or, during restore, mark the whole account unrecoverable. A copy that cannot be rewritten is stale, and a stale copy
  // is later read as unconfirmed evidence (retainUnconfirmedCompatibilityCaches), so it is removed instead: the confirmed
  // log still holds every record it had. Without a confirmed log the copy may be the only evidence, so the error is kept.
  const persistCompatibilityCache = (base, value) => {
    try { return setAccountLocal(base, value); }
    catch (error) {
      const quota = globalThis.AccountingCommand?.isQuotaError?.(error);
      let committed = false;
      try { committed = !!(typeof accountingCoordinator === 'function' && accountingCoordinator()?.snapshot()?.committed); } catch (_) {}
      if (!quota || !committed) throw error;
      const key = accountLocalKey(base), raw = key ? localStorage.getItem(key) : null;
      if (!compatibilityCacheProven(base)) throw error;
      removeAccountLocal(base);
      // Notice only when a copy was actually removed (later reloads find nothing to remove and stay quiet).
      if (raw != null && !window._compatibilityCacheQuotaNoticed) {
        window._compatibilityCacheQuotaNoticed = true;
        if (typeof showToast === 'function') showToast("This device's storage is full. Your confirmed time log is unchanged; a spare copy kept on this device was removed to make room.");
      }
      return false;
    }
  };
  ensureTemplateSyncStamp();
  // Always store entries in strict chronological order (newest first)
  entries.sort((a, b) => (b.tsStart || b.ts) - (a.tsStart || a.ts));
  // Entries, settings, reviews, plans and focus redemptions go to the owning account's slot only (none when signed out).
  if (!window._accountingLegacyLoadError) {
    const spare = JSON.stringify(entries);
    if (spareEntryCacheFits(spare)) persistCompatibilityCache('ta3-entries', spare);
  }
  setAccountLocal('ta3-settings', JSON.stringify(settings));
  setAccountLocal('ta3-reviews', JSON.stringify(reviews));
  setAccountLocal('ta3-weekly-reviews', JSON.stringify(weeklyReviews));
  if (!window._accountingLegacyLoadError) persistCompatibilityCache('ta3-focus-redemptions', JSON.stringify(focusRedemptions));
  setAccountLocal('ta3-plans', JSON.stringify(plans));
  localStorage.setItem('ta3-intention', intention);
  localStorage.setItem('ta3-commitment', JSON.stringify({goal: dailyCommitment, date: toDateKey(new Date()), snoozesToday: snoozesUsedToday}));
  setAccountLocal('ta3-lv', Date.now()); // local version — used to detect unsynced changes
  if (window._accountingLegacyLoadError) return;
  if (running && timerStartedAt && timerStateOwnedByCurrentAccount()) {
    setAccountLocal(TIMER_STORAGE_KEY, JSON.stringify({
      timerStartedAt,
      totalSecs,
      running: true,
      lastTask: lastTaskForRepeat,
      currentTask,
      taskStartTime,
      trackingStartedAt,
      blockStartTime,
      timerUpdatedAt: _restoredTimerSync?.baseline || currentTimerSyncStamp(),
      ownerDeviceId: timerOwnerDeviceId || null,
      planItemId: currentTaskPlanItemId || null
    }));
  } else if (!running && (!_timerStateOwner || timerStateOwnedByCurrentAccount())) {
    removeAccountLocal(TIMER_STORAGE_KEY);
  }
  if (awayActive && awayStartTime && awayStateOwnedByCurrentAccount()) {
    setAccountLocal(AWAY_STORAGE_KEY, JSON.stringify({
      active: true,
      label: awayLabel,
      startedAt: awayStartTime,
      updatedAt: currentAwaySyncStamp()
    }));
  } else if (!awayActive && (!_awayStateOwner || awayStateOwnedByCurrentAccount())) {
    removeAccountLocal(AWAY_STORAGE_KEY);
  }
  if (breakActive && breakStartTs && breakEndsAt && breakStateOwnedByCurrentAccount()) {
    setAccountLocal(BREAK_STORAGE_KEY, JSON.stringify({
      active: true,
      startedAt: breakStartTs,
      endsAt: breakEndsAt,
      durationMin: Math.max(1, Math.round((breakEndsAt - breakStartTs) / 60000)),
      startedBy: _breakStartedBy,
      timerOwnerDeviceId,
      currentTask,
      lastTask: lastTaskForRepeat,
      planItemId: currentTaskPlanItemId || null,
      totalSecs,
      remaining
    }));
  } else if (!breakActive && (!_breakStateOwner || breakStateOwnedByCurrentAccount())) {
    removeAccountLocal(BREAK_STORAGE_KEY);
  }
}

function load() {
  if (!_settingsDefaults) _settingsDefaults = JSON.parse(JSON.stringify(settings));
  // At boot no room is joined yet, so this binds the empty/default state; the auth callback
  // binds the signed-in account's slots before anything is synced.
  bindAccountLocalState(roomCode || null);
  // focusRedemptions, reviews and weeklyReviews are loaded per-account by bindAccountLocalState() above.
  intention = localStorage.getItem('ta3-intention') || '';
  // Pre-fill intention from yesterday's "tomorrow" field if today's is empty
  if (!intention) {
    const yesterday = toDateKey(new Date(Date.now() - 86400000));
    if (reviews[yesterday]?.tomorrow) intention = reviews[yesterday].tomorrow;
  }
  // Restore daily commitment
  try {
    const c = JSON.parse(localStorage.getItem('ta3-commitment') || 'null');
    if (c && c.date === toDateKey(new Date())) {
      dailyCommitment = c.goal || 0;
      snoozesUsedToday = c.snoozesToday || 0;
    }
  } catch(e) {}
  // Timer/Away recovery is account-scoped and therefore happens only when auth binds an owner room.
  // The unscoped pre-isolation Timer/Away keys carry no owner and remain quarantined untouched.
}

// ══════════════════════════════════════════════════════
// FIREBASE AUTH
// ══════════════════════════════════════════════════════
function initAutoSync() {
  if (!firebase.apps.length) {
    fbApp = firebase.initializeApp(firebaseConfig);
  } else {
    fbApp = firebase.app();
  }
  fbDb = firebase.database();

  // Initialize Google Auth once at startup
  if (window.Capacitor && window.Capacitor.Plugins.GoogleAuth) {
    window.Capacitor.Plugins.GoogleAuth.initialize({
      clientId: GOOGLE_CLIENT_ID,
      scopes: ['profile', 'email'],
      grantOfflineAccess: true
    });
  }

  // Auth state drives everything — signed in = synced, signed out = show login
  firebase.auth().onAuthStateChanged(user => {
    // TASK-063: startup mark + the device-local "a session was restored here" hint (a boolean, no uid/email).
    // Measurement only: it must never be able to break or block auth handling, so any throw is swallowed here.
    try { globalThis.ChronaStartup?.authResolved(!!user); } catch { /* measurement only */ }
    if (user) {
      currentUser = user;
      const nextRoom = 'uid_' + user.uid;
      // A direct switch (another account, no sign-out between): the previous room's listeners
      // must stop delivering into what is about to become the new account's state.
      if (roomCode && roomCode !== nextRoom) teardownRoomListeners();
      // Use UID as room — same account on any device = same room = auto-sync
      roomCode = nextRoom;
      // Load THIS account's entries/settings/plans before startSync() can push or merge anything.
      if (_localStateOwner !== roomCode) rebindAccountLocalState();
      try { globalThis.ChronaStartup?.accountBound(); } catch { /* measurement only */ }
      document.getElementById('signin-overlay').style.display = 'none';
      updateAuthUI(user);
      startSync();
    } else {
      currentUser = null;
      // Tear down EVERY listener of the previous session through the one full teardown a direct switch,
      // disconnectSync() and joinRoom() already use — while roomCode still names that room. (It used to
      // detach only a hand-picked subset here, leaving reviews/weeklyReviews/templates/plans/
      // focusRedemptions/awayState attached and inert only through isCurrentSync().) It also detaches the
      // coarse-evidence, Personal Day Boundary and commitments listeners, the nudge/partnerUid/pair-code
      // refs and both partner listeners, and stops the sync tickers; startSync() re-creates all of them.
      teardownRoomListeners();
      // Partner View V1 — a signed-out session must never leave the previous
      // account's partner data visible.
      partnerViewShared = null;
      partnerPlanUpdateShared = null;
      if (typeof closePartnerView === 'function') closePartnerView();
      fbRoomRef = null; roomCode = '';
      // No account owns local state now: drop the previous account's entries/settings/plans
      // from memory (its slots stay stored) and make every older listener/callback inert.
      rebindAccountLocalState();
      try { globalThis.ChronaStartup?.accountBound(); } catch { /* measurement only */ }
      // The previous account's Personal Day cache is no longer the active one: recompute everything
      // that derives from it (PlanAuthority, Settings, Today/My Day) so none of it lingers.
      if (typeof globalThis.refreshPersonalDayBoundaryLive === 'function') globalThis.refreshPersonalDayBoundaryLive();
      updateSyncPill('offline', 'signed out');
      updateAuthUI(null);
      document.getElementById('signin-overlay').style.display = 'flex';
    }
  });
}

async function signIn() {
  try {
    if (window.Capacitor?.isNativePlatform()) {
      // Native Android app — use Capacitor Google Auth plugin
      const googleUser = await window.Capacitor.Plugins.GoogleAuth.signIn();
      const credential = firebase.auth.GoogleAuthProvider.credential(
        googleUser.authentication.idToken
      );
      await firebase.auth().signInWithCredential(credential);
    } else {
      // Web browser — use Firebase popup (works in Chrome, Edge, Safari)
      const provider = new firebase.auth.GoogleAuthProvider();
      await firebase.auth().signInWithPopup(provider);
    }
  } catch (err) {
    if (err && err.error !== 'popup_closed_by_user') {
      showToast('Sign-in failed: ' + (err.error || err.message || ''));
    }
  }
}

function signOutUser() {
  if (!confirm('Sign out? Your local data stays on this device.')) return;
  // Remove device presence before signing out
  if (fbDb && roomCode) {
    fbDb.ref(`rooms/${roomCode}/devices/${syncedDeviceId}`).remove();
  }
  firebase.auth().signOut();
}

function updateAuthUI(user) {
  const signedIn  = document.getElementById('auth-signed-in');
  const signedOut = document.getElementById('auth-signed-out');
  if (!signedIn || !signedOut) return;
  if (user) {
    signedIn.style.display = 'block';
    signedOut.style.display = 'none';
    const avatar = document.getElementById('auth-avatar');
    if (user.photoURL) { avatar.src = user.photoURL; avatar.style.display = 'block'; }
    document.getElementById('auth-name').textContent  = user.displayName || '';
    document.getElementById('auth-email').textContent = user.email || '';
  } else {
    signedIn.style.display  = 'none';
    signedOut.style.display = 'block';
  }
}

// ══════════════════════════════════════════════════════
// FIREBASE SYNC
// ══════════════════════════════════════════════════════
function startSync() {
  if (!fbDb) return;
  fbRoomRef = fbDb.ref(`rooms/${roomCode}`);
  _fbRoomRefRoom = roomCode;
  // Everything below is bound to THIS room and THIS local owner. A callback that fires after a
  // switch, sign-out or a later startSync() is stale and must not touch the current state.
  const syncRoom = roomCode;
  const syncGen = ++_syncGeneration;
  const isCurrentSync = () => syncGen === _syncGeneration && syncRoom === roomCode && syncRoom === _localStateOwner;
  _planningSync = { room: syncRoom, heard: new Set(), ready: false, version: 0, loaded: false, link: {}, statsWait: false };
  let pendingBreakState = null;
  // Durability V1 — attach the coarse-life-evidence remote listener/bootstrap alongside the
  // rest of this room's sync. A no-op if that module hasn't loaded (defensive only).
  if (globalThis.CoarseLifeEvidenceSync) globalThis.CoarseLifeEvidenceSync.attach();
  // Personal Day Boundary Live Wiring V1 — attach the boundary revision listener and,
  // only when a boundary is actually enabled, a per-day listener for the current and
  // upcoming operational days. Never a whole-subtree listener over every operational
  // day that has ever existed, and a complete no-op for a legacy account.
  if (globalThis.PersonalDayBoundaryLive) globalThis.PersonalDayBoundaryLive.attachLiveDays();
  // Calendar-Native Plan Identity V1 — the calendar-authority listener (how this device learns a
  // cutover made elsewhere) and, once the account has switched, the calendar plan listeners. Room-
  // and owner-guarded exactly like the boundary/operational bridges; a no-op until a room is joined.
  if (globalThis.CalendarPlanLive) globalThis.CalendarPlanLive.attachLive();
  // Plan-by deadline + intentional off-day sync. Deadlines are ACCOUNT-owned: without this attach a
  // deadline set on another device (or a remote off-day) would never arrive here.
  if (globalThis.PlanByDeadlineSync) globalThis.PlanByDeadlineSync.attachAll();
  // Planning Continuity V1 — ONE whole-subtree listener over rooms/<room>/commitments.
  // Deliberately not per-record: a commitment eight months out must converge as
  // reliably as one tomorrow, and any per-record attach would need a date horizon
  // to decide what to subscribe to.
  if (globalThis.CommitmentsSync) globalThis.CommitmentsSync.attach();
  // Brain Dump + Eisenhower V1 — ONE whole-subtree listener over rooms/<room>/brainDump,
  // for the same reason as commitments: the capture set is small and not bounded to
  // "near today", so no per-record listener needs a date horizon to decide what to attach.
  if (globalThis.BrainDumpSync) globalThis.BrainDumpSync.attach();
  // TASK-084 — Learning Plans and SOPs at uid_<uid>/learning (outside the room; learning-sync.js).
  if (globalThis.LearningSync) globalThis.LearningSync.attach();

  weeklyOnServer = null;
  fbDb.ref('.info/serverTimeOffset').on('value', snap => keepServerTimeOffset(snap.val()));
  fbDb.ref('.info/connected').on('value', snap => {
    if (!isCurrentSync()) return;
    const online = snap.val();
    if (typeof globalThis.timeAckOnConnection === 'function') globalThis.timeAckOnConnection(!!online);
    if (_planningSync) { _planningSync.heard.delete('live'); _planningSync.heard.delete('entries'); _planningSync.link = {}; } // TASK-141: another device may have logged time meanwhile
    if (online) {
      // Every listener is asked again before this read, and the server answers in order. So once it answers, whatever changed
      // while this device was offline has arrived. Nothing is ever stored at this place: a value that this device has written itself
      // and that still waits would be answered from its own copy, before the server says anything.
      Promise.resolve(fbDb.ref(`rooms/${syncRoom}/answered`).once('value')).then(() => { if (isCurrentSync()) { notePlanningSource('live'); publishWhatWaited(); } }, () => {});
      updateSyncPill('connected', 'connected');
      startSyncReconcileTicker();
      deviceRef.set({
        lastSeen: Date.now(),
        name: navigator.userAgent.includes('Mobile') ? '📱 Mobile' : '💻 Desktop'
      });
      // Coherent hydration and immutable staged replay own accounting; SDK cache republish is retired.
      requestAccountingRefresh();
      syncSettings();
      publishSharedAccountability(); // app/auth session initializes — ensure a current payload exists
      // Durability V1 — retry any coarse-life-evidence push that failed while offline.
      // pushAllLocal() diffs against the last remote snapshot it saw, so this is a no-op
      // once everything is already converged.
      if (globalThis.CoarseLifeEvidenceSync) globalThis.CoarseLifeEvidenceSync.pushAllLocal();
      // Personal Day Boundary Live Wiring V1 — retry any boundary revision or
      // operational plan write made while offline. Both diff against what remote
      // already holds, so this is a no-op once converged.
      if (globalThis.PersonalDayBoundaryLive) globalThis.PersonalDayBoundaryLive.pushAllLocal();
      // Calendar-Native Plan Identity V1 — re-push the cutover fact and EVERY calendar plan held
      // locally (each push is a transaction that merges against remote: a no-op once converged),
      // and the Plan-by deadline history / off-days written while offline.
      if (globalThis.CalendarPlanLive) globalThis.CalendarPlanLive.pushAllLocal();
      if (globalThis.PlanByDeadlineSync) { globalThis.PlanByDeadlineSync.pushAllDeadlines(); globalThis.PlanByDeadlineSync.pushAllOffDays(); }
      // Planning Continuity V1 — drain any commitment write made while offline. Keyed
      // on the RECORD SET, never on a date range, so a future-dated offline write can
      // never remain unsynced forever. A no-op once converged.
      if (globalThis.CommitmentsSync) globalThis.CommitmentsSync.pushAllLocal();
      // Brain Dump + Eisenhower V1 — retry any capture/triage/disposition write made
      // while offline. Keyed on the record set, never a date range. A no-op once converged.
      if (globalThis.BrainDumpSync) globalThis.BrainDumpSync.pushAllLocal();
      if (globalThis.LearningSync) globalThis.LearningSync.pushAllLocal();
    } else {
      stopSyncReconcileTicker();
      const pill = document.getElementById('sync-pill');
      if (pill && pill.classList.contains('connected')) {
        updateSyncPill('syncing', 'offline · data saved locally');
      }
    }
  });

  // Clean up any stale devices (last seen > 30 min ago) before registering
  fbDb.ref(`rooms/${roomCode}/devices`).once('value', snap => {
    const devs = snap.val() || {};
    const cutoff = Date.now() - 30 * 60 * 1000;
    Object.entries(devs).forEach(([id, d]) => {
      if (id !== syncedDeviceId && d.lastSeen && d.lastSeen < cutoff) {
        fbDb.ref(`rooms/${roomCode}/devices/${id}`).remove();
      }
    });
  });
  const deviceRef = fbDb.ref(`rooms/${roomCode}/devices/${syncedDeviceId}`);
  deviceRef.set({
    lastSeen: Date.now(),
    name: navigator.userAgent.includes('Mobile') ? '📱 Mobile' : '💻 Desktop'
  });
  deviceRef.onDisconnect().remove();

  fbDb.ref(`rooms/${roomCode}/timer`).on('value', snap => {
    if (!isCurrentSync()) return;
    if (typeof _accountingRawTimer !== 'undefined') _accountingRawTimer = cloneUndoValue(snap.val() || null);
    window._accountingSourcesSeen.add('timer');
    requestAccountingRefresh();
  });

  fbDb.ref(`rooms/${roomCode}/entries`).on('value', snap => {
    if (!isCurrentSync()) return;
    if (typeof _accountingRawEntries !== 'undefined') _accountingRawEntries = cloneUndoValue(snap.val() || {});
    window._accountingSourcesSeen.add('entries');
    if (_planningSync) { _planningSync.heard.delete('entries'); _planningSync.link = {}; } // TASK-141: something new, so what is here is old until a read that starts now
    requestAccountingRefresh();
  });

  fbDb.ref(`rooms/${roomCode}/intention`).on('value', snap => {
    const val = snap.val();
    if (val && val !== intention) { intention = val; document.getElementById('intention').value = intention; persist(); }
  });

  fbDb.ref(`rooms/${roomCode}/settings`).on('value', snap => {
    if (!isCurrentSync()) return;
    const first = !_planningSync?.heard.has('settings');
    const changed = applyRemoteSettings(snap.val());
    _planningSync?.heard.add('settings');
    if (first) showSettingsNotice();
    try {
      if (changed) {
        renderToday();
        renderSettings();
      }
    } finally { // an error on the screen must not stop the sharing with the partner
      if (changed || first) publishSharedAccountability(); // account timezone may have changed on another device
      planningSourcesChanged();
    }
  });

  fbDb.ref(`rooms/${roomCode}/templates`).on('value', snap => {
    if (!isCurrentSync()) return;
    _templatesHeard = snap;
    fbDb.ref(`rooms/${syncRoom}/templatesSavedAt`).once('value').then(stampSnap => {
      if (!isCurrentSync() || _templatesHeard !== snap) return;
      const changed = applyRemoteTemplates(snap.val(), stampSnap.val());
      if (changed) {
        _todayRenderKey = '__FORCE__';
        renderToday();
        renderSettings();
      }
    });
  });

  fbDb.ref(`rooms/${roomCode}/reviews`).on('value', snap => {
    if (!isCurrentSync()) return;
    const val = snap.val();
    if (!val) return;
    let changed = false;
    Object.entries(val).forEach(([date, review]) => {
      if (!reviews[date] || (review._savedAt || 0) > (reviews[date]._savedAt || 0)) {
        reviews[date] = review;
        changed = true;
      }
    });
    if (changed) { setAccountLocal('ta3-reviews', JSON.stringify(reviews)); renderToday(); }
  });

  // Plan conflicts are resolved only by the canonical model. If it is not ready yet,
  // preserve the local date plan and defer the remote candidate for canonical replay.
  fbDb.ref(`rooms/${roomCode}/plans`).on('value', snap => {
    if (!isCurrentSync()) return;
    const val = snap.val();
    if (!val) { notePlanningSource('plans'); return; }
    let changed = false;
    Object.entries(val).forEach(([date, remote]) => {
      if (!remote) return;
      const local = plans[date];
      let merged;
      if (globalThis.PlanTomorrowModel) {
        merged = globalThis.PlanTomorrowModel.mergeDatePlans(local, remote, date);
      } else if (!local) {
        merged = JSON.parse(JSON.stringify(remote));
      } else {
        pendingPlanRemoteByDate.set(date, JSON.parse(JSON.stringify(remote)));
        merged = local.preparation == null && remote.preparation != null
          ? { ...local, preparation: JSON.parse(JSON.stringify(remote.preparation)) }
          : local;
      }
      if (JSON.stringify(local || null) !== JSON.stringify(merged)) changed = true;
      plans[date] = merged;
    });
    if (changed) keepRemoteCopy('ta3-plans', JSON.stringify(plans));
    try {
      if (changed) {
        globalThis.PlanAuthority?.invalidate();
        if (typeof syncCommitmentFromPlan === 'function') syncCommitmentFromPlan();
        renderToday();
        publishSharedAccountability(); // cross-device plan change (add/edit/delete/done/prepare-tomorrow)
      }
    } finally { notePlanningSource('plans'); }
  });

  // Brain Dump promotion fence: a fenced item lives at its own stable child of planFences/<dateKey>, never
  // inside plans/<dateKey>/items (plan-item-origin.js). Folded into the one local array with the fenced-item
  // merge (a tombstone is monotonic), never last-writer-wins.
  fbDb.ref(`rooms/${roomCode}/planFences`).on('value', snap => {
    if (!isCurrentSync()) return;
    const val = snap.val();
    try { if (val && typeof val === 'object') applyRemoteFencedLegacyItems(val); }
    finally { notePlanningSource('planFences'); }
  });

  fbDb.ref(`rooms/${roomCode}/weeklyReviews`).on('value', snap => {
    if (!isCurrentSync()) return;
    const val = snap.val();
    weeklyOnServer = val || {};
    if (!val) return;
    let changed = false;
    Object.entries(val).forEach(([week, review]) => {
      const merged = mergeWeeklyRecord(weeklyReviews[week], review);
      if (merged !== weeklyReviews[week]) {
        weeklyReviews[week] = merged;
        changed = true;
      }
    });
    if (changed) { setAccountLocal('ta3-weekly-reviews', JSON.stringify(weeklyReviews)); }
  });

  fbDb.ref(`rooms/${roomCode}/focusRedemptions`).on('value', () => {
    if (!isCurrentSync()) return;
    requestAccountingRefresh();
  });

  fbDb.ref(`rooms/${roomCode}/devices`).on('value', snap => {
    connectedDevices = snap.val() || {};
    updateSyncUI();
  });

  fbDb.ref(`rooms/${roomCode}/breakState`).on('value', snap => {
    if (!isCurrentSync()) return;
    if (typeof _accountingRawBreak !== 'undefined') _accountingRawBreak = cloneUndoValue(snap.val() || null);
    window._accountingSourcesSeen.add('breakState');
    requestAccountingRefresh();
  });

  fbDb.ref(`rooms/${roomCode}/awayState`).on('value', snap => {
    if (!isCurrentSync()) return;
    if (typeof _accountingRawAway !== 'undefined') _accountingRawAway = cloneUndoValue(snap.val() || null);
    window._accountingSourcesSeen.add('awayState');
    requestAccountingRefresh();
  });

  // Listen for incoming nudges (ignore any that are older than 30s to skip history on connect)
  if (_nudgesRef) _nudgesRef.off();
  const nudgeUid = currentUser.uid;
  const nudgeReceiptKey = `ta3-nudge-seen:${nudgeUid}`;
  if (!_nudgeReceipts.has(nudgeUid)) {
    let saved = [];
    try { saved = JSON.parse(globalThis.sessionStorage.getItem(nudgeReceiptKey) || '[]'); } catch { /* memory guard still works */ }
    _nudgeReceipts.set(nudgeUid, new Set(Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : []));
  }
  const seenNudges = _nudgeReceipts.get(nudgeUid);
  const nudgesRef = fbDb.ref(`uid_${nudgeUid}/nudges`);
  _nudgesRef = nudgesRef;
  nudgesRef.on('child_added', snap => {
    if (!isCurrentSync() || currentUser?.uid !== nudgeUid || _nudgesRef !== nudgesRef) return;
    if (seenNudges.has(snap.key)) return;
    // A denied optimistic remove restores this child and emits child_added again. Mark FIRST;
    // retain the receipt across reattachment/account switches, including failed cleanup.
    seenNudges.add(snap.key);
    try { globalThis.sessionStorage.setItem(nudgeReceiptKey, JSON.stringify([...seenNudges])); } catch { /* memory guard still works */ }
    const nudge = snap.val();
    if (nudge && Number.isFinite(nudge.ts) && nudge.ts > 0 && Date.now() - nudge.ts <= NUDGE_MAX_AGE_MS) {
      showToast(`💪 ${nudge.from || 'Your partner'} is cheering you on!`);
    }
    snap.ref.remove().catch(err => console.warn('Nudge cleanup failed', err));
  });

  // Watch for partner connecting (handles the code-generator side who never calls connectPartner)
  _partnerUidRef = fbDb.ref(`uid_${currentUser.uid}/partnerUid`);
  _partnerUidRef.on('value', snap => {
    const remotePartnerUid = snap.val();
    const localPartnerUid = localStorage.getItem('ta3-partner-uid');
    if (!remotePartnerUid) dropSharingNotice(); // removed, here or on another device
    if (remotePartnerUid) {
      const justLinked = remotePartnerUid !== localPartnerUid;
      if (justLinked) {
        localStorage.setItem('ta3-partner-uid', remotePartnerUid);
        showSettingsNotice(); // a sharing message waits until a partner is known
      }
      if (!_partnerListener) initPartnerListener(remotePartnerUid);
      if (!_partnerSharedListener) initPartnerSharedListener(remotePartnerUid);
      // Wife/Shared Accountability V1 — publish trigger: partner link becomes active.
      // publishSharedAccountability() dedupes on content, so this is a no-op if we
      // already have a current payload out.
      publishSharedAccountability();
      if (typeof renderPartnerSettings === 'function') renderPartnerSettings();
    } else if (localPartnerUid) {
      // Partner was removed from the other side
      localStorage.removeItem('ta3-partner-uid');
      localStorage.removeItem('ta3-pair-code');
      partnerData = null;
      partnerShared = null;
      if (_partnerListener) { _partnerListener.off(); _partnerListener = null; }
      if (_partnerSharedListener) { _partnerSharedListener.off(); _partnerSharedListener = null; }
      if (typeof renderPartnerCard === 'function') renderPartnerCard();
      if (typeof renderPartnerSettings === 'function') renderPartnerSettings();
    }
  });

  // Shared Access Hardening V1 — resume watching an outstanding pair code (the
  // creator side waits here for a partner to join; both sides watch for teardown).
  watchPairCode();

  startSyncDetailAgeTicker();
  updateSyncPill('connected', 'connected');
  requestAccountingRefresh().then(confirmed => {
    if (!confirmed || !isCurrentSync() || accountingHasPending()) return;
    setAccountLocal('ta3-last-sync', Date.now());
    showToast('Synced ✓');
  });
}

async function forceSyncNow() {
  const ref = ownedRoomRef(), generation = _syncGeneration;
  if (!ref) { showToast('Sign in to sync first'); return false; }
  const current = () => ownedRoomRef() === ref && generation === _syncGeneration;
  const btn = document.getElementById('sync-now-btn');
  if (btn) btn.disabled = true;
  updateSyncPill('syncing', 'syncing...');
  const heard = _templatesHeard;
  try {
    const [confirmed, settingsSnap, templatesSnap, stampSnap] = await Promise.all([
      syncAccountingCompatibility('forceSyncNow'), ref.child('settings').once('value'),
      ref.child('templates').once('value'), ref.child('templatesSavedAt').once('value')
    ]);
    if (!current()) return false;
    const settingsChanged = applyRemoteSettings(settingsSnap.val());
    const templatesChanged = _templatesHeard === heard && applyRemoteTemplates(templatesSnap.val(), stampSnap.val());
    const sent = await Promise.all([syncSettings(), syncTemplates()]);
    if (!current()) return false;
    if (settingsChanged || templatesChanged) { persist(); scheduleRenderToday(); renderSettings(); }
    if (sent.includes(false)) { updateSyncPill('syncing', 'sync retry needed'); return false; } // the reason was just said
    // A refresh that began since (another device saved) is not this person's work: it is no reason to say that something waits.
    if (!confirmed || accountingHasPending() && !accountingOnlyReads()) {
      updateSyncPill('syncing', 'accounting pending'); showToast('Sync checked; original accounting work remains pending'); return false;
    }
    setAccountLocal('ta3-last-sync', Date.now());
    updateSyncPill('connected', 'synced'); showToast('Sync checked'); return true;
  } catch (err) {
    if (current()) { notifySyncWriteFailed(err); updateSyncPill('syncing', 'sync retry needed'); }
    return false;
  } finally { if (current() && btn) btn.disabled = false; }
}

async function reconcileRemoteActiveState() {
  const ref = ownedRoomRef(), generation = _syncGeneration;
  if (!ref || _syncReconcileInFlight && _syncReconcileInFlight.generation === generation) return false;
  const flight = { generation }; _syncReconcileInFlight = flight;
  try {
    const confirmed = await requestAccountingRefresh();
    if (ownedRoomRef() !== ref || generation !== _syncGeneration) return false;
    if (confirmed && !accountingHasPending()) setAccountLocal('ta3-last-sync', Date.now());
    return confirmed;
  } catch (err) {
    if (ownedRoomRef() === ref && generation === _syncGeneration) notifySyncWriteFailed(err);
    return false;
  } finally { if (_syncReconcileInFlight === flight) _syncReconcileInFlight = false; }
}

function syncDeviceLabel(deviceId, fallback) {
  if (!deviceId) return 'other device';
  if (deviceId === syncedDeviceId) return 'this device';
  if (fallback) return fallback;
  const device = connectedDevices && connectedDevices[deviceId];
  return (device && device.name) || 'other device';
}

function syncAgeLabel(ts) {
  if (!ts) return 'now';
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (sec < 5) return 'now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  return `${min}m ago`;
}

function updateTimerSyncDetail(data, stateLabel, kind = 'timer') {
  _lastTimerSyncDetail = { data: { ...data }, stateLabel };
  recordSyncEvent(kind, data || {}, stateLabel);
  renderTimerSyncDetail();
}

function renderTimerSyncDetail() {
  const el = document.getElementById('sync-detail-label');
  if (!el || !_lastTimerSyncDetail) return false;
  const { data, stateLabel } = _lastTimerSyncDetail;
  const device = syncDeviceLabel(data.updatedBy || data.ownerDeviceId, data.deviceName);
  const ownerName = data.ownerDeviceId
    ? syncDeviceLabel(data.ownerDeviceId, data.ownerDeviceId === data.updatedBy ? data.deviceName : null)
    : 'none';
  const source = data.updatedBy === syncedDeviceId ? 'cloud heard this device' : `cloud heard ${device}`;
  el.textContent = `${source} ${syncAgeLabel(data.updatedAt)} · owner: ${ownerName} · ${stateLabel}`;
  return true;
}

function startSyncDetailAgeTicker() {
  if (_syncDetailAgeTicker) return;
  _syncDetailAgeTicker = setInterval(() => {
    renderTimerSyncDetail();
    renderSyncEventLog();
  }, 15000);
}

function stopSyncDetailAgeTicker() {
  if (!_syncDetailAgeTicker) return;
  clearInterval(_syncDetailAgeTicker);
  _syncDetailAgeTicker = null;
}

function startSyncReconcileTicker() {
  if (_syncReconcileTicker) return;
  _syncReconcileTicker = setInterval(() => {
    reconcileRemoteActiveState();
  }, SYNC_RECONCILE_MS);
}

function stopSyncReconcileTicker() {
  if (!_syncReconcileTicker) return;
  clearInterval(_syncReconcileTicker);
  _syncReconcileTicker = null;
}

function isLocalFocusTimerActive() {
  return typeof pomodoroPhase !== 'undefined'
    && pomodoroPhase !== 'idle'
    && timerOwnerDeviceId === syncedDeviceId;
}

let _accountingRefreshTask = null;
let _accountingRefreshAgain = false;
function requestAccountingRefresh() {
  _accountingRefreshAgain = true;
  if (_accountingRefreshTask) return _accountingRefreshTask;
  const owner = _localStateOwner, generation = _syncGeneration;
  _accountingRefreshTask = Promise.resolve().then(async () => {
    let result = false;
    do {
      _accountingRefreshAgain = false;
      if (owner !== _localStateOwner || generation !== _syncGeneration) { _accountingRefreshAgain = true; break; }
      if (typeof globalThis.hydrateAccounting !== 'function') throw Error('Accounting coordinator unavailable');
      const pending = accountingHasPending();
      result = await globalThis.hydrateAccounting();
      // An echo/new generation arriving during a command still requires its own coherent read.
      if (pending && !accountingHasPending()) _accountingRefreshAgain = true;
    } while (_accountingRefreshAgain);
    return result;
  }).catch(error => {
    console.warn('[accounting] confirmed refresh retained', error.message);
    return false;
  }).finally(() => {
    _accountingRefreshTask = null;
    if (typeof renderTimeAckStatus === 'function') renderTimeAckStatus();
    if (_accountingRefreshAgain) requestAccountingRefresh();
  });
  return _accountingRefreshTask;
}

function syncLocalActiveTimerState() {
  if (!ownedRoomRef()) return false;
  return requestAccountingRefresh();
}

function syncAwayState({ active = awayActive, label = awayLabel, startedAt = awayStartTime, ownerRoom = _awayStateOwner } = {}) {
  const requested = { active, label, startedAt, ownerRoom };
  const matches = active === awayActive && (!active || label === awayLabel && startedAt === awayStartTime && ownerRoom === _awayStateOwner);
  return typeof syncAccountingCompatibility === 'function'
    ? syncAccountingCompatibility('syncAwayState', requested, matches) : Promise.resolve(false);
}

function syncLocalActiveAwayState() {
  if (!awayActive || !awayStateOwnedByCurrentAccount()) return false;
  return syncAwayState();
}

function syncBreakState({ active = breakActive, startedAt = breakStartTs, endsAt = breakEndsAt, ownerRoom = _breakStateOwner } = {}) {
  const requested = { active, startedAt, endsAt, ownerRoom };
  const matches = active === breakActive && (!active || startedAt === breakStartTs && endsAt === breakEndsAt && ownerRoom === _breakStateOwner);
  return typeof syncAccountingCompatibility === 'function'
    ? syncAccountingCompatibility('syncBreakState', requested, matches) : Promise.resolve(false);
}

function syncLocalActiveBreakState() {
  if (!breakActive || !breakStateOwnedByCurrentAccount() || _breakStartedBy !== syncedDeviceId) return false;
  return syncBreakState();
}

function applyRemoteBreakState(data, sourceRoom = _localStateOwner) {
  if (!data || sourceRoom !== roomCode || sourceRoom !== _localStateOwner) return false;
  return requestAccountingRefresh();
}

function applyRemoteTimerState(data, sourceRoom = _localStateOwner) {
  if (!data || sourceRoom !== roomCode || sourceRoom !== _localStateOwner) return false;
  return requestAccountingRefresh();
}

function applyRemoteAwayState(data, sourceRoom = _localStateOwner) {
  if (!data || sourceRoom !== roomCode || sourceRoom !== _localStateOwner) return false;
  return requestAccountingRefresh();
}

/** The timer node syncTimerState() publishes for `extra` right now. An acknowledged Undo freezes
 *  its proposed cursor publication with the same builder, so no timer field is computed twice. */
function buildTimerPublication(extra = {}, ownerRoom = extra.ownerRoom || _timerStateOwner,
  frame = { running, totalSecs, remaining, currentTask, lastTaskForRepeat, taskStartTime, blockStartTime,
    timerStartedAt, trackingStartedAt, timerOwnerDeviceId }, now = Date.now()) {
  const { running, totalSecs, remaining, currentTask, lastTaskForRepeat, taskStartTime, blockStartTime,
    timerStartedAt, trackingStartedAt, timerOwnerDeviceId } = frame;
  const isStopped = !!extra.stopped;
  const hasExplicitRunning = Object.prototype.hasOwnProperty.call(extra, 'running');
  const isRunning = isStopped ? false : (hasExplicitRunning ? !!extra.running : running);
  const intervalSecs = extra.intervalSecs || totalSecs;
  const startedAt = Object.prototype.hasOwnProperty.call(extra, 'startedAt')
    ? extra.startedAt
    : (isRunning ? now - (intervalSecs - remaining) * 1000 : null);
  const taskAnchor = extra.taskStartTime || taskStartTime || blockStartTime || timerStartedAt || startedAt || now;
  const blockAnchor = extra.blockStartTime || blockStartTime || taskStartTime || timerStartedAt || startedAt || now;
  const lastTask = Object.prototype.hasOwnProperty.call(extra, 'lastTask')
    ? extra.lastTask
    : (currentTask || lastTaskForRepeat || null);
  const timer = {
    lastTask,
    running: isRunning,
    stopped: isStopped,
    intervalSecs,
    startedAt: isRunning ? startedAt : null,
    taskStartTime: isRunning ? taskAnchor : null,
    trackingStartedAt: isRunning ? trackingStartedAt : null,
    blockStartTime: isRunning ? blockAnchor : null,
    pausedRemaining: isRunning || isStopped ? null : remaining,
    ownerDeviceId: isStopped ? null : (extra.ownerDeviceId || timerOwnerDeviceId || null),
    mode: extra.mode || null,
    focusPhase: extra.focusPhase || null,
    takeover: !!extra.takeover,
    updatedAt: now,
    updatedBy: syncedDeviceId,
    deviceName: navigator.userAgent.includes('Mobile') ? 'phone' : 'PC'
  };
  timer.ownerRoom = ownerRoom;
  return timer;
}

function syncTimerState(extra = {}) {
  const matches = Object.keys(extra).every(key => key === 'stateLabel' || key === 'ownerRoom' && extra[key] === roomCode);
  return typeof syncAccountingCompatibility === 'function'
    ? syncAccountingCompatibility('syncTimerState', cloneUndoValue(extra), matches) : Promise.resolve(false);
}

function resolveEntrySync(local, remote, nowTs = Date.now()) {
  if (!remote || !remote.id) return { action: 'skip' };
  const remoteEntry = remote.updatedAt ? remote : { ...remote, updatedAt: remote.ts || nowTs };
  if (!local) {
    return remoteEntry.deleted ? { action: 'skip' } : { action: 'add', entry: remoteEntry };
  }
  if (local.deleted && !remoteEntry.deleted) {
    const remoteV = remoteEntry.updatedAt || remoteEntry.ts || 0;
    const localV = local.updatedAt || local.ts || 0;
    if (remoteEntry.undoRestoredAt && remoteV > localV) return { action: 'replace', entry: remoteEntry };
    return { action: 'keep-local' };
  }
  if (!local.deleted && remoteEntry.deleted) return { action: 'replace', entry: remoteEntry };
  const remoteV = remoteEntry.updatedAt || remoteEntry.ts || 0;
  const localV  = local.updatedAt || local.ts || 0;
  return remoteV > localV ? { action: 'replace', entry: remoteEntry } : { action: 'keep-local' };
}

let _lastSyncErrorToastAt = 0;
function notifySyncWriteFailed(err) {
  console.warn('Sync write failed', err);
  const now = Date.now();
  if (now - _lastSyncErrorToastAt < 30000) return;
  _lastSyncErrorToastAt = now;
  if (typeof showToast === 'function') showToast('Sync failed — saved locally');
}

function syncEntries() {
  return typeof syncAccountingCompatibility === 'function'
    ? syncAccountingCompatibility('syncEntries') : Promise.resolve(false);
}

function syncFocusRedemptions() {
  return typeof syncAccountingCompatibility === 'function'
    ? syncAccountingCompatibility('syncFocusRedemptions') : Promise.resolve(false);
}

function publishPublicStats() {
  if (!fbDb || !currentUser) return;
  const todayE = getTodayEntries().filter(e => !e.missed && !e.deleted);
  const todayKey = getDateInTZ(Date.now(), settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone);
  const deepMinsToday = typeof sumEnergyMinutes === 'function'
    ? sumEnergyMinutes(todayE, 'deep', todayKey)
    : todayE.filter(e => e.energy === 'deep').reduce((s, e) => s + (e.blockIntervalMin || settings.intervalMin || 30), 0);
  const deepHrsToday = +(deepMinsToday / 60).toFixed(1);
  // Deep-work streak intentionally excluded (motivation-pressure-cleanup-v1): a
  // consecutive-day streak is not a shared performance signal. Older payloads may
  // still carry `streak`; renderPartnerCard() no longer reads it.
  if (!partnerEntriesKnown()) { if (_planningSync) _planningSync.statsWait = true; } // sent when they are
  else fbDb.ref(`uid_${currentUser.uid}/public`).set({
    deepHrsToday,
    name: currentUser.displayName || currentUser.email?.split('@')[0] || 'Partner',
    avatar: settings.avatar || '👤',
    dateKey: toDateKey(new Date()),
    updatedAt: Date.now()
  });
  publishSharedAccountability();
}

let partnerShared = null; // Wife/Shared Accountability V1 — validated live projection from the partner's `/shared` node
let partnerViewShared = null; // Partner View V1 — validated live projection from the partner's `/shared/partnerView` node
let partnerPlanUpdateShared = null; // TASK-067 — validated plan-only refresh from the partner's `/shared/planUpdate` node
let _lastSharedPayloadSignature = null; // write-dedupe: content-only signature of the last payload we actually wrote
let _lastSharedPlanningSignature = null; // the same for its planning numbers, which are sent only when they are known (TASK-107)

// ── Planning numbers: known, or not yet (TASK-107) ──
// The numbers are worked out from the account's whole plan history. On a new phone or browser that history arrives record by
// record, and each step would give another, wrong number. So they count as known only when every source below has answered for
// THIS room. An empty answer is an answer: an account without plans gets there too.

/** Are all stored plans, deadlines and settings of the joined account on this device, and up to date since the last connect? */
function planStoresLoaded() {
  const sync = _planningSync;
  if (!sync || sync.room !== roomCode || sync.room !== _localStateOwner) return false;
  if (!['settings', 'plans', 'planFences', 'live'].every(source => sync.heard.has(source))) return false;
  if (pendingPlanRemoteByDate.size || pendingFenceRemoteByDate.size) return false;
  if ([globalThis.PersonalDayBoundarySync, globalThis.CalendarPlanSync].some(source => source?.historyKept?.() === false)) return false; // storage full
  const authority = globalThis.PlanAuthority?.authorityState?.();
  return globalThis.PersonalDayBoundaryLive?.syncState?.() === 'synced'
    && !!globalThis.OperationalPlanSync?.historyLoaded() && !!globalThis.PlanByDeadlineSync?.historyLoaded()
    && (authority === 'legacy' || (authority === 'calendar' && !!globalThis.CalendarPlanSync?.historyLoaded()));
}

/** May the planning numbers be sent to the partner now? Also needed: the server's answer about tasks finished after their day.
 *  Without it they would be sent as "not done". */
function planningMayBeSent() {
  if (!planStoresLoaded()) return false;
  try { return !!globalThis.TaskCompletions?.checked(globalThis.PlanAuthority.rawStaleUnfinished().items); } catch { return false; }
}

function planningHistoryHeldBefore() {
  try { return localStorage.getItem(`${PLANNING_HISTORY_KEY}:${roomCode}`) === '1'; } catch { return false; }
}

/** For the own screen: 'loaded' (also without an account), 'cached' when this device held everything before, else 'loading'. */
function planningHistoryState() {
  if (!roomCode || !_planningSync || planStoresLoaded()) return 'loaded';
  return planningHistoryHeldBefore() ? 'cached' : 'loading';
}
globalThis.planningHistoryState = planningHistoryState;

function notePlanningSource(source) {
  _planningSync?.heard.add(source);
  planningSourcesChanged();
}

/** Called when a source has answered. Shows and sends the numbers at the moment they become known, not once per record. */
function planningSourcesChanged() {
  const sync = _planningSync;
  if (!sync) return;
  const loaded = planStoresLoaded();
  if (loaded && !sync.loaded) {
    sync.loaded = true;
    if (!planningHistoryHeldBefore()) {
      try { localStorage.setItem(`${PLANNING_HISTORY_KEY}:${sync.room}`, '1'); } catch { /* the next start says "loading" again */ }
      globalThis.PlanAuthority?.invalidate();
      globalThis.refreshAuthoritativePlanSurfaces?.();
      globalThis.HouseholdMyDay?.refresh();
    }
  }
  if (settings.partnerShareDailyTasks !== true || !localStorage.getItem('ta3-partner-uid')) return;
  const ready = loaded && planningMayBeSent(), version = globalThis.TaskCompletions?.settledVersion() ?? 0;
  const news = ready && (!sync.ready || sync.version !== version);
  sync.ready = ready; sync.version = version;
  if (news) publishSharedAccountability();
}
globalThis.planningSourcesChanged = planningSourcesChanged;
globalThis.addEventListener?.('load', planningSourcesChanged); // the modules that answer are loaded by then

/** Have these answered for the signed-in account, in this sign-in and since the last connect? Without a running sync: no. */
function sharingChoiceHeard(sources) {
  const sync = _planningSync;
  return !!sync && sync.room === `uid_${currentUser?.uid}` && sync.room === roomCode && sync.room === _localStateOwner
    && sources.every(source => sync.heard.has(source));
}

/**
 * TASK-141: are the entries on this device those of the account on the server? Until then they can be none (a new device) or an older copy,
 * and the partner would get a total that is too low. Yes when a read of the server was applied on this connection and after the last change of the entries (partnerEntriesLoaded()).
 * A device that cannot keep such a read (its storage is full) may still show exactly what the server's listener sent it: also yes.
 */
function partnerEntriesKnown() {
  if (sharingChoiceHeard(['entries'])) return true;
  if (!sharingChoiceHeard(['live']) || !window._accountingSourcesSeen?.has('entries') || typeof _accountingRawEntries === 'undefined') return false;
  const same = list => list.filter(e => e && !e.deleted).map(e => JSON.stringify([String(e.id), e.tsStart, e.ts, e.blockIntervalMin, e.energy, e.activity])).sort().join();
  return same(entries) === same(Object.values(_accountingRawEntries || {}));
}

/** Called when a server read of the entries was applied (index.html). `link`: what was known when that read was started; a reconnect or a change of the entries needs a new one. */
function partnerEntriesLoaded(link) {
  const sync = _planningSync;
  if (!link || sync?.link !== link || sync.heard.has('entries')) return;
  sync.heard.add('entries');
  publishWhatWaited();
}
function publishWhatWaited() {
  if (!_planningSync?.statsWait) return publishSharedAccountability();
  _planningSync.statsWait = false; publishPublicStats();
}

let _sharedDaySending = null; // the send of the day that has no answer yet; `again`: something newer waits for it
let _ownSharedRef = null;     // the own record, followed while the day is shared

/**
 * Sends a record with the day in it. The Firebase SDK keeps a set() or update() without an answer and sends it again by itself when the
 * connection is back, before this device can hear that sharing was turned OFF on another one. A transaction that was sent is never
 * repeated: it fails, and after the reconnect the day is sent only once the choice was heard. The server also refuses it when the
 * record is no longer the one it was made for; then the choice is looked at again.
 */
function sendSharedDay(make, signature) {
  const uid = currentUser.uid, ref = fbDb.ref(`uid_${uid}/shared`), sending = _sharedDaySending = { again: false };
  if (_ownSharedRef?.uid !== uid) { // with the record known, a transaction needs one message, like a set(): closing the app right after a change loses nothing
    _ownSharedRef?.ref.off('value', _ownSharedRef.heard);
    const own = _ownSharedRef = { uid, ref, heard() {} };
    ref.on('value', own.heard, () => { if (_ownSharedRef === own) _ownSharedRef = null; }); // signed out
  }
  const mayGo = () => currentUser?.uid === uid && settings.partnerShareDailyTasks === true && sharingChoiceHeard(['settings', 'live']) && partnerEntriesKnown();
  new Promise(resolve => resolve(ref.transaction(stored => mayGo() ? make(stored) : undefined))).then(({ committed }) => committed, err => {
    console.warn('Shared accountability publish failed', err);
    return false;
  }).then(sent => {
    if (!sent && _lastSharedPayloadSignature === signature) _lastSharedPayloadSignature = _lastSharedPlanningSignature = null; // allow a retry on the next trigger
    if (_sharedDaySending !== sending) return;
    _sharedDaySending = null;
    if (sending.again) publishSharedAccountability();
  });
}

/**
 * Wife/Shared Accountability V1 — builds and (if changed) publishes the allowlisted
 * `/shared` projection. Event-driven: called from discrete plan/entry/settings/link
 * mutations, never from a timer tick. Gated on having a linked partner at all (data
 * minimization) and deduped on content so re-renders and remote echoes of our own
 * writes never cause a repeat write.
 */
function publishSharedAccountability() {
  if (!fbDb || !currentUser) return;
  if (!localStorage.getItem('ta3-partner-uid')) return; // no linked partner — nothing to publish
  const M = globalThis.SharedAccountabilityModel;
  if (!M) return; // model module not loaded yet; the next trigger will retry
  const sharing = settings.partnerShareDailyTasks;
  // A new device does not know yet whether the daily list is shared. Sending now would say "not shared" and remove the list and
  // the numbers. The settings listener publishes as soon as it has answered.
  if (sharing === undefined && !sharingChoiceHeard(['settings'])) return;
  // While ON is the choice, any device may send the day. So what this one sent with OFF before says nothing any more, also when it sends nothing itself now.
  if (sharing === true && _lastSharedPayloadSignature?.startsWith('off|')) _lastSharedPayloadSignature = null;
  // ON can be an old copy: it may have been turned off on another device while this one was closed or offline. So the list is sent
  // only after the server's choice has arrived; 'live' publishes then (TASK-123). Also before startSync(): restoring the time record publishes.
  if (sharing === true && !sharingChoiceHeard(['settings', 'live'])) return;
  if (!partnerEntriesKnown()) { // TASK-141: no total, timeline or task state before her entries are here; partnerEntriesLoaded() publishes then
    if (sharing === true || _lastSharedPayloadSignature?.startsWith('off|')) return;
    // OFF never waits: this only removes the day. The total that is there stays, with its own date.
    const before = _lastSharedPayloadSignature;
    _lastSharedPayloadSignature = 'off|only the day removed';
    new Promise(resolve => resolve(fbDb.ref(`uid_${currentUser.uid}/shared`).update({ planUpdate: null, 'today/priorities': null,
      'partnerView/today': null, 'partnerView/tomorrow': null, 'partnerView/previousDay': null, 'partnerView/planning': null }))).catch(err => {
      if (_lastSharedPayloadSignature === 'off|only the day removed') _lastSharedPayloadSignature = before; // allow a retry on the next trigger
      console.warn('Shared accountability publish failed', err);
    });
    return;
  }
  const PT = globalThis.PlanTomorrowModel;
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const todayKey = getDateInTZ(Date.now(), tz);

  // Partner View's "today" and "tomorrow" are the CURRENT and UPCOMING
  // authoritative personal days — never a calendar-date plan lookup. For an
  // account that never enabled a boundary these resolve to today's and
  // tomorrow's calendar plans, exactly as before.
  const currentTarget = typeof currentPlanReadTarget === 'function'
    ? currentPlanReadTarget()
    : (typeof currentPlanTarget === 'function' ? currentPlanTarget() : null);
  const upcomingTarget = typeof upcomingPlanReadTarget === 'function'
    ? upcomingPlanReadTarget()
    : (typeof upcomingPlanTarget === 'function' ? upcomingPlanTarget() : null);
  // Planning Continuity V1: PRIORITIES only. SharedAccountabilityModel applies a
  // blind .slice(0, MAX_SHARED_PRIORITIES) privacy belt, so a mixed list would
  // publish an arbitrary three. Secondary planned tasks and scheduled commitments
  // are never shared in V1.
  const rawItems = currentTarget && typeof planPriorityItemsFor === 'function'
    ? planPriorityItemsFor(currentTarget)
    : (currentTarget ? planItemsFor(currentTarget) : []);
  const todayItems = rawItems.map(item => {
    const minutes = planTrackedMinFor(currentTarget, item.task, item.id);
    return { title: item.task, status: M.deriveTodayItemStatus(item, minutes) };
  });

  let prepStatus = 'not-prepared';
  if (upcomingTarget && globalThis.PlanAuthority) {
    prepStatus = M.deriveTomorrowPrepStatus(globalThis.PlanAuthority.preparation(upcomingTarget));
  } else if (upcomingTarget && PT) {
    const tomorrowPlan = plans[upcomingTarget.dateKey];
    prepStatus = M.deriveTomorrowPrepStatus(PT.normalizePreparation(tomorrowPlan && tomorrowPlan.preparation, upcomingTarget.dateKey));
  }

  const payload = M.buildSharedPayload({
    displayName: currentUser.displayName || currentUser.email?.split('@')[0] || null,
    timezone: tz,
    dateKey: todayKey,
    updatedAt: Date.now(),
    todayItems,
    // A partner-facing LABEL, not plan identity: the calendar date the upcoming
    // authoritative day starts on (identical to "tomorrow" for a legacy account).
    tomorrowDateKey: upcomingTarget
      ? (upcomingTarget.store !== 'operational' ? upcomingTarget.dateKey : getDateInTZ(upcomingTarget.startMs, tz))
      : todayKey,
    tomorrowPrepStatus: prepStatus
  });

  // Partner View V1 — the deeper reciprocal Today projection, published as a
  // sibling key on the SAME payload object in the SAME .set() below, so a
  // summary-only or partnerView-only change can never wipe the other half of
  // /shared. Built from the owner's canonical Today calculations (index.html);
  // omitted entirely if that build isn't available yet (next trigger retries).
  const PV = globalThis.PartnerViewModel;
  if (!PV && sharing === true) return; // same module graph, a moment later; without it the shared list and numbers would be removed
  // TASK-107: while the planning numbers are not known, everything else is sent and the last good numbers stay as they are,
  // with their own time. They are never replaced by numbers counted from half of the plans.
  const known = sharing !== true || planningMayBeSent();
  if (_planningSync && !known) _planningSync.ready = false;
  const partnerView = (PV && typeof buildPartnerViewProjectionForPublish === 'function')
    ? buildPartnerViewProjectionForPublish({ planning: known })
    : null;
  if (partnerView) payload.partnerView = partnerView;

  // TASK-124: the signature is made from the whole day also with OFF. So a record without the day is written as often as before (the
  // time of the last update keeps its meaning). A record from an older version on another device goes at the next change, start or look at
  // the Settings card here; while both are open, chance decides which one is written last.
  const signature = (sharing === true ? '' : 'off|') + M.sharedPayloadSignature(payload) + '|' + (PV ? PV.partnerViewSignature(partnerView) : '');
  // With the date, so that an unchanged set is confirmed once a day and does not look old while the app is in use.
  const planningSignature = !known ? _lastSharedPlanningSignature
    : partnerView?.planning ? `${todayKey}|${PV.partnerPlanningSignature(partnerView.planning)}` : '';
  if (signature === _lastSharedPayloadSignature && planningSignature === _lastSharedPlanningSignature) return; // no meaningful change — skip the write
  if (sharing === true && _sharedDaySending) { _sharedDaySending.again = true; return; } // one at a time: the newest day goes when this one is answered
  const previousSignature = _lastSharedPayloadSignature, previousPlanningSignature = _lastSharedPlanningSignature;
  _lastSharedPayloadSignature = signature;
  _lastSharedPlanningSignature = planningSignature;
  // TASK-124: only a clear ON sends names, times, categories and priorities. OFF, or never chosen: the totals and the rest.
  const totals = sharing === true ? null : PV?.partnerViewWithoutDay(partnerView);
  const record = sharing === true ? payload : { ...M.sharedPayloadWithoutDay(payload), ...(totals ? { partnerView: totals } : {}) };
  if (sharing === true) {
    sendSharedDay(known ? () => record : stored => {
      const next = { ...stored, partnerView: { ...stored?.partnerView } };
      for (const [path, value] of Object.entries(PV.sharedUpdateKeepingPlanning(payload))) {
        if (path.startsWith('partnerView/')) next.partnerView[path.slice(12)] = value; else next[path] = value;
      }
      return next;
    }, signature);
    return;
  }
  const sent = new Promise(resolve => resolve(fbDb.ref(`uid_${currentUser.uid}/shared`).set(record))); // a refusal at once counts as one that comes later
  sent.catch(err => {
    _lastSharedPayloadSignature = previousSignature; // allow a retry on the next trigger
    _lastSharedPlanningSignature = previousPlanningSignature;
    console.warn('Shared accountability publish failed', err);
  });
}

let _partnerListener = null;
let _partnerSharedListener = null;
let partnerSharedReadState = null; // Household My Day V1 — see initPartnerSharedListener
let _nudgesRef      = null;
let _nudgeReceipts  = new Map(); // per-UID, tab-session receipts; never reset on account detach
let _partnerUidRef  = null;
let _pairCodeRef    = null;
let _pendingPairClaim   = null;  // creator side: uid of someone who claimed our code, awaiting our explicit Accept
let _pairAwaitingAccept = false; // joiner side: we claimed a code and are waiting for the creator to accept

const PAIR_CODE_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'; // 36 symbols; 6 chars ≈ 31 bits

/**
 * Shared Access Hardening V1 (F1) — pair codes are generated from the platform's
 * cryptographically secure RNG (`crypto.getRandomValues`), never `Math.random()`.
 * Rejection sampling keeps the 36-symbol alphabet unbiased. Format is unchanged:
 * a 6-character [0-9A-Z] string (~2.18e9 keyspace). Throws if no secure RNG exists;
 * the pairing code is not a keyspace we are willing to weaken with a fallback.
 */
function securePairCode() {
  const rng = globalThis.crypto;
  if (!rng || typeof rng.getRandomValues !== 'function') {
    throw new Error('Secure RNG unavailable — cannot generate a pair code');
  }
  const n = PAIR_CODE_ALPHABET.length;
  const ceiling = 256 - (256 % n); // 252 — discard bytes at/above this to avoid modulo bias
  const buf = new Uint8Array(1);
  let out = '';
  while (out.length < 6) {
    rng.getRandomValues(buf);
    if (buf[0] >= ceiling) continue;
    out += PAIR_CODE_ALPHABET[buf[0] % n];
  }
  return out;
}

/** Removes all active Firebase room listeners. Call before switching rooms or signing out. */
function teardownRoomListeners() {
  if (!fbDb || !roomCode) return;
  stopSyncDetailAgeTicker();
  stopSyncReconcileTicker();
  const paths = ['timer','entries','intention','devices','settings','templates','templatesSavedAt','breakState','reviews','weeklyReviews','focusRedemptions','awayState','plans','planFences'];
  paths.forEach(p => fbDb.ref(`rooms/${roomCode}/${p}`).off());
  fbDb.ref('.info/connected').off();
  fbDb.ref('.info/serverTimeOffset').off();
  if (fbRoomRef) fbRoomRef.off();
  if (globalThis.CoarseLifeEvidenceSync) globalThis.CoarseLifeEvidenceSync.detach();
  if (globalThis.PersonalDayBoundaryLive) globalThis.PersonalDayBoundaryLive.detach();
  if (globalThis.CalendarPlanLive) globalThis.CalendarPlanLive.detach();
  if (globalThis.PlanByDeadlineSync) globalThis.PlanByDeadlineSync.detachAll();
  if (globalThis.CommitmentsSync) globalThis.CommitmentsSync.detach();
  if (globalThis.BrainDumpSync) globalThis.BrainDumpSync.detach();
  if (globalThis.LearningSync) globalThis.LearningSync.detach();
  if (_nudgesRef)     { _nudgesRef.off();     _nudgesRef     = null; }
  if (_partnerUidRef) { _partnerUidRef.off(); _partnerUidRef = null; }
  if (_pairCodeRef)   { _pairCodeRef.off();   _pairCodeRef   = null; }
  if (_partnerListener) { _partnerListener.off(); _partnerListener = null; }
  if (_partnerSharedListener) { _partnerSharedListener.off(); _partnerSharedListener = null; }
  partnerShared = null;
  partnerViewShared = null; // TASK-107: the next account must not see this partner's numbers
  partnerPlanUpdateShared = null;
  _lastSharedPayloadSignature = null;
  _lastSharedPlanningSignature = null;
  _planningSync = null;
  globalThis.resetTaskCompletionsForAccount?.();
}

function initPartnerListener(partnerUid) {
  if (_partnerListener) { _partnerListener.off(); _partnerListener = null; }
  _partnerListener = fbDb.ref(`uid_${partnerUid}/public`);
  _partnerListener.on('value', snap => {
    partnerData = snap.val();
    if (typeof renderPartnerCard === 'function') renderPartnerCard();
    if (typeof renderPartnerSettings === 'function') renderPartnerSettings();
  });
}

/** Wife/Shared Accountability V1 — the ONLY partner data this reads is the partner's
 *  own hardened `/shared` projection (rules: owner-write + reciprocal-partner-read).
 *  Never reads the partner's entries/plans/settings/Timeline/review/Ledger directly. */
function initPartnerSharedListener(partnerUid) {
  if (_partnerSharedListener) { _partnerSharedListener.off(); _partnerSharedListener = null; }
  _partnerSharedListener = fbDb.ref(`uid_${partnerUid}/shared`);
  // Household My Day V1: read-state for this exact listener (loading → received | denied),
  // so "not yet arrived" or "access refused" is never shown as an empty list.
  const readState = partnerSharedReadState = { ref: _partnerSharedListener, uid: partnerUid, state: 'loading' };
  const refresh = () => globalThis.HouseholdMyDay?.refresh();
  _partnerSharedListener.on('value', snap => {
    readState.state = 'received';
    const M = globalThis.SharedAccountabilityModel;
    const PV = globalThis.PartnerViewModel;
    const raw = snap.val();
    partnerShared = M ? M.validateSharedPayload(raw) : null;
    // Partner View V1 — validated independently of the summary card, from the
    // SAME raw node's `partnerView` sub-tree; never trusts it just because the
    // summary half validated (re-checked here, defense in depth).
    partnerViewShared = PV ? PV.validatePartnerViewProjection(raw && raw.partnerView) : null;
    if (partnerShared && !partnerViewShared?.today) partnerShared.today.priorities = []; // TASK-124: not shared, whatever an older app sent
    // TASK-067 — the Action API's plan-only refresh. Read ONLY by the household My Day partner card
    // (HouseholdMyDayModel.partner), which also checks it is current and newer than the app publish.
    const PU = globalThis.PartnerPlanUpdateModel;
    partnerPlanUpdateShared = PU ? PU.validatePartnerPlanUpdate(raw && raw.planUpdate) : null;
    if (typeof renderPartnerCard === 'function') renderPartnerCard();
    if (typeof renderPartnerViewScreen === 'function') renderPartnerViewScreen();
    refresh();
  }, () => { readState.state = 'denied'; refresh(); });
}

// ── Shared Access Hardening V1 (F2) ─────────────────────────────────────────
// Neither client ever writes the OTHER user's `partnerUid` (the rules forbid it).
// Both sides watch the shared `pairs/<code>` record and each writes only its own
// `uid_<me>/partnerUid` — and ONLY after an explicit human step:
//   • a joiner claiming `pairs/<code>/partner` does NOT connect anyone. It is a
//     request. `_pairAwaitingAccept` is shown as "waiting for approval".
//   • the code creator sees the claim as `_pendingPairClaim` and must click
//     Accept (acceptPairClaim) before their own `partnerUid` is written. Reject
//     (rejectPairClaim) burns the code and links no one.
//   • `pairs/<code>/accepted` is the creator→joiner handshake signal ONLY. It is
//     not an authorization input — the security rules gate everything on the two
//     `partnerUid` values, which stay owner-written.
function watchPairCode() {
  const code = localStorage.getItem('ta3-pair-code');
  if (!fbDb || !currentUser || !code) return;
  if (_pairCodeRef) { _pairCodeRef.off(); _pairCodeRef = null; }
  _pairCodeRef = fbDb.ref(`pairs/${code}`);
  _pairCodeRef.on('value', snap => {
    const pair = snap.val();
    const myUid = currentUser.uid;
    const localPartner = localStorage.getItem('ta3-partner-uid');

    if (!pair || !pair.creator) {
      // The pair record was deleted (creator rejected / disconnected).
      localStorage.removeItem('ta3-pair-code');
      if (_pairCodeRef) { _pairCodeRef.off(); _pairCodeRef = null; }
      _pendingPairClaim = null;
      _pairAwaitingAccept = false;
      if (localPartner) clearPartnerLink();
      else { renderPartnerCardSafe(); renderPartnerSettingsSafe(); }
      return;
    }

    if (pair.creator === myUid) {
      // ── creator side — NEVER auto-links ──
      if (localPartner && localPartner === pair.partner) { _pendingPairClaim = null; return; } // already accepted
      if (pair.partner && !pair.accepted) {
        _pendingPairClaim = pair.partner;              // surface Accept / Reject; write nothing
        renderPartnerCardSafe(); renderPartnerSettingsSafe();
      } else if (!pair.partner) {
        _pendingPairClaim = null;
        if (localPartner) {
          // An accepted partner released their slot — retire the code.
          fbDb.ref(`pairs/${code}`).remove().catch(() => {});
          localStorage.removeItem('ta3-pair-code');
          if (_pairCodeRef) { _pairCodeRef.off(); _pairCodeRef = null; }
          clearPartnerLink();
        } else {
          renderPartnerSettingsSafe();
        }
      }
      return;
    }

    // ── joiner side ──
    if (pair.partner !== myUid) return; // not our claim
    if (pair.accepted && localPartner !== pair.creator) {
      // Creator accepted — now, and only now, commit our own side.
      _pairAwaitingAccept = false;
      localStorage.setItem('ta3-partner-uid', pair.creator);
      fbDb.ref(`uid_${myUid}/partnerUid`).set(pair.creator).catch(() => {});
      initPartnerListener(pair.creator);
      initPartnerSharedListener(pair.creator);
      publishSharedAccountability(); // partner link becomes active — ensure a current payload exists
      renderPartnerCardSafe(); renderPartnerSettingsSafe();
    } else if (!pair.accepted) {
      _pairAwaitingAccept = true;
      renderPartnerSettingsSafe();
    }
  });
}

/** Creator accepts a pending claimant: writes only OUR OWN partnerUid + the handshake flag. */
function acceptPairClaim() {
  const code = localStorage.getItem('ta3-pair-code');
  const claimant = _pendingPairClaim;
  if (!fbDb || !currentUser || !code || !claimant) return;
  const myUid = currentUser.uid;
  fbDb.ref(`pairs/${code}`).once('value').then(snap => {
    const pair = snap.val();
    if (!pair || pair.creator !== myUid || pair.partner !== claimant) {
      _pendingPairClaim = null;
      renderPartnerSettingsSafe();
      return;
    }
    fbDb.ref(`pairs/${code}/accepted`).set(true).catch(() => {});
    fbDb.ref(`uid_${myUid}/partnerUid`).set(claimant).catch(() => {});
    localStorage.setItem('ta3-partner-uid', claimant);
    _pendingPairClaim = null;
    initPartnerListener(claimant);
    initPartnerSharedListener(claimant);
    publishSharedAccountability(); // partner link becomes active — ensure a current payload exists
    renderPartnerCardSafe(); renderPartnerSettingsSafe();
    if (typeof showToast === 'function') showToast('Partner connected 🤝');
  }).catch(() => {});
}

/** Creator rejects a pending claimant: burns the code, links no one. */
function rejectPairClaim() {
  const code = localStorage.getItem('ta3-pair-code');
  _pendingPairClaim = null;
  if (fbDb && currentUser && code) fbDb.ref(`pairs/${code}`).remove().catch(() => {});
  localStorage.removeItem('ta3-pair-code');
  if (_pairCodeRef) { _pairCodeRef.off(); _pairCodeRef = null; }
  renderPartnerSettingsSafe();
  if (typeof showToast === 'function') showToast('Request declined');
}

/** Joiner cancels an outstanding request before the creator has accepted. */
function cancelPairRequest() {
  const code = localStorage.getItem('ta3-pair-code');
  _pairAwaitingAccept = false;
  if (fbDb && currentUser && code) fbDb.ref(`pairs/${code}/partner`).remove().catch(() => {});
  localStorage.removeItem('ta3-pair-code');
  if (_pairCodeRef) { _pairCodeRef.off(); _pairCodeRef = null; }
  renderPartnerSettingsSafe();
  if (typeof showToast === 'function') showToast('Request cancelled');
}

function renderPartnerCardSafe()     { if (typeof renderPartnerCard === 'function') renderPartnerCard(); }
function renderPartnerSettingsSafe() { if (typeof renderPartnerSettings === 'function') renderPartnerSettings(); }

/** Clears only THIS user's side of a partner link (local state + own `partnerUid`). */
function clearPartnerLink() {
  if (fbDb && currentUser) fbDb.ref(`uid_${currentUser.uid}/partnerUid`).remove().catch(() => {});
  localStorage.removeItem('ta3-partner-uid');
  partnerData = null;
  partnerShared = null;
  partnerViewShared = null;
  partnerPlanUpdateShared = null;
  _pendingPairClaim = null;
  _pairAwaitingAccept = false;
  if (_partnerListener) { _partnerListener.off(); _partnerListener = null; }
  if (_partnerSharedListener) { _partnerSharedListener.off(); _partnerSharedListener = null; }
  if (typeof closePartnerView === 'function') closePartnerView();
  renderPartnerCardSafe(); renderPartnerSettingsSafe();
}

/** Full local teardown of the partner/pair listeners — used by removePair(). */
function teardownPartnerLink() {
  if (_pairCodeRef)     { _pairCodeRef.off();     _pairCodeRef     = null; }
  if (_partnerListener) { _partnerListener.off(); _partnerListener = null; }
  if (_partnerSharedListener) { _partnerSharedListener.off(); _partnerSharedListener = null; }
  partnerData = null;
  partnerShared = null;
  partnerViewShared = null;
  partnerPlanUpdateShared = null;
  _pendingPairClaim = null;
  _pairAwaitingAccept = false;
  if (typeof closePartnerView === 'function') closePartnerView();
}

function syncIntention(val) {
  if (!fbRoomRef) return;
  fbRoomRef.update({ intention: val });
}

/** Firebase stores sparse arrays as objects — always read plan items back as a real array. */
function normalizePlanItems(items) {
  if (Array.isArray(items)) return items.filter(Boolean);
  if (items && typeof items === 'object') return Object.values(items).filter(Boolean);
  return [];
}

function replayPendingPlanRemotes() {
  const model = globalThis.PlanTomorrowModel;
  if (!model) return { pending: pendingPlanRemoteByDate.size, replayed: 0, changed: false };

  let changed = false;
  const replayedDates = [];
  pendingPlanRemoteByDate.forEach((remote, date) => {
    const local = plans[date];
    const merged = model.mergeDatePlans(local, remote, date);
    if (JSON.stringify(local || null) !== JSON.stringify(merged)) changed = true;
    plans[date] = merged;
    replayedDates.push(date);
  });

  replayedDates.forEach(date => pendingPlanRemoteByDate.delete(date)); // merged in memory: done, also when what follows fails
  if (changed) {
    keepRemoteCopy('ta3-plans', JSON.stringify(plans));
    globalThis.PlanAuthority?.invalidate();
    if (typeof syncCommitmentFromPlan === 'function') syncCommitmentFromPlan();
    renderToday();
  }
  if (pendingFenceRemoteByDate.size && globalThis.PlanItemOrigin) {
    const deferred = Object.fromEntries(pendingFenceRemoteByDate);
    pendingFenceRemoteByDate.clear();
    if (applyRemoteFencedLegacyItems(deferred)) changed = true;
  }
  planningSourcesChanged();
  return { pending: pendingPlanRemoteByDate.size, replayed: replayedDates.length, changed };
}

globalThis.replayPendingPlanRemotes = replayPendingPlanRemotes;

/** The fenced-item merge's per-item choice for a legacy date: the model's own mergeDatePlans over one-item
 *  records, so the choice is exactly the store's, minus nothing. */
function legacyFencedChoose(dateKey) {
  const model = globalThis.PlanTomorrowModel;
  return (a, b) => model.mergeDatePlans({ items: [a] }, { items: [b] }, dateKey).items[0];
}

/** Folds remote fenced items ({ [dateKey]: { [itemId]: item } }) into the local legacy plans. Deferred (and
 *  replayed) when the modules that own the merge have not loaded yet. Returns whether anything changed. */
function applyRemoteFencedLegacyItems(byDate) {
  const origin = globalThis.PlanItemOrigin;
  if (!origin || !globalThis.PlanTomorrowModel) {
    Object.entries(byDate).forEach(([date, items]) => pendingFenceRemoteByDate.set(date, JSON.parse(JSON.stringify(items))));
    return false;
  }
  let changed = false;
  Object.entries(byDate).forEach(([date, itemsById]) => {
    const fenced = origin.fencedItemsOf(itemsById);
    if (!fenced.length) return;
    const local = plans[date];
    const { items, changed: dateChanged } = origin.foldFencedItems(normalizePlanItems(local?.items), fenced, legacyFencedChoose(date));
    if (!dateChanged) return;
    plans[date] = { ...(local && typeof local === 'object' ? local : { updatedAt: 0 }), items };
    changed = true;
  });
  if (changed) {
    keepRemoteCopy('ta3-plans', JSON.stringify(plans));
    globalThis.PlanAuthority?.invalidate();
    if (typeof syncCommitmentFromPlan === 'function') syncCommitmentFromPlan();
    renderToday();
    publishSharedAccountability();
  }
  return changed;
}

/** ONE exact read of a fenced Brain Dump item's stable child under planFences/<dateKey> (the promotion fence):
 *  the only way a legacy destination is proven present or absent. {ok:false} for no owned room, a transport
 *  failure or a timeout: never mistaken for an absent child.
 *  @returns {Promise<{ok:true, value:*}|{ok:false, reason:string}>} value null = the child does not exist */
function readRemoteDateFencedItem(dateKey, itemId, { timeoutMs = 8000 } = {}) {
  const ref = ownedRoomRef();
  const fence = globalThis.PlanFenceSync;
  if (!ref || !dateKey || !fence) return Promise.resolve({ ok: false, reason: 'offline' });
  return fence.readFencedValue({ roomRef: ref, store: 'legacy', targetKey: dateKey, itemId, stillOwned: () => ownedRoomRef() === ref, timeoutMs });
}

globalThis.readRemoteDateFencedItem = readRemoteDateFencedItem;

/** ONE authoritative read of a legacy date plan's remote record (Brain Dump promotion
 *  fence: deciding whether a frozen promotion's item really exists). Never merged
 *  here. {ok:false} for no owned room, a transport failure or a timeout: never
 *  mistaken for an absent record. @returns {Promise<{ok:true, record:object|null}|{ok:false, reason:string}>} */
function readRemoteDatePlan(dateKey, { timeoutMs = 8000 } = {}) {
  const ref = ownedRoomRef();
  if (!ref || !dateKey) return Promise.resolve({ ok: false, reason: 'offline' });
  let dateRef;
  try { dateRef = ref.child('plans').child(dateKey); } catch { return Promise.resolve({ ok: false, reason: 'offline' }); }
  if (typeof dateRef.once !== 'function') return Promise.resolve({ ok: false, reason: 'offline' });
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve({ ok: false, reason: 'timeout' }), timeoutMs); });
  const read = Promise.resolve(dateRef.once('value'))
    .then(snapshot => (ownedRoomRef() === ref ? { ok: true, record: snapshot.val() } : { ok: false, reason: 'owner-mismatch' }))
    .catch(() => ({ ok: false, reason: 'transport-failure' }));
  return Promise.race([read, timeout]).finally(() => clearTimeout(timer));
}

globalThis.readRemoteDatePlan = readRemoteDatePlan;

function syncPlans(dateKey) {
  const authorityState = globalThis.PlanAuthority?.authorityState?.()
    || globalThis.CalendarPlanLive?.authorityState?.()
    || 'unknown';
  if (authorityState !== 'legacy') return Promise.resolve(false);
  const ref = ownedRoomRef();
  if (!ref || !dateKey || !plans[dateKey]) return Promise.resolve(false);
  const model = globalThis.PlanTomorrowModel;
  if (!model) {
    notifySyncWriteFailed(new Error('Plan sync is waiting for the Plan Tomorrow merge model.'));
    return Promise.resolve(false);
  }
  // Brain Dump promotion fence, client side (plan-item-origin.js): an item this device
  // KNOWS is superseded is purged from its own cache, never pushed. The server rule
  // refuses it regardless; this only avoids a denied write that would also block every
  // other change to this date.
  const outbound = globalThis.PlanItemOrigin?.partitionOutboundItems?.(Array.isArray(plans[dateKey].items) ? plans[dateKey].items : Object.values(plans[dateKey].items || {}));
  if (outbound && outbound.superseded.length) {
    plans[dateKey] = { ...plans[dateKey], items: outbound.kept };
    setAccountLocal('ta3-plans', JSON.stringify(plans));
  }
  const fence = globalThis.PlanFenceSync;
  const origin = globalThis.PlanItemOrigin;
  if (!fence || !origin) {
    notifySyncWriteFailed(new Error('Plan sync is waiting for the plan fence module.'));
    return Promise.resolve(false);
  }
  // A FENCED Brain Dump item travels to its own stable child (plan-item-origin.js), never in the date record's
  // array: the record transaction carries the ordinary items only, so a whole-record write can neither reorder
  // nor erase a fenced item.
  const { ordinary, fenced } = origin.splitFencedItems(normalizePlanItems(plans[dateKey].items));
  const candidate = JSON.parse(JSON.stringify({ ...plans[dateKey], items: ordinary }));
  // A record that exists only to hold fenced items (folded in from their children, never prepared or
  // written by this device) has nothing for the date record itself to say.
  const needsRecord = ordinary.length > 0 || !!plans[dateKey].preparation || Number.isFinite(plans[dateKey].updatedAt) && plans[dateKey].updatedAt > 0;
  const pushRecord = () => {
    let dateRef;
    try {
      dateRef = ref.child('plans').child(dateKey);
      if (typeof dateRef.transaction !== 'function') throw new Error('Firebase plan transactions are unavailable.');
    } catch (err) {
      notifySyncWriteFailed(err);
      return Promise.resolve(false);
    }
    // Firebase may re-run the update on every retry: each run re-checks that the account which
    // captured `candidate` is still the one whose state is in memory, and aborts otherwise.
    return dateRef.transaction(remote => (ownedRoomRef() === ref ? model.mergeDatePlans(remote, candidate, dateKey) : undefined), undefined, false)
      .then(result => {
        if (!result?.committed || !result.snapshot) return false;
        // Committed for the initiating account; never written into another account's local plans.
        if (ownedRoomRef() !== ref) return false;
        const committed = model.mergeDatePlans(null, result.snapshot.val(), dateKey);
        if (typeof globalThis.writeDatePlanLocal === 'function') globalThis.writeDatePlanLocal(dateKey, committed);
        else {
          plans[dateKey] = committed;
          setAccountLocal('ta3-plans', JSON.stringify(plans));
        }
        return true;
      })
      .catch(err => { notifySyncWriteFailed(err); return false; });
  };
  return (needsRecord ? pushRecord() : Promise.resolve(true)).then(async recordOk => {
    if (!fenced.length) return recordOk;
    const pushed = await fence.pushFencedItems({ roomRef: ref, store: 'legacy', targetKey: dateKey, items: fenced, choose: legacyFencedChoose(dateKey), stillOwned: () => ownedRoomRef() === ref });
    if (ownedRoomRef() === ref && pushed.items.length) applyRemoteFencedLegacyItems({ [dateKey]: Object.fromEntries(pushed.items.map(item => [item.id, item])) });
    return recordOk && (pushed.outcome === 'committed' || pushed.outcome === 'unchanged');
  });
}

function disconnectSync() {
  if (!confirm('Disconnect from room? Your data stays local.')) return;
  if (fbDb && roomCode) {
    teardownRoomListeners();
    fbDb.ref(`rooms/${roomCode}/devices/${syncedDeviceId}`).onDisconnect().cancel();
    fbDb.ref(`rooms/${roomCode}/devices/${syncedDeviceId}`).remove();
  }
  fbRoomRef = null; roomCode = '';
  rebindAccountLocalState();
  // Generate a fresh private room so this device is isolated
  const newRoom = 'USER-' + Math.random().toString(36).slice(2,8).toUpperCase();
  localStorage.setItem('ta3-room', newRoom);
  localStorage.setItem('ta3-room-code', newRoom);
  updateSyncPill('offline', 'offline');
  const crEl = document.getElementById('connected-room');
  if (crEl) crEl.textContent = '—';
  showToast('Disconnected — data is local only');
  // Re-init so Firebase is still available for future joins
  initAutoSync();
}

function updateSyncPill(state, label) {
  ['sync-pill','sync-pill2'].forEach(id=>{
    const el=document.getElementById(id);
    if(el) el.className='sync-pill'+(state==='connected'?' connected':state==='syncing'?' syncing':'');
  });
  ['sync-label','sync-label2'].forEach(id=>{ const el=document.getElementById(id); if(el) el.textContent=label; });
  ['sync-dot','sync-dot2'].forEach(id=>{
    const d=document.getElementById(id);
    if(d) d.className='sync-dot'+(state==='syncing'?' pulse':'');
  });
  const dl=document.getElementById('sync-detail-label');
  if(dl) {
    const renderedTimer = state === 'connected' && renderTimerSyncDetail();
    if (!renderedTimer) {
      dl.textContent =
        state==='connected' ? `Synced across all your devices` :
        state==='syncing'   ? 'Connecting...' :
                              'Not connected';
    }
  }
  renderSyncEventLog();
}

function updateSyncUI() {
  const devicesEl = document.getElementById('sync-devices');
  const deviceEntries = Object.entries(connectedDevices);
  if (deviceEntries.length > 0) {
    devicesEl.innerHTML =
      `<div style="font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:0.07em;margin-bottom:4px;margin-top:8px">Connected devices</div>` +
      deviceEntries.map(([id,d])=>`<div class="sync-device-row"><div class="sync-device-dot"></div>${tabEsc(d.name||'Device')} ${id===syncedDeviceId?'<span style="color:var(--deep)">(this device)</span>':''}</div>`).join('');
  } else { devicesEl.innerHTML = ''; }
  renderSyncEventLog();
}

function copyRoomCode() {
  if (!roomCode) { showToast('Not connected yet'); return; }
  if (navigator.clipboard && location.protocol === 'https:') {
    navigator.clipboard.writeText(roomCode)
      .then(() => showToast('Room code copied ✓'))
      .catch(() => _copyFallback(roomCode));
  } else {
    _copyFallback(roomCode);
  }
}

function _copyFallback(text) {
  const el = document.createElement('textarea');
  el.value = text;
  el.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
  document.body.appendChild(el);
  el.focus(); el.select();
  try { document.execCommand('copy'); showToast('Room code copied ✓'); }
  catch(e) { showToast('Your code: ' + text); }
  document.body.removeChild(el);
}

function joinRoom() {
  const input = document.getElementById('room-code-input');
  const code = (input.value || '').trim().toUpperCase();
  if (!code) { showToast('Enter a room code'); return; }
  if (code === roomCode) { showToast('Already in this room'); return; }
  // Tear down existing listeners
  if (fbDb && roomCode) {
    teardownRoomListeners();
    fbDb.ref(`rooms/${roomCode}/devices/${syncedDeviceId}`).remove();
  }
  // Re-initialize Firebase if it never started
  if (!fbDb) {
    try {
      fbApp = firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig);
      fbDb = firebase.database();
    } catch(e) { showToast('Firebase init failed'); return; }
  }
  roomCode = code;
  rebindAccountLocalState();
  localStorage.setItem('ta3-room', code);
  localStorage.setItem('ta3-room-code', code);
  input.value = '';
  updateSyncPill('syncing', 'connecting…');
  startSync();
}

function tryAutoConnect() {
  const savedConfig = localStorage.getItem('ta3-firebase-config');
  const savedRoom = localStorage.getItem('ta3-room-code') || localStorage.getItem('ta3-room');
  if (!savedConfig || !savedRoom) return;
  try {
    const config = JSON.parse(savedConfig);
    document.getElementById('firebase-config-input').value = savedConfig;
    document.getElementById('room-code-input').value = savedRoom;
    updateSyncPill('syncing','connecting…');
    if (!firebase.apps.length) {
      fbApp = firebase.initializeApp(config);
    } else {
      fbApp = firebase.app();
    }
    fbDb = firebase.database();
    roomCode = savedRoom;
    rebindAccountLocalState();
    startSync();
  } catch(e) {
    updateSyncPill('offline','offline');
    console.error('Auto-connect failed:', e);
  }
}

// ── Entry schema validation ──────────────────────────────────────────────────
const VALID_ENERGY = new Set(['deep','shallow','nine5','errands','learning','exercise','social','recovery','waste','admin','distraction','break','away']);
const DATE_KEY_RE  = /^\d{4}-\d{2}-\d{2}$/;

// Ordinary entry IDs remain positive safe integers; chronology stays in tsStart/ts.
function newEntryId(existingEntries = entries) {
  let id;
  do {
    const words = crypto.getRandomValues(new Uint32Array(2));
    // 21 high bits + 32 low bits give an exactly representable 53-bit identity.
    id = (words[0] & 0x1fffff) * 0x100000000 + words[1];
  } while (!id || existingEntries.some(entry => entry.id === id));
  return id;
}

// Warns on creation, account load and remote changes without altering stored records.
// Never throws — validation is defensive only; a malformed entry is better than a crash.
/** Reports malformed entry fields without changing the record. @param {Object} entry */
function validateEntry(entry) {
  const problems = [];
  // autoTemplateEntryId() produces stable string IDs; edits retain them even if the date changes.
  const scheduledId = typeof entry.id === 'string' && entry.id === entry.id.trim()
    && /^tpllog_[\w-]+_\d{4}-\d{2}-\d{2}$/.test(entry.id);
  if ((!Number.isFinite(entry.id) || entry.id <= 0) && !scheduledId) problems.push('id invalid');
  if (typeof entry.ts !== 'number' || entry.ts <= 0)        problems.push('ts invalid');
  if (typeof entry.blockIntervalMin !== 'number' || entry.blockIntervalMin < 1) problems.push('blockIntervalMin < 1');
  if (!entry.activity || typeof entry.activity !== 'string') problems.push('activity missing');
  if (!VALID_ENERGY.has(entry.energy))                       problems.push(`energy "${entry.energy}" not recognised`);
  if (!DATE_KEY_RE.test(entry.date))                         problems.push(`date "${entry.date}" not YYYY-MM-DD`);
  if (problems.length) console.warn('[validateEntry]', problems.join('; '), entry);
}

// ── Goal helpers ─────────────────────────────────────────────────────────────
// settings.deepGoal is stored as hours/week. All daily calculations must use these helpers.
/** @returns {number} daily deep-work goal in hours (settings.deepGoal / WORK_DAYS_PER_WEEK) */
function getDailyGoalHrs()  { return (settings.deepGoal || 0) / WORK_DAYS_PER_WEEK; }
/** @returns {number} daily deep-work goal in minutes */
function getDailyGoalMins() { return getDailyGoalHrs() * 60; }
/** @returns {number} weekly deep-work goal in minutes */
function getWeeklyGoalMins(){ return (settings.deepGoal || 0) * 60; }

// ── Date range helpers — moved from index.html ──────────────────────────────
// End of day as UTC ms for a YYYY-MM-DD key (= start of next calendar day - 1 ms)
/** @param {string} dateKey YYYY-MM-DD @returns {number} UTC ms at end of that calendar day */
function dayEndTs(dateKey) {
  const [y, mo, d] = dateKey.split('-').map(Number);
  const tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const nextKey = `${y}-${String(mo).padStart(2,'0')}-${String(d+1).padStart(2,'0')}`;
  return tzParseTime(nextKey, '00:00') - 1;
}

// Earliest entry timestamp for the work day — used as the gap anchor by computeGaps.
// ⚠ ANCHOR: computeGaps() depends on this; changing it shifts where gaps appear on the timeline.
/** @param {Array} [entriesOverride] @returns {number} UTC ms of earliest entry — gap anchor for computeGaps */
function getWorkDayStartTs(entriesOverride) {
  const todayEntries = (entriesOverride || getTodayEntries()).filter(e => !e.missed && (e.tsStart || e.ts));
  if (!todayEntries.length) return Date.now();
  return Math.min(...todayEntries.map(e => e.tsStart || e.ts));
}
