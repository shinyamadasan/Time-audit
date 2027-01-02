// TASK-116: My Day in the morning. Real UI, authority, sync and completion modules; synthetic accounts, a recording
// Firebase transport and the real completion handler (same harness as task-completion.spec.js), plus a movable clock.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { completionWireValue } from '../task-completion-model.js';
import { createCompletionHandler, hash } from '../functions/src/completion-api.js';

const APP_ROOT = path.resolve(process.env.TASK116_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const TZ = 'Asia/Manila', ROOM = 'uid_account-a';
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+08:00`);
const TODAY = '2026-09-27', YESTERDAY = '2026-09-26', OLDER = '2026-09-24';
let appServer = null, appUrl = '';

const firebaseStub = `
(() => {
  if (window.firebase) return;
  const log = { writes: [], listeners: [] };
  const tree = window.__completionSeed || {};
  const listeners = new Map();
  const retained = [];
  let delayAuthority = window.__delayCalendarAuthority === true;
  const get = p => p.split('/').filter(Boolean).reduce((a, k) => (a && typeof a === 'object' ? a[k] : undefined), tree);
  const put = (p, v) => {
    const segs = p.split('/').filter(Boolean); let n = tree;
    for (let i = 0; i < segs.length - 1; i++) { if (typeof n[segs[i]] !== 'object' || n[segs[i]] === null) n[segs[i]] = {}; n = n[segs[i]]; }
    n[segs[segs.length - 1]] = v;
  };
  const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const snapshot = value => ({ val: () => clone(value), ref: { remove: () => Promise.resolve() } });
  const fire = p => {
    if (delayAuthority && p.endsWith('/calendarPlanAuthority')) return;
    (listeners.get(p) || []).forEach(cb => cb(snapshot(get(p))));
  };
  const fireUp = p => { let q = p; while (q) { fire(q); q = q.includes('/') ? q.slice(0, q.lastIndexOf('/')) : ''; } };
  let failWrites = false;
  let authCb = null;
  const makeRef = refPath => ({
    path: refPath,
    child(c) { return makeRef(refPath + '/' + c); },
    on(ev, cb) {
      if (ev !== 'value') return cb;
      log.listeners.push(refPath);
      if (!listeners.has(refPath)) listeners.set(refPath, []);
      listeners.get(refPath).push(cb);
      retained.push({ path: refPath, cb });
      const value = refPath === '.info/connected' ? true : get(refPath);
      if (!(delayAuthority && refPath.endsWith('/calendarPlanAuthority'))) {
        setTimeout(() => cb(snapshot(value === undefined ? null : value)), 0);
      }
      return cb;
    },
    off() { listeners.delete(refPath); },
    once() { return Promise.resolve(snapshot(get(refPath))); },
    update(map) {
      if (failWrites) return Promise.reject(new Error('offline'));
      Object.entries(map || {}).forEach(([k, v]) => { log.writes.push({ path: refPath + '/' + k, value: clone(v) }); put(refPath + '/' + k, clone(v)); fireUp(refPath + '/' + k); });
      return Promise.resolve();
    },
    set(v) { put(refPath, clone(v)); return Promise.resolve(); },
    remove() { return Promise.resolve(); },
    transaction(fn) {
      if (failWrites) return Promise.reject(new Error('offline'));
      const cur = get(refPath);
      const next = fn(cur === undefined ? null : clone(cur));
      if (next === undefined) return Promise.resolve({ committed: false, snapshot: snapshot(cur) });
      log.writes.push({ path: refPath, value: clone(next) });
      put(refPath, clone(next));
      fireUp(refPath);
      return Promise.resolve({ committed: true, snapshot: snapshot(next) });
    },
    push(v) { const r = makeRef(refPath + '/pushed'); r.key = 'pushed'; if (v !== undefined) r.set(v); return r; },
    onDisconnect() { return { set: () => Promise.resolve(), remove: () => Promise.resolve(), cancel: () => Promise.resolve() }; },
  });
  const user = uid => (uid ? { uid, displayName: uid, email: uid + '@example.test', photoURL: '', getIdToken: async () => uid } : null);
  window.__fbTest = {
    log,
    get: p => clone(get(p) ?? null),
    seed(p, v) { put(p, clone(v)); },
    remoteWrite(p, v) { put(p, clone(v)); fireUp(p); },
    deliverAuthority() {
      delayAuthority = false;
      for (const [p, callbacks] of listeners.entries()) {
        if (p.endsWith('/calendarPlanAuthority')) callbacks.forEach(cb => cb(snapshot(get(p))));
      }
    },
    setFailWrites(v) { failWrites = v; },
    signInAs(uid) { authCb(user(uid)); },
    reconnect() { put('.info/connected', true); retained.filter(r => r.path === '.info/connected').forEach(r => r.cb(snapshot(true))); },
  };
  const auth = () => ({ onAuthStateChanged(cb) { authCb = cb; setTimeout(() => cb(user('account-a')), 0); return () => {}; }, signInWithPopup() { return Promise.resolve(); }, signInWithCredential() { return Promise.resolve(); }, signOut() { return Promise.resolve(); } });
  auth.GoogleAuthProvider = function GoogleAuthProvider() {}; auth.GoogleAuthProvider.credential = () => ({});
  window.firebase = { apps: [], initializeApp(c) { const a = { config: c, options: { projectId: 'offline-task018' } }; this.apps.push(a); return a; }, app() { return this.apps[0] || this.initializeApp({}); }, database() { return { ref: makeRef }; }, auth };
})();`;

test.beforeAll(async () => {
  appServer = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
      const filePath = path.resolve(APP_ROOT, `.${decodeURIComponent(pathname)}`);
      if (!filePath.startsWith(APP_ROOT)) { res.writeHead(403).end(); return; }
      const body = await fs.readFile(filePath);
      const ext = path.extname(filePath);
      res.writeHead(200, { 'content-type': ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => appServer.listen(0, '127.0.0.1', resolve));
  appUrl = `http://127.0.0.1:${appServer.address().port}/index.html`;
});

// A status check can still be on its way when the last assertion is done, and the completion server below reads the page to
// answer it. Closed in the middle of such a read, Playwright failed a test that had passed, or the next one ("handle … was not
// bound in the connection"; only after a spec that uses holdEvaluates, which stays for the whole worker). So a page is closed
// only when every answer has been given; a check that starts after the end is refused without a read.
const servers = new Map();
async function endServer(tab) {
  const server = servers.get(tab);
  if (server) { server.over = true; await Promise.allSettled(server.answers); servers.delete(tab); }
  await tab.unrouteAll({ behavior: 'ignoreErrors' });
}
test.afterEach(async ({ context }) => { for (const tab of context.pages()) await endServer(tab); });

test.afterAll(async () => {
  if (appServer) await new Promise(resolve => appServer.close(resolve));
});

const task = (id, name, extra = {}) => ({ id, task: name, kind: 'task', when: '', done: false, doneAt: null, updatedAt: at(OLDER, '08:00'), updatedBy: 'device-original', ...extra });
const YESTERDAYS = [
  task('y1', 'Finish the client onboarding checklist and send it to Marco for a last look', { kind: 'priority' }),
  task('y2', 'Pay the electricity bill', { kind: 'priority', done: true, doneAt: at(YESTERDAY, '19:00') }),
  task('y3', 'Buy groceries'), task('y4', 'Call Mama'), task('y5', 'Fold the laundry'), task('y6', 'Book the dentist'), task('y7', 'Water the plants'),
];
const OLD = [task('o1', 'Return the library books'), task('o2', 'Renew the lease')];
const THREE = [task('t1', 'Write the report', { kind: 'priority' }), task('t2', 'Pay the rent', { kind: 'priority' }), task('t3', 'Python practice', { kind: 'priority' })];

