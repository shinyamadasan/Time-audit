// TASK-151: the start link with one real server (database emulator, made-up data): two tabs of one device, and a second device.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { MIN, T0, settle } from './full-storage-support.js';
import { closedUntil, device, lab, none, openLab, peer, sent, timer, to } from './overtaken-support.js';
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test); test.setTimeout(120_000);
test.beforeAll(openLab); test.afterAll(() => lab?.stop());

const plan = (page, title) => page.evaluate(title => { const item = createPlanItem(title), day = PlanAuthority.current(); PlanAuthority.addItem({ destination: day, item }); refreshAuthoritativePlanSurfaces(); return { day: day.id, item: item.id }; }, title);
const hash = ({ day, item }) => `#start=${encodeURIComponent(day)}/${encodeURIComponent(item)}`;
const press = (page, ids) => page.evaluate(next => { location.hash = next; }, hash(ids));
const start = async page => { const button = page.locator('#focus-link-dialog').getByRole('button', { name: 'Start' }); await expect(button).toBeVisible({ timeout: 15_000 }); await page.waitForTimeout(600); return button; };
const phase = page => page.evaluate(() => [pomodoroPhase, activeFocusPlanItemId, location.hash]);
const known = page => page.waitForFunction(() => planStoresLoaded() && accountingOnline() && !accountingHasPending(), null, { timeout: 20_000 });

for (const gap of [0, 300]) test(`two tabs, the same link, Start pressed ${gap} ms apart: one Focus, in both tabs, recorded once`, async ({ context }) => {
  const d = await device(context, `fl_tabs_${gap}`), one = d.page, two = await context.newPage();
  two.on('dialog', dialog => dialog.dismiss().catch(() => {})); two.on('pageerror', error => d.errors.push(error.message));
  const ids = await plan(one, 'Write the outline');
  await lab.open(two, d.who); await settle(two); await known(one); await known(two);
  await two.waitForFunction(id => PlanAuthority.items(PlanAuthority.current()).some(item => item.id === id), ids.item);
  await press(one, ids); await press(two, ids); const first = await start(one), second = await start(two);
  await Promise.all([first.click(), two.waitForTimeout(gap).then(() => second.click({ timeout: 2000 }).catch(() => {}))]);
  for (const page of [one, two]) await expect.poll(() => phase(page), { timeout: 15_000 }).toEqual(['work', ids.item, '']);
  await sent(one); await to(one, 10);
  await one.evaluate(() => { confirmExitFocus(); }); await expect.poll(async () => (await phase(one))[0], { timeout: 15_000 }).toBe('idle'); await settle(one); await sent(one);
  const mine = Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`) || {}).filter(entry => entry.ts > T0 && !entry.deleted);
  expect(mine.map(entry => [entry.activity, entry.planItemId, (entry.ts - entry.tsStart) / MIN])).toEqual([['Write the outline', ids.item, 10]]); none(d);
});

test('another device runs a timer: the link leaves it alone and points to Take over', async ({ browser, context }) => {
  const d = await device(context, 'fl_other'), ids = await plan(d.page, 'Write the outline'); await known(d.page);
  await peer(browser, d, [[2, () => { startOrSwitchTask('Call the bank'); }]]);
  await to(d.page, 5); await press(d.page, ids);
  await expect(d.page.locator('#toast')).toContainText('“Call the bank” is running on', { timeout: 15_000 });
  expect((await phase(d.page))[0]).toBe('idle'); expect((await timer(d)).slice(0, 2)).toEqual(['Call the bank', 2]); none(d);
});

test('app closed: a task that another device finished meanwhile does not start, though this device still remembers it as open', async ({ browser, context }) => {
  const d = await device(context, 'fl_done'), ids = await plan(d.page, 'Write the outline'); await known(d.page); await settle(d.page);
  await closedUntil(d.page, 5); d.how = 'closed';
  await peer(browser, d, [[3, `() => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => stampPlanItemMutation({ ...item, done: true, doneAt: Date.now() }))); }`]]);
  await d.page.goto(`${lab.url}index.html${hash(ids)}`);
  await expect(d.page.locator('#toast')).toContainText('“Write the outline” is already done. Nothing was started.', { timeout: 20_000 });
  expect(await phase(d.page)).toEqual(['idle', null, '']); none(d);
});
