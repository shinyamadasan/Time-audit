// TASK-151 - a link that opens ChronaSense and starts one planned task in Focus.
// The app is the real page; the account is synthetic and its room is tests/ack-room.js. FOCUS_LINK_SHOTS=<folder> keeps screenshots.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ackRoom, ackReady } from './ack-room.js';
import { holdEvaluates } from './accounting-retained-action.js';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = 'link', ROOM = `uid_${UID}`, NOON = Date.parse('2026-12-10T12:00:00Z');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const PC = { width: 1280, height: 900 }, PHONE = { width: 360, height: 740 };
let server, appUrl;
holdEvaluates(test);

test.beforeAll(async () => {
  server = http.createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    if (pathname === '/framed.html') { response.writeHead(200, { 'content-type': 'text/html' }).end('<iframe style="width:900px;height:700px"></iframe>'); return; }
    const file = path.resolve(APP_ROOT, `.${pathname}`);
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

const session = { id: 's-ready', learningPlanId: 'plan', stepId: 'step-1', objectives: ['Write a tool definition'], prerequisites: ['An API key'], tools: ['Editor'],
  exercises: ['Define a tool', 'Call it'], verification: ['It works'], recall: ['Why?'], expectedOutcome: 'A working tool', timebox: { learn: 20, do: 25, verify: 10, teach: 5 },
  materials: [{ title: 'Guide', url: 'https://example.org/tools', kind: 'doc', access: 'open', reachable: true, checkedAt: NOON }] };
async function prepare(page, size = PC) {
  await page.setViewportSize(size);
  await page.route('https://**/*', route => route.abort());
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.addInitScript(skew => {
    const Real = Date; window.__skew = skew;
    window.Date = class Date extends Real { constructor(...args) { super(...(args.length ? args : [Real.now() + window.__skew])); } static now() { return Real.now() + window.__skew; } };
  }, NOON - Date.now());
  await page.addInitScript(({ room, session }) => {
    // Sound is blocked, the way a browser blocks it before the first press on a page.
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('blocked', 'NotAllowedError'));
    window.__toasts = [];
    addEventListener('DOMContentLoaded', () => new MutationObserver(() => window.__toasts.push(document.getElementById('toast').textContent))
      .observe(document.getElementById('toast'), { childList: true }));
    sessionStorage.setItem('ta3-session-started', '1');
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1'); localStorage.setItem('ta3-onboarded', '1'); localStorage.setItem(`ta3-tz:${room}`, 'UTC');
    localStorage.setItem(`ta3-settings:${room}`, JSON.stringify({ hardMode: true, intervalMin: 30, deepGoal: 20, presets: [], timezone: 'UTC', activityColors: {}, sleepSetupDone: true, templates: [] }));
    localStorage.setItem(`ta3-learning-sessions-v1:${room}`, JSON.stringify({ schemaVersion: 1, sessions: [session] }));
  }, { room: ROOM, session });
  await page.addInitScript(() => { window.__answer ??= 'Start';
    // The person: reads the question and presses `__answer` (null: nothing) after a moment.
    let seen = null; setInterval(() => { const dialog = document.getElementById('focus-link-dialog'); if (!dialog || dialog === seen) return; seen = dialog;
      window.__asked?.([...dialog.querySelectorAll('p'), dialog.querySelector('h2')].map(el => el.textContent).join(' '));
      if (window.__answer) setTimeout(() => [...dialog.querySelectorAll('button')].find(button => button.textContent === window.__answer).click(), 650); }, 40); });
  await ackRoom(page, { uid: UID });
}
const ready = async page => { await ackReady(page); await page.waitForFunction(() => !!globalThis.LearningUI && !!globalThis.PlanAuthority?.current() && accountingOnline() && planStoresLoaded()); };
async function openApp(page, size) { await prepare(page, size); await page.goto(appUrl); await ready(page); }
/** Adds a task to today's plan (or the next day's) and gives its ids. */
const addItem = (page, title, fields = {}, where = 'current') => page.evaluate(([title, fields, where]) => {
  const item = { ...createPlanItem(title, '', 'priority'), ...fields };
  const current = PlanAuthority.current(), day = where === 'next' ? PlanAuthority.next(current) : current;
  PlanAuthority.addItem({ destination: day, item });
  refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh();
  return { day: day.id, item: item.id };
}, [title, fields, where]);
const hash = ({ day, item }) => `#start=${encodeURIComponent(day)}/${encodeURIComponent(item)}`;
/** The link pressed while the app is already open in this tab. */
const press = (page, ids) => page.evaluate(next => { location.hash = next; }, typeof ids === 'string' ? ids : hash(ids));
/** The link opens the app: a new page load. */
const load = async (page, ids) => { await page.goto('about:blank'); await page.goto(appUrl + (typeof ids === 'string' ? ids : hash(ids))); };
const drain = page => page.evaluate(() => accountingCoordinator().drain());
const inWork = async page => { await page.waitForFunction(() => pomodoroPhase === 'work'); await drain(page); };
const facts = page => page.evaluate(() => ({ item: activeFocusPlanItemId, task: getFocusTaskLabel(), open: document.getElementById('focus-overlay').classList.contains('open'), hash: location.hash, minutes: pomodoroWorkMin, from: focusStartTime }));
const saved = page => page.evaluate(() => entries.filter(entry => !entry.deleted).map(({ activity, planItemId = null }) => ({ activity, planItemId })));
const advance = (page, seconds) => page.evaluate(seconds => { window.__skew += seconds * 1000; }, seconds);
const said = (page, words) => expect(page.locator('#toast')).toContainText(words, { timeout: 12_000 });
const idle = async page => { expect(await page.evaluate(() => ({ phase: pomodoroPhase, running, hash: location.hash, waits: sessionStorage.getItem('ta3-focus-link-waiting') }))).toEqual({ phase: 'idle', running: false, hash: '', waits: null }); };
const endFocus = async page => { await page.evaluate(() => confirmExitFocus()); await page.waitForFunction(() => pomodoroPhase === 'idle' && !running); await drain(page); };
/** Answers every question from now on with Start (true), Not now (false) or not at all (null), and keeps what was asked. */
const listeners = new WeakMap();
const answers = async (page, yes) => {
  const asked = []; if (!listeners.has(page)) await page.exposeFunction('__asked', text => { listeners.get(page).push(text); });
  listeners.set(page, asked); const set = answer => { window.__answer = answer; }, answer = yes ? 'Start' : yes === false ? 'Not now' : null;
  await page.addInitScript(set, answer); await page.evaluate(set, answer); return asked;
};
const question = page => page.locator('#focus-link-dialog');
const shot = async (page, name) => { if (process.env.FOCUS_LINK_SHOTS) await page.screenshot({ path: path.join(process.env.FOCUS_LINK_SHOTS, `${name}.png`), animations: 'disabled' }); };
const MINE = { activity: 'learn', learningPlanId: 'plan', learningStepId: 'step-1' };

for (const [name, size] of [['phone', PHONE], ['PC', PC]]) {
  test(`${name}, app closed: one press ends in Focus on the task, and the time is recorded once with its link`, async ({ page }) => {
    const asked = await answers(page, true);
    await openApp(page, size);
    const link = await addItem(page, 'Write the outline');
    await load(page, link);
    await inWork(page);
    expect(await facts(page)).toMatchObject({ item: link.item, task: 'Write the outline', open: true, hash: '' });
    await shot(page, `${name}-focus`);
    await advance(page, 300); await endFocus(page);
    expect(await saved(page)).toEqual([{ activity: 'Write the outline', planItemId: link.item }]);
    expect(asked).toEqual(['Start Focus on “Write the outline”?']);
  });
  test(`${name}, app open: one press ends in Focus, and Back does not start it again`, async ({ page }) => {
    await openApp(page, size);
    const link = await addItem(page, 'Write the outline');
    await press(page, link); await inWork(page);
    expect(await facts(page)).toMatchObject({ item: link.item, open: true, hash: '' });
    await endFocus(page);
    await page.goBack(); await page.goForward().catch(() => {});
    await page.waitForTimeout(1500); await idle(page);
  });
}

test('a reload while Focus runs keeps the one session; the same link again only shows it, also in a second tab', async ({ page, context }) => {
  const asked = await answers(page, true);
  await openApp(page);
  const link = await addItem(page, 'Write the outline');
  await load(page, link); await inWork(page);
  const { from } = await facts(page);
  await page.reload(); await ready(page); await inWork(page);
  expect((await facts(page)).from).toBe(from);
  await page.evaluate(() => hideFocusOverlay());
  await press(page, link);
  await expect.poll(async () => (await facts(page)).open).toBe(true);
  const second = await context.newPage(); await prepare(second);
  const askedThere = await answers(second, true);
  await second.goto(appUrl + hash(link)); await ready(second);
  await expect.poll(async () => (await facts(second)).hash).toBe('');
  await expect.poll(async () => (await facts(second)).open).toBe(true);
  expect((await facts(second)).from).toBe(from);
  expect([...asked, ...askedThere]).toEqual(['Start Focus on “Write the outline”?']);
  expect(await saved(second)).toEqual([]);
});

test('nothing starts without a press on Start; the same link asks every time', async ({ page }) => {
  await openApp(page, PHONE); const asked = await answers(page, null), link = await addItem(page, 'Write the outline');
  await press(page, link); await expect(question(page)).toBeVisible(); await shot(page, 'phone-question');
  for (const button of await question(page).getByRole('button').all()) expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter'); await page.keyboard.press('Space'); await page.waitForTimeout(1200);
  expect(await page.evaluate(() => [pomodoroPhase, running])).toEqual(['idle', false]); await expect(question(page)).toBeVisible();
  await page.keyboard.press('Escape'); await expect(question(page)).toHaveCount(0); await idle(page);
  await press(page, link); await question(page).getByRole('button', { name: 'Not now' }).click(); await expect(question(page)).toHaveCount(0); await idle(page);
  await press(page, link); await expect(question(page)).toBeVisible(); await page.waitForTimeout(600); await page.keyboard.press('Tab');
  await expect(question(page).getByRole('button', { name: 'Start' })).toBeFocused(); await page.keyboard.press('Enter'); await inWork(page);
  expect((await facts(page)).item).toBe(link.item); await endFocus(page);
  await press(page, link); await expect(question(page)).toBeVisible(); await page.waitForTimeout(600); await idleButWaiting(page);
  expect(asked).toEqual(Array(4).fill('Start Focus on “Write the outline”?'));
});

test('a press in the first half second is not an answer', async ({ page }) => {
  await openApp(page); await answers(page, null); const link = await addItem(page, 'Write the outline');
  await page.evaluate(() => new MutationObserver((_, watch) => { const start = document.querySelector('#focus-link-dialog .primary'); if (start) { watch.disconnect(); start.click(); window.__early = true; } }).observe(document.body, { childList: true }));
  await press(page, link); await page.waitForFunction(() => window.__early); await page.waitForTimeout(800);
  await expect(question(page)).toBeVisible(); await idleButWaiting(page);
});

test('while the question is open: a finished task does not start, and a timer that began is named first', async ({ page }) => {
  await openApp(page); const asked = await answers(page, null), first = await addItem(page, 'First task'), link = await addItem(page, 'Write the outline');
  const start = async () => { await page.waitForTimeout(600); await question(page).getByRole('button', { name: 'Start' }).click(); };
  await press(page, first); await expect(question(page)).toBeVisible();
  await page.evaluate(id => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.id === id ? stampPlanItemMutation({ ...item, done: true, doneAt: Date.now() }) : item)); }, first.item);
  await start(); await said(page, '“First task” is already done. Nothing was started.'); await idle(page);
  await press(page, link); await expect(question(page)).toBeVisible();
  await page.evaluate(() => _startTimer('Answer mail')); await page.waitForFunction(() => running && !shownTimer().waits); await drain(page);
  await start(); await expect(question(page)).toContainText('“Answer mail” is running. It will be stopped and saved.');
  expect(await page.evaluate(() => [running, currentTask, pomodoroPhase])).toEqual([true, 'Answer mail', 'idle']); expect(asked).toHaveLength(3);
});

