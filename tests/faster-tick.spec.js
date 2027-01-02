// TASK-158 - A tick shows at once in every list; saving goes on behind it.
// The app is the real page; the account is synthetic and its accounting room is tests/ack-room.js.
// Set TICK_SHOTS=<folder> to keep the screenshots.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ackRoom, ackReady } from './ack-room.js';
import { holdEvaluates } from './accounting-retained-action.js';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = 'tick', ROOM = `uid_${UID}`, NOON = Date.parse('2026-12-10T12:00:00Z');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const PC = { width: 1280, height: 900 }, PHONE = { width: 360, height: 740 };
let server, appUrl;
holdEvaluates(test);

test.beforeAll(async () => {
  server = http.createServer(async (request, response) => {
    const file = path.resolve(APP_ROOT, `.${decodeURIComponent(new URL(request.url, 'http://x').pathname)}`);
    try {
      if (!file.startsWith(APP_ROOT)) throw new Error('outside');
      const body = await fs.readFile(file);
      response.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  appUrl = `http://127.0.0.1:${server.address().port}/index.html`;
});
test.afterAll(() => new Promise(resolve => server.close(resolve)));

async function openApp(page, size = PC, { at = NOON } = {}) {
  await page.setViewportSize(size);
  await page.route('https://**/*', route => route.abort());
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.addInitScript(skew => {
    const Real = Date; window.__skew = Number(localStorage.getItem('__skew') || skew);
    window.Date = class Date extends Real { constructor(...args) { super(...(args.length ? args : [Real.now() + window.__skew])); } static now() { return Real.now() + window.__skew; } };
  }, at - Date.now());
  await page.addInitScript(room => {
    HTMLMediaElement.prototype.play = () => Promise.resolve();
    // Everything the notice at the bottom ever showed, in any frame, also right after a reload.
    window.__shown = [];
    const look = () => { const dock = document.getElementById('status-dock'); const text = dock?.offsetHeight ? dock.innerText.trim() : ''; if (text && window.__shown.at(-1) !== text) window.__shown.push(text); requestAnimationFrame(look); };
    requestAnimationFrame(look);
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1'); localStorage.setItem('ta3-onboarded', '1'); sessionStorage.setItem('ta3-session-started', '1'); localStorage.setItem(`ta3-tz:${room}`, 'UTC');
    localStorage.setItem(`ta3-settings:${room}`, JSON.stringify({ hardMode: true, intervalMin: 30, deepGoal: 20, presets: [], timezone: 'UTC', activityColors: {}, sleepSetupDone: true, templates: [] }));
  }, ROOM);
  await ackRoom(page, { uid: UID });
  // `slow`: every answer of the server takes that long. `cut`: the connection is gone.
  await page.addInitScript(() => {
    const real = window.__testAccountingTransport, wait = () => new Promise(resolve => setTimeout(resolve, Number(localStorage.getItem('__slow') || 0)));
    const gone = () => { if (localStorage.getItem('__cut')) throw new Error('no connection (test)'); };
    window.__testAccountingTransport = { ...real, async inspect(...args) { gone(); return real.inspect(...args); }, async patch(...args) { gone(); await wait(); return real.patch(...args); } };
  });
  await page.goto(appUrl); await ready(page);
}
const ready = async page => { await ackReady(page); await page.waitForFunction(() => !!globalThis.LearningUI && !!globalThis.PlanAuthority?.current() && !!globalThis.DailyCommandCenter && accountingOnline()); };
const addItem = (page, title, fields = {}) => page.evaluate(([title, fields]) => {
  const item = { ...createPlanItem(title, '', fields.kind || 'priority'), ...fields };
  PlanAuthority.addItem({ destination: PlanAuthority.current(), item }); refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh(); return item.id;
}, [title, fields]);
const card = page => page.locator('#household-timer'), hero = page => page.locator('#household-next'), dock = page => page.locator('#status-dock');
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const advance = (page, seconds) => page.evaluate(seconds => { window.__skew += seconds * 1000; localStorage.setItem('__skew', window.__skew); }, seconds);
const slow = (page, ms) => page.evaluate(ms => localStorage.setItem('__slow', ms), ms);
const cut = page => page.evaluate(() => { localStorage.setItem('__cut', '1'); _timeAckOnline.online = false; });
const back = async page => { await page.evaluate(() => { localStorage.removeItem('__cut'); _timeAckOnline.online = true; return accountingCoordinator().drain(); }); await settled(page); };
const settled = page => page.waitForFunction(() => !accountingHasPending(), null, { timeout: 20_000 });
const shown = page => page.evaluate(() => window.__shown);
const jargon = /provisional|awaiting|authoritative|unconfirmed|Started offline|Saving…|Pinging every NaN/i;
const shot = async (page, name) => { if (process.env.TICK_SHOTS) await page.screenshot({ path: path.join(process.env.TICK_SHOTS, `${name}.png`), animations: 'disabled' }); };


/** Milliseconds from the press until `done` says so on the screen. */
const press = (page, label, done) => page.evaluate(([label, done]) => new Promise(resolve => {
  const control = [...document.querySelectorAll('#household-dashboard button, #household-dashboard input')].find(el => el.getAttribute('aria-label') === label && el.getClientRects().length), from = performance.now();
  const look = () => { if (document.querySelector(done)) requestAnimationFrame(() => resolve(Math.round(performance.now() - from))); else if (performance.now() - from > 15000) resolve(Infinity); else setTimeout(look, 4); };
  control.click(); look();
}), [label, done]);


const isDone = (page, title) => page.evaluate(title => PlanAuthority.items(PlanAuthority.current()).find(item => item.task === title).done, title);
const run = async (page, title, minutes = 10) => { await page.evaluate(title => startOrSwitchTask(title, PlanAuthority.items(PlanAuthority.current()).find(item => item.task === title).id), title); await settled(page); await advance(page, minutes * 60); };
const logged = page => page.evaluate(() => entries.map(entry => [entry.activity, entry.blockIntervalMin]));

for (const [name, size] of [['PC', PC], ['phone', PHONE]]) test(`${name}: a tick of today shows at once, also while its timer is being stopped on a server that takes 2 seconds; others can be ticked meanwhile`, async ({ page }) => {
  await openApp(page, size); for (const title of ['One', 'Two', 'Three']) await addItem(page, title, { kind: 'task' }); await run(page, 'Two'); await slow(page, 2000);
  const ms = await press(page, 'Mark done: Two', '[aria-label="Reopen: Two"]'); expect(ms).toBeLessThan(250); await shot(page, `${name}-ticked`);
  const waiting = page.locator('#household-mine [aria-label="Reopen: Two"]'); await expect(waiting).toHaveAttribute('aria-disabled', 'true'); await expect(page.locator('#household-rest')).toHaveCount(0); // not counted as completed yet
  expect(await isDone(page, 'Two')).toBe(false); // the plan, and so every count and the partner, waits for the timer
  await page.locator('#household-mine [aria-label="Reopen: Two"]').evaluate(el => el.click()); // pressed twice, in the closed list
  expect(await press(page, 'Mark done: One', '[aria-label="Reopen: One"]')).toBeLessThan(250); expect(await isDone(page, 'One')).toBe(true);
  await settled(page); await expect.poll(() => isDone(page, 'Two'), { timeout: 20_000 }).toBe(true); await settled(page); expect(await logged(page)).toEqual([['Two', 10]]); await expect(card(page)).toBeHidden();
  await expect(page.locator('#household-rest > summary')).toHaveText('Completed (2)'); await expect(waiting).not.toHaveAttribute('aria-disabled');
  await page.locator('#household-rest > summary').click(); await button(page.locator('#household-rest'), 'Reopen: Two').click(); expect(await isDone(page, 'Two')).toBe(false);
});

test('the timer cannot be stopped, or the person cancels: the tick goes back with the message, and the timer runs on', async ({ page }) => {
  await openApp(page); await addItem(page, 'One'); await run(page, 'One');
  await page.evaluate(() => { window.__stop = stopAndLog; stopAndLog = () => new Promise(resolve => setTimeout(() => resolve(false), 600)); });
  expect(await press(page, 'Mark done: One', '[aria-label="Reopen: One"]')).toBeLessThan(250);
  await expect(page.locator('#toast')).toContainText('The timer could not be stopped, so the task was not marked done.'); await expect(page.locator('#household-mine').getByRole('button', { name: 'Mark done: One' })).toBeVisible(); expect(await isDone(page, 'One')).toBe(false);
  await page.evaluate(() => { stopAndLog = async () => { _longTimerCancelled = true; return false; }; }); await button(page.locator('#household-mine'), 'Mark done: One').click();
  await expect(page.locator('#toast')).toHaveText('The timer is still running, so the task was not marked done.'); await expect(page.locator('#household-mine').getByRole('button', { name: 'Mark done: One' })).toBeVisible(); expect(await page.evaluate(() => shownTimer().running)).toBe(true);
});

test('closed in the middle, and without a connection: the time is kept once, and the tick is either there or not pressed', async ({ page }) => {
  await openApp(page); await addItem(page, 'One'); await addItem(page, 'Two'); await run(page, 'One'); await slow(page, 1500);
  await button(page.locator('#household-mine'), 'Mark done: One').click(); await page.reload(); await slow(page, 0); await ready(page); await settled(page);
  expect(await logged(page)).toEqual([['One', 10]]); await expect(card(page)).toBeHidden();
  if (!await isDone(page, 'One')) await page.evaluate(() => HouseholdMyDay.refresh());
  await run(page, 'Two', 5); await cut(page); expect(await press(page, 'Mark done: Two', '[aria-label="Reopen: Two"]')).toBeLessThan(250); await expect.poll(() => isDone(page, 'Two')).toBe(true);
  await back(page); expect(await logged(page)).toEqual([['Two', 5], ['One', 10]]);
});

test('today, closed too early: a tick whose timer was still being stopped is named once after the reload, and is not ticked by the app; the time is kept once', async ({ page }) => {
  await openApp(page); await addItem(page, 'One'); await addItem(page, 'Two'); await run(page, 'One'); await slow(page, 2000); const message = page.locator('.pc-completion-toast');
  expect(await press(page, 'Mark done: One', '[aria-label="Reopen: One"]')).toBeLessThan(250); expect(await isDone(page, 'One')).toBe(false);
  await page.reload(); await slow(page, 0); await ready(page); await settled(page);
  await expect(message).toContainText('Not saved before the app closed: One. Tick it again.', { timeout: 30_000 }); await shot(page, 'PC-closed-early'); expect(await isDone(page, 'One')).toBe(false); expect(await logged(page)).toEqual([['One', 10]]);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('ta3-tick-')).length), { timeout: 15_000 }).toBe(0);
  await page.evaluate(() => HouseholdMyDay.refresh()); await button(page.locator('#household-mine'), 'Mark done: One').click(); expect(await isDone(page, 'One')).toBe(true); await page.reload(); await ready(page); await page.waitForTimeout(3000); await expect(message).toHaveCount(0);
});

