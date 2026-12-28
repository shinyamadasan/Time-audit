// The way back from the integrated release (docs/RELEASE_WAY_BACK_INTEGRATED_REST.md), and forward again, on one device that used all of it: sharing OFF, a
// moved task, two deadlines, a weekly text, the stored offline copy, and a Stop and a Start kept behind old entries that wait for the person's decision.
// Real files of both builds, the real sw.js, real rules, the real reader of the server, made-up people (tests/offline-lab.mjs).
import { test, expect } from '@playwright/test';
import { createPlanRead } from '../functions/src/plan-read.js';
import * as L from './offline-lab.mjs';

const RELEASE = '0a06090124b0046744a189c5e74e8c8612eb3032'; // the app files of branch release-integrated-rest
const TZ = 'America/Phoenix', LATE = 'Late secret walk', ROOM = L.room('anna'), DAY = 86400000, MIN = 60000, OLD = JSON.stringify([{ id: 987, activity: 'OLD', energy: 'deep', date: '2026-01-01', tsStart: 1, ts: 2 }]);
const date = days => new Date(Date.now() - 7 * 3600000 + days * DAY).toISOString().slice(0, 10), ms = (day, hhmm) => Date.parse(`${day}T${hhmm}:00-07:00`);
let lab, d, world, pressed;
test.describe.configure({ timeout: 300000 });
test.beforeAll(async () => { lab = await L.startLab(); });
test.afterAll(() => lab?.stop());
test.afterEach(async () => { await d?.close(); d = null; });

const task = (id, name, extra = {}) => ({ id, task: name, kind: 'task', when: '', done: false, doneAt: null, updatedAt: Date.now() - 3 * DAY, updatedBy: 'other', ...extra });
function anna() {
  const a = L.account('anna', 'Anna work'), since = date(-20);
  const day = (key, items) => [`cal1:${key}`, { createdAt: ms(key, '00:10'), updatedAt: ms(key, '00:10'), timezone: TZ, items }];
  return { ...a, settings: { ...a.settings, partnerShareDailyTasks: false, _savedAt: Date.now() - DAY },
    calendarPlanAuthority: { 'ca1-anna': { schemaVersion: 1, id: 'ca1-anna', activationDate: since, activatedAtMs: ms(since, '01:00'), timezone: TZ, deviceId: 'other' } },
    calendarPlans: Object.fromEntries([day(date(-2), [task('late', LATE)]), day(date(-1), [task('was', 'Done yesterday', { done: true, doneAt: ms(date(-1), '15:00') })]), day(date(0), [task('now', 'Of today')])]) };
}
const token = page => page.evaluate(() => document.querySelector('meta[name="pdb-release"]').content);
const names = page => page.evaluate(async () => (await caches.keys()).filter(name => name.startsWith('chrona-app-files-')));
const button = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first();
const runs = page => page.evaluate(() => shownTimer().running);
const now = page => page.evaluate(() => Date.now());
const start = async (page, name) => { await page.evaluate(() => showView('today')); await button(page, /^Start timer$/).click({ timeout: 8000 }); await page.locator('#hero-task-input').fill(name); const at = await L.pressTime(page, 'keydown', () => page.locator('#hero-task-input').press('Enter')); await expect.poll(() => runs(page)).toBe(true); pressed.push([name, at]); };
/** Closed for more than two minutes, also because the PC is slow: the app asks first whether the timer went on. */
const wentOn = async page => { const no = page.getByRole('button', { name: /No, it was accidental/ }); if (await no.isVisible()) await no.click({ timeout: 8000 }); };
const stop = async page => { await wentOn(page); const at = await L.pressTime(page, 'click', () => button(page, /^Stop$/).click({ timeout: 8000 })); await expect.poll(() => runs(page)).toBe(false); pressed.at(-1).push(at); };
const later = async minutes => { const page = await d.context.newPage(); await page.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: 'x' }));
  await page.goto(new URL('/blank', lab.url).href); await page.evaluate(more => localStorage.setItem('__off', String((Number(localStorage.getItem('__off')) || 0) + more)), minutes * MIN); const off = await page.evaluate(() => localStorage.getItem('__off')); await page.close(); await L.clockHeard(d, off); };
