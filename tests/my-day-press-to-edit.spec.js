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
/** One press on a task, and a moment as a person takes it: a press at the same spot right after is the second tap of a double tap. */
const openTask = async (page, title) => { await name(page, title).click(); await page.waitForTimeout(400); };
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
      await openTask(page, text);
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
    await mine(page).locator('#household-rest > summary').click(); await button(mine(page), 'Reopen: Call the bank').click(); await expect.poll(async () => !!(await itemOf(page, second)).done).toBe(false);
    await start(page, 'Call the bank');
    await expect(form(page)).toHaveCount(0);
    expect(await timer(page)).toMatchObject({ running: true, currentTaskPlanItemId: second });
  });

  test(`${device}: while a task runs, it and another one are edited at their rows; the tracked time is saved once, unchanged`, async ({ page }) => {
    await openApp(page, { size });
    const first = await addItem(page, 'Write the report'), second = await addItem(page, 'Call the bank');
    await start(page, 'Write the report'); await advance(page, 600);
    const before = await timer(page);
    await openTask(page, 'Write the report');
    await expect(row(page, first).locator('#pc-task-form')).toBeVisible(); await uncovered(page); await shot(page, `${device}-edit-while-running`);
    await title(page).fill('Write the long report'); await press(page, 'Learn'); await press(page, 'Save');
    expect(await itemOf(page, first)).toMatchObject({ task: 'Write the long report', activity: 'learn' });
    expect(await timer(page)).toEqual(before); expect(await saved(page)).toEqual([]);
    await expect(button(row(page, first), 'Stop: Write the long report')).toBeVisible();
    await openTask(page, 'Call the bank'); await title(page).fill('Call the bank first'); await press(page, 'Save');
    expect(await timer(page)).toEqual(before);
    await advance(page, 300); await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden(); await drain(page);
    expect(await saved(page)).toEqual([{ activity: 'Write the report', planItemId: first, tsStart: before.taskStartTime, blockIntervalMin: 15 }]);
    expect((await itemOf(page, second)).task).toBe('Call the bank first');
  });

  test(`${device}: the running task moved to tomorrow goes on, and its time is saved once with its link`, async ({ page }) => {
    await openApp(page, { size });
    const id = await addItem(page, 'Write the report'); await start(page, 'Write the report'); await advance(page, 600);
    const before = await timer(page);
    await openTask(page, 'Write the report'); await form(page).getByText('Day, time and details').click(); await press(page, 'Tomorrow'); await press(page, 'Save');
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
  await openTask(page, 'Study tool use');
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
  await openTask(page, 'Call the bank'); await openTask(page, 'Write the report'); // nothing typed: the form just goes there
  await expect(hero(page).locator('#pc-task-form')).toBeVisible(); await expect(form(page)).toHaveCount(1);
    await openTask(page, 'Write the report'); await expect(form(page)).toHaveCount(0); await expect(name(page, 'Write the report')).toBeFocused();
  await openTask(page, 'Call the bank'); await page.keyboard.press('Escape'); await expect(form(page)).toHaveCount(0); await expect(name(page, 'Call the bank')).toBeFocused();
  await openTask(page, 'Call the bank'); await title(page).fill('Call the bank about the card');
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
  await openTask(page, 'Write the report'); await title(page).fill('Write the long report');
  await start(page, 'Write the report'); await expect(row(page, id).locator('#pc-task-form')).toBeVisible(); await expect(title(page)).toHaveValue('Write the long report');
  await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden(); await drain(page);
  await expect(mine(page).locator('#pc-task-form')).toBeVisible(); await expect(title(page)).toHaveValue('Write the long report');
  await page.evaluate(id => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.id === id ? { ...item, deleted: true, updatedAt: Date.now() + 1 } : item)); refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh(); }, id);
  await expect(page.locator('#household-add #pc-task-form')).toBeVisible(); await expect(title(page)).toHaveValue('Write the long report');
  await press(page, 'Save'); await expect(form(page).getByRole('alert')).toContainText('no longer exists'); await expect(title(page)).toHaveValue('Write the long report');
  await press(page, 'Cancel'); await expect(form(page)).toHaveCount(0);
  expect((await items(page)).map(item => item.task)).toEqual(['Call the bank']);
});

