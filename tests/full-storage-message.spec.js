// TASK-120: a full device says so in one lasting message, in plain words, on any phone and at large text.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { PREVIOUS, advance, checkNow, fillTo, settle, shortEntries, startHarness, waiting } from './full-storage-support.js';

let lab;
test.use({ serviceWorkers: 'block' });
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());

const message = page => page.locator('#time-ack-status');
const picture = async (page, name) => { if (process.env.EVIDENCE) await page.screenshot({ path: `${process.env.EVIDENCE}/${name}.png` }); };
async function device(browser, uid, { width = 390, height = 844, text = 100 } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, isMobile: true, hasTouch: true });
  if (text !== 100) await context.addInitScript(text => addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = `${text}%`; }), text);
  const who = { uid }, world = await lab.world(uid, shortEntries(20)), page = await context.newPage();
  page.on('dialog', dialog => dialog.accept().catch(() => {}));
  await lab.prepare(context, world, who); await lab.open(page, who); await settle(page);
  return { who, world, page, uid, context };
}
const start = async (page, name) => { await page.evaluate(name => { _startTimer(name); }, name); await settle(page); };
const stop = async page => { await page.evaluate(() => { stopAndLog(); }); await settle(page); };
const roomAgain = async page => { await page.evaluate(() => localStorage.removeItem('zz-filler')); await checkNow(page); };
/** The whole message is on the screen, no word is cut off, its button is large enough, and nothing scrolls sideways. */
const wholeMessage = page => page.evaluate(() => {
  const el = document.getElementById('time-ack-status'), dock = document.getElementById('status-dock').getBoundingClientRect(), box = el.getBoundingClientRect();
  const button = el.querySelector('button').getBoundingClientRect(), span = el.querySelector('span');
  const inside = box.top >= Math.max(0, dock.top) - 1 && box.bottom <= Math.min(innerHeight, dock.bottom) + 1 && box.left >= 0 && box.right <= innerWidth + 1;
  const style = getComputedStyle(span);
  return { inside, cut: span.scrollWidth > span.clientWidth + 1 && span.clientWidth > 0, button: button.height >= 44 && button.width >= 44,
    sideways: document.documentElement.scrollWidth > innerWidth, size: parseFloat(style.fontSize) };
});
/** Every visible control of the page can be scrolled clear of the message and then takes the tap. */
const coveredControls = page => page.evaluate(() => {
  document.documentElement.style.scrollBehavior = 'auto';
  const dock = document.getElementById('status-dock'), covered = [];
  for (const el of document.querySelectorAll('#desktop-layout :is(button, a[href], input, select, textarea)')) {
    if (!el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) || !el.getClientRects().length || el.disabled || getComputedStyle(el).pointerEvents === 'none') continue;
    el.scrollIntoView({ block: 'center' });
    let box = el.getBoundingClientRect(); const top = dock.getBoundingClientRect().top;
    if (box.bottom > top) { scrollBy(0, box.bottom - top + 8); box = el.getBoundingClientRect(); }
    if (box.bottom > dock.getBoundingClientRect().top + 1 && box.top < dock.getBoundingClientRect().bottom && getComputedStyle(el).position !== 'fixed' && !el.closest('nav')) covered.push([box.top, box.bottom, dock.getBoundingClientRect().top, scrollY, document.documentElement.scrollHeight - innerHeight].map(Math.round).join() + ' ' + el.id || el.textContent.trim().slice(0, 30) || el.className);
  }
  scrollTo(0, 0);
  return covered;
});