async function openApp(page, { time = '08:00', today = [], yesterday = YESTERDAYS, older = OLD, remembered = false, ready = true, held = false } = {}) {
  const day = items => ({ items, createdAt: at(OLDER, '08:00'), updatedAt: at(OLDER, '08:00'), updatedBy: 'device-original', timezone: TZ });
  const room = { calendarPlanAuthority: { 'ca1-task116': { schemaVersion: 1, id: 'ca1-task116', activationDate: '2026-09-01', activatedAtMs: at('2026-09-01', '00:00'), timezone: TZ, deviceId: 'device-original' } },
    calendarPlans: { ...(older.length ? { [`cal1:${OLDER}`]: day(older) } : {}), ...(yesterday.length ? { [`cal1:${YESTERDAY}`]: day(yesterday) } : {}), ...(today.length ? { [`cal1:${TODAY}`]: day(today) } : {}) } };
  const seed = { rooms: { [ROOM]: room } };
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: firebaseStub }));
  await page.addInitScript(({ now, TZ, seed, remembered }) => {
    const kept = localStorage.getItem('__again'); window.__completionSeed = kept ? JSON.parse(kept) : seed; // reopened by again(): this device and the server keep what they had
    let frozen = now; const RealDate = Date;
    window.Date = class MockDate extends RealDate { constructor(...args) { super(...(args.length ? args : [frozen])); } static now() { return frozen; } };
    window.__setNow = value => { frozen = value; };
    if (kept) { sessionStorage.setItem('ta3-session-started', '1'); return; }
    localStorage.clear(); sessionStorage.clear();
    if (remembered) localStorage.setItem('ta3-auth-session-hint', '1'); // index.html ChronaStartup
    localStorage.setItem('ta3-onboarded', '1'); sessionStorage.setItem('ta3-session-started', '1');
    localStorage.setItem('ta3-tz:uid_account-a', TZ); localStorage.setItem('ta3-device-id', 'device-t116');
    localStorage.setItem('ta3-settings:uid_account-a', JSON.stringify({ timezone: TZ, hardMode: true, intervalMin: 30, targetRate: 250, deepGoal: 20, exitDelay: 10, presets: [], activityColors: {}, coachTone: 'analyst', reviewHour: 22, reviewTime: '22:00', sleepTime: '23:00', wakeTime: '07:00', sleepReminderMin: 30, sleepSetupDone: true, templates: [] }));
    localStorage.setItem('ta3-entries:uid_account-a', '[]'); localStorage.setItem('ta3-plans:uid_account-a', '{}');
    localStorage.setItem('ta3-reviews', '{}'); localStorage.setItem('ta3-focus-redemptions', '[]');
  }, { now: at(TODAY, time), TZ, seed, remembered });
  if (held) await page.addInitScript(() => { window.__delayCalendarAuthority = true; }); // the plans never arrive
  const service = await backend(page);
  await page.goto(appUrl);
  if (held) { await page.waitForFunction(() => globalThis.getChronaSenseRoomCode?.() === 'uid_account-a' && !!globalThis.HouseholdMyDay); return service; }
  await page.waitForFunction(() => globalThis.getChronaSenseRoomCode?.() === 'uid_account-a' && !!globalThis.PlanAuthority?.current() && !!globalThis.TaskCompletions);
  await expect(page.locator('#household-mine')).toBeVisible();
  if (ready && yesterday.length) await expect.poll(() => page.evaluate(() => PlanAuthority.rawStaleUnfinished().items.every(entry => TaskCompletions.view(entry)?.fresh))).toBe(true);
  return service;
}

async function backend(page) {
  let mode = 'normal', delay = 0;
  const server = { over: false, answers: new Set() };
  servers.set(page, server);
  const domain = {
    read: async uid => { const value = completionWireValue(await page.evaluate(uid => __fbTest.get('rooms/uid_' + uid), uid)); return { value, etag: hash(value) }; },
    readResolution: (uid, key) => page.evaluate(({ uid, key }) => __fbTest.get('rooms/uid_' + uid + '/taskCompletionResolutions/' + key), { uid, key }),
    cas: async (uid, etag, next) => {
      if ((await domain.read(uid)).etag !== etag) return 'changed';
      await page.evaluate(({ uid, records }) => __fbTest.remoteWrite('rooms/uid_' + uid + '/taskCompletionResolutions', records), { uid, records: next.taskCompletionResolutions });
      return 'written';
    },
  };
  await page.route('https://asia-southeast1-offline-task018.cloudfunctions.net/chronasenseCompletionApi', route => {
    const answer = respond(route);
    server.answers.add(answer);
    return answer;
  });
  async function respond(route) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    if (mode === 'offline' || server.over) { await route.abort('failed'); return; }
    const kind = JSON.parse(route.request().postData() || '{}').kind;
    if ((mode === 'refuse' || mode === 'refuse-once') && kind === 'mutate') { if (mode === 'refuse-once') mode = 'normal'; await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ outcome: 'REJECTED', reason: 'SOURCE_CHANGED' }) }); return; }
    if (mode === 'lost' && kind !== 'inspect') { await route.abort('failed'); return; }
    const now = await page.evaluate(() => Date.now());
    const handler = createCompletionHandler({ verifyIdToken: async uid => ({ uid }), domain, now: () => now });
    const response = await handler({ method: 'POST', authorization: route.request().headers().authorization, rawBody: Buffer.from(route.request().postData() || '') });
    await route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body) });
  }
  return { mode: value => { mode = value; }, delay: value => { delay = value; } };
}

const card = page => page.locator('#household-yesterday');
const addButton = page => page.getByRole('button', { name: '+ Add a task for today', exact: true });
const form = page => page.locator('#household-add-form #pc-task-form');
const tick = (page, name) => card(page).getByRole('checkbox', { name: `Complete today: ${name}`, exact: true });
const todayTasks = page => page.evaluate(() => PlanAuthority.items(PlanAuthority.current()).map(i => i.task));
const records = page => page.evaluate(() => __fbTest.get('rooms/uid_account-a/taskCompletionResolutions'));
const stale = (page, day) => page.evaluate(day => PlanAuthority.staleUnfinished().items.filter(e => (e.sourceDayId === `cal1:${day}`)).map(e => e.item.task), day);
/** Free height between the top and the bottom bar. */
const barTop = page => page.evaluate(() => {
  const bars = [...document.querySelectorAll('body *')].filter(e => getComputedStyle(e).position === 'fixed' && e.checkVisibility() && e.getBoundingClientRect().height > 30 && e.getBoundingClientRect().bottom >= innerHeight - 1 && e.getBoundingClientRect().top > innerHeight / 2);
  return Math.min(innerHeight, ...bars.map(e => e.getBoundingClientRect().top));
});

for (const [label, today] of [['empty', []], ['with 3 priorities', THREE]]) test(`add: two taps plus typing, ${label}`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, { today });
  const top = await addButton(page).evaluate(e => e.getBoundingClientRect().bottom + scrollY);
  expect(top).toBeLessThan(844 * 2 - 80);
  if (!today.length) expect(top).toBeLessThan(await barTop(page));
  await expect(addButton(page)).toHaveClass(today.length ? /ghost/ : /primary/);
  await addButton(page).click();
  await expect(form(page).getByLabel('What do you want to do?')).toBeFocused();
  await expect(form(page).getByLabel('Type')).toHaveValue(today.length ? 'task' : 'priority');
  await page.keyboard.type('Buy printer paper');
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Added to today · Buy printer paper');
  await expect(form(page)).toHaveCount(0);
  await expect(addButton(page)).toBeFocused();
  await expect(page.locator('#household-mine')).toContainText('Buy printer paper');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second task'); await page.keyboard.press('Enter');
  await expect(page.locator('#toast')).toContainText('Added to today · Second task');
  expect((await todayTasks(page)).sort()).toEqual([...today.map(i => i.task), 'Buy printer paper', 'Second task'].sort());
});