test('another question of the app comes first, and Focus still starts after it', async ({ page }) => {
  await openApp(page); const asked = await answers(page, true), link = await addItem(page, 'Write the outline');
  await page.evaluate(() => { window.doPing = () => {}; window.longTimerCheckin = () => false; return _startTimer('Answer mail'); });
  await page.waitForFunction(() => running && !shownTimer().waits); await drain(page); await advance(page, 250 * 60);
  await page.evaluate(() => { stopAndLog(); }); const right = page.getByRole('button', { name: /^It is right as it is/ }); await expect(right).toBeVisible();
  await press(page, link); await page.waitForTimeout(1500); await expect(question(page)).toHaveCount(0); await idleStillWaiting(page);
  await right.click(); await inWork(page);
  expect((await facts(page)).item).toBe(link.item); expect(asked).toEqual(['Start Focus on “Write the outline”?']);
  expect(await saved(page)).toEqual([{ activity: 'Answer mail', planItemId: null }]);
});

test('a long question at 200% text is read from its beginning', async ({ page }) => {
  await openApp(page, PHONE); await answers(page, null); const link = await addItem(page, 'Write the outline of a rather long chapter '.repeat(6).trim());
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; return _startTimer('Answer all the mail of last week '.repeat(6).trim()); });
  await page.waitForFunction(() => running && !shownTimer().waits); await drain(page);
  await press(page, link); await expect(question(page)).toBeVisible(); await page.waitForTimeout(300); await shot(page, 'phone-question-200');
  expect(await question(page).evaluate(el => [el.scrollTop, el.scrollHeight > el.clientHeight, el.scrollWidth <= el.clientWidth])).toEqual([0, true, true]);
});

