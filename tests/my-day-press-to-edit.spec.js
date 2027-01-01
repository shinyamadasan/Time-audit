// TASK-150 - My Day: one press on a task opens its edit form at that task, and the form offers Regular, Learn or SOP in one row that
// closes after a press. The app is the real page; the account is synthetic and its accounting room is tests/ack-room.js.
// Set PRESS_TO_EDIT_SHOTS=<folder> to keep the screenshots.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ackRoom, ackReady } from './ack-room.js';
import { holdEvaluates } from './accounting-retained-action.js';
import { addLesson, addPhase, addStep, createLearningPlan } from '../learning-plan-model.js';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = 'press', ROOM = `uid_${UID}`, NOON = Date.parse('2026-12-10T12:00:00Z');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const PC = { width: 1280, height: 900 }, PHONE = { width: 360, height: 740 };
const LONG = 'Finish the video editing course, chapter twelve: colour grading and the export settings for every platform';
const SOPS = { schemaVersion: 1, sops: [{ id: 'sop1', title: 'Weekly review', steps: [{ id: 'st1', text: 'Clear inbox' }], updatedAt: NOON }], links: {}, runs: {} };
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

function learningPlan() {
  const id = value => ({ idGenerator: () => value, clock: () => '2026-10-01T10:00:00.000Z' });
  let plan = addPhase(createLearningPlan({ title: 'AI engineering' }, id('plan')), { title: 'Basics' }, id('phase'));
  plan = addLesson(plan, 'phase', { title: 'Tools' }, id('lesson'));
  plan = addStep(plan, 'lesson', { title: 'Write a tool definition' }, id('step-1'));
  return addStep(plan, 'lesson', { title: 'Handle tool errors' }, id('step-2'));
}
async function openApp(page, { size = PC, plans = [learningPlan()], sops = SOPS } = {}) {
  await page.setViewportSize(size);
  await page.route('https://**/*', route => route.abort());
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.addInitScript(skew => {
    const Real = Date; window.__skew = skew;
    window.Date = class Date extends Real { constructor(...args) { super(...(args.length ? args : [Real.now() + window.__skew])); } static now() { return Real.now() + window.__skew; } };
  }, NOON - Date.now());
  await page.addInitScript(({ room, seed }) => {
    HTMLMediaElement.prototype.play = () => Promise.resolve();
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1'); localStorage.setItem('ta3-onboarded', '1'); sessionStorage.setItem('ta3-session-started', '1'); localStorage.setItem(`ta3-tz:${room}`, 'UTC');
    for (const [key, value] of Object.entries(seed)) if (value) localStorage.setItem(`${key}:${room}`, JSON.stringify(value));
  }, { room: ROOM, seed: {
    'ta3-settings': { hardMode: true, intervalMin: 30, deepGoal: 20, presets: [], timezone: 'UTC', activityColors: {}, sleepSetupDone: true, templates: [] },
    'ta3-learning-plans-v1': plans && { schemaVersion: 1, plans }, 'ta3-sops-v1': sops } });
  await ackRoom(page, { uid: UID });
  await page.goto(appUrl);
  await ackReady(page);
  await page.waitForFunction(() => !!globalThis.LearningUI && !!globalThis.SopUI && !!globalThis.PlanAuthority?.current() && !!globalThis.DailyCommandCenter && accountingOnline());
}
const addItem = (page, title, kind = 'priority', fields = {}) => page.evaluate(([title, kind, fields]) => {
  const item = { ...createPlanItem(title, '', kind), ...fields };
  PlanAuthority.addItem({ destination: PlanAuthority.current(), item });
  refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh();
  return item.id;
}, [title, kind, fields]);
const items = page => page.evaluate(() => PlanAuthority.items(PlanAuthority.current()));
const itemOf = async (page, id) => (await items(page)).find(item => item.id === id);
const mine = page => page.locator('#household-mine'), hero = page => page.locator('#household-next'), card = page => page.locator('#household-timer');
const row = (page, id) => page.locator(`#household-mine li[data-item-id="${id}"]`);
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const name = (page, title) => button(mine(page), `Edit: ${title}`);
const form = page => page.locator('#pc-task-form');
const field = (page, key) => form(page).locator(`[name=${key}]`);
const title = page => form(page).getByLabel('What do you want to do?');
const press = (page, text) => button(form(page), text).click();
const drain = page => page.evaluate(() => accountingCoordinator().drain());
const advance = (page, seconds) => page.evaluate(seconds => { window.__skew += seconds * 1000; }, seconds);
const saved = page => page.evaluate(() => entries.filter(entry => !entry.deleted).map(({ activity, planItemId = null, tsStart, blockIntervalMin }) => ({ activity, planItemId, tsStart, blockIntervalMin })));
const timer = page => page.evaluate(() => ({ running, currentTask, currentTaskPlanItemId, taskStartTime }));
const start = async (page, text) => { await button(mine(page), `Start: ${text}`).click(); await page.waitForFunction(() => running && !shownTimer().waits); await expect(button(card(page), 'Focus')).toBeEnabled(); };
const shot = async (page, file) => { if (process.env.PRESS_TO_EDIT_SHOTS) await page.screenshot({ path: path.join(process.env.PRESS_TO_EDIT_SHOTS, `${file}.png`), animations: 'disabled' }); };
/** Nothing of `scope` is cut off or wider than the screen, and every control is high enough for a finger. */
const fits = async (page, scope) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  for (const box of await scope.locator('button:visible, input:visible, select:visible, summary:visible').evaluateAll(all => all.map(el => { const r = el.getBoundingClientRect(); return { name: el.getAttribute('aria-label') || el.name || el.textContent, left: r.left, right: innerWidth - r.right, height: r.height, cut: el.tagName === 'BUTTON' ? el.scrollWidth - el.clientWidth : 0 }; }))) {
    expect(box.left, box.name).toBeGreaterThanOrEqual(0); expect(box.right, box.name).toBeGreaterThanOrEqual(0); expect(box.height, box.name).toBeGreaterThanOrEqual(43.5); expect(box.cut, box.name).toBeLessThanOrEqual(1);
  }
};

