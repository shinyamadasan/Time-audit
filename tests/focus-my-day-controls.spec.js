// TASK-101 — Focus and My Day controls stay visible and reachable by keyboard: the status notice covers no Focus control, a My Day
// control reached with Tab moves clear of a notice that grows (and nothing moves after a tap or a click), and the keyboard goes into
// Focus when it opens, stays there, and comes back to My Day when it closes. The app is the real page; the account is synthetic and
// its accounting room is tests/ack-room.js. Set FOCUS_CONTROLS_SHOTS=<folder> to keep the screenshots.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addLesson, addPhase, addStep, createLearningPlan } from '../learning-plan-model.js';
import { ackRoom, ackReady } from './ack-room.js';
import { holdEvaluates } from './accounting-retained-action.js';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = 'learner', ROOM = `uid_${UID}`, DAY = 86400000;
/** When every test starts, on the page's clock. A run started late in the evening passes midnight when the clock moves to its end, and My Day
 *  then shows the new day, without the task of the run (TASK-122). */
const NOON = Date.parse('2026-12-10T12:00:00Z');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const PC = { name: 'PC', size: { width: 1280, height: 900 } }, PHONE = { name: 'phone', size: { width: 360, height: 740 } };
let server, appUrl;
// Chromium can lose the reply of an evaluate that waits on the app, which Playwright reports as a destroyed context; see the helper.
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

function learningPlan() {
  const id = value => ({ idGenerator: () => value, clock: () => '2026-10-01T10:00:00.000Z' });
  let plan = addPhase(createLearningPlan({ title: 'AI engineering' }, id('plan')), { title: 'Basics' }, id('phase'));
  plan = addLesson(plan, 'phase', { title: 'Tools' }, id('lesson'));
  plan = addStep(plan, 'lesson', { title: 'Write a tool definition' }, id('step-1'));
  return addStep(plan, 'lesson', { title: 'Handle tool errors' }, id('step-2'));
}
/** A complete session: 60 minutes, one material that was checked `age` days ago. */
const prepared = (id, age, changes = {}) => ({ id, learningPlanId: 'plan', stepId: 'step-1', objectives: ['Write a tool definition a model can call'],
  prerequisites: ['An API key'], tools: ['Editor'], exercises: ['Define a weather tool', 'Call it with a wrong city and read the error'], verification: ['The model calls the tool with the right arguments'],
  recall: ['Why does the description matter?'], expectedOutcome: 'A working tool with a clear description', timebox: { learn: 20, do: 25, verify: 10, teach: 5 },
  materials: [{ title: 'Tool use guide', url: 'https://example.org/tools', kind: 'doc', access: 'open', reachable: true, checkedAt: NOON - age * DAY },
    { title: 'Course video', url: 'https://example.org/course', kind: 'video', access: 'login', reachable: true, checkedAt: NOON },
    { title: 'Printed notes, page 12', url: '', kind: 'doc', access: 'offline', reachable: false }], ...changes });

async function openApp(page, { sessions = [], size = PC.size } = {}) {
  await page.setViewportSize(size);
  page.on('dialog', dialog => dialog.accept());
  await page.route('https://**/*', route => route.abort());
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  // The page's clock runs on from noon at its normal speed, also over a reload; page.clock takes over where a test moves it.
  await page.addInitScript(skew => {
    const Real = Date;
    window.Date = class Date extends Real { constructor(...args) { super(...(args.length ? args : [Real.now() + skew])); } static now() { return Real.now() + skew; } };
  }, NOON - Date.now());
  await page.addInitScript(({ room, seed }) => {
    HTMLMediaElement.prototype.play = () => Promise.resolve();
    if (localStorage.getItem('__l3-seeded')) return;
    localStorage.setItem('__l3-seeded', '1');
    localStorage.setItem('ta3-onboarded', '1');
    sessionStorage.setItem('ta3-session-started', '1');
    localStorage.setItem(`ta3-tz:${room}`, 'UTC');
    for (const [key, value] of Object.entries(seed)) localStorage.setItem(`${key}:${room}`, JSON.stringify(value));
  }, { room: ROOM, seed: {
    'ta3-settings': { hardMode: true, intervalMin: 30, deepGoal: 20, presets: [], timezone: 'UTC', activityColors: {}, sleepSetupDone: true, templates: [] },
    'ta3-learning-plans-v1': { schemaVersion: 1, plans: [learningPlan()] },
    'ta3-learning-sessions-v1': { schemaVersion: 1, sessions }
  } });
  await ackRoom(page, { uid: UID });
  await page.goto(appUrl);
  await ready(page);
}
async function ready(page) {
  await ackReady(page);
  await page.waitForFunction(() => !!globalThis.LearningUI && !!globalThis.PlanAuthority?.current() && !!globalThis.DailyCommandCenter);
}
/** Adds a plan item through the app's own plan API. */
const addItem = (page, title, fields = {}, kind = 'task') => page.evaluate(([title, fields, kind]) => {
  const item = { ...createPlanItem(title, '', kind), ...fields };
  PlanAuthority.addItem({ destination: PlanAuthority.current(), item });
  refreshAuthoritativePlanSurfaces();
  return item.id;
}, [title, fields, kind]);
const row = (page, id) => page.locator(`[data-plan-item-id="${id}"]`);
async function openCard(page, id) {
  await openAgenda(page);
  await expect(row(page, id).locator('.command-card')).toHaveCount(1);
  // My Day knows the open card only from its toggle event, a moment after it opens; a redraw before that builds the card closed. So the
  // card counts as open once My Day has marked it (aria-expanded): from then on every redraw keeps it open.
  await page.waitForFunction(id => {
    const card = document.querySelector(`[data-plan-item-id="${id}"] .command-card`);
    if (card && !card.open) card.open = true;
    return card?.querySelector(':scope > summary').getAttribute('aria-expanded') === 'true';
  }, id);
}
const press = (page, id, name) => row(page, id).getByRole('button', { name, exact: true }).click();
/** Opens the agenda, where a planned task has its Edit and Unlink controls. */
async function openAgenda(page) { await page.evaluate(() => { for (let el = document.getElementById('timeline-anytime'); el; el = el.parentElement) if (el.tagName === 'DETAILS') el.open = true; }); }
const inWork = page => page.waitForFunction(() => pomodoroPhase === 'work');
const drain = page => page.evaluate(() => accountingCoordinator().drain());
/** Shows or takes away the line a background save adds to the status notice. It is the test's own, because the app takes its line away
 *  as soon as the save is confirmed. */
const savingLine = (page, shown) => page.evaluate(async shown => {
  const line = document.getElementById('test-saving') || Object.assign(document.createElement('div'), { id: 'test-saving', className: 'time-ack-status', textContent: 'Saving…', style: 'position:static;transform:none;width:100%' });
  document.getElementById('status-dock').prepend(line); line.hidden = !shown;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}, shown);
const begin = async (page, id, name) => { await openCard(page, id); await press(page, id, name); await inWork(page); await drain(page); };
const screen = page => page.locator('#focus-overlay');
const button = (page, name) => screen(page).getByRole('button', { name, exact: true });
/** A learning run that reaches its end opens the reflection sheet (TASK-102) over the Break. Closed with "Not now", the way the owner does, it gives
 *  the keyboard back to Focus. */
