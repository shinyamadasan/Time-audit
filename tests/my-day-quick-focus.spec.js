// TASK-148 - My Day: the running time shows seconds, and Focus starts in one tap, idle and from a running task.
// The app is the real page; the account is synthetic and its accounting room is tests/ack-room.js.
// Set QUICK_FOCUS_SHOTS=<folder> to keep the screenshots.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ackRoom, ackReady } from './ack-room.js';
import { holdEvaluates } from './accounting-retained-action.js';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = 'quick', ROOM = `uid_${UID}`, NOON = Date.parse('2026-12-10T12:00:00Z');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const PC = { width: 1280, height: 900 }, PHONE = { width: 360, height: 740 };
const LONG = 'Finish the video editing course, chapter twelve: colour grading and the export settings for every platform';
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

const session = { id: 's-ready', learningPlanId: 'plan', stepId: 'step-1', objectives: ['Write a tool definition'], prerequisites: ['An API key'], tools: ['Editor'],
  exercises: ['Define a tool', 'Call it'], verification: ['It works'], recall: ['Why?'], expectedOutcome: 'A working tool', timebox: { learn: 20, do: 25, verify: 10, teach: 5 },
  materials: [{ title: 'Guide', url: 'https://example.org/tools', kind: 'doc', access: 'open', reachable: true, checkedAt: NOON }] };
async function openApp(page, size = PC) {
  await page.setViewportSize(size);
  await page.route('https://**/*', route => route.abort());
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  // The page's clock runs from noon at its normal speed; `advance` moves it on.
  await page.addInitScript(skew => {
    const Real = Date; window.__skew = skew;
    window.Date = class Date extends Real { constructor(...args) { super(...(args.length ? args : [Real.now() + window.__skew])); } static now() { return Real.now() + window.__skew; } };
  }, NOON - Date.now());
  await page.addInitScript(({ room, session }) => {
    HTMLMediaElement.prototype.play = () => Promise.resolve();
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1'); localStorage.setItem('ta3-onboarded', '1'); sessionStorage.setItem('ta3-session-started', '1'); localStorage.setItem(`ta3-tz:${room}`, 'UTC');
    localStorage.setItem(`ta3-settings:${room}`, JSON.stringify({ hardMode: true, intervalMin: 30, deepGoal: 20, presets: [], timezone: 'UTC', activityColors: {}, sleepSetupDone: true, templates: [] }));
    localStorage.setItem(`ta3-learning-sessions-v1:${room}`, JSON.stringify({ schemaVersion: 1, sessions: [session] }));
  }, { room: ROOM, session });
  await ackRoom(page, { uid: UID });
  await page.goto(appUrl);
  await ackReady(page);
  await page.waitForFunction(() => !!globalThis.LearningUI && !!globalThis.PlanAuthority?.current() && !!globalThis.DailyCommandCenter && accountingOnline());
}
const addItem = (page, title, fields = {}) => page.evaluate(([title, fields]) => {
  const item = { ...createPlanItem(title, '', 'priority'), ...fields };
  PlanAuthority.addItem({ destination: PlanAuthority.current(), item });
  refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh();
  return item.id;
}, [title, fields]);
const card = page => page.locator('#household-timer'), hero = page => page.locator('#household-next'), header = page => page.locator('#household-planning');
const elapsed = page => page.locator('#household-timer-elapsed');
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const drain = page => page.evaluate(() => accountingCoordinator().drain());
const advance = (page, seconds) => page.evaluate(seconds => { window.__skew += seconds * 1000; }, seconds);
const saved = page => page.evaluate(() => entries.filter(entry => !entry.deleted).map(({ activity, planItemId = null, tsStart, ts, blockIntervalMin }) => ({ activity, planItemId, tsStart, ts, blockIntervalMin })));
const started = page => page.evaluate(() => taskStartTime);
const inWork = async page => { await page.waitForFunction(() => pomodoroPhase === 'work'); await drain(page); };
const startTask = async (page, title) => { await button(hero(page), `Start: ${title}`).click(); await page.waitForFunction(() => running && !shownTimer().waits); await expect(button(card(page), 'Focus')).toBeEnabled(); };
const focusFacts = page => page.evaluate(() => ({ task: getFocusTaskLabel(), item: activeFocusPlanItemId, from: focusStartTime, open: document.getElementById('focus-overlay').classList.contains('open') }));
const shot = async (page, name) => { if (process.env.QUICK_FOCUS_SHOTS) await page.screenshot({ path: path.join(process.env.QUICK_FOCUS_SHOTS, `${name}.png`), animations: 'disabled' }); };
/** Every button of `scope` is on the screen, at least 44 px high, and the page does not scroll sideways. */
const fits = async (page, scope) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  for (const box of await scope.locator('button:visible').evaluateAll(all => all.map(el => { const r = el.getBoundingClientRect(); return { name: el.textContent, left: r.left, right: innerWidth - r.right, height: r.height, cut: el.scrollWidth - el.clientWidth }; }))) {
    expect(box.left, box.name).toBeGreaterThanOrEqual(0); expect(box.right, box.name).toBeGreaterThanOrEqual(0); expect(box.height, box.name).toBeGreaterThanOrEqual(43.5); expect(box.cut, box.name).toBeLessThanOrEqual(1);
  }
};

