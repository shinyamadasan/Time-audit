// TASK-124, review M1: nothing that OFF hides goes out before this device has heard the server's choice, for this account, in this sign-in.
// Another device turned sharing OFF; this one still holds the old ON. The order is forced: startSync() is held after the sign-in was answered,
// so whatever the start itself sends is in the record and stays there. Real files, real rules, made-up people (tests/offline-lab.mjs).
import { test, expect } from '@playwright/test';
import * as L from './offline-lab.mjs';

const SECRET = 'Secret walk';
const BUILD = process.env.SHARING_START_BUILD || null; // another commit, to show what an older version does
let lab, d, world;
test.describe.configure({ timeout: 240000 });
test.beforeAll(async () => { lab = await L.startLab(); });
test.afterAll(() => lab?.stop());
test.afterEach(async () => { await d?.close(); d = null; });

/** __fill(): from now on this device is full. As in a browser, nothing that needs more room can be kept. */
const FULL = () => { if (location.protocol !== 'http:') return; const real = Storage.prototype.setItem;
  globalThis.__fill = () => { Storage.prototype.setItem = function (key, value) { const had = this.getItem(key); if (had === null || String(value).length > had.length) throw new DOMException('full', 'QuotaExceededError'); real.call(this, key, value); }; }; };
const swap = (text, from, to) => { if (text.split(from).length !== 2) throw Error(`not once in storage.js: ${from}`); return text.replace(from, () => to); };
/** With `__hold` in the page: the sign-in is answered only when every module is there, and startSync() waits until __go(). */
const HOLD = (file, text) => file !== 'storage.js' ? text : swap(swap(text,
  'onAuthStateChanged(user => {', 'onAuthStateChanged(async user => { while (globalThis.__hold && !(globalThis.SharedAccountabilityModel && globalThis.PartnerViewModel && globalThis.PlanAuthority)) await new Promise(go => setTimeout(go, 10));'),
  'function startSync() {', 'function startSync() { if (globalThis.__hold) { globalThis.__go = () => { globalThis.__hold = false; globalThis.__go = null; startSync(); }; return; }');
const person = (uid, sharing) => { const a = L.account(uid, `${uid} work`, uid === 'anna' ? 12 : 5), ts = Date.now() - 60000, at = Date.now() - 3600000;
  a.settings = { ...a.settings, partnerShareDailyTasks: sharing, _savedAt: at };
  a.entries[`e_${ts}`] = { ...Object.values(a.entries)[0], id: ts, activity: SECRET, date: new Date(ts - 7 * 3600000).toISOString().slice(0, 10), tsStart: ts - 60000, ts, updatedAt: ts, blockIntervalMin: 1 };
  /* The list of today is what the partner gets (TASK-160), so the day in these tests is a task. */
  const key = new Date(Date.now() - 7 * 3600000).toISOString().slice(0, 10), day = Date.parse(`${key}T00:00:00-07:00`), since = day - 20 * 86400000;
  a.calendarPlanAuthority = { [`ca1-${uid}`]: { schemaVersion: 1, id: `ca1-${uid}`, activationDate: new Date(since - 7 * 3600000).toISOString().slice(0, 10), activatedAtMs: since + 3600000, timezone: 'America/Phoenix', deviceId: 'other' } };
  a.calendarPlans = { [`cal1:${key}`]: { createdAt: day, updatedAt: day, timezone: 'America/Phoenix', items: [{ id: 'w1', task: SECRET, kind: 'task', when: '', done: false, doneAt: null, updatedAt: day, updatedBy: 'other' }] } };
  return a; };