test('Start does not count after 15 minutes, nor for a person who signed out in the meantime', async ({ page }) => {
  await openApp(page); const asked = await answers(page, null), link = await addItem(page, 'Write the outline');
  const start = before => page.evaluate(before => { new Function(before)(); [...document.querySelectorAll('#focus-link-dialog button')].find(button => button.textContent === 'Start').click(); }, before);
  await press(page, link); await expect(question(page)).toBeVisible(); await page.waitForTimeout(600);
  await start('window.__skew += 16 * 60000'); await said(page, 'waited too long'); await expect(question(page)).toHaveCount(0); await idle(page);
  await press(page, link); await expect(question(page)).toBeVisible(); await page.waitForTimeout(600); await start('_timeAckOnline.online = false');
  await page.evaluate(() => { window.__who = accountingIdentity; window.accountingIdentity = () => null; }); await page.waitForTimeout(600);
  await page.evaluate(() => { window.accountingIdentity = window.__who; _timeAckOnline.online = true; });
  await expect(question(page)).toBeVisible(); await page.waitForTimeout(600); await idleButWaiting(page); expect(asked).toHaveLength(3);
});

test('the question goes away with Back, for another link, after a sign-out and after 15 minutes', async ({ page }) => {
  await openApp(page); await answers(page, null); const first = await addItem(page, 'First task'), second = await addItem(page, 'Second task');
  await press(page, first); await expect(question(page)).toContainText('First task');
  await press(page, second); await expect(question(page)).toHaveCount(1); await expect(question(page)).toContainText('Second task');
  await page.goBack(); await expect(question(page)).toHaveCount(0); await idle(page);
  await press(page, first); await expect(question(page)).toBeVisible();
  await page.evaluate(() => { window.__who = accountingIdentity; window.accountingIdentity = () => null; }); await expect(question(page)).toHaveCount(0); await idleButWaiting(page);
  await page.evaluate(() => { window.accountingIdentity = window.__who; }); await expect(question(page)).toBeVisible();
  await advance(page, 16 * 60); await said(page, 'waited too long'); await expect(question(page)).toHaveCount(0); await idle(page);
});

