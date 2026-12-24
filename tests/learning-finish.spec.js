// TASK-102 (L4a, DECISIONS #71) — finishing a Learning Session, on a PC and on a 360 px phone.
// The app is the real page; the account is synthetic and its server room is tests/ack-room.js, here with the learning documents.
// Two devices, offline and the real database SDK are in tests/learning-sync.spec.js; the rules in learning-outcome.test.js.
// Set LEARNING_UI_SHOTS=<folder> to keep the screenshots.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addLesson, addPhase, addStep, createLearningPlan } from '../learning-plan-model.js';
import { ackRoom, ackReady } from './ack-room.js';

const NOON = new Date().setUTCHours(12, 0, 0, 0);
const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = 'learner', ROOM = `uid_${UID}`, KEPT = `ta3-learning-finish:${ROOM}`;
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const PC = { name: 'PC', size: { width: 1280, height: 900 } }, PHONE = { name: 'phone', size: { width: 360, height: 740 } };
let server, appUrl;

test.describe.configure({ timeout: 60000 });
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
const FIRST = 'Write a tool definition a model can call', SECOND = 'Explain why the description matters';
const lesson = (id = 's1', changes = {}) => ({ id, learningPlanId: 'plan', stepId: 'step-1', objectives: [FIRST, SECOND], exercises: ['Define a weather tool'],
  verification: ['The model calls the tool'], timebox: { learn: 10, do: 10, verify: 3, teach: 2 },
  materials: [{ title: 'Guide', url: 'https://example.org/tools', kind: 'doc', access: 'open', reachable: true, checkedAt: NOON - 3600000 }], ...changes });

