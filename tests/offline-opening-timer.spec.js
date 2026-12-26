// TASK-121 with TASK-127: the app is opened again without a network while a timer runs, more than 2 minutes after it was closed, so the
// question "Timer was running" is on the screen; or a check-in came due offline. The buttons a person sees must do what they say.
// THESE FAIL WITHOUT TASK-127 (accounting code), on purpose: TASK-121 may go live only with it. Real clicks; no app function is called to act.
import { test, expect } from '@playwright/test';
import * as L from './offline-lab.mjs';

const MIN = 60000;
let lab, d, world;
test.describe.configure({ timeout: 240000 });
test.beforeAll(async () => { lab = await L.startLab(); });
test.afterAll(() => lab?.stop());
test.beforeEach(async () => { Object.assign(lab.state, { age: 660, change: null, fail: null, fontHangs: false }); lab.gate.set('on'); world = await lab.world({ anna: L.account('anna', 'Anna work') }); d = await L.device(lab, 'anna'); });
test.afterEach(async () => { await d?.close(); d = null; });

const button = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first();
const runs = page => page.evaluate(() => (typeof shownTimer === 'function' ? shownTimer().running : running)), question = page => page.locator('#recovery-overlay');
const start = async (page, task) => { await button(page, /^Start timer$/).click({ timeout: 5000 }); await page.locator('#hero-task-input').fill(task); await page.locator('#hero-task-input').press('Enter'); await expect.poll(() => runs(page)).toBe(true); };
const stop = async page => { await button(page, /^Stop$/).click({ timeout: 5000 }); await expect.poll(() => runs(page)).toBe(false); };
const later = async minutes => { const page = await d.context.newPage(); await page.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: 'x' })); // moves the clock of every page of this device
  await page.goto(new URL('/blank', lab.url).href); await page.evaluate(ms => localStorage.setItem('__off', String((Number(localStorage.getItem('__off')) || 0) + ms)), minutes * MIN); await page.close(); };
/** The app notes every 15 s that it is open; after a jump of the clock the test waits for the next note, as in real time. */
const noted = page => page.waitForFunction(() => Object.keys(localStorage).some(key => key.includes('ta3-heartbeat-ts') && Date.now() - Number(localStorage.getItem(key)) < 20000), null, { timeout: 25000 });
/** Session A is started online and the app files are stored. */
async function begin() { const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); expect(await L.stored(page)).toBe(true); await start(page, 'Session A'); await L.settle(page); return page; }
/** Online again: everything arrives. Returns [name, minutes] of the new entries, oldest first. */
async function back(count) { await d.net('on'); const { page } = await d.open(); await L.usable(page, 12 + count); await L.settle(page);
  expect(await page.evaluate(() => [accountingCoordinator().snapshot().queue.length, accountingReviewItems().length])).toEqual([0, 0]); expect(d.errors).toEqual([]);
  const saved = Object.values(await world.read(`rooms/${L.room('anna')}/entries`)).filter(entry => /^Session/.test(entry.activity)).sort((a, b) => a.tsStart - b.tsStart);
  return saved.map(entry => [entry.activity, Math.round((entry.ts - entry.tsStart) / MIN)]); }

for (const yes of [true, false]) test(`closed for 5 minutes with a running timer, opened offline, "${yes ? 'Yes' : 'No'}": the question closes, and Stop and Start work`, async () => {
  const first = await begin(); await later(10); await noted(first); await L.sleep(1500); await first.close(); await d.net('offline'); await later(5);
  const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); await expect(question(page)).toBeVisible();
  await page.locator(`[onclick="handleRecovery(${yes})"]`).click(); await expect(question(page)).toBeHidden();
  if (yes) await expect.poll(() => runs(page)).toBe(false); else { expect(await runs(page)).toBe(true); await stop(page); }
  await start(page, 'Session B'); await later(7); await stop(page); await L.settle(page, true); await L.sleep(1500); await page.close();
  const saved = await back(2); expect(saved.map(entry => entry[0])).toEqual(['Session A', 'Session B']); expect(saved[1][1]).toBe(7);
  expect(saved[0][1]).toBeGreaterThanOrEqual(yes ? 10 : 15); expect(saved[0][1]).toBeLessThanOrEqual(yes ? 11 : 16);
});

test('a check-in comes due offline, and the app is closed and opened again offline: Stop and Start work', async () => {
  const first = await begin(); await d.net('offline'); await later(31); await noted(first); await L.sleep(1500); await first.close();
  const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); await L.sleep(2500);
  await expect(question(page)).toBeHidden(); await stop(page); // the page was open until a moment ago: nothing to ask
  await start(page, 'Session B'); await later(7); await stop(page); await L.settle(page, true); await L.sleep(1500); await page.close();
  const saved = await back(2); expect(saved).toEqual([['Session A', expect.any(Number)], ['Session B', 7]]); expect([31, 32]).toContain(saved[0][1]);
});

test('the off switch is released while presses wait on the device: the stored files go, everything is sent, and work goes on', async () => {
  const first = await begin(); await d.net('offline'); await later(31); await noted(first); await L.sleep(1500); await stop(first); await start(first, 'Session B'); await L.settle(first, true); await L.sleep(1500); await first.close();
  await later(1); await d.net('on'); const { page, first: opened } = await L.newWorker(d, (file, text) => file === 'sw.js' ? text.replace('const OFFLINE_OPENING = true;', 'const OFFLINE_OPENING = false;') : text);
  expect(opened.error).toBeNull(); await L.usable(page); await expect.poll(() => L.sets(page).then(found => found.names)).toEqual([]);
  await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); await L.settle(page); await later(6); await stop(page); await L.settle(page); await page.close();
  const saved = await back(2); expect(saved).toEqual([['Session A', expect.any(Number)], ['Session B', 7]]); expect([31, 32]).toContain(saved[0][1]);
});
