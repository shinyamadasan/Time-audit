import { FIREBASE_CONFIG, TRACKED_SITES, MIN_SESSION_MS, MERGE_WINDOW_MS } from './firebase-config.js';
import { createPendingWrites, createExtensionTransport } from './pending-writes.js';

// ── State ──
let activeTab  = null;
let authToken  = null;
let uid        = null;
let extensionDeviceId = null;
let attachmentGeneration = 0;
let trackedSites = {};  // loaded from storage, merges defaults + custom
let userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;  // fallback to device
// True only once userTimezone has been set FROM the account's Firebase settings
// (fetchUserTimezone succeeded) — as opposed to the device-OS fallback above or a
// previously-cached value of unknown freshness. Time Truth V1: provenance only,
// never used to silently accept a wrong-day assignment as if it were confirmed.
let userTimezoneConfirmed = false;
let lastSessionByDomain = {};  // domain → { startTs, endTs } for merge window
const storageArea = chrome.storage.local;
const extensionFetch = globalThis.fetch.bind(globalThis);
const mergeSlot = owner => `ta3-extension-merge:${owner}`;
let transitions = Promise.resolve();
let authWrites = Promise.resolve();
let trackingFault = null;
function transition(action) {
  const result = transitions.then(() => {
    if (trackingFault) throw trackingFault;
    return action();
  });
  transitions = result.catch(error => {
    trackingFault = error;
    console.warn('[Chronasense] tracking paused; original state retained', error.message);
    reportAccountingStatus().catch(() => {});
  });
  return result;
}
// Credential cache commits never wait for producer/outbox transitions. Auth switches use this
// same short lock after their source capture, so refresh cannot overwrite a newer attachment.
function commitAuthentication(action) {
  const result = authWrites.then(action);
  authWrites = result.catch(() => {});
  return result;
}
function extensionIdentity() {
  return uid && extensionDeviceId ? { uid, owner: `uid_${uid}`, device: extensionDeviceId, generation: attachmentGeneration } : null;
}
const pendingWrites = createPendingWrites({
  storage: {
    async get(key) { return (await storageArea.get([key]))[key] ?? null; },
    set: (key, value) => storageArea.set({ [key]: value }),
    keys: async prefix => Object.keys(await storageArea.get(null)).filter(key => key.startsWith(prefix)),
    remove: key => storageArea.remove(key),
  },
  identity: extensionIdentity,
  randomId: () => 'ext_' + crypto.randomUUID().replaceAll('-', ''),
  transport: createExtensionTransport({ databaseURL: FIREBASE_CONFIG.databaseURL, fetchImpl: extensionFetch,
    capability: globalThis.__chronasenseExtensionAccountingCapability, identity: extensionIdentity,
    async getToken(owner, forceRefresh = false) {
      const generation = attachmentGeneration;
      if (uid !== owner) throw Error('Account detached');
      if ((forceRefresh || !authToken) && !await refreshAuthToken()) throw Error('Authentication unavailable');
      if (uid !== owner || generation !== attachmentGeneration) throw Error('Account detached');
      return authToken;
    } }),
});
async function reportAccountingStatus() {
  const owner = uid, generation = attachmentGeneration;
  let pending = [], unboundCount = 0, error = trackingFault?.message || null;
  try {
    if (owner) {
      const state = await pendingWrites.snapshot(owner);
      pending = [...state.queue, ...pendingWrites.captureFailures(owner)];
    }
    unboundCount = Object.keys(await chrome.storage.local.get(null)).filter(key => key.startsWith('ta3-extension-unbound:')).length;
  } catch { error = 'Stored accounting record unreadable; original data retained'; }
  const status = { pendingCount: pending.length + unboundCount, operationId: pending[0]?.id || null,
    reason: error || pending[0]?.reason || (pending.length ? 'awaiting-confirmation' : unboundCount ? 'legacy-account-unproven' : null) };
  if (uid !== owner || attachmentGeneration !== generation) return { pendingCount: 0, operationId: null, reason: 'account-detached' };
  if (chrome.action?.setBadgeText) {
    await chrome.action.setBadgeText({ text: status.pendingCount || error ? '!' : '' });
    if (uid !== owner || attachmentGeneration !== generation) return { pendingCount: 0, operationId: null, reason: 'account-detached' };
    await chrome.action.setTitle({ title: status.reason
      ? `Chronasense — retained ${status.operationId || 'source'}: ${status.reason}. Original time is kept; recovery review may be needed.`
      : 'Chronasense Tracker' });
  }
  return status;
}
function retryPending() {
  const owner = uid;
  if (owner) pendingWrites.drain(owner).catch(error => {
    console.warn('[Chronasense] pending writes retained', error.message);
  }).finally(() => reportAccountingStatus().catch(() => {}));
}

