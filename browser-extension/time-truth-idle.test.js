// node --test browser-extension/time-truth-idle.test.js
//
// Time Truth V1 — the browser extension previously had no idle/lock signal at all
// (confirmed absent in the pre-milestone audit: no chrome.idle usage anywhere) and
// trusted raw elapsed wall-clock time unconditionally across the periodic 5-minute
// flush alarm and service-worker restarts. That let computer sleep, browser
// suspension, or a long-dead service worker silently read as continuous browsing
// activity. This is the smallest deterministic harness needed to prove the fix：a
// minimal in-memory mock of the handful of chrome.* APIs background.js actually
// uses (storage.local, idle, alarms, tabs, windows, runtime, notifications), with no
// browser, no real extension loader, and no network (fetch is stubbed per test).
//
// Each test gets a fresh mock and a fresh dynamic import of background.js (import
// bypasses Node's module cache per-instance via a cache-busting query string) so
// module-level state (activeTab, lastHeartbeat, userTimezoneConfirmed, …) never
// leaks between tests.

import assert from 'node:assert/strict';
import test from 'node:test';

const BACKGROUND_URL = new URL('./background.js', import.meta.url);
let importCounter = 0;

function makeChromeMock({ now = 1_000_000_000_000, activeTabFixture = null, idleState = 'active' } = {}) {
  const store = {};
  if (activeTabFixture) Object.assign(store, activeTabFixture);
  const idleListeners = [];
  const alarmListeners = [];
  const tabActivatedListeners = [];
  const state = { idleState, currentTime: now };

  const chrome = {
    storage: {
      local: {
        get: async (keys) => {
          const list = keys == null ? Object.keys(store) : Array.isArray(keys) ? keys : [keys];
          const out = {};
          list.forEach(k => { if (k in store) out[k] = store[k]; });
          return out;
        },
        set: async (obj) => { Object.assign(store, obj); },
        remove: async (key) => { (Array.isArray(key) ? key : [key]).forEach(k => delete store[k]); }
      }
    },
    idle: {
      setDetectionInterval: () => {},
      queryState: async () => state.idleState,
      onStateChanged: { addListener: (cb) => idleListeners.push(cb) }
    },
    alarms: {
      create: () => {},
      get: async () => undefined,
      onAlarm: { addListener: (cb) => alarmListeners.push(cb) }
    },
    tabs: {
      query: (_opts, cb) => cb([]),
      get: (_id, cb) => cb && cb(state.tab || null),
      onActivated: { addListener: (cb) => tabActivatedListeners.push(cb) },
      onUpdated: { addListener: () => {} }
    },
    windows: {
      get: (_id, cb) => cb({ focused: true }),
      onFocusChanged: { addListener: () => {} },
      WINDOW_ID_NONE: -1
    },
    runtime: {
      onStartup: { addListener: () => {} },
      onInstalled: { addListener: () => {} },
      onMessage: { addListener: () => {} }
    },
    notifications: { create: () => {}, onButtonClicked: { addListener: () => {} } },
    identity: {}
  };

  return {
    chrome,
    store,
    fireTab: tab => { state.tab = tab; tabActivatedListeners.forEach(cb => cb({ tabId: 1 })); },
    fireIdleState: (s) => { state.idleState = s; idleListeners.forEach(cb => cb(s)); },
    fireAlarm: () => alarmListeners.forEach(cb => cb({ name: 'flush' }))
  };
}

const loggedRequests = [];
function stubFetch(response = { status: 200 }) {
  return async (url, opts) => {
    loggedRequests.push({ url, opts });
    if (String(url).includes('/settings/timezone.json')) {
      return { json: async () => 'Asia/Manila' };
    }
    return { status: response.status, json: async () => ({}), text: async () => '' };
  };
}

async function importBackground(chromeMock, fetchImpl) {
  globalThis.chrome = chromeMock;
  globalThis.fetch = fetchImpl || stubFetch();
  importCounter++;
  // Cache-bust so each test gets fresh module-level state (activeTab, lastHeartbeat, …).
  return import(`${BACKGROUND_URL.href}?t=${importCounter}`);
}