const kept = page => L.settle(page, true).then(() => L.sleep(1500));
const oldEntries = page => page.evaluate(async source => { const c = accountingCoordinator(); c.capture({ name: 'legacy-accounting-caches', attribution: 'unproven', source: { 'ta3-entries': source } }); await c.drain(); }, OLD);
const waiting = page => page.evaluate(() => accountingCoordinator().snapshot().queue.filter(op => op.input.name === 'legacy-accounting-caches').map(op => op.input.source['ta3-entries']));
// The card is drawn again when news arrives, and the first of the two presses is then forgotten (as in every release so far): a person presses again.
const decide = async page => { const card = page.locator('#time-ack-status'), first = card.getByRole('button', { name: 'Keep server version' }), second = card.getByRole('button', { name: 'Confirm keep server' });
  for (let round = 1; ; round++) { await first.click({ timeout: 15000 }); try { await second.click({ timeout: 3000 }); return; } catch (error) { if (round === 4) throw error; } } };
const sessions = async () => Object.values(await world.read(`rooms/${ROOM}/entries`)).filter(entry => /^Session/.test(entry.activity)).sort((a, b) => a.tsStart - b.tsStart);
async function arrived(page) {
  const ended = pressed.filter(item => item.length === 3); await expect.poll(async () => (await sessions()).length, { timeout: 25000 }).toBe(ended.length);
  await L.settle(page); expect(await page.evaluate(() => [accountingHasPending(), accountingReviewItems().length])).toEqual([false, 0]);
  const saved = await sessions(); expect(saved.map(entry => entry.activity)).toEqual(ended.map(item => item[0]));
  saved.forEach((entry, i) => { expect(Math.abs(entry.tsStart - ended[i][1])).toBeLessThan(1000); expect(Math.abs(entry.ts - ended[i][2])).toBeLessThan(1000); });
}
const noDay = async () => { const shared = await world.read('uid_anna/shared'); expect(shared?.publisher).toBeTruthy(); expect(!!(shared.partnerView?.today || shared.today?.priorities)).toBe(false); expect(JSON.stringify(shared)).not.toMatch(/Late secret|Of today|Session|Anna work/); };
/** What the person sees of plans and weekly texts: the late task, today's tasks, what is unfinished, the deadline from the day after tomorrow on, the numbers of finished days, the weekly plan. */
const seen = page => page.waitForFunction(() => typeof PlanAuthority !== 'undefined' && typeof PlanByDeadlineSync !== 'undefined' && typeof weeklyReviews !== 'undefined').then(() => page.evaluate(async ([dates, name]) => { PlanAuthority.invalidate();
  const day = key => PlanAuthority.items(PlanAuthority.targetById(`cal1:${key}`)).map(item => item.task), { deadlineInstantForCalendarDate: cutoff } = await import('./plan-by-deadline-model.js'), all = PlanByDeadlineSync.repository.readDeadlines();
  return { late: [0, 1, 2, 3].filter(days => day(dates[days]).includes(name)), today: day(dates[0]), unfinished: PlanAuthority.staleUnfinished().items.map(entry => entry.item.task),
    from: dates.slice(2).map(key => cutoff(key, all)), numbers: JSON.stringify([PlanAuthority.planningNumbers().streak, PlanAuthority.planningNumbers().days7]),
    weekly: Object.values(weeklyReviews).map(week => week.plan?.p1).filter(Boolean) }; }, [[0, 1, 2, 3].map(date), LATE]));
const server = async () => { const rooms = await world.read(`rooms/${ROOM}`), read = await createPlanRead({ roomId: ROOM }, { domain: { readRoomCollection: async (_who, name) => rooms[name] ?? null }, nowMs: Date.now() });
  return (await read.read({ store: 'calendar', id: `cal1:${date(0)}` })).items.map(item => item.task); };
const move = (page, to) => page.evaluate(([from, to, name]) => { const on = PlanAuthority.targetById(`cal1:${from}`), item = PlanAuthority.rawItems(on).find(entry => entry.task === name);
  const args = { sourceTarget: on, itemId: item.id, destination: PlanAuthority.targetById(`cal1:${to}`), stamp: stampPlanItemMutation };
  if (PlanAuthority.staleMoveDestination(item.id, on.id)) PlanAuthority.rescheduleStaleItem(args); else PlanAuthority.moveStaleItem(args); refreshAuthoritativePlanSurfaces(); }, [date(-2), to, LATE]);
