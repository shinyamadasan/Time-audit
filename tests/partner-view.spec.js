// tests/partner-view.spec.js
//
// Partner View V1 — client-integration tests.
//
// partner-view-model.test.js proves the pure allowlist builder/validator in isolation.
// tests/wife-shared-accountability.spec.js proves the quick-glance summary card (unchanged
// by this milestone — run as a regression, not duplicated here). This file proves the CLIENT
// wiring: buildPartnerViewProjectionForPublish() classifies the SAME canonical Timeline/So-Far/
// priority truth the owner's own Today screen renders, publishSharedAccountability() writes it
// as a sibling of the summary payload in one .set(), the read-only Partner View screen renders
// it faithfully with zero mutation controls, and the lifecycle (unlink/logout/stale/dedupe)
// guarantees hold.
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

const settle = (page) => page.evaluate(() => new Promise((r) => setTimeout(r, 30)));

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
const bobGets = (bob) => bob.evaluate(() => ({ name: partnerShared?.publisher?.displayName, prep: partnerShared?.tomorrow?.prepStatus, view: partnerViewShared }));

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
  test('a linked partner receives the name, priorities, So Far and tomorrow, with the status the owner sees', async ({ browser }) => {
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

    // Canonical So Far, computed the same way the owner's own Today screen does.
    const expectedHealth = await alice.evaluate(({ todayKey }) => computeTodayHealth(entries, todayKey), { todayKey });

    const { name, view } = await bobGets(bob);
    expect(name).toBe('ALICE');
    expect(view.today.priorities.map(({ title, statusLabel, done }) => [title, statusLabel, done])).toEqual([['Finish app', 'In progress', false], ['Workout', 'Done', true]]);
    expect(view.today.soFar).toEqual({ deepMin: expectedHealth.deepMin, wasteMin: expectedHealth.wasteMin }); // no other calculation
    expect(view.tomorrow.priorities.map(({ title, plannedTime }) => [title, plannedTime])).toEqual([['Client build', '21:00']]);

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('no plan today: the record is complete, with the real Timeline', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const now = await alice.evaluate(() => Date.now());

    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey, items: [],
      entries: [{ id: 'e1', ts: now, tsStart: now - 20 * 60000, activity: 'Errand', energy: 'errands', blockIntervalMin: 20 }]
    });
    await settle(alice); await settle(bob);
    const { name, view } = await bobGets(bob);
    expect(name).toBe('ALICE');
    expect(view.today.priorities).toEqual([]);
    expect(view.today.timeline.map(row => row.activity)).toContain('Errand');

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('no priorities never holds back the So Far minutes', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const now = await alice.evaluate(() => Date.now());

    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey, items: [],
      entries: [{ id: 'e1', ts: now, tsStart: now - 45 * 60000, activity: 'Deep work', energy: 'deep', blockIntervalMin: 45 }]
    });
    await settle(alice); await settle(bob);

    const expectedHealth = await alice.evaluate(({ todayKey }) => computeTodayHealth(entries, todayKey), { todayKey });
    expect(expectedHealth.deepMin).toBeGreaterThan(0); // sanity: the fixture actually produced non-zero So Far

    const { view } = await bobGets(bob);
    expect(view.today.priorities).toEqual([]);
    expect(view.today.soFar.deepMin).toBe(expectedHealth.deepMin);

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('a completely empty current day is still a valid current record', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));

    await setAliceStateAndPublish(alice, { timezone: 'Asia/Manila', todayKey, items: [] }); // no entries, no tomorrow plan either
    await settle(alice); await settle(bob);
    const { name, prep, view } = await bobGets(bob);
    expect(name).toBe('ALICE');
    expect(prep).toBe('not-prepared');
    expect(view.today).toMatchObject({ dateKey: todayKey, priorities: [], soFar: { deepMin: 0, wasteMin: 0 }, timeline: [] });
    expect(view.tomorrow.priorities).toEqual([]);

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('a zero-priority day is sent on the very first sync, without a later change', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const now = await alice.evaluate(() => Date.now());

    // A single publish call, exactly what a normal session-init/Today-evidence-sync
    // trigger performs — never a delete-then-republish or add-a-priority-then-remove-it
    // workaround.
    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey, items: [],
      entries: [{ id: 'e1', ts: now, tsStart: now - 10 * 60000, activity: 'Reading', energy: 'learning', blockIntervalMin: 10 }]
    });
    await settle(alice); await settle(bob);

    const writeCount = shared.sharedWrites('alice').length;
    expect(writeCount).toBeGreaterThan(0); // the zero-priority state itself produced a real write

    const { view } = await bobGets(bob);
    expect(view.today.dateKey).toBe(todayKey);
    expect(view.today.timeline.map(row => row.activity)).toContain('Reading');

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('the Timeline tells actual, observed, gap and template hint apart', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser, {
      timezoneId: 'UTC', fixedTime: '2026-10-08T16:52:00Z'
    });
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const now = await alice.evaluate(() => Date.now());

    // Fixed 00:52 in Manila keeps both entries in the same factual day while retaining
    // their exact 15-minute gap and the OBSERVED versus actual evidence distinction.
    const dow = await alice.evaluate(({ todayKey }) => tzDow(tzParseTime(todayKey, '12:00')), { todayKey });
    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey, items: [],
      entries: [
        // Confirmed actual block, ends 30m ago.
        { id: 'e1', ts: now - 30 * 60000, tsStart: now - 40 * 60000, activity: 'Scribe shift', energy: 'nine5', blockIntervalMin: 10 },
        // 15-minute gap between e1 and e2 (>= MIN_GAP_MIN), then OBSERVED browser evidence.
        { id: 'e2', ts: now - 10 * 60000, tsStart: now - 15 * 60000, activity: 'Facebook', energy: 'waste', browserUsage: true, source: 'browser-extension', blockIntervalMin: 5 }
      ],
      templates: [{ id: 'tpl1', activity: 'Hygiene', energy: 'recovery', days: [dow], startTime: '12:00', endTime: '12:20', enabled: true, autoLog: false }]
    });
    await settle(alice); await settle(bob);
    const rows = (await bobGets(bob)).view.today.timeline, row = (activity) => rows.find((item) => item.activity === activity);
    expect(row('Scribe shift')).toMatchObject({ kind: 'actual' });
    expect(row('Scribe shift').evidenceLabel || '').toBe(''); // confirmed: no evidence tag
    expect(row('Facebook')).toMatchObject({ kind: 'observed', evidenceLabel: 'OBSERVED' });
    expect(rows.some((item) => item.kind === 'gap' && !item.energy)).toBe(true); // a gap is not waste
    expect(row('Hygiene')).toMatchObject({ kind: 'template' }); // an assumption, never sent as actual
    expect(row('Hygiene').autoLog || false).toBe(false);

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('a scheduled auto-log block is sent as ordinary actual evidence, as the owner sees it', async ({ browser }) => {
    const { ctxA, ctxB, alice, bob } = await setupLinkedPair(browser, {
      timezoneId: 'UTC', fixedTime: '2026-10-08T16:52:00Z'
    });
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    const { tsStart, ts } = await alice.evaluate(({ todayKey }) => {
      settings.timezone = 'Asia/Manila';
      return { tsStart: tzParseTime(todayKey, '00:02'), ts: tzParseTime(todayKey, '00:42') };
    }, { todayKey });

    await setAliceStateAndPublish(alice, {
      timezone: 'Asia/Manila', todayKey, items: [],
      entries: [{
        id: 'tpllog_scribe_' + todayKey, ts, tsStart,
        activity: 'Scribe shift', energy: 'nine5', blockIntervalMin: 40,
        onPlan: true, retro: false, autoLogged: true, scheduledAutoLog: true, templateId: 'tpl1'
      }]
    });
    await settle(alice); await settle(bob);
    const row = (await bobGets(bob)).view.today.timeline.find((item) => item.activity === 'Scribe shift');
    expect(row).toMatchObject({ kind: 'actual' });
    expect(row.evidenceLabel || '').toBe('');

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
    expect(view.today.priorities.map(item => item.title)).toEqual(['Manila-anchored task']);

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('a stale prior-day payload is shown nowhere on My Day', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);

    await alice.evaluate(() => {
      const M = globalThis.SharedAccountabilityModel;
      const PV = globalThis.PartnerViewModel;
      const stale = M.buildSharedPayload({
        displayName: 'ALICE', timezone: 'Asia/Manila', dateKey: '2020-01-01', updatedAt: Date.parse('2020-01-01T10:00:00Z'),
        todayItems: [], tomorrowDateKey: '2020-01-02', tomorrowPrepStatus: 'not-prepared'
      });
      stale.partnerView = PV.buildPartnerViewProjection({
        dateKey: '2020-01-01', priorities: [{ title: 'Old stale priority', done: false }],
        soFar: { deepMin: 999, wasteMin: 0 }, timelineItems: [], tomorrowDateKey: '2020-01-02', tomorrowPriorities: [], dailyTasks: []
      });
      fbDb.ref('uid_alice/shared').set(stale);
    });
    await settle(alice); await settle(bob);
    await bob.waitForFunction(() => partnerViewShared?.today?.dateKey === '2020-01-01');
    expect(await bob.evaluate(() => { renderPartnerCard(); return document.getElementById('view-today').textContent; })).not.toContain('Old stale priority');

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
        displayName: 'ALICE', timezone: 'Asia/Manila', dateKey: todayKey, updatedAt: Date.now(),
        todayItems: [], tomorrowDateKey: todayKey, tomorrowPrepStatus: 'not-prepared'
      });
      base.partnerView = {
        today: {
          dateKey: todayKey, dailyTasksShared: true,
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
    for (const bad of ['walletBalance', 'secretId', 'streak', 'evil.example', 'score', 'leak']) {
      expect(kept).not.toContain(bad);
    }
    expect(JSON.parse(kept).today.priorities.map(item => item.title)).toEqual(['X']); // the allowed title stays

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
    expect((await bobGets(bob)).view.today.priorities.map(item => item.title)).toEqual(['Visible priority']);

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
    expect((await bobGets(bob)).view.today.priorities.map(item => item.title)).toEqual(['Session priority']);

    // A REAL second onAuthStateChanged(null) transition — the actual sign-out path, not a
    // hand-rolled approximation of it.
    await bob.evaluate(() => window.__authCb(null));
    expect(await bob.evaluate(() => typeof partnerViewShared === 'undefined' ? null : partnerViewShared)).toBeNull();

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('write dedupe: unchanged republishes and high-frequency timer-tick-style calls never produce repeated writes; a real Timeline-relevant change publishes exactly once', async ({ browser }) => {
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

    // A real new Timeline-relevant entry — a genuine content change.
    await alice.evaluate(({ now }) => {
      entries.push({ id: 'eNew', ts: now, tsStart: now - 15 * 60000, activity: 'New deep block', energy: 'deep', blockIntervalMin: 15 });
      publishSharedAccountability();
    }, { now });
    await settle(alice); await settle(bob);
    expect(shared.sharedWrites('alice').length).toBe(afterFirst + 1); // exactly one bounded update

    expect((await bobGets(bob)).view.today.timeline.map(row => row.activity)).toContain('New deep block');

    await closeWhenAnswered(ctxA, ctxB);
  });

  test('caps the published Timeline at a bounded size without distorting an ordinary day', async ({ browser }) => {
    const { shared, ctxA, ctxB, alice, bob } = await setupLinkedPair(browser);
    const todayKey = await alice.evaluate(() => getDateInTZ(Date.now(), 'Asia/Manila'));
    // Anchor at local noon so the 3.6-hour fixture cannot straddle midnight when
    // the suite happens to run shortly after the Manila day begins.
    const now = Date.parse(`${todayKey}T12:00:00+08:00`);
    // A pathological number of back-to-back entries, each 60s long and spaced 65s apart
    // (200 * 65s ≈ 3.6h total span, safely within today regardless of what wall-clock time
    // the suite happens to run at). Each entry must round to a non-zero display duration —
    // entries spaced too close together round to 0 minutes and are filtered out of the
    // display Timeline entirely (assembleTodayTimeline's `dur > 0` clip), which would leave
    // this test asserting a coincidentally-empty timeline instead of exercising the cap.
    const many = Array.from({ length: 200 }, (_, i) => ({
      id: 'p' + i, tsStart: now - (i + 1) * 65000, ts: now - (i + 1) * 65000 + 60000,
      activity: 'Task ' + i, energy: 'shallow', blockIntervalMin: 1
    }));
    await setAliceStateAndPublish(alice, { timezone: 'Asia/Manila', todayKey, items: [], entries: many });
    await settle(alice);
    // Prove the cap is actually the limiting factor, not a coincidence of fewer surviving
    // same-day entries — the raw window-filtered count on the publisher side exceeds it.
    const rawTodayCount = await alice.evaluate(({ todayKey }) => getEntriesForDateWindow(todayKey).length, { todayKey });
    expect(rawTodayCount).toBeGreaterThan(150);
    const payload = shared.get('uid_alice/shared');
    // A capped-but-nonzero Timeline is a real RTDB array (never pruned), but the allowlist
    // is read defensively anyway — an empty result would otherwise be indistinguishable
    // from "pruned away" and throw on `.length` here instead of failing the assertion below.
    expect(payload.partnerView?.today?.timeline?.length ?? 0).toBeGreaterThan(0);
    expect(payload.partnerView.today.timeline.length).toBeLessThanOrEqual(150);

    await closeWhenAnswered(ctxA, ctxB);
  });
});
