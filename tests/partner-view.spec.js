// tests/partner-view.spec.js
//
// Partner View V1 — client-integration tests.
//
// partner-view-model.test.js proves the pure allowlist builder/validator in isolation.
// tests/wife-shared-accountability.spec.js proves the quick-glance summary card (unchanged
// by this milestone — run as a regression, not duplicated here). This file proves the CLIENT
// wiring: buildPartnerViewProjectionForPublish() takes the list of today with the states the owner sees,
// publishSharedAccountability() writes it with the frame in one write, and nothing else of the day goes with it (TASK-160: no
// timeline, totals, top 3 or tomorrow). The lifecycle (unlink/logout/stale/dedupe) guarantees hold.
//
// Same two-page real-pairing-handshake harness as tests/wife-shared-accountability.spec.js,
// against a shared in-memory Firebase mock held in Node.

import { test, expect } from '@playwright/test';
import path from 'node:path';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { closeWhenAnswered, giveAnswer } from './closing-answers.js';

const ROOT_DIR = path.resolve('.');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
let server;
let APP_URL;

test.beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\//, '');
      const abs = path.join(ROOT_DIR, rel);
      if (!abs.startsWith(ROOT_DIR)) { res.writeHead(403); res.end(); return; }
      const body = await readFile(abs);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(abs)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  APP_URL = `http://127.0.0.1:${port}/index.html`;
});

test.afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
});

// Same as wife-shared-accountability.spec.js's BOOT_STUB, plus `window.__authCb` capture so
// tests can simulate a REAL second onAuthStateChanged(null) transition (a genuine logout),
// not a hand-rolled approximation of storage.js's teardown code.
const BOOT_STUB = `
(() => {
  if (window.firebase) return;
  const noopRef = () => ({
    child: noopRef, on: () => {}, off: () => {}, once: () => Promise.resolve({ val: () => null }),
    set: () => Promise.resolve(), update: () => Promise.resolve(), remove: () => Promise.resolve(),
    push: () => ({ set: () => Promise.resolve() }),
    onDisconnect: () => ({ set: () => Promise.resolve(), remove: () => Promise.resolve(), cancel: () => Promise.resolve() })
  });
  const auth = () => ({ onAuthStateChanged(cb) { window.__authCb = cb; setTimeout(() => cb(null), 0); return () => {}; },
    signInWithPopup: () => Promise.resolve(), signInWithCredential: () => Promise.resolve(), signOut: () => Promise.resolve() });
  auth.GoogleAuthProvider = function () {}; auth.GoogleAuthProvider.credential = () => ({});
  window.firebase = { apps: [], initializeApp(c){ const a={config:c}; this.apps.push(a); return a; },
    app(){ return this.apps[0] || this.initializeApp({}); }, database(){ return { ref: noopRef }; }, auth };
})();`;

const PROXY_DB = `
(() => {
  const listeners = new Map();
  const mkSnap = (v) => ({
    val: () => (v === undefined ? null : v),
    exists: () => v !== null && v !== undefined,
    child: (k) => mkSnap(v && typeof v === 'object' ? v[k] : undefined)
  });
  window.__fanout = async (changed) => {
    for (const [lp, cbs] of listeners) {
      if (lp === changed || changed.startsWith(lp + '/') || lp.startsWith(changed + '/')) {
        const v = await window.__dbOnce(lp);
        [...cbs].forEach((cb) => cb(mkSnap(v)));
      }
    }
  };
  const ref = (p) => ({
    path: p,
    child(c) { return ref(p + '/' + c); },
    once() { return p === '.info/connected' ? Promise.resolve(mkSnap(true)) : window.__dbOnce(p).then(mkSnap); },
    transaction(change) { return window.__dbOnce(p).then((v) => { const next = change(v); return next === undefined ? { committed: false, snapshot: mkSnap(v) }
      : Promise.resolve(window.__dbSet(p, next, window.__uid)).then(() => ({ committed: true, snapshot: mkSnap(next) })); }); },
    on(ev, cb) {
      if (ev === 'value') {
        if (!listeners.has(p)) listeners.set(p, new Set());
        listeners.get(p).add(cb);
        ref(p).once().then(cb);
      }
      return cb;
    },
    off(cb) { if (listeners.has(p)) { if (cb) listeners.get(p).delete(cb); else listeners.delete(p); } },
    set(v) { return window.__dbSet(p, v === undefined ? null : v, window.__uid); },
    update(obj) { return Promise.all(Object.entries(obj).map(([k, v]) => window.__dbSet(p + '/' + k, v, window.__uid))); },
    remove() { return window.__dbSet(p, null, window.__uid); },
    push(v) { const k = 'k' + Math.random().toString(36).slice(2); const r = ref(p + '/' + k); r.key = k; if (v !== undefined) r.set(v); return r; },
    onDisconnect() { return { set: () => Promise.resolve(), remove: () => Promise.resolve(), cancel: () => Promise.resolve() }; }
  });
  window.__installProxyDb = () => { fbDb = { ref }; };
})();`;