const closeReflection = async page => {
  const sheet = page.locator('dialog.learning-finish[open]');
  await expect(sheet, 'the reflection sheet opens at the end of a learning run').toBeVisible();
  await sheet.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await inFocus(page);
};
const learningItem = page => addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' });
const textSize = (page, zoom) => page.addStyleTag({ content: `html{font-size:${zoom}%}` });
const settled = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
/** TASK-154: a healthy run has no notice; this one stands for a message that needs the person. */
const standing = async page => { await page.evaluate(() => { globalThis.renderFocusRecoveryStatus = () => {}; const line = document.getElementById('focus-recovery-status'); line.textContent = 'Retained-unproven Focus data remains unchanged. It has not been activated.'; line.hidden = false; }); await settled(page); };
/** Waits until the app's own "Saving…" is gone and keeps it away, so that only the line of the test changes the notice while it is measured. */
const quiet = page => page.waitForFunction(() => {
  if (/Saving/.test(document.getElementById('status-dock').innerText)) return false;
  globalThis.renderTimeAckStatus = () => {};
  return true;
});
async function shot(page, name) {
  if (process.env.FOCUS_CONTROLS_SHOTS) await page.screenshot({ path: path.join(process.env.FOCUS_CONTROLS_SHOTS, `${name}.png`), animations: 'disabled' });
}
/** Ends the work part at its planned end, the way the ticker does. */
const toBreak = async page => {
  await page.clock.setFixedTime(await page.evaluate(() => focusStartTime + pomodoroWorkMin * 60000 + 1000));
  await page.evaluate(() => endWorkSession());
  await drain(page);
  await page.waitForFunction(() => pomodoroPhase === 'break');
};
/** Where the keyboard is: in Focus, on the notice, on My Day, or on neither (the browser's own controls come between the last and the first).
 *  A control that lands on the edge of the window can be a fraction of a pixel past it, so "in view" allows 1 px, as "clear" does. */
const keyboard = page => page.evaluate(() => {
  const at = document.activeElement, box = at.getBoundingClientRect(), notice = document.getElementById('status-dock').getBoundingClientRect();
  return { on: at === document.body ? 'none' : at.closest('#focus-overlay') ? 'focus' : at.closest('#status-dock') ? 'notice' : at.closest('#desktop-layout, .nav') ? 'my-day' : `other: ${at.id || at.className}`,
    name: (at.getAttribute('aria-label') || at.textContent).trim().replace(/\s+/g, ' ').slice(0, 40), shown: getComputedStyle(at).visibility === 'visible',
    inView: box.top >= -1 && box.bottom <= innerHeight + 1, clear: box.bottom <= notice.top + 1 || box.top >= notice.bottom || !notice.height };
});
const inFocus = page => expect.poll(async () => (await keyboard(page)).on, { message: 'the keyboard is in Focus' }).toBe('focus');
const onMyDay = async (page, name) => {
  await expect.poll(async () => (await keyboard(page)).name, { message: 'the keyboard is back on My Day' }).toMatch(name);
  await page.waitForTimeout(1100); // My Day has drawn itself again by now
  expect(await keyboard(page)).toMatchObject({ on: 'my-day', name: expect.stringMatching(name), shown: true, inView: true, clear: true });
};
/** Tab and Shift+Tab, all the way round: Focus and the notice are the only stops. */
async function expectKeyboardStays(page) {
  for (const key of ['Tab', 'Shift+Tab']) {
    const stops = [];
    for (let i = 0; i < 24; i++) { await page.keyboard.press(key); stops.push((await keyboard(page)).on); }
    expect([...new Set(stops)].filter(stop => !['focus', 'notice', 'none'].includes(stop)), `${key} leaves Focus`).toEqual([]);
    expect(stops).toContain('focus');
  }
}
/** Hide, Exit and Skip break: on the screen, whole, and clear of the notice. */
const controls = page => page.evaluate(() => {
  const notice = document.getElementById('status-dock').getBoundingClientRect(), hide = document.getElementById('focus-hide-btn');
  return { notice: Math.round(notice.height), hidden: [hide, hide.nextElementSibling, document.getElementById('focus-start-btn')].filter(el => el.getClientRects().length).flatMap(el => {
    const at = el.getBoundingClientRect(), under = Math.min(at.bottom, notice.bottom) - Math.max(at.top, notice.top);
    return at.top < 0 || at.bottom > innerHeight || (notice.height && under > 0) ? [`${el.textContent}: ${Math.round(at.top)}-${Math.round(at.bottom)}, notice ${Math.round(notice.top)}-${Math.round(notice.bottom)}`] : [];
  }), hideAt: Math.round(hide.getBoundingClientRect().top) };
});

for (const device of [PC, PHONE]) for (const zoom of [100, 200]) for (const kind of ['regular', 'learning']) test(`${device.name}, ${zoom === 100 ? 'normal size' : 'html font size 200% (only a learning run grows with it)'}, ${kind} run: the notice covers no Focus control, in work and in the Break, also with a line more`, async ({ page }) => {
  await openApp(page, { size: device.size, sessions: [prepared('s-ready', 1)] });
  const id = kind === 'regular' ? await addItem(page, 'Laundry') : await learningItem(page);
  await textSize(page, zoom);
  await begin(page, id, kind === 'regular' ? 'Start Focus' : 'Start session');
  for (const phase of ['work', 'break']) {
    if (phase === 'break') { await toBreak(page); if (kind === 'learning') await closeReflection(page); await expect(button(page, 'Skip break')).toBeVisible(); }
    await savingLine(page, false);
    await quiet(page);
    if (phase === 'work') expect((await controls(page)).notice, 'nothing to say, so no notice (TASK-154)').toBe(0);
    await standing(page);
    const before = await controls(page);
    await shot(page, `${kind}-${device.name}-${zoom}-${phase}`);
    expect(before.notice, 'the notice is on the screen').toBeGreaterThan(0);
    expect(before.hidden, phase).toEqual([]);
    await savingLine(page, true);
    const after = await controls(page);
    expect(after.notice, 'the notice grew').toBeGreaterThan(before.notice);
    expect(after.hidden, `${phase}, saving`).toEqual([]);
    expect(after.hideAt, 'the screen does not move during a save').toBe(before.hideAt);
  }
});