for (const [width, height] of [[320, 640], [360, 740], [390, 844]]) test(`add: the whole form with its Add button is above the bottom bar at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await openApp(page, { today: THREE });
  await addButton(page).click();
  const box = await form(page).evaluate(e => { const r = e.getBoundingClientRect(), b = e.querySelector('[type=submit]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, add: b.bottom }; });
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.add).toBeLessThanOrEqual(await barTop(page));
  expect(box.bottom).toBeLessThanOrEqual(await barTop(page));
});

test('add: a refused or failed add keeps the typed text and says so; a background redraw keeps it too', async ({ page }) => {
  await openApp(page);
  await addButton(page).click();
  const title = form(page).getByLabel('What do you want to do?');
  await title.fill('Send the parcel');
  await form(page).getByText('Day, time and details').click();
  await form(page).getByLabel('Description (optional)').fill('Fragile, second drawer');
  await title.focus();
  await page.evaluate(() => { refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh(); });
  await expect(title).toHaveValue('Send the parcel'); await expect(title).toBeFocused();
  await expect(form(page).getByLabel('Description (optional)')).toBeVisible();
  await expect(form(page).getByLabel('Description (optional)')).toHaveValue('Fragile, second drawer');
  await page.evaluate(() => { const real = PlanAuthority.addItem; globalThis.__realAdd = real; Object.defineProperty(PlanAuthority, 'addItem', { configurable: true, writable: true, value: () => { throw new Error('Storage is full. Nothing was saved.'); } }); }).catch(() => {});
  if (await page.evaluate(() => PlanAuthority.addItem === globalThis.__realAdd)) await form(page).getByLabel('Task end time, optional').fill('10:00'); // frozen module: an end without a start is refused as well
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(form(page).getByRole('alert')).toBeVisible();
  await expect(title).toHaveValue('Send the parcel');
  await expect(form(page).getByLabel('Description (optional)')).toHaveValue('Fragile, second drawer');
  expect(await todayTasks(page)).toEqual([]);
  await page.evaluate(() => { if (PlanAuthority.addItem !== globalThis.__realAdd) PlanAuthority.addItem = globalThis.__realAdd; });
  await form(page).getByLabel('Task end time, optional').fill('');
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Added to today · Send the parcel');
  expect(await todayTasks(page)).toEqual(['Send the parcel']);
});

test('add: without internet the task is on this device at once', async ({ page }) => {
  const service = await openApp(page); service.mode('offline');
  await page.evaluate(() => __fbTest.setFailWrites(true)); await page.context().setOffline(true);
  await addButton(page).click(); await page.keyboard.type('Offline task'); await page.keyboard.press('Enter');
  await expect(page.locator('#toast')).toContainText('Added to today · Offline task');
  expect(await todayTasks(page)).toEqual(['Offline task']);
});

test('add: a form left open over midnight says so, keeps the text and adds to the new day', async ({ page }) => {
  await openApp(page, { time: '23:58' });
  const NEXT = '2026-09-28', plan = id => page.evaluate(id => PlanAuthority.items(PlanAuthority.targetById(id)).map(i => i.task), id);
  await addButton(page).click(); await page.keyboard.type('Typed at 23:58');
  // The clock passes midnight and nothing has redrawn the page yet: the press says it, the next one adds.
  await page.evaluate(now => __setNow(now), at(NEXT, '00:03'));
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(form(page).getByRole('alert')).toHaveText('A new day has started. This task will be added to today, Mon, Sep 28.');
  await expect(form(page).getByLabel('What do you want to do?')).toHaveValue('Typed at 23:58');
  await expect(form(page).locator('[name=date]')).toHaveValue(NEXT);
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Added to today · Typed at 23:58');
  expect([await plan(`cal1:${TODAY}`), await plan(`cal1:${NEXT}`)]).toEqual([[], ['Typed at 23:58']]);
  // A redraw after midnight says it by itself; one press is enough then.
  await page.evaluate(() => PlanningContinuityUI.addForToday()); await page.keyboard.type('Second');
  await page.evaluate(now => { __setNow(now); refreshAuthoritativePlanSurfaces(); }, at('2026-09-29', '00:01'));
  await expect(form(page).getByRole('alert')).toContainText('today, Tue, Sep 29');
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Added to today · Second');
  expect(await plan('cal1:2026-09-29')).toEqual(['Second']);
  // A date the owner chose is not changed in silence: once it is over, the form says so.
  await page.evaluate(() => PlanningContinuityUI.addForToday()); await page.keyboard.type('Third');
  await form(page).getByText('Day, time and details').click(); await form(page).locator('[name=date]').fill('2026-09-30');
  await page.evaluate(now => { __setNow(now); refreshAuthoritativePlanSurfaces(); }, at('2026-10-01', '08:00'));
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(form(page).getByRole('alert')).toHaveText('Past My Days are history. The date is now today: press Add again, or choose another day.');
  await expect(form(page).getByLabel('What do you want to do?')).toHaveValue('Third');
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Added to today · Third');
  expect([await plan('cal1:2026-09-30'), await plan('cal1:2026-10-01')]).toEqual([[], ['Third']]);
});

test('add: Escape closes the form while it is empty and keeps typed text', async ({ page }) => {
  await openApp(page);
  await addButton(page).click(); await expect(form(page).getByLabel('What do you want to do?')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0); await expect(addButton(page)).toBeFocused();
  await addButton(page).click(); await page.keyboard.type('Draft'); await page.keyboard.press('Escape');
  await expect(form(page).getByLabel('What do you want to do?')).toHaveValue('Draft');
});

test('add: what one account typed is never shown to another', async ({ page }) => {
  await openApp(page);
  await addButton(page).click(); await page.keyboard.type('Secret of A');
  await page.evaluate(() => __fbTest.signInAs('account-b'));
  await expect.poll(() => page.evaluate(() => globalThis.getChronaSenseRoomCode?.())).toBe('uid_account-b');
  await expect(card(page)).toBeHidden(); // drawn for B
  await expect(form(page)).toHaveCount(0);
  expect(await page.evaluate(() => [...document.querySelectorAll('input,textarea')].filter(e => e.value.includes('Secret')).length)).toBe(0);
});

test('yesterday: a priority whose time runs past midnight stays in the tools until it is over, then it is in the card', async ({ page }) => {
  await openApp(page, { time: '01:00', yesterday: [task('n1', 'Night work', { kind: 'priority', when: '23:00', whenTz: TZ, durationMinutes: 240 }), YESTERDAYS[2]] });
  const carry = page.locator('#unfinished-carry');
  await expect(tick(page, 'Buy groceries')).toBeVisible(); await expect(tick(page, 'Night work')).toHaveCount(0);
  expect(await carry.evaluate(e => [e.hidden, e.textContent.includes('Night work')])).toEqual([false, true]);
  await page.evaluate(now => { __setNow(now); refreshAuthoritativePlanSurfaces(); }, at(TODAY, '04:00'));
  await expect(tick(page, 'Night work')).toBeVisible();
  expect(await carry.evaluate(e => e.hidden)).toBe(true);
});

test('yesterday: every unticked task has one tap, the count is that of the full list, the rest is one tap away', async ({ page }) => {
  await openApp(page);
  await expect(card(page).getByRole('heading', { name: 'Not ticked on Saturday' })).toBeVisible();
  const open = await stale(page, YESTERDAY);
  expect(open).toHaveLength(6);
  await expect(card(page).getByRole('checkbox')).toHaveCount(6);
  await expect(card(page).locator('.pc-yesterday-count')).toHaveText('6 tasks left');
  for (const name of open) await expect(tick(page, name)).toBeEnabled();
  await expect(card(page).getByRole('button', { name: /^Add to today: / })).toHaveCount(1); // the one open priority
  await expect(page.locator('#unfinished-carry')).toBeHidden(); // no second list of the same tasks
  await card(page).getByRole('button', { name: '2 older unfinished tasks' }).click();
  const dialog = page.getByRole('dialog', { name: 'All unfinished tasks' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('checkbox')).toHaveCount(8);
});

test('yesterday: tick and Undo in place; keyboard; other rows do not move; all ticked leaves no card next time', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  const before = await page.evaluate(() => JSON.stringify(PlanAuthority.rawItems(PlanAuthority.previous(PlanAuthority.current()))));
  const top = name => tick(page, name).evaluate(e => Math.round(e.getBoundingClientRect().top + scrollY));
  const next = await top('Call Mama');
  await tick(page, 'Buy groceries').focus(); await page.keyboard.press('Space');
  const undo = card(page).getByRole('button', { name: 'Undo completion: Buy groceries' });
  await expect(undo).toBeEnabled();
  expect(await top('Call Mama')).toBe(next);
  await expect(card(page).locator('.pc-yesterday-count')).toHaveText('5 tasks left');
  await expect(page.locator('.pc-completion-toast')).toContainText('Completion saved');
  expect(await stale(page, YESTERDAY)).not.toContain('Buy groceries');
  expect(await page.evaluate(() => JSON.stringify(PlanAuthority.rawItems(PlanAuthority.previous(PlanAuthority.current()))))).toBe(before); // the plan itself is history
  await undo.click();
  await expect(tick(page, 'Buy groceries')).toBeEnabled();
  expect(await stale(page, YESTERDAY)).toContain('Buy groceries');
  for (const name of await stale(page, YESTERDAY)) { await tick(page, name).click(); await expect(card(page).getByRole('button', { name: `Undo completion: ${name}` })).toBeEnabled(); }
  await expect(card(page).locator('.pc-yesterday-count')).toHaveText('All ticked');
});

for (const width of [320, 390]) test(`yesterday: a tick moves no other row, also with a long name and a wrapped button, at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await openApp(page);
  const last = () => tick(page, 'Water the plants').evaluate(e => Math.round(e.getBoundingClientRect().top + scrollY));
  const before = await last(), names = () => card(page).locator('.pc-complete-task').evaluateAll(list => list.map(e => Math.round(e.getBoundingClientRect().left))), at = await names();
  for (const name of [YESTERDAYS[0].task, 'Buy groceries']) { await tick(page, name).click(); await expect(card(page).getByRole('button', { name: `Undo completion: ${name}` })).toBeEnabled(); }
  expect(await last()).toBe(before); expect(await names()).toEqual(at); // the name itself stays in its place too
  await card(page).getByRole('button', { name: `Undo completion: ${YESTERDAYS[0].task}` }).click();
  await expect(tick(page, YESTERDAYS[0].task)).toBeEnabled();
  expect(await last()).toBe(before);
});

