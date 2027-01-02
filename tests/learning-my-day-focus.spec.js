// TASK-095 (L3) — My Day and Focus run a prepared Learning Session, on a PC and on a 360 px phone.
// The app is the real page; the account is synthetic and its accounting room is tests/ack-room.js. The two-device case
// (unlink reaches the other device) is in tests/learning-sync.spec.js.
// Set LEARNING_UI_SHOTS=<folder> to keep the screenshots of the states below.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addLesson, addPhase, addStep, createLearningPlan } from '../learning-plan-model.js';
import { holdEvaluates } from './accounting-retained-action.js';
import { ackRoom, ackReady } from './ack-room.js';
import { revealAgendaItem } from './agenda-actions.js';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = 'learner', ROOM = `uid_${UID}`, DAY = 86400000;
/** When every test starts, on the page's clock. A run started late in the evening passes midnight when the clock moves on, and My Day then
 *  shows the new day, where yesterday's items can no longer be started or resumed (TASK-122). */
const NOON = Date.parse('2026-12-10T12:00:00Z');
const SESSIONS = `ta3-learning-sessions-v1:${ROOM}`;
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const PC = { name: 'PC', size: { width: 1280, height: 900 } }, PHONE = { name: 'phone', size: { width: 360, height: 740 } };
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
/** A complete session: 60 minutes, one material that was checked `age` days ago. */
const prepared = (id, age, changes = {}) => ({ id, learningPlanId: 'plan', stepId: 'step-1', objectives: ['Write a tool definition a model can call'],
  prerequisites: ['An API key'], tools: ['Editor'], exercises: ['Define a weather tool', 'Call it with a wrong city and read the error'], verification: ['The model calls the tool with the right arguments'],
  recall: ['Why does the description matter?'], expectedOutcome: 'A working tool with a clear description', timebox: { learn: 20, do: 25, verify: 10, teach: 5 },
  materials: [{ title: 'Tool use guide', url: 'https://example.org/tools', kind: 'doc', access: 'open', reachable: true, checkedAt: NOON - age * DAY },
    { title: 'Course video', url: 'https://example.org/course', kind: 'video', access: 'login', reachable: true, checkedAt: NOON },
    { title: 'Printed notes, page 12', url: '', kind: 'doc', access: 'offline', reachable: false }], ...changes });