// Faithful-to-real-RTDB compaction: a Realtime Database node's "existence" is defined
// purely by having at least one child (or being a primitive) — an empty array/object has
// zero children, which the data model cannot distinguish from "never written," so it is
// pruned entirely and reads back as null/undefined. A mock that instead preserves `[]`
// exactly (as a plain JS object tree would) hides real production bugs like a validator
// that requires `Array.isArray(x)` to treat a legitimately-empty list as valid.
function rtdbCompact(v) {
  if (v === null || v === undefined) return undefined;
  if (Array.isArray(v)) {
    if (v.length === 0) return undefined;
    return v.map(rtdbCompact);
  }
  if (typeof v === 'object') {
    const out = {};
    for (const [k, val] of Object.entries(v)) {
      const c = rtdbCompact(val);
      if (c !== undefined) out[k] = c;
    }
    return Object.keys(out).length === 0 ? undefined : out;
  }
  return v;
}

function makeSharedDb() {
  let db = {};
  const writes = [];
  const parts = (p) => p.split('/').filter(Boolean);
  const getAt = (p) => parts(p).reduce((o, k) => (o == null ? undefined : o[k]), db);
  const setAt = (p, v) => {
    const ks = parts(p); let o = db;
    for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== 'object') o[ks[i]] = {}; o = o[ks[i]]; }
    const compacted = rtdbCompact(v);
    if (compacted === undefined) delete o[ks[ks.length - 1]];
    else o[ks[ks.length - 1]] = compacted;
  };
  const pages = [];
  const deliver = async (changed) => {
    for (const pg of pages) await pg.evaluate((c) => window.__fanout(c), changed).catch(() => {});
  };
  async function attach(page) {
    await page.exposeFunction('__dbOnce', async (p) => { const v = getAt(p); return v === undefined ? null : v; });
    await page.exposeFunction('__dbSet', (p, v, by) => giveAnswer(page.context(), async () => {
      setAt(p, v);
      writes.push({ path: p, value: v === undefined ? null : JSON.parse(JSON.stringify(v)), by: by || null, ts: Date.now() });
      await deliver(p);
    }));
    pages.push(page);
    await page.evaluate(PROXY_DB);
    await page.evaluate(() => window.__installProxyDb());
    // The app starts the sync in the same step in which it answers a sign-in, so a signed-in page always has one. The day is shared
    // only after that sync has heard the saved choice (TASK-124), so these pages start it too, and wait for its first answers.
    await page.evaluate(() => startSync());
    await page.waitForFunction(() => ['settings', 'live'].every(source => _planningSync.heard.has(source)));
    // This stand-in has no accounting server: here the entries of the page are the account's, as after that first read (TASK-141).
    await page.evaluate(() => partnerEntriesLoaded(_planningSync.link));
  }
  return {
    attach,
    writes,
    snapshot: () => JSON.parse(JSON.stringify(db)),
    get: (p) => getAt(p),
    sharedWrites: (uid) => writes.filter((w) => w.path === `uid_${uid}/shared`),
  };
}

async function boot(page, uid) {
  await page.route('https://www.gstatic.com/firebasejs/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: BOOT_STUB }));
  await page.addInitScript(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('ta3-onboarded', '1');
    sessionStorage.setItem('ta3-session-started', '1');
  });
  await page.goto(APP_URL);
  await page.waitForFunction(() => typeof window.watchPairCode === 'function' && typeof window.connectPartner === 'function');
  await page.waitForFunction(() => !!globalThis.SharedAccountabilityModel && !!globalThis.PartnerViewModel);
  await page.evaluate((u) => {
    window.__uid = u;
    window.confirm = () => true;
    currentUser = { uid: u, displayName: u.toUpperCase(), email: u + '@example.test' };
    // A signed-in session always has a room (storage.js onAuthStateChanged): own local state as it.
    roomCode = 'uid_' + u; rebindAccountLocalState();
    const ov = document.getElementById('signin-overlay'); if (ov) ov.style.display = 'none';
  }, uid);
}

/** Also until nothing of the day is on its way: one send at a time, and a change made meanwhile goes by itself afterwards. */
const settle = async (page) => { await page.waitForFunction(() => typeof _sharedDaySending === 'undefined' || !_sharedDaySending); await page.evaluate(() => new Promise((r) => setTimeout(r, 30))); };