test('only an open task of today’s own plan starts; anything else says so in one line', async ({ page }) => {
  const asked = await answers(page, true);
  await openApp(page, PHONE);
  const open = await addItem(page, 'Open task'), done = await addItem(page, 'Done task', { done: true, doneAt: NOON });
  const deleted = await addItem(page, 'Deleted task', { deleted: true }), tomorrow = await addItem(page, 'Tomorrow task', {}, 'next');
  for (const [ids, words] of [
    [{ day: open.day, item: 'pnobody' }, 'This task is not in your plan for today. Nothing was started.'],
    [deleted, 'This task is not in your plan for today.'], [tomorrow, 'This task is not in your plan for today.'],
    [done, '“Done task” is already done. Nothing was started.'],
    ['#start=', 'This start link is not complete.'], ['#start=%E0%A4%A/x', 'This start link is not complete.'],
    [`#start=${encodeURIComponent(open.day)}`, 'not complete'], [`${hash(open)}/more`, 'not complete'], [`#start=x/${'y'.repeat(300)}`, 'not complete'],
    ['#start=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E/<b>x', 'This task is not in your plan for today.'] ]) {
    await page.evaluate(() => document.getElementById('toast').replaceChildren());
    await press(page, ids); await said(page, words); await idle(page);
  }
  await shot(page, 'phone-refused');
  await press(page, '#other'); await page.waitForTimeout(600);
  expect(await page.evaluate(() => location.hash)).toBe('#other'); // any other address is left alone
  expect(asked).toEqual([]);
  expect(await saved(page)).toEqual([]);
});

test('a task that arrives a moment after the link still starts', async ({ page }) => {
  await openApp(page);
  const day = await page.evaluate(() => PlanAuthority.current().id);
  await press(page, { day, item: 'plate1' }); await page.waitForTimeout(1200);
  await addItem(page, 'Just added', { id: 'plate1' });
  await inWork(page); expect((await facts(page)).item).toBe('plate1');
});

test('a running timer: No keeps it, Yes saves it with its own link and starts Focus', async ({ page }) => {
  await openApp(page, PHONE);
  const other = await addItem(page, 'Answer mail'), link = await addItem(page, 'Write the outline');
  await page.evaluate(([task, id]) => _startTimer(task, id), ['Answer mail', other.item]);
  await page.waitForFunction(() => running && !shownTimer().waits); await drain(page); await advance(page, 600);
  const from = await page.evaluate(() => taskStartTime), questions = await answers(page, false);
  await press(page, link); await expect.poll(() => questions.length).toBe(1);
  expect(questions[0]).toBe('“Answer mail” is running. It will be stopped and saved. Start Focus on “Write the outline”?');
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => [running, currentTask, taskStartTime, location.hash])).toEqual([true, 'Answer mail', from, '']);
  const again = await answers(page, true);
  await press(page, link); await inWork(page);
  expect(again).toHaveLength(1);
  expect((await facts(page)).item).toBe(link.item);
  expect(await saved(page)).toEqual([{ activity: 'Answer mail', planItemId: other.item }]);
});

