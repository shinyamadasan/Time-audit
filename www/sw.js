// ChronaSense Service Worker
// Handles background ping notifications, audio asset caching, and opening the app without a network

const SW_VERSION = '1.2.0';
const AUDIO_CACHE = 'chrona-audio-v1';
const OLD_APP_SHELL_CACHE = 'ta3-sw';

// ── Opening without a network (TASK-121, DECISIONS #83) ───
// OFF SWITCH: release this file with `false`. Every stored set is deleted and the browser opens the app as before.
const OFFLINE_OPENING = true;
// The Android app carries its files itself and serves them from https://localhost, so all of this is off there.
const APP_FILES_ON = OFFLINE_OPENING && self.location?.origin !== 'https://localhost';
const SET_PREFIX = 'chrona-app-files-'; // one cache = one version of the app
const WAIT_MS = 4000;           // no answer for this long: open the stored set
const PATIENT_WAIT_MS = 20000;  // once, after an answer that did come but too late: a slow line must not stay on an old version
const BELT_MS = 30000;          // longer than any wait in openApp()
const STORE_LIMIT_MS = 120000;
const FONT_SHEET_LIMIT_MS = 10000;
const ROOM_TO_LEAVE = 50 * 1024 * 1024; // with less than this free for the site, no app files are stored

let _pingTimer = null;
// Bound receipts for recent sessions, including Stop tombstones, rather than every interval.
const MAX_PING_SESSIONS = 16;
const _pingSessions = new Map();

function pingSession(key) {
  if (!_pingSessions.has(key)) {
    _pingSessions.set(key, { lastShownDue: 0, ended: false });
    if (_pingSessions.size > MAX_PING_SESSIONS) _pingSessions.delete(_pingSessions.keys().next().value);
  }
  return _pingSessions.get(key);
}

function clearPing(sessionKey) {
  if (_pingTimer && (!sessionKey || _pingTimer.sessionKey === sessionKey)) {
    clearTimeout(_pingTimer.id);
    _pingTimer = null;
  }
}

function deliverPing(sessionKey, dueAt, snoozed = false) {
  const session = pingSession(sessionKey);
  if (session.ended || dueAt <= session.lastShownDue) return Promise.resolve();
  session.lastShownDue = dueAt;
  if (_pingTimer?.sessionKey === sessionKey && _pingTimer.dueAt <= dueAt) clearPing(sessionKey);
  const options = snoozed ? {
    body: 'Time to log that block.', requireInteraction: true, tag: 'chrona-ping',
    renotify: true, vibrate: [200, 100, 200]
  } : {
    body: 'What were you doing? Tap to log it.',
    icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="%230b0b0c"/><circle cx="50" cy="50" r="28" fill="none" stroke="%234cc7f0" stroke-width="6"/><text x="50" y="57" text-anchor="middle" font-size="24" fill="%234cc7f0" font-family="monospace" font-weight="bold">T</text></svg>',
    badge: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="%234cc7f0"/></svg>',
    requireInteraction: true, tag: 'chrona-ping', renotify: true, vibrate: [200, 100, 200],
    actions: [{ action: 'log', title: 'Log it' }, { action: 'snooze', title: 'Snooze 5 min' }]
  };
  options.data = { sessionKey, dueAt };
  return Promise.resolve().then(() => self.registration.showNotification(snoozed ? '⏱ Snooze over' : '⏱ Block complete', options)).catch(() => {});
}

function schedulePing(sessionKey, dueAt, delayMs, snoozed = false) {
  const session = pingSession(sessionKey);
  if (session.ended || dueAt <= session.lastShownDue) return;
  clearPing();
  _pingTimer = { sessionKey, dueAt, id: setTimeout(() => {
    deliverPing(sessionKey, dueAt, snoozed);
  }, delayMs) };
}