async function openApp(page, { sessions = [lesson()], size = PC.size, seed = {} } = {}) {
  await page.clock.setFixedTime(NOON); // a run started late in the evening would pass midnight, and yesterday's tasks cannot be started
  await page.setViewportSize(size);
  page.on('dialog', dialog => dialog.accept());
  await page.route('https://**/*', route => route.abort());
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.addInitScript(({ room, seed }) => {
    HTMLMediaElement.prototype.play = () => Promise.resolve();
    if (localStorage.getItem('__l4-seeded')) return;
    localStorage.setItem('__l4-seeded', '1');
    localStorage.setItem('ta3-onboarded', '1');
    sessionStorage.setItem('ta3-session-started', '1');
    localStorage.setItem(`ta3-tz:${room}`, 'UTC');
    for (const [key, value] of Object.entries(seed)) localStorage.setItem(`${key}:${room}`, JSON.stringify(value));
  }, { room: ROOM, seed: {
    'ta3-settings': { hardMode: true, intervalMin: 30, deepGoal: 20, presets: [], timezone: 'UTC', activityColors: {}, sleepSetupDone: true, templates: [] },
    'ta3-learning-plans-v1': { schemaVersion: 1, plans: [learningPlan()] },
    'ta3-learning-sessions-v1': { schemaVersion: 1, sessions }, ...seed } });
  await ackRoom(page, { uid: UID, learning: true });
  await page.goto(appUrl);
  await ready(page);
}
async function ready(page) {
  await ackReady(page);
  await page.waitForFunction(() => !!globalThis.LearningFinish && !!globalThis.PlanAuthority?.current() && !!globalThis.DailyCommandCenter);
}
const addItem = (page, title = 'Study tool use', sessionId = 's1') => page.evaluate(([title, sessionId]) => {
  const item = { ...createPlanItem(title, '', 'task'), activity: 'learn', learningSessionId: sessionId };
  PlanAuthority.addItem({ destination: PlanAuthority.current(), item });
  refreshAuthoritativePlanSurfaces();
  return item.id;
}, [title, sessionId]);
const stored = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const sessionOf = async (page, id = 's1') => (await stored(page, `ta3-learning-sessions-v1:${ROOM}`)).sessions.find(session => session.id === id);
const stepsOf = async page => (await stored(page, `ta3-learning-plans-v1:${ROOM}`)).plans[0].phases[0].lessons[0].steps.map(step => step.completed);
const ledgerOf = async page => ((await stored(page, 'ta3-life-ledger-v1'))?.records || []).map(record => record.event.eventType ?? record.event.type);
const timed = page => page.evaluate(() => entries.filter(entry => !entry.deleted).map(entry => [entry.activity, (entry.ts - entry.tsStart) / 60000]));
const sheet = page => page.locator('#learning-finish');
const proof = (page, objective) => sheet(page).getByLabel(`Proof for: ${objective}`);
const row = (page, id) => page.locator(`[data-plan-item-id="${id}"]`);
const chip = (page, id) => row(page, id).locator('summary .learning-chip');
const inWork = page => page.waitForFunction(() => pomodoroPhase === 'work');
const drain = page => page.evaluate(() => accountingCoordinator().drain());
/** Opens the task's card in My Day, where its buttons are. My Day knows an open card only once it has marked it. */
async function openCard(page, id) {
  await page.evaluate(() => { for (let el = document.getElementById('timeline-anytime'); el; el = el.parentElement) if (el.tagName === 'DETAILS') el.open = true; });
  await page.waitForFunction(id => {
    const card = document.querySelector(`[data-plan-item-id="${id}"] .command-card`);
    if (card && !card.open) card.open = true;
    return card?.querySelector(':scope > summary').getAttribute('aria-expanded') === 'true';
  }, id);
}
const press = async (page, id, name) => { await openCard(page, id); await row(page, id).getByRole('button', { name, exact: true }).click(); };
/** Starts the item's Focus and lets `minutes` pass (all of the run when left out). */
async function run(page, id, minutes = null) {
  await page.evaluate(id => LearningUI.startFocus(id), id);
  await inWork(page); await drain(page);
  const { start, length } = await page.evaluate(() => ({ start: focusStartTime, length: pomodoroWorkMin }));
  await page.clock.setFixedTime(start + (minutes ?? length) * 60000 + (minutes === null ? 1000 : 0));
  if (minutes === null) await page.waitForFunction(() => pomodoroPhase === 'break');
}
const exitFocus = async page => { await page.evaluate(() => confirmExitFocus()); await expect(page.locator('#focus-overlay')).not.toHaveClass(/open/); await drain(page); };
async function shot(page, name) {
  if (process.env.LEARNING_UI_SHOTS) await page.screenshot({ path: path.join(process.env.LEARNING_UI_SHOTS, `${name}.png`), animations: 'disabled' });
}
/** Nothing cut off or scrolling sideways, and every control big enough for a finger. */
const misfits = (page, selector) => page.evaluate(selector => {
  const out = [], width = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > width) out.push('the page scrolls sideways');
  for (const root of document.querySelectorAll(selector)) {
    if (root.scrollWidth > root.clientWidth + 1 && getComputedStyle(root).display !== 'inline') out.push(`${root.id || root.className} overflows`);
    for (const el of root.querySelectorAll('button, a, textarea, p, li, h2, h3, h4')) {
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height || el.closest('.sr-only')) continue;
      if (box.left < -1 || box.right > width + 1) out.push(`${el.tagName} "${el.textContent.slice(0, 30)}" is outside the screen`);
      if (el.matches('button, textarea') && (box.height < 43.5 || box.width < 43.5)) out.push(`${el.tagName} "${el.textContent.slice(0, 30)}" is ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
  }
  return out;
}, selector);
/** Text below WCAG AA (4.5:1) against its real background. */
const lowContrast = (page, selector) => page.evaluate(selector => {
  const parse = value => { const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number); return [r, g, b, a]; };
  const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];
  const light = color => { const [r, g, b] = color.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const out = new Set(); let checked = 0;
  for (const root of document.querySelectorAll(selector)) for (const el of [root, ...root.querySelectorAll('*')]) {
    if (!(el.matches('textarea') || [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim())) || !el.getClientRects().length) continue;
    const layers = []; for (let node = el; node; node = node.parentElement) layers.unshift(parse(getComputedStyle(node).backgroundColor));
    const back = layers.reduce((base, layer) => over(layer, base), [255, 255, 255]);
    for (const pseudo of el.matches('textarea') ? [null, '::placeholder'] : [null]) {
      const [a, b] = [light(over(parse(getComputedStyle(el, pseudo).color), back)), light(back)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
      checked++; if (ratio < 4.5) out.add(`${(el.textContent.trim() || el.id).slice(0, 40)}: ${ratio.toFixed(2)}`);
    }
  }
  if (!checked) out.add('nothing was checked');
  return [...out];
}, selector);

for (const device of [PC, PHONE]) test.describe(device.name, () => {
  test('the run ends, its time is logged, and Done records proof per objective and finishes the step', async ({ page }) => {
    await openApp(page, { size: device.size });
    const id = await addItem(page);
    await page.evaluate(() => { globalThis.__seen = null; new MutationObserver(() => { if (!globalThis.__seen && document.getElementById('learning-finish')?.open) globalThis.__seen = entries.filter(entry => !entry.deleted).length; }).observe(document.documentElement, { subtree: true, childList: true, attributes: true }); });
    await run(page, id);
    await expect(sheet(page)).toBeVisible();
    expect(await page.evaluate(() => globalThis.__seen), 'the entry was there when the sheet opened').toBe(1);
    expect(await timed(page)).toEqual([['Study tool use', 25]]);
    await expect(sheet(page)).toContainText('25 min logged');
    await expect(sheet(page).getByRole('heading', { name: 'Finish session' })).toBeFocused();
    await expect(sheet(page).locator('.finish-state')).toHaveText([/Not shown yet/, /Not shown yet/]);
    await shot(page, `${device.name}-sheet-empty`);
    await proof(page, FIRST).fill('https://example.org/my-tool works');
    await proof(page, SECOND).fill('   ');
    await expect(sheet(page).locator('.finish-state')).toHaveText([/Achieved/, /Not shown yet/]);
    await sheet(page).getByLabel('What was hard?').fill('Nested parameters');
    await sheet(page).getByLabel('What is still unclear?').fill('Strict mode\nParallel calls');
    await shot(page, `${device.name}-sheet-filled`);
    await sheet(page).getByRole('button', { name: /^Done/ }).click();
    await expect(sheet(page)).toBeHidden();
    const { recordedAt, recordedBy, ...outcome } = (await sessionOf(page)).outcome;
    expect(outcome).toEqual({ gaps: ['Strict mode', 'Parallel calls', `Not shown yet: ${SECOND}`], difficulties: ['Nested parameters'], evidence: [`${FIRST}: https://example.org/my-tool works`] });
    expect([typeof recordedAt, recordedBy]).toEqual(['number', 'app']);
    expect(await page.evaluate(() => __fbTest.get('uid_learner/learning/sessions'))).toContain('Strict mode');
    expect([await stepsOf(page), await ledgerOf(page), await stored(page, KEPT)]).toEqual([[true, false], ['plan_step_completed'], null]);
    expect(await timed(page), 'saving changes no time').toEqual([['Study tool use', 25]]);
    await exitFocus(page);
    await expect(chip(page, id)).toContainText('Session finished');
    await press(page, id, 'See what you recorded');
    const link = sheet(page).getByRole('link');
    await expect(link).toHaveAttribute('href', 'https://example.org/my-tool');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(sheet(page).locator('textarea')).toHaveCount(0);
    await shot(page, `${device.name}-recorded`);
  });

  test('Exit asks nothing; Not now keeps the text through a reload; Continue leaves the step open and the next session shows the gaps', async ({ page }) => {
    await openApp(page, { size: device.size, sessions: [lesson('s1'), lesson('s2', { materials: [] })] });
    const id = await addItem(page);
    await openCard(page, id);
    await expect(row(page, id).locator('[data-learning-finish]')).toHaveCount(0);
    await run(page, id, 5);
    await exitFocus(page);
    await expect(sheet(page)).toBeHidden();
    await expect(chip(page, id)).toContainText('Ready');
    await press(page, id, 'Finish session');
    await proof(page, SECOND).fill('My own summary');
    await sheet(page).getByLabel('What is still unclear?').fill('Strict mode');
    await page.reload(); // no closing: like a crash
    await ready(page);
    await expect(chip(page, id)).toContainText('Reflection waiting');
    await press(page, id, 'Finish session');
    await expect(proof(page, SECOND)).toHaveValue('My own summary');
    await sheet(page).getByRole('button', { name: 'Not now' }).click();
    await expect(sheet(page)).toBeHidden();
    await expect(chip(page, id)).toContainText('Reflection waiting');
    expect([(await sessionOf(page)).outcome, await stepsOf(page)]).toEqual([undefined, [false, false]]);
    await row(page, id).scrollIntoViewIfNeeded();
    await shot(page, `${device.name}-row-waiting`);
    await press(page, id, 'Finish session');
    await expect(sheet(page).getByLabel('What is still unclear?')).toHaveValue('Strict mode');
    await sheet(page).getByRole('button', { name: /^Continue/ }).click();
    await expect(sheet(page)).toBeHidden();
    expect((await sessionOf(page)).outcome.gaps).toEqual(['Strict mode', `Not shown yet: ${FIRST}`]);
    expect([await stepsOf(page), await stored(page, KEPT), await timed(page)]).toEqual([[false, false], null, [['Study tool use', 5]]]);
    const next = await addItem(page, 'Study again', 's2');
    await openCard(page, next);
    await expect(row(page, next).locator('.learning-gaps li')).toHaveText(['Strict mode', `Not shown yet: ${FIRST}`]);
    await expect(chip(page, next), 'readiness is still computed').toContainText('Blocked: no reachable material');
    await row(page, next).scrollIntoViewIfNeeded();
    await shot(page, `${device.name}-row-gaps`);
    expect(await misfits(page, `[data-plan-item-id="${next}"] .learning-badge`)).toEqual([]);
    await run(page, next, 1);
    await expect(page.locator('#focus-learning-panel .learning-gaps')).toContainText('Strict mode');
    await shot(page, `${device.name}-focus-gaps`);
  });

  for (const zoom of [100, 200]) test(`the sheet fits and is readable at ${zoom}% text`, async ({ page }) => {
    await page.addInitScript(() => { window.SpeechRecognition ||= class {}; });
    await openApp(page, { size: device.size, sessions: [lesson('s1', { objectives: [FIRST, `${SECOND}, ${'averyveryverylongwordwithoutanyspaces'.repeat(3)}`] })] });
    if (zoom === 200) await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    const id = await addItem(page);
    await run(page, id);
    await proof(page, FIRST).fill('It works');
    expect([await misfits(page, '#learning-finish'), await lowContrast(page, '#learning-finish')]).toEqual([[], []]);
    await shot(page, `${device.name}-${zoom}-sheet-top`);
    await sheet(page).getByRole('button', { name: /^Continue/ }).scrollIntoViewIfNeeded();
    await expect(sheet(page).getByRole('button', { name: 'Not now' }), 'the way out stays in view').toBeInViewport({ ratio: 1 });
    await shot(page, `${device.name}-${zoom}-sheet-end`);
    await sheet(page).getByRole('button', { name: /^Continue/ }).click();
    await expect(sheet(page)).toBeHidden();
    await exitFocus(page);
    await press(page, id, 'See what you recorded');
    expect([await misfits(page, '#learning-finish'), await lowContrast(page, '#learning-finish')]).toEqual([[], []]);
    await shot(page, `${device.name}-${zoom}-recorded`);
  });
});