// Short screens (review round 2). 360x560 is a 360x640 phone with the browser's bars, 1280x600 a small laptop, 640x450 a 1280x900 window at
// 200% browser zoom. Measured as the screen opens, before anyone scrolls. "Unconfirmed" is the app's own notice when the server does not answer.
const SHORT = [[360, 560], [360, 616], [360, 640], [1280, 600], [640, 450]];
const unanswered = page => page.evaluate(() => { window.__timeAckDropPatch = true; });
const unconfirmed = page => expect(page.locator('#status-dock')).toContainText('Accounting is unconfirmed', { timeout: 15000 });
async function expectControls(page, state, names) {
  await settled(page);
  let seen = await controls(page);
  // A line of the app's own can arrive in the very moment of measuring; the screen makes room before that frame is drawn. So look once more.
  if (seen.hidden.length) { await settled(page); seen = await controls(page); }
  // TASK-154: with nothing to say there is no notice.
  const stands = await page.evaluate(() => !document.getElementById('focus-recovery-status').hidden);
  if (['work', 'Break'].includes(state) && !stands) expect(seen.notice, `${state}: no notice`).toBe(0);
  else expect(seen.notice, `${state}: the notice is on the screen`).toBeGreaterThan(0);
  expect(seen.hidden, state).toEqual([]);
  expect(await screen(page).evaluate(el => el.scrollTop), `${state}: not scrolled`).toBe(0);
  for (const name of names) expect(await button(page, name).evaluate(el => { const box = el.getBoundingClientRect(); return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === el; }), `${state}: ${name} takes a tap`).toBe(true);
}
const WORK = ['Hide · keep running', 'Exit'], BREAK = ['Skip break', ...WORK];
for (const [width, height] of SHORT) for (const kind of ['regular', 'learning']) test(`${width}x${height}, ${kind} run: Hide, Exit and Skip break are clear without scrolling, with no line, "Saving…" and an unconfirmed save`, async ({ page }) => {
  await openApp(page, { size: { width, height }, sessions: [prepared('s-ready', 1)] });
  await begin(page, kind === 'regular' ? await addItem(page, 'Laundry') : await learningItem(page), kind === 'regular' ? 'Start Focus' : 'Start session');
  const notSaving = () => page.waitForFunction(() => !/Saving/.test(document.getElementById('status-dock').innerText));
  await savingLine(page, false); await notSaving();
  await expectControls(page, 'work', WORK);
  await savingLine(page, true);
  await expectControls(page, 'work, saving', WORK);
  await savingLine(page, false);
  await toBreak(page); await notSaving();
  if (kind === 'learning') await closeReflection(page);
  await expectControls(page, 'Break', BREAK);
  await shot(page, `short-${width}x${height}-${kind}-break`);
  await savingLine(page, true);
  await expectControls(page, 'Break, saving', BREAK);
  await savingLine(page, false);
  await unanswered(page);
  await page.evaluate(() => { void skipBreak(); });
  await unconfirmed(page);
  await expectControls(page, 'Skip break not confirmed', await button(page, 'Skip break').isVisible() ? BREAK : WORK);
});
for (const [width, height] of SHORT) test(`${width}x${height}: the end of a run that is not confirmed leaves Hide and Exit clear`, async ({ page }) => {
  await openApp(page, { size: { width, height } });
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  await unanswered(page);
  await page.clock.setFixedTime(await page.evaluate(() => focusStartTime + pomodoroWorkMin * 60000 + 1000));
  await page.evaluate(() => { void endWorkSession(); });
  await unconfirmed(page);
  await expectControls(page, 'unconfirmed', WORK);
  await shot(page, `short-${width}x${height}-unconfirmed`);
});
test('360x560, Break: music and volume reached with Tab are not under Skip break, Hide and Exit', async ({ page }) => {
  await openApp(page, { size: { width: 360, height: 560 } });
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus'); await toBreak(page);
  for (const key of ['Tab', 'Shift+Tab']) {
    const seen = new Set();
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press(key); await settled(page);
      const stop = await page.evaluate(() => { const el = document.activeElement, box = el.getBoundingClientRect(); return { id: el.id, inFocus: !!el.closest('#focus-overlay') && el.id !== 'focus-overlay', top: [0.1, 0.5, 0.9].every(at => { const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height * at); return hit === el || el.contains(hit); }) }; });
      if (stop.inFocus) { seen.add(stop.id); expect(stop, `${key} ${stop.id}`).toMatchObject({ top: true }); }
    }
    expect([...seen]).toEqual(expect.arrayContaining(['focus-playlist-btn', 'focus-vol-slider', 'focus-start-btn', 'focus-hide-btn']));
  }
});
// The text itself twice as large, as Android's text size does it. A larger html font size does not change a regular run, which is sized in px.
const doubleText = page => page.evaluate(() => {
  const all = [...document.querySelectorAll('#focus-overlay *, #status-dock, #status-dock *')];
  for (const el of all) if (el.dataset.ownSize !== undefined) el.style.fontSize = el.dataset.ownSize;
  for (const [el, px] of all.map(el => [el, parseFloat(getComputedStyle(el).fontSize)])) { el.dataset.ownSize ??= el.style.fontSize; el.style.fontSize = `${px * 2}px`; }
});
for (const [width, height] of [[360, 740], [360, 560], [1280, 900], [640, 450]]) test(`${width}x${height}, text twice as large, regular run: Hide, Exit and Skip break are clear of the notice and of each other`, async ({ page }) => {
  await openApp(page, { size: { width, height } });
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  for (const phase of ['work', 'break']) {
    if (phase === 'break') await toBreak(page);
    await quiet(page); await standing(page); await doubleText(page);
    expect(await page.locator('#focus-hide-btn').evaluate(el => getComputedStyle(el).fontSize)).toBe('24px');
    await expectControls(page, phase, phase === 'break' ? BREAK : WORK);
    if (phase === 'break') expect(await page.evaluate(() => document.getElementById('focus-hide-btn').getBoundingClientRect().top - document.getElementById('focus-start-btn').getBoundingClientRect().bottom), 'one below the other').toBeGreaterThan(0);
  }
});

test('phone: a notice as tall as it gets still leaves every Focus control within reach', async ({ page }) => {
  await openApp(page, { size: PHONE.size });
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  await toBreak(page);
  await page.evaluate(() => { document.getElementById('status-dock').prepend(Object.assign(document.createElement('div'), { className: 'time-ack-status', textContent: 'Long notice. '.repeat(120), style: 'position:static;transform:none;width:100%' })); });
  await settled(page);
  for (const name of ['Skip break', 'Hide · keep running', 'Exit']) {
    await button(page, name).focus();
    expect(await keyboard(page), name).toMatchObject({ on: 'focus', inView: true, clear: true });
  }
  await screen(page).evaluate(el => { el.scrollTop = 0; });
  expect(await page.locator('#focus-phase-label').evaluate(el => el.getBoundingClientRect().top), 'nothing is cut off at the top').toBeGreaterThanOrEqual(0);
});

test('a "Saving…" shorter than a frame leaves no room reserved when Focus changes in the same moment', async ({ page }) => {
  await openApp(page, { size: PHONE.size });
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  await quiet(page);
  const reserved = () => page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const dock = document.getElementById('status-dock');
    return Math.round(parseFloat(document.documentElement.style.getPropertyValue('--status-dock-h')) - (innerHeight - dock.getBoundingClientRect().top) - 8);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(async () => {
    const line = Object.assign(document.createElement('div'), { className: 'time-ack-status', textContent: 'Saving…', style: 'position:static;transform:none;width:100%' });
    document.getElementById('status-dock').prepend(line);
    document.getElementById('focus-overlay').classList.add('open'); // every accounting delivery does this again
    await Promise.resolve(); await Promise.resolve();
    line.remove(); resolve();
  })));
  expect(await reserved()).toBeLessThanOrEqual(1);
});