// ── Message handler (from page) ──────────────────────────
self.addEventListener('message', event => {
  const { action, delayMs } = event.data || {};
  if (action === 'store-app-files') {
    if (APP_FILES_ON && !openedFromSet.get(event.source?.id)) event.waitUntil(storeAppFiles(event.data));
    return;
  }
  // Retain the unkeyed backup protocol for older clients.
  const sessionKey = typeof event.data?.sessionKey === 'string' ? event.data.sessionKey : 'legacy';
  const dueAt = Number.isFinite(event.data?.dueAt) ? event.data.dueAt : Date.now() + (delayMs || 0);

  if (action === 'schedule-ping') {
    if (!Number.isFinite(delayMs) || delayMs <= 0) return;
    schedulePing(sessionKey, dueAt, delayMs);
  } else if (action === 'ping-due') {
    if (!Number.isFinite(event.data?.dueAt)) return;
    event.waitUntil(deliverPing(sessionKey, dueAt));
  } else if (action === 'cancel-ping') {
    clearPing(sessionKey);
    if (event.data?.endSession) pingSession(sessionKey).ended = true;
  }
});

// ── Notification click handler ────────────────────────────
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const sessionKey = event.notification.data?.sessionKey || 'legacy';
  if (pingSession(sessionKey).ended) return;

  if (event.action === 'snooze') {
    // Reschedule for 5 minutes
    schedulePing(sessionKey, Date.now() + 5 * 60 * 1000, 5 * 60 * 1000, true);
    return;
  }

  // 'log' action or tap on notification body — focus/open the app
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      // If app tab is already open, focus it and tell it to open the log
      for (const client of list) {
        if (client.url.includes('shinyamadasan.github.io') || client.url.includes('localhost') || client.url.includes('127.0.0.1')) {
          client.focus();
          client.postMessage({ action: 'open-log' });
          return;
        }
      }
      // Otherwise open a new tab
      return clients.openWindow('./').then(client => {
        if (client) {
          // Small delay to let the app load before sending the message
          setTimeout(() => client.postMessage({ action: 'open-log' }), 1500);
        }
      });
    })
  );
});

// ── The stored set of app files ───────────────────────────
// Network first. A set is written after a complete online start and counts only once its info record, written last, is there.
// Only app files: the page, and scripts, styles and fonts of this app, or of another site when the page itself names them in a tag.
const openedFromSet = new Map(); // client id -> { cache, urls } of a page opened from a set, or null for a page from the network, which is left alone
const clientUrl = id => new URL(`__client-${id}`, self.registration.scope).href; // also kept in the set, for a worker that is stopped and started again meanwhile
const setInfoUrl = () => new URL('__app-files-set', self.registration.scope).href;
const sameItems = (a, b) => a.length === b.length && a.every((item, i) => item === b[i]);

function isAppPage(url) {
  const { origin, pathname } = new URL(url), scope = new URL(self.registration.scope);
  return origin === scope.origin && (pathname === scope.pathname || pathname === scope.pathname + 'index.html');
}
function isOwnFile(url) {
  return url.startsWith(self.registration.scope) && /\.(?:js|css|woff2)$/.test(new URL(url).pathname) && !new URL(url).pathname.endsWith('/sw.js');
}

/** The newest complete set: { name, cache, info, page }, or null. */
async function currentSet() {
  for (let attempt = 0; attempt < 2; attempt++) { // a second look, in case another tab has just replaced the set
    let best = null;
    for (const name of await caches.keys()) {
      if (!name.startsWith(SET_PREFIX)) continue;
      const info = await (await caches.match(setInfoUrl(), { cacheName: name }))?.json();
      if (info && (!best || info.seq > best.info.seq)) best = { name, info };
    }
    if (!best) return null;
    const cache = await caches.open(best.name), page = await cache.match(self.registration.scope);
    if (page) return { ...best, cache, page };
  }
  return null;
}
const writeSetInfo = (cache, info) => cache.put(setInfoUrl(), new Response(JSON.stringify(info), { headers: { 'content-type': 'application/json' } }));
const setPatient = (set, patient) => (!!set.info.patient === patient ? null : writeSetInfo(set.cache, Object.assign(set.info, { patient }))?.catch(() => {}));
const dropSets = async keep => { for (const name of await caches.keys()) if (name.startsWith(SET_PREFIX) && name !== keep) await caches.delete(name); };