// Time Truth V1 — idle/sleep guard. chrome.idle has no signal finer than this, and we
// don't want to micromanage seconds of inactivity — 5 minutes is a conservative AFK/
// lock/sleep threshold, not a productivity timer.
const IDLE_THRESHOLD_SECONDS = 300;
const IDLE_ANSWER_LIMIT_MS = 5000; // Chrome answers within milliseconds; a hung answer must not stop the queue
// The last moment chrome.idle confirmed (or a fresh sign-in/tab-focus implied) the
// user was actually active. Session boundaries are capped here, never bridged past it —
// an unobserved gap (idle, lock, sleep, a long-dead service worker) must not become
// confirmed duration.
let lastHeartbeat = Date.now();
// The last time a session was closed for idle, lock or an unobserved gap. No entry is extended across it.
let mergeFloor = 0;
// Where the last logged time ends. An event that waited behind a periodic flush was seen before that end.
let loggedUntil = 0;
// Must stay below IDLE_THRESHOLD_SECONDS: the alarm renews the heartbeat, and a stopped worker woken by it would
// otherwise find a heartbeat just past the threshold and drop the whole stay as an unobserved gap.
const FLUSH_PERIOD_MINUTES = 4;
// Creating an alarm restarts its countdown. Workers start far more often than the period, so keep a running one.
async function ensureFlushAlarm() {
  const running = await chrome.alarms.get('flush');
  if (running?.periodInMinutes !== FLUSH_PERIOD_MINUTES) chrome.alarms.create('flush', { periodInMinutes: FLUSH_PERIOD_MINUTES });
}

// ── Startup ──
// Called on install/update AND on every service worker restart (MV3 workers are killed after inactivity)
chrome.runtime.onStartup.addListener(() => transition(init));
chrome.runtime.onInstalled.addListener(() => transition(init));
transition(init); // also run immediately on every service worker start to restore uid/authToken

// The first read of a new worker can fail for a few seconds (after a crash, the old browser still holds the
// storage lock). Nothing has been read or changed yet, so asking again is safe. Only this read is retried: any
// later failure, and a failure that outlasts these limits, still pauses tracking and shows its reason.
const STARTUP_READ_TRIES = 20, STARTUP_READ_WAIT_MS = 1000, STARTUP_READ_LIMIT_MS = 25000;
async function readAtStartup(keys) {
  const began = performance.now();
  for (let tries = 1; ; tries++) {
    try { return await storageArea.get(keys); }
    catch (error) {
      if (tries >= STARTUP_READ_TRIES || performance.now() - began >= STARTUP_READ_LIMIT_MS) throw error;
      await new Promise(resolve => setTimeout(resolve, STARTUP_READ_WAIT_MS));
    }
  }
}