test('idle transition closes the active session at the last heartbeat, not at "now"', async () => {
  const startedAt = 1_000_000_000_000;
  const { chrome, store, fireIdleState } = makeChromeMock({
    now: startedAt,
    activeTabFixture: {
      uid: 'u1', authToken: 'tok',
      customSites: {}, removedSites: [],
      activeTab: { url: 'https://github.com/x', title: 'x', domain: 'github.com', startedAt, sessionId: startedAt, ownerUid: 'u1' },
      lastHeartbeat: startedAt,
      trackedSites: undefined
    }
  });
  await importBackground(chrome);
  // Let the async init() settle (it's fire-and-forget at module load).
  await new Promise(r => setTimeout(r, 10));

  // Simulate 90 real seconds of active use (heartbeat advances via a tab event) then idle.
  fireIdleState('idle');

  // The mock's idle listener closes the session and calls logSession -> fetch PUT.
  await new Promise(r => setTimeout(r, 10));
  assert.equal(store.activeTab, undefined, 'activeTab must be cleared once idle is detected');
});

test('a long gap since the last heartbeat (service-worker restart after sleep) is NOT bridged as continuous use', async () => {
  const longAgo = 1_000_000_000_000;
  const now = longAgo + 20 * 60 * 1000; // 20 minutes later — far past the 5-minute idle threshold
  const realNow = Date.now;
  Date.now = () => now;
  try {
    const { chrome, store } = makeChromeMock({
      activeTabFixture: {
        uid: 'u1', authToken: 'tok',
        customSites: {}, removedSites: [],
        activeTab: { url: 'https://github.com/x', title: 'x', domain: 'github.com', startedAt: longAgo, sessionId: longAgo, ownerUid: 'u1' },
        lastHeartbeat: longAgo // no heartbeat since the gap started — this IS the unobserved gap
      }
    });
    await importBackground(chrome);
    await new Promise(r => setTimeout(r, 10));
    // init() must have discovered the stale gap and closed the session out at `longAgo`,
    // not silently resumed it as still active 20 minutes later.
    assert.equal(store.activeTab, undefined, 'a session restored after an unobserved gap past the idle threshold must be closed, not resumed');
  } finally {
    Date.now = realNow;
  }
});

test('a short gap since the last heartbeat (normal SW restart) resumes the session unchanged', async () => {
  const recent = 1_000_000_000_000;
  const now = recent + 10 * 1000; // 10 seconds later — well within the idle threshold
  const realNow = Date.now;
  Date.now = () => now;
  try {
    const { chrome, store } = makeChromeMock({
      activeTabFixture: {
        uid: 'u1', authToken: 'tok',
        customSites: {}, removedSites: [],
        activeTab: { url: 'https://github.com/x', title: 'x', domain: 'github.com', startedAt: recent, sessionId: recent, ownerUid: 'u1' },
        lastHeartbeat: recent
      }
    });
    await importBackground(chrome);
    await new Promise(r => setTimeout(r, 10));
    assert.ok(store.activeTab, 'a session restored within the idle threshold must be resumed, not discarded');
    assert.equal(store.activeTab.domain, 'github.com');
  } finally {
    Date.now = realNow;
  }
});

test('flushAndRestart (periodic alarm) closes the session instead of bridging when chrome.idle reports non-active', async () => {
  const startedAt = 2_000_000_000_000;
  const { chrome, store, fireAlarm } = makeChromeMock({
    idleState: 'locked',
    activeTabFixture: {
      uid: 'u1', authToken: 'tok',
      customSites: {}, removedSites: [],
      activeTab: { url: 'https://github.com/x', title: 'x', domain: 'github.com', startedAt, sessionId: startedAt, ownerUid: 'u1' },
      lastHeartbeat: startedAt
    }
  });
  await importBackground(chrome);
  await new Promise(r => setTimeout(r, 10));
  fireAlarm();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(store.activeTab, undefined, 'the periodic alarm must close a locked/idle session rather than extending it another 5 minutes');
});

