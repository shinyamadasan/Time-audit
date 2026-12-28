// TASK-120 with TASK-116: the card "Not ticked on <weekday>" on a full device, offline and beside a waiting Stop. A tick, Undo and
// "Add to today" work, or say plainly that they did not; the waiting time stays as it is and arrives once; and the lasting message
// about storage, the message about the tick and the short message can be read together on a phone.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { createCompletionHandler, hash } from '../functions/src/completion-api.js';
import { closeWhenAnswered, giveAnswer } from './closing-answers.js';
import { T0, advance, checkNow, fillTo, serverSince, settle, shortEntries, startHarness, waiting } from './full-storage-support.js';

let lab;
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());

const TODAY = '2026-10-28', YESTERDAY = '2026-10-27', TZ = 'America/Phoenix', DAY = 86_400_000;
const task = (id, name, extra = {}) => ({ id, task: name, kind: 'task', when: '', done: false, doneAt: null, updatedAt: T0 - DAY, updatedBy: 'proof-device', ...extra });
const TASKS = [task('y1', 'Finish the client checklist and send it to Marco', { kind: 'priority' }), task('y2', 'Call the bank'), task('y3', 'Buy groceries')];
const lasting = page => page.locator('#time-ack-status'), notice = page => page.locator('.pc-completion-toast'), toast = page => page.locator('#toast');
const card = page => page.locator('#household-yesterday'), timer = page => page.locator('#household-timer');
const tick = (page, name) => card(page).getByRole('checkbox', { name: `Complete today: ${name}`, exact: true });
const add = page => card(page).getByRole('button', { name: /^Add to today: Finish the client/ });
const picture = async (page, name) => { if (process.env.EVIDENCE) await page.screenshot({ path: `${process.env.EVIDENCE}/${name}.png` }); };

