// TASK-063 B1/B2/A1 — truthful startup. A signed-in device never shows "Continue with Google" while Firebase
// restores its session; first visits, expired sessions and sign-out still show sign-in. Synthetic uid, the real
// RTDB emulator for the signed-in room, loopback only. Auth is a controllable stub: the test decides when (and
// whether) Firebase "reports" a user, which is exactly the window this task is about.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';
import { computeClosure } from '../scripts/runtime-mirror.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = readFileSync(path.join(root, 'firebase.rules.json'), 'utf8');
const allowed = new Set([...computeClosure({ rootDir: root }).files, 'sw.js']);
const HINT = 'ta3-auth-session-hint';
const UID = 'startup_truth';
let emulator, server, url;

test.use({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' });
test.beforeAll(async () => {
  emulator = await startEmulator();
  server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
    if (!allowed.has(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] || 'application/octet-stream' });
    response.end(readFileSync(path.join(root, file)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(async () => { if (server) await new Promise(resolve => server.close(resolve)); emulator?.stop(); });

/** Opens the real app. `auth`: 'manual' (test resolves), or { after: ms, user: bool } for an automatic report. */
async function open(page, context, world, { hint = false, auth = 'manual', seedProfiles = null, breakIdb = false, breakHintWrite = false } = {}) {
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    const local = ['127.0.0.1', 'localhost'].includes(u.hostname) && [String(emulator.port), new URL(url).port].includes(u.port);
    return local ? route.continue() : route.abort();
  });
  for (const name of ['app', 'database']) await page.route(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${name}-compat.js`, route => route.fulfill({
    contentType: 'text/javascript', body: readFileSync(path.join(root, `node_modules/firebase/firebase-${name}-compat.js`), 'utf8') }));
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-startup-truth' };
  await page.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js', route => route.fulfill({ contentType: 'text/javascript', body: `(()=>{
    const app=firebase.initializeApp(${JSON.stringify(config)});firebase.initializeApp=()=>app;
    app.database().useEmulator('127.0.0.1',${emulator.port},{mockUserToken:${JSON.stringify(token(UID))}});
    app.database().INTERNAL.forceWebSockets();
    const user={uid:${JSON.stringify(UID)},displayName:'Synthetic',email:'synthetic@example.invalid',getIdToken:()=>Promise.resolve(${JSON.stringify(token(UID))})};
    let listener=null, reported;
    const auto=${JSON.stringify(auth)};
    window.__auth={resolve(signedIn){reported=signedIn?user:null;if(listener)listener(reported);}};
    firebase.auth=()=>({get currentUser(){return reported||null;},onAuthStateChanged:fn=>{listener=fn;
      if(auto!=='manual')setTimeout(()=>window.__auth.resolve(auto.user),auto.after);return()=>{};},
      signOut:async()=>window.__auth.resolve(false)});
    firebase.auth.GoogleAuthProvider=class{};firebase.auth.GoogleAuthProvider.credential=()=>({});
  })();` }));
  await page.addInitScript(({ uid, hint, HINT, seedProfiles, breakIdb, breakHintWrite }) => {
    if (location.protocol !== 'http:') return;
    sessionStorage.setItem('ta3-session-started', '1');
    if (!localStorage.getItem('__startup-seeded')) {
      localStorage.setItem('__startup-seeded', '1');
      localStorage.setItem('ta3-onboarded', '1');
      localStorage.setItem('ta3-device-id', 'synthetic-startup-device');
      localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, presets: [], templates: [] }));
      localStorage.setItem(`ta3-tz:uid_${uid}`, 'America/Phoenix');
      if (hint) localStorage.setItem(HINT, '1');
    }
    if (breakIdb) {
      const openDb = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...rest) {
        if (name === 'chronasense-startup-profile') throw new DOMException('synthetic: profile database unavailable', 'UnknownError');
        return openDb.call(this, name, ...rest);
      };
    }
    if (breakHintWrite) {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage && key === HINT) throw new DOMException('synthetic full storage', 'QuotaExceededError');
        return write.call(this, key, value);
      };
    }
    if (seedProfiles) {
      const request = indexedDB.open('chronasense-startup-profile', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('launches');
      request.onsuccess = () => { const db = request.result; const tx = db.transaction('launches', 'readwrite');
        tx.objectStore('launches').put(seedProfiles, 'recent'); tx.oncomplete = () => db.close(); };
    }
    // Samples every frame: was the Google button actually displayed, and was account data on screen?
    window.__frames = { signinVisible: 0, restoringVisible: 0, firstSigninAt: null };
    const tick = () => {
      const overlay = document.getElementById('signin-overlay');
      const shown = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      if (overlay && getComputedStyle(overlay).display !== 'none') {
        if (shown(overlay.querySelector('.signin-google-btn'))) {
          window.__frames.signinVisible += 1;
          if (window.__frames.firstSigninAt === null) window.__frames.firstSigninAt = performance.now();
        }
        if (shown(overlay.querySelector('.signin-restoring'))) window.__frames.restoringVisible += 1;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, { uid: UID, hint, HINT, seedProfiles, breakIdb, breakHintWrite });
  await page.goto(url);
}

const overlay = page => page.locator('#signin-overlay');
const googleButton = page => page.locator('#signin-overlay .signin-google-btn');
const restoring = page => page.locator('#signin-overlay .signin-restoring');
const signedIn = page => page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner, `uid_${UID}`);
const launches = page => page.evaluate(() => new Promise(resolve => window.ChronaStartup.readLaunches(resolve)));
const waitForLaunch = page => expect.poll(async () => (await launches(page)).length, { timeout: 15000 });

test('remembered session: "Restoring your session..." replaces sign-in until Firebase reports the user; no account data before auth', async ({ page, context }) => {
  const world = await emulator.fresh(rules);
  await world.seed(`rooms/uid_${UID}/entries/e_1`, { id: 1, activity: 'SYNTHETIC CONFIRMED WORK', energy: 'deep', date: '2026-12-06',
    tsStart: Date.now() - 3600000, ts: Date.now() - 1800000, updatedAt: Date.now() - 1800000 });
  await open(page, context, world, { hint: true });
  await expect(overlay(page)).toBeVisible();
  await expect(restoring(page)).toBeVisible();
  await expect(restoring(page)).toContainText('Restoring your session...');
  await expect(googleButton(page)).toBeHidden();
  // Nothing of the account is bound or rendered while auth is unresolved.
  expect(await page.evaluate(() => ({ room: globalThis.getChronaSenseRoomCode?.(), entries: entries.length }))).toEqual({ room: '', entries: 0 });
  await page.waitForTimeout(1500); // a slow restore: still truthful, still covering the app
  await expect(googleButton(page)).toBeHidden();
  await page.evaluate(() => window.__auth.resolve(true));
  await signedIn(page);
  await expect(overlay(page)).toBeHidden();
  expect(await page.evaluate(() => window.__frames.signinVisible), 'frames showing "Continue with Google" on a signed-in launch').toBe(0);
  expect(await page.evaluate(() => window.__frames.restoringVisible)).toBeGreaterThan(0);
  expect(await page.evaluate(HINT => localStorage.getItem(HINT), HINT)).toBe('1');
  await waitForLaunch(page).toBe(1);
  const [launch] = await launches(page);
  expect(launch).toMatchObject({ outcome: 'signed-in', hint: true, falseSigninMs: 0 });
  for (const name of ['navigation-start', 'firebase-sdk-ready', 'auth-resolved', 'account-bound', 'my-day-rendered', 'first-idle']) {
    expect(typeof launch.marks[name], `mark ${name}`).toBe('number');
  }
  expect(launch.marks['auth-resolved']).toBeGreaterThanOrEqual(1500);
  expect(launch.marks['my-day-rendered']).toBeGreaterThanOrEqual(launch.marks['auth-resolved']);
  expect(launch.marks['my-day-rendered']).toBeGreaterThanOrEqual(launch.marks['account-bound']);
  expect(launch.marks['first-idle']).toBeGreaterThanOrEqual(launch.marks['my-day-rendered']);
  expect(await page.evaluate(() => performance.getEntriesByName('chronasense:auth-resolved', 'mark').length)).toBe(1);
});

test('first-ever visit (no hint): sign-in shows as today and stays after Firebase reports no user', async ({ page, context }) => {
  const world = await emulator.fresh(rules);
  await open(page, context, world, { hint: false });
  await expect(googleButton(page)).toBeVisible();
  await expect(restoring(page)).toBeHidden();
  await page.evaluate(() => window.__auth.resolve(false));
  await expect(overlay(page)).toBeVisible();
  await expect(googleButton(page)).toBeVisible();
  await expect(restoring(page)).toBeHidden();
  expect(await page.evaluate(HINT => localStorage.getItem(HINT), HINT)).toBeNull();
  await waitForLaunch(page).toBe(1);
  expect((await launches(page))[0]).toMatchObject({ outcome: 'signed-out', hint: false, falseSigninMs: null });
});

test('remembered hint but Firebase reports no user (expired session): sign-in shows and the hint is cleared', async ({ page, context }) => {
  const world = await emulator.fresh(rules);
  await open(page, context, world, { hint: true });
  await expect(restoring(page)).toBeVisible();
  await page.evaluate(() => window.__auth.resolve(false));
  await expect(googleButton(page)).toBeVisible();
  await expect(restoring(page)).toBeHidden();
  expect(await page.evaluate(HINT => localStorage.getItem(HINT), HINT)).toBeNull();
  await page.reload();
  await expect(googleButton(page)).toBeVisible();
  await expect(restoring(page)).toBeHidden();
});

test('restore longer than 15 s: "Still restoring your session..." with the sign-in button beneath, so nobody is stuck', async ({ page, context }) => {
  test.setTimeout(60000);
  const world = await emulator.fresh(rules);
  await open(page, context, world, { hint: true });
  await expect(restoring(page)).toContainText('Restoring your session...');
  // The 15 s count from navigation start, so they are read from the page's own clock: a slow load uses part of them, and
  // a fixed sleep after it can end past the limit. The per-frame sampler has the first moment the button was displayed.
  await page.waitForFunction(() => performance.now() >= 15000, null, { timeout: 20000 });
  await expect(restoring(page)).toContainText('Still restoring your session...', { timeout: 6000 });
  await expect(googleButton(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__frames.firstSigninAt)).not.toBeNull();
  expect(await page.evaluate(() => window.__frames.firstSigninAt), 'the button stays hidden for the first 15 s (10 ms timer rounding)')
    .toBeGreaterThanOrEqual(14990);
  const positions = await page.evaluate(() => ({
    status: document.querySelector('#signin-overlay .signin-restoring').getBoundingClientRect().bottom,
    button: document.querySelector('#signin-overlay .signin-google-btn').getBoundingClientRect().top }));
  expect(positions.button, 'the button sits beneath the status').toBeGreaterThanOrEqual(positions.status);
  await page.evaluate(() => window.__auth.resolve(true));
  await signedIn(page);
  await expect(overlay(page)).toBeHidden();
  await waitForLaunch(page).toBe(1);
  const [launch] = await launches(page);
  expect(launch.outcome).toBe('signed-in');
  expect(launch.falseSigninMs, 'the slow fallback is measured, not hidden').toBeGreaterThan(0);
});

test('sign-out still shows sign-in immediately and clears the hint', async ({ page, context }) => {
  const world = await emulator.fresh(rules);
  await open(page, context, world, { hint: true, auth: { after: 50, user: true } });
  await signedIn(page);
  await expect(overlay(page)).toBeHidden();
  await page.evaluate(() => firebase.auth().signOut());
  await expect(overlay(page)).toBeVisible();
  await expect(googleButton(page)).toBeVisible();
  await expect(restoring(page)).toBeHidden();
  expect(await page.evaluate(HINT => localStorage.getItem(HINT), HINT)).toBeNull();
  expect(await page.evaluate(() => globalThis.getChronaSenseRoomCode?.())).toBe('');
});

test('the hint and the profile carry no uid or email; the profile keeps the last 20 launches and shows read-only in Settings > Sync details', async ({ page, context }) => {
  const world = await emulator.fresh(rules);
  const old = Array.from({ length: 20 }, (_, i) => ({ v: 1, at: Date.parse('2026-12-01T12:00:00Z') + i * 60000, hint: true, outcome: 'signed-in',
    marks: { 'navigation-start': 0, 'auth-resolved': 900 + i }, falseSigninMs: 0, longTasks: 1, longTaskMs: 60 }));
  await open(page, context, world, { hint: true, auth: { after: 100, user: true }, seedProfiles: old });
  await signedIn(page);
  await expect.poll(async () => (await launches(page)).at(-1)?.at, { timeout: 15000 }).not.toBe(old.at(-1).at);
  const list = await launches(page);
  expect(list).toHaveLength(20);
  expect(list[0].at, 'the oldest launch was dropped').toBe(old[1].at);
  const stored = JSON.stringify({ list, hint: await page.evaluate(HINT => localStorage.getItem(HINT), HINT) });
  for (const secret of [UID, 'synthetic@example.invalid', 'Synthetic']) expect(stored).not.toContain(secret);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => /startup-profile|launches/i.test(key)))).toEqual([]);
  await page.evaluate(() => showView('settings'));
  await page.locator('#startup-profile summary').click();
  const rows = page.locator('#startup-profile-list .startup-profile-row');
  await expect(rows).toHaveCount(20);
  await expect(rows.first()).toContainText('signed in');
  await expect(rows.first()).toContainText('sign-in shown 0 ms');
  expect(await page.locator('#startup-profile-list').locator('input, button, [contenteditable]').count(), 'read-only').toBe(0);
});

test('profile storage failures never block startup: no IndexedDB and a refused hint write still sign in normally', async ({ page, context }) => {
  const world = await emulator.fresh(rules);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await open(page, context, world, { hint: false, auth: { after: 50, user: true }, breakIdb: true, breakHintWrite: true });
  await signedIn(page);
  await expect(overlay(page)).toBeHidden();
  expect(await page.evaluate(() => new Promise(resolve => window.ChronaStartup.readLaunches(resolve)))).toEqual([]);
  expect(errors.filter(message => /ChronaStartup|startup|indexedDB/i.test(message))).toEqual([]);
});