for (const [width, height, text] of [[390, 844, 100], [320, 568, 100], [320, 568, 200], [360, 740, 200]]) {
  test(`${width} px, ${text}% text: the message is there after a reload, is readable, covers no control, and goes when nothing waits`, async ({ browser }) => {
    test.setTimeout(120_000);
    const d = await device(browser, `message_${width}_${text}`, { width, height, text }), { page } = d;
    await start(page, 'Session 1'); await advance(page, 20); await fillTo(page, 30_000); await stop(page);
    await expect(message(page)).toContainText("Storage on this device is full. 1 change is saved here but not sent yet. Don't clear your browser data.");
    await advance(page, 5); await start(page, 'Session 2');
    await lab.open(page, d.who); await settle(page);
    await expect(message(page)).toContainText("2 changes are saved here but not sent yet. Don't clear your browser data.");
    await expect(message(page).getByRole('button')).toHaveText(['Check now', 'Show']);
    await expect(page.locator('#ordinary-provisional')).toBeHidden();
    await expect(page.locator('#toast')).not.toHaveClass(/show/);
    expect(await wholeMessage(page)).toEqual({ inside: true, cut: false, button: true, sideways: false, size: 14 * text / 100 });
    await picture(page, `full-${width}px-${text}pct`);
    expect(await coveredControls(page)).toEqual([]);
    await message(page).getByRole('button', { name: 'Show changes that wait' }).tap();
    await expect(page.locator('#ordinary-provisional')).toContainText('Session 1');
    await expect(page.locator('#ordinary-provisional')).toBeInViewport({ ratio: .3 });
    await picture(page, `full-${width}px-${text}pct-open`);
    await message(page).getByRole('button', { name: 'Hide changes that wait' }).tap();
    await expect(page.locator('#ordinary-provisional')).toBeHidden();
    await roomAgain(page);
    await expect(message(page)).toBeHidden();
    expect(await waiting(page)).toEqual({ stored: [], page: [] });
    await d.context.close();
  });
}