/** My Day with a hidden running session, so with a notice. */
async function myDay(page, size) {
  await openApp(page, { size });
  const id = await addItem(page, 'Laundry');
  for (const title of ['Dishes', 'Email', 'Groceries']) await addItem(page, title);
  await begin(page, id, 'Start Focus');
  await button(page, 'Hide · keep running').click();
  await expect(screen(page)).not.toHaveClass(/open/);
  await drain(page); await openAgenda(page);
  await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' });
  await page.waitForTimeout(1100);
  await quiet(page);
  await savingLine(page, false);
}
const at = page => page.evaluate(() => ({ page: Math.round(scrollY), under: Math.round(document.activeElement.getBoundingClientRect().bottom - document.getElementById('status-dock').getBoundingClientRect().top), keyboard: document.activeElement.matches(':focus-visible'), name: document.activeElement.textContent.trim().slice(0, 20) || document.activeElement.id }));
const justAboveNotice = page => page.evaluate(() => scrollBy(0, document.activeElement.getBoundingClientRect().bottom - document.getElementById('status-dock').getBoundingClientRect().top + 4));

for (const device of [PC, PHONE]) test(`${device.name}, My Day: a control reached with Tab moves clear when a background save makes the notice taller`, async ({ page }) => {
  await myDay(page, device.size);
  await row(page, await page.evaluate(() => PlanAuthority.rawItems(PlanAuthority.current()).find(item => item.task === 'Dishes').id)).locator('.command-card > summary').focus();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  await justAboveNotice(page);
  const before = await at(page);
  expect(before).toMatchObject({ keyboard: true, under: -4 });
  await savingLine(page, true);
  await shot(page, `my-day-tab-${device.name}`);
  const after = await at(page);
  console.log(`[TASK-101] My Day ${device.name} Tab: covered by ${after.under} px, page moved ${after.page - before.page} px`);
  expect(after.name).toBe(before.name);
  expect(after.under, 'the control is clear of the notice').toBeLessThanOrEqual(1);
  // Someone who scrolled on, away from that control, is not pulled back to it.
  await savingLine(page, false);
  await page.mouse.move(100, 300);
  await page.mouse.wheel(0, -5000);
  await page.waitForFunction(() => scrollY === 0);
  await savingLine(page, true);
  expect((await at(page)).page).toBe(0);
});