const record = (uid = 'anna') => world.read(`uid_${uid}/shared`);
const holdsDay = shared => !!(shared?.partnerView?.today || shared?.today?.priorities || shared?.planUpdate || JSON.stringify(shared || {}).includes(SECRET));
const becomes = (day, uid) => expect.poll(async () => { const shared = await record(uid); return !!shared?.publisher && holdsDay(shared) === day; }, { timeout: 30000 }).toBe(true);
async function begin(sharing = true) {
  Object.assign(lab.state, { build: BUILD, age: 660, change: HOLD, fail: null, fontHangs: false }); lab.gate.set('on');
  world = await lab.world({ anna: person('anna', sharing), ben: person('ben', true) });
  await world.seed('uid_anna/partnerUid', 'ben'); await world.seed('uid_ben/partnerUid', 'anna');
  d = await L.device(lab, 'anna'); await d.context.addInitScript(FULL); await becomes(sharing);
}
/** Another device, with this version: OFF is on the server, and the record holds no day. */
async function offElsewhere(uid = 'anna') {
  const path = `rooms/uid_${uid}/settings`, at = Date.now(), { schemaVersion, publisher, today } = await record(uid);
  await world.seed(path, { ...(await world.read(path)), partnerShareDailyTasks: false, _partnerShareChoice: { at, on: false }, _savedAt: at, _savedId: 'other' });
  await world.seed(`uid_${uid}/shared`, { schemaVersion, publisher, today: { dateKey: today.dateKey } });
}
/** Reads the record all the time. `days`: how often it held something of the day. */
function watch(uid = 'anna') { const seen = { reads: 0, days: 0, clean: 0 }; let on = true;
  const done = (async () => { while (on) { const shared = await record(uid); seen.reads++; if (shared) seen[holdsDay(shared) ? 'days' : 'clean']++; await L.sleep(15); } })();
  return { seen, stop: async () => { on = false; await done; return seen; } }; }
/** Opens the app with startSync() held. `noCopy`: the plain copy of the entries is missing, so the restore finds a difference and publishes. `full`: nothing can be saved. */
async function openHeld({ noCopy = false, full = false, count = 13 } = {}) {
  const page = await d.page();
  await page.addInitScript(({ noCopy, full }) => { if (location.protocol !== 'http:') return; globalThis.__hold = true;
    if (noCopy) for (const key of Object.keys(localStorage)) if (key.startsWith('ta3-entries')) localStorage.removeItem(key);
    if (full) globalThis.__fill(); }, { noCopy, full });
  await page.goto(lab.url); await L.usable(page, count); await page.waitForFunction(() => !!globalThis.__go); await L.sleep(1000);
  return page;
}
const go = page => page.evaluate(() => __go());
const localOn = page => page.evaluate(() => [settings.partnerShareDailyTasks, _planningSync]);
/** The start sent nothing of the day while it could not know; after the sync the server's OFF holds here and there. */
async function staysOff(page, eye, uid = 'anna') {
  await go(page); await expect.poll(() => page.evaluate(() => settings.partnerShareDailyTasks), { timeout: 30000 }).toBe(false);
  await L.sleep(2500); expect((await eye.stop()).days, 'reads with the day in the record').toBe(0); expect(eye.seen.reads).toBeGreaterThan(20);
  expect(holdsDay(await record(uid))).toBe(false); expect(await world.read(`rooms/uid_${uid}/settings/partnerShareDailyTasks`)).toBe(false);
}

test('opened again with the plain copy of the entries missing: the old ON sends no day', async () => {
  await begin(); await offElsewhere(); const eye = watch(), page = await openHeld({ noCopy: true });
  expect(await localOn(page)).toEqual([true, null]); // the old choice, and no sync yet: the state in which it was sent
  await staysOff(page, eye);
});

test('a full device: saving failed, OFF elsewhere, opened again and reloaded while nothing can be saved', async () => {
  await begin(); let page = (await d.open({ count: 13 })).page; await L.settle(page);
  await page.evaluate(() => { __fill(); for (const key of Object.keys(localStorage)) if (key.startsWith('ta3-entries')) localStorage.removeItem(key); });
  await page.close(); await offElsewhere(); const eye = watch(); page = await openHeld({ full: true }); expect(await localOn(page)).toEqual([true, null]);
  await page.reload(); await L.usable(page, 13); await page.waitForFunction(() => !!globalThis.__go); await L.sleep(1000); expect(await localOn(page)).toEqual([true, null]);
  await staysOff(page, eye);
});

test('OFF pressed on a full device and reloaded at once: the old ON in its storage sends no day', async () => {
  await begin(); const { page } = await d.open({ count: 13 }); await L.settle(page);
  await page.evaluate(() => { __fill(); showView('settings'); });
  await page.locator('#partner-share-daily-tasks').uncheck(); await becomes(false); await expect.poll(() => world.read('rooms/uid_anna/settings/partnerShareDailyTasks')).toBe(false);
  await page.close(); const eye = watch(), again = await openHeld({ noCopy: true, full: true }); expect(await localOn(again)).toEqual([true, null]);
  await staysOff(again, eye);
});