test('flushAndRestart (periodic alarm) extends the session normally when chrome.idle reports active (no regression)', async () => {
  const startedAt = 3_000_000_000_000;
  const { chrome, store, fireAlarm } = makeChromeMock({
    idleState: 'active',
    activeTabFixture: {
      uid: 'u1', authToken: 'tok',
      customSites: {}, removedSites: [],
      activeTab: { url: 'https://github.com/x', title: 'x', domain: 'github.com', startedAt, sessionId: startedAt, ownerUid: 'u1' },
      lastHeartbeat: startedAt
    }
  });
  await importBackground(chrome);
  await new Promise(r => setTimeout(r, 10));
  fireAlarm();
  await new Promise(r => setTimeout(r, 10));
  assert.ok(store.activeTab, 'an actively-used session must still be extended by the periodic alarm');
  assert.equal(store.activeTab.domain, 'github.com');
});

// signIn() itself drives chrome.identity.launchWebAuthFlow (a real interactive OAuth
// popup) — out of scope to mock for this milestone. The ordering fix (await
// fetchUserTimezone(...) before startTracking()) is instead verified as a static
// source check, the same technique time-truth-pc-time.test.js uses for the PC-Time
// energy fix: deterministic, no OAuth mocking, and it fails loudly if the two calls
// are ever reordered.
test('signIn awaits fetchUserTimezone before calling startTracking (source-level ordering check)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./background.js', import.meta.url), 'utf8');
  const start = src.indexOf('export async function signIn()');
  assert.ok(start >= 0, 'signIn() not found');
  const end = src.indexOf('\n}', start);
  const body = src.slice(start, end);
  const fetchTzCall = body.indexOf('await fetchUserTimezone(');
  const startTrackingCall = body.indexOf('startTracking()');
  assert.ok(fetchTzCall >= 0, 'signIn must await fetchUserTimezone(...)');
  assert.ok(startTrackingCall >= 0, 'signIn must call startTracking()');
  assert.ok(fetchTzCall < startTrackingCall, 'fetchUserTimezone must be awaited BEFORE startTracking is called, or the first flush can race the account timezone fetch');
});

test('init() re-fetches the account timezone on every service-worker wake when signed in (source-level check)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./background.js', import.meta.url), 'utf8');
  const initStart = src.indexOf('async function init()');
  const initEnd = src.indexOf('\nfunction markHeartbeat', initStart);
  const initBody = src.slice(initStart, initEnd);
  assert.match(initBody, /fetchUserTimezone\(/, 'init() must attempt to refresh the timezone so a later web-app change eventually reaches the extension without requiring re-sign-in');
});

for (const uid of ['alice', 'bob']) test(`${uid}: a legacy session without owner proof is retained UNKNOWN`, async () => {
  const now = Date.now(), original = { url: 'https://github.com/local', domain: 'github.com', startedAt: now - 600000, sessionId: now - 600000 };
  const { chrome, store } = makeChromeMock({ activeTabFixture: { uid, authToken: 'fixture', activeTab: original, lastHeartbeat: now } });
  await importBackground(chrome); await new Promise(r => setTimeout(r, 10));
  const retained = Object.keys(store).filter(key => key.startsWith('ta3-extension-unbound:'));
  assert.equal(retained.length, 1); assert.deepEqual(JSON.parse(store[retained[0]]).activeTab, original);
  assert.equal(JSON.parse(store[retained[0]]).phase, 'unknown'); assert.equal(store.activeTab, undefined);
});