/** The saved task as another device would leave it. */
const elsewhere = (page, id, changes) => page.evaluate(([id, changes]) => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.id === id ? { ...item, ...changes, updatedAt: Date.now() + 1 } : item)); }, [id, changes]);
const redraw = page => page.evaluate(() => { refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh(); });

for (const shown of [true, false]) test(`changed on another device while it is edited here, ${shown ? 'after' : 'before'} a redraw: what was not touched is kept, and the same field is asked about`, async ({ page }) => {
  await openApp(page); const id = await addItem(page, 'Call the bank');
  await openTask(page, 'Call the bank'); await title(page).fill('Call the bank today');
  await elsewhere(page, id, { when: '17:00', description: 'Ask about the card', kind: 'task' }); if (shown) await redraw(page);
  await expect(title(page)).toHaveValue('Call the bank today'); await press(page, 'Save'); await expect(form(page)).toHaveCount(0);
  expect(await itemOf(page, id)).toMatchObject({ task: 'Call the bank today', when: '17:00', description: 'Ask about the card', kind: 'task' });
  await openTask(page, 'Call the bank today'); await title(page).fill('My words');
  await elsewhere(page, id, { task: 'Their words', when: '18:00' }); if (shown) await redraw(page);
  await press(page, 'Save'); await expect(form(page).getByRole('alert')).toContainText('also changed somewhere else'); await expect(title(page)).toHaveValue('My words');
  expect(await itemOf(page, id)).toMatchObject({ task: 'Their words', when: '18:00' });
  await press(page, 'Save'); await expect(form(page)).toHaveCount(0); expect(await itemOf(page, id)).toMatchObject({ task: 'My words', when: '18:00' });
});

test('a commitment changed on another device while it is edited keeps what was not touched', async ({ page }) => {
  await openApp(page);
  const id = await page.evaluate(() => CommitmentsRepository.create({ title: 'Dentist', date: '2026-12-12', time: null, precision: 'date', timezone: 'UTC', updatedBy: 'x', durationMinutes: null, note: null }).record.id);
  await page.evaluate(id => { HouseholdMyDay.openTools('planning-continuity-section'); PlanningContinuityUI.editCommitment(id); }, id);
  const edit = page.locator('#pc-commitment-form'); await edit.locator('[name=title]').fill('Dentist, upper left');
  await page.evaluate(id => { CommitmentsRepository.update(id, { note: 'Bring the card', updatedBy: 'y' }); }, id);
  await button(edit, 'Save').click(); await expect(edit).toHaveCount(0);
  expect(await page.evaluate(id => CommitmentsRepository.read(id), id)).toMatchObject({ title: 'Dentist, upper left', note: 'Bring the card' });
});

test('nothing else replaces a form with typed text: Move & edit, Add commitment, a folded list; and leaving the page asks first', async ({ page }) => {
  await openApp(page); await addItem(page, 'Write the report'); const other = await addItem(page, 'Water the plants', 'task');
  // TASK-156: only completed tasks are folded.
  await page.evaluate(id => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.id === id ? { ...item, done: true, updatedAt: item.updatedAt + 1 } : item)); refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh(); }, other);
  const old = await page.evaluate(() => { const day = PlanAuthority.previous(PlanAuthority.current()), item = createPlanItem('Yesterday task', '', 'task'); PlanAuthority.saveItems(day, [...PlanAuthority.rawItems(day), item]); refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh(); return { day: day.id, id: item.id }; });
  await mine(page).locator('#household-rest > summary').click(); await openTask(page, 'Water the plants'); await title(page).fill('Water all the plants');
  const stays = async () => { await expect(row(page, other).locator('#pc-task-form')).toBeVisible(); await expect(title(page)).toHaveValue('Water all the plants'); await expect(title(page)).toBeFocused(); await expect(page.locator('#toast')).toContainText('Save or cancel this one first.'); };
  const choose = action => page.evaluate(([action, { day, id }]) => { const host = document.getElementById('household-yesterday'), b = document.createElement('button'); Object.assign(b.dataset, { pcAction: action, day, id }); host.append(b); b.click(); b.remove(); }, [action, old]);
  for (const action of ['move-edit', 'open-form', 'edit-commitment', 'open-item-form']) { await choose(action); await stays(); }
  expect((await items(page)).map(item => item.task)).not.toContain('Yesterday task');
  await mine(page).locator('#household-rest > summary').click(); await expect(title(page)).toBeHidden(); await openTask(page, 'Write the report'); await stays();
  const leaves = () => page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await leaves()).toBe(false); await press(page, 'Cancel'); expect(await leaves()).toBe(true);
});