test('another account signs in on the same page: its old ON sends no day, and what was heard for the account before does not count', async () => {
  await begin(false); const { page } = await d.open({ count: 13 }); await L.settle(page);
  const as = async (uid, count) => { await page.evaluate(() => firebase.auth().signOut()); await L.sleep(500); await L.signIn(page, uid); await L.usable(page, count); };
  await as('ben', 6); await becomes(true, 'ben'); await L.settle(page); await as('anna', 13); await L.settle(page); await offElsewhere('ben');
  await page.evaluate(() => { globalThis.__hold = true; localStorage.removeItem('ta3-entries:uid_ben'); });
  const eye = watch('ben'); await as('ben', 6); await page.waitForFunction(() => !!globalThis.__go); await L.sleep(1000);
  expect(await localOn(page)).toEqual([true, null]); await staysOff(page, eye, 'ben');
  expect(holdsDay(await record('anna'))).toBe(false);
});

test('a partner is connected before the choice was heard: nothing of the day goes to the new partner', async () => {
  await begin(); await offElsewhere(); const eye = watch(), page = await openHeld();
  await page.evaluate(() => { localStorage.setItem('ta3-partner-uid', 'cora'); publishSharedAccountability(); publishPublicStats(); localStorage.setItem('ta3-partner-uid', 'ben'); }); // what accepting an invitation does
  await L.sleep(1000); await staysOff(page, eye);
});

test('opened from the stored copy without a network, then online: no day before the choice was heard', async () => {
  await begin(); const { page: first } = await d.open({ count: 13 }); expect(await L.stored(first)).toBe(true); await first.close(); await offElsewhere();
  await d.net('offline'); const page = await openHeld({ noCopy: true }); expect(await page.evaluate(() => document.documentElement.dataset.appFiles)).toBe('stored');
  const eye = watch(); await go(page); await L.sleep(1500); // the sync runs, but no server answers
  await page.evaluate(() => { publishPublicStats(); }); await d.net('on'); await page.evaluate(() => fbDb.goOnline?.());
  await expect.poll(() => page.evaluate(() => settings.partnerShareDailyTasks), { timeout: 60000 }).toBe(false);
  await L.sleep(2500); expect((await eye.stop()).days).toBe(0); expect(holdsDay(await record())).toBe(false);
});

test('back online with a changed day template still waiting: the answer to it is this device’s own, not the server’s', async () => {
  await begin(); const { page } = await d.open({ count: 13 }); await L.settle(page); await L.sleep(1500);
  await d.net('offline'); await page.waitForFunction(() => !_planningSync.heard.has('live'), null, { timeout: 90000 });
  await page.evaluate(() => { settings.templates = [{ id: 't1', activity: 'Lunch', startTime: '12:00', endTime: '13:00', energy: 'recovery' }]; templatesChanged(); persist(); syncTemplates();
    const at = Date.now() - 30000; entries.unshift({ ...entries[0], id: at, ts: at, tsStart: at - 600000, activity: 'Secret walk home' }); PlanAuthority.addItem({ destination: PlanAuthority.current(), item: createPlanItem('Secret walk home', '', 'task') }); // so that there is something new to send
    // the order: the server's settings come a little later than the own answer
    globalThis.__early = []; const real = publishSharedAccountability; publishSharedAccountability = function () { const before = _lastSharedPayloadSignature, on = settings.partnerShareDailyTasks; real(); if (on === true && before !== _lastSharedPayloadSignature) __early.push(on); }; });
  await offElsewhere(); const eye = watch(); await d.net('on');
  await expect.poll(() => page.evaluate(() => settings.partnerShareDailyTasks), { timeout: 60000 }).toBe(false);
  await L.sleep(2500); expect(await page.evaluate(() => __early), 'sent as ON before the server was heard').toEqual([]); expect((await eye.stop()).days).toBe(0);
});

test('with ON the day stays shared through every start: never a record without it, and it is written again after the sync', async () => {
  await begin(); const eye = watch(), page = await openHeld({ noCopy: true }); const before = (await record()).publisher.updatedAt;
  await go(page); await expect.poll(async () => (await record()).publisher.updatedAt, { timeout: 30000 }).toBeGreaterThan(before);
  await L.sleep(2500); const seen = await eye.stop(); expect(seen.clean, 'reads without the day').toBe(0); expect(seen.days).toBeGreaterThan(20);
  expect(await world.read('rooms/uid_anna/settings/partnerShareDailyTasks')).toBe(true);
  await page.evaluate(() => { PlanAuthority.addItem({ destination: PlanAuthority.current(), item: createPlanItem('Secret walk home', '', 'task') }); publishSharedAccountability(); });
  await expect.poll(async () => JSON.stringify(await record()).includes('Secret walk home')).toBe(true); // and goes on being shared
});