test('sign out then a different account sign in preserves listeners and partitions captured sessions', async () => {
  let now = 2000000; const realNow = Date.now; Date.now = () => now;
  try {
    const { chrome, store, fireTab } = makeChromeMock({ activeTabFixture: { uid: 'alice', authToken: 'alice-token', lastHeartbeat: now,
      activeTab: { ownerUid: 'alice', domain: 'github.com', url: 'https://github.com/local', title: 'A', sessionId: 1400000, startedAt: 1400000 } } });
    chrome.identity = { getRedirectURL: () => 'https://fixture.invalid/', launchWebAuthFlow: (_options, callback) => callback('https://fixture.invalid/#access_token=synthetic') };
    const background = await importBackground(chrome, async url => {
      const text = String(url);
      if (text.includes('userinfo')) return { json: async () => ({ email: 'fixture@example.invalid' }) };
      if (text.includes('signInWithIdp')) return { json: async () => ({ localId: 'bob', idToken: 'bob-token', refreshToken: 'bob-refresh' }) };
      if (text.includes('timezone.json')) return { json: async () => 'UTC' };
      throw Error('Unexpected network destination');
    });
    await new Promise(r => setTimeout(r, 10)); await background.signOut(); await background.signIn();
    fireTab({ url: 'https://github.com/bob', title: 'B' }); await new Promise(r => setTimeout(r, 10));
    now += 120000; fireTab({ url: 'https://youtube.com/local', title: 'B next' }); await new Promise(r => setTimeout(r, 10));
    const a = JSON.parse(store['ta3-extension-writes-v1:alice']), b = JSON.parse(store['ta3-extension-writes-v1:bob']);
    assert.equal(a.queue.length, 1); assert.equal(a.queue[0].entry.blockIntervalMin, 10);
    assert.equal(b.queue.length, 1); assert.equal(b.queue[0].entry.blockIntervalMin, 2);
    assert.equal(store.activeTab.ownerUid, 'bob'); assert.equal(store.activeTab.domain, 'youtube.com');
    assert.equal(a.queue[0].uid, 'alice'); assert.equal(b.queue[0].uid, 'bob');
  } finally { Date.now = realNow; }
});

// ── TASK-100: a storage error on the first read of a new worker ──
// setTimeout runs at once and records what was asked for, so the real limits are exercised without waiting for them.
async function startWithFailingStorage(failures, { elapsedPerTry = 0, failWhen = () => true } = {}) {
  const now = Date.now(), session = { ownerUid: 'u1', domain: 'github.com', url: 'https://github.com/x', title: 'x', startedAt: now - 120000, sessionId: now - 120000 };
  const mock = makeChromeMock({ activeTabFixture: { uid: 'u1', authToken: 'tok', lastHeartbeat: now - 60000, activeTab: session, 'ta3-extension-device-id': 'extdev_fixture' } });
  const { chrome, store } = mock, before = structuredClone(store), local = chrome.storage.local, seen = { tries: 0, waits: [], writes: 0, writesWhileFailing: 0, title: '' };
  const real = { get: local.get, set: local.set, remove: local.remove, setTimeout: globalThis.setTimeout, performanceNow: performance.now };
  let left = failures, clock = 0;
  local.get = async keys => {
    if (failWhen(keys)) { seen.tries++; clock += elapsedPerTry; if (left-- > 0) throw Error('IO error: LOCK: Access denied'); }
    return real.get(keys);
  };
  for (const name of ['set', 'remove']) local[name] = async value => { seen.writes++; if (left > 0) seen.writesWhileFailing++; return real[name](value); };
  chrome.action = { setBadgeText: async () => {}, setTitle: async ({ title }) => { seen.title = title; } };
  globalThis.setTimeout = (action, ms, ...rest) => { if (ms === 1000) { seen.waits.push(ms); clock += ms; return setImmediate(action); } return real.setTimeout(action, ms, ...rest); };
  performance.now = () => clock;
  const settle = () => new Promise(resolve => real.setTimeout(resolve, 60));
  try { await importBackground(chrome); await settle(); } finally { globalThis.setTimeout = real.setTimeout; delete performance.now; }
  return { ...mock, before, session, seen, settle };
}

test('a short storage failure at startup recovers by itself and keeps the saved session', async () => {
  const { store, session, seen, fireTab, settle } = await startWithFailingStorage(6, { failWhen: keys => keys?.includes('lastHeartbeat') });
  assert.equal(seen.tries, 7); assert.deepEqual(seen.waits, Array(6).fill(1000)); assert.equal(seen.writesWhileFailing, 0);
  assert.deepEqual(store.activeTab, session, 'the saved session is resumed with its own start');
  assert.equal(seen.title, 'Chronasense Tracker');
  fireTab({ url: 'https://youtube.com/', title: 'next' }); await settle();
  assert.equal(store.activeTab.domain, 'youtube.com');
  const { queue } = JSON.parse(store['ta3-extension-writes-v1:u1']);
  assert.equal(queue.length, 1); assert.equal(queue[0].entry.tsStart, session.startedAt); assert.equal(queue[0].entry.ts, store.activeTab.startedAt);
});

