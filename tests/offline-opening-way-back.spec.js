// The way back from TASK-121 when TASK-124 is live (docs/RELEASE_WAY_BACK_WITH_SHARING_OFF.md): the time release (TASK-120/127/128) and TASK-124 with the switched-off sw.js. The device has run the
// release with the offline opening for real: its files are stored and presses made without a network wait on it. This build must delete the stored files, open with
// its own files, send every press with its own time, take new ones, and let the release come back.
// A real browser with the real sw.js of both builds; real clicks; no app function is called to act.
import { test, expect } from '@playwright/test';
import * as L from './offline-lab.mjs';

const RELEASE = '0a06090124b0046744a189c5e74e8c8612eb3032'; // the app files of branch release-integrated-rest
const TIME_BACK = '08abd2d7fa40cee25be5922132dc961c92084b9b'; // branch way-back-task-128: the way back from the time release itself; made without TASK-124
const MIN = 60000;
let lab, d, world, pressed;
test.use({ serviceWorkers: 'allow' });
test.describe.configure({ timeout: 300000 });
test.beforeAll(async () => { lab = await L.startLab(); });
test.afterAll(() => lab?.stop());
test.beforeEach(async () => { Object.assign(lab.state, { build: RELEASE, age: 660, change: null, fail: null, fontHangs: false }); lab.gate.set('on'); pressed = []; world = await lab.world({ anna: L.account('anna', 'Anna work') }); d = await L.device(lab, 'anna'); });
test.afterEach(async () => { await d?.close(); d = null; });

const button = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first();
const runs = page => page.evaluate(() => { const view = (typeof ordinaryProvisionalState === 'function' && ordinaryProvisionalState()) || accountingWaitingBefore(); return view ? view.frame.running : running; });
const now = page => page.evaluate(() => Date.now());
const start = async (page, task) => { await button(page, /^Start timer$/).click({ timeout: 8000 }); await page.locator('#hero-task-input').fill(task); const at = await L.pressTime(page, 'keydown', () => page.locator('#hero-task-input').press('Enter')); await expect.poll(() => runs(page)).toBe(true); pressed.push([task, at]); };
/** Closed for more than two minutes, also because the PC is slow: the app asks first whether the timer went on. */
const wentOn = async page => { const no = page.getByRole('button', { name: /No, it was accidental/ }); if (await no.isVisible()) await no.click({ timeout: 8000 }); };
const stop = async page => { await wentOn(page); const at = await L.pressTime(page, 'click', () => button(page, /^Stop$/).click({ timeout: 8000 })); await expect.poll(() => runs(page)).toBe(false); pressed.at(-1).push(at); };
const later = async minutes => { const page = await d.context.newPage(); await page.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: 'x' })); // moves the clock of every page of this device
  await page.goto(new URL('/blank', lab.url).href); await page.evaluate(ms => localStorage.setItem('__off', String((Number(localStorage.getItem('__off')) || 0) + ms)), minutes * MIN); const off = await page.evaluate(() => localStorage.getItem('__off')); await page.close(); await L.clockHeard(d, off); };
const noted = page => page.waitForFunction(() => Object.keys(localStorage).some(key => key.includes('ta3-heartbeat-ts') && Date.now() - Number(localStorage.getItem(key)) < 20000), null, { timeout: 25000 });
const waits = page => page.evaluate(() => { const c = accountingCoordinator(); return [...c.snapshot().queue.map(item => item.action || item.command?.action || item.kind), ...c.captures(roomCode).map(item => item.action)]; });
const isRelease = page => page.evaluate(() => /20261228-integrated-rest/.test(document.querySelector('meta[name="pdb-release"]').content));
const names = page => page.evaluate(async () => (await caches.keys()).filter(name => name.startsWith('chrona-app-files-')));