async function openApp(page, { sessions = [], sops = null, size = PC.size } = {}) {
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
    'ta3-learning-sessions-v1': { schemaVersion: 1, sessions },
    ...(sops ? { 'ta3-sops-v1': sops } : {}) } });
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
const itemOf = (page, id) => page.evaluate(id => PlanAuthority.rawItems(PlanAuthority.current()).find(item => item.id === id), id);
const itemNamed = (page, title) => page.evaluate(title => PlanAuthority.rawItems(PlanAuthority.current()).find(item => item.task === title), title);
const storedSessions = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)).sessions, SESSIONS);
const timed = page => page.evaluate(() => entries.filter(entry => !entry.deleted));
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
const edit = async (page, id) => { await openCard(page, id); await row(page, id).getByRole('button', { name: /^Edit planned task/ }).click(); };
const press = (page, id, name) => row(page, id).getByRole('button', { name, exact: true }).click();
const panel = page => page.locator('#focus-learning-panel');
const part = (page, name) => panel(page).locator('.learning-phase', { has: page.locator('summary span', { hasText: new RegExp(`^${name}$`) }) });
async function openForm(page) {
  const button = page.locator('[data-pc-action="open-item-form"]').first();
  await revealAgendaItem(button);
  await button.click();
}
const form = page => page.locator('#pc-task-form');
const chooser = (page, name) => form(page).locator(`[name=${name}]`);
/** Opens the agenda, where a planned task has its Edit and Unlink controls. */
async function openAgenda(page) { await page.evaluate(() => { for (let el = document.getElementById('timeline-anytime'); el; el = el.parentElement) if (el.tagName === 'DETAILS') el.open = true; }); }
const home = page => page.locator('#household-next');
async function shot(page, name) {
  if (process.env.LEARNING_UI_SHOTS) await page.screenshot({ path: path.join(process.env.LEARNING_UI_SHOTS, `${name}.png`), animations: 'disabled' });
}
/** No sideways scrolling, nothing cut off sideways, and every control a finger can hit. */
async function expectFits(page, selector) {
  const problems = await page.evaluate(selector => {
    const out = [], width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width) out.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${width}`);
    for (const root of document.querySelectorAll(selector)) {
      if (root.scrollWidth > root.clientWidth + 1 && getComputedStyle(root).display !== 'inline') out.push(`${root.className || root.id} overflows`);
      for (const el of root.querySelectorAll('button, a, summary, select, p, li, .learning-chip')) {
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height || el.closest('.sr-only')) continue;
        if (box.left < -1 || box.right > width + 1) out.push(`${el.tagName} "${el.textContent.slice(0, 30)}" is outside the screen`);
        if (el.matches('button, a, summary, select') && box.height < 43.5) out.push(`${el.tagName} "${el.textContent.slice(0, 30)}" is ${Math.round(box.height)} px high`);
      }
    }
    return out;
  }, selector);
  expect(problems).toEqual([]);
}

/** Text below WCAG AA (4.5:1) against its real background, translucent layers included. */
const lowContrast = (page, selector) => page.evaluate(selector => {
  const parse = value => { const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number); return [r, g, b, a]; };
  const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];
  const light = color => { const [r, g, b] = color.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const out = new Set(); let checked = 0;
  for (const root of document.querySelectorAll(selector)) for (const el of [root, ...root.querySelectorAll('*')]) {
    if (![...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()) || !el.getClientRects().length) continue;
    const layers = []; for (let node = el; node; node = node.parentElement) layers.unshift(parse(getComputedStyle(node).backgroundColor));
    const back = layers.reduce((base, layer) => over(layer, base), [255, 255, 255]), front = over(parse(getComputedStyle(el).color), back);
    const [a, b] = [light(front), light(back)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
    checked++; if (ratio < 4.5) out.add(`${el.textContent.trim().slice(0, 40)}: ${ratio.toFixed(2)}`);
  }
  if (!checked) out.add('nothing was checked');
  return [...out];
}, selector);

const inWork = page => page.waitForFunction(() => pomodoroPhase === 'work');
const drain = page => page.evaluate(() => accountingCoordinator().drain());
const exitFocus = async page => { await page.evaluate(() => confirmExitFocus()); await expect(page.locator('#focus-overlay')).not.toHaveClass(/open/); await drain(page); };
const workField = page => page.locator('#pomo-work-min').inputValue();
/** Runs a learning item for `minutes` of its current part, then exits. */
async function runFor(page, id, minutes, { reload = false } = {}) {
  await openCard(page, id);
  await row(page, id).getByRole('button', { name: /^(Start|Resume) session$/ }).click();
  await inWork(page); await drain(page);
  const start = await page.evaluate(() => focusStartTime);
  await page.clock.setFixedTime(start + minutes * 60000);
  if (reload) { await page.reload(); await ready(page); await expect(panel(page)).toBeVisible(); }
  await exitFocus(page);
  await page.clock.setFixedTime(start + (minutes + 5) * 60000);
}
/** 800 ms after a load the page empties every unfocused name field once, against late browser autofill (index.html). A timer
 *  set now with the same delay ends after that one. Needed where a test presses the refused screen's own Start. */
const autofillGuardDone = page => page.evaluate(() => new Promise(resolve => setTimeout(resolve, 800)));
/** Waits until the page has laid itself out for the status notice's current height, which a background save changes at any time.
 *  The page does that before it paints, so a height it has not answered yet was never on the screen. What `measure` returns is read in
 *  that same moment: read in a step of its own, it can see a save that started in between and was not on the screen yet (TASK-122). */
const noticeSettled = async (page, measure = () => true) => (await (await page.waitForFunction(`(() => {
  const dock = document.getElementById('status-dock'), kept = parseFloat(document.documentElement.style.getPropertyValue('--status-dock-h'));
  return kept === (dock.offsetHeight ? Math.ceil(innerHeight - dock.getBoundingClientRect().top) + 8 : 0) && { measured: (${measure})() };
})()`)).jsonValue()).measured;
/** Every control the Tab key reaches in Focus that is under the Hide / Exit bar, under the status notice or off the screen, wholly or partly. */
async function coveredByBar(page) {
  await page.evaluate(() => { const screen = document.getElementById('focus-overlay'); screen.scrollTop = 0; screen.tabIndex = -1; screen.focus(); });
  const covered = [], seen = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const at = await noticeSettled(page, () => {
      const el = document.activeElement, bar = document.getElementById('focus-hide-btn').parentElement;
      if (!document.getElementById('focus-overlay').contains(el)) return null;
      const dock = document.getElementById('status-dock').getBoundingClientRect();
      const box = el.getBoundingClientRect(), name = (el.getAttribute('aria-label') || el.textContent || el.id).trim().slice(0, 30);
      return { name, last: bar.contains(el), covered: !bar.contains(el) && (box.bottom > bar.getBoundingClientRect().top + 1 || box.top < -1
        || dock.height > 0 && box.bottom > dock.top + 1 && box.top < dock.bottom - 1 && box.right > dock.left && box.left < dock.right) };
    });
    if (!at || at.last) break;
    seen.push(at.name); if (at.covered) covered.push(at.name);
  }
  return { covered, seen };
}

for (const device of [PC, PHONE]) test.describe(device.name, () => {
  test('an Exit during the first part offers Resume, for the time that is left, also after a reload', async ({ page }) => {
    test.setTimeout(60000);
    await openApp(page, { size: device.size, sessions: [prepared('s-ready', 1)] });
    const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' });
    await page.clock.setFixedTime(await page.evaluate(() => Date.now()) + 60000);
    await runFor(page, id, 8);
    expect((await timed(page)).map(entry => (entry.ts - entry.tsStart) / 60000), 'the 8 minutes are logged once').toEqual([8]);
    const offersResume = async () => {
      await expect(home(page).getByRole('button', { name: 'Resume session: Study tool use' })).toBeVisible();
      await openCard(page, id);
      await expect(row(page, id).getByRole('button', { name: 'Resume session', exact: true })).toBeVisible();
    };
    await offersResume();
    await page.reload(); await ready(page);
    await offersResume();
    await home(page).scrollIntoViewIfNeeded();
    await shot(page, `${device.name}-home-resume`);
    // The second run is left through a reload in the middle of it.
    await runFor(page, id, 4, { reload: true });
    await offersResume();
    await home(page).getByRole('button', { name: 'Resume session: Study tool use' }).click();
    await inWork(page);
    expect(await page.evaluate(() => pomodoroWorkMin), '60 minutes, less 8, less 4').toBe(48);
    await expect(part(page, 'Learn')).toHaveAttribute('aria-current', 'step');
    await expect(part(page, 'Learn').locator('.learning-time'), 'the part goes on where it was').toHaveText('8:00 left');
    await shot(page, `${device.name}-focus-resumed`);
    expect(await workField(page)).toBe('25');
  });

  for (const zoom of [100, 200]) test(`the keyboard position is never under the Hide / Exit bar or the status notice, ${zoom}% text`, async ({ page }) => {
    await openApp(page, { size: device.size, sessions: [prepared('s-ready', 1)] });
    const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' });
    await page.addStyleTag({ content: `html{font-size:${zoom}%}` });
    await openCard(page, id);
    await press(page, id, 'Start session');
    await expect(panel(page)).toBeVisible();
    // TASK-154: a healthy run shows no notice any more; this one stands for a message that needs the person.
    await page.evaluate(() => { globalThis.renderFocusRecoveryStatus = () => {}; const line = document.getElementById('focus-recovery-status'); line.textContent = 'Retained-unproven Focus data remains unchanged. It has not been activated.'; line.hidden = false; });
    await expect(page.locator('#focus-recovery-status')).toBeVisible();
    const { covered, seen } = await coveredByBar(page);
    expect(covered).toEqual([]);
    expect(seen.join('|')).toMatch(/Next: Do.*Do25 min.*Verify10 min.*Teach5 min/);
    await page.evaluate(() => { const screen = document.getElementById('focus-overlay'); screen.scrollTop = 0; screen.focus(); });
    for (let i = 0; i < 12 && !await page.evaluate(() => /^Do/.test(document.activeElement.textContent)); i++) await page.keyboard.press('Tab');
    await shot(page, `${device.name}-focus-keyboard-${zoom}`);
    // Moving on by keyboard lands on the new part, in view.
    await panel(page).getByRole('button', { name: 'Next: Do' }).focus();
    await page.keyboard.press('Enter');
    await expect(part(page, 'Do').locator('summary')).toBeFocused();
    expect(await noticeSettled(page, () => { const box = document.activeElement.getBoundingClientRect(); return box.top >= 0 && box.bottom <= document.getElementById('status-dock').getBoundingClientRect().top + 1; })).toBe(true);
  });

  test('a new task becomes a learning item, starts as a basic session, and comes back after hiding, a reload and an exit', async ({ page }) => {
    await openApp(page, { size: device.size });
    await openForm(page);
    await form(page).locator('[name=title]').fill('Study tool use');
    await form(page).locator('[name=kind]').selectOption('task');
    await expect(chooser(page, 'learningSession')).toBeHidden();
    await form(page).getByRole('button', { name: 'Learn', exact: true }).click();
    await expect(chooser(page, 'learningSession')).toBeVisible();
    await expect(chooser(page, 'learningSession').locator('option')).toHaveText(['New basic session: Write a tool definition (AI engineering)']);
    await form(page).getByRole('button', { name: 'Add', exact: true }).scrollIntoViewIfNeeded();
    await expectFits(page, '#pc-task-form label');
    await shot(page, `${device.name}-form`);
    await form(page).getByRole('button', { name: 'Add', exact: true }).click();

    const item = await itemNamed(page, 'Study tool use');
    const [session] = await storedSessions(page);
    expect([item.activity, item.learningSessionId]).toEqual(['learn', session.id]);
    expect([session.learningPlanId, session.stepId, session.planItemRef.itemId]).toEqual(['plan', 'step-1', item.id]);
    // The chip is on the first thing My Day shows, and on the closed agenda card.
    await expect(home(page).locator('.learning-chip')).toHaveText('○ Learning session Not prepared');
    await expectFits(page, '#household-next');
    await home(page).scrollIntoViewIfNeeded();
    await shot(page, `${device.name}-home-not-prepared`);
    await openAgenda(page);
    await expect(row(page, item.id).locator('summary .learning-chip')).toHaveText('○ Learning session Not prepared');
    await expect(row(page, item.id).locator('summary .learning-chip')).toBeVisible();
    await openCard(page, item.id);
    await expect(row(page, item.id)).toContainText('Learning session: Write a tool definition · AI engineering');
    await expectFits(page, `[data-plan-item-id="${item.id}"]`);
    await row(page, item.id).scrollIntoViewIfNeeded();
    await shot(page, `${device.name}-row-not-prepared`);

    await press(page, item.id, 'Start session');
    await expect(page.locator('#focus-overlay')).toHaveClass(/open/);
    await expect(panel(page)).toContainText('Not prepared: basic session');
    await expect(panel(page).locator('.learning-phase')).toHaveCount(4);
    await expect(part(page, 'Learn')).toHaveAttribute('aria-current', 'step');
    await expect(part(page, 'Learn').locator('.learning-time')).toHaveText(/^1[01]:\d\d left$/);
    await expect(part(page, 'Do').locator('.learning-time')).toHaveText('10 min');
    expect(await page.evaluate(() => [pomodoroPhase, pomodoroWorkMin, activeFocusPlanItemId])).toEqual(['work', 25, item.id]);
    await shot(page, `${device.name}-focus-basic`);

    // The next part, by keyboard; the position is saved on the session.
    await panel(page).getByRole('button', { name: 'Next: Do' }).focus();
    await page.keyboard.press('Enter');
    await expect(part(page, 'Do')).toHaveAttribute('aria-current', 'step');
    await expect(part(page, 'Do').locator('summary')).toBeFocused();
    expect((await storedSessions(page))[0].progress.phase).toBe('do');

    // Hide keeps it running; Open focus brings the same panel back.
    await page.getByRole('button', { name: 'Hide · keep running' }).click();
    await expect(page.locator('#focus-overlay')).not.toHaveClass(/open/);
    await page.evaluate(() => enterFocusMode());
    await expect(part(page, 'Do')).toHaveAttribute('aria-current', 'step');

    const startedAt = await page.evaluate(() => focusStartTime);
    await page.reload();
    await ready(page);
    await expect(page.locator('#focus-overlay')).toHaveClass(/open/);
    await expect(part(page, 'Do')).toHaveAttribute('aria-current', 'step');
    expect(await page.evaluate(() => focusStartTime), 'the same Focus run').toBe(startedAt);

    // Exit is the pause: it logs what was done, and the row resumes at Do with only the rest of the time.
    await page.locator('#focus-overlay').getByRole('button', { name: 'Exit', exact: true }).click();
    await expect(page.locator('#focus-overlay')).not.toHaveClass(/open/);
    await expect(panel(page)).toBeHidden();
    await openCard(page, item.id);
    await press(page, item.id, 'Resume session');
    await expect(part(page, 'Do')).toHaveAttribute('aria-current', 'step');
    expect(await page.evaluate(() => pomodoroWorkMin)).toBe(14);
  });

  test('a prepared session says Ready and shows its parts, materials and checks in Focus', async ({ page }) => {
    await openApp(page, { size: device.size, sessions: [prepared('s-ready', 1)] });
    const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' });
    await expect(row(page, id).locator('summary .learning-chip')).toHaveText('✓ Learning session Ready');
    await expect(home(page).locator('.learning-chip')).toHaveText('✓ Learning session Ready');
    // The main Start of My Day opens the session too.
    await home(page).getByRole('button', { name: 'Start session: Study tool use' }).click();
    await expect(panel(page)).not.toContainText('Not prepared');
    await expect(panel(page)).not.toContainText('You can still start');
    expect(await page.evaluate(() => pomodoroWorkMin), 'Focus is as long as the session').toBe(60);
    const link = panel(page).getByRole('link', { name: 'Tool use guide' });
    await expect(link).toHaveAttribute('href', 'https://example.org/tools');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(panel(page)).toContainText('needs a login');
    await expectFits(page, '#focus-learning-panel');
    await shot(page, `${device.name}-focus-ready`);
    await part(page, 'Do').locator('summary').click();
    await expect(part(page, 'Do')).toContainText('Define a weather tool');
    await part(page, 'Verify').locator('summary').click();
    await expect(part(page, 'Verify')).toContainText('The model calls the tool with the right arguments');
    // Hide and Exit stay on screen however long the session is.
    await expect(page.locator('#focus-hide-btn')).toBeInViewport({ ratio: 1 });
  });

  test('a session whose materials were checked over 7 days ago is Blocked, offers its fallbacks and still starts', async ({ page }) => {
    await openApp(page, { size: device.size, sessions: [prepared('s-old', 8, { prep: { status: 'ready' } })] });
    const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-old' });
    await expect(row(page, id).locator('summary .learning-chip')).toHaveText('! Learning session Blocked: material check too old');
    await expect(home(page).locator('.learning-blocked')).toContainText('You can still start.');
    await expectFits(page, '#household-next');
    await home(page).scrollIntoViewIfNeeded();
    await shot(page, `${device.name}-home-blocked`);
    await openCard(page, id);
    const block = row(page, id).locator('.learning-blocked');
    await expect(block).toContainText('The materials were last checked more than 7 days ago. You can still start.');
    await expect(block.locator('li')).toHaveText([/Course video.*needs a login/, /Printed notes, page 12.*offline/]);
    await row(page, id).scrollIntoViewIfNeeded();
    await expectFits(page, `[data-plan-item-id="${id}"]`);
    await shot(page, `${device.name}-row-blocked`);
    await press(page, id, 'Start session');
    await expect(panel(page).locator('.learning-blocked')).toContainText('You can still start');
    await expect(panel(page)).toContainText('not checked in the last 7 days');
    await shot(page, `${device.name}-focus-blocked`);
  });

  test('text at 200% stays readable: nothing is cut off and nothing scrolls sideways', async ({ page }) => {
    await openApp(page, { size: device.size, sessions: [prepared('s-old', 8)] });
    const id = await addItem(page, 'Study tool use with a title that is long enough to wrap', { activity: 'learn', learningSessionId: 's-old' });
    await page.addStyleTag({ content: 'html{font-size:200%}' });
    await expectFits(page, '#household-next');
    await home(page).scrollIntoViewIfNeeded();
    await shot(page, `${device.name}-home-200`);
    await openCard(page, id);
    await row(page, id).scrollIntoViewIfNeeded();
    await expectFits(page, `[data-plan-item-id="${id}"] .learning-badge, [data-plan-item-id="${id}"] summary`);
    await shot(page, `${device.name}-row-200`);
    await press(page, id, 'Start session');
    await expect(panel(page)).toBeVisible();
    await expectFits(page, '#focus-learning-panel');
    await expect(page.locator('#focus-hide-btn')).toBeInViewport({ ratio: 1 });
    await shot(page, `${device.name}-focus-200`);
  });

  test('text and controls of the session have enough contrast', async ({ page }) => {
    await openApp(page, { size: device.size, sessions: [prepared('s-old', 8)] });
    const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-old' });
    await addItem(page, 'Second session', { activity: 'learn', learningSessionId: 'missing' });
    await openCard(page, id);
    expect(await lowContrast(page, '#household-dashboard .learning-badge, #household-dashboard .learning-chip, #timeline-anytime .learning-badge, #timeline-anytime .learning-chip')).toEqual([]);
    await press(page, id, 'Start session');
    await expect(panel(page)).toBeVisible();
    expect(await lowContrast(page, '#focus-learning-panel, #focus-overlay :has(> #focus-hide-btn)')).toEqual([]);
  });

  test('Unlink returns a regular task, keeps the session, survives a reload, and the task can be linked again', async ({ page }) => {
    await openApp(page, { size: device.size, sessions: [prepared('s-ready', 1)] });
    const id = await addItem(page, 'Study tool use', { description: 'Keep this' });
    const plain = await itemOf(page, id);
    await edit(page, id);
    await form(page).getByRole('button', { name: 'Learn', exact: true }).click();
    await expect(chooser(page, 'learningSession')).toHaveValue('session:s-ready');
    await form(page).getByRole('button', { name: 'Save', exact: true }).click();
    expect((await itemOf(page, id)).learningSessionId).toBe('s-ready');
    // Once set, the chooser is not offered again.
    await edit(page, id);
    await expect(form(page)).toContainText('Learning session: Write a tool definition');
    await expect(form(page).getByRole('group', { name: 'Activity' })).toHaveCount(0);
    await form(page).getByRole('button', { name: 'Cancel', exact: true }).click();

    const linked = await itemOf(page, id);
    await openCard(page, id);
    await press(page, id, 'Unlink session');
    const { activity, learningSessionId, updatedAt, ...rest } = linked;
    const { updatedAt: unlinkedAt, ...after } = await itemOf(page, id);
    expect(after, 'only the link and the edit stamp changed').toEqual(rest);
    expect(unlinkedAt).toBeGreaterThan(updatedAt);
    expect([after.task, after.description, after.kind]).toEqual([plain.task, plain.description, plain.kind]);
    expect((await storedSessions(page)).map(session => session.id)).toEqual(['s-ready']);
    await page.reload();
    await ready(page);
    await expect(row(page, id).locator('.command-card')).toHaveCount(1);
    await expect(row(page, id).locator('.learning-chip, .learning-badge')).toHaveCount(0);
    expect((await itemOf(page, id)).activity).toBeUndefined();
    expect((await storedSessions(page)).length).toBe(1);
  });
});

for (const width of [320, 390, 768]) test(`the row, the home card and Focus fit a ${width} px wide screen`, async ({ page }) => {
  await openApp(page, { size: { width, height: 800 }, sessions: [prepared('s-old', 8)] });
  const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-old' });
  await expect(home(page).locator('.learning-chip')).toBeVisible();
  await expectFits(page, '#household-next');
  await openCard(page, id);
  await expectFits(page, `[data-plan-item-id="${id}"]`);
  await press(page, id, 'Start session');
  await expectFits(page, '#focus-learning-panel');
  await shot(page, `${width}-focus`);
});

test('a regular task is unchanged: same stored shape, same controls, and Focus has no session panel', async ({ page }) => {
  await openApp(page);
  await openForm(page);
  await form(page).locator('[name=title]').fill('Laundry');
  await form(page).locator('[name=kind]').selectOption('task');
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  const item = await itemNamed(page, 'Laundry');
  expect(Object.keys(item).sort()).toEqual(['done', 'doneAt', 'id', 'kind', 'task', 'updatedAt', 'updatedBy', 'when']);
  expect(await storedSessions(page)).toEqual([]);
  await openCard(page, item.id);
  await expect(row(page, item.id).locator('.learning-badge, .learning-chip')).toHaveCount(0);
  await press(page, item.id, 'Start Focus');
  await expect(page.locator('#focus-overlay')).toHaveClass(/open/);
  await expect(page.locator('#focus-overlay')).not.toHaveClass(/has-learning/);
  await expect(panel(page)).toBeHidden();
  expect(await page.evaluate(() => pomodoroWorkMin)).toBe(25);
});

test('logged time is identical to an ordinary Focus run of the same length, for an early exit, a reload and a full run', async ({ page }) => {
  test.setTimeout(60000);
  // One session per run: a second run of the same one would only have the time that is left.
  const RUNS = ['exit', 'reload', 'full'];
  // The six runs move the clock on by more than 3 hours. From noon (openApp) they stay in one plan day.
  await openApp(page, { sessions: RUNS.map(run => prepared(`s-${run}`, 1, { timebox: { learn: 10, do: 10, verify: 3, teach: 2 } })) });
  const base = await page.evaluate(() => Date.now());
  const learn = {}, plain = {};
  for (const run of RUNS) { learn[run] = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: `s-${run}` }); plain[run] = await addItem(page, 'Write report'); }
  const logged = {};
  let clock = base + 60000;
  await openAgenda(page);
  await page.locator('#timeline-anytime .pc-more').click(); // six tasks: the lane first shows four
  for (const [name, ids, button] of [['learn', learn, 'Start session'], ['plain', plain, 'Start Focus']]) {
    logged[name] = [];
    for (const run of RUNS) {
      const id = ids[run];
      const before = new Set((await timed(page)).map(entry => entry.id));
      await page.clock.setFixedTime(clock);
      await openCard(page, id);
      await row(page, id).getByRole('button', { name: button, exact: true }).click();
      await page.waitForFunction(() => pomodoroPhase === 'work');
      await page.evaluate(() => accountingCoordinator().drain());
      const start = await page.evaluate(() => focusStartTime);
      if (name === 'learn' && run === 'exit') {
        // Moving through the parts, and back to the first one, writes no time.
        await panel(page).getByRole('button', { name: 'Next: Do' }).click();
        await part(page, 'Learn').locator('summary').click();
        await panel(page).getByRole('button', { name: 'Go to Learn' }).click();
      }
      await page.clock.setFixedTime(start + 12 * 60000);
      if (run === 'reload') { await page.reload(); await ready(page); await openAgenda(page); await page.evaluate(() => { if (!timelineAnytimeExpanded) toggleTimelineAnytime(); }); }
      if (run === 'full') {
        await page.clock.setFixedTime(start + 25 * 60000);
        await page.evaluate(() => endWorkSession());
        await page.waitForFunction(() => pomodoroPhase === 'break');
        await expect(panel(page)).toBeHidden();
        // TASK-102: a session run that reaches its end opens the finish sheet. An ordinary run does not.
        const sheet = page.locator('#learning-finish');
        if (name === 'learn') await sheet.getByRole('button', { name: 'Not now' }).click();
        await expect(sheet).toBeHidden();
      }
      await page.evaluate(() => confirmExitFocus());
      await expect(page.locator('#focus-overlay')).not.toHaveClass(/open/);
      await page.evaluate(() => accountingCoordinator().drain());
      const added = (await timed(page)).filter(entry => !before.has(entry.id));
      expect(added.length, `${name} ${run}: one entry`).toBe(1);
      const { id: entryId, ts, tsStart, activity, planItemId, updatedAt, createdAt, originalLabel, ...facts } = added[0];
      expect([activity, planItemId, tsStart]).toEqual([name === 'learn' ? 'Study tool use' : 'Write report', id, start]);
      logged[name].push({ minutes: (ts - tsStart) / 60000, originalLabel, ...facts });
      clock = start + 40 * 60000;
    }
  }
  expect(logged.learn.map(entry => entry.minutes)).toEqual([12, 12, 25]);
  const comparable = list => list.map(({ date, ...entry }) => Object.fromEntries(Object.entries(entry).filter(([key]) => !/revision|writer|write|op/i.test(key))));
  expect(comparable(logged.learn)).toEqual(comparable(logged.plain));
  expect(await page.evaluate(() => document.getElementById('pomo-work-min').value), 'the owner\'s own Work length is kept').toBe('25');
});

/** Ways a start fails: [name, make it fail, make it work again]. All but the first are replaced app functions. */
const REFUSALS = [
  ['this device\'s clock is behind the last entry', async (page, now) => {
    const plain = await addItem(page, 'Earlier work');
    await page.clock.setFixedTime(now + 60000);
    await openCard(page, plain); await press(page, plain, 'Start Focus'); await inWork(page); await drain(page);
    await page.clock.setFixedTime(now + 11 * 60000); await exitFocus(page);
    await page.clock.setFixedTime(now + 2 * 60000);
  }, (page, now) => page.clock.setFixedTime(now + 20 * 60000), true],
  ['accounting does not take the start', page => page.evaluate(() => { globalThis.__stage = stageAccountingChange; stageAccountingChange = async () => false; }), page => page.evaluate(() => { stageAccountingChange = globalThis.__stage; }), true],
  ['the start throws', page => page.evaluate(() => { globalThis.__stage = stageAccountingChange; stageAccountingChange = async () => { throw new Error('injected'); }; }), page => page.evaluate(() => { stageAccountingChange = globalThis.__stage; }), true],
  ['nobody is signed in to accounting', page => page.evaluate(() => { globalThis.__identity = accountingIdentity; accountingIdentity = () => null; }), page => page.evaluate(() => { accountingIdentity = globalThis.__identity; }), true],
  ['time is not confirmed yet', page => page.evaluate(() => { globalThis.__blocks = timeAckBlocks; timeAckBlocks = () => true; }), page => page.evaluate(() => { timeAckBlocks = globalThis.__blocks; }), false],
];
test('TASK-142: after a reload the next round does not take over the length of a learning run, but that of a regular task', async ({ page }) => {
  test.setTimeout(60000);
  await openApp(page, { sessions: ['a', 'b', 'c'].map(name => prepared(`s-${name}`, 1, { timebox: { learn: 10, do: 15, verify: 3, teach: 2 } })) });
  const learn = {}; for (const name of ['a', 'b', 'c']) learn[name] = await addItem(page, `Study ${name}`, { activity: 'learn', learningSessionId: `s-${name}` });
  const plain = await addItem(page, 'Write report'), plain2 = await addItem(page, 'Call the bank');
  const again = async () => { await drain(page); await page.reload(); await ready(page); await page.waitForFunction(() => pomodoroPhase !== 'idle' && PlanAuthority.current()); };
  const lengths = () => page.evaluate(() => [pomodoroWorkMin, pomodoroBreakMin]);
  /** Starts the task with the owner's own lengths in the form; a reload in Focus or in the break; then Skip break. Answers the lengths of the run and of the next round. */
  const run = async (id, own, where) => {
    await page.evaluate(own => { document.getElementById('pomo-work-min').value = own[0]; document.getElementById('pomo-break-min').value = own[1]; if (!LearningUI.startFocus(own[2])) enterFocusMode({ task: 'Report', planItemId: own[2], autoStart: true }); }, [...own, id]);
    await inWork(page); await drain(page); const first = await lengths(), from = await page.evaluate(() => focusStartTime);
    if (where === 'Focus') await again();
    await page.clock.setFixedTime(from + first[0] * 60000); await page.evaluate(() => endWorkSession()); await page.waitForFunction(() => pomodoroPhase === 'break'); await drain(page);
    const later = page.locator('#learning-finish').getByRole('button', { name: 'Not now' }); if (await later.isVisible()) await later.click();
    if (where === 'break') await again();
    await page.evaluate(() => skipBreak()); await page.waitForFunction(() => pomodoroPhase === 'work'); await drain(page); const next = await lengths();
    await page.evaluate(() => confirmExitFocus()); await expect(page.locator('#focus-overlay')).not.toHaveClass(/open/); await drain(page);
    await page.clock.setFixedTime(from + (first[0] + 30) * 60000); return [first, next];
  };
  expect(await run(learn.a, [25, 10], 'Focus')).toEqual([[30, 10], [25, 10]]);
  expect(await run(learn.b, [25, 10], 'break')).toEqual([[30, 10], [25, 10]]);
  expect(await run(plain, [50, 10], 'Focus')).toEqual([[50, 10], [50, 10]]);
  expect(await run(plain2, [50, 10], 'break')).toEqual([[50, 10], [50, 10]]);
  // The own length that a reload took out of the form is what a learning run gives back.
  await page.evaluate(id => { document.getElementById('pomo-work-min').value = 50; enterFocusMode({ task: 'Report', planItemId: id, autoStart: true }); }, plain); await inWork(page); await again();
  await page.evaluate(() => confirmExitFocus()); await expect(page.locator('#focus-overlay')).not.toHaveClass(/open/); await drain(page);
  await page.evaluate(id => { LearningUI.startFocus(id); }, learn.c); await inWork(page); await drain(page); expect([(await lengths())[0], await workField(page)]).toEqual([30, '50']);
});

for (const [name, refuse, allow, opens] of REFUSALS) test(`a refused start gives the owner's Work length back: ${name}`, async ({ page }) => {
  test.setTimeout(60000);
  await openApp(page, { sessions: [prepared('s-ready', 1)] });
  const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' }), plain = await addItem(page, 'Write report');
  const now = await page.evaluate(() => Date.now()), screen = page.locator('#focus-overlay');
  await autofillGuardDone(page);
  const start = () => page.evaluate(id => Promise.resolve(LearningUI.startFocus(id)).catch(error => error.message), id);
  await refuse(page, now);
  expect(await start()).not.toBe(true);
  expect(await page.evaluate(() => pomodoroPhase)).toBe('idle');
  if (opens) {
    // The refused screen is still for this session. Leaving it gives the owner's value back, also after a second refusal.
    await expect(screen).toHaveClass(/open/);
    expect(await workField(page)).toBe('60');
    await start();
    await screen.getByRole('button', { name: 'Exit', exact: true }).click();
  }
  await expect(screen).not.toHaveClass(/open/);
  expect(await workField(page)).toBe('25');
  if (opens) {
    // Its own Start runs the session, and then the value comes back too.
    await start();
    await allow(page, now);
    await page.locator('#focus-start-btn').click();
    await inWork(page);
    expect(await page.evaluate(() => [pomodoroWorkMin, activeFocusPlanItemId])).toEqual([60, id]);
    await expect(panel(page)).toBeVisible();
    expect(await workField(page)).toBe('25');
    await drain(page); await exitFocus(page);
  } else await allow(page, now);
  await openCard(page, plain);
  await press(page, plain, 'Start Focus');
  await inWork(page);
  expect(await page.evaluate(() => pomodoroWorkMin), 'a regular Focus run is as long as the owner set').toBe(25);
});