/** The heading, the name and Save can really be pressed: neither the running card nor the bottom bar covers them. */
const uncovered = page => expect.poll(() => form(page).evaluate(el => [el.querySelector('h3'), el.elements.title, el.querySelector('[type=submit]')].filter(part => { const r = part.getBoundingClientRect(); return !part.contains(document.elementFromPoint(r.left + 8, r.top + 3)) || !part.contains(document.elementFromPoint(r.left + 8, r.bottom - 3)); }).map(part => part.textContent || part.name))).toEqual([]);

for (const [device, size] of [['PC', PC], ['phone', PHONE]]) {
  test(`${device}: a press on a task opens its form at that task, in "Do first", the list and the other tasks; Save and Cancel come back to it`, async ({ page }) => {
    await openApp(page, { size });
    const first = await addItem(page, 'Write the report'), second = await addItem(page, 'Call the bank'), other = await addItem(page, 'Water the plants', 'task');
    const tools = page.locator('#household-secondary');
    for (const [id, text, place] of [[first, 'Write the report', hero(page)], [second, 'Call the bank', row(page, second)], [other, 'Water the plants', row(page, other)]]) {
      if (id === other) await mine(page).locator('#household-rest > summary').click();
      await name(page, text).click();
      await expect(place.locator('#pc-task-form')).toBeVisible(); await expect(form(page)).toHaveCount(1);
      await expect(title(page)).toHaveValue(text); await expect(title(page)).toBeFocused(); await expect(title(page)).toBeInViewport();
      await expect(button(form(page), 'Save')).toBeInViewport({ ratio: 1 }); await uncovered(page);
      await expect(name(page, text)).toHaveAttribute('aria-expanded', 'true');
      await fits(page, mine(page)); await shot(page, `${device}-edit-${id === first ? 'do-first' : id === second ? 'list' : 'other'}`);
      await press(page, 'Cancel');
      await expect(form(page)).toHaveCount(0); await expect(name(page, text)).toBeFocused(); await expect(name(page, text)).toBeInViewport();
      await expect(name(page, text)).toHaveAttribute('aria-expanded', 'false');
      await page.keyboard.press('Enter'); await title(page).fill(`${text}, done well`); await page.keyboard.press('Enter');
      await expect(form(page)).toHaveCount(0); await expect(name(page, `${text}, done well`)).toBeFocused();
      expect((await itemOf(page, id)).task).toBe(`${text}, done well`);
    }
    expect(await tools.evaluate(el => el.open)).toBe(false);
    expect(await timer(page)).toMatchObject({ running: false }); expect((await items(page)).some(item => item.done)).toBe(false);
  });

  test(`${device}: the circle and Start do only what they did, and no form opens`, async ({ page }) => {
    await openApp(page, { size });
    await addItem(page, 'Write the report'); const second = await addItem(page, 'Call the bank');
    await button(row(page, second), 'Mark done: Call the bank').click();
    await expect.poll(async () => (await itemOf(page, second)).done).toBe(true);
    await button(mine(page), 'Reopen: Call the bank').click(); await expect.poll(async () => !!(await itemOf(page, second)).done).toBe(false);
    await start(page, 'Call the bank');
    await expect(form(page)).toHaveCount(0);
    expect(await timer(page)).toMatchObject({ running: true, currentTaskPlanItemId: second });
  });

  test(`${device}: while a task runs, it and another one are edited at their rows; the tracked time is saved once, unchanged`, async ({ page }) => {
    await openApp(page, { size });
    const first = await addItem(page, 'Write the report'), second = await addItem(page, 'Call the bank');
    await start(page, 'Write the report'); await advance(page, 600);
    const before = await timer(page);
    await name(page, 'Write the report').click();
    await expect(row(page, first).locator('#pc-task-form')).toBeVisible(); await uncovered(page); await shot(page, `${device}-edit-while-running`);
    await title(page).fill('Write the long report'); await press(page, 'Learn'); await press(page, 'Save');
    expect(await itemOf(page, first)).toMatchObject({ task: 'Write the long report', activity: 'learn' });
    expect(await timer(page)).toEqual(before); expect(await saved(page)).toEqual([]);
    await expect(button(row(page, first), 'Stop: Write the long report')).toBeVisible();
    await name(page, 'Call the bank').click(); await title(page).fill('Call the bank first'); await press(page, 'Save');
    expect(await timer(page)).toEqual(before);
    await advance(page, 300); await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden(); await drain(page);
    expect(await saved(page)).toEqual([{ activity: 'Write the report', planItemId: first, tsStart: before.taskStartTime, blockIntervalMin: 15 }]);
    expect((await itemOf(page, second)).task).toBe('Call the bank first');
  });

  test(`${device}: the running task moved to tomorrow goes on, and its time is saved once with its link`, async ({ page }) => {
    await openApp(page, { size });
    const id = await addItem(page, 'Write the report'); await start(page, 'Write the report'); await advance(page, 600);
    const before = await timer(page);
    await name(page, 'Write the report').click(); await form(page).getByText('Day, time and details').click(); await press(page, 'Tomorrow'); await press(page, 'Save');
    await expect(form(page)).toHaveCount(0); expect(await itemOf(page, id)).toBeUndefined();
    expect(await page.evaluate(id => PlanAuthority.items(PlanAuthority.next(PlanAuthority.current())).map(item => item.id).includes(id), id)).toBe(true);
    expect(await timer(page)).toEqual(before); await expect(button(card(page), 'Stop')).toBeVisible();
    await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden(); await drain(page);
    expect(await saved(page)).toEqual([{ activity: 'Write the report', planItemId: id, tsStart: before.taskStartTime, blockIntervalMin: 10 }]);
  });

  test(`${device}: adding: the choice is seen at once, closes after a press to one label and its picker, and can be changed`, async ({ page }) => {
    await openApp(page, { size }); await page.locator('#household-add-button').click();
    const choice = form(page).getByRole('group', { name: 'Activity' });
    await expect(choice.getByRole('button')).toHaveText(['Regular', 'Learn', 'SOP']);
    for (const [text, pressed] of [['Regular', 'true'], ['Learn', 'false'], ['SOP', 'false']]) { await expect(button(choice, text)).toBeInViewport(); await expect(button(choice, text)).toHaveAttribute('aria-pressed', pressed); }
    await expect(form(page).locator('select:visible')).toHaveCount(1); // only Type
    await title(page).fill('Study tool use'); await fits(page, form(page)); await expect(button(form(page), 'Add')).toBeInViewport({ ratio: 1 }); await shot(page, `${device}-add-open`);
    await press(page, 'Learn');
    await expect(choice.getByRole('button')).toHaveText(['Change']); await expect(choice.locator('.activity-name')).toHaveText('Learn');
    await expect(field(page, 'learningSession')).toBeFocused(); await expect(field(page, 'activitySop')).toBeHidden();
    await expect(button(form(page), 'Add')).toBeInViewport({ ratio: 1 }); await fits(page, form(page)); await shot(page, `${device}-add-learn`);
    await button(choice, 'Change activity, now Learn').click(); await expect(button(choice, 'Learn')).toBeFocused(); await expect(button(choice, 'Learn')).toHaveAttribute('aria-pressed', 'true'); await expect(field(page, 'learningSession')).toBeHidden();
    await press(page, 'SOP');
    await expect(choice.locator('.activity-name')).toHaveText('SOP'); await expect(field(page, 'activitySop')).toBeFocused(); await expect(field(page, 'learningSession')).toBeHidden(); await shot(page, `${device}-add-sop`);
    await expect(title(page)).toHaveValue('Study tool use');
    await press(page, 'Add');
    const [item] = await items(page); expect(item).toMatchObject({ task: 'Study tool use', activity: 'sop', sopId: 'sop1' });
  });
}