test('when the kept room is used up too, the message says what only this page holds, and keeps saying what is saved', async ({ browser }) => {
  test.setTimeout(120_000);
  const d = await device(browser, 'message_page', { width: 320, height: 568 }), { page } = d;
  await start(page, 'Session 1'); await advance(page, 20); await fillTo(page, 30_000); await stop(page);
  await advance(page, 5); await fillTo(page, 1_000); await start(page, 'Session 2');
  expect((await waiting(page)).page).toEqual(['start-timer']);
  await expect(message(page)).toContainText("Storage on this device is full. 1 change is held in this page only. Keep this page open. 1 more change is saved here but not sent yet. New changes are not possible until there is room. Don't clear your browser data.");
  expect(await wholeMessage(page)).toMatchObject({ inside: true, cut: false, button: true, sideways: false });
  await picture(page, 'page-held-320px');
  await roomAgain(page);
  await expect(message(page)).toBeHidden();
  expect(await waiting(page)).toEqual({ stored: [], page: [] });
  await advance(page, 10); await stop(page);
  // The last Stop may still be on its way: wait for the server instead of reading it once.
  await expect.poll(async () => Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`)).map(entry => entry.activity).filter(name => /^Session/.test(name)).sort(),
    { timeout: 20_000 }).toEqual(['Session 1', 'Session 2']);
  await d.context.close();
});

test('after a break pressed on a full device the message says that nothing new is taken; very large text can be scrolled', async ({ browser }) => {
  test.setTimeout(90_000);
  const d = await device(browser, 'message_break', { width: 320, height: 568, text: 200 }), { page } = d;
  await start(page, 'Session 1'); await advance(page, 20); await fillTo(page, 30_000);
  await page.evaluate(() => { startBreak(10); }); await settle(page);
  await expect(message(page)).toContainText("1 change is saved here but not sent yet. New changes are not possible until there is room. Don't clear your browser data.");
  const box = await page.locator('#status-dock').boundingBox(), touch = await d.context.newCDPSession(page), x = box.x + box.width / 2;
  const finger = (type, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await finger('touchStart', box.y + 300);
  for (let y = 290; y >= 20; y -= 10) { await finger('touchMove', box.y + y); await page.waitForTimeout(16); }
  await finger('touchEnd'); await page.waitForTimeout(300);
  expect(await page.evaluate(() => { const dock = document.getElementById('status-dock').getBoundingClientRect(), button = document.querySelector('#time-ack-status button').getBoundingClientRect();
    return button.bottom <= dock.bottom + 1 && button.top >= dock.top; })).toBe(true);
  await picture(page, 'break-320px-200pct');
  await d.context.close();
});

test('one early notice when little room is left; OK puts it away, also after a reload; a removable spare copy counts as room', async ({ browser }) => {
  test.setTimeout(120_000);
  const d = await device(browser, 'message_low', { width: 320, height: 568, text: 200 }), { page } = d;
  const look = async minutes => { await advance(page, minutes); await page.evaluate(() => renderTimeAckStatus()); };
  await fillTo(page, 610_000); await look(2);
  await expect(message(page)).toBeHidden();
  const spare = await page.evaluate(() => localStorage.getItem(accountLocalKey('ta3-entries')).length);
  await fillTo(page, 599_000 - spare + 2_000); await look(2);
  await expect(message(page)).toBeHidden();
  await fillTo(page, 599_000 - spare); await look(2);
  await expect(message(page)).toContainText('Storage on this device is almost full. Your time is still saved and sent.');
  expect(await wholeMessage(page)).toMatchObject({ inside: true, cut: false, button: true, sideways: false });
  await picture(page, 'early-320px-200pct');
  await start(page, 'Session 1'); await advance(page, 20); await stop(page);
  expect(await waiting(page)).toEqual({ stored: [], page: [] });
  await message(page).getByRole('button', { name: 'OK' }).tap();
  await expect(message(page)).toBeHidden();
  await lab.open(page, d.who); await settle(page); await look(2);
  await expect(message(page)).toBeHidden();
  await look(8 * 24 * 60);
  await expect(message(page)).toContainText('almost full');
  await d.context.close();
});

/** A device on which only `free` characters are left before the app opens for the first time. */
async function smallDevice(browser, uid, free, { build = null, entries = 1_000 } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  await context.addInitScript(([free, noIndexedDb]) => {
    if (noIndexedDb) Object.defineProperty(window, 'indexedDB', { value: undefined });
    if (location.protocol === 'http:' && !localStorage.getItem('zz-filler')) localStorage.setItem('zz-filler', 'f'.repeat(5 * 1024 * 1024 - 9 - free));
  }, [free, !!build]);
  const who = { uid }, world = await lab.world(uid, shortEntries(entries)), page = await context.newPage();
  page.on('dialog', dialog => dialog.accept().catch(() => {}));
  await lab.prepare(context, world, who); lab.build = build;
  try { await lab.open(page, who); await settle(page); } finally { lab.build = null; }
  if (build) { await lab.open(page, who); await settle(page); }
  return { who, world, page, uid, context };
}
for (const [name, build, free] of [['a new device whose history does not fit even once', null, 700_000], ['a device the previous version left stuck, in a browser without IndexedDB', PREVIOUS, 1_150_000]]) {
  test(`${name}: says that storage is full, how many changes wait and what not to do, also after a reload`, async ({ browser }) => {
    test.setTimeout(150_000);
    const d = await smallDevice(browser, `message_first_${build ? 'stuck' : 'new'}`, free, { build }), { page } = d;
    expect(await page.evaluate(() => accountingHasRoom()), 'the record itself is small').toBe(true);
    await expect(message(page)).toContainText('Storage on this device is full. Everything you logged here is sent. Time from your other devices may be missing.');
    await start(page, 'Session 1');
    await expect(message(page)).toContainText("Storage on this device is full. 1 change is saved here but not sent yet. Don't clear your browser data.");
    await advance(page, 20); await stop(page);
    const both = async () => {
      await expect(message(page)).toContainText("Storage on this device is full. 2 changes are saved here but not sent yet. Don't clear your browser data.");
      await expect(message(page).getByRole('button')).toHaveText(['Check now', 'Show']); // nothing to discard: it only waits
      expect(await wholeMessage(page)).toMatchObject({ inside: true, cut: false, button: true, sideways: false });
    };
    await both();
    await lab.open(page, d.who); await settle(page); await both();
    await picture(page, `first-download-${build ? 'stuck' : 'new'}-320px`);
    await message(page).getByRole('button', { name: 'Check now' }).tap(); await settle(page); await both();
    await roomAgain(page);
    await expect(message(page)).toBeHidden();
    await expect.poll(async () => Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`)).filter(entry => entry.activity === 'Session 1').length, { timeout: 20_000 }).toBe(1);
    expect(await waiting(page)).toEqual({ stored: [], page: [] });
    await d.context.close();
  });
}