/** The page and all its own files are those of this build (the time release with TASK-124): its token everywhere, nothing from a stored set. */
const isTimeRelease = async page => { const seen = await page.evaluate(() => ({ page: document.querySelector('meta[name="pdb-release"]').content, set: document.documentElement.dataset.appFiles || null,
  files: performance.getEntriesByType('resource').filter(file => file.name.startsWith(location.origin) && /\.(js|css)(\?|$)/.test(file.name)).map(file => [file.name.split('/').pop(), file.deliveryType]) }));
  expect(seen.page).toBe('20261228-integrated-way-back'); expect(seen.set).toBeNull(); expect(seen.files.length).toBeGreaterThan(60); expect(seen.files.filter(([name, from]) => name.includes('integrated-rest') || from === 'cache-storage')).toEqual([]); };

/** The device ran the release: files stored; offline a check-in came due, then Stop and the next Start. Session B runs and the app is closed. */
async function ranTheRelease() {
  const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); expect(await isRelease(page)).toBe(true); expect(await L.stored(page)).toBe(true);
  await start(page, 'Session A'); await L.settle(page); await d.net('offline'); await later(31); await noted(page); await L.sleep(2500);
  await stop(page); await later(4); await start(page, 'Session B'); await L.settle(page, true); await L.sleep(1500); expect((await waits(page)).length).toBeGreaterThan(1); await page.close();
}
/** Everything has arrived, each session once, and with the time of the press. */
async function arrived(page) {
  await L.settle(page); expect(await page.evaluate(() => [accountingHasPending(), accountingReviewItems().length])).toEqual([false, 0]);
  const saved = Object.values(await world.read(`rooms/${L.room('anna')}/entries`)).filter(entry => /^Session/.test(entry.activity)).sort((a, b) => a.tsStart - b.tsStart), ended = pressed.filter(item => item.length === 3);
  expect(saved.map(entry => entry.activity)).toEqual(ended.map(item => item[0]));
  saved.forEach((entry, i) => { expect(Math.abs(entry.tsStart - ended[i][1])).toBeLessThan(1000); expect(Math.abs(entry.ts - ended[i][2])).toBeLessThan(1000); });
}
/** The site has this build now, and the device opens it until its sw.js has taken over. */
async function goBack(had = false) { lab.state.build = null; await d.net('on'); const { page, first } = await L.newWorker(d, null, had); expect(first.error).toBeNull(); await L.usable(page); await isTimeRelease(page); return page; }

for (const opened of ['online', 'offline first, from the old files']) test(`presses wait, and the device is opened ${opened}: the stored files go, everything is sent with its own time, and work goes on`, async () => {
  await ranTheRelease();
  if (opened !== 'online') { lab.state.build = null; await later(1); const { page, error } = await d.open(); expect(error).toBeNull(); await L.usable(page); expect(await isRelease(page)).toBe(true); // still the release, from the device
    expect(await runs(page)).toBe(true); await later(6); await stop(page); await later(2); await start(page, 'Session C'); await L.settle(page, true); await L.sleep(1500); await page.close(); }
  await later(1); const page = await goBack(); await expect.poll(() => names(page)).toEqual([]); await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true);
  await L.settle(page); await later(3); await stop(page); await L.settle(page); await later(2); await start(page, 'Session D'); await later(5); await stop(page); await arrived(page);
  expect(d.errors).toEqual([]);
});

test('presses made with this build wait, and the release comes back: everything is sent, the files are stored again, and the app opens offline', async () => {
  await ranTheRelease(); await later(1); let page = await goBack(); await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); await L.settle(page);
  await d.net('offline'); await later(3); await stop(page); await later(2); await start(page, 'Session C'); await L.settle(page, true); await L.sleep(1500); await page.close();
  const closed = await d.open({ timeout: 15000 }); expect(closed.error).not.toBeNull(); await closed.page.close(); // as before TASK-121: no network, no app
  lab.state.build = RELEASE; await d.net('on'); await later(1); ({ page } = await L.newWorker(d, null, true)); // that it took over is checked below: stored again, and it opens offline
  await L.usable(page); expect(await isRelease(page)).toBe(true); await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); await L.settle(page); await later(4); await stop(page); await arrived(page);
  await page.close(); ({ page } = await d.open()); await L.usable(page); expect(await L.stored(page)).toBe(true); await page.close();
  await d.net('offline'); const again = await d.open(); expect(again.error).toBeNull(); await L.usable(again.page); expect(await isRelease(again.page)).toBe(true); expect(d.errors).toEqual([]);
});