test('the keyboard alone finishes a session, and the page\'s own shortcuts stay out of the sheet', async ({ page }) => {
  await page.addInitScript(() => { window.SpeechRecognition = class {}; });
  await openApp(page);
  const id = await addItem(page);
  await run(page, id);
  await expect(sheet(page).getByRole('heading', { name: 'Finish session' })).toBeFocused();
  await page.keyboard.press('l');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  expect(await page.evaluate(() => [pomodoroPhase, focusModeOn, document.getElementById('log-overlay')?.classList.contains('open') || false]), 'Esc closed the sheet only').toEqual(['break', true, false]);
  await exitFocus(page);
  await openCard(page, id);
  await row(page, id).getByRole('button', { name: 'Finish session' }).focus();
  await page.keyboard.press('Enter');
  const seen = [];
  for (let i = 0; i < 11; i++) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate(() => { const el = document.activeElement; return el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.textContent; }));
    expect(await page.evaluate(() => { const el = document.activeElement, box = el.getBoundingClientRect(); return [box.top + 2, box.bottom - 2].every(y => { const at = document.elementFromPoint(box.left + box.width / 2, y); return el === at || el.contains(at); }); }), `${seen.at(-1)} is not covered`).toBe(true);
    if (i === 1) await page.keyboard.type('Typed proof');
  }
  expect(seen).toEqual(['Not now', `Proof for: ${FIRST}`, `Speak: proof for ${FIRST}`, `Proof for: ${SECOND}`, `Speak: proof for ${SECOND}`, 'What was hard?', 'Speak: what was hard', 'What is still unclear?', 'Speak: what is still unclear',
    'Done: mark the step done', 'Continue: keep the step open']);
  await page.keyboard.press('Escape');
  await expect(row(page, id).getByRole('button', { name: 'Finish session' }), 'the keyboard is back where it was').toBeFocused();
  await page.keyboard.press('Enter');
  await expect(proof(page, FIRST)).toHaveValue('Typed proof');
  await sheet(page).getByRole('button', { name: /^Done/ }).press('Enter');
  await expect(sheet(page)).toBeHidden();
  expect([(await sessionOf(page)).outcome.evidence, await stepsOf(page)]).toEqual([[`${FIRST}: Typed proof`], [true, false]]);
});

