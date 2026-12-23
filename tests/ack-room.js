// Test-only (TASK-068). The stub-Firebase specs share one signed-in account whose server room is real enough for the shipped
// accounting model: `.info/connected` is true, the room keeps what is written to it, its value listeners are notified, and the
// capability the app loads is the acknowledging transport of tests/time-ack-test-server.js (it never reaches a network).
//
// Why: the shipped accounting capability stays `unverified` against a stub that holds nothing, so every command is retained and
// seeded local time is only an unproven cache, never confirmed time. A spec that seeds `ta3-entries:*` must seed the server
// room too (`entries`), the way a signed-in device with synced time looks.
//
// Call it AFTER the spec's own addInitScript (which seeds localStorage) and before page.goto. The page-level firebase stub the
// spec still serves is a no-op (every spec guards it with `if (window.firebase) return`).
import { acknowledgingServer } from './time-ack-test-server.js';

export async function ackRoom(page, { uid, entries = [], displayName = 'Test User', email = 'test@example.test', learning = false } = {}) {
  await page.addInitScript(({ uid, entries, displayName, email, learning }) => {
    if (window.firebase?.__ackRoom) return;
    const KEY = '__ack-room-v1';
    const owner = 'uid_' + uid;
    let room = null;
    try { room = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { room = null; }
    const seed = !room;
    if (!room) room = {};
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(room)); } catch { /* the room stays in memory */ } };
    const parts = p => p.split('/').filter(Boolean);
    const read = p => parts(p).reduce((node, key) => (node && typeof node === 'object' ? node[key] : undefined), room);
    const get = p => { const value = read(p); return value === undefined ? null : JSON.parse(JSON.stringify(value)); };
    // Only the accounting paths answer reads and listeners. Everything else keeps the stub's old behaviour (the server holds nothing),
    // so plan, settings and device sync do not start merging with a server copy these specs never modelled.
    // `learning: true` (TASK-102) also answers uid_<uid>/learning, so a session's outcome can be recorded.
    const accounted = p => (learning && /^uid_[^/]+\/learning\//.test(parts(p).join('/'))) || /^rooms\/[^/]+\/(entries|timer|awayState|breakState|focusRedemptions|timeAckCancellations)(\/|$)/.test(parts(p).join('/'));
    const served = p => (parts(p).join('/') === '.info/connected' ? true : accounted(p) ? get(p) : null);
    const listeners = [];
    const snapshot = (value, path) => ({ val: () => value, key: parts(path).at(-1) ?? null, exists: () => value != null,
      ref: { remove: () => Promise.resolve() } });
    const notify = changed => {
      for (const { path, cb } of listeners) {
        if (!(changed === path || changed.startsWith(path + '/') || path.startsWith(changed + '/'))) continue;
        setTimeout(() => cb(snapshot(served(path), path)), 0);
      }
    };
    const put = (p, value) => {
      const keys = parts(p); let node = room;
      for (let i = 0; i < keys.length - 1; i++) {
        if (!node[keys[i]] || typeof node[keys[i]] !== 'object') node[keys[i]] = {};
        node = node[keys[i]];
      }
      if (value == null) delete node[keys.at(-1)]; else node[keys.at(-1)] = JSON.parse(JSON.stringify(value));
      save();
      notify(parts(p).join('/'));
    };
    if (seed) {
      for (const entry of entries) {
        const at = `rooms/${owner}/entries/e_${entry.id}`;
        const keys = parts(at); let node = room;
        for (let i = 0; i < keys.length - 1; i++) node = node[keys[i]] ||= {};
        node[keys.at(-1)] = JSON.parse(JSON.stringify(entry));
      }
      save();
    }
    window.__fbTest = { get, remoteWrite: put, log: null };
    const makeRef = refPath => ({
      path: refPath, key: parts(refPath).at(-1) ?? null,
      ...(learning && refPath !== '/' ? { get root() { return makeRef('/'); } } : {}),
      child(childPath) { return makeRef(parts(refPath).concat(parts(childPath)).join('/')); },
      on(eventName, cb) {
        if (eventName !== 'value') return cb;
        const path = parts(refPath).join('/');
        listeners.push({ path, cb });
        setTimeout(() => cb(snapshot(served(path), path)), 0);
        return cb;
      },
      off(eventName, cb) { for (let i = listeners.length - 1; i >= 0; i--) if (!cb || listeners[i].cb === cb) listeners.splice(i, 1); },
      once(eventName, cb) {
        const path = parts(refPath).join('/');
        const snap = snapshot(served(path), path);
        if (typeof cb === 'function') setTimeout(() => cb(snap), 0);
        return Promise.resolve(snap);
      },
      update(values) { for (const [key, value] of Object.entries(values || {})) put(refPath + '/' + key, value); return Promise.resolve(); },
      set(value) { put(refPath, value); return Promise.resolve(); },
      remove() { put(refPath, null); return Promise.resolve(); },
      transaction(updateFn) {
        const value = updateFn(get(refPath));
        if (value !== undefined) put(refPath, value);
        return Promise.resolve({ committed: value !== undefined, snapshot: snapshot(get(refPath), refPath) });
      },
      push(value) {
        const pushed = makeRef(refPath + '/pushed'); pushed.key = 'pushed';
        if (value !== undefined) pushed.set(value);
        return pushed;
      },
      onDisconnect() { return { set: () => Promise.resolve(), remove: () => Promise.resolve(), cancel: () => Promise.resolve() }; },
    });
    const user = { uid, displayName, email, photoURL: '', getIdToken: () => Promise.resolve('ack-room-token') };
    const auth = () => ({
      currentUser: user,
      onAuthStateChanged(cb) { setTimeout(() => cb(user), 0); return () => {}; },
      signInWithPopup() { return Promise.resolve(); }, signInWithCredential() { return Promise.resolve(); }, signOut() { return Promise.resolve(); },
    });
    auth.GoogleAuthProvider = function GoogleAuthProvider() {}; auth.GoogleAuthProvider.credential = () => ({});
    window.firebase = {
      __ackRoom: true, apps: [],
      initializeApp(config) { const app = { config }; this.apps.push(app); return app; },
      app() { return this.apps[0] || this.initializeApp({}); },
      database() { return { ref: makeRef }; },
      auth,
    };
  }, { uid, entries, displayName, email, learning });
  await acknowledgingServer(page);
}