test('a Work length the owner types on a refused screen is used and kept', async ({ page }) => {
  await openApp(page, { sessions: [prepared('s-ready', 1)] });
  const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' });
  await autofillGuardDone(page);
  await REFUSALS[1][1](page);
  await page.evaluate(id => LearningUI.startFocus(id), id);
  await page.locator('#pomo-work-min').fill('40');
  await REFUSALS[1][2](page);
  await page.locator('#focus-start-btn').click();
  await inWork(page);
  expect(await page.evaluate(() => pomodoroWorkMin)).toBe(40);
  expect(await workField(page)).toBe('40');
});

for (const [name, inject] of [
  ['inside the panel', () => { document.getElementById('focus-learning-panel').closest = () => { throw new Error('injected'); }; }],
  ['in place of the panel', () => { LearningUI.renderFocusPanel = () => { throw new Error('injected'); }; }],
  ['in the plan it reads', () => { const items = PlanAuthority.items; Object.defineProperty(globalThis, 'PlanAuthority', { value: { ...PlanAuthority, items(...args) { if (/drawFocusPanel/.test(new Error().stack)) throw new Error('injected'); return items.apply(this, args); } } }); }],
]) test(`an error ${name} never keeps Focus from starting, ending and logging`, async ({ page }) => {
  const warned = [];
  page.on('console', message => { if (message.type() === 'warning' && /injected/.test(message.text())) warned.push(message.text()); });
  await openApp(page, { sessions: [prepared('s-ready', 1)] });
  const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' });
  await page.clock.setFixedTime(await page.evaluate(() => Date.now()) + 60000);
  await page.evaluate(inject);
  await runFor(page, id, 8);
  expect(warned.length, 'the error did happen').toBeGreaterThan(0);
  expect(await page.evaluate(() => [pomodoroPhase, focusModeOn])).toEqual(['idle', false]);
  expect((await timed(page)).map(entry => [entry.activity, entry.planItemId, (entry.ts - entry.tsStart) / 60000])).toEqual([['Study tool use', id, 8]]);
});