test('a refused save gives the text back, also after a reload, and a later one works', async ({ page }) => {
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 5); await exitFocus(page);
  await press(page, id, 'Finish session');
  await proof(page, FIRST).fill('Keep me');
  await page.evaluate(() => { LearningSync.recordOutcome = async () => { throw new Error('permission_denied'); }; });
  await page.setViewportSize(PHONE.size);
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page).getByRole('status')).toContainText('Your text is kept on this device');
  await expect(sheet(page).getByRole('status'), 'the owner sees it').toBeInViewport({ ratio: 1 });
  await expect(proof(page, FIRST)).toHaveValue('Keep me');
  await shot(page, 'phone-refused-save');
  expect([(await sessionOf(page)).outcome, await stepsOf(page)]).toEqual([undefined, [false, false]]);
  await page.reload(); await ready(page);
  await press(page, id, 'Finish session');
  await expect(proof(page, FIRST)).toHaveValue('Keep me');
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page)).toBeHidden();
  expect([(await sessionOf(page)).outcome.evidence, await stepsOf(page)]).toEqual([[`${FIRST}: Keep me`], [true, false]]);
});

test('a device without room says so, still saves, and never closes over text it cannot keep without asking', async ({ page }) => {
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 5); await exitFocus(page);
  await press(page, id, 'Finish session');
  await page.evaluate(key => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (name, value) { if (name === key) throw new Error('QuotaExceededError'); return set.call(this, name, value); }; }, KEPT);
  await proof(page, FIRST).fill('Only on screen');
  await expect(sheet(page).getByRole('status')).toContainText('no room to keep this text');
  page.removeAllListeners('dialog');
  let asked = '';
  page.once('dialog', dialog => { asked = dialog.message(); return dialog.dismiss(); });
  await sheet(page).getByRole('button', { name: 'Not now' }).click();
  expect(asked).toContain('Close and lose it?');
  await expect(proof(page, FIRST)).toHaveValue('Only on screen');
  await sheet(page).getByRole('button', { name: /^Continue/ }).click();
  await expect(sheet(page)).toBeHidden();
  expect((await sessionOf(page)).outcome.evidence).toEqual([`${FIRST}: Only on screen`]);
});

test('text that is too long is refused with the reason, and nothing typed is lost', async ({ page }) => {
  const objectives = Array.from({ length: 9 }, (_, i) => `Objective ${i}`);
  await openApp(page, { sessions: [lesson('s1', { objectives })] });
  const id = await addItem(page);
  await run(page, id, 5); await exitFocus(page);
  await press(page, id, 'Finish session');
  for (const objective of objectives) await proof(page, objective).fill('p'.repeat(1800));
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page).getByRole('status')).toContainText('too long to save');
  await expect(proof(page, 'Objective 8')).toHaveValue('p'.repeat(1800));
  expect([(await sessionOf(page)).outcome, await stepsOf(page)]).toEqual([undefined, [false, false]]);
});

test('text for another account is never shown, and comes back with its own', async ({ page }) => {
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 5); await exitFocus(page);
  await press(page, id, 'Finish session');
  await proof(page, FIRST).fill('Private to the learner');
  const switchTo = room => page.evaluate(room => { roomCode = room; rebindAccountLocalState(); }, room);
  await switchTo('uid_other');
  await expect(sheet(page)).toBeHidden();
  expect(await page.evaluate(() => document.getElementById('learning-finish').textContent)).toBe('');
  await page.evaluate(() => LearningFinish.open('s1'));
  await expect(sheet(page)).toBeHidden();
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('ta3-learning-finish')))).toEqual([KEPT]);
  await switchTo(ROOM);
  await page.evaluate(() => LearningFinish.open('s1'));
  await expect(proof(page, FIRST)).toHaveValue('Private to the learner');
});

test('session text is shown as text, and only web links become links', async ({ page }) => {
  const nasty = '<img src=x onerror="window.__hit=1">';
  await openApp(page, { sessions: [lesson('s1', { objectives: [nasty] }),
    lesson('s0', { outcome: { gaps: [nasty], evidence: ['javascript:window.__hit=1 https://example.org/ok" onclick="window.__hit=1', nasty], summary: nasty, recordedAt: 1, recordedBy: 'chatgpt_plugin' } })] });
  const id = await addItem(page), old = await addItem(page, 'Old', 's0');
  await openCard(page, id);
  await expect(row(page, id).locator('.learning-gaps li')).toHaveText([nasty]);
  await run(page, id, 5); await exitFocus(page);
  await press(page, id, 'Finish session');
  await expect(sheet(page).locator('.finish-objective')).toHaveText([nasty]);
  await proof(page, nasty).fill('</textarea><script>window.__hit=1</script>');
  await sheet(page).getByRole('button', { name: 'Not now' }).click();
  await press(page, id, 'Finish session');
  await expect(proof(page, nasty)).toHaveValue('</textarea><script>window.__hit=1</script>');
  await sheet(page).getByRole('button', { name: 'Not now' }).click();
  await press(page, old, 'See what you recorded');
  expect(await sheet(page).getByRole('link').evaluateAll(links => links.map(link => [link.protocol, link.getAttribute('onclick')]))).toEqual([['https:', null]]);
  expect([await page.evaluate(() => window.__hit), await sheet(page).locator('img').count()]).toEqual([undefined, 0]);
});