async function openApp(event) {
  // no-cache: always ask the server whether this page is still the current one. Without that the browser may hand out a page from the
  // last 10 minutes with no network at all, and its scripts, a little older or never fully downloaded, are then missing.
  if (openedFromSet.size >= 20) openedFromSet.delete(openedFromSet.keys().next().value);
  openedFromSet.set(event.resultingClientId, null);
  const network = fetch(event.request.url, { cache: 'no-cache', redirect: 'manual' });
  const answered = network.then(answer => (answer.status >= 500 ? null : answer), () => null);
  const set = currentSet().catch(() => null);
  let timer, tooLate = false;
  const first = await Promise.race([answered, set.then(found => found
    ? new Promise(done => { timer = setTimeout(() => { tooLate = true; done(null); }, found.info.patient ? PATIENT_WAIT_MS : WAIT_MS); })
    : network)]);
  if (first) { // online: the answer of the server goes straight to the page and waits for nothing here
    event.waitUntil(set.then(found => { clearTimeout(timer); return found && setPatient(found, false); }));
    return first;
  }
  const found = await set;
  clearTimeout(timer);
  if (!found) return network;
  event.waitUntil((async () => {
    await setPatient(found, false);
    if (!tooLate) return;
    const late = await answered;
    if (late) { late.body?.cancel(); await setPatient(found, true); }
  })());
  await found.cache.put(clientUrl(event.resultingClientId), new Response('')).catch(() => {});
  openedFromSet.set(event.resultingClientId, { cache: found.cache, urls: new Set(found.info.urls) });
  return found.page;
}

/** Safety belt: if openApp() fails or never ends, the page comes from the network as if it were not there. The browser replaces a faulty
 *  sw.js only after a page has opened, so a page that never opens would keep the faulty file. */
async function openAppSafely(event) {
  let timer;
  const plain = () => fetch(event.request), opened = openApp(event);
  const belt = new Promise(done => { timer = setTimeout(done, BELT_MS); }).then(() => Promise.any([opened, plain()]));
  return Promise.race([opened, belt]).catch(plain).finally(() => clearTimeout(timer));
}

/** The answer for a file of a page that was opened from a set, or null when it is not an app file. Never a newer file from the network: that would be a mix. */
function fileOfSet(event) {
  const { clientId, request } = event;
  if (request.method !== 'GET' || !clientId) return null;
  if (openedFromSet.has(clientId)) return answerFromSet(openedFromSet.get(clientId), request.url);
  if (!['script', 'style', 'font'].includes(request.destination)) return null;
  // This run of the worker has not seen the page: the browser stopped the worker, or a new sw.js took over. The sets know whether it was opened from one.
  if (!_asked.has(clientId)) _asked.set(clientId, findClient(clientId).catch(() => null).then(from => { openedFromSet.set(clientId, from); _asked.delete(clientId); return from; }));
  return _asked.get(clientId).then(from => answerFromSet(from, request.url) || fetch(request));
}
const _asked = new Map();
async function findClient(id) {
  for (const name of await caches.keys()) {
    if (!name.startsWith(SET_PREFIX) || !await caches.match(clientUrl(id), { cacheName: name })) continue;
    const cache = await caches.open(name), info = await (await cache.match(setInfoUrl())).json();
    return { cache, urls: new Set(info.urls) };
  }
  return null;
}
function answerFromSet(from, url) {
  if (!from) return null;
  if (from.urls.has(url)) return from.cache.match(url, { ignoreVary: true }).then(hit => hit || Response.error());
  return isOwnFile(url) ? Response.error() : null;
}

let _storing = Promise.resolve(); // one at a time
function storeAppFiles(message) {
  _storing = _storing.then(() => writeSet(message)).catch(error => console.warn('[SW] App files not stored:', error?.message || error));
  return _storing;
}