async function linkAliceAndBob(shared, alice, bob) {
  const code = await alice.evaluate(() => { generateMyPairCode(); return document.getElementById('my-pair-code').textContent; });
  await settle(alice);
  await bob.evaluate((c) => { document.getElementById('partner-code-input').value = c; connectPartner(); }, code);
  await alice.waitForFunction(() => typeof _pendingPairClaim !== 'undefined' && _pendingPairClaim === 'bob');
  await alice.evaluate(() => acceptPairClaim());
  await bob.waitForFunction(() => localStorage.getItem('ta3-partner-uid') === 'alice');
  await settle(alice); await settle(bob); await settle(alice); await settle(bob);
}

/** Sets Alice's timezone/plan/entries/templates then publishes via the real
 *  publishSharedAccountability() -> buildPartnerViewProjectionForPublish() path. */
async function setAliceStateAndPublish(alice, { timezone, todayKey, items = [], entries: entryList = [], templates = null, tomorrowKey = null, tomorrowItems = null }) {
  return alice.evaluate(({ timezone, todayKey, items, entryList, templates, tomorrowKey, tomorrowItems }) => {
    // TASK-124: a day is shared only with sharing ON. There is no server for the planning numbers here, so they count as known.
    settings.partnerShareDailyTasks = true; planningMayBeSent = () => true;
    settings.timezone = timezone;
    if (templates) settings.templates = templates;
    entries.push(...entryList);
    writeDatePlanLocal(todayKey, { items, updatedAt: Date.now(), updatedBy: 'device-a' });
    if (tomorrowKey) writeDatePlanLocal(tomorrowKey, { items: tomorrowItems || [], updatedAt: Date.now(), updatedBy: 'device-a' });
    publishSharedAccountability();
  }, { timezone, todayKey, items, entryList, templates, tomorrowKey, tomorrowItems });
}

/** What Bob's app holds of Alice after its own check of the record. Since TASK-159 no page shows all of it; it is still sent. */
const bobGets = (bob) => bob.evaluate(() => ({ name: partnerShared?.publisher?.displayName, view: partnerViewShared }));
/** What is in the shared copy itself, before any check on the reader's side: the frame and the list, and no word of `never`. */
function holdsOnlyTheList(shared, never = []) {
  const record = shared.get('uid_alice/shared');
  expect([Object.keys(record).sort(), Object.keys(record.today), Object.keys(record.partnerView).filter(key => key !== 'planning')]).toEqual([['partnerView', 'publisher', 'schemaVersion', 'today'], ['dateKey'], ['today']]);
  expect(Object.keys(record.partnerView.today).filter(key => key !== 'dailyTasks').sort()).toEqual(['dailyTasksShared', 'dateKey', 'priorities']);
  expect(record.partnerView.today.priorities).toEqual([{ title: 'This page gets no data any more. Close ChronaSense and open it again to update it.', done: false, statusLabel: 'Not started' }]);
  for (const words of never) expect(JSON.stringify(record)).not.toContain(words);
}

async function setupLinkedPair(browser, { timezoneId, fixedTime } = {}) {
  const shared = makeSharedDb();
  const contextOptions = timezoneId ? { timezoneId } : {};
  const ctxA = await browser.newContext(contextOptions);
  const ctxB = await browser.newContext(contextOptions);
  const alice = await ctxA.newPage();
  const bob = await ctxB.newPage();
  if (fixedTime) {
    await alice.clock.setFixedTime(fixedTime);
    await bob.clock.setFixedTime(fixedTime);
  }
  await boot(alice, 'alice');
  await boot(bob, 'bob');
  await shared.attach(alice);
  await shared.attach(bob);
  await linkAliceAndBob(shared, alice, bob);
  return { shared, ctxA, ctxB, alice, bob };
}