test('My Day, real Tab presses with smooth scrolling: the Capture field stops clear of the notice, and stays clear during a save', async ({ page }) => {
  await openApp(page, { size: PHONE.size });
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  await button(page, 'Hide · keep running').click();
  await expect(screen(page)).not.toHaveClass(/open/);
  await drain(page); await standing(page);
  const field = page.locator('#command-capture-text');
  for (let i = 0; i < 40 && !(await field.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  const under = () => at(page).then(place => place.under);
  await expect(field).toBeFocused();
  await expect.poll(under, { message: 'clear once the page has scrolled' }).toBeLessThanOrEqual(1);
  await page.waitForTimeout(500);
  await quiet(page);
  expect(await under()).toBeLessThanOrEqual(1);
  await savingLine(page, true);
  await expect.poll(under, { message: 'clear of the taller notice' }).toBeLessThanOrEqual(1);
});

// The browser moves the page to a field reached with Tab by itself, and that move can end after the app's own. Seen on the test machines: only the
// line of the caret in view, the field 13 px under the notice, for good (TASK-139). Here that late move is made on purpose, every time.
const lateMove = page => page.evaluate(() => {
  const field = document.getElementById('command-capture-text'), under = () => Math.round(field.getBoundingClientRect().bottom - document.getElementById('status-dock').getBoundingClientRect().top);
  const frames = async n => { while (n--) await new Promise(resolve => requestAnimationFrame(resolve)); };
  field.addEventListener('focus', async () => {
    await frames(3); // the app moves in the first frame
    window.addEventListener('scrollend', () => { globalThis.__lateMoveEnded = under(); }, { capture: true, once: true });
    scrollBy(0, under() - 13);
  }, { once: true });
});
const tabTo = async (page, control) => { for (let i = 0; i < 60 && !(await control.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press('Tab'); await expect(control).toBeFocused(); };
for (const device of [PC, PHONE]) for (const motion of ['no-preference', 'reduce']) test(`${device.name}, motion ${motion}: the browser's own scroll ends after the app's, and the Capture field still ends up clear of the notice`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: motion });
  await openApp(page, { size: device.size });
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  await button(page, 'Hide · keep running').click();
  await expect(screen(page)).not.toHaveClass(/open/);
  await drain(page); await standing(page);
  const field = page.locator('#command-capture-text');
  await field.evaluate(el => el.closest('details')?.setAttribute('open', ''));
  await lateMove(page);
  await tabTo(page, field);
  await expect.poll(() => page.evaluate(() => globalThis.__lateMoveEnded), { message: 'the late move left the field under the notice' }).toBe(13);
  const under = () => at(page).then(place => place.under);
  await expect.poll(under, { message: 'clear of the notice again' }).toBeLessThanOrEqual(1);
  await page.waitForTimeout(500);
  expect(await under(), 'and it stays so').toBeLessThanOrEqual(1);
  await shot(page, `late-move-${device.name}-${motion}`);
  // Someone who then scrolls on, until the notice covers half of the field, is left there.
  const before = await at(page);
  await page.mouse.move(100, 300);
  await page.mouse.wheel(0, before.under - 20);
  await expect.poll(under).toBeGreaterThan(10);
  await page.waitForTimeout(700);
  expect((await at(page)).page, 'not pulled back').toBe(before.page + before.under - 20);
});

test('My Day: a page that a control moves by itself, pressed with Enter or Space, is not pulled back to that control', async ({ page }) => {
  await myDay(page, PHONE.size);
  await page.evaluate(() => {
    const go = Object.assign(document.createElement('button'), { id: 'test-go', textContent: 'Go' });
    go.onclick = () => scrollBy(0, go.getBoundingClientRect().bottom - document.getElementById('status-dock').getBoundingClientRect().top - 13);
    document.getElementById('timeline-anytime').prepend(go);
  });
  for (const key of ['Enter', 'Space']) {
    await page.locator('#test-go').evaluate(el => el.focus({ preventScroll: true }));
    await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#test-go')).toBeFocused();
    await settled(page);
    await page.evaluate(() => { scrollBy(0, 60); }); await page.waitForTimeout(200);
    await page.keyboard.press(key);
    await expect.poll(() => at(page).then(place => place.under), { message: key }).toBe(13);
    await page.waitForTimeout(500);
    expect((await at(page)).under, key).toBe(13);
  }
});

test.describe('touch', () => {
  test.use({ hasTouch: true });
  test('phone, My Day: a scroll that ends with the tapped Capture field under the notice does not move the page', async ({ page }) => {
    await myDay(page, PHONE.size);
    const field = page.locator('#command-capture-text');
    await field.evaluate(el => scrollBy(0, el.getBoundingClientRect().top - 250));
    await field.tap();
    await expect(field).toBeFocused();
    await page.evaluate(() => scrollBy(0, document.activeElement.getBoundingClientRect().bottom - document.getElementById('status-dock').getBoundingClientRect().top - 13));
    const before = await at(page);
    expect(before).toMatchObject({ under: 13, keyboard: true });
    await page.waitForTimeout(500);
    expect((await at(page)).page).toBe(before.page);
  });
  for (const target of ['summary', 'text field']) test(`phone, My Day: a tapped ${target} does not move the page when a background save makes the notice taller`, async ({ page }) => {
    await myDay(page, PHONE.size);
    let control = page.locator('.command-card > summary', { hasText: 'Dishes' }).first();
    if (target === 'text field') {
      await page.evaluate(() => { const field = Object.assign(document.createElement('input'), { id: 'test-field' }); document.getElementById('timeline-anytime').prepend(field); });
      control = page.locator('#test-field');
    }
    await control.evaluate(el => scrollBy(0, el.getBoundingClientRect().top - 250));
    await control.tap();
    await settled(page);
    expect(await control.evaluate(el => el === document.activeElement)).toBe(true);
    await justAboveNotice(page);
    const before = await at(page);
    await savingLine(page, true);
    const after = await at(page);
    expect(after.under, 'the notice reaches the tapped control').toBeGreaterThan(0);
    expect(after.page, 'the page did not move').toBe(before.page);
  });
});

for (const kind of ['regular', 'learning']) test(`${kind} run by keyboard: Start goes into Focus, Tab stays there, Hide and Exit come back to My Day`, async ({ page }) => {
  await openApp(page, { sessions: [prepared('s-ready', 1)] });
  const id = kind === 'regular' ? await addItem(page, 'Laundry') : await learningItem(page), title = kind === 'regular' ? /Laundry/ : /Study tool use/;
  await openCard(page, id);
  await row(page, id).getByRole('button', { name: kind === 'regular' ? 'Start Focus' : 'Start session', exact: true }).focus();
  await page.keyboard.press('Enter');
  await inWork(page); await drain(page);
  await inFocus(page);
  await expect(page.getByRole('dialog', { name: 'Focus', exact: true })).toBeVisible();
  await expect(page.locator('#desktop-layout').getByRole('button'), 'My Day is out of reach for screen readers').toHaveCount(0);
  await page.keyboard.press('Tab');
  expect((await keyboard(page)).on, 'one Tab press').toBe('focus');
  await expectKeyboardStays(page);
  await button(page, 'Hide · keep running').focus();
  await page.keyboard.press('Enter');
  await expect(screen(page)).not.toHaveClass(/open/);
  await onMyDay(page, /^Open focus$/);
  await page.keyboard.press('Enter');
  await expect(screen(page)).toHaveClass(/open/);
  await inFocus(page);
  await button(page, 'Exit').focus();
  await page.keyboard.press('Enter'); // openApp accepts the question
  await expect(screen(page)).not.toHaveClass(/open/);
  await drain(page);
  await onMyDay(page, title);
});

// Every way out of Focus (review round 2): the keyboard ends on a control of My Day that is really there, and never in the closed screen.
/** "Open focus", the task's own row or the My Day tab: not just the first button of the page, and not "Start" of the next task. */
const SENSIBLE = '[data-plan-item-id], #household-timer, #nav-today';
const closeAgenda = page => page.evaluate(() => { for (let el = document.getElementById('timeline-anytime'); el; el = el.parentElement) if (el.tagName === 'DETAILS') el.open = false; });
async function expectOut(page) {
  await expect(screen(page)).not.toHaveClass(/open/);
  await page.evaluate(() => { document.getElementById('focus-hide-btn').focus(); });
  expect((await keyboard(page)).on, 'a control of the closed screen does not take the keyboard').not.toBe('focus');
  await drain(page);
  await page.waitForTimeout(1300);
  const there = await page.evaluate(sensible => ({ sensible: !!document.activeElement.closest(sensible), really: document.activeElement.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }), focused: document.activeElement.matches(':focus') }), SENSIBLE);
  expect({ ...await keyboard(page), ...there }).toMatchObject({ on: 'my-day', sensible: true, shown: true, really: true, focused: true });
  for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i < 12; i++) { await page.keyboard.press(key); expect((await keyboard(page)).on, `${key} ${i + 1}`).not.toBe('focus'); }
}
async function start(page, { kind = 'regular', reload = false } = {}) {
  await openApp(page, { sessions: [prepared('s-ready', 1)] });
  await begin(page, kind === 'regular' ? await addItem(page, 'Laundry') : await learningItem(page), kind === 'regular' ? 'Start Focus' : 'Start session');
  if (reload) { await page.reload(); await ready(page); await expect(screen(page)).toHaveClass(/open/); await inFocus(page); }
}
/** Presses a Focus control with the keyboard or the mouse; its question is accepted once, and none may come after that. */
async function leaveBy(page, how, name) {
  if (how === 'mouse') await button(page, name).click();
  else { await button(page, name).focus(); await page.keyboard.press('Enter'); }
  await expect(screen(page)).not.toHaveClass(/open/);
}
for (const how of ['keyboard', 'mouse']) {
  for (const kind of ['regular', 'learning']) test(`Exit by ${how} after a reload, ${kind} run, agenda closed: the keyboard leaves Focus, and Enter asks and starts nothing`, async ({ page }) => {
    await start(page, { kind, reload: true });
    await leaveBy(page, how, 'Exit');
    await drain(page); await page.waitForTimeout(1300);
    const asked = []; page.removeAllListeners('dialog'); page.on('dialog', dialog => { asked.push(dialog.message()); return dialog.dismiss(); });
    expect((await keyboard(page)).on).toBe('my-day');
    await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    expect(asked).toEqual([]);
    expect(await page.evaluate(() => isFocusSessionRunning() || running), 'a second Enter starts nothing').toBe(false);
    await expectOut(page);
  });
  test(`Exit by ${how}, agenda closed again during the run`, async ({ page }) => { await start(page); await closeAgenda(page); await leaveBy(page, how, 'Exit'); await expectOut(page); });
  test(`Hide by ${how} after a reload`, async ({ page }) => { await start(page, { reload: true }); await leaveBy(page, how, 'Hide · keep running'); await expectOut(page); });
  test(`Exit by ${how} in the Break, agenda closed`, async ({ page }) => { await start(page); await toBreak(page); await closeAgenda(page); await leaveBy(page, how, 'Exit'); await expectOut(page); });
  test(`Exit by ${how} before any Start`, async ({ page }) => { await openApp(page); await page.evaluate(() => enterFocusMode()); await expect(page.locator('#focus-task-input')).toBeFocused(); await leaveBy(page, how, 'Exit'); await expectOut(page); });
}
test('the run ends after a reload and nobody pressed Exit', async ({ page }) => { await start(page, { reload: true }); await page.evaluate(() => confirmExitFocus()); await expectOut(page); });
test('the run ends on another device after a reload', async ({ page }) => {
  await start(page);
  const timer = () => page.evaluate(room => __fbTest.get(`rooms/${room}/timer`), ROOM), write = value => page.evaluate(([room, value]) => __fbTest.remoteWrite(`rooms/${room}/timer`, { ...value, updatedAt: Date.now() }), [ROOM, value]);
  const running = await timer();
  await page.evaluate(() => confirmExitFocus()); await drain(page); await page.waitForTimeout(1100);
  const idle = await timer();
  await page.evaluate(() => document.activeElement.blur());
  await write({ ...running, ownerDeviceId: 'other-device', updatedBy: 'other-device' });
  await expect(screen(page)).toHaveClass(/open/);
  await page.reload(); await ready(page); await expect(screen(page)).toHaveClass(/open/); await inFocus(page);
  await write(idle);
  await expectOut(page);
});
// Opened over Focus with the keyboard in it, closed after the run ended: it gives the keyboard back to a screen that is gone.
const OVER = {
  'Plan tomorrow': [page => page.evaluate(() => openPlanTomorrow()), page => page.evaluate(() => document.querySelector('#plan-tomorrow-overlay [data-pt="close"], #plan-tomorrow-overlay .pt-close, #plan-tomorrow-overlay button').click()), '#plan-tomorrow-title'],
  'a dialog': [page => page.evaluate(() => document.getElementById('nav-more-dialog').showModal()), page => page.keyboard.press('Escape'), '#nav-more-dialog button >> nth=0'],
  'a dialog a script adds and removes': [page => page.evaluate(() => { const dialog = document.createElement('dialog'); dialog.id = 'test-dialog'; dialog.innerHTML = '<button type="button">OK</button>'; document.body.append(dialog); dialog.showModal(); }), page => page.evaluate(() => document.getElementById('test-dialog').remove()), '#test-dialog button'],
  'log past': [page => page.evaluate(() => document.getElementById('retro-overlay').classList.add('open')), page => page.evaluate(() => closeModal('retro-overlay')), '#retro-start'],
  'crash recovery': [page => page.evaluate(() => { document.getElementById('recovery-overlay').style.display = 'flex'; }), page => page.evaluate(() => { document.getElementById('recovery-overlay').style.display = 'none'; }), '#recovery-overlay button >> nth=1'],
};
for (const [name, [open, close, inside]] of Object.entries(OVER)) test(`${name} closed after the run ended: the keyboard goes to My Day, and not before`, async ({ page }) => {
  await start(page, { reload: true });
  await button(page, 'Exit').focus();
  await open(page);
  await page.locator(inside).focus();
  await page.evaluate(() => confirmExitFocus()); await drain(page);
  await expect(screen(page)).not.toHaveClass(/open/);
  await page.waitForTimeout(1300);
  await expect(page.locator(inside), 'what is above keeps the keyboard').toBeFocused();
  await page.evaluate(() => document.activeElement.blur()); // a click on its empty part
  await page.waitForTimeout(500);
  expect(['none', 'my-day'].indexOf((await keyboard(page)).on), 'nothing behind it takes the keyboard').not.toBe(1);
  await close(page);
  await expectOut(page);
});
test('after a dialog closed, a field the user goes to keeps the keyboard and the page stays', async ({ page }) => {
  await start(page, { reload: true });
  await page.evaluate(() => document.getElementById('nav-more-dialog').showModal());
  await page.evaluate(() => confirmExitFocus()); await drain(page);
  await page.keyboard.press('Escape');
  const field = page.locator('#command-capture-text');
  await field.click();
  // The browser itself may bring the caret above the notice, so the app's own scrolling is what counts.
  await page.evaluate(() => { window.__scrolled = 0; const real = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (...args) { window.__scrolled++; return real.apply(this, args); }; });
  await page.keyboard.type('buy milk and eggs', { delay: 80 });
  await expect(field).toBeFocused(); await expect(field).toHaveValue('buy milk and eggs');
  expect(await page.evaluate(() => window.__scrolled), 'the app does not move the page').toBe(0);
});
test('what Focus hides, and Focus when it closes, is out of reach in the same moment', async ({ page }) => {
  await start(page);
  // Every control that still takes the keyboard straight after the class changes, before any frame is drawn.
  const reachable = (open, inside) => page.evaluate(([open, inside]) => {
    document.activeElement.blur();
    document.getElementById('focus-overlay').classList.toggle('open', open);
    return [...document.querySelectorAll(inside)].filter(el => { el.focus({ preventScroll: true }); return document.activeElement === el; }).map(el => el.id || el.className || el.textContent.trim().slice(0, 20));
  }, [open, inside]);
  const stops = area => ['button', 'a[href]', 'input', 'select', 'textarea', 'summary', '[tabindex]'].map(kind => `${area} ${kind}`).join(', ');
  expect(await reachable(false, `#focus-overlay, ${stops('#focus-overlay')}`)).toEqual([]);
  await page.waitForTimeout(500);
  expect((await reachable(false, stops('#desktop-layout'))).length, 'My Day can be used').toBeGreaterThan(3);
  expect(await reachable(true, [stops('#desktop-layout'), stops('.nav'), stops('.overlay:not(.open)'), stops('.quicklog-overlay:not(.open)')].join(', '))).toEqual([]);
});
test('phone: the ring around "Open focus" is whole after Hide by keyboard', async ({ page }) => {
  await openApp(page, { size: PHONE.size });
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  await openAgenda(page); await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }));
  await leaveBy(page, 'keyboard', 'Hide · keep running');
  await onMyDay(page, /^Open focus$/);
  const ring = await page.evaluate(() => { const el = document.activeElement, style = getComputedStyle(el); return { visible: el.matches(':focus-visible'), room: el.getBoundingClientRect().top - (parseFloat(style.outlineWidth) || 0) - (parseFloat(style.outlineOffset) || 0) }; });
  expect(ring.visible).toBe(true);
  expect(ring.room).toBeGreaterThanOrEqual(0);
});