// Plan seeds are stamped on the RUNNER's clock (Date.now()), but a spec that mocks the page clock (nowTs) runs the app at
// that instant. A seed stamped later than the page's "now" outranks a user edit made in the page (the connected plan merge is
// last-writer-wins on updatedAt), and which side of the mocked instant the runner is on depends on the time of day the suite
// runs. This restamps every seeded plan so it was written one hour before the page's clock, whatever the runner's clock says.
// Values already older than that are untouched. Returns a copy.
export function plansAtPageClock(plans, nowTs = null) {
  if (nowTs == null) return plans;
  const stamp = nowTs - 3_600_000;
  const fix = node => {
    if (Array.isArray(node)) return node.map(fix);
    if (!node || typeof node !== 'object') return node;
    const out = {};
    for (const [key, value] of Object.entries(node)) {
      out[key] = (key === 'updatedAt' || key === 'doneAt') && typeof value === 'number' && value > stamp ? stamp : fix(value);
    }
    return out;
  };
  return fix(plans);
}

// Start and Stop are refused until the account's four accounting sources are read and the connection is confirmed (about
// 1-3 s after load). Waits for exactly that, then lets any hydrate settle, so a spec's first press is a real one.
export async function ackReady(page) {
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4 && typeof _timeAckOnline !== 'undefined' && _timeAckOnline?.online === true,
    null, { timeout: 15_000 });
  await page.evaluate(() => accountingCoordinator().drain());
}
