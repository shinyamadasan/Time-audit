// The release with everything after the time release (TASK-121, 124, 111/114/129, 130/131, 139) on one device that comes from the time release with
// TASK-133/135, with old entries waiting for the person's decision and presses kept behind them. Real files of both builds, the real sw.js with its
// stored copy, real rules, made-up people (tests/offline-lab.mjs).
import { test, expect } from '@playwright/test';
import * as L from './offline-lab.mjs';

const BEFORE = 'f76735f4f10c5f5e6d64e41e55a7315d925843af'; // the time release with TASK-133/135, live before this one
const MIN = 60000, ROOM = L.room('anna'), OLD = JSON.stringify([{ id: 987, activity: 'OLD', energy: 'deep', date: '2026-01-01', tsStart: 1, ts: 2 }]);
let lab, d, world, pressed;
test.describe.configure({ timeout: 240000 });
test.beforeAll(async () => { lab = await L.startLab(); });
test.afterAll(() => lab?.stop());
test.beforeEach(async () => { Object.assign(lab.state, { build: BEFORE, age: 660, change: null, fail: null, fontHangs: false }); lab.gate.set('on'); pressed = [];
  const anna = L.account('anna', 'Anna work');
  world = await lab.world({ anna: { ...anna, settings: { ...anna.settings, partnerShareDailyTasks: false, _savedAt: Date.now() - 86400000 } }, ben: L.account('ben', 'Ben work', 5) });
  d = await L.device(lab, 'anna'); });
test.afterEach(async () => { await d?.close(); d = null; });

const button = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first();
const runs = page => page.evaluate(() => shownTimer().running);
const now = page => page.evaluate(() => Date.now());
const start = async (page, task) => { await button(page, /^Start timer$/).click({ timeout: 8000 }); await page.locator('#hero-task-input').fill(task); const at = await L.pressTime(page, 'keydown', () => page.locator('#hero-task-input').press('Enter')); await expect.poll(() => runs(page)).toBe(true); pressed.push([task, at]); };
const stop = async page => { const at = await L.pressTime(page, 'click', () => button(page, /^Stop$/).click({ timeout: 8000 })); await expect.poll(() => runs(page)).toBe(false); pressed.at(-1).push(at); };
const later = async minutes => { const page = await d.context.newPage(); await page.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: 'x' })); // moves the clock of every page of this device
  await page.goto(new URL('/blank', lab.url).href); await page.evaluate(ms => localStorage.setItem('__off', String((Number(localStorage.getItem('__off')) || 0) + ms)), minutes * MIN); const off = await page.evaluate(() => localStorage.getItem('__off')); await page.close(); await L.clockHeard(d, off); };
const kept = page => L.settle(page, true).then(() => L.sleep(1500)); // what was pressed is on this device
const oldEntries = page => page.evaluate(async source => { const c = accountingCoordinator(); c.capture({ name: 'legacy-accounting-caches', attribution: 'unproven', source: { 'ta3-entries': source } }); await c.drain(); }, OLD);
const waiting = page => page.evaluate(() => accountingCoordinator().snapshot().queue.filter(op => op.input.name === 'legacy-accounting-caches').map(op => op.input.source['ta3-entries']));
// The card is drawn again when news arrives, and the first of the two presses is then forgotten (as in every release so far): a person presses again.
const decide = async page => { const card = page.locator('#time-ack-status'), first = card.getByRole('button', { name: 'Keep server version' }), second = card.getByRole('button', { name: 'Confirm keep server' });
  for (let round = 1; ; round++) { await first.click({ timeout: 15000 }); try { await second.click({ timeout: 3000 }); return; } catch (error) { if (round === 4) throw error; } } };
const token = page => page.evaluate(() => document.querySelector('meta[name="pdb-release"]').content);
const sessions = async () => Object.values(await world.read(`rooms/${ROOM}/entries`)).filter(entry => /^Session/.test(entry.activity)).sort((a, b) => a.tsStart - b.tsStart);
async function arrived(page) {
  await expect.poll(async () => (await sessions()).length, { timeout: 25000 }).toBe(pressed.filter(item => item.length === 3).length);
  await L.settle(page); expect(await page.evaluate(() => [accountingHasPending(), accountingReviewItems().length])).toEqual([false, 0]);
  const saved = await sessions(), ended = pressed.filter(item => item.length === 3); expect(saved.map(entry => entry.activity)).toEqual(ended.map(item => item[0]));
  saved.forEach((entry, i) => { expect(Math.abs(entry.tsStart - ended[i][1])).toBeLessThan(1000); expect(Math.abs(entry.ts - ended[i][2])).toBeLessThan(1000); });
}
/** Anna shares nothing: Ben's copy never holds a day. */
const noDay = async () => { const shared = await world.read('uid_anna/shared'); expect(!!(shared?.partnerView?.today || shared?.today?.priorities)).toBe(false); expect(JSON.stringify(shared || {})).not.toMatch(/Session|Anna work/); };