test('the form says when a session is already on another task, and offers it last', async ({ page }) => {
  await openApp(page, { sessions: [prepared('s-ready', 1)] });
  const first = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' }), second = await addItem(page, 'Read again');
  await edit(page, second);
  await form(page).getByRole('button', { name: 'Learn', exact: true }).click();
  await expect(chooser(page, 'learningSession').locator('option')).toHaveText(['New basic session: Write a tool definition (AI engineering)', 'Write a tool definition (Ready, already on “Study tool use”)']);
  await form(page).getByRole('button', { name: 'Save', exact: true }).scrollIntoViewIfNeeded();
  await shot(page, 'PC-form-session-in-use');
  await form(page).getByRole('button', { name: 'Cancel', exact: true }).click();
  await openCard(page, first); await press(page, first, 'Unlink session');
  await edit(page, second);
  await expect(chooser(page, 'learningSession').locator('option').first()).toHaveText('Write a tool definition (Ready)');
});

test('a refused task leaves no unused session behind', async ({ page }) => {
  await openApp(page);
  for (const title of ['One', 'Two', 'Three']) await addItem(page, title, {}, 'priority');
  await openForm(page);
  await form(page).locator('[name=title]').fill('Fourth priority');
  await form(page).getByRole('button', { name: 'Learn', exact: true }).click();
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(form(page).getByRole('alert')).toContainText('already full');
  expect(await storedSessions(page)).toEqual([]);
  expect(await itemNamed(page, 'Fourth priority')).toBeUndefined();
});

