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

// A status check can still be on its way when the last assertion is done.
test.afterEach(async ({ context }) => { for (const tab of context.pages()) await tab.unrouteAll({ behavior: 'ignoreErrors' }); });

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

async function openApp(page, { time = '08:00', today = [], yesterday = YESTERDAYS, older = OLD, remembered = false, ready = true } = {}) {
  const day = items => ({ items, createdAt: at(OLDER, '08:00'), updatedAt: at(OLDER, '08:00'), updatedBy: 'device-original', timezone: TZ });
  const room = { calendarPlanAuthority: { 'ca1-task116': { schemaVersion: 1, id: 'ca1-task116', activationDate: '2026-09-01', activatedAtMs: at('2026-09-01', '00:00'), timezone: TZ, deviceId: 'device-original' } },
    calendarPlans: { ...(older.length ? { [`cal1:${OLDER}`]: day(older) } : {}), ...(yesterday.length ? { [`cal1:${YESTERDAY}`]: day(yesterday) } : {}), ...(today.length ? { [`cal1:${TODAY}`]: day(today) } : {}) } };
  const seed = { rooms: { [ROOM]: room } };
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: firebaseStub }));
  await page.addInitScript(({ now, TZ, seed, remembered }) => {
    window.__completionSeed = seed;
    let frozen = now; const RealDate = Date;
    window.Date = class MockDate extends RealDate { constructor(...args) { super(...(args.length ? args : [frozen])); } static now() { return frozen; } };
    window.__setNow = value => { frozen = value; };
    localStorage.clear(); sessionStorage.clear();
    if (remembered) localStorage.setItem('ta3-auth-session-hint', '1'); // index.html ChronaStartup
    localStorage.setItem('ta3-onboarded', '1'); sessionStorage.setItem('ta3-session-started', '1');
    localStorage.setItem('ta3-tz:uid_account-a', TZ); localStorage.setItem('ta3-device-id', 'device-t116');
    localStorage.setItem('ta3-settings:uid_account-a', JSON.stringify({ timezone: TZ, hardMode: true, intervalMin: 30, targetRate: 250, deepGoal: 20, exitDelay: 10, presets: [], activityColors: {}, coachTone: 'analyst', reviewHour: 22, reviewTime: '22:00', sleepTime: '23:00', wakeTime: '07:00', sleepReminderMin: 30, sleepSetupDone: true, templates: [] }));
    localStorage.setItem('ta3-entries:uid_account-a', '[]'); localStorage.setItem('ta3-plans:uid_account-a', '{}');
    localStorage.setItem('ta3-reviews', '{}'); localStorage.setItem('ta3-focus-redemptions', '[]');
  }, { now: at(TODAY, time), TZ, seed, remembered });
  const service = await backend(page);
  await page.goto(appUrl);
  await page.waitForFunction(() => globalThis.getChronaSenseRoomCode?.() === 'uid_account-a' && !!globalThis.PlanAuthority?.current() && !!globalThis.TaskCompletions);
  await expect(page.locator('#household-mine')).toBeVisible();
  if (ready && yesterday.length) await expect.poll(() => page.evaluate(() => PlanAuthority.rawStaleUnfinished().items.every(entry => TaskCompletions.view(entry)?.fresh))).toBe(true);
  return service;
}