async function init() {
  attachmentGeneration++;
  await authWrites;
  const stored = await readAtStartup(['uid', 'authToken', 'customSites', 'removedSites', 'userTimezone', 'userTimezoneConfirmed', 'activeTab', 'lastSessionByDomain', 'lastHeartbeat', 'mergeFloor', 'ta3-extension-device-id']);
  extensionDeviceId = stored['ta3-extension-device-id'];
  if (extensionDeviceId == null) {
    extensionDeviceId = 'extdev_' + crypto.randomUUID().replaceAll('-', '');
    await storageArea.set({ 'ta3-extension-device-id': extensionDeviceId });
    if ((await storageArea.get(['ta3-extension-device-id']))['ta3-extension-device-id'] !== extensionDeviceId) throw Error('Extension device readback failed');
  }
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(extensionDeviceId)) throw Error('Unknown extension device');
  uid          = stored.uid          || null;
  authToken    = stored.authToken    || null;
  userTimezone = stored.userTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  userTimezoneConfirmed = !!stored.userTimezoneConfirmed;
  // A saved session without any heartbeat (version 1.1 could leave one) has only its own start as proof of use.
  lastHeartbeat = stored.lastHeartbeat || stored.activeTab?.startedAt || Date.now();
  mergeFloor = stored.mergeFloor || 0;
  loadTrackedSites(stored.customSites || {}, stored.removedSites || []);
  // Old device-wide merge cursors have no account proof. Retain them; never adopt them as a base.
  lastSessionByDomain = uid ? (await storageArea.get([mergeSlot(uid)]))[mergeSlot(uid)] || {} : {};
  // The outbox write precedes the old merge/active-tab caches. Rebuild those caches
  // from captured facts after interruption; an older heartbeat must not shorten them.
  if (uid) {
    const retained = await pendingWrites.snapshot(uid);
    for (const op of [...retained.history, ...retained.queue]) {
      const capture = op.capture;
      if (!capture || op.incompatibleCapture) continue;
      const last = lastSessionByDomain[capture.domain];
      if (!last || last.endTs < op.entry.ts) lastSessionByDomain[capture.domain] = { startTs: op.entry.tsStart, endTs: op.entry.ts };
      if (stored.activeTab?.ownerUid === uid && stored.activeTab.domain === capture.domain
        && stored.activeTab.sessionId === capture.sessionId && stored.activeTab.startedAt < op.entry.ts) {
        stored.activeTab = { ...stored.activeTab, startedAt: op.entry.ts };
      }
    }
  }

  try { chrome.idle.setDetectionInterval(IDLE_THRESHOLD_SECONDS); } catch (e) { /* idle API unavailable */ }

  // Restore active session so SW restarts don't create duplicate entries — but first
  // check whether the gap since our last confirmed-active heartbeat is itself larger
  // than the idle threshold. A long-dead service worker, a suspended browser, or a
  // sleeping computer all look identical from here: elapsed wall-clock time with no
  // heartbeat to back it. Don't bridge that gap as continuous use — close the prior
  // session out at the last confirmed-active moment instead.
  if (stored.activeTab) {
    if (stored.activeTab.ownerUid !== uid || !uid) {
      const key = 'ta3-extension-unbound:' + crypto.randomUUID();
      const raw = JSON.stringify({ phase: 'unknown', reason: 'legacy-account-unproven', activeTab: stored.activeTab, lastHeartbeat });
      await storageArea.set({ [key]: raw });
      if ((await storageArea.get([key]))[key] !== raw) throw Error('Unbound session readback failed');
      await storageArea.remove('activeTab');
      activeTab = null;
    } else {
      activeTab = stored.activeTab;
      await closeIfUnobserved(Date.now());
    }
  }

  if (uid) {
    retryPending();
    ensureFlushAlarm();
    // Best-effort refresh so a timezone change made later in the web app eventually
    // reaches the extension without requiring an explicit sign-out/sign-in. Cheap
    // (one GET), fire-and-forget — never blocks startup or tracking.
    if (authToken) fetchUserTimezone(uid, authToken);
    chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
      if (!tabs[0]) return;
      const currentDomain = getAnyDomain(tabs[0].url);
      if (activeTab && activeTab.domain === currentDomain) {
        // Same site — continue the existing session, just refresh url/title
        // A copy, not an edit: a tab event may be reading this same object back from storage right now.
        activeTab = { ...activeTab, url: tabs[0].url, title: tabs[0].title };
      } else {
        // Different site or no stored session — flush old and start fresh
        whenFocused(tabs[0], () => switchTab(tabs[0].url, tabs[0].title), () => { const at = Date.now(); transition(() => flushActiveTab(at)); });
      }
    });
  }
}

function markHeartbeat() {
  lastHeartbeat = Date.now();
  chrome.storage.local.set({ lastHeartbeat });
}