test('an SOP chosen in the form opens as a run on the row; unlinking it returns a regular task', async ({ page }) => {
  await openApp(page, { sops: { schemaVersion: 1, sops: [{ id: 'sop1', title: 'Weekly review', steps: [{ id: 'st1', text: 'Clear inbox' }], updatedAt: 1790000000000 }], links: {}, runs: {} } });
  await openForm(page);
  await form(page).locator('[name=title]').fill('Review the week');
  await form(page).getByRole('button', { name: 'SOP', exact: true }).click();
  await expect(chooser(page, 'activitySop')).toBeVisible();
  await form(page).getByRole('button', { name: 'Add', exact: true }).click();
  const item = await itemNamed(page, 'Review the week');
  expect([item.activity, item.sopId]).toEqual(['sop', 'sop1']);
  await expect(row(page, item.id).locator('.sop-badge')).toContainText('SOP 0/1 · Next: Clear inbox');
  await openCard(page, item.id);
  await press(page, item.id, 'Open SOP');
  await page.locator('[data-sop-unlink]').evaluate(button => button.click());
  await expect(row(page, item.id).locator('.sop-badge')).toHaveCount(0);
  const after = await itemOf(page, item.id);
  expect([after.activity, after.sopId, after.task]).toEqual([undefined, undefined, 'Review the week']);
});