test('saying no to the Exit question leaves the keyboard on Exit', async ({ page }) => {
  await openApp(page);
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  page.removeAllListeners('dialog'); page.on('dialog', dialog => dialog.dismiss());
  await button(page, 'Exit').focus();
  await page.keyboard.press('Enter');
  await expect(screen(page)).toHaveClass(/open/);
  expect(await keyboard(page)).toMatchObject({ on: 'focus', name: 'Exit' });
});

test('Focus mode without a task: Start, the end of the run, Skip break, the end of a Break and a reload keep the keyboard in Focus', async ({ page }) => {
  test.setTimeout(60000); // three times all the way round with real Tab presses
  await openApp(page);
  await page.evaluate(() => { if (_pomodoroAutoStart) togglePomodoroAutoStart(); return enterFocusMode(); });
  await expect(page.locator('#focus-task-input')).toBeFocused();
  await expectKeyboardStays(page);
  await page.waitForTimeout(800); // late browser autofill is cleared once, 800 ms after a load (index.html)
  await page.locator('#focus-task-input').fill('Laundry');
  await button(page, 'Start').focus();
  await page.keyboard.press('Enter');
  await inWork(page); await drain(page);
  await inFocus(page);
  await toBreak(page);
  await inFocus(page);
  await expectKeyboardStays(page);
  await button(page, 'Skip break').focus();
  await page.keyboard.press('Enter');
  await inWork(page); await drain(page);
  await inFocus(page);
  await toBreak(page);
  await page.clock.setFixedTime(await page.evaluate(() => pomodoroPhaseStartedAt + pomodoroBreakMin * 60000 + 1000));
  await page.evaluate(() => endPomodoroBreak());
  await expect(button(page, 'Start next session')).toBeVisible();
  await drain(page);
  await inFocus(page);
  await button(page, 'Start next session').focus();
  await page.keyboard.press('Enter');
  await inWork(page); await drain(page);
  await inFocus(page);
  await page.reload(); await ready(page);
  await expect(screen(page)).toHaveClass(/open/);
  await inFocus(page);
  await expectKeyboardStays(page);
});