test.describe('The day the partner receives', () => {
  test('a linked partner receives the name and the whole list with the status the owner sees, and nothing else of the day', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const tomorrowKey = await alice.evaluate(() => globalThis.PlanTomorrowModel.planTomorrowTargetDate(Date.now(), 'Asia/Manila'));
    const now = await alice.evaluate(() => Date.now());

    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey,
      items: [
        { id: 'p1', task: 'Finish app', done: false, when: '', updatedAt: now },
        { id: 'p2', task: 'Workout', done: true, doneAt: now, when: '18:00', updatedAt: now }
      ],
      entries: [{ id: 'e1', ts: now, tsStart: now - 30 * 60000, activity: 'Finish app', energy: 'deep', planItemId: 'p1', blockIntervalMin: 30 }],
      tomorrowKey,
      tomorrowItems: [{ id: 't1', task: 'Client build', done: false, when: '21:00', updatedAt: now }]
    });
    // A genuinely active/running task — the canonical "In progress" state
    // (getPlanItemStatus/isPlanTaskActive), not merely "has tracked minutes".
    await alice.evaluate(() => { running = true; currentTaskPlanItemId = 'p1'; publishSharedAccountability(); });
    await settle(alice); await settle(bob);

    const { name, view } = await bobGets(bob);
    expect(name).toBe('ALICE');
    expect({ today: view.today }).toEqual({ today: { dateKey: todayKey, dailyTasksShared: true, dailyTasks: [
      { id: 'p1', title: 'Finish app', done: false, statusLabel: 'In progress' }, { id: 'p2', title: 'Workout', done: true, when: '18:00', statusLabel: 'Done' }] } });
    holdsOnlyTheList(shared, ['Client build', tomorrowKey, 'deep', 'tsStart']);

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('a completely empty current day is still a valid current record', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));

    await setAliceStateAndPublish(alice, { timezone: 'Asia/Manila', todayKey, items: [] }); // no entries, no tomorrow plan either
    await settle(alice); await settle(bob);
    const { name, view } = await bobGets(bob);
    expect(name).toBe('ALICE');
    expect({ today: view.today }).toEqual({ today: { dateKey: todayKey, dailyTasksShared: true, dailyTasks: [] } });

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('a day without tasks is sent on the very first sync, without a later change, and the logged activity is not in it', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const now = await alice.evaluate(() => Date.now());

    // A single publish call, exactly what a normal session-init/Today-evidence-sync
    // trigger performs — never a delete-then-republish or add-a-task-then-remove-it
    // workaround.
    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey, items: [],
      entries: [{ id: 'e1', ts: now, tsStart: now - 10 * 60000, activity: 'Reading', energy: 'learning', blockIntervalMin: 10 }]
    });
    await settle(alice); await settle(bob);

    const writeCount = shared.sharedWrites('alice').length;
    expect(writeCount).toBeGreaterThan(0); // the empty day itself produced a real write

    const { view } = await bobGets(bob);
    expect(view.today.dateKey).toBe(todayKey);
    expect(view.today.dailyTasks).toEqual([]);
    holdsOnlyTheList(shared, ['Reading', 'learning']);

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('the publisher timezone decides the day; the device timezone of the viewer has no influence', async ({ browser }) => {
    const shared = makeSharedDb();
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext({ timezoneId: 'America/Phoenix' });
    const alice = await ctxA.newPage();
    const bob = await ctxB.newPage();
    await boot(alice, 'alice');
    await boot(bob, 'bob');
    await shared.attach(alice);
    await shared.attach(bob);
    await linkAliceAndBob(shared, alice, bob);

    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const now = await alice.evaluate(() => Date.now());
    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey,
      items: [{ id: 'p1', task: 'Manila-anchored task', done: false, when: '', updatedAt: now }]
    });
    await settle(alice); await settle(bob);
    const { view } = await bobGets(bob);
    expect(view.today.dateKey).toBe(todayKey);
    expect(view.today.dailyTasks.map(item => item.title)).toEqual(['Manila-anchored task']);

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('a stale prior-day payload is shown nowhere on My Day', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);

    await alice.evaluate(() => {
      const stale = SharedAccountabilityModel.buildSharedPayload({ displayName: 'ALICE', timezone: 'Asia/Manila', dateKey: '2020-01-01', updatedAt: Date.parse('2020-01-01T10:00:00Z') });
      stale.partnerView = PartnerViewModel.buildPartnerViewProjection({ dateKey: '2020-01-01', dailyTasks: [{ id: 'p1', title: 'Old stale task', done: false }] });
      fbDb.ref('uid_alice/shared').set(stale);
    });
    await settle(alice); await settle(bob);
    await bob.waitForFunction(() => partnerViewShared?.today?.dateKey === '2020-01-01');
    expect(await bob.evaluate(() => { renderPartnerCard(); return document.getElementById('view-today').textContent; })).not.toContain('Old stale task');

    await closeWhenAnswered(ctxA, ctxB);
  });


  test('a hostile/malformed partnerView node is validated away — no crash, no leaked technical fields', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const bobErrors = [];
    bob.on('pageerror', (err) => bobErrors.push(err.message));

    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    await alice.evaluate(({ todayKey }) => {
      const M = globalThis.SharedAccountabilityModel;
      const base = M.buildSharedPayload({
        displayName: 'ALICE', timezone: 'Asia/Manila', dateKey: todayKey, updatedAt: Date.now()
      });
      base.partnerView = {
        today: {
          dateKey: todayKey, dailyTasksShared: true, dailyTasks: [{ id: 'p9', title: 'Kept task', done: true, walletBalance: 42 }],
          priorities: [{ title: 'X', done: true, walletBalance: 42, secretId: 'p1' }],
          soFar: { deepMin: 5, wasteMin: 1, streak: 99 },
          timeline: [{ kind: 'actual', activity: 'Y', energy: 'deep', tsStart: 1, tsEnd: 2, url: 'https://evil.example' }]
        },
        tomorrow: { dateKey: todayKey, priorities: [] },
        score: 100, review: 'leak'
      };
      fbDb.ref('uid_alice/shared').set(base);
    }, { todayKey });
    await settle(alice); await settle(bob);
    const kept = JSON.stringify((await bobGets(bob)).view);

    expect(bobErrors).toEqual([]);
    for (const bad of ['walletBalance', 'secretId', 'streak', 'evil.example', 'score', 'leak', 'timeline', 'soFar', '"X"']) {
      expect(kept).not.toContain(bad);
    }
    expect(JSON.parse(kept).today.dailyTasks.map(item => item.title)).toEqual(['Kept task']); // the allowed title stays

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('unlink immediately clears the day of the partner', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const now = await alice.evaluate(() => Date.now());
    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey,
      items: [{ id: 'p1', task: 'Visible priority', done: false, when: '', updatedAt: now }]
    });
    await settle(alice); await settle(bob);
    expect((await bobGets(bob)).view.today.dailyTasks.map(item => item.title)).toEqual(['Visible priority']);

    await alice.evaluate(() => removePair());
    await bob.waitForFunction(() => localStorage.getItem('ta3-partner-uid') === null);
    expect(await bob.evaluate(() => typeof partnerViewShared === 'undefined' ? null : partnerViewShared)).toBeNull();
    await expect(bob.locator('#view-today')).not.toContainText('Visible priority'); // My Day draws itself again every 2 seconds

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('sign-out clears the day of the partner, so a future session cannot read it', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const now = await alice.evaluate(() => Date.now());
    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey,
      items: [{ id: 'p1', task: 'Session priority', done: false, when: '', updatedAt: now }]
    });
    await settle(alice); await settle(bob);
    expect((await bobGets(bob)).view.today.dailyTasks.map(item => item.title)).toEqual(['Session priority']);

    // A REAL second onAuthStateChanged(null) transition — the actual sign-out path, not a
    // hand-rolled approximation of it.
    await bob.evaluate(() => window.__authCb(null));
    expect(await bob.evaluate(() => typeof partnerViewShared === 'undefined' ? null : partnerViewShared)).toBeNull();

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('write dedupe: unchanged republishes and high-frequency timer-tick-style calls never produce repeated writes; each logged time writes exactly once, and only time on a task changes what is sent', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const now = await alice.evaluate(() => Date.now());
    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey,
      items: [{ id: 'p1', task: 'Steady task', done: false, when: '', updatedAt: now }]
    });
    await settle(alice);
    const afterFirst = shared.sharedWrites('alice').length;
    expect(afterFirst).toBeGreaterThan(0);

    // 60 timer-tick-style republishes with no semantic change at all.
    await alice.evaluate(() => { for (let i = 0; i < 60; i++) publishSharedAccountability(); });
    await settle(alice);
    expect(shared.sharedWrites('alice').length).toBe(afterFirst); // zero additional writes

    const log = (id, activity, planItemId) => alice.evaluate(({ now, id, activity, planItemId }) => {
      entries.push({ id, ts: now, tsStart: now - 15 * 60000, activity, energy: 'deep', blockIntervalMin: 15, ...(planItemId ? { planItemId } : {}) });
      publishSharedAccountability();
    }, { now, id, activity, planItemId });
    const content = () => JSON.stringify({ ...shared.get('uid_alice/shared'), publisher: null }).replace(/"updatedAt":\d+/g, ''), before = content();
    await log('eOther', 'Something else'); await settle(alice);
    expect(shared.sharedWrites('alice').length).toBe(afterFirst + 1); // "last shared update" is now
    expect(content()).toBe(before);
    await log('eNew', 'Steady task', 'p1'); await settle(alice); await settle(bob);
    expect(shared.sharedWrites('alice').length).toBe(afterFirst + 2); // exactly one bounded update

    expect((await bobGets(bob)).view.today.dailyTasks.map(task => task.statusLabel)).toEqual(['Logged']);

    await closeWhenAnswered(ctxA, ctxB);
  });

});