for (const [name, size] of [['PC', PC], ['phone', PHONE]]) {
  test(`${name}: the running time changes every second, only that text, from the same start as the entry`, async ({ page }) => {
    await openApp(page, size); const id = await addItem(page, 'Write the report'); await startTask(page, 'Write the report');
    await expect(elapsed(page)).toHaveText(/^0:0\d$/);
    // Everything the card changes in 5 seconds, and what the text was.
    const seen = await page.evaluate(() => new Promise(resolve => {
      const texts = new Set(), other = [], el = document.getElementById('household-timer-elapsed');
      const watch = new MutationObserver(all => all.forEach(change => { if (el.contains(change.target) || change.target === el) texts.add(el.textContent); else other.push(change.target.id || change.target.className); }));
      watch.observe(document.getElementById('household-timer'), { childList: true, characterData: true, subtree: true });
      setTimeout(() => { watch.disconnect(); resolve({ texts: [...texts], other, live: el.closest('[aria-live]')?.id || null }); }, 5200);
    }));
    const seconds = seen.texts.map(text => Number(text.split(':')[1]));
    expect(seconds.length).toBeGreaterThanOrEqual(4);
    expect(seconds).toEqual(seconds.map((_, i) => seconds[0] + i)); // none skipped
    expect(seen).toMatchObject({ other: [], live: null });
    await advance(page, 8 * 60); await expect(elapsed(page)).toHaveText(/^8:\d\d$/); await fits(page, card(page)); await shot(page, `${name}-running`);
    await advance(page, 54 * 60); await expect(elapsed(page)).toHaveText(/^1:02:\d\d$/); await shot(page, `${name}-running-hour`);
    const from = await started(page);
    await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden(); await drain(page);
    const [entry, ...more] = await saved(page);
    expect(more).toEqual([]); expect(entry).toMatchObject({ planItemId: id, tsStart: from, blockIntervalMin: 62 });
    expect(await page.evaluate(() => runningPlanItemId())).toBeNull();
  });

  for (const [length, seconds, minutes] of [['5 seconds', 5, 1], ['45 seconds', 45, 1], ['8 minutes', 480, 8], ['over one hour', 3725, 62]]) test(`${name}: Focus after ${length} saves that time once, linked, and Focus goes on from there`, async ({ page }) => {
    await openApp(page, size); const id = await addItem(page, 'Write the report'); await startTask(page, 'Write the report');
    const from = await started(page); await advance(page, seconds);
    await button(card(page), 'Focus').click(); await inWork(page);
    const all = await saved(page), facts = await focusFacts(page);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ activity: 'Write the report', planItemId: id, tsStart: from, blockIntervalMin: minutes });
    expect(all[0].ts - from).toBeGreaterThanOrEqual(seconds * 1000);
    expect(facts).toMatchObject({ task: 'Write the report', item: id, open: true });
    expect(facts.from).toBeGreaterThanOrEqual(all[0].ts); expect(facts.from - all[0].ts).toBeLessThan(3000); // no overlap, no gap to speak of
    expect(await page.evaluate(() => Object.values(__fbTest.get(`rooms/${roomCode}/entries`)).length)).toBe(1);
    if (seconds === 480) await shot(page, `${name}-focus-open`);
    // Focus' own time comes after it, once.
    await advance(page, 600); page.on('dialog', dialog => dialog.accept());
    await page.evaluate(() => confirmExitFocus()); await drain(page);
    const both = (await saved(page)).sort((a, b) => a.tsStart - b.tsStart);
    expect(both).toHaveLength(2); expect(both[1]).toMatchObject({ planItemId: id, tsStart: facts.from }); expect(both[1].tsStart).toBeGreaterThanOrEqual(both[0].ts);
  });

  test(`${name}: with nothing running, one tap on "Do first" starts Focus on that task; Start only tracks`, async ({ page }) => {
    await openApp(page, size); await expect(button(header(page), 'Focus')).toBeVisible();
    const id = await addItem(page, LONG); await expect(button(header(page), 'Focus')).toBeHidden(); // TASK-150: "Do first" has one
    await fits(page, header(page)); await fits(page, hero(page)); await shot(page, `${name}-idle`);
    await button(hero(page), `Focus: ${LONG}`).click(); await inWork(page);
    expect(await focusFacts(page)).toMatchObject({ task: LONG, item: id, open: true });
    expect(await saved(page)).toEqual([]);
    await page.evaluate(() => confirmExitFocus()); await drain(page); await page.waitForFunction(() => !focusModeOn);
    await startTask(page, LONG);
    expect(await page.evaluate(() => [pomodoroPhase, focusModeOn, currentTaskPlanItemId])).toEqual(['idle', false, id]);
    await fits(page, card(page)); await shot(page, `${name}-running-long-name`);
    for (const text of ['Start timer', 'Focus']) await expect(button(header(page), text)).toBeHidden();
  });
}