test('an activity given on another device is kept, also when its SOP is not here yet', async ({ page }) => {
  await openApp(page); const id = await addItem(page, 'Call the bank'); await openTask(page, 'Call the bank'); await press(page, 'Learn'); await title(page).fill('Call the bank today');
  await elsewhere(page, id, { activity: 'sop', sopId: 'sop-from-the-phone' });
  await press(page, 'Save'); await expect(form(page).getByRole('alert')).toContainText('that one is kept'); await expect(title(page)).toHaveValue('Call the bank today');
  await press(page, 'Save'); await expect(form(page)).toHaveCount(0);
  const item = await itemOf(page, id); expect(item).toMatchObject({ task: 'Call the bank today', activity: 'sop', sopId: 'sop-from-the-phone' }); expect(item.learningSessionId).toBeUndefined();
  expect(await page.evaluate(room => JSON.parse(localStorage.getItem(`ta3-learning-sessions-v1:${room}`) || '{"sessions":[]}').sessions.length, ROOM)).toBe(0);
});

test('the question about a repeated hour saves what the form says now', async ({ page }) => {
  await openApp(page);
  const id = await page.evaluate(() => CommitmentsRepository.create({ title: 'Call', date: '2027-11-06', time: '01:30', precision: 'timed', timezone: 'America/New_York', updatedBy: 'x', durationMinutes: null, note: null }).record.id);
  await page.evaluate(id => { HouseholdMyDay.openTools('planning-continuity-section'); PlanningContinuityUI.editCommitment(id); }, id);
  const edit = page.locator('#pc-commitment-form'); await edit.locator('[name=date]').fill('2027-11-07'); await button(edit, 'Save').click(); await expect(edit).toContainText('happens twice');
  await edit.locator('[name=title]').fill('Call New York'); await page.evaluate(id => { CommitmentsRepository.update(id, { note: 'From the phone', updatedBy: 'y' }); PlanningContinuityUI.refresh(); }, id);
  await button(edit, 'Second (later)').click(); await expect(edit).toHaveCount(0);
  expect(await page.evaluate(id => CommitmentsRepository.read(id), id)).toMatchObject({ title: 'Call New York', note: 'From the phone', date: '2027-11-07', time: '01:30' });
});

test('drafts stay: another commitment is deleted, Escape with only a note, Tomorrow chosen, a refused save; an SOP draft asks before leaving', async ({ page }) => {
  await openApp(page, { sops: null }); await addItem(page, 'Write the report'); await addItem(page, 'Call the bank');
  await page.evaluate(() => CommitmentsRepository.create({ title: 'Dentist', date: '2026-12-12', time: null, precision: 'date', timezone: 'UTC', updatedBy: 'x', durationMinutes: null, note: null }));
  await openTask(page, 'Call the bank'); await title(page).fill('Call them');
  await page.evaluate(() => openPlanningDetails('commitments')); await page.locator('[aria-label="Delete Dentist"]').evaluate(el => el.click());
  await expect(page.locator('[aria-label="Delete Dentist"]')).toHaveCount(0); await expect(title(page)).toHaveValue('Call them'); await title(page).fill('Call the bank');
  await field(page, 'kind').selectOption('task'); await press(page, 'SOP'); await press(page, 'Save'); await expect(form(page).getByRole('alert')).toContainText('Add an SOP first'); await expect(field(page, 'kind')).toHaveValue('task');
  await press(page, 'Cancel');
  await openTask(page, 'Call the bank'); await form(page).getByText('Day, time and details').click(); await press(page, 'Tomorrow'); await redraw(page);
  await page.locator('#household-add-button').click(); await expect(form(page).getByRole('heading')).toHaveText('Edit planned task'); await expect(page.locator('#toast')).toContainText('Save or cancel this one first.'); await press(page, 'Cancel');
  await page.locator('#household-add-button').click(); await press(page, 'Commitment'); const note = page.locator('#pc-commitment-form [name=note]'); await note.fill('Bring the card'); await note.press('Escape'); await expect(note).toHaveValue('Bring the card');
  await button(page.locator('#pc-commitment-form'), 'Cancel').click();
  const leaves = () => page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  await page.locator('#household-add-button').click(); await press(page, 'SOP'); await press(page, 'Add an SOP'); await page.keyboard.type('Weekly review'); await press(page, 'Cancel'); await expect(form(page)).toHaveCount(0);
  expect(await leaves()).toBe(false); await page.locator('.sop-create-form input').fill(''); expect(await leaves()).toBe(true);
});