test('Away and a break ask before they end', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline'), asked = await answers(page, false);
  await page.evaluate(() => startAway('Lunch')); await page.waitForFunction(() => awayActive); await drain(page);
  await press(page, link); await expect.poll(() => asked.length).toBe(1);
  expect(asked[0]).toBe('Away is running. It will end. Start Focus on “Write the outline”?');
  await page.waitForTimeout(600); expect(await page.evaluate(() => [awayActive, pomodoroPhase])).toEqual([true, 'idle']);
  await page.evaluate(() => toggleAway()); await page.waitForFunction(() => !awayActive); await drain(page);
  await page.evaluate(() => _startTimer('Answer mail')); await page.waitForFunction(() => running && !shownTimer().waits); await drain(page);
  await page.evaluate(() => startBreak(10)); await page.waitForFunction(() => breakActive); await drain(page);
  await press(page, link); await expect.poll(() => asked.length).toBe(2);
  expect(asked[1]).toBe('Your break is running. It will end. Start Focus on “Write the outline”?');
  await page.waitForTimeout(600); expect(await page.evaluate(() => [breakActive, pomodoroPhase])).toEqual([true, 'idle']);
});

test('Focus on another task is never ended', async ({ page }) => {
  await openApp(page);
  const first = await addItem(page, 'First task'), link = await addItem(page, 'Second task'), asked = await answers(page, true);
  await press(page, first); await inWork(page); const { from } = await facts(page);
  await press(page, link); await said(page, 'Focus is already running: “First task”. End it first, then press the link again.');
  expect(await facts(page)).toMatchObject({ item: first.item, from, hash: '' });
  expect(asked).toEqual(['Start Focus on “First task”?']);
});

test('a session on another device is not touched: it points to Take over', async ({ page }) => {
  await openApp(page, PHONE);
  const link = await addItem(page, 'Write the outline'), asked = await answers(page, true);
  await page.evaluate(() => { running = true; currentTask = 'Call the bank'; timerOwnerDeviceId = 'device_other'; taskStartTime = blockStartTime = timerStartedAt = Date.now() - 600000; renderToday(); });
  await press(page, link); await said(page, '“Call the bank” is running on');
  await shot(page, 'phone-other-device');
  expect(await page.evaluate(() => [running, currentTask, timerOwnerDeviceId, pomodoroPhase, location.hash])).toEqual([true, 'Call the bank', 'device_other', 'idle', '']);
  expect(asked).toEqual([]);
});

test('not signed in: it waits for the sign-in and then starts once', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline');
  await page.addInitScript(() => { const auth = firebase.auth; let tell;
    firebase.auth = Object.assign(() => ({ ...auth(), onAuthStateChanged(cb) { tell = cb; setTimeout(() => cb(null), 0); return () => {}; } }), auth);
    window.__signIn = () => tell(auth().currentUser); });
  await load(page, link);
  await expect(page.locator('#signin-overlay')).toBeVisible(); await page.waitForTimeout(1500);
  await idleButWaiting(page);
  await page.evaluate(() => window.__signIn()); await inWork(page);
  expect(await facts(page)).toMatchObject({ item: link.item, hash: '' });
});

test('slow: it waits for the server’s plan. Never: nothing starts, now or later', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline');
  await page.evaluate(() => { window.__real = planStoresLoaded; window.planStoresLoaded = () => false; });
  await press(page, link); await said(page, 'Opening your task in Focus…'); await idleButWaiting(page);
  await page.evaluate(() => { window.planStoresLoaded = window.__real; }); await inWork(page);
  await endFocus(page);
  const late = await addItem(page, 'Second task');
  await page.evaluate(() => { _timeAckOnline.online = false; });
  await press(page, late); await page.waitForTimeout(600); await idleButWaiting(page);
  await advance(page, 31); await said(page, 'Your plan did not load in time. Nothing was started.'); await idle(page);
  await page.evaluate(() => { _timeAckOnline.online = true; }); await page.waitForTimeout(1000); await idle(page);
});
test('a full device that could not keep the plan says so at once', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline');
  await page.evaluate(() => { const real = CalendarPlanSync; globalThis.CalendarPlanSync = { ...real, historyKept: () => false }; });
  await press(page, link); await said(page, 'This device is full, so your plan could not be checked. Start the task on My Day.'); await idle(page);
});
const idleStillWaiting = async page => expect(await page.evaluate(() => [pomodoroPhase, !!sessionStorage.getItem('ta3-focus-link-waiting')])).toEqual(['idle', true]);
const idleButWaiting = async page => expect(await page.evaluate(() => [pomodoroPhase, !!sessionStorage.getItem('ta3-focus-link-waiting'), location.hash])).toEqual(['idle', true, '']);