for (const [width, zoom] of [[320, 100], [390, 100], [768, 100], [360, 200], [1280, 200]]) test(`${width} px, text ${zoom}%: nothing is cut off, idle and running`, async ({ page }) => {
  await openApp(page, { width, height: 800 }); await addItem(page, LONG);
  if (zoom > 100) await page.evaluate(() => { const grow = () => { for (const el of document.querySelectorAll('#household-dashboard *')) if (!el.dataset.grown) { el.dataset.grown = '1'; el.dataset.size = parseFloat(getComputedStyle(el).fontSize) * 2; } for (const el of document.querySelectorAll('#household-dashboard [data-size]')) el.style.fontSize = `${el.dataset.size}px`; }; window.__grow = grow; grow(); });
  await fits(page, header(page)); await fits(page, hero(page)); await shot(page, `idle-${width}-${zoom}`);
  await startTask(page, LONG); await advance(page, 3725); await expect(elapsed(page)).toHaveText(/^1:02:/);
  if (zoom > 100) await page.evaluate(() => window.__grow());
  await fits(page, card(page)); await shot(page, `running-${width}-${zoom}`);
});

test('nothing planned: Focus opens and asks for the name', async ({ page }) => {
  await openApp(page); await button(header(page), 'Focus').click();
  await expect(page.locator('#focus-overlay')).toHaveClass(/open/); await expect(page.locator('#focus-task-input')).toBeFocused();
  expect(await page.evaluate(() => pomodoroPhase)).toBe('idle');
});