// The findings of the first review of TASK-158.
const notes = page => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('ta3-tick-')).length);

test('midnight passes while the timer stops: the time is kept once, and the app says that the tick was not saved', async ({ page }) => {
  await openApp(page, PC, { at: Date.parse('2026-12-10T23:40:00Z') }); await addItem(page, 'One'); await addItem(page, 'Two'); await run(page, 'One'); await advance(page, 9 * 60 + 30); const day = await page.evaluate(() => PlanAuthority.current().id);
  await slow(page, 2000); expect(await press(page, 'Mark done: One', '[aria-label="Reopen: One"]')).toBeLessThan(250); await advance(page, 60); await slow(page, 0);
  const message = page.locator('.pc-completion-toast'); await expect(message).toContainText('One: Not saved. The day ended before the tick was saved. Tick it again in the list of that day. Your time is saved.', { timeout: 20_000 }); await shot(page, 'PC-midnight');
  expect(await page.evaluate(day => PlanAuthority.items(PlanAuthority.targetById(day)).find(item => item.task === 'One').done, day)).toBe(false); await settled(page); const time = await logged(page); expect(time.filter(([name]) => name === 'One').reduce((sum, [, minutes]) => sum + minutes, 0)).toBeGreaterThanOrEqual(19); await expect.poll(() => notes(page)).toBe(0);
});