for (const [choice, expected] of [[null, undefined], ['Regular', undefined], ['Learn', 'learn'], ['SOP', 'sop']]) test(`saved exactly as before: ${choice || 'nothing pressed'}`, async ({ page }) => {
  await openApp(page); await page.locator('#household-add-button').click(); await title(page).fill('Study tool use');
  if (choice) await press(page, choice);
  await press(page, 'Add');
  const [item] = await items(page), plain = ['createdAt', 'id', 'task'];
  expect(item.activity).toBe(expected); expect('activity' in item).toBe(!!expected);
  expect('learningSessionId' in item).toBe(choice === 'Learn'); expect('sopId' in item).toBe(choice === 'SOP');
  for (const key of plain.slice(1)) expect(item[key]).toBeTruthy();
  expect(await page.evaluate(room => JSON.parse(localStorage.getItem(`ta3-learning-sessions-v1:${room}`) || '{"sessions":[]}').sessions.map(session => session.planItemRef.itemId), ROOM)).toEqual(choice === 'Learn' ? [item.id] : []);
  expect(await page.evaluate(id => SopUI.linkedTitle(id), item.id)).toBe(choice === 'SOP' ? 'Weekly review' : null);
});

test('a task that already has an activity shows it as before, without a choice', async ({ page }) => {
  await openApp(page); await page.locator('#household-add-button').click(); await title(page).fill('Study tool use'); await press(page, 'Learn'); await press(page, 'Add');
  const [item] = await items(page);
  await name(page, 'Study tool use').click();
  await expect(form(page)).toContainText('Learning session: Write a tool definition'); await expect(form(page).getByRole('group', { name: 'Activity' })).toHaveCount(0);
  await title(page).fill('Study tool use again'); await press(page, 'Save');
  expect(await itemOf(page, item.id)).toMatchObject({ activity: 'learn', learningSessionId: item.learningSessionId, task: 'Study tool use again' });
  await expect(page.locator('#household-planning').getByRole('button', { name: 'Focus', exact: true })).toBeVisible(); // a learning task's own Start opens Focus; it has no second button
});