test('a tab nobody looks at starts nothing until it is shown, and not after 15 minutes', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline');
  const show = hidden => page.evaluate(hidden => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
  await show(true); await press(page, link); await page.waitForTimeout(1200); await idleButWaiting(page);
  await advance(page, 16 * 60); await said(page, 'waited too long'); await idle(page);
  await press(page, link); await page.waitForTimeout(600); await idleButWaiting(page);
  await show(false); await inWork(page);
});

test('inside another page’s frame the link does nothing', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline');
  await page.goto(appUrl.replace('index.html', 'framed.html'));
  await page.evaluate(src => { document.querySelector('iframe').src = src; }, appUrl + hash(link));
  const frame = await expect.poll(() => page.frames().length).toBe(2).then(() => page.frames()[1]);
  await frame.waitForFunction(() => !!globalThis.PlanAuthority?.current() && window._accountingSourcesSeen?.size === 4 && accountingOnline());
  await page.waitForTimeout(1500);
  expect(await frame.evaluate(() => [pomodoroPhase, running])).toEqual(['idle', false]);
});

test('a learning item with a prepared session runs as long as the session; one without starts ordinary Focus', async ({ page }) => {
  await openApp(page);
  const prepared = await addItem(page, 'Learn tools', { ...MINE, learningSessionId: 's-ready' }), bare = await addItem(page, 'Learn more', { activity: 'learn' });
  await press(page, prepared); await inWork(page);
  expect(await facts(page)).toMatchObject({ item: prepared.item, minutes: 60, hash: '' });
  await expect(page.locator('#focus-overlay')).toContainText('Write a tool definition');
  await advance(page, 120); await endFocus(page);
  await press(page, bare); await inWork(page);
  expect(await facts(page)).toMatchObject({ item: bare.item, task: 'Learn more' });
  expect(await saved(page)).toEqual([{ activity: 'Learn tools', planItemId: prepared.item }]);
});

test('Back before the plan has loaded: the link is left, and nothing starts', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline');
  await page.evaluate(() => { window.__real = planStoresLoaded; window.planStoresLoaded = () => false; });
  await press(page, link); await said(page, 'Opening your task in Focus…');
  await page.goBack(); await page.evaluate(() => { window.planStoresLoaded = window.__real; });
  await page.waitForTimeout(1500); await idle(page);
  await expect(page.locator('#toast')).not.toHaveClass(/show/);
});

test('a name typed in Focus and not started is not thrown away without asking', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline');
  await page.evaluate(() => enterFocusMode()); await page.locator('#focus-task-input').fill('My own idea');
  const asked = await answers(page, false);
  await press(page, link); await expect.poll(() => asked.length).toBe(1);
  expect(asked[0]).toBe('“My own idea” is waiting in Focus, not started. It will be replaced. Start Focus on “Write the outline”?');
  await page.waitForTimeout(600); await idle(page);
  await expect(page.locator('#focus-task-input')).toHaveValue('My own idea');
});

test('a prepared session that arrives after its task still gives the length', async ({ page }) => {
  await openApp(page);
  const store = `ta3-learning-sessions-v1:${ROOM}`, kept = await page.evaluate(key => { const was = localStorage.getItem(key); localStorage.removeItem(key); return was; }, store);
  const link = await addItem(page, 'Learn tools', { ...MINE, learningSessionId: 's-ready' });
  await press(page, link); await page.waitForTimeout(1200); await idleButWaiting(page);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [store, kept]);
  await inWork(page); expect(await facts(page)).toMatchObject({ item: link.item, minutes: 60 });
});

test('the 15 minutes also count while the page itself is slow', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline');
  let free; const slow = new Promise(done => { free = done; });
  await page.route('**/slow.png', async route => { await slow; await route.abort(); });
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { const image = new Image(); image.src = 'slow.png'; document.body.append(image); }));
  await page.goto('about:blank'); await page.goto(appUrl + hash(link), { waitUntil: 'commit' });
  await page.waitForFunction(() => document.readyState === 'interactive' && typeof enterFocusMode === 'function' && !!globalThis.DailyCommandCenter); await page.waitForTimeout(500);
  await advance(page, 16 * 60); free(); await said(page, 'waited too long'); await idle(page);
});