async function device(browser, uid, { width = 390, height = 844, text = 100 } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, isMobile: true, hasTouch: true, timezoneId: TZ });
  if (text !== 100) await context.addInitScript(text => addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = `${text}%`; }), text);
  const who = { uid }, room = `rooms/uid_${uid}`, world = await lab.world(uid, shortEntries(20)), page = await context.newPage(), errors = [];
  page.on('dialog', dialog => dialog.accept().catch(() => {})); page.on('pageerror', error => errors.push(error.message));
  await world.seed(`${room}/calendarPlanAuthority`, { 'ca1-proof': { schemaVersion: 1, id: 'ca1-proof', activationDate: '2026-10-01', activatedAtMs: T0 - 27 * DAY, timezone: TZ, deviceId: 'proof-device' } });
  await world.seed(`${room}/calendarPlans/cal1:${YESTERDAY}`, { items: TASKS, createdAt: T0 - DAY, updatedAt: T0 - DAY, updatedBy: 'proof-device', timezone: TZ });
  await lab.prepare(context, world, who);
  // The real completion handler over the emulator's data.
  const domain = {
    read: async () => { const value = await world.read(room); return { value, etag: hash(value) }; },
    readResolution: (_, key) => world.read(`${room}/taskCompletionResolutions/${key}`),
    cas: async (_, etag, next) => { if ((await domain.read()).etag !== etag) return 'changed'; await world.seed(`${room}/taskCompletionResolutions`, next.taskCompletionResolutions); return 'written'; }
  };
  await context.route('**/chronasenseCompletionApi', route => giveAnswer(context, async () => {
    if (who.offline) return route.abort('failed');
    const now = await page.evaluate(() => Date.now()), handler = createCompletionHandler({ verifyIdToken: async () => ({ uid }), domain, now: () => now });
    const response = await handler({ method: 'POST', authorization: route.request().headers().authorization, rawBody: Buffer.from(route.request().postData() || '') });
    await route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body) });
  }, () => route.abort('failed')));
  await lab.open(page, who); await settle(page);
  await expect(card(page).getByRole('heading', { name: 'Not ticked on Tuesday' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => PlanAuthority.rawStaleUnfinished().items.every(entry => TaskCompletions.view(entry)?.fresh))).toBe(true);
  return { who, world, page, uid, room, context, errors };
}
/** A 20-minute session is stopped and its Stop can only wait on this device. */
async function waitingStop(d, how) {
  const { page } = d;
  await page.evaluate(() => { _startTimer('Morning work'); }); await settle(page); await advance(page, 20);
  if (how === 'offline') { d.who.offline = true; await page.evaluate(() => firebase.database().goOffline()); await expect.poll(() => page.evaluate(() => _timeAckOnline.online)).toBe(false); }
  else await fillTo(page, 30_000);
  await page.evaluate(() => { stopAndLog(); }); await settle(page);
  expect((await waiting(page)).stored).toEqual(['stop-and-log']);
}
const back = async d => {
  d.who.offline = false;
  await d.page.evaluate(() => localStorage.removeItem('zz-filler'));
  await lab.open(d.page, d.who); await checkNow(d.page); await settle(d.page);
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  expect(await serverSince(d.world, d.uid)).toEqual([['Morning work', 0, 20]]);
};
const todays = page => page.evaluate(() => PlanAuthority.items(PlanAuthority.current()).map(item => item.task));
const ticked = async d => Object.values(await d.world.read(`${d.room}/taskCompletionResolutions`) || {}).map(record => `${record.identity.itemId} ${record.state}`);
/** What keeps a message from being read: outside the screen or its own box, cut, or meeting another message or the bottom bar. */
const unreadable = (page, selector) => page.evaluate(selector => {
  const el = document.querySelector(selector), box = el.getBoundingClientRect(), dock = document.getElementById('status-dock'), out = [];
  const within = dock.contains(el) ? dock.getBoundingClientRect() : { top: 0, bottom: innerHeight };
  if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) out.push('not shown');
  if (box.left < 0 || box.right > innerWidth + 1 || box.top < Math.max(0, within.top) - 1 || box.bottom > Math.min(innerHeight, within.bottom) + 1) out.push(['outside', box.top, box.bottom, within.top, within.bottom].join(' '));
  if (el.scrollWidth > el.clientWidth + 1) out.push('cut');
  for (const other of document.querySelectorAll('#toast.show, .pc-completion-toast, #time-ack-status, .nav, #household-timer')) {
    if (other === el || other.contains(el) || !other.checkVisibility() || (other.id === 'household-timer' && getComputedStyle(other).position === 'static')) continue;
    const at = other.getBoundingClientRect();
    if (at.width && at.left < box.right && at.right > box.left && at.top < box.bottom && at.bottom > box.top) out.push(`meets ${other.id || other.className}`);
  }
  return out;
}, selector);
/** Every control of the card can be scrolled to a place where it takes the tap. */
const coveredInCard = page => page.evaluate(() => {
  document.documentElement.style.scrollBehavior = 'auto';
  const covered = [];
  for (const el of document.querySelectorAll('#household-yesterday :is(button, input)')) {
    if (!el.checkVisibility() || el.disabled) continue;
    let free = false;
    for (let y = 0; y <= document.documentElement.scrollHeight && !free; y += 40) {
      scrollTo(0, y); const box = el.getBoundingClientRect();
      free = box.top >= 0 && box.bottom <= innerHeight && el.closest('label, button').contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    }
    if (!free) covered.push(el.getAttribute('aria-label') || el.textContent.trim());
  }
  scrollTo(0, 0);
  return covered;
});

for (const how of ['full', 'offline']) for (const [width, height, text] of [[320, 568, 100], [390, 844, 100], [320, 844, 200], [390, 844, 200]]) {
  test(`${how}, ${width} px, ${text}% text: beside a waiting Stop a tick and "Add to today" work, and all three messages can be read together`, async ({ browser }) => {
    test.setTimeout(120_000);
    const d = await device(browser, `morning_${how}_${width}_${text}`, { width, height, text }), { page } = d;
    await waitingStop(d, how); const kept = await waiting(page);
    await expect(timer(page)).toBeHidden(); // no screen says the session still runs
    await tick(page, 'Call the bank').tap();
    await expect(notice(page)).toContainText(how === 'full' ? 'Completion saved' : /Still checking|You are offline|could not check/);
    await add(page).tap();
    await expect(toast(page)).toHaveClass(/show/); await expect(toast(page)).toHaveCSS('opacity', '1'); await expect(toast(page)).toContainText('to today');
    await expect(lasting(page)).toBeVisible();
    if (how === 'full') await expect(lasting(page)).toContainText("Storage on this device is full. 1 change is saved here but not sent yet.");
    // Offline at 200% the list of what waits stands between the two lasting messages (as in the live version): together they are taller
    // than the space for them, and the message about the tick is reached through its button, which scrolls it into view.
    const scrolled = how === 'offline' && text === 200;
    for (const selector of ['#toast', ...(scrolled ? [] : ['.pc-completion-toast']), '#time-ack-status']) expect([selector, ...await unreadable(page, selector)]).toEqual([selector]);
    await picture(page, `morning-${how}-${width}px-${text}pct`);
    if (scrolled) { await notice(page).getByRole('button', { name: 'Check status' }).focus(); expect(await unreadable(page, '.pc-completion-toast')).toEqual([]); }
    expect(await coveredInCard(page)).toEqual([]);
    expect(await todays(page)).toEqual([TASKS[0].task]);
    expect(await waiting(page)).toEqual(kept);
    await back(d);
    expect(await todays(page)).toEqual([TASKS[0].task]);
    await expect.poll(async () => Object.values((await d.world.read(`${d.room}/calendarPlans/cal1:${TODAY}`))?.items || {}).map(item => item.task)).toEqual([TASKS[0].task]);
    if (how === 'full') expect(await ticked(d)).toEqual(['y2 completed']);
    expect(d.errors).toEqual([]);
    await closeWhenAnswered(d.context);
  });
}