async function writeSet({ html, urls, openedAt }) {
  if (typeof html !== 'string' || !Array.isArray(urls)) return;
  const { scope } = self.registration, current = await currentSet();
  // A tab that was opened earlier never replaces the set of a later one (unless the clock was set back since).
  if (current && openedAt < current.info.openedAt && current.info.openedAt <= Date.now()) return;
  const wanted = [...new Set(urls)].filter(url => isOwnFile(url) || (!url.startsWith(scope) && html.includes(`"${url}"`))).sort();
  const page = html.replace('<html ', '<html data-app-files="stored" ');
  const stop = new AbortController(), limit = setTimeout(() => stop.abort(), STORE_LIMIT_MS);
  // A file with a version in its address is the one this page has just used, so it comes from the browser's cache. A file without one is checked with the server.
  const get = (url, cache, signal = stop.signal) => fetch(url, { cache, signal });
  const versioned = url => !url.startsWith(scope) || url.includes('?v=');
  if (current && sameItems(wanted, current.info.wanted) && await current.page.text() === page) {
    // Every own file, also one with a version: while a release spreads, the server can answer a new address with the old file. The browser's copy
    // is later replaced, and then the set is stored again. This reads the browser's cache only.
    const same = await Promise.all(wanted.filter(isOwnFile).map(async url => {
      const [now, kept] = await Promise.all([get(url, 'force-cache'), current.cache.match(url, { ignoreVary: true })]);
      now.body?.cancel();
      return now.headers.get('etag') === kept?.headers.get('etag');
    }));
    if (same.every(Boolean)) return;
  }
  const { quota, usage } = await self.navigator?.storage?.estimate?.() || {};
  if (quota && quota - usage < ROOM_TO_LEAVE) throw Error('no room');
  await dropSets(current?.name); // what an interrupted download left behind
  const name = SET_PREFIX + Date.now(), cache = await caches.open(name), stored = [];
  try {
    const files = wanted.map(async url => {
      // The font sheet of another site is not needed to open the app, so it may fail and may not hold up the rest. Everything else is needed.
      const needed = url.startsWith(scope) || new URL(url).pathname.endsWith('.js');
      try {
        const answer = await get(url, versioned(url) ? 'force-cache' : 'no-cache', needed ? stop.signal : AbortSignal.timeout(FONT_SHEET_LIMIT_MS));
        if (!answer.ok || /text\/html/.test(answer.headers.get('content-type'))) throw Error(`${answer.status} ${url}`);
        await cache.put(url, answer);
        stored.push(url);
      } catch (error) {
        if (needed || error?.name === 'QuotaExceededError') throw error;
      }
    });
    await Promise.all(files).catch(async error => { stop.abort(); await Promise.allSettled(files); throw error; }); // nothing is still writing when the half set is deleted
    // Still the same page on the server: no release came in while the files were fetched, so they belong together.
    if (await (await get(scope, 'no-cache')).text() !== html) throw Error('a release came in between');
    await cache.put(scope, new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
    await writeSetInfo(cache, { seq: (current?.info.seq || 0) + 1, openedAt, wanted, urls: stored });
  } catch (error) {
    await caches.delete(name);
    throw error;
  } finally {
    clearTimeout(limit);
  }
  await dropSets(name);
}

// ── Requests ──────────────────────────────────────────────
self.addEventListener('fetch', event => {
  if (APP_FILES_ON) {
    if (event.request.mode === 'navigate') {
      if (event.request.method === 'GET' && isAppPage(event.request.url)) event.respondWith(openAppSafely(event));
      return;
    }
    const file = fileOfSet(event);
    if (file) { event.respondWith(file); return; }
  }
  // Audio (cache-first, network fallback): caches lo-fi tracks after first play so Focus Mode works offline.
  if (!event.request.url.includes('/Sounds/') || !event.request.url.endsWith('.mp3')) return;
  event.respondWith(
    caches.open(AUDIO_CACHE).then(cache =>
      cache.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(response => {
          if (response.ok) cache.put(event.request, response.clone());
          return response;
        });
      })
    )
  );
});

// ── Install & activate ────────────────────────────────────
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  // Clean up old audio caches, the retired inline app-shell cache, and (switched off) the stored app files.
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k === OLD_APP_SHELL_CACHE || (!APP_FILES_ON && k.startsWith(SET_PREFIX)) || (k.startsWith('chrona-audio-') && k !== AUDIO_CACHE))
          .map(k => caches.delete(k))
      )
    ).then(() => clients.claim())
  );
});