test('a tick that cannot be noted on this device shows when it is saved, not before; pressed twice it is saved once', async ({ page }) => {
  await openApp(page); await addItem(page, 'One'); await addItem(page, 'Two'); await run(page, 'One'); await slow(page, 1500);
  await page.evaluate(() => { const real = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (key.startsWith('ta3-tick-')) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, key, value); }; });
  const mark = page.locator('#household-mine').getByRole('button', { name: 'Mark done: One' }).first(); await mark.click(); await mark.click(); await page.waitForTimeout(400);
  await expect(page.locator('[aria-label="Reopen: One"]')).toHaveCount(0); expect(await isDone(page, 'One')).toBe(false);
  await expect.poll(() => isDone(page, 'One'), { timeout: 15_000 }).toBe(true); await settled(page); expect(await logged(page)).toEqual([['One', 10]]); expect(await isDone(page, 'One')).toBe(true);
});

test('a tick that waits for its timer shows only on that task, of that day and that account', async ({ page }) => {
  await openApp(page); const id = await addItem(page, 'One'); await run(page, 'One'); await slow(page, 1500); await press(page, 'Mark done: One', '[aria-label="Reopen: One"]');
  expect(await page.evaluate(id => {
    const day = PlanAuthority.current().id, look = day => !!withShownTick({ id, done: false }, day).done, here = look(day), otherDay = look('another day'), real = accountLocalKey;
    accountLocalKey = (base, room = 'uid_b') => `${base}:${room}`; const otherAccount = look(day); accountLocalKey = real; return { here, otherDay, otherAccount, again: look(day) };
  }, id)).toEqual({ here: true, otherDay: false, otherAccount: false, again: true });
  await settled(page);
});