test('a page of the release stays open while the site changes: it goes on, and its next reload is this build', async () => {
  const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); expect(await L.stored(page)).toBe(true); await start(page, 'Session A'); await L.settle(page);
  lab.state.build = null; await later(5); await stop(page); await L.settle(page); expect(await isRelease(page)).toBe(true); await later(2); await start(page, 'Session B'); await L.settle(page);
  await page.reload(); await L.usable(page); await isTimeRelease(page); await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); await later(3); await stop(page); await arrived(page); await page.close();
  const next = await goBack(true); await expect.poll(() => names(next), { timeout: 20000 }).toEqual([]); expect(d.errors).toEqual([]);
});

test('a whole day without a network after the site changed: the app opens from the old files and takes presses, and the first opening online is this build', async () => {
  await ranTheRelease(); lab.state.build = null; await later(1); let { page, error } = await d.open(); expect(error).toBeNull(); await L.usable(page); await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); await later(4); await stop(page); await L.settle(page, true); await L.sleep(1500); await page.close();
  lab.state.age = 86400; await later(24 * 60); ({ page, error } = await d.open()); expect(error).toBeNull(); await L.usable(page); expect(await isRelease(page)).toBe(true); await start(page, 'Session C'); await later(5); await stop(page); await L.settle(page, true); await L.sleep(1500); await page.close();
  page = await goBack(); await expect.poll(() => names(page)).toEqual([]); await arrived(page); await later(2); await start(page, 'Session D'); await later(5); await stop(page); await arrived(page); expect(d.errors).toEqual([]);
});

test('the time release is taken back as well, and a device skipped the step between: nothing is lost, only the stored files stay on it', async () => {
  await ranTheRelease(); await later(1); lab.state.build = TIME_BACK; await d.net('on'); const { page, first } = await L.newWorker(d, null); expect(first.error).toBeNull(); await L.usable(page); expect(await isRelease(page)).toBe(false);
  await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); await L.settle(page); await later(3); await stop(page); await arrived(page); expect((await names(page)).length).toBeGreaterThan(0); expect(d.errors).toEqual([]);
});

test('sharing OFF, pressed without a network in the release: this build saves it and sends no day, also after the next change', async () => { // TASK-124
  await world.seed('uid_anna/partnerUid', 'ben'); await world.seed('uid_ben/partnerUid', 'anna'); await world.seed(`rooms/${L.room('anna')}/settings/partnerShareDailyTasks`, true);
  const record = () => world.read('uid_anna/shared'), day = shared => !!(shared?.partnerView?.today || shared?.today?.priorities || shared?.planUpdate || /Session/.test(JSON.stringify(shared || {})));
  let { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); expect(await L.stored(page)).toBe(true); await expect.poll(async () => day(await record()), { timeout: 20000 }).toBe(true);
  await d.net('offline'); await page.evaluate(() => showView('settings')); await page.locator('#partner-share-daily-tasks').uncheck(); await L.sleep(1500); await page.close(); expect(day(await record())).toBe(true);
  page = await goBack(); await expect.poll(async () => day(await record()), { timeout: 20000 }).toBe(false);
  await start(page, 'Session A'); await L.settle(page); await later(3); await stop(page); await arrived(page); await L.sleep(2000);
  const shared = await record(); expect(day(shared)).toBe(false); expect(Object.keys(shared.partnerView)).toEqual(['soFar']);
  expect(await world.read(`rooms/${L.room('anna')}/settings/partnerShareDailyTasks`)).toBe(false); expect(d.errors).toEqual([]);
});