for (const [device, size] of [['PC', PC], ['phone', PHONE]]) test(`${device}: with no Learning Plan and no SOP the choice says so, offers the way to add one, and the typed text stays`, async ({ page }) => {
  await openApp(page, { size, plans: null, sops: null }); await page.locator('#household-add-button').click(); await title(page).fill('Study tool use');
  await press(page, 'Learn'); await expect(form(page)).toContainText('No Learning Plan yet.'); await fits(page, form(page)); await shot(page, `${device}-add-no-plan`);
  await press(page, 'Add'); await expect(form(page).getByRole('alert')).toHaveText('Add a Learning Plan first, or change the activity to Regular.'); expect(await items(page)).toEqual([]);
  await press(page, 'Add a Learning Plan'); await expect(page.locator('#view-learning')).toBeVisible();
  await page.evaluate(([room, plan]) => { localStorage.setItem(`ta3-learning-plans-v1:${room}`, JSON.stringify({ schemaVersion: 1, plans: [plan] })); showView('today'); }, [ROOM, learningPlan()]);
  await expect(title(page)).toHaveValue('Study tool use'); await expect(field(page, 'learningSession')).toBeVisible(); await expect(field(page, 'learningSession').locator('option')).toHaveText([/^New basic session: Write a tool definition/]); await expect(title(page)).toBeInViewport();
  await button(form(page), 'Change activity, now Learn').click(); await press(page, 'SOP'); await expect(form(page)).toContainText('No SOP yet.');
  await press(page, 'Add an SOP'); await expect(page.locator('[name="sop-title"]')).toBeFocused(); await page.keyboard.type('Weekly review');
  await page.locator('.sop-create-form textarea').fill('Clear inbox'); await button(page.locator('.sop-create-form'), 'Save SOP').click();
  await expect(field(page, 'activitySop')).toBeFocused(); await expect(field(page, 'activitySop').locator('option:checked')).toHaveText('Weekly review'); await expect(title(page)).toHaveValue('Study tool use'); await expect(title(page)).toBeInViewport();
  await press(page, 'Add'); expect((await items(page))[0]).toMatchObject({ task: 'Study tool use', activity: 'sop' });
});