for (const [width, scale] of [[320, 1], [390, 1], [320, 2], [390, 2]]) test(`yesterday: a tick without internet moves no other row, at ${width}px${scale > 1 ? ', 200% text' : ''}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  const service = await openApp(page, { yesterday: [...YESTERDAYS.slice(0, 5), task('y8', 'Ask the landlord about the leaking kitchen tap and the broken window lock in the back room'), ...YESTERDAYS.slice(5)] });
  if (scale > 1) await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  const last = () => tick(page, 'Water the plants').evaluate(e => Math.round(e.getBoundingClientRect().top - e.closest('#household-yesterday').querySelector('.pc-row').getBoundingClientRect().top));
  const before = await last();
  // online first: the saved row, also with large text
  await tick(page, 'Fold the laundry').click(); await expect(card(page).getByRole('button', { name: 'Undo completion: Fold the laundry' })).toBeEnabled();
  expect(await last()).toBe(before);
  service.mode('offline');
  for (const [i, id] of ['y1', 'y3', 'y8'].entries()) {
    await card(page).locator(`[data-pc-stale="${id}"]`).getByRole('checkbox').click();
    await expect(card(page).getByRole('button', { name: /Check again/ })).toHaveCount(i + 1);
    expect(await last()).toBe(before);
  }
  await card(page).getByRole('button', { name: 'Undo completion: Fold the laundry' }).click();
  await expect(card(page).getByRole('button', { name: 'Check status: Fold the laundry' })).toBeEnabled();
  expect(await last()).toBe(before);
  service.mode('normal');
  await card(page).getByRole('button', { name: /^Buy groceries\s+Check again/ }).click();
  await expect(card(page).getByRole('button', { name: 'Undo completion: Buy groceries' })).toBeEnabled();
  expect(await last()).toBe(before);
});

test('yesterday: one task reads "1 task", none leaves no card, and there is no "0" before the data is there', async ({ page }) => {
  await openApp(page, { yesterday: [task('y3', 'Buy groceries')], older: [OLD[0]], today: [THREE[0]] });
  await expect(card(page).locator('.pc-yesterday-count')).toHaveText('1 task left');
  await expect(card(page).getByRole('button', { name: '1 older unfinished task' })).toBeVisible();
  expect(await page.locator('#view-today').innerText()).not.toMatch(/\b1 tasks\b/);
  await endServer(page);
  await page.close();
  const none = await page.context().newPage();
  await openApp(none, { yesterday: [task('y2', 'Pay the bill', { done: true, doneAt: at(YESTERDAY, '19:00') })] });
  await expect(none.locator('#household-yesterday')).toBeHidden();
});

test('yesterday: without internet the tick says so, nothing is lost, and it can be checked again', async ({ page }) => {
  const service = await openApp(page); service.mode('offline');
  await tick(page, 'Call Mama').click();
  await expect(card(page)).toContainText('Check again');
  await expect(page.locator('.pc-completion-toast')).toContainText('Still checking');
  expect(await stale(page, YESTERDAY)).toContain('Call Mama');
  service.mode('normal');
  await card(page).getByRole('button', { name: /Check again/ }).click();
  await expect(card(page).getByRole('button', { name: 'Undo completion: Call Mama' })).toBeEnabled();
  expect(Object.keys(await records(page))).toHaveLength(1);
});

const OFFLINE = 'Not saved. You are offline. Tick it again when you are connected.';
for (const [width, scale] of [[320, 1], [390, 1], [320, 2]]) test(`yesterday: really offline a tick says in plain words that it is not saved, and one tick later saves it once, at ${width}px${scale > 1 ? ', 200% text' : ''}`, async ({ page, context }) => {
  await page.setViewportSize({ width, height: 844 });
  await openApp(page);
  if (scale > 1) await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  const last = () => tick(page, 'Water the plants').evaluate(e => Math.round(e.getBoundingClientRect().top - e.closest('#household-yesterday').querySelector('.pc-row').getBoundingClientRect().top));
  const before = await last(), message = page.locator('.pc-completion-toast');
  await context.setOffline(true);
  await tick(page, 'Buy groceries').click();
  await expect(message.locator('span')).toHaveText(OFFLINE);
  await expect(message).toHaveAttribute('data-reason', 'SOURCE_UNAVAILABLE'); // for support, not on the screen
  expect(await covered(page, '.pc-completion-toast')).toEqual([]);
  await expect(tick(page, 'Buy groceries')).toBeEnabled(); await expect(tick(page, 'Buy groceries')).not.toBeChecked();
  expect(await last()).toBe(before);
  expect(await records(page)).toBeNull(); expect(await page.evaluate(() => TaskCompletions.pendingAll())).toEqual([]);
  // The same words when the tick is made in the closed tools.
  await page.locator('#household-secondary > summary').click();
  const list = page.locator('#unfinished-recovery-section'); await list.getByRole('button', { name: /^Unfinished/ }).click();
  await list.locator('[data-pc-stale="y4"]').getByRole('checkbox').click();
  await expect(message.locator('span')).toHaveText(`Buy groceries, Call Mama: ${OFFLINE}`); // both are still said
  expect(await covered(page, '.pc-completion-toast')).toEqual([]); expect(await records(page)).toBeNull();
  await context.setOffline(false);
  await tick(page, 'Buy groceries').click();
  await expect(card(page).getByRole('button', { name: 'Undo completion: Buy groceries' })).toBeEnabled();
  expect(await last()).toBe(before);
  // Undo without internet is refused in the same way; the row stays done.
  await context.setOffline(true);
  await card(page).getByRole('button', { name: 'Undo completion: Buy groceries' }).click();
  await expect(message).toContainText('Not undone. You are offline. Press Undo again when you are connected.');
  await expect(card(page).getByRole('button', { name: 'Undo completion: Buy groceries' })).toBeEnabled();
  const saved = Object.values(await records(page));
  expect(saved.map(record => [record.state, Object.keys(record.operations).length])).toEqual([['completed', 1]]);
});

test('yesterday: no refusal shows a technical code', async ({ page }) => {
  await openApp(page);
  const texts = []; let refusal = '';
  await page.route('https://asia-southeast1-offline-task018.cloudfunctions.net/chronasenseCompletionApi', route => (route.request().postDataJSON().kind === 'mutate'
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ outcome: 'REJECTED', reason: refusal }) }) : route.fallback()));
  for (const reason of ['STALE_SOURCE', 'ACCOUNT_ZONE_CHANGED', 'WRITE_DENIED', 'CONTENDED', 'UNAUTHENTICATED', 'SOMETHING_NEW']) {
    refusal = reason;
    await expect(tick(page, 'Buy groceries')).toBeEnabled(); await tick(page, 'Buy groceries').click();
    const message = page.locator(`.pc-completion-toast[data-reason="${reason}"] span`);
    await expect(message).toHaveText(/^Not saved\. /); texts.push(await message.innerText());
  }
  expect(texts.filter(text => /_|[A-Z]{3}/.test(text))).toEqual([]);
  expect(new Set(texts).size).toBe(4);
  expect(await records(page)).toBeNull();
});

test('yesterday: "Add to today" and "Move to today" work from the card; another account never sees the tasks', async ({ page }) => {
  await openApp(page);
  await card(page).getByRole('button', { name: /^Add to today: Finish the client/ }).click();
  await expect(page.locator('#toast')).toContainText('Added to today');
  await card(page).getByRole('button', { name: 'More actions: Call Mama' }).click();
  await page.getByRole('menuitem', { name: 'Move to today', exact: true }).click();
  await expect.poll(() => todayTasks(page)).toEqual(expect.arrayContaining([YESTERDAYS[0].task, 'Call Mama']));
  await expect(tick(page, 'Call Mama')).toHaveCount(0);
  await page.evaluate(() => __fbTest.signInAs('account-b'));
  await expect.poll(() => page.evaluate(() => globalThis.getChronaSenseRoomCode?.())).toBe('uid_account-b');
  await expect(card(page)).toBeHidden();
  expect(await card(page).textContent()).not.toContain('Buy groceries');
});

// The same tick, once from My Day and once from Unfinished: same record, same streak, same percentage.
for (const time of ['08:00', '13:00']) test(`same record and numbers as in Unfinished, at ${time}`, async ({ page, context }) => {
  const result = async (tab, from) => {
    await openApp(tab, { time });
    if (from === 'card') await tick(tab, 'Buy groceries').click();
    else {
      await tab.locator('#household-secondary > summary').click();
      const list = tab.locator('#unfinished-recovery-section');
      await list.getByRole('button', { name: /^Unfinished/ }).click();
      await list.locator('[data-pc-stale="y3"]').getByRole('checkbox').click();
    }
    await expect.poll(async () => Object.keys(await records(tab) || {}).length).toBe(1);
    await expect.poll(() => tab.evaluate(() => TaskCompletions.pendingAll().length)).toBe(0);
    await expect.poll(() => tab.evaluate(() => PlanAuthority.rawStaleUnfinished().items.every(entry => TaskCompletions.view(entry)?.fresh))).toBe(true);
    // Yesterday is counted once this noon has passed (DECISIONS #76): read the numbers then.
    await tab.evaluate(now => { __setNow(now); HouseholdMyDay.refresh(); }, at(TODAY, '13:00'));
    const saved = JSON.stringify(await records(tab)), ids = [...new Set(saved.match(/[0-9a-f]{8}-[0-9a-f-]{27}/g))];
    return { saved: ids.reduce((text, id, i) => text.replaceAll(id, `op${i}`), saved).replace(/"intentHash":"[^"]+"/g, '"intentHash":"(contains the random id)"'), numbers: await tab.locator('#household-numbers').innerText(), stale: await stale(tab, YESTERDAY) };
  };
  const other = await context.newPage();
  const [mine, unfinished] = [await result(page, 'card'), await result(other, 'unfinished')];
  expect(mine).toEqual(unfinished);
  // Before noon the tick still counts for yesterday's plan (2 done); from noon on it does not (1 done).
  expect(mine.numbers).toMatch(time < '12' ? /Last 7 days\s+2 of 9/ : /Last 7 days\s+1 of 9/);
});

test('a past day opens with its timeline, without a dead button, and today gets its tools back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, { today: THREE });
  await page.evaluate(day => setViewDate(day), YESTERDAY);
  const timeline = page.locator('#timeline-details');
  await expect(timeline).toBeVisible(); await expect(timeline).toHaveAttribute('open', '');
  await expect(timeline.getByText('Buy groceries').first()).toBeVisible();
  await expect(page.locator('#household-secondary')).not.toHaveAttribute('open', '');
  const dead = await timeline.evaluate(e => [...e.querySelectorAll('button:disabled,input:disabled')].filter(b => !b.closest('[hidden]')).map(b => b.outerHTML.slice(0, 160)));
  expect(dead).toEqual([]);
  await timeline.locator('.command-card > summary').filter({ hasText: 'Buy groceries' }).click(); // the row's own details, as on every day
  await expect(timeline.locator('.command-card[open]')).toContainText('This day is over');
  await timeline.getByRole('button', { name: 'Mark done: Buy groceries' }).click();
  const undo = timeline.getByRole('button', { name: 'Undo completion: Buy groceries' });
  await expect(undo).toBeEnabled(); await expect(timeline.locator('.command-card[open]')).toContainText('Ticked later, on');
  await undo.click();
  await expect(timeline.getByRole('button', { name: 'Mark done: Buy groceries' })).toBeEnabled();
  await page.evaluate(() => setViewDate(null));
  await expect(page.locator('#household-dashboard')).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('household-secondary').contains(document.getElementById('timeline-details')))).toBe(true);
  await page.getByRole('button', { name: 'Timeline & tracking', exact: true }).click();
  await expect(timeline).toBeVisible();
});

test('loading: the cards appear in their place, none jumps when the plan arrives', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.__shifts = [];
    new PerformanceObserver(list => { for (const e of list.getEntries()) if (e.sources.some(s => (s.node?.nodeType === 1 ? s.node : s.node?.parentElement)?.closest('#household-dashboard .household-column, #household-partner, #household-numbers'))) window.__shifts.push(e.value); }).observe({ type: 'layout-shift', buffered: true });
  });
  await openApp(page, { today: THREE });
  await expect(tick(page, 'Call Mama')).toBeVisible();
  expect(await page.evaluate(() => __shifts.reduce((sum, value) => sum + value, 0))).toBeLessThan(0.02);
});

/** Milliseconds until the cards can be seen (6000 = not at all). */
const untilCards = (page, back = false) => page.evaluate(async back => {
  if (back) { showView('week'); await new Promise(r => setTimeout(r, 200)); showView('today'); }
  const from = performance.now(), bar = document.querySelector('.household-toolbar');
  while (!bar.checkVisibility({ checkVisibilityCSS: true }) && performance.now() - from < 6000) await new Promise(r => setTimeout(r, 30));
  return Math.round(performance.now() - from);
}, back);

test('loading: plans that never arrive hold the cards back once, 3 seconds at most, and never show a wrong "0"', async ({ page }) => {
  await openApp(page, { today: THREE, held: true });
  await expect(page.locator('#household-dashboard')).toHaveClass(/is-loading/);
  await expect(page.locator('.household-toolbar')).toBeHidden();
  expect(await untilCards(page)).toBeLessThan(4500);
  expect(await page.locator('#household-dashboard').innerText()).not.toMatch(/\b0\b|All ticked|Nothing planned/i);
  for (let i = 0; i < 2; i++) expect(await untilCards(page, true)).toBeLessThan(500); // Week and back
  // Focus hides the page behind it; cards that showed themselves after 3 seconds stay hidden behind it as well.
  await page.locator('#desktop-layout').evaluate(e => { e.style.visibility = 'hidden'; });
  await expect(page.locator('.household-toolbar')).toBeHidden();
  await page.locator('#desktop-layout').evaluate(e => { e.style.visibility = ''; });
  await page.evaluate(() => __fbTest.deliverAuthority());
  await expect(tick(page, 'Call Mama')).toBeVisible();
});

test('loading: a running timer is seen and can be stopped while the cards are held back (Hard Rule 8)', async ({ page }) => {
  await page.addInitScript(() => { const real = window.setTimeout; window.setTimeout = (fn, ms, ...rest) => (ms === 3000 ? 0 : real(fn, ms, ...rest)); }); // the hold does not end during this test
  await openApp(page, { today: THREE, held: true });
  await page.evaluate(async () => { await _startTimer('Writing'); HouseholdMyDay.refresh(); });
  await expect(page.locator('#household-dashboard')).toHaveClass(/is-loading/);
  await expect(page.locator('.household-toolbar')).toBeHidden();
  await expect(page.locator('#household-timer')).toContainText('Writing');
  await expect(page.locator('#household-timer').getByRole('button').first()).toBeVisible();
});

/** Every part of the message can be read: inside the screen, not cut, and no other message or bar over it. */
const covered = (page, selector) => page.evaluate(selector => {
  const e = document.querySelector(selector), r = e.getBoundingClientRect(), out = [];
  if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push(['outside', r.left, r.top, r.right, r.bottom]);
  if (e.scrollWidth > e.clientWidth + 1) out.push(['cut', e.scrollWidth, e.clientWidth]);
  for (const other of document.querySelectorAll('#toast.show, .pc-completion-toast, #time-ack-status, .nav')) {
    if (other === e || other.contains(e) || !other.checkVisibility()) continue;
    const b = other.getBoundingClientRect();
    if (b.width && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top) out.push(['meets', other.id || other.className, [r.top, r.bottom], [b.top, b.bottom]]);
  }
  return out;
}, selector);

for (const [width, scale] of [[320, 1], [390, 1], [1280, 1], [320, 2], [390, 2], [1280, 2]]) for (const online of [true, false]) test(`messages: the short one can be read while the completion message shows, ${online ? 'online' : 'offline'}, at ${width}px${scale > 1 ? ', 200% text' : ''}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  const service = await openApp(page);
  if (scale > 1) await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  if (!online) service.mode('offline');
  await tick(page, 'Call Mama').click();
  const lasting = page.locator('.pc-completion-toast');
  await expect(lasting).toContainText(online ? 'Completion saved' : 'Still checking');
  await addButton(page).click(); await page.keyboard.type('Buy printer paper and two blue pens for the shop'); await page.keyboard.press('Enter');
  await expect(page.locator('#toast')).toHaveClass(/show/); await expect(page.locator('#toast')).toHaveCSS('opacity', '1');
  await expect(page.locator('#toast')).toHaveText('Added to today · Buy printer paper and two blue pens for the shop');
  await expect(lasting).toBeVisible();
  expect(await covered(page, '#toast')).toEqual([]);
  expect(await covered(page, '.pc-completion-toast')).toEqual([]);
  await page.evaluate(() => showToast('Any other short message on My Day', 4000)); await expect(page.locator('#toast')).toHaveCSS('opacity', '1');
  expect(await covered(page, '#toast')).toEqual([]);
  // With a third one, the lasting notice at the bottom, all are readable together.
  await page.evaluate(() => { globalThis.renderTimeAckStatus = () => {}; const line = document.getElementById('time-ack-status'); line.hidden = false; line.textContent = 'Saving your time. It is on this device and is sent again by itself.'; });
  for (const selector of ['#toast', '.pc-completion-toast', '#time-ack-status']) expect(await covered(page, selector)).toEqual([]);
  // The completion message belongs to My Day, as before.
  await page.evaluate(() => showView('week')); await expect(lasting).toBeHidden();
  expect(await page.evaluate(() => { const box = document.getElementById('toast').getBoundingClientRect(); return box.top > innerHeight / 2; })).toBe(true);
  await page.evaluate(() => showView('today')); await expect(lasting).toBeVisible();
});