const deadline = async (page, value) => { await page.evaluate(() => showView('settings')); await page.locator('#plan-by-deadline-time').fill(value);
  await page.locator('#plan-by-deadline-settings').getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.locator('#plan-by-deadline-settings')).toContainText('Saved.'); };

for (const decided of ['on the way back', 'only after going forward']) test(`plans, weekly text and presses of the release survive the way back and going forward; the choice about old entries is made ${decided}`, async () => {
  Object.assign(lab.state, { build: RELEASE, age: 660, change: null, fail: null, fontHangs: false }); lab.gate.set('on'); pressed = [];
  world = await lab.world({ anna: anna(), ben: L.account('ben', 'Ben work', 5) }); await world.seed('uid_anna/partnerUid', 'ben'); await world.seed('uid_ben/partnerUid', 'anna');
  d = await L.device(lab, 'anna'); let { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); const release = await token(page); expect(release).toBe('20261228-integrated-rest');
  await expect.poll(async () => (await seen(page)).unfinished).toEqual([LATE]); await page.waitForFunction(() => PlanByDeadlineSync.serverTimeNow() !== null);
  await move(page, date(1)); await move(page, date(2)); await move(page, date(0)); await deadline(page, '20:00'); await deadline(page, '07:00');
  await page.evaluate(() => { const key = Object.keys(weeklyReviews)[0] || '2026-W52', time = Date.now() + 5; storeWeekly('plan', key, { plan: { p1: 'Swim twice', savedAt: time, _savedAt: time }, _savedAt: time }); });
  const mine = await seen(page); expect(mine).toMatchObject({ late: [0], unfinished: [], weekly: ['Swim twice'], from: [2, 3].map(days => ms(date(days), '07:00')) });
  await start(page, 'Session A'); await L.settle(page); await expect.poll(server).toEqual(['Of today', LATE]); expect(await L.stored(page)).toBe(true); await noDay();
  await later(8); await oldEntries(page); await later(2); await stop(page); await later(2); await start(page, 'Session B'); await kept(page); await page.close();

  lab.state.build = null; await later(1); let first; ({ page, first } = await L.newWorker(d, null)); expect(first.error).toBeNull(); await L.usable(page); expect(await token(page)).toBe('20261228-integrated-way-back');
  await expect.poll(() => names(page)).toEqual([]); await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); expect(await waiting(page)).toEqual([OLD]); expect(await sessions()).toEqual([]);
  await expect.poll(() => seen(page), { timeout: 20000 }).toEqual(mine); expect(await server()).toEqual(['Of today', LATE]); await page.evaluate(() => publishSharedAccountability()); await L.sleep(1500); await noDay();
  await later(3); await stop(page); await later(2); await start(page, 'Session C'); await kept(page);
  if (decided === 'on the way back') { await decide(page); await later(4); await expect.poll(async () => (await sessions()).length, { timeout: 25000 }).toBe(2); await stop(page); await arrived(page); await noDay(); }
  await page.close();

  lab.state.build = RELEASE; await later(1); ({ page, first } = await L.newWorker(d, null)); expect(first.error).toBeNull(); await L.usable(page); expect(await token(page)).toBe(release);
  await expect.poll(() => seen(page), { timeout: 20000 }).toEqual(mine);
  if (decided !== 'on the way back') { await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); expect(await waiting(page)).toEqual([OLD]); await decide(page); await later(4); await expect.poll(async () => (await sessions()).length, { timeout: 25000 }).toBe(2); await stop(page); await arrived(page); }
  await move(page, date(1)); await expect.poll(async () => (await seen(page)).late).toEqual([1]); await L.settle(page); await L.sleep(1000); expect(await server()).toEqual(['Of today']); await noDay();
  await page.close(); ({ page } = await d.open()); await L.usable(page); expect(await L.stored(page)).toBe(true); expect(d.errors).toEqual([]);
});