// Closes out the current session at the last confirmed-active heartbeat rather than
// at "now" — used whenever we discover the user went idle/locked/away without a clean
// flush event (idle-state transition, periodic alarm finding idle, or a service-worker
// restart after an unobserved gap). Never logs time past the heartbeat.
async function closeSessionAtHeartbeat() {
  if (activeTab) {
    const endTs = Math.max(activeTab.startedAt, lastHeartbeat);
    const tab = activeTab;
    if (reachedMinimum(tab, endTs) && trackedSites[tab.domain]) {
      await logSession(tab.domain, tab.title, tab.sessionId, endTs, endTs - tab.sessionId);
    }
    activeTab = null;
    await chrome.storage.local.remove('activeTab');
  }
  mergeFloor = Date.now();
  await storageArea.set({ mergeFloor });
}

// Whether Chrome says the user is there right now. Pages load, reload and refresh their adverts by themselves, so a tab
// event alone is no proof of use: nothing may start or continue a stay, or renew the heartbeat, without this answer.
// Ask when the event is seen and wait for the answer inside transition(), so events keep their order. It never throws
// (an error in transition() pauses tracking), and no answer counts as "not there": time is lost then, never invented.
// An answer that has not come after IDLE_ANSWER_LIMIT_MS counts the same: every later event waits behind it (TASK-106).
async function userIsActive() {
  let timer;
  const noAnswer = new Promise(resolve => { timer = setTimeout(resolve, IDLE_ANSWER_LIMIT_MS); });
  try { return await Promise.race([chrome.idle.queryState(IDLE_THRESHOLD_SECONDS), noAnswer]) === 'active'; } catch (e) { return false; } finally { clearTimeout(timer); }
}

// The same rule for a running worker as for a restarted one: a computer that slept while the worker was alive wakes
// with no idle signal, only a heartbeat older than the threshold.
async function closeIfUnobserved(at) {
  if (!activeTab || at - lastHeartbeat <= IDLE_THRESHOLD_SECONDS * 1000) return false;
  await closeSessionAtHeartbeat();
  return true;
}

// The one-minute minimum is for the whole stay, not for the part since the last periodic flush: that part would
// otherwise be cut from the end of a longer session. Nothing new since that flush means nothing to log.
function reachedMinimum(tab, endTs) {
  return endTs > tab.startedAt && endTs - tab.sessionId >= MIN_SESSION_MS;
}

// ── Tab listeners registered at top level so they survive service worker restarts ──
chrome.tabs.onActivated.addListener(onTabActivated);
chrome.tabs.onUpdated.addListener(onTabUpdated);
chrome.windows.onFocusChanged.addListener(onFocusChanged);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'flush') { retryPending(); transition(flushAndRestart); }
});

// System-level idle/lock/active signal — the one thing tab events can't tell us.
// 'active' resumes tracking (and starts a fresh session if none is running); 'idle'
// or 'locked' closes out the current session at the last confirmed-active moment so
// the AFK/lock time itself is never counted.
try {
  chrome.idle.onStateChanged.addListener((state) => {
    const active = userIsActive();
    transition(async () => {
      if (state === 'active' && await active) {
        // Waking from sleep can arrive as 'active' alone, with a stay still open from before the gap.
        await closeIfUnobserved(Date.now());
        markHeartbeat();
        if (!activeTab) trackFocusedTab();
      } else {
        await closeSessionAtHeartbeat();
      }
    });
  });
} catch (e) { /* idle API unavailable */ }

function loadTrackedSites(customSites, removedSites) {
  trackedSites = {};
  // Add defaults (skip removed ones)
  for (const [domain, cfg] of Object.entries(TRACKED_SITES)) {
    if (!removedSites.includes(domain)) {
      const label  = typeof cfg === 'string' ? cfg : cfg.label;
      const energy = typeof cfg === 'string' ? 'waste' : (cfg.energy || 'waste');
      trackedSites[domain] = { label, energy, custom: false };
    }
  }
  // Add custom sites (stored as plain strings or objects)
  for (const [domain, cfg] of Object.entries(customSites)) {
    const label  = typeof cfg === 'string' ? cfg : cfg.label;
    const energy = typeof cfg === 'string' ? 'waste' : (cfg.energy || 'waste');
    trackedSites[domain] = { label, energy, custom: true };
  }
}

async function saveSites(customSites, removedSites) {
  await chrome.storage.local.set({ customSites, removedSites });
  loadTrackedSites(customSites, removedSites);
}