test('a learning item: its Start is the only Focus button; from a running timer the session stays linked and gives its length', async ({ page }) => {
  await openApp(page); const id = await addItem(page, 'Study tool use', { activity: 'learn', learningSessionId: 's-ready' });
  await expect(button(hero(page), 'Start session: Study tool use')).toBeVisible(); await expect(hero(page).getByRole('button', { name: /^Focus/ })).toHaveCount(0);
  await page.evaluate(id => _startTimer('Study tool use', id), id); await page.waitForFunction(() => running && !shownTimer().waits); await advance(page, 300);
  await button(card(page), 'Focus').click(); await inWork(page);
  expect(await saved(page)).toEqual([expect.objectContaining({ planItemId: id, blockIntervalMin: 5 })]);
  expect(await focusFacts(page)).toMatchObject({ item: id, open: true });
  expect(await page.evaluate(() => pomodoroWorkMin)).toBe(60);
  expect(await page.evaluate(id => PlanAuthority.rawItems(PlanAuthority.current()).find(item => item.id === id).learningSessionId, id)).toBe('s-ready');
});

test('a double tap saves the time once and starts one Focus', async ({ page }) => {
  await openApp(page); await addItem(page, 'Write the report'); await startTask(page, 'Write the report'); await advance(page, 480);
  await button(card(page), 'Focus').evaluate(el => { el.click(); el.click(); }); await inWork(page);
  expect(await saved(page)).toHaveLength(1);
  expect(await page.evaluate(() => accountingCoordinator().snapshot().history.map(item => item.input.name).filter(name => ['enter-focus', 'focus-start'].includes(name)).sort())).toEqual(['enter-focus', 'focus-start']);
});

test('without a connection Focus says so, and the timer keeps running with its start', async ({ page }) => {
  await openApp(page); await addItem(page, 'Write the report'); await startTask(page, 'Write the report'); await advance(page, 480);
  const from = await started(page);
  await page.evaluate(() => { _timeAckOnline.online = false; }); await button(card(page), 'Focus').click();
  await expect(page.locator('#toast')).toContainText('Focus needs a connection to start. Your timer keeps running.');
  expect(await page.evaluate(() => [running, taskStartTime, focusModeOn, pomodoroPhase])).toEqual([true, from, false, 'idle']);
  expect(await saved(page)).toEqual([]);
});

test('a Start that still waits: the seconds count, Focus is off, Stop works', async ({ page }) => {
  await openApp(page); await addItem(page, 'Write the report');
  await page.evaluate(() => { window.__timeAckDropPatch = true; }); await button(hero(page), 'Start: Write the report').click();
  await expect(card(page)).toBeVisible(); await expect(button(card(page), 'Focus')).toBeDisabled(); await expect(button(card(page), 'Stop')).toBeEnabled();
  const before = await elapsed(page).textContent(); expect(before).toMatch(/^0:\d\d$/); await expect(elapsed(page)).not.toHaveText(before);
  await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden();
});

test('another device, Away and a break: no Focus button, and their own words instead of the seconds', async ({ page }) => {
  await openApp(page); await addItem(page, 'Write the report'); await startTask(page, 'Write the report'); await advance(page, 480);
  await page.evaluate(() => startAway('Walk')); await expect(card(page)).toContainText('Walk'); await expect(button(card(page), 'Focus')).toHaveCount(0);
  await drain(page); await page.evaluate(() => toggleAway()); await drain(page); await page.waitForFunction(() => !shownTimer().away);
  await page.evaluate(() => { if (!running) return _startTimer('Write the report'); }); await page.waitForFunction(() => running && !shownTimer().waits);
  await page.evaluate(() => startBreak(5)); await expect(card(page).locator('strong')).toHaveText('Break'); await expect(elapsed(page)).toHaveText(/^Remaining/); await expect(button(card(page), 'Focus')).toHaveCount(0);
  await drain(page); await page.evaluate(() => endBreak()); await drain(page); await page.waitForFunction(() => running && !shownTimer().waits && !shownTimer().pause);
  await page.evaluate(() => { const path = `rooms/${roomCode}/timer`; __fbTest.remoteWrite(path, { ...__fbTest.get(path), ownerDeviceId: 'other-phone', ownerDeviceName: 'Phone' }); });
  await expect(button(card(page), 'Take over')).toBeVisible(); await expect(button(card(page), 'Focus')).toHaveCount(0); await expect(elapsed(page)).toHaveText('');
});