test('an item whose session is not on this device still starts, from its own title', async ({ page }) => {
  await openApp(page);
  const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 'elsewhere' });
  await expect(row(page, id).locator('summary .learning-chip')).toContainText('Not prepared');
  await openCard(page, id);
  await press(page, id, 'Start session');
  await expect(panel(page).locator('h2')).toHaveText('Study tool use');
  await panel(page).getByRole('button', { name: 'Next: Do' }).click();
  await expect(part(page, 'Do')).toHaveAttribute('aria-current', 'step');
  expect(await storedSessions(page), 'nothing is invented for a session that may still arrive').toEqual([]);
});

test('without its session on this device, an Exit in Learn still offers Resume for the time left, also after a reload', async ({ page }) => {
  await openApp(page);
  const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 'elsewhere' });
  await page.clock.setFixedTime(await page.evaluate(() => Date.now()) + 60000);
  await runFor(page, id, 8);
  await page.reload(); await ready(page);
  await home(page).getByRole('button', { name: 'Resume session: Study tool use' }).click();
  await inWork(page);
  expect(await page.evaluate(() => pomodoroWorkMin)).toBe(17);
  expect(await storedSessions(page)).toEqual([]);
});

// TASK-098: every new Focus run opens at the top, with the clock in view. Hide, then Open focus, keeps the place in the same run.
const LANDSCAPE = { size: { width: 568, height: 260 } }; // a small phone held sideways, with the browser's bars
const place = page => page.evaluate(() => {
  const screen = document.getElementById('focus-overlay'), clock = document.getElementById('focus-countdown').getBoundingClientRect();
  return { top: Math.round(screen.scrollTop), room: screen.scrollHeight - screen.clientHeight, clockInView: clock.top >= 0 && clock.bottom <= innerHeight };
});
const scrollFocus = async (page, top) => {
  await page.evaluate(top => { document.getElementById('focus-overlay').scrollTop = top; }, top);
  return (await place(page)).top;
};
const start = async (page, id, name) => { await openCard(page, id); await press(page, id, name); await inWork(page); await drain(page); };
const atTop = async (page, message) => expect(await place(page), message).toMatchObject({ top: 0, clockInView: true });
/** Hides the running session and opens it again with the button on My Day. */
async function hideAndReopen(page) {
  await page.evaluate(() => document.getElementById('focus-hide-btn').click());
  await expect(page.locator('#focus-overlay')).not.toHaveClass(/open/);
  await drain(page);
  await page.getByRole('button', { name: 'Open focus', exact: true }).first().click();
  await expect(page.locator('#focus-overlay')).toHaveClass(/open/);
}