test('a run on another device: the keyboard goes into its screen and back to the field it was in, with what was typed', async ({ page }) => {
  await openApp(page);
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  const timer = () => page.evaluate(room => __fbTest.get(`rooms/${room}/timer`), ROOM);
  const running = await timer();
  await page.evaluate(() => confirmExitFocus()); await drain(page);
  await expect(screen(page)).not.toHaveClass(/open/);
  await page.waitForTimeout(1100);
  const idle = await timer();
  const write = value => page.evaluate(([room, value]) => __fbTest.remoteWrite(`rooms/${room}/timer`, { ...value, updatedAt: Date.now() }), [ROOM, value]);
  await openAgenda(page);
  await page.evaluate(() => document.querySelector('[data-pc-action="open-item-form"]').click());
  const field = page.locator('#pc-task-form [name="title"]');
  await field.focus();
  await page.keyboard.type('half a thought');
  await write({ ...running, ownerDeviceId: 'other-device', updatedBy: 'other-device' });
  await expect(screen(page)).toHaveClass(/open/);
  await inFocus(page);
  await expectKeyboardStays(page);
  await write(idle);
  await expect(screen(page)).not.toHaveClass(/open/);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('half a thought');
});

// Everything the app can show above Focus. Each is opened over a running session; its own control must take the keyboard and a click.
const ABOVE = {
  'crash recovery': [() => { document.getElementById('recovery-overlay').style.display = 'flex'; }, '#recovery-overlay button >> nth=1'],
  'sign-in': [() => { document.getElementById('signin-overlay').style.display = 'flex'; }, '#signin-overlay button >> nth=0'],
  'check-in': [() => { document.getElementById('quicklog-overlay').classList.add('open'); }, '#quicklog-overlay input:visible >> nth=0'],
  'log past': [() => { document.getElementById('retro-overlay').classList.add('open'); }, '#retro-start'],
  'focus blocker': [() => showFocusBlocker(), '.fbo-return'],
  'week share (inside My Day)': [() => { showView('week'); document.getElementById('week-share-overlay').classList.add('open'); }, '#week-share-overlay button >> nth=0'],
  'partner view (inside My Day)': [() => { showView('today'); document.querySelectorAll('.view').forEach(view => view.contains(document.getElementById('partner-view-screen')) && view.classList.add('active')); const el = document.getElementById('partner-view-screen'); el.hidden = false; el.innerHTML = '<button type="button">Close partner view</button>'; }, '#partner-view-screen button'],
  'Undo notice (inside My Day)': [() => { document.getElementById('view-today').insertAdjacentHTML('beforeend', '<div class="pc-completion-toast" role="status"><span>Done</span><button type="button">Undo</button></div>'); }, '.pc-completion-toast button'],
  'plan tomorrow': [() => openPlanTomorrow(), '#plan-tomorrow-overlay button:visible >> nth=0'],
  'a dialog inside My Day': [() => document.getElementById('routine-manager').showModal(), '#routine-manager button >> nth=0'],
  'the More menu': [() => document.getElementById('nav-more-dialog').showModal(), '#nav-more-dialog button >> nth=0'],
  'a dialog a script adds': [() => { const dialog = document.createElement('dialog'); dialog.id = 'test-dialog'; dialog.innerHTML = '<button type="button">OK</button>'; document.body.append(dialog); dialog.showModal(); }, '#test-dialog button'],
  'the notice\'s own button': [() => { const button = Object.assign(document.createElement('button'), { id: 'test-review', textContent: 'Review' }); const line = document.getElementById('time-ack-status'); globalThis.renderTimeAckStatus = () => {}; line.hidden = false; line.append(button); }, '#test-review'],
};
for (const [name, [show, control]] of Object.entries(ABOVE)) test(`above Focus, still usable: ${name}`, async ({ page }) => {
  await openApp(page);
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  await page.evaluate(show);
  const target = page.locator(control);
  await expect(target).toBeVisible();
  await target.focus();
  await expect(target, 'takes the keyboard').toBeFocused();
  await target.evaluate(el => { window.__clicked = 0; el.addEventListener('click', event => { window.__clicked++; event.preventDefault(); event.stopImmediatePropagation(); }, true); });
  await target.click({ timeout: 3000 });
  expect(await page.evaluate(() => window.__clicked), 'takes a click').toBe(1);
  await expect(target, 'Focus does not take the keyboard back').toBeFocused();
});

test('Plan tomorrow open over Focus while the run ends elsewhere: both close and My Day works again', async ({ page }) => {
  await openApp(page);
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  await page.evaluate(() => openPlanTomorrow());
  await expect(page.locator('#plan-tomorrow-title')).toBeFocused();
  await page.evaluate(() => confirmExitFocus()); await drain(page);
  await expect(screen(page)).not.toHaveClass(/open/);
  await page.waitForTimeout(1100);
  await expect(page.locator('#plan-tomorrow-title'), 'the keyboard stays in Plan tomorrow').toBeFocused();
  await page.evaluate(() => document.querySelector('#plan-tomorrow-overlay [data-pt="close"], #plan-tomorrow-overlay .pt-close, #plan-tomorrow-overlay button').click());
  await expect(page.locator('#plan-tomorrow-overlay')).not.toHaveClass(/open/);
  expect(await page.evaluate(() => document.getElementById('desktop-layout').inert)).toBe(false);
  await expect(page.locator('#nav-today')).toBeVisible();
  await page.locator('#nav-today').click();
});