test('from the release before, with a Stop and a Start kept behind old entries: opened offline from the stored copy, decided later, every time is right and no day is sent', async () => {
  let { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); const before = await token(page);
  await start(page, 'Session A'); await L.settle(page); await later(8); await oldEntries(page); await later(2); await stop(page); await later(2); await start(page, 'Session B'); await kept(page); await page.close();

  lab.state.build = null; await world.seed('uid_anna/partnerUid', 'ben'); await world.seed('uid_ben/partnerUid', 'anna'); await later(1);
  ({ page, error } = await d.open()); expect(error).toBeNull(); await L.usable(page); expect(await token(page)).not.toBe(before);
  await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); expect(await waiting(page)).toEqual([OLD]); expect(await sessions()).toEqual([]);
  await expect(page.locator('#ordinary-provisional')).toContainText('waiting for your choice about older time');
  expect(await L.stored(page)).toBe(true); await expect.poll(async () => !!(await world.read('uid_anna/shared'))?.publisher, { timeout: 20000 }).toBe(true); await noDay(); await page.close();

  await d.net('offline'); await later(1); ({ page, error } = await d.open()); expect(error).toBeNull(); await L.usable(page);
  expect(await page.evaluate(() => document.documentElement.dataset.appFiles)).toBe('stored'); await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true);
  await later(3); await stop(page); await later(2); await start(page, 'Session C'); await kept(page); expect(await waiting(page)).toEqual([OLD]); await page.close();

  await d.net('on'); await later(5); ({ page, error } = await d.open()); expect(error).toBeNull(); await L.usable(page); await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true);
  await page.getByRole('button', { name: /No, it was accidental/ }).click(); await kept(page); expect(await runs(page)).toBe(true); // closed for 5 minutes: the ordinary question comes first
  expect(await sessions()).toEqual([]); await noDay(); await decide(page); await later(4); await expect.poll(async () => (await sessions()).length, { timeout: 25000 }).toBe(2);
  await stop(page); await arrived(page); await page.evaluate(() => publishSharedAccountability()); await L.sleep(1500); await noDay(); expect(await waiting(page)).toEqual([]); expect(d.errors).toEqual([]);
});

test('another device goes on and checks in while a Stop of its session is kept behind old entries here: the session ends at that Stop, and this device is not stuck', async () => {
  lab.state.build = null; let { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); expect(await L.stored(page)).toBe(true);
  const pc = await L.device(lab, 'anna'); try {
    const other = (await pc.open({ count: 12 })).page; await start(other, 'Session A'); await L.settle(other); pressed.at(-1).pc = true;
    await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); await oldEntries(page); await L.settle(page, true);
    const at = await L.pressTime(page, 'click', () => button(page, /^Stop$/).click({ timeout: 8000 }));
    await expect.poll(() => page.evaluate(() => [...accountingCoordinator().snapshot().queue, ...accountingCoordinator().captures(roomCode).map(item => item.captured)].some(op => op.input.remoteStop))).toBe(true);
    await kept(page); await other.evaluate(() => { doPing(); }); await L.settle(other); await L.sleep(2000); await page.close();
    ({ page, error } = await d.open()); expect(error).toBeNull(); await L.usable(page); expect(await waiting(page)).toEqual([OLD]);
    await decide(page); await L.settle(page); expect(await page.evaluate(() => accountingReviewItems().length)).toBe(0);
    await expect.poll(() => world.read(`rooms/${ROOM}/timer/running`), { timeout: 20000 }).toBe(false);
    for (const entry of await sessions()) expect(entry.ts).toBeLessThan(at + 2000);
    pressed = []; await later(2); await start(page, 'Session D'); await later(5); await stop(page); await L.settle(page);
    const last = (await sessions()).at(-1); expect(last.activity).toBe('Session D'); expect(Math.abs(last.ts - last.tsStart - 5 * MIN)).toBeLessThan(3000); expect(await page.evaluate(() => accountingHasPending())).toBe(false); expect(d.errors).toEqual([]);
  } finally { await pc.close(); }
});