test('loading: when the app opens again the cards show as soon as the account and its plan are there, not after the 3 seconds', async ({ page }) => {
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { const style = document.createElement('style'); style.textContent = '#household-dashboard>*{animation:none!important}'; document.head.append(style); }));
  await openApp(page, { today: THREE, remembered: true });
  expect(await page.evaluate(() => document.documentElement.dataset.signinState)).toBe('restoring');
  await expect(tick(page, 'Call Mama')).toBeVisible();
  await expect(page.locator('.household-toolbar')).toBeVisible();
});

test('every tool is still reachable, with no more taps than before', async ({ page }) => {
  await openApp(page, { today: THREE });
  const bar = page.getByRole('navigation', { name: 'My Day tools' });
  await expect(bar.getByRole('button')).toHaveText(['Log past time', 'Review day', 'Timeline & tracking', 'Brain Dump']);
  // One tap: on the page itself.
  for (const name of ['Plan Tomorrow', 'All commitments & planning']) await expect(page.locator('#view-today').getByRole('button', { name, exact: true }).first()).toBeVisible();
  for (const part of ['#household-partner', '#household-numbers', '#household-remember', '.household-capture', '#household-food']) await expect(page.locator(part)).toBeVisible();
  // Two taps: in the tools, as before.
  const inTools = await page.evaluate(() => Object.fromEntries(['timeline-details', 'timeline-section', 'up-next', 'planning-continuity-section', 'unfinished-recovery-section'].map(id => [id, !!document.getElementById(id)?.closest('#household-secondary')])));
  expect(Object.entries(inTools).filter(([, inside]) => !inside)).toEqual([]);
  await bar.getByRole('button', { name: 'Timeline & tracking' }).click();
  await expect(page.locator('#timeline-section')).toBeVisible();
  await expect(page.locator('#planning-continuity-section [data-pc-action="open-item-form"]')).toHaveCount(1);
  await page.locator('#planning-continuity-section [data-pc-action="open-item-form"]').click();
  await expect(page.locator('#planning-continuity-section #pc-task-form')).toBeVisible(); // the old + Add keeps its own place
  await page.locator('#planning-continuity-section').getByRole('button', { name: 'Cancel', exact: true }).click();
  await bar.getByRole('button', { name: 'Log past time' }).click();
  await expect(page.locator('#retro-overlay')).toHaveClass(/open/);
});