// ── TASK-106: small faults left by the reviews of TASK-101 ──
const boxes = page => page.evaluate(() => {
  const box = el => { const b = el.getBoundingClientRect(); return b.width && b.height ? { name: el.id || el.textContent.trim(), left: b.left, right: b.right, top: b.top, bottom: b.bottom } : null; };
  const all = selector => [...document.querySelectorAll(selector)].map(box).filter(Boolean), hide = document.getElementById('focus-hide-btn');
  return { clock: box(document.getElementById('focus-countdown')), controls: [document.getElementById('focus-start-btn'), hide, hide.nextElementSibling].map(box).filter(Boolean),
    notice: box(document.getElementById('status-dock')), noticeButtons: all('#status-dock button'), toast: box(document.getElementById('toast')) };
});
const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
for (const [width, height] of [[568, 320], [740, 360]]) for (const kind of ['regular', 'learning']) test(`${width}x${height}, ${kind} run: the Break clock is in view without scrolling, clear of Skip break, Hide, Exit and the notice`, async ({ page }) => {
  await openApp(page, { size: { width, height }, sessions: [prepared('s-ready', 1)] });
  await begin(page, kind === 'regular' ? await addItem(page, 'Laundry') : await learningItem(page), kind === 'regular' ? 'Start Focus' : 'Start session');
  await toBreak(page);
  if (kind === 'learning') await closeReflection(page);
  let hideAt;
  for (const saving of [false, true]) {
    await savingLine(page, saving);
    if (!saving) { await quiet(page); await standing(page); }
    await expectControls(page, saving ? 'Break, saving' : 'Break', BREAK);
    const at = await boxes(page);
    await shot(page, `clock-${width}x${height}-${kind}${saving ? '-saving' : ''}`);
    expect(at.controls).toHaveLength(3);
    expect(at.clock.top).toBeGreaterThanOrEqual(0);
    for (const other of [...at.controls, at.notice]) expect(overlap(at.clock, other), `the clock and ${other.name}`).toBe(false);
    expect(overlap(at.controls[0], at.controls[1]) || overlap(at.controls[0], at.controls[2]), 'the controls are clear of each other').toBe(false);
    expect(at.controls[1].top, 'nothing moves during a save').toBe(hideAt ??= at.controls[1].top);
  }
});
for (const [width, height] of [[360, 640], [1280, 900], [568, 320]]) test(`${width}x${height}, regular run: a short message covers neither the notice and its buttons nor a Focus control or the clock`, async ({ page }) => {
  await openApp(page, { size: { width, height } });
  await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
  for (const phase of ['work', 'break']) {
    if (phase === 'break') await toBreak(page);
    for (const saving of [false, true]) {
      await savingLine(page, saving);
      if (!saving) { await quiet(page); await standing(page); }
      await page.evaluate(() => { // the notice's own buttons (Check now, Try again) stand in its lines
        if (!document.getElementById('test-action')) [...document.querySelectorAll('#status-dock > *')].find(line => line.getClientRects().length && line.id !== 'test-saving').append(Object.assign(document.createElement('button'), { id: 'test-action', textContent: 'Check now' }));
        showToast('Accounting retained: inspection-unconfirmed');
        clearTimeout(_toastTimer); // it stays for the check, also on a slow computer
      });
      await page.waitForTimeout(300);
      await expect(page.locator('#toast')).toHaveClass(/show/);
      const at = await boxes(page);
      await shot(page, `message-${width}x${height}-${phase}${saving ? '-saving' : ''}`);
      expect(at.noticeButtons.length).toBeGreaterThan(0);
      for (const other of [at.notice, ...at.noticeButtons, ...at.controls, at.clock]) expect(overlap(at.toast, other), `the message and ${other.name}, ${phase}`).toBe(false);
      expect(at.toast.top).toBeGreaterThanOrEqual(0);
    }
  }
});
for (const height of [480, 568]) for (const kind of ['regular', 'learning']) test(`320x${height}, ${kind} run: no sideways scroll`, async ({ page }) => {
  await openApp(page, { size: { width: 320, height }, sessions: [prepared('s-ready', 1)] });
  await begin(page, kind === 'regular' ? await addItem(page, 'Laundry') : await learningItem(page), kind === 'regular' ? 'Start Focus' : 'Start session');
  const sideways = async () => {
    await page.mouse.move(160, 120); await page.mouse.wheel(60, 0); await page.waitForTimeout(250); // what a finger or a trackpad does
    return page.evaluate(() => [document.getElementById('focus-overlay').scrollLeft, document.documentElement.scrollWidth - innerWidth]);
  };
  expect(await sideways(), 'work').toEqual([0, 0]);
  // The longest clock: a work part of 100 minutes or more.
  await page.evaluate(() => { globalThis.__clock = document.getElementById('focus-countdown').textContent; document.getElementById('focus-countdown').textContent = '120:00'; });
  expect(await sideways(), '120:00').toEqual([0, 0]);
  expect(await page.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.getElementById('focus-countdown')); const box = range.getBoundingClientRect(); return box.left >= -1 && box.right <= innerWidth + 5; }), 'the clock is whole').toBe(true); // its last letter-spacing is empty
  await toBreak(page);
  if (kind === 'learning') await closeReflection(page);
  expect(await sideways(), 'Break').toEqual([0, 0]);
  await shot(page, `narrow-${height}-${kind}`);
});
for (const how of ['keyboard', 'mouse']) test(`the run ends elsewhere while the reflection sheet is open, closed by ${how}: ${how === 'keyboard' ? 'the task button that gets the keyboard is in view' : 'the page does not move'}`, async ({ page }) => {
  await openApp(page, { size: PHONE.size, sessions: [prepared('s-ready', 1)] });
  const id = await learningItem(page);
  await begin(page, id, 'Start session');
  await toBreak(page);
  const sheet = page.locator('dialog.learning-finish[open]');
  await expect(sheet).toBeVisible();
  await page.evaluate(() => confirmExitFocus()); await drain(page);
  await expect(screen(page)).not.toHaveClass(/open/);
  await page.waitForTimeout(1100);
  const finish = page.locator('[data-learning-finish]').first(); // the My Day card shows the task too, before the agenda
  await page.evaluate(() => { const at = document.getElementById('desktop-layout'); at.style.paddingBottom = '3000px'; scrollTo(0, document.documentElement.scrollHeight); });
  await expect(finish).not.toBeInViewport();
  let before = -1; // the page scrolls smoothly
  await expect.poll(async () => { const last = before; before = await page.evaluate(() => scrollY); return before === last; }).toBe(true);
  if (how === 'keyboard') await page.keyboard.press('Escape'); else await sheet.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(finish).toBeFocused();
  await page.waitForTimeout(1100);
  if (how === 'mouse') { expect(await page.evaluate(() => scrollY)).toBe(before); return; }
  await expect(finish).toBeFocused();
  // The page scrolls there smoothly, about 1.25 s for this distance: look at where it ends, not at a moment on the way.
  await expect.poll(() => keyboard(page)).toMatchObject({ on: 'my-day', shown: true, inView: true, clear: true });
});
test.describe('without the service worker', () => { // it would fetch the files out of reach of the test
  test.use({ serviceWorkers: 'block' });
  test('when no music file loads, Focus looks again after a pause, and not at all once the music is off', async ({ page }) => {
    await openApp(page);
    let asked = 0;
    await page.route(/\.mp3(\?|$)/, route => { asked++; return route.abort(); });
    await page.evaluate(() => { const real = window.setTimeout; window.__pauses = []; window.setTimeout = (run, ms, ...rest) => (ms === 30000 ? window.__pauses.push(run) : real(run, ms, ...rest)); });
    await begin(page, await addItem(page, 'Laundry'), 'Start Focus');
    const tracks = await page.evaluate(() => _LOFI_TRACKS.length), pauses = () => page.evaluate(() => window.__pauses.length);
    await expect.poll(pauses, { timeout: 30000 }).toBe(1);
    const first = asked;
    expect(first).toBeLessThanOrEqual(tracks + 1);
    await page.waitForTimeout(700);
    expect(asked, 'nothing more during the pause').toBe(first);
    await page.evaluate(() => { window.__pauses[0](); });
    await expect.poll(pauses, { message: 'the files are tried again', timeout: 30000 }).toBe(2);
    const second = asked;
    expect(second).toBeGreaterThan(first);
    await page.evaluate(() => { selectFocusMusicOff(); window.__pauses[1](); });
    await page.waitForTimeout(700);
    expect([asked, await pauses()]).toEqual([second, 2]);
  });
});