test('a run started in Learning Plans is asked there once, never in the sheet', async ({ page }) => {
  await openApp(page);
  await addItem(page);
  await page.evaluate(() => showView('learning'));
  await page.locator('#view-learning').getByRole('button', { name: /^Start Focus/ }).click();
  await inWork(page); await drain(page);
  const { start, length } = await page.evaluate(() => ({ start: focusStartTime, length: pomodoroWorkMin }));
  await page.clock.setFixedTime(start + length * 60000 + 1000);
  const prompt = page.locator('.learning-plan-focus-outcome');
  await expect(prompt).toBeVisible();
  await prompt.getByRole('button', { name: 'Done' }).click();
  await expect(prompt).toHaveCount(0);
  await expect(sheet(page)).toBeHidden();
  expect(await stepsOf(page)).toEqual([true, false]);
  const events = (await ledgerOf(page)).sort();
  expect(events).toEqual(['focus_session_completed', 'plan_step_completed']);
  // Finishing the session for that same step afterwards asks nothing about it and records it no second time.
  await page.evaluate(() => LearningFinish.open('s1'));
  await expect(sheet(page)).toContainText('The plan step is already done.');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page)).toBeHidden();
  expect([await stepsOf(page), (await ledgerOf(page)).sort()]).toEqual([[true, false], events]);
});

for (const [name, breakIt] of [
  ['cannot open', () => { HTMLDialogElement.prototype.showModal = () => { throw new Error('injected'); }; }],
  ['is missing', () => { LearningFinish.runEnded = () => { throw new Error('injected'); }; }],
  ['cannot read its store', () => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (key) { if (key.startsWith('ta3-learning-finish')) throw new Error('injected'); return get.call(this, key); }; }],
]) test(`logged time is the same when the sheet ${name}`, async ({ page }) => {
  await openApp(page, { sessions: [lesson('s1'), lesson('s2')] });
  const good = await addItem(page, 'One'), bad = await addItem(page, 'Two', 's2');
  await run(page, good);
  await sheet(page).getByRole('button', { name: 'Not now' }).click();
  await exitFocus(page);
  await page.evaluate(breakIt);
  await run(page, bad);
  await drain(page);
  await exitFocus(page);
  expect((await timed(page)).sort()).toEqual([['One', 25], ['Two', 25]]);
  const shape = await page.evaluate(() => entries.filter(entry => !entry.deleted).map(entry => Object.keys(entry).sort().join()));
  expect(shape[0]).toBe(shape[1]);
});

test('the sheet waits when the owner is writing something else or has another dialog open', async ({ page }) => {
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 24);
  await page.evaluate(() => { hideFocusOverlay(); document.getElementById('nav-more-dialog').showModal(); });
  await page.clock.setFixedTime(await page.evaluate(() => focusStartTime + 25 * 60000 + 1000));
  await page.waitForFunction(() => pomodoroPhase === 'break');
  await expect(chip(page, id)).toContainText('Reflection waiting');
  await expect(sheet(page)).toBeHidden();
});

test('while time is still running on the task, the row says to end it first', async ({ page }) => {
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 5);
  await page.evaluate(() => { hideFocusOverlay(); LearningFinish.open('s1'); });
  await expect(page.locator('#toast')).toContainText('Time is still running on this task');
  await expect(sheet(page)).toBeHidden();
});

test('a session longer than one Focus run is not asked about until its last run', async ({ page }) => {
  await openApp(page, { sessions: [lesson('s1', { timebox: { learn: 100, do: 100, verify: 40, teach: 10 } })] });
  const id = await addItem(page);
  await run(page, id);
  await drain(page);
  await expect(sheet(page)).toBeHidden();
  await exitFocus(page);
  await run(page, id);
  await expect(sheet(page)).toBeVisible();
  expect((await timed(page)).reduce((sum, [, minutes]) => sum + minutes, 0)).toBeGreaterThanOrEqual(250);
});

test('voice fills a box, and what it heard can be edited; the log form still has its own', async ({ page }) => {
  await page.addInitScript(() => { window.SpeechRecognition = class { start() { window.__voice = this; } stop() { this.onend(); } abort() { this.onend(); } }; });
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 5); await exitFocus(page);
  await press(page, id, 'Finish session');
  const button = sheet(page).getByRole('button', { name: 'Speak: what was hard' }), hard = sheet(page).getByLabel('What was hard?');
  await hard.fill('First.');
  await button.click();
  await expect(button).toHaveClass(/recording/);
  await page.evaluate(() => { __voice.onresult({ results: [[{ transcript: 'nested parameters' }]] }); __voice.onend(); });
  await expect(hard).toHaveValue('First. nested parameters');
  await expect(button).not.toHaveClass(/recording/);
  await hard.press('End'); await hard.pressSequentially(' again');
  await sheet(page).getByRole('button', { name: /^Continue/ }).click();
  await expect(sheet(page)).toBeHidden();
  expect((await sessionOf(page)).outcome.difficulties).toEqual(['First. nested parameters again']);
  await page.evaluate(() => { startVoiceLog(); __voice.onresult({ results: [[{ transcript: 'write report' }]] }); __voice.onend(); });
  expect(await page.evaluate(() => [document.getElementById('f-activity').value, document.getElementById('voice-btn').textContent])).toEqual(['write report', '🎤']);
});

// ── round 2 ──
/** The device has no room for a reflection from now on. */
const noRoom = page => page.evaluate(key => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (name, value) { if (name === key) throw new Error('QuotaExceededError'); return set.call(this, name, value); }; }, KEPT);
/** Answers the page's questions with `answer` and remembers them. */
function questions(page, answer = false) {
  const asked = [];
  page.removeAllListeners('dialog');
  page.on('dialog', dialog => { asked.push(dialog.message()); return answer ? dialog.accept() : dialog.dismiss(); });
  return asked;
}
async function typedWithoutRoom(page) {
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 5); await exitFocus(page);
  await press(page, id, 'Finish session');
  await noRoom(page);
  await proof(page, FIRST).fill('Precious text');
  return id;
}