test('phone: in the tools form Save is above the bar too, also for the keyboard', async ({ page }) => {
  await openApp(page, { size: PHONE }); const id = await addItem(page, 'Call the bank');
  await page.evaluate(id => { HouseholdMyDay.openTools('planning-continuity-section'); PlanningContinuityUI.editTask(PlanAuthority.current().id, id); }, id); await expect(form(page)).toBeVisible();
  await press(page, 'Learn'); const save = button(form(page), 'Save'); await field(page, 'kind').focus();
  for (let i = 0; i < 4 && !await save.evaluate(el => el === document.activeElement); i++) await page.keyboard.press('Tab');
  await expect(save).toBeFocused(); await expect.poll(() => save.evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 3)); })).toBe(true);
});

test('a half-typed SOP stays when "Add an SOP" is pressed again, and is gone once it is saved', async ({ page }) => {
  await openApp(page, { sops: null }); await page.locator('#household-add-button').click(); await title(page).fill('Review'); await press(page, 'SOP'); await press(page, 'Add an SOP');
  const sop = page.locator('.sop-create-form'); await sop.locator('input').fill('Weekly review'); await sop.locator('textarea').fill('Clear inbox');
  await press(page, 'Add an SOP'); await expect(sop.locator('input')).toHaveValue('Weekly review'); await expect(sop.locator('textarea')).toHaveValue('Clear inbox'); await expect(sop.locator('input')).toBeFocused();
  await button(sop, 'Save SOP').click(); await expect(field(page, 'activitySop').locator('option:checked')).toHaveText('Weekly review'); await expect(sop.locator('input')).toHaveValue(''); await expect(sop).toBeHidden();
});

test('a new SOP is chosen only in the form that asked for it', async ({ page }) => {
  await openApp(page, { sops: null }); const ids = [await addItem(page, 'Write the report'), await addItem(page, 'Call the bank')];
  await openTask(page, 'Write the report'); await press(page, 'SOP'); await press(page, 'Add an SOP');
  const sop = page.locator('.sop-create-form'); await sop.locator('input').fill('From the first task'); await sop.locator('textarea').fill('One'); await press(page, 'Cancel');
  await page.evaluate(sops => { localStorage.setItem(`ta3-sops-v1:${roomCode}`, JSON.stringify(sops)); SopUI.refreshFromSync(); }, SOPS);
  await openTask(page, 'Call the bank'); await press(page, 'SOP'); await expect(field(page, 'activitySop').locator('option:checked')).toHaveText('Weekly review');
  await button(sop, 'Save SOP').click(); await expect(field(page, 'activitySop').locator('option')).toHaveCount(2);
  await expect(field(page, 'activitySop').locator('option:checked')).toHaveText('Weekly review');
  await press(page, 'Save'); await expect(form(page)).toHaveCount(0);
  expect(await itemOf(page, ids[1])).toMatchObject({ activity: 'sop', sopId: 'sop1' }); expect((await itemOf(page, ids[0])).activity).toBeUndefined();
});