// ── Auth ──
async function getGoogleAccessToken(interactive) {
  const redirectUrl = chrome.identity.getRedirectURL();
  const clientId = '548433155531-abvpt7urujs8rjccma2o4petf726fueo.apps.googleusercontent.com';
  const authUrl = new URL('https://accounts.google.com/o/oauth2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('response_type', 'token');
  authUrl.searchParams.set('redirect_uri', redirectUrl);
  authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile');

  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow(
      { url: authUrl.toString(), interactive },
      (responseUrl) => {
        if (chrome.runtime.lastError || !responseUrl) {
          reject(chrome.runtime.lastError?.message || 'Auth cancelled');
          return;
        }
        const hash = new URL(responseUrl).hash.substring(1);
        const params = new URLSearchParams(hash);
        const token = params.get('access_token');
        token ? resolve(token) : reject('No access token in response');
      }
    );
  });
}

async function exchangeTokenWithFirebase(googleToken) {
  const fbRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${FIREBASE_CONFIG.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postBody: `access_token=${googleToken}&providerId=google.com`,
        requestUri: 'http://localhost',
        returnIdpCredential: true,
        returnSecureToken: true
      })
    }
  );
  const data = await fbRes.json();
  if (data.error) throw new Error(data.error.message);
  return data;
}

export async function signIn() {
  try {
    const googleToken = await getGoogleAccessToken(true);
    const userInfo = await fetch(`https://www.googleapis.com/oauth2/v1/userinfo?access_token=${googleToken}`).then(r => r.json());
    const fbData = await exchangeTokenWithFirebase(googleToken);
    await transition(async () => {
      await flushActiveTab();
      await commitAuthentication(async () => {
        attachmentGeneration++;
        uid = fbData.localId; authToken = fbData.idToken;
        await chrome.storage.local.set({ uid, authToken, email: userInfo.email, googleToken, fbRefreshToken: fbData.refreshToken });
      });
      lastSessionByDomain = (await storageArea.get([mergeSlot(uid)]))[mergeSlot(uid)] || {};
      // Resolve the account timezone BEFORE tracking starts — Time Truth V1: a session
      // logged before this resolves would otherwise date-key on the device OS fallback.
      // Best-effort: if the fetch fails (offline, no timezone set yet), tracking still
      // starts rather than blocking sign-in indefinitely; userTimezoneConfirmed stays
      // false and init() will keep retrying on later service-worker wakes.
      await fetchUserTimezone(fbData.localId, fbData.idToken);
    });
    retryPending();
    startTracking();
    return { uid, email: userInfo.email };
  } catch (e) {
    throw new Error(e.message || 'Sign in failed');
  }
}

export async function signOut() {
  await transition(async () => {
    await flushActiveTab();
    await commitAuthentication(async () => {
      attachmentGeneration++;
      uid = null; authToken = null; activeTab = null;
      await chrome.storage.local.remove(['uid', 'authToken', 'email', 'googleToken']);
    });
  });
  // Listeners stay registered across sign-out/sign-in; recordStart requires an owner.
  await reportAccountingStatus();
}