test('no room and no connection: it never says kept, asks before closing, and is recorded when the connection is back', async ({ page }) => {
  await typedWithoutRoom(page);
  const asked = questions(page);
  await page.evaluate(() => { const real = LearningSync.recordOutcome; LearningSync.recordOutcome = async () => ({ status: 'unavailable' }); window.__online = () => { LearningSync.recordOutcome = real; return LearningFinish.sendWaiting(); }; });
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page).getByRole('status')).toContainText('no room to keep your reflection, so leave this open');
  await expect(sheet(page)).not.toContainText('kept on this device');
  await shot(page, 'PC-no-room-offline');
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await page.keyboard.press('Escape');
  expect(asked).toEqual(Array(2).fill('This reflection is not recorded yet, and this device has no room to keep it. Close and lose it?'));
  await expect(sheet(page)).toContainText('Precious text');
  await page.evaluate(() => window.__online());
  await expect(sheet(page)).toBeHidden();
  expect([asked.length, (await sessionOf(page)).outcome.evidence, await stepsOf(page)]).toEqual([2, [`${FIRST}: Precious text`], [true, false]]);
});

test('no room and a connection that hangs: the waiting message is honest too', async ({ page }) => {
  await typedWithoutRoom(page);
  const asked = questions(page);
  await page.evaluate(() => { LearningSync.recordOutcome = () => new Promise(() => {}); });
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page).getByRole('status')).toContainText('No connection. This device has no room', { timeout: 10000 });
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  expect(asked.length).toBe(1);
  await expect(sheet(page)).toBeVisible();
});

test('no room and refused by the account: the text stays on screen, is not called kept, and closing asks', async ({ page }) => {
  await typedWithoutRoom(page);
  const asked = questions(page);
  await page.evaluate(() => { LearningSync.recordOutcome = async () => ({ status: 'exists' }); });
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Your text was not recorded' })).toBeVisible();
  await expect(sheet(page)).toContainText('This device has no room to keep your text. Copy it before you close.');
  await expect(sheet(page)).not.toContainText('kept here');
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  expect(asked).toEqual(['This device has no room to keep your text. Close and lose it?']);
  await expect(sheet(page)).toContainText('Precious text');
  // A refusal that gives the form back says the same.
  await page.evaluate(() => { LearningFinish.reset(); LearningFinish.open('s1'); });
  await proof(page, FIRST).fill('Second try');
  await page.evaluate(() => { LearningSync.recordOutcome = async () => { throw new Error('permission_denied'); }; });
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page).getByRole('status')).toContainText('no room to keep your text, so leave this open');
  await expect(proof(page, FIRST)).toHaveValue('Second try');
});

for (const [name, show, hide] of [
  ['Log past block', () => openRetroLog(), () => closeModal('retro-overlay')],
  ['a native dialog', () => document.getElementById('nav-more-dialog').showModal(), () => document.getElementById('nav-more-dialog').close()],
  ['the recovery prompt', () => { document.getElementById('recovery-overlay').style.display = 'flex'; }, () => { document.getElementById('recovery-overlay').style.display = 'none'; }],
]) test(`the sheet waits for ${name} to close, then opens`, async ({ page }) => {
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 24);
  await page.evaluate(() => hideFocusOverlay());
  await page.evaluate(show);
  await page.evaluate(() => document.activeElement?.blur()); // nothing is being typed: only the dialog itself holds the sheet back
  await page.clock.setFixedTime(await page.evaluate(() => focusStartTime + 25 * 60000 + 1000));
  await page.waitForFunction(() => pomodoroPhase === 'break');
  await expect(page.locator('#toast')).toContainText('Finish session opens when you close this');
  await page.waitForTimeout(1000);
  await expect(sheet(page)).toBeHidden();
  await expect(chip(page, id)).toContainText('Reflection waiting');
  await page.evaluate(hide);
  await expect(sheet(page).getByRole('heading', { name: 'Finish session' })).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Not now' }).click();
  await page.waitForTimeout(700);
  await expect(sheet(page), 'asked once').toBeHidden();
});

test('a refused microphone says what to do, and a late answer never replaces "Saving…"', async ({ page }) => {
  await page.addInitScript(() => { window.SpeechRecognition = class { start() { window.__voice = this; } stop() { this.onend(); } abort() { setTimeout(() => this.onerror({ error: 'aborted' }), 0); setTimeout(() => this.onend(), 5); } }; });
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 5); await exitFocus(page);
  await press(page, id, 'Finish session');
  const button = sheet(page).getByRole('button', { name: 'Speak: what was hard' });
  await button.click();
  await page.evaluate(() => { __voice.onerror({ error: 'not-allowed' }); __voice.onend(); });
  await expect(sheet(page).getByRole('status')).toHaveText('The microphone is blocked. Allow it for this site in your browser, or type instead.');
  await button.click();
  await page.evaluate(() => { LearningSync.recordOutcome = () => new Promise(() => {}); window.__late = __voice; });
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await page.waitForFunction(() => voiceRecognition === null);
  await page.evaluate(() => { __late.onerror({ error: 'not-allowed' }); __late.onresult({ results: [[{ transcript: 'late' }]] }); });
  await expect(sheet(page).getByRole('status')).toHaveText('Saving…');
});