test('a reload while the question is open asks again and keeps the timer', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline'), asked = await answers(page, null);
  await page.evaluate(() => _startTimer('Answer mail')); await page.waitForFunction(() => running && !shownTimer().waits); await drain(page);
  await press(page, link); await expect(question(page)).toBeVisible();
  await page.reload(); await expect(question(page)).toBeVisible({ timeout: 15_000 });
  await question(page).getByRole('button', { name: 'Not now' }).click(); await page.reload(); await ready(page); await page.waitForTimeout(1200);
  expect(asked).toHaveLength(2); await expect(question(page)).toHaveCount(0);
  expect(await page.evaluate(() => [running, currentTask, pomodoroPhase, location.hash])).toEqual([true, 'Answer mail', 'idle', '']);
});

test('a length below zero in Focus: nothing is ended, and it says why', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline'), asked = await answers(page, true);
  await page.evaluate(() => _startTimer('Answer mail')); await page.waitForFunction(() => running && !shownTimer().waits); await drain(page);
  await page.evaluate(() => { document.getElementById('pomo-break-min').value = '-1'; });
  await press(page, link); await said(page, 'below zero');
  expect(await page.evaluate(() => [running, currentTask])).toEqual([true, 'Answer mail']); expect(asked).toEqual([]);
});

const holdPlan = page => page.evaluate(() => { window.__real ||= planStoresLoaded; window.planStoresLoaded = () => false; });
const freePlan = page => page.evaluate(() => { window.planStoresLoaded = window.__real; });
test('a second link replaces the first, and Back brings none of them back', async ({ page }) => {
  await openApp(page);
  const first = await addItem(page, 'First task'), second = await addItem(page, 'Second task');
  await holdPlan(page); await press(page, first); await page.waitForTimeout(300); await press(page, second); await page.waitForTimeout(300);
  await page.goBack(); await freePlan(page); await page.waitForTimeout(1500); await idle(page);
  await press(page, second); await inWork(page); expect((await facts(page)).item).toBe(second.item); await endFocus(page);
  await page.goBack(); await page.goBack(); await page.waitForTimeout(1200); await idle(page);
});

test('a reload while it waits goes on with the same link and the same 15 minutes', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline');
  await page.addInitScript(() => { addEventListener('load', () => { window.__real = planStoresLoaded; window.planStoresLoaded = () => false; }); });
  await load(page, link); await said(page, 'Opening your task'); await page.reload(); await said(page, 'Opening your task'); await idleButWaiting(page);
  await freePlan(page); await inWork(page); expect((await facts(page)).item).toBe(link.item); await endFocus(page);
  await page.evaluate(ids => sessionStorage.setItem('ta3-focus-link-waiting', JSON.stringify({ ...ids, at: Date.now() - 16 * 60000 })), link);
  await page.reload(); await said(page, 'waited too long'); await idle(page);
  await page.evaluate(ids => sessionStorage.setItem('ta3-focus-link-waiting', JSON.stringify({ ...ids, at: Date.now() })), link);
  await page.goto('about:blank'); await page.goto(appUrl); await page.waitForFunction(() => !!window.__real); await freePlan(page); await ready(page); await page.waitForTimeout(800); await idle(page); // not a reload: the person had left
});

test('the plan place of another learning task, kept on this device only, is not lost without asking', async ({ page }) => {
  await openApp(page);
  const first = await addItem(page, 'Learn A', { ...MINE, learningSessionId: 'gone-a' }), link = await addItem(page, 'Learn B', { ...MINE, learningSessionId: 'gone-b' });
  await page.evaluate(([key, item]) => localStorage.setItem(key, JSON.stringify({ itemId: item, phase: 'do', resumeAt: Date.now() })), [`ta3-learning-position:${ROOM}`, first.item]);
  const asked = await answers(page, false);
  await press(page, link); await expect.poll(() => asked.length, { timeout: 12_000 }).toBe(1);
  expect(asked[0]).toBe('Your place in “Learn A” is kept on this device only. It will be lost. Start Focus on “Learn B”?');
  await page.waitForTimeout(500); await idle(page);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).phase, `ta3-learning-position:${ROOM}`)).toBe('do');
});

test('a task that is finished while the app asks about a long timer does not start, and the timer goes on', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline'), asked = await answers(page, true);
  await page.evaluate(() => { window.doPing = () => {}; window.longTimerCheckin = () => false; return _startTimer('Answer mail'); });
  await page.waitForFunction(() => running && !shownTimer().waits); await drain(page); await advance(page, 250 * 60);
  await press(page, link);
  const right = page.getByRole('button', { name: /^It is right as it is/ }); await expect(right).toBeVisible({ timeout: 10_000 });
  await page.evaluate(id => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.id === id ? stampPlanItemMutation({ ...item, done: true, doneAt: Date.now() }) : item)); }, link.item);
  await right.click();
  const through = page.getByRole('button', { name: /^(Save|Yes|Log|Confirm)/ }).filter({ visible: true }).first(); if (await through.isVisible().catch(() => false)) await through.click();
  await said(page, 'is already done. Nothing was started.');
  expect(await page.evaluate(() => [running, currentTask, pomodoroPhase])).toEqual([true, 'Answer mail', 'idle']); expect(await saved(page)).toEqual([]); expect(asked).toHaveLength(1);
});