// Refresh token using Firebase refreshToken (no Google re-auth needed)
async function refreshAuthToken() {
  const owner = uid, generation = attachmentGeneration;
  try {
    const stored = await chrome.storage.local.get(['fbRefreshToken']);
    if (!owner || uid !== owner || generation !== attachmentGeneration) return false;
    if (!stored.fbRefreshToken) { console.warn('[Chronasense] no refresh token stored — please sign out and sign back in'); return false; }
    const res = await fetch(
      `https://securetoken.googleapis.com/v1/token?key=${FIREBASE_CONFIG.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: stored.fbRefreshToken })
      }
    );
    const data = await res.json();
    if (!data.id_token) { console.warn('[Chronasense] token refresh failed', data); return false; }
    return await commitAuthentication(async () => {
      if (uid !== owner || generation !== attachmentGeneration) return false;
      authToken = data.id_token;
      await chrome.storage.local.set({ authToken, fbRefreshToken: data.refresh_token || stored.fbRefreshToken });
      console.log('[Chronasense] token refreshed ok');
      return true;
    });
  } catch (e) { console.warn('[Chronasense] refresh error', e); return false; }
}


// ── Tab tracking ──
function startTracking() {
  ensureFlushAlarm();
  chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
    if (tabs[0]) switchTab(tabs[0].url, tabs[0].title);
  });
}

// Tabs also load, reload and switch in windows the user is not looking at, and the browser keeps a "last focused"
// window while another program is in front. Only the focused window's tab is being used.
function whenFocused(tab, use, otherwise = () => {}) {
  chrome.windows.get(tab.windowId, (win) => (!chrome.runtime.lastError && win?.focused ? use : otherwise)());
}

function trackFocusedTab() {
  chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
    if (tabs[0]) whenFocused(tabs[0], () => switchTab(tabs[0].url, tabs[0].title));
  });
}

function onTabActivated(info) {
  chrome.tabs.get(info.tabId, (tab) => {
    if (tab) whenFocused(tab, () => switchTab(tab.url, tab.title));
  });
}

function onTabUpdated(tabId, changeInfo, tab) {
  if (changeInfo.status === 'complete' && tab.active) {
    whenFocused(tab, () => switchTab(tab.url, tab.title));
  }
}

function onFocusChanged(windowId) {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    const at = Date.now(); transition(() => flushActiveTab(at));
  } else {
    chrome.tabs.query({ active: true, windowId }, (tabs) => {
      if (tabs[0]) switchTab(tabs[0].url, tabs[0].title);
    });
  }
}

function switchTab(url, title) {
  const observedAt = Date.now(), active = userIsActive();
  return transition(async () => {
    // Nobody is there, so the page did this by itself. The 'active' event starts the new stay.
    if (!await active) { await closeSessionAtHeartbeat(); return; }
    await closeIfUnobserved(observedAt);
    // Another page or tab of the same site: the stay goes on. Restarting it here would drop every part under a minute.
    if (activeTab && activeTab.ownerUid === uid && activeTab.domain === getAnyDomain(url)) {
      await saveActiveTab({ ...activeTab, url, title });
      return;
    }
    // Never start before time that is already logged, and never in the future if the clock was set back.
    const at = Math.min(Date.now(), Math.max(observedAt, activeTab?.startedAt || 0, loggedUntil));
    await flushActiveTab(at); await recordStart(url, title, at);
  });
}

async function saveActiveTab(tab) {
  activeTab = tab;
  await chrome.storage.local.set({ activeTab });
  // Compare values, never JSON text: Chrome returns the keys of a stored object in sorted order.
  const kept = (await storageArea.get(['activeTab'])).activeTab;
  if (!kept || [...new Set([...Object.keys(tab), ...Object.keys(kept)])].some(key => kept[key] !== tab[key])) throw Error('Active session readback failed');
  markHeartbeat();
}

async function recordStart(url, title, at = Date.now()) {
  if (!uid) return;
  const domain = getAnyDomain(url);
  if (!domain) { activeTab = null; await chrome.storage.local.remove('activeTab'); return; }
  await saveActiveTab({ url, title, domain, startedAt: at, sessionId: at, ownerUid: uid });
}

async function flushActiveTab(at = Date.now()) {
  if (!activeTab || await closeIfUnobserved(at)) return;
  const now = at;
  const durationMs = now - activeTab.startedAt;
  const tab = activeTab;
  if (trackedSites[tab.domain]) {
    if (reachedMinimum(tab, now)) {
      console.log('[Chronasense] flush:', tab.domain, Math.round((now - tab.sessionId)/1000)+'s → logging');
      await logSession(tab.domain, tab.title, tab.sessionId, now, now - tab.sessionId);
    }
  } else if (durationMs >= MIN_SESSION_MS) {
    maybeNotifyUnknown(tab.domain, durationMs);
  }
  activeTab = null;
  await chrome.storage.local.remove('activeTab');
}

// Periodic alarm. With no session open it looks at the tab in front: if a query says "idle" just before Chrome would have
// reported it, and the user is back in time, no 'active' event follows and nothing else would start the next session.
// For a still-open session, Time Truth V1: before trusting
// "now" as genuine continued use, reconfirm the user is actually active — this is the
// one place a computer-sleep/long-AFK gap would otherwise silently bridge forward as
// a few more minutes of confirmed duration, repeated indefinitely.
async function flushAndRestart() {
  if (!await userIsActive()) { await closeSessionAtHeartbeat(); return; }
  if (!activeTab || await closeIfUnobserved(Date.now())) { trackFocusedTab(); return; }
  markHeartbeat();
  const now = Date.now();
  if (reachedMinimum(activeTab, now) && trackedSites[activeTab.domain]) {
    await logSession(activeTab.domain, activeTab.title, activeTab.sessionId, now, now - activeTab.sessionId);
  }
  activeTab = { ...activeTab, startedAt: now };
  await chrome.storage.local.set({ activeTab });
}

async function maybeNotifyUnknown(domain, durationMs) {
  const stored = await chrome.storage.local.get(['dismissedSites']);
  const dismissed = stored.dismissedSites || [];
  if (dismissed.includes(domain)) return;

  const mins = Math.round(durationMs / 60000);
  chrome.notifications.create(`unknown:${domain}`, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icon128.png'),
    title: 'Untracked site',
    message: `You spent ${mins}m on ${domain}. Add to Chronasense tracking?`,
    buttons: [{ title: 'Track this' }, { title: 'Never ask' }],
    requireInteraction: true
  });
}

chrome.notifications.onButtonClicked.addListener(async (notifId, btnIndex) => {
  if (!notifId.startsWith('unknown:')) return;
  const domain = notifId.slice(8);
  chrome.notifications.clear(notifId);
  if (btnIndex === 0) {
    // Pre-fill popup and open it
    await chrome.storage.local.set({ pendingAddDomain: domain });
    chrome.action.openPopup().catch(() => {
      // openPopup() may fail if not user-initiated — store for next popup open
    });
  } else {
    // Never ask again for this domain
    const stored = await chrome.storage.local.get(['dismissedSites']);
    const dismissed = stored.dismissedSites || [];
    if (!dismissed.includes(domain)) dismissed.push(domain);
    await chrome.storage.local.set({ dismissedSites: dismissed });
  }
});

// ── Firebase logging ──
async function logSession(domain, title, startTs, endTs, durationMs) {
  if (!uid) { console.warn('[Chronasense] not logged in, skipping'); return; }
  const owner = uid, generation = attachmentGeneration;

  const site    = trackedSites[domain] || {};
  const appName = site.label || domain;
  const energy  = site.energy || 'waste';

  // Merge with recent session for the same domain within the merge window — but never across idle, or across
  // time already logged to another site: the extended entry would count those minutes a second time.
  const last = lastSessionByDomain[domain];
  let entryStartTs = startTs;
  const loggedSince = last && Object.entries(lastSessionByDomain).some(([other, session]) => other !== domain && session.endTs > last.endTs);
  if (last && (startTs - last.endTs) <= MERGE_WINDOW_MS && last.endTs >= mergeFloor && !loggedSince) {
    entryStartTs = last.startTs; // extend the existing entry
  }

  const totalDuration = endTs - entryStartTs;
  const entry = {
    id: entryStartTs,
    ts: endTs,
    tsStart: entryStartTs,
    updatedAt: endTs,
    blockIntervalMin: Math.round(totalDuration / 60000),
    date: toDateKey(new Date(entryStartTs)),
    activity: appName,
    energy,
    onPlan: energy !== 'waste',
    retro: true,
    browserUsage: true,
    quickLogged: true,
    source: 'browser-extension',
    // Time Truth V1 provenance: was `date` derived from a timezone actually confirmed
    // from the account's Firebase settings, or the device-OS/cached fallback? The web
    // app's own reads never trust this stored `date` field for day-bucketing (they
    // re-derive from tsStart/ts in the account timezone), so this cannot mis-assign a
    // day — it's an honest confidence marker for anything that does read `date` raw.
    tzConfirmed: userTimezoneConfirmed
  };
  entry.category = getBucket(entry);
  entry.originalLabel = entry.energy;

  await pendingWrites.enqueue(owner, entry, { domain, sessionId: startTs });
  loggedUntil = endTs;
  if (uid !== owner || generation !== attachmentGeneration) return;
  lastSessionByDomain[domain] = { startTs: entryStartTs, endTs };
  await storageArea.set({ [mergeSlot(owner)]: lastSessionByDomain });
  retryPending();
}

// ── Helpers ──
function getDomain(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (trackedSites[h]) return h;
    for (const domain of Object.keys(trackedSites)) {
      if (h === domain || h.endsWith('.' + domain)) return domain;
    }
    return null;
  } catch { return null; }
}

function getAnyDomain(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (!h || h === 'newtab' || url.startsWith('chrome://') || url.startsWith('edge://') || url.startsWith('about:')) return null;
    // Check if it matches a tracked site (use canonical domain key)
    if (trackedSites[h]) return h;
    for (const domain of Object.keys(trackedSites)) {
      if (h === domain || h.endsWith('.' + domain)) return domain;
    }
    return h; // Unknown domain — return as-is
  } catch { return null; }
}

async function fetchUserTimezone(uidVal, token) {
  const generation = attachmentGeneration;
  try {
    const url = `${FIREBASE_CONFIG.databaseURL}rooms/uid_${uidVal}/settings/timezone.json?auth=${token}`;
    const res  = await fetch(url);
    const tz   = await res.json();
    if (tz && typeof tz === 'string') await commitAuthentication(async () => {
      if (uid !== uidVal || attachmentGeneration !== generation) return;
      await chrome.storage.local.set({ userTimezone: tz, userTimezoneConfirmed: true });
      if (uid !== uidVal || attachmentGeneration !== generation) return;
      userTimezone = tz;
      userTimezoneConfirmed = true;
      console.log('[Chronasense] timezone set to', tz);
    });
    // No value at this path (e.g. manual room-code pairing, where the account's
    // settings live outside rooms/uid_<uid>) — leave userTimezone/confirmed as they
    // were rather than guessing; the caller already has a cached-or-device fallback.
  } catch (e) { console.warn('[Chronasense] could not fetch timezone', e); }
}

function toDateKey(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: userTimezone }).format(d);
}

function getBucket(entry) {
  switch (entry.energy) {
    case 'deep':     return 'deep_work';
    case 'shallow':  return 'shallow_work';
    case 'waste':    return 'waste';
    case 'recovery': return 'recovery';
    default:         return 'waste';
  }
}

// ── Message bridge (popup ↔ background) ──
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'SIGN_IN') {
    signIn().then(r => sendResponse({ ok: true, ...r })).catch(e => sendResponse({ ok: false, error: e }));
    return true;
  }
  if (msg.type === 'SIGN_OUT') {
    signOut().then(() => sendResponse({ ok: true })).catch(e => sendResponse({ ok: false, error: e.message }));
    return true;
  }
  if (msg.type === 'GET_STATUS') {
    const generation = attachmentGeneration;
    chrome.storage.local.get(['uid', 'email'], async (data) => {
      const accounting = await reportAccountingStatus();
      if (generation !== attachmentGeneration || data.uid !== uid) {
        sendResponse({ signedIn: !!uid, email: null, accounting: { pendingCount: 0, operationId: null, reason: 'account-detached' } }); return;
      }
      sendResponse({ signedIn: !!data.uid, email: data.email || null, accounting });
    });
    return true;
  }
  if (msg.type === 'GET_SITES') {
    sendResponse({ sites: trackedSites });
    return true;
  }
  if (msg.type === 'ADD_SITE') {
    chrome.storage.local.get(['customSites', 'removedSites'], (data) => {
      const customSites  = data.customSites  || {};
      const removedSites = (data.removedSites || []).filter(d => d !== msg.domain);
      customSites[msg.domain] = msg.label;
      saveSites(customSites, removedSites).then(() => sendResponse({ ok: true }));
    });
    return true;
  }
  if (msg.type === 'REMOVE_SITE') {
    chrome.storage.local.get(['customSites', 'removedSites'], (data) => {
      const customSites  = data.customSites  || {};
      const removedSites = data.removedSites || [];
      delete customSites[msg.domain];
      if (!removedSites.includes(msg.domain)) removedSites.push(msg.domain);
      saveSites(customSites, removedSites).then(() => sendResponse({ ok: true }));
    });
    return true;
  }
});