for (const on of [true, false]) test(`default 3 ${on ? 'on' : 'off'}: Done ${on ? 'also closes the daily learning routine and is in Life history once' : 'leaves the routine open and writes no history'}`, async ({ page }) => {
  if (!on) await page.route('**/learning-finish-ui.js*', async route => { const body = await fs.readFile(path.join(APP_ROOT, 'learning-finish-ui.js'), 'utf8'); await route.fulfill({ contentType: 'application/javascript', body: body.replace('recordsStepHistory: true', 'recordsStepHistory: false') }); });
  await openApp(page, { seed: { 'ta3-daily-routines-v1': { schemaVersion: 1, timezone: 'UTC', manual: {}, links: {}, focus: {}, skips: {},
    routines: [{ id: 'r', title: 'Learning', enabled: true, createdDate: '2026-01-01', cadence: 'daily', days: [], mode: 'anytime', targetMinutes: 30, minimumMinutes: 5, fallback: '', source: 'learning', planId: 'plan' }] } } });
  await expect(page.locator('#daily-routines')).toContainText('0 / 1');
  const id = await addItem(page);
  await run(page, id);
  await proof(page, FIRST).fill('Private proof');
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page)).toBeHidden();
  const steps = async () => (await ledgerOf(page)).filter(type => type === 'plan_step_completed').length;
  await expect(page.locator('#daily-routines')).toContainText(on ? '1 / 1' : '0 / 1');
  expect([await stepsOf(page), await steps()]).toEqual([[true, false], on ? 1 : 0]);
  expect(JSON.stringify(await stored(page, 'ta3-life-ledger-v1'))).not.toContain('Private proof');
  await page.reload(); await ready(page);
  await expect(page.locator('#daily-routines')).toContainText(on ? '1 / 1' : '0 / 1');
  expect(await steps()).toBe(on ? 1 : 0);
});

test('a Life history event that could not be saved can be tried again from the finished session', async ({ page }) => {
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 5); await exitFocus(page);
  await press(page, id, 'Finish session');
  await page.evaluate(() => { const set = Storage.prototype.setItem; window.__full = true; Storage.prototype.setItem = function (name, value) { if (window.__full && name === 'ta3-life-ledger-v1') throw new Error('QuotaExceededError'); return set.call(this, name, value); }; });
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('#toast')).toContainText('not in your Life history yet');
  await press(page, id, 'See what you recorded');
  await sheet(page).getByRole('button', { name: 'Try again' }).click();
  await expect(sheet(page).getByRole('status')).toContainText('Still not in your Life history');
  await shot(page, 'PC-history-retry');
  await page.evaluate(() => { window.__full = false; });
  await sheet(page).getByRole('button', { name: 'Try again' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Try again' })).toHaveCount(0);
  expect([(await ledgerOf(page)).filter(type => type === 'plan_step_completed').length, await stored(page, KEPT)]).toEqual([1, null]);
});

// ── round 3: a page can stop Escape only once in a row; the next one closes a dialog whatever the page does ──
/** Escape without anything typed or pressed in between, as often as asked. */
async function escapes(page, times, asked, message) {
  for (let i = 1; i <= times; i++) {
    await page.keyboard.press('Escape');
    await expect.poll(() => asked.length, { message: `Escape ${i} asks once` }).toBe(i);
    await page.waitForTimeout(200); // the browser's own close comes after the answer
    await expect(sheet(page), `open after Escape ${i}`).toBeVisible();
  }
  expect(asked).toEqual(Array(times).fill(message));
}
/** The sheet is closed for good: it does not come back by itself. */
async function staysClosed(page) {
  await expect(sheet(page)).toBeHidden();
  await page.waitForTimeout(500);
  await expect(sheet(page)).toBeHidden();
}
const LOSE_FORM = 'This text cannot be kept on this device. Close and lose it?', LOSE_SENDING = 'This reflection is not recorded yet, and this device has no room to keep it. Close and lose it?';

for (const { name, size } of [PC, PHONE]) test(`no room, Escape again and again in the form, ${name}: Cancel keeps the text, the caret and the place; OK closes`, async ({ page }) => {
  const id = await typedWithoutRoom(page);
  await page.setViewportSize(size);
  const asked = questions(page), hard = sheet(page).getByLabel('What was hard?');
  await hard.fill('nested parameters');
  await hard.evaluate(box => box.setSelectionRange(3, 6));
  await page.keyboard.press('Escape');
  await expect.poll(() => asked.length).toBe(1);
  const place = () => page.evaluate(() => { const at = document.activeElement; return [at.id, at.selectionStart, at.selectionEnd, Math.round(document.getElementById('learning-finish').scrollTop)]; });
  const before = await place();
  expect(before.slice(0, 3)).toEqual(['finish-hard', 3, 6]);
  asked.length = 0;
  await escapes(page, 4, asked, LOSE_FORM);
  expect(await place()).toEqual(before);
  await expect(proof(page, FIRST)).toHaveValue('Precious text');
  await shot(page, `${name}-escape-again`);
  await page.keyboard.type('X');
  await expect(hard, 'typing goes on where it was').toHaveValue('nesX parameters');
  const last = questions(page, true);
  await page.keyboard.press('Escape');
  await staysClosed(page);
  expect(last).toEqual([LOSE_FORM]);
  await press(page, id, 'Finish session');
  await expect(proof(page, FIRST), 'the owner chose to lose it').toHaveValue('');
});

test('no room, Escape again and again while sending: Cancel keeps it open, and it is recorded when the connection is back', async ({ page }) => {
  await typedWithoutRoom(page);
  const asked = questions(page);
  await page.evaluate(() => { const real = LearningSync.recordOutcome; LearningSync.recordOutcome = async () => ({ status: 'unavailable' }); window.__online = () => { LearningSync.recordOutcome = real; return LearningFinish.sendWaiting(); }; });
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page).getByRole('status')).toContainText('so leave this open');
  await sheet(page).getByRole('button', { name: 'Try again' }).focus();
  await escapes(page, 4, asked, LOSE_SENDING);
  await expect(sheet(page)).toContainText('Precious text');
  await expect(sheet(page).getByRole('button', { name: 'Try again' })).toBeFocused();
  await page.evaluate(() => window.__online());
  await staysClosed(page);
  expect([asked.length, (await sessionOf(page)).outcome.evidence, await stepsOf(page)]).toEqual([4, [`${FIRST}: Precious text`], [true, false]]);
});