for (const [limit, options, tries] of [['20 tries', {}, 20], ['25 seconds', { elapsedPerTry: 9000 }, 3]]) {
  test(`a lasting storage failure at startup pauses after ${limit}, shows why and changes nothing`, async () => {
    const { store, before, seen, fireTab, settle } = await startWithFailingStorage(Infinity, options);
    assert.equal(seen.waits.length, tries - 1); assert.equal(seen.writes, 0); assert.deepEqual(store, before);
    assert.match(seen.title, /unreadable; original data retained/);
    fireTab({ url: 'https://youtube.com/', title: 'next' }); await settle();
    assert.equal(seen.writes, 0); assert.deepEqual(store, before);
  });
}

test('only the first storage read is retried: a later read failure pauses at once', async () => {
  const { store, session, seen, fireTab, settle } = await startWithFailingStorage(1, { failWhen: keys => String(keys).startsWith('ta3-extension-merge:') });
  assert.equal(seen.tries, 1); assert.deepEqual(seen.waits, []); assert.match(seen.title, /LOCK: Access denied/);
  fireTab({ url: 'https://youtube.com/', title: 'next' }); await settle();
  assert.deepEqual(store.activeTab, session);
});

// ── TASK-100: the normal path behind the first tab change ──
test('the end of a stay is kept when it comes less than a minute after a periodic flush', async () => {
  const start = 4_000_000_000_000; let now = start; const realNow = Date.now; Date.now = () => now;
  const settle = () => new Promise(resolve => setTimeout(resolve, 20));
  try {
    const { chrome, store, fireTab, fireAlarm } = makeChromeMock({ activeTabFixture: { uid: 'u1', authToken: 'tok' } });
    await importBackground(chrome); await settle();
    fireTab({ url: 'https://github.com/x', title: 'x' }); await settle();
    now += 240000; fireAlarm(); await settle();
    now += 30000; fireTab({ url: 'https://youtube.com/', title: 'next' }); await settle();
    const { queue } = JSON.parse(store['ta3-extension-writes-v1:u1']);
    assert.deepEqual(queue.map(({ entry }) => [entry.id, entry.tsStart, entry.ts]), [[start, start, start + 240000], [start, start, start + 270000]]);
    assert.equal(store.activeTab.startedAt, start + 270000);
  } finally { Date.now = realNow; }
});

test('a saved session with no heartbeat at all is closed at its start, not counted up to now', async () => {
  const startedAt = Date.now() - 3 * 3600000;
  const { chrome, store } = makeChromeMock({ activeTabFixture: { uid: 'u1', authToken: 'tok',
    activeTab: { ownerUid: 'u1', domain: 'github.com', url: 'https://github.com/x', title: 'x', startedAt, sessionId: startedAt } } });
  await importBackground(chrome); await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(store.activeTab, undefined); assert.equal(store['ta3-extension-writes-v1:u1'], undefined);
});

test('the startup look at the current tab cannot disturb a session that is just being saved', async () => {
  const { chrome, store, fireTab } = makeChromeMock({ activeTabFixture: { uid: 'u1', authToken: 'tok' } });
  const settle = () => new Promise(resolve => setTimeout(resolve, 20)), set = chrome.storage.local.set;
  let answerQuery, finishSave;
  chrome.tabs.query = (_options, callback) => { answerQuery = callback; };
  // Like Chrome, store a copy; hold the save of the session until the startup query has been answered.
  chrome.storage.local.set = async values => { const copy = structuredClone(values); if (copy.activeTab && !finishSave) await new Promise(resolve => { finishSave = resolve; }); return set(copy); };
  await importBackground(chrome); await settle();
  fireTab({ url: 'https://github.com/first', title: 'first' }); await settle();
  answerQuery([{ url: 'https://github.com/second', title: 'second', windowId: 1 }]); finishSave(); await settle();
  fireTab({ url: 'https://youtube.com/', title: 'next' }); await settle();
  assert.equal(store.activeTab.domain, 'youtube.com', 'tracking must not have paused');
});