test('one form at a time, and nothing typed is lost: another task, "+ Add", the same task, Escape, a redraw', async ({ page }) => {
  await openApp(page); await addItem(page, 'Write the report'); const second = await addItem(page, 'Call the bank');
  await name(page, 'Call the bank').click(); await name(page, 'Write the report').click(); // nothing typed: the form just goes there
  await expect(hero(page).locator('#pc-task-form')).toBeVisible(); await expect(form(page)).toHaveCount(1);
  await name(page, 'Write the report').click(); await expect(form(page)).toHaveCount(0); await expect(name(page, 'Write the report')).toBeFocused();
  await name(page, 'Call the bank').click(); await page.keyboard.press('Escape'); await expect(form(page)).toHaveCount(0); await expect(name(page, 'Call the bank')).toBeFocused();
  await name(page, 'Call the bank').click(); await title(page).fill('Call the bank about the card');
  for (const other of [() => name(page, 'Write the report').click(), () => page.locator('#household-add-button').click(), () => name(page, 'Call the bank').click(), () => title(page).press('Escape'),
    () => page.evaluate(() => PlanningContinuityUI.editTask(PlanAuthority.current().id, PlanAuthority.items(PlanAuthority.current())[0].id))]) {
    await other(); await expect(row(page, second).locator('#pc-task-form')).toBeVisible(); await expect(form(page)).toHaveCount(1); await expect(title(page)).toHaveValue('Call the bank about the card'); await expect(title(page)).toBeFocused();
  }
  await expect(page.locator('#toast')).toContainText('Save or cancel this one first.');
  await title(page).evaluate(el => el.setSelectionRange(4, 8));
  await addItem(page, 'Something new from another device', 'task'); await page.evaluate(() => { document.getElementById('household-mine-body').dataset.renderKey = ''; HouseholdMyDay.refresh(); });
  await expect(title(page)).toBeFocused(); await expect(title(page)).toHaveValue('Call the bank about the card'); expect(await title(page).evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual([4, 8]);
  await press(page, 'Cancel'); expect((await itemOf(page, second)).task).toBe('Call the bank');
});

test('the form goes with its task when the timer starts or stops, and a task that is gone keeps the typed text', async ({ page }) => {
  await openApp(page); const id = await addItem(page, 'Write the report'); await addItem(page, 'Call the bank');
  await name(page, 'Write the report').click(); await title(page).fill('Write the long report');
  await start(page, 'Write the report'); await expect(row(page, id).locator('#pc-task-form')).toBeVisible(); await expect(title(page)).toHaveValue('Write the long report');
  await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden(); await drain(page);
  await expect(mine(page).locator('#pc-task-form')).toBeVisible(); await expect(title(page)).toHaveValue('Write the long report');
  await page.evaluate(id => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.id === id ? { ...item, deleted: true, updatedAt: Date.now() + 1 } : item)); refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh(); }, id);
  await expect(page.locator('#household-add #pc-task-form')).toBeVisible(); await expect(title(page)).toHaveValue('Write the long report');
  await press(page, 'Save'); await expect(form(page).getByRole('alert')).toContainText('no longer exists'); await expect(title(page)).toHaveValue('Write the long report');
  await press(page, 'Cancel'); await expect(form(page)).toHaveCount(0);
  expect((await items(page)).map(item => item.task)).toEqual(['Call the bank']);
});

for (const [width, zoom] of [[320, 100], [360, 200], [768, 100], [1280, 200]]) test(`${width} px, text ${zoom}%: the rows, the edit form and the choice are not cut off`, async ({ page }) => {
  await openApp(page, { size: { width, height: 800 } }); await addItem(page, 'Write the report'); const id = await addItem(page, LONG);
  const grow = () => zoom > 100 && page.evaluate(() => { const all = [...document.querySelectorAll('#household-dashboard *')]; for (const el of all) el.dataset.size ||= parseFloat(getComputedStyle(el).fontSize) * 2; for (const el of all) el.style.fontSize = `${el.dataset.size}px`; });
  await grow(); await fits(page, mine(page));
  await name(page, LONG).click(); await grow(); await expect(row(page, id).locator('#pc-task-form')).toBeVisible(); await fits(page, mine(page)); await shot(page, `edit-${width}-${zoom}`);
  for (const text of ['Learn', 'SOP']) { await press(page, text); await grow(); await fits(page, form(page)); await form(page).locator('[data-activity-change]').click(); }
});