/** The app's own question after four hours, and its check-in, come by themselves when they are due (tests/accounting-long-timer.spec.js). Here the one would cover the card, and the other hold up a press, at a random moment. */
const noCheckin = page => page.evaluate(() => { window.longTimerCheckin = () => {}; window.doPing = async () => false; });
for (const online of [false, true]) test(`past four hours Focus asks for the end first; ${online ? 'then it saves that time once and starts' : 'when the connection goes while it asks, nothing is stopped'}`, async ({ page }) => {
  await openApp(page); await noCheckin(page); const id = await addItem(page, 'Write the report'); await startTask(page, 'Write the report'); await advance(page, 250 * 60);
  const from = await started(page);
  await button(card(page), 'Focus').click(); const right = page.getByRole('button', { name: /^It is right as it is/ }); await expect(right).toBeVisible();
  if (!online) await page.evaluate(() => { _timeAckOnline.online = false; });
  await right.click();
  if (online) { await inWork(page); expect(await saved(page)).toEqual([expect.objectContaining({ planItemId: id, tsStart: from, blockIntervalMin: 250 })]); return; }
  await expect(page.locator('#toast')).toContainText('Your timer keeps running');
  expect(await page.evaluate(() => [running, taskStartTime, focusModeOn, pomodoroPhase, accountingHasPending()])).toEqual([true, from, false, 'idle', false]);
  expect(await saved(page)).toEqual([]);
});

// The device fills up while the question is open. `freed`: room comes back while the app is making room, and the connection goes meanwhile.
for (const learning of [false, true]) for (const freed of [false, true]) test(`past four hours, ${learning ? 'a learning item' : 'a task'}: ${freed ? 'the connection goes while room is made' : 'too little room is left for Focus after the question'}: nothing is stopped, and Focus works later`, async ({ page }) => {
  await openApp(page); await noCheckin(page); const id = await addItem(page, 'Write the report', learning ? { activity: 'learn', learningSessionId: 's-ready' } : {});
  await page.evaluate(id => _startTimer('Write the report', id), id); await page.waitForFunction(() => running && !shownTimer().waits); await drain(page); await advance(page, 250 * 60);
  const from = await started(page);
  await expect(button(card(page), 'Focus')).toBeEnabled(); await button(card(page), 'Focus').click();
  const right = page.getByRole('button', { name: /^It is right as it is/ }); await expect(right).toBeVisible();
  await drain(page); await expect.poll(() => page.evaluate(() => accountingHasPending())).toBe(false); // a check-in is due after four hours: let it finish
  const left = await page.evaluate(freed => {
    const room = accountingCoordinator().recordRoom(); localStorage.setItem('zz-filler', 'f'.repeat(room - 25_000 - 9));
    if (freed) { const make = accountingMakesRoom; window.accountingMakesRoom = async (...args) => { window.__made = true; localStorage.removeItem('zz-filler'); const done = await make(...args); _timeAckOnline.online = false; return done; }; }
    return accountingCoordinator().recordRoom();
  }, freed);
  expect(left).toBeGreaterThan(16_000); expect(left).toBeLessThan(32_000);
  await right.click();
  await expect(page.locator('#toast')).toContainText(freed ? 'Your timer keeps running' : 'too little storage left');
  if (freed) expect(await page.evaluate(() => window.__made)).toBe(true);
  // The check-in that is due may just be saving: the only thing that may still be on its way, and not for long.
  expect(await page.evaluate(() => [running, taskStartTime, focusModeOn, pomodoroPhase, !!accountingPendingStop()])).toEqual([true, from, false, 'idle', false]);
  await expect.poll(() => page.evaluate(() => accountingHasPending())).toBe(false);
  expect(await saved(page)).toEqual([]);
  await page.evaluate(() => { localStorage.removeItem('zz-filler'); _timeAckOnline.online = true; });
  // The check-in that is due may just be saving; then the press is refused in words, as always, and the next one works.
  await expect(async () => { await drain(page); if (!await right.isVisible()) await button(card(page), 'Focus').click({ timeout: 1000 }); await expect(right).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 15000 });
  await right.click(); await inWork(page);
  expect(await saved(page)).toEqual([expect.objectContaining({ planItemId: id, tsStart: from, blockIntervalMin: 250 })]);
});