for (const device of [PC, PHONE]) for (const zoom of [100, 200]) test(`${device.name}, ${zoom}% text: a new run opens at the top, and Hide keeps the place in a run`, async ({ page }) => {
  await openApp(page, { size: device.size, sessions: [prepared('s-ready', 1)] });
  const learn = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' }), regular = await addItem(page, 'Laundry');
  await page.clock.setFixedTime(await page.evaluate(() => Date.now()) + 60000);
  await page.addStyleTag({ content: `html{font-size:${zoom}%}` });
  await start(page, learn, 'Start session');
  await shot(page, `scroll-${device.name}-${zoom}-1-first`);
  await atTop(page, 'the first run');
  const down = await scrollFocus(page, 150);
  expect(down, 'the screen has something to scroll').toBe(150);
  await hideAndReopen(page);
  await shot(page, `scroll-${device.name}-${zoom}-2-reopened`);
  expect((await place(page)).top, 'the same run keeps its place').toBe(down);
  await scrollFocus(page, 1e6);
  await page.clock.setFixedTime(await page.evaluate(() => focusStartTime) + 8 * 60000);
  await exitFocus(page);
  await start(page, learn, 'Resume session');
  await shot(page, `scroll-${device.name}-${zoom}-3-after-exit`);
  await atTop(page, 'a new run after Exit');
  await scrollFocus(page, 1e6);
  await exitFocus(page);
  await start(page, regular, 'Start Focus');
  await shot(page, `scroll-${device.name}-${zoom}-4-regular`);
  await atTop(page, 'a regular run after a scrolled one');
  expect((await timed(page)).map(entry => (entry.ts - entry.tsStart) / 60000), 'logged time is unchanged').toEqual([8]);
});