for (const [width, scale] of [[320, 1], [360, 1], [390, 1], [768, 1], [1280, 1], [320, 2], [390, 2]]) test(`sizes, names and overflow of the new parts at ${width}px${scale > 1 ? ', 200% text' : ''}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await openApp(page, { today: THREE.slice(0, 1) });
  await tick(page, 'Call Mama').click(); await expect(card(page).getByRole('button', { name: 'Undo completion: Call Mama' })).toBeEnabled();
  await addButton(page).click(); await form(page).getByText('Day, time and details').click();
  if (scale > 1) await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  const found = await page.evaluate(() => {
    const bad = [];
    for (const root of ['#household-yesterday', '#household-add', '.household-toolbar']) for (const e of document.querySelectorAll(`${root} *`)) {
      if (!e.checkVisibility() || e.closest('.sr-only')) continue;
      const r = e.getBoundingClientRect(), name = `${root} ${e.tagName} ${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40)}`;
      if (e.matches('button,input,select,textarea,summary') && (r.height < 43.9 || r.width < 43.9)) bad.push(['small', name, r.width, r.height]);
      if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12) bad.push(['text', name]);
      if (r.right > document.documentElement.clientWidth + 1 || r.left < -1) bad.push(['out', name, r.left, r.right]);
      if (e.matches('button,.pc-complete-task') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') bad.push(['cut', name]);
    }
    return bad;
  });
  expect(found).toEqual([]);
  if (scale === 1) expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('a message that names a task goes with the account at once, with and without an Undo, also for a screen reader (TASK-156)', async ({ page }) => {
  await openApp(page); const toast = page.locator('#toast');
  for (const [say, to] of [["showToast('Started today’s “Call Mama”.')", 'account-b'], ["showToast('Moved to today and started: Call Mama', () => {})", 'account-a'], ["showActionToast('Call Mama is running', [{ label: 'Stop' }])", 'account-b']]) {
    await page.evaluate(say => { eval(say); }, say); await expect(toast).toContainText('Call Mama'); await page.evaluate(to => __fbTest.signInAs(to), to);
    await page.waitForFunction(to => globalThis.getChronaSenseRoomCode?.() === `uid_${to}`, to); expect(await toast.textContent()).not.toContain('Call Mama'); await expect(toast.getByRole('button')).toHaveCount(0); await expect(toast).not.toHaveClass(/show/);
  }
});

// TASK-158: the tick shows at the press; saving and checking go on behind it.
/** Milliseconds from the press of a control until `done` (a selector with the name of the task) is on the screen. */
const pressed = (page, label, done, name) => page.evaluate(([label, done, name]) => new Promise(resolve => {
  const control = [...document.querySelectorAll('#household-yesterday button, #household-yesterday input')].find(el => el.getAttribute('aria-label') === label), from = performance.now();
  const look = () => { if ([...document.querySelectorAll(done)].some(el => el.textContent.includes(name))) requestAnimationFrame(() => resolve(performance.now() - from)); else if (performance.now() - from > 5000) resolve(Infinity); else setTimeout(look, 2); };
  control.click(); look();
}), [label, done, name]);
const DONE = '#household-yesterday .pc-completed-row', OPEN = '#household-yesterday .pc-stale-row', NAMES = ['Buy groceries', 'Call Mama', 'Fold the laundry', 'Book the dentist', 'Water the plants'];
const undoOf = (page, name) => card(page).getByRole('button', { name: `Undo completion: ${name}`, exact: true });
const states = async page => Object.values(await records(page) || {}).map(record => record.state).sort();

test('yesterday, faster tick: with a server that takes 2 seconds every tick shows at once, also five in a row; nothing counts it before the receipt; Undo shows at once', async ({ page }) => {
  test.setTimeout(90_000); const service = await openApp(page); service.delay(2000); const left = () => card(page).locator('.pc-yesterday-count').textContent(), before = await left(), times = [];
  for (const name of NAMES) times.push(await pressed(page, `Complete today: ${name}`, DONE, name));
  expect(Math.max(...times), JSON.stringify(times)).toBeLessThan(250); // about 20 ms on a free computer; the limit allows for a busy one
  expect(await states(page)).toEqual([]); expect(await left()).toBe(before); expect(await page.evaluate(() => PlanAuthority.rawStaleUnfinished().items.filter(entry => TaskCompletions.settled(entry.target, entry.item)).length)).toBe(0);
  for (const name of NAMES) await expect(undoOf(page, name)).toBeDisabled();
  await expect.poll(() => states(page), { timeout: 40_000 }).toEqual(Array(5).fill('completed')); for (const name of NAMES) await expect(undoOf(page, name)).toBeEnabled({ timeout: 20_000 });
  expect(await pressed(page, 'Undo completion: Call Mama', OPEN, 'Call Mama')).toBeLessThan(250); expect((await states(page)).includes('open')).toBe(false);
  await expect.poll(() => states(page), { timeout: 20_000 }).toEqual([...Array(4).fill('completed'), 'open']); await expect(tick(page, 'Call Mama')).toBeEnabled({ timeout: 20_000 });
});

test('yesterday, faster tick: a double press saves one tick; Undo in the message works while the lists are still read', async ({ page }) => {
  test.setTimeout(60_000); const service = await openApp(page); service.delay(800);
  await tick(page, 'Call Mama').evaluate(el => { el.click(); el.click(); });
  const message = page.locator('.pc-completion-toast'); await expect(message).toContainText('Completion saved', { timeout: 10_000 }); expect(await states(page)).toEqual(['completed']);
  await message.getByRole('button', { name: 'Undo' }).click(); await expect(message).toContainText('Completion undone', { timeout: 20_000 }); expect(await states(page)).toEqual(['open']);
  expect(Object.keys(Object.values(await records(page))[0].operations)).toHaveLength(2); await expect(tick(page, 'Call Mama')).toBeEnabled();
});

test('yesterday, faster tick: a refused tick goes back with a message; without an answer it waits to be checked; both are never counted', async ({ page }) => {
  test.setTimeout(60_000); const service = await openApp(page); service.delay(400); service.mode('refuse');
  expect(await pressed(page, 'Complete today: Call Mama', DONE, 'Call Mama')).toBeLessThan(250);
  await expect(tick(page, 'Call Mama')).toBeEnabled({ timeout: 10_000 }); await expect(tick(page, 'Call Mama')).not.toBeChecked(); await expect(page.locator('.pc-completion-toast')).toBeVisible(); expect(await states(page)).toEqual([]);
  service.mode('lost'); await tick(page, 'Buy groceries').click(); await expect(card(page)).toContainText('Check again', { timeout: 10_000 }); await expect(page.locator('.pc-completion-toast')).toContainText('Still checking'); expect(await states(page)).toEqual([]);
  // Closed and opened again in the middle: the same operation is finished, once.
  service.mode('normal'); await card(page).getByRole('button', { name: /Check again/ }).click(); await expect.poll(() => states(page), { timeout: 10_000 }).toEqual(['completed']);
  expect(Object.keys(Object.values(await records(page))[0].operations)).toHaveLength(1);
});

test('yesterday, faster tick: when the account changes in the middle, the tick is not shown for the other one', async ({ page }) => {
  const service = await openApp(page); service.delay(1500); await tick(page, 'Call Mama').click(); await expect(page.locator(DONE)).toHaveCount(1);
  await page.evaluate(() => __fbTest.signInAs('account-b')); await expect(page.locator(DONE)).toHaveCount(0); await page.waitForTimeout(3500);
  await expect(page.locator('.pc-completion-toast')).toHaveCount(0);
});

test('yesterday, faster tick: "saved" and "undone" come with the receipt, not after the lists are read again', async ({ page }) => {
  const service = await openApp(page), message = page.locator('.pc-completion-toast'); let reads = 0; const hold = []; // the reading after it is held back
  await page.route('https://asia-southeast1-offline-task018.cloudfunctions.net/chronasenseCompletionApi', async route => { if (JSON.parse(route.request().postData()).kind === 'inspect') { reads++; await new Promise(resolve => hold.push(resolve)); } await route.fallback(); });
  await tick(page, 'Call Mama').click(); await expect(message).toContainText('Completion saved'); expect(await states(page)).toEqual(['completed']); await expect.poll(() => reads).toBeGreaterThan(0);
  await expect(page.locator(DONE)).toHaveCount(1); await message.getByRole('button', { name: 'Undo' }).click(); await expect(page.locator(OPEN).filter({ hasText: 'Call Mama' })).toBeVisible(); const free = setInterval(() => hold.splice(0).forEach(go => go()), 50);
  await expect(message).toContainText('Completion undone', { timeout: 10_000 }); expect(await states(page)).toEqual(['open']); await expect(tick(page, 'Call Mama')).toBeEnabled({ timeout: 10_000 }); clearInterval(free); hold.splice(0).forEach(go => go()); service.mode('normal');
});

/** The app is closed and opened again: the device keeps its storage, the server its records. */
const again = async page => { await page.evaluate(room => localStorage.setItem('__again', JSON.stringify({ rooms: { [room]: __fbTest.get('rooms/' + room) } })), ROOM); await page.reload(); await page.waitForFunction(() => globalThis.getChronaSenseRoomCode?.() === 'uid_account-a' && !!globalThis.PlanAuthority?.current() && !!globalThis.TaskCompletions); };
const notes = page => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('ta3-tick-')).length);
const LOST = /Not saved before the app closed: (.*?)\. Tick (?:it|them) again\./;

for (const late of [false, true]) test(`yesterday, closed too early: five quick ticks on a server that takes 2 seconds, then a reload${late ? ' while the lists are still read' : ''}: each is saved, still being checked, or named once`, async ({ page }) => {
  test.setTimeout(120_000); const service = await openApp(page), message = page.locator('.pc-completion-toast'); service.delay(2000);
  await tick(page, NAMES[0]).click(); if (late) await expect(message).toContainText('Completion saved', { timeout: 10_000 });
  for (const name of NAMES.slice(1)) await pressed(page, `Complete today: ${name}`, DONE, name);
  await expect(page.locator(DONE)).toHaveCount(5); await again(page); service.delay(0);
  const read = () => page.evaluate(() => PlanAuthority.rawStaleUnfinished().items.filter(entry => TaskCompletions.view(entry)?.state === 'completed').map(entry => entry.item.task));
  const waiting = () => page.evaluate(() => { const ids = TaskCompletions.pendingAll().map(request => request.identity.itemId); return PlanAuthority.rawStaleUnfinished().items.filter(entry => ids.includes(entry.item.id)).map(entry => entry.item.task); });
  let named = [];
  if (late) { await expect(message).toContainText(LOST, { timeout: 30_000 }); named = (await message.textContent()).match(LOST)[1].split(', '); if (process.env.TICK_SHOTS) await page.screenshot({ path: `${process.env.TICK_SHOTS}/closed-early.png`, animations: 'disabled' }); }
  await expect.poll(async () => [...new Set([...await read(), ...await waiting(), ...named])].sort(), { timeout: 20_000 }).toEqual([...NAMES].sort());
  for (const name of named) await expect(tick(page, name)).toBeEnabled(); // not ticked by the app itself
  await expect.poll(() => notes(page), { timeout: 15_000 }).toBe(0);
  if (!late) await expect(message).not.toContainText('Not saved');
  // What waits is finished once; what was named can be ticked again, once.
  for (let left = (await waiting()).length; left; left--) { await message.getByRole('button', { name: 'Check status' }).click(); await expect.poll(async () => (await waiting()).length, { timeout: 10_000 }).toBe(left - 1); }
  for (const name of named) { await tick(page, name).click(); await expect.poll(read, { timeout: 10_000 }).toContain(name); }
  await expect.poll(async () => (await read()).sort(), { timeout: 15_000 }).toEqual([...NAMES].sort());
  for (const record of Object.values(await records(page))) expect(Object.keys(record.operations)).toHaveLength(1);
  await again(page); await page.waitForTimeout(3000); await expect(message).toHaveCount(0); // told once
});

test('yesterday, closed too early: an Undo that was not sent is named; what another device did meanwhile is not; another account hears nothing; OK closes it', async ({ page }) => {
  test.setTimeout(90_000); const service = await openApp(page), message = page.locator('.pc-completion-toast');
  await tick(page, 'Call Mama').click(); await expect(message).toContainText('Completion saved'); await expect(undoOf(page, 'Call Mama')).toBeEnabled(); await tick(page, 'Buy groceries').click(); await expect(undoOf(page, 'Buy groceries')).toBeEnabled();
  // Three presses of a page that was closed before they were kept: an Undo, a tick that another device did meanwhile, and a tick of account B.
  await page.evaluate(day => {
    const of = name => PlanAuthority.rawStaleUnfinished().items.find(entry => entry.item.task === name);
    const put = (room, name, extra) => localStorage.setItem(`ta3-tick-${name.length}:${room}`, JSON.stringify({ itemId: of(name).item.id, dayId: of(name).sourceDayId, title: name, at: 1, ...extra }));
    put('uid_account-a', 'Call Mama', { undo: true }); put('uid_account-a', 'Buy groceries'); put('uid_account-b', 'Water the plants');
  }, YESTERDAY);
  await again(page); await expect(message).toContainText('Undo not saved before the app closed: Call Mama. Press Undo again.', { timeout: 30_000 }); await expect(message).not.toContainText(/groceries|plants/);
  expect(await states(page)).toEqual(['completed', 'completed']); // nothing is undone by the app itself
  await message.getByRole('button', { name: 'OK' }).click(); await expect(message).toHaveCount(0); await expect.poll(() => notes(page)).toBe(1); service.mode('normal');
});

test('yesterday, closed too early: a press that is still on its way in another open window is not called lost', async ({ page }) => {
  await openApp(page); const key = 'ta3-tick-open:uid_account-a';
  await page.evaluate(key => { const entry = PlanAuthority.rawStaleUnfinished().items.find(entry => entry.item.task === 'Call Mama'); localStorage.setItem(key, JSON.stringify({ itemId: entry.item.id, dayId: entry.sourceDayId, title: 'Call Mama', at: 1 })); }, key);
  const other = await page.context().newPage(); await other.goto(new URL('/manifest.json', appUrl).href); await other.evaluate(key => { navigator.locks.request(key, () => new Promise(() => {})); }, key);
  await again(page); await page.waitForTimeout(4000); await expect(page.locator('.pc-completion-toast')).toHaveCount(0); expect(await notes(page)).toBe(1);
  await other.close(); await expect(page.locator('.pc-completion-toast')).toContainText('Not saved before the app closed: Call Mama. Tick it again.', { timeout: 30_000 });
});

// The findings of the first review of TASK-158.
/** Notes of a page that was closed too early: [name, the rest of the key, more fields]. */
const leave = (page, list) => page.evaluate(list => { for (const [name, id = name.length, extra] of list) { const entry = PlanAuthority.rawStaleUnfinished().items.find(entry => entry.item.task === name); localStorage.setItem(`ta3-tick-${id}:uid_account-a`, JSON.stringify({ itemId: entry.item.id, dayId: entry.sourceDayId, title: name, at: 1, ...extra })); } }, list);

test('faster tick, storage full: a tick that cannot be noted on this device is not shown as done, and the refusal is said', async ({ page }) => {
  const service = await openApp(page), row = page.locator(OPEN).filter({ hasText: 'Call Mama' }); service.delay(700);
  await page.evaluate(() => { for (let size = 1 << 22, n = 0; size; ) try { localStorage.setItem(`full-${n++}`, 'x'.repeat(size)); } catch { size >>= 1; } });
  await page.evaluate(() => __fbTest.remoteWrite('rooms/uid_account-a/taskCompletionResolutions', null)); // the server is asked again, so the press waits
  await tick(page, 'Call Mama').click(); await expect(row).toContainText('Saving…'); await expect(page.locator(DONE)).toHaveCount(0);
  await expect(page.locator('.pc-completion-toast')).toContainText('Not saved. This device could not use its storage.', { timeout: 15_000 }); await expect(page.locator(DONE)).toHaveCount(0); expect(await records(page)).toBeNull();
  await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('full-')).forEach(key => localStorage.removeItem(key)));
  await tick(page, 'Call Mama').click(); await expect(page.locator(DONE)).toHaveCount(1); await expect.poll(() => states(page), { timeout: 15_000 }).toEqual(['completed']);
});

test('faster tick: "saved" for the second task does not hide that the first was refused', async ({ page }) => {
  const service = await openApp(page), message = page.locator('.pc-completion-toast'); service.delay(300); service.mode('refuse-once');
  await pressed(page, 'Complete today: Call Mama', DONE, 'Call Mama'); await pressed(page, 'Complete today: Buy groceries', DONE, 'Buy groceries');
  await expect(message).toContainText('Completion saved', { timeout: 15_000 }); await expect(message).toContainText('Call Mama: Not saved.'); await expect(tick(page, 'Call Mama')).toBeEnabled(); expect(await states(page)).toEqual(['completed']);
  await expect(message.filter({ hasText: 'Call Mama' })).toHaveCount(0, { timeout: 15_000 }); expect(await notes(page)).toBe(0);
});

test('closed too early: OK closes what it names, and a loss that was not told yet is told after it', async ({ page }) => {
  await openApp(page); const message = page.locator('.pc-completion-toast'); await leave(page, [['Call Mama', 'a'], ['Buy groceries', 'b']]);
  const other = await page.context().newPage(); await other.goto(new URL('/manifest.json', appUrl).href); await other.evaluate(() => { navigator.locks.request('ta3-tick-b:uid_account-a', () => new Promise(() => {})); });
  await again(page); await expect(message).toContainText('Not saved before the app closed: Call Mama. Tick it again.', { timeout: 30_000 });
  await other.close(); await message.getByRole('button', { name: 'OK' }).click(); await expect(message).toContainText('Not saved before the app closed: Buy groceries. Tick it again.', { timeout: 15_000 });
});

test('closed too early: every one of eight tasks is named, also at 320px with 200% text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 }); await openApp(page); const names = await page.evaluate(() => PlanAuthority.rawStaleUnfinished().items.filter(entry => !entry.item.done).map(entry => entry.item.task)); expect(names).toHaveLength(8);
  await leave(page, names.map((name, n) => [name, n])); await again(page); await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  const message = page.locator('.pc-completion-toast'); await expect(message).toContainText('Not saved before the app closed', { timeout: 30_000 }); for (const name of names) await expect(message).toContainText(name);
  await message.getByRole('button', { name: 'OK' }).click({ timeout: 3000 }); await expect(message).toHaveCount(0);
});

test('closed too early, and the server cannot be asked: the app says it does not know yet; the answer "it is saved" takes that back', async ({ page }) => {
  test.setTimeout(90_000); const service = await openApp(page), message = page.locator('.pc-completion-toast'); await tick(page, 'Call Mama').click(); await expect.poll(() => states(page)).toEqual(['completed']); await expect(undoOf(page, 'Call Mama')).toBeEnabled();
  await leave(page, [['Call Mama']]); service.mode('offline'); await again(page);
  await expect(message).toContainText('Not known yet if this change was saved: Call Mama.', { timeout: 40_000 }); await expect(message).not.toContainText('Tick it again'); await page.waitForTimeout(4000); expect(await notes(page)).toBe(1);
  service.mode('normal'); await page.evaluate(() => dispatchEvent(new Event('online'))); await expect(message).toHaveCount(0, { timeout: 30_000 }); await expect.poll(() => notes(page), { timeout: 10_000 }).toBe(0);
});

test('closed too early: of two open windows only one tells it', async ({ page }) => {
  await openApp(page); await leave(page, [['Call Mama']]); const second = await page.context().newPage(), told = new Set();
  await Promise.all([again(page), (async () => { await page.waitForFunction(() => !!localStorage.getItem('__again')).catch(() => {}); await openApp(second, { ready: false }); })()]);
  for (let n = 0; n < 60; n++) { for (const window of [page, second]) if (await window.locator('.pc-completion-toast').count()) told.add(window); await page.waitForTimeout(200); }
  expect(told.size).toBe(1); expect(await notes(page)).toBe(0); await endServer(second);
});

test('faster Undo in the list "Completed": it shows at the press there too', async ({ page }) => {
  const service = await openApp(page); await tick(page, 'Call Mama').click(); await expect(undoOf(page, 'Call Mama')).toBeEnabled();
  await page.locator('#household-secondary > summary').click(); const list = page.locator('#unfinished-recovery-section'); await list.getByRole('button', { name: /^Completed/ }).click();
  const row = list.locator('.pc-completed-row').filter({ hasText: 'Call Mama' }); service.delay(1500); await row.getByRole('button', { name: /^Undo/ }).click();
  await expect(row).toContainText('Undone', { timeout: 500 }); await expect(row.locator('.pc-completed-mark')).toHaveText(''); expect(await states(page)).toEqual(['completed']); await expect(page.locator(OPEN).filter({ hasText: 'Call Mama' })).toBeVisible();
  await expect.poll(() => states(page), { timeout: 15_000 }).toEqual(['open']);
});