test('no room, Escape again and again while sending: OK closes it for good, and nothing is recorded', async ({ page }) => {
  await typedWithoutRoom(page);
  const asked = questions(page);
  await page.evaluate(() => { LearningSync.recordOutcome = async () => ({ status: 'unavailable' }); });
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await expect(sheet(page).getByRole('status')).toContainText('so leave this open');
  await escapes(page, 2, asked, LOSE_SENDING);
  const last = questions(page, true);
  await page.keyboard.press('Escape');
  await staysClosed(page);
  expect([last, (await sessionOf(page)).outcome ?? null, await stepsOf(page)]).toEqual([[LOSE_SENDING], null, [false, false]]);
});

test('no room and refused: Escape again and again keeps the text on screen; the answer may also arrive in between', async ({ page }) => {
  await typedWithoutRoom(page);
  const asked = questions(page);
  await page.evaluate(() => { LearningSync.recordOutcome = () => new Promise(resolve => { window.__answer = resolve; }); });
  await sheet(page).getByRole('button', { name: /^Done/ }).click();
  await escapes(page, 1, asked, LOSE_SENDING);
  // One of the next Escapes closes the dialog (a click before allows one more to be stopped); the account refuses in the moment before the sheet is back.
  await page.evaluate(() => {
    const el = document.getElementById('learning-finish');
    new MutationObserver((_, observer) => { if (!el.open) { observer.disconnect(); window.__closed = true; window.__answer({ status: 'exists' }); } }).observe(el, { attributes: true, attributeFilter: ['open'] });
  });
  for (let i = 0; i < 4 && !await page.evaluate(() => window.__closed); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
  expect(await page.evaluate(() => window.__closed), 'the browser closed it').toBe(true);
  await expect(sheet(page).getByRole('heading', { name: 'Your text was not recorded' })).toBeVisible();
  await expect(sheet(page)).toContainText('Precious text');
  asked.length = 0;
  await escapes(page, 3, asked, 'This device has no room to keep your text. Close and lose it?');
  await expect(sheet(page)).toContainText('Precious text');
  await expect(page.locator('#toast'), 'the sheet says it, not a message').not.toContainText('was not recorded');
});

test('Escapes in the moment before the sheet is back stay out of the page behind it (TASK-106)', async ({ page }) => {
  await typedWithoutRoom(page);
  questions(page);
  await page.evaluate(() => {
    const el = document.getElementById('learning-finish'); window.__leaked = 0; window.__between = 0;
    document.addEventListener('keydown', event => { if (event.key === 'Escape') window.__leaked++; });
    new MutationObserver((_, observer) => {
      if (el.open) return;
      observer.disconnect();
      for (let i = 0; i < 25; i++) { window.__between++; document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }
    }).observe(el, { attributes: true, attributeFilter: ['open'] });
    el.close(); // what the browser does with an Escape it no longer lets a page stop
  });
  await expect(sheet(page)).toBeVisible();
  await expect(proof(page, FIRST)).toHaveValue('Precious text');
  expect(await page.evaluate(() => [window.__between, window.__leaked])).toEqual([25, 0]);
  // Closed for good, the page gets its keys back.
  questions(page, true);
  await sheet(page).getByRole('button', { name: 'Not now' }).click();
  await staysClosed(page);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__leaked)).toBe(1);
});

for (const [way, leave] of [
  ['Done', page => sheet(page).getByRole('button', { name: /^Done/ }).click()],
  ['Continue', page => sheet(page).getByRole('button', { name: /^Continue/ }).click()],
  ['Not now', async page => { questions(page, true); await sheet(page).getByRole('button', { name: 'Not now' }).click(); }],
  ['an account change', page => page.evaluate(() => LearningFinish.reset())],
]) test(`after Escapes answered with Cancel, ${way} closes the sheet once and for all`, async ({ page }) => {
  await typedWithoutRoom(page);
  await escapes(page, 3, questions(page), LOSE_FORM);
  await leave(page);
  await staysClosed(page);
  expect((await sessionOf(page)).outcome?.evidence ?? null).toEqual(way === 'Done' || way === 'Continue' ? [`${FIRST}: Precious text`] : null);
});

test('with room, one Escape closes and keeps the text; the browser asking to close the sheet (as Back may) does the same as Escape', async ({ page }) => {
  await openApp(page);
  const id = await addItem(page);
  await run(page, id, 5); await exitFocus(page);
  await press(page, id, 'Finish session');
  await proof(page, FIRST).fill('Precious text');
  const asked = questions(page);
  await page.keyboard.press('Escape');
  await staysClosed(page);
  await press(page, id, 'Finish session');
  await expect(proof(page, FIRST)).toHaveValue('Precious text');
  await page.evaluate(() => document.getElementById('learning-finish').requestClose());
  await staysClosed(page);
  await press(page, id, 'Finish session');
  await noRoom(page);
  await proof(page, FIRST).fill('Precious text 2');
  for (let i = 1; i <= 3; i++) {
    await page.evaluate(() => document.getElementById('learning-finish').requestClose());
    await page.waitForTimeout(200);
    await expect(proof(page, FIRST), `request ${i}`).toHaveValue('Precious text 2');
    await expect(sheet(page)).toBeVisible();
  }
  expect(asked).toEqual(Array(3).fill(LOSE_FORM));
});
