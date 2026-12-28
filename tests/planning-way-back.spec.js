// Going back from the planning release (TASK-111, 114, 129) to the one before it, sharing OFF (TASK-124), and forward again, on one device.
// Real files of both builds, the real sw.js with its stored copy, real rules, made-up people (tests/offline-lab.mjs).
import { test, expect } from '@playwright/test';
import { createPlanRead } from '../functions/src/plan-read.js';
import * as L from './offline-lab.mjs';

const BEFORE = '68c029155de36e81255f362fc36718cf28d02047'; // what a revert of the planning release leaves live
const TZ = 'America/Phoenix', LATE = 'Late secret walk', ROOM = L.room('anna'), DAY = 86400000;
const date = days => new Date(Date.now() - 7 * 3600000 + days * DAY).toISOString().slice(0, 10), ms = (day, hhmm) => Date.parse(`${day}T${hhmm}:00-07:00`);
let lab, d, world;
test.describe.configure({ timeout: 240000 });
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
const open = async (build, count) => { lab.state.build = build; await d.net('on'); const { page, error } = await d.open({ count }); expect(error).toBeNull(); await L.settle(page); return page; };
const release = page => page.evaluate(() => document.querySelector('meta[name="pdb-release"]').content);
const LIVE_DAYS = [-2, -1, 0, 1, 2, 3];
/** What the person sees: where the late task is, the tasks of today, the deadline of the coming days, the answers about finished days. */
const seen = page => page.evaluate(async ([dates, name]) => { PlanAuthority.invalidate();
  const day = key => PlanAuthority.items(PlanAuthority.targetById(`cal1:${key}`)).map(item => item.task), { deadlineInstantForCalendarDate: cutoff } = await import('./plan-by-deadline-model.js'), all = PlanByDeadlineSync.repository.readDeadlines();
  return { late: [0, 1, 2, 3].filter(days => day(dates[days + 2]).includes(name)), today: day(dates[2]), unfinished: PlanAuthority.staleUnfinished().items.map(entry => entry.item.task),
    from: dates.slice(4).map(key => cutoff(key, all)), numbers: JSON.stringify([PlanAuthority.planningNumbers().streak, PlanAuthority.planningNumbers().days7]) }; }, [LIVE_DAYS.map(date), LATE]);
const server = async () => { const rooms = await world.read(`rooms/${ROOM}`), read = await createPlanRead({ roomId: ROOM }, { domain: { readRoomCollection: async (_who, name) => rooms[name] ?? null }, nowMs: Date.now() });
  return (await read.read({ store: 'calendar', id: `cal1:${date(0)}` })).items.map(item => item.task); };
const move = (page, to) => page.evaluate(([from, to, name]) => { const on = PlanAuthority.targetById(`cal1:${from}`), item = PlanAuthority.rawItems(on).find(entry => entry.task === name);
  const args = { sourceTarget: on, itemId: item.id, destination: PlanAuthority.targetById(`cal1:${to}`), stamp: stampPlanItemMutation };
  if (PlanAuthority.staleMoveDestination(item.id, on.id)) PlanAuthority.rescheduleStaleItem(args); else PlanAuthority.moveStaleItem(args); refreshAuthoritativePlanSurfaces(); }, [date(-2), to, LATE]);
const deadline = async (page, value) => { await page.evaluate(() => showView('settings')); await page.locator('#plan-by-deadline-time').fill(value);
  await page.locator('#plan-by-deadline-settings').getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.locator('#plan-by-deadline-settings')).toContainText('Saved.'); };
const noDay = async () => { const shared = await world.read('uid_anna/shared'); expect(shared?.publisher).toBeTruthy(); expect(!!(shared.partnerView?.today || shared.today?.priorities)).toBe(false); expect(JSON.stringify(shared)).not.toMatch(/Late secret|Of today|Anna work/); };
const entriesOf = () => world.read(`rooms/${ROOM}/entries`);

test('plans and deadlines stored by the planning release are the same in the release before; what waited offline is sent; forward again works', async () => {
  Object.assign(lab.state, { build: null, age: 660, change: null, fail: null, fontHangs: false }); lab.gate.set('on');
  world = await lab.world({ anna: anna(), ben: L.account('ben', 'Ben work', 5) });
  await world.seed('uid_anna/partnerUid', 'ben'); await world.seed('uid_ben/partnerUid', 'anna');
  d = await L.device(lab, 'anna'); let page = await open(null, 12); const token = await release(page);
  await expect.poll(async () => (await seen(page)).unfinished).toEqual([LATE]);
  await page.waitForFunction(() => PlanByDeadlineSync.serverTimeNow() !== null);
  await move(page, date(1)); await move(page, date(2)); await move(page, date(0)); // the move that the release before loses
  await deadline(page, '20:00'); await deadline(page, '07:00');
  const mine = await seen(page); expect(mine.late).toEqual([0]); expect(mine.unfinished).toEqual([]); expect(mine.from).toEqual([2, 3].map(days => ms(date(days), '07:00')));
  await L.settle(page); await expect.poll(server).toEqual(['Of today', LATE]); expect(await L.stored(page)).toBe(true); await noDay();
  // A session started without a connection waits on the device while the older release goes live.
  await d.net('offline'); await page.evaluate(() => showView('today')); await page.getByRole('button', { name: /^Start timer$/ }).filter({ visible: true }).first().click();
  await page.locator('#hero-task-input').fill('Waiting session'); await page.locator('#hero-task-input').press('Enter'); await L.settle(page, true); await L.sleep(1500); await page.close();
  const logged = await entriesOf();

  page = await open(BEFORE); expect(await release(page)).toBe('20261228-sharing-resend'); await L.usable(page);
  expect(await page.evaluate(() => (typeof shownTimer === 'function' ? shownTimer().running : running))).toBe(true); // the waiting Start arrived
  expect(await entriesOf()).toEqual(logged);
  await expect.poll(() => seen(page), { timeout: 20000 }).toEqual(mine); // same day, same list, same deadline from the day after tomorrow, same answers about finished days
  expect(await server()).toEqual(['Of today', LATE]); await page.evaluate(() => publishPublicStats()); await L.sleep(1500); await noDay();
  await page.close();

  page = await open(null); expect(await release(page)).toBe(token); await expect.poll(() => seen(page), { timeout: 20000 }).toEqual(mine);
  await move(page, date(1)); await expect.poll(async () => (await seen(page)).late).toEqual([1]); await L.settle(page); await L.sleep(1000);
  expect(await server()).toEqual(['Of today']); expect(await entriesOf()).toEqual(logged); await noDay(); expect(d.errors).toEqual([]);
});