test('a regular run opens at the top on a phone held sideways, where its screen scrolls too', async ({ page }) => {
  await openApp(page, { size: LANDSCAPE.size });
  const id = await addItem(page, 'Laundry');
  await page.clock.setFixedTime(await page.evaluate(() => Date.now()) + 60000);
  await start(page, id, 'Start Focus');
  await atTop(page, 'the first run');
  const down = await scrollFocus(page, 1e6);
  expect(down, 'the screen has something to scroll').toBeGreaterThan(0);
  await hideAndReopen(page);
  expect((await place(page)).top, 'the same run keeps its place').toBe(down);
  await exitFocus(page);
  await start(page, id, 'Start Focus');
  await atTop(page, 'a new run after Exit');
});

/** Shows or takes away the line a background save adds to the status notice. It is the test's own, because the app takes its line away
 *  as soon as the save is confirmed. */
const savingLine = (page, shown) => page.evaluate(async shown => {
  const line = document.getElementById('test-saving') || Object.assign(document.createElement('div'), { id: 'test-saving', className: 'time-ack-status', textContent: 'Saving…', style: 'position:static;transform:none;width:100%' });
  document.getElementById('status-dock').prepend(line); line.hidden = !shown;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}, shown);
/** The control with the focus, and how far the status notice covers it. */
const focused = page => page.evaluate(() => {
  const el = document.activeElement, at = el.getBoundingClientRect(), dock = document.getElementById('status-dock').getBoundingClientRect();
  return { name: el.matches('summary') ? el.firstChild.textContent : el.tagName, keyboard: el.matches(':focus-visible'), under: Math.max(0, Math.round(at.bottom - dock.top)),
    noticeTop: Math.round(dock.top), top: Math.round(document.getElementById('focus-overlay').scrollTop) };
});
/** Scrolls until the focused control ends just above the notice. */
const scrollJustAboveNotice = page => page.evaluate(() => { document.getElementById('focus-overlay').scrollTop += document.activeElement.getBoundingClientRect().bottom - document.getElementById('status-dock').getBoundingClientRect().top + 4; });
/** Waits until the app's own "Saving…" is gone and keeps it away, so that only the line of the test changes the notice while it is measured. */
const quiet = page => page.waitForFunction(() => {
  if (/Saving/.test(document.getElementById('status-dock').innerText)) return false;
  globalThis.renderTimeAckStatus = () => {};
  return true;
});
async function startLearning(page, size) {
  await openApp(page, { size, sessions: [prepared('s-ready', 1)] });
  const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' });
  await start(page, id, 'Start session');
  await quiet(page); // the app's line going away while the line of the test comes would hide the growth these cases measure (TASK-122)
  await noticeSettled(page);
}

for (const device of [PC, PHONE]) test(`${device.name}: a control the keyboard is on moves clear when a background save makes the status notice taller`, async ({ page }) => {
  await startLearning(page, device.size);
  await page.evaluate(() => { const screen = document.getElementById('focus-overlay'); screen.tabIndex = -1; screen.focus(); });
  for (let i = 0; i < 12 && (await focused(page)).name !== 'Do'; i++) await page.keyboard.press('Tab');
  await scrollJustAboveNotice(page);
  const before = await focused(page);
  expect(before).toMatchObject({ name: 'Do', keyboard: true, under: 0 });
  await savingLine(page, true);
  await shot(page, `notice-${device.name}`);
  const after = await focused(page);
  console.log(`[TASK-098] ${device.name} Tab: page moved ${after.top - before.top} px`);
  expect(after.noticeTop, 'the notice grew').toBeLessThan(before.noticeTop);
  expect(after, 'the row the keyboard is on is clear of the notice').toMatchObject({ name: 'Do', under: 0 });
  // Someone who scrolled on, away from that row, is not pulled back to it. TASK-154: a healthy run shows no notice any more; with this standing
  // message the row is under the notice before it grows, as it was. (Without one the row is in plain view, and is rightly moved clear: above.)
  await savingLine(page, false);
  await page.evaluate(() => { globalThis.renderFocusRecoveryStatus = () => {}; const line = document.getElementById('focus-recovery-status'); line.textContent = 'Retained-unproven Focus data remains unchanged. It has not been activated.'; line.hidden = false; });
  await noticeSettled(page);
  await scrollFocus(page, 0);
  const place0 = await scrollFocus(page, 10);
  await savingLine(page, true);
  expect((await place(page)).top).toBe(place0);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });
  for (const zoom of [100, 200]) test(`phone, ${zoom}% text: a heading that was tapped does not move the page when a background save makes the status notice taller`, async ({ page }) => {
    await startLearning(page, PHONE.size);
    await page.addStyleTag({ content: `html{font-size:${zoom}%}` });
    // Tap the heading where it is in reach, then read on until it is just above the notice.
    await part(page, 'Do').locator('summary').evaluate(summary => { document.getElementById('focus-overlay').scrollTop += summary.getBoundingClientRect().bottom - 300; });
    await part(page, 'Do').locator('summary').tap();
    await expect(part(page, 'Do'), 'the tap opened the part').toHaveAttribute('open', '');
    await noticeSettled(page);
    await scrollJustAboveNotice(page);
    const before = await focused(page);
    expect(before).toMatchObject({ name: 'Do', keyboard: false, under: 0 });
    await savingLine(page, true);
    await shot(page, `notice-tap-${zoom}`);
    const after = await focused(page);
    console.log(`[TASK-098] tap ${zoom}%: page moved ${after.top - before.top} px`);
    expect(after.noticeTop, 'the notice grew').toBeLessThan(before.noticeTop);
    expect(after.top, 'the page did not move').toBe(before.top);
    expect(after.under, 'the notice reaches the tapped heading, so this is the case where the page used to move').toBeGreaterThan(0);
  });
});