test('a task that comes late and its session later still: each has its own seconds', async ({ page }) => {
  await openApp(page);
  const store = `ta3-learning-sessions-v1:${ROOM}`, kept = await page.evaluate(key => { const was = localStorage.getItem(key); localStorage.removeItem(key); return was; }, store);
  const day = await page.evaluate(() => PlanAuthority.current().id);
  await press(page, { day, item: 'plate2' }); await page.waitForTimeout(3600);
  await addItem(page, 'Learn tools', { ...MINE, learningSessionId: 's-ready', id: 'plate2' }); await page.waitForTimeout(2200); await idleButWaiting(page);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [store, kept]);
  await inWork(page); expect((await facts(page)).minutes).toBe(60);
});

test('a refused learning start left in Focus: another task with the same name asks, and keeps its own length', async ({ page }) => {
  await openApp(page);
  const learn = await addItem(page, 'Learn tools', { ...MINE, learningSessionId: 's-ready' }), plain = await addItem(page, 'Same name'), asked = await answers(page, true);
  await page.evaluate(() => { window.__start = startPomodoro; window.startPomodoro = async () => false; });
  await press(page, learn); await page.waitForFunction(() => document.getElementById('focus-overlay').classList.contains('open')); await page.waitForTimeout(500);
  await page.evaluate(() => { window.startPomodoro = window.__start; document.getElementById('focus-task-input').value = 'Same name'; });
  await press(page, plain); await inWork(page);
  expect(asked).toEqual(['Start Focus on “Learn tools”?', '“Same name” is waiting in Focus, not started. It will be replaced. Start Focus on “Same name”?']);
  expect(await facts(page)).toMatchObject({ item: plain.item, minutes: 25 });
});

test('a learning place that belongs to a task of an earlier day asks too', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Learn B', { ...MINE, learningSessionId: 'gone-b' }), key = `ta3-learning-position:${ROOM}`, asked = await answers(page, false);
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ itemId: 'plongago', phase: 'do', resumeAt: 1 })), key);
  await press(page, link); await expect.poll(() => asked.length, { timeout: 12_000 }).toBe(1);
  expect(asked[0]).toBe('Your place in another learning task is kept on this device only. It will be lost. Start Focus on “Learn B”?');
  await page.waitForTimeout(400); await idle(page); expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).itemId, key)).toBe('plongago');
});

for (const [what, change] of [['changed into a learning session', 'item'], ['of a day that has ended', 'day']]) test(`a task ${what} while the app asks about a long timer does not start as it was`, async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline'); await answers(page, true);
  await page.evaluate(() => { window.doPing = () => {}; window.longTimerCheckin = () => false; return _startTimer('Answer mail'); });
  await page.waitForFunction(() => running && !shownTimer().waits); await drain(page); await advance(page, 250 * 60);
  await press(page, link);
  const right = page.getByRole('button', { name: /^It is right as it is/ }); await expect(right).toBeVisible({ timeout: 10_000 });
  if (change === 'item') await page.evaluate(([id, mine]) => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.id === id ? stampPlanItemMutation({ ...item, ...mine }) : item)); }, [link.item, { ...MINE, learningSessionId: 's-ready' }]);
  else await page.evaluate(() => { const real = currentPlanTarget; window.currentPlanTarget = () => PlanAuthority.next(real()); });
  await right.click();
  await said(page, change === 'item' ? 'The task was changed in the meantime. Nothing was started.' : 'This task is not in your plan for today.');
  expect(await page.evaluate(() => [running, currentTask, pomodoroPhase])).toEqual([true, 'Answer mail', 'idle']); expect(await saved(page)).toEqual([]);
});

test('a refused start leaves the link usable', async ({ page }) => {
  await openApp(page);
  const link = await addItem(page, 'Write the outline'), asked = await answers(page, true);
  await page.evaluate(() => { window.__enter = enterFocusMode; window.enterFocusMode = async () => false; });
  await press(page, link); await page.waitForTimeout(1500); await idle(page);
  await page.evaluate(() => { window.enterFocusMode = window.__enter; });
  await press(page, link); await inWork(page);
  expect(asked).toHaveLength(2);
});