// A long name needs more room. `left` characters are free: either Focus starts and can be ended too, or nothing is stopped.
for (const [length, left, starts] of [[200, 48_100, true], [1100, 48_000, false], [1100, 55_000, false], [1100, 75_000, true], [3000, 100_000, false], [3000, 155_000, true]]) test(`a task name of ${length} characters with room for ${left}: ${starts ? 'Focus starts, and ends' : 'nothing is stopped'}`, async ({ page }) => {
  await openApp(page); const name = 'N'.padEnd(length, 'n');
  await page.evaluate(name => _startTimer(name), name); await page.waitForFunction(() => running && !shownTimer().waits); await drain(page); await advance(page, 480);
  const from = await started(page);
  expect(await page.evaluate(left => { localStorage.setItem('zz-filler', 'f'.repeat(accountingCoordinator().recordRoom() - left - 9)); return accountingCoordinator().recordRoom(); }, left)).toBe(left);
  await button(card(page), 'Focus').click();
  if (!starts) {
    await expect(page.locator('#toast')).toContainText('too little storage left');
    expect(await page.evaluate(() => [running, taskStartTime, focusModeOn, pomodoroPhase])).toEqual([true, from, false, 'idle']); expect(await saved(page)).toEqual([]); return;
  }
  await inWork(page); expect(await saved(page)).toEqual([expect.objectContaining({ activity: name, tsStart: from, blockIntervalMin: 8 })]);
  await advance(page, 300); await page.evaluate(() => confirmExitFocus()); await drain(page); await page.waitForFunction(() => !focusModeOn);
  expect(await saved(page)).toHaveLength(2);
});

test('a Stop that still waits: Focus on "Do first" is off until it is saved', async ({ page }) => {
  await openApp(page); await addItem(page, 'Write the report'); await startTask(page, 'Write the report'); await advance(page, 480);
  await page.evaluate(() => { window.__timeAckDropPatch = true; }); await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden();
  const focus = button(hero(page), 'Focus: Write the report');
  await expect(focus).toBeVisible(); await expect(focus).toBeDisabled(); await expect(button(header(page), 'Focus')).toBeHidden();
  await expect(button(hero(page), 'Start: Write the report')).toBeEnabled();
  await page.evaluate(() => { window.__timeAckDropPatch = false; }); await expect.poll(async () => { await drain(page); return focus.isEnabled(); }, { timeout: 15000 }).toBe(true);
  expect(await saved(page)).toHaveLength(1);
});

test('another day on the screen: the seconds stand still, and count on from the same start when My Day is back', async ({ page }) => {
  await openApp(page); await addItem(page, 'Write the report'); await startTask(page, 'Write the report'); await advance(page, 480); await expect(elapsed(page)).toHaveText(/^8:/);
  await page.evaluate(() => { setViewDate('2026-12-09'); HouseholdMyDay.refresh(); }); const text = await elapsed(page).textContent();
  await page.waitForTimeout(2300); expect(await elapsed(page).textContent()).toBe(text);
  await advance(page, 60); await page.evaluate(() => { setViewDate(toDateKey(new Date())); HouseholdMyDay.refresh(); }); await expect(elapsed(page)).toHaveText(/^9:/);
});