test('an SOP picked by hand stays when an older SOP draft is saved', async ({ page }) => {
  await openApp(page, { sops: null }); const id = await addItem(page, 'Write the report');
  await openTask(page, 'Write the report'); await press(page, 'SOP'); await press(page, 'Add an SOP');
  const sop = page.locator('.sop-create-form'); await sop.locator('input').fill('From the draft'); await sop.locator('textarea').fill('One');
  const two = { ...SOPS, sops: [...SOPS.sops, { ...SOPS.sops[0], id: 'sop2', title: 'Monthly review' }] };
  await page.evaluate(sops => { localStorage.setItem(`ta3-sops-v1:${roomCode}`, JSON.stringify(sops)); SopUI.refreshFromSync(); PlanningContinuityUI.refresh(); }, two);
  await field(page, 'activitySop').selectOption('sop2'); await button(sop, 'Save SOP').click(); await expect(field(page, 'activitySop').locator('option')).toHaveCount(3);
  await expect(field(page, 'activitySop')).toHaveValue('sop2'); await press(page, 'Save'); await expect(form(page)).toHaveCount(0);
  expect(await itemOf(page, id)).toMatchObject({ activity: 'sop', sopId: 'sop2' });
});

test('an End without a Start is refused and stays; emptying Start still empties End', async ({ page }) => {
  await openApp(page); await addItem(page, 'Write the report'); await openTask(page, 'Write the report'); await form(page).getByText('Day, time and details').click();
  await field(page, 'endTime').fill('15:00'); await press(page, 'Save'); await expect(form(page).getByRole('alert')).toContainText('Choose a Start before setting an End.');
  await expect(field(page, 'endTime')).toHaveValue('15:00'); await redraw(page); await expect(field(page, 'endTime')).toHaveValue('15:00');
  await field(page, 'time').fill('14:00'); await field(page, 'time').fill(''); await expect(field(page, 'endTime')).toHaveValue('');
});

test('phone: a double tap only opens the form; it chooses nothing in it and does not close it', async ({ page }) => {
  await openApp(page, { size: PHONE }); const ids = [await addItem(page, 'Write the report'), await addItem(page, 'Call the bank')];
  for (const [id, text] of [[ids[0], 'Write the report'], [ids[1], 'Call the bank']]) {
    const box = await name(page, text).boundingBox(), x = box.x + 20, y = box.y + box.height / 2;
    await page.mouse.click(x, y); await page.waitForTimeout(90); await page.mouse.click(x, y);
    await expect(title(page)).toHaveValue(text); await expect(field(page, 'activity')).toHaveValue(''); await title(page).fill(`${text} now`); await press(page, 'Save'); await expect(form(page)).toHaveCount(0);
    expect((await itemOf(page, id)).activity).toBeUndefined();
  }
});

for (const size of [PHONE, { width: 320, height: 740 }]) test(`${size.width} px: after Learn or SOP, Save and Cancel are above the bar at the bottom`, async ({ page }) => {
  await openApp(page, { size }); await addItem(page, 'Write the report'); await addItem(page, LONG);
  const reach = () => expect.poll(() => form(page).locator('.pc-form-actions button').evaluateAll(all => all.every(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 3)); }))).toBe(true);
  for (const open of [() => name(page, LONG).click(), () => page.locator('#household-add-button').click()]) {
    await open();
    for (const text of ['Learn', 'SOP']) { await press(page, text); await reach(); await button(form(page), 'Cancel').focus(); await reach(); await form(page).locator('[data-activity-change]').click(); }
    await press(page, 'Cancel');
  }
});

for (const [width, zoom] of [[320, 100], [360, 200], [768, 100], [1280, 200]]) test(`${width} px, text ${zoom}%: the rows, the edit form and the choice are not cut off`, async ({ page }) => {
  await openApp(page, { size: { width, height: 800 } }); await addItem(page, 'Write the report'); const id = await addItem(page, LONG);
  const grow = () => zoom > 100 && page.evaluate(() => { const all = [...document.querySelectorAll('#household-dashboard *')]; for (const el of all) el.dataset.size ||= parseFloat(getComputedStyle(el).fontSize) * 2; for (const el of all) el.style.fontSize = `${el.dataset.size}px`; });
  await grow(); await fits(page, mine(page));
  await openTask(page, LONG); await grow(); await expect(row(page, id).locator('#pc-task-form')).toBeVisible(); await fits(page, mine(page)); await shot(page, `edit-${width}-${zoom}`);
  for (const text of ['Learn', 'SOP']) { await press(page, text); await grow(); await fits(page, form(page)); await form(page).locator('[data-activity-change]').click(); }
});