async function backend(page) {
  let mode = 'normal';
  const domain = {
    read: async uid => { const value = completionWireValue(await page.evaluate(uid => __fbTest.get('rooms/uid_' + uid), uid)); return { value, etag: hash(value) }; },
    readResolution: (uid, key) => page.evaluate(({ uid, key }) => __fbTest.get('rooms/uid_' + uid + '/taskCompletionResolutions/' + key), { uid, key }),
    cas: async (uid, etag, next) => {
      if ((await domain.read(uid)).etag !== etag) return 'changed';
      await page.evaluate(({ uid, records }) => __fbTest.remoteWrite('rooms/uid_' + uid + '/taskCompletionResolutions', records), { uid, records: next.taskCompletionResolutions });
      return 'written';
    },
  };
  await page.route('https://asia-southeast1-offline-task018.cloudfunctions.net/chronasenseCompletionApi', async route => {
    if (mode === 'offline') { await route.abort('failed'); return; }
    const now = await page.evaluate(() => Date.now());
    const handler = createCompletionHandler({ verifyIdToken: async uid => ({ uid }), domain, now: () => now });
    const response = await handler({ method: 'POST', authorization: route.request().headers().authorization, rawBody: Buffer.from(route.request().postData() || '') });
    await route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body) });
  });
  return { mode: value => { mode = value; } };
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
  const before = await last();
  for (const name of [YESTERDAYS[0].task, 'Buy groceries']) { await tick(page, name).click(); await expect(card(page).getByRole('button', { name: `Undo completion: ${name}` })).toBeEnabled(); }
  expect(await last()).toBe(before);
  await card(page).getByRole('button', { name: `Undo completion: ${YESTERDAYS[0].task}` }).click();
  await expect(tick(page, YESTERDAYS[0].task)).toBeEnabled();
  expect(await last()).toBe(before);
});

test('yesterday: one task reads "1 task", none leaves no card, and there is no "0" before the data is there', async ({ page }) => {
  await openApp(page, { yesterday: [task('y3', 'Buy groceries')], older: [OLD[0]], today: [THREE[0]] });
  await expect(card(page).locator('.pc-yesterday-count')).toHaveText('1 task left');
  await expect(card(page).getByRole('button', { name: '1 older unfinished task' })).toBeVisible();
  expect(await page.locator('#view-today').innerText()).not.toMatch(/\b1 tasks\b/);
  await page.close();
  const none = await page.context().newPage();
  await openApp(none, { yesterday: [task('y2', 'Pay the bill', { done: true, doneAt: at(YESTERDAY, '19:00') })] });
  await expect(none.locator('#household-yesterday')).toBeHidden();
});

test('yesterday: without internet the tick says so, nothing is lost, and it can be checked again', async ({ page }) => {
  const service = await openApp(page); service.mode('offline');
  await tick(page, 'Call Mama').click();
  await expect(card(page)).toContainText('Still checking');
  await expect(page.locator('.pc-completion-toast')).toContainText('Still checking');
  expect(await stale(page, YESTERDAY)).toContain('Call Mama');
  service.mode('normal');
  await card(page).getByRole('button', { name: /Still checking/ }).click();
  await expect(card(page).getByRole('button', { name: 'Undo completion: Call Mama' })).toBeEnabled();
  expect(Object.keys(await records(page))).toHaveLength(1);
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

test('loading: the cards appear in their place, none jumps when the plan arrives; without an answer they show after 3 seconds', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.__shifts = [];
    new PerformanceObserver(list => { for (const e of list.getEntries()) if (e.sources.some(s => (s.node?.nodeType === 1 ? s.node : s.node?.parentElement)?.closest('#household-dashboard .household-column, #household-partner, #household-numbers'))) window.__shifts.push(e.value); }).observe({ type: 'layout-shift', buffered: true });
  });
  await openApp(page, { today: THREE });
  await expect(tick(page, 'Call Mama')).toBeVisible();
  expect(await page.evaluate(() => __shifts.reduce((sum, value) => sum + value, 0))).toBeLessThan(0.02);
  await page.evaluate(() => { const root = document.getElementById('household-dashboard'); root.classList.add('is-loading'); }); // as when the server never answers
  await expect(page.locator('.household-toolbar')).toBeHidden();
  await expect(page.locator('.household-toolbar')).toBeVisible({ timeout: 4500 });
  // Focus hides the page behind it; cards that showed themselves after 3 seconds stay hidden behind it as well.
  await page.locator('#desktop-layout').evaluate(e => { e.style.visibility = 'hidden'; });
  await expect(page.locator('.household-toolbar')).toBeHidden();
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