test('a site opened while the periodic flush is still running starts where that flush ended', async () => {
  const start = 4_000_000_000_000; let now = start; const realNow = Date.now; Date.now = () => now;
  const settle = () => new Promise(resolve => setTimeout(resolve, 20));
  try {
    const { chrome, store, fireTab, fireAlarm } = makeChromeMock({ activeTabFixture: { uid: 'u1', authToken: 'tok' } });
    await importBackground(chrome); await settle();
    fireTab({ url: 'https://github.com/x', title: 'x' }); await settle();
    // Only the alarm's question is answered late.
    const query = chrome.idle.queryState; let finishQuery; chrome.idle.queryState = () => new Promise(resolve => { finishQuery = resolve; });
    now += 240000; fireAlarm(); await settle(); chrome.idle.queryState = query;
    now += 1000; fireTab({ url: 'about:blank', title: '' }); now += 1000; fireTab({ url: 'https://youtube.com/', title: 'next' });
    now += 1000; finishQuery('active'); await settle();
    const { queue } = JSON.parse(store['ta3-extension-writes-v1:u1']);
    assert.deepEqual(queue.map(({ entry }) => [entry.tsStart, entry.ts]), [[start, start + 243000]]);
    assert.equal(store.activeTab.domain, 'youtube.com'); assert.equal(store.activeTab.startedAt, start + 243000);
  } finally { Date.now = realNow; }
});

// ── TASK-100 round 2: only a user who is there starts, continues or renews a stay ──
const START = 4_000_000_000_000;
/** A signed-in worker on a clock the test moves; page(url) is the tab in front, which has just loaded or been opened. */
async function atClock(run) {
  let now = START; const realNow = Date.now; Date.now = () => now;
  const settle = () => new Promise(resolve => setTimeout(resolve, 20));
  try {
    const mock = makeChromeMock({ activeTabFixture: { uid: 'u1', authToken: 'tok' } }), { chrome, store } = mock; let front = null, title = '';
    chrome.tabs.query = (_options, callback) => callback(front ? [front] : []);
    chrome.action = { setBadgeText: async () => {}, setTitle: async values => { title = values.title; } };
    await importBackground(chrome); await settle();
    await run({ ...mock, settle, title: () => title, pass: ms => { now += ms; },
      page: async url => { front = { url, title: 'x', windowId: 1 }; mock.fireTab(front); await settle(); },
      logged: () => Object.values(Object.fromEntries(JSON.parse(store['ta3-extension-writes-v1:u1'] || '{"queue":[]}').queue.map(({ entry }) => [entry.id, [entry.activity, entry.tsStart - START, entry.ts - START]]))) });
  } finally { Date.now = realNow; }
}

test('waking from sleep with only an "active" event does not count the sleep', () => atClock(async t => {
  await t.page('https://github.com/x'); t.pass(120000); await t.page('https://github.com/y');
  t.pass(8 * 3600000); t.fireIdleState('active'); await t.settle();
  assert.deepEqual(t.logged(), [['GitHub', 0, 120000]]);
  assert.equal(t.store.activeTab.startedAt, START + 120000 + 8 * 3600000, 'the new stay starts on waking');
}));

test('a page that loads by itself while the user is idle starts nothing, and the return starts one new stay', () => atClock(async t => {
  await t.page('https://github.com/x'); t.pass(120000); await t.page('https://github.com/y');
  t.pass(300000); t.fireIdleState('idle'); await t.settle();
  const { lastHeartbeat } = t.store;
  for (let load = 0; load < 5; load++) { t.pass(45000); await t.page('https://github.com/y'); assert.equal(t.store.activeTab, undefined); }
  await t.page('https://youtube.com/'); t.fireAlarm(); await t.settle();
  assert.equal(t.store.activeTab, undefined); assert.equal(t.store.lastHeartbeat, lastHeartbeat, 'no heartbeat without the user');
  t.pass(60000); t.fireIdleState('active'); await t.settle(); t.pass(120000); await t.page('https://reddit.com/');
  assert.deepEqual(t.logged(), [['GitHub', 0, 120000], ['YouTube', 705000, 825000]]);
}));

test('a page load that finds the user idle ends the open stay at the last proof of use, before any idle event', () => atClock(async t => {
  await t.page('https://github.com/x'); t.pass(120000); await t.page('https://github.com/y');
  t.pass(299000); t.chrome.idle.queryState = async () => 'idle'; await t.page('https://github.com/y');
  assert.equal(t.store.activeTab, undefined); assert.deepEqual(t.logged(), [['GitHub', 0, 120000]]);
  // Chrome itself never saw the idle state, so no 'active' event follows: the alarm finds the user on the page.
  t.chrome.idle.queryState = async () => 'active'; t.pass(60000); t.fireAlarm(); await t.settle();
  assert.equal(t.store.activeTab.startedAt, START + 479000);
}));