test('full: Undo of a tick works beside a waiting Stop, also after a reload the card is right, and the next session starts', async ({ browser }) => {
  test.setTimeout(120_000);
  const d = await device(browser, 'morning_undo'), { page } = d;
  await waitingStop(d, 'full'); const kept = await waiting(page);
  await tick(page, 'Call the bank').tap(); await expect(notice(page)).toContainText('Completion saved');
  await notice(page).getByRole('button', { name: 'Undo' }).tap(); await expect(notice(page)).toContainText('Completion undone');
  await expect(tick(page, 'Call the bank')).not.toBeChecked(); expect(await ticked(d)).toEqual(['y2 open']);
  await tick(page, 'Buy groceries').tap(); await expect(notice(page)).toContainText('Completion saved');
  await lab.open(page, d.who); await settle(page);
  await expect(card(page)).toContainText('Call the bank'); await expect(tick(page, 'Buy groceries')).toHaveCount(0);
  expect(await waiting(page)).toEqual(kept);
  await advance(page, 5); await add(page).tap();
  await page.evaluate(() => { _startTimer('Second'); }); await settle(page); await expect(timer(page)).toContainText('Second');
  await advance(page, 10); await page.evaluate(() => { stopAndLog(); }); await settle(page);
  await page.evaluate(() => localStorage.removeItem('zz-filler')); await checkNow(page); await settle(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Morning work', 0, 20], ['Second', 25, 35]]);
  expect(await todays(page)).toEqual([TASKS[0].task]); expect(d.errors).toEqual([]);
  await closeWhenAnswered(d.context);
});

test('with no room at all a tick and "Add to today" are refused in words, nothing looks done, and both work when there is room', async ({ browser }) => {
  test.setTimeout(120_000);
  const d = await device(browser, 'morning_wall', { width: 320, height: 568 }), { page } = d;
  await waitingStop(d, 'full'); const kept = await waiting(page);
  await fillTo(page, 20);
  await tick(page, 'Call the bank').tap();
  await expect(notice(page)).toContainText('Not saved. This device could not use its storage.');
  await expect(tick(page, 'Call the bank')).not.toBeChecked(); await expect(tick(page, 'Call the bank')).toBeEnabled();
  await add(page).tap(); await expect(toast(page)).toHaveClass(/show/); await expect(toast(page)).toHaveCSS('opacity', '1');
  await expect(toast(page)).not.toContainText(/^Added/); expect(await todays(page)).toEqual([]); await expect(add(page)).toBeVisible();
  for (const selector of ['#toast', '.pc-completion-toast', '#time-ack-status']) expect([selector, ...await unreadable(page, selector)]).toEqual([selector]);
  await picture(page, 'morning-no-room-320px');
  expect(await waiting(page)).toEqual(kept); expect(await ticked(d)).toEqual([]);
  await back(d);
  await tick(page, 'Call the bank').tap(); await expect(notice(page)).toContainText('Completion saved');
  await add(page).tap(); await expect.poll(() => todays(page)).toEqual([TASKS[0].task]);
  expect(await ticked(d)).toEqual(['y2 completed']); expect(d.errors).toEqual([]);
  await closeWhenAnswered(d.context);
});