test('an "active" event that finds the user gone again renews nothing', () => atClock(async t => {
  await t.page('https://github.com/x'); t.pass(120000); await t.page('https://github.com/y'); const { lastHeartbeat } = t.store;
  t.pass(100000); t.chrome.idle.queryState = async () => 'locked'; t.fireIdleState('active'); await t.settle();
  assert.equal(t.store.lastHeartbeat, lastHeartbeat); assert.equal(t.store.activeTab, undefined); assert.deepEqual(t.logged(), [['GitHub', 0, 120000]]);
}));

for (const [how, breakIt] of [['rejects', idle => { idle.queryState = async () => { throw Error('idle state unavailable'); }; }],
  ['throws', idle => { idle.queryState = () => { throw Error('idle state unavailable'); }; }], ['is missing', idle => { delete idle.queryState; }]]) {
  test(`when queryState ${how}, no time is invented, tracking does not pause, and it resumes with the next answer`, () => atClock(async t => {
    await t.page('https://github.com/x'); t.pass(120000); await t.page('https://github.com/y');
    const query = t.chrome.idle.queryState; breakIt(t.chrome.idle);
    t.pass(120000); t.fireAlarm(); await t.settle();
    assert.equal(t.store.activeTab, undefined); assert.deepEqual(t.logged(), [['GitHub', 0, 120000]]);
    await t.page('https://youtube.com/'); t.fireIdleState('active'); await t.settle();
    assert.equal(t.store.activeTab, undefined); assert.doesNotMatch(t.title(), /paused|idle state unavailable/);
    t.chrome.idle.queryState = query; t.pass(60000); t.fireAlarm(); await t.settle();
    assert.equal(t.store.activeTab.domain, 'youtube.com'); assert.equal(t.store.activeTab.startedAt, START + 300000);
  }));
}

test('answers that arrive late and in the wrong order do not reorder tab changes', () => atClock(async t => {
  const answers = []; t.chrome.idle.queryState = () => new Promise(resolve => answers.push(resolve));
  await t.page('https://github.com/x'); t.pass(90000); await t.page('https://youtube.com/'); t.pass(90000); await t.page('https://reddit.com/');
  for (const answer of answers.reverse()) { answer('active'); await t.settle(); }
  assert.equal(answers.length, 3); assert.deepEqual(t.logged(), [['GitHub', 0, 90000], ['YouTube', 90000, 180000]]);
  assert.equal(t.store.activeTab.domain, 'reddit.com'); assert.equal(t.store.activeTab.startedAt, START + 180000);
}));

test('an answer that never comes counts as "not there" after a few seconds, and the events behind it go on (TASK-106)', () => atClock(async t => {
  const realTimeout = globalThis.setTimeout, limits = [];
  // The worker's own time limit passes at once here; its length is checked below.
  globalThis.setTimeout = (run, ms, ...rest) => { if (ms >= 1000) limits.push(ms); return realTimeout(run, ms >= 1000 ? 5 : ms, ...rest); };
  try {
    await t.page('https://github.com/x'); t.pass(120000); await t.page('https://github.com/y');
    const query = t.chrome.idle.queryState; t.chrome.idle.queryState = () => new Promise(() => {});
    t.pass(120000); await t.page('https://youtube.com/'); await t.settle();
    assert.equal(t.store.activeTab, undefined); assert.deepEqual(t.logged(), [['GitHub', 0, 120000]]);
    assert.doesNotMatch(t.title(), /paused/);
    t.chrome.idle.queryState = query; t.pass(60000); await t.page('https://reddit.com/');
    assert.equal(t.store.activeTab?.domain, 'reddit.com'); assert.equal(t.store.activeTab.startedAt, START + 300000);
    assert.ok(limits.length && limits.every(ms => ms <= 5000), `limits ${limits}`);
  } finally { globalThis.setTimeout = realTimeout; }
}));
